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

test('un seul circuit par lieu, avec ses versions', () => {
  const TR = require('../app/lib/tracks');
  const tracks = {};
  const add = (id, layout, name, length) => { (tracks[id] = tracks[id] || { id, layouts: {} }).layouts[layout] = { layout, name, length, ai: true, pitboxes: 24 }; };
  add('fn_albertpark', '', 'Albert Park Circuit', 5280); add('fn_albertpark', 'layout_f1_2026', 'Melbourne F1 2026 (FNR)', 5280);
  add('melbourne', 'melbourne22', 'Melbourne 22', 5278);
  add('acu_yasmarina', 'gp', 'Yas Marina Grand Prix Circuit', 5554); add('acu_yasmarina', 'north', 'Yas Marina North Circuit', 3120);
  add('abu_dhabi_2021_chq', 'layout_f1_2025', 'Yas Marina - F1 2025', 5281); add('chq_abu_dhabi_2024', 'layout_f1_2025', 'Yas Marina - F1 2025', 5281);
  add('ks_silverstone', 'gp', 'Silverstone GP', 5901); add('ks_silverstone', 'international', 'Silverstone - International', 3619);
  add('ks_brands_hatch', 'gp', 'Brands Hatch - GP', 3908); add('ks_brands_hatch', 'indy', 'Brands Hatch - Indy', 1929); add('brands_hatch_2020', '', 'Brands Hatch 2020', 3908);
  add('ks_nurburgring', 'layout_gp_a', 'Nurburgring - GP', 5148); add('ks_nordschleife', 'nordschleife', 'Nordschleife', 20832);
  add('sx_lemans', '24h_2025', 'Le Mans - 24h 2025', 13626); add('bugatti_GPE2023', '', 'GP Explorer - Circuit Bugatti', 4185);
  const S = TR.sites({ tracks });
  const of = k => Object.values(S).filter(x => x.site === S[k].site).sort((a, b) => a.order - b.order).map(x => x.version);
  assert.strictEqual(S['fn_albertpark|'].siteName, 'Melbourne');
  assert.deepStrictEqual(of('melbourne|melbourne22'), ['F1 2026', '2022', 'Grand Prix']);
  assert.deepStrictEqual(of('acu_yasmarina|gp'), ['F1 2025', 'F1 2025', 'Avec chicanes', 'North']);
  assert.strictEqual(S['chq_abu_dhabi_2024|layout_f1_2025'].mod, 'chq_abu_dhabi_2024', 'le dossier distingue deux mods du meme nom');
  assert.deepStrictEqual(of('ks_silverstone|gp'), ['Grand Prix', 'International']);
  assert.strictEqual(S['ks_brands_hatch|indy'].siteName, 'Brands Hatch', 'pas Indianapolis');
  assert.strictEqual(of('brands_hatch_2020|').length, 3, 'deux mods d\'un circuit inconnu du launcher');
  assert.notStrictEqual(S['ks_nurburgring|layout_gp_a'].site, S['ks_nordschleife|nordschleife'].site);
  assert.notStrictEqual(S['sx_lemans|24h_2025'].site, S['bugatti_GPE2023|'].site);
  // chaque trace reste joignable et reconnaissable
  assert.strictEqual(new Set(Object.values(S).map(x => x.siteName + '|' + x.version + '|' + x.mod)).size, Object.keys(S).length);
});

test('course libre : seul, une seule seance, sans course', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-libre-'));
  const data = path.join(root, 'data'), docsAc = path.join(root, 'docs'), acRoot = path.join(root, 'ac');
  for (const d of [data, path.join(docsAc, 'cfg'), acRoot]) fs.mkdirSync(d, { recursive: true });
  const S = { content: { cars: { gt_a: car('gt_a', 'GT A', { tags: ['gt3'], skins: skins('s1', 's2') }) },
    tracks: { piste: { id: 'piste', layouts: { '': { layout: '', name: 'Piste', pitboxes: 10, ai: false, length: 4000 } } } } }, packs: [] };
  const CP = CPmod({ S, data, cfg: () => ({ acRoot, docsAc }), profile: () => ({ name: 'Gaby Test' }), settings: () => ({}), weatherName: () => n => n });
  const go = b => { const ev = CP.launch(Object.assign({ car: 'gt_a', skin: 's1', track: 'piste', layout: '' }, b)); return { ev, ini: fs.readFileSync(ev.iniFile, 'latin1') }; };
  try {
    // reglages d'une course laisses par erreur : la course libre les ignore ; un trace sans trajectoire d'IA convient
    const libre = go({ free: true, grid: { mode: 'same', opponents: 9 }, sessions: { practice: 0, quali: 10, raceMode: 'laps', laps: 5 } });
    assert.strictEqual(libre.ev.entries.length, 1);
    assert.deepStrictEqual(libre.ev.sessions.map(s => s.type), ['P']);
    assert.strictEqual(libre.ev.sessions[0].minutes, 600);
    assert.match(libre.ini, /CARS=1\b/);
    assert.match(libre.ini, /PENALTIES=0/);
    assert.ok(!/SESSION_1\]/.test(libre.ini));
    assert.strictEqual(CP.view().last, null, 'la derniere course perso reste a part');
    assert.ok(CP.view().lastFree.free);
    assert.strictEqual(go({ free: true, sessions: { practice: 30 } }).ev.sessions[0].minutes, 30);
    // course perso, seul : les qualifications que l'ecran cache ne se lancent plus, et « Sans course » est respecte
    const types = s => go({ grid: { mode: 'solo' }, sessions: Object.assign({ practice: 20, quali: 10, laps: 5 }, s) }).ev.sessions.map(x => x.type);
    assert.deepStrictEqual(types({ raceMode: 'laps' }), ['P', 'R']);
    assert.deepStrictEqual(types({ raceMode: 'none' }), ['P']);
    // qualifications en trois phases : une seule seance du jeu, durees choisies
    S.content.tracks.piste.layouts[''].ai = true;
    const q = s => go({ grid: { mode: 'same', opponents: 7 }, sessions: Object.assign({ practice: 0, raceMode: 'laps', laps: 5 }, s) }).ev.sessions.find(x => x.type === 'Q');
    assert.deepStrictEqual([q({ quali: 'q3' }).minutes, q({ quali: 'q3' }).stages], [45, [18, 15, 12]]);
    const court = q({ quali: 'custom', q1: 5, q2: 4, q3: 3 }); assert.deepStrictEqual([court.minutes, court.stages], [12, [5, 4, 3]]);
    assert.deepStrictEqual([q({ quali: 15 }).minutes, q({ quali: 15 }).stages], [15, undefined]);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
