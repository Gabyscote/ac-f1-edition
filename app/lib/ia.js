'use strict';
// Pilotage des IA : quatre styles, ou des reglages un par un. Ecrits dans f1e_ia.ini a chaque course (apps.js), lus en jeu par combat.lua.
// CSP peut aussi rendre les IA « plus vives mais plus lentes et plus sujettes au tete-a-queue » (REDUCE_STABILIZATION) : coupe le temps de la course,
// puis remis (va-et-vient.js). Avec notre fin de course, le tour de rentree de CSP (AI_RACE_COOLDOWN) est mis de la meme facon : sans lui, Assetto Corsa
// coupe tes commandes, noircit l'ecran et te ramene au stand 7,5 s apres la ligne (mesure en jeu). data/ia.json : { style, choix }
const fs = require('fs');
const path = require('path');
const U = require('./util');
const Game = require('./game');
const { valeur } = require('./volant');

// chaque choix donne les valeurs lues par combat.lua (sens de chaque valeur : M.config, en tete de ce fichier)
const REGLAGES = [
  { id: 'place', label: 'Place laissée côte à côte', niveaux: [['Large', { PLACE: 1.1 }], ['Normale', { PLACE: 0.8 }], ['Juste', { PLACE: 0.5 }]] },
  { id: 'attaque', label: 'Dépassements', niveaux: [['Réfléchis', { TEMPS: 3.2, PAUSE: 30, PRUDENCE: 1.25 }], ['Normaux', { TEMPS: 2.6, PAUSE: 18, PRUDENCE: 1.1 }], ['Osés', { TEMPS: 2, PAUSE: 8, PRUDENCE: 0.9 }]] },
  { id: 'defense', label: 'Défense', niveaux: [['Aucune', { DEFENSE: 0 }], ['Légère', { DEFENSE: 1 }], ['Ferme', { DEFENSE: 2 }]] },
  { id: 'depart', label: 'Départ', niveaux: [['Très sage', { DEPART: 35 }], ['Sage', { DEPART: 22 }], ['Offensif', { DEPART: 12 }]] },
  { id: 'fautes', label: 'Fautes de pilotage', niveaux: [['Jamais', { FAUTES: 0 }], ['Rares', { FAUTES: 40 }], ['Parfois', { FAUTES: 15 }]] },
];
const STYLES = [
  { id: 'propre', label: 'Propre', desc: 'Beaucoup de place, dépassements sûrs, aucune faute provoquée.', choix: { place: 0, attaque: 0, defense: 1, depart: 0, fautes: 0, stable: true } },
  { id: 'equilibre', label: 'Équilibré', desc: 'Plus de tentatives, une défense nette et quelques rares fautes.', choix: { place: 1, attaque: 1, defense: 1, depart: 1, fautes: 1, stable: true } },
  { id: 'bagarreur', label: 'Bagarreur', desc: 'Ça tente souvent, ça ferme la porte et ça se trompe parfois.', choix: { place: 2, attaque: 2, defense: 2, depart: 2, fautes: 2, stable: true } },
  { id: 'origine', label: 'D\'origine', desc: 'Le jeu gère seul les bagarres, comme avant. Les contacts sont quand même comptés, pour comparer.', choix: null },
];
const DEFAUT = STYLES[0];

function nettoyer(d) {
  d = d || {};
  if (d.style === 'origine') return { style: 'origine', choix: Object.assign({}, DEFAUT.choix) };
  const s = STYLES.find(x => x.id === d.style && x.choix);
  if (s) return { style: s.id, choix: Object.assign({}, s.choix) };
  if (d.style !== 'perso') return { style: DEFAUT.id, choix: Object.assign({}, DEFAUT.choix) };
  const c = d.choix || {}, choix = { stable: c.stable !== false };
  for (const r of REGLAGES) choix[r.id] = [0, 1, 2].includes(+c[r.id]) ? +c[r.id] : DEFAUT.choix[r.id];
  const egal = STYLES.find(x => x.choix && Object.keys(x.choix).every(k => x.choix[k] === choix[k])); // reglages d'un style connu : c'est ce style
  return { style: egal ? egal.id : 'perso', choix };
}

