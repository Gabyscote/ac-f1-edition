'use strict';
// Carriere : argent du pilote (garde d'une saison a l'autre) et developpement des voitures pendant la saison.
// AC ne permet de modifier une voiture que par le lest (kg) et la bride moteur (%), pour le joueur comme pour les IA.
// Chaque voiture commence la saison avec un "retard de developpement" (lest + bride) ; chaque amelioration en retire une partie.
// Les ecuries IA se developpent toutes seules ; celle du joueur aussi, et l'argent du joueur accelere ce developpement.
const U = require('./util');

const AREAS = {
  aero:        { label: 'Aérodynamique', desc: 'Appui et traînée', kind: 'ballast', total: 9, cost: 1.6 },
  engine:      { label: 'Moteur',        desc: 'Puissance', kind: 'restrictor', total: 4, cost: 1.8 },
  chassis:     { label: 'Châssis',       desc: 'Poids et rigidité', kind: 'ballast', total: 8, cost: 1.4 },
  suspension:  { label: 'Suspension',    desc: 'Motricité et comportement', kind: 'ballast', total: 6, cost: 1.2 },
  // (ancienne « Fiabilité », qui ne servait qu'aux courses simulees : remplacee par un vrai gain en piste ; meme cle pour les sauvegardes)
  reliability: { label: 'Allègement',    desc: 'Poids de la voiture (carbone, câblage)', kind: 'ballast', total: 5, cost: 1.1 },
};
const MAX_LVL = 4;
const BUYS_PER_ROUND = 2;   // ameliorations achetables par le joueur entre deux courses

// Nombre de courses deja jouees dans la saison (sert a limiter les achats entre deux courses)
function roundKey(season) { return (season.calendar || []).filter(r => r.results && r.results.gp).length; }
function buysLeft(season) {
  const used = (season.dev && season.dev.buys && season.dev.buys[roundKey(season)]) || 0;
  return Math.max(0, BUYS_PER_ROUND - used);
}

function levelCost(area, lvl) { return Math.round(AREAS[area].cost * (1 + lvl * 0.5) * 10) / 10; }

// Etat de developpement de la saison (une entree par ecurie)
function init(season) {
  const teams = {};
  for (const tid of Object.keys(season.cfg.seats || {})) teams[tid] = { aero: 0, engine: 0, chassis: 0, suspension: 0, reliability: 0, progress: 0 };
  for (const t of season.cfg.extraTeams || []) if (!teams[t.id]) teams[t.id] = { aero: 0, engine: 0, chassis: 0, suspension: 0, reliability: 0, progress: 0 };
  season.dev = { teams, log: [] };
  applyAll(season);
  return season.dev;
}

// Lest / bride restants pour une ecurie
function handicapOf(st) {
  let ballast = 0, restrictor = 0;
  for (const [k, a] of Object.entries(AREAS)) {
    const left = a.total * (1 - (st[k] || 0) / MAX_LVL);
    if (a.kind === 'ballast') ballast += left;
    if (a.kind === 'restrictor') restrictor += left;
  }
  return { ballast: Math.round(ballast), restrictor: Math.round(restrictor * 10) / 10, reliability: 1 };
}

// Ecrit le handicap dans la config de saison (lu par grid.build)
function applyAll(season) {
  if (!season.dev) return;
  for (const [tid, st] of Object.entries(season.dev.teams)) {
    const hc = handicapOf(st);
    const o = season.cfg.teams[tid] || (season.cfg.teams[tid] = {});
    o.devHandicap = { ballast: hc.ballast, restrictor: hc.restrictor };
    o.reliability = hc.reliability;
  }
}

function levelsSum(st) { return Object.keys(AREAS).reduce((s, k) => s + (st[k] || 0), 0); }

// Prochaine amelioration : le domaine le moins developpe (le moteur et l'aero d'abord)
function pickArea(st, r) {
  const order = ['aero', 'engine', 'chassis', 'suspension', 'reliability'];
  const open = order.filter(k => (st[k] || 0) < MAX_LVL);
  if (!open.length) return null;
  const min = Math.min(...open.map(k => st[k] || 0));
  const cands = open.filter(k => (st[k] || 0) === min);
  return cands[Math.floor(r() * cands.length)];
}

function upgrade(season, tid, area, who, kind) {
  const st = season.dev.teams[tid];
  st[area] = (st[area] || 0) + 1;
  season.dev.log.push({ team: tid, area, level: st[area], who: who || 'ia', kind: kind || null, round: season.dev.lastRound || 0 });
  if (season.dev.log.length > 120) season.dev.log = season.dev.log.slice(-120);
}

