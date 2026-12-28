# Сборка для Windows x64

Используйте короткий путь на диске с запасом свободного места. Для сборки нужны PowerShell 7.2+ x64, Git, Node.js 24, pnpm 10.25.0, rustup, Visual Studio Build Tools с C++ x64, Windows SDK с DXC и RC, CMake, Ninja и NSIS 3. Проверочное окружение использовало MSVC 14.44 и Windows SDK 10.0.26100.0.

В командной строке x64 Native Tools откройте pwsh и перейдите в корень проекта. Чтобы собрать полную поставку, выполните команды ниже. Сценарий использует единый идентификатор для ядра и лаунчера. Папка вывода должна быть новой.

~~~powershell
$ErrorActionPreference = 'Stop'
npm.cmd install -g pnpm@10.25.0
rustup toolchain install 1.98.1-x86_64-pc-windows-msvc --profile minimal --component rustfmt --component clippy
.\Laptop.ps1 Check
. .\DevEnv.ps1 -Jobs 2
.\Laptop.ps1 UI
$env:CARGO_TARGET_DIR = "$project\Core\target"
Push-Location .\Core
try {
    cargo build --locked --release -p larp --bin UltraCore
    if ($LASTEXITCODE) {throw 'Core build failed'}
} finally {Pop-Location}
$env:CARGO_PROFILE_RELEASE_OPT_LEVEL = '1'
$env:CARGO_TARGET_DIR = "$project\Launcher\launcher\src-tauri\target"
Push-Location .\Launcher\launcher\src-tauri
try {
    cargo build --locked --release
    if ($LASTEXITCODE) {throw 'Launcher build failed'}
    cargo test --locked --release
    if ($LASTEXITCODE) {throw 'Launcher tests failed'}
} finally {Pop-Location}
$pack = @{
    Launcher = "$env:CARGO_TARGET_DIR\release\ultra-launcher.exe"
    Core = "$project\Core\target\release\UltraCore.exe"
    Output = "$project\out\$env:ULTRA_BUILD_ID"
    MakeNsis = 'makensis.exe'
}
.\Packaging\Make-UltraPortable.ps1 @pack -CheckOnly
.\Packaging\Make-UltraPortable.ps1 @pack
~~~

Если NSIS отсутствует в PATH, укажите в MakeNsis полный путь к makensis.exe. Для создания Setup и Portable используется Packaging, а сценарий в Launcher/installer предназначен для разработки отдельной оболочки.

Список файлов поставки задан в Packaging/UltraAssets.sha256. При изменении шейдеров или библиотек сверяйте результаты сборки с Runtime и обновляйте список после проверки. Никогда не используйте игровую папку как источник файлов для упаковки.

При изменении транслятора проверьте ключ с помощью UltraCore.exe shader-key. Эта редакция использует ключи исходников без встроенной таблицы перевода. Для отдельной генерации таблицы нужен собственный shaders.rpf и путь LARP_DXIL к dxil.dll из Windows SDK.
