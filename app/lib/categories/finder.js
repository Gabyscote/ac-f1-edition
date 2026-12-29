'use strict';
// « Trouver » : recherche dans tout ce que le launcher sait utiliser (saisons F1 connues, voitures de chaque
// categorie, classes d'endurance), avec ce qui est deja installe. Exemple : « F1 2005 », « F2 », « hypercar ».
// Les mods ne se telechargent pas tout seuls : chaque resultat donne un lien de recherche.
const SER = require('../donnees/series');
const ENDU = require('./endurance');
const CATS = require('./index');
const U = require('../util');

const search = q => 'https://www.google.com/search?q=' + encodeURIComponent('assetto corsa ' + q + ' mod');
const LEVEL_CAT = { F1X: 'f1', F2: 'f2', F3: 'f3', F4: 'f4', INDY: 'indy', SF: 'sf', FE: 'fe', CLASSIC: 'classic' };
// studios reconnus pour la qualite de leurs voitures (physique, son, IA) : resultats « recommandes »
const STUDIOS = [
  [/^rss_|formula hybrid|formula rss|formula ultra|\brss\b/i, 'RSS', true],
  [/^vrc_|\bvrc\b/i, 'VRC', true],
  [/^ks_/i, 'Kunos (jeu de base)', true],
  [/^cim_|\bcim\b/i, 'CIM', false],
  [/^s2_|pack s2/i, 'S2', false],
  [/^forbys_|forbys/i, 'Forbys', false],
];
function studio(id, label) {
  for (const [re, name, reco] of STUDIOS) if (re.test(id) || re.test(label || '')) return { name, reco };
  return { name: '', reco: false };
}
// mots de categorie dans la recherche
const CAT_WORDS = [
  [/\bf(ormule|ormula)? ?1\b|\bgp\b/, 'f1'], [/\bf(ormule|ormula)? ?2\b|\bgp2\b/, 'f2'], [/\bf(ormule|ormula)? ?3\b|\bgp3\b/, 'f3'], [/\bf(ormule|ormula)? ?4\b/, 'f4'],
  [/\bindy(car)?\b/, 'indy'], [/super ?formula|\bsf\b/, 'sf'], [/formula ?e\b|\bfe\b|electrique/, 'fe'], [/classique|historique|vintage/, 'classic'],
  [/endurance|\bwec\b|le ?mans|hypercar|lmp ?[123]|\blmh\b|\blmdh\b/, 'endurance'], [/\bgt3?\b/, 'gt'],
];

function catalogueEntries(S, catalogue) {
  const cars = (S && S.content && S.content.cars) || {};
  const out = [];
  for (const s of (catalogue && catalogue.seasons) || []) {
    const have = (s.cars || []).filter(c => cars[c.id]).length;
    const st = studio(s.id, s.label);
    const title = String(s.label || '').replace(/^\d{4}\s*—\s*/, '');
    out.push({ key: 'season:' + s.id, kind: (s.cars || []).length > 1 ? 'season' : 'car', cat: 'f1', year: s.year, title: title || ('F1 ' + s.year), studio: st.name, reco: st.reco,
      sub: (s.cars || []).length > 1 ? (s.cars || []).length + ' voitures · ' + Array.from(new Set(s.cars.map(c => c.team).filter(Boolean))).slice(0, 4).join(', ') : 'voiture seule',
      total: (s.cars || []).length, have, link: search(title || 'f1 ' + s.year), text: [s.label, s.year, 'f1 formule 1', (s.cars || []).map(c => c.name + ' ' + (c.team || '')).join(' ')].join(' ') });
  }
  for (const [lvl, cat] of Object.entries(LEVEL_CAT)) {
    const sd = SER.get(lvl);
    for (const [id, year] of sd.cars) {
      const c = cars[id];
      const name = c ? c.name : pretty(id);
      const st = studio(id, name);
      out.push({ key: 'car:' + id, kind: 'car', cat, year, title: name, studio: st.name, reco: st.reco, sub: sd.title + (sd.byYear || sd.f1 ? ' · voiture de ' + year : ' · utilisée depuis ' + year),
        total: 1, have: c ? 1 : 0, link: search(id.replace(/_/g, ' ')), text: [id.replace(/_/g, ' '), name, year, sd.title, sd.short].join(' ') });
    }
  }
  const det = ENDU.detect((S && S.content) || {});
  for (const C of ENDU.CLASSES) {
    const cat = C.id === 'GT3' ? 'gt' : 'endurance';
    const list = det[C.id] || [];
    for (const x of list) {
      const st = studio(x.car, x.name);
      out.push({ key: 'endu:' + x.car, kind: 'car', cat, year: x.year, title: x.name, studio: st.name, reco: st.reco, sub: C.label + ' · ' + x.skins.length + ' livrée' + (x.skins.length > 1 ? 's' : ''),
        total: 1, have: 1, text: [x.car.replace(/_/g, ' '), x.name, x.brand, x.year, C.label, cat === 'gt' ? 'gt gt3' : 'endurance wec'].join(' ') });
    }
    out.push({ key: 'class:' + C.id, kind: 'class', cat, year: null, title: 'Voitures ' + C.label, studio: '', reco: false, sub: C.desc, total: 0, have: list.length,
      link: search(C.label), text: [C.label, C.desc, cat === 'gt' ? 'gt gt3' : 'endurance wec le mans'].join(' ') });
  }
  return out;
}

