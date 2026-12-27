'use strict';
// Mode photo : choisir des voitures et leurs livrees, un lieu, une lumiere, puis ouvrir le jeu pour les placer et les photographier.
// Memes composants que la Course perso (choix de voiture et de circuit, pages, recapitulatif a droite).

let PH = null; // etat de l'ecran, garde tant que l'appli est ouverte
const PH_STEPS = [['cars', 'Voitures', b => phCars(b)], ['track', 'Lieu', b => phTrack(b)], ['light', 'Lumière', b => phLight(b)]];
const PH_KEYS = [['ZQSD', 'marcher ou voler'], ['Souris', 'regarder'], ['F', 'à pied ou dans le ciel'], ['Clic gauche', 'attraper, puis poser une voiture'], ['Molette', 'tourner la voiture, ou zoomer'], ['E', 'monter dans la voiture, en descendre'], ['B', 'flou d\'arrière-plan'], ['L et P', 'phares, pilote visible ou non'], ['T et G', 'plus tard, plus tôt'], ['Espace', 'prendre la photo'], ['H', 'afficher ou cacher l\'aide']];
const phInfo = c => PH.cat.cars.find(x => x.id === c.car) || { name: c.car };

async function renderModePhoto() {
  crumbs('Accueil', 'Mode photo');
  catTheme('#e10600');
  const [cat, v] = await Promise.all([API.get('/v2/perso/catalog'), API.get('/v2/photo')]);
  if (!PH) PH = { cfg: Object.assign({}, v.defaults, v.last || {}), step: 0, fam: '', by: {}, open: null, q: '', page: 0, pick: 'car', liv: null, livPage: 0, tq: '', trkpage: 0, lpage: 0, spage: 0, name: '' };
  PH.cat = cat; PH.v = v;
  // voitures ou circuit desinstalles depuis
  PH.cfg.cars = (PH.cfg.cars || []).filter(c => cat.cars.some(x => x.id === c.car));
  if (!cat.tracks.some(t => t.track === PH.cfg.track && t.layout === (PH.cfg.layout || ''))) { PH.cfg.track = null; PH.cfg.layout = ''; }
  phDraw();
  if (v.pending) phOverlay();
}
const phLieu = () => PH.cat.tracks.find(t => t.track === PH.cfg.track && t.layout === (PH.cfg.layout || ''));
const phMax = () => { const t = phLieu(); return Math.min(PH.v.max, t && t.pitboxes || PH.v.max); };
function phGo(n) { PH.step = n; PH.site = null; FX.play('tab'); phDraw(); }

function phDraw() {
  const body = h('section', { class: 'cp-main' }), recap = h('aside', { class: 'cp-recap' });
  view(h('div', { class: 'cp' },
    h('div', { class: 'cp-head' }, h('h1', null, 'Mode photo'), h('div', { class: 'grow' }), wizardSteps(PH_STEPS.map(s => s[1]), PH.step, phGo)),
    h('div', { class: 'cp-body' }, body, recap),
    h('div', { class: 'footer-actions' }, h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Accueil'), h('div', { class: 'grow' }),
      PH.step ? h('button', { class: 'btn ghost', onclick: () => phGo(PH.step - 1) }, '◂ ' + PH_STEPS[PH.step - 1][1]) : null)));
  PH_STEPS[PH.step][2](body);
  phRecap(recap);
  BACK = PH.step === 0 && PH.pick === 'liv' ? () => { PH.pick = 'car'; phDraw(); } : PH.step === 0 && PH.open ? () => { PH.open = null; phDraw(); } : PH.step === 1 && PH.site ? () => { PH.site = null; phDraw(); } : PH.step ? () => phGo(PH.step - 1) : null;
  hintsUi();
}

