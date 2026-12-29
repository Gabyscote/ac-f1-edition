'use strict';
// Detection automatique des saisons F1 a partir des voitures installees
const U = require('./util');
const T = require('./donnees/teams');
const D = require('./donnees/drivers');
const CI = require('./donnees/circuits');

const CIRCUIT_TOKENS = {
  bahrain: ['bahrain', 'sakhir'], jeddah: ['saudi', 'jeddah', 'arabia'], melbourne: ['australia', 'australian', 'melbourne', 'albert'],
  sepang: ['malaysia', 'malaysian', 'sepang'], shanghai: ['china', 'chinese', 'shanghai'], suzuka: ['japan', 'japanese', 'suzuka'],
  fuji: ['fuji'], miami: ['miami'], imola: ['imola', 'emilia', 'romagna', 'sanmarino'], monaco: ['monaco', 'moanaco', 'monte', 'riviera', 'senna'],
  barcelona: ['spain', 'spanish', 'barcelona', 'catalunya', 'espana'], madrid: ['madrid', 'madring'], montreal: ['canada', 'canadian', 'montreal'],
  austria: ['austria', 'austrian', 'spielberg', 'styria', 'styrian'], silverstone: ['silverstone', 'britain', 'british', '70th'],
  hungaroring: ['hungary', 'hungarian', 'hungaroring'], spa: ['spa', 'belgium', 'belgian'], zandvoort: ['zandvoort', 'dutch', 'netherlands', 'holland'],
  monza: ['monza', 'italy', 'italian'], baku: ['baku', 'azerbaijan'], singapore: ['singapore'], cota: ['austin', 'cota', 'usa', 'usgp'],
  mexico: ['mexico', 'mexican'], interlagos: ['brazil', 'brazilian', 'interlagos', 'saopaulo', 'brasil'], lasvegas: ['vegas', 'lasvegas'],
  losail: ['qatar', 'losail', 'lusail'], abudhabi: ['abu', 'dhabi', 'abudhabi', 'yas'], istanbul: ['turkey', 'turkish', 'istanbul'],
  hockenheim: ['germany', 'german', 'hockenheim'], nurburgring: ['nurburgring', 'eifel'], sochi: ['russia', 'russian', 'sochi'],
  portimao: ['portugal', 'portuguese', 'portimao'], mugello: ['mugello', 'tuscan', 'tuscany'], magnycours: ['magny', 'magnycours'],
  paulricard: ['ricard', 'castellet', 'france', 'french'], valencia: ['valencia'], korea: ['korea', 'korean'], india: ['india', 'indian'],
  indianapolis: ['indianapolis', 'indy'],
};
const TOKEN_TO_CIRCUIT = {};
for (const [c, toks] of Object.entries(CIRCUIT_TOKENS)) for (const t of toks) if (!TOKEN_TO_CIRCUIT[t]) TOKEN_TO_CIRCUIT[t] = c;

const TEST_TOKENS = new Set(['test', 'tests', 'testing', 'fiorano', 'launch', 'presentation', 'filming', 'shakedown', 'preseason', 'demo', 'showrun', 'goodwood']);
const SPECIAL_TOKENS = new Set(['s2', 's3', 's4', 's5', 'special', 'tribute', 'chrome', 'retro', 'alt', 'alternative', 'wet', 'concept', 'fan', 'custom', 'v2', 'v3', 'old', 'cod', 'classic']);

const JUNIOR_RE = /rss_formula_rss_[234]|formula rss [234]|formula_beta|formula beta|lithium|mygale|formule 4|formula 4|\bf4\b|americas|formula_na_|north america|supreme|formula_g_|\bgp2\b|dallara gp2/i;

function tokens(s) {
  return U.stripAccents(String(s || '')).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
    .map(t => t.length > 4 && t.endsWith('gp') ? t.slice(0, -2) : t);
}

function circuitOfName(s) {
  const toks = tokens(s);
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (TOKEN_TO_CIRCUIT[t]) return TOKEN_TO_CIRCUIT[t];
    if (t === 'las' && toks[i + 1] === 'vegas') return 'lasvegas';
    if (t === 'abu' && toks[i + 1] === 'dhabi') return 'abudhabi';
    if (t === 'sao' && toks[i + 1] === 'paulo') return 'interlagos';
  }
  return null;
}

