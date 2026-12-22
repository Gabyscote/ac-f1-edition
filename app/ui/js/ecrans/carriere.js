'use strict';
// Carriere pilote : tes carrieres, puis l'assistant de creation.

// categories d'une carriere (la ou elle a ete lancee + la saison en cours) ; anciennes sauvegardes : F1 + niveau actuel
function careerCats(sv) { const c = sv.card || {}; return c.cats || ['f1', LEVEL_CAT[c.level] || 'f1']; }
function careerSavesOf(cat) { return STATE.saves.filter(x => x.type === 'career' && (!cat || careerCats(x).includes(cat))).sort((a, b) => (b.updated || 0) - (a.updated || 0)); }
// tes carrieres en grand, et la nouvelle carriere
async function renderCareer() {
  await loadState();
  const cc = CAREER_CAT ? catById(CAREER_CAT) : null;
  const mine = careerSavesOf(CAREER_CAT);
  if (!mine.length) return renderNewCareer();
  crumbs(...['Accueil', cc && cc.name, 'Carrière pilote'].filter(Boolean));
  const ladder = h('div', { class: 'ladder' }, careerLadder(cc || catById('f1')).map(x => h('span', { class: x.on ? 'on' : '', style: { '--lc': x.color } }, x.l)));
  view(h('h1', null, 'Carrière pilote' + (cc ? ' · ' + cc.name : '')), h('div', { class: 'sub' }, cc ? MODES.career.d(cc) + ' Seules tes carrières de cette catégorie sont ici.' : 'Toutes tes carrières de monoplace.'),
    h('div', { class: 'cland' },
      h('div', { class: 'cl-main' }, saveTile(mine[0])),
      h('div', { class: 'cl-side' },
        h('div', { class: 'mtile big cl-new', tabindex: 0, onclick: () => { FX.play('select'); renderNewCareer(); } },
          h('span', { class: 'tag' }, 'NOUVELLE CARRIÈRE'), h('span', { class: 'ic' }, icon('career', 40)),
          h('div', { class: 'tt' }, 'Commencer un nouveau parcours'), h('div', { class: 'dd' }, 'Ton pilote, ton casque, ton numéro, puis une première écurie. Les bonnes saisons t\'ouvrent les meilleures places.'), ladder, h('i', { class: 'bar' })),
        mine.length > 1 ? h('div', { class: 'cl-more' }, h('h3', null, 'Tes autres carrières'), h('div', { class: 'sgrid sm' }, mine.slice(1).map(s => saveTile(s)))) : null)));
}

