#Requires -Version 7.2
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Launcher,
    [Parameter(Mandatory)][string]$Core,
    [Parameter(Mandatory)][string]$Output,
    [string]$MakeNsis='makensis.exe',
    [switch]$CheckOnly
)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$assets=Join-Path $root 'Runtime'
$output=[IO.Path]::GetFullPath($Output, $PWD.Path)
$launcher=(Get-Item -LiteralPath $Launcher).FullName
$core=(Get-Item -LiteralPath $Core).FullName
function Get-UltraId($Path) {
    $bin=[Text.Encoding]::ASCII.GetString([IO.File]::ReadAllBytes($Path))
    if (!$bin.StartsWith('MZ')) {throw "Not a Windows executable $Path"}
    $ids=@([regex]::Matches($bin,'ULTRA-BUILD-ID:([a-f0-9]{12}-[0-9]{14});') |
        ForEach-Object {$_.Groups[1].Value} | Sort-Object -Unique)
    if ($ids.Count -ne 1) {throw "Missing or ambiguous build ID $Path"}
    $ids[0]
}
$stamp=Get-UltraId $core
if ((Get-UltraId $launcher) -cne $stamp) {throw 'Build IDs do not match'}
$map=@{}
foreach ($line in Get-Content -LiteralPath "$PSScriptRoot\UltraAssets.sha256") {
    if($line -cnotmatch '^([A-F0-9]{64})  ([a-zA-Z0-9 ._()+/-]+)$'){throw "Invalid entry $line"}
    $path=$Matches[2]
    $hash=$Matches[1]
    if($path -match '(^/|//|/$|(^|/)\.\.?(/|$)|[ .](/|$)|(^|/)(profiles|cache|saves|logs|mods|webview|data|MFG-Unlocker)(/|$)|\.exe$)' -or $map.ContainsKey($path)){throw "Invalid name $path"}
    if((Get-FileHash -LiteralPath (Join-Path $assets $path)).Hash -cne $hash){throw "Changed asset $path"}
    $map[$path]=$hash
}
foreach($required in 'ultra-portable.txt','UltraCore/SDL3.dll','UltraCore/D3D12/D3D12Core.dll','Notices/THIRD-PARTY.md','LICENSE.txt','Install-Microsoft-Graphics.cmd') {
    if(!$map.ContainsKey($required)){throw "Missing $required"}
}
$exe=@{'UltraCore/UltraCore.exe'=$core;'Ultra Launcher.exe'=$launcher}
foreach($key in $exe.Keys){$map[$key]=(Get-FileHash -LiteralPath $exe[$key]).Hash}
"Verified $($map.Count) files for $stamp"
if ($CheckOnly){return}
if (Test-Path -LiteralPath $output){throw 'Choose a new output directory'}
$compiler=(Get-Command $MakeNsis -CommandType Application).Source
$payload=Join-Path $output 'Portable'
[IO.Directory]::CreateDirectory($payload) | Out-Null
$checks=foreach ($path in ($map.Keys | Sort-Object)) {
    $src=if ($exe.ContainsKey($path)) {$exe[$path]} else {Join-Path $assets $path}
    $dst=Join-Path $payload $path
    [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($dst)) | Out-Null
    [IO.File]::Copy($src,$dst,$false)
    if ((Get-FileHash -LiteralPath $dst).Hash -cne $map[$path]){throw "Failed to verify $path"}
    "$($map[$path])  $path"
}
[IO.File]::WriteAllLines("$payload\SHA256SUMS.txt",[string[]]$checks,[Text.UTF8Encoding]::new($false))
$uninstall=@(Get-ChildItem -LiteralPath $payload -Recurse -File | Sort-Object FullName | ForEach-Object {'Delete "$INSTDIR\'+[IO.Path]::GetRelativePath($payload,$_.FullName)+'"'})
$uninstall+=@(Get-ChildItem -LiteralPath $payload -Recurse -Directory | Sort-Object FullName -Descending | ForEach-Object {'RMDir "$INSTDIR\'+[IO.Path]::GetRelativePath($payload,$_.FullName)+'"'})
[IO.File]::WriteAllLines("$output\payload-uninstall.nsh",[string[]]$uninstall,[Text.UTF8Encoding]::new($true))
$base=Join-Path $output 'UltraLauncher-1.5.0'
& $compiler '/V2' '/INPUTCHARSET' 'UTF8' "/DPAYLOAD=$payload" "/DOUTPUT=$base-Setup-x64.exe" "/DUNINSTALL_LIST=$output\payload-uninstall.nsh" "$PSScriptRoot\UltraLauncher.nsi"
if($LASTEXITCODE){throw 'NSIS failed'}
[IO.Compression.ZipFile]::CreateFromDirectory($payload,"$base-Portable-x64.zip",[IO.Compression.CompressionLevel]::Optimal,$false)
Get-FileHash -LiteralPath "$base-Setup-x64.exe","$base-Portable-x64.zip"
