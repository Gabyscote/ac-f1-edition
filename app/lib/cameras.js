'use strict';
// Cameras par type de voiture (essai, rien de coupe ni d'installe au depart). A cote du profil de volant : data/volant.json, profils.<categorie>.camera.
// - tv : l'appli en jeu AC_Paddock_Cameras remplace la vue capot. Elle ne s'active que dans la partie en cours du launcher (partie.ini + f1e_partie.ini).
// - poursuite, casque, gouttes : quelques cles de CSP, posees au lancement et remises a la fermeture du jeu (va-et-vient.js).
// Tout porte un nom propre au launcher : les fichiers d'origine (Cameras_Auto, auto-par-voiture) installes a la main ne sont jamais touches.
const fs = require('fs');
const path = require('path');
const U = require('./util');
const Game = require('./game');
const { fichierPartie } = require('./partage');
const { valeur, pareil } = require('./volant');

const SOURCES = path.join(__dirname, '..', 'extras', 'cameras');
const TV = { nom: 'AC_Paddock_Cameras', dans: ['apps', 'lua'], fichiers: ['manifest.ini', 'AC_Paddock_Cameras.lua'] };
const POURSUITE = { nom: 'ac-paddock', dans: ['extension', 'lua', 'chaser-camera'], fichiers: ['manifest.ini', 'camera.lua'] };
const OPTIONS = ['tv', 'poursuite', 'casque', 'gouttes'];
const GOUTTES = 0.6;
// type de camera connu d'avance ; les autres categories (anciennes, course) melangent les formes : l'appli regarde la voiture
const TYPES = { f1: 'formule', f2: 'formule', f3: 'formule', f4: 'formule', indy: 'formule', sf: 'formule', fe: 'formule', classic: 'formule', mono: 'formule',
  HYPERCAR: 'proto', LMP2: 'proto', LMP3: 'proto', GT3: 'gt', gt: 'gt', road: 'route' };

function nettoyer(c) { // null : rien de demande
  const o = {};
  for (const k of OPTIONS) if (c && c[k] === true) o[k] = true;
  return Object.keys(o).length ? o : null;
}
// valeurs voulues par fichier de CSP ; txt : texte actuel du fichier
const VOULU = {
  chaser_camera: c => (c.poursuite ? [['BASIC', 'ENABLED', '1'], ['BASIC', 'IMPLEMENTATION', POURSUITE.nom]] : []),
  neck: c => (c.casque ? [['HELMET', 'SHOW', '1']] : []),
  rain_fx: (c, txt) => { // valeur absente = 1 dans CSP, deja plus fort que ce qu'on demande
    const v = valeur(txt, 'SCREEN_DROPS', 'INTENSITY_MULT');
    return c.gouttes && v != null && v !== '' && +v < GOUTTES ? [['SCREEN_DROPS', 'INTENSITY_MULT', String(GOUTTES)]] : [];
  },
};
const changements = (nom, txt, c) => VOULU[nom](c, txt).map(([sect, key, partie]) => ({ sect, key, base: valeur(txt, sect, key), partie })).filter(x => !pareil(x.base, x.partie));

// ---- etat du moteur
let O = null; // { data, docsAc: () => dossier, acRoot: () => dossier }
const fichier = () => path.join(O.data, 'volant.json');
const lire = () => Object.assign({ profils: {} }, U.readJson(fichier(), {}));
const noter = (cat, etat, casque) => U.writeJson(fichier(), Object.assign(lire(), { derniereCamera: Object.assign({ at: Date.now(), cat, etat }, casque ? { casque } : {}) }));
const csp = nom => path.join(O.docsAc() || '', 'cfg', 'extension', nom + '.ini');
const cible = m => path.join(O.acRoot() || '', ...m.dans, m.nom);
const partieTv = () => path.join(cible(TV), 'partie.ini');
const VV = Object.fromEntries(Object.keys(VOULU).map(nom => [nom, require('./va-et-vient').creer({ nom: 'Caméras (' + nom + ')', trace: () => path.join(O.data, 'camera_' + nom + '_partie.json'),
  remplace: t => noter(t.cat, 'remplace') })]));
const tous = f => Object.entries(VV).forEach(([nom, v]) => f(v, nom));
const essai = VV.neck.essai;
const cspLa = () => U.exists(path.join(O.acRoot() || '', 'extension'));

