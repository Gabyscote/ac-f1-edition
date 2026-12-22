'use strict';
// Assetto Corsa F1 Edition — serveur local + interface
const http = require('http');
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const U = require('./lib/util');
const Content = require('./lib/content');
const Seasons = require('./lib/seasons');
const Modes = require('./lib/modes');
const TR = require('./lib/tracks');
const CI = require('./lib/data/circuits');
const RU = require('./lib/data/rules');
const SER = require('./lib/data/series');
const SC = require('./lib/safetycar');
const T = require('./lib/data/teams');
const D = require('./lib/data/drivers');
const RI = require('./lib/raceini');
const Game = require('./lib/game');
const Steam = require('./lib/steam');
const Liv = require('./lib/liveries');
const Apps = require('./lib/apps');
const Store = require('./lib/store');

const VERSION = (() => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, 'version.json'), 'utf8')).version; } catch (e) { return '1.0.0'; } })();
const UPD = require('./lib/update');
const CAT = require('./lib/catalogue');
const CATS = require('./lib/categories');
const CRULES = require('./lib/categories/rules');
// empreinte des fichiers du launcher : si un ancien moteur tourne encore apres une mise a jour, il est remplace
function computeBuild() {
  const crypto = require('crypto'); const h = crypto.createHash('sha1');
  const walk = d => { for (const f of fs.readdirSync(d).sort()) { const p = path.join(d, f); const st = fs.statSync(p);
    if (st.isDirectory()) { if (f !== 'music') walk(p); } else if (/\.(js|html|css|json)$/.test(f)) h.update(f + st.size + ':' + st.mtimeMs); } };
  try { walk(__dirname); } catch (e) { /* ignore */ }
  return h.digest('hex').slice(0, 12);
}
const BUILD = computeBuild();
const ROOT = path.resolve(__dirname, '..');
const DATA = process.env.F1E_DATA || path.join(ROOT, 'data');
const store = new Store(DATA);
const PORT = +(process.env.F1E_PORT || 8726);

