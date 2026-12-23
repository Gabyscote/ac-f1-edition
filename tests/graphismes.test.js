'use strict';
// Graphismes automatiques : poses dans video.ini au lancement selon la grille et la pluie, reglage du joueur rendu octet pour octet
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
process.env.F1E_NO_LAUNCH = '1';
const Game = require('../app/lib/game');
const V = require('../app/lib/volant');
const G = require('../app/lib/graphismes');

const INI = ['[VIDEO]', 'FULLSCREEN=1', 'WIDTH=2560', 'VSYNC=0', 'AASAMPLES=4', 'ANISOTROPIC=8', 'SHADOW_MAP_SIZE=2048 ; ombres \xe9t\xe9', '', '[CAMERA]', 'MODE=DEFAULT', '', '[EFFECTS]', 'SMOKE=3', '',
  '[CUBEMAP]', 'SIZE=1024', 'FACES_PER_FRAME=3', 'FARPLANE=600', '', '[MIRROR]', 'HQ=1', 'SIZE=512', '', '[ASSETTOCORSA]', 'WORLD_DETAIL=4', ''].join('\r\n');
function pc(txt) {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-gfx-')), f = path.join(data, 'cfg', 'video.ini');
  if (txt != null) { fs.mkdirSync(path.dirname(f)); fs.writeFileSync(f, txt, 'latin1'); }
  G.init({ data, docsAc: () => data });
  return { lire: () => fs.readFileSync(f, 'latin1'), ecrire: t => fs.writeFileSync(f, t, 'latin1'), val: (s, k) => V.valeur(fs.readFileSync(f, 'latin1'), s, k), trace: () => fs.existsSync(path.join(data, 'graphismes_partie.json')) };
}
const etat = () => G.vue().dernier.etat;

test('niveau : grille, pluie, seul en piste, et leurs melanges', () => {
  const n = (voitures, pluie, c) => G.niveau({ voitures, pluie }, G.nettoyer(c));
  assert.deepStrictEqual([n(1), n(2), n(15), n(16), n(40)], [1, 0, 0, -1, -1]);
  assert.deepStrictEqual([n(1, true), n(10, true), n(20, true)], [0, -1, -2]);
  assert.strictEqual(n(20, true, { plein: -2, pluie: -2 }), -2);
  assert.strictEqual(n(20, false, { seuil: 24 }), 0);
  assert.deepStrictEqual(G.nettoyer({ solo: 9, plein: 5, pluie: 'x', seuil: 1 }), { solo: 2, plein: 0, pluie: -1, seuil: 8 });
});

test('grille pleine : plus leger, le reste du fichier intact, puis fichier identique', () => {
  const j = pc(INI);
  G.debut({ voitures: 20 });
  assert.strictEqual(j.val('CUBEMAP', 'FACES_PER_FRAME'), '2');
  assert.strictEqual(j.val('VIDEO', 'SHADOW_MAP_SIZE'), '1024');
  assert.strictEqual(j.val('EFFECTS', 'SMOKE'), '2');
  assert.strictEqual(j.val('MIRROR', 'SIZE'), '512');
  assert.strictEqual(j.val('VIDEO', 'WIDTH'), '2560');
  const v = G.vue(), r = v.lignes.find(x => x.id === 'reflets');
  assert.strictEqual(v.dernier.etat, 'applique');
  assert.deepStrictEqual([r.habituel, r.cas], [3, { solo: 6, plein: 2, pluie: 2, pleinPluie: 1 }], 'la page part du reglage du joueur, meme pendant la partie');
  G.debut({ voitures: 1 }); // une autre partie repart du reglage du joueur
  assert.strictEqual(j.val('CUBEMAP', 'FACES_PER_FRAME'), '6');
  assert.strictEqual(j.val('VIDEO', 'SHADOW_MAP_SIZE'), '4096');
  G.annuler();
  assert.strictEqual(j.lire(), INI);
});

test('petite grille, partie en ligne ou tout sur « habituel » : video.ini n\'est pas touche', () => {
  const j = pc(INI);
  G.debut({ voitures: 8 }); assert.strictEqual(j.lire(), INI); assert.strictEqual(etat(), 'habituel');
  G.debut({ voitures: 20 }); G.debut({ enLigne: true }); assert.strictEqual(j.lire(), INI); assert.strictEqual(etat(), 'enligne');
  G.enregistrer({ solo: 0, plein: 0, pluie: 0, seuil: 16 });
  for (const c of [{ voitures: 1 }, { voitures: 30, pluie: true }]) { G.debut(c); assert.strictEqual(j.lire(), INI); }
  assert.ok(!j.trace());
});

