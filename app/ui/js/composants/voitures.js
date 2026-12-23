'use strict';
// Choix d'une voiture : la categorie, puis l'annee, la marque ou la serie, puis le modele (sa livree se choisit ensuite).
// Le rangement est celui du showroom (lib/categories/rangement.js) : fam, series, brand, years et team sur chaque voiture du catalogue.

const CAR_BY = { cat: 'Par catégorie', year: 'Par année', brand: 'Par marque', series: 'Par série', all: 'Tout voir' };
const CAR_DIRECT = 12; // jusque-la tout tient sur un ecran : pas de regroupement
const CAR_NO_YEAR = 'Année inconnue';
const carCount = n => n + ' voiture' + (n > 1 ? 's' : '');
const carLiv = c => c.liveries + ' livrée' + (c.liveries > 1 ? 's' : '');
const carName = c => String(c.name || '').replace(/_/g, ' ');

// recherche : tous les mots, dans n'importe quel ordre
function carFind(cars, q) {
  const words = cpNorm(q).split(/\s+/).filter(Boolean);
  return words.length ? cars.filter(c => { const hay = cpNorm([carName(c), c.brand, c.team, c.id, (c.years || []).join(' ')].join(' ')); return words.every(w => hay.includes(w)); }) : cars;
}
const carsOf = (cat, fam) => fam ? cat.cars.filter(c => c.fam === fam) : cat.cars;
// facons de regrouper une categorie, la meilleure en premier. L'annee n'est proposee que si on la connait pour la plupart des voitures
function carAxes(cat, fam) {
  const cars = carsOf(cat, fam), F = cat.families.find(f => f.id === fam);
  if (fam && cars.length <= CAR_DIRECT) return ['all'];
  const year = cars.filter(c => c.years.length).length >= cars.length * 0.6, series = F && F.groups.length > 1;
  if (!fam) return ['cat', 'brand'].concat(year ? 'year' : [], 'all');
  const out = [year ? 'year' : '', 'brand', series ? 'series' : '', 'all'].filter(Boolean);
  const first = fam === 'f1' && year ? 'year' : series && fam !== 'road' ? 'series' : 'brand';
  return [first].concat(out.filter(x => x !== first));
}
// voitures -> tuiles { id, label, color, list }
function carTiles(cat, fam, by) {
  const cars = carsOf(cat, fam), F = cat.families.find(f => f.id === fam), m = new Map();
  const put = (k, c) => { if (!m.has(k)) m.set(k, []); m.get(k).push(c); };
  for (const c of cars) if (by === 'year') (c.years.length ? c.years : [CAR_NO_YEAR]).forEach(y => put(String(y), c)); else put(by === 'cat' ? c.fam : by === 'series' ? c.series : c.brand, c);
  const defs = by === 'cat' ? cat.families : by === 'series' ? F.groups : null;
  if (defs) return defs.filter(d => m.has(d.id)).map(d => ({ id: d.id, label: d.label, color: d.color, list: carSort(m.get(d.id), by) }));
  const last = k => k === CAR_NO_YEAR || k === 'Autres';
  return [...m].map(([k, list]) => ({ id: k, label: k, list: carSort(list, by) }))
    .sort((a, b) => last(a.id) - last(b.id) || (by === 'year' ? b.id - a.id : a.label.localeCompare(b.label, 'fr')));
}
// une saison : l'ordre du championnat, les variantes d'une ecurie a cote d'elle ; une marque : la plus recente d'abord
function carSort(list, by) {
  const rank = {}, yr = c => c.years[0] || 0, nm = (a, b) => a.brand.localeCompare(b.brand, 'fr') || carName(a).localeCompare(carName(b), 'fr');
  for (const c of list) if (c.rank != null) rank[c.brand] = Math.min(c.rank, rank[c.brand] == null ? 99 : rank[c.brand]);
  const rk = c => rank[c.brand] == null ? 99 : rank[c.brand];
  return list.slice().sort((a, b) => by === 'year' ? rk(a) - rk(b) || a.brand.localeCompare(b.brand, 'fr') || !a.team - !b.team || nm(a, b) : by === 'brand' ? yr(b) - yr(a) || nm(a, b) : nm(a, b));
}

