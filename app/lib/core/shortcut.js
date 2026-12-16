'use strict';
// Raccourci du Bureau « AC Paddock » (Windows) : cree ou remis a jour au demarrage, avec la nouvelle icone.
// L'ancien raccourci « AC F1 Edition » est retire seulement s'il lance ce launcher-ci.
// Le dossier d'installation et le fichier « Lancer AC F1 Edition.bat » ne changent pas (mises a jour, sauvegardes).
const cp = require('child_process');
const path = require('path');
const fs = require('fs');

function ps(s) { return String(s).replace(/'/g, "''"); }
function script(root) {
  const bat = path.join(root, 'Lancer AC F1 Edition.bat');
  const ico = path.join(root, 'app', 'ui', 'paddock.ico');
  return [
    "$ErrorActionPreference = 'SilentlyContinue'",
    "$d = [Environment]::GetFolderPath('Desktop')",
    "$w = New-Object -ComObject WScript.Shell",
    "$bat = '" + ps(bat) + "'",
    "$old = Join-Path $d 'AC F1 Edition.lnk'",
    "if (Test-Path -LiteralPath $old) { $o = $w.CreateShortcut($old); if ($o.TargetPath -ieq $bat) { Remove-Item -LiteralPath $old -Force } }",
    "$p = Join-Path $d 'AC Paddock.lnk'",
    "$s = $w.CreateShortcut($p)",
    "if (-not (Test-Path -LiteralPath $p) -or $s.TargetPath -ieq $bat) {",
    "  $s.TargetPath = $bat; $s.WorkingDirectory = '" + ps(root) + "'; $s.IconLocation = '" + ps(ico) + ",0'; $s.WindowStyle = 7; $s.Description = 'AC Paddock - launcher Assetto Corsa'; $s.Save()",
    "}",
  ].join('\n');
}
// le .bat de lancement (pas touche par les mises a jour) recreait l'ancien raccourci : on le met au nouveau nom
function fixBat(text) {
  return text.replace(/AC F1 Edition\.lnk/g, 'AC Paddock.lnk').replace(/f1e\.ico/g, 'paddock.ico')
    .replace(/Description='Assetto Corsa F1 Edition'/g, "Description='AC Paddock'")
    .replace(/^title .*$/m, 'title AC Paddock').replace(/start "AC F1 Edition - serveur"/g, 'start "AC Paddock - serveur"');
}
function ensure(root) {
  if (process.platform !== 'win32' || process.env.F1E_NO_LAUNCH === '1') return;
  const bat = path.join(root, 'Lancer AC F1 Edition.bat');
  if (!fs.existsSync(bat)) return;
  try { const t = fs.readFileSync(bat, 'latin1'); const n = fixBat(t); if (n !== t) fs.writeFileSync(bat, n, 'latin1'); } catch (e) { /* */ }
  try {
    // -EncodedCommand et pas l'entree standard : par stdin, PowerShell ignore le dernier bloc multi-ligne (le raccourci n'etait jamais cree)
    const enc = Buffer.from(script(root), 'utf16le').toString('base64');
    const p = cp.spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', enc], { windowsHide: true, stdio: 'ignore' });
    p.on('error', () => {});
  } catch (e) { /* */ }
}
module.exports = { ensure, script, fixBat };
