@echo off
title Assetto Corsa F1 Edition
cd /d "%~dp0"
set "NODE="
for /f "delims=" %%i in ('where node 2^>nul') do if not defined NODE set "NODE=%%i"
if not defined NODE if exist "%ProgramFiles%\nodejs\node.exe" set "NODE=%ProgramFiles%\nodejs\node.exe"
if not defined NODE (
  echo Node.js est introuvable. Installe-le depuis https://nodejs.org puis relance ce fichier.
  pause
  exit /b 1
)
powershell -NoProfile -ExecutionPolicy Bypass -Command "$p=[Environment]::GetFolderPath('Desktop')+'\AC F1 Edition.lnk'; if(!(Test-Path $p)){ $s=(New-Object -ComObject WScript.Shell).CreateShortcut($p); $s.TargetPath='%~f0'; $s.WorkingDirectory='%~dp0'; $s.IconLocation='%~dp0app\ui\f1e.ico'; $s.WindowStyle=7; $s.Description='Assetto Corsa F1 Edition'; $s.Save() }" >nul 2>&1
start "AC F1 Edition - serveur" /min "%NODE%" "%~dp0app\server.js"
exit /b 0
