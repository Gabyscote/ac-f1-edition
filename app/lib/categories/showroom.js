'use strict';
// Showroom : toutes les voitures installees, rangees en familles (onglets), puis filtrees par serie, marque et saison.
// - garage()  : la liste legere affichee en vignettes (aucune lecture de disque : tout vient du dernier scan) ;
// - fiche()   : une voiture, ses caracteristiques et ses livrees (pilote et couleur de l'ecurie quand on les connait) ;
// - selection(): les voitures d'un filtre du showroom, pour les photographier d'un coup.
const path = require('path');
const U = require('../util');
const ENDU = require('./endurance');
const { groupOf, groupIndex, GROUPS } = require('../v2/course-perso');

// classes dont les livrees passent avant le reste dans la file des photos
const CAT_CLASSES = { endurance: ['HYPERCAR', 'LMP2', 'LMP3', 'GT3'], gt: ['GT3'] };
const FAMILIES = [
  { id: 'f1', label: 'Formule 1', color: '#e10600', groups: ['f1'] },
  { id: 'mono', label: 'Monoplaces', color: '#0090d0', groups: ['f2', 'f3', 'f4', 'indy', 'sf', 'fe', 'mono'] },
  { id: 'endu', label: 'Endurance', color: '#8e6bff', groups: ['HYPERCAR', 'LMP2', 'LMP3'] },
  { id: 'gt', label: 'GT et course', color: '#f39200', groups: ['GT3', 'gt', 'race'] },
  { id: 'classic', label: 'Classiques', color: '#c9a86a', groups: ['classic', 'vintage'] },
  { id: 'road', label: 'Route', color: '#7f8c8d', groups: ['road'] },
];
const FAM_OF = {};
for (const f of FAMILIES) for (const g of f.groups) FAM_OF[g] = f.id;

const byPriority = (a, b) => (a.priority == null ? 1e9 : a.priority) - (b.priority == null ? 1e9 : b.priority) || a.id.localeCompare(b.id);
function allCars(content) {
  return Object.values((content && content.cars) || {}).map(car => ({ car, skins: Object.values(car.skins || {}).filter(s => !s.generated) })).filter(x => x.skins.length);
}
const norm = s => U.stripAccents(String(s || '')).toLowerCase();

// saisons de F1 detectees, de la plus recente a la plus ancienne (sans les plateaux composes par le joueur)
const f1Packs = S => (S.packs || []).filter(p => p.source !== 'custom' && !p.custom).sort((a, b) => b.year - a.year);

// outils installes comme des voitures (visionneuses de casque ou de pilote) : pas dans le showroom
const isTool = car => /\b(helmet|driver) viewer\b/i.test(car.name);
// marque qui n'en est pas une (« F1 2024 », « Grand Prix 2026 ») : l'ecurie est plus parlante
const isGenericBrand = b => /^(f1|formula (one|1)|grand prix)\b/i.test(b);
const BRAND_ALIAS = { 'mercedes-benz': 'Mercedes', 'mercedes-amg': 'Mercedes', 'mercedes benz': 'Mercedes', 'ferrari f1': 'Ferrari', 'lotus classic cars': 'Lotus' };

let MEMO = null;
function garage(S) {
  if (MEMO && MEMO.content === S.content && MEMO.packs === S.packs) return MEMO.v;
  const idx = groupIndex(S), years = {}, lead = {}, teams = {};
  for (const p of f1Packs(S)) {
    for (const id of p.cars || []) (years[id] = years[id] || new Set()).add(p.year);
    // vignette d'une F1 : la livree d'un vrai pilote de la saison plutot que la premiere du dossier
    for (const t of p.teams) for (const d of t.drivers) if (d.car && d.skin) {
      if (!lead[d.car]) lead[d.car] = d.skin;
      if (p.kind === 'multi') (teams[d.car] = teams[d.car] || new Map()).set(t.name, { rank: t.rank, color: t.color });
    }
  }
  // une meme marque ecrite de plusieurs facons (« BMW », « Bmw ») : une seule entree, avec l'ecriture la plus courante
  const names = {};
  const list = allCars(S.content).filter(x => !isTool(x.car));
  // F1 propre a une seule ecurie (packs de saison) : on l'appelle par le nom de l'ecurie
  const teamOf = car => { const m = teams[car.id]; return m && m.size === 1 ? Array.from(m.keys())[0] : ''; };
  const rawBrand = car => { const b = String(car.brand || '').trim(); return isGenericBrand(b) ? teamOf(car) || 'Formule 1' : BRAND_ALIAS[norm(b)] || b || 'Autres'; };
  for (const { car } of list) { const b = rawBrand(car), k = norm(b); names[k] = names[k] || {}; names[k][b] = (names[k][b] || 0) + 1; }
  const brandOf = car => { const m = names[norm(rawBrand(car))]; return Object.keys(m).sort((a, b) => m[b] - m[a] || a.localeCompare(b))[0]; };
  const cars = list.map(({ car, skins }) => {
    const group = groupOf(car, idx);
    const ys = Array.from(years[car.id] || (car.year ? [car.year] : [])).sort((a, b) => b - a);
    const team = teamOf(car), T = team ? teams[car.id].get(team) : {};
    return { id: car.id, name: car.name, team, rank: T.rank == null ? null : T.rank, color: T.color || '', brand: brandOf(car), year: car.year || ys[0] || null, years: ys, group, fam: FAM_OF[group] || 'gt', liveries: skins.length,
      skin: lead[car.id] && skins.some(s => s.id === lead[car.id]) ? lead[car.id] : skins.slice().sort(byPriority)[0].id };
  });
  const count = f => cars.filter(f).length;
  const v = {
    families: FAMILIES.map(f => ({ id: f.id, label: f.label, color: f.color, cars: count(c => c.fam === f.id),
      groups: f.groups.map(g => Object.assign({ cars: count(c => c.group === g) }, { id: g, label: (GROUPS.find(x => x.id === g) || {}).label, color: (GROUPS.find(x => x.id === g) || {}).color })).filter(g => g.cars) })).filter(f => f.cars),
    cars,
  };
  MEMO = { content: S.content, packs: S.packs, v };
  return v;
}

