param(
  [Parameter(Mandatory = $true)][int]$fromX,
  [Parameter(Mandatory = $true)][int]$fromY,
  [Parameter(Mandatory = $true)][int]$toX,
  [Parameter(Mandatory = $true)][int]$toY
)

Add-Type @"
using System;
using System.Runtime.InteropServices;
public class MouseOps {
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr value);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint dx, uint dy, uint data, int extra);
}
"@

[MouseOps]::SetProcessDpiAwarenessContext([IntPtr](-4)) | Out-Null

[MouseOps]::SetCursorPos($fromX, $fromY) | Out-Null
Start-Sleep -Milliseconds 150
[MouseOps]::mouse_event(2, 0, 0, 0, 0)
Start-Sleep -Milliseconds 120
for ($i = 1; $i -le 20; $i++) {
  $x = [int]($fromX + ($toX - $fromX) * $i / 20)
  $y = [int]($fromY + ($toY - $fromY) * $i / 20)
  [MouseOps]::SetCursorPos($x, $y) | Out-Null
  Start-Sleep -Milliseconds 15
}
Start-Sleep -Milliseconds 120
[MouseOps]::mouse_event(4, 0, 0, 0, 0)
Start-Sleep -Milliseconds 200
Write-Output "dragged $fromX,$fromY -> $toX,$toY"