// Grands Prix ou les ecuries sortent souvent une livree speciale
const SPECIAL_GP = new Set(['miami', 'lasvegas', 'monza', 'singapore', 'suzuka', 'austin', 'mexico', 'interlagos', 'silverstone', 'monaco', 'zandvoort', 'spa', 'imola', 'baku', 'jeddah']);
const isTest = n => tokens(n).some(t => TEST_TOKENS.has(t));
function skinPenalty(name) {
  const toks = tokens(name);
  let p = 0;
  if (toks.some(t => TEST_TOKENS.has(t))) p += 6;
  if (circuitOfName(name)) p += 2;
  if (toks.some(t => SPECIAL_TOKENS.has(t))) p += 1.5;
  if (toks.some(t => /^rd\d*$|^round$|^r\d\d$/.test(t))) p += 1;
  return p;
}

function isF1Like(car) {
  const txt = (car.name + ' ' + car.id + ' ' + car.brand + ' ' + (car.tags || []).join(' ')).toLowerCase();
  if (JUNIOR_RE.test(car.id) || JUNIOR_RE.test(car.name)) return false;
  if (/lmp|lmh|lmdh|prototype|\bgt[0-9]?\b|\bgte\b|imsa|\bwec\b|le ?mans|touring|nascar|rally|drift|truck|kart|\bdtm\b|street/.test(txt)) return false;
  return /formula|\bf1\b|f1_|grand prix|gp_|hybrid|singleseater|open ?wheel|cim_|forbys|f12006/.test(txt);
}

function isPlayerSkin(skin, playerTokens) {
  if (skin.generated) return true;
  if (!playerTokens || !playerTokens.length) return false;
  const id = U.stripAccents(skin.id).toLowerCase();
  const drv = D.norm(skin.driver || '');
  for (const t of playerTokens) {
    if (t[0] === '=') { if (drv && drv === t.slice(1)) return true; continue; }
    if (t.length >= 4 && new RegExp('(^|[^a-z])' + t + '([^a-z]|$)').test(id)) return true;
    if (t.length >= 4 && drv && new RegExp('(^|[^a-z])' + t + '([^a-z]|$)').test(drv) && drv.split(' ').length === 1) return true;
  }
  return false;
}

// Famille de voitures (packs multi-modeles)
function familyOf(car) {
  const id = car.id;
  let m;
  if ((m = id.match(/^cim_(\d{4})_([a-z]+?)(?:_(v2|s2|cod))?$/i))) return { fam: 'cim_' + m[1], year: +m[1], variant: m[3] || '', label: 'Pack CIM ' + m[1] };
  if ((m = id.match(/^forbys_(\d{4})_([a-z]+?)(?:_(s2))?$/i))) return { fam: 'forbys_' + m[1], year: +m[1], variant: m[3] || '', label: 'Pack Forbys ' + m[1] };
  if ((m = id.match(/^f1_(\d{4})_(.+)$/i))) {
    const variant = /singapore|special|tribute/i.test(m[2]) ? m[2] : '';
    return { fam: 'f1pack_' + m[1], year: +m[1], variant, label: 'Pack F1 ' + m[1] };
  }
  if ((m = id.match(/^gp_(\d{4})_([a-z0-9]+)$/i))) return { fam: 'gp_' + m[1], year: +m[1], variant: '', label: 'Pack Grand Prix ' + m[1] };
  if ((m = id.match(/^f1_([a-z]+)_(\d{4})(?:_s\d)?(?:_(.+))?$/i))) return { fam: 's2_' + m[2], year: +m[2], variant: m[3] || '', label: 'Pack S2 ' + m[2] };
  if ((m = id.match(/^f1(\d{4})_([a-z]+)$/i))) return { fam: 'legends_' + m[1], year: +m[1], variant: '', label: 'F1 Legends ' + m[1] };
  return null;
}

function majority(arr) {
  const c = {};
  let best = null, bc = 0;
  for (const x of arr) { if (x == null) continue; c[x] = (c[x] || 0) + 1; if (c[x] > bc) { bc = c[x]; best = x; } }
  return best;
}

