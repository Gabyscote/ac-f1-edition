'use strict';
// Barre du haut (onglets des categories), barre des touches et musique en cours.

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
  // volant regle pour les menus : ses propres boutons, dessines ; sinon les lettres de la manette
  const vol = (() => { try { return PAD.pads().filter(g => g.mapping !== 'standard' && PAD.carte(g)).map(g => ({ dev: PAD.appareil(g), m: PAD.carte(g) }))[0]; } catch (e) { return null; } })();
  const v = (acts, label) => { const l = vol && acts.map(a => vol.m[a]).filter(x => x && x.b != null); return l && l.length === acts.length ? h('span', { class: 'hint' }, l.map(x => symbole({ dev: vol.dev, b: x.b }, 26)), label) : null; };
  const out = vol
    ? [v(['ok'], 'Sélectionner'), home ? null : v(['back'], 'Retour'), home ? v(['prevTab', 'nextTab'], 'Catégorie') : tabs ? v(['prevTab', 'nextTab'], 'Onglet') : null, k(['M'], 'Menu')]
    : pad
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
