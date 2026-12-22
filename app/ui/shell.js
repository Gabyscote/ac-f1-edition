// Habillage commun a toutes les pages (charge apres app.js et categories.js) :
//  - fond anime de la categorie (ui/bg.js) derriere chaque page, plus discret hors de l'accueil ;
//  - menu general (bouton MENU en haut, touche Start / M) : reglages, diagnostic, showroom... accessibles partout ;
//  - en-tete des pages (categorie + rubrique au-dessus du titre) ;
//  - pages longues rangees en onglets (reglages) ;
//  - showroom qui suit la categorie choisie (monoplaces, endurance, GT).

Object.assign(ICONS, {
  home: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v10h13V10"/>',
  menu: '<rect x="4" y="4" width="6.5" height="6.5"/><rect x="13.5" y="4" width="6.5" height="6.5"/><rect x="4" y="13.5" width="6.5" height="6.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5"/>',
  box: '<path d="M4 8 12 4l8 4v8l-8 4-8-4z"/><path d="M4 8l8 4 8-4M12 12v8"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
});

// ------------------------------------------------------------------ fond anime de la categorie
let CATBG = null; // { id, el, inst }
// vraies images de fond : tes videos (dossier fonds\<categorie> des donnees) ou les photos livrees ; sinon la scene animee
const FONDS = new Map();
function fondsOf(id) {
  if (!FONDS.has(id)) FONDS.set(id, API.get('/v2/fonds?cat=' + encodeURIComponent(id)).then(r => (r && r.items) || []).catch(() => []));
  return FONDS.get(id);
}
function mountMedia(el, items) {
  let stopped = false, k = Math.floor(Math.random() * items.length), cur = null, timer = null, done, fail;
  const ready = new Promise((r, f) => { done = r; fail = f; });
  const credit = h('div', { class: 'catbg-cr' });
  el.append(h('div', { class: 'catbg-sh' }), credit);
  function show(first) {
    if (stopped) return;
    const it = items[k % items.length]; k++;
    const m = it.type === 'video'
      ? h('video', { class: 'catbg-m', muted: true, autoplay: true, playsinline: true, preload: 'auto', loop: items.length === 1, src: it.url })
      : h('img', { class: 'catbg-m kbz' + (k % 2 ? ' kb2' : ''), alt: '', src: it.url, decoding: 'async' });
    if (it.type === 'video') { m.muted = true; m.defaultMuted = true; }
    const go = () => {
      if (stopped) return;
      el.insertBefore(m, el.querySelector('.catbg-sh'));
      requestAnimationFrame(() => requestAnimationFrame(() => m.classList.add('on')));
      const prev = cur; cur = m;
      if (prev) setTimeout(() => { if (prev.pause) prev.pause(); prev.remove(); }, 1300);
      const c = it.credit;
      credit.textContent = c ? [c.title, c.author, c.license].filter(Boolean).join(' · ') : '';
      if (first) done();
      clearTimeout(timer);
      if (items.length > 1) {
        if (it.type === 'video') m.onended = () => show(false);
        else timer = setTimeout(() => show(false), 14000);
      }
    };
    m.addEventListener(it.type === 'video' ? 'canplay' : 'load', go, { once: true });
    m.addEventListener('error', () => { if (first) fail(); else if (items.length > 1) timer = setTimeout(() => show(false), 500); }, { once: true });
    if (it.type === 'video') m.play && m.play().catch(() => {});
  }
  const vis = () => { const v = el.querySelector('video.catbg-m.on'); if (v) document.hidden ? v.pause() : v.play().catch(() => {}); };
  document.addEventListener('visibilitychange', vis);
  show(true);
  return { ready, stop() { stopped = true; clearTimeout(timer); document.removeEventListener('visibilitychange', vis); el.querySelectorAll('video').forEach(v => { v.pause(); v.removeAttribute('src'); v.load(); }); } };
}
// Reglages > Fonds : d'ou vient le fond de chaque categorie, dossier pour y mettre ses propres videos, credits des photos
function fondsSettings() {
  const box = h('div', { class: 'fset' }, h('div', { class: 'muted' }, 'Chargement…'));
  const draw = () => API.get('/v2/fonds/all').then(all => {
    FONDS.clear();
    const cats = (typeof CATS !== 'undefined' ? CATS : []);
    const name = id => ((cats.find(c => c.id === id) || {}).name) || id.toUpperCase();
    box.replaceChildren(
      h('p', { class: 'sub' }, 'Mets tes propres vidéos (MP4 ou WebM, par exemple des replays filmés dans Assetto Corsa avec la Xbox Game Bar, OBS ou GeForce) ou tes photos dans le dossier d\'une catégorie : elles remplacent le fond livré, en boucle et sans le son. Plusieurs fichiers passent l\'un après l\'autre.'),
      h('div', { class: 'flist' }, all.map(r => {
        const own = r.items.filter(x => x.own), ship = r.items.filter(x => !x.own);
        const st = own.length ? own.length + ' fichier' + (own.length > 1 ? 's' : '') + ' à toi' : ship.length ? ship.length + ' photo' + (ship.length > 1 ? 's' : '') + ' livrée' + (ship.length > 1 ? 's' : '') : 'scène animée';
        return h('div', { class: 'frow', style: { '--cc': catColor(r.cat) } },
          h('i'), h('b', null, name(r.cat)), h('span', { class: 'muted' }, st),
          h('button', { class: 'btn', onclick: () => safe(async () => { const o = await API.post('/v2/fonds/open', { cat: r.cat }); toast('Dossier : ' + o.folder, true); }) }, 'Ouvrir le dossier'));
      })),
      h('div', { class: 'row mt' }, h('button', { class: 'btn', onclick: () => { FX.play('select'); draw(); const c = CATBG && CATBG.id; if (c) { CATBG.key = ''; setCatBg(c); } toast('Fonds rechargés', true); } }, 'Recharger les fonds')),
      (() => {
        const cr = all.flatMap(r => r.items.filter(x => x.credit).map(x => [name(r.cat), x.credit]));
        return cr.length ? h('div', { class: 'fcred mt' }, h('h3', null, 'Crédits des photos'), cr.map(([n, c]) => h('div', { class: 'small muted' }, n + ' : ', h('b', null, c.title || ''), ' · ' + [c.author, c.license].filter(Boolean).join(' · ') + (c.source ? ' · ' + c.source : '')))) : null;
      })());
  }).catch(() => box.replaceChildren(h('div', { class: 'muted' }, 'Liste des fonds indisponible')));
  draw();
  return [h('h2', null, 'Fonds d\'écran'), box];
}
// fond selon l'ecran : trace du prochain circuit sur l'accueil quand une course attend, couleurs de l'ecurie dans une partie,
// studio sobre partout ailleurs (memorise pour ne pas changer de fond en revenant sur l'ecran)
const BG_HOME = {}; // categorie -> options du fond de son accueil
let BG_HUB = null;  // { id de partie, options }
function bgOpts(id) {
  const hs = location.hash || '#/';
  if (hs === '#/' && BG_HOME[id]) return BG_HOME[id];
  const m = hs.match(/^#\/partie\/([^/]+)/);
  if (m && BG_HUB && BG_HUB.id === m[1]) return BG_HUB.o;
  return { mode: 'studio' };
}
function setCatBg(id, o) {
  if (!window.CatBg) return;
  let host = document.getElementById('catbg');
  if (!host) { host = h('div', { id: 'catbg' }); $('#app').prepend(host); }
  o = o || bgOpts(id);
  const key = id + '|' + JSON.stringify(o);
  if (CATBG && CATBG.key === key) return;
  const old = CATBG;
  const el = h('div', { class: 'catbg-l' });
  host.append(el);
  const me = CATBG = { id, key, el, inst: { stop() {} } };
  const swap = () => requestAnimationFrame(() => {
    if (CATBG !== me) return;
    el.classList.add('on');
    host.dataset.kind = el.querySelector('.catbg-m') ? 'media' : 'scene';
    if (old) setTimeout(() => { old.inst.stop(); old.el.remove(); }, 950); // le nouveau fond passe par-dessus l'ancien
  });
  const scene = () => { if (CATBG !== me) return; const inst = me.inst = CatBg.mount(el, id, catColor(id), o); (inst.ready || Promise.resolve()).then(swap); };
  // tes propres videos ou photos (Reglages > Fonds d'ecran) passent avant, sur les ecrans de la categorie
  fondsOf(id).then(items => {
    if (CATBG !== me) { el.remove(); return; }
    if (!items.length || o.mode === 'livery') return scene();
    const inst = me.inst = mountMedia(el, items);
    let settled = false;
    const t = setTimeout(() => { if (!settled) { settled = true; inst.stop(); el.replaceChildren(); scene(); } }, 2500);
    inst.ready.then(() => { if (settled) return; settled = true; clearTimeout(t); swap(); },
      () => { if (settled) return; settled = true; clearTimeout(t); inst.stop(); el.replaceChildren(); scene(); });
  });
}
const outlineUrl = (track, layout) => '/img/track/' + encodeURIComponent(track) + '/' + encodeURIComponent(layout || '-') + '/outline.png';
// partie ouverte : fond aux couleurs de l'ecurie
(function () {
  const orig = renderHub;
  renderHub = async function (id) {
    const r = await orig.apply(this, arguments);
    const s = window.CUR, cd = (s && s.card) || {};
    if (s && (location.hash || '').startsWith('#/partie/' + id)) {
      BG_HUB = { id, o: { mode: 'livery', color: cd.color || catColor(homeCat()), number: (STATE.profile && STATE.profile.number) || '' } };
      setCatBg(pageCat(), BG_HUB.o);
    }
    return r;
  };
})();
// categorie de la page affichee
let SHOW_CAT = null;
function pageCat() {
  const hs = location.hash || '#/';
  let m;
  if ((m = hs.match(/^#\/(championnat|rapide|carriere)\/([a-z0-9]+)/))) return m[2];
  if (/^#\/gt(\/|$)/.test(hs)) return 'gt';
  if (/^#\/endurance(\/|$)/.test(hs)) return 'endurance';
  if (hs.startsWith('#/showroom') && SHOW_CAT && SHOW_CAT !== 'all') return SHOW_CAT;
  return homeCat();
}

// ------------------------------------------------------------------ menu general
const GMENU = [
  ['Jouer', [['home', 'Accueil', '#/'], ['flag', 'Course perso', '#/course-perso'], ['saves', 'Parties sauvegardées', '#/parties'], ['clock', 'Contre-la-montre', '#/contre-la-montre'], ['multi', 'Multijoueur', '#/multi']]],
  ['Garage', [['car', 'Showroom', '#/showroom'], ['driver', 'Mon pilote', '#/pilote'], ['book', 'Bibliothèque', '#/bibliotheque'], ['stats', 'Statistiques', '#/stats'], ['ai', 'Analyse des IA', '#/analyse-ia']]],
  ['Système', [['menu', 'Catégories', '#/categories'], ['book', 'Trouver des voitures', '#/trouver'], ['settings', 'Réglages', '#/reglages'], ['diag', 'Diagnostic', '#/diag'], ['box', 'Contenu à installer', '#/contenu']]],
];
function openMenu() {
  if (document.querySelector('.gmenu')) { closeMenu(); return; }
  FX.play('select');
  const here = location.hash || '#/';
  const ov = h('div', { class: 'overlay gmenu-ov', onclick: e => { if (e.target === ov) closeMenu(); } });
  const pane = h('aside', { class: 'gmenu' },
    h('div', { class: 'gm-head' }, h('div', null, h('div', { class: 'gm-k' }, 'Menu'), h('div', { class: 'gm-t' }, catById(homeCat()).name)),
      h('button', { class: 'icob', title: 'Fermer (Échap)', onclick: closeMenu }, icon('close', 18))),
    GMENU.map(([sec, items]) => h('section', null, h('div', { class: 'gm-sec' }, sec),
      items.map(([ic, t, href]) => h('button', { class: 'gm-i' + (here === href ? ' on' : ''), onclick: () => { closeMenu(); if (href === '#/' && here !== '#/') go('#/'); else go(href); } }, icon(ic, 20), h('span', null, t), h('i', { class: 'ar' }, '›'))))),
    h('div', { class: 'gm-foot' }, $('#stLeft') ? $('#stLeft').textContent : '', ' · ', STATE && STATE.version ? 'v' + STATE.version : ''));
  ov.append(pane);
  document.body.append(ov);
  requestAnimationFrame(() => { ov.classList.add('on'); const f = pane.querySelector('.gm-i'); if (f) f.focus(); });
}
function closeMenu() { const ov = document.querySelector('.gmenu-ov'); if (!ov) return; ov.classList.remove('on'); setTimeout(() => ov.remove(), 220); }
window.addEventListener('keydown', e => {
  const t = document.activeElement || {};
  if (t.matches && t.matches('input, textarea, select')) return;
  if (e.key === 'Escape' && document.querySelector('.gmenu')) { e.preventDefault(); e.stopImmediatePropagation(); closeMenu(); return; }
  if ((e.key === 'm' || e.key === 'M') && !e.ctrlKey && !e.metaKey && !e.altKey && (!document.querySelector('.overlay') || document.querySelector('.gmenu'))) { e.preventDefault(); openMenu(); }
}, true);
// bouton Start de la manette : le menu general (au lieu d'aller directement aux reglages)
(() => {
  const orig = navAction;
  navAction = function (act) {
    if (act === 'start') { if (!document.querySelector('.overlay') || document.querySelector('.gmenu')) openMenu(); return; }
    if (act === 'back' && document.querySelector('.gmenu')) { closeMenu(); return; }
    return orig.apply(this, arguments);
  };
})();

// ------------------------------------------------------------------ en-tete des pages
// rubrique de la page : la categorie quand la page en depend, sinon le groupe du menu general (Jouer, Garage, Systeme)
function pageContext() {
  const hs = location.hash || '#/';
  if (hs.startsWith('#/showroom') && SHOW_CAT === 'all') return { label: 'Toutes les voitures', color: null };
  if (/^#\/(championnat\/|rapide\/|carriere\/|endurance|gt|showroom)/.test(hs)) { const c = catById(pageCat()); return { label: c.name, color: c.color }; }
  if (/^#\/partie\//.test(hs) && window.CUR && CUR.season) { const c = catById(LEVEL_CAT[CUR.season.level] || 'f1'); return { label: c.name, color: c.color }; }
  const seg = '#/' + (hs.slice(2).split('/')[0] || '');
  for (const [sec, items] of GMENU) if (items.some(i => i[2] === seg)) return { label: sec, color: null };
  if (/^#\/(carriere|ecurie|championnat|rapide)/.test(hs)) return { label: 'Jouer', color: null };
  return { label: 'Menu', color: null };
}
// « ◂ Menu » en bas de toutes les pages : celles qui n'ont pas leur propre barre de boutons en recoivent une
function autoFoot(v) {
  const own = v.querySelector('.footer-actions:not(.autofoot)'), auto = v.querySelector(':scope > .autofoot');
  if (own || !v.querySelector('h1')) { if (auto) auto.remove(); return; }
  if (!auto) v.append(h('div', { class: 'footer-actions autofoot' }, h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Menu')));
}
function decoratePage() {
  const sub = document.body.dataset.page === 'sub';
  setCatBg(pageCat());
  if (!sub) return;
  const v = $('#view');
  autoFoot(v);
  const h1 = v.querySelector('h1');
  if (!h1 || h1.dataset.dec) return;
  h1.dataset.dec = '1';
  h1.classList.add('ptitle');
  const ctx = pageContext();
  const parts = Array.from($('#crumbs').children).filter(x => !x.classList.contains('sep')).map(x => x.textContent).filter(x => !/^Menu/.test(x));
  const sect = parts.length > 1 ? parts.slice(0, -1).join(' · ') : '';
  const eb = h('div', { class: 'peyebrow', style: ctx.color ? { '--cc': ctx.color } : null }, h('i'), h('span', null, ctx.label), sect && sect !== ctx.label ? h('b', null, sect) : null);
  (h1.parentElement && h1.parentElement.classList.contains('row') ? h1.parentElement : h1).before(eb);
}
(() => {
  const orig = view;
  view = function () { const r = orig.apply(this, arguments); try { decoratePage(); } catch (e) { console.error(e); } return r; };
  // pages qui se remplissent apres coup (fiche de partie, contre-la-montre...) : l'en-tete suit
  let pend = null;
  new MutationObserver(() => { if (pend) return; pend = requestAnimationFrame(() => { pend = null; try { decoratePage(); } catch (e) { /* */ } }); }).observe($('#view'), { childList: true, subtree: true });
})();
window.addEventListener('hashchange', () => setTimeout(() => setCatBg(pageCat()), 0));

// ------------------------------------------------------------------ page sur un seul ecran
// titre (et outils a droite), onglets, contenu qui prend toute la place libre, boutons du bas.
// o : { title, sub, tools, tabs: [[id, texte]], st (garde l'onglet dans st.tab), actions: () => boutons de droite, redraw } ; content : noeud, liste ou fonction(onglet)
function fullPage(o, content) {
  const st = o.st || {};
  const body = h('div', { class: 'fp-body' }), foot = h('div', { class: 'footer-actions' });
  const tabs = o.tabs ? h('div', { class: 'tabs' }) : null;
  const draw = () => {
    if (tabs) tabs.replaceChildren(...o.tabs.map(([id, t]) => h('div', { class: 'tab' + (st.tab === id ? ' on' : ''), tabindex: 0, onclick: () => { if (st.tab === id) return; st.tab = id; FX.play('tab'); if (o.redraw) o.redraw(); else draw(); } }, t)));
    const c = typeof content === 'function' ? content(st.tab) : content;
    body.replaceChildren(...[].concat(c).filter(Boolean));
    foot.replaceChildren(h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Menu'), ...(o.actions ? o.actions() : []));
  };
  draw();
  view(h('div', { class: 'fp' }, h('div', { class: 'fp-head' }, h('div', { class: 'grow' }, h('h1', null, o.title), o.sub ? h('div', { class: 'sub' }, o.sub) : null), o.tools ? h('div', { class: 'fp-tools' }, o.tools) : null), tabs, body, foot));
  return body;
}
// rien a montrer : une phrase, et le bouton qui fait avancer
function emptyBox(title, text, btn, href) {
  return h('div', { class: 'empty' }, h('b', null, title), h('p', null, text), btn ? h('button', { class: 'btn pri', onclick: () => go(href) }, btn + ' ▸') : null);
}
// relit le contenu du jeu (nouveaux mods), puis redessine la page
function rescan(after) {
  return safe(async () => { toast('Analyse du contenu…', true); await API.post('/rescan'); await loadState(); toast('Analyse terminée', true); after(); });
}

// ------------------------------------------------------------------ pages longues en onglets
// Range les sections (chaque h2 et ce qui suit) dans des onglets ; LB / RB passent d'un onglet a l'autre.
// keep : boutons (texte exact) sortis des onglets et toujours visibles en bas.
function tabify(root, opts) {
  opts = opts || {};
  const kids = Array.from(root.children);
  const first = kids.findIndex(k => k.tagName === 'H2');
  if (first < 0) return;
  const head = kids.slice(0, first);
  const secs = [];
  for (const k of kids.slice(first)) { if (k.tagName === 'H2') secs.push({ title: k.textContent, nodes: [] }); else if (secs.length) secs[secs.length - 1].nodes.push(k); }
  const keep = [];
  for (const s of secs) for (const n of s.nodes) for (const b of Array.from(n.matches && n.matches('button') ? [n] : n.querySelectorAll ? n.querySelectorAll('button') : [])) if ((opts.keep || []).includes(b.textContent.trim())) keep.push(b);
  const key = 'f1e_tab_' + (opts.key || 'page');
  let on = 0; try { on = Math.min(secs.length - 1, +sessionStorage.getItem(key) || 0); } catch (e) { /* */ }
  const bar = h('div', { class: 'tabs ptabs' });
  const panes = secs.map(s => h('div', { class: 'ppane' }, h('h2', { class: 'ppane-t' }, s.title), ...s.nodes));
  function show(i, snd) {
    on = i;
    Array.from(bar.children).forEach((t, k) => t.classList.toggle('on', k === i));
    panes.forEach((p, k) => { p.hidden = k !== i; });
    try { sessionStorage.setItem(key, i); } catch (e) { /* */ }
    if (snd) FX.play('tab');
    root.scrollTop = 0;
    if (typeof fitView === 'function') setTimeout(() => fitView(), 30);
  }
  bar.append(...secs.map((s, i) => h('div', { class: 'tab', onclick: () => show(i, true) }, s.title)));
  const tail = keep.length ? h('div', { class: 'footer-actions ptail' }, h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Menu'), keep) : null;
  root.replaceChildren(...head, bar, h('div', { class: 'pwrap' }, panes), ...(tail ? [tail] : []));
  show(on);
}
(() => {
  const orig = renderSettings;
  renderSettings = function () { const r = orig.apply(this, arguments); $('#view').append(...fondsSettings()); tabify($('#view'), { key: 'reglages', keep: ['Enregistrer'] }); return r; };
})();

// ------------------------------------------------------------------ showroom par categorie
const SHOW_PICK = {}; // categorie -> saison / classe choisie
// onglet « Toutes » : chaque voiture installee (route, GT4, drift, mods...), rangee par marque, pour pouvoir toutes les photographier
const SHOW_ALL = { id: 'all', name: 'Toutes les voitures', short: 'Toutes', color: '#9aa3b2', engine: 'all', available: true };
renderShowroom = async function () {
  crumbs('Menu', 'Showroom');
  const list = await catList();
  const avail = list.filter(c => c.available !== false);
  if (!SHOW_CAT || !(SHOW_CAT === SHOW_ALL.id || list.some(c => c.id === SHOW_CAT))) SHOW_CAT = homeCat();
  const c = SHOW_CAT === SHOW_ALL.id ? SHOW_ALL : catById(SHOW_CAT);
  catTheme(c.color); setCatBg(c === SHOW_ALL ? homeCat() : c.id);
  const tabs = h('div', { class: 'tabs srcats' }, (avail.some(x => x.id === c.id) || c === SHOW_ALL ? avail : [c].concat(avail)).concat([SHOW_ALL]).map(x => h('div', { class: 'tab' + (x.id === c.id ? ' on' : ''), style: { '--cc': x.color },
    onclick: () => { if (x.id === SHOW_CAT) return; SHOW_CAT = x.id; FX.play('tab'); renderShowroom(); } }, h('i', { class: 'cdot', style: { background: x.color } }), TAB_NAME[x.short] || x.short)));
  const top = (...btns) => h('div', { class: 'row sr-top' }, h('h1', { class: 'grow' }, 'Showroom'), ...btns);
  if (c.available === false) {
    view(h('div', { class: 'sr-page' }, top(), tabs, h('div', { class: 'empty' }, 'Aucune voiture de ' + c.name + ' n\'est installée.', h('div', { class: 'mt' }, h('button', { class: 'btn pri', onclick: () => go('#/contenu') }, 'Voir le contenu à installer ▸')))));
    return;
  }
  // choix de la saison (monoplaces) ou de la classe (endurance, GT)
  let entries = [];
  if (c.engine === 'legacy') {
    const cats = seasonCatalog({ only: c.level === 'F1' ? 'F1' : c.level });
    const C = cats.find(x => x.key === (c.level === 'F1' ? 'F1' : c.level)) || (c.level === 'F1' ? cats[0] : null);
    entries = C ? C.entries.slice().sort((a, b) => (b.year || 0) - (a.year || 0)) : [];
  } else entries = (await API.get('/v2/showroom/packs?cat=' + c.id)).map(p => ({ id: p.id, label: p.label, sub: p.cars + ' voiture' + (p.cars > 1 ? 's' : '') + ' · ' + p.liveries + ' livrées', color: p.color }));
  if (!entries.length) { view(h('div', { class: 'sr-page' }, top(), tabs, h('div', { class: 'empty' }, 'Aucune voiture de ' + c.name + ' trouvée.'))); return; }
  let sel = SHOW_PICK[c.id] && entries.some(e => e.id === SHOW_PICK[c.id]) ? SHOW_PICK[c.id] : entries[0].id;
  const load = id => c.engine === 'legacy' ? API.get('/pack/' + encodeURIComponent(id)) : API.get('/v2/showroom/pack?id=' + encodeURIComponent(id));
  let pack = await load(sel);
  const st = teamStage(pack, { tag: c.name, present: true, pickLabel: c.engine === 'legacy' ? 'Voir les pilotes ▸' : 'Voir les livrées ▸', pickTitle: c.engine === 'legacy' ? null : 'Choisis une livrée' });
  const lvBox = h('span');
  const lvButton = () => {
    lvBox.innerHTML = '';
    if (!(pack.liveries || []).length) return;
    const colorOf = skin => { for (const t of pack.teams) if (t.drivers.some(d => d.skin === skin)) return t.color; return null; };
    lvBox.append(h('button', { class: 'btn sm', onclick: () => {
      const ov = h('div', { class: 'overlay', onclick: e => { if (e.target === ov) ov.remove(); } });
      ov.append(h('div', { class: 'modal', style: { width: 'min(1100px, 94vw)', maxHeight: '88vh', overflow: 'auto' } },
        h('div', { class: 'row' }, h('h2', { class: 'grow' }, pack.carName || pack.title), h('button', { class: 'btn ghost', onclick: () => ov.remove() }, 'Fermer ✕')),
        liveryGrid(pack, null, l => { ov.remove(); st.showLivery(Object.assign({ car: pack.car, color: l.own ? '#f5c400' : colorOf(l.skin) || '#e10600' }, l)); },
          { title: 'Toutes les livrées de cette voiture', desc: 'Clique sur une livrée pour l\'afficher dans le showroom.' })));
      document.body.append(ov);
    } }, 'Toutes les livrées (' + pack.liveries.length + ')'));
  };
  lvButton();
  const seasonBtn = acrSeasonButton(() => sel, () => st.redraw(), c.engine === 'legacy' ? 'la saison' : c === SHOW_ALL ? 'la marque' : 'la classe');
  // choix compact, sur une seule ligne : la saison (‹ 2026 ›), puis les voitures de cette saison en carrousel
  const pickBar = h('div', { class: 'srpick' });
  const years = Array.from(new Set(entries.map(e => e.year).filter(Boolean))).sort((a, b) => b - a);
  let year = (entries.find(e => e.id === sel) || {}).year || years[0];
  const choose = e => safe(async () => { if (e.id === sel) return; FX.play('select'); sel = e.id; SHOW_PICK[c.id] = sel; drawPick(); pack = await load(sel); st.setPack(pack); lvButton(); seasonBtn.refresh(); });
  const row = h('div', { class: 'sp-row' });
  const slide = d => { row.scrollBy({ left: d * row.clientWidth * 0.8, behavior: 'smooth' }); FX.play('tab'); };
  const arrows = () => { const more = row.scrollWidth > row.clientWidth + 4; pickBar.querySelectorAll('.sp-arr').forEach(a => { a.hidden = !more; }); };
  row.addEventListener('wheel', e => { if (row.scrollWidth <= row.clientWidth + 4) return; e.preventDefault(); row.scrollBy({ left: e.deltaY + e.deltaX, behavior: 'auto' }); }, { passive: false });
  const setYear = (y, snd) => { year = y; if (snd) FX.play('tab'); const list = entries.filter(e => e.year === year); drawPick(); if (list.length && !list.some(e => e.id === sel)) choose(list[0]); };
  // toutes les saisons d'un coup : grille des annees sous le selecteur
  const yearMenu = () => {
    const old = document.querySelector('.sp-menu'); if (old) { old.remove(); return; }
    const anchor = pickBar.querySelector('.sp-year'); const r = anchor.getBoundingClientRect();
    const z = parseFloat(document.getElementById('app').style.zoom) || 1;
    const menu = h('div', { class: 'sp-menu', style: { left: (r.left / z) + 'px', top: (r.bottom / z + 6) + 'px', gridTemplateColumns: 'repeat(' + Math.min(6, years.length) + ', 110px)' } },
      years.map(y => h('button', { class: 'sp-m' + (y === year ? ' on' : ''), onclick: () => { menu.remove(); if (y !== year) setYear(y, true); } }, h('b', null, y), h('small', null, entries.filter(e => e.year === y).length + ' voiture(s)'))));
    $('#app').append(menu); FX.play('tab');
    // Echap (ou B a la manette) ferme la grille sans quitter le showroom
    const esc = ev => { if (!document.body.contains(menu)) { window.removeEventListener('keydown', esc, true); return; } if (ev.key === 'Escape' || ev.key === 'Backspace') { ev.preventDefault(); ev.stopImmediatePropagation(); menu.remove(); window.removeEventListener('keydown', esc, true); } };
    window.addEventListener('keydown', esc, true);
    setTimeout(() => document.addEventListener('click', function off(ev) { if (!menu.contains(ev.target)) { menu.remove(); document.removeEventListener('click', off); } }), 0);
  };
  const drawPick = () => {
    const list = years.length ? entries.filter(e => e.year === year) : entries;
    const yi = years.indexOf(year);
    row.replaceChildren(...list.map(e => h('button', { class: 'sp-c' + (e.id === sel ? ' on' : ''), style: e.color ? { '--tc': e.color } : null, title: e.label, onclick: () => choose(e) },
      h('b', null, e.label), h('small', null, e.sub))));
    pickBar.replaceChildren(...[
      years.length ? h('div', { class: 'sp-year' },
        h('button', { class: 'sp-yb', title: 'Saison suivante', disabled: yi <= 0, onclick: () => setYear(years[yi - 1], true) }, '‹'),
        h('button', { class: 'sp-y', title: 'Choisir une saison', onclick: e => { e.stopPropagation(); yearMenu(); } }, h('small', null, 'Saison ▾'), h('b', null, year)),
        h('button', { class: 'sp-yb', title: 'Saison précédente', disabled: yi >= years.length - 1, onclick: () => setYear(years[yi + 1], true) }, '›')) : null,
      h('button', { class: 'sp-arr', onclick: () => slide(-1) }, '‹'), row, h('button', { class: 'sp-arr', onclick: () => slide(1) }, '›')].filter(Boolean));
    requestAnimationFrame(() => { arrows(); const on = row.querySelector('.on'); if (on) row.scrollLeft = Math.max(0, on.offsetLeft - row.offsetLeft - 8); });
  };
  drawPick();
  view(h('div', { class: 'sr-page' }, top(lvBox,
      h('button', { class: 'btn sm', onclick: () => { const x = st.current(); if (x && x.d) acRenderView(x.d.car, x.d.skin, (x.t.fullName || x.t.name) + ' · ' + x.d.name, x.t.color, () => st.redraw()); } }, 'Photo de cette livrée'),
      seasonBtn, acrBatchButton(() => st.redraw())),
    tabs, pickBar, st));
  SHOW_PICK[c.id] = sel;
};

// ------------------------------------------------------------------ tuiles de partie (carriere, championnat, endurance...)
const SAVE_TYPES = { quick: 'Course rapide', championship: 'Championnat', career: 'Carrière', myteam: 'Mon écurie' };
function saveTile(s, opts) {
  opts = opts || {};
  const endu = !!s.category && !s.card;
  const c = s.card || {};
  const cat = catById(endu ? s.category : (LEVEL_CAT[c.level] || 'f1'));
  const href = endu ? '#/endurance/' + encodeURIComponent(s.id) : '#/partie/' + s.id;
  const passed = c.passed != null ? c.passed : c.done;
  const race = s.type === 'quick'; // course unique : ni championnat, ni manches
  const over = race && (endu ? !!s.done : !!c.total && passed >= c.total);
  const pct = !race && c.total ? Math.round(100 * (passed || 0) / c.total) : null;
  const img = s.preview || c.preview;
  const del = opts.onDelete ? h('button', { class: 'stl-del', title: 'Supprimer cette partie', onclick: e => { e.stopPropagation(); opts.onDelete(s); } }, icon('close', 14)) : null;
  return h('div', { class: 'stile', style: { '--tc': c.color || cat.color }, tabindex: 0, onclick: () => { FX.play('select'); go(href); } },
    img ? h('div', { class: 'stl-img', style: { backgroundImage: 'url("' + img + '")' } }) : h('div', { class: 'stl-img none' }),
    h('div', { class: 'stl-body' },
      h('div', { class: 'stl-k' }, h('span', { class: 'stl-cat', style: { background: cat.color } }, cat.short === 'Classiques' ? 'Classique' : cat.short), (endu ? (s.type === 'quick' ? 'Course' : 'Championnat') : SAVE_TYPES[s.type] || s.type) + (s.career ? ' · programme de carrière' : '')),
      h('div', { class: 'stl-t' }, endu ? s.name : (c.team || s.name)),
      h('div', { class: 'stl-s' }, endu ? (s.summary || '') : [c.season || s.summary || '', race && s.name.replace(/^Course rapide — /, '')].filter(Boolean).join(' · ')),
      endu || race ? null : h('div', { class: 'stl-stats' },
        h('div', null, h('b', null, c.pos ? 'P' + c.pos : '—'), h('small', null, 'Place')),
        h('div', null, h('b', null, c.points != null ? c.points : '—'), h('small', null, 'Points')),
        c.money != null ? h('div', null, h('b', null, String(Math.round(c.money * 10) / 10).replace('.', ',') + ' M€'), h('small', null, 'Budget')) : null,
        c.rep != null ? h('div', null, h('b', null, c.rep), h('small', null, 'Réputation')) : null),
      race ? h('div', { class: 'stl-one' }, over ? (c.last && c.last.pos ? (c.last.dnf ? 'Abandon' : 'Arrivée P' + c.last.pos) : 'Course terminée') : 'À courir') : null,
      pct != null ? h('div', { class: 'stl-bar' }, h('i', { style: { width: pct + '%' } }), h('span', null, passed + ' / ' + c.total + ' manches passées' + (c.stage ? ' · saison ' + c.stage : ''))) : null,
      h('div', { class: 'stl-f' }, h('span', null, new Date(s.updated).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) + ' · ' + new Date(s.updated).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })), h('span', { class: 'stl-go' }, over ? 'Résultat ▸' : race ? 'Courir ▸' : 'Continuer ▸'))),
    del);
}

// Parties sauvegardees : toutes les categories, filtrables
let SAVES_TAB = 'all';
renderSaves = async function () {
  crumbs('Menu', 'Parties sauvegardées');
  await loadState();
  const endu = await API.get('/v2/endurance/saves').catch(() => []);
  const all = STATE.saves.concat(endu).sort((a, b) => (b.updated || 0) - (a.updated || 0));
  const catOfSave = s => s.card ? (LEVEL_CAT[s.card.level] || 'f1') : s.card === undefined && s.category ? s.category : 'f1';
  const present = Array.from(new Set(all.map(catOfSave)));
  if (SAVES_TAB !== 'all' && !present.includes(SAVES_TAB)) SAVES_TAB = 'all';
  const unused = STATE.saves.filter(s => s.type === 'quick' && /manche 0\//.test(s.summary || ''));
  const remove = s => { if (!confirm('Supprimer « ' + s.name + ' » ?')) return; safe(async () => { await API.post(s.card === undefined && s.category ? '/v2/endurance/save/' + encodeURIComponent(s.id) + '/delete' : '/save/' + s.id + '/delete'); renderSaves(); }); };
  const grid = h('div', { class: 'sgrid' });
  const tabs = h('div', { class: 'tabs' });
  function draw() {
    tabs.replaceChildren(...[['all', 'Toutes', null]].concat(present.map(id => [id, catById(id).name, catById(id).color])).map(([id, t, col]) => h('div', { class: 'tab' + (SAVES_TAB === id ? ' on' : ''), style: col ? { '--scene': col } : null,
      onclick: () => { SAVES_TAB = id; FX.play('tab'); draw(); } }, col ? h('span', { class: 'cdot', style: { background: col } }) : null, t + ' · ' + (id === 'all' ? all.length : all.filter(s => catOfSave(s) === id).length))));
    const list = all.filter(s => SAVES_TAB === 'all' || catOfSave(s) === SAVES_TAB);
    grid.replaceChildren(...list.map(s => saveTile(s, { onDelete: remove })));
  }
  if (!all.length) {
    view(h('h1', null, 'Parties sauvegardées'), h('div', { class: 'empty mt' }, 'Aucune partie pour l\'instant. Lance une carrière, un championnat ou une course depuis l\'accueil.'));
    return;
  }
  draw();
  view(h('div', { class: 'row' }, h('h1', { class: 'grow' }, 'Parties sauvegardées'),
      unused.length ? h('button', { class: 'btn', title: 'Les fichiers sont gardés avec l\'extension .supprime dans data\\saves (récupérables)', onclick: () => { if (confirm('Supprimer les ' + unused.length + ' courses rapides jamais courues ?')) safe(async () => { for (const s of unused) await API.post('/save/' + s.id + '/delete'); renderSaves(); }); } }, 'Ranger ' + unused.length + ' course' + (unused.length > 1 ? 's' : '') + ' jamais courue' + (unused.length > 1 ? 's' : '')) : null),
    h('div', { class: 'sub' }, 'Toutes tes parties, toutes catégories confondues. La plus récente en premier.'),
    tabs, grid);
};

// Carriere pilote : ecran d'accueil (tes carrieres en grand, et la nouvelle carriere)
(() => {
  const orig = renderCareer;
  renderCareer = async function () {
    if (renderCareer.fresh) { const r = orig.apply(this, arguments); return r; }
    await loadState();
    const cc = CAREER_CAT ? catById(CAREER_CAT) : null;
    const mine = careerSavesOf(CAREER_CAT);
    if (!mine.length) return orig.apply(this, arguments);
    crumbs(...['Menu', cc && cc.name, 'Carrière pilote'].filter(Boolean));
    const ladder = h('div', { class: 'ladder' }, careerLadder(cc || catById('f1')).map(x => h('span', { class: x.on ? 'on' : '', style: { '--lc': x.color } }, x.l)));
    view(h('h1', null, 'Carrière pilote' + (cc ? ' · ' + cc.name : '')), h('div', { class: 'sub' }, cc ? MODES.career.d(cc) + ' Seules tes carrières de cette catégorie sont ici.' : 'Toutes tes carrières de monoplace.'),
      h('div', { class: 'cland' },
        h('div', { class: 'cl-main' }, saveTile(mine[0])),
        h('div', { class: 'cl-side' },
          h('div', { class: 'mtile big cl-new', tabindex: 0, onclick: () => { FX.play('select'); renderCareer.fresh = true; renderCareer(); } },
            h('span', { class: 'tag' }, 'NOUVELLE CARRIÈRE'), h('span', { class: 'ic' }, icon('career', 40)),
            h('div', { class: 'tt' }, 'Commencer un nouveau parcours'), h('div', { class: 'dd' }, 'Ton pilote, ton casque, ton numéro, puis une première écurie. Les bonnes saisons t\'ouvrent les meilleures places.'), ladder, h('i', { class: 'bar' })),
          mine.length > 1 ? h('div', { class: 'cl-more' }, h('h3', null, 'Tes autres carrières'), h('div', { class: 'sgrid sm' }, mine.slice(1).map(s => saveTile(s)))) : null)));
  };
})();

// ------------------------------------------------------------------ rien ne defile : tout tient sur un ecran
// Regle de gaby : aucun ecran ne doit defiler. Apres chaque affichage, si la page depasse :
//  1) la scene du showroom se resserre a la hauteur libre ;
//  2) les listes trop longues (tuiles, cartes, lignes de tableau) passent en pages « ‹ 1 / 3 › »
//     (molette sur la liste, Page prec. / Page suiv., ou les fleches du bandeau).
let FIT_BUSY = false;
const FIT_SKIP = '.ptabs, .tabs, .srcats, .pkchips, .st-strip, .st-nav, .row, .chips, select, .modes, .hh-stats, .pager, svg';
function fitOver(v) { return v.scrollHeight - v.clientHeight; }
function fitItems(c) { return c.tagName === 'TABLE' ? Array.from((c.tBodies[0] || c).rows).filter(r => !r.querySelector('th')) : Array.from(c.children).filter(x => !x.classList.contains('pager')); }
function fitPick(v, force) {
  const vb = v.getBoundingClientRect().bottom;
  let best = null, bestN = 0;
  for (const c of v.querySelectorAll('*')) {
    if ((c.dataset.paged && !(force && c.dataset.paged === 'skip')) || c.closest(FIT_SKIP) || (!force && c.closest('[data-paged="skip"]')) || c.offsetParent === null) continue;
    if (c.tagName === 'TBODY' || c.tagName === 'TR' || c.tagName === 'THEAD') continue;
    const items = fitItems(c);
    if (items.length < (force ? 3 : 4)) continue;
    const key = x => c.tagName === 'TABLE' ? 'TR' : x.tagName + '.' + (x.classList[0] || '');
    const k0 = key(items[0]);
    const same = items.filter(x => key(x) === k0).length;
    if (same < items.length * 0.8) continue;
    if (items[items.length - 1].getBoundingClientRect().bottom <= vb) continue;
    if (items.length > bestN) { best = c; bestN = items.length; }
  }
  return best;
}
function fitPaginate(v, c, force) {
  const items = fitItems(c);
  c.dataset.paged = '1';
  const pager = h('div', { class: 'pager' });
  (c.tagName === 'TABLE' ? c : c).after(pager);
  pager.append(h('button', { class: 'pg-b', onclick: () => go(-1) }, '‹'), h('span', { class: 'pg-t' }), h('button', { class: 'pg-b', onclick: () => go(1) }, '›'));
  // combien tiennent : on masque depuis la fin jusqu'a ce que la page ne depasse plus
  // on s'arrete des que masquer une ligne ne fait plus gagner de place : le reste du debordement vient d'un autre bloc
  // (sinon on finissait a une seule ligne par page, ex. Saisons passées et Dernier résultat)
  // (dans une grille, il faut masquer toute une rangee pour gagner de la place : on compte les elements par rangee)
  const y0 = items[0].offsetTop, perRow = Math.max(1, items.filter(x => x.offsetTop === y0).length);
  let per = items.length, prev = fitOver(v), idle = 0;
  while (per > 1 && fitOver(v) > 2) {
    per--; items[per].hidden = true;
    const o = fitOver(v);
    if (o < prev) { prev = o; idle = 0; }
    else if (++idle >= perRow) { for (let k = 0; k < idle; k++) items[per + k].hidden = false; per += idle; break; }
  }
  // lignes de tableau : au moins 3 par page (le zoom de secours rattrape les quelques pixels qui manquent)
  if (c.tagName === 'TABLE' && per < 3) { per = Math.min(3, items.length); items.forEach((x, k) => { x.hidden = k >= per; }); }
  // moins de 3 elements par page : pas lisible, on laisse cette liste (une autre sera paginee)
  const avgH = items.reduce((a, x) => a + (x.offsetHeight || 0), 0) / Math.max(1, items.filter(x => !x.hidden).length || 1);
  if (per < Math.min(force ? 1 : (avgH > 120 ? 1 : 2), items.length)) { items.forEach(x => { x.hidden = false; }); pager.remove(); c.dataset.paged = 'skip'; return; }
  // grille : une page = des rangees completes
  const top0 = items[0].offsetTop, cols = Math.max(1, items.slice(0, per).filter(x => x.offsetTop === top0).length);
  if (per > cols) per = Math.floor(per / cols) * cols;
  const pages = Math.ceil(items.length / per);
  let pg = 0;
  function show(i, anim) {
    pg = (i + pages) % pages;
    items.forEach((x, k) => { x.hidden = k < pg * per || k >= (pg + 1) * per; });
    pager.querySelector('.pg-t').textContent = (pg + 1) + ' / ' + pages;
    if (anim) { c.classList.remove('pg-anim'); void c.offsetWidth; c.classList.add('pg-anim'); }
  }
  function go(d) { if (pages < 2) return; FX.play('tab'); show(pg + d, true); }
  c.fitGo = go; c.fitN = items.length;
  c.querySelectorAll('[data-paged]').forEach(x => { delete x.dataset.paged; });
  if (pages < 2) { pager.remove(); items.forEach(x => { x.hidden = false; }); return; }
  let wt = 0;
  c.addEventListener('wheel', e => { if (Math.abs(e.deltaY) < 4) return; e.preventDefault(); const now = Date.now(); if (now - wt < 260) return; wt = now; go(e.deltaY > 0 ? 1 : -1); }, { passive: false });
  show(0);
}
const FIT_SUB = {};
// decoupe un conteneur en parties : chaque encadre (.panel, .split) ou chaque titre h2 et ce qui le suit
function fitGroups(par, avail) {
  let kids = Array.from(par.children).filter(k => !k.classList.contains('pager') && !k.hidden && k.offsetParent !== null && k.offsetHeight > 0);
  // deux encadres cote a cote trop hauts : un onglet chacun
  if (avail) kids = kids.flatMap(k => k.classList.contains('split') && k.offsetHeight > avail ? Array.from(k.children).filter(x => x.classList.contains('panel')) : [k]);
  const inPanel = par.classList.contains('panel');
  let blocks = kids.filter(k => k.matches('.panel, .split') || k.tagName === 'H2' || (inPanel && (k.tagName === 'H3' || (k.firstElementChild && k.firstElementChild.tagName === 'H3'))));
  // un grand bloc avant le premier encadre (resume de fin de saison...) : son propre onglet
  const fb = kids.findIndex(k => blocks.includes(k));
  if (fb > 0) { const big = kids.slice(0, fb).find(k => k.offsetHeight > 180); if (big) { big.dataset.fgTitle = big.dataset.fgTitle || (big.querySelector('h2, h3, .se-title') ? big.querySelector('h2, h3, .se-title').textContent.trim() : 'Résumé'); blocks = [big].concat(blocks); } }
  if (blocks.length < 2) return [];
  const titleOf = k => {
    if (k.dataset.fgTitle) return k.dataset.fgTitle;
    if (k.tagName === 'H2' || k.tagName === 'H3') return k.textContent.trim();
    if (k.classList.contains('split')) return Array.from(k.children).map(c => { const t = c.querySelector('h2, h3'); return t ? t.textContent.trim() : ''; }).filter(Boolean).slice(0, 2).join(' · ');
    const t = k.querySelector('h2, h3'); return t ? t.textContent.trim() : '';
  };
  const groups = []; let cur = null;
  const last = kids[kids.length - 1];
  kids.forEach(k => {
    // la derniere rangee de boutons (Enregistrer...) reste toujours visible
    if (k === last && !blocks.includes(k) && k.querySelector('button') && groups.length) return;
    if (blocks.includes(k) && !(!/^H[23]$/.test(k.tagName) && cur && cur.h2 && !cur.block && cur.nodes.reduce((a, n) => a + n.offsetHeight, 0) < 200)) { cur = { title: titleOf(k), nodes: [k], h2: /^H[23]$/.test(k.tagName), block: !/^H[23]$/.test(k.tagName) }; groups.push(cur); }
    else if (cur && cur.block && k.offsetHeight > 180 && !blocks.includes(k)) { cur = { title: k.matches('.form') ? 'Réglages' : 'Suite', nodes: [k], block: true }; groups.push(cur); }
    else if (cur) { cur.nodes.push(k); if (blocks.includes(k)) cur.block = true; }
  });
  groups.forEach((g, i) => { if (!g.title) g.title = i ? 'Plus' : 'Général'; if (g.title.length > 34) g.title = g.title.slice(0, 32) + '…'; });
  return groups.length >= 2 ? groups : [];
}
function fitUnpage(v) {
  v.querySelectorAll('[data-paged]').forEach(c => { if (c.dataset.paged === '1') fitItems(c).forEach(x => { x.hidden = false; }); delete c.dataset.paged; c.fitGo = null; });
  v.querySelectorAll('.pager').forEach(p => p.remove());
  v.querySelectorAll('.stage, .sr.garage').forEach(st => { st.style.height = ''; st.style.minHeight = ''; });
  v.classList.remove('tight');
}
function fitView(reset) {
  const v = $('#view'); if (!v || FIT_BUSY) return;
  FIT_BUSY = true;
  footUnpin(v);
  try {
    // une liste dont le contenu a change (filtre, recherche) est remise a plat puis repaginee
    v.querySelectorAll('[data-paged="1"]').forEach(c => { if (fitItems(c).length !== c.fitN) reset = true; });
    v.querySelectorAll('[data-fz]').forEach(x => { x.style.zoom = ''; delete x.dataset.fz; });
    if (reset) fitUnpage(v);
    // la scene et le mode serre se recalculent a chaque fois depuis leur taille normale (une etape intermediaire ne les fige pas)
    else { v.querySelectorAll('.stage, .sr.garage').forEach(st => { st.style.height = ''; st.style.minHeight = ''; }); if (!v.querySelector('[data-paged="1"]')) v.classList.remove('tight'); }
    if (fitOver(v) <= 2) return;
    // une liste ecartee trop tot (contenu pas fini de charger) est reexaminee a chaque passage
    v.querySelectorAll('[data-paged="skip"]').forEach(c => { delete c.dataset.paged; });
    // page en plusieurs parties (titres de section) : une partie par onglet, comme un menu de jeu
    if (!v.querySelector('.ptabs')) {
      const root = Array.from(v.children).find(x => x.querySelectorAll(':scope > h2').length >= 2) || (v.querySelectorAll(':scope > h2').length >= 2 ? v : null);
      if (root) {
        // ce qui precede le premier titre (encadres, tableaux) devient le premier onglet « General »
        const kids = Array.from(root.children), f = kids.findIndex(k => k.tagName === 'H2');
        const big = kids.slice(0, f).find(k => !k.matches('h1, .sub, .row, .peyebrow, .ptitle, .steps'));
        if (big) big.before(h('h2', null, 'Général'));
        tabify(root, { key: (location.hash || '#/').slice(2) || 'page' });
      }
    }
    if (fitOver(v) <= 2) return;
    if (fitOver(v) > 2) v.classList.add('tight');
    // plusieurs encadres les uns sous les autres (multijoueur, onglets d'une partie...) : un sous-onglet par encadre
    for (const par of v.querySelectorAll('*')) {
      if (fitOver(v) <= 2) break;
      if (par.dataset.ptab || par.offsetParent === null) continue;
      let depth = 0; for (let a = par.parentElement; a && a !== v; a = a.parentElement) if (a.dataset && a.dataset.ptab) depth++;
      if (depth >= 2) continue;
      const groups = fitGroups(par, v.clientHeight - (par.getBoundingClientRect().top - v.getBoundingClientRect().top) / (parseFloat(document.getElementById('app').style.zoom) || 1) - 60);
      if (groups.length < 2) continue;
      par.dataset.ptab = '1';
      const bar = h('div', { class: 'tabs ptabs subtabs' });
      const key = (location.hash || '') + '|' + groups.map(g => g.title).join('|');
      const show = (i, snd) => { FIT_SUB[key] = i; groups.forEach((g, k) => g.nodes.forEach(n => { n.hidden = k !== i; })); Array.from(bar.children).forEach((t, k) => t.classList.toggle('on', k === i)); if (snd) { FX.play('tab'); setTimeout(() => fitView(true), 30); } };
      bar.append(...groups.map((g, i) => h('div', { class: 'tab', onclick: () => show(i, true) }, g.title)));
      let anchor = groups[0].nodes[0]; while (anchor.parentElement && anchor.parentElement !== par) anchor = anchor.parentElement;
      anchor.before(bar);
      show(Math.min(groups.length - 1, FIT_SUB[key] || 0));
    }
    if (fitOver(v) <= 2) return;
    // il ne manque presque rien : on resserre les marges et le titre
    if (fitOver(v) < 180) v.classList.add('tight');
    if (fitOver(v) <= 2) return;
    for (const st of v.querySelectorAll('.stage, .sr.garage')) {
      const o = fitOver(v); if (o <= 2) break;
      st.style.minHeight = '0'; st.style.height = Math.max(200, st.offsetHeight - o - 2) + 'px';
    }
    for (let k = 0; k < 12 && fitOver(v) > 2; k++) { const c = fitPick(v); if (!c) break; fitPaginate(v, c); }
    // toujours trop haut : la plus grande liste restante est paginee meme avec peu de lignes par page
    for (let k = 0; k < 4 && fitOver(v) > 2; k++) {
      const c = fitPick(v, true); if (!c) break;
      fitPaginate(v, c, true);
    }
    // dernier recours, s'il manque encore un peu de place : le contenu est legerement reduit (jamais sous 75 %)
    if (fitOver(v) > 2) {
      const main = Array.from(v.children).filter(x => !x.hidden && !x.matches('.hhero, .tabs, h1, .sub, .row, .pager, .footer-actions')).sort((a, b) => b.offsetHeight - a.offsetHeight)[0];
      if (main) for (let k = 0; k < 3 && fitOver(v) > 2; k++) {
        const z = parseFloat(main.style.zoom) || 1, hgt = main.getBoundingClientRect().height / (parseFloat(document.getElementById('app').style.zoom) || 1);
        const nz = Math.max(0.75, z * (hgt - fitOver(v) - 4) / hgt);
        if (nz >= z - 0.005) break;
        main.style.zoom = nz.toFixed(3); main.dataset.fz = '1';
      }
    }
  } finally { footPin(v); FIT_BUSY = false; }
}
// barre des boutons du bas (« ◂ Menu », « ◂ Catégories »...) : toujours collee en bas de l'ecran,
// a la meme place sur toutes les pages, meme quand la page est courte
function footBar(v) { return Array.from(v.querySelectorAll('.footer-actions')).filter(x => !x.closest('.overlay') && x.offsetParent !== null).pop(); }
function footUnpin(v) { v.querySelectorAll('.footer-actions[data-pin]').forEach(fa => { fa.style.marginTop = ''; delete fa.dataset.pin; }); }
function footPin(v) {
  footUnpin(v);
  const fa = footBar(v); if (!fa) return;
  const z = parseFloat(document.getElementById('app').style.zoom) || 1;
  const gap = Math.floor((v.getBoundingClientRect().bottom - fa.getBoundingClientRect().bottom) / z);
  if (gap <= 1) return;
  const base = parseFloat(getComputedStyle(fa).marginTop) || 0;
  fa.style.marginTop = base + gap + 'px';
  fa.dataset.pin = '1';
  // la barre est dans un bloc avec une marge en dessous : on ne la pousse pas au point de faire defiler
  const o = fitOver(v); if (o > 0) fa.style.marginTop = Math.max(base, base + gap - o) + 'px';
}
// echelle de l'interface, comme dans un jeu : pense pour 1600 x 900 au minimum ; sur un ecran plus petit tout est reduit d'un bloc,
// et sur un grand ecran (1440p, 4K, ultra-large) tout est agrandi a partir de 1920 x 1080 pour ne pas finir en petit dans les coins
function fitScale() {
  const W = innerWidth, H = innerHeight;
  const up = Math.min(W / 1920, H / 1080);
  const z = up > 1.04 ? Math.min(2.5, up) : Math.max(0.6, Math.min(1, W / 1600, H / 900));
  const app = document.getElementById('app'); if (!app) return;
  const on = Math.abs(z - 1) > 0.005;
  app.style.zoom = on ? String(+z.toFixed(3)) : '';
  document.documentElement.style.setProperty('--z', on ? z.toFixed(3) : '1');
}
fitScale();
(function () {
  let t = null;
  const later = (reset, ms) => { clearTimeout(t); t = setTimeout(() => fitView(reset), ms == null ? 120 : ms); };
  new MutationObserver(() => { if (!FIT_BUSY) later(false); }).observe($('#view'), { childList: true, subtree: true });
  window.addEventListener('resize', () => { fitScale(); later(true, 200); });
  // filet : une image ou une scene 3D qui finit de charger change la hauteur sans toucher au DOM
  // (seulement si la hauteur a change depuis le dernier essai : une page qui ne peut pas tenir n'est pas recalculee en boucle)
  let lastFit = '';
  setInterval(() => {
    const v = $('#view'); if (!v || FIT_BUSY || document.hidden) return;
    const k = location.hash + '|' + v.scrollHeight + 'x' + v.clientHeight;
    if (k === lastFit || fitOver(v) <= 2) { lastFit = k; footPin(v); return; }
    fitView();
    lastFit = location.hash + '|' + v.scrollHeight + 'x' + v.clientHeight;
  }, 600);
  // Page prec. / Page suiv. : page de la premiere liste paginee
  window.addEventListener('keydown', e => {
    if (e.key !== 'PageDown' && e.key !== 'PageUp') return;
    const c = document.querySelector('#view [data-paged]'); if (!c || !c.fitGo) return;
    e.preventDefault(); c.fitGo(e.key === 'PageDown' ? 1 : -1);
  });
})();

// ------------------------------------------------------------------ infobulles au style du launcher (a la place de celles de Windows)
(function () {
  let tip = null, timer = null, curEl = null;
  const hide = () => { clearTimeout(timer); timer = null; curEl = null; if (tip) tip.classList.remove('on'); };
  const place = el => {
    const z = parseFloat(document.getElementById('app').style.zoom) || 1;
    const r = el.getBoundingClientRect(); tip.style.left = '0px'; tip.style.top = '0px';
    const tw = tip.offsetWidth, th = tip.offsetHeight, W = innerWidth, H = innerHeight;
    let x = r.left + r.width / 2 - tw / 2, y = r.bottom + 10;
    if (y + th > H - 8) y = r.top - th - 10;
    x = Math.max(8, Math.min(W - tw - 8, x));
    tip.style.left = x + 'px'; tip.style.top = Math.max(8, y) + 'px'; void z;
  };
  document.addEventListener('mouseover', e => {
    const el = e.target.closest && e.target.closest('[title], [data-tip]');
    if (!el || el instanceof SVGElement) { if (curEl && !(el && el === curEl)) hide(); return; }
    if (el.hasAttribute('title')) { const t = el.getAttribute('title'); el.removeAttribute('title'); if (t) el.dataset.tip = t; }
    if (el === curEl || !el.dataset.tip) return;
    hide(); curEl = el;
    timer = setTimeout(() => {
      if (curEl !== el || !document.body.contains(el)) return;
      if (!tip) { tip = document.createElement('div'); tip.className = 'uitip'; document.body.append(tip); }
      tip.textContent = el.dataset.tip; place(el); tip.classList.add('on');
    }, 420);
  }, true);
  document.addEventListener('mouseout', e => { if (curEl && (!e.relatedTarget || !curEl.contains(e.relatedTarget))) hide(); }, true);
  ['mousedown', 'wheel', 'keydown', 'hashchange'].forEach(ev => window.addEventListener(ev, hide, true));
})();
