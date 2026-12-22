'use strict';
// Fonds des ecrans de categorie : vraies videos ou photos.
// - livrees avec le launcher : ui/fonds/<categorie>/ (licence et auteur dans ui/fonds/credits.json)
// - les tiennes (par ex. des sequences filmees dans Assetto Corsa) : <donnees>/fonds/<categorie>/, elles passent avant
// Sans aucun fichier, l'ecran garde la scene animee dessinee par ui/js/socle/scene-fond.js.
const fs = require('fs');
const path = require('path');

const CATS = ['f1', 'f2', 'f3', 'f4', 'indy', 'sf', 'fe', 'classic', 'endurance', 'gt'];
const EXT = /\.(mp4|webm|jpe?g|png|webp)$/i;

function readJson(f) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } }
function files(dir) { try { return fs.readdirSync(dir).filter(f => EXT.test(f) && !f.startsWith('.')).sort(); } catch (e) { return []; } }
const kind = f => /\.(mp4|webm)$/i.test(f) ? 'video' : 'image';

module.exports = function (uiDir, dataDir) {
  const ship = path.join(uiDir, 'fonds'), mine = path.join(dataDir, 'fonds');
  // cree les dossiers a remplir (une seule fois, sans rien ecraser)
  function ensureDirs() { for (const c of CATS) { try { fs.mkdirSync(path.join(mine, c), { recursive: true }); } catch (e) { /* */ } } }
  function list(cat) {
    if (!CATS.includes(cat)) return { cat, items: [] };
    const own = files(path.join(mine, cat)).map(f => ({ url: '/fonds-perso/' + cat + '/' + encodeURIComponent(f), type: kind(f), own: true }));
    if (own.length) return { cat, items: own, folder: path.join(mine, cat) };
    const cr = readJson(path.join(ship, 'credits.json')) || {};
    const items = files(path.join(ship, cat)).map(f => ({ url: '/fonds/' + cat + '/' + encodeURIComponent(f), type: kind(f), credit: cr[cat + '/' + f] || null }));
    return { cat, items, folder: path.join(mine, cat) };
  }
  // fichier perso demande par /fonds-perso/<cat>/<fichier> (null si le chemin sort du dossier)
  function ownFile(cat, name) {
    if (!CATS.includes(cat) || !EXT.test(name) || /[\\/]/.test(name)) return null;
    const f = path.join(mine, cat, name);
    return f.startsWith(path.join(mine, cat) + path.sep) ? f : null;
  }
  return { list, ownFile, ensureDirs, CATS };
};
