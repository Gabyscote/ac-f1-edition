import { h, icon, view, ago, CAT_COLORS } from '../core.js';

const TYPE = { quick: 'Course rapide', championship: 'Championnat', career: 'Carrière', myteam: 'Mon Écurie' };
export const saveHref = s => s.category === 'endurance' ? '#/endurance/' + encodeURIComponent(s.id) : s.href;
export const saveLabel = s => (s.category === 'endurance' ? 'Endurance · ' : '') + (TYPE[s.type] || 'Partie');

export function saveItem(s) {
  return h('a', { class: 'item', href: saveHref(s) },
    h('span', { class: 'dot', style: { '--c': CAT_COLORS[s.category] || '#7c8797' } }),
    h('span', { class: 'main' }, h('b', null, s.name || 'Partie'), h('small', null, saveLabel(s) + (s.summary ? ' · ' + s.summary : ''))),
    h('span', { class: 'when' }, ago(s.updated)));
}

function facts(c) {
  const f = [];
  if (c.id === 'f1') { f.push(['Saisons', c.stats.seasons]); const y = c.stats.years || []; if (y.length) f.push(['Années', y[y.length - 1] + '–' + y[0]]); }
  if (c.id === 'monoplaces') f.push(['Championnats', (c.stats.series || []).length]);
  if (c.id === 'endurance') for (const k of c.stats.classes || []) f.push([k.label, k.cars]);
  return h('div', { class: 'facts' }, f.map(([l, v]) => h('div', null, h('b', null, String(v)), l)));
}

export async function home(state) {
  const d = state.home || { categories: [], saves: [] };
  const last = d.saves[0];
  view(
    h('h1', null, 'Bonjour ' + String((d.profile && d.profile.name) || '').split(' ')[0]),
    h('p', { class: 'lead' }, 'Choisis une catégorie ou reprends là où tu t\'es arrêté.'),
    last ? h('section', { class: 'resume', style: { '--accent': CAT_COLORS[last.category] } },
      h('div', null,
        h('div', { class: 'name' }, last.name || 'Partie'),
        h('div', { class: 'meta' }, saveLabel(last) + (last.summary ? ' · ' + last.summary : '') + ' · ' + ago(last.updated))),
      h('a', { class: 'btn primary big', href: saveHref(last) }, icon('play', 18), 'Reprendre'))
      : h('div', { class: 'empty' }, h('b', null, 'Aucune partie pour l\'instant'), 'Ouvre une catégorie ci-dessous pour lancer ta première course.'),
    h('h2', { class: 'sec' }, 'Catégories'),
    h('div', { class: 'cats' }, d.categories.map(c => h('a', { class: 'cat' + (c.available ? '' : ' off'), href: '#/c/' + c.id, style: { '--c': c.color } },
      h('span', { class: 'stripe' }),
      h('div', null, h('div', { class: 't' }, c.name), h('div', { class: 'd' }, c.available ? c.tagline : 'Aucun contenu installé pour cette catégorie')),
      facts(c),
      h('span', { class: 'go muted' }, 'Ouvrir →')))),
    d.saves.length > 1 ? [h('h2', { class: 'sec' }, 'Parties récentes'), h('div', { class: 'list' }, d.saves.slice(1, 8).map(saveItem))] : null,
  );
}
