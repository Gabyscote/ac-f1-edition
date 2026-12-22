'use strict';
// Carriere Endurance / GT vivante (confiance, defis, rival, messages) et records
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const L = p => require(path.join(__dirname, '..', 'app', 'lib', p));
const LIFE = L('categories/endu-life');
const EC = L('categories/endu-career');
const REC = L('records');

const NAMES = ['player', 'a', 'b', 'c'];
function career(rounds, rep) {
  const roster = NAMES.map((id, i) => ({ id, isPlayer: !i, cls: 'GT3', name: i ? 'Pilote ' + id : 'Moi', team: 'Team ' + id, car: 'gt', carName: 'GT' }));
  const s = { id: 'endu_t', type: 'career', category: 'gt', year: 2026, roster, cfg: { quali: true }, pro: { rep: rep || 10, history: [], feed: [] },
    calendar: Array.from({ length: rounds }, (_, i) => ({ event: 'spa', name: 'Manche ' + (i + 1), status: 'pending', results: {} })) };
  LIFE.start(s);
  return s;
}
function race(s, ri, order, o) {
  o = o || {};
  const pts = [25, 18, 15, 12];
  s.calendar[ri].results = { race: order.map((id, i) => ({ id, name: id, team: 'Team ' + id, cls: 'GT3', posClass: i + 1, dnf: (o.dnf || []).includes(id), points: (o.dnf || []).includes(id) ? 0 : pts[i], isPlayer: id === 'player', best: o.best })), pole: o.pole || null, start: o.start || null };
  s.calendar[ri].status = 'done';
  LIFE.afterRound(s, ri);
}

test('confiance : elle monte avec les resultats, baisse avec les abandons et reste entre 0 et 100', () => {
  const s = career(12, 50); // objectif : top 3
  assert.strictEqual(EC.target(s), 3);
  race(s, 0, ['player', 'a', 'b', 'c']);
  assert.ok(s.pro.trust >= 70);
  for (let i = 1; i < 11; i++) race(s, i, ['a', 'b', 'c', 'player'], { dnf: ['player'] });
  assert.ok(s.pro.trust < 30 && s.pro.trust >= 0, String(s.pro.trust));
  assert.strictEqual(s.pro.feed.filter(f => f.title === 'Ton écurie s\'inquiète').length, 1, 'un seul avertissement par saison');
});

test('defi : juge a la bonne manche, reputation gagnee une fois, un nouveau defi ensuite', () => {
  const s = career(3);
  assert.strictEqual(s.pro.challenge.roundIdx, 0);
  s.pro.challenge = { roundIdx: 0, kind: 'beat', id: 'a', text: 'Finir devant a', rep: 2 };
  race(s, 0, ['b', 'player', 'a', 'c']);
  assert.strictEqual(s.pro.rep, 12);
  assert.strictEqual(s.pro.challenge.roundIdx, 1);
  s.pro.challenge = { roundIdx: 1, kind: 'pole', text: 'Pole', rep: 3 };
  race(s, 1, ['player', 'a', 'b', 'c']); // pas de qualifications connues : ni gagne ni perdu
  assert.strictEqual(s.pro.rep, 12);
  assert.ok(!s.pro.feed.some(f => /^Défi/.test(f.title) && f.gp === 'Manche 2'));
  s.pro.challenge = { roundIdx: 2, kind: 'top', n: 1, text: 'Gagner', rep: 3 };
  race(s, 2, ['a', 'player', 'b', 'c']);
  assert.strictEqual(s.pro.rep, 12, 'un defi rate ne retire rien');
  assert.strictEqual(s.pro.challenge, null, 'saison finie : plus de defi');
});

test('rival : adversaire direct au championnat et duels', () => {
  const s = career(3);
  race(s, 0, ['a', 'player', 'b', 'c']);
  let r = LIFE.rival(s);
  assert.strictEqual(r.id, 'a'); assert.strictEqual(r.gap, -7); assert.deepStrictEqual(r.duel, { me: 0, him: 1 });
  race(s, 1, ['player', 'b', 'a', 'c']);
  r = LIFE.rival(s);
  assert.strictEqual(r.id, 'a'); assert.strictEqual(r.gap, 3); assert.deepStrictEqual(r.duel, { me: 1, him: 1 });
});

