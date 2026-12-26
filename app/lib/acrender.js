'use strict';
// Vue 360° rendue par Assetto Corsa lui-meme : une courte seance d'essais seul en piste, et la petite app CSP « F1E Rendu 360 »
// fait tourner la camera autour de la voiture et photographie chaque angle (rendu reel du jeu, identique pour toutes les voitures,
// protegees ou non). Une seance par voiture : toutes ses livrees y passent a la suite. L'app ne fait rien sans job.ini recent.
const fs = require('fs');
const cp = require('child_process');
const os = require('os');
const path = require('path');
const IS_WIN = process.platform === 'win32';
const VIEWS = 1; // une seule photo par livree (trois-quarts avant), parfaitement nette, avec son vrai reflet
const RVER = 9; // ancienne photo, bandes de couleur prises dans l'image : affichee en attendant d'etre refaite
const Seance = require('./photos/seance'); // photo actuelle : voiture detouree, fond dessine par le launcher

let current = null; // seance en cours : { car, items:[{skin,dir}], jobFile, sawRunning, started }

function safe(s) { return String(s).replace(/[^\w.-]/g, '_'); }
function dirOf(dataDir, car, skin) { return path.join(dataDir, 'acrender', safe(car), safe(skin)); }
// facteur d'exposition d'une livree (voiture claire = moins d'exposition, pour garder les details)
function expoOf(o, it) {
  try { return require('./skinlight').exposureFactor(path.join(o.acRoot, 'content', 'cars', o.car, 'skins', it.renderSkin || it.skin, 'livery.png')); } catch (e) { return 1; }
}
function appDir(acRoot) { return path.join(acRoot, 'apps', 'lua', 'F1E_Rendu'); }
function readJson(f) { try { return JSON.parse(fs.readFileSync(f, 'utf8').replace(/^﻿/, '')); } catch (e) { return null; } }

function frames(dataDir, car, skin) {
  try { return fs.readdirSync(dirOf(dataDir, car, skin)).filter(f => /^\d{2,3}\.(jpg|png)$/.test(f)).sort((a, b) => parseInt(a, 10) - parseInt(b, 10)); } catch (e) { return []; }
}

// rendu termine et pret a afficher
function isReady(dataDir, car, skin) {
  const d = dirOf(dataDir, car, skin);
  const st = readJson(path.join(d, 'status.json'));
  const id = readJson(path.join(d, 'id.json'));
  if (!(st && st.state === 'done' && id && (id.v === RVER || id.v === Seance.VERSION))) return false;
  if (fs.existsSync(path.join(d, 'rot.f1v'))) return true;
  return (!IS_WIN || fs.existsSync(path.join(d, 'resized.json'))) && frames(dataDir, car, skin).length >= 1;
}
function hasVideo(dataDir, car, skin) { return fs.existsSync(path.join(dirOf(dataDir, car, skin), 'rot.f1v')); }

function status(dataDir, car, skin) {
  const d = dirOf(dataDir, car, skin), seance = Seance.etat(car, skin);
  const st = readJson(path.join(d, 'status.json'));
  const out = Object.assign({ state: 'idle' }, st || {}, { frames: frames(dataDir, car, skin) });
  out.meta = readJson(path.join(d, 'meta.json')) || undefined;
  out.video = fs.existsSync(path.join(d, 'rot.f1v'));
  try { out.v = Math.round(fs.statSync(path.join(d, fs.existsSync(path.join(d, 'resized.json')) ? 'resized.json' : 'status.json')).mtimeMs); } catch (e) { out.v = 0; }
  if (out.state === 'done' && IS_WIN && !fs.existsSync(path.join(d, 'resized.json'))) out.state = 'finishing';
  if (seance) return Object.assign(out, seance);
  const mine = current && current.car === car && current.items.some(x => x.skin === skin);
  if (!mine && (out.state === 'loading' || out.state === 'running')) out.state = out.frames.length ? 'error' : 'idle';
  return out;
}

// Livrees deja rendues (pour l'affichage partout dans le launcher)
function index(dataDir) {
  const out = [];
  const root = path.join(dataDir, 'acrender');
  let cars = [];
  try { cars = fs.readdirSync(root); } catch (e) { return out; }
  for (const c of cars) {
    let skins = [];
    try { skins = fs.readdirSync(path.join(root, c)); } catch (e) { continue; }
    for (const s of skins) {
      const id = readJson(path.join(root, c, s, 'id.json'));
      if (!id) continue;
      if (isReady(dataDir, id.car, id.skin)) {
        let v = 0; try { v = Math.round(fs.statSync(path.join(root, c, s, 'resized.json')).mtimeMs); } catch (e) { /* */ }
        out.push({ car: id.car, skin: id.skin, v });
      }
    }
  }
  return out;
}

