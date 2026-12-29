'use strict';
// Pneus autorises par Grand Prix et par annee (F1) : table, reglage, envoi a l'appli en jeu
const test = require('node:test');
const assert = require('node:assert');
const cp = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const lib = f => require(path.join(__dirname, '..', 'app', 'lib', f));
const G = lib('donnees/gommes'), CIR = lib('donnees/circuits'), RULES = lib('categories/rules'), Apps = lib('apps');

test('gommes.lua : voitures, IA et menus du joueur', t => {
  const py = process.platform === 'win32' ? 'python' : 'python3';
  if (cp.spawnSync(py, ['-c', 'import lupa.luajit21']).status !== 0) return t.skip('python + lupa absents (pip install lupa)');
  const r = cp.spawnSync(py, [path.join(__dirname, 'lua', 'gommes_test.py')], { encoding: 'utf8', env: Object.assign({}, process.env, { PYTHONIOENCODING: 'utf-8' }) });
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
});
test('chaque Grand Prix de 2007 a 2026 a ses pneus : 2 avant 2016, 3 ensuite', () => {
  const manque = [];
  for (let y = 2007; y <= 2026; y++) for (const r of CIR.calendar(y)) {
    const g = G.gommes(y, r.event);
    assert.strictEqual(g.liste.length, y < 2016 ? 2 : 3, y + ' ' + r.event); assert.strictEqual(new Set(g.liste).size, g.liste.length);
    if (!g.exact) manque.push(y + ' ' + r.event);
  }
  assert.deepStrictEqual(manque, ['2012 korea', '2012 india']); // meme choix qu'en 2011
  for (const y of Object.keys(G.TABLE)) for (const e of Object.keys(G.TABLE[y])) assert.ok(CIR.circuit(e), y + ' ' + e + ' : circuit inconnu');
});
test('selon l\'annee et le circuit', () => {
  const l = (y, e) => G.gommes(y, e).liste.join(' ');
  assert.strictEqual(l(2025, 'monaco'), 'C4 C5 C6'); assert.strictEqual(l(2026, 'monaco'), 'C3 C4 C5'); assert.strictEqual(l(2022, 'melbourne'), 'C2 C3 C5');
  assert.strictEqual(l(2021, 'styria'), 'C2 C3 C4'); assert.strictEqual(l(2021, 'austria'), 'C3 C4 C5'); assert.strictEqual(l(2016, 'baku'), 'M S SS');
  assert.strictEqual(l(2018, 'monaco'), 'SS US HS'); assert.strictEqual(l(2015, 'suzuka'), 'H M');
  assert.strictEqual(G.gommes(2006, 'monza'), null); assert.strictEqual(l(2030, 'monza'), l(2026, 'monza'));
  assert.deepStrictEqual(G.gommes(2026, 'imola'), { liste: ['C4', 'C5', 'C6'], annee: 2025, exact: false }); assert.strictEqual(G.gommes(2024, 'custom').annee, null);
  assert.strictEqual(G.libelle(['C3', 'C4', 'C5']), 'C5 (tendre), C4 (médium), C3 (dur)'); assert.strictEqual(G.libelle(['M', 'S']), 'Tendre, Médium');
});
test('reglage de la F1 seulement, et ligne recue par l\'appli', () => {
  assert.strictEqual(RULES.values('f1', {}).gommesGP, true); assert.ok(!('gommesGP' in RULES.values('f2', {})));
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-g-')), dir = path.join(root, 'apps', 'lua', 'Gaby_Strategie_IA');
  fs.mkdirSync(dir, { recursive: true });
  const ini = o => { Apps.writeAiConfig(root, Object.assign({ track: 'spa', car: 'x' }, o)); return fs.readFileSync(path.join(dir, 'f1e_ia.ini'), 'utf8'); };
  assert.match(ini({ gommes: ['C1', 'C3', 'C4'] }), /^GOMMES=C1,C3,C4\r?$/m); assert.match(ini({}), /^GOMMES=\r?$/m);
});
test('course perso : F1 sur un circuit de Grand Prix seulement', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-gp-')), data = path.join(root, 'data'), docsAc = path.join(root, 'docs'), app = path.join(root, 'apps', 'lua', 'Gaby_Strategie_IA');
  for (const d of [data, app, path.join(docsAc, 'cfg')]) fs.mkdirSync(d, { recursive: true });
  const skins = { a: { id: 'a' }, b: { id: 'b' } }, voiture = (id, name, year, tags) => ({ id, name, brand: '', year, cls: 'race', tags, skins });
  const piste = (id, name) => ({ id, layouts: { '': { layout: '', name, pitboxes: 10, ai: true, length: 5000 } } });
  const S = { packs: [], content: { cars: { f: voiture('f', 'Formula Hybrid 2022 F1', 2022, ['f1', 'formula']), g: voiture('g', 'GT A', 2022, ['gt3']) }, tracks: { spa: piste('spa', 'Spa'), piste: piste('piste', 'Piste') } } };
  const CP = lib('v2/course-perso')({ S, data, cfg: () => ({ acRoot: root, docsAc }), profile: () => ({ name: 'Gaby' }), settings: () => ({}), weatherName: () => n => n });
  const go = b => { CP.launch(Object.assign({ car: 'f', skin: 'a', track: 'spa', layout: '', grid: { mode: 'same', opponents: 2 } }, b)); return /^GOMMES=([^\r\n]*)/m.exec(fs.readFileSync(path.join(app, 'f1e_ia.ini'), 'utf8'))[1]; };
  assert.strictEqual(go({}), 'C2,C3,C4');
  assert.strictEqual(go({ rules: { gommesGP: false } }), ''); assert.strictEqual(go({ track: 'piste' }), ''); assert.strictEqual(go({ car: 'g' }), ''); assert.strictEqual(go({ free: true }), '');
  assert.strictEqual(go({ grid: { mode: 'mix', list: [{ car: 'g', n: 1 }] } }), '', 'plateau melange : aucune limite');
});
