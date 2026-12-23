'use strict';
// Multijoueur : (1) course en direct (serveur Assetto Corsa + wrapper qui partage les voitures/circuits manquants),
// (2) carrière à deux : chacun joue sa carrière chez lui avec les mêmes réglages, un tableau commun compare les résultats.
const fs = require('fs');
const path = require('path');
const http = require('http');
const os = require('os');
const cp = require('child_process');
const crypto = require('crypto');

const WRAP_PORT = 8050, DUO_PORT = 8798, GHOST_PORT = 8799, AC_PORT = 9600, AC_HTTP = 8081;
const GRID_UNKNOWN = 24; // places quand le circuit ne dit pas combien il a de stands
const dgram = require('dgram');
const WIN = process.platform === 'win32';

function readJson(f, d) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return d; } }
function writeJson(f, o) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(o, null, 1), 'utf8'); }
function rid(n) { return crypto.randomBytes(n).toString('hex'); }
function b64(o) { return Buffer.from(JSON.stringify(o), 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function unb64(s) { s = String(s).replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return JSON.parse(Buffer.from(s, 'base64').toString('utf8')); }

// adresses joignables : Tailscale (100.x) d'abord, puis réseau local
function addresses() {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.family !== 'IPv4' || a.internal) continue;
      const ts = /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(a.address);
      out.push({ ip: a.address, kind: ts ? 'tailscale' : 'lan', name });
    }
  }
  out.sort((a, b) => (a.kind === 'tailscale' ? 0 : 1) - (b.kind === 'tailscale' ? 0 : 1));
  return out;
}

