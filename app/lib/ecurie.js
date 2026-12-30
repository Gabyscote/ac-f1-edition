'use strict';
// Mon Ecurie : partir de zero, developper la voiture piece par piece, sponsors, installations, livrees (normale et speciales) et passage d'une annee a l'autre.
// La voiture est notee comme celles des autres ecuries (100 = la meilleure de l'annee) : moteur (bride) et chassis (lest) a part.
const U = require('./util');
const CI = require('./donnees/circuits');
const Seasons = require('./seasons');
const GRID = require('./grid');

const MAX = 5;
const CAP = 30;         // M€ gardes d'une saison a l'autre
const TOP = 101;        // voiture entierement developpee : un souffle devant la meilleure de l'annee
// part de chaque domaine dans la note « chassis » (le moteur est a part)
const AREAS = {
  engine:      { label: 'Moteur', desc: 'Puissance, vitesse de pointe', cost: 5, project: true },
  aero:        { label: 'Aérodynamique', desc: 'Vitesse en virage', cost: 4.5, share: 0.45, project: true },
  chassis:     { label: 'Châssis', desc: 'Poids et freinage', cost: 3.5, share: 0.3, project: true },
  suspension:  { label: 'Suspension', desc: 'Motricité en sortie de virage', cost: 3, share: 0.25, project: true },
  reliability: { label: 'Fiabilité', desc: 'Moteurs et boîtes qui s\'usent moins vite', cost: 2.5, project: true },
  driver:      { label: 'Coéquipier', desc: 'Entraînement : +1,5 niveau pour ton coéquipier', cost: 3 },
};
const BUILDINGS = {
  factory:   { label: 'Usine', desc: 'Moins de pièces ratées, et un projet de plus au niveau 2', costs: [8, 14, 22] },
  tunnel:    { label: 'Bureau d\'études', desc: 'Pièces 8 % moins chères par niveau', costs: [8, 14, 22] },
  marketing: { label: 'Marketing', desc: 'Sponsors : +12 % par niveau', costs: [6, 11, 18] },
};
// une seule voiture dans les points (ou sur le podium) doit deja rapporter plus que le contrat sur, et aucune nettement moins
const SPONSORS = {
  safe:   { label: 'Contrat sûr', desc: 'La même somme à chaque course', race: 2.4 },
  points: { label: 'Contrat aux points', desc: 'Une prime pour chaque voiture dans les points', race: 1.2, bonus: 1.8, top: 10 },
  podium: { label: 'Contrat ambitieux', desc: 'Peu d\'argent, mais une grosse prime pour chaque voiture sur le podium', race: 0.5, bonus: 6, top: 3 },
};
const LEVELS = { easy: { budget: 30, behind: 2, rep: 30 }, normal: { budget: 20, behind: 5, rep: 20 }, hard: { budget: 12, behind: 9, rep: 10 } };
const r1 = x => Math.round(x * 10) / 10;

// ---------------------------------------------------------------- livrees
// mots francais en plus de ceux de seasons.js, et pays : une livree « Germany » sert aussi au Nurburgring si Hockenheim n'est pas au calendrier
const FR = { bahrein: 'bahrain', djeddah: 'jeddah', australie: 'melbourne', chine: 'shanghai', japon: 'suzuka', espagne: 'barcelona', autriche: 'austria', angleterre: 'silverstone', hongrie: 'hungaroring',
  belgique: 'spa', italie: 'monza', azerbaidjan: 'baku', singapour: 'singapore', mexique: 'mexico', bresil: 'interlagos', turquie: 'istanbul', allemagne: 'hockenheim', bakou: 'baku', austin: 'cota', portugal: 'portimao' };
const COUNTRY = new Set(['germany', 'german', 'allemagne', 'france', 'french', 'italy', 'italian', 'italie', 'spain', 'spanish', 'espagne', 'austria', 'autriche', 'japan', 'japanese', 'japon', 'britain', 'british', 'angleterre']);

function circuitOf(sk) {
  for (const txt of [sk.id, sk.name]) {
    const c = Seasons.circuitOfName(txt) || Seasons.tokens(txt).map(t => FR[t]).find(Boolean);
    if (c) return { circuit: c, country: Seasons.tokens(txt).some(t => COUNTRY.has(t)) };
  }
  return null;
}
const GENERIC = new Set(['racing', 'team', 'formula', 'motorsport', 'motorsports', 'scuderia', 'ecurie', 'equipe', 'grand', 'prix', 'white', 'black', 'silver']);
function marksOf(name) { return Seasons.tokens(name).filter(t => t.length >= 4 && !GENERIC.has(t)); }
const surname = n => Seasons.tokens(n).pop() || '';

