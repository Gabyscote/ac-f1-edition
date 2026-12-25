'use strict';
// Carriere pilote en Endurance et en GT : un seul pilote, une saison de championnat apres l'autre,
// propre a la categorie (rien a voir avec la carriere de monoplace). Endurance : on monte LMP3 -> LMP2 -> Hypercar
// (ou on reste en GT3) selon la reputation. GT : une GT3 par saison, les meilleures ecuries arrivent avec les resultats.
const U = require('../util');
const ENDU = require('./endurance');

// reputation (0-100) qu'il faut pour recevoir une offre dans chaque classe
const NEED = { LMP3: 0, GT3: 0, LMP2: 40, HYPERCAR: 60 };
const LADDER = { endurance: ['LMP3', 'GT3', 'LMP2', 'HYPERCAR'], gt: ['GT3'] };
const START_REP = { beginner: 10, pro: 50 };
const COUNTS = { endurance: { HYPERCAR: 8, LMP2: 6, LMP3: 6, GT3: 8 }, gt: { GT3: 16 } };

// marches qui existent vraiment : une classe sans voiture installee n'apparait pas (det absent : toutes)
function ladder(det, ser) { return LADDER[ser].filter(c => !det || (det[c] || []).length); }
// reputation demandee par marche. Sans LMP2, l'Hypercar suit directement la GT3 : le seuil baisse un peu
const HYPERCAR_SANS_LMP2 = 50;
function needs(det, ser) {
  const l = ladder(det, ser), out = {};
  for (const c of l) out[c] = c === 'HYPERCAR' && !l.includes('LMP2') ? HYPERCAR_SANS_LMP2 : NEED[c];
  return out;
}

function series(s) { return s && s.category === 'gt' ? 'gt' : 'endurance'; }

// classes ouvertes a une reputation donnee (parmi celles qui ont des voitures installees).
// Si aucune classe ouverte n'a de voiture, la plus accessible des classes installees reste ouverte.
function openClasses(det, ser, rep) {
  const need = needs(det, ser);
  const withCars = LADDER[ser].filter(c => (det[c] || []).length);
  const open = withCars.filter(c => rep >= need[c]);
  if (open.length || !withCars.length) return open;
  return [withCars.slice().sort((a, b) => need[a] - need[b])[0]];
}

// bilan de la saison du joueur dans sa classe
function review(s) {
  const me = (s.roster || []).find(e => e.isPlayer) || {};
  const st = ENDU.standings(s.calendar)[me.cls] || [];
  const i = st.findIndex(r => r.isPlayer);
  const row = st[i] || { points: 0, wins: 0, podiums: 0 };
  const of = Math.max(st.length, (s.roster || []).filter(e => e.cls === me.cls).length, 1);
  const pos = i >= 0 ? i + 1 : of;
  return { year: s.year, cls: me.cls, car: me.car, carName: me.carName, skin: me.skin, team: me.team, pos, of, points: row.points, wins: row.wins, podiums: row.podiums, champion: pos === 1 && row.points > 0 };
}

// nouvelle reputation : comme en formule de promotion (le classement compte plus que l'ancienne reputation),
// avec un bonus pour le titre et pour une bonne saison dans une classe plus rapide
function nextRep(rep, r) {
  const frac = 1 - (r.pos - 1) / Math.max(1, r.of - 1);
  const bonus = (r.champion ? 10 : 0) + ({ HYPERCAR: 6, LMP2: 3 }[r.cls] || 0) * frac;
  return Math.round(U.clamp(rep * 0.4 + (25 + frac * 50) * 0.6 + bonus, 0, 100));
}

