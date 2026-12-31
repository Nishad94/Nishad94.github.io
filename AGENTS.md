# AGENTS.md — a guide for AI agents & contributors

This document explains how `nishad://multiverse` (the site at **nishad.ai**) is
built so that AI agents and human contributors can work on it safely and quickly.

## TL;DR

- Static site, **no backend**. The homepage stays buildless; `npm run build`
  copies public files and generates blog HTML from Markdown into `_site/`.
- To change **what the AI knows/says**, edit **`ontology.js`** (not `index.html`).
- **Anonymity:** the owner is "Nishad" only on this site. Never publish the surname,
  LinkedIn, emails or other identifiers; `npm run build` enforces it (see the
  [Anonymity rule](#updating-what-the-ai-knows)).
- To change **UI/behavior**, edit the inline `<script type="module">` in `index.html`.
- **Staging = loopback.** "Push to staging" means make and verify local changes
  only. Do not push to a remote or deploy.
- **Prod = `https://nishad.ai`.** "Push to prod" means deploy the requested
  changes live through a reviewed PR to `master`, then verify Pages and the live site.
  Do not deploy without user authorization. This does not authorize paid resources.
- **Backlog & issue tracking:** Follow the [GitHub Issues & Backlog Tracking Protocol](#github-issues--backlog-tracking-protocol)
  and trigger `.github/skills/issue-tracking/SKILL.md` whenever starting new features,
  triaging issues, or reporting status.

## Layout

`index.html` is tabbed: Home, Story, Lore, Music, Work, Activity, Terminal (`.view[data-view]`, `.tab[data-view]`).
A hash router shows one view at a time; old anchors (`#music`, `#shell`, `#timeline`, ...) still resolve.
The primary navigation also has a Blog link to `/blog/`, visible on desktop/mobile
and in Builder Mode. Keep it free of `data-view` so it uses normal page navigation.
`assets/control-room.js` adds the Control view/tab at runtime; preserve it when sizing the navigation.
Activity combines build-generated `activity.json` repository history with the
Insights Worker's public headline totals (`/v1/public`). Never expose raw
events, visitor/session identifiers or session lists.
Use `window.history` (a local `history` variable shadows the global). Tests must reveal the right view first.

## File map

| file | purpose |
| --- | --- |
| `index.html` | The entire UI + terminal + AI wiring (HTML, CSS, JS all inline). |
| `ontology.js` | **Single source of truth** about Nishad: coarse profile, career, education, skills, projects, fictional branches, lore, persona, privacy rule, and full/compact prompt builders. |
| `README.md` | Human-facing overview and feature docs. |
| `AGENTS.md` | This file. |
| `MEMORY.md` | Inference hosting operational memory and software-factory backlog tracking pointer. |
| `.github/skills/issue-tracking/SKILL.md` | Reusable repo skill codifying the GitHub Issues tracking checklist, label taxonomy, `gh` CLI commands, and status update template. |
| `.github/skills/chronicle-harness/SKILL.md` | Reusable repo skill & runbook for the privacy-safe daily Chronicle AI-harness audit, `uber-feature` issue artifacts, and owner-gated PRs. |
| `CNAME` | Pins the custom domain `nishad.ai` for GitHub Pages. |
| `posts/*.md` | Technical articles: JSON frontmatter (`title`, `date`, `description`, `tags`, `draft`) between `---` lines. Filename is the stable slug. |
| `scripts/build-site.mjs` | Validates posts, safely renders Markdown/highlighting/TOC, generates listing, permalinks, 404 and sitemap, copies public files. |
| `blog/blog.css`, `blog/blog.js` | Scoped reading styles and progressive copy controls. No runtime Markdown dependency. |
| `.github/workflows/pages.yml` | Reproducible Node 22 build; PRs validate, master deploys `_site/` to Pages. |
| `spotify.js` | Browser-only PKCE, tab-scoped tokens/refresh, top items/recent plays, safe Spotify links. |
| `spotify-ui.js` | Spotify terminal views, explicit AI consent, strict report validation, music reports. |
| `spotify-callback.html` | Same-origin one-shot OAuth callback; cleans URL before importing code. |
| `spotify-privacy.html` | User-facing data flow, storage, disconnect, and policy prerequisites. |
| `assets/spotify-logo-white.svg` | Unmodified official Spotify attribution logo. |
| `assets/insights-catalog.js` | Insights contract: `nishad.events.v1` schema, every allowlist (pages, sections, CTAs, terminal commands, sources, devices, games with modes/funnel/features) and shared validation for the tracker, Worker and dashboard. |
| `assets/insights.js`, `assets/insights-consent.js` | Dependency-free tracker core (`track`, `setSection`, game helpers) and the Turn off control/EU prompt. Loaded by `analytics.js` and the game/Studio pages. |
| `worker/insights-worker.js`, `worker/insights-wrangler.toml`, `worker/insights.sql` | `nishad-insights` Cloudflare Worker: event intake, public totals, owner-only reports and daily D1 rollups. |
| `insights/` | Private owner-only Insights dashboard (static, `noindex`, owner key in sessionStorage, never tracked). |
| `fogsplit/`, `fogsplit/pune/` | FOGSPLIT 3D living-city worlds (San Francisco, New York City, Stadium Arena, Pune). `fogsplit/pune/credits.js` is the Pune open-data licence & fidelity register (`PUNE_CREDITS`, `FIDELITY_LABELS`), rendered verbatim by `fogsplit/pune/credits-ui.js`. |
| `tests/`, `playwright.config.js`, `package.json` | Build/test tooling; no Node code or dependency is shipped to the browser. |

## How the AI works

There are **three** model paths behind the terminal, in precedence order:

1. **Self-hosted (keyless default):** Qwen3.5-9B through the narrow HTTPS gateway
   configured as `AI_PROXY_DEFAULT`. It remains the default on every page load,
   even when an OpenAI key is remembered in `localStorage`. The model runs through
   llama.cpp on the Windows laptop CPU; Cloudflare carries requests to a loopback-only
   gateway that validates origins and bodies, rate-limits requests, stores no
   prompts, and allows one generation at a time. Structured reports retain their
   separate Mac route. Bootstrap still installs Qwen3-4B; the private
   `ModelProfile: "qwen3.5-9b"` opt-in selects the larger chat model and 8192-token
   context across recovery. Use `"qwen3-4b"` for explicit rollback.
2. **Hosted BYOK (explicit session override):** OpenAI `gpt-4o` via the Chat
   Completions API, activated only by typing **`MULTIVERSE`** or `key` in the
   current page session. The key is stored only in `localStorage` and sent directly
   to OpenAI. A remembered key is not automatically activated.
3. **Browser fallback:** `SmolLM2-360M-Instruct` via **WebLLM + WebGPU**, loaded
   lazily when the self-hosted path is unavailable. It runs fully in the browser.
   Its context window is 2048, so keep the compact terminal prompt reasonably tight.

Terminal model paths share the concise `buildChatSystemPrompt()` output so the
self-hosted, BYOK and browser-fallback answers use the same factual grounding.
For explicitly routed `intent: "general"` questions, use
`buildGeneralChatSystemPrompt()` instead: no owner profile, personal timelines,
source excerpts, or personal conversation history in answers or web-intent calls.
The initial semantic router can inspect bounded mixed history to resolve
follow-ups. Keep general and personal/site answer memory scoped separately.
An empty source selection alone is not a general classification: simple
personal chronology questions still need the complete dated timelines.
`buildSystemPrompt()` remains the complete reference prompt. Structured Spotify
reports use their own strict prompt/schema in `spotify-ui.js`.

### Key functions in `index.html`

- `buildChatSystemPrompt()` (imported from `ontology.js`) → the concise terminal prompt.
- `askAI(query, extra?)` → routes to Gemma, explicit hosted override, or local fallback; `extra` is an optional mode
  instruction appended to the system prompt (used by the fun commands).
- `hostedAskAI(query, extra?)` → streams from OpenAI, requests
  `stream_options.include_usage`, and records spend.
- `ensureEngine()` → lazy-loads/initializes the local WebLLM engine.
- `run(raw)` → the terminal command dispatcher (big `switch`).

## Updating what the AI knows

Edit the exported data objects in `ontology.js`:

- `PROFILE`, `CAREER`, `EDUCATION`, `SKILLS`, `PROJECTS` — **real facts**, kept
  deliberately coarse (see the Anonymity rule below). Vague is fine; false is not.
- `BRANCHES` — **fictional** what-if timelines. Always clearly fiction; the persona
  is instructed never to present them as real.
- `LORE`, `PERSONA`, `PRIVACY_RULE` — tone, jokes, voice and identity deflection.

Update the structured facts and the concise chat highlights in `ontology.js`
together when career evidence changes.
`buildChatSystemPrompt()` derives the coarse employment and education
timelines (durations and countries only) from those objects for every
personal/site query. Preserve the oldest-to-newest order and the
internship/full-time distinctions; do not add calendar dates to optimize latency.

**Anonymity rule (founder mode):** the owner builds in public under a **first
name only**. Never add to any public file, commit, issue, PR or comment: the
surname, a LinkedIn or other social-profile link, an email address (personal or
corporate) or phone number, school names, awards, city-level locations of his
life, calendar dates for career or education, or employers other than the ones
already named in `ontology.js` (Twitter and Moveworks; the current employer is
deliberately undisclosed). Contact is the public GitHub issue tracker. Commit
with the noreply identity (`Nishad94`,
`3217807+Nishad94@users.noreply.github.com`), not a personal or corporate email.
`scripts/privacy-guard.mjs` enforces this: `npm run build` fails when `_site/`
contains the surname (salted-hash match, not stored in plaintext), a LinkedIn
profile link, or a consumer/corporate email, and `tests/privacy-guard.test.mjs`
scans every tracked file. Hashes are obfuscation, not secrecy; set the
`PRIVACY_GUARD_EXTRA_TOKENS` env var (comma-separated) or a CI secret for extra
private tokens. The Cloudflare `workers.dev` account subdomain is now neutral
(`nishad-ai`); the guard fails on any name-bearing subdomain, so never reuse the
old one. Commit identity is enforced too: this checkout sets a repo-local
noreply `user.name`/`user.email` (otherwise Git for Windows auto-detects the
account's full name), and `scripts/check-commit-identity.mjs` fails PR commits
made after the cutover unless author and committer use a GitHub noreply address.
If it fails, re-author with `git rebase -r --exec "git commit --amend --no-edit --reset-author" origin/master`
after setting the noreply identity. Squash-only merges keep `master` clean. Don't add
other people's private data.

## Terminal commands

Deterministic (no model): `help`, `conspiracy`/`gmail`, `whoami`, `pwd`, `ls`,
`cat <file>`, `git status|branch|log`, `timeline`, `branches`, `recruiter`,
`github`, `blog`, `open`, `echo`, `date`, `history`, `clear`, `forget`, `sudo`, `rm`,
`ssh`, `roulette`, `chaos`, `toffee`, `palette`, `matrix`, `brief`/`summary`,
`vc`/`founder`/`investor`, `--mode vc`, `projects`, `architecture`, `contact`
(GitHub and issue tracker only), `linkedin` (explains there is no public link),
`exit`/`logout`.

BYOK: `multiverse` (unlock), `lockdown`/`clearkey` (exit + reset spend).

AI-powered "fun modes" (call `askAI` with a mode instruction):
- `trajectory [focus]` — grounded career scenarios, not forecasts; policy and
  supporting evidence live in `buildChatSystemPrompt()` in `ontology.js`.
- `interview` — eccentric recruiter interviews Nishad.
- `branch <topic>` — invents a detailed fictional alternate timeline.
- `roast` — affectionate roast.
- `hype` — over-the-top hype-man.

Anything else typed is sent to the AI as a free-form prompt.

Successful AI answers retain at most four recent user/assistant exchanges in
memory for the current browser tab. The history is bounded before requests,
never stored in localStorage or on the gateway, and `forget` clears it.

## Spotify POC

`spotify [connect|status|disconnect]`, `spotify connect timeline`, and
`vibe [short|medium|long|timeline|compare]` live in separate modules. The shared
BYOK adapter in `index.html` uses the existing gpt-4o pricing/spend HUD; it never
mixes Spotify metadata into the ontology or existing general-chat prompts.
Each music AI request requires an explicit data-flow/permission confirmation;
no browser-model fallback or automatic AI processing. The keyless default uses
Mac-hosted Gemma; explicit BYOK remains available when that route is disabled.
No client secret or owner OpenAI key. Default scope is `user-top-read`; only timeline asks for
`user-read-recently-played`. Do not add audio-features/genre-enrichment probes.

**Deployment prerequisite:** Spotify Developer Policy III.13/14 prohibits
content analysis/user profiles and AI ingestion. This requested experimental
POC port is not asserted compliant. Resolve Spotify permission before compliant
live analysis/AI use or deployment; consent alone is not an exemption. Tests
must use synthetic fixtures. A controlled release acceptance may send those
fixtures through the real Worker/Gemma route with analytics disabled. Keep these
notices in both UI and docs. All personality/MBTI/tarot/scores/mood labels are entertainment,
not real psychology or measured popularity. See README for dashboard setup.

Run `npm run test:syntax` and `npm test` after changes (test-only Playwright).
For local OAuth use `python3 tests/serve.py 8000`; it logs no query strings.
Register `http://127.0.0.1:8000/spotify-callback.html`, not localhost. Production
uses `https://nishad.ai/spotify-callback.html`; registration is manual.

## Spend HUD & cost safety (hosted mode)

- Pricing constants: `PRICE_IN` / `PRICE_OUT` (gpt-4o) and `SPEND_CAP` (USD).
  If you change `HOSTED_MODEL`, update these to match that model's pricing.
- Exact usage comes from the stream's final `usage` chunk; cost is accumulated in
  `spendTotal` and persisted in `localStorage` (`nishad_hosted_spend`).
- The HUD (`#spend-hud`) shows the running total + a bar toward `SPEND_CAP`.
- At the cap, hosted queries are blocked until `lockdown` or refresh.
- **Note:** client-side caps are best-effort. The real protection is an
  account-level budget limit in the OpenAI dashboard.

## Local dev & deploy

```bash
# build and serve locally (Node 22+, Python 3; not file://)
npm ci
npm run preview              # → http://127.0.0.1:8000

# publish the feature branch for an authorized PR, never push directly to master
git push -u origin HEAD
```

GitHub Pages Actions auto-rebuilds on push after manual source setup. Verify live with a cache-busting fetch, e.g.
`curl -s "https://nishad.ai/?v=$(date +%s)" | grep something`.

## Conventions

- Keep the homepage buildless and runtime dependency-free. Blog build dependencies
  are pinned/locked; do not migrate the homepage to a framework.
- Author posts in `posts/`; never hand-edit `_site/` or maintain a separate index.
  Drafts must not ship. Validate even drafts; malformed metadata fails the build.
  The public repository itself is not private storage for drafts or secrets.
- Preserve supplied article prose/code; layout supplies the H1. Add public assets
  to the build copy list if they are outside `assets/`.
- Prefer editing `ontology.js` for content; keep `index.html` for behavior/UI.
- Run a JS syntax check before pushing:
  `node --check ontology.js` and extract+check the inline script.
- Match the existing neon/terminal aesthetic (CSS custom props: `--mint`,
  `--yellow`, `--pink`, `--purple`).

## GitHub Issues & Backlog Tracking Protocol

Every agent working on this repository must follow this protocol and trigger
`.github/skills/issue-tracking/SKILL.md` when starting new feature work,
triaging issues, or reporting progress in the `nishad.ai` software factory:

- **Source of truth & ticket hygiene:** Trial GitHub Issues as the backlog
  source of truth rather than building a custom board (evaluate GitHub Projects
  and its API first only if a board/API need is proven). Start with one `epic`
  issue and a concise checklist; create separate sub-issues only for
  independently actionable work with a clear owner and outcome—never bulk-spawn
  backlog bursts.
- **Read acknowledgment & status parity:** When any agent reads or claims an
  issue, assign `Nishad94` (`gh issue edit <n> --add-assignee Nishad94`) so the
  owner can see it was read. Assignment is an acknowledgment of visibility, not
  proof that work has started. Keep exactly one mutually exclusive `status:*`
  label active (`status:ready`, `status:in-progress`, `status:blocked`, or
  `status:needs-review`—removing all competing `status:*` labels on every
  transition), alongside `priority:p0`–`priority:p3`, area/type labels, and
  issue/PR titles aligned with actual work at all times (remove stale `Blocked:`
  prefixes as soon as work resumes).
- **Proactive, evidence-grounded status updates:** Post concise status comments
  at **start**, **meaningful milestones**, **blockers**, and **completion**
  (plus live delta updates during active feature work), and promptly answer any
  owner or stakeholder status question (`Status?`, etc.). Ground updates in real
  branch/PR/commit links and verified command/test outputs; report an ETA only
  when backed by evidence. Avoid empty or duplicate heartbeat spam when nothing
  meaningful changed.
- **Privacy & safety boundaries:** Never copy private data, credentials,
  tokens, internal logs, prompts, or machine details into public GitHub Issues.
  Confidential issues belong in a **private repository** (a private GitHub
  Project over public-repository issues does not make those issues private). Use
  least-privilege access before enabling automation. Never push directly to
  `master` (use feature branches + PRs), enable recurring scheduled automations,
  provision private infrastructure, or incur paid resources without explicit
  owner authorization. Follow the review gate below even when manual owner
  review is not required, and never auto-merge `uber-feature` or Chronicle
  AI-harness PRs (see below).
- **Owner-approval-only merge policy (`uber-feature` / Chronicle harness):**
  By **agent workflow policy**, issues and PRs labeled `uber-feature`—including
  all output-artifact issues and follow-up PRs produced by the daily Chronicle
  AI-harness workflow (`.github/skills/chronicle-harness/SKILL.md`)—are
  excluded from agent auto-merge. Agents must clearly document what each change
  is meant for, what it will achieve, and sanitized repo-only evidence, open
  the PR in `status:needs-review`, and **never merge or enable auto-merge**
  without explicit `@Nishad94` approval. Note that this is an agent workflow
  policy rather than a server-side GitHub block: the active `Master Merges`
  ruleset currently requires `0` approving reviews, so hard server-side
  technical enforcement requires `@Nishad94` to enable a ruleset review
  requirement or required label-aware GitHub Actions approval check.

## Fast Multi-Agent Development Loop

- **Review before merge:** Follow the [PR feedback gate](sev1/agent-harness/PR_REVIEW.md)
  for every implementation PR. Never merge until Copilot has reviewed the latest
  commit, findings are addressed, verification passes and the inspected snapshot
  clears the gate. A green check alone is not clearance or deployment permission.
- **One owner per repair:** Other automations skip dispatcher-owned work,
  including `review-followup` issues, fix PRs and stacked Copilot repairs.
  Never act on drafts, #94, `uber-feature`, Chronicle harness or owner-held PRs.
- **Parallelize file-disjoint work**: Spawn independent background subagents for multi-subsystem changes (e.g. `sev1/world.js`, `sev1/app.js`, `worker/sev1-ai-worker.js`, `sev1/audio.js`). Assign strict single-file or disjoint-file ownership; never work sequentially.
- **Time-box subagent budgets**: Give each subagent a tool-call ceiling (<=12-20 calls). Forbid open-ended polish loops; skip full suites when the orchestrator runs batched verification.
- **Batch & target verification**: Read/edit independent files in parallel. Run fastest checks first (`npm run test:syntax` + relevant `node --test` + single Playwright spec), reserve full suite for final ship.
- **Isolate parallel Playwright ports**: `playwright.config.js` auto-selects a free `127.0.0.1` loopback port when `PLAYWRIGHT_PORT` is unset or `0`, or binds an explicit `1`–`65535` port (e.g. `PLAYWRIGHT_PORT=18775 npm test`), so concurrent worktrees run `npm test` without colliding on port `18765`.
- **Reuse proven commands**: Keep the ARM64 Node + x64 Wrangler deploy one-liner and Playwright offline Three.js stub fast without re-discovering paths.
- **Browser checks use the real GPU**: for WebGL pages launch Chromium with ANGLE/D3D11 (`scripts/dev/gl-browser.mjs`, generic page check `scripts/dev/verify-page.mjs`; falls back to SwiftShader; `DEV_GL=swiftshader` forces software). On this laptop SwiftShader is ~39x slower (Pune verification 15-20 min vs 1.5-3 min). Follow `sev1/agent-harness/DEV_LOOP.md`; Pune chronicle in `scripts/pune/DEVLOOP.md`.
- **Automatic Game AI Studio observatory**: For `sev1/agent-harness/` runs, use the owner setup in README. Start `node scripts/studio-server.mjs --run-dir <private-run-dir> --plan-file <path> --snapshot-interval 20 --port 8787` in an interactive terminal at Stage 0, open `http://127.0.0.1:8787/studio/` and update `summaries.json` after each stage. Only the owner may approve sign-in. Never publish private runs, plans, custom agents or Copilot checkpoints to Pages.

### FOGSPLIT Worlds & Pune Data Credits (`/fogsplit/`)

FOGSPLIT ships four playable 3D maps: **San Francisco** (default free-roam +
Golden Gate Bridge interior), **New York City** (weekday Q subway + rainy
skyline), **Stadium Arena**, and **Pune** (`/fogsplit/#map=pune`, real-world
open-data core + Sahyadri frontier + Shaniwar Wada interior + AI street locals).

- **Single source of truth for Pune attribution:** `fogsplit/pune/credits.js`
  exports `PUNE_CREDITS` and `FIDELITY_LABELS` (`measured` = Measured open data,
  `derived` = Derived from open data, `artistic` = Artistic approximation).
- **In-game Credits UI:** `fogsplit/pune/credits-ui.js` (wired from
  `fogsplit/calm-hud.js`) renders `PUNE_CREDITS` and `FIDELITY_LABELS` verbatim
  with validated `https://` links (`rel="noopener noreferrer"`). Reachable from
  **? Guide → Data Credits & Licenses**, **⋯ More → Data Credits**, and the
  `Ctrl/⌘+K` command palette.
- **Manifest parity:** `tests/fogsplit-pune.test.mjs` verifies every baked file
  in `fogsplit/pune/data/manifest.json` maps to a complete `PUNE_CREDITS` entry;
  update `credits.js` whenever adding or replacing baked Pune data.

## Game AI Fallback & Cross-Platform Local LLM Runbook (`/sev1/` & `/sev2/`)

Interactive 3D games live at `/sev1/` (*Soundcheck at Monsoon Lake*) and `/sev2/`
(*Triple Point* — three virtual cities (Pune monsoon, San Francisco fog, New York steam), one ledger: FinTech Senior SWE practice with Pyodide
Python 3.12 Web Worker, 4 locked security gates, Chaos Labs, and Staff AI review).

### Two-Tier AI Routing & Quota Failover
1. **Primary:** Cloudflare Workers AI (`worker/sev1-ai-worker.js`, deployed as
   `nishad-sev1-ai` via x64 Wrangler `--config worker/sev1-wrangler.toml`) serving
   `/chat`, `/tts`, `/presence`, `/sev2/chat`, `/sev2/code-review`,
   `/sev2/design-review`, and `/sev2/interviewer-ask`.
2. **Automatic Failover (`sev2/app.js`):** Cloudflare Workers AI free tier caps
   at **10,000 Neurons/day** (error code `4006` → HTTP `502 ai_failed`; blind TTS
   prefetching burns neurons fast, so keep TTS on-demand in `/sev2/`). Whenever
   `/sev2/*` returns non-2xx, `callSev2Ai()` automatically streams SSE deltas from
   the self-hosted laptop gateway (`INFERENCE_CHAT_ENDPOINT` in `deployment.js`,
   `{ mode: 'chat', messages }`) with zero daily quota cap.
3. **Debugging checklist:** If in-game AI text boxes stop replying, first probe
   `POST /sev2/chat` on `nishad-sev1-ai` (check for Cloudflare `4006` neuron cap),
   then verify `https://nishad-ai-laptop.nishad-ai.workers.dev/metrics`
   shows both `Python gateway` and `Model API` `up: true`.

### Starting / Recovering the Local LLM (Windows OR macOS)
- **Windows 11 (ARM64 / x64, PowerShell 7.2+):**
  - Check health (read-only): `.\inference\windows\Bootstrap-Inference.ps1 -CheckOnly`
  - One-command bootstrap / start: `.\inference\windows\Bootstrap-Inference.ps1`
  - Resume existing task: `Enable-ScheduledTask -TaskName 'Nishad Local Inference'; Start-ScheduledTask -TaskName 'Nishad Local Inference'`
  - Runtime lives in `%LOCALAPPDATA%\nishad-ai` (supports `ModelProfile: "qwen3.5-9b"` or `"qwen3-4b"`).
- **macOS (Apple Silicon Metal `-ngl 99` or Intel CPU `-ngl 0`):**
  - Follow `inference/macos/README.md` locally on the Mac (never probe or SSH into the Mac from another host without permission).
  - Terminal 1 (model): `llama-server -m "$HOME/.local/share/nishad-ai/models/Qwen3-4B-Q4_K_M.gguf" --host 127.0.0.1 --port 8082 -c 8192 -np 2 -t 6 -ngl 99 --jinja --cache-prompt --log-disable`
  - Terminal 2 (gateway from repo root): `INFERENCE_BACKEND='llama.cpp' LLAMA_BASE_URL='http://127.0.0.1:8082' LISTEN='127.0.0.1:8095' ALLOWED_ORIGINS='https://nishad.ai,http://127.0.0.1:8000' python3 -u inference/gateway.py`
  - Verify both loopback endpoints (`http://127.0.0.1:8082/health` and `http://127.0.0.1:8095/healthz`) before exposing via an authorized Cloudflare tunnel.

## AI inference gateway

For laptop onboarding, recovery and new-machine setup, read root `MEMORY.md`
and use `inference/windows/Bootstrap-Inference.ps1` rather than hand-installing
or guessing runtime paths. `-CheckOnly` is read-only; normal bootstrap installs
only missing local components and never enables public exposure by itself.

Windows local hosting supports Windows 11 ARM64 and x64 in PowerShell 7.2+.
Follow `inference/README.md`'s Windows quick start: require all HTTP readiness
fields to be true, then use `npm run preview:inference` for Terminal and metrics.
Normal bootstrap registers current-user sign-in recovery; a documentation
request alone is not permission to install it. Never start a duplicate launcher
or replace another checkout's registered task implicitly.
Local setup does not repair or switch the production Mac route. Publishing a
laptop Worker/tunnel and changing `INFERENCE_CHAT_ENDPOINT` need separate
authorization; loopback URLs and gateway tokens must never enter public config.

`AI_PROXY_DEFAULT` points to the self-hosted Gemma gateway. Generic deployment
sources live under `inference/`; runtime configuration, machine addresses beyond
approved public endpoints, and operational data stay outside Pages output. Keep
origin/body validation, rate limits, loopback-only llama.cpp binding, no-prompt
logging, and browser fallback when editing. `worker/ai-proxy.js` is retained only
as a tested rollback artifact; never put an OpenAI key in client code. Tests:
`npm run test:syntax` and `npm test`.

The opt-in Windows ARM64/x64 runtime uses `INFERENCE_BACKEND=llama.cpp`; Ollama
remains the default. `inference/priority-worker.js` reuses the rollback Worker's
response adapter and adds laptop-first/Mac-second routing with readiness checks,
best-effort per-isolate cooldowns, and no ambiguous POST or mid-stream retry.
Reports remain Mac-only unless explicitly enabled. See `inference/README.md`.
Local installation is not production authorization: do not publish a tunnel,
switch the live Worker, change startup/sleep settings, or access the Mac without
permission. Replace/synchronize the Mac's old bridge before a priority cutover;
it otherwise redeploys the old single-upstream Worker on tunnel restarts.

Windows local recovery is managed by `inference/windows/Install-Recovery.ps1`.
The opt-in `Nishad Local Inference` Scheduled Task starts
`inference/windows/Watch-Inference.ps1` at user sign-in, which restarts the model
and gateway after failure. To restore/register it from this checkout, use
`.\inference\windows\Install-Recovery.ps1 -StartNow` in PowerShell 7; do not
start a second launcher while the task is running. The task references this
checkout: before removing/moving a worktree, stop and re-register it from a
retained checkout. Runtime binaries/models/logs stay in `%LOCALAPPDATA%\nishad-ai`.
An additional one-minute Scheduled Task trigger recovers a stopped supervisor;
running instances are not duplicated. To stop intentionally, disable the task
before stopping it, or the repeating trigger will restart it.
This does not start before sign-in, wake the laptop, or publish an API.

The inference gateway has a FIFO queue: one active generation by default and
**10 waiting requests**. Overflow is HTTP 429 `queue_full` with `Retry-After: 15`;
waiting expires after 60 seconds with an SSE `queue_timeout`. Admission sends
SSE headers immediately, so the priority Worker must not retry accepted queued
work. Cancelled waiting requests never start generation; maintenance skips the
queue. Keep overflow/rate limits visible without automatic model fallback.

## Insights analytics and the private dashboard

Analytics runs on the separate Cloudflare Worker `nishad-insights`
(`worker/insights-worker.js`, `INSIGHTS_ENDPOINT` in `deployment.js`), not
Pages. The rules (issue #121):

- **Default-on** outside the EU/EEA/UK/CH with a visible **Turn off** control;
  Global Privacy Control or Do Not Track means nothing is sent, and so does blocked
  site storage (an opt-out could not be kept). An unsaved Turn off is shown as
  "this page only". Tier answers apply in request order. In consent-required
  countries (and unknown countries) visits are counted with no visitor ID and
  nothing is written to storage until the visitor accepts the one-time prompt.
  A first visit with no stored ID asks the no-write `GET /v1/tier` before any
  visitor ID leaves the device; until it answers (or if it fails) batches carry no ID.
  The Worker enforces this too: it drops `vid` unless the tier is default or
  consent is `granted`. A legacy `nishad_metrics_consent = 'no'` is honoured as off.
  Every page load probes the tier (nothing is cached); a stored visitor ID is read
  only after the tier is confirmed `default` (or the choice is `on`) and deleted
  when the tier is `required` without an Allow. **Turn off** also ends the session;
  **Turn on** clears the off choice and returns to the regional default; only
  **Allow** grants an ID.
- **Identifiers** are random (90-day visitor ID, 30-minute session ID), cleared by
  Turn off. Never fingerprint, never store IPs or user agents. Country comes only
  from `request.cf.country`; devices are coarse buckets (iPhone vs Android is
  the OS family).
- **Allowlists only:** every page, section, CTA, terminal command (free text is
  `ai_prompt`, never typed text), source and game id lives in
  `assets/insights-catalog.js`. The tracker, Worker and dashboard read ids
  from it; never hard-code them elsewhere. Game ids are lowercase kebab-case and
  never renamed after they ship. Keep `assets/insights.js` dependency-free (no
  `ads.js`, `control-room.js` or `ai-proxy-compat.js` imports) and its public
  API backward compatible.
- **Visits and plays:** a visit ends after 30 idle minutes (another tab sharing
  it keeps it alive). A game still open then ends in that visit as a `quit` at its
  furthest funnel step and continues in the next as a resumed start (`r: true`).
  Withdrawing the ID (No thanks/anon) or a mid-visit change to the
  consent-required tier continues under a new, unlinked session with a resumed
  start and sends nothing more for the old one. A play left open (page closed, or
  frozen in the back/forward cache and never restored) counts as a quit at its
  latest exit's funnel step once the session timeout has passed. Plays and
  visits crossing midnight UTC are split across daily rollups, and all-time
  visits/visitors are per-day counts summed (labelled so on the dashboard).
- **Cache-busting:** `scripts/build-site.mjs` (`versionTrackerModules`) gives
  every reference to `analytics.js`, `assets/insights.js`,
  `assets/insights-consent.js`, `assets/insights-catalog.js` and
  `assets/game-bridge.js`, in any output page or script, one content-hash
  `?v=`. Import them by plain absolute or relative paths and let the build
  version them, so every importer shares one module URL; never hand-write `?v=`.
- **Analytics must never break a page:** the homepage and `analytics.js` load the
  tracker with a dynamic `import()` that swallows failures, and read
  `INSIGHTS_ENDPOINT` through a namespace import of `deployment.js` so a cached
  older copy without the export still loads. Keep removed `deployment.js`
  exports (e.g. `PUBLIC_ACTIVITY_ENDPOINT = ''`) for cached pages.
- **Outputs:** `/v1/public` returns headline totals only; `/v1/report` is
  owner-only (`INSIGHTS_OWNER_TOKEN`) and returns aggregates, never raw events,
  IDs or session lists. Owner-tagged visits are stored but excluded from both.
  D1 rollups contain no IDs. Analytics Engine retains events for three months.
- **Private dashboard:** `/insights/` is static, `noindex,nofollow`, outside
  the sitemap and page catalog, keeps the owner key in sessionStorage only, and
  loads no tracker. `/dashboard_metrics` redirects to it.
- The tracker loads on the homepage, blog, articles, games and Studio. Never add
  it to `/insights/`, `/metrics/`, callbacks, 404s or privacy pages, and never
  connect it to the AI/Spotify modules.
- Deploying the Worker, creating Cloudflare resources and setting secrets need
  owner authorization; see the runbook in `worker/README.md`.

`dashboard/` (the earlier Go + PostgreSQL collector and owner dashboard) is
**inactive**; `PRIVATE_DASHBOARD_ORIGIN` and `ANALYTICS_ENDPOINT` stay empty.
Keep its code and tests passing. See `dashboard/README.md`.

Keep real runtime configuration, credentials, owner IDs, host details and all
private data outside the repository and Pages output. Only synthetic
fixtures belong in tests. Do not scan host roots, provision services, publish
integration or deploy without explicit authorization.

`deployment.js` contains only approved public URLs; empty values disable integration.

Validate with `npm run test:syntax`, `node --test tests/insights*.test.mjs`,
`npx playwright test tests/insights-tracker.spec.js tests/insights-dashboard.spec.js`,
`npm test`, and (for `dashboard/`) `cd dashboard && go test -race ./... && go vet ./...`.
The Go tests start and stop a synthetic temporary PostgreSQL instance.
