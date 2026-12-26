// Assemblage des photos : detourage, reflet, vignettes. Lance une fois par lib/photos/atelier.js, qui lui envoie une ligne par photo.
// Compile par PowerShell 5 (Add-Type) : pas de syntaxe C# plus recente que la version 5.
using System; using System.Collections.Generic; using System.Drawing; using System.Drawing.Drawing2D; using System.Drawing.Imaging;
using System.Globalization; using System.IO; using System.Runtime.InteropServices; using System.Text; using System.Threading; using System.Threading.Tasks;

public static class Atelier {
  const int L = 1920, H = 1080;
  static readonly CultureInfo Inv = CultureInfo.InvariantCulture;
  static float F(string s) { return float.Parse(s, Inv); }

  // ---- images en memoire : 3 octets par pixel (bleu, vert, rouge)
  class Img { public int W, H; public byte[] D; public Img(int w, int h) { W = w; H = h; D = new byte[w * h * 3]; } }
  static Img Lire(string f) { using (var b = new Bitmap(f)) return De(b); }
  static Img De(Bitmap b) {
    var im = new Img(b.Width, b.Height);
    var d = b.LockBits(new Rectangle(0, 0, im.W, im.H), ImageLockMode.ReadOnly, PixelFormat.Format24bppRgb);
    for (int y = 0; y < im.H; y++) Marshal.Copy(new IntPtr(d.Scan0.ToInt64() + (long)y * d.Stride), im.D, y * im.W * 3, im.W * 3);
    b.UnlockBits(d);
    return im;
  }
  static Bitmap Vers(Img im) {
    var b = new Bitmap(im.W, im.H, PixelFormat.Format24bppRgb);
    var d = b.LockBits(new Rectangle(0, 0, im.W, im.H), ImageLockMode.WriteOnly, PixelFormat.Format24bppRgb);
    for (int y = 0; y < im.H; y++) Marshal.Copy(im.D, y * im.W * 3, new IntPtr(d.Scan0.ToInt64() + (long)y * d.Stride), im.W * 3);
    b.UnlockBits(d);
    return b;
  }
  static void Qualite(Graphics g) { g.InterpolationMode = InterpolationMode.HighQualityBicubic; g.PixelOffsetMode = PixelOffsetMode.HighQuality; g.SmoothingMode = SmoothingMode.AntiAlias; }
  static Img Taille(Img im, int w, int h) {
    if (im.W == w && im.H == h) return im;
    using (var s = Vers(im)) using (var b = new Bitmap(w, h, PixelFormat.Format24bppRgb)) {
      using (var g = Graphics.FromImage(b)) using (var a = new ImageAttributes()) { Qualite(g); a.SetWrapMode(WrapMode.TileFlipXY); g.DrawImage(s, new Rectangle(0, 0, w, h), 0, 0, im.W, im.H, GraphicsUnit.Pixel, a); }
      return De(b);
    }
  }
  static ImageCodecInfo Codec() { foreach (var c in ImageCodecInfo.GetImageEncoders()) if (c.MimeType == "image/jpeg") return c; return null; }
  static void Ecrire(Bitmap b, string f, long q) {
    var ep = new EncoderParameters(1); ep.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, q);
    b.Save(f + ".tmp", Codec(), ep);
    if (File.Exists(f)) File.Delete(f);
    File.Move(f + ".tmp", f);
  }
  static void Ecrire(Img im, string f, long q) { using (var b = Vers(im)) Ecrire(b, f, q); }

  // ---- detourage : meme photo sur fond noir (n) et sur fond gris (g). Ce qui change d'une photo a l'autre est le fond.
  // Renvoie la part de fond visible en chaque point (0 : carrosserie, 255 : rien), vitres et grilles comprises.
  static byte[] FondVisible(Img n, Img g) {
    int W = n.W, HH = n.H;
    // gris du fond mesure dans les quatre coins (le filtre du jeu peut les assombrir un peu)
    var coins = new double[4];
    for (int k = 0; k < 4; k++) {
      double s = 0; int m = 0;
      for (int y = 0; y < 16; y++) for (int x = 0; x < 16; x++) {
        int i = ((k / 2 == 0 ? y : HH - 1 - y) * W + (k % 2 == 0 ? x : W - 1 - x)) * 3;
        s += g.D[i] + g.D[i + 1] + g.D[i + 2] - n.D[i] - n.D[i + 1] - n.D[i + 2]; m++;
      }
      coins[k] = s / m;
    }
    double min = Math.Min(Math.Min(coins[0], coins[1]), Math.Min(coins[2], coins[3]));
    if (min < 90) throw new Exception("fond gris absent de la photo");
    var o = new byte[W * HH];
    Parallel.For(0, HH, y => {
      double fy = y / (double)HH, a = coins[0] * (1 - fy) + coins[2] * fy, b = coins[1] * (1 - fy) + coins[3] * fy;
      for (int x = 0, i = y * W * 3; x < W; x++, i += 3) {
        double fx = x / (double)W, v = (g.D[i] + g.D[i + 1] + g.D[i + 2] - n.D[i] - n.D[i + 1] - n.D[i + 2]) / (a * (1 - fx) + b * fx);
        v = (v - 0.05) / 0.90; // bruit de l'image et legers reflets du gris sur la carrosserie
        o[y * W + x] = (byte)(v <= 0 ? 0 : v >= 1 ? 255 : v * 255 + 0.5);
      }
    });
    return o;
  }

  // carrosserie pleine (image du jeu a fond transparent, une ou deux fois la taille de la photo), en chaque point :
  // 255 : rien ne se voit au travers ; 1 a 254 : bord entre la carrosserie et l'exterieur, part couverte par la voiture ; 0 : ailleurs (vitres, fond), rien a corriger
  static readonly Dictionary<string, byte[]> Pleins = new Dictionary<string, byte[]>();
  static byte[] Plein(string f, int W, int HH) {
    if (f == "") return null;
    lock (Pleins) {
      byte[] o; if (Pleins.TryGetValue(f, out o)) return o;
      if (Pleins.Count > 24) Pleins.Clear();
      for (int essai = 0; ; essai++) { // le jeu finit de l'ecrire en arriere-plan
        try {
          using (var b = new Bitmap(f)) {
            int z = b.Width / W; o = null;
            if (z < 1 || b.Width != W * z || b.Height != HH * z) break;
            var s = new int[W * HH]; var a = new byte[W * HH]; o = new byte[W * HH]; var lig = new byte[b.Width * 4];
            var d = b.LockBits(new Rectangle(0, 0, b.Width, b.Height), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
            for (int y = 0; y < b.Height; y++) { Marshal.Copy(new IntPtr(d.Scan0.ToInt64() + (long)y * d.Stride), lig, 0, lig.Length); for (int x = 0; x < b.Width; x++) s[y / z * W + x / z] += lig[x * 4 + 3]; }
            for (int i = 0; i < a.Length; i++) a[i] = (byte)(s[i] / (z * z));
            b.UnlockBits(d);
            // exterieur : le vide relie au bord de l'image. Le vide enferme dans la voiture est une vitre : les sieges et montants vus au travers ne sont pas des bords.
            var dehors = new bool[a.Length]; var pile = new Stack<int>();
            for (int x = 0; x < W; x++) { pile.Push(x); pile.Push((HH - 1) * W + x); }
            for (int y = 0; y < HH; y++) { pile.Push(y * W); pile.Push(y * W + W - 1); }
            while (pile.Count > 0) {
              int i = pile.Pop(); if (dehors[i] || a[i] > 5) continue;
              dehors[i] = true; int x = i % W;
              if (x > 0) pile.Push(i - 1); if (x < W - 1) pile.Push(i + 1); if (i >= W) pile.Push(i - W); if (i < a.Length - W) pile.Push(i + W);
            }
            for (int y = 2; y < HH - 2; y++) for (int x = 2; x < W - 2; x++) {
              byte min = 255, max = 0; bool vide = false;
              for (int v = -2; v <= 2; v++) for (int u = -2; u <= 2; u++) { int j = (y + v) * W + x + u; byte q = a[j]; if (dehors[j]) vide = true; if (q < min) min = q; if (q > max) max = q; }
              if (min >= 250) o[y * W + x] = 255;
              else if (z > 1 && vide && max >= 250) o[y * W + x] = Math.Max((byte)1, Math.Min((byte)254, a[y * W + x]));
            }
          }
          break;
        } catch (Exception) { if (essai >= 20) { o = null; break; } Thread.Sleep(100); }
      }
      Pleins[f] = o; return o;
    }
  }

  // ne garde que les bords qui touchent le fond nu sur cette photo : derriere un pare-brise sans cadre, le vide de la forme est encore une vitre
  static byte[] Bords(byte[] pl, byte[] k, int W) {
    var o = new byte[pl.Length];
    Parallel.For(2, pl.Length / W - 2, y => {
      for (int x = 2; x < W - 2; x++) {
        int i = y * W + x; if (pl[i] == 0 || pl[i] == 255) continue;
        bool nu = false;
        for (int v = -2; v <= 2 && !nu; v++) for (int u = -2; u <= 2; u++) if (k[i + v * W + u] >= 245) { nu = true; break; }
        if (nu) o[i] = pl[i];
      }
    });
    return o;
  }

  // part de l'image occupee par la voiture : sert a ecarter une photo ratee
  static double Part(byte[] k) { long s = 0; foreach (var v in k) if (v < 128) s++; return s / (double)k.Length; }

  // la lumiere figee du filtre donne une image sombre : cette courbe, la meme pour toutes, lui rend la clarte du jeu (les noirs restent noirs)
  static double Clarte(double x) { return 0.97 * (1 - Math.Pow(1 - x, 2.9)) * x * x / (x * x + 0.0004); }

  // puis meme clarte pour toutes : les voitures sombres sont eclaircies sans pousser leurs parties claires, les tres claires sont un peu baissees pour garder leur relief
  static byte[] Courbe(Img n, byte[] k, bool figee) {
    var h = new int[256]; int m = 0;
    for (int i = 0; i < k.Length; i++) if (k[i] < 13) { h[Math.Max(n.D[i * 3], Math.Max(n.D[i * 3 + 1], n.D[i * 3 + 2]))]++; m++; }
    int s = 0, p = 0; while (p < 255 && s + h[p] < m * 0.85) s += h[p++];
    double v = Math.Max(4, Math.Min(250, p)) / 255.0; if (figee) v = Clarte(v);
    double g = Math.Min(2.1, Math.Log(1 - 0.75) / Math.Log(1 - v));
    if (g < 1) g = Math.Max(0.75, Math.Min(1, Math.Log(1 - 0.88) / Math.Log(1 - v)));
    var c = new byte[256];
    for (int i = 0; i < 256; i++) {
      double x = i / 255.0; if (figee) x = Clarte(x);
      double e = 1 - Math.Pow(1 - x, g);
      if (g > 1) e = x + (e - x) * Math.Sqrt(1 - x);
      c[i] = (byte)(255 * e + 0.5);
    }
    return c;
  }

  // une livree : n.png, g.jpg, m.jpg -> 000.jpg (voiture et reflet sur noir), 000_a.jpg (fond visible), vignettes
  static void Assembler(string src, string dst, double sol, string decor, string vignette, string apercu, string plein, bool figee) {
    Img n = null, g = null, m = null; byte[] pl = null;
    Parallel.Invoke(() => { n = Lire(Path.Combine(src, "n.png")); }, () => { g = Lire(Path.Combine(src, "g.jpg")); }, () => { m = Lire(Path.Combine(src, "m.jpg")); });
    pl = Plein(plein, n.W, n.H);
    if (g.W != n.W || g.H != n.H || m.W != n.W || m.H != n.H) throw new Exception("tailles differentes");
    var k = FondVisible(n, g);
    if (pl != null) for (int i = 0; i < k.Length; i++) if (pl[i] == 255) k[i] = 0;
    if (pl != null) pl = Bords(pl, k, n.W);
    double part = Part(k);
    if (part < 0.03 || part > 0.7) throw new Exception("voiture mal cadree (" + (part * 100).ToString("0", Inv) + " %)");
    var c = Courbe(n, k, figee);
    if (figee) { var cl = new byte[256]; for (int i = 0; i < 256; i++) cl[i] = (byte)(255 * Clarte(i / 255.0) + 0.5); for (int i = 0; i < m.D.Length; i++) m.D[i] = cl[m.D[i]]; }
    // reflet : image du dessous retournee, de plus en plus floue et sombre en s'eloignant des roues
    int W = n.W, HH = n.H;
    var flou = Taille(Taille(m, W / 10, HH / 10), W, HH);
    double y0 = Math.Max(0.2, Math.Min(0.95, sol)) * HH, portee = HH * 0.34;
    Parallel.For(0, HH, y => {
      double t = (y - y0) / portee, f = t < 0 || t > 1 ? 0 : 0.42 * (1 - t) * (1 - t * 0.5), fl = Math.Max(0, Math.Min(1, t * 1.6));
      int r = (HH - 1 - y) * W * 3;
      for (int x = 0, i = y * W * 3; x < W; x++, i += 3) {
        double vu = k[y * W + x] / 255.0, reste = 1 - vu;
        // bord d'une carrosserie claire au soleil : trop lumineuse, elle remplit tout le point et le bord fait des dents. La part vraiment couverte vient de la forme de la voiture.
        if (pl != null && pl[y * W + x] != 0 && 1 - pl[y * W + x] / 255.0 > vu) { reste = pl[y * W + x] / 255.0; k[y * W + x] = (byte)(255 - pl[y * W + x]); }
        for (int q = 0; q < 3; q++) {
          double v = vu > 0.98 ? 0 : c[(int)Math.Min(255, n.D[i + q] / (1 - vu) + 0.5)] * reste; // bord a moitie couvert : la couleur de la voiture, a moitie
          if (f > 0 && reste < 1) v += (m.D[r + x * 3 + q] * (1 - fl) + flou.D[r + x * 3 + q] * fl) * f * (1 - reste);
          n.D[i + q] = (byte)(v > 255 ? 255 : v);
        }
      }
    });
    var kk = new Img(W, HH);
    for (int i = 0; i < k.Length; i++) kk.D[i * 3] = kk.D[i * 3 + 1] = kk.D[i * 3 + 2] = k[i];
    // ecran d'une autre forme que 16/9 : on garde le milieu
    var voit = Cadre(n); var fond = Cadre(kk);
    Directory.CreateDirectory(dst);
    Ecrire(voit, Path.Combine(dst, "000.jpg"), 94);
    Ecrire(fond, Path.Combine(dst, "000_a.jpg"), 90);
    Vignettes(voit, fond, decor, vignette, apercu);
  }
  static Img Cadre(Img im) {
    int w = Math.Min(im.W, (int)(im.H * 16.0 / 9 + 0.5)), h = Math.Min(im.H, (int)(im.W * 9.0 / 16 + 0.5));
    if (Math.Abs(w - im.W) < 3 && Math.Abs(h - im.H) < 3) return im.W > L ? Taille(im, L, H) : im;
    var o = new Img(w, h); int x0 = (im.W - w) / 2, y0 = (im.H - h) / 2;
    for (int y = 0; y < h; y++) Buffer.BlockCopy(im.D, ((y + y0) * im.W + x0) * 3, o.D, y * w * 3, w * 3);
    return w > L ? Taille(o, L, H) : o;
  }

  // ---- fond (liste de formes ecrite par decor.js)
  static Color Couleur(string s) { return Color.FromArgb(255, Convert.ToInt32(s.Substring(1, 2), 16), Convert.ToInt32(s.Substring(3, 2), 16), Convert.ToInt32(s.Substring(5, 2), 16)); }
  static Img Decor(string t, int w, int h) {
    using (var b = new Bitmap(w, h, PixelFormat.Format24bppRgb)) {
      using (var g = Graphics.FromImage(b)) {
        Qualite(g);
        foreach (var f in t.Split(';')) {
          var p = f.Split('/'); var d = p[1].Split(',');
          var pts = new List<PointF>();
          foreach (var q in p[0].Split(' ')) { var xy = q.Split(','); pts.Add(new PointF(F(xy[0]) * w, F(xy[1]) * h)); }
          // un pixel de marge : le degrade ne doit pas repartir a zero sur le bord
          float x0 = F(d[0]) * w, y0 = F(d[1]) * h, x1 = F(d[2]) * w, y1 = F(d[3]) * h;
          if (x1 > x0) { x0 -= 1; x1 += 1; } if (y1 > y0) { y0 -= 1; y1 += 1; }
          using (var br = new LinearGradientBrush(new PointF(x0, y0), new PointF(x1, y1), Couleur(p[2]), Couleur(p[3]))) g.FillPolygon(br, pts.ToArray());
        }
      }
      return De(b);
    }
  }
  static void Poser(Img voit, Img fond, string decor, string f, int w, long q) {
    int h = (int)(w * voit.H / (double)voit.W + 0.5);
    var v = Taille(voit, w, h); var k = Taille(fond, w, h); var d = Decor(decor, w, h);
    for (int i = 0; i < d.D.Length; i++) { int s = v.D[i] + d.D[i] * k.D[i] / 255; d.D[i] = (byte)(s > 255 ? 255 : s); }
    Ecrire(d, f, q);
  }
  static void Vignettes(Img voit, Img fond, string decor, string vignette, string apercu) {
    Poser(voit, fond, decor, vignette, 640, 86);
    if (apercu != "") Poser(voit, fond, decor, apercu, 1024, 90);
  }

  // ---- demandes : une ligne par photo, champs separes par une tabulation ; une ligne de reponse chacune
  //   A  numero  dossier source  dossier final  sol  decor  vignette  apercu  plein.png  lumiere figee (1 ou 0)
  //   V  numero  dossier final  decor  vignette  apercu   (nouveau fond, sans refaire la photo)
  static string Une(string ligne) {
    var p = ligne.Split('\t');
    try {
      if (p[0] == "A") Assembler(p[2], p[3], double.Parse(p[4], Inv), p[5], p[6], p[7], p[8], p[9] == "1");
      else Vignettes(Lire(Path.Combine(p[2], "000.jpg")), Lire(Path.Combine(p[2], "000_a.jpg")), p[3], p[4], p[5]);
      return "OK\t" + p[1];
    } catch (Exception e) { return "KO\t" + (p.Length > 1 ? p[1] : "") + "\t" + e.Message.Replace('\t', ' ').Replace('\r', ' ').Replace('\n', ' '); }
  }
  public static void Boucle(int fils) {
    var entree = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false));
    var sortie = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)); sortie.AutoFlush = true;
    var places = new Semaphore(fils, fils); int reste = 1; var fin = new ManualResetEvent(false);
    string l;
    while ((l = entree.ReadLine()) != null) {
      if (l == "") continue;
      places.WaitOne(); Interlocked.Increment(ref reste);
      var ligne = l;
      ThreadPool.QueueUserWorkItem(delegate {
        var r = Une(ligne);
        lock (sortie) sortie.WriteLine(r);
        places.Release(); if (Interlocked.Decrement(ref reste) == 0) fin.Set();
      });
    }
    if (Interlocked.Decrement(ref reste) > 0) fin.WaitOne();
  }
}
