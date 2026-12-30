@echo off
title Installation d'AC Paddock
rem Tout l'installateur est dans ce fichier : la suite (apres la ligne #PS#) est lue par PowerShell.
rem Options : /silencieux (sans fenetre), /source:DOSSIER (dossier qui contient app), /jeu:DOSSIER (Assetto Corsa)
set "ACP_FICHIER=%~f0"
set "ACP_OPTIONS=%*"
set "ACP_LIRE=$e=[Text.Encoding]::UTF8; $t=[IO.File]::ReadAllText($env:ACP_FICHIER,$e); & ([ScriptBlock]::Create($t.Substring($t.LastIndexOf('#PS#'))))"
echo %* | find /i "/silencieux" >nul && goto silencieux
echo.
echo   L'installation d'AC Paddock s'ouvre dans une fenetre...
start "" powershell -NoProfile -STA -ExecutionPolicy Bypass -WindowStyle Hidden -Command "%ACP_LIRE%"
exit /b 0
:silencieux
powershell -NoProfile -STA -ExecutionPolicy Bypass -Command "%ACP_LIRE%"
exit /b %ERRORLEVEL%

#PS#
# AC Paddock : installe ou met a jour le launcher, l'appli en jeu et Node.js, sans droits d'administrateur.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$DEPOT = 'Gabyscote/ac-f1-edition'
$options = [string]$env:ACP_OPTIONS
function Option($nom) { if ($options -match ('(?i)"?/' + $nom + ':(?:"([^"]+)"|([^"/][^"]*?))"?(?=\s+"?/|\s*$)')) { return ($matches[1], $matches[2] | Where-Object { $_ } | Select-Object -First 1) } }
$silencieux = $options -match '(?i)/silencieux'
$script:fen = $null

