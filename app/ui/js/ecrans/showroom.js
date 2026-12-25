'use strict';
// Showroom : un mur de photos (#/showroom), puis une page par voiture (#/showroom/<voiture>) avec toutes ses livrees.
// Le mur se filtre par famille (onglets), serie, marque, annee ou recherche ; rien ne defile, tout passe en pages (cpPaged, socle/listes.js).

let SG = null;          // { data, fam, group, brand, year, q, sort, page, last, cat } : filtres gardes tant que l'appli est ouverte
const SG_FROM_CAT = { endurance: 'endu' }; // categorie de l'accueil -> onglet du showroom, quand le nom differe
const SG_SORT = [['year', 'Plus récentes'], ['name', 'Nom (A à Z)'], ['brand', 'Marque'], ['liv', 'Plus de livrées']];
const sgN = (n, w) => n + ' ' + w + (n > 1 ? 's' : '');

// apercu d'une livree ; la version de la photo dans l'adresse evite de revoir l'ancienne apres une nouvelle prise
function sgImg(car, skin) { const v = ACR.get(car + '|' + skin); return cpCarImg(car, skin) + (v != null ? '?v=' + v : ''); }
// livree montree sur la vignette : une livree deja photographiee dans le jeu si possible, pour un mur au rendu uniforme
let SG_SHOT = null, SG_SHOT_OF = null;
function sgCover(c) {
  if (SG_SHOT_OF !== ACR) { SG_SHOT = new Map(); SG_SHOT_OF = ACR; for (const k of ACR.keys()) { const i = k.indexOf('|'), id = k.slice(0, i); if (!SG_SHOT.has(id)) SG_SHOT.set(id, k.slice(i + 1)); } }
  return ACR.get(c.id + '|' + c.skin) != null ? c.skin : SG_SHOT.get(c.id) || c.skin;
}
function sgPhoto(cls, src, word) {
  const box = h('span', { class: cls });
  const im = h('img', { alt: '', src, decoding: 'async', draggable: 'false' });
  im.onerror = () => { im.remove(); box.classList.add('none'); box.append(h('span', null, word)); };
  box.append(im);
  return box;
}

// une F1 d'ecurie s'appelle par son ecurie (« Ferrari »), les autres voitures par leur nom
const sgTitle = c => c.team || c.name;
const sgFam = () => SG.data.families.find(f => f.id === SG.fam) || null;
// meme filtre que lib/categories/showroom.js (utilise aussi pour photographier la selection). skip : filtre a ignorer (choix d'un menu)
function sgFilter(skip) {
  const words = cpNorm(SG.q).split(/\s+/).filter(Boolean);
  return SG.data.cars.filter(c => (!SG.fam || c.fam === SG.fam) && (!SG.group || c.group === SG.group) && (skip === 'brand' || !SG.brand || c.brand === SG.brand) && (skip === 'year' || !SG.year || c.years.includes(+SG.year))
    && (!words.length || words.every(w => cpNorm([c.name, c.brand, c.team, c.id, c.years.join(' ')].join(' ')).includes(w))));
}
function sgList() {
  const rk = c => c.rank == null ? 99 : c.rank;
  const by = { year: (a, b) => (SG.year ? 0 : (b.years[0] || 0) - (a.years[0] || 0)) || rk(a) - rk(b), brand: (a, b) => (a.brand === 'Autres') - (b.brand === 'Autres') || a.brand.localeCompare(b.brand) || (b.year || 0) - (a.year || 0), liv: (a, b) => b.liveries - a.liveries, name: () => 0 }[SG.sort];
  return sgFilter().sort((a, b) => by(a, b) || sgTitle(a).localeCompare(sgTitle(b)));
}
// ouverture d'une famille : la Formule 1 s'ouvre sur sa derniere saison (onze ecuries sur un ecran), les autres sur tout
const sgYears = fam => Array.from(new Set(SG.data.cars.filter(c => c.fam === fam).flatMap(c => c.years))).sort((a, b) => b - a);
const sgEnter = fam => ({ fam, group: '', year: fam === 'f1' ? String(sgYears('f1')[0] || '') : '' });
const sgScope = () => 'sel:' + new URLSearchParams(Object.entries({ fam: SG.fam, group: SG.group, brand: SG.brand, year: SG.year, q: SG.q }).filter(x => x[1])).toString();