// Index rapide : la liste complete (des milliers de dossiers) bloquait le launcher plusieurs secondes a chaque page.
// On garde la derniere liste en memoire (et sur disque pour le demarrage) et on la met a jour en arriere-plan, sans bloquer :
// seuls les dossiers modifies depuis la derniere fois sont relus.
const FSP = fs.promises;
let IDX = null, IDX_RUN = null, IDX_T = 0;
const NEUVES = new Map(); // signature du fond des photos faites depuis le demarrage (l'index, relu plus tard, a encore l'ancienne)
function idxFile(dataDir) { return path.join(dataDir, 'acrender_index.json'); }
// Un seul acces disque a la fois par dossier, et peu de dossiers en meme temps (LECTEURS) : Node n'a que 4 lecteurs de fichiers,
// il doit en rester un pour envoyer les pages et les images pendant ces parcours.
const LECTEURS = 3;
async function sig(d) {
  const st = async f => { try { return Math.round((await FSP.stat(path.join(d, f))).mtimeMs); } catch (e) { return 0; } };
  const a = await st('.'), b = await st('status.json'), c = await st('resized.json');
  return a + ':' + b + ':' + c;
}
async function pool(items, n, fn) { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; await fn(items[k]); } })); }
async function refreshIndex(dataDir) {
  const root = path.join(dataDir, 'acrender');
  const old = (IDX && IDX.dirs) || {}, dirs = {}, vus = busy() ? [] : [...RECENT];
  let cars = []; try { cars = await FSP.readdir(root); } catch (e) { cars = []; }
  const all = [];
  await pool(cars, LECTEURS, async c => { let sk = []; try { sk = await FSP.readdir(path.join(root, c)); } catch (e) { return; } for (const s of sk) all.push(c + '/' + s); });
  let n = 0;
  await pool(all, LECTEURS, async k => {
    const d = path.join(root, k), g = await sig(d), o = old[k];
    if (o && o.g === g && o.b !== undefined) { dirs[k] = o; return; }
    let e = null, vid = false, nf = 0;
    let id = null; try { id = JSON.parse((await FSP.readFile(path.join(d, 'id.json'), 'utf8')).replace(/^\uFEFF/, '')); } catch (x) { /* pas encore de photo */ } // sans bloquer : la premiere fois, tous les dossiers y passent
    const b = (id && Array.isArray(id.bands) && id.bands[0]) || '', f = (id && id.v === Seance.VERSION && id.q >= Seance.QUALITE && id.fond) || undefined; // photo d'avant (pneus lisses, livree floue) : a refaire
    if (o && o.g === g) { dirs[k] = Object.assign(o, { b }); if (++n % 50 === 0) await new Promise(r => setImmediate(r)); return; } // index d'avant : il ne manque que la couleur
    if (id && isReady(dataDir, id.car, id.skin)) {
      e = { car: id.car, skin: id.skin, v: +g.split(':')[2] || 0 };
      // retenus ici pour que la file des videos 360 ne relise plus tous les dossiers toutes les 20 s
      vid = hasVideo(dataDir, id.car, id.skin);
      if (!vid) { try { nf = (await FSP.readdir(d)).filter(f => /^\d{2,3}\.(jpg|png)$/.test(f)).length; } catch (x) { nf = 0; } }
    }
    dirs[k] = { g, e, vid, nf, b, f };
    if (++n % 50 === 0) await new Promise(r => setImmediate(r));   // laisse respirer le serveur
  });
  setIdx(dirs);
  for (const k of vus) { RECENT.delete(k); NEUVES.delete(k); }
  IDX_T = Date.now();
  try { fs.writeFileSync(idxFile(dataDir), JSON.stringify({ v: 2, q: Seance.QUALITE, dirs })); } catch (e) { /* */ }
  return IDX.list;
}
function setIdx(dirs) {
  const list = Object.values(dirs).filter(x => x.e).map(x => x.e);
  IDX = { dirs, list, ready: new Set(list.map(e => e.car + '\n' + e.skin)) };
}
function loadIdx(dataDir) {
  if (IDX) return;
  const f = readJson(idxFile(dataDir));
  // ancien format (sans « vid ») : on le relit une fois en arriere-plan
  if (!f || !f.dirs || f.v !== 2) return;
  if (f.q !== Seance.QUALITE) for (const d of Object.values(f.dirs)) delete d.f; // photos d'avant la qualite actuelle : toutes a refaire, sans relire le disque
  setIdx(f.dirs);
}
// liste immediate (derniere connue) + mise a jour en arriere-plan si elle a plus d une minute
function indexFast(dataDir) {
  loadIdx(dataDir);
  if (!IDX_RUN && Date.now() - IDX_T > 60000) IDX_RUN = refreshIndex(dataDir).catch(() => null).then(v => { IDX_RUN = null; return v; });
  if (IDX) return Promise.resolve(IDX.list);
  return IDX_RUN.then(v => v || []);
}
// a appeler quand une photo vient d'etre faite : la prochaine liste est relue tout de suite
function invalidateIndex() { IDX_T = 0; }
// « cette livree est-elle prete ? » sans relire ses fichiers quand l'index la connait deja (des milliers d'appels sur un disque dur)
function isReadyFast(dataDir, car, skin) {
  loadIdx(dataDir);
  // livree connue comme prete : un seul test d'existence (ses photos ont pu etre effacees pour etre refaites)
  if (IDX && IDX.ready.has(car + '\n' + skin) && !(current && current.car === car)) {
    if (fs.existsSync(path.join(dirOf(dataDir, car, skin), 'id.json'))) return true;
    IDX.ready.delete(car + '\n' + skin);
  }
  return isReady(dataDir, car, skin);
}

