'use strict';
// Course perso : n'importe quelle voiture installee, n'importe quel circuit, ses propres regles.
// Un seul ecran, sans defilement : etapes a gauche, recapitulatif et bouton de lancement toujours visibles a droite.
// La voiture se choisit par categorie, puis annee ou marque (composants/voitures.js). Les listes longues sont decoupees en pages ‹ 1/N › a la taille de l'ecran.

let CP_PRE = null; // voiture, livree ou circuit choisis sur un autre ecran (persoWith)
// etapes : [cle, titre, contenu]. Course libre : meme ecran, seul en piste, donc ni adversaires ni format de course
const CP_STEPS = [['car', 'Voiture', b => cpStepCar(b)], ['track', 'Circuit', b => cpStepTrack(b)], ['grid', 'Adversaires', b => cpStepGrid(b)], ['format', 'Format', b => cpStepFormat(b)], ['rules', 'Règles et aides', b => cpStepRules(b)]];
const CP_FREE_STEPS = [CP_STEPS[0], CP_STEPS[1], ['format', 'Durée et météo', b => cpStepFormat(b)], CP_STEPS[4]];
// championnat sur mesure (sur-mesure.js) : le meme parcours, avec plusieurs circuits et un bareme
const CP_CHAMP_STEPS = [CP_STEPS[0], ['track', 'Circuits', b => smStepRounds(b)], CP_STEPS[2], CP_STEPS[3], CP_STEPS[4], ['points', 'Barème', b => smStepPoints(b)]];
const CP_WX = [['auto', 'Réaliste'], ['clear', 'Soleil'], ['few', 'Peu nuageux'], ['broken', 'Nuageux'], ['overcast', 'Couvert'], ['drizzle', 'Bruine'], ['lightrain', 'Pluie légère'], ['rain', 'Pluie'], ['heavyrain', 'Forte pluie'], ['storm', 'Orage']];
const CP_MODES = [['solo', 'Seul en piste'], ['same', 'Même voiture'], ['group', 'Même catégorie'], ['mix', 'À la carte']];
const CP_STATUS = { waiting: 'La course se prépare…', running: 'Course en cours dans Assetto Corsa', finished: 'Course terminée : résultats prêts', closed: 'Jeu fermé sans résultat', notStarted: 'Le jeu n\'a pas démarré' };
const CP_FREE_STATUS = { waiting: 'La piste se prépare…', running: 'Tu roules dans Assetto Corsa', finished: 'Séance terminée', closed: 'Séance terminée, sans tour chronométré' };
const CP_KEEP = {}; // etat des deux modes, course perso et course libre (garde tant que l'appli est ouverte)
let CP_SWAP = null; // on passe d'un mode a l'autre : la voiture et le circuit suivent
let CP = null; // celui qui est affiche

const cpLen = t => t.km ? String(t.km).replace('.', ',') + ' km' : '';
const cpOutline = t => '/img/track/' + encodeURIComponent(t.track) + '/' + encodeURIComponent(t.layout || '-') + '/outline.png';
const cpCarImg = (car, skin) => '/img/car/' + encodeURIComponent(car) + '/' + encodeURIComponent(skin) + '/preview.jpg';

async function renderPerso(free, champ) {
  free = !!free;
  const cle = champ ? 'champ' : free ? 'free' : 'race';
  crumbs('Accueil', champ ? 'Championnat sur mesure' : free ? 'Course libre' : 'Course perso');
  FX.setScene('grand_prix');
  catTheme('#e10600');
  const [cat, v] = await Promise.all([API.get('/v2/perso/catalog'), API.get('/v2/perso')]);
  const defs = free ? v.defaultsFree : v.defaults;
  CP = CP_KEEP[cle];
  if (!CP) {
    const cfg = JSON.parse(JSON.stringify((free ? v.lastFree : champ ? null : v.last) || defs));
    if (champ) { cfg.rounds = []; cfg.bareme = 'f1'; cfg.name = ''; }
    // reglages ajoutes depuis la derniere course : valeurs par defaut
    for (const k of Object.keys(defs)) if (defs[k] && typeof defs[k] === 'object' && !Array.isArray(defs[k])) cfg[k] = Object.assign({}, defs[k], cfg[k] || {});
    CP = CP_KEEP[cle] = { free, champ: !!champ, cfg, step: 0, fam: null, by: {}, open: null, q: '', page: 0, pick: 'car', liv: null, livPage: 0, tq: '', tf: free ? 'all' : 'ai', tpage: 0, trkpage: 0, mixFam: '', mixBrand: '', mixYear: '', mq: '', mpage: 0, saveName: '' };
  }
  CP.cat = cat; CP.view = v;
  if (champ) CP.baremes = (await API.get('/v2/sur-mesure')).baremes;
  if (CP_SWAP) {
    if (CP_SWAP.car) { CP.cfg.car = CP_SWAP.car; CP.cfg.skin = CP_SWAP.skin; CP.fam = CP.open = null; }
    if (CP_SWAP.track) { CP.cfg.track = CP_SWAP.track; CP.cfg.layout = CP_SWAP.layout; }
    CP.pick = 'car'; CP_SWAP = null;
  }
  // voiture ou circuit desinstalles depuis : on les oublie
  if (CP.cfg.car && !cat.cars.some(c => c.id === CP.cfg.car)) { CP.cfg.car = null; CP.cfg.skin = null; }
  if (CP.cfg.track && !cat.tracks.some(t => t.track === CP.cfg.track && t.layout === (CP.cfg.layout || ''))) { CP.cfg.track = null; CP.cfg.layout = ''; }
  if (CP.fam == null) CP.fam = (cat.cars.find(c => c.id === CP.cfg.car) || {}).fam || '';
  // arrivee depuis le showroom ou la bibliotheque avec une voiture ou un circuit deja choisi
  if (CP_PRE) {
    const car = CP_PRE.car && cat.cars.find(c => c.id === CP_PRE.car);
    if (car) {
      CP.cfg.car = car.id; CP.cfg.skin = CP_PRE.skin || car.skin; CP.fam = car.fam; CP.open = null; CP.liv = null;
      // livree deja choisie (showroom) : on passe au circuit
      CP.pick = CP_PRE.skin ? 'car' : 'liv'; CP.step = CP_PRE.skin ? 1 : 0;
    }
    if (CP_PRE.track) { CP.cfg.track = CP_PRE.track; CP.cfg.layout = CP_PRE.layout || ''; CP.step = CP.cfg.car ? 2 : 0; if (+CP.cfg.grid.opponents > cpMaxOpp()) CP.cfg.grid.opponents = cpMaxOpp(); }
    CP_PRE = null;
  }
  cpDraw();
  if (v.pending) cpOverlay();
}
function persoWith(o) { CP_PRE = o; go('#/course-perso'); }

