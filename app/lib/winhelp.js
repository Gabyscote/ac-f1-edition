'use strict';
// Aides Windows : volant pret ? / passer Assetto Corsa au premier plan pendant la course
const fs = require('fs');
const path = require('path');
const os = require('os');
const cp = require('child_process');
const IS_WIN = process.platform === 'win32';

function psFile(name, body) {
  const f = path.join(os.tmpdir(), 'f1e_' + name + '.ps1');
  fs.writeFileSync(f, '﻿' + body, 'utf8');
  return f;
}

// ---------- Volant : est-il dans le bon mode ? ----------
// controls.ini garde le volant attendu ([CONTROLLERS] PGUIDn = PID + VID). Au demarrage du PC, le T300 se presente d'abord
// en « Thrustmaster FFB Wheel » (mode de demarrage) puis bascule dans son vrai mode : si AC se lance avant, pas de retour
// de force (CreateEffect failed) et la direction part a fond au moindre mouvement.
function expectedWheel(docsAc) {
  try {
    const txt = fs.readFileSync(path.join(docsAc, 'cfg', 'controls.ini'), 'utf8');
    const sect = (name) => { const m = txt.match(new RegExp('\\[' + name + '\\]([\\s\\S]*?)(?=\\r?\\n\\[|$)')); return m ? m[1] : ''; };
    const joy = +((sect('STEER').match(/^JOY=(-?\d+)/m) || [])[1]);
    if (!(joy >= 0)) return null;
    const ctl = sect('CONTROLLERS');
    const name = (ctl.match(new RegExp('^CON' + joy + '=(.*)$', 'm')) || [])[1];
    const pg = (ctl.match(new RegExp('^PGUID' + joy + '=([0-9A-Fa-f]{8})', 'm')) || [])[1];
    if (!pg) return null;
    return { name: (name || '').trim(), pid: pg.slice(0, 4).toUpperCase(), vid: pg.slice(4, 8).toUpperCase() };
  } catch (e) { return null; }
}

function wheelStatus(docsAc, cb) {
  const exp = expectedWheel(docsAc);
  if (!IS_WIN || !exp) return cb({ ok: true, checked: false, expected: exp });
  const f = psFile('wheel', [
    "$ErrorActionPreference = 'SilentlyContinue'",
    "Get-PnpDevice -PresentOnly | Where-Object { $_.InstanceId -match 'VID_" + exp.vid + "' } | ForEach-Object { $_.InstanceId + '|' + $_.FriendlyName }",
  ].join('\r\n'));
  cp.execFile('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', f], { windowsHide: true, timeout: 15000 }, (err, out) => {
    if (err && !out) return cb({ ok: true, checked: false, expected: exp });
    const lines = String(out || '').split(/\r?\n/).filter(Boolean);
    const pids = [...new Set(lines.map(l => ((l.match(/PID_([0-9A-F]{4})/i) || [])[1] || '').toUpperCase()).filter(Boolean))];
    const names = [...new Set(lines.map(l => l.split('|')[1]).filter(Boolean))];
    const ok = pids.includes(exp.pid);
    cb({ ok, checked: true, expected: exp, present: pids, names, connected: pids.length > 0 });
  });
}

// ---------- Premier plan : AC passe devant le launcher, le launcher revient a la fin ----------
const FOCUS_CS = `
using System; using System.Text; using System.Collections.Generic; using System.Runtime.InteropServices;
public class F1EWin {
  public delegate bool EP(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EP f, IntPtr l);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);
  // fenetres « AC Paddock » de ces processus ; aucun processus connu (autre navigateur) : le titre seul
  public static List<IntPtr> Find(int[] ids) {
    var r = new List<IntPtr>();
    EnumWindows((h, l) => { if (IsWindowVisible(h)) { var sb = new StringBuilder(512); GetWindowText(h, sb, 512); uint p; GetWindowThreadProcessId(h, out p); if (sb.ToString().StartsWith("AC Paddock") && (ids.Length == 0 || Array.IndexOf(ids, (int)p) >= 0)) r.Add(h); } return true; }, IntPtr.Zero);
    return r;
  }
  public static void Front(IntPtr h) { keybd_event(0x12, 0, 0, UIntPtr.Zero); keybd_event(0x12, 0, 2, UIntPtr.Zero); if (IsIconic(h)) ShowWindow(h, 9); SetForegroundWindow(h); }
}`;
// la fenetre de ce launcher : celle du navigateur ouvert sur son adresse (fenetre.js). Le titre seul ramenait une autre fenetre qui le contenait.
const FENETRES = "[F1EWin]::Find([int[]]@(Get-CimInstance Win32_Process -Filter \"Name='msedge.exe' OR Name='chrome.exe'\" | Where-Object { $_.CommandLine -like '*--app=http://127.0.0.1:" + (+(process.env.F1E_PORT || 8726)) + "/*' } | ForEach-Object { $_.ProcessId }))";
let handoffChild = null;
function handoff() {
  if (!IS_WIN) return;
  try { if (handoffChild) handoffChild.kill(); } catch (e) { /* */ }
  const f = psFile('focus', [
    "$ErrorActionPreference = 'SilentlyContinue'",
    "Add-Type -TypeDefinition @'", FOCUS_CS, "'@",
    '$deadline = (Get-Date).AddSeconds(300); $ac = $null',
    'while ((Get-Date) -lt $deadline) { $ac = Get-Process acs | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1; if ($ac) { break }; Start-Sleep -Milliseconds 700 }',
    'if (-not $ac) { exit }',
    'Start-Sleep -Seconds 2',
    "foreach ($h in " + FENETRES + ") { [F1EWin]::ShowWindow($h, 6) | Out-Null }",
    '[F1EWin]::Front($ac.MainWindowHandle)',
    'Start-Sleep -Seconds 3',
    '[F1EWin]::Front($ac.MainWindowHandle)',
    '$ac.WaitForExit()',
    'Start-Sleep -Seconds 1',
    "foreach ($h in " + FENETRES + ") { [F1EWin]::Front($h) }",
  ].join('\r\n'));
  handoffChild = cp.spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', f], { windowsHide: true, stdio: 'ignore' });
  handoffChild.on('exit', () => { handoffChild = null; });
}

// passe tout de suite le launcher ou le jeu devant (presentation de la course au milieu d'un week-end)
function devant(qui) {
  if (!IS_WIN) return;
  const launcher = "foreach ($h in " + FENETRES + ") { [F1EWin]::Front($h) }";
  const f = psFile('devant_' + qui, [
    "$ErrorActionPreference = 'SilentlyContinue'", "Add-Type -TypeDefinition @'", FOCUS_CS, "'@",
    ...(qui === 'launcher' ? [launcher, 'Start-Sleep -Milliseconds 600', launcher] : [
      '$ac = Get-Process acs | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1; if (-not $ac) { exit }',
      '[F1EWin]::Front($ac.MainWindowHandle)', "foreach ($h in " + FENETRES + ") { [F1EWin]::ShowWindow($h, 6) | Out-Null }", 'Start-Sleep -Milliseconds 500', '[F1EWin]::Front($ac.MainWindowHandle)']),
  ].join('\r\n'));
  try { cp.spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', f], { windowsHide: true, stdio: 'ignore' }).on('error', () => { /* */ }); } catch (e) { /* */ }
}

module.exports = { expectedWheel, wheelStatus, handoff, devant };
