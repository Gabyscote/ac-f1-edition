'use strict';
// Partie : garage, livrees, developpement, pieces moteur.

// Garage (carriere) : ta voiture en 3D + son developpement
function hubGarage(s, body) {
  const me = (s.cars || {}).player || {};
  const team = (s.pack && s.pack.teams.find(t => t.id === s.season.cfg.player.team)) || {};
  const d = s.dev;
  const v = srView({ autoRotate: true }, 'garage'); v.append(viewToggle(v));
  body.append(h('div', { class: 'garage', style: { '--tc': team.color || '#e10600' } }, v,
    h('div', { class: 'g-info' }, h('div', { class: 'sr-year' }, s.season.label), h('div', { class: 'sr-team-name' }, team.fullName || team.name || ''),
      h('div', { class: 'sr-driver' }, h('span', { class: 'sr-num' }, STATE.profile.number || ''), h('div', null, h('b', null, STATE.profile.name), h('small', null, flag(STATE.profile.nat), team.carName || ''))),
      d ? h('div', { class: 'g-dev' }, d.areas.map(a => h('div', { class: 'g-a' }, h('span', null, a.label), h('div', { class: 'bar' }, h('i', { style: { width: (a.level / a.max * 100) + '%' } })), h('b', null, a.level + '/' + a.max))),
        h('div', { class: 'muted small mt' }, 'Lest ' + d.handicap.ballast + ' kg · bride ' + d.handicap.restrictor + ' % · ' + d.money + ' M€'),
        h('button', { class: 'btn pri mt', onclick: () => { HUB_TAB = 'dev'; renderHub(s.id); } }, 'Développer la voiture ▸')) : null,
      h('button', { class: 'btn ghost mt', onclick: () => liveryOptions(s, team) }, '🎨 Livrées (toi · coéquipier)'))));
  if (me.car) srShow(v, me.car, me.skin); else v.classList.add('sr-error');
}

// Garage : quelle livree pour toi et pour ton coequipier (le casque et le nom restent ceux de chacun)
function liveryOptions(s, team) {
  const st = s.settings || {};
  let pm = st.liveryPlayer || 'auto', mm = st.liveryMate || 'team', custom = st.liveryCustom && (st.liveryCustom.car === team.car || (team.altCars || []).includes(st.liveryCustom.car)) ? st.liveryCustom.skin : '', customCar = custom ? st.liveryCustom.car : team.car;
  const ov = h('div', { class: 'overlay', onclick: e => { if (e.target === ov) ov.remove(); } });
  const grid = h('div', { class: 'lv-grid' });
  const seg2 = (opts, get, set) => { const w = h('div', { class: 'seg' }); const draw = () => { w.innerHTML = ''; for (const [v, lab] of opts) w.append(h('button', { class: get() === v ? 'on' : '', onclick: () => { set(v); draw(); drawGrid(); } }, lab)); }; draw(); return w; };
  let libs = null;
  function drawGrid() {
    grid.innerHTML = '';
    if (pm !== 'custom' && mm !== 'custom') { grid.style.display = 'none'; return; }
    grid.style.display = '';
    if (!libs) { grid.append(h('div', { class: 'muted' }, 'Chargement des livrées…')); return; }
    for (const l of libs) {
      grid.append(h('button', { class: 'lv-tile' + (custom === l.skin ? ' on' : ''), title: l.label, onclick: () => { custom = l.skin; customCar = l.car || team.car; drawGrid(); } },
        l.preview ? h('img', { src: l.preview, loading: 'lazy', alt: '' }) : null, h('span', null, l.label)));
    }
  }
  API.get('/liveries?car=' + encodeURIComponent(team.car || '') + '&alt=' + encodeURIComponent((team.altCars || []).join(','))).then(l => { libs = l || []; drawGrid(); }).catch(() => { libs = []; drawGrid(); });
  ov.append(h('div', { class: 'modal', style: { maxWidth: '860px' } },
    h('h3', null, '🎨 Livrées de la saison'),
    h('div', { class: 'muted small' }, 'Ton nom, ton numéro et ton casque restent les tiens. Ça s\'applique aux prochaines courses.'),
    h('div', { class: 'row mt' }, h('b', { style: { minWidth: '150px' } }, 'Ton pilote'),
      seg2([['auto', 'Automatique'], ['team', 'Livrée d\'écurie'], ['custom', 'Livrée fixe']], () => pm, v => { pm = v; })),
    h('div', { class: 'muted small' }, 'Automatique : ta livrée perso si elle correspond à l\'écurie, et la livrée spéciale du Grand Prix.'),
    h('div', { class: 'row mt' }, h('b', { style: { minWidth: '150px' } }, 'Ton coéquipier'),
      seg2([['team', 'Livrée d\'écurie'], ['own', 'Ta livrée perso'], ['custom', 'Livrée fixe']], () => mm, v => { mm = v; })),
    h('div', { class: 'muted small mt' }, 'Livrée fixe : tout au long de la saison, sauf changement ici.'),
    grid,
    h('div', { class: 'row mt' }, h('span', { class: 'grow' }),
      h('button', { class: 'btn ghost', onclick: () => ov.remove() }, 'Annuler'),
      h('button', { class: 'btn pri', onclick: () => safe(async () => {
        if ((pm === 'custom' || mm === 'custom') && !custom) { toast('Choisis une livrée fixe dans la liste', false); return; }
        const body = { liveryPlayer: pm, liveryMate: mm, liveryCustom: custom ? { car: customCar, skin: custom } : null };
        await API.post('/save/' + s.id + '/settings', body); Object.assign(s.settings || (s.settings = {}), body);
        ov.remove(); toast('Livrées enregistrées', true);
      }) }, 'Enregistrer'))));
  document.body.append(ov);
}

