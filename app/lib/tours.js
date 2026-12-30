'use strict';
// « Où je perds du temps » : lit les tours notes en jeu (lua/Gaby_Strategie_IA/trace.lua, un fichier par seance), les compare
// a un tour de reference et dit dans quels virages le temps se perd, et pourquoi.
const fs = require('fs');
const path = require('path');
const U = require('./util');

const KEEP = 60; // seances gardees dans le dossier du jeu
const med = a => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y), k = s.length >> 1; return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2; };
const usable = l => !!(l.valid && !l.pit && !l.sc);

// ---------- lecture ----------
// temps ecrits en ecarts d'un point a l'autre : on les cumule. Un fichier incomplet ou d'un autre format est ignore.
function readSession(file) {
  const d = U.readJson(file, null);
  if (!d || d.v !== 1 || !(d.n > 0) || !Array.isArray(d.laps)) return null;
  const ok = l => l && l.ms > 0 && ['t', 's', 'b', 'g'].every(k => Array.isArray(l[k]) && l[k].length === d.n + 1);
  const cum = l => { let c = 0; return Object.assign(l, { t: l.t.map(x => (c += x)) }); };
  d.laps = d.laps.filter(ok).map(cum);
  d.others = (d.others || []).filter(ok).map(cum);
  if (!d.laps.length || !Array.isArray(d.pos) || d.pos.length !== 2 * (d.n + 1)) return null;
  return d;
}
function bestLap(laps, wet) { return laps.filter(l => usable(l) && (wet == null || !!l.wet === wet)).sort((a, b) => a.ms - b.ms)[0] || null; }

// nom d'un virage dans data/sections.ini du circuit : numero (« Turn 10 », « T10 ») et/ou nom (meme lecture que direction.lua)
function parseTurn(txt) {
  txt = String(txt || '').trim();
  if (!txt || /^(sect[eo][ur]r?|s)\s*\d*$/i.test(txt)) return null;
  const m = txt.match(/^(?:turns?|virage|corner|curva|t)\s*(\d+)/i) || txt.match(/^(\d+)$/);
  if (!m) return { turn: null, name: txt };
  const rest = txt.slice(m[0].length).replace(/^[\s\-:,.(]+/, '').replace(/[\s)]+$/, '');
  return { turn: +m[1], name: rest.length >= 3 && !/^[\d\s\-/]+$/.test(rest) ? rest : null };
}
function readTurns(acRoot, track, layout) {
  const out = [];
  try {
    const b = fs.readFileSync(path.join(acRoot, 'content', 'tracks', track, layout || '', 'data', 'sections.ini')), u = b.toString('utf8');
    const ini = U.parseIni(u.includes('\uFFFD') ? b.toString('latin1') : u) || {}; // les deux ecritures existent : « Würth » se lisait « WÃ¼rth »
    for (const s of Object.values(ini)) {
      const t = s && parseTurn(s.TEXT), a = parseFloat(s && s.IN), b = parseFloat(s && s.OUT);
      if (t && isFinite(a) && isFinite(b)) out.push(Object.assign(t, { in: a, out: b }));
    }
  } catch (e) { /* circuit sans noms de virages */ }
  return out;
}

