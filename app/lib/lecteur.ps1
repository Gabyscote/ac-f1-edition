# Son d'une appli de musique, sans toucher a celui du jeu (melangeur de Windows). Lance et garde ouvert par lecteur.js.
# entree, une ligne par demande : pas|programme|programme...   sortie : volume de 0 a 100, ou -1 si aucun de ces programmes n'a de son
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices;
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class F1eEnumerateur { }
[ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IF1eEnumerateur { [PreserveSig] int EnumAudioEndpoints(int flux, int etats, out IF1eSorties s); }
[ComImport, Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IF1eSorties { [PreserveSig] int GetCount(out uint n); [PreserveSig] int Item(uint i, out IF1eSortie s); }
[ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IF1eSortie { [PreserveSig] int Activate(ref Guid id, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
[ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IF1eGestion { [PreserveSig] int A(); [PreserveSig] int B(); [PreserveSig] int GetSessionEnumerator(out IF1eSessions s); }
[ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IF1eSessions { [PreserveSig] int GetCount(out int n); [PreserveSig] int GetSession(int i, [MarshalAs(UnmanagedType.IUnknown)] out object s); }
[ComImport, Guid("BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IF1eSession { [PreserveSig] int GetState(out int e); [PreserveSig] int B(); [PreserveSig] int C(); [PreserveSig] int D(); [PreserveSig] int E(); [PreserveSig] int F(); [PreserveSig] int G(); [PreserveSig] int H(); [PreserveSig] int I(); [PreserveSig] int J(); [PreserveSig] int K(); [PreserveSig] int GetProcessId(out uint p); }
[ComImport, Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IF1eVolume { [PreserveSig] int SetMasterVolume(float v, ref Guid c); [PreserveSig] int GetMasterVolume(out float v); [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool m, ref Guid c); [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool m); }
public static class F1eSon {
  // toutes les sorties audio : la musique ne passe pas toujours par la meme que le jeu
  public static int Regler(int pas, string[] noms) {
    var tous = new List<IF1eVolume>(); var actifs = new List<IF1eVolume>();
    IF1eSorties sorties; uint n;
    if (((IF1eEnumerateur)(object)new F1eEnumerateur()).EnumAudioEndpoints(0, 1, out sorties) != 0 || sorties.GetCount(out n) != 0) return -1;
    for (uint d = 0; d < n; d++) {
      IF1eSortie s; object o; IF1eSessions l; int c; var id = typeof(IF1eGestion).GUID;
      if (sorties.Item(d, out s) != 0 || s.Activate(ref id, 23, IntPtr.Zero, out o) != 0) continue;
      if (((IF1eGestion)o).GetSessionEnumerator(out l) != 0 || l.GetCount(out c) != 0) continue;
      for (int i = 0; i < c; i++) {
        object x; uint pid; int etat; string nom;
        if (l.GetSession(i, out x) != 0) continue;
        var se = x as IF1eSession; var vo = x as IF1eVolume;
        if (se == null || vo == null || se.GetProcessId(out pid) < 0 || pid == 0) continue;
        try { nom = System.Diagnostics.Process.GetProcessById((int)pid).ProcessName; } catch { continue; }
        if (Array.FindIndex(noms, y => string.Equals(y, nom, StringComparison.OrdinalIgnoreCase)) < 0) continue;
        tous.Add(vo); if (se.GetState(out etat) == 0 && etat == 1) actifs.Add(vo);
      }
    }
    if (actifs.Count > 0) tous = actifs;
    if (tous.Count == 0) return -1;
    float v = 0; var moi = Guid.Empty;
    foreach (var s in tous) { float a; bool m; s.GetMasterVolume(out a); s.GetMute(out m); if (!m) v = Math.Max(v, a); }
    int cible = Math.Max(0, Math.Min(100, (int)Math.Round(v * 100) + pas));
    if (pas != 0) foreach (var s in tous) { s.SetMasterVolume(cible / 100f, ref moi); if (pas > 0) s.SetMute(false, ref moi); }
    return cible;
  }
}
'@
while ($null -ne ($l = [Console]::In.ReadLine())) {
  $r = -1
  try { $p = $l.Trim().Split('|'); $r = [F1eSon]::Regler([int]$p[0], [string[]]$p[1..($p.Length - 1)]) } catch { $r = -1 }
  [Console]::Out.WriteLine($r)
  [Console]::Out.Flush()
}
