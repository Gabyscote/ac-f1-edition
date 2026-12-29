'use strict';
// Logique des modes de jeu : saisons, manches, resultats, classements, carriere, Mon Ecurie
const U = require('./util');
const CI = require('./donnees/circuits');
const RU = require('./donnees/rules');
const PU = require('./components');
const T = require('./donnees/teams');
const D = require('./donnees/drivers');
const TR = require('./tracks');
const SIM = require('./sim');
const GRID = require('./grid');
const SCAR = require('./safetycar');
const DEV = require('./dev');
const EXTRA = require('./extra');
const ECURIE = require('./ecurie');
const VIE = require('./vivant');
const NOMS = require('./noms');
const OVALES = require('./ovales');
const QUALIFS = require('./qualifs');

const SER = require('./donnees/series');
const JUNIOR_POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];

// ---------------------------------------------------------------- packs
function packHint(pack) {
  if (!pack) return null;
  if ((pack.cars || []).some(c => /vrc_formula_alpha/i.test(c))) return 'fa_20';
  return null;
}

// Voiture d'une categorie : celle demandee, sinon celle de l'annee (la plus recente arrivee avant), sinon la plus recente
function seriesVariant(j, year, car) {
  const vs = j.variants && j.variants.length ? j.variants : [{ car: j.car, carName: j.carName, year: year || 2025, drivers: j.drivers }];
  if (car) { const v = vs.find(x => x.car === car); if (v) return v; }
  if (year) { const v = vs.filter(x => x.year <= year).sort((a, b) => b.year - a.year)[0]; if (v) return v; return vs[vs.length - 1]; }
  return vs[0];
}

function juniorPack(ctx, level, year, car) {
  const j0 = (ctx.juniors || []).find(x => x.level === level);
  if (!j0) return null;
  const v = seriesVariant(j0, year, car);
  const j = { title: j0.title, car: v.car, carName: v.carName, drivers: v.drivers, liveries: v.liveries || [] };
  if (!year) year = v.year;
  const byTeam = {};
  // « Docomo » et « docomo » : une seule ecurie (sinon meme identifiant, donc memes pilotes deux fois sur la grille)
  for (const d of j.drivers) { const k = U.slug(d.team); (byTeam[k] = byTeam[k] || []).push(d); }
  const teams = [];
  const r = U.rng('jteams_' + level + (v.car === j0.car ? '' : v.car) + year);
  for (const ds of Object.values(byTeam)) {
    const name = ds[0].team;
    for (let i = 0; i < ds.length; i += 2) {
      const pair = ds.slice(i, i + 2);
      const tname = i > 0 ? name + ' ' + 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[i / 2] : name;
      teams.push({ id: U.slug(tname), lineage: null, name: tname, fullName: tname, color: '#' + Math.floor(0x404040 + r() * 0xBFBFBF).toString(16).slice(0, 6),
        rating: Math.round((88 + r() * 12) * 10) / 10, official: true, car: j.car, drivers: pair.map(d => Object.assign({ variants: {} }, d)), reserves: [] });
    }
  }
  teams.sort((a, b) => b.rating - a.rating);
  teams.forEach((t, i) => { t.rank = i; });
  return { id: 'series:' + level + ':' + j.car, year, carYear: v.year, until: v.until, kind: 'single', label: j.title + ' (' + j.carName + ')', title: j.title, carName: j.carName, level, car: j.car, cars: [j.car], teams, junior: true, liveries: j.liveries };
}

function getPack(ctx, season) {
  if (season.level && season.level !== 'F1') return ECURIE.withoutOurs(ctx, juniorPack(ctx, season.level, season.year, season.car), season.cfg);
  return (ctx.packs || []).find(p => p.id === season.packId) || null;
}

// ---------------------------------------------------------------- calendrier
function buildCalendar(ctx, year, level, pack, opts) {
  opts = opts || {};
  const hint = packHint(pack);
  const gridSize = pack ? Math.min(30, pack.teams.filter(t => t.official).length * 2 + 2) : 22;
  let base;
  if (!level || level === 'F1' || (SER.get(level) || {}).f1) base = CI.calendar(year);
  else {
    const sd = SER.get(level) || SER.get('F2');
    base = SER.calendar(SER.get(level) ? level : 'F2', year, opts.ovals).map(x => {
      const c = CI.circuit(x.event);
      return c && { event: x.event, circuit: c.id, gp: sd.short + ' · ' + c.name, name: c.name, country: c.country, flag: c.flag, date: x.date, sprint: false, oval: c.oval || undefined };
    }).filter(Boolean).sort((a, b) => a.date.localeCompare(b.date));
    if (sd.maxRounds) base = base.filter(r => TR.resolve(ctx.content, r.event, year, { gridSize })).slice(0, sd.maxRounds);
  }
  const prefs = ctx.trackPrefs || {};
  const rounds = base.map(r => {
    // trace choisi par le joueur pour ce Grand Prix (« garder ce choix »), s'il est toujours installe
    const pf = prefs[r.circuit || r.event];
    const pl = pf && ctx.content.tracks[pf.track] && ctx.content.tracks[pf.track].layouts[pf.layout || ''];
    const t = pl && pl.ai && (!gridSize || !pl.pitboxes || pl.pitboxes >= gridSize) ? { track: pf.track, layout: pf.layout || '', name: pl.name, pitboxes: pl.pitboxes }
      : TR.resolve(ctx.content, r.event, year, { gridSize, hint });
    return Object.assign({}, r, { track: t ? t.track : null, layout: t ? t.layout : null, trackName: t ? t.name : null, pitboxes: t ? t.pitboxes : 0,
      status: t ? 'pending' : 'missing', results: {} });
  });
  const kept = opts.keepMissing ? rounds : rounds.filter(r => r.status !== 'missing');
  kept.forEach((r, i) => { r.round = i + 1; });
  return { rounds: kept, missing: rounds.filter(r => r.status === 'missing').map(r => r.gp + ' (' + r.name + ')') };
}

// Format de saison (25/50/75/100 %) : manches reparties sur toute l'annee (premiere et derniere gardees)
function pickRounds(rounds, pct) {
  const ok = rounds.filter(r => r.status !== 'missing');
  const n = ok.length;
  if (!pct || pct >= 100 || n <= 1) return ok.map(r => r.event);
  const k = Math.max(1, Math.min(n, Math.round(n * pct / 100)));
  if (k === 1) return [ok[0].event];
  const idx = new Set();
  for (let i = 0; i < k; i++) idx.add(Math.round(i * (n - 1) / (k - 1)));
  return ok.filter((r, i) => idx.has(i)).map(r => r.event);
}
function formatCount(nAvail, pct) { return !pct || pct >= 100 ? nAvail : Math.max(1, Math.min(nAvail, Math.round(nAvail * pct / 100))); }

// ---------------------------------------------------------------- saison
function newSeason(ctx, o) {
  const level = o.level || 'F1';
  const pack = level === 'F1' ? ctx.packs.find(p => p.id === o.packId) : juniorPack(ctx, level, o.year, o.car);
  if (!pack) throw new Error('Saison introuvable : ' + (o.packId || level));
  const year = level === 'F1' ? pack.year : (o.year || pack.year);
  const cal = buildCalendar(ctx, year, level, pack, { ovals: Array.isArray(o.rounds) });
  if (o.rounds && Array.isArray(o.rounds)) {
    const set = new Set(o.rounds);
    cal.rounds = cal.rounds.filter(r => set.has(r.event));
    cal.rounds.forEach((r, i) => { r.round = i + 1; });
  }
  const cfg = Object.assign({ seats: GRID.defaultSeats(pack), teams: {}, ratings: {}, extraTeams: [], extraDrivers: [] }, o.cfg || {});
  if (o.allTeams) for (const t of pack.teams) cfg.teams[t.id] = Object.assign({}, cfg.teams[t.id], { enabled: true });
  cfg.player = { team: o.team, seat: o.seat != null ? +o.seat : 1 };
  if (o.extraTeam) cfg.extraTeams = [o.extraTeam];
  return {
    level, year, packId: pack.id, car: level === 'F1' ? undefined : pack.car, label: (level === 'F1' ? NOMS.saison('F1 ' + year, pack.label) : pack.label + ' ' + year),
    cfg, calendar: cal.rounds, missing: cal.missing, created: Date.now(),
  };
}

