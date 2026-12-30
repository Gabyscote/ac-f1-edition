'use strict';
// Photos et videos 360 des voitures : file d'attente, bandes de couleur, rendu par lots.
module.exports = { launchRender, photographier, decorDe, bandsOf, brandBands, colorSource, fixBand, oldPhotos, renderBatchView }; // avant les require : les modules s'appellent entre eux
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
const Couleurs = require('./couleurs');
const Seance = require('../photos/seance');
const Decor = require('../photos/decor');
const Atelier = require('../photos/atelier');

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

// livree d'une marque sur la voiture d'un autre constructeur (Porsche en F1) : les couleurs de la marque, pas celles de la voiture ni d'une ecurie
const BRAND_BANDS = [[/porsche/i, ['#d5001c', '#1a1a1a', '#e8e8e8']]];
function brandBands(car, skin) {
  const c = S.content && S.content.cars[car], s = c && c.skins[skin];
  if (!s) return null;
  const b = BRAND_BANDS.find(([re]) => re.test(s.team + ' ' + skin) && !re.test(c.brand + ' ' + car));
  return b ? b[1] : null;
}

// bandes d'une livree ; sans rien de connu (apercu absent), un degrade de la couleur donnee
function bandsOf(car, skin, color) { return Couleurs.wanted(car, skin) || require('../donnees/teams').bandColors(null, 0, color); }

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
      const detour = id.v === Seance.VERSION; // son fond suit les couleurs tout seul
      const sd = skinDirOf(car, skin), at = U.mtime(path.join(dir, 'id.json')), brand = brandBands(car, skin), bands = JSON.stringify(id.bands || null);
      const changed = id.sig ? id.sig !== Liv.skinSig(sd) : U.listFiles(sd).some(f => !/^(preview\.jpg|livery\.png)$/i.test(f) && U.mtime(path.join(sd, f)) > at);
      if (!changed && (detour || (brand ? bands === JSON.stringify(brand) : bands !== OLD_DEFAULT))) continue;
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

const okHex = c => /^#[0-9a-f]{6}$/i.test(c || '');
// bandes de fond d'une livree, telles qu'elles seront dessinees
function fondVoulu(car, skin, color) {
  const b = brandBands(car, skin) || bandsOf(car, skin, okHex(color) ? color : '#e10600').map(fixBand);
  return b.every(okHex) ? b : ['#e10600'];
}
// livrees a photographier : signature, bandes, et ton casque pose sur tes propres livrees
function prepareItems(carId, items) {
  const car = S.content.cars[carId];
  if (!car) throw new Error('Voiture introuvable');
  items = items.filter(it => car.skins[it.skin]).map(it => Object.assign({}, it, { sig: Liv.skinSig(skinDirOf(carId, it.skin)), bands: fondVoulu(carId, it.skin, it.color) }));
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
  return items;
}

function launchRender(carId, items, fast, calib, bench) {
  const AR = require('../acrender');
  items = prepareItems(carId, items);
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
  try { Apps.clearLauncherState(CFG.acRoot, { track, car: carId, photos: true }); } catch (e) { /* */ } // pas de menu Nuzzi sur les photos
  Game.launch({ iniText: built.text, iniFile: path.join(DATA, 'courses', 'rendu_' + Date.now() + '.ini'), acRoot: CFG.acRoot, docsAc: CFG.docsAc, method: st.launchMethod || 'cm', cmExe: CFG.cmExe, photo: true });
  return { started: true, n: items.length };
}

// Pistes de Kunos assez plates et avec assez de places : les voitures y attendent sur la grille, la piste elle-meme est cachee
const GRILLES = ['magione', 'ks_vallelunga', 'ks_red_bull_ring', 'ks_silverstone', 'monza', 'ks_monza', 'imola', 'mugello', 'ks_barcelona'];
function grille() {
  for (const t of GRILLES) {
    const tr = S.content.tracks[t];
    if (!tr) continue;
    const L = Object.values(tr.layouts).filter(l => l.pitboxes >= 4).sort((a, b) => (a.length || 0) - (b.length || 0))[0];
    if (L) return { track: t, layout: L.layout || '', geo: L.geo, places: Math.min(L.pitboxes - 1, Seance.MAX_VOITURES) };
  }
  return null;
}

