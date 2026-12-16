'use strict';
// Choix de la piste AC installee pour un circuit F1 et une annee
const CI = require('./data/circuits');
const U = require('./util');

function layoutYear(name) {
  const m = String(name || '').match(/(20[0-3]\d)/) || String(name || '').match(/(?:^|[^0-9])([0-3]\d)$/);
  if (!m) return null;
  const y = +m[1];
  return y < 100 ? 2000 + y : y;
}

function layoutScore(lay, year, hint, gridSize) {
  let s = 0;
  const n = (lay.layout || '').toLowerCase();
  if (!lay.ai) return -1e6;
  if (hint && n.includes(hint)) s += 100;
  else if (/_fa_20\d\d|^fa_|fa_layout/.test(n)) s -= 15; // lignes IA dediees a la VRC Formula Alpha
  if (/f1|gp|grand/.test(n + ' ' + (lay.name || '').toLowerCase())) s += 8;
  const ly = layoutYear(n);
  if (ly) s += ly <= year ? 20 - (year - ly) * 2 : 12 - (ly - year) * 3;
  if (lay.pitboxes && gridSize && lay.pitboxes < gridSize) s -= 50;
  // DRS (2011+) : une version sans zones DRS rendrait le DRS impossible dans toutes les seances
  if (year >= 2011 && lay.drs === false) s -= 60;
  return s;
}

// Liste ordonnee des options installees pour un circuit
function options(content, circuitId, year, opts) {
  opts = opts || {};
  const c = CI.circuit(circuitId);
  if (!c) return [];
  const realLen = (c.km || 0) * 1000;
  const best = {};
  const push = (tid, L, score, inRange) => {
    const key = tid + '|' + L.layout;
    if (best[key] && best[key].score >= score) return;
    best[key] = { track: tid, layout: L.layout, name: L.name, pitboxes: L.pitboxes, ai: L.ai, length: L.length, geo: L.geo, score, inRange };
  };
  (c.tracks || []).forEach((cand, idx) => {
    const [tid, lay, from, to] = cand;
    const tr = content.tracks[tid];
    if (!tr) return;
    const inRange = (from == null || year >= from) && (to == null || year <= to);
    for (const L of Object.values(tr.layouts)) {
      if (!L.ai) continue;
      const explicit = lay != null && L.layout === lay;
      const lenOk = !realLen || !L.length || Math.abs(L.length - realLen) / realLen < 0.08;
      if (!explicit && lay != null && !lenOk) continue;
      if (lay == null && !lenOk) continue;
      let score = layoutScore(L, year, opts.hint, opts.gridSize) - idx * 3;
      if (explicit) score += 25 + (inRange ? 100 : 0);
      else score += lay == null && inRange ? 90 : 60;
      push(tid, L, score, explicit ? inRange : false);
    }
  });
  // Circuit ajoute plus tard sous un autre nom de dossier : recherche par mots-cles (+ longueur proche du reel)
  if (!Object.keys(best).length && content && content.tracks) {
    const kw = KEYWORDS[c.id] || [];
    const re = kw.length ? new RegExp('(^|[^a-z])(' + kw.map(k => k.replace(/[^a-z0-9 ]/g, '')).join('|') + ')([^a-z]|$)') : null;
    if (re) for (const tr of Object.values(content.tracks)) {
      for (const L of Object.values(tr.layouts)) {
        if (!L.ai) continue;
        const hay = U.stripAccents((tr.id + ' ' + L.layout + ' ' + L.name + ' ' + (L.city || '')).toLowerCase().replace(/[_-]/g, ' '));
        if (!re.test(hay)) continue;
        if (realLen && L.length && Math.abs(L.length - realLen) / realLen > 0.08) continue;
        push(tr.id, L, layoutScore(L, year, opts.hint, opts.gridSize) + 40, false);
      }
    }
  }
  return Object.values(best).sort((a, b) => b.score - a.score);
}

