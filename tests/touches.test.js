'use strict';
// Touches : globales ecrites pour de bon, categorie et voiture posees au lancement puis remises octet pour octet
const test = require('node:test');
const assert = require('node:assert');
const cp = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
process.env.F1E_NO_LAUNCH = '1';
const V = require('../app/lib/volant'), T = require('../app/lib/touches'), Game = require('../app/lib/game');

const INI = ['[HEADER]', 'INPUT_METHOD=WHEEL', '', '[CONTROLLERS]', 'CON0=Thrustmaster \xe9', 'PGUID0=B696044F-0000-0000-0000-504944564944', 'CON1=P\xe9dalier', 'PGUID1=11112222-0000', '',
  '[GEARUP]', 'JOY=0', 'BUTTON=1', 'KEY=-1', '', '[GEARDN]', 'JOY=0', 'BUTTON=0', '', '[DRS]', 'JOY=0', 'BUTTON=9 ; aile', 'KEY=0x44', 'XBOXBUTTON=B', 'BUTTON_MODIFICATOR=-1', '',
  '[TCUP]', 'JOY=0', 'BUTTON=13', '[TCDN]', 'JOY=0', 'BUTTON=14', '[GLANCEBACK]', 'JOY=0', 'BUTTON=-1', '__CM_POV=0', '__CM_POV_DIR=3', '', '[__EXT_CAR_KERS_OVERTAKE]', 'ENABLED=0', 'BUTTON=8', 'JOY=0', ''].join('\r\n');
const EXT = ['[TAB_ORDER]', 'TAB_1=ERS', '[KERS_OVERTAKE]', 'NAME=Overtake', 'LUA=1', 'ACTIVATION=1', '[BRAKE_BIAS]', 'NAME="Brake Bias"', 'LUA=1', 'DN=_DN', 'UP=_UP', 'ACTIVATION=0', '[BALANCE]', 'NAME=Truc rare', 'DN=DN', 'UP=UP', 'UP_LABEL=Avant',
  '[__EXT_LIGHT]', 'NAME=Lights', 'ACTIVATION=1', '[MAP]', 'NAME=Map', 'LUA=1', 'POS=12'].join('\n');
const ROUE = { vendeur: '044f', produit: 'b696' };
function pc(ini) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e-tch-')), f = path.join(d, 'cfg', 'controls.ini');
  fs.mkdirSync(path.dirname(f)); fs.writeFileSync(f, ini || INI, 'latin1');
  const ext = path.join(d, 'content', 'cars', 'rss', 'extension'); fs.mkdirSync(ext, { recursive: true }); fs.writeFileSync(path.join(ext, 'ext_car_controls.ini'), EXT);
  const v = (id, tags) => ({ id, name: id, brand: '', cls: 'race', tags, skins: { a: {} } }), S = { packs: [], content: { cars: { rss: v('rss', ['lmp2']), simple: v('simple', ['lmp2']), gt: v('gt', ['gt3']) } } };
  V.init({ data: d, docsAc: () => d, S }); T.init({ data: d, acRoot: () => d, S });
  return { d, lire: () => fs.readFileSync(f, 'latin1'), val: (s, k) => V.valeur(fs.readFileSync(f, 'latin1'), s, k) };
}
const trouve = (v, sect) => v.groupes.flatMap(g => g.actions).flatMap(a => a.touches).find(t => t.sects.includes(sect));

test('touches propres a une voiture : noms, sections, positions laissees de cote', () => {
  const a = T.actionsDuFichier(EXT);
  assert.deepStrictEqual(a.map(x => [x.nom, x.touches.map(t => t.sect + ' ' + t.t)]), [['Dépassement (KERS, ERS)', ['__EXT_CAR_KERS_OVERTAKE ']], ['Répartition de freinage', ['__EXT_CAR_BRAKE_BIAS_DN −', '__EXT_CAR_BRAKE_BIAS_UP +']], ['Répartition de freinage', ['BALANCEDN −', 'BALANCEUP Avant']], ['Lights', ['__EXT_LIGHT ']]]);
});

