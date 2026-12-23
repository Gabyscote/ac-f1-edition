'use strict';
// Rangement du showroom : chaque voiture va dans une seule categorie (onglet) et une seule serie (seconde ligne).
// C'est un classement pour s'y retrouver, distinct de groupOf (v2/course-perso.js) qui compose les plateaux des courses.
const { carText } = require('./endurance');

const FAMILIES = [
  { id: 'f1', label: 'Formule 1', color: '#e10600' },
  { id: 'f2', label: 'F2', color: '#0090d0' },
  { id: 'f3', label: 'F3', color: '#7a5cff' },
  { id: 'f4', label: 'F4', color: '#ff7a00' },
  { id: 'sf', label: 'Super Formula', color: '#ff2d55' },
  { id: 'fe', label: 'Formula E', color: '#00c389' },
  { id: 'indy', label: 'IndyCar', color: '#d4af37' },
  { id: 'mono', label: 'Autres monoplaces', color: '#9aa4b2' },
  { id: 'endu', label: 'Endurance', color: '#8e6bff', groups: [['HYPERCAR', 'Hypercar', '#e4002b'], ['LMP1', 'LMP1', '#8e6bff'], ['LMP2', 'LMP2', '#0072ce'], ['LMP3', 'LMP3', '#8e44ad']] },
  { id: 'gt', label: 'GT', color: '#f39200', groups: [['GT3', 'GT3', '#f39200'], ['gte', 'GTE et GT2', '#e4572e'], ['gt4', 'GT4', '#f7c331'], ['gtcup', 'Coupes GT', '#c0c6d0'], ['gt', 'Autres GT', '#e67e22']] },
  { id: 'classic', label: 'F1 classiques', color: '#c9a86a', groups: [['f1-70', 'Avant 1980', '#b08d57'], ['f1-80', 'Années 80', '#c9a86a'], ['f1-90', 'Années 90', '#d8bf8a'], ['f1-00', 'De 2000 à 2005', '#e6d3a8'], ['f1-old', 'Année inconnue', '#9aa4b2']] },
  { id: 'old', label: 'Anciennes', color: '#b08d57', groups: [['oldproto', 'Prototypes', '#8e6bff'], ['oldgt', 'GT', '#e67e22'], ['oldtour', 'Tourisme', '#5dade2'], ['oldroad', 'Route', '#7f8c8d']] },
  { id: 'race', label: 'Course', color: '#5dade2', groups: [['tour', 'Tourisme et coupes', '#5dade2'], ['rally', 'Rallye', '#58b368'], ['track', 'Piste', '#e4572e'], ['race', 'Autres', '#9aa4b2']] },
  { id: 'road', label: 'Route', color: '#7f8c8d', groups: [['super', 'Supercars', '#e4002b'], ['sport', 'Sportives', '#5dade2'], ['suv', 'Berlines et SUV', '#9aa4b2'], ['drift', 'Drift et préparées', '#f39200']] },
];
const FAM_OF = {}, GROUP = {};
for (const f of FAMILIES) for (const [id, label, color] of f.groups || [[f.id, f.label, f.color]]) { FAM_OF[id] = f.id; GROUP[id] = { id, label, color }; }

// annee des F1 livrees avec le jeu (ou en DLC), absente de leur fiche
const F1_YEARS = { ks_maserati_250f_6cyl: 1957, ks_maserati_250f_12cyl: 1957, ks_lotus_25: 1963, ks_ferrari_312_67: 1967, lotus_49: 1967, ks_lotus_72d: 1972, ferrari_312t: 1975, lotus_98t: 1986,
  ks_ferrari_f2004: 2004, lotus_exos_125: 2010, lotus_exos_125_s1: 2010, ks_ferrari_f138: 2013, ks_ferrari_sf15t: 2015, ks_ferrari_sf70h: 2017 };
function yearOf(car) {
  if (car.year) return car.year;
  if (F1_YEARS[car.id]) return F1_YEARS[car.id];
  const m = (car.tags || []).map(t => /^(?:f1 )?((?:19|20)\d\d)$/i.exec(String(t).trim())).find(Boolean);
  if (m) return +m[1];
  if (/\bmp4[/-]4\b/i.test(car.name || '')) return 1988;
  const n = /\b(19[3-9]\d|20[1-3]\d)\b/.exec(car.name || ''); // « Porsche 919 Hybrid 2015 »
  return n ? +n[1] : null;
}

