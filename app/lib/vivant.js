'use strict';
// Vie de pilote (carriere et Mon Ecurie) : points de permis, relations avec les autres pilotes, interviews, une du journal.
// Et les imprevus de course decides avant le depart (probleme a gerer, niveau des mecaniciens), pour toutes les parties.
// Chaque partie du mode se coupe dans les reglages : permis, rancune, interviews, journal, pepins, standsVivants.
const U = require('./util');

const PERMIS_MAX = 12;      // points avant la suspension, comme en F1
const PERMIS_JOURS = 365;   // un point reste un an
const PERMIS_COURSE = 5;    // au plus par course : une course ratee ne suffit pas a etre suspendu
const RANCUNE = -20, RESPECT = 20;

const LIVE = new Set(['permis', 'rancune', 'interviews', 'journal']);
function on(save, key) {
  if (LIVE.has(key) && save.type !== 'career' && save.type !== 'myteam') return false;
  return (save.settings || {})[key] !== false;
}
function state(save) {
  const v = save.vivant || (save.vivant = {});
  if (!v.permis) v.permis = { pts: [], ban: null };
  if (!v.rel) v.rel = {};
  if (!v.unes) v.unes = [];
  return v;
}
const clamp = U.clamp;
const pick = (r, l) => l[Math.floor(r() * l.length) % l.length];
const sur = n => String(n || '').trim().split(/\s+/).slice(-1)[0];
const plural = (n, w) => n + ' ' + w + (n > 1 ? 's' : '');

function feed(save, round, kind, title, text) {
  const e = { season: save.season.label, round: round.round, gp: round.gp, after: true, kind, title, text };
  const box = save.career || save.myteam;
  if (box) box.feed = (box.feed || []).concat([e]).slice(-80);
}
function mateOf(save) {
  const c = save.season.cfg, p = c.player || {};
  return ((c.seats || {})[p.team] || [])[1 - (p.seat || 0)] || null;
}
function resultOf(res) {
  const i = res.order.findIndex(o => o.id === 'player');
  return i < 0 ? null : { pos: i + 1, dnf: !!res.order[i].dnf, grid: ((res.grid || res.quali || []).indexOf('player') + 1) || null };
}

// ---------------------------------------------------------------- points de permis
function active(v, date) {
  const t = Date.parse(date) || 0;
  return v.permis.pts.filter(p => !t || !Date.parse(p.date) || t - Date.parse(p.date) < PERMIS_JOURS * 864e5);
}
const total = list => list.reduce((a, p) => a + p.n, 0);
// pts d'une course : contacts dont tu es responsable et penalites de limites de piste
function pointsFor(contacts, exitPens) {
  const out = [];
  for (const c of contacts.filter(x => x.fault)) out.push({ n: c.sev === 2 ? 3 : 2, why: (c.sev === 2 ? 'Gros contact' : 'Contact') + ' avec ' + (c.name || 'une voiture') });
  if (exitPens > 0) out.push({ n: Math.min(2, exitPens), why: 'Limites de piste à répétition' });
  let left = PERMIS_COURSE;
  return out.map(p => { const n = Math.min(left, p.n); left -= n; return Object.assign(p, { n }); }).filter(p => p.n > 0);
}
// suspendu pour cette manche ? (la suspension vise la manche qui suit celle de la faute)
function banned(save, roundIdx) {
  if (!save.season || !on(save, 'permis')) return false;
  const b = save.vivant && save.vivant.permis && save.vivant.permis.ban;
  return !!b && !(b.season === save.season.label && b.roundIdx >= roundIdx);
}
// le reserviste prend le volant : il marque pour l'ecurie, pas pour toi
function replace(save, ev, name) {
  const e = ev.entries.find(x => x.isPlayer);
  if (!e) return;
  const mate = ev.entries.find(x => !x.isPlayer && x.teamId === e.teamId && x.level != null);
  const lv = ev.entries.filter(x => x.level != null).map(x => x.level).sort((a, b) => a - b);
  Object.assign(e, { id: 'reserve', driverId: 'reserve', name: name || 'Pilote de réserve', number: '', nat: '', isPlayer: false, level: (mate ? mate.level : lv[lv.length >> 1] || 85) - 1 });
}

