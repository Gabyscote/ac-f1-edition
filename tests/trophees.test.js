'use strict';
// Trophees du pilote et saisons terminees (affiche)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const L = p => require(path.join(__dirname, '..', 'app', 'lib', p));
const TRO = L('trophees');
const RI = L('raceini');

const r = (pos, o) => Object.assign({ pos, of: 20, dnf: false, pole: false, chrono: true, start: 5, name: 'Course', season: 'F1 2025', key: 'spa' }, o);
const game = (races, o) => Object.assign({ cat: 'f1', name: 'P', races, seasons: [] }, o);
const won = (...games) => TRO.evaluate(games).filter(t => t.done).map(t => t.id);
const item = (id, ...games) => TRO.evaluate(games).find(t => t.id === id);

test('sans course, aucun trophee ; les identifiants sont uniques', () => {
  assert.deepStrictEqual(won(), []);
  assert.strictEqual(new Set(TRO.LIST.map(t => t.id)).size, TRO.LIST.length);
  assert.ok(TRO.LIST.every(t => TRO.TIERS[t.tier]));
});

test('une course simulee, une victoire seul en piste ou une course perso trop vide ne donnent rien', () => {
  assert.deepStrictEqual(won(game([r(1, { sim: true, wet: true, pole: true })])), []);
  assert.ok(!won(game([r(1, { of: 1 })])).includes('victoire'));
  assert.deepStrictEqual(won(game([r(1, { of: 5 })], { cat: 'perso' })), []);
  assert.ok(won(game([r(1, { of: 6 })], { cat: 'perso' })).includes('victoire'));
});

test('exploits : pluie, pole au chrono, remontee, abandon', () => {
  assert.ok(won(game([r(1, { wet: true })])).includes('pluie'));
  assert.ok(!won(game([r(2, { wet: true })])).includes('pluie'));
  assert.ok(won(game([r(1, { pole: true, start: 1 })])).includes('parfait'));
  assert.ok(!won(game([r(1, { pole: true, chrono: false })])).includes('pole'), 'grille tiree au sort : pas une pole');
  assert.strictEqual(item('remontee', game([r(8, { start: 15 })])).n, 7);
  assert.ok(won(game([r(1, { start: 12 })])).includes('fond'));
  assert.deepStrictEqual(won(game([r(1, { dnf: true })])), []);
});

test('series : elles ne passent pas d\'une partie a l\'autre', () => {
  assert.ok(!won(game([r(1), r(1)]), game([r(1)])).includes('serie3'));
  assert.ok(won(game([r(1), r(1), r(1)])).includes('serie3'));
  assert.ok(!won(game([r(1), r(1), r(3), r(1)])).includes('serie3'));
});

test('saisons : titre au volant, sans abandon, deux categories', () => {
  const s = (cat, races, champion) => ({ cat, label: cat + ' 2025', champion, races });
  const g = (...seasons) => game([], { seasons });
  assert.ok(won(g(s('f1', [r(1), r(2), r(3)], true))).includes('titre'));
  assert.ok(!won(g(s('f1', [r(1), r(1, { sim: true }), r(1, { sim: true })], true))).includes('titre'), 'titre surtout simule');
  assert.ok(won(g(s('f1', [r(9), r(8), r(7)], false))).includes('sansabandon'));
  assert.ok(!won(g(s('f1', [r(9), r(8, { dnf: true }), r(7)], false))).includes('sansabandon'));
  assert.ok(won(g(s('f1', [r(1)], true), s('gt', [r(1)], true))).includes('double'));
  assert.ok(!won(g(s('f1', [r(1)], true), s('f1', [r(1)], true))).includes('double'));
});

test('un trophee gagne reste gagne, et n\'est annonce qu\'une fois', () => {
  const a = TRO.sync([game([r(1)])], null, 1000);
  assert.ok(a.first && a.fresh.includes('victoire'));
  assert.strictEqual(a.won.victoire.at, null, 'gagne avant les trophees : date inconnue');
  const b = TRO.sync([game([r(1), r(1, { wet: true })])], a.won, 2000);
  assert.deepStrictEqual(b.fresh, ['pluie']); assert.strictEqual(b.won.pluie.at, 2000);
  const c = TRO.sync([], b.won, 3000);
  assert.deepStrictEqual(c.fresh, []);
  assert.ok(c.items.find(t => t.id === 'pluie').done, 'partie supprimee : le trophee reste');
});

test('pluie : meteo de depart ou averse prevue en course', () => {
  assert.strictEqual(RI.isWet('rain'), true); assert.strictEqual(RI.isWet('clear'), false); assert.strictEqual(RI.isWet('auto'), false);
  assert.strictEqual(RI.isWet('clear', [{ at: 0, wet: 0 }, { at: 0.4, wet: 1 }]), true);
});

