'use strict';
// Page « Installer un mod » : ce que le joueur depose (archive, dossier, fichiers) -> ce qui peut aller dans le jeu.
// Reprend la reconnaissance de install.js (voitures, circuits, extensions de circuit, Pure, filtres) et ajoute :
//  - les livrees seules (« skins »), avec la voiture a laquelle elles vont : lue dans les dossiers, sinon devinee par les
//    noms de textures, et toujours modifiable par le joueur ;
//  - les complements d'une voiture deja installee (sons, physique, correctif) : poses par-dessus ;
//  - les applis en jeu (apps\lua, apps\python), les reglages CSP (extension) et les fichiers communs (polices, pilotes…).
// Les programmes (.exe, .bat…) glisses dans une archive ne sont jamais copies dans le jeu.
const fs = require('fs'), path = require('path');
const IN = require('./install');
const { exists, plain, safeId, subDirs, listRel, dirSize, DANGER } = IN;

const ARCHIVE = /\.(zip|rar|7z)$/i;
const COMMON = { fonts: 'Polices', driver: 'Modèles de pilotes', gui: 'Icônes d\'applis', texture: 'Textures communes', objects3D: 'Objets 3D', weather: 'Météos', showroom: 'Salles d\'exposition' };
const commonKey = n => Object.keys(COMMON).find(k => k.toLowerCase() === String(n).toLowerCase());
const files = d => { try { return fs.readdirSync(d, { withFileTypes: true }).filter(e => e.isFile()).map(e => e.name); } catch (e) { return []; } };
const hasKn5 = d => files(d).some(f => /\.kn5$/i.test(f));
const readText = f => { try { return fs.readFileSync(f, 'utf8'); } catch (e) { return ''; } };

function isSkin(dir) {
  const f = files(dir).map(x => x.toLowerCase());
  return f.includes('ui_skin.json') || f.some(x => /^livery\.(png|jpg)$/.test(x)) || (f.some(x => /^preview\.(png|jpg|jpeg)$/.test(x)) && f.some(x => /\.dds$/.test(x)));
}
// appli posee sans son dossier apps
function appKind(dir) {
  const n = path.basename(dir).toLowerCase(), f = files(dir).map(x => x.toLowerCase());
  if (f.includes('manifest.ini') && f.includes(n + '.lua')) return 'lua';
  if (f.includes(n + '.py') && /def\s+acMain\s*\(/.test(readText(path.join(dir, files(dir).find(x => x.toLowerCase() === n + '.py'))))) return 'python';
  return null;
}
// enleve du dossier d'attente les programmes et les liens ; renvoie leurs noms
function strip(dir, keep, acc) {
  acc = acc || [];
  let ents; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return acc; }
  for (const e of ents) {
    const p = path.join(dir, e.name);
    if (e.isSymbolicLink() || (!e.isDirectory() && DANGER.test(e.name) && !(keep && keep.test(e.name)))) { fs.unlinkSync(p); acc.push(e.name); } else if (e.isDirectory()) strip(p, keep, acc);
  }
  return acc;
}

