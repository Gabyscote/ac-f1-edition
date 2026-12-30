'use strict';
// Reglages conseilles pour Assetto Corsa (le premier, pas Competizione ni EVO), volant par volant, releves le 24/12/2026 aux adresses citees.
// Un volant = une seule source recopiee telle quelle : force dans le jeu et force dans le pilote vont ensemble, melanger deux guides fausse le total.
// jeu : pose par le launcher (en %). pilote : a faire par le joueur dans le logiciel du volant ; ROTATION = l'angle deja regle dans le jeu.
const SRS = ['simracingsetup.com', 'https://simracingsetup.com/assetto-corsa/assetto-corsa-thrustmaster-wheel-settings/'];
const COCKPIT = ['simracingcockpit.gg', 'https://simracingcockpit.gg/assetto-corsa-wheel-settings/'];
const FANATEC = ['forum officiel Fanatec', 'https://forum.fanatec.com/discussion/comment/28921'];
const MOZA = ['guide officiel Moza', 'https://mozaracing.com/blogs/blog/moza-settings-guide-for-assetto-corsa'];
const ROTATION = 'ROTATION';

const jeu = (force, min, curbs, road, slips, abs, sousVirage) => ({ force, min, filtre: 0, sousVirage: !!sousVirage, effets: { curbs, road, slips, abs } });
const thrustmaster = (force, damper) => ({ nom: 'Thrustmaster Control Panel', lignes: [['Rotation', ROTATION], ['Force générale', force + ' %'], ['Constant, Periodic, Spring', '100 %'], ['Damper', damper + ' %'], ['Boost', 'Désactivé'], ['Centrage automatique', 'Par le jeu']] });
const ghub = sens => ({ nom: 'Logitech G HUB', lignes: [['Plage de rotation', ROTATION], ['Sensibilité', String(sens)], ['Ressort de centrage', 'Désactivé']] });
const fanatec = l => ({ nom: 'menu de réglage Fanatec', lignes: [['SEN', ROTATION]].concat(l) });
const moza = (route, ffb, couple, damper, inertie, friction) => ({ nom: 'Moza Pit House', lignes: [['Angle maximum', ROTATION], ['Sensibilité à la route', String(route)], ['Intensité du retour de force', ffb], ['Couple maximum', couple], ['Amortissement', damper], ['Inertie naturelle', inertie], ['Friction', friction]] });
const asetek = { nom: 'Asetek RaceHub', lignes: [['Rotation', ROTATION], ['Préréglage', 'Importer celui d\'Assetto Corsa']] };

