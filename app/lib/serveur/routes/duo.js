'use strict';
// Multijoueur.
// Une route repond puis sort ; « false » = pas pour ce fichier, on essaie le suivant.
const Apps = require('../../apps');
const Volant = require('../../volant');
const Graphismes = require('../../graphismes');
const Carrosserie = require('../../carrosserie');
const Ia = require('../../ia');
const Affichage = require('../../affichage');
const Salon = require('../../salon');
const { send, readBody, fail } = require('../../core/http');
const { CFG, S, store } = require('../etat');
const { createSave } = require('../parties');
const { MP, mpSnapshot, mpBlueprint, mpAfter } = require('../duo');

module.exports = async function (req, res, url) {
  const p = url.pathname;
  if (p === '/api/mp/live') return send(res, 200, MP.liveStatus());
  if (p === '/api/mp/live/start' && req.method === 'POST') { try { Apps.clearLauncherState(CFG.acRoot, { online: true }); } catch (e) { /* */ } return send(res, 200, await MP.liveStart(await readBody(req))); }
  if (p === '/api/mp/live/stop' && req.method === 'POST') return send(res, 200, MP.liveStop());
  if (p === '/api/mp/live/join' && req.method === 'POST') { const b = await readBody(req); try { Apps.clearLauncherState(CFG.acRoot, { online: true }); } catch (e) { /* */ } const j = MP.parseCode(b.code); await Volant.debutEnLigne(j.ip, j.port); Graphismes.debut({ enLigne: true }); Ia.debut({ enLigne: true }); Carrosserie.debut(false); Affichage.debut({ car }); return send(res, 200, MP.liveJoin(b.code)); }
  // les places d'un serveur (le sien ou celui d'un ami), puis l'entree avec la voiture choisie
  if (p === '/api/mp/room' && req.method === 'POST') { const j = MP.parseCode((await readBody(req)).code); return send(res, 200, Salon.places(await Salon.lire(j.ip, j.port), S.content)); }
  if (p === '/api/mp/room/join' && req.method === 'POST') {
    const b = await readBody(req);
    return send(res, 200, await Salon.entrer({ code: MP.parseCode(b.code), car: b.car, content: S.content, profile: store.profile(), acRoot: CFG.acRoot, docsAc: CFG.docsAc, cm: () => MP.liveJoin(b.code),
      avant: car => { try { Apps.clearLauncherState(CFG.acRoot, { online: true }); } catch (e) { /* */ } Volant.debut({ car }); Graphismes.debut({ enLigne: true }); Ia.debut({ enLigne: true }); Carrosserie.debut(false); Affichage.debut({ car }); } }));
  }
  if (p === '/api/mp/duo') { const v = MP.duoView(); if (v && v.saveId) { try { const sv = store.load(v.saveId); v.me = mpSnapshot(sv); v.saveName = sv && sv.name; } catch (e) { /* partie supprimee */ } } return send(res, 200, { duo: v }); }
  if (p === '/api/mp/duo/host' && req.method === 'POST') {
    const b = await readBody(req);
    const sv = store.load(b.saveId);
    MP.duoHost({ saveId: b.saveId, mode: b.mode, name: b.name, blueprint: mpBlueprint(sv) });
    mpAfter(sv);
    return send(res, 200, { duo: MP.duoView() });
  }
  if (p === '/api/mp/duo/join' && req.method === 'POST') { const b = await readBody(req); await MP.duoJoin(b.code); return send(res, 200, { duo: MP.duoView() }); }
  if (p === '/api/mp/duo/create' && req.method === 'POST') {
    const b = await readBody(req);
    const v = MP.duoView();
    if (!v || !v.blueprint) return fail(res, 'Rejoins d\'abord une carrière à deux');
    const bp = v.blueprint;
    const body = Object.assign({}, bp.body);
    if (v.mode === 'mates') { body.team = bp.hostTeam; body.seat = bp.hostSeat === 1 ? 0 : 1; }
    else { body.team = b.team || (bp.teams[0] || {}).id; body.seat = body.team === bp.hostTeam ? (bp.hostSeat === 1 ? 0 : 1) : (b.seat === 1 ? 1 : 0); }
    body.name = v.name + ' (à deux)';
    const sv = createSave(bp.type, body);
    MP.duoAttach(sv.id);
    return send(res, 200, { saveId: sv.id, duo: MP.duoView() });
  }
  if (p === '/api/mp/duo/attach' && req.method === 'POST') { const b = await readBody(req); MP.duoAttach(b.saveId); mpAfter(store.load(b.saveId)); return send(res, 200, { duo: MP.duoView() }); }
  if (p === '/api/mp/duo/sync' && req.method === 'POST') { const v = MP.duoView(); if (v && v.saveId) mpAfter(store.load(v.saveId)); await MP.duoSync(); const w = MP.duoView(); if (w && w.saveId) { try { w.me = mpSnapshot(store.load(w.saveId)); } catch (e) { /* */ } } return send(res, 200, { duo: w }); }
  if (p === '/api/mp/duo/ghost' && req.method === 'POST') { const b = await readBody(req); MP.duoSetGhost(!!b.on); return send(res, 200, { duo: MP.duoView() }); }
  if (p === '/api/mp/duo/leave' && req.method === 'POST') { MP.ghostStop(); return send(res, 200, MP.duoLeave()); }
  return false;
};
