'use strict';
// Packs de categories : le launcher regarde les voitures installees, en deduit les categories jouables et demande
// lesquelles afficher. Chaque pack = une categorie avec ses regles (rules.js) et ses voitures. On peut :
//  - l'afficher ou le masquer (onglets de l'accueil, choix « ne pas installer ») ;
//  - retirer ses voitures du jeu : elles sont deplacees dans content\_ac_paddock_retirees\cars (rien n'est efface),
//    et « Remettre » les replace dans content\cars.
// Etat garde dans data/categories.json : { enabled: { cat: bool }, removed: { cat: [car ids] } }
const fs = require('fs');
const path = require('path');
const SER = require('../donnees/series');
const ENDU = require('./endurance');
const CATS = require('./index');

const LEVEL = { f2: 'F2', f3: 'F3', f4: 'F4', indy: 'INDY', sf: 'SF', fe: 'FE', classic: 'CLASSIC' };
const RETIRED = path.join('content', '_ac_paddock_retirees', 'cars');
const search = q => 'https://www.google.com/search?q=' + encodeURIComponent('assetto corsa ' + q + ' mod');
// un id de voiture d'AC (nom de dossier) : pas de chemin, pas de ..
const safeId = id => typeof id === 'string' && /^[\w.\- ]{1,120}$/.test(id) && !/^\.+$/.test(id);

function emptyState(st) { return { enabled: Object.assign({}, st && st.enabled), removed: Object.assign({}, st && st.removed) }; }

// voitures qui appartiennent a une categorie (ce qui serait retire)
function carsOf(S, cat) {
  const content = (S && S.content) || { cars: {} };
  const has = id => !!content.cars[id];
  if (cat === 'f1') {
    const out = new Set();
    for (const p of (S && S.packs) || []) for (const c of p.cars || []) out.add(c);
    for (const [id] of SER.get('F1X').cars) if (has(id)) out.add(id);
    return Array.from(out);
  }
  if (LEVEL[cat]) return SER.get(LEVEL[cat]).cars.map(x => x[0]).filter(has);
  const det = ENDU.detect(content);
  if (cat === 'gt') return (det.GT3 || []).map(x => x.car);
  if (cat === 'endurance') return ['HYPERCAR', 'LMP2', 'LMP3', 'GT3'].flatMap(k => (det[k] || []).map(x => x.car));
  return [];
}

// contenu attendu du pack (ce qu'il faut installer) avec ce qui est deja la
function items(S, cat, catalogue) {
  const content = (S && S.content) || { cars: {} };
  const name = id => (content.cars[id] && content.cars[id].name) || id;
  if (cat === 'f1') {
    const seasons = ((catalogue && catalogue.seasons) || []).filter(s => (s.cars || []).length > 1);
    const out = seasons.map(s => { const have = s.cars.filter(c => content.cars[c.id]).length;
      return { label: s.label || ('F1 ' + s.year), note: have + '/' + s.cars.length + ' voitures', ok: have === s.cars.length, part: have > 0 && have < s.cars.length, link: search((s.label || 'F1 ' + s.year)) }; });
    for (const [id, year] of SER.get('F1X').cars) out.push({ label: name(id) + ' (' + year + ')', note: 'voiture seule', ok: !!content.cars[id], link: search(id) });
    return out;
  }
  if (LEVEL[cat]) return SER.get(LEVEL[cat]).cars.map(([id, year]) => ({ label: name(id), note: 'depuis ' + year, ok: !!content.cars[id], link: search(id.replace(/_/g, ' ')) }));
  const det = ENDU.detect(content);
  const klass = cat === 'gt' ? ['GT3'] : ['HYPERCAR', 'LMP2', 'LMP3', 'GT3'];
  return klass.flatMap(k => {
    const C = ENDU.BY_ID[k], cars = det[k] || [];
    if (!cars.length) return [{ label: C.label, note: 'aucune voiture · ' + C.desc, ok: false, link: search(C.label) }];
    return cars.map(c => ({ label: c.name, note: C.label + ' · ' + c.skins.length + ' livrée' + (c.skins.length > 1 ? 's' : ''), ok: true }));
  });
}

