'use strict';
// Presentation de la course pendant un week-end : essais, qualifs et course se suivent dans le meme lancement du jeu.
// Quand la course arrive, l'appli du jeu (garage.lua) envoie la vraie grille ; le launcher passe devant, joue la presentation, puis rend l'ecran au jeu.
// Phases : appel (le jeu attend) -> joue (le launcher montre) -> fini. Sans nouvelles de l'un ou de l'autre, le jeu reprend tout seul.
const Win = require('./winhelp');
const VIE = 20000;   // ms : un appel sans nouvelles du jeu n'est plus montre
let etat = null, n = 0;

function jeu(b) {                      // garage.lua : { ordre: [numeros des voitures] }, puis { etat: 1 } chaque seconde, ou { abandon: 1 }
  if (Array.isArray(b.ordre)) {
    etat = { id: ++n, phase: 'appel', ordre: b.ordre.map(Number).filter(Number.isInteger).slice(0, 80), vu: Date.now() };
    Win.devant('launcher');
  } else if (etat && b.abandon) { if (etat.phase !== 'fini') Win.devant('jeu'); etat.phase = 'fini'; }
  else if (etat) etat.vu = Date.now();
  return { phase: etat ? etat.phase : 'fini' };
}
function launcher(b) {                 // { id, phase: 'joue' | 'fini' }
  if (!etat || etat.id !== +b.id || etat.phase === 'fini') return { ok: false };
  if (b.phase === 'fini') { etat.phase = 'fini'; Win.devant('jeu'); } else if (b.phase === 'joue') etat.phase = 'joue';
  return { ok: true };
}
const appel = () => (etat && etat.phase === 'appel' && Date.now() - etat.vu < VIE ? { id: etat.id, ordre: etat.ordre } : null);
module.exports = { jeu, launcher, appel };
