'use strict';
// Profil de volant par categorie. Le retour de force est lu par le jeu dans Documents\Assetto Corsa\cfg\controls.ini, fichier commun avec
// Content Manager : on n'y change que quelques valeurs au lancement d'une partie AC Paddock, et on les remet a la fermeture du jeu.
// Valeur par valeur (jamais le fichier entier) : ce que le joueur ou Content Manager change pendant ce temps est garde.
// Le joueur peut partir de reglages conseilles pour son volant (donnees/volants.js) au lieu des siens : memes regles, controls.ini redevient le sien apres.
// data/volant.json : { materiel, profils: { <categorie>: { ffb: {...}, parVolant: { <volant>: {...} } } }, dernier } ; ffb : ecarts avec son propre
// reglage, parVolant : ecarts avec les reglages conseilles. Separes : revenir a son reglage retrouve aussi ses ecarts. un profil peut porter d'autres reglages a cote de « ffb » (cameras).
const fs = require('fs');
const http = require('http');
const path = require('path');
const U = require('./util');
const Game = require('./game');
const VOLANTS = require('./donnees/volants');

// effets : valeurs absolues en %, comme dans Content Manager ; absent du profil = reglage habituel du joueur
const EFFETS = [
  { id: 'curbs', sect: 'FF_ENHANCEMENT', key: 'CURBS', def: 0.4 },
  { id: 'road', sect: 'FF_ENHANCEMENT', key: 'ROAD', def: 0.5 },
  { id: 'slips', sect: 'FF_ENHANCEMENT', key: 'SLIPS', def: 0 },
  { id: 'abs', sect: 'FF_ENHANCEMENT', key: 'ABS', def: 0.25 },
];
const FORCE = { min: 50, max: 150 }; // en % du reglage habituel
const EFFET_MAX = 200;
const GAIN_MAX = 3; // limite de Content Manager
const ATTENTE = 10 * 60 * 1000; // jeu jamais apparu : on range tout
const REPASSES = [15000, 60000]; // Content Manager peut remettre sa propre copie du fichier juste apres le jeu

