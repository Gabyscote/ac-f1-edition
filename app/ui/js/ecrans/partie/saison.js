'use strict';
// Partie : calendrier, classements, fin de saison, saisons passees, grille.

// Circuits de la saison suivante : a choisir si le format n'est pas 100 % (false = annule)
function f1PackLabel(p, y) { if (!p) return 'F1 ' + y; const n = packName(p); return n.includes(String(p.year)) ? 'F1 · ' + n : 'F1 ' + p.year + ' · ' + n; }

function seriesTitle(level) { return ((STATE.juniors || []).find(j => j.level === level) || {}).title || level; }

function stageLabel(st) {
  if (!st) return '';
  if (st.level === 'F1') { const p = STATE.packs.find(x => x.id === st.packId); return f1PackLabel(p, st.year); }
  const j = (STATE.juniors || []).find(x => x.level === st.level);
  const v = j && (j.variants || []).find(x => x.car === st.car);
  return seriesTitle(st.level) + ' ' + st.year + (v ? ' · ' + v.carName : '');
}

// Fin de saison (carriere) : choix libre de la saison suivante, n'importe quelle annee de F1 ou un autre championnat
function nextSeasonChooser(s) {
  const c = s.career;
  const next = c.path[c.stageIdx + 1];
  const cy = s.season.year;
  const sel = !next ? null : next.level === 'F1' ? next.packId : 'series:' + next.level + ':' + (next.car || '');
  return h('div', { class: 'panel mt' }, h('div', { class: 'row' }, h('h3', { class: 'grow' }, 'Saison suivante'), next ? h('span', { class: 'badge ok' }, stageLabel(next)) : h('span', { class: 'badge warn' }, 'À choisir')),
    h('div', { class: 'muted small mb' }, 'N\'importe quelle année de F1 installée (tu peux sauter des saisons) ou un autre championnat. Les offres des écuries se mettent à jour.'),
    compactPicker(sel, (id, info) => {
      let b;
      if (info.level === 'F1') b = { level: 'F1', packId: id };
      else { const v = info.variant; let y = Math.max(v.year, cy + 1); if (v.until && y > v.until) y = v.until; b = { level: info.level, car: v.car, year: y }; }
      safe(async () => { await API.post('/save/' + s.id + '/next-target', b); toast('Saison suivante mise à jour', true); renderHub(s.id, 'next'); });
    }, { filter: p => p.complete || p.officialTeams >= 8 }));
}

async function nextStageRounds(s, next, teamName) {
  if (next.level !== 'F1') return null;
  const pk = await API.get('/pack/' + encodeURIComponent(next.packId));
  const cal = (pk.calendar || []).filter(r => r.status !== 'missing');
  if (!cal.length) return null;
  const r = await seasonSetupModal('Format et circuits pour ' + (pk.title || pk.label) + ' avec ' + teamName, cal, s.career.format || 100);
  return r === null ? false : r;
}

// Mon Ecurie : annee suivante, avec la livree de l'ecurie si elle existe sur la voiture de cette annee-la
function nextTeamSeason(s) {
  const L = s.nextPacks || [], cur = s.season.packId, y = s.season.year;
  const src = (L.find(p => p.id === cur) || {}).source;
  const later = L.filter(p => p.year > y);
  const best = later.slice().sort((a, b) => b.ready - a.ready || a.year - b.year || (b.source === src) - (a.source === src))[0];
  const st = { id: best ? best.id : cur };
  const info = h('div', { class: 'muted small mt' });
  const tell = () => { const p = L.find(x => x.id === st.id) || {}; info.textContent = (p.id === cur ? 'Même voiture : tu gardes tout ton développement.' : 'Nouvelle voiture : tu perds un niveau en moteur, aérodynamique, châssis et suspension (deux à partir du niveau 4).') + ' Installations et réputation sont gardées, et jusqu\'à 30 M€ de budget.'
    + (p.livery ? ' Livrée ' + s.myteam.name + ' prête' + (p.livery.specials.length ? ', avec ' + p.livery.specials.length + ' livrée' + (p.livery.specials.length > 1 ? 's' : '') + ' spéciale' + (p.livery.specials.length > 1 ? 's' : '') : '') + '.' : ' Pas de livrée ' + s.myteam.name + ' sur cette voiture : une livrée du plateau sera utilisée.'); };
  tell();
  return h('div', { class: 'panel' }, h('h2', null, 'Saison suivante'),
    h('div', { class: 'row mt' }, selectEl(L.map(p => [p.id, p.year + ' · ' + p.label + (p.ready ? ' · livrée prête' : '') + (p.id === cur ? ' (rejouer)' : '')]), st.id, v => { st.id = v; tell(); })), info,
    h('div', { class: 'row mt2' }, h('button', { class: 'btn pri', onclick: () => safe(async () => {
      const pk = await API.get('/pack/' + encodeURIComponent(st.id));
      const r = await seasonSetupModal('Tes courses pour ' + (pk.title || pk.label), (pk.calendar || []).filter(x => x.status !== 'missing'), s.myteam.format || 100);
      if (!r) return;
      await API.post('/save/' + s.id + '/next-season', { packId: st.id, format: r.format, rounds: r.rounds }); renderHub(s.id, 'team');
    }) }, 'Choisir mes courses ▸')));
}