// Apres chaque manche : chaque ecurie avance selon ses moyens ; les ecuries en retard au championnat rattrapent un peu
function afterRound(save, roundIdx, standings) {
  const s = save.season;
  if (!s.dev) return;
  s.dev.lastRound = (s.calendar[roundIdx] || {}).round || roundIdx + 1;
  const nRounds = s.calendar.length || 20;
  const r = U.rng('devia_' + save.id + '_' + s.year + '_' + roundIdx);
  const order = standings ? standings.teams.map(t => t.id) : Object.keys(s.dev.teams);
  const n = Math.max(1, order.length);
  // a la fin de la saison, une ecurie moyenne a fait environ 75 % du developpement possible
  const perRound = (Object.keys(AREAS).length * MAX_LVL * 0.9) / nRounds;   // plus soutenu qu'avant (0,75) pour que les IA ne se laissent pas distancer
  for (const tid of Object.keys(s.dev.teams)) {
    const st = s.dev.teams[tid];
    const rank = (s.cfg.teams[tid] || {}).rank;
    const money = rank != null ? 1.15 - 0.3 * rank / Math.max(1, n - 1) : 1;          // gros budget = un peu plus vite
    const champ = order.indexOf(tid);
    const catchUp = champ >= 0 ? 0.85 + 0.35 * champ / Math.max(1, n - 1) : 1;         // les derniers poussent plus
    st.progress = (st.progress || 0) + perRound * money * catchUp * (0.7 + r() * 0.6);
    while (st.progress >= 1) {
      const a = pickArea(st, r);
      if (!a) { st.progress = 0; break; }
      st.progress -= 1;
      upgrade(s, tid, a, 'ia');
    }
    // coups d'eclat et mauvaises passes des IA (jamais ton ecurie) : la hierarchie bouge au fil de la saison
    if (tid !== (s.cfg.player || {}).team && roundIdx >= 1) {
      const x = r();
      if (x < 0.08) { const a = pickArea(st, r); if (a) { upgrade(s, tid, a, 'ia', 'bond'); upgrade(s, tid, pickArea(st, r) || a, 'ia', 'bond'); } }   // grosse mise a jour : +2
      else if (x > 0.95) {
        const open = Object.keys(AREAS).filter(k => (st[k] || 0) > 0).sort((a, b) => (st[b] || 0) - (st[a] || 0));
        if (open.length) { const a = open[0]; st[a] -= 1; s.dev.log.push({ team: tid, area: a, level: st[a], who: 'ia', kind: 'raté', round: s.dev.lastRound || 0 }); }   // piece ratee : -1
      }
    }
  }
  applyAll(s);
}

// ---------------------------------------------------------------- argent du pilote (M€)
function teamTier(save) {
  const s = save.season;
  const t = s.cfg.teams[s.cfg.player.team] || {};
  const n = Object.keys(s.cfg.seats).length || 10;
  return t.rank != null ? 1 - t.rank / Math.max(1, n - 1) : 0.5; // 1 = top ecurie
}

// Les gains sont penses pour une saison de 16 courses : une saison courte (format en %) paie plus par course,
// une saison de 24 courses un peu moins, pour que le budget d'une saison reste le meme quel que soit le calendrier.
function raceFactor(save) {
  const n = (save.season && save.season.calendar && save.season.calendar.length) || 16;
  return Math.min(3, Math.max(0.5, 16 / n));
}

function salaryPerRace(save) {
  const base = save.season.level === 'F1' ? 0.25 + 0.75 * teamTier(save) : 0.05;
  return Math.round(base * (0.6 + (save.career.rep || 0) / 100 * 0.8) * raceFactor(save) * 100) / 100;
}

// Objectif de saison selon l'ecurie (position au championnat pilotes)
function objective(save) {
  const s = save.season;
  const n = Object.keys(s.cfg.seats).length || 10;
  const rank = (s.cfg.teams[s.cfg.player.team] || {}).rank;
  const target = rank != null ? Math.max(1, Math.round(rank * 2 + 2)) : Math.round(n);
  return { target, label: target === 1 ? 'Être champion du monde' : 'Finir dans le top ' + target + ' du championnat', bonus: Math.round((2 + 6 * teamTier(save)) * 10) / 10 };
}

function ensureCareer(save) {
  const c = save.career;
  if (!c) return null;
  if (c.money == null) c.money = 5;
  if (!c.ledger) c.ledger = [];
  return c;
}

function pay(save, amount, label) {
  const c = ensureCareer(save);
  c.money = Math.round((c.money + amount) * 100) / 100;
  c.ledger.push({ t: Date.now(), amount: Math.round(amount * 100) / 100, label, season: save.season && save.season.year });
  if (c.ledger.length > 200) c.ledger = c.ledger.slice(-200);
}

