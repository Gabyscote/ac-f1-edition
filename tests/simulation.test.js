'use strict';
// Rien ne triche en course : pneus changes au stand seulement, voiture coincee = abandon, VSC equitable, seance recommencee propre
const test = require('node:test');
const assert = require('node:assert');
const cp = require('child_process'), path = require('path');
const py = process.platform === 'win32' ? 'python' : 'python3';
const env = Object.assign({}, process.env, { PYTHONIOENCODING: 'utf-8' });
const lupa = () => cp.spawnSync(py, ['-c', 'import lupa.luajit21']).status === 0;

test('la vraie appli, en partie du launcher', t => {
  if (!lupa()) return t.skip('python + lupa absents (pip install lupa)');
  const r = cp.spawnSync(py, [path.join(__dirname, 'lua', 'simulation_test.py')], { encoding: 'utf8', env });
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
});

test('penalites : sorties, contacts, arrivee', t => {
  if (!lupa()) return t.skip('python + lupa absents (pip install lupa)');
  const r = cp.spawnSync(py, [path.join(__dirname, 'lua', 'penalites_test.py')], { encoding: 'utf8', env });
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
});

test('direction de course : jaunes, VSC, abandons', t => {
  if (!lupa()) return t.skip('python + lupa absents (pip install lupa)');
  const r = cp.spawnSync(py, ['-c', 'import lupa.luajit21 as l; l.LuaRuntime().execute(open("tests/lua/direction_test.lua", encoding="utf8").read())'], { encoding: 'utf8', env, cwd: path.join(__dirname, '..') });
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
});
