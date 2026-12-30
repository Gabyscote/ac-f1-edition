'use strict';
// Moteur du mode Endurance : course rapide et championnat multi-classes.
// Parties gardees a part (data\endurance\*.json) : l'ancienne interface ne les voit pas et ne peut pas s'y tromper.
const fs = require('fs');
const Steam = require('../steam');
const path = require('path');
const U = require('../util');
const ENDU = require('../categories/endurance');
const RULES = require('../categories/rules');
const EC = require('../categories/endu-career');
const LIFE = require('../categories/endu-life');
const REC = require('../records');
const CI = require('../donnees/circuits');
const TR = require('../tracks');
const RI = require('../raceini');
const Game = require('../game');
const Apps = require('../apps');
const Musiques = require('../musiques');
const Volant = require('../volant');
const Graphismes = require('../graphismes');
const Carrosserie = require('../carrosserie');
const Ia = require('../ia');
const Affichage = require('../affichage');
const Replays = require('../replays');
const ECURIE = require('../ecurie');
const GRID = require('../grid');
const Seasons = require('../seasons');

const START_HOUR = { sarthe: 16, spa: 13, losail: 11, bahrain: 14, imola: 13, interlagos: 12, cota: 12, fuji: 11 };

module.exports = function enduranceMode(o) {
  // o = { data, cfg: () => CFG, content: () => S.content, profile: () => profil, settings: () => reglages, port, weatherName: () => fn }
  const dir = () => path.join(o.data, 'endurance');
  const file = id => path.join(dir(), U.slug(id) + '.json');
  const load = id => U.readJson(file(id), null);
  const save = s => { s.updated = Date.now(); U.writeJson(file(s.id), s); return s; };
  const list = () => U.listFiles(dir()).filter(f => f.endsWith('.json')).map(f => U.readJson(path.join(dir(), f), null)).filter(Boolean)
    .map(s => ({ id: s.id, type: s.type, name: s.name, updated: s.updated, created: s.created, summary: summaryOf(s), category: s.category || 'endurance', career: s.career || null, preview: previewOf(s),
      pro: s.pro ? { rep: s.pro.rep, season: (s.pro.history || []).length + 1, cls: ((s.roster || []).find(e => e.isPlayer) || {}).cls, team: ((s.roster || []).find(e => e.isPlayer) || {}).team, year: s.year } : null })).sort((a, b) => b.updated - a.updated);
  function previewOf(s) { const p = (s.roster || []).find(e => e.isPlayer); return p ? '/img/car/' + encodeURIComponent(p.car) + '/' + encodeURIComponent(p.skin) + '/preview.jpg' : null; }
  const remove = id => { const f = file(id); if (fs.existsSync(f)) fs.renameSync(f, f + '.supprime'); };

  // ton ecurie (championnat a cote) : nom, livrees a toi des qu'elles sont installees, speciale du circuit, et le coequipier dans la meme classe
  function dressTeam(s, rd) {
    if (!s.team) return;
    const content = o.content(), me = s.roster[0], car = content && content.cars[me.car];
    if (!car) return;
    const mine = id => ((o.playerSkins && o.playerSkins()) || []).filter(x => x.car === id).map(x => x.skin);
    const liv = ECURIE.liveries(car, s.team.name, mine(me.car)), on = (o.settings() || {}).specialLiveries !== false, round = rd && { circuit: rd.event };
    me.team = s.team.name;
    if (liv.player) me.skin = (on && ECURIE.special(liv.player, round)) || liv.player.base;
    const g = ECURIE.matesLivery(liv, s.team.mate);
    let mate = s.roster.find(e => e.mate);
    if (!mate && s.team.mate) {
      mate = s.roster.find(e => !e.isPlayer && e.cls === me.cls && g && e.car === me.car && g.all.some(x => x.skin === e.skin)) || s.roster.find(e => !e.isPlayer && e.cls === me.cls);
      if (mate) Object.assign(mate, { mate: true, name: s.team.mate.name, nat: s.team.mate.nat || 'FRA', number: String(s.team.mate.number || ''), team: s.team.name, car: me.car, carName: me.carName });
      if (mate && !g) { const used = new Set(s.roster.filter(e => e !== mate && e.car === me.car).map(e => e.skin)), all = ECURIE.standIns(car); mate.skin = all.find(k => !used.has(k)) || all[0]; }
    }
    if (mate && g) mate.skin = (on && ECURIE.special(g, round)) || g.base;
    // un double du coequipier (sa livree sur une voiture d'une autre classe) devient un pilote invente
    if (s.team.mate) { const who = Seasons.tokens(s.team.mate.name).join(' '); for (const e of s.roster) if (!e.isPlayer && !e.mate && Seasons.tokens(e.name).join(' ') === who) Object.assign(e, Seasons.fictionalDriver('double_' + s.id + e.id)); }
    // aucun adversaire ne roule avec tes livrees
    for (const id of new Set(s.roster.map(e => e.car))) {
      const c = content.cars[id]; if (!c) continue;
      const l = ECURIE.liveries(c, s.team.name, mine(id)), named = l.mates.filter(m => m === ECURIE.matesLivery(l, s.team.mate));
      const ours = new Set([l.player, ...named].filter(Boolean).flatMap(x => x.all.map(k => k.skin)));
      const other = Object.keys(c.skins).filter(k => !ours.has(k) && !c.skins[k].generated && !/^[_.]/.test(k));
      s.roster.filter(e => !e.isPlayer && !e.mate && e.car === id && ours.has(e.skin)).forEach((e, i) => { if (other.length) { e.skin = other[i % other.length]; e.team = c.skins[e.skin].team || e.carName; } });
    }
  }

  function resolveRound(content, ev, year, gridSize) {
    const c = CI.circuit(ev.event);
    const t = c ? TR.resolve(content, ev.event, year, { gridSize }) : null;
    return { event: ev.event, name: ev.name || (c ? c.name : ev.event), flag: c ? c.flag : '', hours: ev.hours || 6, date: year + '-' + (ev.md || '06-01'),
      track: t && t.track, layout: t ? (t.layout || '') : '', trackName: t && t.name, pitboxes: t ? t.pitboxes : 0, status: 'pending', results: {} };
  }

  function summaryOf(s) {
    const done = (s.calendar || []).filter(r => r.status === 'done').length;
    const me = (s.roster || []).find(e => e.isPlayer);
    let pos = '';
    try { const st = ENDU.standings(s.calendar)[me.cls] || []; const i = st.findIndex(r => r.isPlayer); if (i >= 0 && done) pos = ' · P' + (i + 1) + ' ' + ENDU.BY_ID[me.cls].label; } catch (e) { /* */ }
    return (s.type === 'career' ? 'Saison ' + ((s.pro && s.pro.history || []).length + 1) + ' · ' + s.year + ' · ' : '') + (s.type === 'quick' ? (done ? 'Terminée' : 'À courir') : 'Manche ' + done + '/' + (s.calendar || []).length) + pos;
  }

  // body = { type: 'quick'|'championship', name, counts, player: { cls, car, skin }, realMinutes, raceHours, startHour, weather, difficulty, aggression, practice, quali,
  //          event (course rapide : circuit connu) | track + layout (n'importe quel circuit installe) | events (championnat) }
  function create(body) {
    const content = o.content();
    if (!content) throw new Error('Contenu pas encore chargé');
    const type = body.type === 'championship' || body.type === 'career' ? body.type : 'quick';
    const gt = body.series === 'gt';
    const CAL = gt ? ENDU.GT_CALENDAR : ENDU.CALENDAR;
    if (gt) { body.counts = { GT3: (body.counts || {}).GT3 || 0 }; if (!body.player || body.player.cls !== 'GT3') throw new Error('En GT, choisis une GT3'); }
    const year = +body.year || new Date().getFullYear();
    const det = ENDU.detect(content);
    const pcls = body.player && body.player.cls;
    if (!pcls || !det[pcls] || !det[pcls].length) throw new Error('Choisis ta classe et ta voiture (aucune voiture installée dans cette classe)');
    // carriere : la classe de depart depend de la reputation (debutant : LMP3 ou GT3, sauf si rien d'autre n'est installe)
    const startRep = body.realistic === false ? EC.START_REP.pro : EC.START_REP.beginner;
    if (type === 'career' && !EC.openClasses(det, gt ? 'gt' : 'endurance', startRep).includes(pcls)) throw new Error('Avec une réputation de débutant, tu commences en ' + EC.openClasses(det, gt ? 'gt' : 'endurance', startRep).map(c => ENDU.BY_ID[c].label).join(' ou ') + '.');
    const id = U.uid('endu');
    const roster = ENDU.buildRoster({ content, counts: body.counts || {}, player: body.player, profile: o.profile(), seed: id, difficulty: body.difficulty, aggression: body.aggression });
    if (roster.length < 2) throw new Error('Plateau trop petit : ajoute des voitures dans au moins une classe');
    let calendar;
    if (type === 'quick') {
      if (body.track) {
        const tr = content.tracks[body.track]; const L = tr && tr.layouts[body.layout || ''];
        if (!L) throw new Error('Circuit introuvable');
        const cid = TR.circuitOfTrack(body.track);
        calendar = [{ event: cid || 'custom', name: L.name, flag: cid ? (CI.circuit(cid) || {}).flag : '', hours: +body.raceHours || 6, date: year + '-06-14',
          track: body.track, layout: body.layout || '', trackName: L.name, pitboxes: L.pitboxes, status: 'pending', results: {} }];
      } else {
        const ev = CAL.find(x => x.event === body.event) || { event: body.event, hours: +body.raceHours || 6 };
        calendar = [resolveRound(content, Object.assign({}, ev, { hours: +body.raceHours || ev.hours }), year, roster.length)];
      }
    } else {
      const want = Array.isArray(body.events) && body.events.length ? body.events : CAL.map(x => x.event);
      calendar = CAL.filter(x => want.includes(x.event)).map(ev => resolveRound(content, ev, year, roster.length));
    }
    calendar = calendar.filter(r => r.track);
    if (!calendar.length) throw new Error('Aucun circuit de ce calendrier n\'est installé');
    calendar.forEach((r, i) => { r.round = i + 1; });
    const tm = ENDU.timing({ realMinutes: body.realMinutes, raceHours: body.raceHours || (calendar[0] && calendar[0].hours) });
    // regles de la categorie (Categories > Regles), avec les choix faits a la creation par-dessus
    const rules = Object.assign(RULES.values(gt ? 'gt' : 'endurance', o.settings() || {}), RULES.sanitize(gt ? 'gt' : 'endurance', Object.assign({}, body.rules || {},
      body.practice != null ? { practice: !!body.practice } : {}, body.quali != null ? { quali: body.quali !== false } : {})));
    const s = { id, type, category: gt ? 'gt' : 'endurance', created: Date.now(), year, roster, calendar, career: body.career || null, team: body.team || undefined,
      name: String(body.name || '').slice(0, 60) || (type === 'quick' ? (gt ? 'GT — ' : 'Endurance — ') + calendar[0].name : type === 'career' ? (gt ? 'Carrière GT — ' : 'Carrière Endurance — ') + ((o.profile() || {}).name || 'Pilote') : (gt ? 'Championnat GT ' : 'Championnat d\'endurance ') + year),
      cfg: { realMinutes: tm.realMin, raceHours: body.raceHours ? tm.raceHours : null, startHour: body.startHour != null && body.startHour !== '' ? +body.startHour : null,
        weather: body.weather || 'auto', practice: !!rules.practice, quali: rules.quali !== false, rules, difficulty: +body.difficulty || 92, aggression: +body.aggression || 30, copilot: String(body.copilot || '').replace(/[\r\n;=\[\]]/g, ' ').trim().slice(0, 40) } };
    if (type === 'career') s.pro = { rep: startRep, start: pcls, history: [], counts: Object.assign({}, body.counts || {}), events: calendar.map(r => r.event).filter(e => e !== 'custom'), feed: [] };
    if (type === 'career') LIFE.start(s);
    dressTeam(s);
    return save(s);
  }

  // ---------------------------------------------------------------- carriere (Endurance / GT)
  function careerInfo(s) {
    if (s.type !== 'career' || !s.pro) throw new Error('Ce n\'est pas une carrière');
    const over = nextRound(s) < 0;
    const det = ENDU.detect(o.content() || {});
    const r = over ? EC.review(s) : null;
    // la reputation de fin de saison est calculee a la volee : elle n'est gardee qu'au passage a la saison suivante
    const repAfter = r ? EC.nextRep(s.pro.rep, r) : null;
    const dropped = over && LIFE.dropped(s);
    const offers = over ? EC.offers(det, Object.assign({}, s, { pro: Object.assign({}, s.pro, { rep: repAfter }) }), { dropped }) : [];
    return { rep: s.pro.rep, repAfter, over, review: r, history: s.pro.history, offers, need: EC.needs(det, EC.series(s)), ladder: EC.ladder(det, EC.series(s)), season: s.pro.history.length + 1, year: s.year, dropped, life: LIFE.view(s), stats: REC.compute(LIFE.allRaces(s)) };
  }

  function nextSeason(s, b) {
    const info = careerInfo(s);
    if (!info.over) throw new Error('La saison n\'est pas terminée');
    const content = o.content();
    const det = ENDU.detect(content);
    const tmp = Object.assign({}, s, { pro: Object.assign({}, s.pro, { rep: info.repAfter }) });
    const pl = EC.validOffer(det, tmp, b || {});
    const offer = (info.offers.find(x => x.cls === pl.cls) || { teams: [] }).teams.find(t => t.car === pl.car && t.skin === pl.skin);
    if (!offer) throw new Error('Cette écurie ne t\'a pas fait d\'offre');
    s.pro.history.push(Object.assign({}, info.review, { repBefore: s.pro.rep, repAfter: info.repAfter }));
    LIFE.archive(s);
    s.pro.rep = info.repAfter;
    s.year = (+s.year || new Date().getFullYear()) + 1;
    const gt = s.category === 'gt';
    const CAL = gt ? ENDU.GT_CALENDAR : ENDU.CALENDAR;
    s.roster = ENDU.buildRoster({ content, counts: s.pro.counts, player: pl, profile: o.profile(), seed: s.id + '_' + s.year, difficulty: s.cfg.difficulty, aggression: s.cfg.aggression });
    // l'ecurie signee reste celle de l'offre, meme si la livree n'en donne pas le nom
    const meNext = s.roster.find(e => e.isPlayer); if (meNext && offer.team) meNext.team = offer.team;
    const want = s.pro.events && s.pro.events.length ? s.pro.events : CAL.map(x => x.event);
    let calendar = CAL.filter(x => want.includes(x.event)).map(ev => resolveRound(content, ev, s.year, s.roster.length)).filter(r => r.track);
    if (!calendar.length) calendar = CAL.map(ev => resolveRound(content, ev, s.year, s.roster.length)).filter(r => r.track);
    if (!calendar.length) throw new Error('Aucun circuit de ce calendrier n\'est installé');
    calendar.forEach((r, i) => { r.round = i + 1; });
    s.calendar = calendar;
    s.pending = null;
    LIFE.start(s, !!offer.current);
    return save(s);
  }

  function nextRound(s) { return (s.calendar || []).findIndex(r => r.status !== 'done' && r.status !== 'skipped'); }

  function view(s) {
    // carriere commencee avant l'arrivee des defis : elle en recoit un pour sa prochaine manche
    if (s.type === 'career' && s.pro && s.pro.challenge === undefined) { LIFE.setChallenge(s); save(s); }
    const out = JSON.parse(JSON.stringify(s));
    out.summary = summaryOf(s);
    out.standings = ENDU.standings(s.calendar);
    const ni = nextRound(s);
    if (s.type === 'career' && s.pro) { out.life = LIFE.view(s); delete out.pro.seasons; }
    out.next = ni >= 0 ? Object.assign({ roundIdx: ni }, s.calendar[ni]) : null;
    out.classes = ENDU.CLASSES.filter(c => s.roster.some(e => e.cls === c.id)).map(c => ({ id: c.id, label: c.label, color: c.color, entries: s.roster.filter(e => e.cls === c.id).length }));
    return out;
  }

  // voitures au depart et ordre de la grille
  function plateau(s, L) {
    // les classes rapides partent devant ; le joueur reste CAR_0 pour AC
    const others = s.roster.slice(1);
    const order = ENDU.CLASSES.map(c => c.id);
    others.sort((a, b) => order.indexOf(a.cls) - order.indexOf(b.cls));
    const roster = [s.roster[0]].concat(others);
    // pas plus de voitures que de stands : des adversaires de la classe la plus fournie restent a l'ecart, jamais toi ni ton coequipier
    if (L.pitboxes) GRID.fitBoxes(roster, Math.max(2, L.pitboxes), e => e.isPlayer || e.mate, e => e.cls);
    return { roster, grid: ENDU.startingGrid(roster) };
  }
  // presentation d'avant-course (lib/presentation.js), sur une copie : regarder ne change pas la partie
  function presentation(partie, tours, ordre) {
    const PR = require('../presentation');
    if (!ordre && (partie.cfg.quali || partie.cfg.practice)) return PR.PLUS_TARD;
    const s = JSON.parse(JSON.stringify(partie)), ri = nextRound(s), content = o.content(), rd = s.calendar[ri], L = rd && content && content.tracks[rd.track] && content.tracks[rd.track].layouts[rd.layout || ''];
    if (!L) return null;
    dressTeam(s, rd);
    const { roster, grid } = plateau(s, L), lance = ordre && s.pending && s.pending.order && rosterOf(s).filter(Boolean);
    return PR.enduranceDonnees({ content, acRoot: o.cfg().acRoot, s, rd, data: o.data, roster: lance ? PR.parOrdre(ordre, lance) : grid.map(i => roster[i]), classes: ENDU.CLASSES, hours: s.cfg.raceHours || rd.hours || 6, tours });
  }

  function launch(s) {
    const ri = nextRound(s);
    if (ri < 0) throw new Error('Championnat terminé');
    if (s.pending && Game.isAcRunning()) throw new Error('Assetto Corsa est encore ouvert : ferme-le avant de relancer.');
    const rd = s.calendar[ri];
    const content = o.content();
    const L = content.tracks[rd.track] && content.tracks[rd.track].layouts[rd.layout || ''];
    if (!L) throw new Error('Circuit introuvable : ' + rd.trackName);
    const CFG = o.cfg(), st = o.settings() || {};
    const penOn = (s.cfg.rules || {}).penalties !== false;
    dressTeam(s, rd);
    const { roster, grid } = plateau(s, L);
    const hours = s.cfg.raceHours || rd.hours || 6;
    const tm = ENDU.timing({ realMinutes: s.cfg.realMinutes, raceHours: hours });
    const sessions = [];
    if (s.cfg.practice) sessions.push({ type: 'P', minutes: 20, name: 'Essais libres' });
    if (s.cfg.quali) sessions.push({ type: 'Q', minutes: 15, name: 'Qualifications' });
    sessions.push({ type: 'R', minutes: tm.realMin, name: rd.name });
    const base = U.readIni(path.join(CFG.docsAc, 'cfg', 'race.ini')) || {};
    // applis en jeu : regles neutres (pas de DRS, pas de regles F1 de pneus / pieces / parc ferme)
    try { Apps.applyF1Rules(CFG.acRoot, { drsLap: 999, sc: false, vsc: true }); } catch (e) { /* applis facultatives */ }
    try { Apps.ensureTrackPhysics(CFG.acRoot, rd.track, rd.layout); } catch (e) { /* */ }
    try { Apps.writeAiConfig(CFG.acRoot, { ...Musiques.jeu(o.data, st), cutscene: st.cutscene !== false, final: st.finLauncher !== false, retours: st.retours, degats: st.degats, garage: st.garage, presentation: st.presentation !== false && sessions.length > 1, endu: ENDU.rulesIni(s.cfg.rules || {}, s), player: String((o.profile() || {}).name || '').split(/\s+/)[0], assist: st.aiAssist != null ? st.aiAssist : 1, stability: true, penalties: penOn, tyreRule: false, mate: -1,
      baseMult: tm.timeMult, raceMult: tm.timeMult, radio: ({ all: 2, important: 1, off: 0 })[st.engineerRadio || 'important'], voice: st.engineerVoice !== false, engAi: st.engineerAi || 'auto',
      enginePort: o.port, voiceVol: st.engineerVolume != null ? st.engineerVolume : 80, setup: false, parcFerme: false, sprint: false, vsc: (s.cfg.rules || {}).fcy !== false, trackKey: s.id + '_' + ri,
      refuel: true, classes: roster.map(e => e.cls), pts: ENDU.POINTS.length,
      mode: s.type === 'career' ? 'career' : 'endurance', career: s.type === 'career', cat: s.category || 'endurance', track: rd.track, car: s.roster[0].car }); } catch (e) { /* */ }
    // fenetre Objectifs : ceux de la carriere d'endurance, rien pour une course ou un championnat simple
    try { const ob = s.type === 'career' ? EC.objectives(s, ri, roster, ENDU.detect(content)) : { title: '', list: [] }; Apps.writeObjectives(CFG.acRoot, ob.title, ob.list); } catch (e) { /* */ }
    const rules = s.cfg.rules || {};
    const assists = Object.assign({}, st.assists || {}, rules.TYRE_BLANKETS != null ? { TYRE_BLANKETS: rules.TYRE_BLANKETS ? 1 : 0 } : {});
    try { if (Object.keys(assists).length) Apps.writeAssists(CFG.docsAc, assists); } catch (e) { /* */ }
    const built = RI.build({
      track: rd.track, layout: rd.layout, circuitId: rd.event !== 'custom' ? rd.event : null, date: rd.date, hour: s.cfg.startHour != null ? s.cfg.startHour : (START_HOUR[rd.event] || 13), hourIsRace: s.cfg.startHour == null,
      timeMult: tm.timeMult, weather: s.cfg.weather, weatherSeed: s.id + '_' + ri, sessions,
      entries: roster.map(e => ({ model: e.car, skin: e.isPlayer && o.casque ? o.casque(e.car, e.skin) : e.skin, name: e.name, nat: e.nat, natName: '', level: e.level, aggression: e.aggression })),
      startingPosition: grid.indexOf(0) + 1, penalties: false, jumpStart: rules.jumpStart, trackState: s.cfg.practice ? 'green' : 'fast', geo: L.geo, base,
    }, { weatherName: o.weatherName(), weatherController: CFG.weatherController });
    const iniFile = path.join(o.data, 'courses', 'endu_' + s.id + '_' + ri + '.ini');
    Volant.debut({ car: s.roster[0].car });
    Replays.debut({ voitures: roster.length, sessions, longueur: L.length });
    Affichage.debut({ car: s.roster[0].car, voitures: roster.length });
    Ia.debut();
    Carrosserie.debut(st.carrosserie !== false);
    Graphismes.debut({ voitures: roster.length, pluie: RI.isWet(built.weather) });
    const info = Game.launch({ iniText: built.text, iniFile, acRoot: CFG.acRoot, docsAc: CFG.docsAc, method: st.launchMethod || 'cm', cmExe: CFG.cmExe });
    if (!info.simulated) { try { require('../winhelp').handoff(); } catch (e) { /* */ } }
    s.pending = { roundIdx: ri, launchedAt: info.started, iniFile, sawRunning: false, order: roster.map(e => e.id), penalties: penOn, hours, timeMult: tm.timeMult, realMinutes: tm.realMin,
      weatherLabel: built.weatherLabel, wet: RI.isWet(built.weather), startHour: built.startHour, simulated: !!info.simulated };
    save(s);
    return s.pending;
  }

  function rosterOf(s) { const p = s.pending; return p && p.order ? p.order.map(id => s.roster.find(e => e.id === id)) : s.roster; }

  function status(s) {
    const ev = s.pending;
    if (!ev) return { status: 'none' };
    const running = Game.isRaceRunning();
    if (running && !ev.sawRunning) { ev.sawRunning = true; save(s); }
    const CFG = o.cfg();
    const out = Game.readResults(CFG.docsAc, ev.launchedAt, CFG.acRoot);
    let st = running ? 'running' : out ? 'finished' : ev.sawRunning ? 'closed' : (Steam.failed() || Date.now() - ev.launchedAt > 240000 ? 'notStarted' : 'waiting');
    const r = { status: st, event: ev, note: Steam.message() };
    if (out && !running) {
      const roster = rosterOf(s);
      const parsed = Game.parseResults(out, roster.length, Game.penaltyOpts(ev.penalties, roster));
      if (parsed.race && parsed.race.rows && parsed.race.rows.length) r.preview = ENDU.classify(roster, parsed.race.rows.map(x => Object.assign({}, x, { best: Game.fmtTime(x.best), penalty: Game.penaltyOf(parsed, x.car) })), ev.hours);
      else r.status = 'closed';
    }
    return r;
  }

  function poleOf(roster, parsed) {
    if (!parsed.quali || !parsed.quali.anyTime) return null;
    const pole = {};
    for (const i of parsed.quali.order) { const e = roster[i]; if (e && parsed.quali.best[i] != null && !pole[e.cls]) pole[e.cls] = e.id; }
    return pole;
  }

  // place du joueur sur la grille, dans sa classe (chrono en qualifications)
  function startOf(roster, parsed) {
    if (!parsed.quali || !parsed.quali.anyTime) return null;
    const cls = (roster.find(e => e && e.isPlayer) || {}).cls;
    const i = parsed.quali.order.filter(k => roster[k] && roster[k].cls === cls).findIndex(k => roster[k].isPlayer);
    return i >= 0 ? i + 1 : null;
  }

  function apply(s, mode) {
    const ev = s.pending;
    if (!ev) throw new Error('Aucune course en attente');
    Steam.cancel(); // plus rien a lancer pour cette manche
    const rd = s.calendar[ev.roundIdx];
    if (mode === 'simulate') return simulate(s);
    if (mode !== 'discard') {
      const CFG = o.cfg();
      const out = Game.readResults(CFG.docsAc, ev.launchedAt, CFG.acRoot);
      if (!out) throw new Error('Pas de résultats trouvés (race_out.json). Termine la course dans le jeu ou choisis « Simuler ».');
      const roster = rosterOf(s);
      const parsed = Game.parseResults(out, roster.length, Game.penaltyOpts(ev.penalties, roster));
      if (!parsed.race || !parsed.race.rows) throw new Error('La course n\'a pas été courue');
      rd.results = { race: ENDU.classify(roster, parsed.race.rows.map(x => Object.assign({}, x, { best: Game.fmtTime(x.best), penalty: Game.penaltyOf(parsed, x.car) })), ev.hours), pole: poleOf(roster, parsed), start: startOf(roster, parsed), wet: !!ev.wet, at: Date.now() };
      rd.status = 'done';
      LIFE.afterRound(s, ev.roundIdx, ENDU.detect(o.content() || {}));
    }
    s.pending = null;
    return save(s);
  }

  // Resultat simule (passer une manche) : niveau de l'equipage + hasard, par classe
  function simulate(s) {
    const ri = s.pending ? s.pending.roundIdx : nextRound(s);
    if (ri < 0) throw new Error('Championnat terminé');
    const rd = s.calendar[ri];
    const cls = ENDU.CLASSES.map(c => c.id);
    const rnd = U.rng(s.id + '_sim_' + ri);
    const me = (s.cfg.difficulty || 92) - 1;
    const scored = s.roster.map((e, i) => ({ i, e, sc: (e.isPlayer ? me : e.level || 90) + rnd() * 6 - (rnd() < 0.08 ? 50 : 0) }));
    scored.sort((a, b) => cls.indexOf(a.e.cls) - cls.indexOf(b.e.cls) || b.sc - a.sc);
    const kmh = c => (ENDU.BY_ID[c] || {}).kmh || 180;
    const lenKm = 6;
    const hours = s.cfg.raceHours || rd.hours || 6;
    const rows = scored.map((x, k) => ({ car: x.i, pos: k + 1, laps: Math.round(hours * kmh(x.e.cls) / lenKm * (x.sc < 60 ? 0.5 : 1 - k * 0.0005)), gap: '', best: '', dnf: x.sc < 60 }));
    rows.sort((a, b) => (a.dnf - b.dnf) || b.laps - a.laps); rows.forEach((r, k) => { r.pos = k + 1; });
    rd.results = { race: ENDU.classify(s.roster, rows, hours), pole: null, simulated: true, at: Date.now() };
    rd.status = 'done';
    LIFE.afterRound(s, ri, ENDU.detect(o.content() || {}));
    s.pending = null;
    return save(s);
  }

  function cancel(s) { Steam.cancel(); Volant.annuler(); Graphismes.annuler(); Carrosserie.annuler(); Ia.annuler(); Affichage.annuler(); Replays.annuler(); s.pending = null; return save(s); }

  return { list, load, save, create, view, launch, status, apply, simulate, cancel, remove, careerInfo, nextSeason, presentation };
};
