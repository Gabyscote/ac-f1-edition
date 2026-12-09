'use strict';
// Ecuries : lignees (une meme "place" sur la grille au fil des annees), noms, couleurs, hierarchie par saison
const { stripAccents } = require('../util');

// Nom officiel court + couleur par lignee et par periode
const LINEAGES = {
  ferrari: [[2007, 2099, 'Ferrari', '#DC0000']],
  mclaren: [[2007, 2014, 'McLaren', '#B6B6B6'], [2015, 2016, 'McLaren', '#4A4A4A'], [2017, 2099, 'McLaren', '#FF8000']],
  redbull: [[2007, 2099, 'Red Bull', '#1E41FF']],
  brackley: [[2007, 2008, 'Honda', '#E6E6E6'], [2009, 2009, 'Brawn GP', '#D6FF00'], [2010, 2099, 'Mercedes', '#00D2BE']],
  williams: [[2007, 2099, 'Williams', '#005AFF']],
  enstone: [[2007, 2010, 'Renault', '#FFD800'], [2011, 2011, 'Lotus Renault GP', '#1A1A1A'], [2012, 2015, 'Lotus', '#B59410'],
    [2016, 2020, 'Renault', '#FFF500'], [2021, 2099, 'Alpine', '#0093CC']],
  faenza: [[2007, 2019, 'Toro Rosso', '#2B4BFF'], [2020, 2023, 'AlphaTauri', '#2B4562'], [2024, 2024, 'RB', '#6692FF'], [2025, 2099, 'Racing Bulls', '#6C98FF']],
  hinwil: [[2007, 2009, 'BMW Sauber', '#5B8CD6'], [2010, 2018, 'Sauber', '#006EFF'], [2019, 2023, 'Alfa Romeo', '#900000'],
    [2024, 2025, 'Kick Sauber', '#52E252'], [2026, 2099, 'Audi', '#BB0A30']],
  aston: [[2007, 2007, 'Spyker', '#FF6A00'], [2008, 2018, 'Force India', '#F596C8'], [2019, 2020, 'Racing Point', '#F596C8'], [2021, 2099, 'Aston Martin', '#006F62']],
  toyota: [[2007, 2009, 'Toyota', '#CC0000']],
  superaguri: [[2007, 2008, 'Super Aguri', '#E8E8E8']],
  haas: [[2016, 2099, 'Haas', '#B6BABD']],
  caterham: [[2010, 2010, 'Lotus Racing', '#00573F'], [2011, 2011, 'Team Lotus', '#00573F'], [2012, 2014, 'Caterham', '#005030']],
  banbury: [[2010, 2011, 'Virgin', '#CC0000'], [2012, 2015, 'Marussia', '#6E0000'], [2016, 2016, 'Manor', '#323232']],
  hrt: [[2010, 2012, 'HRT', '#9B8B5A']],
  cadillac: [[2026, 2099, 'Cadillac', '#C8C8C8']],
};

// Ordre de performance (meilleure ecurie en premier) par saison
const ORDER = {
  2007: 'ferrari mclaren hinwil enstone williams redbull toyota faenza brackley superaguri aston',
  2008: 'ferrari mclaren hinwil enstone toyota faenza redbull williams brackley aston superaguri',
  2009: 'brackley redbull mclaren ferrari toyota hinwil williams enstone aston faenza',
  2010: 'redbull mclaren ferrari brackley enstone williams aston hinwil faenza caterham hrt banbury',
  2011: 'redbull mclaren ferrari brackley enstone aston hinwil faenza williams caterham hrt banbury',
  2012: 'redbull ferrari mclaren enstone brackley hinwil aston williams faenza caterham banbury hrt',
  2013: 'redbull brackley ferrari enstone mclaren aston hinwil faenza williams banbury caterham',
  2014: 'brackley redbull williams ferrari mclaren aston faenza enstone banbury hinwil caterham',
  2015: 'brackley ferrari williams redbull aston enstone faenza hinwil mclaren banbury',
  2016: 'brackley redbull ferrari aston williams mclaren faenza haas enstone hinwil banbury',
  2017: 'brackley ferrari redbull aston williams enstone faenza haas mclaren hinwil',
  2018: 'brackley ferrari redbull enstone haas mclaren aston hinwil faenza williams',
  2019: 'brackley ferrari redbull mclaren enstone faenza aston hinwil haas williams',
  2020: 'brackley redbull mclaren aston enstone ferrari faenza hinwil haas williams',
  2021: 'brackley redbull ferrari mclaren enstone faenza aston williams hinwil haas',
  2022: 'redbull ferrari brackley enstone mclaren hinwil aston haas faenza williams',
  2023: 'redbull brackley ferrari mclaren aston enstone williams faenza hinwil haas',
  2024: 'mclaren ferrari redbull brackley aston enstone haas faenza williams hinwil',
  2025: 'mclaren brackley redbull ferrari williams faenza aston haas hinwil enstone',
  2026: 'brackley ferrari mclaren redbull enstone haas faenza williams hinwil aston cadillac',
};

