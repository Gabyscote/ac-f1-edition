'use strict';
/* AC F1 Edition — catégories (Formule 1, Monoplaces, Endurance) dans l'interface principale.
   Onglets du menu principal (bumpers de la manette / Q et E au clavier), mode Endurance complet,
   bibliothèque et statistiques. Utilise les outils de app.js (h, view, crumbs, API, safe, FX…). */

const CATS = [
  { id: 'f1', label: 'Formule 1', color: '#e10600' },
  { id: 'monoplaces', label: 'Monoplaces', color: '#00a3e0' },
  { id: 'endurance', label: 'Endurance', color: '#0a7cff' },
];
const ECLS = { HYPERCAR: { label: 'Hypercar', color: '#e4002b' }, LMP2: { label: 'LMP2', color: '#0072ce' }, LMP3: { label: 'LMP3', color: '#8e44ad' }, GT3: { label: 'GT3', color: '#f39200' } };
const ENDU_STATUS = { waiting: 'Content Manager ouvre la course…', running: 'Course en cours dans Assetto Corsa', finished: 'Course terminée : résultats prêts', closed: 'Jeu fermé sans résultat de course', notStarted: 'Le jeu n\'a pas démarré' };
let ENDU = null;        // contenu endurance (classes, voitures, calendrier, circuits)
let ENDU_SAVES = null;  // parties d'endurance

function homeCat() { try { const c = localStorage.getItem('f1e_cat'); return CATS.some(x => x.id === c) ? c : 'f1'; } catch (e) { return 'f1'; } }
function setHomeCat(id) { try { localStorage.setItem('f1e_cat', id); } catch (e) { /* */ } }
async function enduContent(force) { if (!ENDU || force) ENDU = await API.get('/v2/endurance/content'); return ENDU; }
async function enduSaves() { ENDU_SAVES = await API.get('/v2/endurance/saves'); return ENDU_SAVES; }
const clsBadge = c => h('span', { class: 'ecls', style: { '--c': (ECLS[c] || {}).color || '#555' } }, (ECLS[c] || {}).label || c);

// couleur du menu le temps d'une categorie (sans toucher a la couleur d'ecurie retenue pour la F1)
function catTheme(hex) {
  let keep = null; try { keep = localStorage.getItem('f1e_theme'); } catch (e) { /* */ }
  teamTheme(hex);
  try { if (keep) localStorage.setItem('f1e_theme', keep); else localStorage.removeItem('f1e_theme'); } catch (e) { /* */ }
}

// ------------------------------------------------------------------ onglets du menu principal
function catBar(cur) {
  const pick = id => { if (id === cur) return; setHomeCat(id); FX.play('tab'); renderHome(); };
  const i = CATS.findIndex(c => c.id === cur);
  return h('div', { class: 'catbar' },
    h('button', { class: 'bump', title: 'Catégorie précédente (Q ou gâchette gauche)', onclick: () => pick(CATS[(i + CATS.length - 1) % CATS.length].id) }, 'LB'),
    CATS.map(c => h('div', { class: 'tab cattab' + (c.id === cur ? ' on' : ''), style: { '--cc': c.color }, onclick: () => pick(c.id) }, c.label)),
    h('button', { class: 'bump', title: 'Catégorie suivante (E ou gâchette droite)', onclick: () => pick(CATS[(i + 1) % CATS.length].id) }, 'RB'));
}
// Q / E au clavier sur le menu principal
window.addEventListener('keydown', e => {
  if ((location.hash || '#/') !== '#/' || document.querySelector('.overlay')) return;
  const t = document.activeElement || {};
  if (t.matches && t.matches('input, textarea')) return;
  if (e.key !== 'q' && e.key !== 'e' && e.key !== 'a') return;
  const i = CATS.findIndex(c => c.id === homeCat());
  const n = CATS[(i + (e.key === 'e' ? 1 : CATS.length - 1)) % CATS.length];
  e.preventDefault(); setHomeCat(n.id); FX.play('tab'); renderHome();
});

function menuItems(items) {
  return items.map(([ic, t, d, href]) => h('div', { class: 'mi', onclick: () => go(href) }, h('div', { class: 'ic' }, icon(ic, 34)), h('div', null, h('div', { class: 't' }, t), h('div', { class: 'd' }, d))));
}
function secItems(sec) {
  return h('div', { class: 'secgrid' }, sec.map(([ic, t, href]) => h('div', { class: 'mi small-mi', onclick: () => go(href) }, h('div', { class: 'ic' }, icon(ic, 20)), h('div', { class: 't' }, t))));
}
const SEC_COMMON = [['saves', 'Sauvegardes', '#/parties'], ['driver', 'Mon pilote', '#/pilote'], ['book', 'Bibliothèque', '#/bibliotheque'], ['stats', 'Statistiques', '#/stats'], ['settings', 'Réglages', '#/reglages'], ['diag', 'Diagnostic', '#/diag']];

