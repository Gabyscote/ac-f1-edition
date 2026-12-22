'use strict';
// « Où je perds du temps » : le tracé coloré virage par virage, comparé à ton meilleur tour, à ton coéquipier ou au plus rapide.

const TP = { tab: 'map', id: null, lap: '', ref: '', sel: null, D: null, list: [], page: 0, lpage: 0, spage: 0 };
const TP_TYPES = { practice: 'Essais', quali: 'Qualifications', race: 'Course', hotlap: 'Contre-la-montre' };
const TP_LOSS = '#ff4d3d', TP_GAIN = '#3d9bff', TP_REF = '#e0a030';
// « +0,214 » : temps perdu ; « −0,050 » : temps gagné
const tpGap = (ms, d) => { const t = (Math.abs(ms) / 1000).toFixed(d == null ? 2 : d); return (+t === 0 ? '' : ms > 0 ? '+' : '−') + t.replace('.', ','); };
const tpWhen = s => new Date(s.when * 1000).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const tpName = c => c.label + (c.name ? ' · ' + c.name : '');
const tpSvg = (tag, a, ...kids) => { const el = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(a || {})) if (v != null) el.setAttribute(k, v); el.append(...kids.filter(x => x != null)); return el; };

async function renderLostTime(id) {
  crumbs('Accueil', 'Où je perds du temps');
  TP.list = (await API.get('/tours')).sessions;
  const s = TP.list.find(x => x.id === id) || TP.list.find(x => x.clean > 1) || TP.list[0];
  if (!s) return fullPage({ title: 'Où je perds du temps', sub: 'Le tracé du circuit coloré virage par virage, et les virages à travailler.' },
    emptyBox('Aucun tour enregistré pour l\'instant.', 'Fais quelques tours avec AC Paddock, en course, en essais ou en contre-la-montre. Ta séance apparaîtra ici dès que tu quittes le jeu.', 'Partir en contre-la-montre', '#/contre-la-montre'));
  if (TP.id !== s.id) Object.assign(TP, { id: s.id, lap: '', ref: '', sel: null, tab: 'map' });
  await tpLoad();
}
async function tpLoad() {
  TP.D = await API.get('/tours/' + TP.id + '?lap=' + encodeURIComponent(TP.lap) + '&ref=' + encodeURIComponent(TP.ref));
  if (TP.sel && !TP.D.corners.some(c => c.id === TP.sel)) TP.sel = null;
  tpDraw();
}
const tpPick = o => safe(async () => { FX.play('select'); Object.assign(TP, o); await tpLoad(); });

function tpDraw() {
  const D = TP.D, s = D.session;
  const lapOpts = [D.canAvg ? ['avg', 'Mon tour habituel'] : null, D.laps.some(l => l.best) ? ['best', 'Mon meilleur tour'] : null].concat(D.laps.map(l => [String(l.n), 'Tour ' + l.n + ' · ' + fmtT(l.ms) + (l.why ? ' · ' + l.why : '')])).filter(Boolean);
  const tools = [
    h('label', { class: 'tp-f' }, h('span', null, 'Mon tour'), selectEl(lapOpts, D.lap.kind === 'lap' ? String(D.lap.n) : D.lap.kind, v => tpPick({ lap: v }))),
    D.refs.length ? h('label', { class: 'tp-f' }, h('span', null, 'Comparé à'), selectEl(D.refs.map(r => [r.id, (r.id === 'record' ? r.label : r.short + (r.id === 'mate' ? ' (coéquipier)' : ' (le plus rapide)')) + ' · ' + fmtT(r.ms)]), D.ref ? D.ref.id : 'record', v => tpPick({ ref: v }))) : null];
  fullPage({ title: 'Où je perds du temps', sub: [s.trackName, s.carName, TP_TYPES[s.type] || 'Séance', tpWhen(s), D.wet ? 'piste mouillée' : ''].filter(Boolean).join(' · '), tools, st: TP, redraw: tpDraw,
    tabs: [['map', 'À travailler'], ['all', 'Tous les virages'], ['laps', 'Mes tours'], ['list', 'Mes séances']] },
  tab => tab === 'all' ? tpAll(D) : tab === 'laps' ? tpLaps(D) : tab === 'list' ? tpSessions() : tpMain(D));
}

