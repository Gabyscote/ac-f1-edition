'use strict';
// Course perso : n'importe quelle voiture installee, n'importe quel circuit, ses propres regles.
// Un seul ecran, sans defilement : etapes a gauche, recapitulatif et bouton de lancement toujours visibles a droite.
// Les listes longues (540 voitures, 245 traces) sont decoupees en pages ‹ 1/N › a la taille de l'ecran.

const CP_STEPS = ['Voiture', 'Circuit', 'Adversaires', 'Format', 'Règles et aides'];
const CP_WX = [['auto', 'Réaliste'], ['clear', 'Soleil'], ['few', 'Peu nuageux'], ['broken', 'Nuageux'], ['overcast', 'Couvert'], ['drizzle', 'Bruine'], ['lightrain', 'Pluie légère'], ['rain', 'Pluie'], ['heavyrain', 'Forte pluie'], ['storm', 'Orage']];
const CP_MODES = [['solo', 'Seul en piste'], ['same', 'Même voiture'], ['group', 'Même catégorie'], ['mix', 'À la carte']];
const CP_STATUS = { waiting: 'La course se prépare…', running: 'Course en cours dans Assetto Corsa', finished: 'Course terminée : résultats prêts', closed: 'Jeu fermé sans résultat', notStarted: 'Le jeu n\'a pas démarré' };
let CP = null; // etat de l'ecran (garde tant que l'appli est ouverte)

const cpLen = t => t.km ? String(t.km).replace('.', ',') + ' km' : '';
const cpOutline = t => '/img/track/' + encodeURIComponent(t.track) + '/' + encodeURIComponent(t.layout || '-') + '/outline.png';
const cpCarImg = (car, skin) => '/img/car/' + encodeURIComponent(car) + '/' + encodeURIComponent(skin) + '/preview.jpg';
const cpNorm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

async function renderPerso() {
  crumbs('Accueil', 'Course perso');
  FX.setScene('grand_prix');
  catTheme('#e10600');
  const [cat, v] = await Promise.all([API.get('/v2/perso/catalog'), API.get('/v2/perso')]);
  if (!CP) {
    const cfg = JSON.parse(JSON.stringify(v.last || v.defaults));
    // reglages ajoutes depuis la derniere course : valeurs par defaut
    for (const k of Object.keys(v.defaults)) if (v.defaults[k] && typeof v.defaults[k] === 'object' && !Array.isArray(v.defaults[k])) cfg[k] = Object.assign({}, v.defaults[k], cfg[k] || {});
    CP = { cfg, step: 0, group: '', q: '', page: 0, pick: 'car', liv: null, livPage: 0, tq: '', tf: 'ai', tpage: 0, mixGroup: '', mq: '', mpage: 0, saveName: '' };
  }
  CP.cat = cat; CP.view = v;
  // voiture choisie dans le showroom : il ne reste que le circuit
  if (CP_PRESET) { Object.assign(CP.cfg, CP_PRESET); CP.group = ''; CP.pick = 'car'; CP.step = CP.cfg.track ? 0 : 1; CP_PRESET = null; }
  // voiture ou circuit desinstalles depuis : on les oublie
  if (CP.cfg.car && !cat.cars.some(c => c.id === CP.cfg.car)) { CP.cfg.car = null; CP.cfg.skin = null; }
  if (CP.cfg.track && !cat.tracks.some(t => t.track === CP.cfg.track && t.layout === (CP.cfg.layout || ''))) { CP.cfg.track = null; CP.cfg.layout = ''; }
  if (!CP.group) CP.group = (cat.cars.find(c => c.id === CP.cfg.car) || {}).group || '';
  // arrivee depuis la bibliotheque avec une voiture ou un circuit deja choisi
  if (CP_PRE) {
    const car = CP_PRE.car && cat.cars.find(c => c.id === CP_PRE.car);
    if (car) { CP.cfg.car = car.id; CP.cfg.skin = car.skin; CP.group = car.group; CP.liv = null; CP.pick = 'liv'; CP.step = 0; }
    if (CP_PRE.track) { CP.cfg.track = CP_PRE.track; CP.cfg.layout = CP_PRE.layout || ''; CP.step = CP.cfg.car ? 2 : 0; if (+CP.cfg.grid.opponents > cpMaxOpp()) CP.cfg.grid.opponents = cpMaxOpp(); }
    CP_PRE = null;
  }
  cpDraw();
  if (v.pending) cpOverlay();
}
let CP_PRE = null;
function persoWith(o) { CP_PRE = o; go('#/course-perso'); }

function cpCar() { return CP.cfg.car ? CP.cat.cars.find(c => c.id === CP.cfg.car) : null; }
function cpTrack() { return CP.cfg.track ? CP.cat.tracks.find(t => t.track === CP.cfg.track && t.layout === (CP.cfg.layout || '')) : null; }
function cpMaxOpp() { const t = cpTrack(); return Math.max(0, Math.min(59, t && t.pitboxes ? t.pitboxes - 1 : 39)); }
function cpGridSize() {
  const g = CP.cfg.grid;
  const n = g.mode === 'solo' ? 0 : g.mode === 'mix' ? (g.list || []).reduce((a, x) => a + (+x.n || 0), 0) : +g.opponents || 0;
  return Math.min(n, cpMaxOpp()) + 1;
}
function cpGo(step) { CP.step = step; FX.play('tab'); cpDraw(); }

