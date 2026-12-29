'use strict';
// Carrosserie qui se deforme dans les chocs : option experimentale de CSP (tyres_fx.ini, « Additional visual damage »), allumee le temps
// d'une course AC Paddock puis remise comme avant (va-et-vient.js). Visuel seulement ; CSP ne la montre ni en replay ni en ligne.
const fs = require('fs');
const path = require('path');
const U = require('./util');
const Game = require('./game');
const { valeur } = require('./volant');

let O = null; // { data, docsAc: () => dossier, acRoot: () => dossier }
const VV = require('./va-et-vient').creer({ nom: 'Carrosserie', trace: () => path.join(O.data, 'carrosserie_partie.json'), remplace: () => {} });
// CSP trop ancien : son propre fichier de reglages ne connait pas l'option, on ne pose rien
const connue = () => { const f = path.join(O.acRoot() || '', 'extension', 'config', 'tyres_fx.ini'); return U.exists(f) && valeur(fs.readFileSync(f, 'latin1'), 'PHYSICAL_DAMAGE', 'ENABLED') != null; };

// Debut d'une partie ; voulu : reglage du launcher. Ne bloque jamais un lancement.
function debut(voulu) {
  if (!O) return;
  VV.essai(() => {
    if (Game.isAcRunning()) return;
    VV.nettoyer();
    if (!voulu || !connue()) return;
    const f = path.join(O.docsAc() || '', 'cfg', 'extension', 'tyres_fx.ini');
    const base = U.exists(f) ? valeur(VV.habituel(f), 'PHYSICAL_DAMAGE', 'ENABLED') : null;
    if (Number(base) !== 1) VV.poser(f, [{ sect: 'PHYSICAL_DAMAGE', key: 'ENABLED', base, partie: '1' }]);
  });
}

module.exports = { init: o => { O = o; }, debut, annuler: () => { if (O) VV.annuler(); }, demarrage: () => { if (O) VV.demarrage(); } };
