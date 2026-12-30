'use strict';
// Partie : carriere, contrat, statistiques, ecurie, reglages.

// Records personnels : series, plus belle remontee, premieres fois
function recordsBlock(d) {
  const r = d.records;
  if (!r) return null;
  const tile = (k, v, sub) => h('div', { class: 'tile' }, h('div', { class: 'k' }, k), h('div', { class: 'v' }, String(v)), sub ? h('div', { class: 'sub2' }, sub) : null);
  const at = x => x ? (x.gp || '').replace('Grand Prix ', 'GP ') + ' · ' + x.season : 'pas encore';
  return h('div', { class: 'tiles' },
      tile('Victoires d\'affilée', r.winRun), tile('Podiums d\'affilée', r.podRun), tile('Courses dans les points d\'affilée', r.ptsRun),
      tile('Plus belle remontée', r.comeback ? '+' + r.comeback.gain : '—', r.comeback ? 'P' + r.comeback.from + ' → P' + r.comeback.to + ' · ' + at(r.comeback) : null),
      tile('Première victoire', r.firstWin ? '✓' : '—', at(r.firstWin)), tile('Premier podium', r.firstPodium ? 'P' + r.firstPodium.pos : '—', at(r.firstPodium)),
      tile('Première pole', r.firstPole ? '✓' : '—', at(r.firstPole)));
}

// Statistiques de toute la carriere (saisons archivees + saison en cours)
// volets remplis par la meme requete : chiffres, records, saison par saison, circuit par circuit
function statsSections(s) {
  const load = () => h('div', { class: 'panel' }, h('div', { class: 'muted small' }, 'Chargement…'));
  const box = load(), records = load(), bySeason = load(), byTrack = load();
  API.get('/save/' + s.id + '/stats').then(d => {
    const t = d.totals;
    const pct = (a, b) => b ? Math.round(a * 100 / b) + ' %' : '—';
    const tile = (k, v, sub) => h('div', { class: 'tile' }, h('div', { class: 'k' }, k), h('div', { class: 'v' }, String(v)), sub ? h('div', { class: 'sub2' }, sub) : null);
    box.replaceChildren(h('div', { class: 'tiles five' }, tile('Grands Prix', t.starts), tile('Victoires', t.wins, pct(t.wins, t.starts)), tile('Podiums', t.podiums, pct(t.podiums, t.starts)), tile('Poles', t.poles, t.frontRows + ' en 1re ligne'),
        tile('Meilleurs tours', t.fastest), tile('Points', t.points), tile('Abandons', t.dnf, pct(t.dnf, t.starts)), tile('Vs coéquipiers', t.beatMate + ' / ' + t.mateDuels, pct(t.beatMate, t.mateDuels)),
        tile('Meilleur résultat', t.best ? 'P' + t.best : '—'), tile('Victoires en sprint', t.sprintWins)));
    const none = h('div', { class: 'muted small' }, 'Rien à montrer avant la première course.');
    records.replaceChildren(recordsBlock(d) || none.cloneNode(true));
    bySeason.replaceChildren(...[
      d.seasons.length ? h('table', { class: 'tb' }, h('tr', null, h('th', null, 'Saison'), h('th', null, 'Écurie'), h('th', null, 'Classement'), h('th', null, 'Points'), h('th', null, 'GP'), h('th', null, 'Victoires'), h('th', null, 'Podiums'), h('th', null, 'Poles'), h('th', null, 'MT'), h('th', null, 'Abandons')),
        d.seasons.map(x => h('tr', null, h('td', null, x.label, x.current ? h('small', { class: 'muted' }, ' (en cours)') : null), h('td', null, x.team || '—'), h('td', null, x.champ ? (x.champ === 1 && !x.current ? '🏆 ' : '') + 'P' + x.champ : '—'), h('td', null, x.points != null ? x.points : '—'), h('td', null, x.starts), h('td', null, x.wins), h('td', null, x.podiums), h('td', null, x.poles), h('td', null, x.fastest), h('td', null, x.dnf)))) : none,
      d.mates && d.mates.length ? h('h3', { class: 'mt2' }, 'Duels avec tes coéquipiers') : null,
      d.mates && d.mates.length ? h('table', { class: 'tb mt' }, h('tr', null, h('th', null, 'Coéquipier'), h('th', null, 'Écurie'), h('th', null, 'Toi'), h('th', null, 'Lui')),
        d.mates.map(m => h('tr', null, h('td', null, m.name), h('td', { class: 'muted' }, m.team), h('td', { style: { color: m.me > m.him ? 'var(--ok)' : '' } }, m.me), h('td', { style: { color: m.him > m.me ? 'var(--red)' : '' } }, m.him)))) : null,
      d.teams && d.teams.length > 1 ? h('h3', { class: 'mt2' }, 'Par écurie') : null,
      d.teams && d.teams.length > 1 ? h('table', { class: 'tb mt' }, h('tr', null, h('th', null, 'Écurie'), h('th', null, 'GP'), h('th', null, 'Victoires'), h('th', null, 'Podiums'), h('th', null, 'Points')),
        d.teams.map(t => h('tr', null, h('td', null, t.team), h('td', null, t.starts), h('td', null, t.wins), h('td', null, t.podiums), h('td', null, t.points)))) : null,
    ].filter(Boolean));
    byTrack.replaceChildren(d.circuits.length ? h('table', { class: 'tb' }, h('tr', null, h('th', null, 'Grand Prix'), h('th', null, 'Courses'), h('th', null, 'Victoires'), h('th', null, 'Meilleur résultat'), h('th', null, 'Meilleur tour en qualif')),
        d.circuits.map(c => h('tr', null, h('td', null, flag(c.flag), ' ', (c.gp || c.name || '').replace('Grand Prix ', 'GP ')), h('td', null, c.starts), h('td', null, c.wins), h('td', null, c.best ? 'P' + c.best : 'AB'), h('td', { class: 'muted' }, c.bestQ ? fmtT(c.bestQ) + ' (' + c.bestQYear + ')' : '—')))) : none.cloneNode(true));
  }).catch(() => { for (const b of [box, records, bySeason, byTrack]) b.textContent = 'Statistiques indisponibles.'; });
  return [['Statistiques', box], ['Records', records], ['Par saison', bySeason], ['Par circuit', byTrack]];
}

