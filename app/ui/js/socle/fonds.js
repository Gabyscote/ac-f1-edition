'use strict';
// Fond de chaque ecran : videos ou photos de l'utilisateur, sinon le fond dessine (scene-fond.js).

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
    const cats = CATS;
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

// categorie de la page affichee
function pageCat() {
  const hs = location.hash || '#/';
  let m;
  if ((m = hs.match(/^#\/(championnat|rapide|carriere)\/([a-z0-9]+)/))) return m[2];
  if (/^#\/gt(\/|$)/.test(hs)) return 'gt';
  if (/^#\/endurance(\/|$)/.test(hs)) return 'endurance';
  return homeCat();
}

window.addEventListener('hashchange', () => setTimeout(() => setCatBg(pageCat()), 0));
