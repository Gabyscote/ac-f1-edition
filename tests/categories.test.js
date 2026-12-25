'use strict';
// Regles par categorie et packs de categories (afficher / masquer, retrait et remise des voitures)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const APP = path.join(__dirname, '..', 'app');
const RULES = require(path.join(APP, 'lib/categories/rules'));
const PACKS = require(path.join(APP, 'lib/categories/packs'));
const CATS = require(path.join(APP, 'lib/categories'));

test('chaque categorie a son prereglage', () => {
  for (const c of CATS.CATEGORIES) {
    assert.ok(RULES.PRESETS[c.id], c.id);
    const v = RULES.values(c.id, {});
    for (const f of RULES.fields(c.id)) assert.ok(f.key in v, c.id + ' ' + f.key);
  }
  assert.strictEqual(RULES.values('f1', {}).tyreRule, true);
  assert.strictEqual(RULES.values('fe', {}).tyreRule, false);
  assert.strictEqual(RULES.values('f4', {}).TYRE_BLANKETS, false);
  assert.strictEqual(RULES.values('gt', {}).quali, true);
});

test('les changements du joueur sont nettoyes et gardes', () => {
  const st = { catRules: { f2: { qualiMin: '999', drsLap: '2', penalties: 'false', inconnu: 1, jumpStart: 7 } } };
  const v = RULES.values('f2', st);
  assert.strictEqual(v.qualiMin, 60);       // borne max
  assert.strictEqual(v.drsLap, 2);          // texte -> nombre de l'option
  assert.strictEqual(v.penalties, false);
  assert.strictEqual(v.jumpStart, 2);       // valeur hors liste ignoree : prereglage
  assert.ok(!('inconnu' in v));
  assert.strictEqual(RULES.sheet('f2', st).custom, true);
  assert.strictEqual(RULES.sheet('f3', st).custom, false);
});

test('appliquer les regles a une partie', () => {
  const out = RULES.applyTo({ difficulty: 90, sprints: true, assists: { DAMAGE: 50 } }, 'f3', {});
  assert.strictEqual(out.difficulty, 90);   // reglages perso gardes
  assert.strictEqual(out.sprints, false);   // pas de sprint F1 hors F1
  assert.strictEqual(out.qualiMin, 30);
  assert.strictEqual(out.tyreRule, false);
  assert.deepStrictEqual(out.assists, { DAMAGE: 50, TYRE_BLANKETS: 1 });
  assert.strictEqual(out.ruleCat, 'f3');
  // l'endurance garde ses regles dans la partie, pas dans les reglages du moteur historique
  assert.deepStrictEqual(RULES.applyTo({ a: 1 }, 'endurance', {}), { a: 1 });
});

function fakeS() {
  const car = (id, name, extra) => Object.assign({ id, name, skins: { s1: { id: 's1', team: 'Team', driver: 'Pilote' } } }, extra || {});
  return { packs: [], juniors: [],
    content: { cars: {
      rss_formula_rss_3_v6: car('rss_formula_rss_3_v6', 'Formula RSS 3 V6'),
      ks_porsche_911_gt3_r_2016: car('ks_porsche_911_gt3_r_2016', 'Porsche 911 GT3 R', { tags: ['gt3'] }),
      oreca_07: car('oreca_07', 'Oreca 07 LMP2', { tags: ['lmp2'] }),
    }, tracks: {} } };
}

test('vue des packs : detectee, demandee, affichee', () => {
  const S = fakeS();
  S.juniors = [{ level: 'F3', variants: [{ car: 'rss_formula_rss_3_v6', drivers: [] }] }];
  let ov = PACKS.overview(S, {}, null);
  const by = id => ov.cats.find(c => c.id === id);
  assert.strictEqual(by('f3').ask, true);
  assert.strictEqual(by('f3').enabled, true);   // pas encore choisi : affichee si elle a du contenu
  assert.strictEqual(by('f4').enabled, false);
  assert.strictEqual(by('gt').cars, 1);
  assert.strictEqual(by('endurance').cars, 1);  // LMP2 (la GT3 compte en GT, comme au Showroom)
  ov = PACKS.overview(S, PACKS.setEnabled({}, { f3: false, gt: true }), null);
  assert.strictEqual(by('f3').enabled, false); assert.strictEqual(by('f3').ask, false);
  assert.ok(!PACKS.enabledIds(S, PACKS.setEnabled({}, { f3: false, gt: true })).includes('f3'));
});

test('retirer puis remettre les voitures d\'une categorie (rien n\'est efface)', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-packs-'));
  try {
    const S = fakeS();
    for (const id of Object.keys(S.content.cars)) { fs.mkdirSync(path.join(tmp, 'content', 'cars', id, 'skins'), { recursive: true }); fs.writeFileSync(path.join(tmp, 'content', 'cars', id, 'data.acd'), 'x'); }
    // GT affichee : sa GT3 reste en place quand on retire l'endurance
    const st0 = PACKS.setEnabled({}, { gt: true, endurance: true });
    const r = PACKS.removeCars(S, st0, 'endurance', tmp);
    assert.deepStrictEqual(r.moved, ['oreca_07']);
    assert.deepStrictEqual(r.kept, ['ks_porsche_911_gt3_r_2016']);
    assert.ok(!fs.existsSync(path.join(tmp, 'content', 'cars', 'oreca_07')));
    assert.ok(fs.existsSync(path.join(tmp, PACKS.RETIRED, 'oreca_07', 'data.acd')));
    assert.strictEqual(r.state.enabled.endurance, false);
    const b = PACKS.restoreCars(r.state, 'endurance', tmp);
    assert.deepStrictEqual(b.back, ['oreca_07']);
    assert.ok(fs.existsSync(path.join(tmp, 'content', 'cars', 'oreca_07', 'data.acd')));
    assert.ok(!b.state.removed.endurance);
    assert.throws(() => PACKS.removeCars(S, {}, 'f1', tmp), /F1/);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('trouver : « F1 2005 », une categorie, une classe', () => {
  const F = require(path.join(APP, 'lib/categories/finder'));
  const cat = require(path.join(APP, 'lib/catalogue')).load();
  const S = fakeS();
  const r = F.find(S, cat, 'F1 2005', {});
  assert.strictEqual(r.cat, 'f1'); assert.strictEqual(r.year, 2005);
  assert.ok(r.items.length && r.items.every(i => i.year === 2005 && i.cat === 'f1'));
  assert.ok(r.web);
  const f3 = F.find(S, cat, 'f3', { sort: 'installed' });
  assert.strictEqual(f3.items[0].have, 1); // la F3 installee passe devant
  assert.ok(F.find(S, cat, 'hypercar', {}).items.some(i => i.kind === 'class'));
  const p = F.find(S, cat, '', { per: 5, page: 1 });
  assert.strictEqual(p.items.length, 5); assert.strictEqual(p.page, 1);
});
