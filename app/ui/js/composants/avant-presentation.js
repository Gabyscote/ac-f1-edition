'use strict';
// Prepare la presentation d'avant-course (presentation.js) : donnees de la partie, musique, voix du commentateur.
// chemin : route de la partie (/save/<id> ou /v2/endurance/save/<id>) ; true pour lancer la course, false pour revenir, null si elle n'a pas lieu.
// S'il reste des essais ou des qualifs, elle attend : true tout de suite, et le jeu la demande quand la course arrive (presentationEnJeu).
let RIDEAU = null; // derniere image de la presentation, gardee par-dessus le launcher jusqu'a ce que le jeu soit a l'ecran
function fermeRideau() { if (!RIDEAU) return; const r = RIDEAU; RIDEAU = null; clearTimeout(r.sortie); r.ferme(); }
function rideau(st) { // st : etat du lancement, a chaque lecture
  if (!RIDEAU) return;
  if (st.status === 'waiting' || st.status === 'running') {
    if (st.status === 'waiting' && st.note) RIDEAU.racine.querySelector('.pr-depart span').textContent = st.note;
    if (st.status === 'running' && document.hidden) fermeRideau();
    else if (st.status === 'running' && !RIDEAU.vu) { RIDEAU.vu = true; RIDEAU.sortie = setTimeout(fermeRideau, 20000); } // le jeu passe devant quelques secondes apres s'etre ouvert
  } else fermeRideau();
}
let RELIRE = null; // lecture de l'etat de la course en cours : cachee depuis longtemps, une page n'a plus qu'un reveil par minute
document.addEventListener('visibilitychange', () => { if (!document.hidden && RELIRE && POLL) RELIRE(); if (document.hidden && RIDEAU && RIDEAU.vu) fermeRideau(); });
let EN_JEU = 0;
async function presentationEnJeu(chemin, appel) {
  if (!appel || appel.id === EN_JEU) return;
  EN_JEU = appel.id;
  const dit = phase => API.post('/presentation/launcher', { id: appel.id, phase }).catch(() => ({}));
  // passee dans le jeu (Entree, Echap ou un bouton du volant) : elle s'arrete ici aussi, image et son
  const arret = new AbortController(); let veille = 0;
  try {
    if (!(await dit('joue')).ok) return;
    veille = setInterval(async () => { if ((await dit('joue')).ok === false) { clearInterval(veille); arret.abort(); } }, 1000);
    await presentation(chemin, appel.ordre, arret.signal);
  } finally { clearInterval(veille); await dit('fini'); }
}
async function presentation(chemin, ordre, arret) {
  if (!window.Presentation || STATE.settings.presentation === false) return null;
  let r; try { r = await API.get(chemin + '/presentation' + (ordre ? '?ordre=' + ordre.join(',') : '')); } catch (e) { return null; } // jamais un obstacle au lancement
  if (!r.p) return null;
  if (r.p.plusTard) return true;
  const p = r.p, st = STATE.settings, vol = FX.musicWanted ? (st.musicVol == null ? 35 : st.musicVol) / 100 : 0;
  const attente = h('div', { class: 'overlay pres pr-attente' }, h('div', null, 'La présentation commence…')); document.body.append(attente);
  FX.setRace(true); // la musique des menus se tait
  let voix = null, son = null;
  try {
    const v = p.voix || {}, ordre = [v.titre, v.circuit, v.pneus, v.carton, v.grille].concat(v.lignes || []);
    const [l, m] = await Promise.all([
      st.commentateur === false ? null : API.post('/commentaire', { textes: ordre }).then(x => x.voix).catch(() => null),
      vol ? fetch(r.musique.url).then(x => (x.ok ? x.blob() : null)).catch(() => null) : null]);
    if (l && l.some(Boolean)) voix = { titre: l[0], circuit: l[1], pneus: l[2], carton: l[3], grille: l[4], lignes: l.slice(5) };
    if (m) son = { url: URL.createObjectURL(m), grille: r.musique.grille, boucle: r.musique.boucle, volume: Math.min(1, vol * 1.6) };
  } catch (e) { /* sans son */ }
  try { if (arret && arret.aborted) return false; const suite = window.Presentation.jouer(p, { son, voix, arret, pret: () => attente.remove(), garde: r => {
    RIDEAU = r;
    const b = h('button', { class: 'btn ghost', onclick: fermeRideau }, 'Voir le launcher'); setTimeout(() => { if (RIDEAU === r) r.racine.querySelector('.pr-depart').append(b); }, 25000);
    if (ordre) { r.racine.querySelector('.pr-depart span').textContent = 'Retour dans la voiture…'; r.vu = true; r.sortie = setTimeout(fermeRideau, 8000); }
  } }); return await suite; }
  finally { attente.remove(); if (son) setTimeout(() => URL.revokeObjectURL(son.url), 3000); if (!RIDEAU) FX.setRace(false); }
}