async function renderNewCareer() {
  const CC = CAREER_CAT;
  crumbs(...['Accueil', CC && catById(CC).name, 'Carrière pilote'].filter(Boolean));
  await loadState();
  const tpls = await API.get('/career/templates' + (CC ? '?cat=' + CC : ''));
  const ccName = CC ? catById(CC).name : 'F1';
  const W = { step: 0, tpl: null, stages: null, team: null, seat: null, realistic: true, st: Object.assign({}, STATE.settings), firstPack: null, format: 100, rounds: null };
  const p = STATE.profile;
  async function loadFirst() {
    const s = W.stages[0];
    W.firstPack = s.level === 'F1' ? await API.get('/pack/' + encodeURIComponent(s.packId)) : await API.get('/junior/' + s.level);
  }
  async function draw() {
    const body = h('div');
    view(h('h1', null, 'Carrière pilote' + (CC ? ' · ' + ccName : '')), h('div', { class: 'sub' }, 'Ton pilote, ton casque, ton numéro — et un parcours saison après saison. Les bonnes saisons t\'ouvrent les meilleures écuries.'),
      wizardSteps(['Mon pilote', 'Parcours', 'Format & circuits', 'Première écurie', 'Réglages'], W.step, i => { W.step = i; draw(); }), body);
    if (W.step === 0) {
      body.append(h('div', { class: 'panel' }, h('div', { class: 'row' },
        h('div', { class: 'grow' }, h('div', { class: 'h', style: { fontSize: '30px', fontStyle: 'italic' } }, p.name, ' ', h('span', { class: 'red' }, '#' + p.number)),
          h('div', { class: 'muted' }, flag(p.nat), NATS[p.nat] || p.nat, ' · casques personnalisés : ', Object.keys(p.helmets || {}).length + Object.keys(p.cspHelmets || {}).length)),
        h('button', { class: 'btn', onclick: () => go('#/pilote') }, 'Modifier mon pilote / casque'))),
      h('div', { class: 'muted small mt' }, 'Ton nom et ton numéro apparaissent en course et dans Content Manager. Ton casque est appliqué sur chaque livrée que tu pilotes, et ta livrée change automatiquement quand tu changes d\'écurie.'));
    }
    if (W.step === 1) {
      if (!tpls.length) body.append(h('div', { class: 'empty' }, 'Aucune voiture de ' + ccName + ' installée : installe-en une (Catégories › Trouver) pour lancer une carrière dans cette catégorie.'));
      body.append(h('div', { class: 'cards' }, tpls.map(t => h('div', { class: 'card' + (W.tpl === t.id ? ' sel' : ''), onclick: () => { W.tpl = t.id; W.stages = JSON.parse(JSON.stringify(t.stages)); draw(); } },
        h('div', { class: 'ti' }, t.title), h('div', { class: 'muted small mt' }, t.desc), h('div', { class: 'row mt' }, h('span', { class: 'badge' }, t.stages.length + ' saisons'))))));
      if (W.stages) {
        const fam = p => p.kind === 'multi' ? 'Voitures d\'époque (S2, CIM…)' : (p.source || 'Mono-modèle');
        const fams = Array.from(new Set(STATE.packs.map(fam)));
        body.append(h('h2', { class: 'mt2' }, 'Ton parcours'), h('div', { class: 'muted small' }, 'Pour chaque saison, choisis l\'année et les voitures. Tu peux aussi ajouter, retirer ou déplacer des saisons.'),
          h('div', { class: 'row mt' }, h('span', { class: 'muted' }, 'Mêmes voitures pour toute la carrière :'), fams.map(f => h('button', { class: 'btn sm', onclick: () => {
            for (const st of W.stages) if (st.level === 'F1') { const pk = STATE.packs.find(p => p.year === st.year && fam(p) === f); if (pk) st.packId = pk.id; }
            draw();
          } }, f))),
          h('div', { class: 'col mt' }, W.stages.map((s, i) => h('div', { class: 'panel tight row' },
            h('span', { class: 'badge red' }, 'Saison ' + (i + 1)), stageEditor(s, draw),
            h('span', { class: 'muted small' }, i === 0 ? 'écurie au choix' : s.team === 'offers' ? 'selon tes offres' : 'écurie au choix'), s.dynamic ? h('span', { class: 'badge blue' }, 'mercato dynamique') : null,
            h('button', { class: 'btn sm', title: 'Monter', disabled: i === 0, onclick: () => { W.stages.splice(i - 1, 0, W.stages.splice(i, 1)[0]); draw(); } }, '▲'),
            h('button', { class: 'btn sm', title: 'Descendre', disabled: i === W.stages.length - 1, onclick: () => { W.stages.splice(i + 1, 0, W.stages.splice(i, 1)[0]); draw(); } }, '▼'),
            h('button', { class: 'btn sm', disabled: W.stages.length <= 1, onclick: () => { W.stages.splice(i, 1); draw(); } }, 'Retirer')))),
          h('div', { class: 'row mt' }, h('span', { class: 'muted' }, 'Ajouter :'),
            selectEl([['', '— Saison F1 —']].concat(STATE.packs.map(p => [p.id, p.title])), '', v => { if (!v) return; const pk = STATE.packs.find(p => p.id === v); W.stages.push({ level: 'F1', packId: v, year: pk.year, team: 'offers' }); draw(); }),
            selectEl([['', '— Formation —']].concat(STATE.juniors.map(j => [j.level, j.title + ' (' + j.carName + ')'])), '', v => { if (!v) return; const y = (W.stages[W.stages.length - 1] || {}).year || 2025; W.stages.push({ level: v, year: y, team: 'choose' }); draw(); })));
      }
    }
    if (W.step === 2) {
      if (!W.firstPack) await loadFirst();
      const cal = (W.firstPack.calendar || []).filter(r => r.status !== 'missing');
      const target = formatTarget(cal.length, W.format);
      if (!W.rounds) W.rounds = target >= cal.length ? cal.map(r => r.event) : [];
      W.target = cal.length ? target : null;
      body.append(h('h2', null, 'Format de saison'), h('div', { class: 'muted small' }, 'Le nombre de courses est calculé d\'après le calendrier de chaque saison. Il s\'applique à toutes les saisons de ta carrière.'),
        seg([[25, '25 %'], [50, '50 %'], [75, '75 %'], [100, '100 %']], W.format, v => { W.format = +v; W.rounds = null; draw(); }));
      if (cal.length && target < cal.length) body.append(h('h2', { class: 'mt2' }, 'Circuits de ta première saison'), circuitGrid(cal, target, W, draw),
        h('div', { class: 'muted small mt' }, 'Pour chaque nouvelle saison de ta carrière, tu choisiras de nouveau tes circuits.'));
    }
    if (W.step === 3) {
      if (!W.firstPack) await loadFirst();
      body.append(h('h2', null, W.firstPack.title || W.firstPack.label),
        h('label', { class: 'check mt mb' }, h('input', { type: 'checkbox', checked: W.realistic, onchange: e => { W.realistic = e.target.checked; } }), 'Réputation de débutant (tu commences en bas de l\'affiche, les offres viennent avec les résultats)'),
        teamPicker(W.firstPack, W, (t, s) => { W.team = t.id; W.seat = s; W.step = 4; draw(); }));
    }
    if (W.step === 4 && W.stages && W.rulesFor !== W.stages[0].level) { W.rulesFor = W.stages[0].level; W.st = Object.assign({}, STATE.settings); W.rules = await catRulesInto(W.st, LEVEL_CAT[W.stages[0].level] || 'f1'); }
    if (W.step === 4) body.append(rulesNote(W.rules, true), raceSettingsForm(W.st), h('h2', { class: 'mt2' }, 'Aides et dégâts de cette carrière'), h('div', { class: 'muted small mb' }, 'Gardés avec la carrière : tu peux avoir des dégâts différents d\'une carrière à l\'autre. Modifiables plus tard dans l\'onglet Réglages de la carrière.'), assistsPanel(W.st));
    body.append(h('div', { class: 'footer-actions' },
      (BACK = W.step > 0 ? () => { W.step--; draw(); } : null, W.step > 0 ? h('button', { class: 'btn ghost', onclick: () => { W.step--; draw(); } }, '◂ Étape précédente') : h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Accueil')),
      W.step < 3 ? h('button', { class: 'btn pri', disabled: (W.step === 1 && !W.stages) || (W.step === 2 && W.target && W.rounds && W.rounds.length !== W.target), onclick: () => { if (W.step === 1) { W.firstPack = null; W.rounds = null; } W.step++; draw(); } }, 'Suivant ▸') : null,
      W.step === 4 ? h('button', { class: 'btn pri big', onclick: () => safe(async () => {
        const rounds = W.rounds && W.rounds.length && W.stages[0].level === 'F1' ? W.rounds : null;
        const s = await API.post('/new/career', { stages: W.stages, team: W.team, seat: W.seat, realistic: W.realistic, settings: W.st, template: W.tpl, format: W.format, rounds, cat: CC || undefined });
        await loadState(); go('#/partie/' + s.id);
      }) }, 'Commencer ma carrière ▸') : null));
  }
  draw();
}

// ------------------------------------------------------------------ carriere multi-categories : programmes en parallele
// panneau ajoute a l'onglet Carriere d'une partie : agenda commun, programmes signes, offres selon la reputation
function careerProgrammes(s) {
  const box = h('div', { class: 'panel mt progs' }, h('h3', null, 'Programmes en parallèle'), h('div', { class: 'muted small mt' }, 'Chargement…'));
  safe(async () => {
    const info = await API.get('/v2/career/' + encodeURIComponent(s.id));
    const kids = [h('div', { class: 'row' }, h('h3', { class: 'grow' }, 'Programmes en parallèle'), h('span', { class: 'muted small' }, 'Réputation ' + info.rep + ' / 100'))];
    if (info.agenda.length > 1 || info.programmes.length) {
      kids.push(h('div', { class: 'agenda mt' }, info.agenda.map((a, i) => h('div', { class: 'ag' + (i === 0 ? ' first' : ''), style: { '--lc': a.kind === 'main' ? catColor(a.cat) : a.color }, onclick: () => go(a.href) },
        h('span', { class: 'd' }, a.date ? fmtDate(a.date).replace(/ \d{4}$/, '') : ''),
        h('span', { class: 'l' }, a.kind === 'main' ? catById(a.cat).short : a.label),
        h('span', { class: 'g' }, flag(a.flag), a.name), h('span', { class: 'muted small' }, 'manche ' + a.round + (a.total ? '/' + a.total : '')),
        i === 0 ? h('b', { class: 'nx' }, 'PROCHAINE ▸') : null))));
    }
    if (info.programmes.length) kids.push(h('div', { class: 'col mt' }, info.programmes.map(p => h('div', { class: 'prog', style: { '--lc': p.color }, onclick: () => go(p.href) },
      h('span', { class: 'ecls', style: { '--c': p.color } }, p.clsLabel), h('div', { class: 'grow' }, h('b', null, p.team || p.name), h('div', { class: 'muted small' }, (p.car || '') + ' · ' + p.summary)),
      h('span', { class: 'pos' }, p.pos ? 'P' + p.pos : '—'), h('button', { class: 'btn sm' }, 'Ouvrir ▸')))));
    const offers = info.offers.filter(o => !o.busy);
    if (offers.length) {
      kids.push(h('div', { class: 'muted small mt' }, 'Des écuries d\'endurance et de GT te proposent un volant en plus de ta saison. Tu cours les deux en même temps : l\'agenda commun te dit quelle course vient ensuite.'));
      kids.push(h('div', { class: 'offers mt' }, offers.map(o => h('div', { class: 'offer' + (o.open ? '' : ' locked'), style: { '--lc': o.color } },
        h('div', { class: 'row' }, h('span', { class: 'ecls', style: { '--c': o.color } }, o.label), h('span', { class: 'muted small grow' }, o.seriesName)),
        o.open ? h('div', { class: 'col', style: { gap: '6px', marginTop: '10px' } }, o.teams.map(t => h('button', { class: 'oteam', onclick: () => signOffer(s, o, t) },
          h('img', { src: t.preview, alt: '', onerror: 'this.style.visibility="hidden"' }), h('span', null, h('b', null, t.team), h('small', null, t.carName + (t.number ? ' · #' + t.number : ''))), h('em', null, 'Signer ▸'))))
          : h('div', { class: 'muted small mt' }, 'Il faut ' + o.need + ' de réputation (tu as ' + info.rep + ') : gagne des courses pour recevoir cette offre.')))));
    } else if (!info.offers.length) kids.push(h('div', { class: 'muted small mt' }, 'Installe des Hypercar, LMP2, LMP3 ou GT3 pour recevoir des offres d\'endurance et de GT en parallèle de ta carrière.'));
    box.replaceChildren(...kids);
  });
  return box;
}
// bandeau en haut de la prochaine course d'une carriere : programmes en parallele et nouvelles offres
function careerStrip(s) {
  const box = h('div', { class: 'cstrip' });
  API.get('/v2/career/' + encodeURIComponent(s.id)).then(info => {
    const open = info.offers.filter(o => o.open && !o.busy);
    if (!info.programmes.length && !open.length) { box.remove(); return; }
    const nextProg = info.agenda.find(a => a.kind === 'prog');
    box.append(...[h('b', null, info.programmes.length ? 'AUSSI CETTE SAISON' : 'NOUVELLE OFFRE'),
      ...info.programmes.map(p => h('span', { class: 'ecls', style: { '--c': p.color } }, p.clsLabel + (p.team ? ' · ' + p.team : '') + (p.pos ? ' · P' + p.pos : ''))),
      !info.programmes.length ? h('span', null, open.map(o => o.label).join(', ') + ' : un volant t\'attend en plus de ta saison') : null,
      nextProg ? h('span', { class: 'muted' }, 'prochaine : ' + nextProg.name + (nextProg.date ? ' (' + fmtDate(nextProg.date).replace(/ \d{4}$/, '') + ')' : '')) : null,
      h('span', { class: 'grow' }),
      h('button', { class: 'btn sm', onclick: () => go(nextProg && info.programmes.length ? nextProg.href : '#/partie/' + encodeURIComponent(s.id) + '/career') }, info.programmes.length ? 'Ouvrir ▸' : 'Voir les offres ▸')].filter(Boolean));
  }).catch(() => box.remove());
  return box;
}
function signOffer(s, o, t) {
  const ov = h('div', { class: 'overlay' }, h('div', { class: 'modal sign', style: { '--lc': o.color } },
    h('div', { class: 'k' }, 'OFFRE DE CONTRAT · ' + o.seriesName.toUpperCase()),
    h('h2', null, t.team), h('div', { class: 'row mt' }, clsBadge(o.cls), h('span', { class: 'muted' }, t.carName)),
    h('img', { class: 'pv', src: t.preview, alt: '', onerror: 'this.remove()' }),
    h('p', { class: 'muted' }, 'Tu gardes ta saison actuelle et tu ajoutes ce championnat : chaque course se joue quand tu veux, l\'agenda commun te montre la prochaine.'),
    h('div', { class: 'row mt', style: { justifyContent: 'flex-end' } },
      h('button', { class: 'btn ghost', onclick: () => { ov.remove(); FX.play('back'); } }, 'Plus tard'),
      h('button', { class: 'btn pri big', onclick: () => safe(async () => {
        const p = await API.post('/v2/career/' + encodeURIComponent(s.id) + '/programme', { cls: o.cls, car: t.car, skin: t.skin, team: t.team });
        ov.remove(); FX.play('ok'); toast('Contrat signé : ' + p.name, true); go('#/endurance/' + encodeURIComponent(p.id));
      }) }, 'Signer le contrat ▸'))));
  document.body.append(ov);
}
