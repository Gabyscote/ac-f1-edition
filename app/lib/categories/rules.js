'use strict';
// Regles et reglages de course prereglés par categorie (F1, F2, F3, F4, IndyCar, Super Formula, Formula E, classiques,
// endurance, GT). Chaque categorie a son prereglage ; le joueur peut le modifier (Categories > Regles), ses changements
// sont gardes dans settings.json (cle catRules) et repris a chaque nouvelle partie de la categorie.
// Seuls les reglages qui marchent vraiment en jeu sont ici (la voiture de securite et la meteo dynamique sont a part).
const SER = require('../donnees/series');
const ENDU = require('./endurance');
const QUALIFS = require('../qualifs');

const ON_OFF = [[true, 'Oui'], [false, 'Non']];
// moteur historique (monoplaces) : memes cles que les reglages d'une partie (save.settings)
const DEPART = [['lance', 'Lancé, après un tour en file'], ['arrete', 'Arrêté, aux feux']];
const LEGACY_FIELDS = [
  { key: 'format', label: 'Format du week-end', type: 'select', options: [['full', 'Week-end complet'], ['short', 'Week-end court'], ['qr', 'Qualifs + course'], ['race', 'Course seule']] },
  { key: 'practiceMin', label: 'Essais libres (min)', type: 'num', min: 5, max: 120 },
  { key: 'qualiMin', label: 'Qualifications (min)', type: 'num', min: 5, max: 60 },
  { key: 'qualiFormat', label: 'Format des qualifications', type: 'select', only: ['f1'], options: QUALIFS.FORMATS },
  { key: 'q1Min', label: 'Durée de Q1 (min)', type: 'num', min: 2, max: 60, only: ['f1'], when: { qualiFormat: 'custom' } },
  { key: 'q2Min', label: 'Durée de Q2 (min)', type: 'num', min: 2, max: 60, only: ['f1'], when: { qualiFormat: 'custom' } },
  { key: 'q3Min', label: 'Durée de Q3 (min)', type: 'num', min: 2, max: 60, only: ['f1'], when: { qualiFormat: 'custom' } },
  { key: 'sprints', label: 'Week-ends sprint (F1 2021+)', type: 'bool', only: ['f1'] },
  { key: 'depart', label: 'Départ', type: 'select', only: ['indy'], options: DEPART },
  { key: 'deuxCourses', label: 'Deux courses par week-end', type: 'bool', only: ['f2', 'f3'] },
  { key: 'drsLap', label: 'DRS', type: 'select', options: [['auto', 'Selon le règlement'], [1, 'Dès le tour 1'], [2, 'À partir du tour 2'], [3, 'À partir du tour 3'], ['off', 'Pas de DRS']] },
  { key: 'vsc', label: 'Voiture de sécurité virtuelle', type: 'select', options: [['auto', 'Selon le règlement'], ['on', 'Oui'], ['off', 'Non']] },
  { key: 'penalties', label: 'Pénalités (limites de piste, contacts)', type: 'bool' },
  { key: 'tyreRule', label: 'Deux types de pneus secs obligatoires', type: 'bool' },
  { key: 'gommesGP', label: 'Seulement les pneus autorisés au Grand Prix', type: 'bool', only: ['f1'] },
  { key: 'jumpStart', label: 'Faux départ', type: 'select', options: [[0, 'Pas de pénalité'], [1, 'Retour au stand'], [2, 'Drive-through']] },
  { key: 'parcFerme', label: 'Parc fermé après les qualifs', type: 'bool' },
  { key: 'components', label: 'Moteurs et boîtes limités par saison', type: 'bool' },
  { key: 'TYRE_BLANKETS', label: 'Couvertures chauffantes', type: 'bool', assist: true },
  { key: 'trackState', label: 'État de la piste', type: 'select', options: [['auto', 'Auto (verte puis gommée)'], ['green', 'Verte'], ['fast', 'Rapide'], ['optimum', 'Optimale']] },
];
// moteur endurance / GT : enregistre dans la partie (cfg.rules)
const ENDU_FIELDS = [
  { key: 'practice', label: 'Essais libres (20 min)', type: 'bool' },
  { key: 'quali', label: 'Qualifications (pole par classe)', type: 'bool' },
  { key: 'depart', label: 'Départ', type: 'select', options: DEPART },
  { key: 'relais', label: 'Changement de pilote à l\'arrêt', type: 'select', options: [['nom', 'Le nom change, tu conduis tout'], ['reel', 'Ton coéquipier conduit son relais'], ['non', 'Aucun']] },
  { key: 'fcy', label: 'Full course yellow (piste bloquée)', type: 'bool' },
  { key: 'penalties', label: 'Pénalités (limites de piste, contacts)', type: 'bool' },
  { key: 'jumpStart', label: 'Faux départ', type: 'select', options: [[0, 'Pas de pénalité'], [1, 'Retour au stand'], [2, 'Drive-through']] },
  { key: 'TYRE_BLANKETS', label: 'Couvertures chauffantes', type: 'bool', assist: true },
];

