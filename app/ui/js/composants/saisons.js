'use strict';
// Choix d'une saison : categorie, annee, voitures.

// ------------------------------------------------------------------ choix de saison
// Autres championnats (F4, F3, F2, Super Formula, IndyCar, Formula E) : une carte par voiture installee
function seriesYears(v) { return v.until ? (v.until > v.year ? v.year + '–' + v.until : String(v.year)) : 'depuis ' + v.year; }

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