// ------------------------------------------------------------------ le tracé et les virages à travailler
function tpMain(D) {
  const map = h('div', { class: 'tp-map' }), chart = h('div', { class: 'tp-chart' });
  const title = h('h3'), legend = h('div', { class: 'tp-leg' });
  const cards = h('div', { class: 'tp-cards' });
  const dot = { map: null };
  const select = id => { TP.sel = TP.sel === id ? null : id; FX.play('select'); paint(); };
  const paint = () => {
    if (!map.isConnected) return;
    tpMap(map, D, select, dot);
    const c = D.corners.find(x => x.id === TP.sel);
    title.textContent = c ? 'Vitesse · ' + tpName(c) : 'Écart au fil du tour';
    legend.replaceChildren(...(c && D.ref ? [h('span', null, h('i', { style: { background: '#fff' } }), 'Toi'), h('span', null, h('i', { style: { background: TP_REF } }), D.ref.who)] : D.ref ? [h('span', { class: 'muted' }, 'Ça monte : tu perds. Ça descend : tu gagnes.')] : []));
    tpChart(chart, D, c, dot);
    cards.replaceChildren(...tpCards(D, select));
  };
  requestAnimationFrame(paint);
  if (TP.ro) TP.ro.disconnect();
  TP.ro = new ResizeObserver(() => { if (map.isConnected) requestAnimationFrame(paint); else TP.ro.disconnect(); });
  TP.ro.observe(map);
  const say = h('button', { class: 'btn sm', onclick: () => safe(async () => {
    say.disabled = true;
    const a = new Audio('/api/tours/' + TP.id + '/voix?lap=' + encodeURIComponent(TP.lap) + '&ref=' + encodeURIComponent(TP.ref) + '&t=' + Date.now());
    a.onplaying = a.onended = () => { say.disabled = false; };
    a.onerror = () => { say.disabled = false; toast('Voix de l\'ingénieur indisponible (Internet ?)'); };
    await a.play().catch(() => { /* onerror previent deja */ });
  }) }, icon('sound', 16), ' Écouter');
  return h('div', { class: 'tp', 'data-nopage': '' },
    h('div', { class: 'tp-left' }, map, h('div', { class: 'tp-ch' }, h('div', { class: 'tp-ct' }, title, legend), chart)),
    h('div', { class: 'tp-right' },
      h('div', { class: 'tp-tot' },
        h('div', null, h('span', null, D.lap.kind === 'avg' ? 'Tour habituel' : D.lap.kind === 'best' ? 'Meilleur tour' : 'Tour ' + D.lap.n), h('b', null, fmtT(D.lap.ms))),
        D.ref ? h('div', null, h('span', null, 'Écart'), h('b', { style: { color: D.total > 0 ? TP_LOSS : TP_GAIN } }, tpGap(D.total, 3))) : null,
        D.ideal ? h('div', { title: 'Tes meilleurs passages de la séance, virage par virage, mis bout à bout' }, h('span', null, 'Tour idéal'), h('b', null, fmtT(D.ideal))) : null),
      h('div', { class: 'tp-eng' }, h('div', { class: 'row' }, h('h3', { class: 'grow' }, 'L\'ingénieur'), say), h('p', null, D.speech.split(/(?<=à travailler\.) /)[0])),
      cards));
}
function tpCards(D, select) {
  const card = c => h('button', { class: 'tp-card' + (TP.sel === c.id ? ' on' : ''), onclick: () => select(c.id) },
    h('i', { class: 'tp-no' }, c.no), h('div', { class: 'grow' }, h('div', { class: 'row' }, h('b', { class: 'grow' }, tpName(c)), h('b', { class: 'tp-ls', style: { color: c.loss > 0 ? TP_LOSS : TP_GAIN } }, tpGap(c.loss))),
      h('p', null, c.tip || (c.loss > 0 ? 'Rien de net à corriger ici.' : 'Tu es au moins aussi rapide ici.')), c.of > 2 && c.loss > 0 ? h('small', null, c.often === c.of ? 'À chaque tour' : c.often + ' tour' + (c.often > 1 ? 's' : '') + ' sur ' + c.of) : null));
  const top = D.top.map(id => D.corners.find(c => c.id === id)), sel = D.corners.find(c => c.id === TP.sel);
  return (sel && D.ref && !top.includes(sel) ? top.slice(0, 2).concat(sel) : top).map(card);
}