// Reconstitue l'identite d'un pilote a partir d'une skin (corrige les ui_skin.json copies/colles)
function skinDriver(skin, year) {
  let name = skin.driver;
  let number = skin.number;
  const m = skin.id.match(/(?:^|_)(\d{1,2})_([A-Za-zÀ-ÿ]+)(?:_|$)/);
  if (m) {
    const surname = U.stripAccents(m[2]).toLowerCase();
    const cur = U.stripAccents(name || '').toLowerCase();
    if (!cur.includes(surname)) {
      // le dossier indique un autre pilote (ui_skin.json copie d'un equipier) : seulement si c'est un pilote connu
      const hit = D.lookup(m[2], year);
      if (hit && U.stripAccents(hit.name).toLowerCase().includes(surname)) { name = hit.name; number = m[1]; }
    }
  }
  if (!name) {
    const m2 = skin.id.match(/[_\- ]([A-Z][a-z]+)$/);
    if (m2) name = m2[1];
  }
  let hit = name ? D.lookup(name, year) : null;
  if (!hit && name) {
    const cleaned = String(name).split(/[\s_]+/).filter(w => !circuitOfName(w) && !TEST_TOKENS.has(w.toLowerCase()) && !SPECIAL_TOKENS.has(w.toLowerCase())).join(' ');
    if (cleaned && cleaned !== name) { hit = D.lookup(cleaned, year); if (!hit) name = cleaned; }
  }
  return {
    key: hit ? hit.key : D.norm(name || skin.id),
    name: hit ? hit.name : (name || skin.id),
    nat: hit ? hit.nat : (D.countryCode(skin.country) || ''),
    number: String(number || '').replace(/[^0-9]/g, '').slice(0, 3),
    db: hit || null,
  };
}

// Regroupe les skins d'une ou plusieurs voitures d'une meme ecurie par pilote
function buildDrivers(entries, year, playerTokens, lineage) {
  const by = {};
  for (const { car, skin, carVariant } of entries) {
    if (isPlayerSkin(skin, playerTokens) || skin.generated) continue;
    const d = skinDriver(skin, year);
    if (!d.name) continue;
    const g = by[d.key] || (by[d.key] = { key: d.key, name: d.name, nat: d.nat, numbers: [], db: d.db, skins: [], count: 0, prio: 99 });
    if (d.number) g.numbers.push(d.number);
    if (!g.nat && d.nat) g.nat = d.nat;
    g.count++;
    if (skin.priority != null) g.prio = Math.min(g.prio, skin.priority);
    g.skins.push({ fromVariant: !!carVariant, car: car.id, skin: skin.id, penalty: skinPenalty(skin.id) + (carVariant ? 3 : 0), circuit: circuitOfName(skin.id) || (carVariant ? circuitOfName(carVariant) : null), preview: skin.preview });
  }
  const list = Object.values(by).map(g => {
    const sorted = g.skins.slice().sort((a, b) => a.penalty - b.penalty || a.skin.length - b.skin.length);
    let base = sorted[0];
    // toutes ses livrees portent un nom de Grand Prix (ex. VRC 2025 : « SF25_AbuDhabi », « SF25_Miami »…) :
    // la livree de base = celle d'un Grand Prix « normal » (Abou Dhabi en priorite), pas une livree speciale (Miami, Las Vegas, Monza…)
    if (base.circuit && !g.skins.some(x => !x.circuit && !isTest(x.skin))) {
      const score = x => (isTest(x.skin) ? 1 : 0) + (SPECIAL_GP.has(x.circuit) ? 2 : 0) + (x.circuit === 'abudhabi' ? -1 : 0) + (x.fromVariant ? 2 : 0) + (tokens(x.skin).some(t => SPECIAL_TOKENS.has(t)) ? 2 : 0);
      base = g.skins.slice().sort((a, b) => score(a) - score(b) || a.penalty - b.penalty || a.skin.length - b.skin.length)[0];
      base = Object.assign({}, base, { generic: true });
    }
    const variants = {};
    // une voiture « speciale » (ex. Sauber 2025 special) l'emporte sur la voiture de base pour le meme circuit
    const fromVar = {};
    for (const s of g.skins) if (s.circuit && !(base.generic && s.skin === base.skin && s.car === base.car) && (!variants[s.circuit] || (s.fromVariant && !fromVar[s.circuit]))) { variants[s.circuit] = { car: s.car, skin: s.skin }; if (s.fromVariant) fromVar[s.circuit] = true; }
    // toutes les autres livrees du pilote (speciales sans circuit reconnu, 2e livree d'un meme circuit...) : visibles dans le showroom, sans effet sur les courses
    for (const s of g.skins) {
      if (s.skin === base.skin && s.car === base.car) continue;
      if (Object.values(variants).some(v => v.car === s.car && v.skin === s.skin)) continue;
      const k = variants[s.skin] ? s.skin + '@' + s.car : s.skin;
      variants[k] = { car: s.car, skin: s.skin };
    }
    const rating = g.db ? D.ratingFor(g.db, year) : null;
    return {
      id: g.key, name: g.name, nat: g.nat, number: majority(g.numbers) || '', rating, known: !!g.db,
      car: base.car, skin: base.skin, variants, count: g.count, prio: g.prio,
    };
  });
  // titulaires : les vrais titulaires de l'annee d'abord (donnees/lineups), puis le plus de skins, la priorite CM et la note
  const LU = require('./donnees/lineups');
  for (const d of list) { const k = lineage ? LU.seatOf(lineage, year, { key: d.id, name: d.name }) : -1; d.lineupSeat = k < 0 ? 9 : k; }
  list.sort((a, b) => (a.lineupSeat - b.lineupSeat) || (b.count - a.count) || (a.prio - b.prio) || ((b.rating || 0) - (a.rating || 0)));
  for (const d of list) delete d.lineupSeat;
  return list;
}