const FIRST_MODERN_F1 = 2006; // fin des V10 : avant, c'est une F1 classique
function f1Group(year, old) {
  if (year ? year >= FIRST_MODERN_F1 : !old) return 'f1';
  return !year ? 'f1-old' : year < 1980 ? 'f1-70' : year < 1990 ? 'f1-80' : year < 2000 ? 'f1-90' : 'f1-00';
}

// group : celui de groupOf ; year : derniere saison connue de la voiture
function groupFor(car, group, year) {
  const t = carText(car), tags = new Set((car.tags || []).map(x => String(x).toLowerCase().replace(/^#/, '').trim()));
  const tag = re => Array.from(tags).some(x => re.test(x));
  const gtr = /mclaren f1 gtr/.test(t); // une GT1, malgre son nom
  if (!gtr) {
    if (/\bmaserati 250f\b|\bformula rss 19\d\d\b/.test(t)) return f1Group(year, true);
    if (group === 'f1' || group === 'classic') return f1Group(year, group === 'classic');
    // une IndyCar en configuration ovale reste une IndyCar
    if (/formula (north )?americas?\b|\bindy ?car\b/.test(t)) return 'indy';
    if (['f2', 'f3', 'f4', 'sf', 'fe', 'indy', 'mono'].includes(group)) return group;
    if (/singleseater|single seater|open ?wheel|monoplace/.test(t) && group === 'vintage') return 'mono';
  }
  if (group === 'LMP2' || group === 'LMP3') return group;
  if (group === 'HYPERCAR' && !tag(/^gt[23]$/)) return /\blmp1\b/.test(t) && !/\blmdh\b|\blmh\b/.test(t) ? 'LMP1' : 'HYPERCAR';

  if (tag(/^drift$/) || /\bdrift\b|\btuned\b|time attack/.test(t)) return 'drift';
  const street = (tags.has('street') || ((/street|road/i.test(car.cls || '') || group === 'road') && !tags.has('race'))) && !tag(/^hypercars r$/);
  const vintage = tag(/vintage|^historic$|^90s /) || group === 'vintage' || !!(year && year < (street ? 1990 : 2000));
  if (street) {
    if (vintage) return 'oldroad';
    if (tag(/^suv$/) || /\bsuv\b|quattroporte|panamera|giulia\b|sedan|berline/.test(t)) return 'suv';
    return tag(/^(supercars?|hypercars?)$/) ? 'super' : 'sport';
  }
  if (/\brally|\brallye\b|\bwrc\b/.test(t)) return 'rally';
  if (vintage || gtr) {
    if (/shelby cobra/.test(t)) return 'oldroad';
    if (tag(/^proto c$|^prototype c$|can am/) || /\blmp\b|330 p4|\bgt40\b|\b90[68]\b|\b917\b|718 spyder|group ?c\b/.test(t)) return 'oldproto';
    if (/\brsr\b/.test(t)) return 'oldgt';
    if (/touring|tourisme|\bimsa\b|trans ?am|\bdtm\b|\bbtcc\b/.test(t)) return 'oldtour';
    return /\bgt|\blmgt|\bngt\b/.test(t) ? 'oldgt' : /\bprototype\b/.test(t) ? 'oldproto' : 'oldtour';
  }
  if (tag(/^gt4$/) || /\bgt4\b/.test(t)) return 'gt4';
  if (tag(/^porsche cup$/) || /gt3 cup|super ?trofeo|huracan st\b|challenge/.test(t)) return 'gtcup';
  if (tag(/^(gt2|gte|lmgte)$/)) return 'gte';
  if (group === 'GT3' || tag(/^gt3$/)) return 'GT3';
  if (/\bgte\b|\bgt2\b/.test(t)) return 'gte';
  if (/\bcup\b|touring|\btcr\b|\bvln\b|trans ?am|nascar|stock ?car|\bdtm\b|\bbtcc\b|\bwtcc\b|assetto corse|trofeo|racing\b/.test(t)) return 'tour';
  if (tag(/^hypercars r$|^supercars$|^sportscars$|^trackday$/)) return 'track';
  return group === 'gt' ? 'gt' : 'race';
}
module.exports = { FAMILIES, FAM_OF, GROUP, yearOf, groupFor };