// couleur d'un bout de piste : gris = pareil, rouge = tu perds, bleu = tu gagnes
function tpColor(x) {
  const mix = (a, b, t) => '#' + [0, 1, 2].map(i => Math.round(parseInt(a.substr(1 + 2 * i, 2), 16) * (1 - t) + parseInt(b.substr(1 + 2 * i, 2), 16) * t).toString(16).padStart(2, '0')).join('');
  const t = Math.min(1, Math.abs(x));
  return t < 0.12 ? '#6b7180' : mix('#6b7180', x > 0 ? TP_LOSS : TP_GAIN, t);
}
function tpMap(box, D, select, dot) {
  const W = box.clientWidth, H = box.clientHeight, n = D.n, P = D.pos;
  if (W < 50 || H < 50) return;
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (let k = 0; k <= n; k++) { x0 = Math.min(x0, P[2 * k]); x1 = Math.max(x1, P[2 * k]); y0 = Math.min(y0, P[2 * k + 1]); y1 = Math.max(y1, P[2 * k + 1]); }
  const pad = 42, foot = 22, z = Math.min((W - 2 * pad) / Math.max(1, x1 - x0), (H - 2 * pad - foot) / Math.max(1, y1 - y0));
  const ox = (W - (x1 - x0) * z) / 2, oy = (H - foot - (y1 - y0) * z) / 2;
  const at = k => { k = Math.max(0, Math.min(n, k)); return [ox + (P[2 * k] - x0) * z, oy + (P[2 * k + 1] - y0) * z]; };
  const line = (a, b) => { let s = ''; for (let k = a; k <= b; k++) { const p = at(k); s += (s ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); } return s; };
  const svg = tpSvg('svg', { width: W, height: H });
  svg.append(tpSvg('path', { d: line(0, n) + 'Z', fill: 'none', stroke: 'rgba(0,0,0,.55)', 'stroke-width': 17, 'stroke-linejoin': 'round' }));
  const sel = D.corners.find(c => c.id === TP.sel);
  if (sel) svg.append(tpSvg('path', { d: line(sel.from, sel.to), fill: 'none', stroke: '#fff', 'stroke-width': 17, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  // temps perdu par metre, lisse sur une soixantaine de metres ; couleur pleine a 1 ms par metre
  const w = Math.max(1, Math.round(30 / (D.len / n))), rate = k => { const a = Math.max(0, k - w), b = Math.min(n, k + w); return (D.delta[b] - D.delta[a]) / ((b - a) * D.len / n); };
  let from = 0, col = null;
  const put = (a, b, c) => svg.append(tpSvg('path', { d: line(a, b), fill: 'none', stroke: c, 'stroke-width': 9, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  for (let k = 0; k < n; k++) { const c = D.ref ? tpColor(Math.round(rate(k) * 8) / 8) : '#6b7180'; if (c !== col) { if (col) put(from, k, col); from = k; col = c; } }
  put(from, n, col);
  // ligne de depart
  { const [ax, ay] = at(0), [bx, by] = at(2), L = Math.hypot(bx - ax, by - ay) || 1, nx = -(by - ay) / L * 11, ny = (bx - ax) / L * 11; svg.append(tpSvg('line', { x1: ax - nx, y1: ay - ny, x2: ax + nx, y2: ay + ny, stroke: '#fff', 'stroke-width': 3 })); }
  // numeros, du cote exterieur du virage ; les virages a travailler en grand avec leur perte
  const marks = [], fit = (x, y, r) => [Math.max(r, Math.min(W - r, x)), Math.max(r, Math.min(H - r, y))];
  for (const c of D.corners.slice().sort((a, b) => D.top.includes(b.id) - D.top.includes(a.id))) {
    const big = D.top.includes(c.id), [x, y] = at(c.apex), a = at(c.apex - 5), b = at(c.apex + 5);
    let dx = 2 * x - a[0] - b[0], dy = 2 * y - a[1] - b[1]; const L = Math.hypot(dx, dy);
    if (L < 0.3) { dx = -(b[1] - a[1]); dy = b[0] - a[0]; } const M = Math.hypot(dx, dy) || 1, far = big ? 30 : 22, r = big ? 15 : 9;
    let p = fit(x + dx / M * far, y + dy / M * far, r + 2);
    const hit = q => marks.some(m => Math.hypot(m[0] - q[0], m[1] - q[1]) < m[2] + r + 2);
    if (hit(p)) { p = fit(x - dx / M * far, y - dy / M * far, r + 2); if (hit(p) && !big) continue; }
    marks.push([p[0], p[1], r]);
    const g = tpSvg('g', { class: 'tp-m' + (big ? ' big' : '') + (TP.sel === c.id ? ' on' : '') }, tpSvg('circle', { cx: p[0], cy: p[1], r: r + 6, fill: 'transparent' }), tpSvg('circle', { cx: p[0], cy: p[1], r }), tpSvg('text', { x: p[0], y: p[1] + (big ? 5 : 3.5), 'text-anchor': 'middle' }, String(c.no)));
    if (big) { const left = p[0] > W - 80; g.append(tpSvg('text', { class: 'tp-ml', x: p[0] + (left ? -21 : 21), y: p[1] + 5, 'text-anchor': left ? 'end' : 'start' }, tpGap(c.loss))); }
    g.append(tpSvg('title', {}, tpName(c) + (D.ref ? ' : ' + tpGap(c.loss) + ' s' : '')));
    g.addEventListener('click', () => select(c.id));
    svg.append(g);
  }
  const me = tpSvg('circle', { r: 7, fill: '#fff', stroke: '#0b0c10', 'stroke-width': 2, visibility: 'hidden' });
  svg.append(me);
  dot.map = k => { if (k == null) return me.setAttribute('visibility', 'hidden'); const p = at(k); me.setAttribute('cx', p[0]); me.setAttribute('cy', p[1]); me.setAttribute('visibility', 'visible'); };
  box.replaceChildren(svg, D.ref ? h('div', { class: 'tp-key' }, h('span', null, h('i', { style: { background: TP_LOSS } }), 'Tu perds'), h('span', null, h('i', { style: { background: '#6b7180' } }), 'Pareil'), h('span', null, h('i', { style: { background: TP_GAIN } }), 'Tu gagnes')) : null);
}

// courbe : l'ecart sur tout le tour, ou les deux vitesses dans le virage choisi
function tpChart(box, D, c, dot) {
  const W = box.clientWidth, H = box.clientHeight;
  if (W < 50 || H < 40 || !D.ref) return box.replaceChildren();
  const a = c ? c.from : 0, b = c ? c.to : D.n, step = D.len / D.n;
  const sets = c ? [[D.them.s, TP_REF], [D.me.s, '#fff']] : [[D.delta.map(x => x / 1000), '#fff']];
  let lo = Infinity, hi = -Infinity;
  for (const [v] of sets) for (let k = a; k <= b; k++) { lo = Math.min(lo, v[k]); hi = Math.max(hi, v[k]); }
  if (!c) { lo = Math.min(lo, 0); hi = Math.max(hi, 0.1); }
  const L = 52, R = 14, T = 8, B = 20, x = k => L + (k - a) / (b - a) * (W - L - R), y = v => T + (hi - v) / Math.max(1e-6, hi - lo) * (H - T - B);
  const raw = (hi - lo) / 3, mag = Math.pow(10, Math.floor(Math.log10(raw))), tick = [1, 2, 5, 10].map(m => m * mag).find(m => m >= raw);
  const svg = tpSvg('svg', { width: W, height: H });
  if (!c) for (const id of D.top) { const q = D.corners.find(z => z.id === id); svg.append(tpSvg('rect', { x: x(q.from), y: T, width: x(q.to) - x(q.from), height: H - T - B, fill: TP_LOSS, opacity: .13 }), tpSvg('text', { x: (x(q.from) + x(q.to)) / 2, y: H - 5, 'text-anchor': 'middle' }, String(q.no))); }
  for (let v = Math.ceil(lo / tick) * tick; v <= hi + 1e-9; v += tick) svg.append(tpSvg('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: Math.abs(v) < 1e-9 && !c ? 'z' : 'g' }), tpSvg('text', { x: L - 8, y: y(v) + 4, 'text-anchor': 'end' }, c ? String(Math.round(v)) : Math.abs(v) < 1e-9 ? '0' : tpGap(v * 1000, tick < 0.1 ? 2 : 1)));
  if (c) svg.append(tpSvg('text', { x: L, y: H - 5 }, 'km/h'), tpSvg('text', { x: W - R, y: H - 5, 'text-anchor': 'end' }, Math.round((b - a) * step) + ' m'));
  for (const [v, col] of sets) { let d = ''; for (let k = a; k <= b; k++) d += (d ? 'L' : 'M') + x(k).toFixed(1) + ' ' + y(v[k]).toFixed(1); svg.append(tpSvg('path', { d, fill: 'none', stroke: col, 'stroke-width': 2, 'stroke-linejoin': 'round' })); }
  const cur = tpSvg('line', { y1: T, y2: H - B, class: 'cur', visibility: 'hidden' }), tip = h('div', { class: 'tp-tip', hidden: true });
  svg.append(cur);
  svg.addEventListener('pointermove', e => {
    const r = svg.getBoundingClientRect(), k = Math.max(a, Math.min(b, Math.round(a + ((e.clientX - r.left) / r.width * W - L) / (W - L - R) * (b - a))));
    cur.setAttribute('x1', x(k)); cur.setAttribute('x2', x(k)); cur.setAttribute('visibility', 'visible');
    const q = D.corners.find(z => k >= z.from && k <= z.to);
    tip.replaceChildren(h('b', null, tpGap(D.delta[k], 3) + ' s'), h('span', null, (q ? q.label + ' · ' : '') + 'toi ' + D.me.s[k] + ' km/h · ' + D.ref.short + ' ' + D.them.s[k] + ' km/h'));
    tip.hidden = false; tip.style.left = Math.max(0, Math.min(W - tip.offsetWidth, x(k) - tip.offsetWidth / 2)) + 'px';
    if (dot.map) dot.map(k);
  });
  svg.addEventListener('pointerleave', () => { cur.setAttribute('visibility', 'hidden'); tip.hidden = true; if (dot.map) dot.map(null); });
  box.replaceChildren(svg, tip);
}

// ------------------------------------------------------------------ les autres volets
function tpAll(D) {
  if (!D.ref) return emptyBox('Rien à comparer pour l\'instant.', D.speech);
  return [h('div', { class: 'tp-r head' }, ['Virage', 'Écart', 'Au freinage', 'En sortie', 'Ta vitesse mini', D.ref.short === D.ref.who ? 'Meilleur tour' : D.ref.short, 'Ce que j\'en pense'].map(x => h('span', null, x))),
    cpPaged(D.corners, c => h('button', { class: 'tp-r' + (D.top.includes(c.id) ? ' top' : ''), onclick: () => { TP.sel = c.id; TP.tab = 'map'; FX.play('select'); tpDraw(); } }, h('b', null, tpName(c)), h('b', { style: { color: c.loss > 30 ? TP_LOSS : c.loss < -30 ? TP_GAIN : null } }, tpGap(c.loss)),
      h('span', null, tpGap(c.entry)), h('span', null, tpGap(c.exit)), h('span', null, c.min + ' km/h'), h('span', null, c.refMin + ' km/h'), h('span', { class: 'muted' }, c.tip || '')), { state: TP, key: 'page', w: 1000, h: 44, cls: 'rows', count: n => n + ' virages' })];
}
function tpLaps(D) {
  const best = Math.min(...D.laps.filter(l => l.ok).map(l => l.ms));
  return cpPaged(D.laps, l => h('button', { class: 'tp-r laps', onclick: () => tpPick({ lap: String(l.n), tab: 'map' }) }, h('b', null, 'Tour ' + l.n), h('b', null, fmtT(l.ms)), h('span', { class: 'muted' }, l.best ? 'Meilleur tour' : isFinite(best) ? tpGap(l.ms - best, 3) : ''), h('span', null, l.tyre), h('span', { class: 'muted' }, [l.why, l.wet ? 'piste mouillée' : ''].filter(Boolean).join(' · '))),
    { state: TP, key: 'lpage', w: 460, h: 44, cls: 'rows', count: n => n + ' tour' + (n > 1 ? 's' : '') });
}
function tpSessions() {
  return cpPaged(TP.list, s => h('button', { class: 'tp-r sess' + (s.id === TP.id ? ' top' : ''), onclick: () => { if (s.id === TP.id) { TP.tab = 'map'; tpDraw(); } else go('#/temps-perdu/' + s.id); } }, h('b', null, s.trackName), h('span', null, TP_TYPES[s.type] || 'Séance'), h('span', { class: 'muted' }, s.carName), h('span', null, s.laps + ' tour' + (s.laps > 1 ? 's' : '')), h('b', null, fmtT(s.best)), h('span', { class: 'muted' }, tpWhen(s))),
    { state: TP, key: 'spage', w: 1000, h: 44, cls: 'rows', count: n => n + ' séance' + (n > 1 ? 's' : '') });
}

// ------------------------------------------------------------------ resume dans la fenetre de fin de seance
// se remplit tout seul si l'appli en jeu a note des tours depuis le lancement ; sinon rien ne s'affiche
// la fenetre des resultats se redessine toutes les 2 s : on lui rend le meme bloc
function lostTimeCard(since) {
  if (TP.mini && TP.mini.since === since && !TP.mini.box.hidden) return TP.mini.box;
  const box = h('div', { class: 'tp-mini', hidden: true });
  TP.mini = { since, box };
  API.get('/tours/derniere?since=' + (since || 0)).then(r => {
    if (!r.session || !r.ref) return;
    box.append(h('div', { class: 'grow' }, h('h3', null, 'Où tu perds du temps'), r.top.length ? h('div', { class: 'tp-ml3' }, r.top.map(c => h('div', null, h('b', null, tpName(c)), h('b', { style: { color: TP_LOSS } }, tpGap(c.loss)), h('span', null, c.tip)))) : h('p', { class: 'muted' }, 'Aucun virage ne sort du lot face à ' + r.ref.who + '.')),
      h('button', { class: 'btn', onclick: () => go('#/temps-perdu/' + r.session.id) }, 'Voir le tracé ▸'));
    box.hidden = false;
  }).catch(() => { /* facultatif */ });
  return box;
}