function hubSeasonEnd(s, body) {
  const hist = (s.history || [])[(s.history || []).length - 1] || {};
  if (s.type === 'quick') { // course unique : son resultat, pas un bilan de saison
    const last = lastResults(s);
    const i = last ? last.res.order.findIndex(o => o.id === 'player') : -1, me = i >= 0 ? last.res.order[i] : null, g = last && last.res.quali ? last.res.quali.indexOf('player') + 1 : 0;
    const win = last && last.res.order[0] ? (last.res.drivers[last.res.order[0].id] || {}).name : '';
    body.append(h('div', { class: 'tiles' },
      h('div', { class: 'tile' }, h('div', { class: 'k' }, 'Ton résultat'), h('div', { class: 'v' }, me ? (me.dnf ? 'Abandon' : 'P' + (i + 1)) : '—'), h('div', { class: 'sub2' }, g ? 'Parti P' + g : '')),
      h('div', { class: 'tile' }, h('div', { class: 'k' }, 'Vainqueur'), h('div', { class: 'v' }, win || '—'), h('div', { class: 'sub2' }, last ? last.round.gp : ''))),
    last ? h('div', { class: 'mt' }, resultTable(last.res, { grid: true })) : null,
    h('div', { class: 'footer-actions' }, h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Accueil'), last && last.res.report && last.res.report.me ? h('button', { class: 'btn', onclick: () => showReport(last.round.gp, last.res.report) }, 'Fiche de course') : null,
      h('button', { class: 'btn pri', onclick: () => go('#/rapide') }, 'Nouvelle course ▸')));
    return;
  }
  const S = [], final = [];
  // podium du championnat + bilan (ecran de fin de saison)
  if (s.standings && s.standings.drivers.length >= 3) {
    const D = s.standings.drivers, Tm = s.standings.teams;
    const step = (d, k) => h('div', { class: 'pod p' + k, style: { '--tc': d.color } }, h('div', { class: 'pn' }, k), h('b', null, d.name), h('small', null, d.teamName + ' · ' + d.points + ' pts'), d.id === 'player' ? h('span', { class: 'badge red' }, 'TOI') : null);
    const earned = (s.career && s.career.ledger || []).filter(l => l.season === s.season.year && l.amount > 0).reduce((a, l) => a + l.amount, 0);
    final.push(h('div', { class: 'season-end' },
      h('div', { class: 'se-title' }, s.season.level && s.season.level !== 'F1' ? (seriesTitle(s.season.level) + ' ' + s.season.year) : 'Championnat du monde ' + s.season.year),
      h('div', { class: 'podium' }, step(D[1], 2), step(D[0], 1), step(D[2], 3)),
      h('div', { class: 'tiles', 'data-nopage': '' },
        h('div', { class: 'tile' }, h('div', { class: 'k' }, 'Ton classement'), h('div', { class: 'v' }, 'P' + (hist.pos || '?')), h('div', { class: 'sub2' }, (hist.points || 0) + ' points')),
        h('div', { class: 'tile' }, h('div', { class: 'k' }, 'Victoires · podiums'), h('div', { class: 'v' }, (hist.wins || 0) + ' · ' + (hist.podiums || 0)), h('div', { class: 'sub2' }, (hist.poles || 0) + ' pole(s)')),
        hist.prize ? h('div', { class: 'tile' }, h('div', { class: 'k' }, 'Primes de fin de saison'), h('div', { class: 'v okc' }, '+' + hist.prize.total + ' M€'), h('div', { class: 'sub2' }, 'Pilotes P' + hist.prize.pos + ' : ' + hist.prize.driver + ' M€' + (hist.prize.teamPos ? ' · Constructeurs P' + hist.prize.teamPos + ' : ' + hist.prize.team + ' M€' : ''))) : null,
        hist.objective ? h('div', { class: 'tile' }, h('div', { class: 'k' }, 'Objectif'), h('div', { class: 'v ' + (hist.objective.ok ? 'okc' : 'red') }, hist.objective.ok ? 'Atteint' : 'Manqué'), h('div', { class: 'sub2' }, hist.objective.label + (hist.objective.ok ? ' · +' + hist.objective.bonus + ' M€' : ''))) : null,
        s.career ? h('div', { class: 'tile' }, h('div', { class: 'k' }, 'Gains de la saison'), h('div', { class: 'v' }, Math.round(earned * 10) / 10 + ' M€'), h('div', { class: 'sub2' }, 'Total : ' + s.career.money + ' M€')) : null,
        s.career ? h('div', { class: 'tile' }, h('div', { class: 'k' }, 'Réputation'), h('div', { class: 'v' }, s.career.rep + '/100')) : null,
        Tm[0] ? h('div', { class: 'tile' }, h('div', { class: 'k' }, 'Constructeurs'), h('div', { class: 'v' }, Tm[0].name), h('div', { class: 'sub2' }, Tm.slice(1, 3).map((t, i) => (i + 2) + '. ' + t.name).join(' · '))) : null)));
  } else final.push(h('div', { class: 'panel' }, h('h2', null, 'Saison terminée'),
    h('div', { class: 'gp h', style: { fontSize: '40px', fontStyle: 'italic', margin: '10px 0' } }, hist.champion ? '🏆 Champion du monde !' : 'P' + hist.pos + ' au championnat'),
    h('div', { class: 'kv' }, h('b', null, 'Champion'), h('span', null, hist.championName), h('b', null, 'Constructeurs'), h('span', null, hist.teamChampion),
      h('b', null, 'Tes points'), h('span', null, hist.points), h('b', null, 'Victoires / podiums / poles'), h('span', null, hist.wins + ' / ' + hist.podiums + ' / ' + hist.poles))));
  S.push(['Podium', final]);
  if (s.career) {
    const c = s.career;
    if (c.finished) S.push(['Saison suivante', h('div', { class: 'panel' }, h('h2', null, 'Fin de carrière'), h('div', { class: 'muted' }, c.titles + ' titre(s), ' + c.wins + ' victoire(s), ' + c.podiums + ' podium(s). Pour continuer, choisis une nouvelle saison ci-dessous.')), nextSeasonChooser(s)]);
    else {
      const next = c.path[c.stageIdx + 1];
      const lastH = (s.history || [])[(s.history || []).length - 1] || {};
      const sacked = lastH.sacked && h('div', { class: 'panel mb' }, h('h3', { class: 'red' }, 'Contrat non renouvelé'), h('div', { class: 'muted mt' }, 'Objectif raté et confiance au plus bas (' + lastH.trust + '/100) : ton écurie ne te garde pas. Trouve un baquet ailleurs.'));
      S.push(['Saison suivante', nextSeasonChooser(s)], ['Offres', sacked, h('div', { class: 'muted mb' }, stageLabel(next) + ' · réputation ' + c.rep + '/100'),
        h('div', { class: 'cards' }, (c.offers || []).map(o => h('div', { class: 'card', style: { paddingLeft: '18px' } }, h('div', { class: 'stripe', style: { background: o.color } }),
          h('div', { class: 'row' }, h('div', { class: 'ti grow' }, o.name), o.stay ? h('span', { class: 'badge ok' }, 'Ton écurie') : null), h('div', { class: 'muted small' }, 'Pilotes : ' + o.drivers.join(', ')),
          o.salary != null ? h('div', { class: 'kv mt' }, h('b', null, 'Salaire'), h('span', null, o.salary + ' M€ / course'), h('b', null, 'Objectif'), h('span', null, o.objective), o.years ? h('b', null, 'Contrat') : null, o.years ? h('span', null, o.running ? 'en cours (' + o.years + ' saison' + (o.years > 1 ? 's' : '') + ' restante' + (o.years > 1 ? 's' : '') + ')' : o.years + ' saison' + (o.years > 1 ? 's' : '')) : null) : null,
          h('div', { class: 'row mt' }, o.drivers.map((dn, i) => h('button', { class: 'btn sm', onclick: () => safe(async () => { const sel = await nextStageRounds(s, next, o.name); if (sel === false) return; await API.post('/save/' + s.id + '/next-stage', { team: o.team, seat: i, rounds: sel ? sel.rounds : null, format: sel ? sel.format : null }); renderHub(s.id, 'next'); }) }, 'Signer (place de ' + dn.split(' ').pop() + ')'))))))]);
      // candidatures spontanees aupres des autres ecuries
      if (next.level === 'F1') {
        const box = h('div', { class: 'panel' }, h('h3', null, 'Postuler ailleurs'), h('div', { class: 'muted small' }, 'Tu peux tenter ta chance auprès d\'une autre écurie (une seule candidature par écurie). Elles regardent ta réputation, tes résultats et leurs places libres.'));
        S.push(['Postuler', box]);
        API.get('/pack/' + encodeURIComponent(next.packId)).then(pk => {
          const apps = c.applications || {};
          const list = h('div', { class: 'cards mt' });
          for (const t of pk.teams.filter(x => x.official && !(c.offers || []).some(o => o.team === x.id))) {
            const a = apps[c.stageIdx + ':' + t.id];
            list.append(h('div', { class: 'card tight', style: { paddingLeft: '18px' } }, h('div', { class: 'stripe', style: { background: t.color } }),
              h('div', { class: 'ti' }, t.name), h('div', { class: 'muted small' }, 'Rang ' + (t.rank + 1)),
              a ? h('div', { class: 'small mt ' + (a.ok ? 'okc' : 'red') }, (a.ok ? 'Acceptée : ' : 'Refusée : ') + a.reason)
                : h('button', { class: 'btn sm mt', onclick: e => { e.stopPropagation(); safe(async () => { const r = await API.post('/save/' + s.id + '/apply', { team: t.id }); toast(r.application.ok ? t.name + ' accepte ta candidature !' : t.name + ' refuse : ' + r.application.reason, r.application.ok); renderHub(s.id, 'next'); }); } }, 'Postuler')));
          }
          box.append(list);
        }).catch(() => {});
      }
    }
  } else if (s.myteam) S.push(['Saison suivante', nextTeamSeason(s)]);
  else {
    final.push(h('div', { class: 'row mt2' }, h('button', { class: 'btn pri', onclick: () => safe(async () => { await API.post('/save/' + s.id + '/next-season'); renderHub(s.id, 'next'); }) }, 'Saison suivante (même plateau) ▸')));
  }
  body.append(sections('fin-de-saison', S), h('div', { class: 'footer-actions' }, h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Accueil'),
    h('button', { class: 'btn', onclick: () => openPoster(s.id) }, 'Affiche de la saison')));
}

