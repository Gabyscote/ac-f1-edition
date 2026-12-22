'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Store = require(path.join(__dirname, '..', 'app', 'lib', 'store'));

test('copie de secours et reprise d\'une partie abimee', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-store-'));
  const st = new Store(dir);
  st.save({ id: 'carriere_1', name: 'A' });
  st.save({ id: 'carriere_1', name: 'B' }); // la 1re version part en secours
  assert.strictEqual(st.load('carriere_1').name, 'B');
  fs.writeFileSync(path.join(dir, 'saves', 'carriere_1.json'), '{abime');
  assert.strictEqual(st.load('carriere_1').name, 'A');
  assert.strictEqual(st.listSaves()[0].name, 'A'); // toujours dans la liste, via sa copie de secours
  fs.rmSync(dir, { recursive: true, force: true });
});

test('ouvrir une partie ne la fait pas passer pour la plus recente', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-store-'));
  const st = new Store(dir);
  st.save({ id: 'a', name: 'A', updated: 1000 }, true);
  assert.strictEqual(st.load('a').updated, 1000, 'simple consultation : date gardee');
  st.save(st.load('a'));
  assert.ok(st.load('a').updated > 1000, 'vraie modification : date du jour');
  fs.rmSync(dir, { recursive: true, force: true });
});