// ---------- virages ----------
// un virage = un creux de vitesse d'au moins 12 km/h ; sa zone va du freinage jusqu'au freinage suivant
function findCorners(lap, d, turns) {
  const n = d.n, step = d.len / n, v = lap.s.map((x, k) => { let s = 0, c = 0; for (let j = Math.max(0, k - 2); j <= Math.min(n, k + 2); j++) { s += lap.s[j]; c++; } return s / c; });
  const mins = [];
  let hi = 0, lo = null; // dernier sommet, creux en cours
  for (let k = 1; k <= n; k++) {
    if (lo == null) { if (v[k] > v[hi]) hi = k; else if (v[k] < v[hi] - 12) lo = k; }
    else if (v[k] < v[lo]) lo = k;
    else if (v[k] > v[lo] + 12) { mins.push({ peak: hi, apex: lo }); hi = k; lo = null; }
  }
  if (lo != null && lo < n - 2) mins.push({ peak: hi, apex: lo }); // virage juste avant la ligne
  const near = Math.round(80 / step); // le pilote qui freine tot perd deja avant le sommet de vitesse de la reference
  let out = mins.map((m, i) => ({ from: i ? Math.max(Math.round((mins[i - 1].apex + m.peak) / 2), m.peak - near) : 0, apex: m.apex }));
  // plusieurs creux dans le meme virage nomme : un seul virage
  const nameAt = k => {
    const s = k / n, r = 200 / d.len;
    const dist = t => { const len = (t.out - t.in + 1) % 1, off = (s - t.in + 1) % 1; return off <= len ? 0 : Math.min(off - len, 1 - off); };
    return turns.map(t => ({ t, d: dist(t) })).filter(x => x.d <= r).sort((a, b) => a.d - b.d).map(x => x.t)[0] || null;
  };
  out.forEach(c => { c.turn = nameAt(c.apex); });
  out = out.filter((c, i) => { const p = out[i - 1]; return !(p && c.turn && p.turn === c.turn); });
  return out.map((c, i) => ({ id: i + 1, from: c.from, apex: c.apex, to: i + 1 < out.length ? out[i + 1].from : n,
    label: c.turn ? (c.turn.turn != null ? 'Virage ' + c.turn.turn : c.turn.name) : 'Repère ' + (i + 1),
    name: c.turn && c.turn.turn != null ? c.turn.name : null, no: c.turn && c.turn.turn != null ? c.turn.turn : i + 1 }));
}

// tour habituel : mediane des tours propres, point par point
function typical(laps, n) {
  const mid = k => key => Math.round(med(laps.map(l => l[key][k])));
  const o = { t: [0], s: [], b: [], g: [] };
  for (let k = 0; k <= n; k++) { const m = mid(k); o.s.push(m('s')); o.b.push(m('b')); o.g.push(m('g')); if (k) o.t.push(o.t[k - 1] + med(laps.map(l => l.t[k] - l.t[k - 1]))); }
  o.ms = Math.round(o.t[n]);
  return o;
}

