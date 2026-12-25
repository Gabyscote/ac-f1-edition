'use strict';
// Formats de qualifications : une seule seance, ou Q1 / Q2 / Q3 (durees officielles ou choisies).
// Les trois phases tiennent dans une seule seance d'Assetto Corsa : l'appli Strategie IA (qualifs.lua) arrete les elimines.
// Les chronos se gardent d'une phase a l'autre, pour que l'ordre d'arrivee soit exactement la grille construite par le jeu.
const FORMATS = [['single', 'Une seule séance'], ['q3', 'Q1, Q2, Q3 officielles (18, 15 et 12 min)'], ['custom', 'Q1, Q2, Q3, durées au choix']];
const REAL = [18, 15, 12], SHORT = [5, 4, 3];
const FIRST_YEAR = 2006; // avant, un seul tour ou une seule seance

const min = (v, d) => { const n = Math.round(+v); return n > 0 ? Math.min(60, Math.max(2, n)) : d; };
function stages(st, level, year) {
  if ((level && level !== 'F1') || year < FIRST_YEAR || !st) return null;
  if (st.qualiFormat === 'q3') return REAL.slice();
  if (st.qualiFormat === 'custom') return [min(st.q1Min, SHORT[0]), min(st.q2Min, SHORT[1]), min(st.q3Min, SHORT[2])];
  return null;
}
const total = s => s.reduce((a, b) => a + b, 0);
// voitures gardees apres Q1 et apres Q2 (meme calcul dans qualifs.lua)
function cuts(n) { return n >= 16 ? [10 + Math.floor((n - 10) / 2), 10] : [Math.ceil(n * 0.75), Math.ceil(n * 0.5)]; }
function phase(pos, n) { const c = cuts(n); return pos > c[0] ? 1 : pos > c[1] ? 2 : 3; }

module.exports = { FORMATS, REAL, SHORT, FIRST_YEAR, stages, total, cuts, phase };
