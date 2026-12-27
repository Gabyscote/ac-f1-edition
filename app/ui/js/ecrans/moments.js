'use strict';
// « Moments forts » : tes dépassements et tes accrochages, course par course, à revoir dans le replay.

const MO = { tab: 'all', id: null, D: null, list: [], page: 0, lpage: 0 };
const MO_SEV = ['Touchette', 'Contact', 'Gros choc'];
const MO_TYPES = { start: ['Départ', '#c5c9d2'], pass: ['Dépassement', '#3ecf6b'], lost: ['Place perdue', '#e0a030'], hit: ['Accrochage', '#ff4d3d'], wall: ['Mur', '#ff4d3d'], spin: ['À l\'arrêt', '#ff4d3d'], finish: ['Arrivée', '#c5c9d2'] };
const MO_HITS = ['hit', 'wall', 'spin'];
const moPl = n => n + (n > 1 ? ' places' : ' place');
const moTime = t => Math.floor(t / 60) + ' min ' + String(Math.floor(t % 60)).padStart(2, '0');
// mêmes phrases que la fenêtre du jeu (lua/Gaby_Strategie_IA/moments.lua)
function moText(m) {
  const who = m.with.join(', '), lost = m.lost > 0 ? ', ' + moPl(m.lost) + ' perdue' + (m.lost > 1 ? 's' : '') : '';
  if (m.k === 'start') { const from = m.from || m.pos, d = from - m.pos, n = Math.abs(d); return 'P' + from + ' → P' + m.pos + (d ? ', ' + moPl(n) + (d > 0 ? ' gagnée' : ' perdue') + (n > 1 ? 's' : '') : ''); }
  if (m.k === 'pass') return 'Tu dépasses ' + who;
  if (m.k === 'lost') return who + ' te dépasse';
  if (m.k === 'hit') return (MO_SEV[m.sev - 1] || MO_SEV[0]) + ' avec ' + who + lost;
  if (m.k === 'wall') return 'Choc contre le mur' + lost;
  if (m.k === 'spin') return 'Tu es à l\'arrêt ou au ralenti' + lost;
  return 'P' + m.pos;
}
const moCount = r => [r.pass ? r.pass + ' dépassement' + (r.pass > 1 ? 's' : '') : '', r.hits ? r.hits + ' accrochage' + (r.hits > 1 ? 's' : '') : ''].filter(Boolean).join(' · ') || 'Course sans histoire';
const moSee = (id, n) => safe(async () => { FX.play('select'); await API.post('/moments/' + id + '/voir', { n }); toast('Le replay s\'ouvre dans Assetto Corsa…', true); });
const moWhy = D => D.replay ? '' : D.marks === false ? 'Ta version de CSP n\'enregistre pas les repères du replay : la liste reste, sans le bouton Revoir.' : 'Le replay de cette course n\'est pas sur le PC : les 5 derniers sont gardés, moins s\'ils prennent trop de place.';

