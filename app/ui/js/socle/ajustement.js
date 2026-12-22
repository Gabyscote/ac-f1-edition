'use strict';
// Rien ne defile : chaque ecran tient dans la fenetre (pages, sous-onglets, echelle, barre du bas collee).

// ------------------------------------------------------------------ rien ne defile : tout tient sur un ecran
// Regle de gaby : aucun ecran ne doit defiler. Apres chaque affichage, si la page depasse :
//  1) la scene du showroom se resserre a la hauteur libre ;
//  2) les listes trop longues (tuiles, cartes, lignes de tableau) passent en pages « ‹ 1 / 3 › »
//     (molette sur la liste, Page prec. / Page suiv., ou les fleches du bandeau).
let FIT_BUSY = false;
const FIT_SKIP = '.ptabs, .tabs, .pkchips, .st-strip, .st-nav, .row, .chips, select, .modes, .hh-stats, .pager, svg';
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
// barre des boutons du bas (« ◂ Accueil », « ◂ Catégories »...) : toujours collee en bas de l'ecran,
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