function phRecap(el) {
  const c = PH.cfg, t = phLieu(), n = c.cars.length, max = phMax(), next = PH_STEPS[PH.step + 1];
  const miss = !n ? 'Ajoute une voiture' : PH.step >= 1 && !t ? 'Choisis un lieu' : PH.step >= 1 && n > max ? 'Trop de voitures pour ce lieu (' + max + ')' : '';
  const scenes = PH.v.scenes || [], pages = Math.ceil(scenes.length / 3), sp = PH.spage = Math.max(0, Math.min(PH.spage, pages - 1));
  const tourne = (d, s) => h('button', { class: 'cp-pr-x', disabled: !scenes[(sp + d) * 3], onclick: () => { PH.spage += d; FX.play('select'); phDraw(); } }, s);
  el.replaceChildren(
    h('div', { class: 'row' }, h('div', { class: 'cp-rc-k grow' }, 'DANS LA SCÈNE'), h('b', null, n + ' / ' + max)),
    h('div', { class: 'mp-list' }, n ? cpPaged(c.cars.map((x, i) => [x, i]), ([x, i]) => h('div', { class: 'mp-car' + (i ? '' : ' me') },
      h('div', { class: 'im', style: { backgroundImage: 'url("' + cpCarImg(x.car, x.skin) + '")' } }),
      h('button', { class: 'nom', title: i ? 'Commencer devant celle-ci' : 'Tu commences la visite devant elle', onclick: () => { if (!i) return; c.cars.unshift(c.cars.splice(i, 1)[0]); FX.play('ok'); phDraw(); } }, h('b', null, carName(phInfo(x))), h('small', null, x.skin)),
      h('button', { class: 'cp-plus', title: 'Retirer', onclick: () => { c.cars.splice(i, 1); FX.play('select'); phDraw(); } }, '−')),
    { state: PH, key: 'lpage', w: 300, h: 44, cls: 'rows' }) : h('div', { class: 'muted' }, 'Choisis une voiture puis sa livrée : elle s\'ajoute ici. Tu peux mettre plusieurs fois la même.')),
    h('div', { class: 'cp-rc-line', onclick: () => PH.step > 1 && phGo(1) }, h('span', { class: 'cp-rc-k' }, 'LIEU'), h('b', null, t ? trackTitle(t) : '—')),
    h('div', { class: 'cp-rc-line' }, h('span', { class: 'cp-rc-k' }, 'LUMIÈRE'), h('span', null, (CP_WX.find(x => x[0] === c.weather) || ['', ''])[1] + ' · ' + phHeure(c.hour))),
    scenes.length ? h('div', { class: 'cp-presets' }, h('div', { class: 'row' }, h('div', { class: 'cp-rc-k grow' }, 'MES SCÈNES'), pages > 1 ? [tourne(-1, '‹'), h('small', null, (sp + 1) + ' / ' + pages), tourne(1, '›')] : null), scenes.slice(sp * 3, sp * 3 + 3).map(s => h('div', { class: 'cp-pr' },
      h('button', { class: 'cp-pr-b', title: 'Reprendre cette scène', onclick: () => { PH.cfg = Object.assign(JSON.parse(JSON.stringify(s.cfg)), { scene: s.id }); PH.name = s.name; FX.play('ok'); toast('« ' + s.name + ' » : voitures et places reprises', true); phGo(2); } }, s.name),
      h('button', { class: 'cp-pr-x', title: 'Supprimer', onclick: () => safe(async () => { PH.v = await API.post('/v2/photo/scene/delete', { id: s.id }); if (PH.cfg.scene === s.id) PH.cfg.scene = null; phDraw(); }) }, '✕')))) : null,
    h('button', { class: 'btn pri big cp-go', disabled: !!miss, onclick: () => next ? phGo(PH.step + 1) : safe(phLaunch) }, miss || (next ? next[1] + ' ▸' : 'Ouvrir le mode photo ▸')));
}

// ---- voitures : la meme liste que partout, puis la livree ; on reste ici pour en ajouter d'autres
function phCars(body) {
  if (PH.pick === 'liv' && PH.liv) return phLiveries(body);
  body.append(...carBrowser({ cat: PH.cat, st: PH, draw: phDraw, on: c => PH.cfg.cars.some(x => x.car === c.id), pick: c => safe(async () => {
    PH.liv = await API.get('/v2/perso/car?id=' + encodeURIComponent(c.id));
    if (PH.liv.liveries.length === 1) return phAdd(PH.liv.liveries[0].skin);
    PH.pick = 'liv'; PH.livPage = 0; FX.play('select'); phDraw();
  }) }));
}
function phAdd(skin) {
  if (PH.cfg.cars.length >= phMax()) { FX.play('error'); toast('Scène complète : ' + phMax() + ' voitures au plus' + (phLieu() ? ' sur ce circuit' : '')); return; }
  PH.cfg.cars.push({ car: PH.liv.car, skin }); PH.lpage = 99;
  FX.play('ok'); phDraw();
}
function phLiveries(body) {
  const L = PH.liv, inScene = l => PH.cfg.cars.filter(x => x.car === L.car && x.skin === l.skin).length;
  body.append(
    h('div', { class: 'cp-tools' }, h('button', { class: 'btn ghost', onclick: () => { PH.pick = 'car'; phDraw(); } }, '◂ Autre voiture'),
      h('div', { class: 'grow' }, h('h2', { style: { margin: 0 } }, L.name), h('div', { class: 'muted small' }, 'Chaque livrée choisie ajoute une voiture'))),
    cpPaged(L.liveries, l => h('div', { class: 'cp-card liv' + (inScene(l) ? ' sel' : ''), tabindex: 0, onclick: () => phAdd(l.skin) },
      h('div', { class: 'cp-img', style: { backgroundImage: 'url("' + l.preview + '")' } }),
      h('div', { class: 'cp-ti' }, l.number ? h('b', { class: 'cp-num' }, '#' + l.number) : null, l.driver || l.team || l.name || l.skin),
      h('div', { class: 'muted small' }, l.name || l.skin), inScene(l) ? h('span', { class: 'cp-badge trk-n' }, 'x' + inScene(l)) : null),
    { state: PH, key: 'livPage', w: 230, h: 150, count: n => n + ' livrée' + (n > 1 ? 's' : '') }));
}