// Gains d'une manche : salaire + prime de position + bonus victoire/podium
function roundIncome(save, roundIdx) {
  if (!ensureCareer(save)) return;
  const round = save.season.calendar[roundIdx];
  const res = round.results && round.results.gp;
  let prime = 0;
  if (res && res.order) {
    const i = res.order.findIndex(o => o.id === 'player');
    const o = res.order[i];
    if (o && !o.dnf) {
      prime = Math.max(0, 11 - i) * 0.08;
      if (i === 0) prime += 0.6; else if (i < 3) prime += 0.25;
      prime = Math.round(prime * raceFactor(save) * 100) / 100;
    }
  }
  const sal = salaryPerRace(save);
  pay(save, sal + prime, 'R' + round.round + ' ' + round.gp + (prime ? ' (salaire + primes)' : ' (salaire)'));
}

function seasonBonus(save, review) {
  if (!ensureCareer(save) || !save.season.objective) return null;
  const ob = save.season.objective;
  const ok = review.pos <= ob.target;
  if (ok) pay(save, ob.bonus, 'Objectif atteint : ' + ob.label);
  return { ok, ...ob };
}

// Primes de fin de saison : classement pilote + part de la prime constructeurs de l'ecurie (M€)
function seasonPrize(save, review) {
  if (!ensureCareer(save)) return null;
  const f1 = save.season.level === 'F1';
  const k = f1 ? 1 : 0.35;                                   // formules de promotion : primes plus petites
  const of = Math.max(2, review.of), nt = Math.max(2, review.nTeams || 10);
  const fracD = 1 - (review.pos - 1) / (of - 1);
  const fracT = review.teamPos > 0 ? 1 - (review.teamPos - 1) / (nt - 1) : 0;
  const driver = Math.round(k * (0.5 + 5.5 * fracD * fracD + (review.champion ? 4 : 0)) * 10) / 10;
  const team = review.teamPos > 0 ? Math.round(k * (0.8 + 4.2 * fracT + (review.teamPos === 1 ? 2 : 0)) * 10) / 10 : 0;
  pay(save, driver, 'Prime championnat pilotes (P' + review.pos + ')');
  if (team) pay(save, team, 'Prime constructeurs (P' + review.teamPos + ')');
  return { driver, team, total: Math.round((driver + team) * 10) / 10, pos: review.pos, teamPos: review.teamPos };
}

// Achat d'une amelioration pour son ecurie
function buy(save, area) {
  const s = save.season;
  const c = ensureCareer(save);
  if (!c || !s.dev) throw new Error('Développement indisponible pour cette partie');
  if (!AREAS[area]) throw new Error('Domaine inconnu');
  const tid = s.cfg.player.team;
  const st = s.dev.teams[tid];
  if (!st) throw new Error('Écurie introuvable');
  const lvl = st[area] || 0;
  if (lvl >= MAX_LVL) throw new Error('Niveau maximum atteint');
  const cost = levelCost(area, lvl);
  if (c.money < cost) throw new Error('Pas assez d\'argent (' + cost + ' M€ nécessaires)');
  if (buysLeft(s) <= 0) throw new Error('Déjà ' + BUYS_PER_ROUND + ' améliorations depuis la dernière course : l\'usine attend la prochaine course.');
  s.dev.buys = s.dev.buys || {};
  const k = roundKey(s);
  s.dev.buys[k] = (s.dev.buys[k] || 0) + 1;
  pay(save, -cost, 'Développement ' + AREAS[area].label + ' niv. ' + (lvl + 1));
  upgrade(s, tid, area, 'joueur');
  applyAll(s);
  return { area, level: lvl + 1, cost };
}

function view(save) {
  const s = save.season;
  if (!s || !s.dev) return null;
  const tid = s.cfg.player.team;
  const mine = s.dev.teams[tid] || {};
  const teams = Object.entries(s.dev.teams).map(([id, st]) => ({ id, levels: levelsSum(st), max: Object.keys(AREAS).length * MAX_LVL, handicap: handicapOf(st), mine: id === tid }))
    .sort((a, b) => b.levels - a.levels);
  return {
    buysLeft: buysLeft(s), buysPerRound: BUYS_PER_ROUND,
    money: save.career ? save.career.money : null, salary: save.career ? salaryPerRace(save) : null, objective: s.objective || null,
    areas: Object.entries(AREAS).map(([k, a]) => ({ id: k, label: a.label, desc: a.desc, level: mine[k] || 0, max: MAX_LVL, cost: (mine[k] || 0) < MAX_LVL ? levelCost(k, mine[k] || 0) : null,
      effect: a.kind === 'ballast' ? '-' + Math.round(a.total / MAX_LVL * 10) / 10 + ' kg de lest' : a.kind === 'restrictor' ? '-' + (a.total / MAX_LVL) + ' % de bride' : '-12 % de casses' })),
    handicap: handicapOf(mine), teams, log: s.dev.log.slice(-15).reverse(), ledger: save.career ? save.career.ledger.slice(-12).reverse() : [],
  };
}

module.exports = { AREAS, MAX_LVL, init, applyAll, afterRound, buy, view, roundIncome, seasonBonus, seasonPrize, objective, ensureCareer, handicapOf, levelCost, salaryPerRace };
