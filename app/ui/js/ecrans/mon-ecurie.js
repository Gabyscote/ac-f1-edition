'use strict';
// Mode Mon Ecurie : tes ecuries, puis l'assistant de creation.

const teamSaves = () => (STATE.saves || []).filter(x => x.type === 'myteam').sort((a, b) => (b.updated || 0) - (a.updated || 0));
// tes ecuries deja creees d'abord ; l'assistant ne s'ouvre seul que s'il n'y en a aucune
async function renderMyTeam() {
  await loadState();
  const mine = teamSaves();
  if (!mine.length) return renderNewTeam();
  crumbs('Accueil', 'Mon Écurie');
  view(h('h1', null, 'Mon Écurie'), h('div', { class: 'sub' }, 'Reprends ton écurie là où tu l\'as laissée, ou pars de zéro avec une nouvelle.'),
    h('div', { class: 'cland' },
      h('div', { class: 'cl-main' }, saveTile(mine[0])),
      h('div', { class: 'cl-side' },
        h('div', { class: 'mtile big cl-new', tabindex: 0, onclick: () => { FX.play('select'); renderNewTeam(); } },
          h('span', { class: 'tag' }, 'NOUVELLE ÉCURIE'), h('span', { class: 'ic' }, icon('team', 40)),
          h('div', { class: 'tt' }, 'Fonder une autre écurie'), h('div', { class: 'dd' }, 'Ta livrée, ton coéquipier, tes courses. Tes écuries actuelles sont gardées.'), h('i', { class: 'bar' })),
        mine.length > 1 ? h('div', { class: 'cl-more' }, h('h3', null, 'Tes autres écuries'), h('div', { class: 'sgrid sm' }, mine.slice(1).map(s => saveTile(s)))) : null)));
}

