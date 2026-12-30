'use strict';
// Une partie ouverte : bandeau, onglets, prochaine course.

// ------------------------------------------------------------------ hub d'une partie
let HUB_TAB = 'next';

async function renderHub(id, tab) {
  if (tab) HUB_TAB = tab;
  const s = await API.get('/save/' + id);
  window.CUR = s;
  if (s.card && s.card.color) teamTheme(s.card.color); else catTheme(catColor(LEVEL_CAT[s.season.level] || 'f1'));
  if (!POLL) FX.setScene(sceneForHub(s));
  const TYPES = { quick: 'Course rapide', championship: 'Championnat', career: 'Carrière', myteam: 'Mon Écurie' };
  crumbs('Accueil', TYPES[s.type], s.name);
  // peu d'onglets, ranges par question : quoi courir, ou j'en suis, ma voiture, les autres. Les onglets a deux volets gardent leurs adresses (drivers / teams, garage / dev).
  const tabs = [['next', s.seasonOver ? 'Fin de saison' : 'Prochaine course'], ['cal', 'Calendrier'], ['drivers', 'Classement', [['drivers', 'Pilotes'], ['teams', 'Constructeurs']]]];
  if (!s.parent) tabs.splice(2, 0, ['saison', 'Saison complète']);
  if (s.career) tabs.push(['career', 'Carrière']);
  if (s.myteam) tabs.push(['team', 'Mon Écurie']);
  if (s.career && s.dev) tabs.push(['garage', 'Voiture', [['garage', 'Garage'], ['dev', 'Développement'], ['parts', 'Moteur et pièces'], ['devs', 'Écuries rivales']]]);
  const partsTab = () => (s.next && componentsPanel(s, s.season.calendar[s.next.roundIdx], true)) || h('div', { class: 'panel' }, engineBox(s));
  if (!s.dev && s.next && componentsPanel(s, s.season.calendar[s.next.roundIdx])) tabs.push(['parts', 'Pièces']);
  tabs.push(['grid', 'Grille & mercato']);
  if ((s.archives || []).length) tabs.push(['archives', 'Saisons passées']);
  tabs.push(['settings', 'Réglages']);
  if (s.type === 'quick') { tabs.length = 0; tabs.push(['next', s.seasonOver ? 'Résultats' : 'Course'], ['grid', 'Grille'], ['settings', 'Réglages']); }
  const inTab = t => t[0] === HUB_TAB || (t[2] || []).some(x => x[0] === HUB_TAB);
  if (!tabs.some(inTab)) HUB_TAB = 'next';
  const subs = tabs.find(inTab)[2];
  const body = h('div');
  // bandeau de la partie : ton ecurie, ta voiture et tes chiffres, comme l'ecran de carriere d'un jeu
  const cd = s.card || {};
  const hst = (k, v) => h('div', null, h('b', null, v == null || v === '' ? '—' : v), h('small', null, k));
  view(h('div', { class: 'hhero', style: { '--tc': cd.color || 'var(--red)' } },
      cd.preview ? h('div', { class: 'hh-img', style: { backgroundImage: 'url("' + cd.preview + '")' } }) : null,
      h('div', { class: 'hh-l' }, h('h1', null, s.type === 'quick' ? s.season.label : (cd.team || s.season.label)), h('div', { class: 'sub' }, (s.type === 'quick' ? s.name : s.name.includes(s.season.label) ? s.name : s.season.label + ' · ' + s.name))),
      h('div', { class: 'hh-stats' }, s.type === 'quick' ? null : hst('Classement', cd.pos ? 'P' + cd.pos : null), s.type === 'quick' ? null : hst('Points', cd.points), s.type === 'quick' ? null : hst('Manche', (s.seasonOver || !s.next ? s.standings.total : (s.next.round || s.next.roundIdx + 1)) + ' / ' + s.standings.total),
        cd.money != null ? hst('Budget', String(Math.round(cd.money * 10) / 10).replace('.', ',') + ' M€') : null, cd.rep != null ? hst('Réputation', cd.rep) : null),
      s.pending ? h('button', { class: 'btn pri', onclick: () => raceOverlay(s.id) }, 'Reprendre la course ▸') : null),
    h('div', { class: 'tabs' }, tabs.map(t => h('div', { class: 'tab' + (inTab(t) ? ' on' : ''), onclick: () => { HUB_TAB = t[0]; renderHub(id); } }, t[1]))),
    subs ? h('div', { class: 'cp-chips hubsubs' }, subs.map(([k, l]) => h('button', { class: 'cp-chip' + (HUB_TAB === k ? ' on' : ''), onclick: () => { HUB_TAB = k; FX.play('tab'); renderHub(id); } }, l))) : null, body);
  const T = { next: hubNext, cal: hubCalendar, saison: (s, body) => coteTab(s.id, body, () => renderHub(id)), drivers: hubDrivers, teams: hubTeams, grid: hubGrid, settings: hubSettings, team: hubMyTeam, career: hubCareer, dev: hubDev, devs: hubDevTeams, parts: (s, body) => body.append(partsTab()), garage: hubGarage, archives: hubArchives }[HUB_TAB];
  await T(s, body);
  if (s.type !== 'quick' && HUB_TAB === 'next') body.prepend(coteStrip(s.id, s.career ? () => careerStrip(s) : null));
  if (s.pending && !POLL && !OV_DISMISSED[s.id]) raceOverlay(s.id);
  // fond aux couleurs de l'ecurie
  if ((location.hash || '').startsWith('#/partie/' + id)) {
    BG_HUB = { id, o: { mode: 'livery', color: cd.color || catColor(homeCat()), number: (STATE.profile && STATE.profile.number) || '' } };
    setCatBg(pageCat(), BG_HUB.o);
  }
}

