# Micro de l'ingenieur : ecoute une phrase en francais et l'ecrit sur la sortie standard
# usage : mic.ps1 <fichier_des_noms> <secondes> <fichier_de_sortie>
param([string]$names, [string]$secs = '7', [string]$out = '', [string]$stop = '')
$ErrorActionPreference = 'Stop'
function Emit($t) { if ($out) { [System.IO.File]::WriteAllText($out, $t, (New-Object System.Text.UTF8Encoding($false))) }; [Console]::Out.WriteLine($t) }
try {
  [Console]::OutputEncoding = [System.Text.Encoding]::UTF8
  Add-Type -AssemblyName System.Speech
  $rec = $null
  foreach ($r in [System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers()) { if ($r.Culture.Name -like 'fr*') { $rec = $r; break } }
  $lang = 'fr'
  if (-not $rec) { foreach ($r in [System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers()) { $rec = $r; $lang = $r.Culture.Name; break } }
  if (-not $rec) { Emit 'ERR|Aucun moteur de reconnaissance vocale Windows installé'; exit }
  $e = New-Object System.Speech.Recognition.SpeechRecognitionEngine($rec)
  $e.SetInputToDefaultAudioDevice()
  $nm = @()
  if ($names -and (Test-Path -LiteralPath $names)) { $nm = @(Get-Content -LiteralPath $names -Encoding UTF8 | Where-Object { $_.Trim() }) }
  $cmds = @('position', 'ma position', 'écart', 'écarts', 'les écarts', 'pneus', 'état des pneus', 'les pneus', 'essence', 'carburant', 'le carburant',
    'coéquipier', 'mon coéquipier', 'où est mon coéquipier', 'météo', 'la météo', 'répète', 'répète le message', 'radio check', 'check radio',
    'je rentre au stand', 'on rentre', 'qui est devant', 'qui est derrière', 'qui est en tête', 'le premier', 'meilleur tour', 'le meilleur tour', 'où suis-je', 'combien de tours', 'tours restants', 'il reste combien de tours', 'le plan', 'quel est le plan', 'la stratégie')
  $c = New-Object System.Speech.Recognition.Choices
  foreach ($x in $cmds) { $c.Add($x) }
  $g1 = New-Object System.Speech.Recognition.Grammar((New-Object System.Speech.Recognition.GrammarBuilder($c)))
  $e.LoadGrammar($g1)
  if ($nm.Count -gt 0) {
    $lead = New-Object System.Speech.Recognition.Choices
    foreach ($x in @('où est', 'où se trouve', 'où est passé', 'écart avec', 'l''écart avec', 'position de', 'la position de', 'dis moi où est', 'et', 'comment va', 'rythme de', 'le rythme de', 'chrono de', 'temps de')) { $lead.Add($x) }
    $who = New-Object System.Speech.Recognition.Choices
    foreach ($x in $nm) { $who.Add($x) }
    $gb = New-Object System.Speech.Recognition.GrammarBuilder
    $gb.Append($lead)
    $gb.Append($who)
    $e.LoadGrammar((New-Object System.Speech.Recognition.Grammar($gb)))
  }
  # dictee libre : pour les phrases qui ne sont pas dans la liste (l'IA de l'ingenieur les comprend)
  try { $dg = New-Object System.Speech.Recognition.DictationGrammar; $dg.Weight = 0.35; $e.LoadGrammar($dg) } catch { }
  if ($stop -and $stop -ne 'none') {
    # mode bouton : un appui ouvre la radio, un second appui la ferme (fichier d'arret) ; segments mis bout a bout
    $parts = @(); $t0 = Get-Date
    while (-not (Test-Path -LiteralPath $stop) -and ((Get-Date) - $t0).TotalSeconds -lt 30) {
      $r = $e.Recognize([TimeSpan]::FromSeconds(1))
      if ($r -and $r.Confidence -ge 0.25) { $parts += $r.Text }
    }
    $r = $e.Recognize([TimeSpan]::FromMilliseconds(900))
    if ($r -and $r.Confidence -ge 0.25) { $parts += $r.Text }
    $txt = ($parts -join ' ').Trim()
    if ($txt) { Emit ('HEARD|' + $txt) } else { Emit 'NONE|' }
  } else {
  
  $res = $e.Recognize([TimeSpan]::FromSeconds([int]$secs))
  if ($res -and $res.Confidence -ge 0.25) { Emit ('HEARD|' + $res.Text) } else { Emit 'NONE|' }
  }
} catch {
  Emit ('ERR|' + $_.Exception.Message)
}
