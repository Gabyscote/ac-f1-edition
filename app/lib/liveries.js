'use strict';
// Generation de livrees (skins) : pilote joueur, pilotes transferes, ecurie perso
// Les fichiers sont des liens physiques (pas de copie, pas de place perdue) ; les fichiers modifies sont ecrits a part.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const U = require('./util');
const C = require('./content');
const NUM = require('./tex/numbers');

const PREFIX = 'zz_f1e_';

function carSkinsDir(acRoot, car) { return path.join(acRoot, 'content', 'cars', car, 'skins'); }

function linkOrCopy(src, dst) {
  try { fs.linkSync(src, dst); return 'link'; } catch (e) {
    fs.copyFileSync(src, dst); return 'copy';
  }
}

function removeGenerated(dir) {
  if (!path.basename(dir).toLowerCase().startsWith(PREFIX)) throw new Error('Refus de supprimer un dossier non généré : ' + dir);
  fs.rmSync(dir, { recursive: true, force: true });
}

/*
 spec = {
   acRoot, car, base (id skin de depart), id (nouvel id sans prefixe),
   ui: {drivername, team, number, country, skinname},
   helmetFiles: { 'helmet_2019.dds': 'C:/.../Helmet_2019.dds', ... }  (nom de fichier en minuscules -> source)
   cspHelmets: { 'vrc_rhp_helmet_b_fa': '\\vrc_rhp_helmet_b_fa\\designs_1_white' }
   ext: contenu d'ext_config.ini a la place de celui de la base (autre pilote 3D) ; keepNumber: numeros deja bons, rien a repeindre
   cspFromSkinIni: objet ini d'une autre skin (casque/combinaison du pilote) ; prioritaire sur la base pour les sections casque
 }
*/
function numberKit(carDir, n) {
  if (!n || !/^\d{1,3}$/.test(n)) return null;
  const kd = path.join(carDir, 'skin_number');
  if (!U.exists(kd)) return null;
  const out = {};
  for (const f of U.listFiles(kd)) {
    const m = f.match(/^(.+?)_(\d{1,3})(_[a-z]+)?\.(dds|png|jpg)$/i);
    if (m && String(+m[2]) === String(+n)) out[(m[1] + (m[3] || '') + '.' + m[4]).toLowerCase()] = path.join(kd, f);
  }
  return Object.keys(out).length ? out : null;
}
// Empreinte des fichiers d'une livree (textures, casque, reglages) : change des qu'un fichier est remplace, meme par un plus ancien.
// L'apercu et l'icone n'en font pas partie : le launcher les refait lui-meme.
function skinSig(dir) {
  const parts = [];
  for (const f of U.listFiles(dir).sort()) {
    if (/^(preview\.jpg|livery\.png)$/i.test(f)) continue;
    try { const st = fs.statSync(path.join(dir, f)); parts.push(f + ':' + st.size + ':' + Math.round(st.mtimeMs)); } catch (e) { /* retire entre-temps */ }
  }
  return require('crypto').createHash('md5').update(parts.join('|')).digest('hex');
}

