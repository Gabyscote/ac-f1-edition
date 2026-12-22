'use strict';
// Mode Mon Ecurie : creation.

async function renderMyTeam() {
  crumbs('Accueil', 'Mon Écurie');
  const W = { step: 0, pack: null, name: 'Gaby Racing', color: '#00b4ff', chassis: null, livery: null, mate: null, level: 'normal', st: Object.assign({}, STATE.settings), free: null };
  async function draw() {
    const body = h('div');
    view(h('h1', null, 'Mon Écurie'), h('div', { class: 'sub' }, 'Ta propre équipe en F1 : tu choisis le châssis et la livrée, tu recrutes ton coéquipier et tu développes la voiture avec ton budget.'),
      wizardSteps(['Saison', 'Identité & châssis', 'Livrée', 'Coéquipier', 'Réglages'], W.step, i => { W.step = i; draw(); }), body);
    if (W.step === 0) body.append(seasonPicker(async p => { W.pack = await API.get('/pack/' + encodeURIComponent(p.id)); W.chassis = W.pack.teams[W.pack.teams.length - 1].car; W.step = 1; draw(); }, { series: false }));
    if (W.step === 1) {
      const cars = Array.from(new Map(W.pack.teams.map(t => [t.car, t])).values());
      body.append(h('div', { class: 'form' },
        h('label', { class: 'f' }, 'Nom de l\'écurie', h('input', { type: 'text', value: W.name, oninput: e => { W.name = e.target.value; } })),
        h('label', { class: 'f' }, 'Couleur', h('input', { type: 'color', value: W.color, oninput: e => { W.color = e.target.value; }, style: { height: '40px', width: '80px' } })),
        h('label', { class: 'f' }, 'Difficulté (budget et retard de départ)', seg([['easy', 'Facile'], ['normal', 'Normal'], ['hard', 'Difficile']], W.level, v => { W.level = v; }))),
      h('h2', { class: 'mt2' }, 'Châssis'), h('div', { class: 'muted small mb' }, W.pack.kind === 'single' ? 'Toutes les voitures sont identiques : seule la livrée change.' : 'Chaque écurie a son modèle : choisis la base de ta voiture.'),
      h('div', { class: 'cards' }, cars.map(t => h('div', { class: 'card' + (W.chassis === t.car ? ' sel' : ''), onclick: () => { W.chassis = t.car; W.livery = null; draw(); } },
        h('div', { class: 'stripe', style: { background: t.color } }), h('div', { class: 'ti' }, t.carName), h('div', { class: 'muted small' }, 'Base ' + t.name)))));
    }
    if (W.step === 2) {
      const skins = [];
      for (const t of W.pack.teams) for (const d of t.drivers.concat(t.reserves || [])) if (d.car === W.chassis) skins.push({ skin: d.skin, label: t.name + ' — ' + d.name });
      body.append(h('div', { class: 'muted mb' }, 'Livrée de base (ton nom, ton numéro et ton casque sont ajoutés automatiquement). Astuce : avec l\'app CSP « carpainter », tu peux peindre ta propre livrée sur cette voiture puis la choisir ici.'),
        h('div', { class: 'cards' }, skins.map(s => h('div', { class: 'card' + (W.livery === s.skin ? ' sel' : ''), onclick: () => { W.livery = s.skin; draw(); } },
          h('img', { class: 'pv', src: '/img/car/' + encodeURIComponent(W.chassis) + '/' + encodeURIComponent(s.skin) + '/preview.jpg', loading: 'lazy' }), h('div', { class: 'small' }, s.label)))));
    }
    if (W.step === 3) {
      if (!W.free) {
        const pool = [];
        for (const t of W.pack.teams) { t.drivers.forEach(d => pool.push(Object.assign({ team: t.name, seat: true }, d))); (t.reserves || []).forEach(d => pool.push(Object.assign({ team: t.name + ' (réserve)', seat: false }, d))); }
        W.free = pool.sort((a, b) => (b.rating || 0) - (a.rating || 0));
      }
      body.append(h('div', { class: 'muted mb' }, 'Recrute ton coéquipier. S\'il roulait pour une autre écurie, il est remplacé par un réserviste ou un espoir de F2.'),
        h('table', { class: 'tb' }, h('tr', null, h('th', null, 'Pilote'), h('th', null, 'Écurie actuelle'), h('th', null, 'Niveau'), h('th')),
          W.free.map(d => h('tr', { class: W.mate === d.id ? 'me' : '' }, h('td', null, flag(d.nat), d.name), h('td', { class: 'muted' }, d.team), h('td', null, d.rating ? Math.round(d.rating) : '—'),
            h('td', null, h('button', { class: 'btn sm' + (W.mate === d.id ? ' pri' : ''), onclick: () => { W.mate = d.id; draw(); } }, 'Recruter'))))));
    }
    if (W.step === 4) body.append(raceSettingsForm(W.st), h('h2', { class: 'mt2' }, 'Aides et dégâts de cette carrière'), h('div', { class: 'muted small mb' }, 'Gardés avec la carrière : tu peux avoir des dégâts différents d\'une carrière à l\'autre. Modifiables plus tard dans l\'onglet Réglages de la carrière.'), assistsPanel(W.st));
    body.append(h('div', { class: 'footer-actions' },
      (BACK = W.step > 0 ? () => { W.step--; draw(); } : null, W.step > 0 ? h('button', { class: 'btn ghost', onclick: () => { W.step--; draw(); } }, '◂ Étape précédente') : h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Accueil')),
      W.step > 0 && W.step < 4 ? h('button', { class: 'btn pri', disabled: (W.step === 2 && !W.livery) || (W.step === 3 && !W.mate), onclick: () => { W.step++; draw(); } }, 'Suivant ▸') : null,
      W.step === 4 ? h('button', { class: 'btn pri big', onclick: () => safe(async () => {
        const s = await API.post('/new/myteam', { packId: W.pack.id, teamName: W.name, color: W.color, chassisCar: W.chassis, liverySkin: W.livery, teammate: W.mate, level: W.level, settings: W.st });
        await loadState(); go('#/partie/' + s.id);
      }) }, 'Fonder l\'écurie ▸') : null));
  }
  draw();
}
