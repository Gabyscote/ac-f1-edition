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
  else if (y <= 2013) { engine = { quota: 8 }; gearbox = { life: y <= 2010 ? 4 : 5 }; era = 'v8'; }
  else {
    const q = { 2014: 5, 2015: 4, 2016: 5, 2017: 4, 2018: 3, 2019: 3, 2020: 3, 2021: 3, 2022: 3 }[y] || 4;
    engine = { quota: q }; gearbox = y >= 2022 ? { quota: 4 } : { life: 6 }; era = 'hybrid';
  }
  // elements du groupe propulseur hybride (le joueur les gere un par un ; les IA restent sur moteur + boite)
  let extra = null;
  if (era === 'hybrid') {
    // 2014-2016 : un quota pour tout ; 2017-2025 : 2 batteries et 2 electroniques ; 2018-2019 : 2 MGU-K ;
    // 2026 : 4 moteurs et turbos, 3 MGU-K, batteries et electroniques (allocation 2026, un element bonus compris)
    const q = engine.quota, small = y <= 2016 ? q : (y >= 2026 ? 3 : 2);
    const mk = y >= 2026 ? 3 : (y === 2018 || y === 2019 ? 2 : q);
    extra = { tc: { quota: q }, mk: { quota: mk }, es: { quota: small }, ce: { quota: small } };
    if (y < 2026) extra.mh = { quota: q };
  }
  // V8 (2007-2013) : 10 places a chaque moteur en trop ; hybride : 10 places pour le premier element en trop, puis 5
  return { engine, gearbox, era, extra, pen: { engineFirst: 10, engineNext: era === 'v8' ? 10 : 5, gearbox: 5, back: 15 } };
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
  const extra = {};
  for (const [k, r] of Object.entries(R.extra || {})) extra[k] = scaled(r, n, fullRounds);
  return { rules: R, n, engine: scaled(R.engine, n, fullRounds), gearbox: scaled(R.gearbox, n, fullRounds), extra };
}

function state(season, id) {
  season.components = season.components || {};
  return season.components[id] || (season.components[id] = { eng: { n: 1, wear: 0 }, gb: { n: 1, wear: 0 }, pens: 0 });
}


// ---- exemplaires (le joueur choisit lesquels monter) ----
const KINDS = { eng: { label: 'Moteur thermique', plural: 'moteurs', nom: 'moteur', w: 3.5, base: 0.01 }, gb: { label: 'Boîte de vitesses', plural: 'boîtes', nom: 'boîte', w: 1.5, base: 0.01 },
  tc: { label: 'Turbo', plural: 'turbos', nom: 'turbo', w: 0.8, base: 0.004 }, mh: { label: 'MGU-H', plural: 'MGU-H', nom: 'MGU-H', w: 0.6, base: 0.004 },
  mk: { label: 'MGU-K', plural: 'MGU-K', nom: 'MGU-K', w: 1.0, base: 0.004 }, es: { label: 'Batterie (stockage d\'énergie)', plural: 'batteries', nom: 'batterie', w: 0.8, base: 0.004 },
  ce: { label: 'Électronique de contrôle', plural: 'boîtiers', nom: 'électronique', w: 0.3, base: 0.004 } };