// Livrees de l'ecurie sur une voiture : { player: {base, specials:[{skin, circuit, country}]}, mates: [{name, number, nat, base, specials}] }
// own : identifiants des livrees du joueur sur cette voiture ; base : livree imposee
function liveries(car, teamName, own, base) {
  const marks = marksOf(teamName), out = { player: null, mates: [] };
  if (!car || !marks.length) return out;
  const mine = new Set(own || []), groups = {};
  for (const sk of Object.values(car.skins || {})) {
    if (sk.generated || /^[_.]/.test(sk.id)) continue; // « _a_supprimer… », « _sauvegarde… »
    const words = new Set(Seasons.tokens(sk.id + ' ' + (sk.team || '')));
    if (!marks.some(m => words.has(m))) continue;
    const num = String(sk.number || '').replace(/\D/g, '');
    const key = mine.has(sk.id) ? 'player' : num ? 'n' + (+num) : 'p' + surname(sk.driver || sk.id);
    (groups[key] = groups[key] || []).push(sk);
  }
  for (const [key, list] of Object.entries(groups)) {
    const all = list.map(sk => Object.assign({ skin: sk.id, name: sk.name || sk.id, driver: sk.driver || '', number: String(sk.number || ''), nat: sk.country || '' }, circuitOf(sk)));
    const plain = all.filter(x => !x.circuit).sort((a, b) => alt(a.skin) - alt(b.skin) || a.skin.length - b.skin.length);
    // partie commencee avec une speciale faute de mieux : la livree normale prend sa place des qu'elle est installee
    const first = (key === 'player' && base && all.find(x => x.skin === base && (!x.circuit || !plain.length))) || plain[0] || all[0];
    const g = { base: first.skin, specials: all.filter(x => x.circuit && x.skin !== first.skin), all };
    if (key === 'player') out.player = g;
    else out.mates.push(Object.assign(g, { name: first.driver || first.name, number: first.number, nat: first.nat }));
  }
  return out;
}
function alt(id) { return Seasons.tokens(id).some(t => /^(alt\d*|v[2-9]|old|test|special|wet)$/.test(t)) ? 1 : 0; }

