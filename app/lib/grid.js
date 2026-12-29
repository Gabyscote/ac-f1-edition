'use strict';
// Construction de la grille d'une course : pilotes, ecuries, livrees, niveau IA "F1"
const U = require('./util');
const D = require('./donnees/drivers');
const RU = require('./donnees/rules');
const Seasons = require('./seasons');

const DEFAULT_DRIVER_RATING = 78;

// Tous les pilotes d'un pack (titulaires + reservistes), avec leur ecurie d'origine
function driverPool(pack, extra) {
  const pool = {};
  for (const t of pack.teams) {
    t.drivers.forEach((d, i) => {
      if (!pool[d.id]) pool[d.id] = Object.assign({}, d, { home: t.id, homeSeat: i, reserve: false });
    });
  }
  for (const t of pack.teams) {
    (t.reserves || []).forEach(d => {
      if (!pool[d.id]) pool[d.id] = Object.assign({}, d, { home: t.id, homeSeat: null, reserve: true });
    });
  }
  for (const d of (extra || [])) if (!pool[d.id]) pool[d.id] = Object.assign({ home: null, reserve: true }, d);
  return pool;
}

// Baquets par ecurie (titulaires par defaut, puis modifications de la sauvegarde)
function defaultSeats(pack) {
  const seats = {};
  for (const t of pack.teams) seats[t.id] = t.drivers.slice(0, 2).map(d => d.id);
  return seats;
}

function teamList(pack, cfg) {
  cfg = cfg || {};
  const over = cfg.teams || {};
  const list = pack.teams.map(t => Object.assign({}, t, over[t.id] || {}))
    .filter(t => (over[t.id] && over[t.id].enabled != null) ? over[t.id].enabled : (t.official || cfg.allTeams));
  for (const x of (cfg.extraTeams || [])) list.push(Object.assign({ official: true, extra: true, drivers: [], reserves: [] }, x));
  return list;
}

// Pour repeindre le numero : livree de depart (numero A) + livree du coequipier d'origine (numero B), meme voiture
let _packNum = null; // pack de la grille en cours (pour retrouver le numero d'une livree quelconque)
// livree d'un autre pilote du pack (livree fixe) : numero d'origine + livree de son coequipier, pour repeindre ton numero dessus
function numberInfoAny(car, base, newNum) {
  if (!_packNum || !base) return null;
  for (const t of _packNum.teams || []) {
    const ds = (t.drivers || []).slice(0, 2);
    for (let i = 0; i < ds.length; i++) {
      const d = ds[i], o = ds[1 - i];
      if (!d || !o || !d.number || !o.number) continue;
      if (d.car === car && d.skin === base && o.car === d.car && o.skin) return { numA: d.number, mate: o.skin, numB: o.number, newNum };
      for (const [c, v] of Object.entries(d.variants || {})) {
        const ov = o.variants && o.variants[c];
        if (v && v.car === car && v.skin === base && ov && ov.car === v.car && ov.skin) return { numA: d.number, mate: ov.skin, numB: o.number, newNum };
      }
    }
  }
  return null;
}
function numberInfo(t, seat, base, newNum, car) {
  if (!newNum) return null;
  const any = () => numberInfoAny(car || t.car, base, newNum);
  if (t.extra) {
    const known = !base || base === t.baseSkin || (t.baseSkins && Object.values(t.baseSkins).includes(base));
    if (!known) return any();
    if (!t.baseNumber || !t.mateSkin) return null;
    return { numA: t.baseNumber, mate: t.mateSkin, numB: t.mateNumber, newNum };
  }
  const orig = (t.drivers || [])[seat], other = (t.drivers || [])[1 - seat];
  if (!orig || !other || orig.skin !== base || other.car !== orig.car || !orig.number || !other.number) return any();
  return { numA: orig.number, mate: other.skin, numB: other.number, newNum };
}

