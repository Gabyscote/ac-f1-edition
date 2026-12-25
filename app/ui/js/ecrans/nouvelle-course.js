'use strict';
// Assistants : course rapide et championnat.

// ------------------------------------------------------------------ assistants de creation
// Barre d'etapes : on peut cliquer sur une etape deja faite pour y revenir
function wizardSteps(names, cur, onGo) {
  return h('div', { class: 'steps' }, names.map((n, i) => h('div', {
    class: 'step' + (i === cur ? ' on' : i < cur ? ' done' : '') + (onGo && i < cur ? ' click' : ''),
    title: onGo && i < cur ? 'Revenir à cette étape' : null,
    onclick: onGo && i < cur ? () => onGo(i) : null,
  }, (i + 1) + '. ' + n)));
}

// Plateau personnalise : le joueur compose la grille avec des ecuries de n'importe quelle saison -> pack (ou null)
function customGridModal() {
  return new Promise(resolve => {
    const sel = []; // { packId, teamId, year, name, color, carName, drivers }
    let cur = null, curPack = null;
    const ov = h('div', { class: 'overlay' });
    const box = h('div', { class: 'modal cg-m' }), PG = { a: 0, b: 0 };
    ov.append(box); document.body.append(ov);
    const done = v => { ov.remove(); resolve(v); };
    const years = (STATE.packs || []).filter(p => p.complete || p.officialTeams >= 6).sort((a, b) => b.year - a.year || String(a.label).localeCompare(String(b.label)));
    async function draw() {
      if (!cur && years[0]) { cur = years[0].id; }
      if (cur && (!curPack || curPack.id !== cur)) { curPack = await API.get('/pack/' + encodeURIComponent(cur)); }
      const has = (pid, tid) => sel.some(x => x.packId === pid && x.teamId === tid);
      const add = t => sel.push({ packId: curPack.id, teamId: t.id, year: curPack.year, name: t.name, color: t.color, carName: t.carName, drivers: t.drivers.map(d => d.name).join(' / ') });
      const toggle = t => { if (has(curPack.id, t.id)) sel.splice(sel.findIndex(x => x.packId === curPack.id && x.teamId === t.id), 1); else if (sel.length >= 15) { toast('15 écuries maximum'); return; } else add(t); FX.play('select'); draw(); };
      const row = (x, on, act) => h('button', { class: 'pf-b cg-r', style: { borderLeftColor: x.color || '' }, onclick: act }, h('b', null, x.name + (x.year ? ' ' + x.year : ''), h('small', null, x.drivers)), h('i', null, on));
      const teams = (curPack ? curPack.teams.filter(t => t.official || t.drivers.length) : []);
      box.replaceChildren(h('div', { class: 'row' }, h('div', { class: 'grow' }, h('h2', null, 'Plateau personnalisé'), h('div', { class: 'muted small' }, 'Compose ta grille avec des écuries de n\'importe quelle saison : 2 à 15 écuries, avec leurs deux pilotes et leur voiture.'))),
        h('div', { class: 'cg-cols' },
          h('div', null, h('div', { class: 'row' }, selectEl(years.map(p => [p.id, f1PackLabel(p, p.year)]), cur, v => { cur = v; PG.a = 0; draw(); }), h('button', { class: 'btn sm', onclick: () => { for (const t of teams.filter(t => t.official)) if (!has(curPack.id, t.id) && sel.length < 15) add(t); draw(); } }, 'Tout ajouter')),
            cpPaged(teams, t => row({ name: t.name, color: t.color, drivers: t.carName + ' · ' + t.drivers.map(d => d.name).join(' / ') }, has(curPack.id, t.id) ? '✓' : '+', () => toggle(t)), { state: PG, key: 'a', w: 380, h: 50, cls: 'rows' })),
          h('div', null, h('h3', null, 'Ta grille · ' + sel.length + ' écurie' + (sel.length > 1 ? 's' : '') + ', ' + sel.length * 2 + ' voitures'),
            sel.length ? cpPaged(sel, x => row(x, '✕', () => { sel.splice(sel.indexOf(x), 1); draw(); }), { state: PG, key: 'b', w: 340, h: 50, cls: 'rows' }) : h('div', { class: 'muted' }, 'Clique sur une écurie à gauche pour l\'ajouter.'))),
        h('div', { class: 'row' }, h('button', { class: 'btn ghost', onclick: () => done(null) }, 'Annuler'), h('div', { class: 'grow' }),
          h('button', { class: 'btn pri', disabled: sel.length < 2, onclick: () => safe(async () => { done(await API.post('/custom-pack', { picks: sel.map(x => ({ packId: x.packId, teamId: x.teamId })) })); }) }, 'Utiliser cette grille ▸')));
    }
    draw();
  });
}

