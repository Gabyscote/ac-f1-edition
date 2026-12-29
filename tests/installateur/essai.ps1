# Installe AC Paddock dans un Windows neuf (faux Assetto Corsa), sans fenetre puis avec, et demarre le launcher. Lance par GitHub, pas sur un PC de joueur.
$ErrorActionPreference = 'Stop'
if (-not $env:GITHUB_ACTIONS) { throw 'Reserve aux essais automatiques : ecrit dans Documents et sur le Bureau.' }
function Verifier($ok, $quoi) { if ($ok) { Write-Host "ok   $quoi" } else { throw "ECHEC : $quoi" } }
$racine = (Resolve-Path "$PSScriptRoot\..\..").Path
$jeu = "$env:RUNNER_TEMP\jeu d'essai é\assettocorsa"
New-Item -ItemType Directory -Force "$jeu\content\cars", "$jeu\content\tracks" | Out-Null
Set-Content "$jeu\acs.exe" 'x'
$dest = Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'Assetto Corsa\F1 Launcher'
$bureau = Join-Path ([Environment]::GetFolderPath('Desktop')) 'AC Paddock.lnk'
# comme sur un PC sans Node.js : celui de GitHub est mis de cote
Get-Command node.exe -All -ErrorAction SilentlyContinue | ForEach-Object { $d = Split-Path $_.Source; $env:PATH = ($env:PATH -split ';' | Where-Object { $_.TrimEnd('\') -ne $d }) -join ';' }
if (Test-Path "$env:ProgramFiles\nodejs") { Rename-Item "$env:ProgramFiles\nodejs" 'nodejs_ecarte' }

# 1) zip extrait, sans fenetre
& cmd /c "`"$racine\INSTALLER.cmd`" /silencieux `"/jeu:$jeu`""
Verifier ($LASTEXITCODE -eq 0) 'installation sans fenetre'
Verifier (Test-Path "$dest\app\server.js") 'launcher copie'
Verifier (Test-Path "$dest\node\npm.cmd") 'Node.js fourni avec le launcher'
Verifier (Test-Path "$jeu\apps\lua\Gaby_Strategie_IA\manifest.ini") 'appli en jeu copiee'
Verifier (-not (Test-Path "$jeu\apps\lua\Gaby_Strategie_IA\voice")) 'aucune voix fournie'
Verifier (Test-Path $bureau) 'raccourci du Bureau'
Verifier ((Get-Content "$dest\data\config.json" -Raw -Encoding UTF8 | ConvertFrom-Json).acRoot -eq $jeu) 'dossier du jeu transmis'

# 2) le launcher demarre avec le vrai .bat ; pilote neutre, rien de personnel
$env:F1E_NO_BROWSER = '1'; $env:F1E_NO_STEAM = '1'; $env:F1E_NO_LAUNCH = '1'; $env:F1E_NO_VOICEFR = '1'; $env:F1E_NO_MIC = '1'
Start-Process "$dest\Lancer AC F1 Edition.bat" -WorkingDirectory $dest
$etat = $null
for ($i = 0; $i -lt 60 -and -not $etat; $i++) { Start-Sleep 1; try { $etat = Invoke-RestMethod 'http://127.0.0.1:8726/api/state' } catch { } }
if (-not $etat) { # dire pourquoi
  Get-Process node, cmd -ErrorAction SilentlyContinue | Format-Table Id, Name, Path | Out-String | Write-Host
  foreach ($u in 'ping', 'state') { try { Write-Host $u (Invoke-WebRequest "http://127.0.0.1:8726/api/$u" -UseBasicParsing -TimeoutSec 10).Content.Substring(0, 60) } catch { Write-Host $u $_.Exception.Message } }
  $p = Start-Process "$dest\node\node.exe" "`"$dest\app\server.js`"" -PassThru -NoNewWindow -RedirectStandardOutput "$env:RUNNER_TEMP\s.txt" -RedirectStandardError "$env:RUNNER_TEMP\e.txt"; Start-Sleep 15
  Get-Content "$env:RUNNER_TEMP\s.txt", "$env:RUNNER_TEMP\e.txt" | Write-Host
}
Verifier ($etat) 'le launcher repond'
Verifier ($etat.config.acRoot -eq $jeu) 'bon dossier du jeu'
Verifier ($etat.profile.name -eq 'Pilote' -and -not $etat.profile.accueil -and @($etat.profile.tokens).Count -eq 0 -and @($etat.saves).Count -eq 0) 'profil neutre, aucune partie'

# 3) par-dessus, avec la fenetre : donnees du joueur gardees
Set-Content "$dest\data\a-garder.txt" 'x'; New-Item -ItemType Directory -Force "$dest\app\ui\music" | Out-Null; Set-Content "$dest\app\ui\music\main_menu.mp3" 'x'
$photos = "$racine\photos-installateur"; New-Item -ItemType Directory -Force $photos | Out-Null
$env:ACP_PHOTOS = $photos
& cmd /c "`"$racine\INSTALLER.cmd`" `"/jeu:$jeu`""
for ($i = 0; $i -lt 120 -and -not (Test-Path "$photos\3-fin.png") -and -not (Test-Path "$photos\erreur.txt"); $i++) { Start-Sleep 1 }
if (Test-Path "$photos\erreur.txt") { throw (Get-Content "$photos\erreur.txt" -Raw) }
Verifier (Test-Path "$photos\3-fin.png") 'fenetre : les trois ecrans'
Verifier ((Test-Path "$dest\data\a-garder.txt") -and (Test-Path "$dest\app\ui\music\main_menu.mp3")) 'donnees et musiques du joueur gardees'

# 4) le fichier seul (comme telecharge depuis GitHub) va chercher la derniere version publiee
Remove-Item Env:ACP_PHOTOS
Start-Sleep 3
$seul = "$env:RUNNER_TEMP\seul"; New-Item -ItemType Directory -Force $seul | Out-Null; Copy-Item "$racine\INSTALLER.cmd" "$seul\Installer-AC-Paddock.cmd"
Remove-Item "$dest\app\version.json"
& cmd /c "`"$seul\Installer-AC-Paddock.cmd`" /silencieux `"/jeu:$jeu`""
Verifier ($LASTEXITCODE -eq 0 -and (Test-Path "$dest\app\version.json")) 'installateur seul : telecharge depuis GitHub'
exit 0
