'use strict';
// Showroom : modeles 3D, photos et videos 360.
// Une route repond puis sort ; « false » = pas pour ce fichier, on essaie le suivant.
const path = require('path');
const Game = require('../../game');
const { send, fail, readBody } = require('../../core/http');
const { S, DATA, CFG } = require('../etat');
const { teamPreview } = require('../vues');
const { launchRender, photographier, decorDe, RENDER_BATCH, RQ_MEMO, renderBatchView } = require('../photos');

module.exports = async function (req, res, url) {
  const p = url.pathname;
  if (p === '/api/showcase') {
    // vitrine de l'accueil : livrees au hasard dans toutes les saisons detectees (avec apercu)
    const all = [];
    for (const pk of S.packs) for (const t of pk.teams) if (t.official) for (const d of t.drivers) {
      const car = S.content.cars[d.car];
      if (car && car.skins[d.skin]) all.push({ carId: d.car, skin: d.skin, img: teamPreview(d.car, d.skin), year: pk.year, team: t.name, driver: d.name, number: d.number, car: car.name, color: t.color });
    }
    for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [all[i], all[j]] = [all[j], all[i]]; }
    // les livrees deja photographiees dans le jeu passent en premier (meme rendu que le showroom)
    const AR = require('../../acrender');
    return AR.indexFast(DATA).then(list => {
      const shot = new Set(list.map(x => x.car + '|' + x.skin));
      all.sort((a, b) => (shot.has(b.carId + '|' + b.skin) ? 1 : 0) - (shot.has(a.carId + '|' + a.skin) ? 1 : 0));
      const seen = new Set(), out = [];
      for (const x of all) { const k = x.year + x.team; if (seen.has(k)) continue; seen.add(k); out.push(x); if (out.length >= 12) break; }
      send(res, 200, out);
    }, e => fail(res, e.message));
  }
  if (p === '/api/showroom/helmet' || p === '/api/showroom/htex') {
    const SR = require('../../showroom');
    SR.setCacheDir(path.join(DATA, 'showroom'));
    const fam = url.searchParams.get('family') || '';
    try {
      if (p === '/api/showroom/helmet') {
        const b = SR.helmetBin(CFG.acRoot, fam);
        res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': b.length, 'Cache-Control': 'no-cache' });
        return res.end(b);
      }
      const t = SR.helmetTexture(CFG.acRoot, fam, url.searchParams.get('name') || '', url.searchParams.get('src') || '', +url.searchParams.get('max') || 1024);
      res.writeHead(200, { 'Content-Type': t.type, 'Content-Length': t.body.length, 'Cache-Control': 'max-age=600' });
      return res.end(t.body);
    } catch (e) { return fail(res, e.message, 404); }
  }
  if (p === '/api/showroom/model' || p === '/api/showroom/tex') {
    // showroom 3D : modele et textures d'une voiture d'AC (livree choisie)
    const SR = require('../../showroom');
    SR.setCacheDir(path.join(DATA, 'showroom'));
    const car = url.searchParams.get('car');
    if (!car || !S.content || !S.content.cars[car]) return fail(res, 'Voiture inconnue', 404);
    try {
      if (p === '/api/showroom/model') {
        const b = SR.modelBin(CFG.acRoot, car);
        res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': b.length, 'Cache-Control': 'no-cache' });
        return res.end(b);
      }
      const t = SR.texture(CFG.acRoot, car, url.searchParams.get('skin') || '', url.searchParams.get('name') || '', +url.searchParams.get('max') || 1024);
      res.writeHead(200, { 'Content-Type': t.type, 'Content-Length': t.body.length, 'Cache-Control': 'max-age=3600' });
      return res.end(t.body);
    } catch (e) { return fail(res, e.message, 500); }
  }
  if (p === '/api/acrender' && req.method === 'POST') {
    const b = await readBody(req);
    if (!b.car || !b.skin) return fail(res, 'Voiture manquante');
    if (Game.isAcRunning()) return fail(res, 'Ferme Assetto Corsa avant de lancer le rendu');
    await require('../couleurs').measure([{ car: b.car, skin: b.skin }]).catch(e => console.error('Couleurs des livrées', e.message));
    try {
      if (b.fast || b.calib) return send(res, 200, launchRender(b.car, [{ skin: b.skin, color: b.color }], !!b.fast, !!b.calib));
      return send(res, 200, photographier([{ car: b.car, cfg: '-', items: [{ skin: b.skin, color: b.color }] }]));
    }
    catch (e) { return fail(res, e.message); }
  }
  if (p === '/api/acrender/index') { // liste des photos : memorisee 15 s (le parcours de milliers de dossiers prenait du temps a chaque page)
    return require('../../acrender').indexFast(DATA).then(v => send(res, 200, v), e => fail(res, e.message));
  }
  if (p === '/api/acrender/needvideo') return require('../../acrender').needVideo(DATA).then(v => send(res, 200, v), e => fail(res, e.message));
  if (p === '/api/acrender/video' && req.method === 'POST') {
    const parts = []; let size = 0;
    req.on('data', c => { size += c.length; if (size > 80e6) req.destroy(); else parts.push(c); });
    req.on('end', () => {
      try { send(res, 200, require('../../acrender').saveVideo(DATA, url.searchParams.get('car') || '', url.searchParams.get('skin') || '', Buffer.concat(parts))); }
      catch (e) { fail(res, e.message); }
    });
    return;
  }
  // banc d'essai du rendu 360 (comparaison des methodes de photo)
  if (p === '/api/acbench') {
    if (req.method === 'POST') {
      const b = await readBody(req);
      if (!b.car || !b.skin) return fail(res, 'Voiture manquante');
      if (Game.isAcRunning()) return fail(res, 'Ferme Assetto Corsa avant de lancer le banc d\'essai');
      if (RENDER_BATCH.active) return fail(res, 'Un rendu de toutes les livrées est en cours');
      try { launchRender(b.car, [{ skin: b.skin, color: b.color }], false, false, true); } catch (e) { return fail(res, e.message); }
    }
    return send(res, 200, require('../../acrender').bench(DATA));
  }
  if (p === '/api/acrender/batch') {
    if (req.method === 'POST') {
      const b = await readBody(req);
      if (b.action === 'start') { if (Game.isAcRunning()) return fail(res, 'Ferme Assetto Corsa avant de lancer les rendus'); RQ_MEMO.clear(); RENDER_BATCH.active = true; RENDER_BATCH.scope = b.packId || null; RENDER_BATCH.error = null; RENDER_BATCH.lastError = null; require('../../photos/seance').oublierEchecs(); }
      if (b.action === 'stop') RENDER_BATCH.active = false;
    }
    // l'index des photos d'abord (en memoire, sinon lu sans bloquer) : le compte se fait ensuite sans toucher au disque
    return require('../../acrender').indexFast(DATA).then(() => send(res, 200, renderBatchView(url.searchParams.get('packId')))).catch(e => fail(res, e.message));
  }
  if (p === '/api/acrender/status') {
    const car = url.searchParams.get('car') || '', skin = url.searchParams.get('skin') || '';
    return send(res, 200, Object.assign(require('../../acrender').status(DATA, car, skin), { decor: decorDe(car, skin) }));
  }
  return false;
};
