'use strict';
// Noms affiches : beaucoup de mods s'appellent comme leur dossier (« Alfa romeo_2019_S2 ») et repetent l'annee de la saison.
// Seul l'affichage change : le jeu et les sauvegardes utilisent l'identifiant du dossier.
const MARQUES = [[/\balfa ?romeo\b/i, 'Alfa Romeo'], [/\baston ?martin\b/i, 'Aston Martin'], [/\bred ?bull\b/i, 'Red Bull'], [/\btoro ?rosso\b/i, 'Toro Rosso'], [/\bracing ?point\b/i, 'Racing Point'],
  [/\bforce ?india\b/i, 'Force India'], [/\bmclaren\b/i, 'McLaren'], [/\balpha ?tauri\b/i, 'AlphaTauri'], [/\bhonda\b/i, 'Honda'], [/\brss\b/i, 'RSS'], [/\bvrc\b/i, 'VRC']];
const VERSION = / [Ss]\d+(?= |$)/; // « S2 » : version du mod, pas de la voiture
const majuscule = s => s.replace(/(^| )([a-zà-ÿ])/g, (m, a, b) => a + b.toUpperCase());

// nom sans tirets bas, marque bien ecrite ; un nom deja propre n'est pas touche
function net(nom) {
  const n = String(nom || '').trim();
  if (!n.includes('_') && n !== n.toLowerCase()) return n;
  let s = majuscule(n.replace(/_+/g, ' ').replace(/([a-z])(GP)\b/g, '$1 $2').replace(/\s+/g, ' ').trim());
  for (const [re, b] of MARQUES) s = s.replace(re, b);
  return s;
}
const voiture = nom => { const s = net(nom); return s === String(nom || '').trim() ? s : s.replace(VERSION, ''); };

// tout le contenu : si deux voitures portent alors le meme nom, la version du mod les distingue
function contenu(content) {
  const cars = Object.values((content && content.cars) || {}), brut = new Map(cars.map(c => [c, net(c.name)])), pris = new Map();
  for (const c of cars) c.name = voiture(c.name);
  for (const c of cars) pris.set(c.name, (pris.get(c.name) || 0) + 1);
  for (const c of cars) { const v = VERSION.exec(brut.get(c)); if (v && brut.get(c) !== c.name && pris.get(c.name) > 1) c.name += ' (' + v[0].trim() + ')'; }
  return content;
}

// « F1 2019 — Formula Hybrid 2019 » : l'annee est deja dite devant
function saison(debut, nom) {
  const an = (/\b(19|20)\d\d$/.exec(String(debut)) || [])[0], court = an ? String(nom || '').replace(new RegExp('[ _]' + an + '$'), '') : nom;
  return debut + ' — ' + court;
}
function titre(t) { const m = /^((?:F1 )?(?:19|20)\d\d) — (.+)$/.exec(String(t || '')); return m ? saison(m[1], m[2]) : t; }
// resume de partie : « F1 2019 — Formula Hybrid 2019 · manche 3/10 »
function resume(t) { return String(t || '').split(' · ').map(titre).join(' · '); }

module.exports = { resume, voiture, contenu, saison, titre };
