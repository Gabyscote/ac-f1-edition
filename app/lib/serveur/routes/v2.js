'use strict';
// Fonds d'ecran et routes /api/v2 (catégories, endurance, course perso, showroom).
// Une route repond puis sort ; « false » = pas pour ce fichier, on essaie le suivant.
const cp = require('child_process');
const { send, readBody, fail } = require('../../core/http');
const { FONDS, V2 } = require('../services');
const { heartbeat } = require('../fenetre');

module.exports = async function (req, res, url) {
  const p = url.pathname;
  if (p === '/api/v2/fonds') return send(res, 200, FONDS.list(url.searchParams.get('cat') || ''));
  if (p === '/api/v2/fonds/all') return send(res, 200, FONDS.CATS.map(c => FONDS.list(c)));
  if (p === '/api/v2/fonds/open' && req.method === 'POST') { // ouvre le dossier ou deposer ses videos pour une categorie
    const b = await readBody(req); const r = FONDS.list(String(b.cat || ''));
    if (!r.folder) return fail(res, 'Catégorie inconnue');
    FONDS.ensureDirs();
    if (process.platform === 'win32') cp.spawn('explorer.exe', [r.folder], { detached: true, stdio: 'ignore' }).unref();
    return send(res, 200, { ok: true, folder: r.folder });
  }
  if (p.startsWith('/api/v2/')) { heartbeat(); return V2().handle(req, res, url); }
  return false;
};
