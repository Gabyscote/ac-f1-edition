import { api, h, icon, view, guard, toast } from '../core.js';
import { refreshHome } from '../main.js';

const DURATIONS = [[20, '20 min'], [45, '45 min'], [60, '1 h'], [120, '2 h'], [240, '4 h'], [360, '6 h']];
const RACE_HOURS = [[0, 'Comme en vrai'], [1, '1 h'], [4, '4 h'], [6, '6 h'], [8, '8 h'], [12, '12 h'], [24, '24 h']];
const WEATHER = [['auto', 'Réaliste'], ['clear', 'Soleil'], ['broken', 'Nuageux'], ['overcast', 'Couvert'], ['lightrain', 'Pluie légère'], ['rain', 'Pluie']];

function seg(options, value, onPick) {
  const wrap = h('div', { class: 'seg', role: 'group' });
  const draw = v => wrap.replaceChildren(...options.map(([k, l]) => h('button', { type: 'button', 'aria-pressed': String(k === v), onclick: () => { onPick(k); draw(k); } }, l)));
  draw(value);
  return wrap;
}
function stepper(value, min, max, onChange) {
  const out = h('output', null, String(value));
  const set = v => { value = Math.max(min, Math.min(max, v)); out.textContent = String(value); onChange(value); };
  return h('span', { class: 'stepper' }, h('button', { type: 'button', 'aria-label': 'Moins', onclick: () => set(value - 1) }, '−'), out, h('button', { type: 'button', 'aria-label': 'Plus', onclick: () => set(value + 1) }, '+'));
}

