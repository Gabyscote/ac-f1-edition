'use strict';
// Donnees de la presentation d'avant-course (ui/js/composants/presentation.js) : nom du championnat, trace du circuit, pneus, grille, texte du commentateur.
// Tout vient du circuit installe et de la partie ; une information inconnue n'est pas affichee, jamais inventee.
const fs = require('fs');
const path = require('path');
const U = require('./util');
const CI = require('./donnees/circuits');
const GOMMES = require('./donnees/gommes');
const Modes = require('./modes');
const Tours = require('./tours');
const SER = require('./donnees/series');
const MARQUES = require('./donnees/marques');
const Commentaire = require('./commentaire');

const POINTS = 420; // points du trace envoyes a l'interface

// ---------- circuit ----------
// trajectoire des IA (ai/fast_lane.ai, version 7) : entete de 4 entiers, puis x, y, z, distance, numero pour chaque point
function lireLigne(fichier) {
  let b; try { b = fs.readFileSync(fichier); } catch (e) { return null; }
  if (b.length < 16) return null;
  const n = b.readInt32LE(4);
  if (b.readInt32LE(0) !== 7 || n < 50 || b.length < 16 + n * 20) return null;
  const P = [];
  for (let i = 0; i < n; i++) { const o = 16 + i * 20; P.push([b.readFloatLE(o), b.readFloatLE(o + 4), b.readFloatLE(o + 8)]); }
  return P.every(p => p.every(isFinite)) ? P : null;
}
// points regulierement espaces sur la boucle ; long = longueur en metres
function reguliers(P, n) {
  const d = [0]; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; d.push(d[i] + Math.hypot(b[0] - a[0], b[2] - a[2])); }
  const long = d[P.length], pts = [];
  for (let k = 0, i = 0; k < n; k++) {
    const at = k / n * long; while (d[i + 1] < at) i++;
    const a = P[i], b = P[(i + 1) % P.length], f = (at - d[i]) / Math.max(1e-6, d[i + 1] - d[i]);
    pts.push(a.map((v, j) => v + (b[j] - v) * f));
  }
  return { pts, long };
}
// virages marques du trace, dans l'ordre du tour, quand le circuit ne les nomme pas ; sans numero : le compte officiel ne se lit pas dans le trace
function virages(P) {
  const n = 1200, { pts, long } = reguliers(P, n), r = Math.max(1, Math.round(9 / (long / n))), at = i => pts[(i + n) % n];
  const cap = pts.map((p, i) => { const a = at(i - r), b = at(i + r); return Math.atan2(b[0] - a[0], b[2] - a[2]); });
  const tourne = cap.map((c, i) => { const d = cap[(i + 1) % n] - c; return Math.atan2(Math.sin(d), Math.cos(d)); }), seuil = long / n / 420; // rayon de moins de 420 m
  const debut = Math.max(0, tourne.findIndex(x => Math.abs(x) < seuil)), out = [];
  let v = null;
  const ferme = () => { if (v) out.push(v); v = null; };
  for (let k = 0; k < n; k++) {
    const i = (debut + k) % n, x = tourne[i];
    if (Math.abs(x) < seuil) { ferme(); continue; }
    if (v && Math.sign(x) !== Math.sign(v.total)) ferme();
    if (!v) v = { total: 0, max: 0, s: 0 };
    v.total += x; if (Math.abs(x) > v.max) { v.max = Math.abs(x); v.s = i / n; }
  }
  ferme();
  return out.filter(x => Math.abs(x.total) > 0.35).sort((a, b) => a.s - b.s).map(x => ({ n: '', s: x.s }));
}
function drs(dossier) {
  const ini = U.readIni(path.join(dossier, 'data', 'drs_zones.ini')) || {};
  return Object.keys(ini).filter(k => /^ZONE_\d+$/i.test(k)).map(k => [parseFloat(ini[k].START), parseFloat(ini[k].END)]).filter(z => z.every(x => x >= 0 && x <= 1));
}
function ligneDroite(pts, long) { // plus longue portion presque droite, en metres
  const n = pts.length; let max = 0, l = 0;
  for (let i = 0; i < 2 * n; i++) {
    const a = pts[i % n], b = pts[(i + 1) % n], c = pts[(i + 2) % n], x = Math.atan2(b[0] - a[0], b[2] - a[2]), y = Math.atan2(c[0] - b[0], c[2] - b[2]);
    l = Math.abs(Math.atan2(Math.sin(y - x), Math.cos(y - x))) < 0.02 ? l + 1 : 0; max = Math.max(max, Math.min(l, n));
  }
  return max * long / n;
}
const km = (m, n = 3) => (m / 1000).toFixed(n).replace('.', ',');
function circuit(acRoot, r, lay) {
  const dossier = path.join(acRoot, 'content', 'tracks', r.track, r.layout || ''), P = lireLigne(path.join(dossier, 'ai', 'fast_lane.ai')), inf = CI.circuit(r.event) || {};
  const out = { name: r.name || (lay && lay.name) || r.track, geo: inf.lat != null ? { lat: inf.lat, lon: inf.lon } : (lay && lay.geo) || null, pts: null, infos: [] };
  if (!P) return out;
  const { pts, long } = reguliers(P, POINTS), y = pts.map(p => p[1]);
  const noms = Tours.readTurns(acRoot, r.track, r.layout).filter(t => t.turn != null || !/straight|ligne droite|gerade|rettilineo|recta|pits?\b/i.test(t.name || ''))
    .map(t => ({ n: t.turn != null ? t.turn : t.name.replace(/\s+(corner|curve|kurve|turn)$/i, ''), s: (t.in + ((t.out - t.in + 1) % 1) / 2) % 1 }));
  return Object.assign(out, { pts: pts.map(p => p.map(v => Math.round(v * 10) / 10)), long, denivele: Math.max(...y) - Math.min(...y), droite: ligneDroite(pts, long), drs: drs(dossier), virages: noms.length > 3 ? noms : virages(P) });
}

