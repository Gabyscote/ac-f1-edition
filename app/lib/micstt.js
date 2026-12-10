// Micro de l'ingenieur : reconnaissance vocale Whisper (faster-whisper) tenue prete par le launcher.
// Le jeu appelle /api/mic/start puis /api/mic/stop ; le texte reconnu revient au jeu.
const fs = require('fs'), path = require('path'), cp = require('child_process'), os = require('os');
module.exports = function (DATA) {
  let st = 'off', err = '', proc = null, waiting = [], micName = '', buf = '', starting = false;
  const logf = path.join(DATA, 'micro_whisper.log');
  const log = m => { try { fs.appendFileSync(logf, new Date().toISOString() + ' ' + m + '\n'); } catch (e) { /* */ } };

  function findPython(cb) {
    const home = process.env.USERPROFILE || '', local = process.env.LOCALAPPDATA || '';
    const c = [path.join(home, '.openjarvis', 'voix-venv', 'Scripts', 'python.exe')];
    for (const v of ['313', '312', '311', '310']) c.push(path.join(local, 'Programs', 'Python', 'Python' + v, 'python.exe'));
    const list = c.filter(p => { try { return fs.existsSync(p); } catch (e) { return false; } }).map(p => [p, []]).concat([['py', ['-3']], ['python', []]]);
    const next = () => {
      const it = list.shift(); if (!it) return cb(null);
      cp.execFile(it[0], it[1].concat(['-c', 'import sys;print(sys.version_info[0])']), { windowsHide: true, timeout: 20000 }, (e, out) => (!e && /3/.test(out || '')) ? cb(it) : next());
    };
    next();
  }
  function run(py, args, cb) {
    const o = fs.openSync(logf, 'a');
    const p = cp.spawn(py[0], py[1].concat(args), { windowsHide: true, stdio: ['ignore', o, o] });
    p.on('error', () => cb(-1)); p.on('exit', c => { try { fs.closeSync(o); } catch (e) { /* */ } cb(c); });
  }
  function onLine(l) {
    let j; try { j = JSON.parse(l); } catch (e) { return; }
    if ('ready' in j) {
      if (j.ready) { st = 'ready'; micName = j.mic || ''; log('pret, micro : ' + micName); } else { st = 'error'; err = j.error || ''; log('erreur : ' + err); }
      return;
    }
    const w = waiting.shift(); if (w) { clearTimeout(w.t); w.res(j); }
  }
  function launch(py) {
    st = 'loading'; log('chargement du modele…');
    const dir = path.join(DATA, 'whisper'); try { fs.mkdirSync(dir, { recursive: true }); } catch (e) { /* */ }
    proc = cp.spawn(py[0], py[1].concat(['-u', path.join(__dirname, 'mic_whisper.py'), 'small', dir]), { windowsHide: true, env: Object.assign({}, process.env, { PYTHONIOENCODING: 'utf-8', HF_HUB_DISABLE_SYMLINKS_WARNING: '1' }) });
    try { os.setPriority(proc.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch (e) { /* */ }
    proc.stdout.setEncoding('utf8');
    proc.stdout.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (l) onLine(l); } });
    proc.stderr.on('data', d => { const s = String(d); if (!/Warning|warn/i.test(s)) log(s.trim().slice(0, 400)); });
    proc.on('exit', c => { log('arret (' + c + ')'); proc = null; if (st !== 'error') st = 'off'; for (const w of waiting.splice(0)) { clearTimeout(w.t); w.res({ error: 'arret' }); } });
  }
  function init() {
    if (starting || proc || process.platform !== 'win32' || process.env.F1E_NO_MIC) return;
    starting = true; st = 'installing';
    findPython(py => {
      if (!py) { starting = false; st = 'error'; err = 'Python introuvable'; return; }
      cp.execFile(py[0], py[1].concat(['-c', 'import faster_whisper, sounddevice, numpy']), { windowsHide: true, timeout: 60000 }, e => {
        if (!e) { starting = false; return launch(py); }
        log('installation de faster-whisper et sounddevice…');
        const pk = ['faster-whisper', 'sounddevice', 'numpy'];
        run(py, ['-m', 'pip', 'install', '-q', '--disable-pip-version-check'].concat(pk), c1 => {
          const go = () => { starting = false; launch(py); };
          if (c1 === 0) go(); else run(py, ['-m', 'pip', 'install', '-q', '--user', '--disable-pip-version-check'].concat(pk), go);
        });
      });
    });
  }
  function cmd(line, ms) {
    return new Promise(res => {
      if (!proc || st !== 'ready') return res({ error: 'pas pret', state: st });
      const w = { res, t: setTimeout(() => { const k = waiting.indexOf(w); if (k >= 0) waiting.splice(k, 1); res({ error: 'delai' }); }, ms) };
      waiting.push(w);
      try { proc.stdin.write(line.replace(/[\r\n]+/g, ' ') + '\n'); } catch (e) { res({ error: 'ecriture' }); }
    });
  }
  return {
    init,
    state: () => ({ state: st, error: err, mic: micName }),
    start: () => { if (st === 'off') init(); return cmd('start', 5000); },
    stop: (prompt) => cmd('stop ' + String(prompt || '').slice(0, 600), 25000),
  };
};
