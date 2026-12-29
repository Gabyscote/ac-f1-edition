'use strict';
// Pendant et apres la course : regles envoyees au jeu, resultats, reglage des IA, archives, statistiques.
module.exports = { archiveList, afterApply, f1Rules, objectivesFor, archiveDir, eventStatus, careerStats, raceSnapshot, archiveSeason }; // avant les require : les modules s'appellent entre eux
const fs = require('fs');
const path = require('path');
const U = require('../util');
const Modes = require('../modes');
const RU = require('../donnees/rules');
const SER = require('../donnees/series');
const Game = require('../game');
const Steam = require('../steam');
const { CFG, store, DATA, ctx } = require('./etat');
const { penaltyOpts, summaryOf, cardOf } = require('./parties');
const { MP, mpAfter } = require('./duo');

// Regles de course envoyees aux apps : DRS selon l'epoque, voiture de securite, VSC
function f1Rules(st, year, isF1, sprint, level) {
  const sd = isF1 ? null : SER.get(level);
  let drs = st.drsLap === 'off' ? null : st.drsLap === 'auto' || st.drsLap == null ? (isF1 || (sd && sd.drs === 'year') ? RU.drsLap(year, sprint) : (sd ? (sd.drs ? 3 : null) : 3)) : +st.drsLap;
  if (drs == null) drs = 999; // pas de DRS a cette epoque / dans ce championnat
  const vsc = st.vsc === 'on' ? true : st.vsc === 'off' ? false : (isF1 || (sd && sd.vsc === 'year') ? RU.vscExists(year) : !!(sd && sd.vsc));
  // maj162 : voiture de securite en veille (desactivee), VSC conservee
  return { drsLap: drs, sc: false, vsc };
}

// ordre de course enregistre par l'app Lua (toutes les 5 s) : reprise d'une course quittee en route
function raceSnapshot(ev) {
  try {
    const f = path.join(CFG.acRoot, 'apps', 'lua', 'Gaby_Strategie_IA', 'data', 'ordre_course.txt');
    const st = fs.statSync(f);
    if (!ev || st.mtimeMs < (ev.launchedAt || 0)) return null;
    const [l1, l2] = fs.readFileSync(f, 'utf8').split(/\r?\n/);
    const lap = +(String(l1).match(/L (\d+)/) || [])[1] || 0;
    const ids = ev.entries.map(e => e.id), seen = new Set(), grid = [];
    for (const x of String(l2 || '').split(',')) { const i = +x; if (Number.isInteger(i) && ids[i] && !seen.has(i)) { seen.add(i); grid.push(ids[i]); } }
    if (grid.length < 2) return null;
    ids.forEach((id, i) => { if (!seen.has(i)) grid.push(id); });
    return { lap, grid, names: grid.slice(0, 5).map(id => (ev.entries.find(e => e.id === id) || {}).name) };
  } catch (e) { return null; }
}

function eventStatus(save) {
  const ev = save.pending;
  if (!ev) return { status: 'none' };
  const running = Game.isRaceRunning();
  if (running && !ev.sawRunning) { ev.sawRunning = true; store.save(save); }
  const out = Game.readResults(CFG.docsAc, ev.launchedAt, CFG.acRoot);
  const elapsed = Date.now() - ev.launchedAt;
  let status = 'waiting';
  if (running) status = 'running';
  else if (out) status = 'finished';
  else if (ev.sawRunning) status = 'closed';
  else if (Steam.failed() || elapsed > 240000) status = 'notStarted';
  const r = { status, elapsed, event: ev, note: Steam.message() };
  if (!out && !running && ev.step !== 'qualif') { const sn = raceSnapshot(ev); if (sn) r.resumeRace = { lap: sn.lap, names: sn.names }; }
  if (out && !running) {
    const parsed = Game.parseResults(out, ev.entries.length, penaltyOpts(ev));
    r.parsed = parsed;
    if (parsed.race) r.preview = parsed.race.rows.map(row => {
      const e = ev.entries[row.car] || {};
      return { pos: row.pos, name: e.name, team: e.teamName, color: e.color, isPlayer: e.isPlayer, laps: row.laps, gap: row.gap, best: Game.fmtTime(row.best), dnf: row.dnf };
    });
    r.report = Modes.buildReport(ev, parsed);
    if (parsed.quali) r.qualiPreview = parsed.quali.order.map((i, k) => ({ pos: k + 1, name: (ev.entries[i] || {}).name, best: Game.fmtTime(parsed.quali.best[i]), isPlayer: (ev.entries[i] || {}).isPlayer }));
    r.completed = parsed.race ? parsed.race.completed : false;
    r.resume = Modes.resumeOptions(ev, parsed);
    if (ev.step === 'qualif') {
      // essais + qualifs seulement : on montre la grille de depart avec les penalites moteur / boite
      const s0 = save.season, rd = s0.calendar[ev.roundIdx];
      r.completed = !!(parsed.quali && parsed.quali.anyTime);
      if (r.completed) {
        const ids = ev.entries.map(e => e.id);
        const grid = Modes.PU.applyGrid(parsed.quali.order.map(i => ids[i]), rd.gridPens || {});
        r.preview = grid.map((id, k) => { const i = ids.indexOf(id); const e = ev.entries[i] || {}; const pn = (rd.gridPens || {})[id];
          return { pos: k + 1, name: e.name, team: e.teamName, color: e.color, isPlayer: e.isPlayer, laps: 'Q' + (parsed.quali.order.indexOf(i) + 1), gap: pn ? (pn >= 99 ? 'Fond de grille' : '+' + pn + ' places') : '', best: Game.fmtTime(parsed.quali.best[i]), dnf: false }; });
      }
    }
    r.started = parsed.race ? parsed.race.started : false;
  }
  return r;
}

