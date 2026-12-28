![Ultra Launcher](./Ultra-Launcher-GitHub.png)

# Ultra Launcher 1.5.0 Beta 2

**Windows x64 · Ultra Core** · [Русская инструкция](README.ru.md) · [Downloads](https://github.com/starikprime/Ultra-Launcher/releases/tag/v1.5.0-beta.2)

Ultra Launcher manages game profiles, saves, graphics settings, native mods and shader preparation. Both Windows packages include Ultra Core and its graphics libraries. You need your own compatible game installation. Game files and personal data are not included.

## Download

| Package | Use |
| --- | --- |
| [Windows installer](https://github.com/starikprime/Ultra-Launcher/releases/download/v1.5.0-beta.2/UltraLauncher-1.5.0-Setup-x64.exe) | Install in a new empty folder. Use the Start menu shortcut to launch. |
| [Portable ZIP](https://github.com/starikprime/Ultra-Launcher/releases/download/v1.5.0-beta.2/UltraLauncher-1.5.0-Portable-x64.zip) | Extract the entire archive to a writable folder and run **Ultra Launcher.exe**. |
| [Source package](https://github.com/starikprime/Ultra-Launcher/releases/download/v1.5.0-beta.2/Ultra-Source.zip) | Includes the launcher, Ultra Core, build scripts, runtime assets and dependency sources. |
| [SHA-256 checksums](https://github.com/starikprime/Ultra-Launcher/releases/download/v1.5.0-beta.2/SHA256SUMS.txt) | Compare with `Get-FileHash` in PowerShell. |

## First launch

1. Use 64-bit Windows, Microsoft Edge WebView2 Runtime, an x86-64-v3 CPU and a compatible Direct3D 12 GPU with a current driver. Back up your saves before upgrading.
2. Install or extract outside the game folder, preferably on an SSD. Leave room for the shader cache. Keep `UltraCore` and `ultra-portable.txt` alongside the launcher.
3. In **Settings → Folders**, select your game folder. If prompted, select `UltraCore/UltraCore.exe`. Check the profile and cache paths before importing saves.
4. Prepare shaders and select **Play**. The first run can take time. **F9** shows performance, **F10** opens in-game settings.

## Performance and troubleshooting

This beta changes input polling, defers optional background work after slow frames, and adjusts recovery from frame generation errors. Performance and available graphics features depend on your hardware, settings and drivers. High frame generation multipliers can still cause visual artifacts or stuttering.

- For a baseline, disable frame generation and test the same scene after shader warm-up. Compare input response and frame times as well as FPS.
- If the launcher will not open, check WebView2 and extract the complete ZIP again into a new folder.
- If the game closes, review `logs/launcher.log` and test with native mods disabled. Remove personal paths before sharing diagnostics.

## Development and licenses

[Build instructions](LAPTOP.md) · [Release notes](Runtime/RELEASE_NOTES.md) · [Project license](LICENSE.txt) · [Third-party notices](Runtime/Notices/THIRD-PARTY.md)

The project license applies to the project code. Bundled third-party libraries are subject to their own terms, including the [NVIDIA RTX SDK license](Runtime/Notices/NVIDIA-DLSS-LICENSE.txt). Use those components with this application under the applicable vendor terms.

Ultra project by Starik. Development assisted by Codex (OpenAI).