// ---- etat du moteur
let O = null; // { data, docsAc: () => dossier, acRoot: () => dossier, rentree: () => notre fin de course est active }
const fichier = () => path.join(O.data, 'ia.json');
const lire = () => nettoyer(O ? U.readJson(fichier(), null) : null);
const csp = () => path.join(O.docsAc() || '', 'cfg', 'extension', 'new_behaviour.ini');
const VV = require('./va-et-vient').creer({ nom: 'Pilotage des IA', trace: () => path.join(O.data, 'ia_partie.json'), remplace: () => {} });

// compteur de tours d'origine du jeu (en haut au centre) : il compte le tour de formation comme un tour de course. Cache le temps d'une partie avec
// tour de formation, puis remis ; le HUD CMRT affiche le bon compte.
const compteur = () => path.join(O.acRoot() || '', 'system', 'cfg', 'session_info.ini');
const VC = require('./va-et-vient').creer({ nom: 'Compteur de tours', trace: () => path.join(O.data, 'compteur_partie.json'), remplace: () => {} });

// lignes de f1e_ia.ini ; rancune : numeros des voitures qui en veulent au joueur
function ini(rancune) {
  const d = lire(), out = ['IA_STYLE=' + d.style, 'IA_COMBAT=' + (d.style === 'origine' ? 0 : 1)];
  for (const r of REGLAGES) for (const [k, v] of Object.entries(r.niveaux[d.choix[r.id]][1])) out.push('IA_' + k + '=' + v);
  out.push('IA_RANCUNE=' + (rancune || []).filter(i => i > 0).join(','));
  return out;
}
const vives = txt => valeur(txt, 'AI_TWEAKS', 'REDUCE_STABILIZATION') === '1';
// Debut d'une partie ; o : { enLigne: true } = rien ne change ; { formation: true } = tour de formation. Ne bloque jamais un lancement.
function debut(o) {
  if (!O) return;
  VV.essai(() => {
    if (Game.isAcRunning()) return;
    VV.nettoyer();
    if (o && o.enLigne) return;
    const d = lire(), f = csp(), txt = U.exists(f) ? VV.habituel(f) : '', ch = [];
    if (d.style !== 'origine' && d.choix.stable && vives(txt)) ch.push({ sect: 'AI_TWEAKS', key: 'REDUCE_STABILIZATION', base: '1', partie: '0' });
    const base = valeur(txt, 'AI_RACE_COOLDOWN', 'ENABLED');
    if (O.rentree && O.rentree() && base !== '1') ch.push({ sect: 'AI_RACE_COOLDOWN', key: 'ENABLED', base, partie: '1' });
    VV.poser(f, ch);
  });
  VC.essai(() => {
    if (Game.isAcRunning()) return;
    VC.nettoyer();
    if (!o || o.enLigne || !o.formation || !U.exists(compteur())) return;
    if (valeur(VC.habituel(compteur()), 'OPTIONS', 'RACE_VISIBLE') === '1') VC.poser(compteur(), [{ sect: 'OPTIONS', key: 'RACE_VISIBLE', base: '1', partie: '0' }]);
  });
}

// ---- page « Pilotage des IA »
// bilans ecrits en jeu par combat.lua, du plus recent au plus ancien
function courses(n) {
  const dir = path.join(O.acRoot() || '', 'apps', 'lua', 'Gaby_Strategie_IA', 'data', 'ia');
  let l = [];
  try { l = fs.readdirSync(dir).filter(f => /^\d+\.json$/.test(f)); } catch (e) { return []; }
  return l.sort((a, b) => parseInt(b, 10) - parseInt(a, 10)).slice(0, n).map(f => U.readJson(path.join(dir, f), null)).filter(c => c && c.at)
    .map(c => Object.assign(c, { styleNom: (STYLES.find(s => s.id === c.style) || { label: 'À ta façon' }).label }));
}
function vue() {
  const d = lire(), f = csp();
  return { style: d.style, choix: d.choix, styles: STYLES.map(({ id, label, desc }) => ({ id, label, desc })), reglages: REGLAGES.map(r => ({ id: r.id, label: r.label, niveaux: r.niveaux.map(n => n[0]) })),
    vives: U.exists(f) && vives(VV.habituel(f)), courses: courses(4) };
}
function enregistrer(d) { U.writeJson(fichier(), nettoyer(d)); return vue(); }

module.exports = { init: o => { O = o; }, ini, debut, annuler: () => { if (O) { VV.annuler(); VC.annuler(); } }, demarrage: () => { if (O) { VV.demarrage(); VC.demarrage(); } }, vue, enregistrer, nettoyer, STYLES, REGLAGES };