// ---- fichier ini : on touche une ligne, le reste est garde octet pour octet (latin1 : aucun caractere perdu)
const lireIni = f => fs.readFileSync(f, 'latin1');
function ecrireIni(f, txt) {
  const tmp = f + '.f1e_tmp';
  fs.writeFileSync(tmp, txt, 'latin1');
  fs.renameSync(tmp, f);
}
const echap = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); // « gaby.f1e/Retour en arriere » est aussi un nom de section
function bornes(txt, sect) { // [debut, fin] du contenu de la section
  const m = new RegExp('^[ \\t]*\\[' + echap(sect) + '\\][^\\n]*(?:\\n|$)', 'm').exec(txt);
  if (!m) return null;
  const a = m.index + m[0].length, n = txt.slice(a).search(/^[ \t]*\[/m);
  return [a, n < 0 ? txt.length : a + n];
}
const ligne = key => new RegExp('^([ \\t]*' + key + '[ \\t]*=[ \\t]*)([^;\\r\\n]*?)([ \\t]*(?:;.*)?(?:\\r?\\n|$))', 'm');
function valeur(txt, sect, key) {
  const b = bornes(txt, sect), m = b && ligne(key).exec(txt.slice(b[0], b[1]));
  return m ? m[2] : null;
}
function poser(txt, sect, key, v) { // v null : retire la ligne
  const nl = txt.includes('\r\n') ? '\r\n' : '\n', b = bornes(txt, sect);
  if (!b) return v == null ? txt : txt + (txt && !txt.endsWith('\n') ? nl : '') + nl + '[' + sect + ']' + nl + key + '=' + v + nl;
  const s = txt.slice(b[0], b[1]), re = ligne(key);
  const tete = b[0] && txt[b[0] - 1] !== '\n' ? nl : ''; // « [SECTION] » tout a la fin du fichier
  const out = re.test(s) ? s.replace(re, (_, k, avant, fin) => (v == null ? '' : k + v + fin)) : v == null ? s : tete + key + '=' + v + nl + s;
  return txt.slice(0, b[0]) + out + txt.slice(b[1]);
}
// Content Manager arrondit au centieme quand il reecrit le fichier
const pareil = (a, b) => a != null && b != null && (a === b || Math.abs(Number(a) - Number(b)) < 0.0051);

// ---- profils
const borne = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(v)));
const nombre = v => v != null && v !== '' && isFinite(+v);
function nettoyer(ffb) { // null : rien de different du reglage habituel
  const o = {};
  if (ffb && nombre(ffb.force) && borne(+ffb.force, FORCE.min, FORCE.max) !== 100) o.force = borne(+ffb.force, FORCE.min, FORCE.max);
  for (const e of EFFETS) if (ffb && nombre(ffb[e.id])) o[e.id] = borne(+ffb[e.id], 0, EFFET_MAX);
  return Object.keys(o).length ? o : null;
}
// changements a faire dans controls.ini : [{ sect, key, base, partie }] ; mat : volant dont on prend les reglages conseilles
function changements(txt, ffb, mat) {
  const out = [], f = nettoyer(ffb) || {};
  const ajoute = (sect, key, v) => { const base = valeur(txt, sect, key); if (!pareil(base, v)) out.push(Object.assign({ sect, key, base, partie: v }, bornes(txt, sect) ? {} : { neuve: true })); };
  if (f.force || mat) {
    const lu = valeur(txt, 'STEER', 'FF_GAIN'), g = lu != null && lu !== '' && isFinite(+lu) ? +lu : 1; // gain negatif = volant inverse
    const g0 = mat ? mat.jeu.force / 100 : Math.abs(g), max = Math.max(GAIN_MAX, g0);
    ajoute('STEER', 'FF_GAIN', ((g < 0 ? -1 : 1) * Math.min(max, g0 * (f.force || 100) / 100)).toFixed(2));
  }
  for (const e of EFFETS) { const v = f[e.id] != null ? f[e.id] : mat ? mat.jeu.effets[e.id] : null; if (v != null) ajoute(e.sect, e.key, (v / 100).toFixed(2)); }
  if (mat) {
    ajoute('STEER', 'FILTER_FF', (mat.jeu.filtre / 100).toFixed(2));
    ajoute('FF_TWEAKS', 'MIN_FF', (mat.jeu.min / 100).toFixed(2));
    ajoute('FF_ENHANCEMENT_2', 'UNDERSTEER', mat.jeu.sousVirage ? '1' : '0');
  }
  return out;
}
const poserTout = (txt, ch) => ch.reduce((t, c) => poser(t, c.sect, c.key, c.partie), txt);
// remet la valeur d'avant, sauf si elle a ete changee entre-temps ; c.neuve : section ajoutee par le launcher, retiree si elle est vide
const remettre = (txt, ch) => ch.reduce((t, c) => {
  if (!pareil(valeur(t, c.sect, c.key), c.partie)) return t;
  const r = poser(t, c.sect, c.key, c.base), b = c.neuve && bornes(r, c.sect);
  return b && !r.slice(b[0], b[1]).trim() ? r.replace(new RegExp('(?:^|\\r?\\n)[ \\t]*\\[' + echap(c.sect) + '\\][^\\n]*(?:\\n|$)'), '') : r;
}, txt);

// ---- etat du moteur
let O = null; // { data, docsAc: () => dossier, S }
let suivi = null, repasses = [];
const fichier = () => path.join(O.data, 'volant.json');
const trace = () => path.join(O.data, 'volant_partie.json'); // { file, cat, at, ch } : present = valeurs du launcher dans controls.ini
const lire = () => Object.assign({ materiel: null, profils: {}, dernier: null }, U.readJson(fichier(), {}));
const ecarts = (p, mat) => (p && (mat ? (p.parVolant || {})[mat] : p.ffb)) || null;
const controls = () => path.join(O.docsAc() || '', 'cfg', 'controls.ini');
const CP = () => require('./v2/course-perso'); // au moment de l'appel : course-perso charge ce fichier
const TOUCHES = () => require('./touches'); // touches de la categorie et de la voiture : meme fichier, meme moment
const CAM = () => require('./cameras'); // meme profil, meme moment ; cameras.js charge ce fichier

function groupes() { // categorie de chaque voiture installee
  const cars = (O.S.content || {}).cars || {}, idx = CP().groupIndex(O.S);
  return id => (cars[id] ? CP().groupOf(cars[id], idx) : null);
}
function noter(dernier) { U.writeJson(fichier(), Object.assign(lire(), { dernier: Object.assign({ at: Date.now() }, dernier) })); }

function arreterSuivi() {
  if (suivi) { clearInterval(suivi); suivi = null; }
  repasses.forEach(clearTimeout); repasses = [];
}
function ranger(fini) { // fini : derniere passe, on oublie la trace
  const t = U.readJson(trace(), null);
  if (!t) return;
  if (U.exists(t.file)) { const a = lireIni(t.file), b = remettre(a, t.ch); if (a !== b) ecrireIni(t.file, b); }
  if (fini) fs.unlinkSync(trace());
}
const essai = f => { try { return f(); } catch (e) { console.error('Volant', e.message); return null; } };

