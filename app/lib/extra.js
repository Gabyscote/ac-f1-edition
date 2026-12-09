'use strict';
// Carriere : briefing d'avant-course, evenements entre les courses, statut du pilote dans l'ecurie.
const U = require('./util');
const DEV = require('./dev');

// ---------------------------------------------------------------- statut dans l'ecurie (n°1 / egalite / n°2)
// Selon la reputation et les duels gagnes contre le coequipier cette saison
function mateDuels(season) {
  const mateId = (season.cfg.seats[season.cfg.player.team] || [])[1 - season.cfg.player.seat];
  let me = 0, mate = 0;
  for (const r of season.calendar) {
    const res = r.results && r.results.gp;
    if (!res || !res.order) continue;
    const a = res.order.findIndex(o => o.id === 'player'), b = res.order.findIndex(o => o.id === mateId);
    if (a < 0 || b < 0) continue;
    const ad = res.order[a].dnf, bd = res.order[b].dnf;
    if (ad && bd) continue;
    if (!ad && (bd || a < b)) me++; else mate++;
  }
  return { me, mate, mateId };
}
function status(save) {
  if (!save.career || !save.season) return null;
  const d = mateDuels(save.season);
  const rep = save.career.rep || 0;
  const score = (rep - 50) / 10 + (d.me - d.mate) * 0.8;
  const s = score >= 2.5 ? 1 : score <= -2.5 ? 2 : 0;
  return { level: s, label: s === 1 ? 'Pilote n°1' : s === 2 ? 'Pilote n°2' : 'Égalité de statut', duels: d,
    desc: s === 1 ? 'L\'écurie te donne la priorité : ton coéquipier te laisse passer s\'il te ralentit.' : s === 2 ? 'Ton coéquipier a la priorité. Bats-le pour inverser la tendance.' : 'Pas de consigne : que le meilleur gagne.' };
}

// ---------------------------------------------------------------- evenements entre les courses
const EVENT_CHANCE = 0.45;
function rivalAhead(st) {
  const i = st.drivers.findIndex(d => d.id === 'player');
  return i > 0 ? st.drivers[i - 1] : st.drivers[1];
}
// Tire (ou non) un evenement apres une manche ; regle d'abord le defi en cours
function afterRound(save, roundIdx, standings) {
  const c = save.career;
  if (!c || !save.season) return;
  c.feed = c.feed || [];
  const s = save.season;
  const round = s.calendar[roundIdx];
  const res = round.results && round.results.gp;
  const myPos = res ? res.order.findIndex(o => o.id === 'player') : -1;
  const myDnf = myPos >= 0 && res.order[myPos].dnf;
  // 1) defi en cours
  const ch = c.challenge;
  if (ch && ch.round === round.round && res) {
    let ok = false;
    if (ch.type === 'beat') { const r = res.order.findIndex(o => o.id === ch.rival); ok = myPos >= 0 && !myDnf && (r < 0 || myPos < r || res.order[r].dnf); }
    if (ch.type === 'top') ok = myPos >= 0 && !myDnf && myPos + 1 <= ch.target;
    if (ok) { DEV.ensureCareer(save); c.money = Math.round((c.money + ch.reward) * 100) / 100; c.ledger.push({ t: Date.now(), amount: ch.reward, label: 'Défi réussi : ' + ch.title, season: s.year }); }
    if (ch.rep) c.rep = Math.max(0, Math.min(100, (c.rep || 0) + (ok ? ch.rep : -Math.ceil(ch.rep / 2))));
    c.feed.push({ season: save.season.label, round: round.round, gp: round.gp, kind: ok ? 'ok' : 'ko', title: ok ? 'Défi réussi' : 'Défi manqué', text: ch.title + (ok ? ' : +' + ch.reward + ' M€' + (ch.rep ? ', réputation +' + ch.rep : '') : '.') });
    c.challenge = null;
  }
  // 2) nouvel evenement (pas a la derniere manche)
  const next = s.calendar.find((r, i) => i > roundIdx && r.status !== 'done' && r.status !== 'missing');
  if (!next) return;
  const r = U.rng('evt_' + save.id + '_' + s.year + '_' + roundIdx);
  if (r() > EVENT_CHANCE) return;
  const st = standings;
  const rival = rivalAhead(st);
  const team = (st.teams.find(t => t.id === s.cfg.player.team) || {}).name || 'ton écurie';
  const mateD = mateDuels(s);
  const kinds = ['sponsor', 'sponsor', 'upgrade', 'rumor', 'media'];
  if (mateD.mate >= mateD.me + 2) kinds.push('mate');
  const kind = kinds[Math.floor(r() * kinds.length)];
  const ev = { round: next.round, gp: next.gp, kind };
  if (kind === 'sponsor' && rival) {
    const reward = Math.round((0.6 + r() * 1.2) * 10) / 10;
    c.challenge = { type: 'beat', rival: rival.id, round: next.round, reward, title: 'Finir devant ' + rival.name + ' au ' + next.gp };
    Object.assign(ev, { title: 'Défi d\'un sponsor', text: 'Un sponsor te promet ' + reward + ' M€ si tu termines devant ' + rival.name + ' au ' + next.gp + '.' });
  } else if (kind === 'upgrade' && s.dev) {
    const st0 = s.dev.teams[s.cfg.player.team];
    const area = ['aero', 'engine', 'chassis', 'suspension'].filter(a => (st0[a] || 0) < DEV.MAX_LVL)[0];
    if (!area) return;
    st0[area] = (st0[area] || 0) + 1;
    DEV.applyAll(s);
    Object.assign(ev, { title: 'Évolution apportée par l\'usine', text: team + ' amène une nouvelle pièce : ' + DEV.AREAS[area].label + ' niveau ' + st0[area] + ', offert.' });
  } else if (kind === 'rumor') {
    const target = Math.max(3, Math.min(10, (myPos >= 0 ? myPos + 1 : 8) - 1));
    c.challenge = { type: 'top', target, round: next.round, reward: 0.5, rep: 4, title: 'Finir dans le top ' + target + ' au ' + next.gp };
    Object.assign(ev, { title: 'Rumeur dans le paddock', text: 'Une écurie de pointe te surveille. Un top ' + target + ' au ' + next.gp + ' ferait monter ta réputation.' });
  } else if (kind === 'media') {
    const pos = st.drivers.findIndex(d => d.id === 'player') + 1;
    Object.assign(ev, { title: 'Interview', text: pos <= 3 ? 'La presse te voit en prétendant au titre. Pas le droit à l\'erreur au ' + next.gp + '.' : 'La presse attend une réaction de ta part au ' + next.gp + '.' });
  } else if (kind === 'mate') {
    c.challenge = { type: 'top', target: Math.max(1, (res.order.findIndex(o => o.id === mateD.mateId) + 1) || 10), round: next.round, reward: 0.3, rep: 3, title: 'Battre ton coéquipier au ' + next.gp };
    Object.assign(ev, { title: 'Tension dans le garage', text: 'Ton coéquipier t\'a battu ' + mateD.mate + ' fois. L\'écurie attend une réponse au ' + next.gp + '.' });
  } else return;
  ev.season = save.season.label;
  c.feed.push(ev);
  if (c.feed.length > 40) c.feed = c.feed.slice(-40);
}

