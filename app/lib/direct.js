'use strict';
// Lancement direct d'Assetto Corsa, sans Content Manager : fait ce que Content Manager faisait autour d'acs.exe.
// Pure et CSP n'ont besoin de rien : CSP se charge avec acs.exe et lit la meteo dans race.ini.
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const U = require('./util');
const Steam = require('./steam');

const APPID = '244210';
const OUVERTURE = 45000; // jeu toujours pas la : il ne s'ouvrira pas
const TROP_COURT = 20000; // ferme plus vite que ca sans resultat : plantage au chargement
const RELANCES = 5;

const raceIni = docsAc => path.join(docsAc, 'cfg', 'race.ini');

// Sans ce fichier, acs.exe se ferme et demande a Steam d'ouvrir le launcher officiel. Content Manager le laisse aussi en place.
function preparer(acRoot) {
  const exe = path.join(acRoot, 'acs.exe'), id = path.join(acRoot, 'steam_appid.txt');
  if (!U.exists(exe)) throw new Error('acs.exe introuvable dans ' + acRoot);
  if (!U.exists(id)) fs.writeFileSync(id, APPID, 'utf8');
}
// un Python installe sur le PC ne doit pas se meler a celui du jeu
function environnement(env) {
  const e = Object.assign({}, env);
  for (const k of Object.keys(e)) if (/^PYTHON(HOME|PATH|OPTIMIZE)$/i.test(k)) delete e[k];
  return e;
}
function ouvrir(acRoot) {
  preparer(acRoot);
  const p = cp.spawn(path.join(acRoot, 'acs.exe'), [], { cwd: acRoot, env: environnement(process.env), detached: true, stdio: 'ignore', windowsHide: false });
  p.on('error', e => console.error('Lancement direct', e.message)); // le suivi verra que le jeu n'est pas la
  p.unref();
}

function ecrireCourse(docsAc, iniText) {
  const f = raceIni(docsAc);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  try { if (U.exists(f)) fs.copyFileSync(f, f + '.f1e_backup'); } catch (e) { /* tant pis */ }
  fs.writeFileSync(f, iniText, 'utf8');
}
// le jeu se ferme parfois pour etre rouvert aussitot : il le note dans race.ini
function veutRelancer(docsAc) {
  const V = require('./volant'), f = raceIni(docsAc);
  try {
    const txt = fs.readFileSync(f, 'latin1');
    if (V.valeur(txt, 'RESTART', 'ACTIVE') !== '1') return false;
    fs.writeFileSync(f, V.poser(txt, 'RESTART', 'ACTIVE', 0), 'latin1');
    return true;
  } catch (e) { return false; }
}
// le jeu enregistre les replays sans extension ; Content Manager ajoutait .acreplay (« cr » : replay provisoire, a laisser)
function nommerReplays(docsAc, depuis) {
  const d = path.join(docsAc, 'replay');
  let noms = []; try { noms = fs.readdirSync(d); } catch (e) { return; }
  for (const n of noms) {
    if (n.toLowerCase() === 'cr' || /\.(acreplay|f1e_tmp)$/i.test(n)) continue;
    const f = path.join(d, n), but = f + '.acreplay';
    try { const st = fs.statSync(f); if (st.isFile() && st.mtimeMs >= depuis && !U.exists(but)) fs.renameSync(f, but); } catch (e) { console.error('Replay', e.message); }
  }
}

/*
 suivre({ acRoot, docsAc, repli, photo }, io) : ouvre le jeu et le suit jusqu'a sa fermeture.
 repli : lance la meme course par Content Manager (null s'il n'est pas installe)
 photo : seance photo ; un plantage est deja gere par la file des photos, on ne la rejoue pas
 Rend 'fini', 'repli', 'echec' ou 'annule'. io.running : reponse exacte (tasklist).
*/
async function suivre(o, io) {
  io = Object.assign({ ouvrir, sleep: ms => new Promise(r => setTimeout(r, ms)), now: Date.now, pas: 1500 }, io);
  const jeton = Steam.jeton(), annule = () => Steam.jeton() !== jeton; // annulation, ou autre lancement
  const debut = io.now();
  const rate = async () => {
    if (o.repli) {
      Steam.noter('Le jeu ne s\'est pas ouvert en direct : je passe par Content Manager…'); o.repli();
      const t = io.now();
      while (!annule() && io.now() - t < 240000) { if (await io.running()) { Steam.noter(''); break; } await io.sleep(io.pas); } // message retire une fois en piste
      return 'repli';
    }
    Steam.noter('Le jeu ne s\'est pas ouvert. Vérifie le dossier Assetto Corsa dans les réglages, puis relance.', true);
    return 'echec';
  };
  for (let n = 0; ; n++) {
    const t0 = io.now();
    try { io.ouvrir(o.acRoot); } catch (e) { console.error('Lancement direct', e.message); return rate(); }
    let la = false;
    while (!(la = await io.running())) {
      if (annule()) return 'annule';
      if (io.now() - t0 >= OUVERTURE) return rate();
      await io.sleep(io.pas);
    }
    const vu = io.now();
    while (await io.running()) await io.sleep(io.pas);
    const duree = io.now() - vu;
    nommerReplays(o.docsAc, debut);
    if (annule()) return 'annule';
    if (veutRelancer(o.docsAc) && n < RELANCES) continue;
    const resultat = U.mtime(path.join(o.docsAc, 'out', 'race_out.json')) >= debut - 2000;
    return duree < TROP_COURT && !resultat && !o.photo ? rate() : 'fini';
  }
}

module.exports = { ouvrir, preparer, environnement, ecrireCourse, suivre };
