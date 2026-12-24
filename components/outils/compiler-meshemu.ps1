param([string]$Cible = "$PSScriptRoot\..\target-meshemu", [string]$Paquet = "$PSScriptRoot\..\paquet\bin", [switch]$SansAvx2)
# Compile le patch mesh shaders depuis meshemu\ : d3d12.dll (proxy, C++) et meshemu-conv.exe (Rust).
# Prerequis : Visual Studio Build Tools (C++ x64, ml64), Windows SDK (dxc.exe), Rust.
# d3d12.dll : /O2 /GL /arch:AVX2 + LTCG (comme le pack) ; -SansAvx2 pour un vieux processeur. PDB nomme sans chemin.
$ErrorActionPreference = 'Stop'
$env:PATH = "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer;$env:PATH"  # vcvars64.bat appelle vswhere.exe
$me = (Resolve-Path "$PSScriptRoot\..\meshemu").Path
New-Item -ItemType Directory -Force $Cible, "$Paquet\meshemu\tools" | Out-Null
$Cible = (Resolve-Path $Cible).Path
$dxc = Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\bin\*\x64\dxc.exe" -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | Select-Object -First 1 -ExpandProperty FullName
if (-not $dxc) { throw 'dxc.exe introuvable : installer le Windows SDK.' }

# 1. d3d12.dll
$out = Join-Path $Cible 'proxy'; New-Item -ItemType Directory -Force $out | Out-Null
Copy-Item "$me\proxy\*" $out -Force
Push-Location $out
try {
  & $dxc -nologo -T vs_6_0 -E main nullvs.hlsl -Fo nullvs.dxil; if ($LASTEXITCODE) { throw 'dxc' }
  $hex = ([IO.File]::ReadAllBytes("$out\nullvs.dxil") | ForEach-Object { '0x{0:x2}' -f $_ }) -join ','
  [IO.File]::WriteAllText("$out\nullvs.h", "#pragma once`nstatic const unsigned char kNullVs[] = {$hex};`n")
  $arch = if ($SansAvx2) { '' } else { '/arch:AVX2' }
  $cmd = "ml64 /nologo /c /Fo exports.obj exports.asm && ml64 /nologo /c /Fo genhooks.obj genhooks.asm && cl /nologo /LD /O2 /Oi /GL /Gy /Gw $arch /DNDEBUG /Zi /EHsc /std:c++17 /W3 /D_CRT_SECURE_NO_WARNINGS /d1trimfile:`"$out\\`" proxy.cpp exports.obj genhooks.obj /Fe:d3d12.dll /link /DEF:d3d12.def /DEBUG /PDBALTPATH:%%_PDB%% /OPT:REF /OPT:ICF /LTCG"
  $vs = & "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe" -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
  [IO.File]::WriteAllText("$out\b.cmd", "@echo off`r`ncall `"$vs\VC\Auxiliary\Build\vcvars64.bat`" >nul`r`ncd /d `"%~dp0`"`r`n$cmd`r`n")
  & cmd /c "`"$out\b.cmd`"" 2>&1 | Where-Object { $_ -match ' error |d3d12\.dll' } | Select-Object -First 20
  if (-not (Test-Path "$out\d3d12.dll")) { throw 'pas de d3d12.dll' }
  Copy-Item "$out\d3d12.dll" "$Paquet\d3d12.dll" -Force
} finally { Pop-Location }

# 2. meshemu-conv.exe
$cargoHome = if ($env:CARGO_HOME) { $env:CARGO_HOME } else { "$env:USERPROFILE\.cargo" }
$env:PATH = "$cargoHome\bin;$env:PATH"
$env:RUSTFLAGS = "--remap-path-prefix=$cargoHome=/cargo --remap-path-prefix=$me=/src --remap-path-prefix=$Cible=/target -C link-arg=/PDBALTPATH:%_PDB%"
$env:CARGO_TARGET_DIR = Join-Path $Cible 'conv'
Push-Location "$me\conv"
try {
  cmd /c "cargo build --release 2>&1" | Select-Object -Last 5
  if ($LASTEXITCODE) { throw "cargo : code $LASTEXITCODE" }
  Copy-Item (Join-Path $env:CARGO_TARGET_DIR 'release\meshemu-conv.exe') "$Paquet\meshemu\tools\meshemu-conv.exe" -Force
} finally { Pop-Location }
foreach ($f in "$Paquet\d3d12.dll", "$Paquet\meshemu\tools\meshemu-conv.exe") { '{0}  {1}' -f (Get-FileHash $f -Algorithm SHA256).Hash.Substring(0, 12), $f }
& "$PSScriptRoot\scan-perso.ps1" -Chemins "$Paquet\d3d12.dll", "$Paquet\meshemu\tools\meshemu-conv.exe"
