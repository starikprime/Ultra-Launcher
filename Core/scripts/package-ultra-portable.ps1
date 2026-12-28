<#
.SYNOPSIS
Assemble a local Windows x64 portable Ultra Launcher release from paired release builds.
.DESCRIPTION
Verifies exact executable pairing and the vendor runtime allowlist before writing.
Does not collect game files, saves, caches, downloaded plugins, or credentials.
This bundle is for local use. Check third-party redistribution terms separately.
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$LauncherRelease,
    [Parameter(Mandatory)][string]$CoreRelease,
    [Parameter(Mandatory)][string]$Output,
    [Parameter(Mandatory)][ValidatePattern('^[0-9a-f]{12}-[0-9]{14}$')][string]$BuildId,
    [string]$MfgRelease,
    [switch]$CheckOnly
)
$ErrorActionPreference = 'Stop'
$root = (Get-Item -LiteralPath (Join-Path $PSScriptRoot '..')).FullName
$outputRoot = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Output)
if (Test-Path -LiteralPath $outputRoot) { throw "Output path already exists: $outputRoot" }

function Get-Identity([string]$File) {
    $text = [Text.Encoding]::ASCII.GetString([IO.File]::ReadAllBytes($File))
    $ids = @([regex]::Matches($text, 'ULTRA-BUILD-ID:([a-f0-9]{12}-[0-9]{14});') |
        ForEach-Object { $_.Groups[1].Value } | Select-Object -Unique)
    if ($ids.Count -ne 1 -or $ids[0] -cne $BuildId) { throw "Wrong build identity: $File" }
}

$launcher = (Get-Item -LiteralPath (Join-Path $LauncherRelease 'ultra-launcher.exe')).FullName
$coreRoot = (Get-Item -LiteralPath $CoreRelease).FullName
$core = (Get-Item -LiteralPath (Join-Path $coreRoot 'UltraCore.exe')).FullName
Get-Identity $launcher
Get-Identity $core

