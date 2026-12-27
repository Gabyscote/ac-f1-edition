'use strict';
// Retour en arriere : reglage du launcher transmis au jeu, puis la vraie appli avec un faux Assetto Corsa
const test = require('node:test');
const assert = require('node:assert');
const cp = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
process.env.F1E_NO_LAUNCH = '1';
const Apps = require('../app/lib/apps');

test('reglage transmis a l\'appli du jeu', () => {
  const ac = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-ret-')), dir = path.join(ac, 'apps', 'lua', 'Gaby_Strategie_IA');
  fs.mkdirSync(dir, { recursive: true });
  const lu = retours => { Apps.writeAiConfig(ac, { track: 'spa', car: 'x', retours }); return fs.readFileSync(path.join(dir, 'f1e_ia.ini'), 'utf8').match(/^RETOURS=(.*)\r$/m)[1]; };
  for (const n of [0, 1, 3, 5, -1]) assert.strictEqual(lu(n), String(n));
  for (const n of [undefined, null, 'x', 4, 99]) assert.strictEqual(lu(n), '0');
});

test('les trois facons de lancer une course transmettent le reglage', () => {
  for (const f of ['serveur/lancement.js', 'v2/course-perso.js', 'v2/endurance-mode.js']) assert.match(fs.readFileSync(path.join(__dirname, '../app/lib', f), 'utf8'), /writeAiConfig\(CFG\.acRoot, \{[^\n]*retours: /, f);
});

test('en course : pause, retour, crash, moteur, chrono, penalites', t => {
  const py = process.platform === 'win32' ? 'python' : 'python3';
  if (cp.spawnSync(py, ['-c', 'import lupa.luajit21']).status !== 0) return t.skip('python + lupa absents (pip install lupa)');
  const r = cp.spawnSync(py, [path.join(__dirname, 'lua', 'retour_test.py')], { encoding: 'utf8', env: Object.assign({}, process.env, { PYTHONIOENCODING: 'utf-8' }) });
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
});
