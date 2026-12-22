'use strict';
// Categories (F1, F2... Endurance, GT) : liste, couleurs, categorie choisie, contenu et parties d'endurance.

// liste de secours (la vraie vient du moteur : /api/v2/categories, avec ce qui est installe)
let CATS = [
  { id: 'f1', name: 'Formule 1', short: 'F1', color: '#e10600', modes: [] }, { id: 'f2', name: 'Formule 2', short: 'F2', color: '#0090d0', modes: [] },
  { id: 'f3', name: 'Formule 3', short: 'F3', color: '#7a5cff', modes: [] }, { id: 'f4', name: 'Formule 4', short: 'F4', color: '#ff7a00', modes: [] },
  { id: 'indy', name: 'IndyCar', short: 'IndyCar', color: '#d4af37', modes: [] }, { id: 'sf', name: 'Super Formula', short: 'SF', color: '#ff2d55', modes: [] },
  { id: 'fe', name: 'Formula E', short: 'FE', color: '#00c389', modes: [] }, { id: 'classic', name: 'F1 classiques', short: 'Classiques', color: '#c9a86a', modes: [] },
  { id: 'endurance', name: 'Endurance', short: 'WEC', color: '#0a7cff', modes: [] }, { id: 'gt', name: 'GT', short: 'GT', color: '#f39200', modes: [] },
];
let CATS_AT = 0;
const ECLS = { HYPERCAR: { label: 'Hypercar', color: '#e4002b' }, LMP2: { label: 'LMP2', color: '#0072ce' }, LMP3: { label: 'LMP3', color: '#8e44ad' }, GT3: { label: 'GT3', color: '#f39200' } };
const ENDU_STATUS = { waiting: 'Content Manager ouvre la course…', running: 'Course en cours dans Assetto Corsa', finished: 'Course terminée : résultats prêts', closed: 'Jeu fermé sans résultat de course', notStarted: 'Le jeu n\'a pas démarré' };
const LEVEL_CAT = { F1: 'f1', F1X: 'f1', F2: 'f2', F3: 'f3', F4: 'f4', INDY: 'indy', SF: 'sf', FE: 'fe', CLASSIC: 'classic' };
const CAT_LEVEL = { f1: 'F1', f2: 'F2', f3: 'F3', f4: 'F4', indy: 'INDY', sf: 'SF', fe: 'FE', classic: 'CLASSIC' };
const TAB_NAME = { F1: 'Formule 1', WEC: 'Endurance', Classiques: 'Classiques', SF: 'Super Formula', FE: 'Formula E' };
let ENDU = null;        // contenu endurance (classes, voitures, calendriers, circuits)
let ENDU_SAVES = null;  // parties d'endurance et de GT
let CAREER_CAT = null;  // categorie ou l'on a lance « Carrière pilote » (parcours, voitures et carrieres de cette categorie)

const catById = id => CATS.find(c => c.id === id) || CATS[0];
// onglets de l'accueil : seulement les categories affichees (Catégories > Afficher / Masquer)
function tabCats() { const t = CATS.filter(c => c.enabled !== false); return t.length ? t : CATS; }
const catColor = id => catById(id).color;
function homeCat() { const T = tabCats(); try { const c = localStorage.getItem('f1e_cat'); return T.some(x => x.id === c) ? c : T[0].id; } catch (e) { return T[0].id; } }
function setHomeCat(id) { try { localStorage.setItem('f1e_cat', id); } catch (e) { /* */ } }
async function catList(force) {
  if (force || !CATS_AT || Date.now() - CATS_AT > 20000) { try { CATS = await API.get('/v2/categories'); CATS_AT = Date.now(); } catch (e) { /* liste de secours */ } }
  return CATS;
}
async function enduContent(force) { if (!ENDU || force) ENDU = await API.get('/v2/endurance/content'); return ENDU; }
async function enduSaves(cat) { ENDU_SAVES = await API.get('/v2/endurance/saves' + (cat ? '?cat=' + cat : '')); return ENDU_SAVES; }
const clsBadge = c => h('span', { class: 'ecls', style: { '--c': (ECLS[c] || {}).color || '#555' } }, (ECLS[c] || {}).label || c);
// titre d'un championnat impose (Championnat · Formule 2)
function presetTitle(level) { return catById(LEVEL_CAT[level] || 'f1').name; }

// couleur du menu le temps d'une categorie (sans toucher a la couleur d'ecurie retenue pour les parties)
function catTheme(hex) {
  let keep = null; try { keep = localStorage.getItem('f1e_theme'); } catch (e) { /* */ }
  teamTheme(hex);
  try { if (keep) localStorage.setItem('f1e_theme', keep); else localStorage.removeItem('f1e_theme'); } catch (e) { /* */ }
  document.body.style.setProperty('--cat', hex);
}
