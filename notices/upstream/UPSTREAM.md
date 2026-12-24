# Tracking upstream and other forks

PascalVODKA is based on **VODKA v0.7.5** (upstream commit `926b76cb0a931daeb6f8bf04cd99907f4ff2f1cf`).
The repository keeps upstream's full history, so new upstream commits merge normally. As of 2026-12-20,
upstream `skuza-oss/vodka` is at **v0.8.1** (`da4549a766325faecbd58d7c0b830b1614d2b44b`), **229 commits**
ahead of this fork's base; the full rebase is still planned with no ETA (#110). Current fork release: **v0.9.14**.

## Remotes

| Remote | Repository | Use |
|---|---|---|
| `origin` | [CheatoOfficial/pascalvodka](https://github.com/CheatoOfficial/pascalvodka) | this fork; push here |
| `upstream` | [skuza-oss/vodka](https://github.com/skuza-oss/vodka) | read-only; fetch and inspect/merge |
| `larp` | local `E:\up-main` (gamingwithhomie/larp) | reference larp tree |

## Branches

- **`main`** — PascalVODKA: upstream v0.7.5 plus the GTX 10 port, legacy AVX1 support and fixes. Pushes go to `origin/main`.
- **`vodka-main`** — pristine mirror of `upstream/main`. Never commit on it; use it to diff or reset.

## Check for a new upstream

```powershell
git fetch upstream main
git log --oneline main..upstream/main
git log --oneline 926b76cb..upstream/main
gh release list -R skuza-oss/vodka
```

**Tag names collide:** this fork's `v0.8.0`/`v0.8.1` tags are PascalVODKA releases, not upstream VODKA
tags (the fork's own numbering passed upstream's). Do not run `git fetch upstream --tags` blindly or force
upstream tags over local ones; inspect upstream with `upstream/main` or `gh release view -R skuza-oss/vodka`.

A scheduled workflow (`.github/workflows/upstream-watch.yml`) also runs every Monday and opens an
issue titled `Upstream VODKA vX.Y.Z is out` when a tag newer than the version in the launcher manifests
appears. Run it on demand from **Actions → upstream-watch → Run workflow**.

## Merge a new upstream release

```powershell
git switch main
git fetch upstream main
git merge upstream/main
```

Conflict hotspots (our additions, not upstream's):

| File | What lives there |
|---|---|
| `crates/larp-gpu/src/draw.rs` | meshemu hooks, ambient stand-in, shadow skip |
| `crates/larp-gpu/src/host.rs` | hitch logger, `LARP_AGILITY` runtime choice, present path |
| `crates/larp-gpu/src/pipeline/make.rs` | async mesh, `LARP_LEAVE_OUT`, GTX 10 hang skips |
| `crates/larp-gpu/src/dlssfg.rs` | MVFG generator, `LARP_FG_TURN_RESET` |
| `crates/larp-gpu/src/meshemu.rs` | the mesh-shader emulation itself |
| `apps/larp/src/agility.rs` | Windows D3D12 vs Agility SDK selection |
| `apps/larp/src/main.rs`, `crates/larp-loader` | IVB TLS scratch reservation, translated image loading |
| `launcher/src-tauri/src/updater.rs`, `launcher/src-tauri/src/cpu.rs`, `process.rs` | update source, AVX1 fallback, lighting profile |
| `launcher/src` | English-only UI, Pascal Lighting Profile switch |
| `third-party/meshemu` | baseline-SSE2 `d3d12.dll` proxy and meshemu files |

Rules of thumb:

1. Take upstream's side for VODKA's own code unless the hunk is one of ours above.
2. Re-apply our call sites by hand inside upstream's functions, not the other way round.
3. Keep `LARP_*` switch names stable: users' `Run-Tuned.cmd` depends on them.
4. Keep the fork's shader replacements and `shader-replace\` counts (`usable=95`) intact.

## After merging or cherry-picking

1. `cargo check --release -p larp` (a full `scripts/build-release.ps1` also works).
2. Bump the version in **all five** places together; the release script refuses a mismatch:
   - `launcher/src-tauri/Cargo.toml`
   - `launcher/src-tauri/Cargo.lock`
   - `launcher/src-tauri/tauri.conf.json`
   - `launcher/package.json`
   - `CHANGELOG.md` (`## x.y.z` heading)
3. Run the affected tests (`cargo test -p larp-gpu --lib`, `-p larp-hle`, `-p larp-shader` as relevant).
4. Build, test on the GTX 1080 Ti (or a representative GTX 10 card), and update the measured table in
   `README.md` if the numbers move.

## Ported upstream commits

These upstream commits are in this fork ahead of the full v0.8.x rebase (all from `skuza-oss/vodka`,
GPL-3.0-or-later). Each was cherry-picked on a branch from `main`, with test-hunk conflicts adapted to this
base and covered by the existing test suites.

| Commit | Change | Origin / credit |
|---|---|---|
| `0ed001f0` | `gpu: flush pending barriers before recording indirect clamps` | adapted from recompdev/tequila `d1ddaed7` |
| `6c9ab454` | `fix(gpu): clear observed XeSS frame generation when status query fails` — adapted to clear `SHOWN_EACH` in this base | skuza-oss/vodka |
| `e4cf5402` | `fix(gpu): Use filter reduction bits to identify comparison samplers for mip bias (#4160)` | #4160 by @akaydesu |
| `65c272da` | `fix(gpu): Repair incomplete streamed textures on a complete 2D read (#4020)` | #4020 by @Htaie |
| `8824de09` | `dstorage: retry failed zlib reads without the Windows file cache` | adapted from recompdev/tequila#8 `ceca52de` by @faisalkindi |
| `3377e4e9` | `perf(gpu): detile CPU-readable mip zero once per slice` | larp-more-better/larp-more-better#219 `9e8c02b8` by EmanuelErnesto |
| `7971c019` | `perf(hle): read plain files directly into held mip buffers` | larp-more-better/larp-more-better#219 `1b361fb1` by EmanuelErnesto |
| `aba9afc4` | `perf(gpu): inline tablefill::will_write and written fast-path checks` | skuza-oss/vodka |
| `b8671759` | `perf(gpu): Reuse refresh scratch lists and hash shadow ranges without SipHash (#4270)` | #4270 by @Finesse9x (shadow/watch parts only) |
| `8f400a64` | `fix(gpu): Preserve unused descriptor ranges across bundle refills (#4007)` | #4007 by @Htaie |

## Evaluated upstream and fork candidates (not yet ported)

The rest of upstream `v0.7.6`–`v0.8.1` is mostly a larger rebase and depends on infrastructure not present at
our v0.7.5 base. The following were reviewed on 2026-12-20 and left for the rebase or a dedicated port branch:

- **Trail/scattering dispatch split `9eaebdc8` (#4224 by @Vukolak, @CoverRat, @mirjomi):** tested in 0.9.11
  and deferred. At ~5.1–5.3k draws in the motel corridor the live GTX 1080 Ti measured 28.1–28.5 base fps
  (35.3 ms) with it versus 29.5–30.0 base fps (33.3 ms) on 0.9.10 — the new trail-map split pass costs
  about 2 ms/frame and drops the 2x shown floor below 60. Worth re-taking only with a GPU budget check or
  as an opt-in switch (`OVER` additions are the three hashes `0f303afc7d91c03a`, `1a90e86251be0059`,
  `731a39171b568298`).
- **Upstream v0.7.8–v0.8.1 performance/VRAM work (rebase-scale):** submission/descriptor hot paths
  (`f50e8b76`, `0089284e`, `823ce578`, `5be1e92b`, `d0456a4f`), pager overlap fix (`c21b51c3`), recycled
  host clear (`d96453a3`), per-slice mip masks (`a39824e1`), `texevents` lock elision (`be442fa8`),
  `safecopy`/`heapfeed` (`7ce22e1b`, `5be1e92b`), directslab/twin/RT slab VRAM tuning (`82200c57`),
  offline pipeline-worker recovery (`820c5027`), frame-generation readiness/UI improvements
  (`b4e1bf85`, `e58ef5a5`, `c558d3d9`, `6ef33e42`), protocol/diagnostic fixes and the launcher v5 redesign.
  `c21b51c3` (shared pager slots reused while a storage write overlaps them) is a correctness fix worth
  taking with the pager/VRAM batch rather than alone.
- **Launcher hardening `1b586687`, `b6eba2c4`, `94ca6b8c`:** ignore game mod DLLs beside the launcher and
  keep DLL search restriction process-local (a `winmm.dll`/`dxgi.dll`/`d3d12.dll` proxy next to the launcher
  can otherwise be loaded into it). Our launcher predates the `platform/windows` module; port into
  `launcher/src-tauri` with the `windows` crate.
- **[ka1qux/clancy-larp](https://github.com/ka1qux/clancy-larp) v1.11.0 (`5f759833`, 2026-12-19):** active
  fork with 8 GB-card memory work: alias-pool sharing that follows a chosen card budget, small card heaps
  for cards under 10 GB (`CLANCY_SMALL_HEAPS`), geometry chunks of 1–2 MB, view-heap residency refused
  instead of losing the device, list-memory budgeting, faster structurisation table for large compute
  translation, and guarded ray-hit reads in 13 shader replacements. File names are `clancy-gpu`/`clancy-hle`
  and it builds on newer larp; needs a dedicated port after the rebase. Most relevant to 8 GB GTX 1070/1080
  reports.
- **[Elzu400/larp-pascal-ivybridge](https://github.com/Elzu400/larp-pascal-ivybridge) (`e6ba2acd`)** and
  **[allydevs0/unlarp-ivybridge](https://github.com/allydevs0/unlarp-ivybridge) (`02ea1fc2`):** static AOT
  translators for Ivy Bridge. Both target AVX1 + SSE4.2 + **F16C** and do not lower `VCVTPH2PS` / `VCVTPS2PH`;
  since 0.9.13 our own `tools/ivb/ivb_lower.py` lowers F16C for Sandy Bridge support, so this no longer blocks us.
  allydevs0 also has translator improvements (trampoline coalescing, in-place NOP/PAUSE for `monitorx`/`mwaitx`,
  short-jump islands, static `clzero`/`clwb` translation) worth reviewing for `tools/ivb`.
- **[cgz12345/larp-nomesh-patch](https://github.com/cgz12345/larp-nomesh-patch) (“Vodka Legacy” v0.8.9,
  `0e314d5f`, 2026-12-19):** legacy-GPU fork (Volta/Pascal no-barycentrics/non-RT) distributed as patch sets;
  recent commits are documentation/release notes only since 2026-12-15. Its far-cascade and barycentric work
  is already credited in this fork.
- **[acidzloco/gtx-pascal-release](https://github.com/acidzloco/gtx-pascal-release) v4.1 (`50cad4c4`,
  2026-12-14):** community Pascal package with BC1/BC3-compress shader replacements, `SkyMiss`/reflection
  defaults and a gamma-20 preset. Mostly docs/launcher after Dec 14; evaluate its shader replacements
  separately before merging.
- **[gleb4456/LARP-no-rtx-fix](https://github.com/gleb4456/LARP-no-rtx-fix) (`98e1e6f9`):** source ZIP and
  `PATCH-soft-rt.txt`; the soft-RT path is already in this fork as `LARP_SOFT_RT=1`.
- **[cicicitroen/pascal-gtx10](https://github.com/cicicitroen/pascal-gtx10) v1.2:** no new release since
  2026-12-09; our meshemu files and proxy source come from the same pack commit (`00422be9`), with the proxy
  rebuilt baseline SSE2 in 0.9.9.

## About the GitHub fork badge

GitHub cannot mark an existing repository as a fork. Tracking is done with the `upstream` remote,
the `vodka-main` branch and the watcher issue. A true fork network entry would require creating the
fork on GitHub first and pushing this history into it.
