'use strict';
// Generation du race.ini (format Content Manager, compatible CSP / Pure)
const U = require('./util');
const CI = require('./donnees/circuits');

const WEATHERS = {
  clear: { name: 'sol_01_clear', type: 15, label: 'Ensoleillé', coef: 1.0, wet: 0 },
  few: { name: 'sol_02_few_clouds', type: 16, label: 'Quelques nuages', coef: 0.9, wet: 0 },
  scattered: { name: 'sol_03_scattered_clouds', type: 17, label: 'Nuages épars', coef: 0.8, wet: 0 },
  broken: { name: 'sol_05_broken_clouds', type: 18, label: 'Nuageux', coef: 0.6, wet: 0 },
  overcast: { name: 'sol_06_overcast', type: 19, label: 'Couvert', coef: 0.4, wet: 0 },
  drizzle: { name: 'sol_32_drizzle', type: 4, label: 'Bruine', coef: 0.25, wet: 1 },
  lightrain: { name: 'sol_34_light_rain', type: 6, label: 'Pluie légère', coef: 0.2, wet: 1 },
  rain: { name: 'sol_35_rain', type: 7, label: 'Pluie', coef: 0.15, wet: 2 },
  heavyrain: { name: 'sol_36_heavy_rain', type: 8, label: 'Forte pluie', coef: 0.1, wet: 3 },
  storm: { name: 'sol_42_thunderstorm', type: 1, label: 'Orage', coef: 0.1, wet: 3 },
};

// Temperature ambiante typique le jour de course
const AMBIENT = {
  bahrain: 27, sakhir: 22, jeddah: 28, melbourne: 22, sepang: 32, shanghai: 20, suzuka: 22, fuji: 17, miami: 30, imola: 21, monaco: 23,
  barcelona: 26, madrid: 28, montreal: 24, austria: 25, silverstone: 21, hungaroring: 30, spa: 20, zandvoort: 20, monza: 27, baku: 24,
  singapore: 30, cota: 27, indianapolis: 28, mexico: 21, interlagos: 24, lasvegas: 13, losail: 26, abudhabi: 27, istanbul: 26,
  hockenheim: 25, nurburgring: 17, sochi: 22, portimao: 19, mugello: 25, magnycours: 24, paulricard: 27, valencia: 29, korea: 21, india: 27,
};

function sunAngle(hour) {
  return 16 * (hour * 3600 - 46800) / 3600;
}

// Formule de Content Manager (GetRoadTemperature)
function roadTemperature(hour, ambient, coef) {
  const h = U.clamp(hour, 8, 18);
  const time = (h - 7) * 0.04167;
  const c = coef || 1;
  let road = ambient * (1 + 5.33332 * c * (1 - time) * (Math.exp(-6 * time) * Math.sin(6 * time) + 0.25) * Math.sin(0.9 * time));
  if (hour >= 19 || hour < 7) road = ambient + 2;
  return Math.round(road);
}

// Heure d'ete (approximation regle UE / US / AU)
function isDst(region, dateStr) {
  if (!region) return false;
  const d = new Date(dateStr + 'T12:00:00Z');
  const y = d.getUTCFullYear();
  const lastSunday = (m) => { const x = new Date(Date.UTC(y, m + 1, 0)); x.setUTCDate(x.getUTCDate() - x.getUTCDay()); return x; };
  const nthSunday = (m, n) => { const x = new Date(Date.UTC(y, m, 1)); x.setUTCDate(1 + ((7 - x.getUTCDay()) % 7) + (n - 1) * 7); return x; };
  if (region === 'eu') return d >= lastSunday(2) && d < lastSunday(9);
  if (region === 'us') return d >= nthSunday(2, 2) && d < nthSunday(10, 1);
  if (region === 'au') return d < nthSunday(3, 1) || d >= nthSunday(9, 1);
  return false;
}

function pickWeather(choice, circuitId, seed) {
  if (choice && choice !== 'auto' && WEATHERS[choice]) return choice;
  const c = CI.circuit(circuitId) || {};
  const r = U.rng('meteo_' + seed)();
  const rain = c.rain != null ? c.rain : 0.1;
  if (r < rain * 0.35) return 'rain';
  if (r < rain * 0.7) return 'lightrain';
  if (r < rain) return 'drizzle';
  const dry = ['clear', 'few', 'scattered', 'broken', 'overcast'];
  const w = (r - rain) / Math.max(0.0001, 1 - rain);
  const idx = Math.min(dry.length - 1, Math.floor(Math.pow(w, 1.3) * dry.length));
  return dry[idx];
}

