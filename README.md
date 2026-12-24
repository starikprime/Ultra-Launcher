![Ultra Launcher banner](./Ultra-Launcher-GitHub.png)

# Ultra Launcher 1.5.0 Beta

**Windows x64 · Beta testing · Built with low-end PCs in mind**

Ultra Launcher is a Windows game launcher with two cores. The project prioritizes consistent frame times and practical graphics settings for low-end PCs. The entire release is in beta. Crashes, visual artifacts, and hardware incompatibilities are possible. Performance depends on your hardware, drivers, and settings.

## Download Ultra Launcher 1.5.0 Beta

| File | Download |
| --- | --- |
| Windows x64 installer | [Download Setup](https://github.com/starikprime/Ultra-Launcher/releases/download/v1.5.0-beta/UltraLauncher-1.5.0-Private-Full-Setup-x64.exe) |
| Windows x64 portable build | [Download portable ZIP](https://github.com/starikprime/Ultra-Launcher/releases/download/v1.5.0-beta/UltraLauncher-1.5.0-Private-Full-RTX-GTX10.zip) |
| R3 source package | [Download source archive](https://github.com/starikprime/Ultra-Launcher/releases/download/v1.5.0-beta/UltraLauncher-1.5.0-Core-Names-R3-Source.zip) |
| SHA-256 checksums | [Download checksum file](https://github.com/starikprime/Ultra-Launcher/releases/download/v1.5.0-beta/RELEASE-SHA256SUMS.txt) |

[Release notes](https://github.com/starikprime/Ultra-Launcher/releases/tag/v1.5.0-beta) · **Pre-release**

## Browse the source

| Path | Contents |
| --- | --- |
| [full/launcher](./full/launcher/) | Ultra Launcher interface and Windows application |
| [rtx](./rtx/) | Ultra Core source snapshot |
| [pascal](./pascal/) | Experimental Ultra Core GTX source |
| [components](./components/) | GTX compatibility components and diagnostics |
| [notices](./notices/) | Upstream credits and third-party notices |
| [BUILDING.md](./BUILDING.md) | Build and verification instructions |
| [CHANGES-AND-SOURCES.md](./CHANGES-AND-SOURCES.md) | Changes in R3 and source provenance |

## Choose a package

| Use case | File or mode |
| --- | --- |
| Install with a setup wizard | `UltraLauncher-1.5.0-Private-Full-Setup-x64.exe` |
| Run from a standalone folder | Extract the complete `UltraLauncher-1.5.0-Private-Full-RTX-GTX10.zip`, then open `Ultra Launcher.exe`. |
| Standard mode | **Ultra Core** is the default core at `UltraCore/UltraCore.exe`. |
| Test on a GeForce GTX 10 card | **Ultra Core GTX (Experimental)** is at `GTX10/Core/UltraCoreGTX.exe`. Enable it in the launcher after the compatibility check. |

You need a compatible game installation. Game files and user data are separate from the launcher.

## Before you start

- Use 64-bit Windows with Microsoft Edge WebView2 Runtime and an up-to-date driver for your GPU.
- The main core requires an x86-64-v3 CPU. On RTX hardware, leave GTX 10 mode disabled.
- Back up your saves before upgrading. Use a separate folder if you want to compare two versions.

## Install and launch

1. **Setup:** Run the installer and choose a destination outside the game folder. Open Ultra Launcher from the installation folder when setup completes.
2. **Portable:** Extract the entire ZIP into a separate folder outside the game folder. Keep `UltraCore`, `GTX10`, and `ultra-portable.txt` alongside `Ultra Launcher.exe`. Open the launcher.
3. Go to **Settings → Folders** and select the existing game folder. The launcher detects the standard core automatically. If it asks for the core path, select `UltraCore/UltraCore.exe`.
4. Return to the home screen and select **Play**. The first launch may take longer while shaders are prepared.

## GeForce GTX 10 (Experimental)

This mode targets desktop GTX 1050, 1050 Ti, 1060, 1070, 1070 Ti, 1080, and 1080 Ti cards. Compatibility with physical GTX 10 hardware has yet to be verified for this package.

1. Open **Settings → Graphics** and enable **GeForce GTX 10 (Experimental)**.
2. Wait while the launcher checks the files, CPU, GPU, and Direct3D 12 support. This mode requires an x86-64-v3 CPU with AVX2, D3D12 with Shader Model 6.6 and Enhanced Barriers, and at least 12 GiB of free space for the check. At least 6 GiB of VRAM is recommended.
3. If the check passes, choose an FSR quality mode, return to the home screen, and select **Play**. The launcher selects the GTX core automatically.
4. To return to Ultra Core, close the game, disable GTX 10 mode, and select **Play** again.

The GTX 10 profile uses Series S settings, 1920 × 1080 output, FSR, and a 30 FPS cap with frame generation disabled. It keeps saves and cache in `GTX10/Pascal-Data` and `GTX10/Pascal-Cache`. Progress does not transfer automatically between cores.

## Tune for a low-end PC

1. Start with a 30 FPS cap. If performance is uneven in standard mode, reduce the resolution or select an upscaling mode supported by your core and hardware.
2. Change one setting at a time and compare the same scene after shader warm-up. Check frame times and stutter alongside average FPS. In standard mode, **F9** opens the performance overlay.
3. If crashes start after a change, restore the last working setting and test with frame generation disabled.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| The launcher does not open | Verify that WebView2 Runtime is installed and the package was fully extracted or installed. |
| The core or game folder cannot be found | Check **Settings → Folders** and make sure the core folders are next to the launcher. |
| The GTX 10 compatibility check fails | Read the diagnostic message and check the GPU model, driver, AVX2 and D3D12 support, and free space. |
| Saves are missing after switching cores | Check the selected core and its save location. Back up your data before moving anything. |

Report bugs in [Issues](../../issues). Include your launcher and Windows versions, CPU and GPU models, RAM and VRAM, GPU driver version, selected core, graphics settings, and steps to reproduce. Add the relevant launcher log excerpt after removing personal paths and other private details.

## Checksums, credits, and licenses

Run `Get-FileHash -Algorithm SHA256 -LiteralPath 'path-to-file'` in PowerShell and compare the result with the published SHA-256 for the download. The portable package also provides `SHA256SUMS.txt` for its contents.

Ultra Core is derived from VODKA/larp. Ultra Core GTX is based on PascalVODKA v0.9.14. See the corresponding source archive for build instructions, original credits, and licenses. The distribution includes notices in `LICENSE.txt`, `Notices/CHANGES-AND-SOURCES.md`, `Notices/SOURCE-COMPANION.txt`, and `GTX10/Core/CREDITS.md`. Third-party graphics SDKs are subject to their own terms.