// Meme question pour TOUTES les livrees d'un coup (file des photos : des milliers) : reponse de l'index seul, sans toucher au disque.
// Un test par livree sur un disque dur figeait le moteur, donc tout le launcher, pendant des dizaines de secondes.
// Seules les livrees touchees depuis la derniere lecture de l'index (RECENT) sont relues.
const RECENT = new Set();
function isReadyIndex(dataDir, car, skin) {
  loadIdx(dataDir);
  const k = car + '\n' + skin;
  return IDX && !RECENT.has(k) ? IDX.ready.has(k) : isReady(dataDir, car, skin);
}
// photo refaite ou effacee : l'index ne fait plus foi pour cette livree jusqu'a sa prochaine lecture
function touched(car, skin) { const k = car + '\n' + skin; RECENT.add(k); NEUVES.delete(k); if (IDX) IDX.ready.delete(k); }

// photo detouree (fond libre) : signature de son fond, sinon ''
function fondDe(car, skin) {
  const k = car + '\n' + skin;
  if (NEUVES.has(k)) return NEUVES.get(k);
  const d = IDX && IDX.dirs[safe(car) + '/' + safe(skin)];
  return (d && d.e && !(RECENT.has(k) && !IDX.ready.has(k)) && d.f) || '';
}
// photo terminee, ou fond change : connu tout de suite, sans attendre la prochaine lecture de l'index
function neuve(car, skin, fond) { touched(car, skin); NEUVES.set(car + '\n' + skin, fond); }
// toutes les photos detourees connues : [car, skin, signature du fond]
function detourees() { return IDX ? IDX.list.map(e => [e.car, e.skin, fondDe(e.car, e.skin)]).filter(x => x[2]) : []; }