function hubCalendar(s, body) {
  const cal = s.season.calendar;
  body.append(h('div', { class: 'cal' }, cal.map((r, i) => {
    const gp = r.results.gp;
    const win = gp && gp.order[0] ? (gp.drivers[gp.order[0].id] || {}).name : null;
    const me = gp ? gp.order.findIndex(o => o.id === 'player') : -1;
    const cur = s.next && s.next.roundIdx === i;
    return h('div', { class: 'rc' + (r.status === 'done' ? ' done' : '') + (cur ? ' cur' : '') + (r.status === 'skipped' ? ' skipped' : '') },
      h('div', { class: 'n' }, 'R' + r.round + ' · ' + fmtDate(r.date) + (r.sprint && s.settings.sprints !== false && s.season.year >= 2021 ? ' · SPRINT' : '')),
      h('div', { class: 'g' }, flag(r.flag), r.gp.replace('Grand Prix ', 'GP ')),
      h('div', { class: 'muted small' }, r.trackName),
      win ? h('div', { class: 'small mt' }, '🏁 ', win, me >= 0 ? h('span', { class: 'red' }, '  · toi P' + (me + 1) + (gp.simulated ? ' (simulé)' : '')) : null) : null,
      r.status !== 'done' ? h('div', { class: 'row', style: { marginTop: '6px' } }, h('button', { class: 'btn sm', onclick: () => safe(async () => { await API.post('/save/' + s.id + '/round/' + i, { skip: r.status !== 'skipped' }); renderHub(s.id); }) }, r.status === 'skipped' ? 'Réintégrer' : 'Retirer'),
        h('button', { class: 'btn sm', title: 'Choisir une autre version du circuit (année, ancien tracé) ou un autre circuit', onclick: () => safe(() => trackChoice(s, i)) }, 'Tracé…')) :
        h('button', { class: 'btn sm', style: { marginTop: '6px' }, onclick: () => showRound(s, i) }, 'Résultats'));
  })));
  const started = seasonStarted(s);
  if (!started && (!s.season.level || s.season.level === 'F1')) body.append(h('div', { class: 'panel mt' }, h('div', { class: 'row' }, h('div', { class: 'grow' }, h('b', null, 'Saison pas encore commencée'), h('div', { class: 'muted small' }, 'Tu peux encore choisir le pourcentage de la saison et les circuits.')), h('button', { class: 'btn', style: { marginRight: '8px' }, onclick: () => safe(() => changeYear(s)) }, 'Année des voitures…'), h('button', { class: 'btn pri', onclick: () => safe(() => reconfigureSeason(s)) }, 'Format et circuits…'))));
  body.append(h('div', { class: 'footer-actions' }, h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Accueil'),
    h('button', { class: 'btn', title: 'Efface tous les résultats : mêmes voitures, écurie, circuits et tracés choisis', onclick: () => { if (confirm('Recommencer cette saison de zéro ? Tous les résultats, pièces et développements de la saison seront effacés (voitures, écurie et circuits gardés).')) safe(async () => { await API.post('/save/' + s.id + '/restart'); toast('Saison remise à zéro', true); renderHub(s.id, 'cal'); }); } }, 'Recommencer la saison'),
    s.next ? h('button', { class: 'btn', onclick: () => { if (confirm('Simuler toutes les manches restantes ?')) safe(async () => { FX.playSting('time_skip'); await API.post('/save/' + s.id + '/simulate-all', {}); renderHub(s.id); }); } }, 'Simuler le reste de la saison') : null));
}

