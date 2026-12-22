'use strict';
// Diagnostic, contenu a installer, mise a jour, premier demarrage.

// ------------------------------------------------------------------ contenu manquant (voitures, circuits, applis)
const MISS = { tab: 'cars', pcars: 0, ptracks: 0, papps: 0 };
async function renderMissing() {
  crumbs('Accueil', 'Contenu à installer');
  fullPage({ title: 'Contenu à installer' }, h('div', { class: 'muted' }, 'Vérification…'));
  const d = await API.get('/missing');
  if ((location.hash || '') !== '#/contenu') return;
  const find = url => h('button', { class: 'btn sm', onclick: () => API.post('/open-url', { url }).catch(() => window.open(url)) }, 'Chercher ↗');
  const cars = d.seasons.flatMap(s => s.missing.map(x => ({ t: x.name, s: s.label + ' (' + s.have + ' / ' + s.total + ')', link: x.link })));
  const tracks = d.tracks.filter(t => !t.ok).map(t => ({ t: t.name, s: [t.gp, t.years.join(', ')].filter(Boolean).join(' · '), link: t.link }));
  const apps = d.apps.filter(a => !a.ok).map(a => ({ t: a.name, s: a.how, link: a.link }));
  const L = { cars, tracks, apps };
  const first = ['cars', 'tracks', 'apps'].find(k => L[k].length);
  if (!L[MISS.tab].length && first) MISS.tab = first;
  const total = cars.length + tracks.length + apps.length;
  const lab = (k, t) => [k, t + (L[k].length ? ' · ' + L[k].length : ' ✓')];
  const okTxt = { cars: 'Toutes les voitures des saisons détectées sont installées.', tracks: 'Tous les circuits sont installés.', apps: 'Toutes les applis utiles sont installées.' };
  fullPage({ title: 'Contenu à installer', sub: total ? 'Ce qui manque pour profiter de toutes les saisons. Glisse l\'archive du mod dans Content Manager, puis clique sur « Ré-analyser ».' : 'Tout le contenu utilisé par le launcher est installé.',
    st: MISS, tabs: [lab('cars', 'Voitures'), lab('tracks', 'Circuits'), lab('apps', 'Applis')],
    actions: () => [h('button', { class: 'btn', onclick: () => go('#/trouver') }, 'Trouver des voitures'), h('button', { class: 'btn pri', onclick: () => rescan(renderMissing) }, 'Ré-analyser')] },
  tab => L[tab].length ? cpPaged(L[tab], x => h('div', { class: 'ms-r' }, h('div', { class: 'grow' }, h('b', null, x.t), h('small', null, x.s || '')), find(x.link)), { state: MISS, key: 'p' + tab, w: 520, h: 62, cls: 'rows' })
    : h('div', { class: 'empty' }, okTxt[tab]));
}

// bouton « Mettre a jour » en haut a droite quand une nouvelle version est publiee
async function updateChip() {
  try {
    const u = await API.get('/update');
    let chip = $('#updchip');
    if (!u.available) { if (chip) chip.remove(); return; }
    if (!chip) {
      chip = h('button', { class: 'chip', id: 'updchip', style: { background: 'var(--red)', color: '#fff', fontWeight: '700' } });
      const pc = $('#profilechip'); pc.parentNode.insertBefore(chip, pc);
    }
    chip.textContent = '⬇ Mettre à jour (v' + u.latest + ')';
    chip.onclick = () => safe(async () => {
      if (!confirm('Installer la version ' + u.latest + ' ? Le launcher va se fermer puis se rouvrir tout seul. Tes parties sont gardées.')) return;
      chip.textContent = 'Téléchargement…';
      await API.post('/update/apply', {});
      chip.textContent = 'Installation… le launcher va redémarrer';
    });
  } catch (e) { /* hors ligne */ }
}