const MONO = { format: 'full', practiceMin: 30, qualiMin: 18, sprints: false, drsLap: 'auto', vsc: 'auto', penalties: true, tyreRule: false, jumpStart: 2, parcFerme: true, components: true, TYRE_BLANKETS: false, trackState: 'auto' };
const PRESETS = {
  f1: Object.assign({}, MONO, { qualiFormat: 'custom', q1Min: 5, q2Min: 4, q3Min: 3, sprints: true, tyreRule: true, gommesGP: true, TYRE_BLANKETS: true }),
  f2: Object.assign({}, MONO, { deuxCourses: true, practiceMin: 45, qualiMin: 30, tyreRule: true, TYRE_BLANKETS: true, components: false }),
  f3: Object.assign({}, MONO, { deuxCourses: true, practiceMin: 45, qualiMin: 30, TYRE_BLANKETS: true, components: false }),
  f4: Object.assign({}, MONO, { format: 'short', practiceMin: 25, qualiMin: 15, components: false }),
  indy: Object.assign({}, MONO, { depart: 'lance', practiceMin: 45, qualiMin: 20, tyreRule: true, components: false }),
  sf: Object.assign({}, MONO, { practiceMin: 60, qualiMin: 20, components: false }),
  fe: Object.assign({}, MONO, { practiceMin: 30, qualiMin: 20, components: false }),
  classic: Object.assign({}, MONO, { format: 'qr', qualiMin: 30, jumpStart: 1, components: false, parcFerme: false }),
  endurance: { depart: 'lance', relais: 'nom', practice: false, quali: true, fcy: true, penalties: true, jumpStart: 2, TYRE_BLANKETS: false },
  gt: { depart: 'lance', relais: 'nom', practice: false, quali: true, fcy: true, penalties: true, jumpStart: 2, TYRE_BLANKETS: false },
};
const LEVEL = { f1: 'F1', f2: 'F2', f3: 'F3', f4: 'F4', indy: 'INDY', sf: 'SF', fe: 'FE', classic: 'CLASSIC' };

function isEndu(cat) { return cat === 'endurance' || cat === 'gt'; }
function fields(cat) {
  if (!PRESETS[cat]) return [];
  return (isEndu(cat) ? ENDU_FIELDS : LEGACY_FIELDS).filter(f => !f.only || f.only.includes(cat));
}
function preset(cat) { return Object.assign({}, PRESETS[cat] || {}); }

