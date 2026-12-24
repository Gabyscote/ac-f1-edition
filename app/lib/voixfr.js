'use strict';
// Voix francaise de l'ingenieur : generee une fois, en arriere-plan, quand Assetto Corsa est ferme
// (voix neuronale Microsoft via edge-tts ; ancienne voix gardee dans voix_fr/voix_avant_fr).
const fs = require('fs'), path = require('path'), cp = require('child_process');

module.exports = function (getAcRoot, DATA, getVoice) {
  const stateFile = path.join(DATA, 'voix_fr.json');
  let running = false;
  const rd = () => { try { return JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch (e) { return { tries: 0 }; } };
  const wr = (o) => { try { fs.writeFileSync(stateFile, JSON.stringify(o)); } catch (e) { /* */ } };
  const dirs = () => { const base = path.join(getAcRoot(), 'apps', 'lua', 'Gaby_Strategie_IA'); return { base, voice: path.join(base, 'voice'), work: path.join(base, 'voix_fr') }; };
  const want = () => (getVoice && getVoice()) || 'fr-FR-RemyMultilingualNeural';
  const done = () => { try { const m = fs.readFileSync(path.join(dirs().voice, 'index.ini'), 'utf8').match(/^VERSION=6\|(.*)$/m); return !!m && m[1].trim() === want(); } catch (e) { return true; } };

  function acRunning(cb) { cp.exec('tasklist /FI "IMAGENAME eq acs.exe" /NH', { windowsHide: true }, (e, out) => cb(!e && /acs\.exe/i.test(out || ''))); }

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

  function run(py, args, logf, cb) {
    const out = fs.openSync(logf, 'a');
    const p = cp.spawn(py[0], py[1].concat(args), { windowsHide: true, stdio: ['ignore', out, out] });
    p.on('error', () => cb(-1)); p.on('exit', c => { try { fs.closeSync(out); } catch (e) { /* */ } cb(c); });
  }

  function maybeRun() {
    if (running || process.platform !== 'win32' || process.env.F1E_NO_VOICEFR) return;
    const st = rd(); try { fs.mkdirSync(dirs().work, { recursive: true }); fs.writeFileSync(path.join(dirs().work, 'voix_fr.txt'), want()); } catch (e) { /* */ }
    if (done()) { if (st.tries) wr({ tries: 0, voice: want() }); return; }   // reussi : une mise a jour qui remet la voix d'origine pourra la refaire
    if (st.tries >= 4) return;
    const d = dirs(); if (!fs.existsSync(path.join(d.voice, 'index.ini'))) return;
    running = true;
    acRunning(on => {
      if (on) { running = false; return setTimeout(maybeRun, 10 * 60 * 1000); }
      try {
        fs.mkdirSync(d.work, { recursive: true });
        fs.copyFileSync(path.join(__dirname, 'generer_voix_fr.py'), path.join(d.work, 'generer_voix_fr.py'));
        const np = path.join(d.base, 'voix_bono', 'noms_pilotes.txt');
        if (fs.existsSync(np)) fs.copyFileSync(np, path.join(d.work, 'noms_pilotes.txt'));
      } catch (e) { running = false; return; }
      const logf = path.join(d.work, 'voix_fr.log');
      wr({ tries: st.voice === want() ? st.tries + 1 : 1, voice: want(), last: new Date().toISOString() });
      findPython(py => {
        if (!py) { running = false; return; }
        run(py, ['-m', 'pip', 'install', '-q', '--disable-pip-version-check', 'edge-tts', 'miniaudio', 'numpy'], logf, c1 => {
          const go = () => run(py, [path.join(d.work, 'generer_voix_fr.py')], logf, c2 => { running = false; if (c2 !== 0 && !done()) setTimeout(maybeRun, 15 * 60 * 1000); });
          if (c1 === 0) go(); else run(py, ['-m', 'pip', 'install', '-q', '--user', 'edge-tts', 'miniaudio', 'numpy'], logf, () => go());
        });
      });
    });
  }
  return { maybeRun, done, retry: () => { wr({ tries: 0, voice: want() }); maybeRun(); } };
};