// ---- Moteur : pièces en cubes (onglet Moteur du carré Développement) ----
const SVG_ENGINE = '<svg viewBox="0 0 64 44" width="46" height="32" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M8 18h6l3-5h20l3 5h6v6h4v8h-4v4H14l-4-6H4V20h4z"/><path d="M22 13V8h10v5M18 24h22M18 30h22"/><circle cx="50" cy="28" r="3"/></svg>';
const SVG_WRENCH = '<svg viewBox="0 0 44 44" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M30 6a9 9 0 0 0-8 12L7 33a4 4 0 0 0 6 6l15-15a9 9 0 0 0 12-8l-6 5-5-5 5-6z"/></svg>';
let DEV_SUB = 'dev';
function wearColor(w) { const t = Math.max(0, Math.min(1, (w - 30) / 70)); return 'hsl(' + Math.round(120 * (1 - t)) + ', 80%, 46%)'; }
function engineBox(s) {
  const box = h('div', { class: 'mt' });
  const draw = v => {
    box.innerHTML = '';
    if (!v || !v.enabled) { box.append(h('div', { class: 'muted small' }, 'Pas de gestion de pièces pour cette saison (F1 uniquement).')); return; }
    const call = body => safe(async () => { draw(await API.post('/save/' + s.id + '/parts', body)); });
    box.append(h('div', { class: 'row' }, h('div', { class: 'grow muted small' }, v.round ? 'Montage pour le ' + v.round + (v.locked ? ' — ' + v.locked : ' : clique un exemplaire pour le monter, + pour en ajouter un.') : (v.locked || '')),
      h('label', { class: 'small', title: 'L\'écurie change toute seule une pièce usée à 80 % ou plus avant le week-end' }, h('input', { type: 'checkbox', checked: v.auto, onchange: e => call({ auto: e.target.checked }) }), ' Auto')));
    const cell = (css, kids, opts) => h('button', Object.assign({ class: 'pcell', style: css }, opts || {}), kids);
    for (const p of v.parts) {
      const cells = p.units.map(u => {
        const isCur = u.n === p.cur;
        const col = u.dead ? '#555' : wearColor(u.wear);
        return cell({ background: u.dead ? 'rgba(80,80,80,.35)' : col.replace('hsl(', 'hsla(').replace(')', ', .45)'), borderColor: isCur ? '#2cff7a' : 'rgba(255,255,255,.22)', boxShadow: isCur ? '0 0 0 3px #2cff7a, 0 0 12px #2cff7a88' : 'none' },
          [h('span', { class: 'pn' }, u.n), h('span', { class: 'pw' }, u.dead ? 'HS' : u.wear + '%')],
          { disabled: u.dead || !!v.locked || isCur, title: p.label + ' n°' + u.n + (u.dead ? ' : hors d\'usage' : ' : usure ' + u.wear + ' %' + (isCur ? ' (monté)' : ' : clic pour le monter')), onclick: () => call({ kind: p.kind, which: u.n }) });
      });
      const over = p.used + 1 > p.quota;
      cells.push(cell({ borderStyle: 'dashed', borderColor: over ? '#e10600' : 'rgba(255,255,255,.45)', background: 'transparent' },
        [h('span', { class: 'pn', style: { fontSize: '20px' } }, '+'), over ? h('span', { class: 'pw', style: { color: '#ff5a4d' } }, '+' + p.newPenalty + ' pl.') : h('span', { class: 'pw' }, 'gratuit')],
        { disabled: !!v.locked, title: 'Monter un exemplaire neuf (n°' + (p.used + 1) + ')' + (over ? ' : pénalité de ' + p.newPenalty + ' places sur la grille' : ' : dans le quota, sans pénalité'), onclick: () => call({ kind: p.kind, which: 'new' }) }));
      for (let k = p.used + 2; k <= p.quota; k++) cells.push(h('span', { class: 'pcell ghost', title: 'Exemplaire autorisé non utilisé' }));
      const cur = p.units.find(u => u.n === p.cur) || { wear: 0 };
      box.append(h('div', { class: 'prow' },
        h('div', { class: 'plabel' }, h('b', null, p.label), h('div', { class: 'muted small' }, p.used + ' / ' + p.quota + ' · ' + (p.loss > 0 ? '−' + String(p.loss).replace('.', ',') + ' % puissance' : 'perf. pleine') + ' · panne ' + p.risk + ' %')),
        h('div', { class: 'pcells' }, cells)));
    }
    box.append(h('div', { class: 'muted small mt' }, 'Contour vert = exemplaire monté. Couleur : vert (neuf) → jaune → rouge (usé). Plus c\'est usé, moins tu as de puissance et plus le risque de panne en course augmente. + au-delà du quota = pénalité de grille.'));
  };
  API.get('/save/' + s.id + '/parts').then(draw).catch(() => box.append(h('div', { class: 'muted small' }, 'Pièces indisponibles.')));
  return box;
}
// ligne d'alerte dans « Prochaine course » : pièces à surveiller + lien vers l'onglet Moteur
function partsSummary(s) {
  const box = h('div', { class: 'row mt' });
  API.get('/save/' + s.id + '/parts').then(v => {
    if (!v || !v.enabled) return;
    const warn = v.parts.filter(p => { const c = p.units.find(u => u.n === p.cur); return p.risk >= 10 || (c && c.wear >= 70); });
    box.append(h('div', { class: 'grow small ' + (warn.length ? 'red' : 'muted') }, warn.length ? '⚠ À surveiller : ' + warn.map(p => p.label + ' (' + (p.units.find(u => u.n === p.cur) || {}).wear + ' % usé, panne ' + p.risk + ' %)').join(' · ') : 'Pièces en bon état.'),
      h('button', { class: 'btn sm', onclick: () => { HUB_TAB = 'dev'; DEV_SUB = 'engine'; renderHub(s.id); } }, 'Gérer les pièces ▸'));
  }).catch(() => {});
  return box;
}