// Assistant de premier lancement : verifie l'installation une fois par version et dit quoi faire
function firstRunCheck() {
  const KEY = 'f1e_check_v118';
  try { if (localStorage.getItem(KEY)) return; } catch (e) { return; }
  const d = STATE && STATE.diagnostic;
  if (!d || !d.items) return;
  const todo = d.items.filter(i => !i.ok || i.warn);
  const ov = h('div', { class: 'overlay' });
  const done = () => { try { localStorage.setItem(KEY, '1'); } catch (e) { /* */ } ov.remove(); };
  ov.append(h('div', { class: 'modal' }, h('h2', null, 'Vérification de ton installation'),
    h('div', { class: 'muted mt' }, todo.length ? (todo.length <= 3 ? 'Presque tout est prêt. Il reste ' + todo.length + ' point' + (todo.length > 1 ? 's' : '') + ' à régler :' : todo.length + ' éléments manquent ou sont à régler :') : 'Tout est prêt : jeu, applis, voix et micro.'),
    h('table', { class: 'tb mt' }, d.items.map(i => h('tr', null, h('td', null, h('span', { class: 'badge ' + (i.ok && !i.warn ? 'ok' : 'warn') }, i.ok ? (i.warn ? 'à faire' : 'OK') : 'absent')), h('td', null, h('b', null, i.label)), h('td', { class: 'muted small' }, i.ok && !i.warn ? '' : i.tip)))),
    h('div', { class: 'row mt2' }, h('button', { class: 'btn pri', onclick: done }, 'C\'est noté'), h('button', { class: 'btn', onclick: () => { done(); go('#/diag'); } }, 'Ouvrir le diagnostic'))));
  document.body.append(ov);
}

const DIAG = { tab: 'sys', seasons: 0, tracks: 0, others: 0 };
async function renderDiag() {
  crumbs('Accueil', 'Diagnostic');
  const d = STATE.diagnostic;
  let miss = [];
  try { miss = await API.get('/missing-tracks'); } catch (e) { /* ignore */ }
  const row = (a, b, c) => h('div', { class: 'ms-r' }, h('div', { class: 'grow' }, h('b', null, a), h('small', null, b || '')), c ? h('span', { class: 'muted' }, c) : null);
  const badge = i => h('span', { class: 'badge ' + (i.ok && !i.warn ? 'ok' : 'warn') }, i.ok ? (i.warn ? 'à faire' : 'OK') : 'absent');
  const others = (STATE.juniors || []).map(j => [j.title, (j.variants || []).map(v => v.carName).join(' · ') || j.carName, (j.variants || []).length + ' voiture' + ((j.variants || []).length > 1 ? 's' : '')])
    .concat((STATE.safetyCars || []).map(x => ['Voiture de sécurité · ' + x.label, x.car, 'dès ' + x.from]));
  const T = {
    sys: () => h('div', { class: 'dg-two' },
      h('div', { class: 'panel' }, h('h3', null, 'Installation'), h('div', { class: 'dg-kv mt' }, [['Assetto Corsa', STATE.config.acRoot], ['Documents', STATE.config.docsAc], ['Content Manager', STATE.cm || 'introuvable', STATE.cm ? '' : 'red'],
        ['Contenu', STATE.stats ? STATE.stats.cars + ' voitures, ' + STATE.stats.tracks + ' circuits' : '…'], ['Version', 'AC Paddock ' + (STATE.version || '')]].map(([k, v, c]) => h('div', null, h('small', null, k), h('span', { class: c || '' }, v))))),
      h('div', { class: 'panel' }, h('h3', null, 'Applis et mods du jeu'), h('div', { class: 'dg-apps mt' }, d.items.map(i => h('div', { title: i.tip || '' }, badge(i), h('b', null, i.label), h('small', null, i.ok && !i.warn ? '' : i.tip)))))),
    seasons: () => cpPaged(STATE.packs, p => row(p.label, KIND[p.kind] + ' · ' + p.officialTeams + ' / ' + p.expectedTeams + ' écuries', p.drivers + ' pilotes'), { state: DIAG, key: 'seasons', w: 440, h: 62, cls: 'rows' }),
    tracks: () => miss.length ? [h('div', { class: 'muted' }, 'Ces Grands Prix sont retirés du calendrier tant que leur circuit n\'est pas installé.'),
      cpPaged(miss, m => row(m.name, m.gp, m.years.join(', ')), { state: DIAG, key: 'tracks', w: 440, h: 62, cls: 'rows' })] : h('div', { class: 'empty' }, 'Tous les circuits des saisons détectées sont installés.'),
    others: () => cpPaged(others, x => row(x[0], x[1], x[2]), { state: DIAG, key: 'others', w: 440, h: 62, cls: 'rows', empty: 'Rien d\'autre détecté.' }),
  };
  fullPage({ title: 'Diagnostic', sub: 'Ce que le launcher a trouvé sur ton PC.', st: DIAG,
    tabs: [['sys', 'Installation'], ['seasons', 'Saisons F1 · ' + STATE.packs.length], ['tracks', 'Circuits manquants · ' + miss.length], ['others', 'Autres championnats']],
    actions: () => [h('button', { class: 'btn', onclick: () => go('#/contenu') }, 'Contenu à installer'), h('button', { class: 'btn pri', onclick: () => rescan(renderDiag) }, 'Ré-analyser')] }, tab => T[tab]());
}
