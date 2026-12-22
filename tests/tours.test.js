'use strict';
// « Où je perds du temps » : des tours simules passent par le vrai code Lua, puis le launcher retrouve les virages perdus et leur cause.
const test = require('node:test');
const assert = require('node:assert');
const cp = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const TOURS = require('../app/lib/tours');
const C = require('./aide/circuit');

const T = C.build();
const lua = v => Array.isArray(v) ? '{' + v.map(lua).join(',') + '}' : v && typeof v === 'object' ? '{' + Object.entries(v).map(([k, x]) => '["' + k + '"]=' + lua(x)).join(',') + '}' : typeof v === 'string' ? JSON.stringify(v) : String(v);
// deux fautes : freinage 35 m trop tot au premier gros virage, reacceleration tardive plus loin
const FAUTES = [{ at: 0.328, early: 35 }, { at: 0.612, late: 45 }];
function jouer(root, time, o) {
  const line = o.line || 0;
  const lap = (f, x) => { const d = C.drive(T, f, (x || {}).grip); // temps depuis la ligne de chrono
    const cut = [0]; for (let i = 0; i < T.len; i++) { const k = (i + line) % T.len; cut.push(cut[i] + d.at[k + 1] - d.at[k]); } return Object.assign(d, { at: cut }, x); };
  const W = { len: T.len, line, time, type: o.type || 1, cfg: o.cfg || { TMATE: 1, CLS: '' }, xy: T.xy.flat(), laps: o.laps.map(l => lap(...l)), cars: o.cars };
  const f = path.join(root, 'scenario_' + time + '.lua');
  fs.writeFileSync(f, 'return ' + lua(W));
  const r = cp.spawnSync('luajit', [path.join(__dirname, 'lua/trace_test.lua'), f, path.join(root, 'apps/lua')], { encoding: 'utf8', cwd: path.join(__dirname, '..') });
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
}
function jeu() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-tours-'));
  fs.mkdirSync(path.join(root, 'apps/lua/Gaby_Strategie_IA/data/tours'), { recursive: true });
  return { root, api: TOURS(() => root, path.join(root, 'launcher')) };
}
const sansLua = cp.spawnSync('luajit', ['-v']).status !== 0;

test('du jeu au launcher : virages perdus, cause et reference', { skip: sansLua && 'luajit absent' }, () => {
  const { root, api } = jeu();
  // tours : 0 lancement, 1 bon, 2 et 3 avec les fautes, 4 stand, 5 piste coupee ; coequipier propre, troisieme pilote plus lent
  const laps = [[[]], [[], { grip: 0.985 }], [FAUTES], [FAUTES], [[], { pit: true }], [[], { cut: true }], [[], { grip: 0.96 }]];
  for (const line of [0, 25, 5]) {
    jouer(root, 1000 + line, { line: line === 25 ? T.len - 25 : line, laps, cars: [{ name: 'Gaby "88"', laps: [1, 3, 4, 3, 5, 6, 3] }, { name: 'Charles Leclerc', laps: [1, 1, 1] }, { name: 'Lent Pilote', laps: [7, 7, 7] }] });
    const s = api.list()[0];
    assert.deepStrictEqual([s.type, s.laps, s.clean], ['practice', 6, 4]);
    const a = api.get(s.id, {});
    assert.deepStrictEqual([a.ref.id, a.ref.short, a.lap.kind], ['mate', 'Leclerc', 'best']);
    assert.ok(Math.abs(a.total - a.delta[a.n]) < 40, 'ecart total ' + a.total + ' et trace ' + a.delta[a.n]);
    assert.ok(Math.abs(a.corners.reduce((x, c) => x + c.loss, 0) - a.total) < 40, 'la somme des virages fait l\'ecart');
    assert.strictEqual(a.top.length, 2);
    const [x, y] = a.top.map(id => a.corners.find(c => c.id === id)).sort((p, q) => p.id - q.id);
    assert.match(x.tip, /freines \d+ m plus tôt que Leclerc/); assert.ok(Math.abs(x.brake - 35) <= 12, 'freinage ' + x.brake);
    assert.match(y.tip, /plein gaz \d+ m plus tard/); assert.ok(Math.abs(y.gas - 45) <= 15, 'gaz ' + y.gas);
    assert.strictEqual(x.often, x.of);
    assert.match(a.speech, /^Il te manque .+ sur Leclerc\. Deux virages à travailler\./);
    assert.deepStrictEqual(a.laps.filter(l => !l.ok).map(l => l.why), ['stand', 'piste coupée']);
  }
});

