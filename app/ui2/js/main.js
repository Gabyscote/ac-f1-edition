// Nouvelle interface : navigation et rail lateral. Les ecrans sont dans screens/.
import { api, h, icon, setCat, view, guard, CAT_COLORS } from './core.js';
import { home } from './screens/home.js';
import { category } from './screens/category.js';
import { enduranceNew } from './screens/endurance-new.js';
import { enduranceHub } from './screens/endurance-hub.js';
import { library } from './screens/library.js';
import { stats } from './screens/stats.js';

export const state = { home: null };
let stopPoll = null;
export function onLeave(fn) { stopPoll = fn; }

async function loadHome() { state.home = await api.get('/v2/home'); renderRail(); return state.home; }

function renderRail() {
  const rail = document.getElementById('rail');
  const cur = location.hash || '#/';
  const link = (href, label, ic, extra) => h('a', Object.assign({ class: 'nav', href, 'aria-current': cur === href || (href !== '#/' && cur.startsWith(href)) ? 'page' : null }, extra || {}), ic, h('span', null, label));
  const cats = (state.home && state.home.categories) || [];
  const p = (state.home && state.home.profile) || {};
  rail.replaceChildren(
    h('a', { class: 'brand', href: '#/' }, h('b', null, 'AC F1 EDITION'), h('span', null, state.home ? 'v' + state.home.version : '')),
    link('#/', 'Accueil', icon('home')),
    h('h2', null, 'Catégories'),
    ...cats.map(c => link('#/c/' + c.id, c.name, h('span', { class: 'swatch', style: { '--c': c.color } }))),
    h('h2', null, 'Outils'),
    link('#/bibliotheque', 'Bibliothèque', icon('book')),
    link('#/stats', 'Statistiques', icon('chart')),
    h('div', { class: 'sp' }),
    h('a', { class: 'nav', href: '/' }, icon('old'), h('span', null, 'Ancienne interface')),
    h('a', { class: 'pilot', href: '/#/pilote', title: 'Mon pilote (ancienne interface)' }, h('span', { class: 'no num' }, p.number || ''), h('span', null, p.name || 'Pilote')),
  );
}

async function route() {
  if (stopPoll) { try { stopPoll(); } catch (e) { /* */ } stopPoll = null; }
  const hash = location.hash || '#/';
  if (!state.home) await guard(loadHome);
  renderRail();
  let m;
  try {
    if (hash === '#/' || hash === '') { setCat('f1'); return await home(state); }
    if ((m = hash.match(/^#\/c\/([a-z0-9]+)$/))) { setCat(m[1]); return await category(state, m[1]); }
    if ((m = hash.match(/^#\/endurance\/nouvelle(?:\/(quick|championship))?$/))) { setCat('endurance'); return await enduranceNew(state, m[1] || 'quick'); }
    if ((m = hash.match(/^#\/endurance\/([^/]+)$/))) { setCat('endurance'); return await enduranceHub(state, decodeURIComponent(m[1])); }
    if (hash === '#/bibliotheque') { setCat('f1'); return await library(state); }
    if (hash === '#/stats') { setCat('f1'); return await stats(state); }
    view(h('h1', null, 'Page introuvable'), h('p', { class: 'lead' }, h('a', { href: '#/' }, 'Retour à l\'accueil')));
  } catch (e) {
    console.error(e);
    view(h('h1', null, 'Cette page n\'a pas pu s\'afficher'), h('p', { class: 'lead' }, e.message || String(e)), h('a', { class: 'btn', href: '#/' }, 'Retour à l\'accueil'));
  }
}
export function refreshHome() { return guard(loadHome); }

window.addEventListener('hashchange', route);
window.addEventListener('keydown', e => { if (e.key === 'Backspace' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); history.back(); } });
setInterval(() => fetch('/api/ping').catch(() => {}), 60000); // garde le moteur en vie tant que la fenetre est ouverte
(async () => {
  for (let i = 0; i < 60; i++) { try { await loadHome(); if (!state.home.scanning) break; } catch (e) { /* demarrage */ } await new Promise(r => setTimeout(r, 500)); }
  route();
})();
export { CAT_COLORS };
