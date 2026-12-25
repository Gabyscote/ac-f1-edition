'use strict';
// Photos et videos 360 des voitures : file d'attente, bandes de couleur, rendu par lots.
module.exports = { launchRender, recolorSpecials, bandsOf, oldPhotos, renderBatchView }; // avant les require : les modules s'appellent entre eux
const fs = require('fs');
const path = require('path');
const U = require('../util');
const Modes = require('../modes');
const RI = require('../raceini');
const Game = require('../game');
const Liv = require('../liveries');
const Apps = require('../apps');
const { CFG, DATA, S, store, ctx } = require('./etat');
const { seriesOf, seriesPack, ownLiveries, carLiveries } = require('./vues');
const { weatherNameMapper } = require('./lancement');

// Vue 360° : courte seance d'essais seul sur la piste de drag, l'app F1E Rendu 360 photographie la voiture
// Pendant les rendus, la chaleur de l'echappement (« heat shimmer » de CSP) brouille l'arriere de la voiture : coupee le temps
// de la seance (particles_fx.ini, copie de sauvegarde), puis remise comme avant
function shimmerFile() { return path.join(CFG.docsAc, 'cfg', 'extension', 'particles_fx.ini'); }

function shimmerOff() {
  try {
    const f = shimmerFile(), bak = f + '.bak_f1e_rendu';
    if (!fs.existsSync(f)) return;
    const txt = fs.readFileSync(f, 'utf8');
    if (!/REWORKED_HEAT_SHIMMER\s*=\s*1/.test(txt)) return;
    if (!fs.existsSync(bak)) fs.copyFileSync(f, bak);
    fs.writeFileSync(f, txt.replace(/REWORKED_HEAT_SHIMMER\s*=\s*1/, 'REWORKED_HEAT_SHIMMER=0'));
  } catch (e) { console.error('shimmer', e.message); }
}

function shimmerRestore() {
  try { const f = shimmerFile(), bak = f + '.bak_f1e_rendu'; if (fs.existsSync(bak)) { fs.copyFileSync(bak, f); fs.unlinkSync(bak); } } catch (e) { console.error('shimmer', e.message); }
}

setTimeout(() => { if (!require('../acrender').busy()) shimmerRestore(); }, 3000);

setInterval(() => { try { const AR = require('../acrender'); if (!AR.busy() && !Game.isAcRunning()) AR.makeThumbs(DATA, CFG.acRoot); } catch (e) { /* */ } }, 120000);

setTimeout(() => { try { require('../acrender').makeThumbs(DATA, CFG.acRoot); } catch (e) { /* */ } }, 75000); // apres le demarrage, pour ne pas ralentir l'interface