function makeTeam(lineage, year, entries, playerTokens, carId) {
  const drivers = buildDrivers(entries, year, playerTokens, lineage);
  if (!drivers.length) return null;
  const teamTexts = entries.map(e => e.skin.team).filter(Boolean);
  const order = T.teamRank(lineage, year);
  const official = (T.ORDER[year] || T.ORDER[Math.min(2026, Math.max(2007, year))] || '').split(' ').includes(lineage);
  return {
    id: lineage, lineage, name: T.teamName(lineage, year), fullName: majority(teamTexts) || T.teamName(lineage, year),
    color: T.teamColor(lineage, year), rating: T.teamRating(lineage, year), rank: order.rank, prev: T.prevRank(lineage, year), official,
    car: carId || majority(drivers.map(d => d.car)), drivers: drivers.slice(0, 2), reserves: drivers.slice(2),
  };
}

// Mono-modele dont seules quelques ecuries ont une livree (RSS 2026 : 4 ecuries + 6 paires de livrees fictives de l'auteur) :
// les ecuries qui manquent roulent avec les livrees de l'auteur, la couleur la plus proche ; pilotes repris d'une autre saison de la meme annee.
const LIVERY_COLORS = [[/aqua|teal|turquoise/, '#27F4D2'], [/blue/, '#1E5BC6'], [/black/, '#202020'], [/white/, '#F0F0F0'], [/silver|gr[ae]y/, '#A8ABAD'], [/orange/, '#FF8000'], [/yellow/, '#FFD800'], [/green/, '#1E8449'], [/pink/, '#FF87BC'], [/purple|violet/, '#6A3FB5'], [/red/, '#D40000']];
function fillSeason({ car, year, lin }, packs, playerTokens) {
  const donor = packs.filter(p => p.year === year).sort((a, b) => b.teams.reduce((n, t) => n + t.drivers.length, 0) - a.teams.reduce((n, t) => n + t.drivers.length, 0))[0];
  if (!donor || !car.brand) return null;
  const teams = Object.entries(lin).map(([l, ss]) => makeTeam(l, year, ss.map(skin => ({ car, skin })), playerTokens, car.id)).filter(Boolean);
  // livrees fictives de l'auteur (equipe = la marque), par paires de meme couleur
  const groups = {};
  for (const sk of Object.values(car.skins)) {
    if (sk.generated || isPlayerSkin(sk, playerTokens) || D.norm(sk.team) !== D.norm(car.brand)) continue;
    const key = sk.id.toLowerCase().replace(/^[\d_\s-]+|[\d_\s-]+$/g, '');
    (groups[key] = groups[key] || []).push(sk.id);
  }
  const free = Object.entries(groups).filter(([, ids]) => ids.length >= 2).map(([key, ids]) => ({ ids: ids.sort(), color: (LIVERY_COLORS.find(([re]) => re.test(key)) || [])[1] || '#808080' }));
  const taken = new Set(teams.flatMap(t => t.drivers.map(d => d.id)));
  const missing = donor.teams.filter(t => t.official && t.drivers.length && !teams.some(x => x.lineage === t.lineage)).sort((a, b) => a.rank - b.rank).slice(0, free.length);
  if (teams.length + missing.length < 8) return null;
  const rgb = c => [1, 3, 5].map(i => parseInt(String(c).slice(i, i + 2), 16));
  const dist = (a, b) => { const x = rgb(a), y = rgb(b); return x.reduce((n, v, i) => n + (v - y[i]) * (v - y[i]), 0); };
  const pairs = missing.flatMap(t => free.map(g => ({ t, g, d: dist(t.color, g.color) }))).sort((a, b) => a.d - b.d);
  const done = new Set();
  for (const { t, g } of pairs) {
    if (done.has(t) || done.has(g)) continue;
    done.add(t); done.add(g);
    const drivers = t.drivers.filter(d => !taken.has(d.id)).slice(0, 2).map((d, i) => Object.assign({}, d, { car: car.id, skin: g.ids[i], variants: {} }));
    if (drivers.length) teams.push(Object.assign({}, t, { car: car.id, altCars: [], drivers, reserves: [], borrowed: true }));
  }
  teams.sort((a, b) => (a.prev ?? a.rank) - (b.prev ?? b.rank));
  return { id: 'car_' + car.id, year, kind: 'single', label: car.name, source: car.brand, cars: [car.id], teams };
}

