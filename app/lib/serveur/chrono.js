'use strict';
// Contre-la-montre : seul en piste, fantome, records.
module.exports = { ttView, ttData, ttStatus, ttSave, ttLaunch, ttApply }; // avant les require : les modules s'appellent entre eux
const path = require('path');
const U = require('../util');
const Modes = require('../modes');
const TR = require('../tracks');
const RI = require('../raceini');
const Game = require('../game');
const Steam = require('../steam');
const Apps = require('../apps');
const Volant = require('../volant');
const Graphismes = require('../graphismes');
const { store, S, ctx, CFG, DATA } = require('./etat');
const { teamPreview } = require('./vues');
const { prepareSkins, weatherNameMapper } = require('./lancement');

function ttData() { return store.get('timetrial.json', { car: null, records: {}, pending: null }); }

function ttSave(d) { store.set('timetrial.json', d); return d; }

function ttKey(track, layout, car) { return track + '|' + (layout || '') + '|' + car; }

function ttView(d) {
  const out = Object.assign({}, d);
  if (d.car) {
    const pk = S.packs.find(p => p.id === d.car.packId);
    const t = pk && pk.teams.find(x => x.id === d.car.team);
    out.carInfo = pk && t ? { year: pk.year, pack: pk.label || pk.title, team: t.name, color: t.color, car: t.car, carName: S.content.cars[t.car] ? S.content.cars[t.car].name : t.car,
      preview: t.drivers[d.car.seat || 0] ? teamPreview(t.drivers[d.car.seat || 0].car, t.drivers[d.car.seat || 0].skin) : null } : null;
    // circuits proposes : calendrier de l'annee (circuits installes), puis tous les autres
    if (pk) {
      const cal = Modes.buildCalendar(ctx(), pk.year, 'F1', pk).rounds;
      out.circuits = cal.map(r => ({ track: r.track, layout: r.layout || '', name: r.trackName, gp: r.gp, flag: r.flag, circuit: r.event, date: r.date }));
    }
  }
  return out;
}

