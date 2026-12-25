'use strict';
// Championnat sur mesure : liste, creation (meme parcours que Course perso, avec plusieurs circuits et un bareme), page d'un championnat.
const SM = { page: 0, mpage: 0, cpage: 0 };
const smUrl = id => '#/sur-mesure/' + encodeURIComponent(id);

async function renderSurMesure() {
  crumbs('Accueil', 'Championnat sur mesure');
  FX.setScene('grand_prix');
  const L = (await API.get('/v2/sur-mesure')).list;
  fullPage({ title: 'Championnat sur mesure', sub: 'Les voitures que tu veux, les circuits que tu veux, ton barème.', actions: () => [h('button', { class: 'btn pri', onclick: () => go('#/sur-mesure/nouveau') }, 'Créer un championnat ▸')] },
    L.length ? cpPaged(L, c => h('div', { class: 'cp-card', tabindex: 0, onclick: () => go(smUrl(c.id)) }, h('div', { class: 'cp-img', style: { backgroundImage: 'url("' + cpCarImg(c.car, c.skin) + '")' } }), h('div', { class: 'cp-ti' }, c.name),
      h('div', { class: 'muted small' }, c.fini ? 'Terminé · champion : ' + c.champion : 'Manche ' + (c.faites + 1) + ' sur ' + c.manches + (c.faites ? ' · ' + rang(c.pos) + ', ' + c.pts + ' points' : ''))), { state: SM, key: 'page', w: 320, h: 230, grow: true })
      : emptyBox('Pas encore de championnat', 'Choisis ta voiture, tes adversaires et tes circuits. Les mêmes pilotes te suivent toute la saison.', 'Créer un championnat', '#/sur-mesure/nouveau'));
}

