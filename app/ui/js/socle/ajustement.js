'use strict';
// Rien ne defile : chaque ecran tient dans la fenetre (listes en pages, echelle, barre du bas collee).

// ------------------------------------------------------------------ rien ne defile : tout tient sur un ecran
// Regle de gaby : aucun ecran ne doit defiler. Apres chaque affichage, si la page depasse :
//  1) la scene du showroom se resserre a la hauteur libre ;
//  2) les listes trop longues (tuiles, cartes, lignes de tableau) passent en pages « ‹ 1 / 3 › »
//     (molette sur la liste, Page prec. / Page suiv., ou les fleches du bandeau).
let FIT_BUSY = false, FIT_OBS = null;
const FIT_SKIP = '[data-nopage], .tabs, .hubsubs, .pkchips, .st-strip, .st-nav, .row, .chips, select, .modes, .hh-stats, .pager, svg';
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
  // un nouveau passage garde la page ouverte, tant que la liste n'a pas change
  let pg = c.fitN === items.length ? Math.min(c.fitPg || 0, pages - 1) : 0;
  function show(i, anim) {
    pg = c.fitPg = (i + pages) % pages;
    items.forEach((x, k) => { x.hidden = k < pg * per || k >= (pg + 1) * per; });
    pager.querySelector('.pg-t').textContent = (pg + 1) + ' / ' + pages;
    if (anim) { c.classList.remove('pg-anim'); void c.offsetWidth; c.classList.add('pg-anim'); }
    FIT_OBS.takeRecords();
  }
  function go(d) { if (pages < 2) return; FX.play('tab'); show(pg + d, true); }
  c.fitGo = go; c.fitN = items.length;
  c.querySelectorAll('[data-paged]').forEach(x => { delete x.dataset.paged; });
  if (pages < 2) { pager.remove(); items.forEach(x => { x.hidden = false; }); return; }
  let wt = 0;
  c.onwheel = e => { if (!c.fitGo) return; if (Math.abs(e.deltaY) < 4) return; e.preventDefault(); const now = Date.now(); if (now - wt < 260) return; wt = now; c.fitGo(e.deltaY > 0 ? 1 : -1); };
  show(pg);
}
function fitUnpage(v) {
  v.querySelectorAll('[data-paged]').forEach(c => { if (c.dataset.paged === '1') fitItems(c).forEach(x => { x.hidden = false; }); delete c.dataset.paged; c.fitGo = null; });
  v.querySelectorAll('.pager:not(.cp-pager)').forEach(p => p.remove()); // les fleches des listes cpPaged ne sont pas a nous
  v.querySelectorAll('.stage, .sr.garage').forEach(st => { st.style.height = ''; st.style.minHeight = ''; });
  v.classList.remove('tight');
}
// repart toujours de la mise en page naturelle : meme contenu, meme resultat, quel que soit l'ordre de chargement
function fitView() {
  const v = $('#view'); if (!v || FIT_BUSY) return;
  FIT_BUSY = true;
  vitrineOff(v);
  footUnpin(v);
  try {
    v.querySelectorAll('[data-fz]').forEach(x => { x.style.zoom = ''; delete x.dataset.fz; });
    fitUnpage(v);
    // les pages a onglets ou a etapes sont toujours serrees : le titre et les onglets ne bougent pas d'un onglet a l'autre
    if (v.querySelector('.tabs, .steps')) v.classList.add('tight');
    if (fitOver(v) <= 2) return;
    v.classList.add('tight');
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
  } finally { footPin(v); vitrinePose(v); FIT_OBS.takeRecords(); FIT_BUSY = false; }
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
  const later = ms => { clearTimeout(t); t = setTimeout(fitView, ms); };
  FIT_OBS = new MutationObserver(() => later(120));
  FIT_OBS.observe($('#view'), { childList: true, subtree: true });
  window.addEventListener('resize', () => { fitScale(); later(200); });
  document.fonts.ready.then(() => later(0));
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