// Contrat et confiance de l'ecurie
function contractPanel(s) {
  const c = s.career, k = c && c.contract;
  if (!k || !s.season || (s.season.level && s.season.level !== 'F1')) return null;
  const tr = s.season.trust != null ? s.season.trust : 60;
  const ob = s.season.objective;
  const col = tr >= 60 ? 'var(--ok, #2ecc71)' : tr >= 30 ? '#f5c400' : '#e10600';
  return h('div', { class: 'panel' }, h('h3', null, 'Contrat'),
    h('div', { class: 'kv mt' }, h('b', null, 'Écurie'), h('span', null, k.teamName || k.team),
      h('b', null, 'Durée'), h('span', null, k.years + ' saison' + (k.years > 1 ? 's' : '') + ' · ' + (k.left > 0 ? 'encore ' + k.left + ' après celle-ci' : 'se termine en fin de saison')),
      c.salary != null || (s.dev && s.dev.salary != null) ? h('b', null, 'Salaire') : null, c.salary != null || (s.dev && s.dev.salary != null) ? h('span', null, ((s.dev && s.dev.salary) || c.salary) + ' M€ par course') : null,
      ob ? h('b', null, 'Objectif') : null, ob ? h('span', null, ob.label + ' (prime ' + ob.bonus + ' M€)') : null,
      h('b', null, 'Confiance de l\'écurie'), h('span', null, h('div', { class: 'bar', style: { width: '200px', display: 'inline-block' } }, h('i', { style: { width: tr + '%', background: col } })), ' ', tr + ' / 100')),
    h('div', { class: 'muted small mt' }, tr < 30 ? 'Attention : si l\'objectif est raté avec une confiance aussi basse, ton contrat ne sera pas renouvelé.' : k.left > 0 ? 'Contrat en cours : ta place est garantie la saison prochaine si la confiance reste correcte.' : 'Fin de contrat cette saison : tes résultats décideront de la prolongation.'));
}