function detectSeasons(content, opts) {
  opts = opts || {};
  const playerTokens = (opts.playerTokens || []).map(t => t[0] === '=' ? t : U.stripAccents(t).toLowerCase());
  const packs = [];
  const yearMembers = {}; // year -> fam -> [{car, lineage}]
  const extras = {}; // year -> lineage -> [carId]
  const partials = []; // mono-modele avec seulement quelques vraies ecuries : complete plus bas

  for (const car of Object.values(content.cars)) {
    if (!isF1Like(car)) continue;
    const year = car.year || (car.name.match(/\b(20[0-3]\d)\b/) || [])[1] | 0;
    if (!year || year < 2007 || year > 2030) continue;
    const skins = Object.values(car.skins).filter(s => !isPlayerSkin(s, playerTokens));
    if (!skins.length) continue;
    const fam = familyOf(car);
    // lignees presentes dans les skins
    const lin = {};
    for (const s of skins) {
      const l = T.detectLineage(s.team || '', year) || T.detectLineage(s.id, year);
      if (l) (lin[l] = lin[l] || []).push(s);
    }
    const linCount = Object.keys(lin).length;
    if (!fam && linCount >= 6) {
      // Pack mono-modele (toutes les ecuries sur la meme voiture)
      const teams = [];
      for (const [l, ss] of Object.entries(lin)) {
        const t = makeTeam(l, year, ss.map(skin => ({ car, skin })), playerTokens, car.id);
        if (t) teams.push(t);
      }
      teams.sort((a, b) => (a.prev ?? a.rank) - (b.prev ?? b.rank));
      packs.push({ id: 'car_' + car.id, year, kind: 'single', label: car.name, source: car.brand, cars: [car.id], teams });
      continue;
    }
    if (!fam && linCount >= 2) partials.push({ car, year, lin });
    // Voiture d'une seule ecurie
    const carLin = T.detectLineage(car.name + ' ' + car.id, year) || majority(skins.map(s => T.detectLineage(s.team, year)));
    if (!carLin) continue;
    const famKey = fam ? fam.fam : 'solo';
    ((yearMembers[year] = yearMembers[year] || {})[famKey] = yearMembers[year][famKey] || []).push({ car, lineage: carLin, variant: fam ? fam.variant : 'solo', label: fam ? fam.label : '' });
  }

  for (const [yStr, fams] of Object.entries(yearMembers)) {
    const year = +yStr;
    const famList = Object.entries(fams).map(([k, members]) => ({ k, members, lins: new Set(members.map(m => m.lineage)) }))
      .sort((a, b) => b.lins.size - a.lins.size);
    for (const f of famList) {
      if (f.k === 'solo' || f.lins.size < 6) {
        for (const m of f.members) ((extras[year] = extras[year] || {})[m.lineage] = extras[year][m.lineage] || []).push(m.car.id);
        continue;
      }
      const teams = [];
      for (const l of f.lins) {
        const members = f.members.filter(m => m.lineage === l);
        const base = members.find(m => !m.variant) || members[0];
        const entries = [];
        for (const m of members) for (const s of Object.values(m.car.skins)) entries.push({ car: m.car, skin: s, carVariant: m === base ? '' : (m.variant || m.car.id) });
        const t = makeTeam(l, year, entries, playerTokens, base.car.id);
        if (t) { t.car = base.car.id; t.altCars = members.filter(m => m !== base).map(m => m.car.id); teams.push(t); }
      }
      teams.sort((a, b) => (a.prev ?? a.rank) - (b.prev ?? b.rank));
      packs.push({ id: f.k, year, kind: 'multi', label: f.members[0].label || f.k, source: 'Multi-modèles', cars: f.members.map(m => m.car.id), teams });
    }
  }

  // Ajoute les voitures isolees comme alternatives ou pour completer une grille
  for (const p of packs) {
    if (p.kind !== 'multi') continue;
    const ex = extras[p.year] || {};
    for (const [l, cars] of Object.entries(ex)) {
      const t = p.teams.find(x => x.lineage === l);
      if (t) { t.altCars = Array.from(new Set((t.altCars || []).concat(cars))); continue; }
      const entries = [];
      for (const cid of cars) for (const s of Object.values(content.cars[cid].skins)) entries.push({ car: content.cars[cid], skin: s });
      const nt = makeTeam(l, p.year, entries, playerTokens, cars[0]);
      if (nt) { nt.added = true; p.teams.push(nt); }
    }
    p.teams.sort((a, b) => (a.prev ?? a.rank) - (b.prev ?? b.rank));
  }

  // Packs mono-modele incomplets : une voiture « soeur » (meme marque, meme annee, meme nom de base,
  // ex. Formula Hybrid 2022 pour la Formula Hybrid 2022 S) apporte l'ecurie qui manque
  const norm = x => U.stripAccents(String(x || '')).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  for (const p of packs) {
    if (p.kind !== 'single') continue;
    const base = content.cars[p.cars[0]];
    const ex = extras[p.year] || {};
    const official = (T.ORDER[p.year] || '').split(' ').filter(Boolean);
    for (const [l, cars] of Object.entries(ex)) {
      if (!official.includes(l) || p.teams.some(t => t.lineage === l)) continue;
      const sib = cars.filter(cid => {
        const c = content.cars[cid];
        if (!c || cid === base.id) return false;
        const a = norm(base.id), b = norm(cid), na = norm(base.name), nb = norm(c.name);
        const sameBrand = !base.brand || !c.brand || norm(base.brand) === norm(c.brand);
        return sameBrand && (a.startsWith(b) || b.startsWith(a) || na.startsWith(nb) || nb.startsWith(na));
      });
      if (!sib.length) continue;
      const entries = [];
      for (const cid of sib) for (const sk of Object.values(content.cars[cid].skins)) entries.push({ car: content.cars[cid], skin: sk });
      const nt = makeTeam(l, p.year, entries, playerTokens, sib[0]);
      if (nt) { nt.added = true; nt.car = sib[0]; p.teams.push(nt); p.cars = Array.from(new Set(p.cars.concat(sib))); }
    }
    p.teams.sort((a, b) => (a.prev ?? a.rank) - (b.prev ?? b.rank));
  }

  for (const x of partials) { const p = fillSeason(x, packs, playerTokens); if (p) packs.push(p); }

  for (const p of packs) {
    p.officialTeams = p.teams.filter(t => t.official).length;
    p.expectedTeams = ((T.ORDER[p.year] || '').split(' ').filter(Boolean)).length || 10;
    p.complete = p.officialTeams >= p.expectedTeams;
    p.hasCalendar = CI.hasCalendar(p.year);
    p.title = NOMS.saison(p.year, p.label);
    p.drivers = p.teams.reduce((n, t) => n + t.drivers.length, 0);
  }
  packs.sort((a, b) => b.year - a.year || (b.kind === 'multi') - (a.kind === 'multi') || b.officialTeams - a.officialTeams);
  return packs;
}