// installe l'app, ecrit la commande pour cette voiture (une ou plusieurs livrees) et vide les anciennes vues
function benchDir(dataDir) { return path.join(dataDir, 'acbench'); }
function prepare(o) {
  if (busy()) throw new Error('Un rendu est déjà en cours');
  const src = path.join(__dirname, '..', 'assets', 'F1E_Rendu');
  const dst = appDir(o.acRoot);
  fs.mkdirSync(dst, { recursive: true });
  for (const f of fs.readdirSync(src)) fs.copyFileSync(path.join(src, f), path.join(dst, f));
  const items = o.items.map(it => {
    if (o.bench) {
      // banc d'essai : un seul dossier, vide a chaque essai
      const dir = benchDir(o.dataDir);
      fs.mkdirSync(dir, { recursive: true });
      for (const f of fs.readdirSync(dir)) if (/^[A-Za-z]\w*_\d{3}(_m)?\.(jpg|png|bmp|dds)(\.tmp)?$|^(status|bench|bmeta|info|converted)\.json$/.test(f)) fs.unlinkSync(path.join(dir, f));
      const color = /^#[0-9a-f]{6}$/i.test(it.color || '') ? it.color : '#e10600';
      fs.writeFileSync(path.join(dir, 'info.json'), JSON.stringify({ car: o.car, skin: it.skin, color, started: Date.now() }));
      fs.writeFileSync(path.join(dir, 'status.json'), JSON.stringify({ state: 'loading', step: 'Lancement d\'Assetto Corsa', pct: 0 }));
      return { skin: it.skin, dir, color };
    }
    const dir = dirOf(o.dataDir, o.car, it.skin);
    touched(o.car, it.skin);
    fs.mkdirSync(dir, { recursive: true });
    for (const f of fs.readdirSync(dir)) if (/^(s\d+_)?\d{2,3}(_m)?(_a)?\.(jpg|png)(\.tmp)?$|^status\.json$|^meta\.json$|^resized\.json$|^rot\.f1v(\.tmp)?$/.test(f)) fs.unlinkSync(path.join(dir, f));
    fs.writeFileSync(path.join(dir, 'status.json'), JSON.stringify({ state: 'loading', done: 0, total: VIEWS }));
    const okc = c => /^#[0-9a-f]{6}$/i.test(c || '');
    const color = okc(it.color) ? it.color : '#e10600';
    const bands = Array.isArray(it.bands) && it.bands.every(okc) ? it.bands : [color];
    fs.writeFileSync(path.join(dir, 'id.json'), JSON.stringify({ car: o.car, skin: it.skin, v: RVER, fast: !!o.fast, bands, sig: it.sig }));
    return { skin: it.skin, renderSkin: it.renderSkin, dir, color, bands };
  });
  // decor : studio sombre des apercus (Content Manager), projecteurs eteints -> fond noir
  const studio = ['at_previews'].map(s => path.join(o.acRoot, 'content', 'showroom', s, s + '.kn5')).find(f => fs.existsSync(f)) || '';
  const jobFile = path.join(dst, 'job.ini');
  const expires = Math.floor(Date.now() / 1000) + 900; // 15 minutes pour demarrer la seance
  fs.writeFileSync(jobFile, ['car=' + o.car, 'n=' + VIEWS, 'dist=8.5', 'height=1.6', 'fov=28', 'expo=0.9', 'delay=8', 'target=0.45', 'aim_drop=0.3', 'step=0.25', 'mirror_every=1', 'samples=32', 'angle=45', 'studio=' + studio,
    'fast=' + (o.fast || o.calib ? 1 : 0), 'calib=' + (o.calib ? 1 : 0), 'bench=' + (o.bench ? 1 : 0), 'w=1600', 'h=900', 'batch=2',
    'skins=' + items.map(it => (it.renderSkin || it.skin).replace(/[|;]/g, '') + '|' + it.dir + '|' + (it.bands || [it.color]).join('|') + '|x' + expoOf(o, it)).join(';'), 'expires=' + expires].join('\r\n'));
  current = { car: o.car, items, jobFile, sawRunning: false, started: Date.now(), fast: !!o.fast, bench: !!o.bench };
  return { started: true };
}

// a appeler regulierement : images reduites au fil de l'eau, commande retiree a la fin ou si le jeu se ferme
function tick(isAcRunning) {
  if (!current) return null;
  const running = isAcRunning();
  if (running) current.sawRunning = true;
  for (const it of current.items) {
    const st = readJson(path.join(it.dir, 'status.json'));
    if (st && st.state === 'done' && !it.resizing) {
      it.resizing = true;
      if (current.bench) convertBmp(it.dir); // banc d'essai : les BMP deviennent des JPG (les autres images restent telles quelles)
      else if (current.fast) convertFast(it.dir); // rendu rapide : PNG transparents -> JPG couleur + JPG de transparence (bien plus legers)
      else resize(it.dir);
    }
  }
  const allEnded = current.items.every(it => { const st = readJson(path.join(it.dir, 'status.json')); return st && (st.state === 'done' || st.state === 'error'); });
  const timedOut = Date.now() - current.started > (10 + current.items.length * 3) * 60 * 1000;
  const over = allEnded || (current.sawRunning && !running) || timedOut;
  if (!over) return null;
  // seance bloquee (jeu fige) : on le ferme pour que le lot continue sans toi
  if (timedOut && running && !allEnded && process.platform === 'win32') { try { cp.execFile('taskkill', ['/F', '/IM', 'acs.exe'], { windowsHide: true }, () => {}); } catch (e) { /* */ } return null; }
  if (running && !allEnded) return null;
  try { fs.unlinkSync(current.jobFile); } catch (e) { /* deja retire */ }
  for (const it of current.items) {
    const st = readJson(path.join(it.dir, 'status.json'));
    if (st && (st.state === 'loading' || st.state === 'running')) {
      try { fs.writeFileSync(path.join(it.dir, 'status.json'), JSON.stringify(Object.assign(st, { state: 'error', error: current.sawRunning ? 'Assetto Corsa s\'est fermé avant la fin du rendu' : 'La séance ne s\'est pas lancée' }))); } catch (e) { /* */ }
    }
  }
  const ended = current;
  current = null;
  return ended;
}

