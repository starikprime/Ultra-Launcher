$ErrorActionPreference='Stop';[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$b=$PSScriptRoot;$r="$b\QA-CleanRelease";$qa="$b\qa";$mock="$qa\mockgame";$settings="$qa\settings";$data="$qa\RTX-data";$cache="$qa\RTX-cache"
foreach($d in $mock,$settings,$data,$cache){$null=[IO.Directory]::CreateDirectory($d)}
$game=Join-Path $mock 'game_scarlett_master.exe';[IO.File]::WriteAllText($game,'QA placeholder. This file is not a Windows executable.')
$file="$settings\launcher-config.json"
$conf=@{paths=@{larpExe="$r\UltraCore\UltraCore.exe";dataDir=$data;cacheDir=$cache;gameDir=$mock;shaderReplace="$r\UltraCore\shader-replace";modsDir='';bindings=''};language='ru'}
[IO.File]::WriteAllText($file,($conf|ConvertTo-Json -Depth 4),[Text.UTF8Encoding]::new($false))
$before=(Get-FileHash -LiteralPath $file).Hash
$exe="$r\Ultra Launcher.exe"
$si=[Diagnostics.ProcessStartInfo]::new($exe)
$si.ArgumentList.Add('--playtest-plan');$si.ArgumentList.Add($settings);$si.UseShellExecute=$false;$si.RedirectStandardOutput=$true;$si.RedirectStandardError=$true;$si.CreateNoWindow=$true;$si.StandardOutputEncoding=[Text.UTF8Encoding]::new($false)
$proc=[Diagnostics.Process]::new();$proc.StartInfo=$si;if(!$proc.Start()){throw 'Could not start packaged launcher'};$out=$proc.StandardOutput.ReadToEndAsync();$err=$proc.StandardError.ReadToEndAsync();if(!$proc.WaitForExit(60000)){throw 'Native launcher plan timed out'};$json=$out.Result;$why=$err.Result;if($proc.ExitCode -ne 0){throw "Plan failed ($($proc.ExitCode)): $why"}
[IO.File]::WriteAllText("$qa\packaged-rtx-plan.json",$json)
$plan=$json|ConvertFrom-Json
if($plan.adapter -notmatch 'RTX 3050'){throw 'Actual adapter differs from test setup'}
if($plan.localWarm.program -ne $conf.paths.larpExe -or $plan.localWarm.env.LARP_DATA_DIR -ne $data -or $plan.localWarm.env.LARP_CACHE_DIR -ne $cache){throw ('Wrong normal route: '+ ($plan.localWarm |ConvertTo-Json -Depth 3))}
if($before -ne (Get-FileHash -LiteralPath $file).Hash){throw 'Native dry run changed settings'}
if((Get-ChildItem -LiteralPath $data,$cache -Recurse -Force|Measure).Count){throw 'Native dry run wrote profile or cache'}
"Packaged Ultra Launcher.exe --playtest-plan: normal RTX route OK, settings/caches unchanged."
& "$b\Build-GTX.ps1" route-test;exit $LASTEXITCODE