function phTrack(body) {
  const all = PH.cat.tracks;
  body.append(
    siteHead(PH, all, phDraw) || h('div', { class: 'cp-tools' }, cpSearch(PH.tq, 'Rechercher un circuit (nom, pays, année)…', v => { PH.tq = v; PH.trkpage = 0; phDraw(); cpRefocus('.cp-q'); })),
    sitePager({ st: PH, key: 'trkpage', tracks: all, q: PH.tq, free: true, draw: phDraw, on: t => t === phLieu(), pick: t => { PH.cfg.track = t.track; PH.cfg.layout = t.layout; PH.site = null; FX.play('ok'); PH.step = 2; phDraw(); } }));
}

const phHeure = x => Math.floor(x) + ' h' + (x % 1 ? ' ' + String(Math.round(x % 1 * 60)).padStart(2, '0') : '');
function phLight(body) {
  const c = PH.cfg, maj = () => phRecap(document.querySelector('.cp-recap'));
  body.append(
    h('div', { class: 'cp-panel cp-cols' },
      cpField('Heure', slider(0, 47, Math.round(c.hour * 2), v => { c.hour = v / 2; maj(); }, v => phHeure(v / 2)), 'Le soleil bas du matin et du soir donne les plus belles ombres.'),
      cpField('Passage du temps', seg([[1, 'Arrêté'], [0, 'Normal']], c.fige ? 1 : 0, v => { c.fige = !!+v; }), 'Arrêté : la lumière ne bouge pas pendant que tu cadres.'),
      h('div', { class: 'cp-span' }, cpField('Ciel', seg(CP_WX.slice(1), c.weather, v => { c.weather = v; maj(); })))),
    h('div', { class: 'cp-panel' }, h('h3', null, 'DANS LE JEU'), h('div', { class: 'mp-keys' }, PH_KEYS.map(([k, t]) => h('div', null, h('kbd', null, k), h('span', { class: 'muted' }, t))))),
    h('div', { class: 'cp-panel cp-save' },
      h('div', { class: 'grow' }, h('h3', { style: { margin: 0 } }, 'ENREGISTRER LA SCÈNE'), h('div', { class: 'muted small' }, 'Les voitures, le lieu, la lumière et la place de chaque voiture.')),
      h('input', { type: 'text', maxlength: 50, value: PH.name, placeholder: 'Nom (ex. Porsche au coucher du soleil)', oninput: e => { PH.name = e.target.value; } }),
      h('button', { class: 'btn', onclick: () => safe(async () => { PH.v = await API.post('/v2/photo/scene', { name: PH.name, cfg: c }); c.scene = PH.v.last.scene; FX.play('ok'); toast('Scène enregistrée', true); phDraw(); }) }, 'Enregistrer')));
}

// ---- lancement et suivi
async function phLaunch() {
  FX.play('launch');
  await API.post('/v2/photo/launch', PH.cfg);
  phOverlay();
}
function phOverlay() {
  if (POLL) { clearInterval(POLL); POLL = null; }
  document.querySelectorAll('.overlay').forEach(o => o.remove());
  const m = h('div', { class: 'modal cp-modal' }), ov = h('div', { class: 'overlay' }, m);
  document.body.append(ov);
  let vu = null;
  const close = () => { FX.setRace(false); if (POLL) clearInterval(POLL); POLL = null; POLL_HASH = null; ov.remove(); };
  const fin = again => safe(async () => { PH.v = await API.post('/v2/photo/finish', {}); close(); if (again) await phLaunch(); else phDraw(); });
  async function tick() {
    let st; try { st = await API.get('/v2/photo/event'); } catch (e) { return; }
    if (st.status === 'none') return close();
    FX.setRace(st.status === 'running');
    if (vu === st.status + st.note) return;
    vu = st.status + st.note;
    const T = { waiting: 'Le mode photo se prépare…', running: 'Mode photo ouvert dans Assetto Corsa', closed: 'Mode photo terminé', notStarted: 'Le jeu n\'a pas démarré' };
    const D = { waiting: 'Plus il y a de voitures, plus le chargement est long.', running: 'Tes photos vont dans Documents\\Assetto Corsa\\screens. La place des voitures est gardée.', closed: 'Tes photos sont dans Documents\\Assetto Corsa\\screens. Donne un nom à la scène pour la retrouver plus tard.', notStarted: 'Vérifie que Steam est ouvert, puis relance.' };
    m.replaceChildren(h('h2', null, (st.status !== 'running' && st.note) || T[st.status]), h('div', { class: 'muted mt' }, D[st.status]),
      h('div', { class: 'row mt sticky-act' }, st.status === 'running' ? '' : [h('button', { class: 'btn pri big', onclick: () => fin() }, st.status === 'waiting' ? 'Annuler' : 'Terminer ▸'), st.status === 'waiting' ? null : h('button', { class: 'btn', onclick: () => fin(true) }, 'Rouvrir')]));
  }
  tick(); POLL = setInterval(tick, 2500); POLL_HASH = location.hash;
}