// menu principal des categories autres que la F1 (la F1 garde le menu de toujours, avec ces onglets en plus)
function renderCatHome(cat) {
  crumbs('Menu principal');
  const c = CATS.find(x => x.id === cat);
  catTheme(c.color);
  if (cat === 'monoplaces') {
    view(h('div', { class: 'home' },
      h('div', { class: 'menu' }, catBar(cat),
        menuItems([
          ['champ', 'Championnat', 'Une saison de F2, F3, F4, Super Formula, IndyCar, Formula E ou de F1 classique', '#/championnat'],
          ['quick', 'Course rapide', 'Une course ou un week-end tout de suite, dans la monoplace de ton choix', '#/rapide'],
          ['career', 'Carrière', 'L\'échelle complète : de la F4 jusqu\'à la Formule 1', '#/carriere'],
          ['clock', 'Contre-la-montre', 'Seul en piste contre ton fantôme', '#/contre-la-montre'],
        ]),
        h('div', { style: { height: '10px' } }), secItems(SEC_COMMON)),
      homeHero()));
    return;
  }
  // Endurance
  const left = h('div', { class: 'menu' }, catBar(cat),
    menuItems([
      ['quick', 'Course d\'endurance', 'Un circuit, toutes les classes ensemble, de 20 min à 24 h accélérées', '#/endurance/nouvelle/quick'],
      ['champ', 'Championnat du monde', 'Une saison complète, points et classement dans ta catégorie', '#/endurance/nouvelle/championship'],
      ['saves', 'Mes parties d\'endurance', 'Reprendre une course ou un championnat en cours', '#/endurance/parties'],
    ]),
    h('div', { style: { height: '10px' } }), secItems(SEC_COMMON));
  const right = h('div', { class: 'hero endu-hero' }, h('div', { class: 'info' }, h('div', { class: 'muted' }, 'Chargement…')));
  view(h('div', { class: 'home' }, left, right));
  safe(async () => {
    const [ec, saves] = await Promise.all([enduContent(true), enduSaves().catch(() => [])]);
    if ((location.hash || '#/') !== '#/' || homeCat() !== 'endurance') return;
    right.replaceWith(enduHero(ec, saves));
  });
}

// diaporama des voitures d'endurance installees (vraies previews des livrees) + reprise de la derniere partie
function enduHero(ec, saves) {
  const p = STATE.profile;
  const list = [];
  for (const k of ec.classes) for (const car of k.cars) for (const l of car.liveries.slice(0, 2)) list.push({ img: l.preview, cls: k.id, team: l.team || car.brand || '', num: l.number, car: car.name, year: car.year });
  list.sort(() => Math.random() - 0.5);
  const slides = h('div', { class: 'slides' }), cap = h('div', { class: 'cap' }), dots = h('div', { class: 'dots' });
  let cur = 0, timer = null;
  function show(i) {
    if (!list.length) return;
    cur = (i + list.length) % list.length;
    [...slides.children].forEach((im, k) => im.classList.toggle('on', k === cur));
    [...dots.children].forEach((d, k) => d.classList.toggle('on', k === cur));
    const x = list[cur];
    cap.replaceChildren(h('i', { style: { background: ECLS[x.cls].color } }), h('div', null, h('div', { class: 'cy' }, ECLS[x.cls].label + (x.year ? ' · ' + x.year : '')),
      h('div', { class: 'cd' }, x.team + (x.num ? '  #' + x.num : '')), h('div', { class: 'cc' }, x.car)));
  }
  list.slice(0, 16).forEach((x, k) => {
    const im = h('img', { class: 'car', src: x.img, loading: k < 2 ? 'eager' : 'lazy' });
    im.addEventListener('error', () => { const j = list.indexOf(x); if (j >= 0) { list.splice(j, 1); im.remove(); if (dots.children[j]) dots.children[j].remove(); } });
    slides.append(im); dots.append(h('b', { onclick: () => { show(k); } }));
  });
  list.length = Math.min(list.length, 16);
  const last = saves[0];
  const installed = ec.classes.filter(k => k.cars.length);
  const hero = h('div', { class: 'hero endu-hero' }, slides, h('div', { class: 'shade' }),
    list.length > 1 ? h('div', { class: 'hnav' }, h('button', { class: 'arr', title: 'Précédente', onclick: () => show(cur - 1) }, icon('prev', 22)), h('button', { class: 'arr', title: 'Suivante', onclick: () => show(cur + 1) }, icon('next', 22))) : null,
    cap, dots,
    h('div', { class: 'info' },
      h('div', { class: 'big' }, 'Endurance ', h('span', null, 'WEC')),
      h('div', { class: 'row mt' }, installed.length ? installed.map(k => h('span', { class: 'ecls', style: { '--c': ECLS[k.id].color } }, ECLS[k.id].label + ' · ' + k.cars.length))
        : h('span', { class: 'muted' }, 'Aucune Hypercar, LMP ou GT3 installée : ajoute-les dans content\\cars, elles seront rangées toutes seules par classe.')),
      last ? h('div', { class: 'row mt' },
        h('button', { class: 'btn pri big', onclick: () => go('#/endurance/' + encodeURIComponent(last.id)) }, 'Continuer ▸'),
        h('div', null, h('div', { class: 'h', style: { fontSize: '18px' } }, last.name), h('div', { class: 'muted small' }, last.summary || ''))) : null,
      h('div', { class: 'muted small mt' }, p.name + ' · #' + (p.number || '?'))));
  show(0);
  timer = setInterval(() => { if (!document.body.contains(hero)) { clearInterval(timer); return; } if (!document.hidden) show(cur + 1); }, 9000);
  return hero;
}

