'use strict';
// Course perso : classement des voitures en categories et composition du plateau
const test = require('node:test');
const assert = require('node:assert');
const os = require('os');
const fs = require('fs');
const path = require('path');
process.env.F1E_NO_LAUNCH = '1';
const CPmod = require('../app/lib/v2/course-perso');

const car = (id, name, extra) => Object.assign({ id, name, brand: '', year: 2024, cls: 'race', tags: [], skins: {} }, extra || {});
const skins = (...ids) => Object.fromEntries(ids.map(s => [s, { id: s, driver: '', team: '', number: '' }]));

test('categories des voitures', () => {
  assert.strictEqual(CPmod.groupOf(car('ks_mclaren_720s_gt3', 'McLaren 720S GT3', { tags: ['gt3'] })), 'GT3');
  assert.strictEqual(CPmod.groupOf(car('x_oreca', 'Oreca 07 LMP2')), 'LMP2');
  assert.strictEqual(CPmod.groupOf(car('abarth', 'Abarth 500', { cls: 'street' })), 'road');
  assert.strictEqual(CPmod.groupOf(car('tatuus', 'Tatuus FA01', { tags: ['singleseater'] })), 'mono');
  assert.strictEqual(CPmod.groupOf(car('rss_formula_rss_2_v6_2024', 'Formula RSS 2', { tags: ['singleseater'] }), { rss_formula_rss_2_v6_2024: 'f2' }), 'f2');
});

test('plateau : meme voiture, livrees differentes, a la carte', () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-cp-'));
  const S = { content: { cars: {
    gt_a: car('gt_a', 'GT A', { tags: ['gt3'], skins: skins('s1', 's2', 's3') }),
    gt_b: car('gt_b', 'GT B', { tags: ['gt3'], skins: skins('b1') }),
  }, tracks: {} }, packs: [] };
  const CP = CPmod({ S, data, cfg: () => ({}), profile: () => ({ name: 'Gaby Test', nat: 'FRA' }), settings: () => ({}), weatherName: () => n => n });
  const same = CP.buildEntries({ car: 'gt_a', skin: 's1', grid: { mode: 'same', opponents: 4 } });
  assert.strictEqual(same.length, 5);
  assert.ok(same[0].isPlayer && same[0].skin === 's1');
  assert.ok(same.slice(1).every(e => e.model === 'gt_a'));
  assert.ok(same.slice(1, 3).every(e => e.skin !== 's1'), 'les premieres IA ne reprennent pas la livree du joueur');
  const mix = CP.buildEntries({ car: 'gt_a', skin: 's1', grid: { mode: 'mix', list: [{ car: 'gt_b', n: 2 }, { car: 'gt_a', n: 1 }] } });
  assert.strictEqual(mix.filter(e => e.model === 'gt_b').length, 2);
  assert.strictEqual(mix.length, 4);
  assert.strictEqual(CP.buildEntries({ car: 'gt_a', grid: { mode: 'solo', opponents: 9 } }).length, 1);
  const grp = CP.buildEntries({ car: 'gt_a', skin: 's1', grid: { mode: 'group', opponents: 3 } });
  assert.ok(grp.some(e => e.model === 'gt_b'), 'meme categorie : les autres GT3 aussi');
  const cat = CP.catalog();
  assert.deepStrictEqual(cat.groups.map(g => g.id), ['GT3']);
  assert.throws(() => CP.launch({ car: 'gt_a', track: 'absent' }), /circuit/);
  fs.rmSync(data, { recursive: true, force: true });
});
