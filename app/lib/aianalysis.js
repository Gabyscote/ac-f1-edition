'use strict';
// Analyse des IA apres chaque course : rythme par rapport a toi, ecarts entre voitures, depassements, incidents, abandons.
// Sert a proposer des reglages (niveau, ecart entre ecuries, agressivite, anti-glisse) et a retrouver le meilleur « combo ».

const med = a => { const s = a.filter(x => x != null && isFinite(x)).sort((x, y) => x - y); return s.length ? s[s.length >> 1] : null; };
const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
const sd = a => { if (a.length < 2) return 0; const m = mean(a); return Math.sqrt(mean(a.map(x => (x - m) ** 2))); };
const r2 = x => x == null ? null : Math.round(x * 100) / 100;

// Cibles d'une course « realiste » (valeurs de depart, ajustables)
const TARGET = { gap: 0, spreadPct: [0.45, 1.1], overtakes: [0.05, 0.30], incidents: [0, 2.5], dnf: [0, 0.12] };

function analyse(ev, parsed, settings) {
  const race = parsed && parsed.race;
  if (!race || !race.lapTimes || !race.leaderLaps || race.leaderLaps < 3) return null;
  const n = ev.entries.length;
  const pi = ev.entries.findIndex(e => e.isPlayer);
  const ai = Array.from({ length: n }, (_, i) => i).filter(i => i !== pi);
  const pace = race.pace || [];
  const aiPace = ai.map(i => pace[i]).filter(Boolean);
  const aiMed = med(aiPace);
  const myPace = pi >= 0 ? pace[pi] : null;
  const gapPct = aiMed && myPace ? (myPace / aiMed - 1) * 100 : null;          // + : tu es plus lent que les IA
  const spreadPct = aiMed && aiPace.length > 3 ? sd(aiPace.map(p => (p / aiMed - 1) * 100)) : null;
  // tours hors rythme sans arret (incidents) ; les tours sous voiture de securite (la plupart des voitures lentes) sont ignores
  const L = race.leaderLaps;
  const slow = (car, k) => { const t = (race.lapTimes[car] || [])[k]; const p = pace[car]; return t && p ? t.t > p * 1.12 : false; };
  let incidents = 0, carLaps = 0, scLaps = 0;
  for (let k = 1; k < L; k++) {
    const cars = ai.filter(i => (race.lapTimes[i] || [])[k]);
    if (!cars.length) continue;
    if (cars.filter(i => slow(i, k)).length > cars.length * 0.6) { scLaps++; continue; }
    for (const i of cars) {
      carLaps++;
      const cur = race.lapTimes[i][k], prev = race.lapTimes[i][k - 1];
      const pit = (cur.tyre && prev && prev.tyre && cur.tyre !== prev.tyre) || (race.lapTimes[i][k + 1] && cur.tyre && race.lapTimes[i][k + 1].tyre && race.lapTimes[i][k + 1].tyre !== cur.tyre);
      if (pit || cur.t > (pace[i] || 1e12) * 1.5) continue;       // arret au stand ou tour de stand : pas un incident
      if (slow(i, k)) incidents++;
    }
  }
  // depassements : places gagnees par les IA d'un tour a l'autre (hors tours d'arret)
  let gains = 0;
  for (const i of ai) {
    const P = race.positions[i] || [], T = race.lapTimes[i] || [];
    for (let k = 1; k < P.length; k++) {
      if (slow(i, k) || slow(i, k - 1) || (T[k] && T[k - 1] && T[k].tyre !== T[k - 1].tyre)) continue;
      if (P[k] < P[k - 1]) gains += P[k - 1] - P[k];
    }
  }
  const overtakes = ai.length && L ? gains / (ai.length * L) : null;
  const dnf = ai.length ? race.rows.filter(r => r.car !== pi && r.dnf).length / ai.length : 0;
  // ta course est « propre » : tu l'as finie, avec un rythme mesurable. Sinon ton rythme ne dit rien sur le niveau des IA.
  const mine = race.rows.find(r => r.car === pi);
  const clean = !!(mine && !mine.dnf && race.completed && myPace && (mine.laps || 0) >= L * 0.9);
  const m = {
    when: Date.now(), clean, track: ev.track, layout: ev.layout, laps: L, cars: n, scLaps,
    gapPct: r2(gapPct), spreadPct: r2(spreadPct), overtakes: r2(overtakes), incidents: carLaps ? r2(incidents / carLaps * 100) : null, dnf: r2(dnf),
    settings: { difficulty: settings.difficulty, spread: settings.spread, aggression: settings.aggression, aiAssist: settings.aiAssist != null ? settings.aiAssist : 1, perfScale: settings.perfScale != null ? settings.perfScale : 1, adaptive: settings.adaptive !== false },
  };
  m.score = score(m);
  return m;
}

