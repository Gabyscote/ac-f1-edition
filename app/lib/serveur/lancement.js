'use strict';
// Lancement d'un week-end : livrees, grille, meteo, fichier de course.
module.exports = { prepareSkins, weatherNameMapper, launchNext }; // avant les require : les modules s'appellent entre eux
const path = require('path');
const U = require('../util');
const Content = require('../content');
const Modes = require('../modes');
const TR = require('../tracks');
const RU = require('../donnees/rules');
const GOMMES = require('../donnees/gommes');
const SER = require('../donnees/series');
const RI = require('../raceini');
const Game = require('../game');
const Liv = require('../liveries');
const Apps = require('../apps');
const Musiques = require('../musiques');
const Volant = require('../volant');
const Graphismes = require('../graphismes');
const Carrosserie = require('../carrosserie');
const Ia = require('../ia');
const Affichage = require('../affichage');
const Replays = require('../replays');
const CATS = require('../categories');
const { S, store, CFG, ctx, PORT, APP, DATA } = require('./etat');
const { playerFirstName } = require('./ingenieur');
const { afterApply, f1Rules, objectivesFor } = require('./suivi');
const { mpGhostIndex, MP } = require('./duo');
const VIE = require('../vivant');
const { skinCasque } = require('./casque');

function weatherNameMapper() {
  const have = new Set((S.content.weather || []).map(w => w.toLowerCase()));
  return name => {
    if (!have.size || have.has(name.toLowerCase())) return name;
    const fallback = ['sol_05_broken_clouds', 'sol_03_scattered_clouds', 'sol_01_clear', '3_clear'].find(w => have.has(w));
    return fallback || name;
  };
}

function prepareSkins(ev) {
  const prof = store.profile();
  const made = [];
  for (const j of ev.jobs || []) {
    if (!j.base) continue;
    try {
      const spec = { acRoot: CFG.acRoot, car: j.car, base: j.base, id: j.id, ui: j.ui, numbers: store.settings().repaintNumbers === false ? null : j.numbers };
      if (j.kind === 'player') {
        // ton casque, avec les sponsors de l'ecurie de cette voiture (si active) ; une de tes livrees qui a deja le sien le garde
        const mine = s => S.playerSkins.some(x => x.car === j.car && x.skin === s);
        const own = mine(j.base) && S.content.cars[j.car] && Liv.hasOwnHelmet(CFG.acRoot, S.content.cars[j.car], j.base, mine);
        spec.helmetFiles = own ? {} : prof.helmets || {};
        spec.cspHelmets = own ? {} : prof.cspHelmets || {};
      } else if (j.donor) {
        const own = Liv.helmetFilesOfSkin(CFG.acRoot, j.donor.car, j.donor.skin);
        const baseFiles = new Set(Liv.helmetFilesOfSkin(CFG.acRoot, j.car, j.base) ? Object.keys(Liv.helmetFilesOfSkin(CFG.acRoot, j.car, j.base)) : []);
        spec.helmetFiles = {};
        for (const [k, v] of Object.entries(own)) if (baseFiles.has(k)) spec.helmetFiles[k] = v;
        spec.cspFromSkinIni = Liv.skinIniOf(CFG.acRoot, j.donor.car, j.donor.skin);
      }
      const r = Liv.makeSkin(spec);
      j.entry.livree = j.entry.skin; // celle d'avant : elle a sa photo, pas celle qu'on vient de peindre
      j.entry.skin = r.id;
      const sk = Content.scanSkin(r.dir, r.id);
      if (S.content.cars[j.car]) S.content.cars[j.car].skins[r.id] = sk;
      made.push({ skin: j.car + '/' + r.id, driver: j.ui.drivername, numbers: r.numbers ? r.numbers.repainted : null, reused: !!r.reused });
    } catch (e) {
      console.error('Livrée', j.car, j.base, e.message);
    }
  }
  return made;
}