// offres de fin de saison : par classe ouverte, quelques ecuries (une livree par ecurie, en variant les modeles).
// Plus la reputation est haute, plus il y a d'ecuries au choix. L'ecurie actuelle peut toujours prolonger.
function offers(det, s, o) {
  o = o || {};
  const ser = series(s);
  const p = s.pro || {};
  const rep = p.rep || 0;
  const me = (s.roster || []).find(e => e.isPlayer) || {};
  // une bonne reputation, et une ecurie contente de toi, attirent plus d'offres
  const per = Math.min(8, 2 + Math.floor(rep / 20) + (p.trust >= 75 ? 1 : 0));
  const out = [], need = needs(det, ser);
  for (const cls of LADDER[ser]) {
    const cars = det[cls] || [];
    if (!cars.length) continue;
    const open = openClasses(det, ser, rep).includes(cls);
    const seen = new Set(), teams = [];
    const most = Math.max(...cars.map(c => c.skins.length));
    for (let i = 0; i < most; i++) for (const c of cars) {
      const k = c.skins[i]; if (!k) continue;
      const t = k.team || c.brand || c.name; if (seen.has(t)) continue; seen.add(t);
      teams.push({ team: t, car: c.car, carName: c.name, skin: k.skin, number: k.number });
    }
    // tirage propre a la saison : pas toujours les memes ecuries
    const rnd = U.rng(s.id + '_offers_' + s.year + '_' + cls);
    const pick = teams.map(t => ({ t, r: rnd() })).sort((a, b) => a.r - b.r).map(x => x.t).slice(0, per);
    if (o.dropped && me.cls === cls) {
      // l'ecurie actuelle ne prolonge pas (il reste toujours au moins une autre offre)
      const rest = teams.filter(t => t.team !== me.team && !(t.car === me.car && t.skin === me.skin));
      if (rest.length) { const l = pick.filter(t => rest.includes(t)); out.push({ cls, label: ENDU.BY_ID[cls].label, color: ENDU.BY_ID[cls].color, need: need[cls], open, teams: open ? (l.length ? l : rest.slice(0, per)) : [] }); continue; }
    }
    if (me.cls === cls && !pick.some(t => t.car === me.car && t.skin === me.skin)) {
      const cur = cars.find(c => c.car === me.car);
      if (cur && cur.skins.some(k => k.skin === me.skin)) pick.unshift({ team: me.team, car: me.car, carName: cur.name, skin: me.skin, current: true });
    } else pick.forEach(t => { if (t.car === me.car && t.skin === me.skin) t.current = true; });
    out.push({ cls, label: ENDU.BY_ID[cls].label, color: ENDU.BY_ID[cls].color, need: need[cls], open, teams: open ? pick : [] });
  }
  return out;
}

function validOffer(det, s, b) {
  const o = offers(det, s).find(x => x.cls === b.cls);
  if (!o) throw new Error('Classe inconnue ou sans voiture installée');
  if (!o.open) throw new Error('Réputation insuffisante pour la classe ' + o.label + ' (il faut ' + o.need + ')');
  const car = (det[b.cls] || []).find(c => c.car === b.car);
  if (!car) throw new Error('Voiture introuvable dans cette classe');
  // n'importe quelle livree de la voiture : l'ecurie se choisit par sa livree
  const skin = car.skins.find(k => k.skin === b.skin) || car.skins[0];
  return { cls: b.cls, car: car.car, skin: skin.skin };
}

// Objectifs de la course affiches en jeu (fenetre Objectifs, dans la voie des stands) : place visee dans la classe,
// selon la reputation. kind 'cls' : a = « cible:indices des voitures de la classe » (index CAR_n d'AC), mesure en direct par l'appli.
// place attendue par l'ecurie dans la classe, selon la reputation (jamais plus que le nombre de voitures)
function target(s, roster) {
  roster = roster || s.roster || [];
  const cls = (roster.find(e => e.isPlayer) || {}).cls;
  const rep = (s.pro && s.pro.rep) || 0;
  return Math.max(1, Math.min(roster.filter(e => e.cls === cls).length, rep >= 70 ? 1 : rep >= 45 ? 3 : rep >= 25 ? 5 : 8));
}

function objectives(s, ri, roster, det) {
  roster = roster || s.roster;
  const rd = (s.calendar || [])[ri] || {};
  const me = roster.find(e => e.isPlayer) || {};
  const cls = me.cls;
  const label = (ENDU.BY_ID[cls] || {}).label || cls;
  const idx = roster.map((e, i) => (e.cls === cls && !e.isPlayer ? i : -1)).filter(i => i >= 0);
  const rep = (s.pro && s.pro.rep) || 0;
  const goal = target(s, roster);
  let pos = '';
  try { const st = ENDU.standings(s.calendar)[cls] || []; const i = st.findIndex(r => r.isPlayer); if (i >= 0) pos = 'Championnat : P' + (i + 1) + ' en ' + label; } catch (e) { /* */ }
  const list = [{ kind: 'cls', text: goal === 1 ? 'Objectif de l\'écurie : gagner en ' + label : 'Objectif de l\'écurie : top ' + goal + ' en ' + label, a: goal + ':' + idx.join(','), b: pos }];
  const ch = s.pro && s.pro.challenge;
  if (ch && ch.roundIdx === ri) list.push({ kind: 'info', text: 'Défi : ' + ch.text, a: '', b: '+' + ch.rep + ' de réputation' });
  const nextNeed = Object.entries(needs(det, series(s))).filter(([, n]) => n > rep).sort((a, b) => a[1] - b[1])[0];
  if (nextNeed) list.push({ kind: 'info', text: 'Réputation ' + rep + ' / 100', a: '', b: ENDU.BY_ID[nextNeed[0]].label + ' dès ' + nextNeed[1] });
  return { title: (rd.name || '') + ' · saison ' + (((s.pro && s.pro.history) || []).length + 1), list };
}

module.exports = { objectives, target, NEED, LADDER, ladder, needs, START_REP, COUNTS, openClasses, review, nextRep, offers, validOffer, series };