// ---------------------------------------------------------------- relations : -100 (il t'en veut) a 100 (respect)
function move(v, id, d, why, gp) {
  if (!id || id === 'player' || id === 'reserve' || !d) return;
  const r = v.rel[id] || (v.rel[id] = { v: 0 });
  r.v = clamp(Math.round(r.v + d), -100, 100);
  if (why && (d < 0) === (r.v < 0)) { r.why = why; r.gp = gp; }
}
const mood = x => x <= RANCUNE ? 'rancune' : x >= RESPECT ? 'respect' : '';
function moods(save) {
  if (!on(save, 'rancune') || !save.vivant) return {};
  return Object.fromEntries(Object.entries(save.vivant.rel || {}).map(([id, r]) => [id, mood(r.v)]).filter(x => x[1]));
}
// agressivite de chacun sur la grille ; rend les places des plus rancuniers (0 = toi), pour l'appli en jeu
function applyMoods(save, entries) {
  const m = moods(save), rel = (save.vivant || {}).rel || {}, angry = [];
  entries.forEach((e, i) => {
    if (e.isPlayer || !m[e.id]) return;
    const k = Math.min(1, Math.abs(rel[e.id].v) / 70);
    if (m[e.id] === 'rancune') { e.aggression = Math.round(clamp((e.aggression || 0) + 12 + 28 * k, 0, 85)); angry.push({ i, v: rel[e.id].v }); }
    else e.aggression = Math.round(clamp((e.aggression || 0) * (1 - 0.5 * k), 0, 60));
  });
  return angry.sort((a, b) => a.v - b.v).slice(0, 4).map(x => x.i);
}

// ---------------------------------------------------------------- apres une course jouee (sprint ou Grand Prix)
// ev : la course lancee (ordre des voitures) ; pen : parsed.race.penalty
function afterStep(save, ev, res, pen) {
  if (!save.career && !save.myteam) return;
  const v = state(save), round = save.season.calendar[ev.roundIdx];
  const contacts = ((pen && pen.list) || []).map(c => { const e = ev.entries[c.other] || {}; return { id: e.id, name: e.name, sev: c.sev, fault: !!c.fault, bf: !!c.bf }; }).filter(c => c.id);
  if (res) res.contacts = contacts.length ? contacts : undefined;
  if (on(save, 'permis') && pen) {
    v.permis.pts = active(v, round.date);
    const add = pointsFor(contacts, pen.count || 0).map(p => Object.assign(p, { date: round.date, gp: round.gp }));
    if (add.length) {
      v.permis.pts.push(...add);
      const n = total(add), t = total(v.permis.pts);
      if (t >= PERMIS_MAX && !v.permis.ban) {
        v.permis.ban = { season: save.season.label, roundIdx: ev.roundIdx, gp: round.gp };
        feed(save, round, 'ko', 'Permis suspendu', 'Tu as ' + t + ' points de pénalité sur ' + PERMIS_MAX + '. Tu manques la prochaine course, un réserviste prend ta voiture.');
      } else feed(save, round, 'ko', 'Points de permis', '+' + n + ' (' + add.map(p => p.why.toLowerCase()).join(', ') + '). Total : ' + t + ' sur ' + PERMIS_MAX + '.');
      if (res) res.permis = { add: n, total: t, why: add.map(p => p.why) };
    }
  }
  if (on(save, 'rancune')) {
    const before = moods(save), hit = new Set();
    for (const c of contacts) {
      hit.add(c.id);
      if (c.fault) move(v, c.id, c.sev === 2 ? -45 : -25, c.sev === 2 ? 'Gros contact avec toi' : 'Contact avec toi', round.gp);
    }
    // course propre a cote de lui : le respect monte doucement
    const me = res && res.order ? res.order.findIndex(o => o.id === 'player') : -1;
    if (me >= 0 && !res.order[me].dnf) for (const k of [me - 1, me + 1]) {
      const o = res.order[k];
      if (o && !o.dnf && !hit.has(o.id)) move(v, o.id, 7, (v.rel[o.id] || { v: 0 }).v >= 0 ? 'Belle bagarre, sans contact' : null, round.gp);
    }
    for (const [id, m] of Object.entries(moods(save))) if (m === 'rancune' && before[id] !== m) {
      const e = ev.entries.find(x => x.id === id);
      feed(save, round, 'ko', (e ? e.name : id) + ' t\'en veut', v.rel[id].why + ' au ' + round.gp + '. Attends-toi à des duels plus durs aux prochaines courses.');
    }
  }
}
// manche terminee : la rancune s'use, la suspension est purgee, la presse ecrit, les micros se tendent
function afterRound(save, roundIdx, standings) {
  if (!save.career && !save.myteam) return;
  const v = state(save), round = save.season.calendar[roundIdx], res = round.results && round.results.gp;
  if (!res || !res.order) return;
  const out = banned(save, roundIdx);
  const touched = new Set((res.contacts || []).map(c => c.id));
  for (const [id, r] of Object.entries(v.rel)) { if (!touched.has(id)) r.v = Math.trunc(r.v * 0.82); if (!r.v) delete v.rel[id]; }
  if (out) {
    v.permis = { pts: [], ban: null };
    feed(save, round, 'ok', 'Suspension terminée', 'Tu as manqué le ' + round.gp + '. Ton permis repart de zéro, tu reprends le volant à la prochaine course.');
  }
  v.itw = null;
  if (on(save, 'journal') && (!res.simulated || out)) v.unes = v.unes.concat([une(save, roundIdx, standings, out)]).slice(-40);
  if (on(save, 'interviews') && !res.simulated && !out) v.itw = interview(save, roundIdx, standings);
}

