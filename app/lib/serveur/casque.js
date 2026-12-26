'use strict';
// Casque du moment : un seul choix, garde dans le profil et valable pour toutes les courses, change depuis n'importe quel ecran.
module.exports = { skinCasque, casqueInfo, casques, choisir }; // avant les require : les modules s'appellent entre eux
const K = require('../casques');
const Content = require('../content');
const { store, S, CFG } = require('./etat');
const { playerHelmets, playerTokens } = require('./contenu');

const mineOn = car => s => S.playerSkins.some(x => x.car === car && x.skin === s);
// releve garde une minute : il lit toutes les livrees de la voiture
const memo = {};
function canWear(carId) {
  const car = S.content && S.content.cars[carId], old = memo[carId];
  if (!car) return null;
  if (old && old.car === car && Date.now() - old.at < 60000) return old.v;
  const v = K.wearable(CFG.acRoot, car, mineOn(carId));
  memo[carId] = { car, at: Date.now(), v };
  return v;
}

// livree a donner au jeu pour ta voiture : celle d'origine, ou sa copie avec ton casque
function skinCasque(carId, skin) {
  try {
    const car = S.content.cars[carId], choix = K.resolve(CFG.acRoot, S.playerSkins, store.profile().casque);
    if (!car || !choix) return skin;
    const r = K.wear({ acRoot: CFG.acRoot, car, skin, choix, isMine: mineOn(carId) });
    if (!r) return skin;
    car.skins[r.id] = Content.scanSkin(r.dir, r.id);
    return r.id;
  } catch (e) { console.error('Casque', carId, skin, e.message); return skin; }
}

// casque choisi, et s'il va sur cette voiture (sans lire les textures : rapide)
function casqueInfo(carId) {
  const choix = K.resolve(CFG.acRoot, S.playerSkins, store.profile().casque), w = choix && carId ? canWear(carId) : null;
  return { choix, ok: !choix || !w || w[choix.famille] != null };
}

// tous tes casques ; la premiere lecture des textures est longue : « pending » tant qu'elle n'est pas finie
async function casques(carId, attendre) {
  const work = playerHelmets(playerTokens(store.profile())).then(worn => K.list(CFG.acRoot, S.content, S.playerSkins, worn));
  const l = await (attendre ? work : Promise.race([work, new Promise(ok => setTimeout(ok, 300, null))]));
  const w = carId ? canWear(carId) : null;
  return Object.assign(casqueInfo(carId), { pending: !l, liste: (l || K.stored(CFG.acRoot, S.playerSkins)).map(x => ({ nom: x.nom, famille: x.famille, src: x.src, ok: !w || w[x.famille] != null })) });
}

async function choisir(b) {
  // seulement un casque de la liste : jamais un chemin quelconque
  const same = c => c.src === b.src;
  const x = b.src ? K.stored(CFG.acRoot, S.playerSkins).find(same) || (await casques(null, true)).liste.find(same) : null;
  if (b.src && !x) throw new Error('Casque introuvable');
  const prof = store.profile();
  if (x) prof.casque = { nom: x.nom, famille: x.famille, src: x.src }; else delete prof.casque;
  store.saveProfile(prof);
  return casqueInfo(b.car);
}
