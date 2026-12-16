import { api, h, view } from '../core.js';

const GROUPS = [['f1', 'Formule 1'], ['monoplaces', 'Monoplaces'], ['endurance', 'Endurance'], ['autres', 'Autres voitures']];
const ECLS = { HYPERCAR: 'Hypercar', LMP2: 'LMP2', LMP3: 'LMP3', GT3: 'GT3' };

export async function library() {
  const lib = await api.get('/v2/library');
  let tab = GROUPS.find(g => lib.cars[g[0]].length) ? GROUPS.find(g => lib.cars[g[0]].length)[0] : 'f1';
  let q = '';
  const grid = h('div');
  const tabs = h('div', { class: 'tabs', role: 'tablist' });
  const draw = () => {
    tabs.replaceChildren(...GROUPS.map(([id, l]) => h('button', { role: 'tab', 'aria-selected': String(id === tab), onclick: () => { tab = id; draw(); } }, l + ' (' + lib.cars[id].length + ')')));
    const needle = q.toLowerCase();
    const list = lib.cars[tab].filter(c => !needle || (c.name + ' ' + c.car + ' ' + (c.brand || '')).toLowerCase().includes(needle));
    grid.replaceChildren(list.length ? h('div', { class: 'cars' }, list.slice(0, 300).map(c => h('div', { class: 'carc' },
      c.preview ? h('img', { src: c.preview, alt: '', loading: 'lazy', onerror: 'this.style.visibility="hidden"' }) : h('img', { alt: '' }),
      h('div', null, h('b', null, c.name), h('small', null, [c.year, c.enduClass && ECLS[c.enduClass], c.liveries + ' livrée(s)'].filter(Boolean).join(' · '))))))
      : h('p', { class: 'muted' }, needle ? 'Aucune voiture ne correspond à « ' + q + ' ».' : 'Aucune voiture dans cette catégorie.'));
  };
  draw();
  view(
    h('h1', null, 'Bibliothèque'),
    h('p', { class: 'lead' }, lib.counts.cars + ' voitures et ' + lib.counts.tracks + ' circuits installés, rangés par catégorie. Pour ce qui manque à une saison F1 : ', h('a', { href: '/#/diag' }, 'Diagnostic › Contenu à installer'), '.'),
    h('div', { class: 'row', style: { margin: '18px 0 6px' } }, h('input', { type: 'text', class: 'search', placeholder: 'Chercher une voiture…', 'aria-label': 'Chercher une voiture', oninput: e => { q = e.target.value; draw(); } })),
    tabs, grid,
    h('h2', { class: 'sec' }, 'Circuits'),
    h('table', { class: 't' },
      h('thead', null, h('tr', null, h('th', null, 'Circuit'), h('th', { class: 'n' }, 'Longueur'), h('th', { class: 'n' }, 'Stands'), h('th', null, 'IA'))),
      h('tbody', null, lib.tracks.flatMap(t => t.layouts.map(L => h('tr', null,
        h('td', null, L.name), h('td', { class: 'n' }, L.km ? L.km + ' km' : ''), h('td', { class: 'n' }, String(L.pitboxes || '')), h('td', { class: L.ai ? '' : 'muted' }, L.ai ? 'Oui' : 'Non')))))),
  );
}
