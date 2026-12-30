'use strict';
// Mode photo : ce que le launcher ecrit pour le jeu, et la place des voitures gardee d'une fois a l'autre
const test = require('node:test');
const assert = require('node:assert');
const os = require('os');
const fs = require('fs');
const path = require('path');
process.env.F1E_NO_LAUNCH = '1';
const U = require('../app/lib/util');
const MP = require('../app/lib/v2/mode-photo');

function monde(csp) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-photo-')), acRoot = path.join(dir, 'ac'), docsAc = path.join(dir, 'docs'), data = path.join(dir, 'data');
  for (const d of [csp === false ? acRoot : path.join(acRoot, 'extension'), path.join(acRoot, 'apps', 'lua', 'Gaby_Strategie_IA'), path.join(docsAc, 'cfg'), data]) fs.mkdirSync(d, { recursive: true });
  const car = (id, ...s) => ({ id, name: id, skins: Object.fromEntries(s.map(x => [x, { id: x, driver: 'P ' + x }])) });
  const S = { content: { cars: { a: car('a', 'a1', 'a2'), b: car('b', 'b1') }, tracks: { spa: { id: 'spa', layouts: { '': { layout: '', name: 'Spa', pitboxes: 3 } } } } } };
  const M = MP({ S, data, cfg: () => ({ acRoot, docsAc }), profile: () => ({ name: 'Test' }), settings: () => ({}), weatherName: () => n => n });
  const ini = () => { const d = path.join(data, 'courses'); return U.readIni(path.join(d, fs.readdirSync(d).sort().pop())); };
  const mode = path.join(acRoot, 'extension', 'lua', 'new-modes', 'ac-paddock-photo');
  return { M, data, acRoot, mode, ini, scene: () => U.readJson(path.join(mode, 'scene.json'), null), fin: () => fs.rmSync(dir, { recursive: true, force: true }) };
}
const CFG = { cars: [{ car: 'a', skin: 'a1' }, { car: 'b', skin: 'b1' }], track: 'spa', layout: '', hour: 18.5, weather: 'clear', fige: true };

test('lancement : le mode est installe, designe dans race.ini, avec toutes les voitures', () => {
  const w = monde();
  w.M.launch(CFG);
  const r = w.ini();
  assert.strictEqual(r.RACE.__CM_CUSTOM_MODE, 'ac-paddock-photo');
  assert.strictEqual(String(r.RACE.CARS), '2');
  assert.strictEqual(r.CAR_1.MODEL, 'b');
  assert.strictEqual(Number(r.LIGHTING.TIME_MULT), 0);
  assert.ok(fs.existsSync(path.join(w.mode, 'mode.lua')) && fs.existsSync(path.join(w.mode, 'manifest.ini')));
  assert.deepStrictEqual(w.scene().cars, CFG.cars);
  assert.strictEqual(w.M.status().status, 'waiting');
  // l'appli en jeu doit savoir qu'elle a a prendre la piste : dans le menu du jeu, CSP n'appelle pas le mode
  assert.match(fs.readFileSync(path.join(w.acRoot, 'apps', 'lua', 'Gaby_Strategie_IA', 'f1e_partie.ini'), 'utf8'), /^MODE=photo\r?$/m);
  w.M.launch(Object.assign({}, CFG, { fige: false }));
  assert.notStrictEqual(Number(w.ini().LIGHTING.TIME_MULT), 0);
  w.fin();
});

test('refus clairs : rien a montrer, circuit absent, trop de voitures, livree inconnue, CSP absent', () => {
  const w = monde(), l = x => () => w.M.launch(Object.assign({}, CFG, x));
  assert.throws(l({ cars: [] }), /au moins une voiture/);
  assert.throws(l({ track: 'x' }), /circuit/);
  assert.throws(l({ cars: Array(4).fill(CFG.cars[0]) }), /3 stands/);
  assert.throws(l({ cars: [{ car: 'a', skin: 'zz' }] }), /introuvable/);
  w.fin();
  const s = monde(false);
  assert.throws(() => s.M.launch(CFG), /Custom Shaders Patch/);
  s.fin();
});

test('les places ecrites par le jeu reviennent, meme si la liste a change', () => {
  const w = monde();
  w.M.launch(CFG);
  const sortie = w.scene().sortie;
  U.writeJson(sortie, { track: 'spa', layout: '', cars: [{ car: 'a', skin: 'a1', p: [1, 2, 3], d: [0, 0, 1] }, { car: 'b', skin: 'b1', p: [4, 5, 6], d: [1, 0, 0] }] });
  w.M.launch(Object.assign({}, CFG, { cars: [{ car: 'b', skin: 'b1' }, { car: 'a', skin: 'a2' }, { car: 'a', skin: 'a1' }] }));
  // a1 garde sa place : une autre livree du meme modele ne la lui prend pas
  assert.deepStrictEqual(w.scene().places.map(x => x && x.p), [[4, 5, 6], false, [1, 2, 3]]);
  const v = w.M.save({ name: 'Coucher', cfg: CFG }), id = v.scenes[0].id;
  assert.strictEqual(v.last.scene, id);
  U.writeJson(sortie, { track: 'spa', layout: '', cars: [] });
  w.M.launch(Object.assign({}, CFG, { scene: id }));
  assert.deepStrictEqual(w.scene().places[0].p, [1, 2, 3], 'la scene enregistree a ses propres places');
  assert.ok(w.scene().sortie.includes(id));
  assert.strictEqual(w.M.remove(id).scenes.length, 0);
  assert.throws(() => w.M.remove('../x'), /introuvable/);
  w.fin();
});

test('dans le jeu : marcher, voler, placer, photographier, conduire', t => {
  const cp = require('child_process'), py = process.platform === 'win32' ? 'python' : 'python3';
  if (cp.spawnSync(py, ['-c', 'import lupa.luajit21']).status !== 0) return t.skip('python + lupa absents (pip install lupa)');
  const r = cp.spawnSync(py, [path.join(__dirname, 'lua', 'photo_test.py')], { encoding: 'utf8', env: Object.assign({}, process.env, { PYTHONIOENCODING: 'utf-8' }) });
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
});
