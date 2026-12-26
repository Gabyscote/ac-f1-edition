'use strict';
// Endurance et GT : une partie ouverte.

// ------------------------------------------------------------------ Endurance : hub d'une partie
async function renderEnduHub(id, tab) {
  const s = await API.get('/v2/endurance/save/' + encodeURIComponent(id));
  const gt = s.category === 'gt';
  catTheme(catColor(gt ? 'gt' : 'endurance'));
  crumbs('Accueil', gt ? 'GT' : 'Endurance', s.name);
  FX.setScene(s.type !== 'quick' ? 'career' : 'grand_prix');
  const sid = encodeURIComponent(s.id);
  const meCls = (s.roster.find(e => e.isPlayer) || {}).cls;
  const tabs = s.type === 'quick' ? [['next', 'Course'], ['res', 'Résultats']] : [['next', s.next ? 'Prochaine manche' : 'Fin de saison'], ['std', 'Classement'], ['cal', 'Calendrier'], ['res', 'Résultats']];
  if (s.type !== 'quick' && !s.career) tabs.splice(3, 0, ['saison', 'Saison complète']);
  if (s.type === 'career') tabs.splice(1, 0, ['career', 'Carrière'], ['palmares', 'Palmarès']);
  const cur = tabs.some(t => t[0] === tab) ? tab : 'next';
  const body = h('div');
  view(h('div', { class: 'row' }, h('h1', { class: 'grow' }, s.name), h('span', { class: 'badge' }, s.type === 'quick' ? 'Course' : s.type === 'career' ? 'Saison ' + ((s.pro.history || []).length + 1) + ' · ' + s.year : 'Championnat ' + s.year)),
    h('div', { class: 'row mt' }, s.classes.map(c => h('span', { class: 'ecls', style: { '--c': c.color } }, c.label + ' · ' + c.entries)), h('span', { class: 'muted small' }, 'Ta classe : '), clsBadge(meCls)),
    h('div', { class: 'tabs' }, tabs.map(([k, l]) => h('div', { class: 'tab' + (k === cur ? ' on' : ''), onclick: () => { history.replaceState(null, '', '#/endurance/' + sid + '/' + k); renderEnduHub(s.id, k); } }, l))),
    body);

  if (cur === 'next') {
    const nx = s.next;
    if (s.pending) {
      body.append(h('div', { class: 'panel row' }, h('div', { class: 'grow' }, h('h2', null, 'Une course est en attente'), h('div', { class: 'muted' }, 'Lancée mais pas encore validée.')),
        h('button', { class: 'btn pri big', onclick: () => enduOverlay(s.id) }, 'Reprendre la course ▸')));
    } else if (nx) {
      const outline = nx.track ? '/img/track/' + encodeURIComponent(nx.track) + '/' + encodeURIComponent(nx.layout || '-') + '/outline.png' : null;
      const hours = s.cfg.raceHours || nx.hours;
      body.append(h('div', { class: 'next' },
        h('div', { class: 'gpcard' }, outline ? h('img', { class: 'outline', src: outline, onerror: 'this.remove()' }) : null,
          h('div', { class: 'rnd' }, s.type === 'quick' ? 'Course d\'endurance' : 'Manche ' + nx.round + ' / ' + s.calendar.length),
          h('div', { class: 'gp' }, nx.name), h('div', { class: 'row muted' }, flag(nx.flag), nx.trackName || nx.track || ''),
          h('div', { class: 'kv mt' },
            h('b', null, 'Casque'), casqueLigne((s.roster.find(e => e.isPlayer) || {}).car),
            h('b', null, 'Durée'), h('span', null, hours + ' h de course en ' + s.cfg.realMinutes + ' min réelles'),
            h('b', null, 'Séances'), h('span', null, [s.cfg.practice && 'Essais', s.cfg.quali && 'Qualifications', 'Course'].filter(Boolean).join(' + ')),
            h('b', null, 'Météo'), h('span', null, (E_WX.find(w => w[0] === s.cfg.weather) || E_WX[0])[1]),
            h('b', null, 'IA'), h('span', null, diffLabel(s.cfg.difficulty) + ' · agressivité ' + s.cfg.aggression + ' %'))),
        h('div', { class: 'col' },
          h('button', { class: 'btn pri big', onclick: () => enduLaunch(s.id) }, 'Lancer la course ▸'),
          s.type !== 'quick' ? h('button', { class: 'btn', onclick: () => { if (confirm('Simuler cette manche sans la jouer ?')) safe(async () => { FX.playSting('time_skip'); await API.post('/v2/endurance/save/' + sid + '/simulate', {}); renderEnduHub(s.id, 'res'); }); } }, 'Simuler la manche') : null,
          myStanding(s, meCls), s.life ? sections('endu-course', [['Briefing', enduBriefing(s)], ['Paddock', enduFeed(s.life.feed.slice(0, 2))]]) : null)));
    } else {
      if (s.type === 'career') body.append(enduCareerEnd(s));
      else body.append(h('div', { class: 'panel row' }, h('div', { class: 'grow' }, h('h2', null, s.type === 'quick' ? 'Course terminée' : 'Championnat terminé'), myStanding(s, meCls)),
        h('button', { class: 'btn pri', onclick: () => go((gt ? '#/gt' : '#/endurance') + '/nouvelle/' + s.type) }, 'Nouvelle partie ▸')));
    }
  }
  if (cur === 'next' && s.type !== 'quick') body.prepend(coteStrip(s.id));
  if (cur === 'saison') return coteTab(s.id, body, () => renderEnduHub(s.id, 'saison')).then(hintsUi);
  if (cur === 'career') body.append(enduCareerTab(s));
  if (cur === 'palmares') body.append(enduPalmares(s));
  if (cur === 'std') {
    const ids = s.classes.map(c => c.id).filter(k => (s.standings[k] || []).length);
    body.append(ids.length ? sections('endu-classement', ids.map(k => [ECLS[k].label, h('div', { class: 'panel' },
      h('table', { class: 'tb' }, h('tr', null, h('th', null, 'Pos'), h('th', null, 'Pilote'), h('th', null, 'Voiture'), h('th', null, 'Victoires'), h('th', null, 'Podiums'), h('th', { style: { textAlign: 'right' } }, 'Points')),
        s.standings[k].map((r, i) => h('tr', { class: r.isPlayer ? 'me' : '' }, h('td', { class: 'pos' }, String(i + 1)), h('td', null, h('b', null, r.name)), h('td', { class: 'muted' }, r.car || ''),
          h('td', null, String(r.wins)), h('td', null, String(r.podiums)), h('td', { class: 'pts' }, String(r.points))))))]))
      : h('div', { class: 'empty' }, 'Le classement apparaîtra après la première manche.'));
  }
  if (cur === 'cal') {
    body.append(h('div', { class: 'cal' }, s.calendar.map((r, i) => {
      const me = r.status === 'done' ? (r.results.race || []).find(x => x.isPlayer) : null;
      return h('div', { class: 'rc' + (r.status === 'done' ? ' done' : '') + (s.next && s.next.roundIdx === i ? ' cur' : '') },
        h('div', { class: 'n' }, 'MANCHE ' + r.round + ' · ' + r.hours + ' H'), h('div', { class: 'g' }, flag(r.flag), r.name),
        h('div', { class: 'muted small' }, me ? (me.dnf ? 'Abandon' : 'P' + me.posClass + ' en ' + ECLS[meCls].label + ' · ' + (me.points || 0) + ' pts') : r.trackName || ''));
    })));
  }
  if (cur === 'res') {
    const done = s.calendar.filter(r => r.status === 'done').reverse();
    body.append(done.length ? sections('endu-resultats', done.map(r => [r.name, h('div', { class: 'panel' }, enduTable(r.results.race || []))]))
      : h('div', { class: 'empty' }, 'Aucun résultat pour l\'instant.'));
  }
  body.append(h('div', { class: 'footer-actions' },
    h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Accueil'),
    s.type !== 'quick' && !s.next && !s.pending ? h('button', { class: 'btn', onclick: () => openPoster(s.id) }, 'Affiche de la saison') : null,
    h('button', { class: 'btn sm', onclick: () => { if (confirm('Supprimer « ' + s.name + ' » ?')) safe(async () => { await API.post('/v2/endurance/save/' + sid + '/delete', {}); go(gt ? '#/gt/parties' : '#/endurance/parties'); }); } }, 'Supprimer la partie')));
  hintsUi();
}
function myStanding(s, cls) {
  const st = (s.standings[cls] || []);
  const i = st.findIndex(r => r.isPlayer);
  if (i < 0) return h('div', { class: 'tiles' }, tile('Ta classe', ECLS[cls].label, s.roster.filter(e => e.cls === cls).length + ' voitures'));
  return h('div', { class: 'tiles' }, tile('Classement ' + ECLS[cls].label, 'P' + (i + 1), st[i].points + ' pts'), tile('Victoires', String(st[i].wins), st[i].podiums + ' podium' + (st[i].podiums > 1 ? 's' : '')));
}