async function renderNewTeam() {
  crumbs('Accueil', 'Mon Écurie');
  const W = { step: 0, pack: null, name: 'Mon Écurie', color: '#00b4ff', chassis: null, livery: null, mate: null, friend: { name: '', number: '' }, level: 'normal', format: 100, rounds: null, st: Object.assign({}, STATE.settings), free: null, own: null };
  // ton ecurie, reconnue dans tes livrees installees
  const idea = await API.get('/ecurie/proposition').catch(() => null);
  if (idea) { W.name = idea.name; W.color = idea.color; }
  const ready = idea ? idea.packs.filter(p => p.ready) : [];
  const pv = (car, skin) => '/img/car/' + encodeURIComponent(car) + '/' + encodeURIComponent(skin) + '/preview.jpg';

  async function pick(id, quick) {
    W.pack = await API.get('/pack/' + encodeURIComponent(id)); W.rounds = null;
    const p = ready.find(x => x.id === id);
    W.chassis = p ? p.livery.car : W.pack.teams[W.pack.teams.length - 1].car;
    W.livery = p ? p.livery.skin : null; W.free = null; W.own = null; W.mate = null;
    await loadOwn();
    W.step = quick && W.livery && W.mate ? 4 : 1; draw();
  }
  async function loadOwn() {
    W.own = await API.get('/ecurie/livrees?car=' + encodeURIComponent(W.chassis) + '&nom=' + encodeURIComponent(W.name)).catch(() => null);
    const m = (idea && W.name === idea.name && W.own && W.own.player && idea.mate) || (W.own && W.own.mates[0]);
    if (m && !W.mate) { W.friend = { name: m.name, number: m.number }; W.mate = 'ami'; }
  }

  async function draw() {
    const body = h('div');
    view(h('h1', null, 'Mon Écurie'), h('div', { class: 'sub' }, 'Ta propre équipe en F1 : tu pars avec la voiture la plus lente et tu la développes course après course, saison après saison.'),
      wizardSteps(['Saison', 'Identité & châssis', 'Livrée', 'Coéquipier', 'Courses', 'Réglages'], W.step, i => { if (i < W.step) { W.step = i; draw(); } }), body);
    if (W.step === 0) {
      if (ready.length) body.append(h('div', { class: 'panel mb' }, h('h2', null, 'Écurie ' + idea.name), h('div', { class: 'muted small' }, 'Tes livrées sont prêtes sur ces saisons. Choisis celle où ton aventure commence.'),
        h('div', { class: 'row mt', style: { flexWrap: 'wrap' } }, ready.map(p => h('button', { class: 'btn' + (p === ready[0] ? ' pri' : ''), title: p.label, onclick: () => safe(() => pick(p.id, true)) }, p.year + ' · ' + p.label + (p.livery.specials.length ? ' · ' + p.livery.specials.length + ' spéciale' + (p.livery.specials.length > 1 ? 's' : '') : ''))))));
      body.append(seasonPicker(p => safe(() => pick(p.id)), { series: false }));
    }
    if (W.step === 1) {
      const cars = Array.from(new Map(W.pack.teams.map(t => [t.car, t])).values());
      body.append(h('div', { class: 'form' },
        h('label', { class: 'f' }, 'Nom de l\'écurie', h('input', { type: 'text', value: W.name, oninput: e => { W.name = e.target.value; } })),
        h('label', { class: 'f' }, 'Couleur', h('input', { type: 'color', value: W.color, oninput: e => { W.color = e.target.value; }, style: { height: '40px', width: '80px' } })),
        h('label', { class: 'f' }, 'Difficulté', seg([['easy', 'Facile'], ['normal', 'Normal'], ['hard', 'Difficile']], W.level, v => { W.level = v; }))),
      h('h2', { class: 'mt2' }, 'Châssis'), h('div', { class: 'muted small mb' }, W.pack.kind === 'single' ? 'Toutes les écuries ont le même modèle : bien développée, ta voiture peut devenir la meilleure.' : 'Chaque écurie a son modèle : choisis la base de ta voiture. Elle ne pourra pas dépasser le niveau de ce châssis.'),
      h('div', { class: 'cards' }, cars.map(t => h('div', { class: 'card' + (W.chassis === t.car ? ' sel' : ''), onclick: () => { W.chassis = t.car; W.livery = null; draw(); } },
        h('div', { class: 'stripe', style: { background: t.color } }), h('div', { class: 'ti' }, t.carName), W.pack.kind === 'single' ? null : h('div', { class: 'muted small' }, 'Base ' + t.name)))));
    }
    if (W.step === 2) {
      const mine = W.own && W.own.player ? W.own.player.all.filter(x => !x.circuit) : [];
      const sp = W.own && W.own.player ? W.own.player.specials.length : 0;
      const skins = mine.map(x => ({ skin: x.skin, label: 'À toi — ' + x.name }));
      for (const t of W.pack.teams) for (const d of t.drivers.concat(t.reserves || [])) if (d.car === W.chassis) skins.push({ skin: d.skin, label: t.name + ' — ' + d.name });
      if (!W.livery && skins.length) W.livery = skins[0].skin;
      body.append(h('div', { class: 'muted mb' }, mine.length ? 'Ta livrée de toute la saison.' + (sp ? ' ' + sp + ' livrée' + (sp > 1 ? 's' : '') + ' spéciale' + (sp > 1 ? 's' : '') + ' trouvée' + (sp > 1 ? 's' : '') + ' : elle' + (sp > 1 ? 's' : '') + ' se mettra' + (sp > 1 ? 'ont' : '') + ' toute' + (sp > 1 ? 's' : '') + ' seule' + (sp > 1 ? 's' : '') + ' à la bonne course.' : '')
        : 'Aucune livrée à toi au nom de « ' + W.name + ' » sur cette voiture : choisis une livrée de base (ton nom, ton numéro et ton casque sont ajoutés).'),
        h('div', { class: 'cards' }, skins.map(s => h('div', { class: 'card' + (W.livery === s.skin ? ' sel' : ''), onclick: () => { W.livery = s.skin; draw(); } },
          h('img', { class: 'pv', src: pv(W.chassis, s.skin), loading: 'lazy' }), h('div', { class: 'small' }, s.label)))));
    }
    if (W.step === 3) {
      if (!W.free) {
        const pool = [];
        for (const t of W.pack.teams) { t.drivers.forEach(d => pool.push(Object.assign({ team: t.name, seat: true }, d))); (t.reserves || []).forEach(d => pool.push(Object.assign({ team: t.name + ' (réserve)', seat: false }, d))); }
        W.free = pool.sort((a, b) => (b.rating || 0) - (a.rating || 0));
      }
      const friend = h('div', { class: 'panel mb' }, h('h3', null, 'Un ami'), h('div', { class: 'muted small' }, 'Un pilote à toi, conduit par l\'ordinateur. S\'il a sa livrée sur cette voiture, il roule avec.'),
        h('div', { class: 'row mt' }, h('input', { type: 'text', placeholder: 'Nom du pilote', value: W.friend.name, oninput: e => { W.friend.name = e.target.value; } }), h('input', { type: 'text', placeholder: 'N°', value: W.friend.number, style: { width: '80px', minWidth: 0 }, oninput: e => { W.friend.number = e.target.value; } }),
          h('button', { class: 'btn sm' + (W.mate === 'ami' ? ' pri' : ''), onclick: () => { if (!W.friend.name.trim()) return toast('Écris son nom'); W.mate = 'ami'; draw(); } }, W.mate === 'ami' ? 'Recruté ✓' : 'Recruter')));
      body.append(friend, h('div', { class: 'muted mb' }, 'Ou un pilote du plateau : il est remplacé dans son écurie par un réserviste ou un espoir de F2. Meilleur pilote, plus gros salaire.'),
        h('table', { class: 'tb' }, h('tr', null, h('th', null, 'Pilote'), h('th', null, 'Écurie actuelle'), h('th', null, 'Niveau'), h('th')),
          W.free.map(d => h('tr', { class: W.mate === d.id ? 'me' : '' }, h('td', null, flag(d.nat), d.name), h('td', { class: 'muted' }, d.team), h('td', null, d.rating ? Math.round(d.rating) : '—'),
            h('td', null, h('button', { class: 'btn sm' + (W.mate === d.id ? ' pri' : ''), onclick: () => { W.mate = d.id; draw(); } }, 'Recruter'))))));
    }
    const cal = W.pack ? (W.pack.calendar || []).filter(r => r.status !== 'missing') : [], target = formatTarget(cal.length, W.format);
    if (W.step === 4) {
      if (!W.rounds) W.rounds = target >= cal.length ? cal.map(r => r.event) : [];
      body.append(h('h2', null, 'Longueur de la saison'), seg([[25, '25 %'], [50, '50 %'], [75, '75 %'], [100, '100 %']], W.format, v => { W.format = +v; W.rounds = null; draw(); }),
        target < cal.length ? h('div', { class: 'mt2' }, circuitGrid(cal, target, W, draw)) : h('div', { class: 'muted mt' }, 'Les ' + cal.length + ' Grands Prix de la saison seront courus. Choisis un pourcentage plus petit pour sélectionner tes courses.'));
    }
    if (W.step === 5) {
      const m = W.mate === 'ami' ? W.friend.name : ((W.free || []).find(d => d.id === W.mate) || {}).name;
      body.append(sections('new-ecurie', [['Ton écurie', h('div', { class: 'split' }, h('div', { class: 'panel' }, h('h2', null, W.name), h('div', { class: 'kv mt' },
          h('b', null, 'Saison'), h('span', null, W.pack.title || W.pack.label), h('b', null, 'Pilotes'), h('span', null, STATE.profile.name + ' et ' + m), h('b', null, 'Courses'), h('span', null, W.rounds.length + ' sur ' + cal.length)),
          h('label', { class: 'f mt' }, 'Difficulté', seg([['easy', 'Facile'], ['normal', 'Normal'], ['hard', 'Difficile']], W.level, v => { W.level = v; }))),
        W.livery ? h('div', { class: 'panel' }, h('img', { class: 'pv', src: pv(W.chassis, W.livery), style: { height: '230px' } })) : null)],
      ...raceSections(W.st, { vie: true }), ['Aides et dégâts', h('div', { class: 'muted small mb' }, 'Gardés avec la carrière : tu peux avoir des dégâts différents d\'une carrière à l\'autre. Modifiables plus tard dans l\'onglet Réglages de la carrière.'), assistsPanel(W.st)]]));
    }
    body.append(h('div', { class: 'footer-actions' },
      (BACK = W.step > 0 ? () => { W.step--; draw(); } : teamSaves().length ? renderMyTeam : null, W.step > 0 ? h('button', { class: 'btn ghost', onclick: () => { W.step--; draw(); } }, '◂ Étape précédente') : h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Accueil')),
      W.step > 0 && W.step < 5 ? h('button', { class: 'btn pri', disabled: W.step === 4 && W.rounds.length !== target, onclick: () => safe(async () => {
        if (W.step === 1) await loadOwn();
        if (W.step === 2 && !W.livery) return toast('Choisis une livrée');
        if (W.step === 3 && !W.mate) return toast('Choisis un coéquipier');
        W.step++; draw();
      }) }, 'Suivant ▸') : null,
      W.step === 5 ? h('button', { class: 'btn pri big', onclick: () => safe(async () => {
        const s = await API.post('/new/myteam', { packId: W.pack.id, teamName: W.name, color: W.color, chassisCar: W.chassis, liverySkin: W.livery, teammate: W.mate === 'ami' ? null : W.mate, customMate: W.mate === 'ami' ? W.friend : null, level: W.level, format: W.format, rounds: W.rounds, settings: W.st });
        await loadState(); HUB_TAB = 'team'; go('#/partie/' + s.id);
      }) }, 'Fonder l\'écurie ▸') : null));
  }
  draw();
}
