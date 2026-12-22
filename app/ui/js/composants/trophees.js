'use strict';
// Trophees : annonce apres une course, et vitrine de Mon pilote (regles : lib/trophees.js).

const TRO_COLOR = { bronze: '#c98a55', argent: '#cfd5de', or: '#f0bf3f' };
const TRO_NAME = { bronze: 'Bronze', argent: 'Argent', or: 'Or' };
let TRO = null; // derniere liste recue
const TRO_NEW = new Set(); // gagnes depuis l'ouverture du launcher : marques « Nouveau » dans la vitrine

async function loadTrophies() {
  const r = await API.post('/v2/trophees', {});
  if (!r.first) r.fresh.forEach(id => TRO_NEW.add(id));
  TRO = r;
  return r;
}
function openTrophies() { document.querySelectorAll('.tro-pop').forEach(x => x.remove()); PROF.tab = 'tro'; PROF.tfilter = 'all'; go('#/pilote'); }
// a appeler quand un resultat vient d'etre enregistre ; jamais bloquant
async function checkTrophies() {
  try {
    const r = await loadTrophies();
    if (!r.fresh.length) return;
    const won = r.items.filter(t => r.fresh.includes(t.id));
    const best = ['or', 'argent', 'bronze'].find(k => won.some(t => t.tier === k));
    const many = r.first || won.length > 3;
    document.querySelectorAll('.tro-pop').forEach(x => x.remove());
    const pop = h('button', { class: 'tro-pop', style: { '--tr': TRO_COLOR[best] }, onclick: openTrophies }, icon('champ', 40),
      h('span', null, h('small', null, r.first ? 'Ta vitrine est ouverte' : won.length > 1 ? 'Trophées gagnés' : 'Trophée gagné'),
        h('b', null, many ? won.length + ' trophées' : won.map(t => t.name).join(' · ')), h('em', null, many ? (r.first ? 'Tes courses passées comptent déjà' : 'Voir la vitrine') : won.length > 1 ? 'Voir la vitrine' : won[0].text)));
    document.body.append(pop);
    FX.play('ok');
    setTimeout(() => pop.remove(), 9000);
  } catch (e) { console.error('Trophées', e); }
}

const troDate = t => t.at ? new Date(t.at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
function trophyCard(t) {
  return h('div', { class: 'tro-c' + (t.done ? ' on' : ''), style: { '--tr': TRO_COLOR[t.tier] } },
    h('span', { class: 'tro-ic', title: TRO_NAME[t.tier] }, icon('champ', 34)),
    h('div', { class: 'tro-tx' }, h('b', null, t.name), h('span', null, t.text),
      t.done ? h('small', null, [t.where, troDate(t)].filter(Boolean).join(' · ') || 'Gagné')
        : t.goal > 1 ? h('small', { class: 'tro-pg' }, h('i', null, h('u', { style: { width: Math.round(100 * t.n / t.goal) + '%' } })), t.n + ' / ' + t.goal) : null),
    TRO_NEW.has(t.id) ? h('span', { class: 'tro-new' }, 'Nouveau') : null);
}
// st : garde le filtre et la page
function trophyCase(st) {
  const slot = h('div', { class: 'fp-slot' }, h('div', { class: 'muted' }, 'Chargement…'));
  const draw = () => {
    const all = TRO.items, won = all.filter(t => t.done);
    const list = st.tfilter === 'won' ? won : st.tfilter === 'todo' ? all.filter(t => !t.done) : all;
    slot.replaceChildren(h('div', { class: 'tro-head' },
      h('div', { class: 'tro-sum' }, h('b', null, won.length), h('span', null, 'trophée' + (won.length > 1 ? 's' : '') + ' sur ' + all.length)),
      h('div', { class: 'tro-tiers' }, ['or', 'argent', 'bronze'].map(k => h('span', { style: { '--tr': TRO_COLOR[k] } }, icon('champ', 20), h('b', null, won.filter(t => t.tier === k).length + ' / ' + all.filter(t => t.tier === k).length), TRO_NAME[k]))),
      cpChips([['all', 'Tous', null, all.length], ['won', 'Gagnés', null, won.length], ['todo', 'À gagner', null, all.length - won.length]], st.tfilter, id => { st.tfilter = id; st.tpage = 0; draw(); })),
    cpPaged(list, trophyCard, { state: st, key: 'tpage', w: 330, h: 88, cls: 'tro-g', empty: st.tfilter === 'won' ? 'Ton premier trophée arrive avec ta première course terminée.' : 'Tu as tout gagné.' }),
    h('div', { class: 'muted small tro-note' }, 'Seules les courses que tu conduis comptent, pas les manches simulées. En course perso, il faut au moins 5 adversaires.'));
  };
  safe(async () => { await loadTrophies(); draw(); });
  return slot;
}

// ------------------------------------------------------------------ saisons terminees : une photo par saison, l'affiche a un clic
function seasonWall(st) {
  const slot = h('div', { class: 'fp-slot' }, h('div', { class: 'muted' }, 'Chargement…'));
  safe(async () => {
    const d = await API.get('/v2/saisons');
    if (!d.list.length) return slot.replaceChildren(emptyBox('Pas encore de saison terminée', 'À la fin d\'un championnat ou d\'une saison de carrière, son affiche apparaît ici.', 'Choisir un mode de jeu', '#/'));
    slot.replaceChildren(cpPaged(d.list, s => h('div', { class: 'cp-card', tabindex: 0, onclick: () => { FX.play('select'); posterModal(s, d.pilot); } },
      h('div', { class: 'cp-img', style: { backgroundImage: s.photos.map(u => 'url("' + u + '")').join(', ') } }), h('div', { class: 'cp-ti' }, s.label),
      h('div', { class: 'muted small' }, [posterRank(s), s.team].filter(Boolean).join(' · ')), s.champion ? h('span', { class: 'cp-badge tro-ch' }, 'CHAMPION') : null, h('span', { class: 'cp-bar', style: { background: s.color } })),
    { state: st, key: 'spage', w: 300, h: 230, grow: true, count: n => n + ' saison' + (n > 1 ? 's' : '') }));
  });
  return slot;
}
