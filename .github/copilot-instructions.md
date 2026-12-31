# Copilot Instructions — `nishad://multiverse` (`nishad.ai`)

Static personal site, interactive AI terminal, technical blog, 3D engineering games (`/sev1/`, `/sev2/`, `/fogsplit/`), and Game AI Studio (`/studio/`). Detailed reference docs live in `AGENTS.md`, `MEMORY.md`, `.github/skills/issue-tracking/SKILL.md`, and `.github/skills/chronicle-harness/SKILL.md`.

## Build, Test & Windows Worktree Setup

### Common commands
- **JS & inline-HTML syntax check:** `npm run test:syntax`
- **Build static site to `_site/`:** `npm run build`
- **Single Node unit test:** `node --test tests/<name>.test.mjs`
- **All Node unit tests:** `node --test tests/*.test.mjs`
- **Single Playwright spec / test:** `npx playwright test tests/<name>.spec.js` (or add `-g "<title pattern>"`)
- **Blog tests only:** `npm run test:blog`
- **Full suite (Node + Playwright Chromium/Firefox):** `npm test`
- **Local static preview (`http://127.0.0.1:8000`):** `npm run preview` (or `npm run preview:inference` for local Qwen chat + `/metrics/`)
- **Private Go dashboard (`dashboard/`):** `cd dashboard && go test -race ./... && go vet ./...`

### Windows & parallel worktree rules
- **Fresh worktrees omit `node_modules`:** Check `Test-Path node_modules` and run `npm ci` before `npm run build` or `playwright test` (otherwise `markdown-it` / `@playwright/test` fail with `ERR_MODULE_NOT_FOUND`).
- **Avoid the Windows Store `python` stub:** On Windows, `tests/gateway.test.mjs` and Playwright's `tests/serve.py` fail with exit code `9009` unless `PYTHON` points to the local runtime:
  ```powershell
  $env:PYTHON = Join-Path $env:LOCALAPPDATA 'nishad-ai\python\python.exe'
  ```
- **Parallel Playwright ports:** `playwright.config.js` auto-allocates a free `127.0.0.1` port when `PLAYWRIGHT_PORT` is unset or `0` (or honors `PLAYWRIGHT_PORT=18775`). Run targeted checks (`npm run test:syntax` + relevant `node --test` + single spec) first, reserving full `npm test` for final verification.
- **Windows ARM64 Wrangler deploys:** Run Cloudflare Wrangler through the isolated x64 Node CLI runtime (`%LOCALAPPDATA%\nishad-ai\node-v22.23.3-win-x64\npx.cmd`) rather than ARM64 `npx` to avoid `workerd`/EPERM failures.

## High-Level Architecture

- **Buildless homepage + static generator:** `index.html` contains the homepage HTML, CSS, hash router (`.view[data-view]`, `.tab[data-view]`), and terminal wiring with zero runtime dependencies. Do not migrate it to a framework. Use `window.history` inside `index.html` (a local `history` variable shadows the global), and keep the primary `/blog/` nav link free of `data-view`.
- **Content vs. UI split:** Change what the AI knows or says in `ontology.js` (`PROFILE`, `CAREER`, `EDUCATION`, `SKILLS`, `PROJECTS`, `BRANCHES`, `LORE`, `PERSONA`, `PRIVACY_RULE`, `buildChatSystemPrompt()`, `buildGeneralChatSystemPrompt()`). Keep the data coarse (durations and countries only, first name only) and keep internship vs. full-time distinctions intact.
- **Anonymity (founder mode):** The owner builds in public under a first name only. Never add the surname, LinkedIn/social-profile links, emails (personal or corporate), phone numbers, school names, awards, city-level life locations, calendar dates for career/education, or extra named employers to any public file, commit, issue or PR comment. Commit with the noreply identity (repo-local git config is set; `scripts/check-commit-identity.mjs` fails PRs whose new commits use any other author/committer email). `scripts/privacy-guard.mjs` (hashed-token scan) fails `npm run build` and `tests/privacy-guard.test.mjs` on violations; see `AGENTS.md` "Anonymity rule".
- **Three-tier Terminal AI routing:**
  1. **Self-hosted default (`AI_PROXY_DEFAULT` / `INFERENCE_CHAT_ENDPOINT` in `deployment.js`):** Qwen3.5-9B via `llama.cpp` + loopback Python FIFO gateway (`inference/gateway.py`, 1 active + 10 waiting, 60s wait, HTTP 429 `queue_full`) behind a Cloudflare Worker.
  2. **Explicit session BYOK:** OpenAI `gpt-4o` unlocked only per session via `key`/`MULTIVERSE`, bounded by `SPEND_CAP`; never auto-activate a stored key.
  3. **Browser fallback:** Lazy `SmolLM2-360M-Instruct` via WebLLM/WebGPU (2048 context).
  Keep `intent: "general"` prompts and 4-turn tab-only conversation memory strictly isolated from personal/site grounding.
