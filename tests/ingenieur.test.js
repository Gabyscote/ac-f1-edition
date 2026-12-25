'use strict';
// Ingenieur de course : le vrai code Lua dans LuaJIT (python + lupa ; saute si absents), et la preparation des voix
const test = require('node:test');
const assert = require('node:assert');
const cp = require('child_process'), fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const APP = path.join(__dirname, '..', 'app');

test('endurance_test.py : depart lance et changement de pilote', t => {
  const cp = require('child_process'), path = require('path'), py = process.platform === 'win32' ? 'python' : 'python3';
  if (cp.spawnSync(py, ['-c', 'import lupa.luajit21']).status !== 0) return t.skip('python + lupa absents (pip install lupa)');
  const r = cp.spawnSync(py, [path.join(__dirname, 'lua', 'endurance_test.py')], { encoding: 'utf8', env: Object.assign({}, process.env, { PYTHONIOENCODING: 'utf-8' }) });
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
});

test('ingenieur : courses simulees', t => {
  const py = process.platform === 'win32' ? 'python' : 'python3';
  if (cp.spawnSync(py, ['-c', 'import lupa.luajit21']).status !== 0) return t.skip('python + lupa absents (pip install lupa)');
  const r = cp.spawnSync(py, [path.join(__dirname, 'lua', 'ingenieur_test.py')], { encoding: 'utf8', env: Object.assign({}, process.env, { PYTHONIOENCODING: 'utf-8' }) });
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
});

test('voix preparees : rend ce qui est pret, compte ce qui manque', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-voix-'));
  const ENG = require(path.join(APP, 'lib/engineer'))(() => root, root);
  const dir = path.join(root, 'apps', 'lua', 'Gaby_Strategie_IA', 'data', 'mots', 'fr-FR-RemyMultilingualNeural');
  fs.mkdirSync(dir, { recursive: true });
  const wav = Buffer.alloc(44 + 44100); wav.writeUInt32LE(44100, 28);
  fs.writeFileSync(path.join(dir, crypto.createHash('sha1').update('L\'Épingle').digest('hex').slice(0, 16) + '.wav'), wav);
  const r = ENG.words(['L\'Épingle', 'L\'Épingle', 'virage', '', null, 'x'.repeat(500)]);
  assert.deepStrictEqual(r.ready.map(x => [x.text, x.dur]), [['L\'Épingle', 1]]);
  if (process.platform !== 'win32') assert.strictEqual(r.left, 1);
  assert.deepStrictEqual(ENG.words('pas une liste'), { ready: [], left: 0 });
});

test('f1e_ia.ini : classes, ravitaillement et points pour l\'ingenieur', () => {
  const Apps = require(path.join(APP, 'lib/apps'));
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-ini-'));
  const dir = path.join(root, 'apps', 'lua', 'Gaby_Strategie_IA');
  fs.mkdirSync(dir, { recursive: true });
  Apps.writeAiConfig(root, { track: 'spa', car: 'x', refuel: true, pts: 8, classes: ['GT3', 'HYPERCAR', 'HYPERCAR', 'GT3'] });
  const ini = fs.readFileSync(path.join(dir, 'f1e_ia.ini'), 'utf8');
  assert.match(ini, /^REFUEL=1\r?$/m); assert.match(ini, /^PTS=8\r?$/m); assert.match(ini, /^CLS=ABBA\r?$/m);
  Apps.writeAiConfig(root, { track: 'spa', car: 'x' });
  assert.match(fs.readFileSync(path.join(dir, 'f1e_ia.ini'), 'utf8'), /^CLS=\r?$/m);
});

test('voix par defaut : Henri enregistre d\'office devient Remy, un choix expres est garde', () => {
  const Store = require(path.join(APP, 'lib/store'));
  const v = st => Store.migrate(st).engineerVoiceName;
  assert.strictEqual(v({ engineerVoiceName: 'fr-FR-HenriNeural' }), 'fr-FR-RemyMultilingualNeural');
  assert.strictEqual(v({ engineerVoiceName: 'fr-FR-HenriNeural', voixChoisie: true }), 'fr-FR-HenriNeural');
  assert.strictEqual(v({ engineerVoiceName: 'fr-FR-DeniseNeural' }), 'fr-FR-DeniseNeural');
});
