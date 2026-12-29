'use strict';
// Crevaisons et roues arrachees : reglage du launcher transmis au jeu, puis la vraie appli avec un faux Assetto Corsa
const test = require('node:test');
const assert = require('node:assert');
const cp = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
process.env.F1E_NO_LAUNCH = '1';
const Apps = require('../app/lib/apps');

test('reglage transmis a l\'appli du jeu', () => {
  const ac = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-deg-')), dir = path.join(ac, 'apps', 'lua', 'Gaby_Strategie_IA');
  fs.mkdirSync(dir, { recursive: true });
  const lu = degats => { Apps.writeAiConfig(ac, { track: 'spa', car: 'x', degats }); return fs.readFileSync(path.join(dir, 'f1e_ia.ini'), 'utf8').match(/^DEGATS=(.*)\r$/m)[1]; };
  for (const n of [0, 1, 2, 3]) assert.strictEqual(lu(n), String(n));
  for (const n of [undefined, null, 'x', 4, -1]) assert.strictEqual(lu(n), '0');
  for (const f of ['serveur/lancement.js', 'v2/course-perso.js', 'v2/endurance-mode.js']) assert.match(fs.readFileSync(path.join(__dirname, '../app/lib', f), 'utf8'), /writeAiConfig\(CFG\.acRoot, \{[^\n]*degats: /, f);
});

test('en course : crevaison, roue arrachee, IA, replay, retour en arriere', t => {
  const py = process.platform === 'win32' ? 'python' : 'python3';
  if (cp.spawnSync(py, ['-c', 'import lupa.luajit21']).status !== 0) return t.skip('python + lupa absents (pip install lupa)');
  const r = cp.spawnSync(py, [path.join(__dirname, 'lua', 'degats_test.py')], { encoding: 'utf8', env: Object.assign({}, process.env, { PYTHONIOENCODING: 'utf-8' }) });
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
});