test('messages : premiere victoire annoncee une seule fois, meme apres une nouvelle saison', () => {
  const s = career(2);
  const n = () => s.pro.feed.filter(f => f.title === 'Première victoire').length;
  race(s, 0, ['player', 'a', 'b', 'c']); assert.strictEqual(n(), 1);
  race(s, 1, ['player', 'a', 'b', 'c']); assert.strictEqual(n(), 1);
  LIFE.archive(s); s.pro.history.push({}); s.year++; s.calendar = career(1).calendar; LIFE.start(s, true);
  race(s, 0, ['player', 'a', 'b', 'c']); assert.strictEqual(n(), 1);
  assert.strictEqual(LIFE.allRaces(s).length, 3, 'les courses des saisons passees restent dans les statistiques');
  assert.ok(LIFE.view(s).feed.every(f => f.year === s.year), 'seulement les messages de la saison');
});

test('ecurie qui ne prolonge pas : son offre disparait, il en reste toujours une autre', () => {
  const s = career(1);
  Object.assign(s.roster[0], { skin: 's0', team: 'Team 0', car: 'g' });
  const det = n => ({ GT3: [{ car: 'g', name: 'G', skins: Array.from({ length: n }, (_, i) => ({ skin: 's' + i, team: 'Team ' + i })) }] });
  const t = EC.offers(det(5), s, { dropped: true })[0].teams;
  assert.ok(t.length && !t.some(x => x.team === 'Team 0'));
  assert.ok(EC.offers(det(1), s, { dropped: true })[0].teams.length, 'une seule ecurie installee : on peut continuer');
});

test('records : series, remontee, circuits, meilleur tour, et reunion de plusieurs parties', () => {
  const r = (pos, o) => Object.assign({ pos, dnf: false, key: 'spa', name: 'Spa', season: '2026' }, o);
  const a = REC.compute([r(1, { start: 6, best: '2:18.500' }), r(1, { best: '2:17.250' }), r(2, { dnf: true }), r(1)]);
  assert.strictEqual(a.records.winRun, 2); assert.strictEqual(a.records.comeback.gain, 5);
  assert.strictEqual(a.totals.podiums, 3, 'un abandon n\'est pas un podium'); assert.strictEqual(a.circuits[0].lap.time, '2:17.250');
  const m = REC.merge([Object.assign({ name: 'A', cat: 'gt' }, a), Object.assign({ name: 'B', cat: 'f1' }, REC.compute([r(1), r(3)]))]);
  assert.strictEqual(m.records.winRun.n, 2, 'une serie ne continue pas d\'une partie a l\'autre');
  assert.strictEqual(m.totals.races, 6); assert.strictEqual(m.circuits.length, 1); assert.strictEqual(m.circuits[0].wins, 4);
  assert.strictEqual(REC.parseLap('1:02.5'), 62500); assert.strictEqual(REC.parseLap(''), null);
});

test('statistiques : une saison terminee et archivee n\'est comptee qu\'une fois', () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'stats-'));
  try {
    const gp = { results: { gp: { order: [{ id: 'player' }, { id: 'x' }], quali: ['x', 'player'], fastest: 'player' } }, gp: 'Belgique', circuit: 'spa', status: 'done' };
    const save = { id: 'p1', type: 'career', name: 'Ma carrière', seasonOver: true, season: { level: 'F1', label: 'F1 2025', calendar: [gp] }, history: [{ label: 'F1 2025', champion: true }] };
    fs.mkdirSync(path.join(data, 'archives', 'p1'), { recursive: true });
    fs.writeFileSync(path.join(data, 'archives', 'p1', '0.json'), JSON.stringify({ label: 'F1 2025', level: 'F1', calendar: [gp], summary: { champion: true } }));
    const store = { listSaves: () => [{ id: 'p1' }], load: () => save, profile: () => ({}), settings: () => ({}) };
    const api = L('v2/api')({ S: { content: null, packs: [] }, store, cfg: () => ({}), data, port: 0, version: '0', weatherName: () => null, contentChanged: () => {} });
    assert.strictEqual(api.stats().f1.races, 1); assert.strictEqual(api.stats().f1.titles, 1);
    const rec = api.records();
    assert.strictEqual(rec.totals.fastest, 1); assert.strictEqual(rec.records.comeback.gain, 1); assert.strictEqual(rec.titles, 1);
  } finally { fs.rmSync(data, { recursive: true, force: true }); }
});
