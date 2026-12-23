'use strict';
// Choix d'un circuit : une seule carte par circuit reel, ses versions (annees, traces, autres mods) a l'interieur.
// Le regroupement vient du moteur (lib/tracks.js, sites) : site, siteName, version, mod (dossier, si deux versions portent le meme nom), order sur chaque trace.

// traces -> circuits, avec les versions triees ; q : recherche (tous les mots, dans n'importe quel ordre)
function trackSites(tracks, q) {
  const by = new Map();
  for (const t of tracks) { const k = t.site || t.track; if (!by.has(k)) by.set(k, { id: k, name: t.siteName || t.name, list: [] }); by.get(k).list.push(t); }
  const words = cpNorm(q).split(/\s+/).filter(Boolean);
  const out = [...by.values()].filter(s => { const hay = words.length && cpNorm([s.name].concat(s.list.map(t => [t.name, t.version, t.track, t.country].join(' '))).join(' ')); return words.every(w => hay.includes(w)); });
  for (const s of out) s.list.sort((a, b) => a.order - b.order);
  return out.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}
const trackTitle = t => t.siteName ? t.siteName : t.name;
const siteCount = n => n + ' circuit' + (n > 1 ? 's' : '');
const versionCount = n => n + ' version' + (n > 1 ? 's' : '');
// un circuit de la liste : clic = ses versions, ou directement le trace s'il n'y en a qu'un
const sitePick = (s, open, pick) => { if (s.list.length > 1) open(s); else pick(s.list[0]); };
const siteSub = s => s.list.length > 1 ? [...new Set(s.list.map(t => t.version))].join(' · ') : '';

// liste en pages (Course perso, Bibliotheque). o : { st (garde st.site et st.vpage), key, tracks, q, on(t) : trace choisi, pick, draw, h, free : seul en piste, l'absence d'IA n'importe pas }
function sitePager(o) {
  const st = o.st, on = o.on || (() => false), all = trackSites(o.tracks, st.site ? '' : o.q);
  const open = st.site && all.find(s => s.id === st.site);
  const img = t => h('div', { class: 'cp-img trk', style: { backgroundImage: 'url("' + cpOutline(t) + '")' } });
  const info = t => h('div', { class: 'muted small' }, [open ? t.mod : t.country, cpLen(t), t.pitboxes ? t.pitboxes + ' stands' : ''].filter(Boolean).join(' · '));
  const noAi = t => t.ai || o.free ? null : h('span', { class: 'cp-badge' }, 'SANS IA');
  if (open) return cpPaged(open.list, t => h('div', { class: 'cp-card trk' + (on(t) ? ' sel' : ''), tabindex: 0, title: t.name + ' (' + t.track + ')', onclick: () => o.pick(t) }, img(t), h('div', { class: 'cp-ti' }, t.version), info(t), noAi(t)),
    { state: st, key: 'vpage', w: 220, h: 108, count: versionCount });
  return cpPaged(all, s => {
    const t = s.list.find(on) || s.list[0], n = s.list.length;
    return h('div', { class: 'cp-card trk' + (s.list.some(on) ? ' sel' : ''), tabindex: 0, title: n > 1 ? s.name + ' : ' + siteSub(s) : t.name, onclick: () => sitePick(s, () => { st.site = s.id; st.vpage = 0; FX.play('select'); o.draw(); }, o.pick) },
      img(t), h('div', { class: 'cp-ti' }, s.name), n > 1 ? h('div', { class: 'muted small' }, siteSub(s)) : info(t), n > 1 ? h('span', { class: 'cp-badge trk-n' }, versionCount(n)) : noAi(t));
  }, { state: st, key: o.key, w: 220, h: o.h || 150, count: siteCount, empty: 'Aucun circuit ne correspond à ta recherche.' });
}
// en-tete quand un circuit est ouvert (a la place de la recherche)
function siteHead(st, tracks, draw) {
  const t = st.site && tracks.find(x => x.site === st.site);
  return t ? h('div', { class: 'cp-tools' }, h('button', { class: 'btn ghost', onclick: () => { st.site = null; draw(); } }, '◂ Autre circuit'),
    h('div', { class: 'grow' }, h('h2', { style: { margin: 0 } }, t.siteName), h('div', { class: 'muted small' }, 'Choisis la version'))) : null;
}

// fenetre de choix (Nouvelle course, Contre-la-montre, Multijoueur, changement de circuit d'une manche)
function trackModal(tracks, onPick, title) {
  const ov = h('div', { class: 'overlay', onclick: e => { if (e.target === ov) ov.remove(); } });
  const q = h('input', { type: 'search', class: 'trk-q', placeholder: 'Rechercher un circuit (nom, pays, année)…', oninput: () => draw() });
  let open = null; // circuit dont on montre les versions
  const back = h('button', { class: 'btn ghost', onclick: () => { open = null; draw(); } }, '◂ Autre circuit');
  const head = h('h2', { class: 'grow' }), grid = h('div', { class: 'lv-grid trk-grid mt' }), count = h('span', { class: 'muted small' });
  const len = t => { const n = parseFloat(String(t.length || '').replace(',', '.')); if (!n) return ''; return (n > 100 ? Math.round(n / 100) / 10 : n) + ' km'; };
  const info = t => [open && t.mod, len(t), t.pitboxes ? t.pitboxes + ' stands' : ''].filter(Boolean).join(' · ');
  const pick = t => { ov.remove(); onPick(t); };
  const card = (t, name, sub, click) => h('div', { class: 'lv trk', title: t.name + ' (' + t.track + ')', onclick: click },
    h('div', { class: 'lv-img trk-img', style: { backgroundImage: 'url("/img/track/' + encodeURIComponent(t.track) + '/' + encodeURIComponent(t.layout || '-') + '/outline.png")' } }),
    h('div', { class: 'lv-t' }, h('b', null, name)), h('div', { class: 'muted small trk-sub' }, sub));
  function draw() {
    const list = trackSites(tracks, q.value);
    q.style.display = open ? 'none' : ''; back.style.display = open ? '' : 'none';
    head.textContent = open ? open.name : title || 'Choisis un circuit';
    count.textContent = open ? versionCount(open.list.length) : siteCount(list.length);
    grid.replaceChildren(...(open ? open.list.map(t => card(t, t.version, info(t), () => pick(t)))
      : list.map(s => card(s.list[0], s.name, s.list.length > 1 ? siteSub(s) : info(s.list[0]), () => sitePick(s, () => { open = s; FX.play('select'); draw(); }, pick)))));
  }
  ov.append(h('div', { class: 'modal', style: { width: 'min(1100px, 94vw)', maxHeight: '88vh', overflow: 'auto' } },
    h('div', { class: 'row' }, back, head, count, h('button', { class: 'btn ghost', onclick: () => ov.remove() }, 'Fermer ✕')), q, grid));
  document.body.append(ov); draw(); setTimeout(() => q.focus(), 50);
}
const trackButton = (tracks, onPick, label) => h('button', { class: 'btn', onclick: () => trackModal(tracks, onPick) }, label || 'Choisir un circuit ▸');