async function renderSurMesureHub(id, fini) {
  const [C, P] = await Promise.all([API.get('/v2/sur-mesure?id=' + encodeURIComponent(id)), API.get('/v2/perso')]);
  crumbs('Accueil', 'Championnat sur mesure', C.name);
  FX.setScene('grand_prix');
  const n = C.suivante, r = n == null ? null : C.rounds[n], se = C.sessions || {};
  const redo = p => safe(async () => { await API.post('/v2/sur-mesure/' + p, { id }); FX.play('ok'); renderSurMesureHub(id); });
  const gagnant = k => { const x = C.resultats[k]; return x ? (x.rows.find(y => !y.dnf) || {}).name : ''; };
  const moi = k => { const x = C.resultats[k], m = x && x.rows.find(y => y.isPlayer); return m ? (m.dnf ? 'Abandon' : 'Toi : ' + rang(m.pos)) + (x.simulee ? ' (simulée)' : '') : ''; };
  const classement = cpPaged(C.classement, t => h('div', { class: 'cp-mrow' + (t.isPlayer ? ' me' : '') }, h('b', { class: 'cp-n' }, String(t.pos)), h('span', { class: 'grow' }, h('b', null, t.name), h('span', { class: 'muted small' }, ' · ' + t.carName)), t.wins ? h('span', { class: 'muted small' }, t.wins + ' victoire' + (t.wins > 1 ? 's' : '')) : null, h('b', null, t.pts + ' pts')), { state: SM, key: 'cpage', w: 900, h: 42, cls: 'rows' });
  const manches = cpPaged(C.rounds.map((x, k) => Object.assign({ k }, x)), x => h('div', { class: 'cp-mrow' + (x.k === n ? ' me' : '') }, h('b', { class: 'cp-n' }, String(x.k + 1)), h('span', { class: 'grow' }, x.name), h('span', { class: 'muted small' }, x.k === n ? 'Prochaine' : [gagnant(x.k), moi(x.k)].filter(Boolean).join(' · '))), { state: SM, key: 'mpage', w: 900, h: 42, cls: 'rows' });
  view(h('div', { class: 'cp' }, h('div', { class: 'cp-head' }, h('h1', null, C.name)),
    h('div', { class: 'cp-body' }, h('section', { class: 'cp-main sm-2' }, h('div', { class: 'cp-panel' }, h('h3', null, 'CLASSEMENT'), classement), h('div', { class: 'cp-panel' }, h('h3', null, 'MANCHES'), manches)),
      h('aside', { class: 'cp-recap' }, r ? [h('img', { class: 'def-out', src: cpOutline(r), onerror: 'this.style.visibility="hidden"' }), h('div', { class: 'cp-rc-k' }, 'MANCHE ' + (n + 1) + ' SUR ' + C.manches), h('h2', { style: { margin: 0 } }, r.name),
        h('div', { class: 'muted' }, [r.km ? String(r.km).replace('.', ',') + ' km' : '', C.classement.length + ' voitures', se.raceMode === 'time' ? se.minutes + ' min' : (se.laps || 10) + ' tours'].filter(Boolean).join(' · ')),
        r.installe ? null : h('div', { class: 'cp-warn' }, 'Ce circuit n\'est plus installé. Simule la manche pour continuer.'),
        h('button', { class: 'btn', onclick: () => { if (confirm('Simuler cette manche ? Tu ne pourras plus la courir.')) redo('simulate'); } }, 'Simuler la manche'),
        h('button', { class: 'btn pri big cp-go', disabled: !r.installe, onclick: () => safe(() => smLance(id)) }, 'Lancer la course ▸')]
        : [h('div', { class: 'cp-rc-k' }, 'CHAMPIONNAT TERMINÉ'), h('h2', { style: { margin: 0 } }, C.classement[0].isPlayer ? 'Tu es champion !' : C.classement[0].name + ', champion'), h('div', { class: 'muted' }, 'Tu finis ' + rang(C.pos) + ' avec ' + C.pts + ' points.'),
          h('button', { class: 'btn pri big cp-go', onclick: () => go('#/sur-mesure/nouveau') }, 'Nouveau championnat ▸')])),
    h('div', { class: 'footer-actions' }, h('button', { class: 'btn ghost', onclick: () => go('#/sur-mesure') }, '◂ Mes championnats'), h('div', { class: 'grow' }),
      h('button', { class: 'btn ghost', onclick: () => { if (confirm('Supprimer « ' + C.name + ' » ?')) safe(async () => { await API.post('/v2/sur-mesure/delete', { id }); go('#/sur-mesure'); }); } }, 'Supprimer'))));
  hintsUi();
  if (P.pending && !fini) cpOverlay();
}
async function smLance(id) { await cpAttente(() => API.post('/v2/sur-mesure/launch', { id })); }

// apres une manche : podium, classement avec les points gagnes, moments forts, puis la manche suivante
function finSurMesure(st, C) {
  const rows = st.results.rows, me = rows.find(r => r.isPlayer), n = C.suivante, r = n == null ? null : C.rounds[n];
  const std = C.classement.map(t => ({ id: t.isPlayer ? 'player' : t.name, name: t.name, teamName: t.carName, points: t.pts }));
  // classement d'avant : les points de cette manche en moins
  const avant = C.resultats.length > 1 ? C.classementAvant.map(t => ({ id: t.isPlayer ? 'player' : t.name, points: t.pts })) : [];
  finDeCourse({ title: st.event.title, since: st.event.launchedAt, podium: rows.filter(x => !x.dnf).slice(0, 3).map(x => ({ name: x.name, team: x.car, me: x.isPlayer })), me: me && { pos: me.pos, dnf: me.dnf, of: rows.length },
    before: avant, after: std, next: r && { gp: r.name, track: r.track, layout: r.layout, label: 'Manche ' + (n + 1) + ' sur ' + C.manches }, over: !r });
}

