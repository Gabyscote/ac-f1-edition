'use strict';
// Menu general : bouton MENU en haut, touche M, bouton Start de la manette.

// ------------------------------------------------------------------ menu general
const GMENU = [
  ['Jouer', [['perso', 'Course perso', '#/course-perso', 'Toutes les voitures, tous les circuits'], ['wheel', 'Course libre', '#/course-libre', 'Seul en piste, sans adversaire'], ['clock', 'Contre-la-montre', '#/contre-la-montre', 'Bats ton fantôme'], ['flag', 'Défis', '#/defis', 'Des situations courtes, des médailles'], ['champ', 'Championnat sur mesure', '#/sur-mesure', 'Tes voitures, tes circuits, ton barème'], ['multi', 'Multijoueur', '#/multi', 'En direct ou carrière à deux'], ['saves', 'Mes parties', '#/parties', 'Reprendre, ranger, supprimer']]],
  ['Mon garage', [['car', 'Showroom', '#/showroom', 'Tes voitures et leurs livrées'], ['photo', 'Mode photo', '#/mode-photo', 'Place des voitures et photographie-les'], ['driver', 'Mon pilote', '#/pilote', 'Nom, numéro et casque'], ['stats', 'Statistiques', '#/stats', 'Victoires, titres et records'], ['track', 'Où je perds du temps', '#/temps-perdu', 'Tes virages à travailler'], ['play', 'Moments forts', '#/moments', 'Dépassements et accrochages en replay'], ['book', 'Bibliothèque', '#/bibliotheque', 'Voitures et circuits installés']]],
  ['Contenu', [['search', 'Trouver', '#/trouver', 'Chercher voitures et circuits'], ['box', 'Installer un mod', '#/installer', 'Glisse un zip ou un dossier'], ['saves', 'Ce qui manque', '#/contenu', 'Saisons et circuits à compléter']]],
  ['Options', [['settings', 'Réglages', '#/reglages', 'Course, volant, touches, image, règles'], ['ai', 'Analyse des IA', '#/analyse-ia', 'Leur niveau face à toi'], ['diag', 'Diagnostic', '#/diag', 'Ce que le launcher a trouvé']]],
];
// tous les reglages au meme endroit : ces pages partagent une barre, en haut
const OPTIONS = [['#/reglages', 'Course et launcher'], ['#/volant', 'Volant et caméras'], ['#/touches', 'Touches'], ['#/ia', 'Pilotage des IA'], ['#/graphismes', 'Graphismes'], ['#/affichage', 'Affichage en course'], ['#/categories', 'Catégories et règles']];
const optNav = () => h('div', { class: 'optnav' }, OPTIONS.map(([href, t]) => h('button', { class: 'cp-chip' + (location.hash === href ? ' on' : ''), onclick: () => { FX.play('tab'); go(href); } }, t)));
// modes de la categorie choisie, en premiere colonne du menu general
function catSection() {
  const c = catById(homeCat());
  return [c.name, (c.modes || []).filter(k => !HOME_COMMON.includes(k)).map(k => { const M = MODES[k]; return [M.ic, M.t(c), M.href(c), { career: 'Saison après saison', myteam: 'Crée et dirige ton équipe', quick: 'Une course, tout de suite', 'endu-quick': 'Une course, tout de suite' }[k] || 'Une saison complète']; }), c.color];
}
function openMenu() {
  if (document.querySelector('.gmenu')) { closeMenu(); return; }
  FX.play('select');
  const here = location.hash || '#/';
  const ov = h('div', { class: 'overlay gmenu-ov', onclick: e => { if (e.target === ov) closeMenu(); } });
  const item = ([ic, t, href, d]) => h('button', { class: 'gm-i' + (here === href ? ' on' : ''), onclick: () => { closeMenu(); go(href); } }, icon(ic, 22), h('span', null, h('b', null, t), h('small', null, d)));
  const pane = h('aside', { class: 'gmenu' },
    h('div', { class: 'gm-head' }, h('div', { class: 'gm-t' }, 'Menu'),
      h('div', { class: 'gm-tools' }, h('button', { class: 'btn', onclick: () => { closeMenu(); go('#/'); } }, icon('home', 17), 'Accueil'),
        h('button', { class: 'btn', onclick: e => { toggleMusic(); e.currentTarget.lastChild.textContent = FX.musicWanted ? 'Couper la musique' : 'Remettre la musique'; } }, icon('sound', 17), h('span', null, FX.musicWanted ? 'Couper la musique' : 'Remettre la musique')),
        h('button', { class: 'btn', onclick: () => { toggleFull(); closeMenu(); } }, icon('full', 17), 'Plein écran'),
        h('button', { class: 'icob', title: 'Fermer (Échap)', onclick: closeMenu }, icon('close', 18)))),
    h('div', { class: 'gm-cols' }, [catSection()].concat(GMENU).map(([sec, items, color]) => h('section', { style: color ? { '--gc': color } : null }, h('div', { class: 'gm-sec' }, sec), items.map(item)))),
    h('div', { class: 'gm-foot' }, $('#stLeft') ? $('#stLeft').textContent : '', ' · ', STATE && STATE.version ? 'v' + STATE.version : ''));
  ov.append(pane);
  document.body.append(ov);
  requestAnimationFrame(() => { ov.classList.add('on'); const f = pane.querySelector('.gm-i.on') || pane.querySelector('.gm-i'); if (f) f.focus(); });
}
function closeMenu() { const ov = document.querySelector('.gmenu-ov'); if (!ov) return; ov.classList.remove('on'); setTimeout(() => ov.remove(), 220); }
window.addEventListener('keydown', e => {
  const t = document.activeElement || {};
  if (t.matches && t.matches('input, textarea, select')) return;
  if (e.key === 'Escape' && document.querySelector('.gmenu')) { e.preventDefault(); e.stopImmediatePropagation(); closeMenu(); return; }
  if ((e.key === 'm' || e.key === 'M') && !e.ctrlKey && !e.metaKey && !e.altKey && (!document.querySelector('.overlay') || document.querySelector('.gmenu'))) { e.preventDefault(); openMenu(); }
}, true);