async function sgLoad() {
  const [data] = await Promise.all([API.get('/v2/showroom'), ACR_DONE ? null : (ACR_WAIT = ACR_WAIT || refreshAcr())]);
  if (!SG) SG = { fam: '', group: '', brand: '', year: '', q: '', sort: 'year', page: 0, last: null, cat: null };
  SG.data = data;
  // on arrive dans la categorie de l'accueil, la ou il y a des voitures ; ensuite le choix est garde
  const cat = homeCat();
  if (SG.cat !== cat) {
    const fam = SG_FROM_CAT[cat] || cat;
    Object.assign(SG, { cat, brand: '', q: '', page: 0 }, sgEnter(data.families.some(f => f.id === fam) ? fam : ''));
  }
  // filtre devenu vide (voitures retirees depuis)
  if (SG.fam && !sgFam()) Object.assign(SG, { fam: '', group: '' });
}

// ------------------------------------------------------------------ le mur de voitures
async function renderShowroom() {
  crumbs('Accueil', 'Showroom');
  const here = location.hash;
  await sgLoad();
  if (location.hash !== here) return; // page quittee pendant le chargement : elle ne revient pas par-dessus la suivante
  const D = SG.data;
  if (!D.cars.length) { view(h('h1', null, 'Showroom'), h('div', { class: 'empty' }, 'Aucune voiture installée.', h('div', { class: 'mt' }, h('button', { class: 'btn pri', onclick: () => go('#/trouver') }, 'Trouver des voitures ▸')))); return; }
  const tabs = h('div', { class: 'tabs sg-tabs' }), tools = h('div', { class: 'sg-tools' }), subs = h('div', { class: 'sg-subs' }), body = h('div', { class: 'sg-body' });
  const search = cpSearch(SG.q, 'Voiture, marque, année…', v => {
    // la recherche porte sur toutes les voitures, pas seulement sur l'onglet ouvert
    if (v && !SG.q) Object.assign(SG, { fam: '', group: '', brand: '', year: '' });
    SG.q = v; SG.page = 0; draw();
  });
  const set = o => { Object.assign(SG, o, { page: 0 }); draw(); };
  const pickBtn = (label, value, open) => h('button', { class: 'sg-pick' + (value ? ' on' : ''), onclick: open }, h('small', null, label), h('b', null, value || 'Toutes'), h('i', null, '▾'));
  function draw() {
    const fam = sgFam();
    catTheme(fam ? fam.color : catColor(homeCat()));
    tabs.replaceChildren(...[{ id: '', label: 'Toutes', cars: D.cars.length }].concat(D.families).map(f => h('div', { class: 'tab' + (f.id === SG.fam ? ' on' : ''), onclick: () => { if (SG.fam === f.id && !SG.q) return; search.value = ''; set(Object.assign({ brand: '', q: '' }, sgEnter(f.id))); } }, f.label, h('small', null, String(f.cars)))));
    const brands = new Map(), years = new Map();
    for (const c of sgFilter('brand')) brands.set(c.brand, (brands.get(c.brand) || 0) + 1);
    for (const c of sgFilter('year')) for (const y of c.years) years.set(y, (years.get(y) || 0) + 1);
    // seconde ligne : les saisons de F1, ou les series de la famille
    const groups = fam && fam.groups.length > 1 ? fam.groups : [], seasons = SG.fam === 'f1' ? sgYears('f1') : [];
    subs.replaceChildren(...(seasons.length > 1 ? [cpChips(seasons.slice(0, 24).map(y => [String(y), String(y)]).concat([['', 'Toutes']]), SG.year, y => set({ year: y, brand: '' }))]
      : groups.length ? [cpChips([['', 'Tout', null, fam.cars]].concat(groups.map(g => [g.id, g.label, g.color, g.cars])), SG.group, id => set({ group: id, brand: '', year: '' }))] : []));
    subs.hidden = !subs.firstChild;
    subs.classList.toggle('years', seasons.length > 1);
    sgFitTabs(tabs);
    tools.replaceChildren(...[
      SG.fam === 'f1' && SG.year ? null : brands.size > 1 || SG.brand ? pickBtn('Marque', SG.brand, () => sgMenu('Choisis une marque', 'Toutes les marques', Array.from(brands).sort((a, b) => (a[0] === 'Autres') - (b[0] === 'Autres') || a[0].localeCompare(b[0])), SG.brand, v => set({ brand: v }))) : null,
      SG.fam !== 'f1' && (years.size > 1 || SG.year) ? pickBtn('Année', SG.year, () => sgMenu('Choisis une année', 'Toutes les années', Array.from(years).sort((a, b) => b[0] - a[0]), SG.year, v => set({ year: v }))) : null,
      h('button', { class: 'sg-pick', title: 'Changer l\'ordre', onclick: () => { SG.sort = SG_SORT[(SG_SORT.findIndex(x => x[0] === SG.sort) + 1) % SG_SORT.length][0]; set({}); } }, h('small', null, 'Tri'), h('b', null, SG_SORT.find(x => x[0] === SG.sort)[1])),
    ].filter(Boolean));
    const list = sgList();
    body.replaceChildren(list.length
      ? cpPaged(list, sgCard, { state: SG, key: 'page', w: 262, h: 128, grow: true, count: n => sgN(n, 'voiture'), next: l => l.forEach(c => { new Image().src = sgImg(c.id, sgCover(c)); }) })
      : h('div', { class: 'empty' }, 'Aucune voiture ne correspond.', h('div', { class: 'row mt', style: { justifyContent: 'center' } },
        h('button', { class: 'btn', onclick: () => { search.value = ''; set({ fam: '', group: '', brand: '', year: '', q: '' }); } }, 'Voir toutes les voitures'),
        SG.q ? h('button', { class: 'btn pri', onclick: () => go('#/trouver?q=' + encodeURIComponent(SG.q)) }, 'Chercher « ' + SG.q + ' » en ligne ▸') : null)));
    hintsUi();
  }
  view(h('div', { class: 'sg' },
    h('div', { class: 'row sg-head' }, h('h1', { class: 'grow' }, 'Showroom'), search, tools, sgPhotosButton(draw)),
    tabs, subs, body, h('div', { class: 'footer-actions' }, h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Accueil'))));
  draw();
}
// beaucoup de categories : les onglets se resserrent par paliers jusqu'a tenir sur une ligne
function sgFitTabs(tabs) {
  tabs.classList.remove('t1', 't2', 't3');
  for (const k of ['t1', 't2', 't3']) { if (!tabs.isConnected || tabs.scrollWidth <= tabs.clientWidth + 1) break; tabs.classList.add(k); }
}
if (document.fonts) document.fonts.ready.then(() => { const t = $('.sg-tabs'); if (t) sgFitTabs(t); });
window.addEventListener('resize', () => { clearTimeout(sgFitTabs.t); sgFitTabs.t = setTimeout(() => { const t = $('.sg-tabs'); if (t) sgFitTabs(t); }, 250); });
function sgCard(c) {
  const f = SG.data.families.find(x => x.id === c.fam), g = f.groups.find(x => x.id === c.group) || f;
  const tag = SG.group || g === f && SG.fam ? '' : SG.fam ? g.label : f.label;
  return h('button', { title: c.name, class: 'sg-card' + (c.id === SG.last ? ' last' : ''), style: { '--gc': c.color || g.color || '#9aa3b2' }, onclick: () => go('#/showroom/' + encodeURIComponent(c.id)) },
    sgPhoto('sg-ph', sgImg(c.id, sgCover(c)), c.brand === 'Autres' ? c.name : c.brand),
    tag ? h('span', { class: 'sg-g' }, tag) : null,
    h('span', { class: 'sg-t' }, h('b', null, sgTitle(c)), h('small', null, h('span', null, c.team ? c.name : [cpNorm(c.name).includes(cpNorm(c.brand)) || c.brand === 'Autres' ? '' : c.brand, c.year].filter(Boolean).join(' · ')), h('em', null, sgN(c.liveries, 'livrée')))));
}
// choix dans une grande liste (marques, annees) : une grille avec le nombre de voitures, sur un seul ecran
function sgMenu(title, all, items, cur, on) {
  const close = () => ov.remove();
  const ov = h('div', { class: 'overlay', onclick: e => { if (e.target === ov) close(); } });
  const pick = v => { close(); on(v); };
  const st = { p: 0 };
  const cell = ([v, n]) => h('button', { class: 'sg-m' + (String(v) === String(cur) ? ' on' : ''), title: String(v), onclick: () => pick(String(v)) }, h('b', null, String(v)), h('small', null, String(n)));
  const rows = Math.ceil(items.length / 6);
  const list = cpPaged(items, cell, { state: st, key: 'p', w: 150, h: 46, cls: 'rows' });
  list.style.height = 'min(72vh, ' + (rows * 58 + 50) + 'px)';
  ov.append(h('div', { class: 'modal sg-menu' }, h('div', { class: 'row' }, h('h2', { class: 'grow' }, title), h('button', { class: 'btn' + (cur ? '' : ' pri'), onclick: () => pick('') }, all), h('button', { class: 'btn ghost', onclick: close }, 'Fermer ✕')), list));
  document.body.append(ov);
}
// photos prises dans le jeu : la selection affichee, ou toutes les livrees installees
function sgPhotosButton(redraw) {
  const btn = acrBatchButton(redraw);
  const open = btn.onclick;
  btn.onclick = () => {
    open();
    const box = document.querySelector('.overlay:last-of-type .acr-batch'); if (!box) return;
    const list = sgFilter(), scope = sgScope();
    if (!list.length || list.length === SG.data.cars.length) return;
    box.before(h('div', { class: 'panel mt row' }, h('div', { class: 'grow small' }, 'Seulement les voitures affichées : ' + sgN(list.length, 'voiture') + ', ' + sgN(list.reduce((n, c) => n + c.liveries, 0), 'livrée') + '.'), acrSeasonButton(() => scope, redraw, 'la sélection')));
  };
  return btn;
}

// ------------------------------------------------------------------ une voiture
const SG_MEM = 'f1e_garage_livree'; // derniere livree regardee pour chaque voiture
const sgMem = () => { try { return JSON.parse(localStorage.getItem(SG_MEM) || '{}'); } catch (e) { return {}; } };
async function renderShowroomCar(id) {
  const here = location.hash;
  await sgLoad();
  const F = await API.get('/v2/showroom/car?id=' + encodeURIComponent(id));
  if (location.hash !== here) return;
  crumbs('Accueil', 'Showroom', sgTitle(F));
  SG.last = id;
  // voiture precedente / suivante : dans l'ordre du mur, avec ses filtres
  let order = sgList(); if (!order.some(c => c.id === id)) order = [F];
  const at = order.findIndex(c => c.id === id);
  const step = d => { const n = order[(at + d + order.length) % order.length]; FX.play('move'); location.replace('#/showroom/' + encodeURIComponent(n.id)); };
  const L = F.liveries;
  const st = { id, i: Math.max(0, L.findIndex(l => l.skin === sgMem()[id])), q: '', lpage: -1 }; // -1 : la page de la livree choisie, calculee au premier affichage
  catTheme(F.color);

  const v = srView({ autoRotate: true, light: true }, 'stage3d');
  v.prefer2d = document.body.classList.contains('lite'); // interface legere : l'apercu d'abord, la 3D sur demande
  const mode = h('button', { class: 'chip-btn light', title: 'Basculer entre la photo et le modèle 3D (si la voiture le permet)', onclick: () => { v.want3d = !v.want3d; show(); } });
  const cap = h('div', { class: 'sgc-cap' });
  const list = h('div', { class: 'sgc-list' });
  const stage = h('div', { class: 'stage sgc-stage' }, v,
    h('div', { class: 'sgc-top' }, cap, mode),
    F.specs.length ? h('div', { class: 'sgc-specs' }, F.specs.map(([k, n, u]) => h('div', null, h('small', null, k), h('b', null, n.toLocaleString('fr-FR')), h('span', null, u)))) : null);
  const title = l => l.driver || l.team || l.label;
  const sub = l => [l.driver ? l.team : '', l.special ? 'Livrée spéciale ' + specialName(l.special) : '', l.own ? 'Ta livrée' : ''].filter(Boolean).join(' · ') || (l.label !== title(l) ? l.label : '');
  function show() {
    const l = L[st.i];
    stage.style.setProperty('--tc', l.color);
    cap.replaceChildren(...[l.number ? h('span', { class: 'sgc-num' }, l.number) : null, h('div', null, h('b', null, title(l)), h('small', null, sub(l)))].filter(Boolean));
    const shot = ACR.get(id + '|' + l.skin) != null;
    mode.hidden = !shot && !v.prefer2d; mode.textContent = v.want3d ? 'Voir la photo' : 'Voir en 3D';
    v.accent = l.color; if (v.ctrl && v.ctrl.setAccent) v.ctrl.setAccent(l.color);
    srShow(v, id, l.skin);
    clearTimeout(st.pre);
    st.pre = setTimeout(() => { for (const d of [1, -1, 2]) { const x = L[st.i + d]; if (x) acrPrefetch(id, x.skin); } }, 350);
  }
  const choose = i => {
    st.i = i; show();
    list.querySelectorAll('.sg-liv').forEach(b => b.classList.toggle('on', b.dataset.skin === L[i].skin));
    const m = sgMem(); m[id] = L[i].skin; try { localStorage.setItem(SG_MEM, JSON.stringify(m)); } catch (e) { /* */ }
  };
  function drawList() {
    const words = cpNorm(st.q).split(/\s+/).filter(Boolean);
    const items = L.map((l, i) => [l, i]).filter(([l]) => words.every(w => cpNorm([l.label, l.driver, l.team, l.number, l.skin].join(' ')).includes(w)));
    list.replaceChildren(cpPaged(items, ([l, i]) => h('button', { class: 'sg-liv' + (i === st.i ? ' on' : ''), 'data-skin': l.skin, title: [title(l), sub(l)].filter(Boolean).join(' · '), style: { '--tc': l.color }, onclick: () => choose(i) },
      sgPhoto('sg-ph', sgImg(id, l.skin), l.number || '?'),
      h('span', { class: 'sg-lt' }, l.number ? h('i', null, l.number) : null, h('b', null, title(l))), l.own || l.special ? h('span', { class: 'sg-tag' }, l.own ? 'Ta livrée' : 'Spéciale') : null),
    { state: st, key: 'lpage', w: 168, h: 116, start: st.i, empty: 'Aucune livrée ne correspond.', count: n => sgN(n, 'livrée') }));
  }
  const q = L.length > 12 ? cpSearch('', 'Pilote, écurie, numéro…', x => { st.q = x; st.lpage = 0; drawList(); }) : null;
  view(h('div', { class: 'sg sgc' },
    h('div', { class: 'row sg-head' }, h('h1', { class: 'grow' }, sgTitle(F)),
      order.length > 1 ? h('div', { class: 'sgc-nav' }, h('button', { class: 'pg-b', title: 'Voiture précédente', onclick: () => step(-1) }, '‹'), h('span', null, (at + 1) + ' / ' + order.length), h('button', { class: 'pg-b', title: 'Voiture suivante', onclick: () => step(1) }, '›')) : null),
    h('div', { class: 'sgc-body' }, stage,
      h('aside', { class: 'sgc-side' }, h('div', { class: 'sgc-sh' }, h('h3', null, 'Livrées'), h('span', { class: 'muted small' }, [F.team ? F.name : F.brand === 'Autres' ? '' : F.brand, F.team ? '' : F.year, F.team ? '' : F.groupLabel].filter(Boolean).join(' · '))), q, list)),
    h('div', { class: 'footer-actions' },
      h('button', { class: 'btn ghost', onclick: () => go('#/showroom') }, '◂ Toutes les voitures'),
      h('div', { class: 'grow' }),
      h('button', { class: 'btn', onclick: () => { const l = L[st.i]; acRenderView(id, l.skin, F.name + ' · ' + title(l), l.color, () => { drawList(); show(); }); } }, 'Photo de cette livrée'),
      acrSeasonButton(() => 'car:' + id, () => { drawList(); show(); }, 'la voiture'),
      h('button', { class: 'btn pri', onclick: () => { persoWith({ car: id, skin: L[st.i].skin }); } }, 'Rouler avec cette voiture ▸'))));
  drawList(); show();
  // retour : toujours au mur (meme apres avoir parcouru plusieurs voitures)
  BACK = () => go('#/showroom');
}