// une grille qui remplit la place disponible, decoupee en pages (pas de defilement)
// o : { key, w, h, count, empty, cls } ; state : objet qui garde la page (CP par defaut) ; start : element montre si la page vaut -1 ;
// grow : agrandir les cartes quand il y en a peu ; next(liste) : elements de la page suivante, a precharger
function cpPaged(items, card, o) {
  o = o || {};
  const st = o.state || CP;
  const box = h('div', { class: 'cp-grid ' + (o.cls || ''), 'data-paged': 'skip' });
  const pager = h('div', { class: 'pager cp-pager' });
  const wrap = h('div', { class: 'cp-list' }, box, pager);
  const page = () => st[o.key] || 0;
  function fill() {
    if (!wrap.isConnected) return;
    const z = parseFloat(document.getElementById('app').style.zoom) || 1;
    const W = wrap.clientWidth, H = wrap.clientHeight - 46;
    let cols = Math.max(1, Math.floor((W + 12) / ((o.w || 230) + 12)));
    let rows = Math.max(1, Math.floor((H + 12) / ((o.h || 190) + 12)));
    // peu d'elements : des cartes plus grandes, aux proportions de la photo, tant que tout tient sur une page
    let rowH = 0;
    if (o.grow && items.length <= cols * rows) for (let c = Math.min(3, cols); c <= cols; c++) {
      const n = Math.max(1, Math.ceil(items.length / c)), w = (W - 12 * (c - 1)) / c, hh = Math.floor(Math.min(w / 1.7, (H + 12) / n - 12));
      if (hh >= w / 2.1 || c === cols) { cols = c; rows = n; rowH = hh; break; }
    }
    const per = cols * rows; void z;
    const pages = Math.max(1, Math.ceil(items.length / per));
    if (st[o.key] < 0) st[o.key] = Math.floor((o.start || 0) / per);
    if (page() >= pages) st[o.key] = pages - 1;
    box.style.gridTemplateColumns = 'repeat(' + cols + ', minmax(0, 1fr))';
    box.style.gridTemplateRows = o.cls === 'rows' ? 'repeat(' + rows + ', ' + (o.h || 40) + 'px)' : rowH ? 'repeat(' + rows + ', ' + rowH + 'px)' : 'repeat(' + rows + ', minmax(0, 1fr))';
    box.replaceChildren(...items.slice(page() * per, (page() + 1) * per).map(card));
    if (o.next && pages > 1) o.next(items.slice((page() + 1) * per, (page() + 2) * per));
    if (!items.length) box.replaceChildren(h('div', { class: 'muted cp-empty' }, o.empty || 'Rien ne correspond à ta recherche.'));
    const step = d => { if (pages < 2) return; st[o.key] = (page() + d + pages) % pages; FX.play('tab'); fill(); box.classList.remove('pg-anim'); void box.offsetWidth; box.classList.add('pg-anim'); };
    wrap.cpGo = step;
    pager.replaceChildren(h('button', { class: 'pg-b', disabled: pages < 2, onclick: () => step(-1) }, '‹'), h('span', { class: 'pg-t' }, (page() + 1) + ' / ' + pages + (o.count ? ' · ' + o.count(items.length) : '')), h('button', { class: 'pg-b', disabled: pages < 2, onclick: () => step(1) }, '›'));
  }
  let wt = 0;
  wrap.addEventListener('wheel', e => { if (Math.abs(e.deltaY) < 4 || !wrap.cpGo) return; e.preventDefault(); const now = Date.now(); if (now - wt < 260) return; wt = now; wrap.cpGo(e.deltaY > 0 ? 1 : -1); }, { passive: false });
  requestAnimationFrame(fill);
  wrap.cpFill = fill;
  return wrap;
}
window.addEventListener('resize', () => { document.querySelectorAll('.cp-list').forEach(w => w.cpFill && w.cpFill()); });
window.addEventListener('keydown', e => {
  if (e.key !== 'PageDown' && e.key !== 'PageUp') return;
  const w = document.querySelector((document.querySelector('.overlay') ? '.overlay ' : '') + '.cp-list'); if (!w || !w.cpGo) return;
  e.preventDefault(); e.stopImmediatePropagation(); w.cpGo(e.key === 'PageDown' ? 1 : -1);
}, true);

function cpSearch(value, ph, on) {
  const inp = h('input', { type: 'search', class: 'cp-q', value, placeholder: ph });
  let t = null;
  inp.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { on(inp.value); }, 160); });
  return inp;
}
function cpChips(list, cur, on) {
  return h('div', { class: 'cp-chips' }, list.map(([id, label, color, n]) => h('button', { class: 'cp-chip' + (id === cur ? ' on' : ''), style: color ? { '--c': color } : null, onclick: () => { FX.play('select'); on(id); } },
    color ? h('i', { class: 'cdot', style: { background: color } }) : null, label, n != null ? h('small', null, String(n)) : null)));
}
function cpField(label, el, note) { return h('label', { class: 'f cp-f' }, h('span', { class: 'cp-fl' }, label), el, note ? h('span', { class: 'muted small' }, note) : null); }
function cpCheck(label, on, set) { return h('label', { class: 'check cp-check' }, h('input', { type: 'checkbox', checked: !!on, onchange: e => { set(e.target.checked); cpRecap(); } }), label); }

