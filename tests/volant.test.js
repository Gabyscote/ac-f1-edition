'use strict';
// Volant : le profil de la categorie est pose dans controls.ini au lancement, et le reglage du joueur revient ensuite octet pour octet
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path');
process.env.F1E_NO_LAUNCH = '1';
const Game = require('../app/lib/game');
const V = require('../app/lib/volant');

const INI = ['[HEADER]', 'INPUT_METHOD=WHEEL', '', '[CONTROLLERS]', 'CON0=Volant T300 \xe9t\xe9', 'PGUID0=B66E044F', '', '[STEER]', 'JOY=0', 'LOCK=900', 'FF_GAIN=0.80 ; force', 'FILTER_FF=0', '',
  '[FF_ENHANCEMENT]', 'CURBS=0.4', 'ROAD=0.5', 'SLIPS=0.0', '', '[KEYBOARD]', 'ABS=30', ''].join('\r\n');
const voiture = (id, tags) => ({ id, name: id, brand: '', cls: 'race', tags, skins: {} });
function pc(txt) {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-vol-')), f = path.join(data, 'cfg', 'controls.ini');
  if (txt != null) { fs.mkdirSync(path.dirname(f)); fs.writeFileSync(f, txt, 'latin1'); }
  V.init({ data, docsAc: () => data, S: { packs: [], content: { cars: { gt: voiture('gt', ['gt3']), proto: voiture('proto', ['lmp2']) } } } });
  return { lire: () => fs.readFileSync(f, 'latin1'), ecrire: t => fs.writeFileSync(f, t, 'latin1'), val: (s, k) => V.valeur(fs.readFileSync(f, 'latin1'), s, k), trace: () => fs.existsSync(path.join(data, 'volant_partie.json')), data };
}

test('profil pose puis retire : fichier identique, cle absente comprise', () => {
  const j = pc(INI);
  V.enregistrer('GT3', { force: 120, curbs: 70, abs: 10 });
  V.debut({ car: 'gt' });
  assert.strictEqual(j.val('STEER', 'FF_GAIN'), '0.96');
  assert.strictEqual(j.val('FF_ENHANCEMENT', 'CURBS'), '0.70');
  assert.strictEqual(j.val('FF_ENHANCEMENT', 'ABS'), '0.10');
  assert.strictEqual(j.val('KEYBOARD', 'ABS'), '30');
  assert.strictEqual(j.val('FF_ENHANCEMENT', 'ROAD'), '0.5');
  assert.strictEqual(V.vue().habituel.force, 80, 'la page montre le reglage du joueur, pas celui du profil');
  assert.strictEqual(V.vue().dernier.etat, 'applique');
  V.annuler();
  assert.strictEqual(j.lire(), INI);
});

test('sans profil, controls.ini n\'est pas touche ; changer de categorie repart du reglage du joueur', () => {
  const j = pc(INI);
  V.enregistrer('GT3', { force: 150 });
  V.debut({ car: 'proto' });
  assert.strictEqual(j.lire(), INI); assert.ok(!j.trace());
  V.enregistrer('LMP2', { force: 50 });
  V.debut({ car: 'gt' }); assert.strictEqual(j.val('STEER', 'FF_GAIN'), '1.20');
  V.debut({ car: 'proto' }); assert.strictEqual(j.val('STEER', 'FF_GAIN'), '0.40');
  V.debut({ car: 'gt', cat: 'f1' }); // categorie donnee par le mode, sans profil
  assert.strictEqual(j.lire(), INI); assert.ok(!j.trace());
});

test('launcher ferme en pleine course : rattrapage au demarrage, et ce qui a change entre-temps est garde', () => {
  const j = pc(INI);
  V.enregistrer('GT3', { force: 120, curbs: 70, road: 90 });
  V.debut({ car: 'gt' });
  // Content Manager reecrit a sa facon, le joueur change la piste
  j.ecrire(j.lire().replace('CURBS=0.70', 'CURBS=0.7').replace('ROAD=0.90', 'ROAD=0.35').replace('LOCK=900', 'LOCK=1080'));
  V.demarrage();
  assert.strictEqual(j.lire(), INI.replace('ROAD=0.5', 'ROAD=0.35').replace('LOCK=900', 'LOCK=1080'));
});

