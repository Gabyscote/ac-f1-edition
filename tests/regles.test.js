'use strict';
// Tests de base : reglement, outils, lecture des resultats d'AC (node --test)
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const APP = path.join(__dirname, '..', 'app');
const RU = require(path.join(APP, 'lib/donnees/rules'));
const SER = require(path.join(APP, 'lib/donnees/series'));
const U = require(path.join(APP, 'lib/util'));
const Game = require(path.join(APP, 'lib/game'));

test('points F1 selon l\'epoque', () => {
  assert.deepStrictEqual(RU.racePoints(2008).slice(0, 3), [10, 8, 6]);
  assert.deepStrictEqual(RU.racePoints(2010).slice(0, 3), [25, 18, 15]);
  assert.deepStrictEqual(RU.sprintPoints(2021), [3, 2, 1]);
  assert.strictEqual(RU.sprintPoints(2023)[0], 8);
});

test('points d\'une course : abandons, meilleur tour, double finale', () => {
  const cls = [{ id: 'a' }, { id: 'b' }, { id: 'c', dnf: true }, { id: 'd' }];
  const p = RU.scoreRace(cls, 2020, { fastestLapId: 'd' });
  assert.strictEqual(p.a, 25); assert.strictEqual(p.b, 18); assert.strictEqual(p.c, undefined); assert.strictEqual(p.d, 13);
  assert.strictEqual(RU.scoreRace(cls, 2014, { double: true }).a, 50);
  assert.strictEqual(RU.scoreRace(cls, 2025, { fastestLapId: 'a' }).a, 25); // plus de point du meilleur tour en 2025
});

test('DRS et VSC selon l\'annee', () => {
  assert.strictEqual(RU.drsLap(2010), null);
  assert.strictEqual(RU.drsLap(2015), 3);
  assert.strictEqual(RU.drsLap(2024), 2);
  assert.strictEqual(RU.vscExists(2014), false);
  assert.strictEqual(RU.vscExists(2015), true);
});

test('departage au classement : victoires', () => {
  const rows = [{ id: 'x', points: 30, positions: [0, 2] }, { id: 'y', points: 30, positions: [1, 0] }];
  assert.strictEqual(RU.sortStandings(rows)[0].id, 'y');
});

test('calendrier des autres championnats', () => {
  const cal = SER.calendar('F2', 2025);
  assert.ok(cal.length > 5);
  assert.match(cal[0].date, /^2025-\d\d-\d\d$/);
});

test('INI et JSON abimes d\'AC', () => {
  const ini = U.parseIni('[A]\nX=1 ; commentaire\n[B]\nY="a;b"\n');
  assert.strictEqual(ini.A.X, '1'); assert.strictEqual(ini.B.Y, '"a;b"');
  const j = U.parseLooseJson('{"name":"Voiture",\n"year":2020,}');
  assert.strictEqual(j.name, 'Voiture');
  assert.strictEqual(U.slug('Écurie Spéciale #1'), 'ecurie_speciale_1');
});

test('lecture d\'un resultat de course', () => {
  const lap = (car, time, cuts) => ({ car, time, cuts: cuts || 0 });
  const out = { players: [{}, {}, {}], sessions: [
    { type: 2, laps: [lap(0, 90000), lap(1, 89000), lap(2, 91000)] },
    { type: 3, lapsCount: 2, raceResult: [1, 0, 2], lapstotal: [2, 2, 1], laps: [lap(1, 95000), lap(0, 96000), lap(2, 97000), lap(1, 94000), lap(0, 94500)] },
  ] };
  const r = Game.parseResults(out, 3, {});
  assert.deepStrictEqual(r.quali.order, [1, 0, 2]);
  assert.ok(r.race, 'course lue');
  assert.strictEqual(r.race.completed, true);
  assert.strictEqual(r.race.rows[0].car, 1);
  assert.strictEqual(r.race.rows[2].car, 2);
});

test('fiche des regles : aucune valeur manquante, quelle que soit la categorie', () => {
  const CR = require(path.join(APP, 'lib/categories/rules'));
  for (const c of ['f1', 'f2', 'f3', 'f4', 'indy', 'sf', 'fe', 'classic', 'endurance', 'gt']) {
    for (const [k, v] of CR.info(c)) assert.ok(v && !/undefined|NaN|null/.test(String(v)), c + ' · ' + k + ' : ' + v);
  }
});
