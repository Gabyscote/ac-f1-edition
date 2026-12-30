'use strict';
// Images servies a l'interface : apercus des livrees, photos rendues, casques, logos d'ecuries, circuits, drapeaux
const fs = require('fs');
const path = require('path');
const { serveFile, plainName } = require('./http');

module.exports = function images(o) {
  const DATA = o.data, store = o.store, S = o.S;
  const CFG = new Proxy({}, { get: (t, k) => o.cfg()[k] }); // configuration toujours a jour (dossier d'AC modifiable)

  // images des skins / circuits
  // Emblemes des ecuries : bibliotheque « Brand Badges » de Content Manager (McLaren, Ferrari, Williams…)
  let BADGES = null;
  const BADGE_ALIAS = { 'mercedes': 'Mercedes-Benz', 'red bull': 'Red Bull', 'redbull': 'Red Bull', 'toro rosso': 'Toro Rosso', 'kick': 'Sauber', 'stake': 'Sauber',
    'force india': 'Force India', 'racing point': 'Racing Point', 'hrt': 'HRT F1 Team', 'hispania': 'HRT F1 Team', 'manor': 'Marussia', 'virgin': 'Marussia', 'bar': 'British American Racing', 'lotus': 'Lotus',
    'racing bulls': 'Toro Rosso', 'rb': 'Toro Rosso', 'alphatauri': 'Toro Rosso', 'alpha tauri': 'Toro Rosso' };
  function badgeList() {
    if (BADGES) return BADGES;
    BADGES = {};
    const base = process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'AcTools Content Manager') : null;
    for (const d of base ? [path.join(base, 'Data', 'Brand Badges'), path.join(base, 'Data (User)', 'Brand Badges')] : []) {
      try { for (const f of fs.readdirSync(d)) if (/\.png$/i.test(f)) BADGES[f.replace(/\.png$/i, '').toLowerCase()] = path.join(d, f); } catch (e) { /* absent */ }
    }
    return BADGES;
  }
  function teamLogoFile(name) {
    const B = badgeList();
    const n = ' ' + String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ') + ' ';
    let best = null, bi = 1e9, bl = 0;
    const consider = (key, file) => { const i = n.indexOf(' ' + key.replace(/[^a-z0-9]+/g, ' ').trim() + ' '); if (i >= 0 && file && (i < bi || (i === bi && key.length > bl))) { best = file; bi = i; bl = key.length; } };
    for (const [a, b] of Object.entries(BADGE_ALIAS)) consider(a, B[b.toLowerCase()]);
    for (const [k, f] of Object.entries(B)) if (k.length >= 3) consider(k, f);
    return best;
  }

  // morceau d'adresse decode : refuse s'il essaie de sortir du dossier (..%2F, \\, octet nul)
  function dec(x) {
    let v; try { v = decodeURIComponent(x); } catch (e) { v = null; }
    if (v === '') return v;
    if (v == null || plainName(v) == null) { const err = new Error('Adresse refusée'); err.code = 403; throw err; }
    return v;
  }
  function serveImg(res, p, u, req) {
    try { return serveImg0(res, p, u, req); } catch (e) { res.writeHead(e.code === 403 ? 403 : 500); return res.end(); }
  }
  function serveImg0(res, p, u, req) {
    let mm = p.match(/^\/img\/car\/([^/]+)\/([^/]+)\/(preview\.jpg|livery\.png)$/);
    // apercu = la photo rendue dans le jeu (fond de couleur) quand elle existe
    if (mm && mm[3] === 'preview.jpg' && !(u && u.searchParams.get('pleine'))) { const th = require('../acrender').thumbPath(DATA, dec(mm[1]), dec(mm[2])); if (th) return serveFile(res, th, req, 'no-cache'); }
    if (mm) return serveFile(res, path.join(CFG.acRoot, 'content', 'cars', dec(mm[1]), 'skins', dec(mm[2]), mm[3]), req, 'no-cache');
    mm = p.match(/^\/img\/acrender\/([^/]+)\/([^/]+)\/(\d{2,3}(?:_m)?(?:_a)?\.(?:jpg|png)|rot\.f1v)$/);
    if (mm) return serveFile(res, path.join(require('../acrender').dirOf(DATA, dec(mm[1]), dec(mm[2])), mm[3]), null, u && u.searchParams.get('v') ? 'max-age=31536000, immutable' : null);
    mm = p.match(/^\/img\/acbench\/([A-Za-z]\w*_\d{3}(?:_m)?\.(?:jpg|png|bmp))$/);
    if (mm) return serveFile(res, path.join(require('../acrender').benchDir(DATA), mm[1]));
    // apercus du casque : le tien tel quel, ou aux sponsors d'une ecurie
    if (p === '/img/helmet/raw' || p === '/img/helmet/team') {
      try {
        const TH = require('../teamhelmet');
        const prof = store.profile();
        const q = u.searchParams;
        const tpl = (q.get('tpl') || '').toLowerCase();
        let file = (prof.helmets || {})[tpl];
        if (p === '/img/helmet/team') file = TH.make({ acRoot: CFG.acRoot, dataDir: DATA, prof, car: q.get('car') || '', tpl, isMine: (c, s) => S.playerSkins.some(x => x.car === c && x.skin === s) }) || file;
        if (!file) { res.writeHead(404); return res.end(); }
        const png = TH.previewPng(file);
        res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': png.length, 'Cache-Control': 'no-cache' });
        return res.end(png);
      } catch (e) { res.writeHead(500); return res.end(String(e.message)); }
    }
    mm = p.match(/^\/img\/teamlogo\/([^/?]+)/);
    if (mm) { const f = teamLogoFile(dec(mm[1])); if (f) return serveFile(res, f); res.writeHead(404); return res.end(); }
    mm = p.match(/^\/img\/badge\/([^/]+)$/);
    if (mm) return serveFile(res, path.join(CFG.acRoot, 'content', 'cars', dec(mm[1]), 'ui', 'badge.png'));
    mm = p.match(/^\/img\/track\/([^/]+)\/([^/]*)\/(preview|outline)\.png$/);
    if (mm) {
      const lay = dec(mm[2]);
      return serveFile(res, path.join(CFG.acRoot, 'content', 'tracks', dec(mm[1]), 'ui', lay === '-' ? '' : lay, mm[3] + '.png'));
    }
    mm = p.match(/^\/img\/flag\/([A-Z]{3})$/);
    if (mm) return serveFile(res, path.join(CFG.acRoot, 'content', 'gui', 'NationFlags', mm[1] + '.png'));
    res.writeHead(404); res.end();
  }


  return { serveImg, teamLogoFile };
};
