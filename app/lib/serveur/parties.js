'use strict';
// Creation des parties et cartes « Continuer ».
module.exports = { playerPreview, cardOf, penaltyOpts, summaryOf, savesWithCards, createSave }; // avant les require : les modules s'appellent entre eux
const path = require('path');
const U = require('../util');
const Modes = require('../modes');
const TR = require('../tracks');
const CI = require('../data/circuits');
const Liv = require('../liveries');
const CATS = require('../categories');
const { store, ctx, S, CFG } = require('./etat');
const { seriesOf, seriesPack, carLiveries } = require('./vues');

function baseSettings(over) {
  return Object.assign({}, store.settings(), over || {});
}

function createSave(type, body) {
  const c = ctx();
  const save = { id: U.uid(type), type, name: body.name || '', created: Date.now(), settings: baseSettings(body.settings), history: [] };
  if (type === 'quick' || type === 'championship') {
    const o = { packId: body.packId, team: body.team, seat: body.seat, rounds: body.rounds, allTeams: body.allTeams, cfg: body.cfg };
    const so = seriesOf(body.packId);
    if (so) {
      const jp = seriesPack(body.packId); if (!jp) throw new Error('Catégorie absente');
      Object.assign(o, { level: so.level, car: jp.car, year: jp.year, packId: undefined });
      // livree au choix : ta propre ecurie (seule voiture), le reste du plateau autour
      const lv = body.livery && (jp.liveries || []).find(l => l.skin === body.livery);
      if (lv) {
        const rs = jp.teams.map(t => t.rating).sort((a, b) => a - b);
        const name = lv.team || lv.label || 'Mon écurie';
        o.team = 'own'; o.seat = 0;
        o.extraTeam = { id: 'own', lineage: null, name, fullName: name, color: /^#[0-9a-f]{6}$/i.test(body.color || '') ? body.color : '#f5c400', car: jp.car, baseSkin: lv.skin, keepSkin: true,
          rating: rs[Math.floor(rs.length / 2)] || 92, official: true, extra: true, seatDrivers: [null, null] };
        o.cfg = Object.assign({}, o.cfg || {}, { seats: Object.assign(require('../grid').defaultSeats(jp), { own: [null, null] }) });
      }
    }
    if (!so && body.livery) {
      const pk = c.packs.find(x => x.id === body.packId);
      if (pk && (pk.cars || []).length === 1) {
        const lv = carLiveries(pk.cars[0]).find(l => l.skin === body.livery);
        if (lv) {
          const rs = pk.teams.map(t => t.rating).sort((x, y) => x - y);
          const name = lv.team || lv.label || 'Mon écurie';
          o.team = 'own'; o.seat = 0;
          o.extraTeam = { id: 'own', lineage: null, name, fullName: name, color: /^#[0-9a-f]{6}$/i.test(body.color || '') ? body.color : '#f5c400', car: pk.cars[0], baseSkin: lv.skin, keepSkin: true,
            rating: rs[Math.floor(rs.length / 2)] || 92, official: true, extra: true, seatDrivers: [null, null] };
          o.cfg = Object.assign({}, o.cfg || {}, { seats: Object.assign(require('../grid').defaultSeats(pk), { own: [null, null] }) });
        }
      }
    }
    const cpk = S.packs.find(x => x.id === body.packId && x.custom);
    if (cpk) save.customPack = cpk;
    save.season = Modes.newSeason(c, o);
    if (type === 'quick') {
      save.settings.sprints = !!body.sprint;
      const r = customRound(c, save.season, body);
      save.season.calendar = [r];
      save.name = save.name || ('Course rapide — ' + r.gp);
    } else {
      save.name = save.name || ('Championnat ' + save.season.label);
    }
  } else if (type === 'myteam') {
    const pack = c.packs.find(p => p.id === body.packId);
    if (!pack) throw new Error('Saison introuvable');
    const chassis = body.chassisCar || pack.teams[pack.teams.length - 1].car;
    const car = S.content.cars[chassis];
    if (!car) throw new Error('Châssis introuvable');
    const baseSkin = body.liverySkin && car.skins[body.liverySkin] ? body.liverySkin : Object.keys(car.skins).find(k => !k.startsWith(Liv.PREFIX));
    const startRating = { easy: 92, normal: 86, hard: 80 }[body.level || 'normal'];
    // pilote dont on reprend la livree (pour repeindre les numeros) et son coequipier
    let baseNumber = null, mateSkin = null, mateNumber = null;
    for (const t of pack.teams) {
      const ds = t.drivers.concat(t.reserves || []);
      const i = ds.findIndex(d => d.car === chassis && d.skin === baseSkin);
      if (i < 0) continue;
      baseNumber = ds[i].number;
      const m = ds.find((d, k) => k !== i && d.car === chassis && d.number && d.number !== baseNumber);
      if (m) { mateSkin = m.skin; mateNumber = m.number; }
      break;
    }
    const extra = { id: 'myteam', lineage: null, name: body.teamName || 'Mon Écurie', fullName: body.teamName || 'Mon Écurie', color: body.color || '#00b4ff',
      car: chassis, baseSkin, baseNumber, mateSkin, mateNumber, rating: startRating, official: true, extra: true };
    const mateId = body.teammate;
    save.season = Modes.newSeason(c, { packId: body.packId, team: 'myteam', seat: 0, extraTeam: extra, cfg: { seats: Object.assign(require('../grid').defaultSeats(pack), { myteam: [null, mateId] }) } });
    // le coequipier quitte son ancien baquet
    for (const [tid, seats] of Object.entries(save.season.cfg.seats)) {
      if (tid === 'myteam') continue;
      const i = seats.indexOf(mateId);
      if (i >= 0) { seats[i] = null; Modes.fillSeat(c, save.season.cfg, pack, tid, i); }
    }
    for (const t of pack.teams) save.season.cfg.teams[t.id] = Object.assign({ rating: t.rating, baseRating: t.rating }, save.season.cfg.teams[t.id] || {});
    const pool = require('../grid').driverPool(pack, []);
    const mate = pool[mateId];
    save.myteam = { name: extra.name, color: extra.color, chassis, baseSkin, budget: { easy: 30, normal: 20, hard: 12 }[body.level || 'normal'],
      startBallast: { easy: 15, normal: 30, hard: 45 }[body.level || 'normal'], startRestrictor: { easy: 2, normal: 4, hard: 6 }[body.level || 'normal'],
      rd: { engine: 0, chassis: 0, reliability: 0, driver: 0 }, mateBase: mate && mate.rating ? mate.rating : 78, log: [] };
    Modes.applyMyTeam(save);
    save.name = save.name || (extra.name + ' — ' + save.season.label);
  } else if (type === 'career') {
    const tpl = body.template ? Modes.careerTemplates(c, body.cat).find(t => t.id === body.template) : null;
    const pathStages = body.stages || (tpl && tpl.stages);
    if (!pathStages || !pathStages.length) throw new Error('Parcours de carrière vide');
    save.career = { path: pathStages, stageIdx: 0, rep: body.realistic === false ? 50 : 25, titles: 0, wins: 0, podiums: 0, poles: 0, offers: null, title: tpl ? tpl.title : 'Carrière personnalisée', cat: CATS.get(body.cat) ? body.cat : CATS.ofLevel(pathStages[0].level), format: [25, 50, 75, 100].includes(+body.format) ? +body.format : 100 };
    const first = pathStages[0];
    let team = body.team;
    if (!team) {
      const pack = first.level === 'F1' ? c.packs.find(p => p.id === first.packId) : Modes.juniorPack(c, first.level, first.year);
      const teams = pack.teams.filter(t => t.official);
      team = teams[teams.length - 1].id;
    }
    Modes.startCareerStage(c, save, { team, seat: body.seat, rounds: body.rounds });
    save.name = save.name || ('Carrière — ' + store.profile().name);
  } else throw new Error('Mode inconnu');
  save.summary = summaryOf(save);
  save.card = cardOf(save);
  return store.save(save);
}

