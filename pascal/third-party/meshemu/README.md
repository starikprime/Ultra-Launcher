# meshemu proxy (`d3d12.dll`)

`d3d12.dll` here is the mesh-shader → vertex-shader proxy from the **pascal-gtx10**
pack by **cicicitroen**, built from **meshemu** by **JamieTheAnything** (see `CREDITS.md`).

On a GTX 10 card the layer cannot create mesh-shader pipelines, so this proxy is loaded
beside `vodka.exe` in `bin\` and converts the title's mesh draws into ordinary vertex
draws. Without it the mesh draws are dropped and the world renders mostly empty.

- Source: <https://github.com/cicicitroen/pascal-gtx10>, `meshemu/` at commit
  **`00422be9`** ("meshemu sans gels"): late pipeline builds run on a builder thread instead
  of the thread that records draws. The pack v1.2 binary predates that commit.
- Built here from `meshemu/proxy` (meshemu 0.3.1-beta) with MSVC
  `/LD /O2 /Oi /Gy /Gw /arch:SSE2` and `ml64` for `exports.asm` + `genhooks.asm`
  (no `/arch:AVX2`, no `/GL`/LTCG). `meshemu\sync-build.txt` restores the old on-thread builds.
- SHA-256: `9165F9726B5869F496334E1873DF17CDF16D71A892594466D987349B32D260F4` (688,128 bytes).
  The 0.9.8 binary (`51C8824D…7624`, 698,880 bytes) came from the pack's
  `compiler-meshemu.ps1` default and was accidentally built with `/arch:AVX2`
  (BMI2 `shlx` + AVX2/FMA); it crashed with `0xC000001D` on Ivy Bridge CPUs (#108).
  The rebuilt proxy has **no BMI2** (`tools/ivb/scan_legacy_pe.py d3d12.dll` exits 0);
  its remaining AVX2/FMA/LZCNT instructions are only in MSVC CRT helpers guarded by
  `__isa_available`, the same pattern as the Elzu GTX10 pack v0.1 proxy known to run on Ivy Bridge.
  Previous pack v1.2: `52A12D8DCAF4DCECB2091C0E9F06BB28F8D8BE0D58721CA634E8CA19AB5B313C`.
- Redistributed under the same GPL-3.0 terms as the rest of this repository, with the
  upstream credits kept intact.

`scripts/build-release.ps1` copies this file to `bin\d3d12.dll` in the release package.
Replace it only with a proxy built from a newer pack commit, and update the source and hash above.
