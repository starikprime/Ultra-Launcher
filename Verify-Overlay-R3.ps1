$ErrorActionPreference='Stop'
$b=$PSScriptRoot;$qa="$b\qa";$manifest=Get-Content -Raw -LiteralPath "$qa\packaged.json"|ConvertFrom-Json
$base='D:\UltraLauncher\Release\UltraLauncher-1.5.0-Full-RTX-GTX10-Surface-R2.zip'
if((Get-FileHash $base).Hash -cne $manifest.baseline){throw 'Unexpected R2'}
$dir=Join-Path $b 'QA-From-Update'
if(Test-Path -LiteralPath $dir){throw 'Need a fresh QA destination'}
[IO.Compression.ZipFile]::ExtractToDirectory($base,$dir)
$baseHashes=@{}
foreach($l in [IO.File]::ReadAllLines("$dir\SHA256SUMS.txt")){if(!$l){continue};if($l -cnotmatch '^([A-F0-9]{64})  (.+)$'){throw 'Bad R2 manifest'};$baseHashes[$Matches[2]]=$Matches[1]}
# File creation/replacement below occurs only in a freshly extracted validation folder.
[IO.Compression.ZipFile]::ExtractToDirectory($manifest.update_zip,$dir,$true)
$checkedRoot=(Resolve-Path -LiteralPath $dir).ProviderPath
if($checkedRoot -cne ((Resolve-Path -LiteralPath $b).ProviderPath+'\QA-From-Update')){throw 'QA scope changed'}
foreach($obsolete in 'GTX10/Core/vodka.exe','vodka-portable.txt'){
 $f=[IO.Path]::GetFullPath([IO.Path]::Combine($checkedRoot,$obsolete));if(!$f.StartsWith($checkedRoot+'\',[StringComparison]::OrdinalIgnoreCase) -or (Get-FileHash -LiteralPath $f).Hash -cne $baseHashes[$obsolete]){throw 'Old QA entry not as expected'}
 [IO.File]::Delete($f)
}
if((Get-ChildItem -LiteralPath $dir -File -Recurse|Measure-Object).Count -ne $manifest.runtime_files+1){throw 'Overlay has extra/missing files'}
"Explorer-style overlay: exact R2 extracted into QA directory, flat R3 ZIP extracted with normal replacement, 2 named old QA entries verified then removed. $($manifest.runtime_files) files plus manifest; no installer or script in the player update."