async function renderQuick() {
  const PL = PRESET_LEVEL, PT = PL ? presetTitle(PL) : '';
  const f1 = !PL || PL === 'F1', NAME = PL === 'F1' ? 'Grand Prix' : 'Course rapide';
  crumbs(...['Accueil', PT, NAME].filter(Boolean));
  const W = { step: 0, pack: null, team: null, seat: null, event: null, track: null, layout: '', weather: 'auto', hour: '', st: Object.assign({}, STATE.settings), sprint: false };
  let TR = null;
  async function draw() {
    const steps = [f1 ? 'Saison' : 'Voiture', 'Écurie', 'Circuit', 'Réglages'];
    const body = h('div');
    view(h('h1', null, NAME), h('div', { class: 'sub' }, 'Choisis ' + (PL && PL !== 'F1' ? 'ta voiture' : 'l\'année') + ', ton écurie et le circuit. La course s\'ouvre ensuite avec Pure et CSP.'), wizardSteps(steps, W.step, i => { W.step = i; draw(); }), body);
    if (W.step === 0) body.append(!f1 ? null : h('div', { class: 'panel mb' }, h('div', { class: 'row' }, h('div', { class: 'grow' }, h('b', null, 'Grille de la saison, ou ta propre grille ?'), h('div', { class: 'muted small' }, 'Choisis une saison ci-dessous (voitures et pilotes de cette année), ou compose ta grille avec des écuries de plusieurs époques.')),
      h('button', { class: 'btn', onclick: () => safe(async () => { const pk = await customGridModal(); if (pk) { W.pack = pk; W.team = null; W.seat = null; W.livery = null; W.step = 1; draw(); } }) }, 'Plateau personnalisé…'))),
      seasonPicker(async p => { W.pack = await API.get('/pack/' + encodeURIComponent(p.id)); W.st = Object.assign({}, STATE.settings); W.rules = await catRulesInto(W.st, packCat(p.id)); W.step = 1; draw(); }, { selected: W.pack && W.pack.id, only: PL }));
    if (W.step === 1) {
      body.append(h('div', { class: 'row' }, h('h2', { class: 'grow' }, W.pack.title), liveryButton(W.pack, W.livery, l => { W.team = 'own'; W.seat = 0; W.livery = l.skin; W.step = 2; draw(); })),
        h('div', { class: 'sub mb' }, 'Clique sur un pilote pour prendre son baquet.'),
        teamPicker(W.pack, W, (t, s) => { W.team = t.id; W.seat = s; W.livery = null; W.step = 2; draw(); }));
    }
    if (W.step === 2) {
      if (!TR) TR = await API.get('/tracks');
      const cal = W.pack.calendar;
      body.append(h('h2', null, 'Calendrier ' + (W.pack.series ? W.pack.title : W.pack.year)), h('div', { class: 'cal mt' }, cal.map(r => h('div', {
        class: 'rc' + (W.event === r.event ? ' cur' : '') + (r.status === 'missing' ? ' skipped' : ''), style: { cursor: r.status === 'missing' ? 'not-allowed' : 'pointer' },
        onclick: () => { if (r.status === 'missing') return; W.event = r.event; W.track = null; W.sprint = !!r.sprint && W.pack.year >= 2021; W.step = 3; draw(); },
      }, h('div', { class: 'n' }, fmtDate(r.date), r.sprint ? '  · SPRINT' : ''), h('div', { class: 'g' }, flag(r.flag), r.gp.replace('Grand Prix ', 'GP ')),
        h('div', { class: 'muted small' }, r.status === 'missing' ? 'Circuit non installé' : r.trackName)))));
      body.append(h('h2', { class: 'mt2' }, 'Ou un autre circuit installé'), h('div', { class: 'row mt' },
        trackButton(TR.tracks, t => { W.track = t.track; W.layout = t.layout; W.event = null; W.sprint = false; W.step = 3; draw(); }, 'Choisir un circuit ▸')));
    }
    if (W.step === 3) {
      const ev = W.event ? W.pack.calendar.find(r => r.event === W.event) : null;
      body.append(h('div', { class: 'panel' }, h('div', { class: 'row' },
        h('div', { class: 'grow' }, h('h2', null, ev ? ev.gp : 'Course libre'), h('div', { class: 'muted' }, ev ? ev.trackName : (W.track + ' ' + W.layout))),
        ev && ev.sprint && W.pack.year >= 2021 ? h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: W.sprint, onchange: e => { W.sprint = e.target.checked; } }), 'Week-end sprint') : null,
        h('label', { class: 'f' }, 'Heure en arrivant en piste', selectEl([['', 'Heure réelle']].concat(Array.from({ length: 17 }, (_, i) => [i + 8, (i + 8) + ' h'])), W.hour, v => { W.hour = v; })),
        h('label', { class: 'f' }, 'Météo', selectEl(WEATHER, W.weather, v => { W.weather = v; })))),
      rulesNote(W.rules), sections('new-rapide', raceSections(W.st, { noWeather: true, redraw: draw, level: (W.rules || {}).cat === 'f1' || !W.rules ? '' : W.rules.cat })));
    }
    const actions = h('div', { class: 'footer-actions' },
      (BACK = W.step > 0 ? () => { W.step--; draw(); } : null, W.step > 0 ? h('button', { class: 'btn ghost', onclick: () => { W.step--; draw(); } }, '◂ Étape précédente') : h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Accueil')),
      W.step === 3 ? h('button', { class: 'btn pri big', onclick: () => safe(async () => {
        const s = await API.post('/new/quick', { packId: W.pack.id, team: W.team, seat: W.seat, livery: W.livery, event: W.event, track: W.track, layout: W.layout, weather: W.weather === 'auto' ? null : W.weather, hour: W.hour, sprint: W.sprint, settings: W.st });
        await launch(s.id);
      }) }, 'Lancer la course ▸') : null);
    body.append(actions);
  }
  draw();
}