// ------------------------------------------------------------------ creation : etapes propres au championnat (le reste vient de Course perso)
const smEst = t => (CP.cfg.rounds || []).findIndex(r => r.track === t.track && (r.layout || '') === (t.layout || ''));
// le circuit qui a le moins de stands decide du nombre de voitures
function smPetit() {
  const L = (CP.cfg.rounds || []).map(r => CP.cat.tracks.find(t => t.track === r.track && t.layout === (r.layout || ''))).filter(Boolean);
  const t = L.sort((a, b) => (a.pitboxes || 99) - (b.pitboxes || 99))[0];
  CP.cfg.track = t ? t.track : null; CP.cfg.layout = t ? t.layout : '';
  if (+CP.cfg.grid.opponents > cpMaxOpp()) CP.cfg.grid.opponents = cpMaxOpp();
}
function smStepRounds(body) {
  const R = CP.cfg.rounds = CP.cfg.rounds || [], all = CP.cat.tracks.filter(t => t.ai), inSite = CP.site ? all.filter(t => t.site === CP.site) : all;
  const nom = r => { const t = CP.cat.tracks.find(x => x.track === r.track && x.layout === (r.layout || '')); return t ? trackTitle(t) : r.track; };
  const maj = () => { FX.play('select'); smPetit(); cpDraw(); };
  body.append(
    siteHead(CP, all, cpDraw) || h('div', { class: 'cp-tools' }, cpSearch(CP.tq, 'Rechercher un circuit (nom, pays, année)…', v => { CP.tq = v; CP.trkpage = 0; cpDraw(); cpRefocus('.cp-q'); })),
    h('div', { class: 'cp-chips sm-r' }, R.length ? R.map((r, i) => h('span', { class: 'cp-chip on' }, i ? h('button', { title: 'Avancer dans le calendrier', onclick: () => { R.splice(i - 1, 0, R.splice(i, 1)[0]); maj(); } }, '◂') : null, (i + 1) + '. ' + nom(r), h('button', { title: 'Retirer', onclick: () => { R.splice(i, 1); maj(); } }, '✕')))
      : h('span', { class: 'muted' }, 'Clique sur les circuits dans l\'ordre du calendrier, jusqu\'à 24.')),
    sitePager({ st: CP, key: 'trkpage', tracks: inSite, q: CP.tq, draw: cpDraw, on: t => smEst(t) >= 0, pick: t => {
      const i = smEst(t);
      if (i >= 0) R.splice(i, 1); else if (R.length >= 24) { FX.play('error'); toast('24 manches au plus'); return; } else R.push({ track: t.track, layout: t.layout });
      CP.site = null; maj();
    } }));
}
function smStepPoints(body) {
  const c = CP.cfg, B = CP.baremes, perso = Array.isArray(c.bareme), pts = perso ? c.bareme : (B.find(b => b.id === c.bareme) || B[0]).pts;
  body.append(
    h('div', { class: 'cp-panel' }, h('h3', null, 'NOM DU CHAMPIONNAT'), h('input', { type: 'text', maxlength: 50, value: c.name || '', placeholder: 'Ex. : Coupe d\'hiver GT3', oninput: e => { c.name = e.target.value; } })),
    h('div', { class: 'cp-panel cp-cols' }, h('h3', { class: 'cp-span' }, 'BARÈME'),
      h('div', { class: 'cp-span' }, seg(B.map(b => [b.id, b.label]).concat([['perso', 'Le mien']]), perso ? 'perso' : c.bareme || 'f1', v => { c.bareme = v === 'perso' ? pts.slice(0, 20) : v; cpDraw(); })),
      h('div', { class: 'cp-span sm-p' }, (perso ? Array.from({ length: 20 }, (_, i) => pts[i] || 0) : pts).map((p, i) => h('label', null, h('small', null, rang(i + 1)), perso ? h('input', { type: 'number', min: 0, max: 1000, value: p, onchange: e => { c.bareme[i] = Math.max(0, Math.round(+e.target.value || 0)); for (let k = 0; k < i; k++) c.bareme[k] = c.bareme[k] || 0; } }) : h('b', null, String(p))))),
      h('div', { class: 'cp-span' }, cpCheck('Un point de plus pour le meilleur tour en course', !!c.bonusTour, v => { c.bonusTour = v; }))));
}
async function smCreer() {
  const c = await API.post('/v2/sur-mesure', CP.cfg);
  CP_KEEP.champ = null;
  FX.play('ok'); go(smUrl(c.id));
}