// Debut d'une partie AC Paddock ; o : { car, cat } (cat : categorie connue du mode, sinon celle de la voiture). Ne bloque jamais un lancement.
function debut(o) {
  if (!O) return;
  essai(() => {
    if (Game.isAcRunning()) return;
    arreterSuivi();
    ranger(true);
    const cat = o.cat || groupes()(o.car);
    CAM().debut(cat);
    const file = controls(), la = U.exists(file), txt = la ? lireIni(file) : '';
    const touches = (la && essai(() => TOUCHES().changements(txt, o.car, cat))) || [];
    const d = lire(), mat = VOLANTS.get(d.materiel), ffb = nettoyer(ecarts(d.profils[cat], mat && mat.id));
    const manette = la && (valeur(txt, 'HEADER', 'INPUT_METHOD') || 'WHEEL') !== 'WHEEL';
    const etat = !ffb && !mat ? 'habituel' : !la ? 'absent' : manette ? 'manette' : 'applique';
    const ch = (etat === 'applique' ? changements(txt, ffb, mat) : []).concat(touches);
    if (ch.length) {
      U.writeJson(trace(), { file, cat, etat, at: Date.now(), ch }); // avant le fichier du jeu : une coupure ici se repare au prochain demarrage
      ecrireIni(file, poserTout(txt, ch));
      suivre();
    }
    noter({ cat, etat, touches: touches.length ? 'applique' : null });
  });
}
// En ligne : la categorie est celle des voitures proposees par le serveur, si elles sont toutes de la meme
async function debutEnLigne(ip, port) {
  if (!O) return;
  const cars = await new Promise(ok => {
    const r = http.get({ host: ip, port, path: '/api/details', timeout: 2500 }, res => {
      let b = ''; res.setEncoding('utf8');
      res.on('data', d => { b += d; if (b.length > 2e6) r.destroy(); });
      res.on('end', () => { try { ok(JSON.parse(b).cars); } catch (e) { ok(null); } });
      res.on('close', () => ok(null));
    });
    r.on('timeout', () => r.destroy());
    r.on('error', () => ok(null));
  });
  const g = groupes(), cats = new Set((Array.isArray(cars) ? cars : []).map(g));
  const cat = cats.size === 1 ? [...cats][0] : null;
  debut({ cat: cat || 'inconnue', car: Array.isArray(cars) && new Set(cars).size === 1 ? cars[0] : null });
}

function suivre() {
  arreterSuivi();
  const t0 = Date.now();
  let vu = 0;
  suivi = setInterval(() => essai(() => {
    if (Game.isAcRunning()) {
      // un preregle de Content Manager propre a cette voiture passe devant le profil : on le dit dans la page Volant
      if (++vu === 2) { const t = U.readJson(trace(), null); if (t && U.exists(t.file)) { const x = lireIni(t.file); const autre = q => t.ch.some(c => !!c.touche === q && !pareil(valeur(x, c.sect, c.key), c.partie)), T = t.ch.some(c => c.touche);
        if (autre(false) || autre(true)) noter({ cat: t.cat, etat: autre(false) ? 'remplace' : t.etat, touches: autre(true) ? 'remplace' : T ? 'applique' : null }); } }
      return;
    }
    if (vu >= 2 || Date.now() - t0 > ATTENTE) finir();
    else vu = 0;
  }), 5000);
  suivi.unref();
}
function finir() {
  arreterSuivi();
  essai(() => ranger(false));
  repasses = REPASSES.map((ms, i) => { const t = setTimeout(() => essai(() => { if (!Game.isAcRunning()) ranger(i === REPASSES.length - 1); }), ms); t.unref(); return t; });
}
// Changement durable demande par le joueur (page Touches) : fn(texte) rend [{ sect, key, v }]. Jamais pendant une course ni son lancement.
function modifier(fn) {
  if (Game.isAcRunning()) throw new Error('Ferme d\'abord Assetto Corsa, puis change tes touches.');
  if (suivi) throw new Error('Une course est en train de se lancer. Change tes touches après.');
  const file = controls();
  if (!U.exists(file)) throw new Error('Les commandes du jeu sont introuvables. Règle une fois ton volant dans Content Manager.');
  ranger(false);
  const txt = lireIni(file), ch = fn(txt), out = ch.reduce((t, c) => poser(t, c.sect, c.key, c.v), txt);
  if (out === txt) return;
  const copie = path.join(O.data, 'controls_avant_touches.ini'); // le fichier du joueur, avant notre tout premier changement
  if (!U.exists(copie)) fs.copyFileSync(file, copie);
  const t = U.readJson(trace(), null), pris = new Set(ch.map(c => c.sect));
  if (t) U.writeJson(trace(), Object.assign(t, { ch: t.ch.filter(c => !pris.has(c.sect)) })); // la course d'avant ne remet plus ces touches
  ecrireIni(file, out);
}
// commandes du joueur, sans ce qu'une course en cours y a pose ; '' si le fichier manque
function duJoueur() {
  if (!O) return '';
  const file = controls();
  if (!U.exists(file)) return '';
  const t = U.readJson(trace(), null);
  return t && t.file === file ? remettre(lireIni(file), t.ch) : lireIni(file);
}
// lancement abandonne dans le launcher
function annuler() { CAM().annuler(); if (O && U.exists(trace()) && !Game.isAcRunning()) finir(); }
// au demarrage du launcher : range une partie finie sans lui
function demarrage() { CAM().demarrage(); if (U.exists(trace())) { if (Game.isAcRunning()) suivre(); else finir(); } }
function init(o) { O = o; }