function launchNext(save, opts) {
  opts = opts || {};
  if (save.pending && save.pending.status !== 'done') {
    // relance : l'ancien lancement est abandonne tant que le jeu n'est pas reellement en piste
    if (Game.isAcRunning()) throw new Error('Assetto Corsa est encore ouvert : ferme-le avant de relancer.');
    save.pending = null;
  }
  Modes.ensureCareerDev(save);
  try { Modes.PU.autoFit(save, Modes.puFull(save)); } catch (e) { /* */ }
  const c = ctx();
  const ev = Modes.prepareEvent(c, save);
  const suspendu = VIE.banned(save, ev.roundIdx);
  if (suspendu && !opts.simulate) throw new Error('Ton permis est suspendu : un réserviste court à ta place au ' + (save.season.calendar[ev.roundIdx] || {}).gp + '.');
  if (suspendu) save.vivantName = store.profile().name;
  if (suspendu) { try { ev.reserve = (Modes.freeDrivers(c, save.season.cfg, Modes.getPack(c, save.season))[0] || {}).name; } catch (e) { /* « Pilote de reserve » */ } }
  if (opts.simulate) {
    Modes.simulateEvent(save, ev);
    afterApply(save);
    return { simulated: true };
  }
  const made = prepareSkins(ev);
  const st = save.settings;
  // tour de formation : le jeu en compte un de plus, l'appli le retire partout ou il se lit : la distance ne change pas (pas avec un depart lance)
  const course = ev.sessions.find(x => x.type === 'R');
  const formation = !!st.formation && !!course && course.laps > 0 && !(st.depart === 'lance' && save.season.level === 'INDY');
  const year = save.season.year;
  const isF1 = save.season.level === 'F1';
  const rules = f1Rules(st, year, isF1, ev.step === 'sprint', save.season.level);
  rules.sc = rules.sc && !!ev.safetyCar;
  rules.scCar = ev.safetyCar ? ev.safetyCar.label : null;
  try {
    // la voiture de securite doit toujours suivre la grille (sinon Nuzzi prend le dernier pilote F1 comme safety car)
    Apps.applyF1Rules(CFG.acRoot, st.applyNuzzi !== false ? { ...rules, drsLap: rules.drsLap != null && formation ? rules.drsLap + 1 : rules.drsLap } : { sc: rules.sc });
  } catch (e) { console.error('Nuzzi', e.message); }
  // apps Lua autorisees sur ce circuit (arrets et pneus des IA) : sans ca, Nuzzi Pit demande un clic manuel
  let physics = null;
  try { physics = Apps.ensureTrackPhysics(CFG.acRoot, ev.track, ev.layout); } catch (e) { physics = { ok: false, reason: e.message }; }
  // aides & realisme (degats, usure, essence, ABS…) : ceux de la partie, sinon les reglages generaux du launcher
  const assistsOf = () => Object.assign({}, store.settings().assists || {}, (save.settings && save.settings.assists) || {});
  try { const as = assistsOf(); if (Object.keys(as).length) Apps.writeAssists(CFG.docsAc, as); } catch (e) { console.error('Aides', e.message); }
  // essence : meme quantite pour tous (pas de ravitaillement en F1), assez pour la course + marge
  const trackLay0 = S.content.tracks[ev.track] && S.content.tracks[ev.track].layouts[ev.layout || ''];
  let fuelL = null;
  try {
    const as = assistsOf();
    const fp = require('../fuel').plan(CFG.acRoot, ev.entries.map(e => e.model), (formation ? { ...course, laps: course.laps + 1 } : course), trackLay0 && trackLay0.length, as.FUEL_RATE);
    if (fp) fuelL = fp.litres;
  } catch (e) { console.error('Essence', e.message); }
  ev.f1ePenalties = st.penalties !== false;
  ev.f1eTyreRule = st.tyreRule !== false;
  // pneus choisis pour ce Grand Prix cette annee-la : le jeu n'en laisse pas d'autres (toi et les IA)
  const rnd = save.season.calendar[ev.roundIdx] || {};
  const pneus = isF1 && st.gommesGP !== false ? GOMMES.gommes(year, rnd.event && rnd.event !== 'custom' ? rnd.event : TR.circuitOfTrack(ev.track)) : null;
  ev.pneusGP = pneus ? GOMMES.libelle(pneus.liste) : null;
  // pieces du joueur : perte de puissance liee a l'usure + panne eventuelle decidee ici (declenchee en jeu par l'appli Lua)
  ev.puFail = null; ev.puChecked = true;
  try {
    const pl = Modes.PU.prelaunch(save, ev, Modes.puFull(save));
    const pe = pl && ev.entries.find(e => e.isPlayer);
    if (pe && pl.loss > 0) {
      const tot = (pe.restrictor || 0) + pl.loss, r0 = Math.floor(tot + 0.5);
      pe.restrictor = r0; pe.ballast = Math.round((pe.ballast || 0) + Math.max(0, tot - r0) * 7.5);
    }
    if (pl && pl.fail) ev.puFail = pl.fail;
    ev.puLoss = pl ? pl.loss : 0;
  } catch (e) { console.error('Pieces', e.message); }
  // probleme a gerer pendant la course, et pilotes qui t'en veulent : plus agressifs, places donnees a l'appli
  ev.pepin = VIE.pepin(save, ev, ev.puFail);
  const rancune = VIE.applyMoods(save, ev.entries);
  try { Apps.writeAiConfig(CFG.acRoot, { ...Musiques.jeu(DATA, store.settings()), rancune, pepin: ev.pepin, stands: VIE.mecanos(save), formation, jumpStart: st.jumpStart, cutscene: store.settings().cutscene !== false, final: store.settings().finLauncher !== false, retours: store.settings().retours, degats: store.settings().degats, garage: store.settings().garage, presentation: store.settings().presentation !== false && ev.sessions.length > 1 && ev.sessions.some(x => x.type === 'R'), gommes: pneus && pneus.liste, endu: { rolling: st.depart === 'lance' && save.season.level === 'INDY' }, quali: (ev.sessions.find(x => x.type === 'Q') || {}).stages, player: playerFirstName(), assist: st.aiAssist != null ? st.aiAssist : 1, stability: st.aiAssist !== 0, fuelRace: fuelL, penalties: ev.f1ePenalties,
    mate: -1, // maj161 : plus de regles coequipier, il conduit comme les autres IA
    teammate: (() => { const me = ev.entries.find(e => e.isPlayer); return me ? ev.entries.findIndex(e => !e.isPlayer && e.teamId === me.teamId) : -1; })(),
    mpGhost: mpGhostIndex(save, ev), puFail: ev.puFail, baseMult: st.timeMult || 1, raceMult: Math.round(Math.min(12, Math.max(1, 100 / (+st.distancePct || 100))) * (st.timeMult || 1) * 100) / 100, radio: ({ all: 2, important: 1, off: 0 })[st.engineerRadio || 'important'], laps: ((ev.sessions.find(x => x.type === 'R') || {}).laps) || 0,
    voice: st.engineerVoice !== false, engAi: st.engineerAi || 'auto', enginePort: PORT, voiceVol: st.engineerVolume != null ? Math.max(0, Math.min(100, +st.engineerVolume || 0)) : 80, status: (() => { try { const x = Modes.EXTRA.status(save); return x ? x.level : 0; } catch (e) { return 0; } })(), drsLap: rules && rules.drsLap, vsc: !!(rules && rules.vsc), wear: (() => { const w = parseFloat(assistsOf().TYRE_WEAR); return w > 0 ? w : 1; })(),
    gpLaps: (() => { try { return Modes.lapsFor(save.season.calendar[ev.roundIdx], st.distancePct || 100, false, save.season.level); } catch (e) { return 0; } })(),
    pts: (() => { try { return save.season.year && CATS.ofLevel(save.season.level) === 'f1' ? RU.racePoints(save.season.year).length : ((SER.get(save.season.level) || {}).points || []).length; } catch (e) { return 0; } })(),
    mode: save.type, career: !!save.career, cat: CATS.ofLevel(save.season.level), track: ev.track, car: (ev.entries.find(e => e.isPlayer) || {}).model,
    sprint: ev.step === 'sprint', tyreRule: ev.f1eTyreRule, redFlag: false, setup: st.engineerSetup !== false, parcFerme: st.parcFerme !== false && save.type !== 'quick', trackKey: save.id + '_' + ev.roundIdx + '_' + ev.step, downforce: Apps.downforceOf((save.season.calendar[ev.roundIdx] || {}).circuit || TR.circuitOfTrack(ev.track)) }); } catch (e) { console.error('IA', e.message); }
  try { if (mpGhostIndex(save, ev) > 0) MP.ghostStart(); else MP.ghostStop(); } catch (e) { console.error('Fantome', e.message); }
  try { Apps.writeGrid(CFG.acRoot, ev.entries, save.season && save.season.year); } catch (e) { /* widgets facultatifs */ }
  // objectifs du week-end : seulement en carriere (en championnat, course rapide ou partie a deux sans carriere, la fenetre reste vide)
  try { const ob = save.career ? objectivesFor(save, ev) : { title: '', list: [] }; Apps.writeObjectives(CFG.acRoot, ob.title, ob.list); } catch (e) { console.error('Objectifs', e.message); }
  // voix de l'ingenieur : noms des pilotes de cette course (en arriere-plan, pret en quelques secondes)
  const base = U.readIni(path.join(CFG.docsAc, 'cfg', 'race.ini')) || {};
  const round = save.season.calendar[ev.roundIdx];
  // meteo qui change pendant la course : plan joue par le controleur « f1e_meteo » (sinon meteo fixe de Pure)
  let wPlan = null;
  try {
    wPlan = RI.weatherPlan({ weather: ev.weather, weatherSeed: ev.weatherSeed, date: ev.date, circuitId: round.circuit !== 'custom' ? round.event : null, sessions: ev.sessions }, st.weatherChange || 'auto');
    if (wPlan && !Apps.ensureWeatherController(CFG.acRoot, path.join(APP, 'extras', 'f1e_meteo'))) wPlan = null;
    Apps.writeWeatherPlan(CFG.acRoot, wPlan, save.id + '_' + ev.roundIdx + '_' + ev.step);
  } catch (e) { console.error('Meteo', e.message); wPlan = null; }
  const trackLay = S.content.tracks[ev.track] && S.content.tracks[ev.track].layouts[ev.layout || ''];
  const built = RI.build({
    track: ev.track, layout: ev.layout, circuitId: round.circuit !== 'custom' ? round.event : null, date: ev.date, hour: ev.hour,
    timeMult: st.timeMult || 1, weather: ev.weather, weatherSeed: ev.weatherSeed, sessions: formation ? ev.sessions.map(x => (x === course ? { ...x, laps: x.laps + 1 } : x)) : ev.sessions,
    entries: ev.entries.map(e => ({ model: e.model, skin: e.isPlayer ? skinCasque(e.model, e.skin) : e.skin, name: e.name, nat: e.nat, natName: e.natName, level: e.level, aggression: e.aggression, ballast: e.ballast, restrictor: e.restrictor }))
      .concat(ev.safetyCar ? [Object.assign({}, ev.safetyCar, { isSafetyCar: true })] : []),
    fuel: fuelL, startingPosition: ev.startingPosition, penalties: false, // penalites de coupe d'AC remplacees par celles du launcher
    jumpStart: st.jumpStart, trackState: st.trackState === 'auto' ? null : st.trackState,
    geo: trackLay && trackLay.geo, base,
  }, { weatherName: weatherNameMapper(), weatherController: wPlan ? 'f1e_meteo' : CFG.weatherController });
  const iniFile = path.join(DATA, 'courses', ev.id + '.ini');
  Volant.debut({ car: (ev.entries.find(e => e.isPlayer) || {}).model, cat: CATS.ofLevel(save.season.level) }); // retour de force de la categorie
  Replays.debut({ voitures: ev.entries.length, sessions: ev.sessions, longueur: trackLay && trackLay.length });
  Affichage.debut({ cat: CATS.ofLevel(save.season.level), voitures: ev.entries.length });
  Ia.debut();
  Carrosserie.debut(store.settings().carrosserie !== false);
  Graphismes.debut({ voitures: ev.entries.length, pluie: RI.isWet(built.weather, wPlan && wPlan.phases) });
  const info = Game.launch({ iniText: built.text, iniFile, acRoot: CFG.acRoot, docsAc: CFG.docsAc, method: st.launchMethod || 'cm', cmExe: CFG.cmExe });
  if (!info.simulated) { try { require('../winhelp').handoff(); } catch (e) { /* ignore */ } } // AC passe devant le launcher
  try { const as = assistsOf(); if (Object.keys(as).length) Apps.enforceAssists(CFG.docsAc, as); } catch (e) { /* ignore */ }
  delete ev.jobs;
  ev.entries = ev.entries.map(e => ({ id: e.id, name: e.name, nat: e.nat, number: e.number, teamId: e.teamId, teamName: e.teamName, color: e.color, model: e.model, skin: e.skin, livree: e.livree, level: e.level, aggression: e.aggression, isPlayer: e.isPlayer, ballast: e.ballast, restrictor: e.restrictor }));
  save.pending = Object.assign(ev, { status: 'launched', launchedAt: info.started, method: info.method, cm: info.cm, iniFile, weatherLabel: built.weatherLabel + (wPlan ? ' · ' + wPlan.label : ''), weatherKey: built.weather, weatherChange: wPlan ? wPlan.phases : null,
    ambient: built.ambient, road: built.road, startHour: built.startHour, skinsMade: made, sawRunning: false, rules, physics: physics && { ok: physics.ok, changed: !!physics.changed, reason: physics.reason } });
  round.weather = round.weather || (st.weather === 'auto' ? built.weather : round.weather);
  store.save(save);
  return save.pending;
}
