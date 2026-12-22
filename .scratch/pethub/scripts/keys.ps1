param(
  [Parameter(Mandatory = $true)][string]$keys
)

Add-Type @"
using System;
using System.Runtime.InteropServices;
public class KbdOps {
  [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
}
"@

$map = @{
  'ctrl'  = 0x11
  'shift' = 0x10
  'alt'   = 0x12
  'tab'   = 0x09
  'enter' = 0x0D
  'esc'   = 0x1B
  'space' = 0x20
  'left'  = 0x25
  'up'    = 0x26
  'right' = 0x27
  'down'  = 0x28
}
foreach ($ch in [char[]]'abcdefghijklmnopqrstuvwxyz') {
  $map[[string]$ch] = [int][char]::ToUpper($ch)
}
$VK = $keys.ToLower().Split('+') | ForEach-Object { $map[$_.Trim()] }
if ($VK -contains $null) { throw "unknown keys: $keys" }
$KEYUP = 2

foreach ($code in $VK) { [KbdOps]::keybd_event([byte]$code, 0, 0, [UIntPtr]::Zero) | Out-Null }
Start-Sleep -Milliseconds 60
for ($i = $VK.Count - 1; $i -ge 0; $i--) { [KbdOps]::keybd_event([byte]$VK[$i], 0, $KEYUP, [UIntPtr]::Zero) | Out-Null }
Write-Output "sent $keys"