// week-end a deux courses : championnats qui en ont une courte, si la partie le demande
function doubleRace(level, st) { const sd = SER.get(level); return !!(sd && sd.sprint && st && st.deuxCourses); }
// grille de la course courte : les premiers de la longue dans l'ordre inverse, les autres a leur place
function reverseGrid(order, n) { const ids = order.map(o => o.id); return ids.slice(0, n).reverse().concat(ids.slice(n)); }
function roundSteps(season, round, settings) {
  const sprint = round.sprint && settings.sprints !== false && season.level === 'F1' && season.year >= 2021;
  if (sprint) return ['sprint', 'gp'];
  // F2 et F3 : la longue course (avec qualifications), puis la courte sur la grille inversee
  const two = doubleRace(season.level, settings);
  // penalites de grille (moteur / boite) avec qualifs : week-end en deux lancements (essais + qualifs, puis course sur la grille penalisee)
  if (round.gridPens && Object.keys(round.gridPens).length && (settings.format || 'full') !== 'race') return ['qualif', 'gp'].concat(two ? ['sprint'] : []);
  return two ? ['gp', 'sprint'] : ['gp'];
}
function stepDone(round, st) { return st === 'qualif' ? !!round.qualif : !!(round.results && round.results[st]); }

function nextStep(save) {
  const s = save.season;
  if (!s) return null;
  for (let i = 0; i < s.calendar.length; i++) {
    const r = s.calendar[i];
    if (r.status === 'done' || r.status === 'skipped' || r.status === 'missing') continue;
    const steps = roundSteps(s, r, save.settings);
    const step = steps.find(st => !stepDone(r, st));
    if (step) return { roundIdx: i, step, round: r, steps };
  }
  return null;
}

// ---------------------------------------------------------------- distances / sessions
function lapsFor(round, pct, sprint, level) {
  const c = CI.circuit(round.event) || {};
  const km = round.km || c.km || 5;
  let full = level && level !== 'F1' ? Math.ceil(((SER.get(level) || {}).km || 120) / km) : (round.km ? Math.ceil(305 / km) : CI.raceLaps(c));
  if (sprint) full = Math.ceil(100 / km);
  if (pct >= 100) return full;
  return Math.max(3, Math.round(full * pct / 100));
}

// Reprise d'un week-end quitte en cours de route : essais finis -> qualifs + course ; qualifs finies -> course seule
function sessionsFor(save, round, step) {
  const list = sessionsFor0(save, round, step);
  const rs = round.resume;
  if (!rs || rs.step !== step) return list;
  if (rs.at === 'race') return list.filter(x => x.type === 'R');
  if (rs.at === 'quali') { const l = list.filter(x => x.type !== 'P'); return l.length ? l : list; }
  return list;
}
function sessionsFor0(save, round, step) {
  const st = save.settings;
  const s = save.season;
  const level = s.level;
  const fmt = st.format || 'full';
  const pct = level && level !== 'F1' && !(SER.get(level) || {}).f1 ? Math.max(st.distancePct || 25, st.juniorDistancePct || 50) : (st.distancePct || 25);
  const laps = lapsFor(round, pct, step === 'sprint', level);
  const P = { type: 'P', minutes: st.practiceMin || 30, name: 'Practice' };
  const phases = QUALIFS.stages(st, level, s.year);
  const Q = phases ? { type: 'Q', minutes: QUALIFS.total(phases), name: 'Qualifying', stages: phases } : { type: 'Q', minutes: st.qualiMin || 18, name: 'Qualifying' };
  const Qshort = phases ? Q : Object.assign({}, Q, { minutes: 12 });
  const R = { type: 'R', laps, name: step === 'sprint' ? 'Sprint' : 'Race' };
  const oldSprint = s.year <= 2022;
  if (step === 'sprint' && doubleRace(level, st)) return [R];
  if (step === 'sprint') {
    const SQ = { type: 'Q', minutes: Math.max(8, Math.round((st.qualiMin || 18) * 0.6)), name: oldSprint ? 'Qualifying' : 'Sprint Qualifying' };
    if (fmt === 'race') return [R];
    if (fmt === 'qr') return [SQ, R];
    if (fmt === 'short') return [Object.assign({}, P, { minutes: 15 }), SQ, R];
    return [P, SQ, R];
  }
  if (step === 'qualif') {
    if (fmt === 'qr') return [Q];
    if (fmt === 'short') return [Object.assign({}, P, { minutes: 15 }), Qshort];
    return [P, Q];
  }
  // Grand Prix
  if (round.qualif && round.gpGrid) return [R];
  if (round.gpGrid) return fmt === 'race' || oldSprint ? [R] : [Q, R];
  if (roundSteps(s, round, st)[0] === 'sprint') return fmt === 'race' ? [R] : [Q, R];
  if (fmt === 'race') return [R];
  if (fmt === 'qr') return [Q, R];
  if (fmt === 'short') return [Object.assign({}, P, { minutes: 15 }), Qshort, R];
  return [P, Q, R];
}

// ---------------------------------------------------------------- preparation d'un evenement
function prepareEvent(ctx, save, opts) {
  opts = opts || {};
  const ns = nextStep(save);
  if (!ns) throw new Error('Saison terminée.');
  const s = save.season;
  const pack = getPack(ctx, s);
  if (!pack) throw new Error('Les voitures de cette saison ne sont plus installées.');
  const round = ns.round;
  const st = save.settings;
  // Version de piste sans zones DRS (AC n'autorise alors jamais le DRS) : on prend une version du meme circuit qui en a
  try {
    const tr = ctx.content && ctx.content.tracks && ctx.content.tracks[round.track];
    const cur = tr && tr.layouts[round.layout || ''];
    if (s.year >= 2011 && cur && cur.drs === false && round.event && round.event !== 'custom' && !round.userTrack) {
      const t = TR.resolve(ctx.content, round.event, s.year, { gridSize: (save.season.cfg && Object.keys(save.season.cfg.teams || {}).length * 2) || 20, hint: packHint(pack) });
      if (t && t.track === round.track && t.layout !== round.layout) { round.layout = t.layout; round.layoutFixed = 'drs'; }
    }
  } catch (e) { /* on garde la piste prevue */ }
  const sessions = sessionsFor(save, round, ns.step);
  const seed = save.id + '_' + ns.roundIdx + '_' + ns.step;
  // voiture de securite (derniere de la grille pour Nuzzi FIA) : prend un stand
  const scSpec = false && st.safetyCar !== 'off' && st.safetyCar !== false && ctx.fiaApp ? SCAR.pick(ctx.safetyCars, s.year, ns.roundIdx, st.safetyCarModel) : null;
  if (save.myteam) { ECURIE.ensure(save); ECURIE.syncMate(save, pack); }
  const lay = (((ctx.content && ctx.content.tracks) || {})[round.track] || { layouts: {} }).layouts[round.layout || '']; // la version de piste a pu changer depuis la creation du calendrier
  const maxCars = Math.max(2, Math.min(((lay && lay.pitboxes) || round.pitboxes || 40) - (scSpec ? 1 : 0), 40));
  const g = GRID.build({
    pack, cfg: Object.assign({ specialLiveries: st.specialLiveries, liveryPlayer: st.liveryPlayer, liveryMate: st.liveryMate, liveryCustom: st.liveryCustom }, ECURIE.dress(ctx, save, s.cfg, round, st.specialLiveries), { allTeams: st.allTeams }), profile: ctx.profile, circuitId: round.circuit,
    seed, playerSkins: ctx.playerSkins || [], settings: { difficulty: st.difficulty, spread: st.spread, aggression: st.aggression, maxCars, perfMode: st.perfMode, perfScale: st.perfScale, ami: (ECURIE.proposal(ctx) || {}).mate },
  });
  // manche sur ovale : version ovale de chaque voiture
  OVALES.swap(ctx.content, g.entries, round.track, round.layout, g.jobs);
  let entries = g.entries;
  entries.forEach(e => { e.id = e.driverId; });
  // grille imposee si pas de qualification dans ce lancement
  let startingPosition = null;
  if (!sessions.some(x => x.type === 'Q')) {
    let order = null;
    if (round.resume && round.resume.step === ns.step && round.resume.grid) order = round.resume.grid;
    else if (ns.step === 'sprint' && round.results.gp && doubleRace(s.level, st)) order = reverseGrid(round.results.gp.order, SER.get(s.level).sprint.reverse);
    else if (ns.step === 'gp' && round.gpGrid) order = round.gpGrid;
    else if (ns.step === 'gp' && round.results.sprint && round.results.sprint.quali && s.year >= 2023) order = null;
    if (!order) order = SIM.quali(simEntries(entries, save), seed, {});
    if (ns.step === 'gp' && round.gridPens && !round.qualif && !(round.resume && round.resume.grid)) order = PU.applyGrid(order, round.gridPens);
    const pos = {};
    order.forEach((id, i) => { pos[id] = i; });
    const others = entries.filter(e => !e.isPlayer).sort((a, b) => (pos[a.id] != null ? pos[a.id] : 99) - (pos[b.id] != null ? pos[b.id] : 99));
    const player = entries.find(e => e.isPlayer);
    entries = [player].concat(others);
    let ranked = entries.slice().sort((a, b) => (pos[a.id] != null ? pos[a.id] : 99) - (pos[b.id] != null ? pos[b.id] : 99));
    // place de depart choisie (format « Course seule » ou defi) : tu es replace sur la grille, les autres gardent leur ordre
    const want = parseInt(st.startPos, 10);
    if (want > 0) {
      const rest = ranked.filter(e => !e.isPlayer);
      const at = Math.max(1, Math.min(entries.length, want));
      rest.splice(at - 1, 0, player);
      ranked = rest;
    }
    startingPosition = ranked.indexOf(player) + 1;
    round.gridUsed = ranked.map(e => e.id);
  }
  const wkey = round.weather || st.weather || 'auto';
  return {
    id: U.uid('ev'), saveId: save.id, roundIdx: ns.roundIdx, step: ns.step, circuitId: round.event, track: round.track, layout: round.layout,
    date: round.date, sessions, entries, jobs: g.jobs, dropped: g.dropped.map(e => e.name), startingPosition,
    weather: wkey, weatherSeed: seed + (round.weatherSeed || ''), hour: round.hour != null ? round.hour : null,
    title: (ns.step === 'sprint' ? (s.level === 'F1' ? 'Sprint — ' : 'Course courte — ') : '') + round.gp, created: Date.now(),
    safetyCar: scSpec ? { model: scSpec.car, skin: scSpec.skin, label: scSpec.label, name: 'Bernd Mayländer', nat: 'DEU', natName: 'Germany', level: 60, aggression: 0, ballast: 100, restrictor: 0 } : null,
  };
}