$vendor = [ordered]@{
    'D3D12\D3D12Core.dll' = '70A6D47D335B4A15180544C01A35B84474522A369DC582D85FE057313A3AEAA0'
    'D3D12\LICENSE.txt' = 'C30B054818F141F016901BBB6260069BED3BDB0EE30BBAD52F389258EC1A50AF'
    'D3D12\LICENSE-CODE.txt' = '903DF5512F7D02609FED0C780A9B704F5A3EEB6E4D84EBE42A29845C81899A3C'
    'SDL3.dll' = '66844F10251CC1C10619ED5D8E4E3224F564900EE6D69BA87D63DE782ADDAE40'
    'sdl3-license.txt' = '1C040B8271B37E5076359F8FD54240E371114112924D2DF81EF87C7D6A1DFDFD'
    'fsr\amd_fidelityfx_loader_dx12.dll' = 'E2191D3C0828BE45EB8AFFD4E3EC0378F2293ADC345B772A7170EDCF3B021ECB'
    'fsr\amd_fidelityfx_framegeneration_dx12.dll' = 'E6843252F58B0341A0D80F6A20BC0D840643EE95BC48C22CAC08745344577BB6'
    'fsr\amd_fidelityfx_upscaler_dx12.dll' = 'AAD4FCCCCB29084A655F9A4F9F613BD22C8C03FB4A0F8840148CC6543B4CCACE'
    'dlss\nvngx_dlss.dll' = 'D00B5B0AB29C3CA101B70C3A5ECB3A01B7EF33766A3383A28A18623083E6123E'
    'streamline\sl.interposer.dll' = 'B1D7395AEBD7B9722841D64DCF7433680020B6A8E421F851C16D5BA0C2182EDF'
    'streamline\sl.common.dll' = '38EEA3B4209AFC455636EA372B5933D65FCC13BECEC6C84D101DCFC4D8648F75'
    'streamline\sl.dlss_g.dll' = '3ED9538DF724993BEA8A050195A6A78B9C8C8A566D5B05ADE477AAB3C390E90F'
    'streamline\sl.reflex.dll' = '443577E869352436FF7EC8F4D9C90418D3E95368436CE219261E0F4F07A38122'
    'streamline\sl.pcl.dll' = '5698C38E722318681F215C9FE68E45B9BEDD51378ACC699D8EEE26E961E57770'
    'streamline\nvngx_dlssg.dll' = '8D59D49B36410DD6B62FEF2503A5871D347415BD85D943FA0848563A95DD50C7'
    'xess\libxess.dll' = '251659DD84A3E84DE67C886A4186E01F3ECA49B00641906FE38BB6B807E5D5B7'
    'xess\libxess_fg.dll' = 'EC5E0C65E075570C6EDE72618BB666D0BE0C2E10B2EA9762C0FE8CB8E375AB27'
    'xess\libxell.dll' = 'D2030DCD694FDA8F2EC7E044B13E6DB8F0B56D4BA9113A5EFAD334E3F3DED8C7'
    'xess\LICENSE.txt' = '784BE42C39A4A4D03CF85D88E15E59D75828FCA773CE45B8DBFFFBD7EAF208DF'
}
$files = [ordered]@{
    'Ultra Launcher.exe' = $launcher
    'UltraCore\UltraCore.exe' = $core
    'LICENSE.txt' = (Join-Path $root 'LICENSE')
    'Notices\UPSTREAM-NOTICES.md' = (Join-Path $root 'UPSTREAM-NOTICES.md')
    'Notices\THIRD-PARTY.md' = (Join-Path $root '..\Launcher\THIRD-PARTY.md')
    'RELEASE_NOTES.md' = (Join-Path $root 'RELEASE_NOTES.md')
}
foreach ($entry in $vendor.GetEnumerator()) {
    $file = Join-Path $coreRoot $entry.Key
    $hash = (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash
    if ($hash -cne $entry.Value) { throw "Unexpected SDK hash: $($entry.Key)" }
    $files["UltraCore\$($entry.Key)"] = $file
}
if ($MfgRelease) {
    $mfg = [ordered]@{
        'MFGUnlocker.dll' = 'A47812C928DA82CB759A4BB1DA013D8A6CB3CCBBE75115B362F7B681F072F795'
        'LICENSE' = '433DA96087FD9B91AFD44C6350CA92DA53167C9636A0A71E428F71036D8C372F'
        'NOTICE.md' = 'AEA9182DF81040A06CFBBAAB2A07456AC85B8FA0C7D93E557EC370E309C7C5D5'
    }
    foreach ($entry in $mfg.GetEnumerator()) {
        $path = Join-Path $MfgRelease $entry.Key
        if ((Get-FileHash -LiteralPath $path).Hash -cne $entry.Value) { throw "Invalid MFG 1.8.0 file: $($entry.Key)" }
        $files["UltraCore\mfg\$($entry.Key)"] = $path
    }
}
$shaderSource = Join-Path $root 'shaders\replace'
$shaderOutput = Join-Path $root 'target\shader-replace'
# Exclude shaders listed in RETIRED (crates/larp-gpu/src/retired_shaders.rs) so clean installs
# do not ship retired replacements or log "is retired" lines on boot (#227).
$shaderReplaceRs = Get-Content -Raw -LiteralPath (Join-Path $root 'crates\larp-gpu\src\retired_shaders.rs')
# Fail closed if the Rust format changes, even if some entries still look valid.
$retiredBlocks = [regex]::Matches(($shaderReplaceRs -replace '(?m)//.*$', ''),
    '(?ms)^[ \t]*const RETIRED:\s*&\[&str\]\s*=\s*&\[(.*?)\];')
if ($retiredBlocks.Count -ne 1) { throw 'Expected one RETIRED shader list in retired_shaders.rs.' }
$retiredBlock = $retiredBlocks[0].Groups[1].Value.Trim() -replace ',$', ''
$retiredShaders = foreach ($entry in $retiredBlock.Split(',')) {
    if ($entry.Trim() -cnotmatch '^"([0-9a-f]{16}\.(?:compute|pixel|vertex|mesh))"$') {
        throw "Invalid or empty RETIRED shader entry in retired_shaders.rs: '$entry'."
    }
    $Matches[1]
}
$latestInclude = Get-ChildItem -LiteralPath (Join-Path $root 'shaders') -File -Recurse |
    Where-Object Extension -In '.hlsli', '.h' |
    Sort-Object LastWriteTimeUtc -Descending |
    Select-Object -First 1
$sources = @(Get-ChildItem -LiteralPath $shaderSource -File |
    Where-Object Extension -In '.hlsl', '.views', '.interface', '.cbvs', '.srvs', '.tsrvs', '.tuavs' |
    Where-Object {
        $stem = [IO.Path]::GetFileNameWithoutExtension($_.Name).ToLowerInvariant()
        $retiredShaders -notcontains $stem
    })
if (-not ($sources | Where-Object Extension -EQ '.hlsl')) { throw 'No replacement shader sources found.' }

function Get-ShaderOutput([IO.FileInfo]$source, [string]$name) {
    $path = Join-Path $shaderOutput $name
    if (-not (Test-Path -LiteralPath $path -PathType Leaf)) { throw "Missing shader output '$path'." }
    $output = Get-Item -LiteralPath $path
    if ($source.Extension -eq '.hlsl') {
        if ($output.Length -lt 32 -or $output.LastWriteTimeUtc -lt $source.LastWriteTimeUtc -or
            ($latestInclude -and $output.LastWriteTimeUtc -lt $latestInclude.LastWriteTimeUtc)) {
            throw "Shader output '$path' is incomplete or stale. Rebuild before packaging."
        }
    } elseif ((Get-FileHash -LiteralPath $path).Hash -ne (Get-FileHash -LiteralPath $source.FullName).Hash) {
        throw "Shader metadata '$path' differs from its source. Rebuild before packaging."
    }
    $output
}

# Only this compute shader has an unoptimized Blackwell variant. Keep the
# relative paths explicit so an old or unrelated output cannot enter the ZIP.
$shadowName = '191ecaed66eea3b1.compute.dxil'
$shaderFiles = [ordered]@{}
foreach ($source in $sources) {
    $name = if ($source.Extension -eq '.hlsl') {
        [IO.Path]::ChangeExtension($source.Name, '.dxil')
    } else {
        $source.Name
    }
    $shaderFiles[$name] = Get-ShaderOutput $source $name
    if ($name -eq $shadowName) {
        $odName = "nvidia-od/$shadowName"
        $od = Get-ShaderOutput $source $odName
        if ((Get-FileHash -LiteralPath $od.FullName).Hash -eq (Get-FileHash -LiteralPath $shaderFiles[$name].FullName).Hash) {
            throw "Blackwell shader '$odName' is identical to the optimized shader. Rebuild before packaging."
        }
        $shaderFiles[$odName] = $od
    }
}
# Windows Release has no source-tree fallback. Only stage active replacements
# and verify that the core was built with those exact outputs.
foreach ($entry in $shaderFiles.GetEnumerator()) {
    $relative = "shader-replace\$($entry.Key)"
    $built = Join-Path $coreRoot $relative
    if ((Get-FileHash -LiteralPath $built).Hash -cne (Get-FileHash -LiteralPath $entry.Value.FullName).Hash) {
        throw "Core and source shader mismatch: $relative"
    }
    $files["UltraCore\$relative"] = $built
}
$hashes = [ordered]@{}
foreach ($entry in $files.GetEnumerator()) {
    $hashes[$entry.Key] = (Get-FileHash -LiteralPath $entry.Value -Algorithm SHA256).Hash
}
# Match launcher/src-tauri/src/pcsetup.rs before creating an output directory.
# This digest covers replacements only. It is unrelated to the user's PSO cache.
$pcsetup = Get-Content -Raw -LiteralPath (Join-Path $root '..\Launcher\launcher\src-tauri\src\pcsetup.rs')
$pin = [regex]::Match($pcsetup, 'const ULTRA_WINDOWS_PACK_SHA256: &str = "([a-f0-9]{64})";')
if (!$pin.Success) { throw 'Missing Ultra shader pack fingerprint' }
[string[]]$keys = $shaderFiles.Keys
[Array]::Sort($keys, [StringComparer]::Ordinal)
$pack = [Security.Cryptography.IncrementalHash]::CreateHash([Security.Cryptography.HashAlgorithmName]::SHA256)
try {
    foreach ($key in $keys) {
        $pack.AppendData([Text.Encoding]::UTF8.GetBytes($key + [char]0))
        $hex = $hashes["UltraCore\shader-replace\$key"]
        [byte[]]$digest = for ($i = 0; $i -lt 64; $i += 2) { [Convert]::ToByte($hex.Substring($i, 2), 16) }
        $pack.AppendData($digest)
    }
    $actual = [BitConverter]::ToString($pack.GetHashAndReset()).Replace('-', '').ToLowerInvariant()
    if ($actual -cne $pin.Groups[1].Value) { throw "Shader pack rejected by Ultra Launcher: $actual" }
} finally { $pack.Dispose() }
if ($CheckOnly) {
    "Validated $($hashes.Count) inputs and paired build $BuildId."
    return
}

New-Item -ItemType Directory -Path $outputRoot | Out-Null
foreach ($entry in $files.GetEnumerator()) {
    $destination = Join-Path $outputRoot $entry.Key
    $parent = Split-Path -Parent $destination
    if (!(Test-Path -LiteralPath $parent -PathType Container)) {
        New-Item -ItemType Directory -Path $parent | Out-Null
    }
    Copy-Item -LiteralPath $entry.Value -Destination $destination
    if ((Get-FileHash -LiteralPath $destination -Algorithm SHA256).Hash -cne $hashes[$entry.Key]) {
        throw "Copy failed checksum validation: $destination"
    }
}
$marker = Join-Path $outputRoot 'ultra-portable.txt'
Set-Content -LiteralPath $marker -Encoding ascii -Value 'Ultra Launcher portable mode'
$hashes['ultra-portable.txt'] = (Get-FileHash -LiteralPath $marker -Algorithm SHA256).Hash
$lines = foreach ($entry in $hashes.GetEnumerator()) { "$($entry.Value)  $($entry.Key.Replace('\','/'))" }
Set-Content -LiteralPath (Join-Path $outputRoot 'SHA256SUMS.txt') -Encoding ascii -Value $lines
"Packaged and checked $($hashes.Count) files: $outputRoot"