// Autres championnats de monoplaces (F4, F3, F2, Super Formula, IndyCar, Formula E) : voir donnees/series.js
const SER = require('./donnees/series');
const NOMS = require('./noms');
const JUNIOR_DEFS = SER.ids().map(level => ({ level, title: SER.get(level).title, cars: SER.get(level).cars }));

const FIRST = ['Lucas', 'Hugo', 'Matteo', 'Leo', 'Oliver', 'Noah', 'Mateo', 'Thomas', 'Luca', 'Nathan', 'Arthur', 'Diego', 'Kai', 'Jonas', 'Rafael',
  'Ethan', 'Max', 'Tom', 'Enzo', 'Felix', 'Victor', 'Adam', 'Pedro', 'Ren', 'Sota', 'Liam', 'Gabriel', 'Nico', 'Sam', 'Jules', 'Marco', 'Alex', 'Elias', 'Theo'];
const LAST = ['Martin', 'Bernard', 'Rossi', 'Ferrari', 'Garcia', 'Lopez', 'Smith', 'Walker', 'Müller', 'Schneider', 'de Jong', 'Van Dijk', 'Silva', 'Santos',
  'Tanaka', 'Sato', 'Johnson', 'Brown', 'Dubois', 'Moreau', 'Conti', 'Ricci', 'Fernandez', 'Novak', 'Kowalski', 'Andersen', 'Lindqvist', 'Costa', 'Reyes',
  'Hughes', 'Fischer', 'Weber', 'Laurent', 'Marchetti', 'Okafor', 'Kim', 'Ramos', 'Nielsen', 'Hayes', 'Bianchi'];
