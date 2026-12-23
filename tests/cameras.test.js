'use strict';
// Cameras par type de voiture : rien sans choix, posees au lancement, tout revient octet pour octet, et l'essai se retire en entier
const test = require('node:test');
const assert = require('node:assert');
const cp = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
process.env.F1E_NO_LAUNCH = '1';
const Game = require('../app/lib/game');
const V = require('../app/lib/volant');
const C = require('../app/lib/cameras');

const NECK = '[BASIC]\r\nENABLED=1\r\n\r\n[HELMET]\r\nBLUR=1\r\n', PLUIE = '[SCREEN_DROPS]\r\nINTENSITY_MULT=0.2 ; \xe9t\xe9\r\n';
const TOUT = { tv: true, poursuite: true, casque: true, gouttes: true };
function pc(o) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-cam-')), f = r => path.join(d, r);
  const put = (r, t) => { fs.mkdirSync(path.dirname(f(r)), { recursive: true }); fs.writeFileSync(f(r), t, 'latin1'); };
  if (!o || !o.sansCsp) fs.mkdirSync(f('ac/extension'), { recursive: true });
  put('ac/apps/lua/Gaby_Strategie_IA/f1e_partie.ini', 'TRACK=spa\r\nCAR=gt\r\nONLINE=0\r\nSTAMP=1700000000\r\n');
  put('ac/apps/lua/Cameras_Auto/Cameras_Auto.lua', 'a lui');
  put('docs/cfg/extension/neck.ini', NECK); put('docs/cfg/extension/rain_fx.ini', PLUIE);
  fs.mkdirSync(f('data'));
  const S = { packs: [], content: { cars: { gt: { id: 'gt', name: 'gt', brand: '', cls: 'race', tags: ['gt3'], skins: {} } } } };
  V.init({ data: f('data'), docsAc: () => f('docs'), S }); C.init({ data: f('data'), docsAc: () => f('docs'), acRoot: () => f('ac') });
  const tous = () => fs.readdirSync(d, { recursive: true }).filter(x => !String(x).startsWith('data') && fs.statSync(f(String(x))).isFile()).map(x => [String(x), fs.readFileSync(f(String(x)), 'latin1')]).sort();
  return { f, tous, lu: r => fs.readFileSync(f(r), 'latin1'), la: r => fs.existsSync(f(r)) };
}
const CFG = 'docs/cfg/extension/', TV = 'ac/apps/lua/AC_Paddock_Cameras/';

test('sans choix : aucun fichier du jeu touche ni ajoute', () => {
  const j = pc(), avant = j.tous();
  V.debut({ car: 'gt' });
  assert.deepStrictEqual(j.tous(), avant); assert.strictEqual(C.vue().dernier.etat, 'habituel');
});

test('tout demande : pose, puis remis ; fichier absent recree puis retire', () => {
  const j = pc();
  C.enregistrer(['GT3'], TOUT); V.debut({ car: 'gt' });
  assert.strictEqual(V.valeur(j.lu(CFG + 'chaser_camera.ini'), 'BASIC', 'IMPLEMENTATION'), 'ac-paddock');
  assert.strictEqual(V.valeur(j.lu(CFG + 'chaser_camera.ini'), 'BASIC', 'ENABLED'), '1');
  assert.strictEqual(V.valeur(j.lu(CFG + 'neck.ini'), 'HELMET', 'SHOW'), '1');
  assert.match(j.lu(CFG + 'rain_fx.ini'), /INTENSITY_MULT=0\.6 ; \xe9t\xe9/);
  assert.match(j.lu(TV + 'partie.ini'), /TYPE=gt\r\nSTAMP=1700000000/);
  assert.ok(j.la('ac/extension/lua/chaser-camera/ac-paddock/camera.lua'));
  assert.strictEqual(C.vue().gouttes, '0.2', 'la page montre le reglage du joueur');
  V.annuler();
  assert.strictEqual(j.lu(CFG + 'neck.ini'), NECK); assert.strictEqual(j.lu(CFG + 'rain_fx.ini'), PLUIE);
  assert.ok(!j.la(CFG + 'chaser_camera.ini')); assert.ok(!j.la(TV + 'partie.ini'));
});

test('options independantes, valeur du joueur plus forte gardee, launcher ferme en course', () => {
  const j = pc(), chaser = '[BASIC]\nENABLED=0\nIMPLEMENTATION=arcade-mode\n';
  fs.writeFileSync(j.f(CFG + 'chaser_camera.ini'), chaser); fs.writeFileSync(j.f(CFG + 'rain_fx.ini'), PLUIE.replace('0.2', '0.9'));
  C.enregistrer(['GT3'], { gouttes: true, poursuite: true }); V.debut({ car: 'gt' });
  assert.match(j.lu(CFG + 'rain_fx.ini'), /=0\.9/); assert.strictEqual(j.lu(CFG + 'neck.ini'), NECK); assert.ok(!j.la(TV));
  assert.match(j.lu(CFG + 'chaser_camera.ini'), /ENABLED=1\nIMPLEMENTATION=ac-paddock/);
  V.demarrage(); assert.strictEqual(j.lu(CFG + 'chaser_camera.ini'), chaser);
  C.enregistrer(['GT3'], { tv: true }); V.debut({ car: 'gt' });
  assert.strictEqual(j.lu(CFG + 'chaser_camera.ini'), chaser); assert.ok(j.la(TV + 'partie.ini'));
  V.debut({ car: 'gt', cat: 'f1' }); assert.ok(!j.la(TV + 'partie.ini'), 'categorie sans camera');
});

