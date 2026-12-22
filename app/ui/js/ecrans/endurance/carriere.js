'use strict';
// Endurance et GT : carriere, confiance, rival, palmares, fin de saison.

// ------------------------------------------------------------------ Endurance / GT : carriere pilote propre a la categorie
// accueil : tes carrieres de cette categorie, et la nouvelle carriere
async function renderEnduCareers(cat) {
  const gt = cat === 'gt';
  const base = gt ? '#/gt' : '#/endurance';
  crumbs('Accueil', gt ? 'GT' : 'Endurance', 'Carrière pilote');
  catTheme(catColor(cat));
  FX.setScene('career');
  const mine = (await enduSaves(cat)).filter(s => s.type === 'career');
  if (!mine.length) return go(base + '/nouvelle/career');
  const tileOf = s => h('div', { class: 'panel row savrow', style: { cursor: 'pointer' }, onclick: () => go('#/endurance/' + encodeURIComponent(s.id)) },
    s.preview ? h('img', { class: 'pv', src: s.preview, alt: '', style: { width: '160px', borderRadius: '6px' }, onerror: 'this.remove()' }) : null,
    h('div', { class: 'grow' }, h('div', { class: 'h', style: { fontSize: '20px' } }, s.name),
      h('div', { class: 'row', style: { gap: '8px', marginTop: '4px' } }, s.pro && s.pro.cls ? clsBadge(s.pro.cls) : null, h('span', { class: 'muted small' }, (s.pro && s.pro.team ? s.pro.team + ' · ' : '') + (s.summary || ''))),
      s.pro ? h('div', { class: 'muted small' }, 'Réputation ' + s.pro.rep + ' / 100') : null),
    h('button', { class: 'btn pri' }, 'Continuer ▸'));
  view(h('h1', null, gt ? 'Carrière GT' : 'Carrière Endurance'),
    h('div', { class: 'sub' }, gt ? 'Tes carrières de GT3. Ta carrière de monoplace n\'est pas ici : elle se trouve dans sa catégorie.' : 'Tes carrières d\'endurance. Ta carrière de monoplace n\'est pas ici : elle se trouve dans sa catégorie.'),
    h('div', { class: 'col mt' }, mine.slice(0, 4).map(tileOf)),
    h('div', { class: 'footer-actions' }, h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Accueil'),
      h('button', { class: 'btn pri big', onclick: () => { FX.play('select'); go(base + '/nouvelle/career'); } }, 'Nouvelle carrière ▸')));
  hintsUi();
}
// onglet Carriere : reputation, saisons passees, et ce qu'il faut pour monter
// ------------------------------------------------ vie de la carriere Endurance / GT (lib/categories/endu-life.js)
// per : messages par page (le reste derriere un bouton, sans faire defiler l'ecran)
function enduFeed(list, per) {
  per = per || list.length || 1;
  const box = h('div', { class: 'feed mt' }), pages = Math.max(1, Math.ceil(list.length / per));
  let pg = 0;
  const more = pages > 1 ? h('button', { class: 'btn sm', onclick: () => { pg = (pg + 1) % pages; draw(); } }) : null;
  const draw = () => {
    box.replaceChildren(...list.slice(pg * per, (pg + 1) * per).map(f => h('div', { class: 'fd ' + (f.kind || '') }, h('b', null, f.title), h('span', null, f.text), h('small', { class: 'muted' }, f.gp ? 'Après ' + f.gp : 'Avant la saison'))));
    if (more) more.textContent = pg + 1 < pages ? 'Plus anciens ▸' : '◂ Plus récents';
  };
  draw();
  return h('div', { class: 'panel' }, h('div', { class: 'row' }, h('h3', { class: 'grow' }, 'Dans le paddock'), more), list.length ? box : h('div', { class: 'muted small mt' }, 'Les messages arrivent après la première manche.'));
}
function trustBar(l) {
  const col = l.trust >= 60 ? 'var(--ok, #2ecc71)' : l.trust >= 30 ? '#f5c400' : '#e10600';
  return h('span', null, h('span', { class: 'bar', style: { width: '120px', display: 'inline-block', marginRight: '10px' } }, h('i', { style: { width: l.trust + '%', background: col } })), l.trust + ' / 100 · ' + l.trustLabel);
}
function rivalText(r) {
  const n = Math.abs(r.gap), pts = n + ' point' + (n > 1 ? 's' : '');
  return r.name + (r.team ? ' (' + r.team + ')' : '') + ' · ' + (r.gap > 0 ? pts + ' derrière toi' : r.gap < 0 ? pts + ' devant toi' : 'à égalité de points');
}
function enduBriefing(s) {
  const l = s.life, c = l.challenge;
  return h('div', { class: 'panel brief' }, h('h3', null, 'Briefing'), h('div', { class: 'kv mt' },
    h('b', null, 'Objectif'), h('span', null, l.target === 1 ? 'Gagner dans ta classe' : 'Top ' + l.target + ' dans ta classe'),
    c ? [h('b', null, 'Défi'), h('span', null, c.text, h('span', { class: 'badge ok', style: { marginLeft: '8px' } }, '+' + c.rep + ' réputation'))] : null,
    l.rival ? [h('b', null, 'Rival'), h('span', null, rivalText(l.rival))] : null,
    h('b', null, 'Confiance'), trustBar(l)));
}
function enduCareerTab(s) {
  const box = h('div', null, h('div', { class: 'muted' }, 'Chargement…'));
  safe(async () => {
    const c = await API.get('/v2/endurance/save/' + encodeURIComponent(s.id) + '/career');
    const me = s.roster.find(e => e.isPlayer) || {}, l = c.life, rv = l.rival;
    const kids = [h('div', { class: 'tiles' },
      tile('Réputation', c.rep + ' / 100', c.over ? 'après cette saison : ' + c.repAfter : 'défis, puis bilan de fin de saison'),
      tile('Confiance', l.trust + ' / 100', l.trustLabel),
      tile('Écurie', me.team || '—', (me.carName || me.car || '') + ' · ' + ((ECLS[me.cls] || {}).label || '')),
      tile('Saison', String(c.season), String(c.year)))];
    const left = h('div', { class: 'panel' }, h('h3', null, 'Ta saison'), h('div', { class: 'kv mt' },
      h('b', null, 'Objectif'), h('span', null, l.target === 1 ? 'Gagner dans ta classe à chaque course' : 'Top ' + l.target + ' dans ta classe à chaque course'),
      l.challenge ? [h('b', null, 'Défi'), h('span', null, l.challenge.text + ' (+' + l.challenge.rep + ' de réputation)')] : null,
      rv ? [h('b', null, 'Rival'), h('span', null, rivalText(rv)), h('b', null, 'Vos duels'), h('span', null, 'Toi ' + rv.duel.me + ' - ' + rv.duel.him + ' lui')] : null,
      h('b', null, 'Confiance'), trustBar(l)),
      h('div', { class: 'muted small mt' }, c.dropped ? 'Ton écurie ne te propose pas de prolonger : il faut signer ailleurs.' : l.trust < 30 ? 'Attention : sous 25 en fin de saison avec l\'objectif raté, ton écurie ne prolongera pas.' : l.trust >= 75 ? 'Ton écurie est ravie : une écurie de plus te fera une offre en fin de saison.' : 'Tiens l\'objectif à chaque course pour gagner la confiance de l\'écurie.'),
      c.ladder.length > 1 ? h('div', { class: 'row mt' }, c.ladder.map(k => h('span', { class: 'ecls', style: { '--c': ECLS[k].color, opacity: c.rep >= c.need[k] ? 1 : 0.5 } }, ECLS[k].label + (c.need[k] ? ' · dès ' + c.need[k] : ' · ouverte')))) : null,
      c.over ? h('div', { class: 'row mt' }, h('button', { class: 'btn pri', onclick: () => { history.replaceState(null, '', '#/endurance/' + encodeURIComponent(s.id) + '/next'); renderEnduHub(s.id, 'next'); } }, 'Voir les offres de la saison prochaine ▸')) : null);
    kids.push(h('div', { class: 'split mt' }, left, enduFeed(l.feed, 2)));
    box.replaceChildren(...kids);
  });
  return box;
}
const recAt = x => x ? [x.name, x.season].filter(Boolean).join(' · ') : null;
function comebackTile(cb) { return tile('Plus belle remontée', cb ? '+' + cb.gain : '—', cb ? 'P' + cb.from + ' → P' + cb.to + ' · ' + recAt(cb) : null); }
function circuitTable(list) {
  return h('table', { class: 'tb mt' }, h('tr', null, ['Circuit', 'Courses', 'Victoires', 'Podiums', 'Meilleur résultat', 'Meilleur tour'].map(x => h('th', null, x))),
    list.map(c => h('tr', null, h('td', null, c.flag ? flag(c.flag) : null, ' ', h('b', null, c.name)), h('td', null, String(c.races)), h('td', null, String(c.wins)), h('td', null, String(c.podiums)), h('td', { class: 'pos' }, c.best ? 'P' + c.best : 'AB'),
      h('td', { class: 'muted' }, c.lap ? c.lap.time + (c.lap.car ? ' · ' + c.lap.car : '') : '—'))));
}
let PALM_TAB = 'rec';
function enduPalmares(s) {
  const box = h('div', null, h('div', { class: 'muted' }, 'Chargement…'));
  safe(async () => {
    const c = await API.get('/v2/endurance/save/' + encodeURIComponent(s.id) + '/career');
    const t = c.stats.totals, r = c.stats.records;
    const titles = c.history.filter(x => x.champion).length + (c.over && c.review && c.review.champion ? 1 : 0);
    const draw = () => {
      const body = PALM_TAB === 'rec' ? h('div', null,
        h('div', { class: 'tiles' }, tile('Courses', String(t.races)), tile('Victoires', String(t.wins)), tile('Podiums', String(t.podiums)), tile('Poles', String(t.poles)), tile('Titres', String(titles)), tile('Abandons', String(t.dnf))),
        h('div', { class: 'tiles mt' }, tile('Victoires d\'affilée', String(r.winRun)), tile('Podiums d\'affilée', String(r.podRun)), tile('Arrivées d\'affilée', String(r.finishRun)), comebackTile(r.comeback),
          tile('Première victoire', r.firstWin ? r.firstWin.season : '—', r.firstWin && r.firstWin.name), tile('Premier podium', r.firstPodium ? 'P' + r.firstPodium.pos : '—', recAt(r.firstPodium))))
        : PALM_TAB === 'sea' ? (c.history.length ? h('table', { class: 'tb' }, h('tr', null, h('th', null, 'Année'), h('th', null, 'Classe'), h('th', null, 'Écurie'), h('th', null, 'Pos'), h('th', null, 'Victoires'), h('th', null, 'Podiums'), h('th', { style: { textAlign: 'right' } }, 'Points')),
          c.history.slice().reverse().map(x => h('tr', { class: 'clk', title: 'Voir l\'affiche de cette saison', onclick: () => openPoster(s.id, 'endu:' + s.id + ':' + x.year) }, h('td', null, String(x.year)), h('td', null, clsBadge(x.cls)), h('td', null, x.team || x.carName || ''), h('td', { class: 'pos' }, 'P' + x.pos + (x.champion ? ' 🏆' : '')), h('td', null, String(x.wins)), h('td', null, String(x.podiums || 0)), h('td', { class: 'pts' }, String(x.points))))) : h('div', { class: 'empty' }, 'Ta première saison est en cours.'))
          : c.stats.circuits.length ? circuitTable(c.stats.circuits) : h('div', { class: 'empty' }, 'Tes circuits apparaîtront après ta première course.');
      box.replaceChildren(h('div', { class: 'row mb' }, [['rec', 'Records'], ['sea', 'Saisons passées'], ['cir', 'Par circuit']].map(([k, l]) => h('button', { class: 'btn sm' + (PALM_TAB === k ? ' pri' : ''), onclick: () => { PALM_TAB = k; draw(); } }, l))), body);
    };
    draw();
  });
  return box;
}
function enduCareerEnd(s) {
  const box = h('div', null, h('div', { class: 'muted' }, 'Chargement…'));
  safe(async () => {
    const c = await API.get('/v2/endurance/save/' + encodeURIComponent(s.id) + '/career');
    const r = c.review || {};
    const pv = t => '/img/car/' + encodeURIComponent(t.car) + '/' + encodeURIComponent(t.skin) + '/preview.jpg';
    const sign = (o, t) => safe(async () => {
      if (!confirm('Signer chez ' + t.team + ' (' + o.label + ') pour la saison ' + (c.year + 1) + ' ?')) return;
      await API.post('/v2/endurance/save/' + encodeURIComponent(s.id) + '/nextseason', { cls: o.cls, car: t.car, skin: t.skin });
      FX.play('ok'); toast('Saison ' + (c.year + 1) + ' : ' + t.team, true); renderEnduHub(s.id, 'next');
    });
    // tout sur un ecran : bilan en une ligne, puis une colonne d'offres par classe (4 ecuries au plus chacune)
    const wins = r.wins + ' victoire' + (r.wins > 1 ? 's' : '') + ' · ' + r.podiums + ' podium' + (r.podiums > 1 ? 's' : '');
    box.replaceChildren(
      h('div', { class: 'tiles' }, tile(r.champion ? 'Champion ' + c.year : 'Saison ' + c.year + ' · ' + ((ECLS[r.cls] || {}).label || ''), 'P' + r.pos + ' / ' + r.of, r.points + ' pts · ' + wins),
        tile('Réputation', c.rep + ' → ' + c.repAfter, c.repAfter >= c.rep ? 'en hausse' : 'en baisse'), tile('Saison prochaine', String(c.year + 1), c.dropped ? 'ton écurie ne prolonge pas' : 'choisis ton écurie ci-dessous')),
      h('div', { class: 'offers mt', 'data-nopage': '', style: { gridTemplateColumns: 'repeat(' + Math.max(1, c.offers.length) + ', minmax(0, 1fr))' } }, c.offers.map(o => h('div', { class: 'offer' + (o.open ? '' : ' locked'), style: { '--lc': o.color } },
        h('div', { class: 'row' }, h('span', { class: 'ecls', style: { '--c': o.color } }, o.label), h('span', { class: 'muted small' }, o.open ? o.teams.length + ' offre' + (o.teams.length > 1 ? 's' : '') : 'fermée')),
        o.open ? h('div', { class: 'col', 'data-nopage': '', style: { gap: '6px', marginTop: '10px' } }, o.teams.slice(0, 4).map(t => h('button', { class: 'oteam', onclick: () => sign(o, t) },
          h('img', { src: pv(t), alt: '', onerror: 'this.style.visibility="hidden"' }), h('span', null, h('b', null, t.team + (t.current ? ' (ton écurie)' : '')), h('small', null, t.carName + (t.number ? ' · #' + t.number : ''))), h('em', null, t.current ? 'Prolonger ▸' : 'Signer ▸'))))
          : h('div', { class: 'muted small mt' }, 'Il faut ' + o.need + ' de réputation (tu auras ' + c.repAfter + ').')))));
  });
  return box;
}