function makeSkin(spec) {
  const dir = carSkinsDir(spec.acRoot, spec.car);
  const baseDir = path.join(dir, spec.base);
  if (!U.exists(baseDir)) throw new Error('Livrée de base introuvable : ' + spec.car + '/' + spec.base);
  const id = (PREFIX + U.slug(spec.id)).slice(0, 60);
  const dest = path.join(dir, id);

  const helmetFiles = {};
  for (const [k, v] of Object.entries(spec.helmetFiles || {})) if (v && U.exists(v)) helmetFiles[k.toLowerCase()] = v;
  // jeu de numeros fourni par la voiture (dossier « skin_number » des packs S2 : ferrari_driver_88.dds…) : le vrai numero, dans la police de la voiture
  const kit = spec.keepNumber ? null : numberKit(path.dirname(dir), String((spec.numbers && spec.numbers.newNum) || (spec.ui && spec.ui.number) || ''));
  const num = !kit && spec.numbers && spec.numbers.mate && spec.numbers.newNum && String(spec.numbers.numA) !== String(spec.numbers.newNum) ? spec.numbers : null;
  // Empreinte : si rien n'a change depuis la derniere generation, on reutilise la livree
  const stamp = JSON.stringify(Object.assign({ v: 2 }, kit ? { kit: Object.values(kit).map(f => path.basename(f) + ':' + U.mtime(f)) } : {}, { base: spec.base, baseM: skinSig(baseDir), helmets: helmetFiles, csp: spec.cspHelmets || null, cspFrom: spec.cspFromSkinIni || null,
    num: num ? { mate: num.mate, a: String(num.numA), b: String(num.numB), n: String(num.newNum) } : null, ui: spec.ui },
    spec.keepNumber ? { casque: Object.values(helmetFiles).map(f => fs.statSync(f).size + ':' + U.mtime(f)), ext: spec.ext || null } : {}));
  const stampFile = path.join(dest, 'f1e_livree.json');
  if (U.exists(stampFile)) {
    try {
      if (fs.readFileSync(stampFile, 'utf8') === stamp) {
        let rep = 0;
        try { rep = +fs.readFileSync(path.join(dest, 'f1e_numeros.txt'), 'utf8') || 0; } catch (e) { /* aucun */ }
        return { id, dir: dest, reused: true, numbers: rep ? { repainted: rep, report: [] } : null };
      }
    } catch (e) { /* on regenere */ }
  }
  if (U.exists(dest)) removeGenerated(dest);
  fs.mkdirSync(dest, { recursive: true });

  // 1) numero repeint (textures modifiees ecrites dans la nouvelle livree)
  let numbers = null;
  if (num) {
    try {
      numbers = NUM.repaintSkin({ dirA: baseDir, dirB: path.join(dir, num.mate), numA: num.numA, numB: num.numB, newNum: num.newNum, outDir: dest });
    } catch (e) { numbers = { files: {}, report: [{ error: e.message }] }; }
  }
  if (kit) {
    numbers = { files: {}, report: [{ kit: true, changed: Object.keys(kit).length }] };
    for (const [lf, src] of Object.entries(kit)) { fs.copyFileSync(src, path.join(dest, path.basename(src).replace(/_\d{1,3}(_[a-z]+)?(\.\w+)$/i, '$1$2'))); numbers.files[lf] = true; }
  }
  const painted = new Set(Object.keys((numbers && numbers.files) || {}));

  // 2) liens vers les autres fichiers (casques remplaces si besoin)
  const used = new Set();
  let links = 0, copies = 0;
  for (const f of U.listFiles(baseDir)) {
    const lf = f.toLowerCase();
    if (lf === 'ui_skin.json' || lf === 'skin.ini' || lf === 'cm_skin_for.json' || lf === 'f1e_livree.json' || painted.has(lf) || (spec.ext && lf === 'ext_config.ini')) continue;
    const src = helmetFiles[lf] || path.join(baseDir, f);
    if (helmetFiles[lf]) used.add(lf);
    (linkOrCopy(src, path.join(dest, f)) === 'link') ? links++ : copies++;
  }
  for (const [lf, src] of Object.entries(helmetFiles)) {
    if (used.has(lf) || painted.has(lf)) continue;
    const name = path.basename(src).toLowerCase() === lf ? path.basename(src) : lf;
    (linkOrCopy(src, path.join(dest, name)) === 'link') ? links++ : copies++;
  }
  if (spec.ext) fs.writeFileSync(path.join(dest, 'ext_config.ini'), spec.ext, 'latin1');
  // 3) skin.ini (systeme de casques CSP)
  const baseIni = U.readIni(path.join(baseDir, 'skin.ini'));
  if (baseIni || spec.cspFromSkinIni || (spec.cspHelmets && Object.keys(spec.cspHelmets).length)) {
    const ini = JSON.parse(JSON.stringify(baseIni || {}));
    for (const [sec, kv] of Object.entries(spec.cspFromSkinIni || {})) {
      if (sec.toUpperCase() === 'CREW') continue;
      if (ini[sec] || !baseIni) ini[sec] = Object.assign({}, ini[sec] || {}, kv);
    }
    for (const [sec, val] of Object.entries(spec.cspHelmets || {})) {
      if (ini[sec] || !baseIni) ini[sec] = Object.assign({}, ini[sec] || {}, { HELMET: val });
    }
    fs.writeFileSync(path.join(dest, 'skin.ini'), U.writeIni(ini), 'utf8');
  }
  const ui = Object.assign({ skinname: spec.ui.drivername + ' — ' + (spec.ui.team || ''), priority: 0 }, spec.ui);
  fs.writeFileSync(path.join(dest, 'ui_skin.json'), JSON.stringify(ui, null, 2), 'utf8');
  fs.writeFileSync(stampFile, stamp, 'utf8');
  const repainted = numbers ? numbers.report.reduce((n, r) => n + (r.changed || 0), 0) : 0;
  if (repainted) fs.writeFileSync(path.join(dest, 'f1e_numeros.txt'), String(repainted), 'utf8');
  return { id, dir: dest, links, copies, numbers: numbers ? { repainted, report: numbers.report } : null };
}

