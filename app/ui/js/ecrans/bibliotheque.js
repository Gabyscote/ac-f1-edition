'use strict';
// Bibliotheque et statistiques.

// ------------------------------------------------------------------ bibliotheque et statistiques
const LIB = { tab: 'cars', cat: null, q: '', page: 0, tf: 'all', tq: '', tpage: 0 };
async function renderLibrary() {
  crumbs('Accueil', 'Bibliothèque');
  FX.setScene('showroom');
  const lib = await API.get('/v2/library');
  const G = (lib.groups || []).filter(g => (lib.cars[g.id] || []).length);
  if (!G.some(g => g.id === LIB.cat)) LIB.cat = (G.find(g => g.id === homeCat()) || G[0] || {}).id;
  const tracks = lib.tracks.flatMap(t => t.layouts.map(L => Object.assign({ track: t.id }, L))).sort((a, b) => String(a.name).localeCompare(String(b.name)));
  const slot = h('div', { class: 'fp-slot' });
  const drawCars = () => {
    const n = cpNorm(LIB.q), color = (G.find(g => g.id === LIB.cat) || {}).color;
    // une recherche porte sur toutes les voitures, sinon on montre la categorie choisie
    const list = n ? G.flatMap(g => lib.cars[g.id]).filter(c => cpNorm(c.name + ' ' + c.car + ' ' + (c.brand || '')).includes(n)) : (lib.cars[LIB.cat] || []);
    slot.replaceChildren(cpChips(G.map(g => [g.id, g.name, g.color, lib.cars[g.id].length]), n ? null : LIB.cat, id => { LIB.cat = id; LIB.q = ''; LIB.page = 0; draw(); }),
      cpPaged(list, c => h('div', { class: 'cp-card', tabindex: 0, onclick: () => libCar(c) }, h('div', { class: 'cp-img', style: { backgroundImage: 'url("' + (c.preview || '') + '")' } }), h('div', { class: 'cp-ti', title: c.name }, c.name),
        h('div', { class: 'muted small' }, [c.year, c.enduClass && ECLS[c.enduClass].label, c.liveries + ' livrée' + (c.liveries > 1 ? 's' : '')].filter(Boolean).join(' · ')), h('span', { class: 'cp-bar', style: { background: c.enduClass ? ECLS[c.enduClass].color : n ? '' : color } })),
      { state: LIB, key: 'page', w: 240, h: 190, count: x => x + ' voiture' + (x > 1 ? 's' : ''), empty: 'Aucune voiture ne correspond à ta recherche.' }));
  };
  const drawTracks = () => {
    const n = cpNorm(LIB.tq);
    const list = tracks.filter(t => (LIB.tf === 'all' || (LIB.tf === 'ai') === t.ai) && (!n || cpNorm(t.name + ' ' + t.track + ' ' + (t.country || '')).includes(n)));
    slot.replaceChildren(cpChips([['all', 'Tous', null, tracks.length], ['ai', 'Avec IA', null, tracks.filter(t => t.ai).length], ['noai', 'Sans IA', null, tracks.filter(t => !t.ai).length]], LIB.tf, id => { LIB.tf = id; LIB.tpage = 0; draw(); }),
      cpPaged(list, t => h('div', { class: 'cp-card', tabindex: 0, title: t.name, onclick: () => libTrack(t) }, h('div', { class: 'cp-img trk', style: { backgroundImage: 'url("' + cpOutline(t) + '")' } }), h('div', { class: 'cp-ti' }, t.name),
        h('div', { class: 'muted small' }, [t.country, cpLen(t), t.pitboxes ? t.pitboxes + ' stands' : ''].filter(Boolean).join(' · ')), t.ai ? null : h('span', { class: 'cp-badge' }, 'SANS IA')),
      { state: LIB, key: 'tpage', w: 220, h: 170, count: x => x + ' tracé' + (x > 1 ? 's' : ''), empty: 'Aucun circuit ne correspond à ta recherche.' }));
  };
  const draw = () => fullPage({ title: 'Bibliothèque', sub: 'Tout ce qui est installé dans Assetto Corsa. Choisis une voiture ou un circuit pour lancer une course avec.', st: LIB,
    tabs: [['cars', 'Voitures · ' + lib.counts.cars], ['tracks', 'Circuits · ' + lib.counts.tracks]],
    tools: LIB.tab === 'cars' ? cpSearch(LIB.q, 'Chercher parmi toutes les voitures…', v => { LIB.q = v; LIB.page = 0; drawCars(); }) : cpSearch(LIB.tq, 'Chercher un circuit…', v => { LIB.tq = v; LIB.tpage = 0; drawTracks(); }), redraw: () => draw() },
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
function libCar(c) { libSheet(c.preview || '', '', c.name, [['Marque', c.brand], ['Année', c.year], ['Classe', c.enduClass && ECLS[c.enduClass].label], ['Livrées', String(c.liveries)], ['Dossier', c.car]], { car: c.car }); }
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