// Reglage automatique des IA apres chaque course (desactivable : reglage « aiAuto » de la partie)
function autoTuneAI(save) {
  try {
    if (!save || !save.season || !save.settings || save.settings.aiAuto === false || save.type === 'quick') return;
    const AIA = require('../aianalysis');
    const hist = [];
    for (const rd of save.season.calendar || []) for (const k of Object.keys(rd.results || {})) { const m = rd.results[k] && rd.results[k].aiStats; if (m && m.settings) hist.push(m); }
    hist.sort((a, b) => a.when - b.when);
    const st = save.settings;
    const cur = { difficulty: st.difficulty, spread: st.spread, aggression: st.aggression, aiAssist: st.aiAssist != null ? st.aiAssist : 1 };
    const adv = AIA.autoAdvise(hist, cur);
    if (adv.propose) {
      Object.assign(st, adv.propose);
      save.aiTune = (save.aiTune || []).concat([{ when: Date.now(), notes: adv.notes, from: cur, to: adv.propose }]).slice(-12);
    }
  } catch (e) { console.error('Reglage auto IA', e.message); }
}

// Archives : chaque saison terminee est gardee en entier (classements, resultats de chaque manche) dans data\\archives\\<partie>
function archiveDir(id) { return path.join(DATA, 'archives', U.slug(id)); }

function archiveSeason(save) {
  try {
    const hist = save.history || [];
    if (!hist.length || !save.season) return;
    const n = hist.length - 1;
    const f = path.join(archiveDir(save.id), n + '.json');
    if (U.exists(f)) return;
    if (hist[n].label !== save.season.label) return; // la saison en cours n'est pas celle du dernier bilan
    fs.mkdirSync(archiveDir(save.id), { recursive: true });
    U.writeJson(f, { label: save.season.label, year: save.season.year, level: save.season.level, packId: save.season.packId, summary: hist[n], at: Date.now(),
      player: save.season.cfg && save.season.cfg.player, calendar: save.season.calendar, standings: Modes.standings(save.season) });
  } catch (e) { console.error('Archive de saison', e.message); }
}