// ------------------------------------------------------------ configuration
// bibliotheques Steam de ce PC (pour trouver Assetto Corsa chez un autre joueur)
function steamLibraries() {
  if (process.platform !== 'win32') return [];
  const out = [];
  try {
    const r = cp.spawnSync('reg', ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath'], { encoding: 'utf8', windowsHide: true, timeout: 5000 });
    const m = String(r.stdout || '').match(/SteamPath\s+REG_SZ\s+(.+)/);
    const steam = m && m[1].trim().replace(/\//g, '\\');
    if (steam) {
      out.push(path.join(steam, 'steamapps', 'common', 'assettocorsa'));
      const vdf = fs.readFileSync(path.join(steam, 'steamapps', 'libraryfolders.vdf'), 'utf8');
      for (const mm of vdf.matchAll(/"path"\s+"([^"]+)"/g)) out.push(path.join(mm[1].replace(/\\\\/g, '\\'), 'steamapps', 'common', 'assettocorsa'));
    }
  } catch (e) { /* pas de Steam */ }
  return out;
}
function loadConfig() {
  const cfg = store.get('config.json', {});
  if (!cfg.docsAc) cfg.docsAc = process.env.F1E_DOCS || path.resolve(ROOT, '..');
  if (!cfg.acRoot || !U.exists(path.join(cfg.acRoot, 'content', 'cars'))) {
    const cands = [process.env.F1E_AC, 'A:\\SteamLibrary\\steamapps\\common\\assettocorsa', 'C:\\Program Files (x86)\\Steam\\steamapps\\common\\assettocorsa',
      'D:\\SteamLibrary\\steamapps\\common\\assettocorsa', 'E:\\SteamLibrary\\steamapps\\common\\assettocorsa'].concat(steamLibraries()).filter(Boolean);
    cfg.acRoot = cands.find(c => U.exists(path.join(c, 'content', 'cars'))) || cfg.acRoot || cands[0];
  }
  store.set('config.json', cfg);
  return cfg;
}
let CFG = loadConfig();
// Championnat en direct pour l'ingenieur : classement actuel et effet de la course si elle finissait maintenant
const normName = x => String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
let _actEv = { t: 0, v: null };
function activeEvent() {
  if (Date.now() - _actEv.t < 15000) return _actEv.v;
  let found = null;
  try {
    for (const sv of store.listSaves()) {
      const sa = store.load(sv.id);
      const ev = sa && sa.pending;
      if (sa && sa.season && ev && ev.status !== 'done' && ev.entries && ev.step && (ev.step === 'gp' || ev.step === 'sprint') && (!found || (ev.launchedAt || 0) > (found.pending.launchedAt || 0))) found = sa;
    }
  } catch (e) { found = null; }
  _actEv = { t: Date.now(), v: found };
  return found;
}
function champFacts(order, final) {
  try {
    const save = activeEvent(); if (!save || !Array.isArray(order) || !order.length) return '';
    const s = save.season, ev = save.pending;
    const byName = new Map(); ev.entries.forEach(e => { byName.set(normName(e.name), e); const l = normName(e.name).split(' ').pop(); if (!byName.has(l)) byName.set(l, e); });
    const cls = []; const seen = new Set();
    for (const n of order) { const e = byName.get(normName(n)) || byName.get(normName(n).split(' ').pop()); if (e && !seen.has(e.id)) { seen.add(e.id); cls.push({ id: e.id }); } }
    if (cls.length < 3) return '';
    const st = Modes.standings(s);
    const sprint = ev.step === 'sprint';
    const double = !sprint && RU.doublePointsFinale && RU.doublePointsFinale(s.year) && ev.roundIdx === s.calendar.length - 1;
    const pts = RU.scoreRace(cls, s.year, { sprint, double });
    const rows = st.drivers.map(d => ({ id: d.id, name: d.name, team: d.teamName, points: d.points + (pts[d.id] || 0), before: d.points, positions: d.positions }));
    const me = ev.entries.find(e => e.isPlayer); if (!me) return '';
    const idOf = d => d.id;
    const rank0 = st.drivers.findIndex(d => idOf(d) === me.id), pl0 = st.drivers[rank0];
    const nowRows = RU.sortStandings(rows.map(r => Object.assign({}, r)));
    const rank1 = nowRows.findIndex(r => r.id === me.id), pl1 = nowRows[rank1];
    const last = n => String(n || '').split(' ').pop();
    const me1 = playerFirstName();
    const L = [];
    L.push('Championnat pilotes avant cette course : ' + (pl0 ? me1 + ' P' + (rank0 + 1) + ' avec ' + pl0.points + ' pts' : me1 + ' pas encore classé') + (st.drivers[0] && rank0 !== 0 ? ', leader ' + last(st.drivers[0].name) + ' ' + st.drivers[0].points + ' pts' : ' (leader)') + ' ; manche ' + (ev.roundIdx + 1) + ' sur ' + s.calendar.length);
    if (pl1) {
      const gained = pts[me.id] || 0, lead = nowRows[0];
      L.push((final ? 'Résultat final : ' : 'Si la course finissait maintenant : ') + me1 + ' marque ' + gained + ' pts et sera P' + (rank1 + 1) + ' au championnat avec ' + pl1.points + ' pts' + (rank1 === 0 ? ' (il prend ou garde la tête' + (nowRows[1] ? ', ' + (pl1.points - nowRows[1].points) + ' pts d\'avance sur ' + last(nowRows[1].name) : '') + ')' : ', à ' + (lead.points - pl1.points) + ' pts du leader ' + last(lead.name)) + (rank0 >= 0 && rank1 < rank0 ? ' ; il gagne ' + (rank0 - rank1) + ' place(s)' : (rank0 >= 0 && rank1 > rank0 ? ' ; il perd ' + (rank1 - rank0) + ' place(s)' : '')));
    }
    const tm = ev.entries.find(e => e.teamName === me.teamName && !e.isPlayer);
    if (tm) { const r = nowRows.find(x => x.id === tm.id); if (r) L.push('Coéquipier ' + last(tm.name) + ' : ' + (pts[tm.id] || 0) + ' pts aujourd\'hui, ' + r.points + ' au total'); }
    const tmap = {}; rows.forEach(r => { tmap[r.team] = (tmap[r.team] || 0) + r.points; });
    const teams = Object.entries(tmap).sort((a, b) => b[1] - a[1]); const ti = teams.findIndex(x => x[0] === me.teamName);
    if (ti >= 0) L.push('Championnat constructeurs (projeté) : ' + me.teamName + ' P' + (ti + 1) + ' avec ' + Math.round(teams[ti][1]) + ' pts');
    return L.join('\n');
  } catch (e) { return ''; }
}
// prenom du joueur (profil) pour l'ingenieur ; l'appli en jeu ecrit encore « Gabriel » dans ses anciennes versions
function playerFirstName() { const n = String((store.profile() || {}).name || '').trim(); return n.split(/\s+/)[0] || 'le pilote'; }
function withPlayerName(t) { const n = playerFirstName(); return n === 'Gabriel' ? String(t || '') : String(t || '').replace(/\bGabriel\b(?!\s+[A-ZÀ-Ý])/g, n); }
const VOICES = ['fr-FR-HenriNeural', 'fr-FR-RemyMultilingualNeural', 'fr-FR-DeniseNeural', 'fr-FR-VivienneMultilingualNeural'];
const wantedVoice = () => { const v = (store.settings() || {}).engineerVoiceName; return VOICES.includes(v) ? v : VOICES[0]; };
const VF = require('./lib/voixfr')(() => CFG.acRoot, DATA, wantedVoice);
const MICSTT = require('./lib/micstt')(DATA);
const engLog = m => { try { fs.appendFileSync(path.join(DATA, 'ingenieur.log'), new Date().toISOString() + ' ' + m + '\n'); } catch (e) { /* */ } };
const ENG = require('./lib/engineer')(() => CFG.acRoot, DATA);
const MP = require('./lib/multi')({ data: DATA, acRoot: () => CFG.acRoot, content: () => S.content, packs: () => S.packs });

// ------------------------------------------------------------ contenu
const S = { content: null, packs: [], juniors: [], scanning: false, error: null, playerSkins: [] };

function playerTokens(profile) {
  const t = (profile.tokens || []).map(x => U.stripAccents(x).toLowerCase());
  if (profile.name) t.push('=' + D.norm(profile.name));
  return Array.from(new Set(t));
}

// calculs qui dependent du contenu (saisons, juniors, skins du joueur...) : rapides, refaits a chaque changement
function applyContent(prof) {
  const toks = playerTokens(prof);
  S.packs = Seasons.detectSeasons(S.content, { playerTokens: toks });
  S.juniors = Seasons.detectJuniors(S.content, { playerTokens: toks });
  S.playerSkins = [];
  S.safetyCars = SC.detect(S.content);
  for (const car of Object.values(S.content.cars)) {
    for (const sk of Object.values(car.skins)) {
      if (!sk.generated && Seasons.isPlayerSkin(sk, toks)) S.playerSkins.push({ car: car.id, skin: sk.id, lineage: T.detectLineage(sk.team || sk.id, car.year), team: sk.team });
    }
  }
  return toks;
}

// Verification du contenu en arriere-plan (le moteur reste disponible pendant ce temps)
function refreshContent() {
  if (S.refreshing || !S.content) return;
  S.refreshing = true;
  const t0 = Date.now();
  Content.refreshAsync(CFG.acRoot, S.content, path.join(DATA, 'cache_contenu.json')).then(r => {
    S.refreshing = false;
    if (r.changed) {
      S.content = r.out;
      try { applyContent(store.profile()); } catch (e) { console.error(e); }
      console.log('Contenu mis à jour (' + (Date.now() - t0) + ' ms) : ' + Object.keys(S.content.cars).length + ' voitures');
    } else console.log('Contenu vérifié en arrière-plan (' + (Date.now() - t0) + ' ms), rien de nouveau');
  }).catch(e => { S.refreshing = false; console.error('Vérification du contenu', e.message); });
}

// quick : demarrage rapide avec le cache (la verification suit en arriere-plan)
function rescan(force, quick) {
  S.scanning = true;
  try {
    const t0 = Date.now();
    const cached = quick && !force ? Content.loadCache(CFG.acRoot, path.join(DATA, 'cache_contenu.json')) : null;
    S.content = cached || Content.scanAll(CFG.acRoot, path.join(DATA, 'cache_contenu.json'), { force });
    const prof = store.profile();
    const toks = applyContent(prof);
    S.scanMs = Date.now() - t0;
    S.error = null;
    initHelmets(prof, toks);
    if (cached) setTimeout(refreshContent, 1500);
  } catch (e) {
    S.error = e.message;
    console.error(e);
  }
  S.scanning = false;
}

// Au premier lancement : on equipe automatiquement les casques perso trouves dans les skins du joueur
function initHelmets(prof, toks) {
  if (prof.helmetsInit) return;
  try {
    const mine = Liv.findPlayerHelmets(CFG.acRoot, S.content, sk => Seasons.isPlayerSkin(sk, toks));
    prof.helmets = prof.helmets || {};
    for (const [fam, list] of Object.entries(mine)) {
      if (prof.helmets[fam] || !list.length) continue;
      const best = list.slice().sort((a, b) => ((S.content.cars[b.car] || {}).year || 0) - ((S.content.cars[a.car] || {}).year || 0))[0];
      prof.helmets[fam] = best.src;
    }
    prof.helmetsInit = true;
    store.saveProfile(prof);
  } catch (e) { console.error('Casques', e.message); }
}

// ------------------------------------------------------------ plateau personnalise (course rapide)
function customPack(c, picks, id) {
  const teams = [], cars = new Set();
  let maxYear = 0;
  for (const pk of picks) {
    const src = c.packs.find(x => x.id === pk.packId && !x.custom);
    const t0 = src && src.teams.find(t => t.id === pk.teamId);
    if (!t0) continue;
    const pre = src.year + '_';
    const t = JSON.parse(JSON.stringify(t0));
    t.id = pre + t.id; t.name = t.name + ' ' + src.year; t.official = true; t.reserves = [];
    t.drivers = (t.drivers || []).slice(0, 2).map(d => Object.assign(d, { id: pre + d.id }));
    t.era = src.year;
    teams.push(t);
    cars.add(t.car); for (const a of (t.altCars || [])) cars.add(a);
    maxYear = Math.max(maxYear, src.year);
  }
  if (teams.length < 2) throw new Error('Choisis au moins 2 écuries');
  if (teams.length > 15) throw new Error('Maximum 15 écuries (30 voitures)');
  teams.sort((a, b) => (b.rating || 0) - (a.rating || 0)).forEach((t, i) => { t.rank = i + 1; });
  return { id: id || ('custom_' + Date.now().toString(36)), custom: true, year: maxYear, kind: 'multi', label: 'Plateau personnalisé', title: 'Plateau personnalisé · ' + teams.length + ' écuries',
    source: 'custom', complete: true, officialTeams: teams.length, expectedTeams: teams.length, drivers: teams.length * 2, hasCalendar: true, cars: [...cars], teams };
}
function registerCustom(save) {
  if (save && save.customPack && S.packs && !S.packs.find(p => p.id === save.customPack.id)) S.packs.push(save.customPack);
  return save;
}
{ const _load = store.load.bind(store); store.load = id => registerCustom(_load(id)); }

function ctx() {
  return { content: S.content, packs: S.packs, juniors: S.juniors, profile: store.profile(), playerSkins: S.playerSkins, trackPrefs: store.get('track_prefs.json', {}),
    safetyCars: S.safetyCars || [], fiaApp: U.exists(path.join(CFG.acRoot, 'apps', 'lua', 'Nuzzis_FIA_App')) };
}

// ------------------------------------------------------------ utilitaires HTTP (lib/core/http.js)
const { send, fail, readBody, serveFile, MIME, trusted, safeJoin, plainName } = require('./lib/core/http');

// ------------------------------------------------------------ resumes pour l'interface
// Saison d'un autre championnat : identifiant 'series:NIVEAU:voiture'
function seriesOf(id) { const m = /^series:([A-Z0-9]+):(.+)$/.exec(String(id || '')); return m ? { level: m[1], car: m[2] } : null; }
function seriesPack(id, year) { const s = seriesOf(id); return s ? Modes.juniorPack(ctx(), s.level, year || null, s.car) : null; }
function seriesState() {
  return S.juniors.map(j => { const sd = SER.get(j.level) || {}; return { level: j.level, title: j.title, desc: sd.desc, hidden: !!sd.hidden, byYear: !!sd.byYear, car: j.car, carName: j.carName, drivers: j.drivers.length,
    variants: (j.variants || []).map(v => ({ id: 'series:' + j.level + ':' + v.car, car: v.car, carName: v.carName, year: v.year, until: v.until, drivers: v.drivers.length, preview: v.drivers[0] ? teamPreview(v.car, v.drivers[0].skin) : null })) }; });
}

let _diag = null;
function diagCached() { if (!_diag || Date.now() - _diag.t > 8000) _diag = { t: Date.now(), v: Apps.diagnose(CFG.acRoot, CFG.docsAc) }; return _diag.v; }
function packSummary(p) {
  return { id: p.id, year: p.year, kind: p.kind, label: p.label, title: p.title, source: p.source, complete: p.complete,
    officialTeams: p.officialTeams, expectedTeams: p.expectedTeams, drivers: p.drivers, hasCalendar: p.hasCalendar, cars: p.cars.length, preview: packPreview(p) };
}
// photo d'une saison (tuiles de choix) : la premiere livree de la premiere ecurie officielle
function packPreview(p) {
  const t = (p.teams || []).find(x => x.official && x.drivers && x.drivers[0]);
  return t ? '/img/car/' + encodeURIComponent(t.drivers[0].car) + '/' + encodeURIComponent(t.drivers[0].skin) + '/preview.jpg' : null;
}

function teamPreview(car, skin) { return '/img/car/' + encodeURIComponent(car) + '/' + encodeURIComponent(skin) + '/preview.jpg'; }

// Casque d'une livree (texture de casque du dossier de la livree) pour l'apercu 3D
function helmetOf(car, skin) {
  const c = S.content && S.content.cars[car];
  const sk = c && c.skins[skin];
  const f = sk && sk.helmets && sk.helmets[0];
  return f ? { family: f.toLowerCase(), src: path.join(CFG.acRoot, 'content', 'cars', car, 'skins', skin, f) } : null;
}

// Voiture + livree + casque de chaque pilote de la saison (showroom, garage, fiches pilotes)
function gridCars(season, pack) {
  const out = {};
  if (!pack) return out;
  const prof = store.profile();
  const seats = Object.assign(require('./lib/grid').defaultSeats(pack), season.cfg.seats || {});
  const pool = {};
  for (const t of pack.teams) for (const d of t.drivers.concat(t.reserves || [])) if (!pool[d.id]) pool[d.id] = Object.assign({ home: t.id }, d);
  for (const t of pack.teams) {
    const ids = (seats[t.id] || []).slice(0, 2);
    for (let i = 0; i < 2; i++) {
      const orig = t.drivers[i] || t.drivers[0];
      if (!orig) continue;
      const isP = season.cfg.player && season.cfg.player.team === t.id && season.cfg.player.seat === i;
      const did = isP ? 'player' : ids[i];
      if (!did) continue;
      const d = pool[did];
      let car = t.car, skin = orig.car === t.car ? orig.skin : orig.skin;
      if (d && d.home === t.id && d.car && d.skin) { car = d.car; skin = d.skin; }
      if (isP) {
        const c = S.content.cars[car];
        const last = U.slug(String(prof.name || '').split(' ').pop()), tn = U.slug(t.name);
        const own = c && Object.keys(c.skins).find(k => k.toLowerCase().startsWith('zz_f1e_') && k.toLowerCase().includes(last) && k.toLowerCase().includes(tn));
        const mine = S.playerSkins.find(x => x.car === car && t.lineage && x.lineage === t.lineage);
        if (mine) skin = mine.skin; else if (own) skin = own;
      }
      const hd = d || orig;
      out[did] = { car, skin, team: t.id, helmet: helmetOf(isP ? car : (hd.car || car), isP ? skin : (hd.skin || skin)) };
    }
  }
  return out;
}

// tes propres livrees pour cette ecurie (meme voiture, meme ecurie)
function ownLiveries(t) {
  const cars = new Set([t.car].concat(t.drivers.map(d => d.car)));
  return S.playerSkins.filter(x => cars.has(x.car) && t.lineage && x.lineage === t.lineage && !t.drivers.some(d => d.car === x.car && d.skin === x.skin))
    .map(x => ({ car: x.car, skin: x.skin, name: (S.content.cars[x.car] && S.content.cars[x.car].skins[x.skin] && S.content.cars[x.car].skins[x.skin].name) || x.skin }));
}
// toutes les livrees installees d'une voiture (les tiennes en premier) : uniquement quand le plateau n'a qu'une seule voiture
function carLiveries(carId) {
  const car = S.content && S.content.cars[carId];
  if (!car) return [];
  const toks = playerTokens(store.profile());
  return Object.values(car.skins).filter(x => !x.generated).map(x => {
    const own = Seasons.isPlayerSkin(x, toks);
    const label = (x.name && !/^[0-9_ -]+$/.test(x.name) ? x.name : x.id).replace(/_/g, ' ');
    return { skin: x.id, label, team: x.team || '', driver: x.driver || '', number: String(x.number || ''), own, preview: teamPreview(carId, x.id) };
  }).sort((u, v) => (v.own - u.own) || u.label.localeCompare(v.label));
}
function packDetail(p) {
  return Object.assign(packSummary(p), {
    teams: p.teams.map(t => ({ id: t.id, name: t.name, fullName: t.fullName, color: t.color, rating: t.rating, rank: t.rank, official: t.official, car: t.car,
      carName: S.content.cars[t.car] ? S.content.cars[t.car].name : t.car, altCars: t.altCars || [],
      drivers: t.drivers.map(d => ({ id: d.id, name: d.name, number: d.number, nat: d.nat, rating: d.rating, car: d.car, skin: d.skin, preview: teamPreview(d.car, d.skin), specials: Object.keys(d.variants || {}), helmet: helmetOf(d.car, d.skin),
        variants: Object.entries(d.variants || {}).filter(([, v]) => !(v.skin === d.skin && v.car === d.car)).map(([c, v]) => ({ circuit: c, car: v.car, skin: v.skin })) })),
      reserves: (t.reserves || []).map(d => ({ id: d.id, name: d.name, number: d.number, nat: d.nat, rating: d.rating, car: d.car, skin: d.skin })),
      own: ownLiveries(t) })),
    hint: Modes.packHint(p),
  }, (p.cars || []).length === 1 && !p.junior ? { car: p.cars[0], liveries: carLiveries(p.cars[0]) } : {});
}

// nombre de voitures en piste pour une partie (joueur compris)
function gridSizeOf(save) {
  try {
    const G = require('./lib/grid');
    const pack = Modes.getPack(ctx(), save.season), cfg = save.season.cfg, pl = cfg.player || {};
    const seats = Object.assign(G.defaultSeats(pack), cfg.seats || {});
    let n = 0;
    for (const t of G.teamList(pack, cfg)) {
      const ids = (t.extra ? (seats[t.id] || t.seatDrivers || []) : (seats[t.id] || [])).slice(0, 2);
      for (let k = 0; k < 2; k++) if ((pl.team === t.id && pl.seat === k) || ids[k]) n++;
    }
    return Math.min(n, 30) || 22;
  } catch (e) { return 22; }
}
function saveView(save) {
  const dv = Modes.ensureCareerDev(save);
  const card = cardOf(save);
  if (dv || JSON.stringify(card) !== JSON.stringify(save.card || null)) { save.card = card; store.save(save, true); } // ouvrir une partie ne la rend pas « la plus recente »
  const out = JSON.parse(JSON.stringify(save));
  if (save.career && !save.career.contract && save.season && save.season.cfg && (!save.season.level || save.season.level === 'F1')) {
    save.career.contract = { team: save.season.cfg.player.team, teamName: save.season.cfg.player.team, years: 1, left: 0, since: save.season.year };
    try { const pk = Modes.getPack(ctx(), save.season); const t = pk && pk.teams.find(x => x.id === save.season.cfg.player.team); if (t) save.career.contract.teamName = t.name; } catch (e) { /* */ }
    out.career = JSON.parse(JSON.stringify(save.career));
    store.save(save, true);
  }
  if (save.career) out.dev = Modes.DEV.view(save);
  if (save.career && save.season) {
    try {
      out.status = Modes.EXTRA.status(save);
      out.feed = (save.career.feed || []).filter(f => f.season === save.season.label).slice(-14).reverse(); // seulement la saison en cours
      const ns = Modes.nextStep(save);
      if (ns) { const rr = save.season.calendar[ns.roundIdx]; out.briefing = Modes.EXTRA.briefing(save, Modes.standings(save.season), ns.roundIdx, Modes.lapsFor(rr, (save.settings || {}).distancePct || 100, ns.step === 'sprint', save.season.level)); }
    } catch (e) { /* facultatif */ }
  }
  if (save.season) {
    out.standings = Modes.standings(save.season);
    const ns = Modes.nextStep(save);
    out.next = ns ? { roundIdx: ns.roundIdx, step: ns.step, steps: ns.steps, gp: ns.round.gp, round: ns.round.round } : null;
    // risque que la meteo change pendant la course (affiche avant le depart, sans dire quand)
    if (out.next) { try { const st0 = save.settings || {}, wm = st0.weatherChange || 'auto', rr0 = ns.round;
      const forced = (rr0.weather && rr0.weather !== 'auto') || (st0.weather && st0.weather !== 'auto');
      out.next.rainRisk = ns.step === 'qualif' || (forced && wm !== 'often') ? null : Math.round(RI.changeChance(rr0.circuit !== 'custom' ? rr0.event : null, wm) * 100); } catch (e) { /* */ } }
    const pack = Modes.getPack(ctx(), save.season);
    out.pack = pack ? packDetail(pack) : null;
    try { out.cars = gridCars(save.season, pack); } catch (e) { out.cars = {}; }
    out.rules = save.season.level === 'F1' || (SER.get(save.season.level) || {}).f1 ? RU.gridInfo(save.season.year) : SER.rulesInfo(save.season.level);
    if (pack) {
      const G = require('./lib/grid');
      const PI = G.perfInfo(pack, save.settings || {});
      out.perf = { physical: PI.physical, mode: PI.mode, teams: {} };
      if (PI.physical) for (const t of pack.teams) {
        const tc = save.season.cfg.teams[t.id];
        out.perf.teams[t.id] = G.handicap(tc && tc.rating != null ? tc.rating : t.rating, PI);
      }
    }
  }
  if (save.myteam) out.rd = Modes.rdInfo(save);
  out.archives = archiveList(save);
  return out;
}

// ------------------------------------------------------------ creation des parties
function baseSettings(over) {
  return Object.assign({}, store.settings(), over || {});
}

function createSave(type, body) {
  const c = ctx();
  const save = { id: U.uid(type), type, name: body.name || '', created: Date.now(), settings: baseSettings(body.settings), history: [] };
  if (type === 'quick' || type === 'championship') {
    const o = { packId: body.packId, team: body.team, seat: body.seat, rounds: body.rounds, allTeams: body.allTeams, cfg: body.cfg };
    const so = seriesOf(body.packId);
    if (so) {
      const jp = seriesPack(body.packId); if (!jp) throw new Error('Catégorie absente');
      Object.assign(o, { level: so.level, car: jp.car, year: jp.year, packId: undefined });
      // livree au choix : ta propre ecurie (seule voiture), le reste du plateau autour
      const lv = body.livery && (jp.liveries || []).find(l => l.skin === body.livery);
      if (lv) {
        const rs = jp.teams.map(t => t.rating).sort((a, b) => a - b);
        const name = lv.team || lv.label || 'Mon écurie';
        o.team = 'own'; o.seat = 0;
        o.extraTeam = { id: 'own', lineage: null, name, fullName: name, color: /^#[0-9a-f]{6}$/i.test(body.color || '') ? body.color : '#f5c400', car: jp.car, baseSkin: lv.skin, keepSkin: true,
          rating: rs[Math.floor(rs.length / 2)] || 92, official: true, extra: true, seatDrivers: [null, null] };
        o.cfg = Object.assign({}, o.cfg || {}, { seats: Object.assign(require('./lib/grid').defaultSeats(jp), { own: [null, null] }) });
      }
    }
    if (!so && body.livery) {
      const pk = c.packs.find(x => x.id === body.packId);
      if (pk && (pk.cars || []).length === 1) {
        const lv = carLiveries(pk.cars[0]).find(l => l.skin === body.livery);
        if (lv) {
          const rs = pk.teams.map(t => t.rating).sort((x, y) => x - y);
          const name = lv.team || lv.label || 'Mon écurie';
          o.team = 'own'; o.seat = 0;
          o.extraTeam = { id: 'own', lineage: null, name, fullName: name, color: /^#[0-9a-f]{6}$/i.test(body.color || '') ? body.color : '#f5c400', car: pk.cars[0], baseSkin: lv.skin, keepSkin: true,
            rating: rs[Math.floor(rs.length / 2)] || 92, official: true, extra: true, seatDrivers: [null, null] };
          o.cfg = Object.assign({}, o.cfg || {}, { seats: Object.assign(require('./lib/grid').defaultSeats(pk), { own: [null, null] }) });
        }
      }
    }
    const cpk = S.packs.find(x => x.id === body.packId && x.custom);
    if (cpk) save.customPack = cpk;
    save.season = Modes.newSeason(c, o);
    if (type === 'quick') {
      save.settings.sprints = !!body.sprint;
      const r = customRound(c, save.season, body);
      save.season.calendar = [r];
      save.name = save.name || ('Course rapide — ' + r.gp);
    } else {
      save.name = save.name || ('Championnat ' + save.season.label);
    }
  } else if (type === 'myteam') {
    const pack = c.packs.find(p => p.id === body.packId);
    if (!pack) throw new Error('Saison introuvable');
    const chassis = body.chassisCar || pack.teams[pack.teams.length - 1].car;
    const car = S.content.cars[chassis];
    if (!car) throw new Error('Châssis introuvable');
    const baseSkin = body.liverySkin && car.skins[body.liverySkin] ? body.liverySkin : Object.keys(car.skins).find(k => !k.startsWith(Liv.PREFIX));
    const startRating = { easy: 92, normal: 86, hard: 80 }[body.level || 'normal'];
    // pilote dont on reprend la livree (pour repeindre les numeros) et son coequipier
    let baseNumber = null, mateSkin = null, mateNumber = null;
    for (const t of pack.teams) {
      const ds = t.drivers.concat(t.reserves || []);
      const i = ds.findIndex(d => d.car === chassis && d.skin === baseSkin);
      if (i < 0) continue;
      baseNumber = ds[i].number;
      const m = ds.find((d, k) => k !== i && d.car === chassis && d.number && d.number !== baseNumber);
      if (m) { mateSkin = m.skin; mateNumber = m.number; }
      break;
    }
    const extra = { id: 'myteam', lineage: null, name: body.teamName || 'Mon Écurie', fullName: body.teamName || 'Mon Écurie', color: body.color || '#00b4ff',
      car: chassis, baseSkin, baseNumber, mateSkin, mateNumber, rating: startRating, official: true, extra: true };
    const mateId = body.teammate;
    save.season = Modes.newSeason(c, { packId: body.packId, team: 'myteam', seat: 0, extraTeam: extra, cfg: { seats: Object.assign(require('./lib/grid').defaultSeats(pack), { myteam: [null, mateId] }) } });
    // le coequipier quitte son ancien baquet
    for (const [tid, seats] of Object.entries(save.season.cfg.seats)) {
      if (tid === 'myteam') continue;
      const i = seats.indexOf(mateId);
      if (i >= 0) { seats[i] = null; Modes.fillSeat(c, save.season.cfg, pack, tid, i); }
    }
    for (const t of pack.teams) save.season.cfg.teams[t.id] = Object.assign({ rating: t.rating, baseRating: t.rating }, save.season.cfg.teams[t.id] || {});
    const pool = require('./lib/grid').driverPool(pack, []);
    const mate = pool[mateId];
    save.myteam = { name: extra.name, color: extra.color, chassis, baseSkin, budget: { easy: 30, normal: 20, hard: 12 }[body.level || 'normal'],
      startBallast: { easy: 15, normal: 30, hard: 45 }[body.level || 'normal'], startRestrictor: { easy: 2, normal: 4, hard: 6 }[body.level || 'normal'],
      rd: { engine: 0, chassis: 0, reliability: 0, driver: 0 }, mateBase: mate && mate.rating ? mate.rating : 78, log: [] };
    Modes.applyMyTeam(save);
    save.name = save.name || (extra.name + ' — ' + save.season.label);
  } else if (type === 'career') {
    const tpl = body.template ? Modes.careerTemplates(c, body.cat).find(t => t.id === body.template) : null;
    const pathStages = body.stages || (tpl && tpl.stages);
    if (!pathStages || !pathStages.length) throw new Error('Parcours de carrière vide');
    save.career = { path: pathStages, stageIdx: 0, rep: body.realistic === false ? 50 : 25, titles: 0, wins: 0, podiums: 0, poles: 0, offers: null, title: tpl ? tpl.title : 'Carrière personnalisée', cat: CATS.get(body.cat) ? body.cat : CATS.ofLevel(pathStages[0].level), format: [25, 50, 75, 100].includes(+body.format) ? +body.format : 100 };
    const first = pathStages[0];
    let team = body.team;
    if (!team) {
      const pack = first.level === 'F1' ? c.packs.find(p => p.id === first.packId) : Modes.juniorPack(c, first.level, first.year);
      const teams = pack.teams.filter(t => t.official);
      team = teams[teams.length - 1].id;
    }
    Modes.startCareerStage(c, save, { team, seat: body.seat, rounds: body.rounds });
    save.name = save.name || ('Carrière — ' + store.profile().name);
  } else throw new Error('Mode inconnu');
  save.summary = summaryOf(save);
  save.card = cardOf(save);
  return store.save(save);
}

function customRound(c, season, body) {
  const year = season.year;
  let r = null;
  if (body.event) {
    const cal = Modes.buildCalendar(c, year, season.level, Modes.getPack(c, season), { keepMissing: true }).rounds;
    r = cal.find(x => x.event === body.event) || null;
    if (!r) {
      const ci = CI.circuit(body.event);
      if (ci) {
        const t = TR.resolve(c.content, body.event, year, { gridSize: 22, hint: Modes.packHint(Modes.getPack(c, season)) });
        r = { event: body.event, circuit: ci.id, gp: ci.gp, name: ci.name, country: ci.country, flag: ci.flag, date: year + '-07-01', sprint: false,
          track: t && t.track, layout: t && t.layout, trackName: t && t.name, pitboxes: t ? t.pitboxes : 0, results: {} };
      }
    }
  }
  if (body.track) {
    const tr = S.content.tracks[body.track];
    const L = tr && tr.layouts[body.layout || ''];
    if (!L) throw new Error('Circuit introuvable');
    const cid = TR.circuitOfTrack(body.track);
    const ci = cid ? CI.circuit(cid) : null;
    r = Object.assign(r || { event: cid || 'custom', circuit: cid || 'custom', gp: ci ? ci.gp : 'Course libre', name: ci ? ci.name : L.name, country: L.country, flag: ci ? ci.flag : '', date: year + '-07-01', sprint: false, results: {} },
      { track: body.track, layout: body.layout || '', trackName: L.name, pitboxes: L.pitboxes, km: cid ? null : (L.length ? L.length / 1000 : null) });
  }
  if (!r || !r.track) throw new Error('Choisis un circuit installé');
  r.round = 1; r.status = 'pending'; r.results = {};
  if (body.weather) r.weather = body.weather;
  if (body.hour != null && body.hour !== '') r.hour = +body.hour;
  r.sprint = !!body.sprint && year >= 2021;
  return r;
}

// Penalites F1 Edition : seulement pour le joueur, si active a ce lancement
function penaltyOpts(ev) {
  let km = 5; try { km = (require('./lib/data/circuits').circuit(ev.circuitId) || {}).km || 5; } catch (e) { /* */ }
  const fillQuali = { entries: ev.entries, km, seed: ev.id || 'q', wet: !!(ev.weather && ev.weather.wet) };
  // l'appli Strategie IA enregistre les tours de course : sans tours enregistres, la course n'a pas ete courue (seance passee)
  const recorder = U.exists(path.join(CFG.acRoot, 'apps', 'lua', 'Gaby_Strategie_IA', 'Gaby_Strategie_IA.lua'));
  if (!ev.f1ePenalties) return { fillQuali, recorder };
  // regle des deux gommes : seulement en Grand Prix (pas en sprint) ; la penalite depasse le temps d'un arret, comme ca ne pas s'arreter ne paie jamais
  // (desactivable par categorie : F3, F4, Formula E… n'ont pas cette regle)
  return { penaltyCar: ev.entries.findIndex(e => e.isPlayer), tolerance: 3, seconds: 10, fillQuali, recorder, tyreRule: ev.step !== 'sprint' && ev.f1eTyreRule !== false, tyreSeconds: 30 };
}

// Fiche resume d'une partie (ecran "Continuer")
const CARD_V = 2; // a augmenter quand le contenu de la carte change : les parties existantes sont refaites
function cardOf(save) {
  if (!save.season) return null;
  const st = Modes.standings(save.season);
  const me = st.drivers.findIndex(d => d.id === 'player');
  let team = st.teams.find(t => t.id === save.season.cfg.player.team);
  // ecurie creee par le joueur (livree perso, Mon ecurie) : elle est dans la partie, pas dans le pack
  if (!team) team = (save.season.cfg.extraTeams || []).find(t => t.id === save.season.cfg.player.team);
  if (!team) { try { const pk = Modes.getPack(ctx(), save.season); team = (pk && pk.teams.find(t => t.id === save.season.cfg.player.team)) || {}; } catch (e) { team = {}; } }
  const done = save.season.calendar.filter(r => r.status === 'done');
  const last = done[done.length - 1];
  const lastRes = last && last.results && last.results.gp;
  const lastPos = lastRes ? lastRes.order.findIndex(o => o.id === 'player') : -1;
  return { v: CARD_V, season: save.season.label, year: save.season.year, team: team.name || save.season.cfg.player.team, color: team.color, pos: me >= 0 ? me + 1 : null, points: me >= 0 ? st.drivers[me].points : 0,
    done: st.done, total: st.total, money: save.career ? save.career.money : null, stage: save.career ? (save.career.stageIdx + 1) + '/' + save.career.path.length : null,
    last: last ? { gp: last.gp, flag: last.flag, pos: lastPos >= 0 ? lastPos + 1 : null, dnf: lastPos >= 0 && lastRes.order[lastPos].dnf } : null, rep: save.career ? save.career.rep : null,
    level: save.season.level || 'F1', preview: playerPreview(save),
    // categories ou la carriere apparait : celle ou elle a ete lancee (anciennes carrieres : la F1) et celle de la saison en cours
    cats: save.career ? Array.from(new Set([save.career.cat || 'f1', CATS.ofLevel(save.season.level)])) : null,
    // manches passees : courues, mais aussi sautees ou sans circuit (une course interrompue puis passee compte)
    passed: save.season.calendar.filter(r => r.status === 'done' || r.status === 'skipped' || r.status === 'missing').length };
}

// photo de la voiture du joueur (cartes de carriere et de sauvegarde)
function playerPreview(save) {
  try {
    const pl = save.season.cfg.player;
    const pk = Modes.getPack(ctx(), save.season);
    const t = pk && pk.teams.find(x => x.id === pl.team);
    const d = t && (t.drivers[pl.seat || 0] || t.drivers[0]);
    const own = !t && (save.season.cfg.extraTeams || []).find(x => x.id === pl.team);
    if (own && own.car && own.baseSkin) return '/img/car/' + encodeURIComponent(own.car) + '/' + encodeURIComponent(own.baseSkin) + '/preview.jpg';
    return d ? '/img/car/' + encodeURIComponent(d.car) + '/' + encodeURIComponent(d.skin) + '/preview.jpg' : null;
  } catch (e) { return null; }
}
// cartes des parties : celles d'une ancienne version sont refaites une fois (contenu analyse)
function savesWithCards() {
  const list = store.listSaves();
  if (!S.content) return list;
  for (const x of list) {
    if (!x.card || x.card.v === CARD_V) continue;
    try { const sv = store.load(x.id); if (sv && sv.season) { sv.card = cardOf(sv); store.save(sv, true); x.card = sv.card; } } catch (e) { /* partie illisible : carte gardee */ }
  }
  return list;
}
function summaryOf(save) {
  if (!save.season) return '';
  const st = Modes.standings(save.season);
  const me = st.drivers.findIndex(d => d.id === 'player');
  return save.season.label + ' · manche ' + st.done + '/' + st.total + (me >= 0 ? ' · P' + (me + 1) + ' (' + st.drivers[me].points + ' pts)' : '');
}

// ------------------------------------------------------------ lancement
function weatherNameMapper() {
  const have = new Set((S.content.weather || []).map(w => w.toLowerCase()));
  return name => {
    if (!have.size || have.has(name.toLowerCase())) return name;
    const fallback = ['sol_05_broken_clouds', 'sol_03_scattered_clouds', 'sol_01_clear', '3_clear'].find(w => have.has(w));
    return fallback || name;
  };
}

function prepareSkins(ev) {
  const prof = store.profile();
  const made = [];
  for (const j of ev.jobs || []) {
    if (!j.base) continue;
    try {
      const spec = { acRoot: CFG.acRoot, car: j.car, base: j.base, id: j.id, ui: j.ui, numbers: store.settings().repaintNumbers === false ? null : j.numbers };
      if (j.kind === 'player') {
        // ton casque, avec les sponsors de l'ecurie de cette voiture (si active)
        spec.helmetFiles = prof.helmets || {};
        spec.cspHelmets = prof.cspHelmets || {};
      } else if (j.donor) {
        const own = Liv.helmetFilesOfSkin(CFG.acRoot, j.donor.car, j.donor.skin);
        const baseFiles = new Set(Liv.helmetFilesOfSkin(CFG.acRoot, j.car, j.base) ? Object.keys(Liv.helmetFilesOfSkin(CFG.acRoot, j.car, j.base)) : []);
        spec.helmetFiles = {};
        for (const [k, v] of Object.entries(own)) if (baseFiles.has(k)) spec.helmetFiles[k] = v;
        spec.cspFromSkinIni = Liv.skinIniOf(CFG.acRoot, j.donor.car, j.donor.skin);
      }
      const r = Liv.makeSkin(spec);
      j.entry.skin = r.id;
      const sk = Content.scanSkin(r.dir, r.id);
      if (S.content.cars[j.car]) S.content.cars[j.car].skins[r.id] = sk;
      made.push({ skin: j.car + '/' + r.id, driver: j.ui.drivername, numbers: r.numbers ? r.numbers.repainted : null, reused: !!r.reused });
    } catch (e) {
      console.error('Livrée', j.car, j.base, e.message);
    }
  }
  return made;
}

function launchNext(save, opts) {
  opts = opts || {};
  if (save.pending && save.pending.status !== 'done') {
    // relance : l'ancien lancement est abandonne tant que le jeu n'est pas reellement en piste
    if (Game.isAcRunning()) throw new Error('Assetto Corsa est encore ouvert : ferme-le avant de relancer.');
    save.pending = null;
  }
  Modes.ensureCareerDev(save);
  try { Modes.PU.autoFit(save, Modes.puFull(save)); } catch (e) { /* */ }
  const c = ctx();
  const ev = Modes.prepareEvent(c, save);
  if (opts.simulate) {
    Modes.simulateEvent(save, ev);
    afterApply(save);
    return { simulated: true };
  }
  const made = prepareSkins(ev);
  const st = save.settings;
  const year = save.season.year;
  const isF1 = save.season.level === 'F1';
  const rules = f1Rules(st, year, isF1, ev.step === 'sprint', save.season.level);
  rules.sc = rules.sc && !!ev.safetyCar;
  rules.scCar = ev.safetyCar ? ev.safetyCar.label : null;
  try {
    // la voiture de securite doit toujours suivre la grille (sinon Nuzzi prend le dernier pilote F1 comme safety car)
    Apps.applyF1Rules(CFG.acRoot, st.applyNuzzi !== false ? rules : { sc: rules.sc });
  } catch (e) { console.error('Nuzzi', e.message); }
  // apps Lua autorisees sur ce circuit (arrets et pneus des IA) : sans ca, Nuzzi Pit demande un clic manuel
  let physics = null;
  try { physics = Apps.ensureTrackPhysics(CFG.acRoot, ev.track, ev.layout); } catch (e) { physics = { ok: false, reason: e.message }; }
  // aides & realisme (degats, usure, essence, ABS…) : ceux de la partie, sinon les reglages generaux du launcher
  const assistsOf = () => Object.assign({}, store.settings().assists || {}, (save.settings && save.settings.assists) || {});
  try { const as = assistsOf(); if (Object.keys(as).length) Apps.writeAssists(CFG.docsAc, as); } catch (e) { console.error('Aides', e.message); }
  // essence : meme quantite pour tous (pas de ravitaillement en F1), assez pour la course + marge
  const trackLay0 = S.content.tracks[ev.track] && S.content.tracks[ev.track].layouts[ev.layout || ''];
  let fuelL = null;
  try {
    const as = assistsOf();
    const fp = require('./lib/fuel').plan(CFG.acRoot, ev.entries.map(e => e.model), ev.sessions.find(x => x.type === 'R'), trackLay0 && trackLay0.length, as.FUEL_RATE);
    if (fp) fuelL = fp.litres;
  } catch (e) { console.error('Essence', e.message); }
  ev.f1ePenalties = st.penalties !== false;
  ev.f1eTyreRule = st.tyreRule !== false;
  // pieces du joueur : perte de puissance liee a l'usure + panne eventuelle decidee ici (declenchee en jeu par l'appli Lua)
  ev.puFail = null; ev.puChecked = true;
  try {
    const pl = Modes.PU.prelaunch(save, ev, Modes.puFull(save));
    const pe = pl && ev.entries.find(e => e.isPlayer);
    if (pe && pl.loss > 0) {
      const tot = (pe.restrictor || 0) + pl.loss, r0 = Math.floor(tot + 0.5);
      pe.restrictor = r0; pe.ballast = Math.round((pe.ballast || 0) + Math.max(0, tot - r0) * 7.5);
    }
    if (pl && pl.fail) ev.puFail = pl.fail;
    ev.puLoss = pl ? pl.loss : 0;
  } catch (e) { console.error('Pieces', e.message); }
  try { Apps.writeAiConfig(CFG.acRoot, { player: playerFirstName(), assist: st.aiAssist != null ? st.aiAssist : 1, stability: st.aiAssist !== 0, fuelRace: fuelL, penalties: ev.f1ePenalties,
    mate: -1, // maj161 : plus de regles coequipier, il conduit comme les autres IA
    mpGhost: mpGhostIndex(save, ev), puFail: ev.puFail, baseMult: st.timeMult || 1, raceMult: Math.round(Math.min(12, Math.max(1, 100 / (+st.distancePct || 100))) * (st.timeMult || 1) * 100) / 100, radio: ({ all: 2, important: 1, off: 0 })[st.engineerRadio || 'important'], laps: ((ev.sessions.find(x => x.type === 'R') || {}).laps) || 0,
    voice: st.engineerVoice !== false, engAi: st.engineerAi || 'auto', enginePort: PORT, voiceVol: st.engineerVolume != null ? Math.max(0, Math.min(100, +st.engineerVolume || 0)) : 80, status: (() => { try { const x = Modes.EXTRA.status(save); return x ? x.level : 0; } catch (e) { return 0; } })(), drsLap: rules && rules.drsLap, vsc: !!(rules && rules.vsc), wear: (() => { const w = parseFloat(assistsOf().TYRE_WEAR); return w > 0 ? w : 1; })(),
    gpLaps: (() => { try { return Modes.lapsFor(save.season.calendar[ev.roundIdx], st.distancePct || 100, false, save.season.level); } catch (e) { return 0; } })(),
    pts: (() => { try { return save.season.year && CATS.ofLevel(save.season.level) === 'f1' ? RU.racePoints(save.season.year).length : ((SER.get(save.season.level) || {}).points || []).length; } catch (e) { return 0; } })(),
    mode: save.type, career: !!save.career, cat: CATS.ofLevel(save.season.level), track: ev.track, car: (ev.entries.find(e => e.isPlayer) || {}).model,
    sprint: ev.step === 'sprint', tyreRule: ev.f1eTyreRule, redFlag: false, setup: st.engineerSetup !== false, parcFerme: st.parcFerme !== false && save.type !== 'quick', trackKey: save.id + '_' + ev.roundIdx + '_' + ev.step, downforce: Apps.downforceOf((save.season.calendar[ev.roundIdx] || {}).circuit || TR.circuitOfTrack(ev.track)) }); } catch (e) { console.error('IA', e.message); }
  try { if (mpGhostIndex(save, ev) > 0) MP.ghostStart(); else MP.ghostStop(); } catch (e) { console.error('Fantome', e.message); }
  try { Apps.writeGrid(CFG.acRoot, ev.entries, save.season && save.season.year); } catch (e) { /* widgets facultatifs */ }
  // objectifs du week-end : seulement en carriere (en championnat, course rapide ou partie a deux sans carriere, la fenetre reste vide)
  try { const ob = save.career ? objectivesFor(save, ev) : { title: '', list: [] }; Apps.writeObjectives(CFG.acRoot, ob.title, ob.list); } catch (e) { console.error('Objectifs', e.message); }
  // voix de l'ingenieur : noms des pilotes de cette course (en arriere-plan, pret en quelques secondes)
  const base = U.readIni(path.join(CFG.docsAc, 'cfg', 'race.ini')) || {};
  const round = save.season.calendar[ev.roundIdx];
  // meteo qui change pendant la course : plan joue par le controleur « f1e_meteo » (sinon meteo fixe de Pure)
  let wPlan = null;
  try {
    wPlan = RI.weatherPlan({ weather: ev.weather, weatherSeed: ev.weatherSeed, date: ev.date, circuitId: round.circuit !== 'custom' ? round.event : null, sessions: ev.sessions }, st.weatherChange || 'auto');
    if (wPlan && !Apps.ensureWeatherController(CFG.acRoot, path.join(__dirname, 'extras', 'f1e_meteo'))) wPlan = null;
    Apps.writeWeatherPlan(CFG.acRoot, wPlan, save.id + '_' + ev.roundIdx + '_' + ev.step);
  } catch (e) { console.error('Meteo', e.message); wPlan = null; }
  const trackLay = S.content.tracks[ev.track] && S.content.tracks[ev.track].layouts[ev.layout || ''];
  const built = RI.build({
    track: ev.track, layout: ev.layout, circuitId: round.circuit !== 'custom' ? round.event : null, date: ev.date, hour: ev.hour,
    timeMult: st.timeMult || 1, weather: ev.weather, weatherSeed: ev.weatherSeed, sessions: ev.sessions,
    entries: ev.entries.map(e => ({ model: e.model, skin: e.skin, name: e.name, nat: e.nat, natName: e.natName, level: e.level, aggression: e.aggression, ballast: e.ballast, restrictor: e.restrictor }))
      .concat(ev.safetyCar ? [Object.assign({}, ev.safetyCar, { isSafetyCar: true })] : []),
    fuel: fuelL, startingPosition: ev.startingPosition, penalties: false, // penalites de coupe d'AC remplacees par celles du launcher
    jumpStart: st.jumpStart, trackState: st.trackState === 'auto' ? null : st.trackState,
    geo: trackLay && trackLay.geo, base,
  }, { weatherName: weatherNameMapper(), weatherController: wPlan ? 'f1e_meteo' : CFG.weatherController });
  const iniFile = path.join(DATA, 'courses', ev.id + '.ini');
  const info = Game.launch({ iniText: built.text, iniFile, acRoot: CFG.acRoot, docsAc: CFG.docsAc, method: st.launchMethod || 'cm', cmExe: CFG.cmExe });
  if (!info.simulated) { try { require('./lib/winhelp').handoff(); } catch (e) { /* ignore */ } } // AC passe devant le launcher
  try { const as = assistsOf(); if (Object.keys(as).length) Apps.enforceAssists(CFG.docsAc, as); } catch (e) { /* ignore */ }
  delete ev.jobs;
  ev.entries = ev.entries.map(e => ({ id: e.id, name: e.name, nat: e.nat, number: e.number, teamId: e.teamId, teamName: e.teamName, color: e.color, model: e.model, skin: e.skin, level: e.level, aggression: e.aggression, isPlayer: e.isPlayer, ballast: e.ballast, restrictor: e.restrictor }));
  save.pending = Object.assign(ev, { status: 'launched', launchedAt: info.started, method: info.method, cm: info.cm, iniFile, weatherLabel: built.weatherLabel + (wPlan ? ' · ' + wPlan.label : ''), weatherKey: built.weather, weatherChange: wPlan ? wPlan.phases : null,
    ambient: built.ambient, road: built.road, startHour: built.startHour, skinsMade: made, sawRunning: false, rules, physics: physics && { ok: physics.ok, changed: !!physics.changed, reason: physics.reason } });
  round.weather = round.weather || (st.weather === 'auto' ? built.weather : round.weather);
  store.save(save);
  return save.pending;
}

// ------------------------------------------------------------ contre-la-montre (hotlap seul en piste, fantome, records)
function ttData() { return store.get('timetrial.json', { car: null, records: {}, pending: null }); }
function ttSave(d) { store.set('timetrial.json', d); return d; }
function ttKey(track, layout, car) { return track + '|' + (layout || '') + '|' + car; }
function ttView(d) {
  const out = Object.assign({}, d);
  if (d.car) {
    const pk = S.packs.find(p => p.id === d.car.packId);
    const t = pk && pk.teams.find(x => x.id === d.car.team);
    out.carInfo = pk && t ? { year: pk.year, pack: pk.label || pk.title, team: t.name, color: t.color, car: t.car, carName: S.content.cars[t.car] ? S.content.cars[t.car].name : t.car,
      preview: t.drivers[d.car.seat || 0] ? teamPreview(t.drivers[d.car.seat || 0].car, t.drivers[d.car.seat || 0].skin) : null } : null;
    // circuits proposes : calendrier de l'annee (circuits installes), puis tous les autres
    if (pk) {
      const cal = Modes.buildCalendar(ctx(), pk.year, 'F1', pk).rounds;
      out.circuits = cal.map(r => ({ track: r.track, layout: r.layout || '', name: r.trackName, gp: r.gp, flag: r.flag, circuit: r.event, date: r.date }));
    }
  }
  return out;
}
function ttLaunch(b) {
  const d = ttData();
  if (d.pending && d.pending.status !== 'done') {
    if (Game.isAcRunning()) throw new Error('Assetto Corsa est encore ouvert : ferme-le avant de relancer.');
    d.pending = null;
  }
  if (!d.car) throw new Error('Choisis d\'abord ta voiture.');
  const c = ctx();
  const pack = c.packs.find(p => p.id === d.car.packId);
  if (!pack) throw new Error('Voitures introuvables');
  const tr = S.content.tracks[b.track];
  const L = tr && tr.layouts[b.layout || ''];
  if (!L) throw new Error('Circuit introuvable');
  // ta voiture : meme livree que dans les autres modes (ton numero, ton casque)
  const season = Modes.newSeason(c, { packId: pack.id, team: d.car.team, seat: d.car.seat || 0 });
  const g = require('./lib/grid').build({ pack, cfg: Object.assign({}, season.cfg), profile: c.profile, circuitId: null, seed: 'tt', playerSkins: c.playerSkins,
    settings: { difficulty: 90, spread: 4, aggression: 30, maxCars: 40, perfMode: 'off' } });
  const me = g.entries.find(e => e.isPlayer);
  const ev = { entries: [me], jobs: g.jobs.filter(j => j.entry === me) };
  me.ballast = 0; me.restrictor = 0;
  const made = prepareSkins(ev);
  const cid = TR.circuitOfTrack(b.track);
  const st = store.settings();
  const base = U.readIni(path.join(CFG.docsAc, 'cfg', 'race.ini')) || {};
  try { Apps.ensureTrackPhysics(CFG.acRoot, b.track, b.layout); } catch (e) { /* facultatif ici */ }
  try { const as = st.assists; if (as) Apps.writeAssists(CFG.docsAc, as); } catch (e) { console.error('Aides', e.message); }
  const date = (b.date || (pack.year + '-07-01'));
  const built = RI.build({ track: b.track, layout: b.layout || '', circuitId: cid, date, hour: b.hour != null && b.hour !== '' ? +b.hour : 14, timeMult: 1,
    weather: b.weather || 'clear', weatherSeed: 'tt' + Date.now(), sessions: [{ type: 'H' }], ghost: b.ghost !== false,
    entries: [{ model: me.model, skin: me.skin, name: me.name, nat: me.nat, natName: me.natName }], penalties: true, trackState: 'optimum',
    geo: L.geo, base }, { weatherName: weatherNameMapper(), weatherController: CFG.weatherController });
  try { Apps.clearLauncherState(CFG.acRoot, { track: b.track, car: me.model }); } catch (e) { /* */ }
  const iniFile = path.join(DATA, 'courses', 'tt_' + Date.now() + '.ini');
  const info = Game.launch({ iniText: built.text, iniFile, acRoot: CFG.acRoot, docsAc: CFG.docsAc, method: st.launchMethod || 'cm', cmExe: CFG.cmExe });
  if (!info.simulated) { try { require('./lib/winhelp').handoff(); } catch (e) { /* ignore */ } } // AC passe devant le launcher
  try { const as = store.settings().assists; if (as) Apps.enforceAssists(CFG.docsAc, as); } catch (e) { /* ignore */ }
  d.pending = { kind: 'tt', status: 'launched', launchedAt: info.started, track: b.track, layout: b.layout || '', trackName: L.name, car: me.model, skin: me.skin,
    carName: S.content.cars[me.model] ? S.content.cars[me.model].name : me.model, team: me.teamName, color: me.color, year: pack.year, weather: built.weather, weatherLabel: built.weatherLabel,
    ambient: built.ambient, road: built.road, title: 'Contre-la-montre — ' + L.name, entries: [{ name: me.name, teamName: me.teamName, color: me.color, isPlayer: true }], sessions: [{ type: 'H' }], skinsMade: made, sawRunning: false };
  ttSave(d);
  return d.pending;
}
// Vue 360° : courte seance d'essais seul sur la piste de drag, l'app F1E Rendu 360 photographie la voiture
// Pendant les rendus, la chaleur de l'echappement (« heat shimmer » de CSP) brouille l'arriere de la voiture : coupee le temps
// de la seance (particles_fx.ini, copie de sauvegarde), puis remise comme avant
function shimmerFile() { return path.join(CFG.docsAc, 'cfg', 'extension', 'particles_fx.ini'); }
function shimmerOff() {
  try {
    const f = shimmerFile(), bak = f + '.bak_f1e_rendu';
    if (!fs.existsSync(f)) return;
    const txt = fs.readFileSync(f, 'utf8');
    if (!/REWORKED_HEAT_SHIMMER\s*=\s*1/.test(txt)) return;
    if (!fs.existsSync(bak)) fs.copyFileSync(f, bak);
    fs.writeFileSync(f, txt.replace(/REWORKED_HEAT_SHIMMER\s*=\s*1/, 'REWORKED_HEAT_SHIMMER=0'));
  } catch (e) { console.error('shimmer', e.message); }
}
function shimmerRestore() {
  try { const f = shimmerFile(), bak = f + '.bak_f1e_rendu'; if (fs.existsSync(bak)) { fs.copyFileSync(bak, f); fs.unlinkSync(bak); } } catch (e) { console.error('shimmer', e.message); }
}
setTimeout(() => { if (!require('./lib/acrender').busy()) shimmerRestore(); }, 3000);
setInterval(() => { try { const AR = require('./lib/acrender'); if (!AR.busy() && !Game.isAcRunning()) AR.makeThumbs(DATA, CFG.acRoot); } catch (e) { /* */ } }, 120000);
setTimeout(() => { try { require('./lib/acrender').makeThumbs(DATA, CFG.acRoot); } catch (e) { /* */ } }, 75000); // apres le demarrage, pour ne pas ralentir l'interface

// couleurs des bandes pour une livree : celles de son ecurie, l'annee de la saison ou elle apparait
// Livrees speciales : couleur dominante de la voiture -> bandes ; les photos deja faites avec d'autres bandes sont supprimees (elles se referont)
function recolorSpecials(done) {
  const T = require('./lib/data/teams');
  const LC = require('./lib/livcolors');
  const AR = require('./lib/acrender');
  const items = [];
  const seen = new Set();
  for (const pk of S.packs) for (const t of pk.teams) for (const d of t.drivers.concat(t.reserves || [])) for (const v of Object.values(d.variants || {})) {
    const key = v.car + '/' + v.skin;
    if (seen.has(key) || v.skin === d.skin) continue;
    seen.add(key);
    items.push({ key, std: v.car + '/' + d.skin, stdFile: path.join(CFG.acRoot, 'content', 'cars', v.car, 'skins', d.skin, 'preview.jpg'), car: v.car, skin: v.skin, team: T.bandColors(t.lineage || t.id, pk.year, t.color), file: path.join(CFG.acRoot, 'content', 'cars', v.car, 'skins', v.skin, 'preview.jpg') });
  }
  // voitures normales : celles dont le tableau BANDS ne couvre pas l'annee (ou hors packs) -> couleur dominante de l'apercu, sinon la couleur de repli peut etre fausse
  const packBy = {};
  for (const pk of S.packs) for (const t of pk.teams) for (const d of t.drivers.concat(t.reserves || [])) for (const v of [{ car: d.car, skin: d.skin }].concat(Object.values(d.variants || {}))) packBy[v.car + '/' + v.skin] = { t, year: pk.year };
  for (const car of Object.values(S.content.cars)) for (const skin of Object.keys(car.skins || {})) {
    const key = car.id + '/' + skin;
    if (seen.has(key)) continue;
    const dir = AR.dirOf(DATA, car.id, skin);
    if (!fs.existsSync(path.join(dir, 'id.json'))) continue;
    const pb = packBy[key];
    let team;
    if (pb) { if (T.bandsCovered(pb.t.lineage || pb.t.id, pb.year)) continue; team = T.bandColors(pb.t.lineage || pb.t.id, pb.year, pb.t.color); }
    else { const sp = S.playerSkins.find(x => x.car === car.id && x.skin === skin); const mj = U.readJson(path.join(dir, 'meta.json'), {}) || {}; team = T.bandColors(sp && sp.lineage, car.year || 0, mj.color); if (sp && sp.lineage && T.bandsCovered(sp.lineage, car.year || 2026)) continue; }
    seen.add(key);
    items.push({ key, car: car.id, skin, team, file: path.join(CFG.acRoot, 'content', 'cars', car.id, 'skins', skin, 'preview.jpg') });
  }
  // couleurs de bandes corrigees dans le tableau (ex. Alpine 2021 sans rose, Aston Martin 2021 avec rose BWT) : leurs photos se refont
  let redone = 0;
  for (const [key, pb] of Object.entries(packBy)) {
    if (!T.bandsRedone(pb.t.lineage || pb.t.id, pb.year)) continue;
    const i = key.indexOf('/'); const dir = AR.dirOf(DATA, key.slice(0, i), key.slice(i + 1));
    try { if (!fs.existsSync(path.join(dir, 'id.json'))) continue; const idj = U.readJson(path.join(dir, 'id.json'), {}) || {}; if (idj.bands) continue;
      for (const f of fs.readdirSync(dir)) if (/^(s\d+_)?\d{2,3}(_m)?(_a)?\.(jpg|png)(\.tmp)?$|^status\.json$|^meta\.json$|^resized\.json$|^id\.json$|^rot\.f1v(\.tmp)?$/.test(f)) fs.unlinkSync(path.join(dir, f));
      redone++; } catch (e) { /* tant pis */ }
  }
  if (redone) console.log('Bandes corrigées : ' + redone + ' photos à refaire');
  const todo = items.filter(x => U.exists(x.file));
  const lst = todo.map(x => ({ key: x.key, file: x.file })); const have = new Set(lst.map(x => x.key));
  for (const x of todo) if (x.std && !have.has(x.std) && U.exists(x.stdFile)) { have.add(x.std); lst.push({ key: x.std, file: x.stdFile }); }
  LC.analyze(lst, res => {
    const cache = {}; let changed = 0, purged = 0;
    for (const x of todo) {
      const dom = res[x.key];
      const sd = x.std && res[x.std];
      const b = LC.bandsFor(x.team, dom, (hex, tt, to) => { const c = [1, 3, 5].map(i => parseInt(hex.substr(i, 2), 16)); return '#' + c.map(q => Math.round(q + (to - q) * tt).toString(16).padStart(2, '0')).join(''); }, sd ? sd.white : null);
      cache[x.key] = { hex: dom && dom.hex, share: dom && dom.share, white: dom && dom.white, stdWhite: sd ? sd.white : null, bands: b };
      if (!b) continue;
      changed++;
      const dir = AR.dirOf(DATA, x.car, x.skin);
      try {
        if (!fs.existsSync(dir)) continue;
        const idj = U.readJson(path.join(dir, 'id.json'), {}) || {};
        if (JSON.stringify(idj.bands || null) === JSON.stringify(b)) continue;
        for (const f of fs.readdirSync(dir)) if (/^(s\d+_)?\d{2,3}(_m)?(_a)?\.(jpg|png)(\.tmp)?$|^status\.json$|^meta\.json$|^resized\.json$|^id\.json$|^rot\.f1v(\.tmp)?$/.test(f)) fs.unlinkSync(path.join(dir, f));
        purged++;
      } catch (e) { /* tant pis */ }
    }
    try { fs.writeFileSync(LIVCOL_FILE(), JSON.stringify(cache)); } catch (e) { /* */ }
    console.log('Livrées spéciales : ' + todo.length + ' analysées, ' + changed + ' avec des couleurs propres, ' + purged + ' photos à refaire');
    done && done({ analysed: todo.length, changed, purged });
  });
}

// couleurs des livrees speciales (calculees une fois sur leur apercu, voir lib/livcolors.js)
const LIVCOL_FILE = () => path.join(DATA, 'livery_colors.json');
let _livCol = { mt: -1, v: {} };
function livColCache() { // relu seulement quand le fichier change (appele pour chaque livree d'une page)
  const mt = U.mtime(LIVCOL_FILE());
  if (mt !== _livCol.mt) { try { _livCol = { mt, v: JSON.parse(fs.readFileSync(LIVCOL_FILE(), 'utf8')) }; } catch (e) { _livCol = { mt, v: {} }; } }
  return _livCol.v;
}
function bandsOf(car, skin, color) {
  const T = require('./lib/data/teams');
  for (const pk of S.packs) for (const t of pk.teams) for (const d of t.drivers.concat(t.reserves || [])) {
    if (d.car === car && (d.skin === skin || Object.values(d.variants || {}).some(v => v.skin === skin))) {
      const tb = T.bandColors(t.lineage || t.id, pk.year, t.color);
      if (d.skin !== skin) { const c = livColCache()[car + '/' + skin]; if (c && Array.isArray(c.bands)) return c.bands; }
      return tb;
    }
  }
  const sp = S.playerSkins.find(x => x.car === car && x.skin === skin);
  if (sp && sp.lineage) { const y = (S.content.cars[car] || {}).year || 2026; if (T.bandsCovered(sp.lineage, y)) return T.bandColors(sp.lineage, y, color); const c = livColCache()[car + '/' + skin]; if (c && Array.isArray(c.bands)) return c.bands; return T.bandColors(sp.lineage, y, color); }
  { const c = livColCache()[car + '/' + skin]; if (c && Array.isArray(c.bands)) return c.bands; }
  return T.bandColors(null, 0, color);
}
// Lance une seance de rendu pour une voiture et une ou plusieurs de ses livrees
// Couleur de bande pour les photos : ni trop claire (blanc, creme, gris pale) ni delavee, pour que le fond reste lisible derriere une voiture claire
function fixBand(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  let r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  let h = 0, sat = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  if (d) h = mx === r ? ((g - b) / d + (g < b ? 6 : 0)) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h /= 6;
  let L = l, S = sat;
  if (S < 0.15) L = Math.min(0.55, Math.max(0.3, L)); // gris / blanc : un gris moyen
  else { L = Math.min(L, 0.58); S = Math.max(S, 0.45); }
  const q = L < 0.5 ? L * (1 + S) : L + S - L * S, p = 2 * L - q;
  const f = t => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
  const rgb = S < 1e-6 ? [L, L, L] : [f(h + 1 / 3), f(h), f(h - 1 / 3)];
  return '#' + rgb.map(x => Math.round(x * 255).toString(16).padStart(2, '0')).join('');
}
function launchRender(carId, items, fast, calib, bench) {
  const AR = require('./lib/acrender');
  const car = S.content.cars[carId];
  if (!car) throw new Error('Voiture introuvable');
  items = items.filter(it => car.skins[it.skin]).map(it => Object.assign({}, it, { bands: (it.bands || bandsOf(carId, it.skin, it.color) || []).map(fixBand) }));
  // tes livrees : photographiees avec TON casque (copie de la livree avec ton casque, comme en course)
  const prof = store.profile();
  const hasHelmet = Object.keys(prof.helmets || {}).length || Object.keys(prof.cspHelmets || {}).length;
  if (hasHelmet) for (const it of items) {
    if (!S.playerSkins.some(x => x.car === carId && x.skin === it.skin)) continue;
    try {
      const r = Liv.makeSkin({ acRoot: CFG.acRoot, car: carId, base: it.skin, id: 'photo_' + it.skin, ui: { drivername: prof.name || 'Pilote', team: '', number: prof.number || '' },
        helmetFiles: prof.helmets || {}, cspHelmets: prof.cspHelmets || {} });
      it.renderSkin = r.id;
    } catch (e) { console.error('photo, casque', it.skin, e.message); }
  }
  if (!items.length) throw new Error('Livrée introuvable');
  let track = 'ks_drag', layout = 'drag1000';
  if (!S.content.tracks[track]) throw new Error('Piste « ks_drag » (Kunos) introuvable');
  const L = S.content.tracks[track].layouts[layout] || Object.values(S.content.tracks[track].layouts)[0];
  if (L) layout = L.layout;
  AR.prepare({ acRoot: CFG.acRoot, dataDir: DATA, car: carId, items, fast: !!fast, calib: !!calib, bench: !!bench });
  shimmerOff();
  const base = U.readIni(path.join(CFG.docsAc, 'cfg', 'race.ini')) || {};
  const built = RI.build({ track, layout, circuitId: null, date: '2024-06-21', hour: 15, timeMult: 1, weather: 'clear', weatherSeed: 'rendu',
    sessions: [{ type: 'P', minutes: 60, name: 'Practice' }], entries: [{ model: carId, skin: items[0].renderSkin || items[0].skin, name: 'Rendu 360', nat: '', natName: '' }],
    penalties: false, trackState: 'optimum', geo: L && L.geo, base }, { weatherName: weatherNameMapper(), weatherController: CFG.weatherController });
  const st = store.settings();
  try { Apps.clearLauncherState(CFG.acRoot, { track, car: carId }); } catch (e) { /* */ } // pas de menu Nuzzi sur les photos
  Game.launch({ iniText: built.text, iniFile: path.join(DATA, 'courses', 'rendu_' + Date.now() + '.ini'), acRoot: CFG.acRoot, docsAc: CFG.docsAc, method: st.launchMethod || 'cm', cmExe: CFG.cmExe });
  return { started: true, n: items.length };
}

// Toutes les livrees utilisees par le launcher (saisons F1 + autres championnats + tes livrees), regroupees par voiture
// livrees d'une saison (pack F1 ou autre championnat)
function packLiveries(packId) {
  const pk = seriesOf(packId) ? seriesPack(packId) : S.packs.find(p => p.id === packId);
  if (!pk) return [];
  const out = [];
  for (const t of pk.teams) {
    const bands = require('./lib/data/teams').bandColors(t.lineage || t.id, pk.year, t.color);
    for (const d of t.drivers) {
      out.push({ car: d.car, skin: d.skin, color: t.color, bands });
      for (const v of Object.values(d.variants || {})) out.push({ car: v.car, skin: v.skin, color: t.color, bands });
    }
    for (const o of ownLiveries(t)) out.push({ car: o.car, skin: o.skin, color: t.color, bands });
  }
  // tes propres livrees sur les voitures de ce plateau (meme sans ecurie correspondante) + toutes les livrees d'une voiture unique
  const cs = new Set(pk.cars || []);
  for (const x of S.playerSkins) if (cs.has(x.car)) out.push({ car: x.car, skin: x.skin, color: '#f5c400' });
  if (!pk.junior && (pk.cars || []).length === 1) for (const l of carLiveries(pk.cars[0])) out.push({ car: pk.cars[0], skin: l.skin, color: l.own ? '#f5c400' : (pk.teams[0] && pk.teams[0].color) || '#e10600' });
  return out;
}
// file des photos memorisee quelques secondes : elle couvre toutes les livrees installees (des milliers), et le lot la relit toutes les 2 s
const RQ_MEMO = new Map();
function renderQueue(scopePackId) {
  const k = scopePackId || '';
  const m = RQ_MEMO.get(k);
  if (m && m.content === S.content && Date.now() - m.t < 15000) return m.v; // nouveau scan : on recompte tout de suite
  const v = renderQueueNow(scopePackId);
  RQ_MEMO.set(k, { t: Date.now(), v, content: S.content });
  return v;
}
function renderQueueNow(scopePackId) {
  const AR = require('./lib/acrender');
  // voiture ou selection du showroom : memes livrees et memes couleurs que la file complete, limitees a ces voitures
  const only = require('./lib/categories/showroom').selection(S, scopePackId);
  if (scopePackId && !only) {
    const m = new Map();
    for (const l of packLiveries(scopePackId)) { if (!m.has(l.car)) m.set(l.car, new Map()); if (!m.get(l.car).has(l.skin)) m.get(l.car).set(l.skin, l.color); }
    const cars = []; let total = 0, done = 0;
    for (const [car, mm] of m) { const items = []; for (const [skin, color] of mm) { total++; if (AR.isReadyFast(DATA, car, skin)) done++; else items.push({ skin, color }); } if (items.length) cars.push({ car, items }); }
    return { cars, total, done };
  }
  // d'abord les livrees des plateaux (pilotes des saisons et championnats), ensuite les autres livrees installees
  const first = new Map(), later = new Map();
  let target = first;
  const add = (car, skin, color) => {
    if (!car || !skin || !S.content.cars[car] || !S.content.cars[car].skins[skin]) return;
    if (target === later && first.has(car) && first.get(car).has(skin)) return;
    if (!target.has(car)) target.set(car, new Map());
    const m = target.get(car);
    if (!m.has(skin)) m.set(skin, color);
  };
  for (const pk of S.packs.slice().sort((a, b) => b.year - a.year)) for (const t of pk.teams) for (const d of t.drivers) add(d.car, d.skin, t.color);
  // livrees speciales (Grand Prix particuliers) des pilotes
  for (const pk of S.packs.slice().sort((a, b) => b.year - a.year)) for (const t of pk.teams) for (const d of t.drivers.concat(t.reserves || [])) for (const v of Object.values(d.variants || {})) add(v.car, v.skin, t.color);
  const colorOf = {};
  for (const j of S.juniors) for (const v of (j.variants || [])) {
    const jp = Modes.juniorPack(ctx(), j.level, null, v.car);
    if (jp) for (const t of jp.teams) for (const d of t.drivers) { add(d.car, d.skin, t.color); colorOf[d.car] = colorOf[d.car] || t.color; }
  }
  target = later;
  for (const x of S.playerSkins) add(x.car, x.skin, '#f5c400'); // tes propres livrees, ou qu'elles soient
  // toutes les livrees installees de chaque voiture utilisee par un plateau (y compris les packs multi-modeles), pas seulement celles attribuees a un pilote
  for (const pk of S.packs) for (const car of new Set([].concat(pk.cars || [], ...pk.teams.map(t => [t.car].concat(t.altCars || []))))) for (const l of carLiveries(car)) add(car, l.skin, l.own ? '#f5c400' : (pk.teams[0] && pk.teams[0].color) || '#e10600');
  for (const pk of S.packs) if ((pk.cars || []).length === 1) for (const l of carLiveries(pk.cars[0])) add(pk.cars[0], l.skin, l.own ? '#f5c400' : (pk.teams[0] && pk.teams[0].color) || '#e10600');
  for (const j of S.juniors) for (const v of (j.variants || [])) for (const l of (v.liveries || [])) add(v.car, l.skin, l.own ? '#f5c400' : (colorOf[v.car] || '#e10600')); // toutes les livrees installees (visibles dans le showroom)
  // endurance et GT : toutes les livrees des Hypercar, LMP et GT3 installees (memes photos que les monoplaces dans le showroom)
  { const SH = require('./lib/categories/showroom'); for (const k of SH.CAT_CLASSES.endurance) for (const l of SH.liveries(S.content, k)) add(l.car, l.skin, l.color); }
  // et enfin toutes les autres voitures installees (route, GT4, drift, mods...) avec toutes leurs livrees : couleur des bandes prise sur l'apercu
  { const SH = require('./lib/categories/showroom'); for (const x of SH.allCars(S.content).sort((u, v) => String(u.car.name).localeCompare(String(v.car.name)))) for (const sk of x.skins) add(x.car.id, sk.id, null); }
  const cars = [];
  let total = 0, done = 0;
  const wanted = only && new Set(only);
  for (const map of [first, later]) for (const [car, m] of map) {
    if (wanted && !wanted.has(car)) continue;
    const items = [];
    for (const [skin, color] of m) { total++; if (AR.isReadyFast(DATA, car, skin)) done++; else items.push({ skin, color }); }
    if (items.length) cars.push({ car, items });
  }
  return { cars, total, done };
}
const RENDER_BATCH = { active: false, lastEnd: 0, carsDone: 0, error: null };
const AUTO_GREY = '#6b7280'; // voiture surtout blanche, noire ou grise : bandes gris moyen
function renderBatchView(packId) {
  const q = renderQueue(packId || RENDER_BATCH.scope);
  const AR = require('./lib/acrender');
  return { active: RENDER_BATCH.active, scope: RENDER_BATCH.scope || null, total: q.total, done: q.done, carsLeft: q.cars.length, current: AR.currentJob(), error: RENDER_BATCH.error,
    estimateMin: Math.round((q.total - q.done) * 0.08 + q.cars.length * 0.9) };
}
setInterval(() => {
  try {
    const AR = require('./lib/acrender');
    // lot sans surveillance : on ferme tout de suite les fenetres « Assetto Corsa a cesse de fonctionner » (sinon elles attendent un clic)
    if (RENDER_BATCH.active && process.platform === 'win32') for (const exe of ['WerFault.exe', 'WerFaultSecure.exe']) require('child_process').execFile('taskkill', ['/F', '/IM', exe], { windowsHide: true }, () => {});
    const ended = AR.tick(() => Game.isAcRunning());
    // la seance s'est mal terminee (plantage) : on ferme aussi Content Manager, dont une fenetre oui/non pourrait bloquer la suite
    if (ended && RENDER_BATCH.active && process.platform === 'win32' && ended.items.some(it => { try { return JSON.parse(fs.readFileSync(path.join(it.dir, 'status.json'), 'utf8')).state === 'error'; } catch (e) { return false; } })) {
      for (const exe of ['Content Manager.exe', 'acs.exe']) require('child_process').execFile('taskkill', ['/F', '/IM', exe], { windowsHide: true }, () => {});
    }
    if (ended) { RQ_MEMO.clear(); RENDER_BATCH.lastEnd = Date.now(); AR.invalidateIndex(); shimmerRestore(); setTimeout(() => AR.makeThumbs(DATA, CFG.acRoot), 8000); }
    if (!RENDER_BATCH.active || AR.busy() || Game.isAcRunning() || Date.now() - RENDER_BATCH.lastEnd < 6000) return;
    if (S.scanning || !S.content) return;
    const q = renderQueue(RENDER_BATCH.scope);
    if (!q.cars.length) { RENDER_BATCH.active = false; RENDER_BATCH.scope = null; return; }
    // une voiture qui echoue deux fois de suite est laissee de cote pour cette fois
    RENDER_BATCH.fails = RENDER_BATCH.fails || {};
    const next = q.cars.find(c => (RENDER_BATCH.fails[c.car] || 0) < 3);
    if (!next) { RENDER_BATCH.active = false; RENDER_BATCH.error = 'Certaines voitures n\'ont pas pu être rendues'; return; }
    // voitures hors plateaux (pas de couleur d'ecurie) : couleur dominante de chaque apercu, calculee une fois avant la seance
    RENDER_BATCH.autoCol = RENDER_BATCH.autoCol || {};
    const need = next.items.filter(it => !it.color && !RENDER_BATCH.autoCol[next.car + '/' + it.skin]);
    if (need.length) {
      if (RENDER_BATCH.coloring) return;
      RENDER_BATCH.coloring = true;
      const files = need.map(it => ({ key: next.car + '/' + it.skin, file: path.join(CFG.acRoot, 'content', 'cars', next.car, 'skins', it.skin, 'preview.jpg') })).filter(f => U.exists(f.file));
      require('./lib/livcolors').analyze(files, res => {
        try { for (const it of need) { const d = res && res[next.car + '/' + it.skin]; RENDER_BATCH.autoCol[next.car + '/' + it.skin] = d && d.share >= 0.22 && /^#[0-9a-f]{6}$/i.test(d.hex) ? require('./lib/livcolors').boost(d.hex) : AUTO_GREY; } }
        catch (e) { for (const it of need) RENDER_BATCH.autoCol[next.car + '/' + it.skin] = AUTO_GREY; }
        RENDER_BATCH.coloring = false;
      });
      return;
    }
    if (RENDER_BATCH.last === next.car && RENDER_BATCH.lastDone === q.done) RENDER_BATCH.fails[next.car] = (RENDER_BATCH.fails[next.car] || 0) + 1;
    RENDER_BATCH.last = next.car; RENDER_BATCH.lastDone = q.done;
    // une seance AC garde le modele de casque / pilote 3D du premier skin charge : on ne regroupe donc que les skins qui ont la meme config (ext_config.ini)
    const kOf = it => { try { return require('crypto').createHash('md5').update(fs.readFileSync(path.join(CFG.acRoot, 'content', 'cars', next.car, 'skins', it.skin, 'ext_config.ini'))).digest('hex'); } catch (e) { return '-'; } };
    const k0 = kOf(next.items[0]);
    const batch = next.items.filter(it => kOf(it) === k0).slice(0, 40);
    for (const it of batch) if (!it.color) it.color = RENDER_BATCH.autoCol[next.car + '/' + it.skin] || AUTO_GREY;
    launchRender(next.car, batch);
  } catch (e) { RENDER_BATCH.error = e.message; RENDER_BATCH.active = false; }
}, 2000);

function ttStatus() {
  const d = ttData();
  const ev = d.pending;
  if (!ev) return { status: 'none' };
  const running = Game.isAcRunning();
  if (running && !ev.sawRunning) { ev.sawRunning = true; ttSave(d); }
  const out = Game.readResults(CFG.docsAc, ev.launchedAt, CFG.acRoot);
  let status = running ? 'running' : out ? 'finished' : ev.sawRunning ? 'closed' : (Steam.failed() || Date.now() - ev.launchedAt > 240000 ? 'notStarted' : 'waiting');
  const r = { status, event: ev, tt: true, note: Steam.message() };
  if (out && !running) {
    const laps = [];
    for (const sess of out.sessions || []) for (const l of sess.laps || []) if (l.car === 0 && l.time > 0) laps.push({ t: l.time, cut: l.cuts > 0, sectors: l.sectors || [] });
    const valid = laps.filter(l => !l.cut).map(l => l.t);
    const best = valid.length ? Math.min(...valid) : null;
    const rec = (d.records[ttKey(ev.track, ev.layout, ev.car)] || [])[0];
    r.ttResult = { laps, best, record: rec ? rec.time : null, newRecord: best != null && (!rec || best < rec.time) };
    if (!laps.length) r.status = 'closed';
  }
  return r;
}
function ttApply(keep) {
  const d = ttData();
  const st = ttStatus();
  if (keep && st.ttResult && st.ttResult.best != null) {
    const ev = d.pending;
    const k = ttKey(ev.track, ev.layout, ev.car);
    const list = d.records[k] || [];
    list.push({ time: st.ttResult.best, date: Date.now(), laps: st.ttResult.laps.length, weather: ev.weatherLabel, team: ev.team, year: ev.year, carName: ev.carName, trackName: ev.trackName, color: ev.color });
    list.sort((a, b) => a.time - b.time);
    d.records[k] = list.slice(0, 10);
  }
  d.pending = null;
  ttSave(d);
  return ttView(d);
}

// Regles de course envoyees aux apps : DRS selon l'epoque, voiture de securite, VSC
function f1Rules(st, year, isF1, sprint, level) {
  const sd = isF1 ? null : SER.get(level);
  let drs = st.drsLap === 'off' ? null : st.drsLap === 'auto' || st.drsLap == null ? (isF1 || (sd && sd.drs === 'year') ? RU.drsLap(year, sprint) : (sd ? (sd.drs ? 3 : null) : 3)) : +st.drsLap;
  if (drs == null) drs = 999; // pas de DRS a cette epoque / dans ce championnat
  const sc = st.safetyCar !== 'off' && st.safetyCar !== false;
  const vsc = st.vsc === 'on' ? true : st.vsc === 'off' ? false : (isF1 || (sd && sd.vsc === 'year') ? RU.vscExists(year) : !!(sd && sd.vsc));
  // maj162 : voiture de securite en veille (desactivee), VSC conservee
  return { drsLap: drs, sc: false, vsc };
}

// ordre de course enregistre par l'app Lua (toutes les 5 s) : reprise d'une course quittee en route
function raceSnapshot(ev) {
  try {
    const f = path.join(CFG.acRoot, 'apps', 'lua', 'Gaby_Strategie_IA', 'data', 'ordre_course.txt');
    const st = fs.statSync(f);
    if (!ev || st.mtimeMs < (ev.launchedAt || 0)) return null;
    const [l1, l2] = fs.readFileSync(f, 'utf8').split(/\r?\n/);
    const lap = +(String(l1).match(/L (\d+)/) || [])[1] || 0;
    const ids = ev.entries.map(e => e.id), seen = new Set(), grid = [];
    for (const x of String(l2 || '').split(',')) { const i = +x; if (Number.isInteger(i) && ids[i] && !seen.has(i)) { seen.add(i); grid.push(ids[i]); } }
    if (grid.length < 2) return null;
    ids.forEach((id, i) => { if (!seen.has(i)) grid.push(id); });
    return { lap, grid, names: grid.slice(0, 5).map(id => (ev.entries.find(e => e.id === id) || {}).name) };
  } catch (e) { return null; }
}

function eventStatus(save) {
  const ev = save.pending;
  if (!ev) return { status: 'none' };
  const running = Game.isAcRunning();
  if (running && !ev.sawRunning) { ev.sawRunning = true; store.save(save); }
  const out = Game.readResults(CFG.docsAc, ev.launchedAt, CFG.acRoot);
  const elapsed = Date.now() - ev.launchedAt;
  let status = 'waiting';
  if (running) status = 'running';
  else if (out) status = 'finished';
  else if (ev.sawRunning) status = 'closed';
  else if (Steam.failed() || elapsed > 240000) status = 'notStarted';
  const r = { status, elapsed, event: ev, note: Steam.message() };
  if (!out && !running && ev.step !== 'qualif') { const sn = raceSnapshot(ev); if (sn) r.resumeRace = { lap: sn.lap, names: sn.names }; }
  if (out && !running) {
    const parsed = Game.parseResults(out, ev.entries.length, penaltyOpts(ev));
    r.parsed = parsed;
    if (parsed.race) r.preview = parsed.race.rows.map(row => {
      const e = ev.entries[row.car] || {};
      return { pos: row.pos, name: e.name, team: e.teamName, color: e.color, isPlayer: e.isPlayer, laps: row.laps, gap: row.gap, best: Game.fmtTime(row.best), dnf: row.dnf };
    });
    r.report = Modes.buildReport(ev, parsed);
    if (parsed.quali) r.qualiPreview = parsed.quali.order.map((i, k) => ({ pos: k + 1, name: (ev.entries[i] || {}).name, best: Game.fmtTime(parsed.quali.best[i]), isPlayer: (ev.entries[i] || {}).isPlayer }));
    r.completed = parsed.race ? parsed.race.completed : false;
    r.resume = Modes.resumeOptions(ev, parsed);
    if (ev.step === 'qualif') {
      // essais + qualifs seulement : on montre la grille de depart avec les penalites moteur / boite
      const s0 = save.season, rd = s0.calendar[ev.roundIdx];
      r.completed = !!(parsed.quali && parsed.quali.anyTime);
      if (r.completed) {
        const ids = ev.entries.map(e => e.id);
        const grid = Modes.PU.applyGrid(parsed.quali.order.map(i => ids[i]), rd.gridPens || {});
        r.preview = grid.map((id, k) => { const i = ids.indexOf(id); const e = ev.entries[i] || {}; const pn = (rd.gridPens || {})[id];
          return { pos: k + 1, name: e.name, team: e.teamName, color: e.color, isPlayer: e.isPlayer, laps: 'Q' + (parsed.quali.order.indexOf(i) + 1), gap: pn ? (pn >= 99 ? 'Fond de grille' : '+' + pn + ' places') : '', best: Game.fmtTime(parsed.quali.best[i]), dnf: false }; });
      }
    }
    r.started = parsed.race ? parsed.race.started : false;
  }
  return r;
}

// Reglage automatique des IA apres chaque course (desactivable : reglage « aiAuto » de la partie)
function autoTuneAI(save) {
  try {
    if (!save || !save.season || !save.settings || save.settings.aiAuto === false || save.type === 'quick') return;
    const AIA = require('./lib/aianalysis');
    const hist = [];
    for (const rd of save.season.calendar || []) for (const k of Object.keys(rd.results || {})) { const m = rd.results[k] && rd.results[k].aiStats; if (m && m.settings) hist.push(m); }
    hist.sort((a, b) => a.when - b.when);
    const st = save.settings;
    const cur = { difficulty: st.difficulty, spread: st.spread, aggression: st.aggression, aiAssist: st.aiAssist != null ? st.aiAssist : 1 };
    const adv = AIA.autoAdvise(hist, cur);
    if (adv.propose) {
      Object.assign(st, adv.propose);
      save.aiTune = (save.aiTune || []).concat([{ when: Date.now(), notes: adv.notes, from: cur, to: adv.propose }]).slice(-12);
    }
  } catch (e) { console.error('Reglage auto IA', e.message); }
}

// Archives : chaque saison terminee est gardee en entier (classements, resultats de chaque manche) dans data\\archives\\<partie>
function archiveDir(id) { return path.join(DATA, 'archives', U.slug(id)); }
function archiveSeason(save) {
  try {
    const hist = save.history || [];
    if (!hist.length || !save.season) return;
    const n = hist.length - 1;
    const f = path.join(archiveDir(save.id), n + '.json');
    if (U.exists(f)) return;
    if (hist[n].label !== save.season.label) return; // la saison en cours n'est pas celle du dernier bilan
    fs.mkdirSync(archiveDir(save.id), { recursive: true });
    U.writeJson(f, { label: save.season.label, year: save.season.year, level: save.season.level, packId: save.season.packId, summary: hist[n], at: Date.now(),
      player: save.season.cfg && save.season.cfg.player, calendar: save.season.calendar, standings: Modes.standings(save.season) });
  } catch (e) { console.error('Archive de saison', e.message); }
}
// Objectifs du week-end et de la saison, pour la fenetre « Objectifs » du jeu
function objectivesFor(save, ev) {
  const se = save.season, rd = se.calendar[ev.roundIdx] || {};
  const list = [];
  const pi = ev.entries.findIndex(e => e.isPlayer);
  const mi = pi < 0 ? -1 : ev.entries.findIndex((e, k) => k !== pi && e.teamId === ev.entries[pi].teamId);
  const c = save.career;
  const ch = c && c.challenge;
  if (ch && ch.round === rd.round) {
    const rw = ch.reward ? 'Prime : ' + ch.reward + ' M€' : '';
    if (ch.type === 'beat') { const r = ev.entries.find(e => e.driverId === ch.rival); list.push({ kind: 'beat', text: ch.title, a: r ? r.name : '', b: rw }); }
    else list.push({ kind: 'top', text: ch.title, a: ch.target, b: rw });
  }
  if (mi >= 0) {
    let duel = '';
    try { const d = Modes.EXTRA.mateDuels(se); duel = 'Duels cette saison : ' + d.me + ' - ' + d.mate; } catch (e) { /* */ }
    list.push({ kind: 'mate', text: 'Finir devant ton coéquipier (' + ev.entries[mi].name + ')', a: mi, b: duel });
  }
  if (rd.gridPens && rd.gridPens.player) list.push({ kind: 'grid', text: 'Pénalité de grille : ' + (rd.gridPens.player >= 99 ? 'départ en fond de grille' : '+' + rd.gridPens.player + ' places'), a: '', b: 'Moteur ou boîte au-delà du quota' });
  if (se.objective && save.type !== 'quick') {
    let pos = '';
    try { const st = Modes.standings(se); const p = st.drivers.findIndex(d => d.id === 'player') + 1; if (p) pos = 'Actuellement P' + p + ' au championnat'; } catch (e) { /* */ }
    list.push({ kind: 'season', text: 'Saison : ' + se.objective.label, a: se.objective.target, b: pos });
  }
  if (c && se.trust != null) list.push({ kind: 'trust', text: 'Confiance de l\'écurie : ' + se.trust + ' / 100', a: '', b: se.trust < 30 ? 'Attention : contrat menacé' : '' });
  if (c && c.contract) list.push({ kind: 'contract', text: 'Contrat : ' + (c.contract.left > 0 ? 'encore ' + c.contract.left + ' saison' + (c.contract.left > 1 ? 's' : '') + ' après celle-ci' : 'se termine en fin de saison'), a: '', b: '' });
  const pu = se.components && se.components.player;
  if (pu) list.push({ kind: 'parts', text: 'Moteur n°' + pu.eng.n + ' (usure ' + Math.round(pu.eng.wear * 100) + ' %) · boîte n°' + pu.gb.n + ' (' + Math.round(pu.gb.wear * 100) + ' %)', a: '', b: '' });
  return { title: (rd.gp || '') + (se.label ? ' · ' + se.label : ''), list };
}

// Statistiques completes : toutes les saisons archivees + la saison en cours
function careerStats(save) {
  const seasons = [];
  for (const i of archiveList(save)) { const a = U.readJson(path.join(archiveDir(save.id), i + '.json'), null); if (a && a.calendar) seasons.push({ label: a.label, year: a.year, calendar: a.calendar, standings: a.standings }); }
  if (save.season && !save.seasonOver) { let stn = null; try { stn = Modes.standings(save.season); } catch (e) { /* */ } seasons.push({ label: save.season.label, year: save.season.year, calendar: save.season.calendar, current: true, standings: stn }); }
  // records : series, plus belle remontee, premieres fois, duels par coequipier, bilan par ecurie
  const rec = { winRun: 0, podRun: 0, ptsRun: 0, comeback: null, firstWin: null, firstPole: null, firstPodium: null };
  const run = { win: 0, pod: 0, pts: 0 };
  const mates = {}, teams = {};
  const tot = { starts: 0, wins: 0, podiums: 0, poles: 0, fastest: 0, points: 0, dnf: 0, top10: 0, sprintWins: 0, frontRows: 0, best: null, beatMate: 0, mateDuels: 0, laps: 0 };
  const circuits = {}, per = [];
  for (const se of seasons) {
    const ps = { label: se.label, starts: 0, wins: 0, podiums: 0, poles: 0, fastest: 0, dnf: 0, current: !!se.current };
    if (se.standings && se.standings.drivers) { const k = se.standings.drivers.findIndex(d => d.id === 'player'); if (k >= 0) { ps.champ = k + 1; ps.points = se.standings.drivers[k].points; ps.team = se.standings.drivers[k].teamName; } }
    for (const r of se.calendar || []) {
      const sp = r.results && r.results.sprint;
      if (sp && sp.order && sp.order[0] && sp.order[0].id === 'player') tot.sprintWins++;
      const g = r.results && r.results.gp;
      if (!g || !g.order) continue;
      const i = g.order.findIndex(o => o.id === 'player');
      if (i < 0) continue;
      const o = g.order[i];
      tot.starts++; ps.starts++;
      const pos = o.dnf ? null : i + 1;
      if (!pos) { tot.dnf++; ps.dnf++; }
      if (pos === 1) { tot.wins++; ps.wins++; }
      if (pos && pos <= 3) { tot.podiums++; ps.podiums++; }
      if (pos && pos <= 10) tot.top10++;
      if (pos && (tot.best == null || pos < tot.best)) tot.best = pos;
      const q = g.quali || [];
      if (q[0] === 'player') { tot.poles++; ps.poles++; }
      if (q.indexOf('player') >= 0 && q.indexOf('player') < 2) tot.frontRows++;
      if (g.fastest === 'player') { tot.fastest++; ps.fastest++; }
      // series et records
      run.win = pos === 1 ? run.win + 1 : 0; run.pod = pos && pos <= 3 ? run.pod + 1 : 0; run.pts = pos && pos <= 10 ? run.pts + 1 : 0;
      rec.winRun = Math.max(rec.winRun, run.win); rec.podRun = Math.max(rec.podRun, run.pod); rec.ptsRun = Math.max(rec.ptsRun, run.pts);
      const gridPos = (g.quali || []).indexOf('player') + 1;
      if (pos && gridPos > 0 && gridPos - pos > 0 && (!rec.comeback || gridPos - pos > rec.comeback.gain)) rec.comeback = { gain: gridPos - pos, from: gridPos, to: pos, gp: r.gp, season: se.label };
      if (pos === 1 && !rec.firstWin) rec.firstWin = { gp: r.gp, season: se.label };
      if (pos && pos <= 3 && !rec.firstPodium) rec.firstPodium = { gp: r.gp, season: se.label, pos };
      if (q[0] === 'player' && !rec.firstPole) rec.firstPole = { gp: r.gp, season: se.label };
      const tn = (g.drivers && g.drivers.player && g.drivers.player.teamName) || '?';
      const tt = teams[tn] || (teams[tn] = { team: tn, starts: 0, wins: 0, podiums: 0, points: 0 });
      tt.starts++; if (pos === 1) tt.wins++; if (pos && pos <= 3) tt.podiums++;
      try { tt.points += RU.scoreRace(g.order, se.year, { fastestLapId: g.fastest }).player || 0; } catch (e) { /* */ }
      try { const pts = RU.scoreRace(g.order, se.year, { fastestLapId: g.fastest }); tot.points += pts.player || 0; } catch (e) { /* */ }
      const me = g.drivers && g.drivers.player;
      const mateId = me && Object.keys(g.drivers).find(id => id !== 'player' && g.drivers[id].team === me.team);
      const mi = mateId ? g.order.findIndex(x => x.id === mateId) : -1;
      if (mi >= 0) { tot.mateDuels++; const won = i < mi || (g.order[mi].dnf && !o.dnf); if (won) tot.beatMate++;
        const mn = g.drivers[mateId].name || mateId; const mm = mates[mn] || (mates[mn] = { name: mn, team: g.drivers[mateId].teamName || '', me: 0, him: 0 });
        if (won) mm.me++; else if (!(o.dnf && g.order[mi].dnf)) mm.him++; }
      const key = r.circuit || r.event;
      const c = circuits[key] || (circuits[key] = { gp: r.gp, name: r.name, flag: r.flag, starts: 0, wins: 0, best: null, bestQ: null, bestQYear: null });
      c.starts++; if (pos === 1) c.wins++;
      if (pos && (c.best == null || pos < c.best)) c.best = pos;
      const qt = g.qualiBest && g.qualiBest.player;
      if (qt && (c.bestQ == null || qt < c.bestQ)) { c.bestQ = qt; c.bestQYear = se.year; }
    }
    per.push(ps);
  }
  tot.points = Math.round(tot.points * 10) / 10;
  Object.values(teams).forEach(t => { t.points = Math.round(t.points * 10) / 10; });
  return { totals: tot, seasons: per, records: rec, mates: Object.values(mates).sort((a, b) => (b.me + b.him) - (a.me + a.him)), teams: Object.values(teams),
    circuits: Object.values(circuits).sort((a, b) => b.starts - a.starts || (a.best || 99) - (b.best || 99)) };
}
function archiveList(save) {
  const out = [];
  (save.history || []).forEach((x, i) => { if (U.exists(path.join(archiveDir(save.id), i + '.json'))) out.push(i); });
  return out;
}

function afterApply(save) {
  autoTuneAI(save);
  save.pending = null;
  if (!Modes.nextStep(save) && !save.seasonOver) { Modes.finishSeason(ctx(), save); archiveSeason(save); }
  save.summary = summaryOf(save);
  save.card = cardOf(save);
  store.save(save);
  try { MP.ghostStop(); } catch (e) { /* */ }
  mpAfter(save);
}

// ------------------------------------------------------------ multijoueur : carriere a deux
const MP_KEYS = ['difficulty', 'spread', 'aggression', 'distancePct', 'format', 'practiceMin', 'qualiMin', 'sprints', 'weather', 'safetyCar', 'safetyCarModel', 'development', 'allTeams', 'perfMode', 'perfScale', 'penalties', 'components', 'parcFerme', 'startPos'];
function mpSnapshot(save) {
  if (!save || !save.season) return null;
  const s = save.season, st = Modes.standings(s);
  let pid = null;
  for (const r of s.calendar) for (const res of Object.values(r.results || {})) if (res && res.playerId) pid = res.playerId;
  const i = pid ? st.drivers.findIndex(d => d.id === pid) : -1;
  const pl = store.profile() || {};
  const cp0 = (s.cfg && s.cfg.player) || {};
  const row = i >= 0 ? st.drivers[i] : null;
  const trow = row ? st.teams.find(t => t.id === row.team) : null;
  const results = {};
  if (row) (row.results || []).forEach((v, k) => { if (v != null) results[k] = v; });
  return { name: pl.name || 'Pilote', teamId: cp0.team || null, seat: cp0.seat === 1 ? 1 : 0, team: row ? row.teamName : '', color: row ? row.color : '', points: row ? row.points : 0, rank: i >= 0 ? i + 1 : null, wins: row ? row.wins : 0, podiums: row ? row.podiums : 0, poles: row ? row.poles : 0, dnfs: row ? row.dnfs : 0,
    teamPoints: trow ? trow.points : 0, results, done: st.done, total: st.total, gps: s.calendar.map(r => r.gp), label: s.label };
}
function mpAfter(save) {
  try {
    const v = MP.duoView();
    if (!v || v.saveId !== save.id) return;
    const snap = mpSnapshot(save);
    if (snap) MP.duoReport(snap).catch(() => {});
  } catch (e) { /* le multijoueur ne bloque jamais la carriere */ }
}
// experimental : place de l'ami dans la grille (sa voiture est recopiee en direct dans cette course)
function mpGhostIndex(save, ev) {
  try {
    const v = MP.duoView();
    if (!v || !v.ghost || v.saveId !== save.id) return -1;
    const pi = ev.entries.findIndex(e => e.isPlayer);
    if (pi < 0) return -1;
    const other = Object.values(v.players || {}).find(x => x.pid !== v.mePid);
    let k = -1;
    if (other && other.teamId) k = ev.entries.findIndex((e, i) => i !== pi && e.teamId === other.teamId && e.seat === other.seat);
    if (k < 0 && v.mode === 'mates') k = ev.entries.findIndex((e, i) => i !== pi && e.teamId === ev.entries[pi].teamId);
    return k;
  } catch (e) { return -1; }
}
function mpBlueprint(save) {
  if (!save || !save.season) throw new Error('Partie introuvable');
  if (save.type !== 'championship' && save.type !== 'career') throw new Error('Seuls un championnat ou une carrière peuvent se jouer à deux');
  const s = save.season, pl = s.cfg.player || {};
  const settings = {};
  for (const k of MP_KEYS) if (save.settings && save.settings[k] !== undefined) settings[k] = save.settings[k];
  const pack = Modes.getPack(ctx(), s);
  const teams = pack ? pack.teams.filter(t => t.official !== false).map(t => ({ id: t.id, name: t.name, color: t.color })) : [];
  const events = s.calendar.map(r => r.event).filter(Boolean);
  const body = save.type === 'career' ? { stages: save.career.path, format: save.career.format, rounds: events, settings, template: undefined }
    : { packId: s.packId, rounds: events, settings };
  return { type: save.type, body, label: s.label, hostTeam: pl.team, hostSeat: pl.seat === 1 ? 1 : 0, teams, total: s.calendar.length };
}

// fonds des ecrans de categorie (videos et photos, lib/core/fonds.js)
const FONDS = require('./lib/core/fonds')(path.join(__dirname, 'ui'), DATA);
setTimeout(() => FONDS.ensureDirs(), 5000);
// ------------------------------------------------------------ nouvelle interface (routes /api/v2, lib/v2/api.js)
let _v2 = null;
const V2 = () => _v2 || (_v2 = require('./lib/v2/api')({ S, store, cfg: () => CFG, data: DATA, port: PORT, version: VERSION, weatherName: weatherNameMapper,
  contentChanged: (changed, restored) => { try { applyContent(store.profile()); } catch (e) { console.error(e); } if (restored) refreshContent(); } }));

// ------------------------------------------------------------ routes
async function api(req, res, url) {
  const p = url.pathname;
  const m = (re) => p.match(re);
  let mm;
  if (p === '/api/v2/fonds') return send(res, 200, FONDS.list(url.searchParams.get('cat') || ''));
  if (p === '/api/v2/fonds/all') return send(res, 200, FONDS.CATS.map(c => FONDS.list(c)));
  if (p === '/api/v2/fonds/open' && req.method === 'POST') { // ouvre le dossier ou deposer ses videos pour une categorie
    const b = await readBody(req); const r = FONDS.list(String(b.cat || ''));
    if (!r.folder) return fail(res, 'Catégorie inconnue');
    FONDS.ensureDirs();
    if (process.platform === 'win32') cp.spawn('explorer.exe', [r.folder], { detached: true, stdio: 'ignore' }).unref();
    return send(res, 200, { ok: true, folder: r.folder });
  }
  if (p.startsWith('/api/v2/')) { heartbeat(); return V2().handle(req, res, url); }
  try {
    if (p === '/api/ping') { heartbeat(); return send(res, 200, { app: 'f1e', version: VERSION, build: BUILD }); }
    if (p === '/api/state') {
      heartbeat();
      return send(res, 200, {
        version: VERSION, config: CFG, profile: store.profile(), settings: store.settings(), saves: savesWithCards(), scanning: S.scanning, error: S.error,
        stats: S.content ? { cars: Object.keys(S.content.cars).length, tracks: Object.keys(S.content.tracks).length, scanMs: S.scanMs } : null,
        packs: S.packs.filter(p => !p.custom).map(packSummary), juniors: seriesState(),
        playerSkins: S.playerSkins, safetyCars: S.safetyCars || [], cm: Game.findContentManager(CFG), diagnostic: diagCached(), platform: process.platform,
      });
    }
    if (p === '/api/rescan' && req.method === 'POST') { rescan(true); return send(res, 200, { ok: true, packs: S.packs.length }); }
    if ((mm = m(/^\/api\/pack\/([^/]+)$/)) && seriesOf(decodeURIComponent(mm[1]))) {
      const jp = seriesPack(decodeURIComponent(mm[1]));
      if (!jp) return fail(res, 'Catégorie absente', 404);
      const d = packDetail(Object.assign(jp, { officialTeams: jp.teams.length, expectedTeams: jp.teams.length, drivers: jp.teams.reduce((n, t) => n + t.drivers.length, 0), complete: true }));
      const cal = Modes.buildCalendar(ctx(), jp.year, jp.level, jp, { keepMissing: true });
      d.calendar = cal.rounds.map(r => ({ event: r.event, gp: r.gp, name: r.name, flag: r.flag, date: r.date, sprint: false, track: r.track, layout: r.layout, trackName: r.trackName, status: r.status }));
      d.rules = (SER.get(jp.level) || {}).f1 ? Object.assign(RU.gridInfo(jp.year), { series: 'F1 ' + jp.year }) : SER.rulesInfo(jp.level);
      d.level = jp.level; d.series = true; d.carName = jp.carName; d.until = jp.until; d.car = jp.car;
      d.liveries = (jp.liveries || []).map(l => Object.assign({ preview: teamPreview(jp.car, l.skin) }, l));
      return send(res, 200, d);
    }
    if (p === '/api/custom-pack' && req.method === 'POST') {
      const b = await readBody(req);
      const cp = customPack(ctx(), b.picks || []);
      S.packs.push(cp);
      const d = packDetail(cp);
      const cal = Modes.buildCalendar(ctx(), cp.year, 'F1', cp, { keepMissing: true });
      d.calendar = cal.rounds.map(r => ({ event: r.event, gp: r.gp, name: r.name, flag: r.flag, date: r.date, sprint: r.sprint, track: r.track, layout: r.layout, trackName: r.trackName, status: r.status }));
      d.rules = RU.gridInfo(cp.year);
      return send(res, 200, d);
    }
    if ((mm = m(/^\/api\/pack\/([^/]+)$/))) {
      const pk = S.packs.find(x => x.id === decodeURIComponent(mm[1]));
      if (!pk) return fail(res, 'Saison introuvable', 404);
      const d = packDetail(pk);
      const cal = Modes.buildCalendar(ctx(), pk.year, 'F1', pk, { keepMissing: true });
      d.calendar = cal.rounds.map(r => ({ event: r.event, gp: r.gp, name: r.name, flag: r.flag, date: r.date, sprint: r.sprint, track: r.track, layout: r.layout, trackName: r.trackName, status: r.status }));
      d.rules = RU.gridInfo(pk.year);
      return send(res, 200, d);
    }
    if ((mm = m(/^\/api\/junior\/([^/]+)$/))) {
      const jp = Modes.juniorPack(ctx(), decodeURIComponent(mm[1]), 2025);
      return jp ? send(res, 200, packDetail(Object.assign(jp, { title: jp.label, officialTeams: jp.teams.length, expectedTeams: jp.teams.length, drivers: 0 }))) : fail(res, 'Catégorie absente', 404);
    }
    if (p === '/api/tracks') return send(res, 200, { tracks: TR.allLayouts(S.content), circuits: CI.allCircuitIds().map(id => { const c = CI.circuit(id); const t = TR.resolve(S.content, id, 2026, {}); return { id, name: c.name, gp: c.gp, flag: c.flag, installed: !!t, track: t && t.track, layout: t && t.layout }; }) });
    if (p === '/api/showcase') {
      // vitrine de l'accueil : livrees au hasard dans toutes les saisons detectees (avec apercu)
      const all = [];
      for (const pk of S.packs) for (const t of pk.teams) if (t.official) for (const d of t.drivers) {
        const car = S.content.cars[d.car];
        if (car && car.skins[d.skin]) all.push({ carId: d.car, skin: d.skin, img: teamPreview(d.car, d.skin), year: pk.year, team: t.name, driver: d.name, number: d.number, car: car.name, color: t.color });
      }
      for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [all[i], all[j]] = [all[j], all[i]]; }
      // les livrees deja photographiees dans le jeu passent en premier (meme rendu que le showroom)
      const AR = require('./lib/acrender');
      return AR.indexFast(DATA).then(list => {
        const shot = new Set(list.map(x => x.car + '|' + x.skin));
        all.sort((a, b) => (shot.has(b.carId + '|' + b.skin) ? 1 : 0) - (shot.has(a.carId + '|' + a.skin) ? 1 : 0));
        const seen = new Set(), out = [];
        for (const x of all) { const k = x.year + x.team; if (seen.has(k)) continue; seen.add(k); out.push(x); if (out.length >= 12) break; }
        send(res, 200, out);
      }, e => fail(res, e.message));
    }
    if (p === '/api/showroom/helmet' || p === '/api/showroom/htex') {
      const SR = require('./lib/showroom');
      SR.setCacheDir(path.join(DATA, 'showroom'));
      const fam = url.searchParams.get('family') || '';
      try {
        if (p === '/api/showroom/helmet') {
          const b = SR.helmetBin(CFG.acRoot, fam);
          res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': b.length, 'Cache-Control': 'no-cache' });
          return res.end(b);
        }
        const t = SR.helmetTexture(CFG.acRoot, fam, url.searchParams.get('name') || '', url.searchParams.get('src') || '', +url.searchParams.get('max') || 1024);
        res.writeHead(200, { 'Content-Type': t.type, 'Content-Length': t.body.length, 'Cache-Control': 'max-age=600' });
        return res.end(t.body);
      } catch (e) { return fail(res, e.message, 404); }
    }
    if (p === '/api/showroom/model' || p === '/api/showroom/tex') {
      // showroom 3D : modele et textures d'une voiture d'AC (livree choisie)
      const SR = require('./lib/showroom');
      SR.setCacheDir(path.join(DATA, 'showroom'));
      const car = url.searchParams.get('car');
      if (!car || !S.content || !S.content.cars[car]) return fail(res, 'Voiture inconnue', 404);
      try {
        if (p === '/api/showroom/model') {
          const b = SR.modelBin(CFG.acRoot, car);
          res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': b.length, 'Cache-Control': 'no-cache' });
          return res.end(b);
        }
        const t = SR.texture(CFG.acRoot, car, url.searchParams.get('skin') || '', url.searchParams.get('name') || '', +url.searchParams.get('max') || 1024);
        res.writeHead(200, { 'Content-Type': t.type, 'Content-Length': t.body.length, 'Cache-Control': 'max-age=3600' });
        return res.end(t.body);
      } catch (e) { return fail(res, e.message, 500); }
    }
    if (p === '/api/acrender' && req.method === 'POST') {
      const b = await readBody(req);
      if (!b.car || !b.skin) return fail(res, 'Voiture manquante');
      if (Game.isAcRunning()) return fail(res, 'Ferme Assetto Corsa avant de lancer le rendu');
      try { return send(res, 200, launchRender(b.car, [{ skin: b.skin, color: b.color }], !!b.fast, !!b.calib)); }
      catch (e) { return fail(res, e.message); }
    }
    if (p === '/api/acrender/recolor' && req.method === 'POST') return recolorSpecials(r => send(res, 200, r || {}));
    // Analyse des IA : historique des courses (toutes les parties) + reglages conseilles
    if (p === '/api/aianalysis') {
      const AIA = require('./lib/aianalysis');
      const hist = [];
      for (const sv of store.listSaves()) {
        const save = store.load(sv.id);
        if (!save || !save.season) continue;
        for (const rd of save.season.calendar || []) for (const k of Object.keys(rd.results || {})) { const m = rd.results[k] && rd.results[k].aiStats; if (m) hist.push(Object.assign({ save: save.id, saveName: save.name || save.id, round: rd.gp || rd.event }, m)); }
      }
      hist.sort((a, b) => a.when - b.when);
      const cur = Object.assign({}, store.settings());
      const adv = AIA.advise(hist, cur);
      const latest = store.listSaves().find(x => x.type !== 'quick'), ls = latest && store.load(latest.id);
      return send(res, 200, { auto: ls ? { saveId: ls.id, saveName: ls.name || ls.id, on: !(ls.settings && ls.settings.aiAuto === false), log: (ls.aiTune || []).slice(-5).reverse() } : null, history: hist.slice(-30), advice: adv, current: { difficulty: cur.difficulty, spread: cur.spread, aggression: cur.aggression, aiAssist: cur.aiAssist != null ? cur.aiAssist : 1 }, target: AIA.TARGET });
    }
    if (p === '/api/aianalysis/auto' && req.method === 'POST') {
      const body = await readBody(req);
      const sv = body && body.saveId && store.load(body.saveId);
      if (!sv) return fail(res, 'Partie introuvable', 404);
      sv.settings = Object.assign(sv.settings || {}, { aiAuto: !!body.on }); store.save(sv);
      return send(res, 200, { ok: true });
    }
    if (p === '/api/aianalysis/apply' && req.method === 'POST') {
      const body = await readBody(req);
      const st = Object.assign({}, store.settings());
      for (const k of ['difficulty', 'spread', 'aggression', 'aiAssist']) if (body && body[k] != null && isFinite(+body[k])) st[k] = +body[k];
      store.saveSettings(st);
      // une partie garde ses propres reglages : on applique aussi a la partie la plus recente (celle que tu viens de jouer)
      let saveName = null;
      try {
        const sv = store.listSaves().find(x => x.type !== 'quick') || store.listSaves()[0];
        const save = sv && store.load(sv.id);
        if (save) { save.settings = Object.assign(save.settings || {}, { difficulty: st.difficulty, spread: st.spread, aggression: st.aggression, aiAssist: st.aiAssist }); store.save(save); saveName = save.name || save.id; }
      } catch (e) { /* */ }
      return send(res, 200, { ok: true, settings: st, save: saveName });
    }
    if (p === '/api/acrender/index') { // liste des photos : memorisee 15 s (le parcours de milliers de dossiers prenait du temps a chaque page)
      return require('./lib/acrender').indexFast(DATA).then(v => send(res, 200, v), e => fail(res, e.message));
    }
    if (p === '/api/acrender/needvideo') return require('./lib/acrender').needVideo(DATA).then(v => send(res, 200, v), e => fail(res, e.message));
    if (p === '/api/acrender/video' && req.method === 'POST') {
      const parts = []; let size = 0;
      req.on('data', c => { size += c.length; if (size > 80e6) req.destroy(); else parts.push(c); });
      req.on('end', () => {
        try { send(res, 200, require('./lib/acrender').saveVideo(DATA, url.searchParams.get('car') || '', url.searchParams.get('skin') || '', Buffer.concat(parts))); }
        catch (e) { fail(res, e.message); }
      });
      return;
    }
    // banc d'essai du rendu 360 (comparaison des methodes de photo)
    if (p === '/api/acbench') {
      if (req.method === 'POST') {
        const b = await readBody(req);
        if (!b.car || !b.skin) return fail(res, 'Voiture manquante');
        if (Game.isAcRunning()) return fail(res, 'Ferme Assetto Corsa avant de lancer le banc d\'essai');
        if (RENDER_BATCH.active) return fail(res, 'Un rendu de toutes les livrées est en cours');
        try { launchRender(b.car, [{ skin: b.skin, color: b.color }], false, false, true); } catch (e) { return fail(res, e.message); }
      }
      return send(res, 200, require('./lib/acrender').bench(DATA));
    }
    if (p === '/api/acrender/batch') {
      if (req.method === 'POST') {
        const b = await readBody(req);
        if (b.action === 'start') { if (Game.isAcRunning()) return fail(res, 'Ferme Assetto Corsa avant de lancer les rendus'); RQ_MEMO.clear(); RENDER_BATCH.active = true; RENDER_BATCH.scope = b.packId || null; RENDER_BATCH.error = null; RENDER_BATCH.fails = {}; RENDER_BATCH.last = null; }
        if (b.action === 'stop') RENDER_BATCH.active = false;
      }
      return send(res, 200, renderBatchView(url.searchParams.get('packId')));
    }
    if (p === '/api/liveries') {
      // toutes les voitures de l'ecurie (voiture principale + voitures a part comme la Red Bull 2021 blanche)
      const main = url.searchParams.get('car') || '';
      const alts = (url.searchParams.get('alt') || '').split(',').filter(Boolean);
      const out = [];
      for (const c of [main].concat(alts)) for (const l of carLiveries(c)) out.push(Object.assign({ car: c }, l));
      return send(res, 200, out);
    }
    if (p === '/api/acrender/status') return send(res, 200, require('./lib/acrender').status(DATA, url.searchParams.get('car') || '', url.searchParams.get('skin') || ''));
    if (p === '/api/voices') return require('./lib/voice').listVoices(list => {
      let used = '';
      try { const m = fs.readFileSync(path.join(require('./lib/voice').voiceDir(CFG.acRoot), 'index.ini'), 'utf8').match(/^VOICE=[\d.]+\|(.*)$/m); used = m ? m[1].trim() : ''; } catch (e) { /* */ }
      send(res, 200, { list, used, natural: list.some(v => /natural|neural/i.test(v.name) && /^fr/i.test(v.culture)) });
    });
    if (p === '/api/wheel') return require('./lib/winhelp').wheelStatus(CFG.docsAc, r => send(res, 200, r));
    if (p === '/api/assists') return send(res, 200, { current: Apps.readAssists(CFG.docsAc), saved: store.settings().assists || null });
    if (p === '/api/tt') return send(res, 200, ttView(ttData()));
    if (p === '/api/tt/event') return send(res, 200, ttStatus());
    if (p.startsWith('/api/tt/') && req.method === 'POST') {
      const b = await readBody(req);
      if (p === '/api/tt/car') { const d = ttData(); d.car = { packId: b.packId, team: b.team, seat: +b.seat || 0 }; ttSave(d); return send(res, 200, ttView(d)); }
      if (p === '/api/tt/launch') return send(res, 200, { event: ttLaunch(b) });
      if (p === '/api/tt/event/apply') return send(res, 200, ttApply(b.mode !== 'discard'));
      if (p === '/api/tt/event/cancel') { Steam.cancel(); const d = ttData(); d.pending = null; ttSave(d); return send(res, 200, ttView(d)); }
      if (p === '/api/tt/clear') { const d = ttData(); delete d.records[b.key]; ttSave(d); return send(res, 200, ttView(d)); }
    }
    if (p === '/api/missing-tracks') {
      // circuits des calendriers reels sans circuit installe correspondant, pour chaque saison detectee
      const c = ctx();
      const byCircuit = {};
      const years = [...new Set(S.packs.map(pk => pk.year))].sort();
      for (const y of years) {
        const pk = S.packs.find(x => x.year === y);
        let cal;
        try { cal = Modes.buildCalendar(c, y, 'F1', pk, { keepMissing: true }); } catch (e) { continue; }
        for (const r of cal.rounds) if (r.status === 'missing') {
          const k = r.circuit || r.event;
          const ci = CI.circuit(k) || {};
          const o = byCircuit[k] || (byCircuit[k] = { circuit: k, name: ci.name || r.name, gp: r.gp, flag: r.flag, country: ci.country || r.country, years: [] });
          o.years.push(y);
        }
      }
      return send(res, 200, Object.values(byCircuit).sort((a, b) => b.years.length - a.years.length));
    }
    if (p === '/api/career/templates') return send(res, 200, Modes.careerTemplates(ctx(), url.searchParams.get('cat') || 'f1'));
    if (p === '/api/profile' && req.method === 'POST') {
      const b = await readBody(req);
      const prof = Object.assign(store.profile(), b);
      store.saveProfile(prof);
      if (b.name || b.tokens) { if (S.content) { try { initHelmets(prof, applyContent(prof)); } catch (e) { console.error(e); } } else rescan(false); }
      return send(res, 200, prof);
    }
    if (p === '/api/settings' && req.method === 'POST') {
      const b = await readBody(req);
      const before = wantedVoice();
      const saved = store.saveSettings(Object.assign(store.settings(), b));
      if (b.engineerVoiceName && wantedVoice() !== before) { try { VF.retry(); } catch (e) { /* */ } }
      return send(res, 200, saved);
    }
    if (p === '/api/voice-sample') {
      const f = await ENG.sample(url.searchParams.get('voice'));
      if (!f) return fail(res, 'Voix indisponible (Internet ? Python ?)', 503);
      return serveFile(res, f, req);
    }
    if (p === '/api/config' && req.method === 'POST') {
      const b = await readBody(req);
      Object.assign(CFG, b);
      store.set('config.json', CFG);
      rescan(true);
      return send(res, 200, CFG);
    }
    if (p === '/api/helmets') {
      const prof = store.profile();
      const toks = playerTokens(prof);
      const mine = Liv.findPlayerHelmets(CFG.acRoot, S.content, sk => Seasons.isPlayerSkin(sk, toks));
      const fams = Liv.helmetFamilies(S.content, 300);
      for (const f of fams) for (const sm of f.samples) sm.src = path.join(CFG.acRoot, 'content', 'cars', sm.car, 'skins', sm.skin, sm.file);
      return send(res, 200, { mine, families: fams.slice(0, 40), csp: S.content.helmets || {}, current: prof.helmets || {}, currentCsp: prof.cspHelmets || {} });
    }
    // casque aux sponsors de l'ecurie : reglages, emplacements, voitures disponibles
    if (p === '/api/helmet/team-info') {
      const TH = require('./lib/teamhelmet');
      const prof = store.profile();
      const templates = Object.entries(prof.helmets || {}).map(([tpl, src]) => {
        const cars = [], seen = new Set();
        const packs = S.packs.slice().sort((a, b) => b.year - a.year);
        for (const pk of packs) for (const t of pk.teams) {
          if (!t.official || seen.has(t.car)) continue;
          const c = S.content.cars[t.car];
          // au moins deux pilotes de l'ecurie (pas tes livrees) avec ce modele de casque
          if (!c || Object.entries(c.skins).filter(([sid, sk]) => !/^zz_f1e_/i.test(sid) && !S.playerSkins.some(x => x.car === t.car && x.skin === sid) && (sk.helmets || []).some(h => h.toLowerCase() === tpl)).length < 2) continue;
          seen.add(t.car); cars.push({ car: t.car, label: pk.year + ' · ' + t.name, color: t.color });
        }
        return { tpl, src, zones: TH.zonesFor(prof, tpl), custom: !!(prof.helmetZones || {})[tpl], hasDefault: !!TH.DEF[tpl], cars: cars.slice(0, 80) };
      });
      return send(res, 200, { active: prof.teamHelmet !== false, templates });
    }
    if (p === '/api/helmet/zones' && req.method === 'POST') {
      const b = await readBody(req);
      const prof = store.profile();
      if (typeof b.active === 'boolean') prof.teamHelmet = b.active;
      if (b.tpl) {
        prof.helmetZones = prof.helmetZones || {};
        const ok = z => ['plate', 'decal', 'erase'].includes(z.mode) && ['x0', 'y0', 'x1', 'y1'].every(k => typeof z[k] === 'number' && z[k] >= 0 && z[k] <= 1) && z.x1 > z.x0 && z.y1 > z.y0;
        if (Array.isArray(b.zones)) prof.helmetZones[String(b.tpl).toLowerCase()] = b.zones.filter(ok).slice(0, 40).map(z => ({ x0: z.x0, y0: z.y0, x1: z.x1, y1: z.y1, mode: z.mode }));
        else delete prof.helmetZones[String(b.tpl).toLowerCase()];
      }
      store.saveProfile(prof);
      return send(res, 200, { ok: true });
    }
    if (p === '/api/helmet/pick' && req.method === 'POST') {
      const b = await readBody(req);
      const prof = store.profile();
      prof.helmets = prof.helmets || {};
      prof.cspHelmets = prof.cspHelmets || {};
      if (b.family && b.car && b.skin && b.file) prof.helmets[b.family.toLowerCase()] = path.join(CFG.acRoot, 'content', 'cars', b.car, 'skins', b.skin, b.file);
      else if (b.family && b.src) prof.helmets[b.family.toLowerCase()] = b.src;
      else if (b.family && b.clear) delete prof.helmets[b.family.toLowerCase()];
      if (b.cspFamily) { if (b.design) prof.cspHelmets[b.cspFamily] = '\\' + b.cspFamily + '\\' + b.design; else delete prof.cspHelmets[b.cspFamily]; }
      store.saveProfile(prof);
      return send(res, 200, prof);
    }
    if ((mm = m(/^\/api\/new\/(quick|championship|career|myteam)$/)) && req.method === 'POST') {
      const b = await readBody(req);
      const save = createSave(mm[1], b);
      return send(res, 200, saveView(save));
    }
    if ((mm = m(/^\/api\/save\/([^/]+)(\/.*)?$/))) {
      const save = store.load(mm[1]);
      if (!save) return fail(res, 'Partie introuvable', 404);
      // parties creees avant une mise a jour : on complete les nouveaux reglages avec les valeurs par defaut
      save.settings = Object.assign({}, store.settings(), Store.migrate(save.settings || {}));
      const sub = mm[2] || '';
      if (!sub && req.method === 'GET') return send(res, 200, saveView(save));
      const b = req.method === 'POST' ? await readBody(req) : {};
      if ((mm = sub.match(/^\/archive\/(\d+)$/))) {
        const a = U.readJson(path.join(archiveDir(save.id), (+mm[1]) + '.json'), null);
        if (!a) return fail(res, 'Saison non archivée', 404);
        return send(res, 200, a);
      }
      if (sub === '/free-drivers') return send(res, 200, Modes.freeDrivers(ctx(), save.season.cfg, Modes.getPack(ctx(), save.season)).slice(0, 60));
      if (sub === '/delete') { store.remove(save.id); return send(res, 200, { ok: true }); }
      if (sub === '/pack') {
        // change les voitures de la saison (toute la grille) ou d'une saison future de la carriere
        const pk = S.packs.find(x => x.id === b.packId);
        if (!pk) return fail(res, 'Pack introuvable');
        if (b.stage != null && save.career) {
          const st = save.career.path[+b.stage];
          if (!st || +b.stage <= save.career.stageIdx || st.level !== 'F1') return fail(res, 'Saison non modifiable');
          st.packId = pk.id; st.year = pk.year;
        } else {
          if (save.season.level !== 'F1' || pk.year !== save.season.year) return fail(res, 'Même année uniquement');
          const pl = save.season.cfg.player;
          if (!pk.teams.some(t => t.id === pl.team) && !(save.season.cfg.extraTeams || []).some(t => t.id === pl.team)) return fail(res, 'Ton écurie n\'existe pas dans ce pack');
          save.season.packId = pk.id;
          save.season.label = 'F1 ' + pk.year + ' — ' + (pk.label || pk.title);
          // baquets : on garde les pilotes, les ecuries absentes du nouveau pack sont retirees
          for (const tid of Object.keys(save.season.cfg.seats)) if (!pk.teams.some(t => t.id === tid) && !(save.season.cfg.extraTeams || []).some(t => t.id === tid)) delete save.season.cfg.seats[tid];
          for (const t of pk.teams) if (t.official && !save.season.cfg.seats[t.id]) save.season.cfg.seats[t.id] = t.drivers.map(d => d.id);
        }
        store.save(save);
        return send(res, 200, saveView(save));
      }
      if (sub === '/settings') { Object.assign(save.settings, b); store.save(save); return send(res, 200, saveView(save)); }
      if (sub === '/grid') {
        const cfg = save.season.cfg;
        if (b.assign) {
          // place un pilote dans un baquet ; s'il roulait ailleurs, on echange les deux pilotes
          const { team, seat, driver } = b.assign;
          const seats = cfg.seats;
          seats[team] = seats[team] || [null, null];
          const prev = seats[team][seat] || null;
          let from = null;
          for (const [tid, arr] of Object.entries(seats)) { const i = (arr || []).indexOf(driver); if (i >= 0) from = [tid, i]; }
          if (from) seats[from[0]][from[1]] = prev;
          seats[team][seat] = driver || null;
          if (b.assign.junior) {
            const f2 = Modes.freeDrivers(ctx(), cfg, Modes.getPack(ctx(), save.season)).find(d => d.id === driver);
            if (f2 && f2.junior) cfg.extraDrivers = (cfg.extraDrivers || []).filter(x => x.id !== f2.id).concat([{ id: f2.id, name: f2.name, nat: f2.nat, number: f2.number, rating: f2.rating, car: null, skin: null, variants: {} }]);
          }
        }
        if (b.seats) {
          const seen = new Set();
          for (const [tid, arr] of Object.entries(Object.assign({}, cfg.seats, b.seats))) {
            cfg.seats[tid] = (arr || []).map(id => (id && !seen.has(id)) ? (seen.add(id), id) : null);
          }
        }
        if (b.ratings) Object.assign(cfg.ratings, b.ratings);
        if (b.teams) for (const [tid, o] of Object.entries(b.teams)) cfg.teams[tid] = Object.assign(cfg.teams[tid] || {}, o);
        if (b.player) cfg.player = Object.assign(cfg.player, b.player);
        store.save(save);
        return send(res, 200, saveView(save));
      }
      if ((mm = sub.match(/^\/round\/(\d+)\/tracks$/))) {
        // versions installees du circuit de cette manche (autres annees, ancien trace...)
        const r = save.season.calendar[+mm[1]];
        if (!r) return fail(res, 'Manche introuvable');
        const grid = gridSizeOf(save);
        const v = TR.variants(S.content, r.circuit || r.event, save.season.year, { gridSize: grid });
        const pref = store.get('track_prefs.json', {})[r.circuit || r.event] || null;
        return send(res, 200, { current: { track: r.track, layout: r.layout || '' }, gridSize: grid, pref, variants: v.map(x => Object.assign(x, { small: !!(x.pitboxes && x.pitboxes < grid) })) });
      }
      if ((mm = sub.match(/^\/round\/(\d+)$/))) {
        const r = save.season.calendar[+mm[1]];
        if (!r) return fail(res, 'Manche introuvable');
        const played = r.status === 'done' || Object.keys(r.results || {}).length > 0 || !!r.qualif;
        if (b.track && played) return fail(res, 'Cette manche est déjà courue : tracé non modifiable');
        // lancement prepare mais rien couru : on l'abandonne pour pouvoir changer le trace
        if (b.track && save.pending && save.pending.roundIdx === +mm[1]) { if (Game.isAcRunning()) return fail(res, 'Assetto Corsa est encore ouvert : ferme-le avant de changer le tracé.'); save.pending = null; }
        if (b.track) {
          const L0 = S.content.tracks[b.track] && S.content.tracks[b.track].layouts[b.layout || ''];
          if (!L0) return fail(res, 'Tracé introuvable');
          if (L0.pitboxes && L0.pitboxes < gridSizeOf(save)) return fail(res, 'Pas assez de stands sur ce tracé (' + L0.pitboxes + ' pour ' + gridSizeOf(save) + ' voitures)');
          // « garder ce choix » : meme trace pour ce Grand Prix dans les prochaines saisons
          if (b.remember != null) {
            const P = store.get('track_prefs.json', {});
            const k = r.circuit || r.event;
            if (b.remember) P[k] = { track: b.track, layout: b.layout || '' }; else delete P[k];
            store.set('track_prefs.json', P);
          }
        }
        if (b.skip != null) { r.status = b.skip ? 'skipped' : (Object.keys(r.results).length ? 'done' : 'pending'); if (b.skip && save.pending && save.pending.roundIdx === +mm[1] && !Game.isAcRunning()) save.pending = null; }
        if (b.weather) r.weather = b.weather === 'reset' ? undefined : b.weather;
        if (b.hour !== undefined) r.hour = b.hour === '' || b.hour == null ? undefined : +b.hour;
        if (b.track) { const L = S.content.tracks[b.track] && S.content.tracks[b.track].layouts[b.layout || '']; if (L) Object.assign(r, { track: b.track, layout: b.layout || '', trackName: L.name, pitboxes: L.pitboxes, userTrack: true, layoutFixed: undefined }); }
        if (b.sprint != null) r.sprint = !!b.sprint;
        store.save(save);
        return send(res, 200, saveView(save));
      }
      if (sub === '/parts') {
        const full = Modes.puFull(save);
        if (req.method === 'POST') {
          if (b.auto != null) save.settings.partsAuto = !!b.auto;
          if (b.kind) { try { Modes.PU.fit(save, b.kind, b.which, full); if (save.pending && save.pending.status !== 'done' && !Game.isAcRunning()) save.pending = null; } catch (e) { return fail(res, e.message); } }
          store.save(save);
        }
        return send(res, 200, Modes.PU.view(save, full));
      }
      if (sub === '/launch') { const ev = launchNext(save, {}); return send(res, 200, { event: ev, save: saveView(save) }); }
      if (sub === '/simulate') {
        if (save.pending) save.pending = null;
        launchNext(save, { simulate: true });
        return send(res, 200, saveView(store.load(save.id) || save));
      }
      if (sub === '/simulate-all') {
        let n = 0;
        while (Modes.nextStep(save) && n < 60) {
          const ns = Modes.nextStep(save);
          if (b.untilRound != null && ns.roundIdx >= b.untilRound) break;
          launchNext(save, { simulate: true }); n++;
        }
        return send(res, 200, saveView(save));
      }
      if (sub === '/event') return send(res, 200, eventStatus(save));
      if (sub === '/event/apply') {
        const ev = save.pending;
        if (!ev) return fail(res, 'Aucune course en attente');
        if (b.mode === 'simulate') Modes.simulateEvent(save, ev);
        else {
          const out = Game.readResults(CFG.docsAc, ev.launchedAt, CFG.acRoot);
          if (!out) return fail(res, 'Pas de résultats trouvés (race_out.json). Termine la course dans le jeu ou choisis « Simuler ».');
          const parsed = Game.parseResults(out, ev.entries.length, penaltyOpts(ev));
          Modes.applyParsed(save, ev, parsed, b.mode || 'normal');
        }
        afterApply(save);
        return send(res, 200, saveView(save));
      }
      if (sub === '/stats') return send(res, 200, careerStats(save));
      if (sub === '/event/resume') {
        const ev = save.pending;
        if (!ev) return fail(res, 'Aucune course en attente');
        const out = Game.readResults(CFG.docsAc, ev.launchedAt, CFG.acRoot);
        if (!out) {
          // course quittee en route : on la relance dans l'ordre ou elle etait
          const sn = raceSnapshot(ev);
          if (!sn) return fail(res, 'Pas de résultats trouvés');
          save.season.calendar[ev.roundIdx].resume = { step: ev.step, at: 'race', grid: sn.grid, quali: sn.grid, when: Date.now(), fromLap: sn.lap };
          save.pending = null; store.save(save);
          return send(res, 200, saveView(save));
        }
        const parsed = Game.parseResults(out, ev.entries.length, penaltyOpts(ev));
        const opt = Modes.resumeOptions(ev, parsed);
        if (!opt) return fail(res, 'Rien à reprendre : la course a déjà commencé');
        Modes.setResume(save, ev, parsed, b.at === 'quali' ? 'quali' : opt.at);
        save.pending = null;
        store.save(save);
        return send(res, 200, saveView(save));
      }
      if (sub === '/event/cancel') { Steam.cancel(); try { MP.ghostStop(); } catch (e) { /* */ } save.pending = null; store.save(save); return send(res, 200, saveView(save)); }
      if (sub === '/dev') { Modes.ensureCareerDev(save); const r = Modes.DEV.buy(save, b.area); store.save(save); return send(res, 200, Object.assign(saveView(save), { bought: r })); }
      if (sub === '/rd') { const r = Modes.buyRd(save, b.item); store.save(save); return send(res, 200, Object.assign(saveView(save), { bought: r })); }
      if (sub === '/apply') { const r = Modes.applyTo(ctx(), save, b.team); store.save(save); return send(res, 200, Object.assign(saveView(save), { application: r })); }
      if (sub === '/next-target') {
        Modes.setNextStage(ctx(), save, b);
        store.save(save);
        return send(res, 200, saveView(save));
      }
      if (sub === '/reconfigure') {
        // saison pas encore commencee : on rechoisit le format (%) et les circuits
        const se = save.season;
        if (!se) return fail(res, 'Pas de saison');
        if (se.calendar.some(r => r.status === 'done' || (r.results && (r.results.gp || r.results.sprint)))) return fail(res, 'La saison a déjà commencé');
        if (save.pending) { try { MP.ghostStop(); } catch (e) { /* */ } save.pending = null; } // week-end prepare mais rien couru : on l'abandonne
        const pk = Modes.getPack(ctx(), se);
        const full = Modes.buildCalendar(ctx(), se.year, se.level, pk).rounds;
        let evs = Array.isArray(b.rounds) && b.rounds.length ? b.rounds : (b.format && b.format < 100 ? Modes.pickRounds(full, +b.format) : full.map(r => r.event));
        const set = new Set(evs);
        const cal = full.filter(r => set.has(r.event));
        if (!cal.length) return fail(res, 'Aucun circuit choisi');
        cal.forEach((r, i) => { r.round = i + 1; });
        se.calendar = cal;
        if (b.format && save.career) save.career.format = +b.format;
        if (save.summary !== undefined) save.summary = summaryOf(save);
        store.save(save);
        return send(res, 200, saveView(save));
      }
      if (sub === '/year') {
        // saison pas encore commencee : on change l'annee des voitures en gardant ecurie, baquet et circuits choisis
        const old = save.season;
        if (!old || (old.level && old.level !== 'F1')) return fail(res, 'Disponible pour les saisons de F1');
        if (old.calendar.some(r => r.status === 'done' || (r.results && (r.results.gp || r.results.sprint || r.results.sprintQ))) || old.calendar.some(r => r.qualif)) return fail(res, 'La saison a déjà commencé');
        const pack = S.packs.find(p => p.id === b.packId);
        if (!pack) return fail(res, 'Saison introuvable');
        const tm = old.cfg && old.cfg.player && old.cfg.player.team;
        if (!pack.teams.find(t => t.id === tm)) return fail(res, 'Ton écurie n\'existe pas dans cette saison');
        // le format (part de la saison courue) suit l'annee : meme proportion du calendrier de la nouvelle annee, circuits deja choisis gardes
        const oldPack = S.packs.find(p => p.id === old.packId);
        const oldFull = oldPack ? Modes.buildCalendar(ctx(), oldPack.year, 'F1', oldPack).rounds.length : old.calendar.length;
        const newFull = Modes.buildCalendar(ctx(), pack.year, 'F1', pack).rounds;
        const events = old.calendar.map(r => r.event);
        const ratio = Math.min(1, old.calendar.length / Math.max(1, oldFull));
        const wantAll = ratio >= 0.97;
        const target = wantAll ? newFull.length : Math.max(1, Math.min(newFull.length, Math.round(newFull.length * ratio)));
        const inNew = new Set(newFull.map(r => r.event));
        let keep = events.filter(e => inNew.has(e));
        const dropped = events.length - keep.length;
        if (wantAll) keep = newFull.map(r => r.event);
        else if (keep.length > target) keep = Modes.pickRounds(newFull.filter(r => keep.includes(r.event)), Math.round(100 * target / keep.length));
        else if (keep.length < target) {
          const cand = newFull.map(r => r.event).filter(e => !keep.includes(e));
          const need = target - keep.length, add = [];
          for (let i = 0; i < need; i++) add.push(cand[Math.min(cand.length - 1, Math.floor((i + 0.5) * cand.length / need))]);
          keep = keep.concat(Array.from(new Set(add)));
        }
        const keepSet = new Set(keep);
        const ordered = newFull.map(r => r.event).filter(e => keepSet.has(e));
        const added = ordered.filter(e => !events.includes(e)).length;
        let ns = Modes.newSeason(ctx(), { level: 'F1', packId: pack.id, team: tm, seat: old.cfg.player.seat, rounds: ordered });
        if (!ns.calendar.length) ns = Modes.newSeason(ctx(), { level: 'F1', packId: pack.id, team: tm, seat: old.cfg.player.seat });
        for (const t of pack.teams) ns.cfg.teams[t.id] = Object.assign({ rank: t.rank }, ns.cfg.teams[t.id] || {});
        ns.trust = old.trust != null ? old.trust : 60;
        save.pending = null; save.season = ns; delete ns.dev;
        Modes.ensureCareerDev(save);
        const c = save.career;
        if (c) {
          const st = c.path[c.stageIdx];
          if (st) { st.packId = pack.id; st.year = pack.year; }
          c.path = c.path.slice(0, c.stageIdx + 1).concat(c.path.slice(c.stageIdx + 1).filter(x => x.level !== 'F1' || x.year > pack.year));
          if (c.contract) c.contract.since = pack.year;
          c.format = wantAll ? 100 : [25, 50, 75, 100].reduce((a, b) => Math.abs(b - 100 * target / newFull.length) < Math.abs(a - 100 * target / newFull.length) ? b : a);
        }
        save.summary = summaryOf(save);
        store.save(save);
        return send(res, 200, Object.assign(saveView(save), { droppedRounds: dropped, addedRounds: added, newFull: newFull.length }));
      }
      if (sub === '/restart') {
        // repartir de zero sur la saison en cours : memes voitures, ecurie, baquet, circuits et traces choisis, resultats effaces
        const old = save.season;
        if (!old) return fail(res, 'Pas de saison');
        if (save.pending && Game.isAcRunning()) return fail(res, 'Assetto Corsa est encore ouvert : ferme-le avant de recommencer.');
        const cfg = JSON.parse(JSON.stringify(old.cfg || {})); const player = cfg.player; delete cfg.player;
        const ns = Modes.newSeason(ctx(), { level: old.level, packId: old.packId, year: old.year, car: old.car, team: player && player.team, seat: player && player.seat, cfg, rounds: old.calendar.map(r => r.event) });
        ns.cfg.player = player;
        const KEEP = ['track', 'layout', 'trackName', 'pitboxes', 'lenKm', 'len', 'weather', 'hour', 'sprint', 'circuit'];
        ns.calendar.forEach(r => { const o = old.calendar.find(x => x.event === r.event); if (o) for (const k of KEEP) if (o[k] !== undefined) r[k] = o[k]; });
        ns.label = old.label; ns.trust = 60;
        save.pending = null; save.season = ns; save.seasonOver = false; delete ns.dev;
        try { Modes.ensureCareerDev(save); } catch (e) { /* hors carriere */ }
        save.summary = summaryOf(save);
        store.save(save);
        return send(res, 200, saveView(save));
      }
      if (sub === '/next-stage') {
        const c = save.career;
        if (b.format && c) c.format = +b.format;
        if (!c || !save.seasonOver) return fail(res, 'La saison n\'est pas terminée');
        if (c.stageIdx + 1 >= c.path.length) return fail(res, 'Carrière terminée — bravo !');
        archiveSeason(save);
        c.stageIdx++;
        save.seasonOver = false;
        Modes.startCareerStage(ctx(), save, { team: b.team, seat: b.seat, rounds: b.rounds });
        // nouvelle categorie (F3 -> F2…) : ses regles de course remplacent celles de la saison precedente
        try { save.settings = CRULES.applyTo(save.settings, CATS.ofLevel(save.season.level), store.settings()); } catch (e) { console.error('Règles', e.message); }
        save.summary = summaryOf(save);
        store.save(save);
        return send(res, 200, saveView(save));
      }
      if (sub === '/next-season' && save.type !== 'career') {
        // championnat / mon ecurie : rejouer une saison suivante avec le meme plateau
        if (!save.seasonOver) return fail(res, 'La saison n\'est pas terminée');
        archiveSeason(save);
        const prev = save.season;
        const keep = JSON.parse(JSON.stringify(prev.cfg));
        const ns = Modes.newSeason(ctx(), { packId: prev.packId, team: keep.player.team, seat: keep.player.seat, cfg: Object.assign(keep, { player: undefined }) });
        ns.cfg.player = keep.player;
        save.season = ns;
        save.seasonOver = false;
        if (save.myteam) { save.myteam.budget += 10; Modes.applyMyTeam(save); }
        store.save(save);
        return send(res, 200, saveView(save));
      }
      return fail(res, 'Action inconnue', 404);
    }
    if (p === '/api/liveries/clean' && req.method === 'POST') {
      const n = Liv.cleanGenerated(CFG.acRoot, S.content, []);
      return send(res, 200, { removed: n });
    }
    if (p === '/api/open-cm' && req.method === 'POST') {
      const cm = Game.findContentManager(CFG);
      ensureSteam(); // une course lancee depuis Content Manager a aussi besoin de Steam
      if (cm && process.platform === 'win32') cp.spawn(cm, [], { detached: true, stdio: 'ignore' }).unref();
      return send(res, 200, { ok: !!cm });
    }
    if (p === '/api/update') return send(res, 200, Object.assign({}, await UPD.check(__dirname, url.searchParams.get('force') === '1'), { log: UPD.lastLog(DATA) }));
    if (p === '/api/update/apply' && req.method === 'POST') {
      const r = await UPD.apply({ appDir: __dirname, dataDir: DATA, acRoot: CFG.acRoot, relaunch: path.join(ROOT, 'Lancer AC F1 Edition.bat') });
      send(res, 200, r); setTimeout(() => process.exit(0), 800); return;
    }
    if (p === '/api/open-url' && req.method === 'POST') {
      const b = await readBody(req);
      if (!/^https:\/\/[\w.-]+\//.test(String(b.url || ''))) return fail(res, 'Adresse refusée');
      if (process.platform === 'win32') cp.spawn('explorer.exe', [b.url], { detached: true, stdio: 'ignore' }).unref();
      return send(res, 200, { ok: true });
    }
    if (p === '/api/missing') return send(res, 200, CAT.missing(S.content, CFG.acRoot));
    // ---- multijoueur
    if (p === '/api/mp/live') return send(res, 200, MP.liveStatus());
    if (p === '/api/mp/live/start' && req.method === 'POST') { try { Apps.clearLauncherState(CFG.acRoot, { online: true }); } catch (e) { /* */ } return send(res, 200, await MP.liveStart(await readBody(req))); }
    if (p === '/api/mp/live/stop' && req.method === 'POST') return send(res, 200, MP.liveStop());
    if (p === '/api/mp/live/join' && req.method === 'POST') { const b = await readBody(req); try { Apps.clearLauncherState(CFG.acRoot, { online: true }); } catch (e) { /* */ } return send(res, 200, MP.liveJoin(b.code)); }
    if (p === '/api/mp/duo') { const v = MP.duoView(); if (v && v.saveId) { try { const sv = store.load(v.saveId); v.me = mpSnapshot(sv); v.saveName = sv && sv.name; } catch (e) { /* partie supprimee */ } } return send(res, 200, { duo: v }); }
    if (p === '/api/mp/duo/host' && req.method === 'POST') {
      const b = await readBody(req);
      const sv = store.load(b.saveId);
      const v = MP.duoHost({ saveId: b.saveId, mode: b.mode, name: b.name, blueprint: mpBlueprint(sv) });
      mpAfter(sv);
      return send(res, 200, { duo: MP.duoView() });
    }
    if (p === '/api/mp/duo/join' && req.method === 'POST') { const b = await readBody(req); await MP.duoJoin(b.code); return send(res, 200, { duo: MP.duoView() }); }
    if (p === '/api/mp/duo/create' && req.method === 'POST') {
      const b = await readBody(req);
      const v = MP.duoView();
      if (!v || !v.blueprint) return fail(res, 'Rejoins d\'abord une carrière à deux');
      const bp = v.blueprint;
      const body = Object.assign({}, bp.body);
      if (v.mode === 'mates') { body.team = bp.hostTeam; body.seat = bp.hostSeat === 1 ? 0 : 1; }
      else { body.team = b.team || (bp.teams[0] || {}).id; body.seat = body.team === bp.hostTeam ? (bp.hostSeat === 1 ? 0 : 1) : (b.seat === 1 ? 1 : 0); }
      body.name = v.name + ' (à deux)';
      const sv = createSave(bp.type, body);
      MP.duoAttach(sv.id);
      return send(res, 200, { saveId: sv.id, duo: MP.duoView() });
    }
    if (p === '/api/mp/duo/attach' && req.method === 'POST') { const b = await readBody(req); MP.duoAttach(b.saveId); mpAfter(store.load(b.saveId)); return send(res, 200, { duo: MP.duoView() }); }
    if (p === '/api/mp/duo/sync' && req.method === 'POST') { const v = MP.duoView(); if (v && v.saveId) mpAfter(store.load(v.saveId)); await MP.duoSync(); const w = MP.duoView(); if (w && w.saveId) { try { w.me = mpSnapshot(store.load(w.saveId)); } catch (e) { /* */ } } return send(res, 200, { duo: w }); }
    if (p === '/api/mp/duo/ghost' && req.method === 'POST') { const b = await readBody(req); MP.duoSetGhost(!!b.on); return send(res, 200, { duo: MP.duoView() }); }
    if (p === '/api/mp/duo/leave' && req.method === 'POST') { MP.ghostStop(); return send(res, 200, MP.duoLeave()); }
    if (p === '/api/engineer' && req.method === 'POST') {
      const b = await readBody(req);
      const gs = store.settings() || {};
      engLog('question ' + JSON.stringify(String(b.q || '').slice(0, 200)));
      const prof0 = store.profile() || {};
      try { const rr = await ENG.ask(withPlayerName(b.q), withPlayerName(String(b.facts || '')) + (b.race ? '\n' + champFacts(b.order, !!b.final) : ''), { player: { name: playerFirstName(), number: prof0.number || '' }, mate: b.voice === 'mate', mode: b.mode === 'local' ? 'local' : 'auto', cfg: gs.engineerApiUrl ? { url: gs.engineerApiUrl, key: gs.engineerApiKey, model: gs.engineerApiModel } : null }); engLog('reponse ' + JSON.stringify(rr).slice(0, 400)); return send(res, 200, rr); }
      catch (e) { engLog('erreur IA ' + String(e && e.message || e).slice(0, 400)); return send(res, 200, { error: String(e && e.message || e) }); }
    }
    // micro de l'ingenieur (Whisper) : start / stop -> texte
    if (p === '/api/say' && req.method === 'POST') { const b = await readBody(req); const v = await ENG.say(String(b.text || '').slice(0, 400), !!b.mate); engLog('voix simple ' + (v ? 'ok' : 'echec')); return send(res, 200, v || { error: 'voix indisponible' }); }
    if (p === '/api/voix/preparer' && req.method === 'POST') { const b = await readBody(req); return send(res, 200, ENG.words(b.texts)); }
    if (p === '/api/mic/start' && req.method === 'POST') { const r = Object.assign(await MICSTT.start(), MICSTT.state()); engLog('micro start ' + JSON.stringify(r)); return send(res, 200, r); }
    if (p === '/api/mic/stop' && req.method === 'POST') { const b = await readBody(req); const r = await MICSTT.stop(b.prompt); engLog('micro stop ' + JSON.stringify(r)); return send(res, 200, r); }
    if (p === '/api/mic/state') { return send(res, 200, MICSTT.state()); }
    // touches multimedia (musique suivante / precedente / pause) : marche avec Apple Music, Spotify, etc.
    if (p === '/api/media' && req.method === 'POST') {
      const b = await readBody(req);
      const vk = { next: 0xB0, prev: 0xB1, playpause: 0xB3 }[b.action];
      if (!vk) return send(res, 400, { error: 'action inconnue' });
      if (process.platform !== 'win32') return send(res, 200, { ok: false, error: 'Windows uniquement' });
      const ps = "Add-Type -Namespace W -Name K -MemberDefinition '[DllImport(\"user32.dll\")] public static extern void keybd_event(byte v, byte s, int f, int e);';[W.K]::keybd_event([byte]" + vk + ",0,0,0);Start-Sleep -Milliseconds 40;[W.K]::keybd_event([byte]" + vk + ",0,2,0)";
      const c = require('child_process').spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { windowsHide: true });
      let done = false; const fin = ok => { if (!done) { done = true; try { send(res, 200, { ok }); } catch (e) { /* */ } } };
      engLog('musique ' + b.action);
      c.on('error', () => fin(false)); c.on('exit', code => { engLog('musique ' + b.action + ' -> ' + code); fin(code === 0); }); setTimeout(() => { try { c.kill(); } catch (e) { /* */ } fin(false); }, 8000);
      return;
    }
    if (p === '/api/quit' && req.method === 'POST') { send(res, 200, { ok: true }); setTimeout(() => process.exit(0), 300); return; }
    return fail(res, 'Route inconnue', 404);
  } catch (e) {
    console.error(e);
    return fail(res, e, 400);
  }
}

// images des skins / circuits (lib/core/images.js)
const IMG = require('./lib/core/images')({ cfg: () => CFG, data: DATA, store, S });
const serveImg = IMG.serveImg, teamLogoFile = IMG.teamLogoFile;

// ------------------------------------------------------------ arret automatique si l'interface est fermee
let lastBeat = Date.now();
function heartbeat() { lastBeat = Date.now(); }
setInterval(() => {
  if (process.env.F1E_NO_AUTOQUIT) return;
  // pendant la course, la fenetre du launcher est reduite (le navigateur la met en veille : plus de signal) :
  // le jeu ouvert compte comme un signal, et on ne s'arrete jamais avec une course a valider
  if (Game.isAcRunning()) { heartbeat(); return; }
  if (Date.now() - lastBeat < 10 * 60 * 1000) return;
  try { if (store.listSaves().some(x => { const f = store.load(x.id); return f && f.pending; })) return; } catch (e) { return; }
  process.exit(0);
}, 60000).unref();

// Steam ouvert automatiquement avec le launcher (sinon Assetto Corsa ne demarre pas) : en arriere-plan, reduit
function ensureSteam() { Steam.ensure(); }

function slimProfile(dir) {
  // le profil de la fenetre grossit (mises a jour Edge, extensions, caches) et ralentit le demarrage : on met le superflu de cote
  try {
    const trash = path.join(DATA, '_a_supprimer_fenetre');
    for (const rel of ['component_crx_cache', 'ProvenanceData', 'Edge Entity Extraction', 'Edge Wallet', 'Edge Shopping', 'Subresource Filter', 'EdgeLanguageDetectionModel', 'Speech Recognition', 'BrowserMetrics', 'Default/Extensions', 'Default/EdgeCoupons', 'Default/Sync Data', 'Default/Service Worker', 'SingletonLock', 'SingletonCookie', 'SingletonSocket']) {
      const src = path.join(dir, rel);
      if (!U.exists(src)) continue;
      fs.mkdirSync(trash, { recursive: true });
      try { fs.renameSync(src, path.join(trash, rel.replace(/[\\/]/g, '_') + '_' + Date.now())); } catch (e) { /* en cours d'utilisation : on laisse */ }
    }
    // cache d'images trop gros : on le vide (les images se rechargent depuis le disque, c'est local)
    const cache = path.join(dir, 'Default', 'Cache');
    let size = 0; try { for (const f of fs.readdirSync(path.join(cache, 'Cache_Data'))) size += fs.statSync(path.join(cache, 'Cache_Data', f)).size; } catch (e) { /* rien */ }
    if (size > 150 * 1024 * 1024) { fs.mkdirSync(trash, { recursive: true }); try { fs.renameSync(cache, path.join(trash, 'Cache_' + Date.now())); } catch (e) { /* ignore */ } }
  } catch (e) { /* le demarrage ne doit jamais echouer pour ca */ }
}

function openWindow(url) {
  if (process.platform !== 'win32' || process.env.F1E_NO_BROWSER) return;
  const pf = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const pf64 = process.env.ProgramFiles || 'C:\\Program Files';
  const local = process.env.LOCALAPPDATA || '';
  const browsers = [path.join(pf, 'Microsoft', 'Edge', 'Application', 'msedge.exe'), path.join(pf64, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(pf64, 'Google', 'Chrome', 'Application', 'chrome.exe'), path.join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe'), path.join(local, 'Google', 'Chrome', 'Application', 'chrome.exe')];
  const b = browsers.find(x => U.exists(x));
  const profileDir = path.join(DATA, 'fenetre');
  slimProfile(profileDir);
  const full = (store.settings() || {}).fullscreen !== false; // plein ecran comme un vrai jeu (F11 pour en sortir)
  if (b) cp.spawn(b, ['--app=' + url, '--window-size=1600,940'].concat(full ? ['--start-fullscreen'] : []).concat([ '--user-data-dir=' + profileDir, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync', '--disable-component-update', '--disable-background-networking', '--disable-breakpad', '--disable-session-crashed-bubble', '--hide-crash-restore-bubble', '--disable-features=Translate,msEdgeShopping,msEdgeSidebar,msWalletCheckout,EdgeEntityExtraction,msEdgeCollections,OptimizationHints', '--autoplay-policy=no-user-gesture-required']), { detached: true, stdio: 'ignore' }).unref();
  else cp.spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsVerbatimArguments: false }).unref();
}

function start() {
  // voix de l'ingenieur : phrases fixes preparees une fois en arriere-plan (Windows)
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    // requetes venant d'un autre site (page web malveillante) ou d'un autre nom d'hote : refusees
    if (!trusted(req, PORT)) { res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Requête refusée'); }
    if (url.pathname.startsWith('/api/')) return api(req, res, url);
    if (url.pathname.startsWith('/img/')) return serveImg(res, url.pathname, url);
    if (url.pathname.startsWith('/fonds-perso/')) {
      const m = url.pathname.split('/'); let name = ''; try { name = decodeURIComponent(m[3] || ''); } catch (e) { /* */ }
      const f = m.length === 4 && FONDS.ownFile(m[2], name);
      if (!f) { res.writeHead(404); return res.end(); }
      return serveFile(res, f, req);
    }
    // ancienne adresse de l'interface d'essai : tout est maintenant dans l'interface principale (onglets de categorie)
    if (url.pathname === '/v2' || url.pathname.startsWith('/v2/')) { res.writeHead(302, { Location: '/' }); return res.end(); }
    let f = url.pathname === '/' ? '/index.html' : url.pathname;
    f = path.normalize(f).replace(/^([/\\])+/, '');
    const file = path.join(__dirname, 'ui', f);
    if (!file.startsWith(path.join(__dirname, 'ui'))) { res.writeHead(403); return res.end(); }
    serveFile(res, file, req);
  });
  server.on('error', (e) => {
    if (e.code === 'EADDRINUSE') {
      // deja lance : meme version -> on ouvre juste la fenetre ; ancienne version -> on l'arrete et on prend sa place
      http.get('http://127.0.0.1:' + PORT + '/api/ping', r => {
        let body = ''; r.on('data', c => { body += c; }); r.on('end', () => {
          let info = {}; try { info = JSON.parse(body); } catch (e) { /* ancien moteur */ }
          if (info.build === BUILD) { openWindow('http://127.0.0.1:' + PORT + '/'); setTimeout(() => process.exit(0), 500); return; }
          console.log('Ancienne version du moteur encore active : remplacement…');
          // une seule reprise du port : l'ancien moteur repond PUIS coupe la connexion, la reponse et l'erreur arrivent donc toutes les deux
          let taken = false;
          const take = () => { if (taken) return; taken = true; setTimeout(() => server.listen(PORT, '127.0.0.1'), 900); };
          const q = http.request({ host: '127.0.0.1', port: PORT, path: '/api/quit', method: 'POST' }, r2 => { r2.resume(); take(); });
          q.on('error', take); q.end('{}');
        });
      }).on('error', () => { console.error('Port ' + PORT + ' occupé.'); process.exit(1); });
    } else { console.error(e); process.exit(1); }
  });
  server.keepAliveTimeout = 120000; server.headersTimeout = 125000; // le jeu reutilise la connexion (micro start -> stop)
  server.listen(PORT, '127.0.0.1', () => {
    setTimeout(() => require('./lib/core/shortcut').ensure(ROOT), 4000); // raccourci du Bureau « AC Paddock »
    const url = 'http://127.0.0.1:' + PORT + '/';
    console.log('AC Paddock ' + VERSION + ' — ' + url);
    console.log('Dossier AC : ' + CFG.acRoot);
    console.log('Documents AC : ' + CFG.docsAc);
    ensureSteam();
    try { Apps.demarrage(CFG.acRoot); } catch (e) { console.error('Séparation des applis', e.message); }
    try { MP.resume(); } catch (e) { /* */ }
    try { setTimeout(() => VF.maybeRun(), 45000); } catch (e) { /* */ }
    // phrases de l'ingenieur pas encore enregistrees : preparees a l'avance, hors course
    setTimeout(() => {
      try {
        if (process.platform !== 'win32' || Game.isAcRunning() || (store.settings() || {}).engineerVoice === false) return;
        const V = require('./lib/voice');
        const idx = fs.readFileSync(path.join(V.voiceDir(CFG.acRoot), 'index.ini'), 'utf8');
        const known = new Set((idx.match(/\|.*$/gm) || []).map(l => l.slice(1).trim()));
        ENG.words(Object.values(V.loadPhrases(CFG.acRoot)).filter(t => !known.has(t)).concat(Array.from({ length: 60 }, (_, i) => String(i + 1)), '80'));
      } catch (e) { /* appli absente */ }
    }, 90000);
    try { setTimeout(() => MICSTT.init(), 8000); } catch (e) { /* */ }
    if (!process.env.F1E_NOWINDOW) openWindow(url);
    try { fs.writeFileSync(path.join(DATA, 'engine.json'), JSON.stringify({ pid: process.pid, build: BUILD, started: new Date().toISOString() })); } catch (e) { /* ignore */ }
    // menage : les fichiers de lancement des seances photo (rendu_*.ini) ne servent qu'une fois ; on garde les 2 derniers jours
    setTimeout(() => {
      const dir = path.join(DATA, 'courses');
      fs.readdir(dir, (err, files) => {
        if (err) return;
        const old = Date.now() - 2 * 86400000;
        for (const f of files) if (/^rendu_\d+\.ini$/.test(f)) fs.stat(path.join(dir, f), (e, st) => { if (!e && st.mtimeMs < old) fs.unlink(path.join(dir, f), () => {}); });
      });
    }, 30000).unref();
    // mise a jour des fichiers pendant que le moteur tourne : il se relance tout seul (jamais pendant que le jeu est ouvert)
    setInterval(() => {
      try {
        if (Game.isAcRunning() || computeBuild() === BUILD) return; // pendant la course : aucun parcours du disque
        const cp = require('child_process');
        cp.spawn(process.execPath, [path.join(__dirname, 'server.js')], { detached: true, stdio: 'ignore', env: Object.assign({}, process.env, { F1E_NOWINDOW: '1' }) }).unref();
      } catch (e) { /* ignore */ }
    }, 20000).unref(); // toutes les 20 s (et plus 5 s) : relire tous les fichiers du launcher coute cher sur un disque dur
    setTimeout(() => {
      // couleurs des livrees speciales (une fois par version) : les photos concernees sont supprimees pour etre refaites
      setTimeout(() => { try { if (process.platform === 'win32' && !fs.existsSync(path.join(DATA, 'recolor_v4.done'))) recolorSpecials(r => { if (r && r.analysed) fs.writeFileSync(path.join(DATA, 'recolor_v4.done'), new Date().toISOString()); }); } catch (e) { console.error('Couleurs livrées', e.message); } }, 20000);
      rescan(false, true);
      console.log('Contenu : ' + Object.keys(S.content ? S.content.cars : {}).length + ' voitures, ' + S.packs.length + ' saisons F1 détectées (' + S.scanMs + ' ms)');
    }, 30);
  });
}

if (require.main === module) start();
module.exports = { start, rescan, S, ctx, createSave, launchNext, eventStatus, store, CFG: () => CFG, ttView, ttData };