/*
 build({ pack, cfg, profile, circuitId, seed, settings })
  cfg = { seats, teams:{id:{rating,enabled,car}}, extraTeams:[], ratings:{driverId:n}, player:{team, seat}, extraDrivers:[] }
  settings = { difficulty (0-110), spread (niveaux entre la meilleure et la pire voiture), aggression (0-100), maxCars }
*/
function build(opts) {
  const { pack, profile } = opts;
  _packNum = pack;
  const cfg = opts.cfg || {};
  const st = Object.assign({ difficulty: 95, spread: 6, aggression: 45, maxCars: 30 }, opts.settings || {});
  const pool = driverPool(pack, cfg.extraDrivers);
  const seats = Object.assign(defaultSeats(pack), cfg.seats || {});
  const teams = teamList(pack, cfg);
  const rnd = U.rng('forme_' + (opts.seed || 'x'));
  const player = cfg.player || {};
  const jobs = [];
  const entries = [];

  for (const t of teams) {
    const seatIds = (t.extra ? (seats[t.id] || t.seatDrivers || []) : (seats[t.id] || [])).slice(0, 2);
    const original = (t.drivers || []).slice(0, 2);
    for (let s = 0; s < 2; s++) {
      const isPlayer = player.team === t.id && player.seat === s;
      const did = seatIds[s];
      const orig = original[s] || original[0];
      if (!isPlayer && !did) continue;
      const d = isPlayer ? null : pool[did];
      if (!isPlayer && !d) continue;
      const e = { teamId: t.id, teamName: t.name, color: t.color, seat: s, isPlayer, ballast: 0, restrictor: 0 };
      if (t.handicap) { e.ballast = t.handicap.ballast || 0; e.restrictor = t.handicap.restrictor || 0; }
      if (t.devHandicap) { e.ballast += t.devHandicap.ballast || 0; e.restrictor += t.devHandicap.restrictor || 0; } // developpement de la saison (carriere)
      if (t.reliability != null) e.reliability = t.reliability;
      const car = t.car;
      // choix du Garage : livree de ton pilote (auto / ecurie / fixe) et de ton coequipier (ecurie / perso / fixe)
      // livree fixe : peut venir d'une autre voiture de l'ecurie (ex. Red Bull 2021 blanche = voiture a part)
      const lc = cfg.liveryCustom;
      const customCar = lc && lc.skin && (lc.car === car || (t.altCars || []).includes(lc.car)) ? lc.car : null;
      const custom = customCar ? lc.skin : null;
      const ownSkin = (opts.playerSkins || []).find(x => x.car === car && t.lineage && x.lineage === t.lineage);
      const lvPlayer = cfg.liveryPlayer || 'auto', lvMate = cfg.liveryMate || 'team';
      const isMate = !isPlayer && player.team === t.id && !t.extra;
      const mateBase = isMate ? (lvMate === 'own' ? (ownSkin && ownSkin.skin) : lvMate === 'custom' ? custom : null) : null;
      if (isPlayer) {
        Object.assign(e, { driverId: 'player', name: profile.name, nat: profile.nat, number: String(profile.number || ''), rating: null });
        const own = cfg.useOwnLivery === false || lvPlayer !== 'auto' ? null : ownSkin; // ta livree perso seulement si elle est de cette ecurie
        const pcar = lvPlayer === 'custom' && custom ? customCar : car;
        e.model = pcar;
        // livree speciale du Grand Prix de ton ecurie : tu la prends aussi (ton nom, ton numero et ton casque restent les tiens)
        let spec = null;
        if (!t.keepSkin && !t.extra && opts.circuitId && cfg.specialLiveries !== false && lvPlayer === 'auto') {
          for (const dd of original.concat((t.drivers || []).slice(2))) {
            const v = dd && dd.variants && dd.variants[opts.circuitId];
            if (v && v.car === car && v.skin) { spec = v; break; }
          }
        }
        if (t.livPlayer && !(lvPlayer === 'custom' && custom)) { e.skin = t.livPlayer; } // ton ecurie : livree de la manche (normale ou speciale)
        else if (t.keepSkin && !(lvPlayer === 'custom' && custom)) { e.skin = t.baseSkin; } // livree choisie telle quelle (autre championnat)
        else if (own && !t.extra && !spec) { e.skin = own.skin; }
        else {
          const base = lvPlayer === 'custom' && custom ? custom : spec ? spec.skin : t.extra ? (t.baseSkins && t.baseSkins[s]) || t.baseSkin : (orig ? (orig.car === car ? orig.skin : (orig.skin)) : null);
          e.skin = base;
          jobs.push({ kind: 'player', entry: e, car: pcar, base, id: U.slug(profile.name.split(' ').pop()) + '_' + U.slug(t.name), ui: { drivername: profile.name, team: t.fullName || t.name, number: String(profile.number || ''), country: D.nationName(profile.nat) },
            numbers: numberInfo(t, s, base, String(profile.number || '')) });
        }
      } else {
        Object.assign(e, { driverId: d.id, name: d.name, nat: d.nat, number: d.number, rating: cfg.ratings && cfg.ratings[d.id] != null ? cfg.ratings[d.id] : d.rating });
        // livree speciale du Grand Prix si le pilote est dans son ecurie d'origine
        const home = d.home === t.id && !t.extra && !mateBase;
        if (home) {
          const v = opts.circuitId && d.variants && d.variants[opts.circuitId];
          const useV = v && cfg.specialLiveries !== false;
          e.model = useV ? v.car : d.car;
          e.skin = useV ? v.skin : d.skin;
          if (e.model !== car && !(t.altCars || []).includes(e.model)) { e.model = d.car; e.skin = d.skin; }
        } else if (t.livMate && !mateBase) {
          e.model = car; e.skin = t.livMate; // coequipier de Mon Ecurie : sa propre livree
        } else {
          // transfert : livree de l'ecurie d'accueil + casque du pilote
          const mcar = mateBase && lvMate === 'custom' && customCar ? customCar : car;
          e.model = mcar;
          const base = mateBase || t.livMateBase || (t.extra ? ((t.baseSkins && t.baseSkins[s]) || t.baseSkin) : (orig ? orig.skin : null));
          e.skin = base;
          jobs.push({ kind: 'transfer', entry: e, car: mcar, base, id: U.slug(d.name.split(' ').pop()) + '_' + U.slug(t.name), donor: d.car && d.skin ? { car: d.car, skin: d.skin } : null,
            ui: { drivername: d.name, team: t.fullName || t.name, number: d.number, country: D.nationName(d.nat) },
            numbers: t.livMateBase ? null : numberInfo(t, s, base, String(d.number || '')) });
        }
      }
      e.teamRating = t.rating != null ? t.rating : 90;
      entries.push(e);
    }
  }

  // Performances des voitures selon l'annee (lest + bride) quand toutes les ecuries ont la meme voiture
  const PI = perfInfo(pack, st);
  const physical = PI.physical;
  // Mon Ecurie : meme calcul, avec le moteur et le chassis notes a part (developpement)
  for (const t of teams) if (t.perf) for (const e of entries) if (e.teamId === t.id) { const hc = perfHandicap(t.perf, PI); e.ballast = hc.ballast; e.restrictor = hc.restrictor; e.perfGap = hc.gap; }
  if (physical) {
    for (const e of entries) {
      if (e.perfGap != null) continue;
      const hc = handicap(e.teamRating, PI);
      e.ballast = Math.min(80, (e.ballast || 0) + hc.ballast);
      e.restrictor = Math.min(15, (e.restrictor || 0) + hc.restrictor);
      e.perfGap = hc.gap;
    }
  }
  // Niveau IA : voiture (ecurie) + pilote ; si la voiture est deja ralentie physiquement, le niveau suit surtout le pilote
  const carW = physical ? 0.15 : (pack.kind === 'single' || cfg.equalCars ? 0.6 : 0.35);
  const perf = e => carW * e.teamRating + (1 - carW) * (e.rating != null ? e.rating : DEFAULT_DRIVER_RATING);
  const ai = entries.filter(e => !e.isPlayer);
  const top = ai.length ? Math.max(...ai.map(perf)) : 100;
  const low = ai.length ? Math.min(...ai.map(perf)) : 90;
  const base = 70 + U.clamp(st.difficulty, 0, 110) * 30 / 110;
  // « Ecart entre ecuries » = nombre de niveaux IA entre la meilleure et la moins bonne IA (avant : jusqu'a 1,5 fois plus)
  const range = Math.max(4, top - low);
  for (const e of ai) {
    const form = (rnd() - 0.5) * (st.form != null ? st.form : 0.6);
    e.perf = perf(e);
    e.level = Math.round(U.clamp(base - (top - e.perf) / range * st.spread + form, 40, 100) * 10) / 10;
    const dr = e.rating != null ? e.rating : DEFAULT_DRIVER_RATING;
    // agressivite : la personnalite du pilote compte moins (beaucoup d'accrochages avec des IA a 45-50)
    e.aggression = Math.round(U.clamp(st.aggression * 0.85 + (dr - 85) * 0.35 + (rnd() - 0.5) * 6, 0, 60));
  }
  const pe = entries.find(e => e.isPlayer);
  if (pe) { pe.perf = null; pe.level = null; }

  // joueur en premier (obligatoire pour AC), puis ordre des ecuries
  entries.sort((a, b) => (b.isPlayer - a.isPlayer));
  // pas assez de stands : les dernieres ecuries adverses restent a l'ecart, jamais le joueur ni son coequipier
  // (ni son coequipier habituel, meme quand il court ici comme adversaire)
  const mots = n => Seasons.tokens(n).join(' '), ami = st.ami ? mots(st.ami.name) : null;
  const dropped = fitBoxes(entries, st.maxCars, e => e.isPlayer || (pe && e.teamId === pe.teamId) || (ami && mots(e.name) === ami));
  for (const e of entries) e.natName = D.nationName(e.nat) || '';
  return { entries, jobs: jobs.filter(j => entries.includes(j.entry)), dropped };
}