// Pieces du joueur : exemplaires de moteur / boite, usure, effets, choix du montage pour le prochain Grand Prix
function partsBox(s) {
  const box = h('div', { class: 'mt' });
  const draw = v => {
    box.innerHTML = '';
    if (!v || !v.enabled) { box.append(h('div', { class: 'muted small' }, 'Pas de gestion de pièces pour cette saison.')); return; }
    const call = body => safe(async () => { draw(await API.post('/save/' + s.id + '/parts', body)); });
    box.append(h('div', { class: 'row' }, h('div', { class: 'grow muted small' }, v.round ? 'Montage pour le ' + v.round + ' — ' + (v.locked ? v.locked : 'choisis tes pièces avant de lancer le week-end.') : (v.locked || '')),
      h('label', { class: 'small', title: 'L\'écurie change toute seule une pièce usée à 80 % ou plus avant le week-end' }, h('input', { type: 'checkbox', checked: v.auto, onchange: e => call({ auto: e.target.checked }) }), ' Automatique (l\'écurie décide)')));
    for (const p of v.parts) {
      const cur = p.units.find(u => u.n === p.cur) || { wear: 0 };
      const chips = p.units.map(u => {
        const isCur = u.n === p.cur;
        const col = u.dead ? 'var(--muted, #888)' : u.wear >= 85 ? '#e10600' : u.wear >= 60 ? '#e8a317' : '#2fb36d';
        return h('button', { class: 'btn sm' + (isCur ? ' pri' : ' ghost'), disabled: u.dead || !!v.locked || isCur, style: { marginRight: '6px', marginTop: '4px', borderColor: col },
          title: u.dead ? 'Hors d\'usage' : isCur ? 'Montée actuellement' : 'Remonter cet exemplaire', onclick: () => call({ kind: p.kind, which: u.n }) },
          'n°' + u.n + ' · ' + (u.dead ? 'HS' : u.wear + ' %') + (isCur ? ' ✔' : ''));
      });
      const over = p.used + 1 > p.quota;
      box.append(h('div', { class: 'panel mt', style: { padding: '10px' } },
        h('div', { class: 'row' }, h('b', { class: 'grow' }, p.label + ' — ' + p.used + ' / ' + p.quota + ' ' + p.plural + ' utilisé' + (p.used > 1 ? 's' : '')),
          h('span', { class: 'badge ' + (p.risk >= 25 ? 'red' : p.risk >= 10 ? 'warn' : 'ok') }, 'panne ' + p.risk + ' %'), h('span', { class: 'badge', style: { marginLeft: '6px' } }, p.loss > 0 ? '−' + String(p.loss).replace('.', ',') + ' % de puissance' : 'performance pleine')),
        h('div', { class: 'mt' }, chips),
        h('div', { class: 'row', style: { marginTop: '8px' } },
          h('button', { class: 'btn sm', disabled: !!v.locked, onclick: () => call({ kind: p.kind, which: 'new' }) }, 'Monter un exemplaire neuf (n°' + (p.used + 1) + ')'),
          h('span', { class: 'small ' + (over ? 'red' : 'muted'), style: { marginLeft: '8px' } }, over ? '+' + p.newPenalty + ' places de pénalité sur la grille (quota dépassé)' : 'dans le quota : aucune pénalité'),
          p.fitted && p.fitted.created ? h('span', { class: 'small okc', style: { marginLeft: '8px' } }, 'exemplaire neuf monté') : null)));
    }
    box.append(h('div', { class: 'muted small mt' }, 'Plus une pièce est usée, plus tu perds en puissance, et plus le risque de panne en course grimpe (la panne arrive en piste, c\'est un abandon). Un exemplaire déjà sorti peut être remonté plus tard. Dépasser le quota coûte des places sur la grille.'));
  };
  API.get('/save/' + s.id + '/parts').then(draw).catch(() => box.append(h('div', { class: 'muted small' }, 'Pièces indisponibles.')));
  return box;
}