const VOLANTS = [
  { id: 't300', marque: 'Thrustmaster', nom: 'T300 RS et TX', re: /\bT300|\bTX\b/i, source: SRS, jeu: jeu(75, 4, 20, 15, 0, 0), pilote: thrustmaster(95, 100) },
  { id: 't150', marque: 'Thrustmaster', nom: 'T150 et TMX', re: /\bT150|\bTMX\b/i, source: SRS, jeu: jeu(90, 15, 25, 20, 0, 0), pilote: thrustmaster(90, 100) },
  { id: 't248', marque: 'Thrustmaster', nom: 'T248', re: /\bT248/i, source: SRS, jeu: jeu(75, 0, 0, 0, 0, 0), pilote: thrustmaster(75, 100) },
  { id: 't128', marque: 'Thrustmaster', nom: 'T128', re: /\bT128/i, source: SRS, jeu: jeu(90, 0, 0, 0, 0, 0), pilote: thrustmaster(95, 100) },
  { id: 'tspc', marque: 'Thrustmaster', nom: 'TS-PC, TS-XW et T-GT II', re: /\bTS-?PC|\bTS-?XW|\bT-?GT\b/i, source: SRS, jeu: jeu(55, 0, 10, 5, 0, 0), pilote: thrustmaster(85, 100) },
  { id: 't818', marque: 'Thrustmaster', nom: 'T818', re: /\bT818/i, source: SRS, jeu: jeu(50, 0, 0, 0, 0, 0), pilote: { nom: 'Thrustmaster Control Panel', lignes: [['Rotation', ROTATION], ['Master Gain', '100 %'], ['Damper', '0 %'], ['Mode', 'Sport']] } },
  { id: 'g29', marque: 'Logitech', nom: 'G29 et G920', re: /\bG29\b|\bG920\b/i, source: ['briankoponen.com', 'https://www.briankoponen.com/assetto-corsa-logitech-g29-g920-settings'], jeu: jeu(100, 0, 30, 23, 0, 25), pilote: ghub(50) },
  { id: 'g923', marque: 'Logitech', nom: 'G923', re: /\bG923\b/i, source: ['simracingsetup.com', 'https://simracingsetup.com/assetto-corsa/assetto-corsa-logitech-g923-settings/'], jeu: jeu(100, 0, 70, 25, 0, 25), pilote: ghub(95) },
  { id: 'gpro', marque: 'Logitech', nom: 'PRO', re: /\bPRO Racing/i, source: COCKPIT, jeu: jeu(100, 0, 23, 23, 25, 23), pilote: { nom: 'Logitech G HUB', lignes: [['Angle', ROTATION], ['Mode', 'PRO'], ['Filtre', '8'], ['Amortissement', '30'], ['TF Audio', '25']] } },
  { id: 'rs50', marque: 'Logitech', nom: 'RS50', re: /\bRS50\b/i, source: COCKPIT, jeu: jeu(100, 0, 40, 50, 14, 21, true), pilote: { nom: 'Logitech G HUB', lignes: [['Angle', ROTATION], ['Mode', 'RS'], ['Filtre', '5'], ['Amortissement', '90']] } },
  { id: 'csldd', marque: 'Fanatec', nom: 'CSL DD et GT DD Pro', re: /CSL DD|GT DD/i, source: FANATEC, jeu: jeu(50, 0, 0, 0, 0, 0), pilote: fanatec([['Mode', 'Compatibilité'], ['FF', '100'], ['FFS', 'Peak'], ['NDP', '15'], ['NFR et NIN', 'Off'], ['DPR', '50']]) },
  { id: 'cslelite', marque: 'Fanatec', nom: 'CSL Elite', re: /CSL Elite/i, source: FANATEC, jeu: jeu(75, 0, 0, 0, 0, 0), pilote: fanatec([['FF', '100']]) },
  { id: 'csw', marque: 'Fanatec', nom: 'ClubSport V2 et V2.5', re: /ClubSport.*V2/i, source: FANATEC, jeu: jeu(65, 0, 0, 0, 0, 0), pilote: fanatec([['FF', '100']]) },
  { id: 'dd1', marque: 'Fanatec', nom: 'Podium DD1 et DD2', re: /Podium|\bDD[12]\b/i, source: FANATEC, jeu: jeu(50, 0, 0, 0, 0, 0), pilote: fanatec([['FF', '50'], ['FFS', 'Peak']]) },
  // Moza conseille 60 a 90 % selon la voiture : le milieu, a ajuster par categorie
  { id: 'r5', marque: 'Moza', nom: 'R3 et R5', re: /\bR[35]\b/, source: MOZA, jeu: jeu(75, 0, 15, 15, 10, 0), pilote: moza(8, '100 %', '100 %', '60 %', '140 %', '25 %') },
  { id: 'r9', marque: 'Moza', nom: 'R9 et R12', re: /\bR(9|12)\b/, source: MOZA, jeu: jeu(75, 0, 15, 15, 10, 0), pilote: moza(9, '90 à 95 %', '90 %', '50 %', '150 %', '20 %') },
  { id: 'r16', marque: 'Moza', nom: 'R16 et R21', re: /\bR(16|21)\b/, source: MOZA, jeu: jeu(75, 0, 15, 15, 10, 0), pilote: moza(10, '70 à 80 %', '80 %', '40 %', '160 %', '15 %') },
  { id: 'laprima', marque: 'Asetek', nom: 'La Prima', re: /La ?Prima/i, source: COCKPIT, jeu: jeu(56, 0, 8, 0, 18, 8), pilote: asetek },
  { id: 'forte', marque: 'Asetek', nom: 'Forte', re: /\bForte/i, source: COCKPIT, jeu: jeu(38, 0, 8, 0, 18, 8), pilote: asetek },
  { id: 'invicta', marque: 'Asetek', nom: 'Invicta', re: /\bInvicta/i, source: COCKPIT, jeu: jeu(34, 0, 8, 0, 18, 8), pilote: asetek },
];
const get = id => VOLANTS.find(v => v.id === id) || null;
// nom du volant tel que le jeu l'a enregistre
const reconnaitre = nom => VOLANTS.find(v => v.re.test(nom || '')) || null;

module.exports = { VOLANTS, ROTATION, get, reconnaitre };
