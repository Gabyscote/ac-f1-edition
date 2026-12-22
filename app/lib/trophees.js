'use strict';
// Trophees du pilote, calcules a partir des vrais resultats de toutes les parties (rien a compter pendant la course,
// et les courses deja courues comptent). Une course simulee ne donne jamais de trophee.
// parties = [{ cat, name, races, seasons }] ; course : voir lib/records.js, avec en plus
// { of (voitures dans la classe), sim, wet (pluie), chrono (pole signee au volant), hours }
// saison = { cat, champion, races, label }

const TIERS = { bronze: 'Bronze', argent: 'Argent', or: 'Or' };

// une course perso ne compte qu'avec au moins 5 adversaires ; ailleurs, il faut quelqu'un a battre dans sa classe
const real = p => p.races.filter(r => !r.sim && (p.cat !== 'perso' || r.of >= 6)).map(r => Object.assign({ cat: p.cat, alone: r.of != null && r.of < 2 }, r));
const win = r => !r.dnf && !r.alone && r.pos === 1;
const podium = r => !r.dnf && !r.alone && r.pos <= 3 && r.pos < (r.of || 99);
const pole = r => r.pole && r.chrono && !r.alone;

// chaque regle renvoie { n, at } : ou on en est, et la course (ou la saison) qui a donne le trophee
const count = (goal, f) => x => { const l = x.races.filter(f); return { n: l.length, at: l[goal - 1] }; };
const once = f => count(1, f);
const distinct = (goal, f, key) => x => { const seen = new Set(); let at = null; for (const r of x.races) if (f(r) && r[key] && !seen.has(r[key])) { seen.add(r[key]); if (seen.size === goal) at = r; } return { n: seen.size, at }; };
// la meilleure serie, sans passer d'une partie a l'autre ; une manche simulee ne la coupe pas et ne l'allonge pas
const streak = (goal, f) => x => { let best = 0, at = null; for (const l of x.byGame) { let n = 0; for (const r of l) { n = f(r) ? n + 1 : 0; if (n > best) { best = n; if (n === goal) at = r; } } } return { n: best, at }; };
const season = (goal, f) => x => { const l = x.seasons.filter(f); return { n: l.length, at: l[goal - 1] && { name: l[goal - 1].label } }; };
// une saison compte si au moins la moitie de ses manches ont ete courues au volant
const driven = s => { const l = s.races.filter(r => !r.sim); return l.length > 0 && l.length * 2 >= s.races.length; };
const title = s => s.champion && driven(s);