// Reconnaissance d'une ecurie a partir d'un texte (nom d'equipe, nom de la voiture, dossier)
// On garde la correspondance la plus a gauche : "Williams Mercedes" -> Williams, "Haas Ferrari" -> Haas
const PATTERNS = [
  ['redbull', /red ?bull|\brbr\b|\brb ?\d+\b|oracle/],
  ['ferrari', /ferrari|\bsf ?\d|\bf20\d\d|\bf1 ?75\b|\bf60\b|\bf10b?\b|\bf138\b|\bf14 ?t\b/],
  ['mclaren', /mclaren|\bmcl ?\d|\bmp4/],
  ['brackley', /brawn|mercedes|\bamg\b|petronas|\bw ?(0[1-9]|1[0-9])\b|\bmgp|honda/],
  ['williams', /williams|\bfw ?\d/],
  ['enstone', /alpine|\ba5\d\d\b|renault|lotus/],
  ['hinwil', /sauber|alfa ?romeo|\bkick\b|\bstake\b|\baudi\b|\bc\d\d\b/],
  ['aston', /force ?india|racing ?point|aston|\bamr ?\d|spyker|\bvjm/],
  ['toyota', /toyota|\btf1\d/],
  ['superaguri', /super ?aguri|\bsa0\d/],
  ['haas', /haas|\bvf ?\d/],
  ['caterham', /caterham|lotus racing|team lotus|\bt12[78]\b/],
  ['banbury', /virgin|marussia|manor|\bmr0\d|\bvr ?0\d/],
  ['hrt', /\bhrt\b|hispania/],
  ['cadillac', /cadillac|\bmac ?26|\bcad ?26/],
];
const FAENZA = /toro ?rosso|alpha ?tauri|racing ?bulls|vcarb|visa ?cash|\brb ?f1\b|\brb formula|\brb \d{4}|\brb\b(?! ?\d)|\bstr ?\d|\bat0\d/;

function detectLineage(text, year) {
  const t = ' ' + stripAccents(String(text || '')).toLowerCase().replace(/[_\-.]/g, ' ') + ' ';
  if (FAENZA.test(t)) return 'faenza';
  if (year >= 2026 && /\br26\b/.test(t) && !/renault/.test(t)) return 'hinwil';
  // sponsor-titre devant le nom de l'ecurie : « Aston Martin Red Bull Racing » (2018-2020) = Red Bull
  if (/aston ?martin red ?bull|red ?bull racing/.test(t)) return 'redbull';
  let best = null, bestIdx = 1e9;
  for (const [lin, re] of PATTERNS) {
    const m = t.match(re);
    if (m && m.index < bestIdx) { best = lin; bestIdx = m.index; }
  }
  if (best === 'enstone' && /lotus/.test(t) && !/renault/.test(t) && year && year <= 2011) return 'caterham';
  if (best === 'caterham' && /renault/.test(t) && year && year === 2011 && !/team lotus|lotus racing/.test(t)) return 'enstone';
  return best;
}

function teamName(lineage, year) {
  const l = LINEAGES[lineage];
  if (!l) return lineage;
  for (const [a, b, name] of l) if (year >= a && year <= b) return name;
  return l[l.length - 1][2];
}

function teamColor(lineage, year) {
  const l = LINEAGES[lineage];
  if (!l) return '#888888';
  for (const [a, b, , col] of l) if (year >= a && year <= b) return col;
  return l[l.length - 1][3];
}

