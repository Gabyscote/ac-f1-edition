import { api, h, icon, view, guard, toast } from '../core.js';
import { onLeave, refreshHome } from '../main.js';

const STATUS = { waiting: 'Content Manager ouvre la course…', running: 'Course en cours dans Assetto Corsa', finished: 'Course terminée : résultats prêts', closed: 'Jeu fermé sans résultat de course', notStarted: 'Le jeu n\'a pas démarré' };
const COLORS = { HYPERCAR: '#e4002b', LMP2: '#0072ce', LMP3: '#8e44ad', GT3: '#f39200' };
const LABEL = { HYPERCAR: 'Hypercar', LMP2: 'LMP2', LMP3: 'LMP3', GT3: 'GT3' };
const clsTag = c => h('span', { class: 'cl', style: { '--c': COLORS[c] || '#555' } }, LABEL[c] || c);

function resultTable(rows) {
  return h('table', { class: 't' },
    h('thead', null, h('tr', null, h('th', { class: 'n' }, 'Pos'), h('th', null, 'Classe'), h('th', { class: 'n' }, 'Cl.'), h('th', null, 'Pilote'), h('th', null, 'Voiture'), h('th', { class: 'n' }, 'Tours'), h('th', { class: 'n' }, 'Meilleur tour'), h('th', { class: 'n' }, 'Pts'))),
    h('tbody', null, rows.map(r => h('tr', { class: r.isPlayer ? 'me' : '' }, h('td', { class: 'n' }, r.dnf ? 'Ab.' : String(r.pos)), h('td', null, clsTag(r.cls)), h('td', { class: 'n' }, String(r.posClass)),
      h('td', null, r.name), h('td', { class: 'muted' }, r.car || ''), h('td', { class: 'n' }, String(r.laps || 0)), h('td', { class: 'n' }, r.best || ''), h('td', { class: 'n' }, String(r.points || 0))))));
}

function standingsBox(st, classes) {
  const ids = classes.map(c => c.id).filter(id => st[id]);
  if (!ids.length) return h('p', { class: 'muted' }, 'Le classement apparaîtra après la première manche.');
  const me = classes.find(c => (st[c.id] || []).some(r => r.isPlayer));
  let cur = me ? me.id : ids[0];
  const body = h('div');
  const tabs = h('div', { class: 'tabs', role: 'tablist' });
  const draw = () => {
    tabs.replaceChildren(...ids.map(id => h('button', { role: 'tab', 'aria-selected': String(id === cur), style: { '--c': COLORS[id] }, onclick: () => { cur = id; draw(); } }, LABEL[id])));
    body.replaceChildren(h('table', { class: 't' },
      h('thead', null, h('tr', null, h('th', { class: 'n' }, 'Pos'), h('th', null, 'Pilote'), h('th', null, 'Voiture'), h('th', { class: 'n' }, 'Victoires'), h('th', { class: 'n' }, 'Podiums'), h('th', { class: 'n' }, 'Points'))),
      h('tbody', null, st[cur].map((r, i) => h('tr', { class: r.isPlayer ? 'me' : '' }, h('td', { class: 'n' }, String(i + 1)), h('td', null, r.name), h('td', { class: 'muted' }, r.car || ''),
        h('td', { class: 'n' }, String(r.wins)), h('td', { class: 'n' }, String(r.podiums)), h('td', { class: 'n' }, String(r.points)))))));
  };
  draw();
  return h('div', null, tabs, body);
}

