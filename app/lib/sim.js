'use strict';
// Simulation des seances non jouees (courses passees, autres categories, fin de course abandonnee)
const U = require('./util');

function perfOf(e) {
  if (e.level != null) return e.level;
  if (e.perf != null) return e.perf;
  return 90;
}

// entries : [{id, level|perf, rating}] ; renvoie un ordre (ids)
function quali(entries, seed, opts) {
  opts = opts || {};
  const r = U.rng('q_' + seed);
  const noise = opts.wet ? 3.5 : 2.2;
  return entries.map(e => ({ id: e.id, s: perfOf(e) + (r() + r() - 1) * noise + (opts.bonus && opts.bonus[e.id] || 0) }))
    .sort((a, b) => b.s - a.s).map(x => x.id);
}

// Course : grille (ids dans l'ordre de depart) -> [{id, dnf}]
function race(entries, grid, seed, opts) {
  opts = opts || {};
  const r = U.rng('r_' + seed);
  const year = opts.year || 2020;
  const baseDnf = (year <= 2010 ? 0.14 : year <= 2016 ? 0.11 : year <= 2021 ? 0.085 : 0.065) /* taux d'abandon reels de chaque epoque */ * (opts.wet ? 1.8 : 1) * (opts.sprint ? 0.4 : 1);
  const byId = {};
  entries.forEach(e => { byId[e.id] = e; });
  const gridPos = {};
  (grid || entries.map(e => e.id)).forEach((id, i) => { gridPos[id] = i; });
  // fin de course simulee : plus la course est avancee, plus l'ordre actuel compte (et moins il reste de casses)
  const done = U.clamp(opts.done || 0, 0, 0.95);
  const noise = (opts.wet ? 4.5 : 3.2) * (1 - done * 0.8);
  const gridW = 0.18 + done * 2.5;
  const rows = entries.map(e => {
    const rel = e.reliability != null ? e.reliability : 1;
    const dnf = r() < baseDnf * (1 - done) / U.clamp(rel, 0.3, 2);
    const s = perfOf(e) * 1.0 - (gridPos[e.id] || 0) * gridW + (r() + r() + r() - 1.5) * noise + (opts.bonus && opts.bonus[e.id] || 0);
    return { id: e.id, s, dnf };
  });
  rows.sort((a, b) => (a.dnf - b.dnf) || (b.s - a.s));
  // meilleur tour : parmi le top 10, un peu au hasard
  const fin = rows.filter(x => !x.dnf);
  const fl = fin.length ? fin[Math.min(fin.length - 1, Math.floor(Math.pow(r(), 2) * Math.min(10, fin.length)))].id : null;
  return { order: rows.map(x => ({ id: x.id, dnf: x.dnf })), fastest: fl };
}

module.exports = { quali, race };
