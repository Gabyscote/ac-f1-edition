'use strict';
// Choix d'une ecurie, d'un pilote et d'une livree.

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
