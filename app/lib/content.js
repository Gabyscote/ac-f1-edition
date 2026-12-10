'use strict';
// Lecture du contenu Assetto Corsa (voitures, skins, circuits, meteo, casques CSP)
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const U = require('./util');

const HELMET_RE = /(helmet|visor)/i;
const HELMET_EXCLUDE_RE = /(crew|glass|_nm\b|_nm\.|_nm_|normal|_map\b|_map\.|_map_|helmet_\d{4}v\d)/i;

function isHelmetFile(name) {
  return /\.dds$/i.test(name) && HELMET_RE.test(name) && !HELMET_EXCLUDE_RE.test(name);
}

function scanSkin(skinDir, id) {
  const files = U.listFiles(skinDir);
  const ui = files.includes('ui_skin.json') ? (U.readJsonLoose(path.join(skinDir, 'ui_skin.json')) || {}) : {};
  const helmets = files.filter(isHelmetFile);
  let skinIni = null;
  if (files.includes('skin.ini')) {
    const ini = U.readIni(path.join(skinDir, 'skin.ini')) || {};
    skinIni = {};
    for (const [sec, kv] of Object.entries(ini)) if (kv.HELMET && sec.toUpperCase() !== 'CREW') skinIni[sec] = kv;
    if (!Object.keys(skinIni).length) skinIni = null;
  }
  return {
    id,
    driver: (ui.drivername || '').trim(),
    team: (ui.team || '').trim(),
    number: ui.number != null ? String(ui.number).trim() : '',
    country: (ui.country || '').trim(),
    name: (ui.skinname || '').trim(),
    priority: ui.priority != null ? +ui.priority : null,
    preview: files.includes('preview.jpg'),
    livery: files.includes('livery.png'),
    helmets,
    skinIni,
    generated: /^zz_f1e_/i.test(id),
  };
}

function scanCar(carsDir, id) {
  const dir = path.join(carsDir, id);
  const ui = U.readJsonLoose(path.join(dir, 'ui', 'ui_car.json'));
  if (!ui) return null;
  const skinsDir = path.join(dir, 'skins');
  const skins = {};
  for (const s of U.listDirs(skinsDir)) skins[s] = scanSkin(path.join(skinsDir, s), s);
  const year = parseInt(ui.year, 10);
  return {
    id,
    name: String(ui.name || id).trim(),
    brand: String(ui.brand || '').trim(),
    year: isFinite(year) ? year : null,
    cls: String(ui.class || '').trim(),
    tags: Array.isArray(ui.tags) ? ui.tags.map(String) : [],
    country: ui.country || '',
    acd: U.exists(path.join(dir, 'data.acd')),
    mtime: U.mtime(skinsDir),
    skins,
  };
}

function scanTrack(tracksDir, id) {
  const dir = path.join(tracksDir, id);
  const uiDir = path.join(dir, 'ui');
  const layouts = {};
  const read = (lay, uiFile, aiFile) => {
    const ui = U.readJsonLoose(uiFile);
    if (!ui) return;
    let geo = null;
    if (Array.isArray(ui.geotags) && ui.geotags.length >= 2) geo = parseGeo(ui.geotags);
    layouts[lay] = {
      layout: lay,
      name: String(ui.name || id).trim(),
      country: ui.country || '',
      city: ui.city || '',
      length: U.parseLengthMeters(ui.length),
      pitboxes: parseInt(ui.pitboxes, 10) || 0,
      ai: U.exists(aiFile),
      drs: U.exists(path.join(path.dirname(path.dirname(aiFile)), 'data', 'drs_zones.ini')), // sans zones DRS, AC ne permet jamais le DRS
      geo,
      preview: U.exists(path.join(path.dirname(uiFile), 'preview.png')),
      outline: U.exists(path.join(path.dirname(uiFile), 'outline.png')),
    };
  };
  if (U.exists(path.join(uiDir, 'ui_track.json'))) read('', path.join(uiDir, 'ui_track.json'), path.join(dir, 'ai', 'fast_lane.ai'));
  for (const sub of U.listDirs(uiDir)) {
    const f = path.join(uiDir, sub, 'ui_track.json');
    if (U.exists(f)) read(sub, f, path.join(dir, sub, 'ai', 'fast_lane.ai'));
  }
  if (!Object.keys(layouts).length) return null;
  return { id, layouts, mtime: U.mtime(dir), v: 2 };
}

function parseGeo(tags) {
  const conv = s => {
    if (typeof s === 'number') return s;
    const m = String(s).replace(',', '.').match(/(-?[0-9.]+)\s*°?\s*([NSEWnsew])?/);
    if (!m) return null;
    let v = parseFloat(m[1]);
    if (m[2] && /[SWsw]/.test(m[2])) v = -Math.abs(v);
    return v;
  };
  const lat = conv(tags[0]), lon = conv(tags[1]);
  return lat != null && lon != null && isFinite(lat) && isFinite(lon) ? { lat, lon } : null;
}

// Casques CSP (content/texture/driver_helmet/<famille>/<design>)
function scanHelmetLibrary(acRoot) {
  const base = path.join(acRoot, 'content', 'texture', 'driver_helmet');
  const lib = {};
  for (const fam of U.listDirs(base)) {
    const designs = U.listDirs(path.join(base, fam));
    if (designs.length) lib[fam] = designs;
  }
  return lib;
}

function scanWeather(acRoot) {
  return U.listDirs(path.join(acRoot, 'content', 'weather'));
}