// ---------------------------------------------------------------- interviews
// trust : confiance de l'ecurie (carriere) ou reputation (Mon Ecurie) ; mate, rival, hit : relation avec ce pilote
const QUESTIONS = {
  contact: { q: c => 'Il y a eu un contact avec ' + c.hit + '. Qui est responsable ?', a: [
    { t: 'C\'est pour moi. J\'irai lui parler.', fx: { hit: 25, trust: 1 }, r: c => sur(c.hit) + ' apprécie le geste.' },
    { t: 'Un fait de course. On regardera les images.', fx: { trust: 1 }, r: () => 'Réponse prudente, l\'écurie est tranquille.' },
    { t: 'La porte s\'est fermée d\'un coup. Ce n\'est pas à moi de faire attention.', fx: { hit: -20, trust: -2 }, r: c => sur(c.hit) + ' a lu l\'interview et ne l\'oubliera pas.' }] },
  victime: { q: c => c.hit + ' t\'a touché pendant la course. Tu lui en veux ?', a: [
    { t: 'Non, ça arrive quand on se bat.', fx: { hit: 20 }, r: c => sur(c.hit) + ' te remercie en privé.' },
    { t: 'Je préfère parler de ma course.', fx: { trust: 1 }, r: () => 'Tu restes concentré, l\'écurie aime ça.' },
    { t: 'On ne conduit pas comme ça en course.', fx: { hit: -20 }, r: c => sur(c.hit) + ' te répondra en piste.' }] },
  win: { q: c => 'Victoire au ' + c.gp + ' ! À qui la dois-tu ?', a: [
    { t: 'À toute l\'équipe. La voiture était parfaite.', fx: { trust: 4, mate: 4 }, r: () => 'L\'usine est aux anges.' },
    { t: 'On profite ce soir, et demain on travaille.', fx: { trust: 2 }, r: () => 'Le patron hoche la tête, satisfait.' },
    { t: 'À moi. Personne n\'allait plus vite aujourd\'hui.', fx: { trust: -1, rival: -12, rep: 2 }, r: c => 'La phrase fait le tour du paddock.' + (c.rival ? ' ' + sur(c.rival) + ' a tout entendu.' : '') }] },
  podium: { q: c => 'Encore un podium. Le titre, tu y penses ?', a: [
    { t: 'Course par course. Le reste viendra.', fx: { trust: 2 }, r: () => 'Réponse de vieux renard.' },
    { t: 'L\'équipe mérite de se battre pour ça.', fx: { trust: 3, mate: 3 }, r: () => 'Le garage se sent soutenu.' },
    { t: 'Oui, et les autres feraient bien de s\'inquiéter.', fx: { rival: -12, rep: 2 }, r: c => (c.rival ? sur(c.rival) + ' en prend bonne note.' : 'Le message est passé.') }] },
  battu: { q: c => c.mate + ' finit devant toi avec la même voiture. Que s\'est-il passé ?', a: [
    { t: 'Rien à dire, c\'était mieux que moi. Bravo.', fx: { mate: 15, trust: 1 }, r: c => sur(c.mate) + ' vient te serrer la main.' },
    { t: 'On va comparer les données et progresser.', fx: { trust: 2, mate: 3 }, r: () => 'Les ingénieurs prennent rendez-vous.' },
    { t: 'On n\'avait pas la même stratégie, c\'est tout.', fx: { mate: -15, trust: -2 }, r: c => 'Ambiance froide dans le garage avec ' + sur(c.mate) + '.' }] },
  dnf: { q: () => 'Un abandon aujourd\'hui. Qu\'est-ce que tu dis à ton équipe ?', a: [
    { t: 'On gagne et on perd ensemble. On repart.', fx: { trust: 4 }, r: () => 'Les mécaniciens avaient besoin de l\'entendre.' },
    { t: 'Il faut comprendre, puis passer à autre chose.', fx: { trust: 1 }, r: () => 'La réunion de lundi sera longue.' },
    { t: 'Ça ne doit pas se reproduire.', fx: { trust: -4, rep: 1 }, r: () => 'Le patron n\'a pas aimé que ça se règle devant les caméras.' }] },
  remontee: { q: c => 'De la ' + c.grid + 'e à la ' + c.pos + 'e place. C\'est ta plus belle course ?', a: [
    { t: 'La stratégie était parfaite, merci au muret.', fx: { trust: 4 }, r: () => 'Les stratèges savourent.' },
    { t: 'Il en faut d\'autres comme celle-là.', fx: { trust: 2 }, r: () => 'On t\'attend au tournant.' },
    { t: 'Quand je pars devant, imaginez le résultat.', fx: { trust: -1, rep: 2 }, r: () => 'La presse adore, le garage un peu moins.' }] },
  mauvais: { q: c => 'P' + c.pos + ' aujourd\'hui. On attendait mieux de toi, non ?', a: [
    { t: 'Moi aussi. Le reste, c\'est du travail.', fx: { trust: 2 }, r: () => 'L\'écurie apprécie ta franchise.' },
    { t: 'Sur ce circuit, on savait que ce serait dur.', fx: {}, r: () => 'Personne n\'est vraiment convaincu.' },
    { t: 'La voiture n\'était pas au niveau.', fx: { trust: -5 }, r: () => 'À l\'usine, la phrase passe mal.' }] },
  normal: { q: c => 'P' + c.pos + ' à l\'arrivée. C\'est un bon résultat ?', a: [
    { t: 'Oui, on a tiré le maximum de la voiture.', fx: { trust: 2, mate: 2 }, r: () => 'Le garage est content.' },
    { t: 'C\'est un bon point de départ.', fx: { trust: 1 }, r: () => 'Rien à redire.' },
    { t: 'Non. Je vaux mieux que ça.', fx: { trust: -2, rep: 2 }, r: () => 'Une ambition qui fait parler.' }] },
};
const MEDIAS = ['Le Paddock', 'Radio Paddock', 'Grille Magazine', 'La Chicane', 'Drapeau à Damier'];
function context(save, roundIdx, standings) {
  const round = save.season.calendar[roundIdx], res = round.results.gp, me = resultOf(res);
  if (!me) return null;
  const name = id => ((res.drivers || {})[id] || {}).name || id;
  const D = standings.drivers, di = D.findIndex(d => d.id === 'player'), mateId = mateOf(save);
  const rv = D.slice(Math.max(0, di - 1)).find(d => d.id !== 'player' && d.id !== mateId);
  const mi = mateId ? res.order.findIndex(o => o.id === mateId) : -1;
  const c = res.contacts || [], mine = c.filter(x => x.fault).sort((a, b) => b.sev - a.sev)[0], his = c.filter(x => x.bf).sort((a, b) => b.sev - a.sev)[0];
  const rank = ((save.season.cfg.teams || {})[save.season.cfg.player.team] || {}).rank;
  return { gp: round.gp, pos: me.pos, dnf: me.dnf, grid: me.grid, of: res.order.length, mateId: mi >= 0 ? mateId : null, mate: mi >= 0 ? name(mateId) : null, battu: mi >= 0 && !res.order[mi].dnf && mi + 1 < me.pos,
    rivalId: rv ? rv.id : null, rival: rv ? rv.name : null, mine, his, expect: rank != null ? rank * 2 + 3 : 12, win: name(res.order[0].id), winTeam: ((res.drivers || {})[res.order[0].id] || {}).teamName || '', rank: di + 1, lead: D[0], me: di >= 0 ? D[di] : null, second: D[1] };
}
function interview(save, roundIdx, standings) {
  const c = context(save, roundIdx, standings);
  if (!c) return null;
  const r = U.rng('itw_' + save.id + '_' + save.season.label + '_' + roundIdx);
  const k = c.mine ? 'contact' : c.pos === 1 && !c.dnf ? 'win' : c.his ? 'victime' : c.dnf ? 'dnf' : c.grid && c.grid - c.pos >= 6 ? 'remontee' : c.pos <= 3 ? 'podium' : c.battu && r() < 0.6 ? 'battu' : c.pos > c.expect + 2 ? 'mauvais' : 'normal';
  const hit = c.mine || c.his, x = { gp: c.gp, pos: c.pos, grid: c.grid, mate: c.mate, rival: c.rival, hit: hit ? hit.name : null };
  return { season: save.season.label, roundIdx, k, x, ids: { mate: c.mateId, rival: c.rivalId, hit: hit ? hit.id : null }, media: pick(r, MEDIAS), gp: c.gp };
}
// question et reponses a montrer, sans dire ce que chaque reponse va changer
function itwView(save) {
  const i = save.vivant && save.vivant.itw;
  if (!i || !on(save, 'interviews') || i.season !== save.season.label) return null;
  const Q = QUESTIONS[i.k];
  return Q && { media: i.media, gp: i.gp, q: Q.q(i.x), answers: Q.a.map(a => a.t), done: i.done || null };
}
function answer(save, n) {
  const v = save.vivant, i = v && v.itw, a = i && QUESTIONS[i.k] && QUESTIONS[i.k].a[n];
  if (!a) throw new Error('Cette interview est passée');
  if (i.done) throw new Error('Tu as déjà répondu');
  const fx = a.fx, s = save.season, effects = [];
  const show = (t, d) => { if (d) effects.push({ t, d }); };
  if (save.career) {
    if (fx.trust && s.trust != null) { s.trustItw = clamp((s.trustItw || 0) + fx.trust, -15, 15); const t0 = s.trust; s.trust = clamp(s.trust + fx.trust, 0, 100); show('Confiance de l\'écurie', s.trust - t0); }
    if (fx.rep) { const r0 = save.career.rep || 0; save.career.rep = clamp(r0 + fx.rep, 0, 100); show('Réputation', save.career.rep - r0); }
  } else if (save.myteam) {
    const d = (fx.trust || 0) * 0.3 + (fx.rep || 0) * 0.5, r0 = save.myteam.rep || 0;
    save.myteam.rep = Math.round(clamp(r0 + d, 0, 100) * 10) / 10; show('Réputation', Math.round((save.myteam.rep - r0) * 10) / 10);
  }
  if (on(save, 'rancune')) for (const k of ['mate', 'rival', 'hit']) if (fx[k] && i.ids[k]) {
    move(v, i.ids[k], fx[k], fx[k] < 0 ? 'Ta phrase dans la presse' : 'Tes mots dans la presse', i.gp);
    show(i.x[k], fx[k]);
  }
  i.done = { n, text: a.t, react: a.r(i.x), effects };
  return i.done;
}

