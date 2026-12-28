[CmdletBinding()]
param([Parameter(Mandatory)][string]$Launcher,[Parameter(Mandatory)][string]$Work,[Parameter(Mandatory)][string]$Output,[string]$MakeNsis='makensis.exe')
$ErrorActionPreference='Stop'
$root=Split-Path $PSScriptRoot
$exe=Get-Item -LiteralPath $Launcher
$Work=[IO.Path]::GetFullPath($Work); $Output=[IO.Path]::GetFullPath($Output)
if(Test-Path -LiteralPath $Work){throw "Work must be a NEW folder: $Work"}
$names=@('UltraLauncher-1.5.0-Setup-x64.exe','UltraLauncher-1.5.0-Portable-x64.zip','SHA256SUMS.txt')
foreach($n in $names){if(Test-Path -LiteralPath (Join-Path $Output $n)){throw "Existing output: $n"}}
$null=New-Item -ItemType Directory -Force -Path $Output
$null=New-Item -ItemType Directory -Path $Work
$pl=Join-Path $Work 'payload'; $null=New-Item -ItemType Directory -Path $pl
Copy-Item -LiteralPath $exe.FullName -Destination "$pl\Ultra Launcher.exe"
foreach($n in @('LICENSE','CHANGELOG.md','THIRD-PARTY.md','third-party')){Copy-Item -LiteralPath (Join-Path $root $n) -Destination $pl -Recurse}
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'START-HERE.md') -Destination "$pl\README.md"
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'ultra-portable.txt') -Destination $pl
$uninstall=@(Get-ChildItem -LiteralPath $pl -Recurse -File | Sort-Object FullName | ForEach-Object {'Delete "$INSTDIR\'+$_.FullName.Substring($pl.Length+1)+'"'})
$uninstall+=@(Get-ChildItem -LiteralPath $pl -Recurse -Directory | Sort-Object FullName -Descending | ForEach-Object {'RMDir "$INSTDIR\'+$_.FullName.Substring($pl.Length+1)+'"'})
[IO.File]::WriteAllLines("$Work\payload-uninstall.nsh",[string[]]$uninstall,[Text.Encoding]::UTF8)
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'UltraLauncher.nsi') -Destination $Work
Push-Location $Work
try{& $MakeNsis '/INPUTCHARSET' 'UTF8' "/DPAYLOAD=$pl" "/DOUTPUT=$Output\$($names[0])" 'UltraLauncher.nsi';if($LASTEXITCODE -ne 0){throw "makensis: $LASTEXITCODE"}}finally{Pop-Location}
Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::CreateFromDirectory($pl,"$Output\$($names[1])",[IO.Compression.CompressionLevel]::Optimal,$false)
$lines=@($names[0..1] | ForEach-Object {$sha=(Get-FileHash -LiteralPath (Join-Path $Output $_) -Algorithm SHA256).Hash.ToLowerInvariant(); "$sha  $_"})
[IO.File]::WriteAllLines((Join-Path $Output $names[2]),[string[]]$lines,[Text.Encoding]::ASCII)