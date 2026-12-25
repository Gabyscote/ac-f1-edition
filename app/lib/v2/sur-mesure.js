'use strict';
// Championnat sur mesure : n'importe quelles voitures, n'importe quels circuits, son propre bareme.
// Les adversaires sont tires une fois, a la creation, et restent les memes ; chaque manche passe par Course perso.
// data/sur_mesure.json : [{ id, name, at, cfg, entries, rounds, bareme, bonusTour, resultats: [{ rows, simulee }] }]
const path = require('path');
const U = require('../util');

const BAREMES = [
  { id: 'f1', label: 'F1 actuelle', pts: [25, 18, 15, 12, 10, 8, 6, 4, 2, 1] },
  { id: 'f1-2003', label: 'F1 2003 à 2009', pts: [10, 8, 6, 5, 4, 3, 2, 1] },
  { id: 'f1-1991', label: 'F1 1991 à 2002', pts: [10, 6, 4, 3, 2, 1] },
  { id: 'large', label: 'Vingt premiers', pts: [40, 35, 31, 28, 26, 24, 22, 20, 18, 16, 14, 12, 10, 8, 6, 5, 4, 3, 2, 1] },
  { id: 'victoires', label: 'Victoires seules', pts: [1] },
];
const MAX_MANCHES = 24;

