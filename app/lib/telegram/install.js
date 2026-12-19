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
const fs = require('fs'), path = require('path'), cp = require('child_process');

const WIN = process.platform === 'win32';
const DANGER = /\.(exe|com|bat|cmd|ps1|psm1|vbs|vbe|js|jse|wsf|wsh|scr|msi|msp|jar|lnk|hta|cpl|reg|dll|sys|pif|application|gadget)$/i;
const safeId = id => typeof id === 'string' && /^[\w.\- ()&+,'!]{1,120}$/.test(id) && !/^\.+$/.test(id);
const exists = p => { try { fs.accessSync(p); return true; } catch (e) { return false; } };
const stamp = () => new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, '').replace('T', '-');

function find7z() {
  const c = WIN ? [path.join(process.env.ProgramFiles || 'C:\\Program Files', '7-Zip', '7z.exe'), path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', '7-Zip', '7z.exe'),
    path.join(process.env.LOCALAPPDATA || '', 'Programs', '7-Zip', '7z.exe')] : ['/usr/bin/7z', '/usr/bin/7za', '/usr/local/bin/7z'];
  return c.find(exists) || null;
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
  if (ext !== '.zip' && !z) throw new Error('Pour ouvrir une archive ' + ext + ', installe 7-Zip (gratuit, 7-zip.org) puis réessaie');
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
    for (const e of ents) {
      if (!e.isDirectory() || e.isSymbolicLink()) continue;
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
  const out = items.filter(it => safeId(it.id)).map(it => {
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
  if (!out.length) problems.push('Aucune voiture ni aucun circuit reconnu dans l\'archive (skin seule, ou format inattendu)');
  else if (out.every(i => i.mode === 'needsBase')) problems.push('Extension de circuit : installe d\'abord le circuit de base (' + Array.from(new Set(out.map(i => i.base))).join(', ') + ')');
  return { items: out, extras, problems, ok: !problems.length, files: all.n, bytes: all.bytes };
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
function mergeInto(src, dest, backupDir) {
  const files = listRel(src), replaced = [];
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
// installe les elements choisis ; renvoie les lignes d'historique
function install(an, acRoot, pick, source) {
  if (!acRoot) throw new Error('Dossier d\'Assetto Corsa introuvable');
  if (!an.ok) throw new Error(an.problems[0]);
  const want = new Set(pick && pick.length ? pick : an.items.map(i => i.type + ':' + i.id));
  const done = [];
  for (const it of an.items) {
    if (!want.has(it.type + ':' + it.id) || !safeId(it.id)) continue;
    if (it.mode === 'needsBase') continue;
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
    const d = it.type === 'car' ? 'cars' : 'tracks';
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
  if (!rec || !safeId(rec.id)) throw new Error('Élément inconnu');
  const okBackup = b => b && /^_ac_paddock_sauvegardes[\\/]/.test(b) && !/\.\./.test(b) && exists(path.join(acRoot, b));
  if (rec.mode === 'merge') {
    // extension : on enleve seulement ses fichiers (deplaces), puis on remet ceux qu'elle avait remplaces
    const dest = rec.ext === 'csp' ? path.join(acRoot, 'extension', 'config', 'tracks') : path.join(acRoot, 'content', 'tracks', rec.id);
    const retired = path.join('content', '_ac_paddock_retirees', 'extensions', rec.id + '__' + stamp());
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
  if (okBackup(rec.backup)) { copyDir(path.join(acRoot, rec.backup), cur); restored = true; }
  return { retired, restored };
}
function rmrf(p) { try { fs.rmSync(p, { recursive: true, force: true }); } catch (e) { /* */ } }

module.exports = { extract, analyze, install, remove, isCar, isTrack, find7z, rmrf, safeId, DANGER };