// nom lisible d'un mod pas installe : vrc_2005_renault_r25 -> Renault R25 2005 (VRC)
function pretty(id) {
  const words = String(id).replace(/^(rss|vrc|ks)_/i, '').split('_').filter(Boolean);
  return words.map(w => /^\d|^[a-z]{1,3}\d/i.test(w) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}
const norm = t => U.stripAccents(String(t || '')).toLowerCase();
// q : texte libre ; o : { cat, sort: 'reco'|'year'|'installed', page, per }
function find(S, catalogue, q, o) {
  o = o || {};
  const nq = norm(q).trim();
  const years = (nq.match(/\b(19|20)\d\d\b/g) || []).map(Number);
  let cat = o.cat && CATS.get(o.cat) ? o.cat : null;
  let rest = nq.replace(/\b(19|20)\d\d\b/g, ' ');
  // le mot de categorie sert de filtre ; une classe precise (hypercar, lmp2…) reste aussi dans le texte cherche
  if (!cat) for (const [re, c] of CAT_WORDS) if (re.test(rest)) { cat = c; if (!/hypercar|lmp|lmh|lmdh/.test(rest)) rest = rest.replace(re, ' '); break; }
  const words = rest.split(/\s+/).filter(w => w.length > 1);
  let list = catalogueEntries(S, catalogue).filter(e => (!cat || e.cat === cat) && (!words.length || words.every(w => norm(e.text).includes(w))));
  // annee : exacte d'abord, sinon les plus proches (a 3 ans pres)
  if (years.length) {
    const y = years[0];
    const exact = list.filter(e => e.year === y);
    list = exact.length ? exact : list.filter(e => e.year && Math.abs(e.year - y) <= 3).sort((a, b) => Math.abs(a.year - y) - Math.abs(b.year - y));
  }
  const done = e => e.total ? e.have / e.total : (e.have ? 1 : 0);
  const sorts = {
    reco: (a, b) => (b.reco - a.reco) || (done(b) - done(a)) || ((b.year || 0) - (a.year || 0)),
    year: (a, b) => ((b.year || 0) - (a.year || 0)) || (b.reco - a.reco),
    installed: (a, b) => (done(b) - done(a)) || (b.reco - a.reco) || ((b.year || 0) - (a.year || 0)),
    missing: (a, b) => (done(a) - done(b)) || (b.reco - a.reco) || ((b.year || 0) - (a.year || 0)),
  };
  if (!years.length || o.sort) list.sort(sorts[o.sort] || sorts.reco);
  const per = Math.max(1, Math.min(30, +o.per || 12));
  const pages = Math.max(1, Math.ceil(list.length / per));
  const page = Math.max(0, Math.min(pages - 1, +o.page || 0));
  const C = cat ? CATS.get(cat) : null;
  return { q: q || '', cat, catName: C ? C.name : null, year: years[0] || null, total: list.length, page, pages,
    items: list.slice(page * per, page * per + per).map(e => Object.assign({}, e, { text: undefined, catName: (CATS.get(e.cat) || {}).name, color: (CATS.get(e.cat) || {}).color })),
    web: q ? search(q) : null };
}

module.exports = { find, catalogueEntries, studio };
