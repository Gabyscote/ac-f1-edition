'use strict';
// Voitures de securite : detection dans le contenu installe et choix selon l'annee.
// L'appli Nuzzi FIA prend TOUJOURS la derniere voiture de la grille comme safety car :
// le launcher ajoute donc une vraie voiture de securite en derniere position.

const RX_CAR = /safety[\s_-]*car|pace[\s_-]*car|\bsc\b|medical/i;
const RX_SKIN = /safety|\bsc\b|^sc[\s_-]|[\s_-]sc$|^f1$|fia|maylander|mayländer/i;

// annee de debut de service en F1 (connue pour les modeles reels), sinon annee lue dans le nom
const KNOWN = [
  [/sls/i, 2010, 'Mercedes SLS AMG'],
  [/amg[\s_-]*gt[\s_-]*(black|bs)/i, 2022, 'Mercedes-AMG GT Black Series'],
  [/amg[\s_-]*gt[\s_-]*r/i, 2018, 'Mercedes-AMG GT R'],
  [/amg[\s_-]*gt[\s_-]*s\b|amg[\s_-]*gt\b(?!3)/i, 2015, 'Mercedes-AMG GT S'],
  [/vantage/i, 2021, 'Aston Martin Vantage'],
  [/sl[\s_-]*55|sl55/i, 2003, 'Mercedes SL 55 AMG'],
  [/slk/i, 2000, 'Mercedes SLK'],
  [/cl[\s_-]*55|clk/i, 1997, 'Mercedes CLK'],
];

function yearOf(txt) { const m = String(txt).match(/(?:19|20)\d\d/); return m ? +m[0] : null; }

function detect(content) {
  const out = [];
  for (const car of Object.values(content.cars || {})) {
    const carTxt = car.id + ' ' + (car.name || '');
    const carIsSc = RX_CAR.test(car.name || '') || /safety/i.test(car.id);
    for (const sk of Object.values(car.skins || {})) {
      if (sk.generated) continue;
      const skTxt = sk.id + ' ' + (sk.name || '') + ' ' + (sk.driver || '');
      const skinIsSc = /safety|maylander|mayländer|fia/i.test(skTxt) || (carIsSc && RX_SKIN.test(sk.id));
      if (!skinIsSc && !(carIsSc && Object.keys(car.skins).length <= 3)) continue;
      // les F1 n'ont rien a faire ici (une livree F1 peut citer « safety » dans sa description)
      if (/f1|formula|hybrid|cim_|gp_|forbys|vrc_formula/i.test(car.id) && !/safety/i.test(car.id)) continue;
      const k = KNOWN.find(x => x[0].test(carTxt));
      const from = k ? k[1] : (yearOf(skTxt) || yearOf(car.name) || car.year || 2015);
      out.push({ car: car.id, skin: sk.id, from, label: (k ? k[2] : car.name) + ' — ' + (sk.name || sk.id) });
    }
  }
  // une seule livree par voiture : celle qui ressemble le plus a une safety car
  const best = {};
  for (const x of out) {
    const sc = /safety/i.test(x.skin) ? 2 : /^f1$|fia/i.test(x.skin) ? 1 : 0;
    if (!best[x.car] || sc > best[x.car].sc) best[x.car] = Object.assign({ sc }, x);
  }
  return Object.values(best).sort((a, b) => a.from - b.from).map(({ sc, ...x }) => x);
}

// choix : reglage « modele/livree » s'il est installe, sinon la voiture de l'epoque
// (a partir de 2021 Mercedes et Aston Martin alternent selon les Grands Prix, comme en vrai)
function pick(list, year, roundIdx, wanted) {
  if (!list || !list.length) return null;
  if (wanted && wanted !== 'auto') {
    const [car, skin] = String(wanted).split('/');
    const w = list.find(x => x.car === car && (!skin || x.skin === skin));
    if (w) return w;
  }
  const ok = list.filter(x => x.from <= year);
  if (!ok.length) return list[0];
  const top = Math.max(...ok.map(x => x.from));
  let cands = ok.filter(x => x.from === top);
  if (year >= 2021) {
    const modern = ok.filter(x => x.from >= 2021);
    if (modern.length > 1) cands = modern;
  }
  return cands[(roundIdx || 0) % cands.length];
}

module.exports = { detect, pick };