// Objectifs du week-end et de la saison, pour la fenetre « Objectifs » du jeu
function objectivesFor(save, ev) {
  const se = save.season, rd = se.calendar[ev.roundIdx] || {};
  const list = [];
  const pi = ev.entries.findIndex(e => e.isPlayer);
  const mi = pi < 0 ? -1 : ev.entries.findIndex((e, k) => k !== pi && e.teamId === ev.entries[pi].teamId);
  const c = save.career;
  const ch = c && c.challenge;
  if (ch && ch.round === rd.round) {
    const rw = ch.reward ? 'Prime : ' + ch.reward + ' M€' : '';
    if (ch.type === 'beat') { const r = ev.entries.find(e => e.driverId === ch.rival); list.push({ kind: 'beat', text: ch.title, a: r ? r.name : '', b: rw }); }
    else list.push({ kind: 'top', text: ch.title, a: ch.target, b: rw });
  }
  if (mi >= 0) {
    let duel = '';
    try { const d = Modes.EXTRA.mateDuels(se); duel = 'Duels cette saison : ' + d.me + ' - ' + d.mate; } catch (e) { /* */ }
    list.push({ kind: 'mate', text: 'Finir devant ton coéquipier (' + ev.entries[mi].name + ')', a: mi, b: duel });
  }
  if (rd.gridPens && rd.gridPens.player) list.push({ kind: 'grid', text: 'Pénalité de grille : ' + (rd.gridPens.player >= 99 ? 'départ en fond de grille' : '+' + rd.gridPens.player + ' places'), a: '', b: 'Moteur ou boîte au-delà du quota' });
  if (se.objective && save.type !== 'quick') {
    let pos = '';
    try { const st = Modes.standings(se); const p = st.drivers.findIndex(d => d.id === 'player') + 1; if (p) pos = 'Actuellement P' + p + ' au championnat'; } catch (e) { /* */ }
    list.push({ kind: 'season', text: 'Saison : ' + se.objective.label, a: se.objective.target, b: pos });
  }
  if (c && se.trust != null) list.push({ kind: 'trust', text: 'Confiance de l\'écurie : ' + se.trust + ' / 100', a: '', b: se.trust < 30 ? 'Attention : contrat menacé' : '' });
  if (c && c.contract) list.push({ kind: 'contract', text: 'Contrat : ' + (c.contract.left > 0 ? 'encore ' + c.contract.left + ' saison' + (c.contract.left > 1 ? 's' : '') + ' après celle-ci' : 'se termine en fin de saison'), a: '', b: '' });
  const pu = se.components && se.components.player;
  if (pu) list.push({ kind: 'parts', text: 'Moteur n°' + pu.eng.n + ' (usure ' + Math.round(pu.eng.wear * 100) + ' %) · boîte n°' + pu.gb.n + ' (' + Math.round(pu.gb.wear * 100) + ' %)', a: '', b: '' });
  return { title: (rd.gp || '') + (se.label ? ' · ' + se.label : ''), list };
}

