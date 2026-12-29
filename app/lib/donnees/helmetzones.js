'use strict';
// Emplacements de sponsors par patron de casque (nom du fichier de texture), en coordonnees 0..1 de la texture.
// mode 'plate' : plaque complete copiee depuis le casque d'un pilote de l'ecurie (forme de pilule) ;
// mode 'decal' : logos identiques sur les casques des deux pilotes poses sur ton dessin ; mode 'erase' : zone effacee.
const R = (x0, y0, x1, y1, mode) => ({ x0: x0 / 1024, y0: y0 / 1024, x1: x1 / 1024, y1: y1 / 1024, mode });
module.exports = {
  'helmet_2023_b.dds': [R(331, 872, 690, 910, 'plate')],
};
