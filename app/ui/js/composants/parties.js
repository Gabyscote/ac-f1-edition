'use strict';
// Tuiles des parties enregistrees.

// ------------------------------------------------------------------ tuiles de partie (carriere, championnat, endurance...)
const SAVE_TYPES = { quick: 'Course rapide', championship: 'Championnat', career: 'Carrière', myteam: 'Mon écurie' };

function saveTile(s, opts) {
  opts = opts || {};
  const endu = !!s.category && !s.card;
  const c = s.card || {};
  const cat = catById(endu ? s.category : (LEVEL_CAT[c.level] || 'f1'));
  const href = endu ? '#/endurance/' + encodeURIComponent(s.id) : '#/partie/' + s.id;
  const passed = c.passed != null ? c.passed : c.done;
  const race = s.type === 'quick'; // course unique : ni championnat, ni manches
  const over = race && (endu ? !!s.done : !!c.total && passed >= c.total);
  const pct = !race && c.total ? Math.round(100 * (passed || 0) / c.total) : null;
  const img = s.preview || c.preview;
  const del = opts.onDelete ? h('button', { class: 'stl-del', title: 'Supprimer cette partie', onclick: e => { e.stopPropagation(); opts.onDelete(s); } }, icon('close', 14)) : null;
  return h('div', { class: 'stile', style: { '--tc': c.color || cat.color }, tabindex: 0, onclick: () => { FX.play('select'); go(href); } },
    img ? h('div', { class: 'stl-img', style: { backgroundImage: 'url("' + img + '")' } }) : h('div', { class: 'stl-img none' }),
    h('div', { class: 'stl-body' },
      h('div', { class: 'stl-k' }, h('span', { class: 'stl-cat', style: { background: cat.color } }, cat.short === 'Classiques' ? 'Classique' : cat.short), (endu ? (s.type === 'quick' ? 'Course' : 'Championnat') : SAVE_TYPES[s.type] || s.type) + (s.career ? ' · programme de carrière' : '')),
      h('div', { class: 'stl-t' }, endu ? s.name : (c.team || s.name)),
      h('div', { class: 'stl-s' }, endu ? (s.summary || '') : [c.season || s.summary || '', race && s.name.replace(/^Course rapide — /, '')].filter(Boolean).join(' · ')),
      endu || race ? null : h('div', { class: 'stl-stats' },
        h('div', null, h('b', null, c.pos ? 'P' + c.pos : '—'), h('small', null, 'Place')),
        h('div', null, h('b', null, c.points != null ? c.points : '—'), h('small', null, 'Points')),
        c.money != null ? h('div', null, h('b', null, String(Math.round(c.money * 10) / 10).replace('.', ',') + ' M€'), h('small', null, 'Budget')) : null,
        c.rep != null ? h('div', null, h('b', null, c.rep), h('small', null, 'Réputation')) : null),
      race ? h('div', { class: 'stl-one' }, over ? (c.last && c.last.pos ? (c.last.dnf ? 'Abandon' : 'Arrivée P' + c.last.pos) : 'Course terminée') : 'À courir') : null,
      pct != null ? h('div', { class: 'stl-bar' }, h('i', { style: { width: pct + '%' } }), h('span', null, passed + ' / ' + c.total + ' manches passées' + (c.stage ? ' · saison ' + c.stage : ''))) : null,
      h('div', { class: 'stl-f' }, h('span', null, new Date(s.updated).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) + ' · ' + new Date(s.updated).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })), h('span', { class: 'stl-go' }, over ? 'Résultat ▸' : race ? 'Courir ▸' : 'Continuer ▸'))),
    del);
}
