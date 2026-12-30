'use strict';
// Contre-la-montre.
// Une route repond puis sort ; « false » = pas pour ce fichier, on essaie le suivant.
const Steam = require('../../steam');
const Volant = require('../../volant');
const Graphismes = require('../../graphismes');
const Carrosserie = require('../../carrosserie');
const Affichage = require('../../affichage');
const { send, readBody } = require('../../core/http');
const { ttView, ttData, ttStatus, ttSave, ttLaunch, ttApply } = require('../chrono');

module.exports = async function (req, res, url) {
  const p = url.pathname;
  if (p === '/api/tt') return send(res, 200, ttView(ttData()));
  if (p === '/api/tt/event') return send(res, 200, ttStatus());
  if (p.startsWith('/api/tt/') && req.method === 'POST') {
    const b = await readBody(req);
    if (p === '/api/tt/car') { const d = ttData(); d.car = b.car ? { car: b.car, skin: b.skin || null } : { packId: b.packId, team: b.team, seat: +b.seat || 0 }; ttSave(d); return send(res, 200, ttView(d)); }
    if (p === '/api/tt/launch') return send(res, 200, { event: ttLaunch(b) });
    if (p === '/api/tt/event/apply') return send(res, 200, ttApply(b.mode !== 'discard'));
    if (p === '/api/tt/event/cancel') { Steam.cancel(); Volant.annuler(); Graphismes.annuler(); Carrosserie.annuler(); Affichage.annuler(); const d = ttData(); d.pending = null; ttSave(d); return send(res, 200, ttView(d)); }
    if (p === '/api/tt/clear') { const d = ttData(); delete d.records[b.key]; ttSave(d); return send(res, 200, ttView(d)); }
  }
  return false;
};