function Multi(env) {
  // env : { data, acRoot (fonction), content (fonction), packs (fonction) }
  const dir = path.join(env.data, 'mp');
  const cfgFile = path.join(env.data, 'multi.json');
  const cfg = () => readJson(cfgFile, {});
  const save = c => writeJson(cfgFile, c);
  const live = { state: 'idle', msg: '', progress: 0, proc: null, log: [], info: null };
  const acRoot = () => env.acRoot();
  const serverDir = () => path.join(acRoot(), 'server');
  const wrapperJs = () => path.join(dir, 'node_modules', 'ac-server-wrapper', 'ac-server-wrapper.js');
  const logFile = () => path.join(dir, 'serveur.log');
  const logf = s => {
    const t = String(s);
    live.log.push(t.slice(0, 300)); if (live.log.length > 60) live.log.shift();
    try { fs.mkdirSync(dir, { recursive: true }); fs.appendFileSync(logFile(), new Date().toISOString() + ' ' + t.replace(/\s+$/, '') + '\r\n', 'utf8'); } catch (e) { /* */ }
  };
  // reponse brute d'un port local (diagnostic : « server response is in invalid format »)
  function probe(port, p) {
    return new Promise(ok => {
      const r = http.get({ host: '127.0.0.1', port, path: p, timeout: 4000 }, res => {
        let b = ''; res.setEncoding('utf8'); res.on('data', c => { if (b.length < 600) b += c; });
        res.on('end', () => { let json = true; try { JSON.parse(b.length < 600 ? b : '{}'); } catch (e) { json = false; } ok('HTTP ' + res.statusCode + (json ? ' JSON ok' : ' PAS du JSON') + ' : ' + b.replace(/\s+/g, ' ').slice(0, 160)); });
      });
      r.on('timeout', () => { r.destroy(); ok('aucune réponse (délai dépassé)'); });
      r.on('error', e => ok('refusé : ' + e.code));
    });
  }
  // ferme un ancien serveur oublie (launcher relance) qui garderait les ports 8050 / 8081 / 9600
  function killLeftovers() {
    if (!WIN) return;
    try { cp.spawnSync('powershell.exe', ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*F1E_MULTI*' -and ($_.Name -eq 'node.exe' -or $_.Name -eq 'acServer.exe') } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"], { windowsHide: true, timeout: 15000 }); } catch (e) { /* */ }
  }

  // ------------------------------------------------------------ installation du wrapper (npm)
  let installing = null;
  function wrapperReady() { return fs.existsSync(wrapperJs()); }
  function installWrapper() {
    if (wrapperReady()) { patchWrapper(); return Promise.resolve(); }
    if (installing) return installing;
    live.state = 'installing'; live.msg = 'Installation de l\'outil de partage (une seule fois)…';
    installing = new Promise((ok, ko) => {
      fs.mkdirSync(dir, { recursive: true });
      if (!fs.existsSync(path.join(dir, 'package.json'))) fs.writeFileSync(path.join(dir, 'package.json'), '{"name":"f1e-mp","version":"1.0.0","private":true}');
      const npm = WIN ? 'npm.cmd' : 'npm';
      const p = cp.spawn(npm, ['install', 'ac-server-wrapper', '--no-audit', '--no-fund', '--no-progress'], { cwd: dir, shell: WIN, windowsHide: true });
      let err = '';
      p.stderr.on('data', d => { err += d; });
      p.on('error', e => { installing = null; ko(new Error('npm introuvable : ' + e.message)); });
      p.on('close', code => { installing = null; if (code === 0 && wrapperReady()) { patchWrapper(); ok(); } else ko(new Error('Installation du wrapper impossible : ' + err.slice(-300))); });
    });
    return installing;
  }

  // le wrapper plante s'il ne trouve pas son IP publique sur internet : on le rend tolérant
  function patchWrapper() {
    try {
      const f = path.join(dir, 'node_modules', 'ac-server-wrapper', 'src', 'AcServer.js');
      let t = fs.readFileSync(f, 'utf8');
      if (!/geo = geo \|\| \{\}/.test(t)) { t = t.replace('geoParams(geo => {', 'geoParams(geo => {\n      geo = geo || {};'); fs.writeFileSync(f, t); }
      // plus d'appel a des sites de geolocalisation (lents, parfois en panne) : le serveur repond tout de suite
      const g = path.join(dir, 'node_modules', 'ac-server-wrapper', 'src', 'geo-params.js');
      const gt = fs.readFileSync(g, 'utf8');
      if (!/F1E_NOGEO/.test(gt)) fs.writeFileSync(g, '// F1E_NOGEO : geolocalisation desactivee\nmodule.exports = function (callback) { callback && callback(null); };\n');
    } catch (e) { /* */ }
  }

  // ------------------------------------------------------------ contenu : copie pour le serveur + archives à télécharger
  const HEAVY = /\.(kn5|dds|png|jpg|jpeg|bmp|ogg|wav|bank|fbx|bk)$/i;
  function copyFiltered(src, dst, filter) {
    fs.cpSync(src, dst, { recursive: true, force: true, filter: (s) => filter(s) });
  }
  function serverCar(id) {
    const src = path.join(acRoot(), 'content', 'cars', id), dst = path.join(serverDir(), 'content', 'cars', id);
    if (!fs.existsSync(src)) throw new Error('Voiture introuvable : ' + id);
    copyFiltered(src, dst, s => { const rel = path.relative(src, s); if (/^skins([\\/]|$)/i.test(rel)) return false; if (/^ui([\\/]|$)/i.test(rel)) return /\.json$/i.test(s) || fs.statSync(s).isDirectory(); return !HEAVY.test(s) || /collider\.kn5$/i.test(s); });
  }
  function serverTrack(id) {
    const src = path.join(acRoot(), 'content', 'tracks', id), dst = path.join(serverDir(), 'content', 'tracks', id);
    if (!fs.existsSync(src)) throw new Error('Circuit introuvable : ' + id);
    copyFiltered(src, dst, s => (fs.statSync(s).isDirectory() ? true : !HEAVY.test(s)));
  }
  function tarZip(zip, cwd, rels, cb) {
    fs.mkdirSync(path.dirname(zip), { recursive: true });
    if (fs.existsSync(zip)) { try { fs.unlinkSync(zip); } catch (e) { /* */ } }
    const p = WIN ? cp.spawn('tar.exe', ['-a', '-c', '-f', zip, '-C', cwd].concat(rels), { windowsHide: true }) : cp.spawn('zip', ['-qr', zip].concat(rels), { cwd });
    let err = '';
    p.stderr.on('data', d => { err += d; });
    p.on('error', e => cb(e));
    p.on('close', code => cb(code === 0 ? null : new Error('Archive impossible : ' + err.slice(-200))));
  }
  function zipJob(zip, cwd, rels) { return new Promise((ok, ko) => tarZip(zip, cwd, rels, e => (e ? ko(e) : ok()))); }

  // ------------------------------------------------------------ serveur en direct
  function pickEntries(o) {
    const packs = env.packs();
    const pack = packs.find(p => p.id === o.packId);
    if (!pack) throw new Error('Saison introuvable');
    const out = [];
    for (const e of o.entries || []) {
      const t = pack.teams.find(x => x.id === e.team);
      if (!t) throw new Error('Écurie introuvable');
      const d = t.drivers[e.seat === 1 ? 1 : 0] || t.drivers[0];
      if (!d) throw new Error('Pilote introuvable');
      out.push({ model: d.car || t.car, skin: d.skin, team: t.name, name: String(e.name || '').slice(0, 24), number: d.number, color: t.color });
    }
    if (!out.length) throw new Error('Choisis au moins une voiture');
    return out;
  }

  // grille a la carte : { car, n } par modele, jusqu'au nombre de stands du circuit ; livrees differentes pour un meme modele
  function gridMax(track, layout) {
    const t = (env.content() || {}).tracks[track], L = t && t.layouts[layout || ''];
    if (!L) throw new Error('Choisis un circuit');
    return L.pitboxes || GRID_UNKNOWN;
  }
  function pickGrid(o) {
    const max = gridMax(o.track, o.layout), cars = env.content().cars, out = [];
    for (const it of o.grille) {
      const c = cars[it.car], n = Math.floor(+it.n) || 0;
      if (!c) throw new Error('Voiture introuvable : ' + it.car);
      const skins = Object.values(c.skins || {}).filter(s => !s.generated);
      if (!skins.length) throw new Error('Aucune livrée pour ' + c.name);
      for (let i = skins.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [skins[i], skins[j]] = [skins[j], skins[i]]; }
      if (n > max || out.length + n > max) throw new Error('Trop de voitures : ' + max + ' au plus sur ce circuit');
      for (let k = 0; k < n; k++) { const s = skins[k % skins.length]; out.push({ model: c.id, skin: s.id, team: '', name: '', label: c.name, number: s.number }); }
    }
    if (!out.length) throw new Error('Ajoute au moins une voiture');
    return out;
  }

  function num(v, d) { const n = +v; return v === undefined || v === null || v === '' || !isFinite(n) ? d : n; }
  const WEATHER_MAP = { clear: '3_clear', clearish: '4_mid_clear', lightcloud: '5_light_clouds', cloud: '6_mid_clouds', overcast: '7_heavy_clouds', fog: '2_light_fog', heavyfog: '1_heavy_fog' };
  function writePreset(o, entries, track, layout, password) {
    const pdir = path.join(serverDir(), 'presets', 'F1E_MULTI');
    fs.mkdirSync(path.join(pdir, 'cm_content'), { recursive: true });
    const hour = o.hour != null ? +o.hour : 14;
    const sun = Math.max(-80, Math.min(80, Math.round((hour - 13) * 16)));
    const cars = [...new Set(entries.map(e => e.model))];
    const ini = [
      '[SERVER]', 'NAME=AC Paddock', 'CARS=' + cars.join(';'), 'CONFIG_TRACK=' + (layout || ''), 'TRACK=' + track, 'SUN_ANGLE=' + sun,
      'PASSWORD=' + (password || ''), 'ADMIN_PASSWORD=' + rid(6), 'UDP_PORT=' + AC_PORT, 'TCP_PORT=' + AC_PORT, 'HTTP_PORT=' + AC_HTTP,
      'PICKUP_MODE_ENABLED=1', 'LOOP_MODE=' + (o.grille ? 1 : 0), // grille a la carte : le serveur reste ouvert, on revient avec une autre voiture
       'SLEEP_TIME=1', 'CLIENT_SEND_INTERVAL_HZ=18', 'SEND_BUFFER_SIZE=0', 'RECV_BUFFER_SIZE=0',
      'RACE_OVER_TIME=60', 'KICK_QUORUM=85', 'VOTING_QUORUM=80', 'VOTE_DURATION=20', 'BLACKLIST_MODE=1', 'FUEL_RATE=' + num(o.fuelRate, 100), 'DAMAGE_MULTIPLIER=' + (o.damage != null ? +o.damage : 50),
      'TYRE_WEAR_RATE=' + num(o.tyreWear, 100), 'ALLOWED_TYRES_OUT=' + num(o.tyresOut, 2), 'ABS_ALLOWED=' + (o.abs === 0 ? 0 : 1), 'TC_ALLOWED=' + (o.tc === 0 ? 0 : 1), 'STABILITY_ALLOWED=' + (o.stability === 1 ? 1 : 0), 'AUTOCLUTCH_ALLOWED=1',
      'TYRE_BLANKETS_ALLOWED=1', 'FORCE_VIRTUAL_MIRROR=0', 'REGISTER_TO_LOBBY=0', 'MAX_CLIENTS=' + Math.max(2, entries.length), 'UDP_PLUGIN_LOCAL_PORT=0', 'UDP_PLUGIN_ADDRESS=', 'AUTH_PLUGIN_ADDRESS=',
      'RESULT_SCREEN_TIME=60', 'MAX_CONTACTS_PER_KM=' + num(o.maxContacts, -1), 'START_RULE=' + num(o.startRule, 1), 'RACE_PIT_WINDOW_START=' + num(o.pitStart, 0), 'RACE_PIT_WINDOW_END=' + num(o.pitEnd, 0), 'REVERSED_GRID_RACE_POSITIONS=0', 'LOCKED_ENTRY_LIST=0', 'QUALIFY_MAX_WAIT_PERC=120', 'WELCOME_MESSAGE=',
      ].concat(num(o.practiceMin, 15) > 0 ? ['', '[PRACTICE]', 'NAME=Essais libres', 'TIME=' + num(o.practiceMin, 15), 'IS_OPEN=1'] : [],
      num(o.qualiMin, 10) > 0 ? ['', '[QUALIFY]', 'NAME=Qualifications', 'TIME=' + num(o.qualiMin, 10), 'IS_OPEN=1', ].concat([]) : [],
      ['', '[RACE]', 'NAME=Course', 'LAPS=' + Math.max(1, num(o.laps, 5)), 'WAIT_TIME=' + num(o.raceWait, 60), 'IS_OPEN=' + (o.raceOpen === 0 ? 0 : 1),
      '', '[DYNAMIC_TRACK]', 'SESSION_START=95', 'RANDOMNESS=2', 'SESSION_TRANSFER=90', 'LAP_GAIN=10',
      '', '[WEATHER_0]', 'GRAPHICS=' + (WEATHER_MAP[o.weather] || o.weather || '3_clear'), 'BASE_TEMPERATURE_AMBIENT=' + num(o.tempAir, 22), 'BASE_TEMPERATURE_ROAD=' + num(o.tempRoad, num(o.tempAir, 22) + 8), 'VARIATION_AMBIENT=1', 'VARIATION_ROAD=1', 'WIND_BASE_SPEED_MIN=0', 'WIND_BASE_SPEED_MAX=3', 'WIND_BASE_DIRECTION=30', 'WIND_VARIATION_DIRECTION=15',
      '']).join('\r\n');
    fs.writeFileSync(path.join(pdir, 'server_cfg.ini'), ini, 'utf8');
    const el = entries.map((e, i) => ['[CAR_' + i + ']', 'MODEL=' + e.model, 'SKIN=' + e.skin, 'SPECTATOR_MODE=0', 'DRIVERNAME=' + (e.name || ''), 'TEAM=' + (e.team || ''), 'GUID=', 'BALLAST=0', 'RESTRICTOR=0', ''].join('\r\n')).join('\r\n');
    fs.writeFileSync(path.join(pdir, 'entry_list.ini'), el, 'utf8');
    fs.writeFileSync(path.join(pdir, 'cm_wrapper_params.json'), JSON.stringify({ description: o.grille ? 'AC Paddock — choisis ta voiture' : 'AC Paddock — course à deux', port: WRAP_PORT, verboseLog: true, downloadSpeedLimit: 0, downloadPasswordOnly: false, publishPasswordChecksum: true }, null, 1));
    return pdir;
  }

  // empreinte d'un contenu : tant qu'elle ne change pas, son archive deja faite est gardee (une grande grille pese des Go)
  async function stamp(paths) {
    let n = 0, size = 0, last = 0;
    const walk = async p => {
      const st = await fs.promises.stat(p);
      if (st.isDirectory()) { for (const f of await fs.promises.readdir(p)) await walk(path.join(p, f)); return; }
      n++; size += st.size; last = Math.max(last, st.mtimeMs);
    };
    for (const p of paths) await walk(p);
    return n + ':' + size + ':' + Math.round(last);
  }
  async function prepareContent(pdir, entries, track) {
    const cm = path.join(pdir, 'cm_content'), memo = path.join(cm, 'archives.json');
    const done = readJson(memo, {}), kept = {};
    const content = { cars: {} };
    const cars = [...new Set(entries.map(e => e.model))];
    const liveries = [...new Map(entries.map(e => [e.model + '/' + e.skin, e])).values()];
    let n = 0; const total = cars.length + liveries.length + 1;
    const archive = async (name, rels) => {
      const zip = path.join(cm, name), sig = await stamp(rels.map(r => path.join(acRoot(), r)));
      if (done[name] !== sig || !fs.existsSync(zip)) {
        delete done[name]; writeJson(memo, done); // une archive coupee en route ne doit pas passer pour finie
        await zipJob(zip, acRoot(), rels);
        done[name] = sig; writeJson(memo, done);
      }
      kept[name] = sig;
      return { file: name };
    };
    for (const car of cars) {
      live.msg = 'Préparation de la voiture ' + car + '…'; live.progress = n++ / total;
      serverCar(car);
      // archive de la voiture sans ses skins (les skins ont leur propre archive)
      const rels = fs.readdirSync(path.join(acRoot(), 'content', 'cars', car)).filter(f => !/^skins$/i.test(f)).map(f => 'content/cars/' + car + '/' + f);
      content.cars[car] = Object.assign(await archive('car_' + car + '.zip', rels), { skins: {} });
    }
    for (const e of liveries) {
      live.msg = 'Préparation de la livrée ' + e.skin + '…'; live.progress = n++ / total;
      const rel = 'content/cars/' + e.model + '/skins/' + e.skin;
      if (!fs.existsSync(path.join(acRoot(), rel))) continue;
      content.cars[e.model].skins[e.skin] = await archive('skin_' + e.model + '_' + e.skin + '.zip', [rel]);
    }
    live.msg = 'Préparation du circuit ' + track + '…'; live.progress = n++ / total;
    serverTrack(track);
    content.track = await archive('track_' + track + '.zip', ['content/tracks/' + track]);
    // archives des grilles precedentes : retirees pour ne pas remplir le disque
    for (const f of fs.readdirSync(cm)) if (/^(car|skin|track)_.*\.zip$/i.test(f) && !kept[f]) fs.rmSync(path.join(cm, f), { force: true });
    writeJson(memo, kept);
    fs.writeFileSync(path.join(cm, 'content.json'), JSON.stringify(content, null, 1));
    const poids = f => fs.statSync(path.join(cm, f)).size;
    return { cars: cars.length, bytes: Object.keys(kept).reduce((a, f) => a + poids(f), 0) };
  }

  function firewall() {
    if (!WIN) return;
    const rules = 'netsh advfirewall firewall add rule name="AC F1 Edition TCP" dir=in action=allow protocol=TCP localport=' + AC_PORT + ',' + AC_HTTP + ',' + WRAP_PORT + ',' + DUO_PORT + ' profile=any; ' +
      'netsh advfirewall firewall add rule name="AC F1 Edition UDP" dir=in action=allow protocol=UDP localport=' + AC_PORT + ',' + GHOST_PORT + ' profile=any';
    cp.spawn('powershell.exe', ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', 'Start-Process powershell -Verb RunAs -WindowStyle Hidden -ArgumentList \'-NoProfile\',\'-Command\',\'' + rules.replace(/'/g, "''") + '\''], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  }

  function joinCode(ip, password) { return 'F1E-' + b64({ ip, p: WRAP_PORT, pw: password || '' }); }

  async function liveStart(o) {
    if (live.state === 'preparing' || live.state === 'installing') throw new Error('Préparation déjà en cours');
    if (live.proc) liveStop();
    const exe = path.join(serverDir(), WIN ? 'acServer.exe' : 'acServer');
    if (!fs.existsSync(exe)) throw new Error('Le serveur Assetto Corsa est introuvable (' + exe + ').');
    const entries = o.grille ? pickGrid(o) : pickEntries(o);
    if (o.grille) { const c = cfg(); c.grille = o; save(c); }
    const password = String(o.password || '').replace(/[^\w-]/g, '').slice(0, 20);
    live.state = 'preparing'; live.msg = 'Préparation…'; live.progress = 0; live.log = [];
    (async () => {
      try {
        await installWrapper();
        live.state = 'preparing';
        const pdir = writePreset(o, entries, o.track, o.layout || '', password);
        const share = await prepareContent(pdir, entries, o.track);
        firewall();
        live.msg = 'Démarrage du serveur…';
        killLeftovers();
        patchWrapper();
        logf('--- demarrage du serveur : ' + pdir);
        const p = cp.spawn(process.execPath, [wrapperJs(), '-e', exe, pdir], { cwd: serverDir(), windowsHide: true });
        p.on('error', e => logf('lancement impossible : ' + e.message));
        live.proc = p;
        p.stdout.on('data', d => logf(d)); p.stderr.on('data', d => logf(d));
        p.on('close', code => { logf('serveur arrete, code ' + code); if (live.proc === p) { live.proc = null; if (live.state === 'running') { live.state = 'stopped'; live.msg = 'Serveur arrêté (code ' + code + ')'; } } });
        const ad = addresses();
        const ip = (ad[0] || { ip: '127.0.0.1' }).ip;
        live.info = { ip, ips: ad, code: joinCode(ip, password), password, ports: { wrapper: WRAP_PORT, ac: AC_PORT }, entries: entries.map(e => ({ car: e.model, skin: e.skin, team: e.team, name: e.name, number: e.number, color: e.color })), grille: !!o.grille, share, track: o.track, layout: o.layout || '', joinUrl: joinUrl(ip, WRAP_PORT, password) };
        live.state = 'running'; live.msg = 'Serveur en route : donne le code à tes amis.'; live.progress = 1;
        setTimeout(async () => {
          const a = await probe(WRAP_PORT, '/api/details'), b = await probe(AC_HTTP, '/INFO');
          live.probe = { wrapper: a, ac: b, at: Date.now() };
          logf('test port ' + WRAP_PORT + ' (wrapper) : ' + a); logf('test port ' + AC_HTTP + ' (serveur AC) : ' + b);
        }, 8000);
      } catch (e) { live.state = 'error'; live.msg = e.message; }
    })();
    return liveStatus();
  }
  function liveStop() {
    if (live.proc) { try { if (WIN) cp.spawn('taskkill', ['/PID', String(live.proc.pid), '/T', '/F'], { windowsHide: true }); else live.proc.kill(); } catch (e) { /* */ } }
    live.proc = null; live.state = 'idle'; live.msg = ''; live.info = null; live.probe = null;
    return liveStatus();
  }
  function liveStatus() { return { state: live.state, msg: live.msg, progress: live.progress, info: live.info, log: live.log.slice(-8), probe: live.probe || null, wrapper: wrapperReady(), addresses: addresses(), last: cfg().grille || null }; }

  function joinUrl(ip, port, pw) { return 'acmanager://race/online/join?ip=' + encodeURIComponent(ip) + '&httpPort=' + port + (pw ? '&password=' + encodeURIComponent(pw) : ''); }
  function parseCode(code) {
    const s = String(code || '').trim();
    if (/^F1E-/.test(s)) { const j = unb64(s.slice(4)); if (!j.ip) throw new Error('Code invalide'); return { ip: j.ip, port: j.p || WRAP_PORT, pw: j.pw || '' }; }
    const m = s.match(/^([\w.-]+)(?::(\d+))?$/);
    if (!m) throw new Error('Code invalide');
    return { ip: m[1], port: +m[2] || WRAP_PORT, pw: '' };
  }
  function liveJoin(code) {
    const j = parseCode(code);
    const url = joinUrl(j.ip, j.port, j.pw);
    // pas de cmd /c start : le & de l'adresse coupait le lien et Content Manager disait « HTTP port is missing »
    if (WIN) require('./steam').launch(() => cp.spawn('rundll32.exe', ['url.dll,FileProtocolHandler', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref());
    return { ok: true, url, ip: j.ip, port: j.port };
  }

  // ------------------------------------------------------------ carrière à deux
  // Hôte : garde le tableau commun et le publie sur le port 8798 (jeton obligatoire).
  // Invité : poste son bilan à l'hôte après chaque course et lit le tableau.
  let relay = null;
  function duoCfg() { return cfg().duo || null; }
  function duoSave(d) { const c = cfg(); c.duo = d; save(c); }

  function startRelay() {
    if (relay) return;
    relay = http.createServer((req, res) => {
      const d = duoCfg();
      const out = (code, o) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' }); res.end(JSON.stringify(o)); };
      if (!d || d.role !== 'host' || req.headers['x-f1e-token'] !== d.token) return out(403, { error: 'Code refusé' });
      const u = new URL(req.url, 'http://x');
      if (req.method === 'GET' && u.pathname === '/duo/board') return out(200, publicBoard(d));
      if (req.method === 'POST' && u.pathname === '/duo/snapshot') {
        let b = ''; req.on('data', c => { b += c; if (b.length > 2e6) req.destroy(); });
        req.on('end', () => {
          try {
            const s = JSON.parse(b);
            if (!s || !s.pid) return out(400, { error: 'Bilan invalide' });
            const dd = duoCfg(); dd.players = dd.players || {}; dd.players[s.pid] = Object.assign({}, s, { at: Date.now() }); duoSave(dd);
            out(200, publicBoard(dd));
          } catch (e) { out(400, { error: 'Bilan invalide' }); }
        });
        return;
      }
      out(404, { error: 'Inconnu' });
    });
    relay.on('error', () => { relay = null; });
    relay.listen(DUO_PORT, '0.0.0.0');
  }
  function publicBoard(d) { return { name: d.name, mode: d.mode, blueprint: d.blueprint, players: d.players || {}, host: d.hostPid }; }

  function duoHost(o) {
    const bp = o.blueprint;
    if (!bp || !bp.body) throw new Error('Choisis une partie à partager');
    const pid = 'h' + rid(3);
    const d = { role: 'host', token: rid(6), name: String(o.name || 'Carrière à deux').slice(0, 40), mode: o.mode === 'rivals' ? 'rivals' : 'mates', blueprint: bp, players: {}, hostPid: pid, mePid: pid, saveId: o.saveId, myName: String(o.myName || '').slice(0, 30) };
    duoSave(d);
    startRelay();
    firewall();
    return duoView();
  }
  function duoCode() {
    const d = duoCfg();
    if (!d || d.role !== 'host') return null;
    const ad = addresses();
    return 'F1E-D-' + b64({ ip: (ad[0] || { ip: '127.0.0.1' }).ip, p: DUO_PORT, t: d.token });
  }
  function httpJson(method, ip, port, p, token, body) {
    return new Promise((ok, ko) => {
      const data = body ? JSON.stringify(body) : null;
      const r = http.request({ host: ip, port, path: p, method, timeout: 6000, headers: Object.assign({ 'x-f1e-token': token }, data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}) }, res => {
        let s = ''; res.setEncoding('utf8'); res.on('data', c => { s += c; });
        res.on('end', () => { try { const j = JSON.parse(s); if (res.statusCode !== 200) return ko(new Error(j.error || 'Erreur ' + res.statusCode)); ok(j); } catch (e) { ko(new Error('Réponse illisible')); } });
      });
      r.on('timeout', () => r.destroy(new Error('L\'hôte ne répond pas (PC éteint ou pas connecté à Tailscale ?)')));
      r.on('error', ko);
      if (data) r.write(data);
      r.end();
    });
  }
  async function duoJoin(code) {
    const s = String(code || '').trim();
    if (!/^F1E-D-/.test(s)) throw new Error('Code invalide (il commence par F1E-D-)');
    const j = unb64(s.slice(6));
    const board = await httpJson('GET', j.ip, j.p, '/duo/board', j.t);
    const d = { role: 'guest', host: { ip: j.ip, port: j.p, token: j.t }, name: board.name, mode: board.mode, blueprint: board.blueprint, mePid: 'g' + rid(3), players: board.players || {}, hostPid: board.host };
    duoSave(d);
    return duoView();
  }
  function duoLeave() { const c = cfg(); delete c.duo; save(c); return { ok: true }; }
  function duoAttach(saveId) { const d = duoCfg(); if (!d) throw new Error('Pas de carrière à deux'); d.saveId = saveId; duoSave(d); return duoView(); }

  async function duoReport(snap) {
    const d = duoCfg();
    if (!d || !snap) return null;
    snap = Object.assign({ pid: d.mePid }, snap);
    d.players = d.players || {};
    d.players[d.mePid] = Object.assign({}, snap, { at: Date.now() });
    if (d.role === 'host') { duoSave(d); return duoView(); }
    d.pending = snap; duoSave(d);
    try {
      const b = await httpJson('POST', d.host.ip, d.host.port, '/duo/snapshot', d.host.token, snap);
      const dd = duoCfg(); dd.players = Object.assign({}, dd.players, b.players); delete dd.pending; duoSave(dd);
    } catch (e) { /* hors ligne : renvoi plus tard */ }
    return duoView();
  }
  async function duoSync() {
    const d = duoCfg();
    if (!d) return null;
    if (d.role === 'guest') {
      try {
        if (d.pending) await httpJson('POST', d.host.ip, d.host.port, '/duo/snapshot', d.host.token, d.pending);
        const b = await httpJson('GET', d.host.ip, d.host.port, '/duo/board', d.host.token);
        const dd = duoCfg(); const mine = d.players && d.players[d.mePid]; dd.players = Object.assign({}, b.players); if (mine && !dd.players[d.mePid]) dd.players[d.mePid] = mine; delete dd.pending; duoSave(dd);
        return Object.assign(duoView(), { online: true });
      } catch (e) { return Object.assign(duoView(), { online: false, error: e.message }); }
    }
    return duoView();
  }
  function duoView() {
    const d = duoCfg();
    if (!d) return null;
    return { role: d.role, name: d.name, mode: d.mode, mePid: d.mePid, saveId: d.saveId || null, players: d.players || {}, blueprint: d.blueprint, code: duoCode(), pending: !!d.pending, hostPid: d.hostPid, ghost: !!d.ghost, ghostStatus: ghostStatus() };
  }

  // ------------------------------------------------------------ pilote distant (experimental)
  // L'appli en jeu ecrit sa position dans f1e_mp_out.json ; on l'envoie en UDP a l'ami, et on ecrit ce qu'on recoit dans f1e_mp_in.json.
  let gh = null;
  const appDir = () => path.join(acRoot(), 'apps', 'lua', 'Gaby_Strategie_IA');
  function ghostStart() {
    const d = duoCfg();
    if (!d) throw new Error('Pas de carrière à deux');
    ghostStop();
    const dir0 = appDir();
    if (!fs.existsSync(dir0)) throw new Error('Appli Stratégie IA introuvable');
    const outF = path.join(dir0, 'f1e_mp_out.json'), inF = path.join(dir0, 'f1e_mp_in.json');
    try { fs.writeFileSync(inF, ''); } catch (e) { /* */ }
    const sock = dgram.createSocket('udp4');
    const g = { sock, peer: d.role === 'guest' ? { address: d.host.ip, port: GHOST_PORT } : null, sent: 0, recv: 0, lastRecv: 0, last: '', timers: [], started: Date.now() };
    sock.on('error', () => { /* port deja pris : on réessaie au prochain lancement */ });
    sock.on('message', (m, r) => {
      const t = m.toString('utf8');
      if (t === 'H') { g.peer = { address: r.address, port: r.port }; return; }
      if (t.startsWith('P,')) { if (!g.peer) g.peer = { address: r.address, port: r.port }; g.recv++; g.lastRecv = Date.now(); try { fs.writeFileSync(inF, t.slice(2)); } catch (e) { /* le jeu lit en meme temps */ } }
    });
    sock.bind(GHOST_PORT, '0.0.0.0');
    g.timers.push(setInterval(() => {
      try {
        const t = fs.readFileSync(outF, 'utf8');
        if (t && t !== g.last && g.peer) { g.last = t; sock.send('P,' + t, g.peer.port, g.peer.address); g.sent++; }
      } catch (e) { /* fichier en cours d'ecriture */ }
    }, 20));
    g.timers.push(setInterval(() => { if (g.peer && d.role === 'guest' && Date.now() - g.lastRecv > 1500) { try { sock.send('H', g.peer.port, g.peer.address); } catch (e) { /* */ } } }, 1000));
    g.timers.push(setTimeout(ghostStop, 3 * 3600e3));
    gh = g;
    return ghostStatus();
  }
  function ghostStop() {
    if (!gh) return ghostStatus();
    for (const t of gh.timers) { clearInterval(t); clearTimeout(t); }
    try { gh.sock.close(); } catch (e) { /* */ }
    try { fs.writeFileSync(path.join(appDir(), 'f1e_mp_in.json'), ''); } catch (e) { /* */ }
    gh = null;
    return ghostStatus();
  }
  function ghostStatus() { return gh ? { running: true, sent: gh.sent, recv: gh.recv, live: gh.lastRecv && Date.now() - gh.lastRecv < 2000, peer: !!gh.peer } : { running: false }; }
  function duoSetGhost(on) { const d = duoCfg(); if (!d) throw new Error('Pas de carrière à deux'); d.ghost = !!on; duoSave(d); if (!on) ghostStop(); return duoView(); }
  function resume() { const d = duoCfg(); if (d && d.role === 'host') startRelay(); }

  return { pickGrid, prepareContent, writePreset, liveStart, liveStop, liveStatus, liveJoin, parseCode, installWrapper, addresses, duoHost, duoJoin, duoLeave, duoAttach, duoReport, duoSync, duoView, duoCode, resume, ghostStart, ghostStop, ghostStatus, duoSetGhost, wrapperReady, WRAP_PORT, DUO_PORT };
}

module.exports = Multi;