// couleurs des bandes pour une livree : celles de son ecurie, l'annee de la saison ou elle apparait
// Livrees speciales : couleur dominante de la voiture -> bandes ; les photos deja faites avec d'autres bandes sont supprimees (elles se referont)
function recolorSpecials(done) {
  const T = require('../data/teams');
  const LC = require('../livcolors');
  const AR = require('../acrender');
  const items = [];
  const seen = new Set();
  for (const pk of S.packs) for (const t of pk.teams) for (const d of t.drivers.concat(t.reserves || [])) for (const v of Object.values(d.variants || {})) {
    const key = v.car + '/' + v.skin;
    if (seen.has(key) || v.skin === d.skin) continue;
    seen.add(key);
    items.push({ key, std: v.car + '/' + d.skin, stdFile: path.join(CFG.acRoot, 'content', 'cars', v.car, 'skins', d.skin, 'preview.jpg'), car: v.car, skin: v.skin, team: T.bandColors(t.lineage || t.id, pk.year, t.color), file: path.join(CFG.acRoot, 'content', 'cars', v.car, 'skins', v.skin, 'preview.jpg') });
  }
  // voitures normales : celles dont le tableau BANDS ne couvre pas l'annee (ou hors packs) -> couleur dominante de l'apercu, sinon la couleur de repli peut etre fausse
  const packBy = {};
  for (const pk of S.packs) for (const t of pk.teams) for (const d of t.drivers.concat(t.reserves || [])) for (const v of [{ car: d.car, skin: d.skin }].concat(Object.values(d.variants || {}))) packBy[v.car + '/' + v.skin] = { t, year: pk.year };
  for (const car of Object.values(S.content.cars)) for (const skin of Object.keys(car.skins || {})) {
    const key = car.id + '/' + skin;
    if (seen.has(key)) continue;
    const dir = AR.dirOf(DATA, car.id, skin);
    if (!fs.existsSync(path.join(dir, 'id.json'))) continue;
    const pb = packBy[key];
    let team;
    if (pb) { if (T.bandsCovered(pb.t.lineage || pb.t.id, pb.year)) continue; team = T.bandColors(pb.t.lineage || pb.t.id, pb.year, pb.t.color); }
    else { const sp = S.playerSkins.find(x => x.car === car.id && x.skin === skin); const mj = U.readJson(path.join(dir, 'meta.json'), {}) || {}; team = T.bandColors(sp && sp.lineage, car.year || 0, mj.color); if (sp && sp.lineage && T.bandsCovered(sp.lineage, car.year || 2026)) continue; }
    seen.add(key);
    items.push({ key, car: car.id, skin, team, file: path.join(CFG.acRoot, 'content', 'cars', car.id, 'skins', skin, 'preview.jpg') });
  }
  // couleurs de bandes corrigees dans le tableau (ex. Alpine 2021 sans rose, Aston Martin 2021 avec rose BWT) : leurs photos se refont
  let redone = 0;
  for (const [key, pb] of Object.entries(packBy)) {
    if (!T.bandsRedone(pb.t.lineage || pb.t.id, pb.year)) continue;
    const i = key.indexOf('/'); const dir = AR.dirOf(DATA, key.slice(0, i), key.slice(i + 1));
    try { if (!fs.existsSync(path.join(dir, 'id.json'))) continue; const idj = U.readJson(path.join(dir, 'id.json'), {}) || {}; if (idj.bands) continue;
      for (const f of fs.readdirSync(dir)) if (/^(s\d+_)?\d{2,3}(_m)?(_a)?\.(jpg|png)(\.tmp)?$|^status\.json$|^meta\.json$|^resized\.json$|^id\.json$|^rot\.f1v(\.tmp)?$/.test(f)) fs.unlinkSync(path.join(dir, f));
      AR.touched(key.slice(0, i), key.slice(i + 1)); redone++; } catch (e) { /* tant pis */ }
  }
  if (redone) console.log('Bandes corrigées : ' + redone + ' photos à refaire');
  const todo = items.filter(x => U.exists(x.file));
  const lst = todo.map(x => ({ key: x.key, file: x.file })); const have = new Set(lst.map(x => x.key));
  for (const x of todo) if (x.std && !have.has(x.std) && U.exists(x.stdFile)) { have.add(x.std); lst.push({ key: x.std, file: x.stdFile }); }
  LC.analyze(lst, res => {
    const cache = {}; let changed = 0, purged = 0;
    for (const x of todo) {
      const dom = res[x.key];
      const sd = x.std && res[x.std];
      const b = LC.bandsFor(x.team, dom, (hex, tt, to) => { const c = [1, 3, 5].map(i => parseInt(hex.substr(i, 2), 16)); return '#' + c.map(q => Math.round(q + (to - q) * tt).toString(16).padStart(2, '0')).join(''); }, sd ? sd.white : null);
      cache[x.key] = { hex: dom && dom.hex, share: dom && dom.share, white: dom && dom.white, stdWhite: sd ? sd.white : null, bands: b };
      if (!b) continue;
      changed++;
      const dir = AR.dirOf(DATA, x.car, x.skin);
      try {
        if (!fs.existsSync(dir)) continue;
        const idj = U.readJson(path.join(dir, 'id.json'), {}) || {};
        if (JSON.stringify(idj.bands || null) === JSON.stringify(b)) continue;
        for (const f of fs.readdirSync(dir)) if (/^(s\d+_)?\d{2,3}(_m)?(_a)?\.(jpg|png)(\.tmp)?$|^status\.json$|^meta\.json$|^resized\.json$|^id\.json$|^rot\.f1v(\.tmp)?$/.test(f)) fs.unlinkSync(path.join(dir, f));
        AR.touched(x.car, x.skin); purged++;
      } catch (e) { /* tant pis */ }
    }
    try { fs.writeFileSync(LIVCOL_FILE(), JSON.stringify(cache)); } catch (e) { /* */ }
    console.log('Livrées spéciales : ' + todo.length + ' analysées, ' + changed + ' avec des couleurs propres, ' + purged + ' photos à refaire');
    done && done({ analysed: todo.length, changed, purged });
  });
}

