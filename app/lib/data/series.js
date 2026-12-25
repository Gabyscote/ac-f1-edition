'use strict';
// Autres championnats de monoplaces (hors F1) : voitures candidates, calendrier, points, regles
// cars : [id du mod AC, annee d'arrivee de cette voiture] (de la plus recente a la plus ancienne)
// rounds : 'circuit@MM-DD' ; km : distance d'une course complete
const SERIES = {
  F2: {
    title: 'Formule 2', short: 'F2', ladder: true,
    cars: [['rss_formula_rss_2_v6_2024', 2024], ['vrc_formula_beta_2024_csp', 2024], ['rss_formula_rss_2_v6_2020', 2018], ['rss_formula_rss_2_v8', 2011], ['vrc_formula_beta_2008', 2008]],
    rounds: 'bahrain@03-02 jeddah@03-09 melbourne@03-16 emilia@05-18 monaco@05-25 barcelona@06-01 austria@06-29 silverstone@07-06 spa@07-27 hungaroring@08-03 monza@09-07 baku@09-21 losail@11-30 abudhabi@12-07',
    sprint: { reverse: 10, points: [10, 8, 6, 5, 4, 3, 2, 1] }, // course courte, grille inversee
    km: 170, points: [25, 18, 15, 12, 10, 8, 6, 4, 2, 1], pole: 2, fastestLap: 1, drs: true, vsc: true,
    tyres: 'Deux gommes par week-end, arrêt obligatoire',
    desc: 'L\'antichambre de la F1 (GP2 avant 2017) : DRS, arrêt au stand obligatoire.',
  },
  F3: {
    title: 'Formule 3', short: 'F3', ladder: true,
    cars: [['rss_formula_rss_3_v6_2026', 2025], ['rss_formula_rss_3_v6', 2019]],
    rounds: 'bahrain@03-02 melbourne@03-16 emilia@05-18 monaco@05-25 barcelona@06-01 austria@06-29 silverstone@07-06 spa@07-27 hungaroring@08-03 monza@09-07',
    sprint: { reverse: 12, points: [10, 9, 8, 7, 6, 5, 4, 3, 2, 1] },
    km: 120, points: [25, 18, 15, 12, 10, 8, 6, 4, 2, 1], pole: 2, fastestLap: 1, drs: true, vsc: true,
    tyres: 'Durs et tendres (Pirelli) + pneus pluie',
    desc: 'Le plateau des Grands Prix, avec DRS et 30 pilotes au départ.',
  },
  F4: {
    title: 'Formule 4', short: 'F4', ladder: true,
    cars: [['rss_formula_rss_4_2024', 2022], ['mygale_21_gen_2', 2022], ['rss_formula_rss_4', 2014], ['tatuusfa1', 2014]],
    rounds: 'vallelunga@04-06 lemans@04-20 imola@05-04 barcelona@05-18 magnycours@06-01 spa@06-15 austria@06-29 zandvoort@07-13 hungaroring@07-27 mugello@09-07 monza@09-21 silverstone@10-05',
    maxRounds: 7, km: 75, points: [25, 18, 15, 12, 10, 8, 6, 4, 2, 1], pole: 0, fastestLap: 0, drs: false, vsc: false,
    tyres: 'Un seul type de slicks + pneus pluie',
    desc: 'Première marche des monoplaces : voitures légères, pas de DRS, courses courtes.',
  },
  SF: {
    title: 'Super Formula', short: 'SF',
    cars: [['rss_formula_rss_supreme_25', 2023], ['rss_formula_rss_supreme', 2019]],
    rounds: 'suzuka@03-09 fuji@05-04 sepang@05-25 korea@07-13 shanghai@09-14',
    km: 185, points: [20, 15, 11, 8, 6, 5, 4, 3, 2, 1], pole: 3, fastestLap: 0, drs: false, vsc: false,
    tyres: 'Un seul type de slicks + pneus pluie',
    desc: 'Le championnat japonais, les monoplaces les plus rapides après la F1. Pas de DRS.',
  },
  INDY: {
    title: 'IndyCar', short: 'IndyCar',
    cars: [['vrc_formula_na_2021_road', 2021], ['rss_formula_americas_2020', 2020], ['vrc_formula_na_2018_road', 2018], ['vrc_formula_na_2012_road', 2012], ['vrc_formula_na_1999_road', 1999]],
    rounds: 'interlagos@03-16 cota@03-23 lagunaseca@04-13 indianapolis@05-10 montreal@06-15 daytona@07-20 mexico@08-17 lasvegas@10-12',
    ovals: 'southstar@04-27 mexico_oval@06-29 daytona_oval@08-31', // manches ajoutees si la partie veut des ovales
    km: 250, points: [50, 40, 35, 32, 30, 28, 26, 24, 22, 20, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5], pole: 1, fastestLap: 0, drs: false, vsc: false,
    tyres: 'Pneus durs (noirs) et tendres (rouges)',
    desc: 'Le championnat américain sur circuits routiers : longues courses, barème de points IndyCar.',
  },
  FE: {
    title: 'Formula E', short: 'FE',
    cars: [['formula_e_gen4', 2026], ['vrc_formula_lithium_2023_csp', 2023], ['vrc_2019_formula_lithium', 2018]],
    rounds: 'mexico@01-11 jeddah@02-15 miami@04-12 monaco@05-03 shanghai@05-31 madrid@06-21 valencia@07-12 singapore@08-02',
    km: 90, points: [25, 18, 15, 12, 10, 8, 6, 4, 2, 1], pole: 3, fastestLap: 1, drs: false, vsc: true,
    tyres: 'Un seul type de pneus pour toutes les conditions',
    desc: 'Monoplaces électriques sur des circuits urbains, courses courtes et serrées.',
  },
  CLASSIC: {
    title: 'F1 classiques', short: 'Classique', noRange: true, byYear: true,
    cars: [['vrc_1997_williams_fw19', 1997], ['vrc_1997_ferrari_f310b', 1997], ['vrc_1991_jordan_191', 1991], ['rss_formula_1990', 1990], ['rss_formula_1990_v10', 1990],
      ['vrc_1988_mclaren_mp4-4_r04', 1988], ['lotus_98t', 1986], ['rss_formula_1986', 1986], ['rss_formula_79', 1979], ['ferrari_312t', 1975], ['ks_lotus_72d', 1972],
      ['rss_formula_70', 1970], ['lotus_49', 1967], ['ks_ferrari_312_67', 1967], ['ks_lotus_25', 1962], ['ks_maserati_250f_12cyl', 1957]],
    rounds: 'monaco@05-12 zandvoort@06-02 spa@06-16 magnycours@07-07 silverstone@07-21 hockenheim@08-04 nurburgring@08-18 austria@09-01 monza@09-08 interlagos@10-20',
    km: 305, points: [25, 18, 15, 12, 10, 8, 6, 4, 2, 1], pole: 0, fastestLap: 0, drs: 'year', vsc: false,
    tyres: 'Selon l\'époque de la voiture',
    desc: 'Les F1 d\'avant 2000 installées à l\'unité (Lotus 49, Ferrari 312T, McLaren MP4/4…) : tout le plateau avec la même voiture, sur des circuits historiques.',
  },
  // F1 installees a l'unite (2000 et apres) : affichees dans l'onglet Formule 1, a leur annee
  F1X: {
    title: 'Formule 1', short: 'F1', noRange: true, hidden: true, f1: true,
    cars: [['vrc_formula_g_2024', 2024], ['rss_formula_hybrid_x', 2022], ['rss_formula_2013', 2013], ['lotus_exos_125_s1', 2011], ['rss_formula_2010', 2010],
      ['F12006_Renault', 2006], ['vrc_2005_renault_r25', 2005], ['vrc_2005_mclaren_mp420', 2005], ['ks_ferrari_f2004', 2004], ['rss_formula_2000', 2000]],
    rounds: '',
    km: 305, points: [25, 18, 15, 12, 10, 8, 6, 4, 2, 1], pole: 0, fastestLap: 0, drs: 'year', vsc: 'year',
    tyres: 'Selon l\'année',
    desc: 'F1 installée à l\'unité : tout le plateau avec la même voiture, calendrier de son année.',
  },
};

function get(level) { return SERIES[level] || null; }
function ids() { return Object.keys(SERIES); }

function calendar(level, year, ovals) {
  const s = SERIES[level];
  if (!s) return [];
  return (s.rounds + (ovals && s.ovals ? ' ' + s.ovals : '')).split(/\s+/).filter(Boolean).map(tok => { const [id, md] = tok.split('@'); return { event: id, date: year + '-' + md }; });
}

// Resume des regles pour l'interface (meme forme que les regles F1)
function rulesInfo(level) {
  const s = SERIES[level];
  if (!s) return null;
  return {
    points: s.points.slice(0, 10), fastestLap: !!s.fastestLap, fastestLapPts: s.fastestLap, pole: s.pole, doubleFinale: false, sprint: false, sprintPoints: [],
    drs: { label: s.drs === 'year' ? 'Selon l\'année de la voiture (à partir de 2011)' : s.drs ? 'Oui, à partir du 3e tour' : 'Non' }, vsc: s.vsc, tyres: s.tyres, series: s.title,
  };
}

module.exports = { SERIES, get, ids, calendar, rulesInfo };