// 0 = parfait ; plus c'est haut, plus la course s'ecarte d'une course realiste
function score(m) {
  const band = (v, [lo, hi], w) => v == null ? 0 : (v < lo ? (lo - v) / Math.max(lo, 0.01) : v > hi ? (v - hi) / Math.max(hi, 0.01) : 0) * w;
  return r2(Math.abs(m.gapPct || 0) * 2 + band(m.spreadPct, TARGET.spreadPct, 1.5) + band(m.overtakes, TARGET.overtakes, 1.5) + band(m.incidents, TARGET.incidents, 1.5) + band(m.dnf, TARGET.dnf, 2));
}

// Reglages conseilles pour la prochaine course (a partir des 3 dernieres courses de la meme serie de reglages)
function advise(history, current) {
  const last = history.slice(-3);
  if (!last.length) return { notes: ['Pas encore de course analysée : fais une course complète puis reviens ici.'], propose: null, best: null };
  const avg = k => { const v = last.map(x => x[k]).filter(x => x != null); return v.length ? mean(v) : null; };
  const gap = avg('gapPct'), spread = avg('spreadPct'), ot = avg('overtakes'), inc = avg('incidents'), dnf = avg('dnf');
  const notes = [], p = { difficulty: current.difficulty, spread: current.spread, aggression: current.aggression, aiAssist: current.aiAssist != null ? current.aiAssist : 1 };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  if (gap != null && Math.abs(gap) > 0.4) {
    // 1 % de temps au tour ~ 3,3 niveaux IA
    const d = Math.round(clamp(gap * 3.3 * 0.7, -8, 8));
    p.difficulty = clamp(current.difficulty - d, 0, 110);
    notes.push(gap > 0 ? 'Tu es ' + r2(gap) + ' % plus lent que les IA : niveau ' + (d > 0 ? 'baissé' : 'inchangé') + ' de ' + Math.abs(d) + '.' : 'Tu es ' + r2(-gap) + ' % plus rapide que les IA : niveau monté de ' + Math.abs(d) + '.');
  } else if (gap != null) notes.push('Ton rythme est proche des IA (' + (gap >= 0 ? '+' : '') + r2(gap) + ' %) : le niveau est bon.');
  if (spread != null && spread > TARGET.spreadPct[1] * 1.4) { p.spread = clamp(current.spread - 2, 0, 15); notes.push('Écarts entre voitures trop grands (' + r2(spread) + ' %) : écart entre écuries réduit.'); }
  else if (spread != null && spread < TARGET.spreadPct[0] * 0.7) { p.spread = clamp(current.spread + 2, 0, 15); notes.push('Voitures trop groupées (' + r2(spread) + ' %) : écart entre écuries augmenté.'); }
  if (ot != null && ot > TARGET.overtakes[1] * 1.5) { p.aggression = clamp(current.aggression - 10, 0, 100); notes.push('Beaucoup trop de dépassements (' + r2(ot) + ' par tour et par voiture) : agressivité baissée.'); }
  else if (ot != null && ot < TARGET.overtakes[0]) { p.aggression = clamp(current.aggression + 8, 0, 100); notes.push('Très peu de dépassements (' + r2(ot) + ') : agressivité augmentée.'); }
  if ((inc != null && inc > TARGET.incidents[1] * 1.6) || (dnf != null && dnf > TARGET.dnf[1] * 1.6)) {
    p.aggression = clamp(Math.min(p.aggression, current.aggression) - 10, 0, 100);
    p.aiAssist = clamp((current.aiAssist != null ? current.aiAssist : 1) + 1, 0, 2);
    notes.push('Trop d\'incidents / d\'abandons chez les IA (' + r2(inc) + ' pour 100 tours, ' + Math.round((dnf || 0) * 100) + ' % d\'abandons) : agressivité baissée et anti-glisse renforcé.');
  }
  const best = history.slice().sort((a, b) => a.score - b.score)[0];
  const same = JSON.stringify(p) === JSON.stringify({ difficulty: current.difficulty, spread: current.spread, aggression: current.aggression, aiAssist: current.aiAssist != null ? current.aiAssist : 1 });
  if (same && !notes.length) notes.push('Rien à changer : les IA se comportent comme prévu.');
  return { notes, propose: same ? null : p, best: best ? { score: best.score, when: best.when, track: best.track, settings: best.settings } : null };
}