// ---------- pourquoi ----------
// position (en points, fractionnaire) ou la valeur passe le seuil entre a et b
function cross(arr, a, b, lim) {
  for (let k = a; k <= b; k++) if (arr[k] >= lim) return k > a && arr[k - 1] < lim ? k - 1 + (lim - arr[k - 1]) / (arr[k] - arr[k - 1]) : k;
  return null;
}
// debut du freinage de ce virage : on remonte depuis le point le plus lent (un petit coup de frein plus tot dans la ligne droite ne compte pas)
function brakeStart(b, from, apex) {
  let k = apex; while (k > from && b[k] < 15) k--;
  if (b[k] < 15) return null;
  let start = k;
  for (let gap = 0; k > from && gap < 3; k--) { if (b[k - 1] >= 15) { start = k - 1; gap = 0; } else gap++; }
  return start > from && b[start - 1] < 15 ? start - 1 + (15 - b[start - 1]) / (b[start] - b[start - 1]) : start;
}
function measure(l, c) {
  let apex = c.apex;
  for (let k = c.from; k <= c.to; k++) if (l.s[k] < l.s[apex]) apex = k;
  return { min: l.s[apex], apex, brake: brakeStart(l.b, c.from, apex), gas: cross(l.g, apex, c.to, 90), exit: l.s[c.to] };
}
function explain(me, ref, c, step, who) {
  const a = measure(me, c), b = measure(ref, c), at = (l, x, y) => l.t[y] - l.t[x];
  const cut = Math.max(c.from + 1, Math.min(c.to - 1, b.apex));
  const entry = at(me, c.from, cut) - at(ref, c.from, cut), out = at(me, cut, c.to) - at(ref, cut, c.to);
  const m = x => Math.round(x * step), dBrake = a.brake != null && b.brake != null ? m(b.brake - a.brake) : null; // + : tu freines plus tot
  const dGas = a.gas != null && b.gas != null ? m(a.gas - b.gas) : null, dMin = Math.round(b.min - a.min);
  const r = { entry: Math.round(entry), exit: Math.round(out), min: Math.round(a.min), refMin: Math.round(b.min), brake: dBrake, gas: dGas, tip: '' };
  if (entry + out < 30) return r;
  // plein gaz tous les deux et sortie a la meme vitesse : le temps part en ligne droite, pas dans le virage
  const full = Math.ceil(Math.max(a.gas != null ? a.gas : c.to, b.gas != null ? b.gas : c.to));
  const straight = full < c.to ? at(me, full, c.to) - at(ref, full, c.to) : 0;
  if (straight > (entry + out) * 0.6 && ref.s[full] - me.s[full] < 4) r.tip = 'Tu perds en ligne droite, pas dans le virage : aspiration, DRS, batterie ou appui, rien à corriger au volant.';
  else if (entry >= out) {
    if (dBrake >= 8) r.tip = 'Tu freines ' + dBrake + ' m plus tôt que ' + who + '. Repousse ton freinage petit à petit.';
    else if (dBrake <= -8 && dMin >= 3) r.tip = 'Tu freines ' + -dBrake + ' m plus tard, mais tu passes ' + dMin + ' km/h moins vite. Freine un peu plus tôt et garde de la vitesse.';
    else if (m(b.apex - a.apex) >= 15) r.tip = 'Tu es au plus lent ' + m(b.apex - a.apex) + ' m trop tôt : tu ralentis trop avant le virage. Relâche les freins plus progressivement.';
    else if (ref.s[c.from] - me.s[c.from] >= 4 && dMin < 3) r.tip = 'Tu arrives déjà moins vite : la perte vient de la sortie du virage d\'avant.';
    else if (dMin >= 3) r.tip = 'Tu passes ' + dMin + ' km/h moins vite au plus lent du virage. Relâche les freins plus progressivement.';
    else r.tip = 'Tu perds au freinage : appuie plus fort dès le début, puis relâche en tournant.';
  } else if (dGas >= 8) r.tip = 'Tu remets plein gaz ' + dGas + ' m plus tard que ' + who + '. Redresse le volant plus tôt pour accélérer plus tôt.';
  else if (dMin >= 3) r.tip = 'Tu passes ' + dMin + ' km/h moins vite et tu le paies jusqu\'au virage suivant. Garde plus de vitesse au milieu.';
  else r.tip = 'Tu perds à la réaccélération : dose mieux les gaz et utilise toute la largeur en sortie.';
  return r;
}

// « deux dixièmes », comme a la radio
const NUM = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf'];
function spoken(ms) {
  const c = Math.round(ms / 10);
  if (c < 10) return Math.max(1, c) === 1 ? 'un centième' : NUM[c] + ' centièmes';
  const d = Math.round(ms / 100), s = Math.floor(d / 10), r = d % 10;
  if (!s) return NUM[r] + ' dixième' + (r > 1 ? 's' : '');
  return (s === 1 ? 'une seconde' : (s < 10 ? NUM[s] : s) + ' secondes') + (r ? ' et ' + NUM[r] + ' dixième' + (r > 1 ? 's' : '') : '');
}
function speech(A) {
  if (A.same) return 'C\'est ton meilleur tour : compare-le à quelqu\'un d\'autre, ou regarde tes autres tours.';
  if (!A.ref) return 'Il me faut au moins deux tours propres pour comparer. Refais quelques tours et on regarde ça ensemble.';
  const top = A.top.map(id => A.corners.find(c => c.id === id)), out = [];
  const who = A.ref.short;
  if (A.total > 15) out.push('Il te manque ' + spoken(A.total) + ' sur ' + who + '.');
  else if (A.total < -15) out.push('Tu es ' + spoken(-A.total) + ' devant ' + who + ', beau travail.');
  else out.push('Tu tournes dans le même temps que ' + who + '.');
  if (!top.length) { out.push('Aucun virage ne sort du lot, continue comme ça.'); return out.join(' '); }
  out.push(top.length === 1 ? 'Un virage à travailler.' : NUM[top.length].replace(/^./, x => x.toUpperCase()) + ' virages à travailler.');
  for (const c of top) out.push(c.label + (c.name ? ', ' + c.name : '') + ' : ' + spoken(c.loss) + '. ' + c.tip);
  return out.join(' ');
}