async function renderEnduSaves(cat) {
  const gt = cat === 'gt';
  const base = gt ? '#/gt' : '#/endurance';
  crumbs('Accueil', gt ? 'GT' : 'Endurance', 'Mes parties');
  catTheme(catColor(gt ? 'gt' : 'endurance'));
  const list = await enduSaves(gt ? 'gt' : 'endurance');
  view(h('h1', null, gt ? 'Mes parties de GT' : 'Mes parties d\'endurance'),
    list.length ? h('div', { class: 'col mt' }, list.map(s => h('div', { class: 'panel row savrow', style: { cursor: 'pointer' }, onclick: () => go('#/endurance/' + encodeURIComponent(s.id)) },
      h('span', { class: 'badge red' }, ({ quick: 'Course', career: 'Carrière' })[s.type] || 'Championnat'), h('div', { class: 'grow' }, h('div', { class: 'h', style: { fontSize: '18px' } }, s.name), h('div', { class: 'muted small' }, (s.summary || '') + (s.career ? ' · programme de carrière' : ''))),
      h('span', { class: 'muted small' }, new Date(s.updated).toLocaleString('fr-FR')))))
      : h('div', { class: 'empty mt' }, gt ? 'Aucune partie de GT pour l\'instant.' : 'Aucune partie d\'endurance pour l\'instant.'),
    h('div', { class: 'footer-actions' }, h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Accueil'),
      h('button', { class: 'btn', onclick: () => go(base + '/nouvelle/championship') }, 'Nouveau championnat'),
      h('button', { class: 'btn pri', onclick: () => go(base + '/nouvelle/quick') }, 'Nouvelle course ▸')));
}
