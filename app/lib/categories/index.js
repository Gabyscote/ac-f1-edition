'use strict';
// Catalogue des categories (disciplines) du launcher. Chaque categorie decrit ce dont l'interface a besoin :
// nom, couleur, modes disponibles et ce qui est installe sur ce PC. Les monoplaces (F1, F2, F3, F4, IndyCar,
// Super Formula, Formula E, F1 classiques) utilisent le moteur historique (lib/modes.js, une serie = un niveau) ;
// l'endurance et le GT utilisent le moteur multi-classes (lib/categories/endurance.js + lib/v2/endurance-mode.js).
const SER = require('../donnees/series');
const ENDU = require('./endurance');

// modes : career (carriere pilote, commune a toutes les categories), myteam, championship, quick, timetrial, multi,
//         endu-champ / endu-quick (moteur endurance), saves
const MONO = ['career', 'championship', 'quick', 'timetrial', 'multi'];
const CATEGORIES = [
  { id: 'f1', name: 'Formule 1', short: 'F1', color: '#e10600', level: 'F1', engine: 'legacy', modes: ['career', 'myteam', 'championship', 'quick', 'timetrial', 'multi'],
    tagline: 'Les vraies saisons de 2007 à 2026, avec le règlement, les pilotes et les livrées de chaque année.' },
  { id: 'f2', name: 'Formule 2', short: 'F2', color: '#0090d0', level: 'F2', engine: 'legacy', modes: MONO, tagline: SER.get('F2').desc },
  { id: 'f3', name: 'Formule 3', short: 'F3', color: '#7a5cff', level: 'F3', engine: 'legacy', modes: MONO, tagline: SER.get('F3').desc },
  { id: 'f4', name: 'Formule 4', short: 'F4', color: '#ff7a00', level: 'F4', engine: 'legacy', modes: MONO, tagline: SER.get('F4').desc },
  { id: 'indy', name: 'IndyCar', short: 'IndyCar', color: '#d4af37', level: 'INDY', engine: 'legacy', modes: MONO, tagline: SER.get('INDY').desc },
  { id: 'sf', name: 'Super Formula', short: 'SF', color: '#ff2d55', level: 'SF', engine: 'legacy', modes: MONO, tagline: SER.get('SF').desc },
  { id: 'fe', name: 'Formula E', short: 'FE', color: '#00c389', level: 'FE', engine: 'legacy', modes: MONO, tagline: SER.get('FE').desc },
  { id: 'classic', name: 'F1 classiques', short: 'Classiques', color: '#c9a86a', level: 'CLASSIC', engine: 'legacy', modes: ['championship', 'quick', 'timetrial', 'multi'], tagline: SER.get('CLASSIC').desc },
  { id: 'endurance', name: 'Endurance', short: 'WEC', color: '#0a7cff', engine: 'endurance', modes: ['career', 'endu-champ', 'endu-quick', 'timetrial', 'saves'],
    tagline: 'Hypercar, LMP2, LMP3 et GT3 sur la même piste : courses de 6 h à 24 h accélérées, nuit, classement par classe.' },
  { id: 'gt', name: 'GT', short: 'GT', color: '#f39200', engine: 'gt', modes: ['career', 'endu-champ', 'endu-quick', 'timetrial', 'saves'],
    tagline: 'Les GT3 entre elles : courses sprint d\'une heure, manches de 3 h et les 24 Heures de Spa.' },
];
const BY_LEVEL = Object.fromEntries(CATEGORIES.filter(c => c.level).map(c => [c.level, c.id]));
BY_LEVEL.F1X = 'f1';

function get(id) { return CATEGORIES.find(c => c.id === id) || null; }
// categorie d'une partie du moteur historique (selon le niveau de la saison en cours)
function ofLevel(level) { return BY_LEVEL[level || 'F1'] || 'f1'; }

// Etat de chaque categorie sur ce PC (contenu installe)
function list(S) {
  const content = S && S.content;
  const juniors = (S && S.juniors) || [];
  const det = content ? ENDU.detect(content) : {};
  return CATEGORIES.map(c => {
    const o = Object.assign({}, c);
    if (c.id === 'f1') {
      const packs = (S && S.packs) || [];
      const single = juniors.find(j => j.level === 'F1X');
      o.available = packs.length > 0 || !!(single && (single.variants || []).length);
      o.stats = { seasons: packs.filter(p => !p.custom).length, years: Array.from(new Set(packs.map(p => p.year))).sort((a, b) => b - a) };
    } else if (c.engine === 'legacy') {
      const j = juniors.find(x => x.level === c.level);
      const vars = (j && j.variants) || [];
      o.available = vars.length > 0;
      o.stats = { cars: vars.map(v => ({ id: 'series:' + c.level + ':' + v.car, car: v.car, name: v.carName, year: v.year, drivers: (v.drivers || []).length, skin: v.drivers && v.drivers[0] ? v.drivers[0].skin : null,
        skins: (v.drivers || []).slice(0, 8).map(d => ({ skin: d.skin, name: d.name, team: d.team, number: d.number })) })) };
      o.wanted = (SER.get(c.level).cars || []).map(x => x[0]);
    } else if (c.engine === 'endurance') {
      const cls = ENDU.CLASSES.map(k => ({ id: k.id, label: k.label, color: k.color, cars: (det[k.id] || []).length }));
      o.available = cls.some(x => x.cars > 0);
      o.stats = { classes: cls };
    } else if (c.engine === 'gt') {
      o.available = (det.GT3 || []).length > 0;
      o.stats = { cars: (det.GT3 || []).length };
    }
    return o;
  });
}

module.exports = { CATEGORIES, get, list, ofLevel, ENDU };