export async function enduranceNew(state, type) {
  const ec = await api.get('/v2/endurance/content');
  const withCars = ec.classes.filter(c => c.cars.length);
  if (!withCars.length) { location.hash = '#/c/endurance'; return; }
  const champ = type === 'championship';
  const f = {
    counts: Object.fromEntries(ec.classes.map(c => [c.id, c.cars.length ? (c.id === 'GT3' ? 8 : c.id === 'HYPERCAR' ? 8 : 6) : 0])),
    cls: withCars[0].id, car: withCars[0].cars[0].car, skin: withCars[0].cars[0].liveries[0] && withCars[0].cars[0].liveries[0].skin,
    event: (ec.calendar.find(e => e.installed) || {}).event || '', track: '', layout: '',
    realMinutes: 45, raceHours: 0, startHour: '', weather: 'auto', difficulty: 92, aggression: 30, practice: false, quali: true,
    events: ec.calendar.filter(e => e.installed).map(e => e.event), name: '',
  };
  const clsOf = id => ec.classes.find(c => c.id === id);
  const carOf = () => (clsOf(f.cls).cars.find(c => c.car === f.car) || clsOf(f.cls).cars[0]);

  const summary = h('div', { class: 'panel summary sticky' });
  function drawSummary() {
    const total = Object.entries(f.counts).reduce((n, [k, v]) => n + v, 0) + 1;
    const circuit = champ ? f.events.length + ' manche(s)' : (f.track ? (ec.tracks.find(t => t.track === f.track && t.layout === f.layout) || {}).name : (ec.calendar.find(e => e.event === f.event) || {}).name) || 'À choisir';
    const hours = f.raceHours || (champ ? 'selon la manche' : ((ec.calendar.find(e => e.event === f.event) || {}).hours || 6));
    summary.replaceChildren(h('h3', null, champ ? 'Ton championnat' : 'Ta course'),
      h('dl', null,
        h('dt', null, 'Voiture'), h('dd', null, carOf().name),
        h('dt', null, 'Plateau'), h('dd', null, total + ' voitures'),
        h('dt', null, champ ? 'Calendrier' : 'Circuit'), h('dd', null, circuit),
        h('dt', null, 'Durée réelle'), h('dd', null, (DURATIONS.find(d => d[0] === f.realMinutes) || [0, f.realMinutes + ' min'])[1]),
        h('dt', null, 'Course simulée'), h('dd', null, typeof hours === 'number' ? hours + ' h' : hours)),
      h('button', { class: 'btn primary big', type: 'button', onclick: create, disabled: champ ? !f.events.length : !(f.event || f.track) }, icon('flag', 18), champ ? 'Créer le championnat' : 'Créer la course'));
  }

  async function create() {
    const body = { type, name: f.name, counts: f.counts, player: { cls: f.cls, car: f.car, skin: f.skin }, realMinutes: f.realMinutes, raceHours: f.raceHours || undefined,
      startHour: f.startHour, weather: f.weather, difficulty: f.difficulty, aggression: f.aggression, practice: f.practice, quali: f.quali };
    if (champ) body.events = f.events; else if (f.track) Object.assign(body, { track: f.track, layout: f.layout }); else body.event = f.event;
    const s = await guard(() => api.post('/v2/endurance/new', body));
    if (s) { toast('Partie créée', false); await refreshHome(); location.hash = '#/endurance/' + encodeURIComponent(s.id); }
  }

  // ---- classe, voiture, livree
  const carBox = h('div');
  function drawCar() {
    const C = clsOf(f.cls);
    const car = carOf();
    if (!car.liveries.some(l => l.skin === f.skin)) f.skin = car.liveries[0] && car.liveries[0].skin;
    carBox.replaceChildren(
      h('div', { class: 'field' }, h('span', null, 'Ta classe'), seg(withCars.map(c => [c.id, c.label]), f.cls, v => { f.cls = v; f.car = clsOf(v).cars[0].car; drawCar(); drawSummary(); })),
      h('label', { class: 'field' }, h('span', null, 'Ta voiture'), h('select', { onchange: e => { f.car = e.target.value; drawCar(); drawSummary(); } },
        C.cars.map(c => h('option', { value: c.car, selected: c.car === car.car }, c.name + (c.year ? ' (' + c.year + ')' : ''))))),
      h('div', { class: 'field' }, h('span', null, 'Ta livrée'), h('div', { class: 'liveries' }, car.liveries.map(l => h('button', { type: 'button', class: 'liv', 'aria-pressed': String(l.skin === f.skin),
        onclick: e => { f.skin = l.skin; for (const b of e.currentTarget.parentNode.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); } },
        h('img', { src: l.preview, alt: '', loading: 'lazy', onerror: 'this.style.visibility="hidden"' }), h('span', null, [l.number && '#' + l.number, l.team || l.skin].filter(Boolean).join(' · ')))))),
    );
  }

  // ---- circuit(s)
  const trackBox = h('div');
  function drawTrack() {
    if (champ) {
      trackBox.replaceChildren(h('div', { class: 'field' }, h('span', null, 'Manches (circuits installés)'),
        ec.calendar.map(e => h('label', { class: 'check' }, h('input', { type: 'checkbox', disabled: !e.installed, checked: f.events.includes(e.event),
          onchange: ev => { f.events = ev.target.checked ? f.events.concat(e.event) : f.events.filter(x => x !== e.event); drawSummary(); } }),
        h('span', null, e.name, h('small', { class: 'muted' }, e.installed ? ' · ' + (e.trackName || '') : ' · circuit non installé'))))));
      return;
    }
    trackBox.replaceChildren(...[
      h('label', { class: 'field' }, h('span', null, 'Épreuve du calendrier'), h('select', { onchange: e => { f.event = e.target.value; f.track = ''; drawTrack(); drawSummary(); } },
        h('option', { value: '' }, '— Autre circuit installé —'),
        ec.calendar.filter(e => e.installed).map(e => h('option', { value: e.event, selected: e.event === f.event && !f.track }, e.name)))),
      !f.event || f.track ? h('label', { class: 'field' }, h('span', null, 'Circuit installé'), h('select', { onchange: e => { const [t, l] = e.target.value.split('|'); f.track = t; f.layout = l || ''; f.event = ''; drawSummary(); } },
        h('option', { value: '' }, 'Choisir…'),
        ec.tracks.filter(t => !t.pitboxes || t.pitboxes >= 20).map(t => h('option', { value: t.track + '|' + t.layout, selected: t.track === f.track && t.layout === f.layout }, t.name + (t.km ? ' · ' + t.km + ' km' : '') + (t.pitboxes ? ' · ' + t.pitboxes + ' stands' : ''))))) : null,
    ].filter(Boolean));
  }

  drawCar(); drawTrack(); drawSummary();
  const n = (k, v) => { f[k] = v; drawSummary(); };
  view(
    h('a', { class: 'btn ghost', href: '#/c/endurance' }, icon('back', 16), 'Endurance'),
    h('h1', { style: { 'margin-top': '26px' } }, champ ? 'Nouveau championnat d\'endurance' : 'Course d\'endurance'),
    h('p', { class: 'lead' }, 'Toutes les classes roulent ensemble. Les plus rapides partent devant, et tu es classé dans ta catégorie.'),
    h('div', { class: 'form' },
      h('div', null,
        h('section', { class: 'panel' }, h('h3', null, 'Ton équipage'), carBox),
        h('section', { class: 'panel' }, h('h3', null, 'Plateau'),
          ec.classes.map(c => h('div', { class: 'clsrow', style: { '--c': c.color } }, h('i'),
            h('div', null, c.label, h('small', null, c.cars.length ? c.cars.length + ' modèle(s) installé(s)' : 'Aucune voiture installée')),
            h('small', { class: 'muted' }, 'IA'),
            c.cars.length ? stepper(f.counts[c.id], 0, 20, v => n('counts', Object.assign(f.counts, { [c.id]: v }))) : h('span', { class: 'muted' }, '—')))),
        h('section', { class: 'panel' }, h('h3', null, champ ? 'Calendrier' : 'Circuit'), trackBox),
        h('section', { class: 'panel' }, h('h3', null, 'Course'),
          h('div', { class: 'field' }, h('span', null, 'Durée réelle de la course'), seg(DURATIONS, f.realMinutes, v => n('realMinutes', v))),
          h('div', { class: 'field' }, h('span', null, 'Durée simulée (le temps passe plus vite : jour, crépuscule, nuit)'), seg(RACE_HOURS, f.raceHours, v => n('raceHours', v))),
          h('div', { class: 'field' }, h('span', null, 'Météo'), seg(WEATHER, f.weather, v => n('weather', v))),
          h('label', { class: 'field' }, h('span', null, 'Heure du départ'), h('select', { onchange: e => n('startHour', e.target.value) },
            h('option', { value: '' }, 'Comme en vrai'), [8, 10, 12, 14, 16, 18, 20, 22].map(x => h('option', { value: x }, x + ' h')))),
          h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: f.practice, onchange: e => n('practice', e.target.checked) }), 'Essais libres (20 min)'),
          h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: f.quali, onchange: e => n('quali', e.target.checked) }), 'Qualifications (15 min, pole par classe)')),
        h('section', { class: 'panel' }, h('h3', null, 'Adversaires'),
          h('label', { class: 'field' }, h('span', null, 'Niveau des IA : ', h('b', { class: 'num', id: 'lvl' }, String(f.difficulty))),
            h('input', { type: 'range', min: 70, max: 100, value: f.difficulty, oninput: e => { f.difficulty = +e.target.value; document.getElementById('lvl').textContent = e.target.value; } })),
          h('label', { class: 'field' }, h('span', null, 'Agressivité : ', h('b', { class: 'num', id: 'agg' }, String(f.aggression))),
            h('input', { type: 'range', min: 0, max: 100, value: f.aggression, oninput: e => { f.aggression = +e.target.value; document.getElementById('agg').textContent = e.target.value; } })),
          h('label', { class: 'field' }, h('span', null, 'Nom de la partie (facultatif)'), h('input', { type: 'text', maxlength: 60, placeholder: champ ? 'Championnat d\'endurance' : 'Endurance', oninput: e => { f.name = e.target.value; } })))),
      summary),
  );
}
