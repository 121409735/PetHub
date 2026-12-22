param(
  [Parameter(Mandatory = $true)][int]$x,
  [Parameter(Mandatory = $true)][int]$y,
  [Parameter(Mandatory = $true)][int]$w,
  [Parameter(Mandatory = $true)][int]$h,
  [Parameter(Mandatory = $true)][string]$out
)

Add-Type @"
using System;
using System.Runtime.InteropServices;
public class DpiOps {
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr value);
}
"@
[DpiOps]::SetProcessDpiAwarenessContext([IntPtr](-4)) | Out-Null
Add-Type -AssemblyName System.Drawing
$bmp = New-Object System.Drawing.Bitmap $w, $h
$graphics = [System.Drawing.Graphics]::FromImage($bmp)
$graphics.CopyFromScreen($x, $y, 0, 0, $bmp.Size)
$bmp.Save($out, [System.Drawing.Imaging.ImageFormat]::Png)
$graphics.Dispose()
$bmp.Dispose()
Write-Output $out