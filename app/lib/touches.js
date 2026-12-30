'use strict';
// Touches du jeu : les actions utiles d'Assetto Corsa, de CSP et du launcher, la touche de chacune, et le dessin des boutons du volant.
// Trois portees. « globale » : ecrite pour de bon dans controls.ini, comme dans Content Manager. « categorie » et « voiture » : gardees ici, posees par
// volant.js au lancement et remises apres la course ; la voiture passe devant la categorie, qui passe devant la globale.
// data/touches.json : { categories: { f1: { DRS: { volant: <touche> } } }, voitures: { <id>: {...} }, formes: { '<appareil>': { <bouton>: <dessin> } } }
// Une touche : { dev, joy, b } bouton du volant, avec { avec } = bouton a garder enfonce en meme temps (« S1 + molette » : une deuxieme fonction, sans declencher la premiere), { dev, joy, pov } croix (0 gauche, 1 haut, 2 droite, 3 bas), { k } clavier (code Windows), { x } manette, 'aucune'.
const fs = require('fs');
const path = require('path');
const U = require('./util');
const V = require('./volant');
const { GLOBALES, COURANTES, FAMILLES, LIBELLES, ACCESSOIRES, DE_BASE, IMPORTANTES, THEMES } = require('./donnees/touches');

const SUPPORTS = ['volant', 'manette', 'clavier'];
const FORMES = ['rond', 'palette-g', 'palette-d', 'molette-moins', 'molette-plus'];
const MANETTE = ['A', 'B', 'X', 'Y', 'LSHOULDER', 'RSHOULDER', null, null, 'BACK', 'START', 'LTHUMB_PRESS', 'RTHUMB_PRESS', 'DPAD_UP', 'DPAD_DOWN', 'DPAD_LEFT', 'DPAD_RIGHT']; // ordre des boutons dans le navigateur

let O = null; // { data, acRoot: () => dossier, S }
function init(o) { O = o; }
const fichier = () => path.join(O.data, 'touches.json');
const lire = () => Object.assign({ categories: {}, voitures: {}, formes: {} }, U.readJson(fichier(), {}));
const CP = () => require('./v2/course-perso');

// ---- controls.ini
const entier = s => { const n = s == null || s === '' ? NaN : Number(s); return Number.isInteger(n) ? n : -1; };
function appareils(txt) { // [{ joy, nom, dev }] ; dev : produit puis fabricant, debut de l'identifiant DirectInput
  const out = [];
  for (let j = 0; j < 16; j++) { const nom = V.valeur(txt, 'CONTROLLERS', 'CON' + j); if (nom != null) out.push({ joy: j, nom, dev: String(V.valeur(txt, 'CONTROLLERS', 'PGUID' + j) || '').slice(0, 8).toLowerCase() }); }
  return out;
}
const methode = txt => ({ X360: 'manette', KEYBOARD: 'clavier' })[V.valeur(txt, 'HEADER', 'INPUT_METHOD')] || 'volant';
// touches d'une action telles que le jeu les lit
function lues(txt, sect) {
  const v = k => V.valeur(txt, sect, k), o = {}, joy = Math.max(0, entier(v('JOY'))), b = entier(v('BUTTON'));
  const dev = (appareils(txt).find(a => a.joy === joy) || {}).dev || '';
  if (b >= 0) { o.volant = { dev, joy, b }; const m = entier(v('BUTTON_MODIFICATOR')); if (m >= 0) o.volant.avec = m; }
  else if (entier(v('__CM_POV')) >= 0) o.volant = { dev, joy, pov: Math.max(0, entier(v('__CM_POV_DIR'))) };
  const k = entier(v('KEY')); if (k > 0) o.clavier = { k };
  const x = v('XBOXBUTTON'); if (x && MANETTE.includes(x)) o.manette = { x };
  return o;
}
// lignes a ecrire pour donner une touche a une action : [{ sect, key, v }]
function lignes(txt, a, support, t) {
  const out = [], sect = a.sect, neuve = !V.section(txt, sect), put = (key, v) => { if (V.valeur(txt, sect, key) !== v) out.push({ sect, key, v }); };
  const efface = (key, v) => { const l = V.valeur(txt, sect, key); if (l != null && l !== '' && l !== v) put(key, v); };
  const vide = t === 'aucune';
  if (support === 'volant') {
    if (vide || t.pov != null) put('BUTTON', '-1'); else put('BUTTON', String(t.b));
    if (vide || t.pov == null) efface('__CM_POV', '-1'); else { put('__CM_POV', '0'); put('__CM_POV_DIR', String(t.pov)); }
    const d = !vide && t.dev && appareils(txt).find(x => x.dev === t.dev), joy = String(d ? d.joy : (!vide && t.joy) || 0); // le volant peut avoir change de numero
    if (!vide && t.avec != null) { put('BUTTON_MODIFICATOR', String(t.avec)); put('JOY_MODIFICATOR', joy); } else { efface('BUTTON_MODIFICATOR', '-1'); efface('JOY_MODIFICATOR', '-1'); }
    if (!vide) put('JOY', joy);
  } else if (support === 'clavier') { put('KEY', vide ? '-1' : '0x' + t.k.toString(16).toUpperCase()); efface('KEY_MODIFICATOR', '-1'); }
  else put('XBOXBUTTON', vide ? '' : t.x);
  if (out.length) {
    if (neuve && a.defaut && support !== 'clavier') put('KEY', '0x' + a.defaut.toString(16).toUpperCase()); // la section ecrite remplace la touche d'origine
    if (V.valeur(txt, sect, 'ENABLED') === '0') put('ENABLED', '1');
  }
  return out;
}

