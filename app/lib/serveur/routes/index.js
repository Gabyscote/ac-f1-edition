'use strict';
// Routes /api : chaque fichier de ce dossier repond a son sujet.
const { fail } = require('../../core/http');
const ROUTES = ['v2', 'systeme', 'contenu', 'photos', 'analyse', 'tours', 'moments', 'chrono', 'pilote', 'partie', 'duo', 'ingenieur'].map(f => require('./' + f));

module.exports = async function api(req, res, url) {
  try {
    for (const route of ROUTES) if (await route(req, res, url) !== false) return;
    return fail(res, 'Route inconnue', 404);
  } catch (e) {
    console.error(e);
    return fail(res, e, 400);
  }
};
