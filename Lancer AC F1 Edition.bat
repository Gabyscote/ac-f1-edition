@echo off
title AC Paddock
cd /d "%~dp0"
set "NODE="
if exist "%~dp0node\node.exe" set "NODE=%~dp0node\node.exe"
if defined NODE set "PATH=%~dp0node;%PATH%"
if not defined NODE for /f "delims=" %%i in ('where node 2^>nul') do if not defined NODE set "NODE=%%i"
if not defined NODE if exist "%ProgramFiles%\nodejs\node.exe" set "NODE=%ProgramFiles%\nodejs\node.exe"
if not defined NODE (
  echo Il manque un composant (Node.js). Relance l'installateur d'AC Paddock, il le remettra tout seul.
  pause
  exit /b 1
)
powershell -NoProfile -ExecutionPolicy Bypass -Command "$p=[Environment]::GetFolderPath('Desktop')+'\AC Paddock.lnk'; if(!(Test-Path $p)){ $s=(New-Object -ComObject WScript.Shell).CreateShortcut($p); $s.TargetPath='%~f0'; $s.WorkingDirectory='%~dp0'; $s.IconLocation='%~dp0app\ui\paddock.ico'; $s.WindowStyle=7; $s.Description='AC Paddock'; $s.Save() }" >nul 2>&1
start "AC Paddock - serveur" /min "%NODE%" "%~dp0app\server.js"
exit /b 0