const REGLAGES = path.join(DATA, 'photos_reglages.json');
// Le filtre C13AEGIS regle lui-meme la lumiere en continu : selon le lancement, les blancs sont brules ou non. Pendant la seance, son mode photo la fige.
// Les autres filtres n'ont pas ce reglage : rien n'est change.
const FIGE = { 'Manual%20photo%20mode': 'true', 'Manual%20exposure': '0.025' };
const lignes = (t, v) => Object.keys(v).reduce((s, k) => s.replace(new RegExp('^(' + k + '[ \\t]*=[ \\t]*)[^\\r\\n;]*', 'm'), (m, a) => a + v[k]), t);
function figerLumiere() {
  const filtre = ((U.readIni(path.join(CFG.docsAc, 'cfg', 'video.ini')) || {}).POST_PROCESS || {}).FILTER;
  if (!/^C13AEGIS$/i.test(String(filtre || '').trim())) return null;
  const f = path.join(CFG.acRoot, 'extension', 'config-ext', 'Pure LCS', 'scriptsettings', 'C13AEGIS_ScriptSettings.ini');
  let t; try { t = fs.readFileSync(f, 'latin1'); } catch (e) { return null; }
  const v = {};
  for (const k of Object.keys(FIGE)) { const m = new RegExp('^' + k + '[ \\t]*=[ \\t]*([^\\r\\n;]*)', 'm').exec(t); if (!m) return null; v[k] = m[1]; }
  return { f, v, poser: () => fs.writeFileSync(f, lignes(t, FIGE), 'latin1') };
}

// CSP peut reduire les textures des autres voitures (1024 x 1024 chez certains joueurs) : or les voitures photographiees sont toutes « autres », leur livree sortirait floue
const NET = { LIMIT_TEXTURES_OTHER_CARS: '0' };
function pleineDefinition() {
  const f = path.join(CFG.docsAc, 'cfg', 'extension', 'general.ini');
  let t; try { t = fs.readFileSync(f, 'latin1'); } catch (e) { return null; }
  const m = /^LIMIT_TEXTURES_OTHER_CARS[ \t]*=[ \t]*([^\r\n;]*)/m.exec(t);
  if (!m || !+m[1]) return null; // pas de limite
  return { f, v: { LIMIT_TEXTURES_OTHER_CARS: m[1] }, poser: () => fs.writeFileSync(f, lignes(t, NET), 'latin1') };
}

// remet les reglages du jeu d'avant la seance, sauf si le joueur a lance autre chose depuis (race.ini n'est alors plus celui des photos)
function remettre() {
  const g = U.readJson(REGLAGES, null);
  if (!g) return;
  const avant = g.fichiers || [];
  for (const r of [g.lumiere, g.textures]) if (r) try { fs.writeFileSync(r.f, lignes(fs.readFileSync(r.f, 'latin1'), r.v), 'latin1'); } catch (e) { console.error('Réglage non remis', r.f, e.message); }
  let ini = '';
  try { ini = fs.readFileSync(path.join(CFG.docsAc, 'cfg', 'race.ini'), 'utf8'); } catch (e) { /* absent */ }
  if (/^DRIVER_NAME=Photo \d+\s*$/m.test(ini)) for (const [p, t] of avant) try { fs.writeFileSync(p, Buffer.from(t, 'base64')); } catch (e) { console.error('Réglage non remis', p, e.message); }
  try { fs.unlinkSync(REGLAGES); } catch (e) { /* deja retire */ }
}

