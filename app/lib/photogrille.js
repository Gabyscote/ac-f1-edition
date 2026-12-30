'use strict';
// Photo d'une voiture pour la presentation, en pleine taille (1920 x 1080). La vignette des listes (640 points) etait floue sur un demi-ecran.
// { image } ou, quand la photo est detouree, { image, fond } : la voiture sur du noir, et la ou l'on voit le fond (blanc = visible).
const fs = require('fs');
const path = require('path');
const e = encodeURIComponent;
// livree : celle d'origine, quand skin vient d'etre repeinte au lancement et n'a pas encore de photo
function photo(dataDir, car, skin, livree) {
  const AR = require('./acrender'), base = '/img/acrender/' + e(car) + '/' + e(skin) + '/';
  if (dataDir) {
    const dos = AR.dirOf(dataDir, car, skin);
    let meta = null; try { meta = JSON.parse(fs.readFileSync(path.join(dos, 'meta.json'), 'utf8').replace(/^\uFEFF/, '')); } catch (x) { /* pas de photo prise en jeu */ }
    if (meta && meta.detour && fs.existsSync(path.join(dos, '000.jpg')) && fs.existsSync(path.join(dos, '000_a.jpg'))) {
      const v = '?v=' + Math.round(fs.statSync(path.join(dos, '000.jpg')).mtimeMs);
      return { image: base + '000.jpg' + v, fond: base + '000_a.jpg' + v };
    }
  }
  if (livree && livree !== skin) return photo(dataDir, car, livree);
  return { image: '/img/car/' + e(car) + '/' + e(skin) + '/preview.jpg?pleine=1' }; // l'image livree avec la voiture
}
module.exports = { photo };
