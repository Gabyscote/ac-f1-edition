'use strict';
// Etat commun du moteur : version, dossiers, configuration, sauvegardes (store) et contenu du jeu (S).
module.exports = { ctx, computeBuild }; // avant les require : les modules s'appellent entre eux
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const U = require('../util');
const Store = require('../store');
const APP = path.resolve(__dirname, '../..'); // dossier app/ du launcher
const VERSION = (() => { try { return JSON.parse(fs.readFileSync(path.join(APP, 'version.json'), 'utf8')).version; } catch (e) { return '1.0.0'; } })();

// empreinte des fichiers du launcher : si un ancien moteur tourne encore apres une mise a jour, il est remplace
function computeBuild() {
  const crypto = require('crypto'); const h = crypto.createHash('sha1');
  const walk = d => { for (const f of fs.readdirSync(d).sort()) { const p = path.join(d, f); const st = fs.statSync(p);
    if (st.isDirectory()) { if (f !== 'music') walk(p); } else if (/\.(js|html|css|json)$/.test(f)) h.update(f + st.size + ':' + st.mtimeMs); } };
  try { walk(APP); } catch (e) { /* ignore */ }
  return h.digest('hex').slice(0, 12);
}

const BUILD = computeBuild();
const ROOT = path.resolve(APP, '..');
const DATA = process.env.F1E_DATA || path.join(ROOT, 'data');
const store = new Store(DATA);
const PORT = +(process.env.F1E_PORT || 8726);

// bibliotheques Steam de ce PC (pour trouver Assetto Corsa chez un autre joueur)
function steamLibraries() {
  if (process.platform !== 'win32') return [];
  const out = [];
  try {
    const r = cp.spawnSync('reg', ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath'], { encoding: 'utf8', windowsHide: true, timeout: 5000 });
    const m = String(r.stdout || '').match(/SteamPath\s+REG_SZ\s+(.+)/);
    const steam = m && m[1].trim().replace(/\//g, '\\');
    if (steam) {
      out.push(path.join(steam, 'steamapps', 'common', 'assettocorsa'));
      const vdf = fs.readFileSync(path.join(steam, 'steamapps', 'libraryfolders.vdf'), 'utf8');
      for (const mm of vdf.matchAll(/"path"\s+"([^"]+)"/g)) out.push(path.join(mm[1].replace(/\\\\/g, '\\'), 'steamapps', 'common', 'assettocorsa'));
    }
  } catch (e) { /* pas de Steam */ }
  return out;
}

function loadConfig() {
  const cfg = store.get('config.json', {});
  if (!cfg.docsAc) cfg.docsAc = process.env.F1E_DOCS || path.resolve(ROOT, '..');
  if (!cfg.acRoot || !U.exists(path.join(cfg.acRoot, 'content', 'cars'))) {
    const cands = [process.env.F1E_AC].concat(steamLibraries(), ['C:\\Program Files (x86)\\Steam\\steamapps\\common\\assettocorsa',
      'D:\\SteamLibrary\\steamapps\\common\\assettocorsa', 'E:\\SteamLibrary\\steamapps\\common\\assettocorsa']).filter(Boolean);
    cfg.acRoot = cands.find(c => U.exists(path.join(c, 'content', 'cars'))) || cfg.acRoot || cands[0];
  }
  store.set('config.json', cfg);
  return cfg;
}

const CFG = loadConfig();
// scanning : vrai des le depart, sinon l'interface ouverte avant la premiere lecture croit que le contenu est vide
const S = { content: null, packs: [], juniors: [], scanning: true, error: null, playerSkins: [] };

function registerCustom(save) {
  if (save && save.customPack && S.packs && !S.packs.find(p => p.id === save.customPack.id)) S.packs.push(save.customPack);
  return save;
}

{ const _load = store.load.bind(store); store.load = id => registerCustom(_load(id)); }

function ctx() {
  return { content: S.content, packs: S.packs, juniors: S.juniors, profile: store.profile(), playerSkins: S.playerSkins, trackPrefs: store.get('track_prefs.json', {}),
    safetyCars: S.safetyCars || [], fiaApp: U.exists(path.join(CFG.acRoot, 'apps', 'lua', 'Nuzzis_FIA_App')) };
}

require('../volant').init({ data: DATA, docsAc: () => CFG.docsAc, S });
require('../touches').init({ data: DATA, acRoot: () => CFG.acRoot, S });
require('../graphismes').init({ data: DATA, docsAc: () => CFG.docsAc });
require('../carrosserie').init({ data: DATA, docsAc: () => CFG.docsAc, acRoot: () => CFG.acRoot });
require('../ia').init({ data: DATA, docsAc: () => CFG.docsAc, acRoot: () => CFG.acRoot, rentree: () => store.settings().finLauncher !== false });
require('../affichage').init({ data: DATA, docsAc: () => CFG.docsAc, acRoot: () => CFG.acRoot, S });
require('../lecteur').init({ actif: () => store.settings().lecteur !== false, port: PORT });
require('../replays').init({ data: DATA, docsAc: () => CFG.docsAc });
require('../cameras').init({ data: DATA, docsAc: () => CFG.docsAc, acRoot: () => CFG.acRoot });
Object.assign(module.exports, { S, CFG, DATA, store, PORT, APP, VERSION, BUILD, ROOT });