function hubCareer(s, body) {
  const c = s.career;
  // totaux de carriere = saisons terminees + saison en cours (le total n'est mis a jour qu'en fin de saison)
  const meNow = !s.seasonOver && s.standings && (s.standings.drivers || []).find(d => d.id === 'player');
  const cur = meNow || { wins: 0, podiums: 0, poles: 0 };
  const tot = k => (c[k] || 0) + (cur[k] || 0);
  const curTxt = k => cur[k] ? h('small', { class: 'muted' }, ' (dont ' + cur[k] + ' cette saison)') : null;
  const moves = c.lastMoves && c.lastMoves.length, feed = s.feed && s.feed.length, contract = contractPanel(s);
  body.append(sections('partie-carriere', [['Bilan', h('div', { class: 'split' },
    h('div', { class: 'panel' }, h('h2', null, c.title), h('div', { class: 'kv mt' }, h('b', null, 'Saison'), h('span', null, (c.stageIdx + 1) + ' / ' + c.path.length),
      h('b', null, 'Réputation'), h('span', null, h('div', { class: 'bar', style: { width: '200px', display: 'inline-block' } }, h('i', { style: { width: c.rep + '%' } })), ' ', c.rep),
      h('b', null, 'Titres'), h('span', null, c.titles || 0), h('b', null, 'Victoires'), h('span', null, tot('wins'), curTxt('wins')), h('b', null, 'Podiums'), h('span', null, tot('podiums'), curTxt('podiums')), h('b', null, 'Poles'), h('span', null, tot('poles'), curTxt('poles'))),
      s.status ? h('div', { class: 'mt' }, h('h3', null, 'Statut dans l\'écurie'), h('div', { class: 'row mt' }, h('span', { class: 'badge ' + (s.status.level === 1 ? 'ok' : s.status.level === 2 ? 'red' : '') }, s.status.label), h('span', { class: 'muted small' }, 'Duels contre ton coéquipier : ' + s.status.duels.me + ' - ' + s.status.duels.mate)), h('div', { class: 'muted small mt' }, s.status.desc)) : null),
    h('div', { class: 'panel' }, h('h3', null, 'Palmarès'), (s.history || []).length ? h('table', { class: 'tb mt' }, (s.history || []).map((x, i) => { const ar = (s.archives || []).includes(i); return h('tr', { class: ar ? 'clk' : '', title: ar ? 'Voir cette saison' : '', onclick: ar ? () => { ARCH_SEL = i; renderHub(s.id, 'archives'); } : null }, h('td', null, x.label, x.champion ? ' 🏆' : ''), h('td', null, x.team), h('td', { class: 'pos' }, 'P' + x.pos), h('td', { class: 'pts' }, x.points + ' pts'), h('td', null, ar ? h('span', { class: 'muted small' }, 'Voir ▸') : null)); })) : h('div', { class: 'muted mt' }, 'Première saison en cours.'))),
      h('div', { class: 'panel mt' }, h('h3', null, 'Parcours'), h('div', { class: 'row mt' }, c.path.map((p, i) => h('span', { class: 'badge' + (i === c.stageIdx ? ' red' : i < c.stageIdx ? ' ok' : '') }, p.level === 'F1' ? 'F1 ' + p.year : p.level + ' ' + p.year))))],
    feed || moves ? ['Paddock', h('div', { class: 'split' }, feed ? h('div', { class: 'panel' }, h('h3', null, 'Dans le paddock'), h('div', { class: 'feed mt' }, s.feed.map(feedItem))) : null,
      moves ? h('div', { class: 'panel' }, h('h3', null, 'Mercato'), h('div', { class: 'small muted mt' }, c.lastMoves.map(m => m.retired ? m.driver + ' prend sa ' + m.to : m.driver + ' : ' + m.from + ' → ' + m.to + (m.rookie ? ' (débutant)' : '')).join(' · '))) : null)] : null,
    contract ? ['Contrat', contract] : null,
    ['Autres volants', careerProgrammes(s)],
    ...statsSections(s)]));
}

