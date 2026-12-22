'use strict';
// « Où je perds du temps » : seances notees en jeu et comparaison virage par virage.
// Une route repond puis sort ; « false » = pas pour ce fichier, on essaie le suivant.
const { send, fail, serveFile } = require('../../core/http');
const { CFG, DATA, S } = require('../etat');
const { ENG } = require('../ingenieur');
const TOURS = require('../../tours')(() => CFG.acRoot, DATA);

const named = s => {
  const tr = S.content && S.content.tracks[s.track], L = tr && tr.layouts[s.layout], car = S.content && S.content.cars[s.car];
  return Object.assign({}, s, { trackName: L ? L.name : s.track, carName: car ? car.name : s.car });
};

module.exports = async function (req, res, url) {
  const p = url.pathname, q = url.searchParams;
  if (p === '/api/tours') return send(res, 200, { sessions: TOURS.list().map(named) });
  // la seance qui vient de finir, pour la fenetre de resultats (since : heure de lancement du jeu)
  if (p === '/api/tours/derniere') {
    const s = TOURS.list().find(x => x.at >= (+q.get('since') || 0)), a = s && TOURS.get(s.id, {});
    return send(res, 200, a ? { session: named(s), ref: a.ref, lap: a.lap, total: a.total, top: a.top.map(id => a.corners.find(c => c.id === id)) } : {});
  }
  const m = p.match(/^\/api\/tours\/(\d+_\d+)(\/voix)?$/);
  if (!m) return false;
  const a = TOURS.get(m[1], { lap: q.get('lap'), ref: q.get('ref') });
  if (!a) return fail(res, 'Séance introuvable', 404);
  if (!m[2]) return send(res, 200, Object.assign(a, { session: named(a.session) }));
  const v = await ENG.say(a.speech);
  if (!v) return fail(res, 'Voix de l\'ingénieur indisponible pour le moment', 503);
  return serveFile(res, v.wav, req, 'no-store');
};