// Meteo qui change pendant la course (joue par le controleur meteo « f1e_meteo » d'AC F1 Edition)
// mode : 'auto' (chance realiste selon le circuit), 'often' (souvent), 'off'
// Retourne null (meteo fixe) ou { base, laps, phases: [{ at (fraction de course), type, wet (0 sec, 1 interm., 2 pluie) }], label }
function changeChance(circuitId, mode) {
  if (mode === 'off') return 0;
  const c = CI.circuit(circuitId) || {};
  const rain = c.rain != null ? c.rain : 0.1;
  return mode === 'often' ? Math.min(0.85, 0.3 + rain * 2.5) : Math.min(0.35, rain * 0.9);
}
function weatherPlan(ev, mode) {
  mode = mode || 'auto';
  const race = (ev.sessions || []).find(s => s.type === 'R');
  if (!race || !(race.laps >= 5) || mode === 'off') return null;
  // meteo choisie a la main : on la respecte (sauf en mode « souvent »)
  if (ev.weather && ev.weather !== 'auto' && mode !== 'often') return null;
  const startKey = pickWeather(ev.weather, ev.circuitId, ev.weatherSeed || ev.date);
  const W = WEATHERS[startKey];
  const r = U.rng('meteo_change_' + (ev.weatherSeed || ev.date));
  if (r() >= changeChance(ev.circuitId, mode)) return null;
  const rd = (a, b) => Math.round((a + (b - a) * r()) * 1000) / 1000;
  const phases = [{ at: 0, type: W.type, wet: W.wet ? Math.min(2, W.wet) : 0 }];
  let label;
  if (!W.wet || W.wet < 2) {
    // averse : le ciel se couvre, la pluie tombe, puis s'arrete (ou dure jusqu'au bout)
    const st = rd(0.25, 0.65), x = r();
    const rainT = x < 0.55 ? WEATHERS.rain.type : x < 0.88 ? WEATHERS.heavyrain.type : 0; // 0 = orage leger
    const rainWet = rainT === WEATHERS.rain.type ? 1 : 2;
    phases[0].wet = 0;
    phases.push({ at: Math.max(0.05, st - 0.12), type: WEATHERS.overcast.type, wet: 0 });
    phases.push({ at: st, type: rainT, wet: rainWet });
    const stops = r() < 0.6;
    if (stops) phases.push({ at: Math.min(0.97, st + rd(0.15, 0.35)), type: WEATHERS.broken.type, wet: 0 });
    label = stops ? 'averse pendant la course' : 'pluie en fin de course';
  } else {
    // pluie au depart qui s'arrete : la piste seche
    const st = rd(0.15, 0.5);
    phases.push({ at: st, type: WEATHERS.overcast.type, wet: 0 });
    phases.push({ at: Math.min(0.95, st + 0.2), type: WEATHERS.broken.type, wet: 0 });
    label = 'la pluie s\'arrête pendant la course';
  }
  phases.forEach(ph => { ph.at = Math.round(ph.at * 1000) / 1000; });
  return { base: W.type, startKey, laps: race.laps, phases, label };
}

