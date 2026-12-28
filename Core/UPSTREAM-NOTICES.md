# Third-party source references

These are provenance notes for the upstream contributions used by Ultra Core.
Original issue numbers, repositories and authors refer to upstream revisions. They do not identify the authors of the Ultra changes.
Source locations below refer to the unmodified input files. See also LICENSE and the component notices.

### apps/larp/Cargo.toml

~~~
52 # (VODKA exits via TerminateProcess so atexit handlers do not run).
~~~

### apps/larp/build.rs

~~~
44 /// Embeds `VODKA_BUILD_ID` (set by `scripts/build-release.ps1` to the commit
~~~

### apps/larp/src/gi_ultra.rs

~~~
1 //! Ultra GI reflection ranges, adapted from aqu1nex (VODKA #533),
~~~

### apps/larp/src/hooks.rs

~~~
723 /// by vMohammad24 (GPL-3.0-or-later). VODKA ports by Kal0s-design and rinsrevenge.
~~~

### crates/larp-formats/src/bcpack.rs

~~~
1 //! BCPack texture decoding via Sergey Aksenov's fast-bcpack (vodka#470).
~~~

### crates/larp-formats/src/bcpack/bcpack.rs

~~~
406 // @SergeAx's fast-bcpack decoder (skuza-oss/vodka#470).
~~~

### crates/larp-formats/src/bcpack/parity.rs

~~~
202 // Fixtures via Sergey Aksenov (@SergeAx), skuza-oss/vodka#470, f408b7d.
~~~

### crates/larp-formats/src/bcpack/tests.rs

~~~
6 // (larpcity/larp#1855), via @SergeAx in skuza-oss/vodka#470, GPL-3.0-or-later.
7 // https://github.com/SergeAx/vodka/blob/f099b08011fc508d6c58969e36fb8616b28046ce/crates/larp-formats/src/bcpack.rs#L50-L62
~~~

### crates/larp-formats/src/texture.rs

~~~
503 // Each thick slab repeats the whole chain (oVolkra, VODKA #991,
~~~

### crates/larp-game/src/hooks.rs

~~~
2026 // SlyWater (vodka #930), from larpcity/larp #211. After taking the lock
~~~

### crates/larp-gpu/d3d12ma/seh_guard.c

~~~
2 // via VGLALALA/vodka-rdna bbd26617. Keep the complete SEH frame in C:
~~~

### crates/larp-gpu/src/cardmem.rs

~~~
134 /// Adapted from Testgithub-cpu's VODKA #1377. Keep the nearest band
136 /// drops as in VGLALALA's vodka-rdna 9cd83d07, even without refusals.
413 /// Adapted from hodenbaer's VODKA #1201 (1d8e69f1).
460 /// VODKA #1174 and #1199 for #962).
772 /// request and placements since the sample. Adapted from Arkenoz's VODKA #1008.
~~~

### crates/larp-gpu/src/copyback/buffers.rs

~~~
443 /// (adapted from CUWF, vodka #1048). Registration publishes the buffer and
~~~

### crates/larp-gpu/src/descriptor/host.rs

~~~
120 /// slotfree holds the slot (lemonteaau's larp-amd#209 via vodka-rdna
467 // VGLALALA/vodka-rdna 1d86ea3. Keep the original flags and slot tracking:
576 // on RT resolves (vodka-rdna 1e96b93). Other drivers keep the probe.
2654 // Original VODKA lock-free fast path for already-published draw slots:
~~~

### crates/larp-gpu/src/dlss/bias_mask.rs

~~~
2 //! Inspired by ZerefDragnee1l's LarpCity #1558. VODKA normally supplies the
~~~

### crates/larp-gpu/src/dlss/nr.rs

~~~
4 //! Adapted from bangforyourbuck-sudo (VODKA #479, 27e8bae), with the
~~~

### crates/larp-gpu/src/dlss/nr/timing.rs

~~~
1 //! Sparse local GPU timestamps, adapted from somacoder's VODKA #272.
~~~

### crates/larp-gpu/src/draw/water.rs

~~~
2 //! via aqu1nex (VODKA #533). See the paired tile and coordinate rules in
~~~

### crates/larp-gpu/src/framewarp.rs

~~~
11 //!   `tomk134/vodka-fw` v0.7.0-fw4 (`02792df`, GPL-3.0-or-later).
15 //!   enabled-mode defaults are adapted from `tomk134/vodka-fw` Build 21
16 //!   (commit `0ede3b2`, `patches/vodka-v0.7.3-framewarp.patch`,
17 //!   GPL-3.0-or-later) by tomk134 (`tomgks#1371` on Fluxer). VODKA keeps its
77 // Adapted from tomk134/vodka-fw v0.7.0-fw4 (02792df) with the Build 21
611 /// (tomk134/vodka-fw Build 21).
751 /// in ways no fixed stick gain follows (tomk134/vodka-fw Build 21).
861 /// `None` once the reports have stopped (adapted from tomk134/vodka-fw Build 21).
1168 /// cannot be seen, and its unevenness can (tomk134/vodka-fw Build 21).
~~~

### crates/larp-gpu/src/framewarp/field.rs

