'use strict';
/* AC F1 Edition — écran principal façon menu de jeu F1 : une page par catégorie (F1, F2, F3, F4, IndyCar, Super Formula,
   Formula E, F1 classiques, Endurance, GT), barre des catégories (LB / RB, Q / E), barre des touches, paddock (prochaine course
   et classement), tuiles des modes. Ajoute aussi l'endurance, le GT, la carrière multi-catégories, la bibliothèque et les stats.
   S'appuie sur les outils de app.js (h, view, crumbs, go, API, safe, toast, FX, PAD, icon, flag…). */

// liste de secours (la vraie vient du moteur : /api/v2/categories, avec ce qui est installe)
let CATS = [
  { id: 'f1', name: 'Formule 1', short: 'F1', color: '#e10600', modes: [] }, { id: 'f2', name: 'Formule 2', short: 'F2', color: '#0090d0', modes: [] },
  { id: 'f3', name: 'Formule 3', short: 'F3', color: '#7a5cff', modes: [] }, { id: 'f4', name: 'Formule 4', short: 'F4', color: '#ff7a00', modes: [] },
  { id: 'indy', name: 'IndyCar', short: 'IndyCar', color: '#d4af37', modes: [] }, { id: 'sf', name: 'Super Formula', short: 'SF', color: '#ff2d55', modes: [] },
  { id: 'fe', name: 'Formula E', short: 'FE', color: '#00c389', modes: [] }, { id: 'classic', name: 'F1 classiques', short: 'Classiques', color: '#c9a86a', modes: [] },
  { id: 'endurance', name: 'Endurance', short: 'WEC', color: '#0a7cff', modes: [] }, { id: 'gt', name: 'GT', short: 'GT', color: '#f39200', modes: [] },
];
let CATS_AT = 0;
const ECLS = { HYPERCAR: { label: 'Hypercar', color: '#e4002b' }, LMP2: { label: 'LMP2', color: '#0072ce' }, LMP3: { label: 'LMP3', color: '#8e44ad' }, GT3: { label: 'GT3', color: '#f39200' } };
const ENDU_STATUS = { waiting: 'Content Manager ouvre la course…', running: 'Course en cours dans Assetto Corsa', finished: 'Course terminée : résultats prêts', closed: 'Jeu fermé sans résultat de course', notStarted: 'Le jeu n\'a pas démarré' };
const LEVEL_CAT = { F1: 'f1', F1X: 'f1', F2: 'f2', F3: 'f3', F4: 'f4', INDY: 'indy', SF: 'sf', FE: 'fe', CLASSIC: 'classic' };
const CAT_LEVEL = { f1: 'F1', f2: 'F2', f3: 'F3', f4: 'F4', indy: 'INDY', sf: 'SF', fe: 'FE', classic: 'CLASSIC' };
const TAB_NAME = { F1: 'Formule 1', WEC: 'Endurance', Classiques: 'Classiques', SF: 'Super Formula', FE: 'Formula E' };
let ENDU = null;        // contenu endurance (classes, voitures, calendriers, circuits)
let ENDU_SAVES = null;  // parties d'endurance et de GT
let CAREER_CAT = null;  // categorie ou l'on a lance « Carrière pilote » (parcours, voitures et carrieres de cette categorie)

const catById = id => CATS.find(c => c.id === id) || CATS[0];
// onglets de l'accueil : seulement les categories affichees (Catégories > Afficher / Masquer)
function tabCats() { const t = CATS.filter(c => c.enabled !== false); return t.length ? t : CATS; }
const catColor = id => catById(id).color;
function homeCat() { const T = tabCats(); try { const c = localStorage.getItem('f1e_cat'); return T.some(x => x.id === c) ? c : T[0].id; } catch (e) { return T[0].id; } }
function setHomeCat(id) { try { localStorage.setItem('f1e_cat', id); } catch (e) { /* */ } }
async function catList(force) {
  if (force || !CATS_AT || Date.now() - CATS_AT > 20000) { try { CATS = await API.get('/v2/categories'); CATS_AT = Date.now(); } catch (e) { /* liste de secours */ } }
  return CATS;
}
async function enduContent(force) { if (!ENDU || force) ENDU = await API.get('/v2/endurance/content'); return ENDU; }
async function enduSaves(cat) { ENDU_SAVES = await API.get('/v2/endurance/saves' + (cat ? '?cat=' + cat : '')); return ENDU_SAVES; }
const clsBadge = c => h('span', { class: 'ecls', style: { '--c': (ECLS[c] || {}).color || '#555' } }, (ECLS[c] || {}).label || c);
// titre d'un championnat impose (Championnat · Formule 2)
function presetTitle(level) { return catById(LEVEL_CAT[level] || 'f1').name; }

// couleur du menu le temps d'une categorie (sans toucher a la couleur d'ecurie retenue pour les parties)
function catTheme(hex) {
  let keep = null; try { keep = localStorage.getItem('f1e_theme'); } catch (e) { /* */ }
  teamTheme(hex);
  try { if (keep) localStorage.setItem('f1e_theme', keep); else localStorage.removeItem('f1e_theme'); } catch (e) { /* */ }
  document.body.style.setProperty('--cat', hex);
}

// ------------------------------------------------------------------ barre du haut : onglets des categories
function drawCats(cur) {
  const nav = $('#cats'); if (!nav) return;
  const pick = id => { if (id === homeCat() && (location.hash || '#/') === '#/') return; setHomeCat(id); FX.play('tab'); if ((location.hash || '#/') !== '#/') go('#/'); else renderHome(); };
  const T = tabCats();
  const i = Math.max(0, T.findIndex(c => c.id === cur));
  nav.replaceChildren(
    h('button', { class: 'bump', title: 'Catégorie précédente (Q ou LB)', onclick: () => pick(T[(i + T.length - 1) % T.length].id) }, 'LB'),
    h('div', { class: 'catscroll' }, T.map(c => h('button', { class: 'cattop' + (c.id === cur ? ' on' : '') + (c.available === false ? ' off' : ''), style: { '--cc': c.color },
      title: c.name + (c.available === false ? ' · contenu à installer' : ''), onclick: () => pick(c.id) }, h('i', { class: 'n' }), h('span', { class: 'nl' }, TAB_NAME[c.short] || c.short), h('span', { class: 'ns' }, c.short)))),
    h('button', { class: 'bump', title: 'Catégorie suivante (E ou RB)', onclick: () => pick(T[(i + 1) % T.length].id) }, 'RB'));
  fitCats(nav);
  const on = nav.querySelector('.cattop.on'); if (on) on.scrollIntoView({ block: 'nearest', inline: 'center' });
}
// toutes les categories doivent tenir dans la barre : on resserre par paliers (boutons du haut en icones,
// onglets plus serres, puis noms courts) jusqu'a ce que rien ne soit cache
const CAT_FIT = ['ct1', 'ct2', 'ct3'];
function fitCats(nav) {
  const sc = nav && nav.querySelector('.catscroll'); if (!sc) return;
  const b = document.body;
  b.classList.remove(...CAT_FIT);
  for (const k of CAT_FIT) { if (sc.scrollWidth <= sc.clientWidth + 1) break; b.classList.add(k); }
}
if (document.fonts) document.fonts.ready.then(() => fitCats($('#cats')));
window.addEventListener('resize', () => { clearTimeout(fitCats.t); fitCats.t = setTimeout(() => fitCats($('#cats')), 250); });
function stepCat(d) {
  const T = tabCats();
  const i = T.findIndex(c => c.id === homeCat());
  setHomeCat(T[(i + d + T.length) % T.length].id); FX.play('tab'); renderHome();
}
// gachettes LB / RB de la manette : categorie sur l'ecran principal (ailleurs : onglets de la page)
function TAB_HOOK(d) { if ((location.hash || '#/') !== '#/') return false; stepCat(d); return true; }
// Q / E au clavier sur l'ecran principal
window.addEventListener('keydown', e => {
  if ((location.hash || '#/') !== '#/' || document.querySelector('.overlay')) return;
  const t = document.activeElement || {};
  if (t.matches && t.matches('input, textarea, select')) return;
  if (e.key !== 'q' && e.key !== 'e' && e.key !== 'a') return;
  e.preventDefault(); stepCat(e.key === 'e' ? 1 : -1);
});
// Echap : retour (quand aucune fenetre n'est ouverte)
window.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || document.querySelector('.overlay')) return;
  const t = document.activeElement || {};
  if (t.matches && t.matches('input, textarea')) { t.blur(); return; }
  goBack();
});

// ------------------------------------------------------------------ barre des touches (manette ou clavier) et musique
function hintsUi() {
  const el = $('#hints'); if (!el) return;
  const pad = (() => { try { return PAD.pads().length > 0; } catch (e) { return false; } })();
  const home = (location.hash || '#/') === '#/';
  const tabs = !home && document.querySelector('#view .tab');
  const k = (keys, label, cls) => h('span', { class: 'hint' }, keys.map(x => h('span', { class: 'kb' + (cls ? ' ' + cls : '') + (x.length > 2 ? ' wide' : '') }, x)), label);
  const out = pad
    ? [k(['A'], 'Sélectionner'), home ? null : k(['B'], 'Retour'), home ? k(['LB', 'RB'], 'Catégorie', 'r') : tabs ? k(['LB', 'RB'], 'Onglet', 'r') : null, k(['Y'], 'Showroom'), k(['≡'], 'Menu')]
    : [k(['↑↓←→'], 'Naviguer'), k(['Entrée'], 'Sélectionner'), home ? null : k(['Échap'], 'Retour'), home ? k(['Q', 'E'], 'Catégorie', 'r') : null, k(['M'], 'Menu')];
  el.replaceChildren(...out.filter(Boolean));
}
window.addEventListener('gamepadconnected', hintsUi); window.addEventListener('gamepaddisconnected', hintsUi);
const SCENE_NAMES = { main_theme: 'Thème principal', main_menu: 'Menu', career: 'Carrière', career_lobby: 'Carrière', grand_prix: 'Grand Prix', time_trial: 'Contre-la-montre', customization: 'Personnalisation',
  options: 'Réglages', showroom: 'Showroom', loading: 'Chargement', podium: 'Podium', podium_premium: 'Podium' };
function musicUi(name) {
  const el = $('#musicst'); if (!el) return;
  const on = !!FX.musicWanted;
  el.classList.toggle('on', on);
  const sc = name || FX.scene || document.body.dataset.scene;
  $('#musictxt').textContent = on ? 'Musique · ' + (SCENE_NAMES[sc] || 'Menu') : 'Musique coupée';
}
(() => { const set = FX.setScene; FX.setScene = function (n) { const r = set.apply(FX, arguments); try { musicUi(n); } catch (e) { /* */ } return r; }; })();

// ------------------------------------------------------------------ modes de chaque categorie
const LADDER = [['f4', 'F4'], ['f3', 'F3'], ['f2', 'F2'], ['f1', 'F1']];
// echelle affichee sur la tuile Carriere pilote, propre a chaque categorie
function careerLadder(c) {
  if (c.id === 'endurance') return [['LMP3', 'LMP3'], ['GT3', 'GT3'], ['LMP2', 'LMP2'], ['HYPERCAR', 'Hypercar']].map(([k, l]) => ({ l, color: ECLS[k].color, on: false }));
  if (c.id === 'gt') return [{ l: 'GT3', color: ECLS.GT3.color, on: true }, { l: 'Sprints', color: ECLS.GT3.color }, { l: '24 H de Spa', color: ECLS.GT3.color }];
  if (['f1', 'f2', 'f3', 'f4'].includes(c.id)) return LADDER.slice(LADDER.findIndex(x => x[0] === c.id)).map(([id, l]) => ({ l, color: catColor(id), on: id === c.id }));
  return [{ l: c.short, color: c.color, on: true }];
}
const enduBase = c => c.id === 'gt' ? '#/gt' : '#/endurance';
const MODES = {
  career: { ic: 'career', t: () => 'Carrière pilote', tag: c => 'CARRIÈRE ' + (TAB_NAME[c.short] || c.short).toUpperCase(), href: c => c.engine === 'legacy' ? '#/carriere/' + c.id : enduBase(c) + '/carriere',
    d: c => c.id === 'endurance' ? 'Ton pilote débute en LMP3 ou en GT3. Les bonnes saisons t\'ouvrent la LMP2, puis l\'Hypercar et la victoire au Mans.'
      : c.id === 'gt' ? 'Une saison de GT3 après l\'autre : sprints, 3 heures et 24 Heures de Spa. Tes résultats t\'ouvrent les meilleures écuries.'
      : ['f2', 'f3', 'f4'].includes(c.id) ? 'Tu démarres en ' + c.name + ' : reste-y, ou monte saison après saison jusqu\'à la F1.'
      : c.id === 'f1' ? 'Ton pilote, ton écurie, saison après saison. Les bonnes saisons t\'ouvrent les meilleures places.'
      : 'Plusieurs saisons de ' + c.name + ' avec ton pilote : tes résultats décident de ton écurie suivante.' },
  myteam: { ic: 'team', t: () => 'Mon écurie', d: () => 'Crée ton équipe, recrute tes pilotes, développe la voiture', href: () => '#/ecurie' },
  championship: { ic: 'champ', t: () => 'Championnat', d: c => c.id === 'f1' ? 'Une saison complète, l\'année de ton choix' : 'Une saison complète avec son calendrier et ses règles', href: c => '#/championnat/' + c.id },
  quick: { ic: 'flag', t: c => c.id === 'f1' ? 'Grand Prix' : 'Course rapide', d: () => 'Un week-end ou une course, tout de suite', href: c => '#/rapide/' + c.id },
  timetrial: { ic: 'clock', t: () => 'Contre-la-montre', d: () => 'Bats ton fantôme et tes records', href: () => '#/contre-la-montre' },
  multi: { ic: 'multi', t: () => 'Multijoueur', d: () => 'En direct avec un ami, ou une carrière à deux', href: () => '#/multi' },
  'endu-champ': { ic: 'champ', t: c => c.id === 'gt' ? 'Championnat GT' : 'Championnat du monde', d: c => c.id === 'gt' ? 'Sprints et 24 Heures de Spa, en GT3' : 'Toutes les classes ensemble, points dans la tienne', href: c => enduBase(c) + '/nouvelle/championship' },
  'endu-quick': { ic: 'flag', t: c => c.id === 'gt' ? 'Course GT' : 'Course d\'endurance', d: () => 'Un circuit, de 20 minutes à 24 heures accélérées', href: c => enduBase(c) + '/nouvelle/quick' },
  saves: { ic: 'saves', t: () => 'Mes parties', d: () => 'Reprendre une course ou un championnat', href: c => enduBase(c) + '/parties' },
};
// l'accueil se lit en deux lignes : les tuiles de la categorie choisie (et la Course perso, ouverte a toutes les voitures), puis les raccourcis communs
const HOME_COMMON = ['timetrial', 'multi', 'saves'];
const HOME_LINKS = [['clock', 'Contre-la-montre', '#/contre-la-montre'], ['multi', 'Multijoueur', '#/multi'], ['saves', 'Mes parties', '#/parties'], ['car', 'Showroom', '#/showroom'], ['driver', 'Mon pilote', '#/pilote'], ['settings', 'Réglages', '#/reglages']];
function persoTile(i) {
  return h('div', { class: 'mtile perso', style: { animationDelay: (0.04 * i + 0.05) + 's' }, onclick: () => { FX.play('select'); go('#/course-perso'); } },
    h('span', { class: 'tag' }, 'TOUTES VOITURES'), h('span', { class: 'ic' }, icon('perso', 40)),
    h('div', { class: 'tt' }, 'Course perso'), h('div', { class: 'dd' }, 'N\'importe quelle voiture, n\'importe quel circuit, tes règles'));
}

