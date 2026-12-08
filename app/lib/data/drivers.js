'use strict';
// Base pilotes : nom affiche, nationalite (code 3 lettres), annee de naissance, niveau au sommet (0-100)
const { stripAccents } = require('../util');

const RAW = `Max Verstappen|NLD|1997|97
Lewis Hamilton|GBR|1985|96
Fernando Alonso|ESP|1981|95
Sebastian Vettel|DEU|1987|94
Charles Leclerc|MCO|1997|94
Lando Norris|GBR|1999|94
Oscar Piastri|AUS|2001|93
George Russell|GBR|1998|93
Michael Schumacher|DEU|1969|97
Kimi Raikkonen|FIN|1979|92
Nico Rosberg|DEU|1985|92
Carlos Sainz|ESP|1994|91
Jenson Button|GBR|1980|91
Daniel Ricciardo|AUS|1989|91
Kimi Antonelli|ITA|2006|91
Robert Kubica|POL|1984|90
Felipe Massa|BRA|1981|89
Mark Webber|AUS|1976|89
Valtteri Bottas|FIN|1989|89
Sergio Perez|MEX|1990|88
Nico Hulkenberg|DEU|1987|88
Pierre Gasly|FRA|1996|88
Alexander Albon|THA|1996|88
Esteban Ocon|FRA|1996|87
Oliver Bearman|GBR|2005|87
Isack Hadjar|FRA|2004|87
Rubens Barrichello|BRA|1972|87
Gabriel Bortoleto|BRA|2004|86
Yuki Tsunoda|JPN|2000|86
Romain Grosjean|FRA|1986|86
Nick Heidfeld|DEU|1977|86
David Coulthard|GBR|1971|86
Liam Lawson|NZL|2002|85
Kevin Magnussen|DNK|1992|85
Heikki Kovalainen|FIN|1981|85
Jarno Trulli|ITA|1974|85
Jules Bianchi|FRA|1989|85
Daniil Kvyat|RUS|1994|84
Giancarlo Fisichella|ITA|1973|84
Ralf Schumacher|DEU|1975|84
Kamui Kobayashi|JPN|1986|84
Jean-Eric Vergne|FRA|1990|84
Arvid Lindblad|GBR|2007|84
Lance Stroll|CAN|1998|83
Franco Colapinto|ARG|2003|83
Timo Glock|DEU|1982|83
Adrian Sutil|DEU|1983|83
Sebastien Buemi|CHE|1988|83
Paul di Resta|GBR|1986|83
Stoffel Vandoorne|BEL|1992|83
Sebastien Bourdais|FRA|1979|82
Pastor Maldonado|VEN|1985|82
Pascal Wehrlein|DEU|1994|82
Jack Doohan|AUS|2003|81
Jaime Alguersuari|ESP|1990|81
Vitaly Petrov|RUS|1984|81
Felipe Nasr|BRA|1992|81
Antonio Giovinazzi|ITA|1993|81
Mick Schumacher|DEU|1999|81
Zhou Guanyu|CHN|1999|81
Takuma Sato|JPN|1977|81
Alexander Wurz|AUT|1974|81
Bruno Senna|BRA|1983|80
Marcus Ericsson|SWE|1990|80
Brendon Hartley|NZL|1989|80
Nyck de Vries|NLD|1995|80
Anthony Davidson|GBR|1979|80
Pedro de la Rosa|ESP|1971|80
Felipe Drugovich|BRA|2000|80
Theo Pourchaire|FRA|2003|80
Paul Aron|EST|2004|80
Nelson Piquet Jr|BRA|1985|79
Esteban Gutierrez|MEX|1991|79
Jolyon Palmer|GBR|1991|79
Vitantonio Liuzzi|ITA|1981|79
Lucas di Grassi|BRA|1984|79
Ayumu Iwasa|JPN|2001|79
Victor Martins|FRA|2001|79
Frederik Vesti|DNK|2002|79
Robert Shwartzman|ISR|1999|79
Charles Pic|FRA|1990|78
Alexander Rossi|USA|1991|78
Sergey Sirotkin|RUS|1995|78
Luke Browning|GBR|2002|78
Jak Crawford|USA|2005|78
Dino Beganovic|SWE|2004|78
Richard Verschoor|NLD|2000|78
Zane Maloney|BRB|2003|78
Leonardo Fornaroli|ITA|2004|78
Alex Dunne|IRL|2005|78
Max Chilton|GBR|1991|77
Giedo van der Garde|NLD|1985|77
Nicholas Latifi|CAN|1995|77
Scott Speed|USA|1983|77
Kazuki Nakajima|JPN|1985|77
Gabriele Mini|ITA|2005|77
Logan Sargeant|USA|2000|76
Christijan Albers|NLD|1979|76
Jerome d'Ambrosio|BEL|1985|76
Kush Maini|IND|2000|76
Sergio Sette Camara|BRA|1998|76
Roberto Merhi|ESP|1991|75
Will Stevens|GBR|1991|75
Markus Winkelhock|DEU|1980|75
Karun Chandhok|IND|1984|75
Rio Haryanto|IDN|1993|74
Nikita Mazepin|RUS|1999|74
Sakon Yamamoto|JPN|1982|74
Narain Karthikeyan|IND|1977|74
Juan Pablo Montoya|COL|1975|88`;