async function changeYear(s) {
  const cur = s.season.packId;
  const packs = STATE.packs.slice().sort((a, b) => a.year - b.year || String(a.title).localeCompare(String(b.title)));
  const id = await new Promise(resolve => {
    let v = (packs.find(p => p.year === s.season.year + 1) || packs[0]).id;
    const ov = h('div', { class: 'overlay' });
    const box = h('div', { class: 'modal', style: { maxWidth: '520px' } });
    ov.append(box); document.body.append(ov);
    const done = r => { ov.remove(); resolve(r); };
    box.append(h('h2', null, 'Année des voitures'), h('div', { class: 'muted small' }, 'Tu gardes ton écurie, ton baquet et les circuits déjà choisis (ceux qui n\'existent pas cette année-là sont retirés).'),
      h('div', { class: 'mt' }, selectEl(packs.map(p => [p.id, p.year + ' — ' + (p.title || p.label) + (p.id === cur ? ' (actuelle)' : '')]), v, x => { v = x; })),
      h('div', { class: 'footer-actions' }, h('button', { class: 'btn ghost', onclick: () => done(null) }, 'Annuler'), h('button', { class: 'btn pri', onclick: () => done(v) }, 'Valider ▸')));
  });
  if (!id || id === cur) return;
  const r = await API.post('/save/' + s.id + '/year', { packId: id });
  toast('Saison changée : ' + r.season.calendar.length + ' / ' + r.newFull + ' Grands Prix' + (r.droppedRounds ? ' · ' + r.droppedRounds + ' circuit' + (r.droppedRounds > 1 ? 's' : '') + ' absent' + (r.droppedRounds > 1 ? 's' : '') + ' cette année' : '') + (r.addedRounds ? ' · ' + r.addedRounds + ' ajouté' + (r.addedRounds > 1 ? 's' : '') + ' pour garder le format' : ''), true);
  renderHub(s.id, 'cal');
}

