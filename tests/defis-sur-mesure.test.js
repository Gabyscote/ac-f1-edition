'use strict';
// Defis a medailles et championnat sur mesure : tous deux passent par le lancement de Course perso
const test = require('node:test');
const assert = require('node:assert');
const os = require('os'), fs = require('fs'), path = require('path');
process.env.F1E_NO_LAUNCH = '1';
const CPmod = require('../app/lib/v2/course-perso');
const DEFIS = require('../app/lib/v2/defis');
const MESURE = require('../app/lib/v2/sur-mesure');

const skins = n => Object.fromEntries(Array.from({ length: n }, (_, i) => ['s' + i, { id: 's' + i, driver: '', team: '', number: String(i) }]));
const car = (id, name, tags, n) => ({ id, name, brand: '', year: 2024, cls: 'race', tags, skins: skins(n) });
const piste = (id, boxes, ai) => ({ id, layouts: { '': { layout: '', name: id, length: 5800, ai: ai !== false, pitboxes: boxes } } });
function monde() {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-def-'));
  const S = { content: { scannedAt: 1, cars: { f1_a: car('f1_a', 'F1 A', ['singleseater'], 4), f1_b: car('f1_b', 'F1 B', ['singleseater'], 20), gt_a: car('gt_a', 'GT A', ['gt3'], 20) },
    tracks: { ks_monza: piste('ks_monza', 24), spa: piste('spa', 30), monaco: piste('monaco', 10), vide: piste('vide', 30, false) } }, packs: [{ cars: ['f1_a', 'f1_b'], teams: [] }] };
  const o = { S, data, cfg: () => ({}), profile: () => ({ name: 'Gaby Test', nat: 'FRA' }), settings: () => ({ difficulty: 90 }), weatherName: () => n => n };
  const CP = CPmod(o);
  const vus = [];
  CP.launch = (b, x) => { vus.push([b, x]); return { b, x }; };
  return { S, data, CP, vus, D: DEFIS(Object.assign({ CP }, o)), M: MESURE(Object.assign({ CP }, o)) };
}
const rows = (pos, of, x) => Array.from({ length: of }, (_, i) => ({ pos: i + 1, name: i + 1 === pos ? 'Gaby Test' : 'IA ' + i, isPlayer: i + 1 === pos, dnf: false, best: '1:20.' + (100 + i) })).map(r => (r.isPlayer ? Object.assign(r, x) : r));

test('defis : la voiture et le circuit viennent de ce qui est installe, sinon le defi est ferme avec sa raison', () => {
  const { D } = monde(), v = D.view();
  const f1 = v.defis.find(d => d.id === 'remontee'), fe = v.defis.find(d => d.cat === 'fe');
  assert.ok(f1.ok && ['f1_a', 'f1_b'].includes(f1.car) && f1.trackName);
  assert.strictEqual(f1.car, 'f1_b', 'la voiture qui a le plus de livrees');
  assert.strictEqual(fe.ok, false);
  assert.match(fe.why, /Formula E/);
  assert.ok(v.defis.length >= 10);
  assert.strictEqual(new Set(v.defis.map(d => d.id)).size, v.defis.length);
});

test('defis : lancement avec la place de depart, les tours et les regles du defi', () => {
  const { D, vus } = monde();
  D.launch({ id: 'remontee' });
  const [cfg, x] = vus[0];
  assert.deepStrictEqual([cfg.sessions.start, cfg.sessions.laps, cfg.sessions.quali, cfg.sessions.raceMode], [15, 5, 0, 'laps']);
  assert.strictEqual(cfg.grid.difficulty, 90, 'le niveau des adversaires reste celui des reglages');
  assert.strictEqual(x.defi, 'remontee');
  assert.strictEqual(cfg.grid.mode, 'same', 'en monoplace, tout le monde a la meme voiture : pas de F1 de 2004 contre une de 2025');
  assert.throws(() => D.launch({ id: 'rien' }));
});

test('defis : medaille selon la place, la meilleure est gardee, abandon ou course coupee = rien', () => {
  const { D } = monde(), fin = (id, pos, x, laps) => D.fin({ defi: id, laps: 5 }, { kind: 'race', rows: rows(pos, 20, Object.assign({ laps: laps == null ? 5 : laps }, x)) });
  const m = () => D.view().defis.find(d => d.id === 'remontee');
  fin('remontee', 11); assert.strictEqual(m().medaille, null); assert.strictEqual(m().essais, 1);
  fin('remontee', 9); assert.strictEqual(m().medaille, 'bronze');
  fin('remontee', 2); assert.strictEqual(m().medaille, 'or');
  fin('remontee', 5); assert.strictEqual(m().medaille, 'or');
  assert.strictEqual(m().meilleur, 2);
  const autre = D.view().defis.find(d => d.ok && d.id !== 'remontee' && d.kind === 'race').id;
  fin(autre, 1, { dnf: true }); fin(autre, 1, {}, 2);
  assert.strictEqual(D.view().defis.find(d => d.id === autre).medaille, null);
  assert.deepStrictEqual(D.view().total, { or: 1, argent: 0, bronze: 0, nombre: D.view().defis.length });
});

