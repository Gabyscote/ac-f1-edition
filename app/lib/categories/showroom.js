'use strict';
// Showroom des categories endurance et GT : une « saison » par classe (Hypercar, LMP2, LMP3, GT3),
// une « ecurie » par modele de voiture, un « pilote » par livree installee. Meme forme que les packs F1,
// pour reutiliser la scene du showroom et la file des photos prises dans le jeu.
const ENDU = require('./endurance');

const CAT_CLASSES = { endurance: ['HYPERCAR', 'LMP2', 'LMP3', 'GT3'], gt: ['GT3'] };
function packId(cls) { return 'endu:' + cls; }
function isPackId(id) { return /^endu:[A-Z0-9]+$/.test(String(id || '')) || /^all:./.test(String(id || '')); }

// « Toutes les voitures » : chaque voiture installee (route, GT4, drift, mods...), rangee par marque
const ALL_COLOR = '#9aa3b2';
function brandOf(car) { return String(car.brand || '').trim() || 'Autres'; }
function allCars(content) {
  return Object.values((content && content.cars) || {}).map(car => ({ car, skins: Object.values(car.skins || {}).filter(s => !s.generated) })).filter(x => x.skins.length);
}
function allPacks(content) {
  const by = new Map();
  for (const x of allCars(content)) { const b = brandOf(x.car); if (!by.has(b)) by.set(b, { cars: 0, liveries: 0 }); const o = by.get(b); o.cars++; o.liveries += x.skins.length; }
  return Array.from(by.entries()).sort((a, b) => (a[0] === 'Autres') - (b[0] === 'Autres') || a[0].localeCompare(b[0])).map(([b, o]) => ({ id: 'all:' + b, label: b, color: ALL_COLOR, cars: o.cars, liveries: o.liveries }));
}
function allPack(content, id) {
  const b = id.slice(4);
  const cars = allCars(content).filter(x => brandOf(x.car) === b).sort((u, v) => (v.car.year || 0) - (u.car.year || 0) || String(u.car.name).localeCompare(String(v.car.name)));
  if (!cars.length) return null;
  return {
    id, title: b, label: b, year: null, kind: 'all',
    teams: cars.map(({ car, skins }) => ({
      id: car.id, name: car.name, fullName: car.name, color: ALL_COLOR, official: true, car: car.id, carName: car.name + (car.year ? ' (' + car.year + ')' : ''),
      drivers: skins.map(s => ({ id: car.id + '/' + s.id, name: s.driver || s.team || s.name || s.id, team: s.team || '', car: car.id, skin: s.id, number: s.number || '', nat: s.country && s.country.length === 3 ? s.country : '' })),
    })),
  };
}

// liste des « saisons » de la categorie (une par classe installee)
function packs(content, cat) {
  if (cat === 'all') return allPacks(content);
  const det = ENDU.detect(content);
  return (CAT_CLASSES[cat] || []).filter(k => (det[k] || []).length).map(k => {
    const C = ENDU.BY_ID[k];
    const cars = det[k];
    return { id: packId(k), cls: k, label: C.label, color: C.color, cars: cars.length, liveries: cars.reduce((n, x) => n + x.skins.length, 0) };
  });
}
// une classe sous forme de pack : ecuries = modeles, pilotes = livrees
function pack(content, id) {
  if (!isPackId(id)) return null;
  if (id.startsWith('all:')) return allPack(content, id);
  const k = id.slice(5);
  const C = ENDU.BY_ID[k];
  if (!C) return null;
  const cars = ENDU.detect(content)[k] || [];
  return {
    id, title: C.label, label: C.label, year: null, kind: 'endurance', cls: k,
    teams: cars.map(c => ({
      id: c.car, name: c.name, fullName: c.name, color: C.color, official: true, car: c.car, carName: c.name + (c.year ? ' (' + c.year + ')' : ''),
      drivers: c.skins.map(s => ({ id: c.car + '/' + s.skin, name: s.driver || s.team || s.name || s.skin, team: s.team || '', car: c.car, skin: s.skin, number: s.number || '', nat: s.country && s.country.length === 3 ? s.country : '' })),
    })),
  };
}
// livrees de la classe (file des photos prises dans le jeu)
function liveries(content, id) {
  const p = pack(content, id);
  if (!p) return [];
  return p.teams.flatMap(t => t.drivers.map(d => ({ car: d.car, skin: d.skin, color: p.kind === 'all' ? null : t.color }))); // null : couleur prise sur l'apercu de la livree
}
module.exports = { CAT_CLASSES, packs, pack, liveries, isPackId, allCars };