const LIST = [
  ['depart', 'bronze', 'Premier drapeau à damier', 'Finir ta première course', 1, once(r => !r.dnf)],
  ['podium', 'bronze', 'Premier podium', 'Finir dans les trois premiers', 1, once(podium)],
  ['pole', 'bronze', 'Première pole', 'Signer le meilleur temps des qualifications', 1, once(pole)],
  ['victoire', 'bronze', 'Première victoire', 'Gagner une course', 1, once(win)],
  ['tour', 'bronze', 'Le plus rapide en piste', 'Signer le meilleur tour en course, en monoplace', 1, once(r => r.fastest && !r.alone)],
  ['circuits10', 'bronze', 'Globe-trotteur', 'Finir une course sur 10 circuits différents', 10, distinct(10, r => !r.dnf, 'key')],
  ['arrivees10', 'bronze', 'Fiable', 'Voir l\'arrivée 10 fois de suite', 10, streak(10, r => !r.dnf)],
  ['pluie', 'argent', 'Maître de la pluie', 'Gagner une course sous la pluie', 1, once(r => win(r) && r.wet)],
  ['parfait', 'argent', 'Week-end parfait', 'Gagner en partant de la pole', 1, once(r => win(r) && pole(r))],
  ['remontee', 'argent', 'Belle remontée', 'Gagner 10 places en une course', 10, x => { let best = 0, at = null; for (const r of x.races) { const g = !r.dnf && r.start && r.pos ? r.start - r.pos : 0; if (g > best) { best = g; if (g >= 10 && !at) at = r; } } return { n: best, at }; }],
  ['podiums5', 'argent', 'Abonné au podium', 'Monter sur 5 podiums de suite', 5, streak(5, podium)],
  ['victoires10', 'argent', 'Dix victoires', 'Gagner 10 courses', 10, count(10, win)],
  ['monaco', 'argent', 'Roi de Monaco', 'Gagner à Monaco', 1, once(r => win(r) && r.key === 'monaco')],
  ['sansabandon', 'argent', 'Saison sans abandon', 'Finir toutes tes courses d\'une saison (3 au moins)', 1, season(1, s => driven(s) && s.races.filter(r => !r.sim).length >= 3 && !s.races.some(r => !r.sim && r.dnf))],
  ['courses50', 'argent', 'Vieux briscard', 'Courir 50 courses', 50, count(50, () => true)],
  ['touchatout', 'argent', 'Touche-à-tout', 'Gagner dans 3 catégories différentes', 3, distinct(3, r => win(r) && r.cat !== 'perso', 'cat')],
  ['titre', 'or', 'Champion', 'Gagner un championnat', 1, season(1, title)],
  ['titres3', 'or', 'Triple champion', 'Gagner 3 championnats', 3, season(3, title)],
  ['double', 'or', 'Double couronne', 'Être champion dans 2 catégories différentes', 2, x => { const seen = new Set(); let at = null; for (const s of x.seasons) if (title(s) && !seen.has(s.cat)) { seen.add(s.cat); if (seen.size === 2) at = { name: s.label }; } return { n: seen.size, at }; }],
  ['lemans', 'or', 'Vainqueur au Mans', 'Gagner les 24 Heures du Mans dans ta classe', 1, once(r => win(r) && r.cat === 'endurance' && r.key === 'sarthe')],
  ['spa24', 'or', 'Vainqueur à Spa', 'Gagner les 24 Heures de Spa en GT', 1, once(r => win(r) && r.cat === 'gt' && r.key === 'spa' && r.hours >= 24)],
  ['serie3', 'or', 'Intouchable', 'Gagner 3 courses de suite', 3, streak(3, win)],
  ['fond', 'or', 'Du fond de la grille', 'Gagner en partant au-delà de la 10e place', 1, once(r => win(r) && r.start > 10)],
  ['victoires50', 'or', 'Légende', 'Gagner 50 courses', 50, count(50, win)],
].map(([id, tier, name, text, goal, rule]) => ({ id, tier, name, text, goal, rule }));

function evaluate(parties) {
  const byGame = parties.map(real);
  const x = { races: byGame.flat(), byGame, seasons: parties.flatMap(p => p.seasons || []) };
  return LIST.map(t => {
    const r = t.rule(x), done = r.n >= t.goal;
    return { id: t.id, tier: t.tier, name: t.name, text: t.text, goal: t.goal, n: Math.min(r.n, t.goal), done, where: done && r.at ? [r.at.name, r.at.season].filter(Boolean).join(' · ') : '' };
  });
}

// Un trophee gagne le reste, meme si la partie est supprimee ensuite.
// won : { id: { at, where } } deja gagnes, ou null la premiere fois (les trophees d'avant n'ont pas de date connue).
function sync(parties, won, now) {
  const first = !won, out = Object.assign({}, won || {}), fresh = [];
  const items = evaluate(parties).map(t => {
    if (t.done && !out[t.id]) { out[t.id] = { at: first ? null : now, where: t.where }; fresh.push(t.id); }
    const w = out[t.id];
    return Object.assign(t, w ? { done: true, n: t.goal, at: w.at, where: w.where || '' } : {});
  });
  return { items, won: out, fresh, first };
}

module.exports = { LIST, TIERS, evaluate, sync };
