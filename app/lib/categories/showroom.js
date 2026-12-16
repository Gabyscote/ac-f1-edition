'use strict';
// Showroom des categories endurance et GT : une « saison » par classe (Hypercar, LMP2, LMP3, GT3),
// une « ecurie » par modele de voiture, un « pilote » par livree installee. Meme forme que les packs F1,
// pour reutiliser la scene du showroom et la file des photos prises dans le jeu.
const ENDU = require('./endurance');

const CAT_CLASSES = { endurance: ['HYPERCAR', 'LMP2', 'LMP3', 'GT3'], gt: ['GT3'] };
function packId(cls) { return 'endu:' + cls; }
function isPackId(id) { return /^endu:[A-Z0-9]+$/.test(String(id || '')); }

// liste des « saisons » de la categorie (une par classe installee)
function packs(content, cat) {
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
  return p.teams.flatMap(t => t.drivers.map(d => ({ car: d.car, skin: d.skin, color: t.color })));
}
module.exports = { CAT_CLASSES, packs, pack, liveries, isPackId };
