# Reports or photographs the floating note of the given process, or types with the real keyboard.
param([Parameter(Mandatory)][uint32]$NativeProcessId, [ValidateSet('state','keys','shot','frames')][string]$Action = 'state', [string]$Keys, [string]$ImagePath)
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
    [DllImport("user32.dll")] static extern int GetWindowRgnBox(IntPtr window, out Rect rect);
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
        var window = Find(pid); Rect bounds, region; GetWindowRect(window, out bounds); int kind = GetWindowRgnBox(window, out region);
        return new { visible = IsWindowVisible(window), topmost = (GetWindowLong(window, -20) & 8) != 0, focused = GetForegroundWindow() == window, foreground = Title(GetForegroundWindow()),
            width = bounds.right - bounds.left, height = bounds.bottom - bounds.top, region = kind == 0 ? null : new[] { region.left, region.top, region.right, region.bottom } };
    }
    public static void Shot(uint pid, string path) {
        Rect bounds; GetWindowRect(Find(pid), out bounds);
        using (var image = new Bitmap(bounds.right - bounds.left + 40, bounds.bottom - bounds.top + 40)) { using (var graphics = Graphics.FromImage(image)) graphics.CopyFromScreen(bounds.left - 20, bounds.top - 20, 0, 0, image.Size); image.Save(path); }
    }
    public static void Frames(uint pid, string path) { for (int i = 0; i < 24; i++) { Shot(pid, path.Replace(".png", "-" + i.ToString("00") + ".png")); Thread.Sleep(15); } }
}
'@
switch ($Action) {
    'state' { [NoteWindow]::State($NativeProcessId) | ConvertTo-Json -Compress }
    'keys' { [System.Windows.Forms.SendKeys]::SendWait($Keys) }
    'shot' { [NoteWindow]::Shot($NativeProcessId, $ImagePath) }
    'frames' { [void][NoteWindow]::Find($NativeProcessId); Write-Output 'started'; [NoteWindow]::Frames($NativeProcessId, $ImagePath) }
}