// ---------- analyse ----------
// record : { ms, wet, when, lap, pos } meilleur tour garde pour ce circuit et cette voiture (ou null)
function analyse(d, o) {
  const step = d.len / d.n, rec = (o.records || []).filter(r => r && r.lap && r.lap.t.length === d.n + 1);
  const wetN = d.laps.filter(l => l.wet).length;
  const pick = +o.lap > 0 ? d.laps.find(l => l.lap === +o.lap) : null;
  const wet = pick ? !!pick.wet : wetN > d.laps.length / 2; // on ne compare jamais un tour sous la pluie a un tour sur le sec
  const best = bestLap(d.laps, wet);
  const clean = best ? d.laps.filter(l => usable(l) && !!l.wet === wet && l.ms <= best.ms * 1.05) : [];
  const record = rec.find(r => !!r.wet === wet) || null;
  // references possibles
  const refs = [], others = d.others.filter(x => !!x.wet === wet), mate = others.find(x => x.mate), fast = others.slice().sort((a, b) => a.ms - b.ms)[0];
  const last = n => String(n || '').trim().split(/\s+/).pop();
  if (mate) refs.push({ id: 'mate', label: 'Coéquipier', who: mate.name, short: last(mate.name), ms: mate.ms, lap: mate });
  if (fast && fast !== mate) refs.push({ id: 'fast', label: 'Plus rapide', who: fast.name, short: last(fast.name), ms: fast.ms, lap: fast });
  const own = record && (!best || record.ms <= best.ms) ? record : best && { ms: best.ms, when: d.when, lap: best };
  if (own) refs.push({ id: 'record', label: 'Mon meilleur tour', who: 'ton meilleur tour', short: 'ton meilleur tour', ms: own.ms, when: own.when, lap: own.lap });
  // ton tour : le meilleur, sinon le tour habituel quand on compare a ce meme meilleur tour
  let ref = refs.find(r => r.id === o.ref) || (best && refs.find(r => r.id !== 'record' && r.ms < best.ms)) || refs.find(r => r.id === 'record') || null;
  const isBest = !!(best && ref && ref.id === 'record' && ref.ms === best.ms);
  const canAvg = clean.length >= 3;
  let lap = pick, kind = pick ? 'lap' : o.lap === 'avg' && canAvg ? 'avg' : o.lap === 'best' && best ? 'best' : isBest ? (canAvg ? 'avg' : clean.length === 2 ? 'lap' : 'best') : best ? 'best' : 'lap';
  if (kind === 'avg') lap = typical(clean, d.n); else if (kind === 'best') lap = best; else if (!lap) lap = clean.find(l => l !== best) || d.laps[d.laps.length - 1];
  const same = !!(ref && isBest && lap === best); // le comparer a lui-meme ne dit rien
  if (same) ref = null;
  const shape = own ? own.lap : lap;
  const A = { lap: { kind, n: lap.lap || null, ms: lap.ms }, wet, canAvg, laps: d.laps.map(l => ({ n: l.lap, ms: l.ms, ok: usable(l), why: l.pit ? 'stand' : l.sc ? 'drapeau ou VSC' : !l.valid ? 'piste coupée' : '', wet: !!l.wet, tyre: l.tyre || '', best: l === best })),
    refs: refs.map(({ lap: _, ...r }) => r), ref: null, total: 0, corners: [], top: [], len: d.len, n: d.n, pos: d.pos, me: { s: lap.s, b: lap.b, g: lap.g } };
  const corners = findCorners(shape, d, o.turns || []);
  if (ref) {
    const { lap: R, ...info } = ref;
    A.ref = info;
    A.delta = lap.t.map((t, k) => Math.round(t - R.t[k]));
    A.total = lap.ms - R.ms;
    A.them = { s: R.s, b: R.b, g: R.g };
    const loss = (l, c) => (l.t[c.to] - l.t[c.from]) - (R.t[c.to] - R.t[c.from]);
    A.corners = corners.map(c => Object.assign({}, c, { loss: Math.round(loss(lap, c)), often: clean.filter(l => loss(l, c) > 30).length, of: clean.length }, explain(lap, R, c, step, ref.short)));
    // a travailler : les plus grosses pertes, au moins 5 centiemes, trois au plus ; pas les lignes droites
    A.top = A.corners.filter(c => c.loss >= 50 && !/ligne droite/.test(c.tip)).sort((a, b) => b.loss - a.loss).slice(0, 3).map(c => c.id);
  } else A.corners = corners.map(c => Object.assign({}, c, { loss: 0, tip: '' }));
  // tour ideal : ton meilleur passage dans chaque virage
  if (clean.length >= 2 && corners.length) A.ideal = Math.round(corners.reduce((s, c) => s + Math.min(...clean.map(l => l.t[c.to] - l.t[c.from])), 0));
  A.same = same && clean.length > 1;
  A.speech = speech(A);
  return A;
}

