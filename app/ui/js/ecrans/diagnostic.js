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

// Bienvenue : le joueur se presente avant tout le reste, une seule fois (profil.accueil)
function bienvenue() {
  if (document.querySelector('.overlay')) return;
  const p = STATE.profile, neuf = p.name === 'Pilote';
  const f = { name: neuf ? '' : p.name, number: neuf ? '' : p.number, nat: p.nat };
  const ov = h('div', { class: 'overlay' });
  const valider = () => safe(async () => {
    f.name = f.name.trim();
    if (!f.name) throw new Error('Écris ton nom de pilote pour continuer');
    if (!(+f.number >= 1 && +f.number <= 999)) throw new Error('Choisis un numéro entre 1 et 999');
    const b = { name: f.name, number: +f.number, nat: f.nat, short: f.name.split(/\s+/).pop().slice(0, 3).toUpperCase(), accueil: true };
    // nouveau nom : les livrees et casques reconnus sont ceux de ce pilote, pas ceux du precedent
    if (f.name !== p.name) Object.assign(b, { tokens: [], helmets: {}, cspHelmets: {}, helmetsInit: false });
    await API.post('/profile', b);
    // sans Content Manager, les courses s'ouvrent directement dans Assetto Corsa
    if (neuf && !STATE.cm) await API.post('/settings', { launchMethod: 'direct' });
    await loadState(); ov.remove(); route(); firstRunCheck();
  });
  const nom = h('input', { type: 'text', value: f.name, maxlength: 40, placeholder: 'Prénom Nom', oninput: e => { f.name = e.target.value; } });
  ov.append(h('div', { class: 'modal' }, h('h2', null, neuf ? 'Bienvenue dans AC Paddock' : 'Est-ce bien toi ?'),
    h('div', { class: 'muted mt' }, neuf ? 'Ici, tout sera à ton nom : ta carrière, tes livrées et tes trophées. Qui prend le volant ?' : 'Vérifie ton pilote. Tes parties et tes réglages sont gardés.'),
    h('form', { class: 'form mt', onsubmit: e => { e.preventDefault(); valider(); } },
      h('label', { class: 'f' }, 'Ton nom, affiché en course', nom),
      h('label', { class: 'f' }, 'Ton numéro', h('input', { type: 'number', min: 1, max: 999, value: f.number, placeholder: '1 à 999', oninput: e => { f.number = e.target.value; } })),
      h('label', { class: 'f' }, 'Ta nationalité', selectEl(Object.entries(NATS), f.nat, v => { f.nat = v; })),
      h('div', { class: 'row mt2' }, h('button', { class: 'btn pri', type: 'submit' }, 'Continuer'))),
    h('div', { class: 'muted small mt' }, 'Ces informations restent sur ton PC. Tu peux les changer quand tu veux dans « Mon pilote ».')));
  document.body.append(ov); nom.focus();
}

// Assistant de premier lancement : verifie l'installation une fois par version et dit quoi faire
const LIENS_MODS = { csp: 'https://acstuff.club/patch/', cm: 'https://acstuff.club/app/' };
function firstRunCheck() {
  if (STATE && STATE.profile && !STATE.profile.accueil) return bienvenue();
  if (document.querySelector('.overlay')) return;
  const KEY = 'f1e_check_v118';
  try { if (localStorage.getItem(KEY)) return; } catch (e) { return; }
  const d = STATE && STATE.diagnostic;
  if (!d || !d.items) return;
  const items = [{ id: 'cm', label: 'Content Manager', ok: !!STATE.cm, tip: 'Le plus simple pour installer les mods : glisse leur archive dedans.' }].concat(d.items);
  const todo = items.filter(i => !i.ok || i.warn);
  const ov = h('div', { class: 'overlay' });
  const done = () => { try { localStorage.setItem(KEY, '1'); } catch (e) { /* */ } ov.remove(); };
  ov.append(h('div', { class: 'modal' }, h('h2', null, 'Vérification de ton installation'),
    h('div', { class: 'muted mt' }, todo.length ? (todo.length <= 3 ? 'Presque tout est prêt. Il reste ' + todo.length + ' point' + (todo.length > 1 ? 's' : '') + ' à régler :' : todo.length + ' éléments manquent ou sont à régler :') : 'Tout est prêt : jeu, applis, voix et micro.'),
    h('table', { class: 'tb mt' }, items.map(i => h('tr', null, h('td', null, h('span', { class: 'badge ' + (i.ok && !i.warn ? 'ok' : 'warn') }, i.ok ? (i.warn ? 'à faire' : 'OK') : 'absent')), h('td', null, h('b', null, i.label)), h('td', { class: 'muted small' }, i.ok && !i.warn ? '' : i.tip), h('td', null, !i.ok && LIENS_MODS[i.id] ? h('button', { class: 'btn sm', onclick: () => API.post('/open-url', { url: LIENS_MODS[i.id] }) }, 'Télécharger ↗') : null)))),
    h('div', { class: 'row mt2' }, h('button', { class: 'btn pri', onclick: done }, 'C\'est noté'), h('button', { class: 'btn', onclick: () => { done(); go('#/diag'); } }, 'Ouvrir le diagnostic'), h('button', { class: 'btn', onclick: () => { done(); go('#/contenu'); } }, 'Voitures et circuits à installer'))));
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