// couleurs des livrees speciales (calculees une fois sur leur apercu, voir lib/livcolors.js)
const LIVCOL_FILE = () => path.join(DATA, 'livery_colors.json');
let _livCol = { mt: -1, v: {} };

function livColCache() { // relu seulement quand le fichier change (appele pour chaque livree d'une page)
  const mt = U.mtime(LIVCOL_FILE());
  if (mt !== _livCol.mt) { try { _livCol = { mt, v: JSON.parse(fs.readFileSync(LIVCOL_FILE(), 'utf8')) }; } catch (e) { _livCol = { mt, v: {} }; } }
  return _livCol.v;
}

// livree d'une marque sur la voiture d'un autre constructeur (Porsche en F1) : les couleurs de la marque, pas celles de la voiture ni d'une ecurie
const BRAND_BANDS = [[/porsche/i, ['#d5001c', '#1a1a1a', '#e8e8e8']]];
function brandBands(car, skin) {
  const c = S.content && S.content.cars[car], s = c && c.skins[skin];
  if (!s) return null;
  const b = BRAND_BANDS.find(([re]) => re.test(s.team + ' ' + skin) && !re.test(c.brand + ' ' + car));
  return b ? b[1] : null;
}

function bandsOf(car, skin, color) {
  const T = require('../data/teams');
  const brand = brandBands(car, skin); if (brand) return brand;
  for (const pk of S.packs) for (const t of pk.teams) for (const d of t.drivers.concat(t.reserves || [])) {
    if (d.car === car && (d.skin === skin || Object.values(d.variants || {}).some(v => v.skin === skin))) {
      const tb = T.bandColors(t.lineage || t.id, pk.year, t.color);
      if (d.skin !== skin) { const c = livColCache()[car + '/' + skin]; if (c && Array.isArray(c.bands)) return c.bands; }
      return tb;
    }
  }
  const sp = S.playerSkins.find(x => x.car === car && x.skin === skin);
  if (sp && sp.lineage) { const y = (S.content.cars[car] || {}).year || 2026; if (T.bandsCovered(sp.lineage, y)) return T.bandColors(sp.lineage, y, color); const c = livColCache()[car + '/' + skin]; if (c && Array.isArray(c.bands)) return c.bands; return T.bandColors(sp.lineage, y, color); }
  { const c = livColCache()[car + '/' + skin]; if (c && Array.isArray(c.bands)) return c.bands; }
  return T.bandColors(null, 0, color);
}

// Lance une seance de rendu pour une voiture et une ou plusieurs de ses livrees
const skinDirOf = (car, skin) => path.join(CFG.acRoot, 'content', 'cars', car, 'skins', skin);
// image ou lire la couleur d'une livree : jamais l'apercu remplace par une photo du launcher (son fond fausserait la couleur)
function colorSource(car, skin) {
  const orig = path.join(DATA, 'preview_orig', car.replace(/[^\w.-]/g, '_'), skin.replace(/[^\w.-]/g, '_') + '.jpg');
  return U.exists(orig) ? orig : path.join(skinDirOf(car, skin), 'preview.jpg');
}