// ---------- pneus ----------
const ROLES = { SOFT: ['Tendre', 'Le plus rapide', '#ff3636'], MEDIUM: ['Médium', 'Le compromis', '#ffd21f'], HARD: ['Dur', 'Le plus endurant', '#f4f5f7'], INTER: ['Inter', 'Piste humide', '#2fc46b'], WET: ['Pluie', 'Grosse pluie', '#3f8cff'] };
const PLUIE = { nom: ROLES.WET[0], role: ROLES.WET[1], gomme: '', couleur: ROLES.WET[2], relief: 2 };
const VIEUX = { H: ['Dur', '#ff8a1f'], M: ['Médium', '#f4f5f7'], S: ['Tendre', '#ffd21f'], SS: ['Super tendre', '#ff3636'], US: ['Ultra tendre', '#b04dff'], HS: ['Hyper tendre', '#ff8ac6'] };
function pneus(year, event) {
  const g = GOMMES.gommes(year, event);
  if (!g) return { pneus: [], gammes: [] };
  const l = g.liste, neuf = /^C\d$/.test(l[0]); // de la plus dure a la plus tendre ; C1 a C6 depuis 2019
  const secs = l.map((x, i) => { const r = neuf ? ROLES[['HARD', 'MEDIUM', 'SOFT'][i]] : null, v = VIEUX[x] || [x, '#f4f5f7']; return { nom: r ? r[0] : v[0], role: r ? r[1] : ['Le plus endurant', l.length > 2 ? 'Le compromis' : 'Le plus rapide', 'Le plus rapide'][i], gomme: neuf ? x : '', couleur: r ? r[2] : v[1] }; });
  const pluie = [PLUIE, { nom: ROLES.INTER[0], role: ROLES.INTER[1], gomme: '', couleur: ROLES.INTER[2], relief: 1 }];
  const toutes = neuf ? ['C6', 'C5', 'C4', 'C3', 'C2', 'C1'].slice(year >= 2025 && year < 2026 ? 0 : 1) : Object.keys(VIEUX).reverse().filter(k => l.includes(k));
  return { pneus: pluie.concat(secs.slice().reverse()), gammes: toutes.map(k => ({ nom: k, choisie: l.includes(k), couleur: (secs[l.indexOf(k)] || {}).couleur || null })) };
}

