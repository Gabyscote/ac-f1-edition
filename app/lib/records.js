'use strict';
// Statistiques et records d'un pilote, a partir de courses deja mises a plat (toutes categories).
// course = { pos, dnf, pole, start, fastest, points, name, flag, key, season, best }
// pos : place dans sa classe ; start : place sur la grille dans sa classe ; key : circuit.

function parseLap(t) {
  const m = String(t || '').match(/^(?:(\d+):)?(\d{1,2})[.,](\d{1,3})$/);
  if (!m) return null;
  const ms = (+(m[1] || 0) * 60 + +m[2]) * 1000 + +(m[3] + '00').slice(0, 3);
  return ms > 0 ? ms : null;
}

const at = r => ({ name: r.name || '', season: r.season || '' });

// races : dans l'ordre ou elles ont ete courues (une meme partie)
function compute(races) {
  const t = { races: 0, wins: 0, podiums: 0, poles: 0, fastest: 0, dnf: 0, points: 0, best: null };
  const rec = { winRun: 0, podRun: 0, finishRun: 0, comeback: null, firstWin: null, firstPodium: null, firstPole: null };
  const run = { win: 0, pod: 0, fin: 0 };
  const circuits = {};
  for (const r of races) {
    const pos = r.dnf ? null : r.pos;
    t.races++; t.points += r.points || 0;
    if (r.dnf) t.dnf++;
    if (pos === 1) t.wins++;
    if (pos && pos <= 3) t.podiums++;
    if (r.pole) t.poles++;
    if (r.fastest) t.fastest++;
    if (pos && (t.best == null || pos < t.best)) t.best = pos;
    run.win = pos === 1 ? run.win + 1 : 0; run.pod = pos && pos <= 3 ? run.pod + 1 : 0; run.fin = pos ? run.fin + 1 : 0;
    rec.winRun = Math.max(rec.winRun, run.win); rec.podRun = Math.max(rec.podRun, run.pod); rec.finishRun = Math.max(rec.finishRun, run.fin);
    if (pos && r.start > pos && (!rec.comeback || r.start - pos > rec.comeback.gain)) rec.comeback = Object.assign({ gain: r.start - pos, from: r.start, to: pos }, at(r));
    if (pos === 1 && !rec.firstWin) rec.firstWin = at(r);
    if (pos && pos <= 3 && !rec.firstPodium) rec.firstPodium = Object.assign({ pos }, at(r));
    if (r.pole && !rec.firstPole) rec.firstPole = at(r);
    if (r.key) {
      const c = circuits[r.key] || (circuits[r.key] = { key: r.key, name: r.name, flag: r.flag || '', races: 0, wins: 0, podiums: 0, best: null, lap: null });
      c.races++; if (pos === 1) c.wins++; if (pos && pos <= 3) c.podiums++;
      if (pos && (c.best == null || pos < c.best)) c.best = pos;
      const ms = parseLap(r.best);
      if (ms && (!c.lap || ms < c.lap.ms)) c.lap = { ms, time: String(r.best), car: r.car || '' };
    }
  }
  t.points = Math.round(t.points * 10) / 10;
  return { totals: t, records: rec, circuits: sortCircuits(Object.values(circuits)) };
}

function sortCircuits(l) { return l.sort((a, b) => b.races - a.races || (a.best || 99) - (b.best || 99)); }

// reunit les bilans de plusieurs parties : les series ne se suivent pas d'une partie a l'autre, on garde la meilleure
function merge(list) {
  const t = { races: 0, wins: 0, podiums: 0, poles: 0, fastest: 0, dnf: 0, points: 0, best: null };
  const rec = { winRun: null, podRun: null, finishRun: null, comeback: null };
  const circuits = {};
  for (const x of list) {
    for (const k of Object.keys(t)) if (k !== 'best') t[k] += x.totals[k];
    if (x.totals.best && (t.best == null || x.totals.best < t.best)) t.best = x.totals.best;
    for (const k of ['winRun', 'podRun', 'finishRun']) if (x.records[k] > (rec[k] ? rec[k].n : 0)) rec[k] = { n: x.records[k], where: x.name || '', cat: x.cat };
    const cb = x.records.comeback;
    if (cb && (!rec.comeback || cb.gain > rec.comeback.gain)) rec.comeback = Object.assign({ cat: x.cat }, cb);
    for (const c of x.circuits) {
      const o = circuits[c.key] || (circuits[c.key] = Object.assign({}, c, { races: 0, wins: 0, podiums: 0, best: null, lap: null }));
      o.races += c.races; o.wins += c.wins; o.podiums += c.podiums;
      if (c.best && (o.best == null || c.best < o.best)) o.best = c.best;
      if (c.lap && (!o.lap || c.lap.ms < o.lap.ms)) o.lap = c.lap;
    }
  }
  t.points = Math.round(t.points * 10) / 10;
  return { totals: t, records: rec, circuits: sortCircuits(Object.values(circuits)) };
}

module.exports = { compute, merge, parseLap };
