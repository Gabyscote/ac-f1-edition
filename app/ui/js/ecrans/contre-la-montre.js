'use strict';
// Contre-la-montre.

// ------------------------------------------------------------------ contre-la-montre
let TT_LAST = null, TT_SEL = null;
const TT_CARS = { fam: null, by: {}, open: null, q: '', page: 0 };
async function renderTimeTrial() {
  crumbs('Accueil', 'Contre-la-montre');
  let [D, CAT] = await Promise.all([API.get('/tt'), API.get('/v2/perso/catalog')]);
  if (D.pending && !POLL && !OV_DISMISSED.tt) ttOverlay();
  // reprend la derniere voiture choisie : on arrive directement au choix du circuit
  const W = { step: D.carInfo ? (TT_SEL ? 3 : 2) : 0, liv: null, livPage: 0, sel: D.carInfo ? TT_SEL : null, wx: TT_LAST ? { weather: TT_LAST.weather, hour: TT_LAST.hour, ghost: TT_LAST.ghost } : { weather: 'clear', hour: 14, ghost: true } };
  let ALL = null;
  async function openCar(id) {
    W.liv = await API.get('/v2/perso/car?id=' + encodeURIComponent(id)); W.livPage = 0;
    FX.play('select');
    if (W.liv.liveries.length === 1) return pickCar(id, W.liv.liveries[0].skin);
    W.step = 1; draw();
  }
  async function pickCar(car, skin) { D = await API.post('/tt/car', { car, skin }); W.sel = null; TT_SEL = null; W.step = 2; draw(); }
  async function draw() {
    const body = h('div');
    const root = h('div', { class: W.step < 2 ? 'cp tt' : '' }, h('div', { class: 'row' }, h('div', { class: 'grow' }, h('h1', null, 'Contre-la-montre'), h('div', { class: 'sub' }, 'Une voiture, un circuit, et tu pars seul en piste contre le fantôme de ton meilleur tour.')),
      D.pending ? h('button', { class: 'btn pri', onclick: () => ttOverlay() }, 'Reprendre la séance ▸') : null),
      wizardSteps(['Voiture', 'Livrée', 'Circuit', 'Départ'], W.step, i => { W.step = i; draw(); }), body);
    view(root);
    BACK = W.step > 0 ? () => { W.step--; draw(); } : null;
    const ci = D.carInfo;
    // toutes les voitures installees, rangees comme dans Course perso
    if (W.step === 0) {
      TT_CARS.fam = TT_CARS.fam == null ? (CAT.cars.find(c => ci && c.id === ci.car) || {}).fam || '' : TT_CARS.fam;
      body.className = 'cp-main tt-cars';
      body.append(...carBrowser({ cat: CAT, st: TT_CARS, draw, on: c => !!ci && c.id === ci.car, pick: c => safe(() => openCar(c.id)) }));
    }
    if (W.step === 1) {
      if (!W.liv && ci) W.liv = await API.get('/v2/perso/car?id=' + encodeURIComponent(ci.car));
      if (!W.liv) { W.step = 0; return draw(); }
      const L = W.liv;
      body.className = 'cp-main tt-cars';
      body.append(h('div', { class: 'cp-tools' }, h('div', { class: 'grow' }, h('h2', { style: { margin: 0 } }, L.name), h('div', { class: 'muted small' }, 'Choisis ta livrée'))),
        cpPaged(L.liveries, l => h('div', { class: 'cp-card liv' + (D.car && D.car.car === L.car && D.car.skin === l.skin ? ' sel' : ''), tabindex: 0, onclick: () => safe(() => pickCar(L.car, l.skin)) },
          h('div', { class: 'cp-img', style: { backgroundImage: 'url("' + l.preview + '")' } }),
          h('div', { class: 'cp-ti' }, l.number ? h('b', { class: 'cp-num' }, '#' + l.number) : null, l.driver || l.team || l.name || l.skin),
          h('div', { class: 'muted small' }, l.driver && l.team ? l.team : '')), { state: W, key: 'livPage', w: 230, h: 150, count: n => n + ' livrée' + (n > 1 ? 's' : '') }));
    }
    if (W.step >= 2 && !ci) { W.step = 0; return draw(); }
    if (W.step >= 2) body.append(h('div', { class: 'row carbar' }, ci.preview ? h('img', { src: ci.preview, onerror: 'this.remove()' }) : null,
      h('div', { class: 'grow' }, h('div', { class: 'muted small' }, [ci.year, ci.pack].filter(Boolean).join(' · ')), h('div', { class: 'h', style: { fontSize: '26px', fontStyle: 'italic' } }, h('span', { class: 'tm' }, h('i', { style: { background: ci.color } }), ci.team)), h('div', { class: 'muted' }, ci.carName)),
      h('button', { class: 'btn', onclick: () => { W.step = 0; draw(); } }, 'Changer de voiture')));
    const recOf = c => (D.records[c.track + '|' + (c.layout || '') + '|' + ci.car] || []);
    if (W.step === 2) {
      const circ = D.circuits || [];
      body.append(circ.length ? h('div', { class: 'cards' }, circ.map(c => {
          const r = recOf(c)[0];
          return h('div', { class: 'card', onclick: () => { W.sel = c; W.step = 3; draw(); } },
            h('div', { class: 'row' }, flag(c.flag), h('div', { class: 'ti grow' }, c.gp.replace('Grand Prix ', 'GP '))), h('div', { class: 'muted small' }, c.name),
            h('div', { class: 'h mt', style: { fontSize: '22px', fontStyle: 'italic' } }, r ? fmtT(r.time) : h('span', { class: 'muted', style: { fontSize: '14px' } }, 'pas encore de temps')));
        })) : h('div', { class: 'muted' }, 'Aucun circuit de ce calendrier installé : choisis-en un dans la liste ci-dessous.'));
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
          h('div', { class: 'kv mt' }, h('b', null, 'Casque'), casqueLigne(ci.car)),
          h('div', { class: 'row mt2' }, h('button', { class: 'btn pri big', onclick: () => { TT_SEL = sel; ttLaunch(Object.assign({ track: sel.track, layout: sel.layout || '', date: sel.date }, wx)); } }, 'Partir en piste ▸'))),
        h('div', { class: 'panel' }, h('h3', null, 'Tes meilleurs temps ici avec ' + ci.carName), recs.length ? h('table', { class: 'tb mt' }, recs.map((r, i) => h('tr', { class: i === 0 ? 'me' : '' },
          h('td', { class: 'pos ' + (i < 3 ? 'p' + (i + 1) : '') }, i + 1), h('td', { class: 'h', style: { fontSize: '18px' } }, fmtT(r.time)), h('td', { class: 'muted small' }, i ? '+' + ((r.time - recs[0].time) / 1000).toFixed(3) : ''),
          h('td', { class: 'muted small' }, r.weather || ''), h('td', { class: 'muted small' }, new Date(r.date).toLocaleDateString('fr-FR'))))) : h('div', { class: 'muted mt' }, 'Aucun tour pour l\'instant. À toi de poser le premier temps !'))));
    }
    root.append(h('div', { class: 'footer-actions' }, W.step > 0 ? h('button', { class: 'btn ghost', onclick: () => { W.step--; draw(); } }, '◂ Étape précédente') : h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Accueil')));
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
    m.append(h('div', { class: 'row' }, h('div', { class: 'grow' }, h('div', { class: 'rnd red h' }, ev.title), h('h2', null, ev.carName)), h('span', { class: 'muted small' }, ev.weatherLabel + ' · ' + ev.ambient + '°C air / ' + ev.road + '°C piste')));
    if (st.status === 'waiting' || st.status === 'running') {
      if (st.status === 'waiting') FX.setScene('loading');
      m.append(h('div', { class: 'lights ' + (st.status === 'running' ? 'go' : 'on') }, h('i'), h('i'), h('i'), h('i'), h('i')),
        h('h2', null, st.status === 'running' ? 'En piste !' : st.note || quiLance() + ' s\'ouvre…'),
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
        lostTimeCard(ev.launchedAt),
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