// ------------------------------------------------------------------ Endurance : nouvelle course / championnat
const E_DUR = [[20, '20 min'], [45, '45 min'], [60, '1 h'], [120, '2 h'], [240, '4 h'], [360, '6 h']];
const E_HOURS = [[0, 'Comme en vrai'], [1, '1 h'], [4, '4 h'], [6, '6 h'], [8, '8 h'], [12, '12 h'], [24, '24 h']];
const E_WX = [['auto', 'Réaliste'], ['clear', 'Soleil'], ['broken', 'Nuageux'], ['overcast', 'Couvert'], ['lightrain', 'Pluie légère'], ['rain', 'Pluie']];

async function renderEnduNew(type) {
  const champ = type === 'championship';
  crumbs('Menu', 'Endurance', champ ? 'Championnat du monde' : 'Course d\'endurance');
  FX.setScene(champ ? 'career' : 'grand_prix');
  catTheme(CATS[2].color);
  const ec = await enduContent(true);
  const withCars = ec.classes.filter(c => c.cars.length);
  if (!withCars.length) {
    view(h('h1', null, champ ? 'Championnat du monde' : 'Course d\'endurance'),
      h('div', { class: 'empty mt' }, h('h2', null, 'Aucune voiture d\'endurance installée'), h('div', { class: 'mt' }, 'Installe des Hypercar, LMP2, LMP3 ou GT3 dans Assetto Corsa (dossier content\\cars). Le launcher les range tout seul par classe d\'après leur nom, leur classe et leurs tags, puis clique « Ré-analyser » dans Réglages.')),
      h('div', { class: 'footer-actions' }, h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Menu')));
    return;
  }
  const W = {
    step: 0,
    cls: withCars[0].id, car: withCars[0].cars[0].car, skin: (withCars[0].cars[0].liveries[0] || {}).skin,
    counts: Object.fromEntries(ec.classes.map(c => [c.id, c.cars.length ? (c.id === 'LMP2' || c.id === 'LMP3' ? 6 : 8) : 0])),
    event: champ ? '' : ((ec.calendar.find(e => e.installed) || {}).event || ''), track: '', layout: '',
    events: ec.calendar.filter(e => e.installed).map(e => e.event),
    realMinutes: 45, raceHours: 0, startHour: '', weather: 'auto', difficulty: 92, aggression: 30, practice: false, quali: true, name: '',
  };
  const clsOf = id => ec.classes.find(c => c.id === id);
  const carOf = () => clsOf(W.cls).cars.find(c => c.car === W.car) || clsOf(W.cls).cars[0];
  const steps = ['Voiture', 'Plateau', champ ? 'Calendrier' : 'Circuit', 'Réglages'];
  const canNext = () => W.step !== 2 || (champ ? W.events.length > 0 : !!(W.event || W.track));

  function draw() {
    const body = h('div');
    view(h('h1', null, champ ? 'Championnat du monde d\'endurance' : 'Course d\'endurance'),
      h('div', { class: 'sub' }, 'Toutes les classes roulent ensemble : les prototypes partent devant, et tu es classé dans ta catégorie.'),
      wizardSteps(steps, W.step, i => { W.step = i; draw(); }), body);

    if (W.step === 0) {
      const car = carOf();
      if (!car.liveries.some(l => l.skin === W.skin)) W.skin = (car.liveries[0] || {}).skin;
      body.append(
        h('div', { class: 'tabs' }, withCars.map(c => h('div', { class: 'tab' + (c.id === W.cls ? ' on' : ''), style: { '--scene': c.color }, onclick: () => { W.cls = c.id; W.car = c.cars[0].car; W.skin = null; draw(); } },
          h('span', { class: 'cdot', style: { background: c.color } }), c.label + ' · ' + c.cars.length))),
        h('div', { class: 'sub mb' }, clsOf(W.cls).desc || ''),
        h('div', { class: 'cards' }, clsOf(W.cls).cars.map(c => h('div', { class: 'card' + (c.car === W.car ? ' sel' : ''), onclick: () => { W.car = c.car; W.skin = null; draw(); } },
          h('div', { class: 'stripe', style: { background: clsOf(W.cls).color } }),
          h('img', { class: 'pv', src: (c.liveries[0] || {}).preview || '', loading: 'lazy', onerror: 'this.style.visibility="hidden"' }),
          h('div', { class: 'ti' }, c.name), h('div', { class: 'muted small' }, [c.year, c.liveries.length + ' livrée' + (c.liveries.length > 1 ? 's' : '')].filter(Boolean).join(' · '))))),
        h('h2', { class: 'mt2' }, 'Ta livrée'),
        h('div', { class: 'lv-grid trk-grid mt' }, car.liveries.map(l => h('div', { class: 'lv' + (l.skin === W.skin ? ' on' : ''), onclick: e => { W.skin = l.skin; [...e.currentTarget.parentNode.children].forEach(x => x.classList.toggle('on', x === e.currentTarget)); FX.play('select'); } },
          h('div', { class: 'lv-img', style: { backgroundImage: 'url("' + l.preview + '")' } }),
          h('div', { class: 'lv-t' }, l.number ? h('b', null, '#' + l.number) : null, h('span', { class: 'muted' }, l.team || l.skin))))));
    }

    if (W.step === 1) {
      const total = () => Object.values(W.counts).reduce((a, b) => a + b, 0) + 1;
      const tot = h('b', null, String(total()));
      body.append(h('div', { class: 'panel mb' }, h('div', { class: 'row' }, h('div', { class: 'grow' }, h('b', null, 'Plateau : '), tot, ' voitures avec toi'),
        h('span', { class: 'muted small' }, 'Les places au départ sont limitées par le nombre de stands du circuit.'))),
      h('div', { class: 'col' }, ec.classes.map(c => h('div', { class: 'panel row clsrow', style: { '--c': c.color } },
        h('span', { class: 'cbar' }), h('div', { class: 'grow' }, h('div', { class: 'h', style: { fontSize: '20px' } }, c.label), h('div', { class: 'muted small' }, c.cars.length ? c.cars.length + ' modèle(s) installé(s) · ' + (c.desc || '') : 'Aucune voiture installée dans cette classe')),
        c.cars.length ? h('label', { class: 'f', style: { minWidth: '300px' } }, 'Voitures IA', slider(0, 20, W.counts[c.id], v => { W.counts[c.id] = v; tot.textContent = String(total()); })) : h('span', { class: 'muted' }, '—')))));
    }

    if (W.step === 2) {
      body.append(h('h2', null, champ ? 'Manches du championnat' : 'Épreuve du calendrier'),
        h('div', { class: 'sub mb' }, champ ? 'Clique sur une manche pour l\'ajouter ou la retirer. Points WEC, doublés pour les courses de 10 h et plus.' : 'Choisis une épreuve, ou plus bas n\'importe quel circuit installé.'),
        h('div', { class: 'cal' }, ec.calendar.map(e => {
          const on = champ ? W.events.includes(e.event) : (W.event === e.event && !W.track);
          return h('div', {
            class: 'rc' + (on ? ' cur' : '') + (e.installed ? '' : ' skipped'), style: { cursor: e.installed ? 'pointer' : 'not-allowed' },
            onclick: () => { if (!e.installed) return; if (champ) W.events = on ? W.events.filter(x => x !== e.event) : W.events.concat(e.event); else { W.event = e.event; W.track = ''; } FX.play('select'); draw(); },
          }, h('div', { class: 'n' }, e.hours + ' H' + (champ && on ? '  · ✓ RETENUE' : '')), h('div', { class: 'g' }, flag(e.flag), e.name),
            h('div', { class: 'muted small' }, e.installed ? (e.trackName || e.circuit) : 'Circuit non installé (' + e.circuit + ')'));
        })));
      if (!champ) {
        const tr = ec.tracks.filter(t => !t.pitboxes || t.pitboxes >= 20);
        body.append(h('h2', { class: 'mt2' }, 'Ou un autre circuit installé'), h('div', { class: 'row mt' },
          h('label', { class: 'f', style: { minWidth: '420px' } }, 'Circuit', selectEl([['', 'Choisir…']].concat(tr.map(t => [t.track + '|' + t.layout, t.name + (t.km ? ' · ' + t.km + ' km' : '') + (t.pitboxes ? ' · ' + t.pitboxes + ' stands' : '')])),
            W.track ? W.track + '|' + W.layout : '', v => { const [t, l] = v.split('|'); W.track = t || ''; W.layout = l || ''; if (t) W.event = ''; draw(); }))));
      }
    }

    if (W.step === 3) {
      const ev = ec.calendar.find(e => e.event === W.event);
      body.append(
        h('div', { class: 'tiles mb' },
          tile('Voiture', carOf().name, ECLS[W.cls].label),
          tile('Plateau', String(Object.values(W.counts).reduce((a, b) => a + b, 0) + 1), 'voitures'),
          tile(champ ? 'Calendrier' : 'Circuit', champ ? W.events.length + ' manche' + (W.events.length > 1 ? 's' : '') : ev ? ev.name : ((ec.tracks.find(t => t.track === W.track && t.layout === W.layout) || {}).name || W.track), champ ? '' : ev ? ev.trackName || '' : 'Course libre')),
        h('div', { class: 'eset' },
          h('label', { class: 'f' }, 'Durée réelle de la course', seg(E_DUR, W.realMinutes, v => { W.realMinutes = v; })),
          h('label', { class: 'f' }, 'Durée simulée (le temps défile plus vite : jour, crépuscule, nuit)', seg(E_HOURS, W.raceHours, v => { W.raceHours = v; })),
          h('label', { class: 'f' }, 'Météo', seg(E_WX, W.weather, v => { W.weather = v; })),
          h('label', { class: 'f' }, 'Heure du départ', selectEl([['', 'Comme en vrai']].concat([8, 10, 12, 14, 16, 18, 20, 22].map(x => [x, x + ' h'])), W.startHour, v => { W.startHour = v; })),
          h('label', { class: 'f' }, 'Niveau des IA', slider(70, 100, W.difficulty, v => { W.difficulty = v; }, diffLabel)),
          h('label', { class: 'f' }, 'Agressivité des IA', slider(0, 100, W.aggression, v => { W.aggression = v; }, v => v + ' %')),
          h('div', { class: 'row' }, h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: W.practice, onchange: e => { W.practice = e.target.checked; } }), 'Essais libres (20 min)'),
            h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: W.quali, onchange: e => { W.quali = e.target.checked; } }), 'Qualifications (15 min, pole par classe)')),
          h('label', { class: 'f' }, 'Nom de la partie (facultatif)', h('input', { type: 'text', maxlength: 60, value: W.name, placeholder: champ ? 'Championnat d\'endurance' : 'Endurance', oninput: e => { W.name = e.target.value; } }))));
    }

    BACK = W.step > 0 ? () => { W.step--; draw(); } : null;
    body.append(h('div', { class: 'footer-actions' },
      W.step > 0 ? h('button', { class: 'btn ghost', onclick: () => { W.step--; draw(); } }, '◂ Étape précédente') : h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Menu'),
      W.step < 3 ? h('button', { class: 'btn pri big', disabled: !canNext(), onclick: () => { W.step++; draw(); } }, 'Suivant ▸')
        : h('button', { class: 'btn pri big', onclick: () => safe(create) }, champ ? 'Créer le championnat ▸' : 'Lancer la course ▸')));
  }

  async function create() {
    const b = { type, name: W.name, counts: W.counts, player: { cls: W.cls, car: W.car, skin: W.skin }, realMinutes: W.realMinutes, raceHours: W.raceHours || undefined,
      startHour: W.startHour, weather: W.weather, difficulty: W.difficulty, aggression: W.aggression, practice: W.practice, quali: W.quali };
    if (champ) b.events = W.events; else if (W.track) Object.assign(b, { track: W.track, layout: W.layout }); else b.event = W.event;
    const s = await API.post('/v2/endurance/new', b);
    if (champ) { FX.play('ok'); go('#/endurance/' + encodeURIComponent(s.id)); return; }
    location.hash = '#/endurance/' + encodeURIComponent(s.id);
    enduLaunch(s.id);
  }
  draw();
}
function tile(k, v, sub) { return h('div', { class: 'tile' }, h('div', { class: 'k' }, k), h('div', { class: 'v' }, v), sub ? h('div', { class: 'sub2' }, sub) : null); }

