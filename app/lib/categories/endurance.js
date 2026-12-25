'use strict';
// Endurance multi-classes (facon WEC / ELMS) : Hypercar, LMP2, LMP3, GT3 sur la meme piste.
// Reconnaissance des voitures installees, composition du plateau, calendrier, points par classe.
const U = require('../util');

// Classes, de la plus rapide a la plus lente (ordre de la grille de depart)
const CLASSES = [
  { id: 'HYPERCAR', label: 'Hypercar', color: '#e4002b', kmh: 205, desc: 'Prototypes de pointe (LMH, LMDh, anciennes LMP1)',
    re: /\blmh\b|\blmdh\b|\bgtp\b|\blmp1\b|\b963\b|499 ?p|gr010|ts0[45]0|\b919\b|\br18\b|v-?series\.?r|9x8|m hybrid|valkyrie.*lm|(scg|glickenhaus) ?007|vanwall|alpine a42\d|sc63|arx-?06|isotta|tipo 6/ },
  { id: 'LMP2', label: 'LMP2', color: '#0072ce', kmh: 192, desc: 'Prototypes clients (Oreca 07 et voisines)',
    re: /\blmp2\b|oreca ?07|js ?p217|dallara ?p217|riley ?mk ?30|\bp217\b/ },
  { id: 'LMP3', label: 'LMP3', color: '#8e44ad', kmh: 175, desc: 'Prototypes d\'entrée (Ligier JS P320, Duqueine D08, Ginetta G61…)',
    re: /\blmp3\b|js ?p3(20)?\b|duqueine|ginetta ?g61|norma ?m30|adess/ },
  { id: 'GT3', label: 'GT3', color: '#f39200', kmh: 165, desc: 'GT de course (LMGT3, GT3, anciennes GTE)',
    re: /\blmgt3\b|\bgt3\b|\bgte\b|gt3 ?r\b|\bgt-?am\b|\bgt-?pro\b/ },
];
const BY_ID = Object.fromEntries(CLASSES.map(c => [c.id, c]));

// Calendrier type (circuits connus du launcher). km : distance de reference pour 6 h de course
const CALENDAR = [
  { event: 'losail', md: '02-28', name: '1812 km du Qatar', hours: 10 },
  { event: 'imola', md: '04-20', name: '6 Heures d\'Imola', hours: 6 },
  { event: 'spa', md: '05-10', name: '6 Heures de Spa-Francorchamps', hours: 6 },
  { event: 'sarthe', md: '06-14', name: '24 Heures du Mans', hours: 24 },
  { event: 'interlagos', md: '07-13', name: '6 Heures de São Paulo', hours: 6 },
  { event: 'cota', md: '09-07', name: 'Lone Star Le Mans', hours: 6 },
  { event: 'fuji', md: '09-28', name: '6 Heures de Fuji', hours: 6 },
  { event: 'bahrain', md: '11-08', name: '8 Heures de Bahreïn', hours: 8 },
];

// Championnat GT (GT3 seules) : manches sprint d'1 h, manches de 3 h et les 24 Heures de Spa
const GT_CALENDAR = [
  { event: 'paulricard', md: '04-12', name: '3 Heures du Paul Ricard', hours: 3 },
  { event: 'monza', md: '04-27', name: '3 Heures de Monza', hours: 3 },
  { event: 'zandvoort', md: '05-11', name: 'Sprint de Zandvoort', hours: 1 },
  { event: 'spa', md: '06-29', name: '24 Heures de Spa', hours: 24 },
  { event: 'nurburgring', md: '08-31', name: '3 Heures du Nürburgring', hours: 3 },
  { event: 'hungaroring', md: '09-14', name: 'Sprint du Hungaroring', hours: 1 },
  { event: 'valencia', md: '09-28', name: 'Sprint de Valence', hours: 1 },
  { event: 'barcelona', md: '10-12', name: '3 Heures de Barcelone', hours: 3 },
];

