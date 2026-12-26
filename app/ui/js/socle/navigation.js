'use strict';
// Navigation : clavier, manette, volant, fleche retour, fil d'ariane, sons des boutons.
// L'ordre des ecouteurs compte : Echap ferme d'abord la fenetre ouverte (ici), puis revient en arriere (barre-du-haut.js).

let KEYHOOK = null; // touches propres a l'ecran affiche (scene des ecuries)
// ------------------------------------------------------------------ navigation au volant / manette / clavier
const FOCUSABLE = 'button:not([disabled]), select, input:not([type=hidden]):not([disabled]), .mi, .card, .tab, .year, .rc, .helmet-opt, .helm-tile, .crumbs a, .mtile, .contcard, .qlink, .cattop, .offer';
let NAVF = null;
function navScope() { const o = document.querySelectorAll('.overlay'); return o.length ? o[o.length - 1] : document.body; }
function navItems() {
  return [...navScope().querySelectorAll(FOCUSABLE)].filter(el => {
    if (el.closest('.hero .hnav') || el.id === 'sndbtn' || el.closest('#cmchip')) return false;
    if (el.matches('input[type=checkbox]') && el.closest('label')) return true;
    const r = el.getBoundingClientRect();
    return r.width > 2 && r.height > 2 && el.offsetParent !== null && !(el.parentElement && el.parentElement.closest('.card, .mi') && !el.matches('button, select, input'));
  });
}
function navSet(el, quiet) {
  if (NAVF) NAVF.classList.remove('gpf');
  NAVF = el;
  if (!el) return;
  el.classList.add('gpf');
  if (el.matches('button, select, input, a')) el.focus({ preventScroll: true });
  el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  document.body.classList.add('kbnav');
  if (!quiet) FX.play('move');
}
function navEnsure() {
  if (NAVF && document.contains(NAVF) && navScope().contains(NAVF) && NAVF.offsetParent !== null) return true;
  const items = navItems();
  const inView = items.filter(el => el.closest('#view, .overlay'));
  const pref = inView.find(el => el.matches('.overlay .btn.pri')) || inView.find(el => el.matches('.contcard, .mtile, .sg-card.last, .sg-liv.on')) || inView.find(el => el.matches('.sg-card')) || inView.find(el => el.matches('.mi, .card.sel, .card, .tab.on')) || inView[0] || items[0];
  navSet(pref || null, true);
  return false;
}
function navMove(dir) {
  if (!navEnsure()) return;
  const cur = NAVF.getBoundingClientRect();
  const cx = cur.left + cur.width / 2, cy = cur.top + cur.height / 2;
  let best = null, bs = Infinity;
  for (const el of navItems()) {
    if (el === NAVF) continue;
    const r = el.getBoundingClientRect();
    const ex = r.left + r.width / 2, ey = r.top + r.height / 2;
    let main, side;
    if (dir === 'down') { if (r.top < cur.bottom - 4 && ey <= cy + 4) continue; main = Math.max(0, r.top - cur.bottom); side = Math.max(0, r.left - cur.right, cur.left - r.right); }
    else if (dir === 'up') { if (r.bottom > cur.top + 4 && ey >= cy - 4) continue; main = Math.max(0, cur.top - r.bottom); side = Math.max(0, r.left - cur.right, cur.left - r.right); }
    else if (dir === 'right') { if (r.left < cur.right - 4 && ex <= cx + 4) continue; main = Math.max(0, r.left - cur.right); side = Math.max(0, r.top - cur.bottom, cur.top - r.bottom); }
    else { if (r.right > cur.left + 4 && ex >= cx - 4) continue; main = Math.max(0, cur.left - r.right); side = Math.max(0, r.top - cur.bottom, cur.top - r.bottom); }
    const sc = main + side * 4 + (dir === 'up' || dir === 'down' ? Math.abs(ex - cx) : Math.abs(ey - cy)) * 0.15;
    if (sc < bs) { bs = sc; best = el; }
  }
  if (best) navSet(best);
}
function navAdjust(el, d) {
  if (el.tagName === 'SELECT') { const i = Math.max(0, Math.min(el.options.length - 1, el.selectedIndex + d)); if (i !== el.selectedIndex) { el.selectedIndex = i; el.dispatchEvent(new Event('change', { bubbles: true })); FX.play('move'); } return true; }
  if (el.matches('input[type=range]')) { const mn = +el.min || 0, mx = +el.max || 100; el.value = Math.max(mn, Math.min(mx, +el.value + d * Math.max(1, Math.round((mx - mn) / 40)))); el.dispatchEvent(new Event('input', { bubbles: true })); FX.play('move'); return true; }
  if (el.matches('input[type=number]')) { el.value = (+el.value || 0) + d * (+el.step || 1); el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('input', { bubbles: true })); FX.play('move'); return true; }
  return false;
}
function acrRotate(d) {
  const ov = document.querySelector('.overlay');
  const cvs = [...document.querySelectorAll('.acr-mode > .acr-cv, .acr-stage > .acr-cv')].filter(c => c.isConnected && c.offsetParent && (!ov || ov.contains(c)));
  const c = cvs[cvs.length - 1];
  if (!c || !c.rotate) return false;
  c.rotate(d); // 22,5° par appui
  return true;
}
function navAction(act) {
  // bouton Start : le menu general ; retour : le ferme s'il est ouvert
  if (act === 'start') { if (!document.querySelector('.overlay') || document.querySelector('.gmenu')) openMenu(); return; }
  if (act === 'back' && document.querySelector('.gmenu')) { closeMenu(); return; }
  FX.init();
  if (act === 'unmapped') { toast('Volant détecté : règle ses boutons une fois dans Réglages › Son & volant (le volant pourra alors piloter les menus).', true); return; }
  if (act === 'back') return goBack();
  if (act === 'y') { if (!document.querySelector('.overlay')) go('#/showroom'); return; }
  if (act === 'start') { if (!document.querySelector('.overlay')) go('#/reglages'); return; }
  if ((act === 'prevTab' || act === 'nextTab') && !document.querySelector('.overlay') && TAB_HOOK(act === 'nextTab' ? 1 : -1)) return;
  // palettes (onglet precedent / suivant) : font tourner la voiture affichee en vue 360°
  if ((act === 'prevTab' || act === 'nextTab') && acrRotate(act === 'nextTab' ? 1 : -1)) return;
  if (act === 'prevTab' || act === 'nextTab') {
    const tabs = [...document.querySelectorAll('#view .tab')]; const i = tabs.findIndex(t => t.classList.contains('on'));
    const t = tabs[i + (act === 'nextTab' ? 1 : -1)]; if (t) { t.click(); NAVF = null; }
    return;
  }
  if (act === 'ok') {
    if (!navEnsure()) return;
    const el = NAVF;
    if (el.tagName === 'SELECT') return navAdjust(el, el.selectedIndex >= el.options.length - 1 ? -el.selectedIndex : 1);
    if (el.matches('input[type=text], input:not([type])')) { el.focus(); el.select && el.select(); return; }
    if (el.matches('input[type=range], input[type=number]')) return;
    el.click();
    setTimeout(() => { if (NAVF && !document.contains(NAVF)) { NAVF = null; navEnsure(); } }, 120);
    return;
  }
  if ((act === 'left' || act === 'right') && NAVF && document.contains(NAVF) && navAdjust(NAVF, act === 'right' ? 1 : -1)) return;
  navMove(act);
}
PAD.onAction = navAction;
window.addEventListener('keydown', e => {
  const tg = document.activeElement || {};
  if ((e.key === 'q' || e.key === 'e' || e.key === 'PageUp' || e.key === 'PageDown') && !(tg.matches && tg.matches('input, textarea')) && acrRotate(e.key === 'e' || e.key === 'PageDown' ? 1 : -1)) { e.preventDefault(); return; }
  if (KEYHOOK && !document.querySelector('.overlay') && KEYHOOK(e)) { e.preventDefault(); return; }
  const t = document.activeElement || {};
  const typing = t.matches && t.matches('input[type=text], input:not([type]), textarea');
  const map = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
  if (map[e.key] && !typing) { e.preventDefault(); navAction(map[e.key]); }
  else if (e.key === 'Enter' && !typing && document.body.classList.contains('kbnav') && NAVF && !NAVF.matches('button')) { e.preventDefault(); navAction('ok'); }
});
window.addEventListener('mousemove', () => { if (document.body.classList.contains('kbnav')) { document.body.classList.remove('kbnav'); if (NAVF) NAVF.classList.remove('gpf'); NAVF = null; } });
// sons de l'interface
let HOVER_EL = null;
document.addEventListener('mouseover', e => { const el = e.target.closest && e.target.closest('.mi, .card, .btn, .tab, .year, .rc'); if (el && el !== HOVER_EL) { HOVER_EL = el; FX.play('move'); } });
document.addEventListener('click', e => { const el = e.target.closest && e.target.closest('.tab'); if (el) return FX.play('tab'); if (e.target.closest && e.target.closest('button, .mi, .card, .year, .rc, .helmet-opt')) FX.play('select'); }, true);
function toggleFull() { try { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen(); } catch (e) { /* */ } }
function toggleMusic() {
  const on = FX.toggleMusic();
  $('#sndwave').style.display = on ? '' : 'none'; $('#sndx').style.display = on ? 'none' : '';
  musicUi();
}