// ------------------------------------------------------------------ Endurance : lancement et suivi de la course
async function enduLaunch(id) {
  document.querySelectorAll('.overlay').forEach(o => o.remove());
  const wait = h('div', { class: 'overlay' }, h('div', { class: 'modal' }, h('div', { class: 'lights on' }, h('i'), h('i'), h('i'), h('i'), h('i')),
    h('h2', null, 'Préparation de la course…'), h('div', { class: 'muted mt' }, 'Plateau multi-classes, livrées, heure et météo, temps accéléré. Content Manager va ouvrir la course.')));
  document.body.append(wait);
  FX.play('launch'); FX.setScene('loading');
  try {
    await safe(async () => { await API.post('/v2/endurance/save/' + encodeURIComponent(id) + '/launch'); wait.remove(); enduOverlay(id); });
  } finally { wait.remove(); }
}
function enduOverlay(id) {
  if (POLL) { clearInterval(POLL); POLL = null; }
  document.querySelectorAll('.overlay').forEach(o => o.remove());
  const m = h('div', { class: 'modal' });
  const ov = h('div', { class: 'overlay' }, h('div', { class: 'modal-wrap' }, overlayCloseBtn(() => { close(); toast('Course gardée en attente : tu peux la reprendre depuis la partie', true); }), m));
  document.body.append(ov);
  let last = null;
  const sid = encodeURIComponent(id);
  function close() { FX.setRace(false); if (POLL) clearInterval(POLL); POLL = null; POLL_HASH = null; ov.remove(); route(); }
  async function act(path) { await safe(async () => { await API.post('/v2/endurance/save/' + sid + path, {}); close(); }); }
  async function tick() {
    let st; try { st = await API.get('/v2/endurance/save/' + sid + '/event'); } catch (e) { return; }
    if (st.status === 'none') { close(); return; }
    FX.setRace(st.status === 'running');
    if (st.status === 'finished' && last !== 'finished') {
      FX.play('result');
      const me = (st.preview || []).find(r => r.isPlayer);
      FX.setScene(me && !me.dnf && me.posClass <= 3 ? 'podium_premium' : 'podium');
    } else if (st.status !== 'finished' && st.status !== 'running') FX.setScene('loading');
    if (st.status === last) return;
    last = st.status;
    const ev = st.event;
    m.replaceChildren(...[
      h('div', { class: 'row' }, h('div', { class: 'grow' }, h('div', { class: 'rnd red h' }, ev.title || ev.name || 'Endurance'), h('h2', null, ENDU_STATUS[st.status] || st.status)),
        h('span', { class: 'muted small' }, [ev.weatherLabel, ev.realMinutes + ' min réelles', ev.hours + ' h simulées (temps x' + ev.timeMult + ')'].filter(Boolean).join(' · '))),
      st.status === 'waiting' || st.status === 'running' ? h('div', { class: 'lights' + (st.status === 'running' ? ' go' : ' on') }, h('i'), h('i'), h('i'), h('i'), h('i')) : null,
      st.preview ? h('div', { class: 'mt' }, enduTable(st.preview, true)) : null,
      h('div', { class: 'row mt sticky-act' },
        st.status === 'finished' ? h('button', { class: 'btn pri big', onclick: () => act('/apply') }, 'Valider les résultats ▸') : null,
        st.status !== 'running' ? h('button', { class: 'btn', onclick: () => { if (confirm('Simuler cette manche sans la jouer ?')) { FX.playSting('time_skip'); act('/simulate'); } } }, 'Simuler la manche') : null,
        st.status !== 'running' ? h('button', { class: 'btn ghost', onclick: () => act('/cancel') }, 'Annuler la course') : null)].filter(Boolean));
  }
  tick(); POLL = setInterval(tick, 2500); POLL_HASH = location.hash;
}