// ---------------------------------------------------------------- une du journal
function une(save, roundIdx, standings, out) {
  const round = save.season.calendar[roundIdx], res = round.results.gp, r = U.rng('une_' + save.id + '_' + save.season.label + '_' + roundIdx);
  const pl = save.vivantName || 'Le pilote', name = id => ((res.drivers || {})[id] || {}).name || id;
  const c = out ? null : context(save, roundIdx, standings), P = c ? name('player') : pl, S = sur(P);
  const win = name(res.order[0].id), W = sur(win), D = standings.drivers;
  const base = { season: save.season.label, year: save.season.year, round: round.round, total: save.season.calendar.length, gp: round.gp, flag: round.flag, date: round.date, car: res.car || null };
  const last = D[0], gap = D[1] ? Math.round((D[0].points - D[1].points) * 10) / 10 : 0;
  const champ = { t: 'Championnat', p: !last ? '' : last.name + ' mène avec ' + plural(last.points, 'point') + (gap ? ', ' + plural(gap, 'point') + ' devant ' + D[1].name + '.' : D[1] ? ', à égalité avec ' + D[1].name + '.' : '.') };
  const mi = c && c.mateId ? res.order.findIndex(o => o.id === c.mateId) : -1;
  const garage = mi < 0 ? null : { t: 'Dans le garage', p: c.mate + (res.order[mi].dnf ? ' abandonne.' : ' finit ' + (mi ? (mi + 1) + 'e' : 'premier') + (c.dnf ? '.' : c.battu ? ', devant ' + S + '.' : ', derrière ' + S + '.')) };
  if (out) return Object.assign(base, { tone: 'ko', head: 'Privé de volant', sub: 'Trop de points de permis : ' + S + ' manque le ' + round.gp + ', gagné par ' + win + '.', cols: [champ] });
  let head, sub, tone = '';
  const team = ((res.drivers || {}).player || {}).teamName || '';
  if (c.dnf) { tone = 'ko'; head = pick(r, ['Course gâchée', 'Fin de course pour ' + S, 'La désillusion']); sub = P + ' abandonne au ' + round.gp + ', gagné par ' + win + '.'; }
  else if (c.pos === 1) {
    tone = 'ok';
    const first = !(save.vivant.unes || []).some(u => u.pos === 1) && ((c.me || {}).wins || 0) <= 1 && !(save.career && save.career.wins);
    head = first ? pick(r, ['Première victoire !', S + ' ouvre son compteur']) : pick(r, [S + ' intouchable', 'Le jour de ' + S, S + ' sur le toit du monde']);
    sub = P + ' s\'impose au ' + round.gp + ' pour ' + team + (c.grid && c.grid > 3 ? ', depuis la ' + c.grid + 'e place' : '') + '.';
  } else if (c.mine && c.mine.sev === 2) { tone = 'ko'; head = pick(r, ['Le choc', S + ' au cœur de la polémique', 'Carton rouge ?']); sub = 'Gros contact entre ' + P + ' et ' + c.mine.name + '. ' + S + ' finit ' + c.pos + 'e, ' + W + ' gagne.'; }
  else if (c.pos <= 3) { tone = 'ok'; head = pick(r, [S + ' sur la boîte', 'Un podium qui compte', S + ' répond présent']); sub = c.pos + 'e au ' + round.gp + ' derrière ' + (c.pos === 2 ? win : W + ' et ' + sur(name(res.order[1].id))) + '.'; }
  else if (c.grid && c.grid - c.pos >= 6) { tone = 'ok'; head = pick(r, ['La remontée', S + ' passe tout le monde']); sub = 'De la ' + c.grid + 'e à la ' + c.pos + 'e place : ' + P + ' anime le ' + round.gp + '.'; }
  else if (c.pos <= 10) { head = pick(r, [W + ' gagne, ' + S + ' dans les points', S + ' limite la casse', 'Des points pour ' + S]); sub = P + ' termine ' + c.pos + 'e du ' + round.gp + '. Victoire de ' + win + '.'; }
  else { tone = 'ko'; head = pick(r, ['Dimanche à oublier', S + ' loin du compte', 'Mais où est ' + S + ' ?']); sub = P + ' finit ' + c.pos + 'e du ' + round.gp + ', loin de ' + win + '.'; }
  const cols = [champ];
  if (res.permis) cols.push({ t: 'Permis', p: res.permis.total >= PERMIS_MAX ? 'Trop de points de pénalité : ' + S + ' manquera la prochaine course.' : S + ' prend ' + plural(res.permis.add, 'point') + ' de pénalité. Total : ' + res.permis.total + ' sur ' + PERMIS_MAX + '.' });
  else if (c.mine) cols.push({ t: 'Accrochage', p: c.mine.name + ' en veut à ' + S + ' après leur contact.' });
  if (garage) cols.push(garage);
  if (c.me && last && last.id !== 'player') cols.push({ t: 'Et ' + S + ' ?', p: c.rank + (c.rank === 1 ? 'er' : 'e') + ' du championnat, à ' + plural(Math.round((last.points - c.me.points) * 10) / 10, 'point') + ' de ' + last.name + '.' });
  return Object.assign(base, { tone, pos: c.dnf ? null : c.pos, head, sub, cols: cols.slice(0, 3) });
}

