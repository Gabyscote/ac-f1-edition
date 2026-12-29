'use strict';
// Lancement par Content Manager (acmanager://race/config) ou en direct (direct.js), et lecture des resultats
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const U = require('./util');
const Steam = require('./steam');
const Direct = require('./direct');

const IS_WIN = process.platform === 'win32';

function regQuery(key) {
  if (!IS_WIN) return null;
  try {
    const out = cp.execFileSync('reg', ['query', key, '/ve'], { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    const m = out.match(/REG_[A-Z_]+\s+(.+)\s*$/m);
    return m ? m[1].trim() : null;
  } catch (e) { return null; }
}

// Chemin de Content Manager.exe via l'association du protocole acmanager://
let _cmCache = null; // la recherche dans le registre lance des processus : on la memorise
function findContentManager(cfg) {
  if (cfg && cfg.cmExe && U.exists(cfg.cmExe)) return cfg.cmExe;
  // trouve une fois : garde tant que le fichier existe (chaque recherche lance trois « reg query » qui bloquent le moteur)
  if (_cmCache && _cmCache.v && U.exists(_cmCache.v)) return _cmCache.v;
  if (_cmCache && Date.now() - _cmCache.t < 120000) return _cmCache.v;
  const v = findContentManager0(cfg);
  _cmCache = { t: Date.now(), v };
  return v;
}
function findContentManager0(cfg) {
  for (const k of ['HKCU\\Software\\Classes\\acmanager\\shell\\open\\command', 'HKCR\\acmanager\\shell\\open\\command', 'HKLM\\Software\\Classes\\acmanager\\shell\\open\\command']) {
    const v = regQuery(k);
    if (!v) continue;
    const m = v.match(/^"([^"]+\.exe)"/i) || v.match(/^(\S+\.exe)/i);
    if (m && U.exists(m[1])) return m[1];
  }
  return null;
}

function raceUri(iniFile) {
  return 'acmanager://race/config?configFile=' + encodeURIComponent(iniFile);
}

/*
 launch({ iniText, iniFile, acRoot, docsAc, method: 'cm'|'direct', cmExe, photo })
 'cm'     : Content Manager lance la course
 'direct' : ecrit cfg/race.ini et lance acs.exe ; Content Manager prend le relais si le jeu ne s'ouvre pas
*/
function launch(opts) {
  if (opts.docsAc) finReplay(opts.docsAc, true);
  fs.mkdirSync(path.dirname(opts.iniFile), { recursive: true });
  fs.writeFileSync(opts.iniFile, opts.iniText, 'utf8');
  const started = Date.now();
  // tests automatiques (F1E_NO_LAUNCH=1) : on ecrit la course mais on ne lance jamais le jeu, meme sous Windows
  if (process.env.F1E_NO_LAUNCH === '1') return { method: opts.method || 'cm', started, uri: raceUri(opts.iniFile), simulated: true };
  if (opts.method === 'direct') {
    Direct.ecrireCourse(opts.docsAc, opts.iniText);
    if (IS_WIN) Steam.launch(() => {
      const cm = findContentManager(opts);
      Direct.suivre({ acRoot: opts.acRoot, docsAc: opts.docsAc, photo: opts.photo, repli: cm ? () => ouvrirCm(cm, raceUri(opts.iniFile)) : null }, { running: isAcRunningAsync })
        .catch(e => console.error('Lancement direct', e.message));
    });
    return { method: 'direct', started };
  }
  const uri = raceUri(opts.iniFile);
  const cm = findContentManager(opts);
  if (!IS_WIN) return { method: 'cm', started, uri, simulated: true };
  // jamais avant que Steam soit pret, sinon le launcher officiel d'Assetto Corsa s'ouvre tout seul
  Steam.launch(() => ouvrirCm(cm, uri));
  return { method: 'cm', started, uri, cm: cm || 'protocole' };
}
function ouvrirCm(cm, uri) {
  if (cm) cp.spawn(cm, [uri], { detached: true, stdio: 'ignore' }).unref();
  else cp.spawn('rundll32', ['url.dll,FileProtocolHandler', uri], { detached: true, stdio: 'ignore' }).unref();
}

// ouvre un replay : Content Manager sait lire un fichier .acreplay donne en parametre ; sinon race.ini puis acs.exe
function lancerReplay(o) { // { file, dir : dossier des replays, track, layout, acRoot, docsAc, method, cmExe }
  debutReplay(o.docsAc);
  if (process.env.F1E_NO_LAUNCH === '1' || !IS_WIN) return { simulated: true };
  const cm = o.method !== 'direct' && findContentManager(o);
  if (!cm) {
    const V = require('./volant'), f = path.join(o.docsAc, 'cfg', 'race.ini'); // memes retouches ligne par ligne que controls.ini
    let txt = U.exists(f) ? fs.readFileSync(f, 'latin1') : '';
    for (const [s, k, v] of [['REPLAY', 'ACTIVE', 1], ['REPLAY', 'FILENAME', path.relative(o.dir, o.file)], ['REMOTE', 'ACTIVE', 0], ['RACE', 'TRACK', o.track], ['RACE', 'CONFIG_TRACK', o.layout || '']]) txt = V.poser(txt, s, k, v);
    fs.writeFileSync(f, txt, 'latin1');
  }
  if (cm) Steam.launch(() => cp.spawn(cm, [o.file], { detached: true, stdio: 'ignore' }).unref());
  else { Direct.preparer(o.acRoot); Steam.launch(() => Direct.ouvrir(o.acRoot)); }
  return { method: cm ? 'cm' : 'direct' };
}

// « AC est-il ouvert ? » : tasklist prend 100 a 300 ms sous Windows. L'appel synchrone bloquait tout le moteur
// (interface figee) a chaque verification. On garde la derniere reponse et on la rafraichit en arriere-plan.
const AC_RUN = { v: false, t: 0, busy: false };
function tasklistAc(cb) {
  cp.execFile('tasklist', ['/FI', 'IMAGENAME eq acs.exe', '/NH', '/FO', 'CSV'], { encoding: 'utf8', windowsHide: true, timeout: 8000 }, (e, out) => cb(!e && /"acs\.exe"/i.test(out || '')));
}
function refreshAcRunning() {
  if (!IS_WIN || AC_RUN.busy) return;
  AC_RUN.busy = true;
  tasklistAc(v => { AC_RUN.v = v; AC_RUN.t = Date.now(); AC_RUN.busy = false; });
}
function isAcRunning() {
  if (!IS_WIN) return false;
  if (!AC_RUN.t) {
    // tout premier appel : reponse exacte (une seule fois)
    try {
      const out = cp.execFileSync('tasklist', ['/FI', 'IMAGENAME eq acs.exe', '/NH', '/FO', 'CSV'], { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'], timeout: 8000 });
      AC_RUN.v = /"acs\.exe"/i.test(out); AC_RUN.t = Date.now();
    } catch (e) { AC_RUN.t = Date.now(); }
    return AC_RUN.v;
  }
  if (Date.now() - AC_RUN.t > 1500) refreshAcRunning();
  return AC_RUN.v;
}
// version exacte, pour les rares cas ou il faut attendre la vraie reponse
function isAcRunningAsync() { return new Promise(ok => { if (!IS_WIN) return ok(false); tasklistAc(v => { AC_RUN.v = v; AC_RUN.t = Date.now(); ok(v); }); }); }
// en fond toutes les 5 s (lancer tasklist coute) ; une page qui suit une course demande deja une reponse fraiche (> 1,5 s)
if (IS_WIN) setInterval(refreshAcRunning, 5000).unref();

// Replay ouvert depuis « Moments forts » : le jeu tourne, mais ce n'est pas la course en attente. Il pourrait aussi reecrire race_out.json
// en se fermant : on garde une copie, remise a la fermeture, pour ne jamais perdre un resultat pas encore valide.
let REPLAY = null; // { t, vu }
const copieReplay = docsAc => raceOutFile(docsAc) + '.f1e_replay';
function debutReplay(docsAc) {
  finReplay(docsAc, true);
  const f = raceOutFile(docsAc);
  if (U.exists(f)) { const st = fs.statSync(f); fs.copyFileSync(f, copieReplay(docsAc)); fs.utimesSync(copieReplay(docsAc), st.atime, st.mtime); }
  REPLAY = { t: Date.now(), vu: false };
}
function finReplay(docsAc, force) {
  if (!force) {
    if (isAcRunning()) { if (REPLAY) REPLAY.vu = true; return; }
    if (REPLAY && !REPLAY.vu && Date.now() - REPLAY.t < 240000) return; // le jeu n'est pas encore apparu
  }
  REPLAY = null;
  const c = copieReplay(docsAc);
  try { if (U.exists(c)) fs.renameSync(c, raceOutFile(docsAc)); } catch (e) { console.error('Replay', e.message); }
}
const isRaceRunning = () => isAcRunning() && !REPLAY;

function raceOutFile(docsAc) { return path.join(docsAc, 'out', 'race_out.json'); }

// AC n'ecrit parfois aucun tour de course : l'appli Strategie IA les a notes en direct (f1e_race.json)
function mergeRecordedLaps(data, acRoot, since) {
  const rf = path.join(acRoot, 'apps', 'lua', 'Gaby_Strategie_IA', 'f1e_race.json');
  const mt = U.mtime(rf);
  if (!mt || (since && mt < since - 2000)) return;
  const rec = U.readJson(rf, null);
  if (rec && typeof rec.stops === 'number') data.f1eStops = rec.stops;
  if (rec && typeof rec.exits === 'number') { data.f1eExits = rec.exits; data.f1eContacts = Array.isArray(rec.contacts) ? rec.contacts : []; data.f1eTyres = Array.isArray(rec.tyres) ? rec.tyres : []; data.f1eNcomp = rec.ncomp || 0; data.f1ePens = rec.pens && typeof rec.pens === 'object' ? rec.pens : null; }
  if (rec && rec.grid > 0) data.f1eGrid = rec.grid;
  if (rec && rec.yellow > 0) data.f1eYellow = rec.yellow;
  if (rec && rec.served > 0) data.f1eServed = rec.served;
  // tour de formation : le jeu l'a compte comme un tour de course, l'appli non ; ses tours a elle font foi
  const formation = !!(rec && rec.formation);
  if (!rec || !Array.isArray(rec.laps) || (!rec.laps.length && !formation)) return;
  for (const s of data.sessions || []) {
    if (s.type !== 3 || (s.laps && s.laps.length && !formation)) continue;
    if (formation && s.lapsCount > 1) s.lapsCount--;
    const n = (data.players || []).length;
    const cnt = new Array(n).fill(0);
    s.laps = rec.laps.filter(l => l.car < n).map(l => { cnt[l.car]++; return { car: l.car, time: l.time, cuts: l.cuts || 0, lap: cnt[l.car], tyre: l.tyre || '', ns: l.ns ? 1 : 0 }; });
    s.lapstotal = cnt;
    s._recorded = true;
  }
}

// Lit race_out.json si ecrit apres "since"
function readResults(docsAc, since, acRoot) {
  finReplay(docsAc);
  const f = raceOutFile(docsAc);
  const mt = U.mtime(f);
  if (!mt || (since && mt < since - 2000)) return null;
  const data = U.readJson(f, null);
  if (data && acRoot) { try { mergeRecordedLaps(data, acRoot, since); } catch (e) { /* tant pis */ } }
  return data ? Object.assign(data, { _mtime: mt }) : null;
}

// Penalites de la course perso, de l'endurance et du GT : memes regles qu'en carriere, sans l'obligation des deux gommes
function penaltyOpts(on, entries) { return on ? { penaltyCar: entries.findIndex(e => e && e.isPlayer), tolerance: 3, seconds: 10, tyreRule: false } : {}; }
// secondes ajoutees au temps final d'une voiture
function penaltyOf(parsed, car) {
  const p = parsed.race && parsed.race.penalty;
  return !p ? 0 : car === p.car ? p.seconds : (p.botPenalties || {})[car] || 0;
}

// Tours de la course seulement : le tour de cooldown boucle apres l'arrivee ne compte pas. La course d'une voiture s'arrete au nombre de tours
// prevu, ou a son premier passage de la ligne apres l'arrivee du vainqueur (retardataires). Deja trie par l'appli si _recorded.
function toursDeCourse(s) {
  const laps = s.laps || [], prevus = s.lapsCount || 0;
  if (s.type !== 3 || !(prevus > 0)) return laps;
  const passages = fin => {
    const k = {}, t = {};
    return laps.filter(l => {
      if (l.car == null || !(l.time > 0)) return true;
      if (k[l.car] >= prevus || t[l.car] >= fin) return false;
      k[l.car] = (k[l.car] || 0) + 1; t[l.car] = (t[l.car] || 0) + l.time;
      if (k[l.car] === prevus) arrivees.push(t[l.car]);
      return true;
    });
  };
  const arrivees = [], garde = passages(Infinity);
  return s._recorded || !arrivees.length ? garde : passages(Math.min(...arrivees));
}

// Analyse d'un resultat AC -> classements exploitables (index = numero de CAR_n)
function parseResults(out, nCars, opts) {
  opts = opts || {};
  const res = { quali: null, race: null, practice: null, players: out.players || [] };
  const n = nCars || (out.players || []).length;
  for (const s of out.sessions || []) {
    const laps = toursDeCourse(s);
    const best = new Array(n).fill(null);
    const lapCount = new Array(n).fill(0);
    const total = new Array(n).fill(0);
    const valid = Array.from({ length: n }, () => []);
    for (const l of laps) {
      if (l.car == null || l.car >= n) continue;
      if (l.time > 0) { lapCount[l.car]++; total[l.car] += l.time; }
      if (l.time > 0 && !(l.cuts > 0) && (best[l.car] == null || l.time < best[l.car])) best[l.car] = l.time;
      if (l.time > 0 && !(l.cuts > 0) && lapCount[l.car] > 1) valid[l.car].push(l.time);
    }
    // rythme de course : mediane des tours propres (sans le 1er tour, ni les tours lents : stands, safety car)
    const pace = valid.map((v, k) => {
      if (v.length < 3 || best[k] == null) return null;
      const ok = v.filter(t => t < best[k] * 1.04).sort((a, b) => a - b);
      return ok.length >= 3 ? ok[ok.length >> 1] : null;
    });
    if (s.type === 1) res.practice = { best };
    if (s.type === 2) {
      const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => {
        if (best[a] == null && best[b] == null) return a - b;
        if (best[a] == null) return 1;
        if (best[b] == null) return -1;
        return best[a] - best[b];
      });
      res.quali = { order, best, anyTime: best.some(x => x != null) };
      // seance passee (skip) alors que les IA n'ont pas tourne : on leur genere des chronos, d'apres leur niveau
      try {
        const fq = opts.fillQuali;
        if (fq && fq.entries && fq.entries.length === n && res.quali.anyTime) {
          const ai = fq.entries.map((e, i) => i).filter(i => !fq.entries[i].isPlayer);
          const timed = ai.filter(i => best[i] != null).length;
          if (timed < Math.max(3, Math.floor(ai.length * 0.4))) {
            const SIMM = require('./sim');
            // temps de reference (pole) : chronos des IA aux essais s'il y en a, sinon estimation d'apres la longueur du circuit
            let ref = null;
            const pb = res.practice && res.practice.best ? ai.map(i => res.practice.best[i]).filter(x => x != null) : [];
            if (pb.length >= 3) ref = Math.min.apply(null, pb) * 0.99;
            if (ref == null) ref = Math.round((fq.km || 5) / (fq.kmh || 205) * 3600 * 1000);
            const rnk = SIMM.quali(ai.map(i => fq.entries[i]), fq.seed || 'q', { wet: !!fq.wet });
            const idxOf = {}; ai.forEach(i => { idxOf[fq.entries[i].id] = i; });
            const step = ref * 0.0026; // ecart moyen entre deux voitures
            rnk.forEach((id, k) => { const i = idxOf[id]; if (i != null && best[i] == null) best[i] = Math.round(ref + k * step + ((k * 7919) % 13) * 3); });
            order.splice(0, order.length);
            Array.from({ length: n }, (_, i) => i).sort((a, b) => (best[a] == null ? 1e12 : best[a]) - (best[b] == null ? 1e12 : best[b]) || a - b).forEach(i => order.push(i));
            res.quali.synthetic = true;
          }
        }
      } catch (e) { /* */ }
    }
    if (s.type === 3) {
      const enTrop = laps.length < (s.laps || []).length ? new Set(s.laps.filter(l => !laps.includes(l)).map(l => l.car)) : new Set();
      const lapsTotal = (s.lapstotal && s.lapstotal.length ? s.lapstotal : lapCount).slice(0, n).map((v, i) => enTrop.has(i) ? lapCount[i] : v);
      const raceLaps = s.lapsCount || 0;
      let order = (s.raceResult && s.raceResult.length ? s.raceResult : Array.from({ length: n }, (_, i) => i)).filter(i => i < n);
      for (let i = 0; i < n; i++) if (!order.includes(i)) order.push(i);
      // tri de securite : tours puis temps total
      order = order.slice().sort((a, b) => (lapsTotal[b] - lapsTotal[a]) || ((total[a] || 1e12) - (total[b] || 1e12)) || (order.indexOf(a) - order.indexOf(b)));
      let leaderLaps = Math.max(0, ...lapsTotal);
      let completed = raceLaps > 0 ? leaderLaps >= raceLaps : leaderLaps > 0;
      // AC n'a parfois enregistre aucun tour de course (lapstotal a 0 pour tout le monde) alors que l'ordre d'arrivee est la :
      // on classe d'apres cet ordre (arrivee complete, sans detail des tours) au lieu de mettre tout le monde en abandon
      // ... sauf si l'appli Strategie IA tournait : elle note chaque tour, donc aucun tour = course pas courue (« passer la seance »)
      const orderOnly = !opts.recorder && leaderLaps === 0 && !!(s.raceResult && s.raceResult.length >= 2) && raceLaps > 0 && !laps.some(l => l.car != null && l.time > 0 && s.type === 3);
      if (orderOnly) { for (let i = 0; i < n; i++) lapsTotal[i] = raceLaps; leaderLaps = raceLaps; completed = true; }
      // Penalites F1 Edition (joueur) : 3 infractions toleres (tours invalides par AC), +10 s au temps final a la 4e, puis toutes les 4
      let penalty = null;
      const pc = opts.penaltyCar;
      if (pc != null && pc < n) {
        const tol = opts.tolerance != null ? opts.tolerance : 3, sec = opts.seconds || 10;
        // sorties de piste comptees en direct par l'appli (une par sortie) ; sinon, tours invalides d'AC
        const inf = out.f1eExits != null ? out.f1eExits : laps.filter(l => l.car === pc && l.time > 0 && l.cuts > 0).length;
        const count = Math.floor(inf / (tol + 1));
        let extra = 0;
        // contacts dont tu es responsable : 5 s (moyen) ou 10 s (gros)
        const faults = (out.f1eContacts || []).filter(c => c.fault);
        const contactSec = faults.reduce((a, c) => a + (c.sev === 2 ? (opts.contactBig || 10) : (opts.contactMid || 5)), 0);
        // pneus : au moins deux types de gommes seches en course (sauf pluie)
        let tyreSec = 0;
        const names = (out.f1eTyres || []).map(x => String(x).toLowerCase());
        const wet = names.some(x => /wet|inter|rain|pluie/.test(x) || x === 'i' || x === 'w');
        const mine = lapsTotal[pc] || 0;
        if (opts.tyreRule !== false && (out.f1eNcomp || 0) >= 2 && names.length === 1 && !wet && raceLaps >= 10 && mine >= raceLaps * 0.9 && mine >= Math.max(1, leaderLaps - 1)) tyreSec = opts.tyreSeconds || 30;
        const gridSec = out.f1eGrid || 0; // parti devant sa case apres le tour de formation
        const yellowSec = out.f1eYellow || 0; // drapeau jaune pas respecte
        // deja fait au stand ; la regle des pneus, jugee a l'arrivee, ne se fait jamais a l'arret
        const served = Math.min(out.f1eServed || 0, count * sec + contactSec + gridSec + yellowSec);
        extra = contactSec + tyreSec + gridSec + yellowSec - served;
        penalty = { car: pc, infractions: inf, tolerance: tol, count, seconds: count * sec + extra, exitSeconds: count * sec, contactSeconds: contactSec,
          contacts: faults.length, contactsAll: (out.f1eContacts || []).length, list: (out.f1eContacts || []).filter(c => c.other != null && (c.fault || c.bf)).map(c => ({ other: c.other, sev: c.sev, fault: !!c.fault, bf: !!c.bf })), tyreSeconds: tyreSec, gridSeconds: gridSec, yellowSeconds: yellowSec, servedSeconds: served, tyres: out.f1eTyres || null };
        if (penalty.seconds > 0 && total[pc] > 0 && !orderOnly) {
          total[pc] += penalty.seconds * 1000;
          const others = order.filter(i => i !== pc);
          let at = others.findIndex(i => (lapsTotal[i] < lapsTotal[pc]) || (lapsTotal[i] === lapsTotal[pc] && (total[i] || 1e12) > total[pc]));
          if (at < 0) at = others.length;
          others.splice(at, 0, pc);
          order = others;
        }
      }
      // contacts dont le bot est responsable : meme bareme (5 s / 10 s) sur son temps final
      const botPen = {};
      if (pc != null && !orderOnly) {
        // penalites des IA comptees en direct par l'appli (contacts, limites de piste) : prioritaires
        if (out.f1ePens) for (const [k, v] of Object.entries(out.f1ePens)) { const b = +k; if (b !== pc && b < n && total[b] > 0 && v > 0) botPen[b] = (botPen[b] || 0) + (+v); }
        else for (const c of (out.f1eContacts || [])) {
          if (!c.bf || c.other == null || c.other === pc || c.other >= n || !(total[c.other] > 0)) continue;
          const sec = c.sev === 2 ? (opts.contactBig || 10) : (opts.contactMid || 5);
          botPen[c.other] = (botPen[c.other] || 0) + sec;
        }
        for (const k of Object.keys(botPen)) {
          const b = +k; total[b] += botPen[k] * 1000;
          const others = order.filter(i => i !== b);
          let at = others.findIndex(i => (lapsTotal[i] < lapsTotal[b]) || (lapsTotal[i] === lapsTotal[b] && (total[i] || 1e12) > total[b]));
          if (at < 0) at = others.length;
          others.splice(at, 0, b);
          order = others;
        }
        if (penalty) penalty.botPenalties = botPen;
      }
      let fastest = null;
      for (let i = 0; i < n; i++) if (best[i] != null && (fastest == null || best[i] < best[fastest])) fastest = i;
      const rows = order.map((i, pos) => ({
        car: i, pos: pos + 1, laps: lapsTotal[i] || 0, time: total[i] || 0, best: best[i],
        dnf: leaderLaps > 0 ? (lapsTotal[i] || 0) < Math.ceil(leaderLaps * 0.9) : true,
      }));
      const lead = rows[0];
      for (const r of rows) {
        if (r === lead) { r.gap = ''; continue; }
        if (r.dnf) { r.gap = 'Abandon'; continue; }
        if (orderOnly) { r.gap = ''; continue; }
        const dl = lead.laps - r.laps;
        r.gap = dl > 0 ? '+' + dl + (dl > 1 ? ' tours' : ' tour') : '+' + ((r.time - lead.time) / 1000).toFixed(3);
      }
      // detail tour par tour (fiche de fin de course) : temps, pneus, position a chaque tour
      const lapTimes = Array.from({ length: n }, () => []);
      for (const l of laps) if (l.car != null && l.car < n && l.time > 0) lapTimes[l.car].push({ t: l.time, cut: l.cuts > 0, tyre: l.tyre || '', ns: !!l.ns });
      const cum = lapTimes.map(v => { let c = 0; return v.map(x => (c += x.t)); });
      const positions = Array.from({ length: n }, () => []);
      for (let k = 0; k < leaderLaps; k++) {
        const ranked = Array.from({ length: n }, (_, i) => i).sort((a, b) => {
          const la = Math.min(cum[a].length, k + 1), lb = Math.min(cum[b].length, k + 1);
          if (la !== lb) return lb - la;
          return (cum[a][la - 1] || 1e15) - (cum[b][lb - 1] || 1e15);
        });
        ranked.forEach((c, p) => { if (cum[c].length > k) positions[c].push(p + 1); });
      }
      res.race = { rows, raceLaps, leaderLaps, completed, fastest, started: leaderLaps > 0, pace, lapTimes, positions, penalty };
    }
  }
  return res;
}

function fmtTime(ms) {
  if (ms == null || ms <= 0) return '—';
  const m = Math.floor(ms / 60000), s = (ms % 60000) / 1000;
  return m + ':' + (s < 10 ? '0' : '') + s.toFixed(3);
}

module.exports = { isAcRunningAsync, launch, lancerReplay, debutReplay, finReplay, isRaceRunning, isAcRunning, readResults, parseResults, penaltyOpts, penaltyOf, findContentManager, raceUri, fmtTime, raceOutFile };