// Rendu rapide : chaque PNG (voiture detouree) devient un JPG couleur + un JPG de transparence (« _a »), ~8 fois plus leger
const CONV_CS = `
using System; using System.IO; using System.Drawing; using System.Drawing.Imaging; using System.Runtime.InteropServices; using System.Text.RegularExpressions;
public static class F1EConv {
  static ImageCodecInfo Jpeg() { foreach (var c in ImageCodecInfo.GetImageEncoders()) if (c.MimeType == "image/jpeg") return c; return null; }
  static void Save(int[] px, int w, int h, string file, ImageCodecInfo enc, EncoderParameters ep) {
    using (var bmp = new Bitmap(w, h, PixelFormat.Format32bppRgb)) {
      var d = bmp.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.WriteOnly, PixelFormat.Format32bppRgb);
      Marshal.Copy(px, 0, d.Scan0, px.Length); bmp.UnlockBits(d);
      bmp.Save(file + ".tmp", enc, ep);
    }
    if (File.Exists(file)) File.Delete(file);
    File.Move(file + ".tmp", file);
  }
  public static int Convert(string dir, long q) {
    var enc = Jpeg(); var ep = new EncoderParameters(1); ep.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, q);
    int count = 0;
    foreach (var f in Directory.GetFiles(dir, "*.png")) {
      var name = Path.GetFileNameWithoutExtension(f);
      if (!Regex.IsMatch(name, @"^\\d{3}(_m)?$")) continue;
      int w, h; int[] px;
      using (var src = new Bitmap(f)) {
        w = src.Width; h = src.Height; px = new int[w * h];
        var d = src.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
        Marshal.Copy(d.Scan0, px, 0, px.Length); src.UnlockBits(d);
      }
      var col = new int[px.Length]; var msk = new int[px.Length];
      for (int i = 0; i < px.Length; i++) {
        int p = px[i]; int a = (p >> 24) & 255;
        col[i] = unchecked((int)0xFF000000) | (p & 0xFFFFFF);
        msk[i] = unchecked((int)0xFF000000) | (a << 16) | (a << 8) | a;
      }
      Save(col, w, h, Path.Combine(dir, name + ".jpg"), enc, ep);
      Save(msk, w, h, Path.Combine(dir, name + "_a.jpg"), enc, ep);
      File.Delete(f); count++;
    }
    return count;
  }
}`;
function convertFast(dir) {
  if (!IS_WIN) { try { fs.writeFileSync(path.join(dir, 'resized.json'), '{"ok":true}'); } catch (e) { /* */ } return; }
  const ps = [
    "$ErrorActionPreference = 'Stop'",
    'Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @\'', CONV_CS, "'@",
    "$dir = '" + dir.replace(/'/g, "''") + "'",
    '[F1EConv]::Convert($dir, 86) | Out-Null',
    "Set-Content -Path (Join-Path $dir 'resized.json') -Value '{\"ok\":true}'",
  ].join('\r\n');
  const f = path.join(os.tmpdir(), 'f1e_acrender_conv_' + safe(path.basename(path.dirname(dir))) + '_' + safe(path.basename(dir)) + '.ps1');
  fs.writeFileSync(f, '\uFEFF' + ps, 'utf8');
  cp.spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', f], { windowsHide: true, stdio: 'ignore' });
}

// BMP (photo du jeu enregistree sans compression, plus rapide) -> JPG, sur tous les coeurs du processeur
const BMP_CS = `
using System; using System.IO; using System.Drawing; using System.Drawing.Imaging; using System.Threading; using System.Threading.Tasks;
public static class F1EBmp {
  public static int Convert(string dir, long q) {
    ImageCodecInfo enc = null; foreach (var c in ImageCodecInfo.GetImageEncoders()) if (c.MimeType == "image/jpeg") enc = c;
    int count = 0;
    Parallel.ForEach(Directory.GetFiles(dir, "*.bmp"), f => {
      var ep = new EncoderParameters(1); ep.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, q);
      var jpg = Path.ChangeExtension(f, ".jpg");
      using (var b = new Bitmap(f)) b.Save(jpg + ".tmp", enc, ep);
      if (File.Exists(jpg)) File.Delete(jpg);
      File.Move(jpg + ".tmp", jpg);
      File.Delete(f);
      Interlocked.Increment(ref count);
    });
    return count;
  }
}`;
function convertBmp(dir) {
  const done = path.join(dir, 'converted.json');
  if (!IS_WIN) { try { fs.writeFileSync(done, '{"n":0,"ms":0}'); } catch (e) { /* */ } return; }
  const ps = [
    "$ErrorActionPreference = 'Stop'",
    'Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @\'', BMP_CS, "'@",
    "$dir = '" + dir.replace(/'/g, "''") + "'",
    '$sw = [Diagnostics.Stopwatch]::StartNew()',
    '$n = [F1EBmp]::Convert($dir, 92)',
    "Set-Content -Path (Join-Path $dir 'converted.json') -Value ('{\"n\":' + $n + ',\"ms\":' + $sw.ElapsedMilliseconds + '}')",
  ].join('\r\n');
  const f = path.join(os.tmpdir(), 'f1e_acbench_bmp.ps1');
  fs.writeFileSync(f, '\uFEFF' + ps, 'utf8');
  cp.spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', f], { windowsHide: true, stdio: 'ignore' });
}

// images reduites (le jeu capture en pleine resolution) : 1600 px pour les vues, 640 px pour les reflets, sur tous les coeurs
const RESIZE_CS = `
using System; using System.IO; using System.Drawing; using System.Drawing.Drawing2D; using System.Drawing.Imaging; using System.Threading.Tasks; using System.Text.RegularExpressions;
public static class F1EResize {
  public static void Run(string dir) {
    ImageCodecInfo enc = null; foreach (var c in ImageCodecInfo.GetImageEncoders()) if (c.MimeType == "image/jpeg") enc = c;
    Parallel.ForEach(Directory.GetFiles(dir, "*.jpg"), new ParallelOptions { MaxDegreeOfParallelism = Math.Max(1, Environment.ProcessorCount - 2) }, f => {
      var name = Path.GetFileName(f);
      if (!Regex.IsMatch(name, @"^\\d{2,3}(_m)?\\.jpg$")) return;
      bool mirror = name.Contains("_m");
      int max = 1920; long q = mirror ? 88 : 95;
      Bitmap bmp;
      using (var img = Image.FromFile(f)) {
        if (img.Width <= max) return;
        int w = max, h = (int)((long)img.Height * max / img.Width);
        bmp = new Bitmap(w, h);
        using (var g = Graphics.FromImage(bmp)) { g.InterpolationMode = InterpolationMode.HighQualityBicubic; g.DrawImage(img, 0, 0, w, h); }
      }
      var ep = new EncoderParameters(1); ep.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, q);
      bmp.Save(f + ".tmp", enc, ep); bmp.Dispose();
      File.Delete(f); File.Move(f + ".tmp", f);
    });
  }
}`;
function resize(dir) {
  if (!IS_WIN) return;
  const ps = [
    "$ErrorActionPreference = 'Stop'",
    'Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @\'', RESIZE_CS, "'@",
    "$dir = '" + dir.replace(/'/g, "''") + "'",
    'try { [F1EResize]::Run($dir) } catch { }',
    "Set-Content -Path (Join-Path $dir 'resized.json') -Value '{\"ok\":true}'",
  ].join('\r\n');
  const f = path.join(os.tmpdir(), 'f1e_acrender_resize_' + safe(path.basename(dir)) + '.ps1');
  fs.writeFileSync(f, '\uFEFF' + ps, 'utf8');
  cp.spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', f], { windowsHide: true, stdio: 'ignore' });
}

// resultats du banc d'essai
function bench(dataDir) {
  const dir = benchDir(dataDir);
  let files = [];
  try { files = fs.readdirSync(dir).filter(f => /^[A-Za-z]\w*_\d{3}(_m)?\.(jpg|png|bmp|dds)$/.test(f)).sort(); } catch (e) { /* pas encore de banc */ }
  const st = readJson(path.join(dir, 'status.json'));
  const mine = current && current.bench;
  const conv = readJson(path.join(dir, 'converted.json'));
  const out = { info: readJson(path.join(dir, 'info.json')), status: st, result: readJson(path.join(dir, 'bench.json')), meta: readJson(path.join(dir, 'bmeta.json')), files, converted: conv };
  // photos BMP pas encore converties en JPG
  if (st && st.state === 'done' && !conv && files.some(f => /\.bmp$/.test(f))) out.status = Object.assign({}, st, { state: 'running', step: 'Conversion des images', pct: 99 });
  if (st && (st.state === 'loading' || st.state === 'running') && !mine) out.status = Object.assign({}, st, { state: 'error', error: st.error || 'Assetto Corsa s\'est fermé avant la fin' });
  try { out.v = Math.round(fs.statSync(path.join(dir, 'status.json')).mtimeMs); } catch (e) { out.v = 0; }
  return out;
}

// rendus prets dont la video n'est pas encore faite (le launcher l'encode puis l'envoie)
// livrees dont les images attendent d'etre transformees en video : tire de l'index (aucun parcours complet du disque)
async function needVideo(dataDir) {
  await indexFast(dataDir);
  if (IDX_RUN && !IDX) await IDX_RUN;
  if (!IDX) return [];
  return Object.values(IDX.dirs).filter(x => x.e && !x.vid && x.nf >= 300 && !hasVideo(dataDir, x.e.car, x.e.skin)).slice(0, 3)
    .map(x => Object.assign({}, x.e, { meta: readJson(path.join(dirOf(dataDir, x.e.car, x.e.skin), 'meta.json')) || {}, frames: frames(dataDir, x.e.car, x.e.skin) }))
    .filter(x => x.frames.length >= 300);
}
// video recue : enregistree, puis les images d'origine sont retirees (la video les contient toutes)
function saveVideo(dataDir, car, skin, buf) {
  const d = dirOf(dataDir, car, skin);
  if (!fs.existsSync(path.join(d, 'id.json')) || buf.length < 1000 || buf.slice(0, 4).toString() !== 'F1V1') throw new Error('Vidéo invalide');
  fs.writeFileSync(path.join(d, 'rot.f1v.tmp'), buf);
  fs.renameSync(path.join(d, 'rot.f1v.tmp'), path.join(d, 'rot.f1v'));
  for (const f of fs.readdirSync(d)) if (/^\d{2,3}(_m)?(_a)?\.(jpg|png)$/.test(f)) { try { fs.unlinkSync(path.join(d, f)); } catch (e) { /* */ } }
  const ent = IDX && IDX.dirs[safe(car) + '/' + safe(skin)];
  if (ent) { ent.vid = true; ent.nf = 0; }
  return { ok: true, bytes: buf.length };
}

// photo a refaire : ses fichiers partent, la livree revient dans la file
function forget(dataDir, car, skin) {
  const dir = dirOf(dataDir, car, skin);
  touched(car, skin);
  for (const f of fs.readdirSync(dir)) if (/^(s\d+_)?\d{2,3}(_m)?(_a)?\.(jpg|png)(\.tmp)?$|^thumb\.jpg$|^(status|meta|resized|id)\.json$|^rot\.f1v(\.tmp)?$/.test(f)) fs.unlinkSync(path.join(dir, f));
}

function busy() { return !!current || Seance.occupe(); }
function currentJob() { return Seance.occupe() ? Seance.enCours() : current ? { car: current.car, skins: current.items.map(x => x.skin) } : null; }


// ---- miniatures (640 px) des photos : servent d'apercu partout (cartes, grilles de livrees) a la place des anciens preview.jpg
const THUMB = 'thumb.jpg';
function thumbPath(dataDir, car, skin) {
  try {
    if (!isReadyIndex(dataDir, car, skin)) return null; // appele pour chaque vignette d'une page
    const f = path.join(dirOf(dataDir, car, skin), THUMB);
    return fs.existsSync(f) ? f : null;
  } catch (e) { return null; }
}
const THUMB_CS = `
using System; using System.IO; using System.Drawing; using System.Drawing.Drawing2D; using System.Drawing.Imaging; using System.Threading.Tasks;
public static class F1EThumb {
  public static int Run(string list) {
    ImageCodecInfo enc = null; foreach (var c in ImageCodecInfo.GetImageEncoders()) if (c.MimeType == "image/jpeg") enc = c;
    var lines = File.ReadAllLines(list); int n = 0;
    Parallel.ForEach(lines, new ParallelOptions { MaxDegreeOfParallelism = Math.Max(1, Environment.ProcessorCount - 2) }, line => {
      var p = line.Split('|'); if (p.Length < 2) return;
      try {
        using (var img = Image.FromFile(p[0])) {
          int mw = p.Length > 2 ? int.Parse(p[2]) : 640; long q = p.Length > 3 ? long.Parse(p[3]) : 84L;
          int w = Math.Min(mw, img.Width), h = (int)((long)img.Height * w / img.Width);
          using (var bmp = new Bitmap(w, h)) {
            using (var g = Graphics.FromImage(bmp)) { g.InterpolationMode = InterpolationMode.HighQualityBicubic; g.DrawImage(img, 0, 0, w, h); }
            var ep = new EncoderParameters(1); ep.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, q);
            bmp.Save(p[1] + ".tmp", enc, ep);
          }
        }
        if (File.Exists(p[1])) File.Delete(p[1]);
        File.Move(p[1] + ".tmp", p[1]);
        System.Threading.Interlocked.Increment(ref n);
      } catch (Exception) { }
    });
    return n;
  }
}`;
let thumbBusy = false;
// Miniatures + apercus de livree : parcours en arriere-plan (non bloquant), seuls les dossiers modifies sont relus
const THUMB_SEEN = {};
async function scanThumbs(dataDir, acRoot) {
  const root = path.join(dataDir, 'acrender');
  const todo = [];
  const st = async f => { try { return (await FSP.stat(f)).mtimeMs; } catch (e) { return -1; } };
  let cars = []; try { cars = await FSP.readdir(root); } catch (e) { return todo; }
  const all = [];
  await pool(cars, LECTEURS, async c => { let sk = []; try { sk = await FSP.readdir(path.join(root, c)); } catch (e) { return; } for (const x of sk) all.push(path.join(root, c, x)); });
  await pool(all, LECTEURS, async d => {
    const g = await st(d);
    if (THUMB_SEEN[d] === g) return;
    if ((await st(path.join(d, 'resized.json'))) < 0) return;
    let src = null;
    if ((await st(path.join(d, '000_a.jpg'))) >= 0) { THUMB_SEEN[d] = g; return; } // photo detouree : vignettes faites par l'atelier
    try { src = (await FSP.readdir(d)).filter(f => /^\d{2,3}\.(jpg|png)$/.test(f)).sort()[0]; } catch (e) { return; }
    if (!src) return;
    const sm = await st(path.join(d, src));
    const tm = await st(path.join(d, THUMB));
    if (tm < sm) todo.push(path.join(d, src) + '|' + path.join(d, THUMB));
    try {
      const id = readJson(path.join(d, 'id.json'));
      if (acRoot && id && id.car && id.skin) {
        const sd = path.join(acRoot, 'content', 'cars', id.car, 'skins', id.skin);
        if ((await st(sd)) >= 0) {
          const pv = path.join(sd, 'preview.jpg');
          if ((await st(pv)) < sm) {
            const bk = path.join(dataDir, 'preview_orig', safe(id.car), safe(id.skin) + '.jpg');
            if ((await st(pv)) >= 0 && (await st(bk)) < 0) { await FSP.mkdir(path.dirname(bk), { recursive: true }); await FSP.copyFile(pv, bk); }
            todo.push(path.join(d, src) + '|' + pv + '|1024|90');
          }
        }
      }
    } catch (e) { /* */ }
    THUMB_SEEN[d] = g;   // dossier a jour : plus relu tant qu'il ne change pas
  });
  return todo;
}
function makeThumbs(dataDir, acRoot) {
  if (!IS_WIN || thumbBusy) return;
  thumbBusy = true;
  scanThumbs(dataDir, acRoot).then(todo => { thumbBusy = false; runThumbs(todo); }, () => { thumbBusy = false; });
}
function runThumbs(todo) {
  if (!todo.length) return;
  thumbBusy = true;
  const lst = path.join(os.tmpdir(), 'f1e_thumbs.txt');
  fs.writeFileSync(lst, todo.join('\r\n'), 'utf8');
  const ps = [
    "$ErrorActionPreference = 'Stop'", 'try { [System.Diagnostics.Process]::GetCurrentProcess().PriorityClass = "BelowNormal" } catch { }',
    'Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @\'', THUMB_CS, "'@",
    "try { [F1EThumb]::Run('" + lst.replace(/'/g, "''") + "') | Out-Null } catch { }",
  ].join('\r\n');
  const f = path.join(os.tmpdir(), 'f1e_thumbs.ps1');
  fs.writeFileSync(f, '\uFEFF' + ps, 'utf8');
  const p = cp.spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', f], { windowsHide: true, stdio: 'ignore' });
  const end = () => { thumbBusy = false; };
  p.on('exit', end); p.on('error', end);
}

module.exports = { expoOf, fondDe, neuve, detourees, forget, indexFast, invalidateIndex, thumbPath, makeThumbs, prepare, tick, status, frames, dirOf, busy, isReady, isReadyFast, isReadyIndex, touched, index, currentJob, bench, benchDir, needVideo, saveVideo, VIEWS };
