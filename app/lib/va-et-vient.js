'use strict';
// Quelques valeurs d'un fichier de reglages du jeu, posees au lancement d'une partie AC Paddock et remises a la fermeture du jeu.
// Meme principe que le retour de force (volant.js) : valeur par valeur, et ce que le joueur ou Content Manager change entre-temps est garde.
const fs = require('fs');
const path = require('path');
const U = require('./util');
const Game = require('./game');
const { valeur, section, poserTout, remettre } = require('./volant');

const PAS = 5000;
const ATTENTE = 10 * 60 * 1000; // jeu jamais apparu : on range tout
const REPASSES = [15000, 60000]; // Content Manager peut remettre sa propre copie du fichier juste apres le jeu

const lireIni = f => fs.readFileSync(f, 'latin1'); // latin1 : aucun caractere perdu
function ecrireIni(f, txt) {
  const tmp = f + '.f1e_tmp';
  fs.writeFileSync(tmp, txt, 'latin1');
  fs.renameSync(tmp, f);
}

// trace() : fichier { file, ch, ... } present tant que des valeurs du launcher peuvent etre dans le fichier du jeu
// avantRangement() : appele une fois le jeu ferme, avant de remettre les valeurs du joueur
// remplace(t) : appele si ces valeurs ne sont plus la quand le jeu tourne
function creer({ nom, trace, remplace, avantRangement }) {
  let suivi = null, repasses = [];
  const essai = f => { try { return f(); } catch (e) { console.error(nom, e.message); return null; } };
  const lireTrace = () => U.readJson(trace(), null);
  function arreter() {
    if (suivi) { clearInterval(suivi); suivi = null; }
    repasses.forEach(clearTimeout); repasses = [];
  }
  function ranger(fini) { // fini : derniere passe, on oublie la trace
    const t = lireTrace();
    if (!t) return;
    if (U.exists(t.file)) { const a = lireIni(t.file), b = remettre(a, t.ch); if (t.cree && !b.includes('=')) fs.unlinkSync(t.file); else if (a !== b) ecrireIni(t.file, b); }
    if (fini) fs.unlinkSync(trace());
  }
  function finir() {
    arreter();
    if (avantRangement) essai(avantRangement);
    essai(() => ranger(false));
    repasses = REPASSES.map((ms, i) => {
      const t = setTimeout(() => essai(() => {
        if (!Game.isAcRunning()) ranger(i === REPASSES.length - 1);
        else if (i === REPASSES.length - 1) suivre(); // le jeu a ete rouvert : on finira apres lui
      }), ms);
      t.unref(); return t;
    });
  }
  function suivre() {
    arreter();
    const t0 = Date.now();
    let vu = 0;
    suivi = setInterval(() => essai(() => {
      if (Game.isAcRunning()) {
        if (++vu === 2) { const t = lireTrace(); if (t && U.exists(t.file)) { const x = lireIni(t.file); if (t.ch.some(c => { const v = valeur(x, c.sect, c.key); return v !== c.partie && Number(v) !== Number(c.partie); })) remplace(t); } }
        return;
      }
      if (vu >= 2 || Date.now() - t0 > ATTENTE) finir();
      else vu = 0;
    }), PAS);
    suivi.unref();
  }
  return {
    essai,
    // avant un lancement : le fichier retrouve les valeurs du joueur
    nettoyer() { arreter(); ranger(true); },
    poser(file, ch, info) {
      if (!ch.length) return;
      const cree = !U.exists(file); // fichier absent : cree pour la partie, retire apres
      const avant = cree ? '' : lireIni(file);
      ch = ch.map(c => (section(avant, c.sect) ? c : Object.assign({ neuve: true }, c)));
      U.writeJson(trace(), Object.assign({ file, at: Date.now(), ch }, cree ? { cree } : null, info)); // avant le fichier du jeu : une coupure ici se repare au prochain demarrage
      if (cree) fs.mkdirSync(path.dirname(file), { recursive: true });
      ecrireIni(file, poserTout(avant, ch));
      suivre();
    },
    // texte du fichier avec les valeurs du joueur, meme pendant une partie
    habituel(file) { const t = lireTrace(); return t && t.file === file ? remettre(lireIni(file), t.ch) : lireIni(file); },
    // lancement abandonne dans le launcher
    annuler() { essai(() => { if (U.exists(trace()) && !Game.isAcRunning()) finir(); }); },
    // au demarrage du launcher : range une partie finie sans lui
    demarrage() { essai(() => { if (U.exists(trace())) { if (Game.isAcRunning()) suivre(); else finir(); } }); },
  };
}

module.exports = { creer };
