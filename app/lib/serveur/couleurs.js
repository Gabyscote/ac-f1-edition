'use strict';
// Fond des photos : la couleur de chaque livree (lue une fois sur son apercu, gardee dans couleurs_livrees.json) ou celles de son ecurie.
module.exports = { wanted, stale, measure, scan }; // avant les require : les modules s'appellent entre eux
const fs = require('fs');
const path = require('path');
const T = require('../data/teams');
const LC = require('../livcolors');
const Seasons = require('../seasons');
const Game = require('../game');
const U = require('../util');
const { CFG, DATA, S } = require('./etat');
const Photos = require('./photos');

const FILE = path.join(DATA, 'couleurs_livrees.json');
const CHUNK = 150; // apercus analyses d'un coup
let CACHE = null; // { cars: { voiture: date de son dossier skins }, skins: { 'voiture/livree': { src, hex, share, white, hex2, share2 } } }
let MEMO = { packs: null, seats: null, want: new Map() };

function cache() {
  if (!CACHE) { const f = U.readJson(FILE, null); CACHE = f && f.cars && f.skins ? f : { cars: {}, skins: {} }; }
  return CACHE;
}

function memo() {
  if (MEMO.packs === S.packs && MEMO.content === S.content) return MEMO;
  const seats = new Map(); // place de chaque livree dans les saisons F1
  for (const pk of S.packs || []) for (const t of pk.teams) for (const d of t.drivers.concat(t.reserves || [])) {
    const put = (car, skin, special) => { const k = car + '/' + skin; if (!seats.has(k)) seats.set(k, { t, year: pk.year, special }); };
    put(d.car, d.skin, false);
    for (const v of Object.values(d.variants || {})) put(v.car, v.skin, true);
  }
  return (MEMO = { packs: S.packs, content: S.content, seats, want: new Map() });
}

// Bandes voulues pour une livree, ou null si rien n'est encore connu d'elle.
// Vraie ecurie de F1 : ses couleurs officielles, sauf livree speciale d'une tout autre couleur. Toutes les autres : les couleurs de la livree.
function wanted(car, skin) {
  const m = memo(), key = car + '/' + skin;
  if (!m.want.has(key)) m.want.set(key, wantedNow(car, skin, m.seats.get(key)));
  return m.want.get(key);
}
function wantedNow(car, skin, seat) {
  const brand = Photos.brandBands(car, skin);
  if (brand) return brand;
  const own = LC.liveryBands(cache().skins[car + '/' + skin]);
  let lineage = null, year = 0;
  if (seat) { if (!seat.t.borrowed) { lineage = seat.t.lineage || seat.t.id; year = seat.year; } } // empruntee : livree inventee, sans rapport avec l'ecurie
  else {
    const c = S.content && S.content.cars[car], s = c && c.skins[skin];
    if (s && c.year >= 2007 && Seasons.isF1Like(c)) { year = c.year; lineage = T.detectLineage(s.team, year) || T.detectLineage(skin, year); }
  }
  const team = lineage && T.bandsCovered(lineage, year) ? T.bandColors(lineage, year) : null;
  if (team && ((seat && !seat.special) || !own || own === LC.NEUTRAL || team.some(c => LC.sameHue(c, own[0])))) return team;
  return own;
}

// photo deja faite dont le fond est d'une autre couleur que celle voulue
function stale(car, skin) {
  const had = require('../acrender').bandShot(car, skin), want = had && wanted(car, skin);
  if (!want) return false;
  const c = Photos.fixBand(want[0]);
  return !LC.sameHue(c, had) && LC.dist(c, had) > 70;
}

const mtime = async f => { try { return Math.round((await fs.promises.stat(f)).mtimeMs); } catch (e) { return 0; } };
let QUEUE = Promise.resolve();
// lit les couleurs des livrees dont l'apercu est nouveau ou a change (un seul lot a la fois)
function measure(list) {
  const run = QUEUE.then(() => measureNow(list));
  QUEUE = run.catch(() => {});
  return run;
}
async function measureNow(list) {
  const C = cache(), todo = [];
  for (const { car, skin } of list) {
    const key = car + '/' + skin, file = await sourceOf(car, skin), src = file ? file + '|' + await mtime(file) : '';
    if (!C.skins[key] || C.skins[key].src !== src) todo.push({ key, file, src });
  }
  for (let i = 0; i < todo.length; i += CHUNK) {
    const part = todo.slice(i, i + CHUNK);
    const res = await new Promise(ok => LC.analyze(part.filter(x => x.file), ok));
    if (!res) throw new Error('l\'analyse des aperçus n\'a pas tourné'); // on reessaiera
    for (const x of part) C.skins[x.key] = Object.assign({ src: x.src }, res[x.key]);
  }
  if (todo.length) { MEMO.want.clear(); Photos.RQ_MEMO.clear(); await fs.promises.writeFile(FILE, JSON.stringify(C)); }
  return todo.length;
}
// l'apercu d'origine, ou celui de la livree s'il est plus recent que la photo du launcher (livree remplacee par une autre)
async function sourceOf(car, skin) {
  const pv = path.join(CFG.acRoot, 'content', 'cars', car, 'skins', skin, 'preview.jpg'), src = Photos.colorSource(car, skin);
  const at = await mtime(pv);
  if (src === pv) return at ? pv : '';
  const dir = require('../acrender').dirOf(DATA, car, skin);
  const shot = Math.max(await mtime(path.join(dir, 'id.json')), await mtime(path.join(dir, 'thumb.jpg')));
  return shot && at > shot + 600e3 ? pv : src;
}

// En arriere-plan : les livrees des voitures nouvelles ou changees, les plus recentes d'abord. S'arrete des que le jeu tourne.
let SCANNING = false;
async function scan() {
  if (SCANNING || !S.content) return;
  SCANNING = true;
  try {
    const C = cache(), cars = Object.values(S.content.cars).filter(c => C.cars[c.id] !== c.mtime).sort((a, b) => (b.year || 0) - (a.year || 0));
    let part = [], from = [];
    for (const c of cars) {
      if (Game.isAcRunning()) return;
      from.push(c);
      for (const s of Object.values(c.skins)) if (!s.generated) part.push({ car: c.id, skin: s.id });
      if (part.length < CHUNK && c !== cars[cars.length - 1]) continue;
      for (const x of from) C.cars[x.id] = x.mtime;
      if (!await measure(part)) await fs.promises.writeFile(FILE, JSON.stringify(C));
      part = []; from = [];
      await new Promise(r => setTimeout(r, 2000).unref()); // laisse souffler le disque
    }
    if (cars.length) console.log('Couleurs des livrées lues : ' + cars.length + ' voitures');
  } catch (e) { console.error('Couleurs des livrées', e.message); CACHE = null; } // le fichier garde ce qui a reussi
  finally { SCANNING = false; }
}
if (process.platform === 'win32') {
  setTimeout(scan, 90000).unref();
  setInterval(scan, 300000).unref();
}
