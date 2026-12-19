'use strict';
// Telechargement d'un lien trouve dans un message (Google Drive, MediaFire, Dropbox, Pixeldrain, lien direct).
// Seulement des fichiers publics et gratuits : une page web (connexion, paiement, captcha…) est refusee
// et l'utilisateur ouvre le lien dans son navigateur.
const fs = require('fs'), path = require('path');
const { fetchText, ARCHIVE } = require('./search');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36';
const MAX = 12 * 1024 ** 3;

// lien de page -> lien du fichier
async function resolve(u, get) {
  get = get || fetchText;
  const url = new URL(u);
  const host = url.hostname.toLowerCase();
  if (/(^|\.)(drive|docs)\.google\.com$/.test(host)) {
    const id = (/\/d\/([\w-]{10,})/.exec(url.pathname) || [])[1] || url.searchParams.get('id');
    if (!id) throw new Error('Lien Google Drive non reconnu (dossier ?) : ouvre-le dans le navigateur');
    return 'https://drive.usercontent.google.com/download?id=' + encodeURIComponent(id) + '&export=download&confirm=t';
  }
  if (/(^|\.)dropbox\.com$/.test(host)) { url.searchParams.set('dl', '1'); return url.href; }
  if (/(^|\.)pixeldrain\.com$/.test(host)) {
    const id = (/\/(?:u|api\/file)\/([\w-]+)/.exec(url.pathname) || [])[1];
    if (!id) throw new Error('Lien Pixeldrain non reconnu');
    return 'https://pixeldrain.com/api/file/' + id + '?download';
  }
  if (/(^|\.)mediafire\.com$/.test(host)) {
    if (/^download\d*\./.test(host)) return u;
    const html = await get(u);
    const m = /href="(https?:\/\/download\d*\.mediafire\.com\/[^"]+)"/.exec(html) || /aria-label="Download file"[^>]*href="([^"]+)"/.exec(html);
    if (!m) throw new Error('MediaFire : lien du fichier introuvable (fichier supprimé ?)');
    return m[1].replace(/&amp;/g, '&');
  }
  if (ARCHIVE.test(url.pathname)) return u;
  if (/(^|\.)github\.com$/.test(host) && /\/releases\/download\//.test(url.pathname)) return u;
  throw new Error('Ce lien ne se télécharge pas directement : ouvre-le dans le navigateur');
}

function fileNameOf(res, url) {
  const cd = res.headers['content-disposition'] || '';
  let m = /filename\*=UTF-8''([^;]+)/i.exec(cd);
  if (m) { try { return decodeURIComponent(m[1]); } catch (e) { /* */ } }
  m = /filename="?([^";]+)"?/i.exec(cd);
  if (m) return m[1];
  return decodeURIComponent(path.basename(new URL(url).pathname)) || 'telechargement';
}
const safeName = n => String(n || 'telechargement').replace(/[<>:"/\\|?*\x00-\x1f]+/g, '_').replace(/^\.+/, '').slice(0, 150) || 'telechargement';

// telecharge vers dir ; onProgress(done, total) ; renvoie { path, size, name }
function download(u, dir, onProgress, hops, signal) {
  hops = hops || 0;
  if (hops > 8) return Promise.reject(new Error('Trop de redirections'));
  const mod = u.startsWith('https:') ? require('https') : require('http');
  return new Promise((resolveP, reject) => {
    const req = mod.get(u, { headers: { 'User-Agent': UA, Accept: '*/*' }, timeout: 30000 }, res => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        return resolveP(download(new URL(res.headers.location, u).href, dir, onProgress, hops + 1, signal));
      }
      if (res.statusCode !== 200) { res.resume(); return reject(new Error('Le serveur refuse le téléchargement (HTTP ' + res.statusCode + ')')); }
      const type = String(res.headers['content-type'] || '');
      const name = safeName(fileNameOf(res, u));
      if (/text\/html/i.test(type) && !ARCHIVE.test(name)) { res.resume(); return reject(new Error('Le lien mène à une page web (connexion, quota ou fichier privé) : ouvre-le dans le navigateur')); }
      const total = +res.headers['content-length'] || 0;
      if (total > MAX) { res.resume(); return reject(new Error('Fichier trop gros')); }
      fs.mkdirSync(dir, { recursive: true });
      const out = path.join(dir, name);
      const ws = fs.createWriteStream(out);
      let done = 0, last = 0;
      res.on('data', c => { done += c.length; if (done > MAX) req.destroy(new Error('Fichier trop gros')); if (onProgress && done - last > 512 * 1024) { last = done; onProgress(done, total); } });
      res.pipe(ws);
      ws.on('finish', () => { if (onProgress) onProgress(done, total || done); resolveP({ path: out, size: done, name }); });
      res.on('error', e => { ws.destroy(); reject(e); });
      ws.on('error', reject);
    });
    if (signal) signal.abort = () => req.destroy(new Error('Annulé'));
    req.on('timeout', () => req.destroy(new Error('Le serveur ne répond plus')));
    req.on('error', reject);
  });
}

module.exports = { resolve, download, safeName };
