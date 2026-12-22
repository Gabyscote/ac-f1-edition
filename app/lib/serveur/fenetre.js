'use strict';
// Fenetre du launcher et arret automatique quand elle est fermee.
module.exports = { heartbeat, ensureSteam, openWindow }; // avant les require : les modules s'appellent entre eux
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const U = require('../util');
const Game = require('../game');
const Steam = require('../steam');
const { store, DATA } = require('./etat');
let lastBeat = Date.now();

function heartbeat() { lastBeat = Date.now(); }

setInterval(() => {
  if (process.env.F1E_NO_AUTOQUIT) return;
  // pendant la course, la fenetre du launcher est reduite (le navigateur la met en veille : plus de signal) :
  // le jeu ouvert compte comme un signal, et on ne s'arrete jamais avec une course a valider
  if (Game.isAcRunning()) { heartbeat(); return; }
  if (Date.now() - lastBeat < 10 * 60 * 1000) return;
  try { if (store.listSaves().some(x => { const f = store.load(x.id); return f && f.pending; })) return; } catch (e) { return; }
  process.exit(0);
}, 60000).unref();

// Steam ouvert automatiquement avec le launcher (sinon Assetto Corsa ne demarre pas) : en arriere-plan, reduit
function ensureSteam() { Steam.ensure(); }

function slimProfile(dir) {
  // le profil de la fenetre grossit (mises a jour Edge, extensions, caches) et ralentit le demarrage : on met le superflu de cote
  try {
    const trash = path.join(DATA, '_a_supprimer_fenetre');
    for (const rel of ['component_crx_cache', 'ProvenanceData', 'Edge Entity Extraction', 'Edge Wallet', 'Edge Shopping', 'Subresource Filter', 'EdgeLanguageDetectionModel', 'Speech Recognition', 'BrowserMetrics', 'Default/Extensions', 'Default/EdgeCoupons', 'Default/Sync Data', 'Default/Service Worker', 'SingletonLock', 'SingletonCookie', 'SingletonSocket']) {
      const src = path.join(dir, rel);
      if (!U.exists(src)) continue;
      fs.mkdirSync(trash, { recursive: true });
      try { fs.renameSync(src, path.join(trash, rel.replace(/[\\/]/g, '_') + '_' + Date.now())); } catch (e) { /* en cours d'utilisation : on laisse */ }
    }
    // cache d'images trop gros : on le vide (les images se rechargent depuis le disque, c'est local)
    const cache = path.join(dir, 'Default', 'Cache');
    let size = 0; try { for (const f of fs.readdirSync(path.join(cache, 'Cache_Data'))) size += fs.statSync(path.join(cache, 'Cache_Data', f)).size; } catch (e) { /* rien */ }
    if (size > 150 * 1024 * 1024) { fs.mkdirSync(trash, { recursive: true }); try { fs.renameSync(cache, path.join(trash, 'Cache_' + Date.now())); } catch (e) { /* ignore */ } }
  } catch (e) { /* le demarrage ne doit jamais echouer pour ca */ }
}

function openWindow(url) {
  if (process.platform !== 'win32' || process.env.F1E_NO_BROWSER) return;
  const pf = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const pf64 = process.env.ProgramFiles || 'C:\\Program Files';
  const local = process.env.LOCALAPPDATA || '';
  const browsers = [path.join(pf, 'Microsoft', 'Edge', 'Application', 'msedge.exe'), path.join(pf64, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(pf64, 'Google', 'Chrome', 'Application', 'chrome.exe'), path.join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe'), path.join(local, 'Google', 'Chrome', 'Application', 'chrome.exe')];
  const b = browsers.find(x => U.exists(x));
  const profileDir = path.join(DATA, 'fenetre');
  slimProfile(profileDir);
  const full = (store.settings() || {}).fullscreen !== false; // plein ecran comme un vrai jeu (F11 pour en sortir)
  if (b) cp.spawn(b, ['--app=' + url, '--window-size=1600,940'].concat(full ? ['--start-fullscreen'] : []).concat([ '--user-data-dir=' + profileDir, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync', '--disable-component-update', '--disable-background-networking', '--disable-breakpad', '--disable-session-crashed-bubble', '--hide-crash-restore-bubble', '--disable-features=Translate,msEdgeShopping,msEdgeSidebar,msWalletCheckout,EdgeEntityExtraction,msEdgeCollections,OptimizationHints', '--autoplay-policy=no-user-gesture-required']), { detached: true, stdio: 'ignore' }).unref();
  else cp.spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsVerbatimArguments: false }).unref();
}
