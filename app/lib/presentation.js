'use strict';
// Donnees de la presentation d'avant-course (ui/js/composants/presentation.js) : calendrier, trace du circuit, pneus, grille.
// Tout vient du circuit installe et de la partie ; une information inconnue n'est pas affichee, jamais inventee.
const fs = require('fs');
const path = require('path');
const U = require('./util');
const CI = require('./data/circuits');
const GOMMES = require('./data/gommes');
const Modes = require('./modes');
const Tours = require('./tours');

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

// ---------- calendrier ----------
function region(g) {
  if (g.lon < -30) return 'Amériques';
  if (g.lon >= 34 && g.lon <= 60 && g.lat < 38) return 'Moyen-Orient';
  if (g.lon > 60) return 'Asie et Océanie';
  return g.lat >= 36 ? 'Europe' : 'Afrique';
}
function calendrier(cal, idx) {
  return cal.map((r, i) => { const c = CI.circuit(r.event) || {}, geo = c.lat != null ? { lat: c.lat, lon: c.lon } : null; return { nom: r.name || c.name, region: geo && region(geo), geo, moi: i === idx }; }).filter(r => r.geo);
}

// ---------- pneus ----------
const ROLES = { SOFT: ['Tendre', 'Le plus rapide', '#ff3636'], MEDIUM: ['Médium', 'Le compromis', '#ffd21f'], HARD: ['Dur', 'Le plus endurant', '#f4f5f7'], INTER: ['Inter', 'Piste humide', '#2fc46b'], WET: ['Pluie', 'Grosse pluie', '#3f8cff'] };
const VIEUX = { H: ['Dur', '#ff8a1f'], M: ['Médium', '#f4f5f7'], S: ['Tendre', '#ffd21f'], SS: ['Super tendre', '#ff3636'], US: ['Ultra tendre', '#b04dff'], HS: ['Hyper tendre', '#ff8ac6'] };
function pneus(year, event) {
  const g = GOMMES.gommes(year, event);
  if (!g) return { pneus: [], gammes: [] };
  const l = g.liste, neuf = /^C\d$/.test(l[0]); // de la plus dure a la plus tendre ; C1 a C6 depuis 2019
  const secs = l.map((x, i) => { const r = neuf ? ROLES[['HARD', 'MEDIUM', 'SOFT'][i]] : null, v = VIEUX[x] || [x, '#f4f5f7']; return { nom: r ? r[0] : v[0], role: r ? r[1] : ['Le plus endurant', l.length > 2 ? 'Le compromis' : 'Le plus rapide', 'Le plus rapide'][i], gomme: neuf ? x : '', couleur: r ? r[2] : v[1] }; });
  const pluie = ['WET', 'INTER'].map(k => ({ nom: ROLES[k][0], role: ROLES[k][1], gomme: '', couleur: ROLES[k][2] }));
  const toutes = neuf ? ['C6', 'C5', 'C4', 'C3', 'C2', 'C1'].slice(year >= 2025 && year < 2026 ? 0 : 1) : Object.keys(VIEUX).reverse().filter(k => l.includes(k));
  return { pneus: pluie.concat(secs.slice().reverse()), gammes: toutes.map(k => ({ nom: k, choisie: l.includes(k), couleur: (secs[l.indexOf(k)] || {}).couleur || null })) };
}

// ---------- tout ----------
// ctx, acRoot : ceux du serveur ; tours : seances notees en jeu (tours.js), pour ton record et les secteurs du circuit
function donnees(ctx, acRoot, save, tours) {
  if (!save.season || (save.season.level && save.season.level !== 'F1')) return null;
  const copie = JSON.parse(JSON.stringify(save)), ns = Modes.nextStep(copie); // preparer une course change la partie : on travaille sur une copie
  if (!ns || ns.step === 'qualif') return null;
  const ev = Modes.prepareEvent(ctx, copie), s = copie.season, r = s.calendar[ns.roundIdx], c = CI.circuit(r.event) || {};
  const lay = ((ctx.content.tracks[r.track] || {}).layouts || {})[r.layout || ''];
  const ci = circuit(acRoot, r, lay), course = ev.sessions.find(x => x.type === 'R'), qualif = ev.sessions.some(x => x.type === 'Q'), saison = save.type !== 'quick';
  const ici = (tours || []).filter(x => x.track === r.track && (x.layout || '') === (r.layout || '')), ms = Math.min(...ici.filter(x => x.best && (!x.cat || x.cat === 'f1')).map(x => x.best)), sp = ici.map(x => x.splits).find(x => x && x.length === 2);
  if (sp) ci.secteurs = sp;
  const record = isFinite(ms) ? Math.floor(ms / 60000) + ':' + (ms % 60000 / 1000).toFixed(3).padStart(6, '0') : null;
  const m = ci.long || (lay && lay.length) || (r.km || c.km || 0) * 1000;
  ci.infos = [{ titre: saison ? 'Manche ' + (r.round || ns.roundIdx + 1) : r.gp, lignes: [m && ['Longueur du tour', km(m), 'km'], course && ['Nombre de tours', course.laps], m && course && ['Distance de la course', km(m * course.laps, 1), 'km'], record && ['Ton record', record]].filter(Boolean) }];
  if (ci.pts) ci.infos.push({ titre: ci.name, lignes: [ci.denivele >= 1 && ['Dénivelé', Math.round(ci.denivele), 'm'], ['Plus longue ligne droite', Math.round(ci.droite), 'm'], ci.virages.some(v => typeof v.n === 'number') && ['Virages', Math.max(...ci.virages.map(v => +v.n || 0))], ci.drs.length && s.year >= 2011 && s.year < 2026 && ['Zones DRS', ci.drs.length]].filter(Boolean) });
  if (s.year < 2011 || s.year >= 2026) ci.drs = [];
  const ordre = copie.season.calendar[ns.roundIdx].gridUsed, par = {};
  ev.entries.forEach(e => { par[e.id] = e; });
  const liste = qualif ? ev.entries.slice().sort((a, b) => (b.teamRating || 0) - (a.teamRating || 0)) : (ordre || ev.entries.map(e => e.id)).map(id => par[id]).filter(Boolean);
  return Object.assign({
    serie: 'Saison ' + s.year, gp: r.gp, annee: s.year, manche: saison ? r.round || ns.roundIdx + 1 : null, pays: r.country || c.country || '',
    seance: qualif ? 'Qualifications et course' : ns.step === 'sprint' ? 'Sprint' : 'Course', resume: course ? course.laps + ' tours' : '', titreGrille: qualif ? 'Les engagés' : 'Grille de départ',
    sable: !!(ci.geo && region(ci.geo) === 'Moyen-Orient'), calendrier: saison ? calendrier(s.calendar, ns.roundIdx) : [], circuit: ci,
    grille: liste.map((e, i) => ({ pos: i + 1, name: e.name, team: e.teamName || '', color: e.color || null, me: !!e.isPlayer, image: '/img/car/' + encodeURIComponent(e.model) + '/' + encodeURIComponent(e.skin) + '/preview.jpg' })),
  }, pneus(s.year, r.event));
}
module.exports = { donnees, lireLigne, reguliers, virages, region, pneus };