function installer(m) {
  const dst = cible(m);
  fs.mkdirSync(dst, { recursive: true });
  for (const f of m.fichiers) {
    const src = fs.readFileSync(path.join(SOURCES, m.nom, f)), out = path.join(dst, f);
    if (!U.exists(out) || !fs.readFileSync(out).equals(src)) fs.writeFileSync(out, src);
  }
}
// Casque : CSP ne le dessine que pour les pilotes 3D de sa liste (extension/config/data_helmets.ini, une section par groupe de modeles).
// Rend le nom du pilote s'il n'y est pas ; null si tout va bien ou si on ne peut pas le savoir (donnees de la voiture chiffrees).
function piloteSansCasque(car, skin) {
  const dir = path.join(O.acRoot() || '', 'content', 'cars', String(car || '')), liste = path.join(O.acRoot() || '', 'extension', 'config', 'data_helmets.ini');
  if (!car || !U.exists(liste)) return null;
  const nom = (f, sect) => (U.exists(f) ? valeur(fs.readFileSync(f, 'latin1'), sect, 'NAME') : null);
  const pilote = (skin && nom(path.join(dir, 'skins', String(skin), 'ext_config.ini'), 'DRIVER3D_MODEL')) || nom(path.join(dir, 'extension', 'ext_config.ini'), 'DRIVER3D_MODEL') || nom(path.join(dir, 'data', 'driver3d.ini'), 'MODEL');
  if (!pilote) return null;
  const connus = (fs.readFileSync(liste, 'latin1').match(/^\[[^\]]+\]/gm) || []).flatMap(l => l.slice(1, -1).split(',').map(x => x.trim().toLowerCase()));
  return connus.length && !connus.includes(pilote.trim().toLowerCase()) ? pilote.trim() : null;
}
function ranger() { // valeurs du joueur remises, TV Pod en veille
  tous(v => v.nettoyer());
  fs.rmSync(partieTv(), { force: true });
}

// Appele par le volant au debut d'une partie, jeu ferme, categorie connue. Ne bloque jamais un lancement.
function debut(cat, voiture) { // voiture : { car, skin }
  if (!O) return;
  essai(() => {
    ranger();
    const c = nettoyer((lire().profils[cat] || {}).camera);
    if (!c) return noter(cat, 'habituel');
    if (!cspLa()) return noter(cat, 'csp');
    let etat = 'applique';
    if (c.tv) {
      installer(TV);
      // le STAMP lie ce fichier a cette partie : reste d'une autre course, il est ignore
      const p = fichierPartie(O.acRoot()), stamp = U.exists(p) && (/^STAMP=(\d+)/m.exec(fs.readFileSync(p, 'utf8')) || [])[1];
      if (stamp) fs.writeFileSync(partieTv(), ['TV=1', 'TYPE=' + (TYPES[cat] || ''), 'STAMP=' + stamp, ''].join('\r\n'), 'utf8');
      else etat = 'appli';
    }
    if (c.poursuite) installer(POURSUITE);
    tous((v, nom) => { const f = csp(nom); v.poser(f, changements(nom, U.exists(f) ? v.habituel(f) : '', c), { cat }); });
    noter(cat, etat, c.casque && voiture ? essai(() => piloteSansCasque(voiture.car, voiture.skin)) : null);
  });
}
function init(o) { O = o; }

// ---- page « Volant et caméras »
function vue() {
  const d = lire(), lu = nom => { const f = csp(nom); return U.exists(f) ? VV[nom].habituel(f) : ''; };
  return { csp: cspLa(), dernier: d.derniereCamera || null, profils: Object.fromEntries(Object.entries(d.profils).filter(([, p]) => p.camera).map(([k, p]) => [k, p.camera])),
    types: TYPES, installe: [TV, POURSUITE].some(m => U.exists(cible(m))),
    neck: valeur(lu('neck'), 'BASIC', 'ENABLED') === '1', gouttes: valeur(lu('rain_fx'), 'SCREEN_DROPS', 'INTENSITY_MULT') };
}
function enregistrer(cats, camera) {
  const ids = require('./v2/course-perso').GROUPS.map(x => x.id);
  if (!Array.isArray(cats) || !cats.length || cats.some(c => !ids.includes(c))) throw new Error('Catégorie inconnue');
  const d = lire(), c = nettoyer(camera);
  for (const cat of cats) {
    const p = Object.assign({}, d.profils[cat]);
    if (c) p.camera = c; else delete p.camera;
    if (Object.keys(p).length) d.profils[cat] = p; else delete d.profils[cat];
  }
  U.writeJson(fichier(), d);
  return vue();
}
// Fin de l'essai : reglages de CSP remis, fichiers du launcher retires du jeu, choix oublies
function retirer() {
  if (Game.isAcRunning()) throw new Error('Ferme d\'abord Assetto Corsa.');
  ranger();
  for (const m of [TV, POURSUITE]) fs.rmSync(cible(m), { recursive: true, force: true });
  const d = lire();
  for (const [cat, p] of Object.entries(d.profils)) { delete p.camera; if (!Object.keys(p).length) delete d.profils[cat]; }
  delete d.derniereCamera;
  U.writeJson(fichier(), d);
  return vue();
}

const veille = () => essai(() => { if (!Game.isAcRunning()) fs.rmSync(partieTv(), { force: true }); });
// lancement abandonne dans le launcher
function annuler() { if (O) { tous(v => v.annuler()); veille(); } }
// au demarrage du launcher : range une partie finie sans lui
function demarrage() { if (O) { tous(v => v.demarrage()); veille(); } }

module.exports = { init, debut, annuler, demarrage, vue, enregistrer, retirer, nettoyer, changements, TYPES };