function modeTile(c, key, i) {
  const M = MODES[key];
  const big = key === 'career';
  const off = c.available === false && key !== 'multi' && key !== 'saves' && (key !== 'career' || c.id !== 'f1');
  return h('div', { class: 'mtile' + (big ? ' big' : '') + (off ? ' off' : ''), style: { animationDelay: (0.04 * i + 0.05) + 's' },
    onclick: () => { if (off) { FX.play('error'); toast('Installe d\'abord une voiture de ' + c.name + ' (Menu › À installer).'); return; } FX.play('select'); go(M.href(c)); } },
    M.tag ? h('span', { class: 'tag' }, typeof M.tag === 'function' ? M.tag(c) : M.tag) : null,
    h('span', { class: 'ic' }, icon(M.ic, big ? 40 : 32)),
    h('div', { class: 'tt' }, M.t(c)),
    h('div', { class: 'dd' }, M.d(c)),
    big ? h('div', { class: 'ladder' }, careerLadder(c).map(x => h('span', { class: x.on ? 'on' : '', style: { '--lc': x.color } }, x.l))) : null,
    h('i', { class: 'bar' }));
}

// ------------------------------------------------------------------ ecran principal d'une categorie
let HOME_T = null;
async function renderCatHome(id) {
  drawCats(id);
  const list = await catList();
  if ((location.hash || '#/') !== '#/') return;
  if (!tabCats().some(c => c.id === id)) id = tabCats()[0].id;
  const c = catById(id);
  // nouvelles voitures reconnues pour une categorie jamais choisie : on demande s'il faut l'afficher (une fois par lancement)
  if (list.some(x => x.ask) && !ASKED_CATS) { ASKED_CATS = true; setTimeout(() => safe(askCatsModal), 400); }
  drawCats(id);
  catTheme(c.color);
  const off = c.available === false, own = (c.modes || []).filter(k => !HOME_COMMON.includes(k));
  const bg = h('div', { class: 'hbg' + (off ? ' empty' : '') }, h('div', { class: 'slides' }), h('div', { class: 'mark' }, c.short === 'Classiques' ? 'F1' : c.short), h('div', { class: 'shade' }));
  const cont = h('div', { class: 'contslot' }, h('div', { class: 'contcard ghost' }, h('div', null, h('div', { class: 'k' }, 'CHARGEMENT…'), h('div', { class: 't' }, ' '))));
  const pad = h('aside', { class: 'paddock' });
  bgStage(bg);
  view(h('div', { class: 'chome' + (off ? ' off' : '') },
    h('section', { class: 'cleft' },
      h('div', { class: 'eyebrow' }, eyebrow(c)),
      h('h1', { class: 'ctitle' }, c.name),
      h('p', { class: 'lead' }, c.tagline || ''),
      cont),
    pad,
    h('section', { class: 'hbot' },
      h('div', { class: 'modes', style: { '--n': own.length - (own.includes('career') ? 1 : 0), '--first': own.includes('career') ? '1.5fr' : '' } }, own.map((k, i) => modeTile(c, k, i)), persoTile(own.length)),
      h('nav', { class: 'hlinks' }, HOME_LINKS.map(([ic, t, href]) => h('button', { onclick: () => { FX.play('select'); go(href); } }, icon(ic, 19), h('span', null, t))),
        h('button', { class: 'all', onclick: openMenu }, icon('menu', 19), h('span', null, 'Tout le menu'))))));
  if (typeof setCatBg === 'function') setCatBg(c.id);
  hintsUi();
  if (off) { cont.replaceChildren(missingCard(c)); pad.replaceChildren(libraryCard(c)); return; }
  safe(async () => {
    const p = await API.get('/v2/paddock?cat=' + id);
    if ((location.hash || '#/') !== '#/' || homeCat() !== id) return;
    cont.replaceChildren(continueCard(c, p));
    pad.replaceChildren(...paddockCards(c, p));
    fitPaddock();
    // fond : le trace de la prochaine course
    const n = p && p.save && p.next;
    if (typeof setCatBg === 'function') {
      BG_HOME[id] = n && n.track ? { mode: 'circuit', outline: outlineUrl(n.track, n.layout), label: 'Prochaine course · ' + (n.trackName || n.name || '') } : { mode: 'studio' };
      setCatBg(id, BG_HOME[id]);
    }
  });
}
function eyebrow(c) {
  const st = c.stats || {};
  if (c.available === false) return 'CONTENU À INSTALLER';
  if (c.id === 'f1') return (st.years && st.years.length ? 'SAISONS ' + Math.min(...st.years) + (st.years.length > 1 ? '–' + Math.max(...st.years) : '') : 'FORMULE 1') + ' · ' + (st.seasons || 0) + ' SAISON' + (st.seasons > 1 ? 'S' : '') + ' INSTALLÉE' + (st.seasons > 1 ? 'S' : '');
  if (c.engine === 'legacy') { const cars = st.cars || []; const d = cars.reduce((a, x) => a + (x.drivers || 0), 0); return cars.length + ' VOITURE' + (cars.length > 1 ? 'S' : '') + ' · ' + d + ' PILOTES'; }
  if (c.engine === 'endurance') return (st.classes || []).filter(k => k.cars).map(k => k.label.toUpperCase() + ' ' + k.cars).join(' · ');
  if (c.engine === 'gt') return (st.cars || 0) + ' GT3 INSTALLÉE' + (st.cars > 1 ? 'S' : '') + ' · SPRINTS ET 24 H DE SPA';
  return '';
}

// fond plein ecran de l'ecran principal (derriere la barre du haut aussi)
function bgStage(el) {
  let st = $('#bgstage');
  if (!st) { st = h('div', { id: 'bgstage' }); $('#app').prepend(st); }
  st.replaceChildren(...(el ? [el] : []));
}
// fond : les vraies livrees installees de la categorie, en fondu lent
function heroSlides(c, box) {
  if (HOME_T) { clearInterval(HOME_T); HOME_T = null; }
  const add = list => {
    list = list.filter(x => x && x.img).sort(() => Math.random() - 0.5).slice(0, 12);
    if (!list.length || !document.contains(box)) return;
    let cur = -1;
    const imgs = list.map(x => { const im = h('img', { src: x.img, alt: '' }); im.addEventListener('error', () => im.remove()); box.append(im); return im; });
    const cap = h('div', { class: 'hcap' }); box.parentNode.append(cap);
    const show = () => {
      const live = imgs.filter(im => im.isConnected); if (!live.length) return;
      cur = (cur + 1) % live.length;
      live.forEach((im, k) => im.classList.toggle('on', k === cur));
      const x = list[imgs.indexOf(live[cur])] || {};
      cap.replaceChildren(h('i', { style: { background: x.color || c.color } }), h('div', null, h('b', null, x.title || ''), h('small', null, x.sub || '')));
    };
    show();
    HOME_T = setInterval(() => { if (!document.contains(box)) { clearInterval(HOME_T); HOME_T = null; return; } if (!document.hidden) show(); }, 9000);
  };
  const pv = (car, skin) => '/img/car/' + encodeURIComponent(car) + '/' + encodeURIComponent(skin) + '/preview.jpg';
  if (c.id === 'f1') API.get('/showcase').then(r => add(r.map(x => ({ img: x.img, color: x.color, title: x.team + (x.number ? '  #' + x.number : ''), sub: x.driver + ' · ' + x.car + ' · ' + x.year })))).catch(() => {});
  else if (c.engine === 'legacy') add(((c.stats || {}).cars || []).flatMap(v => (v.skins && v.skins.length ? v.skins : [{ skin: v.skin }]).filter(s => s.skin).map(s => ({ img: pv(v.car, s.skin), title: s.team || v.name, sub: [s.name, v.name].filter(Boolean).join(' · ') + (s.number ? '  #' + s.number : '') }))));
  else enduContent().then(ec => add(ec.classes.filter(k => c.id === 'gt' ? k.id === 'GT3' : true).flatMap(k => k.cars.flatMap(car => car.liveries.slice(0, 3).map(l => ({ img: l.preview, color: k.color, title: (l.team || car.brand || car.name) + (l.number ? '  #' + l.number : ''), sub: k.label + ' · ' + car.name })))))).catch(() => {});
}

// carte blanche « Continuer » (ou « Commencer » quand il n'y a pas encore de partie)
function continueCard(c, p) {
  const s = p && p.save;
  if (!s) {
    const first = (c.modes || [])[0] || 'quick';
    const M = MODES[first];
    return h('div', { class: 'contcard', onclick: () => { FX.play('select'); go(M.href(c)); } },
      h('div', null, h('div', { class: 'k' }, 'NOUVELLE PARTIE'), h('div', { class: 't' }, M.t(c)), h('div', { class: 's' }, M.d(c))),
      h('div', { class: 'go' }, h('span', { class: 'btnA' }, 'A'), 'COMMENCER'));
  }
  const n = p.next;
  const kind = s.engine === 'legacy' ? ({ career: 'CARRIÈRE', championship: 'CHAMPIONNAT', myteam: 'MON ÉCURIE', quick: 'COURSE RAPIDE' }[s.type] || 'PARTIE') : ({ quick: 'COURSE', career: 'CARRIÈRE' }[s.type] || 'CHAMPIONNAT');
  const line = [s.team ? (s.engine === 'legacy' ? c.short + ' avec ' + s.team : s.team) + (p.me && s.type !== 'quick' ? ' (P' + p.me.pos + ')' : '') : s.summary]
    .concat((s.programmes || []).map(x => x.label + (x.team ? ' avec ' + x.team : '') + (x.pos ? ' (P' + x.pos + ')' : ''))).filter(Boolean).join(' · ');
  return h('div', { class: 'contcard', onclick: () => { FX.play('select'); go(s.href); } },
    h('div', null,
      h('div', { class: 'k' }, 'REPRENDRE · ' + kind + (s.year ? ' ' + s.year : '')),
      h('div', { class: 't' }, p.pending ? 'Course en attente' : n ? n.name : s.name),
      h('div', { class: 's' }, line || s.name)),
    h('div', { class: 'go' }, h('span', { class: 'btnA' }, 'A'), 'CONTINUER'));
}
function missingCard(c) {
  const w = (c.wanted || []).slice(0, 4).map(x => x.replace(/_/g, ' ').replace(/\b(rss|vrc)\b/g, m => m.toUpperCase()));
  return h('div', { class: 'contcard dark', onclick: () => go('#/contenu') },
    h('div', null, h('div', { class: 'k' }, 'AUCUNE VOITURE INSTALLÉE'),
      h('div', { class: 't' }, 'Contenu à installer'),
      h('div', { class: 's' }, c.engine === 'legacy' ? (w.length ? 'Voitures reconnues : ' + w.join(', ') + ((c.wanted || []).length > 4 ? '…' : '') : 'Installe une voiture de ce championnat dans content\\cars.')
        : 'Ajoute des ' + (c.id === 'gt' ? 'GT3' : 'Hypercar, LMP2, LMP3 ou GT3') + ' dans content\\cars : elles sont rangées toutes seules par classe.')),
    h('div', { class: 'go' }, h('span', { class: 'btnA' }, 'A'), 'VOIR'));
}

// classement de l'accueil : seulement les lignes qui tiennent, la tienne toujours visible
function fitPaddock() {
  const pad = document.querySelector('.paddock'); if (!pad) return;
  const rows = Array.from(pad.querySelectorAll('.st tr')); rows.forEach(r => { r.hidden = false; });
  const free = rows.filter(r => !r.classList.contains('mine'));
  while (free.length && pad.scrollHeight > pad.clientHeight + 1) free.pop().hidden = true;
}
window.addEventListener('resize', () => setTimeout(fitPaddock, 60));