function cpRefocus(sel) { setTimeout(() => { const i = document.querySelector(sel); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 0); }

// Ecran de choix complet. o : { cat, st (garde fam, by, open, q, page, tpage), draw, on(c) : voiture choisie, img(c), pick(c) }
function carBrowser(o) {
  const { cat, st, draw } = o, on = o.on || (() => false), img = o.img || (c => cpCarImg(c.id, c.skin));
  st.by = st.by || {};
  if (st.fam && !cat.families.some(f => f.id === st.fam)) st.fam = '';
  const fam = st.fam || '', F = cat.families.find(f => f.id === fam), axes = carAxes(cat, fam);
  const by = axes.includes(st.by[fam]) ? st.by[fam] : axes[0];
  const found = String(st.q || '').trim() ? carFind(cat.cars, st.q) : null;
  const tiles = found || by === 'all' ? [] : carTiles(cat, fam, by);
  const open = tiles.find(t => t.id === st.open);
  if (!open) st.open = null;
  const colorOf = c => (cat.families.find(f => f.id === c.fam) || {}).color;
  const card = c => {
    // une ecurie s'appelle par son nom, sauf quand on a deja ouvert la marque : toutes les cartes diraient « Ferrari »
    const team = by === 'brand' && open ? '' : c.team, same = open && by === 'brand' || cpNorm(carName(c)).includes(cpNorm(c.brand)), y = !(open && by === 'year') && c.years[0];
    return h('div', { class: 'cp-card' + (on(c) ? ' sel' : ''), tabindex: 0, title: carName(c), onclick: () => o.pick(c) },
      h('div', { class: 'cp-img', style: { backgroundImage: 'url("' + img(c) + '")' } }),
      h('div', { class: 'cp-ti' }, team || carName(c)),
      h('div', { class: 'muted small' }, [team ? carName(c) : same ? '' : c.brand, carLiv(c)].filter(Boolean).join(' · ')),
      y ? h('span', { class: 'cp-badge trk-n' }, String(y)) : null,
      h('i', { class: 'cp-bar', style: { background: colorOf(c) } }));
  };
  const cars = (list, empty) => cpPaged(list, card, { state: st, key: 'page', w: 170, h: 124, grow: list.length <= 6, count: carCount, empty });
  if (open) return [
    h('div', { class: 'cp-tools' }, h('button', { class: 'btn ghost', onclick: () => { st.open = null; draw(); } }, by === 'year' ? '◂ Autre année' : by === 'brand' ? '◂ Autre marque' : '◂ Autre série'),
      h('div', { class: 'grow' }, h('h2', { style: { margin: 0 } }, [F && F.label, open.label].filter(Boolean).join(' · ')), h('div', { class: 'muted small' }, 'Choisis ton modèle'))),
    cars(open.list)];
  // photo d'une categorie ou d'une serie : sa voiture la plus fournie en livrees
  const cover = t => t.list.find(on) || (by === 'cat' || by === 'series' ? t.list.reduce((a, c) => c.liveries > a.liveries ? c : a) : t.list[0]);
  const tile = t => h('div', { class: 'cp-card cv-tile' + (t.list.some(on) ? ' sel' : ''), tabindex: 0, onclick: () => { FX.play('select'); st.page = 0; if (by === 'cat') { st.fam = t.id; st.tpage = 0; } else st.open = t.id; draw(); } },
    h('div', { class: 'cp-img', style: { backgroundImage: 'url("' + img(cover(t)) + '")' } }),
    h('div', { class: 'cv-in' }, h('b', { class: 'cv-t' + (t.label.length > 11 ? ' xl' : t.label.length > 6 ? ' long' : '') }, t.label), h('span', { class: 'muted small' }, carCount(t.list.length))),
    h('i', { class: 'cp-bar', style: { background: t.color || (F || {}).color || 'transparent' } }));
  return [
    h('div', { class: 'cp-tools' }, cpSearch(st.q || '', 'Rechercher parmi toutes les voitures (nom, marque, année)…', v => { st.q = v; st.page = 0; draw(); cpRefocus('.cp-q'); }),
      !found && axes.length > 1 ? seg(axes.map(a => [a, a === 'series' && fam === 'classic' ? 'Par époque' : CAR_BY[a]]), by, v => { FX.play('tab'); st.by[fam] = v; st.page = st.tpage = 0; draw(); }) : null),
    cpChips([['', 'Toutes', null, cat.cars.length]].concat(cat.families.map(f => [f.id, f.label, f.color, f.cars])), found ? null : fam, id => { st.fam = id; st.q = ''; st.page = st.tpage = 0; draw(); }),
    tiles.length ? cpPaged(tiles, tile, { state: st, key: 'tpage', w: 170, h: 72, grow: true, count: n => carCount(carsOf(cat, fam).length) })
      : cars(found || carSort(carsOf(cat, fam), 'brand'), 'Aucune voiture ne correspond à ta recherche.')];
}

// filtres du plateau a la carte (Course perso, Multijoueur) : categorie, marque, annee, recherche. st : { mq, mixFam, mixBrand, mixYear }
function mixCars(cat, st, skip) {
  return carFind(carsOf(cat, st.mixFam), st.mq).filter(c => (skip === 'brand' || !st.mixBrand || c.brand === st.mixBrand) && (skip === 'year' || !st.mixYear || c.years.includes(+st.mixYear)));
}
function mixPicks(cat, st, draw) {
  const count = (list, keys) => { const m = new Map(); for (const c of list) for (const k of keys(c)) m.set(k, (m.get(k) || 0) + 1); return [...m]; };
  const opts = (all, list, cur) => [['', all]].concat((cur && !list.some(x => String(x[0]) === String(cur)) ? [[cur, 0]] : []).concat(list).map(([k, n]) => [String(k), k + ' (' + n + ')']));
  const pick = (key, list) => selectEl(list, st[key] || '', v => { st[key] = v; if (key === 'mixFam') st.mixBrand = st.mixYear = ''; st.mpage = 0; draw(); });
  return h('div', { class: 'cv-picks' },
    pick('mixFam', [['', 'Toutes catégories']].concat(cat.families.map(f => [f.id, f.label + ' (' + f.cars + ')']))),
    pick('mixBrand', opts('Toutes marques', count(mixCars(cat, st, 'brand'), c => [c.brand]).sort((a, b) => a[0].localeCompare(b[0], 'fr')), st.mixBrand)),
    pick('mixYear', opts('Toutes années', count(mixCars(cat, st, 'year'), c => c.years).sort((a, b) => b[0] - a[0]), st.mixYear)));
}
