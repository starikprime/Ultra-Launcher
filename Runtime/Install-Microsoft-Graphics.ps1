[CmdletBinding()]
param([string]$OfflinePackage)
$ErrorActionPreference='Stop'
$root=Join-Path $PSScriptRoot 'UltraCore'
if(!(Test-Path -LiteralPath (Join-Path $root 'UltraCore.exe') -PathType Leaf)){throw 'Ultra Core not found. Run this script from the installed launcher folder.'}
$expected='70A6D47D335B4A15180544C01A35B84474522A369DC582D85FE057313A3AEAA0'
$vendor='https://www.nuget.org/packages/Microsoft.Direct3D.D3D12/1.620.2'
$url='https://api.nuget.org/v3-flatcontainer/microsoft.direct3d.d3d12/1.620.2/microsoft.direct3d.d3d12.1.620.2.nupkg'
$dst=Join-Path $root 'D3D12'
$dll=Join-Path $dst 'D3D12Core.dll'
if(Test-Path -LiteralPath $dll){if((Get-FileHash -LiteralPath $dll).Hash -cne $expected){throw 'Different D3D12Core.dll already exists; no files were overwritten.'};'Microsoft runtime already verified.';return}
"Ultra Core requires the Microsoft DirectX 12 Agility SDK."
"Review Microsoft package and license terms at: $vendor"
"If you agree to those terms and want to install this runtime for this launcher, type INSTALL."
if((Read-Host 'Type INSTALL or press Enter to cancel') -cne 'INSTALL'){ 'Cancelled. No changes were made.';return }
$tmp=$null
try{
 if($OfflinePackage){$package=(Get-Item -LiteralPath $OfflinePackage).FullName}
 else{$tmp=[IO.Path]::GetTempFileName();Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $tmp -MaximumRedirection 0;$package=$tmp}
 if((Get-FileHash -LiteralPath $package).Hash -cne '70489669C2BBEAF318B62D72B0AC3E753D521387BFC848C9763791C4E920BFCC'){throw 'Microsoft package checksum did not match; nothing was installed.'}
 Add-Type -AssemblyName System.IO.Compression.FileSystem
 $z=[IO.Compression.ZipFile]::OpenRead($package)
 try{
  $entry=$z.GetEntry('build/native/bin/x64/D3D12Core.dll')
  if(!$entry -or $entry.Length -gt 30000000){throw 'Expected x64 package entry not found.'}
  $s=$entry.Open()
  try{$m=[IO.MemoryStream]::new();$s.CopyTo($m);$bytes=$m.ToArray()}finally{$s.Dispose();if($m){$m.Dispose()}}
  $h=[Security.Cryptography.SHA256]::Create()
  try{$actual=[BitConverter]::ToString($h.ComputeHash($bytes)).Replace('-','')}finally{$h.Dispose()}
  if($actual -cne $expected){throw 'Microsoft runtime hash check failed. No files installed.'}
  foreach($dir in @($root,$dst)){if((Test-Path -LiteralPath $dir) -and ((Get-Item -LiteralPath $dir).Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'Redirected install folder refused.'}}
  $null=[IO.Directory]::CreateDirectory($dst)
  $out=[IO.File]::Open($dll,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
  try{$out.Write($bytes,0,$bytes.Length)}finally{$out.Dispose()}
  'Microsoft runtime installed and verified. You can now open Ultra Launcher.'
 }finally{$z.Dispose()}
}finally{if($tmp){Remove-Item -LiteralPath $tmp -ErrorAction SilentlyContinue}}