async function renderChampionship() {
  const PL = PRESET_LEVEL, PT = PL ? presetTitle(PL) : '';
  crumbs(...['Accueil', PT, 'Championnat'].filter(Boolean));
  const W = { step: 0, pack: null, team: null, seat: null, rounds: null, st: Object.assign({}, STATE.settings), allTeams: false };
  function draw() {
    const body = h('div');
    view(h('h1', null, 'Championnat'), h('div', { class: 'sub' }, PL && PL !== 'F1' ? 'Une saison complète avec le calendrier, le barème et les règles de ce championnat.' : 'Une saison complète : en F1 avec le vrai calendrier, les vrais pilotes et le barème de l\'époque, ou dans un autre championnat de monoplaces avec ses propres règles.'),
      wizardSteps([PL && PL !== 'F1' ? 'Voiture' : 'Saison', 'Écurie', 'Calendrier', 'Règles et IA'], W.step, i => { W.step = i; draw(); }), body);
    if (W.step === 0) body.append(seasonPicker(async p => { W.pack = await API.get('/pack/' + encodeURIComponent(p.id)); W.st = Object.assign({}, STATE.settings); W.rules = await catRulesInto(W.st, packCat(p.id)); W.rounds = W.pack.calendar.filter(r => r.status !== 'missing' && !r.oval).map(r => r.event); W.step = 1; draw(); }, { only: PL }));
    if (W.step === 1) body.append(h('div', { class: 'row' }, h('h2', { class: 'grow' }, W.pack.title), liveryButton(W.pack, W.livery, l => { W.team = 'own'; W.seat = 0; W.livery = l.skin; W.step = 2; draw(); })),
      h('div', { class: 'sub mb' }, 'Prends le baquet d\'un pilote.'), teamPicker(W.pack, W, (t, s) => { W.team = t.id; W.seat = s; W.livery = null; W.step = 2; draw(); }));
    if (W.step === 2) {
      const missing = W.pack.calendar.filter(r => r.status === 'missing');
      body.append(h('div', { class: 'row' }, h('h2', { class: 'grow' }, W.rounds.length + ' manches'),
        h('button', { class: 'btn sm', onclick: () => { W.rounds = W.pack.calendar.filter(r => r.status !== 'missing').map(r => r.event); draw(); } }, 'Tout'),
        h('button', { class: 'btn sm', onclick: () => { W.rounds = []; draw(); } }, 'Rien')),
      missing.length ? h('div', { class: 'muted small mt' }, 'Non installés (ignorés) : ' + missing.map(r => r.name).join(', ')) : null,
      W.pack.calendar.some(r => r.oval && r.status !== 'missing') ? h('div', { class: 'muted small mt' }, 'Les ovales ne sont pas cochés d\'office : essaie d\'abord une course rapide dessus.') : null,
      h('div', { class: 'cal mt' }, W.pack.calendar.map(r => {
        const on = W.rounds.includes(r.event);
        return h('div', { class: 'rc' + (on ? ' cur' : '') + (r.status === 'missing' ? ' skipped' : ''), style: { cursor: 'pointer' }, onclick: () => {
          if (r.status === 'missing') return;
          W.rounds = on ? W.rounds.filter(x => x !== r.event) : W.pack.calendar.filter(x => x.event === r.event || W.rounds.includes(x.event)).map(x => x.event); draw();
        } }, h('div', { class: 'n' }, fmtDate(r.date), r.sprint ? ' · SPRINT' : ''), h('div', { class: 'g' }, flag(r.flag), r.gp.replace('Grand Prix ', 'GP ')),
        h('div', { class: 'muted small' }, r.status === 'missing' ? 'Non installé' : r.oval ? r.trackName + ' · voitures en version ovale' : r.trackName));
      })));
    }
    if (W.step === 3) {
      const ru = W.pack.rules;
      body.append(rulesNote(W.rules) || '', sections('new-championnat', [['Règlement', h('div', { class: 'panel' }, h('h3', null, 'Règlement ' + (ru.series ? ru.series : W.pack.year)), h('div', { class: 'kv mt' },
        h('b', null, 'Points'), h('span', null, ru.points.join('-') + (ru.series && ru.points.length >= 10 ? '…' : '') + (ru.pole ? ' + ' + ru.pole + ' pt' + (ru.pole > 1 ? 's' : '') + ' pole' : '') + (ru.fastestLap ? ' + ' + (ru.fastestLapPts || 1) + ' pt meilleur tour' : '') + (ru.doubleFinale ? ' · points doubles à la finale' : '')),
        ru.sprint ? h('b', null, 'Sprint') : null, ru.sprint ? h('span', null, ru.sprintPoints.join('-')) : null,
        h('b', null, 'DRS'), h('span', null, ru.drs.label), h('b', null, 'Voiture de sécurité virtuelle'), h('span', null, ru.vsc ? 'Oui' : ru.series ? 'Non' : 'Non (pas encore inventée)'),
        h('b', null, 'Pneus'), h('span', null, ru.tyres + (ru.refuel ? ' · ravitaillement autorisé à l\'époque (ici : plein au départ, comme depuis 2010)' : '')),
        ru.engines ? h('b', null, 'Moteurs') : null, ru.engines ? h('span', null, ru.engines) : null)),
        W.pack.series ? null : h('label', { class: 'check mt' }, h('input', { type: 'checkbox', checked: W.allTeams, onchange: e => { W.allTeams = e.target.checked; } }), 'Inclure les écuries hors saison (ex. Cadillac en 2025)')], ...raceSections(W.st)]));
    }
    body.append(h('div', { class: 'footer-actions' },
      (BACK = W.step > 0 ? () => { W.step--; draw(); } : null, W.step > 0 ? h('button', { class: 'btn ghost', onclick: () => { W.step--; draw(); } }, '◂ Étape précédente') : h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Accueil')),
      W.step === 2 ? h('button', { class: 'btn pri', disabled: !W.rounds.length, onclick: () => { W.step = 3; draw(); } }, 'Suivant ▸') : null,
      W.step === 3 ? h('button', { class: 'btn pri big', onclick: () => safe(async () => {
        const s = await API.post('/new/championship', { packId: W.pack.id, team: W.team, seat: W.seat, livery: W.livery, rounds: W.rounds, settings: W.st, allTeams: W.allTeams });
        await loadState(); go('#/partie/' + s.id);
      }) }, 'Créer le championnat ▸') : null));
  }
  draw();
}