function enduTable(rows, live) {
  return h('table', { class: 'tb' },
    h('tr', null, h('th', null, 'Pos'), h('th', null, 'Classe'), h('th', null, 'Pos. cl.'), h('th', null, 'Pilote'), h('th', null, 'Voiture'), h('th', null, 'Tours'), h('th', null, 'Meilleur tour'), live ? null : h('th', { style: { textAlign: 'right' } }, 'Pts')),
    rows.map(r => h('tr', { class: r.isPlayer ? 'me' : '' }, h('td', { class: 'pos' }, r.dnf ? 'AB' : String(r.pos)), h('td', null, clsBadge(r.cls)), h('td', { class: 'pos' }, 'P' + r.posClass),
      h('td', null, h('b', null, r.name)), h('td', { class: 'muted' }, r.car || ''), h('td', null, String(r.laps || 0)), h('td', null, r.best || ''), live ? null : h('td', { class: 'pts' }, String(r.points || 0)))));
}

// ------------------------------------------------------------------ Endurance : hub d'une partie
async function renderEnduHub(id, tab) {
  catTheme(CATS[2].color);
  const s = await API.get('/v2/endurance/save/' + encodeURIComponent(id));
  crumbs('Menu', 'Endurance', s.name);
  FX.setScene(s.type === 'championship' ? 'career' : 'grand_prix');
  const sid = encodeURIComponent(s.id);
  const meCls = (s.roster.find(e => e.isPlayer) || {}).cls;
  const tabs = s.type === 'quick' ? [['next', 'Course'], ['res', 'Résultats']] : [['next', 'Prochaine manche'], ['std', 'Classement'], ['cal', 'Calendrier'], ['res', 'Résultats']];
  const cur = tabs.some(t => t[0] === tab) ? tab : 'next';
  const body = h('div');
  view(h('div', { class: 'row' }, h('h1', { class: 'grow' }, s.name), h('span', { class: 'badge' }, s.type === 'quick' ? 'Course' : 'Championnat ' + s.year)),
    h('div', { class: 'row mt' }, s.classes.map(c => h('span', { class: 'ecls', style: { '--c': c.color } }, c.label + ' · ' + c.entries)), h('span', { class: 'muted small' }, 'Ta classe : '), clsBadge(meCls)),
    h('div', { class: 'tabs' }, tabs.map(([k, l]) => h('div', { class: 'tab' + (k === cur ? ' on' : ''), onclick: () => { history.replaceState(null, '', '#/endurance/' + sid + '/' + k); renderEnduHub(s.id, k); } }, l))),
    body);

  if (cur === 'next') {
    const nx = s.next;
    if (s.pending) {
      body.append(h('div', { class: 'panel row' }, h('div', { class: 'grow' }, h('h2', null, 'Une course est en attente'), h('div', { class: 'muted' }, 'Lancée mais pas encore validée.')),
        h('button', { class: 'btn pri big', onclick: () => enduOverlay(s.id) }, 'Reprendre la course ▸')));
    } else if (nx) {
      const outline = nx.track ? '/img/track/' + encodeURIComponent(nx.track) + '/' + encodeURIComponent(nx.layout || '-') + '/outline.png' : null;
      const hours = s.cfg.raceHours || nx.hours;
      body.append(h('div', { class: 'next' },
        h('div', { class: 'gpcard' }, outline ? h('img', { class: 'outline', src: outline, onerror: 'this.remove()' }) : null,
          h('div', { class: 'rnd' }, s.type === 'quick' ? 'Course d\'endurance' : 'Manche ' + nx.round + ' / ' + s.calendar.length),
          h('div', { class: 'gp' }, nx.name), h('div', { class: 'row muted' }, flag(nx.flag), nx.trackName || nx.track || ''),
          h('div', { class: 'kv mt' },
            h('b', null, 'Durée'), h('span', null, hours + ' h de course en ' + s.cfg.realMinutes + ' min réelles'),
            h('b', null, 'Séances'), h('span', null, [s.cfg.practice && 'Essais', s.cfg.quali && 'Qualifications', 'Course'].filter(Boolean).join(' + ')),
            h('b', null, 'Météo'), h('span', null, (E_WX.find(w => w[0] === s.cfg.weather) || E_WX[0])[1]),
            h('b', null, 'IA'), h('span', null, diffLabel(s.cfg.difficulty) + ' · agressivité ' + s.cfg.aggression + ' %'))),
        h('div', { class: 'col' },
          h('button', { class: 'btn pri big', onclick: () => enduLaunch(s.id) }, 'Lancer la course ▸'),
          s.type !== 'quick' ? h('button', { class: 'btn', onclick: () => { if (confirm('Simuler cette manche sans la jouer ?')) safe(async () => { FX.playSting('time_skip'); await API.post('/v2/endurance/save/' + sid + '/simulate', {}); renderEnduHub(s.id, 'res'); }); } }, 'Simuler la manche') : null,
          myStanding(s, meCls))));
    } else {
      body.append(h('div', { class: 'panel row' }, h('div', { class: 'grow' }, h('h2', null, s.type === 'quick' ? 'Course terminée' : 'Championnat terminé'), myStanding(s, meCls)),
        h('button', { class: 'btn pri', onclick: () => go('#/endurance/nouvelle/' + s.type) }, 'Nouvelle partie ▸')));
    }
  }
  if (cur === 'std') {
    const ids = s.classes.map(c => c.id).filter(k => (s.standings[k] || []).length);
    body.append(ids.length ? h('div', { class: 'col' }, ids.map(k => h('div', { class: 'panel' }, h('div', { class: 'row mb' }, clsBadge(k)),
      h('table', { class: 'tb' }, h('tr', null, h('th', null, 'Pos'), h('th', null, 'Pilote'), h('th', null, 'Voiture'), h('th', null, 'Victoires'), h('th', null, 'Podiums'), h('th', { style: { textAlign: 'right' } }, 'Points')),
        s.standings[k].map((r, i) => h('tr', { class: r.isPlayer ? 'me' : '' }, h('td', { class: 'pos' }, String(i + 1)), h('td', null, h('b', null, r.name)), h('td', { class: 'muted' }, r.car || ''),
          h('td', null, String(r.wins)), h('td', null, String(r.podiums)), h('td', { class: 'pts' }, String(r.points))))))))
      : h('div', { class: 'empty' }, 'Le classement apparaîtra après la première manche.'));
  }
  if (cur === 'cal') {
    body.append(h('div', { class: 'cal' }, s.calendar.map((r, i) => {
      const me = r.status === 'done' ? (r.results.race || []).find(x => x.isPlayer) : null;
      return h('div', { class: 'rc' + (r.status === 'done' ? ' done' : '') + (s.next && s.next.roundIdx === i ? ' cur' : '') },
        h('div', { class: 'n' }, 'MANCHE ' + r.round + ' · ' + r.hours + ' H'), h('div', { class: 'g' }, flag(r.flag), r.name),
        h('div', { class: 'muted small' }, me ? (me.dnf ? 'Abandon' : 'P' + me.posClass + ' en ' + ECLS[meCls].label + ' · ' + (me.points || 0) + ' pts') : r.trackName || ''));
    })));
  }
  if (cur === 'res') {
    const done = s.calendar.filter(r => r.status === 'done').reverse();
    body.append(done.length ? h('div', { class: 'col' }, done.map(r => h('div', { class: 'panel' }, h('h2', { class: 'mb' }, r.name), enduTable(r.results.race || []))))
      : h('div', { class: 'empty' }, 'Aucun résultat pour l\'instant.'));
  }
  body.append(h('div', { class: 'footer-actions' },
    h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Menu'),
    h('button', { class: 'btn sm', onclick: () => { if (confirm('Supprimer « ' + s.name + ' » ?')) safe(async () => { await API.post('/v2/endurance/save/' + sid + '/delete', {}); go('#/endurance/parties'); }); } }, 'Supprimer la partie')));
}
function myStanding(s, cls) {
  const st = (s.standings[cls] || []);
  const i = st.findIndex(r => r.isPlayer);
  if (i < 0) return h('div', { class: 'tiles' }, tile('Ta classe', ECLS[cls].label, s.roster.filter(e => e.cls === cls).length + ' voitures'));
  return h('div', { class: 'tiles' }, tile('Classement ' + ECLS[cls].label, 'P' + (i + 1), st[i].points + ' pts'), tile('Victoires', String(st[i].wins), st[i].podiums + ' podium' + (st[i].podiums > 1 ? 's' : '')));
}

