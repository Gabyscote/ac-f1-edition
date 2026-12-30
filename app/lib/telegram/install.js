'use strict';
// Archive telechargee -> voitures et circuits d'Assetto Corsa.
//  1. extraire dans un dossier temporaire (7-Zip s'il est installe, sinon tar.exe de Windows, sinon PowerShell/Python pour les zip) ;
//  2. verifier : on ne garde que des dossiers qui ressemblent vraiment a une voiture (data.acd ou data/car.ini)
//     ou a un circuit (ui/ui_track.json, models*.ini, data/surfaces.ini + .kn5) ; une archive qui contient
//     des programmes (.exe, .bat, .ps1…) est refusee ;
//  3. installer dans content\cars ou content\tracks apres accord de l'utilisateur. Une voiture deja la est
//     d'abord sauvegardee dans _ac_paddock_sauvegardes ; « Retirer » deplace le mod dans
//     content\_ac_paddock_retirees et remet la sauvegarde. Rien n'est jamais efface.
//  Extensions de circuit (layout en plus, mise a jour, config CSP) : jamais melangees avec un circuit.
//  Elles s'ajoutent PAR-DESSUS le circuit deja installe, fichier par fichier : seuls les fichiers remplaces
//  sont sauvegardes, et « Retirer » enleve uniquement les fichiers de l'extension. Une extension dont le
//  circuit de base n'est pas installe n'est pas proposee.
//  Pure (meteo et lumiere de CSP) et les filtres (system\cfg\ppfilters\*.ini) : copies eux aussi par-dessus
//  (dossiers apps, extension, system de l'archive), fichiers remplaces sauvegardes, retrait de leurs seuls fichiers.
const fs = require('fs'), path = require('path'), cp = require('child_process');

