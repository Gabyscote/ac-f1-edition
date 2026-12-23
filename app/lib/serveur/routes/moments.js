'use strict';
// « Moments forts » : depassements et accrochages de chaque course, a revoir dans le replay.
// Une route repond puis sort ; « false » = pas pour ce fichier, on essaie le suivant.
const { send, fail, readBody } = require('../../core/http');
const { CFG, S, store } = require('../etat');
const { MOMENTS } = require('../services');

const named = s => {
  const tr = S.content && S.content.tracks[s.track], L = tr && tr.layouts[s.layout], car = S.content && S.content.cars[s.car];
  return Object.assign({}, s, { trackName: L ? L.name : s.track, carName: car ? car.name : s.car });
};

module.exports = async function (req, res, url) {
  const p = url.pathname;
  if (p === '/api/moments') { await MOMENTS.keep(); return send(res, 200, { races: MOMENTS.list().map(named) }); }
  if (p === '/api/moments/derniere') { const r = await MOMENTS.last(+url.searchParams.get('since') || 0); return send(res, 200, { race: r && named(r) }); }
  const m = p.match(/^\/api\/moments\/(\d+)(\/voir)?$/);
  if (!m) return false;
  if (m[2]) {
    if (req.method !== 'POST') return fail(res, 'Méthode refusée', 405);
    const b = await readBody(req);
    const r = MOMENTS.show(m[1], b.n, { acRoot: CFG.acRoot, docsAc: CFG.docsAc, method: store.settings().launchMethod || 'cm', cmExe: CFG.cmExe });
    if (!r.simulated) { try { require('../../winhelp').handoff(); } catch (e) { /* ignore */ } } // AC passe devant le launcher
    return send(res, 200, { ok: true });
  }
  const r = MOMENTS.get(m[1]);
  return r ? send(res, 200, named(r)) : fail(res, 'Course introuvable', 404);
};
