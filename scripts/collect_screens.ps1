# Saves the game's picture (240 x 160) from the mGBA window while somebody plays, with the buttons
# held at that moment, so that AI Assist's vision models can learn a new game.
# It only looks at the screen: the game, its saves and mGBA's settings are not touched, and nothing
# leaves this computer. Pictures are only taken while mGBA is the window in front.
#   powershell -ExecutionPolicy Bypass -File collect_screens.ps1 -Out "$env:APPDATA\VoiceHelper\screens\minish" -Minutes 20
param([Parameter(Mandatory)][string]$Out, [double]$Minutes = 20, [int]$PerSecond = 10)
$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force $Out | Out-Null

Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System; using System.Drawing; using System.Drawing.Imaging; using System.Runtime.InteropServices; using System.Text;
public static class Grab {
    [StructLayout(LayoutKind.Sequential)] public struct R { public int l, t, r, b; }
    [StructLayout(LayoutKind.Sequential)] public struct P { public int x, y; }
    [StructLayout(LayoutKind.Sequential)] public struct Pad { public uint packet; public ushort buttons; public byte lt, rt; public short lx, ly, rx, ry; }
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowTextW(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr h, out R r);
    [DllImport("user32.dll")] static extern bool ClientToScreen(IntPtr h, ref P p);
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    [DllImport("xinput1_4.dll")] static extern uint XInputGetState(uint i, out Pad p);
    static int[] last;
    public static void Start() { SetProcessDPIAware(); }

    public static int Buttons() {
        int all = 0;
        for (uint i = 0; i < 4; i++) { Pad p; if (XInputGetState(i, out p) == 0) all |= p.buttons; }
        return all;
    }

    // null: mGBA isn't in front, or the picture is the same as last time
    public static Bitmap Take() {
        IntPtr h = GetForegroundWindow(); StringBuilder s = new StringBuilder(256); GetWindowTextW(h, s, 256);
        if (!s.ToString().StartsWith("mGBA - ")) return null;
        R r; P at = new P(); GetClientRect(h, out r); ClientToScreen(h, ref at);
        int w = r.r, ht = r.b;
        if (w < 240 || ht < 160) return null;
        int[] a = new int[w * ht];
        using (Bitmap full = new Bitmap(w, ht, PixelFormat.Format32bppRgb)) {
            using (Graphics g = Graphics.FromImage(full)) g.CopyFromScreen(at.x, at.y, 0, 0, new Size(w, ht));
            BitmapData d = full.LockBits(new Rectangle(0, 0, w, ht), ImageLockMode.ReadOnly, PixelFormat.Format32bppRgb);
            Marshal.Copy(d.Scan0, a, 0, a.Length); full.UnlockBits(d);
        }
        int bar = Bar(a, w, ht);
        double scale = Math.Min(w / 240.0, (ht - bar) / 160.0);
        double pw = Math.Round(240 * scale), ph = Math.Round(160 * scale);
        int left = (int)(w - pw) / 2, top = bar + (int)(ht - bar - ph) / 2;
        int[] small = new int[240 * 160]; bool same = last != null;
        for (int y = 0; y < 160; y++) for (int x = 0; x < 240; x++) {
            int c = a[(top + (int)((y + .5) * ph / 160)) * w + left + (int)((x + .5) * pw / 240)] | unchecked((int)0xFF000000);
            small[y * 240 + x] = c; if (same && last[y * 240 + x] != c) same = false;
        }
        if (same) return null;
        last = small;
        Bitmap b = new Bitmap(240, 160, PixelFormat.Format32bppRgb);
        BitmapData o = b.LockBits(new Rectangle(0, 0, 240, 160), ImageLockMode.WriteOnly, PixelFormat.Format32bppRgb);
        Marshal.Copy(small, 0, o.Scan0, small.Length); b.UnlockBits(o);
        return b;
    }

    // Height of mGBA's menu bar: the rows at the top that are one plain colour in the right third (as in capture.py)
    static int Bar(int[] a, int w, int h) {
        int spare = (int)Math.Round(h - w * 160 / 240.0);
        if (Math.Abs(spare) <= 1) return 0;
        int k = a[2 * w + w - 4], bar = 0;
        for (int y = 3; y < Math.Min(h, 90) && bar == 0; y++)
            for (int x = w * 2 / 3; x < w; x++) if (Far(a[y * w + x], k)) { bar = y; break; }
        if (bar < 16 || (k & 255) + (k >> 8 & 255) + (k >> 16 & 255) < 12) bar = spare >= 16 && spare < 90 ? spare : 0;
        return bar;
    }
    static bool Far(int p, int q) {
        return Math.Abs((p & 255) - (q & 255)) + Math.Abs((p >> 8 & 255) - (q >> 8 & 255)) + Math.Abs((p >> 16 & 255) - (q >> 16 & 255)) >= 12;
    }
}
'@

[Grab]::Start()
$run = Get-Date -Format "yyyyMMdd-HHmmss"
$log = [IO.StreamWriter]::new((Join-Path $Out "$run.csv"))
$log.WriteLine("ms,picture,buttons")         # buttons: the controller's bits (1 up, 2 down, 4 left, 8 right, 4096 A, 8192 B...)
$clock = [Diagnostics.Stopwatch]::StartNew()
$n = 0
try {
    while ($clock.Elapsed.TotalMinutes -lt $Minutes) {
        $began = $clock.ElapsedMilliseconds
        $picture = [Grab]::Take()
        $name = ""
        if ($null -ne $picture) {
            $n++
            $name = "$run-{0:d6}.png" -f $n
            $picture.Save((Join-Path $Out $name), [Drawing.Imaging.ImageFormat]::Png)
            $picture.Dispose()
        }
        $log.WriteLine("$began,$name,$([Grab]::Buttons())")
        Start-Sleep -Milliseconds ([Math]::Max(1, 1000 / $PerSecond - ($clock.ElapsedMilliseconds - $began)))
    }
} finally { $log.Dispose() }
Write-Host "$n pictures in $Out"
