'use strict';
// Prepare la presentation d'avant-course (presentation.js) : donnees de la partie, musique, voix du commentateur.
// chemin : route de la partie (/save/<id> ou /v2/endurance/save/<id>) ; true pour lancer la course, false pour revenir, null si elle n'a pas lieu
async function presentation(chemin) {
  if (!window.Presentation || STATE.settings.presentation === false) return null;
  let r; try { r = await API.get(chemin + '/presentation'); } catch (e) { return null; } // jamais un obstacle au lancement
  if (!r.p) return null;
  const p = r.p, st = STATE.settings, vol = FX.musicWanted ? (st.musicVol == null ? 35 : st.musicVol) / 100 : 0;
  const attente = h('div', { class: 'overlay pres pr-attente' }, h('div', null, 'La présentation commence…')); document.body.append(attente);
  FX.setRace(true); // la musique des menus se tait
  let voix = null, son = null;
  try {
    const v = p.voix || {}, ved = v.vedettes || [], ordre = [v.titre, v.circuit, v.pneus, v.carton, v.remontee, v.grille].concat(ved);
    const [l, m] = await Promise.all([
      st.commentateur === false ? null : API.post('/commentaire', { textes: ordre }).then(x => x.voix).catch(() => null),
      vol ? fetch(r.musique.url).then(x => (x.ok ? x.blob() : null)).catch(() => null) : null]);
    if (l && l.some(Boolean)) voix = { titre: l[0], circuit: l[1], pneus: l[2], carton: l[3], remontee: l[4], grille: l[5], vedettes: l.slice(6) };
    if (m) son = { url: URL.createObjectURL(m), grille: r.musique.grille, volume: Math.min(1, vol * 1.6) };
  } catch (e) { /* sans son */ }
  try { const suite = window.Presentation.jouer(p, { son, voix, pret: () => attente.remove() }); return await suite; }
  finally { attente.remove(); if (son) setTimeout(() => URL.revokeObjectURL(son.url), 3000); FX.setRace(false); }
}