// filtre du showroom (le meme que dans ui/garage.js) : { fam, group, brand, year, q }
function filter(cars, f) {
  const words = norm(f.q).split(/\s+/).filter(Boolean);
  return cars.filter(c => (!f.fam || c.fam === f.fam) && (!f.group || c.group === f.group) && (!f.brand || c.brand === f.brand) && (!f.year || c.years.includes(+f.year))
    && (!words.length || words.every(w => norm([c.name, c.brand, c.team, c.id, c.years.join(' ')].join(' ')).includes(w))));
}
// lot de photos demande depuis le showroom : « car:<voiture> » ou « sel:<filtre> » -> identifiants des voitures (null : autre lot)
function selection(S, id) {
  id = String(id || '');
  if (id.startsWith('car:')) return [id.slice(4)];
  if (id.startsWith('sel:')) return filter(garage(S).cars, Object.fromEntries(new URLSearchParams(id.slice(4)))).map(c => c.id);
  return null;
}

// caracteristiques lues dans la fiche de la voiture (ui_car.json) : seulement quand on ouvre sa page
function specs(acRoot, id) {
  const ui = U.readJsonLoose(path.join(acRoot, 'content', 'cars', id, 'ui', 'ui_car.json')) || {};
  const sp = ui.specs || {};
  const n = v => { const m = String(v == null ? '' : v).replace(/(\d)[\s,](?=\d{3}(?!\d))/g, '$1').match(/\d+(?:[.,]\d+)?/); return m ? Math.round(parseFloat(m[0].replace(',', '.'))) : 0; };
  return [['Puissance', n(sp.bhp), 'ch'], ['Couple', n(sp.torque), 'Nm'], ['Poids', n(sp.weight), 'kg'], ['Vitesse max', n(sp.topspeed), 'km/h']].filter(x => x[1] > 0);
}
function fiche(S, acRoot, id) {
  const car = Object.prototype.hasOwnProperty.call((S.content && S.content.cars) || {}, id) ? S.content.cars[id] : null;
  const g = car && garage(S).cars.find(c => c.id === id);
  if (!g) return null;
  // pilotes titulaires et livrees speciales des saisons F1 et des championnats
  const known = new Map();
  const put = (c, skin, o) => { if (c === id && skin && !known.has(skin)) known.set(skin, o); };
  const seat = (p, t, d, k) => ({ driver: d.name, number: d.number ? String(d.number) : '', team: t.name, color: t.color, order: (t.rank == null ? 50 : t.rank) * 10 + k, year: p.year });
  const packs = f1Packs(S).filter(p => (p.cars || []).includes(id) || p.teams.some(t => t.drivers.some(d => d.car === id)));
  for (const p of packs) for (const t of p.teams) t.drivers.forEach((d, k) => put(d.car, d.skin, seat(p, t, d, k)));
  for (const p of packs) for (const t of p.teams) t.drivers.concat(t.reserves || []).forEach((d, k) => { for (const [circuit, v] of Object.entries(d.variants || {})) put(v.car, v.skin, Object.assign(seat(p, t, d, k), { special: circuit, order: 1000 + (t.rank || 0) * 10 + k })); });
  const own = new Set((S.playerSkins || []).filter(x => x.car === id).map(x => x.skin));
  const fallback = (GROUPS.find(x => x.id === g.group) || {}).color || '#9aa3b2';
  const pretty = s => (s.name && !/^[0-9_ -]+$/.test(s.name) ? s.name : s.id).replace(/_/g, ' ').trim();
  const liveries = Object.values(car.skins).filter(s => !s.generated).sort(byPriority).map((s, i) => {
    const k = known.get(s.id) || {};
    return { skin: s.id, label: pretty(s), driver: s.driver || k.driver || '', team: k.team || s.team || '', number: s.number || k.number || '', color: k.color || fallback,
      special: k.special || '', own: own.has(s.id), order: own.has(s.id) ? -1 : k.order != null ? k.order : 5000 + i };
  }).sort((a, b) => a.order - b.order);
  liveries.forEach(l => { delete l.order; });
  const grp = GROUPS.find(x => x.id === g.group) || {};
  return Object.assign({}, g, { groupLabel: grp.label || '', color: g.color || fallback, specs: specs(acRoot, id), liveries });
}

// livrees d'une classe d'endurance (file des photos prises dans le jeu)
function liveries(content, cls) {
  const C = ENDU.BY_ID[cls];
  return ((C && ENDU.detect(content)[cls]) || []).flatMap(c => c.skins.map(s => ({ car: c.car, skin: s.skin, color: C.color })));
}
module.exports = { CAT_CLASSES, FAMILIES, garage, filter, fiche, selection, liveries, allCars };