// vue d'ensemble : une ligne par categorie
function overview(S, state, catalogue) {
  const st = emptyState(state);
  const list = CATS.list(S);
  // le nombre affiche est celui du Showroom : une voiture compte dans une seule categorie (carsOf, lui, dit ce que « Retirer » deplace)
  const garage = require('./showroom').garage(S).families, count = id => (garage.find(f => f.id === (id === 'endurance' ? 'endu' : id)) || { cars: 0 }).cars;
  const cats = list.map(c => {
    const decided = typeof st.enabled[c.id] === 'boolean';
    const it = items(S, c.id, catalogue);
    return { id: c.id, name: c.name, short: c.short, color: c.color, engine: c.engine, tagline: c.tagline,
      available: !!c.available, decided, enabled: decided ? st.enabled[c.id] : !!c.available,
      ask: !decided && !!c.available, cars: count(c.id), removed: (st.removed[c.id] || []).length,
      have: it.filter(x => x.ok).length, total: it.length, canRemove: c.id !== 'f1' };
  });
  return { cats, ask: cats.filter(c => c.ask).map(c => c.id) };
}
// categories affichees (onglets) : au moins une
function enabledIds(S, state) {
  const o = overview(S, state, null);
  const on = o.cats.filter(c => c.enabled).map(c => c.id);
  return on.length ? on : ['f1'];
}

function setEnabled(state, map) {
  const st = emptyState(state);
  for (const [k, v] of Object.entries(map || {})) if (CATS.get(k)) st.enabled[k] = !!v;
  return st;
}

function moveDir(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.renameSync(from, to);
}
// retire les voitures d'une categorie (sauf celles d'une autre categorie affichee)
function removeCars(S, state, cat, acRoot) {
  if (!CATS.get(cat)) throw new Error('Catégorie inconnue');
  if (cat === 'f1') throw new Error('Les voitures de F1 restent installées (tu peux masquer la catégorie)');
  if (!acRoot) throw new Error('Dossier d\'Assetto Corsa introuvable');
  const st = emptyState(state);
  const keep = new Set();
  for (const id of enabledIds(S, st)) if (id !== cat) for (const c of carsOf(S, id)) keep.add(c);
  const moved = [], kept = [], errors = [];
  for (const id of carsOf(S, cat)) {
    if (!safeId(id)) continue;
    if (keep.has(id)) { kept.push(id); continue; }
    const from = path.join(acRoot, 'content', 'cars', id), to = path.join(acRoot, RETIRED, id);
    try {
      if (!fs.existsSync(from) || fs.existsSync(to)) { errors.push(id); continue; }
      moveDir(from, to); moved.push(id);
    } catch (e) { errors.push(id + ' (' + e.code + ')'); }
  }
  st.removed[cat] = Array.from(new Set((st.removed[cat] || []).concat(moved)));
  st.enabled[cat] = false;
  return { state: st, moved, kept, errors };
}
function restoreCars(state, cat, acRoot) {
  if (!CATS.get(cat)) throw new Error('Catégorie inconnue');
  if (!acRoot) throw new Error('Dossier d\'Assetto Corsa introuvable');
  const st = emptyState(state);
  const back = [], left = [];
  for (const id of st.removed[cat] || []) {
    if (!safeId(id)) continue;
    const from = path.join(acRoot, RETIRED, id), to = path.join(acRoot, 'content', 'cars', id);
    try {
      if (!fs.existsSync(from)) continue; // deja remise a la main
      if (fs.existsSync(to)) { left.push(id); continue; }
      moveDir(from, to); back.push(id);
    } catch (e) { left.push(id); }
  }
  if (left.length) st.removed[cat] = left; else delete st.removed[cat];
  st.enabled[cat] = true;
  return { state: st, back, left };
}

module.exports = { overview, items, carsOf, enabledIds, setEnabled, removeCars, restoreCars, RETIRED };
