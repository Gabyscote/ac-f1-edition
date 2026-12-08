'use strict';
// Mises a jour automatiques depuis GitHub (depot public) : verifie la derniere version publiee,
// la telecharge et l'installe (le launcher se relance tout seul). Les donnees (sauvegardes, reglages) ne sont jamais touchees.
const fs = require('fs');
const path = require('path');
const https = require('https');
const cp = require('child_process');

const REPO = process.env.F1E_REPO || 'Gabyscote/ac-f1-edition';
const ASSET = 'AC-F1-Edition.zip';

function get(url, opts, redirects) {
  return new Promise((ok, ko) => {
    const req = https.get(url, { headers: Object.assign({ 'User-Agent': 'AC-F1-Edition', Accept: 'application/vnd.github+json' }, opts && opts.headers) }, res => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location && (redirects || 0) < 5) { res.resume(); return ok(get(res.headers.location, opts, (redirects || 0) + 1)); }
      if (res.statusCode !== 200) { res.resume(); return ko(new Error('GitHub : réponse ' + res.statusCode)); }
      if (opts && opts.file) {
        const out = fs.createWriteStream(opts.file);
        res.pipe(out); out.on('finish', () => out.close(() => ok(opts.file))); out.on('error', ko);
      } else { let d = ''; res.setEncoding('utf8'); res.on('data', c => { d += c; }); res.on('end', () => ok(d)); }
    });
    req.on('error', ko);
    req.setTimeout(30000, () => req.destroy(new Error('Délai dépassé')));
  });
}

function cmp(a, b) {
  const pa = String(a || '0').replace(/^v/i, '').split('.').map(n => parseInt(n, 10) || 0);
  const pb = String(b || '0').replace(/^v/i, '').split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) { if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0); }
  return 0;
}

function localVersion(appDir) {
  try { return JSON.parse(fs.readFileSync(path.join(appDir, 'version.json'), 'utf8')); } catch (e) { return { version: '0.0.0' }; }
}

let cache = null;
async function check(appDir, force) {
  if (!force && cache && Date.now() - cache.t < 30 * 60 * 1000) return cache.r;
  const cur = localVersion(appDir);
  let r;
  try {
    let rel = null;
    try { rel = JSON.parse(await get('https://api.github.com/repos/' + REPO + '/releases/latest')); } catch (e) { rel = null; }
    const asset = rel && (rel.assets || []).find(a => a.name === ASSET);
    if (asset) {
      const latest = String(rel.tag_name || '').replace(/^v/i, '');
      r = { current: cur.version, latest, available: cmp(latest, cur.version) > 0, notes: rel.body || '', url: asset.browser_download_url, size: asset.size, repo: REPO };
    } else {
      const v = JSON.parse(await get('https://raw.githubusercontent.com/' + REPO + '/main/app/version.json'));
      r = { current: cur.version, latest: v.version, available: cmp(v.version, cur.version) > 0, notes: v.notes || '', url: 'https://codeload.github.com/' + REPO + '/zip/refs/heads/main', repo: REPO, branch: true };
    }
  } catch (e) { r = { current: cur.version, available: false, error: e.message, repo: REPO }; }
  cache = { t: Date.now(), r };
  return r;
}

// telecharge puis lance le script d'installation (il attend la fermeture du launcher, remplace les fichiers et le relance)
async function apply(o) {
  const info = await check(o.appDir, true);
  if (!info.available) throw new Error(info.error || 'Déjà à jour');
  const work = path.join(o.dataDir, '_maj');
  fs.mkdirSync(work, { recursive: true });
  const zip = path.join(work, 'maj.zip');
  await get(info.url, { file: zip, headers: { Accept: 'application/octet-stream' } });
  const ps = [
    "$ErrorActionPreference='Stop'",
    "Start-Sleep -Seconds 2",
    "$w='" + work.replace(/'/g, "''") + "'",
    "if (Test-Path \"$w\\x\") { Remove-Item -Recurse -Force \"$w\\x\" }",
    "Expand-Archive -LiteralPath \"$w\\maj.zip\" -DestinationPath \"$w\\x\" -Force",
    "$src = Join-Path $w 'x'",
    "$sub = Get-ChildItem -LiteralPath $src -Directory | Where-Object { Test-Path (Join-Path $_.FullName 'app') } | Select-Object -First 1",
    "if ($sub) { $src = $sub.FullName }",
    "& robocopy (Join-Path $src 'app') '" + o.appDir.replace(/'/g, "''") + "' /E /NFL /NDL /NJH /NJS /R:2 /W:1 | Out-Null",
    o.acRoot ? "if (Test-Path (Join-Path $src 'lua\\Gaby_Strategie_IA')) { & robocopy (Join-Path $src 'lua\\Gaby_Strategie_IA') '" + path.join(o.acRoot, 'apps', 'lua', 'Gaby_Strategie_IA').replace(/'/g, "''") + "' /E /XD data voix_bono /NFL /NDL /NJH /NJS /R:2 /W:1 | Out-Null }" : '',
    "Start-Process -FilePath '" + o.relaunch.replace(/'/g, "''") + "' -WorkingDirectory '" + path.dirname(o.relaunch).replace(/'/g, "''") + "'",
  ].filter(Boolean).join('\r\n');
  const psFile = path.join(work, 'installer.ps1');
  fs.writeFileSync(psFile, '﻿' + ps, 'utf8');
  if (process.platform === 'win32') {
    cp.spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', psFile], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  }
  return { ok: true, version: info.latest };
}

module.exports = { check, apply, cmp, REPO };
