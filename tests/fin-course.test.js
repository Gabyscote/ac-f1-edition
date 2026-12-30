'use strict';
// Fin de course : les etapes montrees dans l'ordre (podium, classement, a retenir, suite), et les places gagnees au championnat
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path'), vm = require('vm');
const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'app', 'ui', 'js', 'composants', 'fin-course.js'), 'utf8') + '\nthis.F = { finEtapes, finEcarts };', ctx);
const { finEtapes, finEcarts } = ctx.F;
const plain = x => JSON.parse(JSON.stringify(x));

test('etapes : seulement ce qui existe, dans l\'ordre', () => {
  const k = o => plain(finEtapes(o)).map(e => e[0]);
  assert.deepStrictEqual(k({ podium: [1], after: [1], moments: true, virages: true, next: {} }), ['podium', 'classement', 'moments', 'virages', 'suite']);
  assert.deepStrictEqual(k({ podium: [1] }), ['podium'], 'course perso : le podium seul');
  assert.deepStrictEqual(k({ podium: [1], itw: {}, une: {}, after: [1], next: {} }), ['podium', 'interview', 'journal', 'classement', 'suite']);
  assert.deepStrictEqual(k({ podium: [1], after: [1], over: true }), ['podium', 'classement', 'saison']);
});
test('classement : points gagnes et places bougees', () => {
  const b = [{ id: 'a', points: 25 }, { id: 'player', points: 18 }, { id: 'c', points: 15 }], a = [{ id: 'player', points: 43 }, { id: 'a', points: 25 }, { id: 'c', points: 25 }, { id: 'd', points: 1 }];
  assert.deepStrictEqual(plain(finEcarts(b, a)).map(x => [x.id, x.gain, x.move]), [['player', 25, 1], ['a', 0, -1], ['c', 10, 0], ['d', 1, null]]);
  assert.deepStrictEqual(plain(finEcarts([], a)).map(x => x.move), [null, null, null, null], 'premiere course : pas de fleche');
});
