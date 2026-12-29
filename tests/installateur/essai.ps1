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

# 4) un joueur reste en 2.0.0 : son bouton « Mettre a jour » copie la nouvelle version, qui doit demarrer ; puis le bouton d'aujourd'hui
function Demarre($app, $port) {
  $env:F1E_PORT = $port; $env:F1E_NOWINDOW = '1'; $env:F1E_AC = $jeu
  $p = Start-Process "$dest\node\node.exe" "`"$app\server.js`"" -PassThru -WindowStyle Hidden
  $v = $null; for ($i = 0; $i -lt 40 -and -not $v; $i++) { Start-Sleep 1; try { $v = Invoke-RestMethod "http://127.0.0.1:$port/api/ping" } catch { } }
  if (-not $p.HasExited) { $p.Kill() }; $env:F1E_PORT = $null
  return [bool]$v
}
$vieux = "$env:RUNNER_TEMP\vieux"; New-Item -ItemType Directory -Force $vieux | Out-Null
Invoke-WebRequest 'https://github.com/Gabyscote/ac-f1-edition/releases/download/v2.0.0/AC-F1-Edition.zip' -OutFile "$vieux.zip" -UseBasicParsing
Expand-Archive "$vieux.zip" $vieux -Force
& robocopy "$racine\app" "$vieux\app" /E /XF *.bak* /XD data __pycache__ /NFL /NDL /NJH /NJS | Out-Null
Verifier (Demarre "$vieux\app" 8741) 'mise a jour depuis la 2.0.0 : le launcher demarre'
Remove-Item -Recurse -Force "$vieux\app"; Expand-Archive "$vieux.zip" $vieux -Force
& "$dest\node\node.exe" "$racine\tests\installateur\maj.js" "$racine" "$vieux"
for ($i = 0; $i -lt 90 -and -not (Test-Path "$vieux\relance.txt"); $i++) { Start-Sleep 1 }
Get-Content "$vieux\data\_maj\maj.log" | Write-Host
Verifier ((Get-Content "$vieux\data\_maj\maj.log" -Raw) -match 'maj terminee') 'bouton Mettre a jour : installation complete'
Verifier (Demarre "$vieux\app" 8742) 'bouton Mettre a jour : le launcher demarre'

# 5) le fichier seul (comme telecharge depuis GitHub) va chercher la derniere version publiee
Remove-Item Env:ACP_PHOTOS
Start-Sleep 3
$seul = "$env:RUNNER_TEMP\seul"; New-Item -ItemType Directory -Force $seul | Out-Null; Copy-Item "$racine\INSTALLER.cmd" "$seul\Installer-AC-Paddock.cmd"
Remove-Item "$dest\app\version.json"
& cmd /c "`"$seul\Installer-AC-Paddock.cmd`" /silencieux `"/jeu:$jeu`""
Verifier ($LASTEXITCODE -eq 0 -and (Test-Path "$dest\app\version.json")) 'installateur seul : telecharge depuis GitHub'
# TEMPORAIRE
Set-Content "$env:RUNNER_TEMP\sonde.ps1" "Set-Content '$env:RUNNER_TEMP\sonde.txt' ok"
& "$dest\node\node.exe" -e "require('child_process').spawn('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-WindowStyle','Hidden','-File',process.argv[1]],{detached:true,stdio:'ignore',windowsHide:true}).unref();setTimeout(()=>process.exit(0),1500)" "$env:RUNNER_TEMP\sonde.ps1"
Start-Sleep 12; Write-Host "SONDE ancienne methode : $(Test-Path "$env:RUNNER_TEMP\sonde.txt")"
Get-ChildItem $photos -Filter *.png | ForEach-Object { $b = [Convert]::ToBase64String([IO.File]::ReadAllBytes($_.FullName)); for ($i = 0; $i -lt $b.Length; $i += 4000) { Write-Host ("PNG|" + $_.Name + "|" + $b.Substring($i, [Math]::Min(4000, $b.Length - $i))) } }
exit 0