// Niveau du joueur pour les seances simulees : ecart moyen de places avec son coequipier sur les courses vraiment jouees
// (saison en cours), sinon la derniere valeur connue de la carriere
function playerSkill(save) {
  const s = save && save.season;
  if (!s) return 0;
  let sum = 0, n = 0;
  for (const r of s.calendar || []) {
    const g = r.results && r.results.gp;
    if (!g || g.simulated || !g.order || !g.drivers || !g.drivers.player) continue;
    const me = g.order.findIndex(o => o.id === 'player');
    if (me < 0 || g.order[me].dnf) continue;
    const mateId = Object.keys(g.drivers).find(id => id !== 'player' && g.drivers[id].team === g.drivers.player.team);
    const mt = g.order.findIndex(o => o.id === mateId);
    if (mt < 0 || g.order[mt].dnf) continue;
    sum += U.clamp(mt - me, -8, 8); n++;
  }
  if (n) { const d = Math.round(U.clamp(sum / n * 0.45, -4, 4) * 10) / 10; if (save.career) save.career.skill = d; return d; }
  return save.career && save.career.skill != null ? save.career.skill : 0;
}
// Seances simulees : le niveau IA seul ne suffit pas (avec « ecart entre ecuries » a 0, toutes les IA ont le meme niveau
// alors que les voitures, elles, sont differentes en jeu). On ajoute la voiture (note de l'ecurie, lest et bride du developpement).
function simEntries(entries, save) {
  const rated = entries.filter(e => e.teamRating != null);
  const meanT = rated.length ? rated.reduce((a, e) => a + e.teamRating, 0) / rated.length : 85;
  const lv = entries.filter(e => !e.isPlayer && e.level != null).map(e => e.level).sort((a, b) => b - a);
  const median = lv.length ? lv[Math.floor(lv.length / 2)] : 90;
  const skill = playerSkill(save);
  const car = e => (e.perfGap != null ? 0 : ((e.teamRating != null ? e.teamRating : meanT) - meanT) * 0.35) - (e.ballast || 0) * 0.04 - (e.restrictor || 0) * 0.3;
  return entries.map(e => {
    let base = e.level;
    if (e.isPlayer) {
      const mate = entries.find(x => !x.isPlayer && x.teamId === e.teamId && x.level != null);
      base = (mate ? mate.level : median) + skill;
    }
    return Object.assign({}, e, { level: (base != null ? base : median) + car(e) });
  });
}

function playerLevelGuess(entries) {
  const ai = entries.filter(e => !e.isPlayer && e.level != null).map(e => e.level).sort((a, b) => b - a);
  return ai.length ? ai[Math.floor(ai.length / 2)] : 90;
}

// ---------------------------------------------------------------- resultats
function driverInfo(e) {
  return { name: e.name, team: e.teamId, teamName: e.teamName, color: e.color, number: e.number, nat: e.nat };
}

function storeResult(save, ev, data) {
  const s = save.season;
  const round = s.calendar[ev.roundIdx];
  if (ev.step === 'qualif') {
    // essais + qualifs seulement : la grille de la course = qualifs + penalites de grille
    round.qualif = { quali: data.quali, qualiBest: data.qualiBest || {}, simulated: !!data.simulated, at: Date.now() };
    round.gpGrid = PU.applyGrid(data.quali, round.gridPens || {});
    return round.qualif;
  }
  const res = Object.assign({ drivers: {}, weather: ev.weather, simulated: false, laps: (ev.sessions.find(x => x.type === 'R') || {}).laps }, data);
  for (const e of ev.entries) res.drivers[e.id] = driverInfo(e);
  const mine = ev.entries.find(e => e.isPlayer) || {};
  res.playerId = mine.id || null;
  // pour les trophees et l'affiche de fin de saison : pluie, voiture et livree de cette course
  res.wet = require('./raceini').isWet(ev.weatherKey || ev.weather, ev.weatherChange);
  if (mine.model) res.car = { car: mine.model, skin: mine.skin };
  round.results[ev.step] = res;
  if (round.resume && round.resume.step === ev.step) { if (round.resume.quali && !data.quali) res.quali = round.resume.quali; delete round.resume; }
  if (ev.step === 'sprint' && s.level === 'F1' && s.year <= 2022) round.gpGrid = res.order.map(x => x.id);
  const phases = (ev.sessions || []).find(x => x.type === 'Q' && x.stages);
  if (phases && ev.entries) res.cuts = QUALIFS.cuts(ev.entries.length); // places gardees apres Q1 et Q2
  if (ev.step === 'gp' && round.qualif) { res.quali = round.qualif.quali; res.grid = round.gpGrid; if (round.qualif.qualiBest && !Object.keys(res.qualiBest || {}).length) res.qualiBest = round.qualif.qualiBest; }
  if (ev.step === 'gp' && round.gridPens) res.gridPens = round.gridPens;
  const steps = roundSteps(s, round, save.settings);
  if (steps.every(st => stepDone(round, st))) round.status = 'done';
  if (ev.step === 'gp') {
    try {
      const full = (CI.calendar(s.year) || []).length;
      const tr = {};
      for (const e of ev.entries || []) if (e.teamId) tr[e.teamId] = e.teamRating != null ? e.teamRating : 90;
      if (save.myteam) tr.myteam = ECURIE.partsRating(save);
      const rs = (ev.sessions || []).find(x => x.type === 'R');
      PU.afterGp(save, ev.roundIdx, res, full, tid => tr[tid] != null ? tr[tid] : 90, { played: !!ev.puChecked, puFail: ev.puFail || null, totalLaps: rs && rs.laps || 0 });
    } catch (e) { /* composants : jamais bloquant */ }
  }
  if (!data.simulated) { try { VIE.afterStep(save, ev, res, data.report && data.report.penalty); } catch (e) { console.error('Vie de pilote', e.message); } }
  afterRound(save, ev.roundIdx);
  return res;
}

