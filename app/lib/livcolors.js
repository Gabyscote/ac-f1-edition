'use strict';
// Couleurs d'une livree, lues sur son apercu : la dominante de la carrosserie, une 2e couleur nettement differente et la part de blanc.
// Elles donnent les bandes du fond de sa photo (qui decide entre elles et les couleurs de l'ecurie : serveur/couleurs.js).
const fs = require('fs');
const path = require('path');
const os = require('os');
const cp = require('child_process');
const IS_WIN = process.platform === 'win32';

const CS = `
using System; using System.Drawing; using System.IO; using System.Text; using System.Globalization;
public static class LC {
  // par ligne : cle|couleur dominante|part|part de blanc|2e couleur|sa part
  public static string Run(string listFile) {
    var sb = new StringBuilder(); var inv = CultureInfo.InvariantCulture;
    foreach (var line in File.ReadAllLines(listFile)) {
      var p = line.Split('|'); if (p.Length < 2) continue;
      try {
        using (var src = new Bitmap(p[1])) {
          int W = src.Width, H = src.Height;
          var rc = new Rectangle((int)(W * .18), (int)(H * .28), (int)(W * .64), (int)(H * .38));
          using (var bm = new Bitmap(96, 48)) {
            using (var g = Graphics.FromImage(bm)) { g.DrawImage(src, new Rectangle(0, 0, 96, 48), rc, GraphicsUnit.Pixel); }
            // 24 teintes ; les pixels vifs comptent plus que les reflets et les ombres teintees
            double[] r = new double[24], gr = new double[24], b = new double[24], n = new double[24]; int tot = 0, wh = 0;
            for (int y = 0; y < 48; y++) for (int x = 0; x < 96; x++) {
              Color c = bm.GetPixel(x, y);
              int mx = Math.Max(c.R, Math.Max(c.G, c.B)), mn = Math.Min(c.R, Math.Min(c.G, c.B));
              double v = mx / 255.0, d = (mx - mn) / 255.0, s = mx == 0 ? 0 : (mx - mn) / (double)mx;
              if (v < 0.14) continue;
              tot++;
              if (v > 0.5 && s < 0.3) wh++;
              if (d < 0.14 || s < 0.3) continue;
              int k = ((int)(c.GetHue() / 15.0 + 0.5)) % 24; double w = Math.Min(1, d / 0.4);
              n[k] += w; r[k] += c.R * w; gr[k] += c.G * w; b[k] += c.B * w;
            }
            string o = p[0];
            for (int t = 0; t < 2; t++) {
              int top = 0; double best = -1;
              for (int k = 0; k < 24; k++) { double q = n[(k + 23) % 24] + n[k] + n[(k + 1) % 24]; if (q > best) { best = q; top = k; } }
              double sr = 0, sg = 0, sl = 0, sn = 0;
              for (int i = 23; i <= 25; i++) { int k = (top + i) % 24; sr += r[k]; sg += gr[k]; sl += b[k]; sn += n[k]; }
              o += "|" + (sn > 0 ? "#" + ((int)(sr / sn)).ToString("x2") + ((int)(sg / sn)).ToString("x2") + ((int)(sl / sn)).ToString("x2") : "") + "|" + (tot > 0 ? sn / tot : 0).ToString("0.000", inv);
              if (t == 0) o += "|" + (tot > 0 ? wh / (double)tot : 0).ToString("0.000", inv);
              for (int i = 22; i <= 26; i++) n[(top + i) % 24] = r[(top + i) % 24] = gr[(top + i) % 24] = b[(top + i) % 24] = 0; // la 2e couleur doit etre nettement differente
            }
            sb.AppendLine(o);
          }
        }
      } catch (Exception) { }
    }
    return sb.ToString();
  }
}`;

