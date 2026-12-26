'use strict';
// Services branches sur l'etat du moteur : fonds d'ecran, images, routes /api/v2.
const path = require('path');
const { APP, DATA, S, store, ctx, CFG, PORT, VERSION } = require('./etat');
const { applyContent, refreshContent } = require('./contenu');
const { weatherNameMapper } = require('./lancement');
const { skinCasque } = require('./casque');
const { playerPreview, summaryOf, cardOf } = require('./parties');

// fonds des ecrans de categorie (videos et photos, lib/core/fonds.js)
const FONDS = require('../core/fonds')(path.join(APP, 'ui'), DATA);

// moments forts des courses et replays gardes (lib/moments.js)
const MOMENTS = require('../moments')(() => CFG.acRoot, () => CFG.docsAc, DATA);

setTimeout(() => FONDS.ensureDirs(), 5000);
let _v2 = null;
const V2 = () => _v2 || (_v2 = require('../v2/api')({ S, store, cfg: () => CFG, data: DATA, port: PORT, version: VERSION, weatherName: weatherNameMapper, casque: skinCasque, playerPreview, ctx, summaryOf, cardOf,
  contentChanged: (changed, restored) => { try { applyContent(store.profile()); } catch (e) { console.error(e); } if (restored) refreshContent(); } }));

// images des skins / circuits (lib/core/images.js)
const IMG = require('../core/images')({ cfg: () => CFG, data: DATA, store, S });
const { serveImg } = IMG;

Object.assign(module.exports, { FONDS, MOMENTS, V2, serveImg });
