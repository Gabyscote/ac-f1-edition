'use strict';
// Routes /api/v2/* de la nouvelle interface (ui2). Les routes historiques (/api/*) ne changent pas :
// l'ancienne interface continue de marcher a l'identique.
const fs = require('fs');
const path = require('path');
const U = require('../util');
const SER = require('../data/series');
const CATS = require('../categories');
const ENDU = require('../categories/endurance');
const { send, fail, readBody } = require('../core/http');

module.exports = function v2(o) {
  // o = { S, store, cfg: () => CFG, data, port, version, weatherName: () => fn }
  const S = o.S, store = o.store;
  const EM = require('./endurance-mode')({ data: o.data, cfg: o.cfg, content: () => S.content, profile: () => store.profile(), settings: () => store.settings(), port: o.port, weatherName: o.weatherName });

  const preview = (car, skin) => '/img/car/' + encodeURIComponent(car) + '/' + encodeURIComponent(skin) + '/preview.jpg';
  function categoryOfSave(sv) {
    const lv = sv && sv.season && sv.season.level;
    if (!lv || lv === 'F1' || (SER.get(lv) || {}).f1) return 'f1';
    return 'monoplaces';
  }
  function legacySaves() {
    return store.listSaves().map(x => { let cat = 'f1'; try { cat = categoryOfSave(store.load(x.id)); } catch (e) { /* */ }
      return Object.assign({}, x, { category: cat, legacy: true, href: '/#/partie/' + encodeURIComponent(x.id) }); });
  }

  // Statistiques de pilote : toutes les parties (saison en cours + saisons archivees)
  function stats() {
    const by = {};
    const row = cat => by[cat] = by[cat] || { races: 0, wins: 0, podiums: 0, poles: 0, dnf: 0, points: 0, best: null };
    const addRace = (cat, pos, dnf, pole) => { const r = row(cat); r.races++; if (dnf) r.dnf++; else { if (pos === 1) r.wins++; if (pos <= 3) r.podiums++; if (r.best == null || pos < r.best) r.best = pos; } if (pole) r.poles++; };
    const scanCal = (cat, cal) => { for (const rd of cal || []) { const g = rd.results && rd.results.gp; if (!g || !Array.isArray(g.order)) continue; const i = g.order.findIndex(x => x.id === 'player'); if (i < 0) continue;
      addRace(cat, i + 1, !!g.order[i].dnf, Array.isArray(g.quali) && g.quali[0] === 'player'); } };
    for (const x of store.listSaves()) {
      let sv; try { sv = store.load(x.id); } catch (e) { continue; }
      if (!sv || !sv.season) continue;
      const cat = categoryOfSave(sv);
      scanCal(cat, sv.season.calendar);
      const ad = path.join(o.data, 'archives', U.slug(sv.id));
      for (const f of U.listFiles(ad).filter(f => /^\d+\.json$/.test(f))) { const a = U.readJson(path.join(ad, f), null); if (a) scanCal(a.level && a.level !== 'F1' && !(SER.get(a.level) || {}).f1 ? 'monoplaces' : 'f1', a.calendar); }
    }
    for (const x of EM.list()) {
      const s = EM.load(x.id);
      for (const rd of (s && s.calendar) || []) { const res = rd.results && rd.results.race; if (!res) continue; const me = res.find(r => r.isPlayer); if (!me) continue;
        addRace('endurance', me.posClass, me.dnf, !!(rd.results.pole && Object.values(rd.results.pole).includes('player'))); }
    }
    return by;
  }

  function enduranceContent() {
    const det = S.content ? ENDU.detect(S.content) : {};
    const year = new Date().getFullYear();
    const TR = require('../tracks'), CI = require('../data/circuits');
    return {
      classes: ENDU.CLASSES.map(c => ({ id: c.id, label: c.label, color: c.color, desc: c.desc,
        cars: (det[c.id] || []).map(x => ({ car: x.car, name: x.name, brand: x.brand, year: x.year, liveries: x.skins.map(s => ({ skin: s.skin, team: s.team, number: s.number, driver: s.driver, preview: preview(x.car, s.skin) })) })) })),
      calendar: ENDU.CALENDAR.map(ev => { const t = S.content ? TR.resolve(S.content, ev.event, year, {}) : null; const c = CI.circuit(ev.event) || {};
        return Object.assign({}, ev, { flag: c.flag, circuit: c.name, installed: !!t, track: t && t.track, layout: t && t.layout, trackName: t && t.name, pitboxes: t && t.pitboxes }); }),
      tracks: S.content ? TR.allLayouts(S.content).map(t => ({ track: t.track, layout: t.layout || '', name: t.name, pitboxes: t.pitboxes, km: t.length ? Math.round(t.length / 100) / 10 : null })).sort((a, b) => a.name.localeCompare(b.name)) : [],
      points: ENDU.POINTS,
    };
  }

  // Bibliotheque : tout le contenu installe, range par categorie
  function library() {
    const cars = Object.values((S.content && S.content.cars) || {});
    const f1Cars = new Set(); for (const p of S.packs || []) for (const c of p.cars || []) f1Cars.add(c);
    const monoCars = new Set(); for (const j of S.juniors || []) for (const v of (j.variants || [{ car: j.car }])) monoCars.add(v.car);
    const out = { f1: [], monoplaces: [], endurance: [], autres: [] };
    for (const c of cars) {
      const skins = Object.values(c.skins || {}).filter(s => !s.generated);
      const first = skins[0];
      const item = { car: c.id, name: c.name, brand: c.brand, year: c.year, cls: c.cls, liveries: skins.length, preview: first ? preview(c.id, first.id) : null };
      const ec = ENDU.classOf(c);
      if (f1Cars.has(c.id)) out.f1.push(item);
      else if (monoCars.has(c.id)) out.monoplaces.push(item);
      else if (ec) out.endurance.push(Object.assign(item, { enduClass: ec }));
      else out.autres.push(item);
    }
    for (const k of Object.keys(out)) out[k].sort((a, b) => (b.year || 0) - (a.year || 0) || String(a.name).localeCompare(String(b.name)));
    const tracks = Object.values((S.content && S.content.tracks) || {}).map(t => ({ id: t.id, layouts: Object.values(t.layouts).map(L => ({ layout: L.layout || '', name: L.name, km: L.length ? Math.round(L.length / 100) / 10 : null, pitboxes: L.pitboxes, ai: !!L.ai, country: L.country })) }));
    return { cars: out, tracks, counts: { cars: cars.length, tracks: tracks.length } };
  }

  async function handle(req, res, url) {
    const p = url.pathname.slice('/api/v2'.length);
    let m;
    try {
      if (p === '/home') {
        const prof = store.profile();
        return send(res, 200, { version: o.version, scanning: !!S.scanning, profile: { name: prof.name, number: prof.number, nat: prof.nat, short: prof.short },
          categories: CATS.list(S), saves: legacySaves().concat(EM.list()).sort((a, b) => (b.updated || 0) - (a.updated || 0)).slice(0, 30) });
      }
      if (p === '/categories') return send(res, 200, CATS.list(S));
      if (p === '/stats') return send(res, 200, stats());
      if (p === '/library') return send(res, 200, library());
      if (p === '/endurance/content') return send(res, 200, enduranceContent());
      if (p === '/endurance/saves') return send(res, 200, EM.list());
      if (p === '/endurance/new' && req.method === 'POST') { const s = EM.create(await readBody(req)); return send(res, 200, EM.view(s)); }
      if ((m = p.match(/^\/endurance\/save\/([^/]+)(\/[a-z]+)?$/))) {
        const s = EM.load(decodeURIComponent(m[1]));
        if (!s) return fail(res, 'Partie introuvable', 404);
        const sub = m[2] || '';
        if (!sub) return send(res, 200, EM.view(s));
        if (sub === '/event') return send(res, 200, EM.status(s));
        if (req.method !== 'POST') return fail(res, 'Action inconnue', 404);
        const b = await readBody(req);
        if (sub === '/launch') { const ev = EM.launch(s); return send(res, 200, { event: ev, save: EM.view(s) }); }
        if (sub === '/apply') return send(res, 200, EM.view(EM.apply(s, b.mode)));
        if (sub === '/simulate') return send(res, 200, EM.view(EM.simulate(s)));
        if (sub === '/cancel') return send(res, 200, EM.view(EM.cancel(s)));
        if (sub === '/delete') { EM.remove(s.id); return send(res, 200, { ok: true }); }
        return fail(res, 'Action inconnue', 404);
      }
      return fail(res, 'Route inconnue', 404);
    } catch (e) {
      console.error(e);
      return fail(res, e, 400);
    }
  }

  return { handle, stats, library, enduranceContent, EM };
};
