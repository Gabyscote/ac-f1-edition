'use strict';
// Vie de la carriere Endurance / GT, entre deux manches : confiance de l'ecurie, rival de la saison,
// defi avant chaque course (reputation a la cle), messages du paddock. Tout est range dans s.pro.
// Meme esprit que lib/extra.js pour la monoplace, mais tout se joue dans la classe du joueur.
const U = require('../util');
const ENDU = require('./endurance');
const EC = require('./endu-career');

const TRUST0 = 60, TRUST_LOW = 30, TRUST_OUT = 25, TRUST_HIGH = 75;
const FEED_MAX = 80;

const me = s => (s.roster || []).find(e => e.isPlayer) || {};
const label = cls => (ENDU.BY_ID[cls] || {}).label || cls;
const pl = (n, w) => n + ' ' + w + (n > 1 ? 's' : '');

function push(s, rd, x) {
  s.pro.feed = (s.pro.feed || []).concat([Object.assign({ year: s.year, gp: rd ? rd.name : '' }, x)]).slice(-FEED_MAX);
}
function addRep(s, n) { s.pro.rep = U.clamp((s.pro.rep || 0) + n, 0, 100); }
function addTrust(s, n) { s.pro.trust = Math.round(U.clamp((s.pro.trust != null ? s.pro.trust : TRUST0) + n, 0, 100)); }

function classRows(s, rd) { const r = rd && rd.results && rd.results.race; return r ? r.filter(x => x.cls === me(s).cls) : []; }
function done(s) { return (s.calendar || []).filter(r => r.results && r.results.race); }

// adversaire direct au championnat : celui juste devant, ou le deuxieme si le joueur mene
function rival(s) {
  const st = ENDU.standings(s.calendar)[me(s).cls] || [];
  const i = st.findIndex(r => r.isPlayer);
  if (i < 0 || st.length < 2) return null;
  const r = i === 0 ? st[1] : st[i - 1];
  const duel = { me: 0, him: 0 };
  for (const rd of done(s)) {
    const rows = classRows(s, rd), a = rows.find(x => x.isPlayer), b = rows.find(x => x.id === r.id);
    if (!a || !b || (a.dnf && b.dnf)) continue;
    if (!a.dnf && (b.dnf || a.posClass < b.posClass)) duel.me++; else duel.him++;
  }
  return { id: r.id, name: r.name, team: r.team, car: r.car, pos: i === 0 ? 2 : i, gap: Math.round((st[i].points - r.points) * 10) / 10, duel };
}

// ---------------------------------------------------------------- defi avant la prochaine manche
function setChallenge(s) {
  const p = s.pro;
  p.challenge = null;
  const ri = (s.calendar || []).findIndex(r => r.status !== 'done' && r.status !== 'skipped');
  if (ri < 0) return;
  const rnd = U.rng(s.id + '_defi_' + s.year + '_' + ri);
  const n = s.roster.filter(e => e.cls === me(s).cls).length;
  if (n < 2) return;
  const target = EC.target(s), rv = rival(s);
  const list = [{ kind: 'finish', text: 'Voir l\'arrivée sans abandonner', rep: 1 }];
  if (target > 1) list.push({ kind: 'top', n: target - 1, text: target === 2 ? 'Gagner la course en ' + label(me(s).cls) : 'Finir dans le top ' + (target - 1) + ' en ' + label(me(s).cls), rep: 3 });
  else list.push({ kind: 'top', n: 1, text: 'Gagner la course en ' + label(me(s).cls), rep: 2 });
  if (rv) list.push({ kind: 'beat', id: rv.id, text: 'Finir devant ' + rv.name + (rv.team ? ' (' + rv.team + ')' : ''), rep: 2 });
  if (s.cfg && s.cfg.quali && n >= 3) list.push({ kind: 'pole', text: 'Signer la pole en ' + label(me(s).cls), rep: 3 });
  // jamais deux fois de suite le meme genre de defi
  const pool = list.filter(x => x.kind !== p.lastKind);
  const c = pool[Math.floor(rnd() * pool.length)] || list[0];
  p.lastKind = c.kind;
  p.challenge = Object.assign({ roundIdx: ri }, c);
}

// true : reussi, false : rate, null : impossible a juger (ex. pole dans une manche simulee)
function judge(s, rd, c) {
  const rows = classRows(s, rd), a = rows.find(x => x.isPlayer);
  if (!a) return null;
  if (c.kind === 'finish') return !a.dnf;
  if (c.kind === 'top') return !a.dnf && a.posClass <= c.n;
  if (c.kind === 'beat') { const b = rows.find(x => x.id === c.id); return b ? !a.dnf && (b.dnf || a.posClass < b.posClass) : null; }
  if (c.kind === 'pole') return rd.results.pole ? rd.results.pole[a.cls] === 'player' : null;
  return null;
}