const seasonStarted = s => s.season.calendar.some(r => r.status === 'done' || (r.results && (r.results.gp || r.results.sprint)));
async function reconfigureSeason(s, tab) {
  const se = s.season;
  let cal;
  if (se.level && se.level !== 'F1') return toast('Disponible pour les saisons de F1');
  const pk = await API.get('/pack/' + encodeURIComponent(se.packId));
  cal = (pk.calendar || []).filter(r => r.status !== 'missing');
  const r = await seasonSetupModal('Format et circuits — ' + (se.label || ''), cal, (s.career || s.myteam || {}).format || 100, se.calendar.map(r => r.event));
  if (!r) return;
  await API.post('/save/' + s.id + '/reconfigure', r);
  toast('Saison reconfigurée', true);
  renderHub(s.id, tab || 'cal');
}

function showRound(s, i) {
  const r = s.season.calendar[i];
  const ov = h('div', { class: 'overlay', onclick: e => { if (e.target === ov) ov.remove(); } });
  const m = h('div', { class: 'modal' }, h('div', { class: 'row' }, h('h2', { class: 'grow' }, r.gp), h('button', { class: 'btn sm', onclick: () => ov.remove() }, 'Fermer')));
  const two = s.season.level !== 'F1'; // F2 et F3 : la longue d'abord
  for (const k of two ? ['gp', 'sprint'] : ['sprint', 'gp']) if (r.results[k]) m.append(h('h3', { class: 'mt' }, k === 'sprint' ? (two ? 'Course courte' : 'Sprint') : two ? 'Course longue' : 'Grand Prix', r.results[k].simulated ? ' (simulé)' : ''),
    r.results[k].report && r.results[k].report.me ? reportView(r.results[k].report) : null, h('div', { class: 'mt' }, resultTable(r.results[k], { grid: true })));
  ov.append(m); document.body.append(ov);
}

function hubDrivers(s, body) {
  const cal = s.season.calendar;
  body.append(h('div', { style: { overflowX: 'auto' } }, h('table', { class: 'tb' },
    h('tr', null, h('th', null, 'Pos'), h('th', null, 'Pilote'), h('th', null, 'Écurie'), cal.map(r => h('th', { title: r.gp }, flag(r.flag))), h('th', null, 'V'), h('th', { class: 'pts' }, 'Pts')),
    s.standings.drivers.map((d, i) => h('tr', { class: (d.id === 'player' ? 'me ' : '') + 'clk', title: 'Voir la fiche du pilote', onclick: () => driverCard(s, d, i + 1) }, h('td', { class: 'pos ' + (i < 3 ? 'p' + (i + 1) : '') }, i + 1),
      h('td', null, flag(d.nat), d.name), h('td', null, h('span', { class: 'tm' }, h('i', { style: { background: d.color } }), d.teamName)),
      cal.map((r, k) => h('td', { class: 'small ' + (d.results[k] === 1 ? 'p1' : d.results[k] === 2 ? 'p2' : d.results[k] === 3 ? 'p3' : 'muted') }, d.results[k] || '')),
      h('td', null, d.wins || ''), h('td', { class: 'pts' }, d.points))))));
}