// Mon Ecurie : developpement, installations, sponsor, livrees course par course, hierarchie, argent
function hubMyTeam(s, body) {
  const e = s.ecurie, id = s.id;
  const num = x => String(x).replace('.', ',');
  const act = (what, data, msg) => safe(async () => { const r = await API.post('/save/' + id + '/ecurie/' + what, data); if (msg) toast(msg(r.bought || {}), true); renderHub(id); });
  const races = n => n + ' course' + (n > 1 ? 's' : '');
  const bar = (v, max, col) => h('div', { class: 'bar mt', style: { width: '220px' } }, h('i', { style: { width: (v / max * 100) + '%', background: col || undefined } }));
  const me = e.teams.findIndex(t => t.mine) + 1;
  const resume = h('div', { class: 'panel' }, h('h2', null, e.name), h('div', { class: 'kv mt' },
    h('b', null, 'Budget'), h('span', { class: 'h', style: { fontSize: '22px' } }, num(e.budget) + ' M€'),
    h('b', null, 'Réputation'), h('span', null, e.rep + ' / 100'),
    h('b', null, 'Ta voiture'), h('span', null, me + 'e sur ' + e.teams.length + ' · ' + (e.handicap.gap ? num(e.handicap.gap) + ' % de retard au tour sur la référence' : 'au niveau des meilleures')),
    h('b', null, 'Dans le jeu'), h('span', null, '+' + e.handicap.ballast + ' kg · bride ' + e.handicap.restrictor + ' %'),
    e.objective ? h('b', null, 'Objectif') : null, e.objective ? h('span', null, e.objective.label + ' (prime ' + num(e.objective.bonus) + ' M€)') : null),
    h('h3', { class: 'mt2' }, 'En fabrication (' + e.projects.length + ' / ' + e.slots + ')'),
    e.projects.length ? e.projects.map(p => h('div', { class: 'row mt' }, h('span', { class: 'grow' }, p.label + ' niveau ' + p.level), h('span', { class: 'badge' + (p.failed ? ' warn' : '') }, (p.failed ? 'à refaire · ' : '') + 'dans ' + races(p.left))))
      : h('div', { class: 'muted small mt' }, 'Aucune pièce en cours. Lance un projet : il sera monté après la prochaine course.'));
  const areas = h('div', { class: 'panel' }, h('h3', null, 'Développement'), h('div', { class: 'col mt' }, e.areas.map(a => h('div', { class: 'row' },
    h('div', { class: 'grow' }, h('b', null, a.label), h('div', { class: 'muted small' }, a.desc + (a.cost != null && a.effect ? ' · ' + a.effect : ''))),
    h('div', { style: { width: '170px' } }, h('span', { class: 'muted small' }, 'Niveau ' + a.level + '/' + a.max + (a.cost != null && a.delay ? ' · ' + races(a.delay) : '')), h('div', { class: 'bar' }, h('i', { style: { width: (a.level / a.max * 100) + '%' } }))),
    h('button', { class: 'btn sm pri', disabled: a.cost == null || a.busy || a.full || e.budget < a.cost, onclick: () => act('piece', { id: a.id }, r => a.label + (r.now ? ' amélioré' : ' : pièce en fabrication')) }, a.cost == null ? 'Max' : a.busy ? 'En cours' : num(a.cost) + ' M€')))));
  const builds = h('div', { class: 'panel' }, h('h3', null, 'Installations'), h('div', { class: 'muted small' }, 'Gardées d\'une saison à l\'autre.'), h('div', { class: 'col mt' }, e.buildings.map(b => h('div', { class: 'row' },
    h('div', { class: 'grow' }, h('b', null, b.label), h('div', { class: 'muted small' }, b.desc), bar(b.level, b.max)), h('span', { class: 'muted small' }, b.level + '/' + b.max),
    h('button', { class: 'btn sm pri', disabled: b.cost == null || e.budget < b.cost, onclick: () => act('installation', { id: b.id }, () => b.label + ' agrandi') }, b.cost == null ? 'Max' : b.cost + ' M€')))));
  const spons = h('div', null, h('div', { class: 'muted small mb' }, e.sponsorLocked ? 'Contrat signé pour toute la saison.' : 'À choisir avant la première course (sans choix : le contrat sûr). Les montants montent avec ta réputation.'),
    h('div', { class: 'cards' }, e.sponsors.map(x => h('div', { class: 'card' + (e.sponsor === x.id ? ' sel' : ''), onclick: () => { if (!e.sponsorLocked) act('sponsor', { id: x.id }, () => 'Sponsor signé : ' + x.label.toLowerCase()); } },
      h('div', { class: 'ti' }, x.label), h('div', { class: 'muted small' }, x.desc), x.bonus ? h('div', { class: 'kv mt' }, [0, 1, 2].flatMap(n => [h('b', null, (n || 'Aucune') + ' voiture' + (n > 1 ? 's' : '')), h('span', { style: { whiteSpace: 'nowrap' } }, num(Math.round((x.race + n * x.bonus) * 10) / 10) + ' M€')])) : h('div', { class: 'mt' }, num(x.race) + ' M€ par course, quoi qu\'il arrive')))));
  const pv = skin => '/img/car/' + encodeURIComponent(e.car) + '/' + encodeURIComponent(skin) + '/preview.jpg';
  const livs = e.liveries.length ? h('div', null, h('div', { class: 'muted small mb' }, 'La livrée spéciale se met toute seule à la course qui porte son nom. Tu peux en choisir une autre ici.'),
    h('div', { class: 'cards' }, e.liveries.map(l => h('div', { class: 'card' + (l.special ? ' sel' : '') }, h('img', { class: 'pv', src: pv(l.skin), loading: 'lazy' }),
      h('div', { class: 'small' }, 'R' + l.round + ' · ', flag(l.flag), l.gp.replace('Grand Prix ', 'GP ')),
      selectEl([['', 'Automatique']].concat(e.skins.map(k => [k.skin, k.name])), l.manual ? l.skin : '', v => act('livree', { circuit: l.circuit, skin: v || null }))))))
    : h('div', { class: 'panel muted' }, 'Aucune livrée à toi au nom de « ' + e.name + ' » sur cette voiture. Installe-la dans le dossier skins de la voiture : elle apparaîtra ici.');
  const order = h('div', { class: 'panel' }, h('h3', null, 'Niveau des voitures'), h('table', { class: 'tb mt' }, e.teams.map((t, i) => h('tr', { class: t.mine ? 'me' : '' }, h('td', { class: 'pos' }, i + 1),
    h('td', null, h('span', { class: 'tm' }, h('i', { style: { background: t.color } }), t.name)), h('td', null, h('div', { class: 'bar', style: { width: '260px' } }, h('i', { style: { width: Math.max(4, (t.rating - 60) / 41 * 100) + '%', background: t.color } }))), h('td', { class: 'muted' }, num(Math.round(t.rating * 10) / 10))))));
  const money = h('div', { class: 'panel' }, h('h3', null, 'Derniers mouvements'), h('div', { class: 'muted small' }, e.mate ? 'Salaire de ' + (e.mate.name || 'ton coéquipier') + ' : ' + num(e.mateSalary) + ' M€ par course sur une saison de 16 courses.' : ''), h('div', { class: 'mt' }, ledgerList(e.ledger)));
  body.append(sections('partie-ecurie', [['Développement', h('div', { class: 'split' }, resume, areas)], ['Installations', builds], ['Sponsor', spons], ['Livrées', livs], ['Hiérarchie', order], e.ledger.length ? ['Finances', money] : null, ...statsSections(s)]));
  // partie deja creee : les courses se choisissent encore tant que la saison n'a pas commence
  if (!s.seasonOver && !seasonStarted(s)) body.append(h('div', { class: 'footer-actions' }, h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Accueil'),
    h('button', { class: 'btn', onclick: () => safe(() => reconfigureSeason(s, 'team')) }, 'Choisir mes courses…')));
}