// ---------------------------------------------------------------- apres une manche
function races(s) {
  const out = [];
  for (const rd of done(s)) {
    const rows = classRows(s, rd), a = rows.find(x => x.isPlayer);
    if (!a) continue;
    const pole = !!(rd.results.pole && rd.results.pole[a.cls] === 'player');
    out.push({ pos: a.posClass, of: rows.length, dnf: !!a.dnf, pole, start: rd.results.start || null, points: (a.points || 0) + (pole ? ENDU.POLE_POINTS : 0),
      name: rd.name, flag: rd.flag || '', key: rd.event !== 'custom' && rd.event ? rd.event : (rd.track || rd.name) + (rd.layout ? '/' + rd.layout : ''), season: String(s.year), best: a.best || '', car: a.car || '', team: a.team || '', cls: a.cls,
      chrono: pole, sim: !!rd.results.simulated, wet: !!rd.results.wet, hours: (s.cfg && s.cfg.raceHours) || rd.hours || 0 });
  }
  return out;
}
// toutes les courses de la partie : saisons passees gardees en resume, puis saison en cours
function allRaces(s) { return ((s.pro && s.pro.seasons) || []).reduce((a, x) => a.concat(x.races), []).concat(races(s)); }

// stay : le pilote prolonge dans la meme ecurie, qui garde une partie de l'avis qu'elle avait sur lui
function start(s, stay) {
  const p = s.pro;
  p.trust = stay && p.trust != null ? Math.round((p.trust + TRUST0) / 2) : TRUST0; p.warned = false; p.scout = false;
  setChallenge(s);
  const e = me(s);
  push(s, null, { kind: 'msg', title: e.team || 'Ton écurie', text: (stay ? 'On repart ensemble pour ' + s.year + '. ' : 'Bienvenue dans l\'équipe ! ') + 'On attend de toi ' + (EC.target(s) === 1 ? 'la victoire' : 'un top ' + EC.target(s)) + ' en ' + label(e.cls) + ' à chaque course.' });
}

