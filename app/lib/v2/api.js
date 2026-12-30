'use strict';
// Routes /api/v2/* de la nouvelle interface (ui2). Les routes historiques (/api/*) ne changent pas :
// l'ancienne interface continue de marcher a l'identique.
const fs = require('fs');
const path = require('path');
const U = require('../util');
const SER = require('../donnees/series');
const CATS = require('../categories');
const ENDU = require('../categories/endurance');
const SHOW = require('../categories/showroom');
const PACKS = require('../categories/packs');
const RULES = require('../categories/rules');
const EC = require('../categories/endu-career');
const LIFE = require('../categories/endu-life');
const REC = require('../records');
const TRO = require('../trophees');
const { send, fail, readBody } = require('../core/http');

module.exports = function v2(o) {
  // o = { S, store, cfg: () => CFG, data, port, version, weatherName: () => fn, contentChanged: () => void }
  const S = o.S, store = o.store;
  const Musiques = require('../musiques');
  const EM = require('./endurance-mode')({ data: o.data, cfg: o.cfg, content: () => S.content, profile: () => store.profile(), settings: () => store.settings(), playerSkins: () => S.playerSkins, port: o.port, weatherName: o.weatherName, casque: o.casque });
  const COTE = require('./a-cote')({ S, store, EM, ctx: o.ctx, summaryOf: o.summaryOf, cardOf: o.cardOf });
  const CP = require('./course-perso')({ S, data: o.data, port: o.port, cfg: o.cfg, profile: () => store.profile(), settings: () => store.settings(), weatherName: o.weatherName, casque: o.casque, fin: (ev, res) => (ev.defi ? DEFIS.fin(ev, res) : ev.champ ? MESURE.fin(ev, res) : null) });
  const PHOTO = require('./mode-photo')({ S, data: o.data, cfg: o.cfg, profile: () => store.profile(), settings: () => store.settings(), weatherName: o.weatherName, casque: o.casque });
  const DEFIS = require('./defis')({ S, data: o.data, CP, profile: () => store.profile(), settings: () => store.settings() });
  const MESURE = require('./sur-mesure')({ S, data: o.data, CP });

  const preview = (car, skin) => '/img/car/' + encodeURIComponent(car) + '/' + encodeURIComponent(skin) + '/preview.jpg';
  function categoryOfSave(sv) { return CATS.ofLevel(sv && sv.season && sv.season.level); }
  function legacySaves() {
    return store.listSaves().map(x => { let cat = 'f1'; try { cat = categoryOfSave(store.load(x.id)); } catch (e) { /* */ }
      return Object.assign({}, x, { category: cat, legacy: true, href: '/#/partie/' + encodeURIComponent(x.id) }); });
  }

  // Statistiques de pilote : toutes les parties (saison en cours + saisons terminees), par categorie, avec les records
  const WET_KEY = /rain|drizzle|storm/;
  function legacyRaces(cal, label) {
    const out = [];
    for (const rd of cal || []) {
      const g = rd.results && rd.results.gp; if (!g || !Array.isArray(g.order)) continue;
      const i = g.order.findIndex(x => x.id === 'player'); if (i < 0) continue;
      const q = Array.isArray(g.quali) ? g.quali.indexOf('player') + 1 : 0;
      out.push({ pos: i + 1, of: g.order.length, dnf: !!g.order[i].dnf, pole: q === 1, chrono: !!(g.qualiBest && g.qualiBest.player), start: q || null, fastest: g.fastest === 'player', name: rd.gp || rd.name, flag: rd.flag || '', key: rd.circuit || rd.event || rd.track, season: label || '',
        // resultats d'avant l'enregistrement de la pluie : la meteo de la manche
        sim: !!g.simulated, wet: g.wet != null ? !!g.wet : WET_KEY.test(g.weather && g.weather !== 'auto' ? g.weather : rd.weather || '') });
    }
    return out;
  }
  const colorOf = cat => (CATS.get(cat) || {}).color || '#e10600';
  // saison terminee d'une partie de monoplace : ce qu'il faut pour les trophees et l'affiche
  function legacySeason(sv, n, a) {
    const cat = CATS.ofLevel(a.level), sm = a.summary || {}, races = legacyRaces(a.calendar, a.label);
    const me = ((a.standings && a.standings.drivers) || []).find(d => d.id === 'player') || {};
    const last = (a.calendar || []).map(r => r.results && r.results.gp && r.results.gp.car).filter(Boolean).pop();
    const photos = [last && preview(last.car, last.skin), o.playerPreview && o.playerPreview({ season: Object.assign({}, a, { cfg: a.cfg || { player: a.player || {} } }) })].filter(Boolean);
    return { id: 'mono:' + sv.id + ':' + n, save: sv.id, game: sv.name || '', at: a.at || sv.updated || 0, cat, label: a.label || '', year: a.year, team: sm.team || me.teamName || '', color: me.color || colorOf(cat),
      pos: sm.pos, of: sm.of, points: sm.points || 0, wins: sm.wins || 0, podiums: sm.podiums || 0, poles: sm.poles || 0, champion: !!sm.champion, photos, races };
  }
  function enduSeason(s, r, races, at) {
    const cat = s.category === 'gt' ? 'gt' : 'endurance', C = ENDU.BY_ID[r.cls] || {};
    return { id: 'endu:' + s.id + ':' + r.year, save: s.id, game: s.name || '', at, cat, cls: r.cls, clsLabel: C.label || '', label: (CATS.get(cat) || {}).name + ' ' + r.year, year: r.year, team: r.team || r.carName || '', carName: r.carName || '', color: C.color || colorOf(cat),
      pos: r.pos, of: r.of, points: Math.round((r.points || 0) * 10) / 10, wins: r.wins || 0, podiums: r.podiums || 0, poles: races.filter(x => x.pole).length, champion: !!r.champion, photos: r.car ? [preview(r.car, r.skin)] : [], races };
  }
  // une entree par partie et par categorie : les series ne passent pas d'une partie a l'autre. only : une seule partie
  function collect(only) {
    const list = [];
    const add = (cat, name, races, titles, seasons) => { if (races.length || titles) list.push({ cat, name, races, titles: titles || 0, seasons: seasons || [] }); };
    for (const x of store.listSaves()) {
      if (only && x.id !== only) continue;
      let sv; try { sv = store.load(x.id); } catch (e) { continue; }
      if (!sv || !sv.season) continue;
      const by = {};
      const put = (cat, races, title, season) => { const b = by[cat] = by[cat] || { races: [], titles: 0, seasons: [] }; b.races.push(...races); if (title) b.titles++; if (season && sv.type !== 'quick') b.seasons.push(season); };
      const ad = path.join(o.data, 'archives', U.slug(sv.id));
      const nums = U.listFiles(ad).filter(f => /^\d+\.json$/.test(f)).map(f => parseInt(f, 10)).sort((a, b) => a - b);
      for (const n of nums) { const a = U.readJson(path.join(ad, n + '.json'), null); if (!a) continue; const se = legacySeason(sv, n, a); put(se.cat, se.races, se.champion, se); }
      // saison terminee : elle est deja dans les archives, on ne la compte pas deux fois
      const last = (sv.history || []).length - 1;
      if (!(sv.seasonOver && nums.includes(last))) {
        const over = sv.seasonOver && sv.type !== 'quick' && last >= 0;
        const races = legacyRaces(sv.season.calendar, sv.season.label);
        put(categoryOfSave(sv), races, over && sv.history[last].champion, over ? legacySeason(sv, last, Object.assign({}, sv.season, { summary: sv.history[last], at: sv.updated })) : null);
      }
      for (const cat of Object.keys(by)) add(cat, sv.name || '', by[cat].races, sv.type === 'quick' ? 0 : by[cat].titles, by[cat].seasons);
    }
    for (const x of EM.list()) {
      if (only && x.id !== only) continue;
      const s = EM.load(x.id); if (!s) continue;
      const pro = s.pro || {}, past = pro.seasons || [];
      // saisons gardees avant l'arrivee des trophees : une manche sans aucun chrono n'a pas ete courue
      for (const p of past) for (const r of p.races) if (r.sim == null) { r.sim = !r.best; r.chrono = !!r.pole; }
      const seasons = (pro.history || []).map(h => { const p = past.find(q => q.year === h.year); return enduSeason(s, h, p ? p.races : [], (p && p.at) || s.created || 0); });
      if (s.type !== 'quick' && (s.calendar || []).length && s.calendar.every(r => r.status === 'done')) {
        const at = Math.max(...s.calendar.map(r => (r.results && r.results.at) || 0)) || s.updated || 0;
        seasons.push(enduSeason(s, EC.review(s), LIFE.races(s), at));
      }
      add(s.category === 'gt' ? 'gt' : 'endurance', s.name || '', LIFE.allRaces(s), seasons.filter(z => z.champion).length, seasons);
    }
    if (!only) { const free = CP.races(); if (free.length) add('perso', 'Course perso', free, 0); }
    return list;
  }
  const careers = () => collect().map(c => Object.assign({ cat: c.cat, name: c.name, titles: c.titles }, REC.compute(c.races)));
  // saisons terminees, la plus recente d'abord
  function seasons(only) {
    const prof = store.profile();
    return { pilot: { name: prof.name, number: prof.number, nat: prof.nat }, list: collect(only).flatMap(c => c.seasons).sort((a, b) => b.at - a.at) };
  }
  // trophees : nouveaux trophees notes au passage (data/trophees.json)
  function trophees() {
    const r = TRO.sync(collect(), store.get('trophees.json', null), Date.now());
    if (r.fresh.length || r.first) store.set('trophees.json', r.won);
    return { items: r.items, fresh: r.fresh, first: r.first };
  }
  // affiche de fin de saison : image dessinee par l'interface, gardee dans data/affiches
  const posterDir = path.join(o.data, 'affiches');
  function posterRoute(req, res, p, url) {
    if (p === '/affiche/ouvrir') {
      fs.mkdirSync(posterDir, { recursive: true });
      if (process.platform === 'win32') require('child_process').spawn('explorer.exe', [posterDir], { detached: true, stdio: 'ignore' }).unref();
      return send(res, 200, { ok: true, folder: posterDir });
    }
    const parts = []; let size = 0;
    req.on('data', c => { size += c.length; if (size > 30e6) req.destroy(); else parts.push(c); });
    req.on('end', () => {
      try {
        const buf = Buffer.concat(parts);
        if (buf.length < 100 || buf.slice(1, 4).toString() !== 'PNG') throw new Error('Image invalide');
        fs.mkdirSync(posterDir, { recursive: true });
        const f = path.join(posterDir, U.slug(url.searchParams.get('nom') || 'saison') + '.png');
        fs.writeFileSync(f, buf);
        send(res, 200, { ok: true, file: f });
      } catch (e) { fail(res, e.message); }
    });
  }
  function stats() {
    const by = {};
    for (const c of careers()) (by[c.cat] = by[c.cat] || []).push(c);
    const out = {};
    for (const [cat, l] of Object.entries(by)) out[cat] = Object.assign({ titles: l.reduce((a, c) => a + c.titles, 0) }, REC.merge(l).totals);
    return out;
  }
  // records toutes categories confondues, et bilan par circuit
  function records() {
    const l = careers();
    const m = REC.merge(l), CI = require('../donnees/circuits');
    for (const c of m.circuits) { const k = CI.circuit(c.key); if (k) { c.name = k.name || c.name; c.flag = k.flag || c.flag; } }
    return Object.assign({ titles: l.reduce((a, c) => a + c.titles, 0) }, m);
  }

  function enduranceContent() {
    const det = S.content ? ENDU.detect(S.content) : {};
    const year = new Date().getFullYear();
    const TR = require('../tracks'), CI = require('../donnees/circuits');
    const cal = ev => { const t = S.content ? TR.resolve(S.content, ev.event, year, {}) : null; const c = CI.circuit(ev.event) || {};
      return Object.assign({}, ev, { flag: c.flag, circuit: c.name, installed: !!t, track: t && t.track, layout: t && t.layout, trackName: t && t.name, pitboxes: t && t.pitboxes }); };
    return {
      classes: ENDU.CLASSES.map(c => ({ id: c.id, label: c.label, color: c.color, desc: c.desc,
        cars: (det[c.id] || []).map(x => ({ car: x.car, name: x.name, brand: x.brand, year: x.year, liveries: x.skins.map(s => ({ skin: s.skin, team: s.team, number: s.number, driver: s.driver, preview: preview(x.car, s.skin) })) })) })),
      calendar: ENDU.CALENDAR.map(cal),
      gtCalendar: ENDU.GT_CALENDAR.map(cal),
      tracks: S.content ? TR.allLayouts(S.content).map(t => Object.assign({}, t, { track: t.track, layout: t.layout || '', name: t.name, pitboxes: t.pitboxes, km: t.length ? Math.round(t.length / 100) / 10 : null })).sort((a, b) => a.name.localeCompare(b.name)) : [],
      points: ENDU.POINTS, needs: require('../categories/endu-career').needs(det, 'endurance'),
    };
  }

  // Paddock d'une categorie : la partie la plus recente a continuer, sa prochaine manche et le haut du classement
  // (une course rapide deja courue n'a plus rien a continuer : on propose la partie d'avant)
  function paddock(cat) {
    const C = CATS.get(cat);
    if (!C) return null;
    if (C.engine !== 'legacy') {
      let s = null;
      for (const x of EM.list()) { if (x.category !== cat) continue; const v = EM.view(EM.load(x.id)); if (v.type === 'quick' && !v.next) continue; s = v; break; }
      if (!s) return { save: null };
      const me = s.roster.find(e => e.isPlayer) || {};
      const st = (s.standings[me.cls] || []).slice(0, 5).map((r, i) => ({ pos: i + 1, name: r.name, team: r.car, color: (ENDU.BY_ID[me.cls] || {}).color, points: r.points, isPlayer: !!r.isPlayer }));
      const mine = (s.standings[me.cls] || []).findIndex(r => r.isPlayer);
      return { save: { id: s.id, name: s.name, type: s.type, summary: s.summary, href: '#/endurance/' + encodeURIComponent(s.id), engine: 'endurance', car: me.car, skin: me.skin, cls: me.cls },
        next: s.next ? { name: s.next.name, flag: s.next.flag, trackName: s.next.trackName, track: s.next.track, layout: s.next.layout, date: s.next.date, round: s.next.round, total: s.calendar.length, hours: s.cfg.raceHours || s.next.hours } : null,
        standings: st, me: mine >= 0 ? { pos: mine + 1, points: s.standings[me.cls][mine].points, label: (ENDU.BY_ID[me.cls] || {}).label } : null, pending: !!s.pending };
    }
    let best = null;
    for (const x of store.listSaves()) { let sv; try { sv = store.load(x.id); } catch (e) { continue; } if (!sv || !sv.season || categoryOfSave(sv) !== cat) continue; if (sv.type === 'quick' && !sv.season.calendar.some(r => r.status !== 'done' && r.status !== 'skipped')) continue; if (!best || (x.updated || 0) > (best.x.updated || 0)) best = { x, sv }; }
    if (!best) return { save: null };
    const sv = best.sv, Modes = require('../modes');
    const st = Modes.standings(sv.season);
    const ni = sv.season.calendar.findIndex(r => r.status !== 'done' && r.status !== 'skipped');
    const r = ni >= 0 ? sv.season.calendar[ni] : null;
    const me = st.drivers.findIndex(d => d.id === 'player');
    const pl = sv.season.cfg && sv.season.cfg.player || {};
    return { save: { id: sv.id, name: best.x.name, type: sv.type, summary: best.x.summary, href: '#/partie/' + encodeURIComponent(sv.id), engine: 'legacy', team: (best.x.card && best.x.card.team) || pl.team, career: !!sv.career, level: sv.season.level, year: sv.season.year,
        programmes: sv.type !== 'quick' && !sv.parent ? COTE.sidesOf(sv.id).filter(p => p.year === sv.season.year || p.next).map(p => ({ label: p.clsLabel, color: p.color, team: p.team, pos: p.pos, category: p.category, next: p.next && p.next.name })) : [] },
      next: r ? { name: r.gp, flag: r.flag, trackName: r.trackName || r.name, track: r.track, layout: r.layout, date: r.date, round: r.round || ni + 1, total: sv.season.calendar.length, sprint: !!r.sprint } : null,
      standings: st.drivers.slice(0, 5).map((d, i) => ({ pos: i + 1, name: d.name, team: d.teamName, color: d.color, points: d.points, isPlayer: d.id === 'player' })),
      me: me >= 0 ? { pos: me + 1, points: st.drivers[me].points, gap: me > 0 ? st.drivers[0].points - st.drivers[me].points : 0 } : null, pending: !!sv.pending, done: st.done, total: st.total };
  }

  // Bibliotheque : tout le contenu installe, range par categorie (F1, F2, F3… Endurance, GT, autres)
  function library() {
    const cars = Object.values((S.content && S.content.cars) || {});
    const catOf = {};
    for (const p of S.packs || []) for (const c of p.cars || []) catOf[c] = 'f1';
    for (const j of S.juniors || []) for (const v of (j.variants || [{ car: j.car }])) if (!catOf[v.car]) catOf[v.car] = CATS.ofLevel(j.level) || 'autres';
    const out = {};
    for (const C of CATS.CATEGORIES) out[C.id] = [];
    out.autres = [];
    for (const c of cars) {
      const skins = Object.values(c.skins || {}).filter(s => !s.generated);
      const first = skins[0];
      const item = { car: c.id, name: c.name, brand: c.brand, year: c.year, cls: c.cls, liveries: skins.length, preview: first ? preview(c.id, first.id) : null };
      const ec = ENDU.classOf(c);
      if (catOf[c.id] && out[catOf[c.id]]) out[catOf[c.id]].push(item);
      else if (ec === 'GT3') out.gt.push(Object.assign(item, { enduClass: ec }));
      else if (ec) out.endurance.push(Object.assign(item, { enduClass: ec }));
      else out.autres.push(item);
    }
    for (const k of Object.keys(out)) out[k].sort((a, b) => (b.year || 0) - (a.year || 0) || String(a.name).localeCompare(String(b.name)));
    const groups = CATS.CATEGORIES.map(C => ({ id: C.id, name: C.name, color: C.color })).concat([{ id: 'autres', name: 'Autres voitures', color: '#777' }]);
    const where = S.content && S.content.tracks ? require('../tracks').sites(S.content) : {};
    const tracks = Object.values((S.content && S.content.tracks) || {}).map(t => ({ id: t.id, layouts: Object.values(t.layouts).map(L => Object.assign({ layout: L.layout || '', name: L.name, km: L.length ? Math.round(L.length / 100) / 10 : null, pitboxes: L.pitboxes, ai: !!L.ai, country: L.country }, where[t.id + '|' + L.layout])) }));
    return { cars: out, groups, tracks, counts: { cars: cars.length, tracks: tracks.length } };
  }

  // ---------------------------------------------------------------- carriere multi-categories
  // Une carriere (partie « career » de l'ancien moteur : F4 -> F3 -> F2 -> F1…) peut avoir des programmes en parallele :
  // championnat d'endurance (Hypercar, LMP2, LMP3) ou championnat GT (GT3). Les offres dependent de la reputation.
  const OFFER_REP = { HYPERCAR: 60, LMP2: 40, LMP3: 0, GT3: 0 };
  function careerInfo(id) {
    const sv = store.load(id);
    if (!sv || !sv.career) throw new Error('Carrière introuvable');
    const rep = sv.career.rep || 0;
    const det = S.content ? ENDU.detect(S.content) : {};
    const progs = COTE.sidesOf(id).filter(p => p.year === sv.season.year || p.next);
    const busy = new Set(progs.filter(p => p.next && p.engine === 'endu').map(p => p.category));
    const offers = [];
    for (const cls of ['HYPERCAR', 'LMP2', 'LMP3', 'GT3']) {
      const cars = det[cls] || [];
      if (!cars.length) continue;
      const series = cls === 'GT3' ? 'gt' : 'endurance';
      // une offre par ecurie (livree) : on en propose 3 au plus, les mieux placees d'abord
      const seen = new Set(), teams = [];
      // a tour de role dans chaque modele installe, pour varier les constructeurs
      const most = Math.max(...cars.map(c => c.skins.length));
      for (let i = 0; i < most; i++) for (const c of cars) { const k = c.skins[i]; if (!k) continue; const t = k.team || c.brand || c.name; if (seen.has(t)) continue; seen.add(t); teams.push({ team: t, car: c.car, carName: c.name, skin: k.skin, number: k.number, preview: preview(c.car, k.skin) }); }
      const need = OFFER_REP[cls];
      offers.push({ cls, label: ENDU.BY_ID[cls].label, color: ENDU.BY_ID[cls].color, series, seriesName: series === 'gt' ? 'Championnat GT' : 'Championnat du monde d\'endurance',
        need, open: rep >= need, busy: busy.has(series), teams: teams.slice(0, 3) });
    }
    // agenda commun : prochaine manche de la saison principale et de chaque programme, par date
    const Modes = require('../modes');
    const agenda = [];
    const cal = (sv.season && sv.season.calendar) || [];
    const ni = cal.findIndex(r => r.status !== 'done' && r.status !== 'skipped');
    const md = d => String(d || '').slice(5);
    if (ni >= 0) { const r = cal[ni]; agenda.push({ kind: 'main', level: sv.season.level, cat: CATS.ofLevel(sv.season.level), name: r.gp, flag: r.flag, date: r.date, md: md(r.date), round: r.round || ni + 1, total: cal.length, href: '#/partie/' + encodeURIComponent(id) }); }
    for (const p of progs) if (p.next) agenda.push({ kind: 'prog', cat: p.category, cls: p.cls, label: p.clsLabel, color: p.color, name: p.next.name, flag: p.next.flag, date: p.next.date, md: md(p.next.date), round: p.next.round, total: p.total, href: p.href, pending: p.pending });
    agenda.sort((a, b) => a.md.localeCompare(b.md));
    let main = null;
    try { const st = Modes.standings(sv.season); const i = st.drivers.findIndex(d => d.id === 'player'); main = { level: sv.season.level, cat: CATS.ofLevel(sv.season.level), year: sv.season.year, pos: i >= 0 ? i + 1 : null, points: i >= 0 ? st.drivers[i].points : 0, team: (sv.season.cfg && sv.season.cfg.player || {}).team }; } catch (e) { /* */ }
    return { id, rep, main, programmes: progs, offers, agenda };
  }
  function signProgramme(id, b) {
    const sv = store.load(id);
    if (!sv || !sv.career) throw new Error('Carrière introuvable');
    const cls = String(b.cls || '');
    if (!(cls in OFFER_REP)) throw new Error('Classe inconnue');
    if ((sv.career.rep || 0) < OFFER_REP[cls]) throw new Error('Réputation insuffisante pour cette offre (il faut ' + OFFER_REP[cls] + ')');
    const series = cls === 'GT3' ? 'gt' : 'endurance';
    const counts = series === 'gt' ? { GT3: 14 } : { HYPERCAR: 8, LMP2: 6, LMP3: 4, GT3: 8 };
    const st = sv.settings || {};
    const events = b.events || COTE.eventsFor(id, series);
    if (!events.length) throw new Error('Toutes les courses de ce championnat tombent les mêmes week-ends que ta saison');
    return EM.create({ type: 'championship', series, career: id, counts, year: sv.season && sv.season.year, player: { cls, car: b.car, skin: b.skin },
      name: (series === 'gt' ? 'Programme GT3' : 'Programme WEC ' + ENDU.BY_ID[cls].label) + (b.team ? ' · ' + String(b.team).slice(0, 30) : ''),
      realMinutes: +b.realMinutes || 45, difficulty: st.difficulty || 92, aggression: st.aggression || 30, quali: true, practice: false, events });
  }

  // ---------------------------------------------------------------- packs de categories et regles par categorie
  const packState = () => store.get('categories.json', {});
  const savePackState = st => store.set('categories.json', st);
  function categories() {
    const ov = PACKS.overview(S, packState(), null);
    const by = Object.fromEntries(ov.cats.map(c => [c.id, c]));
    const none = !ov.cats.some(c => c.enabled);
    return CATS.list(S).map(c => Object.assign(c, { enabled: none ? c.id === 'f1' : !!(by[c.id] && by[c.id].enabled), ask: !!(by[c.id] && by[c.id].ask) }));
  }
  function packsView() {
    const ov = PACKS.overview(S, packState(), require('../catalogue').load());
    const st = store.settings();
    for (const c of ov.cats) c.rulesCustom = RULES.sheet(c.id, st).custom;
    return ov;
  }
  // voitures deplacees : le contenu en memoire est mis a jour tout de suite, puis reverifie
  function dropCars(ids) {
    for (const id of ids) if (S.content && S.content.cars) delete S.content.cars[id];
    if (o.contentChanged) o.contentChanged(ids.length > 0);
  }
  async function packsRoute(req, res, p, url) {
    if (p === '/packs') return send(res, 200, packsView());
    if (p === '/packs/find') {
      const r = require('../categories/finder').find(S, require('../catalogue').load(), url.searchParams.get('q') || '', { cat: url.searchParams.get('cat'), sort: url.searchParams.get('sort'), page: url.searchParams.get('page'), per: url.searchParams.get('per') });
      const by = Object.fromEntries(packsView().cats.map(c => [c.id, c]));
      for (const it of r.items) { const c = by[it.cat] || {}; it.catEnabled = !!c.enabled; it.catAvailable = !!c.available; }
      return send(res, 200, r);
    }
    if (p === '/packs/items') { const cat = url.searchParams.get('cat'); if (!CATS.get(cat)) return fail(res, 'Catégorie inconnue', 404);
      return send(res, 200, { cat, items: PACKS.items(S, cat, require('../catalogue').load()), cars: PACKS.carsOf(S, cat), removed: (packState().removed || {})[cat] || [] }); }
    if (p === '/rules' && req.method !== 'POST') { const cat = url.searchParams.get('cat'); if (!RULES.PRESETS[cat]) return fail(res, 'Catégorie inconnue', 404); return send(res, 200, RULES.sheet(cat, store.settings())); }
    if (req.method !== 'POST') return null;
    const b = await readBody(req);
    if (p === '/packs/enabled') {
      const st = PACKS.setEnabled(packState(), b.enabled);
      if (!PACKS.overview(S, st, null).cats.some(c => c.enabled)) throw new Error('Garde au moins une catégorie affichée');
      savePackState(st); return send(res, 200, packsView());
    }
    if (p === '/packs/remove') {
      const r = PACKS.removeCars(S, packState(), String(b.cat || ''), (o.cfg() || {}).acRoot);
      savePackState(r.state); dropCars(r.moved);
      return send(res, 200, Object.assign(packsView(), { moved: r.moved.length, kept: r.kept.length, errors: r.errors }));
    }
    if (p === '/packs/restore') {
      const r = PACKS.restoreCars(packState(), String(b.cat || ''), (o.cfg() || {}).acRoot);
      savePackState(r.state); if (o.contentChanged) o.contentChanged(true, true);
      return send(res, 200, Object.assign(packsView(), { back: r.back.length, left: r.left }));
    }
    if (p === '/rules') {
      const cat = String(b.cat || '');
      if (!RULES.PRESETS[cat]) return fail(res, 'Catégorie inconnue', 404);
      const st = store.settings();
      const all = Object.assign({}, st.catRules || {});
      if (b.reset) delete all[cat]; else all[cat] = RULES.sanitize(cat, b.values || {});
      const saved = Object.assign({}, store.get('settings.json', {}), { catRules: all });
      store.saveSettings(saved);
      return send(res, 200, RULES.sheet(cat, store.settings()));
    }
    return null;
  }

  // source Telegram de « Trouver » (lib/telegram)
  let _tg = null;
  const TG = () => _tg || (_tg = require('../telegram')({ data: o.data, cfg: o.cfg, content: () => S.content, contentChanged: () => { if (o.contentChanged) o.contentChanged(true, true); } }));
  if (!process.env.F1E_NO_LAUNCH) setTimeout(() => { try { TG().autoConnect(); } catch (e) { console.error('Telegram', e.message); } }, 8000).unref();

  async function handle(req, res, url) {
    const p = url.pathname.slice('/api/v2'.length);
    let m;
    if (p.startsWith('/tg/')) return TG().handle(req, res, p, url);
    try {
      if (p === '/home') {
        const prof = store.profile();
        return send(res, 200, { version: o.version, scanning: !!S.scanning, profile: { name: prof.name, number: prof.number, nat: prof.nat, short: prof.short },
          categories: categories(), saves: legacySaves().concat(EM.list()).sort((a, b) => (b.updated || 0) - (a.updated || 0)).slice(0, 30) });
      }
      if (p === '/categories') return send(res, 200, categories());
      if (p === '/packs' || p.startsWith('/packs/') || p === '/rules') { const r = await packsRoute(req, res, p, url); if (r !== null) return r; return fail(res, 'Action inconnue', 404); }
      if (p === '/paddock') return send(res, 200, paddock(url.searchParams.get('cat') || 'f1') || { save: null });
      if (p === '/stats') return send(res, 200, stats());
      if (p === '/records') return send(res, 200, records());
      if (p === '/saisons') return send(res, 200, seasons(url.searchParams.get('partie')));
      if (p === '/trophees' && req.method === 'POST') return send(res, 200, trophees());
      if ((p === '/affiche' || p === '/affiche/ouvrir') && req.method === 'POST') return posterRoute(req, res, p, url);
      if (p === '/defis') return send(res, 200, req.method === 'POST' ? DEFIS.launch(await readBody(req)) : DEFIS.view());
      if (p.startsWith('/sur-mesure')) {
        if (req.method !== 'POST') return send(res, 200, url.searchParams.get('id') ? MESURE.get(url.searchParams.get('id')) : MESURE.view());
        const b = await readBody(req), f = { '/sur-mesure': 'create', '/sur-mesure/launch': 'launch', '/sur-mesure/simulate': 'simulate', '/sur-mesure/delete': 'remove' }[p];
        return f ? send(res, 200, MESURE[f](b)) : fail(res, 'Action inconnue', 404);
      }
      if (p.startsWith('/photo')) {
        if (req.method !== 'POST') return p === '/photo' ? send(res, 200, PHOTO.view()) : p === '/photo/event' ? send(res, 200, PHOTO.status()) : fail(res, 'Action inconnue', 404);
        const b = await readBody(req);
        if (p === '/photo/launch') return send(res, 200, PHOTO.launch(b));
        if (p === '/photo/finish') return send(res, 200, PHOTO.finish());
        if (p === '/photo/scene') return send(res, 200, PHOTO.save(b));
        if (p === '/photo/scene/delete') return send(res, 200, PHOTO.remove(String(b.id || '')));
        return fail(res, 'Action inconnue', 404);
      }
      if (p.startsWith('/perso')) {
        // course perso : n'importe quelle voiture, n'importe quel circuit, ses propres regles
        if (p === '/perso') return send(res, 200, CP.view());
        if (p === '/perso/catalog') return send(res, 200, CP.catalog());
        if (p === '/perso/car') return send(res, 200, CP.liveries(url.searchParams.get('id') || ''));
        if (p === '/perso/event') return send(res, 200, CP.status());
        if (req.method === 'POST') {
          const b = await readBody(req);
          if (p === '/perso/launch') return send(res, 200, CP.launch(b));
          if (p === '/perso/finish') return send(res, 200, CP.finish(b.keep !== false));
          if (p === '/perso/cancel') return send(res, 200, CP.cancel());
          if (p === '/perso/preset') return send(res, 200, CP.savePreset(b));
          if (p === '/perso/preset/delete') return send(res, 200, CP.deletePreset(String(b.id || '')));
        }
        return fail(res, 'Action inconnue', 404);
      }
      if ((m = p.match(/^\/career\/([^/]+)$/))) return send(res, 200, careerInfo(decodeURIComponent(m[1])));
      if ((m = p.match(/^\/career\/([^/]+)\/programme$/)) && req.method === 'POST') return send(res, 200, EM.view(signProgramme(decodeURIComponent(m[1]), await readBody(req))));
      if ((m = p.match(/^\/a-cote\/([^/]+)(?:\/(plan|retirer))?$/))) {
        const id = decodeURIComponent(m[1]);
        if (!S.content) return fail(res, 'Contenu pas encore chargé');
        let left;
        if (req.method === 'POST') { const b = await readBody(req); if (m[2] === 'plan') return send(res, 200, COTE.plan(id, b.cats)); if (m[2] === 'retirer') COTE.drop(id, b.id); else left = COTE.add(id, b.cats); }
        return send(res, 200, Object.assign(COTE.info(id), left && left.length ? { left } : {}));
      }
      if (p === '/library') return send(res, 200, library());
      if (p === '/showroom') return S.content ? send(res, 200, SHOW.garage(S)) : fail(res, 'Contenu pas encore chargé');
      if (p === '/showroom/car') { const f = SHOW.fiche(S, o.cfg().acRoot, url.searchParams.get('id') || ''); return f ? send(res, 200, f) : fail(res, 'Voiture introuvable', 404); }
      if (p === '/endurance/content') return send(res, 200, enduranceContent());
      if (p === '/endurance/saves') { const c = url.searchParams.get('cat'); return send(res, 200, EM.list().filter(x => !c || x.category === c)); }
      if (p === '/endurance/new' && req.method === 'POST') { const s = EM.create(await readBody(req)); return send(res, 200, EM.view(s)); }
      if ((m = p.match(/^\/endurance\/save\/([^/]+)(\/[a-z]+)?$/))) {
        const s = EM.load(decodeURIComponent(m[1]));
        if (!s) return fail(res, 'Partie introuvable', 404);
        const sub = m[2] || '';
        if (!sub) return send(res, 200, EM.view(s));
        if (sub === '/event') return send(res, 200, Object.assign(EM.status(s), { appel: require('../grilleenjeu').appel() }));
        if (sub === '/presentation') return send(res, 200, { p: EM.presentation(s, require('../tours')(() => o.cfg().acRoot, o.data).list(), url.searchParams.has('ordre') ? url.searchParams.get('ordre').split(',').map(Number) : null), musique: Musiques.avant(o.data) });
        if (sub === '/career') return send(res, 200, EM.careerInfo(s));
        if (req.method !== 'POST') return fail(res, 'Action inconnue', 404);
        const b = await readBody(req);
        if (sub === '/launch') { const ev = EM.launch(s); return send(res, 200, { event: ev, save: EM.view(s) }); }
        if (sub === '/apply') return send(res, 200, EM.view(EM.apply(s, b.mode)));
        if (sub === '/simulate') return send(res, 200, EM.view(EM.simulate(s)));
        if (sub === '/cancel') return send(res, 200, EM.view(EM.cancel(s)));
        if (sub === '/nextseason') return send(res, 200, EM.view(EM.nextSeason(s, b)));
        if (sub === '/delete') { EM.remove(s.id); return send(res, 200, { ok: true }); }
        return fail(res, 'Action inconnue', 404);
      }
      return fail(res, 'Route inconnue', 404);
    } catch (e) {
      console.error(e);
      return fail(res, e, 400);
    }
  }

  return { handle, stats, records, seasons, trophees, library, enduranceContent, EM, TG };
};