const ALIASES = {
  'alex albon': 'alexander albon', 'andrea kimi antonelli': 'kimi antonelli', 'andrea antonelli': 'kimi antonelli',
  'guanyu zhou': 'zhou guanyu', 'zhou guan yu': 'zhou guanyu', 'niko hulkenberg': 'nico hulkenberg', 'nico hulkenburg': 'nico hulkenberg',
  'valterri bottas': 'valtteri bottas', 'takumo sato': 'takuma sato', 'daniel riccardo': 'daniel ricciardo',
  'carlos sainz jr': 'carlos sainz', 'george russel': 'george russell', 'ollie bearman': 'oliver bearman',
  'nelsinho piquet': 'nelson piquet jr', 'nelson piquet': 'nelson piquet jr', 'checo perez': 'sergio perez',
  'sebastien vettel': 'sebastian vettel', 'kimi raikonnen': 'kimi raikkonen', 'kimi raikkonnen': 'kimi raikkonen',
  'jean eric vergne': 'jean-eric vergne', 'jev': 'jean-eric vergne', 'pedro de la rosa': 'pedro de la rosa',
  'paul di resta': 'paul di resta', 'lucas di grassi': 'lucas di grassi', 'jerome dambrosio': "jerome d'ambrosio",
  'jerome d ambrosio': "jerome d'ambrosio", 'max verstapen': 'max verstappen', 'charles leclerc': 'charles leclerc',
  'yuki tsunoda': 'yuki tsunoda', 'gabriel bortoletto': 'gabriel bortoleto', 'isaac hadjar': 'isack hadjar',
  'kevin magnusen': 'kevin magnussen', 'romain grosjeant': 'romain grosjean', 'esteban gutierez': 'esteban gutierrez',
};

const NATIONS = {
  NLD: 'Netherlands', GBR: 'Great Britain', ESP: 'Spain', DEU: 'Germany', MCO: 'Monaco', AUS: 'Australia', FIN: 'Finland',
  ITA: 'Italy', POL: 'Poland', BRA: 'Brazil', MEX: 'Mexico', FRA: 'France', THA: 'Thailand', JPN: 'Japan', DNK: 'Denmark',
  NZL: 'New Zealand', RUS: 'Russia', CAN: 'Canada', ARG: 'Argentina', CHE: 'Switzerland', BEL: 'Belgium', VEN: 'Venezuela',
  CHN: 'China', AUT: 'Austria', SWE: 'Sweden', USA: 'United States', IND: 'India', IDN: 'Indonesia', COL: 'Colombia',
  EST: 'Estonia', ISR: 'Israel', IRL: 'Ireland', BRB: 'Barbados', PRT: 'Portugal', CZE: 'Czech Republic', HUN: 'Hungary',
  RSA: 'South Africa', NOR: 'Norway', ARE: 'United Arab Emirates', KOR: 'South Korea', MYS: 'Malaysia', CHL: 'Chile', URY: 'Uruguay',
};