// ---------- seances gardees ----------
module.exports = function (getAcRoot, DATA) {
  const dir = () => path.join(getAcRoot() || '', 'apps', 'lua', 'Gaby_Strategie_IA', 'data', 'tours');
  const own = path.join(DATA, 'tours'), indexFile = path.join(own, 'index.json');
  const recFile = d => path.join(own, 'record_' + U.slug([d.track, d.layout, d.car, d.n].join('_')) + '.json');
  let last = null; // derniere seance lue : l'ecran la redemande a chaque choix

  // repere les nouvelles seances, garde le meilleur tour par circuit et voiture, oublie les plus vieilles
  function refresh() {
    let files = [];
    try { files = fs.readdirSync(dir()).filter(f => /^\d+_\d+\.json$/.test(f)); } catch (e) { return {}; }
    const idx = U.readJson(indexFile, {}) || {};
    let changed = false;
    files.sort((a, b) => parseInt(b, 10) - parseInt(a, 10));
    for (const f of files.splice(KEEP)) { try { fs.unlinkSync(path.join(dir(), f)); } catch (e) { /* */ } }
    for (const f of files) {
      const id = f.replace('.json', '');
      let st; try { st = fs.statSync(path.join(dir(), f)); } catch (e) { continue; }
      const key = st.mtimeMs + ':' + st.size;
      if (idx[id] && idx[id].key === key) continue;
      const d = readSession(path.join(dir(), f));
      if (!d) continue; // en cours d'ecriture : au prochain passage
      const recs = U.readJson(recFile(d), {}) || {};
      for (const wet of [false, true]) {
        const b = bestLap(d.laps, wet), k = wet ? 'wet' : 'dry';
        if (b && (!recs[k] || b.ms < recs[k].ms)) { recs[k] = { ms: b.ms, wet, when: d.when, lap: b }; fs.mkdirSync(own, { recursive: true }); U.writeJson(recFile(d), recs); }
      }
      const best = bestLap(d.laps);
      idx[id] = { key, id, when: d.when, at: st.mtimeMs, type: d.type, track: d.track, layout: d.layout || '', car: d.car, mode: d.mode, cat: d.cat, laps: d.laps.length, clean: d.laps.filter(usable).length, best: best ? best.ms : null, splits: Array.isArray(d.splits) ? d.splits.filter(x => x > 0.001 && x < 0.999) : undefined };
      changed = true;
    }
    for (const id of Object.keys(idx)) if (!files.includes(id + '.json')) { delete idx[id]; changed = true; }
    if (changed) { fs.mkdirSync(own, { recursive: true }); U.writeJson(indexFile, idx); }
    return idx;
  }
  const list = () => Object.values(refresh()).sort((a, b) => b.when - a.when).map(({ key, ...x }) => x);

  function get(id, o) {
    const s = refresh()[id];
    if (!s) return null;
    if (!last || last.id !== id || last.key !== s.key) {
      const d = readSession(path.join(dir(), id + '.json'));
      if (!d) return null;
      last = { id, key: s.key, d, turns: readTurns(getAcRoot(), d.track, d.layout) };
    }
    const recs = U.readJson(recFile(last.d), {}) || {};
    const { key, ...info } = s;
    return Object.assign({ session: info }, analyse(last.d, Object.assign({ turns: last.turns, records: Object.values(recs) }, o)));
  }
  return { list, get };
};
Object.assign(module.exports, { analyse, findCorners, parseTurn, readTurns, spoken, readSession });
