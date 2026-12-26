# Reports or photographs the floating note of the given process, or types with the real keyboard.
param([Parameter(Mandatory)][uint32]$NativeProcessId, [ValidateSet('state','keys','shot','frames','compare')][string]$Action = 'state', [string]$Keys, [string]$ImagePath, [string]$BeforePath)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Drawing;
using System.Text;
using System.Threading;
using System.Runtime.InteropServices;
public static class NoteWindow {
    delegate bool Visitor(IntPtr window, IntPtr state);
    [StructLayout(LayoutKind.Sequential)] public struct Rect { public int left, top, right, bottom; }
    [DllImport("user32.dll")] static extern bool EnumWindows(Visitor visit, IntPtr state);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint pid);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr window, StringBuilder text, int count);
    [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr window, int index);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr window, out Rect rect);
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr context);
    public static IntPtr Find(uint expected) {
        SetProcessDpiAwarenessContext(new IntPtr(-4));
        IntPtr found = IntPtr.Zero;
        EnumWindows((window, state) => { uint owner; GetWindowThreadProcessId(window, out owner); var text = new StringBuilder(256); GetWindowText(window, text, text.Capacity); if (owner == expected && text.ToString() == "LocalFlow note") found = window; return true; }, IntPtr.Zero);
        if (found == IntPtr.Zero) throw new Exception("The note window is missing");
        return found;
    }
    static string Title(IntPtr window) { var text = new StringBuilder(256); GetWindowText(window, text, text.Capacity); return text.ToString(); }
    public static object State(uint pid) {
        var window = Find(pid); Rect bounds; GetWindowRect(window, out bounds);
        return new { visible = IsWindowVisible(window), topmost = (GetWindowLong(window, -20) & 8) != 0, focused = GetForegroundWindow() == window, foreground = Title(GetForegroundWindow()), width = bounds.right - bounds.left, height = bounds.bottom - bounds.top };
    }
    public static void Shot(uint pid, string path) {
        Rect bounds; GetWindowRect(Find(pid), out bounds);
        using (var image = new Bitmap(bounds.right - bounds.left + 40, bounds.bottom - bounds.top + 40)) { using (var graphics = Graphics.FromImage(image)) graphics.CopyFromScreen(bounds.left - 20, bounds.top - 20, 0, 0, image.Size); image.Save(path); }
    }
    [DllImport("user32.dll")] static extern uint GetDpiForSystem();
    static double Scale() { return GetDpiForSystem() / 96.0; }
    static int Difference(Color a, Color b) { return Math.Max(Math.Abs(a.R - b.R), Math.Max(Math.Abs(a.G - b.G), Math.Abs(a.B - b.B))); }
    // Two pictures of Shot: the largest change on the outer edge of the window, and the changed share of all pixels.
    public static object Compare(string before, string after) {
        using (var a = new Bitmap(before)) using (var b = new Bitmap(after)) {
            int edge = 0, changed = 0, total = 0, left = 21, top = 21, right = a.Width - 22, bottom = a.Height - 22;
            for (int x = left; x <= right; x += 3) { edge = Math.Max(edge, Difference(a.GetPixel(x, top), b.GetPixel(x, top))); edge = Math.Max(edge, Difference(a.GetPixel(x, bottom), b.GetPixel(x, bottom))); }
            for (int y = top; y <= bottom; y += 3) { edge = Math.Max(edge, Difference(a.GetPixel(left, y), b.GetPixel(left, y))); edge = Math.Max(edge, Difference(a.GetPixel(right, y), b.GetPixel(right, y))); }
            for (int x = 0; x < a.Width; x += 3) for (int y = 0; y < a.Height; y += 3) { total++; if (Difference(a.GetPixel(x, y), b.GetPixel(x, y)) > 12) changed++; }
            // The corners of the note's box, 10 logical pixels inside the window, lie outside its rounded outline.
            int corner = 0, inset = (int)Math.Round(10 * Scale());
            foreach (int x in new[] { left - 1 + inset, right + 1 - inset }) foreach (int y in new[] { top - 1 + inset, bottom + 1 - inset }) corner = Math.Max(corner, Difference(a.GetPixel(x, y), b.GetPixel(x, y)));
            return new { edge = edge, corner = corner, changed = 100 * changed / total };
        }
    }
    public static void Frames(uint pid, string path) { for (int i = 0; i < 24; i++) { Shot(pid, path.Replace(".png", "-" + i.ToString("00") + ".png")); Thread.Sleep(15); } }
}
'@
switch ($Action) {
    'state' { [NoteWindow]::State($NativeProcessId) | ConvertTo-Json -Compress }
    'keys' { [System.Windows.Forms.SendKeys]::SendWait($Keys) }
    'shot' { [NoteWindow]::Shot($NativeProcessId, $ImagePath) }
    'compare' { [NoteWindow]::Shot($NativeProcessId, $ImagePath); [NoteWindow]::Compare($BeforePath, $ImagePath) | ConvertTo-Json -Compress }
    'frames' { [void][NoteWindow]::Find($NativeProcessId); Write-Output 'started'; [NoteWindow]::Frames($NativeProcessId, $ImagePath) }
}