// ------------------------------------------------------------------ navigation : fleche retour, fil d'ariane cliquable
let BACK = null;     // retour « local » (etape precedente d'un assistant)
let PRESET_LEVEL = null; // championnat impose quand un mode est lance depuis l'ecran d'une categorie (F2, F3, IndyCar…)
let NAVN = 0;        // nombre de pages visitees dans l'appli (pour l'historique)
function goBack() {
  FX.play('back');
  if (document.querySelector('.overlay') && !POLL) { document.querySelectorAll('.overlay').forEach(o => o.remove()); sceneForRoute(); return; }
  if (BACK) return BACK();
  if ((location.hash || '#/') === '#/') return;
  if (NAVN > 0) { NAVN -= 2; history.back(); } else go('#/');
}
function crumbs(...parts) {
  const c = $('#crumbs'); c.innerHTML = '';
  parts.forEach((p, i) => {
    if (i) c.append(h('span', { class: 'sep' }, '/'));
    if (i === parts.length - 1) c.append(h('b', null, p));
    else if (p === 'Accueil') c.append(h('a', { onclick: () => go('#/') }, p));
    else c.append(h('span', null, p));
  });
  const b = $('#backbtn');
  if (b) b.style.display = parts.length > 1 ? '' : 'none';
  document.body.dataset.page = parts.length > 1 ? 'sub' : 'home';
  hintsUi();
}

window.addEventListener('hashchange', () => { NAVN++; route(); });
// bouton « precedent » de la souris et touche Retour arriere : meme effet que la fleche
window.addEventListener('mouseup', e => { if (e.button === 3) { e.preventDefault(); goBack(); } });
window.addEventListener('mousedown', e => { if (e.button === 3) e.preventDefault(); });
window.addEventListener('keydown', e => { if (e.key === 'Backspace' && !/INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || '')) { e.preventDefault(); goBack(); } });
// Echap ferme la fenetre ouverte, et seulement elle (sans ca, l'ecouteur « Echap = retour » de barre-du-haut.js quittait aussi la page)
window.addEventListener('keydown', e => { if (e.key === 'Escape') { const o = document.querySelector('.overlay'); if (o && !POLL) { o.remove(); sceneForRoute(); e.stopImmediatePropagation(); } } });
