'use strict';
// Nom affiche par la presentation d'avant-course (jamais celui du launcher) et fabricant de pneus de chaque championnat, selon l'annee.
// Un fabricant pas sur ou partage entre plusieurs n'est pas affiche. Sources : en.wikipedia.org (Formula One tyres, GP2 Series, Dallara SF14,
// Formula E, GT World Challenge Europe Endurance Cup, IndyCar Series), fiaformula3.com, dailysportscar.com (Hypercar Michelin, LMGT3 Goodyear), tyrepress.com.
const NOMS = {
  F1: ['F1', 'Grand Prix', '#ff1f1f'], F1X: ['F1', 'Grand Prix', '#ff1f1f'], CLASSIC: ['F1', 'Classique', '#c99a3c'],
  F2: ['Formule 2', '', '#1f8dff'], F3: ['Formule 3', '', '#ff7a1a'], F4: ['Formule 4', '', '#17b890'],
  SF: ['Super Formula', '', '#e5196f'], INDY: ['IndyCar', '', '#2f6bff'], FE: ['Formula E', '', '#00a3e0'],
  endurance: ['Endurance', '', '#1f7bff'], gt: ['Grand Tourisme', '', '#12a85c'],
};
// [premiere annee, derniere annee, fabricant]
const PNEUS = {
  F1: [[1961, 1963, 'Dunlop'], [1987, 1988, 'Goodyear'], [1992, 1996, 'Goodyear'], [1999, 2000, 'Bridgestone'], [2007, 2010, 'Bridgestone'], [2011, 9999, 'Pirelli']],
  F2: [[2005, 2010, 'Bridgestone'], [2011, 9999, 'Pirelli']], F3: [[2019, 9999, 'Pirelli']],
  SF: [[2014, 2015, 'Bridgestone'], [2016, 9999, 'Yokohama']], INDY: [[2000, 9999, 'Firestone']],
  FE: [[2014, 2022, 'Michelin'], [2023, 2025, 'Hankook'], [2026, 9999, 'Bridgestone']], // 2026 : la voiture Gen4
  HYPERCAR: [[2021, 9999, 'Michelin']], LMP2: [[2021, 9999, 'Goodyear']], LMP3: [[2015, 9999, 'Michelin']],
  GT3: [[2024, 9999, 'Goodyear']],  // en endurance (LMGT3)
  gt: [[2013, 9999, 'Pirelli']],    // GT World Challenge
};
PNEUS.F1X = PNEUS.CLASSIC = PNEUS.F1;
const nom = cat => { const [a, b, couleur] = NOMS[cat] || NOMS.F1; return { a, b, couleur }; };
const fabricant = (cat, an) => ((PNEUS[cat] || []).find(([x, y]) => an >= x && an <= y) || [])[2] || '';
module.exports = { nom, fabricant };
