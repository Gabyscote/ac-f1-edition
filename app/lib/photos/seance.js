'use strict';
// Seance de photos : un seul lancement du jeu pour plusieurs voitures, chacune avec ses livrees.
// Le jeu (assets/F1E_Rendu/seance.lua) ecrit des images brutes dans un dossier temporaire ; l'atelier les assemble au fur et a mesure.
// L'ancienne photo d'une livree n'est remplacee qu'une fois la nouvelle terminee.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const U = require('../util');
const Decor = require('./decor');
const Atelier = require('./atelier');

const VERSION = 10;          // id.json : photo detouree, fond dessine par le launcher
const QUALITE = 1;           // livrees en pleine definition et pneus charges ; une photo sans ce numero reste affichee mais compte a refaire
const MAX_VOITURES = 12, MAX_LIVREES = 40, MAX_TOTAL = 150;
const BLOQUE = 90000;        // jeu ouvert mais plus aucune photo depuis ce delai : il est fige
const DEMARRE = 240000;      // le jeu ne s'est jamais ouvert

const FAUX_DEPART = 30000;   // jeu referme aussitot (Steam pas encore pret) : aucune voiture n'est en cause, on recommence une fois

let cur = null, fauxDeparts = 0;
const echecs = new Map();    // voiture + reglages -> { n: echecs seule, max: voitures par lancement }

// Livrees qui peuvent partager une meme voiture de la grille : le jeu lit ext_config.ini (casque, pilote 3D, pneus) une seule fois, au chargement
function reglages(dossierLivree) {
  let t = '';
  try { t = fs.readFileSync(path.join(dossierLivree, 'ext_config.ini'), 'latin1'); } catch (e) { return '-'; }
  t = t.split(/\r?\n/).map(l => l.replace(/;.*$/, '').replace(/\s+/g, ' ').replace(/ ?= ?/, '=').trim()).filter(Boolean).join('\n');
  return t ? crypto.createHash('md5').update(t).digest('hex') : '-';
}
const cleDe = v => v.car + '|' + v.cfg;

// prochaines voitures a photographier : [{ car, cfg, items }] ; max : places sur la grille
function plan(voitures, dossierLivree, max) {
  const out = [];
  let total = 0, place = Math.min(max, MAX_VOITURES);
  for (const v of voitures) {
    const groupes = new Map();
    for (const it of v.items) { const k = reglages(dossierLivree(v.car, it.skin)); if (!groupes.has(k)) groupes.set(k, []); groupes.get(k).push(it); }
    for (const [cfg, items] of groupes) {
      const e = echecs.get(v.car + '|' + cfg) || { n: 0, max: MAX_VOITURES };
      if (e.n >= 2) continue; // n'a pas marche deux fois, meme seule
      if (out.length && e.max <= out.length) continue;
      place = Math.min(place, e.max);
      for (let i = 0; i < items.length && out.length < place && total < MAX_TOTAL; i += MAX_LIVREES) {
        const part = items.slice(i, i + MAX_LIVREES).slice(0, MAX_TOTAL - total);
        out.push({ car: v.car, cfg, items: part }); total += part.length;
      }
      if (out.length >= place || total >= MAX_TOTAL) return out;
    }
  }
  return out;
}

/* o : { joueur : voiture du joueur, jamais photographiee ; acRoot, dataDir, dirOf(car, skin), voitures: [{ car, cfg, items: [{ skin, renderSkin, bandes, sig }] }], reglage, essai : ne touche pas aux apercus des livrees ; rendre() : remet les reglages du jeu, une fois ferme ; figee : lumiere du filtre figee } */
function preparer(o) {
  if (cur) throw new Error('Une séance de photos est déjà en cours');
  const src = path.join(__dirname, '..', '..', 'assets', 'F1E_Rendu'), app = path.join(o.acRoot, 'apps', 'lua', 'F1E_Rendu');
  fs.mkdirSync(app, { recursive: true });
  for (const f of fs.readdirSync(src)) fs.copyFileSync(path.join(src, f), path.join(app, f));
  const brut = fs.mkdtempSync(path.join(os.tmpdir(), 'f1e_photos_'));
  let n = 0;
  const livrees = [];
  let plein = '';
  const voitures = o.voitures.map((v, i) => ({ car: v.car, livrees: v.items.map(it => {
    const dossier = path.join(brut, String(n++));
    fs.mkdirSync(dossier);
    if (it === v.items[0]) plein = path.join(dossier, 'plein.png'); // image commune a toutes les livrees de la voiture
    livrees.push({ plein, car: v.car, skin: it.skin, bandes: it.bandes, sig: it.sig, place: i, dossier, etat: 'attente' });
    return Object.assign({ skin: it.renderSkin || it.skin, dossier }, it.essai || {});
  }) }));
  const studio = path.join(o.acRoot, 'content', 'showroom', 'at_previews', 'at_previews.kn5');
  const job = path.join(app, 'job2.json');
  fs.writeFileSync(job, JSON.stringify(Object.assign({ expire: Math.floor(Date.now() / 1000) + 600, dossier: brut, joueur: o.joueur, studio: fs.existsSync(studio) ? studio : '', voitures }, o.reglage || {})));
  cur = { o, brut, job, livrees, voitures: o.voitures, debut: Date.now(), bouge: Date.now(), ouvert: false, faites: 0 };
}

const mtimeMs = f => { try { return fs.statSync(f).mtimeMs; } catch (e) { return 0; } };

