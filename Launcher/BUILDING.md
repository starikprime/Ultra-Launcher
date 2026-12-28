# Сборка для разработчика

Windows x64, MSVC 14.44 и Windows 10 SDK 10.0.26100.0, Rust 1.98.1 x86_64-pc-windows-msvc, Node 24, pnpm 10.25.0. Для установщика требуется NSIS 3 (Unicode). Видеокарта и файлы игры для сборки лаунчера не нужны.

Выполните команды из Developer PowerShell x64 в папке Launcher. До начала сборки задайте один ULTRA_BUILD_ID для лаунчера и Ultra Core. См. [сборку полного комплекта](../LAPTOP.md).

```powershell
cd launcher
pnpm install --frozen-lockfile
pnpm build
node --test tests/*.test.mjs
cd src-tauri
if (!$env:ULTRA_BUILD_ID) { throw "Use the build ID shared with Ultra Core" }
cargo build --locked --release
```

Для выпуска только лаунчера выполните команды из папки Launcher в PowerShell.

~~~powershell
.\installer\Make-Release.ps1 -Launcher .\launcher\src-tauri\target\release\ultra-launcher.exe -Work .\out-work -Output .\out-release
~~~

NSIS 3 (Unicode) должен быть в PATH, либо передайте полный путь через -MakeNsis. Укажите новую папку Work. Скрипт не перезаписывает готовый выпуск и не подписывает EXE. Он создаёт ZIP, независимый установщик и SHA256SUMS.txt, не использует облачное хранилище и ничего не публикует.