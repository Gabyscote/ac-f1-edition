'use strict';
// Pneus secs choisis par le manufacturier (Bridgestone puis Pirelli) pour chaque Grand Prix, de 2007 a 2026.
// 2007-2015 : 2 gommes par course ; depuis 2016 : 3. Le jeu ne laisse que celles-la (lua/Gaby_Strategie_IA/gommes.lua).
// Sources : communiques Pirelli (press.pirelli.com) et Bridgestone, formula1.com, racefans.net, motor.es, pitpass.com, crash.net.
// Deduits, faute d'avoir trouve la paire exacte (Bridgestone annoncait seulement « un cran d'ecart », donc S+H ou SS+M) :
// 2009 istanbul, silverstone, germany_nurb, suzuka, interlagos ; 2010 hungaroring, spa, monza, singapore.
// Cle : gommes de la plus dure a la plus tendre ; valeur : identifiants d'evenement de donnees/circuits.js.
const CIR = require('./circuits');

const T = {
  2007: { 'S M': 'melbourne indianapolis magnycours europe_nurb monza spa fuji', 'M H': 'sepang bahrain barcelona silverstone istanbul shanghai', 'SS S': 'monaco montreal hungaroring interlagos' },
  2008: { 'S M': 'melbourne bahrain magnycours fuji interlagos', 'M H': 'sepang barcelona istanbul silverstone hockenheim spa monza shanghai', 'SS S': 'monaco montreal hungaroring europe_val singapore' },
  2009: { 'SS M': 'melbourne shanghai bahrain germany_nurb interlagos', 'S H': 'sepang barcelona istanbul silverstone suzuka', 'S M': 'spa monza abudhabi', 'SS S': 'monaco hungaroring europe_val singapore' },
  2010: { 'SS M': 'bahrain monaco montreal europe_val hungaroring singapore interlagos abudhabi', 'S H': 'melbourne sepang shanghai barcelona istanbul silverstone spa monza suzuka korea', 'SS H': 'hockenheim' },
  2011: { 'S H': 'melbourne sepang shanghai istanbul barcelona silverstone india', 'SS S': 'monaco montreal hungaroring singapore korea', 'S M': 'europe_val nurburgring spa monza suzuka abudhabi interlagos' },
  2012: { 'S M': 'melbourne shanghai bahrain europe_val hockenheim hungaroring abudhabi', 'M H': 'sepang spa monza cota interlagos', 'S H': 'barcelona silverstone suzuka', 'SS S': 'monaco montreal singapore' },
  2013: { 'SS M': 'melbourne montreal singapore korea', 'M H': 'sepang bahrain barcelona silverstone spa monza suzuka cota interlagos', 'S M': 'shanghai nurburgring hungaroring india abudhabi', 'SS S': 'monaco' },
  2014: { 'S M': 'melbourne bahrain shanghai hungaroring spa sochi cota interlagos', 'M H': 'sepang barcelona silverstone monza suzuka', 'SS S': 'monaco montreal austria hockenheim singapore abudhabi' },
  2015: { 'S M': 'melbourne shanghai bahrain hungaroring spa monza cota mexico interlagos', 'M H': 'sepang barcelona silverstone suzuka', 'SS S': 'monaco montreal austria singapore sochi abudhabi' },
  2016: { 'M S SS': 'melbourne bahrain shanghai sochi europe_baku hungaroring hockenheim spa monza cota mexico', 'H M S': 'barcelona silverstone sepang suzuka interlagos', 'S SS US': 'monaco montreal austria singapore abudhabi' },
  2017: { 'S SS US': 'melbourne sochi monaco montreal austria spa singapore cota mexico abudhabi', 'M S SS': 'shanghai bahrain baku hungaroring monza silverstone sepang suzuka interlagos', 'H M S': 'barcelona' },
  2018: { 'S SS US': 'melbourne baku paulricard austria cota', 'M S SS': 'bahrain barcelona spa monza suzuka interlagos', 'M S US': 'shanghai hockenheim hungaroring', 'SS US HS': 'monaco montreal mexico abudhabi', 'H M S': 'silverstone', 'S US HS': 'singapore sochi' },
  2019: { 123: 'bahrain barcelona silverstone spa suzuka interlagos', 234: 'melbourne shanghai baku paulricard austria hockenheim hungaroring monza sochi mexico cota', 345: 'monaco montreal singapore abudhabi' },
  2020: { 123: 'silverstone barcelona tuscany portimao istanbul', 234: 'austria styria hungaroring silverstone70 spa monza eifel emilia bahrain sakhir', 345: 'sochi abudhabi' },
  2021: { 123: 'portimao barcelona silverstone zandvoort losail', 234: 'bahrain emilia paulricard styria hungaroring spa monza istanbul cota mexico interlagos jeddah', 345: 'monaco baku austria sochi abudhabi' },
  2022: { 123: 'bahrain barcelona silverstone zandvoort suzuka', 234: 'jeddah emilia miami paulricard hungaroring spa monza cota mexico interlagos', 235: 'melbourne', 345: 'monaco baku montreal austria singapore abudhabi' },
  2023: { 123: 'bahrain barcelona silverstone zandvoort suzuka losail', 234: 'jeddah melbourne miami spa cota interlagos', 345: 'baku emilia monaco montreal austria hungaroring monza singapore mexico lasvegas abudhabi' },
  2024: { 123: 'bahrain suzuka barcelona silverstone zandvoort losail', 234: 'jeddah shanghai miami spa cota', 345: 'melbourne emilia monaco montreal austria hungaroring monza baku singapore mexico interlagos lasvegas abudhabi' },
  2025: { 123: 'suzuka bahrain barcelona losail', 134: 'spa cota', 234: 'shanghai silverstone zandvoort interlagos', 245: 'mexico', 345: 'melbourne jeddah miami austria hungaroring monza singapore lasvegas abudhabi', 456: 'emilia monaco montreal baku' },
  2026: { 123: 'suzuka silverstone losail', 234: 'shanghai barcelona spa zandvoort madrid cota bahrain sepang', 345: 'melbourne miami montreal monaco austria hungaroring monza baku singapore mexico interlagos lasvegas abudhabi' },
};
const DUR = ['H', 'M', 'S', 'SS', 'US', 'HS'];
const NOMS = { H: 'Dur', M: 'Médium', S: 'Tendre', SS: 'Super tendre', US: 'Ultra tendre', HS: 'Hyper tendre' };
// annees ou les noms de gommes veulent dire la meme chose : on ne va jamais chercher un autre Grand Prix hors de ces groupes
const EPOQUES = [[2007, 2010], [2011, 2015], [2016, 2017], [2018, 2018], [2019, 2026]];
const base = id => (CIR.circuit(id) || {}).id || id;