// Fiche pilote (classement) : sa voiture, son casque, ses resultats
function driverCard(s, d, pos) {
  const cars = s.cars || {};
  const c = cars[d.id] || {};
  const cal = s.season.calendar;
  const ov = h('div', { class: 'overlay', onclick: e => { if (e.target === ov) ov.remove(); } });
  const v = srView({ autoRotate: true }, 'dcv'); v.append(viewToggle(v));
  const hv = c.helmet ? srView({ autoRotate: true }, 'helm') : null;
  const res = cal.map((r, k) => d.results[k] ? h('span', { class: 'rs ' + (d.results[k] === 1 ? 'p1' : d.results[k] <= 3 ? 'p3' : '') }, flag(r.flag), ' ', d.results[k] === 'AB' ? 'AB' : 'P' + d.results[k]) : null).filter(Boolean);
  ov.append(h('div', { class: 'modal dcard', style: { '--tc': d.color } },
    h('div', { class: 'dc-head' }, h('span', { class: 'dc-num' }, d.number || (d.id === 'player' ? (STATE.profile.number || '') : '')),
      h('div', { class: 'grow' }, h('div', { class: 'dc-name' }, d.name), h('div', { class: 'muted' }, flag(d.nat), NATS[d.nat] || d.nat || '', ' · ', d.teamName)),
      h('button', { class: 'btn ghost', onclick: () => ov.remove() }, 'Fermer ✕')),
    h('div', { class: 'dc-body' }, v, hv ? h('div', { class: 'dc-helm' }, hv, h('small', { class: 'muted' }, 'Casque')) : null),
    h('div', { class: 'tiles mt' },
      h('div', { class: 'tile' }, h('div', { class: 'k' }, 'Championnat'), h('div', { class: 'v' }, 'P' + pos), h('div', { class: 'sub2' }, d.points + ' points')),
      h('div', { class: 'tile' }, h('div', { class: 'k' }, 'Victoires'), h('div', { class: 'v' }, d.wins || 0)),
      h('div', { class: 'tile' }, h('div', { class: 'k' }, 'Podiums'), h('div', { class: 'v' }, d.podiums || 0)),
      h('div', { class: 'tile' }, h('div', { class: 'k' }, 'Poles'), h('div', { class: 'v' }, d.poles || 0)),
      h('div', { class: 'tile' }, h('div', { class: 'k' }, 'Abandons'), h('div', { class: 'v' }, d.dnfs || 0))),
    res.length ? h('div', { class: 'dc-res mt' }, res) : h('div', { class: 'muted mt' }, 'Pas encore de résultat cette saison.')));
  document.body.append(ov);
  if (c.car) srShow(v, c.car, c.skin); else v.classList.add('sr-error');
  if (hv) hv.ready.then(ct => ct.showHelmet(c.helmet.family, c.helmet.src));
}

// Saisons passees : classements et resultats de chaque manche, gardes a la fin de chaque saison
let ARCH_SEL = null;