// ---------------------------------------------------------------- voitures installees : noms des textures de leurs livrees
let INDEX = null;
async function carIndex(acRoot) {
  if (INDEX && INDEX.root === acRoot && Date.now() - INDEX.at < 10 * 60000) return INDEX;
  const root = path.join(acRoot, 'content', 'cars'), cars = {}, freq = {};
  const list = async d => { try { return await fs.promises.readdir(d, { withFileTypes: true }); } catch (e) { return []; } };
  for (const c of await list(root)) {
    if (!c.isDirectory()) continue;
    const names = new Set();
    // trois livrees suffisent : elles remplacent presque toutes les memes textures
    for (const s of (await list(path.join(root, c.name, 'skins'))).filter(x => x.isDirectory()).slice(0, 3))
      for (const f of await list(path.join(root, c.name, 'skins', s.name))) if (/\.dds$/i.test(f.name)) names.add(f.name.toLowerCase());
    cars[c.name] = names;
    for (const n of names) freq[n] = (freq[n] || 0) + 1;
  }
  return (INDEX = { root: acRoot, at: Date.now(), cars, freq });
}
// voitures les plus probables pour une livree : textures en commun, les noms rares comptent plus
function guessCars(dir, index) {
  const mine = files(dir).filter(f => /\.dds$/i.test(f)).map(f => f.toLowerCase());
  if (!mine.length || !index) return [];
  const w = n => 1 / (index.freq[n] || 1), total = mine.reduce((a, n) => a + w(n), 0);
  return Object.entries(index.cars).map(([id, names]) => { const hit = mine.filter(n => names.has(n)); return { id, n: hit.length, score: hit.reduce((a, n) => a + w(n), 0) / total }; })
    .filter(x => x.n && x.score >= 0.1).sort((a, b) => b.score - a.score || b.n - a.n || a.id.localeCompare(b.id)).slice(0, 5).map(x => x.id);
}

