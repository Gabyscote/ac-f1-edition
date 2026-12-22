'use strict';
// Multijoueur : carriere a deux.
module.exports = { mpGhostIndex, mpAfter, mpSnapshot, mpBlueprint }; // avant les require : les modules s'appellent entre eux
const Modes = require('../modes');
const { DATA, CFG, S, store, ctx } = require('./etat');
const MP = require('../multi')({ data: DATA, acRoot: () => CFG.acRoot, content: () => S.content, packs: () => S.packs });
const MP_KEYS = ['difficulty', 'spread', 'aggression', 'distancePct', 'format', 'practiceMin', 'qualiMin', 'sprints', 'weather', 'safetyCar', 'safetyCarModel', 'development', 'allTeams', 'perfMode', 'perfScale', 'penalties', 'components', 'parcFerme', 'startPos'];

function mpSnapshot(save) {
  if (!save || !save.season) return null;
  const s = save.season, st = Modes.standings(s);
  let pid = null;
  for (const r of s.calendar) for (const res of Object.values(r.results || {})) if (res && res.playerId) pid = res.playerId;
  const i = pid ? st.drivers.findIndex(d => d.id === pid) : -1;
  const pl = store.profile() || {};
  const cp0 = (s.cfg && s.cfg.player) || {};
  const row = i >= 0 ? st.drivers[i] : null;
  const trow = row ? st.teams.find(t => t.id === row.team) : null;
  const results = {};
  if (row) (row.results || []).forEach((v, k) => { if (v != null) results[k] = v; });
  return { name: pl.name || 'Pilote', teamId: cp0.team || null, seat: cp0.seat === 1 ? 1 : 0, team: row ? row.teamName : '', color: row ? row.color : '', points: row ? row.points : 0, rank: i >= 0 ? i + 1 : null, wins: row ? row.wins : 0, podiums: row ? row.podiums : 0, poles: row ? row.poles : 0, dnfs: row ? row.dnfs : 0,
    teamPoints: trow ? trow.points : 0, results, done: st.done, total: st.total, gps: s.calendar.map(r => r.gp), label: s.label };
}

function mpAfter(save) {
  try {
    const v = MP.duoView();
    if (!v || v.saveId !== save.id) return;
    const snap = mpSnapshot(save);
    if (snap) MP.duoReport(snap).catch(() => {});
  } catch (e) { /* le multijoueur ne bloque jamais la carriere */ }
}

// experimental : place de l'ami dans la grille (sa voiture est recopiee en direct dans cette course)
function mpGhostIndex(save, ev) {
  try {
    const v = MP.duoView();
    if (!v || !v.ghost || v.saveId !== save.id) return -1;
    const pi = ev.entries.findIndex(e => e.isPlayer);
    if (pi < 0) return -1;
    const other = Object.values(v.players || {}).find(x => x.pid !== v.mePid);
    let k = -1;
    if (other && other.teamId) k = ev.entries.findIndex((e, i) => i !== pi && e.teamId === other.teamId && e.seat === other.seat);
    if (k < 0 && v.mode === 'mates') k = ev.entries.findIndex((e, i) => i !== pi && e.teamId === ev.entries[pi].teamId);
    return k;
  } catch (e) { return -1; }
}

function mpBlueprint(save) {
  if (!save || !save.season) throw new Error('Partie introuvable');
  if (save.type !== 'championship' && save.type !== 'career') throw new Error('Seuls un championnat ou une carrière peuvent se jouer à deux');
  const s = save.season, pl = s.cfg.player || {};
  const settings = {};
  for (const k of MP_KEYS) if (save.settings && save.settings[k] !== undefined) settings[k] = save.settings[k];
  const pack = Modes.getPack(ctx(), s);
  const teams = pack ? pack.teams.filter(t => t.official !== false).map(t => ({ id: t.id, name: t.name, color: t.color })) : [];
  const events = s.calendar.map(r => r.event).filter(Boolean);
  const body = save.type === 'career' ? { stages: save.career.path, format: save.career.format, rounds: events, settings, template: undefined }
    : { packId: s.packId, rounds: events, settings };
  return { type: save.type, body, label: s.label, hostTeam: pl.team, hostSeat: pl.seat === 1 ? 1 : 0, teams, total: s.calendar.length };
}

Object.assign(module.exports, { MP });
