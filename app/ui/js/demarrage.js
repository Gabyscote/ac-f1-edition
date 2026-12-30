'use strict';
// Demarrage : charge l'etat puis ouvre la page demandee. Charge en dernier.

let BUILD_SEEN = null;
setInterval(() => fetch('/api/ping').then(r => r.json()).then(p => { if (BUILD_SEEN && p.build && p.build !== BUILD_SEEN && !POLL) location.reload(); BUILD_SEEN = p.build || BUILD_SEEN; }).catch(() => {}), 20000);
fetch('/api/ping').then(r => r.json()).then(p => { BUILD_SEEN = p.build; }).catch(() => {});

(async () => {
  // le moteur peut mettre quelques secondes a repondre juste apres le demarrage du PC : on l'indique au lieu d'afficher un ecran vide
  try { view(h('div', { class: 'page' }, h('h1', null, 'Démarrage…'), h('div', { class: 'muted' }, 'Le moteur se prépare, ça ne dure que quelques secondes.'))); } catch (e) { /* */ }
  let ready = false;
  for (let i = 0; i < 120; i++) {
    try { await loadState(); ready = true; if (!STATE.scanning) break; } catch (e) { /* serveur en demarrage */ }
    await new Promise(r => setTimeout(r, 500));
  }
  if (!ready) { try { view(h('div', { class: 'page' }, h('h1', null, 'Le moteur ne répond pas'), h('div', { class: 'muted' }, 'Ferme cette fenêtre et relance AC Paddock.'), h('button', { class: 'btn mt', onclick: () => location.reload() }, 'Réessayer'))); } catch (e) { /* */ } return; }
  route();
  updateChip(); setInterval(updateChip, 30 * 60 * 1000);
  try { const mc = await API.get('/missing'); if (mc.missingCount && STATE.profile.accueil && (location.hash || '#/') === '#/' && !document.querySelector('.overlay') && !(STATE.settings && STATE.settings.hideMissing)) toast(mc.missingCount + ' mod' + (mc.missingCount > 1 ? 's' : '') + ' à installer pour tout avoir : Menu › Ce qui manque'); } catch (e) { /* */ }
})();
