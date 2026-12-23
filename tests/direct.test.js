'use strict';
// Lancement direct (sans Content Manager) : le jeu est ouvert, suivi, relance s'il le demande, et Content Manager prend le relais en cas d'echec
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
process.env.F1E_NO_LAUNCH = '1';
const Direct = require('../app/lib/direct');
const Steam = require('../app/lib/steam');

function pc() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-direct-')), acRoot = path.join(root, 'jeu'), docsAc = path.join(root, 'docs');
  for (const d of [acRoot, path.join(docsAc, 'cfg'), path.join(docsAc, 'out'), path.join(docsAc, 'replay')]) fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(acRoot, 'acs.exe'), '');
  return { acRoot, docsAc, ini: path.join(docsAc, 'cfg', 'race.ini'), out: path.join(docsAc, 'out', 'race_out.json'), rep: path.join(docsAc, 'replay') };
}
// parties : durees d'ouverture du jeu a chaque lancement (0 : il ne s'ouvre pas) ; fin(n) : ce que le jeu ecrit en se fermant
// (50 ms plus tot : l'horloge des fichiers retarde de quelques ms sur Date.now())
function faux(parties, fin) {
  const base = Date.now() - 50; let t = 0, jusqua = -1, ouvert = false;
  const io = { n: 0, now: () => base + t, sleep: async ms => { t += ms; }, ouvrir: () => { const d = parties[io.n++] || 0; ouvert = d > 0; jusqua = t + d; },
    running: async () => { if (ouvert && t >= jusqua) { ouvert = false; if (fin) fin(io.n); } return ouvert; } };
  return io;
}
let dit = '';
const partie = (j, io, o) => { let r = 0; return Direct.suivre(Object.assign({ acRoot: j.acRoot, docsAc: j.docsAc, repli: () => { r++; dit = Steam.message(); io.ouvrir(); } }, o), io).then(etat => ({ etat, replis: r, ouvertures: io.n - r })); };

test('steam_appid.txt est cree s\'il manque, jamais remplace ; Python du PC ecarte', () => {
  const j = pc(), f = path.join(j.acRoot, 'steam_appid.txt');
  Direct.preparer(j.acRoot); assert.strictEqual(fs.readFileSync(f, 'utf8'), '244210');
  fs.writeFileSync(f, '244210\r\n'); Direct.preparer(j.acRoot); assert.strictEqual(fs.readFileSync(f, 'utf8'), '244210\r\n');
  fs.unlinkSync(path.join(j.acRoot, 'acs.exe')); assert.throws(() => Direct.preparer(j.acRoot), /introuvable/);
  assert.deepStrictEqual(Direct.environnement({ PATH: 'a', PythonHome: 'b', PYTHONPATH: 'c' }), { PATH: 'a' });
});

test('course normale : une ouverture, pas de relais, replay enregistre renomme', async () => {
  const j = pc();
  fs.writeFileSync(path.join(j.rep, 'ancien'), 'x'); fs.utimesSync(path.join(j.rep, 'ancien'), 1, 1);
  const r = await partie(j, faux([600000], () => { fs.writeFileSync(path.join(j.rep, 'ma course'), 'x'); fs.writeFileSync(path.join(j.rep, 'cr'), 'x'); }));
  assert.deepStrictEqual(r, { etat: 'fini', replis: 0, ouvertures: 1 });
  assert.deepStrictEqual(fs.readdirSync(j.rep).sort(), ['ancien', 'cr', 'ma course.acreplay']);
});

test('jeu qui ne s\'ouvre pas ou plante au chargement : Content Manager prend le relais une seule fois', async () => {
  assert.deepStrictEqual(await partie(pc(), faux([0, 600000])), { etat: 'repli', replis: 1, ouvertures: 1 });
  assert.match(dit, /Content Manager/); assert.deepStrictEqual([Steam.message(), Steam.failed()], ['', false], 'message retire une fois le jeu ouvert');
  assert.deepStrictEqual(await partie(pc(), faux([8000])), { etat: 'repli', replis: 1, ouvertures: 1 });
  assert.deepStrictEqual(await partie(pc(), faux([8000]), { photo: true }), { etat: 'fini', replis: 0, ouvertures: 1 });
  const j = pc();
  assert.strictEqual((await partie(j, faux([8000], () => fs.writeFileSync(j.out, '{}')))).etat, 'fini', 'quitte vite mais avec un resultat');
  assert.strictEqual((await partie(pc(), faux([0]), { repli: null })).etat, 'echec');
  assert.ok(Steam.failed());
  Steam.cancel();
});

test('le jeu demande a etre rouvert : relance, et la demande est effacee', async () => {
  const j = pc();
  Direct.ecrireCourse(j.docsAc, '[RACE]\r\nTRACK=spa\r\n\r\n[RESTART]\r\nACTIVE=0\r\n');
  const r = await partie(j, faux([60000, 60000], n => { if (n === 1) fs.writeFileSync(j.ini, fs.readFileSync(j.ini, 'utf8').replace('ACTIVE=0', 'ACTIVE=1')); }));
  assert.deepStrictEqual(r, { etat: 'fini', replis: 0, ouvertures: 2 });
  assert.match(fs.readFileSync(j.ini, 'utf8'), /TRACK=spa[\s\S]*ACTIVE=0/);
});

test('lancement annule dans le launcher : ni relais ni relance', async () => {
  const io = faux([0]), dormir = io.sleep; let k = 0;
  io.sleep = async ms => { if (++k === 3) Steam.cancel(); return dormir(ms); };
  assert.deepStrictEqual(await partie(pc(), io), { etat: 'annule', replis: 0, ouvertures: 1 });
});
