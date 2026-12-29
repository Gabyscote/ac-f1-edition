'use strict';
// Moteur et jeu : etat, configuration, reglages, mises a jour, diagnostic, liens.
// Une route repond puis sort ; « false » = pas pour ce fichier, on essaie le suivant.
const TR = require('../../tracks');
const path = require('path');
const cp = require('child_process');
const Game = require('../../game');
const Apps = require('../../apps');
const Volant = require('../../volant');
const Touches = require('../../touches');
const Cameras = require('../../cameras');
const Graphismes = require('../../graphismes');
const Ia = require('../../ia');
const Affichage = require('../../affichage');
const UPD = require('../../update');
const { send, readBody, fail } = require('../../core/http');
const { VERSION, BUILD, CFG, store, S, APP, DATA, ROOT } = require('../etat');
const { rescan } = require('../contenu');
const { wantedVoice, VF } = require('../ingenieur');
const { packSummary, seriesState, diagCached } = require('../vues');
const { savesWithCards } = require('../parties');
const { heartbeat, ensureSteam } = require('../fenetre');

module.exports = async function (req, res, url) {
  const p = url.pathname;
  if (p === '/api/ping') { heartbeat(); return send(res, 200, { app: 'f1e', version: VERSION, build: BUILD }); }
  if (p === '/api/state') {
    heartbeat();
    return send(res, 200, {
      version: VERSION, config: CFG, profile: store.profile(), settings: store.settings(), saves: savesWithCards(), scanning: S.scanning, error: S.error,
      stats: S.content ? { cars: Object.keys(S.content.cars).length, tracks: TR.siteCount(S.content), scanMs: S.scanMs } : null,
      packs: S.packs.filter(p => !p.custom).map(packSummary), juniors: seriesState(),
      playerSkins: S.playerSkins, safetyCars: S.safetyCars || [], cm: Game.findContentManager(CFG), diagnostic: diagCached(), platform: process.platform, boutons: Touches.formes(),
    });
  }
  if (p === '/api/rescan' && req.method === 'POST') { rescan(true); return send(res, 200, { ok: true, packs: S.packs.length }); }
  if (p === '/api/wheel') return require('../../winhelp').wheelStatus(CFG.docsAc, r => send(res, 200, r));
  if (p === '/api/volant' && req.method === 'POST') { const b = await readBody(req); return send(res, 200, Volant.enregistrer(String(b.cat || ''), b.ffb, b.materiel || null)); }
  if (p === '/api/volant/materiel' && req.method === 'POST') { const b = await readBody(req); return send(res, 200, Volant.choisir(b.id || null)); }
  if (p === '/api/volant') return send(res, 200, Object.assign(Volant.vue(), { cameras: Cameras.vue() }));
  if (p === '/api/touches' && req.method === 'POST') return send(res, 200, await Touches.enregistrer(await readBody(req)));
  if (p === '/api/touches/forme' && req.method === 'POST') { const b = await readBody(req); return send(res, 200, Touches.dessiner(b.appareil, b.bouton, b.forme)); }
  if (p === '/api/touches/voitures') return send(res, 200, await Touches.voitures());
  if (p === '/api/touches') { const q = url.searchParams; return send(res, 200, await Touches.vue({ cat: q.get('cat'), car: q.get('car') })); }
  if (p === '/api/cameras' && req.method === 'POST') { const b = await readBody(req); return send(res, 200, Cameras.enregistrer(b.cats, b.camera)); }
  if (p === '/api/cameras/retirer' && req.method === 'POST') return send(res, 200, Cameras.retirer());
  if (p === '/api/graphismes' && req.method === 'POST') return send(res, 200, Graphismes.enregistrer(await readBody(req)));
  if (p === '/api/affichage' && req.method === 'POST') return send(res, 200, Affichage.enregistrer(await readBody(req)));
  if (p === '/api/affichage') return send(res, 200, Affichage.vue());
  if (p === '/api/ia' && req.method === 'POST') return send(res, 200, Ia.enregistrer(await readBody(req)));
  if (p === '/api/ia') return send(res, 200, Ia.vue());
  if (p === '/api/graphismes') return send(res, 200, Graphismes.vue());
  if (p === '/api/assists') return send(res, 200, { current: Apps.readAssists(CFG.docsAc), saved: store.settings().assists || null });
  if (p === '/api/settings' && req.method === 'POST') {
    const b = await readBody(req);
    const before = wantedVoice();
    const saved = store.saveSettings(Object.assign(store.settings(), b));
    if (b.engineerVoiceName && wantedVoice() !== before) { try { VF.retry(); } catch (e) { /* */ } }
    return send(res, 200, saved);
  }
  if (p === '/api/config' && req.method === 'POST') {
    const b = await readBody(req);
    Object.assign(CFG, b);
    store.set('config.json', CFG);
    rescan(true);
    return send(res, 200, CFG);
  }
  if (p === '/api/open-cm' && req.method === 'POST') {
    const cm = Game.findContentManager(CFG);
    ensureSteam(); // une course lancee depuis Content Manager a aussi besoin de Steam
    if (cm && process.platform === 'win32') cp.spawn(cm, [], { detached: true, stdio: 'ignore' }).unref();
    return send(res, 200, { ok: !!cm });
  }
  if (p === '/api/update') return send(res, 200, Object.assign({}, await UPD.check(APP, url.searchParams.get('force') === '1'), { log: UPD.lastLog(DATA) }));
  if (p === '/api/update/apply' && req.method === 'POST') {
    const r = await UPD.apply({ appDir: APP, dataDir: DATA, acRoot: CFG.acRoot, relaunch: path.join(ROOT, 'Lancer AC F1 Edition.bat') });
    send(res, 200, r); setTimeout(() => process.exit(0), 800); return;
  }
  if (p === '/api/open-url' && req.method === 'POST') {
    const b = await readBody(req);
    if (!/^https:\/\/[\w.-]+\//.test(String(b.url || ''))) return fail(res, 'Adresse refusée');
    if (process.platform === 'win32') cp.spawn('explorer.exe', [b.url], { detached: true, stdio: 'ignore' }).unref();
    return send(res, 200, { ok: true });
  }
  if (p === '/api/quit' && req.method === 'POST') { send(res, 200, { ok: true }); setTimeout(() => process.exit(0), 300); return; }
  return false;
};