const trackOutline = (track, layout) => track ? h('img', { class: 'outline', src: '/img/track/' + encodeURIComponent(track) + '/' + encodeURIComponent(layout || '-') + '/outline.png', onerror: 'this.remove()' }) : null;
function paddockCards(c, p) {
  if (!p || !p.save) return [libraryCard(c), h('div', { class: 'pcard tip' }, h('h3', null, 'PADDOCK'), h('p', null, 'Lance une carrière ou un championnat : la prochaine course et le classement s\'afficheront ici.'))];
  const out = [];
  const n = p.next;
  if (n) out.push(h('div', { class: 'pcard' },
    h('h3', null, 'PROCHAINE COURSE', h('em', null, n.round && p.save.type !== 'quick' ? 'MANCHE ' + n.round + (n.total ? ' / ' + n.total : '') : '')),
    h('div', { class: 'gp' }, h('div', null, h('div', { class: 'n' }, flag(n.flag), n.name), h('div', { class: 'm' }, [n.trackName, n.date ? fmtDate(n.date) : ''].filter(Boolean).join(' · '))), trackOutline(n.track, n.layout)),
    h('div', { class: 'chips' }, n.sprint ? h('span', { class: 'chip2' }, 'Week-end sprint') : null, n.hours ? h('span', { class: 'chip2' }, n.hours + ' h') : null,
      p.save.cls ? h('span', { class: 'chip2', style: { '--lc': (ECLS[p.save.cls] || {}).color } }, (ECLS[p.save.cls] || {}).label) : null,
      p.pending ? h('span', { class: 'chip2 warn' }, 'En attente de résultats') : null)));
  else out.push(h('div', { class: 'pcard' }, h('h3', null, 'SAISON TERMINÉE'), h('div', { class: 'gp' }, h('div', null, h('div', { class: 'n' }, p.save.name), h('div', { class: 'm' }, p.save.summary || '')))));
  if (p.save.type === 'quick') out.push(libraryCard(c)); // course unique : pas de championnat a montrer
  else if (p.standings && p.standings.length) {
    const rows = p.standings.slice();
    if (p.me && p.me.pos > rows.length) rows.push({ pos: p.me.pos, name: STATE.profile.name, points: p.me.points, isPlayer: true, color: c.color });
    out.push(h('div', { class: 'pcard' },
      h('h3', null, p.save.engine === 'legacy' ? 'CHAMPIONNAT PILOTES' : 'CLASSEMENT ' + ((ECLS[p.save.cls] || {}).label || '').toUpperCase(), h('em', null, p.done != null ? p.done + ' MANCHE' + (p.done > 1 ? 'S' : '') : '')),
      h('table', { class: 'st' }, rows.map(r => h('tr', { class: r.isPlayer ? 'mine' : '' },
        h('td', { class: 'p' }, String(r.pos)), h('td', { class: 'c' }, h('i', { style: { background: r.color || '#666' } })),
        h('td', null, r.isPlayer ? h('b', null, r.name) : r.name, r.team ? h('small', null, r.team) : null), h('td', { class: 'pt' }, String(r.points)))))));
  }
  return out;
}
function libraryCard(c) {
  const st = c.stats || {};
  let body;
  if (c.id === 'f1') body = (st.years || []).length ? h('div', { class: 'chips' }, st.years.slice(0, 14).map(y => h('span', { class: 'chip2' }, String(y)))) : h('p', null, 'Aucune saison de F1 détectée pour l\'instant.');
  else if (c.engine === 'legacy') body = (st.cars || []).length ? h('table', { class: 'st' }, st.cars.map(v => h('tr', null, h('td', null, h('b', null, v.name), h('small', null, 'voitures ' + v.year)), h('td', { class: 'pt' }, v.drivers + ' pilotes'))))
    : h('p', null, 'Rien d\'installé pour l\'instant.');
  else if (c.engine === 'endurance') body = h('div', { class: 'chips' }, (st.classes || []).map(k => h('span', { class: 'chip2' + (k.cars ? '' : ' dim'), style: { '--lc': k.color } }, k.label + ' · ' + k.cars)));
  else body = h('div', { class: 'chips' }, h('span', { class: 'chip2', style: { '--lc': ECLS.GT3.color } }, 'GT3 · ' + (st.cars || 0)));
  return h('div', { class: 'pcard' }, h('h3', null, 'DANS TA BIBLIOTHÈQUE', h('em', null, c.available === false ? 'À INSTALLER' : '')), body);
}

// ------------------------------------------------------------------ carriere multi-categories : programmes en parallele
// panneau ajoute a l'onglet Carriere d'une partie : agenda commun, programmes signes, offres selon la reputation
function careerProgrammes(s) {
  const box = h('div', { class: 'panel mt progs' }, h('h3', null, 'Programmes en parallèle'), h('div', { class: 'muted small mt' }, 'Chargement…'));
  safe(async () => {
    const info = await API.get('/v2/career/' + encodeURIComponent(s.id));
    const kids = [h('div', { class: 'row' }, h('h3', { class: 'grow' }, 'Programmes en parallèle'), h('span', { class: 'muted small' }, 'Réputation ' + info.rep + ' / 100'))];
    if (info.agenda.length > 1 || info.programmes.length) {
      kids.push(h('div', { class: 'agenda mt' }, info.agenda.map((a, i) => h('div', { class: 'ag' + (i === 0 ? ' first' : ''), style: { '--lc': a.kind === 'main' ? catColor(a.cat) : a.color }, onclick: () => go(a.href) },
        h('span', { class: 'd' }, a.date ? fmtDate(a.date).replace(/ \d{4}$/, '') : ''),
        h('span', { class: 'l' }, a.kind === 'main' ? catById(a.cat).short : a.label),
        h('span', { class: 'g' }, flag(a.flag), a.name), h('span', { class: 'muted small' }, 'manche ' + a.round + (a.total ? '/' + a.total : '')),
        i === 0 ? h('b', { class: 'nx' }, 'PROCHAINE ▸') : null))));
    }
    if (info.programmes.length) kids.push(h('div', { class: 'col mt' }, info.programmes.map(p => h('div', { class: 'prog', style: { '--lc': p.color }, onclick: () => go(p.href) },
      h('span', { class: 'ecls', style: { '--c': p.color } }, p.clsLabel), h('div', { class: 'grow' }, h('b', null, p.team || p.name), h('div', { class: 'muted small' }, (p.car || '') + ' · ' + p.summary)),
      h('span', { class: 'pos' }, p.pos ? 'P' + p.pos : '—'), h('button', { class: 'btn sm' }, 'Ouvrir ▸')))));
    const offers = info.offers.filter(o => !o.busy);
    if (offers.length) {
      kids.push(h('div', { class: 'muted small mt' }, 'Des écuries d\'endurance et de GT te proposent un volant en plus de ta saison. Tu cours les deux en même temps : l\'agenda commun te dit quelle course vient ensuite.'));
      kids.push(h('div', { class: 'offers mt' }, offers.map(o => h('div', { class: 'offer' + (o.open ? '' : ' locked'), style: { '--lc': o.color } },
        h('div', { class: 'row' }, h('span', { class: 'ecls', style: { '--c': o.color } }, o.label), h('span', { class: 'muted small grow' }, o.seriesName)),
        o.open ? h('div', { class: 'col', style: { gap: '6px', marginTop: '10px' } }, o.teams.map(t => h('button', { class: 'oteam', onclick: () => signOffer(s, o, t) },
          h('img', { src: t.preview, alt: '', onerror: 'this.style.visibility="hidden"' }), h('span', null, h('b', null, t.team), h('small', null, t.carName + (t.number ? ' · #' + t.number : ''))), h('em', null, 'Signer ▸'))))
          : h('div', { class: 'muted small mt' }, 'Il faut ' + o.need + ' de réputation (tu as ' + info.rep + ') : gagne des courses pour recevoir cette offre.')))));
    } else if (!info.offers.length) kids.push(h('div', { class: 'muted small mt' }, 'Installe des Hypercar, LMP2, LMP3 ou GT3 pour recevoir des offres d\'endurance et de GT en parallèle de ta carrière.'));
    box.replaceChildren(...kids);
  });
  return box;
}
// bandeau en haut de la prochaine course d'une carriere : programmes en parallele et nouvelles offres
function careerStrip(s) {
  const box = h('div', { class: 'cstrip' });
  API.get('/v2/career/' + encodeURIComponent(s.id)).then(info => {
    const open = info.offers.filter(o => o.open && !o.busy);
    if (!info.programmes.length && !open.length) { box.remove(); return; }
    const nextProg = info.agenda.find(a => a.kind === 'prog');
    box.append(...[h('b', null, info.programmes.length ? 'AUSSI CETTE SAISON' : 'NOUVELLE OFFRE'),
      ...info.programmes.map(p => h('span', { class: 'ecls', style: { '--c': p.color } }, p.clsLabel + (p.team ? ' · ' + p.team : '') + (p.pos ? ' · P' + p.pos : ''))),
      !info.programmes.length ? h('span', null, open.map(o => o.label).join(', ') + ' : un volant t\'attend en plus de ta saison') : null,
      nextProg ? h('span', { class: 'muted' }, 'prochaine : ' + nextProg.name + (nextProg.date ? ' (' + fmtDate(nextProg.date).replace(/ \d{4}$/, '') + ')' : '')) : null,
      h('span', { class: 'grow' }),
      h('button', { class: 'btn sm', onclick: () => go(nextProg && info.programmes.length ? nextProg.href : '#/partie/' + encodeURIComponent(s.id) + '/career') }, info.programmes.length ? 'Ouvrir ▸' : 'Voir les offres ▸')].filter(Boolean));
  }).catch(() => box.remove());
  return box;
}
function signOffer(s, o, t) {
  const ov = h('div', { class: 'overlay' }, h('div', { class: 'modal sign', style: { '--lc': o.color } },
    h('div', { class: 'k' }, 'OFFRE DE CONTRAT · ' + o.seriesName.toUpperCase()),
    h('h2', null, t.team), h('div', { class: 'row mt' }, clsBadge(o.cls), h('span', { class: 'muted' }, t.carName)),
    h('img', { class: 'pv', src: t.preview, alt: '', onerror: 'this.remove()' }),
    h('p', { class: 'muted' }, 'Tu gardes ta saison actuelle et tu ajoutes ce championnat : chaque course se joue quand tu veux, l\'agenda commun te montre la prochaine.'),
    h('div', { class: 'row mt', style: { justifyContent: 'flex-end' } },
      h('button', { class: 'btn ghost', onclick: () => { ov.remove(); FX.play('back'); } }, 'Plus tard'),
      h('button', { class: 'btn pri big', onclick: () => safe(async () => {
        const p = await API.post('/v2/career/' + encodeURIComponent(s.id) + '/programme', { cls: o.cls, car: t.car, skin: t.skin, team: t.team });
        ov.remove(); FX.play('ok'); toast('Contrat signé : ' + p.name, true); go('#/endurance/' + encodeURIComponent(p.id));
      }) }, 'Signer le contrat ▸'))));
  document.body.append(ov);
}

// ------------------------------------------------------------------ Endurance : nouvelle course / championnat
const E_DUR = [[20, '20 min'], [45, '45 min'], [60, '1 h'], [120, '2 h'], [240, '4 h'], [360, '6 h']];
const E_HOURS = [[0, 'Comme en vrai'], [1, '1 h'], [4, '4 h'], [6, '6 h'], [8, '8 h'], [12, '12 h'], [24, '24 h']];
const E_WX = [['auto', 'Réaliste'], ['clear', 'Soleil'], ['broken', 'Nuageux'], ['overcast', 'Couvert'], ['lightrain', 'Pluie légère'], ['rain', 'Pluie']];