const WIN = process.platform === 'win32';
const DANGER = /\.(exe|com|bat|cmd|ps1|psm1|vbs|vbe|js|jse|wsf|wsh|scr|msi|msp|jar|lnk|hta|cpl|reg|dll|sys|pif|application|gadget)$/i;
const safeId = id => typeof id === 'string' && /^[\w.\- ()&+,'!]{1,120}$/.test(id) && !/^\.+$/.test(id);
// nom de dossier valable sous Windows (livrees : accents, # et crochets permis)
const plain = n => typeof n === 'string' && n.length > 0 && n.length <= 120 && !/[\\/:*?"<>|\x00-\x1f]/.test(n) && !/^\.+$/.test(n) && !/[. ]$/.test(n);
// dossiers ou la page « Installer un mod » ajoute des fichiers (lib/telegram/depot.js)
const DEPOT_DEST = /^(extension|apps[\\/](lua|python)[\\/][\w.\- ()&+,'!]*\w[\w.\- ()&+,'!]*|content[\\/]cars[\\/][\w.\- ()&+,'!]*\w[\w.\- ()&+,'!]*|content[\\/](fonts|driver|gui|texture|objects3D|weather|showroom))$/i;
const exists = p => { try { fs.accessSync(p); return true; } catch (e) { return false; } };
// date et numero : deux sauvegardes de la meme seconde ne se melangent jamais
let stampN = 0;
const stamp = () => new Date().toISOString().replace(/[-:.Z]/g, '').replace('T', '-') + '-' + (++stampN);

function find7z() {
  const c = WIN ? [path.join(process.env.ProgramFiles || 'C:\\Program Files', '7-Zip', '7z.exe'), path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', '7-Zip', '7z.exe'),
    path.join(process.env.LOCALAPPDATA || '', 'Programs', '7-Zip', '7z.exe')] : ['/usr/bin/7z', '/usr/bin/7za', '/usr/local/bin/7z'];
  return c.find(exists) || null;
}
function findWinrar() {
  if (!WIN) return null;
  return [process.env.ProgramFiles || 'C:\\Program Files', process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)'].map(d => path.join(d, 'WinRAR', 'UnRAR.exe')).find(exists) || null;
}
function run(cmd, args) {
  return new Promise((resolve, reject) => {
    cp.execFile(cmd, args, { windowsHide: true, timeout: 30 * 60000, maxBuffer: 64 * 1024 * 1024 }, (e, out, err) => e ? reject(new Error(String(err || e.message).trim().split('\n').slice(-2).join(' '))) : resolve(out));
  });
}
async function extract(file, dest) {
  fs.mkdirSync(dest, { recursive: true });
  const ext = path.extname(file).toLowerCase();
  if (!/^\.(zip|rar|7z)$/.test(ext)) throw new Error('Ce fichier n\'est pas une archive (.zip, .rar ou .7z)');
  const tries = [];
  const z = find7z();
  if (z) tries.push([z, ['x', '-y', '-o' + dest, file]]);
  const wr = ext === '.rar' && findWinrar();
  if (wr) tries.push([wr, ['x', '-y', '-o+', '-p-', '-inul', file, dest + path.sep]]);
  if (WIN) {
    tries.push([path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'), ['-xf', file, '-C', dest]]);
    if (ext === '.zip') tries.push(['powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Expand-Archive -LiteralPath $env:F1E_ZIP -DestinationPath $env:F1E_DEST -Force']]);
  } else if (ext === '.zip') {
    tries.push(['unzip', ['-q', '-o', file, '-d', dest]], ['python3', ['-m', 'zipfile', '-e', file, dest]]);
  } else tries.push(['bsdtar', ['-xf', file, '-C', dest]]);
  let last = null;
  for (const [cmd, args] of tries) {
    if (path.isAbsolute(cmd) && !exists(cmd)) continue;
    try {
      process.env.F1E_ZIP = file; process.env.F1E_DEST = dest;
      await run(cmd, args);
      if (fs.readdirSync(dest).length) return;
    } catch (e) { last = e; }
  }
  if (ext !== '.zip' && !z && !wr) throw new Error('Pour ouvrir une archive ' + ext + ', installe 7-Zip (gratuit, 7-zip.org) puis réessaie');
  throw new Error('Archive illisible ou abîmée' + (last ? ' (' + last.message.slice(0, 160) + ')' : ''));
}

// un dossier est-il une voiture ? un circuit ?
function isCar(dir) {
  return exists(path.join(dir, 'data.acd')) || exists(path.join(dir, 'data', 'car.ini')) || (exists(path.join(dir, 'ui', 'ui_car.json')) && fs.readdirSync(dir).some(f => /\.kn5$/i.test(f)));
}
function isTrack(dir) {
  let files; try { files = fs.readdirSync(dir); } catch (e) { return false; }
  const kn5 = files.some(f => /\.kn5$/i.test(f));
  if (files.some(f => /^models.*\.ini$/i.test(f))) return true;
  if (exists(path.join(dir, 'ui', 'ui_track.json'))) return true;
  // extension : seulement un ou des layouts (ui/<layout>/ui_track.json), sans le circuit complet
  try { if (fs.readdirSync(path.join(dir, 'ui')).some(d => exists(path.join(dir, 'ui', d, 'ui_track.json')))) return true; } catch (e) { /* */ }
  if (kn5 && (exists(path.join(dir, 'data', 'surfaces.ini')) || exists(path.join(dir, 'ui')))) {
    try { return fs.readdirSync(path.join(dir, 'ui')).some(d => exists(path.join(dir, 'ui', d, 'ui_track.json'))) || exists(path.join(dir, 'data', 'surfaces.ini')); } catch (e) { return exists(path.join(dir, 'data', 'surfaces.ini')); }
  }
  return false;
}
function readName(file, key) {
  try { const t = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''); const m = new RegExp('"' + key + '"\\s*:\\s*"([^"]*)"').exec(t); return m ? m[1] : null; } catch (e) { return null; }
}
function dirSize(dir, acc) {
  acc = acc || { n: 0, bytes: 0, danger: [] };
  let ents; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return acc; }
  for (const e of ents) {
    const p = path.join(dir, e.name);
    if (e.isSymbolicLink()) { acc.danger.push(e.name + ' (lien)'); continue; }
    if (e.isDirectory()) dirSize(p, acc);
    else { acc.n++; try { acc.bytes += fs.statSync(p).size; } catch (x) { /* */ } if (DANGER.test(e.name)) acc.danger.push(path.basename(p)); }
  }
  return acc;
}

// ce que contient l'archive extraite : [{ type: 'car'|'track', id, name, src, exists, size }]
function analyze(stage, acRoot) {
  const items = [], extras = [];
  const walk = (dir, depth) => {
    let ents; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
    // Pure : dossier « racine d'AC » qui contient extension\weather\pure…
    const pureDir = pureIn(dir);
    if (pureDir) { items.push({ type: 'pure', id: 'pure', src: dir, version: manifestVersion(pureDir) }); return; }
    // filtre livre avec ses scripts, shaders ou textures (C13…) : tout s'installe ensemble, le .ini seul ne marcherait pas
    const ppRel = path.join('system', 'cfg', 'ppfilters');
    const full = filterPack(path.join(dir, ppRel), exists(path.join(dir, 'extension')));
    if (full) items.push(Object.assign(full, { src: dir, dest: '', tops: ['extension', 'system'] }));
    else if (/^ppfilters$/i.test(path.basename(dir))) {
      const alone = filterPack(dir, false);
      if (alone) { items.push(Object.assign(alone, { src: dir, dest: ppRel })); return; }
    }
    // filtres (ppfilters) : dossier ppfilters, ou .ini de filtre poses seuls
    if (/^ppfilters$/i.test(path.basename(dir)) || depth <= 2) {
      for (const e of ents) if (e.isFile() && /\.ini$/i.test(e.name) && (/^ppfilters$/i.test(path.basename(dir)) || isFilterIni(path.join(dir, e.name))))
        items.push({ type: 'filter', id: e.name.replace(/\.ini$/i, ''), file: e.name, src: path.join(dir, e.name) });
      if (/^ppfilters$/i.test(path.basename(dir))) return;
    }
    for (const e of ents) {
      if (!e.isDirectory() || e.isSymbolicLink()) continue;
      if (full && /^(extension|system)$/i.test(e.name)) continue; // deja pris avec le filtre
      const p = path.join(dir, e.name);
      const parent = path.basename(dir).toLowerCase();
      if (isCar(p)) { items.push({ type: 'car', id: e.name, src: p }); continue; }
      if (isTrack(p) && parent !== 'cars') { items.push({ type: 'track', id: e.name, src: p }); continue; }
      // configs CSP d'un circuit (extension\config\tracks\<circuit>.ini) : extension du circuit
      if (/^extension$/i.test(e.name)) {
        const cfgDir = path.join(p, 'config', 'tracks');
        let n = 0;
        try { for (const f of fs.readdirSync(cfgDir)) if (/\.ini$/i.test(f)) { items.push({ type: 'cspcfg', id: f.replace(/\.ini$/i, ''), file: f, src: path.join(cfgDir, f) }); n++; } } catch (x) { /* */ }
        if (!n || fs.readdirSync(p).some(x => !/^config$/i.test(x))) extras.push(e.name);
        continue;
      }
      if (depth === 0 && /^(apps|system|launcher)$/i.test(e.name)) extras.push(e.name);
      if (depth < 6) walk(p, depth + 1);
    }
  };
  walk(stage, 0);
  const all = dirSize(stage);
  const inst = acRoot ? pureInfo(acRoot) : { version: null, filters: [] };
  const out = items.filter(it => safeId(it.id)).map(it => {
    if (it.type === 'pure') {
      const s = dirSize(it.src);
      return { type: 'pure', id: 'pure', name: 'Pure' + (it.version ? ' ' + it.version : ''), version: it.version, installed: inst.version, src: it.src, mode: 'merge', exists: !!inst.version, size: s.bytes, files: s.n };
    }
    if (it.type === 'filter' && it.pack) {
      const list = listRel(it.src).filter(rel => inTops(rel, it.tops));
      return { type: 'filter', pack: true, id: it.id, name: (it.files.length > 1 ? 'Filtres ' : 'Filtre ') + it.files.map(f => f.replace(/\.ini$/i, '')).join(', ') + ' (avec ses scripts)', file: it.files[0], src: it.src, dest: it.dest, tops: it.tops, mode: 'merge',
        exists: it.files.some(x => inst.filters.some(f => f.toLowerCase() === x.toLowerCase())), size: list.reduce((n, rel) => n + fs.statSync(path.join(it.src, rel)).size, 0), files: list.length };
    }
    if (it.type === 'filter') {
      return { type: 'filter', id: it.id, name: 'Filtre ' + it.id, file: it.file, src: it.src, mode: 'merge', exists: inst.filters.some(f => f.toLowerCase() === it.file.toLowerCase()), size: fs.statSync(it.src).size, files: 1 };
    }
    if (it.type === 'cspcfg') {
      const base = !!acRoot && exists(path.join(acRoot, 'content', 'tracks', it.id));
      return { type: 'trackext', ext: 'csp', id: it.id, name: 'Config CSP de ' + it.id, base: it.id, src: it.src, file: it.file, mode: base ? 'merge' : 'needsBase',
        exists: !!acRoot && exists(path.join(acRoot, 'extension', 'config', 'tracks', it.file)), size: fs.statSync(it.src).size, files: 1 };
    }
    const d = it.type === 'car' ? 'cars' : 'tracks';
    let name = it.type === 'car' ? readName(path.join(it.src, 'ui', 'ui_car.json'), 'name') : readName(path.join(it.src, 'ui', 'ui_track.json'), 'name');
    if (!name && it.type === 'track') { try { const lay = fs.readdirSync(path.join(it.src, 'ui')).find(x => exists(path.join(it.src, 'ui', x, 'ui_track.json'))); if (lay) name = readName(path.join(it.src, 'ui', lay, 'ui_track.json'), 'name'); } catch (e) { /* */ } }
    const s = dirSize(it.src);
    const there = !!acRoot && exists(path.join(acRoot, 'content', d, it.id));
    const row = { type: it.type, id: it.id, name: name || it.id, src: it.src, exists: there, size: s.bytes, files: s.n, mode: there ? 'replace' : 'new' };
    if (it.type === 'track') {
      // circuit complet = des .kn5 a la racine ; sinon c'est une extension (layout, mise a jour partielle)
      const full = fs.readdirSync(it.src).some(f => /\.kn5$/i.test(f));
      if (there || !full) Object.assign(row, { type: 'trackext', ext: full ? 'update' : 'layout', base: it.id, mode: there ? 'merge' : 'needsBase',
        name: (full ? 'Mise à jour de ' : 'Extension de ') + baseName(acRoot, it.id, name) });
    }
    return row;
  });
  const problems = [];
  if (all.danger.length) problems.push('L\'archive contient des programmes (' + all.danger.slice(0, 4).join(', ') + (all.danger.length > 4 ? '…' : '') + ') : installation refusée par sécurité');
  if (!out.length) problems.push('Aucune voiture, aucun circuit, ni Pure ou filtre reconnu dans l\'archive (skin seule, ou format inattendu)');
  else if (out.every(i => i.mode === 'needsBase')) problems.push('Extension de circuit : installe d\'abord le circuit de base (' + Array.from(new Set(out.map(i => i.base))).join(', ') + ')');
  const waitBase = !all.danger.length && out.length > 0 && out.every(i => i.mode === 'needsBase');
  return { items: out, extras, problems, ok: !problems.length, waitBase, files: all.n, bytes: all.bytes };
}

// ---------------------------------------------------------------- Pure et filtres
function pureIn(dir) {
  const w = path.join(dir, 'extension', 'weather');
  try { const d = fs.readdirSync(w).find(x => /pure/i.test(x) && fs.statSync(path.join(w, x)).isDirectory()); return d ? path.join(w, d) : null; } catch (e) { return null; }
}
function manifestVersion(dir) {
  for (const f of ['manifest.ini', 'manifest.cfg']) {
    try { const m = /^\s*VERSION\s*=\s*([^\r\n;]+)/mi.exec(fs.readFileSync(path.join(dir, f), 'utf8')); if (m) return m[1].trim().replace(/^v/i, ''); } catch (e) { /* */ }
  }
  return null;
}
// dossier ppfilters avec au moins un .ini et des sous-dossiers (scripts), ou des fichiers dans extension
function filterPack(dir, ext) {
  let ents; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return null; }
  const files = ents.filter(e => e.isFile() && /\.ini$/i.test(e.name)).map(e => e.name);
  if (!files.length || !(ext || ents.some(e => e.isDirectory()))) return null;
  return { type: 'filter', pack: true, id: files[0].replace(/\.ini$/i, ''), files };
}
const inTops = (rel, tops) => typeof tops === 'function' ? tops(rel) : !tops || tops.includes(rel.split(/[\\/]/)[0].toLowerCase());
// un .ini de filtre de post-traitement (sections typiques des ppfilters)
function isFilterIni(file) {
  try { const t = fs.readFileSync(file, 'utf8').slice(0, 20000).toUpperCase(); return /\[(TONEMAPPING|COLOR)\]/.test(t) && /\[(DOF|GLARE|AUTO_EXPOSURE|CHROMATIC_ABERRATION|GODRAYS|HEAT_SHIMMER)\]/.test(t); } catch (e) { return false; }
}
// Pure installe (version) et filtres presents
function pureInfo(acRoot) {
  const d = pureIn(acRoot);
  let filters = [];
  try { filters = fs.readdirSync(path.join(acRoot, 'system', 'cfg', 'ppfilters')).filter(f => /\.ini$/i.test(f)); } catch (e) { /* */ }
  return { version: d ? (manifestVersion(d) || '?') : null, filters };
}
// compare deux versions « 2.3.1 » / « 2.4 » : >0 si a plus recente
function cmpVer(a, b) {
  const pa = String(a || '').split(/[^\d]+/).filter(Boolean).map(Number), pb = String(b || '').split(/[^\d]+/).filter(Boolean).map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) { const d = (pa[i] || 0) - (pb[i] || 0); if (d) return d; }
  return 0;
}