// Tes livrees (et celles d'une marque, comme Porsche) dont la photo ne correspond plus : fichiers changes depuis, ou bandes de couleur fausses.
// La photo est retiree et l'apercu d'origine revient, en attendant la prochaine seance de photos.
const OLD_DEFAULT = JSON.stringify(['#f5c400', '#876c00', '#f8ce30']); // jaune pose d'office par les anciennes versions
function* oldPhotosSteps() {
  const AR = require('../acrender');
  if (!S.content || AR.busy()) return 0;
  const todo = new Map(S.playerSkins.map(x => [x.car + '/' + x.skin, x]));
  for (const c of Object.values(S.content.cars)) for (const s of Object.values(c.skins)) if (!s.generated && brandBands(c.id, s.id)) todo.set(c.id + '/' + s.id, { car: c.id, skin: s.id });
  let n = 0;
  for (const { car, skin } of todo.values()) {
    yield; // entre deux livrees, le moteur peut repondre a l'interface
    if (AR.busy()) break;
    try {
      const dir = AR.dirOf(DATA, car, skin), id = U.readJson(path.join(dir, 'id.json'), null);
      if (!id) continue;
      const sd = skinDirOf(car, skin), at = U.mtime(path.join(dir, 'id.json')), brand = brandBands(car, skin), bands = JSON.stringify(id.bands || null);
      const changed = id.sig ? id.sig !== Liv.skinSig(sd) : U.listFiles(sd).some(f => !/^(preview\.jpg|livery\.png)$/i.test(f) && U.mtime(path.join(sd, f)) > at);
      if (!changed && (brand ? bands === JSON.stringify(brand) : bands !== OLD_DEFAULT)) continue;
      // un nouvel apercu fourni avec la livree changee est garde ; sinon, celui d'avant la photo revient
      const pv = path.join(sd, 'preview.jpg'), orig = colorSource(car, skin);
      if (orig !== pv && U.exists(pv)) {
        const ours = U.mtime(pv) <= Math.max(at, U.mtime(path.join(dir, 'thumb.jpg')) || 0) + 600e3;
        if (ours) fs.copyFileSync(orig, pv); else fs.copyFileSync(pv, orig);
      }
      AR.forget(DATA, car, skin);
      n++;
    } catch (e) { console.error('Photo à refaire', car, skin, e.message); }
  }
  if (n) { RQ_MEMO.clear(); AR.invalidateIndex(); console.log('Photos à refaire (livrée changée ou couleurs fausses) : ' + n); }
  return n;
}
function oldPhotos() { const g = oldPhotosSteps(); let r = g.next(); while (!r.done) r = g.next(); return r.value; }
// en arriere-plan : une livree a la fois, sans bloquer le moteur ; une seule verification en meme temps
let _oldRun = false;
async function oldPhotosSoft() {
  if (_oldRun || Game.isAcRunning()) return;
  _oldRun = true;
  try { const g = oldPhotosSteps(); while (!g.next().done) await new Promise(r => setImmediate(r)); }
  finally { _oldRun = false; }
}
setTimeout(oldPhotosSoft, 20000).unref();
setInterval(oldPhotosSoft, 120000).unref();