function ttLaunch(b) {
  const d = ttData();
  if (d.pending && d.pending.status !== 'done') {
    if (Game.isAcRunning()) throw new Error('Assetto Corsa est encore ouvert : ferme-le avant de relancer.');
    d.pending = null;
  }
  if (!d.car) throw new Error('Choisis d\'abord ta voiture.');
  const c = ctx();
  const pack = c.packs.find(p => p.id === d.car.packId);
  if (!pack) throw new Error('Voitures introuvables');
  const tr = S.content.tracks[b.track];
  const L = tr && tr.layouts[b.layout || ''];
  if (!L) throw new Error('Circuit introuvable');
  // ta voiture : meme livree que dans les autres modes (ton numero, ton casque)
  const season = Modes.newSeason(c, { packId: pack.id, team: d.car.team, seat: d.car.seat || 0 });
  const g = require('../grid').build({ pack, cfg: Object.assign({}, season.cfg), profile: c.profile, circuitId: null, seed: 'tt', playerSkins: c.playerSkins,
    settings: { difficulty: 90, spread: 4, aggression: 30, maxCars: 40, perfMode: 'off' } });
  const me = g.entries.find(e => e.isPlayer);
  const ev = { entries: [me], jobs: g.jobs.filter(j => j.entry === me) };
  me.ballast = 0; me.restrictor = 0;
  const made = prepareSkins(ev);
  const cid = TR.circuitOfTrack(b.track);
  const st = store.settings();
  const base = U.readIni(path.join(CFG.docsAc, 'cfg', 'race.ini')) || {};
  try { Apps.ensureTrackPhysics(CFG.acRoot, b.track, b.layout); } catch (e) { /* facultatif ici */ }
  try { const as = st.assists; if (as) Apps.writeAssists(CFG.docsAc, as); } catch (e) { console.error('Aides', e.message); }
  const date = (b.date || (pack.year + '-07-01'));
  const built = RI.build({ track: b.track, layout: b.layout || '', circuitId: cid, date, hour: b.hour != null && b.hour !== '' ? +b.hour : 14, timeMult: 1,
    weather: b.weather || 'clear', weatherSeed: 'tt' + Date.now(), sessions: [{ type: 'H' }], ghost: b.ghost !== false,
    entries: [{ model: me.model, skin: me.skin, name: me.name, nat: me.nat, natName: me.natName }], penalties: true, trackState: 'optimum',
    geo: L.geo, base }, { weatherName: weatherNameMapper(), weatherController: CFG.weatherController });
  try { Apps.clearLauncherState(CFG.acRoot, { track: b.track, car: me.model }); } catch (e) { /* */ }
  try { Apps.writeAiConfig(CFG.acRoot, { traceOnly: true, mode: 'chrono', cat: require('../categories').ofLevel('F1'), track: b.track, car: me.model }); } catch (e) { console.error('Trace', e.message); }
  const iniFile = path.join(DATA, 'courses', 'tt_' + Date.now() + '.ini');
  Volant.debut({ car: me.model, skin: me.skin });
  Graphismes.debut({ voitures: 1, pluie: RI.isWet(built.weather) });
  const info = Game.launch({ iniText: built.text, iniFile, acRoot: CFG.acRoot, docsAc: CFG.docsAc, method: st.launchMethod || 'cm', cmExe: CFG.cmExe });
  if (!info.simulated) { try { require('../winhelp').handoff(); } catch (e) { /* ignore */ } } // AC passe devant le launcher
  try { const as = store.settings().assists; if (as) Apps.enforceAssists(CFG.docsAc, as); } catch (e) { /* ignore */ }
  d.pending = { kind: 'tt', status: 'launched', launchedAt: info.started, track: b.track, layout: b.layout || '', trackName: L.name, car: me.model, skin: me.skin,
    carName: S.content.cars[me.model] ? S.content.cars[me.model].name : me.model, team: me.teamName, color: me.color, year: pack.year, weather: built.weather, weatherLabel: built.weatherLabel,
    ambient: built.ambient, road: built.road, title: 'Contre-la-montre — ' + L.name, entries: [{ name: me.name, teamName: me.teamName, color: me.color, isPlayer: true }], sessions: [{ type: 'H' }], skinsMade: made, sawRunning: false };
  ttSave(d);
  return d.pending;
}

function ttStatus() {
  const d = ttData();
  const ev = d.pending;
  if (!ev) return { status: 'none' };
  const running = Game.isRaceRunning();
  if (running && !ev.sawRunning) { ev.sawRunning = true; ttSave(d); }
  const out = Game.readResults(CFG.docsAc, ev.launchedAt, CFG.acRoot);
  let status = running ? 'running' : out ? 'finished' : ev.sawRunning ? 'closed' : (Steam.failed() || Date.now() - ev.launchedAt > 240000 ? 'notStarted' : 'waiting');
  const r = { status, event: ev, tt: true, note: Steam.message() };
  if (out && !running) {
    const laps = [];
    for (const sess of out.sessions || []) for (const l of sess.laps || []) if (l.car === 0 && l.time > 0) laps.push({ t: l.time, cut: l.cuts > 0, sectors: l.sectors || [] });
    const valid = laps.filter(l => !l.cut).map(l => l.t);
    const best = valid.length ? Math.min(...valid) : null;
    const rec = (d.records[ttKey(ev.track, ev.layout, ev.car)] || [])[0];
    r.ttResult = { laps, best, record: rec ? rec.time : null, newRecord: best != null && (!rec || best < rec.time) };
    if (!laps.length) r.status = 'closed';
  }
  return r;
}

function ttApply(keep) {
  const d = ttData();
  const st = ttStatus();
  if (keep && st.ttResult && st.ttResult.best != null) {
    const ev = d.pending;
    const k = ttKey(ev.track, ev.layout, ev.car);
    const list = d.records[k] || [];
    list.push({ time: st.ttResult.best, date: Date.now(), laps: st.ttResult.laps.length, weather: ev.weatherLabel, team: ev.team, year: ev.year, carName: ev.carName, trackName: ev.trackName, color: ev.color });
    list.sort((a, b) => a.time - b.time);
    d.records[k] = list.slice(0, 10);
  }
  d.pending = null;
  ttSave(d);
  return ttView(d);
}