// autres championnats : les types de pneus de la serie, sans nom de gomme
function pneusSerie(cat) {
  const slick = (nom, role, couleur) => ({ nom, role, gomme: '', couleur });
  if (cat === 'FE') return [Object.assign(slick('Toutes conditions', 'Sec et pluie', '#00a3e0'), { relief: 1 })];
  if (cat === 'F2' || cat === 'F3') return [PLUIE, slick('Tendre', 'Le plus rapide', '#ff3636'), slick('Dur', 'Le plus endurant', '#f4f5f7')];
  if (cat === 'INDY') return [PLUIE, slick('Tendre', 'Le plus rapide', '#ff3636'), slick('Dur', 'Le plus endurant', '#c9ccd4')];
  return [PLUIE, slick('Slick', 'Piste sèche', '#ffd21f')];
}

// ---------- tout ----------
// remontee de grille : du fond vers la pole, deux voitures par ligne (trois quand le plateau est grand), la mieux placee a droite
function lignes(g) {
  const par = g.length > 26 ? 3 : 2, out = [];
  for (let i = Math.floor((g.length - 1) / par) * par; i >= 0; i -= par) out.push(g.slice(i, i + par).map((x, k) => i + k).reverse());
  return out;
}
// ta meilleure place de chrono et les secteurs du circuit, d'apres tes tours notes en jeu ; cat : categorie des tours
function mesTours(tours, r, cat) {
  const ici = (tours || []).filter(x => x.track === r.track && (x.layout || '') === (r.layout || '')), ms = Math.min(...ici.filter(x => x.best && (x.cat === cat || !x.cat && cat === 'f1')).map(x => x.best)), sp = ici.map(x => x.splits).find(x => x && x.length === 2);
  return { ms: isFinite(ms) ? ms : null, secteurs: sp };
}
const texteChrono = ms => Math.floor(ms / 60000) + ':' + (ms % 60000 / 1000).toFixed(3).padStart(6, '0');
function infos(ci, titre, lignes, avecDrs) {
  ci.infos = [{ titre, lignes: lignes.filter(Boolean) }];
  if (ci.pts) ci.infos.push({ titre: ci.name, lignes: [ci.denivele >= 1 && ['Dénivelé', Math.round(ci.denivele), 'm'], ['Plus longue ligne droite', Math.round(ci.droite), 'm'], ci.virages.some(v => typeof v.n === 'number') && ['Virages', Math.max(...ci.virages.map(v => +v.n || 0))], ci.drs.length && avecDrs && ['Zones DRS', ci.drs.length]].filter(Boolean) });
  if (!avecDrs) ci.drs = [];
}
function complet(p) { p.lignes = lignes(p.grille); p.voix = Commentaire.textes(p); return p; }
const { photo } = require('./photogrille');
// La presentation montre la course : elle n'a lieu qu'avant elle. S'il reste des essais ou des qualifs, elle est jouee plus tard, avec la vraie
// grille (ordre : numeros des voitures dans le jeu, envoyes par garage.lua ; voir grilleenjeu.js).
const PLUS_TARD = { plusTard: true };
const parOrdre = (ordre, l) => { const vus = new Set(ordre.filter(i => l[i])); return [...vus].map(i => l[i]).concat(l.filter((x, i) => !vus.has(i))); };
const disposition = (content, r) => ((content.tracks[r.track] || {}).layouts || {})[r.layout || ''];

