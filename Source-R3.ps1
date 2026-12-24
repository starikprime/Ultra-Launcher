$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$b=$PSScriptRoot;$u=[Text.UTF8Encoding]::new($false)
$r='D:\UltraLauncher\Dev\FGMenuSync-QA-20261223\source'
$qa="$b\qa";$fname='UltraLauncher-1.5.0-Core-Names-R3-Source.zip'
$staged=Join-Path $qa $fname
if(Test-Path -LiteralPath $staged){throw 'Source output already exists'}
$pin=(Get-Content -LiteralPath "$qa\core-pin.txt" -Raw).Trim()
if($pin -ne (Get-FileHash -LiteralPath "$b\cbin\release\ultra_core_gtx.exe").Hash){throw 'Pascal R3 unpinned'}
if(!(Select-String -Quiet -SimpleMatch "$pin  Core\UltraCoreGTX.exe" -LiteralPath "$b\full\launcher\src-tauri\src\pascal.sha256")){throw 'Wrong source pin'}
$oldRTX='2DF6308A687351F10A52425A2C0E707B0D79B6255A10DAFE25CFAF0B95934D85'
if((Get-FileHash 'D:\UltraLauncher\Dev\FGMenuSync-QA-20261223\Verified\UltraCore.exe').Hash -ne $oldRTX){throw 'Unconfirmed RTX source'}
$names=[Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
$z=[IO.Compression.ZipFile]::Open($staged,'Create')
function Good([string]$n){if($n -match '(^|[/\\])\.\.([/\\]|$)|^[\\/]|:|\\' -or !$names.Add($n)){throw "Bad/duplicate source entry $n"}}
function File([string]$n,[string]$f){Good $n;$level=if($n -match '\.(tgz|crate|woff2|png|ico)$'){[IO.Compression.CompressionLevel]::NoCompression}else{[IO.Compression.CompressionLevel]::Optimal};$null=[IO.Compression.ZipFileExtensions]::CreateEntryFromFile($z,$f,$n,$level)}
function `ArchiveEntry([string]$n,$entry){Good $n;$e=$z.CreateEntry($n,[IO.Compression.CompressionLevel]::Optimal);$i=$entry.Open();$out=$e.Open();try{$i.CopyTo($out)}finally{$i.Dispose();$out.Dispose()}}
function Tree([string]$ds,[string]$prefix,[string[]]$select){
 foreach($nm in $select){$path=Join-Path $ds $nm;if(!(Test-Path -LiteralPath $path)){throw "Missing source target: $path"}
 $item=Get-Item -LiteralPath $path -Force;if($item.PSIsContainer){$all=Get-ChildItem -LiteralPath $path -Recurse -File -Force}else{$all=@($item)}
 foreach($f in $all){$rel=[IO.Path]::GetRelativePath($ds,$f.FullName).Replace('\','/')
 if($rel -match '(^|/)(\.git|node_modules|\.pnpm-store|target)(/|$)|(^|/)(\.env|credentials|token|keyfile)(\.|$)|\.(pfx|pem|key|log|dmp|pdb|exe|dll|so|obj|lib|o|exp|ilk|a)$'){continue}
 if(($f.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0){throw "Refusing unexpected linked source target $rel"}
 File "$prefix/$rel" $f.FullName}}
}
try{
 $basics=@('.cargo','.larp-root','Cargo.lock','Cargo.toml','rust-toolchain.toml','LICENSE','apps','crates','shaders','third-party')
 Tree "$b\pascal" 'pascal' $basics
 Tree $r 'rtx' ($basics+@('README.md','CHANGELOG.md','RELEASE_NOTES.md','scripts'))
 Tree "$b\full" 'full' @('crates','shaders','apps','launcher/src','launcher/src-tauri/src','launcher/src-tauri/capabilities','launcher/src-tauri/icons','launcher/src-tauri/build.rs','launcher/src-tauri/Cargo.toml','launcher/src-tauri/Cargo.lock','launcher/src-tauri/tauri.conf.json','launcher/tests','launcher/index.html','launcher/pnpm-lock.yaml','launcher/pnpm-workspace.yaml','launcher/package.json','launcher/tsconfig.json')
 foreach($f in 'Build-GTX.ps1','Brand-R3.cjs','Check-Routes.ps1','Source-R3.ps1','Package-R3.ps1','Verify-Overlay-R3.ps1'){File $f (Join-Path $b $f)}
 foreach($f in 'CHANGES-AND-SOURCES.md','BUILDING.md'){File $f (Join-Path "$b\docs-r3" $f)}
 $up='D:\UltraLauncher\Dev\Pascal-6331ff6\upstream-v0.9.14'
 foreach($f in 'UPSTREAM.md','CREDITS.md','README.md','LICENSE'){File "notices/upstream/$f" (Join-Path $up $f)}
 File 'notices/Ultra-GTX10-Design-r1.patch' 'D:\UltraLauncher\Dev\GTX-Design-20261223\Ultra-GTX10-Design-r1.patch'
 File 'notices/GTX-Surface-R2-from-R1.patch' 'D:\UltraLauncher\Dev\GTX-Surface-R2\GTX-Surface-R2-from-R1.patch'
 foreach($f in Get-ChildItem -LiteralPath "$b\sources-for-notices\vendor-notices" -File){File ('notices/'+$f.Name) $f.FullName}
 $legacy=[IO.Compression.ZipFile]::OpenRead('D:\Backup-Before-Windows-2026-12-23\UltraLauncher.zip')
 try{$probe=$legacy.GetEntry('source/work/src/vodka-main/scripts/UltraPascalProbe.cpp');if(!$probe){throw 'Missing probe source'};ArchiveEntry 'components/UltraPascalProbe.cpp' $probe}finally{$legacy.Dispose()}
 $external=[IO.Compression.ZipFile]::OpenRead("$b\sources-for-notices\meshemu-source.zip")
 try{$pref='pascal-gtx10-00422be927ea60343ab24399dc330a4e839f9d6a/'
 foreach($e in $external.Entries){$key=$e.FullName;if(!$key.StartsWith($pref) -or $key.EndsWith('/')){continue};$key=$key.Substring($pref.Length);if(($key.StartsWith('meshemu/') -or $key -eq 'LICENSE' -or $key.EndsWith('compiler-meshemu.ps1')) -and $key -notmatch '\.(exe|dll|pdb|lib|obj|a|o|zip)$'){ArchiveEntry "components/$key" $e}}}finally{$external.Dispose()}
 $locked=@{}
 foreach($lock in "$b\pascal\Cargo.lock","$b\full\launcher\src-tauri\Cargo.lock","$r\Cargo.lock"){
  foreach($rec in ([IO.File]::ReadAllText($lock) -split '(?m)^\[\[package\]\]')){
   if($rec -notmatch '(?m)^source = "registry\+https://github\.com/rust-lang/crates\.io-index"'){continue}
   $nm=[regex]::Match($rec,'(?m)^name = "([^"]+)"').Groups[1].Value
   $vers=[regex]::Match($rec,'(?m)^version = "([^"]+)"').Groups[1].Value
   $val=[regex]::Match($rec,'(?m)^checksum = "([a-f0-9]{64})"').Groups[1].Value
   if($nm -and $vers -and $val){$locked["$nm-$vers.crate"]=$val}
  }}
 foreach($f in Get-ChildItem -LiteralPath "$b\build-tools\cargo\registry\cache" -File -Recurse -Filter '*.crate'){if(!$locked.ContainsKey($f.Name)){continue};if((Get-FileHash -LiteralPath $f.FullName).Hash -ne $locked[$f.Name]){throw "Bad registry source digest $($f.Name)"};File ('dependency-sources/cargo/'+$f.Name) $f.FullName}
 foreach($f in Get-ChildItem -LiteralPath "$b\sources-for-notices\npm" -File -Filter '*.tgz'){File ('dependency-sources/npm/'+$f.Name) $f.FullName}
}finally{$z.Dispose()}
$v=[IO.Compression.ZipFile]::OpenRead($staged)
try{foreach($p in 'BUILDING.md','pascal/Cargo.lock','pascal/apps/larp/src/main.rs','rtx/crates/larp-gpu/src/host.rs','full/launcher/src/pages/play.ts','components/UltraPascalProbe.cpp','components/meshemu/proxy/build.cmd','components/meshemu/conv/Cargo.lock'){if(!$v.GetEntry($p)){throw "Archive missing $p"}}
 foreach($e in $v.Entries){if($e.FullName -match '(^|/)(\.git|\.env|node_modules|target)(/|$)|\.(pfx|pem|key|log|dmp|pdb|exe|dll)$'){throw "Unexpected private/generated entry $($e.FullName)"};$s=$e.Open();try{$s.CopyTo([IO.Stream]::Null)}finally{$s.Dispose()}}
 [ordered]@{source_files=$v.Entries.Count;bytes=(Get-Item $staged).Length;sha256=(Get-FileHash $staged).Hash;rust_archives=@($v.Entries|Where-Object {$_.FullName.StartsWith('dependency-sources/cargo/')}).Count}|ConvertTo-Json|Set-Content "$qa\source-verified.json" -Encoding utf8
}finally{$v.Dispose()}
Get-Content "$qa\source-verified.json"