// Ramene la grille au nombre de stands : retire des adversaires en partant de la fin, dans le groupe le plus fourni (classe) s'il y en a.
// Modifie `entries` et rend les voitures retirees.
function fitBoxes(entries, max, keep, groupOf) {
  const dropped = [], group = groupOf || (() => '');
  while (entries.length > max) {
    const size = {};
    for (const e of entries) size[group(e)] = (size[group(e)] || 0) + 1;
    let at = -1;
    entries.forEach((e, i) => { if (!keep(e) && (at < 0 || size[group(e)] >= size[group(entries[at])])) at = i; });
    if (at < 0) break;
    dropped.unshift(entries.splice(at, 1)[0]);
  }
  return dropped;
}

// Ecarts physiques entre ecuries : actifs si toutes les ecuries partagent la meme physique (ou si force)
function perfInfo(pack, st) {
  const mode = (st && st.perfMode) || 'auto';
  const physical = mode === 'always' || (mode === 'auto' && pack.kind === 'single');
  const spread = RU.eraSpread(pack.year || 2025) * (st && st.perfScale != null ? st.perfScale : 1) * (pack.junior ? 0.35 : 1);
  return { physical, spread, mode };
}
function handicap(teamRating, info) {
  const gap = Math.max(0, (100 - (teamRating != null ? teamRating : 90)) / 20) * info.spread; // % du temps au tour
  return { gap: Math.round(gap * 100) / 100, ballast: Math.min(80, Math.round(gap * 15)), restrictor: Math.min(15, Math.round(gap * 2)) };
}

// Ecurie notee en deux parties : moteur (bride) et chassis (lest). A notes egales, meme resultat que handicap() ; la fraction de bride est convertie en lest.
function perfHandicap(p, info) {
  const d = x => Math.max(0, (p.ref - x) / 20) * info.spread;
  const g = d(p.power), r = Math.min(15, g * 2), r0 = Math.floor(r + 1e-9);
  return { gap: Math.round((g + d(p.chassis)) * 50) / 100, ballast: Math.min(80, Math.round(d(p.chassis) * 15 + (r - r0) * 7.5)), restrictor: r0 };
}

module.exports = { fitBoxes, perfInfo, handicap, perfHandicap, build, driverPool, defaultSeats, teamList, DEFAULT_DRIVER_RATING };