// le joueur a quitte avant la course : on garde ce qui a ete fait (essais, qualifs) et on reprend a l'etape suivante
function resumeOptions(ev, parsed) {
  if (!ev || ev.step === 'qualif' || !parsed) return null;
  if (parsed.race && parsed.race.started) return null;
  const hasQ = ev.sessions.some(x => x.type === 'Q'), hasP = ev.sessions.some(x => x.type === 'P');
  if (hasQ && parsed.quali && parsed.quali.anyTime) return { at: 'race' };
  if (hasQ && hasP && parsed.practice && (parsed.practice.best || []).some(x => x != null)) return { at: 'quali' };
  return null;
}
function setResume(save, ev, parsed, at) {
  const round = save.season.calendar[ev.roundIdx];
  const ids = ev.entries.map(e => e.id);
  const r = { step: ev.step, at, when: Date.now() };
  if (at === 'race') {
    if (!parsed.quali || !parsed.quali.anyTime) throw new Error('Pas de qualifications enregistrées');
    r.quali = parsed.quali.order.map(i => ids[i]);
    r.qualiBest = {};
    parsed.quali.best.forEach((b, i) => { if (b) r.qualiBest[ids[i]] = b; });
    r.grid = ev.step === 'gp' && round.gridPens ? PU.applyGrid(r.quali, round.gridPens) : r.quali.slice();
  }
  round.resume = r;
  return r;
}

// parsed = game.parseResults(...)
function applyParsed(save, ev, parsed, mode) {
  const ids = ev.entries.map(e => e.id);
  if (ev.step === 'qualif') {
    if (!parsed.quali || !parsed.quali.anyTime) throw new Error('Aucune qualification trouvée dans les résultats.');
    const qb = {};
    parsed.quali.best.forEach((b, i) => { if (b) qb[ids[i]] = b; });
    return storeResult(save, ev, { quali: parsed.quali.order.map(i => ids[i]), qualiBest: qb });
  }
  const race = parsed.race;
  if (!race) throw new Error('Aucune course trouvée dans les résultats.');
  let order = race.rows.map(r => ({ id: ids[r.car], dnf: r.dnf, laps: r.laps, gap: r.gap, best: r.best }));
  if (!race.completed && mode === 'simfinish') {
    const done = race.raceLaps > 0 && race.leaderLaps > 0 ? race.leaderLaps / race.raceLaps : 0;
    const sim = SIM.race(simEntries(ev.entries, save), order.map(o => o.id), ev.id + '_fin', { year: save.season.year, sprint: ev.step === 'sprint', done });
    const keepDnf = new Set(order.filter(o => o.dnf && o.laps > 0).map(o => o.id));
    order = sim.order.map(o => ({ id: o.id, dnf: keepDnf.has(o.id) || o.dnf, laps: null, gap: o.dnf ? 'Abandon' : '' }));
  } else if (!race.completed) {
    order.forEach(o => { o.dnf = o.dnf && o.laps === 0; });
  }
  const rsm = save.season.calendar[ev.roundIdx].resume;
  const quali = parsed.quali && parsed.quali.anyTime ? parsed.quali.order.map(i => ids[i]) : (rsm && rsm.step === ev.step && rsm.quali) || (save.season.calendar[ev.roundIdx].gridUsed || order.map(o => o.id));
  const qualiBest = Object.assign({}, rsm && rsm.step === ev.step && rsm.qualiBest || {});
  if (parsed.quali) parsed.quali.best.forEach((b, i) => { if (b) qualiBest[ids[i]] = b; });
  const adapt = adaptiveDifficulty(save, ev, parsed);
  return storeResult(save, ev, {
    quali, qualiBest, order, fastest: race.fastest != null ? ids[race.fastest] : null, adaptive: adapt,
    fastestTime: race.fastest != null ? race.rows.find(r => r.car === race.fastest).best : null,
    completed: race.completed, partial: !race.completed, mode: mode || 'normal', report: withChallenge(buildReport(ev, parsed), save.settings), aiStats: (() => { try { return require('./aianalysis').analyse(ev, parsed, save.settings); } catch (e) { return null; } })(),
  });
}

// Defis : objectif evalue a l'arrivee (remontada, tenir le podium, finir sous la pluie)
const CHALLENGES = {
  comeback: { label: 'Remontada', goal: 'Partir dernier et finir dans les 10 premiers', ok: me => me.finish && me.finish <= 10 },
  hold: { label: 'Tenir le podium', goal: 'Partir P3 et finir sur le podium', ok: me => me.finish && me.finish <= 3 },
  rain: { label: 'Sous la pluie', goal: 'Finir la course sous la pluie', ok: me => !me.dnf && !!me.finish },
};
function withChallenge(rep, st) {
  const c = st && CHALLENGES[st.challenge];
  if (!rep || !rep.me || !c) return rep;
  return Object.assign(rep, { challenge: { id: st.challenge, label: c.label, goal: c.goal, ok: !rep.me.dnf && !!c.ok(rep.me) } });
}

// Fiche de fin de course : toi et ton coequipier, tour par tour
function buildReport(ev, parsed) {
  const race = parsed && parsed.race;
  if (!race || !race.lapTimes) return null;
  const n = ev.entries.length;
  const pi = ev.entries.findIndex(e => e.isPlayer);
  if (pi < 0) return null;
  const mi = ev.entries.findIndex(e => !e.isPlayer && e.teamId === ev.entries[pi].teamId);
  // grille : qualifs jouees, sinon ordre de depart du race.ini (joueur a sa place)
  let grid;
  if (parsed.quali && parsed.quali.anyTime) grid = parsed.quali.order.slice();
  else {
    grid = Array.from({ length: n }, (_, i) => i).filter(i => i !== pi);
    grid.splice(Math.max(0, (ev.startingPosition || 1) - 1), 0, pi);
  }
  const one = i => {
    if (i < 0) return null;
    const e = ev.entries[i];
    const row = race.rows.find(r => r.car === i) || {};
    const laps = race.lapTimes[i] || [];
    const stints = [];
    // nouveau relais : autre gomme, ou arret au stand note par l'appli (meme gomme remontee)
    for (const l of laps) { const last = stints[stints.length - 1]; if (last && last.tyre === l.tyre && !l.ns) last.laps++; else stints.push({ tyre: l.tyre, laps: 1 }); }
    const clean = laps.slice(1).filter(l => !l.cut).map(l => l.t).sort((a, b) => a - b);
    return { name: e.name, team: e.teamName, color: e.color, grid: grid.indexOf(i) + 1, finish: row.pos, dnf: !!row.dnf, gap: row.gap || '',
      best: row.best || null, laps: laps.map(l => l.t), cuts: laps.filter(l => l.cut).length, positions: race.positions[i] || [], stints, pits: Math.max(0, stints.length - 1),
      pace: clean.length ? clean[clean.length >> 1] : null };
  };
  const fast = race.fastest != null ? { name: ev.entries[race.fastest].name, time: race.rows.find(r => r.car === race.fastest).best } : null;
  return { me: one(pi), mate: one(mi), fastest: fast, raceLaps: race.raceLaps, leaderLaps: race.leaderLaps, penalty: race.penalty || null };
}

