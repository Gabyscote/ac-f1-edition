'use strict';
// Taille du replay pendant une partie AC Paddock. Le jeu garde MAX_SIZE_MB (26 par defaut) et efface le debut de la course au-dela :
// les premiers moments forts seraient introuvables. On pose dans cfg/replay.ini la taille qu'il faut pour cette course, puis les valeurs
// du joueur reviennent a la fermeture du jeu (va-et-vient.js). Rien n'est jamais baisse, sauf la qualite d'une tres longue course.
const os = require('os');
const path = require('path');
const U = require('./util');
const Game = require('./game');
const { valeur } = require('./volant');

const MAX = 1000;       // Mo : le jeu ignore ce qui depasse
const MO = 1;           // Mo par voiture et par minute a la qualite 3 ; releves de joueurs : 0,65 a 1
const CADENCE = [8, 12, 16.7, 33.3, 66.7]; // images par seconde, par niveau de qualite
const VITESSE = 45;     // m/s de moyenne : plutot lent, pour ne pas sous-estimer la duree
const AUTOUR = 4;       // minutes avant le depart et apres l'arrivee

// o : { voitures, sessions, longueur du circuit en metres } ; null : pas de course
function minutes(o) {
  const r = (o.sessions || []).find(s => s.type === 'R');
  if (!r) return null;
  return (r.laps > 0 ? r.laps * (o.longueur || 5000) / VITESSE / 60 : r.minutes || 30) + AUTOUR;
}
function besoin(o, qualite, max) { // { taille, qualite }
  const m = minutes(o), mo = q => Math.ceil(m * o.voitures * MO * CADENCE[q] / CADENCE[3]);
  let q = qualite;
  while (q > 1 && mo(q) > max) q--;
  return { taille: Math.min(max, mo(q)), qualite: q };
}
function changements(txt, o, max) {
  if (minutes(o) == null) return [];
  const lu = (sect, key) => valeur(txt, sect, key), out = [];
  const put = (sect, key, partie) => { const base = lu(sect, key); if (base == null || +base !== partie) out.push({ sect, key, base, partie: String(partie) }); };
  const q0 = lu('QUALITY', 'LEVEL'), q = q0 != null && CADENCE[+q0] ? +q0 : 3, taille = +lu('REPLAY', 'MAX_SIZE_MB') || 26;
  const b = besoin(o, q, Math.max(max, Math.min(MAX, taille)));
  if (b.taille > taille) put('REPLAY', 'MAX_SIZE_MB', b.taille);
  if (q0 != null && b.qualite !== q) put('QUALITY', 'LEVEL', b.qualite);
  // sans enregistrement automatique, il n'y a pas de replay a garder
  if (+lu('AUTOSAVE', 'ENABLED') !== 1) put('AUTOSAVE', 'ENABLED', 1);
  if (!(+lu('AUTOSAVE', 'RACE') >= 1)) put('AUTOSAVE', 'RACE', 1);
  return out;
}

let O = null; // { data, docsAc: () => dossier }
const VV = require('./va-et-vient').creer({ nom: 'Replays', trace: () => path.join(O.data, 'replays_partie.json'), remplace: () => { /* rien a dire au joueur */ } });

// Debut d'une partie AC Paddock. Ne bloque jamais un lancement.
function debut(o) {
  if (!O) return;
  VV.essai(() => {
    if (Game.isAcRunning()) return;
    VV.nettoyer();
    const file = path.join(O.docsAc() || '', 'cfg', 'replay.ini');
    if (!U.exists(file)) return;
    // le replay en cours reste en memoire : moins gros sur un PC qui en a peu
    VV.poser(file, changements(VV.habituel(file), o, os.totalmem() > 15e9 ? MAX : 500));
  });
}
module.exports = { init: o => { O = o; }, debut, annuler: () => { if (O) VV.annuler(); }, demarrage: () => { if (O) VV.demarrage(); }, changements, besoin };