// Scan complet avec cache (par date de modification des dossiers skins / piste)
function scanAll(acRoot, cacheFile, opts) {
  opts = opts || {};
  const cache = opts.force ? {} : U.readJson(cacheFile, {});
  if (process.env.F1E_CACHE_ONLY && cache.cars) return cache; // banc d'essai : contenu lu tel quel dans le cache
  const carsDir = path.join(acRoot, 'content', 'cars');
  const tracksDir = path.join(acRoot, 'content', 'tracks');
  const out = { cars: {}, tracks: {}, helmets: {}, weather: [], scannedAt: Date.now(), acRoot };
  let reused = 0, fresh = 0;
  for (const id of U.listDirs(carsDir)) {
    const c = cache.cars && cache.cars[id];
    const mt = U.mtime(path.join(carsDir, id, 'skins'));
    if (c && c.mtime === mt && mt) { out.cars[id] = c; reused++; continue; }
    const car = scanCar(carsDir, id);
    if (car) { out.cars[id] = car; fresh++; }
  }
  for (const id of U.listDirs(tracksDir)) {
    const t = cache.tracks && cache.tracks[id];
    const mt = U.mtime(path.join(tracksDir, id));
    if (t && t.mtime === mt && mt && t.v === 2) { out.tracks[id] = t; continue; }
    const tr = scanTrack(tracksDir, id);
    if (tr) out.tracks[id] = tr;
  }
  out.helmets = scanHelmetLibrary(acRoot);
  out.weather = scanWeather(acRoot);
  out.stats = { reused, fresh };
  try { U.writeJson(cacheFile, out); } catch (e) { /* cache facultatif */ }
  return out;
}

// Demarrage rapide : le cache est utilise tel quel (aucun acces au dossier du jeu), la verification se fait ensuite en arriere-plan
function loadCache(acRoot, cacheFile) {
  const c = U.readJson(cacheFile, null);
  if (!c || !c.cars || !c.tracks || !Object.keys(c.cars).length) return null;
  if (c.acRoot && c.acRoot !== acRoot) return null;
  return c;
}

// Verification non bloquante : compare le cache au disque par paquets (lectures en parallele, le moteur reste disponible)
async function refreshAsync(acRoot, content, cacheFile) {
  const fsp = fs.promises;
  const carsDir = path.join(acRoot, 'content', 'cars');
  const tracksDir = path.join(acRoot, 'content', 'tracks');
  const yieldNow = () => new Promise(r => setImmediate(r));
  const lsDirs = async d => { try { return (await fsp.readdir(d, { withFileTypes: true })).filter(x => x.isDirectory()).map(x => x.name); } catch (e) { return []; } };
  const mt = async p => { try { return (await fsp.stat(p)).mtimeMs; } catch (e) { return 0; } };
  const pool = async (ids, fn) => { let i = 0; await Promise.all(Array.from({ length: 16 }, async () => { while (i < ids.length) await fn(ids[i++]); })); };
  const out = { cars: {}, tracks: {}, helmets: content.helmets || {}, weather: content.weather || [], scannedAt: Date.now(), acRoot };
  let changed = false;
  const stamp = content.acRoot !== acRoot; // ancien cache sans chemin du jeu : on le complete sans rien recalculer
  const carIds = await lsDirs(carsDir);
  // disque pas encore pret (lecteur Steam qui se reveille...) : on ne touche a rien, le cache reste valable
  if (!carIds.length) return { changed: false, out: content };
  const keep = {}, staleCars = [];
  await pool(carIds, async id => {
    const c = content.cars[id]; const m = await mt(path.join(carsDir, id, 'skins'));
    if (c && c.mtime === m && m) keep[id] = c; else staleCars.push(id);
  });
  for (const id of staleCars) { const car = scanCar(carsDir, id); if (car) keep[id] = car; changed = true; await yieldNow(); }
  for (const id of carIds) if (keep[id]) out.cars[id] = keep[id];
  if (Object.keys(out.cars).length !== Object.keys(content.cars).length) changed = true;
  const trackIds = await lsDirs(tracksDir);
  const keepT = {}, staleT = [];
  await pool(trackIds, async id => {
    const t = content.tracks[id]; const m = await mt(path.join(tracksDir, id));
    if (t && t.mtime === m && m && t.v === 2) keepT[id] = t; else staleT.push(id);
  });
  for (const id of staleT) { const tr = scanTrack(tracksDir, id); if (tr) keepT[id] = tr; changed = true; await yieldNow(); }
  for (const id of trackIds) if (keepT[id]) out.tracks[id] = keepT[id];
  if (Object.keys(out.tracks).length !== Object.keys(content.tracks).length) changed = true;
  if (Object.keys(out.cars).length < Object.keys(content.cars).length * 0.5) return { changed: false, out: content };
  await yieldNow();
  const hel = scanHelmetLibrary(acRoot), wea = scanWeather(acRoot);
  if (JSON.stringify(hel) !== JSON.stringify(content.helmets || {}) || JSON.stringify(wea) !== JSON.stringify(content.weather || [])) changed = true;
  out.helmets = hel; out.weather = wea;
  out.stats = { reused: Object.keys(out.cars).length - staleCars.length, fresh: staleCars.length };
  if (changed || stamp) { try { U.writeJson(cacheFile, out); } catch (e) { /* cache facultatif */ } }
  return { changed, out };
}

function rescanCar(acRoot, content, id) {
  const car = scanCar(path.join(acRoot, 'content', 'cars'), id);
  if (car) content.cars[id] = car;
  return car;
}

function md5File(file) {
  try { return crypto.createHash('md5').update(fs.readFileSync(file)).digest('hex'); } catch (e) { return null; }
}

module.exports = { scanAll, loadCache, refreshAsync, scanCar, scanSkin, scanTrack, rescanCar, isHelmetFile, md5File, parseGeo };
