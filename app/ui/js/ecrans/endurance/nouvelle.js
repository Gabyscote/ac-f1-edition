'use strict';
// Endurance et GT : nouvelle course, championnat ou carriere.

// ------------------------------------------------------------------ Endurance : nouvelle course / championnat
const E_DUR = [[20, '20 min'], [45, '45 min'], [60, '1 h'], [120, '2 h'], [240, '4 h'], [360, '6 h']];
const E_HOURS = [[0, 'Comme en vrai'], [1, '1 h'], [4, '4 h'], [6, '6 h'], [8, '8 h'], [12, '12 h'], [24, '24 h']];
const E_WX = [['auto', 'Réaliste'], ['clear', 'Soleil'], ['broken', 'Nuageux'], ['overcast', 'Couvert'], ['lightrain', 'Pluie légère'], ['rain', 'Pluie']];

async function renderEnduNew(type, series) {
  const career = type === 'career';
  const champ = type === 'championship' || career;
  const gt = series === 'gt';
  crumbs('Accueil', gt ? 'GT' : 'Endurance', career ? 'Nouvelle carrière' : champ ? (gt ? 'Championnat GT' : 'Championnat du monde') : (gt ? 'Course GT' : 'Course d\'endurance'));
  FX.setScene(champ ? 'career' : 'grand_prix');
  catTheme(catColor(gt ? 'gt' : 'endurance'));
  const ec = await enduContent(true);
  const CAL = gt ? ec.gtCalendar : ec.calendar;
  const CLS = gt ? ec.classes.filter(c => c.id === 'GT3') : ec.classes;
  const allCars = CLS.filter(c => c.cars.length);
  // carriere : un debutant commence en LMP3 ou en GT3 (ou dans la classe la plus accessible installee)
  const START_OK = ['LMP3', 'GT3'];
  const beginnerCls = () => { const ok = allCars.filter(c => START_OK.includes(c.id)); return ok.length ? ok : allCars.slice().sort((a, b) => ['LMP3', 'GT3', 'LMP2', 'HYPERCAR'].indexOf(a.id) - ['LMP3', 'GT3', 'LMP2', 'HYPERCAR'].indexOf(b.id)).slice(0, 1); };
  // les marches annoncees sont celles des classes installees
  const paliers = () => { const l = Object.entries(ec.needs || {}).filter(x => x[1] > 0).map(x => clsOf(x[0]).label + ' dès ' + x[1]); return l.length ? ' : ' + l.join(', ').replace(/ dès (\d+)/, ' dès $1 de réputation') : ''; };
  let withCars = career ? beginnerCls() : allCars;
  const RU = await API.get('/v2/rules?cat=' + (gt ? 'gt' : 'endurance')).catch(() => null);
  if (!withCars.length) {
    view(h('h1', null, gt ? 'GT' : champ ? 'Championnat du monde' : 'Course d\'endurance'),
      h('div', { class: 'empty mt' }, h('h2', null, gt ? 'Aucune GT3 installée' : 'Aucune voiture d\'endurance installée'), h('div', { class: 'mt' }, 'Installe des Hypercar, LMP2, LMP3 ou GT3 dans Assetto Corsa (dossier content\\cars). Le launcher les range tout seul par classe d\'après leur nom, leur classe et leurs tags, puis clique « Ré-analyser » dans Réglages.')),
      h('div', { class: 'footer-actions' }, h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Accueil')));
    return;
  }
  const W = {
    step: 0,
    cls: withCars[0].id, car: withCars[0].cars[0].car, skin: (withCars[0].cars[0].liveries[0] || {}).skin,
    counts: Object.fromEntries(CLS.map(c => [c.id, c.cars.length ? (gt ? 16 : c.id === 'LMP2' || c.id === 'LMP3' ? 6 : 8) : 0])),
    event: champ ? '' : ((CAL.find(e => e.installed) || {}).event || ''), track: '', layout: '',
    events: CAL.filter(e => e.installed).map(e => e.event),
    realMinutes: 45, raceHours: 0, startHour: '', weather: 'auto', difficulty: 92, aggression: 30, practice: false, quali: true, name: '', realistic: true,
  };
  if (RU) { W.practice = RU.values.practice === true; W.quali = RU.values.quali !== false; }
  const clsOf = id => ec.classes.find(c => c.id === id);
  const carOf = () => clsOf(W.cls).cars.find(c => c.car === W.car) || clsOf(W.cls).cars[0];
  const steps = [career ? 'Première écurie' : 'Voiture', 'Plateau', champ ? 'Calendrier' : 'Circuit', 'Réglages'];
  const canNext = () => W.step !== 2 || (champ ? W.events.length > 0 : !!(W.event || W.track));

  function draw() {
    const body = h('div');
    view(h('h1', null, career ? (gt ? 'Carrière GT' : 'Carrière Endurance') : gt ? (champ ? 'Championnat GT' : 'Course GT') : champ ? 'Championnat du monde d\'endurance' : 'Course d\'endurance'),
      h('div', { class: 'sub' }, career ? (gt ? 'Ton pilote en GT3, saison après saison. À chaque fin de saison, les écuries te font leurs offres selon ta réputation.' : 'Ton pilote démarre en bas de l\'affiche. Chaque fin de saison, les écuries te font leurs offres' + paliers() + '.') : gt ? 'Un plateau de GT3 : sprints, courses de 3 heures et 24 Heures de Spa, avec le temps qui défile plus vite.' : 'Toutes les classes roulent ensemble : les prototypes partent devant, et tu es classé dans ta catégorie.'),
      wizardSteps(steps, W.step, i => { W.step = i; draw(); }), body);

    if (W.step === 0) {
      const car = carOf();
      if (!car.liveries.some(l => l.skin === W.skin)) W.skin = (car.liveries[0] || {}).skin;
      // deux temps, un seul a l'ecran : la voiture, puis sa livree (un clic sur la voiture passe directement a la livree)
      if (W.pick !== 'liv' || car.liveries.length < 2) {
        if (career) body.append(h('label', { class: 'check mb' }, h('input', { type: 'checkbox', checked: W.realistic, onchange: e => {
          W.realistic = e.target.checked; withCars = W.realistic ? beginnerCls() : allCars;
          if (!withCars.some(c => c.id === W.cls)) { W.cls = withCars[0].id; W.car = withCars[0].cars[0].car; W.skin = null; }
          draw(); } }), 'Réputation de débutant (tu commences en ' + beginnerCls().map(c => c.label).join(' ou ') + ', les classes rapides viennent avec les résultats)'));
        body.append(
          h('div', { class: 'tabs' }, withCars.map(c => h('div', { class: 'tab' + (c.id === W.cls ? ' on' : ''), style: { '--scene': c.color }, onclick: () => { W.cls = c.id; W.car = c.cars[0].car; W.skin = null; draw(); } },
            h('span', { class: 'cdot', style: { background: c.color } }), c.label + ' · ' + c.cars.length))),
          h('div', { class: 'sub mb' }, clsOf(W.cls).desc || ''),
          h('div', { class: 'cards' }, clsOf(W.cls).cars.map(c => h('div', { class: 'card' + (c.car === W.car ? ' sel' : ''), tabindex: 0, onclick: () => { FX.play('select'); W.car = c.car; W.skin = null; W.pick = 'liv'; draw(); } },
            h('div', { class: 'stripe', style: { background: clsOf(W.cls).color } }),
            h('img', { class: 'pv', src: (c.liveries[0] || {}).preview || '', loading: 'lazy', onerror: 'this.style.visibility="hidden"' }),
            h('div', { class: 'ti' }, c.name), h('div', { class: 'muted small' }, [c.year, c.liveries.length + ' livrée' + (c.liveries.length > 1 ? 's' : '')].filter(Boolean).join(' · '))))));
      } else {
        body.append(
          h('div', { class: 'row mb' }, h('button', { class: 'btn ghost', onclick: () => { W.pick = 'car'; draw(); } }, '◂ Autre voiture'),
            h('h2', { class: 'grow', style: { margin: 0 } }, car.name + ' · ta livrée')),
          h('div', { class: 'lv-grid trk-grid mt' }, car.liveries.map(l => h('div', { class: 'lv' + (l.skin === W.skin ? ' on' : ''), tabindex: 0, onclick: () => { FX.play('select'); W.skin = l.skin; draw(); } },
            h('div', { class: 'lv-img', style: { backgroundImage: 'url("' + l.preview + '")' } }),
            h('div', { class: 'lv-t' }, l.number ? h('b', null, '#' + l.number) : null, h('span', { class: 'muted' }, l.team || l.skin))))));
      }
    }

    if (W.step === 1) {
      const total = () => Object.values(W.counts).reduce((a, b) => a + b, 0) + 1;
      const tot = h('b', { class: 'cls-n' }, String(total()));
      body.append(h('div', { class: 'clslist' }, h('div', { class: 'row' }, tot, h('div', { class: 'grow' }, h('b', null, 'voitures au départ, toi compris'), h('div', { class: 'muted small' }, 'Le nombre de stands du circuit limite le plateau.'))),
        CLS.map(c => h('div', { class: 'row clsrow', style: { '--c': c.color } }, h('span', { class: 'cbar' }),
          h('div', { class: 'grow' }, h('div', { class: 'h', style: { fontSize: '20px' } }, c.label), h('div', { class: 'muted small' }, c.cars.length ? c.cars.length + (c.cars.length > 1 ? ' modèles installés' : ' modèle installé') + (c.desc ? ' · ' + c.desc : '') : 'Aucune voiture installée dans cette classe')),
          c.cars.length ? h('label', { class: 'f' }, 'Voitures IA', slider(0, 20, W.counts[c.id], v => { W.counts[c.id] = v; tot.textContent = String(total()); })) : null))));
    }

    if (W.step === 2) {
      body.append(h('h2', null, champ ? 'Manches du championnat' : 'Épreuve du calendrier'),
        h('div', { class: 'sub mb' }, champ ? 'Clique sur une manche pour l\'ajouter ou la retirer. Points WEC, doublés pour les courses de 10 h et plus.' : 'Choisis une épreuve, ou plus bas n\'importe quel circuit installé.'),
        h('div', { class: 'cal' }, CAL.map(e => {
          const on = champ ? W.events.includes(e.event) : (W.event === e.event && !W.track);
          return h('div', {
            class: 'rc' + (on ? ' cur' : '') + (e.installed ? '' : ' skipped'), style: { cursor: e.installed ? 'pointer' : 'not-allowed' },
            onclick: () => { if (!e.installed) return; if (champ) W.events = on ? W.events.filter(x => x !== e.event) : W.events.concat(e.event); else { W.event = e.event; W.track = ''; } FX.play('select'); draw(); },
          }, h('div', { class: 'n' }, e.hours + ' H' + (champ && on ? '  · ✓ RETENUE' : '')), h('div', { class: 'g' }, flag(e.flag), e.name),
            h('div', { class: 'muted small' }, e.installed ? (e.trackName || e.circuit) : 'Circuit non installé (' + e.circuit + ')'));
        })));
      if (!champ) {
        const tr = ec.tracks.filter(t => !t.pitboxes || t.pitboxes >= 20), cur = W.track && tr.find(t => t.track === W.track && t.layout === W.layout);
        body.append(h('h2', { class: 'mt2' }, 'Ou un autre circuit installé'), h('div', { class: 'row mt' },
          trackButton(tr, t => { W.track = t.track; W.layout = t.layout; W.event = ''; draw(); }, cur ? cur.siteName + ' · ' + cur.version + ' ▸' : 'Choisir un circuit ▸')));
      }
    }

    if (W.step === 3) {
      const ev = CAL.find(e => e.event === W.event);
      body.append(
        h('div', { class: 'tiles mb' },
          tile('Voiture', carOf().name, ECLS[W.cls].label),
          tile('Plateau', String(Object.values(W.counts).reduce((a, b) => a + b, 0) + 1), 'voitures'),
          tile(champ ? 'Calendrier' : 'Circuit', champ ? W.events.length + ' manche' + (W.events.length > 1 ? 's' : '') : ev ? ev.name : ((ec.tracks.find(t => t.track === W.track && t.layout === W.layout) || {}).name || W.track), champ ? '' : ev ? ev.trackName || '' : 'Course libre')),
        h('div', { class: 'eset' },
          h('label', { class: 'f' }, 'Durée réelle de la course', seg(E_DUR, W.realMinutes, v => { W.realMinutes = v; })),
          h('label', { class: 'f' }, 'Durée simulée (le temps défile plus vite : jour, crépuscule, nuit)', seg(E_HOURS, W.raceHours, v => { W.raceHours = v; })),
          h('label', { class: 'f' }, 'Météo', seg(E_WX, W.weather, v => { W.weather = v; })),
          h('label', { class: 'f' }, 'Heure en arrivant en piste', selectEl([['', 'Comme en vrai']].concat([8, 10, 12, 14, 16, 18, 20, 22].map(x => [x, x + ' h'])), W.startHour, v => { W.startHour = v; })),
          h('label', { class: 'f' }, 'Niveau des IA', slider(70, 100, W.difficulty, v => { W.difficulty = v; }, diffLabel)),
          h('label', { class: 'f' }, 'Agressivité des IA', slider(0, 100, W.aggression, v => { W.aggression = v; }, v => v + ' %')),
          h('div', { class: 'row' }, h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: W.practice, onchange: e => { W.practice = e.target.checked; } }), 'Essais libres (20 min)'),
            h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: W.quali, onchange: e => { W.quali = e.target.checked; } }), 'Qualifications (15 min, pole par classe)')),
          RU ? RU.fields.filter(f => ['depart', 'relais'].includes(f.key)).map(f => h('label', { class: 'f' }, f.label, ruleField(f, RU.values))) : null,
          h('label', { class: 'f' }, 'Ton deuxième pilote (facultatif)', h('input', { type: 'text', maxlength: 40, value: W.copilot || '', placeholder: 'Un pilote inventé', oninput: e => { W.copilot = e.target.value; } })),
          h('label', { class: 'f' }, 'Nom de la partie (facultatif)', h('input', { type: 'text', maxlength: 60, value: W.name, placeholder: career ? 'Carrière ' + (gt ? 'GT' : 'Endurance') : champ ? 'Championnat d\'endurance' : 'Endurance', oninput: e => { W.name = e.target.value; } }))));
    }

    BACK = W.step > 0 ? () => { W.step--; draw(); } : (W.pick === 'liv' ? () => { W.pick = 'car'; draw(); } : null);
    body.append(h('div', { class: 'footer-actions' },
      W.step > 0 ? h('button', { class: 'btn ghost', onclick: () => { W.step--; draw(); } }, '◂ Étape précédente') : W.pick === 'liv' ? h('button', { class: 'btn ghost', onclick: () => { W.pick = 'car'; draw(); } }, '◂ Autre voiture') : h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Accueil'),
      W.step < 3 ? h('button', { class: 'btn pri big', disabled: !canNext(), onclick: () => { W.step++; draw(); } }, 'Suivant ▸')
        : h('button', { class: 'btn pri big', onclick: () => safe(create) }, career ? 'Commencer ma carrière ▸' : champ ? 'Créer le championnat ▸' : 'Lancer la course ▸')));
    hintsUi();
  }

  async function create() {
    const b = { type, series: gt ? 'gt' : 'endurance', name: W.name, counts: W.counts, player: { cls: W.cls, car: W.car, skin: W.skin }, realMinutes: W.realMinutes, raceHours: W.raceHours || undefined,
      startHour: W.startHour, weather: W.weather, difficulty: W.difficulty, aggression: W.aggression, practice: W.practice, quali: W.quali, copilot: W.copilot, rules: RU ? RU.values : undefined, realistic: career ? W.realistic : undefined };
    if (champ) b.events = W.events; else if (W.track) Object.assign(b, { track: W.track, layout: W.layout }); else b.event = W.event;
    const s = await API.post('/v2/endurance/new', b);
    if (champ) { FX.play('ok'); go('#/endurance/' + encodeURIComponent(s.id)); return; }
    location.hash = '#/endurance/' + encodeURIComponent(s.id);
    enduLaunch(s.id);
  }
  draw();
}
