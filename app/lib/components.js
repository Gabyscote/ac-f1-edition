'use strict';
// Moteurs et boites de vitesses : nombre autorise par saison selon l'epoque, usure course apres course,
// remplacement quand c'est use, et penalite de grille au-dela du quota (toi et les IA).
const U = require('./util');

// regle de l'annee : engine/gearbox = { quota } (nombre par saison) ou { life } (nombre de courses par piece)
function rules(year) {
  const y = +year || 2025;
  let engine, gearbox, era;
  if (y <= 2008) { engine = { life: 2 }; gearbox = y >= 2008 ? { life: 4 } : null; era = 'v8'; }
  else if (y === 2009) { engine = { quota: 8 }; gearbox = { life: 4 }; era = 'v8'; }
  else if (y <= 2013) { engine = { quota: 8 }; gearbox = { life: 5 }; era = 'v8'; }
  else {
    const q = { 2014: 5, 2015: 4, 2016: 5, 2017: 4, 2018: 3, 2019: 3, 2020: 3, 2021: 3, 2022: 3 }[y] || 4;
    engine = { quota: q }; gearbox = y >= 2022 ? { quota: 4 } : { life: 6 }; era = 'hybrid';
  }
  return { engine, gearbox, era, pen: { engineFirst: 10, engineNext: 5, gearbox: 5, back: 15 } };
}

// quota et duree de vie (en courses) ramenes au nombre de manches reellement courues
function scaled(rule, nRounds, fullRounds) {
  if (!rule) return null;
  if (rule.life) return { quota: Math.max(1, Math.ceil(nRounds / rule.life)), life: rule.life };
  const q = Math.max(1, Math.round(rule.quota * nRounds / Math.max(nRounds, fullRounds || nRounds)));
  return { quota: q, life: nRounds / q };
}

function info(season, fullRounds) {
  const n = (season.calendar || []).filter(r => r.status !== 'skipped' && r.status !== 'missing').length;
  const R = rules(season.year);
  return { rules: R, n, engine: scaled(R.engine, n, fullRounds), gearbox: scaled(R.gearbox, n, fullRounds) };
}

function state(season, id) {
  season.components = season.components || {};
  return season.components[id] || (season.components[id] = { eng: { n: 1, wear: 0 }, gb: { n: 1, wear: 0 }, pens: 0 });
}

// apres un Grand Prix : usure de tous les partants, puis pieces a changer et penalites pour la manche suivante
function afterGp(save, roundIdx, res, fullRounds, teamRating) {
  const s = save.season;
  if (!s || !res || !res.order || (s.level && s.level !== 'F1')) return;
  if (save.settings && save.settings.components === false) return;
  const I = info(s, fullRounds);
  const rnd = U.rng('pu_' + save.id + '_' + roundIdx);
  for (const o of res.order) {
    const d = res.drivers && res.drivers[o.id];
    const st = state(s, o.id);
    const rate = teamRating ? teamRating(d && d.team) : 90;
    const rel = U.clamp(1 + (92 - (rate || 90)) / 80, 0.85, 1.25); // petites ecuries : pieces moins fiables
    const f = (0.92 + rnd() * 0.34) * rel;
    if (I.engine) { st.eng.wear += f / I.engine.life; if (rnd() < 0.03 * rel) { st.eng.wear = Math.max(st.eng.wear, 1); st.eng.failed = (st.eng.failed || 0) + 1; } }
    if (I.gearbox) { st.gb.wear += (0.92 + rnd() * 0.3) * rel / I.gearbox.life; if (rnd() < 0.02 * rel) { st.gb.wear = Math.max(st.gb.wear, 1); st.gb.failed = (st.gb.failed || 0) + 1; } }
  }
  // manche suivante (on saute les sprints : la penalite attend le prochain Grand Prix classique)
  let next = -1;
  for (let k = roundIdx + 1; k < s.calendar.length; k++) {
    const r = s.calendar[k];
    if (r.status === 'skipped' || r.status === 'missing' || r.status === 'done' || r.sprint) continue;
    next = k; break;
  }
  if (next < 0) return;
  const pens = {}, notes = [];
  for (const [id, st] of Object.entries(s.components)) {
    let p = 0;
    const why = [];
    if (I.engine && st.eng.wear >= 1) {
      st.eng.n++; st.eng.wear = 0;
      if (st.eng.n > I.engine.quota) { const first = st.eng.n === I.engine.quota + 1; p += first ? I.rules.pen.engineFirst : I.rules.pen.engineNext; why.push('moteur n°' + st.eng.n + ' (' + I.engine.quota + ' autorisés)'); }
    }
    if (I.gearbox && st.gb.wear >= 1) {
      st.gb.n++; st.gb.wear = 0;
      if (st.gb.n > I.gearbox.quota) { p += I.rules.pen.gearbox; why.push('boîte n°' + st.gb.n + ' (' + I.gearbox.quota + ' autorisées)'); }
    }
    if (p > 0) { pens[id] = p > I.rules.pen.back ? 99 : p; notes.push({ id, places: pens[id], why: why.join(' + ') }); st.pens = (st.pens || 0) + 1; }
  }
  const r = s.calendar[next];
  // penalites deja en attente (manche sprint sautee) : on les cumule
  const prev = r.gridPens || {};
  for (const [id, v] of Object.entries(prev)) pens[id] = Math.min(99, (pens[id] || 0) + v);
  if (Object.keys(pens).length) { r.gridPens = pens; r.gridNotes = (r.gridNotes || []).concat(notes); }
}

// applique les penalites de grille a un ordre de qualification (liste d'ids)
function applyGrid(order, pens) {
  if (!pens || !Object.keys(pens).length) return order.slice();
  const keyed = order.map((id, i) => ({ id, i, k: pens[id] ? (pens[id] >= 99 ? 1000 + i : i + pens[id] + 0.5) : i }));
  keyed.sort((a, b) => a.k - b.k);
  return keyed.map(x => x.id);
}

module.exports = { rules, info, state, afterGp, applyGrid };
