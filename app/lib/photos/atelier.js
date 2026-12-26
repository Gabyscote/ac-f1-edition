'use strict';
// Atelier : un seul programme (Atelier.cs) reste ouvert et assemble les photos pendant que le jeu prend les suivantes.
// Il se ferme tout seul apres quelques minutes sans travail.
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');

const REPOS = 180000, LENT = 120000; // fermeture au repos ; une demande sans reponse apres ce delai a echoue
let proc = null, num = 0, repos = null;
const attente = new Map();

function lancer() {
  const cmd = process.env.F1E_ATELIER; // tests : programme deja compile
  if (cmd) return cp.spawn(cmd.split('|')[0], cmd.split('|').slice(1), { stdio: ['pipe', 'pipe', 'ignore'] });
  if (process.platform !== 'win32') return null;
  const f = path.join(os.tmpdir(), 'f1e_atelier.ps1');
  const fils = Math.max(1, Math.min(3, Math.floor(os.cpus().length / 4)));
  fs.writeFileSync(f, '\uFEFF' + ["$ErrorActionPreference = 'Stop'", 'try { [System.Diagnostics.Process]::GetCurrentProcess().PriorityClass = "BelowNormal" } catch { }',
    "Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition ([IO.File]::ReadAllText('" + path.join(__dirname, 'Atelier.cs').replace(/'/g, "''") + "'))",
    '[Atelier]::Boucle(' + fils + ')'].join('\r\n'), 'utf8');
  return cp.spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', f], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
}
function finir(id, err) {
  const a = attente.get(id);
  if (!a) return;
  attente.delete(id); clearTimeout(a.t);
  if (err) a.ko(new Error(err)); else a.ok();
  if (!attente.size) { clearTimeout(repos); repos = setTimeout(fermer, REPOS); repos.unref(); }
}
function fermer() { const p = proc; proc = null; if (p) try { p.stdin.end(); } catch (e) { /* deja ferme */ } }
function ouvrir() {
  if (proc) return proc;
  const p = lancer();
  if (!p) return null;
  proc = p;
  let buf = '';
  p.stdout.setEncoding('utf8');
  p.stdout.on('data', d => {
    buf += d; let i;
    while ((i = buf.indexOf('\n')) >= 0) { const [r, id, msg] = buf.slice(0, i).trim().split('\t'); buf = buf.slice(i + 1); finir(+id, r === 'OK' ? null : msg || 'échec'); }
  });
  const mort = () => { if (proc === p) proc = null; for (const [id, a] of [...attente]) if (a.p === p) finir(id, 'assemblage des photos arrêté'); };
  p.on('exit', mort); p.on('error', mort); p.stdin.on('error', () => {});
  if (p.unref) { p.unref(); p.stdout.unref && p.stdout.unref(); p.stdin.unref && p.stdin.unref(); }
  return p;
}
function demander(type, champs) {
  return new Promise((ok, ko) => {
    if (champs.some(c => /[\t\r\n]/.test(String(c)))) return ko(new Error('nom de fichier refusé'));
    const p = ouvrir(), id = ++num;
    if (!p) return ko(new Error('assemblage des photos impossible sur ce système'));
    clearTimeout(repos);
    attente.set(id, { ok, ko, p, t: setTimeout(() => finir(id, 'assemblage trop long'), LENT) });
    p.stdin.write([type, id].concat(champs).join('\t') + '\n');
  });
}

// une livree photographiee (dossier src) -> ses fichiers definitifs dans dst
const assembler = o => demander('A', [o.src, o.dst, o.sol, o.decor, o.vignette, o.apercu || '', o.plein || '', o.figee ? 1 : 0]);
// memes photos, nouveau fond : seules les vignettes sont redessinees
const vignettes = o => demander('V', [o.dst, o.decor, o.vignette, o.apercu || '']);

module.exports = { assembler, vignettes, fermer, enCours: () => attente.size };
