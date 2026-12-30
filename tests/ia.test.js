'use strict';
// Pilotage des IA : styles, valeurs envoyees au jeu, option de CSP posee puis remise, bilans des courses, et simulation Lua des bagarres
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
process.env.F1E_NO_LAUNCH = '1';
const Ia = require('../app/lib/ia');
const Apps = require('../app/lib/apps');

const INI = '[AI_TWEAKS]\r\nREDUCE_STABILIZATION=1 ; vives\r\nFIX_DOWNSHIFT_THRESHOLD=1\r\n\r\n[AI2]\r\nENABLED=0\r\n';
function pc(txt) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-ia-')), f = path.join(d, 'cfg', 'extension', 'new_behaviour.ini'), app = path.join(d, 'apps', 'lua', 'Gaby_Strategie_IA');
  fs.mkdirSync(path.dirname(f), { recursive: true }); fs.mkdirSync(path.join(app, 'data', 'ia'), { recursive: true });
  if (txt) fs.writeFileSync(f, txt, 'latin1');
  Ia.init({ data: d, docsAc: () => d, acRoot: () => d });
  return { d, app, lire: () => fs.readFileSync(f, 'latin1') };
}
const val = l => Object.fromEntries(l.map(x => x.split('=')));

test('style propre d\'office, reglage a la main, retour a un style connu', () => {
  pc();
  assert.strictEqual(Ia.vue().style, 'propre');
  const v = val(Ia.ini());
  assert.deepStrictEqual([v.IA_COMBAT, v.IA_PLACE, v.IA_TEMPS, v.IA_PAUSE, v.IA_DEFENSE, v.IA_PRUDENCE, v.IA_DEPART, v.IA_FAUTES, v.IA_RANCUNE], ['1', '1.1', '3.2', '30', '1', '1.25', '35', '0', '']);
  const c = Ia.vue().choix;
  assert.strictEqual(Ia.enregistrer({ style: 'perso', choix: Object.assign({}, c, { place: 2 }) }).style, 'perso');
  assert.strictEqual(val(Ia.ini([0, 3, 7])).IA_PLACE, '0.5'); assert.strictEqual(val(Ia.ini([0, 3, 7])).IA_RANCUNE, '3,7');
  assert.strictEqual(Ia.enregistrer({ style: 'perso', choix: c }).style, 'propre');
  assert.strictEqual(Ia.enregistrer({ style: 'origine' }).style, 'origine'); assert.strictEqual(val(Ia.ini()).IA_COMBAT, '0');
  assert.strictEqual(Ia.enregistrer({ style: '../x', choix: { place: 99 } }).style, 'propre');
  assert.deepStrictEqual(Ia.nettoyer({ style: 'perso', choix: { place: 99, attaque: 'x', fautes: 2 } }).choix, { stable: true, place: 0, attaque: 0, defense: 1, depart: 0, fautes: 2 });
});

test('f1e_ia.ini : dans toutes les courses, jamais en contre-la-montre, plus de directeur des combats', () => {
  const j = pc(), lire = () => fs.readFileSync(path.join(j.app, 'f1e_ia.ini'), 'utf8');
  Apps.writeAiConfig(j.d, { dcOnly: true, mode: 'perso', rancune: [4] });
  assert.match(lire(), /^IA_STYLE=propre\r$/m); assert.match(lire(), /^IA_RANCUNE=4\r$/m); assert.doesNotMatch(lire(), /DUEL/);
  Apps.writeAiConfig(j.d, { traceOnly: true, mode: 'chrono' });
  assert.doesNotMatch(lire(), /IA_/);
});

