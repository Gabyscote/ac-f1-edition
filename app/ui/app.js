'use strict';
/* Assetto Corsa F1 Edition — interface */

// ------------------------------------------------------------------ outils
const $ = (s, r) => (r || document).querySelector(s);
const API = {
  // le moteur se relance tout seul apres une mise a jour : une phrase claire a la place de « Failed to fetch »
  async req(p, o) { try { return await fetch('/api' + p, o); } catch (e) { throw new Error('Le moteur du launcher ne répond pas (il redémarre peut-être). Réessaie dans quelques secondes.'); } },
  async get(p) { const r = await API.req(p); const j = await r.json(); if (j && j.error) throw new Error(j.error); return j; },
  async post(p, b) { const r = await API.req(p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b || {}) }); const j = await r.json(); if (j && j.error) throw new Error(j.error); return j; },
};
// append(null) ecrirait « null » a l'ecran : les methodes d'insertion ignorent null, undefined et false
for (const proto of [Element.prototype, DocumentFragment.prototype]) for (const m of ['append', 'prepend', 'replaceChildren', 'after', 'before']) {
  const orig = proto[m]; if (!orig) continue;
  proto[m] = function (...nodes) { return orig.apply(this, nodes.filter(n => n != null && n !== false)); };
}
function h(tag, a, ...kids) {
  const el = document.createElement(tag);
  if (a) for (const [k, v] of Object.entries(a)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'style' && typeof v === 'object') { for (const [sk, sv] of Object.entries(v)) { if (sk.startsWith('--')) el.style.setProperty(sk, sv); else el.style[sk] = sv; } }
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(5)) if (k != null && k !== false) el.append(k.nodeType ? k : document.createTextNode(String(k)));
  return el;
}
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function go(hash) { if (location.hash === hash) route(); else location.hash = hash; }
function toast(msg, ok) {
  const t = h('div', { class: 'toast' + (ok ? ' ok' : '') }, msg);
  document.body.append(t);
  setTimeout(() => t.remove(), ok ? 3500 : 7000);
}
async function safe(fn) { try { return await fn(); } catch (e) { toast(e.message || String(e)); try { FX.play('error'); } catch (x) { /* */ } console.error(e); } }
const ISO3 = { bh: 'BHR', sa: 'SAU', au: 'AUS', my: 'MYS', cn: 'CHN', jp: 'JPN', us: 'USA', it: 'ITA', mc: 'MCO', es: 'ESP', ca: 'CAN', at: 'AUT', gb: 'GBR', hu: 'HUN', be: 'BEL', nl: 'NLD', az: 'AZE', sg: 'SGP', mx: 'MEX', br: 'BRA', qa: 'QAT', ae: 'ARE', tr: 'TUR', de: 'DEU', ru: 'RUS', pt: 'PRT', fr: 'FRA', kr: 'KOR', in: 'IND' };
const flag = code => { const c = code && code.length === 2 ? ISO3[code] : code; return c ? h('img', { class: 'flag', src: '/img/flag/' + c, onerror: 'this.remove()' }) : null; };
const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const fmtDate = d => { if (!d) return ''; const [y, m, dd] = d.split('-'); return (+dd) + ' ' + MONTHS[+m - 1] + ' ' + y; };
const KIND = { multi: 'Voitures d\'époque (1 modèle par écurie)', single: 'Mono-modèle (même voiture pour tous)' };
const WEATHER = [['auto', 'Réaliste (selon le circuit)'], ['clear', 'Ensoleillé'], ['few', 'Quelques nuages'], ['scattered', 'Nuages épars'], ['broken', 'Nuageux'], ['overcast', 'Couvert'], ['drizzle', 'Bruine'], ['lightrain', 'Pluie légère'], ['rain', 'Pluie'], ['heavyrain', 'Forte pluie'], ['storm', 'Orage']];
const FORMATS = [['full', 'Week-end complet', 'Essais + Qualifs + Course'], ['short', 'Week-end court', 'Essais 15 min + Qualifs courtes + Course'], ['qr', 'Qualifs + Course', ''], ['race', 'Course seule', 'Grille selon une qualif simulée']];
const DIST = [[5, '5 %'], [25, '25 %'], [35, '35 %'], [50, '50 %'], [100, '100 %']];
const NATS = { FRA: 'France', BEL: 'Belgique', CHE: 'Suisse', ITA: 'Italie', ESP: 'Espagne', GBR: 'Royaume-Uni', DEU: 'Allemagne', NLD: 'Pays-Bas', MCO: 'Monaco', PRT: 'Portugal', AUT: 'Autriche', FIN: 'Finlande', DNK: 'Danemark', SWE: 'Suède', POL: 'Pologne', USA: 'États-Unis', CAN: 'Canada', MEX: 'Mexique', BRA: 'Brésil', ARG: 'Argentine', AUS: 'Australie', NZL: 'Nouvelle-Zélande', JPN: 'Japon', CHN: 'Chine', THA: 'Thaïlande', MAR: 'Maroc', DZA: 'Algérie', TUN: 'Tunisie', SEN: 'Sénégal', CIV: 'Côte d\'Ivoire', LUX: 'Luxembourg', IRL: 'Irlande' };

let STATE = null;
let POLL = null;
let POLL_HASH = null; // page qui a ouvert le suivi de seance (course ou contre-la-montre)

const ICONS = {
  car: '<path d="M2 15.5h20"/><path d="M4 15.5l1.5-4h4l2-2.5h5l1.5 2.5h2l1 4"/><circle cx="7" cy="16.5" r="2"/><circle cx="17.5" cy="16.5" r="2"/><path d="M1.5 12.5h3M19.5 9.5h3"/>',
  career: '<path d="M3.5 15.5a8.5 8.5 0 0 1 17 0V18H10l-2.2 2.5H3.5z"/><path d="M11 11.5h9.3"/><path d="M14 18v2.5"/>',
  team: '<path d="M3 10.5 12 4l9 6.5V20H3z"/><path d="M7 20v-6h10v6"/><path d="M7 17h10"/>',
  champ: '<path d="M7.5 4h9v5.5a4.5 4.5 0 0 1-9 0z"/><path d="M7.5 6H4.5a3 3 0 0 0 3.2 3.6"/><path d="M16.5 6h3a3 3 0 0 1-3.2 3.6"/><path d="M12 14v3.5"/><path d="M8 20.5h8l-.8-3H8.8z"/>',
  quick: '<path d="M5 21V4"/><path d="M5 4h14v9H5"/><path d="M5 4h3.5v3H5zM12 4h3.5v3H12zM8.5 7H12v3H8.5zM15.5 7H19v3h-3.5zM5 10h3.5v3H5zM12 10h3.5v3H12z" fill="currentColor" stroke="none"/>',
  saves: '<path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H10l2 2.5h7.5A1.5 1.5 0 0 1 21 9v9.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z"/>',
  driver: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
  diag: '<path d="M3 12h4l2.5-6 5 12 2.5-6H21"/>',
  clock: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 13.5V9.5M12 13.5l3 2"/><path d="M9.5 3h5M12 3v3"/><path d="m18.5 6.5 1.5-1.5"/>',
  book: '<path d="M5 4.5h10a3 3 0 0 1 3 3V20H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h10"/>',
  stats: '<path d="M4 20V4"/><path d="M4 20h16"/><path d="M8 16v-5M12 16V8M16 16v-3"/>',
  multi: '<circle cx="8" cy="9" r="3.5"/><circle cx="16.5" cy="9" r="3.5"/><path d="M2 20a6 6 0 0 1 12 0M10.5 20a6 6 0 0 1 11.5 0"/>',
  flag: '<path d="M5 21V4"/><path d="M5 4h13l-2.5 4.5L18 13H5"/>',
  bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  ai: '<rect x="5" y="7" width="14" height="12" rx="2"/><path d="M12 3v4M9 12h.01M15 12h.01M9 16h6"/>',
  back: '<path d="M15 5 8 12l7 7"/>', prev: '<path d="M15 5 8 12l7 7"/>', next: '<path d="m9 5 7 7-7 7"/>',
};
function icon(name, size) { return h('span', { class: 'svgi', html: '<svg viewBox="0 0 24 24" width="' + (size || 24) + '" height="' + (size || 24) + '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + ICONS[name] + '</svg>' }); }

// ------------------------------------------------------------------ navigation au volant / manette / clavier
const FOCUSABLE = 'button:not([disabled]), select, input:not([type=hidden]):not([disabled]), .mi, .card, .tab, .year, .rc, .helmet-opt, .crumbs a, .mtile, .contcard, .qlink, .cattop, .offer';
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
  const pref = inView.find(el => el.matches('.overlay .btn.pri')) || inView.find(el => el.matches('.contcard, .mtile')) || inView.find(el => el.matches('.mi, .card.sel, .card, .tab.on')) || inView[0] || items[0];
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
  FX.init();
  if (act === 'unmapped') { toast('Volant détecté : règle ses boutons une fois dans Réglages › Son & volant (le volant pourra alors piloter les menus).', true); return; }
  if (act === 'back') return goBack();
  if (act === 'y') { if (!document.querySelector('.overlay')) go('#/showroom'); return; }
  if (act === 'start') { if (!document.querySelector('.overlay')) go('#/reglages'); return; }
  if ((act === 'prevTab' || act === 'nextTab') && typeof TAB_HOOK === 'function' && !document.querySelector('.overlay') && TAB_HOOK(act === 'nextTab' ? 1 : -1)) return;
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
  if (typeof musicUi === 'function') musicUi();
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
    else if (/^Menu/.test(p)) c.append(h('a', { onclick: () => go('#/') }, p));
    else c.append(h('span', null, p));
  });
  const b = $('#backbtn');
  if (b) b.style.display = parts.length > 1 ? '' : 'none';
  document.body.dataset.page = parts.length > 1 ? 'sub' : 'home';
  if (typeof hintsUi === 'function') hintsUi();
}
function view(...kids) { const v = $('#view'); v.innerHTML = ''; v.scrollTop = 0; v.append(...kids.flat()); return v; }

// interface legere (Reglages) : ni flou derriere les panneaux, ni fonds animes, ni animations d'entree
function applyLite(on) { document.body.classList.toggle('lite', !!on); }
try { applyLite(localStorage.getItem('acp_lite') === '1'); } catch (e) { /* */ }
async function loadState() {
  STATE = await API.get('/state');
  applyLite(STATE.settings && STATE.settings.lite);
  try { localStorage.setItem('acp_lite', STATE.settings && STATE.settings.lite ? '1' : '0'); } catch (e) { /* */ }
  const p = STATE.profile;
  $('#pnum').textContent = p.number || '';
  $('#pname').textContent = p.name;
  // Content Manager : on n'en parle que s'il manque
  $('#cmchip').hidden = !!STATE.cm;
  $('#stLeft').textContent = STATE.stats ? (STATE.stats.cars + ' voitures · ' + STATE.stats.tracks + ' circuits') : 'Analyse du contenu…';
  $('#stLeft').title = STATE.stats ? STATE.packs.length + ' saisons F1 détectées · ' + STATE.juniors.filter(j => !j.hidden).length + ' autres championnats' : '';
  const lastCareer = (STATE.saves || []).filter(x => x.type === 'career' && x.card).sort((a, b) => (b.updated || 0) - (a.updated || 0))[0];
  if ($('#psub')) $('#psub').textContent = lastCareer && lastCareer.card.team ? lastCareer.card.team : (NATS[p.nat] || 'Mon pilote');
  try { FX.init(); FX.setVolumes((STATE.settings.musicVol != null ? STATE.settings.musicVol : 35) / 100, (STATE.settings.sfxVol != null ? STATE.settings.sfxVol : 60) / 100); PAD.setMaps(STATE.settings.pad || {}); } catch (e) { /* audio indisponible */ }
  refreshAcr();
  $('#stRight').textContent = 'v' + STATE.version;
  $('#stRight').title = 'Lancement via ' + (STATE.settings.launchMethod === 'direct' ? 'acs.exe direct' : 'Content Manager (Pure + CSP)');
  return STATE;
}

// ------------------------------------------------------------------ couleur du menu = couleur de ton ecurie
// (couleur ajustee pour rester lisible : ni trop sombre, ni trop claire pour du texte blanc)
function teamTheme(hex) {
  const root = document.documentElement.style;
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  const bs = document.body && document.body.style;
  if (!m) { root.removeProperty('--red'); root.removeProperty('--red2'); root.removeProperty('--team-glow'); if (bs) { bs.removeProperty('--scene'); bs.removeProperty('--scene2'); } return; }
  let r = parseInt(m[1].slice(0, 2), 16) / 255, g = parseInt(m[1].slice(2, 4), 16) / 255, b = parseInt(m[1].slice(4, 6), 16) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b); let hh = 0, ss = 0, l = (mx + mn) / 2;
  if (mx !== mn) { const d = mx - mn; ss = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); hh = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; hh /= 6; }
  const hsl = (h, s2, l2) => 'hsl(' + Math.round(h * 360) + ', ' + Math.round(s2 * 100) + '%, ' + Math.round(l2 * 100) + '%)';
  const grey = ss < 0.18; // ecuries blanches / grises / noires : un gris acier lisible
  const s1 = grey ? 0.08 : Math.max(0.6, ss), l1 = Math.min(hh > 0.63 && hh < 0.8 ? 0.63 : 0.5, Math.max(0.4, l)); // un violet assombri vire au bleu electrique : on le garde clair
  root.setProperty('--red', hsl(hh, s1, l1));
  root.setProperty('--red2', hsl(hh, s1, Math.min(0.62, l1 + 0.1)));
  root.setProperty('--team-glow', 'hsla(' + Math.round(hh * 360) + ', ' + Math.round(s1 * 100) + '%, ' + Math.round(l1 * 100) + '%, 0.18)');
  // fond anime : teinte de l'ecurie (au lieu de la teinte de chaque menu)
  if (bs) { bs.setProperty('--scene', hsl(hh, s1, Math.min(0.55, l1 + 0.05))); bs.setProperty('--scene2', hsl(hh, grey ? 0.05 : 0.45, 0.07)); }
  try { localStorage.setItem('f1e_theme', hex); } catch (e) { /* */ }
}
try { const t = localStorage.getItem('f1e_theme'); if (t) teamTheme(t); } catch (e) { /* */ }
function themeFromSaves() {
  const last = (STATE.saves || []).filter(x => x.card && x.card.color).sort((a, b) => (b.updated || 0) - (a.updated || 0))[0];
  if (last) teamTheme(last.card.color);
}

// ------------------------------------------------------------------ accueil
let HERO_T = null;
function homeHero() {
  const p = STATE.profile;
  const last = STATE.saves[0];
  const slides = h('div', { class: 'slides' });
  const v3d = srView({ autoRotate: true, light: true }, 'hero3d');
  const cap = h('div', { class: 'cap' });
  const dots = h('div', { class: 'dots' });
  let list = [], cur = 0;
  function show(i) {
    if (!list.length) return;
    cur = (i + list.length) % list.length;
    [...slides.children].forEach((im, k) => im.classList.toggle('on', k === cur));
    [...dots.children].forEach((d, k) => d.classList.toggle('on', k === cur));
    const x = list[cur];
    cap.innerHTML = '';
    if (x.carId) { srShow(v3d, x.carId, x.skin); v3d.accent = x.color || '#e10600'; if (v3d.ctrl && v3d.ctrl.setAccent) v3d.ctrl.setAccent(v3d.accent); }
    cap.append(h('i', { style: { background: x.color } }), h('div', null, h('div', { class: 'cy' }, x.year + ' · ' + x.team), h('div', { class: 'cd' }, x.driver + (x.number ? '  #' + x.number : '')), h('div', { class: 'cc' }, x.car)));
  }
  function restart() { if (HERO_T) clearInterval(HERO_T); HERO_T = setInterval(() => { if (!document.body.contains(slides)) { clearInterval(HERO_T); HERO_T = null; return; } if (v3d.classList.contains('sr-loading') || document.hidden || !document.hasFocus()) return; show(cur + 1); }, 14000); }
  API.get('/showcase').then(r => {
    list = r;
    list.forEach((x, k) => {
      const im = h('img', { class: 'car', src: x.img, loading: k < 2 ? 'eager' : 'lazy' });
      im.addEventListener('error', () => { const j = list.indexOf(x); if (j >= 0) { list.splice(j, 1); im.remove(); dots.children[j] && dots.children[j].remove(); } });
      slides.append(im);
      dots.append(h('b', { onclick: () => { show(k); restart(); } }));
    });
    show(0); restart();
  }).catch(() => {});
  return h('div', { class: 'hero' }, slides, v3d, h('div', { class: 'shade' }),
    h('div', { class: 'hnav' }, h('button', { class: 'arr', title: 'Précédente', onclick: () => { show(cur - 1); restart(); } }, icon('prev', 22)), h('button', { class: 'arr', title: 'Suivante', onclick: () => { show(cur + 1); restart(); } }, icon('next', 22))),
    cap, dots,
    h('div', { class: 'info' },
      h('div', { class: 'big' }, p.name.split(' ')[0], ' ', h('span', null, (p.name.split(' ').slice(1).join(' ') || '').toUpperCase())),
      h('div', { class: 'row mt' }, h('span', { class: 'badge red' }, '#' + (p.number || '?')), flag(p.nat), h('span', { class: 'muted' }, NATS[p.nat] || p.nat)),
      last ? h('div', { class: 'row mt' },
        h('button', { class: 'btn pri big', onclick: () => go('#/partie/' + last.id) }, 'Continuer ▸'),
        h('div', null, h('div', { class: 'h', style: { fontSize: '18px' } }, last.name), h('div', { class: 'muted small' }, last.summary))) : null));
}

function renderHome() {
  crumbs('Menu principal');
  renderCatHome(homeCat()); // nouvel ecran principal par categorie : voir categories.js
  setTimeout(() => { if ((location.hash || '#/') === '#/') firstRunCheck(); }, 900);
}

// ------------------------------------------------------------------ choix de saison
// Autres championnats (F4, F3, F2, Super Formula, IndyCar, Formula E) : une carte par voiture installee
function seriesYears(v) { return v.until ? (v.until > v.year ? v.year + '–' + v.until : String(v.year)) : 'depuis ' + v.year; }
function seriesCards(j, onPick, selected) {
  return h('div', null, j.desc ? h('div', { class: 'muted small mt' }, j.desc) : null,
    h('div', { class: 'cards mt' }, (j.variants || []).map(v => h('div', { class: 'card' + (selected === v.id ? ' sel' : ''), onclick: () => onPick({ id: v.id, series: true, level: j.level }) },
      h('div', { class: 'ti' }, v.carName),
      h('div', { class: 'muted small' }, j.title + ' · voitures ' + seriesYears(v)),
      h('div', { class: 'row mt' }, h('span', { class: 'badge ok' }, v.drivers + ' pilotes'), h('span', { class: 'badge' }, 'Mono-modèle'))))));
}

// Catalogue des saisons par categorie : Formule 1 (saisons + F1 installees a l'unite, par annee), F2, F3, F4, autres championnats, F1 classiques
function seasonCatalog(opts) {
  opts = opts || {};
  const packs = STATE.packs.filter(p => !opts.filter || opts.filter(p));
  const series = opts.series === false ? [] : (STATE.juniors || []).filter(j => (j.variants || []).length);
  const strip = t => String(t || '').replace(/^\d{4}\s*[—-]\s*/, '');
  const f1 = packs.map(p => ({ id: p.id, year: p.year, label: strip(p.title || p.label), sub: p.kind === 'multi' ? p.officialTeams + ' écuries' : 'mono-modèle', pack: p }));
  for (const j of series.filter(j => j.hidden)) for (const v of j.variants) f1.push({ id: v.id, year: v.year, label: v.carName, sub: 'voiture seule · ' + v.drivers + ' pilotes', variant: v, level: j.level });
  const cats = [{ key: 'F1', title: 'Formule 1', byYear: true, entries: f1 }];
  for (const j of series.filter(j => !j.hidden)) cats.push({ key: j.level, title: j.title, byYear: j.byYear, desc: j.desc,
    entries: j.variants.map(v => ({ id: v.id, year: v.year, label: v.carName, sub: (j.byYear ? '' : j.title + ' · voitures ') + seriesYears(v) + ' · ' + v.drivers + ' pilotes', variant: v, level: j.level })) });
  // categorie imposee (mode lance depuis l'ecran d'une categorie) : on ne montre qu'elle
  if (opts.only) { const one = cats.filter(c => c.key === opts.only); if (one.length) return one; }
  return cats;
}
function catOf(cats, sel) { return (cats.find(c => c.entries.some(e => e.id === sel)) || cats[0]); }

// Selecteur compact categorie -> annee -> voitures (showroom, saison suivante de carriere) : tient sans faire defiler
function compactPicker(sel, onPick, opts) {
  opts = opts || {};
  const cats = seasonCatalog(opts);
  let cat = catOf(cats, sel).key;
  const ent = cats.find(c => c.key === cat).entries.find(e => e.id === sel);
  const yearOf = {}; if (ent) yearOf[cat] = ent.year;
  const wrap = h('div', { class: 'cpick' });
  function draw() {
    wrap.innerHTML = '';
    const C = cats.find(c => c.key === cat);
    if (cats.length > 1) wrap.append(h('div', { class: 'seg' }, cats.map(c => h('button', { class: cat === c.key ? 'on' : '', onclick: () => { cat = c.key; draw(); } }, c.title))));
    let list = C.entries;
    if (C.byYear) {
      const years = Array.from(new Set(list.map(e => e.year))).sort((a, b) => a - b);
      if (!years.includes(yearOf[cat])) yearOf[cat] = years[years.length - 1];
      wrap.append(h('div', { class: 'years sm' }, years.map(y => h('div', { class: 'year' + (y === yearOf[cat] ? ' sel' : ''), onclick: () => { yearOf[cat] = y; draw(); } }, y))));
      list = list.filter(e => e.year === yearOf[cat]);
    }
    wrap.append(h('div', { class: 'pkchips' }, list.map(e => h('button', { class: 'pkchip' + (e.id === sel ? ' on' : ''), onclick: () => { sel = e.id; draw(); onPick(e.id, e.pack ? { level: 'F1', pack: e.pack } : { level: e.level, variant: e.variant }); } },
      h('b', null, e.label), h('small', null, e.sub)))));
  }
  draw();
  return wrap;
}

function seasonPicker(onPick, opts) {
  opts = opts || {};
  const cats = seasonCatalog(opts);
  let cat = catOf(cats, opts.selected).key;
  const ent = cats.find(c => c.key === cat).entries.find(e => e.id === opts.selected);
  const yearOf = {}; if (ent) yearOf[cat] = ent.year;
  const wrap = h('div');
  function draw() {
    wrap.innerHTML = '';
    const C = cats.find(c => c.key === cat);
    if (cats.length > 1) wrap.append(h('div', { class: 'seg mb' }, cats.map(c => h('button', { class: cat === c.key ? 'on' : '', onclick: () => { cat = c.key; draw(); } }, c.title))));
    if (C.desc && !C.byYear) wrap.append(h('div', { class: 'muted small mb' }, C.desc));
    let list = C.entries;
    if (C.byYear) {
      const years = Array.from(new Set(list.map(e => e.year))).sort((a, b) => b - a);
      if (!years.includes(yearOf[cat])) yearOf[cat] = years[0];
      wrap.append(h('div', { class: 'years' }, years.map(y => h('div', { class: 'year' + (y === yearOf[cat] ? ' sel' : ''), onclick: () => { yearOf[cat] = y; draw(); } }, y))));
      list = list.filter(e => e.year === yearOf[cat]);
    }
    wrap.append(h('div', { class: 'cards mt' }, list.map(e => {
      const p = e.pack;
      const pv = p ? p.preview : e.variant && e.variant.preview;
      return h('div', { class: 'card' + (pv ? ' imgc' : '') + (opts.selected === e.id ? ' sel' : ''), onclick: () => onPick(p || { id: e.id, series: true, level: e.level }) },
        pv ? h('div', { class: 'cimg', style: { backgroundImage: 'url("' + pv + '")' } }) : null,
        h('div', { class: 'ti' }, p ? p.label : e.label),
        h('div', { class: 'muted small' }, p ? (KIND[p.kind] || p.kind) : e.sub),
        p ? h('div', { class: 'row mt' }, h('span', { class: 'badge' + (p.complete ? ' ok' : ' warn') }, p.officialTeams + '/' + p.expectedTeams + ' écuries'),
          h('span', { class: 'badge' }, p.drivers + ' pilotes'), null)
          : h('div', { class: 'row mt' }, h('span', { class: 'badge' }, 'Mono-modèle')));
    })));
  }
  draw();
  return wrap;
}

// ------------------------------------------------------------------ choix d'ecurie

// ------------------------------------------------------------------ scene « showroom virtuel » (style jeu F1) : fond clair teinte par l'ecurie,
// voiture en 3D, bandeau des ecuries en bas ; clic sur l'ecurie choisie -> choix du pilote
// nom lisible d'une livree speciale (cle = circuit ou occasion)
function specialName(k) {
  const c = (STATE.circuits || []).find && (STATE.circuits || []).find(x => x.id === k);
  if (c && c.name) return c.name;
  return String(k || '').replace(/[_-]+/g, ' ').replace(/\b\w/g, m => m.toUpperCase());
}
function teamStage(pack, opts) {
  opts = opts || {};
  const teams = pack.teams.filter(t => t.official || opts.all);
  const S = { i: Math.max(0, teams.findIndex(t => opts.sel && opts.sel.team === t.id)), seat: (opts.sel && opts.sel.seat) || 0, vi: -1 };
  const v = srView({ autoRotate: true, light: true }, 'stage3d');
  if (opts.present) v.acrMode = 'present';
  const head = h('div', { class: 'st-head' });
  const strip = h('div', { class: 'st-strip' });
  const side = h('div', { class: 'st-side' });
  const nav = h('div', { class: 'st-nav' }, h('button', { class: 'st-arr', onclick: () => move(-1) }, '‹'), strip, h('button', { class: 'st-arr', onclick: () => move(1) }, '›'));
  const root = h('div', { class: 'stage', tabindex: 0 }, v, head, side, nav);
  // pilotes de l'ecurie + tes propres livrees pour elle
  const choices = t => t.drivers.concat((t.own || []).map(o => ({ name: 'Ta livrée', car: o.car, skin: o.skin, own: true, title: o.name })));
  function cur() {
    const t = teams[S.i]; const l = choices(t); const d = l[S.seat] || t.drivers[0];
    // livree speciale choisie (Grand Prix particulier)
    const sv = d && S.vi >= 0 && (d.variants || [])[S.vi];
    return { t, d: sv ? Object.assign({}, d, { car: sv.car, skin: sv.skin, special: sv.circuit }) : d };
  }
  // livrees choisies dans « Toutes les livrees » : elles restent a cote des pilotes (3 dernieres), comme un choix normal
  // bouton photo <-> modele 3D (si la voiture a une photo ; sinon c'est deja la 3D)
  const modeBtn = (car, skin) => {
    if (!car || ACR.get(car + '|' + (skin || '')) == null) return null;
    const b = h('button', { class: 'chip-btn light', title: 'Basculer entre la photo et le modèle 3D (si la voiture le permet)' }, v.want3d ? '📷 Photo' : '🧊 Vue 3D');
    b.onclick = () => { v.want3d = !v.want3d; b.textContent = v.want3d ? '📷 Photo' : '🧊 Vue 3D'; if (v.srLast) srShow(v, v.srLast[0], v.srLast[1]); };
    return b;
  };
  function drawStrip(anim) {
    strip.innerHTML = '';
    const ex = S.extra && S.extra.car === pack.car ? S.extra : null;
    if (ex) {
      const nm = ex.own ? 'Ta livrée' : (ex.team || ex.label || 'Livrée');
      strip.append(h('div', { class: 'st-tile' + (S.custom ? ' on' : ''), style: { '--tc': ex.color || '#e10600' }, title: nm, onclick: () => root.showLivery(ex) },
        h('div', { class: 'st-word' }, '🎨 ' + nm), h('div', { class: 'muted small' }, [ex.driver, ex.number ? '#' + ex.number : ''].filter(Boolean).join(' ') || ex.label || '')));
    }
    teams.forEach((x, k) => {
      const word = h('div', { class: 'st-word' }, x.name);
      // ecuries generiques (« Équipe 3 ») et modeles d'endurance : pas de logo a chercher
      const noLogo = pack.kind === 'endurance' || /^(Équipe|Equipe|Team)\s*\d+$/i.test(x.name || '');
      const logo = noLogo ? null : h('img', { src: '/img/teamlogo/' + encodeURIComponent(x.fullName || x.name) + '?alt=' + encodeURIComponent(x.name), alt: '' });
      if (logo) logo.onerror = () => { logo.remove(); word.classList.add('big'); }; else word.classList.add('big');
      const tile = h('div', { class: 'st-tile' + (!S.custom && k === S.i ? ' on' : ''), style: { '--tc': x.color || '#333' }, title: x.name, onclick: () => { if (!S.custom && k === S.i) choose(); else { S.i = k; recall(); draw(true); } } },
        logo, word);
      strip.append(tile);
    });
    const on = strip.querySelector('.st-tile.on');
    if (on) requestAnimationFrame(() => strip.scrollTo({ left: on.offsetLeft - strip.clientWidth / 2 + on.offsetWidth / 2, behavior: anim ? 'smooth' : 'auto' }));
  }
  function draw(anim) {
    S.custom = null;
    const { t, d } = cur();
    root.style.setProperty('--tc', t.color || '#e10600');
    head.innerHTML = '';
    head.className = 'st-head' + (anim ? ' swap' : '');
    head.append(h('span', { class: 'st-tag' }, opts.tag || 'Showroom virtuel'), h('div', { class: 'st-name' }, t.fullName || t.name),
      h('div', { class: 'st-sub' }, (pack.title || pack.label) + ' · ' + t.carName + (d ? ' · ' + d.name + (d.number ? ' #' + d.number : '') + (d.special ? ' · livrée spéciale ' + specialName(d.special) : '') : '')));
    side.innerHTML = '';
    const chs = choices(t);
    const pickSeat = i => { S.seat = (i + chs.length) % chs.length; S.vi = -1; memo(); draw(true); FX.play('move'); };
    const label = dd => dd.own ? '★ Ta livrée' : [flag(dd.nat), dd.name.split(' ').pop(), dd.number ? ' #' + dd.number : ''];
    // beaucoup de livrees (Hypercar, GT3...) : un selecteur ‹ livree k / N › et une grille d'apercus, au lieu d'une rangee de puces
    side.append(...[...(chs.length > 3 ? [h('div', { class: 'lv-step' },
        h('button', { class: 'lv-b', title: 'Livrée précédente', onclick: () => pickSeat(S.seat - 1) }, '‹'),
        h('button', { class: 'lv-cur', title: 'Voir toutes les livrées', onclick: () => liveryPicker(t, chs) }, h('b', null, (dd => dd.own ? '★ Ta livrée' : (dd.number ? '#' + dd.number + ' ' : '') + dd.name)(chs[S.seat] || chs[0])), h('small', null, (S.seat + 1) + ' / ' + chs.length)),
        h('button', { class: 'lv-b', title: 'Livrée suivante', onclick: () => pickSeat(S.seat + 1) }, '›'))]
      : chs.map((dd, i) => h('button', { class: 'chip-btn light' + (i === S.seat ? ' on' : ''), title: dd.title || '', onclick: () => { S.seat = i; S.vi = -1; memo(); draw(true); } }, label(dd)))),
      // livrees speciales de l'ecurie (tous ses pilotes) : fenetre avec les apercus, comme pour les autres livrees
      (() => {
        const n = t.drivers.reduce((s, dd) => s + (dd.variants || []).length, 0);
        if (!n) return null;
        return h('button', { class: 'chip-btn light' + (S.vi >= 0 ? ' on' : ''), title: 'Voir les livrées spéciales', onclick: () => specialPicker(t) }, '✨ Livrées spéciales (' + n + ')');
      })(),
      modeBtn(d && d.car, d && d.skin),
      h('button', { class: 'chip-btn light pri', onclick: () => choose() }, opts.pickLabel || 'Voir les pilotes ▸')].filter(Boolean));
    drawStrip(anim);
    v.accent = t.color || '#e10600'; if (v.ctrl && v.ctrl.setAccent) v.ctrl.setAccent(v.accent);
    if (d) srShow(v, d.car, d.skin);
    // livrees voisines (ecuries suivante / precedente, autre pilote) : chargees d'avance
    clearTimeout(root._pre);
    root._pre = setTimeout(() => {
      const n = teams.length; if (!n) return;
      const out = [];
      for (const dd of t.drivers) out.push(dd);
      for (const off of [1, -1, 2, -2, 3]) { const x = teams[((S.i + off) % n + n) % n]; if (x && x.drivers[0]) out.push(x.drivers[0]); }
      out.forEach(dd => acrPrefetch(dd.car, dd.skin));
    }, 350);
  }
  function move(k) { S.i = (S.i + k + teams.length) % teams.length; recall(); draw(true); FX.play('move'); }
  // derniere livree regardee pour chaque ecurie (livree speciale comprise) : remise la prochaine fois
  const MEMK = 'f1e_showroom_livree';
  const memKey = t => (pack.id || pack.title || '') + '|' + t.id;
  function memo() {
    if (opts.onPick) return;
    try { const m = JSON.parse(localStorage.getItem(MEMK) || '{}'); const t = teams[S.i]; const d = cur().d; m[memKey(t)] = { seat: S.seat, skin: S.vi >= 0 ? d.skin : null }; localStorage.setItem(MEMK, JSON.stringify(m)); } catch (e) { /* */ }
  }
  function recall() {
    S.seat = 0; S.vi = -1;
    if (opts.onPick) return;
    try {
      const t = teams[S.i]; const m = (JSON.parse(localStorage.getItem(MEMK) || '{}'))[memKey(t)];
      if (!m) return;
      const l = choices(t);
      if (m.seat >= 0 && m.seat < l.length) S.seat = m.seat;
      if (m.skin) S.vi = ((l[S.seat] || {}).variants || []).findIndex(v => v.skin === m.skin);
    } catch (e) { /* */ }
  }
  // toutes les livrees d'une voiture : grille d'apercus, par pages (rien ne defile)
  function liveryPicker(t, chs) {
    const ov = h('div', { class: 'overlay', onclick: e => { if (e.target === ov) ov.remove(); } });
    const grid = h('div', { class: 'lvp-grid' }), pg = h('span', { class: 'pg-t' });
    const per = 12, pages = Math.ceil(chs.length / per);
    let p0 = Math.floor(S.seat / per);
    const show = k => { p0 = (k + pages) % pages; pg.textContent = (p0 + 1) + ' / ' + pages;
      grid.replaceChildren(...chs.slice(p0 * per, p0 * per + per).map((dd, j) => { const i = p0 * per + j;
        return h('button', { class: 'lvp-c' + (i === S.seat ? ' on' : ''), onclick: () => { ov.remove(); S.seat = i; S.vi = -1; memo(); draw(true); } },
          h('div', { class: 'lvp-img', style: { backgroundImage: 'url("/img/car/' + encodeURIComponent(dd.car || t.car || '') + '/' + encodeURIComponent(dd.skin || '') + '/preview.jpg")' } }),
          h('b', null, dd.own ? '★ Ta livrée' : (dd.number ? '#' + dd.number + ' ' : '') + dd.name), h('small', null, dd.title || t.name || '')); })); };
    const box = h('div', { class: 'modal lvp' },
      h('div', { class: 'row' }, h('h2', { class: 'grow' }, (t.fullName || t.name) + ' · ' + chs.length + ' livrées'), h('button', { class: 'btn ghost', onclick: () => ov.remove() }, 'Fermer ✕')),
      grid, pages > 1 ? h('div', { class: 'pager' }, h('button', { class: 'pg-b', onclick: () => { FX.play('tab'); show(p0 - 1); } }, '‹'), pg, h('button', { class: 'pg-b', onclick: () => { FX.play('tab'); show(p0 + 1); } }, '›')) : null);
    box.addEventListener('wheel', e => { if (pages > 1 && Math.abs(e.deltaY) > 4) { e.preventDefault(); show(p0 + (e.deltaY > 0 ? 1 : -1)); } }, { passive: false });
    ov.append(box); document.body.append(ov); show(p0);
  }
  function specialPicker(t) {
    const ov = h('div', { class: 'overlay', onclick: e => { if (e.target === ov) ov.remove(); } });
    const pick = (seat, vi) => { ov.remove(); S.seat = seat; S.vi = vi; memo(); draw(true); };
    const tiles = [];
    t.drivers.forEach((dd, seat) => {
      const cur0 = S.seat === seat;
      tiles.push(h('div', { class: 'lv' + (cur0 && S.vi < 0 ? ' on' : ''), onclick: () => pick(seat, -1) },
        h('div', { class: 'lv-img', style: { backgroundImage: 'url("/img/car/' + encodeURIComponent(dd.car) + '/' + encodeURIComponent(dd.skin) + '/preview.jpg")' } }),
        h('div', { class: 'lv-t' }, h('b', null, dd.name)), h('div', { class: 'muted small' }, 'Livrée normale')));
      (dd.variants || []).forEach((v, k) => tiles.push(h('div', { class: 'lv' + (cur0 && S.vi === k ? ' on' : ''), onclick: () => pick(seat, k) },
        h('div', { class: 'lv-img', style: { backgroundImage: 'url("/img/car/' + encodeURIComponent(v.car) + '/' + encodeURIComponent(v.skin) + '/preview.jpg")' } }),
        h('div', { class: 'lv-t' }, h('span', { class: 'badge red' }, '✨'), h('b', null, dd.name)), h('div', { class: 'muted small' }, 'Livrée spéciale ' + specialName(v.circuit)))));
    });
    ov.append(h('div', { class: 'modal', style: { width: 'min(1100px, 94vw)', maxHeight: '88vh', overflow: 'auto', '--tc': t.color } },
      h('div', { class: 'row' }, h('h2', { class: 'grow' }, 'Livrées spéciales — ' + (t.fullName || t.name)), h('button', { class: 'btn ghost', onclick: () => ov.remove() }, 'Fermer ✕')),
      h('div', { class: 'lv-grid mt' }, tiles)));
    document.body.append(ov);
  }
  // choix du pilote (deux cartes)
  function choose() {
    const { t } = cur();
    const ov = h('div', { class: 'overlay', onclick: e => { if (e.target === ov) ov.remove(); } });
    ov.append(h('div', { class: 'modal st-pick', style: { '--tc': t.color } }, h('div', { class: 'st-tag' }, t.fullName || t.name), h('h2', null, opts.pickTitle || 'Choisis ton pilote'),
      h('div', { class: 'st-drivers' }, t.drivers.map((dd, i) => h('div', { class: 'st-drv' + (i === S.seat ? ' on' : ''), onclick: () => { ov.remove(); S.seat = i; S.vi = -1; draw(true); if (opts.onPick) opts.onPick(t, i); } },
        h('div', { class: 'num' }, dd.number || ''), h('div', { class: 'nm' }, dd.name), h('div', { class: 'muted' }, flag(dd.nat), NATS[dd.nat] || dd.nat || ''),
        dd.rating ? h('div', { class: 'small muted mt' }, 'Niveau ' + Math.round(dd.rating)) : null,
        h('div', { class: 'act' }, opts.onPick ? (opts.pickVerb || 'Prendre sa place') : 'Voir sa livrée')))),
      h('div', { class: 'footer-actions' }, h('button', { class: 'btn ghost', onclick: () => ov.remove() }, 'Retour'))));
    document.body.append(ov);
  }
  root.addEventListener('keydown', e => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); move(e.key === 'ArrowRight' ? 1 : -1); }
    if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); choose(); }
  });
  if (!opts.sel) recall();
  draw(false);
  setTimeout(() => root.focus({ preventScroll: true }), 50);
  // la scene tient dans l'ecran : pas besoin de defiler pour atteindre les ecuries / le bouton
  const fit = () => {
    if (!document.body.contains(root)) { window.removeEventListener('resize', fit); return; }
    const top = root.getBoundingClientRect().top;
    const fa = Array.from(document.querySelectorAll('.footer-actions')).find(x => !x.closest('.overlay'));
    const foot = fa ? Math.max(70, fa.offsetHeight + 12) : 22;
    root.style.height = Math.max(360, Math.round(window.innerHeight - top - foot)) + 'px';
  };
  requestAnimationFrame(() => requestAnimationFrame(fit));
  setTimeout(fit, 300);
  window.addEventListener('resize', fit);
  KEYHOOK = e => {
    if (!document.body.contains(root)) return false;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { move(e.key === 'ArrowRight' ? 1 : -1); return true; }
    if (e.key === 'Enter' && !/INPUT|SELECT|TEXTAREA|BUTTON/.test((document.activeElement || {}).tagName || '')) { choose(); return true; }
    return false;
  };
  root.current = () => S.custom ? { t: { name: S.custom.team, fullName: S.custom.team, color: S.custom.color }, d: { car: S.custom.car, skin: S.custom.skin, name: S.custom.label } } : cur();
  root.redraw = () => S.custom ? root.showLivery(S.custom) : draw(false);
  // affiche une livree precise (toutes les livrees d'une voiture) ; les fleches ou le bandeau reviennent aux ecuries
  root.showLivery = l => {
    S.custom = l;
    S.extra = l; // une seule vignette « livree choisie » : la suivante remplace la precedente
    root.style.setProperty('--tc', l.color || '#e10600');
    head.innerHTML = '';
    head.className = 'st-head swap';
    head.append(h('span', { class: 'st-tag' }, l.own ? 'Ta livrée' : 'Livrée'), h('div', { class: 'st-name' }, l.team || l.label),
      h('div', { class: 'st-sub' }, (pack.carName || pack.title || '') + ' · ' + ([l.driver, l.number ? '#' + l.number : ''].filter(Boolean).join(' ') || l.label)));
    side.innerHTML = '';
    side.append(...[modeBtn(l.car, l.skin), h('button', { class: 'chip-btn light pri', onclick: () => { S.custom = null; draw(true); } }, '◂ Retour aux écuries')].filter(Boolean));
    drawStrip(true);
    srShow(v, l.car, l.skin);
  };
  root.setPack = p => { pack = p; S.extra = null; S.custom = null; teams.length = 0; teams.push(...p.teams.filter(t => t.official || opts.all)); S.i = 0; recall(); draw(true); };
  return root;
}

// Autres championnats : rouler avec n'importe quelle livree de la voiture (tes livrees perso en premier)
function liveryGrid(pack, sel, onPick, opts) {
  opts = opts || {};
  const list = pack.liveries || [];
  if (!list.length) return null;
  let showAll = false;
  const wrap = h('div', { class: 'mt' });
  function draw() {
    wrap.innerHTML = '';
    const own = list.filter(l => l.own);
    const shown = showAll ? list : own.concat(list.filter(l => !l.own)).slice(0, Math.max(12, own.length));
    wrap.append(h('div', { class: 'row' }, h('h3', { class: 'grow' }, opts.title || 'Ou roule avec la livrée de ton choix'), h('span', { class: 'muted small' }, list.length + ' livrées installées')),
      h('div', { class: 'muted small mb' }, opts.desc || 'Tu cours avec cette livrée telle quelle, dans ta propre écurie ; le reste du plateau est formé avec les autres pilotes de la catégorie.'),
      h('div', { class: 'lv-grid' }, shown.map(l => h('div', { class: 'lv' + (sel === l.skin ? ' on' : ''), onclick: () => onPick(l) },
        h('div', { class: 'lv-img', style: { backgroundImage: 'url("' + l.preview + '")' } }),
        h('div', { class: 'lv-t' }, l.own ? h('span', { class: 'badge red' }, 'Ta livrée') : null, h('b', null, l.team || l.label)),
        h('div', { class: 'muted small' }, [l.driver, l.number ? '#' + l.number : ''].filter(Boolean).join(' ') || l.label)))),
      !showAll && list.length > shown.length ? h('button', { class: 'btn sm mt', onclick: () => { showAll = true; draw(); } }, 'Voir les ' + list.length + ' livrées') : null);
  }
  draw();
  return wrap;
}

// bouton « Rouler avec une autre livrée » (fenetre avec toutes les livrees)
function liveryButton(pack, sel, onPick) {
  if (!(pack.liveries || []).length) return null;
  return h('button', { class: 'btn sm', onclick: () => {
    const ov = h('div', { class: 'overlay', onclick: e => { if (e.target === ov) ov.remove(); } });
    ov.append(h('div', { class: 'modal', style: { width: 'min(1100px, 94vw)', maxHeight: '88vh', overflow: 'auto' } },
      h('div', { class: 'row' }, h('h2', { class: 'grow' }, pack.carName || pack.title), h('button', { class: 'btn ghost', onclick: () => ov.remove() }, 'Fermer ✕')),
      liveryGrid(pack, sel, l => { ov.remove(); onPick(l); })));
    document.body.append(ov);
  } }, '🎨 Rouler avec une autre livrée (' + pack.liveries.length + ')');
}

function teamPicker(pack, sel, onPick, opts) {
  opts = opts || {};
  if (opts.preview !== false) return teamStage(pack, { sel, all: opts.all, tag: 'Choix de l\'écurie', pickLabel: 'Choisir cette écurie ▸', pickTitle: 'Quel baquet veux-tu ?', pickVerb: 'Prendre sa place', onPick: (t, i) => onPick(t, i) });
  const wrap = h('div', { class: 'teamgrid' });
  const teams = pack.teams.filter(t => t.official || opts.all);
  // apercu 3D : la voiture de l'ecurie survolee
  const pv = opts.preview === false ? null : srView({ autoRotate: true }, 'picker');
  const cap = h('div', { class: 'tp-cap' });
  let hoverT = null;
  const preview = t => {
    if (!pv) return;
    clearTimeout(hoverT);
    hoverT = setTimeout(() => {
      const d = t.drivers[(sel && sel.team === t.id && sel.seat) || 0] || t.drivers[0];
      cap.innerHTML = ''; cap.style.setProperty('--tc', t.color);
      cap.append(h('b', null, t.fullName || t.name), h('small', null, t.carName + (d ? ' · ' + d.name : '')));
      if (d) srShow(pv, d.car, d.skin);
    }, 220);
  };
  for (const t of teams) {
    const d0 = t.drivers[0];
    const card = h('div', { class: 'card' + (sel && sel.team === t.id ? ' sel' : ''), style: { paddingLeft: '18px' } },
      h('div', { class: 'stripe', style: { background: t.color } }),
      h('div', { class: 'row' }, h('div', { class: 'ti grow' }, t.name), h('span', { class: 'badge' }, 'Rang ' + (t.rank + 1))),
      h('div', { class: 'muted small' }, t.carName),
      d0 ? h('img', { class: 'pv', src: d0.preview, loading: 'lazy', onerror: 'this.style.visibility="hidden"' }) : null,
      h('div', { class: 'col', style: { gap: '6px' } }, t.drivers.map((d, i) => h('button', {
        class: 'btn sm' + (sel && sel.team === t.id && sel.seat === i ? ' pri' : ''),
        onclick: (e) => { e.stopPropagation(); onPick(t, i); },
      }, 'Remplacer ', flag(d.nat), d.name, d.rating ? ' (' + Math.round(d.rating) + ')' : ''))));
    card.addEventListener('click', () => onPick(t, t.drivers.length > 1 && (t.drivers[0].rating || 0) > (t.drivers[1].rating || 0) ? 1 : 0));
    card.addEventListener('mouseenter', () => preview(t));
    wrap.append(card);
  }
  if (!pv) return wrap;
  preview(teams.find(t => sel && sel.team === t.id) || teams[0]);
  return h('div', { class: 'tpick' }, h('div', { class: 'tp-view' }, pv, cap), wrap);
}


// ------------------------------------------------------------------ showroom 3D (vraies voitures d'AC)
function whenShowroom() { return window.Showroom ? Promise.resolve(window.Showroom) : new Promise(r => addEventListener('showroom-ready', () => r(window.Showroom), { once: true })); }
// Visionneuse 3D : el.ready -> controleur { show(car, skin), showHelmet(family, src), view(angle) }
function srView(opts, cls) {
  const el = h('div', { class: 'sr ' + (cls || '') }, h('div', { class: 'sr-spin' }, h('i'), h('span', null, 'Préparation du modèle 3D…')), h('div', { class: 'sr-err' }, 'Modèle 3D indisponible pour cette voiture'));
  // le moteur 3D (lourd) n'est charge que s'il sert vraiment : une livree photographiee s'affiche sans lui
  let pm = null;
  Object.defineProperty(el, 'ready', { get() {
    if (!pm) pm = whenShowroom().then(SR => { el.ctrl = SR.mount(el, opts || {}); if (el.accent && el.ctrl.setAccent) el.ctrl.setAccent(el.accent); return el.ctrl; });
    return pm;
  } });
  return el;
}
// Vues 360° deja rendues par Assetto Corsa : elles remplacent la 3D partout (meme rendu pour toutes les voitures)
const COMPC = new Map(); // vue composee (photo + reflet) de chaque livree deja affichee, pour y revenir sans recalcul
let ACR = new Map();
let ACR_DONE = false, ACR_WAIT = null;
async function refreshAcr() { try { const l = await API.get('/acrender/index'); ACR = new Map(l.map(x => [x.car + '|' + x.skin, x.v])); } catch (e) { /* */ } ACR_DONE = true; }
// statut d'une photo (images, meta) memorise : plus d'aller-retour serveur quand on revient sur une livree
const ACR_STAT = new Map();
function acrStatus(car, skin) {
  const k = car + '|' + skin + '|' + (ACR.get(car + '|' + skin) || 0);
  if (!ACR_STAT.has(k)) { const p = API.get('/acrender/status?car=' + encodeURIComponent(car) + '&skin=' + encodeURIComponent(skin)); p.catch(() => ACR_STAT.delete(k)); ACR_STAT.set(k, p); }
  return ACR_STAT.get(k);
}
// prechargement (cache du navigateur) des photos des livrees voisines : le changement est alors instantane
const ACR_PRE = [];
function acrPrefetch(car, skin) {
  if (!car || !skin || !ACR_DONE || ACR.get(car + '|' + skin) == null) return;
  acrStatus(car, skin).then(s => {
    const f = (s.frames || [])[0];
    if (!f || s.video || (s.frames || []).length > 1) return;
    const base = '/img/acrender/' + encodeURIComponent(car) + '/' + encodeURIComponent(skin) + '/', q = '?v=' + (s.v || 0);
    const urls = [base + f + q];
    if (s.meta && s.meta.mirror) urls.push(base + f.replace(/\.(jpg|png)$/, '_m.$1') + q);
    if (s.meta && s.meta.fast && /\.jpg$/.test(f)) { urls.push(base + f.replace(/\.jpg$/, '_a.jpg') + q); urls.push(base + f.replace(/\.jpg$/, '_m_a.jpg') + q); }
    for (const u of urls) { const im = new Image(); im.src = u; ACR_PRE.push(im); if (im.decode) im.decode().catch(() => {}); }
    while (ACR_PRE.length > 48) ACR_PRE.shift();
  }).catch(() => {});
}
function srShow(el, car, skin) {
  if (!el || !car) return;
  // liste des photos pas encore chargee (ouverture du launcher) : on attend pour ne pas afficher la 3D en attendant
  if (!ACR_DONE) { el.srWant = [car, skin]; (ACR_WAIT = ACR_WAIT || refreshAcr()).then(() => { if (el.srWant && el.srWant[0] === car && el.srWant[1] === skin) srShow(el, car, skin); }); return; }
  el.srWant = null;
  el.srLast = [car, skin];
  const v = ACR.get(car + '|' + (skin || ''));
  if (el.still) el.still.style.display = 'none';
  // pas de photo 360° (ex. ta livree) : image 2D de la livree par defaut, la 3D reste a un clic
  if (v == null && el.prefer2d && !el.want3d) {
    el.classList.remove('acr-mode', 'sr-error', 'sr-loading'); el.acrToken = (el.acrToken || 0) + 1;
    if (!el.still) { el.still = h('img', { class: 'sr-still', alt: '' }); el.append(el.still); }
    const tok = (el.stillTok = (el.stillTok || 0) + 1);
    el.still.onerror = () => { if (tok === el.stillTok) { el.still.style.display = 'none'; el.want3d = true; srShow(el, car, skin); } };
    el.still.src = '/img/car/' + encodeURIComponent(car) + '/' + encodeURIComponent(skin || '') + '/preview.jpg';
    el.still.style.display = 'block';
    return;
  }
  if (v != null && !el.want3d) {
    el.classList.add('acr-mode'); el.classList.remove('sr-error', 'sr-loading');
    if (!el.acr) { el.acr = acRenderCanvas(); el.append(el.acr); }
    const token = (el.acrToken = (el.acrToken || 0) + 1);
    acrStatus(car, skin).then(s => {
      if (token !== el.acrToken) return;
      el.acr.load('/img/acrender/' + encodeURIComponent(car) + '/' + encodeURIComponent(skin) + '/', s.frames || [], Object.assign({}, s.meta || {}, { video: s.video }), s.v);
    }).catch(() => {});
    return;
  }
  el.classList.remove('acr-mode');
  el.acrToken = (el.acrToken || 0) + 1;
  // si le modele 3D est protege ou illisible : photo de la livree a la place
  el.style.backgroundImage = '';
  el.dataset.fallback = '/img/car/' + encodeURIComponent(car) + '/' + encodeURIComponent(skin || '') + '/preview.jpg';
  el.ready.then(c => c.show(car, skin));
}


// Vignette carree d'un casque (rendu 3D fige, prepare quand la vignette devient visible)
function helmetTile(family, src, label, selected, onclick, mineFlag) {
  const pic = h('div', { class: 'ht-pic' + (family ? ' loading' : ' none') }, family ? h('i') : h('span', null, '↺'));
  const el = h('div', { class: 'helm-tile' + (selected ? ' sel' : ''), title: label, onclick }, pic, h('small', null, mineFlag ? h('b', { class: 'red' }, 'TON CASQUE') : label), selected ? h('span', { class: 'ht-ok' }, '✓') : null);
  if (family && src) {
    const io = new IntersectionObserver(es => {
      if (!es.some(e => e.isIntersecting)) return;
      io.disconnect();
      whenShowroom().then(SR => SR.helmetThumb(family, src)).then(url => {
        pic.classList.remove('loading');
        if (url) { pic.innerHTML = ''; pic.append(h('img', { src: url, alt: label })); } else { pic.innerHTML = ''; pic.classList.add('none'); pic.append(h('span', null, '?')); }
      });
    });
    setTimeout(() => io.observe(el), 0);
  }
  return el;
}

// Showroom : toutes les voitures et livrees d'une saison
let SHOW_SEL = null;
async function renderShowroom() {
  crumbs('Menu', 'Showroom');
  const packs = STATE.packs.slice().sort((a, b) => b.year - a.year);
  if (!packs.length) { view(h('h1', null, 'Showroom'), h('div', { class: 'empty' }, 'Aucune saison détectée.')); return; }
  const S0 = SHOW_SEL || { packId: packs[0].id };
  let pack = await API.get('/pack/' + encodeURIComponent(S0.packId));
  const st = teamStage(pack, { tag: 'Showroom virtuel', present: true });
  // autres championnats : toutes les livrees installees de la voiture, pas seulement celles du plateau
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
    } }, '🎨 Toutes les livrées (' + pack.liveries.length + ')'));
  };
  lvButton();
  const seasonBtn = acrSeasonButton(() => S0.packId, () => st.redraw());
  // tout tient dans l'ecran (navigation au volant, sans faire defiler) : les actions sont dans la ligne du titre
  view(h('div', { class: 'sr-page' }, h('div', { class: 'row sr-top' }, h('h1', { class: 'grow' }, 'Showroom'), lvBox,
      h('button', { class: 'btn sm', onclick: () => { const c = st.current(); if (c && c.d) acRenderView(c.d.car, c.d.skin, (c.t.fullName || c.t.name) + ' · ' + c.d.name, c.t.color, () => st.redraw()); } }, 'Photo de cette livrée'),
      seasonBtn, acrBatchButton(() => st.redraw())),
    compactPicker(S0.packId, async v => { S0.packId = v; SHOW_SEL = S0; pack = await API.get('/pack/' + encodeURIComponent(v)); st.setPack(pack); lvButton(); seasonBtn.refresh(); }),
    st));
  SHOW_SEL = S0;
}
// Analyse des IA : ce que les IA ont fait pendant tes courses et les reglages conseilles
async function renderAiAnalysis() {
  crumbs('Menu', 'Analyse des IA');
  const D = await API.get('/aianalysis');
  const H = D.history || [], adv = D.advice || {}, cur = D.current || {};
  const T = D.target || {}, A = D.auto;
  const num = v => String(v).replace('.', ',');
  const fmt = (v, u) => v == null ? '—' : num(v) + (u || '');
  const gap = v => v == null ? '—' : (v > 0 ? '+' : '') + num(v) + ' %';
  const cls = (v, rg) => v == null || !rg ? '' : (v < rg[0] || v > rg[1] ? 'red' : 'okc');
  const names = { difficulty: 'Niveau des IA', spread: 'Écart entre écuries', aggression: 'Agressivité', aiAssist: 'Anti-glisse' };
  const val = (k, v) => k === 'aiAssist' ? ['Désactivé', 'Normal', 'Fort'][v] || v : v;
  const tile = (k, v, c, sub) => h('div', { class: 'tile' }, h('div', { class: 'k' }, k), h('div', { class: 'v ' + c }, v), h('div', { class: 'sub2' }, sub));
  const last = H[H.length - 1];
  const auto = A ? h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: A.on, onchange: e => safe(async () => { await API.post('/aianalysis/auto', { saveId: A.saveId, on: e.target.checked }); toast(e.target.checked ? 'Réglage automatique activé' : 'Réglage automatique désactivé', true); renderAiAnalysis(); }) }), 'Réglage automatique pour « ' + A.saveName + ' »') : null;
  const advice = () => {
    const box = h('div', { class: 'panel' }, h('h3', null, 'Réglages conseillés'), (adv.notes || []).map(n => h('p', null, n.replace(/(\d)\.(\d)/g, '$1,$2'))));
    if (adv.propose) box.append(h('div', { class: 'kv mt' }, Object.keys(names).map(k => [h('b', null, names[k]), h('span', null, val(k, cur[k]) + (adv.propose[k] !== cur[k] ? '  →  ' + val(k, adv.propose[k]) : '  (inchangé)'))]).flat()),
      h('button', { class: 'btn pri mt', onclick: () => safe(async () => { await API.post('/aianalysis/apply', adv.propose); toast('Réglages appliqués aux prochaines courses', true); renderAiAnalysis(); }) }, 'Appliquer ces réglages'));
    if (adv.best) box.append(h('div', { class: 'muted small mt' }, 'Course la plus réaliste jusqu\'ici : niveau ' + adv.best.settings.difficulty + ', écart ' + adv.best.settings.spread + ', agressivité ' + adv.best.settings.aggression + ', anti-glisse ' + val('aiAssist', adv.best.settings.aiAssist).toLowerCase() + ' (note ' + num(adv.best.score) + ', 0 = parfait).'));
    return box;
  };
  const log = () => h('div', { class: 'panel' }, h('h3', null, 'Réglage automatique'),
    h('div', { class: 'muted small mt' }, 'Après chaque course, les réglages se corrigent seuls : peu de sorties de piste, de vrais combats, un bon rythme. Ton rythme ne compte que si tu as fini une course propre.'),
    A && A.log && A.log.length ? h('table', { class: 'tb mt ai-log' }, A.log.slice(0, 3).map(l => h('tr', null, h('td', { class: 'muted' }, new Date(l.when).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })), h('td', { class: 'small' }, (l.notes || []).join(' '))))) : h('div', { class: 'muted mt' }, 'Aucune correction pour l\'instant.'));
  const races = () => cpPaged(H.slice().reverse(), m => h('div', { class: 'ai-r' }, h('b', null, m.round || m.track || ''), h('span', { class: 'muted' }, m.saveName || ''), h('span', null, m.laps + ' tours'), h('span', null, gap(m.gapPct)), h('span', null, fmt(m.spreadPct, ' %')),
    h('span', null, fmt(m.overtakes)), h('span', null, fmt(m.incidents)), h('span', null, Math.round((m.dnf || 0) * 100) + ' %'), h('span', { class: 'muted' }, m.settings.difficulty + ' / ' + m.settings.spread + ' / ' + m.settings.aggression), h('b', null, fmt(m.score))),
  { st: AI_ST, key: 'page', w: 1000, h: 42, cls: 'rows', count: n => n + ' course' + (n > 1 ? 's' : '') });
  fullPage({ title: 'Analyse des IA', sub: 'Après chaque course, le launcher mesure le comportement des IA et en tire des réglages conseillés.', tools: auto,
    tabs: H.length ? [['now', 'Bilan'], ['list', 'Dernières courses']] : null, st: AI_ST },
  !H.length ? emptyBox('Aucune course analysée depuis le début de cette saison.', 'Fais une course d\'au moins quelques tours : l\'analyse apparaîtra ici toute seule.', 'Lancer une course', '#/course-perso')
    : tab => tab === 'list' ? [h('div', { class: 'ai-r head' }, ['Course', 'Partie', 'Distance', 'Ton rythme', 'Écart IA', 'Dépass.', 'Incidents', 'Abandons', 'Niv / écart / agr.', 'Note'].map(x => h('span', null, x))), races()]
      : [h('div', { class: 'tiles' },
        tile('Ton rythme', gap(last.gapPct), last.gapPct == null ? '' : Math.abs(last.gapPct) > 0.8 ? 'red' : 'okc', last.gapPct == null ? 'Pas mesuré : course non terminée' : last.gapPct > 0 ? 'Plus lent que les IA' : last.gapPct < 0 ? 'Plus rapide que les IA' : 'Au niveau des IA'),
        tile('Écart entre IA', fmt(last.spreadPct, ' %'), cls(last.spreadPct, T.spreadPct), 'Cible : ' + (T.spreadPct || []).map(num).join(' à ') + ' %'),
        tile('Dépassements', fmt(last.overtakes), cls(last.overtakes, T.overtakes), 'par tour et par voiture'),
        tile('Incidents', fmt(last.incidents), cls(last.incidents, T.incidents), 'pour 100 tours d\'IA'),
        tile('Abandons', Math.round((last.dnf || 0) * 100) + ' %', cls(last.dnf, T.dnf), 'des IA')),
      h('div', { class: 'fp-two mt' }, advice(), log())]);
}
const AI_ST = { tab: 'now', page: 0 };
let KEYHOOK = null;

// Vue 360° photographiee dans Assetto Corsa (toutes les voitures, protegees ou non) : fond noir, bandes aux couleurs
// de l'ecurie (rendues dans le jeu) et reflet sur le sol (ajoute ici, sous la ligne des roues)
function acRenderCanvas() {
  const cv = h('canvas', { class: 'acr-cv' });
  const S = { frames: [], imgs: [], mirrors: [], masks: [], mmasks: [], comp: [], meta: {}, idx: 0, base: '', shown: '' };
  // vue composee : photo normale + vrai reflet (photo prise par une camera symetrique sous le sol, retournee) la ou le sol est visible
  // decor du rendu rapide (voiture detouree) : fond noir et bandes aux couleurs de l'ecurie, comme dans le jeu
  const DECOR = {};
  function decor(W, H, color) {
    const key = W + 'x' + H + color;
    if (DECOR[key]) return DECOR[key];
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d');
    x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
    const hex = /^#[0-9a-f]{6}$/i.test(color || '') ? color : '#e10600';
    const rgb = [1, 3, 5].map(i => parseInt(hex.substr(i, 2), 16));
    // bandes diagonales qui montent vers la droite (bord gauche -> bord droit, en fraction de la hauteur)
    const band = (l0, l1, r0, r1, fill) => { x.beginPath(); x.moveTo(0, l0 * H); x.lineTo(W, r0 * H); x.lineTo(W, r1 * H); x.lineTo(0, l1 * H); x.closePath(); x.fillStyle = fill; x.fill(); };
    band(0.06, 0.15, -0.30, -0.17, 'rgb(' + rgb.map(v => Math.round(v * 0.55)).join(',') + ')');
    band(0.27, 0.43, -0.08, 0.31, 'rgb(' + rgb.join(',') + ')');
    band(0.70, 0.725, 0.34, 0.365, 'rgb(235,235,235)');
    return (DECOR[key] = c);
  }
  // image + masque de transparence (JPG « _a ») -> image detouree
  function cutout(img, mask, W, H) {
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(img, 0, 0, W, H);
    if (!mask) return c;
    const d = x.getImageData(0, 0, W, H);
    const t = document.createElement('canvas'); t.width = W; t.height = H;
    const tx = t.getContext('2d', { willReadFrequently: true }); tx.drawImage(mask, 0, 0, W, H);
    const md = tx.getImageData(0, 0, W, H).data, p = d.data;
    for (let i = 3; i < p.length; i += 4) p[i] = md[i - 1];
    x.putImageData(d, 0, 0);
    return c;
  }
  const ok = im => im && im.complete && im.naturalWidth;
  function composeFast(k, a0) {
    const W = a0.naturalWidth, H = a0.naturalHeight;
    const am = S.masks[k];
    if (am && !ok(am)) return null;
    const a = cutout(a0, am, W, H);
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d');
    x.drawImage(decor(W, H, S.meta.color), 0, 0);
    const kk = k - (k % mEvery());
    const m0 = S.mirrors[kk], mm = S.mmasks[kk];
    if (ok(m0) && (!mm || ok(mm))) {
      const m = cutout(m0, mm, m0.naturalWidth, m0.naturalHeight);
      // reflet : photo de la camera symetrique sous le sol, retournee, qui s'efface en s'eloignant des roues
      const t = document.createElement('canvas'); t.width = W; t.height = H;
      const tx = t.getContext('2d');
      tx.save(); tx.translate(0, H); tx.scale(1, -1); tx.drawImage(m, 0, 0, W, H); tx.restore();
      const top = Math.max(0, Math.min(1, ((S.meta.top || [])[k] != null ? S.meta.top[k] : 0.55))) * H;
      const g = tx.createLinearGradient(0, top, 0, top + H * 0.36);
      g.addColorStop(0, 'rgba(0,0,0,0.42)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      tx.globalCompositeOperation = 'destination-in'; tx.fillStyle = g; tx.fillRect(0, 0, W, H);
      tx.globalCompositeOperation = 'destination-out'; tx.fillStyle = '#000'; tx.fillRect(0, 0, W, Math.max(0, top - 2));
      x.drawImage(t, 0, 0);
    }
    x.drawImage(a, 0, 0);
    return c;
  }
  // reflet photographie une vue sur N (le plus proche est reutilise)
  function mEvery() { return S.meta.mirrorEvery || (S.frames.length >= 90 ? 2 : 1); }
  function compose(k) {
    if (S.comp[k]) return S.comp[k];
    const a = S.imgs[k];
    if (!a || !a.complete || !a.naturalWidth) return null;
    if (S.meta.fast) { const c = composeFast(k, a); if (!c) return null; S.comp[k] = c; trim(k); return c; }
    const cached = S.frames.length === 1 && COMPC.get(S.base);
    if (cached) { S.comp[k] = cached; return cached; }
    const m = S.mirrors[k - (k % mEvery())] || S.mirrors[k];
    if (!m) return a; // ancien rendu sans reflet
    if (!m.complete || !m.naturalWidth) return a;
    const W = a.naturalWidth, H = a.naturalHeight;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(a, 0, 0);
    const N = x.getImageData(0, 0, W, H);
    const t = document.createElement('canvas'); t.width = W; t.height = H;
    const tx = t.getContext('2d', { willReadFrequently: true });
    tx.translate(0, H); tx.scale(1, -1); tx.drawImage(m, 0, 0, W, H);
    const M = tx.getImageData(0, 0, W, H).data, D = N.data;
    const top = Math.max(0, Math.min(1, ((S.meta.top || [])[k] != null ? S.meta.top[k] : 0.55))) * H;
    const span = H * 0.38;
    for (let y = Math.floor(top); y < H; y++) {
      const fade = 0.45 * Math.max(0, 1 - (y - top) / span);
      if (fade <= 0) break;
      for (let xx = 0, i = y * W * 4; xx < W; xx++, i += 4) {
        const lum = Math.max(D[i], D[i + 1], D[i + 2]);
        const w = lum <= 6 ? 1 : lum >= 16 ? 0 : (16 - lum) / 10;
        if (!w) continue;
        const f = fade * w;
        D[i] = Math.min(255, D[i] + M[i] * f); D[i + 1] = Math.min(255, D[i + 1] + M[i + 1] * f); D[i + 2] = Math.min(255, D[i + 2] + M[i + 2] * f);
      }
    }
    x.putImageData(N, 0, 0);
    S.comp[k] = c;
    if (S.frames.length === 1 && (!S.mirrors[0] || S.mirrors[0].complete)) { COMPC.set(S.base, c); if (COMPC.size > 20) COMPC.delete(COMPC.keys().next().value); }
    trim(k);
    return c;
  }
  // on garde peu d'images composees en memoire (120 vues par livree)
  function trim(k) {
    const keep = 16, ks = Object.keys(S.comp).filter(j => S.comp[j]);
    if (ks.length > keep) for (const j of ks) if (Math.abs(+j - k) > keep / 2 && Math.abs(+j - k) < S.frames.length - keep / 2) S.comp[j] = null;
  }
  // rotation continue : transition tres courte entre deux vues voisines (3° d'ecart)
  function draw() {
    const n = S.frames.length; if (!n) return;
    const fl = Math.floor(S.idx), f = S.idx - fl;
    const k = ((fl % n) + n) % n, k2 = (k + 1) % n;
    const key = String(k);
    if (key === S.shown && cv.width > 1) return;
    if (S.video) { if (S.video.show(k)) S.shown = key; return; }
    const src = compose(k);
    if (!src) { const a = S.imgs[k]; if (a) a.onload = () => { S.shown = ''; draw(); }; return; }
    const W = src.naturalWidth || src.width, H = src.naturalHeight || src.height;
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const c = cv.getContext('2d');
    c.globalAlpha = 1; c.drawImage(src, 0, 0);
    S.shown = key;
  }
  // tourne tout seul lentement (un tour en 24 s) ; a la main (souris, palettes du volant, Q/E), reprise apres 8 s
  let last = 0, seen = false, manualUntil = 0;
  function loop(t) {
    if (cv.isConnected) seen = true; else if (seen) { if (S.video) { S.video.stop(); S.video = null; S.base = ''; } return; }
    const n = S.frames.length;
    if (last && n && cv.isConnected && dragX == null && Date.now() > manualUntil) { S.idx += (t - last) / 1000 * n / 12; draw(); }
    else if (S.video && cv.isConnected) draw(); // image pas encore decodee : on reessaie
    last = t; requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
  cv.rotate = d => { const n = S.frames.length; if (!n) return; manualUntil = Date.now() + 8000; S.idx = Math.round(S.idx + d * n / 16); draw(); };
  cv.load = (base, frames, meta, v) => {
    const key = base + '|' + (v || 0) + '|' + frames.length + '|' + !!(meta && meta.video);
    if (key === S.base) return draw();
    if (S.video) { S.video.stop(); S.video = null; }
    S.cur = base;
    if (meta && meta.video && window.VideoDecoder) {
      // rotation gardee en video : lue image par image
      S.base = key; S.meta = meta; S.shown = ''; S.imgs = []; S.mirrors = []; S.masks = []; S.mmasks = [];
      fetch(base + 'rot.f1v?v=' + (v || 0)).then(r => r.arrayBuffer()).then(buf => {
        if (S.base !== key) return;
        const vid = f1vParse(buf);
        S.frames = new Array(vid.chunks.length).fill('');
        S.idx = Math.round(S.frames.length / 8);
        S.video = f1vDriver(cv, vid);
        draw();
      }).catch(e => console.error('vidéo 360', e));
      return;
    }
    S.base = key; S.frames = frames; S.meta = meta || {}; S.comp = []; S.shown = '';
    S.idx = Math.round(frames.length / 8); // depart : trois-quarts avant
    const q = '?v=' + (v || 0);
    S.imgs = frames.map(f => { const im = new Image(); im.src = base + f + q; return im; });
    // rendu rapide : masques de transparence a cote de chaque image (et de chaque reflet)
    const redraw = () => { S.shown = ''; draw(); };
    const maskOf = f => { const im = new Image(); im.onload = () => { S.comp = []; redraw(); }; im.src = base + f.replace(/\.jpg$/, '_a.jpg') + q; return im; };
    const jpgFast = S.meta.fast && /\.jpg$/.test(frames[0] || '');
    S.masks = frames.map(f => jpgFast ? maskOf(f) : null);
    S.mmasks = frames.map((f, k) => jpgFast && !(k % mEvery()) ? maskOf(f.replace(/\.jpg$/, '_m.jpg')) : null);
    S.mirrors = frames.map((f, k) => {
      if (!S.meta.mirror || k % mEvery()) return null;
      const im = new Image(); im.onload = () => { S.comp[k] = null; S.comp[k + 1] = null; S.shown = ''; draw(); };
      im.src = base + f.replace(/\.(jpg|png)$/, '_m.$1') + q; return im;
    });
    draw();
  };
  // la video de cette livree vient d'etre faite (images retirees) : on recharge
  window.addEventListener('acr-video', e => {
    if (!cv.isConnected || !S.cur || e.detail.base !== S.cur) return;
    const m = S.cur.match(/\/img\/acrender\/([^/]+)\/([^/]+)\/$/);
    if (m) API.get('/acrender/status?car=' + m[1] + '&skin=' + m[2]).then(s => cv.load(S.cur, s.frames || [], Object.assign({}, s.meta || {}, { video: s.video }), s.v)).catch(() => {});
  });
  var dragX = null;
  cv.addEventListener('pointerdown', e => { dragX = e.clientX; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', e => { if (dragX == null || !S.frames.length) return; const px = Math.max(2, cv.clientWidth / S.frames.length / 1.2); S.idx -= (e.clientX - dragX) / px; dragX = e.clientX; draw(); });
  const up = () => { dragX = null; manualUntil = Date.now() + 8000; };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  return cv;
}

// bouton « Rendre cette saison en 360° » : rend seulement les livrees de la saison affichee (environ 1 min par livree)
function acrSeasonButton(getPackId, onProgress, what) {
  what = what || 'la saison';
  const btn = h('button', { class: 'btn sm pri' }, '360° …');
  let timer = null, lastDone = -1, lastPack = null;
  async function tick() {
    if (lastDone >= 0 && !document.body.contains(btn)) return;
    clearTimeout(timer);
    const pid = getPackId();
    try {
      const b = await API.get('/acrender/batch?packId=' + encodeURIComponent(pid));
      if (pid !== lastPack) { lastPack = pid; lastDone = -1; }
      const left = b.total - b.done;
      const mine = b.active && b.scope === pid;
      btn.disabled = false;
      if (mine) { btn.textContent = '● Photos de ' + what + ' : ' + b.done + ' / ' + b.total + ' — arrêter'; btn.onclick = () => safe(async () => { await API.post('/acrender/batch', { action: 'stop' }); tick(); }); }
      else if (!left) { btn.textContent = 'Photos : ' + what.replace(/^la /, '') + ' prête'; btn.disabled = true; }
      else if (b.active) { btn.textContent = 'Un autre rendu est en cours'; btn.disabled = true; }
      else {
        btn.textContent = 'Photographier ' + what + ' (' + left + ' livrée' + (left > 1 ? 's' : '') + ', ~' + Math.max(1, b.estimateMin) + ' min)';
        btn.onclick = () => safe(async () => { await API.post('/acrender/batch', { action: 'start', packId: pid }); toast('Photos lancées : Assetto Corsa va s\'ouvrir et se fermer tout seul, ne joue pas pendant ce temps.', true); tick(); });
      }
      if (b.done !== lastDone) { if (lastDone >= 0) { await refreshAcr(); if (onProgress) onProgress(); } lastDone = b.done; }
      timer = setTimeout(tick, b.active ? 4000 : 20000);
    } catch (e) { timer = setTimeout(tick, 20000); }
  }
  btn.refresh = () => { lastDone = -1; tick(); };
  setTimeout(tick, 50);
  return btn;
}

// bouton compact « 360° : x / y » (ouvre le detail du rendu de toutes les livrees)
function acrBatchButton(onProgress) {
  const btn = h('button', { class: 'btn sm' }, '360° …');
  let timer = null, lastDone = -1;
  async function tick() {
    if (lastDone >= 0 && !document.body.contains(btn)) return;
    try {
      const b = await API.get('/acrender/batch');
      btn.textContent = 'Photos : ' + b.done + ' / ' + b.total + (b.active ? ' ●' : '');
      btn.title = b.active ? 'Rendu en cours' : 'Vues 360° rendues par Assetto Corsa';
      if (b.done !== lastDone) { if (lastDone >= 0) { await refreshAcr(); if (onProgress) onProgress(); } lastDone = b.done; }
      timer = setTimeout(tick, b.active ? 5000 : 30000);
    } catch (e) { timer = setTimeout(tick, 30000); }
  }
  btn.onclick = () => {
    const ov = h('div', { class: 'overlay', onclick: e => { if (e.target === ov) { ov.remove(); clearTimeout(timer); tick(); } } });
    ov.append(h('div', { class: 'modal', style: { width: 'min(760px, 94vw)' } }, h('div', { class: 'row' }, h('h2', { class: 'grow' }, 'Photos de toutes les livrées'),
      h('button', { class: 'btn ghost', onclick: () => { ov.remove(); clearTimeout(timer); tick(); } }, 'Fermer ✕')), acrBatchPanel(onProgress)));
    document.body.append(ov);
  };
  setTimeout(tick, 50);
  return btn;
}

// Rendu de toutes les livrees (une seance d'AC par voiture, enchainees automatiquement)
function acrBatchPanel(onProgress) {
  const txt = h('div', { class: 'grow small' }, 'Vues 360° rendues par Assetto Corsa…');
  const btn = h('button', { class: 'btn sm' }, '…');
  const box = h('div', { class: 'panel mt row acr-batch' }, txt, btn);
  let timer = null, lastDone = -1;
  async function refresh(post) {
    if (!document.body.contains(box) && post == null && lastDone >= 0) return;
    let b;
    try { b = post ? await API.post('/acrender/batch', { action: post }) : await API.get('/acrender/batch'); } catch (e) { txt.textContent = 'Erreur : ' + e.message; return; }
    const left = b.total - b.done;
    const h0 = Math.floor(b.estimateMin / 60), m0 = b.estimateMin % 60;
    txt.textContent = 'Photos prises dans Assetto Corsa : ' + b.done + ' / ' + b.total + ' livrées prêtes' +
      (b.active ? ' · rendu en cours' + (b.current ? ' (' + b.current.car + ')' : '') + ' · reste environ ' + (h0 ? h0 + ' h ' : '') + m0 + ' min. Ne joue pas pendant ce temps : AC s\'ouvre et se ferme tout seul.' : left ? ' · il en reste ' + left + ' (environ ' + (h0 ? h0 + ' h ' : '') + m0 + ' min)' : ' · tout est prêt') +
      (b.error ? ' · ' + b.error : '');
    btn.textContent = b.active ? 'Arrêter après cette voiture' : left ? 'Photographier toutes les livrées' : 'Tout est prêt';
    btn.disabled = !b.active && !left;
    btn.onclick = () => refresh(b.active ? 'stop' : 'start');
    if (b.done !== lastDone) { if (lastDone >= 0) { await refreshAcr(); if (onProgress) onProgress(); } lastDone = b.done; }
    clearTimeout(timer);
    if (document.body.contains(box) || lastDone < 0) timer = setTimeout(() => refresh(), b.active ? 5000 : 20000);
  }
  setTimeout(() => refresh(), 50);
  return box;
}

async function acRenderView(car, skin, title, color, onDone) {
  const q = '?car=' + encodeURIComponent(car) + '&skin=' + encodeURIComponent(skin);
  const base = '/img/acrender/' + encodeURIComponent(car) + '/' + encodeURIComponent(skin) + '/';
  const cv = acRenderCanvas();
  const info = h('div', { class: 'muted small' });
  const stage = h('div', { class: 'acr-stage' }, cv);
  let timer = null, alive = true, wasRunning = false;
  const ov = h('div', { class: 'overlay', onclick: e => { if (e.target === ov) close(); } });
  function close() { alive = false; clearTimeout(timer); ov.remove(); }
  const btn = h('button', { class: 'btn pri', onclick: () => go() }, 'Prendre la photo');
  async function go() {
    btn.disabled = true;
    try { await API.post('/acrender', { car, skin, color }); poll(); } catch (e) { btn.disabled = false; info.textContent = 'Erreur : ' + e.message; }
  }
  async function poll() {
    if (!alive) return;
    let s;
    try { s = await API.get('/acrender/status' + q); } catch (e) { s = null; }
    if (s) {
      const ready = s.state === 'done' || s.state === 'idle' || s.state === 'error';
      if (ready && ((s.frames || []).length || s.video)) cv.load(base, s.frames || [], Object.assign({}, s.meta || {}, { video: s.video }), s.v);
      if (s.state === 'loading') info.textContent = 'Lancement d\'Assetto Corsa (séance seul sur la piste de drag)… ne touche à rien, le jeu se fermera tout seul à la fin.';
      else if (s.state === 'running') info.textContent = 'Rendu en cours dans le jeu : ' + (s.done || 0) + ' / ' + (s.total || 36) + ' vues. Ne touche à rien, le jeu se fermera tout seul.';
      else if (s.state === 'finishing') info.textContent = 'Photos prises, préparation des images…';
      else if (s.state === 'error') { info.textContent = 'Le rendu s\'est arrêté : ' + s.error; btn.disabled = false; }
      else if ((s.frames || []).length || s.video) { info.textContent = (s.video ? '360 vues (vidéo)' : (s.frames.length === 1 ? 'Photo prête' : s.frames.length + ' vues')) + (s.meta && s.meta.ms ? ' · photos prises en ' + (s.meta.ms / 1000).toFixed(1) + ' s' + (s.meta.fast ? ' (rendu rapide)' : '') : '') + ''; btn.disabled = false; btn.textContent = 'Refaire la photo'; if (wasRunning) { wasRunning = false; await refreshAcr(); if (onDone) onDone(); } }
      else info.textContent = 'Pas encore de rendu pour cette livrée.';
      if (s.state === 'running' || s.state === 'loading' || s.state === 'finishing') { wasRunning = true; timer = setTimeout(poll, 1500); }
    }
  }
  ov.append(h('div', { class: 'modal acr-modal' }, h('div', { class: 'row' }, h('h2', { class: 'grow' }, title || car), h('button', { class: 'btn ghost', onclick: close }, 'Fermer ✕')),
    stage, h('div', { class: 'row mt' }, h('div', { class: 'grow' }, info),
      h('button', { class: 'btn ghost', title: 'Compare plusieurs façons de photographier la voiture (aspect, temps, vidéo)', onclick: () => benchView(car, skin, color, title) }, '🧪 Banc d\'essai'), btn)));
  document.body.append(ov);
  poll();
}

// bouton « Vue 3D / Photo » en haut a droite d'une vue (meme fonction que dans le showroom)
function viewToggle(v) {
  v.prefer2d = true;
  const b = h('button', { class: 'chip-btn light sr-toggle', title: 'Basculer entre la photo et le modèle 3D' }, '🧊 Vue 3D');
  b.onclick = e => { e.stopPropagation(); v.want3d = !v.want3d; b.textContent = v.want3d ? '📷 Photo' : '🧊 Vue 3D'; if (v.srLast) srShow(v, v.srLast[0], v.srLast[1]); };
  return b;
}

// Fiche pilote (classement) : sa voiture, son casque, ses resultats
function driverCard(s, d, pos) {
  const cars = s.cars || {};
  const c = cars[d.id] || {};
  const cal = s.season.calendar;
  const ov = h('div', { class: 'overlay', onclick: e => { if (e.target === ov) ov.remove(); } });
  const v = srView({ autoRotate: true }, 'dcv'); v.append(viewToggle(v));
  const hv = c.helmet ? srView({ autoRotate: true }, 'helm') : null;
  const res = cal.map((r, k) => d.results[k] ? h('span', { class: 'rs ' + (d.results[k] === 1 ? 'p1' : d.results[k] <= 3 ? 'p3' : '') }, flag(r.flag), ' ', d.results[k] === 'AB' ? 'AB' : 'P' + d.results[k]) : null).filter(Boolean);
  ov.append(h('div', { class: 'modal dcard', style: { '--tc': d.color } },
    h('div', { class: 'dc-head' }, h('span', { class: 'dc-num' }, d.number || (d.id === 'player' ? (STATE.profile.number || '') : '')),
      h('div', { class: 'grow' }, h('div', { class: 'dc-name' }, d.name), h('div', { class: 'muted' }, flag(d.nat), NATS[d.nat] || d.nat || '', ' · ', d.teamName)),
      h('button', { class: 'btn ghost', onclick: () => ov.remove() }, 'Fermer ✕')),
    h('div', { class: 'dc-body' }, v, hv ? h('div', { class: 'dc-helm' }, hv, h('small', { class: 'muted' }, 'Casque')) : null),
    h('div', { class: 'tiles mt' },
      h('div', { class: 'tile' }, h('div', { class: 'k' }, 'Championnat'), h('div', { class: 'v' }, 'P' + pos), h('div', { class: 'sub2' }, d.points + ' points')),
      h('div', { class: 'tile' }, h('div', { class: 'k' }, 'Victoires'), h('div', { class: 'v' }, d.wins || 0)),
      h('div', { class: 'tile' }, h('div', { class: 'k' }, 'Podiums'), h('div', { class: 'v' }, d.podiums || 0)),
      h('div', { class: 'tile' }, h('div', { class: 'k' }, 'Poles'), h('div', { class: 'v' }, d.poles || 0)),
      h('div', { class: 'tile' }, h('div', { class: 'k' }, 'Abandons'), h('div', { class: 'v' }, d.dnfs || 0))),
    res.length ? h('div', { class: 'dc-res mt' }, res) : h('div', { class: 'muted mt' }, 'Pas encore de résultat cette saison.')));
  document.body.append(ov);
  if (c.car) srShow(v, c.car, c.skin); else v.classList.add('sr-error');
  if (hv) hv.ready.then(ct => ct.showHelmet(c.helmet.family, c.helmet.src));
}

// Garage (carriere) : ta voiture en 3D + son developpement
function hubGarage(s, body) {
  const me = (s.cars || {}).player || {};
  const team = (s.pack && s.pack.teams.find(t => t.id === s.season.cfg.player.team)) || {};
  const d = s.dev;
  const v = srView({ autoRotate: true }, 'garage'); v.append(viewToggle(v));
  body.append(h('div', { class: 'garage', style: { '--tc': team.color || '#e10600' } }, v,
    h('div', { class: 'g-info' }, h('div', { class: 'sr-year' }, s.season.label), h('div', { class: 'sr-team-name' }, team.fullName || team.name || ''),
      h('div', { class: 'sr-driver' }, h('span', { class: 'sr-num' }, STATE.profile.number || ''), h('div', null, h('b', null, STATE.profile.name), h('small', null, flag(STATE.profile.nat), team.carName || ''))),
      d ? h('div', { class: 'g-dev' }, d.areas.map(a => h('div', { class: 'g-a' }, h('span', null, a.label), h('div', { class: 'bar' }, h('i', { style: { width: (a.level / a.max * 100) + '%' } })), h('b', null, a.level + '/' + a.max))),
        h('div', { class: 'muted small mt' }, 'Lest ' + d.handicap.ballast + ' kg · bride ' + d.handicap.restrictor + ' % · ' + d.money + ' M€'),
        h('button', { class: 'btn pri mt', onclick: () => { HUB_TAB = 'dev'; renderHub(s.id); } }, 'Développer la voiture ▸')) : null,
      h('button', { class: 'btn ghost mt', onclick: () => liveryOptions(s, team) }, '🎨 Livrées (toi · coéquipier)'))));
  if (me.car) srShow(v, me.car, me.skin); else v.classList.add('sr-error');
}

// Garage : quelle livree pour toi et pour ton coequipier (le casque et le nom restent ceux de chacun)
function liveryOptions(s, team) {
  const st = s.settings || {};
  let pm = st.liveryPlayer || 'auto', mm = st.liveryMate || 'team', custom = st.liveryCustom && (st.liveryCustom.car === team.car || (team.altCars || []).includes(st.liveryCustom.car)) ? st.liveryCustom.skin : '', customCar = custom ? st.liveryCustom.car : team.car;
  const ov = h('div', { class: 'overlay', onclick: e => { if (e.target === ov) ov.remove(); } });
  const grid = h('div', { class: 'lv-grid' });
  const seg2 = (opts, get, set) => { const w = h('div', { class: 'seg' }); const draw = () => { w.innerHTML = ''; for (const [v, lab] of opts) w.append(h('button', { class: get() === v ? 'on' : '', onclick: () => { set(v); draw(); drawGrid(); } }, lab)); }; draw(); return w; };
  let libs = null;
  function drawGrid() {
    grid.innerHTML = '';
    if (pm !== 'custom' && mm !== 'custom') { grid.style.display = 'none'; return; }
    grid.style.display = '';
    if (!libs) { grid.append(h('div', { class: 'muted' }, 'Chargement des livrées…')); return; }
    for (const l of libs) {
      grid.append(h('button', { class: 'lv-tile' + (custom === l.skin ? ' on' : ''), title: l.label, onclick: () => { custom = l.skin; customCar = l.car || team.car; drawGrid(); } },
        l.preview ? h('img', { src: l.preview, loading: 'lazy', alt: '' }) : null, h('span', null, l.label)));
    }
  }
  API.get('/liveries?car=' + encodeURIComponent(team.car || '') + '&alt=' + encodeURIComponent((team.altCars || []).join(','))).then(l => { libs = l || []; drawGrid(); }).catch(() => { libs = []; drawGrid(); });
  ov.append(h('div', { class: 'modal', style: { maxWidth: '860px' } },
    h('h3', null, '🎨 Livrées de la saison'),
    h('div', { class: 'muted small' }, 'Ton nom, ton numéro et ton casque restent les tiens. Ça s\'applique aux prochaines courses.'),
    h('div', { class: 'row mt' }, h('b', { style: { minWidth: '150px' } }, 'Ton pilote'),
      seg2([['auto', 'Automatique'], ['team', 'Livrée d\'écurie'], ['custom', 'Livrée fixe']], () => pm, v => { pm = v; })),
    h('div', { class: 'muted small' }, 'Automatique : ta livrée perso si elle correspond à l\'écurie, et la livrée spéciale du Grand Prix.'),
    h('div', { class: 'row mt' }, h('b', { style: { minWidth: '150px' } }, 'Ton coéquipier'),
      seg2([['team', 'Livrée d\'écurie'], ['own', 'Ta livrée perso'], ['custom', 'Livrée fixe']], () => mm, v => { mm = v; })),
    h('div', { class: 'muted small mt' }, 'Livrée fixe : tout au long de la saison, sauf changement ici.'),
    grid,
    h('div', { class: 'row mt' }, h('span', { class: 'grow' }),
      h('button', { class: 'btn ghost', onclick: () => ov.remove() }, 'Annuler'),
      h('button', { class: 'btn pri', onclick: () => safe(async () => {
        if ((pm === 'custom' || mm === 'custom') && !custom) { toast('Choisis une livrée fixe dans la liste', false); return; }
        const body = { liveryPlayer: pm, liveryMate: mm, liveryCustom: custom ? { car: customCar, skin: custom } : null };
        await API.post('/save/' + s.id + '/settings', body); Object.assign(s.settings || (s.settings = {}), body);
        ov.remove(); toast('Livrées enregistrées', true);
      }) }, 'Enregistrer'))));
  document.body.append(ov);
}

// ------------------------------------------------------------------ reglages de course
function seg(options, value, onChange) {
  const w = h('div', { class: 'seg' });
  for (const [v, label] of options) {
    const b = h('button', { class: String(v) === String(value) ? 'on' : '' }, label);
    b.addEventListener('click', () => { onChange(v); [...w.children].forEach(x => x.classList.toggle('on', x === b)); });
    w.append(b);
  }
  return w;
}
function selectEl(options, value, onChange) {
  const s = h('select', { onchange: e => onChange(e.target.value) }, options.map(([v, l]) => h('option', { value: v, selected: String(v) === String(value) }, l)));
  return s;
}
// Choix d'un circuit : cartes avec le trace, le nom, la longueur et le nombre de stands (recherche en haut), au lieu d'une liste deroulante
function trackModal(tracks, onPick, title) {
  const ov = h('div', { class: 'overlay', onclick: e => { if (e.target === ov) ov.remove(); } });
  const q = h('input', { type: 'search', class: 'trk-q', placeholder: 'Rechercher un circuit (nom, pays)…', oninput: () => draw() });
  const grid = h('div', { class: 'lv-grid trk-grid mt' });
  const count = h('span', { class: 'muted small' });
  const len = t => { const n = parseFloat(String(t.length || '').replace(',', '.')); if (!n) return ''; return (n > 100 ? Math.round(n / 100) / 10 : n) + ' km'; };
  function draw() {
    const k = q.value.trim().toLowerCase();
    const list = tracks.filter(t => !k || (t.name + ' ' + t.track + ' ' + (t.country || '')).toLowerCase().includes(k));
    grid.innerHTML = ''; count.textContent = list.length + ' circuit' + (list.length > 1 ? 's' : '');
    list.forEach(t => grid.append(h('div', { class: 'lv trk', onclick: () => { ov.remove(); onPick(t); } },
      h('div', { class: 'lv-img trk-img', style: { backgroundImage: 'url("/img/track/' + encodeURIComponent(t.track) + '/' + encodeURIComponent(t.layout || '-') + '/outline.png")' } }),
      h('div', { class: 'lv-t' }, h('b', null, t.name)),
      h('div', { class: 'muted small' }, [len(t), t.pitboxes ? t.pitboxes + ' stands' : ''].filter(Boolean).join(' · ')))));
  }
  ov.append(h('div', { class: 'modal', style: { width: 'min(1100px, 94vw)', maxHeight: '88vh', overflow: 'auto' } },
    h('div', { class: 'row' }, h('h2', { class: 'grow' }, title || 'Choisis un circuit'), count, h('button', { class: 'btn ghost', onclick: () => ov.remove() }, 'Fermer ✕')), q, grid));
  document.body.append(ov); draw(); setTimeout(() => q.focus(), 50);
}
const trackButton = (tracks, onPick, label) => h('button', { class: 'btn', onclick: () => trackModal(tracks, onPick) }, label || 'Choisir un circuit ▸');
// Choix du trace d'une manche : versions installees du meme circuit (annees, ancien trace) ou n'importe quel autre circuit
async function trackChoice(s, i) {
  const r = s.season.calendar[i];
  const d = await API.get('/save/' + s.id + '/round/' + i + '/tracks');
  const ov = h('div', { class: 'overlay', onclick: e => { if (e.target === ov) ov.remove(); } });
  const keep = h('input', { type: 'checkbox', checked: !!(d.pref && d.pref.track) });
  const km = m => m ? (Math.round(m / 10) / 100).toFixed(3).replace('.', ',') + ' km' : '';
  const pick = (t) => safe(async () => {
    await API.post('/save/' + s.id + '/round/' + i, { track: t.track, layout: t.layout || '', remember: keep.checked });
    ov.remove(); FX.play('ok'); renderHub(s.id);
  });
  const card = v => {
    const cur = v.track === d.current.track && (v.layout || '') === (d.current.layout || '');
    const dis = v.small;
    return h('div', { class: 'lv trk' + (cur ? ' on' : '') + (dis ? ' dis' : ''), title: dis ? 'Pas assez de stands pour toute la grille' : '', onclick: () => { if (!dis && !cur) pick(v); } },
      h('div', { class: 'lv-img trk-img', style: { backgroundImage: 'url("/img/track/' + encodeURIComponent(v.track) + '/' + encodeURIComponent(v.layout || '-') + '/outline.png")' } }),
      h('div', { class: 'lv-t' }, h('b', null, v.name), cur ? h('span', { class: 'badge ok', style: { marginLeft: '6px' } }, 'actuel') : null),
      h('div', { class: 'muted small' }, [v.year ? 'version ' + v.year : '', km(v.length), v.pitboxes ? v.pitboxes + ' stands' : '', v.drs === false ? 'sans zones DRS' : ''].filter(Boolean).join(' · ')),
      dis ? h('div', { class: 'small red' }, 'Trop peu de stands (' + v.pitboxes + ' pour ' + d.gridSize + ' voitures)') : null,
      v.issue ? h('div', { class: 'small red' }, '⚠ ' + v.issue) : null);
  };
  const main = d.variants.filter(v => v.config === 'main'), other = d.variants.filter(v => v.config !== 'main');
  ov.append(h('div', { class: 'modal', style: { width: 'min(1100px, 94vw)', maxHeight: '88vh', overflow: 'auto' } },
    h('div', { class: 'row' }, h('h2', { class: 'grow' }, 'Tracé — ' + r.gp), h('button', { class: 'btn ghost', onclick: () => ov.remove() }, 'Fermer ✕')),
    h('div', { class: 'muted small' }, 'Actuel : ' + (r.trackName || r.track || 'aucun') + '. Choisis une autre version installée de ce circuit, ou un autre circuit.'),
    h('label', { class: 'row small mt' }, keep, ' Garder ce choix pour ce Grand Prix dans les prochaines saisons'),
    main.length ? [h('h3', { class: 'mt' }, 'Versions de ce circuit'), h('div', { class: 'lv-grid trk-grid mt' }, main.map(card))] : h('div', { class: 'muted mt' }, 'Aucune autre version installée de ce circuit.'),
    other.length ? [h('h3', { class: 'mt2' }, 'Autres configurations du site'), h('div', { class: 'lv-grid trk-grid mt' }, other.map(card))] : null,
    h('div', { class: 'row mt2' }, h('button', { class: 'btn', onclick: () => safe(async () => { const all = await API.get('/tracks'); trackModal(all.tracks.filter(t => !t.pitboxes || t.pitboxes >= d.gridSize), t => pick(t), 'Autre circuit pour ' + r.gp); }) }, 'Autre circuit… ▸'))));
  document.body.append(ov);
}
function slider(min, max, value, onChange, fmt) {
  const out = h('b', { style: { minWidth: '44px', display: 'inline-block' } }, fmt ? fmt(value) : value);
  const r = h('input', { type: 'range', min, max, value, oninput: e => { out.textContent = fmt ? fmt(+e.target.value) : e.target.value; onChange(+e.target.value); } });
  return h('div', { class: 'row' }, r, out);
}
function diffLabel(v) { return v + (v >= 105 ? ' · Légende' : v >= 95 ? ' · Expert' : v >= 85 ? ' · Pro' : v >= 70 ? ' · Amateur' : ' · Débutant'); }

function raceSettingsForm(st, opts) {
  opts = opts || {};
  return h('div', { class: 'form' + (opts.noWeather ? ' nowx' : '') },
    h('label', { class: 'f' }, 'Format du week-end', selectEl(FORMATS.map(f => [f[0], f[1]]), st.format, v => { st.format = v; })),
    h('label', { class: 'f' }, 'Position de départ (sans qualifications)', selectEl([['', 'Selon la qualification simulée']].concat(Array.from({ length: 20 }, (_, i) => [i + 1, 'P' + (i + 1)])).concat([[99, 'Dernier']]), st.startPos || '', v => { st.startPos = v ? +v : null; })),
    opts.redraw ? h('label', { class: 'f' }, 'Défi', selectEl([['', 'Aucun'], ['comeback', 'Remontada : partir dernier, finir dans les 10 premiers'], ['hold', 'Tenir le podium : partir P3, finir sur le podium'], ['rain', 'Sous la pluie : finir la course sous la pluie']], st.challenge || '', v => {
      st.challenge = v || null;
      if (v === 'comeback') { st.format = 'race'; st.startPos = 99; }
      else if (v === 'hold') { st.format = 'race'; st.startPos = 3; }
      else if (v === 'rain') { st.format = 'race'; st.weather = 'rain'; st.startPos = null; }
      opts.redraw();
    })) : null,
    h('label', { class: 'f' }, 'Distance de course (Grand Prix)', seg(DIST, st.distancePct, v => { st.distancePct = +v; })),
    h('label', { class: 'f' }, 'Niveau des IA (0-110)', slider(0, 110, st.difficulty, v => { st.difficulty = v; }, diffLabel)),
    h('label', { class: 'f' }, 'Écart entre écuries (niveaux IA)', slider(0, 15, st.spread, v => { st.spread = v; }, v => v + (v <= 2 ? ' · serré' : v >= 9 ? ' · réaliste+' : ''))),
    h('label', { class: 'f' }, 'Agressivité des IA', slider(0, 100, st.aggression, v => { st.aggression = v; })),
    opts.noWeather ? null : h('label', { class: 'f' }, 'Météo', selectEl(WEATHER, st.weather, v => { st.weather = v; })),
    opts.noWeather ? null : h('label', { class: 'f' }, 'Météo qui change en course', selectEl([['auto', 'Réaliste (selon le circuit)'], ['often', 'Souvent'], ['off', 'Jamais']], st.weatherChange || 'auto', v => { st.weatherChange = v; })),
    h('label', { class: 'f' }, 'Radio de l\'ingénieur', selectEl([['all', 'Tout'], ['important', 'Important seulement'], ['off', 'Coupée (réponses et essais seulement)']], st.engineerRadio || 'important', v => { st.engineerRadio = v; })),
    h('label', { class: 'f' }, 'Voix de l\'ingénieur (Bono)', seg([[true, 'Activée'], [false, 'Muette']], st.engineerVoice !== false, v => { st.engineerVoice = (v === true || v === 'true'); })),
    h('label', { class: 'f' }, 'Cerveau de l\'ingénieur', selectEl([['auto', 'IA conversationnelle (Internet, sinon Ollama local)'], ['local', 'IA locale seulement (Ollama)'], ['off', 'Réponses simples (sans IA)']], st.engineerAi || 'auto', v => { st.engineerAi = v; })),
    h('label', { class: 'f' }, 'Volume de la voix', slider(0, 100, st.engineerVolume != null ? st.engineerVolume : 80, v => { st.engineerVolume = v; }, v => v + ' %')),
    h('label', { class: 'f' }, 'Durée essais (min)', h('input', { type: 'number', min: 5, max: 120, value: st.practiceMin, onchange: e => { st.practiceMin = +e.target.value; } })),
    h('label', { class: 'f' }, 'Faux départ', selectEl([[0, 'Pas de pénalité'], [1, 'Retour au stand'], [2, 'Drive-through']], st.jumpStart != null ? st.jumpStart : 2, v => { st.jumpStart = +v; })),
    h('label', { class: 'f' }, 'Durée qualifs (min)', h('input', { type: 'number', min: 5, max: 60, value: st.qualiMin, onchange: e => { st.qualiMin = +e.target.value; } })),
    h('label', { class: 'f' }, 'DRS autorisé à partir du', selectEl([['auto', 'Auto : selon l\'année'], [2, 'Tour 2'], [3, 'Tour 3'], [1, 'Tour 1'], ['off', 'Pas de DRS']], st.drsLap == null ? 'auto' : st.drsLap, v => { st.drsLap = v === 'auto' || v === 'off' ? v : +v; })),
    h('label', { class: 'f' }, 'Voiture de sécurité', seg([['on', 'Activée'], ['off', 'Désactivée']], st.safetyCar === 'off' || st.safetyCar === false ? 'off' : 'on', v => { st.safetyCar = v; })),
    h('label', { class: 'f' }, 'Modèle de la voiture de sécurité', (STATE.safetyCars || []).length ? selectEl([['auto', 'Auto : celle de l\'année']].concat(STATE.safetyCars.map(x => [x.car + '/' + x.skin, x.label])), st.safetyCarModel || 'auto', v => { st.safetyCarModel = v; })
      : h('div', { class: 'muted small' }, 'Aucune voiture de sécurité installée : la safety car est désactivée.')),
    h('label', { class: 'f' }, 'Voiture de sécurité virtuelle (VSC)', seg([['auto', 'Auto (2015+)'], ['on', 'Oui'], ['off', 'Non']], st.vsc || 'auto', v => { st.vsc = v; })),
    h('label', { class: 'f' }, 'Anti-glisse des IA', seg([[0, 'Désactivé'], [1, 'Normal'], [2, 'Fort']], st.aiAssist != null ? st.aiAssist : 1, v => { st.aiAssist = +v; })),
    h('label', { class: 'f' }, 'Écarts de performance entre écuries', selectEl([['auto', 'Auto (packs mono-voiture)'], ['always', 'Toujours'], ['off', 'Jamais']], st.perfMode || 'auto', v => { st.perfMode = v; })),
    h('label', { class: 'f' }, 'Intensité des écarts', slider(0, 200, Math.round((st.perfScale != null ? st.perfScale : 1) * 100), v => { st.perfScale = v / 100; }, v => v + ' %' + (v === 100 ? ' · réaliste' : ''))),
    h('div', { class: 'col', style: { gridColumn: '1 / -1', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))', gap: '10px 20px' } },
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.sprints !== false, onchange: e => { st.sprints = e.target.checked; } }), 'Week-ends sprint (saisons 2021+)'),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.specialLiveries !== false, onchange: e => { st.specialLiveries = e.target.checked; } }), 'Livrées spéciales des Grands Prix'),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.applyNuzzi !== false, onchange: e => { st.applyNuzzi = e.target.checked; } }), 'Appliquer DRS, voiture de sécurité et VSC dans les apps Nuzzi'),
      h('label', { class: 'check', title: 'Pendant les essais libres, l\'ingénieur te donne des missions (tours de référence, validation, relais), mesure la voiture et règle ailerons, équilibre, freins, pressions et carrossage. Le meilleur réglage est enregistré sous « F1E Ingenieur » et rechargé la prochaine fois sur ce circuit.' }, h('input', { type: 'checkbox', checked: st.engineerSetup !== false, onchange: e => { st.engineerSetup = e.target.checked; } }), 'Ingénieur aux essais libres : missions et réglages automatiques de la voiture'),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.adaptive !== false, onchange: e => { st.adaptive = e.target.checked; } }), 'Niveau des IA adaptatif (s\'ajuste à ton rythme après chaque course)'),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.repaintNumbers !== false, onchange: e => { st.repaintNumbers = e.target.checked; } }), 'Repeindre mon numéro sur la livrée du pilote remplacé'),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.penalties !== false, onchange: e => { st.penalties = e.target.checked; } }), 'Pénalités : sorties de piste (3 tolérées, puis +10 s), contacts (+5 / +10 s, toi et les IA), et la règle des pneus ci-dessous si elle est active'),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.tyreRule !== false, onchange: e => { st.tyreRule = e.target.checked; } }), 'Deux types de pneus secs obligatoires en course (sinon +30 s)'),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.parcFerme !== false, onchange: e => { st.parcFerme = e.target.checked; } }), 'Parc fermé : réglages bloqués entre les qualifications et la course (sauf si la météo change)'),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.components !== false, onchange: e => { st.components = e.target.checked; } }), 'Moteurs et boîtes de vitesses limités par saison (règles de l\'époque) : usure, puis pénalité de grille au-delà du quota (toi et les IA)')),
    h('div', { class: 'muted small', style: { gridColumn: '1 / -1' } }, 'Écarts de performance : sur les saisons où toutes les écuries ont la même voiture (RSS, VRC, Formula Ultra…), le launcher ajoute du lest et une bride moteur selon la hiérarchie réelle de l\'année. Anti-glisse : les IA retrouvent du grip quand elles commencent à glisser et restent calmes au premier tour et aux relances.'),
  );
}

// ------------------------------------------------------------------ assistants de creation
// Barre d'etapes : on peut cliquer sur une etape deja faite pour y revenir
function wizardSteps(names, cur, onGo) {
  return h('div', { class: 'steps' }, names.map((n, i) => h('div', {
    class: 'step' + (i === cur ? ' on' : i < cur ? ' done' : '') + (onGo && i < cur ? ' click' : ''),
    title: onGo && i < cur ? 'Revenir à cette étape' : null,
    onclick: onGo && i < cur ? () => onGo(i) : null,
  }, (i + 1) + '. ' + n)));
}

// Plateau personnalise : le joueur compose la grille avec des ecuries de n'importe quelle saison -> pack (ou null)
function customGridModal() {
  return new Promise(resolve => {
    const sel = []; // { packId, teamId, year, name, color, carName, drivers }
    let cur = null, curPack = null;
    const ov = h('div', { class: 'overlay' });
    const box = h('div', { class: 'modal cg-m' }), PG = { a: 0, b: 0 };
    ov.append(box); document.body.append(ov);
    const done = v => { ov.remove(); resolve(v); };
    const years = (STATE.packs || []).filter(p => p.complete || p.officialTeams >= 6).sort((a, b) => b.year - a.year || String(a.label).localeCompare(String(b.label)));
    async function draw() {
      if (!cur && years[0]) { cur = years[0].id; }
      if (cur && (!curPack || curPack.id !== cur)) { curPack = await API.get('/pack/' + encodeURIComponent(cur)); }
      const has = (pid, tid) => sel.some(x => x.packId === pid && x.teamId === tid);
      const add = t => sel.push({ packId: curPack.id, teamId: t.id, year: curPack.year, name: t.name, color: t.color, carName: t.carName, drivers: t.drivers.map(d => d.name).join(' / ') });
      const toggle = t => { if (has(curPack.id, t.id)) sel.splice(sel.findIndex(x => x.packId === curPack.id && x.teamId === t.id), 1); else if (sel.length >= 15) { toast('15 écuries maximum'); return; } else add(t); FX.play('select'); draw(); };
      const row = (x, on, act) => h('button', { class: 'pf-b cg-r', style: { borderLeftColor: x.color || '' }, onclick: act }, h('b', null, x.name + (x.year ? ' ' + x.year : ''), h('small', null, x.drivers)), h('i', null, on));
      const teams = (curPack ? curPack.teams.filter(t => t.official || t.drivers.length) : []);
      box.replaceChildren(h('div', { class: 'row' }, h('div', { class: 'grow' }, h('h2', null, 'Plateau personnalisé'), h('div', { class: 'muted small' }, 'Compose ta grille avec des écuries de n\'importe quelle saison : 2 à 15 écuries, avec leurs deux pilotes et leur voiture.'))),
        h('div', { class: 'cg-cols' },
          h('div', null, h('div', { class: 'row' }, selectEl(years.map(p => [p.id, f1PackLabel(p, p.year)]), cur, v => { cur = v; PG.a = 0; draw(); }), h('button', { class: 'btn sm', onclick: () => { for (const t of teams.filter(t => t.official)) if (!has(curPack.id, t.id) && sel.length < 15) add(t); draw(); } }, 'Tout ajouter')),
            cpPaged(teams, t => row({ name: t.name, color: t.color, drivers: t.carName + ' · ' + t.drivers.map(d => d.name).join(' / ') }, has(curPack.id, t.id) ? '✓' : '+', () => toggle(t)), { st: PG, key: 'a', w: 380, h: 50, cls: 'rows' })),
          h('div', null, h('h3', null, 'Ta grille · ' + sel.length + ' écurie' + (sel.length > 1 ? 's' : '') + ', ' + sel.length * 2 + ' voitures'),
            sel.length ? cpPaged(sel, x => row(x, '✕', () => { sel.splice(sel.indexOf(x), 1); draw(); }), { st: PG, key: 'b', w: 340, h: 50, cls: 'rows' }) : h('div', { class: 'muted' }, 'Clique sur une écurie à gauche pour l\'ajouter.'))),
        h('div', { class: 'row' }, h('button', { class: 'btn ghost', onclick: () => done(null) }, 'Annuler'), h('div', { class: 'grow' }),
          h('button', { class: 'btn pri', disabled: sel.length < 2, onclick: () => safe(async () => { done(await API.post('/custom-pack', { picks: sel.map(x => ({ packId: x.packId, teamId: x.teamId })) })); }) }, 'Utiliser cette grille ▸')));
    }
    draw();
  });
}

async function renderQuick() {
  const PL = PRESET_LEVEL, PT = PL ? presetTitle(PL) : '';
  const f1 = !PL || PL === 'F1', NAME = PL === 'F1' ? 'Grand Prix' : 'Course rapide';
  crumbs(...['Menu', PT, NAME].filter(Boolean));
  const W = { step: 0, pack: null, team: null, seat: null, event: null, track: null, layout: '', weather: 'auto', hour: '', st: Object.assign({}, STATE.settings), sprint: false };
  let TR = null;
  async function draw() {
    const steps = [f1 ? 'Saison' : 'Voiture', 'Écurie', 'Circuit', 'Réglages'];
    const body = h('div');
    view(h('h1', null, NAME), h('div', { class: 'sub' }, 'Choisis ' + (PL && PL !== 'F1' ? 'ta voiture' : 'l\'année') + ', ton écurie et le circuit. Content Manager lance ensuite la course avec Pure et CSP.'), wizardSteps(steps, W.step, i => { W.step = i; draw(); }), body);
    if (W.step === 0) body.append(!f1 ? null : h('div', { class: 'panel mb' }, h('div', { class: 'row' }, h('div', { class: 'grow' }, h('b', null, 'Grille de la saison, ou ta propre grille ?'), h('div', { class: 'muted small' }, 'Choisis une saison ci-dessous (voitures et pilotes de cette année), ou compose ta grille avec des écuries de plusieurs époques.')),
      h('button', { class: 'btn', onclick: () => safe(async () => { const pk = await customGridModal(); if (pk) { W.pack = pk; W.team = null; W.seat = null; W.livery = null; W.step = 1; draw(); } }) }, 'Plateau personnalisé…'))),
      seasonPicker(async p => { W.pack = await API.get('/pack/' + encodeURIComponent(p.id)); W.st = Object.assign({}, STATE.settings); W.rules = await catRulesInto(W.st, packCat(p.id)); W.step = 1; draw(); }, { selected: W.pack && W.pack.id, only: PL }));
    if (W.step === 1) {
      body.append(h('div', { class: 'row' }, h('h2', { class: 'grow' }, W.pack.title), liveryButton(W.pack, W.livery, l => { W.team = 'own'; W.seat = 0; W.livery = l.skin; W.step = 2; draw(); })),
        h('div', { class: 'sub mb' }, 'Clique sur un pilote pour prendre son baquet.'),
        teamPicker(W.pack, W, (t, s) => { W.team = t.id; W.seat = s; W.livery = null; W.step = 2; draw(); }));
    }
    if (W.step === 2) {
      if (!TR) TR = await API.get('/tracks');
      const cal = W.pack.calendar;
      body.append(h('h2', null, 'Calendrier ' + (W.pack.series ? W.pack.title : W.pack.year)), h('div', { class: 'cal mt' }, cal.map(r => h('div', {
        class: 'rc' + (W.event === r.event ? ' cur' : '') + (r.status === 'missing' ? ' skipped' : ''), style: { cursor: r.status === 'missing' ? 'not-allowed' : 'pointer' },
        onclick: () => { if (r.status === 'missing') return; W.event = r.event; W.track = null; W.sprint = !!r.sprint && W.pack.year >= 2021; W.step = 3; draw(); },
      }, h('div', { class: 'n' }, fmtDate(r.date), r.sprint ? '  · SPRINT' : ''), h('div', { class: 'g' }, flag(r.flag), r.gp.replace('Grand Prix ', 'GP ')),
        h('div', { class: 'muted small' }, r.status === 'missing' ? 'Circuit non installé' : r.trackName)))));
      body.append(h('h2', { class: 'mt2' }, 'Ou un autre circuit installé'), h('div', { class: 'row mt' },
        trackButton(TR.tracks, t => { W.track = t.track; W.layout = t.layout; W.event = null; W.sprint = false; W.step = 3; draw(); }, 'Choisir un circuit ▸')));
    }
    if (W.step === 3) {
      const ev = W.event ? W.pack.calendar.find(r => r.event === W.event) : null;
      body.append(h('div', { class: 'panel' }, h('div', { class: 'row' },
        h('div', { class: 'grow' }, h('h2', null, ev ? ev.gp : 'Course libre'), h('div', { class: 'muted' }, ev ? ev.trackName : (W.track + ' ' + W.layout))),
        ev && ev.sprint && W.pack.year >= 2021 ? h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: W.sprint, onchange: e => { W.sprint = e.target.checked; } }), 'Week-end sprint') : null,
        h('label', { class: 'f' }, 'Heure du départ', selectEl([['', 'Heure réelle']].concat(Array.from({ length: 17 }, (_, i) => [i + 8, (i + 8) + ' h'])), W.hour, v => { W.hour = v; })),
        h('label', { class: 'f' }, 'Météo', selectEl(WEATHER, W.weather, v => { W.weather = v; })))),
      h('h2', { class: 'mt2 mb' }, 'Réglages'), rulesNote(W.rules), raceSettingsForm(W.st, { noWeather: true, redraw: draw }));
    }
    const actions = h('div', { class: 'footer-actions' },
      (BACK = W.step > 0 ? () => { W.step--; draw(); } : null, W.step > 0 ? h('button', { class: 'btn ghost', onclick: () => { W.step--; draw(); } }, '◂ Étape précédente') : h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Menu')),
      W.step === 3 ? h('button', { class: 'btn pri big', onclick: () => safe(async () => {
        const s = await API.post('/new/quick', { packId: W.pack.id, team: W.team, seat: W.seat, livery: W.livery, event: W.event, track: W.track, layout: W.layout, weather: W.weather === 'auto' ? null : W.weather, hour: W.hour, sprint: W.sprint, settings: W.st });
        await launch(s.id);
      }) }, 'Lancer la course ▸') : null);
    body.append(actions);
  }
  draw();
}

async function renderChampionship() {
  const PL = PRESET_LEVEL, PT = PL ? presetTitle(PL) : '';
  crumbs(...['Menu', PT, 'Championnat'].filter(Boolean));
  const W = { step: 0, pack: null, team: null, seat: null, rounds: null, st: Object.assign({}, STATE.settings), allTeams: false };
  function draw() {
    const body = h('div');
    view(h('h1', null, 'Championnat'), h('div', { class: 'sub' }, PL && PL !== 'F1' ? 'Une saison complète avec le calendrier, le barème et les règles de ce championnat.' : 'Une saison complète : en F1 avec le vrai calendrier, les vrais pilotes et le barème de l\'époque, ou dans un autre championnat de monoplaces avec ses propres règles.'),
      wizardSteps([PL && PL !== 'F1' ? 'Voiture' : 'Saison', 'Écurie', 'Calendrier', 'Règles et IA'], W.step, i => { W.step = i; draw(); }), body);
    if (W.step === 0) body.append(seasonPicker(async p => { W.pack = await API.get('/pack/' + encodeURIComponent(p.id)); W.st = Object.assign({}, STATE.settings); W.rules = await catRulesInto(W.st, packCat(p.id)); W.rounds = W.pack.calendar.filter(r => r.status !== 'missing').map(r => r.event); W.step = 1; draw(); }, { only: PL }));
    if (W.step === 1) body.append(h('div', { class: 'row' }, h('h2', { class: 'grow' }, W.pack.title), liveryButton(W.pack, W.livery, l => { W.team = 'own'; W.seat = 0; W.livery = l.skin; W.step = 2; draw(); })),
      h('div', { class: 'sub mb' }, 'Prends le baquet d\'un pilote.'), teamPicker(W.pack, W, (t, s) => { W.team = t.id; W.seat = s; W.livery = null; W.step = 2; draw(); }));
    if (W.step === 2) {
      const missing = W.pack.calendar.filter(r => r.status === 'missing');
      body.append(h('div', { class: 'row' }, h('h2', { class: 'grow' }, W.rounds.length + ' manches'),
        h('button', { class: 'btn sm', onclick: () => { W.rounds = W.pack.calendar.filter(r => r.status !== 'missing').map(r => r.event); draw(); } }, 'Tout'),
        h('button', { class: 'btn sm', onclick: () => { W.rounds = []; draw(); } }, 'Rien')),
      missing.length ? h('div', { class: 'muted small mt' }, 'Non installés (ignorés) : ' + missing.map(r => r.name).join(', ')) : null,
      h('div', { class: 'cal mt' }, W.pack.calendar.map(r => {
        const on = W.rounds.includes(r.event);
        return h('div', { class: 'rc' + (on ? ' cur' : '') + (r.status === 'missing' ? ' skipped' : ''), style: { cursor: 'pointer' }, onclick: () => {
          if (r.status === 'missing') return;
          W.rounds = on ? W.rounds.filter(x => x !== r.event) : W.pack.calendar.filter(x => x.event === r.event || W.rounds.includes(x.event)).map(x => x.event); draw();
        } }, h('div', { class: 'n' }, fmtDate(r.date), r.sprint ? ' · SPRINT' : ''), h('div', { class: 'g' }, flag(r.flag), r.gp.replace('Grand Prix ', 'GP ')),
        h('div', { class: 'muted small' }, r.status === 'missing' ? 'Non installé' : r.trackName));
      })));
    }
    if (W.step === 3) {
      const ru = W.pack.rules;
      body.append(h('div', { class: 'panel mb' }, h('h3', null, 'Règlement ' + (ru.series ? ru.series : W.pack.year)), h('div', { class: 'kv mt' },
        h('b', null, 'Points'), h('span', null, ru.points.join('-') + (ru.series && ru.points.length >= 10 ? '…' : '') + (ru.pole ? ' + ' + ru.pole + ' pt' + (ru.pole > 1 ? 's' : '') + ' pole' : '') + (ru.fastestLap ? ' + ' + (ru.fastestLapPts || 1) + ' pt meilleur tour' : '') + (ru.doubleFinale ? ' · points doubles à la finale' : '')),
        ru.sprint ? h('b', null, 'Sprint') : null, ru.sprint ? h('span', null, ru.sprintPoints.join('-')) : null,
        h('b', null, 'DRS'), h('span', null, ru.drs.label), h('b', null, 'Voiture de sécurité virtuelle'), h('span', null, ru.vsc ? 'Oui' : ru.series ? 'Non' : 'Non (pas encore inventée)'),
        h('b', null, 'Pneus'), h('span', null, ru.tyres + (ru.refuel ? ' · ravitaillement autorisé à l\'époque (ici : plein au départ, comme depuis 2010)' : '')),
        ru.engines ? h('b', null, 'Moteurs') : null, ru.engines ? h('span', null, ru.engines) : null)),
        rulesNote(W.rules), raceSettingsForm(W.st),
        W.pack.series ? null : h('label', { class: 'check mt' }, h('input', { type: 'checkbox', checked: W.allTeams, onchange: e => { W.allTeams = e.target.checked; } }), 'Inclure les écuries hors saison (ex. Cadillac en 2025)'));
    }
    body.append(h('div', { class: 'footer-actions' },
      (BACK = W.step > 0 ? () => { W.step--; draw(); } : null, W.step > 0 ? h('button', { class: 'btn ghost', onclick: () => { W.step--; draw(); } }, '◂ Étape précédente') : h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Menu')),
      W.step === 2 ? h('button', { class: 'btn pri', disabled: !W.rounds.length, onclick: () => { W.step = 3; draw(); } }, 'Suivant ▸') : null,
      W.step === 3 ? h('button', { class: 'btn pri big', onclick: () => safe(async () => {
        const s = await API.post('/new/championship', { packId: W.pack.id, team: W.team, seat: W.seat, livery: W.livery, rounds: W.rounds, settings: W.st, allTeams: W.allTeams });
        await loadState(); go('#/partie/' + s.id);
      }) }, 'Créer le championnat ▸') : null));
  }
  draw();
}

// une etape de carriere : annee + voitures (pack) modifiables
function packName(p) { return (p.title || p.label) + (p.kind === 'single' ? ' · mono-modèle' : ''); }
function stageEditor(s, redraw) {
  const years = Array.from(new Set(STATE.packs.map(p => p.year))).sort((a, b) => a - b);
  const yearSel = selectEl(years.map(y => [y, String(y)]), s.year, v => {
    s.year = +v;
    if (s.level === 'F1') {
      const cur = STATE.packs.find(p => p.id === s.packId);
      const same = STATE.packs.filter(p => p.year === s.year);
      const pick = same.find(p => cur && p.kind === cur.kind) || same[0];
      if (pick) s.packId = pick.id;
    }
    redraw();
  });
  yearSel.style.minWidth = '90px'; yearSel.style.width = '90px';
  if (s.level !== 'F1') return h('div', { class: 'row grow' }, h('b', null, seriesTitle(s.level)), yearSel);
  const opts = STATE.packs.filter(p => p.year === s.year);
  const packSel = selectEl(opts.map(p => [p.id, packName(p)]), s.packId, v => { s.packId = v; redraw(); });
  packSel.title = 'Voitures utilisées pour cette saison';
  return h('div', { class: 'row grow' }, h('b', null, 'F1'), yearSel, packSel, opts.length > 1 ? h('span', { class: 'muted small' }, opts.length + ' choix') : null);
}

// Format de saison : nombre de courses pour un calendrier de n manches
function formatTarget(n, pct) { return !pct || pct >= 100 ? n : Math.max(1, Math.min(n, Math.round(n * pct / 100))); }
// Choix des circuits : W.rounds (evenements choisis), limite a "target", ordre du vrai calendrier garde
function circuitGrid(cal, target, W, redraw) {
  const spread = () => { const n = cal.length, k = target; if (k >= n) return cal.map(r => r.event); const idx = new Set(); for (let i = 0; i < k; i++) idx.add(k === 1 ? 0 : Math.round(i * (n - 1) / (k - 1))); return cal.filter((r, i) => idx.has(i)).map(r => r.event); };
  return h('div', null,
    h('div', { class: 'row' }, h('span', { class: 'badge' + (W.rounds.length === target ? ' ok' : ' red') }, W.rounds.length + ' / ' + target + ' courses choisies'), h('span', { class: 'grow' }),
      h('button', { class: 'btn sm', onclick: () => { W.rounds = []; redraw(); } }, 'Tout retirer'),
      h('button', { class: 'btn sm', onclick: () => { W.rounds = spread(); redraw(); } }, 'Choisir pour moi')),
    h('div', { class: 'muted small mt' }, 'Clique sur les Grands Prix que tu veux courir. Ils seront courus dans l\'ordre du vrai calendrier.'),
    h('div', { class: 'cards mt' }, cal.map(r => { const on = W.rounds.includes(r.event); return h('div', { class: 'card tight' + (on ? ' sel' : ''), onclick: () => {
      if (on) W.rounds = W.rounds.filter(x => x !== r.event);
      else if (W.rounds.length < target) W.rounds = cal.filter(x => x.event === r.event || W.rounds.includes(x.event)).map(x => x.event);
      else return toast('Déjà ' + target + ' courses : retire un Grand Prix d\'abord');
      redraw(); } }, h('div', { class: 'ti' }, (r.flag || '') + ' ' + r.gp), h('div', { class: 'muted small' }, r.trackName || r.name)); })));
}
// Format de saison + circuits : { format, rounds } ou null si annule
function seasonSetupModal(title, cal, pct0) {
  return new Promise(resolve => {
    const W = { rounds: [], format: pct0 || 100, init: false };
    const ov = h('div', { class: 'overlay' });
    const box = h('div', { class: 'modal', style: { maxWidth: '1100px', width: '92vw', maxHeight: '88vh', overflow: 'auto' } });
    ov.append(box); document.body.append(ov);
    const done = v => { ov.remove(); resolve(v); };
    function draw() {
      const target = formatTarget(cal.length, W.format);
      if (!W.init || W.rounds.length > target) { W.rounds = target >= cal.length ? cal.map(r => r.event) : []; W.init = true; }
      box.innerHTML = '';
      box.append(h('h2', null, title),
        h('div', { class: 'muted small' }, 'Pourcentage de la saison à courir (' + cal.length + ' Grands Prix au calendrier réel).'),
        seg([[25, '25 %'], [50, '50 %'], [75, '75 %'], [100, '100 %']], W.format, v => { W.format = +v; W.init = false; draw(); }),
        target < cal.length ? circuitGrid(cal, target, W, draw) : h('div', { class: 'muted small mt' }, 'Les ' + cal.length + ' Grands Prix de la saison seront courus.'),
        h('div', { class: 'footer-actions' },
          h('button', { class: 'btn ghost', onclick: () => done(null) }, 'Annuler'),
          h('button', { class: 'btn pri', disabled: W.rounds.length !== target, onclick: () => done({ format: W.format, rounds: W.rounds.slice() }) }, 'Valider ces ' + target + ' courses ▸')));
    }
    draw();
  });
}
async function changeYear(s) {
  const cur = s.season.packId;
  const packs = STATE.packs.slice().sort((a, b) => a.year - b.year || String(a.title).localeCompare(String(b.title)));
  const id = await new Promise(resolve => {
    let v = (packs.find(p => p.year === s.season.year + 1) || packs[0]).id;
    const ov = h('div', { class: 'overlay' });
    const box = h('div', { class: 'modal', style: { maxWidth: '520px' } });
    ov.append(box); document.body.append(ov);
    const done = r => { ov.remove(); resolve(r); };
    box.append(h('h2', null, 'Année des voitures'), h('div', { class: 'muted small' }, 'Tu gardes ton écurie, ton baquet et les circuits déjà choisis (ceux qui n\'existent pas cette année-là sont retirés).'),
      h('div', { class: 'mt' }, selectEl(packs.map(p => [p.id, p.year + ' — ' + (p.title || p.label) + (p.id === cur ? ' (actuelle)' : '')]), v, x => { v = x; })),
      h('div', { class: 'footer-actions' }, h('button', { class: 'btn ghost', onclick: () => done(null) }, 'Annuler'), h('button', { class: 'btn pri', onclick: () => done(v) }, 'Valider ▸')));
  });
  if (!id || id === cur) return;
  const r = await API.post('/save/' + s.id + '/year', { packId: id });
  toast('Saison changée : ' + r.season.calendar.length + ' / ' + r.newFull + ' Grands Prix' + (r.droppedRounds ? ' · ' + r.droppedRounds + ' circuit' + (r.droppedRounds > 1 ? 's' : '') + ' absent' + (r.droppedRounds > 1 ? 's' : '') + ' cette année' : '') + (r.addedRounds ? ' · ' + r.addedRounds + ' ajouté' + (r.addedRounds > 1 ? 's' : '') + ' pour garder le format' : ''), true);
  renderHub(s.id, 'cal');
}
async function reconfigureSeason(s) {
  const se = s.season;
  let cal;
  if (se.level && se.level !== 'F1') return toast('Disponible pour les saisons de F1');
  const pk = await API.get('/pack/' + encodeURIComponent(se.packId));
  cal = (pk.calendar || []).filter(r => r.status !== 'missing');
  const r = await seasonSetupModal('Format et circuits — ' + (se.label || ''), cal, (s.career && s.career.format) || 100);
  if (!r) return;
  await API.post('/save/' + s.id + '/reconfigure', r);
  toast('Saison reconfigurée', true);
  renderHub(s.id, 'cal');
}
// Fenetre de choix des circuits (nouvelle saison de carriere) -> liste des evenements, ou null si annule
function pickCircuitsModal(title, cal, target) {
  return new Promise(resolve => {
    const W = { rounds: [] };
    const ov = h('div', { class: 'overlay' });
    const box = h('div', { class: 'modal', style: { maxWidth: '1100px', width: '92vw', maxHeight: '88vh', overflow: 'auto' } });
    ov.append(box); document.body.append(ov);
    const done = v => { ov.remove(); resolve(v); };
    function draw() {
      box.innerHTML = '';
      box.append(h('h2', null, title), circuitGrid(cal, target, W, draw), h('div', { class: 'footer-actions' },
        h('button', { class: 'btn ghost', onclick: () => done(null) }, 'Annuler'),
        h('button', { class: 'btn pri', disabled: W.rounds.length !== target, onclick: () => done(W.rounds.slice()) }, 'Valider ces ' + target + ' courses ▸')));
    }
    draw();
  });
}

// Fiche d'une carriere existante (ecran "Continuer")
function careerCard(sv) {
  const c = sv.card || {};
  return h('div', { class: 'card ccard', style: { '--tc': c.color || '#e10600' }, onclick: () => go('#/partie/' + sv.id) },
    h('div', { class: 'ti' }, sv.name), h('div', { class: 'muted small' }, c.season || sv.summary),
    h('div', { class: 'kv mt' },
      h('b', null, 'Écurie'), h('span', null, c.team || '—'),
      h('b', null, 'Championnat'), h('span', null, c.pos ? 'P' + c.pos + ' · ' + c.points + ' pts' : '—'),
      h('b', null, 'Progression'), h('span', null, (c.done != null ? c.done + '/' + c.total + ' manches' : '—') + (c.stage ? ' · saison ' + c.stage : '')),
      h('b', null, 'Argent'), h('span', null, c.money != null ? c.money + ' M€' : '—'),
      h('b', null, 'Dernière course'), h('span', null, c.last ? (c.last.gp + ' · ' + (c.last.dnf ? 'Abandon' : c.last.pos ? 'P' + c.last.pos : '—')) : 'Aucune')),
    h('div', { class: 'muted small mt' }, 'Dernière partie : ' + new Date(sv.updated).toLocaleString('fr-FR')),
    h('div', { class: 'row mt' }, h('button', { class: 'btn pri' }, 'Continuer ▸')));
}

// categories d'une carriere (la ou elle a ete lancee + la saison en cours) ; anciennes sauvegardes : F1 + niveau actuel
function careerCats(sv) { const c = sv.card || {}; return c.cats || ['f1', (typeof LEVEL_CAT !== 'undefined' && LEVEL_CAT[c.level]) || 'f1']; }
function careerSavesOf(cat) { return STATE.saves.filter(x => x.type === 'career' && (!cat || careerCats(x).includes(cat))).sort((a, b) => (b.updated || 0) - (a.updated || 0)); }
async function renderCareer() {
  const CC0 = typeof CAREER_CAT !== 'undefined' && CAREER_CAT && typeof catById === 'function' ? catById(CAREER_CAT).name : null;
  crumbs(...['Menu', CC0, 'Carrière pilote'].filter(Boolean));
  await loadState();
  const CC = typeof CAREER_CAT !== 'undefined' ? CAREER_CAT : null;
  const mine = careerSavesOf(CC);
  if (mine.length && !renderCareer.fresh) {
    view(h('h1', null, 'Carrière pilote'), h('div', { class: 'sub' }, 'Reprends ta carrière là où tu l\'as laissée, ou lance-en une nouvelle.'),
      h('div', { class: 'cards mt' },
        h('div', { class: 'card ccard new', onclick: () => { renderCareer.fresh = true; renderCareer(); } }, h('div', { class: 'ti' }, 'Nouvelle carrière'),
          h('div', { class: 'muted small mt' }, 'Crée ton parcours, choisis le format de saison, les circuits et ta première écurie.'), h('div', { class: 'row mt' }, h('button', { class: 'btn' }, 'Commencer ▸'))),
        mine.map(careerCard)));
    return;
  }
  renderCareer.fresh = false;
  const tpls = await API.get('/career/templates' + (CC ? '?cat=' + CC : ''));
  const ccName = CC && typeof catById === 'function' ? catById(CC).name : 'F1';
  const W = { step: 0, tpl: null, stages: null, team: null, seat: null, realistic: true, st: Object.assign({}, STATE.settings), firstPack: null, format: 100, rounds: null };
  const p = STATE.profile;
  async function loadFirst() {
    const s = W.stages[0];
    W.firstPack = s.level === 'F1' ? await API.get('/pack/' + encodeURIComponent(s.packId)) : await API.get('/junior/' + s.level);
  }
  async function draw() {
    const body = h('div');
    view(h('h1', null, 'Carrière pilote' + (CC ? ' · ' + ccName : '')), h('div', { class: 'sub' }, 'Ton pilote, ton casque, ton numéro — et un parcours saison après saison. Les bonnes saisons t\'ouvrent les meilleures écuries.'),
      wizardSteps(['Mon pilote', 'Parcours', 'Format & circuits', 'Première écurie', 'Réglages'], W.step, i => { W.step = i; draw(); }), body);
    if (W.step === 0) {
      body.append(h('div', { class: 'panel' }, h('div', { class: 'row' },
        h('div', { class: 'grow' }, h('div', { class: 'h', style: { fontSize: '30px', fontStyle: 'italic' } }, p.name, ' ', h('span', { class: 'red' }, '#' + p.number)),
          h('div', { class: 'muted' }, flag(p.nat), NATS[p.nat] || p.nat, ' · casques personnalisés : ', Object.keys(p.helmets || {}).length + Object.keys(p.cspHelmets || {}).length)),
        h('button', { class: 'btn', onclick: () => go('#/pilote') }, 'Modifier mon pilote / casque'))),
      h('div', { class: 'muted small mt' }, 'Ton nom et ton numéro apparaissent en course et dans Content Manager. Ton casque est appliqué sur chaque livrée que tu pilotes, et ta livrée change automatiquement quand tu changes d\'écurie.'));
    }
    if (W.step === 1) {
      if (!tpls.length) body.append(h('div', { class: 'empty' }, 'Aucune voiture de ' + ccName + ' installée : installe-en une (Catégories › Trouver) pour lancer une carrière dans cette catégorie.'));
      body.append(h('div', { class: 'cards' }, tpls.map(t => h('div', { class: 'card' + (W.tpl === t.id ? ' sel' : ''), onclick: () => { W.tpl = t.id; W.stages = JSON.parse(JSON.stringify(t.stages)); draw(); } },
        h('div', { class: 'ti' }, t.title), h('div', { class: 'muted small mt' }, t.desc), h('div', { class: 'row mt' }, h('span', { class: 'badge' }, t.stages.length + ' saisons'))))));
      if (W.stages) {
        const fam = p => p.kind === 'multi' ? 'Voitures d\'époque (S2, CIM…)' : (p.source || 'Mono-modèle');
        const fams = Array.from(new Set(STATE.packs.map(fam)));
        body.append(h('h2', { class: 'mt2' }, 'Ton parcours'), h('div', { class: 'muted small' }, 'Pour chaque saison, choisis l\'année et les voitures. Tu peux aussi ajouter, retirer ou déplacer des saisons.'),
          h('div', { class: 'row mt' }, h('span', { class: 'muted' }, 'Mêmes voitures pour toute la carrière :'), fams.map(f => h('button', { class: 'btn sm', onclick: () => {
            for (const st of W.stages) if (st.level === 'F1') { const pk = STATE.packs.find(p => p.year === st.year && fam(p) === f); if (pk) st.packId = pk.id; }
            draw();
          } }, f))),
          h('div', { class: 'col mt' }, W.stages.map((s, i) => h('div', { class: 'panel tight row' },
            h('span', { class: 'badge red' }, 'Saison ' + (i + 1)), stageEditor(s, draw),
            h('span', { class: 'muted small' }, i === 0 ? 'écurie au choix' : s.team === 'offers' ? 'selon tes offres' : 'écurie au choix'), s.dynamic ? h('span', { class: 'badge blue' }, 'mercato dynamique') : null,
            h('button', { class: 'btn sm', title: 'Monter', disabled: i === 0, onclick: () => { W.stages.splice(i - 1, 0, W.stages.splice(i, 1)[0]); draw(); } }, '▲'),
            h('button', { class: 'btn sm', title: 'Descendre', disabled: i === W.stages.length - 1, onclick: () => { W.stages.splice(i + 1, 0, W.stages.splice(i, 1)[0]); draw(); } }, '▼'),
            h('button', { class: 'btn sm', disabled: W.stages.length <= 1, onclick: () => { W.stages.splice(i, 1); draw(); } }, 'Retirer')))),
          h('div', { class: 'row mt' }, h('span', { class: 'muted' }, 'Ajouter :'),
            selectEl([['', '— Saison F1 —']].concat(STATE.packs.map(p => [p.id, p.title])), '', v => { if (!v) return; const pk = STATE.packs.find(p => p.id === v); W.stages.push({ level: 'F1', packId: v, year: pk.year, team: 'offers' }); draw(); }),
            selectEl([['', '— Formation —']].concat(STATE.juniors.map(j => [j.level, j.title + ' (' + j.carName + ')'])), '', v => { if (!v) return; const y = (W.stages[W.stages.length - 1] || {}).year || 2025; W.stages.push({ level: v, year: y, team: 'choose' }); draw(); })));
      }
    }
    if (W.step === 2) {
      if (!W.firstPack) await loadFirst();
      const cal = (W.firstPack.calendar || []).filter(r => r.status !== 'missing');
      const target = formatTarget(cal.length, W.format);
      if (!W.rounds) W.rounds = target >= cal.length ? cal.map(r => r.event) : [];
      W.target = cal.length ? target : null;
      body.append(h('h2', null, 'Format de saison'), h('div', { class: 'muted small' }, 'Le nombre de courses est calculé d\'après le calendrier de chaque saison. Il s\'applique à toutes les saisons de ta carrière.'),
        seg([[25, '25 %'], [50, '50 %'], [75, '75 %'], [100, '100 %']], W.format, v => { W.format = +v; W.rounds = null; draw(); }));
      if (cal.length && target < cal.length) body.append(h('h2', { class: 'mt2' }, 'Circuits de ta première saison'), circuitGrid(cal, target, W, draw),
        h('div', { class: 'muted small mt' }, 'Pour chaque nouvelle saison de ta carrière, tu choisiras de nouveau tes circuits.'));
    }
    if (W.step === 3) {
      if (!W.firstPack) await loadFirst();
      body.append(h('h2', null, W.firstPack.title || W.firstPack.label),
        h('label', { class: 'check mt mb' }, h('input', { type: 'checkbox', checked: W.realistic, onchange: e => { W.realistic = e.target.checked; } }), 'Réputation de débutant (tu commences en bas de l\'affiche, les offres viennent avec les résultats)'),
        teamPicker(W.firstPack, W, (t, s) => { W.team = t.id; W.seat = s; W.step = 4; draw(); }));
    }
    if (W.step === 4 && W.stages && W.rulesFor !== W.stages[0].level) { W.rulesFor = W.stages[0].level; W.st = Object.assign({}, STATE.settings); W.rules = await catRulesInto(W.st, LEVEL_CAT[W.stages[0].level] || 'f1'); }
    if (W.step === 4) body.append(rulesNote(W.rules, true), raceSettingsForm(W.st), h('h2', { class: 'mt2' }, 'Aides et dégâts de cette carrière'), h('div', { class: 'muted small mb' }, 'Gardés avec la carrière : tu peux avoir des dégâts différents d\'une carrière à l\'autre. Modifiables plus tard dans l\'onglet Réglages de la carrière.'), assistsPanel(W.st));
    body.append(h('div', { class: 'footer-actions' },
      (BACK = W.step > 0 ? () => { W.step--; draw(); } : null, W.step > 0 ? h('button', { class: 'btn ghost', onclick: () => { W.step--; draw(); } }, '◂ Étape précédente') : h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Menu')),
      W.step < 3 ? h('button', { class: 'btn pri', disabled: (W.step === 1 && !W.stages) || (W.step === 2 && W.target && W.rounds && W.rounds.length !== W.target), onclick: () => { if (W.step === 1) { W.firstPack = null; W.rounds = null; } W.step++; draw(); } }, 'Suivant ▸') : null,
      W.step === 4 ? h('button', { class: 'btn pri big', onclick: () => safe(async () => {
        const rounds = W.rounds && W.rounds.length && W.stages[0].level === 'F1' ? W.rounds : null;
        const s = await API.post('/new/career', { stages: W.stages, team: W.team, seat: W.seat, realistic: W.realistic, settings: W.st, template: W.tpl, format: W.format, rounds, cat: CC || undefined });
        await loadState(); go('#/partie/' + s.id);
      }) }, 'Commencer ma carrière ▸') : null));
  }
  draw();
}

async function renderMyTeam() {
  crumbs('Menu', 'Mon Écurie');
  const W = { step: 0, pack: null, name: 'Gaby Racing', color: '#00b4ff', chassis: null, livery: null, mate: null, level: 'normal', st: Object.assign({}, STATE.settings), free: null };
  async function draw() {
    const body = h('div');
    view(h('h1', null, 'Mon Écurie'), h('div', { class: 'sub' }, 'Ta propre équipe en F1 : tu choisis le châssis et la livrée, tu recrutes ton coéquipier et tu développes la voiture avec ton budget.'),
      wizardSteps(['Saison', 'Identité & châssis', 'Livrée', 'Coéquipier', 'Réglages'], W.step, i => { W.step = i; draw(); }), body);
    if (W.step === 0) body.append(seasonPicker(async p => { W.pack = await API.get('/pack/' + encodeURIComponent(p.id)); W.chassis = W.pack.teams[W.pack.teams.length - 1].car; W.step = 1; draw(); }, { series: false }));
    if (W.step === 1) {
      const cars = Array.from(new Map(W.pack.teams.map(t => [t.car, t])).values());
      body.append(h('div', { class: 'form' },
        h('label', { class: 'f' }, 'Nom de l\'écurie', h('input', { type: 'text', value: W.name, oninput: e => { W.name = e.target.value; } })),
        h('label', { class: 'f' }, 'Couleur', h('input', { type: 'color', value: W.color, oninput: e => { W.color = e.target.value; }, style: { height: '40px', width: '80px' } })),
        h('label', { class: 'f' }, 'Difficulté (budget et retard de départ)', seg([['easy', 'Facile'], ['normal', 'Normal'], ['hard', 'Difficile']], W.level, v => { W.level = v; }))),
      h('h2', { class: 'mt2' }, 'Châssis'), h('div', { class: 'muted small mb' }, W.pack.kind === 'single' ? 'Toutes les voitures sont identiques : seule la livrée change.' : 'Chaque écurie a son modèle : choisis la base de ta voiture.'),
      h('div', { class: 'cards' }, cars.map(t => h('div', { class: 'card' + (W.chassis === t.car ? ' sel' : ''), onclick: () => { W.chassis = t.car; W.livery = null; draw(); } },
        h('div', { class: 'stripe', style: { background: t.color } }), h('div', { class: 'ti' }, t.carName), h('div', { class: 'muted small' }, 'Base ' + t.name)))));
    }
    if (W.step === 2) {
      const skins = [];
      for (const t of W.pack.teams) for (const d of t.drivers.concat(t.reserves || [])) if (d.car === W.chassis) skins.push({ skin: d.skin, label: t.name + ' — ' + d.name });
      body.append(h('div', { class: 'muted mb' }, 'Livrée de base (ton nom, ton numéro et ton casque sont ajoutés automatiquement). Astuce : avec l\'app CSP « carpainter », tu peux peindre ta propre livrée sur cette voiture puis la choisir ici.'),
        h('div', { class: 'cards' }, skins.map(s => h('div', { class: 'card' + (W.livery === s.skin ? ' sel' : ''), onclick: () => { W.livery = s.skin; draw(); } },
          h('img', { class: 'pv', src: '/img/car/' + encodeURIComponent(W.chassis) + '/' + encodeURIComponent(s.skin) + '/preview.jpg', loading: 'lazy' }), h('div', { class: 'small' }, s.label)))));
    }
    if (W.step === 3) {
      if (!W.free) {
        const pool = [];
        for (const t of W.pack.teams) { t.drivers.forEach(d => pool.push(Object.assign({ team: t.name, seat: true }, d))); (t.reserves || []).forEach(d => pool.push(Object.assign({ team: t.name + ' (réserve)', seat: false }, d))); }
        W.free = pool.sort((a, b) => (b.rating || 0) - (a.rating || 0));
      }
      body.append(h('div', { class: 'muted mb' }, 'Recrute ton coéquipier. S\'il roulait pour une autre écurie, il est remplacé par un réserviste ou un espoir de F2.'),
        h('table', { class: 'tb' }, h('tr', null, h('th', null, 'Pilote'), h('th', null, 'Écurie actuelle'), h('th', null, 'Niveau'), h('th')),
          W.free.map(d => h('tr', { class: W.mate === d.id ? 'me' : '' }, h('td', null, flag(d.nat), d.name), h('td', { class: 'muted' }, d.team), h('td', null, d.rating ? Math.round(d.rating) : '—'),
            h('td', null, h('button', { class: 'btn sm' + (W.mate === d.id ? ' pri' : ''), onclick: () => { W.mate = d.id; draw(); } }, 'Recruter'))))));
    }
    if (W.step === 4) body.append(raceSettingsForm(W.st), h('h2', { class: 'mt2' }, 'Aides et dégâts de cette carrière'), h('div', { class: 'muted small mb' }, 'Gardés avec la carrière : tu peux avoir des dégâts différents d\'une carrière à l\'autre. Modifiables plus tard dans l\'onglet Réglages de la carrière.'), assistsPanel(W.st));
    body.append(h('div', { class: 'footer-actions' },
      (BACK = W.step > 0 ? () => { W.step--; draw(); } : null, W.step > 0 ? h('button', { class: 'btn ghost', onclick: () => { W.step--; draw(); } }, '◂ Étape précédente') : h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Menu')),
      W.step > 0 && W.step < 4 ? h('button', { class: 'btn pri', disabled: (W.step === 2 && !W.livery) || (W.step === 3 && !W.mate), onclick: () => { W.step++; draw(); } }, 'Suivant ▸') : null,
      W.step === 4 ? h('button', { class: 'btn pri big', onclick: () => safe(async () => {
        const s = await API.post('/new/myteam', { packId: W.pack.id, teamName: W.name, color: W.color, chassisCar: W.chassis, liverySkin: W.livery, teammate: W.mate, level: W.level, settings: W.st });
        await loadState(); go('#/partie/' + s.id);
      }) }, 'Fonder l\'écurie ▸') : null));
  }
  draw();
}

// ------------------------------------------------------------------ parties
async function renderSaves() {
  crumbs('Menu', 'Parties sauvegardées');
  await loadState();
  const TYPES = { quick: 'Course rapide', championship: 'Championnat', career: 'Carrière', myteam: 'Mon Écurie' };
  // courses rapides creees mais jamais courues (« manche 0/1 ») : on peut les ranger d'un coup
  const unused = STATE.saves.filter(s => s.type === 'quick' && /manche 0\//.test(s.summary || ''));
  view(h('div', { class: 'row' }, h('h1', { class: 'grow' }, 'Parties sauvegardées'),
    unused.length ? h('button', { class: 'btn', title: 'Les fichiers sont gardés avec l\'extension .supprime dans data\\saves (récupérables)', onclick: () => { if (confirm('Supprimer les ' + unused.length + ' courses rapides jamais courues ?')) safe(async () => { for (const s of unused) await API.post('/save/' + s.id + '/delete'); renderSaves(); }); } }, 'Ranger : ' + unused.length + ' course' + (unused.length > 1 ? 's' : '') + ' rapide' + (unused.length > 1 ? 's' : '') + ' jamais courue' + (unused.length > 1 ? 's' : '')) : null),
    STATE.saves.length ? h('div', { class: 'col mt' }, STATE.saves.map(s => h('div', { class: 'panel row', style: { cursor: 'pointer' }, onclick: () => go('#/partie/' + s.id) },
      h('span', { class: 'badge red' }, TYPES[s.type] || s.type), h('div', { class: 'grow' }, h('div', { class: 'h', style: { fontSize: '18px' } }, s.name), h('div', { class: 'muted small' }, s.summary)),
      h('span', { class: 'muted small' }, new Date(s.updated).toLocaleString('fr-FR')),
      h('button', { class: 'btn sm', onclick: (e) => { e.stopPropagation(); if (confirm('Supprimer « ' + s.name + ' » ?')) safe(async () => { await API.post('/save/' + s.id + '/delete'); renderSaves(); }); } }, 'Supprimer')))) :
      h('div', { class: 'empty mt' }, 'Aucune partie pour l\'instant.'));
}

// ------------------------------------------------------------------ hub d'une partie
let HUB_TAB = 'next';
async function renderHub(id, tab) {
  if (tab) HUB_TAB = tab;
  const s = await API.get('/save/' + id);
  window.CUR = s;
  if (s.card && s.card.color) teamTheme(s.card.color);
  if (!POLL) FX.setScene(sceneForHub(s));
  const TYPES = { quick: 'Course rapide', championship: 'Championnat', career: 'Carrière', myteam: 'Mon Écurie' };
  crumbs('Menu', TYPES[s.type], s.name);
  const tabs = [['next', s.seasonOver ? 'Fin de saison' : 'Prochaine course'], ['cal', 'Calendrier'], ['drivers', 'Pilotes'], ['teams', 'Constructeurs'], ['grid', 'Grille & mercato']];
  if (s.myteam) tabs.splice(1, 0, ['team', 'Mon Écurie']);
  if (s.career) tabs.splice(1, 0, ['career', 'Carrière']);
  if (s.career && s.dev) tabs.splice(2, 0, ['garage', 'Garage'], ['dev', 'Développement']);
  if ((s.archives || []).length) tabs.push(['archives', 'Saisons passées']);
  tabs.push(['settings', 'Réglages']);
  if (s.type === 'quick') { tabs.length = 0; tabs.push(['next', s.seasonOver ? 'Résultats' : 'Course'], ['grid', 'Grille'], ['settings', 'Réglages']); }
  if (!tabs.find(t => t[0] === HUB_TAB)) HUB_TAB = 'next';
  const body = h('div');
  // bandeau de la partie : ton ecurie, ta voiture et tes chiffres, comme l'ecran de carriere d'un jeu
  const cd = s.card || {};
  const hst = (k, v) => h('div', null, h('b', null, v == null || v === '' ? '—' : v), h('small', null, k));
  view(h('div', { class: 'hhero', style: { '--tc': cd.color || 'var(--red)' } },
      cd.preview ? h('div', { class: 'hh-img', style: { backgroundImage: 'url("' + cd.preview + '")' } }) : null,
      h('div', { class: 'hh-l' }, h('h1', null, s.type === 'quick' ? s.season.label : (cd.team || s.season.label)), h('div', { class: 'sub' }, (s.type === 'quick' ? s.name : s.season.label + ' · ' + s.name))),
      h('div', { class: 'hh-stats' }, s.type === 'quick' ? null : hst('Classement', cd.pos ? 'P' + cd.pos : null), s.type === 'quick' ? null : hst('Points', cd.points), s.type === 'quick' ? null : hst('Manche', (s.seasonOver || !s.next ? s.standings.total : (s.next.round || s.next.roundIdx + 1)) + ' / ' + s.standings.total),
        cd.money != null ? hst('Budget', String(Math.round(cd.money * 10) / 10).replace('.', ',') + ' M€') : null, cd.rep != null ? hst('Réputation', cd.rep) : null),
      s.pending ? h('button', { class: 'btn pri', onclick: () => raceOverlay(s.id) }, 'Reprendre la course ▸') : null),
    h('div', { class: 'tabs' }, tabs.map(([k, l]) => h('div', { class: 'tab' + (HUB_TAB === k ? ' on' : ''), onclick: () => { HUB_TAB = k; renderHub(id); } }, l))), body);
  const T = { next: hubNext, cal: hubCalendar, drivers: hubDrivers, teams: hubTeams, grid: hubGrid, settings: hubSettings, team: hubMyTeam, career: hubCareer, dev: hubDev, garage: hubGarage, archives: hubArchives }[HUB_TAB];
  await T(s, body);
  if (s.career && HUB_TAB === 'next' && typeof careerStrip === 'function') body.prepend(careerStrip(s));
  if (s.pending && !POLL && !OV_DISMISSED[s.id]) raceOverlay(s.id);
}

function lastResults(s) {
  for (let i = s.season.calendar.length - 1; i >= 0; i--) {
    const r = s.season.calendar[i];
    const keys = Object.keys(r.results || {});
    if (keys.length) { const k = keys.includes('gp') ? 'gp' : keys[0]; return { round: r, res: r.results[k], step: k }; }
  }
  return null;
}

function resultTable(res, opts) {
  opts = opts || {};
  return h('table', { class: 'tb' }, h('tr', null, h('th', null, 'Pos'), h('th', null, 'Pilote'), h('th', null, 'Écurie'), h('th', null, 'Écart'), opts.grid ? h('th', null, 'Grille') : null),
    res.order.map((o, i) => {
      const d = res.drivers[o.id] || { name: o.id };
      const g = res.quali ? res.quali.indexOf(o.id) + 1 : null;
      return h('tr', { class: o.id === 'player' ? 'me' : '' }, h('td', { class: 'pos ' + (i < 3 ? 'p' + (i + 1) : '') }, o.dnf ? 'AB' : i + 1),
        h('td', null, flag(d.nat), d.name, res.fastest === o.id ? h('span', { class: 'badge', style: { marginLeft: '6px', background: '#5b21b6' } }, 'MT') : null),
        h('td', null, h('span', { class: 'tm' }, h('i', { style: { background: d.color } }), d.teamName)), h('td', { class: 'muted' }, o.dnf ? 'Abandon' : (o.gap || (i === 0 ? 'Vainqueur' : ''))),
        opts.grid ? h('td', { class: 'muted' }, g ? 'P' + g : '') : null);
    }));
}

function hubNext(s, body) {
  if (s.seasonOver) return hubSeasonEnd(s, body);
  const n = s.next;
  const r = s.season.calendar[n.roundIdx];
  const last = lastResults(s);
  const pl = s.season.cfg.player;
  const team = s.pack && s.pack.teams.find(t => t.id === pl.team);
  const myTeam = s.season.cfg.extraTeams && s.season.cfg.extraTeams.find(t => t.id === pl.team);
  const tname = team ? team.name : myTeam ? myTeam.name : pl.team;
  const mateId = (s.season.cfg.seats[pl.team] || [])[1 - pl.seat];
  let mate = null;
  if (mateId && s.pack) for (const t of s.pack.teams) for (const d of t.drivers.concat(t.reserves || [])) if (d.id === mateId) mate = d.name;
  if (mateId && !mate) { const x = (s.season.cfg.extraDrivers || []).find(d => d.id === mateId); mate = x ? x.name : mateId; }
  const wx = WEATHER.find(w => w[0] === (r.weather || s.settings.weather || 'auto'));
  const stepLabel = n.step === 'sprint' ? 'Sprint' : n.step === 'qualif' ? 'Essais + qualifications (grille pénalisée ensuite)' : n.steps.includes('sprint') ? 'Grand Prix (après le sprint)' : n.steps.includes('qualif') ? 'Course (grille avec pénalités)' : 'Week-end';
  const outline = r.track ? '/img/track/' + encodeURIComponent(r.track) + '/' + encodeURIComponent(r.layout || '-') + '/outline.png' : null;
  body.append(h('div', { class: 'next', 'data-fg-title': 'Course' },
    h('div', { class: 'gpcard' }, outline ? h('img', { class: 'outline', src: outline, onerror: 'this.remove()' }) : null,
      h('div', { class: 'rnd' }, (s.type === 'quick' ? '' : 'Manche ' + r.round + ' / ' + s.season.calendar.length + ' · ') + stepLabel),
      h('div', { class: 'gp' }, r.gp), h('div', { class: 'row muted' }, flag(r.flag), r.name, ' · ', fmtDate(r.date)),
      h('div', { class: 'kv mt' }, h('b', null, 'Circuit AC'), h('span', null, r.trackName || r.track, s.pending ? null : h('button', { class: 'btn sm', style: { marginLeft: '8px' }, onclick: () => safe(() => trackChoice(s, n.roundIdx)) }, 'Changer de tracé')),
        h('b', null, 'Écurie'), h('span', null, tname, mate ? ' (coéquipier : ' + mate + ')' : ''),
        h('b', null, 'Format'), h('span', null, (FORMATS.find(f => f[0] === s.settings.format) || FORMATS[0])[1] + ' · ' + s.settings.distancePct + ' % de distance'),
        h('b', null, 'Météo'), h('span', null, wx ? wx[1] : r.weather, n.rainRisk ? h('span', { class: 'muted' }, ' · météo changeante possible en course (' + n.rainRisk + ' %)') : null), h('b', null, 'Niveau IA'), h('span', null, diffLabel(s.settings.difficulty))),
      h('div', { class: 'row mt2' },
        h('button', { class: 'btn pri big', onclick: () => launch(s.id) }, 'Lancer ' + (r.resume && r.resume.step === n.step ? (r.resume.at === 'race' ? (n.step === 'sprint' ? 'le sprint (grille de tes qualifs)' : 'la course (grille de tes qualifs)') : 'les qualifications') : n.step === 'sprint' ? 'le sprint' : n.step === 'qualif' ? 'les essais et qualifications' : 'le Grand Prix') + ' ▸'),
        h('button', { class: 'btn', onclick: () => { if (confirm('Simuler cette séance sans la jouer ?')) safe(async () => { FX.playSting('time_skip'); await API.post('/save/' + s.id + '/simulate'); renderHub(s.id); }); } }, 'Simuler'),
        h('select', { onchange: e => safe(async () => { await API.post('/save/' + s.id + '/round/' + n.roundIdx, { weather: e.target.value === 'auto' ? 'reset' : e.target.value }); renderHub(s.id); }) },
          WEATHER.map(([v, l]) => h('option', { value: v, selected: (r.weather || 'auto') === v }, 'Météo : ' + l))))),
    h('div', { class: 'col' },
      s.briefing ? h('div', { class: 'panel brief' }, h('h3', null, 'Briefing'), h('div', { class: 'kv mt' }, s.briefing.items.map(it => [h('b', null, it.k), h('span', null, it.v)]))) : null,
      s.feed && s.feed.length ? h('div', { class: 'panel' }, h('h3', null, 'Dans le paddock'), h('div', { class: 'feed mt' }, s.feed.slice(0, 4).map(feedItem))) : null,
      s.type === 'quick' ? null : h('div', { class: 'panel', 'data-fg-title': 'Classement' }, h('h3', null, 'Classement pilotes'), s.standings.drivers.length ? h('table', { class: 'tb mt' }, s.standings.drivers.slice(0, 8).map((d, i) => h('tr', { class: d.id === 'player' ? 'me' : '' },
        h('td', { class: 'pos' }, i + 1), h('td', null, h('span', { class: 'tm' }, h('i', { style: { background: d.color } }), d.name)), h('td', { class: 'pts' }, d.points)))) : h('div', { class: 'muted small mt' }, 'Aucune manche courue pour l\'instant.')),
      last ? h('div', { class: 'panel', 'data-fg-title': 'Dernier résultat' }, h('h3', null, 'Dernier résultat — ' + last.round.gp + (last.step === 'sprint' ? ' (sprint)' : '')),
        h('div', { class: 'mt' }, resultTable(Object.assign({}, last.res, { order: last.res.order.slice(0, 10) }))),
        last.res.adaptive ? h('div', { class: 'small muted mt' }, adaptiveLabel(last.res.adaptive)) : null,
        last.res.report && last.res.report.me ? h('button', { class: 'btn sm mt', onclick: () => showReport(last.round.gp + (last.step === 'sprint' ? ' — sprint' : ''), last.res.report) }, 'Fiche de course ▸') : null) : null)));
  try { const cp = componentsPanel(s, r); if (cp) body.append(cp); } catch (e) { /* */ }
}

function feedItem(f) {
  return h('div', { class: 'fd ' + (f.kind || '') }, h('b', null, f.title), h('span', null, f.text), h('small', { class: 'muted' }, (f.after ? 'Après le ' : 'Avant le ') + (f.gp || '')));
}

// Debrief : l'ingenieur commente la course a partir de la fiche
function debrief(rep) {
  const me = rep.me, mate = rep.mate, out = [];
  if (!me) return out;
  const g = me.grid && me.finish ? me.grid - me.finish : 0;
  if (me.dnf) out.push('Abandon : on va analyser ce qui s\'est passé. Le plus important, c\'est de rebondir à la prochaine.');
  else if (me.finish === 1) out.push('Victoire ! ' + (g > 0 ? 'Parti P' + me.grid + ', remontée parfaite.' : 'Contrôle total depuis le départ.'));
  else if (g >= 3) out.push('Belle remontée : ' + g + ' places gagnées depuis la P' + me.grid + '.');
  else if (g <= -3) out.push('Course difficile : ' + (-g) + ' places perdues depuis la P' + me.grid + '. On doit comprendre où.');
  else out.push('P' + me.finish + ' à l\'arrivée, ' + (g > 0 ? '+' + g : g === 0 ? 'même place qu\'au départ' : g) + (g ? ' par rapport à la grille.' : '.'));
  if (me.pace && mate && mate.pace) {
    const d = (me.pace - mate.pace) / 1000;
    out.push(Math.abs(d) < 0.1 ? 'Même rythme que ' + mate.name + ' : rien à se reprocher dans le garage.' : d < 0 ? 'Tu as été ' + Math.abs(d).toFixed(2).replace('.', ',') + ' s au tour plus rapide que ' + mate.name + ' en rythme de course.' : mate.name + ' a été ' + d.toFixed(2).replace('.', ',') + ' s au tour plus rapide : on va comparer les télémétries.');
  }
  if (rep.fastest && me.best) {
    const d = (me.best - rep.fastest.time) / 1000;
    out.push(d <= 0 ? 'Meilleur tour de la course pour toi !' : 'Ton meilleur tour est à ' + d.toFixed(3).replace('.', ',') + ' s du meilleur tour (' + rep.fastest.name + ').');
  }
  if (me.laps && me.laps.length > 6) {
    const L = me.laps.slice(1).filter(t => t > 0), half = Math.floor(L.length / 2);
    const a = L.slice(0, half).sort((x, y) => x - y)[Math.floor(half / 2)], b = L.slice(half).sort((x, y) => x - y)[Math.floor((L.length - half) / 2)];
    if (a && b) { const dd = (b - a) / 1000; if (dd > 0.8) out.push('Tu as perdu ' + dd.toFixed(1).replace('.', ',') + ' s au tour en fin de course : les pneus étaient en fin de vie, il fallait peut-être s\'arrêter plus tôt.'); else if (dd < -0.3) out.push('Rythme en progression sur la fin : bonne gestion des pneus.'); }
  }
  if (rep.penalty && rep.penalty.infractions) out.push(rep.penalty.exitSeconds ? 'Les limites de piste nous ont coûté ' + rep.penalty.exitSeconds + ' s. À corriger.' : rep.penalty.infractions + ' avertissement(s) pour les limites de piste, attention.');
  if (rep.penalty && rep.penalty.contactSeconds) out.push('Contacts dont tu es responsable : +' + rep.penalty.contactSeconds + ' s.');
  if (rep.penalty && rep.penalty.tyreSeconds) out.push('Un seul type de pneus utilisé : +' + rep.penalty.tyreSeconds + ' s (il faut deux types différents).');
  else if (me.cuts > 2) out.push(me.cuts + ' tours invalidés pour les limites de piste.');
  if (me.pits === 0 && me.laps && me.laps.length > 20) out.push('Aucun arrêt sur une course longue : risqué, surveille l\'usure.');
  return out;
}

function adaptiveLabel(a) {
  const g = a.gapPct;
  const vs = a.source === 'qualifications' ? 'en qualif' : 'en rythme de course';
  const txt = g == null ? '' : (Math.abs(g) < 0.15 ? 'Tu étais au niveau de ' + (a.mate || 'ton coéquipier') + ' ' + vs : 'Tu étais ' + Math.abs(g).toFixed(2).replace('.', ',') + ' % ' + (g < 0 ? 'plus rapide' : 'plus lent') + ' que ' + (a.mate || 'ton coéquipier') + ' ' + vs);
  return 'Niveau IA adaptatif : ' + txt + (a.after !== a.before ? ' → niveau ' + a.before + ' → ' + a.after : ' → niveau inchangé (' + a.after + ')');
}
// Circuits de la saison suivante : a choisir si le format n'est pas 100 % (false = annule)
function f1PackLabel(p, y) { if (!p) return 'F1 ' + y; const n = packName(p); return n.includes(String(p.year)) ? 'F1 · ' + n : 'F1 ' + p.year + ' · ' + n; }
function seriesTitle(level) { return ((STATE.juniors || []).find(j => j.level === level) || {}).title || level; }
function stageLabel(st) {
  if (!st) return '';
  if (st.level === 'F1') { const p = STATE.packs.find(x => x.id === st.packId); return f1PackLabel(p, st.year); }
  const j = (STATE.juniors || []).find(x => x.level === st.level);
  const v = j && (j.variants || []).find(x => x.car === st.car);
  return seriesTitle(st.level) + ' ' + st.year + (v ? ' · ' + v.carName : '');
}



// ---- Moteur : pièces en cubes (onglet Moteur du carré Développement) ----
const SVG_ENGINE = '<svg viewBox="0 0 64 44" width="46" height="32" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M8 18h6l3-5h20l3 5h6v6h4v8h-4v4H14l-4-6H4V20h4z"/><path d="M22 13V8h10v5M18 24h22M18 30h22"/><circle cx="50" cy="28" r="3"/></svg>';
const SVG_WRENCH = '<svg viewBox="0 0 44 44" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M30 6a9 9 0 0 0-8 12L7 33a4 4 0 0 0 6 6l15-15a9 9 0 0 0 12-8l-6 5-5-5 5-6z"/></svg>';
let DEV_SUB = 'dev';
function wearColor(w) { const t = Math.max(0, Math.min(1, (w - 30) / 70)); return 'hsl(' + Math.round(120 * (1 - t)) + ', 80%, 46%)'; }
function engineBox(s) {
  const box = h('div', { class: 'mt' });
  const draw = v => {
    box.innerHTML = '';
    if (!v || !v.enabled) { box.append(h('div', { class: 'muted small' }, 'Pas de gestion de pièces pour cette saison (F1 uniquement).')); return; }
    const call = body => safe(async () => { draw(await API.post('/save/' + s.id + '/parts', body)); });
    box.append(h('div', { class: 'row' }, h('div', { class: 'grow muted small' }, v.round ? 'Montage pour le ' + v.round + (v.locked ? ' — ' + v.locked : ' : clique un exemplaire pour le monter, + pour en ajouter un.') : (v.locked || '')),
      h('label', { class: 'small', title: 'L\'écurie change toute seule une pièce usée à 80 % ou plus avant le week-end' }, h('input', { type: 'checkbox', checked: v.auto, onchange: e => call({ auto: e.target.checked }) }), ' Auto')));
    const cell = (css, kids, opts) => h('button', Object.assign({ class: 'pcell', style: css }, opts || {}), kids);
    for (const p of v.parts) {
      const cells = p.units.map(u => {
        const isCur = u.n === p.cur;
        const col = u.dead ? '#555' : wearColor(u.wear);
        return cell({ background: u.dead ? 'rgba(80,80,80,.35)' : col.replace('hsl(', 'hsla(').replace(')', ', .45)'), borderColor: isCur ? '#2cff7a' : 'rgba(255,255,255,.22)', boxShadow: isCur ? '0 0 0 3px #2cff7a, 0 0 12px #2cff7a88' : 'none' },
          [h('span', { class: 'pn' }, u.n), h('span', { class: 'pw' }, u.dead ? 'HS' : u.wear + '%')],
          { disabled: u.dead || !!v.locked || isCur, title: p.label + ' n°' + u.n + (u.dead ? ' : hors d\'usage' : ' : usure ' + u.wear + ' %' + (isCur ? ' (monté)' : ' : clic pour le monter')), onclick: () => call({ kind: p.kind, which: u.n }) });
      });
      const over = p.used + 1 > p.quota;
      cells.push(cell({ borderStyle: 'dashed', borderColor: over ? '#e10600' : 'rgba(255,255,255,.45)', background: 'transparent' },
        [h('span', { class: 'pn', style: { fontSize: '20px' } }, '+'), over ? h('span', { class: 'pw', style: { color: '#ff5a4d' } }, '+' + p.newPenalty + ' pl.') : h('span', { class: 'pw' }, 'gratuit')],
        { disabled: !!v.locked, title: 'Monter un exemplaire neuf (n°' + (p.used + 1) + ')' + (over ? ' : pénalité de ' + p.newPenalty + ' places sur la grille' : ' : dans le quota, sans pénalité'), onclick: () => call({ kind: p.kind, which: 'new' }) }));
      for (let k = p.used + 2; k <= p.quota; k++) cells.push(h('span', { class: 'pcell ghost', title: 'Exemplaire autorisé non utilisé' }));
      const cur = p.units.find(u => u.n === p.cur) || { wear: 0 };
      box.append(h('div', { class: 'prow' },
        h('div', { class: 'plabel' }, h('b', null, p.label), h('div', { class: 'muted small' }, p.used + ' / ' + p.quota + ' · ' + (p.loss > 0 ? '−' + String(p.loss).replace('.', ',') + ' % puissance' : 'perf. pleine') + ' · panne ' + p.risk + ' %')),
        h('div', { class: 'pcells' }, cells)));
    }
    box.append(h('div', { class: 'muted small mt' }, 'Contour vert = exemplaire monté. Couleur : vert (neuf) → jaune → rouge (usé). Plus c\'est usé, moins tu as de puissance et plus le risque de panne en course augmente. + au-delà du quota = pénalité de grille.'));
  };
  API.get('/save/' + s.id + '/parts').then(draw).catch(() => box.append(h('div', { class: 'muted small' }, 'Pièces indisponibles.')));
  return box;
}
// ligne d'alerte dans « Prochaine course » : pièces à surveiller + lien vers l'onglet Moteur
function partsSummary(s) {
  const box = h('div', { class: 'row mt' });
  API.get('/save/' + s.id + '/parts').then(v => {
    if (!v || !v.enabled) return;
    const warn = v.parts.filter(p => { const c = p.units.find(u => u.n === p.cur); return p.risk >= 10 || (c && c.wear >= 70); });
    box.append(h('div', { class: 'grow small ' + (warn.length ? 'red' : 'muted') }, warn.length ? '⚠ À surveiller : ' + warn.map(p => p.label + ' (' + (p.units.find(u => u.n === p.cur) || {}).wear + ' % usé, panne ' + p.risk + ' %)').join(' · ') : 'Pièces en bon état.'),
      h('button', { class: 'btn sm', onclick: () => { HUB_TAB = 'dev'; DEV_SUB = 'engine'; renderHub(s.id); } }, 'Gérer les pièces ▸'));
  }).catch(() => {});
  return box;
}

// Pieces du joueur : exemplaires de moteur / boite, usure, effets, choix du montage pour le prochain Grand Prix
function partsBox(s) {
  const box = h('div', { class: 'mt' });
  const draw = v => {
    box.innerHTML = '';
    if (!v || !v.enabled) { box.append(h('div', { class: 'muted small' }, 'Pas de gestion de pièces pour cette saison.')); return; }
    const call = body => safe(async () => { draw(await API.post('/save/' + s.id + '/parts', body)); });
    box.append(h('div', { class: 'row' }, h('div', { class: 'grow muted small' }, v.round ? 'Montage pour le ' + v.round + ' — ' + (v.locked ? v.locked : 'choisis tes pièces avant de lancer le week-end.') : (v.locked || '')),
      h('label', { class: 'small', title: 'L\'écurie change toute seule une pièce usée à 80 % ou plus avant le week-end' }, h('input', { type: 'checkbox', checked: v.auto, onchange: e => call({ auto: e.target.checked }) }), ' Automatique (l\'écurie décide)')));
    for (const p of v.parts) {
      const cur = p.units.find(u => u.n === p.cur) || { wear: 0 };
      const chips = p.units.map(u => {
        const isCur = u.n === p.cur;
        const col = u.dead ? 'var(--muted, #888)' : u.wear >= 85 ? '#e10600' : u.wear >= 60 ? '#e8a317' : '#2fb36d';
        return h('button', { class: 'btn sm' + (isCur ? ' pri' : ' ghost'), disabled: u.dead || !!v.locked || isCur, style: { marginRight: '6px', marginTop: '4px', borderColor: col },
          title: u.dead ? 'Hors d\'usage' : isCur ? 'Montée actuellement' : 'Remonter cet exemplaire', onclick: () => call({ kind: p.kind, which: u.n }) },
          'n°' + u.n + ' · ' + (u.dead ? 'HS' : u.wear + ' %') + (isCur ? ' ✔' : ''));
      });
      const over = p.used + 1 > p.quota;
      box.append(h('div', { class: 'panel mt', style: { padding: '10px' } },
        h('div', { class: 'row' }, h('b', { class: 'grow' }, p.label + ' — ' + p.used + ' / ' + p.quota + ' ' + p.plural + ' utilisé' + (p.used > 1 ? 's' : '')),
          h('span', { class: 'badge ' + (p.risk >= 25 ? 'red' : p.risk >= 10 ? 'warn' : 'ok') }, 'panne ' + p.risk + ' %'), h('span', { class: 'badge', style: { marginLeft: '6px' } }, p.loss > 0 ? '−' + String(p.loss).replace('.', ',') + ' % de puissance' : 'performance pleine')),
        h('div', { class: 'mt' }, chips),
        h('div', { class: 'row', style: { marginTop: '8px' } },
          h('button', { class: 'btn sm', disabled: !!v.locked, onclick: () => call({ kind: p.kind, which: 'new' }) }, 'Monter un exemplaire neuf (n°' + (p.used + 1) + ')'),
          h('span', { class: 'small ' + (over ? 'red' : 'muted'), style: { marginLeft: '8px' } }, over ? '+' + p.newPenalty + ' places de pénalité sur la grille (quota dépassé)' : 'dans le quota : aucune pénalité'),
          p.fitted && p.fitted.created ? h('span', { class: 'small okc', style: { marginLeft: '8px' } }, 'exemplaire neuf monté') : null)));
    }
    box.append(h('div', { class: 'muted small mt' }, 'Plus une pièce est usée, plus tu perds en puissance, et plus le risque de panne en course grimpe (la panne arrive en piste, c\'est un abandon). Un exemplaire déjà sorti peut être remonté plus tard. Dépasser le quota coûte des places sur la grille.'));
  };
  API.get('/save/' + s.id + '/parts').then(draw).catch(() => box.append(h('div', { class: 'muted small' }, 'Pièces indisponibles.')));
  return box;
}

// Moteurs et boites : tes pieces (usure) et les penalites de grille de la prochaine manche
function componentsPanel(s, r) {
  if (s.settings.components === false || (s.season.level && s.season.level !== 'F1') || s.type === 'quick') return null;
  const me = (s.season.components || {}).player;
  const pens = r.gridPens || {};
  const names = {};
  for (const rd of s.season.calendar) for (const k of Object.keys(rd.results || {})) for (const [id, d] of Object.entries(rd.results[k].drivers || {})) names[id] = d.name;
  const y = s.season.year;
  const rule = y <= 2008 ? { e: 'moteur pour 2 Grands Prix', g: y >= 2008 ? 'boîte pour 4 Grands Prix' : null } : y <= 2013 ? { e: '8 moteurs par saison', g: 'boîte pour ' + (y === 2009 ? 4 : 5) + ' Grands Prix' } :
    { e: ({ 2014: 5, 2015: 4, 2016: 5, 2017: 4, 2018: 3, 2019: 3, 2020: 3, 2021: 3, 2022: 3 }[y] || 4) + ' moteurs par saison', g: y >= 2022 ? '4 boîtes par saison' : 'boîte pour 6 Grands Prix' };
  const pct = v => Math.min(100, Math.round((v || 0) * 100)) + ' %';
  const list = Object.entries(pens).sort((a, b) => b[1] - a[1]);
  return h('div', { class: 'panel mt' }, h('div', { class: 'row' }, h('h3', { class: 'grow' }, 'Pièces : moteur, hybride et boîte'), h('span', { class: 'muted small' }, 'Règles ' + y + ' : ' + rule.e + (rule.g ? ' · ' + rule.g : '') + ' (ramené au nombre de courses de ta saison)')),
    s.dev ? partsSummary(s) : partsBox(s),
    list.length ? h('div', { class: 'mt' }, h('b', null, 'Pénalités de grille pour ' + r.gp + ' : '), list.map(([id, p]) => h('span', { class: 'badge ' + (id === 'player' ? 'red' : 'warn'), style: { marginRight: '6px' } }, (id === 'player' ? 'Toi' : names[id] || id) + ' ' + (p >= 99 ? 'fond de grille' : '+' + p + ' places'))),
      h('div', { class: 'muted small mt' }, (s.settings.format || 'full') === 'race' ? 'Appliquées à la grille de départ.' : 'Ce Grand Prix se joue en deux lancements : essais + qualifications, puis la course sur la grille pénalisée.')) : null);
}

// Fin de saison (carriere) : choix libre de la saison suivante, n'importe quelle annee de F1 ou un autre championnat
function nextSeasonChooser(s) {
  const c = s.career;
  const next = c.path[c.stageIdx + 1];
  const cy = s.season.year;
  const sel = !next ? null : next.level === 'F1' ? next.packId : 'series:' + next.level + ':' + (next.car || '');
  return h('div', { class: 'panel mt' }, h('div', { class: 'row' }, h('h3', { class: 'grow' }, 'Saison suivante'), next ? h('span', { class: 'badge ok' }, stageLabel(next)) : h('span', { class: 'badge warn' }, 'À choisir')),
    h('div', { class: 'muted small mb' }, 'N\'importe quelle année de F1 installée (tu peux sauter des saisons) ou un autre championnat. Les offres des écuries se mettent à jour.'),
    compactPicker(sel, (id, info) => {
      let b;
      if (info.level === 'F1') b = { level: 'F1', packId: id };
      else { const v = info.variant; let y = Math.max(v.year, cy + 1); if (v.until && y > v.until) y = v.until; b = { level: info.level, car: v.car, year: y }; }
      safe(async () => { await API.post('/save/' + s.id + '/next-target', b); toast('Saison suivante mise à jour', true); renderHub(s.id, 'next'); });
    }, { filter: p => p.complete || p.officialTeams >= 8 }));
}

async function nextStageRounds(s, next, teamName) {
  if (next.level !== 'F1') return null;
  const pk = await API.get('/pack/' + encodeURIComponent(next.packId));
  const cal = (pk.calendar || []).filter(r => r.status !== 'missing');
  if (!cal.length) return null;
  const r = await seasonSetupModal('Format et circuits pour ' + (pk.title || pk.label) + ' avec ' + teamName, cal, s.career.format || 100);
  return r === null ? false : r;
}

function hubSeasonEnd(s, body) {
  const hist = (s.history || [])[(s.history || []).length - 1] || {};
  if (s.type === 'quick') { // course unique : son resultat, pas un bilan de saison
    const last = lastResults(s);
    const i = last ? last.res.order.findIndex(o => o.id === 'player') : -1, me = i >= 0 ? last.res.order[i] : null, g = last && last.res.quali ? last.res.quali.indexOf('player') + 1 : 0;
    const win = last && last.res.order[0] ? (last.res.drivers[last.res.order[0].id] || {}).name : '';
    body.append(h('div', { class: 'tiles' },
      h('div', { class: 'tile' }, h('div', { class: 'k' }, 'Ton résultat'), h('div', { class: 'v' }, me ? (me.dnf ? 'Abandon' : 'P' + (i + 1)) : '—'), h('div', { class: 'sub2' }, g ? 'Parti P' + g : '')),
      h('div', { class: 'tile' }, h('div', { class: 'k' }, 'Vainqueur'), h('div', { class: 'v' }, win || '—'), h('div', { class: 'sub2' }, last ? last.round.gp : ''))),
    last ? h('div', { class: 'mt' }, resultTable(last.res, { grid: true })) : null,
    h('div', { class: 'footer-actions' }, h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Menu'), last && last.res.report && last.res.report.me ? h('button', { class: 'btn', onclick: () => showReport(last.round.gp, last.res.report) }, 'Fiche de course') : null,
      h('button', { class: 'btn pri', onclick: () => go('#/rapide') }, 'Nouvelle course ▸')));
    return;
  }
  // podium du championnat + bilan (ecran de fin de saison)
  if (s.standings && s.standings.drivers.length >= 3) {
    const D = s.standings.drivers, Tm = s.standings.teams;
    const step = (d, k) => h('div', { class: 'pod p' + k, style: { '--tc': d.color } }, h('div', { class: 'pn' }, k), h('b', null, d.name), h('small', null, d.teamName + ' · ' + d.points + ' pts'), d.id === 'player' ? h('span', { class: 'badge red' }, 'TOI') : null);
    const earned = (s.career && s.career.ledger || []).filter(l => l.season === s.season.year && l.amount > 0).reduce((a, l) => a + l.amount, 0);
    body.append(h('div', { class: 'season-end' },
      h('div', { class: 'se-title' }, s.season.level && s.season.level !== 'F1' ? (seriesTitle(s.season.level) + ' ' + s.season.year) : 'Championnat du monde ' + s.season.year),
      h('div', { class: 'podium' }, step(D[1], 2), step(D[0], 1), step(D[2], 3)),
      h('div', { class: 'tiles mt2' },
        h('div', { class: 'tile' }, h('div', { class: 'k' }, 'Ton classement'), h('div', { class: 'v' }, 'P' + (hist.pos || '?')), h('div', { class: 'sub2' }, (hist.points || 0) + ' points')),
        h('div', { class: 'tile' }, h('div', { class: 'k' }, 'Victoires · podiums'), h('div', { class: 'v' }, (hist.wins || 0) + ' · ' + (hist.podiums || 0)), h('div', { class: 'sub2' }, (hist.poles || 0) + ' pole(s)')),
        hist.prize ? h('div', { class: 'tile' }, h('div', { class: 'k' }, 'Primes de fin de saison'), h('div', { class: 'v okc' }, '+' + hist.prize.total + ' M€'), h('div', { class: 'sub2' }, 'Pilotes P' + hist.prize.pos + ' : ' + hist.prize.driver + ' M€' + (hist.prize.teamPos ? ' · Constructeurs P' + hist.prize.teamPos + ' : ' + hist.prize.team + ' M€' : ''))) : null,
        hist.objective ? h('div', { class: 'tile' }, h('div', { class: 'k' }, 'Objectif'), h('div', { class: 'v ' + (hist.objective.ok ? 'okc' : 'red') }, hist.objective.ok ? 'Atteint' : 'Manqué'), h('div', { class: 'sub2' }, hist.objective.label + (hist.objective.ok ? ' · +' + hist.objective.bonus + ' M€' : ''))) : null,
        s.career ? h('div', { class: 'tile' }, h('div', { class: 'k' }, 'Gains de la saison'), h('div', { class: 'v' }, Math.round(earned * 10) / 10 + ' M€'), h('div', { class: 'sub2' }, 'Total : ' + s.career.money + ' M€')) : null,
        s.career ? h('div', { class: 'tile' }, h('div', { class: 'k' }, 'Réputation'), h('div', { class: 'v' }, s.career.rep + '/100')) : null,
        Tm[0] ? h('div', { class: 'tile' }, h('div', { class: 'k' }, 'Constructeurs'), h('div', { class: 'v' }, Tm[0].name), h('div', { class: 'sub2' }, Tm.slice(1, 3).map((t, i) => (i + 2) + '. ' + t.name).join(' · '))) : null)));
  }
  body.append(h('div', { class: 'panel' }, h('h2', null, 'Saison terminée'),
    h('div', { class: 'gp h', style: { fontSize: '40px', fontStyle: 'italic', margin: '10px 0' } }, hist.champion ? '🏆 Champion du monde !' : 'P' + hist.pos + ' au championnat'),
    h('div', { class: 'kv' }, h('b', null, 'Champion'), h('span', null, hist.championName), h('b', null, 'Constructeurs'), h('span', null, hist.teamChampion),
      h('b', null, 'Tes points'), h('span', null, hist.points), h('b', null, 'Victoires / podiums / poles'), h('span', null, hist.wins + ' / ' + hist.podiums + ' / ' + hist.poles))));
  if (s.career) {
    const c = s.career;
    if (c.finished) body.append(h('div', { class: 'panel mt' }, h('h2', null, 'Fin de carrière'), h('div', { class: 'muted' }, c.titles + ' titre(s), ' + c.wins + ' victoire(s), ' + c.podiums + ' podium(s). Pour continuer, choisis une nouvelle saison ci-dessous.')), nextSeasonChooser(s));
    else {
      const next = c.path[c.stageIdx + 1];
      const lastH = (s.history || [])[(s.history || []).length - 1] || {};
      if (lastH.sacked) body.append(h('div', { class: 'panel mt' }, h('h3', { class: 'red' }, 'Contrat non renouvelé'), h('div', { class: 'muted mt' }, 'Objectif raté et confiance au plus bas (' + lastH.trust + '/100) : ton écurie ne te garde pas. Trouve un baquet ailleurs.')));
      body.append(nextSeasonChooser(s), h('h2', { class: 'mt2' }, 'Offres pour la saison suivante'), h('div', { class: 'muted mb' }, stageLabel(next) + ' · réputation ' + c.rep + '/100'),
        h('div', { class: 'cards' }, (c.offers || []).map(o => h('div', { class: 'card', style: { paddingLeft: '18px' } }, h('div', { class: 'stripe', style: { background: o.color } }),
          h('div', { class: 'row' }, h('div', { class: 'ti grow' }, o.name), o.stay ? h('span', { class: 'badge ok' }, 'Ton écurie') : null), h('div', { class: 'muted small' }, 'Pilotes : ' + o.drivers.join(', ')),
          o.salary != null ? h('div', { class: 'kv mt' }, h('b', null, 'Salaire'), h('span', null, o.salary + ' M€ / course'), h('b', null, 'Objectif'), h('span', null, o.objective), o.years ? h('b', null, 'Contrat') : null, o.years ? h('span', null, o.running ? 'en cours (' + o.years + ' saison' + (o.years > 1 ? 's' : '') + ' restante' + (o.years > 1 ? 's' : '') + ')' : o.years + ' saison' + (o.years > 1 ? 's' : '')) : null) : null,
          h('div', { class: 'row mt' }, o.drivers.map((dn, i) => h('button', { class: 'btn sm', onclick: () => safe(async () => { const sel = await nextStageRounds(s, next, o.name); if (sel === false) return; await API.post('/save/' + s.id + '/next-stage', { team: o.team, seat: i, rounds: sel ? sel.rounds : null, format: sel ? sel.format : null }); renderHub(s.id, 'next'); }) }, 'Signer (place de ' + dn.split(' ').pop() + ')')))))));
      // candidatures spontanees aupres des autres ecuries
      if (next.level === 'F1') {
        const box = h('div', { class: 'panel mt' }, h('h3', null, 'Postuler ailleurs'), h('div', { class: 'muted small' }, 'Tu peux tenter ta chance auprès d\'une autre écurie (une seule candidature par écurie). Elles regardent ta réputation, tes résultats et leurs places libres.'));
        body.append(box);
        API.get('/pack/' + encodeURIComponent(next.packId)).then(pk => {
          const apps = c.applications || {};
          const list = h('div', { class: 'cards mt' });
          for (const t of pk.teams.filter(x => x.official && !(c.offers || []).some(o => o.team === x.id))) {
            const a = apps[c.stageIdx + ':' + t.id];
            list.append(h('div', { class: 'card tight', style: { paddingLeft: '18px' } }, h('div', { class: 'stripe', style: { background: t.color } }),
              h('div', { class: 'ti' }, t.name), h('div', { class: 'muted small' }, 'Rang ' + (t.rank + 1)),
              a ? h('div', { class: 'small mt ' + (a.ok ? 'okc' : 'red') }, (a.ok ? 'Acceptée : ' : 'Refusée : ') + a.reason)
                : h('button', { class: 'btn sm mt', onclick: e => { e.stopPropagation(); safe(async () => { const r = await API.post('/save/' + s.id + '/apply', { team: t.id }); toast(r.application.ok ? t.name + ' accepte ta candidature !' : t.name + ' refuse : ' + r.application.reason, r.application.ok); renderHub(s.id, 'next'); }); } }, 'Postuler')));
          }
          box.append(list);
        }).catch(() => {});
      }
    }
  } else {
    body.append(h('div', { class: 'row mt' }, h('button', { class: 'btn pri', onclick: () => safe(async () => { await API.post('/save/' + s.id + '/next-season'); renderHub(s.id, 'next'); }) }, 'Saison suivante (même plateau) ▸')));
  }
}

function hubCalendar(s, body) {
  const cal = s.season.calendar;
  body.append(h('div', { class: 'cal' }, cal.map((r, i) => {
    const gp = r.results.gp;
    const win = gp && gp.order[0] ? (gp.drivers[gp.order[0].id] || {}).name : null;
    const me = gp ? gp.order.findIndex(o => o.id === 'player') : -1;
    const cur = s.next && s.next.roundIdx === i;
    return h('div', { class: 'rc' + (r.status === 'done' ? ' done' : '') + (cur ? ' cur' : '') + (r.status === 'skipped' ? ' skipped' : '') },
      h('div', { class: 'n' }, 'R' + r.round + ' · ' + fmtDate(r.date) + (r.sprint && s.settings.sprints !== false && s.season.year >= 2021 ? ' · SPRINT' : '')),
      h('div', { class: 'g' }, flag(r.flag), r.gp.replace('Grand Prix ', 'GP ')),
      h('div', { class: 'muted small' }, r.trackName),
      win ? h('div', { class: 'small mt' }, '🏁 ', win, me >= 0 ? h('span', { class: 'red' }, '  · toi P' + (me + 1) + (gp.simulated ? ' (simulé)' : '')) : null) : null,
      r.status !== 'done' ? h('div', { class: 'row', style: { marginTop: '6px' } }, h('button', { class: 'btn sm', onclick: () => safe(async () => { await API.post('/save/' + s.id + '/round/' + i, { skip: r.status !== 'skipped' }); renderHub(s.id); }) }, r.status === 'skipped' ? 'Réintégrer' : 'Retirer'),
        h('button', { class: 'btn sm', title: 'Choisir une autre version du circuit (année, ancien tracé) ou un autre circuit', onclick: () => safe(() => trackChoice(s, i)) }, 'Tracé…')) :
        h('button', { class: 'btn sm', style: { marginTop: '6px' }, onclick: () => showRound(s, i) }, 'Résultats'));
  })));
  const started = cal.some(r => r.status === 'done' || (r.results && (r.results.gp || r.results.sprint)));
  if (!started && (!s.season.level || s.season.level === 'F1')) body.append(h('div', { class: 'panel mt' }, h('div', { class: 'row' }, h('div', { class: 'grow' }, h('b', null, 'Saison pas encore commencée'), h('div', { class: 'muted small' }, 'Tu peux encore choisir le pourcentage de la saison et les circuits.')), h('button', { class: 'btn', style: { marginRight: '8px' }, onclick: () => safe(() => changeYear(s)) }, 'Année des voitures…'), h('button', { class: 'btn pri', onclick: () => safe(() => reconfigureSeason(s)) }, 'Format et circuits…'))));
  body.append(h('div', { class: 'footer-actions' }, h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Menu'),
    h('button', { class: 'btn', title: 'Efface tous les résultats : mêmes voitures, écurie, circuits et tracés choisis', onclick: () => { if (confirm('Recommencer cette saison de zéro ? Tous les résultats, pièces et développements de la saison seront effacés (voitures, écurie et circuits gardés).')) safe(async () => { await API.post('/save/' + s.id + '/restart'); toast('Saison remise à zéro', true); renderHub(s.id, 'cal'); }); } }, 'Recommencer la saison'),
    s.next ? h('button', { class: 'btn', onclick: () => { if (confirm('Simuler toutes les manches restantes ?')) safe(async () => { FX.playSting('time_skip'); await API.post('/save/' + s.id + '/simulate-all', {}); renderHub(s.id); }); } }, 'Simuler le reste de la saison') : null));
}

// ------------------------------------------------------------------ fiche de fin de course
function fmtT(ms) { if (ms == null || ms <= 0) return '—'; const m = Math.floor(ms / 60000), x = (ms % 60000) / 1000; return m + ':' + (x < 10 ? '0' : '') + x.toFixed(3); }
function showReport(title, rep) {
  const ov = h('div', { class: 'overlay', onclick: e => { if (e.target === ov) ov.remove(); } });
  const shut = () => { ov.remove(); sceneForRoute(); };
  ov.addEventListener('click', e => { if (e.target === ov) sceneForRoute(); });
  ov.append(h('div', { class: 'modal' }, h('div', { class: 'row' }, h('h2', { class: 'grow' }, 'Fiche de course — ' + title), h('button', { class: 'btn sm', onclick: shut }, 'Fermer')), reportView(rep)));
  document.body.append(ov);
  FX.setScene('photo_mode');
}
function reportView(rep, compact) {
  const me = rep.me, mate = rep.mate;
  const gained = me.grid && me.finish ? me.grid - me.finish : 0;
  const TY = { S: 'Tendres', M: 'Médiums', H: 'Durs', I: 'Inters', W: 'Pluie', ST: 'Tendres', MT: 'Médiums', HT: 'Durs' };
  const tile = (k, v, sub, cls) => h('div', { class: 'tile' }, h('div', { class: 'k' }, k), h('div', { class: 'v ' + (cls || '') }, v), sub ? h('div', { class: 'sub2' }, sub) : null);
  const paceGap = me.pace && mate && mate.pace ? (me.pace - mate.pace) / 1000 : null;
  const wrap = h('div', { class: 'report' });
  wrap.append(h('div', { class: 'tiles' },
    rep.challenge ? tile('Défi : ' + rep.challenge.label, rep.challenge.ok ? 'Réussi ✔' : 'Raté', rep.challenge.goal, rep.challenge.ok ? 'okc' : 'red') : null,
    tile('Départ → arrivée', 'P' + (me.grid || '?') + ' → ' + (me.dnf ? 'AB' : 'P' + me.finish), me.dnf ? 'Abandon' : gained > 0 ? '+' + gained + ' place' + (gained > 1 ? 's' : '') : gained < 0 ? gained + ' place' + (gained < -1 ? 's' : '') : 'Position tenue', gained > 0 ? 'okc' : gained < 0 ? 'red' : ''),
    tile('Meilleur tour', fmtT(me.best), rep.fastest ? (rep.fastest.name === me.name ? 'Meilleur tour de la course !' : 'MT : ' + rep.fastest.name + ' ' + fmtT(rep.fastest.time)) : '', rep.fastest && rep.fastest.name === me.name ? 'purple' : ''),
    tile('Rythme (médiane)', fmtT(me.pace), mate && mate.pace ? mate.name.split(' ').pop() + ' : ' + fmtT(mate.pace) : ''),
    mate ? tile('Vs coéquipier (rythme)', paceGap == null ? '—' : (paceGap <= 0 ? '−' : '+') + Math.abs(paceGap).toFixed(3).replace('.', ',') + ' s', mate.name + (mate.dnf ? ' (abandon)' : ' · P' + mate.finish), paceGap == null ? '' : paceGap <= 0 ? 'okc' : 'red') : null,
    tile('Stratégie', me.pits + ' arrêt' + (me.pits > 1 ? 's' : ''), me.stints.map(x => ((TY[x.tyre] || x.tyre) ? (TY[x.tyre] || x.tyre) + ' ' : '') + x.laps + ' tours').join(' → ')),
    rep.penalty ? tile('Sorties (' + rep.penalty.tolerance + ' tolérées)', rep.penalty.infractions + ' / ' + rep.penalty.tolerance, rep.penalty.seconds ? 'Pénalité : +' + rep.penalty.seconds + ' s au temps final' + [rep.penalty.exitSeconds ? ' (limites de piste ' + rep.penalty.exitSeconds + ' s' : '', rep.penalty.contactSeconds ? (rep.penalty.exitSeconds ? ', ' : ' (') + 'contacts ' + rep.penalty.contactSeconds + ' s' : '', rep.penalty.tyreSeconds ? ((rep.penalty.exitSeconds || rep.penalty.contactSeconds) ? ', ' : ' (') + 'pneus ' + rep.penalty.tyreSeconds + ' s' : ''].join('') + ')' : 'Aucune pénalité', rep.penalty.seconds ? 'red' : 'okc')
      : me.cuts ? tile('Limites de piste', me.cuts + ' tour' + (me.cuts > 1 ? 's' : ''), 'non valide' + (me.cuts > 1 ? 's' : '') + ' (piste coupée)', 'red') : null));
  const db = debrief(rep);

  // courbe des positions
  const L = Math.max(me.positions.length, mate ? mate.positions.length : 0);
  if (L >= 2) {
    const nCars = Math.max(...me.positions, ...(mate ? mate.positions : [1]), me.grid || 1, (mate && mate.grid) || 1, 5);
    const W = 900, H = 200, px = i => 30 + i * (W - 50) / L, py = p => 14 + (p - 1) * (H - 30) / Math.max(1, nCars - 1);
    const line = (d, col, dash) => { const pts = [d.grid].concat(d.positions).map((p, i) => px(i) + ',' + py(p)).join(' '); return '<polyline points="' + pts + '" fill="none" stroke="' + col + '" stroke-width="3" ' + (dash ? 'stroke-dasharray="6 5"' : '') + ' stroke-linejoin="round"/>'; };
    let svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" class="chart">';
    for (let p = 1; p <= nCars; p += Math.max(1, Math.round(nCars / 6))) svg += '<line x1="30" x2="' + (W - 20) + '" y1="' + py(p) + '" y2="' + py(p) + '" class="gl"/><text x="4" y="' + (py(p) + 4) + '" class="tx">P' + p + '</text>';
    if (mate && mate.positions.length) svg += line(mate, 'rgba(255,255,255,.45)', true);
    svg += line(me, '#ff2a1f', false);
    svg += '<text x="30" y="' + (H - 2) + '" class="tx">Départ</text><text x="' + (W - 60) + '" y="' + (H - 2) + '" class="tx">Tour ' + L + '</text></svg>';
    wrap.append(h('h3', { class: 'mt' }, 'Positions tour par tour ', h('span', { class: 'muted small' }, '— toi en rouge' + (mate ? ', ' + mate.name + ' en pointillés' : ''))), h('div', { html: svg }));
  }
  // temps au tour
  if (!compact || me.laps.length) {
    const laps = me.laps.slice(1), ml = mate ? mate.laps.slice(1) : [];
    const all = laps.concat(ml).filter(Boolean).sort((a, b) => a - b);
    if (all.length >= 3) {
      const lo = all[0], hi = Math.min(all[all.length - 1], all[Math.floor(all.length * 0.5)] * 1.05);
      const W = 900, H = 170, n = Math.max(laps.length, ml.length);
      const px = i => 60 + i * (W - 80) / Math.max(1, n - 1), py = t => H - 20 - (Math.min(t, hi) - lo) / Math.max(1, hi - lo) * (H - 34);
      const pl = (arr, col, dash) => '<polyline points="' + arr.map((t, i) => px(i) + ',' + py(t)).join(' ') + '" fill="none" stroke="' + col + '" stroke-width="2.5" ' + (dash ? 'stroke-dasharray="6 5"' : '') + '/>' + arr.map((t, i) => t > hi ? '<circle cx="' + px(i) + '" cy="' + py(t) + '" r="4" fill="' + col + '"><title>Tour ' + (i + 2) + ' : ' + fmtT(t) + ' (stand / SC)</title></circle>' : '').join('');
      let svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" class="chart"><line x1="60" x2="' + (W - 20) + '" y1="' + py(lo) + '" y2="' + py(lo) + '" class="gl"/><line x1="60" x2="' + (W - 20) + '" y1="' + py(hi) + '" y2="' + py(hi) + '" class="gl"/><text x="2" y="' + (py(lo) + 4) + '" class="tx">' + fmtT(lo) + '</text><text x="2" y="' + (py(hi) + 4) + '" class="tx">' + fmtT(hi) + '</text>';
      if (ml.length) svg += pl(ml, 'rgba(255,255,255,.45)', true);
      svg += pl(laps, '#ff2a1f') + '<text x="60" y="' + (H - 2) + '" class="tx">Tour 2</text><text x="' + (W - 70) + '" y="' + (H - 2) + '" class="tx">Tour ' + (n + 1) + '</text></svg>';
      wrap.append(h('h3', { class: 'mt' }, 'Temps au tour ', h('span', { class: 'muted small' }, '— en bas = rapide ; les points en haut = arrêt au stand ou voiture de sécurité')), h('div', { html: svg }));
    }
  }
  return wrap;
}

function showRound(s, i) {
  const r = s.season.calendar[i];
  const ov = h('div', { class: 'overlay', onclick: e => { if (e.target === ov) ov.remove(); } });
  const m = h('div', { class: 'modal' }, h('div', { class: 'row' }, h('h2', { class: 'grow' }, r.gp), h('button', { class: 'btn sm', onclick: () => ov.remove() }, 'Fermer')));
  for (const k of ['sprint', 'gp']) if (r.results[k]) m.append(h('h3', { class: 'mt' }, k === 'sprint' ? 'Sprint' : 'Grand Prix', r.results[k].simulated ? ' (simulé)' : ''),
    r.results[k].report && r.results[k].report.me ? reportView(r.results[k].report) : null, h('div', { class: 'mt' }, resultTable(r.results[k], { grid: true })));
  ov.append(m); document.body.append(ov);
}

function hubDrivers(s, body) {
  const cal = s.season.calendar;
  body.append(h('div', { style: { overflowX: 'auto' } }, h('table', { class: 'tb' },
    h('tr', null, h('th', null, 'Pos'), h('th', null, 'Pilote'), h('th', null, 'Écurie'), cal.map(r => h('th', { title: r.gp }, flag(r.flag))), h('th', null, 'V'), h('th', { class: 'pts' }, 'Pts')),
    s.standings.drivers.map((d, i) => h('tr', { class: (d.id === 'player' ? 'me ' : '') + 'clk', title: 'Voir la fiche du pilote', onclick: () => driverCard(s, d, i + 1) }, h('td', { class: 'pos ' + (i < 3 ? 'p' + (i + 1) : '') }, i + 1),
      h('td', null, flag(d.nat), d.name), h('td', null, h('span', { class: 'tm' }, h('i', { style: { background: d.color } }), d.teamName)),
      cal.map((r, k) => h('td', { class: 'small ' + (d.results[k] === 1 ? 'p1' : d.results[k] === 2 ? 'p2' : d.results[k] === 3 ? 'p3' : 'muted') }, d.results[k] || '')),
      h('td', null, d.wins || ''), h('td', { class: 'pts' }, d.points))))));
}

// Saisons passees : classements et resultats de chaque manche, gardes a la fin de chaque saison
let ARCH_SEL = null;
async function hubArchives(s, body) {
  const hist = s.history || [];
  if (!s.career) body.append(statsPanel(s));
  const list = (s.archives || []).slice().reverse();
  if (ARCH_SEL == null || !list.includes(ARCH_SEL)) ARCH_SEL = list[0];
  const box = h('div', { class: 'mt' });
  body.append(h('div', { class: 'row' }, list.map(i => {
    const x = hist[i] || {};
    return h('button', { class: 'btn' + (i === ARCH_SEL ? ' pri' : ''), onclick: () => { ARCH_SEL = i; renderHub(s.id, 'archives'); } }, x.label || ('Saison ' + (i + 1)));
  })), box);
  if (ARCH_SEL == null) return;
  const a = await API.get('/save/' + s.id + '/archive/' + ARCH_SEL);
  const sm = a.summary || {};
  const cal = a.calendar || [];
  const done = cal.filter(r => r.status === 'done').length;
  const D = (a.standings && a.standings.drivers) || [], Tm = (a.standings && a.standings.teams) || [];
  const myTeam = a.player && a.player.team;
  let sub = 'drivers';
  const inner = h('div', { class: 'mt' });
  const draw = () => {
    inner.innerHTML = '';
    if (sub === 'drivers') inner.append(h('div', { style: { overflowX: 'auto' } }, h('table', { class: 'tb' },
      h('tr', null, h('th', null, 'Pos'), h('th', null, 'Pilote'), h('th', null, 'Écurie'), cal.map(r => h('th', { title: r.gp }, flag(r.flag))), h('th', null, 'V'), h('th', { class: 'pts' }, 'Pts')),
      D.map((d, i) => h('tr', { class: d.id === 'player' ? 'me' : '' }, h('td', { class: 'pos ' + (i < 3 ? 'p' + (i + 1) : '') }, i + 1),
        h('td', null, flag(d.nat), d.name), h('td', null, h('span', { class: 'tm' }, h('i', { style: { background: d.color } }), d.teamName)),
        cal.map((r, k) => h('td', { class: 'small ' + (d.results[k] === 1 ? 'p1' : d.results[k] === 2 ? 'p2' : d.results[k] === 3 ? 'p3' : 'muted') }, d.results[k] || '')),
        h('td', null, d.wins || ''), h('td', { class: 'pts' }, d.points))))));
    else if (sub === 'teams') inner.append(h('table', { class: 'tb' }, h('tr', null, h('th', null, 'Pos'), h('th', null, 'Écurie'), h('th', null, 'Victoires'), h('th', { class: 'pts' }, 'Points')),
      Tm.map((t, i) => h('tr', { class: t.id === myTeam ? 'me' : '' }, h('td', { class: 'pos ' + (i < 3 ? 'p' + (i + 1) : '') }, i + 1),
        h('td', null, h('span', { class: 'tm' }, h('i', { style: { background: t.color } }), t.name)), h('td', null, t.wins || ''), h('td', { class: 'pts' }, t.points)))));
    else inner.append(h('div', { class: 'cal' }, cal.map((r, i) => {
      const gp = r.results && r.results.gp;
      const win = gp && gp.order[0] ? (gp.drivers[gp.order[0].id] || {}).name : null;
      const me = gp ? gp.order.findIndex(o => o.id === 'player') : -1;
      return h('div', { class: 'rc' + (r.status === 'done' ? ' done' : '') + (r.status === 'skipped' ? ' skipped' : '') },
        h('div', { class: 'n' }, 'R' + r.round + ' · ' + fmtDate(r.date)), h('div', { class: 'g' }, flag(r.flag), r.gp.replace('Grand Prix ', 'GP ')),
        h('div', { class: 'muted small' }, r.trackName),
        win ? h('div', { class: 'small mt' }, '🏁 ', win, me >= 0 ? h('span', { class: 'red' }, '  · toi P' + (me + 1) + (gp.simulated ? ' (simulé)' : '')) : null) : h('div', { class: 'small muted mt' }, r.status === 'skipped' ? 'Retirée' : 'Non archivée'),
        r.results && Object.keys(r.results).length ? h('button', { class: 'btn sm', style: { marginTop: '6px' }, onclick: () => showRound({ season: { calendar: cal } }, i) }, 'Résultats') : null);
    })));
  };
  const subs = [['drivers', 'Pilotes'], ['teams', 'Constructeurs'], ['rounds', 'Manches']];
  const subBar = h('div', { class: 'tabs' }, subs.map(([k, l]) => h('div', { class: 'tab' + (sub === k ? ' on' : ''), onclick: e => { sub = k; subBar.querySelectorAll('.tab').forEach(t => t.classList.remove('on')); e.currentTarget.classList.add('on'); draw(); } }, l)));
  // resume de la saison sur une ligne (les grandes tuiles laissaient la place a un seul pilote par page)
  const it = (k, v, sub2) => h('div', { class: 'arc-i' }, h('small', null, k), h('b', null, v), sub2 ? h('span', { class: 'muted' }, sub2) : null);
  box.append(h('div', { class: 'arcsum' },
    it('Ton classement', sm.pos ? 'P' + sm.pos : '—', (sm.points || 0) + ' pts' + (sm.team ? ' · ' + sm.team : '')),
    it('V · podiums · poles', (sm.wins || 0) + ' · ' + (sm.podiums || 0) + ' · ' + (sm.poles || 0)),
    it('Champion', sm.championName || '—', sm.teamChampion ? 'Constructeurs : ' + sm.teamChampion : ''),
    it('Manches', done + ' / ' + cal.length)),
    a.partial ? h('div', { class: 'panel mt small' }, '⚠ ' + a.partial) : null,
    subBar, inner);
  draw();
}

function hubTeams(s, body) {
  body.append(h('table', { class: 'tb' }, h('tr', null, h('th', null, 'Pos'), h('th', null, 'Écurie'), h('th', null, 'Victoires'), h('th', { class: 'pts' }, 'Points')),
    s.standings.teams.map((t, i) => h('tr', { class: t.id === s.season.cfg.player.team ? 'me' : '' }, h('td', { class: 'pos ' + (i < 3 ? 'p' + (i + 1) : '') }, i + 1),
      h('td', null, h('span', { class: 'tm' }, h('i', { style: { background: t.color } }), t.name)), h('td', null, t.wins || ''), h('td', { class: 'pts' }, t.points)))));
}

async function hubGrid(s, body) {
  const pack = s.pack;
  const cfg = s.season.cfg;
  const free = await API.get('/save/' + s.id + '/free-drivers');
  const pool = {};
  for (const t of pack.teams) for (const d of t.drivers.concat(t.reserves)) if (!pool[d.id]) pool[d.id] = Object.assign({ from: t.name }, d);
  for (const d of free) if (!pool[d.id]) pool[d.id] = Object.assign({ from: d.source }, d);
  for (const d of cfg.extraDrivers || []) if (!pool[d.id]) pool[d.id] = Object.assign({ from: 'espoir' }, d);
  const opts = Object.values(pool).sort((a, b) => (b.rating || 0) - (a.rating || 0));
  const others = s.type !== 'myteam' ? pack.teams.filter(t => !t.official) : [];
  const perf = !s.perf ? '' : s.perf.physical ? 'Toutes les écuries ont la même physique : le launcher ajoute du lest et une bride selon la hiérarchie réelle de ' + s.season.year + '. La note « Voiture » change ce handicap.'
    : s.perf.mode === 'off' ? 'Écarts physiques désactivés dans les réglages.' : 'Chaque voiture a sa propre physique : les écarts viennent du mod, sans lest ajouté.';
  body.append(h('div', { class: 'gridbar' }, h('div', null, h('h3', null, 'Mon baquet'), h('div', { class: 'row' },
      selectEl(pack.teams.filter(t => t.official).map(t => [t.id, t.name]).concat((cfg.extraTeams || []).map(t => [t.id, t.name])), cfg.player.team, v => safe(async () => { await API.post('/save/' + s.id + '/grid', { player: { team: v } }); renderHub(s.id); })),
      seg([[0, 'Baquet 1'], [1, 'Baquet 2']], cfg.player.seat, v => safe(async () => { await API.post('/save/' + s.id + '/grid', { player: { seat: +v } }); renderHub(s.id); })))),
    h('div', { class: 'muted small' }, 'Choisis un pilote dans un baquet : s\'il roulait ailleurs, les deux pilotes sont échangés, et sa livrée est prête pour la course suivante. ' + perf),
    others.length ? h('div', null, h('h3', null, 'Écuries hors saison'), h('div', { class: 'row' }, others.map(t => h('label', { class: 'check' },
      h('input', { type: 'checkbox', checked: !!(cfg.teams[t.id] && cfg.teams[t.id].enabled), onchange: e => safe(async () => { await API.post('/save/' + s.id + '/grid', { teams: { [t.id]: { enabled: e.target.checked } } }); renderHub(s.id); }) }), t.name)))) : null));
  const teams = pack.teams.filter(t => t.official || (cfg.teams[t.id] && cfg.teams[t.id].enabled)).map(t => Object.assign({}, t)).concat((cfg.extraTeams || []).map(t => Object.assign({ drivers: [], carName: t.car }, t)));
  body.append(h('div', { class: 'teamgrid' }, teams.map(t => {
    const seats = cfg.seats[t.id] || [];
    const tr = cfg.teams[t.id] && cfg.teams[t.id].rating != null ? cfg.teams[t.id].rating : t.rating;
    return h('div', { class: 'tg' }, h('div', { class: 'stripe', style: { background: t.color } }),
      h('div', { class: 'row' }, h('b', { class: 'grow h', style: { fontSize: '17px' } }, t.name), h('span', { class: 'muted small' }, 'Voiture'),
        h('input', { type: 'number', min: 60, max: 100, step: 0.5, value: tr, style: { width: '82px', minWidth: 0 }, title: 'Performance de la voiture (100 = la meilleure)', onchange: e => safe(async () => { await API.post('/save/' + s.id + '/grid', { teams: { [t.id]: { rating: +e.target.value } } }); }) })),
      s.perf && s.perf.physical && s.perf.teams[t.id] ? h('div', { class: 'muted small' }, s.perf.teams[t.id].ballast || s.perf.teams[t.id].restrictor ? 'Handicap de l\'année : +' + s.perf.teams[t.id].ballast + ' kg · bride ' + s.perf.teams[t.id].restrictor + ' % (≈ ' + String(s.perf.teams[t.id].gap).replace('.', ',') + ' % au tour)' : 'Voiture de référence (aucun handicap)') : null,
      [0, 1].map(i => {
        const isMe = cfg.player.team === t.id && cfg.player.seat === i;
        if (isMe) return h('div', { class: 'seat' }, h('span', { class: 'badge red' }, 'TOI'), h('b', null, STATE.profile.name), h('span', { class: 'muted small' }, '#' + STATE.profile.number));
        const cur = seats[i];
        return h('div', { class: 'seat' }, h('select', { onchange: e => safe(async () => { const d = pool[e.target.value]; await API.post('/save/' + s.id + '/grid', { assign: { team: t.id, seat: i, driver: e.target.value || null, junior: d && d.junior } }); renderHub(s.id); }) },
          h('option', { value: '' }, '— vide —'), opts.map(d => h('option', { value: d.id, selected: d.id === cur }, d.name + ' (' + (d.rating ? Math.round(d.rating) : '?') + ') — ' + d.from))),
        cur ? h('input', { type: 'number', class: 'rate', min: 50, max: 100, step: 0.5, value: Math.round(((cfg.ratings[cur] != null ? cfg.ratings[cur] : (pool[cur] || {}).rating) || 78) * 10) / 10, title: 'Niveau du pilote', style: { width: '78px', minWidth: 0 },
          onchange: e => safe(async () => { await API.post('/save/' + s.id + '/grid', { ratings: { [cur]: +e.target.value } }); }) }) : null);
      }));
  })));
}

function hubSettings(s, body) {
  const st = Object.assign({}, s.settings);
  if (s.season && s.season.level === 'F1') {
    const same = STATE.packs.filter(p => p.year === s.season.year);
    if (same.length > 1) body.append(h('div', { class: 'panel mb' }, h('h3', null, 'Voitures de la saison'),
      h('div', { class: 'muted small mt' }, 'Change les voitures pour toute la grille (toi et les IA) à partir de la prochaine course. Les pilotes, les points et le calendrier sont conservés.'),
      h('div', { class: 'row mt' }, selectEl(same.map(p => [p.id, packName(p)]), s.season.packId, v => {
        if (v === s.season.packId) return;
        if (!confirm('Passer toute la grille sur « ' + packName(STATE.packs.find(p => p.id === v)) + ' » ?')) { renderHub(s.id); return; }
        safe(async () => { await API.post('/save/' + s.id + '/pack', { packId: v }); toast('Voitures changées pour toute la grille', true); renderHub(s.id); });
      }))));
  }
  if (s.career) {
    const fut = s.career.path.map((x, i) => ({ x, i })).filter(o => o.i > s.career.stageIdx && o.x.level === 'F1');
    if (fut.length) body.append(h('div', { class: 'panel mb' }, h('h3', null, 'Voitures des prochaines saisons de la carrière'),
      h('div', { class: 'col mt' }, fut.map(({ x, i }) => {
        const same = STATE.packs.filter(p => p.year === x.year);
        return h('div', { class: 'row' }, h('span', { class: 'badge' }, 'Saison ' + (i + 1) + ' · ' + x.year), selectEl(same.map(p => [p.id, packName(p)]), x.packId, v => safe(async () => { await API.post('/save/' + s.id + '/pack', { packId: v, stage: i }); toast('Saison ' + (i + 1) + ' mise à jour', true); })));
      }))));
  }
  body.append(raceSettingsForm(st), h('h2', { class: 'mt2' }, 'Aides et dégâts de cette partie'),
    h('div', { class: 'muted small mb' }, 'Propres à cette partie : ils remplacent les réglages généraux pour chaque course lancée ici (dégâts, usure, essence, ABS…).'),
    assistsPanel(st), h('div', { class: 'footer-actions' }, h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Menu'),
    h('button', { class: 'btn', onclick: () => { if (confirm('Supprimer cette partie ?')) safe(async () => { await API.post('/save/' + s.id + '/delete'); go('#/parties'); }); } }, 'Supprimer la partie'),
    h('button', { class: 'btn pri', onclick: () => safe(async () => { await API.post('/save/' + s.id + '/settings', st); toast('Réglages de la partie enregistrés', true); }) }, 'Enregistrer')));
}

function hubMyTeam(s, body) {
  const mt = s.myteam;
  const t = s.season.cfg.extraTeams.find(x => x.id === 'myteam') || {};
  body.append(h('div', { class: 'split' },
    h('div', { class: 'panel' }, h('h2', null, mt.name), h('div', { class: 'kv mt' },
      h('b', null, 'Budget'), h('span', { class: 'h', style: { fontSize: '22px' } }, mt.budget + ' M€'),
      h('b', null, 'Lest'), h('span', null, (t.handicap || {}).ballast + ' kg'), h('b', null, 'Bride moteur'), h('span', null, (t.handicap || {}).restrictor + ' %'),
      h('b', null, 'Fiabilité'), h('span', null, Math.round(((t.reliability || 1) - 1) * 100) + ' %')),
      h('div', { class: 'muted small mt' }, 'Ta voiture démarre avec du lest et une bride : chaque amélioration t\'en débarrasse. Les écuries rivales se développent aussi pendant la saison.')),
    h('div', { class: 'panel' }, h('h3', null, 'Recherche & développement'), h('div', { class: 'col mt' }, s.rd.map(r => h('div', { class: 'row' },
      h('div', { class: 'grow' }, h('b', null, r.label), h('div', { class: 'muted small' }, r.desc), h('div', { class: 'bar mt', style: { width: '220px' } }, h('i', { style: { width: (r.level / r.max * 100) + '%' } }))),
      h('span', { class: 'muted' }, r.level + '/' + r.max),
      h('button', { class: 'btn sm pri', disabled: r.level >= r.max || mt.budget < r.cost, onclick: () => safe(async () => { await API.post('/save/' + s.id + '/rd', { item: r.id }); toast(r.label + ' amélioré', true); renderHub(s.id); }) }, r.cost + ' M€')))))),
    mt.log && mt.log.length ? h('div', { class: 'panel mt' }, h('h3', null, 'Revenus'), ledgerList(mt.log.slice(-10).reverse().map(l => ({ amount: l.earned, label: 'R' + l.round + ' · ' + l.gp })))) : null);
}

// liste lisible des mouvements d'argent : montant colore a gauche, libelle a droite
function ledgerList(items) {
  return h('div', { class: 'ledger' }, items.map(l => { const v = Math.round((+l.amount || 0) * 100) / 100;
    return h('div', { class: 'lg-row' }, h('b', { class: v >= 0 ? 'up' : 'down' }, (v >= 0 ? '+' : '') + v.toFixed(2).replace(/\.?0+$/, '') + ' M€'), h('span', null, l.label || '')); }));
}
function hubDev(s, body) {
  const d = s.dev;
  const hc = d.handicap;
  body.append(h('div', { class: 'split' },
    h('div', { class: 'panel' }, h('h2', null, 'Finances'), h('div', { class: 'kv mt' },
      h('b', null, 'Argent'), h('span', { class: 'h', style: { fontSize: '24px' } }, d.money + ' M€'),
      h('b', null, 'Salaire'), h('span', null, d.salary + ' M€ par course'),
      d.objective ? h('b', null, 'Objectif') : null, d.objective ? h('span', null, d.objective.label + ' · prime ' + d.objective.bonus + ' M€') : null,
      h('b', null, 'Fin de saison'), h('span', null, 'Primes selon ton classement pilote et celui de ton écurie (jusqu\'à ~17 M€ en F1)')),
      h('div', { class: 'muted small mt' }, 'L\'argent est gardé d\'une saison à l\'autre. Tu gagnes ton salaire à chaque course, plus des primes selon ta position, et la prime d\'objectif en fin de saison.'),
      d.ledger.length ? h('div', { class: 'mt2' }, h('h3', null, 'Derniers mouvements'), ledgerList(d.ledger)) : null),
    h('div', { class: 'panel' }, h('div', { class: 'row' }, h('h3', { class: 'grow' }, DEV_SUB === 'engine' ? 'Moteur et pièces' : 'Développement de ta voiture'),
      h('div', { class: 'row', style: { gap: '6px' } },
        h('button', { class: 'btn sm iconbtn' + (DEV_SUB === 'dev' ? ' pri' : ''), title: 'Développement de la voiture', html: SVG_WRENCH, onclick: () => { DEV_SUB = 'dev'; renderHub(s.id); } }),
        h('button', { class: 'btn sm iconbtn' + (DEV_SUB === 'engine' ? ' pri' : ''), title: 'Moteur et pièces', html: SVG_ENGINE, onclick: () => { DEV_SUB = 'engine'; renderHub(s.id); } }))),
      DEV_SUB === 'engine' ? engineBox(s) : null,
      DEV_SUB === 'engine' ? null : h('div', null,
      h('div', { class: 'muted small' }, 'Lest restant : ' + hc.ballast + ' kg · bride : ' + hc.restrictor + ' %. Chaque amélioration en retire, dans le jeu, pour toi et ton coéquipier.'),
      d.buysPerRound ? h('div', { class: 'mt' }, h('span', { class: 'badge' + (d.buysLeft > 0 ? ' ok' : ' red') }, d.buysLeft > 0 ? 'Encore ' + d.buysLeft + ' amélioration' + (d.buysLeft > 1 ? 's' : '') + ' possible' + (d.buysLeft > 1 ? 's' : '') + ' avant la prochaine course' : 'L\'usine attend la prochaine course (' + d.buysPerRound + ' améliorations max entre deux courses)')) : null,
      h('div', { class: 'col mt' }, d.areas.map(a => h('div', { class: 'row' },
        h('div', { class: 'grow' }, h('b', null, a.label), h('div', { class: 'muted small' }, a.desc + ' · ' + a.effect + ' par niveau'),
          h('div', { class: 'bar mt', style: { width: '220px' } }, h('i', { style: { width: (a.level / a.max * 100) + '%' } }))),
        h('span', { class: 'muted' }, a.level + '/' + a.max),
        h('button', { class: 'btn sm pri', disabled: a.cost == null || d.money < a.cost || (d.buysPerRound && d.buysLeft <= 0), onclick: () => safe(async () => { await API.post('/save/' + s.id + '/dev', { area: a.id }); toast(a.label + ' amélioré', true); renderHub(s.id); }) }, a.cost == null ? 'Max' : a.cost + ' M€'))))))),
    h('div', { class: 'panel mt' }, h('h3', null, 'Course au développement'), h('div', { class: 'muted small' }, 'Toutes les écuries se développent pendant la saison ; celles qui sont derrière au championnat poussent un peu plus.'),
      devNews(s, d),
      h('table', { class: 'tb mt' }, d.teams.map(t => h('tr', { class: t.mine ? 'me' : '' },
        h('td', null, h('span', { class: 'tdot', style: { background: (((s.standings && s.standings.teams.find(x => x.id === t.id)) || {}).color) || '#888' } }), ((s.standings && s.standings.teams.find(x => x.id === t.id)) || {}).name || t.id),
        h('td', null, h('div', { class: 'bar', style: { width: '260px' } }, h('i', { style: { width: (t.levels / t.max * 100) + '%', background: (((s.standings && s.standings.teams.find(x => x.id === t.id)) || {}).color) || undefined } }))),
        h('td', { class: 'muted' }, t.handicap.ballast + ' kg · ' + t.handicap.restrictor + ' %'))))));
}

// Actus de developpement des ecuries rivales (coups d'eclat et pieces ratees)
function devNews(s, d) {
  const ev = (d.log || []).filter(l => l.who === 'ia' && l.kind);
  if (!ev.length) return null;
  const nm = id => (((s.standings && s.standings.teams.find(x => x.id === id)) || {}).name) || id;
  return h('div', { class: 'muted small mt' }, ev.slice(0, 4).map(l => h('div', null,
    (l.kind === 'bond' ? '📈 ' : '📉 ') + 'Manche ' + l.round + ' · ' + nm(l.team) + (l.kind === 'bond' ? ' sort une grosse évolution' : ' rate une évolution et recule') + ' (' + ((AREA_FR || {})[l.area] || l.area) + ')')));
}
const AREA_FR = { aero: 'aérodynamique', engine: 'moteur', chassis: 'châssis', suspension: 'suspension', reliability: 'allègement' };

// Records personnels : series, plus belle remontee, premieres fois
function recordsBlock(d) {
  const r = d.records;
  if (!r) return null;
  const tile = (k, v, sub) => h('div', { class: 'tile' }, h('div', { class: 'k' }, k), h('div', { class: 'v' }, String(v)), sub ? h('div', { class: 'sub2' }, sub) : null);
  const at = x => x ? (x.gp || '').replace('Grand Prix ', 'GP ') + ' · ' + x.season : 'pas encore';
  return h('div', null, h('h3', { class: 'mt2' }, 'Records personnels'),
    h('div', { class: 'tiles mt' },
      tile('Victoires d\'affilée', r.winRun), tile('Podiums d\'affilée', r.podRun), tile('Courses dans les points d\'affilée', r.ptsRun),
      tile('Plus belle remontée', r.comeback ? '+' + r.comeback.gain : '—', r.comeback ? 'P' + r.comeback.from + ' → P' + r.comeback.to + ' · ' + at(r.comeback) : null),
      tile('Première victoire', r.firstWin ? '✓' : '—', at(r.firstWin)), tile('Premier podium', r.firstPodium ? 'P' + r.firstPodium.pos : '—', at(r.firstPodium)),
      tile('Première pole', r.firstPole ? '✓' : '—', at(r.firstPole))));
}
// Statistiques de toute la carriere (saisons archivees + saison en cours)
function statsPanel(s) {
  const box = h('div', { class: 'panel mt' }, h('h3', null, 'Statistiques de carrière'), h('div', { class: 'muted small mt' }, 'Chargement…'));
  API.get('/save/' + s.id + '/stats').then(d => {
    const t = d.totals;
    const pct = (a, b) => b ? Math.round(a * 100 / b) + ' %' : '—';
    box.innerHTML = '';
    const tile = (k, v, sub) => h('div', { class: 'tile' }, h('div', { class: 'k' }, k), h('div', { class: 'v' }, String(v)), sub ? h('div', { class: 'sub2' }, sub) : null);
    box.append(h('h3', null, 'Statistiques de carrière'),
      h('div', { class: 'tiles mt' }, tile('Grands Prix', t.starts), tile('Victoires', t.wins, pct(t.wins, t.starts)), tile('Podiums', t.podiums, pct(t.podiums, t.starts)), tile('Poles', t.poles, t.frontRows + ' en 1re ligne'),
        tile('Meilleurs tours', t.fastest), tile('Points', t.points), tile('Abandons', t.dnf, pct(t.dnf, t.starts)), tile('Vs coéquipiers', t.beatMate + ' / ' + t.mateDuels, pct(t.beatMate, t.mateDuels)),
        tile('Meilleur résultat', t.best ? 'P' + t.best : '—'), tile('Victoires en sprint', t.sprintWins)),
      recordsBlock(d),
      d.seasons.length ? h('h3', { class: 'mt2' }, 'Saison par saison') : null,
      d.seasons.length ? h('table', { class: 'tb mt' }, h('tr', null, h('th', null, 'Saison'), h('th', null, 'Écurie'), h('th', null, 'Classement'), h('th', null, 'Points'), h('th', null, 'GP'), h('th', null, 'Victoires'), h('th', null, 'Podiums'), h('th', null, 'Poles'), h('th', null, 'MT'), h('th', null, 'Abandons')),
        d.seasons.map(x => h('tr', null, h('td', null, x.label, x.current ? h('small', { class: 'muted' }, ' (en cours)') : null), h('td', null, x.team || '—'), h('td', null, x.champ ? (x.champ === 1 && !x.current ? '🏆 ' : '') + 'P' + x.champ : '—'), h('td', null, x.points != null ? x.points : '—'), h('td', null, x.starts), h('td', null, x.wins), h('td', null, x.podiums), h('td', null, x.poles), h('td', null, x.fastest), h('td', null, x.dnf)))) : null,
      d.mates && d.mates.length ? h('h3', { class: 'mt2' }, 'Duels avec tes coéquipiers') : null,
      d.mates && d.mates.length ? h('table', { class: 'tb mt' }, h('tr', null, h('th', null, 'Coéquipier'), h('th', null, 'Écurie'), h('th', null, 'Toi'), h('th', null, 'Lui')),
        d.mates.map(m => h('tr', null, h('td', null, m.name), h('td', { class: 'muted' }, m.team), h('td', { style: { color: m.me > m.him ? 'var(--ok)' : '' } }, m.me), h('td', { style: { color: m.him > m.me ? 'var(--red)' : '' } }, m.him)))) : null,
      d.teams && d.teams.length > 1 ? h('h3', { class: 'mt2' }, 'Par écurie') : null,
      d.teams && d.teams.length > 1 ? h('table', { class: 'tb mt' }, h('tr', null, h('th', null, 'Écurie'), h('th', null, 'GP'), h('th', null, 'Victoires'), h('th', null, 'Podiums'), h('th', null, 'Points')),
        d.teams.map(t => h('tr', null, h('td', null, t.team), h('td', null, t.starts), h('td', null, t.wins), h('td', null, t.podiums), h('td', null, t.points)))) : null,
      d.circuits.length ? h('h3', { class: 'mt2' }, 'Par circuit') : null,
      d.circuits.length ? h('table', { class: 'tb mt' }, h('tr', null, h('th', null, 'Grand Prix'), h('th', null, 'Courses'), h('th', null, 'Victoires'), h('th', null, 'Meilleur résultat'), h('th', null, 'Meilleur tour en qualif')),
        d.circuits.map(c => h('tr', null, h('td', null, flag(c.flag), ' ', (c.gp || c.name || '').replace('Grand Prix ', 'GP ')), h('td', null, c.starts), h('td', null, c.wins), h('td', null, c.best ? 'P' + c.best : 'AB'), h('td', { class: 'muted' }, c.bestQ ? fmtT(c.bestQ) + ' (' + c.bestQYear + ')' : '—')))) : null);
  }).catch(() => { box.lastChild.textContent = 'Statistiques indisponibles.'; });
  return box;
}

// Contrat et confiance de l'ecurie
function contractPanel(s) {
  const c = s.career, k = c && c.contract;
  if (!k || !s.season || (s.season.level && s.season.level !== 'F1')) return null;
  const tr = s.season.trust != null ? s.season.trust : 60;
  const ob = s.season.objective;
  const col = tr >= 60 ? 'var(--ok, #2ecc71)' : tr >= 30 ? '#f5c400' : '#e10600';
  return h('div', { class: 'panel mt' }, h('h3', null, 'Contrat'),
    h('div', { class: 'kv mt' }, h('b', null, 'Écurie'), h('span', null, k.teamName || k.team),
      h('b', null, 'Durée'), h('span', null, k.years + ' saison' + (k.years > 1 ? 's' : '') + ' · ' + (k.left > 0 ? 'encore ' + k.left + ' après celle-ci' : 'se termine en fin de saison')),
      c.salary != null || (s.dev && s.dev.salary != null) ? h('b', null, 'Salaire') : null, c.salary != null || (s.dev && s.dev.salary != null) ? h('span', null, ((s.dev && s.dev.salary) || c.salary) + ' M€ par course') : null,
      ob ? h('b', null, 'Objectif') : null, ob ? h('span', null, ob.label + ' (prime ' + ob.bonus + ' M€)') : null,
      h('b', null, 'Confiance de l\'écurie'), h('span', null, h('div', { class: 'bar', style: { width: '200px', display: 'inline-block' } }, h('i', { style: { width: tr + '%', background: col } })), ' ', tr + ' / 100')),
    h('div', { class: 'muted small mt' }, tr < 30 ? 'Attention : si l\'objectif est raté avec une confiance aussi basse, ton contrat ne sera pas renouvelé.' : k.left > 0 ? 'Contrat en cours : ta place est garantie la saison prochaine si la confiance reste correcte.' : 'Fin de contrat cette saison : tes résultats décideront de la prolongation.'));
}

function hubCareer(s, body) {
  const c = s.career;
  // totaux de carriere = saisons terminees + saison en cours (le total n'est mis a jour qu'en fin de saison)
  const meNow = !s.seasonOver && s.standings && (s.standings.drivers || []).find(d => d.id === 'player');
  const cur = meNow || { wins: 0, podiums: 0, poles: 0 };
  const tot = k => (c[k] || 0) + (cur[k] || 0);
  const curTxt = k => cur[k] ? h('small', { class: 'muted' }, ' (dont ' + cur[k] + ' cette saison)') : null;
  body.append(h('div', { class: 'split' },
    h('div', { class: 'panel' }, h('h2', null, c.title), h('div', { class: 'kv mt' }, h('b', null, 'Saison'), h('span', null, (c.stageIdx + 1) + ' / ' + c.path.length),
      h('b', null, 'Réputation'), h('span', null, h('div', { class: 'bar', style: { width: '200px', display: 'inline-block' } }, h('i', { style: { width: c.rep + '%' } })), ' ', c.rep),
      h('b', null, 'Titres'), h('span', null, c.titles || 0), h('b', null, 'Victoires'), h('span', null, tot('wins'), curTxt('wins')), h('b', null, 'Podiums'), h('span', null, tot('podiums'), curTxt('podiums')), h('b', null, 'Poles'), h('span', null, tot('poles'), curTxt('poles'))),
      s.status ? h('div', { class: 'mt' }, h('h3', null, 'Statut dans l\'écurie'), h('div', { class: 'row mt' }, h('span', { class: 'badge ' + (s.status.level === 1 ? 'ok' : s.status.level === 2 ? 'red' : '') }, s.status.label), h('span', { class: 'muted small' }, 'Duels contre ton coéquipier : ' + s.status.duels.me + ' - ' + s.status.duels.mate)), h('div', { class: 'muted small mt' }, s.status.desc)) : null,
      s.feed && s.feed.length ? h('div', { class: 'mt' }, h('h3', null, 'Dans le paddock'), h('div', { class: 'feed mt' }, s.feed.map(feedItem))) : null,
      c.lastMoves && c.lastMoves.length ? h('div', { class: 'mt' }, h('h3', null, 'Mercato'), h('div', { class: 'small muted mt' }, c.lastMoves.map(m => m.retired ? m.driver + ' prend sa ' + m.to : m.driver + ' : ' + m.from + ' → ' + m.to + (m.rookie ? ' (débutant)' : '')).join(' · '))) : null),
    h('div', { class: 'panel' }, h('h3', null, 'Palmarès'), (s.history || []).length ? h('table', { class: 'tb mt' }, (s.history || []).map((x, i) => { const ar = (s.archives || []).includes(i); return h('tr', { class: ar ? 'clk' : '', title: ar ? 'Voir cette saison' : '', onclick: ar ? () => { ARCH_SEL = i; renderHub(s.id, 'archives'); } : null }, h('td', null, x.label, x.champion ? ' 🏆' : ''), h('td', null, x.team), h('td', { class: 'pos' }, 'P' + x.pos), h('td', { class: 'pts' }, x.points + ' pts'), h('td', null, ar ? h('span', { class: 'muted small' }, 'Voir ▸') : null)); })) : h('div', { class: 'muted mt' }, 'Première saison en cours.'))),
    contractPanel(s) || '',
    typeof careerProgrammes === 'function' ? careerProgrammes(s) : '',
    h('div', { class: 'panel mt' }, h('h3', null, 'Parcours'), h('div', { class: 'row mt' }, c.path.map((p, i) => h('span', { class: 'badge' + (i === c.stageIdx ? ' red' : i < c.stageIdx ? ' ok' : '') }, p.level === 'F1' ? 'F1 ' + p.year : p.level + ' ' + p.year)))),
    statsPanel(s));
}

// ------------------------------------------------------------------ lancement & suivi de course
// Volant pret ? Juste apres le demarrage du PC, le T300 passe d'abord par un mode de demarrage (« Thrustmaster FFB Wheel ») :
// si AC se lance a ce moment-la, pas de retour de force et la direction part a fond. On attend qu'il soit dans son vrai mode.
async function wheelGate() {
  let st;
  try { st = await API.post('/wheel', {}); } catch (e) { return true; }
  if (!st || st.ok || !st.checked) return true;
  return new Promise(resolve => {
    let done = false, t0 = Date.now();
    const finish = v => { if (done) return; done = true; ov.remove(); resolve(v); };
    const info = h('div', { class: 'muted mt' });
    const tip = h('div', { class: 'small muted mt' });
    const paint = () => {
      info.textContent = !st.connected
        ? 'Aucun volant ' + (st.expected.name || '') + ' détecté. Vérifie qu\'il est allumé et branché.'
        : 'Ton volant est encore dans son mode de démarrage' + (st.names && st.names.length ? ' (« ' + st.names.join(', ') + ' »)' : '') + ' au lieu de « ' + st.expected.name + ' ». Laisse-le finir sa calibration : la course partira toute seule dès qu\'il est prêt.';
      tip.textContent = Date.now() - t0 > 40000 ? 'Toujours pas prêt ? Éteins puis rallume la base du volant (ou débranche/rebranche son USB), sans lancer le jeu.' : '';
    };
    paint();
    const ov = h('div', { class: 'overlay' }, h('div', { class: 'modal' }, h('div', { class: 'lights on' }, h('i'), h('i'), h('i'), h('i'), h('i')),
      h('h2', null, 'Volant pas encore prêt…'), info, tip,
      h('div', { class: 'row mt2' }, h('button', { class: 'btn ghost', onclick: () => finish(false) }, 'Annuler'), h('button', { class: 'btn', onclick: () => finish(true) }, 'Lancer quand même'))));
    document.body.append(ov);
    const loop = async () => {
      while (!done) {
        await new Promise(r => setTimeout(r, 2000));
        if (done) return;
        try { st = await API.post('/wheel', {}); } catch (e) { continue; }
        if (st.ok) { toast('Volant prêt', true); return finish(true); }
        paint();
      }
    };
    loop();
  });
}

async function launch(id) {
  if (!(await wheelGate())) return;
  document.querySelectorAll('.overlay').forEach(o => o.remove());
  const wait = h('div', { class: 'overlay' }, h('div', { class: 'modal' }, h('div', { class: 'lights on' }, h('i'), h('i'), h('i'), h('i'), h('i')),
    h('h2', null, 'Préparation de la course…'), h('div', { class: 'muted mt' }, 'Livrées (ton numéro, ton casque, transferts), règles DRS / voiture de sécurité, réglages des IA. La première fois, repeindre un numéro peut prendre quelques secondes par voiture.')));
  document.body.append(wait);
  FX.play('launch'); FX.setScene('loading');
  try {
    await safe(async () => {
      const r = await API.post('/save/' + id + '/launch');
      wait.remove();
      if (r.event) raceOverlay(id);
    });
  } finally { wait.remove(); }
}
function rulesLabel(ru) {
  if (!ru) return '';
  return (ru.drsLap >= 999 ? 'Pas de DRS' : 'DRS dès le tour ' + ru.drsLap) + ' · Voiture de sécurité ' + (ru.sc ? (ru.scCar ? ru.scCar.split(' — ')[0] : 'oui') : 'non') + ' · VSC ' + (ru.vsc ? 'oui' : 'non');
}
function skinsLabel(made) {
  return made.map(m => (m.driver || m.skin) + (m.numbers ? ' (numéro repeint ×' + m.numbers + ')' : '')).join(' · ');
}

function perfLine(ev) {
  const w = ev.entries.filter(e => e.ballast || e.restrictor);
  if (!w.length) return '';
  const me = ev.entries.find(e => e.isPlayer);
  return w.length + ' voitures lestées/bridées selon la hiérarchie de l\'année' + (me && (me.ballast || me.restrictor) ? ' · ta voiture : +' + (me.ballast || 0) + ' kg, bride ' + (me.restrictor || 0) + ' %' : ' · ta voiture : aucune pénalité');
}
// fenetres de course fermees avec la croix : la course reste en attente, on la reprend depuis la partie
const OV_DISMISSED = {};
function overlayCloseBtn(onClose) {
  return h('button', { class: 'ov-x', title: 'Fermer — la course reste en attente, tu pourras la reprendre ou la lancer plus tard', onclick: onClose }, '✕');
}
function raceOverlay(id) {
  if (POLL) { clearInterval(POLL); POLL = null; }
  delete OV_DISMISSED[id];
  document.querySelectorAll('.overlay').forEach(o => o.remove());
  const ov = h('div', { class: 'overlay' });
  const m = h('div', { class: 'modal' });
  const wrap = h('div', { class: 'modal-wrap' }, overlayCloseBtn(() => { OV_DISMISSED[id] = true; close(); toast('Course gardée en attente : bouton « Reprendre la course » dans la partie', true); }), m);
  ov.append(wrap); document.body.append(ov);
  let lastStatus = null;
  async function tick() {
    let st;
    try { st = await API.get('/save/' + id + '/event'); } catch (e) { return; }
    if (st.status === 'none') { close(); return; }
    FX.setRace(st.status === 'running');
    if (st.status === 'waiting' || st.status === 'closed' || st.status === 'notStarted') FX.setScene('loading');
    if (st.status === 'finished' && lastStatus !== 'finished') {
      FX.play('result');
      const me = (st.preview || []).find(r => r.isPlayer);
      FX.setScene(me && !me.dnf && me.pos <= 3 ? 'podium_premium' : 'podium');
    }
    const seen = st.status + (st.note || ''); // le message « Steam démarre » change sans changer d'etat
    if (seen === lastStatus && st.status !== 'finished') return;
    lastStatus = seen;
    const ev = st.event;
    m.innerHTML = '';
    m.append(h('div', { class: 'row' }, h('div', { class: 'grow' }, h('div', { class: 'rnd red h' }, ev.title), h('h2', null, (ev.entries.find(e => e.isPlayer) || {}).teamName || '')),
      h('span', { class: 'muted small' }, ev.weatherLabel + ' · ' + ev.ambient + '°C air / ' + ev.road + '°C piste')));
    if (st.status === 'waiting' || st.status === 'running') {
      m.append(h('div', { class: 'lights ' + (st.status === 'running' ? 'go' : 'on') }, h('i'), h('i'), h('i'), h('i'), h('i')),
        h('h2', null, st.status === 'running' ? 'En piste !' : st.note || 'Content Manager prépare la course…'),
        h('div', { class: 'muted mt' }, st.status === 'running' ? 'Termine ta course dans Assetto Corsa. Les résultats arriveront ici automatiquement quand tu quitteras le jeu.' :
          'Si rien ne se passe, vérifie que Content Manager est ouvert (il reçoit la course via le lien acmanager://).'),
        h('div', { class: 'kv mt' }, h('b', null, 'Séances'), h('span', null, ev.sessions.map(x => x.type === 'P' ? 'Essais ' + x.minutes + ' min' : x.type === 'Q' ? (x.name === 'Sprint Qualifying' ? 'Qualif sprint ' : 'Qualifs ') + x.minutes + ' min' : (x.name === 'Sprint' ? 'Sprint ' : 'Course ') + x.laps + ' tours').join(' · ')),
          h('b', null, 'Plateau'), h('span', null, ev.entries.length + ' voitures' + (ev.startingPosition ? ' · tu pars P' + ev.startingPosition : '')),
          ev.skinsMade && ev.skinsMade.length ? h('b', null, 'Livrées générées') : null, ev.skinsMade && ev.skinsMade.length ? h('span', null, skinsLabel(ev.skinsMade)) : null,
          ev.rules ? h('b', null, 'Règles') : null, ev.rules ? h('span', null, rulesLabel(ev.rules)) : null,
          perfLine(ev) ? h('b', null, 'Écarts voitures') : null, perfLine(ev) ? h('span', null, perfLine(ev)) : null,
          ev.physics && !ev.physics.ok ? h('b', null, 'Arrêts des IA') : null, ev.physics && !ev.physics.ok ? h('span', { class: 'warnc' }, 'les apps ne peuvent pas piloter ce circuit (' + ev.physics.reason + ') : les IA ne s\'arrêteront pas') : null),
        h('div', { class: 'row mt2' },
          h('button', { class: 'btn', onclick: () => { if (confirm('Abandonner ce lancement ? (la manche reste à jouer)')) safe(async () => { await API.post('/save/' + id + '/event/cancel'); close(); }); } }, 'Annuler'),
          h('button', { class: 'btn', onclick: () => { if (confirm('Simuler cette séance au lieu de la jouer ?')) apply('simulate'); } }, 'Simuler à la place')));
    } else if (st.status === 'finished' && st.resume) {
      // week-end quitte avant la course : on reprend la ou tu t'es arrete
      if (st.qualiPreview) m.append(h('h3', { class: 'mt' }, 'Tes qualifications'), h('div', { class: 'small muted mt' }, st.qualiPreview.slice(0, 12).map(q => 'P' + q.pos + ' ' + q.name + ' ' + q.best).join(' · ')));
      m.append(h('h2', { class: 'mt' }, st.resume.at === 'race' ? 'Qualifications terminées' : 'Essais libres terminés'),
        h('div', { class: 'muted mt' }, st.resume.at === 'race' ? 'Tu as quitté avant la course. La grille de tes qualifications est gardée : le prochain lancement sera la course seule.' : 'Tu as quitté après les essais. Le prochain lancement commencera directement aux qualifications.'));
      const resume = at => safe(async () => { await API.post('/save/' + id + '/event/resume', { at }); close(); HUB_TAB = 'next'; await loadState(); go('#/partie/' + id); toast(at === 'race' ? 'Prochain lancement : la course' : 'Prochain lancement : les qualifications', true); });
      m.append(h('div', { class: 'row mt2 sticky-act' },
        h('button', { class: 'btn pri big', onclick: () => resume(st.resume.at) }, st.resume.at === 'race' ? 'Garder ma grille, la course plus tard ▸' : 'Garder, les qualifs plus tard ▸'),
        st.resume.at === 'race' ? h('button', { class: 'btn', onclick: () => resume('quali') }, 'Refaire les qualifications') : null,
        h('button', { class: 'btn', onclick: () => launch(id) }, 'Tout relancer'),
        h('button', { class: 'btn ghost', onclick: () => apply('simulate') }, 'Simuler le week-end')));
    } else if (st.status === 'finished') {
      if (st.qualiPreview) m.append(h('h3', { class: 'mt' }, 'Qualifications'), h('div', { class: 'qgrid mt' }, st.qualiPreview.slice(0, 10).map(q => h('div', { class: 'qcell' + (q.isPlayer ? ' me' : '') }, h('b', null, 'P' + q.pos), h('span', null, q.name), h('i', null, q.best || '—')))));
      if (st.report && st.report.me) m.append(reportView(st.report, true));
      m.append(h('h3', { class: 'mt' }, ev.step === 'qualif' ? 'Grille de départ de la course (pénalités moteur / boîte appliquées)' : st.completed ? 'Arrivée' : 'Course interrompue (' + (st.parsed.race ? st.parsed.race.leaderLaps + '/' + st.parsed.race.raceLaps + ' tours' : '') + ')'),
        h('table', { class: 'tb mt' }, h('tr', null, h('th', null, 'Pos'), h('th', null, 'Pilote'), h('th', null, 'Écurie'), h('th', null, ev.step === 'qualif' ? 'Qualif' : 'Tours'), h('th', null, ev.step === 'qualif' ? 'Pénalité' : 'Écart'), h('th', null, 'Meilleur tour')),
          (st.preview || []).map(r => h('tr', { class: r.isPlayer ? 'me' : '' }, h('td', { class: 'pos' }, r.dnf ? 'AB' : r.pos), h('td', null, r.name), h('td', null, h('span', { class: 'tm' }, h('i', { style: { background: r.color } }), r.team)), h('td', null, r.laps), h('td', { class: 'muted' }, r.gap), h('td', { class: 'muted' }, r.best)))));
      const btns = h('div', { class: 'row mt2 sticky-act' });
      if (st.completed) btns.append(h('button', { class: 'btn pri big', onclick: () => apply('normal') }, ev.step === 'qualif' ? 'Valider la grille, puis lancer la course ▸' : 'Valider le résultat ▸'));
      else btns.append(h('button', { class: 'btn pri', onclick: () => apply('asis') }, 'Valider tel quel'), h('button', { class: 'btn', onclick: () => apply('simfinish') }, 'Simuler la fin de course'),
        h('button', { class: 'btn', onclick: () => launch(id) }, 'Relancer la course'));
      btns.append(h('button', { class: 'btn ghost', onclick: () => apply('simulate') }, 'Ignorer et simuler'));
      m.append(btns);
    } else if (st.status === 'closed' || st.status === 'notStarted') {
      m.append(h('h2', { class: 'mt' }, st.status === 'closed' ? 'Le jeu est fermé mais aucun résultat n\'a été trouvé' : st.note || 'La course ne semble pas avoir démarré'),
        h('div', { class: 'muted mt' }, 'Assetto Corsa écrit les résultats dans Documents\\Assetto Corsa\\out\\race_out.json à la fin de la séance. Si tu as quitté avant la course, tu peux relancer ou simuler.'),
        ...(st.resumeRace ? [h('div', { class: 'row mt2' }, h('button', { class: 'btn pri', onclick: () => safe(async () => { await API.post('/save/' + id + '/event/resume', { at: 'race' }); close(); HUB_TAB = 'next'; await loadState(); go('#/partie/' + id); toast('Prochain lancement : la course, dans l\'ordre du tour ' + st.resumeRace.lap, true); }) }, 'Reprendre la course dans l\'ordre (tour ' + st.resumeRace.lap + ')'),
          h('span', { class: 'muted small' }, ' ' + (st.resumeRace.names || []).join(', ') + '…'))] : []),
        h('div', { class: 'row mt2' }, h('button', { class: (st.resumeRace ? 'btn' : 'btn pri'), onclick: () => safe(async () => { await API.post('/save/' + id + '/event/cancel'); await API.post('/save/' + id + '/launch'); lastStatus = null; }) }, 'Relancer'),
          h('button', { class: 'btn', onclick: () => apply('simulate') }, 'Simuler'), h('button', { class: 'btn ghost', onclick: () => safe(async () => { await API.post('/save/' + id + '/event/cancel'); close(); }) }, 'Annuler')));
    }
  }
  async function apply(mode) {
    await safe(async () => {
      const sv = await API.post('/save/' + id + '/event/apply', { mode }); close(); HUB_TAB = 'next'; await loadState(); go('#/partie/' + id);
      const last = sv && sv.season ? lastResults(sv) : null;
      const ad = last && last.res && last.res.adaptive;
      toast('Résultat enregistré' + (ad && ad.after !== ad.before ? ' · niveau IA ' + ad.before + ' → ' + ad.after : ''), true);
    });
  }
  function close() { FX.setRace(false); if (POLL) clearInterval(POLL); POLL = null; ov.remove(); if (location.hash.startsWith('#/partie/')) route(); else sceneForRoute(); }
  tick();
  POLL = setInterval(tick, 2000); POLL_HASH = '#/partie/' + id;
}

// ------------------------------------------------------------------ contre-la-montre
let TT_LAST = null, TT_SEL = null;
async function renderTimeTrial() {
  crumbs('Menu', 'Contre-la-montre');
  let D = await API.get('/tt');
  if (D.pending && !POLL && !OV_DISMISSED.tt) ttOverlay();
  // reprend la derniere voiture choisie : on arrive directement au choix du circuit
  const W = { step: D.carInfo ? (TT_SEL ? 3 : 2) : 0, pack: null, sel: D.carInfo ? TT_SEL : null, wx: TT_LAST ? { weather: TT_LAST.weather, hour: TT_LAST.hour, ghost: TT_LAST.ghost } : { weather: 'clear', hour: 14, ghost: true } };
  let ALL = null;
  async function draw() {
    const body = h('div');
    view(h('div', { class: 'row' }, h('div', { class: 'grow' }, h('h1', null, 'Contre-la-montre'), h('div', { class: 'sub' }, 'Tu choisis une saison, une voiture et un circuit, et tu pars seul en piste contre le fantôme de ton meilleur tour.')),
      D.pending ? h('button', { class: 'btn pri', onclick: () => ttOverlay() }, 'Reprendre la séance ▸') : null),
      wizardSteps(['Saison', 'Voiture', 'Circuit', 'Départ'], W.step, i => { W.step = i; draw(); }), body);
    BACK = W.step > 0 ? () => { W.step--; draw(); } : null;
    const ci = D.carInfo;
    if (W.step === 0) {
      body.append(seasonPicker(async p => { W.pack = await API.get('/pack/' + encodeURIComponent(p.id)); W.step = 1; draw(); }, { selected: D.car && D.car.packId, series: false }));
    }
    if (W.step === 1) {
      if (!W.pack && D.car) W.pack = await API.get('/pack/' + encodeURIComponent(D.car.packId));
      if (!W.pack) { W.step = 0; return draw(); }
      body.append(h('h2', { class: 'mb' }, W.pack.title || W.pack.label),
        teamPicker(W.pack, D.car && D.car.packId === W.pack.id ? D.car : null, (t, seat) => safe(async () => {
          D = await API.post('/tt/car', { packId: W.pack.id, team: t.id, seat }); W.sel = null; TT_SEL = null; W.step = 2; draw();
        })));
    }
    if (W.step >= 2 && !ci) { W.step = 0; return draw(); }
    if (W.step >= 2) body.append(h('div', { class: 'row carbar' }, ci.preview ? h('img', { src: ci.preview, onerror: 'this.remove()' }) : null,
      h('div', { class: 'grow' }, h('div', { class: 'muted small' }, ci.year + ' · ' + ci.pack), h('div', { class: 'h', style: { fontSize: '26px', fontStyle: 'italic' } }, h('span', { class: 'tm' }, h('i', { style: { background: ci.color } }), ci.team)), h('div', { class: 'muted' }, ci.carName)),
      h('button', { class: 'btn', onclick: () => { W.step = 0; draw(); } }, 'Changer de voiture')));
    const recOf = c => (D.records[c.track + '|' + (c.layout || '') + '|' + ci.car] || []);
    if (W.step === 2) {
      const circ = D.circuits || [];
      body.append(circ.length ? h('div', { class: 'cards' }, circ.map(c => {
          const r = recOf(c)[0];
          return h('div', { class: 'card', onclick: () => { W.sel = c; W.step = 3; draw(); } },
            h('div', { class: 'row' }, flag(c.flag), h('div', { class: 'ti grow' }, c.gp.replace('Grand Prix ', 'GP '))), h('div', { class: 'muted small' }, c.name),
            h('div', { class: 'h mt', style: { fontSize: '22px', fontStyle: 'italic' } }, r ? fmtT(r.time) : h('span', { class: 'muted', style: { fontSize: '14px' } }, 'pas encore de temps')));
        })) : h('div', { class: 'muted' }, 'Aucun circuit du calendrier ' + ci.year + ' installé : choisis-en un dans la liste ci-dessous.'));
      if (!ALL) ALL = await API.get('/tracks');
      body.append(h('div', { class: 'row mt2' }, h('span', { class: 'muted' }, 'Ou n\'importe quel circuit :'), trackButton(ALL.tracks, t => { W.sel = { track: t.track, layout: t.layout || '', name: t.name, gp: t.name, flag: '' }; W.step = 3; draw(); }, 'Voir tous mes circuits ▸')));
    }
    if (W.step === 3) {
      const sel = W.sel, wx = W.wx;
      if (!sel) { W.step = 2; return draw(); }
      const recs = recOf(sel);
      body.append(h('div', { class: 'split' },
        h('div', { class: 'panel' }, h('div', { class: 'row' }, flag(sel.flag), h('h2', { class: 'grow' }, sel.gp && sel.gp !== sel.name ? sel.gp : sel.name)), h('div', { class: 'muted' }, sel.name),
          h('div', { class: 'form mt' },
            h('label', { class: 'f' }, 'Météo', selectEl(WEATHER.filter(w => w[0] !== 'auto'), wx.weather, v => { wx.weather = v; })),
            h('label', { class: 'f' }, 'Heure', selectEl([9, 11, 14, 17, 19, 21].map(x => [x, x + ' h']), wx.hour, v => { wx.hour = +v; }))),
          h('label', { class: 'check mt' }, h('input', { type: 'checkbox', checked: wx.ghost, onchange: e => { wx.ghost = e.target.checked; } }), 'Fantôme de mon meilleur tour'),
          h('div', { class: 'row mt2' }, h('button', { class: 'btn pri big', onclick: () => { TT_SEL = sel; ttLaunch(Object.assign({ track: sel.track, layout: sel.layout || '', date: sel.date }, wx)); } }, 'Partir en piste ▸'))),
        h('div', { class: 'panel' }, h('h3', null, 'Tes meilleurs temps ici — ' + ci.team + ' ' + ci.year), recs.length ? h('table', { class: 'tb mt' }, recs.map((r, i) => h('tr', { class: i === 0 ? 'me' : '' },
          h('td', { class: 'pos ' + (i < 3 ? 'p' + (i + 1) : '') }, i + 1), h('td', { class: 'h', style: { fontSize: '18px' } }, fmtT(r.time)), h('td', { class: 'muted small' }, i ? '+' + ((r.time - recs[0].time) / 1000).toFixed(3) : ''),
          h('td', { class: 'muted small' }, r.weather || ''), h('td', { class: 'muted small' }, new Date(r.date).toLocaleDateString('fr-FR'))))) : h('div', { class: 'muted mt' }, 'Aucun tour pour l\'instant. À toi de poser le premier temps !'))));
    }
    body.append(h('div', { class: 'footer-actions' }, W.step > 0 ? h('button', { class: 'btn ghost', onclick: () => { W.step--; draw(); } }, '◂ Étape précédente') : h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Menu')));
  }
  draw();
}
async function ttLaunch(params) {
  TT_LAST = params;
  if (!(await wheelGate())) return;
  document.querySelectorAll('.overlay').forEach(o => o.remove());
  const wait = h('div', { class: 'overlay' }, h('div', { class: 'modal' }, h('div', { class: 'lights on' }, h('i'), h('i'), h('i'), h('i'), h('i')), h('h2', null, 'Préparation du contre-la-montre…')));
  document.body.append(wait);
  FX.play('launch'); FX.setScene('loading'); FX.playSting('quali_intro');
  try { await safe(async () => { const r = await API.post('/tt/launch', params); wait.remove(); if (r.event) ttOverlay(); }); } finally { wait.remove(); }
}
function ttOverlay() {
  if (POLL) { clearInterval(POLL); POLL = null; }
  delete OV_DISMISSED.tt;
  document.querySelectorAll('.overlay').forEach(o => o.remove());
  const ov = h('div', { class: 'overlay' }), m = h('div', { class: 'modal' });
  ov.append(h('div', { class: 'modal-wrap' }, overlayCloseBtn(() => { OV_DISMISSED.tt = true; close(); }), m)); document.body.append(ov);
  let last = null;
  async function tick() {
    let st; try { st = await API.get('/tt/event'); } catch (e) { return; }
    if (st.status === 'none') return close();
    FX.setRace(st.status === 'running');
    const seen = st.status + (st.note || '');
    if (seen === last) return;
    last = seen;
    const ev = st.event;
    m.innerHTML = '';
    m.append(h('div', { class: 'row' }, h('div', { class: 'grow' }, h('div', { class: 'rnd red h' }, ev.title), h('h2', null, ev.team + ' ' + ev.year)), h('span', { class: 'muted small' }, ev.weatherLabel + ' · ' + ev.ambient + '°C air / ' + ev.road + '°C piste')));
    if (st.status === 'waiting' || st.status === 'running') {
      if (st.status === 'waiting') FX.setScene('loading');
      m.append(h('div', { class: 'lights ' + (st.status === 'running' ? 'go' : 'on') }, h('i'), h('i'), h('i'), h('i'), h('i')),
        h('h2', null, st.status === 'running' ? 'En piste !' : st.note || 'Content Manager prépare la session…'),
        h('div', { class: 'muted mt' }, 'Fais autant de tours que tu veux, puis quitte la session : tes temps arrivent ici.'),
        h('div', { class: 'row mt2' }, h('button', { class: 'btn', onclick: () => safe(async () => { await API.post('/tt/event/cancel'); close(); }) }, 'Annuler')));
    } else if (st.status === 'finished') {
      const r = st.ttResult;
      FX.play('result'); FX.setScene(r.newRecord ? 'highlight' : 'podium');
      m.append(r.newRecord ? h('div', { class: 'h mt', style: { fontSize: '34px', fontStyle: 'italic', color: '#c084fc' } }, '★ Nouveau record !') : null,
        h('div', { class: 'tiles report' }, h('div', { class: 'tiles' },
          h('div', { class: 'tile' }, h('div', { class: 'k' }, 'Meilleur tour'), h('div', { class: 'v ' + (r.newRecord ? 'purple' : '') }, fmtT(r.best))),
          h('div', { class: 'tile' }, h('div', { class: 'k' }, 'Record précédent'), h('div', { class: 'v' }, fmtT(r.record)), r.best && r.record ? h('div', { class: 'sub2' }, (r.best <= r.record ? '−' : '+') + (Math.abs(r.best - r.record) / 1000).toFixed(3) + ' s') : null),
          h('div', { class: 'tile' }, h('div', { class: 'k' }, 'Tours'), h('div', { class: 'v' }, r.laps.length), h('div', { class: 'sub2' }, r.laps.filter(l => l.cut).length + ' non valide(s)')))),
        h('table', { class: 'tb mt' }, h('tr', null, h('th', null, 'Tour'), h('th', null, 'Temps'), h('th', null, 'Écart au meilleur'), h('th', null, '')),
          r.laps.map((l, i) => h('tr', { class: l.t === r.best && !l.cut ? 'me' : '' }, h('td', { class: 'pos' }, i + 1), h('td', null, fmtT(l.t)), h('td', { class: 'muted' }, r.best ? '+' + ((l.t - r.best) / 1000).toFixed(3) : ''), h('td', { class: l.cut ? 'red small' : 'muted small' }, l.cut ? 'piste coupée' : '')))),
        h('div', { class: 'row mt2 sticky-act' }, h('button', { class: 'btn pri big', disabled: r.best == null, onclick: () => apply('keep') }, 'Enregistrer mon temps ▸'),
          h('button', { class: 'btn', onclick: () => safe(async () => { await API.post('/tt/event/apply', { mode: 'keep' }); close(true); if (TT_LAST) ttLaunch(TT_LAST); }) }, 'Enregistrer et relancer'),
          h('button', { class: 'btn ghost', onclick: () => apply('discard') }, 'Ne pas garder')));
    } else {
      FX.setScene('loading');
      m.append(h('h2', { class: 'mt' }, st.note || 'Aucun tour trouvé'), h('div', { class: 'muted mt' }, st.note ? '' : 'Le jeu a été fermé sans tour chronométré.'),
        h('div', { class: 'row mt2' }, TT_LAST ? h('button', { class: 'btn pri', onclick: () => safe(async () => { await API.post('/tt/event/cancel'); close(true); ttLaunch(TT_LAST); }) }, 'Relancer') : null,
          h('button', { class: 'btn ghost', onclick: () => safe(async () => { await API.post('/tt/event/cancel'); close(); }) }, 'Fermer')));
    }
  }
  async function apply(mode) { await safe(async () => { await API.post('/tt/event/apply', { mode }); if (mode === 'keep') toast('Temps enregistré', true); close(); }); }
  function close(quiet) { FX.setRace(false); if (POLL) clearInterval(POLL); POLL = null; ov.remove(); if (!quiet) { if (location.hash === '#/contre-la-montre') route(); else sceneForRoute(); } }
  tick(); POLL = setInterval(tick, 2000); POLL_HASH = '#/contre-la-montre';
}

// ------------------------------------------------------------------ mon pilote
const PROF = { tab: 'id', fam: null, page: 0, hpage: 0 };
async function renderProfile() {
  crumbs('Menu', 'Mon pilote');
  const p = Object.assign({}, STATE.profile);
  const H = await API.get('/helmets');
  const save = () => safe(async () => { await API.post('/profile', p); await loadState(); toast('Pilote enregistré', true); });
  const pick = b => safe(async () => { await API.post('/helmet/pick', b); await loadState(); toast('Casque mis à jour', true); renderProfile(); });
  const ident = () => h('div', { class: 'pf-id' },
    h('div', { class: 'pf-card' }, h('div', { class: 'pf-n' }, p.number), h('div', null, h('div', { class: 'pf-t' }, p.name), h('div', { class: 'muted' }, flag(p.nat), NATS[p.nat] || ''))),
    h('div', { class: 'panel form' },
      h('label', { class: 'f' }, 'Nom affiché en course', h('input', { type: 'text', value: p.name, oninput: e => { p.name = e.target.value; document.querySelector('.pf-t').textContent = p.name; } })),
      h('label', { class: 'f' }, 'Numéro', h('input', { type: 'number', min: 0, max: 999, value: p.number, oninput: e => { p.number = +e.target.value; document.querySelector('.pf-n').textContent = p.number; } })),
      h('label', { class: 'f' }, 'Nationalité', selectEl(Object.entries(NATS), p.nat, v => { p.nat = v; })),
      h('label', { class: 'f' }, 'Mots-clés de tes livrées perso', h('input', { type: 'text', value: (p.tokens || []).join(', '), oninput: e => { p.tokens = e.target.value.split(',').map(x => x.trim()).filter(Boolean); } }),
        h('span', { class: 'muted small' }, 'Les livrées dont le dossier contient un de ces mots (ou ton nom) sont les tiennes : jamais données aux IA, et utilisées quand tu cours avec cette voiture.'))));
  // types de casque a gauche (chaque voiture utilise l'un d'eux), choix du casque a droite
  const nice = f => f.replace(/\.dds$/i, '').replace(/[_-]+/g, ' ');
  const fams = H.families.filter(f => f.count >= 2).map(f => ({ id: f.family, name: nice(f.family), n: f.cars.length, f, cur: H.current[f.family] }))
    .concat(Object.entries(H.csp || {}).map(([k, designs]) => ({ id: 'csp:' + k, name: nice(k), csp: k, designs, cur: ((H.currentCsp || {})[k] || '').split('\\').pop() })));
  const helmets = () => {
    if (!fams.length) return h('div', { class: 'empty' }, 'Aucun casque trouvé dans tes voitures.');
    const F = fams.find(x => x.id === PROF.fam) || fams[0];
    let items;
    if (F.csp) items = [{ t: 'Celui du pilote remplacé', on: !F.cur, b: { cspFamily: F.csp, design: '' } }].concat(F.designs.map(d => ({ t: d.replace(/_/g, ' '), on: F.cur === d, b: { cspFamily: F.csp, design: d } })));
    else {
      const mine = H.mine[F.id] || [], seen = new Set();
      items = [{ t: 'Celui du pilote remplacé', on: !F.cur, b: { family: F.id, clear: true } }]
        .concat(mine.map(m => ({ t: 'Ton casque', src: m.src, on: F.cur === m.src, mine: true, b: { family: F.id, src: m.src } })))
        .concat(F.cur && !mine.some(m => m.src === F.cur) ? [{ t: 'Choisi', src: F.cur, on: true }] : [])
        .concat(F.f.samples.filter(x => { if (seen.has(x.driver) || x.src === F.cur) return false; seen.add(x.driver); return true; }).map(x => ({ t: x.driver, src: x.src, b: { family: F.id, car: x.car, skin: x.skin, file: x.file } })));
    }
    return h('div', { class: 'pf-h' },
      h('div', { class: 'pf-f' }, h('h3', null, 'Type de casque'),
        cpPaged(fams, x => h('button', { class: 'pf-b' + (x === F ? ' on' : ''), onclick: () => { PROF.fam = x.id; PROF.hpage = 0; FX.play('select'); draw(); } }, h('b', null, x.name), h('small', null, x.csp ? 'CSP' : x.n + ' voiture' + (x.n > 1 ? 's' : '')), x.cur ? h('i', { title: 'Casque choisi' }, '✓') : null),
          { st: PROF, key: 'page', w: 300, h: 46, cls: 'rows' })),
      h('div', { class: 'pf-g' }, h('div', { class: 'muted' }, 'Les voitures n\'utilisent pas toutes le même type de casque. Celui que tu choisis ici remplace le casque du pilote dont tu prends la place.'),
        F.csp ? cpPaged(items, x => h('button', { class: 'pf-b' + (x.on ? ' on' : ''), onclick: () => pick(x.b) }, h('b', null, x.t), x.on ? h('i', null, '✓') : null), { st: PROF, key: 'hpage', w: 300, h: 46, cls: 'rows' })
          : cpPaged(items, x => helmetTile(x.src ? F.id : null, x.src || null, x.t, x.on, () => { if (x.b) pick(x.b); }, x.mine), { st: PROF, key: 'hpage', w: 140, h: 160 })));
  };
  const draw = () => fullPage({ title: 'Mon pilote', sub: 'Identité, numéro et casque : appliqués à chaque course et sur chaque livrée générée.', st: PROF, tabs: [['id', 'Identité'], ['helm', 'Casque']],
    actions: () => PROF.tab === 'id' ? [h('button', { class: 'btn pri', onclick: save }, 'Enregistrer')] : [] }, tab => tab === 'helm' ? helmets() : ident());
  draw();
}

// Casque aux sponsors de l'ecurie : emplacements (dessines sur ta texture) et apercu pour une ecurie
function helmetTeamEditor() {
  const box = h('div', { class: 'panel mt hte' }, h('div', { class: 'muted' }, 'Chargement…'));
  const MODES = { plate: ['Plaque de sponsors', '#00c2ff', 'copiée entière depuis le casque d\'un pilote de l\'écurie'], decal: ['Logos de l\'écurie', '#3ddc84', 'logos communs aux deux pilotes, posés sur ton dessin'], erase: ['Effacer', '#ff5a4e', 'tes sponsors à retirer (remplis avec la couleur autour)'] };
  let info = null, cur = 0, car = '', mode = 'erase', zones = [];
  async function load() {
    info = await API.get('/helmet/team-info');
    draw();
  }
  function draw() {
    box.innerHTML = '';
    box.append(h('h2', null, 'Casque aux sponsors de l\'écurie'),
      h('div', { class: 'muted small' }, 'Quand tu cours pour une écurie, ton casque garde ton dessin mais prend ses sponsors (comme le numéro sur la voiture). Dessine sur ta texture les emplacements à remplacer, puis regarde le résultat pour l\'écurie de ton choix.'),
      h('label', { class: 'row mt' }, h('input', { type: 'checkbox', checked: info.active, onchange: e => safe(async () => { await API.post('/helmet/zones', { active: e.target.checked }); info.active = e.target.checked; }) }), ' Activer en course et sur les photos'));
    if (!info.templates.length) { box.append(h('div', { class: 'muted mt' }, 'Choisis d\'abord ton casque plus haut.')); return; }
    const T = info.templates[cur];
    zones = T.zones.map(z => Object.assign({}, z));
    if (!car || !T.cars.some(c => c.car === car)) car = (T.cars[0] || {}).car || '';
    const tplSel = selectEl(info.templates.map((t, i) => [i, t.tpl]), cur, v => { cur = +v; car = ''; draw(); });
    const carSel = selectEl(T.cars.map(c => [c.car, c.label]), car, v => { car = v; refresh(); });
    const modeBtns = h('div', { class: 'seg' }, Object.entries(MODES).map(([k, [lab, col]]) => h('button', { class: k === mode ? 'on' : '', style: { borderBottom: '3px solid ' + col }, onclick: e => { mode = k; [...modeBtns.children].forEach(b => b.classList.toggle('on', b === e.currentTarget)); } }, lab)));
    // ta texture + zones (glisser pour ajouter, clic droit pour retirer)
    const cv = h('canvas', { class: 'hte-cv', width: 1024, height: 1024 });
    const img = new Image(); img.onload = () => paint(); img.src = '/img/helmet/raw?tpl=' + encodeURIComponent(T.tpl) + '&v=' + Date.now();
    const out = h('img', { class: 'hte-out', alt: '' });
    const outMsg = h('div', { class: 'small muted' });
    let drag = null;
    function paint(tmp) {
      const x = cv.getContext('2d');
      x.clearRect(0, 0, 1024, 1024);
      if (img.complete && img.naturalWidth) x.drawImage(img, 0, 0, 1024, 1024);
      for (const z of zones.concat(tmp ? [tmp] : [])) {
        const c = MODES[z.mode][1];
        x.strokeStyle = c; x.lineWidth = 3; x.fillStyle = c + '33';
        x.fillRect(z.x0 * 1024, z.y0 * 1024, (z.x1 - z.x0) * 1024, (z.y1 - z.y0) * 1024);
        x.strokeRect(z.x0 * 1024, z.y0 * 1024, (z.x1 - z.x0) * 1024, (z.y1 - z.y0) * 1024);
      }
    }
    const pos = e => { const r = cv.getBoundingClientRect(); return [Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (e.clientY - r.top) / r.height))]; };
    cv.addEventListener('pointerdown', e => { if (e.button !== 0) return; const [u, v] = pos(e); drag = { u, v }; cv.setPointerCapture(e.pointerId); });
    cv.addEventListener('pointermove', e => { if (!drag) return; const [u, v] = pos(e); paint({ x0: Math.min(u, drag.u), y0: Math.min(v, drag.v), x1: Math.max(u, drag.u), y1: Math.max(v, drag.v), mode }); });
    cv.addEventListener('pointerup', e => {
      if (!drag) return; const [u, v] = pos(e);
      const z = { x0: Math.min(u, drag.u), y0: Math.min(v, drag.v), x1: Math.max(u, drag.u), y1: Math.max(v, drag.v), mode };
      drag = null;
      if ((z.x1 - z.x0) * 1024 > 4 && (z.y1 - z.y0) * 1024 > 4) zones.push(z);
      paint(); dirty();
    });
    cv.addEventListener('contextmenu', e => {
      e.preventDefault();
      const [u, v] = pos(e);
      const k = zones.map((z, i) => [z, i]).reverse().find(([z]) => u >= z.x0 && u <= z.x1 && v >= z.y0 && v <= z.y1);
      if (k) { zones.splice(k[1], 1); paint(); dirty(); }
    });
    const saveBtn = h('button', { class: 'btn pri', disabled: true, onclick: () => safe(async () => { await API.post('/helmet/zones', { tpl: T.tpl, zones }); T.zones = zones.map(z => Object.assign({}, z)); T.custom = true; saveBtn.disabled = true; refresh(); }) }, 'Enregistrer et voir le résultat');
    function dirty() { saveBtn.disabled = false; }
    function refresh() {
      if (!car) { outMsg.textContent = 'Aucune écurie n\'utilise ce modèle de casque.'; return; }
      outMsg.textContent = 'Fabrication du casque…';
      out.onload = () => { outMsg.textContent = 'Résultat pour ' + ((T.cars.find(c => c.car === car) || {}).label || car); };
      out.onerror = () => { outMsg.textContent = 'Impossible de fabriquer ce casque (pas assez de casques de pilotes pour cette écurie).'; };
      out.src = '/img/helmet/team?tpl=' + encodeURIComponent(T.tpl) + '&car=' + encodeURIComponent(car) + '&v=' + Date.now();
    }
    box.append(h('div', { class: 'row mt' }, h('label', { class: 'f' }, 'Modèle de casque', tplSel), h('label', { class: 'f' }, 'Écurie', carSel)),
      h('div', { class: 'row mt' }, h('span', { class: 'small' }, 'Outil :'), modeBtns, h('span', { class: 'small muted grow' }, MODES[mode][2] + ' · glisse pour tracer, clic droit pour retirer'),
        h('button', { class: 'btn ghost sm', onclick: () => safe(async () => { await API.post('/helmet/zones', { tpl: T.tpl, zones: null }); await load(); }) }, 'Zones par défaut'), saveBtn),
      h('div', { class: 'hte-grid mt' }, h('div', null, h('div', { class: 'small muted' }, 'Ta texture'), cv), h('div', null, outMsg, out)));
    refresh();
  }
  load().catch(e => { box.textContent = 'Erreur : ' + e.message; });
  return box;
}

// ------------------------------------------------------------------ reglages globaux
function renderSettings() {
  crumbs('Menu', 'Réglages');
  const st = Object.assign({}, STATE.settings);
  const cfg = Object.assign({}, STATE.config);
  view(h('h1', null, 'Réglages'), h('div', { class: 'sub' }, 'Valeurs par défaut des nouvelles parties.'),
    h('h2', { class: 'mt2 mb' }, 'Course & IA'), h('div', { class: 'muted small mb' }, 'Réglages de base. Chaque catégorie a en plus ses propres règles de course (format, DRS, pneus, pénalités…) : ', h('a', { href: '#/categories' }, 'Menu › Catégories'), '.'), raceSettingsForm(st),
    h('h2', { class: 'mt2 mb' }, 'Voix de l\'ingénieur'),
    h('div', { class: 'form' },
      h('label', { class: 'f' }, 'Voix', selectEl([['fr-FR-HenriNeural', 'Henri · homme, posé (recommandé)'], ['fr-FR-RemyMultilingualNeural', 'Rémy · homme, très naturel'], ['fr-FR-DeniseNeural', 'Denise · femme'], ['fr-FR-VivienneMultilingualNeural', 'Vivienne · femme, très naturelle']], st.engineerVoiceName || 'fr-FR-HenriNeural', v => { st.engineerVoiceName = v; })),
      h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: () => safe(async () => { const v = st.engineerVoiceName || 'fr-FR-HenriNeural'; toast('Un instant…', true); const a = new Audio('/api/voice-sample?voice=' + encodeURIComponent(v) + '&t=' + Date.now()); a.onerror = () => toast('Voix indisponible (Internet ?)'); a.play(); }) }, 'Écouter cette voix'),
        h('button', { class: 'btn pri', onclick: () => safe(async () => { await API.post('/settings', { engineerVoiceName: st.engineerVoiceName || 'fr-FR-HenriNeural' }); await loadState(); toast('Voix enregistrée : les phrases se régénèrent en arrière-plan (3 min), jeu fermé', true); }) }, 'Utiliser cette voix')),
      h('div', { class: 'muted small' }, 'Les phrases de l\'ingénieur sont refaites automatiquement avec la voix choisie quand Assetto Corsa est fermé.')),
    h('h2', { class: 'mt2 mb' }, 'Réalisme & aides au pilotage'), assistsPanel(st),
    h('div', { class: 'form mt' },
      h('label', { class: 'f' }, 'Lancement', selectEl([['cm', 'Via Content Manager (recommandé : Pure, CSP, assistances)'], ['direct', 'Direct acs.exe (secours)']], st.launchMethod, v => { st.launchMethod = v; })),
      h('label', { class: 'f' }, 'Accélération du temps', selectEl([[1, 'x1 (réel)'], [2, 'x2'], [4, 'x4'], [8, 'x8']], st.timeMult, v => { st.timeMult = +v; })),
      h('label', { class: 'f' }, 'Piste', selectEl([['auto', 'Auto (verte le vendredi, gommée en course)'], ['green', 'Verte'], ['fast', 'Rapide'], ['optimum', 'Optimale']], st.trackState, v => { st.trackState = v; })),
      h('label', { class: 'f' }, 'Distance des courses de formation (%)', h('input', { type: 'number', min: 10, max: 100, value: st.juniorDistancePct || 50, onchange: e => { st.juniorDistancePct = +e.target.value; } }))),
    h('button', { class: 'btn pri mt', onclick: () => safe(async () => { await API.post('/settings', st); await loadState(); toast('Réglages enregistrés', true); }) }, 'Enregistrer'),
    h('h2', { class: 'mt2 mb' }, 'Son & volant'),
    h('div', { class: 'form' },
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.fullscreen !== false, onchange: e => { st.fullscreen = e.target.checked; API.post('/settings', { fullscreen: st.fullscreen }); } }), 'Ouvrir le launcher en plein écran (F11 pour en sortir)'),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!st.lite, onchange: e => { st.lite = e.target.checked; applyLite(st.lite); API.post('/settings', { lite: st.lite }); } }), 'Interface légère : sans flou ni animations de fond (plus fluide sur un PC modeste)'),
      h('label', { class: 'f' }, 'Musique du menu', slider(0, 100, st.musicVol != null ? st.musicVol : 35, v => { st.musicVol = v; FX.setVolumes(v / 100, (st.sfxVol != null ? st.sfxVol : 60) / 100); }, v => v ? v + ' %' : 'coupée')),
      h('label', { class: 'f' }, 'Sons de l\'interface', slider(0, 100, st.sfxVol != null ? st.sfxVol : 60, v => { st.sfxVol = v; FX.setVolumes((st.musicVol != null ? st.musicVol : 35) / 100, v / 100); FX.play('move'); }, v => v ? v + ' %' : 'coupés'))),
    h('div', { class: 'muted small mt' }, 'Bande originale de F1 2021 (un morceau par écran) ; elle se coupe toute seule dès que le jeu passe devant.'),
    padPanel(st),
    h('h2', { class: 'mt2 mb' }, 'Dossiers'),
    h('div', { class: 'form' },
      h('label', { class: 'f' }, 'Dossier Assetto Corsa', h('input', { type: 'text', value: cfg.acRoot, oninput: e => { cfg.acRoot = e.target.value; } })),
      h('label', { class: 'f' }, 'Documents\\Assetto Corsa', h('input', { type: 'text', value: cfg.docsAc, oninput: e => { cfg.docsAc = e.target.value; } })),
      h('label', { class: 'f' }, 'Content Manager.exe (vide = auto)', h('input', { type: 'text', value: cfg.cmExe || '', oninput: e => { cfg.cmExe = e.target.value; } }))),
    h('div', { class: 'row mt' }, h('button', { class: 'btn', onclick: () => safe(async () => { await API.post('/config', cfg); await loadState(); toast('Dossiers enregistrés, contenu ré-analysé', true); }) }, 'Enregistrer les dossiers'),
      h('button', { class: 'btn', onclick: () => safe(async () => { $('#stLeft').textContent = 'Analyse…'; await API.post('/rescan'); await loadState(); toast('Contenu ré-analysé', true); }) }, 'Ré-analyser les voitures et circuits'),
      h('button', { class: 'btn', onclick: () => { if (confirm('Supprimer toutes les livrées générées (zz_f1e_…) ? Elles seront recréées au besoin.')) safe(async () => { const r = await API.post('/liveries/clean'); toast(r.removed + ' livrées supprimées', true); }); } }, 'Nettoyer les livrées générées')));
}

// ------------------------------------------------------------------ realisme & aides (cfg\assists.ini, applique avant chaque course)
function assistsPanel(st) {
  const box = h('div', { class: 'panel' }, h('div', { class: 'muted' }, 'Chargement…'));
  API.get('/assists').then(r => {
    const A = st.assists = Object.assign({ DAMAGE: 0, VISUALDAMAGE: 1, TYRE_WEAR: 1, FUEL_RATE: 1, TYRE_BLANKETS: 1, SLIPSTREAM: 1, ABS: 1, TRACTION_CONTROL: 1, STABILITY_CONTROL: 0,
      AUTO_CLUTCH: 0, AUTO_SHIFTER: 0, AUTO_BLIP: 0, AUTO_BRAKE: 0, IDEAL_LINE: 0 }, r.current || {}, r.saved || {}, st.assists || {});
    const PRESETS = {
      'Réaliste F1': { DAMAGE: 100, VISUALDAMAGE: 1, TYRE_WEAR: 1, FUEL_RATE: 1, TYRE_BLANKETS: 1, SLIPSTREAM: 1, ABS: 1, TRACTION_CONTROL: 1, STABILITY_CONTROL: 0, AUTO_CLUTCH: 1, AUTO_SHIFTER: 0, AUTO_BLIP: 1, AUTO_BRAKE: 0, IDEAL_LINE: 0 },
      'Intermédiaire': { DAMAGE: 50, VISUALDAMAGE: 1, TYRE_WEAR: 1, FUEL_RATE: 1, TYRE_BLANKETS: 1, SLIPSTREAM: 1, ABS: 2, TRACTION_CONTROL: 2, STABILITY_CONTROL: 20, AUTO_CLUTCH: 1, AUTO_SHIFTER: 0, AUTO_BLIP: 1, AUTO_BRAKE: 0, IDEAL_LINE: 0 },
      'Accessible': { DAMAGE: 0, VISUALDAMAGE: 1, TYRE_WEAR: 1, FUEL_RATE: 1, TYRE_BLANKETS: 1, SLIPSTREAM: 1, ABS: 2, TRACTION_CONTROL: 2, STABILITY_CONTROL: 50, AUTO_CLUTCH: 1, AUTO_SHIFTER: 1, AUTO_BLIP: 1, AUTO_BRAKE: 0, IDEAL_LINE: 1 },
    };
    const onoff = [[0, 'Off'], [1, 'D\'origine'], [2, 'On']];
    const chk = (k, label) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!A[k], onchange: e => { A[k] = e.target.checked ? 1 : 0; } }), label);
    function draw() {
      box.innerHTML = '';
      box.append(h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Préréglages :'), Object.keys(PRESETS).map(n => h('button', { class: 'btn sm', onclick: () => { Object.assign(A, PRESETS[n]); draw(); toast('Préréglage « ' + n + ' » : clique sur Enregistrer', true); } }, n))),
        h('div', { class: 'form mt' },
          h('label', { class: 'f' }, 'Dégâts mécaniques', slider(0, 100, A.DAMAGE, v => { A.DAMAGE = v; }, v => v === 0 ? 'désactivés' : v + ' %' + (v === 100 ? ' · réalistes' : ''))),
          h('label', { class: 'f' }, 'Usure des pneus', seg([[0, 'Off'], [1, 'Normale'], [2, 'x2'], [3, 'x3']], A.TYRE_WEAR, v => { A.TYRE_WEAR = +v; })),
          h('label', { class: 'f' }, 'Consommation d\'essence', seg([[0, 'Off'], [1, 'Normale'], [2, 'x2'], [3, 'x3']], A.FUEL_RATE, v => { A.FUEL_RATE = +v; })),
          h('label', { class: 'f' }, 'Aspiration', seg([[0, 'Off'], [1, 'Normale'], [2, 'x2'], [3, 'x3']], A.SLIPSTREAM, v => { A.SLIPSTREAM = +v; })),
          h('label', { class: 'f' }, 'ABS', seg(onoff, A.ABS, v => { A.ABS = +v; })),
          h('label', { class: 'f' }, 'Antipatinage', seg(onoff, A.TRACTION_CONTROL, v => { A.TRACTION_CONTROL = +v; })),
          h('label', { class: 'f' }, 'Contrôle de stabilité', slider(0, 100, A.STABILITY_CONTROL, v => { A.STABILITY_CONTROL = v; }, v => v ? v + ' %' : 'off'))),
        h('div', { class: 'col mt', style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '10px 20px' } },
          chk('VISUALDAMAGE', 'Dégâts visuels (carrosserie abîmée)'), chk('TYRE_BLANKETS', 'Couvertures chauffantes (pneus chauds au départ du stand)'),
          chk('AUTO_CLUTCH', 'Embrayage automatique'), chk('AUTO_SHIFTER', 'Boîte de vitesses automatique'), chk('AUTO_BLIP', 'Coup de gaz automatique au rétrogradage'),
          chk('AUTO_BRAKE', 'Freinage automatique'), chk('IDEAL_LINE', 'Trajectoire idéale')),
        h('div', { class: 'muted small mt' }, '« D\'origine » = comme la vraie voiture : pas d\'ABS ni d\'antipatinage sur une F1 moderne. Appliqué à chaque course lancée par le launcher (ton fichier d\'origine est sauvegardé en assists.ini.bak_f1e).'));
    }
    draw();
  }).catch(() => { box.innerHTML = ''; box.append(h('div', { class: 'muted' }, 'Réglages du jeu illisibles.')); });
  return box;
}

// ------------------------------------------------------------------ volant / manette
function padPanel(st) {
  const box = h('div', { class: 'panel mt' });
  function draw() {
    box.innerHTML = '';
    const maps = st.pad || {};
    const pads = PAD.pads();
    box.append(h('h3', null, 'Piloter les menus au volant'),
      h('div', { class: 'muted small mt' }, 'Une manette Xbox fonctionne directement (croix, A = valider, B = retour, LB/RB = onglets). Pour ton volant (T300 + SF1000), appuie sur « Configurer » puis sur les boutons demandés : par exemple la croix pour les directions, un bouton pour valider, un autre pour revenir. Au clavier : flèches, Entrée, Retour arrière.'),
      h('div', { class: 'col mt' }, pads.length ? pads.map(gp => h('div', { class: 'row' }, h('span', { class: 'badge ' + (maps[gp.id] || gp.mapping === 'standard' ? 'ok' : 'warn') }, maps[gp.id] ? 'configuré' : gp.mapping === 'standard' ? 'manette standard' : 'à configurer'), h('span', { class: 'small' }, gp.id.replace(/\s*\(.*$/, '')),
        maps[gp.id] ? h('button', { class: 'btn sm', onclick: () => { delete maps[gp.id]; st.pad = maps; save(); } }, 'Effacer') : null)) : h('div', { class: 'muted small' }, 'Aucun volant ni manette vu pour l\'instant : appuie sur un bouton du volant, il apparaîtra ici.')),
      h('div', { class: 'row mt' }, h('button', { class: 'btn pri', onclick: start }, 'Configurer le volant / la manette'), h('button', { class: 'btn sm', onclick: draw }, 'Actualiser')));
  }
  function save() { safe(async () => { await API.post('/settings', Object.assign({}, STATE.settings, { pad: st.pad })); await loadState(); draw(); }); }
  function start() {
    const ov = h('div', { class: 'overlay' });
    const m = h('div', { class: 'modal', style: { width: 'min(620px, 94vw)', textAlign: 'center' } });
    ov.append(m); document.body.append(ov);
    const close = () => { PAD.cancel(); ov.remove(); };
    PAD.learn(r => {
      m.innerHTML = '';
      if (r.error) { m.append(h('h2', null, 'Volant / manette'), h('div', { class: 'muted mt' }, r.error), h('button', { class: 'btn mt', onclick: close }, 'Fermer')); return; }
      if (r.done) {
        st.pad = Object.assign({}, st.pad || {}, r.pad ? { [r.pad]: r.map } : {});
        ov.remove(); toast('Volant configuré : tu peux naviguer dans les menus avec', true); save(); return;
      }
      m.append(h('div', { class: 'muted' }, 'Étape ' + (r.step + 1) + ' / ' + PAD.ACTIONS.length), h('h2', { class: 'mt' }, 'Appuie sur : ', h('span', { class: 'red' }, r.label)),
        h('div', { class: 'muted small mt' }, 'Ne touche pas au volant ni aux pédales pendant la configuration.'),
        h('div', { class: 'row mt2', style: { justifyContent: 'center' } }, r.step >= 6 ? h('button', { class: 'btn', onclick: () => PAD.skip() }, 'Passer') : null, h('button', { class: 'btn ghost', onclick: close }, 'Annuler')));
    });
  }
  draw();
  return box;
}

// ------------------------------------------------------------------ contenu manquant (voitures, circuits, applis)
const MISS = { tab: 'cars', pcars: 0, ptracks: 0, papps: 0 };
async function renderMissing() {
  crumbs('Menu', 'Contenu à installer');
  fullPage({ title: 'Contenu à installer' }, h('div', { class: 'muted' }, 'Vérification…'));
  const d = await API.get('/missing');
  if ((location.hash || '') !== '#/contenu') return;
  const find = url => h('button', { class: 'btn sm', onclick: () => API.post('/open-url', { url }).catch(() => window.open(url)) }, 'Chercher ↗');
  const cars = d.seasons.flatMap(s => s.missing.map(x => ({ t: x.name, s: s.label + ' (' + s.have + ' / ' + s.total + ')', link: x.link })));
  const tracks = d.tracks.filter(t => !t.ok).map(t => ({ t: t.name, s: [t.gp, t.years.join(', ')].filter(Boolean).join(' · '), link: t.link }));
  const apps = d.apps.filter(a => !a.ok).map(a => ({ t: a.name, s: a.how, link: a.link }));
  const L = { cars, tracks, apps };
  const first = ['cars', 'tracks', 'apps'].find(k => L[k].length);
  if (!L[MISS.tab].length && first) MISS.tab = first;
  const total = cars.length + tracks.length + apps.length;
  const lab = (k, t) => [k, t + (L[k].length ? ' · ' + L[k].length : ' ✓')];
  const okTxt = { cars: 'Toutes les voitures des saisons détectées sont installées.', tracks: 'Tous les circuits sont installés.', apps: 'Toutes les applis utiles sont installées.' };
  fullPage({ title: 'Contenu à installer', sub: total ? 'Ce qui manque pour profiter de toutes les saisons. Glisse l\'archive du mod dans Content Manager, puis clique sur « Ré-analyser ».' : 'Tout le contenu utilisé par le launcher est installé.',
    st: MISS, tabs: [lab('cars', 'Voitures'), lab('tracks', 'Circuits'), lab('apps', 'Applis')],
    actions: () => [h('button', { class: 'btn', onclick: () => go('#/trouver') }, 'Trouver des voitures'), h('button', { class: 'btn pri', onclick: () => rescan(renderMissing) }, 'Ré-analyser')] },
  tab => L[tab].length ? cpPaged(L[tab], x => h('div', { class: 'ms-r' }, h('div', { class: 'grow' }, h('b', null, x.t), h('small', null, x.s || '')), find(x.link)), { st: MISS, key: 'p' + tab, w: 520, h: 62, cls: 'rows' })
    : h('div', { class: 'empty' }, okTxt[tab]));
}

// bouton « Mettre a jour » en haut a droite quand une nouvelle version est publiee
async function updateChip() {
  try {
    const u = await API.get('/update');
    let chip = $('#updchip');
    if (!u.available) { if (chip) chip.remove(); return; }
    if (!chip) {
      chip = h('button', { class: 'chip', id: 'updchip', style: { background: 'var(--red)', color: '#fff', fontWeight: '700' } });
      const pc = $('#profilechip'); pc.parentNode.insertBefore(chip, pc);
    }
    chip.textContent = '⬇ Mettre à jour (v' + u.latest + ')';
    chip.onclick = () => safe(async () => {
      if (!confirm('Installer la version ' + u.latest + ' ? Le launcher va se fermer puis se rouvrir tout seul. Tes parties sont gardées.')) return;
      chip.textContent = 'Téléchargement…';
      await API.post('/update/apply', {});
      chip.textContent = 'Installation… le launcher va redémarrer';
    });
  } catch (e) { /* hors ligne */ }
}

// Assistant de premier lancement : verifie l'installation une fois par version et dit quoi faire
function firstRunCheck() {
  const KEY = 'f1e_check_v118';
  try { if (localStorage.getItem(KEY)) return; } catch (e) { return; }
  const d = STATE && STATE.diagnostic;
  if (!d || !d.items) return;
  const todo = d.items.filter(i => !i.ok || i.warn);
  const ov = h('div', { class: 'overlay' });
  const done = () => { try { localStorage.setItem(KEY, '1'); } catch (e) { /* */ } ov.remove(); };
  ov.append(h('div', { class: 'modal' }, h('h2', null, 'Vérification de ton installation'),
    h('div', { class: 'muted mt' }, todo.length ? (todo.length <= 3 ? 'Presque tout est prêt. Il reste ' + todo.length + ' point' + (todo.length > 1 ? 's' : '') + ' à régler :' : todo.length + ' éléments manquent ou sont à régler :') : 'Tout est prêt : jeu, applis, voix et micro.'),
    h('table', { class: 'tb mt' }, d.items.map(i => h('tr', null, h('td', null, h('span', { class: 'badge ' + (i.ok && !i.warn ? 'ok' : 'warn') }, i.ok ? (i.warn ? 'à faire' : 'OK') : 'absent')), h('td', null, h('b', null, i.label)), h('td', { class: 'muted small' }, i.ok && !i.warn ? '' : i.tip)))),
    h('div', { class: 'row mt2' }, h('button', { class: 'btn pri', onclick: done }, 'C\'est noté'), h('button', { class: 'btn', onclick: () => { done(); go('#/diag'); } }, 'Ouvrir le diagnostic'))));
  document.body.append(ov);
}

const DIAG = { tab: 'sys', seasons: 0, tracks: 0, others: 0 };
async function renderDiag() {
  crumbs('Menu', 'Diagnostic');
  const d = STATE.diagnostic;
  let miss = [];
  try { miss = await API.get('/missing-tracks'); } catch (e) { /* ignore */ }
  const row = (a, b, c) => h('div', { class: 'ms-r' }, h('div', { class: 'grow' }, h('b', null, a), h('small', null, b || '')), c ? h('span', { class: 'muted' }, c) : null);
  const badge = i => h('span', { class: 'badge ' + (i.ok && !i.warn ? 'ok' : 'warn') }, i.ok ? (i.warn ? 'à faire' : 'OK') : 'absent');
  const others = (STATE.juniors || []).map(j => [j.title, (j.variants || []).map(v => v.carName).join(' · ') || j.carName, (j.variants || []).length + ' voiture' + ((j.variants || []).length > 1 ? 's' : '')])
    .concat((STATE.safetyCars || []).map(x => ['Voiture de sécurité · ' + x.label, x.car, 'dès ' + x.from]));
  const T = {
    sys: () => h('div', { class: 'dg-two' },
      h('div', { class: 'panel' }, h('h3', null, 'Installation'), h('div', { class: 'dg-kv mt' }, [['Assetto Corsa', STATE.config.acRoot], ['Documents', STATE.config.docsAc], ['Content Manager', STATE.cm || 'introuvable', STATE.cm ? '' : 'red'],
        ['Contenu', STATE.stats ? STATE.stats.cars + ' voitures, ' + STATE.stats.tracks + ' circuits' : '…'], ['Version', 'AC Paddock ' + (STATE.version || '')]].map(([k, v, c]) => h('div', null, h('small', null, k), h('span', { class: c || '' }, v))))),
      h('div', { class: 'panel' }, h('h3', null, 'Applis et mods du jeu'), h('div', { class: 'dg-apps mt' }, d.items.map(i => h('div', { title: i.tip || '' }, badge(i), h('b', null, i.label), h('small', null, i.ok && !i.warn ? '' : i.tip)))))),
    seasons: () => cpPaged(STATE.packs, p => row(p.label, KIND[p.kind] + ' · ' + p.officialTeams + ' / ' + p.expectedTeams + ' écuries', p.drivers + ' pilotes'), { st: DIAG, key: 'seasons', w: 440, h: 62, cls: 'rows' }),
    tracks: () => miss.length ? [h('div', { class: 'muted' }, 'Ces Grands Prix sont retirés du calendrier tant que leur circuit n\'est pas installé.'),
      cpPaged(miss, m => row(m.name, m.gp, m.years.join(', ')), { st: DIAG, key: 'tracks', w: 440, h: 62, cls: 'rows' })] : h('div', { class: 'empty' }, 'Tous les circuits des saisons détectées sont installés.'),
    others: () => cpPaged(others, x => row(x[0], x[1], x[2]), { st: DIAG, key: 'others', w: 440, h: 62, cls: 'rows', empty: 'Rien d\'autre détecté.' }),
  };
  fullPage({ title: 'Diagnostic', sub: 'Ce que le launcher a trouvé sur ton PC.', st: DIAG,
    tabs: [['sys', 'Installation'], ['seasons', 'Saisons F1 · ' + STATE.packs.length], ['tracks', 'Circuits manquants · ' + miss.length], ['others', 'Autres championnats']],
    actions: () => [h('button', { class: 'btn', onclick: () => go('#/contenu') }, 'Contenu à installer'), h('button', { class: 'btn pri', onclick: () => rescan(renderDiag) }, 'Ré-analyser')] }, tab => T[tab]());
}

// ------------------------------------------------------------------ routeur
// musique de chaque ecran (bande originale F1 2021)
const SCENES = { '#/': 'main_theme', '#/parties': 'main_menu', '#/carriere': 'career', '#/ecurie': 'career', '#/championnat': 'grand_prix', '#/rapide': 'grand_prix',
  '#/contre-la-montre': 'time_trial', '#/pilote': 'customization', '#/reglages': 'options', '#/diag': 'options', '#/showroom': 'showroom' };
let LAST_SCENE_HASH = null;
function sceneForHub(s) {
  if (s.seasonOver) { const h2 = (s.history || [])[(s.history || []).length - 1] || {}; return h2.champion || (h2.pos && h2.pos <= 3) ? 'podium_premium' : 'podium'; }
  return s.type === 'career' || s.type === 'myteam' ? 'career' : 'grand_prix';
}
function sceneForRoute() {
  const hsh = location.hash || '#/';
  if (hsh.startsWith('#/partie/')) { if (window.CUR) FX.setScene(sceneForHub(window.CUR)); return; }
  FX.setScene(SCENES[hsh] || SCENES[hsh.replace(/\/[^/]+$/, '')] || 'main_menu');
}
async function route() {
  const hsh = location.hash || '#/';
  if (hsh !== LAST_SCENE_HASH) {
    LAST_SCENE_HASH = hsh;
  }
  if (!hsh.startsWith('#/partie/')) sceneForRoute();
  BACK = null;
  PRESET_LEVEL = null;
  if (HERO_T) { clearInterval(HERO_T); HERO_T = null; }
  KEYHOOK = null;
  // on quitte la page qui suit une seance : le suivi s'arrete (sinon la fenetre du contre-la-montre suivait jusque dans une carriere)
  const pollPage = POLL_HASH && (POLL_HASH.startsWith('#/partie/') ? (POLL_HASH.match(/^#\/partie\/[^/]+/) || [''])[0] : POLL_HASH);
  if (POLL && !(pollPage && hsh.startsWith(pollPage))) { clearInterval(POLL); POLL = null; POLL_HASH = null; document.querySelectorAll('.overlay').forEach(o => o.remove()); }
  if (!POLL) FX.setRace(false);
  if (!STATE) await loadState();
  const m = hsh.match(/^#\/partie\/([^/]+)(?:\/(\w+))?/);
  if (m) return safe(() => renderHub(m[1], m[2]));
  const extra = typeof catRoute === 'function' ? catRoute(hsh) : null; // categories (endurance, bibliotheque, statistiques)
  if (extra) return safe(extra);
  const R = { '#/': renderHome, '#/rapide': renderQuick, '#/championnat': renderChampionship, '#/carriere': renderCareer, '#/ecurie': renderMyTeam, '#/analyse-ia': renderAiAnalysis, '#/parties': renderSaves, '#/pilote': renderProfile, '#/reglages': renderSettings, '#/diag': renderDiag, '#/contenu': renderMissing, '#/contre-la-montre': renderTimeTrial, '#/showroom': renderShowroom, '#/multi': renderMulti };
  return safe(() => (R[hsh] || renderHome)());
}
window.addEventListener('hashchange', () => { NAVN++; route(); });
// bouton « precedent » de la souris et touche Retour arriere : meme effet que la fleche
window.addEventListener('mouseup', e => { if (e.button === 3) { e.preventDefault(); goBack(); } });
window.addEventListener('mousedown', e => { if (e.button === 3) e.preventDefault(); });
window.addEventListener('keydown', e => { if (e.key === 'Backspace' && !/INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || '')) { e.preventDefault(); goBack(); } });
// Echap ferme la fenetre ouverte, et seulement elle (sans ca, l'ecouteur « Echap = retour » de categories.js quittait aussi la page)
window.addEventListener('keydown', e => { if (e.key === 'Escape') { const o = document.querySelector('.overlay'); if (o && !POLL) { o.remove(); sceneForRoute(); e.stopImmediatePropagation(); } } });
let BUILD_SEEN = null;
setInterval(() => fetch('/api/ping').then(r => r.json()).then(p => { if (BUILD_SEEN && p.build && p.build !== BUILD_SEEN && !POLL) location.reload(); BUILD_SEEN = p.build || BUILD_SEEN; }).catch(() => {}), 20000);
fetch('/api/ping').then(r => r.json()).then(p => { BUILD_SEEN = p.build; }).catch(() => {});
(async () => {
  // le moteur peut mettre quelques secondes a repondre juste apres le demarrage du PC : on l'indique au lieu d'afficher un ecran vide
  try { view(h('div', { class: 'page' }, h('h1', null, 'Démarrage…'), h('div', { class: 'muted' }, 'Le moteur se prépare, ça ne dure que quelques secondes.'))); } catch (e) { /* */ }
  let ready = false;
  for (let i = 0; i < 120; i++) {
    try { await loadState(); ready = true; if (!STATE.scanning) break; } catch (e) { /* serveur en demarrage */ }
    await new Promise(r => setTimeout(r, 500));
  }
  if (!ready) { try { view(h('div', { class: 'page' }, h('h1', null, 'Le moteur ne répond pas'), h('div', { class: 'muted' }, 'Ferme cette fenêtre et relance AC Paddock.'), h('button', { class: 'btn mt', onclick: () => location.reload() }, 'Réessayer'))); } catch (e) { /* */ } return; }
  route();
  updateChip(); setInterval(updateChip, 30 * 60 * 1000);
  try { const mc = await API.get('/missing'); if (mc.missingCount && (location.hash || '#/') === '#/' && !document.querySelector('.overlay') && !(STATE.settings && STATE.settings.hideMissing)) toast(mc.missingCount + ' mod' + (mc.missingCount > 1 ? 's' : '') + ' à installer pour tout avoir : Menu › Contenu à installer'); } catch (e) { /* */ }
})();

// ------------------------------------------------------------------ multijoueur
let MPTAB = 'join', MPPOLL = null;
function mpCopy(txt) { try { navigator.clipboard.writeText(txt); toast('Copié', true); } catch (e) { window.prompt('Copie ce code :', txt); } }
async function renderMulti() {
  crumbs('Menu', 'Multijoueur');
  if (MPPOLL) { clearInterval(MPPOLL); MPPOLL = null; }
  const pg = h('div', { class: 'page' });
  view(pg);
  const draw = async () => {
    pg.innerHTML = '';
    pg.append(h('h1', null, 'Multijoueur'),
      h('div', { class: 'sub' }, 'En direct sur la même piste, ou chacun sa carrière avec un classement commun. À distance, il vous faut Tailscale à tous les deux (même réseau privé).'),
      h('div', { class: 'tabs mt' }, [['join', 'Rejoindre un ami'], ['live', 'Créer une course en direct'], ['duo', 'Carrière à deux']].map(([k, l]) => h('div', { class: 'tab' + (MPTAB === k ? ' on' : ''), onclick: () => { MPTAB = k; draw(); } }, l))));
    const body = h('div', { class: 'mt2' }); pg.append(body);
    if (MPTAB === 'duo') await mpDuo(body); else if (MPTAB === 'join') mpJoin(body); else await mpLive(body);
  };
  await draw();
}

function mpJoin(body) {
  const code = h('input', { type: 'text', placeholder: 'Colle ici le code de ton ami (F1E-…)', style: { width: '100%', maxWidth: '520px' } });
  body.append(h('div', { class: 'panel' }, h('h2', null, 'Rejoindre la course de mon ami'),
    h('div', { class: 'muted small' }, 'Content Manager s\'ouvre sur sa partie. S\'il te manque une voiture ou un circuit, clique sur « Install missing content » : tout est téléchargé directement depuis son PC.'),
    h('div', { class: 'row mt' }, code, h('button', { class: 'btn pri', onclick: () => safe(async () => { const r = await API.post('/mp/live/join', { code: code.value }); toast('Content Manager s\'ouvre…', true); }) }, 'Rejoindre ▸'))));
}

async function mpLive(body) {
  let st = await API.get('/mp/live');
  const again = () => { if (MPPOLL) clearInterval(MPPOLL); MPPOLL = setInterval(async () => { if (!location.hash.startsWith('#/multi')) { clearInterval(MPPOLL); return; } if (MPTAB !== 'live') return; const n = await API.get('/mp/live').catch(() => null); if (n && (n.state !== st.state || n.msg !== st.msg)) { st = n; body.innerHTML = ''; await mpLive(body); } else if (n) { const pb = $('#mpprog'); if (pb) pb.style.width = Math.round((n.progress || 0) * 100) + '%'; } }, 2500); };
  if (st.state === 'running' && st.info) {
    const i = st.info;
    body.append(h('div', { class: 'panel mt' }, h('h2', null, 'Ta partie est en ligne'),
      h('div', { class: 'muted' }, 'Donne ce code à ton ami (par message). Il le colle dans « Rejoindre un ami » sur son launcher.'),
      h('div', { class: 'row mt' }, h('code', { style: { fontSize: '15px', padding: '8px 12px', background: 'rgba(255,255,255,.08)', borderRadius: '8px', wordBreak: 'break-all' } }, i.code), h('button', { class: 'btn', onclick: () => mpCopy(i.code) }, 'Copier')),
      h('div', { class: 'muted small mt' }, 'Adresse : ' + i.ip + (i.password ? ' · mot de passe : ' + i.password : '') + ' · ' + i.ips.map(a => a.ip + (a.kind === 'tailscale' ? ' (Tailscale)' : '')).join(', ')),
      st.probe ? h('div', { class: 'muted small mt' }, 'Test du serveur → partage (port 8050) : ' + st.probe.wrapper + ' · serveur AC (port 8081) : ' + st.probe.ac) : null,
      h('table', { class: 'tb mt' }, i.entries.map(e => h('tr', null, h('td', null, '#' + (e.number || '')), h('td', null, h('b', null, e.name || '—')), h('td', { class: 'muted' }, e.team), h('td', { class: 'muted small' }, e.car + ' / ' + e.skin)))),
      h('div', { class: 'row mt2' },
        h('button', { class: 'btn pri big', onclick: () => safe(async () => { await API.post('/mp/live/join', { code: i.code }); toast('Content Manager s\'ouvre sur ta partie', true); }) }, 'Jouer moi aussi ▸'),
        h('button', { class: 'btn', onclick: () => safe(async () => { await API.post('/mp/live/stop'); body.innerHTML = ''; await mpLive(body); }) }, 'Arrêter le serveur')),
      st.log && st.log.length ? h('pre', { class: 'muted small mt', style: { maxHeight: '120px', overflow: 'auto' } }, st.log.join('\n')) : null));
    again(); return;
  }
  if (st.state === 'preparing' || st.state === 'installing') {
    body.append(h('div', { class: 'panel mt' }, h('h2', null, 'Préparation…'), h('div', { class: 'muted' }, st.msg || ''),
      h('div', { style: { height: '8px', background: 'rgba(255,255,255,.1)', borderRadius: '4px', marginTop: '12px' } }, h('div', { id: 'mpprog', style: { height: '8px', width: Math.round((st.progress || 0) * 100) + '%', background: 'var(--red)', borderRadius: '4px', transition: 'width .4s' } })),
      h('div', { class: 'muted small mt' }, 'Les voitures et le circuit sont mis en archive pour que ton ami puisse les télécharger. La première fois, ça peut prendre quelques minutes.')));
    again(); return;
  }
  if (st.state === 'error') body.append(h('div', { class: 'panel mt', style: { borderColor: 'var(--red)' } }, h('b', null, 'Problème : '), st.msg));
  // creer
  const packs = STATE.packs.slice().sort((a, b) => b.year - a.year);
  const tracks = (await API.get('/tracks')).circuits.filter(c => c.installed);
  const F = { packId: (packs[0] || {}).id, track: '', layout: '', laps: 5, me: null, friend: null, password: '', hour: 14, preset: 'full', practiceMin: 15, qualiMin: 10, weather: '3_clear', tempAir: 22, damage: 50, abs: 1, tc: 1, fuelRate: 100, tyreWear: 100, startRule: 1, tyresOut: 2, sameCar: false };
  const prof = (STATE.profile || {}).name || 'Moi';
  let detail = null;
  const form = h('div', { class: 'panel' }), foot = h('div', { class: 'footer-actions' }); body.append(form, foot);
  const drawForm = async () => {
    detail = detail && detail.id === F.packId ? detail : await API.get('/pack/' + encodeURIComponent(F.packId));
    const seats = [];
    for (const t of detail.teams) t.drivers.slice(0, 2).forEach((d, k) => seats.push([t.id + '|' + k, t.name + ' — #' + d.number + ' ' + d.name]));
    if (!F.me) F.me = seats[0][0];
    if (!F.friend) F.friend = (seats[1] || seats[0])[0];
    form.innerHTML = '';
    const friendName = h('input', { type: 'text', value: F.friendName || 'Mon ami', oninput: e => { F.friendName = e.target.value; } });
    form.append(h('div', { class: 'muted small' }, 'Toi et ton ami roulez ensemble sur la même piste. Pas d\'IA sur un serveur en ligne : pour courir contre les IA chacun de votre côté, utilise « Carrière à deux ».'),
      h('div', { class: 'grid2 g4 mt' },
        h('label', null, 'Saison', selectEl(packs.map(p => [p.id, p.label || (p.year + '')]), F.packId, v => { F.packId = v; F.me = F.friend = null; drawForm(); })),
        h('label', null, 'Circuit', selectEl([['', 'Choisir…']].concat(tracks.map(t => [t.id, t.gp ? t.gp + ' — ' + t.name : t.name])), F.circuit || '', v => { F.circuit = v; const t = tracks.find(x => x.id === v); F.track = t ? t.track : ''; F.layout = t ? t.layout : ''; })),
        h('label', null, 'Ma voiture', selectEl(seats, F.me, v => { F.me = v; })),
        h('label', null, 'Voiture de mon ami', selectEl(seats, F.friend, v => { F.friend = v; })),
        h('label', null, 'Son prénom', friendName),
        h('label', null, 'Tours de course', h('input', { type: 'number', min: 1, max: 60, value: F.laps, oninput: e => { F.laps = +e.target.value; } })),
        h('label', null, 'Mot de passe (facultatif)', h('input', { type: 'text', value: F.password, oninput: e => { F.password = e.target.value; } }))),
      h('div', { class: 'row mt' }, h('h3', { style: { margin: 0 } }, 'Ton week-end'), [['full', 'Week-end complet'], ['race', 'Course seule'], ['duel', 'Duel (même voiture)'], ['custom', 'Personnalisé']].map(([k, l]) => h('button', { class: 'btn' + (F.preset === k ? ' pri' : ''), onclick: () => {
        F.preset = k;
        if (k === 'full') Object.assign(F, { practiceMin: 15, qualiMin: 10, laps: 5, sameCar: false });
        if (k === 'race') Object.assign(F, { practiceMin: 0, qualiMin: 0, laps: 5, sameCar: false });
        if (k === 'duel') Object.assign(F, { practiceMin: 0, qualiMin: 3, laps: 3, sameCar: true });
        drawForm();
      } }, l))),
      h('div', { class: 'grid2 g4 mt' },
        h('label', null, 'Essais libres (min, 0 = sans)', h('input', { type: 'number', min: 0, max: 120, value: F.practiceMin, oninput: e => { F.practiceMin = +e.target.value; F.preset = 'custom'; } })),
        h('label', null, 'Qualifications (min, 0 = sans)', h('input', { type: 'number', min: 0, max: 120, value: F.qualiMin, oninput: e => { F.qualiMin = +e.target.value; F.preset = 'custom'; } })),
        h('label', null, 'Météo', selectEl([['3_clear', 'Ensoleillé'], ['4_mid_clear', 'Peu nuageux'], ['5_light_clouds', 'Nuages épars'], ['6_mid_clouds', 'Nuageux'], ['7_heavy_clouds', 'Couvert'], ['2_light_fog', 'Brume'], ['1_heavy_fog', 'Brouillard']], F.weather, v => { F.weather = v; })),
        h('label', null, 'Heure de la journée', h('input', { type: 'number', min: 6, max: 21, value: F.hour, oninput: e => { F.hour = +e.target.value; } })),
        h('label', null, 'Température de l\'air (°C)', h('input', { type: 'number', min: 0, max: 45, value: F.tempAir, oninput: e => { F.tempAir = +e.target.value; } })),
        h('label', null, 'Dégâts', selectEl([[0, 'Aucun'], [50, 'Réduits'], [100, 'Réalistes']], F.damage, v => { F.damage = +v; })),
        h('label', null, 'Usure des pneus', selectEl([[0, 'Aucune'], [100, 'Normale'], [200, 'x2'], [300, 'x3']], F.tyreWear, v => { F.tyreWear = +v; })),
        h('label', null, 'Consommation d\'essence', selectEl([[0, 'Aucune'], [100, 'Normale'], [200, 'x2']], F.fuelRate, v => { F.fuelRate = +v; })),
        h('label', null, 'ABS', selectEl([[1, 'Autorisé'], [0, 'Interdit']], F.abs, v => { F.abs = +v; })),
        h('label', null, 'Antipatinage', selectEl([[1, 'Autorisé'], [0, 'Interdit']], F.tc, v => { F.tc = +v; })),
        h('label', null, 'Départ', selectEl([[1, 'Faux départ : retour aux stands'], [2, 'Faux départ : drive-through'], [0, 'Voitures bloquées jusqu\'au départ']], F.startRule, v => { F.startRule = +v; })),
        h('label', null, 'Roues hors piste tolérées', selectEl([[-1, 'Aucune limite'], [2, 'Deux roues max'], [0, 'Aucune roue']], F.tyresOut, v => { F.tyresOut = +v; }))));
    foot.replaceChildren(h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Menu'), h('button', { class: 'btn pri', onclick: () => safe(async () => {
        if (!F.track) return toast('Choisis un circuit');
        const sp = v => { const [t, k] = v.split('|'); return { team: t, seat: +k }; };
        await API.post('/mp/live/start', { packId: F.packId, track: F.track, layout: F.layout, laps: F.laps, password: F.password, hour: F.hour, practiceMin: F.practiceMin, qualiMin: F.qualiMin, weather: F.weather, tempAir: F.tempAir, damage: F.damage, abs: F.abs, tc: F.tc, fuelRate: F.fuelRate, tyreWear: F.tyreWear, startRule: F.startRule, tyresOut: F.tyresOut,
          entries: [Object.assign(sp(F.me), { name: prof }), Object.assign(sp(F.sameCar ? F.me : F.friend), { name: F.friendName || 'Mon ami' })] });
        body.innerHTML = ''; await mpLive(body);
      }) }, 'Lancer le serveur ▸'));
  };
  await drawForm();
}

async function mpDuo(body) {
  const d = (await API.get('/mp/duo')).duo;
  const poll = () => { if (MPPOLL) clearInterval(MPPOLL); MPPOLL = setInterval(async () => { if (!location.hash.startsWith('#/multi')) { clearInterval(MPPOLL); return; } if (MPTAB !== 'duo') return; const n = await API.post('/mp/duo/sync').catch(() => null); if (n && n.duo) { body.innerHTML = ''; await mpDuoDraw(body, n.duo); } }, 25000); };
  body.innerHTML = '';
  await mpDuoDraw(body, d);
  if (d) poll();
}

async function mpDuoDraw(body, d) {
  if (!d) {
    const code = h('input', { type: 'text', placeholder: 'Code de la carrière (F1E-D-…)', style: { width: '100%', maxWidth: '520px' } });
    const mine = (STATE.saves || []).filter(s => s.type === 'championship' || s.type === 'career');
    const F = { save: mine[0] && mine[0].id, mode: 'mates' };
    body.append(
      h('div', { class: 'panel' }, h('h2', null, 'Rejoindre la carrière de mon ami'),
        h('div', { class: 'row mt' }, code, h('button', { class: 'btn pri', onclick: () => safe(async () => { await API.post('/mp/duo/join', { code: code.value }); body.innerHTML = ''; await mpDuo(body); }) }, 'Rejoindre ▸'))),
      h('div', { class: 'panel mt' }, h('h2', null, 'Créer une carrière à deux'),
        h('div', { class: 'muted small' }, 'Chacun joue sa carrière chez soi, avec exactement les mêmes réglages, la même saison et les mêmes évolutions que d\'habitude. Un classement commun compare vos résultats après chaque course.'),
        mine.length ? h('div', { class: 'grid2 mt' },
          h('label', null, 'Ma partie à partager', selectEl(mine.map(s => [s.id, s.name]), F.save, v => { F.save = v; })),
          h('label', null, 'Mode', selectEl([['mates', 'Équipiers : même écurie, on s\'additionne'], ['rivals', 'Rivaux : chacun son écurie, on s\'affronte']], F.mode, v => { F.mode = v; }))) : h('div', { class: 'muted mt' }, 'Crée d\'abord un championnat ou une carrière, puis reviens ici pour la partager.'),
        mine.length ? h('div', { class: 'row mt2' }, h('button', { class: 'btn pri big', onclick: () => safe(async () => { await API.post('/mp/duo/host', { saveId: F.save, mode: F.mode, name: (mine.find(s => s.id === F.save) || {}).name }); body.innerHTML = ''; await mpDuo(body); }) }, 'Créer et obtenir le code ▸')) : null));
    return;
  }
  const bp = d.blueprint || {};
  const me = d.me, pl = d.players || {};
  const mine = pl[d.mePid] || me;
  const others = Object.values(pl).filter(x => x.pid !== d.mePid);
  const rows = [mine].concat(others).filter(Boolean);
  const head = h('div', { class: 'panel' }, h('h2', null, d.name), h('div', { class: 'muted' }, (d.mode === 'mates' ? 'Équipiers' : 'Rivaux') + ' · ' + (bp.label || '')),
    d.role === 'host' && d.code ? h('div', { class: 'mt' }, h('div', { class: 'muted small' }, 'Code à donner à ton ami (il doit avoir Tailscale et ton PC doit être allumé) :'),
      h('div', { class: 'row mt' }, h('code', { style: { fontSize: '14px', padding: '8px 12px', background: 'rgba(255,255,255,.08)', borderRadius: '8px', wordBreak: 'break-all' } }, d.code), h('button', { class: 'btn', onclick: () => mpCopy(d.code) }, 'Copier'))) : null,
    d.pending ? h('div', { class: 'muted small mt' }, 'Ton dernier résultat sera envoyé dès que l\'hôte est joignable.') : null,
    h('div', { class: 'mt2', style: { borderTop: '1px solid rgba(255,255,255,.1)', paddingTop: '14px' } },
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!d.ghost, onchange: e => safe(async () => { const n = await API.post('/mp/duo/ghost', { on: e.target.checked }); body.innerHTML = ''; await mpDuoDraw(body, n.duo); toast(e.target.checked ? 'Mode « ami en direct » activé pour les prochaines courses' : 'Mode « ami en direct » désactivé', true); }) }), h('b', null, ' Ami en direct dans ma course (expérimental)')),
      h('div', { class: 'muted small mt' }, 'Pendant tes courses contre les IA, la voiture de ton ami apparaît en piste, recopiée en direct depuis son jeu (et la tienne dans le sien). Lancez la course en même temps, tous les deux. Les contacts entre vous sont simulés de chaque côté, donc approximatifs. Les deux PC doivent être connectés (Tailscale).'),
      d.ghost ? h('div', { class: 'muted small mt' }, d.ghostStatus && d.ghostStatus.running ? (d.ghostStatus.live ? '● Ton ami est vu en direct (' + d.ghostStatus.recv + ' positions reçues)' : '○ Connexion à ton ami en cours… (' + (d.ghostStatus.recv || 0) + ' reçues)') : 'S\'active tout seul au lancement de ta prochaine course.') : null),
    h('div', { class: 'row mt2' }, d.saveId ? h('button', { class: 'btn pri', onclick: () => go('#/partie/' + d.saveId) }, 'Ouvrir ma carrière ▸') : null,
      h('button', { class: 'btn', onclick: () => safe(async () => { const n = await API.post('/mp/duo/sync'); body.innerHTML = ''; await mpDuoDraw(body, n.duo); toast('Mis à jour', true); }) }, 'Actualiser'),
      h('button', { class: 'btn ghost', onclick: () => safe(async () => { if (!confirm('Quitter la carrière à deux ? Ta partie reste intacte.')) return; await API.post('/mp/duo/leave'); body.innerHTML = ''; await mpDuo(body); }) }, 'Quitter')));
  body.append(head);
  if (!d.saveId) {
    const sel = { team: (bp.teams[0] || {}).id };
    body.append(h('div', { class: 'panel mt' }, h('h2', null, 'Ma carrière'),
      d.mode === 'mates' ? h('div', { class: 'muted' }, 'Tu prends le deuxième baquet de ton ami, dans la même écurie : ' + ((bp.teams || []).find(t => t.id === bp.hostTeam) || {}).name + '.')
        : h('label', { class: 'mt' }, 'Mon écurie', selectEl((bp.teams || []).map(t => [t.id, t.name]), sel.team, v => { sel.team = v; })),
      h('div', { class: 'row mt2' }, h('button', { class: 'btn pri big', onclick: () => safe(async () => { const r = await API.post('/mp/duo/create', { team: sel.team }); toast('Carrière créée avec les mêmes réglages', true); go('#/partie/' + r.saveId); }) }, 'Créer ma carrière ▸'),
        (STATE.saves || []).some(s => s.type === bp.type) ? h('button', { class: 'btn', onclick: () => safe(async () => { const sv = STATE.saves.filter(s => s.type === bp.type); const id = prompt('Utiliser une partie existante ? Tape le numéro :\n' + sv.map((s, i) => (i + 1) + ' — ' + s.name).join('\n')); const s = sv[(+id || 0) - 1]; if (!s) return; await API.post('/mp/duo/attach', { saveId: s.id }); body.innerHTML = ''; await mpDuo(body); }) }, 'Utiliser une partie existante') : null)));
  }
  if (rows.length) {
    const total = bp.total || 0;
    body.append(h('div', { class: 'panel mt' }, h('h2', null, 'Classement entre vous'),
      h('table', { class: 'tb mt' }, h('tr', null, ['#', 'Pilote', 'Écurie', 'Points', 'Rang champ.', 'Victoires', 'Podiums', 'Abandons', 'Manches'].map(x => h('th', null, x))),
        rows.slice().sort((a, b) => (b.points || 0) - (a.points || 0)).map((r, i) => h('tr', { style: r.pid === d.mePid ? { background: 'rgba(225,6,0,.12)' } : {} }, h('td', null, i + 1), h('td', null, h('b', null, r.name || '?'), r.pid === d.mePid ? ' (toi)' : ''), h('td', { style: { color: r.color || '' } }, r.team || ''),
          h('td', null, h('b', null, r.points != null ? r.points : '—')), h('td', null, r.rank || '—'), h('td', null, r.wins != null ? r.wins : ''), h('td', null, r.podiums != null ? r.podiums : ''), h('td', null, r.dnfs != null ? r.dnfs : ''), h('td', { class: 'muted' }, (r.done || 0) + ' / ' + (r.total || total))))),
      d.mode === 'mates' && rows.length > 1 ? h('div', { class: 'mt' }, 'Total de l\'équipe (vous deux) : ', h('b', null, rows.reduce((a, r) => a + (r.points || 0), 0) + ' pts')) : null));
    const gps = (mine && mine.gps) || (others[0] && others[0].gps) || [];
    if (gps.length) {
      const hdr = h('tr', null, [h('th', null, 'Pilote')].concat(gps.map((g, i) => h('th', { title: g, class: 'small' }, i + 1))));
      const lines = rows.map(r => h('tr', null, [h('td', null, h('b', null, r.name || '?'))].concat(gps.map((g, i) => { const v = (r.results || {})[i]; return h('td', { class: v === 'Ab' ? 'muted' : '' }, v == null ? '·' : (v === 'Ab' ? 'Ab' : 'P' + v)); }))));
      body.append(h('div', { class: 'panel mt' }, h('h2', null, 'Manche par manche'), h('div', { style: { overflowX: 'auto' } }, h('table', { class: 'tb mt' }, hdr, lines)),
        h('div', { class: 'muted small mt' }, 'Chacun roule contre les IA sur sa propre course ; on compare vos places et vos points après chaque Grand Prix.')));
    }
  }
}
