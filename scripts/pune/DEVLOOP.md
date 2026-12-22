# Pune world: dev-loop chronicle and speed-ups

Why this exists: the Pune world (Epic #20) took many hours, and most of the waiting was the *verify* half of the
edit → verify loop. This records what actually happened, what was measured, and what changed. Numbers are
labelled **measured** (re-runnable) or **estimate**. Nothing here is a production or real-user performance claim.

## Timeline (local time, from git and the session store)

| time | milestone |
| --- | --- |
| 02:54 | session starts (epic + sub-issues #20–#36 created early) |
| 04:16 | `7b8ea44` data pipeline, loader/ETA overlay, sim map, terrain/buildings/landmark modules |
| 04:32 | `fbdde7c` people system, calm HUD, Toffee, Talk panel |
| 05:59 | `000efe5` first browser render (baked OSM, Sentinel-2) |
| 06:00 | `36aea6e` `.gitattributes` keeps baked data byte-exact |
| 07:00–08:30 | scale/realism pass, GPU-accelerated verification (this change) |

## Where the time went

Tool time recorded in the session store (covers only the synced part of the session, so treat as a sample):

| activity | calls | minutes |
| --- | ---: | ---: |
| data fetch / bake (Overpass, Sentinel-2, DEM) | 45 | 29.9 |
| polling sleeps while waiting for browser runs | 5 | 9.4 |
| browser verification runs | 8 | 9.1 |
| unit tests | 14 | 8.6 |
| other shell | 64 | 9.2 |

Largest single waits: a 17.9 min Overpass probe (public mirrors rate-limit with 429/502/504), 4 min and 3 min
`Start-Sleep` polls on a browser run. Most of the 6 h wall clock is *not* tool time: it is model reasoning, context
resets, an app shutdown, user steering, and coordinator traffic. The store cannot attribute that part.

The loop that hurt was verify. Every browser check ran on **SwiftShader** (software WebGL) because that is what the
CI-style Playwright flags request:

* ~1–2 fps, screenshots 10–50 s each (**measured**: 19 desktop shots = 470 s, 18 mobile = 498 s, avg 25–28 s)
* ~30 s to load Pune, ~15–20 min for a desktop + mobile run

So a visual bug (oversized people, sepia "200 years ago" skyline, NaN terrain, attribute-limit shader error) cost
one 15–20 min round trip per hypothesis, and several were found only by looking at a screenshot.

## Root cause and fix

`scripts/dev/gpu-probe.mjs` benchmarks headless backends on this machine (Snapdragon X, Adreno X1-85):

| backend | fill-rate benchmark |
| --- | ---: |
| `--use-angle=swiftshader` (what we used) | 7.8 fps |
| Chromium headless default | 16.6 fps (also software) |
| `--use-angle=d3d11-warp` | 8.4 fps |
| **`--use-angle=d3d11` (real GPU)** | **305 fps (39x)** |

`scripts/dev/gl-browser.mjs` now launches on the real GPU by default, verifies the reported renderer is not software,
and falls back to SwiftShader automatically (CI/no GPU). `DEV_GL=swiftshader` (or `PUNE_GL`) forces software.
Both `verify-browser.mjs` and `verify-toffee.mjs` use it and record the renderer in `report.json`. The generic, reusable
version for any page is `scripts/dev/verify-page.mjs`; the playbook for future feature loops is
[`sev1/agent-harness/DEV_LOOP.md`](../../sev1/agent-harness/DEV_LOOP.md).

## Measured result (same checks, same machine)

| check | before (SwiftShader) | after (GPU) | change |
| --- | ---: | ---: | ---: |
| screenshot, avg | 24.7 s desktop / 27.7 s mobile | 0.90 s / 0.69 s | -97% |
| all 37 screenshots | 968 s | 29.5 s | -97% |
| Pune load (overlay `totalMs`) | ~30 s | 2.3 s desktop / 2.9 s mobile | -90% |
| Toffee close-up check | 314 s | 34 s | -89% |
| full desktop + mobile verification | ~15–20 min (estimate from earlier runs) | 189 s cold, 97 s warm | -83% to -92% |

**Verdict on "60% faster":** the iteration loop (edit → look at the result) is measured at roughly -83% to -92%,
beyond the 60% target. That is not the same as the whole project being 60% faster: model thinking, coordination and
one-off data baking are untouched. Baked data is cached in `scripts/pune/.cache`, so re-baking is rare.
A side benefit: real-GPU rendering is what players see, and it unblocks real frame-rate measurement.

## Faster loop, in order

1. `node --test tests/fogsplit-pune.test.mjs tests/fogsplit-people.test.mjs tests/fogsplit-sim.test.mjs` (~5 s).
2. Probe numbers in Node before opening a browser (road-clearance cost was measured at 20–100 ms this way).
3. `node scripts/pune/verify-toffee.mjs --out <dir> --who <id>` for one character (~35 s).
4. `node scripts/pune/verify-browser.mjs --out <dir> --only desktop --quick` for a fast pass; full run before commit.
5. Start long runs in async mode and wait for the completion notification instead of `Start-Sleep` polling.

## Shift-left: bugs that are now caught without a browser

| late find | invariant now in `tests/` |
| --- | --- |
| people ~40x too big next to buildings | person : 7 m house height ratio is ~1 : 4, cat < 35% of a person |
| NaN terrain (`ImageBitmap.close()` zeroes size) | `decodeHeightPng` keeps the bitmap size |
| sepia low-rise skyline | `inferHeights` lifts untagged cells by district |
| houses standing on roads | road clearance drops/trims boxes; none overlaps a street |
| named characters buried in a landmark plate | nobody is ever inside a plate; walkers turn back at its edge |
| Toffee speeding up during weave or plate-edge returns | encounter movement, including steering clearance, fits each frame's Pune-scaled speed budget |
| repeated room saves restarting Pune or overwriting peer state | save-owned downloads retain only the latest snapshot; ordered event POSTs coalesce snapshots, acknowledgements use a server-only revision cursor, and SQLite retains per-writer save sequence high-water marks even across peer writes |
| Toffee flipping direction at a clamped landmark-edge goal | clamped goals retain outward numeric clearance and aligned radial arrivals settle without half-circle detours |
| a building hiding Toffee after Field Note → Talk | selected-cat focus temporarily cuts away only blocking building instances, restoring their exact transforms on deselection/map changes; `fogsplit-people.test.mjs` covers duplicate hits and restoration |

## Still open

* A persistent dev browser (keep Pune loaded between shots) would remove the remaining ~2–3 s load per run.
* Real-GPU frame-rate and thermal numbers for mobile devices (this laptop GPU is not a phone).
* `GL_PROFILES.d3d12` currently resolves to SwiftShader here; kept only as a probe option.
* Toffee encounters can still enter coarse building massing. The Talk-view cutaway preserves the existing camera and movement; it is not general pedestrian/building collision avoidance.