// ---------------------------------------------------------------- analyse
// index : resultat de carIndex (facultatif) ; needIndex est vrai quand il aiderait a trouver la voiture d'une livree
function analyze(stage, acRoot, index) {
  if (!acRoot) throw new Error('Dossier d\'Assetto Corsa introuvable');
  const base = IN.analyze(stage, acRoot);
  const carsDir = path.join(acRoot, 'content', 'cars');
  const installed = new Map(subDirs(carsDir).map(n => [n.toLowerCase(), n]));
  const items = [], extras = new Set();
  let needIndex = false, patch = false;
  const add = it => { items.push(Object.assign({ name: it.id }, it)); };
  const carName = id => IN.readName(path.join(carsDir, id, 'ui', 'ui_car.json'), 'name') || id;

  // 1. ce que install.js connait
  const taken = new Set();
  for (const it of base.items) {
    if (it.type !== 'cspcfg') taken.add(it.src);
    if (it.type !== 'car' || hasKn5(it.src)) { add(it); continue; }
    // physique ou fichiers seuls : jamais une voiture entiere
    taken.delete(it.src);
  }
  const packs = base.items.filter(i => i.type === 'pure' || i.pack).map(i => i.src);
  const inCar = new Set(base.items.filter(i => i.type === 'car' && hasKn5(i.src)).map(i => i.id.toLowerCase()));

  // 2. le reste
  const addSkin = (dir, car) => {
    const id = path.basename(dir);
    if (!plain(id)) return;
    let guess = [], guessed = false;
    const known = car && (installed.get(car.toLowerCase()) || (inCar.has(car.toLowerCase()) ? car : null));
    if (!known && !car) {
      if (!index) needIndex = true;
      guess = guessCars(dir, index); guessed = guess.length > 0;
    }
    const to = known || guess[0] || null;
    add({ type: 'skin', id, name: IN.readName(path.join(dir, 'ui_skin.json'), 'skinname') || id, src: dir, car: to, carName: to ? carName(to) : null, wanted: car || null, guess, guessed,
      mode: to ? 'new' : car ? 'needsBase' : 'needsCar', base: car || null, exists: !!to && exists(path.join(carsDir, to, 'skins', id)) });
  };
  const addApp = (dir, lang) => {
    const id = path.basename(dir);
    if (!safeId(id)) return;
    const names = listRel(dir);
    add({ type: 'app', id, lang, src: dir, dest: path.join('apps', lang, id), mode: 'merge', native: names.some(f => /\.(dll|pyd)$/i.test(f)), exists: exists(path.join(acRoot, 'apps', lang, id)) });
  };
  const walk = (dir, depth) => {
    const name = path.basename(dir), low = name.toLowerCase(), parent = path.basename(path.dirname(dir)).toLowerCase();
    if (packs.includes(dir)) {
      for (const d of subDirs(dir)) if (/^content$/i.test(d)) walk(path.join(dir, d), depth + 1);
      return;
    }
    if (taken.has(dir)) return;
    if (depth > 0) {
      if (low === 'extension') {
        if (exists(path.join(path.dirname(dir), 'dwrite.dll')) || listRel(dir).some(f => /\.dll$/i.test(f))) { patch = true; return; }
        // les configs de circuit (config\tracks\*.ini) sont deja proposees une par une
        const rels = listRel(dir).filter(r => !/^config[\\/]tracks[\\/][^\\/]+\.ini$/i.test(r) && !DANGER.test(r));
        if (rels.length) add({ type: 'files', id: 'extension', name: 'Réglages CSP (' + rels.length + ' fichier' + (rels.length > 1 ? 's' : '') + ')', src: dir, dest: 'extension', rels, mode: 'merge', exists: rels.some(r => exists(path.join(acRoot, 'extension', r))) });
        return;
      }
      if (low === 'apps') {
        for (const lang of subDirs(dir)) {
          if (!/^(lua|python)$/i.test(lang)) continue;
          for (const a of subDirs(path.join(dir, lang))) addApp(path.join(dir, lang, a), lang.toLowerCase());
        }
        return;
      }
      if (parent === 'content' && commonKey(low)) {
        const k = commonKey(low), rels = listRel(dir).filter(r => !DANGER.test(r));
        if (rels.length) add({ type: 'files', id: k, name: COMMON[k], src: dir, dest: path.join('content', k), rels, mode: 'merge', exists: rels.some(r => exists(path.join(acRoot, 'content', k, r))) });
        return;
      }
      if (low === 'system' || low === 'launcher') { if (!(low === 'system' && base.items.some(i => i.type === 'filter' && i.src.startsWith(dir + path.sep)))) extras.add(name); return; }
      if (isSkin(dir)) {
        const up = path.basename(path.dirname(path.dirname(dir)));
        const car = parent === 'skins' && (installed.has(up.toLowerCase()) || path.basename(path.dirname(path.dirname(path.dirname(dir)))).toLowerCase() === 'cars') ? up : installed.has(parent) ? parent : null;
        addSkin(dir, car); return;
      }
      const kind = appKind(dir);
      if (kind) { addApp(dir, kind); return; }
      // complement de voiture : cars\<voiture>\ sans le modele, ou dossier avec seulement data.acd ou des sons
      const physics = files(dir).some(f => /^data\.acd$/i.test(f)) || exists(path.join(dir, 'data', 'car.ini')) || exists(path.join(dir, 'sfx', 'GUIDs.txt'));
      if (safeId(name) && (parent === 'cars' || physics) && low !== 'skins') {
        const rels = listRel(dir).filter(r => !/^skins[\\/]/i.test(r) && !DANGER.test(r));
        const id = installed.get(low);
        if (rels.length && (id || parent === 'cars' || physics)) add({ type: 'carext', id: id || name, name: 'Complément pour ' + (id ? carName(id) : name), src: dir, dest: path.join('content', 'cars', id || name), rels,
          mode: id ? 'merge' : 'needsBase', base: name, exists: !!id && rels.some(r => exists(path.join(carsDir, id, r))) });
        const sk = subDirs(dir).find(d => /^skins$/i.test(d));
        if (sk) walk(path.join(dir, sk), depth + 1);
        return;
      }
    }
    if (depth < 8) for (const d of subDirs(dir)) walk(path.join(dir, d), depth + 1);
  };
  walk(stage, 0);

  // 3. programmes ecartes, tailles, cles, variantes d'un meme mod
  const seen = {}, refused = new Set();
  for (const it of items) {
    if (it.rels) { it.files = it.rels.length; it.size = it.rels.reduce((n, r) => n + fs.statSync(path.join(it.src, r)).size, 0); }
    else if (!fs.statSync(it.src).isFile()) {
      for (const n of strip(it.src, it.type === 'app' ? /\.(dll|js)$/i : null)) refused.add(n);
      if (it.size == null || it.type !== 'track') { const s = dirSize(it.src); it.size = s.bytes; it.files = s.n; }
    }
    if (it.type === 'car') {
      it.skins = subDirs(path.join(it.src, 'skins')).length;
      it.mySkins = it.exists ? subDirs(path.join(carsDir, it.id, 'skins')).length : 0;
    }
    const k = it.twin = it.type + ':' + (it.type === 'skin' ? (it.car || it.wanted || '') + '/' : '') + it.id.toLowerCase();
    seen[k] = (seen[k] || 0) + 1;
    it.from = path.relative(stage, it.src);
    it.key = it.type + ':' + it.from;
    // une variante (meme mod en double dans l'archive) ou une appli avec du code compile : au joueur de la cocher
    it.off = seen[k] > 1 || !!it.native;
  }
  for (const it of items) { it.variant = seen[it.twin] > 1; delete it.twin; }
  for (const f of listRel(stage)) if (DANGER.test(f) && !items.some(i => i.type === 'app' && path.join(stage, f).startsWith(i.src + path.sep))) refused.add(path.basename(f));

  const problems = [];
  const wait = items.length > 0 && items.every(i => i.mode === 'needsBase' && i.type !== 'skin');
  if (patch) problems.push('Custom Shaders Patch se met à jour depuis Content Manager : cette partie n\'est pas installée ici');
  else if (!items.length) problems.push('Rien d\'installable reconnu : ni voiture, ni circuit, ni livrée, ni appli');
  if (wait) problems.push('Il manque d\'abord : ' + Array.from(new Set(items.map(i => i.base))).slice(0, 4).join(', '));
  return { items, extras: Array.from(extras), refused: Array.from(refused), problems, ok: items.length > 0 && !wait, waitBase: wait, needIndex };
}