// Couleur de bande pour les photos : ni trop claire (blanc, creme, gris pale) ni delavee, pour que le fond reste lisible derriere une voiture claire
function fixBand(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  let r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  let h = 0, sat = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  if (d) h = mx === r ? ((g - b) / d + (g < b ? 6 : 0)) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h /= 6;
  let L = l, S = sat;
  if (S < 0.15) L = Math.min(0.55, Math.max(0.3, L)); // gris / blanc : un gris moyen
  else { L = Math.min(L, 0.58); S = Math.max(S, 0.45); }
  const q = L < 0.5 ? L * (1 + S) : L + S - L * S, p = 2 * L - q;
  const f = t => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
  const rgb = S < 1e-6 ? [L, L, L] : [f(h + 1 / 3), f(h), f(h - 1 / 3)];
  return '#' + rgb.map(x => Math.round(x * 255).toString(16).padStart(2, '0')).join('');
}

function launchRender(carId, items, fast, calib, bench) {
  const AR = require('../acrender');
  const car = S.content.cars[carId];
  if (!car) throw new Error('Voiture introuvable');
  items = items.filter(it => car.skins[it.skin]).map(it => Object.assign({}, it, { sig: Liv.skinSig(skinDirOf(carId, it.skin)),
    bands: brandBands(carId, it.skin) || (it.bands || bandsOf(carId, it.skin, it.color) || []).map(fixBand) }));
  // tes livrees : photographiees avec TON casque (copie de la livree avec ton casque, comme en course), sauf si la livree a deja le sien
  const prof = store.profile();
  const hasHelmet = Object.keys(prof.helmets || {}).length || Object.keys(prof.cspHelmets || {}).length;
  if (hasHelmet) for (const it of items) {
    if (!S.playerSkins.some(x => x.car === carId && x.skin === it.skin)) continue;
    try {
      if (Liv.hasOwnHelmet(CFG.acRoot, car, it.skin, s => S.playerSkins.some(x => x.car === carId && x.skin === s))) continue;
      const r = Liv.makeSkin({ acRoot: CFG.acRoot, car: carId, base: it.skin, id: 'photo_' + it.skin, ui: { drivername: prof.name || 'Pilote', team: '', number: prof.number || '' },
        helmetFiles: prof.helmets || {}, cspHelmets: prof.cspHelmets || {} });
      it.renderSkin = r.id;
    } catch (e) { console.error('photo, casque', it.skin, e.message); }
  }
  if (!items.length) throw new Error('Livrée introuvable');
  let track = 'ks_drag', layout = 'drag1000';
  if (!S.content.tracks[track]) throw new Error('Piste « ks_drag » (Kunos) introuvable');
  const L = S.content.tracks[track].layouts[layout] || Object.values(S.content.tracks[track].layouts)[0];
  if (L) layout = L.layout;
  AR.prepare({ acRoot: CFG.acRoot, dataDir: DATA, car: carId, items, fast: !!fast, calib: !!calib, bench: !!bench });
  shimmerOff();
  const base = U.readIni(path.join(CFG.docsAc, 'cfg', 'race.ini')) || {};
  const built = RI.build({ track, layout, circuitId: null, date: '2024-06-21', hour: 15, timeMult: 1, weather: 'clear', weatherSeed: 'rendu',
    sessions: [{ type: 'P', minutes: 60, name: 'Practice' }], entries: [{ model: carId, skin: items[0].renderSkin || items[0].skin, name: 'Rendu 360', nat: '', natName: '' }],
    penalties: false, trackState: 'optimum', geo: L && L.geo, base }, { weatherName: weatherNameMapper(), weatherController: CFG.weatherController });
  const st = store.settings();
  try { Apps.clearLauncherState(CFG.acRoot, { track, car: carId }); } catch (e) { /* */ } // pas de menu Nuzzi sur les photos
  Game.launch({ iniText: built.text, iniFile: path.join(DATA, 'courses', 'rendu_' + Date.now() + '.ini'), acRoot: CFG.acRoot, docsAc: CFG.docsAc, method: st.launchMethod || 'cm', cmExe: CFG.cmExe, photo: true });
  return { started: true, n: items.length };
}