// Lance une seance : voitures = [{ car, cfg, items }] (voir Seance.plan)
function photographier(voitures, reglage, essai) {
  const AR = require('../acrender');
  if (AR.busy()) throw new Error('Une séance de photos est déjà en cours');
  const g = grille();
  if (!g) throw new Error('Il faut au moins un circuit d\'origine d\'Assetto Corsa (Magione, Vallelunga, Monza…) pour prendre les photos');
  // le joueur recoit une petite voiture d'origine : les voitures photographiees sont ainsi toutes traitees pareil (pneus, reglages)
  const joueur = ['abarth500', 'ks_abarth500_assetto_corse', 'ks_mazda_mx5_nd', 'lotus_elise_sc', 'bmw_m3_e30'].map(c => S.content.cars[c]).find(c => c && Object.keys(c.skins).length) || S.content.cars[voitures[0].car];
  const liste = voitures.slice(0, g.places).map(v => ({ car: v.car, cfg: v.cfg, items: prepareItems(v.car, v.items).map(it => ({ skin: it.skin, renderSkin: it.renderSkin, bandes: it.bands, sig: it.sig, essai: it.essai })) })).filter(v => v.items.length);
  if (!liste.length) throw new Error('Livrée introuvable');
  const libre = Apps.ensureTrackPhysics(CFG.acRoot, g.track, g.layout); // sinon les autres voitures quitteraient la grille
  if (!libre.ok && liste.length > 1) liste.length = 1;
  remettre(); // seance precedente coupee
  // la derniere course du joueur et ses retours de force par voiture reviennent apres la seance
  const avant = ['race.ini', 'user_ff.ini'].map(f => { const p = path.join(CFG.docsAc, 'cfg', f); try { return [p, fs.readFileSync(p)]; } catch (e) { return null; } }).filter(Boolean);
  const lumiere = figerLumiere(), textures = pleineDefinition(), garder = r => r && { f: r.f, v: r.v };
  fs.writeFileSync(REGLAGES, JSON.stringify({ fichiers: avant.map(([p, t]) => [p, t.toString('base64')]), lumiere: garder(lumiere), textures: garder(textures) })); // sur le disque : le PC peut s'eteindre pendant la seance
  if (lumiere) lumiere.poser();
  if (textures) textures.poser();
  Seance.preparer({ joueur: joueur.id, acRoot: CFG.acRoot, dataDir: DATA, dirOf: (car, skin) => AR.dirOf(DATA, car, skin), voitures: liste, reglage, essai, figee: !!lumiere, rendre: remettre,
    faite: l => { AR.neuve(l.car, l.skin, Decor.cle(l.bandes)); RQ_MEMO.clear(); } });
  shimmerOff();
  const base = U.readIni(path.join(CFG.docsAc, 'cfg', 'race.ini')) || {};
  const built = RI.build({ track: g.track, layout: g.layout, circuitId: null, date: '2024-06-21', hour: (reglage && reglage.heure) || 16, timeMult: 1, weather: 'clear', weatherSeed: 'rendu',
    sessions: [{ type: 'R', laps: 99, name: 'Race' }], entries: [{ car: joueur.id, items: [{ skin: Object.keys(joueur.skins)[0] }] }].concat(liste).map((v, i) => ({ model: v.car, skin: v.items[0].renderSkin || v.items[0].skin, name: 'Photo ' + i, nat: '', natName: '' })),
    startingPosition: 1, penalties: false, jumpStart: 0, trackState: 'optimum', geo: g.geo, base }, { weatherName: weatherNameMapper(), weatherController: CFG.weatherController });
  try { for (const v of liste) Apps.clearLauncherState(CFG.acRoot, { track: g.track, car: v.car, photos: true }); } catch (e) { /* */ } // pas de menu Nuzzi sur les photos
  Game.launch({ iniText: built.text, iniFile: path.join(DATA, 'courses', 'rendu_' + Date.now() + '.ini'), acRoot: CFG.acRoot, docsAc: CFG.docsAc, method: store.settings().launchMethod || 'cm', cmExe: CFG.cmExe, photo: true });
  return { started: true, n: liste.reduce((m, v) => m + v.items.length, 0) };
}

// fond dessine derriere une photo detouree (l'ecran le compose lui-meme)
function decorDe(car, skin) {
  const id = U.readJson(path.join(require('../acrender').dirOf(DATA, car, skin), 'id.json'), null);
  return id && id.v === Seance.VERSION && Array.isArray(id.bands) ? { cle: Decor.cle(id.bands), formes: Decor.dessin(id.bands) } : undefined;
}