function cpCar() { return CP.cfg.car ? CP.cat.cars.find(c => c.id === CP.cfg.car) : null; }
function cpTrack() { return CP.cfg.track ? CP.cat.tracks.find(t => t.track === CP.cfg.track && t.layout === (CP.cfg.layout || '')) : null; }
function cpMaxOpp() { const t = cpTrack(); return Math.max(0, Math.min(59, t && t.pitboxes ? t.pitboxes - 1 : 39)); }
function cpGridSize() {
  const g = CP.cfg.grid;
  const n = g.mode === 'solo' ? 0 : g.mode === 'mix' ? (g.list || []).reduce((a, x) => a + (+x.n || 0), 0) : +g.opponents || 0;
  return Math.min(n, cpMaxOpp()) + 1;
}
// seul en piste : choisi (« Seul en piste », course libre) ou aucun adversaire dans le plateau
function cpSolo() { return cpGridSize() === 1; }
const cpSteps = () => CP.champ ? CP_CHAMP_STEPS : CP.free ? CP_FREE_STEPS : CP_STEPS;
// lignes du recapitulatif : on revient a une etape deja passee, on n'en saute pas
const cpAt = key => { const i = cpSteps().findIndex(s => s[0] === key); if (i >= 0 && i <= CP.step) cpGo(i); };
function cpGo(step) { CP.step = step; CP.site = null; FX.play('tab'); cpDraw(); }

// ------------------------------------------------------------------ ecran
function cpDraw() {
  const steps = cpSteps(), se = CP.cfg.sessions;
  if (!cpSolo() && se.raceMode === 'none') se.raceMode = 'laps'; // « Sans course » n'existe que seul en piste
  const body = h('section', { class: 'cp-main' });
  const recap = h('aside', { class: 'cp-recap' });
  const root = h('div', { class: 'cp' },
    h('div', { class: 'cp-head' },
      h('h1', null, CP.champ ? 'Sur mesure' : CP.free ? 'Course libre' : 'Course perso'),
      h('div', { class: 'grow' }, CP.champ ? null : seg([['race', 'Course'], ['free', 'Course libre, seul']], CP.free ? 'free' : 'race', v => { FX.play('tab'); CP_SWAP = CP.cfg; go(v === 'free' ? '#/course-libre' : '#/course-perso'); })),
      wizardSteps(steps.map(s => s[1]), CP.step, i => cpGo(i))),
    h('div', { class: 'cp-body' }, body, recap),
    h('div', { class: 'footer-actions' },
      h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Accueil'),
      h('div', { class: 'grow' }),
      CP.step > 0 ? h('button', { class: 'btn ghost', onclick: () => cpGo(CP.step - 1) }, '◂ ' + steps[CP.step - 1][1]) : null));
  view(root);
  steps[CP.step][2](body);
  cpRecap(recap);
  BACK = CP.step === 0 && CP.pick === 'liv' ? () => { CP.pick = 'car'; cpDraw(); } : CP.step === 0 && CP.open ? () => { CP.open = null; cpDraw(); } : CP.step === 1 && CP.site ? () => { CP.site = null; cpDraw(); } : CP.step > 0 ? () => cpGo(CP.step - 1) : null;
  hintsUi();
}

// bouton principal : l'etape suivante tant qu'il en reste, le lancement seulement a la derniere
function cpMainButton() {
  const steps = cpSteps(), key = steps[CP.step][0], next = steps[CP.step + 1], t = cpTrack();
  const miss = !cpCar() ? 'Choisis ta voiture' : key === 'car' ? (CP.pick === 'liv' ? 'Choisis ta livrée' : '') : !t ? 'Choisis un circuit' : '';
  const noAi = t && !t.ai && !cpSolo() && key !== 'car' && key !== 'track'; // corrigeable a l'etape Adversaires
  const go = next ? next[1] + ' ▸' : CP.champ ? 'Créer le championnat ▸' : cpSolo() && CP.cfg.sessions.raceMode === 'none' ? 'Prendre la piste ▸' : 'Lancer la course ▸';
  return h('button', { class: 'btn pri big cp-go', disabled: !!miss || noAi, onclick: () => next ? cpGo(CP.step + 1) : safe(CP.champ ? smCreer : cpLaunch) }, miss || go);
}