// nom du circuit de base deja installe (ui/ui_track.json ou premier layout)
function baseName(acRoot, id, fallback) {
  if (!acRoot) return fallback || id;
  const dir = path.join(acRoot, 'content', 'tracks', id);
  let n = readName(path.join(dir, 'ui', 'ui_track.json'), 'name');
  if (!n) { try { const lay = fs.readdirSync(path.join(dir, 'ui')).find(x => exists(path.join(dir, 'ui', x, 'ui_track.json'))); if (lay) n = readName(path.join(dir, 'ui', lay, 'ui_track.json'), 'name'); } catch (e) { /* */ } }
  return (n || fallback || id).replace(/\s*[-–(].*$/, '') || id;
}
function listRel(dir, base, acc) {
  acc = acc || []; base = base || '';
  for (const e of fs.readdirSync(path.join(dir, base), { withFileTypes: true })) {
    const rel = path.join(base, e.name);
    if (e.isSymbolicLink()) continue;
    if (e.isDirectory()) listRel(dir, rel, acc); else acc.push(rel);
  }
  return acc;
}
// ajoute les fichiers de src dans dest ; les fichiers remplaces sont copies d'abord dans backupDir
function mergeInto(src, dest, backupDir, tops) {
  const files = listRel(src).filter(rel => inTops(rel, tops)), replaced = [];
  for (const rel of files) {
    const to = path.join(dest, rel);
    if (exists(to)) { const b = path.join(backupDir, rel); fs.mkdirSync(path.dirname(b), { recursive: true }); fs.copyFileSync(to, b); replaced.push(rel); }
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(path.join(src, rel), to);
  }
  return { files, replaced };
}
function copyDir(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  try { fs.renameSync(from, to); } catch (e) { if (e.code !== 'EXDEV') throw e; fs.cpSync(from, to, { recursive: true }); }
}
const subDirs = d => { try { return fs.readdirSync(d, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name); } catch (e) { return []; } };
// livrees presentes dans « from » et absentes de « to » : deplacees (immediat, et pas de place perdue)
function moveSkins(from, to, skip) {
  const have = new Set(subDirs(to).concat(skip || []).map(x => x.toLowerCase()));
  for (const s of subDirs(from)) if (!have.has(s.toLowerCase())) copyDir(path.join(from, s), path.join(to, s));
}
// pose une voiture. Deja la : l'ancienne part dans les sauvegardes, mais les livrees du joueur restent en place.
// withSkins === false : aucune livree de l'archive n'est ajoutee a une voiture deja installee.
function putCar(it, acRoot, source, withSkins) {
  const to = path.join(acRoot, 'content', 'cars', it.id), there = exists(to);
  let backup = null;
  if (there) {
    if (withSkins === false && subDirs(path.join(to, 'skins')).length) rmrf(path.join(it.src, 'skins'));
    backup = path.join('_ac_paddock_sauvegardes', 'cars', it.id + '__' + stamp());
  }
  const skins = subDirs(path.join(it.src, 'skins'));
  if (there) copyDir(to, path.join(acRoot, backup));
  try { copyDir(it.src, to); } catch (e) {
    // copie interrompue (disque plein…) : l'ancienne version revient
    rmrf(to); if (backup) copyDir(path.join(acRoot, backup), to);
    throw e;
  }
  if (backup) moveSkins(path.join(acRoot, backup, 'skins'), path.join(to, 'skins'));
  return { type: 'car', id: it.id, name: it.name, at: Date.now(), backup, skins, source: source || null };
}
// installe les elements choisis ; renvoie les lignes d'historique
function install(an, acRoot, pick, source) {
  if (!acRoot) throw new Error('Dossier d\'Assetto Corsa introuvable');
  if (!an.ok) throw new Error(an.problems[0]);
  const want = new Set(pick && pick.length ? pick : an.items.map(i => i.type + ':' + i.id));
  const done = [];
  for (const it of an.items) {
    if (!want.has(it.type + ':' + it.id) || !safeId(it.id)) continue;
    if (it.mode === 'needsBase') continue;
    if (it.type === 'pure' || it.type === 'filter') {
      const destRel = it.pack ? it.dest : it.type === 'pure' ? '' : path.join('system', 'cfg', 'ppfilters');
      const backup = path.join('_ac_paddock_sauvegardes', it.type === 'pure' ? 'pure' : 'filtres', it.id + '__' + stamp());
      let r;
      if (it.type === 'pure') r = mergeInto(it.src, acRoot, path.join(acRoot, backup), ['apps', 'extension', 'system']);
      else if (it.pack) r = mergeInto(it.src, path.join(acRoot, destRel), path.join(acRoot, backup), it.tops);
      else { const tmp = path.join(path.dirname(it.src), '.__flt_' + it.file); fs.mkdirSync(tmp, { recursive: true }); fs.copyFileSync(it.src, path.join(tmp, it.file)); r = mergeInto(tmp, path.join(acRoot, destRel), path.join(acRoot, backup)); }
      done.push({ type: it.type, id: it.id, name: it.name, version: it.version || null, at: Date.now(), mode: 'merge', dest: destRel, files: r.files, backup: r.replaced.length ? backup : null, source: source || null });
      continue;
    }
    if (it.type === 'trackext') {
      // par-dessus le circuit : rien n'est remplace sans sauvegarde, rien d'autre n'est touche
      const dest = it.ext === 'csp' ? path.join(acRoot, 'extension', 'config', 'tracks') : path.join(acRoot, 'content', 'tracks', it.id);
      const backup = path.join('_ac_paddock_sauvegardes', 'extensions', it.id + '__' + stamp());
      let r;
      if (it.ext === 'csp') {
        const tmp = path.join(path.dirname(it.src), '.__csp_' + it.file); fs.mkdirSync(tmp, { recursive: true }); fs.copyFileSync(it.src, path.join(tmp, it.file));
        r = mergeInto(tmp, dest, path.join(acRoot, backup));
      } else r = mergeInto(it.src, dest, path.join(acRoot, backup));
      done.push({ type: 'trackext', ext: it.ext, id: it.id, name: it.name, at: Date.now(), mode: 'merge', files: r.files, backup: r.replaced.length ? backup : null, source: source || null });
      continue;
    }
    if (it.type === 'car') { done.push(putCar(it, acRoot, source)); continue; }
    const d = 'tracks';
    const to = path.join(acRoot, 'content', d, it.id);
    let backup = null;
    if (exists(to)) {
      backup = path.join('_ac_paddock_sauvegardes', d, it.id + '__' + stamp());
      copyDir(to, path.join(acRoot, backup));
    }
    copyDir(it.src, to);
    done.push({ type: it.type, id: it.id, name: it.name, at: Date.now(), backup, source: source || null });
  }
  return done;
}
// retire un mod installe par le launcher : deplace dans content\_ac_paddock_retirees, remet l'ancienne version
function remove(rec, acRoot) {
  if (!acRoot) throw new Error('Dossier d\'Assetto Corsa introuvable');
  if (!rec || !(rec.type === 'skin' ? plain : safeId)(rec.id)) throw new Error('Élément inconnu');
  const okBackup = b => b && /^_ac_paddock_sauvegardes[\\/]/.test(b) && !/(^|[\\/])\.\.([\\/]|$)/.test(b) && exists(path.join(acRoot, b));
  if (rec.type === 'skin') {
    if (!safeId(rec.car) || !plain(rec.id)) throw new Error('Élément inconnu');
    const cur = path.join(acRoot, 'content', 'cars', rec.car, 'skins', rec.id);
    let retired = null;
    if (exists(cur)) { retired = path.join('content', '_ac_paddock_retirees', 'skins', rec.car + '__' + rec.id + '__' + stamp()); copyDir(cur, path.join(acRoot, retired)); }
    const back = okBackup(rec.backup);
    if (back) copyDir(path.join(acRoot, rec.backup), cur);
    return { retired, restored: !!back };
  }
  if (rec.mode === 'merge') {
    // extension : on enleve seulement ses fichiers (deplaces), puis on remet ceux qu'elle avait remplaces
    const DESTS = ['', path.join('system', 'cfg', 'ppfilters')];
    if (rec.dest != null && !DESTS.includes(rec.dest) && !DEPOT_DEST.test(rec.dest)) throw new Error('Destination inconnue');
    const dest = rec.dest != null ? path.join(acRoot, rec.dest) : rec.ext === 'csp' ? path.join(acRoot, 'extension', 'config', 'tracks') : path.join(acRoot, 'content', 'tracks', rec.id);
    const retired = path.join('content', '_ac_paddock_retirees', rec.type === 'trackext' ? 'extensions' : ({ pure: 'pure', carext: 'voitures', app: 'apps', files: 'fichiers' })[rec.type] || 'filtres', rec.id + '__' + stamp());
    for (const rel of rec.files || []) {
      if (path.isAbsolute(rel) || /(^|[\\/])\.\.([\\/]|$)/.test(rel)) continue;
      const cur = path.join(dest, rel);
      if (!exists(cur)) continue;
      const to = path.join(acRoot, retired, rel); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(cur, to); fs.unlinkSync(cur);
    }
    let restored = false;
    if (okBackup(rec.backup)) { mergeInto(path.join(acRoot, rec.backup), dest, path.join(acRoot, retired, '_remplaces')); restored = true; }
    return { retired, restored };
  }
  const d = rec.type === 'track' ? 'tracks' : 'cars';
  const cur = path.join(acRoot, 'content', d, rec.id);
  let retired = null;
  if (exists(cur)) { retired = path.join('content', '_ac_paddock_retirees', d, rec.id + '__' + stamp()); copyDir(cur, path.join(acRoot, retired)); }
  let restored = false;
  if (okBackup(rec.backup)) {
    copyDir(path.join(acRoot, rec.backup), cur); restored = true;
    // les livrees du joueur suivent la voiture (celles livrees avec le mod retire partent avec lui)
    if (d === 'cars' && retired) moveSkins(path.join(acRoot, retired, 'skins'), path.join(cur, 'skins'), rec.skins);
  }
  return { retired, restored };
}
function rmrf(p) { try { fs.rmSync(p, { recursive: true, force: true }); } catch (e) { /* */ } }

module.exports = { extract, analyze, install, remove, putCar, mergeInto, copyDir, listRel, dirSize, readName, exists, plain, stamp, subDirs, DEPOT_DEST, isCar, isTrack, find7z, rmrf, safeId, DANGER, pureInfo, cmpVer };