test('contre soi-meme : tour habituel, record garde d\'une seance a l\'autre', { skip: sansLua && 'luajit absent' }, () => {
  const { root, api } = jeu();
  const solo = [{ name: 'Gaby', laps: [1, 1, 2, 2, 2] }];
  jouer(root, 2000, { laps: [[[]], [FAUTES]], cars: solo, type: 9 });
  const a = api.get(api.list()[0].id, {});
  assert.deepStrictEqual([a.session.type, a.ref.id, a.lap.kind, a.top.length], ['hotlap', 'record', 'avg', 2]);
  assert.ok(a.ideal <= a.ref.ms + 40);
  // seance suivante, moins bonne : la reference reste le record d'avant
  jouer(root, 3000, { laps: [[FAUTES]], cars: [{ name: 'Gaby', laps: [1, 1, 1] }], type: 9 });
  const b = api.get(api.list()[0].id, {});
  assert.deepStrictEqual([b.session.when, b.ref.id, b.ref.when, b.lap.kind], [3000, 'record', 2000, 'best']);
  // comparer un tour a lui-meme
  assert.match(api.get('2000_0', { lap: 'best', ref: 'record' }).speech, /meilleur tour/);
  // un seul tour : rien a comparer
  const seul = jeu(); jouer(seul.root, 4000, { laps: [[[]]], cars: [{ name: 'Gaby', laps: [1, 1] }] });
  assert.match(seul.api.get('4000_0', {}).speech, /au moins deux tours/);
});

test('fichier abime ou en cours d\'ecriture : ignore', () => {
  const { root, api } = jeu();
  fs.writeFileSync(path.join(root, 'apps/lua/Gaby_Strategie_IA/data/tours/5000_0.json'), '{"v":1,"n":200,"laps":[');
  assert.deepStrictEqual(api.list(), []); assert.strictEqual(api.get('5000_0', {}), null); assert.strictEqual(api.get('../../x', {}), null);
});

test('noms des virages et temps dits a la radio', () => {
  assert.deepStrictEqual(TOURS.parseTurn('Turn 10 - Epingle'), { turn: 10, name: 'Epingle' });
  assert.deepStrictEqual(TOURS.parseTurn('T4'), { turn: 4, name: null });
  assert.deepStrictEqual(TOURS.parseTurn('La Source'), { turn: null, name: 'La Source' });
  assert.strictEqual(TOURS.parseTurn('Sector 2'), null);
  assert.deepStrictEqual([12, 60, 210, 980, 1000, 2340].map(TOURS.spoken), ['un centième', 'six centièmes', 'deux dixièmes', 'une seconde', 'une seconde', 'deux secondes et trois dixièmes']);
});

test('reglages envoyes a l\'appli : coequipier et contre-la-montre', () => {
  const Apps = require('../app/lib/apps');
  const { root } = jeu(), read = o => { Apps.writeAiConfig(root, o); return fs.readFileSync(path.join(root, 'apps/lua/Gaby_Strategie_IA/f1e_ia.ini'), 'utf8'); };
  assert.match(read({ teammate: 3 }), /^TMATE=3\r?$/m); assert.match(read({ teammate: -1 }), /^TMATE=-1\r?$/m);
  assert.match(read({}), /^TRACE_ONLY=0\r?$/m); assert.match(read({ traceOnly: true }), /^TRACE_ONLY=1\r?$/m);
});
