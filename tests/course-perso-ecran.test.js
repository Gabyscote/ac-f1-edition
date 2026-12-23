'use strict';
// Course perso, ecran : une fois la voiture choisie on avance au circuit, meme si un circuit est deja retenu de la derniere course
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const lire = f => fs.readFileSync(path.join(__dirname, '..', 'app', 'ui', 'js', 'ecrans', f), 'utf8');
function ecran(cfg) {
  const vue = { last: Object.assign({ car: 'pr91', skin: 's88', track: 'hungaroring', layout: '', grid: { mode: 'same', opponents: 1, list: [] } }, cfg), defaults: {}, presets: [], pending: null };
  const cat = { groups: [], cars: [{ id: 'pr91', group: 'f1', skin: 's88' }, { id: 'autre', group: 'f1', skin: 'a' }], tracks: [{ track: 'hungaroring', layout: '', pitboxes: 20 }] };
  const c = vm.createContext({ window: { addEventListener() {} }, FX: { play() {}, setScene() {} }, crumbs() {}, catTheme() {}, go() {},
    API: { get: async p => p === '/v2/perso/catalog' ? cat : p === '/v2/perso' ? vue : { car: p.split('id=')[1], liveries: [{ skin: 'x' }, { skin: 'y' }] } } });
  vm.runInContext(lire('course-perso.js'), c);
  vm.runInContext('cpDraw = () => {};', c);
  return { run: s => vm.runInContext(s, c) };
}

test('choisir une livree mene au circuit, sans revenir a la liste des voitures', async () => {
  for (const track of ['hungaroring', null]) {
    const e = ecran({ track });
    await e.run('renderPerso()');
    await e.run('cpOpenCar("autre")');
    e.run('cpPickLivery("y")');
    assert.deepStrictEqual([e.run('CP.cfg.car'), e.run('CP.cfg.skin'), e.run('CP.step')], ['autre', 'y', 1], 'circuit : ' + track);
  }
});

test('« Rouler avec cette voiture » (showroom) mene aussi au circuit', async () => {
  const e = ecran();
  e.run('persoWith({ car: "autre", skin: "y" })');
  await e.run('renderPerso()');
  assert.deepStrictEqual([e.run('CP.cfg.car'), e.run('CP.cfg.skin'), e.run('CP.step')], ['autre', 'y', 1]);
});
