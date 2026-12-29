'use strict';
// Touches : chaque action utile du jeu et du launcher, son symbole, et un appui pour la changer. Pour tout, pour une categorie ou pour une voiture.

const TCH = { cat: 'toutes', car: null, q: '', fcat: null };

async function renderTouches() {
  crumbs('Accueil', 'Touches');
  let D = await API.get('/touches');
  if (!D.ok) return fullPage({ title: 'Touches' }, emptyBox('Commandes du jeu introuvables', 'Règle d\'abord ton volant une fois dans Content Manager. Le launcher partira de ces touches.', 'Vérifier les dossiers', '#/reglages'));
  const cats = D.categories, label = id => (cats.find(c => c.id === id) || {}).label || 'cette catégorie';
  const vues = { globales: h('div', { class: 'tch' }), cat: h('div', { class: 'tch' }), car: h('div', { class: 'tch' }), formes: h('div', { class: 'tch' }) };
  const recu = r => { D = r; if (STATE) STATE.boutons = r.formes; hintsUi(); };

  // ---- une ligne : nom de l'action, puis une case par touche
  const cle = t => JSON.stringify(t.volant || t.manette || t.clavier || null);
  function ligne(a, tous, redraw) {
    const aussi = a.touches.flatMap(t => ['volant', 'manette', 'clavier'].filter(s => t.touches[s]).flatMap(s => tous.filter(x => !a.touches.includes(x.t) && x.t.touches[s] && memeTouche(x.t.touches[s], t.touches[s])).map(x => x.nom)));
    const de = a.touches.map(t => t.de).find(Boolean);
    return h('div', { class: 'tch-l' },
      h('div', { class: 'tch-n' }, h('b', { title: a.aide || a.nom }, a.nom),
        h('small', null, de && !(de === 'categorie' && !D.portee.car) ? h('i', { class: 'tch-de' }, de === 'voiture' ? 'Propre à cette voiture' : 'Vient de ' + label(D.portee.de)) : de ? h('i', { class: 'tch-de' }, 'Propre à ' + label(D.portee.cat)) : null,
          aussi.length ? h('span', { title: 'La même touche sert aussi à : ' + [...new Set(aussi)].join(', ') }, 'Même touche : ' + [...new Set(aussi)].slice(0, 2).join(', ')) : !de && a.aide ? h('span', null, a.aide) : null)),
      h('div', { class: 'tch-k' }, a.touches.map(t => h('button', { class: 'tch-b' + (t.ici ? ' ici' : ''), title: 'Changer : ' + a.nom + (t.t ? ' (' + t.t + ')' : ''), onclick: () => changer(a, t, redraw) },
        t.t ? h('span', { class: 'tch-s' }, t.t) : null, symboles(t.touches).length ? symboles(t.touches) : h('span', { class: 'tch-0' }, 'Aucune')))));
  }
  const memeTouche = (x, y) => (x.k ? x.k === y.k : x.x ? x.x === y.x : x.dev === y.dev && x.b === y.b && x.pov === y.pov && x.avec === y.avec);
  function liste(actions, key, redraw) {
    const tous = D.groupes.flatMap(g => g.actions).flatMap(a => a.touches.map(t => ({ t, nom: a.nom + (t.t && t.t.length > 1 ? ' (' + t.t + ')' : '') }))).concat(D.autres.map(x => ({ t: x, nom: x.nom })));
    return cpPaged(actions, a => ligne(a, tous, redraw), { state: TCH, key, w: 520, h: 58, cls: 'rows', count: n => n + (n > 1 ? ' actions' : ' action') });
  }

  // ---- attendre un appui, puis enregistrer
  function changer(a, t, redraw) {
    const p = D.portee, ou = p.car ? p.nom : p.cat && p.cat !== 'toutes' ? label(p.cat) : p.cat ? 'toutes les voitures' : null;
    const ov = h('div', { class: 'overlay' }), msg = h('div', { class: 'muted mt' });
    const fermer = () => { PAD.cancel(); window.removeEventListener('keydown', clavier, true); ov.remove(); };
    const envoyer = (geste, touche, dit) => safe(async () => {
      try { recu(await API.post('/touches', { cat: p.cat, car: p.car, sect: t.sect, geste, touche })); } catch (e) { if (geste === 'poser' && ov.isConnected) { msg.textContent = e.message; FX.play('error'); return attendre(); } throw e; }
      fermer(); FX.play('select'); toast(dit, true); redraw();
    });
    const nom = a.nom + (t.t ? ' (' + t.t + ')' : '');
    const attendre = () => PAD.capture(r => envoyer('poser', r, nom + ' : ' + 'touche changée'));
    function clavier(e) {
      e.preventDefault(); e.stopImmediatePropagation();
      if (e.repeat) return;
      if (e.key === 'Escape') return fermer();
      if (!['Shift', 'Control', 'Alt', 'AltGraph', 'Meta'].includes(e.key)) { PAD.cancel(); envoyer('poser', { k: e.keyCode }, nom + ' : touche changée'); }
    }
    ov.append(h('div', { class: 'modal tch-m' }, h('div', { class: 'muted' }, ou ? 'Pour ' + ou : 'Pour tout le jeu'), h('h2', { class: 'mt' }, a.nom, t.t ? h('span', { class: 'red' }, ' ' + t.t) : null),
      h('div', { class: 'tch-now' }, symboles(t.touches, 58).length ? symboles(t.touches, 58) : h('span', { class: 'muted' }, 'Aucune touche pour l\'instant')),
      h('div', { class: 'tch-go' }, 'Appuie sur la nouvelle touche'), h('div', { class: 'muted small' }, D.methode === 'manette' ? 'Un bouton de la manette ou une touche du clavier.' : D.methode === 'clavier' ? 'Une touche du clavier.' : 'Un bouton, une palette, une molette ou la croix du volant, ou une touche du clavier.'), msg,
      h('div', { class: 'row mt2', style: { justifyContent: 'center' } },
        Object.keys(t.touches).length ? h('button', { class: 'btn', onclick: () => envoyer('retirer', null, nom + ' : plus aucune touche') }, 'Retirer la touche') : null,
        t.ici ? h('button', { class: 'btn', onclick: () => envoyer('habituel', null, nom + ' : touche habituelle') }, 'Revenir à la touche habituelle') : null,
        h('button', { class: 'btn ghost', onclick: fermer }, 'Annuler (Échap)'))));
    document.body.append(ov); window.addEventListener('keydown', clavier, true); attendre();
  }

  // ---- onglets
  let tour = 0; // une reponse arrivee apres un changement d'onglet est laissee de cote
  const lire = async q => { const n = ++tour, r = await API.get('/touches' + q); if (n !== tour) return false; recu(r); return true; };
  async function dGlobales(relu) {
    if (!relu && !(await lire(''))) return;
    const noms = D.groupes.map(g => g.titre), g = D.groupes.find(x => x.titre === TCH.g) || D.groupes[0];
    vues.globales.replaceChildren(cpChips(noms.map(n => [n, n]), g.titre, id => { TCH.g = id; dGlobales(true); }), liste(g.actions, 'pg' + noms.indexOf(g.titre), () => dGlobales(true)));
  }
  async function dCat(relu) {
    if (!relu && !(await lire('?cat=' + encodeURIComponent(TCH.cat)))) return;
    vues.cat.replaceChildren(cpChips([['toutes', 'Toutes les voitures']].concat(D.categories.map(c => [c.id, c.label, c.color, c.regle || null])), TCH.cat, id => { TCH.cat = id; TCH.pc = 0; dCat(); }),
      h('div', { class: 'muted small' }, TCH.cat === 'toutes' ? 'Ces touches valent partout, sauf là où une catégorie ou une voiture a la sienne.' : 'Ces touches ne servent qu\'en ' + label(TCH.cat) + '. Le launcher les met en place au départ et remet les autres après la course.'),
      liste(D.groupes[0].actions, 'pc', () => dCat(true)));
  }
  let autos = null;
  async function dCar(relu) {
    if (!TCH.car) {
      if (!autos) autos = (await API.get('/touches/voitures')).voitures;
      const q = cpNorm(TCH.q), cs = [...new Set(autos.map(c => c.cat))], l = () => autos.filter(c => (!TCH.fcat || c.cat === TCH.fcat) && (!q || cpNorm(c.nom + ' ' + c.id).includes(q)));
      const champ = cpSearch(TCH.q, 'Chercher une voiture…', v => { TCH.q = v; TCH.pv = 0; dCar().then(() => { const i = vues.car.querySelector('.cp-q'); if (i) { i.focus(); i.setSelectionRange(v.length, v.length); } }); });
      return vues.car.replaceChildren(h('div', { class: 'tch-h' }, champ, cpChips([[null, 'Toutes']].concat(cats.filter(c => cs.includes(c.id)).map(c => [c.id, c.label, c.color])), TCH.fcat, id => { TCH.fcat = id; TCH.pv = 0; dCar(); })),
        cpPaged(l(), c => h('button', { class: 'tch-v', onclick: () => { TCH.car = c.id; TCH.pa = 0; FX.play('select'); safe(dCar); } }, h('img', { src: '/img/car/' + encodeURIComponent(c.id) + '/' + encodeURIComponent(c.skin) + '/preview.jpg', loading: 'lazy', onerror: 'this.style.visibility="hidden"' }),
          h('span', null, h('b', null, c.nom), h('small', null, c.regle ? c.regle + (c.regle > 1 ? ' touches à elle' : ' touche à elle') : c.propres ? 'A ses propres fonctions' : label(c.cat)))),
        { state: TCH, key: 'pv', w: 250, h: 150, count: n => n + (n > 1 ? ' voitures' : ' voiture') }));
    }
    if (!relu && !(await lire('?car=' + encodeURIComponent(TCH.car)))) return;
    vues.car.replaceChildren(h('div', { class: 'tch-h' }, h('button', { class: 'btn', onclick: () => { TCH.car = null; autos = null; FX.play('tab'); safe(dCar); } }, '◂ Autre voiture'), h('b', { class: 'tch-c' }, D.portee.nom),
      h('span', { class: 'muted small' }, D.portee.propres ? 'Voici les fonctions que cette voiture a vraiment.' : 'Cette voiture n\'annonce pas ses fonctions : voici les plus courantes.')),
    liste(D.groupes[0].actions, 'pa', () => dCar(true)));
  }
  function dFormes() {
    const ap = D.appareils.filter(a => (D.formes[a.dev] && Object.keys(D.formes[a.dev]).length) || a.joy === 0);
    const a = ap.find(x => x.dev === TCH.dev) || ap[0];
    if (!a) return vues.formes.replaceChildren(emptyBox('Aucun volant', 'Le jeu ne connaît pas encore de volant.'));
    const f = D.formes[a.dev] || {}, pad = PAD.pads().find(g => PAD.appareil(g) === a.dev), n = Math.max(25, pad ? pad.buttons.length : 0, ...Object.keys(f).map(k => +k + 1));
    const choisir = b => {
      const ov = h('div', { class: 'overlay', onclick: e => { if (e.target === ov) ov.remove(); } });
      const met = forme => safe(async () => { const r = await API.post('/touches/forme', { appareil: a.dev, bouton: b, forme }); D.formes = r.formes; if (STATE) STATE.boutons = r.formes; ov.remove(); FX.play('select'); hintsUi(); dFormes(); });
      ov.append(h('div', { class: 'modal tch-m' }, h('h2', null, 'Bouton ' + (b + 1) + ' du volant'), h('div', { class: 'muted small mt' }, 'À quoi ressemble-t-il sur ton volant ?'),
        h('div', { class: 'tch-f' }, Object.keys(FORME_NOM).map(k => h('button', { class: 'tch-fb' + ((f[b] || 'rond') === k ? ' on' : ''), onclick: () => met(k) }, h('span', { html: '<svg viewBox="0 0 32 32" width="54" height="54">' + dessinForme(k, b + 1) + '</svg>' }), FORME_NOM[k][0].toUpperCase() + FORME_NOM[k].slice(1)))),
        h('div', { class: 'row mt2', style: { justifyContent: 'center' } }, h('button', { class: 'btn', onclick: () => met(null) }, 'Laisser le launcher deviner'), h('button', { class: 'btn ghost', onclick: () => ov.remove() }, 'Fermer'))));
      document.body.append(ov);
    };
    const trouver = h('button', { class: 'btn pri', onclick: () => { trouver.textContent = 'Appuie sur un bouton du volant…'; PAD.capture(r => { if (trouver.isConnected) { trouver.textContent = 'Trouver un bouton'; if (r.b != null) choisir(r.b); else toast('La croix est déjà dessinée toute seule', true); } }); } }, 'Trouver un bouton');
    vues.formes.replaceChildren(h('div', { class: 'tch-h' }, trouver, ap.length > 1 ? cpChips(ap.map(x => [x.dev, x.nom]), a.dev, id => { TCH.dev = id; dFormes(); }) : null, h('span', { class: 'muted small' }, 'Le launcher devine la forme de chaque bouton. Corrige ici celles qui ne ressemblent pas : les symboles changent partout, en course aussi.')),
      cpPaged(Array.from({ length: n }, (_, i) => i), b => h('button', { class: 'tch-v f', onclick: () => choisir(b) }, symbole({ dev: a.dev, b }, 50), h('small', null, FORME_NOM[f[b] || 'rond'])), { state: TCH, key: 'pf', w: 170, h: 120, count: x => x + ' boutons' }));
  }
  const last = D.dernier && D.dernier.touches === 'remplace' ? 'À la dernière course, Content Manager a remis ses propres touches pour cette voiture.' : '';
  const ONGLETS = { globales: dGlobales, cat: dCat, car: dCar, formes: dFormes };
  const st = TCH.st || (TCH.st = { tab: 'globales' });
  const redraw = () => { PAD.cancel(); corps(); safe(() => ONGLETS[st.tab]()); };
  let corps = () => {};
  const o = { title: 'Touches', sub: last || 'Choisis une action, puis appuie sur le bouton que tu veux.', st, tabs: [['globales', 'Pour tout'], ['cat', 'Par catégorie'], ['car', 'Par voiture'], ['formes', 'Dessin des boutons']], redraw: () => redraw() };
  corps = () => fullPage(o, id => [vues[id]]);
  redraw();
}
