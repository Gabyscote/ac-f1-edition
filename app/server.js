'use strict';
// AC Paddock : serveur local de l'interface. Demarrage et adresses ; tout le reste est dans lib/serveur (un fichier par sujet).
const http = require('http');
const fs = require('fs');
const path = require('path');
const Game = require('./lib/game');
const Apps = require('./lib/apps');
const Volant = require('./lib/volant');
const Graphismes = require('./lib/graphismes');
const Replays = require('./lib/replays');
const { trusted, serveFile } = require('./lib/core/http');
const { PORT, BUILD, ROOT, VERSION, CFG, store, DATA, computeBuild, S, ctx } = require('./lib/serveur/etat');
const { rescan } = require('./lib/serveur/contenu');
const { VF, ENG, MICSTT } = require('./lib/serveur/ingenieur');
const { createSave } = require('./lib/serveur/parties');
const { launchNext } = require('./lib/serveur/lancement');
const { ttView, ttData } = require('./lib/serveur/chrono');
require('./lib/serveur/photos');
const { eventStatus } = require('./lib/serveur/suivi');
const { MP } = require('./lib/serveur/duo');
const MUSIQUES = require('./lib/musiques');
const { serveImg, FONDS, MOMENTS } = require('./lib/serveur/services');
const { openWindow, ensureSteam } = require('./lib/serveur/fenetre');
const api = require('./lib/serveur/routes');