test('volant inverse, limite de force, valeurs folles, autres reglages du profil gardes', () => {
  const ch = (g, ffb) => V.changements('[STEER]\nFF_GAIN=' + g + '\n', ffb).map(c => c.partie);
  assert.deepStrictEqual(ch('-0.80', { force: 150 }), ['-1.20']);
  assert.deepStrictEqual(ch('2.5', { force: 150 }), ['3.00']);
  assert.deepStrictEqual(ch('4', { force: 150 }), []);
  assert.deepStrictEqual(V.nettoyer({ force: 9999, curbs: -4, road: 'x', slips: null }), { force: 150, curbs: 0 });
  assert.strictEqual(V.nettoyer({ force: 100 }), null);
  const j = pc(INI), f = path.join(j.data, 'volant.json');
  fs.writeFileSync(f, JSON.stringify({ profils: { GT3: { camera: { fov: 40 }, ffb: { force: 120 } } } }));
  V.enregistrer('GT3', null);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(f, 'utf8')).profils, { GT3: { camera: { fov: 40 } } });
  assert.throws(() => V.enregistrer('__proto__', { force: 120 }), /inconnue/);
});

test('manette, fichier absent ou jeu deja ouvert : rien n\'est ecrit et le lancement continue', () => {
  const pad = INI.replace('=WHEEL', '=X360'), j = pc(pad);
  V.enregistrer('GT3', { force: 120 }); V.debut({ car: 'gt' });
  assert.strictEqual(j.lire(), pad); assert.strictEqual(V.vue().dernier.etat, 'manette');
  pc(null); V.enregistrer('GT3', { force: 120 }); V.debut({ car: 'gt' });
  assert.strictEqual(V.vue().dernier.etat, 'absent'); assert.strictEqual(V.vue().habituel.ok, false);
  const k = pc(INI), r = Game.isAcRunning; V.enregistrer('GT3', { force: 120 });
  Game.isAcRunning = () => true;
  try { V.debut({ car: 'gt' }); assert.strictEqual(k.lire(), INI); } finally { Game.isAcRunning = r; }
});

test('suivi : retire a la fermeture du jeu, repasse si Content Manager remet sa copie, retire aussi si le jeu ne vient jamais', t => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: Date.now() });
  const r = Game.isAcRunning; let jeu = false; Game.isAcRunning = () => jeu;
  try {
    const j = pc(INI); V.enregistrer('GT3', { force: 120 });
    V.debut({ car: 'gt' }); const partie = j.lire();
    t.mock.timers.tick(60000); assert.strictEqual(j.lire(), partie, 'chargement');
    jeu = true; t.mock.timers.tick(3600e3); assert.strictEqual(j.lire(), partie, 'en course');
    jeu = false; t.mock.timers.tick(5000); assert.strictEqual(j.lire(), INI);
    j.ecrire(partie); t.mock.timers.tick(15000); assert.strictEqual(j.lire(), INI);
    t.mock.timers.tick(60000); assert.ok(!j.trace());
    V.debut({ car: 'gt' }); t.mock.timers.tick(11 * 60000); t.mock.timers.tick(61000); assert.strictEqual(j.lire(), INI); assert.ok(!j.trace());
    V.debut({ car: 'gt' }); j.ecrire(INI); jeu = true; t.mock.timers.tick(10000);
    assert.strictEqual(V.vue().dernier.etat, 'remplace');
    jeu = false; t.mock.timers.tick(70000); assert.strictEqual(j.lire(), INI);
  } finally { Game.isAcRunning = r; }
});

