# Installe AC F1 Edition : le launcher dans Documents\Assetto Corsa\F1 Launcher, l'appli Strategie IA dans Assetto Corsa.
$ErrorActionPreference = 'Stop'
$src = $PSScriptRoot
function Find-AC {
  $c = @()
  try { $sp = (Get-ItemProperty 'HKCU:\Software\Valve\Steam').SteamPath -replace '/', '\'; if ($sp) {
    $c += Join-Path $sp 'steamapps\common\assettocorsa'
    $vdf = Join-Path $sp 'steamapps\libraryfolders.vdf'
    if (Test-Path $vdf) { Select-String -Path $vdf -Pattern '"path"\s+"([^"]+)"' | ForEach-Object { $c += (Join-Path ($_.Matches[0].Groups[1].Value -replace '\\\\', '\') 'steamapps\common\assettocorsa') } }
  } } catch {}
  $c += 'C:\Program Files (x86)\Steam\steamapps\common\assettocorsa'
  foreach ($p in $c) { if (Test-Path (Join-Path $p 'content\cars')) { return $p } }
  return $null
}
# 1) Node.js
$node = (Get-Command node -ErrorAction SilentlyContinue)
if (-not $node -and -not (Test-Path "$env:ProgramFiles\nodejs\node.exe")) {
  Write-Host ' Node.js manque : installation (winget)...'
  winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements --silent
}
# 2) launcher
$docs = Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'Assetto Corsa'
if (-not (Test-Path $docs)) { New-Item -ItemType Directory -Path $docs | Out-Null }
$dest = Join-Path $docs 'F1 Launcher'
New-Item -ItemType Directory -Force -Path (Join-Path $dest 'data') | Out-Null
& robocopy (Join-Path $src 'app') (Join-Path $dest 'app') /E /NFL /NDL /NJH /NJS | Out-Null
Copy-Item (Join-Path $src 'Lancer AC F1 Edition.bat') $dest -Force
Write-Host " Launcher installe dans $dest"
# 3) appli en jeu
$ac = Find-AC
if ($ac) {
  & robocopy (Join-Path $src 'lua\Gaby_Strategie_IA') (Join-Path $ac 'apps\lua\Gaby_Strategie_IA') /E /XD data /NFL /NDL /NJH /NJS | Out-Null
  Write-Host " Appli en jeu installee dans $ac"
} else { Write-Host ' Assetto Corsa introuvable : l appli en jeu sera installee au premier lancement.' }
# 4) lancement
Start-Process -FilePath (Join-Path $dest 'Lancer AC F1 Edition.bat') -WorkingDirectory $dest
Write-Host ' Termine. Un raccourci « AC F1 Edition » est cree sur le Bureau.'
