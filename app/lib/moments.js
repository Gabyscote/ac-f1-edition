'use strict';
// « Moments forts » : lit les depassements et accrochages notes en jeu (lua/Gaby_Strategie_IA/moments.lua, un fichier par course),
// garde le replay des dernieres courses et le rouvre au moment choisi.
const fs = require('fs');
const path = require('path');
const U = require('./util');
const Game = require('./game');

const KEEP = 60;    // listes gardees
const REPLAYS = 5;  // replays gardes, dans la limite de PLACE
const PLACE = 3e9;  // octets : le dernier replay est toujours garde
const TYPES = ['start', 'pass', 'lost', 'hit', 'wall', 'spin', 'finish'];

function readRace(file) {
  const d = U.readJson(file, null);
  if (!d || d.v !== 1 || !(d.id > 0) || !Array.isArray(d.list)) return null;
  // k : numero dans la liste du jeu (a partir de 1), pour demander ce moment precis
  d.list = d.list.map((m, i) => Object.assign({}, m, { n: i + 1, with: Array.isArray(m.with) ? m.with.map(String) : [] })).filter(m => TYPES.includes(m.k) && m.t >= 0);
  return d.list.length ? d : null;
}

module.exports = function (getAcRoot, getDocs, DATA) {
  const dir = () => path.join(getAcRoot() || '', 'apps', 'lua', 'Gaby_Strategie_IA', 'data', 'moments');
  const replays = () => path.join(getDocs() || '', 'replay');
  const indexFile = path.join(DATA, 'moments.json'); // { <id>: { file, own } } ; own : copie faite par le launcher, qu'il a le droit d'effacer
  let busy = null;

  const ids = () => { try { return fs.readdirSync(dir()).filter(f => /^\d+\.json$/.test(f)).map(f => parseInt(f, 10)).sort((a, b) => b - a); } catch (e) { return []; } };
  const jsonOf = id => path.join(dir(), id + '.json');
  const index = () => U.readJson(indexFile, {}) || {};
  const replayOf = (idx, id) => { const r = idx[id]; return r && r.file && U.exists(r.file) ? r : null; };

  // le replay que le jeu vient d'ecrire, plus recent que le debut de la course : replay\temp\AC_<date>_R_... (R course, Q qualifications, O autres),
  // « cr » sur d'anciennes versions, ou un nom choisi par Content Manager
  const autreSeance = n => /^AC_\d+-\d+_[^R]_/i.test(n);
  function fresh(since, until, idx) {
    const known = new Set(Object.values(idx).map(r => r.file)), out = [];
    for (const d of [replays(), path.join(replays(), 'temp')]) {
      let names = []; try { names = fs.readdirSync(d); } catch (e) { continue; }
      for (const n of names) {
        const f = path.join(d, n);
        try { const st = fs.statSync(f); if (st.isFile() && st.size > 0 && st.mtimeMs >= since && st.mtimeMs <= until && !known.has(f) && !n.endsWith('.f1e_tmp') && !autreSeance(n)) out.push({ f, t: st.mtimeMs, named: d === replays() && /\.acreplay$/i.test(n) }); } catch (e) { /* parti entre-temps */ }
      }
    }
    return out.sort((a, b) => b.t - a.t)[0] || null;
  }

  // A la fermeture du jeu : garde le replay de la derniere course avant que la suivante ne l'ecrase. Une seule copie a la fois.
  function keep() {
    if (busy) return busy;
    busy = keep0().catch(e => { console.error('Replay de la course', e.message); }).finally(() => { busy = null; });
    return busy;
  }
  async function keep0() {
    if (Game.isAcRunning()) return;
    const all = ids(), idx = index(), id = all[0];
    for (const old of all.slice(KEEP)) { try { fs.unlinkSync(jsonOf(old)); } catch (e) { /* */ } }
    if (!id || idx[id]) return;
    // un replay ecrit bien apres la fin de cette course vient d'une autre partie
    const src = fresh(id * 1000, U.mtime(jsonOf(id)) + 3600000, idx);
    if (!src) return;
    let file = src.f;
    if (!src.named) {
      const d = readRace(jsonOf(id)); if (!d) return;
      const w = new Date(id * 1000), p = x => String(x).padStart(2, '0');
      file = path.join(replays(), 'AC Paddock ' + U.slug(d.track) + ' ' + w.getFullYear() + '-' + p(w.getMonth() + 1) + '-' + p(w.getDate()) + ' ' + p(w.getHours()) + 'h' + p(w.getMinutes()) + ' ' + id + '.acreplay');
      const tmp = file + '.f1e_tmp';
      try {
        // le jeu efface ses vieux replays mais n'y reecrit jamais (sauf « cr ») : un deuxieme nom pour le meme fichier suffit, sans place en plus
        let lien = false;
        if (/\.acreplay$/i.test(src.f)) { try { fs.linkSync(src.f, file); lien = true; } catch (e) { /* disque sans liens : vraie copie */ } }
        if (!lien) { await fs.promises.copyFile(src.f, tmp); await fs.promises.rename(tmp, file); }
      }
      catch (e) { try { fs.unlinkSync(tmp); } catch (e2) { /* */ } throw e; }
    }
    idx[id] = { file, own: !src.named };
    // on n'efface que nos propres copies, jamais un replay enregistre par le joueur ou Content Manager
    let place = 0;
    Object.keys(idx).filter(k => idx[k].own && U.exists(idx[k].file)).sort((a, b) => b - a).filter((k, i) => { place += fs.statSync(idx[k].file).size; return i && (i >= REPLAYS || place > PLACE); }).forEach(k => { try { fs.unlinkSync(idx[k].file); } catch (e) { /* */ } });
    for (const k of Object.keys(idx)) if (!all.includes(+k)) delete idx[k];
    U.writeJson(indexFile, idx);
  }

  const brief = (d, idx) => ({ id: d.id, when: d.id, track: d.track, layout: d.layout || '', car: d.car, cat: d.cat || '', pass: d.list.filter(m => m.k === 'pass').length,
    hits: d.list.filter(m => ['hit', 'wall', 'spin'].includes(m.k)).length, count: d.list.length, replay: !!replayOf(idx, d.id), marks: d.marks !== 0 });
  function list() { const idx = index(); return ids().slice(0, KEEP).map(id => readRace(jsonOf(id))).filter(Boolean).map(d => brief(d, idx)); }
  function get(id) { const d = readRace(jsonOf(+id)); return d ? Object.assign(brief(d, index()), { list: d.list }) : null; }
  // la course qui vient de finir (since : heure de lancement du jeu)
  async function last(since) {
    const id = ids()[0];
    if (!id || id * 1000 < since) return null;
    await keep();
    return get(id);
  }

  function show(id, n, o) {
    const d = readRace(jsonOf(+id)), r = replayOf(index(), id);
    if (!d) throw new Error('Course introuvable');
    if (!r) throw new Error('Le replay de cette course n\'est plus sur le PC.');
    if (Game.isAcRunning()) throw new Error('Assetto Corsa est déjà ouvert : ferme-le d\'abord.');
    const m = d.list.find(x => x.n === +n);
    U.writeJson(path.join(dir(), 'ouvrir.json'), { id: d.id, k: m ? m.n : 0, tv: n === 'tv' ? 1 : 0, at: Math.floor(Date.now() / 1000) });
    return Game.lancerReplay(Object.assign({ file: r.file, dir: replays(), track: d.track, layout: d.layout }, o));
  }

  // surveille la fermeture du jeu, meme si aucune page n'est ouverte dessus
  function watch() {
    let was = true; // au demarrage du launcher : une course finie sans lui
    const t = setInterval(() => {
      const now = Game.isAcRunning();
      if (was && !now) setTimeout(() => { Game.finReplay(getDocs()); keep(); }, 3000).unref(); // le jeu finit d'ecrire
      was = now;
    }, 5000);
    t.unref();
  }
  return { list, get, last, keep, show, watch };
};
Object.assign(module.exports, { readRace });