// Moteurs et boites : tes pieces (usure) et les penalites de grille de la prochaine manche
function componentsPanel(s, r) {
  if (s.settings.components === false || (s.season.level && s.season.level !== 'F1') || s.type === 'quick') return null;
  const me = (s.season.components || {}).player;
  const pens = r.gridPens || {};
  const names = {};
  for (const rd of s.season.calendar) for (const k of Object.keys(rd.results || {})) for (const [id, d] of Object.entries(rd.results[k].drivers || {})) names[id] = d.name;
  const y = s.season.year;
  const rule = y <= 2008 ? { e: 'moteur pour 2 Grands Prix', g: y >= 2008 ? 'boîte pour 4 Grands Prix' : null } : y <= 2013 ? { e: '8 moteurs par saison', g: 'boîte pour ' + (y === 2009 ? 4 : 5) + ' Grands Prix' } :
    { e: ({ 2014: 5, 2015: 4, 2016: 5, 2017: 4, 2018: 3, 2019: 3, 2020: 3, 2021: 3, 2022: 3 }[y] || 4) + ' moteurs par saison', g: y >= 2022 ? '4 boîtes par saison' : 'boîte pour 6 Grands Prix' };
  const pct = v => Math.min(100, Math.round((v || 0) * 100)) + ' %';
  const list = Object.entries(pens).sort((a, b) => b[1] - a[1]);
  return h('div', { class: 'panel mt' }, h('div', { class: 'row' }, h('h3', { class: 'grow' }, 'Pièces : moteur, hybride et boîte'), h('span', { class: 'muted small' }, 'Règles ' + y + ' : ' + rule.e + (rule.g ? ' · ' + rule.g : '') + ' (ramené au nombre de courses de ta saison)')),
    s.dev ? partsSummary(s) : partsBox(s),
    list.length ? h('div', { class: 'mt' }, h('b', null, 'Pénalités de grille pour ' + r.gp + ' : '), list.map(([id, p]) => h('span', { class: 'badge ' + (id === 'player' ? 'red' : 'warn'), style: { marginRight: '6px' } }, (id === 'player' ? 'Toi' : names[id] || id) + ' ' + (p >= 99 ? 'fond de grille' : '+' + p + ' places'))),
      h('div', { class: 'muted small mt' }, (s.settings.format || 'full') === 'race' ? 'Appliquées à la grille de départ.' : 'Ce Grand Prix se joue en deux lancements : essais + qualifications, puis la course sur la grille pénalisée.')) : null);
}

