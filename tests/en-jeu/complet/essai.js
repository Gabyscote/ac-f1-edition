'use strict';
// node essai.js <dossier du launcher> <jeu> <Documents\Assetto Corsa> <copie des donnees> [course.json]
// Vrai launcher sur une copie des donnees, vraie course lancee en direct, resultat lu par le launcher, puis tout est remis.
const fs = require('fs'), path = require('path'), cp = require('child_process');
const [launcher, ac, docs, copie, course] = process.argv.slice(2);
const here = __dirname, strat = path.join(ac, 'apps', 'lua', 'Gaby_Strategie_IA'), data = path.join(strat, 'data'), main = path.join(strat, 'Gaby_Strategie_IA.lua'), cfg = path.join(docs, 'cfg');
const B = 'http://127.0.0.1:8727', sleep = ms => new Promise(r => setTimeout(r, ms));
const running = () => /acs\.exe/i.test(cp.execSync('tasklist /FI "IMAGENAME eq acs.exe" /NH').toString());
const lire = d => { const r = {}; for (const f of fs.readdirSync(d, { recursive: true })) { const p = path.join(d, f); const s = fs.statSync(p); if (s.isFile() && s.size < 5e6) r[f] = fs.readFileSync(p); } return r; };
const ecarts = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => !a[k] || !b[k] || !a[k].equals(b[k])).map(k => (a[k] ? b[k] ? '~' : '-' : '+') + k);
const api = async (p, b) => { const r = await fetch(B + p, b ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) } : {}); const t = await r.text(); if (!r.ok) throw new Error(p + ' ' + r.status + ' ' + t.slice(0, 300)); return JSON.parse(t); };
(async () => {
  if (running()) throw new Error('le jeu est deja ouvert : rien fait');
  const x = JSON.parse(fs.readFileSync(course || path.join(here, 'course.json'), 'utf8'));
  const sortie = path.join(here, 'resultat' + (course ? '-' + path.basename(course, '.json') : '')); fs.rmSync(sortie, { recursive: true, force: true }); fs.mkdirSync(sortie, { recursive: true });
  const J = []; const say = (...a) => { const l = new Date().toTimeString().slice(0, 8) + ' ' + a.join(' '); J.push(l); console.log(l); fs.writeFileSync(path.join(sortie, 'journal.txt'), J.join('\n')); };
  const res = path.join(docs, 'out', 'race_out.json');
  const garde = [main, res, ...['f1e_ia.ini', 'f1e_partie.ini', 'f1e_race.json', 'f1e_grid.ini', 'f1e_meteo.ini', 'essai_complet.lua'].map(f => path.join(strat, f))].map(f => [f, fs.existsSync(f) ? fs.readFileSync(f) : null]);
  const avantCfg = lire(cfg), avantData = lire(data), replays = new Set(fs.readdirSync(path.join(docs, 'replay'), { recursive: true }));
  fs.writeFileSync(path.join(sortie, 'main_avant.lua'), garde[0][1]);
  let srv = null;
  try {
    fs.copyFileSync(path.join(here, 'essai_complet.lua'), path.join(strat, 'essai_complet.lua'));
    fs.writeFileSync(main, Buffer.concat([Buffer.from("Essai = require('essai_complet')\r\n"), garde[0][1], Buffer.from('\r\nEssai.fin()\r\n')]));
    const log = fs.openSync(path.join(sortie, 'launcher.log'), 'w');
    srv = cp.spawn(process.execPath, ['server.js'], { cwd: path.join(launcher, 'app'), env: { ...process.env, F1E_DATA: copie, F1E_PORT: '8727', F1E_NOWINDOW: '1', F1E_NO_VOICEFR: '1' }, stdio: ['ignore', log, log] });
    for (let k = 0; ; k++) { try { const s = await api('/api/state'); if (!s.scanning) break; } catch (e) { if (k > 40) throw e; } await sleep(1000); }
    await sleep(3000);
    let U = { launch: '/api/v2/perso/launch', event: '/api/v2/perso/event', fin: ['/api/v2/perso/finish', { keep: true }] }, corps = x;
    if (x.creer) { const s = await api(x.creer[0], x.creer[1]); const u = x.partie + (s.id || s.save.id); if (x.reglages) await api(u + '/settings', x.reglages); U = { launch: u + '/launch', event: u + '/event', fin: [u + (x.fin || '/event/apply'), {}] }; corps = {}; say('partie creee', u); }
    let p = await api(U.launch, corps); p = p.event || p; p.entries = p.entries || []; say('lance :', p.title, p.entries.length, 'voitures', JSON.stringify(p.sessions));
    await sleep(1500);
    const pendant = lire(cfg); say('reglages pendant :', ecarts(avantCfg, pendant).join(' '));
    for (const k of ecarts(avantCfg, pendant)) if (k[0] === '~') { const f = k.slice(1); fs.mkdirSync(path.join(sortie, 'pendant', path.dirname(f)), { recursive: true }); fs.writeFileSync(path.join(sortie, 'pendant', f), pendant[f]); fs.mkdirSync(path.join(sortie, 'avant', path.dirname(f)), { recursive: true }); fs.writeFileSync(path.join(sortie, 'avant', f), avantCfg[f]); }
    let vu = false, n = 0, der = '', t0 = Date.now(), tE = 0;
    while (Date.now() - t0 < 32 * 60e3) {
      const e = await api(U.event).catch(q => ({ status: 'erreur ' + q.message }));
      if (e.status !== der) say('etat launcher :', der = e.status, e.note || '');
      const r = running(); if (r) vu = true;
      if (vu && !r) break;
      if (!vu && Date.now() - t0 > 90e3) { say('jeu jamais ouvert'); break; }
      if (r && Date.now() - tE > 15000) { tE = Date.now(); cp.execFile('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(here, 'ecran.ps1'), path.join(sortie, 'e' + String(++n).padStart(3, '0') + '.jpg')], { windowsHide: true }, () => {}); }
      await sleep(3000);
    }
    say('jeu ferme'); await sleep(12000);
    const ev = await api(U.event); fs.writeFileSync(path.join(sortie, 'resultat.json'), JSON.stringify(ev, null, 1)); say('resultat :', ev.status, ev.results ? JSON.stringify(ev.results.rows || ev.results).slice(0, 600) : '');
    const fin = await api(...U.fin); fs.writeFileSync(path.join(sortie, 'fin.json'), JSON.stringify(fin, null, 1));
    const tours = await api('/api/tours'); fs.writeFileSync(path.join(sortie, 'tours.json'), JSON.stringify(tours)); say('tours :', JSON.stringify(tours).slice(0, 400));
    const mom = await api('/api/moments'); say('moments :', JSON.stringify(mom).slice(0, 300));
    await sleep(3000);
    say('reglages apres fermeture, differents d\'avant :', ecarts(avantCfg, lire(cfg)).join(' ') || 'aucun');
    say('replays crees :', fs.readdirSync(path.join(docs, 'replay'), { recursive: true }).filter(f => !replays.has(f)).join(' ') || 'aucun');
  } catch (e) { say('ECHEC', e.stack); } finally {
    if (running()) { say('le jeu est encore ouvert, je le ferme (c\'est le mien)'); cp.execSync('taskkill /IM acs.exe /F'); await sleep(4000); }
    if (srv) { srv.kill(); await sleep(1000); }
    for (const f of fs.readdirSync(strat)) if (/^essai_complet_/.test(f)) { fs.copyFileSync(path.join(strat, f), path.join(sortie, f)); fs.rmSync(path.join(strat, f)); }
    const apres = lire(data); for (const k of ecarts(avantData, apres)) { const f = k.slice(1); if (apres[f]) { fs.mkdirSync(path.join(sortie, 'data', path.dirname(f)), { recursive: true }); fs.writeFileSync(path.join(sortie, 'data', f), apres[f]); } if (avantData[f]) fs.writeFileSync(path.join(data, f), avantData[f]); else fs.rmSync(path.join(data, f), { force: true }); }
    const cf = lire(cfg); for (const k of ecarts(avantCfg, cf)) { const f = k.slice(1); if (avantCfg[f]) fs.writeFileSync(path.join(cfg, f), avantCfg[f]); else fs.rmSync(path.join(cfg, f), { force: true }); }
    for (const [f, b] of garde) { if (b) fs.writeFileSync(f, b); else fs.rmSync(f, { force: true }); }
    say('remis comme avant');
  }
})().catch(e => { console.error('ECHEC', e.message); process.exit(1); });