// IA adaptative : compare ton rythme a celui de ton coequipier (meme voiture) et ajuste le niveau des IA
function adaptiveDifficulty(save, ev, parsed) {
  const st = save.settings;
  if (!st.adaptive) return null;
  if (ev.weatherChange) return null; // averse ou piste qui seche : les temps ne disent rien du niveau
  const pi = ev.entries.findIndex(e => e.isPlayer);
  const player = ev.entries[pi];
  const mi = ev.entries.findIndex(e => !e.isPlayer && e.teamId === player.teamId);
  if (pi < 0 || mi < 0) return null;
  const pace = (k) => {
    const r = parsed.race && parsed.race.pace && parsed.race.pace[k];
    const q = parsed.quali && parsed.quali.best && parsed.quali.best[k];
    return { race: r || null, quali: q || null };
  };
  const p = pace(pi), m = pace(mi);
  let ratio = null, src = '';
  if (p.race && m.race) { ratio = p.race / m.race; src = 'course'; }
  else if (p.quali && m.quali) { ratio = p.quali / m.quali; src = 'qualifications'; }
  if (!ratio || ratio < 0.9 || ratio > 1.1) return null;
  const gapPct = (ratio - 1) * 100; // positif = tu es plus lent
  // 1 % de temps au tour ~ 3,3 niveaux IA ~ 12 crans de difficulte ; on corrige de moitie, au plus 6 crans
  const delta = Math.max(-6, Math.min(6, Math.round(-gapPct * 6)));
  const before = st.difficulty;
  if (Math.abs(gapPct) >= 0.15 && delta) st.difficulty = Math.max(40, Math.min(110, st.difficulty + delta));
  return { gapPct: Math.round(gapPct * 100) / 100, source: src, before, after: st.difficulty, mate: ev.entries[mi].name };
}

function simulateEvent(save, ev, playerGuess) {
  if (VIE.banned(save, ev.roundIdx)) VIE.replace(save, ev, ev.reserve); // suspendu : un reserviste prend ta voiture
  const ents = playerGuess != null ? ev.entries.map(e => Object.assign({}, e, { level: e.isPlayer ? playerGuess : e.level })) : simEntries(ev.entries, save);
  const wet = /rain|drizzle|storm/.test(ev.weather || '');
  const hasQ = ev.sessions.some(x => x.type === 'Q');
  const quali = hasQ ? SIM.quali(ents, ev.id, { wet }) : (save.season.calendar[ev.roundIdx].gridUsed || SIM.quali(ents, ev.id, { wet }));
  if (ev.step === 'qualif') return storeResult(save, ev, { quali, simulated: true });
  const r = SIM.race(ents, quali, ev.id, { year: save.season.year, wet, sprint: ev.step === 'sprint' });
  return storeResult(save, ev, { quali, order: r.order.map(o => ({ id: o.id, dnf: o.dnf, gap: o.dnf ? 'Abandon' : '' })), fastest: r.fastest, simulated: true, completed: true });
}

// ---------------------------------------------------------------- classements
function standings(season) {
  const drivers = {}, teams = {};
  const isF1 = season.level === 'F1' || !!(SER.get(season.level) || {}).f1;
  const lastDone = season.calendar.filter(r => r.status === 'done').length;
  season.calendar.forEach((r, ri) => {
    for (const [step, res] of Object.entries(r.results || {})) {
      if (!res || !res.order) continue;
      const sprint = step === 'sprint';
      let pts;
      if (isF1) {
        const double = RU.doublePointsFinale(season.year) && ri === season.calendar.length - 1;
        pts = RU.scoreRace(res.order, season.year, { sprint, fastestLapId: res.fastest, double });
      } else {
        pts = {};
        const sd = SER.get(season.level) || { points: JUNIOR_POINTS, pole: 2, fastestLap: 0 };
        const scale = sprint && sd.sprint ? sd.sprint.points : sd.points;
        res.order.forEach((o, i) => { if (!o.dnf && i < scale.length) pts[o.id] = scale[i]; });
        if (sd.pole && !sprint && res.quali && res.quali[0]) pts[res.quali[0]] = (pts[res.quali[0]] || 0) + sd.pole;
        // meilleur tour : seulement dans les 10 premiers
        if (sd.fastestLap && res.fastest && res.order.slice(0, 10).some(o => o.id === res.fastest && !o.dnf)) pts[res.fastest] = (pts[res.fastest] || 0) + sd.fastestLap;
      }
      res.order.forEach((o, i) => {
        const info = res.drivers[o.id] || { name: o.id };
        const d = drivers[o.id] || (drivers[o.id] = { id: o.id, name: info.name, number: info.number, nat: info.nat, team: info.team, teamName: info.teamName, color: info.color, points: 0, positions: [], wins: 0, podiums: 0, poles: 0, dnfs: 0, results: [] });
        d.team = info.team; d.teamName = info.teamName; d.color = info.color;
        d.points += pts[o.id] || 0;
        if (!sprint) {
          if (!o.dnf) d.positions[i] = (d.positions[i] || 0) + 1;
          if (i === 0 && !o.dnf) d.wins++;
          if (i < 3 && !o.dnf) d.podiums++;
          if (o.dnf) d.dnfs++;
          d.results[ri] = o.dnf ? 'Ab' : i + 1;
        }
        const tk = info.team || '?';
        const t = teams[tk] || (teams[tk] = { id: tk, name: info.teamName, color: info.color, points: 0, positions: [], wins: 0 });
        t.points += pts[o.id] || 0;
        if (!sprint && !o.dnf) { t.positions[i] = (t.positions[i] || 0) + 1; if (i === 0) t.wins++; }
      });
      if (!sprint && res.quali && res.quali[0] && drivers[res.quali[0]]) drivers[res.quali[0]].poles++;
    }
  });
  return { drivers: RU.sortStandings(Object.values(drivers)), teams: RU.sortStandings(Object.values(teams)), done: lastDone, total: season.calendar.length };
}

// ---------------------------------------------------------------- apres chaque manche
function afterRound(save, roundIdx) {
  const s = save.season;
  const round = s.calendar[roundIdx];
  if (round.status !== 'done') return;
  // developpement des ecuries rivales (Mon Ecurie et carriere longue)
  if (save.type === 'myteam' || (save.settings && save.settings.development)) {
    const r = U.rng('dev_' + save.id + '_' + roundIdx);
    const pack = null;
    for (const tid of Object.keys(s.cfg.seats)) {
      const o = s.cfg.teams[tid] || (s.cfg.teams[tid] = {});
      if (o.rating == null) o.rating = o.baseRating != null ? o.baseRating : null;
      if (o.rating == null) continue;
      o.rating = Math.round(U.clamp(o.rating + (r() - 0.45) * 0.8, 70, 100) * 10) / 10;
    }
  }
  if (save.type === 'myteam' && save.myteam) ECURIE.afterRound(save, roundIdx, standings(s));
  if (save.career && s.dev) { DEV.afterRound(save, roundIdx, standings(s)); DEV.roundIncome(save, roundIdx); }
  if (save.career) { try { EXTRA.afterRound(save, roundIdx, standings(s)); } catch (e) { /* evenement facultatif */ } }
  if (save.career) { try { updateTrust(save); } catch (e) { /* */ } }
  try { VIE.afterRound(save, roundIdx, standings(s)); } catch (e) { console.error('Vie de pilote', e.message); }
}

// Carriere : argent + developpement (ajoute aussi aux carrieres deja commencees)
function ensureCareerDev(save) {
  if (!save.career || !save.season || save.season.dev) return false;
  DEV.ensureCareer(save);
  DEV.init(save.season);
  if (!save.season.objective) save.season.objective = DEV.objective(save);
  // carriere deja commencee : on rattrape les manches deja courues (developpement + salaire)
  const st = standings(save.season);
  save.season.calendar.forEach((r, i) => { if (r.status === 'done') { DEV.afterRound(save, i, st); DEV.roundIncome(save, i); } });
  return true;
}

// ---------------------------------------------------------------- baquets libres
// Trouve un pilote libre (reserviste du plateau, sinon espoir de F2) pour un baquet vide
function freeDrivers(ctx, cfg, pack) {
  const seated = new Set();
  for (const arr of Object.values(cfg.seats || {})) for (const id of arr || []) if (id) seated.add(id);
  const pool = GRID.driverPool(pack, cfg.extraDrivers);
  const gone = new Set(cfg.retired || []);
  const out = Object.values(pool).filter(d => !seated.has(d.id) && !gone.has(d.id)).map(d => Object.assign({ source: d.reserve ? 'réserviste' : 'libre' }, d));
  const f2 = (ctx.juniors || []).find(j => j.level === 'F2');
  if (f2) for (const d of f2.drivers) if (!seated.has(d.id) && !pool[d.id] && !gone.has(d.id)) out.push({ id: d.id, name: d.name, nat: d.nat, number: d.number, rating: d.rating, car: null, skin: null, variants: {}, source: 'espoir F2', junior: true });
  return out.sort((a, b) => (b.rating || 70) - (a.rating || 70));
}

