'use strict';
// Processus Python (tg_worker.py, Telethon) qui tient la connexion au compte Telegram de l'utilisateur.
// Lance a la demande, garde ouvert ensuite ; une requete = une ligne JSON, reponse avec le meme id.
const fs = require('fs'), path = require('path'), cp = require('child_process');

module.exports = function worker(dir) {
  const logf = path.join(dir, 'telegram.log');
  const log = m => { try { fs.appendFileSync(logf, new Date().toISOString() + ' ' + String(m).slice(0, 600) + '\n'); } catch (e) { /* */ } };
  let py = null, proc = null, buf = '', seq = 0, ready = null, state = 'off', lastError = '';
  const pending = new Map();
  const listeners = new Set();

  function candidates() {
    const home = process.env.USERPROFILE || '', local = process.env.LOCALAPPDATA || '';
    const c = [];
    for (const v of ['313', '312', '311', '310', '39']) c.push(path.join(local, 'Programs', 'Python', 'Python' + v, 'python.exe'));
    c.push(path.join(home, '.openjarvis', 'voix-venv', 'Scripts', 'python.exe'));
    const win = process.platform === 'win32';
    return c.filter(p => { try { return fs.existsSync(p); } catch (e) { return false; } }).map(p => [p, []])
      .concat(win ? [['py', ['-3']], ['python', []]] : [['python3', []], ['python', []]]);
  }
  // premier Python 3 trouve (et s'il a Telethon)
  function findPython() {
    if (py) return Promise.resolve(py);
    const list = candidates();
    return new Promise(resolve => {
      let first = null;
      const next = () => {
        const it = list.shift();
        if (!it) return resolve(first ? Object.assign(first, { telethon: false }) : null);
        cp.execFile(it[0], it[1].concat(['-c', 'import sys;print(sys.version_info[0]);import telethon\ntry:\n import cryptg;print("cryptg")\nexcept Exception: pass']), { windowsHide: true, timeout: 20000 }, (e, out) => {
          if (!e) { py = { cmd: it, telethon: true, cryptg: /cryptg/.test(out || '') }; return resolve(py); }
          if (!first && /^3/.test(String(out || '').trim())) first = { cmd: it };
          next();
        });
      };
      next();
    });
  }
  // installe Telethon (gratuit, pip) pour l'utilisateur courant
  // installe Telethon et cryptg (gratuits, pip) pour l'utilisateur courant ; cryptg accelere les telechargements
  async function installTelethon(canRestart) {
    const p = await findPython();
    if (!p) throw new Error('Python 3 introuvable : installe-le depuis python.org (gratuit), coche « Add to PATH », puis réessaie');
    if (p.telethon && p.cryptg) return { ok: true, already: true };
    const pkgs = p.telethon ? ['cryptg'] : ['telethon', 'cryptg'];
    await new Promise((resolve, reject) => {
      const c = cp.spawn(p.cmd[0], p.cmd[1].concat(['-m', 'pip', 'install', '--user', '--disable-pip-version-check'], pkgs), { windowsHide: true });
      let err = '';
      c.stdout.on('data', d => log(d)); c.stderr.on('data', d => { err += d; log(d); });
      c.on('error', reject);
      c.on('exit', code => code === 0 ? resolve() : reject(new Error('Installation du module Telegram ratée : ' + err.trim().split('\n').pop())));
    });
    py = null;
    // cryptg tout juste installe : le processus Telegram deja lance doit redemarrer pour l'utiliser
    if (p.telethon && (!canRestart || canRestart())) stop();
    const again = await findPython();
    if (!again || !again.telethon) throw new Error('Telethon installé mais introuvable : relance le launcher');
    return { ok: true };
  }

  function onLine(l) {
    let j; try { j = JSON.parse(l); } catch (e) { log('? ' + l); return; }
    if ('ready' in j) { if (ready) ready(j); return; }
    if (j.event) { for (const f of listeners) { try { f(j); } catch (e) { /* */ } } return; }
    const w = pending.get(j.id);
    if (!w) return;
    pending.delete(j.id);
    if (j.ok) w.resolve(j); else { const e = new Error(j.error || 'Erreur Telegram'); e.type = j.type; w.reject(e); }
  }
  async function start() {
    if (proc) return;
    const p = await findPython();
    if (!p) { state = 'nopython'; throw new Error('Python 3 introuvable : installe-le depuis python.org (gratuit), puis réessaie'); }
    if (!p.telethon) { state = 'notelethon'; throw new Error('Le module Telegram (Telethon) n\'est pas installé'); }
    state = 'starting';
    proc = cp.spawn(p.cmd[0], p.cmd[1].concat(['-u', path.join(__dirname, 'tg_worker.py')]), { windowsHide: true, env: Object.assign({}, process.env, { PYTHONIOENCODING: 'utf-8' }) });
    proc.stdout.setEncoding('utf8');
    proc.stdout.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (l) onLine(l); } });
    proc.stderr.on('data', d => log(d));
    const r = await new Promise(resolve => {
      ready = resolve;
      proc.on('exit', code => { resolve({ ready: false, error: 'exit ' + code }); });
      proc.on('error', e => resolve({ ready: false, error: e.message }));
      setTimeout(() => resolve({ ready: false, error: 'délai dépassé' }), 30000);
    });
    ready = null;
    if (!r.ready) { lastError = r.error; stop(); state = r.error === 'telethon' ? 'notelethon' : 'error'; throw new Error(r.error === 'telethon' ? 'Le module Telegram (Telethon) n\'est pas installé' : 'Telegram : ' + r.error); }
    proc.on('exit', () => { proc = null; state = 'off'; for (const w of pending.values()) w.reject(new Error('Connexion Telegram fermée')); pending.clear(); });
    state = 'on';
  }
  function stop() { if (proc) { try { proc.kill(); } catch (e) { /* */ } } proc = null; }
  async function call(cmd, args, timeout) {
    await start();
    const id = ++seq;
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => { pending.delete(id); reject(new Error('Telegram ne répond pas')); }, timeout || 60000);
      pending.set(id, { resolve: v => { clearTimeout(t); resolve(v); }, reject: e => { clearTimeout(t); reject(e); } });
      proc.stdin.write(JSON.stringify(Object.assign({ id, cmd }, args || {})) + '\n');
    });
  }
  return { call, stop, findPython, installTelethon, onEvent: f => { listeners.add(f); return () => listeners.delete(f); }, state: () => state, lastError: () => lastError };
};