// Toutes les livrees utilisees par le launcher (saisons F1 + autres championnats + tes livrees), regroupees par voiture
// livrees d'une saison (pack F1 ou autre championnat)
function packLiveries(packId) {
  const pk = seriesOf(packId) ? seriesPack(packId) : S.packs.find(p => p.id === packId);
  if (!pk) return [];
  const out = [];
  for (const t of pk.teams) {
    const bands = require('../data/teams').bandColors(t.lineage || t.id, pk.year, t.color);
    for (const d of t.drivers) {
      out.push({ car: d.car, skin: d.skin, color: t.color, bands });
      for (const v of Object.values(d.variants || {})) out.push({ car: v.car, skin: v.skin, color: t.color, bands });
    }
    for (const o of ownLiveries(t)) out.push({ car: o.car, skin: o.skin, color: t.color, bands });
  }
  // tes propres livrees sur les voitures de ce plateau (meme sans ecurie correspondante) + toutes les livrees d'une voiture unique
  const cs = new Set(pk.cars || []);
  for (const x of S.playerSkins) if (cs.has(x.car)) out.push({ car: x.car, skin: x.skin, color: null });
  if (!pk.junior && (pk.cars || []).length === 1) for (const l of carLiveries(pk.cars[0])) out.push({ car: pk.cars[0], skin: l.skin, color: l.own ? null : (pk.teams[0] && pk.teams[0].color) || '#e10600' });
  return out;
}

// file des photos memorisee quelques secondes : elle couvre toutes les livrees installees (des milliers), et le lot la relit toutes les 2 s
const RQ_MEMO = new Map();

function renderQueue(scopePackId) {
  const k = scopePackId || '';
  const m = RQ_MEMO.get(k);
  if (m && m.content === S.content && Date.now() - m.t < 15000) return m.v; // nouveau scan : on recompte tout de suite
  const v = renderQueueNow(scopePackId);
  RQ_MEMO.set(k, { t: Date.now(), v, content: S.content });
  return v;
}

