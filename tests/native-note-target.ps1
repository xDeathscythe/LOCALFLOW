# An ordinary window with a colourful picture and a text box, for checking the floating note above it.
param([Parameter(Mandatory)][string]$TextPath)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -ReferencedAssemblies System.Windows.Forms, System.Drawing -TypeDefinition @'
using System;
using System.Drawing;
using System.IO;
using System.Windows.Forms;
public class NoteTarget : Form {
    readonly TextBox input = new TextBox { Location = new Point(20, 20), Width = 260 };
    public NoteTarget(string path) {
        Text = "Note target"; WindowState = FormWindowState.Maximized; Controls.Add(input); DoubleBuffered = true;
        input.TextChanged += (sender, args) => File.WriteAllText(path, "ready\n" + input.Text);
        Shown += (sender, args) => { Activate(); input.Focus(); File.WriteAllText(path, "ready\n"); };
        var limit = new Timer { Interval = 80000 }; limit.Tick += (sender, args) => Close(); limit.Start();
    }
    protected override void OnPaintBackground(PaintEventArgs args) {
        var colors = new[] { Color.Red, Color.Gold, Color.LimeGreen, Color.DodgerBlue, Color.MediumOrchid, Color.White };
        for (int x = 0; x * 20 < ClientSize.Width; x++) using (var brush = new SolidBrush(colors[x % colors.Length])) args.Graphics.FillRectangle(brush, x * 20, 0, 20, ClientSize.Height);
        args.Graphics.FillRectangle(Brushes.White, 0, 200, ClientSize.Width, 90);
    }
}
'@
[System.Windows.Forms.Application]::Run([NoteTarget]::new($TextPath))
