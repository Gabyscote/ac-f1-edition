'use strict';
// Defis : des situations courtes, avec une medaille de bronze, d'argent ou d'or selon la place a l'arrivee.
// La voiture et le circuit sont pris dans ce qui est installe ; la course passe par Course perso. Le niveau des adversaires
// est celui des Reglages. data/defis.json : { id: { medaille, meilleur, essais } }
const path = require('path');
const U = require('../util');
const TR = require('../tracks');

const ORDRE = ['bronze', 'argent', 'or'];
// pos : place maximale pour [bronze, argent, or] ; start : place sur la grille ; circuits : par ordre de preference
const DEFIS = [
  { id: 'remontee', cat: 'f1', nom: 'La remontée', texte: 'Tu pars 15e. Il te reste 5 tours.', circuits: ['spa', 'bahrain', 'cota'], laps: 5, n: 19, start: 15, pos: [10, 6, 3] },
  { id: 'gommes', cat: 'f1', nom: 'Tenir le podium', texte: 'Tu pars 3e et tes pneus s\'usent trois fois plus vite.', circuits: ['barcelona', 'silverstone', 'suzuka'], laps: 8, n: 19, start: 3, wear: 3, pos: [5, 3, 1] },
  { id: 'poleseche', cat: 'f1', nom: 'Un tour parfait', texte: '10 minutes de qualifications, pas une de plus.', circuits: ['monza', 'austria', 'interlagos'], quali: 10, n: 19, pos: [10, 5, 1] },
  { id: 'polepluie', cat: 'f1', nom: 'La pole sous la pluie', texte: '10 minutes de qualifications sur piste trempée.', circuits: ['spa', 'silverstone', 'interlagos'], quali: 10, n: 19, wx: 'rain', pos: [10, 5, 1] },
  { id: 'fond', cat: 'f2', nom: 'Dernier sur la grille', texte: 'Fond de grille en F2, 6 tours pour te montrer.', circuits: ['silverstone', 'bahrain', 'austria'], laps: 6, n: 19, start: 'last', pos: [12, 8, 4] },
  { id: 'aspiration', cat: 'f3', nom: 'L\'aspiration', texte: 'Tu pars 10e à pleine vitesse. Sers-toi des autres.', circuits: ['monza', 'spa', 'silverstone'], laps: 5, n: 19, start: 10, pos: [7, 4, 1] },
  { id: 'premiere', cat: 'f4', nom: 'La première victoire', texte: 'Une F4, 5 tours, 5e au départ.', circuits: ['imola', 'mugello', 'vallelunga', 'monza'], laps: 5, n: 15, start: 5, pos: [5, 3, 1] },
  { id: 'nuit', cat: 'GT3', nom: 'GT3 dans la nuit', texte: '22 h, 4 tours, 12e au départ. Les phares et rien d\'autre.', circuits: ['spa', 'nurburgring', 'lemans', 'paulricard'], laps: 4, n: 19, start: 12, hour: 22, pos: [9, 6, 3] },
  { id: 'trafic', cat: 'HYPERCAR', autres: 'GT3', nom: 'Dans le trafic', texte: 'Une Hypercar derrière tout un peloton de GT3. 4 tours pour passer.', circuits: ['spa', 'lemans', 'monza', 'bahrain'], laps: 4, n: 20, start: 'last', pos: [8, 4, 1] },
  { id: 'tete', cat: 'classic', nom: 'Garder la tête', texte: 'La pole, une F1 d\'époque, la pluie. Ne laisse passer personne.', circuits: ['imola', 'monaco', 'monza', 'spa'], laps: 6, n: 15, start: 1, wx: 'lightrain', pos: [3, 2, 1] },
  { id: 'electrique', cat: 'fe', nom: 'Courant fort', texte: '8e au départ en Formula E, 6 tours.', circuits: ['monaco', 'mexico', 'jeddah', 'madrid'], laps: 6, n: 15, start: 8, pos: [6, 3, 1] },
  { id: 'indy', cat: 'indy', nom: 'À l\'américaine', texte: 'IndyCar sur circuit routier, 14e au départ, 6 tours.', circuits: ['lagunaseca', 'cota', 'indianapolis', 'daytona'], laps: 6, n: 19, start: 14, pos: [10, 6, 3] },
];