function renderQueueNow(scopePackId) {
  const AR = require('../acrender');
  // voiture ou selection du showroom : memes livrees et memes couleurs que la file complete, limitees a ces voitures
  const only = require('../categories/showroom').selection(S, scopePackId);
  if (scopePackId && !only) {
    const m = new Map();
    for (const l of packLiveries(scopePackId)) { if (!m.has(l.car)) m.set(l.car, new Map()); if (!m.get(l.car).has(l.skin)) m.get(l.car).set(l.skin, l.color); }
    const cars = []; let total = 0, done = 0;
    for (const [car, mm] of m) { const items = []; for (const [skin, color] of mm) { total++; if (AR.isReadyIndex(DATA, car, skin)) done++; else items.push({ skin, color }); } if (items.length) cars.push({ car, items }); }
    return { cars, total, done };
  }
  // d'abord les livrees des plateaux (pilotes des saisons et championnats), ensuite les autres livrees installees
  const first = new Map(), later = new Map();
  let target = first;
  const add = (car, skin, color) => {
    if (!car || !skin || !S.content.cars[car] || !S.content.cars[car].skins[skin]) return;
    if (target === later && first.has(car) && first.get(car).has(skin)) return;
    if (!target.has(car)) target.set(car, new Map());
    const m = target.get(car);
    if (!m.has(skin)) m.set(skin, color);
  };
  for (const pk of S.packs.slice().sort((a, b) => b.year - a.year)) for (const t of pk.teams) for (const d of t.drivers) add(d.car, d.skin, t.color);
  // livrees speciales (Grand Prix particuliers) des pilotes
  for (const pk of S.packs.slice().sort((a, b) => b.year - a.year)) for (const t of pk.teams) for (const d of t.drivers.concat(t.reserves || [])) for (const v of Object.values(d.variants || {})) add(v.car, v.skin, t.color);
  const colorOf = {};
  for (const j of S.juniors) for (const v of (j.variants || [])) {
    const jp = Modes.juniorPack(ctx(), j.level, null, v.car);
    if (jp) for (const t of jp.teams) for (const d of t.drivers) { add(d.car, d.skin, t.color); colorOf[d.car] = colorOf[d.car] || t.color; }
  }
  target = later;
  for (const x of S.playerSkins) add(x.car, x.skin, null); // tes propres livrees, ou qu'elles soient : couleur prise sur la livree
  // toutes les livrees installees de chaque voiture utilisee par un plateau (y compris les packs multi-modeles), pas seulement celles attribuees a un pilote
  for (const pk of S.packs) for (const car of new Set([].concat(pk.cars || [], ...pk.teams.map(t => [t.car].concat(t.altCars || []))))) for (const l of carLiveries(car)) add(car, l.skin, l.own ? null : (pk.teams[0] && pk.teams[0].color) || '#e10600');
  for (const pk of S.packs) if ((pk.cars || []).length === 1) for (const l of carLiveries(pk.cars[0])) add(pk.cars[0], l.skin, l.own ? null : (pk.teams[0] && pk.teams[0].color) || '#e10600');
  for (const j of S.juniors) for (const v of (j.variants || [])) for (const l of (v.liveries || [])) add(v.car, l.skin, l.own ? null : (colorOf[v.car] || '#e10600')); // toutes les livrees installees (visibles dans le showroom)
  // endurance et GT : toutes les livrees des Hypercar, LMP et GT3 installees (memes photos que les monoplaces dans le showroom)
  { const SH = require('../categories/showroom'); for (const k of SH.CAT_CLASSES.endurance) for (const l of SH.liveries(S.content, k)) add(l.car, l.skin, l.color); }
  // et enfin toutes les autres voitures installees (route, GT4, drift, mods...) avec toutes leurs livrees : couleur des bandes prise sur l'apercu
  { const SH = require('../categories/showroom'); for (const x of SH.allCars(S.content).sort((u, v) => String(u.car.name).localeCompare(String(v.car.name)))) for (const sk of x.skins) add(x.car.id, sk.id, null); }
  const cars = [];
  let total = 0, done = 0;
  const wanted = only && new Set(only);
  for (const map of [first, later]) for (const [car, m] of map) {
    if (wanted && !wanted.has(car)) continue;
    const items = [];
    for (const [skin, color] of m) { total++; if (AR.isReadyIndex(DATA, car, skin)) done++; else items.push({ skin, color }); }
    if (items.length) cars.push({ car, items });
  }
  return { cars, total, done };
}

const RENDER_BATCH = { active: false, lastEnd: 0, carsDone: 0, error: null };
const AUTO_GREY = '#6b7280'; // voiture surtout blanche, noire ou grise : bandes gris moyen

function renderBatchView(packId) {
  const q = renderQueue(packId || RENDER_BATCH.scope);
  const AR = require('../acrender');
  return { active: RENDER_BATCH.active, scope: RENDER_BATCH.scope || null, total: q.total, done: q.done, carsLeft: q.cars.length, current: AR.currentJob(), error: RENDER_BATCH.error,
    estimateMin: Math.round((q.total - q.done) * 0.08 + q.cars.length * 0.9) };
}

