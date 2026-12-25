'use strict';
// IndyCar : manches sur ovale, avec la version ovale de la meme voiture et la meme livree
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const lib = f => require(path.join(__dirname, '..', 'app', 'lib', f));
const Modes = lib('modes'), OV = lib('ovales');
const lay = (layout, length, pitboxes) => ({ layout, name: layout, length, pitboxes, ai: true });
const content = { tracks: { jr_daytona_2026: { id: 'jr_daytona_2026', layouts: { oval: lay('oval', 4023, 50), road_course: lay('road_course', 5729, 61) } }, vrc_mexico: { id: 'vrc_mexico', layouts: { ov_layout: lay('ov_layout', 2606, 40) } },
  vrc_southstar: { id: 'vrc_southstar', layouts: { day: lay('day', 2350, 32) } } },
cars: { vrc_formula_na_2021_road: { id: 'vrc_formula_na_2021_road', skins: { a: {}, b: {}, c: {} } }, vrc_formula_na_2021_oval: { id: 'vrc_formula_na_2021_oval', skins: { a: {}, z: {} } }, rss_formula_americas_2020: { id: 'rss_formula_americas_2020', skins: {} }, rss_formula_americas_2020_oval: { id: 'rss_formula_americas_2020_oval', skins: { a: {} } } } };

test('les ovales n\'arrivent dans la saison que si on les demande', () => {
  const ev = o => Modes.buildCalendar({ content }, 2021, 'INDY', null, o).rounds.filter(r => r.track).map(r => r.event);
  assert.deepStrictEqual(ev({}), ['daytona']);
  assert.deepStrictEqual(ev({ ovals: true }), ['southstar', 'mexico_oval', 'daytona', 'daytona_oval']);
  const r = Modes.buildCalendar({ content }, 2021, 'INDY', null, { ovals: true }).rounds.find(x => x.event === 'daytona_oval');
  assert.deepStrictEqual([r.track, r.layout], ['jr_daytona_2026', 'oval']);
});
test('sur un ovale, chaque voiture prend sa version ovale, avec sa livree quand elle existe', () => {
  assert.ok(OV.isOval('jr_daytona_2026', 'oval') && OV.isOval('vrc_southstar', 'day') && OV.isOval('vrc_mexico', 'ov_layout') && !OV.isOval('jr_daytona_2026', 'road_course') && !OV.isOval('spa', ''));
  const e = [{ model: 'vrc_formula_na_2021_road', skin: 'a' }, { model: 'vrc_formula_na_2021_road', skin: 'b' }, { model: 'autre', skin: 'x' }];
  OV.swap(content, e, 'jr_daytona_2026', 'oval');
  assert.deepStrictEqual(e.map(x => x.model + '/' + x.skin), ['vrc_formula_na_2021_oval/a', 'vrc_formula_na_2021_oval/z', 'autre/x']);
  assert.strictEqual(OV.sibling(content, 'rss_formula_americas_2020'), 'rss_formula_americas_2020_oval');
  const road = [{ model: 'vrc_formula_na_2021_road', skin: 'b' }]; OV.swap(content, road, 'jr_daytona_2026', 'road_course'); assert.strictEqual(road[0].model, 'vrc_formula_na_2021_road');
});
