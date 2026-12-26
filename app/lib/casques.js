'use strict';
// Les casques du joueur, ranges dans ses livrees : <livree>/casques/<nom>/<fichier>.dds, plus celui que porte une livree (a sa racine).
// Celui qu'il choisit est pose sur une copie de la livree au moment de courir : aucune livree n'est modifiee ni dupliquee a la main.
const fs = require('fs');
const path = require('path');
const U = require('./util');
const C = require('./content');
const Liv = require('./liveries');
const SR = require('./showroom');

const skinDir = (acRoot, car, skin) => path.join(acRoot, 'content', 'cars', car, 'skins', skin);
const readExt = dir => { try { return fs.readFileSync(path.join(dir, 'ext_config.ini'), 'latin1'); } catch (e) { return ''; } };

// Les sections [DRIVER3D_…] d'ext_config.ini remplacent le pilote 3D de la voiture, et donc le modele du casque.
function splitExt(text) {
  const rest = [], pilote = [];
  let on = false;
  for (const l of String(text).split(/\r?\n/)) {
    const m = l.match(/^\s*\[([^\]]+)\]/);
    if (m) on = /^DRIVER3D/i.test(m[1]);
    (on ? pilote : rest).push(l);
  }
  const p = pilote.join('\r\n').trim();
  return { rest: rest.join('\r\n').trim(), pilote: p, model: (p.match(/\[DRIVER3D_MODEL\][^[]*?^\s*NAME\s*=\s*([^\s;]+)/im) || [])[1] || '' };
}
function withPilote(text, pilote) { return [splitExt(text).rest, pilote].filter(Boolean).join('\r\n\r\n') + '\r\n'; }

// Fichiers de casque reellement visibles sur une livree : avec un pilote 3D remplace, l'ancien casque de la voiture ne se voit plus
function visible(acRoot, car, skin) {
  const dir = skinDir(acRoot, car, skin), files = Object.keys(Liv.helmetFilesOfSkin(acRoot, car, skin)), x = splitExt(readExt(dir));
  let fams = files;
  if (x.model && files.length) {
    let idx = {}; try { idx = SR.driverIndex(acRoot); } catch (e) { /* modeles illisibles */ }
    const own = files.filter(f => [].concat(idx[f] || []).some(k => k.toLowerCase() === x.model.toLowerCase() + '.kn5'));
    if (own.length) fams = own;
  }
  return { fams, pilote: x.pilote };
}

// Ce que la voiture sait porter : { famille: sections du pilote 3D a utiliser }, releve sur ses livrees (les tiennes d'abord)
function wearable(acRoot, car, isMine) {
  const out = {};
  const skins = Object.values(car.skins || {}).filter(s => !s.generated).sort((a, b) => isMine(b.id) - isMine(a.id));
  for (const s of skins) { const v = visible(acRoot, car.id, s.id); for (const f of v.fams) if (out[f] == null) out[f] = v.pilote; }
  return out;
}

const nice = s => { const t = String(s).replace(/[_-]+/g, ' ').trim(); return t.charAt(0).toUpperCase() + t.slice(1); };

// Casques ranges dans les dossiers « casques » : le meme nom dans plusieurs livrees est le meme casque (la copie la plus recente)
function stored(acRoot, playerSkins) {
  const out = new Map();
  for (const x of playerSkins) {
    const root = path.join(skinDir(acRoot, x.car, x.skin), 'casques');
    for (const nom of U.listDirs(root)) for (const f of U.listFiles(path.join(root, nom))) {
      if (!C.isHelmetFile(f)) continue;
      const src = path.join(root, nom, f), famille = f.toLowerCase(), k = famille + '|' + nom.toLowerCase(), at = U.mtime(src), old = out.get(k);
      if (!old || at > old.at) out.set(k, { nom: nice(nom), famille, src, at });
    }
  }
  return [...out.values()].sort((a, b) => a.nom.localeCompare(b.nom));
}

// Tous ses casques. worn : ceux que portent ses livrees (Liv.findPlayerHelmets), ajoutes quand ils ne sont ranges nulle part
async function list(acRoot, content, playerSkins, worn) {
  const named = stored(acRoot, playerSkins), seen = new Set(), out = [];
  const add = (x, h) => { const k = x.famille + '|' + h; if (h && seen.has(k)) return; seen.add(k); out.push({ nom: x.nom, famille: x.famille, src: x.src }); };
  for (const x of named) add(x, await Liv.fingerprint(x.src));
  for (const [famille, l] of Object.entries(worn || {})) for (const x of l) {
    if (!visible(acRoot, x.car, x.skin).fams.includes(famille)) continue;
    add({ nom: (content.cars[x.car] || {}).name || x.car, famille, src: x.src }, x.hash);
  }
  Liv.savePrints();
  return out;
}

// Le casque choisi ; s'il a ete range ailleurs depuis, on le retrouve a son nom
function resolve(acRoot, playerSkins, choix) {
  if (!choix || !choix.famille || !choix.src) return null;
  if (U.exists(choix.src)) return choix;
  const x = stored(acRoot, playerSkins).find(s => s.famille === choix.famille && s.nom === choix.nom);
  return x ? { nom: x.nom, famille: x.famille, src: x.src } : null;
}

// Pose le casque sur une copie de la livree ; renvoie son nom, ou null s'il n'y a rien a changer (deja dessus, ou voiture qui ne sait pas le porter)
function wear(o) {
  // o = { acRoot, car (contenu), skin, choix, isMine }
  const base = visible(o.acRoot, o.car.id, o.skin), dir = skinDir(o.acRoot, o.car.id, o.skin), fam = o.choix.famille;
  if (base.fams.includes(fam) && path.dirname(path.resolve(o.choix.src)) === path.resolve(dir)) return null; // elle le porte deja
  let pilote = null;
  if (!base.fams.includes(fam)) {
    pilote = wearable(o.acRoot, o.car, o.isMine)[fam];
    if (pilote == null) return null;
  }
  const ui = U.readJsonLoose(path.join(dir, 'ui_skin.json')) || {};
  return Liv.makeSkin({ acRoot: o.acRoot, car: o.car.id, base: o.skin, id: 'casque_' + o.skin.replace(/^zz_f1e_/i, ''), ui, keepNumber: true,
    helmetFiles: { [fam]: o.choix.src }, ext: pilote == null ? null : withPilote(readExt(dir), pilote) });
}

module.exports = { splitExt, withPilote, visible, wearable, stored, list, resolve, wear };