setInterval(() => {
  try {
    const AR = require('../acrender');
    // lot sans surveillance : on ferme tout de suite les fenetres « Assetto Corsa a cesse de fonctionner » (sinon elles attendent un clic)
    if (RENDER_BATCH.active && process.platform === 'win32') for (const exe of ['WerFault.exe', 'WerFaultSecure.exe']) require('child_process').execFile('taskkill', ['/F', '/IM', exe], { windowsHide: true }, () => {});
    const ended = AR.tick(() => Game.isAcRunning());
    // la seance s'est mal terminee (plantage) : on ferme aussi Content Manager, dont une fenetre oui/non pourrait bloquer la suite
    if (ended && RENDER_BATCH.active && process.platform === 'win32' && ended.items.some(it => { try { return JSON.parse(fs.readFileSync(path.join(it.dir, 'status.json'), 'utf8')).state === 'error'; } catch (e) { return false; } })) {
      for (const exe of ['Content Manager.exe', 'acs.exe']) require('child_process').execFile('taskkill', ['/F', '/IM', exe], { windowsHide: true }, () => {});
    }
    if (ended) { RQ_MEMO.clear(); RENDER_BATCH.lastEnd = Date.now(); AR.invalidateIndex(); shimmerRestore(); setTimeout(() => AR.makeThumbs(DATA, CFG.acRoot), 8000); }
    if (!RENDER_BATCH.active || AR.busy() || Game.isAcRunning() || Date.now() - RENDER_BATCH.lastEnd < 6000) return;
    if (S.scanning || !S.content) return;
    const q = renderQueue(RENDER_BATCH.scope);
    if (!q.cars.length) { RENDER_BATCH.active = false; RENDER_BATCH.scope = null; return; }
    // une voiture qui echoue deux fois de suite est laissee de cote pour cette fois
    RENDER_BATCH.fails = RENDER_BATCH.fails || {};
    const next = q.cars.find(c => (RENDER_BATCH.fails[c.car] || 0) < 3);
    if (!next) { RENDER_BATCH.active = false; RENDER_BATCH.error = 'Certaines voitures n\'ont pas pu être rendues'; return; }
    // voitures hors plateaux (pas de couleur d'ecurie) : couleur dominante de chaque apercu, calculee une fois avant la seance
    RENDER_BATCH.autoCol = RENDER_BATCH.autoCol || {};
    const need = next.items.filter(it => !it.color && !RENDER_BATCH.autoCol[next.car + '/' + it.skin]);
    if (need.length) {
      if (RENDER_BATCH.coloring) return;
      RENDER_BATCH.coloring = true;
      const files = need.map(it => ({ key: next.car + '/' + it.skin, file: colorSource(next.car, it.skin) })).filter(f => U.exists(f.file));
      require('../livcolors').analyze(files, res => {
        try { for (const it of need) { const d = res && res[next.car + '/' + it.skin]; RENDER_BATCH.autoCol[next.car + '/' + it.skin] = d && d.share >= 0.22 && /^#[0-9a-f]{6}$/i.test(d.hex) ? require('../livcolors').boost(d.hex) : AUTO_GREY; } }
        catch (e) { for (const it of need) RENDER_BATCH.autoCol[next.car + '/' + it.skin] = AUTO_GREY; }
        RENDER_BATCH.coloring = false;
      });
      return;
    }
    if (RENDER_BATCH.last === next.car && RENDER_BATCH.lastDone === q.done) RENDER_BATCH.fails[next.car] = (RENDER_BATCH.fails[next.car] || 0) + 1;
    RENDER_BATCH.last = next.car; RENDER_BATCH.lastDone = q.done;
    // une seance AC garde le modele de casque / pilote 3D du premier skin charge : on ne regroupe donc que les skins qui ont la meme config (ext_config.ini)
    const kOf = it => { try { return require('crypto').createHash('md5').update(fs.readFileSync(path.join(CFG.acRoot, 'content', 'cars', next.car, 'skins', it.skin, 'ext_config.ini'))).digest('hex'); } catch (e) { return '-'; } };
    const k0 = kOf(next.items[0]);
    const batch = next.items.filter(it => kOf(it) === k0).slice(0, 40);
    for (const it of batch) if (!it.color) it.color = RENDER_BATCH.autoCol[next.car + '/' + it.skin] || AUTO_GREY;
    launchRender(next.car, batch);
  } catch (e) { RENDER_BATCH.error = e.message; RENDER_BATCH.active = false; }
}, 2000);

Object.assign(module.exports, { RENDER_BATCH, RQ_MEMO });
