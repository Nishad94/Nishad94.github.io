# Feature dev loop — fast, repeatable verification for build workers

Scope: the **implementation** stages that follow an owner-approved concept (human-approved workers edit code; design roles never do). Origin: the Pune world for FOGSPLIT (Epic #20) spent most of its waiting time in the verify half of edit → verify. Numbers below were **measured on one Snapdragon X / Adreno X1-85 Windows laptop**; they are targets to re-measure, not guarantees, and say nothing about phones or players' GPUs.

## 1. Measured baseline and result

| step | software GL (SwiftShader, what Playwright defaults to headless) | real GPU (ANGLE/D3D11) |
|---|---:|---:|
| fill-rate benchmark | 7.8 fps | 305 fps (39x) |
| screenshot, average | 25 s | 0.9 s |
| load a 156k-building city | ~30 s | ~2.5 s |
| desktop + mobile verification | 15–20 min | 97–189 s |

Rule: **evidence must say which renderer produced it** (`report.json` records it). GPU screenshots show what players see; software runs are acceptable only as a CI fallback.

## 2. The ladder (cheapest check first; do not skip rungs)

1. **Pure-logic tests in Node (seconds).** Anything that can be a number is a unit test: scale ratios, geometry bounds, planners, simulation determinism. `node --test tests/<area>*.test.mjs` plus `npm run test:syntax`.
2. **Probe real data in Node before opening a browser.** Time and count the planner on the real baked data (e.g. boxes before/after, build ms) with a throwaway script; keep only the invariant as a test.
3. **One-character / one-scene close-up (~35 s).** Isolate the thing you changed (`scripts/pune/verify-toffee.mjs --who <id>` is the pattern). Look at the image; do not trust a flag.
4. **Generic page check (~10 s):** `node scripts/dev/verify-page.mjs --path "/<game>/" --ready "<js expr>" --eval "<js expr>" --out <dir>` serves the repo (or `--root _site` for the built site, or `--url` for a live page), screenshots desktop and mobile and writes `report.json` with timings, console errors and failed requests.
5. **Full feature verifier before commit (~2–3 min).** Per-feature scripts such as `scripts/pune/verify-browser.mjs` (shots, state, switching, draw calls, sim ticks).
6. **Whole suite once before shipping:** `npm run test:syntax`, `node --test tests/*.test.mjs`, `npm test` (set `PLAYWRIGHT_GL=d3d11` on Windows or `metal` on macOS to run the Playwright suite on the GPU; unset keeps CI behaviour), `npm run build`, then re-run rung 4 against `--root _site`.
7. **After a deploy, verify the live site (read-only, ~2 min).** Wait for the Pages run to finish, then run the same verifier against the origin, e.g. `node scripts/pune/verify-browser.mjs --url https://nishad.ai --out <dir>` or `verify-page.mjs --url <page>`. Check the build stamp in the served HTML (`?v=<head12>`) matches the merge commit, then read the report: console errors, failed requests, draw calls and switching must match the pre-merge numbers. `master` is PR-only, so the order is: PR, CI green, merge, Pages run, live check.

## 3. Tools (all under `scripts/dev/`, none ship to Pages)

| file | use |
|---|---|
| `gl-profiles.mjs` | Chromium flags per backend; platform default order; falls back to SwiftShader. Pure data. |
| `gl-browser.mjs` | `launchBrowser()` returns `{ browser, gl, renderer, software }`. `DEV_GL=swiftshader` forces software. |
| `gpu-probe.mjs` | Benchmarks each backend on this machine; run it first on a new machine. |
| `static-server.mjs` | Hardened static server (stays inside root, never throws after headers are sent, no-store). |
| `is-main.mjs` | `isMain(import.meta.url)`: cross-platform "was this script launched directly" guard. |
| `verify-page.mjs` | Generic desktop + mobile check described above. |

Executable tooling lives here, **not** in `sev1/agent-harness/` (the harness is Markdown-only and Pages filters only `.md` there).

## 4. Shift-left checklist for visual features

Each of these was found late, by looking at a screenshot. Add a Node test the first time you hit one:

- **Scale:** compare every new character/prop against the world's real unit (a 1.7 m person ≈ 1 : 4 of a 7 m house). Check game code the new map *inherits* (existing pawns, pedestrians, markers tuned for other maps), not just new code.
- **Overlap:** geometry placed on data (buildings on roads, characters inside landmark plates). Assert minimum clearance on the real data.
- **NaN/degenerate:** audit meshes for non-finite positions (`ImageBitmap.close()` zeroes width/height; sample before closing).
- **Shader limits:** WebGL allows 16 vertex attributes; pack custom ones (vec3 rigs) rather than adding more.
- **Translucency/overdraw:** list translucent meshes; draw-call budget compared against the most expensive existing map in the same harness.
- **Honesty labels:** inferred or artistic data is labelled in game and docs (Measured / Photo-derived / Artistic).
- **Server contracts:** when UI talks to a gateway, read its limits from the source (e.g. `inference/gateway.py` allows 10 messages) inside the unit test so the client cannot drift past them.
- **Cleanup order and leaks:** anything that disposes by walking a scene graph must run *before* the graph is cleared. Add a map-switch loop that records `renderer.info.memory` (`__FOGSPLIT__.getMemory()`) and assert it does not climb on revisits.
- **Angles and handedness:** baked angles (`atan2(dy, dx)` in grid space) and THREE `rotation.y` have opposite signs. Assert the resulting axis direction, not just that a number exists.
- **Cancel, failure and idle paths of loaders:** exercise each in a real browser (abort the manifest request, cancel mid-load) and confirm the overlay, the active map and Retry behave. Idle placeholders must not lock UI built from the first snapshot.
- **Cross-platform entry guards:** use `pathToFileURL(process.argv[1]).href` (`scripts/dev/is-main.mjs`), never a hand-built `file:///` string, and make fallbacks survive a profile that throws.

## 5. Working rules

- Start long runs in async mode and wait for the completion notification; do not poll with `Start-Sleep`.
- Verifiers write partial reports after each phase and use per-shot timeouts, so an interrupted run still leaves evidence.
- Time-box each worker (about 12–20 tool calls) and give file-disjoint ownership; one coordinator runs the batched verification.
- Public Overpass/Copernicus mirrors rate-limit: cache downloads in a gitignored folder and retry with backoff; never re-fetch to re-render.
- Keep a status update cadence on the epic issue: progress, done, remaining, ETA range with assumptions (or "Unknown"), blockers, real commit links. Do not claim milestones, deployment or GPU performance you did not measure.

## 6. Evidence block to paste into a status update

```
Commit: <sha>   Renderer: <report.gl.renderer>   Viewports: desktop 1440x900, mobile 390x844
Shots: <n> ok / <n> failed   Console errors: <list or none>   Draw calls: <a/b/c>
Unit tests: <n>/<n>   Syntax: ok   Verification wall time: <s>
Limitations: <what this laptop/GPU/stub cannot prove>
```

## 7. Adding it to a run

Fill the "Verification environment" line of [RUN_BRIEF](templates/RUN_BRIEF.md) and cite this file in the implementation worker's prompt. No deployment without owner authorization; a requested deployment is a separate, explicit step.