function fillSeat(ctx, cfg, pack, teamId, seatIdx) {
  const cands = freeDrivers(ctx, cfg, pack);
  const d = cands[0];
  if (!d) return null;
  if (d.junior) {
    cfg.extraDrivers = (cfg.extraDrivers || []).filter(x => x.id !== d.id).concat([{ id: d.id, name: d.name, nat: d.nat, number: d.number, rating: d.rating, car: null, skin: null, variants: {} }]);
  }
  (cfg.seats[teamId] = cfg.seats[teamId] || [null, null])[seatIdx] = d.id;
  return d;
}

// ---------------------------------------------------------------- carriere
// Parcours proposes selon la categorie ou l'on lance la carriere : en F1 les parcours F1, en F3 un parcours qui part de la F3, etc.
const CAT_LEVEL = { f1: 'F1', f2: 'F2', f3: 'F3', f4: 'F4', indy: 'INDY', sf: 'SF', fe: 'FE' };
function careerTemplates(ctx, cat) {
  const lv = CAT_LEVEL[cat];
  if (!lv || lv === 'F1') return f1CareerTemplates(ctx);
  return seriesCareerTemplates(ctx, lv);
}
function seriesCareerTemplates(ctx, lv) {
  const j = (ctx.juniors || []).find(x => x.level === lv);
  if (!j) return [];
  const t = [];
  const vyears = (j.variants || []).map(v => v.year).filter(Boolean);
  const f1 = f1CareerTemplates(ctx).find(x => x.id === 'ladder');
  const f1Stage = f1 && f1.stages.find(s => s.level === 'F1');
  const LADDER = ['F4', 'F3', 'F2'];
  const juniors = (ctx.juniors || []).map(x => x.level);
  if (LADDER.includes(lv) && f1Stage) {
    const ladder = [];
    let y = f1Stage.year - LADDER.slice(LADDER.indexOf(lv)).filter(l => juniors.includes(l)).length;
    for (const l of LADDER.slice(LADDER.indexOf(lv))) if (juniors.includes(l)) ladder.push({ level: l, year: y++, team: 'choose' });
    ladder.push(Object.assign({}, f1Stage));
    t.push({ id: 'ladder-' + lv, title: 'De la ' + lv + ' à la F1', desc: 'Tu démarres en ' + j.title + ', chaque bonne saison t\'ouvre la catégorie supérieure, jusqu\'à la F1 ' + f1Stage.year + '.', stages: ladder });
  }
  const y0 = vyears.length ? Math.max(...vyears) : (f1Stage ? f1Stage.year : new Date().getFullYear());
  for (const n of [3, 5]) t.push({ id: 'series-' + lv + '-' + n, title: j.title + ' : ' + n + ' saisons', desc: 'Toute ta carrière en ' + j.title + ' : tu choisis ta première écurie, puis tes résultats décident de la suivante.',
    stages: Array.from({ length: n }, (_, i) => ({ level: lv, year: y0 + i, team: 'choose' })) });
  return t;
}
function f1CareerTemplates(ctx) {
  const f1 = ctx.packs.filter(p => p.complete || p.officialTeams >= 8);
  const bestOfYear = {};
  for (const p of f1) if (!bestOfYear[p.year] || (p.kind === 'multi' && bestOfYear[p.year].kind !== 'multi')) bestOfYear[p.year] = p;
  const years = Object.keys(bestOfYear).map(Number).sort((a, b) => a - b);
  const latest = years[years.length - 1];
  const juniors = (ctx.juniors || []).map(j => j.level);
  const t = [];
  const ladder = [];
  if (latest) {
    let y = latest - juniors.length;
    for (const lv of ['F4', 'F3', 'F2']) if (juniors.includes(lv)) ladder.push({ level: lv, year: y++, team: 'choose' });
    ladder.push({ level: 'F1', packId: bestOfYear[latest].id, year: latest, team: 'offers' });
    t.push({ id: 'ladder', title: 'De la F4 à la F1', desc: 'Tu démarres en formule de promotion, chaque titre ou bonne saison t\'ouvre la catégorie supérieure, puis la F1 ' + latest + '.', stages: ladder });
  }
  const modern = years.filter(y => y >= 2014).map(y => ({ level: 'F1', packId: bestOfYear[y].id, year: y, team: 'offers' }));
  if (modern.length > 1) { modern[0].team = 'choose'; t.push({ id: 'hybrid', title: 'L\'ère hybride ' + modern[0].year + ' → ' + modern[modern.length - 1].year, desc: 'Une saison par année avec les vraies voitures de chaque année. Les offres dépendent de tes résultats.', stages: modern }); }
  const all = years.map(y => ({ level: 'F1', packId: bestOfYear[y].id, year: y, team: 'offers' }));
  if (all.length > 2) { all[0].team = 'choose'; t.push({ id: 'legend', title: 'Légende ' + all[0].year + ' → ' + all[all.length - 1].year, desc: 'Toutes les saisons installées, de la première à la dernière.', stages: all }); }
  if (latest) t.push({ id: 'current', title: 'Saison ' + latest + ' (5 ans)', desc: 'Même plateau pendant 5 saisons : transferts entre écuries, retraites, jeunes qui arrivent, livrées mises à jour.', stages: Array.from({ length: 5 }, (_, i) => ({ level: 'F1', packId: bestOfYear[latest].id, year: latest, team: i ? 'offers' : 'choose', dynamic: true })) });
  return t;
}

function repExpectedPos(teamRank, nTeams) { return teamRank * 2 + 1.5; }

function seasonReview(save) {
  const s = save.season;
  const st = standings(s);
  const pos = st.drivers.findIndex(d => d.id === 'player') + 1;
  const me = st.drivers.find(d => d.id === 'player') || { points: 0, wins: 0, podiums: 0, poles: 0 };
  const nTeams = Object.keys(s.cfg.seats).length;
  const team = s.cfg.player.team;
  const teamRank = st.teams.findIndex(t => t.id === team);
  return { pos: pos || st.drivers.length, of: st.drivers.length, points: me.points, wins: me.wins, podiums: me.podiums, poles: me.poles, champion: pos === 1,
    teamPos: teamRank + 1, teamName: (st.teams[teamRank] || {}).name, nTeams, standings: st };
}

function updateReputation(save, review) {
  const c = save.career;
  const s = save.season;
  if (s.level !== 'F1') {
    const frac = 1 - (review.pos - 1) / Math.max(1, review.of - 1);
    c.rep = Math.round(U.clamp(c.rep * 0.4 + (25 + frac * 50) * 0.6 + (review.champion ? 10 : 0), 0, 100));
    return;
  }
  const pack = { teams: [] };
  const teamRank = (save.season.cfg.teams[s.cfg.player.team] || {}).rank;
  const expected = repExpectedPos(teamRank != null ? teamRank : Math.floor(review.nTeams / 2), review.nTeams);
  const delta = (expected - review.pos) * 2.5 + review.wins * 2 + review.podiums * 0.7 + (review.champion ? 12 : 0);
  c.rep = Math.round(U.clamp(c.rep + delta, 0, 100));
}

