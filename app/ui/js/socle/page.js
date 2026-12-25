'use strict';
// Mise en page : afficher un ecran (view), en-tete, barre du bas, page complete (fullPage), volets d'une page longue (sections).

function view(...kids) {
  const v = $('#view'); v.innerHTML = ''; v.scrollTop = 0; v.append(...kids.flat());
  try { decoratePage(); } catch (e) { console.error(e); }
  return v;
}
// pages qui se remplissent apres coup (fiche de partie, contre-la-montre...) : l'en-tete suit
(() => {
  let pend = null;
  new MutationObserver(() => { if (pend) return; pend = requestAnimationFrame(() => { pend = null; try { decoratePage(); } catch (e) { /* */ } }); }).observe($('#view'), { childList: true, subtree: true });
})();

// ------------------------------------------------------------------ en-tete des pages
// rubrique de la page : la categorie quand la page en depend, sinon le groupe du menu general (Jouer, Garage, Systeme)
function pageContext() {
  const hs = location.hash || '#/';
  if (hs.startsWith('#/showroom/') && SG && SG.last) { const c = SG.data.cars.find(x => x.id === SG.last) || {}; return { label: c.team ? 'Formule 1' : c.brand && c.brand !== 'Autres' ? c.brand : 'Showroom', color: null }; }
  if (/^#\/(championnat\/|rapide\/|carriere\/|endurance|gt)/.test(hs)) { const c = catById(pageCat()); return { label: c.name, color: c.color }; }
  if (/^#\/partie\//.test(hs) && window.CUR && CUR.season) { const c = catById(LEVEL_CAT[CUR.season.level] || 'f1'); return { label: c.name, color: c.color }; }
  const seg = '#/' + (hs.slice(2).split('/')[0] || '');
  for (const [sec, items] of GMENU) if (items.some(i => i[2] === seg)) return { label: sec, color: null };
  if (/^#\/(carriere|ecurie|championnat|rapide)/.test(hs)) return { label: 'Jouer', color: null };
  return { label: 'AC Paddock', color: null };
}
// « ◂ Accueil » en bas de toutes les pages : celles qui n'ont pas leur propre barre de boutons en recoivent une
function autoFoot(v) {
  const own = v.querySelector('.footer-actions:not(.autofoot)'), auto = v.querySelector(':scope > .autofoot');
  if (own || !v.querySelector('h1')) { if (auto) auto.remove(); return; }
  if (!auto) v.append(h('div', { class: 'footer-actions autofoot' }, h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Accueil')));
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
  const parts = Array.from($('#crumbs').children).filter(x => !x.classList.contains('sep')).map(x => x.textContent).filter(x => x !== 'Accueil');
  const sect = parts.length > 1 ? parts.slice(0, -1).join(' · ') : '';
  const eb = OPTIONS.some(o => o[0] === location.hash) ? optNav() : h('div', { class: 'peyebrow', style: ctx.color ? { '--cc': ctx.color } : null }, h('i'), h('span', null, ctx.label), sect && sect !== ctx.label ? h('b', null, sect) : null);
  (h1.parentElement && h1.parentElement.classList.contains('row') ? h1.parentElement : h1).before(eb);
}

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
    foot.replaceChildren(h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Accueil'), ...(o.actions ? o.actions() : []));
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

// ------------------------------------------------------------------ page longue en volets
// list : [[titre, contenu...]] ; un seul volet est affiche a la fois, le dernier ouvert est retenu (key) tant que le launcher est ouvert.
// tabs : vrais onglets de page (LB / RB) ; sinon des boutons sous les onglets de la page.
const SECTION_ON = {};
function sections(key, list, tabs) {
  list = list.filter(Boolean);
  if (!list.length) return h('div');
  const pane = h('div', { class: 'ppane' }), bar = h('div', { class: tabs ? 'tabs ptabs' : 'cp-chips hubsubs' });
  const panes = list.map(([, ...nodes]) => nodes.flat().filter(Boolean));
  const show = i => {
    SECTION_ON[key] = list[i][0];
    Array.from(bar.children).forEach((b, k) => b.classList.toggle('on', k === i));
    pane.replaceChildren(...panes[i]);
  };
  bar.append(...list.map(([title], i) => h(tabs ? 'div' : 'button', { class: tabs ? 'tab' : 'cp-chip', onclick: () => { FX.play('tab'); show(i); } }, title)));
  show(Math.max(0, list.findIndex(s => s[0] === SECTION_ON[key])));
  return h('div', { class: 'sections' }, list.length > 1 ? bar : null, pane);
}