async function renderEnduNew(type, series) {
  const career = type === 'career';
  const champ = type === 'championship' || career;
  const gt = series === 'gt';
  crumbs('Accueil', gt ? 'GT' : 'Endurance', career ? 'Nouvelle carrière' : champ ? (gt ? 'Championnat GT' : 'Championnat du monde') : (gt ? 'Course GT' : 'Course d\'endurance'));
  FX.setScene(champ ? 'career' : 'grand_prix');
  catTheme(catColor(gt ? 'gt' : 'endurance'));
  const ec = await enduContent(true);
  const CAL = gt ? ec.gtCalendar : ec.calendar;
  const CLS = gt ? ec.classes.filter(c => c.id === 'GT3') : ec.classes;
  const allCars = CLS.filter(c => c.cars.length);
  // carriere : un debutant commence en LMP3 ou en GT3 (ou dans la classe la plus accessible installee)
  const START_OK = ['LMP3', 'GT3'];
  const beginnerCls = () => { const ok = allCars.filter(c => START_OK.includes(c.id)); return ok.length ? ok : allCars.slice().sort((a, b) => ['LMP3', 'GT3', 'LMP2', 'HYPERCAR'].indexOf(a.id) - ['LMP3', 'GT3', 'LMP2', 'HYPERCAR'].indexOf(b.id)).slice(0, 1); };
  let withCars = career ? beginnerCls() : allCars;
  const RU = await API.get('/v2/rules?cat=' + (gt ? 'gt' : 'endurance')).catch(() => null);
  if (!withCars.length) {
    view(h('h1', null, gt ? 'GT' : champ ? 'Championnat du monde' : 'Course d\'endurance'),
      h('div', { class: 'empty mt' }, h('h2', null, gt ? 'Aucune GT3 installée' : 'Aucune voiture d\'endurance installée'), h('div', { class: 'mt' }, 'Installe des Hypercar, LMP2, LMP3 ou GT3 dans Assetto Corsa (dossier content\\cars). Le launcher les range tout seul par classe d\'après leur nom, leur classe et leurs tags, puis clique « Ré-analyser » dans Réglages.')),
      h('div', { class: 'footer-actions' }, h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Accueil')));
    return;
  }
  const W = {
    step: 0,
    cls: withCars[0].id, car: withCars[0].cars[0].car, skin: (withCars[0].cars[0].liveries[0] || {}).skin,
    counts: Object.fromEntries(CLS.map(c => [c.id, c.cars.length ? (gt ? 16 : c.id === 'LMP2' || c.id === 'LMP3' ? 6 : 8) : 0])),
    event: champ ? '' : ((CAL.find(e => e.installed) || {}).event || ''), track: '', layout: '',
    events: CAL.filter(e => e.installed).map(e => e.event),
    realMinutes: 45, raceHours: 0, startHour: '', weather: 'auto', difficulty: 92, aggression: 30, practice: false, quali: true, name: '', realistic: true,
  };
  if (RU) { W.practice = RU.values.practice === true; W.quali = RU.values.quali !== false; }
  const clsOf = id => ec.classes.find(c => c.id === id);
  const carOf = () => clsOf(W.cls).cars.find(c => c.car === W.car) || clsOf(W.cls).cars[0];
  const steps = [career ? 'Première écurie' : 'Voiture', 'Plateau', champ ? 'Calendrier' : 'Circuit', 'Réglages'];
  const canNext = () => W.step !== 2 || (champ ? W.events.length > 0 : !!(W.event || W.track));

  function draw() {
    const body = h('div');
    view(h('h1', null, career ? (gt ? 'Carrière GT' : 'Carrière Endurance') : gt ? (champ ? 'Championnat GT' : 'Course GT') : champ ? 'Championnat du monde d\'endurance' : 'Course d\'endurance'),
      h('div', { class: 'sub' }, career ? (gt ? 'Ton pilote en GT3, saison après saison. À chaque fin de saison, les écuries te font leurs offres selon ta réputation.' : 'Ton pilote démarre en bas de l\'affiche. Chaque fin de saison, les écuries te font leurs offres : LMP2 dès 40 de réputation, Hypercar dès 60.') : gt ? 'Un plateau de GT3 : sprints, courses de 3 heures et 24 Heures de Spa, avec le temps qui défile plus vite.' : 'Toutes les classes roulent ensemble : les prototypes partent devant, et tu es classé dans ta catégorie.'),
      wizardSteps(steps, W.step, i => { W.step = i; draw(); }), body);

    if (W.step === 0) {
      const car = carOf();
      if (!car.liveries.some(l => l.skin === W.skin)) W.skin = (car.liveries[0] || {}).skin;
      // deux temps, un seul a l'ecran : la voiture, puis sa livree (un clic sur la voiture passe directement a la livree)
      if (W.pick !== 'liv' || car.liveries.length < 2) {
        if (career) body.append(h('label', { class: 'check mb' }, h('input', { type: 'checkbox', checked: W.realistic, onchange: e => {
          W.realistic = e.target.checked; withCars = W.realistic ? beginnerCls() : allCars;
          if (!withCars.some(c => c.id === W.cls)) { W.cls = withCars[0].id; W.car = withCars[0].cars[0].car; W.skin = null; }
          draw(); } }), 'Réputation de débutant (tu commences en ' + beginnerCls().map(c => c.label).join(' ou ') + ', les classes rapides viennent avec les résultats)'));
        body.append(
          h('div', { class: 'tabs' }, withCars.map(c => h('div', { class: 'tab' + (c.id === W.cls ? ' on' : ''), style: { '--scene': c.color }, onclick: () => { W.cls = c.id; W.car = c.cars[0].car; W.skin = null; draw(); } },
            h('span', { class: 'cdot', style: { background: c.color } }), c.label + ' · ' + c.cars.length))),
          h('div', { class: 'sub mb' }, clsOf(W.cls).desc || ''),
          h('div', { class: 'cards' }, clsOf(W.cls).cars.map(c => h('div', { class: 'card' + (c.car === W.car ? ' sel' : ''), tabindex: 0, onclick: () => { FX.play('select'); W.car = c.car; W.skin = null; W.pick = 'liv'; draw(); } },
            h('div', { class: 'stripe', style: { background: clsOf(W.cls).color } }),
            h('img', { class: 'pv', src: (c.liveries[0] || {}).preview || '', loading: 'lazy', onerror: 'this.style.visibility="hidden"' }),
            h('div', { class: 'ti' }, c.name), h('div', { class: 'muted small' }, [c.year, c.liveries.length + ' livrée' + (c.liveries.length > 1 ? 's' : '')].filter(Boolean).join(' · '))))));
      } else {
        body.append(
          h('div', { class: 'row mb' }, h('button', { class: 'btn ghost', onclick: () => { W.pick = 'car'; draw(); } }, '◂ Autre voiture'),
            h('h2', { class: 'grow', style: { margin: 0 } }, car.name + ' · ta livrée')),
          h('div', { class: 'lv-grid trk-grid mt' }, car.liveries.map(l => h('div', { class: 'lv' + (l.skin === W.skin ? ' on' : ''), tabindex: 0, onclick: () => { FX.play('select'); W.skin = l.skin; draw(); } },
            h('div', { class: 'lv-img', style: { backgroundImage: 'url("' + l.preview + '")' } }),
            h('div', { class: 'lv-t' }, l.number ? h('b', null, '#' + l.number) : null, h('span', { class: 'muted' }, l.team || l.skin))))));
      }
    }

    if (W.step === 1) {
      const total = () => Object.values(W.counts).reduce((a, b) => a + b, 0) + 1;
      const tot = h('b', { class: 'cls-n' }, String(total()));
      body.append(h('div', { class: 'clslist' }, h('div', { class: 'row' }, tot, h('div', { class: 'grow' }, h('b', null, 'voitures au départ, toi compris'), h('div', { class: 'muted small' }, 'Le nombre de stands du circuit limite le plateau.'))),
        CLS.map(c => h('div', { class: 'row clsrow', style: { '--c': c.color } }, h('span', { class: 'cbar' }),
          h('div', { class: 'grow' }, h('div', { class: 'h', style: { fontSize: '20px' } }, c.label), h('div', { class: 'muted small' }, c.cars.length ? c.cars.length + (c.cars.length > 1 ? ' modèles installés' : ' modèle installé') + (c.desc ? ' · ' + c.desc : '') : 'Aucune voiture installée dans cette classe')),
          c.cars.length ? h('label', { class: 'f' }, 'Voitures IA', slider(0, 20, W.counts[c.id], v => { W.counts[c.id] = v; tot.textContent = String(total()); })) : null))));
    }

    if (W.step === 2) {
      body.append(h('h2', null, champ ? 'Manches du championnat' : 'Épreuve du calendrier'),
        h('div', { class: 'sub mb' }, champ ? 'Clique sur une manche pour l\'ajouter ou la retirer. Points WEC, doublés pour les courses de 10 h et plus.' : 'Choisis une épreuve, ou plus bas n\'importe quel circuit installé.'),
        h('div', { class: 'cal' }, CAL.map(e => {
          const on = champ ? W.events.includes(e.event) : (W.event === e.event && !W.track);
          return h('div', {
            class: 'rc' + (on ? ' cur' : '') + (e.installed ? '' : ' skipped'), style: { cursor: e.installed ? 'pointer' : 'not-allowed' },
            onclick: () => { if (!e.installed) return; if (champ) W.events = on ? W.events.filter(x => x !== e.event) : W.events.concat(e.event); else { W.event = e.event; W.track = ''; } FX.play('select'); draw(); },
          }, h('div', { class: 'n' }, e.hours + ' H' + (champ && on ? '  · ✓ RETENUE' : '')), h('div', { class: 'g' }, flag(e.flag), e.name),
            h('div', { class: 'muted small' }, e.installed ? (e.trackName || e.circuit) : 'Circuit non installé (' + e.circuit + ')'));
        })));
      if (!champ) {
        const tr = ec.tracks.filter(t => !t.pitboxes || t.pitboxes >= 20);
        body.append(h('h2', { class: 'mt2' }, 'Ou un autre circuit installé'), h('div', { class: 'row mt' },
          h('label', { class: 'f', style: { minWidth: '420px' } }, 'Circuit', selectEl([['', 'Choisir…']].concat(tr.map(t => [t.track + '|' + t.layout, t.name + (t.km ? ' · ' + t.km + ' km' : '') + (t.pitboxes ? ' · ' + t.pitboxes + ' stands' : '')])),
            W.track ? W.track + '|' + W.layout : '', v => { const [t, l] = v.split('|'); W.track = t || ''; W.layout = l || ''; if (t) W.event = ''; draw(); }))));
      }
    }

    if (W.step === 3) {
      const ev = CAL.find(e => e.event === W.event);
      body.append(
        h('div', { class: 'tiles mb' },
          tile('Voiture', carOf().name, ECLS[W.cls].label),
          tile('Plateau', String(Object.values(W.counts).reduce((a, b) => a + b, 0) + 1), 'voitures'),
          tile(champ ? 'Calendrier' : 'Circuit', champ ? W.events.length + ' manche' + (W.events.length > 1 ? 's' : '') : ev ? ev.name : ((ec.tracks.find(t => t.track === W.track && t.layout === W.layout) || {}).name || W.track), champ ? '' : ev ? ev.trackName || '' : 'Course libre')),
        h('div', { class: 'eset' },
          h('label', { class: 'f' }, 'Durée réelle de la course', seg(E_DUR, W.realMinutes, v => { W.realMinutes = v; })),
          h('label', { class: 'f' }, 'Durée simulée (le temps défile plus vite : jour, crépuscule, nuit)', seg(E_HOURS, W.raceHours, v => { W.raceHours = v; })),
          h('label', { class: 'f' }, 'Météo', seg(E_WX, W.weather, v => { W.weather = v; })),
          h('label', { class: 'f' }, 'Heure du départ', selectEl([['', 'Comme en vrai']].concat([8, 10, 12, 14, 16, 18, 20, 22].map(x => [x, x + ' h'])), W.startHour, v => { W.startHour = v; })),
          h('label', { class: 'f' }, 'Niveau des IA', slider(70, 100, W.difficulty, v => { W.difficulty = v; }, diffLabel)),
          h('label', { class: 'f' }, 'Agressivité des IA', slider(0, 100, W.aggression, v => { W.aggression = v; }, v => v + ' %')),
          h('div', { class: 'row' }, h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: W.practice, onchange: e => { W.practice = e.target.checked; } }), 'Essais libres (20 min)'),
            h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: W.quali, onchange: e => { W.quali = e.target.checked; } }), 'Qualifications (15 min, pole par classe)')),
          h('label', { class: 'f' }, 'Nom de la partie (facultatif)', h('input', { type: 'text', maxlength: 60, value: W.name, placeholder: career ? 'Carrière ' + (gt ? 'GT' : 'Endurance') : champ ? 'Championnat d\'endurance' : 'Endurance', oninput: e => { W.name = e.target.value; } }))));
    }

    BACK = W.step > 0 ? () => { W.step--; draw(); } : (W.pick === 'liv' ? () => { W.pick = 'car'; draw(); } : null);
    body.append(h('div', { class: 'footer-actions' },
      W.step > 0 ? h('button', { class: 'btn ghost', onclick: () => { W.step--; draw(); } }, '◂ Étape précédente') : W.pick === 'liv' ? h('button', { class: 'btn ghost', onclick: () => { W.pick = 'car'; draw(); } }, '◂ Autre voiture') : h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Accueil'),
      W.step < 3 ? h('button', { class: 'btn pri big', disabled: !canNext(), onclick: () => { W.step++; draw(); } }, 'Suivant ▸')
        : h('button', { class: 'btn pri big', onclick: () => safe(create) }, career ? 'Commencer ma carrière ▸' : champ ? 'Créer le championnat ▸' : 'Lancer la course ▸')));
    hintsUi();
  }

  async function create() {
    const b = { type, series: gt ? 'gt' : 'endurance', name: W.name, counts: W.counts, player: { cls: W.cls, car: W.car, skin: W.skin }, realMinutes: W.realMinutes, raceHours: W.raceHours || undefined,
      startHour: W.startHour, weather: W.weather, difficulty: W.difficulty, aggression: W.aggression, practice: W.practice, quali: W.quali, rules: RU ? RU.values : undefined, realistic: career ? W.realistic : undefined };
    if (champ) b.events = W.events; else if (W.track) Object.assign(b, { track: W.track, layout: W.layout }); else b.event = W.event;
    const s = await API.post('/v2/endurance/new', b);
    if (champ) { FX.play('ok'); go('#/endurance/' + encodeURIComponent(s.id)); return; }
    location.hash = '#/endurance/' + encodeURIComponent(s.id);
    enduLaunch(s.id);
  }
  draw();
}
function tile(k, v, sub) { return h('div', { class: 'tile' }, h('div', { class: 'k' }, k), h('div', { class: 'v' }, v), sub ? h('div', { class: 'sub2' }, sub) : null); }

// ------------------------------------------------------------------ Endurance : lancement et suivi de la course
async function enduLaunch(id) {
  document.querySelectorAll('.overlay').forEach(o => o.remove());
  const wait = h('div', { class: 'overlay' }, h('div', { class: 'modal' }, h('div', { class: 'lights on' }, h('i'), h('i'), h('i'), h('i'), h('i')),
    h('h2', null, 'Préparation de la course…'), h('div', { class: 'muted mt' }, 'Plateau multi-classes, livrées, heure et météo, temps accéléré. Content Manager va ouvrir la course.')));
  document.body.append(wait);
  FX.play('launch'); FX.setScene('loading');
  try {
    await safe(async () => { await API.post('/v2/endurance/save/' + encodeURIComponent(id) + '/launch'); wait.remove(); enduOverlay(id); });
  } finally { wait.remove(); }
}
function enduOverlay(id) {
  if (POLL) { clearInterval(POLL); POLL = null; }
  document.querySelectorAll('.overlay').forEach(o => o.remove());
  const m = h('div', { class: 'modal' });
  const ov = h('div', { class: 'overlay' }, h('div', { class: 'modal-wrap' }, overlayCloseBtn(() => { close(); toast('Course gardée en attente : tu peux la reprendre depuis la partie', true); }), m));
  document.body.append(ov);
  let last = null;
  const sid = encodeURIComponent(id);
  function close() { FX.setRace(false); if (POLL) clearInterval(POLL); POLL = null; POLL_HASH = null; ov.remove(); route(); }
  async function act(path) { await safe(async () => { await API.post('/v2/endurance/save/' + sid + path, {}); close(); }); }
  async function tick() {
    let st; try { st = await API.get('/v2/endurance/save/' + sid + '/event'); } catch (e) { return; }
    if (st.status === 'none') { close(); return; }
    FX.setRace(st.status === 'running');
    if (st.status === 'finished' && last !== 'finished') {
      FX.play('result');
      const me = (st.preview || []).find(r => r.isPlayer);
      FX.setScene(me && !me.dnf && me.posClass <= 3 ? 'podium_premium' : 'podium');
    } else if (st.status !== 'finished' && st.status !== 'running') FX.setScene('loading');
    const seen = st.status + (st.note || '');
    if (seen === last) return;
    last = seen;
    const ev = st.event;
    m.replaceChildren(...[
      h('div', { class: 'row' }, h('div', { class: 'grow' }, h('div', { class: 'rnd red h' }, ev.title || ev.name || 'Endurance'), h('h2', null, (st.status !== 'running' && st.note) || ENDU_STATUS[st.status] || st.status)),
        h('span', { class: 'muted small' }, [ev.weatherLabel, ev.realMinutes + ' min réelles', ev.hours + ' h simulées (temps x' + ev.timeMult + ')'].filter(Boolean).join(' · '))),
      st.status === 'waiting' || st.status === 'running' ? h('div', { class: 'lights' + (st.status === 'running' ? ' go' : ' on') }, h('i'), h('i'), h('i'), h('i'), h('i')) : null,
      st.preview ? h('div', { class: 'mt' }, enduTable(st.preview, true)) : null,
      h('div', { class: 'row mt sticky-act' },
        st.status === 'finished' ? h('button', { class: 'btn pri big', onclick: () => act('/apply') }, 'Valider les résultats ▸') : null,
        st.status !== 'running' ? h('button', { class: 'btn', onclick: () => { if (confirm('Simuler cette manche sans la jouer ?')) { FX.playSting('time_skip'); act('/simulate'); } } }, 'Simuler la manche') : null,
        st.status !== 'running' ? h('button', { class: 'btn ghost', onclick: () => act('/cancel') }, 'Annuler la course') : null)].filter(Boolean));
  }
  tick(); POLL = setInterval(tick, 2500); POLL_HASH = location.hash;
}

function enduTable(rows, live) {
  return h('table', { class: 'tb' },
    h('tr', null, h('th', null, 'Pos'), h('th', null, 'Classe'), h('th', null, 'Pos. cl.'), h('th', null, 'Pilote'), h('th', null, 'Voiture'), h('th', null, 'Tours'), h('th', null, 'Meilleur tour'), live ? null : h('th', { style: { textAlign: 'right' } }, 'Pts')),
    rows.map(r => h('tr', { class: r.isPlayer ? 'me' : '' }, h('td', { class: 'pos' }, r.dnf ? 'AB' : String(r.pos)), h('td', null, clsBadge(r.cls)), h('td', { class: 'pos' }, 'P' + r.posClass),
      h('td', null, h('b', null, r.name)), h('td', { class: 'muted' }, r.car || ''), h('td', null, String(r.laps || 0)), h('td', null, r.best || ''), live ? null : h('td', { class: 'pts' }, String(r.points || 0)))));
}