// archive dont les fichiers sont a la racine (une livree, une voiture sans son dossier) : on lui rend un dossier
function wrapRoot(stage, title) {
  const top = files(stage);
  if (!top.length) return;
  const car = IN.isCar(stage) || top.some(f => /^data\.acd$/i.test(f)), track = !car && IN.isTrack(stage);
  if (!car && !track && !isSkin(stage)) return;
  // une voiture doit garder son vrai nom (data.acd est lie au nom du dossier) : c'est aussi celui de ses sons
  const only = (d, re) => { const l = files(d).filter(f => re.test(f) && !/^common/i.test(f)); return l.length === 1 ? l[0].replace(re, '') : null; };
  const name = (car && only(path.join(stage, 'sfx'), /\.bank$/i)) || (track && only(stage, /\.kn5$/i)) || String(title || '').replace(ARCHIVE, '').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/[. ]+$/, '').slice(0, 100) || 'mod';
  const tmp = stage + '__';
  fs.renameSync(stage, tmp); fs.mkdirSync(stage); fs.renameSync(tmp, path.join(stage, name));
}

// analyse complete : archives rangees dans l'archive, puis voitures probables pour les livrees seules
// title : nom de l'archive, qui sert de nom quand les fichiers sont poses sans dossier
async function inspect(stage, acRoot, title) {
  wrapRoot(stage, title);
  let an = analyze(stage, acRoot);
  if (!an.items.length) {
    const inner = listRel(stage).filter(f => ARCHIVE.test(f)).slice(0, 20);
    let last = null, opened = 0;
    for (const f of inner) {
      const p = path.join(stage, f);
      try { await IN.extract(p, p.replace(ARCHIVE, '')); fs.unlinkSync(p); opened++; } catch (e) { last = e; }
    }
    if (inner.length && !opened) throw last;
    if (opened) an = analyze(stage, acRoot);
    if (last) an.problems.push(last.message);
  }
  if (an.needIndex) { const extra = an.problems; an = analyze(stage, acRoot, await carIndex(acRoot)); an.problems = Array.from(new Set(an.problems.concat(extra))); }
  return an;
}