# ------------------------------------------------------------------ ce qu'il y a sur ce PC
function Est-Jeu($p) { return [bool]($p -and (Test-Path -LiteralPath (Join-Path $p 'content\cars')) -and (Test-Path -LiteralPath (Join-Path $p 'acs.exe'))) }
function Trouver-Jeu {
  $c = @((Option 'jeu'))
  try {
    $steam = ((Get-ItemProperty 'HKCU:\Software\Valve\Steam').SteamPath) -replace '/', '\'
    $c += Join-Path $steam 'steamapps\common\assettocorsa'
    $vdf = Join-Path $steam 'steamapps\libraryfolders.vdf'
    foreach ($m in [regex]::Matches([IO.File]::ReadAllText($vdf), '"path"\s+"([^"]+)"')) { $c += ($m.Groups[1].Value -replace '\\\\', '\') + '\steamapps\common\assettocorsa' }
  } catch { }
  $c += "${env:ProgramFiles(x86)}\Steam\steamapps\common\assettocorsa"
  foreach ($p in $c) { if (Est-Jeu $p) { return $p } }
  return $null
}
function Trouver-CM {
  foreach ($k in 'HKCU:\Software\Classes\acmanager\shell\open\command', 'HKLM:\Software\Classes\acmanager\shell\open\command') {
    try { $v = (Get-ItemProperty -LiteralPath $k).'(default)'; if ($v -match '^"([^"]+\.exe)"' -and (Test-Path -LiteralPath $matches[1])) { return $matches[1] } } catch { }
  }
  return $null
}
function Node-Present {
  if (Test-Path -LiteralPath (Join-Path $dest 'node\node.exe')) { return $true }
  $n = (Get-Command node.exe -ErrorAction SilentlyContinue | Select-Object -First 1).Source
  if (-not $n) { $n = Join-Path $env:ProgramFiles 'nodejs\node.exe' }
  if (-not (Test-Path -LiteralPath $n)) { return $false }
  try { $v = & $n --version; return ([int](($v -replace '^v', '') -split '\.')[0] -ge 20) } catch { return $false }
}
$docs = Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'Assetto Corsa'
$dest = Join-Path $docs 'F1 Launcher'
$script:jeu = Trouver-Jeu
$script:cm = Trouver-CM
$dejaLa = Test-Path -LiteralPath (Join-Path $dest 'app\server.js')

# ------------------------------------------------------------------ outils
function Respirer { # la fenetre reste vivante pendant le travail
  if (-not $script:fen) { return }
  $f = New-Object Windows.Threading.DispatcherFrame
  [void]$script:fen.Dispatcher.BeginInvoke([Windows.Threading.DispatcherPriority]::Background, [Action] { $f.Continue = $false }.GetNewClosure())
  [Windows.Threading.Dispatcher]::PushFrame($f)
}
function Etape($pct, $texte) {
  if ($script:fen) { $barre.Value = $pct; $etape.Text = $texte; Respirer } else { Write-Host (' [{0,3} %] {1}' -f [int]$pct, $texte) }
}
function Telecharger($url, $fichier, $de, $a, $texte) {
  $wc = New-Object Net.WebClient
  $wc.Headers['User-Agent'] = 'AC-Paddock-Installer'
  $tache = $wc.DownloadFileTaskAsync($url, $fichier)
  $total = 0L; $vu = [DateTime]::Now; $avant = 0L
  while (-not $tache.IsCompleted) {
    if (-not $total -and $wc.ResponseHeaders) { [void][long]::TryParse([string]$wc.ResponseHeaders['Content-Length'], [ref]$total) }
    $n = 0L; try { $n = (New-Object IO.FileInfo $fichier).Length } catch { }
    if ($n -ne $avant) { $avant = $n; $vu = [DateTime]::Now } elseif (([DateTime]::Now - $vu).TotalSeconds -gt 60) { $wc.CancelAsync(); throw 'Le téléchargement ne répond plus. Vérifie ta connexion Internet, puis réessaie.' }
    if ($script:fen -and $total) { Etape ($de + ($a - $de) * $n / $total) ('{0} ({1:N0} sur {2:N0} Mo)' -f $texte, ($n / 1MB), ($total / 1MB)) } else { Respirer }
    Start-Sleep -Milliseconds 80
  }
  if ($tache.IsFaulted) { throw ('Téléchargement impossible : ' + $tache.Exception.GetBaseException().Message) }
}
function Extraire($zip, $vers) {
  if (Test-Path -LiteralPath $vers) { Remove-Item -Recurse -Force -LiteralPath $vers }
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  [IO.Compression.ZipFile]::ExtractToDirectory($zip, $vers)
}
function Copier($de, $vers, $exclus) { # /E sans /PURGE : rien de ce que le joueur a ajoute n'est efface
  $p = Start-Process robocopy -ArgumentList (@("`"$de`"", "`"$vers`"", '/E', '/R:2', '/W:1', '/NFL', '/NDL', '/NJH', '/NJS') + $exclus) -WindowStyle Hidden -PassThru
  [void]$p.Handle
  while (-not $p.HasExited) { Respirer; Start-Sleep -Milliseconds 60 }
  if ($p.ExitCode -ge 8) { throw "La copie vers « $vers » a échoué. Vérifie la place libre et ton antivirus, puis réessaie." }
}

# ------------------------------------------------------------------ installation
function Installer {
  if (Get-Process -Name acs, AssettoCorsa -ErrorAction SilentlyContinue) { throw 'Assetto Corsa est ouvert. Ferme le jeu, puis réessaie.' }
  $tmp = Join-Path ([IO.Path]::GetTempPath()) ('ac-paddock-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
  New-Item -ItemType Directory -Force -Path $tmp | Out-Null
  try {
    # 1) les fichiers d'AC Paddock : a cote de ce programme (zip extrait), sinon la derniere version sur GitHub
    $src = Option 'source'
    if (-not $src) { $src = Split-Path -Parent $env:ACP_FICHIER }
    if (-not (Test-Path -LiteralPath (Join-Path $src 'app\server.js'))) {
      Etape 2 'Téléchargement d''AC Paddock'
      Telecharger "https://github.com/$DEPOT/releases/latest/download/AC-F1-Edition.zip" (Join-Path $tmp 'jeu.zip') 2 40 'Téléchargement d''AC Paddock'
      Etape 41 'Ouverture de l''archive'
      Extraire (Join-Path $tmp 'jeu.zip') (Join-Path $tmp 'jeu')
      $src = Join-Path $tmp 'jeu'
      if (-not (Test-Path -LiteralPath (Join-Path $src 'app\server.js'))) { throw 'Le fichier téléchargé est incomplet. Réessaie dans un instant.' }
    }
    # 2) Node.js, garde dans le dossier du launcher (rien n'est installe dans Windows)
    if (-not (Node-Present)) {
      Etape 45 'Téléchargement de Node.js, le moteur du launcher'
      $base = 'https://nodejs.org/dist/latest-v24.x/'
      $sommes = Join-Path $tmp 'sommes.txt'
      Telecharger ($base + 'SHASUMS256.txt') $sommes 45 46 'Téléchargement de Node.js'
      if ([IO.File]::ReadAllText($sommes) -notmatch '(?m)^([0-9a-f]{64})\s+(node-v[\d.]+-win-x64\.zip)\s*$') { throw 'Node.js est introuvable sur nodejs.org. Réessaie plus tard.' }
      $attendu, $nom = $matches[1], $matches[2]
      Telecharger ($base + $nom) (Join-Path $tmp 'node.zip') 46 70 'Téléchargement de Node.js'
      if ((Get-FileHash -LiteralPath (Join-Path $tmp 'node.zip') -Algorithm SHA256).Hash -ne $attendu) { throw 'Le fichier Node.js reçu est abîmé. Réessaie.' }
      Etape 71 'Mise en place de Node.js'
      Extraire (Join-Path $tmp 'node.zip') (Join-Path $tmp 'node')
      Copier (Join-Path $tmp ('node\' + ($nom -replace '\.zip$', ''))) (Join-Path $dest 'node') @()
    }
    # 3) le launcher ; ouvert, il est d'abord ferme
    Etape 80 'Installation du launcher'
    if ($dejaLa) { try { Invoke-WebRequest 'http://127.0.0.1:8726/api/quit' -Method Post -Body '{}' -ContentType 'application/json' -UseBasicParsing -TimeoutSec 3 | Out-Null; Start-Sleep 1 } catch { } }
    New-Item -ItemType Directory -Force -Path (Join-Path $dest 'data') | Out-Null
    Copier (Join-Path $src 'app') (Join-Path $dest 'app') @('/XD', ('"' + (Join-Path $src 'app\data') + '"'), '__pycache__')
    Copy-Item -LiteralPath (Join-Path $src 'Lancer AC F1 Edition.bat') -Destination $dest -Force
    # dossier du jeu choisi ici : le launcher le retrouve au premier demarrage
    $cfg = Join-Path $dest 'data\config.json'
    if (-not (Test-Path -LiteralPath $cfg)) { [IO.File]::WriteAllText($cfg, (@{ acRoot = $script:jeu; docsAc = $docs } | ConvertTo-Json)) }
    # 4) l'appli en jeu
    Etape 92 'Installation de l''appli dans Assetto Corsa'
    Copier (Join-Path $src 'lua\Gaby_Strategie_IA') (Join-Path $script:jeu 'apps\lua\Gaby_Strategie_IA') @('/XD', 'data')
    # 5) raccourci du Bureau
    Etape 97 'Création du raccourci'
    $bat = Join-Path $dest 'Lancer AC F1 Edition.bat'
    $s = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path ([Environment]::GetFolderPath('Desktop')) 'AC Paddock.lnk'))
    $s.TargetPath = $bat; $s.WorkingDirectory = $dest; $s.IconLocation = (Join-Path $dest 'app\ui\paddock.ico') + ',0'; $s.WindowStyle = 7; $s.Description = 'AC Paddock'; $s.Save()
    Etape 100 'Terminé'
  } finally { Remove-Item -Recurse -Force -LiteralPath $tmp -ErrorAction SilentlyContinue }
}
function Ouvrir-Launcher { Start-Process -FilePath (Join-Path $dest 'Lancer AC F1 Edition.bat') -WorkingDirectory $dest -WindowStyle Minimized }

if ($silencieux) {
  try {
    if (-not $script:jeu) { throw 'Assetto Corsa est introuvable (option /jeu:DOSSIER).' }
    Installer
    Write-Host " AC Paddock est installé dans $dest"
    exit 0
  } catch { Write-Host (' ERREUR : ' + $_.Exception.Message); exit 1 }
}

# ------------------------------------------------------------------ fenetre
try {
Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase, System.Windows.Forms
[xml]$xaml = @'
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
  Title="Installation d'AC Paddock" Width="720" Height="560" ResizeMode="CanMinimize" WindowStartupLocation="CenterScreen" Background="#0B0C10" Foreground="#F2F2F5" FontFamily="Segoe UI" FontSize="15">
  <Window.Resources>
    <Style TargetType="Button">
      <Setter Property="Foreground" Value="White"/><Setter Property="Background" Value="#262932"/><Setter Property="Padding" Value="22,11"/><Setter Property="FontWeight" Value="SemiBold"/><Setter Property="Cursor" Value="Hand"/>
      <Setter Property="Template"><Setter.Value><ControlTemplate TargetType="Button">
        <Border x:Name="b" Background="{TemplateBinding Background}" Padding="{TemplateBinding Padding}" BorderBrush="Transparent" BorderThickness="2"><ContentPresenter HorizontalAlignment="Center" VerticalAlignment="Center"/></Border>
        <ControlTemplate.Triggers>
          <Trigger Property="IsMouseOver" Value="True"><Setter TargetName="b" Property="Opacity" Value="0.85"/></Trigger>
          <Trigger Property="IsKeyboardFocused" Value="True"><Setter TargetName="b" Property="BorderBrush" Value="White"/></Trigger>
          <Trigger Property="IsEnabled" Value="False"><Setter TargetName="b" Property="Opacity" Value="0.35"/></Trigger>
        </ControlTemplate.Triggers></ControlTemplate></Setter.Value></Setter>
    </Style>
    <Style x:Key="t" TargetType="TextBlock"><Setter Property="FontSize" Value="30"/><Setter Property="FontWeight" Value="Bold"/><Setter Property="TextWrapping" Value="Wrap"/></Style>
    <Style x:Key="p" TargetType="TextBlock"><Setter Property="Foreground" Value="#B4B8C4"/><Setter Property="TextWrapping" Value="Wrap"/><Setter Property="Margin" Value="0,8,0,0"/><Setter Property="LineHeight" Value="22"/></Style>
  </Window.Resources>
  <DockPanel>
    <Border DockPanel.Dock="Top" Height="5" Background="#E10600"/>
    <Border DockPanel.Dock="Bottom" Background="#12141A" Padding="32,16">
      <DockPanel>
        <Button x:Name="suite" DockPanel.Dock="Right" Background="#E10600" IsDefault="True">Installer</Button>
        <TextBlock x:Name="pied" Foreground="#8A8F9D" FontSize="13" VerticalAlignment="Center" TextWrapping="Wrap" Margin="0,0,20,0"/>
      </DockPanel>
    </Border>
    <Grid Margin="32,26,32,20">
      <StackPanel x:Name="p1">
        <TextBlock x:Name="titre" Style="{StaticResource t}">Installer AC Paddock</TextBlock>
        <TextBlock x:Name="intro" Style="{StaticResource p}"/>
        <StackPanel x:Name="liste" Margin="0,18,0,0"/>
      </StackPanel>
      <StackPanel x:Name="p2" Visibility="Collapsed" VerticalAlignment="Center">
        <TextBlock Style="{StaticResource t}">Installation en cours</TextBlock>
        <TextBlock x:Name="etape" Style="{StaticResource p}" Margin="0,12,0,14"/>
        <ProgressBar x:Name="barre" Height="8" Maximum="100" Foreground="#E10600" Background="#262932" BorderThickness="0"/>
        <TextBlock Style="{StaticResource p}" FontSize="13" Margin="0,16,0,0">Tu peux continuer à utiliser ton PC. N'ouvre pas Assetto Corsa pour l'instant.</TextBlock>
      </StackPanel>
      <StackPanel x:Name="p3" Visibility="Collapsed">
        <TextBlock x:Name="fin" Style="{StaticResource t}"/>
        <TextBlock x:Name="finTexte" Style="{StaticResource p}"/>
        <StackPanel x:Name="reste" Margin="0,18,0,0"/>
      </StackPanel>
    </Grid>
  </DockPanel>
</Window>
'@
$fen = [Windows.Markup.XamlReader]::Load((New-Object Xml.XmlNodeReader $xaml))
$script:fen = $fen
foreach ($n in 'suite', 'pied', 'titre', 'intro', 'liste', 'etape', 'barre', 'fin', 'finTexte', 'reste', 'p1', 'p2', 'p3') { Set-Variable -Name $n -Value $fen.FindName($n) }

function Ligne($panneau, $ok, $nom, $detail, $bouton, $action) {
  $d = New-Object Windows.Controls.DockPanel; $d.Margin = '0,0,0,14'
  $r = New-Object Windows.Controls.TextBlock; $r.Width = 30; $r.FontSize = 18; $r.FontWeight = 'Bold'
  $r.Text = $(if ($ok) { [string][char]0x2713 } else { '!' }); $r.Foreground = $(if ($ok) { '#3DDC84' } else { '#FFB020' })
  [Windows.Controls.DockPanel]::SetDock($r, 'Left'); [void]$d.Children.Add($r)
  if ($bouton) {
    $b = New-Object Windows.Controls.Button; $b.Content = $bouton; $b.Padding = '14,7'; $b.FontSize = 13; $b.VerticalAlignment = 'Center'; $b.Add_Click($action)
    [Windows.Controls.DockPanel]::SetDock($b, 'Right'); [void]$d.Children.Add($b)
  }
  $s = New-Object Windows.Controls.StackPanel; $s.Margin = '0,0,16,0'
  $t = New-Object Windows.Controls.TextBlock; $t.Text = $nom; $t.FontWeight = 'SemiBold'; [void]$s.Children.Add($t)
  $x = New-Object Windows.Controls.TextBlock; $x.Text = $detail; $x.Foreground = '#8A8F9D'; $x.FontSize = 13; $x.TextWrapping = 'Wrap'; [void]$s.Children.Add($x)
  [void]$d.Children.Add($s); [void]$panneau.Children.Add($d)
}
function Choisir-Jeu {
  $f = New-Object Windows.Forms.FolderBrowserDialog
  $f.Description = 'Choisis le dossier « assettocorsa » (dans Steam : clic droit sur le jeu, Gérer, Parcourir les fichiers locaux)'
  if ($f.ShowDialog() -ne 'OK') { return }
  if (Est-Jeu $f.SelectedPath) { $script:jeu = $f.SelectedPath; Accueil }
  else { [void][Windows.MessageBox]::Show("Ce dossier n'est pas celui d'Assetto Corsa : il doit contenir « acs.exe » et « content ».", 'AC Paddock', 'OK', 'Warning') }
}
function Lien($url) { return { Start-Process $url }.GetNewClosure() }
function Accueil {
  $liste.Children.Clear()
  $csp = $script:jeu -and (Test-Path -LiteralPath (Join-Path $script:jeu 'dwrite.dll')) -and (Test-Path -LiteralPath (Join-Path $script:jeu 'extension'))
  if ($script:jeu) { Ligne $liste $true 'Assetto Corsa' $script:jeu 'Changer' { Choisir-Jeu } }
  else { Ligne $liste $false 'Assetto Corsa introuvable' 'Installe-le depuis Steam et lance-le une fois, ou montre-moi son dossier.' 'Choisir le dossier' { Choisir-Jeu } }
  if ($script:cm) { Ligne $liste $true 'Content Manager' 'Déjà installé.' } else { Ligne $liste $false 'Content Manager' 'Gratuit. Il sert à ajouter des voitures et des circuits. Tu peux aussi l''installer après.' 'Télécharger' (Lien 'https://acstuff.club/app/') }
  if ($csp) { Ligne $liste $true 'Custom Shaders Patch' 'Déjà installé.' } else { Ligne $liste $false 'Custom Shaders Patch' 'Gratuit. Indispensable en course (pluie, nuit, ingénieur). Tu peux aussi l''installer après.' 'Télécharger' (Lien 'https://acstuff.club/patch/') }
  if (Node-Present) { Ligne $liste $true 'Node.js' 'Déjà là.' } else { Ligne $liste $true 'Node.js' 'Le moteur du launcher : je m''en occupe.' }
  $suite.IsEnabled = [bool]$script:jeu
}
if ($dejaLa) { $titre.Text = 'Mettre à jour AC Paddock'; $intro.Text = 'AC Paddock est déjà installé ici. Tes parties, tes réglages et tes musiques sont gardés.'; $suite.Content = 'Mettre à jour' }
else { $intro.Text = 'Je vérifie ton PC, puis j''installe tout. Aucune connaissance n''est nécessaire.' }
$pied.Text = "Dossier : $dest"
Accueil

$script:etat = 'accueil'
function Fini($erreur) {
  $p2.Visibility = 'Collapsed'; $p3.Visibility = 'Visible'; $reste.Children.Clear(); $suite.Visibility = 'Visible'
  if ($erreur) {
    $script:etat = 'erreur'; $fin.Text = 'L''installation n''a pas abouti'; $finTexte.Text = $erreur; $suite.Content = 'Réessayer'
    $pied.Text = 'Rien n''est perdu : tu peux recommencer autant de fois que tu veux.'
    return
  }
  $script:etat = 'fini'; $fin.Text = 'AC Paddock est prêt'; $suite.Content = 'Ouvrir AC Paddock'
  $finTexte.Text = 'Un raccourci « AC Paddock » est sur ton Bureau. Au premier démarrage, il te demande ton nom et ton numéro, puis te montre les voitures et circuits à ajouter.'
  $pied.Text = 'Les prochaines versions s''installent depuis le launcher, avec le bouton « Mettre à jour ».'
  if (-not $script:cm) { Ligne $reste $false 'Content Manager' 'À installer pour ajouter des voitures et des circuits.' 'Télécharger' (Lien 'https://acstuff.club/app/') }
  if (-not (Test-Path -LiteralPath (Join-Path $script:jeu 'dwrite.dll'))) { Ligne $reste $false 'Custom Shaders Patch' 'À installer avant ta première course.' 'Télécharger' (Lien 'https://acstuff.club/patch/') }
}
$suite.Add_Click({
  if ($script:etat -eq 'fini') { Ouvrir-Launcher; $fen.Close(); return }
  $script:etat = 'travail'; $p1.Visibility = 'Collapsed'; $p3.Visibility = 'Collapsed'; $p2.Visibility = 'Visible'; $suite.Visibility = 'Collapsed'; $pied.Text = ''
  $err = $null
  try { Installer } catch { $err = $_.Exception.Message }
  Fini $err
})
$fen.Add_Closing({ if ($script:etat -eq 'travail') { $_.Cancel = $true } }) # pas d'installation a moitie faite

# essais automatiques : photos des ecrans, dans le dossier donne
$photos = $env:ACP_PHOTOS
if ($photos) {
  $prendre = {
    param($nom)
    Respirer; $fen.UpdateLayout()
    $c = $fen.Content
    $r = New-Object Windows.Media.Imaging.RenderTargetBitmap ([int]($c.ActualWidth * 2)), ([int]($c.ActualHeight * 2)), 192, 192, ([Windows.Media.PixelFormats]::Pbgra32)
    $fond = New-Object Windows.Media.DrawingVisual; $dc = $fond.RenderOpen()
    $dc.DrawRectangle($fen.Background, $null, (New-Object Windows.Rect 0, 0, $c.ActualWidth, $c.ActualHeight)); $dc.Close()
    $r.Render($fond); $r.Render($c)
    $e = New-Object Windows.Media.Imaging.PngBitmapEncoder; $e.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($r))
    $s = [IO.File]::Create((Join-Path $photos "$nom.png")); $e.Save($s); $s.Close()
  }
  $fen.Add_ContentRendered({
    & $prendre '1-accueil'
    $p1.Visibility = 'Collapsed'; $p2.Visibility = 'Visible'; $suite.Visibility = 'Collapsed'; Etape 32 'Téléchargement d''AC Paddock (12 sur 17 Mo)'; & $prendre '2-installation'
    $suite.Visibility = 'Visible'; $p2.Visibility = 'Collapsed'; $p1.Visibility = 'Visible'
    $suite.RaiseEvent((New-Object Windows.RoutedEventArgs ([Windows.Controls.Button]::ClickEvent)))
    & $prendre '3-fin'
    $fen.Close()
  })
}
[void]$fen.ShowDialog()
} catch {
  Add-Type -AssemblyName System.Windows.Forms
  if ($env:ACP_PHOTOS) { [IO.File]::WriteAllText((Join-Path $env:ACP_PHOTOS 'erreur.txt'), ($_ | Out-String) + $_.ScriptStackTrace); exit 1 }
  [void][Windows.Forms.MessageBox]::Show("L'installateur n'a pas pu s'ouvrir : " + $_.Exception.Message, 'AC Paddock')
}
