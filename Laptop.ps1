#Requires -Version 7.2
[CmdletBinding()]
param(
    [ValidateSet('Check','UI','Env')][string]$Action = 'Check',
    [ValidateRange(1,64)][int]$Jobs = 2,
    [string]$PnpmScript
)
$ErrorActionPreference = 'Stop'
if (!$IsWindows -or [Runtime.InteropServices.RuntimeInformation]::ProcessArchitecture -ne 'X64') {
    throw 'Use PowerShell 7 x64 on Windows x64.'
}
function Invoke-UltraLaptopCommand {
    param([string]$Program, [string[]]$Arguments)
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Program failed ($LASTEXITCODE)" }
}
if ($Action -eq 'UI') {
    if ((node -p 'process.versions.node.split(".")[0]') -ne '24') { throw 'Use Node.js 24.' }
    $pm = 'pnpm.cmd'
    $pmArgs = @()
    if ($PnpmScript) {
        $pm = 'node'
        $pmArgs = @((Get-Item -LiteralPath $PnpmScript).FullName)
    }
    Push-Location "$PSScriptRoot\Launcher\launcher"
    try {
        $version = Invoke-UltraLaptopCommand $pm ($pmArgs + '--version')
        if ($version -ne '10.25.0') { throw 'Install pnpm 10.25.0 with npm install -g pnpm@10.25.0' }
        Invoke-UltraLaptopCommand $pm ($pmArgs + @('install','--frozen-lockfile'))
        Invoke-UltraLaptopCommand node @('node_modules/typescript/bin/tsc','--noEmit')
        Invoke-UltraLaptopCommand node @('--test','--test-concurrency=2','tests/*.test.mjs')
        Invoke-UltraLaptopCommand node @('node_modules/vite/bin/vite.js','build')
    } finally { Pop-Location }
    return
}
if ($Action -eq 'Check') {
    foreach ($tool in 'git','node','pnpm.cmd','rustup','rustc','cargo','cl','link','rc','dxc','cmake','ninja') {
        $path = (Get-Command "$tool" -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1).Source
        if (!$path) { $path = 'not in PATH' }
        "$tool  $path"
    }
    return
}
# Dot-source this action in a VS x64 developer session. Keep all settings process-local.
if ($env:VSCMD_ARG_TGT_ARCH -ne 'x64' -or !$env:INCLUDE -or !$env:LIB) { throw 'Start in the VS x64 Native Tools Command Prompt, then run pwsh.' }
$env:RUSTUP_TOOLCHAIN = '1.98.1-x86_64-pc-windows-msvc'
foreach ($tool in 'git','cl','link','rc','dxc','rustc','cargo','cmake','ninja') {
    $null = Get-Command "$tool.exe" -CommandType Application -ErrorAction Stop
}
$env:CC = (Get-Command cl.exe).Source
$env:CXX = $env:CC
$env:CARGO_TARGET_X86_64_PC_WINDOWS_MSVC_LINKER = (Get-Command link.exe).Source
$env:RC = (Get-Command rc.exe).Source
$env:DXC = (Get-Command dxc.exe).Source
$env:CARGO_BUILD_JOBS = "$Jobs"
$env:CARGO_INCREMENTAL = '0'
$env:CARGO_PROFILE_RELEASE_LTO = 'false'
$env:CARGO_PROFILE_RELEASE_CODEGEN_UNITS = '16'
$project = $PSScriptRoot
$revision = if (Test-Path -LiteralPath (Join-Path $project '.git')) { Invoke-UltraLaptopCommand git @('-C',$project,'rev-parse','--short=12','HEAD') } else { [guid]::NewGuid().ToString('N').Substring(0,12) }
$env:ULTRA_SOURCE_COMMIT = $revision
$env:ULTRA_BUILD_ID = $revision.Substring(0,12) + '-' + [DateTime]::UtcNow.ToString('yyyyMMddHHmmss')
$env:TEMP = [IO.Directory]::CreateDirectory("$project\.local\temp").FullName
$env:TMP = $env:TEMP
$env:TMPDIR = $env:TEMP
Invoke-UltraLaptopCommand rustc @('--version')
foreach ($dir in 'Core','Launcher\launcher\src-tauri') {
    Push-Location (Join-Path $project $dir)
    try { Invoke-UltraLaptopCommand cargo @('metadata','--no-deps','--locked','--format-version','1') | Out-Null }
    finally { Pop-Location }
}
"Rust workspace metadata OK. Build $env:ULTRA_BUILD_ID, jobs $env:CARGO_BUILD_JOBS."