// Mots-cles pour reconnaitre un circuit quel que soit le nom du dossier du mod
const KEYWORDS = {
  paulricard: ['paul ricard', 'ricard', 'castellet'], valencia: ['valencia street', 'valencia street circuit', 'valencia'], korea: ['korea', 'yeongam', 'kic'],
  india: ['buddh', 'india', 'bic'], fuji: ['fuji'], indianapolis: ['indianapolis', 'indy'], madrid: ['madring', 'madrid'], magnycours: ['magny cours', 'magny'],
  sepang: ['sepang'], istanbul: ['istanbul'], sochi: ['sochi'], portimao: ['portimao', 'algarve'], mugello: ['mugello'], hockenheim: ['hockenheim'],
  nurburgring: ['nurburgring'], losail: ['losail', 'lusail', 'qatar'], lasvegas: ['las vegas', 'vegas'], miami: ['miami'], jeddah: ['jeddah'],
  baku: ['baku'], singapore: ['singapore', 'marina bay'], zandvoort: ['zandvoort'], imola: ['imola'], monaco: ['monaco'], shanghai: ['shanghai'],
  suzuka: ['suzuka'], melbourne: ['melbourne', 'albert park', 'albertpark'], bahrain: ['bahrain', 'sakhir'], abudhabi: ['abu dhabi', 'yas marina'],
  interlagos: ['interlagos', 'jose carlos pace'], mexico: ['mexico', 'hermanos rodriguez'], cota: ['cota', 'circuit of the americas', 'austin'],
  montreal: ['montreal', 'gilles villeneuve'], austria: ['red bull ring', 'spielberg', 'redbullring'], silverstone: ['silverstone'],
  lemans: ['bugatti'], sarthe: ['sarthe', 'le mans', 'lemans', 'la sarthe'], daytona: ['daytona'], lagunaseca: ['laguna seca', 'lagunaseca'],
  hungaroring: ['hungaroring'], spa: ['spa'], monza: ['monza'], barcelona: ['barcelona', 'catalunya'],
};

function resolve(content, circuitId, year, opts) {
  const o = options(content, circuitId, year, opts);
  return o.length ? o[0] : null;
}

// Problemes constates en jeu sur certaines versions (affiches au moment de choisir le trace)
const KNOWN_ISSUES = {
  'fn_monza|': 'IA bloquées au garage en essais et qualifs (constaté au GP d\'Italie)',
  'monza|monza_f1_2025': 'Carambolage au départ et IA qui sortent de la piste (constaté au GP d\'Italie)',
};
function issueOf(track, layout) { return KNOWN_ISSUES[track + '|' + (layout || '')] || null; }

// Toutes les versions installees d'un circuit (autres annees, ancien trace, autres configurations du site), pour changer le trace d'une manche
function variants(content, circuitId, year, opts) {
  opts = opts || {};
  const c = CI.circuit(circuitId);
  if (!c || !content || !content.tracks) return [];
  const realLen = (c.km || 0) * 1000;
  const out = new Map();
  const add = (tid, L, score) => {
    const k = tid + '|' + L.layout;
    const diff = realLen && L.length ? Math.abs(L.length - realLen) / realLen : 0;
    const o = { track: tid, layout: L.layout, name: L.name, pitboxes: L.pitboxes, length: L.length, drs: L.drs, year: layoutYear(L.layout) || layoutYear(L.name) || layoutYear(tid),
      config: diff > 0.12 ? 'other' : 'main', issue: issueOf(tid, L.layout), score };
    if (!out.has(k) || out.get(k).score < score) out.set(k, o);
  };
  for (const o of options(content, circuitId, year, opts)) { const tr = content.tracks[o.track]; const L = tr && tr.layouts[o.layout]; if (L) add(o.track, L, o.score + 1000); }
  const ids = new Set((c.tracks || []).map(t => t[0]));
  const kw = (KEYWORDS[c.id] || []).concat([U.stripAccents(String(c.name || '')).toLowerCase()]).map(k => k.replace(/[^a-z0-9 ]/g, '')).filter(k => k.length >= 3);
  const re = kw.length ? new RegExp('(^|[^a-z])(' + kw.join('|') + ')([^a-z]|$)') : null;
  for (const tr of Object.values(content.tracks)) {
    let hit = ids.has(tr.id);
    for (const L of Object.values(tr.layouts)) {
      if (!L.ai) continue;
      if (!hit && re) {
        const hay = U.stripAccents((tr.id + ' ' + L.layout + ' ' + L.name + ' ' + (L.city || '')).toLowerCase().replace(/[_-]/g, ' '));
        if (!re.test(hay)) continue;
      } else if (!hit) continue;
      add(tr.id, L, layoutScore(L, year, opts.hint, opts.gridSize));
    }
  }
  return Array.from(out.values()).sort((a, b) => (a.config === b.config ? 0 : a.config === 'main' ? -1 : 1) || b.score - a.score);
}

// Toutes les pistes installees (pour remplacer une manche manquante ou course libre)
function allLayouts(content) {
  const out = [];
  for (const tr of Object.values(content.tracks)) {
    for (const L of Object.values(tr.layouts)) {
      if (!L.ai) continue;
      out.push({ track: tr.id, layout: L.layout, name: L.name, pitboxes: L.pitboxes, length: L.length, country: L.country });
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

// Retrouve le circuit F1 correspondant a une piste AC (pour la meteo, l'heure...)
function circuitOfTrack(trackId) {
  for (const id of CI.allCircuitIds()) {
    const c = CI.circuit(id);
    if ((c.tracks || []).some(t => t[0] === trackId)) return id;
  }
  return null;
}

module.exports = { options, resolve, variants, issueOf, allLayouts, circuitOfTrack, layoutYear };