const ORDER = ['eng', 'tc', 'mh', 'mk', 'es', 'ce', 'gb'];
function partRule(I, k) { return k === 'eng' ? I.engine : k === 'gb' ? I.gearbox : (I.extra || {})[k] || null; }
function playerKeys(I) { return ORDER.filter(k => partRule(I, k)); }
function ensureExtras(st, I) { for (const k of Object.keys(I.extra || {})) if (!st[k]) st[k] = { n: 1, wear: 0 }; }
function ensure(st, k) {
  const c = st[k];
  if (!c.units) { c.units = []; for (let i = 1; i <= c.n; i++) c.units.push({ n: i, wear: i === c.n ? c.wear : 1, dead: i !== c.n }); }
  return c.units;
}
function used(st, k) { return st[k].units ? st[k].units.length : st[k].n; }
function syncCur(st, k) { const c = st[k]; if (c.units && c.units[c.n - 1]) c.units[c.n - 1].wear = c.wear; }
// pose un exemplaire neuf (l'ancien reste dans la caisse, use)
function pushNew(st, k) {
  const c = st[k]; ensure(st, k); syncCur(st, k);
  if (c.wear >= 1) c.units[c.n - 1].dead = true;
  c.units.push({ n: c.units.length + 1, wear: 0 });
  c.n = c.units.length; c.wear = 0;
}
// usure -> perte de puissance (%) ; risque de panne selon l'usure en fin de course
function lossPct(w, kind) { const x = Math.max(0, Math.min(1, (w - 0.35) / 0.65)); return KINDS[kind].w * Math.pow(x, 1.6); }
function failProb(wEnd, kind) { const x = Math.max(0, Math.min(1, (wEnd - 0.85) / 0.45)); const b = KINDS[kind || 'eng'].base; return b + (1 - b) * x * x; }
function wearStep(I, k) { const R = partRule(I, k); return R ? 1.05 / R.life : 0; }
function penaltyFor(I, k, usedAfter) {
  const R = partRule(I, k);
  if (!R || usedAfter <= R.quota) return 0;
  return k === 'gb' ? I.rules.pen.gearbox : (usedAfter === R.quota + 1 ? I.rules.pen.engineFirst : I.rules.pen.engineNext);
}
function nextRoundIdx(s) {
  for (let k = 0; k < (s.calendar || []).length; k++) { const r = s.calendar[k]; if (r.status === 'skipped' || r.status === 'missing' || r.status === 'done' || r.sprint) continue; return k; }
  return -1;
}
function locked(save, s, idx) {
  if (idx < 0) return 'Plus de Grand Prix à venir';
  const r = s.calendar[idx];
  if (r.qualif || (r.results && Object.keys(r.results).length)) return 'Week-end entamé : pièces verrouillées (parc fermé)';
  return null;
}
function addPen(r, pens) { r.gridPens = r.gridPens || {}; const v = (r.gridPens.player || 0) + pens; r.gridPens.player = v; return v; }
// vue pour l'interface
function view(save, fullRounds) {
  const s = save.season;
  if (!s || (s.level && s.level !== 'F1') || (save.settings && save.settings.components === false)) return { enabled: false };
  const I = info(s, fullRounds);
  const st = state(s, 'player');
  const idx = nextRoundIdx(s);
  const out = { enabled: true, auto: !!(save.settings && save.settings.partsAuto), roundIdx: idx, round: idx >= 0 ? s.calendar[idx].gp : null, locked: locked(save, s, idx), parts: [] };
  const fit = idx >= 0 ? ((s.calendar[idx].puFit) || {}) : {};
  ensureExtras(st, I);
  for (const k of playerKeys(I)) {
    const R = partRule(I, k);
    ensure(st, k); syncCur(st, k);
    const c = st[k];
    const mid = Math.min(1.3, c.wear + wearStep(I, k) / 2), end = c.wear + wearStep(I, k);
    out.parts.push({
      kind: k, label: KINDS[k].label, plural: KINDS[k].plural, quota: R.quota, used: c.units.length, cur: c.n,
      units: c.units.map(u => ({ n: u.n, wear: Math.round((u.n === c.n ? c.wear : u.wear) * 100), dead: !!u.dead || (u.n !== c.n && u.wear >= 1) })),
      loss: Math.round(lossPct(mid, k) * 100) / 100, risk: Math.round(failProb(end, k) * 100),
      newPenalty: penaltyFor(I, k, c.units.length + 1), fitted: fit[k] || null });
  }
  out.gridPen = idx >= 0 && s.calendar[idx].gridPens ? (s.calendar[idx].gridPens.player || 0) : 0;
  return out;
}
// monte un exemplaire pour la prochaine manche : which = 'new' ou numero d'un exemplaire deja sorti
function fit(save, kind, which, fullRounds) {
  const s = save.season;
  if (!KINDS[kind]) throw new Error('Pièce inconnue');
  const I = info(s, fullRounds);
  const idx = nextRoundIdx(s);
  const lock = locked(save, s, idx);
  if (lock) throw new Error(lock);
  const r = s.calendar[idx];
  const st = state(s, 'player');
  ensureExtras(st, I);
  const R = partRule(I, kind);
  if (!R) throw new Error('Pas de ' + KINDS[kind].label.toLowerCase() + ' à gérer cette année');
  ensure(st, kind); syncCur(st, kind);
  r.puFit = r.puFit || {};
  // annule le montage precedent de ce week-end (exemplaire neuf encore intact -> on le retire, penalite rendue)
  const prev = r.puFit[kind];
  if (prev) {
    const c0 = st[kind];
    if (prev.created && c0.units.length === prev.created && c0.units[c0.units.length - 1].wear === 0) {
      c0.units.pop();
      if (prev.places) { r.gridPens.player = Math.max(0, (r.gridPens.player || 0) - prev.places); if (!r.gridPens.player) delete r.gridPens.player; if (!Object.keys(r.gridPens).length) delete r.gridPens; }
      if (r.gridNotes) r.gridNotes = r.gridNotes.filter(n => !(n.id === 'player' && n.kind === kind));
      c0.n = prev.from; c0.wear = c0.units[prev.from - 1].wear;
    }
    delete r.puFit[kind];
  }
  const c = st[kind];
  if (which === 'new') {
    const from = c.n, places = penaltyFor(I, kind, c.units.length + 1);
    pushNew(st, kind);
    r.puFit[kind] = { created: c.units.length, from, places };
    if (places) { const t = addPen(r, places); if (t > I.rules.pen.back) r.gridPens.player = 99; r.gridNotes = (r.gridNotes || []).concat([{ id: 'player', kind, places, why: KINDS[kind].nom + ' n°' + c.units.length + ' (' + R.quota + ' autorisé' + (R.quota > 1 ? 's' : '') + ')' }]); }
  } else {
    const n = +which, u = c.units[n - 1];
    if (!u) throw new Error('Exemplaire introuvable');
    if (u.dead || (n !== c.n && u.wear >= 1)) throw new Error('Cet exemplaire est hors d\'usage');
    syncCur(st, kind);
    c.n = n; c.wear = u.wear;
    r.puFit[kind] = { reused: n };
  }
  return view(save, fullRounds);
}
// mode automatique : l'ecurie change une piece trop usee avant le week-end
function autoFit(save, fullRounds) {
  if (!(save.settings && save.settings.partsAuto)) return;
  const s = save.season;
  if (!s || (s.level && s.level !== 'F1')) return;
  const v = view(save, fullRounds);
  if (!v.enabled || v.locked) return;
  for (const p of v.parts) { const cur = p.units.find(u => u.n === p.cur); if (cur && cur.wear >= 80 && !(p.fitted && p.fitted.created)) { try { fit(save, p.kind, 'new', fullRounds); } catch (e) { /* */ } } }
}
// avant le lancement : perte de puissance et panne eventuelle de la course
function prelaunch(save, ev, fullRounds) {
  const s = save.season;
  if (!s || (s.level && s.level !== 'F1') || (save.settings && save.settings.components === false) || save.type === 'quick') return null;
  const I = info(s, fullRounds);
  const st = state(s, 'player');
  const rnd = U.rng('pf_' + (ev.id || '') + '_' + ev.roundIdx);
  let loss = 0, fail = null;
  ensureExtras(st, I);
  for (const k of playerKeys(I)) {
    const w0 = st[k].wear, dw = wearStep(I, k);
    loss += lossPct(w0 + dw / 2, k);
    if (ev.sessions && ev.sessions.some(x => x.type === 'R')) {
      if (rnd() < failProb(w0 + dw, k)) { const frac = Math.round((0.18 + 0.72 * rnd()) * 100) / 100; if (!fail || frac < fail.frac) fail = { kind: k, frac }; }
    }
  }
  return { loss: Math.round(loss * 100) / 100, fail };
}

