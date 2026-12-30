# Morceau en cours annonce par Windows (Spotify, Apple Music, navigateur...). Lance et garde ouvert par lecteur.js.
# Lu ici et pas dans le jeu : ac.currentlyPlaying y bloque l'image 30 a 70 ms a chaque morceau.
# sortie : une ligne JSON a chaque changement ; pochette reduite et rangee dans le dossier recu en argument
param([string]$dossier)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
try { (Get-Process -Id $PID).PriorityClass = 'BelowNormal' } catch { }
Add-Type -AssemblyName System.Runtime.WindowsRuntime, System.Drawing
$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime]
$enTache = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' } | Select-Object -First 1
$enFlux = [System.IO.WindowsRuntimeStreamExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsStreamForRead' -and $_.GetParameters().Count -eq 1 } | Select-Object -First 1
function Attendre($op, $type) { $t = $enTache.MakeGenericMethod($type).Invoke($null, @($op)); if (-not $t.Wait(2000)) { throw 'trop long' }; $t.Result }
function Pochette($ref) {
  if ($null -eq $ref) { return '' }
  $s = Attendre ($ref.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
  $m = New-Object System.IO.MemoryStream
  $f = $enFlux.Invoke($null, @($s)); $f.CopyTo($m); $f.Dispose()
  if ($m.Length -eq 0) { return '' }
  $h = [BitConverter]::ToString([System.Security.Cryptography.MD5]::Create().ComputeHash($m.ToArray())).Replace('-', '')
  $chemin = Join-Path $dossier ($h + '.png')
  if (-not (Test-Path -LiteralPath $chemin)) {
    $m.Position = 0
    $i = [System.Drawing.Image]::FromStream($m); $c = [Math]::Min($i.Width, $i.Height)
    $b = New-Object System.Drawing.Bitmap 128, 128; $g = [System.Drawing.Graphics]::FromImage($b); $g.InterpolationMode = 'HighQualityBicubic'
    $g.DrawImage($i, (New-Object System.Drawing.Rectangle 0, 0, 128, 128), (New-Object System.Drawing.Rectangle ([int](($i.Width - $c) / 2)), ([int](($i.Height - $c) / 2)), $c, $c), [System.Drawing.GraphicsUnit]::Pixel)
    $b.Save($chemin, [System.Drawing.Imaging.ImageFormat]::Png); $g.Dispose(); $b.Dispose(); $i.Dispose()
  }
  $chemin
}
$gestion = Attendre ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
$typeInfos = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties, Windows.Media.Control, ContentType = WindowsRuntime]
$avant = ''; $dit = $null; $cle = ''; $image = ''; $relire = @(); $album = ''; $vieille = ''; $debut = -1; $h = [Diagnostics.Stopwatch]::StartNew()
while ($true) {
  $o = @{ titre = '' }
  try {
    # la musique du launcher lui-meme (fenetre Edge ou Chrome sur 127.0.0.1) ne compte pas
    $tous = @($gestion.GetSessions()) | Where-Object { $_.SourceAppUserModelId -notmatch '127\.0\.0\.1' }
    $s = $gestion.GetCurrentSession()
    if ($s -and $s.SourceAppUserModelId -match '127\.0\.0\.1') { $s = $tous | Select-Object -First 1 }
    if ($null -eq $s -or $s.GetPlaybackInfo().PlaybackStatus -ne 'Playing') { $j = $tous | Where-Object { $_.GetPlaybackInfo().PlaybackStatus -eq 'Playing' } | Select-Object -First 1; if ($j) { $s = $j } }
    if ($s) {
      $p = Attendre ($s.TryGetMediaPropertiesAsync()) $typeInfos
      if ($p.Title) {
        $on = $s.GetPlaybackInfo().PlaybackStatus -eq 'Playing'
        $t = $s.GetTimelineProperties(); $duree = ($t.EndTime - $t.StartTime).TotalSeconds; $pos = -1
        if ($duree -gt 0) { $pos = $t.Position.TotalSeconds; $age = ([DateTimeOffset]::Now - $t.LastUpdatedTime).TotalSeconds; if ($on -and $age -gt 0 -and $age -lt 36000) { $pos = [Math]::Min($duree, $pos + $age) } }
        $k = $p.Title + "`n" + $p.Artist
        if ($k -ne $cle) { $relire = @(0, 0.6, 1.5, 3) | ForEach-Object { $h.Elapsed.TotalSeconds + $_ }; $cle = $k; $vieille = ''; if ($p.AlbumTitle -ne $album) { $vieille = $image }; $album = $p.AlbumTitle } # la pochette arrive souvent apres le titre
        if ($relire.Count -and $h.Elapsed.TotalSeconds -ge $relire[0]) { $relire = @($relire | Select-Object -Skip 1); try { $image = Pochette $p.Thumbnail } catch { $image = '' }; if ($image -eq $vieille -and $relire.Count -gt 1) { $image = '' } } # autre album, meme image : celle du morceau d'avant
        $o = @{ titre = [string]$p.Title; artiste = [string]$p.Artist; joue = $on; pos = [Math]::Round($pos, 1); duree = [Math]::Round($duree, 1); source = [string]$s.SourceAppUserModelId; image = $image }
      }
    }
  } catch { $o = $null } # appli en train de se fermer : on garde ce qu'on avait
  if ($null -ne $o) {
    # dit quand rien ne bouge entre deux lectures : jamais le nouveau titre avec l'ancien artiste
    $id = "$($o.titre)`n$($o.artiste)`n$($o.joue)`n$($o.duree)`n$($o.source)`n$($o.image)"
    $zero = 0; if ($o.pos -ge 0 -and $o.joue) { $zero = $h.Elapsed.TotalSeconds - $o.pos }
    if ($id -eq $avant -and ($id -ne $dit -or [Math]::Abs($zero - $debut) -gt 2)) { $dit = $id; $debut = $zero; [Console]::Out.WriteLine((ConvertTo-Json -Compress $o)); [Console]::Out.Flush() }
    $avant = $id
  }
  Start-Sleep -Milliseconds 150
}
