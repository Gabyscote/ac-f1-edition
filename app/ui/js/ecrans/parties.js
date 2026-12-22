'use strict';
// Mes parties : toutes les categories, filtrables.

// Parties sauvegardees : toutes les categories, filtrables
let SAVES_TAB = 'all';
async function renderSaves() {
  crumbs('Accueil', 'Mes parties');
  await loadState();
  const endu = await API.get('/v2/endurance/saves').catch(() => []);
  const all = STATE.saves.concat(endu).sort((a, b) => (b.updated || 0) - (a.updated || 0));
  const catOfSave = s => s.card ? (LEVEL_CAT[s.card.level] || 'f1') : s.card === undefined && s.category ? s.category : 'f1';
  const present = Array.from(new Set(all.map(catOfSave)));
  if (SAVES_TAB !== 'all' && !present.includes(SAVES_TAB)) SAVES_TAB = 'all';
  const unused = STATE.saves.filter(s => s.type === 'quick' && /manche 0\//.test(s.summary || ''));
  const remove = s => { if (!confirm('Supprimer « ' + s.name + ' » ?')) return; safe(async () => { await API.post(s.card === undefined && s.category ? '/v2/endurance/save/' + encodeURIComponent(s.id) + '/delete' : '/save/' + s.id + '/delete'); renderSaves(); }); };
  const grid = h('div', { class: 'sgrid' });
  const tabs = h('div', { class: 'tabs' });
  function draw() {
    tabs.replaceChildren(...[['all', 'Toutes', null]].concat(present.map(id => [id, catById(id).name, catById(id).color])).map(([id, t, col]) => h('div', { class: 'tab' + (SAVES_TAB === id ? ' on' : ''), style: col ? { '--scene': col } : null,
      onclick: () => { SAVES_TAB = id; FX.play('tab'); draw(); } }, col ? h('span', { class: 'cdot', style: { background: col } }) : null, t + ' · ' + (id === 'all' ? all.length : all.filter(s => catOfSave(s) === id).length))));
    const list = all.filter(s => SAVES_TAB === 'all' || catOfSave(s) === SAVES_TAB);
    grid.replaceChildren(...list.map(s => saveTile(s, { onDelete: remove })));
  }
  if (!all.length) {
    view(h('h1', null, 'Mes parties'), emptyBox('Aucune partie pour l\'instant', 'Tes carrières, championnats et courses se rangeront ici.', 'Commencer une carrière', '#/carriere'));
    return;
  }
  draw();
  view(h('div', { class: 'row' }, h('h1', { class: 'grow' }, 'Mes parties'),
      unused.length ? h('button', { class: 'btn', title: 'Les fichiers sont gardés avec l\'extension .supprime dans data\\saves (récupérables)', onclick: () => { if (confirm('Supprimer les ' + unused.length + ' courses rapides jamais courues ?')) safe(async () => { for (const s of unused) await API.post('/save/' + s.id + '/delete'); renderSaves(); }); } }, 'Ranger ' + unused.length + ' course' + (unused.length > 1 ? 's' : '') + ' jamais courue' + (unused.length > 1 ? 's' : '')) : null),
    h('div', { class: 'sub' }, 'Toutes tes parties, toutes catégories confondues. La plus récente en premier.'),
    tabs, grid);
}