function hubSettings(s, body) {
  const st = Object.assign({}, s.settings), cars = [];
  if (s.season && s.season.level === 'F1') {
    const same = STATE.packs.filter(p => p.year === s.season.year);
    if (same.length > 1) cars.push(h('div', { class: 'panel mb' }, h('h3', null, 'Voitures de la saison'),
      h('div', { class: 'muted small mt' }, 'Change les voitures pour toute la grille (toi et les IA) à partir de la prochaine course. Les pilotes, les points et le calendrier sont conservés.'),
      h('div', { class: 'row mt' }, selectEl(same.map(p => [p.id, packName(p)]), s.season.packId, v => {
        if (v === s.season.packId) return;
        if (!confirm('Passer toute la grille sur « ' + packName(STATE.packs.find(p => p.id === v)) + ' » ?')) { renderHub(s.id); return; }
        safe(async () => { await API.post('/save/' + s.id + '/pack', { packId: v }); toast('Voitures changées pour toute la grille', true); renderHub(s.id); });
      }))));
  }
  if (s.career) {
    const fut = s.career.path.map((x, i) => ({ x, i })).filter(o => o.i > s.career.stageIdx && o.x.level === 'F1');
    if (fut.length) cars.push(h('div', { class: 'panel' }, h('h3', null, 'Voitures des prochaines saisons de la carrière'),
      h('div', { class: 'col mt' }, fut.map(({ x, i }) => {
        const same = STATE.packs.filter(p => p.year === x.year);
        return h('div', { class: 'row' }, h('span', { class: 'badge' }, 'Saison ' + (i + 1) + ' · ' + x.year), selectEl(same.map(p => [p.id, packName(p)]), x.packId, v => safe(async () => { await API.post('/save/' + s.id + '/pack', { packId: v, stage: i }); toast('Saison ' + (i + 1) + ' mise à jour', true); })));
      }))));
  }
  body.append(sections('partie-reglages', [...raceSections(st, { level: s.career ? '' : s.season.level, vie: !!(s.career || s.myteam) }), ['Aides et dégâts', h('div', { class: 'muted small mb' }, 'Propres à cette partie : ils remplacent les réglages généraux pour chaque course lancée ici (dégâts, usure, essence, ABS…).'),
    assistsPanel(st)], cars.length ? ['Voitures', cars] : null]),
    h('div', { class: 'footer-actions' }, h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Accueil'),
    h('button', { class: 'btn', onclick: () => { if (confirm('Supprimer cette partie ?')) safe(async () => { await API.post('/save/' + s.id + '/delete'); go('#/parties'); }); } }, 'Supprimer la partie'),
    h('button', { class: 'btn pri', onclick: () => safe(async () => { await API.post('/save/' + s.id + '/settings', st); toast('Réglages de la partie enregistrés', true); }) }, 'Enregistrer')));
}