// liste lisible des mouvements d'argent : montant colore a gauche, libelle a droite
function ledgerList(items) {
  return h('div', { class: 'ledger' }, items.map(l => { const v = Math.round((+l.amount || 0) * 100) / 100;
    return h('div', { class: 'lg-row' }, h('b', { class: v >= 0 ? 'up' : 'down' }, (v >= 0 ? '+' : '') + v.toFixed(2).replace(/\.?0+$/, '') + ' M€'), h('span', null, l.label || '')); }));
}

function hubDev(s, body) {
  const d = s.dev;
  const hc = d.handicap;
  body.append(h('div', { class: 'split' },
    h('div', { class: 'panel' }, h('h2', null, 'Finances'), h('div', { class: 'kv mt' },
      h('b', null, 'Argent'), h('span', { class: 'h', style: { fontSize: '24px' } }, d.money + ' M€'),
      h('b', null, 'Salaire'), h('span', null, d.salary + ' M€ par course'),
      d.objective ? h('b', null, 'Objectif') : null, d.objective ? h('span', null, d.objective.label + ' · prime ' + d.objective.bonus + ' M€') : null,
      h('b', null, 'Fin de saison'), h('span', null, 'Primes selon ton classement pilote et celui de ton écurie (jusqu\'à ~17 M€ en F1)')),
      h('div', { class: 'muted small mt' }, 'L\'argent est gardé d\'une saison à l\'autre. Tu gagnes ton salaire à chaque course, plus des primes selon ta position, et la prime d\'objectif en fin de saison.'),
      d.ledger.length ? h('div', { class: 'mt2' }, h('h3', null, 'Derniers mouvements'), ledgerList(d.ledger)) : null),
    h('div', { class: 'panel' }, h('div', { class: 'row' }, h('h3', { class: 'grow' }, DEV_SUB === 'engine' ? 'Moteur et pièces' : 'Développement de ta voiture'),
      h('div', { class: 'row', style: { gap: '6px' } },
        h('button', { class: 'btn sm iconbtn' + (DEV_SUB === 'dev' ? ' pri' : ''), title: 'Développement de la voiture', html: SVG_WRENCH, onclick: () => { DEV_SUB = 'dev'; renderHub(s.id); } }),
        h('button', { class: 'btn sm iconbtn' + (DEV_SUB === 'engine' ? ' pri' : ''), title: 'Moteur et pièces', html: SVG_ENGINE, onclick: () => { DEV_SUB = 'engine'; renderHub(s.id); } }))),
      DEV_SUB === 'engine' ? engineBox(s) : null,
      DEV_SUB === 'engine' ? null : h('div', null,
      h('div', { class: 'muted small' }, 'Lest restant : ' + hc.ballast + ' kg · bride : ' + hc.restrictor + ' %. Chaque amélioration en retire, dans le jeu, pour toi et ton coéquipier.'),
      d.buysPerRound ? h('div', { class: 'mt' }, h('span', { class: 'badge' + (d.buysLeft > 0 ? ' ok' : ' red') }, d.buysLeft > 0 ? 'Encore ' + d.buysLeft + ' amélioration' + (d.buysLeft > 1 ? 's' : '') + ' possible' + (d.buysLeft > 1 ? 's' : '') + ' avant la prochaine course' : 'L\'usine attend la prochaine course (' + d.buysPerRound + ' améliorations max entre deux courses)')) : null,
      h('div', { class: 'col mt' }, d.areas.map(a => h('div', { class: 'row' },
        h('div', { class: 'grow' }, h('b', null, a.label), h('div', { class: 'muted small' }, a.desc + ' · ' + a.effect + ' par niveau'),
          h('div', { class: 'bar mt', style: { width: '220px' } }, h('i', { style: { width: (a.level / a.max * 100) + '%' } }))),
        h('span', { class: 'muted' }, a.level + '/' + a.max),
        h('button', { class: 'btn sm pri', disabled: a.cost == null || d.money < a.cost || (d.buysPerRound && d.buysLeft <= 0), onclick: () => safe(async () => { await API.post('/save/' + s.id + '/dev', { area: a.id }); toast(a.label + ' amélioré', true); renderHub(s.id); }) }, a.cost == null ? 'Max' : a.cost + ' M€'))))))),
    h('div', { class: 'panel mt' }, h('h3', null, 'Course au développement'), h('div', { class: 'muted small' }, 'Toutes les écuries se développent pendant la saison ; celles qui sont derrière au championnat poussent un peu plus.'),
      devNews(s, d),
      h('table', { class: 'tb mt' }, d.teams.map(t => h('tr', { class: t.mine ? 'me' : '' },
        h('td', null, h('span', { class: 'tdot', style: { background: (((s.standings && s.standings.teams.find(x => x.id === t.id)) || {}).color) || '#888' } }), ((s.standings && s.standings.teams.find(x => x.id === t.id)) || {}).name || t.id),
        h('td', null, h('div', { class: 'bar', style: { width: '260px' } }, h('i', { style: { width: (t.levels / t.max * 100) + '%', background: (((s.standings && s.standings.teams.find(x => x.id === t.id)) || {}).color) || undefined } }))),
        h('td', { class: 'muted' }, t.handicap.ballast + ' kg · ' + t.handicap.restrictor + ' %'))))));
}

// Actus de developpement des ecuries rivales (coups d'eclat et pieces ratees)
function devNews(s, d) {
  const ev = (d.log || []).filter(l => l.who === 'ia' && l.kind);
  if (!ev.length) return null;
  const nm = id => (((s.standings && s.standings.teams.find(x => x.id === id)) || {}).name) || id;
  return h('div', { class: 'muted small mt' }, ev.slice(0, 4).map(l => h('div', null,
    (l.kind === 'bond' ? '📈 ' : '📉 ') + 'Manche ' + l.round + ' · ' + nm(l.team) + (l.kind === 'bond' ? ' sort une grosse évolution' : ' rate une évolution et recule') + ' (' + ((AREA_FR || {})[l.area] || l.area) + ')')));
}

const AREA_FR = { aero: 'aérodynamique', engine: 'moteur', chassis: 'châssis', suspension: 'suspension', reliability: 'allègement' };