/*
 ev = {
   track, layout, circuitId, date: 'YYYY-MM-DD', timeMult,
   hour (heure choisie par le joueur : celle ou il arrive en piste, a la premiere seance ; avec hourIsRace, ou sans hour : heure de depart de la COURSE),
   weather: 'auto'|cle, weatherSeed, ambient, sessions: [{type:'P'|'Q'|'R', minutes, laps, name}],
   entries: [{model, skin, name, nat, natName, level, aggression, ballast, restrictor}] (entries[0] = joueur),
   startingPosition, penalties, jumpStart, fixedSetup, trackState: 'green'|'fast'|'optimum'|'dusty', base (race.ini existant)
 }
*/
function build(ev, opts) {
  opts = opts || {};
  const c = CI.circuit(ev.circuitId) || {};
  const base = ev.base || {};
  const ini = {};
  const sessions = ev.sessions && ev.sessions.length ? ev.sessions : [{ type: 'R', laps: 5 }];
  const race = sessions.find(s => s.type === 'R');
  const before = sessions.filter(s => s.type !== 'R').reduce((m, s) => m + (s.minutes || 0), 0);
  const raceHour = ev.hour != null ? ev.hour : CI.raceHour(c, +String(ev.date).slice(0, 4));
  const fromRace = race && (ev.hour == null || ev.hourIsRace);
  let startHour = fromRace ? raceHour - before / 60 * (ev.timeMult || 1) : raceHour;
  if (fromRace && startHour < 8 && raceHour >= 8 && raceHour <= 18) startHour = 8;
  const wKey = pickWeather(ev.weather, ev.circuitId, ev.weatherSeed || (ev.date + ev.circuitId));
  const W = WEATHERS[wKey];
  const ambientBase = ev.ambient != null ? ev.ambient : (AMBIENT[c.id] != null ? AMBIENT[c.id] : 22);
  const ambient = Math.round(ambientBase - (W.wet ? 4 + W.wet : 0) - (startHour >= 19 ? 3 : 0));
  const road = roadTemperature(startHour, ambient, W.coef);
  const dst = isDst(c.dst, ev.date || '2025-06-01');
  const tzBase = Math.round((c.tz || 0) * 3600);
  const geo = ev.geo || (c.lat != null ? { lat: c.lat, lon: c.lon } : null);
  const utcMs = Date.parse((ev.date || '2025-06-01') + 'T00:00:00Z') + startHour * 3600e3 - (tzBase + (dst ? 3600 : 0)) * 1000;

  ini.HEADER = { VERSION: 2, __CM_FEATURE_SET: 2 };
  ini.BENCHMARK = { ACTIVE: 0 };
  ini.REPLAY = { ACTIVE: 0 };
  ini.RESTART = { ACTIVE: 0 };
  ini.__PREVIEW_GENERATION = { ACTIVE: 0 };
  ini.REMOTE = Object.assign({ ACTIVE: 0, SERVER_IP: '', SERVER_PORT: '', NAME: '', TEAM: '', GUID: '', REQUESTED_CAR: '', PASSWORD: '' }, base.REMOTE || {}, { ACTIVE: 0 });
  ini.OPTIONS = Object.assign({ USE_MPH: 0 }, base.OPTIONS || {});
  ini.LAP_INVALIDATOR = Object.assign({ ALLOWED_TYRES_OUT: -1 }, base.LAP_INVALIDATOR || {});
  const hot = sessions.some(s => s.type === 'H');
  ini.GHOST_CAR = hot ? { RECORDING: 1, PLAYING: ev.ghost === false ? 0 : 1, SECONDS_ADVANTAGE: 0, LOAD: 1, FILE: '', ENABLED: ev.ghost === false ? 0 : 1 }
    : { RECORDING: 0, PLAYING: 0, SECONDS_ADVANTAGE: 0, LOAD: 0, FILE: '', ENABLED: 0 };
  ini.GROOVE = { VIRTUAL_LAPS: 10, MAX_LAPS: 30, STARTING_LAPS: 0 };

  const TS = { dusty: [86, 1, 30, 50], green: [95, 2, 132, 90], fast: [98, 2, 700, 80], optimum: [100, 0, 1, 100] };
  const ts = TS[ev.trackState] || (sessions.length > 1 ? TS.green : TS.fast);
  ini.DYNAMIC_TRACK = { SESSION_START: ts[0], RANDOMNESS: ts[1], LAP_GAIN: ts[2], SESSION_TRANSFER: ts[3] };

  const sa = sunAngle(startHour);
  ini.LIGHTING = {
    SUN_ANGLE: U.clamp(sa, -80, 80).toFixed(2),
    TIME_MULT: (ev.timeMult || 1).toFixed(1),
    CLOUD_SPEED: '0.200',
  };
  if (sa < -80 || sa > 80) ini.LIGHTING.__CM_UNCLAMPED_SUN_ANGLE = sa.toFixed(2);
  if (geo) { ini.LIGHTING.__TRACK_GEOTAG_LAT = geo.lat; ini.LIGHTING.__TRACK_GEOTAG_LONG = geo.lon; }
  ini.LIGHTING.__TRACK_TIMEZONE_BASE_OFFSET = tzBase;
  ini.LIGHTING.__TRACK_TIMEZONE_OFFSET = tzBase + (dst ? 3600 : 0);
  ini.LIGHTING.__TRACK_TIMEZONE_DTS = dst ? 1 : 0;
  ini.LIGHTING.__CM_DATE = Math.round(utcMs / 1000);
  ini.LIGHTING.__CM_WEATHER_TYPE = W.type;
  ini.LIGHTING.__CM_WEATHER_CONTROLLER = opts.weatherController || 'pureCtrl static';

  ini.TEMPERATURE = { AMBIENT: ambient, ROAD: road };
  ini.WEATHER = { NAME: opts.weatherName ? opts.weatherName(W.name) : W.name };
  const wr = U.rng('vent_' + (ev.weatherSeed || ev.date));
  const wind = Math.round((W.wet ? 10 : 3) + wr() * 12);
  ini.WIND = { SPEED_KMH_MIN: wind, SPEED_KMH_MAX: wind, DIRECTION_DEG: Math.round(wr() * 359) };

  const entries = ev.entries;
  const p = entries[0];
  ini.RACE = {
    TRACK: ev.track, CONFIG_TRACK: ev.layout || '', MODEL: p.model, MODEL_CONFIG: '', SKIN: p.skin,
    CARS: entries.length, AI_LEVEL: 100, FIXED_SETUP: ev.fixedSetup ? 1 : 0, PENALTIES: ev.penalties === false ? 0 : 1,
    DRIFT_MODE: 0, RACE_LAPS: race ? (race.laps || 0) : 0, JUMP_START_PENALTY: ev.jumpStart != null ? ev.jumpStart : 2,
  };

  // essais et qualifications : noms d'origine du jeu, les applis de Nuzzi ne reconnaissent qu'eux
  sessions.forEach((s, i) => {
    if (s.type === 'H') ini['SESSION_' + i] = { NAME: 'Hotlap', DURATION_MINUTES: 0, SPAWN_SET: 'HOTLAP_START', TYPE: 4 };
    else if (s.type === 'P') ini['SESSION_' + i] = { NAME: 'Practice', DURATION_MINUTES: s.minutes || 30, SPAWN_SET: 'PIT', TYPE: 1 };
    else if (s.type === 'Q') ini['SESSION_' + i] = { NAME: 'Qualifying', DURATION_MINUTES: s.minutes || 15, SPAWN_SET: 'PIT', TYPE: 2 };
    else {
      const sec = { NAME: s.name || 'Race', DURATION_MINUTES: s.minutes && !s.laps ? s.minutes : 0, SPAWN_SET: 'START', TYPE: 3, LAPS: s.laps || 0 };
      if (sessions.length === 1 && ev.startingPosition) sec.STARTING_POSITION = ev.startingPosition;
      ini['SESSION_' + i] = sec;
    }
  });

  entries.forEach((e, i) => {
    const sec = {
      MODEL: e.model, SKIN: e.skin, SETUP: '', MODEL_CONFIG: '', DRIVER_NAME: e.name,
      NATION_CODE: e.nat || '', NATIONALITY: e.natName || '', BALLAST: Math.round(e.ballast || 0), RESTRICTOR: Math.round(e.restrictor || 0),
    };
    if (ev.fuel) sec.FUEL = e.isSafetyCar ? 150 : Math.round(sessions.some(x => x.type !== 'R') ? 150 : ev.fuel);
    if (i > 0) { sec.AI_LEVEL = (+e.level || 90).toFixed(1); sec.AI_AGGRESSION = (+e.aggression || 0).toFixed(1); }
    ini['CAR_' + i] = sec;
  });

  return { text: U.writeIni(ini), ini, weather: wKey, weatherLabel: W.label, ambient, road, startHour, raceHour };
}

// a-t-il plu pendant la course ? (meteo de depart, ou averse prevue en route)
function isWet(key, phases) { return !!(WEATHERS[key] || {}).wet || (phases || []).some(p => p.wet > 0); }

module.exports = { isWet, weatherPlan, changeChance, build, WEATHERS, sunAngle, roadTemperature, isDst, pickWeather, AMBIENT };