// ---------------------------------------------------------------- imprevus de course (jeu)
// probleme a gerer : tire avant le depart. at = fraction de course ou il arrive. Une piece usee (puFail) devient elle aussi un probleme a gerer.
const PEPINS = ['drs', 'chauffe', 'boite'];
function pepin(save, ev, puFail) {
  if (!on(save, 'pepins')) return null;
  const race = (ev.sessions || []).find(x => x.type === 'R');
  if (!race) return null;
  if (puFail) return { kind: puFail.kind === 'gb' ? 'boite' : 'chauffe', at: Math.max(0.05, Math.round((puFail.frac - 0.1) * 100) / 100), fatal: true };
  if ((race.laps || 0) < 5) return null;
  const r = U.rng('pepin_' + ev.id);
  if (r() >= 0.22) return null;
  return { kind: pick(r, (save.season.year || 0) >= 2011 ? PEPINS : PEPINS.slice(1)), at: Math.round((0.2 + r() * 0.45) * 100) / 100, fatal: false };
}
// niveau des mecaniciens (0 a 100) : l'usine de Mon Ecurie, sinon le rang de l'ecurie
function mecanos(save) {
  if (!on(save, 'standsVivants')) return null;
  if (save.myteam) return clamp(35 + 20 * ((save.myteam.buildings || {}).factory || 0), 0, 100);
  const cfg = (save.season || {}).cfg || {}, rank = ((cfg.teams || {})[(cfg.player || {}).team] || {}).rank;
  return rank == null ? 60 : clamp(Math.round(92 - rank * 6), 30, 95);
}