async function renderEnduSaves() {
  crumbs('Menu', 'Endurance', 'Mes parties');
  catTheme(CATS[2].color);
  const list = await enduSaves();
  view(h('h1', null, 'Mes parties d\'endurance'),
    list.length ? h('div', { class: 'col mt' }, list.map(s => h('div', { class: 'panel row', style: { cursor: 'pointer' }, onclick: () => go('#/endurance/' + encodeURIComponent(s.id)) },
      h('span', { class: 'badge red' }, s.type === 'quick' ? 'Course' : 'Championnat'), h('div', { class: 'grow' }, h('div', { class: 'h', style: { fontSize: '18px' } }, s.name), h('div', { class: 'muted small' }, s.summary || '')),
      h('span', { class: 'muted small' }, new Date(s.updated).toLocaleString('fr-FR')))))
      : h('div', { class: 'empty mt' }, 'Aucune partie d\'endurance pour l\'instant.'),
    h('div', { class: 'footer-actions' }, h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Menu'),
      h('button', { class: 'btn', onclick: () => go('#/endurance/nouvelle/championship') }, 'Nouveau championnat'),
      h('button', { class: 'btn pri', onclick: () => go('#/endurance/nouvelle/quick') }, 'Nouvelle course ▸')));
}

// ------------------------------------------------------------------ bibliotheque et statistiques
async function renderLibrary() {
  crumbs('Menu', 'Bibliothèque');
  FX.setScene('showroom');
  const lib = await API.get('/v2/library');
  const G = [['f1', 'Formule 1'], ['monoplaces', 'Monoplaces'], ['endurance', 'Endurance'], ['autres', 'Autres voitures']];
  let tab = (G.find(g => lib.cars[g[0]].length) || G[0])[0], q = '';
  const grid = h('div');
  const tabs = h('div', { class: 'tabs' });
  function draw() {
    tabs.replaceChildren(...G.map(([k, l]) => h('div', { class: 'tab' + (k === tab ? ' on' : ''), onclick: () => { tab = k; draw(); } }, l + ' · ' + lib.cars[k].length)));
    const n = q.toLowerCase();
    const list = lib.cars[tab].filter(c => !n || (c.name + ' ' + c.car + ' ' + (c.brand || '')).toLowerCase().includes(n));
    grid.replaceChildren(list.length ? h('div', { class: 'cards' }, list.slice(0, 300).map(c => h('div', { class: 'card' },
      c.enduClass ? h('div', { class: 'stripe', style: { background: ECLS[c.enduClass].color } }) : null,
      h('img', { class: 'pv', src: c.preview || '', loading: 'lazy', onerror: 'this.style.visibility="hidden"' }),
      h('div', { class: 'ti' }, c.name), h('div', { class: 'muted small' }, [c.year, c.enduClass && ECLS[c.enduClass].label, c.liveries + ' livrée' + (c.liveries > 1 ? 's' : '')].filter(Boolean).join(' · ')))))
      : h('div', { class: 'empty' }, n ? 'Aucune voiture ne correspond à « ' + q + ' ».' : 'Aucune voiture dans cette catégorie.'));
  }
  draw();
  view(h('div', { class: 'row' }, h('h1', { class: 'grow' }, 'Bibliothèque'),
    h('input', { type: 'text', placeholder: 'Chercher une voiture…', style: { width: '300px' }, oninput: e => { q = e.target.value; draw(); } })),
  h('div', { class: 'sub' }, lib.counts.cars + ' voitures et ' + lib.counts.tracks + ' circuits installés, rangés par catégorie.'),
  tabs, grid,
  h('h2', { class: 'mt2 mb' }, 'Circuits'),
  h('table', { class: 'tb' }, h('tr', null, h('th', null, 'Circuit'), h('th', null, 'Longueur'), h('th', null, 'Stands'), h('th', null, 'IA')),
    lib.tracks.flatMap(t => t.layouts.map(L => h('tr', null, h('td', null, h('b', null, L.name)), h('td', null, L.km ? L.km + ' km' : ''), h('td', null, String(L.pitboxes || '')),
      h('td', null, L.ai ? h('span', { class: 'badge ok' }, 'Oui') : h('span', { class: 'badge warn' }, 'Non')))))),
  h('div', { class: 'footer-actions' }, h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Menu')));
}

async function renderStats() {
  crumbs('Menu', 'Statistiques');
  FX.setScene('options');
  const st = await API.get('/v2/stats');
  const NAMES = { f1: 'Formule 1', monoplaces: 'Monoplaces', endurance: 'Endurance' };
  const cats = Object.keys(NAMES).filter(k => st[k]);
  const tot = cats.reduce((a, k) => { for (const f of ['races', 'wins', 'podiums', 'poles', 'dnf']) a[f] = (a[f] || 0) + (st[k][f] || 0); return a; }, {});
  view(h('h1', null, 'Statistiques'),
    h('div', { class: 'sub' }, 'Toutes catégories et toutes saisons confondues. En endurance, les résultats comptent dans ta classe.'),
    cats.length ? [
      h('div', { class: 'tiles mt' }, tile('Courses', String(tot.races || 0)), tile('Victoires', String(tot.wins || 0)), tile('Podiums', String(tot.podiums || 0)), tile('Poles', String(tot.poles || 0)), tile('Abandons', String(tot.dnf || 0))),
      h('table', { class: 'tb mt2' }, h('tr', null, h('th', null, 'Catégorie'), ...['Courses', 'Victoires', 'Podiums', 'Poles', 'Abandons', 'Meilleur', '% podiums'].map(x => h('th', null, x))),
        cats.map(k => { const r = st[k]; return h('tr', null, h('td', null, h('b', null, NAMES[k])), h('td', null, String(r.races)), h('td', null, String(r.wins)), h('td', null, String(r.podiums)), h('td', null, String(r.poles)), h('td', null, String(r.dnf)),
          h('td', { class: 'pos' }, r.best ? 'P' + r.best : '—'), h('td', null, r.races ? Math.round(100 * r.podiums / r.races) + ' %' : '—')); }))]
      : h('div', { class: 'empty mt' }, 'Tes statistiques apparaîtront après ta première course.'),
    h('div', { class: 'footer-actions' }, h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Menu')));
}

// ------------------------------------------------------------------ routes ajoutees au routeur de app.js
function catRoute(hsh) {
  let m;
  if ((m = hsh.match(/^#\/endurance\/nouvelle\/(quick|championship)$/))) return () => renderEnduNew(m[1]);
  if (hsh === '#/endurance/parties') return renderEnduSaves;
  if ((m = hsh.match(/^#\/endurance\/([^/]+)(?:\/(\w+))?$/))) return () => renderEnduHub(decodeURIComponent(m[1]), m[2]);
  if (hsh === '#/bibliotheque') return renderLibrary;
  if (hsh === '#/stats') return renderStats;
  return null;
}