test('suivi : remis a la fermeture du jeu ; un texte change par un autre programme est signale et garde', t => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: Date.now() });
  const r = Game.isAcRunning; let jeu = false; Game.isAcRunning = () => jeu;
  try {
    const j = pc(); C.enregistrer(['GT3'], TOUT); V.debut({ car: 'gt' });
    jeu = true; t.mock.timers.tick(60000); assert.strictEqual(C.vue().dernier.etat, 'applique');
    jeu = false; t.mock.timers.tick(5000); assert.strictEqual(j.lu(CFG + 'neck.ini'), NECK); assert.ok(!j.la(CFG + 'chaser_camera.ini'));
    t.mock.timers.tick(61000);
    V.debut({ car: 'gt' }); const f = j.f(CFG + 'chaser_camera.ini'); fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('ac-paddock', 'drone'));
    jeu = true; t.mock.timers.tick(10000); assert.strictEqual(C.vue().dernier.etat, 'remplace');
    jeu = false; t.mock.timers.tick(70000); assert.match(j.lu(CFG + 'chaser_camera.ini'), /IMPLEMENTATION=drone/);
  } finally { Game.isAcRunning = r; }
});

test('casque : une livree dont le pilote est inconnu de CSP est signalee', () => {
  const j = pc(), put = (r, t) => { fs.mkdirSync(path.dirname(j.f(r)), { recursive: true }); fs.writeFileSync(j.f(r), t); };
  const casque = o => { V.debut(Object.assign({ car: 'gt' }, o)); return C.vue().dernier.casque; };
  C.enregistrer(['GT3'], { casque: true });
  assert.strictEqual(casque({ skin: 'a' }), undefined, 'liste de CSP absente : rien d\'affirme');
  put('ac/extension/config/data_helmets.ini', '[driver_60]\r\nOFFSET=0\r\n\r\n[driver, driver_no_hans]\r\nOFFSET=0\r\n');
  put('ac/content/cars/gt/skins/a/ext_config.ini', '[DRIVER3D_MODEL]\r\nNAME=cm_schuberth_19\r\n');
  put('ac/content/cars/gt/skins/b/ext_config.ini', '[DRIVER3D_MODEL]\r\nNAME=Driver_no_HANS\r\n');
  assert.strictEqual(casque({ skin: 'a' }), 'cm_schuberth_19'); assert.strictEqual(casque({ skin: 'b' }), undefined);
  assert.strictEqual(casque({ skin: 'c' }), undefined, 'donnees chiffrees : inconnu');
  C.enregistrer(['GT3'], { gouttes: true }); assert.strictEqual(casque({ skin: 'a' }), undefined, 'casque non demande');
});

test('arreter l\'essai : le jeu redevient identique, le volant reste regle', () => {
  const j = pc(), avant = j.tous();
  V.enregistrer('GT3', { force: 120 }); C.enregistrer(['GT3', 'f1'], TOUT); V.debut({ car: 'gt' });
  const r = Game.isAcRunning; Game.isAcRunning = () => true;
  try { assert.throws(() => C.retirer(), /Ferme/); } finally { Game.isAcRunning = r; }
  const v = C.retirer();
  assert.deepStrictEqual(j.tous(), avant); assert.deepStrictEqual(v.profils, {}); assert.strictEqual(v.installe, false);
  assert.deepStrictEqual(JSON.parse(j.lu('data/volant.json')).profils, { GT3: { ffb: { force: 120 } } });
});

test('sans CSP rien n\'est pose ; choix inconnus refuses', () => {
  const j = pc({ sansCsp: true }), avant = j.tous();
  C.enregistrer(['GT3'], TOUT); V.debut({ car: 'gt' });
  assert.deepStrictEqual(j.tous(), avant); assert.strictEqual(C.vue().dernier.etat, 'csp');
  assert.strictEqual(C.nettoyer({ tv: 'oui', autre: true }), null);
  assert.throws(() => C.enregistrer(['__proto__'], TOUT), /inconnue/);
});

test('scripts du jeu : TV Pod en veille hors du launcher, cadrage, poursuite', t => {
  const py = process.platform === 'win32' ? 'python' : 'python3';
  if (cp.spawnSync(py, ['-c', 'import lupa.luajit21']).status !== 0) return t.skip('python + lupa absents (pip install lupa)');
  const r = cp.spawnSync(py, [path.join(__dirname, 'lua', 'cameras_test.py')], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr);
});
