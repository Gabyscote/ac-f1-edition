import { api, h, view, plural } from '../core.js';
import { saveItem } from './home.js';

export async function category(state, id) {
  const c = ((state.home && state.home.categories) || []).find(x => x.id === id);
  if (!c) return view(h('h1', null, 'Catégorie inconnue'), h('a', { class: 'btn', href: '#/' }, 'Accueil'));
  const saves = ((state.home && state.home.saves) || []).filter(s => s.category === id);
  const intro = [h('h1', null, c.name), h('p', { class: 'lead' }, c.tagline)];

  if (id === 'endurance') {
    const ec = await api.get('/v2/endurance/content');
    const installed = ec.classes.filter(k => k.cars.length);
    const tracksOk = ec.calendar.filter(e => e.installed).length;
    return view(...intro,
      h('div', { class: 'classes' }, ec.classes.map(k => h('span', { class: 'pill', style: { '--c': k.color } }, h('i'), k.label, h('b', null, String(k.cars.length)), k.cars.length > 1 ? 'voitures' : 'voiture'))),
      installed.length ? h('div', { class: 'modes' },
        h('a', { class: 'mode', href: '#/endurance/nouvelle/quick' }, h('b', null, 'Course rapide'), h('small', null, 'Un circuit, un plateau multi-classes, la durée que tu veux (de 10 min à 24 h accélérées).')),
        h('a', { class: 'mode', href: '#/endurance/nouvelle/championship' }, h('b', null, 'Championnat du monde'), h('small', null, plural(tracksOk, 'manche installée', 'manches installées') + ' sur ' + ec.calendar.length + ', classement et points par classe.')))
        : h('div', { class: 'empty', style: { 'margin-top': '22px' } }, h('b', null, 'Aucune voiture d\'endurance reconnue'),
          'Installe des Hypercar, LMP2, LMP3 ou GT3 dans Assetto Corsa (dossier content\\cars). Le launcher les range tout seul par classe d\'après leur nom, leur classe et leurs tags.'),
      h('h2', { class: 'sec' }, 'Calendrier type'),
      h('div', { class: 'cal' }, ec.calendar.map(e => h('div', { class: 'round' + (e.installed ? ' done' : '') }, h('b', null, e.name), h('small', null, e.installed ? (e.trackName || e.circuit) : 'Circuit non installé')))),
      h('h2', { class: 'sec' }, 'Tes parties'),
      saves.length ? h('div', { class: 'list' }, saves.map(saveItem)) : h('p', { class: 'muted' }, 'Aucune partie d\'endurance pour l\'instant.'),
    );
  }

  // F1 et monoplaces : les modes complets restent ceux de l'ancienne interface, ouverts directement au bon endroit
  const details = id === 'f1'
    ? h('div', { class: 'classes' }, (c.stats.years || []).slice(0, 24).map(y => h('span', { class: 'pill' }, String(y))))
    : h('div', { class: 'classes' }, (c.stats.series || []).map(s => h('span', { class: 'pill' }, s.title)));
  return view(...intro, details,
    h('div', { class: 'modes' }, c.modes.map(md => h('a', { class: 'mode', href: '/' + md.legacy }, h('b', null, md.label), h('small', null, 'S\'ouvre dans l\'interface complète')))),
    h('h2', { class: 'sec' }, 'Tes parties'),
    saves.length ? h('div', { class: 'list' }, saves.map(saveItem)) : h('p', { class: 'muted' }, 'Aucune partie dans cette catégorie pour l\'instant.'),
  );
}
