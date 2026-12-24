# PascalVODKA

**VODKA for NVIDIA GTX 10 (Pascal) cards.** An unofficial fork of [VODKA](https://github.com/skuza-oss/vodka) that carries the GTX 10 support of [pascal-gtx10](https://github.com/cicicitroen/pascal-gtx10): mesh-shader emulation on cards that have no mesh shaders, a live-tunable indirect-light stand-in, clean ray misses, frame generation on any card, and the pack's Pascal-specific fixes.

VODKA (by **skuza**) is a high-performance standalone Windows x64 fork of `larp`, an Xbox Series compatibility layer. It runs the title from a copy you supply and focuses on pushing rendered frame rates, VRAM stability, and effortless PC setup. This fork keeps VODKA's CPU-side work and adds what a GTX 10 card needs to render the title at all. It was built and measured on a **GTX 1080 Ti**.

**This repository and its release ZIP contain no original game files, game code, game assets, saves, caches, or proprietary SDK binaries.** Supply your own copy of the Xbox Series title. The project is independent of the game's developer and publisher. The layer uses replacement HLSL written by hand or adapted from the layer's own shader translation output. See `shaders/replace/README.md` in the source tree.

All documentation in this repository is **English only**.

**Current release:** **v0.9.14** (base: upstream VODKA **v0.7.5**). See [CHANGELOG.md](CHANGELOG.md) for what was taken from upstream and what was kept.

## Upstream projects

- **VODKA** — the base fork, by skuza and contributors: [skuza-oss/vodka](https://github.com/skuza-oss/vodka)
- **pascal-gtx10** — the GTX 10 pack this fork ports, by cicicitroen and contributors: [cicicitroen/pascal-gtx10](https://github.com/cicicitroen/pascal-gtx10)
- **larp** — the Xbox Series compatibility layer both are built on: [larpcity/larp](https://github.com/larpcity/larp)
- **Base and upstream tracking** — remotes, branches, merge steps, ported commits and evaluated fork candidates: [UPSTREAM.md](UPSTREAM.md)

## What this fork adds

- **Mesh-shader emulation (meshemu)**: the pack's mesh-shader conversion, corner batches and skip lists, so a Pascal card can run the title's mesh pipelines through the compute path. The bundled `d3d12.dll` proxy is built baseline SSE2 (no `/arch:AVX2`, no BMI2 `shlx`) since 0.9.9, and is preloaded before mods with a delay-load hook since 0.9.4/0.9.5.
- **Indirect-light stand-in**: a live-tunable ambient light pass (`ambient-live.txt`) that keeps interiors and overcast scenes lit when the card has no ray tracing. Offsets and smoothing are adjustable while the game runs. Since 0.9.10 the profile sets `scene=`, which bounds the fixed neutral fill and `night` floor by the scene's slow mean light so dark scenes stay dark instead of washing out under auto exposure (#113/#114); 0.9.12 makes the neutral fill actually reach the diffuse resolve and ships `scene=6` (neutral fill = `min(2, 6 × scene mean)`), matching the previous `ambient=6` brightness while removing the estimator's colored night residue (#120).
- **Clean ray misses and Pascal lowering**: `LARP_RT_MISS` translation, barycentric and 16-bit lowering, and the TEX LAYOUT hang skip for GTX 10 drivers.
- **Legacy AVX1 CPU support (Sandy Bridge / Ivy Bridge)**: since 0.9.8 the release ships `vodka-avx1.exe` (AVX1 + SSE4.2, no AVX2/FMA/BMI), the launcher picks it automatically on pre-Haswell CPUs, and `tools\ivb\` contains the static AOT title-image translator. Since 0.9.13 the legacy runtime is built for `target-cpu=sandybridge` and the translator lowers the title's F16C half-float conversions (`VCVTPH2PS` / `VCVTPS2PH`, all XMM/YMM register and memory forms, all rounding modes, NaN/Inf/denormal/overflow exact) to AVX1/SSE4.x, so **Sandy Bridge (i5-2500K/i7-2600K)** works; the same images also run on Ivy Bridge. See [docs/legacy-avx1-cpu.md](docs/legacy-avx1-cpu.md).
- **Lighting on cards without ray tracing**: a device below ray-tracing tier 1.1 makes every substituted ray-tracing site miss by itself, so the passes that write the lighting run instead of being refused (that refusal is what reads as black shadows and blinding emissives). `LARP_SOFT_RT=1` goes further: no site is substituted, each program keeps its BVH walk and the node test runs in software — real GI, reflections and ray-traced shadows, at shader-core cost.
- **Local-light shadows without ray tracing**: the five local-light shadow-ray programs have no translation, so on a card below tier 1.1 they used to be dropped, the shadow mask was never written, and everything near a street lamp, headlight or sign read as fully shadowed (black cars, windows and sky edges at night). Each now ships a *miss form* (`<hash>.compute.miss.dxil`, built with `-D LARP_RT_MISS`) that runs the pass with every shadow ray missing: lights reach the geometry they touch, without ray-traced occlusion. The log shows `with_miss_form=5` and no dropped draws.

- **Native rendering as a choice**: with the upscaler off, the render scale now takes effect (`LARP_RENDER_SCALE=1/1`, `2/3`, `0.5`; `1/1` renders the whole output, where the title's own upscaler always rendered two thirds), and FSR's native mode (`upscaler_mode=1.0`) renders at the output size instead of falling back to two thirds. Both measured on the GTX 1080 Ti at 1920x1080.
- **MVFG frame generation on any card**: the layer's own multi-frame generator (`frame_generator = mvfg`, up to 4x) beside FSR, plus `LARP_FG_TURN_RESET` (degrees) so a fast camera turn shows the real frame instead of a smeared generated one.
- **Pascal stability fixes**: the phone-screen-by-day fix, the far-cascade shadow skip (`GTX10_OMBRES`), the `LARP_LEAVE_OUT` skip list merged into VODKA's, and the Windows system D3D12 runtime selector (`LARP_AGILITY=0`) for cards that crash with the Agility SDK at world entry.
- **Benchmark mode**: `scripts/bench.ps1` measures a repeatable window from the layer's own per-frame log (`LARP_HITCH_MS=1` in a benchmarking profile): base fps, p50/p95/p99, 1% low, max, the frame-time split (prep, GPU wait), and the draw count so two runs can be checked for the same scene. `-Compare a,b` prints the delta and warns when the draw counts differ by more than 10%. It waits for the world before measuring and holds the camera still by alternating W and S.
- **Diagnostics**: `LARP_HITCH_MS` logs every real frame gap over the given milliseconds with where the time went (preparing, GPU wait, copyback, pipelines).
- **Quality-of-life**: an `exposure` setting (`LARP_EXPOSURE`, -2.0 to +2.0 EV), optional full pipeline retention at startup (`LARP_KEEP_GRAPHICS_PIPELINES`, `LARP_KEEP_WORLD_LOAD`), and `LARP_RESERVE_F5` so F5 stays with the Kerosene trainer (on-foot toggle moves to Shift+F6).

### Measured on a GTX 1080 Ti

| Test | Result |
|---|---|
| VODKA + Pascal port vs the LarpCity 1.3.1-rc.2 build, same spot, ~3,400 draws | **32.0 vs 26.9 fps (+19%)** |
| Live v0.9.10 · FSR 0.5 + XeSS 3.0.2 FG 2x · 30 fps cap | **30 base / p10 30 fps** (~60 shown at 2x), **0 stalls ≥150 ms**, resolve 0 failed, 2k–3.9k draws/frame over repeated 10-minute ticks |
| Sustained idle in-world · 3x MVFG · render scale 0.9 | **30.7 real fps**, zero frame gaps ≥70 ms over 10 minutes; about 92 presented/s in the 3x run |

Conditions: tuned `settings.ini`, full textures, shadows on, effects high, warm pipeline caches; the live row used FSR 0.5 upscaling with the XeSS 3.0.2 runtime, 2x frame generation, `scene=1` (0.9.12 ships `scene=6` with the working neutral fill), and the watchdog's 10-minute measurement window. Frame rate depends on the scene, the driver and the card.

## Requirements

- **An NVIDIA GTX 10 (Pascal) card** is the target. Tested here on a **GTX 1080 Ti**; the pack reports a GTX 1080, GTX 1070 Ti and GTX 1070 working, with 6 GB of VRAM or more. RTX cards also work and keep VODKA's own DLSS/Streamline features. AMD and Intel cards are not supported: AMD cards often crash in the driver's shader compiler. On AMD, use [LarpCity's AMD build](https://github.com/larpcity/larp/releases).
- **Windows 10 1909 or newer** x64, and a Direct3D 12 GPU/driver with Shader Model 6.6, Resource Binding Tier 3 for direct descriptor indexing and 32-lane waves (hardware ray tracing requires DXR; GTX 10 uses the layer's miss/stand-in path). The package ships **Microsoft's Agility SDK 1.620.2** in `D3D12\` for the enhanced barriers (`D3D12_OPTIONS12`) and `ID3D12Device10` that older Windows needs; it is verified on a GTX 1080 Ti (device made, world entered, no removal). On Windows 11 24H2+ you can set `LARP_AGILITY=0` to use Windows' own runtime instead. Without either, the layer makes no device (`no D3D12 device; command lists will not run ... 0x887A0004`). Other GPUs, drivers and the Series X preset may behave differently. [Direct3D 12 descriptor indexing requirements](https://microsoft.github.io/DirectX-Specs/d3d/HLSL_SM_6_6_DynamicResources.html#device-capability).
- **CPU:** the default `vodka.exe` needs an x86-64-v3 CPU with AVX2 (Haswell/Excavator or newer). **CPUs without AVX2:** since 0.9.8 the zip also carries `vodka-avx1.exe`, now built for Sandy Bridge-class CPUs (AVX1 + SSE4.2, no AVX2/FMA/BMI/F16C), plus the static title-image translator in `tools\ivb\`. The launcher picks `vodka-avx1.exe` automatically when the CPU lacks x86-64-v3; generate the translated images once from your own game copy with `tools\ivb\make-ivb-images.cmd "<game folder>" "<install>\cache\images"`. Since 0.9.13 the translator lowers the title's F16C instructions as well, so Sandy Bridge (i5-2500K/i7-2600K) is supported; the images also run on Ivy Bridge (validated on a real Xeon E5-2690 v2 + GTX 1080 Ti). See [docs/legacy-avx1-cpu.md](docs/legacy-avx1-cpu.md).
- **Runtimes:** fetch FidelityFX FSR (and optionally XeSS 3.0.2, DLSS, Streamline, MFG-Unlocker, SDL3) with the launcher's **System → Get Runtimes**, `Install.cmd`, or `scripts\get-runtimes.ps1`; every download is SHA-256 verified. FSR works on any card; XeSS 3.0.2 supplies both XeSS Super Resolution and XeSS Frame Generation (`libxess.dll`, `libxess_fg.dll`, `libxell.dll` in `xess\`).

The release already carries **`d3d12.dll`** beside `vodka.exe`, the mesh-shader proxy from the pascal-gtx10 pack (with its `meshemu\` folder: skip lists and the converter it runs). On a GTX 10 card it is required: it converts the title's mesh draws into vertex draws, and without it those draws are dropped. Since 0.9.4 the layer preloads this proxy by full path before mods or the title start; since 0.9.5 the MSVC delay-load notify hook (`__pfnDliNotifyHook2`) pins the delay-loaded `d3d12.dll` imports to that same handle, so a mod, overlay or plugin that loads System32's `d3d12.dll` (even one that loads both) cannot make the imports bind to the wrong module (`docs/mesh-proxy-preload.md`). Since 0.9.9 the shipped proxy is rebuilt without `/arch:AVX2` (baseline SSE2, no BMI2 `shlx`) so the legacy AVX1 runtime works on Ivy Bridge; see [CHANGELOG.md](CHANGELOG.md#099---legacy-cpu-fix-baseline-d3d12dll-mesh-proxy-no-bmi2-shlx).

**Do not copy files from the pascal-gtx10 pack over this folder.** That is a different build layout: it brings its own `larp.exe`, and pasting it in replaces the layer instead of patching it. This package is the patched layer already, with the proxy, its converter and the Agility runtime in the right places.

**Which D3D12 runtime runs is automatic.** With `D3D12\` present the layer asks for the Agility runtime (SDK 620), which is what makes Windows 10 work; the log then says `D3D12 runtime: asking Windows for SDK version 620`. Set `LARP_AGILITY=0` to use Windows' own runtime instead — that needs Windows 11 24H2+, and the log says `no D3D12\D3D12Core.dll beside larp.exe`.

## Quick start

Download `vodka-win64.zip` and `SHA256SUMS.txt` from the latest [release](https://github.com/CheatoOfficial/pascalvodka/releases), compare the hash (`Get-FileHash -Algorithm SHA256 .\vodka-win64.zip`), then extract the ZIP to a writable folder outside your game directory.

**One command does the rest.** Double-click **`Install.cmd`** and paste your game folder when asked, or run:

```powershell
.\Install.cmd "F:\Games\YourGameFolder"
```

It fetches the FSR runtime, checks the package, verifies the game folder, runs the preflight, and launches. Nothing is installed system-wide and no environment variables need setting. For XeSS upscaling or XeSS Frame Generation, install **Intel XeSS 3.0.2** from the launcher's **System → Get Runtimes** (or `scripts\get-runtimes.ps1 -Components XeSS`).

### What it runs

| Script | What it does |
|---|---|
| `Install.cmd` | One-click wrapper for `scripts\install.ps1` |
| `scripts\install.ps1` | The whole sequence: package check → FSR → game folder → preflight → launch |
| `scripts\get-runtimes.ps1` | Downloads FidelityFX FSR and optional runtimes (`-Components XeSS,DLSS,Streamline,MFG,SDL3,...`), verified by SHA-256 |
| `scripts\import-game.ps1` | Checks the folder holds `game_scarlett_master.exe`, saves it to `game-path.txt` |
| `scripts\check-install.ps1` | Names anything missing and the command that fixes it |
| `Run-Pascal.cmd` | Starts the layer with the tuned Pascal profile (FSR native 1.0, MVFG 3x, automatic input prompts, intro skipped, `ambient-live.txt` lighting profile) |
| `Run-Pascal-AVX1.cmd` | Same profile with `vodka-avx1.exe` for Sandy Bridge / Ivy Bridge CPUs without AVX2 |

### By hand, if you prefer

```powershell
.\scripts\get-runtimes.ps1 -Components FSR
.\scripts\import-game.ps1 "F:\Games\YourGameFolder"
.\scripts\check-install.ps1
.\Run-Pascal.cmd
```

`import-game.ps1` remembers the folder, so `check-install.ps1` and `Run-Pascal.cmd` take no arguments afterwards.

### First launch

Pipelines compile once (a few minutes, a counter at the top of the screen). Every launch after that is quick.

`Install.cmd` offers to precompile them during setup, so the first launch is instant — it takes 10–30 minutes once and can be skipped with `n`, or run later with `.\scripts\install.ps1 -Precompile`. If something looks wrong, run `.\scripts\check-install.ps1` first; it is the same check `Install.cmd` runs.

### GUI launcher

Keep `vodka-launcher.exe` beside `vodka.exe` and open it. Point it to your game folder, install the verified runtimes from **System → Get Runtimes** (FidelityFX FSR, Intel XeSS 3.0.2, and on RTX cards NVIDIA Streamline plus built-in **MFG-Unlocker** for RTX 20/30/40 DLSS Frame Generation), customize your theme in **Settings → Game & Paths** (synced live to the in-game `F9` performance HUD, `F10` menu, and Compiling Pipelines banner via `LARP_OVERLAY_THEME`), remap controls in **Settings → Keybinds**, adjust your quick graphics settings on the Play screen, and hit **Play**. The Game tab also has the **Pascal Lighting Profile** switch (On by default) and the launcher automatically picks `vodka-avx1.exe` on a CPU without AVX2. Settings auto-save directly to `settings.ini` and the launcher config, and the launcher automatically checks GitHub Releases for SHA-256-verified updates. The launcher uses Microsoft Edge WebView2.

### Command line

Open PowerShell in the extracted folder. This example downloads the Direct3D runtime, DLSS, Streamline, MFG-Unlocker (for RTX 20/30/40 DLSS Frame Generation), FidelityFX, XeSS 3.0.2 and SDL3. Use `-Components D3D12` for the Direct3D runtime alone. The downloader verifies pinned SHA-256 digests and saves upstream license terms beside them.

```powershell
.\scripts\get-runtimes.ps1 -Components D3D12,DLSS,Streamline,MFG,FSR,XeSS,SDL3
$env:LARP_DLSS_PATH = Join-Path $PWD.Path 'dlss'
$env:LARP_STREAMLINE_DIR = Join-Path $PWD.Path 'streamline'
$env:LARP_MFG_UNLOCKER = Join-Path $PWD.Path 'mfg\MFGUnlocker.dll'
$env:LARP_FSR_PATH = Join-Path $PWD.Path 'fsr'
$env:LARP_XESS_PATH = Join-Path $PWD.Path 'xess'
$env:LARP_RESOLUTION = '1920x1080'
$env:LARP_FRAME_RATE = '60'
.\vodka.exe run 'F:\Games\Xbox Series Title\game_scarlett_master.exe' --execute --console series-s
```

Run `.\vodka.exe config` to see the active data and cache paths. On Windows they default to `%LOCALAPPDATA%\larp\data` and `%LOCALAPPDATA%\larp\cache`. Set `LARP_DATA_DIR` and `LARP_CACHE_DIR` to use other locations outside the source checkout.

### GTX 10 settings

On a Pascal card, pick a frame generator that works without Tensor Cores. The layer supports three beside each other:

```ini
# MVFG: the layer's own generator from motion vectors, any card, up to 4x
frame_generator = mvfg
frame_generation = 3x
frame_rate = 20      # pin the base so 3x/4x generated frames land evenly

# XeSS Frame Generation: needs Intel XeSS 3.0.2 in xess\ (launcher Get Runtimes)
upscaler = fsr       # or xess; frame generation needs one of FSR/XeSS/DLSS upscalers
frame_generator = xess
frame_generation = 2x
frame_rate = 30      # takes effect on restart

# FSR Frame Generation: 2x on any card
frame_generator = fsr
frame_generation = 2x
```

Do **not** select `upscaler = dlss` or `frame_generator = dlss` on a GTX 10 card — DLSS needs RTX Tensor Cores and NGX returns error 6. `Auto` falls back to FSR where DLSS is unavailable. External DLSS-to-FSR wrappers (OptiScaler `dxgi.dll`, `dlssg-to-fsr3`) are not supported and conflict with the layer's own hooks; use the built-in FSR/XeSS/MVFG paths above.

The GTX 10 lighting profile is the tested default on every launch path. `Run-Pascal.cmd` and the GUI launcher's Play button both set it since 0.9.3: `LARP_AMBIENT=0.8`, `LARP_AMBIENT_ASIDE=1`, `LARP_AMBIENT_SPECULAR=0`, `LARP_AMBIENT_LIVE=<exe folder>\ambient-live.txt`, and `LARP_SKIP_PIPELINES=f22a76fcb967ee59,b58eb3ca6ee46427,f607780aa8e502d0`. Without it, interiors go dark and lamps, TVs and the phone screen blow out into glare/star flares, with white specks from the three unbuilt-structure programs (#72, #73); see `docs/indoor-glare-launcher-profile.md`. Since 0.9.6 the launcher's Game tab has a **Pascal Lighting Profile** switch: turn it Off to launch with the title's own lighting (the 0.9.0 Play look outdoors and at night) while keeping the pipeline skip (#88). Since 0.9.7 the in-game **F10** settings menu (Picture page) has a **Lighting preset** row that switches the stand-in live: `file` follows `ambient-live.txt` (default), `day / indoor` uses `ambient=6`, `night=0.9`, and `night / contrast` uses `ambient=1`, `night=0.01`; customize those two pairs with the `preset_day=<ambient>,<night>` and `preset_night=<ambient>,<night>` lines in `ambient-live.txt` (#97, #98).

`LARP_FRAME_RATE` pins the rendered rate (for example `20`) so the generated frames land evenly; `LARP_FG_TURN_RESET=8` shows the real frame when the camera turns more than 8 degrees between two real frames. The pack's ambient light stand-in is tuned live in `ambient-live.txt`; its reflection estimate is off (`specular=0`) because it left black ghosts behind moving objects. `GTX10_OMBRES=far` skips distant cascade shadow draws but leaves stale shadow cells (dark rectangles), so it now defaults to `0`. `LARP_AGILITY=0` is only for a folder that has an Agility SDK `D3D12\` in it.

On a card without ray tracing (every GTX 10) the layer makes the substituted ray-tracing sites miss by itself, so their passes still run and the ambient stand-in covers what the misses leave. The local-light shadow passes, which have no translation, use the `.miss.dxil` files in `shader-replace\` for the same result; keep them when you update. If night scenes go black around lights, check the log for `passed over` warnings: a missing miss form drops its pass. The shipped `ambient-live.txt` uses `ambient=6`, `neutral=2`, `night=0.9`, `calm=0.7`, `specular=0` and `scene=6`; `night=0.9` lifts the ambient stand-in at night while the local-light miss visibility is reduced (issue #30), and `scene=` keeps the neutral fill (`neutral=2`) and that night floor at or below that multiple of the scene's own slow mean light so dark scenes do not turn white/flat under the title's auto exposure (#113/#114). Since 0.9.12 the neutral fill is what reaches the diffuse resolve (`scene=6`, so it matches the old `ambient=6` level until capped at 2 in bright scenes) and the estimator is only the fallback when `neutral=0` (#120). Raising `ambient` further only washes out the day. For deeper outdoor night shadows without restarting, switch **Lighting preset** in F10 to `night / contrast` (`ambient=1`, `night=0.01`); switch back to `day / indoor` or `file` for dark interiors. Explicit F10 presets (`day / indoor`, `night / contrast`) bypass the neutral fill so their ambient/night pair is visible; `file` keeps the validated neutral fill from `ambient-live.txt`. `LARP_SOFT_RT=1` instead keeps each program's BVH walk and traces it on the shader cores — the real lighting, at a large cost. Pair it with 1280x720 FSR performance, an empty `LARP_SHADER_REPLACE` folder and a cleared `cache\shaders`.

### Native DLSS Frame Generation on RTX 20/30/40/50 (Built-in MFG-Unlocker)

On NVIDIA RTX GPUs (including RTX 20/30/40 series), the launcher integrates [Universal MFG-Unlocker v1.7.3](https://github.com/dashdogy/MFG-Unlocker) directly alongside NVIDIA Streamline so you get **native DLSS Frame Generation (2×–4×) + NVIDIA Reflex** with much higher visual quality than FSR Frame Generation:

```ini
upscaler = dlss
upscaler_mode = quality
frame_generator = dlss
frame_generation = 2x
reflex = on
```

`upscaler_mode` takes `native` (DLAA: full resolution, Series X only), `ultra quality` (0.77), `quality` (2/3), `balanced` (0.58), `performance` (0.5), `0.45`, `0.4` or `ultra performance` (1/3).

FSR is also available for both upscaler and frame generator (`frame_generator = fsr`, `frame_generation = 2x`). The benchmark figures below count native rendered frames with frame generation disabled.

### PC Setup

The launcher's **PC Setup** page (opened once on first start) checks the usual causes of crashes and low frame rates: pagefile, NVIDIA shader cache profile, which GPU runs `vodka.exe` on PCs with two GPUs, hardware-accelerated GPU scheduling, driver version, game files, controller remappers, overlays, RAM and disk space, plus settings for your card's VRAM. **Apply all recommended** fixes them in one go (pagefile and GPU scheduling ask for administrator approval and a restart). Coming from LarpCity? The same page finds your LarpCity saves and imports them, backing up VODKA's own saves first.

### Mods

`.dll` and `.asi` mods in a `mods` folder beside `vodka.exe` load before the game starts (ported from LarpCity). `.asi` files beside ViceHook (`vicehook.dll`) are left to it. `LARP_MODS_DIR` adds another folder, `LARP_NO_MODS=1` turns loading off. Mods run with full access to your PC: only use ones you trust.

**Multiplayer (FasterMP, formerly SixM):** the community multiplayer mod [traidy2222/FasterMP](https://github.com/traidy2222/FasterMP) works with this native DLL loader. Install its official launcher or copy both `sixm.dll` and `sixm_host.dll` into `mods\`; press `F8` for the server browser and `F9` for its console. Because this fork also uses F8/F9 for camera auto-center and the performance overlay, set `LARP_RESERVE_F8=1` and `LARP_RESERVE_F9=1` before launching with FasterMP (and `LARP_RESERVE_F7=1` if you assign F7); reserved keys pass through to the mod instead of being handled or swallowed by the runtime. Detailed install, hotkey and troubleshooting notes are in [docs/mods-and-multiplayer.md](docs/mods-and-multiplayer.md).

### Ultrawide (built-in VI-Ultrawide)

Turn on **Ultrawide** in the launcher's Graphics page (or set `LARP_ULTRAWIDE=1`) to play at your monitor's own resolution: 21:9, 32:9 or any other shape, with the HUD and menus laid out for it and the loading art fitted. It is [VI-Ultrawide](https://github.com/outcome/VI-Ultrawide) by **outcome**, built into `vodka.exe` (no `dxgi.dll` needed). Its options (a fixed `res_x`/`res_y` instead of the monitor's, `fov_scale`, `hud_scale`, `disable_upscaling`, ...) are in `ultrawide\uw-options.ini` beside `vodka.exe`, created on the first start with it on. Off by default; 16:9 players need nothing.

**16:10 monitors:** pick a 16:10 size in the launcher's Resolution list (3840x2400, 2560x1600, 1920x1200, 1680x1050 or 1280x800), or set `LARP_RESOLUTION` to one. The title's own mode list is 16:9 only, so these sizes start VI-Ultrawide's resolution, aspect and UI patches at the size you picked, with or without the Ultrawide toggle. `uw-options.ini` is not used with a 16:10 Resolution; VODKA sizes the back buffers and memory pools for the 16:10 output itself. Going back to a 16:9 size or Auto later is fine: a 16:10 size the game saved is put back to the 16:9 size inside it when the patches are not on.

### Native PC Keyboard & Mouse Controls

VODKA ships with native 1:1 raw mouse aiming, context-aware per-seat driving/boat/aircraft controls, surgical native RAGE actions (`H` headlights, `G` quick throw/detonate, `X` swap camera shoulder, `Ctrl` underwater dive, `RMB` drive-by aim without braking, scroll-wheel weapon switching, 0 ms minigame right-stick detection), PC keyboard key-cap / PlayStation button prompts, and a live in-game **`F10 → Controls`** editor (ported from `CNF-Mouse-Keyboard`, `Night6767/NativeKeyboardandMouse`, `Darner`, and `larpcity/larp`, GPL-3.0-or-later).

> **In-game preset:** Set the title's in-game controller scheme (**Pause → Settings → Controls**) to **`Classic`** (the game's stock default on fresh saves) so `Shift` = Sprint, `Ctrl` = Crouch, `Space` = Jump/Handbrake, `R` = Reload, `Q` = Cover, and PC key-cap prompts match out of the box.

- **Live hotkeys:** `F5` Force On-Foot toggle (moves to `Shift+F6` when `LARP_RESERVE_F5=1`, used by the tuned profile so F5 stays with the Kerosene trainer) · `F6` cursor lock/unlock · `F7` First-Person View · `F8` cycle vehicle camera auto-center (`auto` 1.5 s / `off` / `on`) · `[` / `]` live AimSensitivity · `F9` performance HUD · `F10` settings & live Controls · `Alt+Enter` borderless fullscreen toggle.

### Post-Processing & Screen Effects

In **Settings → Graphics → Post-Processing & Screen Effects** (also in `settings.ini` and the in-game `F10` menu), you can toggle:

- **Motion Blur** (`motion_blur`) — camera and object motion blur.
- **Depth of Field** (`depth_of_field` / `LARP_DEPTH_OF_FIELD=0`) — *experimental*; disables depth-of-field blur so everything stays in focus.
- **Vignette** (`vignette` / `LARP_VIGNETTE=0`) — *experimental*; disables final-pass corner darkening (re-translates only the ~13 composite shaders on next launch).
- **Aim & Speed Vignette** (`aim_vignette` / `LARP_AIM_VIGNETTE=0`) — *experimental, build 1.0.2.1*; disables the extra dark vignette and exposure shift while aiming or driving fast.
- **Dark Screen Edges** (`dark_edges` / `LARP_DARK_EDGES=0`) — *experimental, partial*; disables the dark top/bottom/side screen gradients in both the composite and local-exposure grid.
- **Heat Haze** (`heat_haze` / `LARP_HEAT_HAZE=0`) — *experimental*; takes the built-in zero-heat-haze skip path in `PS_EarlyComposite_HeatHaze_*` and `CS_*ApplyDiffusionInScattering_HeatHaze`, removing heat shimmer distortion while keeping sky and atmospheric scattering intact.

All five shader/hook toggles default to **On** (leaving the title's look and full shader cache untouched until toggled off).

## Performance

The figures in this section are upstream **VODKA's** benchmarks on an **RTX 3070**, kept for reference. The GTX 1080 Ti numbers are in [Measured on a GTX 1080 Ti](#measured-on-a-gtx-1080-ti).

Measured on an **RTX 3070 8 GB** + **Ryzen 5 7600 (6C/12T)**, Xbox Series S preset, **1920×1080**, **DLSS Quality (Preset K)**, **Hardware Ray Tracing ON**, **Native / Frame Generation OFF**, 8 subrender workers, warm caches:

### VODKA v0.4.0 vs LarpCity `v1.2.6-rc.2` (Back-to-Back Warm Runs, `-NoCardTimes`)

| Benchmark | **VODKA v0.4.0** | LarpCity `v1.2.6-rc.2` (`06c7b857`) | Gain |
| --- | ---: | ---: | ---: |
| **City — Median (120 s open world)** | **`30.4 fps`** (`33.0 ms`) | `25.4 fps` (`39.4 ms`) | **+19.7%** (`+5.0 fps` / `-6.4 ms`) |
| **City — Matched Draws (`8.4k–9.1k`)** | **`29.8 fps`** | `26.0 fps` | **+14.6%** (`+3.8 fps`) |
| **City — 1% Low (p99 frametime)** | **`23.4 fps`** (`42.8 ms`) | `20.4 fps` (`49.1 ms`) | **+14.7%** (`+3.0 fps`) |
| **City — CPU Frame Prep** | **`3.9 ms`** | `6.3 ms` | **-38.1%** (`-2.4 ms`) |
| **Prologue — Median (best of 2 `rc.2`)** | **`47.0 fps`** | `43.2 fps` | **+8.8%** (`+3.8 fps`) |
| **Prologue — 1% Low (p99 frametime)** | **`36.2 fps`** | `33.0 fps` | **+9.7%** (`+3.2 fps`) |
| **Prologue — Peak VRAM** | **`6,122 MB`** | `6,414 MB` | **-292 MB** |

### Deterministic Prologue Cutscene (Historical Progression, `-NoCardTimes`)

| Metric / Draw Band | Original `cnf` v2 (`ce75e9b`) | **VODKA v0.2.2** | **VODKA v0.3.0 (Fat LTO + PGO)** | Gain vs `cnf` v2 |
| --- | --- | --- | --- | --- |
| **Overall Median FPS** | `40.20 fps` (`25.60 ms`) | `49.70 fps` (`20.10 ms`) | **`49.70 fps`** (`20.10 ms`) | **+23.6%** (`-5.50 ms`) |
| **Overall Mean FPS** | `36.34 fps` | `45.59 fps` | **`47.11 fps`** | **+29.6%** |
| **500–2000 draws** (interior / close-ups) | `43.80 fps` (`23.90 ms`) | `52.50 fps` (`19.10 ms`) | **`55.20 fps`** (`18.10 ms`) | **+26.0%** (`-5.80 ms`) |
| **3000–4500 draws** (heavy outdoor / water) | `27.60 fps` (`36.20 ms`) | `35.90 fps` (`27.80 ms`) | **`38.60 fps`** | **+39.9%** |
| **4500–7000 draws** (peak complexity) | `31.50 fps` (`31.70 ms`) | `35.90 fps` (`27.80 ms`) | **`36.90 fps`** | **+17.1%** |
| **Time to World Entry** | `60.5 s` | `52.4 s` | **`42.4 s`** | **-29.9%** (`-18.1 s`) |
| **Peak VRAM** | `7511 MB` | `7428 MB` | **`6415 MB`** | **-1096 MB** |

### Apples-to-Apples Same-Path `v0.2.2` → `v0.3.0` Progression (`LARP_CARD_TIMES=1`, `-Fast`)

| Build (same binary path & warm cache) | Overall Median | Mean | 1% Low | CPU Prep Median | `500–2000` draws | `3000–4500` draws |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| **VODKA v0.2.2** baseline | `38.70 fps` (`26.00 ms`) | `39.67 fps` | `25.40 fps` | `6.20 ms` | `49.50 fps` (`22.00 ms`) | `30.20 fps` |
| **VODKA v0.3.0 (Fat LTO + PGO)** | **`50.00 fps`** (`20.00 ms`) | **`47.14 fps`** | **`33.40 fps`** | **`3.00 ms`** | **`55.70 fps`** (`18.40 ms`) | **`37.60 fps`** |
| **Net `v0.3.0` Gain vs `v0.2.2`** | **+11.30 FPS (+29.2%)** | **+7.47 FPS** | **+8.00 FPS (+31.5%)** | **-3.20 ms (>2×)** | **+6.20 FPS (-3.60 ms)** | **+7.40 FPS (+24.5%)** |

### Open-World City Stress Test (`v0.3.0`, 15 s warmup + 120 s measurement, `-NoCardTimes`, 7000+ draws)

- **Overall:** **`33.00 fps` median** (`30.30 ms`), **`32.96 fps` mean**, **`48.4 s` world entry**, **`5867 MB` peak VRAM** (with NVIDIA DXCache trimmer reclaiming up to **~3.0 GB** of system RAM working set and `sendprep` gaining up to **1.29 ms/frame** of CPU/GPU overlap).
- **By draw band:** `3000–4500`: **`37.70 fps`** · `4500–7000`: **`33.10 fps`** · `7000+`: **`32.00 fps`** (`31.30 ms`).

In addition to Sprints 1–8 (which cut D3D12 command-list submissions from **152.5 to 78 lists/frame** and stripped >28,000 static DXIL instructions while keeping bit-exact unfused `SV_Position` invariance), `v0.3.0` adds Fat LTO + Prologue/City PGO (`x86-64-v3`), `RaytraceVBuffer` release-counter removal & `RAY_FLAG_SKIP_PROCEDURAL_PRIMITIVES` across 81 compute RT shaders, VRAM `LiveSlab` + `PREFER_FAST_TRACE` DXR acceleration, lock-free descriptor & region hot paths, 8 GB VRAM size-segregated heaps + `ownedslab` + `placeline`, split `sendprep` submissions, the complete **Gimzzy v3.0.0** audio-crackling and RAM/VRAM leak fix pack, and `larp-shader` exact mesh output counts & native f16/interp fixes. See the [changelog](CHANGELOG.md) for full details.

### Offline shader prewarming

To pre-translate shaders into the active `LARP_CACHE_DIR\shaders` cache before launching (also integrated into the GUI launcher):

```powershell
.\vodka.exe prepare-shaders 'F:\Games\Xbox Series Title' --pipelines
```

## Diagnosing long frames

Keep the shader cache when updating. The first launch can take longer while VODKA refreshes the pipeline manifest. It loads previously used pipelines and shadow casters while there is enough free RAM and Windows commit space.

The log reports frame intervals of 65 ms or more after startup. Search for `hitch: frame interval` and `DLSS frame generation: paused`. Times are in milliseconds. The preparation, wait and presentation counters can overlap, so adding them can overstate the delay.

Optional environment variables for troubleshooting are listed below. Restart the game after changing one.

| Variable | Effect |
| --- | --- |
| `LARP_HITCH_MS=100` | Log frames of 100 ms or longer. Set to `0` to disable these reports. |
| `LARP_THIN_PRIORITY=normal` | Restore the previous translator thread priority and Windows power policy. |
| `LARP_BG_ECORES=0` | Disable background efficiency-core placement on hybrid CPUs. |
| `LARP_IN_WORLD_PIPELINE_WORKERS=2` | Limit pipeline workers after startup to two, capped by the startup worker count. |
| `LARP_LAZY_PIPELINES=1` | Skip replay of the full pipeline list. Compute, bake, cull and previously used graphics pipelines still load at startup. Leave Lazy Pipeline Compilation off for the smoothest first visit to a scene. |
| `LARP_PIPELINE_BANNER=startup` | Show compilation progress only during startup. The launcher's hide option still takes precedence. |
| `LARP_KEEP_GRAPHICS_PIPELINES=base` | Keep extra base pipelines in RAM. `all` adds quad variants. Both can increase startup time and memory use. Extra retention stops below 4 GiB of physical or commit headroom. Leave unset for selective preloading. |
| `LARP_RR_PREWARM_SR=0` | Skip early creation of the fallback upscaler on high-memory GPUs. |
| `LARP_DLSS_KEEP_SR=0` | Release Super Resolution while Ray Reconstruction is active to conserve VRAM. A transition can take longer. |

Scheduling, pipeline retention and long-frame diagnostics incorporate work from [recompdev/Tequila v0.1.0](https://github.com/recompdev/tequila/tree/b1bafc74a939a183e36f98b175cb277c15a50b1f) under the GNU GPL.

## Compatibility and contributions

The GTX 10 path is verified on one GTX 1080 Ti here; the AVX1 legacy path was validated on an AVX2 host with
translated images and reported working on a real Ivy Bridge-EP Xeon E5-2690 v2 + GTX 1080 Ti. Since 0.9.13 the legacy
runtime is built for Sandy Bridge and the translator lowers F16C (verified bit-exact against native F16C across all
VCVT* forms and rounding modes; translated images rebuilt and loaded in the live GTX 1080 Ti run), but a real Sandy
Bridge machine report is still welcome. Other hardware - older Intel/AMD CPUs, AMD Polaris, Intel Arc, mechanical
drives, 6-8 GB GTX 10 cards - needs reports from people who own it. Two files say how:

- **[AGENTS.md](AGENTS.md)** — what a report or a port needs: build hash, CPU and AVX2, GPU and driver,
  storage, cache state, steps, redacted logs, and which validation stage the change is at.
- **[ISSUES.md](ISSUES.md)** — the compatibility tracks, the ports in the current batch, and what each one is
  waiting for.

Open a **Hardware compatibility report** to say a configuration works or does not; open a **Port candidate**
to propose a fix taken from another fork. Both accept AI-assisted work — say which tool and model in the
optional field, without account names or keys. Logs and patches are reviewed as text: never attach a game
file or a binary, and never run a command that a report supplies.

A change reaches a release in four stages: **candidate → hardware tested → cross-checked → ready for final
validation**. Only the last one ships, and anything that cannot be tested here stays marked experimental and
attributed to the hardware it was tested on.

## Build from source

Install Rust via rustup, Visual Studio Build Tools with the C++ x64 workload and Windows SDK, and an x64 DirectX Shader Compiler. This checkout specifies its Rust toolchain in `rust-toolchain.toml`. Set `DXC` to select a specific compiler. The launcher also needs Node.js 24, pnpm 11 and WebView2. Install NSIS for the Windows installer.

Run checks from the repository root in PowerShell. The launcher check installs the locked dependencies and builds the web UI before compiling the Tauri tests. These checks do not require game files.

```powershell
.\scripts\check.ps1                   # Runtime and launcher
.\scripts\check.ps1 -Scope Runtime    # Runtime only
.\scripts\check.ps1 -Scope Launcher   # Launcher only
.\scripts\tests\build-release.ps1     # Temporary packaging fixtures
```

Keep Cargo build outputs separate for each checkout. Sharing a target directory between checkouts can reuse stale binaries. Cargo's registry cache can still be shared. Replacement shaders compile with up to four DXC workers. Use `cargo build -j 1` to compile them serially.

To package a clean checkout, run the release script. For a local test build with uncommitted changes, pass `-AllowDirty`.

```powershell
.\scripts\build-release.ps1
```

The script builds `vodka.exe` with `-C target-cpu=x86-64-v3`, builds the legacy `vodka-avx1.exe` with `-C target-cpu=sandybridge`, and bundles both with `vodka-launcher.exe`, the `tools\ivb\` translator and the replacement shaders. It writes the portable folder, ZIP, installer and checksums under `dist\`. Use `-SkipInstaller` for a portable build. This also removes any previous installer from `dist\`. Use `-TargetDir` for a dedicated Cargo output directory or `-SkipBuild` to repackage an existing compatible release build. Extract the resulting ZIP outside the checkout and follow the quick start.

## License and credits

VODKA is licensed under **GPL-3.0-or-later**. Third-party source retains its upstream notices. Publish each binary release alongside equivalent access to the complete corresponding source for that exact build at no additional charge, including its build scripts, shader sources, and launcher sources when applicable. See [LICENSE](LICENSE) and [GPLv3 section 6](https://www.gnu.org/licenses/gpl-3.0.html#section6). The full credit chain is also in [CREDITS.md](CREDITS.md).

**PascalVODKA** is an unofficial fork of VODKA maintained by CheatoOfficial and contributors: [CheatoOfficial/pascalvodka](https://github.com/CheatoOfficial/pascalvodka).

- **pascal-gtx10**, by cicicitroen and contributors (GPL-3.0), is the source of this fork's GTX 10 support: the mesh-shader emulation integration, the indirect-light stand-in, clean ray misses, Pascal barycentric/16-bit lowering, the phone-screen fix, the far-cascade shadow option, and the pack launcher. [cicicitroen/pascal-gtx10](https://github.com/cicicitroen/pascal-gtx10).
- **pascal-gtx10's sources**, credited as their licenses require: **meshemu** (the FF7:Rebirth Mesh-Shaderless patch, first written by JamieTheAnything, GPL-3.0) for the mesh-shader emulation; **AMRIATO** (3amriiato) for corner draws, adapter choice, the NaN scrub and the left-out program list; **VIctory-Hydra** (ToLIMan), **beloooo** (VIctory-Belobug-AMD) and **avatarmanz** (VIctory-7900XTX) for the indirect-light stand-in; **darner-nomesh-patch** (cgz12345) for the far-shadows option. Links and commits are in [CREDITS.md](CREDITS.md#where-the-gtx-10-code-comes-from).
- **MVFG**, by Omnicrash ([larpcity/larp#98](https://github.com/larpcity/larp/pull/98)), ported from Swordpdf's [ps5-mvfg](https://github.com/Swordpdf/ps5-mvfg) (GPL-3.0). The camera-turn reset was first written for pascal-gtx10 ([#27](https://github.com/cicicitroen/pascal-gtx10/pull/27)).

- **VIctory**, by Marvisak and contributors, provides the original Xbox Series compatibility layer. [VIctory](https://github.com/Marvisak/VIctory).
- **XCL**, by ivall and contributors, served as a reference for title behavior. The resulting fixes were written in VIctory's code. [XCL](https://github.com/ivall/xcl).
- **Darner**, by TrustNo1 and contributors, provided mouse and keyboard bindings, 1:1 mouse look, map and menu hooks, and post-processing shader/hook strips (`depth_of_field`, `vignette`, `aim_vignette`, `dark_edges`, originally by way of VIda and ZiZc3's VI-Patch) ported from `v2026.12.04.01`. Darner also provided the benchmark baseline. [Darner](https://git.gtahub.st/TrustNo1/Darner).
- **larp (CNF build)** and its contributors provided the direct source base for this fork. [CNF-larp-GTA-6](https://github.com/roystonfernz21/CNF-larp-GTA-6).
- **Community Enhanced larp** (`gamingwithhomie/larp`) and its contributors provided several ported correctness, stability, performance, and screen-effect toggles (save recovery, indirect-record validation, BC7 dictionary decoding, GPU buffer sync/readback, `Wait32BitValueX` mask, Chapter 1 hang fix, upload deduplication, VRAM/RT/query optimizations, and PR #591 screen-effect wiring). [gamingwithhomie/larp](https://github.com/gamingwithhomie/larp).
- **VI-Ultrawide**, by outcome, provides ultrawide and any-resolution support with a scaled HUD (v0.1.9, built in as `crates/larp-ultrawide`). [outcome/VI-Ultrawide](https://github.com/outcome/VI-Ultrawide).
- **Universal MFG-Unlocker** (`dashdogy/MFG-Unlocker`), downloaded on demand with pinned SHA-256 verification by the launcher and `scripts/get-runtimes.ps1`, unlocks native Streamline DLSS Frame Generation on RTX 20/30/40 GPUs. [dashdogy/MFG-Unlocker](https://github.com/dashdogy/MFG-Unlocker).
- **OceanDrive**, by SpaYco and contributors (GPL-3.0), provided async depth-tested geometry / depth-only / shadow / quad-mask PSO compilation, slow PSO stall diagnostics, Series S native TAAU upscaler fallback, and automatic NVIDIA shader-heap profile setup. [OceanDrive](https://oceanport.site/SpaYco/OceanDrive).
- **Upstream `larpcity/larp`** contributors (GPL-3.0-or-later) provided dozens of ported CPU/GPU/DXR/shader/correctness improvements integrated across `v0.3.0`–`v0.4.0` (including `#930`, `#1017`, `#1092`, `#1127`, `#1140`, `#1400`, `#1403`, `#1418`, `#1432`, `#1436`, `#1437`, `#1444`, `#1447`, `#1459`, `#1465`, `#1477`, `#1526`, `#1549`, `#1585`, `#1640`, `#1679`, `#1684`, `#1700`, `#1712`, `#1713`, `#1716`, `#1717`, `#1719`, `#1735`, `#1755`, `#1769`, `#1774`, `#1818`, `#1820`, `#1837`, `#1860`, `#1864`, `#1874`, `#1965`, `#2458`, `#3096`, `#3121`, `#3145`, `#3251`, `#3531`). [larpcity/larp](https://github.com/larpcity/larp).
- **GIMZZY** (`GimzzyLarpSrcV3.0.0`, GPL-3.0-or-later) provided the audio crackling fix suite (MMCSS `"Pro Audio"` + `THREAD_PRIORITY_TIME_CRITICAL`, x86_64 MXCSR FTZ+DAZ denormal flushing, 60 ms XMA decoded-ahead lead buffer, pooled XMA/Opus buffers, non-blocking refill, 50 ms dry-hold), RAM/VRAM leak & settle-hitch cures (`drivercache` NVIDIA DXCache working-set trimmer, `sweepfree`, `cardwait`, placed-view shape ring & descriptor normalization), GPU overlap/RT improvements (`sendprep`, `placeline`, `cullfirst`, `LARP_RT_FAST_TRACE`), and `larp-shader` passes (`meshexact`, `interphigh`, `f16native`).
- **DropItLikeItsHot** (`RicerBoy/DropItLikeItsHot`, GPL-3.0-or-later), **MiniXS** (`Androtim/MiniXS`, GPL-3.0-or-later), and **Boxon** (`CaullenOmdahl/Boxon`, GPL-3.0-or-later) provided `LARP_FILLED_LEVELS` (`#764`), the `descriptor::remake` / `with_host_or_pending` fixes (`#469`/`#471`), 64-way address-striped `watch.rs` + 4 KiB dirty tracking + 2 MiB `cold_skip` + hybrid `frame.rs` spin-sleep + dynamic MMCSS `"Games"` worker boost (`MiniXS #482`).