// ------------------------------------------------------------------ Endurance : hub d'une partie
async function renderEnduHub(id, tab) {
  const s = await API.get('/v2/endurance/save/' + encodeURIComponent(id));
  const gt = s.category === 'gt';
  catTheme(catColor(gt ? 'gt' : 'endurance'));
  crumbs('Accueil', gt ? 'GT' : 'Endurance', s.name);
  FX.setScene(s.type !== 'quick' ? 'career' : 'grand_prix');
  const sid = encodeURIComponent(s.id);
  const meCls = (s.roster.find(e => e.isPlayer) || {}).cls;
  const tabs = s.type === 'quick' ? [['next', 'Course'], ['res', 'Résultats']] : [['next', s.next ? 'Prochaine manche' : 'Fin de saison'], ['std', 'Classement'], ['cal', 'Calendrier'], ['res', 'Résultats']];
  if (s.type === 'career') tabs.splice(1, 0, ['career', 'Carrière'], ['palmares', 'Palmarès']);
  const cur = tabs.some(t => t[0] === tab) ? tab : 'next';
  const body = h('div');
  view(h('div', { class: 'row' }, h('h1', { class: 'grow' }, s.name), h('span', { class: 'badge' }, s.type === 'quick' ? 'Course' : s.type === 'career' ? 'Saison ' + ((s.pro.history || []).length + 1) + ' · ' + s.year : 'Championnat ' + s.year)),
    h('div', { class: 'row mt' }, s.classes.map(c => h('span', { class: 'ecls', style: { '--c': c.color } }, c.label + ' · ' + c.entries)), h('span', { class: 'muted small' }, 'Ta classe : '), clsBadge(meCls)),
    h('div', { class: 'tabs' }, tabs.map(([k, l]) => h('div', { class: 'tab' + (k === cur ? ' on' : ''), onclick: () => { history.replaceState(null, '', '#/endurance/' + sid + '/' + k); renderEnduHub(s.id, k); } }, l))),
    body);

  if (cur === 'next') {
    const nx = s.next;
    if (s.pending) {
      body.append(h('div', { class: 'panel row' }, h('div', { class: 'grow' }, h('h2', null, 'Une course est en attente'), h('div', { class: 'muted' }, 'Lancée mais pas encore validée.')),
        h('button', { class: 'btn pri big', onclick: () => enduOverlay(s.id) }, 'Reprendre la course ▸')));
    } else if (nx) {
      const outline = nx.track ? '/img/track/' + encodeURIComponent(nx.track) + '/' + encodeURIComponent(nx.layout || '-') + '/outline.png' : null;
      const hours = s.cfg.raceHours || nx.hours;
      body.append(h('div', { class: 'next' },
        h('div', { class: 'gpcard' }, outline ? h('img', { class: 'outline', src: outline, onerror: 'this.remove()' }) : null,
          h('div', { class: 'rnd' }, s.type === 'quick' ? 'Course d\'endurance' : 'Manche ' + nx.round + ' / ' + s.calendar.length),
          h('div', { class: 'gp' }, nx.name), h('div', { class: 'row muted' }, flag(nx.flag), nx.trackName || nx.track || ''),
          h('div', { class: 'kv mt' },
            h('b', null, 'Durée'), h('span', null, hours + ' h de course en ' + s.cfg.realMinutes + ' min réelles'),
            h('b', null, 'Séances'), h('span', null, [s.cfg.practice && 'Essais', s.cfg.quali && 'Qualifications', 'Course'].filter(Boolean).join(' + ')),
            h('b', null, 'Météo'), h('span', null, (E_WX.find(w => w[0] === s.cfg.weather) || E_WX[0])[1]),
            h('b', null, 'IA'), h('span', null, diffLabel(s.cfg.difficulty) + ' · agressivité ' + s.cfg.aggression + ' %'))),
        h('div', { class: 'col' },
          h('button', { class: 'btn pri big', onclick: () => enduLaunch(s.id) }, 'Lancer la course ▸'),
          s.type !== 'quick' ? h('button', { class: 'btn', onclick: () => { if (confirm('Simuler cette manche sans la jouer ?')) safe(async () => { FX.playSting('time_skip'); await API.post('/v2/endurance/save/' + sid + '/simulate', {}); renderEnduHub(s.id, 'res'); }); } }, 'Simuler la manche') : null,
          myStanding(s, meCls), s.life ? enduBriefing(s) : null, s.life ? enduFeed(s.life.feed.slice(0, 2)) : null)));
    } else {
      if (s.type === 'career') body.append(enduCareerEnd(s));
      else body.append(h('div', { class: 'panel row' }, h('div', { class: 'grow' }, h('h2', null, s.type === 'quick' ? 'Course terminée' : 'Championnat terminé'), myStanding(s, meCls)),
        h('button', { class: 'btn pri', onclick: () => go((gt ? '#/gt' : '#/endurance') + '/nouvelle/' + s.type) }, 'Nouvelle partie ▸')));
    }
  }
  if (cur === 'career') body.append(enduCareerTab(s));
  if (cur === 'palmares') body.append(enduPalmares(s));
  if (cur === 'std') {
    const ids = s.classes.map(c => c.id).filter(k => (s.standings[k] || []).length);
    body.append(ids.length ? h('div', { class: 'col' }, ids.map(k => h('div', { class: 'panel' }, h('div', { class: 'row mb' }, clsBadge(k)),
      h('table', { class: 'tb' }, h('tr', null, h('th', null, 'Pos'), h('th', null, 'Pilote'), h('th', null, 'Voiture'), h('th', null, 'Victoires'), h('th', null, 'Podiums'), h('th', { style: { textAlign: 'right' } }, 'Points')),
        s.standings[k].map((r, i) => h('tr', { class: r.isPlayer ? 'me' : '' }, h('td', { class: 'pos' }, String(i + 1)), h('td', null, h('b', null, r.name)), h('td', { class: 'muted' }, r.car || ''),
          h('td', null, String(r.wins)), h('td', null, String(r.podiums)), h('td', { class: 'pts' }, String(r.points))))))))
      : h('div', { class: 'empty' }, 'Le classement apparaîtra après la première manche.'));
  }
  if (cur === 'cal') {
    body.append(h('div', { class: 'cal' }, s.calendar.map((r, i) => {
      const me = r.status === 'done' ? (r.results.race || []).find(x => x.isPlayer) : null;
      return h('div', { class: 'rc' + (r.status === 'done' ? ' done' : '') + (s.next && s.next.roundIdx === i ? ' cur' : '') },
        h('div', { class: 'n' }, 'MANCHE ' + r.round + ' · ' + r.hours + ' H'), h('div', { class: 'g' }, flag(r.flag), r.name),
        h('div', { class: 'muted small' }, me ? (me.dnf ? 'Abandon' : 'P' + me.posClass + ' en ' + ECLS[meCls].label + ' · ' + (me.points || 0) + ' pts') : r.trackName || ''));
    })));
  }
  if (cur === 'res') {
    const done = s.calendar.filter(r => r.status === 'done').reverse();
    body.append(done.length ? h('div', { class: 'col' }, done.map(r => h('div', { class: 'panel' }, h('h2', { class: 'mb' }, r.name), enduTable(r.results.race || []))))
      : h('div', { class: 'empty' }, 'Aucun résultat pour l\'instant.'));
  }
  body.append(h('div', { class: 'footer-actions' },
    h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Accueil'),
    s.career ? h('button', { class: 'btn', onclick: () => go('#/partie/' + encodeURIComponent(s.career) + '/career') }, 'Ma carrière ▸') : null,
    h('button', { class: 'btn sm', onclick: () => { if (confirm('Supprimer « ' + s.name + ' » ?')) safe(async () => { await API.post('/v2/endurance/save/' + sid + '/delete', {}); go(gt ? '#/gt/parties' : '#/endurance/parties'); }); } }, 'Supprimer la partie')));
  hintsUi();
}
function myStanding(s, cls) {
  const st = (s.standings[cls] || []);
  const i = st.findIndex(r => r.isPlayer);
  if (i < 0) return h('div', { class: 'tiles' }, tile('Ta classe', ECLS[cls].label, s.roster.filter(e => e.cls === cls).length + ' voitures'));
  return h('div', { class: 'tiles' }, tile('Classement ' + ECLS[cls].label, 'P' + (i + 1), st[i].points + ' pts'), tile('Victoires', String(st[i].wins), st[i].podiums + ' podium' + (st[i].podiums > 1 ? 's' : '')));
}