function start() {
  // voix de l'ingenieur : phrases fixes preparees une fois en arriere-plan (Windows)
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    // requetes venant d'un autre site (page web malveillante) ou d'un autre nom d'hote : refusees
    if (!trusted(req, PORT)) { res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Requête refusée'); }
    if (url.pathname.startsWith('/api/')) return api(req, res, url);
    if (url.pathname.startsWith('/img/')) return serveImg(res, url.pathname, url, req);
    if (url.pathname.startsWith('/fonds-perso/')) {
      const m = url.pathname.split('/'); let name = ''; try { name = decodeURIComponent(m[3] || ''); } catch (e) { /* */ }
      const f = m.length === 4 && FONDS.ownFile(m[2], name);
      if (!f) { res.writeHead(404); return res.end(); }
      return serveFile(res, f, req);
    }
    // musiques du joueur (lib/musiques.js) et phrases du commentateur (lib/engineer.js) : gardees dans les donnees, jamais dans le launcher
    if (url.pathname.startsWith('/musique-perso/') || url.pathname.startsWith('/commentaire/')) {
      const [, quoi, nom] = url.pathname.split('/'), f = quoi === 'commentaire' ? ENG.phrase(nom) : MUSIQUES.fichier(DATA, nom);
      if (!f) { res.writeHead(404); return res.end(); }
      return serveFile(res, f, req);
    }
    // ancienne adresse de l'interface d'essai : tout est maintenant dans l'interface principale (onglets de categorie)
    if (url.pathname === '/v2' || url.pathname.startsWith('/v2/')) { res.writeHead(302, { Location: '/' }); return res.end(); }
    let f = url.pathname === '/' ? '/index.html' : url.pathname;
    f = path.normalize(f).replace(/^([/\\])+/, '');
    const file = path.join(__dirname, 'ui', f);
    if (!file.startsWith(path.join(__dirname, 'ui'))) { res.writeHead(403); return res.end(); }
    serveFile(res, file, req);
  });
  server.on('error', (e) => {
    if (e.code === 'EADDRINUSE') {
      // deja lance : meme version -> on ouvre juste la fenetre ; ancienne version -> on l'arrete et on prend sa place
      http.get('http://127.0.0.1:' + PORT + '/api/ping', r => {
        let body = ''; r.on('data', c => { body += c; }); r.on('end', () => {
          let info = {}; try { info = JSON.parse(body); } catch (e) { /* ancien moteur */ }
          if (info.build === BUILD) { openWindow('http://127.0.0.1:' + PORT + '/'); setTimeout(() => process.exit(0), 500); return; }
          console.log('Ancienne version du moteur encore active : remplacement…');
          // une seule reprise du port : l'ancien moteur repond PUIS coupe la connexion, la reponse et l'erreur arrivent donc toutes les deux
          let taken = false;
          const take = () => { if (taken) return; taken = true; setTimeout(() => server.listen(PORT, '127.0.0.1'), 900); };
          const q = http.request({ host: '127.0.0.1', port: PORT, path: '/api/quit', method: 'POST' }, r2 => { r2.resume(); take(); });
          q.on('error', take); q.end('{}');
        });
      }).on('error', () => { console.error('Port ' + PORT + ' occupé.'); process.exit(1); });
    } else { console.error(e); process.exit(1); }
  });
  server.keepAliveTimeout = 120000; server.headersTimeout = 125000; // le jeu reutilise la connexion (micro start -> stop)
  server.requestTimeout = 0; // un gros mod glisse dans le launcher peut mettre plus de 5 minutes a arriver sur un disque lent
  server.listen(PORT, '127.0.0.1', () => {
    setTimeout(() => require('./lib/core/shortcut').ensure(ROOT), 4000); // raccourci du Bureau « AC Paddock »
    const url = 'http://127.0.0.1:' + PORT + '/';
    console.log('AC Paddock ' + VERSION + ' — ' + url);
    console.log('Dossier AC : ' + CFG.acRoot);
    console.log('Documents AC : ' + CFG.docsAc);
    ensureSteam();
    try { Apps.demarrage(CFG.acRoot); } catch (e) { console.error('Séparation des applis', e.message); }
    try { Volant.demarrage(); } catch (e) { console.error('Volant', e.message); }
    Graphismes.demarrage();
    require('./lib/ia').demarrage();
    require('./lib/carrosserie').demarrage();
    require('./lib/affichage').demarrage();
    Replays.demarrage();
    MOMENTS.watch();
    try { MP.resume(); } catch (e) { /* */ }
    // premiere installation : les phrases de l'ingenieur ne sont pas fournies, la voix de Windows les enregistre ici, puis la voix naturelle les remplace si elle est disponible
    const voix = () => {
      if (process.platform !== 'win32' || process.env.F1E_NO_LAUNCH === '1') return;
      const V = require('./lib/voice'), dir = V.voiceDir(CFG.acRoot);
      if (fs.existsSync(path.join(dir, 'index.ini')) || !fs.existsSync(path.dirname(dir))) return VF.maybeRun();
      if (Game.isAcRunning()) return void setTimeout(voix, 5 * 60 * 1000);
      V.ensure(CFG.acRoot, [], e => { if (e) console.error('Voix', e.message); else VF.maybeRun(); });
    };
    setTimeout(() => { try { voix(); } catch (e) { /* */ } }, 45000);
    // phrases de l'ingenieur pas encore enregistrees : preparees a l'avance, hors course
    setTimeout(() => {
      try {
        if (process.platform !== 'win32' || Game.isAcRunning() || (store.settings() || {}).engineerVoice === false) return;
        const V = require('./lib/voice');
        const idx = fs.readFileSync(path.join(V.voiceDir(CFG.acRoot), 'index.ini'), 'utf8');
        const known = new Set((idx.match(/\|.*$/gm) || []).map(l => l.slice(1).trim()));
        ENG.words(Object.values(V.loadPhrases(CFG.acRoot)).filter(t => !known.has(t)).concat(Array.from({ length: 60 }, (_, i) => String(i + 1)), '80'));
      } catch (e) { /* appli absente */ }
    }, 90000);
    try { setTimeout(() => MICSTT.init(), 8000); } catch (e) { /* */ }
    if (!process.env.F1E_NOWINDOW) openWindow(url);
    try { fs.writeFileSync(path.join(DATA, 'engine.json'), JSON.stringify({ pid: process.pid, build: BUILD, started: new Date().toISOString() })); } catch (e) { /* ignore */ }
    // menage : les fichiers de lancement des seances photo (rendu_*.ini) ne servent qu'une fois ; on garde les 2 derniers jours
    setTimeout(() => {
      const dir = path.join(DATA, 'courses');
      fs.readdir(dir, (err, files) => {
        if (err) return;
        const old = Date.now() - 2 * 86400000;
        for (const f of files) if (/^rendu_\d+\.ini$/.test(f)) fs.stat(path.join(dir, f), (e, st) => { if (!e && st.mtimeMs < old) fs.unlink(path.join(dir, f), () => {}); });
      });
    }, 30000).unref();
    // mise a jour des fichiers pendant que le moteur tourne : il se relance tout seul (jamais pendant que le jeu est ouvert)
    setInterval(() => {
      try {
        if (Game.isAcRunning() || computeBuild() === BUILD) return; // pendant la course : aucun parcours du disque
        const cp = require('child_process');
        cp.spawn(process.execPath, [path.join(__dirname, 'server.js')], { detached: true, stdio: 'ignore', env: Object.assign({}, process.env, { F1E_NOWINDOW: '1' }) }).unref();
      } catch (e) { /* ignore */ }
    }, 20000).unref(); // toutes les 20 s (et plus 5 s) : relire tous les fichiers du launcher coute cher sur un disque dur
    setTimeout(() => {
      rescan(false, true);
      console.log('Contenu : ' + Object.keys(S.content ? S.content.cars : {}).length + ' voitures, ' + S.packs.length + ' saisons F1 détectées (' + S.scanMs + ' ms)');
    }, 30);
  });
}

if (require.main === module) start();
module.exports = { start, rescan, S, ctx, createSave, launchNext, eventStatus, store, CFG: () => CFG, ttView, ttData };