const TABLE = {};
for (const y of Object.keys(T)) {
  TABLE[y] = {};
  for (const k of Object.keys(T[y])) {
    const l = /^\d+$/.test(k) ? [...k].map(n => 'C' + n) : k.split(' ').sort((a, b) => DUR.indexOf(a) - DUR.indexOf(b));
    for (const e of T[y][k].split(' ')) TABLE[y][e] = l;
  }
}
function dansAnnee(y, event) {
  const t = TABLE[y];
  if (!t) return null;
  if (t[event]) return t[event];
  const b = base(event), k = Object.keys(t).find(e => e === b) || Object.keys(t).find(e => base(e) === b);
  return k ? t[k] : null;
}
// Pneus autorises : { liste: ['C3','C4','C5'] (du plus dur au plus tendre), annee, exact } ; null si la regle n'existe pas (avant 2007)
function gommes(year, event) {
  const y = Math.min(2026, Math.floor(+year));
  if (!(y >= 2007)) return null;
  const direct = dansAnnee(y, event);
  if (direct) return { liste: direct.slice(), annee: y, exact: true };
  // circuit absent de cette saison (ou releve manquant) : l'annee la plus proche avec les memes noms de gommes
  const [a, z] = EPOQUES.find(e => y >= e[0] && y <= e[1]);
  for (let d = 1; d <= z - a; d++) for (const k of [y - d, y + d]) {
    const l = k >= a && k <= z ? dansAnnee(k, event) : null;
    if (l) return { liste: l.slice(), annee: k, exact: false };
  }
  return { liste: y >= 2019 ? ['C2', 'C3', 'C4'] : y >= 2016 ? ['M', 'S', 'SS'] : ['M', 'S'], annee: null, exact: false };
}
// « C5 (tendre), C4 (médium), C3 (dur) » ; « Super tendre, Tendre »
function libelle(liste) {
  const role = ['dur', 'médium', 'tendre'];
  return (liste || []).map((n, i) => NOMS[n] || n + (liste.length === 3 ? ' (' + role[i] + ')' : '')).reverse().join(', ');
}
module.exports = { gommes, libelle, TABLE };