export async function enduranceHub(state, id) {
  let s = await api.get('/v2/endurance/save/' + encodeURIComponent(id));
  let timer = null;
  onLeave(() => { if (timer) clearInterval(timer); });
  const liveBox = h('div');

  async function act(path, body) {
    const r = await guard(() => api.post('/v2/endurance/save/' + encodeURIComponent(s.id) + path, body));
    if (r) { s = r.save || r; draw(); refreshHome(); }
    return r;
  }
  async function poll() {
    const ev = await api.get('/v2/endurance/save/' + encodeURIComponent(s.id) + '/event').catch(() => null);
    if (!ev || ev.status === 'none') return;
    liveBox.replaceChildren(
      h('div', { class: 'next' },
        h('div', null, h('div', { class: 'live' }, ev.status === 'running' || ev.status === 'waiting' ? h('span', { class: 'pulse' }) : null, h('b', null, STATUS[ev.status] || ev.status)),
          h('small', { class: 'muted' }, (ev.event.weatherLabel || '') + ' · ' + ev.event.realMinutes + ' min réelles pour ' + ev.event.hours + ' h de course (temps x' + ev.event.timeMult + ')')),
        h('div', { class: 'row' },
          ev.status === 'finished' ? h('button', { class: 'btn primary', onclick: () => act('/apply', {}) }, 'Valider les résultats') : null,
          ev.status !== 'running' ? h('button', { class: 'btn', onclick: () => act('/simulate', {}) }, 'Simuler la manche') : null,
          ev.status !== 'running' ? h('button', { class: 'btn ghost', onclick: () => act('/cancel', {}) }, 'Annuler') : null)),
      ...(ev.preview ? [h('h2', { class: 'sec' }, 'Résultat'), resultTable(ev.preview)] : []));
  }

  function draw() {
    if (timer) { clearInterval(timer); timer = null; }
    liveBox.replaceChildren();
    const nx = s.next;
    const last = [...s.calendar].reverse().find(r => r.status === 'done');
    const meCls = (s.roster.find(e => e.isPlayer) || {}).cls;
    view(
      h('a', { class: 'btn ghost', href: '#/c/endurance' }, icon('back', 16), 'Endurance'),
      h('h1', { style: { 'margin-top': '26px' } }, s.name),
      h('div', { class: 'classes' }, s.classes.map(c => h('span', { class: 'pill', style: { '--c': c.color } }, h('i'), c.label, h('b', null, String(c.entries)))),
        h('span', { class: 'pill' }, 'Ta classe :', h('b', null, LABEL[meCls] || meCls))),
      s.pending ? liveBox
        : nx ? h('div', { class: 'next' },
          h('div', null, h('small', { class: 'muted' }, s.type === 'quick' ? 'Course' : 'Manche ' + nx.round + ' sur ' + s.calendar.length), h('div', { class: 'big' }, nx.name),
            h('div', { class: 'muted' }, (nx.trackName || '') + ' · ' + (s.cfg.raceHours || nx.hours) + ' h simulées en ' + s.cfg.realMinutes + ' min')),
          h('div', { class: 'row' }, s.type !== 'quick' ? h('button', { class: 'btn', onclick: () => act('/simulate', {}) }, 'Simuler') : null,
            h('button', { class: 'btn primary big', onclick: async () => { const r = await act('/launch', {}); if (r) toast('Course envoyée à Content Manager', false); } }, icon('play', 18), 'Lancer')))
          : h('div', { class: 'next' }, h('div', null, h('div', { class: 'big' }, s.type === 'quick' ? 'Course terminée' : 'Championnat terminé'), h('div', { class: 'muted' }, 'Bravo. Les résultats restent ici.')), h('a', { class: 'btn', href: '#/endurance/nouvelle/' + s.type }, icon('plus', 16), 'Nouvelle partie')),
      s.type !== 'quick' ? [h('h2', { class: 'sec' }, 'Classement par classe'), standingsBox(s.standings, s.classes)] : null,
      last ? [h('h2', { class: 'sec' }, 'Dernier résultat · ' + last.name), resultTable(last.results.race)] : null,
      s.type !== 'quick' ? [h('h2', { class: 'sec' }, 'Calendrier'), h('div', { class: 'cal' }, s.calendar.map((r, i) => h('div', { class: 'round' + (r.status === 'done' ? ' done' : '') + (nx && nx.roundIdx === i ? ' cur' : '') },
        h('b', null, r.name), h('small', null, r.status === 'done' ? 'Terminée' + ((r.results.race || []).find(x => x.isPlayer) ? ' · P' + r.results.race.find(x => x.isPlayer).posClass + ' en ' + (LABEL[meCls] || '') : '') : r.trackName || ''))))] : null,
      h('div', { class: 'row', style: { 'margin-top': '48px' } }, h('button', { class: 'btn danger ghost', onclick: async () => { if (!confirm('Supprimer cette partie ?')) return; if (await act('/delete', {})) location.hash = '#/c/endurance'; } }, 'Supprimer la partie')),
    );
    if (s.pending) { poll(); timer = setInterval(poll, 3000); }
  }
  draw();
}
