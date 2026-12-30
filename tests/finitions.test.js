'use strict';
// Finitions : carriere Endurance sans marche vide, noms propres, memes chiffres partout
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const lib = f => require(path.join(__dirname, '..', 'app', 'lib', f));
const ENDU = lib('categories/endurance'), EC = lib('categories/endu-career'), PACKS = lib('categories/packs'), SHOW = lib('categories/showroom');

test('la P4/5 et la SCG 003 courent en GT3, la 007 reste une Hypercar', () => {
  const g = (id, name, tags) => ENDU.classOf({ id, name, brand: 'Scuderia Glickenhaus', cls: 'race', tags });
  assert.strictEqual(g('p4-5_2011', 'P4/5 Competizione 2011', ['#GTE-GT3', 'gt2']), 'GT3');
  assert.strictEqual(g('ks_glickenhaus_scg003', 'SCG 003C', ['#GTE-GT3', 'gt3']), 'GT3');
  assert.strictEqual(g('scg_007', 'SCG 007', []), 'HYPERCAR');
  assert.strictEqual(g('glickenhaus_007', 'Glickenhaus 007', []), 'HYPERCAR');
});

const cars = n => Array.from({ length: n }, (_, i) => ({ car: 'c' + i, name: 'C' + i, skins: [{ skin: 's', team: 'T' + i }] }));
test('sans LMP2 installee, la carriere passe de la GT3 a l\'Hypercar', () => {
  const sans = { HYPERCAR: cars(2), LMP2: [], LMP3: [], GT3: cars(2) }, avec = Object.assign({}, sans, { LMP2: cars(1) });
  assert.deepStrictEqual(EC.ladder(sans, 'endurance'), ['GT3', 'HYPERCAR']);
  assert.deepStrictEqual(EC.needs(sans, 'endurance'), { GT3: 0, HYPERCAR: 50 });
  assert.deepStrictEqual(EC.needs(avec, 'endurance'), { GT3: 0, LMP2: 40, HYPERCAR: 60 });
  assert.deepStrictEqual(EC.openClasses(sans, 'endurance', 50), ['GT3', 'HYPERCAR']);
  assert.deepStrictEqual(EC.openClasses(avec, 'endurance', 50), ['GT3', 'LMP2']);
  const s = { id: 'x', year: 2026, pro: { rep: 10 }, roster: [{ isPlayer: true, cls: 'GT3' }], calendar: [] };
  assert.strictEqual(EC.offers(sans, s).find(o => o.cls === 'HYPERCAR').need, 50);
  const texte = EC.objectives(s, 0, s.roster, sans).list.map(x => x.b).join(' ');
  assert.match(texte, /Hypercar dès 50/); assert.doesNotMatch(texte, /LMP2/);
});

test('noms propres : voitures, saisons', () => {
  const N = lib('noms');
  const t = { 'Alfa romeo_2019_S2': 'Alfa Romeo 2019', Redbull_2024_S3: 'Red Bull 2024', 'Mclaren_2024_S2_Chrome': 'McLaren 2024 Chrome', Astonmartin_2025: 'Aston Martin 2025', 'formula rss 4 2024': 'Formula RSS 4 2024',
    'Sauber_2024_S2_Las Vegas': 'Sauber 2024 Las Vegas', 'Redbull_2021_HONDA_Tribute_TurkishGP': 'Red Bull 2021 Honda Tribute Turkish GP', 'McLaren_2021_monaco': 'McLaren 2021 Monaco', 'Ferrari 499P': 'Ferrari 499P', 'Porsche 911 GT3 R': 'Porsche 911 GT3 R' };
  for (const [a, b] of Object.entries(t)) assert.strictEqual(N.voiture(a), b);
  assert.strictEqual(N.saison('F1 2019', 'Formula Hybrid 2019'), 'F1 2019 — Formula Hybrid');
  assert.strictEqual(N.saison('2024', 'Pack CIM 2024'), '2024 — Pack CIM');
  assert.strictEqual(N.saison('2010', 'Formula RSS 2010 V8'), '2010 — Formula RSS 2010 V8');
  assert.strictEqual(N.titre('F1 2019 — Formula Hybrid 2019'), 'F1 2019 — Formula Hybrid', 'parties deja enregistrees');
  assert.strictEqual(N.resume('F1 2019 — Formula Hybrid 2019 · manche 3/10'), 'F1 2019 — Formula Hybrid · manche 3/10');
  assert.strictEqual(N.titre('Championnat maison'), 'Championnat maison');
});

test('deux versions de la meme voiture gardent des noms differents', () => {
  const cars = { a: { id: 'a', name: 'Alfa romeo_2023' }, b: { id: 'b', name: 'Alfa romeo_2023_S2' } };
  lib('noms').contenu({ cars });
  assert.deepStrictEqual(Object.values(cars).map(c => c.name), ['Alfa Romeo 2023', 'Alfa Romeo 2023 (S2)']);
  lib('noms').contenu({ cars });
  assert.strictEqual(cars.b.name, 'Alfa Romeo 2023 (S2)', 'rejouable sans effet');
});

test('Catégories et Showroom annoncent le même nombre de voitures', () => {
  const car = (id, name, tags) => ({ id, name, brand: 'X', cls: 'race', tags, skins: { a: { id: 'a' } } });
  const list = [car('r963', 'Porsche 963', ['lmdh']), car('gt_a', 'Audi R8 GT3', ['gt3']), car('gt_b', 'Ford GT4', ['gt4'])];
  const S = { packs: [], juniors: [], playerSkins: [], content: { cars: Object.fromEntries(list.map(c => [c.id, c])), tracks: {} } };
  const fam = Object.fromEntries(SHOW.garage(S).families.map(f => [f.id, f.cars])), cat = Object.fromEntries(PACKS.overview(S, {}, null).cats.map(c => [c.id, c.cars]));
  assert.strictEqual(fam.endu, 1); assert.strictEqual(cat.endurance, fam.endu);
  assert.strictEqual(fam.gt, 2); assert.strictEqual(cat.gt, fam.gt);
  assert.deepStrictEqual(PACKS.carsOf(S, 'gt'), ['gt_a'], 'ce que « Retirer » deplace ne change pas');
});

test('listes deroulantes : le volet ouvert a son fond sombre, pas le blanc du navigateur', () => {
  const css = require('fs').readFileSync(require('path').join(__dirname, '../app/ui/css/base.css'), 'utf8');
  assert.match(css, /^select \{[^}]*color-scheme: dark/m);
  assert.match(css, /^option, optgroup \{[^}]*background-color: #[0-9a-f]{6}; color: #[0-9a-f]{6}/m);
});
