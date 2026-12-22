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

function hubMyTeam(s, body) {
  const mt = s.myteam;
  const t = s.season.cfg.extraTeams.find(x => x.id === 'myteam') || {};
  body.append(sections('partie-ecurie', [['Développement', h('div', { class: 'split' },
    h('div', { class: 'panel' }, h('h2', null, mt.name), h('div', { class: 'kv mt' },
      h('b', null, 'Budget'), h('span', { class: 'h', style: { fontSize: '22px' } }, mt.budget + ' M€'),
      h('b', null, 'Lest'), h('span', null, (t.handicap || {}).ballast + ' kg'), h('b', null, 'Bride moteur'), h('span', null, (t.handicap || {}).restrictor + ' %'),
      h('b', null, 'Fiabilité'), h('span', null, Math.round(((t.reliability || 1) - 1) * 100) + ' %')),
      h('div', { class: 'muted small mt' }, 'Ta voiture démarre avec du lest et une bride : chaque amélioration t\'en débarrasse. Les écuries rivales se développent aussi pendant la saison.')),
    h('div', { class: 'panel' }, h('h3', null, 'Recherche & développement'), h('div', { class: 'col mt' }, s.rd.map(r => h('div', { class: 'row' },
      h('div', { class: 'grow' }, h('b', null, r.label), h('div', { class: 'muted small' }, r.desc), h('div', { class: 'bar mt', style: { width: '220px' } }, h('i', { style: { width: (r.level / r.max * 100) + '%' } }))),
      h('span', { class: 'muted' }, r.level + '/' + r.max),
      h('button', { class: 'btn sm pri', disabled: r.level >= r.max || mt.budget < r.cost, onclick: () => safe(async () => { await API.post('/save/' + s.id + '/rd', { item: r.id }); toast(r.label + ' amélioré', true); renderHub(s.id); }) }, r.cost + ' M€'))))))],
    mt.log && mt.log.length ? ['Revenus', h('div', { class: 'panel' }, h('h3', null, 'Revenus'), ledgerList(mt.log.slice(-10).reverse().map(l => ({ amount: l.earned, label: 'R' + l.round + ' · ' + l.gp }))))] : null]));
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
  body.append(sections('partie-reglages', [...raceSections(st), ['Aides et dégâts', h('div', { class: 'muted small mb' }, 'Propres à cette partie : ils remplacent les réglages généraux pour chaque course lancée ici (dégâts, usure, essence, ABS…).'),
    assistsPanel(st)], cars.length ? ['Voitures', cars] : null]),
    h('div', { class: 'footer-actions' }, h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Accueil'),
    h('button', { class: 'btn', onclick: () => { if (confirm('Supprimer cette partie ?')) safe(async () => { await API.post('/save/' + s.id + '/delete'); go('#/parties'); }); } }, 'Supprimer la partie'),
    h('button', { class: 'btn pri', onclick: () => safe(async () => { await API.post('/save/' + s.id + '/settings', st); toast('Réglages de la partie enregistrés', true); }) }, 'Enregistrer')));
}