~~~
2 //! Adapted from tomk134/vodka-fw, fw4 (02792df2492a711c77b4903384f251dcb30741f6).
~~~

### crates/larp-gpu/src/framewarp/margin.rs

~~~
1 //! Optional mirrored borders for Latewarp. Adapted from tomk134's vodka-fw
3 //! https://github.com/tomk134/vodka-fw/tree/02792df2492a711c77b4903384f251dcb30741f6
~~~

### crates/larp-gpu/src/heapfeed/direct.rs

~~~
63 /// adapted from VGLALALA/vodka-rdna#79, @ddxsuperman). Defaults off because
~~~

### crates/larp-gpu/src/heaps.rs

~~~
69 /// VGLALALA's vodka-rdna 9cd83d07: one sweep interval past the budget.
294 // Adapted from iPixzl/larp's upload burst handling. Keep VODKA's
724 // Adapted from hodenbaer's VODKA #1541. A pool that cannot grow may
~~~

### crates/larp-gpu/src/host.rs

~~~
822 /// Optional card mirrors only. Adapted from dazacode's VODKA #919
~~~

### crates/larp-gpu/src/mips.rs

~~~
1505 /// Adapted from larpcity/larp#5698, including VODKA's GPU detile ops.
2897 /// cache (the contention described in MrHumanRebel's VODKA #947). A split
3084 /// Arkenoz's VODKA #1008 moves the scan earlier. Only crossing the actual
~~~

### crates/larp-gpu/src/mips/maintenance.rs

~~~
1 //! Adapted from MrHumanRebel's VODKA #947 (LarpCity #5698, 660b25f9,
~~~

### crates/larp-gpu/src/overlay/advisor.rs

~~~
50 /// by the pass recorder; F5, F6, F7, F9 and F10 are VODKA's too.
~~~

### crates/larp-gpu/src/ownedslab.rs

~~~
567 /// Owned-copy slab placement defaults on (VGLALALA, vodka#1634).
~~~

### crates/larp-gpu/src/pipeline/compiler_guard.rs

~~~
2 //! VGLALALA/vodka-rdna bbd26617 (v1.2.3). Only the D3D12 call is in SEH.
~~~

### crates/larp-gpu/src/pipeline/manifest.rs

~~~
10 //! (skuza-oss/vodka#1314).
~~~

### crates/larp-gpu/src/queue.rs

~~~
325 /// Ported from LarpCity PR #5706 (GPL-3.0-or-later), adapted to VODKA's
392 /// including a queue waiting on its first fence (vodka-rdna 66a9a94).
~~~

### crates/larp-gpu/src/refill.rs

~~~
1 //! Bounded upload heap growth, adapted from otormund's vodka #677 (a25f70de7d).
~~~

### crates/larp-gpu/src/rt.rs

~~~
2428 /// for its first build (vodka-rdna 48c2cb4, SousaTrashBin 747eec1).
3014 // Adapted from VGLALALA/vodka-rdna 9cd83d07 and VODKA #1568.
4460 /// Adapted from iceboerg00/larp-amd 5414ec2 via VGLALALA/vodka-rdna 6b35050
4461 /// and VGLALALA's VODKA #1160.
4492 // Tequila v0.2.0 (vaststudios, VODKA #669). Only allocate for an actual size query.
~~~

### crates/larp-gpu/src/shader_replace.rs

~~~
347 // iws322112 via lucasreis1 (vodka-rdna #51) and m0rsec (VODKA #1192,
~~~

### crates/larp-gpu/src/slotfree.rs

~~~
158 /// Adapted from lemonteaau's iceboerg00/larp-amd#209 via vodka-rdna
~~~

### crates/larp-gpu/src/streamline.rs

~~~
609 // Adapted from timorjay, VODKA #979.
~~~

### crates/larp-gpu/src/vendor.rs

~~~
88 // VGLALALA, vodka-rdna #164. Keep Wine on the original CFG.
96 // #1928 and VGLALALA's vodka-rdna #87: native glass only.
205 // VGLALALA #1161, vodka-rdna #27 and v1.3.0 (#41, #47). The breakable-glass
417 /// Before any worker, heap probe or cache key (vodka-rdna 830c64b, 48f5910).
443 // Adapted from VGLALALA/vodka-rdna b6572d08, via iceboerg00/larp-amd
~~~

### crates/larp-gpu/src/watch.rs

~~~
623 /// VODKA #1019). Both inputs are ordered by start: `ask_run` visits the
~~~

### crates/larp-gpu/tests/v072_cache_compat.rs

~~~
329 // From the published vodka-win64.zip (SHA-256
~~~

### crates/larp-hle/src/modules/dstorage.rs

~~~
241 /// Adapted from VGLALALA/vodka-rdna#80 (@ddxsuperman) and
2120 // Recovery and regression cases adapted from Elijah-J, vodka PR #2619.
3400 // (skuza-oss/vodka#470, GPL-3.0-or-later). See larp-formats/src/bcpack/tests.rs.
~~~

### crates/larp-hle/src/modules/dstorage/store.rs