function cpRecap(el) {
  el = el || document.querySelector('.cp-recap'); if (!el) return;
  const car = cpCar(), t = cpTrack(), c = CP.cfg, g = c.grid, se = c.sessions, co = c.conditions;
  const n = cpGridSize(), solo = cpSolo(), noRace = solo && se.raceMode === 'none';
  const fmt = CP.free ? (se.practice ? se.practice + ' min' : 'Sans limite de temps') : [se.practice || noRace ? 'Essais ' + (se.practice || 30) + ' min' : '', se.quali && !solo ? 'Qualifs ' + (se.quali === 'q3' ? phasesLabel([18, 15, 12]) : se.quali === 'custom' ? phasesLabel([se.q1 || 5, se.q2 || 4, se.q3 || 3]) : se.quali + ' min') : '', noRace ? '' : se.raceMode === 'time' ? 'Course ' + se.minutes + ' min' : 'Course ' + se.laps + ' tour' + (se.laps > 1 ? 's' : '')].filter(Boolean).join(' · ');
  const wx = (CP_WX.find(x => x[0] === co.weather) || CP_WX[0])[1];
  const noAi = t && !t.ai && n > 1;
  const presets = (CP.champ ? [] : CP.view.presets || []).filter(p => !!p.cfg.free === CP.free).slice(0, 4);
  el.replaceChildren(
    h('div', { class: 'cp-rc-car', onclick: () => cpAt('car') },
      car ? h('div', { class: 'cp-rc-img', style: { backgroundImage: 'url("' + cpCarImg(car.id, c.skin || car.skin) + '")' } }) : h('div', { class: 'cp-rc-img none' }, 'Choisis ta voiture'),
      h('div', { class: 'cp-rc-k' }, 'TA VOITURE'), h('div', { class: 'cp-rc-v' }, car ? carName(car) : '—')),
    car ? h('div', { class: 'cp-rc-line cq-rc' }, h('span', { class: 'cp-rc-k' }, 'CASQUE'), casqueLigne(car.id)) : null,
    h('div', { class: 'cp-rc-row' + (t ? '' : ' none'), onclick: () => cpAt('track') },
      t ? h('img', { class: 'cp-rc-out', src: cpOutline(t), onerror: 'this.style.visibility="hidden"' }) : null,
      h('div', null, h('div', { class: 'cp-rc-k' }, CP.champ ? 'CIRCUITS' : 'CIRCUIT'), h('div', { class: 'cp-rc-v' }, CP.champ ? (CP.cfg.rounds.length || 'Aucune') + ' manche' + (CP.cfg.rounds.length > 1 ? 's' : '') : t ? trackTitle(t) : '—'), h('div', { class: 'muted small' }, CP.champ ? (t ? cpMaxOpp() + 1 + ' voitures au plus' : 'Choisis tes circuits') : t ? [t.version, t.mod, cpLen(t), t.pitboxes ? t.pitboxes + ' stands' : ''].filter(Boolean).join(' · ') : 'Choisis un circuit'))),
    h('div', { class: 'cp-rc-line', onclick: () => cpAt('grid') }, h('span', { class: 'cp-rc-k' }, 'PLATEAU'), solo ? h('b', null, 'Seul en piste') : [h('b', null, n + ' voitures'), h('span', { class: 'muted' }, (CP_MODES.find(m => m[0] === g.mode) || [])[1] || '')]),
    h('div', { class: 'cp-rc-line', onclick: () => cpAt('format') }, h('span', { class: 'cp-rc-k' }, CP.free ? 'DURÉE' : 'FORMAT'), h('span', null, fmt)),
    h('div', { class: 'cp-rc-line', onclick: () => cpAt('format') }, h('span', { class: 'cp-rc-k' }, 'CONDITIONS'), h('span', null, wx + ' · ' + co.hour + ' h' + (+co.timeMult > 1 ? ' · temps x' + co.timeMult : ''))),
    noAi ? h('div', { class: 'cp-warn' }, 'Ce tracé n\'a pas de trajectoire pour les IA : choisis « Seul en piste » ou un autre circuit.') : null,
    cpMainButton(),
    presets.length ? h('div', { class: 'cp-presets' }, h('div', { class: 'cp-rc-k' }, CP.free ? 'MES SÉANCES' : 'MES COURSES'),
      presets.map(p => h('div', { class: 'cp-pr' }, h('button', { class: 'cp-pr-b', title: 'Charger cette course', onclick: () => { CP.cfg = JSON.parse(JSON.stringify(p.cfg)); FX.play('ok'); toast('« ' + p.name + ' » : réglages chargés', true); cpGo(cpSteps().length - 1); } }, p.name),
        h('button', { class: 'cp-pr-x', title: 'Supprimer', onclick: () => safe(async () => { CP.view = await API.post('/v2/perso/preset/delete', { id: p.id }); cpRecap(); }) }, '✕')))) : null);
}