async function renderMoments(id) {
  crumbs('Accueil', 'Moments forts');
  MO.list = (await API.get('/moments')).races;
  const r = MO.list.find(x => String(x.id) === id) || MO.list[0];
  if (!r) return fullPage({ title: 'Moments forts', sub: 'Tes dépassements et tes accrochages, à revoir dans le replay.' },
    emptyBox('Aucune course enregistrée pour l\'instant.', 'Fais une course avec AC Paddock. Tes dépassements et tes accrochages apparaîtront ici dès que tu quittes le jeu.', 'Course perso', '#/course-perso'));
  if (MO.id !== r.id) Object.assign(MO, { id: r.id, tab: 'all', page: 0 });
  MO.D = await API.get('/moments/' + r.id);
  moDraw();
}
function moDraw() {
  const D = MO.D, can = D.replay && D.marks;
  fullPage({ title: 'Moments forts', sub: [D.trackName, D.carName, tpWhen(D), moCount(D)].filter(Boolean).join(' · '), st: MO, redraw: () => { MO.page = 0; moDraw(); },
    tools: D.replay ? h('div', { class: 'row' }, can ? h('button', { class: 'btn pri', onclick: () => moSee(D.id, 'tv') }, icon('play', 17), ' Résumé TV') : null, h('button', { class: 'btn', onclick: () => moSee(D.id, 0) }, icon('play', 17), ' Tout le replay')) : null,
    tabs: [['all', 'Toute la course'], ['pass', 'Dépassements'], ['hit', 'Accrochages'], ['list', 'Mes courses']] }, tab => {
    if (tab === 'list') return cpPaged(MO.list, r => h('button', { class: 'mo-r race' + (r.id === MO.id ? ' top' : ''), onclick: () => { if (r.id === MO.id) { MO.tab = 'all'; moDraw(); } else go('#/moments/' + r.id); } },
      h('b', null, r.trackName), h('span', { class: 'muted' }, r.carName), h('span', null, moCount(r)), h('span', { class: 'muted' }, r.replay ? 'Replay gardé' : 'Sans replay'), h('span', { class: 'muted' }, tpWhen(r))),
      { state: MO, key: 'lpage', w: 1000, h: 44, cls: 'rows', count: n => n + ' course' + (n > 1 ? 's' : '') });
    const items = D.list.filter(m => tab === 'all' || (tab === 'pass' ? m.k === 'pass' || m.k === 'lost' : MO_HITS.includes(m.k)));
    return [moWhy(D) ? h('p', { class: 'muted mo-why' }, moWhy(D)) : null,
      cpPaged(items, m => moRow(D, m, can), { state: MO, key: 'page', w: 1000, h: 52, cls: 'rows', empty: tab === 'pass' ? 'Aucun dépassement dans cette course.' : 'Aucun accrochage : course propre.', count: n => n + ' moment' + (n > 1 ? 's' : '') })];
  });
}
function moRow(D, m, can) {
  const [label, color] = MO_TYPES[m.k];
  return h('button', { class: 'mo-r', disabled: !can, style: { '--mc': color }, onclick: () => moSee(D.id, m.n) },
    h('span', { class: 'mo-k' }, label), h('b', null, moText(m)), h('b', { class: 'mo-p' }, (m.k === 'pass' || m.k === 'lost') && m.pos ? 'P' + m.pos : ''), h('span', { class: 'muted' }, 'Tour ' + m.lap), h('span', { class: 'muted' }, m.where || ''), h('span', { class: 'muted' }, moTime(m.t)),
    can ? h('span', { class: 'mo-go' }, icon('play', 17), 'Revoir') : h('span'));
}

// ------------------------------------------------------------------ resume dans la fenetre de fin de course
// se remplit tout seul quand le replay est range ; la fenetre se redessine toutes les 2 s : on lui rend le meme bloc
function momentsCard(since) {
  if (MO.mini && MO.mini.since === since) return MO.mini.box;
  const box = h('div', { class: 'tp-mini', hidden: true });
  MO.mini = { since, box };
  API.get('/moments/derniere?since=' + (since || 0)).then(({ race: r }) => {
    if (!r) { MO.mini = null; return; }
    // les plus parlants : gros accrochages puis depassements, trois au plus, dans l'ordre de la course
    const top = r.list.filter(m => m.k === 'pass' || MO_HITS.includes(m.k)).sort((a, b) => (b.sev || 1.5) - (a.sev || 1.5)).slice(0, 3).sort((a, b) => a.t - b.t);
    box.append(h('div', { class: 'grow' }, h('h3', null, 'Moments forts'), h('p', { class: 'muted' }, moCount(r)),
      top.map(m => h('div', { class: 'mo-m', style: { '--mc': MO_TYPES[m.k][1] } }, h('span', { class: 'muted' }, 'Tour ' + m.lap), h('b', null, moText(m)), r.replay && r.marks ? h('button', { class: 'btn sm', onclick: () => moSee(r.id, m.n) }, 'Revoir') : null))),
      h('div', { class: 'row' }, r.replay && r.marks ? h('button', { class: 'btn pri', onclick: () => moSee(r.id, 'tv') }, 'Résumé TV') : null, h('button', { class: 'btn', onclick: () => go('#/moments/' + r.id) }, 'Tout voir ▸')));
    box.hidden = false;
  }).catch(() => { MO.mini = null; /* facultatif */ });
  return box;
}