function special(group, round) {
  if (!group || !round) return null;
  const c = round.circuit || round.event;
  const hit = group.specials.find(x => x.circuit === c);
  if (hit) return hit.skin;
  const ct = (CI.circuit(c) || {}).country;
  const near = ct && group.specials.find(x => x.country && (CI.circuit(x.circuit) || {}).country === ct);
  return near ? near.skin : null;
}
function matesLivery(liv, mate) {
  if (!mate) return null;
  const s = surname(mate.name);
  return liv.mates.find(g => (s && surname(g.name) === s) || (mate.custom && g.number && g.number === String(mate.number))) || null;
}
// livree d'attente, tant que la tienne n'est pas posee : une vraie equipe de la marque d'abord, les livrees d'essai ou unies en dernier
function standIns(car) {
  const rank = sk => { const t = Seasons.tokens(sk.id + ' ' + (sk.name || '') + ' ' + (sk.team || '')).join(' ');
    return /manthey|grello|penske/.test(t) ? 0 : /\b(test|template|blank|plain|default|carbon|white|black|grey|gray|red|blue|unie?)\b/.test(t) ? 2 : 1; };
  return Object.values(car.skins || {}).filter(s => !s.generated && !/^[_.]/.test(s.id)).map((s, i) => [rank(s), i, s.id]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(x => x[2]);
}
const ownOn = (ctx, car) => (ctx.playerSkins || []).filter(x => x.car === car).map(x => x.skin);

// livrees d'une manche : celle du joueur et celle du coequipier
function forRound(ctx, save, team, round, on) {
  const mt = save.myteam || { mate: save.mate }; // course a cote : meme coequipier
  const car = ctx.content && ctx.content.cars[team.car];
  const liv = liveries(car, team.name, ownOn(ctx, team.car), team.baseSkin);
  const pick = (mt.liveries || {})[team.car + '|' + (round && (round.circuit || round.event))];
  const chosen = pick && car && car.skins[pick] ? pick : null;
  const spec = on === false ? null : special(liv.player, round);
  const out = { liv, player: null, special: false, manual: !!chosen, mate: null, mateBase: null };
  if (liv.player) {
    out.player = chosen || spec || liv.player.base;
    out.special = out.player !== liv.player.base;
  }
  const g = matesLivery(liv, mt.mate), any = g || liv.mates[0];
  if (any) {
    // le coequipier suit : speciale du meme circuit que la tienne, sinon sa livree normale
    const mineC = liv.player && liv.player.specials.find(x => x.skin === out.player);
    const s = !out.special ? null : (mineC && (any.specials.find(x => x.circuit === mineC.circuit) || {}).skin) || special(any, round);
    if (g) out.mate = s || g.base; else out.mateBase = s || any.base;
  }
  return out;
}

// autre championnat : le plateau est fait des livrees installees, donc aussi des notres. Le coequipier roule deja avec toi :
// son double devient un pilote invente, et aucun adversaire ne garde une livree de l'ecurie (les identifiants restent, pour les parties commencees)
function withoutOurs(ctx, pack, cfg) {
  const own = pack && ((cfg || {}).extraTeams || []).find(t => t.id === 'own'), mateId = own && ((cfg.seats || {}).own || [])[1];
  const mate = mateId && (cfg.extraDrivers || []).find(d => d.id === mateId), car = own && ctx.content && ctx.content.cars[own.car];
  if (!car || !mate) return pack;
  const liv = liveries(car, own.name, ownOn(ctx, own.car), own.baseSkin), g = matesLivery(liv, mate);
  const ours = new Set([liv.player, g].filter(Boolean).flatMap(x => x.all.map(k => k.skin)));
  const all = pack.teams.flatMap(t => t.drivers), who = Seasons.tokens(mate.name).join(' '), same = d => Seasons.tokens(d.name).join(' ') === who;
  if (!all.some(d => ours.has(d.skin) || same(d))) return pack;
  const spare = Array.from(new Set(all.map(d => d.skin).filter(s => !ours.has(s))));
  if (!spare.length) spare.push(...standIns(car).filter(s => !ours.has(s)));
  const names = new Set(all.map(d => d.name)), nums = new Set(all.map(d => String(+d.number || '')).concat(String(+mate.number || '')));
  let n = 0;
  const swap = d => {
    if (!ours.has(d.skin) && !same(d)) return d;
    const out = Object.assign({}, d);
    if (ours.has(d.skin) && spare.length) out.skin = spare[n++ % spare.length];
    if (same(d)) {
      let f, k = 0; do { f = Seasons.fictionalDriver('double_' + d.id + '_' + k); } while (names.has(f.name) && ++k < 30);
      let num = 2; while (nums.has(String(num))) num++;
      names.add(f.name); nums.add(String(num));
      Object.assign(out, { name: f.name, nat: f.nat, number: String(num) });
    }
    return out;
  };
  return Object.assign({}, pack, { teams: pack.teams.map(t => {
    const drivers = t.drivers.map(swap);
    return drivers.every((d, i) => d === t.drivers[i]) ? t : Object.assign({}, t, { drivers }, t.name.toLowerCase() === own.name.toLowerCase() ? { name: 'Écurie privée', fullName: 'Écurie privée' } : {});
  }) });
}

// avant de construire la grille : livrees de la manche sur l'ecurie creee par le joueur
function dress(ctx, save, cfg, round, specialOn) {
  if (!(cfg.extraTeams || []).length) return cfg;
  return Object.assign({}, cfg, { extraTeams: cfg.extraTeams.map(t => {
    if (t.id !== (cfg.player || {}).team) return t;
    const r = forRound(ctx, save, t, round, specialOn);
    return Object.assign({}, t, { livPlayer: r.player, livMate: r.mate, livMateBase: r.mateBase });
  }) });
}

// Ecurie du joueur devinee dans ses livrees installees (« Porsche ») et saisons ou elle est prete
function proposal(ctx) {
  const skip = new Set(Seasons.tokens((ctx.profile || {}).name).concat((ctx.profile || {}).tokens || []).map(x => String(x).toLowerCase()));
  const inPacks = new Set((ctx.packs || []).flatMap(p => p.cars || []));
  const seen = {};
  for (const x of ctx.playerSkins || []) {
    if (!inPacks.has(x.car) || x.lineage || /^[_.]/.test(x.skin)) continue;
    const sk = ctx.content.cars[x.car].skins[x.skin] || {};
    const drv = new Set(Seasons.tokens(sk.driver));
    for (const w of new Set(marksOf(x.skin + ' ' + (x.team || '')))) if (!/^\d+$/.test(w) && !skip.has(w) && !drv.has(w) && !circuitOf({ id: w })) (seen[w] = seen[w] || new Set()).add(x.car);
  }
  const best = Object.entries(seen).sort((a, b) => b[1].size - a[1].size || a[0].localeCompare(b[0]))[0];
  if (!best) return null;
  const name = best[0][0].toUpperCase() + best[0].slice(1);
  // coequipier habituel : celui qui a sa livree sur le plus de voitures, meme s'il n'en a pas sur la saison choisie
  const pals = {};
  for (const id of best[1]) for (const m of liveries(ctx.content.cars[id], name, ownOn(ctx, id)).mates) {
    const p = pals[surname(m.name)] = pals[surname(m.name)] || { name: m.name, number: m.number, n: 0 };
    p.n++;
  }
  const pal = Object.values(pals).sort((a, b) => b.n - a.n)[0];
  return { name, color: best[0] === 'porsche' ? '#d5001c' : '#00b4ff', mate: pal ? { name: pal.name, number: pal.number } : null, packs: packsFor(ctx, name) };
}
// Saisons jouables, avec les livrees de l'ecurie trouvees dessus
function packsFor(ctx, name, from) {
  return (ctx.packs || []).filter(p => !p.custom && p.year >= (from || 0)).map(p => {
    let hit = null;
    for (const id of p.cars || []) {
      const l = liveries(ctx.content.cars[id], name, ownOn(ctx, id));
      if (l.player) { hit = { car: id, skin: l.player.base, specials: l.player.specials.map(x => x.circuit), mates: l.mates.map(m => ({ name: m.name, number: m.number })) }; break; }
    }
    return { id: p.id, year: p.year, label: p.label, source: p.source, ready: !!hit, livery: hit };
  }).sort((a, b) => a.year - b.year || b.ready - a.ready);
}

// ---------------------------------------------------------------- creation et saisons
function worstRating(pack) { const l = pack.teams.filter(t => t.official).map(t => t.rating).filter(x => x != null); return l.length ? Math.min(...l) : 80; }

function refOf(pack, car) { const d = pack.teams.find(t => t.car === car); return pack.kind === 'single' ? 100 : d && d.rating || 100; }
// meme saison, autres voitures : developpement garde
function changeCar(save, pack, o) {
  const mt = save.myteam, t = teamOf(save);
  mt.chassis = o.car; mt.ref = refOf(pack, o.car);
  mt.baseSkin = o.skin || (pack.teams.find(x => x.car === o.car) || { drivers: [{}] }).drivers[0].skin;
  Object.assign(t, { car: o.car, baseSkin: mt.baseSkin, baseNumber: null, mateSkin: null, mateNumber: null });
  apply(save);
}

// place l'ecurie dans une saison : equipe, baquets, voiture de depart
function seasonSetup(ctx, mt, pack, o) {
  const car = ctx.content.cars[o.car];
  if (!car) throw new Error('Châssis introuvable');
  const skins = Object.keys(car.skins).filter(k => !car.skins[k].generated);
  const auto = liveries(car, mt.name, ownOn(ctx, o.car));
  const baseSkin = o.skin && car.skins[o.skin] ? o.skin : auto.player ? auto.player.base : skins[0];
  // livree empruntee a un pilote du plateau : son coequipier sert a repeindre le numero
  let baseNumber = null, mateSkin = null, mateNumber = null;
  for (const t of pack.teams) {
    const ds = t.drivers.concat(t.reserves || []);
    const i = ds.findIndex(d => d.car === o.car && d.skin === baseSkin);
    if (i < 0) continue;
    baseNumber = ds[i].number;
    const m = ds.find((d, k) => k !== i && d.car === o.car && d.number && d.number !== baseNumber);
    if (m) { mateSkin = m.skin; mateNumber = m.number; }
    break;
  }
  // meme voiture pour tous : on se mesure a la meilleure ecurie ; sinon la limite est celle du chassis choisi
  mt.ref = refOf(pack, o.car);
  mt.start = r1(Math.max(60, Math.min(worstRating(pack), mt.ref) - LEVELS[mt.level].behind));
  mt.chassis = o.car; mt.baseSkin = baseSkin;
  const team = { id: 'myteam', lineage: null, name: mt.name, fullName: mt.name, color: mt.color, car: o.car, baseSkin, baseNumber, mateSkin, mateNumber, official: true, extra: true };
  const seats = GRID.defaultSeats(pack);
  const pool = GRID.driverPool(pack, []);
  const cfg = { seats, extraDrivers: [], teams: {}, ratings: {}, extraTeams: [team] };
  const mate = mt.mate;
  if (mate) {
    if (pool[mate.id]) { mate.base = pool[mate.id].rating || mate.base || 78; mate.custom = false; }
    else cfg.extraDrivers.push({ id: mate.id, name: mate.name, nat: mate.nat || '', number: mate.number || '', rating: mate.base || 78, car: null, skin: null, variants: {} });
  }
  // le coequipier quitte son ancien baquet
  if (mate) for (const [tid, arr] of Object.entries(seats)) {
    const i = arr.indexOf(mate.id);
    if (i >= 0) { arr[i] = null; o.fillSeat(cfg, tid, i); }
  }
  cfg.seats.myteam = [null, mate ? mate.id : null];
  for (const t of pack.teams) if (t.official) cfg.teams[t.id] = { rating: t.rating, baseRating: t.rating, rank: t.rank };
  return cfg;
}

function found(ctx, body, pack) {
  const L = LEVELS[body.level] ? body.level : 'normal';
  const name = String(body.teamName || '').trim() || 'Mon Écurie';
  let mate = null;
  if (body.customMate && String(body.customMate.name || '').trim()) {
    const n = String(body.customMate.name).trim();
    mate = { id: 'ami_' + U.slug(n), name: n, number: String(body.customMate.number || '').replace(/\D/g, '').slice(0, 3), nat: body.customMate.nat || 'FRA', base: 80, custom: true };
  } else {
    const d = GRID.driverPool(pack, [])[body.teammate];
    if (!d) throw new Error('Choisis un coéquipier');
    mate = { id: d.id, name: d.name, number: d.number, nat: d.nat, base: d.rating || 78 };
  }
  return { v: 2, level: L, name, color: body.color || '#00b4ff', mate, budget: LEVELS[L].budget, rep: LEVELS[L].rep, rd: { engine: 0, aero: 0, chassis: 0, suspension: 0, reliability: 0, driver: 0 },
    buildings: { factory: 0, tunnel: 0, marketing: 0 }, projects: [], sponsor: null, liveries: {}, format: [25, 50, 75, 100].includes(+body.format) ? +body.format : 100, log: [], feed: [] };
}

// debut de saison : objectif, sponsor a choisir, copie de depart (« Recommencer la saison »)
function startSeason(save, pack) {
  const mt = save.myteam;
  mt.sponsor = null; mt.projects = [];
  apply(save);
  const mine = teamOf(save).rating;
  const ahead = pack.teams.filter(t => t.official && t.rating > mine).length;
  const n = pack.teams.filter(t => t.official).length + 1;
  const target = Math.max(1, Math.min(n - 1, ahead + 1)); // ce que vaut la voiture au depart, jamais la derniere place
  mt.objective = { target, label: target === 1 ? 'Être champion constructeurs' : 'Finir dans les ' + target + ' premières écuries', bonus: r1(6 + (n - target) * 0.8) };
  delete mt.snap;
  mt.snap = JSON.stringify(mt);
}
function restart(save) {
  if (!save.myteam || !save.myteam.snap) return;
  const snap = save.myteam.snap;
  save.myteam = Object.assign(JSON.parse(snap), { snap });
  apply(save);
}

// saison suivante : nouvelle voiture, donc une partie de l'avance est perdue (un niveau par domaine, deux en haut de l'echelle ou les autres copient)
// et plafond budgetaire : sans lui, une ecurie qui gagne n'a plus aucun choix a faire
function nextSeason(save, sameYear) {
  const mt = save.myteam, lost = [];
  if (!sameYear) for (const k of ['engine', 'aero', 'chassis', 'suspension']) if (mt.rd[k] > 0) { mt.rd[k] -= mt.rd[k] >= 4 ? 2 : 1; lost.push(AREAS[k].label); }
  if (mt.budget > CAP) pay(mt, r1(CAP - mt.budget), 'Plafond budgétaire : ' + CAP + ' M€ gardés pour la nouvelle saison');
  return lost;
}

function teamOf(save) { return (save.season.cfg.extraTeams || []).find(t => t.id === 'myteam') || {}; }

// anciennes parties Mon Ecurie (4 ameliorations) : converties vers les nouveaux domaines
function ensure(save) {
  const mt = save.myteam;
  if (!mt || mt.v === 2) return false;
  const old = mt.rd || {}, t = teamOf(save), k = x => Math.min(MAX, Math.round((x || 0) * MAX / 8));
  const mateId = ((save.season.cfg.seats || {}).myteam || [])[1];
  Object.assign(mt, { v: 2, level: { 15: 'easy', 45: 'hard' }[mt.startBallast] || 'normal', start: Math.min(t.rating || 80, 80), ref: 100, rep: 30, buildings: { factory: 0, tunnel: 0, marketing: 0 }, projects: [], sponsor: null, liveries: {}, format: 100, feed: [],
    log: (mt.log || []).map(l => l.amount != null ? l : { amount: l.earned, label: 'R' + l.round + ' · ' + l.gp }),
    rd: { engine: k(old.engine), aero: k(old.chassis), chassis: k(old.chassis), suspension: k(old.chassis), reliability: Math.min(MAX, old.reliability || 0), driver: Math.min(MAX, old.driver || 0) },
    mate: mateId ? { id: mateId, base: mt.mateBase || 78 } : null });
  apply(save);
  return true;
}

// coequipier change dans « Grille & mercato »
function syncMate(save, pack) {
  const mt = save.myteam;
  if (!mt || !pack) return;
  const id = (save.season.cfg.seats.myteam || [])[1];
  if (!id) { mt.mate = null; return; }
  if (mt.mate && mt.mate.id === id && mt.mate.name) return;
  const d = GRID.driverPool(pack, save.season.cfg.extraDrivers)[id];
  if (!d) return;
  if (mt.mate && mt.mate.id !== id) delete save.season.cfg.ratings[mt.mate.id];
  mt.mate = { id, name: d.name, number: d.number, nat: d.nat, base: d.rating || 78 };
  apply(save);
}

// note de la voiture d'apres les niveaux : lue par grid.build (moteur -> bride, chassis -> lest)
function perfOf(mt, rd) {
  const span = TOP - mt.start;
  const ch = ['aero', 'chassis', 'suspension'].reduce((s, k) => s + AREAS[k].share * (rd[k] || 0) / MAX, 0);
  return { power: r1(mt.start + span * (rd.engine || 0) / MAX), chassis: r1(mt.start + span * ch), ref: mt.ref };
}
function apply(save) {
  const mt = save.myteam, t = mt && teamOf(save);
  if (!mt || !t.id) return;
  t.perf = perfOf(mt, mt.rd);
  t.rating = r1((t.perf.power + t.perf.chassis) / 2);
  t.reliability = 1 + 0.15 * (mt.rd.reliability || 0);
  delete t.handicap;
  const mateId = (save.season.cfg.seats.myteam || [])[1];
  if (mateId) save.season.cfg.ratings[mateId] = Math.min(98, ((mt.mate && mt.mate.base) || 78) + 1.5 * (mt.rd.driver || 0));
}
// usure des moteurs et boites : note de fiabilite a la place de la note de la voiture
function partsRating(save) { return 78 + 4.4 * ((save.myteam && save.myteam.rd.reliability) || 0); }

// ---------------------------------------------------------------- argent, projets, sponsors
function pay(mt, amount, label) {
  mt.budget = r1(mt.budget + amount);
  mt.log = (mt.log || []).concat([{ amount: r1(amount), label }]).slice(-60);
}
// bonus d'une course a cote (autre championnat) ; saison courte : moins de courses, mais mieux payees
function sideIncome(save, b, label) {
  const mt = save.myteam, money = r1(b.money * raceFactor(save));
  if (money) pay(mt, money, label);
  mt.rep = r1(Math.min(100, (mt.rep || 0) + b.rep));
  return { money, rep: b.rep };
}
function slots(mt) { return 2 + (mt.buildings.factory >= 2 ? 1 : 0); }
function costOf(mt, k) {
  const a = AREAS[k], lvl = mt.rd[k] || 0;
  return r1(a.cost * (1 + lvl * 0.6) * (a.project ? 1 - 0.08 * mt.buildings.tunnel : 1));
}
const delayOf = lvl => (lvl >= 2 ? 2 : 1); // courses avant de recevoir la piece
const raceFactor = save => Math.min(3, Math.max(0.6, 16 / Math.max(1, save.season.calendar.length))); // saison courte : autant d'argent au total

function buy(save, k) {
  const mt = save.myteam, a = AREAS[k];
  if (!mt || !a) throw new Error('Amélioration inconnue');
  const lvl = mt.rd[k] || 0;
  if (lvl >= MAX) throw new Error('Niveau maximum atteint');
  if (mt.projects.some(p => p.area === k)) throw new Error('Une pièce est déjà en fabrication dans ce domaine');
  if (a.project && mt.projects.length >= slots(mt)) throw new Error('Ton usine est déjà occupée (' + slots(mt) + ' projets à la fois)');
  const cost = costOf(mt, k);
  if (mt.budget < cost) throw new Error('Budget insuffisant (' + cost + ' M€ nécessaires)');
  pay(mt, -cost, a.label + ' niveau ' + (lvl + 1));
  if (!a.project) { mt.rd[k] = lvl + 1; apply(save); return { cost, level: lvl + 1, now: true }; }
  mt.projects.push({ area: k, level: lvl + 1, left: delayOf(lvl) });
  return { cost, level: lvl + 1, left: delayOf(lvl) };
}
function build(save, k) {
  const mt = save.myteam, b = BUILDINGS[k];
  if (!mt || !b) throw new Error('Installation inconnue');
  const lvl = mt.buildings[k] || 0;
  if (lvl >= b.costs.length) throw new Error('Niveau maximum atteint');
  if (mt.budget < b.costs[lvl]) throw new Error('Budget insuffisant (' + b.costs[lvl] + ' M€ nécessaires)');
  pay(mt, -b.costs[lvl], b.label + ' niveau ' + (lvl + 1));
  mt.buildings[k] = lvl + 1;
  return { cost: b.costs[lvl], level: lvl + 1 };
}
function sponsorValue(save, k) {
  const mt = save.myteam, s = SPONSORS[k], f = (0.8 + mt.rep / 100 * 0.8) * (1 + 0.12 * mt.buildings.marketing) * raceFactor(save);
  return { race: r1(s.race * f), bonus: s.bonus ? r1(s.bonus * f) : 0 };
}
const started = save => save.season.calendar.some(r => r.status === 'done' || Object.keys(r.results || {}).length);
function sign(save, k) {
  if (!SPONSORS[k]) throw new Error('Sponsor inconnu');
  if (save.myteam.sponsor && started(save)) throw new Error('Contrat signé pour toute la saison');
  save.myteam.sponsor = k;
}
function setLivery(ctx, save, circuit, skin) {
  const mt = save.myteam, car = ctx.content.cars[mt.chassis];
  const key = mt.chassis + '|' + circuit;
  mt.liveries = mt.liveries || {};
  if (!skin) delete mt.liveries[key];
  else if (car && car.skins[skin]) mt.liveries[key] = skin;
  else throw new Error('Livrée introuvable');
}

function news(save, round, kind, title, text) {
  const mt = save.myteam;
  mt.feed = (mt.feed || []).concat([{ season: save.season.label, round: round.round, gp: round.gp, after: true, kind, title, text }]).slice(-60);
}

function afterRound(save, roundIdx, standings) {
  const mt = save.myteam, round = save.season.calendar[roundIdx];
  ensure(save);
  if (!mt.sponsor) mt.sponsor = 'safe';
  const f = raceFactor(save), sp = SPONSORS[mt.sponsor], val = sponsorValue(save, mt.sponsor);
  let prize = 0, bonus = 0, best = null;
  for (const [step, res] of Object.entries(round.results || {})) (res.order || []).forEach((o, i) => {
    const info = (res.drivers || {})[o.id];
    if (!info || info.team !== 'myteam' || o.dnf) return;
    prize += Math.max(0, 12 - i) * 0.3 * (step === 'sprint' ? 0.3 : 1);
    if (step !== 'gp') return;
    if (sp.top && i < sp.top) bonus += val.bonus;
    if (best == null || i + 1 < best) best = i + 1;
  });
  pay(mt, r1((1.5 + prize) * f), 'R' + round.round + ' · ' + round.gp + ' : dotation et résultats');
  pay(mt, r1(val.race + bonus), 'Sponsor' + (bonus ? ' (avec prime)' : ''));
  if (mt.mate) pay(mt, -r1(mateSalary(mt) * f), 'Salaire de ' + (mt.mate.name || 'ton coéquipier'));
  // reputation : resultat compare a ce que vaut la voiture
  const teams = Object.values(save.season.cfg.teams).map(t => t.rating).filter(x => x != null);
  const expect = teams.filter(x => x > teamOf(save).rating).length * 2 + 1;
  mt.rep = Math.round(U.clamp(mt.rep + (best == null ? -0.8 : U.clamp((expect - best) * 0.5, -0.8, 3) + (best === 1 ? 2 : best <= 3 ? 1 : 0)), 0, 100) * 10) / 10;
  try { mt.feed = (mt.feed || []).concat(require('./extra').raceMessages(save, roundIdx, standings)).slice(-60); } catch (e) { /* messages facultatifs */ }
  // pieces en fabrication
  const r = U.rng('piece_' + save.id + '_' + save.season.year + '_' + roundIdx + '_' + (save.history || []).length);
  const rest = [];
  for (const p of mt.projects) {
    p.left--;
    if (p.left > 0) { rest.push(p); continue; }
    if (!p.failed && r() < 0.18 - 0.05 * mt.buildings.factory) { p.failed = true; p.left = 1; rest.push(p); news(save, round, 'ko', 'Pièce refusée au contrôle', AREAS[p.area].label + ' niveau ' + p.level + ' : il faut la refaire, une course de retard.'); continue; }
    mt.rd[p.area] = Math.max(mt.rd[p.area] || 0, p.level);
    news(save, round, 'ok', 'Nouvelle pièce montée', AREAS[p.area].label + ' niveau ' + p.level + ' : elle est sur les deux voitures dès la prochaine course.');
  }
  mt.projects = rest;
  apply(save);
}
function mateSalary(mt) { return r1(Math.max(0.2, ((mt.mate && mt.mate.base || 78) - 74) * 0.06)); }

// fin de saison : prime constructeurs et objectif
function finish(save, review) {
  const mt = save.myteam, of = Math.max(2, review.nTeams), pos = review.teamPos || of;
  // pieces encore en fabrication : livrees pendant l'hiver
  for (const p of mt.projects) mt.rd[p.area] = Math.max(mt.rd[p.area] || 0, p.level);
  mt.projects = [];
  const team = r1(6 + 14 * (1 - (pos - 1) / (of - 1)) + (pos === 1 ? 5 : 0));
  pay(mt, team, 'Prime constructeurs (P' + pos + ')');
  const ob = mt.objective, ok = !!ob && pos <= ob.target;
  if (ok) pay(mt, ob.bonus, 'Objectif atteint');
  mt.rep = r1(U.clamp(mt.rep + (ok ? 6 : -4) + (review.champion ? 5 : 0), 0, 100));
  apply(save);
  return { prize: { total: r1(team + (ok ? ob.bonus : 0)), pos: review.pos, teamPos: pos, driver: 0, team }, objective: ob ? { ok, label: ob.label, bonus: ob.bonus } : null };
}

// ---------------------------------------------------------------- affichage
function view(ctx, save, pack) {
  const mt = save.myteam, t = teamOf(save), PI = pack ? GRID.perfInfo(pack, save.settings || {}) : { spread: 1.6 };
  const hc = p => GRID.perfHandicap(p, PI), now = hc(t.perf || perfOf(mt, mt.rd));
  const effect = k => {
    if (k === 'reliability' || k === 'driver') return ''; // deja dit dans la description
    if ((mt.rd[k] || 0) >= MAX) return '';
    const n = hc(perfOf(mt, Object.assign({}, mt.rd, { [k]: (mt.rd[k] || 0) + 1 })));
    const g = Math.round((now.gap - n.gap) * 100) / 100;
    return g > 0 ? 'environ ' + String(g).replace('.', ',') + ' % plus vite au tour' : 'au maximum de ce que permet ce châssis';
  };
  const teams = (pack ? pack.teams.filter(x => x.official) : []).map(x => ({ id: x.id, name: x.name, color: x.color, rating: ((save.season.cfg.teams || {})[x.id] || {}).rating || x.rating }))
    .concat([{ id: 'myteam', name: mt.name, color: mt.color, rating: t.rating, mine: true }]).sort((a, b) => b.rating - a.rating);
  const on = (save.settings || {}).specialLiveries !== false;
  const liv = liveries(ctx.content && ctx.content.cars[t.car], mt.name, ownOn(ctx, t.car), t.baseSkin);
  return {
    name: mt.name, budget: mt.budget, rep: Math.round(mt.rep), objective: mt.objective || null, handicap: now, rating: t.rating, teams, mate: mt.mate, mateSalary: mateSalary(mt),
    slots: slots(mt), projects: mt.projects.map(p => ({ label: AREAS[p.area].label, level: p.level, left: p.left, failed: !!p.failed })),
    areas: Object.entries(AREAS).map(([k, a]) => ({ id: k, label: a.label, desc: a.desc, level: mt.rd[k] || 0, max: MAX, cost: (mt.rd[k] || 0) < MAX ? costOf(mt, k) : null, delay: a.project ? delayOf(mt.rd[k] || 0) : 0,
      busy: mt.projects.some(p => p.area === k), full: !!a.project && mt.projects.length >= slots(mt), effect: effect(k) })),
    buildings: Object.entries(BUILDINGS).map(([k, b]) => ({ id: k, label: b.label, desc: b.desc, level: mt.buildings[k] || 0, max: b.costs.length, cost: b.costs[mt.buildings[k] || 0] || null })),
    sponsor: mt.sponsor, sponsorLocked: !!mt.sponsor && started(save), sponsors: Object.entries(SPONSORS).map(([k, s]) => Object.assign({ id: k, label: s.label, desc: s.desc, top: s.top }, sponsorValue(save, k))),
    ledger: (mt.log || []).slice(-12).reverse(),
    car: t.car, skins: liv.player ? liv.player.all.map(x => ({ skin: x.skin, name: x.name })) : [],
    liveries: liv.player ? save.season.calendar.map((r, i) => { const x = forRound(ctx, save, t, r, on); return { i, round: r.round, gp: r.gp, flag: r.flag, circuit: r.circuit || r.event, skin: x.player, special: x.special, manual: x.manual }; }) : [],
    feed: (mt.feed || []).filter(f => f.season === save.season.label).slice(-14).reverse(),
  };
}

module.exports = { AREAS, BUILDINGS, SPONSORS, sponsorValue, MAX, CAP, liveries, circuitOf, special, forRound, dress, proposal, packsFor, seasonSetup, found, changeCar, startSeason, restart, nextSeason, ensure, syncMate, apply, perfOf, partsRating, buy, build, sign, setLivery, sideIncome, matesLivery, withoutOurs, standIns, afterRound, finish, view, teamOf };