test('globale : ecrite pour de bon, le reste intact, copie de depart gardee', async () => {
  const j = pc();
  let v = await T.vue({});
  assert.deepStrictEqual(trouve(v, 'GLANCEBACK').touches.volant, { dev: 'b696044f', joy: 0, pov: 3 });
  assert.deepStrictEqual(trouve(v, 'gaby.f1e/Retour en arriere').touches, { clavier: { k: 0x4A } }, 'touche donnee par l\'appli');
  v = await T.enregistrer({ sect: 'GLANCEBACK', geste: 'poser', touche: { ...ROUE, b: 3 } });
  assert.deepStrictEqual(trouve(v, 'GLANCEBACK').touches.volant, { dev: 'b696044f', joy: 0, b: 3 });
  assert.strictEqual(j.lire(), INI.replace('BUTTON=-1\r\n__CM_POV=0', 'BUTTON=3\r\n__CM_POV=-1'));
  assert.strictEqual(fs.readFileSync(path.join(j.d, 'controls_avant_touches.ini'), 'latin1'), INI);
  v = await T.enregistrer({ sect: 'gaby.f1e/Retour en arriere', geste: 'poser', touche: { ...ROUE, pov: 1 } });
  assert.deepStrictEqual(trouve(v, 'gaby.f1e/Retour en arriere').touches, { volant: { dev: 'b696044f', joy: 0, pov: 1 }, clavier: { k: 0x4A } }, 'J reste');
  v = await T.enregistrer({ sect: 'gaby.f1e/Retour en arriere', geste: 'retirer' });
  assert.deepStrictEqual(trouve(v, 'gaby.f1e/Retour en arriere').touches, {});
  v = await T.enregistrer({ cat: 'toutes', sect: 'DRS', geste: 'poser', touche: { k: 0x51 } });
  assert.strictEqual(j.val('DRS', 'KEY'), '0x51'); assert.strictEqual(j.val('DRS', 'BUTTON'), '9'); assert.ok(!trouve(v, 'DRS').ici);
});

