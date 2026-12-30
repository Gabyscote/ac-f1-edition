'use strict';
// Routeur : quelle page pour quelle adresse.

// musique de chaque ecran (bande originale F1 2021)
const SCENES = { '#/': 'main_theme', '#/parties': 'main_menu', '#/carriere': 'career', '#/ecurie': 'career', '#/championnat': 'grand_prix', '#/rapide': 'grand_prix',
  '#/contre-la-montre': 'time_trial', '#/pilote': 'customization', '#/reglages': 'options', '#/course-libre': 'time_trial', '#/mode-photo': 'showroom', '#/diag': 'options', '#/volant': 'options', '#/touches': 'options', '#/categories': 'options', '#/graphismes': 'options', '#/ia': 'options', '#/affichage': 'options', '#/showroom': 'showroom' };
function sceneForHub(s) {
  if (s.seasonOver) { const h2 = (s.history || [])[(s.history || []).length - 1] || {}; return h2.champion || (h2.pos && h2.pos <= 3) ? 'podium_premium' : 'podium'; }
  return s.type === 'career' || s.type === 'myteam' ? 'career' : 'grand_prix';
}
function sceneForRoute() {
  const hsh = location.hash || '#/';
  if (hsh.startsWith('#/partie/')) { if (window.CUR) FX.setScene(sceneForHub(window.CUR)); return; }
  FX.setScene(SCENES[hsh] || SCENES[hsh.replace(/\/[^/]+$/, '')] || 'main_menu');
}
// une carriere, un championnat ou une course lances depuis l'accueil d'une categorie restent dans cette categorie
function inCat(cat, render) { catTheme(catColor(cat)); return render(); }
// adresses, de la plus precise a la plus generale ; m : morceaux trouves dans l'adresse
const ROUTES = [
  [/^#\/$/, () => renderHome()],
  // jouer
  [/^#\/partie\/([^/]+)(?:\/(\w+))?/, m => renderHub(m[1], m[2])],
  [/^#\/parties$/, () => renderSaves()],
  [/^#\/carriere$/, () => { CAREER_CAT = null; return renderCareer(); }],
  [/^#\/carriere\/(\w+)$/, m => CAT_LEVEL[m[1]] ? inCat(CAREER_CAT = m[1], renderCareer) : renderHome()],
  [/^#\/championnat$/, () => renderChampionship()],
  [/^#\/championnat\/(\w+)$/, m => CAT_LEVEL[m[1]] ? (PRESET_LEVEL = CAT_LEVEL[m[1]], inCat(m[1], renderChampionship)) : renderHome()],
  [/^#\/rapide$/, () => renderQuick()],
  [/^#\/rapide\/(\w+)$/, m => CAT_LEVEL[m[1]] ? (PRESET_LEVEL = CAT_LEVEL[m[1]], inCat(m[1], renderQuick)) : renderHome()],
  [/^#\/ecurie$/, () => renderMyTeam()],
  [/^#\/course-perso$/, () => renderPerso()],
  [/^#\/course-libre$/, () => renderPerso(true)],
  [/^#\/mode-photo$/, () => renderModePhoto()],
  [/^#\/defis$/, () => renderDefis()],
  [/^#\/sur-mesure$/, () => renderSurMesure()],
  [/^#\/sur-mesure\/nouveau$/, () => renderPerso(false, true)],
  [/^#\/sur-mesure\/([^/]+)$/, m => renderSurMesureHub(decodeURIComponent(m[1]))],
  [/^#\/contre-la-montre$/, () => renderTimeTrial()],
  [/^#\/multi$/, () => renderMulti()],
  // endurance et GT
  [/^#\/(endurance|gt)\/nouvelle\/(quick|championship|career)$/, m => renderEnduNew(m[2], m[1])],
  [/^#\/(endurance|gt)\/carriere$/, m => renderEnduCareers(m[1])],
  [/^#\/(endurance|gt)\/parties$/, m => renderEnduSaves(m[1])],
  [/^#\/endurance\/([^/]+)(?:\/(\w+))?$/, m => renderEnduHub(decodeURIComponent(m[1]), m[2])],
  // garage
  [/^#\/showroom$/, () => renderShowroom()],
  [/^#\/showroom\/([^/]+)$/, m => renderShowroomCar(decodeURIComponent(m[1]))],
  [/^#\/pilote$/, () => renderProfile()],
  [/^#\/bibliotheque$/, () => renderLibrary()],
  [/^#\/stats$/, () => renderStats()],
  [/^#\/temps-perdu(?:\/(\w+))?$/, m => renderLostTime(m[1])],
  [/^#\/moments(?:\/(\d+))?$/, m => renderMoments(m[1])],
  // contenu et reglages
  [/^#\/categories$/, () => renderPacks()],
  [/^#\/trouver(?:\?(?:q=(.*))?)?$/, m => renderFinder(decodeURIComponent(m[1] || ''))],
  [/^#\/installer$/, () => renderInstaller()],
  [/^#\/contenu$/, () => renderMissing()],
  [/^#\/reglages$/, () => renderSettings()],
  [/^#\/volant$/, () => renderVolant()],
  [/^#\/touches$/, () => renderTouches()],
  [/^#\/ia$/, () => renderIa()],
  [/^#\/graphismes$/, () => renderGraphismes()],
  [/^#\/affichage$/, () => renderAffichage()],
  [/^#\/analyse-ia$/, () => renderAiAnalysis()],
  [/^#\/diag$/, () => renderDiag()],
];
async function route() {
  const hsh = location.hash || '#/';
  if (!hsh.startsWith('#/partie/')) sceneForRoute();
  BACK = null;
  PRESET_LEVEL = null;
  KEYHOOK = null;
  // on quitte la page qui suit une seance : le suivi s'arrete (sinon la fenetre du contre-la-montre suivait jusque dans une carriere)
  const pollPage = POLL_HASH && (POLL_HASH.startsWith('#/partie/') ? (POLL_HASH.match(/^#\/partie\/[^/]+/) || [''])[0] : POLL_HASH);
  if (POLL && !(pollPage && hsh.startsWith(pollPage))) { clearInterval(POLL); POLL = null; POLL_HASH = null; document.querySelectorAll('.overlay').forEach(o => o.remove()); }
  if (!POLL) FX.setRace(false);
  if (!STATE) await loadState();
  for (const [re, render] of ROUTES) { const m = hsh.match(re); if (m) return safe(() => render(m)); }
  return safe(renderHome); // adresse inconnue : l'accueil
}
// les autres pages reprennent la couleur de la categorie choisie sur l'ecran principal
window.addEventListener('hashchange', () => { if ((location.hash || '#/') !== '#/' && !/^#\/(endurance|gt|championnat\/|rapide\/|carriere\/|partie\/)/.test(location.hash)) catTheme(catColor(homeCat())); setTimeout(hintsUi, 50); });
