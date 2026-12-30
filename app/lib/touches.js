'use strict';
// Touches du jeu : les actions utiles d'Assetto Corsa, de CSP et du launcher, la touche de chacune, et le dessin des boutons du volant.
// Trois portees. « globale » : ecrite pour de bon dans controls.ini, comme dans Content Manager. « categorie » et « voiture » : gardees ici, posees par
// volant.js au lancement et remises apres la course ; la voiture passe devant la categorie, qui passe devant la globale.
// data/touches.json : { categories: { f1: { DRS: { volant: <touche> } } }, voitures: { <id>: {...} }, formes: { '<appareil>': { <bouton>: <dessin> } } }
// Une touche : { dev, joy, b } bouton du volant, { dev, joy, pov } croix (0 gauche, 1 haut, 2 droite, 3 bas), { k } clavier (code Windows), { x } manette, 'aucune'.
const fs = require('fs');
const path = require('path');
const U = require('./util');
const V = require('./volant');
const { GLOBALES, COURANTES, NOMS } = require('./donnees/touches');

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
    efface('BUTTON_MODIFICATOR', '-1'); efface('JOY_MODIFICATOR', '-1');
    if (!vide) { const d = t.dev && appareils(txt).find(x => x.dev === t.dev); put('JOY', String(d ? d.joy : t.joy || 0)); } // le volant peut avoir change de numero
  } else if (support === 'clavier') { put('KEY', vide ? '-1' : '0x' + t.k.toString(16).toUpperCase()); efface('KEY_MODIFICATOR', '-1'); }
  else put('XBOXBUTTON', vide ? '' : t.x);
  if (out.length) {
    if (neuve && a.defaut && support !== 'clavier') put('KEY', '0x' + a.defaut.toString(16).toUpperCase()); // la section ecrite remplace la touche d'origine
    if (V.valeur(txt, sect, 'ENABLED') === '0') put('ENABLED', '1');
  }
  return out;
}