function customRound(c, season, body) {
  const year = season.year;
  let r = null;
  if (body.event) {
    const cal = Modes.buildCalendar(c, year, season.level, Modes.getPack(c, season), { keepMissing: true }).rounds;
    r = cal.find(x => x.event === body.event) || null;
    if (!r) {
      const ci = CI.circuit(body.event);
      if (ci) {
        const t = TR.resolve(c.content, body.event, year, { gridSize: 22, hint: Modes.packHint(Modes.getPack(c, season)) });
        r = { event: body.event, circuit: ci.id, gp: ci.gp, name: ci.name, country: ci.country, flag: ci.flag, date: year + '-07-01', sprint: false,
          track: t && t.track, layout: t && t.layout, trackName: t && t.name, pitboxes: t ? t.pitboxes : 0, results: {} };
      }
    }
  }
  if (body.track) {
    const tr = S.content.tracks[body.track];
    const L = tr && tr.layouts[body.layout || ''];
    if (!L) throw new Error('Circuit introuvable');
    const cid = TR.circuitOfTrack(body.track);
    const ci = cid ? CI.circuit(cid) : null;
    r = Object.assign(r || { event: cid || 'custom', circuit: cid || 'custom', gp: ci ? ci.gp : 'Course libre', name: ci ? ci.name : L.name, country: L.country, flag: ci ? ci.flag : '', date: year + '-07-01', sprint: false, results: {} },
      { track: body.track, layout: body.layout || '', trackName: L.name, pitboxes: L.pitboxes, km: cid ? null : (L.length ? L.length / 1000 : null) });
  }
  if (!r || !r.track) throw new Error('Choisis un circuit installé');
  r.round = 1; r.status = 'pending'; r.results = {};
  if (body.weather) r.weather = body.weather;
  if (body.hour != null && body.hour !== '') r.hour = +body.hour;
  r.sprint = !!body.sprint && year >= 2021;
  return r;
}