// Statistiques completes : toutes les saisons archivees + la saison en cours
function careerStats(save) {
  const seasons = [];
  for (const i of archiveList(save)) { const a = U.readJson(path.join(archiveDir(save.id), i + '.json'), null); if (a && a.calendar) seasons.push({ label: a.label, year: a.year, calendar: a.calendar, standings: a.standings }); }
  if (save.season && !save.seasonOver) { let stn = null; try { stn = Modes.standings(save.season); } catch (e) { /* */ } seasons.push({ label: save.season.label, year: save.season.year, calendar: save.season.calendar, current: true, standings: stn }); }
  // records : series, plus belle remontee, premieres fois, duels par coequipier, bilan par ecurie
  const rec = { winRun: 0, podRun: 0, ptsRun: 0, comeback: null, firstWin: null, firstPole: null, firstPodium: null };
  const run = { win: 0, pod: 0, pts: 0 };
  const mates = {}, teams = {};
  const tot = { starts: 0, wins: 0, podiums: 0, poles: 0, fastest: 0, points: 0, dnf: 0, top10: 0, sprintWins: 0, frontRows: 0, best: null, beatMate: 0, mateDuels: 0, laps: 0 };
  const circuits = {}, per = [];
  for (const se of seasons) {
    const ps = { label: se.label, starts: 0, wins: 0, podiums: 0, poles: 0, fastest: 0, dnf: 0, current: !!se.current };
    if (se.standings && se.standings.drivers) { const k = se.standings.drivers.findIndex(d => d.id === 'player'); if (k >= 0) { ps.champ = k + 1; ps.points = se.standings.drivers[k].points; ps.team = se.standings.drivers[k].teamName; } }
    for (const r of se.calendar || []) {
      const sp = r.results && r.results.sprint;
      if (sp && sp.order && sp.order[0] && sp.order[0].id === 'player') tot.sprintWins++;
      const g = r.results && r.results.gp;
      if (!g || !g.order) continue;
      const i = g.order.findIndex(o => o.id === 'player');
      if (i < 0) continue;
      const o = g.order[i];
      tot.starts++; ps.starts++;
      const pos = o.dnf ? null : i + 1;
      if (!pos) { tot.dnf++; ps.dnf++; }
      if (pos === 1) { tot.wins++; ps.wins++; }
      if (pos && pos <= 3) { tot.podiums++; ps.podiums++; }
      if (pos && pos <= 10) tot.top10++;
      if (pos && (tot.best == null || pos < tot.best)) tot.best = pos;
      const q = g.quali || [];
      if (q[0] === 'player') { tot.poles++; ps.poles++; }
      if (q.indexOf('player') >= 0 && q.indexOf('player') < 2) tot.frontRows++;
      if (g.fastest === 'player') { tot.fastest++; ps.fastest++; }
      // series et records
      run.win = pos === 1 ? run.win + 1 : 0; run.pod = pos && pos <= 3 ? run.pod + 1 : 0; run.pts = pos && pos <= 10 ? run.pts + 1 : 0;
      rec.winRun = Math.max(rec.winRun, run.win); rec.podRun = Math.max(rec.podRun, run.pod); rec.ptsRun = Math.max(rec.ptsRun, run.pts);
      const gridPos = (g.quali || []).indexOf('player') + 1;
      if (pos && gridPos > 0 && gridPos - pos > 0 && (!rec.comeback || gridPos - pos > rec.comeback.gain)) rec.comeback = { gain: gridPos - pos, from: gridPos, to: pos, gp: r.gp, season: se.label };
      if (pos === 1 && !rec.firstWin) rec.firstWin = { gp: r.gp, season: se.label };
      if (pos && pos <= 3 && !rec.firstPodium) rec.firstPodium = { gp: r.gp, season: se.label, pos };
      if (q[0] === 'player' && !rec.firstPole) rec.firstPole = { gp: r.gp, season: se.label };
      const tn = (g.drivers && g.drivers.player && g.drivers.player.teamName) || '?';
      const tt = teams[tn] || (teams[tn] = { team: tn, starts: 0, wins: 0, podiums: 0, points: 0 });
      tt.starts++; if (pos === 1) tt.wins++; if (pos && pos <= 3) tt.podiums++;
      try { tt.points += RU.scoreRace(g.order, se.year, { fastestLapId: g.fastest }).player || 0; } catch (e) { /* */ }
      try { const pts = RU.scoreRace(g.order, se.year, { fastestLapId: g.fastest }); tot.points += pts.player || 0; } catch (e) { /* */ }
      const me = g.drivers && g.drivers.player;
      const mateId = me && Object.keys(g.drivers).find(id => id !== 'player' && g.drivers[id].team === me.team);
      const mi = mateId ? g.order.findIndex(x => x.id === mateId) : -1;
      if (mi >= 0) { tot.mateDuels++; const won = i < mi || (g.order[mi].dnf && !o.dnf); if (won) tot.beatMate++;
        const mn = g.drivers[mateId].name || mateId; const mm = mates[mn] || (mates[mn] = { name: mn, team: g.drivers[mateId].teamName || '', me: 0, him: 0 });
        if (won) mm.me++; else if (!(o.dnf && g.order[mi].dnf)) mm.him++; }
      const key = r.circuit || r.event;
      const c = circuits[key] || (circuits[key] = { gp: r.gp, name: r.name, flag: r.flag, starts: 0, wins: 0, best: null, bestQ: null, bestQYear: null });
      c.starts++; if (pos === 1) c.wins++;
      if (pos && (c.best == null || pos < c.best)) c.best = pos;
      const qt = g.qualiBest && g.qualiBest.player;
      if (qt && (c.bestQ == null || qt < c.bestQ)) { c.bestQ = qt; c.bestQYear = se.year; }
    }
    per.push(ps);
  }
  tot.points = Math.round(tot.points * 10) / 10;
  Object.values(teams).forEach(t => { t.points = Math.round(t.points * 10) / 10; });
  return { totals: tot, seasons: per, records: rec, mates: Object.values(mates).sort((a, b) => (b.me + b.him) - (a.me + a.him)), teams: Object.values(teams),
    circuits: Object.values(circuits).sort((a, b) => b.starts - a.starts || (a.best || 99) - (b.best || 99)) };
}

function archiveList(save) {
  const out = [];
  (save.history || []).forEach((x, i) => { if (U.exists(path.join(archiveDir(save.id), i + '.json'))) out.push(i); });
  return out;
}

function afterApply(save) {
  autoTuneAI(save);
  save.pending = null;
  if (!Modes.nextStep(save) && !save.seasonOver) { Modes.finishSeason(ctx(), save); archiveSeason(save); }
  save.summary = summaryOf(save);
  save.card = cardOf(save);
  store.save(save);
  try { MP.ghostStop(); } catch (e) { /* */ }
  mpAfter(save);
}
