'use strict';
// Musique du joueur pendant la course (lua/Gaby_Strategie_IA/lecteur.lua). Le jeu change de morceau tout seul ; il demande au launcher le titre
// (titre.ps1 : le lire dans le jeu fige l'image) et de regler le son (lecteur.ps1), car Assetto Corsa ne peut toucher qu'au sien. Les deux restent ouverts le temps de la partie.
const cp = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const REPOS = 20 * 60000; // sans demande depuis 20 min : le PowerShell se ferme
let O = { actif: () => false, port: 8726 };
const init = o => { O = o; };
const ini = () => (O.actif() ? ['LECTEUR=1', 'PORT=' + O.port] : []);

// programmes dont le son est a regler, d'apres le nom que Windows donne a la source (« Spotify.exe », « AppleInc.AppleMusicWin_…!App », « Chrome »…)
const NAVIGATEURS = ['msedge', 'chrome', 'brave', 'firefox', 'opera', 'vivaldi', 'arc'];
const SOURCES = [[/spotify/, ['Spotify']], [/apple|itunes/, ['AppleMusic', 'AMPLibraryAgent', 'iTunes']], [/deezer/, ['Deezer']], [/tidal/, ['TIDAL', 'TIDALPlayer']], [/amazon.*music/, ['Amazon Music']], [/vlc/, ['vlc']],
  [/chrome/, ['chrome']], [/edge/, ['msedge']], [/brave/, ['brave']], [/firefox|308046b0af4a39cb/, ['firefox']], [/opera/, ['opera']], [/vivaldi/, ['vivaldi']],
  [/youtube/, ['YouTube Music', 'youtube-music'].concat(NAVIGATEURS)], [/zunemusic|mediaplayer/, ['Microsoft.Media.Player', 'Music.UI']]];
// source vide ou inconnue (CSP peut raccourcir le nom) : les applis de musique, jamais un navigateur
const APPLIS = ['AppleMusic', 'AMPLibraryAgent', 'iTunes', 'Spotify', 'Deezer', 'TIDAL', 'TIDALPlayer', 'Amazon Music', 'YouTube Music', 'youtube-music'];
function programmes(source) {
  const s = String(source || '').toLowerCase();
  const t = SOURCES.find(x => x[0].test(s));
  if (t) return t[1];
  const exe = /([^\\/|;]+)\.exe$/i.exec(String(source || ''));
  return exe ? [exe[1].trim()] : APPLIS;
}

let proc = null, buf = '', attente = [], minuterie = null;
function fermer() { if (proc) { try { proc.kill(); } catch (e) { /* deja ferme */ } } }
function ouvrir() {
  const p = proc = cp.spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'lecteur.ps1')], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
  buf = '';
  p.stdout.setEncoding('utf8');
  p.stdout.on('data', d => { if (p !== proc) return; buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i).trim(), w = l && attente.shift(); buf = buf.slice(i + 1); if (w) w(l); } });
  const fin = () => { if (p !== proc) return; proc = null; for (const w of attente.splice(0)) w(''); };
  p.on('error', fin); p.on('exit', fin); p.stdin.on('error', () => { /* ferme : « exit » repond */ });
}
// ligne envoyee : pas|programme|programme... ; reponse : volume (0 a 100), ou -1 si aucun de ces programmes ne joue
const lire = l => (/^\d+$/.test(l) ? { ok: true, volume: +l } : { ok: false });
function volume(source, pas) {
  const n = Math.max(-100, Math.min(100, Math.round(+pas) || 0)), noms = programmes(source).map(x => x.replace(/[|\r\n]/g, ''));
  if (process.platform !== 'win32') return Promise.resolve({ ok: false });
  return new Promise(res => {
    if (!proc) ouvrir();
    clearTimeout(minuterie); minuterie = setTimeout(fermer, REPOS); minuterie.unref();
    const t = setTimeout(fermer, 15000); // bloque : on ferme, « exit » repond
    attente.push(l => { clearTimeout(t); res(lire(l)); });
    proc.stdin.write([n, ...noms].join('|') + '\n');
  });
}
// ---------- morceau en cours ----------
const POCHETTES = path.join(os.tmpdir(), 'ac-paddock-pochettes');
let tproc = null, morceau = null, recu = 0, tfin = null, rate = 0;
function fermerTitre() { if (tproc) { try { tproc.kill(); } catch (e) { /* deja ferme */ } } }
function ligne(l) { try { const m = JSON.parse(l); if (m && typeof m.titre === 'string') { morceau = m; recu = Date.now(); rate = 0; } } catch (e) { /* ligne coupee */ } }
function ouvrirTitre() {
  try { fs.rmSync(POCHETTES, { recursive: true, force: true }); } catch (e) { /* encore lue */ }
  fs.mkdirSync(POCHETTES, { recursive: true });
  const p = tproc = cp.spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'titre.ps1'), POCHETTES], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
  let b = ''; morceau = null;
  p.stdout.setEncoding('utf8');
  p.stdout.on('data', d => { b += d; let i; while ((i = b.indexOf('\n')) >= 0) { if (p === tproc) ligne(b.slice(0, i)); b = b.slice(i + 1); } });
  const fin = () => { if (p !== tproc) return; tproc = null; if (!morceau) rate++; morceau = null; };
  p.on('error', fin); p.on('exit', fin);
}
// ok: false = pas encore lu, ou Windows ne sait pas le dire (absent: true : le jeu le lit alors lui-meme)
function titre() {
  if (process.platform !== 'win32' || rate >= 3) return { ok: false, absent: true };
  if (!tproc) ouvrirTitre();
  clearTimeout(tfin); tfin = setTimeout(fermerTitre, 60000); tfin.unref();
  if (!morceau) return { ok: false };
  const m = Object.assign({ ok: true }, morceau);
  if (m.joue && m.pos >= 0) m.pos = Math.min(m.duree, m.pos + (Date.now() - recu) / 1000);
  return m;
}
process.on('exit', () => { fermer(); fermerTitre(); });
module.exports = { init, ini, programmes, volume, titre };