test('option de CSP : coupee pour la course, rendue ensuite, jamais touchee sinon', () => {
  const j = pc(INI);
  assert.ok(Ia.vue().vives);
  Ia.debut(); assert.strictEqual(j.lire(), INI.replace('ION=1', 'ION=0')); assert.ok(Ia.vue().vives, 'la page montre le reglage du joueur');
  Ia.annuler(); assert.strictEqual(j.lire(), INI);
  Ia.debut(); Ia.debut({ enLigne: true }); assert.strictEqual(j.lire(), INI);
  Ia.enregistrer({ style: 'origine' }); Ia.debut(); assert.strictEqual(j.lire(), INI);
  Ia.enregistrer({ style: 'perso', choix: { stable: false } }); Ia.debut(); assert.strictEqual(j.lire(), INI);
  const k = pc(INI.replace('ION=1', 'ION=0')); Ia.debut(); assert.ok(!fs.existsSync(path.join(k.d, 'ia_partie.json')));
  pc(); Ia.debut(); assert.ok(!Ia.vue().vives);
});

test('tour de rentree : mis avec notre fin de course seulement, puis rendu', () => {
  const j = pc(INI), rentree = oui => Ia.init({ data: j.d, docsAc: () => j.d, acRoot: () => j.d, rentree: () => oui });
  rentree(false); Ia.debut(); assert.doesNotMatch(j.lire(), /COOLDOWN/); Ia.annuler();
  rentree(true); Ia.debut(); assert.match(j.lire(), /\[AI_RACE_COOLDOWN\]\r\nENABLED=1/); assert.match(j.lire(), /ION=0/); assert.match(j.lire(), /\[AI2\]\r\nENABLED=0/);
  Ia.annuler(); assert.strictEqual(j.lire().trim(), INI.trim());
  Ia.enregistrer({ style: 'origine' }); Ia.debut(); assert.match(j.lire(), /COOLDOWN\]\r\nENABLED=1/, 'aussi avec les IA d\'origine'); Ia.debut({ enLigne: true }); assert.doesNotMatch(j.lire(), /COOLDOWN/);
});

test('compteur de tours du jeu : cache quand le HUD CMRT est la, puis rendu', () => {
  const j = pc(INI), f = path.join(j.d, 'system', 'cfg', 'session_info.ini'), avant = '[OPTIONS]\r\nPRATICE_VISIBLE=1\r\nRACE_VISIBLE=1\r\n';
  Ia.init({ data: j.d, docsAc: () => j.d, acRoot: () => j.d });
  Ia.debut(); assert.ok(!fs.existsSync(f), 'fichier absent : jamais cree');
  fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, avant);
  const lu = () => fs.readFileSync(f, 'utf8');
  Ia.debut(); assert.strictEqual(lu(), avant);
  fs.mkdirSync(path.join(j.d, 'apps', 'lua', 'CMRT-Complete-HUD'), { recursive: true });
  Ia.debut(); assert.strictEqual(lu(), avant.replace('RACE_VISIBLE=1', 'RACE_VISIBLE=0'));
  Ia.annuler(); assert.strictEqual(lu(), avant);
  Ia.debut(); Ia.debut({ enLigne: true }); assert.strictEqual(lu(), avant);
});

test('bilans des courses : du plus recent au plus ancien, fichier abime ignore', () => {
  const j = pc(), w = (n, t) => fs.writeFileSync(path.join(j.app, 'data', 'ia', n), t);
  w('100.json', '{"at":100,"style":"propre","contacts":2}'); w('300.json', '{"at":300,"style":"perso","contacts":5}'); w('200.json', '{"at":2'); w('x.txt', '');
  assert.deepStrictEqual(Ia.vue().courses.map(c => [c.at, c.styleNom, c.contacts]), [[300, 'À ta façon', 5], [100, 'Propre', 2]]);
});

test('bagarres simulees : pas de contact, pas de zigzag, rien au freinage (LuaJIT)', t => {
  const py = process.platform === 'win32' ? 'python' : 'python3';
  if (cp.spawnSync(py, ['-c', 'import lupa.luajit21']).status !== 0) return t.skip('python + lupa absents (pip install lupa)');
  const r = cp.spawnSync(py, ['-c', 'import lupa.luajit21 as l; l.LuaRuntime().execute("dofile(\'tests/lua/combat_test.lua\')")'], { cwd: path.join(__dirname, '..'), encoding: 'utf8', env: Object.assign({}, process.env, { PYTHONIOENCODING: 'utf-8' }) });
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
});
