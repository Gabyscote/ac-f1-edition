'use strict';
// Reglement sportif F1 par epoque

function racePoints(year) {
  if (year <= 2009) return [10, 8, 6, 5, 4, 3, 2, 1];
  return [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
}

function sprintPoints(year) {
  if (year <= 2021) return [3, 2, 1];
  return [8, 7, 6, 5, 4, 3, 2, 1];
}

// Point du meilleur tour (2019-2024), si le pilote finit dans le top 10
function fastestLapPoint(year) { return year >= 2019 && year <= 2024 ? 1 : 0; }

// Double points a la derniere course (2014 uniquement)
function doublePointsFinale(year) { return year === 2014; }

// DRS : apparu en 2011 ; 2026 = mode depassement + aero active (gere par l'app DRS de Nuzzi)
function drsInfo(year) {
  if (year < 2011) return { has: false, label: year === 2010 ? 'F-duct (pas de DRS)' : 'Pas de DRS' };
  if (year >= 2026) return { has: true, label: 'Aéro active + mode dépassement', lap: 2 };
  if (year >= 2024) return { has: true, label: 'DRS après 1 tour (et 1 tour après une relance)', lap: 2 };
  if (year === 2023) return { has: true, label: 'DRS après 2 tours (1 tour en sprint)', lap: 3 };
  return { has: true, label: 'DRS après 2 tours', lap: 3 };
}

function vscExists(year) { return year >= 2015; }

// Tour a partir duquel le DRS est autorise (Nuzzi : "le 1er tour est le tour 1")
// 2011-2022 : apres 2 tours (tour 3) ; 2023 : tour 2 en sprint seulement ; 2024+ : apres 1 tour (tour 2)
function drsLap(year, sprint) {
  if (year < 2011) return null;
  if (year >= 2024) return 2;
  if (year === 2023 && sprint) return 2;
  return 3;
}

// Ecart de performance entre la meilleure et la pire ecurie selon l'epoque (% du temps au tour)
function eraSpread(year) {
  if (year <= 2008) return 2.0;
  if (year === 2009) return 2.5;
  if (year <= 2013) return 3.0;
  if (year <= 2016) return 3.5;
  if (year <= 2021) return 2.5;
  if (year <= 2025) return 1.6;
  return 2.2;
}

// Regles pneus simplifiees (affichage)
function tyreInfo(year) {
  if (year <= 2010) return 'Bridgestone — 2 gommes obligatoires';
  if (year <= 2018) return 'Pirelli — 2 gommes sèches obligatoires (pas en sprint)';
  return year === 2025 ? 'Pirelli C1–C6 — 2 gommes sèches obligatoires (pas en sprint)' : 'Pirelli C1–C5 — 2 gommes sèches obligatoires (pas en sprint)';
}

// Moteurs et boites de l'epoque (quota sur une saison complete ; penalites de grille au-dela)
function engineInfo(year) {
  try {
    const R = require('../components').rules(year);
    const e = R.engine.life ? '1 moteur pour ' + R.engine.life + ' Grands Prix' : R.engine.quota + ' moteurs par saison';
    const g = !R.gearbox ? '' : R.gearbox.life ? ' · boîte : ' + R.gearbox.life + ' Grands Prix' : ' · ' + R.gearbox.quota + ' boîtes par saison';
    return e + g + (R.era === 'v8' ? ' · au-delà : 10 places par moteur (boîte : 5)' : ' · au-delà : 10 places, puis 5 (boîte : 5)');
  } catch (e) { return ''; }
}

// Grille complete d'une epoque (pour info)
function gridInfo(year) {
  const sprint = year >= 2021;
  return { sprint, points: racePoints(year), sprintPoints: sprint ? sprintPoints(year) : [], fastestLap: fastestLapPoint(year),
    drs: drsInfo(year), vsc: vscExists(year), tyres: tyreInfo(year), doubleFinale: doublePointsFinale(year), engines: engineInfo(year),
    refuel: year <= 2009 };
}

// Points pour un classement final (ordre des cles) ; dnf = non classe
function scoreRace(classification, year, opts) {
  opts = opts || {};
  const table = opts.sprint ? sprintPoints(year) : racePoints(year);
  const mult = opts.double ? 2 : 1;
  const pts = {};
  classification.forEach((e, i) => {
    if (e.dnf || e.dsq) return;
    if (i < table.length) pts[e.id] = (pts[e.id] || 0) + table[i] * mult;
  });
  if (!opts.sprint && fastestLapPoint(year) && opts.fastestLapId) {
    const pos = classification.findIndex(e => e.id === opts.fastestLapId);
    if (pos >= 0 && pos < 10 && !classification[pos].dnf) pts[opts.fastestLapId] = (pts[opts.fastestLapId] || 0) + 1;
  }
  return pts;
}

// Departage F1 : points puis nombre de victoires, de 2e places, etc.
function sortStandings(rows) {
  return rows.sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    const pa = a.positions || [], pb = b.positions || [];
    for (let i = 0; i < 25; i++) {
      const x = pa[i] || 0, y = pb[i] || 0;
      if (x !== y) return y - x;
    }
    return 0;
  });
}

module.exports = { racePoints, sprintPoints, fastestLapPoint, doublePointsFinale, drsInfo, drsLap, eraSpread, vscExists, tyreInfo, gridInfo, scoreRace, sortStandings };