// ctx, acRoot : ceux du serveur ; tours : seances notees en jeu (tours.js), pour ton record et les secteurs du circuit
function donnees(ctx, acRoot, save, tours, { ordre, data } = {}) {
  if (!save.season) return null;
  const copie = JSON.parse(JSON.stringify(save)), ns = Modes.nextStep(copie); // preparer une course change la partie : on travaille sur une copie
  if (!ns) return null;
  if (ns.step === 'qualif') return PLUS_TARD;
  const lance = ordre && save.pending && save.pending.entries, ev = lance ? save.pending : Modes.prepareEvent(ctx, copie);
  if (!lance && ev.sessions.some(x => x.type !== 'R')) return PLUS_TARD;
  const s = copie.season, cat = s.level || 'F1', sd = SER.get(cat) || {}, f1 = cat === 'F1' || cat === 'F1X', r = s.calendar[ns.roundIdx], c = CI.circuit(r.event) || {};
  const lay = disposition(ctx.content, r), ci = circuit(acRoot, r, lay), course = ev.sessions.find(x => x.type === 'R'), saison = save.type !== 'quick';
  const { ms, secteurs } = mesTours(tours, r, cat.toLowerCase()); if (secteurs) ci.secteurs = secteurs;
  const m = ci.long || (lay && lay.length) || (r.km || c.km || 0) * 1000, manche = saison ? r.round || ns.roundIdx + 1 : null;
  infos(ci, manche ? 'Manche ' + manche : r.gp, [m && ['Longueur du tour', km(m), 'km'], course && ['Nombre de tours', course.laps], m && course && ['Distance de la course', km(m * course.laps, 1), 'km'], ms && ['Ton record', texteChrono(ms)]], f1 ? s.year >= 2011 && s.year < 2026 : !!sd.drs);
  const grille = s.calendar[ns.roundIdx].gridUsed, par = {};
  ev.entries.forEach(e => { par[e.id] = e; });
  const liste = lance ? parOrdre(ordre, ev.entries) : (grille || ev.entries.map(e => e.id)).map(id => par[id]).filter(Boolean);
  const fabricant = MARQUES.fabricant(cat, s.year), g = f1 || cat === 'CLASSIC' ? pneus(s.year, r.event) : { pneus: pneusSerie(cat), gammes: [] };
  g.pneus = g.pneus.map(p => Object.assign({ marque: fabricant }, p));
  return complet(Object.assign({
    marque: MARQUES.nom(cat), fabricant, titrePneus: f1 ? 'Pneus du Grand Prix' : 'Pneus de la course', serie: (f1 ? 'Saison' : sd.title || cat) + ' ' + s.year, gp: r.gp, annee: s.year, manche, pays: r.country || c.country || '',
    seance: ns.step === 'sprint' ? 'Sprint' : 'Course', tours: course ? course.laps : 0, recordMs: ms, titreGrille: 'Grille de départ', circuit: ci,
    grille: liste.map((e, i) => ({ pos: i + 1, name: e.name, team: e.teamName || '', color: e.color || null, numero: String(e.number || ''), me: !!e.isPlayer, ...photo(data, e.model, e.skin, e.livree) })),
  }, g));
}
// Endurance et GT : roster = les voitures dans l'ordre de la grille ; une gomme par categorie, chez son fabricant
function enduranceDonnees({ content, acRoot, s, rd, roster, classes, hours, tours, data }) {
  const c = CI.circuit(rd.event) || {}, lay = disposition(content, rd), ci = circuit(acRoot, Object.assign({}, rd, { name: rd.trackName }), lay), an = +String(rd.date || s.year).slice(0, 4), gt = s.category === 'gt', saison = s.type !== 'quick';
  const { ms, secteurs } = mesTours(tours, rd, gt ? 'gt' : 'endurance'); if (secteurs) ci.secteurs = secteurs;
  const la = classes.filter(k => roster.some(e => e.cls === k.id)), label = {}; la.forEach(k => { label[k.id] = k; });
  const m = ci.long || (lay && lay.length) || (c.km || 0) * 1000;
  infos(ci, saison ? 'Manche ' + rd.round : rd.name, [m && ['Longueur du tour', km(m), 'km'], ['Durée de la course', String(hours).replace('.', ','), 'h'], ['Voitures', roster.length], ms && ['Ton record', texteChrono(ms)]], false);
  const P = la.map(k => ({ nom: la.length > 1 ? k.label : 'Slick', role: 'Piste sèche', gomme: '', couleur: la.length > 1 ? k.color : '#ffd21f', marque: MARQUES.fabricant(gt ? 'gt' : k.id, an) })), un = [...new Set(P.map(p => p.marque))], commun = un.length === 1 ? un[0] : '';
  return complet({
    marque: MARQUES.nom(gt ? 'gt' : 'endurance'), fabricant: commun, titrePneus: 'Pneus de la course', serie: 'Saison ' + an, gp: rd.name, annee: an, manche: saison ? rd.round : null, pays: c.country || '',
    seance: 'Course', heures: hours, recordMs: ms, titreGrille: 'Grille de départ', circuit: ci, gammes: [], pneus: [Object.assign({ marque: commun }, PLUIE)].concat(P),
    grille: roster.map((e, i) => ({ pos: i + 1, name: e.name, team: e.team || e.carName || '', cls: la.length > 1 ? label[e.cls].label : '', color: la.length > 1 ? label[e.cls].color : null, numero: String(e.number || ''), me: !!e.isPlayer, ...photo(data, e.car, e.skin) })),
  });
}
module.exports = { PLUS_TARD, parOrdre, donnees, enduranceDonnees, lireLigne, reguliers, virages, pneus, lignes };
