'use strict';
// node essai.js <launcher> <jeu> <docs> : entre sur le serveur avec IA local par le code du launcher (salon.js), sans volant, puis remet tout.
const fs = require('fs'), path = require('path'), cp = require('child_process'), os = require('os');
const [launcher, ac, docs] = process.argv.slice(2);
process.env.F1E_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-essai-srv-'));
const S = require(path.join(launcher, 'app/lib/salon')), U = require(path.join(launcher, 'app/lib/util'));
const strat = path.join(ac, 'apps/lua/Gaby_Strategie_IA'), main = path.join(strat, 'Gaby_Strategie_IA.lua'), ini = path.join(docs, 'cfg/race.ini'), here = __dirname, sortie = path.join(here, 'resultat');
const running = () => /acs\.exe/i.test(cp.execSync('tasklist /FI "IMAGENAME eq acs.exe" /NH').toString()), sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  if (running()) throw new Error('jeu deja ouvert');
  const info = await (await fetch('http://127.0.0.1:8081/INFO')).json();
  console.log('serveur : seance', info.session, 'reste', info.timeleft);
  const garde = [ini, main, path.join(docs, 'out/race_out.json')].map(f => [f, fs.existsSync(f) ? fs.readFileSync(f) : null]);
  if (/require\('essai_/.test(garde[1][1].toString('latin1'))) throw new Error('un essai est deja en place');
  const base = U.readIni(ini), det = await S.lire('127.0.0.1', 8081), pl = S.places(det, { cars: {}, tracks: { ks_red_bull_ring: { layouts: { layout_gp: { name: 'RBR' } } } } });
  console.log(pl.track, pl.layout, pl.trackInstalled, String(det.features));
  while ((await (await fetch('http://127.0.0.1:8081/INFO')).json()).session !== 1) await sleep(5000); // entree possible des les essais
  try {
    fs.copyFileSync(path.join(here, 'essai_serveur.lua'), path.join(strat, 'essai_serveur.lua'));
    fs.writeFileSync(main, Buffer.concat([Buffer.from("Essai = require('essai_serveur')\r\n"), garde[1][1], Buffer.from('\r\nEssai.fin()\r\n')]));
    fs.writeFileSync(ini, S.raceIni({ base, ip: '127.0.0.1', port: info.tport, httpPort: info.cport, serverName: info.name, car: 'rss_formula_hybrid_2019', skin: '88_Gabriel_Roger_Porsche', track: pl.track, layout: pl.layout, features: det.features, name: 'Essai', nat: 'FRA', guid: (base.REMOTE || {}).GUID }));
    const t0 = Date.now(), p = cp.spawn(path.join(ac, 'acs.exe'), [], { cwd: ac, detached: true, stdio: 'ignore' }); p.unref();
    let vu = false;
    while (Date.now() - t0 < 28 * 60e3) { await sleep(3000); const r = running(); if (r) vu = true; else if (vu || Date.now() - t0 > 60e3) break; }
    console.log(vu ? 'jeu ferme' : 'jamais ouvert', Math.round((Date.now() - t0) / 1000));
    if (running()) { process.kill(p.pid); await sleep(4000); }
  } finally {
    fs.rmSync(sortie, { recursive: true, force: true }); fs.mkdirSync(sortie, { recursive: true });
    for (const f of fs.readdirSync(strat)) if (/^essai_serveur_/.test(f)) { fs.copyFileSync(path.join(strat, f), path.join(sortie, f)); fs.rmSync(path.join(strat, f)); }
    fs.rmSync(path.join(strat, 'essai_serveur.lua'), { force: true });
    for (const [f, b] of garde) if (b) fs.writeFileSync(f, b); else fs.rmSync(f, { force: true });
    for (const f of ['custom_shaders_patch.log', 'log.txt']) if (fs.existsSync(path.join(docs, 'logs', f))) fs.copyFileSync(path.join(docs, 'logs', f), path.join(sortie, f));
    console.log('remis comme avant');
  }
})().catch(e => { console.error('ECHEC', e.message); process.exit(1); });
