[CmdletBinding()]param([string]$LauncherDirectory=$PWD.Path,
 [string]$Symbols=$PSScriptRoot,
 [string]$DumpPath, [switch]$Detailed)
$ErrorActionPreference='Stop'
if(-not $DumpPath){$DumpPath=Join-Path $LauncherDirectory 'data\7952987A\temp\00000000-0000-0000-0000-000000000000.dmp'}
$dump=Get-Item -LiteralPath $DumpPath -ErrorAction Stop
if($dump.PSIsContainer -or $dump.Length -lt 32){throw 'Missing or empty dump'}
$exe=Join-Path $PSScriptRoot 'UltraDumpTriage.exe';$bin=Join-Path $LauncherDirectory 'UltraCore'
# Validate the dump header and locate only the named NVIDIA user-mode display library directory.
# Do not read game memory or copy/log embedded strings or private dumped files.
$stream=[IO.File]::OpenRead($dump.FullName);$rd=[IO.BinaryReader]::new($stream)
function InRange([uint64]$off,[uint64]$bytes){$off -le $stream.Length -and $bytes -le ($stream.Length-$off)}
$driver=$null
try{
 if($rd.ReadUInt32() -ne 0x504d444d){throw 'Not a minidump'};$stream.Position=8
 $n=$rd.ReadUInt32();$dir=$rd.ReadUInt32();if($n -gt 1024 -or !(InRange $dir (12*$n))){throw 'Invalid directory'}
 for($i=0;$i -lt $n;$i++){
  $stream.Position=$dir+12*$i;if($rd.ReadUInt32() -ne 4){continue}
  $size=$rd.ReadUInt32();$rva=$rd.ReadUInt32();if(!(InRange $rva $size) -or $size -lt 4){throw 'Invalid module stream'}
  $stream.Position=$rva;$nm=$rd.ReadUInt32();if($nm -gt 8192 -or 4+108*$nm -gt $size){throw 'Invalid module count'}
  for($j=0;$j -lt $nm;$j++){
   $stream.Position=$rva+4+108*$j+20;$off=$rd.ReadUInt32();if(!(InRange $off 4)){continue};$stream.Position=$off;$len=$rd.ReadUInt32()
   if($len -gt 16384 -or $len%2 -ne 0 -or !(InRange ($off+4) $len)){continue}
   $name=[Text.Encoding]::Unicode.GetString($rd.ReadBytes($len))
   if($name -notmatch '^[A-Za-z]:\\Windows\\System32\\DriverStore\\FileRepository\\[A-Za-z0-9._-]+\\nvwgf2umx\.dll$'){continue}
   $canonical=[IO.Path]::GetFullPath($name);$store=[IO.Path]::GetFullPath((Join-Path $env:windir 'System32\DriverStore\FileRepository'))+'\'
   if($canonical.StartsWith($store,[StringComparison]::OrdinalIgnoreCase) -and [IO.File]::Exists($canonical)){$driver=[IO.Path]::GetDirectoryName($canonical)}
  }
  break
 }
}finally{$rd.Dispose()}
$dirs=@($bin,(Join-Path $bin 'mfg'),(Join-Path $bin 'streamline'),$driver,(Join-Path $env:windir 'System32'))|Where-Object {$_}
$report=@(& $exe $dump.FullName $Symbols ($dirs -join ';'))
if($LASTEXITCODE -ne 0){throw "Offline dump triage failed ($LASTEXITCODE)"}
if($Detailed){$report;return}
$isFault=$false;$modules=@();$last=$null;$frames=0;$faultLine=$null;$waiters=0
foreach($line in $report){
 if($line -like 'Recorded exception *' -or $line -like 'Dump threads *'){$line}
 if($line -match '^TID \d+ (fault|other graphics/core) \[(\d+) frames\]$'){$isFault=($matches[1] -eq 'fault');if($isFault){$frames=[int]$matches[2];$faultLine=$line}else{$waiters++};continue}
 if($isFault -and $line -match '^\s+\d+\s+([A-Za-z0-9._-]+)[!+].+$'){$m=$matches[1];if($last -ne $m){$modules+=($line.Trim() -replace '^\d+\s+','');$last=$m}}
}
if(!$faultLine -or !$modules.Count){throw 'No fault stack could be read from this dump'}
$faultLine
'Fault stack module transitions (fault first): '+($modules -join ' <- ')
if($frames -lt 2){'Partial unwind: do not infer missing callers; check matching local binaries.'}
'Other graphics/core threads: '+$waiters+'. Their presence does not establish cause.'