'use strict';
// Mode photo : des voitures choisies une par une (modele et livree), posees ou on veut sur un circuit. On s'y promene a pied ou en volant,
// on prend des photos, on monte au volant. Le jeu charge toutes les voitures au lancement : en ajouter une demande de le rouvrir.
// Etat garde dans data/mode_photo.json : { last, scenes[], pending }. Le jeu ouvre notre mode CSP
// (extras/photo/ac-paddock-photo, designe par __CM_CUSTOM_MODE dans race.ini), qui ecrit la place de chaque voiture dans data/photo/<scene>.json, et relue au lancement suivant.
const fs = require('fs');
const path = require('path');
const U = require('../util');
const TR = require('../tracks');
const RI = require('../raceini');
const Game = require('../game');
const Apps = require('../apps');
const Volant = require('../volant');
const Steam = require('../steam');

const MAX = 24;          // au-dela, le jeu met trop longtemps a charger des voitures en pleine definition
const MINUTES = 600;     // AC exige une duree
const MODE = 'ac-paddock-photo';
const SOURCE = path.join(__dirname, '..', '..', 'extras', 'photo', MODE);
const DEFAUT = { cars: [], track: null, layout: '', hour: 17, weather: 'clear', fige: true };
const nombre = (v, d, lo, hi) => { const n = Number(v); return v != null && v !== '' && isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };

module.exports = function modePhoto(o) {
  // o = { S, data, cfg, settings, profile, weatherName, casque } : comme la course perso
  const S = o.S, file = path.join(o.data, 'mode_photo.json'), places = id => path.join(o.data, 'photo', id + '.json');
  const load = () => Object.assign({ last: null, scenes: [], pending: null }, U.readJson(file, {}));
  const persist = d => { U.writeJson(file, d); return d; };
  const contenu = () => { if (!S.content) throw new Error('Contenu pas encore chargé'); return S.content; };

  function nettoyer(b) {
    b = b || {};
    return { cars: (Array.isArray(b.cars) ? b.cars : []).filter(c => c && c.car && c.skin).slice(0, MAX).map(c => ({ car: String(c.car), skin: String(c.skin) })),
      track: b.track ? String(b.track) : null, layout: String(b.layout || ''), hour: nombre(b.hour, DEFAUT.hour, 0, 23.99),
      weather: RI.WEATHERS[b.weather] ? b.weather : DEFAUT.weather, fige: b.fige !== false };
  }
  // positions gardees : seulement si le trace est le meme ; chaque voiture retrouve la sienne par son modele, dans l'ordre
  function placesDe(id, cfg) {
    const p = id && U.readJson(places(id), null);
    if (!p || p.track !== cfg.track || (p.layout || '') !== cfg.layout || !Array.isArray(p.cars)) return null;
    const reste = p.cars.filter(x => x && x.p && x.d), out = cfg.cars.map(() => false);
    // d'abord les memes livrees, puis ce qui reste du meme modele : une nouvelle livree ne prend pas la place d'une autre
    for (const pareil of [(x, c) => x.car === c.car && x.skin === c.skin, (x, c) => x.car === c.car]) cfg.cars.forEach((c, k) => {
      const i = out[k] ? -1 : reste.findIndex(x => pareil(x, c));
      if (i >= 0) { const x = reste.splice(i, 1)[0]; out[k] = { p: x.p, d: x.d }; }
    });
    return out;
  }

  // copie le mode dans le jeu et lui donne la scene a monter
  function installer(acRoot, scene) {
    const dst = path.join(acRoot, 'extension', 'lua', 'new-modes', MODE);
    if (!U.exists(path.join(acRoot, 'extension'))) throw new Error('Le mode photo a besoin de Custom Shaders Patch, introuvable dans le dossier du jeu.');
    fs.mkdirSync(dst, { recursive: true });
    for (const f of fs.readdirSync(SOURCE)) {
      const src = fs.readFileSync(path.join(SOURCE, f)), out = path.join(dst, f);
      if (!U.exists(out) || !fs.readFileSync(out).equals(src)) fs.writeFileSync(out, src);
    }
    U.writeJson(path.join(dst, 'scene.json'), scene);
  }

  function launch(b) {
    const d = load(), content = contenu(), cfg = nettoyer(b), CFG = o.cfg(), st = o.settings() || {};
    if (Game.isAcRunning()) throw new Error('Assetto Corsa est encore ouvert : ferme-le avant de lancer le mode photo.');
    if (!cfg.cars.length) throw new Error('Choisis au moins une voiture');
    for (const c of cfg.cars) if (!content.cars[c.car] || !(content.cars[c.car].skins || {})[c.skin]) throw new Error('Voiture ou livrée introuvable : ' + c.car + ' / ' + c.skin);
    const L = ((content.tracks[cfg.track] || {}).layouts || {})[cfg.layout];
    if (!L) throw new Error('Choisis un circuit');
    if (L.pitboxes && cfg.cars.length > L.pitboxes) throw new Error('Ce tracé a ' + L.pitboxes + ' stands : pas plus de ' + L.pitboxes + ' voitures.');
    const scene = d.scenes.find(s => s.id === (b || {}).scene), id = scene ? scene.id : 'derniere';
    installer(CFG.acRoot, { track: cfg.track, layout: cfg.layout, sortie: places(id), cars: cfg.cars, places: placesDe(id, cfg) || [] });
    Apps.clearLauncherState(CFG.acRoot, { track: cfg.track, car: cfg.cars[0].car, mode: 'photo' }); // pas de regles ni d'ingenieur
    fs.mkdirSync(path.join(o.data, 'photo'), { recursive: true });
    const prof = o.profile() || {}, base = U.readIni(path.join(CFG.docsAc, 'cfg', 'race.ini')) || {};
    const built = RI.build({ track: cfg.track, layout: cfg.layout, circuitId: TR.circuitOfTrack(cfg.track), date: new Date().getFullYear() + '-06-15', hour: cfg.hour, timeMult: 1,
      weather: cfg.weather, weatherSeed: 'photo', sessions: [{ type: 'P', minutes: MINUTES }], penalties: false, jumpStart: 0, trackState: 'optimum', geo: L.geo, base,
      entries: cfg.cars.map((c, i) => ({ model: c.car, skin: i === 0 && o.casque ? o.casque(c.car, c.skin) : c.skin, name: i === 0 ? prof.name || 'Pilote' : (content.cars[c.car].skins[c.skin].driver || 'Voiture ' + (i + 1)), nat: i === 0 ? prof.nat || '' : '', level: 90, aggression: 0 })) },
    { weatherName: o.weatherName(), weatherController: CFG.weatherController });
    built.ini.RACE.__CM_CUSTOM_MODE = MODE;
    if (cfg.fige) built.ini.LIGHTING.TIME_MULT = '0.0'; // la lumiere ne bouge pas pendant qu'on cadre
    const iniText = U.writeIni(built.ini);
    Volant.debut({ car: cfg.cars[0].car });
    const info = Game.launch({ iniText, iniFile: path.join(o.data, 'courses', 'photo_' + Date.now() + '.ini'), acRoot: CFG.acRoot, docsAc: CFG.docsAc, method: st.launchMethod || 'cm', cmExe: CFG.cmExe, photo: true });
    if (!info.simulated) { try { require('../winhelp').handoff(); } catch (e) { /* */ } }
    d.last = Object.assign({}, cfg, { scene: scene ? id : null });
    d.pending = { launchedAt: info.started, vu: false, simulated: !!info.simulated };
    persist(d);
    return status();
  }

  function status() {
    const d = load(), p = d.pending;
    if (!p) return { status: 'none' };
    const ouvert = Game.isAcRunning();
    if (ouvert && !p.vu) { p.vu = true; persist(d); }
    return { status: ouvert ? 'running' : p.vu ? 'closed' : Steam.failed() || Date.now() - p.launchedAt > 240000 ? 'notStarted' : 'waiting', note: Steam.message() };
  }
  function finish() {
    const d = load();
    Steam.cancel();
    if (!Game.isAcRunning()) { Volant.annuler(); Apps.clearLauncherState(o.cfg().acRoot); }
    d.pending = null; persist(d);
    return view();
  }

  // enregistrer une scene garde aussi la place des voitures de la derniere sortie
  function save(b) {
    const d = load(), nom = String(b.name || '').trim().slice(0, 50), cfg = nettoyer(b.cfg);
    if (!nom) throw new Error('Donne un nom à cette scène');
    if (!cfg.cars.length || !cfg.track) throw new Error('Choisis d\'abord des voitures et un circuit');
    const id = 's_' + (U.slug(nom) || Date.now()), de = places((b.cfg || {}).scene && d.scenes.some(s => s.id === b.cfg.scene) ? b.cfg.scene : 'derniere');
    if (de !== places(id) && placesDe(path.basename(de, '.json'), cfg)) { fs.copyFileSync(de, places(id)); }
    d.scenes = [Object.assign({ id, name: nom, at: Date.now() }, { cfg })].concat(d.scenes.filter(s => s.id !== id)).slice(0, 30);
    d.last = Object.assign({}, cfg, { scene: id });
    persist(d);
    return view();
  }
  function remove(id) {
    const d = load();
    if (!d.scenes.some(s => s.id === id)) throw new Error('Scène introuvable');
    d.scenes = d.scenes.filter(s => s.id !== id);
    if (d.last && d.last.scene === id) d.last.scene = null;
    fs.rmSync(places(id), { force: true });
    persist(d);
    return view();
  }
  function view() {
    const d = load();
    return { last: d.last, defaults: DEFAUT, max: MAX, scenes: d.scenes, pending: !!d.pending };
  }
  return { view, launch, status, finish, save, remove, placesDe };
};
