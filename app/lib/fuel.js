'use strict';
// Essence "F1" : pas de ravitaillement, tout le monde part avec la meme quantite, suffisante pour la course (+ marge).
const fs = require('fs');
const path = require('path');
const U = require('./util');

function lim0(e) { return !!((e.ENGINE_DATA || {}).LIMITER); }
function carFuelInfo(acRoot, model) {
  const dir = path.join(acRoot, 'content', 'cars', model, 'data');
  let c = {}, e = {};
  try { c = U.readIni(path.join(dir, 'car.ini')) || {}; } catch (_) {}
  try { e = U.readIni(path.join(dir, 'engine.ini')) || {}; } catch (_) {}
  const f = c.FUEL || {};
  const known = !!(f.CONSUMPTION && lim0(e));
  const lim = +((e.ENGINE_DATA || {}).LIMITER) || 12000;
  return { known, cons: parseFloat(f.CONSUMPTION) || 0.001, max: parseFloat(f.MAX_FUEL) || null, limiter: lim };
}

// retourne les litres communs (arrondis), ou null si on ne peut pas calculer
// (beaucoup de voitures ont leurs donnees dans data.acd, illisible : on prend alors une conso prudente de 0,6 L/km,
//  mesuree sur les F1 installees : ~2,7 L pour 5,3 km)
function plan(acRoot, models, race, lengthM, fuelRate) {
  if (!race || !lengthM) return null;
  const km = lengthM / 1000;
  const lapS = lengthM / 52;
  const laps = race.laps || (race.minutes ? Math.ceil(race.minutes * 60 / lapS) : 0);
  if (!laps) return null;
  const rate = fuelRate == null ? 1 : fuelRate;
  let perLap = km * 0.5, cap = 150;
  for (const m of new Set(models)) {
    const i = carFuelInfo(acRoot, m);
    if (i.known) perLap = Math.max(perLap, i.cons * (i.limiter * 0.72) * 0.8 / 1000 * lapS);
    if (i.max) cap = Math.min(cap, i.max);
  }
  const need = perLap * Math.max(rate, 0.5) * (laps + 1) * 1.08 + 1;   // marge raisonnable (avant : +2 tours, +15 %, +2 L : les IA finissaient avec 10 tours d'essence en trop)
  return { litres: Math.max(10, Math.min(cap, Math.ceil(need))), laps, perLap, capped: need > cap };
}
module.exports = { plan, carFuelInfo };
