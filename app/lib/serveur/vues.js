'use strict';
// Ce que l'interface affiche : plateaux, livrees, fiche d'une partie.
module.exports = { seriesOf, seriesPack, carLiveries, teamPreview, ownLiveries, packSummary, seriesState, diagCached, packDetail, saveView, avantCourse, gridSizeOf }; // avant les require : les modules s'appellent entre eux
const path = require('path');
const U = require('../util');
const Seasons = require('../seasons');
const Modes = require('../modes');
const RU = require('../donnees/rules');
const SER = require('../donnees/series');
const RI = require('../raceini');
const VIE = require('../vivant');
const Apps = require('../apps');
const { ctx, S, CFG, store } = require('./etat');
const { playerTokens } = require('./contenu');
const { cardOf } = require('./parties');
const { archiveList } = require('./suivi');

// Saison d'un autre championnat : identifiant 'series:NIVEAU:voiture'
function seriesOf(id) { const m = /^series:([A-Z0-9]+):(.+)$/.exec(String(id || '')); return m ? { level: m[1], car: m[2] } : null; }

function seriesPack(id, year) { const s = seriesOf(id); return s ? Modes.juniorPack(ctx(), s.level, year || null, s.car) : null; }

function seriesState() {
  return S.juniors.map(j => { const sd = SER.get(j.level) || {}; return { level: j.level, title: j.title, desc: sd.desc, hidden: !!sd.hidden, byYear: !!sd.byYear, car: j.car, carName: j.carName, drivers: j.drivers.length,
    variants: (j.variants || []).map(v => ({ id: 'series:' + j.level + ':' + v.car, car: v.car, carName: v.carName, year: v.year, until: v.until, drivers: v.drivers.length, preview: v.drivers[0] ? teamPreview(v.car, v.drivers[0].skin) : null })) }; });
}

let _diag = null;

function diagCached() { if (!_diag || Date.now() - _diag.t > 8000) _diag = { t: Date.now(), v: Apps.diagnose(CFG.acRoot, CFG.docsAc) }; return _diag.v; }

function packSummary(p) {
  return { id: p.id, year: p.year, kind: p.kind, label: p.label, title: p.title, source: p.source, complete: p.complete,
    officialTeams: p.officialTeams, expectedTeams: p.expectedTeams, drivers: p.drivers, hasCalendar: p.hasCalendar, cars: p.cars.length, preview: packPreview(p) };
}

// photo d'une saison (tuiles de choix) : la premiere livree de la premiere ecurie officielle
function packPreview(p) {
  const t = (p.teams || []).find(x => x.official && x.drivers && x.drivers[0]);
  return t ? '/img/car/' + encodeURIComponent(t.drivers[0].car) + '/' + encodeURIComponent(t.drivers[0].skin) + '/preview.jpg' : null;
}

function teamPreview(car, skin) { return '/img/car/' + encodeURIComponent(car) + '/' + encodeURIComponent(skin) + '/preview.jpg'; }

// Casque d'une livree (texture de casque du dossier de la livree) pour l'apercu 3D
function helmetOf(car, skin) {
  const c = S.content && S.content.cars[car];
  const sk = c && c.skins[skin];
  const f = sk && sk.helmets && sk.helmets[0];
  return f ? { family: f.toLowerCase(), src: path.join(CFG.acRoot, 'content', 'cars', car, 'skins', skin, f) } : null;
}

// Voiture + livree + casque de chaque pilote de la saison (showroom, garage, fiches pilotes)
function gridCars(season, pack) {
  const out = {};
  if (!pack) return out;
  const prof = store.profile();
  const seats = Object.assign(require('../grid').defaultSeats(pack), season.cfg.seats || {});
  const pool = {};
  for (const t of pack.teams) for (const d of t.drivers.concat(t.reserves || [])) if (!pool[d.id]) pool[d.id] = Object.assign({ home: t.id }, d);
  for (const t of pack.teams) {
    const ids = (seats[t.id] || []).slice(0, 2);
    for (let i = 0; i < 2; i++) {
      const orig = t.drivers[i] || t.drivers[0];
      if (!orig) continue;
      const isP = season.cfg.player && season.cfg.player.team === t.id && season.cfg.player.seat === i;
      const did = isP ? 'player' : ids[i];
      if (!did) continue;
      const d = pool[did];
      let car = t.car, skin = orig.car === t.car ? orig.skin : orig.skin;
      if (d && d.home === t.id && d.car && d.skin) { car = d.car; skin = d.skin; }
      if (isP) {
        const c = S.content.cars[car];
        const last = U.slug(String(prof.name || '').split(' ').pop()), tn = U.slug(t.name);
        const own = c && Object.keys(c.skins).find(k => /^zz_f1e_(?!casque_)/i.test(k) && k.toLowerCase().includes(last) && k.toLowerCase().includes(tn));
        const mine = S.playerSkins.find(x => x.car === car && t.lineage && x.lineage === t.lineage);
        if (mine) skin = mine.skin; else if (own) skin = own;
      }
      const hd = d || orig;
      out[did] = { car, skin, team: t.id, helmet: helmetOf(isP ? car : (hd.car || car), isP ? skin : (hd.skin || skin)) };
    }
  }
  return out;
}

