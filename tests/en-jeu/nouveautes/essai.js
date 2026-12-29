'use strict';
// node essai.js <dossier du jeu> <Documents\Assetto Corsa> <circuit> <depasse|gare|grille> [angle du soleil] [place de depart] [1 = bouchon provoque] [m devant sa case] : tour de formation, problemes a gerer et arret au stand avec 12 voitures,
// puis tout est remis comme avant. La version a essayer doit deja etre installee.
const fs = require('fs'), path = require('path'), cp = require('child_process');
const [ac, docs, circuit, genre = 'depasse', soleil = '0', place = '5', bouchon = '0', avance = '0'] = process.argv.slice(2);
const here = __dirname, strat = path.join(ac, 'apps', 'lua', 'Gaby_Strategie_IA'), data = path.join(strat, 'data'), main = path.join(strat, 'Gaby_Strategie_IA.lua');
const ini = path.join(docs, 'cfg', 'race.ini'), res = path.join(docs, 'out', 'race_out.json');
const running = () => /acs\.exe/i.test(cp.execSync('tasklist /FI "IMAGENAME eq acs.exe" /NH').toString());
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  if (running()) throw new Error('le jeu est deja ouvert : rien fait');
  const ia = path.join(strat, 'f1e_ia.ini');
  if (['f1e_ia.ini', 'f1e_partie.ini'].map(f => path.join(strat, f)).some(f => fs.existsSync(f) && Date.now() - fs.statSync(f).mtimeMs < 5 * 60e3)) throw new Error('une partie vient d\'etre lancee : rien fait');
  if (!fs.existsSync(path.join(strat, 'formation.lua'))) throw new Error('formation.lua pas installe');
  if (fs.readFileSync(main, 'utf8').includes('essai_nouveautes')) throw new Error('l\'appli contient deja l\'essai');
  const N = 12, car = 'rss_formula_hybrid_2019', skins = fs.readdirSync(path.join(ac, 'content', 'cars', car, 'skins'));
  const L = ['[HEADER]', 'VERSION=2', '[REMOTE]', 'ACTIVE=0', '[REPLAY]', 'ACTIVE=0', '[BENCHMARK]', 'ACTIVE=0', '[RESTART]', 'ACTIVE=0', '[LAP_INVALIDATOR]', 'ALLOWED_TYRES_OUT=-1', '[GHOST_CAR]', 'RECORDING=0', 'PLAYING=0', 'LOAD=0', 'ENABLED=0',
    '[LIGHTING]', 'SUN_ANGLE=' + Math.max(-80, Math.min(80, +soleil)), ...(Math.abs(+soleil) > 80 ? ['__CM_UNCLAMPED_SUN_ANGLE=' + soleil] : []), 'TIME_MULT=1.0', 'CLOUD_SPEED=0.2', '[TEMPERATURE]', 'AMBIENT=22', 'ROAD=28', '[WEATHER]', 'NAME=3_clear', '[DYNAMIC_TRACK]', 'SESSION_START=100', 'RANDOMNESS=0', 'LAP_GAIN=1', 'SESSION_TRANSFER=100',
    '[RACE]', 'TRACK=' + circuit, 'CONFIG_TRACK=', 'MODEL=' + car, 'MODEL_CONFIG=', 'SKIN=' + skins[0], 'CARS=' + N, 'AI_LEVEL=95', 'FIXED_SETUP=0', 'PENALTIES=0', 'DRIFT_MODE=0', 'RACE_LAPS=12', 'JUMP_START_PENALTY=0',
    '[SESSION_0]', 'NAME=Course', 'DURATION_MINUTES=0', 'SPAWN_SET=START', 'TYPE=3', 'LAPS=12', 'STARTING_POSITION=' + place];
  for (let i = 0; i < N; i++) L.push('[CAR_' + i + ']', 'MODEL=' + car, 'SKIN=' + skins[i % skins.length], 'SETUP=', 'MODEL_CONFIG=', 'DRIVER_NAME=Essai ' + i, 'NATIONALITY=France', 'BALLAST=0', 'RESTRICTOR=0', ...(i ? ['AI_LEVEL=' + (97 - i % 6), 'AI_AGGRESSION=30'] : []));
  const garde = [ini, res, main, ...['f1e_ia.ini', 'f1e_partie.ini', 'f1e_race.json', 'f1e_grid.ini', 'f1e_meteo.ini', 'essai_nouveautes.lua'].map(f => path.join(strat, f))].map(f => [f, fs.existsSync(f) ? fs.readFileSync(f) : null]);
  const sauve = path.join(here, 'avant_' + genre); fs.rmSync(sauve, { recursive: true, force: true }); fs.mkdirSync(sauve, { recursive: true });
  garde.forEach(([f, b]) => { if (b) fs.writeFileSync(path.join(sauve, path.basename(f)), b); });
  if (fs.existsSync(data)) fs.cpSync(data, path.join(sauve, 'data'), { recursive: true, preserveTimestamps: true });
  let proc = null;
  try {
    fs.copyFileSync(path.join(here, genre === 'grille' ? 'essai_grille.lua' : 'essai_nouveautes.lua'), path.join(strat, 'essai_nouveautes.lua'));
    fs.writeFileSync(main, "Essai = require('essai_nouveautes')\r\n" + garde[2][1].toString('utf8') + '\r\nEssai.fin()\r\n');
    for (const f of ['f1e_partie.ini', 'f1e_grid.ini', 'f1e_meteo.ini', 'f1e_race.json']) fs.rmSync(path.join(strat, f), { force: true });
    fs.writeFileSync(ini, L.join('\r\n') + '\r\n');
    fs.writeFileSync(ia, ['[LAUNCHER]', 'DC_ONLY=0', 'PENALTIES=1', 'RETOURS=0', 'FORMATION=1', 'PEPIN=chauffe', 'PEPIN_AT=0.12', 'PEPIN_FATAL=0', 'STANDS=50', 'ESSAI=' + genre, 'LAPS=12', 'MATE=-1', 'TMATE=-1', 'VSC=0', 'RADIO=1', 'VOICE=0', 'TYRERULE=0', 'SETUP=0', 'PARCFERME=0', 'BASEMULT=1', 'RACEMULT=1', 'ASSIST=1', 'CLS=', 'MODE=quick', 'CAT=f1', 'TRACK=' + circuit, 'CAR=' + car, 'STAMP=' + Math.floor(Date.now() / 1000), 'ONLINE=0', 'BOUCHON=' + bouchon, 'AVANCE=' + avance, ''].join('\r\n'));
    const t0 = Date.now();
    proc = cp.spawn(path.join(ac, 'acs.exe'), [], { cwd: ac, detached: true, stdio: 'ignore' }); proc.unref();
    let vu = false, n = 0;
    // l'ecran entier, HUD compris
    const ecran = () => cp.execFile('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(here, '..', 'complet', 'ecran.ps1'), path.join(sauve, 'e' + String(++n).padStart(3, '0') + '.jpg')], { windowsHide: true }, () => {});
    while (Date.now() - t0 < 14 * 60e3) { await sleep(3000); const r = running(); if (r) { vu = true; ecran(); } else if (vu || Date.now() - t0 > 60e3) break; }
    console.log(vu ? 'jeu ferme' : 'le jeu ne s\'est pas ouvert', Math.round((Date.now() - t0) / 1000) + ' s');
    if (running()) { console.log('encore ouvert, je ferme celui que j\'ai lance'); try { process.kill(proc.pid); } catch (e) { console.log(e.message); } await sleep(4000); }
  } finally {
    const sortie = path.join(here, 'resultat_' + genre); fs.rmSync(sortie, { recursive: true, force: true }); fs.mkdirSync(sortie, { recursive: true });
    for (const f of fs.readdirSync(strat)) if (/^essai_nouveautes_.*\.(log|jpg)$/.test(f)) { fs.copyFileSync(path.join(strat, f), path.join(sortie, f)); fs.rmSync(path.join(strat, f)); }
    for (const f of fs.readdirSync(sauve)) if (/^e\d+\.jpg$/.test(f)) fs.renameSync(path.join(sauve, f), path.join(sortie, f));
    if (fs.existsSync(path.join(strat, 'f1e_race.json'))) fs.copyFileSync(path.join(strat, 'f1e_race.json'), path.join(sortie, 'f1e_race.json'));
    for (const [f, b] of garde) { if (b) fs.writeFileSync(f, b); else fs.rmSync(f, { force: true }); }
    const av = path.join(sauve, 'data');
    if (fs.existsSync(av)) { for (const f of fs.readdirSync(data, { recursive: true })) if (!fs.existsSync(path.join(av, f))) fs.rmSync(path.join(data, f), { recursive: true, force: true }); fs.cpSync(av, data, { recursive: true, preserveTimestamps: true }); }
    const csp = path.join(docs, 'logs', 'custom_shaders_patch.log');
    if (fs.existsSync(csp)) fs.copyFileSync(csp, path.join(sortie, 'custom_shaders_patch.log'));
    console.log('remis comme avant');
  }
})().catch(e => { console.error('ECHEC', e.message); process.exit(1); });