// apres un Grand Prix : usure de tous les partants, puis pieces a changer et penalites pour la manche suivante
function afterGp(save, roundIdx, res, fullRounds, teamRating, extra) {
  extra = extra || {};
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
    const mine = o.id === 'player';
    if (I.engine) { st.eng.wear += f / I.engine.life; }
    if (I.gearbox) { st.gb.wear += (0.92 + rnd() * 0.3) * rel / I.gearbox.life; }
    if (mine) { ensureExtras(st, I); for (const k of Object.keys(I.extra || {})) st[k].wear += (0.92 + rnd() * 0.3) * rel / I.extra[k].life; }
    // pannes : joueur en course reelle = celle decidee avant le depart (lancee en jeu) ; sinon tirage selon l'usure
    const rE = rnd(), rG = rnd();
    if (mine && extra.played) {
      const pf = extra.puFail;
      const ran = pf && (o.dnf ? (o.laps == null || !extra.totalLaps || o.laps / extra.totalLaps >= pf.frac - 0.06) : (o.laps != null && extra.totalLaps && o.laps < extra.totalLaps));
      if (ran) { const k = pf.kind; st[k].wear = Math.max(st[k].wear, 1); st[k].failed = (st[k].failed || 0) + 1; }
    } else if (mine) {
      for (const k of playerKeys(I)) { if (rnd() < failProb(st[k].wear, k)) { st[k].wear = Math.max(st[k].wear, 1); st[k].failed = (st[k].failed || 0) + 1; } }
    } else {
      if (I.engine && rE < 0.03 * rel) { st.eng.wear = Math.max(st.eng.wear, 1); st.eng.failed = (st.eng.failed || 0) + 1; }
      if (I.gearbox && rG < 0.02 * rel) { st.gb.wear = Math.max(st.gb.wear, 1); st.gb.failed = (st.gb.failed || 0) + 1; }
    }
    if (mine) for (const k of playerKeys(I)) if (st[k].units) syncCur(st, k);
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
      ensure(st, 'eng'); pushNew(st, 'eng');
      if (st.eng.n > I.engine.quota) { const first = st.eng.n === I.engine.quota + 1; p += first ? I.rules.pen.engineFirst : I.rules.pen.engineNext; why.push('moteur n°' + st.eng.n + ' (' + I.engine.quota + ' autorisés)'); }
    }
    if (I.gearbox && st.gb.wear >= 1) {
      ensure(st, 'gb'); pushNew(st, 'gb');
      if (st.gb.n > I.gearbox.quota) { p += I.rules.pen.gearbox; why.push('boîte n°' + st.gb.n + ' (' + I.gearbox.quota + ' autorisées)'); }
    }
    if (id === 'player') {
      for (const k of Object.keys(I.extra || {})) {
        if (st[k] && st[k].wear >= 1) {
          ensure(st, k); pushNew(st, k);
          if (st[k].n > I.extra[k].quota) { const first = st[k].n === I.extra[k].quota + 1; p += first ? I.rules.pen.engineFirst : I.rules.pen.engineNext; why.push(KINDS[k].nom + ' n°' + st[k].n + ' (' + I.extra[k].quota + ' autorisé' + (I.extra[k].quota > 1 ? 's' : '') + ')'); }
        }
      }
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

module.exports = { rules, info, state, afterGp, applyGrid, view, fit, autoFit, prelaunch, nextRoundIdx };