// tes propres livrees pour cette ecurie (meme voiture, meme ecurie)
function ownLiveries(t) {
  const cars = new Set([t.car].concat(t.drivers.map(d => d.car)));
  return S.playerSkins.filter(x => cars.has(x.car) && t.lineage && x.lineage === t.lineage && !t.drivers.some(d => d.car === x.car && d.skin === x.skin))
    .map(x => ({ car: x.car, skin: x.skin, name: (S.content.cars[x.car] && S.content.cars[x.car].skins[x.skin] && S.content.cars[x.car].skins[x.skin].name) || x.skin }));
}

// toutes les livrees installees d'une voiture (les tiennes en premier) : uniquement quand le plateau n'a qu'une seule voiture
function carLiveries(carId) {
  const car = S.content && S.content.cars[carId];
  if (!car) return [];
  const toks = playerTokens(store.profile());
  return Object.values(car.skins).filter(x => !x.generated).map(x => {
    const own = Seasons.isPlayerSkin(x, toks);
    const label = (x.name && !/^[0-9_ -]+$/.test(x.name) ? x.name : x.id).replace(/_/g, ' ');
    return { skin: x.id, label, team: x.team || '', driver: x.driver || '', number: String(x.number || ''), own, preview: teamPreview(carId, x.id) };
  }).sort((u, v) => (v.own - u.own) || u.label.localeCompare(v.label));
}

function packDetail(p) {
  return Object.assign(packSummary(p), {
    teams: p.teams.map(t => ({ id: t.id, name: t.name, fullName: t.fullName, color: t.color, rating: t.rating, rank: t.rank, official: t.official, car: t.car,
      carName: S.content.cars[t.car] ? S.content.cars[t.car].name : t.car, altCars: t.altCars || [],
      drivers: t.drivers.map(d => ({ id: d.id, name: d.name, number: d.number, nat: d.nat, rating: d.rating, car: d.car, skin: d.skin, preview: teamPreview(d.car, d.skin), specials: Object.keys(d.variants || {}), helmet: helmetOf(d.car, d.skin),
        variants: Object.entries(d.variants || {}).filter(([, v]) => !(v.skin === d.skin && v.car === d.car)).map(([c, v]) => ({ circuit: c, car: v.car, skin: v.skin })) })),
      reserves: (t.reserves || []).map(d => ({ id: d.id, name: d.name, number: d.number, nat: d.nat, rating: d.rating, car: d.car, skin: d.skin })),
      own: ownLiveries(t) })),
    hint: Modes.packHint(p),
  }, (p.cars || []).length === 1 && !p.junior ? { car: p.cars[0], liveries: carLiveries(p.cars[0]) } : {});
}

// nombre de voitures en piste pour une partie (joueur compris)
function gridSizeOf(save) {
  try {
    const G = require('../grid');
    const pack = Modes.getPack(ctx(), save.season), cfg = save.season.cfg, pl = cfg.player || {};
    const seats = Object.assign(G.defaultSeats(pack), cfg.seats || {});
    let n = 0;
    for (const t of G.teamList(pack, cfg)) {
      const ids = (t.extra ? (seats[t.id] || t.seatDrivers || []) : (seats[t.id] || [])).slice(0, 2);
      for (let k = 0; k < 2; k++) if ((pl.team === t.id && pl.seat === k) || ids[k]) n++;
    }
    return Math.min(n, 30) || 22;
  } catch (e) { return 22; }
}