// Bareme WEC (par classe) ; les courses de plus de 10 h comptent double
const POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
const POLE_POINTS = 1;
function pointsFor(posInClass, hours) {
  const p = POINTS[posInClass] || 0;
  return hours >= 10 ? p * 2 : hours >= 8 ? Math.round(p * 1.5) : p;
}

const ROAD = /safety ?car|pace ?car|medical|laferrari|\bfxx\b|fxx ?k|599 ?xx|\b\d{3} ?xx\b|pagani|zonda|huayra|aventador|sesto ?elemento|revuelto|\bsian\b|centenario|chiron|veyron|\bdivo\b|\bmclaren p1\b|\bp1 ?gtr\b|\bsenna\b|speedtail|\b918\b|carrera gt|\benzo\b|koenigsegg|agera|jesko|regera|\bone:?1\b|rimac|nevera|valkyrie(?! ?amr ?pro)(?!.*\b(lmh|wec|le ?mans)\b)|\bsf90\b|stradale|\broad ?car\b|street/;
function carText(car) {
  return U.stripAccents([car.id, car.name, car.brand, car.cls, (car.tags || []).join(' ')].join(' ')).toLowerCase().replace(/_/g, ' ');
}
// Classe d'endurance d'une voiture (ou null). Une monoplace n'est jamais classee ici.
function classOf(car) {
  if (!car) return null;
  const t = carText(car);
  if (/formula|formule|\bf1\b|open ?wheel|monoplace|\bf[234]\b|indy|kart/.test(t)) return null;
  // voitures de route, de piste hors championnat et voitures de securite : jamais dans le plateau
  if (String(car.cls || '').toLowerCase() === 'street' || ROAD.test(t)) return null;
  for (const c of CLASSES) if (c.re.test(t)) return c.id;
  // le mot « hypercar » seul designe souvent une supercar de route (LaFerrari, Pagani...) : il faut un indice de prototype de course
  if (/hypercar/.test(t) && /\bwec\b|le ?mans|prototype|\blmp\b|endurance/.test(t)) return 'HYPERCAR';
  return null;
}

// Voitures installees par classe, avec leurs livrees utilisables
function detect(content) {
  const out = {};
  for (const c of CLASSES) out[c.id] = [];
  for (const car of Object.values((content && content.cars) || {})) {
    const cls = classOf(car);
    if (!cls) continue;
    const skins = Object.values(car.skins || {}).filter(s => !s.generated);
    if (!skins.length) continue;
    out[cls].push({ car: car.id, name: car.name, brand: car.brand, year: car.year, skins: skins.map(s => ({ skin: s.id, team: s.team, driver: s.driver, number: s.number, country: s.country, name: s.name })) });
  }
  for (const k of Object.keys(out)) out[k].sort((a, b) => (b.year || 0) - (a.year || 0) || a.name.localeCompare(b.name));
  return out;
}
function summary(content) {
  const d = detect(content);
  return CLASSES.map(c => ({ id: c.id, label: c.label, color: c.color, desc: c.desc, cars: d[c.id].length, liveries: d[c.id].reduce((n, x) => n + x.skins.length, 0) }));
}