async function hubArchives(s, body) {
  const hist = s.history || [];
  if (!s.career) { // en carriere, les statistiques sont dans l'onglet Carriere
    const seasons = h('div');
    body.append(sections('partie-archives', [['Saisons', seasons], ...statsSections(s)]));
    body = seasons;
  }
  const list = (s.archives || []).slice().reverse();
  if (ARCH_SEL == null || !list.includes(ARCH_SEL)) ARCH_SEL = list[0];
  const box = h('div', { class: 'mt' });
  body.append(h('div', { class: 'row' }, list.map(i => {
    const x = hist[i] || {};
    return h('button', { class: 'btn' + (i === ARCH_SEL ? ' pri' : ''), onclick: () => { ARCH_SEL = i; renderHub(s.id, 'archives'); } }, x.label || ('Saison ' + (i + 1)));
  }), h('div', { class: 'grow' }), ARCH_SEL != null ? h('button', { class: 'btn', onclick: () => openPoster(s.id, 'mono:' + s.id + ':' + ARCH_SEL) }, 'Affiche de cette saison') : null), box);
  if (ARCH_SEL == null) return;
  const a = await API.get('/save/' + s.id + '/archive/' + ARCH_SEL);
  const sm = a.summary || {};
  const cal = a.calendar || [];
  const done = cal.filter(r => r.status === 'done').length;
  const D = (a.standings && a.standings.drivers) || [], Tm = (a.standings && a.standings.teams) || [];
  const myTeam = a.player && a.player.team;
  let sub = 'drivers';
  const inner = h('div', { class: 'mt' });
  const draw = () => {
    inner.innerHTML = '';
    if (sub === 'drivers') inner.append(h('div', { style: { overflowX: 'auto' } }, h('table', { class: 'tb' },
      h('tr', null, h('th', null, 'Pos'), h('th', null, 'Pilote'), h('th', null, 'Écurie'), cal.map(r => h('th', { title: r.gp }, flag(r.flag))), h('th', null, 'V'), h('th', { class: 'pts' }, 'Pts')),
      D.map((d, i) => h('tr', { class: d.id === 'player' ? 'me' : '' }, h('td', { class: 'pos ' + (i < 3 ? 'p' + (i + 1) : '') }, i + 1),
        h('td', null, flag(d.nat), d.name), h('td', null, h('span', { class: 'tm' }, h('i', { style: { background: d.color } }), d.teamName)),
        cal.map((r, k) => h('td', { class: 'small ' + (d.results[k] === 1 ? 'p1' : d.results[k] === 2 ? 'p2' : d.results[k] === 3 ? 'p3' : 'muted') }, d.results[k] || '')),
        h('td', null, d.wins || ''), h('td', { class: 'pts' }, d.points))))));
    else if (sub === 'teams') inner.append(h('table', { class: 'tb' }, h('tr', null, h('th', null, 'Pos'), h('th', null, 'Écurie'), h('th', null, 'Victoires'), h('th', { class: 'pts' }, 'Points')),
      Tm.map((t, i) => h('tr', { class: t.id === myTeam ? 'me' : '' }, h('td', { class: 'pos ' + (i < 3 ? 'p' + (i + 1) : '') }, i + 1),
        h('td', null, h('span', { class: 'tm' }, h('i', { style: { background: t.color } }), t.name)), h('td', null, t.wins || ''), h('td', { class: 'pts' }, t.points)))));
    else inner.append(h('div', { class: 'cal' }, cal.map((r, i) => {
      const gp = r.results && r.results.gp;
      const win = gp && gp.order[0] ? (gp.drivers[gp.order[0].id] || {}).name : null;
      const me = gp ? gp.order.findIndex(o => o.id === 'player') : -1;
      return h('div', { class: 'rc' + (r.status === 'done' ? ' done' : '') + (r.status === 'skipped' ? ' skipped' : '') },
        h('div', { class: 'n' }, 'R' + r.round + ' · ' + fmtDate(r.date)), h('div', { class: 'g' }, flag(r.flag), r.gp.replace('Grand Prix ', 'GP ')),
        h('div', { class: 'muted small' }, r.trackName),
        win ? h('div', { class: 'small mt' }, '🏁 ', win, me >= 0 ? h('span', { class: 'red' }, '  · toi P' + (me + 1) + (gp.simulated ? ' (simulé)' : '')) : null) : h('div', { class: 'small muted mt' }, r.status === 'skipped' ? 'Retirée' : 'Non archivée'),
        r.results && Object.keys(r.results).length ? h('button', { class: 'btn sm', style: { marginTop: '6px' }, onclick: () => showRound({ season: { calendar: cal } }, i) }, 'Résultats') : null);
    })));
  };
  const subs = [['drivers', 'Pilotes'], ['teams', 'Constructeurs'], ['rounds', 'Manches']];
  const subBar = h('div', { class: 'tabs' }, subs.map(([k, l]) => h('div', { class: 'tab' + (sub === k ? ' on' : ''), onclick: e => { sub = k; subBar.querySelectorAll('.tab').forEach(t => t.classList.remove('on')); e.currentTarget.classList.add('on'); draw(); } }, l)));
  // resume de la saison sur une ligne (les grandes tuiles laissaient la place a un seul pilote par page)
  const it = (k, v, sub2) => h('div', { class: 'arc-i' }, h('small', null, k), h('b', null, v), sub2 ? h('span', { class: 'muted' }, sub2) : null);
  box.append(h('div', { class: 'arcsum' },
    it('Ton classement', sm.pos ? 'P' + sm.pos : '—', (sm.points || 0) + ' pts' + (sm.team ? ' · ' + sm.team : '')),
    it('V · podiums · poles', (sm.wins || 0) + ' · ' + (sm.podiums || 0) + ' · ' + (sm.poles || 0)),
    it('Champion', sm.championName || '—', sm.teamChampion ? 'Constructeurs : ' + sm.teamChampion : ''),
    it('Manches', done + ' / ' + cal.length)),
    a.partial ? h('div', { class: 'panel mt small' }, '⚠ ' + a.partial) : null,
    subBar, inner);
  draw();
}

function hubTeams(s, body) {
  body.append(h('table', { class: 'tb' }, h('tr', null, h('th', null, 'Pos'), h('th', null, 'Écurie'), h('th', null, 'Victoires'), h('th', { class: 'pts' }, 'Points')),
    s.standings.teams.map((t, i) => h('tr', { class: t.id === s.season.cfg.player.team ? 'me' : '' }, h('td', { class: 'pos ' + (i < 3 ? 'p' + (i + 1) : '') }, i + 1),
      h('td', null, h('span', { class: 'tm' }, h('i', { style: { background: t.color } }), t.name)), h('td', null, t.wins || ''), h('td', { class: 'pts' }, t.points)))));
}