// ------------------------------------------------------------------ 1. voiture et livree
function cpStepCar(body) {
  const cat = CP.cat;
  if (CP.pick === 'liv' && CP.liv) return cpStepLivery(body);
  body.append(...carBrowser({ cat, st: CP, draw: cpDraw, on: c => c.id === CP.cfg.car, img: c => cpCarImg(c.id, c.id === CP.cfg.car && CP.cfg.skin ? CP.cfg.skin : c.skin), pick: c => safe(() => cpOpenCar(c.id)) }));
}
async function cpOpenCar(id) {
  CP.liv = await API.get('/v2/perso/car?id=' + encodeURIComponent(id));
  FX.play('select');
  if (CP.liv.liveries.length === 1) { cpPickLivery(CP.liv.liveries[0].skin); return; }
  CP.pick = 'liv'; CP.livPage = Math.max(0, 0); cpDraw();
}
function cpPickLivery(skin) {
  const changed = CP.cfg.car !== CP.liv.car;
  CP.cfg.car = CP.liv.car; CP.cfg.skin = skin; CP.pick = 'car';
  FX.play('ok');
  // a la carte : le plateau commence avec ta voiture
  if (changed && CP.cfg.grid.mode === 'mix' && !(CP.cfg.grid.list || []).length) CP.cfg.grid.list = [{ car: CP.liv.car, n: 5 }];
  // toujours au circuit : revenir a la liste des voitures faisait tourner en rond quand un circuit etait deja retenu
  CP.step = 1; cpDraw();
}
function cpStepLivery(body) {
  const L = CP.liv;
  body.append(
    h('div', { class: 'cp-tools' }, h('button', { class: 'btn ghost', onclick: () => { CP.pick = 'car'; cpDraw(); } }, '◂ Autre voiture'),
      h('div', { class: 'grow' }, h('h2', { style: { margin: 0 } }, L.name), h('div', { class: 'muted small' }, [L.brand, L.year, 'choisis ta livrée'].filter(Boolean).join(' · ')))),
    cpPaged(L.liveries, l => h('div', { class: 'cp-card liv' + (L.car === CP.cfg.car && l.skin === CP.cfg.skin ? ' sel' : ''), tabindex: 0, onclick: () => cpPickLivery(l.skin) },
      h('div', { class: 'cp-img', style: { backgroundImage: 'url("' + l.preview + '")' } }),
      h('div', { class: 'cp-ti' }, l.number ? h('b', { class: 'cp-num' }, '#' + l.number) : null, l.driver || l.team || l.name || l.skin),
      h('div', { class: 'muted small' }, [l.driver && !String(l.name || '').includes(l.team) ? l.team : '', l.name && l.name !== l.driver ? l.name : ''].filter(Boolean).join(' · ') || l.skin)),
    { key: 'livPage', w: 230, h: 150, count: n => n + ' livrée' + (n > 1 ? 's' : '') }));
}

// ------------------------------------------------------------------ 2. circuit
function cpStepTrack(body) {
  const all = CP.cat.tracks, inSite = CP.site ? all.filter(t => t.site === CP.site) : all;
  const F = { ai: t => t.ai, big: t => t.pitboxes >= 20, all: () => true };
  // compte ce qui s'affiche : des circuits, ou les versions du circuit ouvert
  const n = f => { const l = inSite.filter(f); return CP.site ? l.length : new Set(l.map(t => t.site)).size; };
  body.append(
    siteHead(CP, all, cpDraw) || h('div', { class: 'cp-tools' }, cpSearch(CP.tq, 'Rechercher un circuit (nom, pays, année)…', v => { CP.tq = v; CP.trkpage = 0; cpDraw(); cpRefocus('.cp-q'); })),
    cpChips((CP.free ? [] : [['ai', 'Avec IA', null, n(F.ai)]]).concat([['big', '20 stands et plus', null, n(F.big)], ['all', CP.site ? 'Toutes les versions' : 'Tous les circuits', null, n(F.all)]]), CP.tf, id => { CP.tf = id; CP.trkpage = CP.vpage = 0; cpDraw(); }),
    // un circuit ouvert sans version pour ce filtre : liste vide, pas un retour a tous les circuits
    sitePager({ st: CP, key: 'trkpage', tracks: inSite.filter(F[CP.tf]), q: CP.tq, free: CP.free, draw: cpDraw, on: t => t.track === CP.cfg.track && t.layout === (CP.cfg.layout || ''), pick: t => {
      CP.cfg.track = t.track; CP.cfg.layout = t.layout; CP.site = null; FX.play('ok');
      if (+CP.cfg.grid.opponents > cpMaxOpp()) CP.cfg.grid.opponents = cpMaxOpp();
      CP.step = 2; cpDraw();
    } }));
}

