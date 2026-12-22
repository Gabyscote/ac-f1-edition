'use strict';
// Taille du replay : assez grande pour toute la course, puis les reglages du joueur reviennent.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const R = require('../app/lib/replays');
const { poserTout, remettre } = require('../app/lib/volant');

const INI = '[REPLAY]\r\nMAX_SIZE_MB=26\r\n\r\n[QUALITY]\r\nLEVEL=3\r\n\r\n[AUTOSAVE]\r\nENABLED=1\r\nRACE=2\r\n';
const course = (voitures, laps, longueur) => ({ voitures, longueur, sessions: [{ type: 'Q', minutes: 15 }, { type: 'R', laps }] });
const obj = ch => Object.fromEntries(ch.map(c => [c.key, +c.partie]));

test('taille calculee d\'apres le plateau et la duree', () => {
  const court = obj(R.changements(INI, course(20, 5, 5000), 1000)), moyen = obj(R.changements(INI, course(20, 20, 5000), 1000));
  assert.ok(court.MAX_SIZE_MB > 200 && court.MAX_SIZE_MB < 350, court.MAX_SIZE_MB);
  assert.ok(moyen.MAX_SIZE_MB > court.MAX_SIZE_MB && moyen.LEVEL === undefined);
  // course d'une heure a 24 voitures : ne tient pas en 1000 Mo, la qualite baisse d'un cran
  const long = obj(R.changements(INI, { voitures: 24, sessions: [{ type: 'R', minutes: 60 }] }, 1000));
  assert.strictEqual(long.LEVEL, 2); assert.ok(long.MAX_SIZE_MB <= 1000);
  assert.deepStrictEqual(R.changements(INI, { voitures: 1, sessions: [{ type: 'P', minutes: 30 }] }, 1000), []);
});
test('jamais moins que le reglage du joueur, et l\'enregistrement automatique est actif', () => {
  assert.deepStrictEqual(R.changements(INI.replace('=26', '=900'), course(20, 5, 5000), 500), []);
  const ch = obj(R.changements(INI.replace('ENABLED=1', 'ENABLED=0').replace('RACE=2', 'RACE=0'), course(2, 3, 5000), 1000));
  assert.deepStrictEqual([ch.ENABLED, ch.RACE], [1, 1]);
});
test('fichier rendu octet pour octet', () => {
  for (const ini of [INI, '[REPLAY]\r\nMAX_SIZE_MB=26\r\n']) { const ch = R.changements(ini, course(24, 60, 5000), 1000), txt = poserTout(ini, ch); assert.notStrictEqual(txt, ini); if (ini === INI) assert.strictEqual(remettre(txt, ch), ini); else assert.match(remettre(txt, ch), /MAX_SIZE_MB=26\r\n/); }
});
test('au lancement : replay.ini change, puis revient', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-replays-')), f = path.join(root, 'cfg/replay.ini');
  fs.mkdirSync(path.join(root, 'cfg')); fs.writeFileSync(f, INI);
  R.init({ data: path.join(root, 'data'), docsAc: () => root });
  R.debut(course(20, 10, 5000));
  assert.match(fs.readFileSync(f, 'utf8'), /MAX_SIZE_MB=(4|5)\d\d\r/);
  R.annuler();
  assert.strictEqual(fs.readFileSync(f, 'utf8'), INI);
});
