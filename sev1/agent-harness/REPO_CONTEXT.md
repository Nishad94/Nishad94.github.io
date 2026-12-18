# Repository context — inspected baseline

Pinned baseline: [adf3f21842f274815076e998c4a8006b0fdef4a7](https://github.com/Nishad94/Nishad94.github.io/commit/adf3f21842f274815076e998c4a8006b0fdef4a7), master, 2026-12-02. Static reading only; no live browser playthrough or performance benchmark was performed. Refresh this map on each run; source and tests override stale design notes.

| Path (repo root) | Observed responsibility / opportunity |
|---|---|
| sev1/index.html, styles.css | Browser entry, pinned Three.js 0.170.0 import map, overlays and HUD. Keep initial load and touch controls usable. |
| sev1/app.js | Orchestrator imports scenario, sim, world and audio; handleInteract, openCastModal, openStationModal, renderLiveScreensForStation, renderPackingTableControls and checkMissionCompletion are candidate seams for direct physical interactions instead of obligatory modal actions. Manual save/load and replay exist; inspect compatibility. |
| sev1/world.js | createCampusWorld, human rigs, terrain/water constraints, camera/input, scene tick, packet alert and cutscene handling. Use bounded interactables and visual projections of sim state; do not put authoritative transaction logic in render tick. |
| sev1/sim.js | Pure deterministic event-sourced kernel; seed + ordered command log, checkpoints/rewind, replayCommandLog, simulator factories, architecture evaluation. Extend this first for branching timeline experiments rather than replacing it. Render randomness/audio randomness must not enter sim outcomes. |
| sev1/scenario.js | GAME_META, ZONES, CAST, STATIONS, MISSIONS, CUTSCENES, NOTEBOOK_ENTRIES, CODEX_CARDS, PLAYER_PERSONAS, grading and guidance. Station simCommands already map to simulator calls. Preserve references or migrate with tests. |
| sev1/audio.js | Procedural Web Audio createSoundEngine, zone ambience, original guitar motif, footsteps, reward/alert/rewind/victory cues and TTS. Design reactive signals using existing engine; avoid new copyrighted music. |
| sev1/assets, ASSETS-LICENSE.md | Existing HDRIs, textures and models with documented licenses. Verify each new asset's origin, license and attribution. |
| worker/sev1-ai-worker.js | Bounded server-side specialist prompts, payload validation, model fallback, voice and presence routes; shared with sev2. Do not use public NPC endpoint as a general-purpose studio API. |
| tests/sev1-scenario.test.mjs | Scenario references, deterministic replay, payment, gate and architecture invariants. |
| tests/sev1.spec.js | Playwright browser integration with Three.js stub; useful for behavior, not evidence of real GPU performance or visual quality. |
| tests/sev1-ai-worker.test.mjs | Worker contract checks. |
| scripts/build-site.mjs, package.json, .github/workflows/pages.yml | Static Pages build, Node >=22, Markdown files filtered in game directories, master triggers deployment. |

## Current episode, not historical prototype
DESIGN.md contains earlier Root Cause Wilds campus and Kafka incident ideas; current scenario is Soundcheck at Monsoon Lake (later v3 section and source). The three current missions: ₹100 chai lost reply/idempotency and reconciliation; frozen gates with WAN down, LAN up and local atomic redemption; offline stage architecture under six faults. Do not mistake the earlier phantom charge campus for current runtime content.

The founder reports the interaction feels like a basic RPG: talking to NPCs, selecting prompts and code-pad interactions. That is qualitative owner feedback, not independent player data. The highest leverage question is whether to surface the existing deterministic mechanics as tangible world actions and feedback, rather than add lore or rebuild everything.

## Proposed (not implemented) integration
Project sim state into world props (queue, ticket scanner, physical till, animated tokens), map interaction IDs to validated simulator commands via app, subscribe audio and visuals to outcomes, expose explicit replay/branch snapshots. Keep a command/action contract shared by human and agent clients. Pin seed, log, schema version and scenario revision for evaluation. No claims of actual human/AI parity until observation permissions and tests verify it.

## Verification commands for future approved code changes
From repository root with Node 22+ and dependencies installed:
    npm run test:syntax
    node --test tests/sev1-scenario.test.mjs tests/sev1-ai-worker.test.mjs
    npx playwright test tests/sev1.spec.js
    npm run build
    npm test
Check a real browser on desktop and phone for frame time, input latency, readability, audio, initial load and screenshot evidence; stubs cannot prove those properties. For fast, repeatable browser evidence on the real GPU follow [DEV_LOOP](DEV_LOOP.md) (`node scripts/dev/verify-page.mjs ...`; set `PLAYWRIGHT_GL=d3d11` or `metal` to run Playwright on the GPU). No deployment without explicit authorization.