function careerOffers(ctx, save) {
  const c = save.career;
  const next = c.path[c.stageIdx + 1];
  if (!next) return [];
  const pack = next.level === 'F1' ? ctx.packs.find(p => p.id === next.packId) : juniorPack(ctx, next.level, next.year, next.car);
  if (!pack) return [];
  const teams = pack.teams.filter(t => t.official).slice().sort((a, b) => (a.rank != null ? a.rank : 99) - (b.rank != null ? b.rank : 99));
  const n = teams.length;
  if (next.team === 'choose' || next.level !== 'F1') return teams.map(t => ({ team: t.id, name: t.name, color: t.color, rank: t.rank, car: t.car, drivers: t.drivers.map(d => d.name) }));
  // meilleure ecurie accessible selon la reputation
  const bestIdx = Math.floor((1 - c.rep / 100) * (n - 1) * 0.9);
  const cur = save.season && save.season.cfg.player.team;
  const r = U.rng('offres_' + save.id + '_' + c.stageIdx);
  const offers = [];
  for (let i = 0; i < n; i++) {
    const t = teams[i];
    const chance = i < bestIdx ? 0 : i === bestIdx ? 0.9 : Math.max(0.25, 0.8 - (i - bestIdx) * 0.12);
    const mine = t.lineage && cur && T.detectLineage(t.name, next.year) === cur;
    if (mine && c.sacked) continue; // contrat non renouvele : ton ecurie ne te garde pas
    if (r() < chance || mine) offers.push(t);
  }
  while (offers.length < 2 && teams.length) { const t = teams[n - 1 - offers.length]; if (!offers.includes(t)) offers.push(t); else break; }
  return offers.slice(0, 5).map(t => offerOf(c, t, n, cur && t.lineage && T.detectLineage(t.name, next.year) === cur));
}

// Detail d'une offre : salaire par course, objectif, ecurie actuelle
function offerOf(c, t, n, stay) {
  const tier = t.rank != null ? 1 - t.rank / Math.max(1, n - 1) : 0.5;
  const salary = Math.round((0.25 + 0.75 * tier) * (0.6 + (c.rep || 0) / 100 * 0.8) * 100) / 100;
  const target = t.rank != null ? Math.max(1, Math.round(t.rank * 2 + 2)) : n;
  const years = stay && c.contract && c.contract.left > 0 ? c.contract.left : (tier > 0.65 ? 1 + ((c.rep || 0) > 70 ? 1 : 0) : tier > 0.3 ? 2 : 2 + ((c.rep || 0) < 40 ? 1 : 0));
  return { team: t.id, name: t.name, color: t.color, rank: t.rank, car: t.car, drivers: t.drivers.map(d => d.name), salary, objective: target === 1 ? 'Titre mondial' : 'Top ' + target, stay: !!stay,
    years, running: !!(stay && c.contract && c.contract.left > 0) };
}

// Candidature spontanee aupres d'une ecurie : acceptee ou refusee selon ta reputation et le niveau de l'ecurie (une fois par ecurie et par intersaison)
function applyTo(ctx, save, teamId) {
  const c = save.career;
  const next = c && c.path[c.stageIdx + 1];
  if (!next) throw new Error('Pas de saison suivante');
  const pack = next.level === 'F1' ? ctx.packs.find(p => p.id === next.packId) : juniorPack(ctx, next.level, next.year, next.car);
  if (!pack) throw new Error('Saison introuvable');
  const teams = pack.teams.filter(t => t.official).slice().sort((a, b) => (a.rank != null ? a.rank : 99) - (b.rank != null ? b.rank : 99));
  const i = teams.findIndex(t => t.id === teamId);
  if (i < 0) throw new Error('Écurie inconnue');
  c.applications = c.applications || {};
  const key = c.stageIdx + ':' + teamId;
  if (c.applications[key]) return c.applications[key];
  const n = teams.length;
  const bestIdx = Math.floor((1 - c.rep / 100) * (n - 1) * 0.9);
  const chance = i >= bestIdx ? 0.92 : Math.max(0.04, 0.55 - (bestIdx - i) * 0.17);
  const r = U.rng('candidature_' + save.id + '_' + key)();
  const ok = r < chance;
  const t = teams[i];
  const res = { team: teamId, name: t.name, ok, chance: Math.round(chance * 100),
    reason: ok ? 'Ton profil les intéresse : ils te proposent un baquet.' : (i < bestIdx ? 'Réputation encore insuffisante pour une écurie de ce niveau (' + c.rep + '/100).' : 'Pas de place cette année, ils gardent leurs pilotes.') };
  c.applications[key] = res;
  if (ok && !(c.offers || []).some(o => o.team === teamId)) c.offers = (c.offers || []).concat([offerOf(c, t, n, false)]);
  return res;
}

// Mercato IA quand la meme saison se rejoue (carriere "dynamique")
function aiMarket(ctx, save, cfg, pack, year) {
  const r = U.rng('mercato_' + save.id + '_' + year);
  const st = save.season ? standings(save.season) : null;
  const moves = [];
  if (!st) return moves;
  const teams = pack.teams.filter(t => t.official).sort((a, b) => a.rank - b.rank);
  const perf = {};
  st.drivers.forEach((d, i) => { perf[d.id] = i; });
  // un bon pilote d'une petite ecurie monte, un pilote decevant d'une grande descend
  for (let k = 0; k < 3; k++) {
    const hi = teams[Math.floor(r() * Math.min(4, teams.length))];
    const lo = teams[Math.min(teams.length - 1, 4 + Math.floor(r() * Math.max(1, teams.length - 4)))];
    if (!hi || !lo || hi === lo) continue;
    const hiSeats = cfg.seats[hi.id] || [], loSeats = cfg.seats[lo.id] || [];
    const worstHi = hiSeats.map((id, i) => ({ id, i })).filter(x => x.id).sort((a, b) => (perf[b.id] || 0) - (perf[a.id] || 0))[0];
    const bestLo = loSeats.map((id, i) => ({ id, i })).filter(x => x.id).sort((a, b) => (perf[a.id] || 99) - (perf[b.id] || 99))[0];
    if (!worstHi || !bestLo) continue;
    if ((perf[bestLo.id] || 99) < (perf[worstHi.id] || 0) && r() < 0.7) {
      hiSeats[worstHi.i] = bestLo.id; loSeats[bestLo.i] = worstHi.id;
      moves.push({ driver: bestLo.id, from: lo.name, to: hi.name }, { driver: worstHi.id, from: hi.name, to: lo.name });
    }
  }
  // l'age fait son oeuvre : les jeunes progressent, les anciens declinent puis prennent leur retraite
  const D = require('./donnees/drivers');
  const pool = GRID.driverPool(pack, cfg.extraDrivers);
  cfg.ratings = cfg.ratings || {};
  const retired = [];
  for (const [tid, seats] of Object.entries(cfg.seats || {})) (seats || []).forEach((id, i) => {
    const d = id && pool[id];
    if (!d) return;
    const hit = D.lookup(d.name, year);
    const age = hit && hit.born ? year - hit.born : null;
    if (age == null) return;
    const base = cfg.ratings[id] != null ? cfg.ratings[id] : (d.rating || 80);
    const dv = age < 24 ? 0.8 + r() * 1.5 : age <= 31 ? (r() - 0.45) : age <= 34 ? -0.4 - r() : -1 - r() * 1.5;
    cfg.ratings[id] = Math.round(U.clamp(base + dv, 60, 99) * 10) / 10;
    const pRet = age >= 41 ? 0.8 : age >= 38 ? 0.4 : age >= 36 ? 0.15 : 0;
    if (r() < pRet) { seats[i] = null; retired.push({ id, name: d.name, age, team: tid }); cfg.retired = (cfg.retired || []).concat([id]); }
  });
  for (const x of retired) {
    const tm = pack.teams.find(t => t.id === x.team);
    const nd = fillSeat({ juniors: ctx.juniors, packs: ctx.packs }, cfg, pack, x.team, cfg.seats[x.team].indexOf(null));
    moves.push({ driver: x.name, from: tm ? tm.name : x.team, to: 'retraite (' + x.age + ' ans)', retired: true });
    if (nd) moves.push({ driver: nd.name, from: nd.source || 'libre', to: tm ? tm.name : x.team, rookie: !!nd.junior });
  }
  return moves;
}