// Penalites F1 Edition : seulement pour le joueur, si active a ce lancement
function penaltyOpts(ev) {
  let km = 5; try { km = (require('../data/circuits').circuit(ev.circuitId) || {}).km || 5; } catch (e) { /* */ }
  const fillQuali = { entries: ev.entries, km, seed: ev.id || 'q', wet: !!(ev.weather && ev.weather.wet) };
  // l'appli Strategie IA enregistre les tours de course : sans tours enregistres, la course n'a pas ete courue (seance passee)
  const recorder = U.exists(path.join(CFG.acRoot, 'apps', 'lua', 'Gaby_Strategie_IA', 'Gaby_Strategie_IA.lua'));
  if (!ev.f1ePenalties) return { fillQuali, recorder };
  // regle des deux gommes : seulement en Grand Prix (pas en sprint) ; la penalite depasse le temps d'un arret, comme ca ne pas s'arreter ne paie jamais
  // (desactivable par categorie : F3, F4, Formula E… n'ont pas cette regle)
  return { penaltyCar: ev.entries.findIndex(e => e.isPlayer), tolerance: 3, seconds: 10, fillQuali, recorder, tyreRule: ev.step !== 'sprint' && ev.f1eTyreRule !== false, tyreSeconds: 30 };
}

// Fiche resume d'une partie (ecran "Continuer")
const CARD_V = 2; // a augmenter quand le contenu de la carte change : les parties existantes sont refaites

function cardOf(save) {
  if (!save.season) return null;
  const st = Modes.standings(save.season);
  const me = st.drivers.findIndex(d => d.id === 'player');
  let team = st.teams.find(t => t.id === save.season.cfg.player.team);
  // ecurie creee par le joueur (livree perso, Mon ecurie) : elle est dans la partie, pas dans le pack
  if (!team) team = (save.season.cfg.extraTeams || []).find(t => t.id === save.season.cfg.player.team);
  if (!team) { try { const pk = Modes.getPack(ctx(), save.season); team = (pk && pk.teams.find(t => t.id === save.season.cfg.player.team)) || {}; } catch (e) { team = {}; } }
  const done = save.season.calendar.filter(r => r.status === 'done');
  const last = done[done.length - 1];
  const lastRes = last && last.results && last.results.gp;
  const lastPos = lastRes ? lastRes.order.findIndex(o => o.id === 'player') : -1;
  return { v: CARD_V, season: save.season.label, year: save.season.year, team: team.name || save.season.cfg.player.team, color: team.color, pos: me >= 0 ? me + 1 : null, points: me >= 0 ? st.drivers[me].points : 0,
    done: st.done, total: st.total, money: save.career ? save.career.money : null, stage: save.career ? (save.career.stageIdx + 1) + '/' + save.career.path.length : null,
    last: last ? { gp: last.gp, flag: last.flag, pos: lastPos >= 0 ? lastPos + 1 : null, dnf: lastPos >= 0 && lastRes.order[lastPos].dnf } : null, rep: save.career ? save.career.rep : null,
    level: save.season.level || 'F1', preview: playerPreview(save),
    // categories ou la carriere apparait : celle ou elle a ete lancee (anciennes carrieres : la F1) et celle de la saison en cours
    cats: save.career ? Array.from(new Set([save.career.cat || 'f1', CATS.ofLevel(save.season.level)])) : null,
    // manches passees : courues, mais aussi sautees ou sans circuit (une course interrompue puis passee compte)
    passed: save.season.calendar.filter(r => r.status === 'done' || r.status === 'skipped' || r.status === 'missing').length };
}

// photo de la voiture du joueur (cartes de carriere et de sauvegarde)
function playerPreview(save) {
  try {
    const pl = save.season.cfg.player;
    const pk = Modes.getPack(ctx(), save.season);
    const t = pk && pk.teams.find(x => x.id === pl.team);
    const d = t && (t.drivers[pl.seat || 0] || t.drivers[0]);
    const own = !t && (save.season.cfg.extraTeams || []).find(x => x.id === pl.team);
    if (own && own.car && own.baseSkin) return '/img/car/' + encodeURIComponent(own.car) + '/' + encodeURIComponent(own.baseSkin) + '/preview.jpg';
    return d ? '/img/car/' + encodeURIComponent(d.car) + '/' + encodeURIComponent(d.skin) + '/preview.jpg' : null;
  } catch (e) { return null; }
}

// cartes des parties : celles d'une ancienne version sont refaites une fois (contenu analyse)
function savesWithCards() {
  const list = store.listSaves();
  if (!S.content) return list;
  for (const x of list) {
    if (!x.card || x.card.v === CARD_V) continue;
    try { const sv = store.load(x.id); if (sv && sv.season) { sv.card = cardOf(sv); store.save(sv, true); x.card = sv.card; } } catch (e) { /* partie illisible : carte gardee */ }
  }
  return list;
}

function summaryOf(save) {
  if (!save.season) return '';
  const st = Modes.standings(save.season);
  const me = st.drivers.findIndex(d => d.id === 'player');
  return save.season.label + ' · manche ' + st.done + '/' + st.total + (me >= 0 ? ' · P' + (me + 1) + ' (' + st.drivers[me].points + ' pts)' : '');
}
