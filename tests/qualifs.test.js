'use strict';
// Qualifications : une seule seance, Q1 Q2 Q3 officielles, ou durees au choix (une seule seance du jeu, decoupee par l'appli)
const test = require('node:test');
const assert = require('node:assert');
const cp = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const lib = f => require(path.join(__dirname, '..', 'app', 'lib', f));
const M = lib('modes'), Q = lib('qualifs'), RULES = lib('categories/rules'), Apps = lib('apps');

test('qualifs.lua : seance simulee', t => {
  const py = process.platform === 'win32' ? 'python' : 'python3';
  if (cp.spawnSync(py, ['-c', 'import lupa.luajit21']).status !== 0) return t.skip('python + lupa absents (pip install lupa)');
  const r = cp.spawnSync(py, [path.join(__dirname, 'lua', 'qualifs_test.py')], { encoding: 'utf8', env: Object.assign({}, process.env, { PYTHONIOENCODING: 'utf-8' }) });
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
});

const save = (st, o) => ({ settings: Object.assign({ format: 'full', qualiMin: 18, practiceMin: 30 }, st), season: Object.assign({ level: 'F1', year: 2024, calendar: [] }, o) });
const quali = (st, o) => M.sessionsFor(save(st, o), { event: 'spa', results: {} }, 'gp').find(x => x.type === 'Q');

test('trois formats au choix', () => {
  assert.deepStrictEqual(quali({}), { type: 'Q', minutes: 18, name: 'Qualifying' });
  assert.strictEqual(quali({ qualiFormat: 'single', q1Min: 5 }).stages, undefined);
  let q = quali({ qualiFormat: 'q3' }); assert.strictEqual(q.minutes, 45); assert.deepStrictEqual(q.stages, [18, 15, 12]);
  q = quali({ qualiFormat: 'custom', q1Min: 5, q2Min: 4, q3Min: 3 }); assert.strictEqual(q.minutes, 12); assert.deepStrictEqual(q.stages, [5, 4, 3]);
  q = quali({ qualiFormat: 'custom', format: 'short', q1Min: 6, q2Min: 5, q3Min: 4 }); assert.deepStrictEqual(q.stages, [6, 5, 4], 'week-end court : durees choisies gardees');
});
test('hors F1, ou avant 2006, une seule seance', () => {
  assert.strictEqual(quali({ qualiFormat: 'q3' }, { level: 'F2' }).stages, undefined);
  assert.strictEqual(quali({ qualiFormat: 'q3' }, { year: 1998 }).stages, undefined);
});
test('une nouvelle partie de F1 propose la version courte ; une partie deja commencee ne change pas', () => {
  const v = RULES.values('f1', {}); assert.strictEqual(v.qualiFormat, 'custom'); assert.deepStrictEqual([v.q1Min, v.q2Min, v.q3Min], [5, 4, 3]);
  assert.ok(!('qualiFormat' in RULES.values('f2', {})));
  assert.strictEqual(quali({}).stages, undefined);
});
test('l\'appli en jeu recoit les phases', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-q-')), dir = path.join(root, 'apps', 'lua', 'Gaby_Strategie_IA');
  fs.mkdirSync(dir, { recursive: true });
  const ini = o => { Apps.writeAiConfig(root, Object.assign({ track: 'spa', car: 'x' }, o)); return fs.readFileSync(path.join(dir, 'f1e_ia.ini'), 'utf8'); };
  assert.match(ini({ quali: [5, 4, 3] }), /^QSTAGES=5,4,3\r?$/m); assert.match(ini({}), /^QSTAGES=\r?$/m);
});
test('elimine en Q1, en Q2 ou en Q3', () => {
  assert.deepStrictEqual([1, 10, 11, 15, 16, 20].map(p => Q.phase(p, 20)), [3, 3, 2, 2, 1, 1]);
  assert.deepStrictEqual(Q.cuts(22), [16, 10]);
});