// files : [{ key, file }] -> callback({ key: { hex, share, white, hex2, share2 } }), ou null si l'analyse n'a pas pu tourner
function analyze(files, cb) {
  if (!files.length) return cb({});
  if (!IS_WIN) return cb(null);
  const tmp = os.tmpdir();
  const list = path.join(tmp, 'f1e_livcolors_list.txt'), outF = path.join(tmp, 'f1e_livcolors_out.txt'), ps = path.join(tmp, 'f1e_livcolors.ps1');
  try {
    fs.writeFileSync(list, files.map(f => f.key + '|' + f.file).join('\r\n'), 'utf8');
    try { fs.unlinkSync(outF); } catch (e) { /* */ }
    fs.writeFileSync(ps, ['try { [Diagnostics.Process]::GetCurrentProcess().PriorityClass = "BelowNormal" } catch { }', 'Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @\'', CS, "'@",
      "[IO.File]::WriteAllText('" + outF.replace(/'/g, "''") + "', [LC]::Run('" + list.replace(/'/g, "''") + "'))"].join('\r\n'), 'utf8');
  } catch (e) { return cb(null); }
  cp.execFile('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', ps], { windowsHide: true, timeout: 240000 }, () => {
    let res = {};
    try { for (const l of fs.readFileSync(outF, 'utf8').split(/\r?\n/)) { const p = l.split('|'); if (p.length >= 3) res[p[0]] = { hex: p[1], share: parseFloat(p[2]) || 0, white: parseFloat(p[3]) || 0, hex2: p[4] || '', share2: parseFloat(p[5]) || 0 }; } } catch (e) { res = null; }
    cb(res);
  });
}

const rgb = h => [1, 3, 5].map(i => parseInt(h.substr(i, 2), 16));
const dist = (a, b) => { const x = rgb(a), y = rgb(b); return Math.sqrt((x[0] - y[0]) ** 2 + (x[1] - y[1]) ** 2 + (x[2] - y[2]) ** 2); };

// couleur vive a partir de la couleur moyenne de l'apercu (ombres et reflets la ternissent)
function hueOf(hex) {
  const [r, g, b] = rgb(hex).map(x => x / 255);
  const mx = Math.max(r, g, b), d = mx - Math.min(r, g, b);
  if (d < 0.08) return -1;
  let h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return h * 60;
}
function sameHue(a, b) { const x = hueOf(a), y = hueOf(b); if (x < 0 || y < 0) return false; const d = Math.abs(x - y); return Math.min(d, 360 - d) < 25; }
function boost(hex) {
  const [r, g, b] = rgb(hex).map(x => x / 255);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d > 0) { if (mx === r) h = ((g - b) / d + 6) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4; }
  const s = Math.max(mx === 0 ? 0 : d / mx, 0.72), v = Math.max(mx, 0.78);
  const f = n => { const k = (n + h) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
  return '#' + [f(5), f(3), f(1)].map(x => Math.round(x * 255).toString(16).padStart(2, '0')).join('');
}

const mix = (hex, t, to) => '#' + rgb(hex).map(q => Math.round(q + (to - q) * t).toString(16).padStart(2, '0')).join('');
const NEUTRAL = ['#6b7280', '#e8e8e8', '#1a1a1a']; // voiture toute blanche, noire ou grise
const okc = c => /^#[0-9a-f]{6}$/i.test(c || '');

// bandes d'une livree : [grande bande = couleur dominante, bande fine = 2e couleur ou blanc, filet]
function liveryBands(m) {
  if (!m || m.share == null) return null; // apercu absent ou illisible
  if (!okc(m.hex) || m.share < 0.04) return NEUTRAL;
  const main = boost(m.hex), white = (m.white || 0) >= 0.15;
  const second = okc(m.hex2) && m.share2 >= 0.03 && m.share2 >= m.share * 0.15 ? boost(m.hex2) : null;
  return [main, second || (white ? '#e8e8e8' : mix(main, 0.45, 0)), second && white ? '#e8e8e8' : mix(main, 0.55, 255)];
}

module.exports = { analyze, liveryBands, sameHue, dist, boost, NEUTRAL };
