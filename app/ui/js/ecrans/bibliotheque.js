'use strict';
// Bibliotheque et statistiques.

// ------------------------------------------------------------------ bibliotheque et statistiques
const LIB = { tab: 'cars', fam: null, by: {}, open: null, q: '', page: 0, tpage: 0, tf: 'all', tq: '', trkpage: 0, site: null, vpage: 0 };
async function renderLibrary() {
  crumbs('Accueil', 'Bibliothèque');
  FX.setScene('showroom'); LIB.site = null;
  const [lib, cat] = await Promise.all([API.get('/v2/library'), API.get('/v2/perso/catalog')]);
  if (LIB.fam == null) LIB.fam = ({ endurance: 'endu' })[homeCat()] || homeCat() || ''; // une categorie absente revient a « Toutes »
  const tracks = lib.tracks.flatMap(t => t.layouts.map(L => Object.assign({ track: t.id }, L))).sort((a, b) => String(a.name).localeCompare(String(b.name)));
  const slot = h('div', { class: 'fp-slot' });
  const drawCars = () => slot.replaceChildren(...carBrowser({ cat, st: LIB, draw: drawCars, pick: c => libCar(c, cat) }));
  const drawTracks = () => {
    const inSite = LIB.site ? tracks.filter(t => t.site === LIB.site) : tracks;
    const F = { all: () => true, ai: t => t.ai, noai: t => !t.ai };
    const n = f => { const l = inSite.filter(f); return LIB.site ? l.length : new Set(l.map(t => t.site)).size; };
    slot.replaceChildren(...[siteHead(LIB, tracks, drawTracks),
      cpChips([['all', 'Tous', null, n(F.all)], ['ai', 'Avec IA', null, n(F.ai)], ['noai', 'Sans IA', null, n(F.noai)]], LIB.tf, id => { LIB.tf = id; LIB.trkpage = LIB.vpage = 0; drawTracks(); }),
      sitePager({ st: LIB, key: 'trkpage', tracks: inSite.filter(F[LIB.tf]), q: LIB.tq, draw: drawTracks, pick: libTrack, h: 170 })].filter(Boolean));
  };
  const draw = () => fullPage({ title: 'Bibliothèque', sub: 'Tout ce qui est installé dans Assetto Corsa. Choisis une voiture ou un circuit pour lancer une course avec.', st: LIB,
    tabs: [['cars', 'Voitures · ' + cat.cars.length], ['tracks', 'Circuits · ' + new Set(tracks.map(t => t.site)).size]],
    tools: LIB.tab === 'cars' ? null : cpSearch(LIB.tq, 'Chercher un circuit…', v => { LIB.tq = v; LIB.trkpage = 0; LIB.site = null; drawTracks(); }), redraw: () => draw() },
  tab => { (tab === 'tracks' ? drawTracks : drawCars)(); return slot; });
  draw();
  hintsUi();
}
// fiche d'une voiture ou d'un circuit : l'essentiel, et la course perso deja reglee dessus
function libSheet(img, cls, title, rows, pre) {
  FX.play('select');
  const ov = h('div', { class: 'overlay', onclick: e => { if (e.target === ov) ov.remove(); } });
  ov.append(h('div', { class: 'modal lb-m' }, h('div', { class: 'row' }, h('h2', { class: 'grow' }, title), h('button', { class: 'icob', title: 'Fermer', onclick: () => ov.remove() }, icon('close', 18))),
    h('div', { class: 'lb-img ' + cls, style: { backgroundImage: 'url("' + img + '")' } }), h('div', { class: 'kv mt' }, rows.filter(r => r[1]).flatMap(([k, v]) => [h('b', null, k), h('span', null, v)])),
    h('div', { class: 'row mt2' }, h('button', { class: 'btn', onclick: () => ov.remove() }, 'Fermer'), h('div', { class: 'grow' }), h('button', { class: 'btn pri', onclick: () => { ov.remove(); persoWith(pre); } }, 'Course perso avec ' + (pre.car ? 'cette voiture' : 'ce circuit') + ' ▸'))));
  document.body.append(ov);
}
function libCar(c, cat) { libSheet(cpCarImg(c.id, c.skin), '', carName(c), [['Marque', c.brand], ['Année', c.years.join(', ')], ['Catégorie', (cat.families.find(f => f.id === c.fam) || {}).label], ['Livrées', String(c.liveries)], ['Dossier', c.id]], { car: c.id }); }
function libTrack(t) { libSheet(cpOutline(t), 'trk', t.name, [['Pays', t.country], ['Longueur', cpLen(t)], ['Stands', t.pitboxes && String(t.pitboxes)], ['Adversaires IA', t.ai ? 'Oui' : 'Non, ce tracé n\'a pas de trajectoire pour les IA'], ['Dossier', t.track + (t.layout ? ' / ' + t.layout : '')]], { track: t.track, layout: t.layout }); }