test('option coupee jamais rallumee, planchers et plafonds, valeur absente jamais ajoutee, trois ecrans et VR', () => {
  const ch = (t, n) => Object.fromEntries(G.changements(t, n).map(c => [c.key, c.partie]));
  const off = '[VIDEO]\nSHADOW_MAP_SIZE=32\nAASAMPLES=1\n[CUBEMAP]\nSIZE=0\nFACES_PER_FRAME=0\n[MIRROR]\nSIZE=0\n[EFFECTS]\nSMOKE=0\n';
  assert.deepStrictEqual(ch(off, 2), {}); assert.deepStrictEqual(ch(off, -2), {});
  assert.deepStrictEqual(ch('[VIDEO]\nSHADOW_MAP_SIZE=8192\nANISOTROPIC=16\n[ASSETTOCORSA]\nWORLD_DETAIL=5\n', 2), {});
  assert.deepStrictEqual(ch('[VIDEO]\nSHADOW_MAP_SIZE=3072\n[ASSETTOCORSA]\nWORLD_DETAIL=2\n[CUBEMAP]\nFACES_PER_FRAME=1\n', -2), { SHADOW_MAP_SIZE: '1024' });
  for (const m of ['TRIPLE', 'OPENVR', 'OCULUS']) { const t = INI.replace('MODE=DEFAULT', 'MODE=' + m); assert.deepStrictEqual(ch(t, 1), {}); assert.strictEqual(ch(t, -1).FACES_PER_FRAME, '2'); }
});

test('launcher ferme en pleine course : rattrapage au demarrage, ce que le joueur a change est garde', () => {
  const j = pc(INI);
  G.debut({ voitures: 20, pluie: true });
  j.ecrire(j.lire().replace('WIDTH=2560', 'WIDTH=1920').replace('FACES_PER_FRAME=1', 'FACES_PER_FRAME=5'));
  G.demarrage();
  assert.strictEqual(j.lire(), INI.replace('WIDTH=2560', 'WIDTH=1920').replace('FACES_PER_FRAME=3', 'FACES_PER_FRAME=5'));
});

test('fichier absent ou jeu deja ouvert : rien n\'est ecrit et le lancement continue', () => {
  pc(null); G.debut({ voitures: 20 }); assert.strictEqual(G.vue().ok, false); assert.strictEqual(etat(), 'absent');
  const j = pc(INI), r = Game.isAcRunning; Game.isAcRunning = () => true;
  try { G.debut({ voitures: 20 }); assert.strictEqual(j.lire(), INI); } finally { Game.isAcRunning = r; }
});

test('suivi : rendu a la fermeture du jeu, meme si Content Manager remet sa copie ou si le jeu est rouvert aussitot', t => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: Date.now() });
  const r = Game.isAcRunning; let jeu = false; Game.isAcRunning = () => jeu;
  try {
    const j = pc(INI);
    G.debut({ voitures: 20 }); const partie = j.lire(); assert.notStrictEqual(partie, INI);
    t.mock.timers.tick(60000); assert.strictEqual(j.lire(), partie, 'chargement');
    jeu = true; t.mock.timers.tick(3600e3); assert.strictEqual(j.lire(), partie, 'en course'); assert.strictEqual(etat(), 'applique');
    jeu = false; t.mock.timers.tick(5000); assert.strictEqual(j.lire(), INI);
    j.ecrire(partie); t.mock.timers.tick(15000); assert.strictEqual(j.lire(), INI);
    jeu = true; t.mock.timers.tick(60000); t.mock.timers.tick(20000); assert.strictEqual(j.lire(), INI); assert.ok(j.trace());
    jeu = false; t.mock.timers.tick(5000); t.mock.timers.tick(60000); assert.ok(!j.trace());
    G.debut({ voitures: 20 }); t.mock.timers.tick(11 * 60000); t.mock.timers.tick(61000); assert.strictEqual(j.lire(), INI); assert.ok(!j.trace(), 'jeu jamais venu');
    G.debut({ voitures: 20 }); j.ecrire(INI); jeu = true; t.mock.timers.tick(10000); assert.strictEqual(etat(), 'remplace');
    jeu = false; t.mock.timers.tick(70000); assert.strictEqual(j.lire(), INI);
  } finally { Game.isAcRunning = r; }
});