// Couleurs ou dessin du fond changes : les vignettes sont refaites a partir des photos existantes, sans ouvrir le jeu
let _fonds = false;
async function majFonds() {
  const AR = require('../acrender');
  if (_fonds || !S.content || S.scanning || AR.busy() || Game.isAcRunning()) return 0;
  _fonds = true;
  let n = 0;
  try {
    const todo = [];
    let i = 0;
    for (const [car, skin, cle] of AR.detourees()) {
      if (++i % 200 === 0) await new Promise(r => setImmediate(r));
      const c = S.content.cars[car];
      if (!c || !c.skins[skin] || !(brandBands(car, skin) || Couleurs.wanted(car, skin))) continue; // rien de connu : le fond actuel reste
      const bands = fondVoulu(car, skin);
      if (Decor.cle(bands) !== cle) todo.push({ car, skin, bands });
    }
    for (let k = 0; k < todo.length; k += 3) {
      if (AR.busy() || Game.isAcRunning()) break;
      await Promise.all(todo.slice(k, k + 3).map(async ({ car, skin, bands }) => {
        const dst = AR.dirOf(DATA, car, skin), f = path.join(dst, 'id.json'), id = U.readJson(f, null);
        if (!id || id.v !== Seance.VERSION) return;
        await Atelier.vignettes({ dst, decor: Decor.texte(bands), vignette: path.join(dst, 'thumb.jpg'), apercu: path.join(skinDirOf(car, skin), 'preview.jpg') });
        fs.writeFileSync(f, JSON.stringify(Object.assign(id, { bands, fond: Decor.cle(bands) })));
        AR.neuve(car, skin, Decor.cle(bands)); n++;
      }));
    }
    if (n) { AR.invalidateIndex(); console.log('Fonds de photos redessinés : ' + n); }
  } catch (e) { console.error('Fonds des photos', e.message); }
  finally { _fonds = false; }
  return n;
}
setInterval(majFonds, 60000).unref();