// valeur propre (type et bornes) ou undefined si elle n'est pas valable
function clean(f, v) {
  if (f.type === 'bool') return v === true || v === 'true' ? true : v === false || v === 'false' ? false : undefined;
  if (f.type === 'num') { const n = Math.round(+v); return Number.isFinite(n) ? Math.min(f.max, Math.max(f.min, n)) : undefined; }
  const opt = f.options.find(o => String(o[0]) === String(v));
  return opt ? opt[0] : undefined;
}
function sanitize(cat, obj) {
  const out = {};
  for (const f of fields(cat)) { if (!obj || !(f.key in obj)) continue; const v = clean(f, obj[f.key]); if (v !== undefined) out[f.key] = v; }
  return out;
}
// regles de la categorie : prereglage + changements du joueur (settings.catRules[cat])
function values(cat, settings) {
  const own = settings && settings.catRules && settings.catRules[cat];
  return Object.assign(preset(cat), sanitize(cat, own || {}));
}
// applique les regles d'une categorie a des reglages de partie (moteur historique)
function applyTo(st, cat, settings) {
  const out = Object.assign({}, st || {});
  if (!PRESETS[cat] || isEndu(cat)) return out;
  const v = values(cat, settings);
  for (const f of fields(cat)) {
    if (!(f.key in v)) continue;
    if (f.assist) out.assists = Object.assign({}, out.assists || (settings && settings.assists) || {}, { [f.key]: v[f.key] ? 1 : 0 });
    else out[f.key] = v[f.key];
  }
  // pas de week-end sprint hors F1
  if (cat !== 'f1') out.sprints = false;
  out.ruleCat = cat;
  return out;
}

// Fiche du reglement (texte), pour l'ecran des regles
function info(cat) {
  if (isEndu(cat)) {
    const gt = cat === 'gt';
    return [
      ['Classes', gt ? 'GT3' : ENDU.CLASSES.map(c => c.label).join(', ') + ' sur la même piste'],
      ['Points', ENDU.POINTS.join('-') + ' par classe' + (gt ? '' : ' · ×1,5 à 8 h, ×2 à 10 h et plus')],
      ['Pole', ENDU.POLE_POINTS + ' pt par classe'],
      ['Carburant', 'Ravitaillement aux arrêts, plein au départ'],
      ['Pneus', 'Changement libre aux arrêts'],
      ['Drapeaux', 'Jaune à l\'endroit de l\'accident ; full course yellow à 80 km/h si la piste reste bloquée'],
      ['Durée', gt ? 'Sprints d\'1 h, manches de 3 h, 24 Heures de Spa (accélérées)' : 'De 6 h à 24 h, temps accéléré'],
    ];
  }
  if (cat === 'f1') return [
    ['Points', 'Barème de l\'année (25-18-15… depuis 2010)'], ['Sprint', 'Week-ends sprint depuis 2021'], ['DRS', 'Selon l\'année (depuis 2011)'],
    ['Drapeaux', 'Jaune à l\'endroit de l\'accident, dans toutes les séances'], ['VSC', 'Depuis 2015, en course, si la piste reste bloquée'], ['Pneus', 'Deux gommes sèches obligatoires en course (depuis 2007), parmi celles choisies pour le Grand Prix'], ['Carburant', 'Pas de ravitaillement : plein calculé au départ'],
    ['Moteurs', 'Quota par saison selon l\'époque'],
  ];
  const s = SER.get(LEVEL[cat]);
  if (!s) return [];
  return [
    ['Points', s.points.slice(0, 10).join('-') + (s.points.length > 10 ? '…' : '') + (s.pole ? ' · pole ' + s.pole + ' pt' + (s.pole > 1 ? 's' : '') : '') + (s.fastestLap ? ' · meilleur tour ' + s.fastestLap + ' pt' : '')],
    ['DRS', s.drs === 'year' ? 'Selon l\'année de la voiture' : s.drs ? 'Oui' : 'Non'],
    ['Drapeaux', 'Jaune à l\'endroit de l\'accident, dans toutes les séances'],
    ['VSC', s.vsc === 'year' ? 'Selon l\'année' : s.vsc ? 'En course, si la piste reste bloquée' : 'Non'],
    ['Pneus', s.tyres],
    ['Carburant', 'Pas de ravitaillement : plein calculé au départ'],
    ['Distance', 'Course complète : ' + s.km + ' km (réglable avec la distance de course)'],
  ];
}

// tout ce dont l'ecran des regles a besoin
function sheet(cat, settings) {
  return { cat, engine: isEndu(cat) ? 'endurance' : 'legacy', fields: fields(cat), preset: preset(cat), values: values(cat, settings), info: info(cat),
    custom: !!(settings && settings.catRules && settings.catRules[cat] && Object.keys(sanitize(cat, settings.catRules[cat])).length) };
}

module.exports = { PRESETS, fields, preset, sanitize, values, applyTo, info, sheet, isEndu };
