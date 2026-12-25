'use strict';
// Categories : afficher, masquer, regles, contenu ; recherche de voitures et circuits.

// ------------------------------------------------------------------ packs de categories et regles par categorie
let ASKED_CATS = false;
// categorie d'une saison choisie dans un assistant (series:F2:voiture -> f2 ; saisons F1 -> f1)
function packCat(id) { const m = /^series:([A-Z0-9]+):/.exec(String(id || '')); return LEVEL_CAT[m ? m[1] : 'F1'] || 'f1'; }
// copie les regles de la categorie dans les reglages d'une nouvelle partie (modifiables ensuite dans le formulaire)
async function catRulesInto(st, cat) {
  let r = null;
  try { r = await API.get('/v2/rules?cat=' + encodeURIComponent(cat)); } catch (e) { return null; }
  for (const f of r.fields) {
    const v = r.values[f.key];
    if (v === undefined) continue;
    if (f.assist) st.assists = Object.assign({}, st.assists || {}, { [f.key]: v ? 1 : 0 });
    else st[f.key] = v;
  }
  if (cat !== 'f1') st.sprints = false;
  st.ruleCat = cat;
  return Object.assign({ name: catById(cat).name }, r);
}
function rulesNote(r, career) {
  if (!r) return null;
  return h('div', { class: 'rulenote', style: { '--cc': catColor(r.cat) } }, h('b', null, 'Règles ' + r.name + (r.custom ? ' (les tiennes)' : '')),
    h('span', null, career ? ' appliquées à ta première saison, puis celles de chaque catégorie quand tu montes. ' : ' déjà appliquées ci-dessous, tu peux encore les changer pour cette partie. '),
    h('a', { href: '#/categories', onclick: e => { e.preventDefault(); rulesModal(r.cat); } }, 'Modifier les règles de la catégorie'));
}
function ruleField(f, vals, redraw) {
  const set = v => { vals[f.key] = v; if (redraw) redraw(); };
  if (f.type === 'bool') return seg([[true, 'Oui'], [false, 'Non']], vals[f.key] === true, v => set(v === true || v === 'true'));
  if (f.type === 'num') return h('input', { type: 'number', min: f.min, max: f.max, value: vals[f.key], onchange: e => set(+e.target.value) });
  return selectEl(f.options, vals[f.key], set);
}
async function rulesModal(cat) {
  const C = catById(cat);
  const r = await API.get('/v2/rules?cat=' + encodeURIComponent(cat));
  const vals = Object.assign({}, r.values);
  const ov = h('div', { class: 'overlay', onclick: e => { if (e.target === ov) ov.remove(); } });
  const form = h('div', { class: 'rform' });
  const drawForm = () => form.replaceChildren(...r.fields.filter(f => !f.when || Object.keys(f.when).every(k => vals[k] === f.when[k]))
    .map(f => h('label', { class: 'f' + (vals[f.key] !== r.preset[f.key] ? ' chg' : '') }, f.label, ruleField(f, vals, r.fields.some(x => x.when && f.key in x.when) ? drawForm : null))));
  drawForm();
  const save = async reset => {
    const out = await API.post('/v2/rules', reset ? { cat, reset: true } : { cat, values: vals });
    Object.assign(r, out); Object.assign(vals, out.values); drawForm();
    toast(reset ? 'Règles ' + C.name + ' remises par défaut' : 'Règles ' + C.name + ' enregistrées', true);
    if (!reset) ov.remove();
  };
  ov.append(h('div', { class: 'modal rmodal', style: { '--cc': C.color } },
    h('div', { class: 'row' }, h('div', { class: 'grow' }, h('div', { class: 'gm-k' }, 'Règles de course'), h('h2', null, C.name)), h('button', { class: 'icob', title: 'Fermer', onclick: () => ov.remove() }, icon('close', 18))),
    h('div', { class: 'rcols' },
      h('div', { class: 'rinfo' }, h('h3', null, 'Le règlement'), h('div', { class: 'kv mt' }, r.info.map(([k, v]) => [h('b', null, k), h('span', null, v)]).flat()),
        h('p', { class: 'muted small mt' }, 'Ces règles sont reprises à chaque nouvelle partie ' + C.name + '. Tu peux toujours les changer partie par partie. La voiture de sécurité et la météo qui change restent à part.')),
      h('div', null, h('h3', null, 'Réglages de course'), form)),
    h('div', { class: 'row mt' }, h('button', { class: 'btn ghost', onclick: () => safe(() => save(true)) }, 'Revenir au réglage par défaut'), h('div', { class: 'grow' }),
      h('button', { class: 'btn', onclick: () => ov.remove() }, 'Annuler'), h('button', { class: 'btn pri', onclick: () => safe(() => save(false)) }, 'Enregistrer'))));
  document.body.append(ov);
}
// contenu du pack : voitures attendues, ce qui est installe, liens pour trouver le reste ; retrait / remise des voitures
async function packItemsModal(cat, onDone) {
  const C = catById(cat);
  const d = await API.get('/v2/packs/items?cat=' + encodeURIComponent(cat));
  const per = 9;
  let page = 0;
  const ov = h('div', { class: 'overlay', onclick: e => { if (e.target === ov) ov.remove(); } });
  const list = h('div', { class: 'pklist' });
  const pager = h('div', { class: 'row pkpager' });
  const pages = Math.max(1, Math.ceil(d.items.length / per));
  function draw() {
    list.replaceChildren(...d.items.slice(page * per, page * per + per).map(it => h('div', { class: 'pkit' + (it.ok ? ' ok' : it.part ? ' part' : '') },
      h('span', { class: 'st' }, it.ok ? '✓' : it.part ? '½' : '—'), h('div', { class: 'grow' }, h('b', null, it.label), h('div', { class: 'muted small', title: it.note || '' }, it.note || '')),
      !it.ok && it.link ? h('a', { class: 'btn sm', href: '#', onclick: e => { e.preventDefault(); API.post('/open-url', { url: it.link }).catch(() => window.open(it.link)); } }, 'Chercher ↗') : null)));
    pager.replaceChildren(...(pages > 1 ? [h('button', { class: 'btn sm', disabled: page === 0, onclick: () => { page--; draw(); } }, '‹'), h('span', { class: 'muted' }, (page + 1) + ' / ' + pages), h('button', { class: 'btn sm', disabled: page >= pages - 1, onclick: () => { page++; draw(); } }, '›')] : []));
  }
  draw();
  const act = async (url, msg) => {
    const r = await API.post(url, { cat });
    ov.remove(); toast(msg(r), true); catList(true); if (onDone) onDone();
  };
  ov.append(h('div', { class: 'modal rmodal', style: { '--cc': C.color } },
    h('div', { class: 'row' }, h('div', { class: 'grow' }, h('div', { class: 'gm-k' }, 'Voitures du pack'), h('h2', null, C.name)), h('button', { class: 'icob', title: 'Fermer', onclick: () => ov.remove() }, icon('close', 18))),
    h('p', { class: 'muted small' }, cat === 'endurance' || cat === 'gt' ? 'Toutes les voitures d\'endurance reconnues sur ton PC, rangées par classe d\'après leur nom et leurs tags.'
      : 'Les voitures que le launcher sait utiliser pour cette catégorie. Les mods ne peuvent pas être téléchargés automatiquement : « Chercher » ouvre une recherche, puis glisse le zip dans Content Manager.'),
    list, pager,
    h('div', { class: 'row mt' },
      d.removed.length ? h('button', { class: 'btn pri', onclick: () => safe(() => act('/v2/packs/restore', r => r.back + ' voiture' + (r.back > 1 ? 's' : '') + ' remise' + (r.back > 1 ? 's' : '') + ' dans le jeu')) }, 'Remettre les ' + d.removed.length + ' voitures retirées') : null,
      cat !== 'f1' && d.cars.length ? h('button', { class: 'btn ghost', title: 'Déplacées dans content\\_ac_paddock_retirees\\cars : rien n\'est effacé, « Remettre » les replace.', onclick: () => {
        if (confirm('Retirer les ' + d.cars.length + ' voitures ' + C.name + ' du jeu ?\n\nElles sont déplacées dans content\\_ac_paddock_retirees\\cars (rien n\'est effacé) et la catégorie est masquée. Les voitures utilisées par une autre catégorie affichée restent en place.'))
          safe(() => act('/v2/packs/remove', r => r.moved + ' voiture' + (r.moved > 1 ? 's' : '') + ' retirée' + (r.moved > 1 ? 's' : '') + (r.kept ? ' · ' + r.kept + ' gardée' + (r.kept > 1 ? 's' : '') + ' (autre catégorie)' : '')));
      } }, 'Retirer ces voitures du jeu') : null,
      h('div', { class: 'grow' }), h('button', { class: 'btn', onclick: () => ov.remove() }, 'Fermer'))));
  document.body.append(ov);
}
function packStatus(c) {
  if (c.enabled) return ['on', 'Affichée'];
  if (c.available) return ['det', 'Détectée · masquée'];
  if (c.removed) return ['off', 'Voitures retirées'];
  return ['off', 'Pas installée'];
}
async function renderPacks() {
  crumbs('Accueil', 'Catégories');
  FX.setScene('options');
  const d = await API.get('/v2/packs');
  const toggle = async (c, on) => {
    await API.post('/v2/packs/enabled', { enabled: { [c.id]: on } });
    await catList(true); FX.play('select'); renderPacks();
  };
  view(h('h1', null, 'Catégories'),
    h('div', { class: 'sub' }, 'Le launcher regarde les voitures installées et reconnaît les catégories jouables. Affiche seulement celles que tu utilises, règle leurs règles de course, ou retire leurs voitures du jeu.'),
    h('div', { class: 'pkgrid' }, d.cats.map((c, i) => {
      const [k, label] = packStatus(c);
      return h('div', { class: 'pkcard ' + k, style: { '--cc': c.color, animationDelay: (0.03 * i) + 's' } },
        h('i', { class: 'band' }),
        h('div', { class: 'pkt' }, h('div', { class: 'nm' }, c.name), h('span', { class: 'pst ' + k }, label)),
        h('div', { class: 'pkn' }, h('b', null, c.cars), ' voiture' + (c.cars > 1 ? 's' : '') + ' reconnue' + (c.cars > 1 ? 's' : '')),
        h('div', { class: 'muted small' }, c.id === 'endurance' || c.id === 'gt' ? (c.have + ' modèle' + (c.have > 1 ? 's' : '') + ' installé' + (c.have > 1 ? 's' : '')) : (c.have + ' / ' + c.total + (c.id === 'f1' ? ' saisons et voitures' : ' voitures du pack'))),
        h('div', { class: 'muted small' }, 'Règles : ' + (c.rulesCustom ? 'les tiennes' : 'réglage par défaut')),
        h('div', { class: 'pkb' },
          c.enabled ? h('button', { class: 'btn sm', onclick: () => safe(() => toggle(c, false)) }, 'Masquer')
            : h('button', { class: 'btn sm pri', disabled: !c.available, title: c.available ? '' : 'Installe d\'abord une voiture de cette catégorie', onclick: () => safe(() => toggle(c, true)) }, 'Afficher'),
          h('button', { class: 'btn sm', onclick: () => safe(() => rulesModal(c.id)) }, 'Règles'),
          h('button', { class: 'btn sm', onclick: () => safe(() => packItemsModal(c.id, renderPacks)) }, 'Voitures')));
    })),
    h('div', { class: 'footer-actions' }, h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Accueil'), h('button', { class: 'btn pri', onclick: () => go('#/trouver') }, 'Trouver des saisons et des voitures ▸')));
  hintsUi();
}
// « Trouver » : saisons, categories et voitures connues (installees ou non), tri par voitures recommandees
const FIND = { q: '', cat: '', sort: 'reco', page: 0, src: 'launcher' };
// source de la recherche : ce que le launcher connait, ou les canaux Telegram de l'utilisateur (telegram.js)
const findSrc = () => seg([['launcher', 'Launcher'], ['tg', 'Telegram']], FIND.src, v => { FIND.src = v; FX.play('tab'); safe(() => renderFinder()); });
async function renderFinder(q0) {
  if (FIND.src === 'tg') { if (q0) { TGF.q = q0; TGF.page = 0; } return renderTgFinder(findSrc()); }
  crumbs('Accueil', 'Catégories', 'Trouver');
  FX.setScene('showroom');
  if (q0) { FIND.q = q0; FIND.page = 0; }
  const input = h('input', { type: 'search', class: 'fdq', placeholder: 'Ex. : F1 2005, F2, IndyCar, hypercar, Ferrari 2010…', value: FIND.q });
  const chips = h('div', { class: 'chips fdcats' });
  const sorts = h('div');
  const res = h('div', { class: 'fdres' });
  const info = h('div', { class: 'muted small' });
  let T = null, seq = 0;
  async function load() {
    const my = ++seq;
    const per = window.innerHeight < 820 ? 8 : 12;
    const r = await API.get('/v2/packs/find?q=' + encodeURIComponent(FIND.q) + '&cat=' + FIND.cat + '&sort=' + FIND.sort + '&page=' + FIND.page + '&per=' + per);
    if (my !== seq) return;
    chips.replaceChildren(...[['', 'Tout']].concat(CATS.map(c => [c.id, TAB_NAME[c.short] || c.short])).map(([id, l]) => h('button', { class: 'chip' + ((FIND.cat || '') === id || (!FIND.cat && r.cat === id && id) ? ' on' : ''), style: id ? { '--cc': catColor(id) } : null,
      onclick: () => { FIND.cat = FIND.cat === id ? '' : id; FIND.page = 0; FX.play('tab'); load(); } }, l)));
    sorts.replaceChildren(seg([['reco', 'Recommandées'], ['year', 'Plus récentes'], ['installed', 'Installées'], ['missing', 'À installer']], FIND.sort, v => { FIND.sort = v; FIND.page = 0; load(); }));
    info.replaceChildren(r.total + ' résultat' + (r.total > 1 ? 's' : '') + (r.catName ? ' en ' + r.catName : '') + (r.year ? ' · ' + r.year : '') + ' · « Recommandées » : studios connus pour la qualité de leurs voitures (RSS, VRC, Kunos), puis ce qui est déjà installé.');
    const card = it => {
      const done = it.total ? it.have >= it.total : it.have > 0;
      const stTxt = it.kind === 'class' ? (it.have ? it.have + ' installée' + (it.have > 1 ? 's' : '') : 'aucune installée') : done ? 'Installée' : it.total > 1 && it.have ? it.have + ' / ' + it.total + ' installées' : 'Pas installée';
      return h('div', { class: 'fdcard' + (done ? ' ok' : ''), style: { '--cc': it.color || '#777' } }, h('i', { class: 'band' }),
        h('div', { class: 'fdtop' }, h('span', { class: 'fdk' }, it.kind === 'season' ? 'Saison' : it.kind === 'class' ? 'Classe' : 'Voiture'), h('span', { class: 'fdcat' }, it.catName || ''), it.reco ? h('span', { class: 'fdreco', title: 'Studio reconnu pour la qualité de ses voitures' }, '★ Recommandée') : null),
        h('div', { class: 'fdt', title: it.title }, it.title),
        h('div', { class: 'muted small' }, [it.year, it.studio].filter(Boolean).join(' · ')),
        h('div', { class: 'muted small fdsub', title: it.sub || '' }, it.sub || ''),
        h('div', { class: 'fdb' }, h('span', { class: 'fdst' + (done ? ' ok' : '') }, (done ? '✓ ' : '') + stTxt), h('div', { class: 'grow' }),
          !done && it.link ? h('a', { class: 'btn sm', href: '#', onclick: e => { e.preventDefault(); API.post('/open-url', { url: it.link }).catch(() => window.open(it.link)); } }, 'Chercher ↗') : null,
          !done && it.kind !== 'class' ? h('button', { class: 'btn sm', title: 'Chercher dans mes canaux Telegram', onclick: () => { FIND.src = 'tg'; TGF.q = it.title + (it.kind === 'season' && it.year && !String(it.title).includes(it.year) ? ' ' + it.year : ''); TGF.page = 0; safe(() => renderFinder()); } }, 'Telegram') : null,
          it.catAvailable && !it.catEnabled ? h('button', { class: 'btn sm pri', onclick: () => safe(async () => { await API.post('/v2/packs/enabled', { enabled: { [it.cat]: true } }); await catList(true); toast(it.catName + ' affichée sur l\'accueil', true); load(); }) }, 'Afficher ' + (CATS.find(c => c.id === it.cat) || {}).short) : null,
          h('button', { class: 'btn sm', title: 'Règles de course de la catégorie', onclick: () => safe(() => rulesModal(it.cat)) }, 'Règles')));
    };
    res.replaceChildren(r.items.length ? h('div', { class: 'fdgrid' }, r.items.map(card)) : h('div', { class: 'empty' }, 'Rien de connu pour « ' + FIND.q + ' » dans le launcher.'),
      h('div', { class: 'row pkpager' },
        r.pages > 1 ? [h('button', { class: 'btn sm', disabled: r.page === 0, onclick: () => { FIND.page--; load(); } }, '‹'), h('span', { class: 'muted' }, (r.page + 1) + ' / ' + r.pages), h('button', { class: 'btn sm', disabled: r.page >= r.pages - 1, onclick: () => { FIND.page++; load(); } }, '›')] : null,
        r.web ? h('a', { class: 'btn sm ghost', href: '#', onclick: e => { e.preventDefault(); API.post('/open-url', { url: r.web }).catch(() => window.open(r.web)); } }, 'Chercher « ' + FIND.q + ' » sur Internet ↗') : null));
  }
  input.addEventListener('input', () => { FIND.q = input.value; FIND.page = 0; clearTimeout(T); T = setTimeout(() => safe(load), 250); });
  await catList();
  view(h('h1', null, 'Trouver'),
    h('div', { class: 'sub' }, 'Saisons, catégories et voitures que le launcher sait utiliser, installées ou non. « Telegram » cherche le mod dans tes canaux et l\'installe pour toi ; « Chercher » ouvre une recherche sur Internet.'),
    h('div', { class: 'row fdbar' }, findSrc(), input, sorts), chips, info, res,
    h('div', { class: 'footer-actions' }, h('button', { class: 'btn ghost', onclick: () => go('#/categories') }, '◂ Catégories')));
  await load();
  input.focus();
  hintsUi();
}
// premiere fois (ou nouvelles voitures) : quelles categories afficher ?
async function askCatsModal(tries) {
  // une autre fenetre est ouverte (verification de l'installation…) : on attend qu'elle se ferme
  if (document.querySelector('.overlay')) { if ((location.hash || '#/') === '#/' && (tries || 0) < 200) setTimeout(() => safe(() => askCatsModal((tries || 0) + 1)), 1500); return; }
  if ((location.hash || '#/') !== '#/') { ASKED_CATS = false; return; }
  const d = await API.get('/v2/packs');
  const ask = d.cats.filter(c => c.ask);
  if (!ask.length) return;
  const pick = Object.fromEntries(ask.map(c => [c.id, true]));
  const ov = h('div', { class: 'overlay' });
  ov.append(h('div', { class: 'modal rmodal askcats' },
    h('div', { class: 'gm-k' }, 'Contenu reconnu'), h('h2', null, ask.length > 1 ? 'Nouvelles catégories détectées' : 'Nouvelle catégorie détectée'),
    h('p', { class: 'muted' }, 'Des voitures de ces catégories sont installées. Coche celles que tu veux voir sur l\'accueil, avec leurs règles de course. Tu pourras changer d\'avis dans Catégories et règles.'),
    h('div', { class: 'askgrid' }, ask.map(c => h('label', { class: 'askc', style: { '--cc': c.color } }, h('input', { type: 'checkbox', checked: true, onchange: e => { pick[c.id] = e.target.checked; } }),
      h('span', { class: 'grow' }, h('b', null, c.name), h('span', { class: 'muted small' }, ' · ' + c.cars + ' voiture' + (c.cars > 1 ? 's' : '')))))),
    h('div', { class: 'row mt' }, h('div', { class: 'grow' }),
      h('button', { class: 'btn pri', onclick: () => safe(async () => {
        const all = Object.assign({}, pick);
        if (!d.cats.some(c => (c.enabled && !c.ask) || all[c.id])) { toast('Garde au moins une catégorie'); return; }
        await API.post('/v2/packs/enabled', { enabled: all }); ov.remove(); await catList(true); renderHome();
      }) }, 'Valider'))));
  document.body.append(ov);
}