test('refus : manette, gachette, volant inconnu, action inconnue, jeu ouvert', async () => {
  const j = pc(), rate = (b, re) => assert.rejects(T.enregistrer(b), re);
  await rate({ sect: 'HANDBRAKE', geste: 'poser', touche: { x: 0 } }, /réglé pour le volant/);
  await rate({ sect: 'HANDBRAKE', geste: 'poser', touche: { vendeur: '1', produit: '2', b: 1 } }, /ne connaît pas/);
  await rate({ sect: 'STEER', geste: 'poser', touche: { k: 65 } }, /Action inconnue/);
  await rate({ sect: 'HANDBRAKE', geste: 'habituel' }, /Geste inconnu/);
  const r = Game.isAcRunning; Game.isAcRunning = () => true;
  try { await rate({ sect: 'HANDBRAKE', geste: 'poser', touche: { k: 65 } }, /Ferme d'abord/); } finally { Game.isAcRunning = r; }
  assert.strictEqual(j.lire(), INI);
  pc(INI.replace('WHEEL', 'X360'));
  await rate({ sect: 'HANDBRAKE', geste: 'poser', touche: { x: 6 } }, /gâchette/);
  assert.deepStrictEqual(trouve(await T.enregistrer({ sect: 'HANDBRAKE', geste: 'poser', touche: { x: 2 } }), 'HANDBRAKE').touches, { manette: { x: 'X' } });
});

test('categorie puis voiture : posees au lancement, remises apres, meme sans profil de volant', async () => {
  const j = pc();
  await T.enregistrer({ cat: 'LMP2', sect: 'DRS', geste: 'poser', touche: { ...ROUE, b: 5 } });
  await T.enregistrer({ cat: 'LMP2', sect: '__EXT_CAR_KERS_OVERTAKE', geste: 'poser', touche: { ...ROUE, b: 6 } });
  await T.enregistrer({ car: 'rss', sect: '__EXT_CAR_BRAKE_BIAS_UP', geste: 'poser', touche: { ...ROUE, pov: 1 } });
  await T.enregistrer({ car: 'rss', sect: '__EXT_CAR_KERS_OVERTAKE', geste: 'poser', touche: { ...ROUE, b: 7 } });
  assert.strictEqual(j.lire(), INI, 'rien avant le lancement');
  const v = trouve(await T.vue({ car: 'rss' }), '__EXT_CAR_KERS_OVERTAKE'); assert.deepStrictEqual([v.touches.volant.b, v.de, v.ici], [7, 'voiture', true]);
  assert.deepStrictEqual((({ de, ici }) => [de, ici])(trouve(await T.vue({ car: 'simple' }), 'DRS')), ['categorie', false]);
  V.debut({ car: 'gt' }); assert.strictEqual(j.lire(), INI);
  V.debut({ car: 'rss' });
  assert.deepStrictEqual([j.val('DRS', 'BUTTON'), j.val('__EXT_CAR_KERS_OVERTAKE', 'BUTTON'), j.val('__EXT_CAR_KERS_OVERTAKE', 'ENABLED'), j.val('__EXT_CAR_BRAKE_BIAS_UP', '__CM_POV_DIR')], ['5', '7', '1', '1']);
  assert.strictEqual(trouve(await T.vue({ cat: 'toutes' }), 'DRS').touches.volant.b, 9, 'la page montre la touche du joueur');
  await assert.rejects(T.enregistrer({ sect: 'HANDBRAKE', geste: 'poser', touche: { k: 65 } }), /en train de se lancer/);
  V.annuler(); assert.strictEqual(j.lire(), INI);
  V.debut({ car: 'simple' }); assert.strictEqual(j.val('__EXT_CAR_KERS_OVERTAKE', 'BUTTON'), '6'); V.annuler();
  // changer la touche globale juste apres une course : la derniere remise du launcher n'y touche plus
  await T.enregistrer({ cat: 'toutes', sect: 'DRS', geste: 'poser', touche: { ...ROUE, b: 5 } });
  V.demarrage(); assert.strictEqual(j.val('DRS', 'BUTTON'), '5');
  assert.ok(!trouve(await T.enregistrer({ cat: 'LMP2', sect: 'DRS', geste: 'habituel' }), 'DRS').ici);
});

test('avec un profil de volant, les deux se posent et s\'en vont ensemble ; a la manette, seul le clavier compte', async () => {
  let j = pc(INI + '[STEER]\r\nFF_GAIN=0.80\r\n'); const avant = j.lire();
  V.enregistrer('GT3', { force: 120 }); await T.enregistrer({ cat: 'GT3', sect: 'DRS', geste: 'retirer' });
  V.debut({ car: 'gt' }); assert.deepStrictEqual([j.val('STEER', 'FF_GAIN'), j.val('DRS', 'BUTTON'), j.val('DRS', 'KEY')], ['0.96', '-1', '-1']);
  assert.strictEqual(V.dernier().touches, 'applique');
  V.annuler(); assert.strictEqual(j.lire(), avant);
  fs.writeFileSync(path.join(j.d, 'cfg', 'controls.ini'), avant.replace('WHEEL', 'X360'), 'latin1');
  V.debut({ car: 'gt' }); assert.deepStrictEqual([j.val('STEER', 'FF_GAIN'), j.val('DRS', 'BUTTON'), j.val('DRS', 'KEY')], ['0.80', '9', '-1']); assert.strictEqual(V.dernier().etat, 'manette');
  V.annuler(); assert.strictEqual(j.lire(), avant.replace('WHEEL', 'X360'));
});

test('dessin des boutons : palettes et molettes reconnues, choix du joueur garde, transmis au jeu', async () => {
  pc();
  const f = T.formes().b696044f;
  assert.deepStrictEqual([f[0], f[1], f[13], f[14], f[15], f[16], f[9]], ['palette-g', 'palette-d', 'molette-plus', 'molette-moins', 'molette-moins', 'molette-plus', undefined]);
  T.dessiner('b696044f', 9, 'palette-d'); T.dessiner('b696044f', 0, 'rond');
  assert.match(T.formesIni(), /(^|,)0:9:palette-d(,|$)/); assert.match(T.formesIni(), /(^|,)0:0:rond(,|$)/);
  T.dessiner('b696044f', 0, null); assert.strictEqual(T.formes().b696044f[0], 'palette-g');
  assert.throws(() => T.dessiner('b696044f', 9, 'x'), /inconnu/);
});

test('page rangee par importance, une seule ligne par fonction, changee partout a la fois', async () => {
  const j = pc();
  const v = await T.vue({}), noms = id => v.groupes.filter(g => g.id === id).flatMap(g => g.actions).map(a => a.nom);
  assert.deepStrictEqual(noms('base').slice(0, 4), ['Changer de rapport', 'DRS, aile mobile', 'Dépassement (KERS, ERS)', 'Répartition de freinage']);
  assert.ok(noms('base').length <= 12 && noms('importantes').length <= 12 && noms('importantes').includes('Antipatinage (TC)'));
  const tous = v.groupes.flatMap(g => g.actions).map(a => a.nom); assert.strictEqual(new Set(tous).size, tous.length, 'aucun doublon');
  assert.deepStrictEqual(trouve(v, 'KERS').sects, ['KERS', '__EXT_CAR_KERS_OVERTAKE']); assert.strictEqual(trouve(v, 'KERS').touches.volant.b, 8, 'touche trouvee sous l\'autre nom');
  await T.enregistrer({ sect: 'KERS', geste: 'poser', touche: { ...ROUE, b: 4 } });
  assert.deepStrictEqual([j.val('KERS', 'BUTTON'), j.val('__EXT_CAR_KERS_OVERTAKE', 'BUTTON')], ['4', '4']);
  // deux reglages d'une meme voiture restent deux lignes, partout
  for (const q of [{ car: 'rss' }, { cat: 'LMP2' }]) { const w = await T.vue(q); assert.ok(!trouve(w, 'BALANCEDN').sects.includes('__EXT_CAR_BRAKE_BIAS_DN')); assert.ok(trouve(w, '__EXT_CAR_BRAKE_BIAS_DN')); }
});

test('deuxieme fonction : un bouton maintenu et une molette, puis retour a une touche simple', async () => {
  const j = pc();
  const v = await T.enregistrer({ sect: 'gaby.f1e/Musique plus fort', geste: 'poser', touche: { ...ROUE, b: 13, avec: 11 } });
  assert.deepStrictEqual(trouve(v, 'gaby.f1e/Musique plus fort').touches.volant, { dev: 'b696044f', joy: 0, b: 13, avec: 11 });
  const lit = (...k) => k.map(x => j.val('gaby.f1e/Musique plus fort', x));
  assert.deepStrictEqual(lit('BUTTON', 'JOY', 'BUTTON_MODIFICATOR', 'JOY_MODIFICATOR'), ['13', '0', '11', '0']);
  assert.deepStrictEqual([j.val('TCUP', 'BUTTON'), trouve(v, 'TCUP').touches.volant.avec], ['13', undefined], 'la molette seule garde sa fonction');
  await T.enregistrer({ sect: 'gaby.f1e/Musique plus fort', geste: 'poser', touche: { ...ROUE, b: 2 } });
  assert.deepStrictEqual(lit('BUTTON', 'BUTTON_MODIFICATOR', 'JOY_MODIFICATOR'), ['2', '-1', '-1']);
  // la molette lue avant le bouton : c'est quand meme le bouton qu'on tient
  assert.deepStrictEqual(trouve(await T.enregistrer({ sect: 'gaby.f1e/Musique suivante', geste: 'poser', touche: { ...ROUE, b: 5, avec: 13 } }), 'gaby.f1e/Musique suivante').touches.volant, { dev: 'b696044f', joy: 0, b: 13, avec: 5 });
  await assert.rejects(T.enregistrer({ sect: 'DRS', geste: 'poser', touche: { ...ROUE, pov: 1, avec: 11 } }), /croix/);
  await assert.rejects(T.enregistrer({ sect: 'DRS', geste: 'poser', touche: { ...ROUE, b: 11, avec: 11 } }), /non reconnue/);
  // pour une seule voiture : posee au lancement, retiree apres
  const avant = j.lire(); await T.enregistrer({ car: 'rss', sect: 'DRS', geste: 'poser', touche: { ...ROUE, b: 14, avec: 11 } });
  V.debut({ car: 'rss' }); assert.deepStrictEqual([j.val('DRS', 'BUTTON'), j.val('DRS', 'BUTTON_MODIFICATOR')], ['14', '11']);
  V.annuler(); assert.strictEqual(j.lire(), avant);
});

test('page Touches : un bouton seul compte au relachement, tenu avec un autre il donne une deuxieme fonction', () => {
  const vm = require('vm'), src = fs.readFileSync(path.join(__dirname, '../app/ui/js/socle/son-et-manette.js'), 'utf8');
  const noeud = () => ({ dataset: {}, classList: { add() {}, remove() {}, toggle() {} } }), images = [];
  const gp = { index: 0, id: 'T300 (Vendor: 044f Product: b696)', mapping: '', connected: true, buttons: Array.from({ length: 25 }, () => ({ pressed: false })), axes: [0, 0, 0, 0, 0, 0, 0, 0, 0, 1.28] };
  const c = { window: { addEventListener() {} }, document: { addEventListener() {}, hasFocus: () => true, hidden: false, body: noeud() }, navigator: { getGamepads: () => [gp] }, performance: { now: () => 0 }, setInterval() {}, setTimeout() {}, clearTimeout() {}, requestAnimationFrame: f => images.push(f), console };
  c.PAD = vm.runInNewContext(src + ';PAD', c);
  const image = () => { const l = images.splice(0); l.forEach(f => f(0)); }, b = (i, on) => { gp.buttons[i].pressed = on; image(); };
  const essai = fn => { const vus = [], tenus = []; c.PAD.capture(r => vus.push(r), t => tenus.push(t.b)); image(); fn(vus, tenus); for (const x of gp.buttons) x.pressed = false; gp.axes[9] = 1.28; image(); image(); return JSON.parse(JSON.stringify([vus, tenus])); };
  const id = { vendeur: '044f', produit: 'b696' };
  assert.deepStrictEqual(essai(v => { b(13, true); assert.strictEqual(v.length, 0); b(13, false); }), [[{ ...id, b: 13 }], [13]]);
  assert.deepStrictEqual(essai(() => { b(11, true); b(13, true); b(13, false); b(11, false); }), [[{ ...id, b: 13, avec: 11 }], [11]]);
  assert.deepStrictEqual(essai(() => { b(11, true); gp.axes[9] = -1; image(); }), [[{ ...id, pov: 1, avec: 11 }], [11]]);
  assert.deepStrictEqual(essai(() => { gp.axes[9] = -1; image(); }), [[{ ...id, pov: 1 }], []]);
});

test('a quoi sert chaque bouton : toutes les voitures, touches d\'une categorie, bouton maintenu, commande inconnue', async () => {
  pc(INI + '[TRUC]\r\nJOY=0\r\nBUTTON=21\r\n');
  await T.enregistrer({ cat: 'LMP2', sect: 'DRS', geste: 'poser', touche: { ...ROUE, b: 5 } });
  await T.enregistrer({ sect: 'gaby.f1e/Musique plus fort', geste: 'poser', touche: { ...ROUE, b: 13, avec: 11 } });
  const noms = (v, b, avec) => (v.occupes.find(o => o.dev === 'b696044f' && o.b === b && o.avec === avec) || { noms: [] }).noms, v = await T.vue({});
  assert.deepStrictEqual([noms(v, 9), noms(v, 5), noms(v, 13), noms(v, 13, 11), noms(v, 21), noms(v, 2)], [['DRS, aile mobile'], ['DRS, aile mobile (LMP2)'], ['Antipatinage (TC) +'], ['Son de la musique +'], ['Autre commande du jeu'], []]);
  const w = await T.vue({ cat: 'LMP2' }); assert.deepStrictEqual([noms(w, 9), noms(w, 5)], [[], ['DRS, aile mobile']]);
});

test('bouton maintenu et molette en jeu : une seule fonction part', t => {
  const py = process.platform === 'win32' ? 'python' : 'python3';
  if (cp.spawnSync(py, ['-c', 'import lupa.luajit21']).status !== 0) return t.skip('python + lupa absents (pip install lupa)');
  const r = cp.spawnSync(py, [path.join(__dirname, 'lua', 'molettes_test.py')], { encoding: 'utf8', env: Object.assign({}, process.env, { PYTHONIOENCODING: 'utf-8' }) });
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
});

test('symboles dans le jeu', t => {
  const py = process.platform === 'win32' ? 'python' : 'python3';
  if (cp.spawnSync(py, ['-c', 'import lupa.luajit21']).status !== 0) return t.skip('python + lupa absents (pip install lupa)');
  const r = cp.spawnSync(py, [path.join(__dirname, 'lua', 'symboles_test.py')], { encoding: 'utf8', env: Object.assign({}, process.env, { PYTHONIOENCODING: 'utf-8' }) });
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
});
