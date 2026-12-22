'use strict';
// Graphismes : plus legers grille pleine ou sous la pluie, plus beaux seul en piste, le temps d'une course lancee d'ici.

const GFX_CAS = [['solo', 'Seul en piste'], ['plein', 'Grille pleine'], ['pluie', 'Pluie'], ['pleinPluie', 'Grille pleine et pluie']];
const GFX_CRAN = { '-2': 'très léger', '-1': 'plus léger', 0: 'habituel', 1: 'plus beau', 2: 'au plus beau' };
const GFX_MOTS = { fumee: ['coupée', 'minimum', 'basse', 'moyenne', 'haute', 'maximum'], decor: ['minimum', 'bas', 'moyen', 'haut', 'très haut', 'maximum'] };
const gfxVal = (id, v) => (GFX_MOTS[id] || [])[v] || (!v ? 'coupé' : ['textures', 'bords'].includes(id) ? 'x' + v : String(v));

function gfxDernier(d) {
  if (!d) return '';
  if (d.etat === 'enligne') return 'Dernière course en ligne : ton réglage habituel.';
  const c = (d.voitures === 1 ? 'seul en piste' : d.voitures + ' voitures') + (d.pluie ? ', pluie' : '');
  return 'Dernière course (' + c + ') : ' + ({
    applique: 'réglage ' + GFX_CRAN[d.niveau] + (d.niveau === 2 || d.niveau === -2 ? '' : ' que d\'habitude'),
    habituel: 'ton réglage habituel',
    limite: 'rien à changer, ton réglage est déjà au bout',
    lourd: 'ton réglage habituel, à cause des trois écrans ou du casque VR',
    remplace: 'non appliqué en entier, Content Manager a remis certains de ses réglages',
    absent: 'non appliqué, les réglages vidéo du jeu sont introuvables',
  }[d.etat] || 'inconnu') + '.';
}

async function renderGraphismes() {
  crumbs('Accueil', 'Graphismes');
  let D = await API.get('/graphismes'), timer = null, envoi = 0;
  const head = { title: 'Graphismes', sub: 'Adaptés à chaque course lancée d\'ici, à partir de ton réglage habituel, qui revient quand tu fermes le jeu. Content Manager n\'est pas concerné.' };
  if (!D.ok) return fullPage(head, emptyBox('Réglages vidéo du jeu introuvables', 'Ouvre une fois les réglages vidéo dans Content Manager. Le launcher partira de ceux-là.', 'Vérifier les dossiers', '#/reglages'));
  const C = D.choix, table = h('div');
  const save = () => { // enregistre tout seul, une fois le curseur pose ; seule la derniere reponse est affichee
    const n = ++envoi;
    clearTimeout(timer);
    timer = setTimeout(() => safe(async () => { const r = await API.post('/graphismes', C); if (n === envoi) { D = r; draw(); } }), 250);
  };
  const choix = (k, l) => seg(l.map(v => [v, GFX_CRAN[v]]), C[k], v => { C[k] = v; save(); });
  function draw() {
    table.replaceChildren(h('table', { class: 'tb gfx' },
      h('tr', null, h('th', null, 'Ce que ça donne'), h('th', { class: 'pts' }, 'Habituel'), GFX_CAS.map(([, t]) => h('th', { class: 'pts' }, t))),
      D.lignes.map(r => h('tr', null, h('td', null, r.label), h('td', { class: 'pts' }, gfxVal(r.id, r.habituel)),
        GFX_CAS.map(([k]) => { const v = r.cas[k], d = v - r.habituel; return h('td', { class: 'pts', style: d ? null : { opacity: '.4' } }, d ? (d > 0 ? '▲ ' : '▼ ') + gfxVal(r.id, v) : gfxVal(r.id, v)); })))));
  }
  draw();
  fullPage(head, [
    h('div', { class: 'ppane' }, h('div', { class: 'form' },
      h('label', { class: 'f' }, 'Seul en piste', choix('solo', [0, 1, 2])),
      h('label', { class: 'f' }, 'Grille pleine', choix('plein', [0, -1, -2])),
      h('label', { class: 'f' }, 'Pleine à partir de', slider(D.seuil.min, D.seuil.max, C.seuil, v => { C.seuil = v; save(); }, v => v + ' voitures')),
      h('label', { class: 'f' }, 'Pluie', choix('pluie', [0, -1, -2])))),
    table,
    h('div', { class: 'muted small' }, D.lourd ? 'Trois écrans ou casque VR : le jeu n\'est jamais rendu plus lourd. ' : '', 'En ligne, rien ne change. ', gfxDernier(D.dernier))]);
}
