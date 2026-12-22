'use strict';
// Ingenieur de course : voix, micro, et classement en direct qu'il commente.
module.exports = { playerFirstName, withPlayerName, champFacts }; // avant les require : les modules s'appellent entre eux
const fs = require('fs');
const path = require('path');
const Modes = require('../modes');
const RU = require('../data/rules');
const { store, CFG, DATA } = require('./etat');

// Championnat en direct pour l'ingenieur : classement actuel et effet de la course si elle finissait maintenant
const normName = x => String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
let _actEv = { t: 0, v: null };

function activeEvent() {
  if (Date.now() - _actEv.t < 15000) return _actEv.v;
  let found = null;
  try {
    for (const sv of store.listSaves()) {
      const sa = store.load(sv.id);
      const ev = sa && sa.pending;
      if (sa && sa.season && ev && ev.status !== 'done' && ev.entries && ev.step && (ev.step === 'gp' || ev.step === 'sprint') && (!found || (ev.launchedAt || 0) > (found.pending.launchedAt || 0))) found = sa;
    }
  } catch (e) { found = null; }
  _actEv = { t: Date.now(), v: found };
  return found;
}

function champFacts(order, final) {
  try {
    const save = activeEvent(); if (!save || !Array.isArray(order) || !order.length) return '';
    const s = save.season, ev = save.pending;
    const byName = new Map(); ev.entries.forEach(e => { byName.set(normName(e.name), e); const l = normName(e.name).split(' ').pop(); if (!byName.has(l)) byName.set(l, e); });
    const cls = []; const seen = new Set();
    for (const n of order) { const e = byName.get(normName(n)) || byName.get(normName(n).split(' ').pop()); if (e && !seen.has(e.id)) { seen.add(e.id); cls.push({ id: e.id }); } }
    if (cls.length < 3) return '';
    const st = Modes.standings(s);
    const sprint = ev.step === 'sprint';
    const double = !sprint && RU.doublePointsFinale && RU.doublePointsFinale(s.year) && ev.roundIdx === s.calendar.length - 1;
    const pts = RU.scoreRace(cls, s.year, { sprint, double });
    const rows = st.drivers.map(d => ({ id: d.id, name: d.name, team: d.teamName, points: d.points + (pts[d.id] || 0), before: d.points, positions: d.positions }));
    const me = ev.entries.find(e => e.isPlayer); if (!me) return '';
    const idOf = d => d.id;
    const rank0 = st.drivers.findIndex(d => idOf(d) === me.id), pl0 = st.drivers[rank0];
    const nowRows = RU.sortStandings(rows.map(r => Object.assign({}, r)));
    const rank1 = nowRows.findIndex(r => r.id === me.id), pl1 = nowRows[rank1];
    const last = n => String(n || '').split(' ').pop();
    const me1 = playerFirstName();
    const L = [];
    L.push('Championnat pilotes avant cette course : ' + (pl0 ? me1 + ' P' + (rank0 + 1) + ' avec ' + pl0.points + ' pts' : me1 + ' pas encore classé') + (st.drivers[0] && rank0 !== 0 ? ', leader ' + last(st.drivers[0].name) + ' ' + st.drivers[0].points + ' pts' : ' (leader)') + ' ; manche ' + (ev.roundIdx + 1) + ' sur ' + s.calendar.length);
    if (pl1) {
      const gained = pts[me.id] || 0, lead = nowRows[0];
      L.push((final ? 'Résultat final : ' : 'Si la course finissait maintenant : ') + me1 + ' marque ' + gained + ' pts et sera P' + (rank1 + 1) + ' au championnat avec ' + pl1.points + ' pts' + (rank1 === 0 ? ' (il prend ou garde la tête' + (nowRows[1] ? ', ' + (pl1.points - nowRows[1].points) + ' pts d\'avance sur ' + last(nowRows[1].name) : '') + ')' : ', à ' + (lead.points - pl1.points) + ' pts du leader ' + last(lead.name)) + (rank0 >= 0 && rank1 < rank0 ? ' ; il gagne ' + (rank0 - rank1) + ' place(s)' : (rank0 >= 0 && rank1 > rank0 ? ' ; il perd ' + (rank1 - rank0) + ' place(s)' : '')));
    }
    const tm = ev.entries.find(e => e.teamName === me.teamName && !e.isPlayer);
    if (tm) { const r = nowRows.find(x => x.id === tm.id); if (r) L.push('Coéquipier ' + last(tm.name) + ' : ' + (pts[tm.id] || 0) + ' pts aujourd\'hui, ' + r.points + ' au total'); }
    const tmap = {}; rows.forEach(r => { tmap[r.team] = (tmap[r.team] || 0) + r.points; });
    const teams = Object.entries(tmap).sort((a, b) => b[1] - a[1]); const ti = teams.findIndex(x => x[0] === me.teamName);
    if (ti >= 0) L.push('Championnat constructeurs (projeté) : ' + me.teamName + ' P' + (ti + 1) + ' avec ' + Math.round(teams[ti][1]) + ' pts');
    return L.join('\n');
  } catch (e) { return ''; }
}

// prenom du joueur (profil) pour l'ingenieur ; l'appli en jeu ecrit encore « Gabriel » dans ses anciennes versions
function playerFirstName() { const n = String((store.profile() || {}).name || '').trim(); return n.split(/\s+/)[0] || 'le pilote'; }

function withPlayerName(t) { const n = playerFirstName(); return n === 'Gabriel' ? String(t || '') : String(t || '').replace(/\bGabriel\b(?!\s+[A-ZÀ-Ý])/g, n); }

const VOICES = ['fr-FR-HenriNeural', 'fr-FR-RemyMultilingualNeural', 'fr-FR-DeniseNeural', 'fr-FR-VivienneMultilingualNeural'];
const wantedVoice = () => { const v = (store.settings() || {}).engineerVoiceName; return VOICES.includes(v) ? v : VOICES[0]; };
const VF = require('../voixfr')(() => CFG.acRoot, DATA, wantedVoice);
const MICSTT = require('../micstt')(DATA);
const engLog = m => { try { fs.appendFileSync(path.join(DATA, 'ingenieur.log'), new Date().toISOString() + ' ' + m + '\n'); } catch (e) { /* */ } };
const ENG = require('../engineer')(() => CFG.acRoot, DATA);

Object.assign(module.exports, { wantedVoice, VF, ENG, engLog, MICSTT });