// ---------------------------------------------------------------- ce que l'ecran montre
function view(save, names) {
  if (!save.season || (save.type !== 'career' && save.type !== 'myteam')) return null;
  const v = save.vivant || {}, out = {};
  const nx = (save.season.calendar || []).find(r => !['done', 'skipped', 'missing'].includes(r.status)), date = nx && nx.date;
  if (on(save, 'permis')) {
    const p = v.permis || { pts: [] }, list = active({ permis: p }, date);
    out.permis = { max: PERMIS_MAX, total: Math.min(PERMIS_MAX, total(list)), ban: !!p.ban, list: list.slice(-6).reverse() };
  }
  if (on(save, 'rancune')) out.relations = Object.entries(v.rel || {}).filter(([, r]) => Math.abs(r.v) >= 10).map(([id, r]) => Object.assign({ id, name: id, color: null, v: r.v, mood: mood(r.v), why: r.why || '', gp: r.gp || '' }, (names || {})[id])).sort((a, b) => a.v - b.v);
  out.itw = itwView(save);
  if (on(save, 'journal')) out.unes = (v.unes || []).slice().reverse();
  return out;
}

module.exports = { on, banned, replace, moods, applyMoods, afterStep, afterRound, interview, itwView, answer, une, pepin, mecanos, view, pointsFor, PERMIS_MAX, QUESTIONS };