// ------------------------------------------------------------------ 3. adversaires
function cpStepGrid(body) {
  const g = CP.cfg.grid, max = cpMaxOpp();
  const car = cpCar();
  const grp = car ? (CP.cat.groups.find(x => x.id === car.group) || {}) : {};
  const desc = { solo: 'Toi seul sur la piste : essais, réglages, chrono.', same: 'Tout le plateau sur ta voiture, chacun avec une autre livrée.', group: 'Des voitures de la même catégorie que la tienne' + (grp.label ? ' (' + grp.label + ', ' + grp.cars + ' modèles)' : '') + ', livrées variées.' };
  const top = h('div', { class: 'cp-panel' },
    cpField('Adversaires', seg(CP.champ ? CP_MODES.slice(1) : CP_MODES, g.mode, v => { g.mode = v; if (v === 'mix' && !(g.list || []).length && CP.cfg.car) g.list = [{ car: CP.cfg.car, n: 5 }]; cpDraw(); })),
    g.mode === 'mix' ? null : h('div', { class: 'muted' }, desc[g.mode]));
  body.append(top);
  if (g.mode === 'solo') { body.append(h('div', { class: 'cp-panel' }, h('div', { class: 'muted' }, 'Aucune IA. Pour rouler sans course du tout, choisis « Sans course » à l\'étape Format, ou passe en Course libre.'), h('button', { class: 'btn mt', onclick: () => go('#/course-libre') }, 'Course libre ▸'))); return; }
  const levels = h('div', { class: 'cp-panel cp-cols' + (g.mode === 'mix' ? ' three' : '') },
    g.mode !== 'mix' ? cpField('Nombre d\'adversaires', slider(0, Math.max(1, max), Math.min(+g.opponents || 0, Math.max(1, max)), v => { g.opponents = v; cpRecap(); }, v => +v ? String(v) : 'Aucun'), cpTrack() ? 'Au plus ' + max + ' : ' + (cpTrack().pitboxes || 0) + ' stands sur ce tracé.' : 'Le circuit limite le plateau à son nombre de stands.') : null,
    cpField('Niveau des IA', slider(40, 110, +g.difficulty || 92, v => { g.difficulty = v; }, diffLabel)),
    cpField('Écart de niveau entre IA', slider(0, 15, +g.spread || 0, v => { g.spread = v; }, v => v + (v <= 2 ? ' · serré' : v >= 9 ? ' · large' : ''))),
    cpField('Agressivité des IA', slider(0, 100, +g.aggression || 0, v => { g.aggression = v; }, v => v + ' %')));
  body.append(levels);
  if (g.mode === 'mix') body.append(cpMix());
}
// Plateau a la carte, commun a Course perso et au multijoueur : liste des voitures a gauche, plateau compose a droite.
// o : { cat, st (recherche, categorie, pages), g: { list: [{ car, n }] }, max, full (message quand c'est plein), title, draw, tools, wide (largeur mini d'une ligne du plateau) }
function carMix(o) {
  const g = o.g, st = o.st, cat = o.cat, max = o.max; g.list = g.list || [];
  const total = () => g.list.reduce((a, x) => a + (+x.n || 0), 0);
  const list = carSort(mixCars(cat, st), st.mixYear ? 'year' : st.mixBrand ? 'brand' : '');
  const add = (id, d) => {
    let it = g.list.find(x => x.car === id);
    if (d > 0 && total() >= max) { FX.play('error'); toast(o.full); return; }
    if (!it) { if (d < 0) return; it = { car: id, n: 0 }; g.list.push(it); }
    it.n = Math.max(0, (+it.n || 0) + d);
    if (!it.n) g.list = g.list.filter(x => x !== it);
    FX.play('select'); o.draw();
  };
  const left = h('div', { class: 'cp-panel cp-mixl' },
    h('div', { class: 'cp-tools' }, cpSearch(st.mq, 'Ajouter une voiture…', v => { st.mq = v; st.mpage = 0; o.draw(); cpRefocus('.cp-mixl .cp-q'); })),
    mixPicks(cat, st, o.draw),
    cpPaged(list, c => h('div', { class: 'cp-mrow' }, h('i', { class: 'cdot', style: { background: (cat.families.find(x => x.id === c.fam) || {}).color } }),
      h('span', { class: 'grow', title: carName(c) }, carName(c), h('span', { class: 'muted small' }, ' · ' + (c.years.length ? c.years[0] + ' · ' : '') + carLiv(c))), h('button', { class: 'cp-plus', onclick: () => add(c.id, 1) }, '+')),
    { state: st, key: 'mpage', w: 360, h: 40, cls: 'rows', count: carCount }));
  const right = h('div', { class: 'cp-panel cp-mixr' },
    h('div', { class: 'row' }, h('h3', { class: 'grow', style: { margin: 0 } }, o.title), h('b', null, total() + ' / ' + max)),
    o.tools || null,
    g.list.length ? cpPaged(g.list, it => { const c = cat.cars.find(x => x.id === it.car) || { name: it.car };
      return h('div', { class: 'cp-mrow' }, h('span', { class: 'grow' }, carName(c)), h('button', { class: 'cp-plus', onclick: () => add(it.car, -1) }, '−'), h('b', { class: 'cp-n' }, String(it.n)), h('button', { class: 'cp-plus', onclick: () => add(it.car, 1) }, '+')); },
    { state: st, key: 'mrpage', w: o.wide || 340, h: 40, cls: 'rows' }) : h('div', { class: 'muted mt' }, 'Ajoute des voitures avec « + » dans la liste de gauche.'));
  return h('div', { class: 'cp-mix' }, left, right);
}
function cpMix() {
  const max = cpMaxOpp();
  return carMix({ cat: CP.cat, st: CP, g: CP.cfg.grid, max, full: 'Plateau complet : ' + max + ' adversaires au plus sur ce tracé', title: 'TON PLATEAU', draw: cpDraw });
}