// Rang de performance (0 = meilleure) ; equipes inconnues au milieu
function teamRank(lineage, year) {
  let y = year;
  if (!ORDER[y]) y = year > 2026 ? 2026 : year < 2007 ? 2007 : y;
  const list = (ORDER[y] || '').split(' ');
  const i = list.indexOf(lineage);
  return { rank: i < 0 ? Math.floor(list.length / 2) : i, count: list.length || 10 };
}

// Place au championnat constructeurs de l'annee d'avant (pour l'ordre d'affichage) ; nouvelles equipes a la fin
function prevRank(lineage, year) {
  const list = (ORDER[year - 1] || '').split(' ').filter(Boolean);
  if (!list.length) return teamRank(lineage, year).rank;
  const i = list.indexOf(lineage);
  return i < 0 ? 50 + teamRank(lineage, year).rank : i;
}

// Couleurs des bandes du fond des photos : [grande bande, bande fine, filet], d'apres la voiture de l'annee
const BANDS = {
  redbull: [[2005, 2026, '#1E2A5E', '#FFC906', '#D8113A']],
  mclaren: [[2017, 2018, '#FF8000', '#1A1A1A', '#47C7FC'], [2019, 2022, '#FF8000', '#47C7FC', '#1A1A1A'], [2023, 2026, '#FF8000', '#1A1A1A', '#9EA3A8'], [2007, 2016, '#B9BDC2', '#E10600', '#1A1A1A']],
  ferrari: [[2007, 2026, '#D40000', '#FFE600', '#1A1A1A']],
  brackley: [[2014, 2019, '#A7ADB3', '#00D2BE', '#1A1A1A'], [2020, 2021, '#1A1A1A', '#00D2BE', '#A7ADB3'], [2022, 2022, '#A7ADB3', '#00D2BE', '#1A1A1A'], [2023, 2026, '#1A1A1A', '#00D2BE', '#A7ADB3'], [2009, 2009, '#E8E8E8', '#C8F000', '#1A1A1A'], [2010, 2013, '#A7ADB3', '#00D2BE', '#1A1A1A']],
  aston: [[2021, 2021, '#0B6B5E', '#F596C8', '#CEDC00'], [2008, 2016, '#F47B20', '#2E9E48', '#C8CCD0'], [2021, 2026, '#00594F', '#CEDC00', '#E8E8E8'], [2019, 2020, '#F596C8', '#0A2A6B', '#E8E8E8']],
  enstone: [[2021, 2021, '#1B4FB8', '#E10600', '#E8E8E8'], [2011, 2011, '#1A1A1A', '#C9A227', '#E8E8E8'], [2021, 2026, '#0078C1', '#FF6FB5', '#0A1A3A'], [2016, 2020, '#FFF500', '#1A1A1A', '#E8E8E8'], [2012, 2015, '#1A1A1A', '#C9A227', '#E10600']],
  williams: [[2020, 2026, '#0A5BD8', '#041E42', '#00A3E0'], [2014, 2017, '#E8E8E8', '#0A2A6B', '#E10600']],
  faenza: [[2024, 2026, '#3A5BDB', '#E8E8E8', '#E10600'], [2020, 2023, '#E8E8E8', '#1E2A5E', '#E10600'], [2007, 2019, '#1E2A5E', '#E10600', '#C0C4C8']],
  haas: [[2016, 2026, '#B6BABD', '#E10600', '#1A1A1A']],
  hinwil: [[2018, 2018, '#9B0000', '#E8E8E8', '#1A1A1A'], [2026, 2026, '#9DA3A8', '#FF2D00', '#1A1A1A'], [2024, 2025, '#52E252', '#1A1A1A', '#E8E8E8'], [2019, 2023, '#9B0000', '#E8E8E8', '#1A1A1A']],
  banbury: [[2016, 2016, '#1E3FA0', '#E10600', '#E8E8E8']],
  cadillac: [[2026, 2026, '#B8BCC2', '#1A1A1A', '#C9A15B']],
};
const hexMix = (hex, t, to) => { const c = [1, 3, 5].map(i => parseInt(hex.substr(i, 2), 16)); return '#' + c.map(v => Math.round(v + (to - v) * t).toString(16).padStart(2, '0')).join(''); };
function bandColors(lineage, year, color) {
  for (const [a, b, c1, c2, c3] of BANDS[lineage] || []) if (year >= a && year <= b) return [c1, c2, c3];
  const c = /^#[0-9a-f]{6}$/i.test(color || '') ? color : teamColor(lineage, year);
  return [c, hexMix(c, 0.45, 0), hexMix(c, 0.55, 255)];
}