~~~
134 // @fantastic-candy (skuza-oss/vodka#2181) for the batched writer.
616 // @hodenbaer (skuza-oss/vodka#2260): reject before scanning the
~~~

### crates/larp-hle/src/modules/gameinput/playstation.rs

~~~
1882 // ported (VODKA's map hooks differ from LarpCity's
~~~

### crates/larp-hle/src/modules/xasync.rs

~~~
550 // Adapted from pLexiiCoGrapher's VODKA #1391. Immediate dispatch or
892 // Provider overlap reported by pLexiiCoGrapher in VODKA #1391. As in
1461 // Adapted from pLexiiCoGrapher's VODKA #1391. Cancellation can release the
~~~

### crates/larp-hle/src/modules/xasync/tests/monitors.rs

~~~
1 //! Queue monitor lifetime regression reported by pLexiiCoGrapher in VODKA #1391.
~~~

### crates/larp-hle/src/modules/xasync/tests/provider_lifetime.rs

~~~
1 //! Provider overlap reported by pLexiiCoGrapher in VODKA #1391.
~~~

### crates/larp-shader/src/emit/bitcode.rs

~~~
1074 // Cone split adapted from Arkenoz's vodka PR #1141 (1dad346e).
1458 /// VGLALALA, vodka-rdna #164 (cool_fox): bypass empty join edges
~~~

### crates/larp-shader/src/emit/bitcode/opt.rs

~~~
15824 // Adapted from hodenbaer's ped_searches fixture in skuza-oss/vodka#1489
15826 // LeagueRaINi (larp-amd#1026) and VGLALALA (vodka#1162).
~~~

### crates/larp-shader/src/emit/bitcode/opt/amd_branches.rs

~~~
3 //! VGLALALA/vodka-rdna 6b35050 and 1d86ea3. Keep other programs and WARP
50 /// record search (LeagueRaINi, larp-amd#1026, VGLALALA, vodka#1162).
~~~

### crates/larp-shader/src/emit/by_hash.rs

~~~
95 // Private A/B for CS_TemporalResolve2_Water, adapted from PoolBoyVI's VODKA #1285.
710 /// VGLALALA/vodka-rdna 6b35050 and iceboerg00/larp-amd 526e909. This loses
~~~

### crates/larp-shader/src/emit/by_hash/code.rs

~~~
48 // f73e22b, via aqu1nex (VODKA #533). Full resolution dispatches
76 // PoolBoyVI, VODKA #1285. The nine history candidates are in-bounds
128 // LarpCity #5225. Backported by MarkPorohnja in VODKA #902.
1705 // geektechniquestudios (larpcity/larp #2998), via rinsrevenge (VODKA #404).
~~~

### crates/larp-shader/src/emit/by_hash/reflection_tests.rs

~~~
1 //! Ultra GI reflection rules, adapted from MarkPorohnja's VODKA #902 tests.
~~~

### crates/larp-shader/src/emit/by_hash/whole.rs

~~~
256 // megafist-dragon, VODKA #468, via recompdev/tequila 94e3ef88; paired-lane route
269 // VGLALALA/vodka-rdna #39 (c72843e4).
~~~

### crates/larp-shader/src/emit/lower.rs

~~~
48 /// Adapted from lemonteaau's iceboerg00/larp-amd#209 via vodka-rdna 1d86ea3.
1257 /// Aintor (vodka-rdna #159) and cool_fox. A limit exit through the
4786 /// Masked wave64 port from LarpCity #5857 and #5459 via lucasreis1, vodka-rdna #51.
~~~

### crates/larp-shader/src/emit/lower/join_tests.rs

~~~
1 //! Descriptor joins after a per-lane skip (VODKA #455, larp-amd #419).
~~~

### crates/larp-shader/src/emit/mod.rs

~~~
228 // VGLALALA, vodka-rdna #76. Keep v0.7.0's default pass mask on the
317 /// Adapted from VGLALALA/vodka-rdna 91aa79c. Fast math can spread NaN/Inf
875 // VGLALALA, vodka-rdna #63 (v1.3.3, retained in v1.4.0). Keep this
~~~

### crates/larp-shader/src/emit/partial_wave_tests.rs

~~~
1 // Adapted from lanjak's LarpCity #5459 tests via lucasreis1, vodka-rdna #51.
~~~

### crates/larp-shader/src/emit/widen_tests.rs

~~~
171 /// (VODKA #468).
~~~

### crates/larp-shader/tests/shadow_atlas.rs

~~~
99 // vodka-rdna keeps no replacement shader sources (they come from VODKA's release).
~~~

### crates/larp-ultrawide/src/patches.rs

~~~
1044 /// VODKA: whether the patcher's writes may still land, for a host that has to size memory from the outcome
~~~

### shaders/replace/0aa7934094794dbf.compute.hlsl

~~~
1 // Adapted from iws322112, LarpCity #183 via lucasreis1, vodka-rdna #51.
~~~

### shaders/replace/191ecaed66eea3b1.compute.hlsl

~~~
24 // jstBRA (larpcity/larp #5603, 9e7b1c3c48) and ly05010419 (VODKA #939). The tile list is R32_UINT, so
~~~
