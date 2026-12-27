'use strict';
// node essai.js <dossier du jeu> <Documents\Assetto Corsa> <circuit> <propre|origine> [tours] [trace] : 20 voitures, puis tout est remis comme avant.
// La voiture du joueur roule en pilote automatique. Resultats dans resultat-<style>\ ; analyse.js les compare. Meme methode que tests/en-jeu/retour.
const fs = require('fs'), path = require('path'), cp = require('child_process');
const [ac, docs, circuit, style, tours, trace] = process.argv.slice(2);
const STYLES = { propre: ['IA_COMBAT=1', 'IA_PLACE=1.1', 'IA_TEMPS=3.2', 'IA_PAUSE=30', 'IA_DEFENSE=1', 'IA_PRUDENCE=1.25', 'IA_DEPART=35', 'IA_FAUTES=0'], origine: ['IA_COMBAT=0'] };
const here = __dirname, strat = path.join(ac, 'apps', 'lua', 'Gaby_Strategie_IA'), data = path.join(strat, 'data'), main = path.join(strat, 'Gaby_Strategie_IA.lua');
const ini = path.join(docs, 'cfg', 'race.ini'), res = path.join(docs, 'out', 'race_out.json'), csp = path.join(docs, 'cfg', 'extension', 'new_behaviour.ini');
const running = () => /acs\.exe/i.test(cp.execSync('tasklist /FI "IMAGENAME eq acs.exe" /NH').toString());
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  if (!STYLES[style]) throw new Error('style : propre ou origine');
  if (running()) throw new Error('le jeu est deja ouvert : rien fait');
  if (['f1e_ia.ini', 'f1e_partie.ini'].map(f => path.join(strat, f)).some(f => fs.existsSync(f) && Date.now() - fs.statSync(f).mtimeMs < 5 * 60e3)) throw new Error('une partie vient d\'etre lancee : rien fait');
  if (!fs.existsSync(path.join(strat, 'combat.lua'))) throw new Error('combat.lua pas installe');
  if (/require\('essai_/.test(fs.readFileSync(main, 'latin1'))) throw new Error('l\'appli contient deja un essai');
  if (!fs.existsSync(path.join(ac, 'content', 'tracks', circuit, trace || '', 'ai', 'fast_lane.ai'))) throw new Error('circuit sans trajectoire IA : ' + circuit);
  const N = 20, LAPS = +tours || 8, car = 'rss_formula_hybrid_2019', skins = fs.readdirSync(path.join(ac, 'content', 'cars', car, 'skins'));
  const L = ['[HEADER]', 'VERSION=2', '[REMOTE]', 'ACTIVE=0', '[REPLAY]', 'ACTIVE=0', '[BENCHMARK]', 'ACTIVE=0', '[RESTART]', 'ACTIVE=0', '[LAP_INVALIDATOR]', 'ALLOWED_TYRES_OUT=-1', '[GHOST_CAR]', 'RECORDING=0', 'PLAYING=0', 'LOAD=0', 'ENABLED=0',
    '[LIGHTING]', 'SUN_ANGLE=0', 'TIME_MULT=1.0', 'CLOUD_SPEED=0.2', '[TEMPERATURE]', 'AMBIENT=22', 'ROAD=28', '[WEATHER]', 'NAME=3_clear', '[DYNAMIC_TRACK]', 'SESSION_START=100', 'RANDOMNESS=0', 'LAP_GAIN=1', 'SESSION_TRANSFER=100',
    '[RACE]', 'TRACK=' + circuit, 'CONFIG_TRACK=' + (trace || ''), 'MODEL=' + car, 'MODEL_CONFIG=', 'SKIN=' + skins[0], 'CARS=' + N, 'AI_LEVEL=95', 'FIXED_SETUP=0', 'PENALTIES=0', 'DRIFT_MODE=0', 'RACE_LAPS=' + LAPS, 'JUMP_START_PENALTY=0',
    '[SESSION_0]', 'NAME=Course', 'DURATION_MINUTES=0', 'SPAWN_SET=START', 'TYPE=3', 'LAPS=' + LAPS, 'STARTING_POSITION=10'];
  // niveaux melanges : des voitures rapides partent derriere des lentes, il y a donc des depassements a faire (le meme plateau pour les deux styles)
  for (let i = 0; i < N; i++) L.push('[CAR_' + i + ']', 'MODEL=' + car, 'SKIN=' + skins[i % skins.length], 'SETUP=', 'MODEL_CONFIG=', 'DRIVER_NAME=Essai ' + i, 'NATIONALITY=France', 'BALLAST=0', 'RESTRICTOR=0', ...(i ? ['AI_LEVEL=' + (90 + (i * 7) % 11), 'AI_AGGRESSION=20'] : []));
  const garde = [ini, res, csp, main, ...['f1e_ia.ini', 'f1e_partie.ini', 'f1e_race.json', 'f1e_grid.ini', 'f1e_meteo.ini', 'essai_ia.lua'].map(f => path.join(strat, f))].map(f => [f, fs.existsSync(f) ? fs.readFileSync(f) : null]);
  const sauve = path.join(here, 'avant-' + style); fs.rmSync(sauve, { recursive: true, force: true }); fs.mkdirSync(sauve, { recursive: true });
  garde.forEach(([f, b]) => { if (b) fs.writeFileSync(path.join(sauve, path.basename(f)), b); });
  if (fs.existsSync(data)) fs.cpSync(data, path.join(sauve, 'data'), { recursive: true, preserveTimestamps: true });
  let proc = null;
  try {
    fs.copyFileSync(path.join(here, 'essai_ia.lua'), path.join(strat, 'essai_ia.lua'));
    fs.writeFileSync(main, Buffer.concat([Buffer.from("Essai = require('essai_ia')\r\n"), garde[3][1], Buffer.from('\r\nEssai.fin()\r\n')]));
    for (const f of ['f1e_partie.ini', 'f1e_grid.ini', 'f1e_meteo.ini', 'f1e_race.json']) fs.rmSync(path.join(strat, f), { force: true });
    fs.writeFileSync(ini, L.join('\r\n') + '\r\n');
    // comme le launcher : option « IA plus vives » de CSP coupee avec le style Propre, laissee telle quelle avec D'origine
    if (style === 'propre' && garde[2][1]) fs.writeFileSync(csp, garde[2][1].toString('latin1').replace(/^(\s*REDUCE_STABILIZATION\s*=\s*)1/m, (_, a) => a + '0'), 'latin1');
    fs.writeFileSync(path.join(strat, 'f1e_ia.ini'), ['[LAUNCHER]', 'DC_ONLY=1', 'PENALTIES=0', 'LAPS=' + LAPS, 'VSC=0', 'RADIO=0', 'TYRERULE=0', 'ASSIST=1', 'CLS=', 'IA_STYLE=' + style, ...STYLES[style], 'MODE=perso', 'TRACK=' + circuit, 'CAR=' + car, 'STAMP=' + Math.floor(Date.now() / 1000), 'ONLINE=0', ''].join('\r\n'));
    const t0 = Date.now();
    proc = cp.spawn(path.join(ac, 'acs.exe'), [], { cwd: ac, detached: true, stdio: 'ignore' }); proc.unref();
    let vu = false;
    while (Date.now() - t0 < 25 * 60e3) { await sleep(3000); const r = running(); if (r) vu = true; else if (vu || Date.now() - t0 > 60e3) break; }
    console.log(vu ? 'jeu ferme' : 'le jeu ne s\'est pas ouvert', Math.round((Date.now() - t0) / 1000) + ' s');
    if (running()) { console.log('encore ouvert, je ferme celui que j\'ai lance'); try { process.kill(proc.pid); } catch (e) { console.log(e.message); } await sleep(4000); }
  } finally {
    const sortie = path.join(here, 'resultat-' + style); fs.rmSync(sortie, { recursive: true, force: true }); fs.mkdirSync(sortie, { recursive: true });
    for (const f of fs.readdirSync(strat)) if (/^essai_ia_.*\.(log|csv|jpg)$/.test(f)) { fs.copyFileSync(path.join(strat, f), path.join(sortie, f)); fs.rmSync(path.join(strat, f)); }
    for (const f of [path.join(strat, 'f1e_race.json'), path.join(docs, 'logs', 'custom_shaders_patch.log')]) if (fs.existsSync(f)) fs.copyFileSync(f, path.join(sortie, path.basename(f)));
    if (fs.existsSync(path.join(data, 'ia'))) fs.cpSync(path.join(data, 'ia'), path.join(sortie, 'ia'), { recursive: true });
    for (const [f, b] of garde) { if (b) fs.writeFileSync(f, b); else fs.rmSync(f, { force: true }); }
    const av = path.join(sauve, 'data');
    if (fs.existsSync(av)) { for (const f of fs.readdirSync(data, { recursive: true })) if (!fs.existsSync(path.join(av, f))) fs.rmSync(path.join(data, f), { recursive: true, force: true }); fs.cpSync(av, data, { recursive: true, preserveTimestamps: true }); }
    console.log('remis comme avant');
  }
})().catch(e => { console.error('ECHEC', e.message); process.exit(1); });
