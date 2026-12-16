import { api, h, view } from '../core.js';

const NAMES = { f1: 'Formule 1', monoplaces: 'Monoplaces', endurance: 'Endurance (classement dans ta classe)' };
export async function stats() {
  const st = await api.get('/v2/stats');
  const cats = Object.keys(NAMES).filter(k => st[k]);
  const tot = cats.reduce((a, k) => { for (const f of ['races', 'wins', 'podiums', 'poles', 'dnf']) a[f] = (a[f] || 0) + st[k][f]; return a; }, {});
  view(
    h('h1', null, 'Statistiques'),
    h('p', { class: 'lead' }, cats.length ? tot.races + ' courses courues, ' + (tot.wins || 0) + ' victoires et ' + (tot.podiums || 0) + ' podiums, toutes catégories et toutes saisons confondues.' : 'Tes statistiques apparaîtront après ta première course.'),
    cats.length ? h('table', { class: 't stats', style: { 'margin-top': '22px' } },
      h('thead', null, h('tr', null, h('th', null, 'Catégorie'), ...['Courses', 'Victoires', 'Podiums', 'Poles', 'Abandons', 'Meilleur résultat', '% podiums'].map(x => h('th', { class: 'n' }, x)))),
      h('tbody', null, cats.map(k => { const r = st[k]; return h('tr', null, h('td', null, NAMES[k]), h('td', { class: 'n' }, String(r.races)), h('td', { class: 'n' }, String(r.wins)), h('td', { class: 'n' }, String(r.podiums)),
        h('td', { class: 'n' }, String(r.poles)), h('td', { class: 'n' }, String(r.dnf)), h('td', { class: 'n' }, r.best ? 'P' + r.best : '—'), h('td', { class: 'n' }, r.races ? Math.round(100 * r.podiums / r.races) + ' %' : '—')); }))) : null,
  );
}
