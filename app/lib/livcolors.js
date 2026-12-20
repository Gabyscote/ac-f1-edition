'use strict';
// Couleurs des bandes des livrees speciales : prises sur l'apercu de la livree (la couleur dominante de la carrosserie),
// pour que le fond de la photo colle a la voiture (Monaco, Miami, etc.), au lieu des couleurs de l'ecurie.
const fs = require('fs');
const path = require('path');
const os = require('os');
const cp = require('child_process');
const IS_WIN = process.platform === 'win32';

const CS = `
using System; using System.Drawing; using System.IO; using System.Text;
public static class LC {
  public static string Run(string listFile) {
    var sb = new StringBuilder();
    foreach (var line in File.ReadAllLines(listFile)) {
      var p = line.Split('|'); if (p.Length < 2) continue;
      try {
        using (var src = new Bitmap(p[1])) {
          int W = src.Width, H = src.Height;
          var rc = new Rectangle((int)(W * .18), (int)(H * .28), (int)(W * .64), (int)(H * .38));
          using (var bm = new Bitmap(96, 48)) {
            using (var g = Graphics.FromImage(bm)) { g.DrawImage(src, new Rectangle(0, 0, 96, 48), rc, GraphicsUnit.Pixel); }
            double[] sr = new double[12], sg = new double[12], sb2 = new double[12]; int[] n = new int[12]; int tot = 0, wh = 0;
            for (int y = 0; y < 48; y++) for (int x = 0; x < 96; x++) {
              Color c = bm.GetPixel(x, y);
              int mx = Math.Max(c.R, Math.Max(c.G, c.B)), mn = Math.Min(c.R, Math.Min(c.G, c.B));
              double v = mx / 255.0, s = mx == 0 ? 0 : (mx - mn) / (double)mx;
              if (v < 0.14) continue;
              tot++;
              if (v > 0.5 && s < 0.3) wh++;
              if (s < 0.22) continue;
              int k = ((int)(c.GetHue() / 30.0 + 0.5)) % 12;
              n[k]++; sr[k] += c.R; sg[k] += c.G; sb2[k] += c.B;
            }
            int top = 0; for (int k = 1; k < 12; k++) if (n[k] > n[top]) top = k;
            if (tot > 0 && n[top] > 0)
              sb.AppendLine(p[0] + "|#" + ((int)(sr[top] / n[top])).ToString("x2") + ((int)(sg[top] / n[top])).ToString("x2") + ((int)(sb2[top] / n[top])).ToString("x2") + "|" + (n[top] / (double)tot).ToString("0.000", System.Globalization.CultureInfo.InvariantCulture) + "|" + (wh / (double)tot).ToString("0.000", System.Globalization.CultureInfo.InvariantCulture));
          }
        }
      } catch (Exception) { }
    }
    return sb.ToString();
  }
}`;

// files : [{ key, file }] -> callback({ key: { hex, share } })
function analyze(files, cb) {
  if (!IS_WIN || !files.length) return cb({});
  const tmp = os.tmpdir();
  const list = path.join(tmp, 'f1e_livcolors_list.txt'), outF = path.join(tmp, 'f1e_livcolors_out.txt'), ps = path.join(tmp, 'f1e_livcolors.ps1');
  try {
    fs.writeFileSync(list, files.map(f => f.key + '|' + f.file).join('\r\n'), 'utf8');
    try { fs.unlinkSync(outF); } catch (e) { /* */ }
    fs.writeFileSync(ps, ['Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @\'', CS, "'@",
      "[IO.File]::WriteAllText('" + outF.replace(/'/g, "''") + "', [LC]::Run('" + list.replace(/'/g, "''") + "'))"].join('\r\n'), 'utf8');
  } catch (e) { return cb({}); }
  cp.execFile('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', ps], { windowsHide: true, timeout: 240000 }, () => {
    const res = {};
    try { for (const l of fs.readFileSync(outF, 'utf8').split(/\r?\n/)) { const p = l.split('|'); if (p.length >= 3) res[p[0]] = { hex: p[1], share: parseFloat(p[2]) || 0, white: parseFloat(p[3]) || 0 }; } } catch (e) { /* */ }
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

// bandes d'une livree speciale : la couleur dominante de la voiture en bande principale (si differente de l'ecurie ou si la livree est en partie blanche),
// le blanc de la livree en bande fine quand elle en contient beaucoup, sinon l'accent de l'ecurie
function bandsFor(team, dom, hexMix, stdWhite) {
  if (!dom || dom.share < 0.22 || !/^#[0-9a-f]{6}$/i.test(dom.hex)) return null;
  const white = stdWhite != null && (dom.white || 0) - stdWhite >= 0.04;
  const same = sameHue(team[0], dom.hex);
  if ((same || dist(team[0], dom.hex) < 60) && !white) return null;
  const main = same ? team[0] : boost(dom.hex);
  if (white) return [main, '#E8E8E8', '#1A1A1A'];
  const thin = dist(team[0], dom.hex) > 110 && dist(team[0], '#1a1a1a') > 60 ? team[0] : (hexMix ? hexMix(dom.hex, 0.45, 0) : team[1]);
  return [main, thin, team[2]];
}

module.exports = { analyze, bandsFor, dist, boost };

// rev 2
