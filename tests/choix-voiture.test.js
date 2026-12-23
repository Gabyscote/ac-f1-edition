'use strict';
// Choix d'une voiture : regroupement par categorie, annee, marque ou serie, et marques cachees derriere les mods
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const SHOW = require('../app/lib/categories/showroom');
const { yearOf } = require('../app/lib/categories/rangement');

const lire = f => fs.readFileSync(path.join(__dirname, '..', 'app', 'ui', 'js', f), 'utf8');
const c = vm.createContext({ window: { addEventListener() {} }, document: {} });
vm.runInContext(lire('socle/listes.js') + '\n' + lire('composants/voitures.js'), c);
const run = (s, o) => { Object.assign(c, o); return JSON.parse(JSON.stringify(vm.runInContext(s, c))); };

const v = (id, fam, brand, years, x) => Object.assign({ id, name: id, fam, series: fam, brand, years, team: '', rank: null, liveries: 1 }, x);
const cars = [];
for (const [y, teams] of [[2024, ['McLaren', 'Ferrari', 'Haas', 'Alpine', 'Williams', 'Mercedes', 'Red Bull']], [2023, ['Red Bull', 'Mercedes', 'Ferrari', 'McLaren', 'Alpine', 'Williams', 'Haas']]]) teams.forEach((t, i) => cars.push(v(t + '_' + y, 'f1', t, [y], { team: t, rank: i })));
cars.push(v('McLaren_2024_Chrome', 'f1', 'McLaren', [2024]), v('hybrid', 'f1', 'Race Sim Studio', [2024]));
for (let i = 0; i < 14; i++) cars.push(v('gt' + i, 'gt', i % 2 ? 'BMW' : 'Audi', [], { series: i < 10 ? 'GT3' : 'gt4' }));
cars.push(v('f2a', 'f2', 'Dallara', [2008]));
const cat = { cars, families: [{ id: 'f1', label: 'Formule 1', cars: 16, groups: [] }, { id: 'f2', label: 'F2', cars: 1, groups: [] }, { id: 'gt', label: 'GT', cars: 14, groups: [{ id: 'GT3', label: 'GT3' }, { id: 'gt4', label: 'GT4' }] }] };

test('chaque categorie s\'ouvre sur le regroupement qui lui va', () => {
  assert.deepStrictEqual(run('carAxes(cat, "f1")', { cat }), ['year', 'brand', 'all']);
  assert.deepStrictEqual(run('carAxes(cat, "gt")'), ['series', 'brand', 'all'], 'annees inconnues : pas de tri par annee');
  assert.deepStrictEqual(run('carAxes(cat, "f2")'), ['all'], 'peu de voitures : directement la liste');
  assert.strictEqual(run('carAxes(cat, "")')[0], 'cat');
});
test('F1 par annee : la plus recente d\'abord, ordre des ecuries, variante a cote de son ecurie', () => {
  const t = run('carTiles(cat, "f1", "year")');
  assert.deepStrictEqual(t.map(x => [x.label, x.list.length]), [['2024', 9], ['2023', 7]]);
  assert.deepStrictEqual(t[0].list.map(x => x.id).slice(0, 3), ['McLaren_2024', 'McLaren_2024_Chrome', 'Ferrari_2024']);
  assert.strictEqual(t[0].list[8].id, 'hybrid');
});
test('F1 par marque, GT par serie, aucune voiture perdue', () => {
  const b = run('carTiles(cat, "f1", "brand")');
  assert.deepStrictEqual(b.find(x => x.id === 'Ferrari').list.map(x => x.id), ['Ferrari_2024', 'Ferrari_2023']);
  assert.deepStrictEqual(run('carTiles(cat, "gt", "series")').map(x => [x.label, x.list.length]), [['GT3', 10], ['GT4', 4]]);
  for (const by of ['cat', 'brand', 'year']) assert.strictEqual(new Set(run('carTiles(cat, "", "' + by + '")').flatMap(x => x.list.map(y => y.id))).size, cars.length, by);
});
test('recherche et filtres du plateau a la carte', () => {
  assert.deepStrictEqual(run('carFind(cat.cars, "2023 ferrari")').map(x => x.id), ['Ferrari_2023']);
  assert.strictEqual(run('mixCars(cat, { mixFam: "f1", mixBrand: "McLaren", mixYear: "2024" })').length, 2);
});

test('marque lue derriere le createur du mod, annee lue dans le nom', () => {
  const car = (id, name, brand, year) => ({ id, name, brand, year, cls: 'race', tags: ['f1'], skins: { a: { id: 'a' } } });
  const list = [car('f1_mclaren_2024_s2', 'Mclaren_2024_S2', 'F1 2024', 2024), car('f1_mclaren_2024_s2_chrome', 'Mclaren_2024_S2_Chrome', 'F1 2024', 2024), car('gp_2022_w13', 'Grand Prix 2022 W13', 'Grand Prix 2022', 2022),
    car('vrc_williams', 'Williams FW31', 'VRC', 2009), car('ks_williams', 'Williams', 'Williams', 2010), car('mercedes', 'Mercedes', 'Mercedes-AMG', 2020), car('vrc_1991_jordan_191', 'Jordan-Ford 191', 'VRC', 1991), car('ford', 'Ford GT', 'Ford', 2020), car('vrc_alpha', 'VRC Formula Alpha 2024', 'VRC', 2024), car('vrc_formula_x', 'Formula 1 2026', 'F1 2026', 2026)];
  const S = { content: { cars: Object.fromEntries(list.map(x => [x.id, x])) }, packs: [{ year: 2024, kind: 'multi', cars: ['f1_mclaren_2024_s2'], teams: [{ name: 'McLaren', rank: 0, drivers: [{ car: 'f1_mclaren_2024_s2', skin: 'a' }] }] }] };
  const b = Object.fromEntries(SHOW.garage(S).cars.map(x => [x.id, x.brand]));
  assert.deepStrictEqual(b, { f1_mclaren_2024_s2: 'McLaren', f1_mclaren_2024_s2_chrome: 'McLaren', gp_2022_w13: 'Mercedes', vrc_williams: 'Williams', ks_williams: 'Williams', mercedes: 'Mercedes', vrc_1991_jordan_191: 'Jordan', ford: 'Ford', vrc_alpha: 'VRC', vrc_formula_x: 'VRC' });
  assert.strictEqual(yearOf({ id: 'x', name: 'Porsche 919 Hybrid 2015' }), 2015);
  assert.strictEqual(yearOf({ id: 'x', name: 'Porsche 919' }), null);
});
