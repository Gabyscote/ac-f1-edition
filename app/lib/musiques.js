'use strict';
// Musiques posees par le joueur dans <data>/musique : elles restent sur son PC (dossier jamais publie). Sans elles, la musique d'origine.
//   avant-course.mp3   presentation d'avant-course ; musique.json { "grille": s } dit a quel instant du morceau la grille de depart doit tomber
//   fin-de-course.mp3  classement final, en jeu puis dans le launcher
const fs = require('fs'), path = require('path');
const NOMS = ['avant-course', 'fin-de-course'], TYPES = ['.mp3', '.ogg', '.wav', '.m4a'];
function fichier(data, nom) {
  if (!NOMS.includes(nom)) return null;
  for (const t of TYPES) { const f = path.join(data, 'musique', nom + t); if (fs.existsSync(f)) return f; }
  return null;
}
function reglage(data) { try { return JSON.parse(fs.readFileSync(path.join(data, 'musique', 'musique.json'), 'utf8')) || {}; } catch (e) { return {}; } }
// musique de la presentation : la tienne, sinon celle du launcher (la grille y arrive a 60 s)
function avant(data) { return fichier(data, 'avant-course') ? { url: '/musique-perso/avant-course', grille: Math.max(0, +reglage(data).grille || 0) } : { url: 'presentation/musique.mp3', grille: 60 }; }
const fin = data => fichier(data, 'fin-de-course') ? '/musique-perso/fin-de-course' : null;
// pour l'appli en jeu (writeAiConfig) : fichier et volume, 0 a 100, suivant le reglage de la musique
const jeu = (data, st) => ({ musiqueFin: fichier(data, 'fin-de-course'), musiqueVol: Math.min(100, Math.round((st.musicVol == null ? 35 : st.musicVol) * 1.6)) });
module.exports = { fichier, avant, fin, jeu };
