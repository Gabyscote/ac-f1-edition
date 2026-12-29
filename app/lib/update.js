'use strict';
// « data » n'est exclu que par son chemin complet : la version 2.0.0 l'excluait partout, d'ou lib/donnees et pas lib/data.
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
  const q = x => String(x).replace(/'/g, "''");
  const ps = [
    "$ErrorActionPreference='Continue'",
    "$script:copied = $false",
    "$w='" + q(work) + "'",
    "$log=Join-Path $w 'maj.log'",
    "function L($m){ try { Add-Content -LiteralPath $log -Value ((Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + ' ' + $m) -Encoding UTF8 } catch {} }",
    "Set-Content -LiteralPath $log -Value '' -Encoding UTF8",
    "L 'debut maj vers " + q(info.latest) + "'",
    "try {",
    "  try { Wait-Process -Id " + process.pid + " -Timeout 20 -ErrorAction SilentlyContinue } catch {}",
    "  Start-Sleep -Seconds 1",
    "  $x = Join-Path $w 'x'",
    "  if (Test-Path -LiteralPath $x) { Remove-Item -Recurse -Force -LiteralPath $x }",
    "  Add-Type -AssemblyName System.IO.Compression.FileSystem",
    "  [System.IO.Compression.ZipFile]::ExtractToDirectory((Join-Path $w 'maj.zip'), $x)",
    "  L 'zip extrait'",
    "  $src = $x",
    "  if (-not (Test-Path -LiteralPath (Join-Path $src 'app'))) { $sub = Get-ChildItem -LiteralPath $x -Directory | Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName 'app') } | Select-Object -First 1; if ($sub) { $src = $sub.FullName } }",
    "  if (-not (Test-Path -LiteralPath (Join-Path $src 'app'))) { throw 'dossier app introuvable dans le zip' }",
    "  if (-not (Test-Path -LiteralPath (Join-Path $src 'app\\server.js'))) { throw 'zip incomplet (server.js absent)' }",
    // copie de secours de la version actuelle : remise en place si la nouvelle ne demarre pas
    "  $bak = Join-Path $w 'ancienne_version'",
    "  if (Test-Path -LiteralPath $bak) { Remove-Item -Recurse -Force -LiteralPath $bak }",
    "  & robocopy '" + q(o.appDir) + "' $bak /E /XD '" + q(path.join(o.appDir, 'data')) + "' music __pycache__ /NFL /NDL /NJH /NJS /R:1 /W:1 | Out-Null",
    "  L ('copie de secours, code robocopy ' + $LASTEXITCODE)",
    "  $script:copied = $true",
    "  & robocopy (Join-Path $src 'app') '" + q(o.appDir) + "' /E /XF *.bak* /XD (Join-Path $src 'app\\data') __pycache__ /NFL /NDL /NJH /NJS /R:2 /W:1 | Out-Null",
    "  L ('app copiee, code robocopy ' + $LASTEXITCODE)",
    o.acRoot ? "  if (Get-Process -Name acs,AssettoCorsa -ErrorAction SilentlyContinue) { L 'Assetto Corsa ouvert : appli en jeu non mise a jour (ferme le jeu et refais la maj)' } elseif (Test-Path -LiteralPath (Join-Path $src 'lua\\Gaby_Strategie_IA')) { & robocopy (Join-Path $src 'lua\\Gaby_Strategie_IA') '" + q(path.join(o.acRoot, 'apps', 'lua', 'Gaby_Strategie_IA')) + "' /E /XF *.bak* /XD data voix_bono /NFL /NDL /NJH /NJS /R:2 /W:1 | Out-Null; L ('appli en jeu copiee, code ' + $LASTEXITCODE) }" : '',
    // la nouvelle version doit se charger en entier (un fichier manquant compris), sinon on remet l'ancienne ; essai dans un dossier a part
    "  $env:F1E_DATA = Join-Path $w 'essai'; $env:F1E_NO_LAUNCH = '1'",
    "  & '" + q(process.execPath) + "' -e 'require(process.argv[1]); process.exit(0)' '" + q(path.join(o.appDir, 'server.js')) + "'",
    "  $charge = $LASTEXITCODE; $env:F1E_DATA = $null; $env:F1E_NO_LAUNCH = $null",
    "  if ($charge -ne 0) { throw 'la nouvelle version ne se lance pas' }",
    "  L 'maj terminee'",
    "} catch {",
    "  L ('ERREUR : ' + $_.Exception.Message)",
    "  if ($script:copied -and (Test-Path -LiteralPath (Join-Path $w 'ancienne_version\\server.js'))) { & robocopy (Join-Path $w 'ancienne_version') '" + q(o.appDir) + "' /E /NFL /NDL /NJH /NJS /R:2 /W:1 | Out-Null; L 'ancienne version remise en place' }",
    "}",
    "finally { Start-Process -FilePath '" + q(o.relaunch) + "' -WorkingDirectory '" + q(path.dirname(o.relaunch)) + "' }",
  ].filter(Boolean).join('\r\n');
  const psFile = path.join(work, 'installer.ps1');
  fs.writeFileSync(psFile, '﻿' + ps, 'utf8');
  if (process.platform === 'win32') {
    // par « start » : lance detache par Node, PowerShell n'a pas de console et se ferme sans rien faire
    cp.spawn('cmd.exe', ['/d', '/s', '/c', '"start "" /min powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + psFile + '""'], { windowsVerbatimArguments: true, stdio: 'ignore', windowsHide: true }).unref();
  }
  return { ok: true, version: info.latest };
}

function lastLog(dataDir) { try { return fs.readFileSync(path.join(dataDir, '_maj', 'maj.log'), 'utf8').trim().split(/\r?\n/).slice(-8); } catch (e) { return []; } }

module.exports = { check, apply, cmp, REPO, lastLog };