// ---------------------------------------------------------------- installation
// opts : { cle: { car: voiture choisie pour une livree, skins: livrees de l'archive a ajouter } }
function install(an, acRoot, pick, source, opts) {
  if (!acRoot) throw new Error('Dossier d\'Assetto Corsa introuvable');
  const want = new Set(pick || []), done = [], errors = [];
  opts = opts || {};
  // les voitures d'abord : une livree ou un complement du meme depot peut aller dessus
  const list = an.items.filter(i => want.has(i.key)).sort((a, b) => (b.type === 'car') - (a.type === 'car'));
  for (const it of list) {
    const o = opts[it.key] || {};
    try {
      if (it.type === 'car') done.push(IN.putCar(it, acRoot, source, !(it.exists && o.skins !== true) ));
      else if (it.type === 'skin') done.push(putSkin(it, acRoot, o.car || it.car, source));
      else if (it.type === 'carext' || it.type === 'app' || it.type === 'files') done.push(putFiles(it, acRoot, source));
      else if (it.mode === 'needsBase') throw new Error('installe d\'abord « ' + it.base + ' »');
      else done.push(...IN.install({ ok: true, problems: [], items: [it] }, acRoot, null, source));
    } catch (e) {
      errors.push(it.name + ' : ' + (/^E(PERM|BUSY|ACCES)$/.test(e.code || '') ? 'fichier utilisé par un autre programme. Ferme Assetto Corsa et Content Manager, puis réessaie' : e.code === 'ENOSPC' ? 'plus de place sur le disque' : e.message));
    }
  }
  INDEX = null; // voitures ou livrees en plus : les noms de textures seront relus
  if (!done.length) throw new Error(errors[0] || 'Coche au moins un élément');
  return { done, errors };
}
function putSkin(it, acRoot, car, source) {
  if (!car) throw new Error('choisis sa voiture');
  const dir = path.join(acRoot, 'content', 'cars', car);
  if (!safeId(car) || !exists(dir)) throw new Error('voiture « ' + car + ' » pas installée');
  const to = path.join(dir, 'skins', it.id);
  let backup = null;
  if (exists(to)) { backup = path.join('_ac_paddock_sauvegardes', 'skins', car + '__' + it.id + '__' + IN.stamp()); IN.copyDir(to, path.join(acRoot, backup)); }
  try { IN.copyDir(it.src, to); } catch (e) { IN.rmrf(to); if (backup) IN.copyDir(path.join(acRoot, backup), to); throw e; }
  return { type: 'skin', id: it.id, car, name: it.name, at: Date.now(), backup, source: source || null };
}
function putFiles(it, acRoot, source) {
  if (!IN.DEPOT_DEST.test(it.dest)) throw new Error('destination inconnue');
  if (it.type === 'carext' && !exists(path.join(acRoot, it.dest))) throw new Error('installe d\'abord la voiture « ' + it.base + ' »');
  const backup = path.join('_ac_paddock_sauvegardes', it.type === 'app' ? 'apps' : it.type === 'carext' ? 'voitures' : 'fichiers', it.id + '__' + IN.stamp());
  const rels = it.rels && new Set(it.rels);
  const r = IN.mergeInto(it.src, path.join(acRoot, it.dest), path.join(acRoot, backup), rels ? rel => rels.has(rel) : null);
  return { type: it.type, id: it.id, name: it.name, lang: it.lang, at: Date.now(), mode: 'merge', dest: it.dest, files: r.files, backup: r.replaced.length ? backup : null, source: source || null };
}

// chemin d'un fichier depose, morceau par morceau : null s'il sort du dossier ou n'est pas un nom Windows
function relPath(p) {
  const parts = String(p || '').split(/[\\/]+/).filter(Boolean);
  return parts.length && parts.length < 30 && parts.every(plain) ? path.join(...parts) : null;
}

module.exports = { analyze, inspect, install, relPath, carIndex, guessCars, ARCHIVE };