const FIRST = ['Lucas', 'Hugo', 'Matteo', 'Oliver', 'Noah', 'Thomas', 'Nathan', 'Arthur', 'Diego', 'Kai', 'Jonas', 'Rafael', 'Kenta', 'Felix', 'Victor', 'Sam', 'Nico', 'Louis', 'Antoine', 'Marco'];
const LAST = ['Martin', 'Bernard', 'Rossi', 'Garcia', 'Lopez', 'Walker', 'Müller', 'Schneider', 'de Jong', 'Silva', 'Santos', 'Yamada', 'Dubois', 'Laurent', 'Novak', 'Berg', 'Costa', 'Moreau', 'Fischer', 'Hayes'];
const NATS = ['FRA', 'ITA', 'ESP', 'GBR', 'DEU', 'NLD', 'BRA', 'JPN', 'USA', 'BEL', 'DNK', 'POL', 'CHE', 'AUT', 'PRT'];
function personLike(n) { return !!n && !/[#0-9@]/.test(n) && n.trim().split(/\s+/).length >= 2 && !/racing|team|motorsport|sport|works|engineering/i.test(n); }
function fictional(seed, used) {
  for (let k = 0; k < 30; k++) {
    const r = U.rng('endu_' + seed + '_' + k);
    const name = FIRST[Math.floor(r() * FIRST.length)] + ' ' + LAST[Math.floor(r() * LAST.length)];
    if (!used.has(name)) { used.add(name); return { name, nat: NATS[Math.floor(r() * NATS.length)] }; }
  }
  return { name: 'Pilote ' + (used.size + 1), nat: '' };
}

/*
 Plateau : o = { content, counts: { HYPERCAR: 8, LMP2: 6, ... }, player: { cls, car, skin }, profile, seed, difficulty, aggression }
 Retourne les engages (index 0 = joueur), dans l'ordre de la grille : classes rapides devant
*/
function buildRoster(o) {
  const det = detect(o.content);
  const used = new Set();
  const roster = [];
  const prof = o.profile || {};
  const pl = o.player || {};
  const seed = o.seed || 'endu';
  for (const c of CLASSES) {
    const cars = det[c.id];
    const want = Math.max(0, Math.min(20, +((o.counts || {})[c.id]) || 0)) + (pl.cls === c.id ? 1 : 0);
    if (!cars.length || !want) continue;
    // livrees a repartir : un modele apres l'autre pour varier le plateau
    const pool = [];
    const maxSk = Math.max(...cars.map(x => x.skins.length));
    for (let i = 0; i < maxSk; i++) for (const car of cars) if (car.skins[i]) pool.push({ car, sk: car.skins[i] });
    let k = 0;
    if (pl.cls === c.id) {
      const pc = cars.find(x => x.car === pl.car) || cars[0];
      const ps = pc.skins.find(s => s.skin === pl.skin) || pc.skins[0];
      roster.push({ id: 'player', isPlayer: true, cls: c.id, car: pc.car, carName: pc.name, skin: ps.skin, team: ps.team || prof.team || 'Mon équipe', number: String(prof.number || ps.number || ''),
        name: prof.name || 'Pilote', nat: prof.nat || 'FRA' });
      const pi = pool.findIndex(x => x.car.car === pc.car && x.sk.skin === ps.skin); if (pi >= 0) pool.splice(pi, 1);
    }
    while (roster.filter(r => r.cls === c.id).length < want && pool.length) {
      const x = pool[k % pool.length]; k++;
      const dn = personLike(x.sk.driver) && !used.has(x.sk.driver) ? (used.add(x.sk.driver), { name: x.sk.driver, nat: x.sk.country && x.sk.country.length === 3 ? x.sk.country : '' }) : fictional(seed + '_' + c.id + '_' + roster.length, used);
      roster.push({ id: c.id.toLowerCase() + '_' + roster.length, cls: c.id, car: x.car.car, carName: x.car.name, skin: x.sk.skin, team: x.sk.team || x.car.name, number: String(x.sk.number || ''), name: dn.name, nat: dn.nat });
      if (k > pool.length * 3) break;
    }
  }
  // niveau des IA : celui choisi, avec un peu d'ecart entre les equipages
  const lvl = U.clamp(+o.difficulty || 92, 60, 100), agg = U.clamp(+o.aggression || 30, 0, 100);
  roster.forEach((e, i) => { if (!e.isPlayer) { const r = U.rng(seed + '_lvl_' + e.id)(); e.level = Math.round(U.clamp(lvl - 3 + r * 5, 60, 100) * 10) / 10; e.aggression = agg; } });
  // le joueur en premier (CAR_0 d'AC), puis la grille par classe
  roster.sort((a, b) => (b.isPlayer ? 1 : 0) - (a.isPlayer ? 1 : 0));
  return roster;
}

// Ordre de depart : classes rapides devant (le joueur a sa place dans sa classe, au milieu)
function startingGrid(roster) {
  const order = [];
  for (const c of CLASSES) {
    const inC = roster.map((e, i) => ({ e, i })).filter(x => x.e.cls === c.id);
    const pl = inC.findIndex(x => x.e.isPlayer);
    if (pl >= 0) { const [p] = inC.splice(pl, 1); inC.splice(Math.floor(inC.length / 2), 0, p); }
    order.push(...inC.map(x => x.i));
  }
  return order;
}

// Duree reelle et acceleration du temps : une course de N heures jouee en M minutes garde le passage jour / nuit
function timing(o) {
  const realMin = U.clamp(+o.realMinutes || 60, 10, 24 * 60);
  const raceHours = U.clamp(+o.raceHours || realMin / 60, 0.5, 24);
  const mult = U.clamp(Math.round(raceHours * 60 / realMin * 10) / 10, 1, 60);
  return { realMin, raceHours, timeMult: mult };
}

// Classement d'une course multi-classes a partir du classement general (index de voiture AC)
function classify(roster, rows, hours) {
  const perClass = {};
  const general = rows.map(r => {
    const e = roster[r.car] || {};
    perClass[e.cls] = (perClass[e.cls] || 0) + 1;
    const posClass = perClass[e.cls];
    return { id: e.id, name: e.name, team: e.team, cls: e.cls, car: e.carName, pos: r.pos, posClass, laps: r.laps, gap: r.gap, best: r.best, dnf: !!r.dnf, penalty: r.penalty || 0, isPlayer: !!e.isPlayer,
      points: r.dnf ? 0 : pointsFor(posClass - 1, hours || 6) };
  });
  return general;
}

// Classement du championnat par classe
function standings(calendar) {
  const out = {};
  for (const rd of calendar || []) {
    const res = rd.results && rd.results.race;
    if (!res) continue;
    for (const r of res) {
      const T = out[r.cls] = out[r.cls] || {};
      const k = r.id;
      const row = T[k] = T[k] || { id: r.id, name: r.name, team: r.team, car: r.car, cls: r.cls, points: 0, wins: 0, podiums: 0, isPlayer: r.isPlayer };
      row.points += r.points || 0;
      if (!r.dnf && r.posClass === 1) row.wins++;
      if (!r.dnf && r.posClass <= 3) row.podiums++;
    }
    if (rd.results.pole) for (const [cls, id] of Object.entries(rd.results.pole)) { const row = out[cls] && out[cls][id]; if (row) row.points += POLE_POINTS; }
  }
  const res = {};
  for (const c of CLASSES) if (out[c.id]) res[c.id] = Object.values(out[c.id]).sort((a, b) => b.points - a.points || b.wins - a.wins || b.podiums - a.podiums);
  return res;
}

// regles propres a l'endurance, pour l'appli en jeu : depart lance, changement de pilote.
// Le deuxieme pilote est celui choisi, sinon un pilote invente (jamais l'ami qui roule deja dans l'autre voiture)
function rulesIni(rules, s) {
  const me = s.roster[0] || {}, relay = rules.relais === 'reel' ? 2 : rules.relais === 'nom' ? 1 : 0;
  const p = (s.cfg && s.cfg.copilot) ? { name: s.cfg.copilot, nat: me.nat } : fictional('copilote_' + s.id, new Set(s.roster.map(e => e.name)));
  return { rolling: rules.depart === 'lance', relay, copilot: relay ? p.name : '', copilotNat: relay ? p.nat : '', playerNat: me.nat || '' };
}

module.exports = { rulesIni, GT_CALENDAR, CLASSES, BY_ID, CALENDAR, POINTS, POLE_POINTS, classOf, detect, summary, buildRoster, startingGrid, timing, classify, standings, pointsFor, fictional, personLike, carText };
