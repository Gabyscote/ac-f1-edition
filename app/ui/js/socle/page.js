'use strict';
// Mise en page : afficher un ecran (view), en-tete, barre du bas, page complete (fullPage), onglets d'une page longue (tabify), listes en pages (cpPaged).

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
  const eb = h('div', { class: 'peyebrow', style: ctx.color ? { '--cc': ctx.color } : null }, h('i'), h('span', null, ctx.label), sect && sect !== ctx.label ? h('b', null, sect) : null);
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

// ------------------------------------------------------------------ pages longues en onglets
// Range les sections (chaque h2 et ce qui suit) dans des onglets ; LB / RB passent d'un onglet a l'autre.
// keep : boutons (texte exact) sortis des onglets et toujours visibles en bas.
function tabify(root, opts) {
  opts = opts || {};
  root.querySelectorAll(':scope > .autofoot').forEach(x => x.remove()); // la barre du bas est refaite apres les onglets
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
    setTimeout(() => fitView(), 30);
  }
  bar.append(...secs.map((s, i) => h('div', { class: 'tab', onclick: () => show(i, true) }, s.title)));
  const tail = keep.length ? h('div', { class: 'footer-actions ptail' }, h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Accueil'), keep) : null;
  root.replaceChildren(...head, bar, h('div', { class: 'pwrap' }, panes), ...(tail ? [tail] : []));
  show(on);
}
