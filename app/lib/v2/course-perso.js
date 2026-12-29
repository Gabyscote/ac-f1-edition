'use strict';
const QUALIFS = require('../qualifs');
// Course perso : n'importe quelle voiture installee, n'importe quel circuit, ses propres regles (comme Content Manager,
// dans l'interface d'AC Paddock). Etat garde dans data/course_perso.json : { last, lastFree, presets[], pending, history[] }.
// Course libre (cfg.free) : le meme ecran, seul en piste, une seule seance d'essais, sans course ni qualifications.
// Le lancement passe par Game.launch, qui attend Steam (lib/steam.js) avant d'ouvrir la course.
const path = require('path');
const U = require('../util');
const SER = require('../data/series');
const RU = require('../data/rules');
const GOMMES = require('../data/gommes');
const ENDU = require('../categories/endurance');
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
const Steam = require('../steam');

// Groupes de voitures (onglets de l'ecran de choix), du plus specifique au plus general
const GROUPS = [
  { id: 'f1', label: 'Formule 1', color: '#e10600' },
  { id: 'f2', label: 'F2', color: '#0090d0', level: 'F2' },
  { id: 'f3', label: 'F3', color: '#7a5cff', level: 'F3' },
  { id: 'f4', label: 'F4', color: '#ff7a00', level: 'F4' },
  { id: 'indy', label: 'IndyCar', color: '#d4af37', level: 'INDY' },
  { id: 'sf', label: 'Super Formula', color: '#ff2d55', level: 'SF' },
  { id: 'fe', label: 'Formula E', color: '#00c389', level: 'FE' },
  { id: 'classic', label: 'F1 classiques', color: '#c9a86a', level: 'CLASSIC' },
  { id: 'HYPERCAR', label: 'Hypercar', color: '#e4002b' },
  { id: 'LMP2', label: 'LMP2', color: '#0072ce' },
  { id: 'LMP3', label: 'LMP3', color: '#8e44ad' },
  { id: 'GT3', label: 'GT3', color: '#f39200' },
  { id: 'mono', label: 'Autres monoplaces', color: '#9aa4b2' },
  { id: 'gt', label: 'GT et sport', color: '#e67e22' },
  { id: 'vintage', label: 'Anciennes', color: '#b08d57' },
  { id: 'race', label: 'Course', color: '#5dade2' },
  { id: 'road', label: 'Route', color: '#7f8c8d' },
];
const GROUP_BY_ID = Object.fromEntries(GROUPS.map(g => [g.id, g]));

const ASSIST_KEYS = ['DAMAGE', 'VISUALDAMAGE', 'TYRE_WEAR', 'FUEL_RATE', 'TYRE_BLANKETS', 'SLIPSTREAM', 'ABS', 'TRACTION_CONTROL', 'STABILITY_CONTROL', 'AUTO_CLUTCH', 'AUTO_SHIFTER', 'AUTO_BLIP', 'AUTO_BRAKE', 'IDEAL_LINE'];
const DEFAULT_ASSISTS = { DAMAGE: 100, VISUALDAMAGE: 1, TYRE_WEAR: 1, FUEL_RATE: 1, TYRE_BLANKETS: 1, SLIPSTREAM: 1, ABS: 1, TRACTION_CONTROL: 1, STABILITY_CONTROL: 0, AUTO_CLUTCH: 1, AUTO_SHIFTER: 0, AUTO_BLIP: 1, AUTO_BRAKE: 0, IDEAL_LINE: 0 };

const FREE_MINUTES = 600; // course libre « sans limite » : AC exige une duree

const isGenerated = id => /^zz_f1e_/i.test(id);
const preview = (car, skin) => '/img/car/' + encodeURIComponent(car) + '/' + encodeURIComponent(skin) + '/preview.jpg';
const num = (v, d, lo, hi) => { const n = Number(v); return isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };

// Groupe d'une voiture. idx : { carId: groupe } connu par les saisons F1 et les championnats du launcher
function groupOf(car, idx) {
  if (idx && idx[car.id]) return idx[car.id];
  const cls = ENDU.classOf(car);
  if (cls) return cls;
  const t = ENDU.carText ? ENDU.carText(car) : U.stripAccents([car.id, car.name, car.brand, car.cls, (car.tags || []).join(' ')].join(' ')).toLowerCase();
  // cas que les etiquettes des mods ne disent pas : LMDh, F1 vendues seules (F138, SF70H, A525, Formula Hybrid), McLaren MP4/4
  if (/\blmdh\b|\blmh\b/.test(t)) return 'HYPERCAR';
  if (/mclaren f1 gtr/.test(t)) return 'vintage'; // une GT1, malgre son nom
  if (/\bmp4[/-]4\b/.test(t)) return 'classic';
  if (/\bf138\b|\bsf\d\d-?[th]\b|\balpine a5\d\d\b|formula hybrid|\bexos 125\b/.test(t)) return 'f1';
  if (/\bf1\b|formula ?one|formula 1|grand prix 20\d\d/.test(t) && /singleseater|open ?wheel|formula|\bf1\b/.test(t)) return (car.year && car.year < 1990) ? 'classic' : 'f1';
  if (/singleseater|single seater|open ?wheel|formula|formule|monoplace|\bkart\b|indy/.test(t)) return car.year && car.year < 1985 ? 'vintage' : 'mono';
  if (String(car.cls || '').toLowerCase() === 'street' || /\bstreet\b|\broad\b/.test(String(car.cls || '').toLowerCase())) return car.year && car.year < 1975 ? 'vintage' : 'road';
  if (/vintage|#vintage/.test(t) || (car.year && car.year < 1975)) return 'vintage';
  if (/\bgt[1-4]?\b|\bgte\b|gt4|gt2|#supercars|#sportscars|supercar|\bdtm\b|touring|\btcr\b|\bwtcc\b|\bbtcc\b|cup\b|trofeo|supertouring/.test(t)) return 'gt';
  return 'race';
}
// tour d'activation du DRS selon la voiture (999 = pas de DRS) : sinon, celui de la derniere partie lancee restait en place
function drsLapOf(group, car) {
  if (group === 'f1') return RU.drsLap((car && car.year) || new Date().getFullYear()) || 999;
  if (group === 'mono') return 3;
  const g = GROUP_BY_ID[group];
  const sd = g && g.level ? SER.get(g.level) : null;
  if (!sd || !sd.drs) return 999;
  return sd.drs === 'year' ? RU.drsLap((car && car.year) || 0) || 999 : 3;
}
// categorie du launcher (ingenieur, temps perdu) d'un groupe de voitures
function catId(grp) { return ['HYPERCAR', 'LMP2', 'LMP3'].includes(grp) ? 'endurance' : grp === 'GT3' ? 'gt' : grp; }
function groupIndex(S) {
  const idx = {};
  for (const p of (S && S.packs) || []) if (!p.custom) for (const c of p.cars || []) idx[c] = 'f1';
  for (const g of GROUPS) if (g.level) { try { for (const [id] of SER.get(g.level).cars || []) if (!idx[id]) idx[id] = g.id; } catch (e) { /* */ } }
  try { for (const [id] of SER.get('F1X').cars || []) if (!idx[id]) idx[id] = 'f1'; } catch (e) { /* */ }
  return idx;
}

module.exports = function coursePerso(o) {
  // o = { S, store, data, cfg: () => CFG, settings: () => reglages, profile: () => profil, weatherName: () => fn, casque: (voiture, livree) => livree avec ton casque }
  const S = o.S;
  const file = () => path.join(o.data, 'course_perso.json');
  const load = () => Object.assign({ last: null, presets: [], pending: null, history: [] }, U.readJson(file(), {}));
  const persist = d => { U.writeJson(file(), d); return d; };
  let _cat = null; // catalogue memorise tant que le contenu ne change pas

  // ---------------------------------------------------------------- catalogue (voitures, circuits)
  function catalog() {
    const content = S.content;
    if (!content) throw new Error('Contenu pas encore chargé');
    if (_cat && _cat.at === content.scannedAt && _cat.packs === (S.packs || []).length) return _cat.v;
    const idx = groupIndex(S);
    const counts = {};
    const cars = [];
    // rangement du showroom : categorie, serie, marque, saisons et ecurie (require ici : showroom.js charge ce fichier)
    const show = require('../categories/showroom').garage(S), sorted = new Map(show.cars.map(c => [c.id, c]));
    for (const car of Object.values(content.cars || {})) {
      const skins = Object.values(car.skins || {}).filter(s => !s.generated && !isGenerated(s.id));
      const s = sorted.get(car.id);
      if (!skins.length || !s) continue; // sans livree, ou un outil (visionneuse de casque)
      const g = groupOf(car, idx);
      counts[g] = (counts[g] || 0) + 1;
      skins.sort((a, b) => (a.priority == null ? 1e9 : a.priority) - (b.priority == null ? 1e9 : b.priority) || a.id.localeCompare(b.id));
      cars.push({ id: car.id, name: car.name, brand: s.brand, year: car.year, group: g, fam: s.fam, series: s.group, years: s.years, team: s.team, rank: s.rank, liveries: skins.length, skin: skins.some(x => x.id === s.skin) ? s.skin : skins[0].id });
    }
    cars.sort((a, b) => GROUPS.findIndex(g => g.id === a.group) - GROUPS.findIndex(g => g.id === b.group) || (b.year || 0) - (a.year || 0) || a.name.localeCompare(b.name));
    const tracks = [], where = TR.sites(content);
    for (const t of Object.values(content.tracks || {})) for (const L of Object.values(t.layouts || {})) {
      tracks.push(Object.assign({ track: t.id, layout: L.layout || '', name: L.name, country: L.country, km: L.length ? Math.round(L.length / 100) / 10 : null, pitboxes: L.pitboxes || 0, ai: !!L.ai, outline: !!L.outline, preview: !!L.preview }, where[t.id + '|' + L.layout]));
    }
    tracks.sort((a, b) => a.name.localeCompare(b.name));
    const v = { groups: GROUPS.filter(g => counts[g.id]).map(g => ({ id: g.id, label: g.label, color: g.color, cars: counts[g.id] })), families: show.families, cars, tracks };
    _cat = { at: content.scannedAt, packs: (S.packs || []).length, v };
    return v;
  }

  function liveries(carId) {
    const car = S.content && S.content.cars[carId];
    if (!car) throw new Error('Voiture introuvable');
    return { car: car.id, name: car.name, brand: car.brand, year: car.year,
      liveries: Object.values(car.skins || {}).filter(s => !s.generated && !isGenerated(s.id))
        .sort((a, b) => (a.priority == null ? 1e9 : a.priority) - (b.priority == null ? 1e9 : b.priority) || a.id.localeCompare(b.id))
        .map(s => ({ skin: s.id, name: s.name, team: s.team, driver: s.driver, number: s.number, preview: preview(car.id, s.id) })) };
  }

  // ---------------------------------------------------------------- reglages par defaut
  function defaults() {
    const st = o.settings() || {};
    return {
      car: null, skin: null, track: null, layout: '',
      grid: { mode: 'same', opponents: 15, list: [], difficulty: st.difficulty != null ? Math.min(110, st.difficulty) : 92, spread: 4, aggression: st.aggression != null ? st.aggression : 30 },
      sessions: { practice: 0, quali: 10, raceMode: 'laps', laps: 10, minutes: 20, start: 'quali' },
      conditions: { weather: 'auto', hour: 14, timeMult: 1, trackState: 'auto', ambient: 'auto' },
      rules: { penalties: true, vsc: true, gommesGP: true, jumpStart: st.jumpStart != null ? st.jumpStart : 2 },
      assists: Object.assign({}, DEFAULT_ASSISTS, st.assists || {}),
    };
  }

  // course libre : seul, sans limite de temps, coupes de piste sans penalite
  function defaultsFree() {
    const d = defaults();
    return Object.assign(d, { free: true, grid: Object.assign(d.grid, { mode: 'solo', opponents: 0 }), sessions: { practice: 0, quali: 0, raceMode: 'none' }, rules: { penalties: false, vsc: false, jumpStart: 0 } });
  }

  // ---------------------------------------------------------------- plateau
  function buildEntries(cfg) {
    const content = S.content;
    const car = content.cars[cfg.car];
    if (!car) throw new Error('Choisis ta voiture');
    const skins = c => Object.values((content.cars[c] || {}).skins || {}).filter(s => !s.generated && !isGenerated(s.id));
    const pSkin = (car.skins || {})[cfg.skin] ? cfg.skin : (skins(car.id)[0] || {}).id;
    if (!pSkin) throw new Error('Aucune livrée pour cette voiture');
    const prof = o.profile() || {};
    const g = cfg.grid || {};
    const seed = 'perso_' + Date.now();
    const r = U.rng(seed);
    const shuffle = a => { const x = a.slice(); for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; };
    // tickets : une voiture + une livree par adversaire, sans reprendre la livree du joueur tant qu'il en reste d'autres
    const tickets = [];
    const take = (carId, n) => {
      if (n <= 0 || !content.cars[carId]) return;
      let pool = shuffle(skins(carId).filter(s => !(carId === car.id && s.id === pSkin)));
      if (!pool.length) pool = skins(carId);
      for (let k = 0; k < n; k++) tickets.push({ car: carId, skin: pool[k % pool.length] });
    };
    const n = g.mode === 'solo' ? 0 : num(g.opponents, 15, 0, 60);
    if (g.mode === 'mix') {
      for (const it of (g.list || []).slice(0, 40)) take(it.car, num(it.n, 1, 0, 60));
    } else if (g.mode === 'group') {
      const idx = groupIndex(S), grp = groupOf(car, idx);
      const same = shuffle(Object.values(content.cars).filter(c => c.id !== car.id && skins(c.id).length && groupOf(c, idx) === grp).map(c => c.id));
      const ids = [car.id].concat(same);
      // une voiture par modele d'abord (plateau varie), puis on complete
      for (let k = 0; tickets.length < n && k < 400; k++) take(ids[k % ids.length], 1);
      const per = {}; tickets.forEach(t => { per[t.car] = (per[t.car] || 0) + 1; });
      // livrees differentes pour un meme modele
      tickets.length = 0; for (const [c, k] of Object.entries(per)) take(c, k);
    } else take(car.id, n);
    const used = new Set([String(prof.name || '')]);
    // « Alex Albon » et « Alexander Albon » : meme nom, meme initiale
    const cle = x => { const p = String(x).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().split(/\s+/); return p[0][0] + ' ' + p[p.length - 1]; };
    const vus = new Set(prof.name ? [cle(prof.name)] : []);
    const diff = num(g.difficulty, 92, 40, 110), spread = num(g.spread, 4, 0, 15), aggr = num(g.aggression, 30, 0, 100);
    const ai = shuffle(tickets).map((t, i) => {
      const s = t.skin;
      // equipages d'endurance (« A. Pilote, B. Autre ») : le premier nom
      const d0 = String(s.driver || '').split(/[,/&;]| - /)[0].trim();
      let name = ENDU.personLike(d0) ? d0 : null, nat = '';
      if (!name || used.has(name) || vus.has(cle(name))) { const f = ENDU.fictional(seed + i, used); name = f.name; nat = f.nat; }
      used.add(name); vus.add(cle(name));
      const lvl = Math.max(30, Math.min(110, diff - spread / 2 + r() * spread));
      return { model: t.car, skin: s.id, name, nat, natName: '', level: Math.round(lvl * 10) / 10, aggression: aggr, team: s.team || '', number: s.number || '' };
    });
    const me = { model: car.id, skin: pSkin, name: prof.name || 'Pilote', nat: prof.nat || '', natName: '', isPlayer: true };
    return [me].concat(ai);
  }

  // ---------------------------------------------------------------- lancement
  // x : course d'un defi ({ defi }) ou d'un championnat sur mesure ({ champ, manche, entries }), avec son titre ; elle ne remplace pas la derniere course perso
  function launch(body, x) {
    const d = load();
    if (d.pending && d.pending.status !== 'done' && Game.isAcRunning()) throw new Error('Assetto Corsa est encore ouvert : ferme-le avant de relancer.');
    const free = !!(body && body.free);
    const cfg = Object.assign(free ? defaultsFree() : defaults(), body || {});
    if (free) { cfg.grid = Object.assign({}, cfg.grid, { mode: 'solo' }); cfg.sessions = Object.assign({}, cfg.sessions, { quali: 0, raceMode: 'none' }); }
    const content = S.content;
    if (!content) throw new Error('Contenu pas encore chargé');
    const tr = content.tracks[cfg.track];
    const L = tr && tr.layouts[cfg.layout || ''];
    if (!L) throw new Error('Choisis un circuit');
    let entries = x && x.entries ? x.entries : buildEntries(cfg);
    // pas de ligne d'IA sur ce trace : les adversaires ne sauraient pas rouler
    if (!L.ai && entries.length > 1) throw new Error('Ce circuit n\'a pas de trajectoire pour les IA (fast_lane.ai) : choisis « Seul en piste » ou un autre circuit.');
    const boxes = L.pitboxes || 0;
    if (boxes && entries.length > boxes) entries = entries.slice(0, boxes); // AC ne place pas plus de voitures que de stands
    const se = cfg.sessions || {};
    const sessions = [];
    const alone = entries.length === 1;
    // seul en piste : pas de qualifications (l'ecran ne les propose pas)
    const pMin = num(se.practice, 0, 0, 180) || (free ? FREE_MINUTES : 0), phases = alone ? null : QUALIFS.stages({ qualiFormat: se.quali, q1Min: se.q1, q2Min: se.q2, q3Min: se.q3 }), qMin = alone ? 0 : phases ? QUALIFS.total(phases) : num(se.quali, 0, 0, 120);
    if (pMin) sessions.push({ type: 'P', minutes: pMin, name: free ? 'Course libre' : 'Essais libres' });
    if (qMin) sessions.push(Object.assign({ type: 'Q', minutes: qMin, name: 'Qualifications' }, phases ? { stages: phases } : {}));
    const timed = se.raceMode === 'time';
    const laps = timed ? 0 : num(se.laps, 10, 1, 200), minutes = timed ? num(se.minutes, 20, 2, 1440) : 0;
    if (!((alone || (x && x.defi)) && se.raceMode === 'none')) sessions.push(timed ? { type: 'R', minutes, name: 'Course' } : { type: 'R', laps, name: 'Course' });
    if (!sessions.length) sessions.push({ type: 'P', minutes: 30, name: 'Essais libres' });
    // position de depart (sans qualifications) : AC place le joueur, les IA gardent leur ordre
    let startingPosition = null;
    if (sessions.length === 1 && sessions[0].type === 'R') {
      const sp = se.start;
      if (sp === 'last') startingPosition = entries.length;
      else if (sp === 'random') startingPosition = 1 + Math.floor(Math.random() * entries.length);
      else if (+sp > 0) startingPosition = Math.min(entries.length, +sp);
    }
    const CFG = o.cfg(), st = o.settings() || {};
    const c = cfg.conditions || {};
    const stamp = Date.now();
    const penOn = (cfg.rules || {}).penalties !== false;
    const cid = TR.circuitOfTrack(cfg.track);
    const assists = {};
    for (const k of ASSIST_KEYS) if (cfg.assists && cfg.assists[k] != null && isFinite(+cfg.assists[k])) assists[k] = +cfg.assists[k];
    // l'appli en jeu reste en veille (pas d'objectifs : course hors carriere), sauf la direction de course (drapeaux jaunes, VSC) et la radio de l'ingenieur
    try { Apps.clearLauncherState(CFG.acRoot); } catch (e) { /* */ }
    try {
      const grp = groupOf(content.cars[cfg.car], groupIndex(S));
      const vsc = (cfg.rules || {}).vsc !== false;
      // F1 contre F1 sur un circuit de Grand Prix : pneus choisis cette annee-la (annee de ta voiture)
      const idxG = groupIndex(S), anneeF1 = (content.cars[cfg.car] || {}).year;
      const pneus = !free && (cfg.rules || {}).gommesGP !== false && cid && anneeF1 && entries.every(e => groupOf(content.cars[e.model], idxG) === 'f1') ? GOMMES.gommes(anneeF1, cid) : null;
      Apps.applyF1Rules(CFG.acRoot, { drsLap: drsLapOf(grp, content.cars[cfg.car]), sc: false, vsc });
      Apps.writeAiConfig(CFG.acRoot, { ...Musiques.jeu(o.data, st), cutscene: st.cutscene !== false, podium: st.podium !== false, final: st.finLauncher !== false, retours: st.retours, degats: st.degats, garage: st.garage, dcOnly: true, assist: st.aiAssist != null ? st.aiAssist : 1, gommes: pneus && pneus.annee ? pneus.liste : null, quali: phases, vsc, laps, mode: 'perso', penalties: penOn, tyreRule: false, trackKey: 'perso_' + stamp,
        radio: ({ all: 2, important: 1, off: 0 })[st.engineerRadio || 'important'], voice: st.engineerVoice !== false, enginePort: o.port, voiceVol: st.engineerVolume != null ? st.engineerVolume : 80, drsLap: drsLapOf(grp, content.cars[cfg.car]),
        cat: catId(grp), track: cfg.track, car: cfg.car, setup: false });
    } catch (e) { console.error('Direction de course', e.message); }
    try { Apps.ensureTrackPhysics(CFG.acRoot, cfg.track, cfg.layout || ''); } catch (e) { /* facultatif */ }
    try { if (Object.keys(assists).length) Apps.writeAssists(CFG.docsAc, assists); } catch (e) { console.error('Aides', e.message); }
    const base = U.readIni(path.join(CFG.docsAc, 'cfg', 'race.ini')) || {};
    const year = new Date().getFullYear();
    const built = RI.build({
      track: cfg.track, layout: cfg.layout || '', circuitId: cid, date: year + '-06-15', hour: num(c.hour, 14, 0, 23.99), timeMult: num(c.timeMult, 1, 0, 60),
      weather: c.weather || 'auto', weatherSeed: 'perso' + Date.now(), sessions,
      entries: entries.map(e => ({ model: e.model, skin: e.isPlayer && o.casque ? o.casque(e.model, e.skin) : e.skin, name: e.name, nat: e.nat, natName: e.natName, level: e.level, aggression: e.aggression })),
      startingPosition, penalties: false, // comptees par l'appli en jeu (temps ajoute), jamais par le bandeau rouge du jeu
      jumpStart: num((cfg.rules || {}).jumpStart, 2, 0, 2),
      trackState: c.trackState && c.trackState !== 'auto' ? c.trackState : null, ambient: c.ambient !== 'auto' && c.ambient != null && c.ambient !== '' ? num(c.ambient, 22, -10, 50) : null,
      geo: L.geo, base,
    }, { weatherName: o.weatherName(), weatherController: CFG.weatherController });
    // temperature choisie a la main : gardee telle quelle (sans la correction pluie / nuit du calcul automatique)
    const amb = c.ambient !== 'auto' && c.ambient != null && c.ambient !== '' ? num(c.ambient, 22, -10, 50) : null;
    if (amb != null) {
      built.ini.TEMPERATURE = { AMBIENT: Math.round(amb), ROAD: RI.roadTemperature(built.startHour, amb, (RI.WEATHERS[built.weather] || {}).coef) };
      built.text = U.writeIni(built.ini); built.ambient = Math.round(amb); built.road = built.ini.TEMPERATURE.ROAD;
    }
    const iniFile = path.join(o.data, 'courses', 'perso_' + Date.now() + '.ini');
    Volant.debut({ car: cfg.car });
    Replays.debut({ voitures: entries.length, sessions, longueur: L.length });
    Affichage.debut({ car: cfg.car, voitures: entries.length });
    Ia.debut();
    Carrosserie.debut(st.carrosserie !== false);
    Graphismes.debut({ voitures: entries.length, pluie: RI.isWet(built.weather) });
    const info = Game.launch({ iniText: built.text, iniFile, acRoot: CFG.acRoot, docsAc: CFG.docsAc, method: st.launchMethod || 'cm', cmExe: CFG.cmExe });
    if (!info.simulated) { try { require('../winhelp').handoff(); } catch (e) { /* */ } }
    try { if (Object.keys(assists).length) Apps.enforceAssists(CFG.docsAc, assists); } catch (e) { /* */ }
    const carName = id => (content.cars[id] || {}).name || id;
    if (free) d.lastFree = cfg; else if (!x) d.last = cfg;
    d.pending = Object.assign({ status: 'launched', free, launchedAt: info.started, simulated: !!info.simulated, iniFile, title: (free ? 'Course libre — ' : 'Course perso — ') + L.name, trackName: L.name, track: cfg.track, layout: cfg.layout || '',
      carName: carName(cfg.car), sessions, laps, minutes, penalties: penOn, weatherLabel: built.weatherLabel, wet: RI.isWet(built.weather), ambient: built.ambient, road: built.road, startHour: built.startHour, sawRunning: false,
      entries: entries.map(e => ({ name: e.name, car: carName(e.model), model: e.model, skin: e.skin, isPlayer: !!e.isPlayer })) }, x ? { defi: x.defi, champ: x.champ, manche: x.manche, title: x.title } : null);
    persist(d);
    return d.pending;
  }

  function status() {
    const d = load();
    const ev = d.pending;
    if (!ev) return { status: 'none' };
    const running = Game.isRaceRunning();
    if (running && !ev.sawRunning) { ev.sawRunning = true; persist(d); }
    const CFG = o.cfg();
    const out = Game.readResults(CFG.docsAc, ev.launchedAt, CFG.acRoot);
    let st = running ? 'running' : out ? 'finished' : ev.sawRunning ? 'closed' : (Steam.failed() || Date.now() - ev.launchedAt > 240000 ? 'notStarted' : 'waiting');
    const r = { status: st, event: ev, note: Steam.message() };
    if (out && !running) {
      const parsed = Game.parseResults(out, ev.entries.length, Game.penaltyOpts(ev.penalties, ev.entries));
      const row = (x, i) => { const e = ev.entries[i] || {}; return { pos: x.pos, name: e.name, car: e.car, isPlayer: !!e.isPlayer, laps: x.laps, gap: x.gap, best: Game.fmtTime(x.best), dnf: !!x.dnf, penalty: Game.penaltyOf(parsed, x.car) }; };
      if (parsed.race && parsed.race.rows && parsed.race.rows.some(x => x.laps > 0)) r.results = { kind: 'race', rows: parsed.race.rows.map(x => row(x, x.car)) };
      else if (parsed.quali && parsed.quali.anyTime) r.results = { kind: 'quali', rows: parsed.quali.order.map((i, k) => ({ pos: k + 1, name: (ev.entries[i] || {}).name, car: (ev.entries[i] || {}).car, isPlayer: !!(ev.entries[i] || {}).isPlayer, best: Game.fmtTime(parsed.quali.best[i]) })) };
      else if (parsed.practice) {
        const b = parsed.practice.best; const ord = b.map((t, i) => i).filter(i => b[i] != null).sort((a, c) => b[a] - b[c]);
        if (ord.length) r.results = { kind: 'practice', rows: ord.map((i, k) => ({ pos: k + 1, name: (ev.entries[i] || {}).name, car: (ev.entries[i] || {}).car, isPlayer: !!(ev.entries[i] || {}).isPlayer, best: Game.fmtTime(b[i]) })) };
      }
      if (!r.results) r.status = 'closed';
    }
    return r;
  }

  // fin de course : on garde un resume (position, meilleur tour) dans l'historique
  function finish(keep) {
    const st = status();
    const d = load();
    Steam.cancel();
    if (keep && st.results && d.pending) {
      const me = st.results.rows.find(x => x.isPlayer) || {};
      if (!d.log) d.log = (d.history || []).slice().reverse(); // l'historique affiche s'arrete a 20, les statistiques gardent tout
      const one = { at: Date.now(), title: d.pending.trackName, key: TR.circuitOfTrack(d.pending.track) || d.pending.track + (d.pending.layout ? '/' + d.pending.layout : ''), car: d.pending.carName, kind: st.results.kind, pos: me.pos, of: st.results.rows.length, best: me.best, dnf: !!me.dnf, wet: !!d.pending.wet, winner: (st.results.rows[0] || {}).name };
      d.log = d.log.concat([one]).slice(-2000);
      d.history = [one].concat(d.history || []).slice(0, 20);
    }
    const bilan = keep && st.results && d.pending && o.fin ? o.fin(d.pending, st.results) : null;
    d.pending = null;
    persist(d);
    return Object.assign(view(), { bilan });
  }

  // courses perso terminees, pour les statistiques (les essais et qualifications seules ne comptent pas)
  function races() {
    const d = load();
    return (d.log || (d.history || []).slice().reverse()).filter(x => x.kind === 'race' && x.pos)
      .map(x => ({ pos: x.pos, of: x.of || 0, wet: !!x.wet, dnf: !!x.dnf, pole: false, start: null, name: x.title || '', key: x.key || x.title, season: '', best: x.best || '', car: x.car || '' }));
  }

  function view() {
    const d = load();
    return { last: d.last, defaults: defaults(), lastFree: d.lastFree || null, defaultsFree: defaultsFree(), presets: d.presets || [], history: d.history || [], pending: d.pending ? { title: d.pending.title, status: d.pending.status, defi: d.pending.defi, champ: d.pending.champ } : null };
  }

  function savePreset(b) {
    const d = load();
    const name = String(b.name || '').trim().slice(0, 50);
    if (!name) throw new Error('Donne un nom à cette course');
    if (!b.cfg || !b.cfg.car || !b.cfg.track) throw new Error('Choisis d\'abord une voiture et un circuit');
    const id = U.slug(name) || ('course_' + Date.now());
    d.presets = (d.presets || []).filter(p => p.id !== id);
    d.presets.unshift({ id, name, at: Date.now(), cfg: b.cfg });
    d.presets = d.presets.slice(0, 30);
    persist(d);
    return view();
  }
  function deletePreset(id) { const d = load(); d.presets = (d.presets || []).filter(p => p.id !== id); persist(d); return view(); }
  function cancel() { Steam.cancel(); Volant.annuler(); Graphismes.annuler(); Carrosserie.annuler(); Ia.annuler(); Affichage.annuler(); Replays.annuler(); const d = load(); d.pending = null; persist(d); return view(); }

  return { catalog, liveries, view, races, launch, status, finish, cancel, savePreset, deletePreset, buildEntries, GROUPS };
};
module.exports.groupOf = groupOf;
module.exports.GROUPS = GROUPS;
module.exports.catId = catId;
module.exports.groupIndex = groupIndex;
module.exports.GROUPS = GROUPS;
