'use strict';
// Infobulles au style du launcher (a la place de celles de Windows).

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
