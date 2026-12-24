param([ValidateSet('launcher','core','fetch','menu-test','gpu-test','route-test','core-surface-test','launcher-surface-test')] [string]$what)
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$b=$PSScriptRoot
$ms='D:\UltraVPN-BuildTools\msvc'
$vc="$ms\VC\Tools\MSVC\14.44.35207";$sdk="$ms\Windows Kits\10";$ver='10.0.26100.0'
$env:RUSTUP_HOME="$b\build-tools\rustup";$env:CARGO_HOME="$b\build-tools\cargo";$env:RUSTUP_TOOLCHAIN='1.98.1-x86_64-pc-windows-msvc'
$tc="$env:RUSTUP_HOME\toolchains\$env:RUSTUP_TOOLCHAIN";$cargo="$tc\bin\cargo.exe"
$env:PATH="$tc\bin;$vc\bin\Hostx64\x64;$sdk\bin\$ver\x64;D:\UltraVPN-BuildTools\python-tools\cmake\data\bin;D:\UltraVPN-BuildTools\python-tools\ninja\data\bin;$env:PATH"
$env:INCLUDE="$vc\include;$sdk\Include\$ver\ucrt;$sdk\Include\$ver\shared;$sdk\Include\$ver\um;$sdk\Include\$ver\winrt;$sdk\Include\$ver\cppwinrt"
$env:LIB="$vc\lib\x64;$sdk\Lib\$ver\um\x64;$sdk\Lib\$ver\ucrt\x64"
$env:VCToolsInstallDir="$vc\";$env:VCINSTALLDIR="$ms\VC\";$env:VSINSTALLDIR="$ms\";$env:VSCMD_ARG_TGT_ARCH='x64';$env:VSCMD_ARG_HOST_ARCH='x64';$env:WindowsSdkDir="$sdk\";$env:WindowsSDKVersion="$ver\";$env:CARGO_TARGET_X86_64_PC_WINDOWS_MSVC_LINKER="$vc\bin\Hostx64\x64\link.exe";$env:DXC="$sdk\bin\$ver\x64\dxc.exe";$env:RC="$sdk\bin\$ver\x64\rc.exe";$env:TEMP="$b\build-tools\temp";$env:TMP=$env:TEMP
$env:CARGO_BUILD_JOBS='3';$env:CARGO_PROFILE_RELEASE_LTO='false';$env:CARGO_PROFILE_RELEASE_CODEGEN_UNITS='16';$env:CARGO_PROFILE_RELEASE_DEBUG='0';$env:CARGO_INCREMENTAL='0';$env:CARGO_HTTP_TIMEOUT='45';$env:CARGO_NET_RETRY='3';$env:VODKA_BUILD_ID='ultra150-core-names-r3-20261224'
if($what -in 'core','gpu-test','menu-test','fetch','core-surface-test'){$env:RUSTFLAGS='-C target-cpu=x86-64-v3';$env:CARGO_TARGET_DIR="$b\cbin";Set-Location "$b\pascal"}
else{Remove-Item Env:RUSTFLAGS -ErrorAction SilentlyContinue;$env:CARGO_TARGET_DIR="$b\lbin";$env:VODKA_SOURCE_COMMIT='f1dc03f+core-names-r3';Set-Location "$b\full\launcher\src-tauri"}
switch($what){
 'launcher'{& $cargo build --release --locked}
 'core'{& $cargo build --locked --release -p larp --bin ultra_core_gtx}
 'fetch'{& $cargo fetch --locked}
 'core-surface-test'{& $cargo test --release --locked -p larp-gpu --lib surface_r2::tests -- --test-threads=1}
 'launcher-surface-test'{& $cargo test --release --locked surface_r2_observes -- --test-threads=1}
 'gpu-test'{& $cargo test --release --locked -p larp-gpu --lib ultra_design_ -- --test-threads=1}
 'menu-test'{& $cargo test --release --locked -p larp-hle --lib ultra_design_ -- --test-threads=1}
 'route-test'{$env:ULTRA_QA_RELEASE="$b\QA-CleanRelease"; & $cargo test --release --locked pascal:: -- --test-threads=1}
}
exit $LASTEXITCODE