module.exports = function surMesure(o) {
  // o = { S, data, CP }
  const file = () => path.join(o.data, 'sur_mesure.json');
  const load = () => U.readJson(file(), []) || [];
  const persist = l => U.writeJson(file(), l);
  const find = (l, id) => { const c = l.find(x => x.id === id); if (!c) throw new Error('Championnat introuvable'); return c; };
  const table = b => { const t = Array.isArray(b) ? b : (BAREMES.find(x => x.id === b) || BAREMES[0]).pts; return t.slice(0, 40).map(x => Math.max(0, Math.min(1000, Math.round(+x || 0)))); };
  const trace = r => { const t = (o.S.content.tracks || {})[r.track]; return t && t.layouts[r.layout || '']; };

  function create(b) {
    if (!o.S.content) throw new Error('Contenu pas encore chargé');
    const rounds = (b.rounds || []).slice(0, MAX_MANCHES).map(r => ({ track: String(r.track), layout: String(r.layout || '') }));
    if (!rounds.length) throw new Error('Choisis au moins un circuit');
    if (!b.car || !o.S.content.cars[b.car]) throw new Error('Choisis ta voiture');
    for (const r of rounds) {
      const L = trace(r);
      if (!L) throw new Error('Un circuit choisi n\'est plus installé');
      if (!L.ai) throw new Error(L.name + ' n\'a pas de trajectoire pour les IA');
      r.name = L.name;
    }
    const pts = table(b.bareme);
    if (!pts.some(Boolean)) throw new Error('Le barème ne donne aucun point');
    let entries = o.CP.buildEntries({ car: b.car, skin: b.skin, grid: b.grid });
    if (entries.length < 2) throw new Error('Il faut au moins un adversaire');
    // le plus petit circuit decide du nombre de voitures : les memes pilotes partout
    const boxes = rounds.map(r => trace(r).pitboxes || 0).filter(Boolean);
    if (boxes.length) entries = entries.slice(0, Math.max(2, Math.min(...boxes)));
    const l = load(), id = 'sm_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    const c = { id, name: String(b.name || '').trim().slice(0, 50) || 'Championnat sur mesure', at: Date.now(), cfg: { car: b.car, skin: entries[0].skin, grid: b.grid, sessions: b.sessions, conditions: b.conditions, rules: b.rules, assists: b.assists },
      entries, rounds, bareme: pts, bonusTour: !!b.bonusTour, resultats: [] };
    l.unshift(c); persist(l);
    return c;
  }
  const secondes = t => { const m = /^(?:(\d+):)?(\d+(?:\.\d+)?)$/.exec(String(t || '').replace(',', '.')); return m ? (+m[1] || 0) * 60 + +m[2] : Infinity; };
  // points d'une manche : une place du bareme par pilote classe ; meilleur tour : 1 point, s'il est classe
  function points(c, res) {
    const out = {}, cl = res.rows.filter(r => !r.dnf);
    cl.forEach((r, i) => { out[r.name] = c.bareme[i] || 0; });
    if (c.bonusTour) { const b = cl.slice().sort((a, x) => secondes(a.best) - secondes(x.best))[0]; if (b && secondes(b.best) < Infinity) out[b.name]++; }
    return out;
  }
  function classement(c) {
    const T = c.entries.map(e => ({ name: e.name, model: e.model, skin: e.skin, team: e.team || '', isPlayer: !!e.isPlayer, pts: 0, wins: 0, podiums: 0, places: [] })), by = new Map(T.map(r => [r.name, r]));
    for (const res of c.resultats) {
      const p = points(c, res);
      res.rows.forEach(r => { const t = by.get(r.name); if (!t) return; t.pts += p[r.name] || 0; t.places.push(r.dnf ? null : r.pos); if (!r.dnf && r.pos === 1) t.wins++; if (!r.dnf && r.pos <= 3) t.podiums++; });
    }
    // egalite de points : le plus de victoires, puis de 2es places, etc.
    const nb = (t, k) => t.places.filter(x => x === k).length;
    T.sort((a, b) => { if (b.pts !== a.pts) return b.pts - a.pts; for (let k = 1; k <= T.length; k++) { const d = nb(b, k) - nb(a, k); if (d) return d; } return 0; });
    return T.map((t, i) => Object.assign(t, { pos: i + 1, carName: ((o.S.content && o.S.content.cars[t.model]) || {}).name || t.model }));
  }
  const suivante = c => (c.resultats.length < c.rounds.length ? c.resultats.length : null);
  const resume = c => { const cl = classement(c), me = cl.find(r => r.isPlayer) || {}; return { id: c.id, name: c.name, at: c.at, car: c.cfg.car, skin: c.cfg.skin, manches: c.rounds.length, faites: c.resultats.length, pos: me.pos, pts: me.pts, fini: suivante(c) == null, champion: cl[0].name }; };
  function get(id) {
    const c = find(load(), id), n = suivante(c);
    return Object.assign(resume(c), { classement: classement(c), classementAvant: classement(Object.assign({}, c, { resultats: c.resultats.slice(0, -1) })), rounds: c.rounds.map(r => { const L = o.S.content && trace(r); return Object.assign({ installe: !!L, km: L && L.length ? Math.round(L.length / 100) / 10 : null }, r); }), resultats: c.resultats, suivante: n, bareme: c.bareme, bonusTour: c.bonusTour, sessions: c.cfg.sessions });
  }
  function aCourir(c) { const n = suivante(c); if (n == null) throw new Error('Ce championnat est terminé'); return n; }
  function launch(b) {
    const c = find(load(), b.id), n = aCourir(c), r = c.rounds[n];
    if (!trace(r)) throw new Error('Ce circuit n\'est plus installé. Tu peux simuler la manche.');
    const absent = c.entries.find(e => !o.S.content.cars[e.model]);
    if (absent) throw new Error('Une voiture du championnat n\'est plus installée : ' + absent.model);
    return o.CP.launch(Object.assign({}, c.cfg, { track: r.track, layout: r.layout }), { champ: c.id, manche: n, title: c.name + ' · manche ' + (n + 1) + '/' + c.rounds.length, entries: c.entries });
  }
  // appele par Course perso quand la course se termine avec un resultat
  function fin(ev, res) {
    const l = load(), c = l.find(x => x.id === ev.champ);
    if (!c || !res || res.kind !== 'race' || ev.manche !== c.resultats.length) return null;
    c.resultats.push({ at: Date.now(), rows: res.rows.map(r => ({ pos: r.pos, name: r.name, isPlayer: !!r.isPlayer, dnf: !!r.dnf, best: r.best || '' })) });
    persist(l);
    return get(c.id);
  }
  function simulate(b) {
    const l = load(), c = find(l, b.id); aCourir(c);
    const lvl = +(c.cfg.grid || {}).difficulty || 92;
    const rows = c.entries.map(e => ({ e, k: (e.isPlayer ? lvl : e.level) + (Math.random() + Math.random() - 1) * 8 })).sort((a, x) => x.k - a.k).map(({ e }, i) => ({ pos: i + 1, name: e.name, isPlayer: !!e.isPlayer, dnf: false, best: '' }));
    c.resultats.push({ at: Date.now(), simulee: true, rows });
    persist(l);
    return get(c.id);
  }
  function remove(b) { const l = load(); find(l, b.id); persist(l.filter(x => x.id !== b.id)); return { list: list(), baremes: BAREMES }; }
  function list() { return load().map(resume); }
  return { create, get, list, launch, fin, simulate, remove, view: () => ({ list: list(), baremes: BAREMES }) };
};
module.exports.BAREMES = BAREMES;