// Toutes les livrees utilisees par le launcher (saisons F1 + autres championnats + tes livrees), regroupees par voiture
// livrees d'une saison (pack F1 ou autre championnat)
function packLiveries(packId) {
  const pk = seriesOf(packId) ? seriesPack(packId) : S.packs.find(p => p.id === packId);
  if (!pk) return [];
  const out = [];
  for (const t of pk.teams) {
    const bands = require('../donnees/teams').bandColors(t.lineage || t.id, pk.year, t.color);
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
  // une photo d'avant le detourage ou la qualite actuelle compte comme a refaire ; elle reste affichee jusqu'a la nouvelle
  const ready = (car, skin) => AR.isReadyIndex(DATA, car, skin) && !!AR.fondDe(car, skin);
  // voiture ou selection du showroom : memes livrees et memes couleurs que la file complete, limitees a ces voitures
  const only = require('../categories/showroom').selection(S, scopePackId);
  if (scopePackId && !only) {
    const m = new Map();
    for (const l of packLiveries(scopePackId)) { if (!m.has(l.car)) m.set(l.car, new Map()); if (!m.get(l.car).has(l.skin)) m.get(l.car).set(l.skin, l.color); }
    const cars = []; let total = 0, done = 0;
    for (const [car, mm] of m) { const items = []; for (const [skin, color] of mm) { total++; if (ready(car, skin)) done++; else items.push({ skin, color }); } if (items.length) cars.push({ car, items }); }
    return { cars, total, done };
  }
  // d'abord les livrees des plateaux (pilotes des saisons et championnats), ensuite les autres livrees installees
  const first = new Map(), later = new Map();
  let target = first;
  const add = (car, skin, color) => {
    if (!car || !skin || !S.content.cars[car] || !S.content.cars[car].skins[skin]) return;
    if (/(^|_)viewer(_|$)/i.test(car)) return; // visionneuse de casque ou de pilote, pas une voiture : elle fait planter le jeu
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
    for (const [skin, color] of m) { total++; if (ready(car, skin)) done++; else items.push({ skin, color }); }
    if (items.length) cars.push({ car, items });
  }
  return { cars, total, done };
}

// duree reelle par livree, relances du jeu comprises : moyenne des dernieres seances (3,5 s avant la premiere)
const TEMPS = path.join(DATA, 'photos_temps.json');
let _temps = null;
function tempsParLivree() { if (_temps == null) _temps = +(U.readJson(TEMPS, {}) || {}).s || 3.5; return _temps; }
function noterTemps(b) {
  if (b.faites < 15) return; // trop peu pour etre representatif
  _temps = Math.round((tempsParLivree() * 0.6 + (b.secondes + 5) / b.faites * 0.4) * 100) / 100;
  try { fs.writeFileSync(TEMPS, JSON.stringify({ s: _temps })); } catch (e) { /* */ }
}
const fermer = exe => { if (process.platform === 'win32' && process.env.F1E_NO_LAUNCH !== '1') require('child_process').execFile('taskkill', ['/F', '/IM', exe], { windowsHide: true }, () => {}); };

const RENDER_BATCH = { active: false, lastEnd: 0, carsDone: 0, error: null };

function renderBatchView(packId) {
  const q = renderQueue(packId || RENDER_BATCH.scope);
  const AR = require('../acrender');
  return { active: RENDER_BATCH.active, scope: RENDER_BATCH.scope || null, total: q.total, done: q.done, carsLeft: q.cars.length, current: AR.currentJob(), error: RENDER_BATCH.error,
    estimateMin: Math.round((q.total - q.done) * tempsParLivree() / 60 + (q.total > q.done ? 0.5 : 0)) };
}

setInterval(() => {
  try {
    const AR = require('../acrender');
    // lot sans surveillance : on ferme tout de suite les fenetres « Assetto Corsa a cesse de fonctionner » (sinon elles attendent un clic)
    if (RENDER_BATCH.active && AR.busy()) for (const exe of ['WerFault.exe', 'WerFaultSecure.exe']) fermer(exe);
    const ouvert = Game.isAcRunning(), ancien = AR.tick(() => ouvert), bilan = Seance.suivre(ouvert); // ancien : banc d'essai et rendu rapide
    if (!ouvert && !Seance.occupe() && fs.existsSync(REGLAGES)) remettre(); // launcher ou PC coupe pendant une seance
    if (bilan && bilan.fermerJeu) { fermer('acs.exe'); return; }
    if (bilan) {
      noterTemps(bilan);
      Apps.finPartie(CFG.acRoot); // seance trop courte pour etre vue par le suivi des parties : menus Nuzzi et CMRT remis ici
      RENDER_BATCH.lastError = bilan.erreur;
      console.log('Photos : ' + bilan.faites + ' livrées en ' + Math.round(bilan.secondes) + ' s' + (bilan.ratees ? ', ' + bilan.ratees + ' à reprendre (' + bilan.erreur + ')' : ''));
      // jeu plante : on ferme aussi Content Manager, dont une fenetre oui/non pourrait bloquer la suite
      if (bilan.ratees && RENDER_BATCH.active) fermer('Content Manager.exe');
    }
    if (ancien || bilan) { RQ_MEMO.clear(); RENDER_BATCH.lastEnd = Date.now(); AR.invalidateIndex(); shimmerRestore(); }
    if (ancien) setTimeout(() => AR.makeThumbs(DATA, CFG.acRoot), 8000);
    if (!RENDER_BATCH.active || AR.busy() || ouvert || Date.now() - RENDER_BATCH.lastEnd < 1500) return;
    if (S.scanning || !S.content || RENDER_BATCH.coloring) return;
    const q = renderQueue(RENDER_BATCH.scope);
    if (!q.cars.length) { RENDER_BATCH.active = false; RENDER_BATCH.scope = null; return; }
    // d'abord les livrees sans aucune photo, ensuite celles d'avant le detourage (deja affichees)
    const a = [], b = [];
    for (const c of q.cars) {
      const sans = c.items.filter(it => !AR.isReadyIndex(DATA, c.car, it.skin)), vieilles = c.items.filter(it => !sans.includes(it));
      if (sans.length) a.push({ car: c.car, items: sans });
      if (vieilles.length) b.push({ car: c.car, items: vieilles });
    }
    const g = grille(), voitures = Seance.plan(a.concat(b), skinDirOf, g ? g.places : 1);
    if (!voitures.length) { RENDER_BATCH.active = false; RENDER_BATCH.error = 'Certaines voitures n\'ont pas pu être photographiées' + (RENDER_BATCH.lastError ? ' (' + RENDER_BATCH.lastError + ')' : ''); return; }
    // couleurs de ces livrees relues avant la seance (seuls les apercus nouveaux ou changes sont analyses)
    RENDER_BATCH.coloring = true;
    Couleurs.measure(voitures.flatMap(v => v.items.map(it => ({ car: v.car, skin: it.skin })))).catch(e => console.error('Couleurs des livrées', e.message)).then(() => {
      RENDER_BATCH.coloring = false;
      if (!RENDER_BATCH.active || AR.busy() || Game.isAcRunning()) return;
      try { photographier(voitures); } catch (e) { RENDER_BATCH.error = e.message; RENDER_BATCH.active = false; }
    });
  } catch (e) { RENDER_BATCH.error = e.message; RENDER_BATCH.active = false; }
}, 1000);

Object.assign(module.exports, { majFonds, grille, remettre, figerLumiere, pleineDefinition, RENDER_BATCH, RQ_MEMO });