let STATS_TAB = 'bilan';
async function renderStats() {
  crumbs('Accueil', 'Statistiques');
  FX.setScene('options');
  const [st, rec] = await Promise.all([API.get('/v2/stats'), API.get('/v2/records'), catList()]);
  const cats = CATS.filter(c => st[c.id]).map(c => ({ id: c.id, name: c.name, color: c.color }));
  if (st.perso) cats.push({ id: 'perso', name: 'Course perso', color: '#9aa3b5' });
  const nameOf = id => (cats.find(c => c.id === id) || {}).name || '';
  const t = rec.totals, r = rec.records;
  const body = h('div', { class: 'mt' });
  const tabs = h('div', { class: 'tabs' });
  const best = x => [x ? String(x.n) : '—', x ? [nameOf(x.cat), x.where].filter(Boolean).join(' · ') : null];
  const draw = () => {
    tabs.replaceChildren(...[['bilan', 'Bilan'], ['rec', 'Records'], ['cir', 'Par circuit']].map(([k, l]) => h('div', { class: 'tab' + (STATS_TAB === k ? ' on' : ''), onclick: () => { STATS_TAB = k; draw(); } }, l)));
    if (STATS_TAB === 'cir') return body.replaceChildren(circuitTable(rec.circuits));
    if (STATS_TAB === 'rec') {
      const fav = rec.circuits.slice().sort((a, b) => b.wins - a.wins)[0];
      const cat = cats.slice().sort((a, b) => st[b.id].wins - st[a.id].wins)[0];
      return body.replaceChildren(h('div', { class: 'tiles' }, tile('Titres', String(rec.titles)), tile('Victoires d\'affilée', ...best(r.winRun)), tile('Podiums d\'affilée', ...best(r.podRun)), tile('Arrivées d\'affilée', ...best(r.finishRun))),
        h('div', { class: 'tiles mt' }, comebackTile(r.comeback), tile('Meilleurs tours en course', String(t.fastest), 'monoplaces'), tile('Circuit fétiche', fav && fav.wins ? fav.name : '—', fav && fav.wins ? fav.wins + ' victoire' + (fav.wins > 1 ? 's' : '') : null),
          tile('Catégorie favorite', cat && st[cat.id].wins ? cat.name : '—', cat && st[cat.id].wins ? st[cat.id].wins + ' victoire' + (st[cat.id].wins > 1 ? 's' : '') : null)));
    }
    body.replaceChildren(h('div', { class: 'tiles' }, tile('Courses', String(t.races)), tile('Victoires', String(t.wins)), tile('Podiums', String(t.podiums)), tile('Poles', String(t.poles)), tile('Titres', String(rec.titles)), tile('Abandons', String(t.dnf))),
      h('table', { class: 'tb mt2' }, h('tr', null, h('th', null, 'Catégorie'), ...['Courses', 'Victoires', 'Podiums', 'Poles', 'Titres', 'Abandons', 'Meilleur', '% podiums'].map(x => h('th', null, x))),
        cats.map(c => { const x = st[c.id]; return h('tr', null, h('td', null, h('span', { class: 'cdot', style: { background: c.color } }), h('b', null, c.name)), h('td', null, String(x.races)), h('td', null, String(x.wins)), h('td', null, String(x.podiums)), h('td', null, String(x.poles)), h('td', null, String(x.titles || 0)), h('td', null, String(x.dnf)),
          h('td', { class: 'pos' }, x.best ? 'P' + x.best : '—'), h('td', null, x.races ? Math.round(100 * x.podiums / x.races) + ' %' : '—')); })));
  };
  view(h('h1', null, 'Statistiques'),
    h('div', { class: 'sub' }, 'Toutes catégories et toutes saisons confondues. En endurance et en GT, les résultats comptent dans ta classe.'),
    cats.length ? [tabs, body] : emptyBox('Pas encore de statistiques', 'Victoires, podiums et poles apparaîtront ici après ta première course.', 'Lancer une course', '#/course-perso'),
    h('div', { class: 'footer-actions' }, h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Accueil')));
  if (cats.length) draw();
}