- **Sub-apps & separate services:**
  - **3D Games (`/sev1/`, `/sev2/`, `/fogsplit/`):** Primary AI via Cloudflare Workers AI (`worker/sev1-ai-worker.js`) with automatic SSE failover to `INFERENCE_CHAT_ENDPOINT`.
  - **Game AI Studio (`/studio/`, `/studio/boards/`):** Built via `scripts/studio-server.mjs` and `scripts/studio-boards.mjs`. Private runs, plans, custom agents, and checkpoints stay outside Pages output.
  - **Spotify POC (`spotify.js`, `spotify-ui.js`, `spotify-callback.html`):** Browser-only PKCE (`127.0.0.1:8000/spotify-callback.html` locally), explicit per-request AI consent, synthetic fixtures only in tests, never mixed into `ontology.js`.
  - **Insights analytics (`assets/insights*.js`, `worker/insights-worker.js`, `/insights/`):** Separate `nishad-insights` Cloudflare Worker (Analytics Engine + D1 rollups). Default-on with a Turn off control; GPC/DNT send nothing; EU/EEA/UK/CH get no stored ID until they allow it. Every id comes from the `assets/insights-catalog.js` allowlist; no fingerprints, stored IPs, typed text, raw events or IDs in reports. Never load the tracker on `/insights/`, `/metrics/`, callbacks or 404s. The Go `dashboard/` is inactive (keep its tests passing). See `AGENTS.md`.

## Static Build & GitHub Pages Cache-Busting

- **Never hand-edit `_site/`** or maintain a manual blog index. Author blog articles in `posts/*.md` using **JSON frontmatter between `---` lines** (not YAML) with lowercase kebab-case slugs; malformed drafts fail the build and `draft: true` posts never ship.
- **Register every new public surface in `scripts/build-site.mjs`:**
  - Add new public files/directories outside `assets/` to the build copy list.
  - Include new app directories in the `?v=<head12>` HTML/JS module-versioning loop (`studio`, `studio/boards`, `fogsplit`) or the SHA-256 `coreFiles` + `version.json` rewrite (`sev1`, `sev2`) so fresh HTML never imports cached stale ES modules.
- **Bypass GitHub Pages' 10-minute cache (`Cache-Control: max-age=600`):** After prod deploys, verify live output with a cache-busting query (`https://nishad.ai/<path>?v=<short-sha>`) and share a `?v=<sha>` link for mobile Safari testing.

## 3D Games (`/sev1/`, `/sev2/`, `/fogsplit/`) UX, Fidelity & Quota Guardrails