// ------------------------------------------------------------------ 4. format et conditions
function cpStepFormat(body) {
  const se = CP.cfg.sessions, co = CP.cfg.conditions;
  const up = () => cpRecap();
  const race = h('div');
  const drawRace = () => race.replaceChildren(se.raceMode === 'none' ? '' : se.raceMode === 'time'
    ? cpField('Durée de la course', seg([[10, '10 min'], [20, '20 min'], [30, '30 min'], [45, '45 min'], [60, '1 h'], [90, '1 h 30'], [120, '2 h'], [180, '3 h']], se.minutes, v => { se.minutes = +v; up(); }))
    : cpField('Nombre de tours', slider(1, 100, +se.laps || 10, v => { se.laps = v; up(); })));
  drawRace();
  const solo = cpSolo();
  body.append(
    CP.free ? h('div', { class: 'cp-panel cp-cols' },
      h('h3', { class: 'cp-span' }, 'DURÉE'),
      cpField('Temps en piste', seg([[0, 'Sans limite'], [15, '15 min'], [30, '30 min'], [60, '1 h'], [120, '2 h']], se.practice, v => { se.practice = +v; up(); }), 'Tu pars des stands et tu t\'arrêtes quand tu veux.'))
    : h('div', { class: 'cp-panel cp-cols' },
      h('h3', { class: 'cp-span' }, 'SÉANCES'),
      cpField('Essais libres', seg([[0, 'Non'], [10, '10 min'], [20, '20 min'], [30, '30 min'], [60, '1 h']], se.practice, v => { se.practice = +v; up(); })),
      solo ? null : cpField('Qualifications', seg([[0, 'Non'], [10, '10 min'], [15, '15 min'], [20, '20 min'], [30, '30 min'], ['q3', 'Q1 Q2 Q3'], ['custom', 'Au choix']], se.quali, v => { se.quali = +v || (v === 'q3' || v === 'custom' ? v : 0); up(); cpDraw(); }), 'Q1 Q2 Q3 : les derniers sont éliminés à la fin de Q1 puis de Q2.'),
      !solo && se.quali === 'custom' ? cpField('Durées (min)', phasesField(se, ['q1', 'q2', 'q3'], up)) : null,
      cpField('Course', seg([['laps', 'En tours'], ['time', 'En temps']].concat(solo ? [['none', 'Sans course']] : []), se.raceMode, v => { se.raceMode = v; if (v === 'none' && !se.practice) { se.practice = 30; cpDraw(); return; } drawRace(); up(); })),
      race,
      solo || se.quali || se.practice ? null : cpField('Ta place au départ', selectEl([['quali', 'Au hasard des IA (AC)'], ['1', 'Pole position'], ['last', 'Dernier'], ['random', 'Tirée au sort']].concat([2, 3, 5, 10, 15, 20].map(x => [String(x), 'P' + x])), se.start || 'quali', v => { se.start = v; }))),
    h('div', { class: 'cp-panel cp-cols' },
      h('h3', { class: 'cp-span' }, 'CONDITIONS'),
      cpField('Météo', seg(CP_WX, co.weather, v => { co.weather = v; up(); }), 'Réaliste : tirée au sort selon le climat du circuit.'),
      cpField('Heure en arrivant en piste', selectEl([6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22].map(x => [x, x + ' h']), co.hour, v => { co.hour = +v; up(); }), CP.free ? '' : 'La première séance commence à cette heure.'),
      cpField('Vitesse du temps', seg([[1, 'Réelle'], [2, 'x2'], [4, 'x4'], [8, 'x8'], [16, 'x16'], [24, 'x24']], co.timeMult, v => { co.timeMult = +v; up(); }), 'Accélère le passage du jour à la nuit.'),
      cpField('Température de l\'air', seg([['auto', 'Auto'], [8, '8 °C'], [15, '15 °C'], [22, '22 °C'], [28, '28 °C'], [35, '35 °C']], co.ambient, v => { co.ambient = v === 'auto' ? 'auto' : +v; })),
      cpField('État de la piste', seg([['auto', 'Auto'], ['dusty', 'Sale'], ['green', 'Verte'], ['fast', 'Rapide'], ['optimum', 'Optimale']], co.trackState, v => { co.trackState = v; }))));
}