// ------------------------------------------------------------------ Endurance / GT : carriere pilote propre a la categorie
// accueil : tes carrieres de cette categorie, et la nouvelle carriere
async function renderEnduCareers(cat) {
  const gt = cat === 'gt';
  const base = gt ? '#/gt' : '#/endurance';
  crumbs('Accueil', gt ? 'GT' : 'Endurance', 'Carrière pilote');
  catTheme(catColor(cat));
  FX.setScene('career');
  const mine = (await enduSaves(cat)).filter(s => s.type === 'career');
  if (!mine.length) return go(base + '/nouvelle/career');
  const tileOf = s => h('div', { class: 'panel row savrow', style: { cursor: 'pointer' }, onclick: () => go('#/endurance/' + encodeURIComponent(s.id)) },
    s.preview ? h('img', { class: 'pv', src: s.preview, alt: '', style: { width: '160px', borderRadius: '6px' }, onerror: 'this.remove()' }) : null,
    h('div', { class: 'grow' }, h('div', { class: 'h', style: { fontSize: '20px' } }, s.name),
      h('div', { class: 'row', style: { gap: '8px', marginTop: '4px' } }, s.pro && s.pro.cls ? clsBadge(s.pro.cls) : null, h('span', { class: 'muted small' }, (s.pro && s.pro.team ? s.pro.team + ' · ' : '') + (s.summary || ''))),
      s.pro ? h('div', { class: 'muted small' }, 'Réputation ' + s.pro.rep + ' / 100') : null),
    h('button', { class: 'btn pri' }, 'Continuer ▸'));
  view(h('h1', null, gt ? 'Carrière GT' : 'Carrière Endurance'),
    h('div', { class: 'sub' }, gt ? 'Tes carrières de GT3. Ta carrière de monoplace n\'est pas ici : elle se trouve dans sa catégorie.' : 'Tes carrières d\'endurance. Ta carrière de monoplace n\'est pas ici : elle se trouve dans sa catégorie.'),
    h('div', { class: 'col mt' }, mine.slice(0, 4).map(tileOf)),
    h('div', { class: 'footer-actions' }, h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Accueil'),
      h('button', { class: 'btn pri big', onclick: () => { FX.play('select'); go(base + '/nouvelle/career'); } }, 'Nouvelle carrière ▸')));
  hintsUi();
}
// onglet Carriere : reputation, saisons passees, et ce qu'il faut pour monter
// ------------------------------------------------ vie de la carriere Endurance / GT (lib/categories/endu-life.js)
// per : messages par page (le reste derriere un bouton, sans faire defiler l'ecran)
function enduFeed(list, per) {
  per = per || list.length || 1;
  const box = h('div', { class: 'feed mt' }), pages = Math.max(1, Math.ceil(list.length / per));
  let pg = 0;
  const more = pages > 1 ? h('button', { class: 'btn sm', onclick: () => { pg = (pg + 1) % pages; draw(); } }) : null;
  const draw = () => {
    box.replaceChildren(...list.slice(pg * per, (pg + 1) * per).map(f => h('div', { class: 'fd ' + (f.kind || '') }, h('b', null, f.title), h('span', null, f.text), h('small', { class: 'muted' }, f.gp ? 'Après ' + f.gp : 'Avant la saison'))));
    if (more) more.textContent = pg + 1 < pages ? 'Plus anciens ▸' : '◂ Plus récents';
  };
  draw();
  return h('div', { class: 'panel' }, h('div', { class: 'row' }, h('h3', { class: 'grow' }, 'Dans le paddock'), more), list.length ? box : h('div', { class: 'muted small mt' }, 'Les messages arrivent après la première manche.'));
}
function trustBar(l) {
  const col = l.trust >= 60 ? 'var(--ok, #2ecc71)' : l.trust >= 30 ? '#f5c400' : '#e10600';
  return h('span', null, h('span', { class: 'bar', style: { width: '120px', display: 'inline-block', marginRight: '10px' } }, h('i', { style: { width: l.trust + '%', background: col } })), l.trust + ' / 100 · ' + l.trustLabel);
}
function rivalText(r) {
  const n = Math.abs(r.gap), pts = n + ' point' + (n > 1 ? 's' : '');
  return r.name + (r.team ? ' (' + r.team + ')' : '') + ' · ' + (r.gap > 0 ? pts + ' derrière toi' : r.gap < 0 ? pts + ' devant toi' : 'à égalité de points');
}
function enduBriefing(s) {
  const l = s.life, c = l.challenge;
  return h('div', { class: 'panel brief' }, h('h3', null, 'Briefing'), h('div', { class: 'kv mt' },
    h('b', null, 'Objectif'), h('span', null, l.target === 1 ? 'Gagner dans ta classe' : 'Top ' + l.target + ' dans ta classe'),
    c ? [h('b', null, 'Défi'), h('span', null, c.text, h('span', { class: 'badge ok', style: { marginLeft: '8px' } }, '+' + c.rep + ' réputation'))] : null,
    l.rival ? [h('b', null, 'Rival'), h('span', null, rivalText(l.rival))] : null,
    h('b', null, 'Confiance'), trustBar(l)));
}
function enduCareerTab(s) {
  const box = h('div', null, h('div', { class: 'muted' }, 'Chargement…'));
  safe(async () => {
    const c = await API.get('/v2/endurance/save/' + encodeURIComponent(s.id) + '/career');
    const me = s.roster.find(e => e.isPlayer) || {}, l = c.life, rv = l.rival;
    const kids = [h('div', { class: 'tiles' },
      tile('Réputation', c.rep + ' / 100', c.over ? 'après cette saison : ' + c.repAfter : 'défis, puis bilan de fin de saison'),
      tile('Confiance', l.trust + ' / 100', l.trustLabel),
      tile('Écurie', me.team || '—', (me.carName || me.car || '') + ' · ' + ((ECLS[me.cls] || {}).label || '')),
      tile('Saison', String(c.season), String(c.year)))];
    const left = h('div', { class: 'panel' }, h('h3', null, 'Ta saison'), h('div', { class: 'kv mt' },
      h('b', null, 'Objectif'), h('span', null, l.target === 1 ? 'Gagner dans ta classe à chaque course' : 'Top ' + l.target + ' dans ta classe à chaque course'),
      l.challenge ? [h('b', null, 'Défi'), h('span', null, l.challenge.text + ' (+' + l.challenge.rep + ' de réputation)')] : null,
      rv ? [h('b', null, 'Rival'), h('span', null, rivalText(rv)), h('b', null, 'Vos duels'), h('span', null, 'Toi ' + rv.duel.me + ' - ' + rv.duel.him + ' lui')] : null,
      h('b', null, 'Confiance'), trustBar(l)),
      h('div', { class: 'muted small mt' }, c.dropped ? 'Ton écurie ne te propose pas de prolonger : il faut signer ailleurs.' : l.trust < 30 ? 'Attention : sous 25 en fin de saison avec l\'objectif raté, ton écurie ne prolongera pas.' : l.trust >= 75 ? 'Ton écurie est ravie : une écurie de plus te fera une offre en fin de saison.' : 'Tiens l\'objectif à chaque course pour gagner la confiance de l\'écurie.'),
      c.ladder.length > 1 ? h('div', { class: 'row mt' }, c.ladder.map(k => h('span', { class: 'ecls', style: { '--c': ECLS[k].color, opacity: c.rep >= c.need[k] ? 1 : 0.5 } }, ECLS[k].label + (c.need[k] ? ' · dès ' + c.need[k] : ' · ouverte')))) : null,
      c.over ? h('div', { class: 'row mt' }, h('button', { class: 'btn pri', onclick: () => { history.replaceState(null, '', '#/endurance/' + encodeURIComponent(s.id) + '/next'); renderEnduHub(s.id, 'next'); } }, 'Voir les offres de la saison prochaine ▸')) : null);
    kids.push(h('div', { class: 'split mt' }, left, enduFeed(l.feed, 2)));
    box.replaceChildren(...kids);
  });
  return box;
}
const recAt = x => x ? [x.name, x.season].filter(Boolean).join(' · ') : null;
function comebackTile(cb) { return tile('Plus belle remontée', cb ? '+' + cb.gain : '—', cb ? 'P' + cb.from + ' → P' + cb.to + ' · ' + recAt(cb) : null); }
function circuitTable(list) {
  return h('table', { class: 'tb mt' }, h('tr', null, ['Circuit', 'Courses', 'Victoires', 'Podiums', 'Meilleur résultat', 'Meilleur tour'].map(x => h('th', null, x))),
    list.map(c => h('tr', null, h('td', null, c.flag ? flag(c.flag) : null, ' ', h('b', null, c.name)), h('td', null, String(c.races)), h('td', null, String(c.wins)), h('td', null, String(c.podiums)), h('td', { class: 'pos' }, c.best ? 'P' + c.best : 'AB'),
      h('td', { class: 'muted' }, c.lap ? c.lap.time + (c.lap.car ? ' · ' + c.lap.car : '') : '—'))));
}
let PALM_TAB = 'rec';
function enduPalmares(s) {
  const box = h('div', null, h('div', { class: 'muted' }, 'Chargement…'));
  safe(async () => {
    const c = await API.get('/v2/endurance/save/' + encodeURIComponent(s.id) + '/career');
    const t = c.stats.totals, r = c.stats.records;
    const titles = c.history.filter(x => x.champion).length + (c.over && c.review && c.review.champion ? 1 : 0);
    const draw = () => {
      const body = PALM_TAB === 'rec' ? h('div', null,
        h('div', { class: 'tiles' }, tile('Courses', String(t.races)), tile('Victoires', String(t.wins)), tile('Podiums', String(t.podiums)), tile('Poles', String(t.poles)), tile('Titres', String(titles)), tile('Abandons', String(t.dnf))),
        h('div', { class: 'tiles mt' }, tile('Victoires d\'affilée', String(r.winRun)), tile('Podiums d\'affilée', String(r.podRun)), tile('Arrivées d\'affilée', String(r.finishRun)), comebackTile(r.comeback),
          tile('Première victoire', r.firstWin ? r.firstWin.season : '—', r.firstWin && r.firstWin.name), tile('Premier podium', r.firstPodium ? 'P' + r.firstPodium.pos : '—', recAt(r.firstPodium))))
        : PALM_TAB === 'sea' ? (c.history.length ? h('table', { class: 'tb' }, h('tr', null, h('th', null, 'Année'), h('th', null, 'Classe'), h('th', null, 'Écurie'), h('th', null, 'Pos'), h('th', null, 'Victoires'), h('th', null, 'Podiums'), h('th', { style: { textAlign: 'right' } }, 'Points')),
          c.history.slice().reverse().map(x => h('tr', null, h('td', null, String(x.year)), h('td', null, clsBadge(x.cls)), h('td', null, x.team || x.carName || ''), h('td', { class: 'pos' }, 'P' + x.pos + (x.champion ? ' 🏆' : '')), h('td', null, String(x.wins)), h('td', null, String(x.podiums || 0)), h('td', { class: 'pts' }, String(x.points))))) : h('div', { class: 'empty' }, 'Ta première saison est en cours.'))
          : c.stats.circuits.length ? circuitTable(c.stats.circuits) : h('div', { class: 'empty' }, 'Tes circuits apparaîtront après ta première course.');
      box.replaceChildren(h('div', { class: 'row mb' }, [['rec', 'Records'], ['sea', 'Saisons passées'], ['cir', 'Par circuit']].map(([k, l]) => h('button', { class: 'btn sm' + (PALM_TAB === k ? ' pri' : ''), onclick: () => { PALM_TAB = k; draw(); } }, l))), body);
    };
    draw();
  });
  return box;
}
function enduCareerEnd(s) {
  const box = h('div', null, h('div', { class: 'muted' }, 'Chargement…'));
  safe(async () => {
    const c = await API.get('/v2/endurance/save/' + encodeURIComponent(s.id) + '/career');
    const r = c.review || {};
    const pv = t => '/img/car/' + encodeURIComponent(t.car) + '/' + encodeURIComponent(t.skin) + '/preview.jpg';
    const sign = (o, t) => safe(async () => {
      if (!confirm('Signer chez ' + t.team + ' (' + o.label + ') pour la saison ' + (c.year + 1) + ' ?')) return;
      await API.post('/v2/endurance/save/' + encodeURIComponent(s.id) + '/nextseason', { cls: o.cls, car: t.car, skin: t.skin });
      FX.play('ok'); toast('Saison ' + (c.year + 1) + ' : ' + t.team, true); renderEnduHub(s.id, 'next');
    });
    // tout sur un ecran : bilan en une ligne, puis une colonne d'offres par classe (4 ecuries au plus chacune)
    const wins = r.wins + ' victoire' + (r.wins > 1 ? 's' : '') + ' · ' + r.podiums + ' podium' + (r.podiums > 1 ? 's' : '');
    box.replaceChildren(
      h('div', { class: 'tiles' }, tile(r.champion ? 'Champion ' + c.year : 'Saison ' + c.year + ' · ' + ((ECLS[r.cls] || {}).label || ''), 'P' + r.pos + ' / ' + r.of, r.points + ' pts · ' + wins),
        tile('Réputation', c.rep + ' → ' + c.repAfter, c.repAfter >= c.rep ? 'en hausse' : 'en baisse'), tile('Saison prochaine', String(c.year + 1), c.dropped ? 'ton écurie ne prolonge pas' : 'choisis ton écurie ci-dessous')),
      h('div', { class: 'offers mt', 'data-paged': 'skip', style: { gridTemplateColumns: 'repeat(' + Math.max(1, c.offers.length) + ', minmax(0, 1fr))' } }, c.offers.map(o => h('div', { class: 'offer' + (o.open ? '' : ' locked'), style: { '--lc': o.color } },
        h('div', { class: 'row' }, h('span', { class: 'ecls', style: { '--c': o.color } }, o.label), h('span', { class: 'muted small' }, o.open ? o.teams.length + ' offre' + (o.teams.length > 1 ? 's' : '') : 'fermée')),
        o.open ? h('div', { class: 'col', 'data-paged': 'skip', style: { gap: '6px', marginTop: '10px' } }, o.teams.slice(0, 4).map(t => h('button', { class: 'oteam', onclick: () => sign(o, t) },
          h('img', { src: pv(t), alt: '', onerror: 'this.style.visibility="hidden"' }), h('span', null, h('b', null, t.team + (t.current ? ' (ton écurie)' : '')), h('small', null, t.carName + (t.number ? ' · #' + t.number : ''))), h('em', null, t.current ? 'Prolonger ▸' : 'Signer ▸'))))
          : h('div', { class: 'muted small mt' }, 'Il faut ' + o.need + ' de réputation (tu auras ' + c.repAfter + ').')))));
  });
  return box;
}

async function renderEnduSaves(cat) {
  const gt = cat === 'gt';
  const base = gt ? '#/gt' : '#/endurance';
  crumbs('Accueil', gt ? 'GT' : 'Endurance', 'Mes parties');
  catTheme(catColor(gt ? 'gt' : 'endurance'));
  const list = await enduSaves(gt ? 'gt' : 'endurance');
  view(h('h1', null, gt ? 'Mes parties de GT' : 'Mes parties d\'endurance'),
    list.length ? h('div', { class: 'col mt' }, list.map(s => h('div', { class: 'panel row savrow', style: { cursor: 'pointer' }, onclick: () => go('#/endurance/' + encodeURIComponent(s.id)) },
      h('span', { class: 'badge red' }, ({ quick: 'Course', career: 'Carrière' })[s.type] || 'Championnat'), h('div', { class: 'grow' }, h('div', { class: 'h', style: { fontSize: '18px' } }, s.name), h('div', { class: 'muted small' }, (s.summary || '') + (s.career ? ' · programme de carrière' : ''))),
      h('span', { class: 'muted small' }, new Date(s.updated).toLocaleString('fr-FR')))))
      : h('div', { class: 'empty mt' }, gt ? 'Aucune partie de GT pour l\'instant.' : 'Aucune partie d\'endurance pour l\'instant.'),
    h('div', { class: 'footer-actions' }, h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Accueil'),
      h('button', { class: 'btn', onclick: () => go(base + '/nouvelle/championship') }, 'Nouveau championnat'),
      h('button', { class: 'btn pri', onclick: () => go(base + '/nouvelle/quick') }, 'Nouvelle course ▸')));
}

// ------------------------------------------------------------------ bibliotheque et statistiques
const LIB = { tab: 'cars', cat: null, q: '', page: 0, tf: 'all', tq: '', tpage: 0 };
async function renderLibrary() {
  crumbs('Accueil', 'Bibliothèque');
  FX.setScene('showroom');
  const lib = await API.get('/v2/library');
  const G = (lib.groups || []).filter(g => (lib.cars[g.id] || []).length);
  if (!G.some(g => g.id === LIB.cat)) LIB.cat = (G.find(g => g.id === homeCat()) || G[0] || {}).id;
  const tracks = lib.tracks.flatMap(t => t.layouts.map(L => Object.assign({ track: t.id }, L))).sort((a, b) => String(a.name).localeCompare(String(b.name)));
  const slot = h('div', { class: 'fp-slot' });
  const drawCars = () => {
    const n = cpNorm(LIB.q), color = (G.find(g => g.id === LIB.cat) || {}).color;
    // une recherche porte sur toutes les voitures, sinon on montre la categorie choisie
    const list = n ? G.flatMap(g => lib.cars[g.id]).filter(c => cpNorm(c.name + ' ' + c.car + ' ' + (c.brand || '')).includes(n)) : (lib.cars[LIB.cat] || []);
    slot.replaceChildren(cpChips(G.map(g => [g.id, g.name, g.color, lib.cars[g.id].length]), n ? null : LIB.cat, id => { LIB.cat = id; LIB.q = ''; LIB.page = 0; draw(); }),
      cpPaged(list, c => h('div', { class: 'cp-card', tabindex: 0, onclick: () => libCar(c) }, h('div', { class: 'cp-img', style: { backgroundImage: 'url("' + (c.preview || '') + '")' } }), h('div', { class: 'cp-ti', title: c.name }, c.name),
        h('div', { class: 'muted small' }, [c.year, c.enduClass && ECLS[c.enduClass].label, c.liveries + ' livrée' + (c.liveries > 1 ? 's' : '')].filter(Boolean).join(' · ')), h('span', { class: 'cp-bar', style: { background: c.enduClass ? ECLS[c.enduClass].color : n ? '' : color } })),
      { state: LIB, key: 'page', w: 240, h: 190, count: x => x + ' voiture' + (x > 1 ? 's' : ''), empty: 'Aucune voiture ne correspond à ta recherche.' }));
  };
  const drawTracks = () => {
    const n = cpNorm(LIB.tq);
    const list = tracks.filter(t => (LIB.tf === 'all' || (LIB.tf === 'ai') === t.ai) && (!n || cpNorm(t.name + ' ' + t.track + ' ' + (t.country || '')).includes(n)));
    slot.replaceChildren(cpChips([['all', 'Tous', null, tracks.length], ['ai', 'Avec IA', null, tracks.filter(t => t.ai).length], ['noai', 'Sans IA', null, tracks.filter(t => !t.ai).length]], LIB.tf, id => { LIB.tf = id; LIB.tpage = 0; draw(); }),
      cpPaged(list, t => h('div', { class: 'cp-card', tabindex: 0, title: t.name, onclick: () => libTrack(t) }, h('div', { class: 'cp-img trk', style: { backgroundImage: 'url("' + cpOutline(t) + '")' } }), h('div', { class: 'cp-ti' }, t.name),
        h('div', { class: 'muted small' }, [t.country, cpLen(t), t.pitboxes ? t.pitboxes + ' stands' : ''].filter(Boolean).join(' · ')), t.ai ? null : h('span', { class: 'cp-badge' }, 'SANS IA')),
      { state: LIB, key: 'tpage', w: 220, h: 170, count: x => x + ' tracé' + (x > 1 ? 's' : ''), empty: 'Aucun circuit ne correspond à ta recherche.' }));
  };
  const draw = () => fullPage({ title: 'Bibliothèque', sub: 'Tout ce qui est installé dans Assetto Corsa. Choisis une voiture ou un circuit pour lancer une course avec.', st: LIB,
    tabs: [['cars', 'Voitures · ' + lib.counts.cars], ['tracks', 'Circuits · ' + lib.counts.tracks]],
    tools: LIB.tab === 'cars' ? cpSearch(LIB.q, 'Chercher parmi toutes les voitures…', v => { LIB.q = v; LIB.page = 0; drawCars(); }) : cpSearch(LIB.tq, 'Chercher un circuit…', v => { LIB.tq = v; LIB.tpage = 0; drawTracks(); }), redraw: () => draw() },
  tab => { (tab === 'tracks' ? drawTracks : drawCars)(); return slot; });
  draw();
  hintsUi();
}
// fiche d'une voiture ou d'un circuit : l'essentiel, et la course perso deja reglee dessus
function libSheet(img, cls, title, rows, pre) {
  FX.play('select');
  const ov = h('div', { class: 'overlay', onclick: e => { if (e.target === ov) ov.remove(); } });
  ov.append(h('div', { class: 'modal lb-m' }, h('div', { class: 'row' }, h('h2', { class: 'grow' }, title), h('button', { class: 'icob', title: 'Fermer', onclick: () => ov.remove() }, icon('close', 18))),
    h('div', { class: 'lb-img ' + cls, style: { backgroundImage: 'url("' + img + '")' } }), h('div', { class: 'kv mt' }, rows.filter(r => r[1]).flatMap(([k, v]) => [h('b', null, k), h('span', null, v)])),
    h('div', { class: 'row mt2' }, h('button', { class: 'btn', onclick: () => ov.remove() }, 'Fermer'), h('div', { class: 'grow' }), h('button', { class: 'btn pri', onclick: () => { ov.remove(); persoWith(pre); } }, 'Course perso avec ' + (pre.car ? 'cette voiture' : 'ce circuit') + ' ▸'))));
  document.body.append(ov);
}
function libCar(c) { libSheet(c.preview || '', '', c.name, [['Marque', c.brand], ['Année', c.year], ['Classe', c.enduClass && ECLS[c.enduClass].label], ['Livrées', String(c.liveries)], ['Dossier', c.car]], { car: c.car }); }
function libTrack(t) { libSheet(cpOutline(t), 'trk', t.name, [['Pays', t.country], ['Longueur', cpLen(t)], ['Stands', t.pitboxes && String(t.pitboxes)], ['Adversaires IA', t.ai ? 'Oui' : 'Non, ce tracé n\'a pas de trajectoire pour les IA'], ['Dossier', t.track + (t.layout ? ' / ' + t.layout : '')]], { track: t.track, layout: t.layout }); }