function startCareerStage(ctx, save, choice) {
  const c = save.career;
  const stage = c.path[c.stageIdx];
  const prevSeason = save.season;
  const o = { level: stage.level, packId: stage.packId, year: stage.year, car: stage.car, team: choice.team, seat: choice.seat != null ? choice.seat : 1 };
  const pack = stage.level === 'F1' ? ctx.packs.find(p => p.id === stage.packId) : juniorPack(ctx, stage.level, stage.year, stage.car);
  if (!pack) throw new Error('Saison introuvable pour cette étape de carrière');
  let cfg = null;
  if (stage.dynamic && prevSeason && prevSeason.packId === stage.packId) {
    cfg = JSON.parse(JSON.stringify(prevSeason.cfg));
    c.lastMoves = aiMarket(ctx, save, cfg, pack, (c.virtualYear || stage.year) + 1);
    c.virtualYear = (c.virtualYear || stage.year) + 1;
    // le joueur libere son ancien baquet
    const oldTeam = prevSeason.cfg.player.team, oldSeat = prevSeason.cfg.player.seat;
    if (oldTeam && cfg.seats[oldTeam]) {
      const t = pack.teams.find(x => x.id === oldTeam);
      const orig = t && t.drivers[oldSeat];
      if (orig && !(cfg.retired || []).includes(orig.id) && !Object.values(cfg.seats).some(ss => ss.includes(orig.id))) cfg.seats[oldTeam][oldSeat] = orig.id;
      else fillSeat(ctx, cfg, pack, oldTeam, oldSeat);
    }
    delete cfg.player;
  }
  if (choice.seat == null) {
    // remplace le pilote le moins bien note de l'ecurie
    const t = pack.teams.find(x => x.id === choice.team);
    if (t && t.drivers.length >= 2) o.seat = ((t.drivers[0].rating || 80) < (t.drivers[1].rating || 80)) ? 0 : 1;
  }
  if (cfg) o.cfg = cfg;
  if (Array.isArray(choice.rounds) && choice.rounds.length) o.rounds = choice.rounds;
  else if (c.format && c.format < 100) o.rounds = pickRounds(buildCalendar(ctx, stage.level === 'F1' ? pack.year : stage.year, stage.level, pack).rounds, c.format);
  save.season = newSeason(ctx, o);
  delete save.season.dev; ensureCareerDev(save);
  if (c.virtualYear && stage.dynamic) save.season.label = 'F1 ' + c.virtualYear + ' — ' + pack.label;
  for (const t of pack.teams) save.season.cfg.teams[t.id] = Object.assign({ rank: t.rank }, save.season.cfg.teams[t.id] || {});
  // contrat : on continue celui en cours (meme ecurie) ou on en signe un nouveau
  const prevC = c.contract;
  const off = (c.offers || []).find(x => x.team === choice.team);
  if (prevC && prevC.team === choice.team && prevC.left > 0 && !c.sacked) prevC.left--;
  else c.contract = { team: choice.team, teamName: (pack.teams.find(t => t.id === choice.team) || {}).name || choice.team, years: off && off.years || 1, left: (off && off.years || 1) - 1, since: save.season.year };
  c.sacked = false; c.warned = false;
  save.season.trust = 60;
  c.offers = null;
  return save.season;
}

// Confiance de l'ecurie (0-100) : classement par rapport a l'objectif et duels avec le coequipier
function updateTrust(save) {
  const c = save.career, s = save.season;
  if (!c || !s || (s.level && s.level !== 'F1')) return;
  if (!s.objective) return;
  const st = standings(s);
  const done = st.done || 0;
  if (!done) return;
  const pos = st.drivers.findIndex(d => d.id === 'player') + 1 || st.drivers.length;
  const d = EXTRA.mateDuels(s);
  const w = Math.min(1, done / Math.max(4, (s.calendar.length || 20) * 0.4)); // en debut de saison, on juge peu
  const t = U.clamp(60 + ((s.objective.target - pos) * 5 + (d.me - d.mate) * 4) * w + (s.trustItw || 0), 0, 100); // + ce que tes interviews ont change
  s.trust = Math.round(t);
  c.feed = c.feed || [];
  if (s.trust < 30 && !c.warned && done >= 3) {
    c.warned = true;
    const lastR = s.calendar.filter(r => r.status === 'done').pop() || {};
    c.feed.push({ kind: 'ko', season: s.label, round: lastR.round, gp: lastR.gp, title: 'Ton écurie s\'inquiète', text: 'Les résultats sont loin de l\'objectif (' + s.objective.label.toLowerCase() + '). Sans réaction, ton contrat ne sera pas renouvelé.' });
  }
}


// Fin de saison en carriere : le joueur choisit lui-meme la saison suivante (n'importe quelle annee de F1 installee ou un autre championnat)
function setNextStage(ctx, save, t) {
  const c = save.career;
  if (!c || !save.seasonOver) throw new Error('La saison n\'est pas terminée');
  let stage;
  if (!t.level || t.level === 'F1') {
    const pk = ctx.packs.find(p => p.id === t.packId);
    if (!pk) throw new Error('Saison introuvable');
    stage = { level: 'F1', packId: pk.id, year: pk.year, team: 'offers' };
  } else {
    const jp = juniorPack(ctx, t.level, t.year ? +t.year : null, t.car);
    if (!jp) throw new Error('Catégorie absente');
    stage = { level: t.level, year: t.year ? +t.year : jp.carYear, car: jp.car, team: 'choose' };
  }
  stage.picked = true;
  let rest = c.path.slice(c.stageIdx + 1);
  if (rest[0] && rest[0].picked) rest = rest.slice(1); // on remplace un choix precedent
  // F1 : on garde les saisons F1 prevues apres l'annee choisie ; autre championnat : il s'intercale avant la suite du parcours
  const keep = stage.level === 'F1' ? rest.filter(x => x.level === 'F1' && x.year > stage.year) : rest;
  c.path = c.path.slice(0, c.stageIdx + 1).concat([stage], keep);
  c.finished = false;
  const k0 = (c.stageIdx) + ':';
  if (c.applications) for (const k of Object.keys(c.applications)) if (k.startsWith(k0)) delete c.applications[k];
  c.offers = careerOffers(ctx, save);
  return stage;
}

function finishSeason(ctx, save) {
  const review = seasonReview(save);
  const summary = { label: save.season.label, year: save.season.year, level: save.season.level, pos: review.pos, of: review.of, points: review.points,
    wins: review.wins, podiums: review.podiums, poles: review.poles, team: review.teamName, champion: review.champion,
    championName: review.standings.drivers[0] && review.standings.drivers[0].name, teamChampion: review.standings.teams[0] && review.standings.teams[0].name };
  if (save.myteam) Object.assign(summary, ECURIE.finish(save, review), { teamPos: review.teamPos });
  save.history = (save.history || []).concat([summary]);
  if (save.career) {
    updateReputation(save, review);
    const c = save.career;
    c.titles = (c.titles || 0) + (review.champion ? 1 : 0);
    c.wins = (c.wins || 0) + review.wins;
    c.podiums = (c.podiums || 0) + review.podiums;
    c.poles = (c.poles || 0) + review.poles;
    summary.objective = DEV.seasonBonus(save, review);
    summary.prize = DEV.seasonPrize(save, review);
    summary.teamPos = review.teamPos;
    // fin de contrat : objectif rate et confiance au plus bas -> pas de prolongation
    const trust = save.season.trust != null ? save.season.trust : 60;
    c.sacked = !!(summary.objective && !summary.objective.ok && trust < 30);
    summary.trust = trust; summary.sacked = c.sacked;
    if (c.contract && c.contract.left <= 0 && !c.sacked) summary.renewal = true;
    c.offers = careerOffers(ctx, save);
    c.finished = c.stageIdx + 1 >= c.path.length;
  }
  save.seasonOver = true;
  return summary;
}

function puFull(save) { try { return (CI.calendar(save.season.year) || []).length; } catch (e) { return 0; } }
module.exports = {
  setNextStage, stepDone, PU, resumeOptions, setResume, seriesVariant, buildReport, buildCalendar, newSeason,  puFull,nextStep, roundSteps, sessionsFor, prepareEvent, applyParsed, simulateEvent, standings, getPack, juniorPack,
  careerTemplates, careerOffers, applyTo, EXTRA, ensureCareerDev, pickRounds, formatCount, DEV, freeDrivers, fillSeat, startCareerStage, finishSeason, seasonReview, ECURIE, packHint, lapsFor,
};