// Fichiers casque d'une skin existante (pour donner a un pilote transfere son propre casque)
function helmetFilesOfSkin(acRoot, car, skin) {
  const dir = path.join(carSkinsDir(acRoot, car), skin);
  const out = {};
  for (const f of U.listFiles(dir)) if (C.isHelmetFile(f)) out[f.toLowerCase()] = path.join(dir, f);
  return out;
}

function skinIniOf(acRoot, car, skin) {
  const ini = U.readIni(path.join(carSkinsDir(acRoot, car), skin, 'skin.ini'));
  if (!ini) return null;
  const out = {};
  for (const [sec, kv] of Object.entries(ini)) if (kv.HELMET && sec.toUpperCase() !== 'CREW') out[sec] = kv;
  return Object.keys(out).length ? out : null;
}

// La livree du joueur a-t-elle deja son propre casque ? Oui si un de ses fichiers casque n'est celui d'aucune autre livree de la voiture :
// il a ete peint pour elle, on ne le remplace pas par le casque du profil.
function hasOwnHelmet(acRoot, car, skin, isPlayer) {
  const mine = helmetFilesOfSkin(acRoot, car.id, skin);
  const others = Object.values(car.skins || {}).filter(s => s.id !== skin && !s.generated && !isPlayer(s.id));
  return Object.entries(mine).some(([lf, src]) => {
    const size = fs.statSync(src).size, h = C.md5File(src);
    return !others.some(o => {
      const f = (o.helmets || []).find(x => x.toLowerCase() === lf); if (!f) return false;
      const p = path.join(carSkinsDir(acRoot, car.id), o.id, f);
      try { return fs.statSync(p).size === size && C.md5File(p) === h; } catch (e) { return false; }
    });
  });
}

// Empreinte d'un fichier de casque, gardee tant que le fichier ne change pas (taille et date). Lecture par morceaux :
// des centaines de textures de 40 Mo ne doivent pas bloquer le launcher.
const prints = { file: null, map: {}, dirty: false };
function openPrints(file) { if (file && prints.file !== file) { prints.file = file; prints.map = U.readJson(file, {}) || {}; prints.dirty = false; } }
function savePrints() { if (prints.file && prints.dirty) { prints.dirty = false; try { U.writeJson(prints.file, prints.map); } catch (e) { /* recalculees la prochaine fois */ } } }
const sizeOf = async f => { try { return await fs.promises.stat(f); } catch (e) { return null; } };
async function printOf(f, st) {
  const old = prints.map[f];
  if (old && old[0] === st.size && old[1] === st.mtimeMs) return old[2];
  const h = await new Promise(ok => { const m = crypto.createHash('md5'); fs.createReadStream(f, { highWaterMark: 1 << 20 }).on('data', d => m.update(d)).on('error', () => ok(null)).on('end', () => ok(m.digest('hex'))); });
  if (h) { prints.map[f] = [st.size, st.mtimeMs, h]; prints.dirty = true; }
  return h;
}