function hubNext(s, body) {
  if (s.seasonOver) return hubSeasonEnd(s, body);
  const n = s.next;
  const r = s.season.calendar[n.roundIdx];
  const last = lastResults(s);
  const pl = s.season.cfg.player;
  const team = s.pack && s.pack.teams.find(t => t.id === pl.team);
  const myTeam = s.season.cfg.extraTeams && s.season.cfg.extraTeams.find(t => t.id === pl.team);
  const tname = team ? team.name : myTeam ? myTeam.name : pl.team;
  const mateId = (s.season.cfg.seats[pl.team] || [])[1 - pl.seat];
  let mate = null;
  if (mateId && s.pack) for (const t of s.pack.teams) for (const d of t.drivers.concat(t.reserves || [])) if (d.id === mateId) mate = d.name;
  if (mateId && !mate) { const x = (s.season.cfg.extraDrivers || []).find(d => d.id === mateId); mate = x ? x.name : mateId; }
  const wx = WEATHER.find(w => w[0] === (r.weather || s.settings.weather || 'auto'));
  const two = s.season.level !== 'F1' && n.steps.includes('sprint');
  const stepLabel = two ? (n.step === 'sprint' ? 'Course courte, grille inversée' : n.step === 'gp' ? 'Course longue' : 'Essais + qualifications') : n.step === 'sprint' ? 'Sprint' : n.step === 'qualif' ? 'Essais + qualifications (grille pénalisée ensuite)' : n.steps.includes('sprint') ? 'Grand Prix (après le sprint)' : n.steps.includes('qualif') ? 'Course (grille avec pénalités)' : 'Week-end';
  const outline = r.track ? '/img/track/' + encodeURIComponent(r.track) + '/' + encodeURIComponent(r.layout || '-') + '/outline.png' : null;
  const parts = componentsPanel(s, r), vie = viePanel(s);
  body.append(h('div', { class: 'next' },
    h('div', { class: 'gpcard' }, outline ? h('img', { class: 'outline', src: outline, onerror: 'this.remove()' }) : null,
      h('div', { class: 'rnd' }, (s.type === 'quick' ? '' : 'Manche ' + r.round + ' / ' + s.season.calendar.length + ' · ') + stepLabel),
      h('div', { class: 'gp' }, r.gp), h('div', { class: 'row muted' }, flag(r.flag), r.name, ' · ', fmtDate(r.date)),
      h('div', { class: 'kv mt' }, h('b', null, 'Circuit AC'), h('span', null, r.trackName || r.track, s.pending ? null : h('button', { class: 'btn sm', style: { marginLeft: '8px' }, onclick: () => safe(() => trackChoice(s, n.roundIdx)) }, 'Changer de tracé')),
        h('b', null, 'Écurie'), h('span', null, tname, mate ? ' (coéquipier : ' + mate + ')' : ''),
        n.livery ? h('b', null, 'Livrée') : null, n.livery ? h('span', null, n.livery.name, n.livery.special ? h('span', { class: 'badge red', style: { marginLeft: '8px' } }, 'SPÉCIALE') : null) : null,
        s.pending ? null : [h('b', null, 'Casque'), casqueLigne(n.car)],
        h('b', null, 'Format'), h('span', null, (FORMATS.find(f => f[0] === s.settings.format) || FORMATS[0])[1] + ' · ' + s.settings.distancePct + ' % de distance'),
        h('b', null, 'Météo'), h('span', null, wx ? wx[1] : r.weather, n.rainRisk ? h('span', { class: 'muted' }, ' · météo changeante possible en course (' + n.rainRisk + ' %)') : null), h('b', null, 'Niveau IA'), h('span', null, diffLabel(s.settings.difficulty))),
      n.banned ? h('div', { class: 'mt' }, h('span', { class: 'badge red' }, 'PERMIS SUSPENDU'), ' Trop de points de pénalité : un réserviste court à ta place, tu reviens à la course suivante.') : null,
      h('div', { class: 'row mt2' },
        n.banned ? h('button', { class: 'btn pri big', onclick: () => safe(async () => { FX.playSting('time_skip'); await API.post('/save/' + s.id + '/simulate'); renderHub(s.id); }) }, 'Laisser le réserviste courir ▸')
          : h('button', { class: 'btn pri big', onclick: () => launch(s.id) }, 'Lancer ' + (r.resume && r.resume.step === n.step ? (r.resume.at === 'race' ? (n.step === 'sprint' ? 'le sprint (grille de tes qualifs)' : 'la course (grille de tes qualifs)') : 'les qualifications') : n.step === 'sprint' ? (two ? 'la course courte' : 'le sprint') : n.step === 'qualif' ? 'les essais et qualifications' : 'le Grand Prix') + ' ▸'),
        n.banned ? null : h('button', { class: 'btn', onclick: () => { if (confirm('Simuler cette séance sans la jouer ?')) safe(async () => { FX.playSting('time_skip'); await API.post('/save/' + s.id + '/simulate'); renderHub(s.id); }); } }, 'Simuler'),
        h('select', { onchange: e => safe(async () => { await API.post('/save/' + s.id + '/round/' + n.roundIdx, { weather: e.target.value === 'auto' ? 'reset' : e.target.value }); renderHub(s.id); }) },
          WEATHER.map(([v, l]) => h('option', { value: v, selected: (r.weather || 'auto') === v }, 'Météo : ' + l))))),
    sections('partie-course', [
      vie ? ['Vie de pilote', vie] : null,
      s.briefing ? ['Briefing', h('div', { class: 'panel brief' }, h('h3', null, 'Briefing'), h('div', { class: 'kv mt' }, s.briefing.items.map(it => [h('b', null, it.k), h('span', null, it.v)])))] : null,
      s.feed && s.feed.length ? ['Paddock', h('div', { class: 'panel' }, h('h3', null, 'Dans le paddock'), h('div', { class: 'feed mt' }, s.feed.slice(0, 4).map(feedItem)))] : null,
      s.type === 'quick' ? null : ['Classement', h('div', { class: 'panel' }, h('h3', null, 'Classement pilotes'), s.standings.drivers.length ? h('table', { class: 'tb mt' }, s.standings.drivers.slice(0, 7).map((d, i) => h('tr', { class: d.id === 'player' ? 'me' : '' },
        h('td', { class: 'pos' }, i + 1), h('td', null, h('span', { class: 'tm' }, h('i', { style: { background: d.color } }), d.name)), h('td', { class: 'pts' }, d.points)))) : h('div', { class: 'muted small mt' }, 'Aucune manche courue pour l\'instant.'))],
      last ? ['Dernier résultat', h('div', { class: 'panel' }, h('h3', null, 'Dernier résultat — ' + last.round.gp + (last.step === 'sprint' ? ' (sprint)' : '')),
        h('div', { class: 'mt' }, resultTable(Object.assign({}, last.res, { order: last.res.order.slice(0, 8) }))),
        last.res.adaptive ? h('div', { class: 'small muted mt' }, adaptiveLabel(last.res.adaptive)) : null,
        last.res.report && last.res.report.me ? h('button', { class: 'btn sm mt', onclick: () => showReport(last.round.gp + (last.step === 'sprint' ? ' — sprint' : ''), last.res.report) }, 'Fiche de course ▸') : null)] : null,
      parts ? ['Pièces', parts] : null])));
}

function feedItem(f) {
  return h('div', { class: 'fd ' + (f.kind || '') }, h('b', null, f.title), h('span', null, f.text), h('small', { class: 'muted' }, (f.after ? 'Après le ' : 'Avant le ') + (f.gp || '')));
}

function adaptiveLabel(a) {
  const g = a.gapPct;
  const vs = a.source === 'qualifications' ? 'en qualif' : 'en rythme de course';
  const txt = g == null ? '' : (Math.abs(g) < 0.15 ? 'Tu étais au niveau de ' + (a.mate || 'ton coéquipier') + ' ' + vs : 'Tu étais ' + Math.abs(g).toFixed(2).replace('.', ',') + ' % ' + (g < 0 ? 'plus rapide' : 'plus lent') + ' que ' + (a.mate || 'ton coéquipier') + ' ' + vs);
  return 'Niveau IA adaptatif : ' + txt + (a.after !== a.before ? ' → niveau ' + a.before + ' → ' + a.after : ' → niveau inchangé (' + a.after + ')');
}