function afterRound(s, ri, det) {
  const p = s.pro;
  if (s.type !== 'career' || !p) return;
  const rd = s.calendar[ri];
  const rows = classRows(s, rd), a = rows.find(x => x.isPlayer);
  if (!a) return;
  if (p.trust == null) p.trust = TRUST0;
  const rnd = U.rng(s.id + '_vie_' + s.year + '_' + ri);
  const say = l => l[Math.floor(rnd() * l.length)];
  const e = me(s), team = e.team || 'Ton écurie', cl = label(e.cls);
  const target = EC.target(s), pos = a.posClass;

  // l'ecurie : la confiance suit le resultat par rapport a ce qu'elle attend
  if (a.dnf) {
    addTrust(s, -5);
    push(s, rd, { kind: 'msg ko', title: team, text: say(['Abandon à ' + rd.name + '. En endurance, il faut d\'abord finir : on repart de zéro à la prochaine.', 'La voiture n\'a pas vu l\'arrivée. L\'équipe a travaillé toute la nuit pour rien, il faut réagir.']) });
  } else if (pos === 1) {
    addTrust(s, 10);
    push(s, rd, { kind: 'msg ok', title: team, text: say(['Victoire en ' + cl + ' ! Tout le stand est debout, bravo.', 'P1 à ' + rd.name + ' ! C\'est pour des courses comme ça qu\'on t\'a signé.', 'Course parfaite, victoire en ' + cl + '. L\'équipe est à fond derrière toi.']) });
  } else if (pos <= target) {
    addTrust(s, 5);
    push(s, rd, { kind: 'msg ok', title: team, text: say(['P' + pos + ' en ' + cl + ' : l\'objectif du top ' + target + ' est tenu, beau travail.', 'P' + pos + ' à ' + rd.name + ', c\'est solide. On continue comme ça.']) });
  } else {
    addTrust(s, -Math.min(8, 2 * (pos - target)));
    push(s, rd, { kind: 'msg ko', title: team, text: say(['P' + pos + ' en ' + cl + ', on visait le top ' + target + '. Il y a du travail.', 'On attendait mieux que P' + pos + ' à ' + rd.name + '. On regarde les données et on progresse.']) });
  }

  // le defi
  const c = p.challenge;
  if (c && c.roundIdx === ri) {
    const ok = judge(s, rd, c);
    if (ok === true) { addRep(s, c.rep); addTrust(s, 3); push(s, rd, { kind: 'ok', title: 'Défi réussi', text: c.text + ' : +' + c.rep + ' de réputation.' }); }
    else if (ok === false) push(s, rd, { kind: 'ko', title: 'Défi manqué', text: c.text + '. Un autre t\'attend à la prochaine manche.' });
  }

  // premieres fois et series
  const all = allRaces(s), prev = all.slice(0, -1);
  const was = f => prev.some(f);
  let run = 0; for (let i = all.length - 1; i >= 0 && !all[i].dnf && all[i].pos === 1; i--) run++;
  if (!a.dnf && pos === 1 && !was(r => !r.dnf && r.pos === 1)) push(s, rd, { kind: 'ok', title: 'Première victoire', text: 'Ta toute première victoire en ' + (s.category === 'gt' ? 'GT' : 'endurance') + ', à ' + rd.name + '. Elle restera dans ton palmarès.' });
  else if (!a.dnf && pos <= 3 && pos > 1 && !was(r => !r.dnf && r.pos <= 3)) push(s, rd, { kind: 'ok', title: 'Premier podium', text: 'P' + pos + ' en ' + cl + ' à ' + rd.name + ' : ton premier podium.' });
  else if (run >= 2) push(s, rd, { kind: 'ok', title: 'La presse', text: run + ' victoires de suite : le paddock ne parle que de toi.' });

  // le rival
  const rv = rival(s);
  if (rv) {
    const b = rows.find(x => x.id === rv.id);
    const lead = rv.gap > 0 ? 'Tu as ' + pl(rv.gap, 'point') + ' d\'avance sur lui.' : rv.gap < 0 ? 'Il a ' + pl(-rv.gap, 'point') + ' d\'avance sur toi.' : 'Vous êtes à égalité de points.';
    if (b && !(a.dnf && b.dnf)) {
      const won = !a.dnf && (b.dnf || pos < b.posClass);
      push(s, rd, { kind: 'msg ' + (won ? 'ok' : 'ko'), title: rv.name + ' · ' + (rv.team || rv.car || 'rival'), text: '« ' + (won ? say(['Bien joué aujourd\'hui. On se retrouve à la prochaine.', 'Tu as été plus rapide cette fois. Ça ne durera pas.', 'Belle course. Le championnat est encore long.'])
        : say(['Le championnat se joue entre nous deux, et j\'ai pris l\'avantage.', 'Il va falloir aller plus vite que ça pour me battre.', 'On savait que cette piste était pour nous.'])) + ' » ' + lead });
    }
  }

  // avertissement et reperage par une classe superieure (une fois par saison)
  const left = s.calendar.filter(r => r.status !== 'done' && r.status !== 'skipped').length;
  if (p.trust < TRUST_LOW && !p.warned && left) { p.warned = true; push(s, rd, { kind: 'ko', title: 'Ton écurie s\'inquiète', text: 'La confiance est au plus bas (' + p.trust + ' / 100). Sans réaction, elle ne te proposera pas de prolonger.' }); }
  const played = done(s).length;
  if (!p.scout && left && played >= 2 && played >= s.calendar.length / 2) {
    const after = EC.nextRep(p.rep, EC.review(s));
    const need = EC.needs(det, EC.series(s));
    const next = Object.keys(need).filter(k => need[k] > p.rep && need[k] <= after).sort((x, y) => need[y] - need[x])[0];
    if (next) { p.scout = true; push(s, rd, { kind: 'ok', title: 'Rumeur du paddock', text: 'Une écurie ' + label(next) + ' suit tes résultats de près. Si tu finis la saison comme ça, une offre arrivera.' }); }
  }
  if (!left) {
    const r = EC.review(s);
    push(s, rd, r.champion ? { kind: 'ok', title: 'Champion ' + s.year, text: 'Tu es champion en ' + cl + ' ! Les offres pour la saison prochaine t\'attendent.' }
      : { kind: 'msg', title: 'Bilan de la saison', text: 'P' + r.pos + ' sur ' + r.of + ' en ' + cl + ', avec ' + pl(r.wins, 'victoire') + ' et ' + pl(r.podiums, 'podium') + '. Place au marché des pilotes.' });
  }
  setChallenge(s);
}

// ecurie qui ne prolonge pas : confiance au plus bas et objectif de saison rate
function dropped(s) {
  if (!s.pro || s.pro.trust == null || s.pro.trust >= TRUST_OUT) return false;
  return EC.review(s).pos > EC.target(s);
}

// avant de passer a la saison suivante : les courses du joueur sont gardees pour ses statistiques
function archive(s) { s.pro.seasons = (s.pro.seasons || []).concat([{ year: s.year, at: Date.now(), races: races(s) }]); }

// ce que l'interface affiche
function view(s) {
  const p = s.pro;
  const t = p.trust != null ? p.trust : TRUST0;
  return { trust: t, trustLabel: t >= TRUST_HIGH ? 'Pilote de confiance' : t >= TRUST_LOW ? 'L\'équipe te soutient' : 'Place menacée', target: EC.target(s),
    challenge: p.challenge || null, rival: rival(s), feed: (p.feed || []).filter(f => f.year === s.year).slice(-14).reverse() };
}

module.exports = { start, afterRound, archive, dropped, view, rival, races, allRaces, setChallenge, judge, TRUST_HIGH, TRUST0 };
