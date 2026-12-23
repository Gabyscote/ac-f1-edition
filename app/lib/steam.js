'use strict';
// Steam doit etre ouvert ET connecte avant de lancer Assetto Corsa : sinon acs.exe se ferme aussitot et demande a Steam
// de relancer le jeu (steam://run/244210), ce qui ouvre le launcher officiel (AssettoCorsa.exe) des que Steam est pret.
const path = require('path');
const cp = require('child_process');
const U = require('./util');

const KEY = 'HKCU\\Software\\Valve\\Steam';
const off = () => process.platform !== 'win32' || !!process.env.F1E_NO_STEAM;
const run = (file, args) => new Promise(ok => cp.execFile(file, args, { encoding: 'utf8', windowsHide: true, timeout: 8000 }, (e, out) => ok(String(out || ''))));

// etat lu dans les sorties de tasklist et reg query : pret = le processus note par Steam tourne et un compte est connecte
// (ActiveUser peut garder une vieille valeur apres un plantage, d'ou la comparaison du numero de processus)
function parseState(tasks, reg) {
  const pids = Array.from(String(tasks).matchAll(/"steam\.exe","(\d+)"/gi)).map(m => +m[1]);
  const num = k => { const m = new RegExp('\\b' + k + '\\s+REG_DWORD\\s+0x([0-9a-f]+)', 'i').exec(String(reg)); return m ? parseInt(m[1], 16) : 0; };
  return { running: pids.length > 0, ready: pids.includes(num('pid')) && num('ActiveUser') > 0 };
}
async function state() {
  const [tasks, reg] = await Promise.all([run('tasklist', ['/FI', 'IMAGENAME eq steam.exe', '/NH', '/FO', 'CSV']), run('reg', ['query', KEY + '\\ActiveProcess'])]);
  return parseState(tasks, reg);
}
async function findExe() {
  const m = /SteamExe\s+REG_SZ\s+(.+)/i.exec(await run('reg', ['query', KEY, '/v', 'SteamExe']));
  const exe = m ? m[1].trim().replace(/\//g, '\\') : '';
  if (exe && U.exists(exe)) return exe;
  return [path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Steam', 'steam.exe'), path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Steam', 'steam.exe'), 'A:\\Steam\\steam.exe', 'A:\\SteamLibrary\\steam.exe'].find(x => U.exists(x)) || '';
}
function open(exe) { cp.spawn(exe, ['-silent'], { detached: true, stdio: 'ignore', windowsHide: true }).on('error', () => { /* */ }).unref(); console.log('Steam lancé automatiquement'); }

// ouvert avec le launcher, en arriere-plan
async function ensure() {
  if (off()) return;
  try { if ((await state()).running) return; const exe = await findExe(); if (exe) open(exe); } catch (e) { /* */ }
}

// identifiant Steam du compte connecte (steam64), vide s'il est inconnu
const guidOf = reg => { const m = /\bActiveUser\s+REG_DWORD\s+0x([0-9a-f]+)/i.exec(String(reg)), id = m ? parseInt(m[1], 16) : 0; return id ? String(76561197960265728n + BigInt(id)) : ''; };
async function guid() { return off() ? '' : guidOf(await run('reg', ['query', KEY + '\\ActiveProcess'])); }

let ticket = 0, msg = '', failed = false;
const sleep = ms => new Promise(r => setTimeout(r, ms));
// go() n'est appele qu'une fois Steam pret ; un nouveau lancement ou une annulation remplace celui qui attendait
async function whenReady(go, io) {
  io = Object.assign({ state, findExe, open, sleep, max: 90000, step: 1000, settle: 3000 }, io);
  const my = ++ticket; msg = ''; failed = false;
  let s = await io.state();
  if (my !== ticket) return false;
  if (!s.ready) {
    const exe = await io.findExe();
    if (my !== ticket) return false;
    if (exe) { // pas de Steam sur ce PC : on lance comme avant
      msg = 'Steam démarre : la course se lance dès qu\'il est prêt…';
      for (let t = 0, last = -Infinity; !s.ready; t += io.step) {
        if (t >= io.max) { msg = 'Steam n\'est pas connecté : ouvre Steam, connecte-toi, puis relance la course.'; failed = true; return false; }
        if (!s.running && t - last >= 15000) { last = t; io.open(exe); }
        await io.sleep(io.step);
        if (my !== ticket) return false;
        s = await io.state();
      }
      await io.sleep(io.settle); // laisse Steam finir de se connecter
      if (my !== ticket) return false;
    }
  }
  msg = '';
  go();
  return true;
}
function launch(go) { if (off()) return go(); whenReady(go).catch(e => { msg = ''; console.error('Steam', e.message); }); }
function cancel() { ticket++; msg = ''; failed = false; }

// lancement direct (direct.js) : meme message a l'ecran, et meme annulation
function noter(m, rate) { msg = m; failed = !!rate; }
const jeton = () => ticket;

module.exports = { parseState, guidOf, guid, ensure, whenReady, launch, cancel, noter, jeton, message: () => msg, failed: () => failed };