function bandsCovered(lineage, year) { return (BANDS[lineage] || []).some(([a, b]) => year >= a && year <= b); }

// Note de l'ecurie (100 = meilleure)
// Points au championnat constructeurs (meme ordre que ORDER) : les ecarts reels entre ecuries
// (2023 : Red Bull loin devant ; 2021 : Mercedes et Red Bull au coude a coude ; 2007 : McLaren avant son exclusion)
const POINTS = {
  2007: [204, 218, 101, 51, 33, 24, 13, 8, 6, 4, 1],
  2008: [172, 151, 135, 80, 56, 39, 29, 26, 14, 0, 0],
  2009: [172, 153.5, 71, 70, 59.5, 36, 34.5, 26, 13, 8],
  2010: [498, 454, 396, 214, 163, 69, 68, 44, 13, 0, 0, 0],
  2011: [650, 497, 375, 165, 73, 69, 44, 41, 5, 0, 0, 0],
  2012: [460, 400, 378, 303, 142, 126, 109, 76, 26, 0, 0, 0],
  2013: [596, 360, 354, 315, 122, 77, 57, 33, 5, 0, 0],
  2014: [701, 405, 320, 216, 181, 155, 30, 10, 2, 0, 0],
  2015: [703, 428, 257, 187, 136, 78, 67, 36, 27, 0],
  2016: [765, 468, 398, 173, 138, 76, 63, 29, 8, 2, 1],
  2017: [668, 522, 368, 187, 83, 57, 53, 47, 30, 5],
  2018: [655, 571, 419, 122, 93, 62, 52, 48, 33, 7],
  2019: [739, 504, 417, 145, 91, 85, 73, 57, 28, 1],
  2020: [573, 319, 202, 195, 181, 131, 107, 8, 3, 0],
  2021: [613.5, 585.5, 323.5, 275, 155, 142, 77, 23, 13, 0],
  2022: [759, 554, 515, 173, 159, 55, 55, 37, 35, 8],
  2023: [860, 409, 406, 302, 280, 120, 28, 25, 16, 12],
  2024: [666, 652, 589, 468, 94, 65, 58, 46, 17, 4],
  2025: [833, 469, 451, 398, 137, 92, 89, 79, 70, 22],
};
// Note de l'ecurie (80 a 100) : surtout ses points (racine de la part du meilleur total), un peu son rang
function teamRating(lineage, year) {
  const { rank, count } = teamRank(lineage, year);
  const byRank = 100 - 20 * rank / Math.max(1, count - 1);
  let y = year;
  if (!ORDER[y]) y = year > 2026 ? 2026 : year < 2007 ? 2007 : y;
  const pts = POINTS[y], list = (ORDER[y] || '').split(' ');
  const i = list.indexOf(lineage);
  if (!pts || i < 0 || pts.length !== list.length) return Math.round(byRank * 10) / 10;
  const max = Math.max(...pts) || 1;
  const byPts = 80 + 20 * Math.sqrt(Math.max(0, pts[i]) / max);
  return Math.round((0.7 * byPts + 0.3 * byRank) * 10) / 10;
}

const BANDS_REDONE = [['aston', 2008, 2016], ['aston', 2021, 2021], ['enstone', 2011, 2011], ['enstone', 2021, 2021], ['hinwil', 2018, 2018], ['banbury', 2016, 2016]];
const bandsRedone = (lineage, year) => BANDS_REDONE.some(([l, a, b]) => l === lineage && year >= a && year <= b);

module.exports = { bandsRedone, LINEAGES, ORDER, detectLineage, teamName, teamColor, teamRank, teamRating, prevRank, bandColors, bandsCovered };
