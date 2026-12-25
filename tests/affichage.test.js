'use strict';
// Un seul affichage en course : fenetres ouvertes ou fermees dans acos.ini selon la categorie, puis fichier du joueur rendu
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
process.env.F1E_NO_LAUNCH = '1';
const V = require('../app/lib/volant');
const A = require('../app/lib/affichage');

const NOMS = ['Gearbox', 'Sectors', 'Leaderboard', 'Tyres', 'Camber', 'Map', 'Local Time', 'Real Time', 'Radar', 'Damage', 'Pedals', 'Deltabar', 'Settings', 'MFD', 'Shiftbar', 'Flags', 'Limits', 'Pit', 'Drs', 'Dragy', 'Pit Strategy', 'Penalty', 'Menu F1'];
const w = n => 'DESK_0_FORM_IMGUI_LUA_CMRT Complete HUD_WINDOW_' + n;
const VUES = [0, 1, 2, 3, 5, 8, 9, 15, 16, 20, 21];
const sec = (s, v, d) => '[' + s + ']\r\nVISIBLE=' + v + '\r\nPOSX=10\r\nPOSY=20\r\n' + (d || '');
const FIA = 'DESK_0_FORM_IMGUI_LUA_Nuzzis FIA App_main', RADIO = 'DESK_0_FORM_IMGUI_LUA_Strategie IA_radiotv', RSS = 'DESK_0_FORM_IMGUI_LUA_RSS Race Lab_formula_hud';
const ACOS = '[HEADER]\r\nVERSION=2\r\nDESKTOP_SELECTED=1\r\n' + NOMS.map((_, i) => sec(w(i), VUES.includes(i) ? 1 : 0, 'BLOCKED=1\r\n')).join('')
  + sec(FIA, 1) + sec(RADIO, 0) + sec(RSS, 1) + sec('DESK_0_FORM_AC SF1000', 1) + sec('DESK_1_FORM_TELEMETRY', 0);
function pc(acos) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-aff-')), hud = path.join(d, 'apps', 'lua', 'CMRT-Complete-HUD'), f = path.join(d, 'cfg', 'acos.ini');
  fs.mkdirSync(hud, { recursive: true }); fs.mkdirSync(path.dirname(f));
  fs.writeFileSync(path.join(hud, 'manifest.ini'), '[ABOUT]\nNAME = CMRT Complete HUD\n' + NOMS.map(n => '[WINDOW_...]\nNAME = CMRT ' + n + '\n').join(''));
  if (acos !== null) fs.writeFileSync(f, acos || ACOS, 'latin1');
  A.init({ data: d, docsAc: () => d, acRoot: () => d, S: { content: { cars: {} } } });
  return { lire: () => fs.readFileSync(f, 'latin1'), val: s => V.valeur(fs.readFileSync(f, 'latin1'), s, 'VISIBLE'), ecrire: (s, v) => fs.writeFileSync(f, V.poserTout(fs.readFileSync(f, 'latin1'), [{ sect: s, key: 'VISIBLE', partie: v }]), 'latin1'), bureau: () => V.valeur(fs.readFileSync(f, 'latin1'), 'HEADER', 'DESKTOP_SELECTED') };
}

test('course de F1 : le bureau du HUD, la radio ouverte, les doubles fermes, le reste intact', () => {
  const j = pc();
  A.debut({ cat: 'f1', voitures: 20 });
  assert.strictEqual(j.bureau(), '0');
  assert.strictEqual(j.val(w(2)), '1');
  assert.strictEqual(j.val(RADIO), '1');
  assert.deepStrictEqual([j.val(FIA), j.val(RSS)], ['0', '0']);
  assert.strictEqual(j.val('DESK_0_FORM_AC SF1000'), '1', 'une appli inconnue n\'est jamais touchee');
  assert.strictEqual(j.val(w(19)), '1', 'sans Dragy, la strategie est la fenetre 19');
  assert.strictEqual(j.val(w(22)), '0');
  A.annuler();
  assert.strictEqual(j.lire(), ACOS);
});

test('seul en piste : ni classement, ni radar, ni penalites ; l\'ecart au meilleur tour s\'affiche', () => {
  const j = pc();
  A.debut({ cat: 'f1', voitures: 1 });
  assert.deepStrictEqual([2, 8, 19, 20].map(i => j.val(w(i))), ['0', '0', '0', '0']);
  assert.deepStrictEqual([0, 1, 11].map(i => j.val(w(i))), ['1', '1', '1']);
  A.annuler();
});

test('choix du joueur par categorie, retour au choix conseille, et coupure complete', () => {
  const j = pc();
  A.enregistrer({ cat: 'gt', id: 'carte', on: false });
  A.debut({ cat: 'gt', voitures: 20 }); assert.strictEqual(j.val(w(5)), '0');
  A.debut({ cat: 'f1', voitures: 20 }); assert.strictEqual(j.val(w(5)), '1');
  A.enregistrer({ cat: 'gt', defaut: true });
  A.debut({ cat: 'gt', voitures: 20 }); assert.strictEqual(j.val(w(5)), '1');
  A.enregistrer({ actif: false });
  A.debut({ cat: 'gt', voitures: 20 });
  assert.strictEqual(j.lire(), ACOS);
  assert.throws(() => A.enregistrer({ cat: 'gt', id: 'inconnu', on: true }));
});

test('fenetre fermee par le joueur pendant la course : retenue pour cette categorie seulement', () => {
  const j = pc();
  A.debut({ cat: 'f2', voitures: 20 });
  j.ecrire(w(5), '0');
  A.apprendre();
  A.annuler();
  const coche = c => A.vue().profils[c].carte;
  assert.deepStrictEqual([coche('f2'), coche('f1')], [false, true]);
});

test('HUD absent ou fichier absent : rien n\'est cree ni change', () => {
  const j = pc(null);
  A.debut({ cat: 'f1', voitures: 20 });
  assert.throws(() => j.lire());
  assert.strictEqual(A.vue().ok, false);
});