// ---- page « Volant »
function habituel() { // reglage du joueur, meme pendant une partie
  if (!U.exists(controls())) return { ok: false, raison: 'absent' };
  const txt = duJoueur();
  const pct = (sect, key, def) => { const v = valeur(txt, sect, key); return Math.round(Math.abs(v != null && v !== '' && isFinite(+v) ? +v : def) * 100); };
  const joy = valeur(txt, 'STEER', 'JOY');
  const lock = Math.round(+valeur(txt, 'STEER', 'LOCK'));
  return { ok: true, volant: (valeur(txt, 'HEADER', 'INPUT_METHOD') || 'WHEEL') === 'WHEEL', nom: (joy >= 0 && joy != null && valeur(txt, 'CONTROLLERS', 'CON' + joy)) || '',
    rotation: lock > 0 ? lock : 900, min: pct('FF_TWEAKS', 'MIN_FF', 0.05), filtre: pct('STEER', 'FILTER_FF', 0), sousVirage: /^(1|true)$/i.test(valeur(txt, 'FF_ENHANCEMENT_2', 'UNDERSTEER') || ''),
    force: pct('STEER', 'FF_GAIN', 1), effets: Object.fromEntries(EFFETS.map(e => [e.id, pct(e.sect, e.key, e.def)])) };
}
function vue() {
  const d = lire(), g = groupes(), n = {}, h = habituel(), mat = VOLANTS.get(d.materiel), vu = VOLANTS.reconnaitre(h.nom);
  for (const id of Object.keys((O.S.content || {}).cars || {})) { const c = g(id); n[c] = (n[c] || 0) + 1; }
  return { habituel: h, materiel: mat && mat.id, reconnu: vu && vu.id,
    volants: VOLANTS.VOLANTS.map(v => ({ id: v.id, marque: v.marque, nom: v.nom, source: v.source, jeu: v.jeu,
      pilote: { nom: v.pilote.nom, lignes: v.pilote.lignes.map(([k, x]) => [k, x === VOLANTS.ROTATION ? (h.rotation || 900) + '°' : x]) } })),
    limites: { force: FORCE, effet: EFFET_MAX, gain: GAIN_MAX * 100 }, dernier: d.dernier,
    categories: CP().GROUPS.filter(x => n[x.id] || d.profils[x.id]).map(x => ({ id: x.id, label: x.label, color: x.color, cars: n[x.id] || 0, ffb: ecarts(d.profils[x.id], mat && mat.id) })) };
}
// volant dont on prend les reglages conseilles ; null : le reglage du joueur, comme avant
function choisir(id) {
  if (id && !VOLANTS.get(id)) throw new Error('Volant inconnu');
  U.writeJson(fichier(), Object.assign(lire(), { materiel: id || null }));
  return vue();
}
// mat : volant choisi au moment du geste (le choix a pu changer entre-temps)
function enregistrer(cat, ffb, mat) {
  if (mat && !VOLANTS.get(mat)) throw new Error('Volant inconnu');
  if (!CP().GROUPS.some(x => x.id === cat)) throw new Error('Catégorie inconnue');
  const d = lire(), p = Object.assign({}, d.profils[cat]), f = nettoyer(ffb);
  if (mat) {
    p.parVolant = Object.assign({}, p.parVolant);
    if (f) p.parVolant[mat] = f; else delete p.parVolant[mat];
    if (!Object.keys(p.parVolant).length) delete p.parVolant;
  } else if (f) p.ffb = f; else delete p.ffb;
  if (Object.keys(p).length) d.profils[cat] = p; else delete d.profils[cat];
  U.writeJson(fichier(), d);
  return vue();
}

module.exports = { groupes, modifier, duJoueur, dernier: () => lire().dernier, section: bornes, init, debut, debutEnLigne, annuler, demarrage, vue, choisir, enregistrer, valeur, pareil, poser, changements, poserTout, remettre, nettoyer };
