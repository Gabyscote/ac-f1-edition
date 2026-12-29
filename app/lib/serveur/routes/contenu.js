'use strict';
// Contenu : saisons, voitures, circuits, livrees, plateaux.
// Une route repond puis sort ; « false » = pas pour ce fichier, on essaie le suivant.
const Modes = require('../../modes');
const TR = require('../../tracks');
const CI = require('../../donnees/circuits');
const RU = require('../../donnees/rules');
const SER = require('../../donnees/series');
const Liv = require('../../liveries');
const CAT = require('../../catalogue');
const { fail, send, readBody } = require('../../core/http');
const { ctx, S, CFG } = require('../etat');
const { customPack } = require('../contenu');
const { seriesOf, seriesPack, packDetail, teamPreview, carLiveries } = require('../vues');

module.exports = async function (req, res, url) {
  const p = url.pathname;
  const m = re => p.match(re);
  let mm;
  if ((mm = m(/^\/api\/pack\/([^/]+)$/)) && seriesOf(decodeURIComponent(mm[1]))) {
    const jp = seriesPack(decodeURIComponent(mm[1]));
    if (!jp) return fail(res, 'Catégorie absente', 404);
    const d = packDetail(Object.assign(jp, { officialTeams: jp.teams.length, expectedTeams: jp.teams.length, drivers: jp.teams.reduce((n, t) => n + t.drivers.length, 0), complete: true }));
    const cal = Modes.buildCalendar(ctx(), jp.year, jp.level, jp, { keepMissing: true, ovals: true });
    d.calendar = cal.rounds.map(r => ({ event: r.event, gp: r.gp, name: r.name, flag: r.flag, date: r.date, sprint: false, track: r.track, layout: r.layout, trackName: r.trackName, status: r.status, oval: r.oval }));
    d.rules = (SER.get(jp.level) || {}).f1 ? Object.assign(RU.gridInfo(jp.year), { series: 'F1 ' + jp.year }) : SER.rulesInfo(jp.level);
    d.level = jp.level; d.series = true; d.carName = jp.carName; d.until = jp.until; d.car = jp.car;
    d.liveries = (jp.liveries || []).map(l => Object.assign({ preview: teamPreview(jp.car, l.skin) }, l));
    return send(res, 200, d);
  }
  if (p === '/api/custom-pack' && req.method === 'POST') {
    const b = await readBody(req);
    const cp = customPack(ctx(), b.picks || []);
    S.packs.push(cp);
    const d = packDetail(cp);
    const cal = Modes.buildCalendar(ctx(), cp.year, 'F1', cp, { keepMissing: true });
    d.calendar = cal.rounds.map(r => ({ event: r.event, gp: r.gp, name: r.name, flag: r.flag, date: r.date, sprint: r.sprint, track: r.track, layout: r.layout, trackName: r.trackName, status: r.status }));
    d.rules = RU.gridInfo(cp.year);
    return send(res, 200, d);
  }
  if ((mm = m(/^\/api\/pack\/([^/]+)$/))) {
    const pk = S.packs.find(x => x.id === decodeURIComponent(mm[1]));
    if (!pk) return fail(res, 'Saison introuvable', 404);
    const d = packDetail(pk);
    const cal = Modes.buildCalendar(ctx(), pk.year, 'F1', pk, { keepMissing: true });
    d.calendar = cal.rounds.map(r => ({ event: r.event, gp: r.gp, name: r.name, flag: r.flag, date: r.date, sprint: r.sprint, track: r.track, layout: r.layout, trackName: r.trackName, status: r.status }));
    d.rules = RU.gridInfo(pk.year);
    return send(res, 200, d);
  }
  if ((mm = m(/^\/api\/junior\/([^/]+)$/))) {
    const jp = Modes.juniorPack(ctx(), decodeURIComponent(mm[1]), 2025);
    return jp ? send(res, 200, packDetail(Object.assign(jp, { title: jp.label, officialTeams: jp.teams.length, expectedTeams: jp.teams.length, drivers: 0 }))) : fail(res, 'Catégorie absente', 404);
  }
  if (p === '/api/tracks') return send(res, 200, { tracks: TR.allLayouts(S.content), circuits: CI.allCircuitIds().map(id => { const c = CI.circuit(id); const t = TR.resolve(S.content, id, 2026, {}); return { id, name: c.name, gp: c.gp, flag: c.flag, installed: !!t, track: t && t.track, layout: t && t.layout }; }) });
  if (p === '/api/liveries') {
    // toutes les voitures de l'ecurie (voiture principale + voitures a part comme la Red Bull 2021 blanche)
    const main = url.searchParams.get('car') || '';
    const alts = (url.searchParams.get('alt') || '').split(',').filter(Boolean);
    const out = [];
    for (const c of [main].concat(alts)) for (const l of carLiveries(c)) out.push(Object.assign({ car: c }, l));
    return send(res, 200, out);
  }
  if (p === '/api/missing-tracks') {
    // circuits des calendriers reels sans circuit installe correspondant, pour chaque saison detectee
    const c = ctx();
    const byCircuit = {};
    const years = [...new Set(S.packs.map(pk => pk.year))].sort();
    for (const y of years) {
      const pk = S.packs.find(x => x.year === y);
      let cal;
      try { cal = Modes.buildCalendar(c, y, 'F1', pk, { keepMissing: true }); } catch (e) { continue; }
      for (const r of cal.rounds) if (r.status === 'missing') {
        const k = r.circuit || r.event;
        const ci = CI.circuit(k) || {};
        const o = byCircuit[k] || (byCircuit[k] = { circuit: k, name: ci.name || r.name, gp: r.gp, flag: r.flag, country: ci.country || r.country, years: [] });
        o.years.push(y);
      }
    }
    return send(res, 200, Object.values(byCircuit).sort((a, b) => b.years.length - a.years.length));
  }
  if (p === '/api/liveries/clean' && req.method === 'POST') {
    const n = Liv.cleanGenerated(CFG.acRoot, S.content, []);
    return send(res, 200, { removed: n });
  }
  if (p === '/api/missing') return send(res, 200, CAT.missing(S.content, CFG.acRoot));
  return false;
};