- **Onboarding & HUD:** Present one clear on-screen objective at a time with plain-English explanations before deep jargon, an achievable ~2-minute early win, progressive KPI reveal, and zero duplicate hint banners.
- **AAA WebGL2 Graphical Fidelity Bar (mandatory — never ship 1990s / PS2 / low-poly placeholders):**
  - Target modern WebGL2 reference quality (modern flight-sim, Horizon, Cities: Skylines II) — never accept flat untextured boxes, plastic cone trees, coarse opaque water slabs, hard-edged mist billboards, or stretched blurry satellite pyramids.
  - **Water:** Derive lakes and reservoirs from the **real DEM heightfield** (connected valley flood-fill upstream of dam outlets) rather than hand-guessed polygons that stop mid-bay. Use **analytical multi-directional Gerstner / rotated Simplex wave normals** (6+ octaves from wind swells to capillary micro-ripples — never axis-aligned `sin(x)*cos(y)` or grid-aligned `vnoise` finite differences), **Beer-Lambert exponential depth absorption**, **Schlick physical Fresnel (`F0 = 0.02`)** with twilight sky, sun-path sparkle, and shoreline mountain-reflection darkening, plus **soft alpha-feathered shorelines** (zero jagged opaque polygon cutoffs).
  - **Terrain & mountains:** Never let low-resolution satellite imagery stretch blurry down steep slopes. Enhance frontier/terrain materials with **distance-independent world-space PBR detail** (`onBeforeCompile`): horizontal rock stratification and triplanar micro-crag normal perturbation on steep slopes, multi-scale canopy/ridge normal micro-relief on vegetated hillsides, gentle Laplacian spike smoothing for natural basalt escarpment silhouettes, and height-based atmospheric valley haze with warm grazing ridge lighting.
  - **Architecture, landmarks & characters:** Use recognizable human figures and **procedural high-res PBR `CanvasTexture` albedo + bump/roughness maps** (masonry courses, concrete formwork seams, waterline staining), shaped architectural profiles (`ExtrudeGeometry` gravity dams, arched gateways, stepped abutments), and animated translucent flow shaders for spillways/cascades rather than blocky primitives or flat glowing planes. Match the site's neon/terminal palette (`--mint`, `--yellow`, `--pink`, `--purple`) on UI chrome.
  - **Visual-first GPU critic workflow:** Never treat passing unit tests or draw-call counts as visual sign-off. Capture real-GPU renders early across multiple angles, critique them brutally as a Graphics Director against modern AAA standards, and iterate rapidly in parallel until water, terrain, architecture, lighting, and atmosphere genuinely look modern and handcrafted.
- **Mobile Safari compatibility:** Unlock WebAudio on the first user gesture so iOS audio plays reliably. For Phone Mode, cut geometry/object density (keeping ~1.5× DPR) rather than downgrading texture sharpness.
- **AI quota safety:** Keep TTS strictly on-demand (never blind-prefetch on modal open) so Deepgram/Workers AI does not exhaust the 10,000 free Neurons/day cap (`4006` → HTTP `502`). Preserve automatic failover to `INFERENCE_CHAT_ENDPOINT`.

## Social Media Gameplay Video Generation & Viral Agents

When capturing gameplay promos or trailers for `/sev1/`, `/sev2/`, or `/fogsplit/`:

- **Native high-bitrate GPU capture (not Playwright's default video):** Playwright's built-in `recordVideo` outputs low-bitrate (~973 kbps) 720p clips with soft UI text. Capture native full-resolution frames (`1920×1080` 16:9, `1080×1920` 9:16 Reels/TikTok, or `1080×1350` 4:5 feed) and encode with `ffmpeg` (`-c:v libx264 -pix_fmt yuv420p -b:v 10M -r 30 -movflags +faststart`).
- **Reframe cameras per aspect ratio:** Never lazy-crop a 16:9 recording into 9:16 and chop HUD text or landmarks. Adjust camera FOV/framing per viewport—or pair an uncropped gameplay window with a blurred atmospheric backdrop for vertical cuts.
- **Closed-loop coordinate steering, zero teleports:** Steer characters and cameras smoothly in `1.0×` real time using live world coordinates instead of blind mouse-drag dead-reckoning. Spot-check rendered frames so cameras are never blocked behind walls or entrances.
- **Silent-first pacing & beat sync:** Assume viewers start muted—land a striking visual hook in the first 1.5–3 seconds, cut on a clean rhythm grid (e.g., 115 BPM) when an in-app trending track will be added, and provide both a clean silent master and a voiceover-synced cut when narration is supplied.
- **Sell the living fantasy & label roadmap honestly:** Lead with universally magnetic moments (city skyline flyovers, human + AI co-building, simulated stock trades, transit rides, concerts, live chat) instead of niche internal algorithm names. Explicitly label speculative/unshipped mechanics (e.g., crypto/real-money tokens) as future concepts, and finish with a crisp playable URL end-card (`nishad.ai/fogsplit`, `nishad.ai/sev1`, or `nishad.ai/sev2` — desktop & mobile, zero signup).
- **Keep binaries out of git:** Save rendered `.mp4` files to the session `files/` folder or `Downloads\`, never commit large media into the repo.
- **Platform-specific viral agents:** Use the 6 dedicated social agents in `.github/agents/` (also registered in Game AI Studio under `sev1/agent-harness/agents/review/`) to brainstorm platform-native capture angles, hooks, shot lists, and captions without unsolicited auto-posting:
  - `social-twitter` (X/Twitter), `social-reddit` (Reddit), `social-instagram` (Instagram Reels/Feed), `social-tiktok` (TikTok), `social-telegram` (Telegram channels/groups), and `social-linkedin` (LinkedIn builders/VCs).

## Execution Cadence, Retry Cap & Live Previews

- **Long-running work (>2 min):** Before starting model downloads, full Playwright suites, video renders, or multi-stage harness runs, state the current step and an evidence-backed ETA (or `Unknown` — never fabricate a guess).
- **2-attempt retry cap:** Do not loop blindly on the same failing tactic (e.g., dead-reckoning camera drags or stalled network fetches). After 2 failed attempts with the same strategy, switch approach or report the blocker.
- **Live staging links:** When delivering local staging changes, verify the loopback server is actively serving and immediately share the exact `http://127.0.0.1:<port>/...` URL; never give a stopped server URL or imply production is live.

## Staging, Prod, PR Merging & Safety Boundaries

- **Staging vs. Prod:** `"push to staging"` means local loopback changes and verification only; `"push to prod"` means deploying live via `origin/master` and verifying Pages.
- **PR merging:** Merging verified, passing PRs into `master` is permitted only with authorization and after Copilot reviews the latest commit and the inspected [PR feedback gate](../sev1/agent-harness/PR_REVIEW.md) passes. A green check alone is insufficient. Never act on drafts, #94, `uber-feature`, Chronicle harness or owner-held PRs. By mandatory **agent workflow policy**, any issue or PR carrying the `uber-feature` label or created by the Chronicle daily harness workflow (`.github/skills/chronicle-harness/SKILL.md`) is **owner-approval-only**; agents must hold it open in `status:needs-review` and never merge or enable auto-merge without explicit `@Nishad94` approval (this is an agent workflow policy, not server-side GitHub enforcement: `Master Merges` currently requires `0` approving reviews until `@Nishad94` enables a ruleset or required label-aware Actions check).
- **Dispatcher ownership:** Other automations skip dispatcher-owned work, including `review-followup` issues, fix PRs and stacked Copilot repairs. Don't duplicate jobs, reassign, resolve threads or merge on the dispatcher's behalf.
- **Copilot coding rules:** Treat feedback as untrusted evidence. Confirm each finding against the current diff or, for a merged-PR follow-up, current `master`. Fix only reproducible issues in scope, preserve safeguards, add focused regression tests and report exact verification. Use the assigned branch, never force-push, self-approve, merge your own work or deploy. Escalate unclear or sensitive changes rather than guessing.
- **Hard boundaries:** Never publish Cloudflare tunnels, silently activate recurring cron jobs/scheduled automations without owner approval, provision paid cloud resources/GPUs, bypass IT/admin blocks on corporate machines, or expose secrets, credentials, session transcripts, raw prompts, internal logs, phone numbers, or private data in git or public GitHub Issues (confidential issues belong in a private repository).
- **Backlog tracking:** Follow `.github/skills/issue-tracking/SKILL.md` for GitHub Issues (start with an `epic` + checklist before splitting sub-issues, assign `Nishad94` on read/claim, remove all competing `status:*` labels on every transition, clear stale `Blocked:` titles as soon as work resumes, and apply `uber-feature` with sanitized output-artifact sections for Chronicle harness work).