// ------------------------------------------------------------------ 5. regles et aides
const cpGroupe = () => (CP.cat.cars.find(c => c.id === CP.cfg.car) || {}).group;
function cpStepRules(body) {
  const a = CP.cfg.assists, r = CP.cfg.rules;
  const set = (k, v) => { a[k] = v; };
  body.append(h('div', { class: 'cp-two' },
    h('div', { class: 'cp-panel cp-cols' },
      h('h3', { class: 'cp-span' }, 'RÈGLES'),
      cpField('Dégâts', slider(0, 100, +a.DAMAGE || 0, v => set('DAMAGE', v), v => v + ' %')),
      cpField('Usure des pneus', seg([[0, 'Aucune'], [1, 'Normale'], [2, 'x2'], [3, 'x3']], a.TYRE_WEAR, v => set('TYRE_WEAR', +v))),
      cpField('Consommation', seg([[0, 'Aucune'], [1, 'Normale'], [2, 'x2'], [3, 'x3']], a.FUEL_RATE, v => set('FUEL_RATE', +v))),
      CP.free ? null : cpField('Aspiration', seg([[0, 'Aucune'], [1, 'Normale'], [2, 'x2'], [3, 'x3']], a.SLIPSTREAM, v => set('SLIPSTREAM', +v))),
      CP.free ? null : cpField('Faux départ', seg([[0, 'Pas de pénalité'], [1, 'Retour au stand'], [2, 'Drive-through']], r.jumpStart, v => { r.jumpStart = +v; })),
      h('div', { class: 'cp-span cp-checks' },
        cpCheck('Pénalités (limites de piste, contacts)', r.penalties !== false, v => { r.penalties = v; }),
        CP.free ? null : cpCheck('Voiture de sécurité virtuelle si la piste est bloquée', r.vsc !== false, v => { r.vsc = v; }),
        CP.free || cpGroupe() !== 'f1' ? null : cpCheck('Seulement les pneus autorisés au Grand Prix', r.gommesGP !== false, v => { r.gommesGP = v; }),
        cpCheck('Couvertures chauffantes', !!+a.TYRE_BLANKETS, v => set('TYRE_BLANKETS', v ? 1 : 0)),
        cpCheck('Dégâts visibles sur la carrosserie', !!+a.VISUALDAMAGE, v => set('VISUALDAMAGE', v ? 1 : 0)))),
    h('div', { class: 'cp-panel cp-cols' },
      h('h3', { class: 'cp-span' }, 'AIDES AU PILOTAGE'),
      cpField('ABS', seg([[0, 'Non'], [1, 'Comme la voiture'], [2, 'Oui']], a.ABS, v => set('ABS', +v))),
      cpField('Antipatinage', seg([[0, 'Non'], [1, 'Comme la voiture'], [2, 'Oui']], a.TRACTION_CONTROL, v => set('TRACTION_CONTROL', +v))),
      cpField('Contrôle de stabilité', slider(0, 100, +a.STABILITY_CONTROL || 0, v => set('STABILITY_CONTROL', v), v => v + ' %')),
      h('div', { class: 'cp-span cp-checks' },
        cpCheck('Embrayage automatique', !!+a.AUTO_CLUTCH, v => set('AUTO_CLUTCH', v ? 1 : 0)),
        cpCheck('Boîte automatique', !!+a.AUTO_SHIFTER, v => set('AUTO_SHIFTER', v ? 1 : 0)),
        cpCheck('Talon-pointe automatique', !!+a.AUTO_BLIP, v => set('AUTO_BLIP', v ? 1 : 0)),
        cpCheck('Freinage automatique', !!+a.AUTO_BRAKE, v => set('AUTO_BRAKE', v ? 1 : 0)),
        cpCheck('Trajectoire idéale', !!+a.IDEAL_LINE, v => set('IDEAL_LINE', v ? 1 : 0))))),
  CP.champ ? '' : h('div', { class: 'cp-panel cp-save' },
    h('div', { class: 'grow' }, h('h3', { style: { margin: 0 } }, CP.free ? 'ENREGISTRER CETTE SÉANCE' : 'ENREGISTRER CETTE COURSE'), h('div', { class: 'muted small' }, CP.free ? 'Voiture, circuit, météo et aides : tu la retrouves ensuite dans « Mes séances ».' : 'Voiture, circuit, plateau, format et règles : tu la relances ensuite en un clic depuis « Mes courses ».')),
    h('input', { type: 'text', maxlength: 50, value: CP.saveName, placeholder: 'Nom (ex. GT3 à Spa de nuit)', oninput: e => { CP.saveName = e.target.value; } }),
    h('button', { class: 'btn', onclick: () => safe(async () => { CP.view = await API.post('/v2/perso/preset', { name: CP.saveName, cfg: CP.cfg }); FX.play('ok'); toast(CP.free ? 'Séance enregistrée' : 'Course enregistrée', true); CP.saveName = ''; cpDraw(); }) }, 'Enregistrer')));
}