// nom, ecurie et couleur de chaque pilote de la saison (relations)
function driverNames(save, pack) {
  const out = {};
  for (const t of (pack && pack.teams) || []) for (const d of t.drivers.concat(t.reserves || [])) out[d.id] = { name: d.name, color: t.color, team: t.name };
  for (const d of (save.season.cfg.extraDrivers || [])) out[d.id] = Object.assign({ color: null }, out[d.id], { name: d.name });
  for (const r of save.season.calendar || []) for (const res of Object.values(r.results || {})) for (const [id, d] of Object.entries((res && res.drivers) || {})) out[id] = { name: d.name, color: d.color, team: d.teamName };
  return out;
}

// ecran d'avant-course : circuit, grille ou favoris, ce qui se joue. Rien n'est enregistre : a appeler sur une partie qu'on vient de lire.
function avantCourse(save) {
  const ev = Modes.prepareEvent(ctx(), save), s = save.season, r = s.calendar[ev.roundIdx], st = Modes.standings(s), D = st.drivers;
  const humeur = VIE.moods(save), lay = ((S.content.tracks[ev.track] || { layouts: {} }).layouts[ev.layout || '']) || {};
  const row = e => ({ name: e.name, team: e.teamName, color: e.color || e.teamColor || null, me: !!e.isPlayer, mood: humeur[e.id] || '' });
  const par = Object.fromEntries(ev.entries.map(e => [e.id, e])), moi = ev.entries.find(e => e.isPlayer) || {};
  const force = e => (e.level || 0) + ((e.teamRating || 0) * 0.35);
  const grille = ev.startingPosition ? (r.gridUsed || []).map(id => par[id]).filter(Boolean).map(row) : null;
  const enjeux = [], dire = (k, t) => { if (t && enjeux.length < 4) enjeux.push({ k, t }); }, pts = n => (Math.round(n * 10) / 10 + '').replace('.', ',') + (n > 1 ? ' points' : ' point');
  const i = D.findIndex(d => d.id === 'player'), couru = D.some(d => d.points > 0);
  if (save.type !== 'quick') {
    if (!couru) dire('Championnat', 'Première course de la saison : tout le monde repart à zéro.');
    else if (i === 0) dire('Championnat', D[1] ? 'Tu mènes avec ' + pts(D[0].points - D[1].points) + ' d\'avance sur ' + D[1].name + '.' : 'Tu mènes le championnat.');
    else if (i > 0) dire('Championnat', 'Tu es ' + (i + 1) + 'e, à ' + pts(D[i - 1].points - D[i].points) + ' de ' + D[i - 1].name + '.');
  }
  const ch = save.career && save.career.challenge;
  if (ch && ch.round === r.round) dire('Défi', ch.title);
  const mechants = ev.entries.filter(e => humeur[e.id] === 'rancune').map(e => e.name);
  if (mechants.length) dire('Rancune', mechants.slice(0, 2).join(' et ') + (mechants.length > 1 ? ' t\'en veulent encore.' : ' t\'en veut encore.'));
  const vie = VIE.view(save, {}), reste = vie && vie.permis ? vie.permis.max - vie.permis.total : 99;
  if (reste <= 5) dire('Permis', 'Plus que ' + pts(reste) + ' avant une course de suspension.');
  const pen = r.gridPens && r.gridPens.player;
  if (pen) dire('Pénalité', pen >= 99 ? 'Départ en fond de grille (moteur ou boîte).' : 'Tu recules de ' + pen + ' places sur la grille.');
  if (s.objective && save.type !== 'quick') dire('Objectif', s.objective.label);
  const mate = ev.entries.find(e => !e.isPlayer && e.teamId === moi.teamId);
  if (mate) dire('Coéquipier', 'Finir devant ' + mate.name + '.');
  return { gp: r.gp, name: r.name, flag: r.flag, date: r.date, titre: ev.title, manche: save.type === 'quick' ? null : [r.round, s.calendar.length], step: ev.step,
    track: { id: ev.track, layout: ev.layout || '', name: r.trackName || r.track, length: lay.length || null },
    sessions: ev.sessions, meteo: ev.weather, voitures: ev.entries.length, formation: !!(save.settings || {}).formation && ev.sessions.some(x => x.type === 'R' && x.laps > 0),
    moi: { name: moi.name, number: moi.number, team: moi.teamName, color: moi.color || moi.teamColor || null, image: moi.model ? teamPreview(moi.model, moi.skin) : null, place: ev.startingPosition || null },
    grille, favoris: grille ? null : ev.entries.filter(e => !e.isPlayer).sort((a, b) => force(b) - force(a)).slice(0, 6).map(row), enjeux };
}

