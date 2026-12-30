'use strict';
// Touches : rangees par importance (de base, importantes, utiles), un appui pour changer. Pour toutes les voitures, ou une categorie, ou une voiture (TCH.cat, TCH.car).

const TCH = { cat: 'toutes', car: null, q: '', fcat: null, choix: false };

async function renderTouches() {
  crumbs('Accueil', 'Touches');
  let D = await API.get('/touches');
  if (!D.ok) return fullPage({ title: 'Touches' }, emptyBox('Commandes du jeu introuvables', 'Règle d\'abord ton volant une fois dans Content Manager. Le launcher partira de ces touches.', 'Vérifier les dossiers', '#/reglages'));
  const cats = D.categories, label = id => (cats.find(c => c.id === id) || {}).label || 'cette catégorie';
  const vues = { base: h('div', { class: 'tch' }), importantes: h('div', { class: 'tch' }), utiles: h('div', { class: 'tch' }), formes: h('div', { class: 'tch' }) };
  const recu = r => { D = r; if (STATE) STATE.boutons = r.formes; hintsUi(); bandeau(); };

  // ---- une ligne : nom de l'action, puis une case par touche
  const memeTouche = (x, y) => (x.k ? x.k === y.k : x.x ? x.x === y.x : x.dev === y.dev && x.b === y.b && x.pov === y.pov && x.avec === y.avec);
  const aussi = t => [...new Set(D.groupes.flatMap(g => g.actions).filter(a => a.touches.some(x => x.sect !== t.sect && Object.keys(t.touches).some(s => x.touches[s] && memeTouche(x.touches[s], t.touches[s])))).map(a => a.nom))];
  const tenuPar = b => D.groupes.flatMap(g => g.actions).filter(a => a.touches.some(x => x.touches.volant && x.touches.volant.b === b && x.touches.volant.avec == null)).map(a => a.nom); // ce que fait deja ce bouton, seul
  const relue = sect => D.groupes.flatMap(g => g.actions).flatMap(a => a.touches).find(t => t.sect === sect);
  function ligne(a, redraw) {
    const de = a.touches.map(t => t.de).find(Boolean), propre = de && (de === 'categorie' ? 'Propre à ' + label(D.portee.cat || D.portee.de) : 'Propre à cette voiture');
    const note = propre || (a.touches.some(t => t.varie) ? 'Pas la même touche sur toutes les voitures' : a.aide);
    return h('div', { class: 'tch-l' },
      h('div', { class: 'tch-n' }, h('b', { title: a.nom }, a.nom), h('small', null, propre ? h('i', { class: 'tch-de' }, note) : note || null)),
      h('div', { class: 'tch-k' }, a.touches.map(t => h('button', { class: 'tch-b' + (t.ici ? ' ici' : ''), title: 'Changer : ' + a.nom + (t.t ? ' (' + t.t + ')' : ''), onclick: () => changer(a, t, redraw) },
        t.t ? h('span', { class: 'tch-s' }, t.t) : null, symboles(t.touches).length ? symboles(t.touches) : h('span', { class: 'tch-0' }, 'Aucune')))));
  }
  const liste = (actions, key, redraw) => cpPaged(actions, a => ligne(a, redraw), { state: TCH, key, w: 520, h: 50, cls: 'rows', count: n => n + (n > 1 ? ' actions' : ' action') });

  // ---- tous les boutons du volant, au bas de la page : un voyant plein = deja utilise ; le numero s'allume quand le bouton est enfonce
  const volantDe = () => { const l = D.appareils.filter(a => (D.formes[a.dev] && Object.keys(D.formes[a.dev]).length) || a.joy === 0); return l.find(x => x.dev === TCH.dev) || l[0]; };
  const padDe = dev => PAD.pads().find(g => PAD.appareil(g) === dev);
  const nombre = dev => { const g = padDe(dev); return Math.max(25, g ? g.buttons.length : 0, ...Object.keys(D.formes[dev] || {}).map(k => +k + 1)); };
  // ce que commande un bouton (b) ou la croix (null), en clair
  const usages = (dev, b) => [...new Set(D.occupes.filter(o => o.dev === dev && (b == null ? o.pov != null : o.b === b || o.avec === b)).flatMap(o => o.noms.map(n => (b != null && o.avec === b ? 'À maintenir : ' : '') + n + (o.avec != null && o.b === b ? ' (bouton ' + (o.avec + 1) + ' maintenu)' : ''))))];
  const barre = h('div', { class: 'tch-bv' }), bulle = h('div', { class: 'tch-bi' });
  let essai = null; // le volant ne fait qu'allumer les numeros : { fin }
  const finEssai = () => { if (!essai) return; essai = null; PAD.suspendre(false); window.removeEventListener('keydown', echap, true); if (barre.isConnected) bandeau(); };
  const echap = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); finEssai(); } };
  const debutEssai = () => { essai = { fin: performance.now() + 20000 }; PAD.suspendre(true); window.addEventListener('keydown', echap, true); FX.play('select'); bandeau(); };
  function bandeau() {
    const a = D.methode === 'volant' && volantDe();
    if (!a) return barre.replaceChildren();
    const cell = (b, dessin, nom) => { const u = usages(a.dev, b); return h('button', { class: 'tch-c' + (u.length ? ' pris' : ''), 'data-b': b == null ? 'croix' : b, title: nom + ' : ' + (u.length ? u.join(', ') : 'libre'), onclick: () => (b == null ? montrer(null) : choisir(a.dev, b)) }, dessin); };
    barre.replaceChildren(h('button', { class: 'btn tch-e' + (essai ? ' pri' : ''), onclick: () => (essai ? finEssai() : debutEssai()) }, essai ? 'Terminer' : 'Tester mes boutons'),
      h('div', { class: 'tch-cs' }, Array.from({ length: nombre(a.dev) }, (_, b) => cell(b, String(b + 1), 'Bouton ' + (b + 1))), cell(null, '✚', 'Croix du volant')), bulle);
    if (essai) { bulle.replaceChildren('Appuie sur ton volant : le numéro s\'allume. Échap pour terminer.'); bulle.className = 'tch-bi on'; } else bulle.className = 'tch-bi';
  }
  function montrer(b) {
    const a = volantDe(), u = usages(a.dev, b);
    bulle.replaceChildren(h('b', null, b == null ? 'Croix du volant' : 'Bouton ' + (b + 1)), ' : ' + (u.length ? u.slice(0, 4).join(', ') + (u.length > 4 ? ' et ' + (u.length - 4) + ' autres' : '') : 'libre')); bulle.className = 'tch-bi on';
    clearTimeout(bulle.t); bulle.t = setTimeout(() => { if (!essai) bulle.className = 'tch-bi'; }, 4000);
  }
  const lus = {}; // numero -> jusqu'a quand il reste allume : le cran d'une molette ne dure qu'un instant
  function veille() {
    if (!barre.isConnected) return finEssai();
    const a = D.methode === 'volant' && volantDe(), g = a && document.hasFocus() && padDe(a.dev), t = performance.now();
    if (g) {
      const bas = g.buttons.flatMap((b, i) => (b.pressed ? [i] : [])); if (PAD.croix(g) >= 0) bas.push('croix');
      if (barre.childElementCount && g.buttons.length > (nombre.vu || 25)) bandeau();
      nombre.vu = Math.max(25, g.buttons.length);
      for (const b of bas) { if (!(lus[b] > t)) { montrer(b === 'croix' ? null : b); if (essai) essai.fin = t + 20000; } lus[b] = t + 450; }
      barre.querySelectorAll('.tch-c').forEach(c => c.classList.toggle('bas', lus[c.dataset.b] > t));
    }
    if (essai && t > essai.fin) finEssai();
    requestAnimationFrame(veille);
  }

  // ---- attendre un appui, puis enregistrer
  function changer(a, t, redraw) {
    const p = D.portee, ou = p.car ? p.nom : p.cat && p.cat !== 'toutes' ? label(p.cat) : null, partage = aussi(t);
    const ov = h('div', { class: 'overlay' }), msg = h('div', { class: 'muted mt' }), go = h('div', { class: 'tch-go' }, 'Appuie sur la nouvelle touche');
    const fermer = () => { PAD.cancel(); window.removeEventListener('keydown', clavier, true); ov.remove(); };
    const envoyer = (geste, touche, dit) => safe(async () => {
      try { recu(await API.post('/touches', { cat: p.cat, car: p.car, sect: t.sect, geste, touche })); } catch (e) { if (geste === 'poser' && ov.isConnected) { msg.textContent = e.message; FX.play('error'); return attendre(); } throw e; }
      const n = geste === 'poser' ? aussi(relue(t.sect) || t) : [], tenu = touche && touche.avec != null ? tenuPar(touche.avec) : [];
      fermer(); FX.play('select'); toast(dit + (n.length ? '. Sert aussi à : ' + n.slice(0, 2).join(', ') : '') + (tenu.length ? '. Attention, le bouton à maintenir commande déjà : ' + tenu.slice(0, 2).join(', ') : ''), true); redraw();
    });
    const nom = a.nom + (t.t ? ' (' + t.t + ')' : '');
    const attendre = () => { go.textContent = 'Appuie sur la nouvelle touche'; PAD.capture(r => envoyer('poser', r, nom + ' : ' + 'touche changée'), b => { go.replaceChildren(symbole({ dev: PAD.cle(b), b: b.b }, 40), ' + … tourne une molette, ou relâche pour ce bouton seul'); }); };
    function clavier(e) {
      e.preventDefault(); e.stopImmediatePropagation();
      if (e.repeat) return;
      if (e.key === 'Escape') return fermer();
      if (!['Shift', 'Control', 'Alt', 'AltGraph', 'Meta'].includes(e.key)) { PAD.cancel(); envoyer('poser', { k: e.keyCode }, nom + ' : touche changée'); }
    }
    ov.append(h('div', { class: 'modal tch-m' }, h('div', { class: 'muted' }, ou ? 'Pour ' + ou : 'Pour toutes les voitures'), h('h2', { class: 'mt' }, a.nom, t.t ? h('span', { class: 'red' }, ' ' + t.t) : null),
      h('div', { class: 'tch-now' }, symboles(t.touches, 58).length ? symboles(t.touches, 58) : h('span', { class: 'muted' }, 'Aucune touche pour l\'instant')),
      partage.length ? h('div', { class: 'muted small', style: { marginBottom: '14px' } }, 'Cette touche sert aussi à : ' + partage.slice(0, 4).join(', ')) : null,
      go, h('div', { class: 'muted small' }, D.methode === 'manette' ? 'Un bouton de la manette ou une touche du clavier.' : D.methode === 'clavier' ? 'Une touche du clavier.' : 'Un bouton, une palette, une molette ou la croix du volant, ou une touche du clavier.'),
      D.methode === 'volant' ? h('div', { class: 'tch-2' }, h('b', null, 'Deuxième fonction : '), 'garde n\'importe quel bouton du volant enfoncé et tourne une molette. Chaque bouton maintenu donne ses propres fonctions aux molettes, et sans lui elles gardent les leurs.') : null, msg,
      h('div', { class: 'row mt2', style: { justifyContent: 'center' } },
        Object.keys(t.touches).length ? h('button', { class: 'btn', onclick: () => envoyer('retirer', null, nom + ' : plus aucune touche') }, 'Retirer la touche') : null,
        t.ici ? h('button', { class: 'btn', onclick: () => envoyer('habituel', null, nom + ' : touche habituelle') }, 'Revenir à la touche habituelle') : null,
        h('button', { class: 'btn ghost', onclick: fermer }, 'Annuler (Échap)'))));
    document.body.append(ov); window.addEventListener('keydown', clavier, true); attendre();
  }

  // ---- onglets
  let tour = 0; // une reponse arrivee apres un changement d'onglet est laissee de cote
  const lire = async q => { const n = ++tour, r = await API.get('/touches' + q); if (n !== tour) return false; recu(r); return true; };
  const portee = () => (TCH.car ? '?car=' + encodeURIComponent(TCH.car) : TCH.cat !== 'toutes' ? '?cat=' + encodeURIComponent(TCH.cat) : '');
  const choisirPortee = (cat, car) => { TCH.cat = cat; TCH.car = car; TCH.choix = false; TCH.pu = 0; FX.play('select'); redraw(); };
  async function dNiveau(id, relu) {
    if (TCH.choix) return dPortee(id);
    if (!relu && !(await lire(portee()))) return;
    const g = D.groupes.filter(x => x.id === id), x = g.find(y => y.titre === TCH.g) || g[0], p = D.portee, tout = !TCH.car && TCH.cat === 'toutes';
    vues[id].replaceChildren(h('div', { class: 'tch-h' },
      g.length > 1 ? cpChips(g.map(y => [y.titre, y.titre]), x.titre, t => { TCH.g = t; TCH.pu = 0; dNiveau(id, true); }) : h('span', { class: 'muted small' }, tout ? 'Une ligne par fonction, valable dans toutes les voitures.' : TCH.car && !p.propres ? 'Cette voiture n\'annonce pas ses fonctions : voici les plus courantes.' : 'Ce que tu changes ici ne sert que là. Le reste suit tes touches de toutes les voitures.'),
      h('div', { class: 'tch-p' }, tout ? null : h('button', { class: 'btn', onclick: () => choisirPortee('toutes', null) }, '◂ Toutes les voitures'),
        h('button', { class: 'btn' + (tout ? ' ghost' : ' pri'), onclick: () => { TCH.choix = true; FX.play('tab'); redraw(); } }, tout ? 'Régler une seule voiture ou catégorie' : 'Pour : ' + (TCH.car ? p.nom : label(TCH.cat))))),
    x ? liste(x.actions, id === 'utiles' ? 'pu' : 'p' + id, () => dNiveau(id, true)) : emptyBox('Rien ici', 'Cette voiture n\'a pas de fonction de ce genre.'));
  }
  let autos = null;
  async function dPortee(id) { // pour qui ? toutes les voitures, une categorie (les pastilles), ou une voiture (les images)
    const n = ++tour; autos = (await API.get('/touches/voitures')).voitures;
    const vue = vues[id], cs = new Set(autos.map(c => c.cat));
    const dessine = () => {
      if (n !== tour) return; // deja parti ailleurs
      const q = cpNorm(TCH.q), l = autos.filter(c => (!TCH.fcat || c.cat === TCH.fcat) && (!q || cpNorm(c.nom + ' ' + c.id).includes(q)));
      const champ = cpSearch(TCH.q, 'Chercher une voiture…', v => { TCH.q = v; TCH.pv = 0; dessine(); const i = vue.querySelector('.cp-q'); if (i) { i.focus(); i.setSelectionRange(v.length, v.length); } });
      const c = cats.find(x => x.id === TCH.fcat);
      vue.replaceChildren(h('div', { class: 'tch-h' }, h('button', { class: 'btn', onclick: () => choisirPortee('toutes', null) }, '◂ Toutes les voitures'), champ, c ? h('button', { class: 'btn pri', onclick: () => choisirPortee(c.id, null) }, 'Toute la catégorie ' + c.label) : h('span', { class: 'muted small' }, 'Choisis une catégorie, ou directement une voiture.')),
        cpChips([[null, 'Tout voir']].concat(cats.filter(x => cs.has(x.id)).map(x => [x.id, x.label, x.color, x.regle || null])), TCH.fcat, i => { TCH.fcat = i; TCH.pv = 0; dessine(); }),
        cpPaged(l, x => h('button', { class: 'tch-v', onclick: () => choisirPortee('toutes', x.id) }, h('img', { src: '/img/car/' + encodeURIComponent(x.id) + '/' + encodeURIComponent(x.skin) + '/preview.jpg', loading: 'lazy', onerror: 'this.style.visibility="hidden"' }),
          h('span', null, h('b', null, x.nom), h('small', null, x.regle ? 'A ses touches à elle' : label(x.cat)))),
        { state: TCH, key: 'pv', w: 250, h: 150, count: n => n + (n > 1 ? ' voitures' : ' voiture') }));
    };
    dessine();
  }
  // un bouton : a quoi il sert, et son dessin
  function choisir(dev, b) {
    const f = D.formes[dev] || {}, u = usages(dev, b), ov = h('div', { class: 'overlay', onclick: e => { if (e.target === ov) ov.remove(); } });
    const met = forme => safe(async () => { const r = await API.post('/touches/forme', { appareil: dev, bouton: b, forme }); D.formes = r.formes; if (STATE) STATE.boutons = r.formes; ov.remove(); FX.play('select'); hintsUi(); redraw(); });
    ov.append(h('div', { class: 'modal tch-m' }, h('h2', null, 'Bouton ' + (b + 1) + ' du volant'), h('div', { class: 'tch-u' }, u.length ? u.map(x => h('span', null, x)) : h('span', { class: 'libre' }, 'Libre')),
      h('div', { class: 'muted small' }, 'À quoi ressemble-t-il sur ton volant ?'),
      h('div', { class: 'tch-f' }, Object.keys(FORME_NOM).map(k => h('button', { class: 'tch-fb' + ((f[b] || 'rond') === k ? ' on' : ''), onclick: () => met(k) }, h('span', { html: '<svg viewBox="0 0 32 32" width="54" height="54">' + dessinForme(k, b + 1) + '</svg>' }), FORME_NOM[k][0].toUpperCase() + FORME_NOM[k].slice(1)))),
      h('div', { class: 'row mt2', style: { justifyContent: 'center' } }, h('button', { class: 'btn', onclick: () => met(null) }, 'Laisser le launcher deviner'), h('button', { class: 'btn ghost', onclick: () => ov.remove() }, 'Fermer'))));
    document.body.append(ov);
  }
  function dFormes() {
    const ap = D.appareils.filter(x => (D.formes[x.dev] && Object.keys(D.formes[x.dev]).length) || x.joy === 0), a = volantDe();
    if (!a) return vues.formes.replaceChildren(emptyBox('Aucun volant', 'Le jeu ne connaît pas encore de volant.'));
    const tous = Array.from({ length: nombre(a.dev) }, (_, i) => i), libres = tous.filter(b => !usages(a.dev, b).length);
    vues.formes.replaceChildren(h('div', { class: 'tch-h' }, cpChips([[false, 'Tous'], [true, 'Libres', null, libres.length]], !!TCH.libres, v => { TCH.libres = v; TCH.pf = 0; dFormes(); }), ap.length > 1 ? cpChips(ap.map(x => [x.dev, x.nom]), a.dev, id => { TCH.dev = id; bandeau(); dFormes(); }) : null, h('span', { class: 'muted small' }, 'Choisis un bouton pour voir tout ce qu\'il commande, ou pour corriger son dessin.')),
      cpPaged(TCH.libres ? libres : tous, b => { const u = usages(a.dev, b); return h('button', { class: 'tch-v f' + (u.length ? ' pris' : ''), title: u.join(', ') || 'Libre', onclick: () => choisir(a.dev, b) }, symbole({ dev: a.dev, b }, 44), h('small', null, u.length ? u[0] + (u.length > 1 ? ' + ' + (u.length - 1) : '') : 'Libre')); }, { state: TCH, key: 'pf', w: 150, h: 100, empty: 'Tous les boutons servent déjà.', count: x => x + (x > 1 ? ' boutons' : ' bouton') }));
  }
  const last = D.dernier && D.dernier.touches === 'remplace' ? 'À la dernière course, Content Manager a remis ses propres touches pour cette voiture.' : '';
  const ONGLETS = { base: () => dNiveau('base'), importantes: () => dNiveau('importantes'), utiles: () => dNiveau('utiles'), formes: dFormes };
  const st = TCH.st || (TCH.st = { tab: 'base' });
  function redraw() { finEssai(); tour++; PAD.cancel(); corps(); safe(() => ONGLETS[st.tab]()); }
  let corps = () => {};
  const o = { title: 'Touches', sub: last || 'Choisis une action, puis appuie sur le bouton que tu veux.', st, tabs: [['base', 'De base'], ['importantes', 'Importantes'], ['utiles', 'Utiles'], ['formes', 'Mes boutons']], redraw: () => redraw(), actions: () => [barre] };
  corps = () => fullPage(o, id => [vues[id]]);
  redraw(); bandeau(); veille();
}