// ---------------------------------------------------------------- briefing d'avant-course
function briefing(save, standings, nextRoundIdx, laps) {
  const s = save.season;
  const r = s.calendar[nextRoundIdx];
  if (!r) return null;
  const pl = s.cfg.player;
  const st = standings;
  const n = Object.keys(s.cfg.seats).length;
  // forme de l'ecurie : meilleure arrivee de la voiture (toi ou ton coequipier) sur les 3 dernieres manches,
  // melangee au rang de l'ecurie (une seule mauvaise course du coequipier ne fait plus tomber l'objectif au top 11)
  const done = s.calendar.filter(x => x.status === 'done' && x.results && x.results.gp).slice(-3);
  const seat = s.cfg.seats[pl.team] || [];
  let sum = 0, cnt = 0;
  for (const x of done) {
    let best = null;
    x.results.gp.order.forEach((o, i) => { if ((o.id === 'player' || seat.includes(o.id)) && !o.dnf && best == null) best = i + 1; });
    if (best != null) { sum += best; cnt++; }
  }
  const rank = (s.cfg.teams[pl.team] || {}).rank;
  const prior = rank != null ? rank * 2 + 2 : Math.round(n);
  const expect = Math.round((prior + sum) / (1 + cnt));
  const target = Math.max(1, Math.min(2 * n, expect));
  const items = [];
  items.push({ k: 'Objectif', v: target <= 1 ? 'La victoire' : target <= 3 ? 'Le podium' : target <= 10 ? 'Top ' + target + ', dans les points' : 'Top ' + target + ', viser les points si l\'occasion se présente' });
  // strategie
  let strat;
  if (!laps || laps < 10) strat = 'Course courte : pas d\'arrêt obligatoire, pars en pneus tendres ou médiums.';
  else if (laps <= 35) strat = '1 arrêt vers le tour ' + Math.round(laps * 0.45) + ' : médiums puis durs (ou tendres puis durs pour attaquer). Deux gommes différentes obligatoires, sinon +30 s.';
  else strat = '1 à 2 arrêts : médiums → durs vers le tour ' + Math.round(laps * 0.4) + ', ou tendres → médiums → tendres si les pneus s\'usent vite. Deux gommes différentes obligatoires.';
  items.push({ k: 'Stratégie', v: strat });
  // rival
  const i = st.drivers.findIndex(d => d.id === 'player');
  if (i > 0) items.push({ k: 'Rival', v: st.drivers[i - 1].name + ' (P' + i + ' au championnat, ' + (st.drivers[i - 1].points - st.drivers[i].points) + ' pts devant toi)' });
  else if (i === 0 && st.drivers[1]) items.push({ k: 'Rival', v: st.drivers[1].name + ' te suit à ' + (st.drivers[0].points - st.drivers[1].points) + ' pts' });
  // coequipier
  const stt = status(save);
  if (stt) items.push({ k: 'Coéquipier', v: 'Duels ' + stt.duels.me + ' - ' + stt.duels.mate + ' · ' + stt.label });
  // voiture
  if (s.dev) { const hc = DEV.handicapOf(s.dev.teams[pl.team] || {}); items.push({ k: 'Voiture', v: 'Lest ' + hc.ballast + ' kg, bride ' + hc.restrictor + ' %' }); }
  const ch = save.career && save.career.challenge;
  if (ch && ch.round === r.round) items.push({ k: 'Défi', v: ch.title + (ch.reward ? ' (+' + ch.reward + ' M€)' : '') });
  return { target, items };
}

module.exports = { status, afterRound, briefing, mateDuels };