const cfgM = x => Object.assign({ name: 'Mon championnat', car: 'gt_a', skin: 's1', grid: { mode: 'mix', list: [{ car: 'f1_b', n: 4 }, { car: 'gt_a', n: 3 }], difficulty: 90, spread: 4 },
  rounds: [{ track: 'ks_monza', layout: '' }, { track: 'spa', layout: '' }], sessions: { quali: 0, raceMode: 'laps', laps: 5, start: 'last' }, bareme: 'f1', bonusTour: true }, x);

test('sur mesure : creation, memes adversaires a chaque manche', () => {
  const { M, vus } = monde(), c = M.create(cfgM());
  assert.strictEqual(c.entries.length, 8);
  assert.ok(c.entries[0].isPlayer);
  M.launch({ id: c.id }); M.launch({ id: c.id });
  assert.deepStrictEqual(vus[0][1].entries.map(e => e.name), vus[1][1].entries.map(e => e.name));
  assert.strictEqual(vus[0][0].track, 'ks_monza');
  assert.throws(() => M.create(cfgM({ rounds: [] })), /circuit/);
  assert.throws(() => M.create(cfgM({ rounds: [{ track: 'vide', layout: '' }] })), /IA/);
  assert.throws(() => M.create(cfgM({ car: 'absente' })), /voiture/i);
});

test('sur mesure : points du bareme choisi, bonus du meilleur tour, abandon sans point, champion a la fin', () => {
  const { M } = monde(), c = M.create(cfgM({ bareme: [10, 6, 4] }));
  const noms = c.entries.map(e => e.name);
  const course = ordre => ({ kind: 'race', rows: ordre.map((i, k) => ({ pos: k + 1, name: noms[i], isPlayer: i === 0, dnf: i === 7, laps: 5, best: i === 0 ? '1:19.000' : '1:20.000' })) });
  M.fin({ champ: c.id, manche: 0 }, course([0, 1, 7, 2, 3, 4, 5, 6]));
  let v = M.get(c.id);
  assert.deepStrictEqual(v.classement.slice(0, 2).map(r => [r.name, r.pts]), [[noms[0], 11], [noms[1], 6]]);
  assert.strictEqual(v.classement.find(r => r.name === noms[7]).pts, 0);
  assert.strictEqual(v.suivante, 1);
  M.fin({ champ: c.id, manche: 0 }, course([1, 0, 2, 3, 4, 5, 6, 7]));
  assert.strictEqual(M.get(c.id).classement[0].pts, 11, 'une manche deja courue ne compte pas deux fois');
  M.fin({ champ: c.id, manche: 1 }, course([1, 0, 2, 3, 4, 5, 6, 7]));
  v = M.get(c.id);
  assert.strictEqual(v.suivante, null);
  assert.strictEqual(v.classement[0].name, noms[0]); // 11 + 7 contre 6 + 10
  assert.strictEqual(M.list()[0].fini, true);
  assert.throws(() => M.launch({ id: c.id }), /termin/);
});

test('sur mesure : manche simulee, puis suppression', () => {
  const { M } = monde(), c = M.create(cfgM());
  M.simulate({ id: c.id });
  const v = M.get(c.id);
  assert.strictEqual(v.suivante, 1);
  assert.strictEqual(v.resultats[0].simulee, true);
  assert.strictEqual(v.classement.reduce((a, r) => a + r.pts, 0), 25 + 18 + 15 + 12 + 10 + 8 + 6 + 4);
  M.remove({ id: c.id });
  assert.strictEqual(M.list().length, 0);
});

test('course perso : une course de defi ou de championnat garde sa marque et ses adversaires, et previent a la fin', () => {
  const w = monde(), fins = [];
  const CP = CPmod({ S: w.S, data: w.data, cfg: () => ({ acRoot: w.data, docsAc: w.data }), profile: () => ({ name: 'Gaby Test' }), settings: () => ({}), weatherName: () => n => n, fin: (ev, res) => fins.push([ev, res]) });
  const c = w.M.create(cfgM());
  const ev = CP.launch({ car: 'gt_a', skin: 's1', track: 'spa', layout: '' }, { champ: c.id, manche: 1, title: 'Mon championnat', entries: c.entries });
  assert.deepStrictEqual([ev.champ, ev.manche, ev.title, ev.entries[3].name], [c.id, 1, 'Mon championnat', c.entries[3].name]);
  const q = CP.launch({ car: 'gt_a', track: 'spa', layout: '', sessions: { quali: 10, raceMode: 'none' } }, { defi: 'polepluie', title: 'D' });
  assert.deepStrictEqual(q.sessions.map(s => s.type), ['Q'], 'defi de qualifications : pas de course derriere');
  assert.strictEqual(CP.view().last, null, 'ne remplace pas la derniere course perso');
  CP.finish(true);
  assert.strictEqual(fins.length, 0, 'pas de resultat : rien n\'est compte');
});

test('plateau : un pilote ecrit de deux facons (Alex et Alexander Albon) ne court pas deux fois', () => {
  const { S, CP } = monde();
  S.content.cars.f1_b.skins.s1.driver = 'Alex Albon'; S.content.cars.f1_b.skins.s2.driver = 'Alexander Albon';
  const L = CP.buildEntries({ car: 'f1_b', skin: 's0', grid: { mode: 'same', opponents: 19 } });
  assert.strictEqual(L.filter(e => /Albon/.test(e.name)).length, 1);
});
