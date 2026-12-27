'use strict';
// node essai.js <dossier du launcher installe> <dossier du jeu> <Documents\Assetto Corsa> <circuit> [trace] : ouvre le vrai mode photo par le vrai chemin
// (module du launcher, Content Manager), le fait jouer seul, puis remet tout comme avant. Les reglages du launcher sont lus dans une copie.
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
const [launcher, ac, docs, track, layout = ''] = process.argv.slice(2);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-essai-photo-')), sortie = path.join(__dirname, 'resultat');
for (const f of ['config.json', 'settings.json']) { const s = path.join(launcher, 'data', f); if (fs.existsSync(s)) fs.copyFileSync(s, path.join(tmp, f)); }
process.env.F1E_DATA = tmp;
const lib = f => require(path.join(launcher, 'app', 'lib', f));
const pid = () => (/acs\.exe\s+(\d+)/i.exec(cp.execSync('tasklist /FI "IMAGENAME eq acs.exe" /NH').toString()) || [])[1], running = () => !!pid();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const screens = path.join(docs, 'screens'), liste = () => fs.existsSync(screens) ? fs.readdirSync(screens) : [];
(async () => {
  if (running()) throw new Error('le jeu est deja ouvert : rien fait');
  const Apps = lib('apps'), { weatherNameMapper } = lib('serveur/lancement');
  lib('volant').debut = () => {}; // le volant de gaby n'est pas touche pendant l'essai
  const store = new (lib('store'))(tmp), cfg = Object.assign(store.get('config.json', {}), { acRoot: ac, docsAc: docs });
  const cars = [['rss_formula_hybrid_2019', 0], ['rss_formula_hybrid_2019', 1], ['rss_formula_hybrid_2019', 2]].map(([car, n]) => ({ car, skin: fs.readdirSync(path.join(ac, 'content', 'cars', car, 'skins'))[n] }));
  const content = { cars: {}, tracks: { [track]: { id: track, layouts: { [layout]: { layout, name: track } } } } };
  for (const c of cars) { const x = content.cars[c.car] = content.cars[c.car] || { id: c.car, name: c.car, skins: {} }; x.skins[c.skin] = { id: c.skin }; }
  const M = lib('v2/mode-photo')({ S: { content }, data: tmp, cfg: () => cfg, settings: () => store.settings(), profile: () => ({ name: 'Essai' }), weatherName: weatherNameMapper });
  const mode = path.join(ac, 'extension', 'lua', 'new-modes', 'ac-paddock-photo'), avant = liste();
  const ini = path.join(docs, 'cfg', 'race.ini'), race = fs.existsSync(ini) ? fs.readFileSync(ini) : null;
  try {
    M.launch({ cars, track, layout, hour: 18, weather: 'clear', fige: true });
    const f = path.join(mode, 'mode.lua');
    fs.writeFileSync(f, fs.readFileSync(path.join(__dirname, 'essai_photo.lua'), 'utf8') + '\n' + fs.readFileSync(f, 'utf8') + '\nEssai.fin()\n');
    const t0 = Date.now(); let vu = false, mien = null;
    while (Date.now() - t0 < 9 * 60e3) { await sleep(3000); const r = running(); if (r && !vu) { vu = true; mien = pid(); console.log('jeu ouvert', Math.round((Date.now() - t0) / 1000) + ' s'); fs.copyFileSync(ini, path.join(tmp, 'race_lu.ini')); } if (!r && (vu || Date.now() - t0 > 120e3)) break; }
    console.log(vu ? 'jeu ferme' : 'le jeu ne s\'est pas ouvert', Math.round((Date.now() - t0) / 1000) + ' s');
    if (mien && pid() === mien) { console.log('encore ouvert, je ferme celui que j\'ai lance'); cp.execSync('taskkill /PID ' + mien + ' /F'); await sleep(4000); }
  } finally {
    fs.rmSync(sortie, { recursive: true, force: true }); fs.mkdirSync(sortie, { recursive: true });
    const copie = (d, f) => { const s = path.join(d, f); if (fs.existsSync(s)) fs.copyFileSync(s, path.join(sortie, path.basename(f))); };
    if (fs.existsSync(mode)) for (const f of fs.readdirSync(mode)) if (/^essai_/.test(f)) { copie(mode, f); fs.rmSync(path.join(mode, f)); }
    for (const f of liste()) if (!avant.includes(f)) { copie(screens, f); fs.rmSync(path.join(screens, f)); } // photos prises par l'essai seulement
    copie(tmp, 'race_lu.ini'); copie(tmp, path.join('photo', 'derniere.json')); copie(mode, 'scene.json'); copie(path.join(docs, 'logs'), 'custom_shaders_patch.log');
    // le vrai mode, sans l'essai autour
    const src = path.join(launcher, 'app', 'extras', 'photo', 'ac-paddock-photo', 'mode.lua');
    if (fs.existsSync(mode)) fs.copyFileSync(src, path.join(mode, 'mode.lua'));
    if (!running()) { M.finish(); Apps.finPartie(ac); }
    if (race) fs.writeFileSync(ini, race);
    fs.rmSync(tmp, { recursive: true, force: true });
    console.log('remis comme avant');
  }
  process.exit(0);
})().catch(e => { console.error('ECHEC', e.message); process.exit(1); });