test('en ligne : la categorie vient des voitures du serveur', async () => {
  const j = pc(INI); V.enregistrer('GT3', { force: 120 });
  let cars = ['gt'];
  const s = http.createServer((q, res) => res.end(JSON.stringify({ cars }))); await new Promise(ok => s.listen(0, '127.0.0.1', ok));
  try {
    await V.debutEnLigne('127.0.0.1', s.address().port); assert.strictEqual(j.val('STEER', 'FF_GAIN'), '0.96');
    cars = ['gt', 'proto']; await V.debutEnLigne('127.0.0.1', s.address().port); assert.strictEqual(j.lire(), INI);
  } finally { s.close(); }
  await V.debutEnLigne('127.0.0.1', 1); assert.strictEqual(j.lire(), INI);
});

test('reglages conseilles : poses en course, puis le reglage du joueur revient octet pour octet, ses ecarts aussi', () => {
  const j = pc(INI);
  V.enregistrer('GT3', { force: 120 });
  assert.strictEqual(V.vue().reconnu, 't300');
  V.choisir('t300');
  assert.strictEqual(V.vue().categories.find(c => c.id === 'GT3').ffb, null, 'les ecarts avec son propre reglage ne s\'ajoutent pas aux conseils');
  V.debut({ car: 'gt' });
  const lu = () => ['STEER FF_GAIN', 'FF_TWEAKS MIN_FF', 'FF_ENHANCEMENT CURBS', 'FF_ENHANCEMENT ROAD', 'FF_ENHANCEMENT ABS'].map(k => j.val(...k.split(' ')));
  assert.deepStrictEqual(lu(), ['0.75', '0.04', '0.20', '0.15', '0.00']);
  assert.strictEqual(j.val('STEER', 'LOCK'), '900');
  assert.deepStrictEqual([V.vue().habituel.force, V.vue().habituel.effets.curbs], [80, 40]);
  V.annuler(); assert.strictEqual(j.lire(), INI);
  V.enregistrer('GT3', { force: 80, curbs: 0 }, 't300');
  V.debut({ car: 'gt' }); assert.deepStrictEqual(lu(), ['0.60', '0.04', '0.00', '0.15', '0.00']);
  V.debut({ cat: 'inconnue' }); assert.deepStrictEqual(lu(), ['0.75', '0.04', '0.20', '0.15', '0.00']);
  V.choisir(null);
  assert.deepStrictEqual(V.vue().categories.find(c => c.id === 'GT3').ffb, { force: 120 });
  V.debut({ car: 'gt' }); assert.strictEqual(j.val('STEER', 'FF_GAIN'), '0.96'); assert.strictEqual(j.val('FF_TWEAKS', 'MIN_FF'), null);
  V.annuler(); assert.strictEqual(j.lire(), INI);
  assert.throws(() => V.choisir('toString'), /inconnu/);
});

test('liste des volants : chaque fiche est complete, sourcee, et reconnue par son nom sans se tromper de modele', () => {
  const L = require('../app/lib/donnees/volants');
  assert.strictEqual(new Set(L.VOLANTS.map(v => v.id)).size, L.VOLANTS.length);
  for (const v of L.VOLANTS) {
    assert.match(v.source[1], /^https:\/\/[\w.-]+\//, v.id);
    assert.ok([v.jeu.force, v.jeu.min, ...Object.values(v.jeu.effets)].every(x => Number.isFinite(x) && x >= 0 && x <= 200) && v.jeu.force > 0, v.id);
    assert.ok(v.pilote.lignes.some(l => l[1] === L.ROTATION), v.id);
  }
  const id = n => (L.reconnaitre(n) || {}).id;
  assert.deepStrictEqual(['Thrustmaster T300RS Racing wheel', 'TMX Racing Wheel', 'TX Racing Wheel', 'Logitech G29 Driving Force', 'G923 Racing Wheel', 'MOZA R12 Base', 'Clavier', ''].map(id), ['t300', 't150', 't300', 'g29', 'g923', 'r9', undefined, undefined]);
  const signe = V.changements('[STEER]\nFF_GAIN=-1\n', null, L.get('t300'));
  assert.strictEqual(signe.find(c => c.key === 'FF_GAIN').partie, '-0.75', 'volant inverse garde');
});