module.exports = function defis(o) {
  // o = { S, data, CP, settings }
  const file = () => path.join(o.data, 'defis.json');
  const load = () => U.readJson(file(), {}) || {};

  // voiture de la categorie : une a ton nom d'abord (avec assez de livrees pour un plateau de la meme voiture), sinon celle qui a le plus de livrees (plateau varie)
  function voiture(cars, cat) {
    const nom = String((o.profile() || {}).name || '').trim().split(/\s+/).pop().toLowerCase();
    const mien = c => nom.length > 2 && Object.values(o.S.content.cars[c.id].skins || {}).find(s => !s.generated && !/^zz_f1e_/i.test(s.id) && s.id.toLowerCase().split(/[^a-zà-ÿ]+/).includes(nom));
    const L = cars.filter(c => c.group === cat).sort((a, b) => b.liveries - a.liveries || a.id.localeCompare(b.id));
    const c = L.find(x => x.liveries >= 8 && mien(x)) || L[0];
    return c && { id: c.id, name: c.name, skin: (mien(c) || { id: c.skin }).id };
  }
  function circuit(tracks, d) {
    const ok = tracks.filter(t => t.ai && t.pitboxes > d.n);
    for (const id of d.circuits) {
      const L = ok.filter(t => TR.circuitOfTrack(t.track) === id).sort((a, b) => (a.order || 0) - (b.order || 0));
      if (L.length) return L[0];
    }
    return ok.find(t => t.km >= 3 && t.km <= 8 && TR.circuitOfTrack(t.track)) || ok.find(t => t.km >= 3 && t.km <= 8) || null;
  }
  function resoudre(d, cat) {
    const label = id => (o.CP.GROUPS.find(g => g.id === id) || {}).label || id;
    const car = voiture(cat.cars, d.cat), autre = d.autres && voiture(cat.cars, d.autres), t = circuit(cat.tracks, d);
    const why = !car ? 'Aucune voiture ' + label(d.cat) + ' installée' : d.autres && !autre ? 'Aucune voiture ' + label(d.autres) + ' installée' : !t ? 'Aucun circuit avec ' + (d.n + 1) + ' stands' : '';
    return { car, autre, t, why };
  }
  function view() {
    const cat = o.CP.catalog(), sav = load(), total = { or: 0, argent: 0, bronze: 0, nombre: DEFIS.length };
    const list = DEFIS.map(d => {
      const r = resoudre(d, cat), s = sav[d.id] || {}, g = o.CP.GROUPS.find(x => x.id === d.cat) || {};
      if (s.medaille) total[s.medaille]++;
      return { id: d.id, cat: d.cat, catLabel: g.label, color: g.color, nom: d.nom, texte: d.texte, kind: d.quali ? 'quali' : 'race', pos: d.pos, ok: !r.why, why: r.why,
        car: r.car && r.car.id, skin: r.car && r.car.skin, carName: r.car && r.car.name, track: r.t && r.t.track, layout: r.t && r.t.layout, trackName: r.t && (r.t.siteName || r.t.name),
        medaille: s.medaille || null, meilleur: s.meilleur || null, essais: s.essais || 0 };
    });
    return { defis: list, total };
  }
  function launch(b) {
    const d = DEFIS.find(x => x.id === b.id);
    if (!d) throw new Error('Défi inconnu');
    const cat = o.CP.catalog(), r = resoudre(d, cat), st = o.settings() || {};
    if (r.why) throw new Error(r.why);
    const grid = { mode: d.autres ? 'mix' : ['GT3', 'HYPERCAR'].includes(d.cat) ? 'group' : 'same', opponents: d.n, difficulty: st.difficulty != null ? st.difficulty : 92, spread: 4, aggression: st.aggression != null ? st.aggression : 30 };
    if (d.autres) { const L = cat.cars.filter(c => c.group === d.autres).slice(0, 10); grid.list = L.map((c, i) => ({ car: c.id, n: Math.floor(d.n / L.length) + (i < d.n % L.length ? 1 : 0) })); }
    return o.CP.launch({ car: r.car.id, skin: r.car.skin, track: r.t.track, layout: r.t.layout, grid,
      sessions: d.quali ? { practice: 0, quali: d.quali, raceMode: 'none' } : { practice: 0, quali: 0, raceMode: 'laps', laps: d.laps, start: d.start },
      conditions: { weather: d.wx || 'clear', hour: d.hour != null ? d.hour : 14, timeMult: 1, trackState: 'fast', ambient: 'auto' },
      rules: { penalties: true, vsc: false, jumpStart: 2 }, assists: Object.assign({}, st.assists || {}, { TYRE_WEAR: d.wear || 1 }) },
    { defi: d.id, title: 'Défi · ' + d.nom });
  }
  // appele par Course perso quand la course se termine avec un resultat
  function fin(ev, res) {
    const d = DEFIS.find(x => x.id === ev.defi), me = res && res.rows.find(r => r.isPlayer);
    if (!d || !me) return null;
    const all = load(), s = all[d.id] || { medaille: null, meilleur: null, essais: 0 };
    s.essais++;
    // course finie : tous les tours, ou un tour de moins pour qui s'est fait doubler ; en qualifications, un temps suffit
    const ok = d.quali ? res.kind === 'quali' && !!me.best : res.kind === 'race' && !me.dnf && me.laps >= d.laps - 1;
    let m = null;
    if (ok) {
      d.pos.forEach((p, i) => { if (me.pos <= p) m = ORDRE[i]; });
      if (!s.meilleur || me.pos < s.meilleur) s.meilleur = me.pos;
      if (m && ORDRE.indexOf(m) > ORDRE.indexOf(s.medaille)) s.medaille = m;
    }
    all[d.id] = s; U.writeJson(file(), all);
    return { defi: d.id, nom: d.nom, medaille: m, pos: ok ? me.pos : null, cible: d.pos };
  }
  return { view, launch, fin };
};
module.exports.DEFIS = DEFIS;