const fingerprint = async f => { const st = await sizeOf(f); return st && printOf(f, st); };

// Casques personnalises du joueur : fichiers casque de ses propres skins qui different des autres skins de la meme voiture
async function findPlayerHelmets(acRoot, content, isPlayerSkin, cacheFile) {
  openPrints(cacheFile);
  const found = {}; // famille -> [{src, car, skin, label}]
  for (const car of Object.values(content.cars)) {
    const mine = Object.values(car.skins).filter(s => !s.generated && isPlayerSkin(s));
    if (!mine.length) continue;
    const others = Object.values(car.skins).filter(s => !s.generated && !isPlayerSkin(s));
    for (const s of mine) {
      for (const f of s.helmets) {
        const lf = f.toLowerCase();
        const src = path.join(carSkinsDir(acRoot, car.id), s.id, f);
        const st = await sizeOf(src), h = st && await printOf(src, st);
        if (!h) continue;
        let same = false;
        for (const o of others.filter(o => o.helmets.some(x => x.toLowerCase() === lf)).slice(0, 4)) {
          const p = path.join(carSkinsDir(acRoot, car.id), o.id, o.helmets.find(x => x.toLowerCase() === lf)), so = await sizeOf(p);
          if (so && so.size === st.size && await printOf(p, so) === h) { same = true; break; }
        }
        if (same) continue;
        (found[lf] = found[lf] || []).push({ src, car: car.id, skin: s.id, label: car.name + ' — ' + s.id, hash: h });
      }
    }
  }
  savePrints();
  // dedoublonnage par contenu
  for (const lf of Object.keys(found)) {
    const seen = new Set();
    found[lf] = found[lf].filter(x => !seen.has(x.hash) && seen.add(x.hash));
  }
  return found;
}

// Familles de casques connues (nom de fichier) avec quelques exemples de pilotes
function helmetFamilies(content, limitPerFamily) {
  const fam = {};
  for (const car of Object.values(content.cars)) {
    for (const s of Object.values(car.skins)) {
      if (s.generated) continue;
      for (const f of s.helmets) {
        const lf = f.toLowerCase();
        const e = fam[lf] || (fam[lf] = { family: lf, count: 0, cars: new Set(), samples: [] });
        e.count++;
        e.cars.add(car.id);
        if (e.samples.length < (limitPerFamily || 400) && s.driver) e.samples.push({ car: car.id, skin: s.id, file: f, driver: s.driver, carName: car.name });
      }
    }
  }
  return Object.values(fam).map(e => Object.assign(e, { cars: Array.from(e.cars) })).sort((a, b) => b.count - a.count);
}

function listGenerated(acRoot, content) {
  const out = [];
  for (const car of Object.values(content.cars)) for (const s of Object.keys(car.skins)) if (s.toLowerCase().startsWith(PREFIX)) out.push({ car: car.id, skin: s });
  return out;
}

function cleanGenerated(acRoot, content, keep) {
  const keepSet = new Set((keep || []).map(k => k.car + '/' + k.skin));
  let n = 0;
  for (const g of listGenerated(acRoot, content)) {
    if (keepSet.has(g.car + '/' + g.skin)) continue;
    try { removeGenerated(path.join(carSkinsDir(acRoot, g.car), g.skin)); delete content.cars[g.car].skins[g.skin]; n++; } catch (e) { /* ignore */ }
  }
  return n;
}

module.exports = { fingerprint, savePrints, skinSig, hasOwnHelmet, makeSkin, helmetFilesOfSkin, skinIniOf, findPlayerHelmets, helmetFamilies, listGenerated, cleanGenerated, PREFIX };