// ---- actions d'une voiture : extension/ext_car_controls.ini, comme l'appli « Controls » de CSP
const PAR_ALIAS = Object.fromEntries(Object.entries(FAMILLES).flatMap(([k, l]) => l.map(x => [x, k])));
// meme fonction, meme cle, quelle que soit la voiture : « __EXT_CAR_DiffEntry_UP » et « __EXT_CAR_DIFF_ENTRY_UP »
function cle(a) {
  const s = a.touches[0].sect;
  if (/[/ ]/.test(s)) return s; // nos fonctions
  const k = brute(a);
  return PAR_ALIAS[k] || k;
}
function brute(a) {
  let k = a.touches[0].sect.replace(/^__EXT_(CAR_)?/, '');
  if (a.touches.length > 1) k = k.replace(/_?(DN|UP|DOWN|LESS|MORE|DECREASE|INCREASE)$/, '');
  return k.replace(/_/g, '').toUpperCase();
}
const NOM_DE = Object.fromEntries(GLOBALES.flatMap(g => g.actions).concat(COURANTES).map(a => [cle(a), a]));
function nommer(a) { // action d'un fichier de voiture : cle et nom francais ; un nom inconnu reste tel quel
  const acc = a.touches[0].sect.startsWith('__EXT_LIGHT_') || a.touches[0].sect === '__EXT_HAZARDS' ? ACCESSOIRES[a.nom.toLowerCase()] : null;
  const k = acc ? acc[0] : cle(a);
  return Object.assign(a, { cle: k, brut: a.nom, nom: (acc && acc[1]) || (NOM_DE[k] || {}).nom || LIBELLES[k] || a.nom });
}
const SIGNES = { less: '−', lower: '−', earlier: '−', more: '+', higher: '+', later: '+' };
const signe = (l, d) => { const x = (l || d).trim(); return SIGNES[x.toLowerCase()] || x; };
function actionsDuFichier(txt) {
  const out = [];
  for (const [bind, s] of Object.entries(sectionsIni(txt))) {
    if (bind === 'TAB_ORDER' || !s.NAME) continue;
    const id = bind.startsWith('__EXT_') ? bind : s.LUA === '1' ? '__EXT_CAR_' + bind : bind;
    const on = x => x != null && x !== '' && x !== '0';
    const enfant = x => (x.startsWith('__EXT_') || x.startsWith(bind) ? x : bind.startsWith('__EXT_LIGHT_') ? '__EXT_LIGHT_' + x : id + x);
    const touches = [];
    const cote = x => (/(^|_)LEFT$/.test(x) ? '◂' : /(^|_)RIGHT$/.test(x) ? '▸' : null);
    if (on(s.DN)) touches.push({ sect: enfant(s.DN), t: cote(s.DN) || signe(s.DN_LABEL, '−') });
    if (on(s.UP)) touches.push({ sect: enfant(s.UP), t: cote(s.UP) || signe(s.UP_LABEL, '+') });
    if (touches.length === 2 && touches[0].t === '▸') touches.reverse();
    if (on(s.ACTIVATION) || (!touches.length && !on(s.POS))) touches.push({ sect: id, t: '' });
    if (touches.length) out.push(nommer({ id, nom: s.NAME, touches }));
  }
  return out;
}
function sectionsIni(txt) {
  const o = {}; let s = null;
  for (const l of txt.split(/\r?\n/)) {
    const m = /^\s*\[([^\]]+)\]/.exec(l); if (m) { s = o[m[1]] = o[m[1]] || {}; continue; }
    const k = s && /^\s*([^=;]+?)\s*=\s*([^;]*?)\s*(?:;.*)?$/.exec(l); if (k) s[k[1]] = k[2].replace(/^(["'])(.*)\1$/, '$2');
  }
  return o;
}
let memoire = { contenu: null, voitures: {} }; // relu quand le contenu du jeu est relu
const contenu = () => (O.S.content || {}).cars || {};
async function charger() { // des centaines de voitures, sur un disque parfois lent : lues sans figer le moteur
  if (memoire.contenu === O.S.content) return;
  const c = O.S.content, voitures = {};
  await Promise.all(Object.keys(contenu()).map(async car => {
    try { const l = actionsDuFichier(await fs.promises.readFile(path.join(O.acRoot() || '', 'content', 'cars', car, 'extension', 'ext_car_controls.ini'), 'utf8')); if (l.length) voitures[car] = l; } catch (e) { /* pas de fichier */ }
  }));
  // deux fonctions d'une meme voiture ne partagent jamais une ligne : sinon les changer leur donnerait la meme touche
  const seules = new Set(), rang = a => (NOM_DE[a.cle] && a.touches[0].sect === NOM_DE[a.cle].touches[0].sect ? 0 : brute(a) === a.cle ? 1 : 2);
  for (const l of Object.values(voitures)) {
    const par = {}; for (const a of l) (par[a.cle] = par[a.cle] || []).push(a);
    for (const g of Object.values(par)) if (g.length > 1) for (const a of g.sort((x, y) => rang(x) - rang(y)).slice(1)) seules.add(a.touches[0].sect);
  }
  for (const l of Object.values(voitures)) for (const a of l) if (seules.has(a.touches[0].sect)) { const k = brute(a); a.cle = k === a.cle ? a.touches[0].sect : k; a.nom = LIBELLES[k] && LIBELLES[k] !== a.nom ? LIBELLES[k] : a.brut; }
  memoire = { contenu: c, voitures };
}
const actionsPropres = car => memoire.voitures[car] || null; // null : la voiture n'a pas de touches a elle
// Une ligne par fonction, pour toutes ces voitures ; chaque touche garde les sections de toutes ({ sects }), la plus courante d'abord.
// tout : aussi les fonctions que moins de 5 voitures ont
function reunir(cars, tout) {
  const lignes = new Map();
  const ajoute = (a, n) => {
    const k = (a.cle || cle(a)) + '/' + a.touches.length;
    let e = lignes.get(k);
    if (!e) lignes.set(k, e = { id: a.cle || cle(a), nom: a.nom, aide: a.aide, n: 0, touches: a.touches.map(t => ({ t: t.t, sects: new Map() })) });
    e.n += n;
    a.touches.forEach((t, i) => e.touches[i].sects.set(t.sect, (e.touches[i].sects.get(t.sect) || 0) + n));
  };
  for (const g of GLOBALES) for (const a of g.actions) ajoute(a, 1e6);
  const sans = cars.filter(c => !actionsPropres(c)).length;
  if (sans) for (const a of COURANTES) ajoute(a, sans);
  for (const c of cars) for (const a of actionsPropres(c) || []) ajoute(a, 1);
  return [...lignes.values()].filter(e => tout || e.n >= 5 || NOM_DE[e.id] || DE_BASE.includes(e.id) || IMPORTANTES.includes(e.id)).sort((x, y) => y.n - x.n)
    .map(e => ({ id: e.id, nom: e.nom, aide: e.aide, touches: e.touches.map(t => ({ t: t.t, sects: [...t.sects].sort((x, y) => y[1] - x[1]).map(x => x[0]) })) }));
}
// les trois niveaux de la page
function niveaux(l) {
  const range = ids => ids.map(id => l.find(a => a.id === id)).filter(Boolean), reste = l.filter(a => !DE_BASE.includes(a.id) && !IMPORTANTES.includes(a.id));
  const theme = a => (THEMES.find(([, re]) => re.test(a.id)) || ['Réglages de la voiture'])[0];
  return [{ id: 'base', titre: 'De base', actions: range(DE_BASE) }, { id: 'importantes', titre: 'Importantes', actions: range(IMPORTANTES) }]
    .concat(['Réglages de la voiture', 'Feux et écran', 'Menus et équipier', 'Musique', 'Jeu'].map(t => ({ id: 'utiles', titre: t, actions: reste.filter(a => theme(a) === t) })).filter(g => g.actions.length));
}
function groupes() { // { categorie: [voitures] }
  const g = V.groupes(), o = {};
  for (const id of Object.keys(contenu())) (o[g(id)] = o[g(id)] || []).push(id);
  return o;
}

// ---- au lancement (volant.js) : changements a poser puis a remettre
function changements(txt, car, cat) {
  if (!O) return [];
  const d = lire(), veut = {}, m = methode(txt);
  for (const src of [d.categories[cat], d.voitures[car]]) for (const [sect, par] of Object.entries(src || {})) veut[sect] = Object.assign({}, veut[sect], par);
  const out = [];
  for (const [sect, par] of Object.entries(veut)) {
    const neuve = !V.section(txt, sect), a = action(sect);
    let t = txt;
    for (const s of SUPPORTS) if (par[s] && (s === 'clavier' || s === m)) for (const l of lignes(t, a, s, par[s])) {
      const deja = out.find(c => c.sect === l.sect && c.key === l.key);
      if (deja) deja.partie = l.v; else out.push(Object.assign({ sect, key: l.key, base: V.valeur(txt, sect, l.key), partie: l.v, touche: true }, neuve ? { neuve: true } : {}));
      t = V.poser(t, l.sect, l.key, l.v);
    }
  }
  return out;
}
const action = sect => GLOBALES.flatMap(g => g.actions).flatMap(a => a.touches).find(t => t.sect === sect) || { sect };

// ---- dessin des boutons : choisi par le joueur, sinon devine d'apres ce que le bouton commande
function devine(txt) { // { '<appareil>': { <bouton>: dessin } }
  const o = {}, met = (t, f) => { if (t && t.b != null) { const d = o[t.dev] = o[t.dev] || {}; if (!d[t.b]) d[t.b] = f; } };
  met(lues(txt, 'GEARDN').volant, 'palette-g'); met(lues(txt, 'GEARUP').volant, 'palette-d');
  // SF1000 : 14 a 21, 24 et 25 sont ses molettes (manuel Thrustmaster) ; le sens vient des reglages - et + ci-dessous, sinon l'ordre des numeros
  const paires = COURANTES.concat(Object.values(memoire.voitures).flat()).filter(a => a.touches.length >= 2).map(a => a.touches.slice(0, 2).map(t => lues(txt, t.sect).volant));
  for (const [moins, plus] of paires) if (moins && plus && moins.dev === plus.dev && Math.abs(moins.b - plus.b) === 1) { met(moins, 'molette-moins'); met(plus, 'molette-plus'); }
  for (const a of appareils(txt)) if (a.dev === 'b696044f') for (const b of [13, 15, 17, 19, 23]) { met({ dev: a.dev, b }, 'molette-moins'); met({ dev: a.dev, b: b + 1 }, 'molette-plus'); }
  return o;
}
function formes() {
  try {
    const o = devine(V.duJoueur());
    for (const [dev, f] of Object.entries(lire().formes)) o[dev] = Object.assign({}, o[dev], f);
    return o;
  } catch (e) { return {}; }
}
// pour l'appli du jeu : « 0:1:palette-d,... » (numero du volant dans controls.ini, bouton, dessin)
function formesIni() {
  if (!O) return '';
  try { const f = formes(); return appareils(V.duJoueur()).flatMap(a => Object.entries(f[a.dev] || {}).map(([b, d]) => [a.joy, b, d].join(':'))).join(','); } catch (e) { return ''; }
}

// ---- page « Touches »
const portee = p => (p && p.car ? ['voitures', p.car] : p && p.cat && p.cat !== 'toutes' ? ['categories', p.cat] : null);
async function vue(p) {
  p = p || {};
  await charger();
  const txt = V.duJoueur(), d = lire(), G = groupes(), m = methode(txt), ou = portee(p);
  if (p.car && !contenu()[p.car]) throw new Error('Voiture introuvable');
  const cat = p.car ? V.groupes()(p.car) : p.cat;
  const groups = niveaux(p.car ? reunir([p.car], true) : p.cat && p.cat !== 'toutes' ? reunir(G[p.cat] || [], true) : reunir(Object.keys(contenu()), false));
  const une = sect => {
    const base = lues(txt, sect), def = action(sect).defaut;
    if (def && !V.section(txt, sect)) base.clavier = { k: def };
    const c = ou && cat && (d.categories[cat] || {})[sect], v = ou && p.car && (d.voitures[p.car] || {})[sect], o = Object.assign({}, base, c, v);
    for (const s of SUPPORTS) if (o[s] === 'aucune' || (s !== 'clavier' && s !== m)) delete o[s];
    return { touches: o, de: v ? 'voiture' : c ? 'categorie' : null, ici: !!(p.car ? v : ou && c) };
  };
  const touche = t => { // plusieurs noms dans le jeu, une seule case : on montre la premiere qui a une touche
    const l = t.sects.map(une), x = l.find(y => Object.keys(y.touches).length) || l[0], pose = l.filter(y => Object.keys(y.touches).length);
    return Object.assign({ sect: t.sects[0], sects: t.sects, t: t.t, varie: pose.some(y => JSON.stringify(y.touches) !== JSON.stringify(x.touches)) }, x, { ici: l.some(y => y.ici) });
  };
  const g = O.S.content ? CP().GROUPS : [], posees = groups.map(x => ({ id: x.id, titre: x.titre, actions: x.actions.map(a => ({ id: a.id, nom: a.nom, aide: a.aide, touches: a.touches.map(touche) })) }));
  return { ok: !!txt, methode: m, appareils: appareils(txt), formes: formes(), portee: { cat: p.cat || null, car: p.car || null, nom: p.car ? contenu()[p.car].name : null, propres: p.car ? !!actionsPropres(p.car) : null, de: cat || null },
    groupes: posees, occupes: occupes(txt, d, ou ? posees.flatMap(x => x.actions) : reunir(Object.keys(contenu()), true), !ou, g),
    categories: g.filter(x => G[x.id] || d.categories[x.id]).map(x => ({ id: x.id, label: x.label, color: x.color, regle: Object.keys(d.categories[x.id] || {}).length })), dernier: V.dernier() };
}
// a quoi sert chaque bouton du volant : [{ dev, b | pov, avec, noms }]. actions : les lignes de la page ; pour toutes les voitures, on ajoute les
// fonctions rares, les touches propres a une categorie ou a une voiture, et ce que la page ne connait pas.
function occupes(txt, d, actions, partout, categories) {
  const out = {}, vus = new Set();
  const note = (t, nom) => { if (!t || t === 'aucune') return; const k = [t.dev, t.b, t.pov, t.avec].join('/'), e = out[k] || (out[k] = Object.assign({}, t, { noms: [] })); if (!e.noms.includes(nom)) e.noms.push(nom); };
  const nom = (a, t) => a.nom + (t.t ? ' ' + t.t : ''), parSect = {};
  for (const a of actions) for (const t of a.touches) { for (const s of t.sects) { vus.add(s); parSect[s] = parSect[s] || nom(a, t); } if (!partout) note(t.touches && t.touches.volant, nom(a, t)); }
  if (partout) {
    for (const a of actions) for (const t of a.touches) for (const s of t.sects) note(lues(txt, s).volant, nom(a, t));
    for (const [genre, de] of [['categories', id => (categories.find(c => c.id === id) || {}).label], ['voitures', id => (contenu()[id] || {}).name]])
      for (const [id, l] of Object.entries(d[genre])) for (const [s, t] of Object.entries(l)) if (de(id)) note(t.volant, (parSect[s] || 'Autre commande') + ' (' + de(id) + ')');
  }
  if (partout) for (const s of Object.keys(sectionsIni(txt))) if (!vus.has(s)) note(lues(txt, s).volant, 'Autre commande du jeu');
  return Object.values(out);
}
async function voitures() {
  await charger();
  const g = V.groupes(), d = lire();
  return { voitures: Object.values(contenu()).map(c => ({ id: c.id, nom: c.name, cat: g(c.id), skin: Object.keys(c.skins || {})[0] || '', propres: !!actionsPropres(c.id), regle: Object.keys(d.voitures[c.id] || {}).length }))
    .sort((a, b) => (b.regle > 0) - (a.regle > 0) || b.propres - a.propres || a.nom.localeCompare(b.nom, 'fr')) };
}
// ce que le navigateur a vu : { k } | { vendeur, produit, b | pov, avec } | { x: numero }
function traduire(txt, t) {
  if (t && Number.isInteger(t.k) && t.k > 7 && t.k < 255) return ['clavier', { k: t.k }];
  const m = methode(txt);
  if (t && t.x != null) {
    if (m !== 'manette') throw new Error('Le jeu est réglé pour le ' + m + ', pas pour la manette. Change-le dans Content Manager.');
    if (!MANETTE[t.x]) throw new Error('Le jeu ne sait pas utiliser une gâchette comme bouton. Prends une autre touche.');
    return ['manette', { x: MANETTE[t.x] }];
  }
  if (!t || !(Number.isInteger(t.b) && t.b >= 0 && t.b < 128) && !(Number.isInteger(t.pov) && t.pov >= 0 && t.pov < 4)) throw new Error('Touche non reconnue');
  if (m !== 'volant') throw new Error('Le jeu est réglé pour ' + (m === 'manette' ? 'la manette' : 'le clavier') + ', pas pour le volant. Change-le dans Content Manager.');
  if (t.avec != null && t.pov != null) throw new Error('La croix ne marche pas avec un bouton maintenu. Prends une molette ou un autre bouton.');
  if (t.avec != null && !(Number.isInteger(t.avec) && t.avec >= 0 && t.avec < 128 && t.avec !== t.b)) throw new Error('Touche non reconnue');
  const dev = (String(t.produit || '') + String(t.vendeur || '')).toLowerCase(), a = appareils(txt).find(x => x.dev === dev);
  if (!a) throw new Error('Le jeu ne connaît pas encore ce volant. Règle-le une fois dans Content Manager.');
  if (t.avec != null) { const f = formes()[dev] || {}, mol = b => /^molette/.test(f[b] || ''); if (mol(t.avec) && !mol(t.b)) t = Object.assign({}, t, { b: t.avec, avec: t.b }); } // la molette a parle avant le bouton : c'est toujours lui qu'on tient
  return ['volant', Object.assign({ dev, joy: a.joy }, t.pov != null ? { pov: t.pov } : { b: t.b }, t.avec != null ? { avec: t.avec } : {})];
}
// b : { cat, car, sect, geste: 'poser' | 'retirer' | 'habituel', touche }
async function enregistrer(b) {
  const ou = portee(b), txt = V.duJoueur(), sect = String(b.sect || '');
  const t0 = (await vue(b)).groupes.flatMap(g => g.actions).flatMap(a => a.touches).find(t => t.sects.includes(sect));
  if (!t0) throw new Error('Action inconnue');
  if (!txt) throw new Error('Les commandes du jeu sont introuvables. Règle une fois ton volant dans Content Manager.');
  const m = methode(txt), par = {};
  if (b.geste === 'retirer') { par.clavier = 'aucune'; if (m !== 'clavier') par[m] = 'aucune'; }
  else if (b.geste === 'poser') { const [s, t] = traduire(txt, b.touche); par[s] = t; }
  else if (!(b.geste === 'habituel' && ou)) throw new Error('Geste inconnu');
  if (!ou) V.modifier(lu => { const out = []; let t = lu; for (const x of t0.sects) for (const [s, v] of Object.entries(par)) for (const l of lignes(t, action(x), s, v)) { out.push(l); t = V.poser(t, l.sect, l.key, l.v); } return out; });
  else {
    const d = lire(), [genre, id] = ou, tout = Object.assign({}, d[genre][id]);
    for (const x of t0.sects) { if (b.geste === 'habituel') delete tout[x]; else tout[x] = Object.assign({}, tout[x], par); }
    if (Object.keys(tout).length) d[genre][id] = tout; else delete d[genre][id];
    U.writeJson(fichier(), d);
  }
  return vue(b);
}
function dessiner(dev, bouton, forme) { // forme null : dessin devine
  const n = +bouton, d = lire();
  if (!appareils(V.duJoueur()).some(a => a.dev === dev) || !Number.isInteger(n) || n < 0 || n > 127 || (forme && !FORMES.includes(forme))) throw new Error('Bouton inconnu');
  const f = Object.assign({}, d.formes[dev]);
  if (forme) f[n] = forme; else delete f[n];
  if (Object.keys(f).length) d.formes[dev] = f; else delete d.formes[dev];
  U.writeJson(fichier(), d);
  return { formes: formes() };
}

module.exports = { init, vue, voitures, enregistrer, dessiner, changements, formes, formesIni, actionsDuFichier, lues };
