'use strict';
// Outils HTTP du moteur : reponses JSON, lecture du corps, envoi de fichiers, protections
const fs = require('fs');
const path = require('path');

function send(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}
function fail(res, e, code) { send(res, code || 400, { error: e && e.message ? e.message : String(e) }); }

function readBody(req) {
  return new Promise(resolve => {
    // morceaux gardes en binaire puis assembles : un caractere accentue coupe entre deux morceaux restait abime
    const parts = []; let n = 0;
    req.on('data', c => { parts.push(c); n += c.length; if (n > 5e6) req.destroy(); });
    req.on('end', () => { try { const b = Buffer.concat(parts).toString('utf8'); resolve(b ? JSON.parse(b) : {}); } catch (e) { resolve({}); } });
    req.on('error', () => resolve({}));
  });
}

const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.bmp': 'image/bmp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.json': 'application/json; charset=utf-8',
  '.mp3': 'audio/mpeg', '.mp4': 'video/mp4', '.webm': 'video/webm', '.webp': 'image/webp', '.jpeg': 'image/jpeg' };

const GZ = new Map();
function serveFile(res, file, req, cc) {
  // musique et videos de fond : envoi par morceaux (Range) pour que la lecture en boucle et les fondus marchent
  if (/\.(mp3|mp4|webm)$/i.test(file)) {
    const type = MIME[path.extname(file).toLowerCase()];
    let st; try { st = fs.statSync(file); } catch (e) { res.writeHead(404); return res.end(); }
    const m = req && req.headers.range && /bytes=(\d*)-(\d*)/.exec(req.headers.range);
    if (m) {
      const a = m[1] ? +m[1] : 0, b = m[2] ? Math.min(+m[2], st.size - 1) : st.size - 1;
      res.writeHead(206, { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Range': 'bytes ' + a + '-' + b + '/' + st.size, 'Content-Length': b - a + 1, 'Cache-Control': 'max-age=3600' });
      return fs.createReadStream(file, { start: a, end: b }).pipe(res);
    }
    res.writeHead(200, { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Length': st.size, 'Cache-Control': 'max-age=3600' });
    return fs.createReadStream(file).pipe(res);
  }
  // interface (js/css/html) : compressee une fois, revalidee par ETag (304 quand rien n'a change)
  if (/\.(js|css|html)$/i.test(file) && !cc) {
    let st; try { st = fs.statSync(file); } catch (e) { res.writeHead(404); return res.end('Introuvable'); }
    const etag = '"' + st.mtimeMs.toString(36) + '-' + st.size.toString(36) + '"';
    const base = { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache', ETag: etag, Vary: 'Accept-Encoding' };
    if (req && req.headers['if-none-match'] === etag) { res.writeHead(304, base); return res.end(); }
    const ent = GZ.get(file);
    const send = z => {
      const gz = /\bgzip\b/.test((req && req.headers['accept-encoding']) || '');
      res.writeHead(200, gz ? Object.assign({ 'Content-Encoding': 'gzip' }, base) : base);
      res.end(gz ? z.gz : z.raw);
    };
    if (ent && ent.etag === etag) return send(ent);
    return fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404); return res.end('Introuvable'); }
      const z = { etag, raw: data, gz: require('zlib').gzipSync(data, { level: 6 }) };
      GZ.set(file, z); send(z);
    });
  }
  // image qui peut changer (apercu d'une livree) : gardee par l'interface, mais revalidee a chaque affichage
  if (cc === 'no-cache') {
    return fs.stat(file, (e, st) => {
      if (e) { res.writeHead(404); return res.end('Introuvable'); }
      const head = { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': cc, ETag: '"' + st.mtimeMs.toString(36) + '-' + st.size.toString(36) + '"' };
      if (req && req.headers['if-none-match'] === head.ETag) { res.writeHead(304, head); return res.end(); }
      fs.readFile(file, (err, data) => { if (err) { res.writeHead(404); return res.end('Introuvable'); } res.writeHead(200, head); res.end(data); });
    });
  }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end('Introuvable'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': cc || (/\.(js|css|html)$/i.test(file) ? 'no-cache' : 'max-age=300') });
    res.end(data);
  });
}


// ------------------------------------------------------------ protections
// Le moteur n'ecoute que sur 127.0.0.1, mais une page web ouverte dans un navigateur peut quand meme lui envoyer
// des requetes (POST « simples » sans pre-verification). On refuse :
//  - un nom d'hote inattendu (attaque par « DNS rebinding ») ;
//  - une origine qui n'est pas le launcher lui-meme ;
//  - une requete marquee « cross-site » par le navigateur.
// L'appli Lua du jeu et le moteur lui-meme n'envoient pas d'origine : ils restent acceptes.
function hostOk(host) {
  const h = String(host || '').toLowerCase().replace(/:\d+$/, '');
  return !h || h === '127.0.0.1' || h === 'localhost' || h === '[::1]';
}
function originOk(origin, port) {
  if (origin == null || origin === '') return true;
  const o = String(origin).toLowerCase();
  return o === 'http://127.0.0.1:' + port || o === 'http://localhost:' + port;
}
function trusted(req, port) {
  if (!hostOk(req.headers.host)) return false;
  if (!originOk(req.headers.origin, port)) return false;
  if (req.headers['sec-fetch-site'] === 'cross-site') return false;
  return true;
}

// Chemin sous un dossier : null si un morceau (meme encode, ex. ..%2F) sort du dossier prevu
function safeJoin(base, ...parts) {
  for (const p of parts) if (p == null || /[\0]/.test(String(p))) return null;
  const root = path.resolve(base);
  const full = path.resolve(root, ...parts.map(String));
  return full === root || full.startsWith(root + path.sep) ? full : null;
}
// Un nom simple (dossier de voiture, de livree, de circuit) : pas de separateur ni de ..
function plainName(s) { const v = String(s == null ? '' : s); return v && v !== '.' && v !== '..' && !/[\\/\0]/.test(v) ? v : null; }

module.exports = { send, fail, readBody, serveFile, MIME, trusted, hostOk, originOk, safeJoin, plainName };