test('saisons terminees : monoplace et endurance, une seule fois chacune, avec la photo de la voiture', () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'saisons-'));
  try {
    const gp = { results: { gp: { order: [{ id: 'player' }, { id: 'x' }], quali: ['player', 'x'], qualiBest: { player: 80000 }, car: { car: 'f1', skin: 'moi' }, weather: 'auto' } }, weather: 'rain', gp: 'Belgique', circuit: 'spa', flag: 'be', status: 'done' };
    const hist = { label: 'F1 2025', champion: true, pos: 1, of: 2, points: 25, wins: 1, podiums: 1, poles: 1, team: 'Équipe' };
    const save = { id: 'p1', type: 'career', name: 'Ma carrière', seasonOver: true, season: { level: 'F1', label: 'F1 2025', year: 2025, calendar: [gp] }, history: [hist] };
    fs.mkdirSync(path.join(data, 'archives', 'p1'), { recursive: true });
    fs.writeFileSync(path.join(data, 'archives', 'p1', '0.json'), JSON.stringify({ label: 'F1 2025', level: 'F1', year: 2025, calendar: [gp], summary: hist, at: 5 }));
    const row = (id, pos) => ({ id, cls: 'GT3', posClass: pos, points: 25 - pos, isPlayer: id === 'player', best: '2:00.000' });
    fs.mkdirSync(path.join(data, 'endurance'));
    fs.writeFileSync(path.join(data, 'endurance', 'e1.json'), JSON.stringify({ id: 'e1', type: 'championship', category: 'gt', year: 2026, name: 'GT', roster: [{ id: 'player', isPlayer: true, cls: 'GT3', car: 'gt', skin: 's', team: 'T' }, { id: 'a', cls: 'GT3' }],
      calendar: [{ event: 'spa', name: 'Spa', hours: 24, status: 'done', results: { at: 9, race: [row('player', 1), row('a', 2)] } }] }));
    const mem = {};
    const store = { listSaves: () => [{ id: 'p1' }], load: () => save, profile: () => ({ name: 'Moi', number: 7 }), settings: () => ({}), get: (k, d) => mem[k] || d, set: (k, v) => { mem[k] = v; } };
    const api = L('v2/api')({ S: { content: null, packs: [] }, store, cfg: () => ({}), data, port: 0, version: '0', weatherName: () => null, contentChanged: () => {} });
    const l = api.seasons().list;
    assert.deepStrictEqual(l.map(x => x.id), ['endu:e1:2026', 'mono:p1:0']);
    assert.strictEqual(l[1].photos[0], '/img/car/f1/moi/preview.jpg'); assert.ok(l.every(x => x.champion && x.races.length === 1));
    assert.deepStrictEqual(api.seasons('p1').list.map(x => x.id), ['mono:p1:0']);
    const t = api.trophees();
    for (const id of ['victoire', 'pluie', 'pole', 'titre', 'double', 'spa24']) assert.ok(t.items.find(x => x.id === id).done, id);
    assert.ok(mem['trophees.json'].victoire); assert.deepStrictEqual(api.trophees().fresh, []);
  } finally { fs.rmSync(data, { recursive: true, force: true }); }
});

test('resultat de monoplace : pluie et voiture du joueur gardees avec la course', () => {
  const Modes = L('modes');
  const ids = ['player', 'a', 'b'];
  const save = { id: 's', type: 'championship', settings: {}, season: { level: 'F1', year: 2025, label: 'F1 2025', cfg: { player: { team: 't0', seat: 0 }, seats: {}, teams: {} }, calendar: [{ event: 'spa', circuit: 'spa', gp: 'Belgique', status: 'pending', results: {} }] } };
  const ev = { id: 'e', step: 'gp', roundIdx: 0, weather: 'auto', weatherKey: 'clear', weatherChange: [{ at: 0, wet: 0 }, { at: 0.5, wet: 2 }], sessions: [{ type: 'R', laps: 10 }],
    entries: ids.map((id, i) => ({ id, name: id, teamId: 't' + i, teamName: 'T' + i, isPlayer: !i, model: 'voiture', skin: 'livree' + i, level: 90 })) };
  const row = (car, best) => ({ car, laps: 10, gap: '', best, dnf: false });
  Modes.applyParsed(save, ev, { quali: { anyTime: true, order: [0, 1, 2], best: [1, 2, 3] }, race: { completed: true, started: true, raceLaps: 10, leaderLaps: 10, fastest: 0, rows: [row(0, 100), row(1, 101), row(2, 102)] } }, 'normal');
  const g = save.season.calendar[0].results.gp;
  assert.strictEqual(g.wet, true); assert.deepStrictEqual(g.car, { car: 'voiture', skin: 'livree0' }); assert.strictEqual(g.simulated, false);
});