// Pays libre (ui_skin "country") -> code
const COUNTRY_TO_CODE = (() => {
  const m = {};
  for (const [code, name] of Object.entries(NATIONS)) { m[name.toLowerCase()] = code; m[code.toLowerCase()] = code; }
  Object.assign(m, {
    'united kingdom': 'GBR', 'uk': 'GBR', 'england': 'GBR', 'scotland': 'GBR', 'wales': 'GBR', 'gb': 'GBR', 'great-britain': 'GBR', 'british': 'GBR',
    'nederlands': 'NLD', 'netherland': 'NLD', 'holland': 'NLD', 'nl': 'NLD', 'dutch': 'NLD', 'pays-bas': 'NLD',
    'es': 'ESP', 'espana': 'ESP', 'spanish': 'ESP', 'espagne': 'ESP',
    'ger': 'DEU', 'deutschland': 'DEU', 'de': 'DEU', 'german': 'DEU', 'allemagne': 'DEU',
    'fr': 'FRA', 'french': 'FRA', 'brazilian': 'BRA', 'brasil': 'BRA', 'bra': 'BRA', 'bresil': 'BRA',
    'it': 'ITA', 'italia': 'ITA', 'italian': 'ITA', 'italie': 'ITA', 'fin': 'FIN', 'finnish': 'FIN', 'finlande': 'FIN',
    'aus': 'AUS', 'australian': 'AUS', 'australie': 'AUS', 'mex': 'MEX', 'mexican': 'MEX', 'mexique': 'MEX',
    'jp': 'JPN', 'japanese': 'JPN', 'japon': 'JPN', 'us': 'USA', 'usa': 'USA', 'u.s.a.': 'USA', 'united states of america': 'USA', 'american': 'USA', 'etats-unis': 'USA',
    'ca': 'CAN', 'canadian': 'CAN', 'ch': 'CHE', 'swiss': 'CHE', 'suisse': 'CHE', 'switzerland': 'CHE',
    'dk': 'DNK', 'danish': 'DNK', 'danemark': 'DNK', 'nz': 'NZL', 'russian federation': 'RUS', 'ru': 'RUS',
    'thai': 'THA', 'thailande': 'THA', 'cn': 'CHN', 'chinese': 'CHN', 'chine': 'CHN', 'monegasque': 'MCO', 'mc': 'MCO',
    'be': 'BEL', 'belgian': 'BEL', 'belgique': 'BEL', 'at': 'AUT', 'austrian': 'AUT', 'autriche': 'AUT',
    'pl': 'POL', 'polish': 'POL', 'pologne': 'POL', 'ar': 'ARG', 'argentine': 'ARG', 'argentinian': 'ARG',
    'se': 'SWE', 'swedish': 'SWE', 'suede': 'SWE', 've': 'VEN', 'in': 'IND', 'id': 'IDN', 'indonesie': 'IDN',
    'ee': 'EST', 'il': 'ISR', 'ie': 'IRL', 'bb': 'BRB', 'pt': 'PRT', 'portugal': 'PRT',
  });
  return m;
})();

function norm(s) {
  return stripAccents(String(s || '')).toLowerCase()
    .replace(/[_.]/g, ' ').replace(/\bjr\b|\bjunior\b/g, 'jr').replace(/[^a-z' -]/g, ' ')
    .replace(/-/g, ' ').replace(/\s+/g, ' ').trim().replace(/^(sir|dr) /, '');
}

const DB = {};
const BY_SURNAME = {};
for (const line of RAW.split('\n')) {
  const [name, nat, born, peak] = line.split('|');
  const key = norm(name);
  DB[key] = { key, name, nat, born: +born, peak: +peak };
  const parts = key.split(' ');
  const sur = parts[parts.length - 1] === 'jr' ? parts[parts.length - 2] : parts[parts.length - 1];
  (BY_SURNAME[sur] = BY_SURNAME[sur] || []).push(DB[key]);
}
// Zhou : nom de famille en premier
(BY_SURNAME.zhou = BY_SURNAME.zhou || []).push(DB['zhou guanyu']);

function lookup(rawName, year) {
  let k = norm(rawName);
  if (!k) return null;
  if (ALIASES[k]) k = norm(ALIASES[k]);
  if (DB[k]) return DB[k];
  const parts = k.split(' ').filter(Boolean);
  if (parts.length >= 2) {
    const rev = parts.slice(1).concat(parts[0]).join(' ');
    if (DB[rev]) return DB[rev];
    const rev2 = [parts[parts.length - 1]].concat(parts.slice(0, -1)).join(' ');
    if (DB[rev2]) return DB[rev2];
  }
  // par nom de famille
  const tryList = [];
  for (const p of parts.slice().reverse()) if (BY_SURNAME[p]) { tryList.push(...BY_SURNAME[p]); break; }
  let cands = tryList;
  if (cands.length && parts.length >= 2) {
    const ini = parts[0][0];
    cands = cands.filter(c => c.key[0] === ini || c.key.split(' ').some(w => w[0] === ini && w !== c.key.split(' ').pop()));
  }
  if (cands.length > 1 && year) {
    const f = cands.filter(c => year - c.born >= 17 && year - c.born <= 44);
    if (f.length) cands = f;
  }
  return cands.length >= 1 && (cands.length === 1 || parts.length >= 1) ? cands[0] : null;
}

// Niveau du pilote pour une annee donnee (courbe d'age)
function ratingFor(d, year) {
  if (!d) return null;
  if (!year || !d.born) return d.peak;
  const age = year - d.born;
  let r = d.peak;
  if (age < 25) r -= (25 - age) * 1.1;
  if (age > 34) r -= (age - 34) * 0.7;
  return Math.max(60, Math.round(r * 10) / 10);
}

function countryCode(country) {
  if (!country) return null;
  const k = stripAccents(String(country)).toLowerCase().trim();
  return COUNTRY_TO_CODE[k] || (k.length === 3 && NATIONS[k.toUpperCase()] ? k.toUpperCase() : null);
}

function nationName(code) { return NATIONS[code] || ''; }

module.exports = { lookup, ratingFor, countryCode, nationName, norm, NATIONS, DB };