async function assembler(s, l) {
  const { o } = s, info = U.readJson(path.join(l.dossier, 'photo.json'), {});
  const dst = o.dirOf(l.car, l.skin), sd = path.join(o.acRoot, 'content', 'cars', l.car, 'skins', l.skin), pv = path.join(sd, 'preview.jpg');
  // l'apercu fourni avec la livree est garde une fois pour toutes : il revient si la livree change, et sa couleur sert au fond
  const nom = x => String(x).replace(/[^\w.-]/g, '_'), orig = path.join(o.dataDir, 'preview_orig', nom(l.car), nom(l.skin) + '.jpg');
  if (!o.essai && fs.existsSync(pv) && !fs.existsSync(orig)) { fs.mkdirSync(path.dirname(orig), { recursive: true }); fs.copyFileSync(pv, orig); }
  await Atelier.assembler({ src: l.dossier, dst, sol: info.sol || 0.7, plein: l.plein, figee: o.figee, decor: Decor.texte(l.bandes), vignette: path.join(dst, 'thumb.jpg'), apercu: !o.essai && fs.existsSync(sd) ? pv : '' });
  for (const f of fs.readdirSync(dst)) if (/^(000_m(_a)?\.jpg|(?!000)\d{2,3}(_m)?(_a)?\.(jpg|png)|rot\.f1v)$/.test(f)) fs.unlinkSync(path.join(dst, f)); // restes de l'ancienne photo
  const ecrire = (f, v) => fs.writeFileSync(path.join(dst, f), JSON.stringify(v));
  ecrire('meta.json', { detour: true, ms: info.ms, dist: info.dist, expo: info.expo, mesure: info.mesure, lumiere: info.lumiere });
  ecrire('status.json', { state: 'done', done: 1, total: 1 });
  ecrire('id.json', { car: l.car, skin: l.skin, v: VERSION, q: QUALITE, bands: l.bandes, fond: Decor.cle(l.bandes), sig: l.sig });
  ecrire('resized.json', { ok: true });
}

// a appeler regulierement. Renvoie null, ou le bilan une fois la seance finie : { livrees, faites, ratees, erreur, secondes }
function suivre(jeuOuvert) {
  const s = cur;
  if (!s) return null;
  if (jeuOuvert && !s.ouvert) { s.ouvert = s.bouge = Date.now(); }
  for (const l of s.livrees) {
    if (l.etat !== 'attente' || !fs.existsSync(path.join(l.dossier, 'photo.json'))) continue;
    l.etat = 'assemblage'; s.bouge = Date.now();
    assembler(s, l).then(() => { l.etat = 'faite'; s.faites++; if (s.o.faite) s.o.faite(l); }, e => { l.etat = 'ratee'; l.erreur = e.message; console.error('Photo', l.car, l.skin, e.message); });
  }
  const jeu = U.readJson(path.join(s.brut, 'seance.json'), null);
  const dit = jeu && (jeu.etat === 'fini' || jeu.etat === 'erreur');
  const reste = s.livrees.filter(l => l.etat === 'attente');
  s.bouge = Math.max(s.bouge, mtimeMs(path.join(s.brut, 'seance.json')));
  const muet = Date.now() - s.bouge > (s.ouvert ? BLOQUE : DEMARRE);
  if (jeuOuvert) {
    if (!muet) return null;
    s.fige = true; // jeu fige, ou qui refuse de se fermer : a fermer pour que la suite continue
    return { fermerJeu: true };
  }
  if (!dit && !s.ouvert && !muet) return null;
  if (s.livrees.some(l => l.etat === 'assemblage')) return null;
  cur = null;
  if (s.o.rendre) s.o.rendre();
  try { fs.unlinkSync(s.job); } catch (e) { /* deja retire */ }
  fs.rmSync(s.brut, { recursive: true, force: true });
  // qui a pose probleme ? Seulement la premiere voiture inachevee si d'autres ont marche, sinon la grille est coupee en deux
  const ratees = s.livrees.filter(l => l.etat !== 'faite');
  const faux = !s.faites && !jeu && s.ouvert && Date.now() - s.ouvert < FAUX_DEPART && fauxDeparts < 1;
  fauxDeparts = faux ? fauxDeparts + 1 : 0;
  if (ratees.length && !faux) {
    const places = [...new Set(ratees.map(l => l.place))], suspects = !s.faites ? s.voitures : dit ? places.map(p => s.voitures[p]) : [s.voitures[reste.length ? reste[0].place : places[0]]];
    for (const v of suspects) {
      const e = echecs.get(cleDe(v)) || { n: 0, max: MAX_VOITURES };
      if (s.voitures.length === 1) e.n++; else e.max = s.faites ? 1 : Math.max(1, Math.floor(s.voitures.length / 2));
      echecs.set(cleDe(v), e);
    }
  }
  return { livrees: s.livrees, faites: s.faites, ratees: ratees.length, secondes: (Date.now() - s.debut) / 1000,
    erreur: ratees.length ? (jeu && jeu.erreur) || (ratees.find(l => l.erreur) || {}).erreur || (s.fige ? 'Assetto Corsa était figé' : s.ouvert ? 'Assetto Corsa s\'est fermé avant la fin' : 'Assetto Corsa ne s\'est pas ouvert') : null };
}

// etat d'une livree de la seance en cours, pour la fenetre « Photo de cette livree »
function etat(car, skin) {
  const l = cur && cur.livrees.find(x => x.car === car && x.skin === skin);
  if (!l) return null;
  return { state: l.etat === 'attente' ? (cur.faites || fs.existsSync(path.join(cur.brut, 'seance.json')) ? 'running' : 'loading') : 'finishing', done: cur.faites, total: cur.livrees.length };
}

module.exports = { VERSION, QUALITE, MAX_VOITURES, plan, preparer, suivre, etat, reglages, oublierEchecs: () => echecs.clear(), occupe: () => !!cur, enCours: () => cur && { car: cur.voitures[0].car, cars: cur.voitures.map(v => v.car), skins: cur.livrees.map(l => l.skin), faites: cur.faites } };