function saveView(save) {
  let dv = Modes.ensureCareerDev(save);
  if (save.myteam) { dv = Modes.ECURIE.ensure(save) || dv; Modes.ECURIE.syncMate(save, Modes.getPack(ctx(), save.season)); }
  const card = cardOf(save);
  if (dv || JSON.stringify(card) !== JSON.stringify(save.card || null)) { save.card = card; store.save(save, true); } // ouvrir une partie ne la rend pas « la plus recente »
  const out = JSON.parse(JSON.stringify(save));
  if (save.career && !save.career.contract && save.season && save.season.cfg && (!save.season.level || save.season.level === 'F1')) {
    save.career.contract = { team: save.season.cfg.player.team, teamName: save.season.cfg.player.team, years: 1, left: 0, since: save.season.year };
    try { const pk = Modes.getPack(ctx(), save.season); const t = pk && pk.teams.find(x => x.id === save.season.cfg.player.team); if (t) save.career.contract.teamName = t.name; } catch (e) { /* */ }
    out.career = JSON.parse(JSON.stringify(save.career));
    store.save(save, true);
  }
  if (save.career) out.dev = Modes.DEV.view(save);
  if (save.career && save.season) {
    try {
      out.status = Modes.EXTRA.status(save);
      out.feed = (save.career.feed || []).filter(f => f.season === save.season.label).slice(-14).reverse(); // seulement la saison en cours
      const ns = Modes.nextStep(save);
      if (ns) { const rr = save.season.calendar[ns.roundIdx]; out.briefing = Modes.EXTRA.briefing(save, Modes.standings(save.season), ns.roundIdx, Modes.lapsFor(rr, (save.settings || {}).distancePct || 100, ns.step === 'sprint', save.season.level)); }
    } catch (e) { /* facultatif */ }
  }
  if (save.season) {
    out.standings = Modes.standings(save.season);
    const ns = Modes.nextStep(save);
    out.next = ns ? { roundIdx: ns.roundIdx, step: ns.step, steps: ns.steps, gp: ns.round.gp, round: ns.round.round } : null;
    // risque que la meteo change pendant la course (affiche avant le depart, sans dire quand)
    if (out.next) { try { const st0 = save.settings || {}, wm = st0.weatherChange || 'auto', rr0 = ns.round;
      const forced = (rr0.weather && rr0.weather !== 'auto') || (st0.weather && st0.weather !== 'auto');
      out.next.rainRisk = ns.step === 'qualif' || (forced && wm !== 'often') ? null : Math.round(RI.changeChance(rr0.circuit !== 'custom' ? rr0.event : null, wm) * 100); } catch (e) { /* */ } }
    const pack = Modes.getPack(ctx(), save.season);
    out.pack = pack ? packDetail(pack) : null;
    try { out.cars = gridCars(save.season, pack); } catch (e) { out.cars = {}; }
    if (out.next) { const cfg = save.season.cfg, st1 = save.settings || {}, x = (cfg.extraTeams || []).find(t => t.id === cfg.player.team); out.next.car = (st1.liveryPlayer === 'custom' && st1.liveryCustom && st1.liveryCustom.car) || (x && x.car) || (out.cars.player || {}).car || null; } // ta voiture
    if (out.next) out.next.banned = VIE.banned(save, out.next.roundIdx);
    out.vie = VIE.view(save, driverNames(save, pack));
    out.rules = save.season.level === 'F1' || (SER.get(save.season.level) || {}).f1 ? RU.gridInfo(save.season.year) : SER.rulesInfo(save.season.level);
    if (pack) {
      const G = require('../grid');
      const PI = G.perfInfo(pack, save.settings || {});
      out.perf = { physical: PI.physical, mode: PI.mode, teams: {} };
      if (PI.physical) for (const t of pack.teams) {
        const tc = save.season.cfg.teams[t.id];
        out.perf.teams[t.id] = G.handicap(tc && tc.rating != null ? tc.rating : t.rating, PI);
      }
    }
  }
  if (save.myteam) {
    delete out.myteam.snap;
    out.ecurie = Modes.ECURIE.view(ctx(), save, Modes.getPack(ctx(), save.season));
    out.feed = out.ecurie.feed;
    if (out.next) { const l = out.ecurie.liveries[out.next.roundIdx]; if (l && l.skin) out.next.livery = { name: (out.ecurie.skins.find(x => x.skin === l.skin) || {}).name || l.skin, special: l.special }; }
    if (save.seasonOver) out.nextPacks = Modes.ECURIE.packsFor(ctx(), save.myteam.name, save.season.year);
  }
  out.archives = archiveList(save);
  return out;
}