// Reglage automatique (apres chaque course) : vise des IA realistes (peu de crashs, quelques dossards rapides, du rythme, des ecarts raisonnables,
// des bagarres) en regardant surtout les IA entre elles. Ton propre rythme ne compte que si tu as fini une course propre, et seulement un peu.
// samples : courses analysees de cette partie ; current : reglages actuels. Retourne { propose, notes } (propose = null si rien a changer).
function autoAdvise(samples, current) {
  const key = s => [s.difficulty, s.spread, s.aggression, s.aiAssist != null ? s.aiAssist : 1].join('/');
  const curKey = key(current);
  // on ne juge que les courses faites avec les reglages actuels
  const same = samples.filter(x => x.settings && key(x.settings) === curKey).slice(-3);
  if (!same.length) return { propose: null, notes: [] };
  const avg = k => { const v = same.map(x => x[k]).filter(x => x != null); return v.length ? mean(v) : null; };
  const spread = avg('spreadPct'), ot = avg('overtakes'), inc = avg('incidents'), dnf = avg('dnf');
  const lastS = same[same.length - 1];
  const extreme = (inc != null && inc > TARGET.incidents[1] * 2.2) || (dnf != null && dnf > TARGET.dnf[1] * 2);
  if (same.length < 2 && !extreme) return { propose: null, notes: ['Une course analysée avec ces réglages : on attend la suivante pour ajuster.'] };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const p = { difficulty: current.difficulty, spread: current.spread, aggression: current.aggression, aiAssist: current.aiAssist != null ? current.aiAssist : 1 };
  const notes = [];
  // 1) trop de crashs / d'abandons : on calme les IA d'abord, c'est le plus genant
  if ((inc != null && inc > TARGET.incidents[1] * 1.5) || (dnf != null && dnf > TARGET.dnf[1] * 1.5)) {
    p.aggression = clamp(current.aggression - 8, 0, 100);
    if (p.aiAssist < 2) p.aiAssist += 1;
    notes.push('Trop de sorties de piste ou d\'abandons chez les IA : agressivité baissée' + (p.aiAssist !== current.aiAssist ? ', anti-glisse renforcé.' : '.'));
  } else {
    // 2) pas de crash : on cherche plus de bagarres
    if (ot != null && ot < TARGET.overtakes[0] && (dnf == null || dnf < TARGET.dnf[1])) { p.aggression = clamp(current.aggression + 5, 0, 80); notes.push('Peu de dépassements : agressivité augmentée un peu.'); }
    else if (ot != null && ot > TARGET.overtakes[1] * 1.5) { p.aggression = clamp(current.aggression - 5, 0, 100); notes.push('Trop de dépassements : agressivité baissée un peu.'); }
    // 3) anti-glisse allege si tout est calme depuis plusieurs courses (les IA sont plus naturelles)
    if (same.length >= 3 && (inc == null || inc < 0.4) && (dnf == null || dnf === 0) && p.aiAssist > 1 && p.aggression === current.aggression) { p.aiAssist = 1; notes.push('Course très calme depuis 3 courses : anti-glisse remis à Normal.'); }
  }
  // 4) ecart entre voitures
  if (spread != null && spread > TARGET.spreadPct[1] * 1.3) { p.spread = clamp(current.spread - 1, 0, 15); notes.push('Voitures trop dispersées : écart entre écuries réduit.'); }
  else if (spread != null && spread < TARGET.spreadPct[0] * 0.75) { p.spread = clamp(current.spread + 1, 0, 15); notes.push('Voitures trop groupées : écart entre écuries augmenté.'); }
  // 5) niveau : seulement si tes deux dernieres courses sont propres et vont dans le meme sens (un mauvais week-end ne change rien)
  const cl = same.filter(x => x.clean && x.gapPct != null).slice(-2);
  if (cl.length === 2 && cl.every(x => x.gapPct > 0.7) || cl.length === 2 && cl.every(x => x.gapPct < -0.7)) {
    const g = mean(cl.map(x => x.gapPct)), d = Math.round(clamp(g * 3.3 * 0.4, -3, 3));
    if (d) { p.difficulty = clamp(current.difficulty - d, 0, 110); notes.push('Tes deux dernières courses propres ' + (g > 0 ? 'plus lentes' : 'plus rapides') + ' que les IA : niveau ' + (d > 0 ? 'baissé' : 'relevé') + ' de ' + Math.abs(d) + '.'); }
  }
  return { propose: key(p) === curKey ? null : p, notes };
}

module.exports = { analyse, advise, autoAdvise, score, TARGET };