const NAT_POOL = ['FRA', 'ITA', 'ESP', 'GBR', 'DEU', 'NLD', 'BRA', 'JPN', 'USA', 'AUS', 'BEL', 'DNK', 'SWE', 'MEX', 'ARG', 'POL'];

function personLike(name) {
  if (!name || /[#0-9@]/.test(name)) return false;
  if (/motorsport|racing|team|academy|scuderia|collective|dynamics|alliance|studio|engineering|sport|crew|squad|garage|works|gp\b/i.test(name)) return false;
  return name.trim().split(/\s+/).length >= 2;
}

// Nom d'ecurie lisible : sans numero en tete, sans « (Round 1-2) », sans le nom du pilote devant
function cleanTeam(t) {
  let s = String(t || '').replace(/\([^)]*\)/g, ' ').replace(/^#?\d+\s*[-:]?\s*/, '').replace(/\s+/g, ' ').trim();
  const parts = s.split(/\s+[-–]\s+/);
  if (parts.length > 1 && personLike(parts[0])) s = parts.slice(1).join(' - ');
  return s || String(t || '');
}

function fictionalDriver(seed) {
  const r = U.rng('pilote_' + seed);
  return { name: FIRST[Math.floor(r() * FIRST.length)] + ' ' + LAST[Math.floor(r() * LAST.length)], nat: NAT_POOL[Math.floor(r() * NAT_POOL.length)] };
}

function detectJuniors(content, opts) {
  opts = opts || {};
  const playerTokens = (opts.playerTokens || []).map(t => t[0] === '=' ? t : U.stripAccents(t).toLowerCase());
  const out = [];
  for (const def of JUNIOR_DEFS) {
    const variants = [];
    for (const [id, carYear] of def.cars) {
      const car = content.cars[id];
      if (!car) continue;
      const skins = Object.values(car.skins).filter(s => !isPlayerSkin(s, playerTokens));
      if (!skins.length) continue;
      const teamCount = {};
      for (const s of skins) teamCount[s.team || ''] = (teamCount[s.team || ''] || 0) + 1;
      const by = {};
      for (const s of skins) {
        const raw = (s.driver || '').trim();
        const real = personLike(raw);
        const key = real ? D.norm(raw) : 'skin_' + s.id;
        if (!by[key]) by[key] = { s, raw, real };
        else if (skinPenalty(s.id) < skinPenalty(by[key].s.id)) by[key].s = s;
      }
      let list = Object.values(by).sort((a, b) => (b.real - a.real) || skinPenalty(a.s.id) - skinPenalty(b.s.id));
      const perTeam = {};
      list = list.filter(x => {
        const t = x.s.team || '';
        if (!t || teamCount[t] > 8) return true;
        perTeam[t] = (perTeam[t] || 0) + 1;
        return perTeam[t] <= 3;
      });
      const rnd = U.rng('junior_' + id);
      const usedNames = new Set();
      const drivers = list.slice(0, 26).map((x, i) => {
        let name = x.real ? x.raw : null, nat = null;
        const hit = name ? D.lookup(name, 2025) : null;
        if (!name) {
          let f = fictionalDriver(id + '_' + x.s.id), k = 0;
          while (usedNames.has(f.name) && k < 20) f = fictionalDriver(id + '_' + x.s.id + '_' + (++k));
          name = f.name; nat = f.nat;
        }
        usedNames.add(name);
        const team = cleanTeam((x.s.team && teamCount[x.s.team] <= 8) ? x.s.team : (x.s.name && !personLike(x.s.name) && !/^[0-9_ -]+$/.test(x.s.name) ? x.s.name.replace(/^#?\d+\s*/, '').trim() : '') || 'Équipe ' + (Math.floor(i / 2) + 1));
        return { id: hit ? hit.key : D.norm(name), name: hit ? hit.name : name, nat: hit ? hit.nat : (D.countryCode(x.s.country) || nat || ''),
          number: String(x.s.number || '').replace(/[^0-9]/g, '').slice(0, 3), team, car: id, skin: x.s.id,
          rating: hit ? Math.min(86, D.ratingFor(hit, 2025)) : Math.round(68 + rnd() * 14) };
      });
      // voiture avec peu de livrees (ex. une seule) : plateau complete par des pilotes fictifs qui partagent les livrees
      if (drivers.length < 16) {
        const base = drivers.length;
        // jamais les livrees de l'ecurie du joueur (celles de son coequipier) tant qu'une autre existe
        const teams = new Set(Object.values(car.skins).filter(s => isPlayerSkin(s, playerTokens) && s.team).map(s => D.norm(s.team)));
        const open = skins.filter(s => !teams.has(D.norm(s.team || ''))), share = open.length ? open : skins;
        for (let k = base; k < 20; k++) {
          const sk = share[k % share.length];
          let f = fictionalDriver(id + '_pad_' + k), n = 0;
          while (usedNames.has(f.name) && n < 20) f = fictionalDriver(id + '_pad_' + k + '_' + (++n));
          usedNames.add(f.name);
          drivers.push({ id: D.norm(f.name), name: f.name, nat: f.nat, number: String(k + 1), team: '', car: id, skin: sk.id, rating: Math.round(68 + rnd() * 14) });
        }
        drivers.forEach((d, i) => { if (!d.team || skins.length < 4) d.team = 'Équipe ' + (Math.floor(i / 2) + 1); });
      }
      // toutes les livrees de la voiture (y compris les tiennes) : tu peux rouler avec n'importe laquelle
      const liveries = Object.values(car.skins).filter(s => !s.generated).map(s => {
        const own = isPlayerSkin(s, playerTokens);
        const label = (s.name && !/^[0-9_ -]+$/.test(s.name) ? s.name : s.id).replace(/_/g, ' ');
        return { skin: s.id, label, team: cleanTeam(s.team || ''), driver: s.driver || '', number: String(s.number || ''), own };
      }).sort((a, b) => (b.own - a.own) || a.label.localeCompare(b.label));
      variants.push({ car: id, carName: car.name, year: carYear, drivers, liveries });
    }
    if (!variants.length) continue;
    // variantes : de la plus recente a la plus ancienne ; annee de fin = arrivee de la suivante - 1
    variants.sort((a, b) => b.year - a.year);
    const noRange = SER.get(def.level) && SER.get(def.level).noRange;
    variants.forEach((v, i) => { const newer = variants.slice(0, i).filter(x => x.year > v.year).pop(); v.until = noRange ? v.year : newer ? newer.year - 1 : null; });
    out.push({ level: def.level, title: def.title, car: variants[0].car, carName: variants[0].carName, drivers: variants[0].drivers, variants });
  }
  return out;
}

module.exports = { buildDrivers, detectSeasons, detectJuniors, circuitOfName, skinDriver, isF1Like, familyOf, isPlayerSkin, fictionalDriver, CIRCUIT_TOKENS, tokens };
