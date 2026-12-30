'use strict';
// Outils communs a tous les ecrans : appels au moteur (API), creation d'elements (h), messages, dates, icones.

// ------------------------------------------------------------------ outils
const $ = (s, r) => (r || document).querySelector(s);
const API = {
  // le moteur se relance tout seul apres une mise a jour : une phrase claire a la place de « Failed to fetch »
  async req(p, o) { try { return await fetch('/api' + p, o); } catch (e) { throw new Error('Le moteur du launcher ne répond pas (il redémarre peut-être). Réessaie dans quelques secondes.'); } },
  async get(p) { const r = await API.req(p); const j = await r.json(); if (j && j.error) throw new Error(j.error); return j; },
  async post(p, b) { const r = await API.req(p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b || {}) }); const j = await r.json(); if (j && j.error) throw new Error(j.error); return j; },
};
// append(null) ecrirait « null » a l'ecran : les methodes d'insertion ignorent null, undefined et false
for (const proto of [Element.prototype, DocumentFragment.prototype]) for (const m of ['append', 'prepend', 'replaceChildren', 'after', 'before']) {
  const orig = proto[m]; if (!orig) continue;
  proto[m] = function (...nodes) { return orig.apply(this, nodes.filter(n => n != null && n !== false)); };
}
function h(tag, a, ...kids) {
  const el = document.createElement(tag);
  if (a) for (const [k, v] of Object.entries(a)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'style' && typeof v === 'object') { for (const [sk, sv] of Object.entries(v)) { if (sk.startsWith('--')) el.style.setProperty(sk, sv); else el.style[sk] = sv; } }
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(5)) if (k != null && k !== false) el.append(k.nodeType ? k : document.createTextNode(String(k)));
  return el;
}
function go(hash) { if (location.hash === hash) route(); else location.hash = hash; }
function toast(msg, ok) {
  const t = h('div', { class: 'toast' + (ok ? ' ok' : '') }, msg);
  document.body.append(t);
  setTimeout(() => t.remove(), ok ? 3500 : 7000);
}
async function safe(fn) { try { return await fn(); } catch (e) { toast(e.message || String(e)); try { FX.play('error'); } catch (x) { /* */ } console.error(e); } }
const ISO3 = { bh: 'BHR', sa: 'SAU', au: 'AUS', my: 'MYS', cn: 'CHN', jp: 'JPN', us: 'USA', it: 'ITA', mc: 'MCO', es: 'ESP', ca: 'CAN', at: 'AUT', gb: 'GBR', hu: 'HUN', be: 'BEL', nl: 'NLD', az: 'AZE', sg: 'SGP', mx: 'MEX', br: 'BRA', qa: 'QAT', ae: 'ARE', tr: 'TUR', de: 'DEU', ru: 'RUS', pt: 'PRT', fr: 'FRA', kr: 'KOR', in: 'IND' };
const flag = code => { const c = code && code.length === 2 ? ISO3[code] : code; return c ? h('img', { class: 'flag', src: '/img/flag/' + c, onerror: 'this.remove()' }) : null; };
const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const fmtDate = d => { if (!d) return ''; const [y, m, dd] = d.split('-'); return (+dd) + ' ' + MONTHS[+m - 1] + ' ' + y; };
const KIND = { multi: 'Voitures d\'époque (1 modèle par écurie)', single: 'Mono-modèle (même voiture pour tous)' };
const WEATHER = [['auto', 'Réaliste (selon le circuit)'], ['clear', 'Ensoleillé'], ['few', 'Quelques nuages'], ['scattered', 'Nuages épars'], ['broken', 'Nuageux'], ['overcast', 'Couvert'], ['drizzle', 'Bruine'], ['lightrain', 'Pluie légère'], ['rain', 'Pluie'], ['heavyrain', 'Forte pluie'], ['storm', 'Orage']];
const FORMATS = [['full', 'Week-end complet', 'Essais + Qualifs + Course'], ['short', 'Week-end court', 'Essais 15 min + Qualifs courtes + Course'], ['qr', 'Qualifs + Course', ''], ['race', 'Course seule', 'Grille selon une qualif simulée']];
const QUALI_FORMATS = [['single', 'Une seule séance'], ['q3', 'Q1, Q2, Q3 officielles (18, 15 et 12 min)'], ['custom', 'Q1, Q2, Q3, durées au choix']];
const phasesLabel = s => s.map((m, i) => 'Q' + (i + 1) + ' ' + m).join(' · ') + ' min';
const DIST = [[5, '5 %'], [25, '25 %'], [35, '35 %'], [50, '50 %'], [100, '100 %']];
const NATS = { FRA: 'France', BEL: 'Belgique', CHE: 'Suisse', ITA: 'Italie', ESP: 'Espagne', GBR: 'Royaume-Uni', DEU: 'Allemagne', NLD: 'Pays-Bas', MCO: 'Monaco', PRT: 'Portugal', AUT: 'Autriche', FIN: 'Finlande', DNK: 'Danemark', SWE: 'Suède', POL: 'Pologne', USA: 'États-Unis', CAN: 'Canada', MEX: 'Mexique', BRA: 'Brésil', ARG: 'Argentine', AUS: 'Australie', NZL: 'Nouvelle-Zélande', JPN: 'Japon', CHN: 'Chine', THA: 'Thaïlande', MAR: 'Maroc', DZA: 'Algérie', TUN: 'Tunisie', SEN: 'Sénégal', CIV: 'Côte d\'Ivoire', LUX: 'Luxembourg', IRL: 'Irlande' };