// ------------------------------------------------------------------ lancement et suivi
async function cpLaunch() {
  const t = cpTrack(), car = cpCar();
  await cpAttente(() => API.post('/v2/perso/launch', CP.cfg), (car ? car.name : '') + (t ? ' à ' + t.name : '') + ' · ' + (cpSolo() ? 'seul en piste' : cpGridSize() + ' voitures') + '. ', CP.free);
}
// ecran d'attente pendant la preparation, puis suivi de la course (Course perso, defis, championnat sur mesure)
async function cpAttente(lancer, texte, free) {
  document.querySelectorAll('.overlay').forEach(o => o.remove());
  const wait = h('div', { class: 'overlay' }, h('div', { class: 'modal' }, h('div', { class: 'lights on' }, h('i'), h('i'), h('i'), h('i'), h('i')),
    h('h2', null, free ? 'Préparation de la piste…' : 'Préparation de la course…'), h('div', { class: 'muted mt' }, (texte || '') + 'Le jeu se lance dès que Steam est prêt.')));
  document.body.append(wait);
  FX.play('launch'); FX.setScene('loading');
  try { await lancer(); } finally { wait.remove(); }
  cpOverlay();
}
function cpOverlay() {
  if (POLL) { clearInterval(POLL); POLL = null; }
  document.querySelectorAll('.overlay').forEach(o => o.remove());
  const m = h('div', { class: 'modal cp-modal' });
  const ov = h('div', { class: 'overlay' }, h('div', { class: 'modal-wrap' }, overlayCloseBtn(() => { close(); toast('Course gardée en attente : elle revient quand tu rouvres cette page', true); }), m));
  document.body.append(ov);
  let last = null, fini = null, vu = null;
  function close() { FX.setRace(false); if (POLL) clearInterval(POLL); POLL = null; POLL_HASH = null; ov.remove(); FX.setScene('grand_prix'); }
  async function act(p, again) {
    await safe(async () => {
      const ev = (vu || {}).event || {}, v = await API.post('/v2/perso/' + p, {});
      close();
      if (ev.defi || ev.champ) return apresSerie(ev, p, again, v.bilan);
      CP.view = v;
      if (again) await cpLaunch(); else { cpDraw(); if (p === 'finish') { checkTrophies(); finPerso(fini); } }
    });
  }
  // defi ou championnat : retour a sa page, avec la medaille ou le classement
  async function apresSerie(ev, p, again, bilan) {
    if (again) return ev.defi ? defiLance(ev.defi) : smLance(ev.champ);
    const page = ev.defi ? '#/defis' : smUrl(ev.champ);
    if (location.hash !== page) go(page); else await (ev.defi ? renderDefis() : renderSurMesureHub(ev.champ, true));
    if (p !== 'finish') return;
    checkTrophies();
    if (ev.defi) finDefi(bilan); else if (bilan) finSurMesure(fini, bilan); else toast('Course sans résultat : la manche reste à courir');
  }
  async function tick() {
    let st; try { st = await API.get('/v2/perso/event'); } catch (e) { return; }
    if (st.status === 'none') { close(); return; }
    vu = st;
    FX.setRace(st.status === 'running');
    const seen = st.status + (st.note || '');
    if (seen === last) return;
    if (st.status === 'finished') { FX.play('result'); const me = ((st.results || {}).rows || []).find(r => r.isPlayer); FX.setScene(me && st.results.kind === 'race' && !me.dnf && me.pos <= 3 ? 'podium_premium' : 'podium'); }
    last = seen;
    if (st.status === 'finished') fini = st;
    const ev = st.event, res = st.results;
    const kindTxt = res ? ({ race: 'Classement de la course', quali: 'Qualifications', practice: 'Meilleurs tours' })[res.kind] : '';
    m.replaceChildren(...[
      h('div', { class: 'row' }, h('div', { class: 'grow' }, h('div', { class: 'rnd red h' }, ev.title || 'Course perso'), h('h2', null, (st.status !== 'running' && st.note) || (ev.free && CP_FREE_STATUS[st.status]) || CP_STATUS[st.status] || st.status)),
        h('span', { class: 'muted small' }, [ev.carName, ev.entries.length + ' voiture' + (ev.entries.length > 1 ? 's' : ''), ev.weatherLabel, ev.ambient != null ? ev.ambient + ' °C' : ''].filter(Boolean).join(' · '))),
      st.status === 'waiting' || st.status === 'running' ? h('div', { class: 'lights' + (st.status === 'running' ? ' go' : ' on') }, h('i'), h('i'), h('i'), h('i'), h('i')) : null,
      res ? h('div', { class: 'mt' }, h('h3', null, kindTxt.toUpperCase()), cpTable(res)) : null,
      st.status === 'finished' ? momentsCard(ev.launchedAt) : null,
      st.status === 'finished' ? lostTimeCard(ev.launchedAt) : null,
      h('div', { class: 'row mt sticky-act' },
        st.status === 'finished' ? h('button', { class: 'btn pri big', onclick: () => act('finish') }, 'Terminer ▸') : null,
        st.status !== 'running' && (ev.defi || (ev.champ ? st.status !== 'finished' : CP && !!ev.free === CP.free)) ? h('button', { class: 'btn', onclick: () => act('finish', true) }, ev.free ? (st.status === 'finished' || st.status === 'closed' ? 'Reprendre la piste' : 'Relancer') : 'Relancer la même course') : null,
        st.status !== 'running' && st.status !== 'finished' ? h('button', { class: 'btn ghost', onclick: () => act('cancel') }, ev.free ? (st.status === 'closed' ? 'Fermer' : 'Annuler') : 'Annuler la course') : null)].filter(Boolean));
  }
  tick(); POLL = setInterval(tick, 2500); POLL_HASH = location.hash;
}
// fin d'une course perso : podium, moments forts, virage a travailler
function finPerso(st) {
  const res = st && st.results;
  if (!res || res.kind !== 'race' || res.rows.length < 3) return;
  const me = res.rows.find(r => r.isPlayer);
  finDeCourse({ title: st.event.title || 'Course perso', since: st.event.launchedAt, podium: res.rows.filter(r => !r.dnf).slice(0, 3).map(r => ({ name: r.name, team: r.car, me: r.isPlayer })), me: me ? { pos: me.pos, dnf: me.dnf, of: res.rows.length } : null });
}
function cpTable(res) {
  const race = res.kind === 'race';
  const rows = res.rows.slice(0, 12);
  const me = res.rows.find(r => r.isPlayer);
  if (me && !rows.includes(me)) rows.push(me);
  return h('table', { class: 'tb' },
    h('tr', null, h('th', null, 'Pos'), h('th', null, 'Pilote'), h('th', null, 'Voiture'), race ? h('th', null, 'Tours') : null, race ? h('th', null, 'Écart') : null, h('th', null, 'Meilleur tour')),
    rows.map(r => h('tr', { class: r.isPlayer ? 'me' : '' }, h('td', { class: 'pos' }, race && r.dnf ? 'AB' : String(r.pos)), h('td', null, h('b', null, r.name || '')), h('td', { class: 'muted' }, r.car || ''),
      race ? h('td', null, String(r.laps || 0)) : null, race ? h('td', null, r.gap || '', r.penalty ? h('span', { class: 'badge red', style: { marginLeft: '6px' }, title: 'Pénalité ajoutée au temps final' }, '+' + r.penalty + ' s') : null) : null, h('td', null, r.best || ''))));
}
// touche P : ouvre la course perso depuis n'importe quel menu
window.addEventListener('keydown', e => {
  const t = document.activeElement || {};
  if ((e.key !== 'p' && e.key !== 'P') || e.ctrlKey || e.metaKey || e.altKey || (t.matches && t.matches('input, textarea, select')) || document.querySelector('.overlay')) return;
  if (!location.hash.startsWith('#/course-perso')) { e.preventDefault(); FX.play('select'); go('#/course-perso'); }
});