// ------------------------------------------------------------------ ecran
function cpDraw() {
  const body = h('section', { class: 'cp-main' });
  const recap = h('aside', { class: 'cp-recap' });
  const root = h('div', { class: 'cp' },
    h('div', { class: 'cp-head' },
      h('div', { class: 'grow' }, h('h1', null, 'Course perso')),
      wizardSteps(CP_STEPS, CP.step, i => cpGo(i))),
    h('div', { class: 'cp-body' }, body, recap),
    h('div', { class: 'footer-actions' },
      h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Accueil'),
      h('div', { class: 'grow' }),
      CP.step > 0 ? h('button', { class: 'btn ghost', onclick: () => cpGo(CP.step - 1) }, '◂ ' + CP_STEPS[CP.step - 1]) : null,
      CP.step < CP_STEPS.length - 1 ? h('button', { class: 'btn', onclick: () => cpGo(CP.step + 1) }, CP_STEPS[CP.step + 1] + ' ▸') : null));
  view(root);
  [cpStepCar, cpStepTrack, cpStepGrid, cpStepFormat, cpStepRules][CP.step](body);
  cpRecap(recap);
  BACK = CP.step === 0 && CP.pick === 'liv' ? () => { CP.pick = 'car'; cpDraw(); } : CP.step > 0 ? () => cpGo(CP.step - 1) : null;
  hintsUi();
}

function cpRecap(el) {
  el = el || document.querySelector('.cp-recap'); if (!el) return;
  const car = cpCar(), t = cpTrack(), c = CP.cfg, g = c.grid, se = c.sessions, co = c.conditions;
  const ready = !!(car && t);
  const n = cpGridSize();
  const fmt = [se.practice ? 'Essais ' + se.practice + ' min' : '', se.quali ? 'Qualifs ' + se.quali + ' min' : '', se.raceMode === 'time' ? 'Course ' + se.minutes + ' min' : 'Course ' + se.laps + ' tour' + (se.laps > 1 ? 's' : '')].filter(Boolean).join(' · ');
  const wx = (CP_WX.find(x => x[0] === co.weather) || CP_WX[0])[1];
  const noAi = t && !t.ai && n > 1;
  const presets = (CP.view.presets || []).slice(0, 4);
  el.replaceChildren(
    h('div', { class: 'cp-rc-car', onclick: () => cpGo(0) },
      car ? h('div', { class: 'cp-rc-img', style: { backgroundImage: 'url("' + cpCarImg(car.id, c.skin || car.skin) + '")' } }) : h('div', { class: 'cp-rc-img none' }, 'Choisis ta voiture'),
      h('div', { class: 'cp-rc-k' }, 'TA VOITURE'), h('div', { class: 'cp-rc-v' }, car ? car.name : '—')),
    h('div', { class: 'cp-rc-row' + (t ? '' : ' none'), onclick: () => cpGo(1) },
      t ? h('img', { class: 'cp-rc-out', src: cpOutline(t), onerror: 'this.style.visibility="hidden"' }) : null,
      h('div', null, h('div', { class: 'cp-rc-k' }, 'CIRCUIT'), h('div', { class: 'cp-rc-v' }, t ? t.name : '—'), h('div', { class: 'muted small' }, t ? [cpLen(t), t.pitboxes ? t.pitboxes + ' stands' : ''].filter(Boolean).join(' · ') : 'Choisis un circuit'))),
    h('div', { class: 'cp-rc-line', onclick: () => cpGo(2) }, h('span', { class: 'cp-rc-k' }, 'PLATEAU'), h('b', null, n + ' voiture' + (n > 1 ? 's' : '')), h('span', { class: 'muted' }, (CP_MODES.find(m => m[0] === g.mode) || [])[1] || '')),
    h('div', { class: 'cp-rc-line', onclick: () => cpGo(3) }, h('span', { class: 'cp-rc-k' }, 'FORMAT'), h('span', null, fmt)),
    h('div', { class: 'cp-rc-line', onclick: () => cpGo(3) }, h('span', { class: 'cp-rc-k' }, 'CONDITIONS'), h('span', null, wx + ' · ' + co.hour + ' h' + (+co.timeMult > 1 ? ' · temps x' + co.timeMult : ''))),
    noAi ? h('div', { class: 'cp-warn' }, 'Ce tracé n\'a pas de trajectoire pour les IA : choisis « Seul en piste » ou un autre circuit.') : null,
    h('button', { class: 'btn pri big cp-go', disabled: !ready || noAi, onclick: () => safe(cpLaunch) }, ready ? 'Lancer la course ▸' : car ? 'Choisis un circuit' : 'Choisis ta voiture'),
    presets.length ? h('div', { class: 'cp-presets' }, h('div', { class: 'cp-rc-k' }, 'MES COURSES'),
      presets.map(p => h('div', { class: 'cp-pr' }, h('button', { class: 'cp-pr-b', title: 'Charger cette course', onclick: () => { CP.cfg = JSON.parse(JSON.stringify(p.cfg)); CP.step = 3; FX.play('ok'); toast('Course « ' + p.name + ' » chargée', true); cpDraw(); } }, p.name),
        h('button', { class: 'cp-pr-x', title: 'Supprimer', onclick: () => safe(async () => { CP.view = await API.post('/v2/perso/preset/delete', { id: p.id }); cpRecap(); }) }, '✕')))) : null);
}