let STATS_TAB = 'bilan';
async function renderStats() {
  crumbs('Accueil', 'Statistiques');
  FX.setScene('options');
  const [st, rec] = await Promise.all([API.get('/v2/stats'), API.get('/v2/records'), catList()]);
  const cats = CATS.filter(c => st[c.id]).map(c => ({ id: c.id, name: c.name, color: c.color }));
  if (st.perso) cats.push({ id: 'perso', name: 'Course perso', color: '#9aa3b5' });
  const nameOf = id => (cats.find(c => c.id === id) || {}).name || '';
  const t = rec.totals, r = rec.records;
  const body = h('div', { class: 'mt' });
  const tabs = h('div', { class: 'tabs' });
  const best = x => [x ? String(x.n) : '—', x ? [nameOf(x.cat), x.where].filter(Boolean).join(' · ') : null];
  const draw = () => {
    tabs.replaceChildren(...[['bilan', 'Bilan'], ['rec', 'Records'], ['cir', 'Par circuit']].map(([k, l]) => h('div', { class: 'tab' + (STATS_TAB === k ? ' on' : ''), onclick: () => { STATS_TAB = k; draw(); } }, l)));
    if (STATS_TAB === 'cir') return body.replaceChildren(circuitTable(rec.circuits));
    if (STATS_TAB === 'rec') {
      const fav = rec.circuits.slice().sort((a, b) => b.wins - a.wins)[0];
      const cat = cats.slice().sort((a, b) => st[b.id].wins - st[a.id].wins)[0];
      return body.replaceChildren(h('div', { class: 'tiles' }, tile('Titres', String(rec.titles)), tile('Victoires d\'affilée', ...best(r.winRun)), tile('Podiums d\'affilée', ...best(r.podRun)), tile('Arrivées d\'affilée', ...best(r.finishRun))),
        h('div', { class: 'tiles mt' }, comebackTile(r.comeback), tile('Meilleurs tours en course', String(t.fastest), 'monoplaces'), tile('Circuit fétiche', fav && fav.wins ? fav.name : '—', fav && fav.wins ? fav.wins + ' victoire' + (fav.wins > 1 ? 's' : '') : null),
          tile('Catégorie favorite', cat && st[cat.id].wins ? cat.name : '—', cat && st[cat.id].wins ? st[cat.id].wins + ' victoire' + (st[cat.id].wins > 1 ? 's' : '') : null)));
    }
    body.replaceChildren(h('div', { class: 'tiles' }, tile('Courses', String(t.races)), tile('Victoires', String(t.wins)), tile('Podiums', String(t.podiums)), tile('Poles', String(t.poles)), tile('Titres', String(rec.titles)), tile('Abandons', String(t.dnf))),
      h('table', { class: 'tb mt2' }, h('tr', null, h('th', null, 'Catégorie'), ...['Courses', 'Victoires', 'Podiums', 'Poles', 'Titres', 'Abandons', 'Meilleur', '% podiums'].map(x => h('th', null, x))),
        cats.map(c => { const x = st[c.id]; return h('tr', null, h('td', null, h('span', { class: 'cdot', style: { background: c.color } }), h('b', null, c.name)), h('td', null, String(x.races)), h('td', null, String(x.wins)), h('td', null, String(x.podiums)), h('td', null, String(x.poles)), h('td', null, String(x.titles || 0)), h('td', null, String(x.dnf)),
          h('td', { class: 'pos' }, x.best ? 'P' + x.best : '—'), h('td', null, x.races ? Math.round(100 * x.podiums / x.races) + ' %' : '—')); })));
  };
  view(h('h1', null, 'Statistiques'),
    h('div', { class: 'sub' }, 'Toutes catégories et toutes saisons confondues. En endurance et en GT, les résultats comptent dans ta classe.'),
    cats.length ? [tabs, body] : emptyBox('Pas encore de statistiques', 'Victoires, podiums et poles apparaîtront ici après ta première course.', 'Lancer une course', '#/course-perso'),
    h('div', { class: 'footer-actions' }, h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Accueil')));
  if (cats.length) draw();
}

// ------------------------------------------------------------------ packs de categories et regles par categorie
let ASKED_CATS = false;
// categorie d'une saison choisie dans un assistant (series:F2:voiture -> f2 ; saisons F1 -> f1)
function packCat(id) { const m = /^series:([A-Z0-9]+):/.exec(String(id || '')); return LEVEL_CAT[m ? m[1] : 'F1'] || 'f1'; }
// copie les regles de la categorie dans les reglages d'une nouvelle partie (modifiables ensuite dans le formulaire)
async function catRulesInto(st, cat) {
  let r = null;
  try { r = await API.get('/v2/rules?cat=' + encodeURIComponent(cat)); } catch (e) { return null; }
  for (const f of r.fields) {
    const v = r.values[f.key];
    if (v === undefined) continue;
    if (f.assist) st.assists = Object.assign({}, st.assists || {}, { [f.key]: v ? 1 : 0 });
    else st[f.key] = v;
  }
  if (cat !== 'f1') st.sprints = false;
  st.ruleCat = cat;
  return Object.assign({ name: catById(cat).name }, r);
}
function rulesNote(r, career) {
  if (!r) return null;
  return h('div', { class: 'rulenote', style: { '--cc': catColor(r.cat) } }, h('b', null, 'Règles ' + r.name + (r.custom ? ' (les tiennes)' : '')),
    h('span', null, career ? ' appliquées à ta première saison, puis celles de chaque catégorie quand tu montes. ' : ' déjà appliquées ci-dessous, tu peux encore les changer pour cette partie. '),
    h('a', { href: '#/categories', onclick: e => { e.preventDefault(); rulesModal(r.cat); } }, 'Modifier les règles de la catégorie'));
}
function ruleField(f, vals) {
  const set = v => { vals[f.key] = v; };
  if (f.type === 'bool') return seg([[true, 'Oui'], [false, 'Non']], vals[f.key] === true, v => set(v === true || v === 'true'));
  if (f.type === 'num') return h('input', { type: 'number', min: f.min, max: f.max, value: vals[f.key], onchange: e => set(+e.target.value) });
  return selectEl(f.options, vals[f.key], set);
}
async function rulesModal(cat) {
  const C = catById(cat);
  const r = await API.get('/v2/rules?cat=' + encodeURIComponent(cat));
  const vals = Object.assign({}, r.values);
  const ov = h('div', { class: 'overlay', onclick: e => { if (e.target === ov) ov.remove(); } });
  const form = h('div', { class: 'rform' });
  const drawForm = () => form.replaceChildren(...r.fields.map(f => h('label', { class: 'f' + (vals[f.key] !== r.preset[f.key] ? ' chg' : '') }, f.label, ruleField(f, vals))));
  drawForm();
  const save = async reset => {
    const out = await API.post('/v2/rules', reset ? { cat, reset: true } : { cat, values: vals });
    Object.assign(r, out); Object.assign(vals, out.values); drawForm();
    toast(reset ? 'Règles ' + C.name + ' remises par défaut' : 'Règles ' + C.name + ' enregistrées', true);
    if (!reset) ov.remove();
  };
  ov.append(h('div', { class: 'modal rmodal', style: { '--cc': C.color } },
    h('div', { class: 'row' }, h('div', { class: 'grow' }, h('div', { class: 'gm-k' }, 'Règles de course'), h('h2', null, C.name)), h('button', { class: 'icob', title: 'Fermer', onclick: () => ov.remove() }, icon('close', 18))),
    h('div', { class: 'rcols' },
      h('div', { class: 'rinfo' }, h('h3', null, 'Le règlement'), h('div', { class: 'kv mt' }, r.info.map(([k, v]) => [h('b', null, k), h('span', null, v)]).flat()),
        h('p', { class: 'muted small mt' }, 'Ces règles sont reprises à chaque nouvelle partie ' + C.name + '. Tu peux toujours les changer partie par partie. La voiture de sécurité et la météo qui change restent à part.')),
      h('div', null, h('h3', null, 'Réglages de course'), form)),
    h('div', { class: 'row mt' }, h('button', { class: 'btn ghost', onclick: () => safe(() => save(true)) }, 'Revenir au réglage par défaut'), h('div', { class: 'grow' }),
      h('button', { class: 'btn', onclick: () => ov.remove() }, 'Annuler'), h('button', { class: 'btn pri', onclick: () => safe(() => save(false)) }, 'Enregistrer'))));
  document.body.append(ov);
}
// contenu du pack : voitures attendues, ce qui est installe, liens pour trouver le reste ; retrait / remise des voitures
async function packItemsModal(cat, onDone) {
  const C = catById(cat);
  const d = await API.get('/v2/packs/items?cat=' + encodeURIComponent(cat));
  const per = 9;
  let page = 0;
  const ov = h('div', { class: 'overlay', onclick: e => { if (e.target === ov) ov.remove(); } });
  const list = h('div', { class: 'pklist' });
  const pager = h('div', { class: 'row pkpager' });
  const pages = Math.max(1, Math.ceil(d.items.length / per));
  function draw() {
    list.replaceChildren(...d.items.slice(page * per, page * per + per).map(it => h('div', { class: 'pkit' + (it.ok ? ' ok' : it.part ? ' part' : '') },
      h('span', { class: 'st' }, it.ok ? '✓' : it.part ? '½' : '—'), h('div', { class: 'grow' }, h('b', null, it.label), h('div', { class: 'muted small', title: it.note || '' }, it.note || '')),
      !it.ok && it.link ? h('a', { class: 'btn sm', href: '#', onclick: e => { e.preventDefault(); API.post('/open-url', { url: it.link }).catch(() => window.open(it.link)); } }, 'Chercher ↗') : null)));
    pager.replaceChildren(...(pages > 1 ? [h('button', { class: 'btn sm', disabled: page === 0, onclick: () => { page--; draw(); } }, '‹'), h('span', { class: 'muted' }, (page + 1) + ' / ' + pages), h('button', { class: 'btn sm', disabled: page >= pages - 1, onclick: () => { page++; draw(); } }, '›')] : []));
  }
  draw();
  const act = async (url, msg) => {
    const r = await API.post(url, { cat });
    ov.remove(); toast(msg(r), true); catList(true); if (onDone) onDone();
  };
  ov.append(h('div', { class: 'modal rmodal', style: { '--cc': C.color } },
    h('div', { class: 'row' }, h('div', { class: 'grow' }, h('div', { class: 'gm-k' }, 'Voitures du pack'), h('h2', null, C.name)), h('button', { class: 'icob', title: 'Fermer', onclick: () => ov.remove() }, icon('close', 18))),
    h('p', { class: 'muted small' }, cat === 'endurance' || cat === 'gt' ? 'Toutes les voitures d\'endurance reconnues sur ton PC, rangées par classe d\'après leur nom et leurs tags.'
      : 'Les voitures que le launcher sait utiliser pour cette catégorie. Les mods ne peuvent pas être téléchargés automatiquement : « Chercher » ouvre une recherche, puis glisse le zip dans Content Manager.'),
    list, pager,
    h('div', { class: 'row mt' },
      d.removed.length ? h('button', { class: 'btn pri', onclick: () => safe(() => act('/v2/packs/restore', r => r.back + ' voiture' + (r.back > 1 ? 's' : '') + ' remise' + (r.back > 1 ? 's' : '') + ' dans le jeu')) }, 'Remettre les ' + d.removed.length + ' voitures retirées') : null,
      cat !== 'f1' && d.cars.length ? h('button', { class: 'btn ghost', title: 'Déplacées dans content\\_ac_paddock_retirees\\cars : rien n\'est effacé, « Remettre » les replace.', onclick: () => {
        if (confirm('Retirer les ' + d.cars.length + ' voitures ' + C.name + ' du jeu ?\n\nElles sont déplacées dans content\\_ac_paddock_retirees\\cars (rien n\'est effacé) et la catégorie est masquée. Les voitures utilisées par une autre catégorie affichée restent en place.'))
          safe(() => act('/v2/packs/remove', r => r.moved + ' voiture' + (r.moved > 1 ? 's' : '') + ' retirée' + (r.moved > 1 ? 's' : '') + (r.kept ? ' · ' + r.kept + ' gardée' + (r.kept > 1 ? 's' : '') + ' (autre catégorie)' : '')));
      } }, 'Retirer ces voitures du jeu') : null,
      h('div', { class: 'grow' }), h('button', { class: 'btn', onclick: () => ov.remove() }, 'Fermer'))));
  document.body.append(ov);
}
function packStatus(c) {
  if (c.enabled) return ['on', 'Affichée'];
  if (c.available) return ['det', 'Détectée · masquée'];
  if (c.removed) return ['off', 'Voitures retirées'];
  return ['off', 'Pas installée'];
}
async function renderPacks() {
  crumbs('Accueil', 'Catégories');
  FX.setScene('options');
  const d = await API.get('/v2/packs');
  const toggle = async (c, on) => {
    await API.post('/v2/packs/enabled', { enabled: { [c.id]: on } });
    await catList(true); FX.play('select'); renderPacks();
  };
  view(h('h1', null, 'Catégories'),
    h('div', { class: 'sub' }, 'Le launcher regarde les voitures installées et reconnaît les catégories jouables. Affiche seulement celles que tu utilises, règle leurs règles de course, ou retire leurs voitures du jeu.'),
    h('div', { class: 'pkgrid' }, d.cats.map((c, i) => {
      const [k, label] = packStatus(c);
      return h('div', { class: 'pkcard ' + k, style: { '--cc': c.color, animationDelay: (0.03 * i) + 's' } },
        h('i', { class: 'band' }),
        h('div', { class: 'pkt' }, h('div', { class: 'nm' }, c.name), h('span', { class: 'pst ' + k }, label)),
        h('div', { class: 'pkn' }, h('b', null, c.cars), ' voiture' + (c.cars > 1 ? 's' : '') + ' reconnue' + (c.cars > 1 ? 's' : '')),
        h('div', { class: 'muted small' }, c.id === 'endurance' || c.id === 'gt' ? (c.have + ' modèle' + (c.have > 1 ? 's' : '') + ' installé' + (c.have > 1 ? 's' : '')) : (c.have + ' / ' + c.total + (c.id === 'f1' ? ' saisons et voitures' : ' voitures du pack'))),
        h('div', { class: 'muted small' }, 'Règles : ' + (c.rulesCustom ? 'les tiennes' : 'réglage par défaut')),
        h('div', { class: 'pkb' },
          c.enabled ? h('button', { class: 'btn sm', onclick: () => safe(() => toggle(c, false)) }, 'Masquer')
            : h('button', { class: 'btn sm pri', disabled: !c.available, title: c.available ? '' : 'Installe d\'abord une voiture de cette catégorie', onclick: () => safe(() => toggle(c, true)) }, 'Afficher'),
          h('button', { class: 'btn sm', onclick: () => safe(() => rulesModal(c.id)) }, 'Règles'),
          h('button', { class: 'btn sm', onclick: () => safe(() => packItemsModal(c.id, renderPacks)) }, 'Voitures')));
    })),
    h('div', { class: 'footer-actions' }, h('button', { class: 'btn ghost', onclick: () => go('#/') }, '◂ Accueil'), h('button', { class: 'btn pri', onclick: () => go('#/trouver') }, 'Trouver des saisons et des voitures ▸')));
  hintsUi();
}
// « Trouver » : saisons, categories et voitures connues (installees ou non), tri par voitures recommandees
const FIND = { q: '', cat: '', sort: 'reco', page: 0, src: 'launcher' };
// source de la recherche : ce que le launcher connait, ou les canaux Telegram de l'utilisateur (ui/telegram.js)
const findSrc = () => seg([['launcher', 'Launcher'], ['tg', 'Telegram']], FIND.src, v => { FIND.src = v; FX.play('tab'); safe(() => renderFinder()); });
async function renderFinder(q0) {
  if (FIND.src === 'tg' && typeof renderTgFinder === 'function') { if (q0) { TGF.q = q0; TGF.page = 0; } return renderTgFinder(findSrc()); }
  crumbs('Accueil', 'Catégories', 'Trouver');
  FX.setScene('showroom');
  if (q0) { FIND.q = q0; FIND.page = 0; }
  const input = h('input', { type: 'search', class: 'fdq', placeholder: 'Ex. : F1 2005, F2, IndyCar, hypercar, Ferrari 2010…', value: FIND.q });
  const chips = h('div', { class: 'chips fdcats' });
  const sorts = h('div');
  const res = h('div', { class: 'fdres' });
  const info = h('div', { class: 'muted small' });
  let T = null, seq = 0;
  async function load() {
    const my = ++seq;
    const per = window.innerHeight < 820 ? 8 : 12;
    const r = await API.get('/v2/packs/find?q=' + encodeURIComponent(FIND.q) + '&cat=' + FIND.cat + '&sort=' + FIND.sort + '&page=' + FIND.page + '&per=' + per);
    if (my !== seq) return;
    chips.replaceChildren(...[['', 'Tout']].concat(CATS.map(c => [c.id, TAB_NAME[c.short] || c.short])).map(([id, l]) => h('button', { class: 'chip' + ((FIND.cat || '') === id || (!FIND.cat && r.cat === id && id) ? ' on' : ''), style: id ? { '--cc': catColor(id) } : null,
      onclick: () => { FIND.cat = FIND.cat === id ? '' : id; FIND.page = 0; FX.play('tab'); load(); } }, l)));
    sorts.replaceChildren(seg([['reco', 'Recommandées'], ['year', 'Plus récentes'], ['installed', 'Installées'], ['missing', 'À installer']], FIND.sort, v => { FIND.sort = v; FIND.page = 0; load(); }));
    info.replaceChildren(r.total + ' résultat' + (r.total > 1 ? 's' : '') + (r.catName ? ' en ' + r.catName : '') + (r.year ? ' · ' + r.year : '') + ' · « Recommandées » : studios connus pour la qualité de leurs voitures (RSS, VRC, Kunos), puis ce qui est déjà installé.');
    const card = it => {
      const done = it.total ? it.have >= it.total : it.have > 0;
      const stTxt = it.kind === 'class' ? (it.have ? it.have + ' installée' + (it.have > 1 ? 's' : '') : 'aucune installée') : done ? 'Installée' : it.total > 1 && it.have ? it.have + ' / ' + it.total + ' installées' : 'Pas installée';
      return h('div', { class: 'fdcard' + (done ? ' ok' : ''), style: { '--cc': it.color || '#777' } }, h('i', { class: 'band' }),
        h('div', { class: 'fdtop' }, h('span', { class: 'fdk' }, it.kind === 'season' ? 'Saison' : it.kind === 'class' ? 'Classe' : 'Voiture'), h('span', { class: 'fdcat' }, it.catName || ''), it.reco ? h('span', { class: 'fdreco', title: 'Studio reconnu pour la qualité de ses voitures' }, '★ Recommandée') : null),
        h('div', { class: 'fdt', title: it.title }, it.title),
        h('div', { class: 'muted small' }, [it.year, it.studio].filter(Boolean).join(' · ')),
        h('div', { class: 'muted small fdsub', title: it.sub || '' }, it.sub || ''),
        h('div', { class: 'fdb' }, h('span', { class: 'fdst' + (done ? ' ok' : '') }, (done ? '✓ ' : '') + stTxt), h('div', { class: 'grow' }),
          !done && it.link ? h('a', { class: 'btn sm', href: '#', onclick: e => { e.preventDefault(); API.post('/open-url', { url: it.link }).catch(() => window.open(it.link)); } }, 'Chercher ↗') : null,
          !done && it.kind !== 'class' ? h('button', { class: 'btn sm', title: 'Chercher dans mes canaux Telegram', onclick: () => { FIND.src = 'tg'; TGF.q = it.title + (it.kind === 'season' && it.year && !String(it.title).includes(it.year) ? ' ' + it.year : ''); TGF.page = 0; safe(() => renderFinder()); } }, 'Telegram') : null,
          it.catAvailable && !it.catEnabled ? h('button', { class: 'btn sm pri', onclick: () => safe(async () => { await API.post('/v2/packs/enabled', { enabled: { [it.cat]: true } }); await catList(true); toast(it.catName + ' affichée sur l\'accueil', true); load(); }) }, 'Afficher ' + (CATS.find(c => c.id === it.cat) || {}).short) : null,
          h('button', { class: 'btn sm', title: 'Règles de course de la catégorie', onclick: () => safe(() => rulesModal(it.cat)) }, 'Règles')));
    };
    res.replaceChildren(r.items.length ? h('div', { class: 'fdgrid' }, r.items.map(card)) : h('div', { class: 'empty' }, 'Rien de connu pour « ' + FIND.q + ' » dans le launcher.'),
      h('div', { class: 'row pkpager' },
        r.pages > 1 ? [h('button', { class: 'btn sm', disabled: r.page === 0, onclick: () => { FIND.page--; load(); } }, '‹'), h('span', { class: 'muted' }, (r.page + 1) + ' / ' + r.pages), h('button', { class: 'btn sm', disabled: r.page >= r.pages - 1, onclick: () => { FIND.page++; load(); } }, '›')] : null,
        r.web ? h('a', { class: 'btn sm ghost', href: '#', onclick: e => { e.preventDefault(); API.post('/open-url', { url: r.web }).catch(() => window.open(r.web)); } }, 'Chercher « ' + FIND.q + ' » sur Internet ↗') : null));
  }
  input.addEventListener('input', () => { FIND.q = input.value; FIND.page = 0; clearTimeout(T); T = setTimeout(() => safe(load), 250); });
  await catList();
  view(h('h1', null, 'Trouver'),
    h('div', { class: 'sub' }, 'Saisons, catégories et voitures que le launcher sait utiliser, installées ou non. « Telegram » cherche le mod dans tes canaux et l\'installe pour toi ; « Chercher » ouvre une recherche sur Internet.'),
    h('div', { class: 'row fdbar' }, findSrc(), input, sorts), chips, info, res,
    h('div', { class: 'footer-actions' }, h('button', { class: 'btn ghost', onclick: () => go('#/categories') }, '◂ Catégories')));
  await load();
  input.focus();
  hintsUi();
}
// premiere fois (ou nouvelles voitures) : quelles categories afficher ?
async function askCatsModal(tries) {
  // une autre fenetre est ouverte (verification de l'installation…) : on attend qu'elle se ferme
  if (document.querySelector('.overlay')) { if ((location.hash || '#/') === '#/' && (tries || 0) < 200) setTimeout(() => safe(() => askCatsModal((tries || 0) + 1)), 1500); return; }
  if ((location.hash || '#/') !== '#/') { ASKED_CATS = false; return; }
  const d = await API.get('/v2/packs');
  const ask = d.cats.filter(c => c.ask);
  if (!ask.length) return;
  const pick = Object.fromEntries(ask.map(c => [c.id, true]));
  const ov = h('div', { class: 'overlay' });
  ov.append(h('div', { class: 'modal rmodal askcats' },
    h('div', { class: 'gm-k' }, 'Contenu reconnu'), h('h2', null, ask.length > 1 ? 'Nouvelles catégories détectées' : 'Nouvelle catégorie détectée'),
    h('p', { class: 'muted' }, 'Des voitures de ces catégories sont installées. Coche celles que tu veux voir sur l\'accueil, avec leurs règles de course. Tu pourras changer d\'avis dans Menu › Catégories.'),
    h('div', { class: 'askgrid' }, ask.map(c => h('label', { class: 'askc', style: { '--cc': c.color } }, h('input', { type: 'checkbox', checked: true, onchange: e => { pick[c.id] = e.target.checked; } }),
      h('span', { class: 'grow' }, h('b', null, c.name), h('span', { class: 'muted small' }, ' · ' + c.cars + ' voiture' + (c.cars > 1 ? 's' : '')))))),
    h('div', { class: 'row mt' }, h('div', { class: 'grow' }),
      h('button', { class: 'btn pri', onclick: () => safe(async () => {
        const all = Object.assign({}, pick);
        if (!d.cats.some(c => (c.enabled && !c.ask) || all[c.id])) { toast('Garde au moins une catégorie'); return; }
        await API.post('/v2/packs/enabled', { enabled: all }); ov.remove(); await catList(true); renderHome();
      }) }, 'Valider'))));
  document.body.append(ov);
}

// ------------------------------------------------------------------ routes ajoutees au routeur de app.js
function catRoute(hsh) {
  let m;
  if ((m = hsh.match(/^#\/(endurance|gt)\/nouvelle\/(quick|championship|career)$/))) return () => renderEnduNew(m[2], m[1]);
  if ((m = hsh.match(/^#\/(endurance|gt)\/carriere$/))) return () => renderEnduCareers(m[1]);
  // carriere pilote lancee depuis une categorie de monoplace : parcours, voitures et carrieres de cette categorie
  if ((m = hsh.match(/^#\/carriere\/(\w+)$/)) && CAT_LEVEL[m[1]]) return () => { CAREER_CAT = m[1]; catTheme(catColor(m[1])); return renderCareer(); };
  if (hsh === '#/carriere') return () => { CAREER_CAT = null; return renderCareer(); };
  if ((m = hsh.match(/^#\/(endurance|gt)\/parties$/))) return () => renderEnduSaves(m[1]);
  if ((m = hsh.match(/^#\/endurance\/([^/]+)(?:\/(\w+))?$/))) return () => renderEnduHub(decodeURIComponent(m[1]), m[2]);
  // championnat / course rapide lances depuis l'ecran d'une categorie : le championnat est impose
  if ((m = hsh.match(/^#\/(championnat|rapide)\/(\w+)$/)) && CAT_LEVEL[m[2]]) return () => { PRESET_LEVEL = CAT_LEVEL[m[2]]; catTheme(catColor(m[2])); return m[1] === 'rapide' ? renderQuick() : renderChampionship(); };
  if (hsh === '#/course-perso') return renderPerso;
  if ((m = hsh.match(/^#\/showroom\/([^/]+)$/))) return () => renderShowroomCar(decodeURIComponent(m[1]));
  if (hsh === '#/categories') return renderPacks;
  if (hsh === '#/trouver' || hsh.startsWith('#/trouver?')) return () => renderFinder(decodeURIComponent((hsh.split('?q=')[1] || '')));
  if (hsh === '#/bibliotheque') return renderLibrary;
  if (hsh === '#/stats') return renderStats;
  return null;
}
// les autres pages reprennent la couleur de la categorie choisie sur l'ecran principal
window.addEventListener('hashchange', () => { if ((location.hash || '#/') !== '#/') bgStage(null); if ((location.hash || '#/') !== '#/' && !/^#\/(endurance|gt|championnat\/|rapide\/|carriere\/|partie\/)/.test(location.hash)) catTheme(catColor(homeCat())); setTimeout(hintsUi, 50); });
