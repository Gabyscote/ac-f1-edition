'use strict';
// Mon pilote : identite, casque, trophees, saisons terminees.

// ------------------------------------------------------------------ mon pilote
const PROF = { tab: 'id', fam: null, page: 0, hpage: 0, tfilter: 'all', tpage: 0, spage: 0 };
async function renderProfile() {
  crumbs('Accueil', 'Mon pilote');
  const p = Object.assign({}, STATE.profile);
  const H = await API.get('/helmets');
  const save = () => safe(async () => { await API.post('/profile', p); await loadState(); toast('Pilote enregistré', true); });
  const pick = b => safe(async () => { await API.post('/helmet/pick', b); await loadState(); toast('Casque mis à jour', true); renderProfile(); });
  const ident = () => h('div', { class: 'pf-id' },
    h('div', { class: 'pf-card' }, h('div', { class: 'pf-n' }, p.number), h('div', null, h('div', { class: 'pf-t' }, p.name), h('div', { class: 'muted' }, flag(p.nat), NATS[p.nat] || ''))),
    h('div', { class: 'panel form' },
      h('label', { class: 'f' }, 'Nom affiché en course', h('input', { type: 'text', value: p.name, oninput: e => { p.name = e.target.value; document.querySelector('.pf-t').textContent = p.name; } })),
      h('label', { class: 'f' }, 'Numéro', h('input', { type: 'number', min: 0, max: 999, value: p.number, oninput: e => { p.number = +e.target.value; document.querySelector('.pf-n').textContent = p.number; } })),
      h('label', { class: 'f' }, 'Nationalité', selectEl(Object.entries(NATS), p.nat, v => { p.nat = v; })),
      h('label', { class: 'f' }, 'Mots-clés de tes livrées perso', h('input', { type: 'text', value: (p.tokens || []).join(', '), oninput: e => { p.tokens = e.target.value.split(',').map(x => x.trim()).filter(Boolean); } }),
        h('span', { class: 'muted small' }, 'Les livrées dont le dossier contient un de ces mots (ou ton nom) sont les tiennes : jamais données aux IA, et utilisées quand tu cours avec cette voiture.'))));
  // types de casque a gauche (chaque voiture utilise l'un d'eux), choix du casque a droite
  const nice = f => f.replace(/\.dds$/i, '').replace(/[_-]+/g, ' ');
  const fams = H.families.filter(f => f.count >= 2).map(f => ({ id: f.family, name: nice(f.family), n: f.cars.length, f, cur: H.current[f.family] }))
    .concat(Object.entries(H.csp || {}).map(([k, designs]) => ({ id: 'csp:' + k, name: nice(k), csp: k, designs, cur: ((H.currentCsp || {})[k] || '').split('\\').pop() })));
  const helmets = () => {
    if (!fams.length) return h('div', { class: 'empty' }, 'Aucun casque trouvé dans tes voitures.');
    const F = fams.find(x => x.id === PROF.fam) || fams[0];
    let items;
    if (F.csp) items = [{ t: 'Celui du pilote remplacé', on: !F.cur, b: { cspFamily: F.csp, design: '' } }].concat(F.designs.map(d => ({ t: d.replace(/_/g, ' '), on: F.cur === d, b: { cspFamily: F.csp, design: d } })));
    else {
      const mine = H.mine[F.id] || [], seen = new Set();
      items = [{ t: 'Celui du pilote remplacé', on: !F.cur, b: { family: F.id, clear: true } }]
        .concat(mine.map(m => ({ t: 'Ton casque', src: m.src, on: F.cur === m.src, mine: true, b: { family: F.id, src: m.src } })))
        .concat(F.cur && !mine.some(m => m.src === F.cur) ? [{ t: 'Choisi', src: F.cur, on: true }] : [])
        .concat(F.f.samples.filter(x => { if (seen.has(x.driver) || x.src === F.cur) return false; seen.add(x.driver); return true; }).map(x => ({ t: x.driver, src: x.src, b: { family: F.id, car: x.car, skin: x.skin, file: x.file } })));
    }
    return h('div', { class: 'pf-h' },
      h('div', { class: 'pf-f' }, h('h3', null, 'Type de casque'),
        cpPaged(fams, x => h('button', { class: 'pf-b' + (x === F ? ' on' : ''), onclick: () => { PROF.fam = x.id; PROF.hpage = 0; FX.play('select'); draw(); } }, h('b', null, x.name), h('small', null, x.csp ? 'CSP' : x.n + ' voiture' + (x.n > 1 ? 's' : '')), x.cur ? h('i', { title: 'Casque choisi' }, '✓') : null),
          { state: PROF, key: 'page', w: 300, h: 46, cls: 'rows' })),
      h('div', { class: 'pf-g' }, H.pending ? h('div', { class: 'small' }, 'Je cherche les casques de tes livrées, ils arrivent dans un instant…') : null, h('div', { class: 'muted' }, 'Les voitures n\'utilisent pas toutes le même type de casque. Celui que tu choisis ici remplace le casque du pilote dont tu prends la place.'),
        F.csp ? cpPaged(items, x => h('button', { class: 'pf-b' + (x.on ? ' on' : ''), onclick: () => pick(x.b) }, h('b', null, x.t), x.on ? h('i', null, '✓') : null), { state: PROF, key: 'hpage', w: 300, h: 46, cls: 'rows' })
          : cpPaged(items, x => helmetTile(x.src ? F.id : null, x.src || null, x.t, x.on, () => { if (x.b) pick(x.b); }, x.mine), { state: PROF, key: 'hpage', w: 140, h: 160 })));
  };
  const draw = () => fullPage({ title: 'Mon pilote', sub: 'Ton identité et ton casque, appliqués à chaque course, et tout ce que tu as gagné.', st: PROF, tabs: [['id', 'Identité'], ['helm', 'Casque'], ['tro', 'Trophées'], ['sea', 'Mes saisons']],
    actions: () => PROF.tab === 'id' ? [h('button', { class: 'btn pri', onclick: save }, 'Enregistrer')] : [] }, tab => tab === 'helm' ? helmets() : tab === 'tro' ? trophyCase(PROF) : tab === 'sea' ? seasonWall(PROF) : ident());
  draw();
  if (H.pending) API.get('/helmets?attendre=1').then(r => { Object.assign(H, r); if ((location.hash || '') === '#/pilote' && PROF.tab === 'helm') draw(); }).catch(() => {});
}