// ------------------------------------------------------------------ 1. voiture et livree
function cpStepCar(body) {
  const cat = CP.cat;
  if (CP.pick === 'liv' && CP.liv) return cpStepLivery(body);
  const q = cpNorm(CP.q);
  const list = cat.cars.filter(c => (!CP.group || c.group === CP.group) && (!q || cpNorm(c.name + ' ' + c.brand + ' ' + c.id + ' ' + (c.year || '')).includes(q)));
  const chips = [['', 'Toutes', null, cat.cars.length]].concat(cat.groups.map(g => [g.id, g.label, g.color, g.cars]));
  body.append(
    h('div', { class: 'cp-tools' }, cpSearch(CP.q, 'Rechercher une voiture (nom, marque, année)…', v => { CP.q = v; CP.page = 0; cpDraw(); setTimeout(() => { const i = document.querySelector('.cp-q'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 0); })),
    cpChips(chips, CP.group, id => { CP.group = id; CP.page = 0; cpDraw(); }),
    cpPaged(list, c => h('div', { class: 'cp-card' + (c.id === CP.cfg.car ? ' sel' : ''), tabindex: 0, onclick: () => safe(() => cpOpenCar(c.id)) },
      h('div', { class: 'cp-img', style: { backgroundImage: 'url("' + cpCarImg(c.id, c.id === CP.cfg.car && CP.cfg.skin ? CP.cfg.skin : c.skin) + '")' } }),
      h('div', { class: 'cp-ti' }, c.name),
      h('div', { class: 'muted small' }, [c.brand, c.year, c.liveries + ' livrée' + (c.liveries > 1 ? 's' : '')].filter(Boolean).join(' · ')),
      h('i', { class: 'cp-bar', style: { background: ((cat.groups.find(g => g.id === c.group) || {}).color) } })),
    { key: 'page', w: 230, h: 150, count: n => n + ' voiture' + (n > 1 ? 's' : '') }));
}
async function cpOpenCar(id) {
  CP.liv = await API.get('/v2/perso/car?id=' + encodeURIComponent(id));
  FX.play('select');
  if (CP.liv.liveries.length === 1) { cpPickLivery(CP.liv.liveries[0].skin); return; }
  CP.pick = 'liv'; CP.livPage = Math.max(0, 0); cpDraw();
}
function cpPickLivery(skin) {
  const changed = CP.cfg.car !== CP.liv.car;
  CP.cfg.car = CP.liv.car; CP.cfg.skin = skin; CP.pick = 'car';
  FX.play('ok');
  // a la carte : le plateau commence avec ta voiture
  if (changed && CP.cfg.grid.mode === 'mix' && !(CP.cfg.grid.list || []).length) CP.cfg.grid.list = [{ car: CP.liv.car, n: 5 }];
  CP.step = CP.cfg.track ? 0 : 1; cpDraw();
}
function cpStepLivery(body) {
  const L = CP.liv;
  body.append(
    h('div', { class: 'cp-tools' }, h('button', { class: 'btn ghost', onclick: () => { CP.pick = 'car'; cpDraw(); } }, '◂ Autre voiture'),
      h('div', { class: 'grow' }, h('h2', { style: { margin: 0 } }, L.name), h('div', { class: 'muted small' }, [L.brand, L.year, 'choisis ta livrée'].filter(Boolean).join(' · ')))),
    cpPaged(L.liveries, l => h('div', { class: 'cp-card liv' + (L.car === CP.cfg.car && l.skin === CP.cfg.skin ? ' sel' : ''), tabindex: 0, onclick: () => cpPickLivery(l.skin) },
      h('div', { class: 'cp-img', style: { backgroundImage: 'url("' + l.preview + '")' } }),
      h('div', { class: 'cp-ti' }, l.number ? h('b', { class: 'cp-num' }, '#' + l.number) : null, l.driver || l.team || l.name || l.skin),
      h('div', { class: 'muted small' }, [l.driver && !String(l.name || '').includes(l.team) ? l.team : '', l.name && l.name !== l.driver ? l.name : ''].filter(Boolean).join(' · ') || l.skin)),
    { key: 'livPage', w: 230, h: 150, count: n => n + ' livrée' + (n > 1 ? 's' : '') }));
}

// ------------------------------------------------------------------ 2. circuit
function cpStepTrack(body) {
  const q = cpNorm(CP.tq);
  const list = CP.cat.tracks.filter(t => (CP.tf !== 'ai' || t.ai) && (CP.tf !== 'big' || t.pitboxes >= 20) && (!q || cpNorm(t.name + ' ' + t.track + ' ' + (t.country || '')).includes(q)));
  body.append(
    h('div', { class: 'cp-tools' }, cpSearch(CP.tq, 'Rechercher un circuit (nom, pays)…', v => { CP.tq = v; CP.tpage = 0; cpDraw(); setTimeout(() => { const i = document.querySelector('.cp-q'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 0); })),
    cpChips([['ai', 'Avec IA', null, CP.cat.tracks.filter(t => t.ai).length], ['big', '20 stands et plus', null, CP.cat.tracks.filter(t => t.pitboxes >= 20).length], ['all', 'Tous les tracés', null, CP.cat.tracks.length]], CP.tf, id => { CP.tf = id; CP.tpage = 0; cpDraw(); }),
    cpPaged(list, t => h('div', { class: 'cp-card trk' + (t.track === CP.cfg.track && t.layout === (CP.cfg.layout || '') ? ' sel' : ''), tabindex: 0, onclick: () => {
      CP.cfg.track = t.track; CP.cfg.layout = t.layout; FX.play('ok');
      if (+CP.cfg.grid.opponents > cpMaxOpp()) CP.cfg.grid.opponents = cpMaxOpp();
      CP.step = 2; cpDraw();
    } },
      h('div', { class: 'cp-img trk', style: { backgroundImage: 'url("' + cpOutline(t) + '")' } }),
      h('div', { class: 'cp-ti' }, t.name),
      h('div', { class: 'muted small' }, [t.country, cpLen(t), t.pitboxes ? t.pitboxes + ' stands' : ''].filter(Boolean).join(' · ')),
      t.ai ? null : h('span', { class: 'cp-badge' }, 'SANS IA')),
    { key: 'tpage', w: 220, h: 150, count: n => n + ' tracé' + (n > 1 ? 's' : ''), empty: 'Aucun circuit ne correspond.' }));
}

// ------------------------------------------------------------------ 3. adversaires
function cpStepGrid(body) {
  const g = CP.cfg.grid, max = cpMaxOpp();
  const car = cpCar();
  const grp = car ? (CP.cat.groups.find(x => x.id === car.group) || {}) : {};
  const desc = { solo: 'Toi seul sur la piste : essais, réglages, chrono.', same: 'Tout le plateau sur ta voiture, chacun avec une autre livrée.', group: 'Des voitures de la même catégorie que la tienne' + (grp.label ? ' (' + grp.label + ', ' + grp.cars + ' modèles)' : '') + ', livrées variées.', mix: 'Compose ton plateau : ajoute les voitures que tu veux, autant que tu veux de chaque.' };
  const top = h('div', { class: 'cp-panel' },
    cpField('Adversaires', seg(CP_MODES, g.mode, v => { g.mode = v; if (v === 'mix' && !(g.list || []).length && CP.cfg.car) g.list = [{ car: CP.cfg.car, n: 5 }]; cpDraw(); })),
    h('div', { class: 'muted' }, desc[g.mode]));
  body.append(top);
  if (g.mode === 'solo') { body.append(h('div', { class: 'cp-panel muted' }, 'Aucune IA : pratique pour découvrir un circuit, travailler un réglage ou chasser le chrono.')); return; }
  const levels = h('div', { class: 'cp-panel cp-cols' + (g.mode === 'mix' ? ' three' : '') },
    g.mode !== 'mix' ? cpField('Nombre d\'adversaires', slider(1, Math.max(1, max), Math.min(+g.opponents || 1, Math.max(1, max)), v => { g.opponents = v; cpRecap(); }), cpTrack() ? 'Au plus ' + max + ' : ' + (cpTrack().pitboxes || 0) + ' stands sur ce tracé.' : 'Le circuit limite le plateau à son nombre de stands.') : null,
    cpField('Niveau des IA', slider(40, 110, +g.difficulty || 92, v => { g.difficulty = v; }, diffLabel)),
    cpField('Écart de niveau entre IA', slider(0, 15, +g.spread || 0, v => { g.spread = v; }, v => v + (v <= 2 ? ' · serré' : v >= 9 ? ' · large' : ''))),
    cpField('Agressivité des IA', slider(0, 100, +g.aggression || 0, v => { g.aggression = v; }, v => v + ' %')));
  body.append(levels);
  if (g.mode === 'mix') body.append(cpMix());
}
function cpMix() {
  const g = CP.cfg.grid; g.list = g.list || [];
  const cat = CP.cat, max = cpMaxOpp();
  const total = () => g.list.reduce((a, x) => a + (+x.n || 0), 0);
  const q = cpNorm(CP.mq);
  const list = cat.cars.filter(c => (!CP.mixGroup || c.group === CP.mixGroup) && (!q || cpNorm(c.name + ' ' + c.brand + ' ' + c.id).includes(q)));
  const add = (id, d) => {
    let it = g.list.find(x => x.car === id);
    if (d > 0 && total() >= max) { FX.play('error'); toast('Plateau complet : ' + max + ' adversaires au plus sur ce tracé'); return; }
    if (!it) { if (d < 0) return; it = { car: id, n: 0 }; g.list.push(it); }
    it.n = Math.max(0, (+it.n || 0) + d);
    if (!it.n) g.list = g.list.filter(x => x !== it);
    FX.play('select'); cpDraw();
  };
  const left = h('div', { class: 'cp-panel cp-mixl' },
    h('div', { class: 'cp-tools' }, cpSearch(CP.mq, 'Ajouter une voiture…', v => { CP.mq = v; CP.mpage = 0; cpDraw(); setTimeout(() => { const i = document.querySelector('.cp-mixl .cp-q'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 0); }),
      selectEl([['', 'Toutes catégories']].concat(cat.groups.map(x => [x.id, x.label + ' (' + x.cars + ')'])), CP.mixGroup, v => { CP.mixGroup = v; CP.mpage = 0; cpDraw(); })),
    cpPaged(list, c => h('div', { class: 'cp-mrow' }, h('i', { class: 'cdot', style: { background: (cat.groups.find(x => x.id === c.group) || {}).color } }),
      h('span', { class: 'grow' }, c.name, h('span', { class: 'muted small' }, ' · ' + c.liveries + ' livrée' + (c.liveries > 1 ? 's' : ''))), h('button', { class: 'cp-plus', onclick: () => add(c.id, 1) }, '+')),
    { key: 'mpage', w: 360, h: 40, cls: 'rows', count: n => n + ' voitures' }));
  const right = h('div', { class: 'cp-panel cp-mixr' },
    h('div', { class: 'row' }, h('h3', { class: 'grow', style: { margin: 0 } }, 'TON PLATEAU'), h('b', null, total() + ' / ' + max)),
    g.list.length ? cpPaged(g.list, it => { const c = cat.cars.find(x => x.id === it.car) || { name: it.car };
      return h('div', { class: 'cp-mrow' }, h('span', { class: 'grow' }, c.name), h('button', { class: 'cp-plus', onclick: () => add(it.car, -1) }, '−'), h('b', { class: 'cp-n' }, String(it.n)), h('button', { class: 'cp-plus', onclick: () => add(it.car, 1) }, '+')); },
    { key: 'mrpage', w: 340, h: 40, cls: 'rows' }) : h('div', { class: 'muted mt' }, 'Ajoute des voitures avec « + » dans la liste de gauche.'));
  return h('div', { class: 'cp-mix' }, left, right);
}

// ------------------------------------------------------------------ 4. format et conditions
function cpStepFormat(body) {
  const se = CP.cfg.sessions, co = CP.cfg.conditions;
  const up = () => cpRecap();
  const race = h('div');
  const drawRace = () => race.replaceChildren(se.raceMode === 'time'
    ? cpField('Durée de la course', seg([[10, '10 min'], [20, '20 min'], [30, '30 min'], [45, '45 min'], [60, '1 h'], [90, '1 h 30'], [120, '2 h'], [180, '3 h']], se.minutes, v => { se.minutes = +v; up(); }))
    : cpField('Nombre de tours', slider(1, 100, +se.laps || 10, v => { se.laps = v; up(); })));
  drawRace();
  const solo = CP.cfg.grid.mode === 'solo';
  body.append(
    h('div', { class: 'cp-panel cp-cols' },
      h('h3', { class: 'cp-span' }, 'SÉANCES'),
      cpField('Essais libres', seg([[0, 'Non'], [10, '10 min'], [20, '20 min'], [30, '30 min'], [60, '1 h']], se.practice, v => { se.practice = +v; up(); })),
      solo ? null : cpField('Qualifications', seg([[0, 'Non'], [10, '10 min'], [15, '15 min'], [20, '20 min'], [30, '30 min']], se.quali, v => { se.quali = +v; up(); cpDraw(); })),
      cpField('Course', seg([['laps', 'En tours'], ['time', 'En temps']], se.raceMode, v => { se.raceMode = v; drawRace(); up(); })),
      race,
      solo || se.quali || se.practice ? null : cpField('Ta place au départ', selectEl([['quali', 'Au hasard des IA (AC)'], ['1', 'Pole position'], ['last', 'Dernier'], ['random', 'Tirée au sort']].concat([2, 3, 5, 10, 15, 20].map(x => [String(x), 'P' + x])), se.start || 'quali', v => { se.start = v; }))),
    h('div', { class: 'cp-panel cp-cols' },
      h('h3', { class: 'cp-span' }, 'CONDITIONS'),
      cpField('Météo', seg(CP_WX, co.weather, v => { co.weather = v; up(); }), 'Réaliste : tirée au sort selon le climat du circuit.'),
      cpField('Heure du départ', selectEl([6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22].map(x => [x, x + ' h']), co.hour, v => { co.hour = +v; up(); })),
      cpField('Vitesse du temps', seg([[1, 'Réelle'], [2, 'x2'], [4, 'x4'], [8, 'x8'], [16, 'x16'], [24, 'x24']], co.timeMult, v => { co.timeMult = +v; up(); }), 'Accélère le passage du jour à la nuit.'),
      cpField('Température de l\'air', seg([['auto', 'Auto'], [8, '8 °C'], [15, '15 °C'], [22, '22 °C'], [28, '28 °C'], [35, '35 °C']], co.ambient, v => { co.ambient = v === 'auto' ? 'auto' : +v; })),
      cpField('État de la piste', seg([['auto', 'Auto'], ['dusty', 'Sale'], ['green', 'Verte'], ['fast', 'Rapide'], ['optimum', 'Optimale']], co.trackState, v => { co.trackState = v; }))));
}

// ------------------------------------------------------------------ 5. regles et aides
function cpStepRules(body) {
  const a = CP.cfg.assists, r = CP.cfg.rules;
  const set = (k, v) => { a[k] = v; };
  body.append(h('div', { class: 'cp-two' },
    h('div', { class: 'cp-panel cp-cols' },
      h('h3', { class: 'cp-span' }, 'RÈGLES'),
      cpField('Dégâts', slider(0, 100, +a.DAMAGE || 0, v => set('DAMAGE', v), v => v + ' %')),
      cpField('Usure des pneus', seg([[0, 'Aucune'], [1, 'Normale'], [2, 'x2'], [3, 'x3']], a.TYRE_WEAR, v => set('TYRE_WEAR', +v))),
      cpField('Consommation', seg([[0, 'Aucune'], [1, 'Normale'], [2, 'x2'], [3, 'x3']], a.FUEL_RATE, v => set('FUEL_RATE', +v))),
      cpField('Aspiration', seg([[0, 'Aucune'], [1, 'Normale'], [2, 'x2'], [3, 'x3']], a.SLIPSTREAM, v => set('SLIPSTREAM', +v))),
      cpField('Faux départ', seg([[0, 'Pas de pénalité'], [1, 'Retour au stand'], [2, 'Drive-through']], r.jumpStart, v => { r.jumpStart = +v; })),
      h('div', { class: 'cp-span cp-checks' },
        cpCheck('Pénalités de coupe (tours invalidés, ralentissement)', r.penalties !== false, v => { r.penalties = v; }),
        cpCheck('Voiture de sécurité virtuelle si la piste est bloquée', r.vsc !== false, v => { r.vsc = v; }),
        cpCheck('Couvertures chauffantes', !!+a.TYRE_BLANKETS, v => set('TYRE_BLANKETS', v ? 1 : 0)),
        cpCheck('Dégâts visibles sur la carrosserie', !!+a.VISUALDAMAGE, v => set('VISUALDAMAGE', v ? 1 : 0)))),
    h('div', { class: 'cp-panel cp-cols' },
      h('h3', { class: 'cp-span' }, 'AIDES AU PILOTAGE'),
      cpField('ABS', seg([[0, 'Non'], [1, 'Comme la voiture'], [2, 'Oui']], a.ABS, v => set('ABS', +v))),
      cpField('Antipatinage', seg([[0, 'Non'], [1, 'Comme la voiture'], [2, 'Oui']], a.TRACTION_CONTROL, v => set('TRACTION_CONTROL', +v))),
      cpField('Contrôle de stabilité', slider(0, 100, +a.STABILITY_CONTROL || 0, v => set('STABILITY_CONTROL', v), v => v + ' %')),
      h('div', { class: 'cp-span cp-checks' },
        cpCheck('Embrayage automatique', !!+a.AUTO_CLUTCH, v => set('AUTO_CLUTCH', v ? 1 : 0)),
        cpCheck('Boîte automatique', !!+a.AUTO_SHIFTER, v => set('AUTO_SHIFTER', v ? 1 : 0)),
        cpCheck('Talon-pointe automatique', !!+a.AUTO_BLIP, v => set('AUTO_BLIP', v ? 1 : 0)),
        cpCheck('Freinage automatique', !!+a.AUTO_BRAKE, v => set('AUTO_BRAKE', v ? 1 : 0)),
        cpCheck('Trajectoire idéale', !!+a.IDEAL_LINE, v => set('IDEAL_LINE', v ? 1 : 0))))),
  h('div', { class: 'cp-panel cp-save' },
    h('div', { class: 'grow' }, h('h3', { style: { margin: 0 } }, 'ENREGISTRER CETTE COURSE'), h('div', { class: 'muted small' }, 'Voiture, circuit, plateau, format et règles : tu la relances ensuite en un clic depuis « Mes courses ».')),
    h('input', { type: 'text', maxlength: 50, value: CP.saveName, placeholder: 'Nom (ex. GT3 à Spa de nuit)', oninput: e => { CP.saveName = e.target.value; } }),
    h('button', { class: 'btn', onclick: () => safe(async () => { CP.view = await API.post('/v2/perso/preset', { name: CP.saveName, cfg: CP.cfg }); FX.play('ok'); toast('Course enregistrée', true); CP.saveName = ''; cpDraw(); }) }, 'Enregistrer')));
}

// ------------------------------------------------------------------ lancement et suivi
async function cpLaunch() {
  document.querySelectorAll('.overlay').forEach(o => o.remove());
  const t = cpTrack(), car = cpCar();
  const wait = h('div', { class: 'overlay' }, h('div', { class: 'modal' }, h('div', { class: 'lights on' }, h('i'), h('i'), h('i'), h('i'), h('i')),
    h('h2', null, 'Préparation de la course…'), h('div', { class: 'muted mt' }, (car ? car.name : '') + (t ? ' à ' + t.name : '') + ' · ' + cpGridSize() + ' voiture' + (cpGridSize() > 1 ? 's' : '') + '. Le jeu se lance dès que Steam est prêt.')));
  document.body.append(wait);
  FX.play('launch'); FX.setScene('loading');
  try { await API.post('/v2/perso/launch', CP.cfg); } finally { wait.remove(); }
  cpOverlay();
}
function cpOverlay() {
  if (POLL) { clearInterval(POLL); POLL = null; }
  document.querySelectorAll('.overlay').forEach(o => o.remove());
  const m = h('div', { class: 'modal cp-modal' });
  const ov = h('div', { class: 'overlay' }, h('div', { class: 'modal-wrap' }, overlayCloseBtn(() => { close(); toast('Course gardée en attente : elle revient quand tu rouvres « Course perso »', true); }), m));
  document.body.append(ov);
  let last = null;
  function close() { FX.setRace(false); if (POLL) clearInterval(POLL); POLL = null; POLL_HASH = null; ov.remove(); FX.setScene('grand_prix'); }
  async function act(p, again) {
    await safe(async () => { CP.view = await API.post('/v2/perso/' + p, {}); close(); if (again) await cpLaunch(); else cpDraw(); });
  }
  async function tick() {
    let st; try { st = await API.get('/v2/perso/event'); } catch (e) { return; }
    if (st.status === 'none') { close(); return; }
    FX.setRace(st.status === 'running');
    const seen = st.status + (st.note || '');
    if (seen === last) return;
    if (st.status === 'finished') { FX.play('result'); const me = ((st.results || {}).rows || []).find(r => r.isPlayer); FX.setScene(me && st.results.kind === 'race' && !me.dnf && me.pos <= 3 ? 'podium_premium' : 'podium'); }
    last = seen;
    const ev = st.event, res = st.results;
    const kindTxt = res ? ({ race: 'Classement de la course', quali: 'Qualifications', practice: 'Meilleurs tours' })[res.kind] : '';
    m.replaceChildren(...[
      h('div', { class: 'row' }, h('div', { class: 'grow' }, h('div', { class: 'rnd red h' }, ev.title || 'Course perso'), h('h2', null, (st.status !== 'running' && st.note) || CP_STATUS[st.status] || st.status)),
        h('span', { class: 'muted small' }, [ev.carName, ev.entries.length + ' voiture' + (ev.entries.length > 1 ? 's' : ''), ev.weatherLabel, ev.ambient != null ? ev.ambient + ' °C' : ''].filter(Boolean).join(' · '))),
      st.status === 'waiting' || st.status === 'running' ? h('div', { class: 'lights' + (st.status === 'running' ? ' go' : ' on') }, h('i'), h('i'), h('i'), h('i'), h('i')) : null,
      res ? h('div', { class: 'mt' }, h('h3', null, kindTxt.toUpperCase()), cpTable(res)) : null,
      h('div', { class: 'row mt sticky-act' },
        st.status === 'finished' ? h('button', { class: 'btn pri big', onclick: () => act('finish') }, 'Terminer ▸') : null,
        st.status !== 'running' ? h('button', { class: 'btn', onclick: () => act('finish', true) }, 'Relancer la même course') : null,
        st.status !== 'running' && st.status !== 'finished' ? h('button', { class: 'btn ghost', onclick: () => act('cancel') }, 'Annuler la course') : null)].filter(Boolean));
  }
  tick(); POLL = setInterval(tick, 2500); POLL_HASH = location.hash;
}
function cpTable(res) {
  const race = res.kind === 'race';
  const rows = res.rows.slice(0, 12);
  const me = res.rows.find(r => r.isPlayer);
  if (me && !rows.includes(me)) rows.push(me);
  return h('table', { class: 'tb' },
    h('tr', null, h('th', null, 'Pos'), h('th', null, 'Pilote'), h('th', null, 'Voiture'), race ? h('th', null, 'Tours') : null, race ? h('th', null, 'Écart') : null, h('th', null, 'Meilleur tour')),
    rows.map(r => h('tr', { class: r.isPlayer ? 'me' : '' }, h('td', { class: 'pos' }, race && r.dnf ? 'AB' : String(r.pos)), h('td', null, h('b', null, r.name || '')), h('td', { class: 'muted' }, r.car || ''),
      race ? h('td', null, String(r.laps || 0)) : null, race ? h('td', null, r.gap || '') : null, h('td', null, r.best || ''))));
}
// touche P : ouvre la course perso depuis n'importe quel menu
window.addEventListener('keydown', e => {
  const t = document.activeElement || {};
  if ((e.key !== 'p' && e.key !== 'P') || e.ctrlKey || e.metaKey || e.altKey || (t.matches && t.matches('input, textarea, select')) || document.querySelector('.overlay')) return;
  if (!location.hash.startsWith('#/course-perso')) { e.preventDefault(); FX.play('select'); go('#/course-perso'); }
});
