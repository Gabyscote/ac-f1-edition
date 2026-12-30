'use strict';
// Separation d'avec Content Manager. Les applis du jeu que le launcher corrige (Nuzzis FIA, DRS, batterie, HUD CMRT) servent aussi aux
// courses lancees ailleurs. Chaque fichier Lua corrige contient donc les deux versions, et choisit au chargement de la session :
//   if <partie lancee par AC Paddock> then <version corrigee> else <version d'origine, telle quelle> end
// Les manifestes (.ini) ne peuvent pas choisir : ils sont regles au lancement d'une partie et remis comme avant quand le jeu se ferme.
const fs = require('fs');
const path = require('path');
const U = require('./util');

const TETE = '-- F1E_PARTAGE';
const SINON = 'else -- F1E_ORIGINE : hors AC Paddock, fichier d\'origine sans modification';
const FIN = 'end -- F1E_FIN';
// meme regle que cfgMatchesSession (Gaby_Strategie_IA.lua) ; resultat garde dans une globale : tous les fichiers d'une appli sont d'accord
const GARDE = [TETE + ' v1 : ecrit par AC Paddock, ne pas modifier a la main',
  'if F1E_PARTIE == nil then',
  '  local ok, r = pcall(function()',
  '    local f = io.open(ac.getFolder(ac.FolderID.ACAppsLua) .. "/Gaby_Strategie_IA/f1e_partie.ini", "r")',
  '    if not f then return false end',
  '    local c = {}',
  '    for l in f:lines() do local k, v = l:match("^(%u+)=([^\\r]*)"); if k then c[k] = v end end',
  '    f:close()',
  '    if (ac.getSim().isOnlineRace == true) ~= (c.ONLINE == "1") then return false end',
  '    if math.abs(os.time() - (tonumber(c.STAMP) or 0)) > 12 * 3600 then return false end',
  '    local function same(a, b) return a == nil or a == "" or a:lower() == tostring(b):lower() end',
  '    return same(c.TRACK, ac.getTrackID()) and same(c.CAR, ac.getCarID(0))',
  '  end)',
  '  F1E_PARTIE = ok and r == true',
  'end',
  'if F1E_PARTIE then'];

const nlOf = t => (t.includes('\r\n') ? '\r\n' : '\n');
const MARQUES = /F1E_|F1E :|gabyStrat|AC F1 Edition/;
const lireBrut = f => fs.readFileSync(f, 'utf8');
function ecrireSur(file, txt) { // jamais un fichier a moitie ecrit
  const tmp = file + '.f1e_tmp';
  fs.writeFileSync(tmp, txt, 'utf8');
  fs.renameSync(tmp, file);
}

// { corrige, origine } ; origine null si le fichier n'est pas encore separe
function parts(txt) {
  if (!txt.startsWith(TETE)) return { corrige: txt, origine: null };
  const nl = nlOf(txt);
  const a = txt.indexOf(nl + 'if F1E_PARTIE then' + nl), b = txt.indexOf(nl + SINON + nl), c = txt.lastIndexOf(nl + FIN);
  if (a < 0 || b < a || c < b) throw new Error('fichier partagé abîmé');
  return { corrige: txt.slice(a + nl.length * 2 + 'if F1E_PARTIE then'.length, b), origine: txt.slice(b + nl.length * 2 + SINON.length, c) };
}
const lire = file => parts(lireBrut(file)).corrige;

// version d'origine d'un fichier deja corrige par une ancienne version du launcher : la plus ancienne sauvegarde sans aucune marque
function sauvegarde(file) {
  return ['.bak_f1e', '.bak_f1e_sc'].map(x => file + x).filter(U.exists)
    .map(f => ({ t: fs.statSync(f).mtimeMs, txt: lireBrut(f) })).filter(x => !MARQUES.test(x.txt)).sort((a, b) => a.t - b.t).map(x => x.txt)[0] || null;
}

// o.origine : lignes ajoutees en tete de la version d'origine
function ecrire(file, corrige, o) {
  const brut = lireBrut(file);
  const p = parts(brut);
  // fichier sans marque sur le disque = installe ou mis a jour par le joueur : c'est lui l'origine
  let origine = p.origine != null ? p.origine : MARQUES.test(brut) ? sauvegarde(file) : brut;
  if (origine == null) { if (corrige !== brut) ecrireSur(file, corrige); return false; }
  const nl = nlOf(corrige);
  origine = origine.replace(/\r?\n/g, nl);
  const plus = ((o && o.origine) || []).filter(l => !origine.includes(l)).map(l => l + nl).join('');
  const out = GARDE.join(nl) + nl + corrige + nl + SINON + nl + plus + origine + nl + FIN + nl;
  if (out !== brut) ecrireSur(file, out);
  return true;
}
// separe un fichier deja corrige, sans rien changer d'autre
function separer(file, o) {
  if (!U.exists(file)) return 'absent';
  const brut = lireBrut(file), p = parts(brut);
  if (p.origine == null && !MARQUES.test(brut)) return 'origine';
  return ecrire(file, p.corrige, o) ? 'ok' : 'sans origine';
}

// ---- manifestes : { base, partie } garde a cote du fichier pendant la partie
const sideOf = f => f + '.f1e_partie.json';
function iniRestaurer(file) {
  const side = sideOf(file);
  if (!U.exists(side)) return;
  const s = U.readJson(side, null);
  // si le joueur a mis l'appli a jour entre-temps, on garde son fichier
  if (s && U.exists(file) && lireBrut(file) === s.partie) ecrireSur(file, s.base);
  fs.unlinkSync(side);
}
function iniPartie(file, transforme) {
  if (!U.exists(file)) return;
  iniRestaurer(file);
  const base = lireBrut(file), partie = transforme(base);
  if (partie === base) return;
  fs.writeFileSync(sideOf(file), JSON.stringify({ base, partie }), 'utf8');
  ecrireSur(file, partie);
}

// ---- partie en cours : lue par la garde ci-dessus
const dossier = acRoot => path.join(acRoot || '', 'apps', 'lua', 'Gaby_Strategie_IA');
const fichierPartie = acRoot => path.join(dossier(acRoot), 'f1e_partie.ini');
function ouvrir(acRoot, o) {
  if (!U.exists(dossier(acRoot))) return false;
  const cl = x => String(x || '').replace(/[;=\r\n]/g, ' ').trim();
  fs.writeFileSync(fichierPartie(acRoot), ['TRACK=' + cl(o.track), 'CAR=' + cl(o.car), 'ONLINE=' + (o.online ? 1 : 0), 'STAMP=' + Math.floor(Date.now() / 1000)].concat(o.mode ? ['MODE=' + cl(o.mode)] : [], o.photos || o.mode === 'photo' ? [] : require('./lecteur').ini(), '').join('\r\n'), 'utf8');
  return true;
}

module.exports = { lire, ecrire, separer, parts, iniPartie, iniRestaurer, ouvrir, fichierPartie, MARQUES };
