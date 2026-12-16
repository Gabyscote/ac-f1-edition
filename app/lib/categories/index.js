'use strict';
// Catalogue des categories (disciplines) du launcher. Chaque categorie decrit ce dont l'interface a besoin :
// nom, couleur, modes disponibles et ce qui est installe sur ce PC. La F1 et les monoplaces gardent leur moteur
// historique (lib/modes.js) ; l'endurance a son propre moteur (lib/categories/endurance.js + lib/v2/endurance-mode.js).
const SER = require('../data/series');
const ENDU = require('./endurance');

const CATEGORIES = [
  { id: 'f1', name: 'Formule 1', short: 'F1', color: '#e10600', accent: '#ff3b30',
    tagline: 'Saisons 2007 à 2026, carrière, Mon Écurie, règlement de chaque époque',
    modes: [
      { id: 'quick', label: 'Course rapide', legacy: '#/rapide' },
      { id: 'championship', label: 'Championnat', legacy: '#/championnat' },
      { id: 'career', label: 'Carrière', legacy: '#/carriere' },
      { id: 'myteam', label: 'Mon Écurie', legacy: '#/ecurie' },
      { id: 'timetrial', label: 'Contre-la-montre', legacy: '#/contre-la-montre' },
    ] },
  { id: 'monoplaces', name: 'Monoplaces', short: 'Formules', color: '#00a3e0', accent: '#4cc9f0',
    tagline: 'F2, F3, F4, Super Formula, IndyCar, Formula E, F1 classiques',
    modes: [
      { id: 'quick', label: 'Course rapide', legacy: '#/rapide' },
      { id: 'championship', label: 'Championnat', legacy: '#/championnat' },
      { id: 'career', label: 'Carrière (échelle F4 → F1)', legacy: '#/carriere' },
    ] },
  { id: 'endurance', name: 'Endurance', short: 'WEC', color: '#0a7cff', accent: '#ffb000',
    tagline: 'Hypercar, LMP2, LMP3 et GT3 ensemble : courses longues, nuit, classement par classe',
    modes: [
      { id: 'quick', label: 'Course rapide' },
      { id: 'championship', label: 'Championnat du monde' },
    ] },
];

function get(id) { return CATEGORIES.find(c => c.id === id) || null; }

// Etat de chaque categorie sur ce PC (contenu installe)
function list(S) {
  const content = S && S.content;
  return CATEGORIES.map(c => {
    const o = Object.assign({}, c);
    if (c.id === 'f1') {
      const packs = (S && S.packs) || [];
      o.available = packs.length > 0;
      o.stats = { seasons: packs.filter(p => !p.custom).length, years: Array.from(new Set(packs.map(p => p.year))).sort((a, b) => b - a) };
    } else if (c.id === 'monoplaces') {
      const j = ((S && S.juniors) || []).filter(x => !(SER.get(x.level) || {}).hidden);
      o.available = j.length > 0;
      o.stats = { series: j.map(x => ({ level: x.level, title: x.title, cars: (x.variants || []).length || 1 })) };
    } else if (c.id === 'endurance') {
      const cls = content ? ENDU.summary(content) : ENDU.CLASSES.map(k => ({ id: k.id, label: k.label, color: k.color, cars: 0, liveries: 0 }));
      o.available = cls.filter(x => x.cars > 0).length > 0;
      o.stats = { classes: cls };
    }
    return o;
  });
}

module.exports = { CATEGORIES, get, list, ENDU };
