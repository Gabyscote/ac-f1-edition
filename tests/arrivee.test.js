'use strict';
// Fin de course : reglage du launcher transmis au jeu, puis le deroule complet avec un faux Assetto Corsa
const test = require('node:test');
const assert = require('node:assert');
const cp = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
process.env.F1E_NO_LAUNCH = '1';
const Apps = require('../app/lib/apps');

test('reglage transmis a l\'appli du jeu', () => {
  const ac = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-arr-')), dir = path.join(ac, 'apps', 'lua', 'Gaby_Strategie_IA');
  fs.mkdirSync(dir, { recursive: true });
  const lu = o => { Apps.writeAiConfig(ac, Object.assign({ track: 'spa', car: 'x' }, o)); return fs.readFileSync(path.join(dir, 'f1e_ia.ini'), 'utf8'); };
  assert.match(lu({ cutscene: true }), /^CUTSCENE=1\r$/m);
  assert.match(lu({ cutscene: false }), /^CUTSCENE=0\r$/m);
  assert.match(lu({ final: true }), /^FINAL=1\r$/m);
  assert.match(lu({}), /^FINAL=0\r$/m);
});

test('fin de course : rien sans le bouton, cinematique, voiture garee, pages du classement, jamais bloque', t => {
  const py = process.platform === 'win32' ? 'python' : 'python3';
  if (cp.spawnSync(py, ['-c', 'import lupa.luajit21']).status !== 0) return t.skip('python + lupa absents (pip install lupa)');
  const r = cp.spawnSync(py, [path.join(__dirname, 'lua', 'arrivee_test.py')], { encoding: 'utf8', env: Object.assign({}, process.env, { PYTHONIOENCODING: 'utf-8' }) });
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
});

test('panneau du tour de cooldown', t => {
  const py = process.platform === 'win32' ? 'python' : 'python3';
  if (cp.spawnSync(py, ['-c', 'import lupa.luajit21']).status !== 0) return t.skip('python + lupa absents (pip install lupa)');
  const r = cp.spawnSync(py, [path.join(__dirname, 'lua', 'tableau_test.py')], { encoding: 'utf8', env: Object.assign({}, process.env, { PYTHONIOENCODING: 'utf-8' }) });
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
});