let STATE = null;
let POLL = null;
let POLL_HASH = null; // page qui a ouvert le suivi de seance (course ou contre-la-montre)

const ICONS = {
  home: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v10h13V10"/>',
  menu: '<rect x="4" y="4" width="6.5" height="6.5"/><rect x="13.5" y="4" width="6.5" height="6.5"/><rect x="4" y="13.5" width="6.5" height="6.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5"/>',
  box: '<path d="M4 8 12 4l8 4v8l-8 4-8-4z"/><path d="M4 8l8 4 8-4M12 12v8"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  car: '<path d="M2 15.5h20"/><path d="M4 15.5l1.5-4h4l2-2.5h5l1.5 2.5h2l1 4"/><circle cx="7" cy="16.5" r="2"/><circle cx="17.5" cy="16.5" r="2"/><path d="M1.5 12.5h3M19.5 9.5h3"/>',
  career: '<path d="M3.5 15.5a8.5 8.5 0 0 1 17 0V18H10l-2.2 2.5H3.5z"/><path d="M11 11.5h9.3"/><path d="M14 18v2.5"/>',
  team: '<path d="M3 10.5 12 4l9 6.5V20H3z"/><path d="M7 20v-6h10v6"/><path d="M7 17h10"/>',
  champ: '<path d="M7.5 4h9v5.5a4.5 4.5 0 0 1-9 0z"/><path d="M7.5 6H4.5a3 3 0 0 0 3.2 3.6"/><path d="M16.5 6h3a3 3 0 0 1-3.2 3.6"/><path d="M12 14v3.5"/><path d="M8 20.5h8l-.8-3H8.8z"/>',
  quick: '<path d="M5 21V4"/><path d="M5 4h14v9H5"/><path d="M5 4h3.5v3H5zM12 4h3.5v3H12zM8.5 7H12v3H8.5zM15.5 7H19v3h-3.5zM5 10h3.5v3H5zM12 10h3.5v3H12z" fill="currentColor" stroke="none"/>',
  saves: '<path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H10l2 2.5h7.5A1.5 1.5 0 0 1 21 9v9.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z"/>',
  driver: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
  wheel: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="2"/><path d="M3.6 11 10 11.7M20.4 11 14 11.7M12 14v6.5"/>',
  screen: '<rect x="3" y="4.5" width="18" height="12" rx="1.5"/><path d="M9 20.5h6M12 16.5v4"/>',
  diag: '<path d="M3 12h4l2.5-6 5 12 2.5-6H21"/>',
  clock: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 13.5V9.5M12 13.5l3 2"/><path d="M9.5 3h5M12 3v3"/><path d="m18.5 6.5 1.5-1.5"/>',
  book: '<path d="M5 4.5h10a3 3 0 0 1 3 3V20H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h10"/>',
  stats: '<path d="M4 20V4"/><path d="M4 20h16"/><path d="M8 16v-5M12 16V8M16 16v-3"/>',
  multi: '<circle cx="8" cy="9" r="3.5"/><circle cx="16.5" cy="9" r="3.5"/><path d="M2 20a6 6 0 0 1 12 0M10.5 20a6 6 0 0 1 11.5 0"/>',
  flag: '<path d="M5 21V4"/><path d="M5 4h13l-2.5 4.5L18 13H5"/>',
  bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  ai: '<rect x="5" y="7" width="14" height="12" rx="2"/><path d="M12 3v4M9 12h.01M15 12h.01M9 16h6"/>',
  perso: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h10M18 18h2"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="16" cy="18" r="2"/>',
  track: '<path d="M6 19c-3 0-3.5-4-1.5-6s4-1 4-4-1-5 3-5 3 4 5 4.5 4 1.5 4 4.5-2 3-5 3-3 3-9.5 3z"/>',
  photo: '<path d="M3 7.5h4l1.5-2.5h7L17 7.5h4V19H3z"/><circle cx="12" cy="13" r="3.6"/>',
  play: '<path d="M3 5h18v14H3z"/><path d="m10 9 5 3-5 3z" fill="currentColor"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>', full: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>', sound: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6"/>',
  back: '<path d="M15 5 8 12l7 7"/>', prev: '<path d="M15 5 8 12l7 7"/>', next: '<path d="m9 5 7 7-7 7"/>',
};
function icon(name, size) { return h('span', { class: 'svgi', html: '<svg viewBox="0 0 24 24" width="' + (size || 24) + '" height="' + (size || 24) + '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + ICONS[name] + '</svg>' }); }