async function hubGrid(s, body) {
  const pack = s.pack;
  const cfg = s.season.cfg;
  const free = await API.get('/save/' + s.id + '/free-drivers');
  const pool = {};
  for (const t of pack.teams) for (const d of t.drivers.concat(t.reserves)) if (!pool[d.id]) pool[d.id] = Object.assign({ from: t.name }, d);
  for (const d of free) if (!pool[d.id]) pool[d.id] = Object.assign({ from: d.source }, d);
  for (const d of cfg.extraDrivers || []) if (!pool[d.id]) pool[d.id] = Object.assign({ from: 'espoir' }, d);
  const opts = Object.values(pool).sort((a, b) => (b.rating || 0) - (a.rating || 0));
  const others = s.type !== 'myteam' ? pack.teams.filter(t => !t.official) : [];
  const perf = !s.perf ? '' : s.perf.physical ? 'Toutes les écuries ont la même physique : le launcher ajoute du lest et une bride selon la hiérarchie réelle de ' + s.season.year + '. La note « Voiture » change ce handicap.'
    : s.perf.mode === 'off' ? 'Écarts physiques désactivés dans les réglages.' : 'Chaque voiture a sa propre physique : les écarts viennent du mod, sans lest ajouté.';
  body.append(h('div', { class: 'gridbar' }, h('div', null, h('h3', null, 'Mon baquet'), h('div', { class: 'row' },
      selectEl(pack.teams.filter(t => t.official).map(t => [t.id, t.name]).concat((cfg.extraTeams || []).map(t => [t.id, t.name])), cfg.player.team, v => safe(async () => { await API.post('/save/' + s.id + '/grid', { player: { team: v } }); renderHub(s.id); })),
      seg([[0, 'Baquet 1'], [1, 'Baquet 2']], cfg.player.seat, v => safe(async () => { await API.post('/save/' + s.id + '/grid', { player: { seat: +v } }); renderHub(s.id); })))),
    h('div', { class: 'muted small' }, 'Choisis un pilote dans un baquet : s\'il roulait ailleurs, les deux pilotes sont échangés, et sa livrée est prête pour la course suivante. ' + perf),
    others.length ? h('div', null, h('h3', null, 'Écuries hors saison'), h('div', { class: 'row' }, others.map(t => h('label', { class: 'check' },
      h('input', { type: 'checkbox', checked: !!(cfg.teams[t.id] && cfg.teams[t.id].enabled), onchange: e => safe(async () => { await API.post('/save/' + s.id + '/grid', { teams: { [t.id]: { enabled: e.target.checked } } }); renderHub(s.id); }) }), t.name)))) : null));
  const teams = pack.teams.filter(t => t.official || (cfg.teams[t.id] && cfg.teams[t.id].enabled)).map(t => Object.assign({}, t)).concat((cfg.extraTeams || []).map(t => Object.assign({ drivers: [], carName: t.car }, t)));
  body.append(h('div', { class: 'teamgrid' }, teams.map(t => {
    const seats = cfg.seats[t.id] || [];
    const tr = cfg.teams[t.id] && cfg.teams[t.id].rating != null ? cfg.teams[t.id].rating : t.rating;
    return h('div', { class: 'tg' }, h('div', { class: 'stripe', style: { background: t.color } }),
      h('div', { class: 'row' }, h('b', { class: 'grow h', style: { fontSize: '17px' } }, t.name), h('span', { class: 'muted small' }, 'Voiture'),
        h('input', { type: 'number', min: 60, max: 100, step: 0.5, value: tr, disabled: t.id === 'myteam', style: { width: '82px', minWidth: 0 }, title: 'Performance de la voiture (100 = la meilleure)', onchange: e => safe(async () => { await API.post('/save/' + s.id + '/grid', { teams: { [t.id]: { rating: +e.target.value } } }); }) })),
      s.perf && s.perf.physical && s.perf.teams[t.id] ? h('div', { class: 'muted small' }, s.perf.teams[t.id].ballast || s.perf.teams[t.id].restrictor ? 'Handicap de l\'année : +' + s.perf.teams[t.id].ballast + ' kg · bride ' + s.perf.teams[t.id].restrictor + ' % (≈ ' + String(s.perf.teams[t.id].gap).replace('.', ',') + ' % au tour)' : 'Voiture de référence (aucun handicap)') : null,
      [0, 1].map(i => {
        const isMe = cfg.player.team === t.id && cfg.player.seat === i;
        if (isMe) return h('div', { class: 'seat' }, h('span', { class: 'badge red' }, 'TOI'), h('b', null, STATE.profile.name), h('span', { class: 'muted small' }, '#' + STATE.profile.number));
        const cur = seats[i];
        return h('div', { class: 'seat' }, h('select', { onchange: e => safe(async () => { const d = pool[e.target.value]; await API.post('/save/' + s.id + '/grid', { assign: { team: t.id, seat: i, driver: e.target.value || null, junior: d && d.junior } }); renderHub(s.id); }) },
          h('option', { value: '' }, '— vide —'), opts.map(d => h('option', { value: d.id, selected: d.id === cur }, d.name + ' (' + (d.rating ? Math.round(d.rating) : '?') + ') — ' + d.from))),
        cur ? h('input', { type: 'number', class: 'rate', min: 50, max: 100, step: 0.5, value: Math.round(((cfg.ratings[cur] != null ? cfg.ratings[cur] : (pool[cur] || {}).rating) || 78) * 10) / 10, title: 'Niveau du pilote', style: { width: '78px', minWidth: 0 },
          onchange: e => safe(async () => { await API.post('/save/' + s.id + '/grid', { ratings: { [cur]: +e.target.value } }); }) }) : null);
      }));
  })));
}
