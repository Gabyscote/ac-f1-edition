'use strict';
// Listes en pages ‹ 1/N › a la taille de l'ecran, recherche, filtres et champs de formulaire.

const cpNorm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// une grille qui remplit la place disponible, decoupee en pages (pas de defilement)
// o : { key, w, h, count, empty, cls } ; state : objet qui garde la page (CP par defaut) ; start : element montre si la page vaut -1 ;
// grow : agrandir les cartes quand il y en a peu ; next(liste) : elements de la page suivante, a precharger
function cpPaged(items, card, o) {
  o = o || {};
  const st = o.state || CP;
  const box = h('div', { class: 'cp-grid ' + (o.cls || ''), 'data-nopage': '' });
  const pager = h('div', { class: 'pager cp-pager' });
  const wrap = h('div', { class: 'cp-list' }, box, pager);
  const page = () => st[o.key] || 0;
  function fill() {
    if (!wrap.isConnected) return;
    const z = parseFloat(document.getElementById('app').style.zoom) || 1;
    const W = wrap.clientWidth, H = wrap.clientHeight - 46;
    const gap = o.cls === 'rows' ? 6 : 12; // comme .cp-grid.rows
    let cols = Math.max(1, Math.floor((W + 12) / ((o.w || 230) + 12)));
    let rows = Math.max(1, Math.floor((H + gap) / ((o.h || 190) + gap)));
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
// une image plus tard : l'echelle de l'interface (fitScale) a deja suivi la nouvelle taille
window.addEventListener('resize', () => requestAnimationFrame(() => document.querySelectorAll('.cp-list').forEach(w => w.cpFill && w.cpFill())));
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