// ---- actions d'une voiture : extension/ext_car_controls.ini, comme l'appli « Controls » de CSP
const signe = (l, d) => (l || d).trim();
function actionsDuFichier(txt) {
  const out = [];
  for (const [bind, s] of Object.entries(sectionsIni(txt))) {
    if (bind === 'TAB_ORDER' || !s.NAME) continue;
    const id = bind.startsWith('__EXT_') ? bind : s.LUA === '1' ? '__EXT_CAR_' + bind : bind;
    const on = x => x != null && x !== '' && x !== '0';
    const enfant = x => (x.startsWith('__EXT_') || x.startsWith(bind) ? x : bind.startsWith('__EXT_LIGHT_') ? '__EXT_LIGHT_' + x : id + x);
    const touches = [];
    if (on(s.DN)) touches.push({ sect: enfant(s.DN), t: signe(s.DN_LABEL, '−') });
    if (on(s.UP)) touches.push({ sect: enfant(s.UP), t: signe(s.UP_LABEL, '+') });
    if (on(s.ACTIVATION) || (!touches.length && !on(s.POS))) touches.push({ sect: id, t: '' });
    if (touches.length) out.push({ id, nom: NOMS[s.NAME.toLowerCase()] || s.NAME, touches });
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
  memoire = { contenu: c, voitures };
}
const actionsPropres = car => memoire.voitures[car] || null; // null : la voiture n'a pas de touches a elle
const actionsVoiture = car => actionsPropres(car) || COURANTES;
// toutes les actions qu'au moins « min » voitures ont, les plus partagees d'abord
function reunir(cars, min) {
  const vu = new Map();
  for (const c of cars) for (const a of actionsVoiture(c)) { const e = vu.get(a.id); if (e) e.n++; else vu.set(a.id, { a, n: 1 }); }
  return [...vu.values()].filter(e => e.n >= min).sort((x, y) => y.n - x.n).map(e => e.a);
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
  const groups = p.car ? [{ titre: '', actions: actionsVoiture(p.car) }] : p.cat ? [{ titre: '', actions: p.cat === 'toutes' ? reunir(Object.keys(contenu()), 1).filter(a => COURANTES.some(c => c.id === a.id)).concat(reunir(Object.keys(contenu()).filter(actionsPropres), 3).filter(a => !COURANTES.some(c => c.id === a.id))) : reunir(G[p.cat] || [], 1) }] : GLOBALES;
  const touche = t => {
    const base = lues(txt, t.sect);
    if (t.defaut && !V.section(txt, t.sect)) base.clavier = { k: t.defaut };
    const c = ou && cat && (d.categories[cat] || {})[t.sect], v = ou && p.car && (d.voitures[p.car] || {})[t.sect], o = Object.assign({}, base, c, v);
    for (const s of SUPPORTS) if (o[s] === 'aucune' || (s !== 'clavier' && s !== m)) delete o[s];
    return { sect: t.sect, t: t.t, touches: o, de: v ? 'voiture' : c ? 'categorie' : null, ici: !!(p.car ? v : ou && c) };
  };
  const g = O.S.content ? CP().GROUPS : [];
  // ce que l'autre moitie de la page commande : pour dire qu'une touche sert deja ailleurs
  const autres = (p.cat || p.car ? GLOBALES.flatMap(g => g.actions) : COURANTES).flatMap(a => a.touches.map(t => ({ nom: a.nom + (t.t.length > 1 ? ' (' + t.t + ')' : ''), touches: touche(t).touches })));
  return { ok: !!txt, autres, methode: m, appareils: appareils(txt), formes: formes(), portee: { cat: p.cat || null, car: p.car || null, nom: p.car ? contenu()[p.car].name : null, propres: p.car ? !!actionsPropres(p.car) : null, de: cat || null },
    groupes: groups.map(x => ({ titre: x.titre, actions: x.actions.map(a => ({ id: a.id, nom: a.nom, aide: a.aide, touches: a.touches.map(touche) })) })),
    categories: g.filter(x => G[x.id] || d.categories[x.id]).map(x => ({ id: x.id, label: x.label, color: x.color, regle: Object.keys(d.categories[x.id] || {}).length })), dernier: V.dernier() };
}
async function voitures() {
  await charger();
  const g = V.groupes(), d = lire();
  return { voitures: Object.values(contenu()).map(c => ({ id: c.id, nom: c.name, cat: g(c.id), skin: Object.keys(c.skins || {})[0] || '', propres: !!actionsPropres(c.id), regle: Object.keys(d.voitures[c.id] || {}).length }))
    .sort((a, b) => (b.regle > 0) - (a.regle > 0) || b.propres - a.propres || a.nom.localeCompare(b.nom, 'fr')) };
}
// ce que le navigateur a vu : { k } | { vendeur, produit, b | pov } | { x: numero }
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
  const dev = (String(t.produit || '') + String(t.vendeur || '')).toLowerCase(), a = appareils(txt).find(x => x.dev === dev);
  if (!a) throw new Error('Le jeu ne connaît pas encore ce volant. Règle-le une fois dans Content Manager.');
  return ['volant', Object.assign({ dev, joy: a.joy }, t.pov != null ? { pov: t.pov } : { b: t.b })];
}
// b : { cat, car, sect, geste: 'poser' | 'retirer' | 'habituel', touche }
async function enregistrer(b) {
  const ou = portee(b), txt = V.duJoueur(), sect = String(b.sect || '');
  if (!(await vue(b)).groupes.some(g => g.actions.some(a => a.touches.some(t => t.sect === sect)))) throw new Error('Action inconnue');
  if (!txt) throw new Error('Les commandes du jeu sont introuvables. Règle une fois ton volant dans Content Manager.');
  const m = methode(txt), a = action(sect), par = {};
  if (b.geste === 'retirer') { par.clavier = 'aucune'; if (m !== 'clavier') par[m] = 'aucune'; }
  else if (b.geste === 'poser') { const [s, t] = traduire(txt, b.touche); par[s] = t; }
  else if (!(b.geste === 'habituel' && ou)) throw new Error('Geste inconnu');
  if (!ou) V.modifier(lu => { const out = []; let t = lu; for (const [s, v] of Object.entries(par)) for (const l of lignes(t, a, s, v)) { out.push(l); t = V.poser(t, l.sect, l.key, l.v); } return out; });
  else {
    const d = lire(), [genre, id] = ou, tout = Object.assign({}, d[genre][id]);
    if (b.geste === 'habituel') delete tout[sect]; else tout[sect] = Object.assign({}, tout[sect], par);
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
