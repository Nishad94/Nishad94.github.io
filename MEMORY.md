# Inference hosting memory

## Purpose and boundaries

This project can host Qwen locally, independently of the static GitHub Pages
site. The reproducible, one-command bootstrap currently supports **Windows 11
ARM64 and x64**, with CPU inference. macOS has manual local and persistent
launchd bootstrap instructions for llama.cpp plus the Python gateway in
`inference/macos/README.md`; it does not provide a one-command Mac installer or
Linux installation.

Do not probe or bootstrap the Mac from another machine; it may be switched off.
The Mac runbook is for the owner to execute locally when intended.
Never copy machine credentials, private configuration, operational logs, IP
addresses, prompts, or generated answers into this repository.

## One-command local bootstrap

Prerequisites: a retained clone/checkout of this project, PowerShell 7.2 or newer,
internet access for missing artifacts, and sufficient memory/free disk for a
roughly 2.5 GB model plus runtimes/downloads. Use a machine with at least 8 GB RAM;
16 GB or more is preferable. No administrator access, Docker, global Python
installation, driver changes, inbound firewall rule, or router port forwarding is
required.

From the project root in PowerShell 7:

```powershell
.\inference\windows\Bootstrap-Inference.ps1
```

The script checks both live HTTP endpoints and listener ownership first. When
the setup is healthy and managed by this checkout's Scheduled Task it returns
without downloads, restarts, or setting changes. Otherwise it installs missing,
version-pinned, SHA-256-verified Python, llama.cpp, Node, and Qwen artifacts into
`%LOCALAPPDATA%\nishad-ai`, registers sign-in recovery, starts inference, and
requires healthy APIs before reporting success.

It does not stop unrelated processes, overwrite another application's ports,
replace another checkout's recovery task, automatically enable public exposure,
or invent a healthy fallback. A manual/foreign listener produces actionable
failure instead of being killed.

Diagnostic and dry-run modes:

```powershell
.\inference\windows\Bootstrap-Inference.ps1 -CheckOnly
.\inference\windows\Bootstrap-Inference.ps1 -WhatIf
```

`-CheckOnly` returns `Ready`, `ModelReady`, `GatewayReady`, and recovery state
without downloading/installing anything. `-WhatIf` checks current state and
shows the intended bootstrap action without applying it.

Require `Ready`, `ModelReady`, and `GatewayReady` to be `True` before using the
local Terminal preview. A recovery task in `Ready` state is not proof that the
model is serving; check the HTTP readiness fields. For an existing task owned by
the intended retained checkout, resume it with `Enable-ScheduledTask` and
`Start-ScheduledTask`, then repeat `-CheckOnly` after loading. Do not start a
second launcher. See the
[Windows quick start and troubleshooting](inference/README.md#windows-local-hosting-quick-start).

The bootstrap default remains Qwen3-4B. An authorized larger-model installation
can set `ModelProfile` to `"qwen3.5-9b"` in the existing private settings file;
the supervisor passes that selection to the launcher on every recovery.
This requires separately downloaded, checksum-verified weights and uses 8192
context tokens on CPU. `"qwen3-4b"` restores the smaller baseline. Follow the
[trial and controlled cutover runbook](inference/README.md#isolated-larger-model-trial);
never replace the settings object or expose its existing gateway token.

Local hosting does **not** switch `https://nishad.ai` to this Windows machine.
An empty `INFERENCE_CHAT_ENDPOINT` leaves the site's shared public Worker route
in use. If that Worker's Mac gateway is unavailable, visitors can still fall
back to WebGPU even while the Windows loopback preview works. Publishing the
laptop requires the separately authorized integration below; never use a
loopback address as a production endpoint.

## What runs

```text
Local client / browser
  -> Python gateway       http://127.0.0.1:8094
  -> llama-server.exe     http://127.0.0.1:8081
  -> Qwen3-4B Q4_K_M      native ARM64/x64 CPU inference
```

The native browser chat UI is `http://127.0.0.1:8081/`. It bypasses gateway
authentication, queueing, limits, metrics, and the site's system prompt. It
shares the same model slot, so do not use it during gateway load tests.

The gateway is a separate Python process, not C++ embedded in Python. Its
default model server uses six CPU threads, 4096 context tokens, one generation
slot, and thinking disabled.

Queue contract: **one active request plus 10 FIFO waiting requests**, a
**60-second queue wait**, and HTTP 429 `queue_full` with `Retry-After: 15` on
overflow. Retry-After is not the queue wait limit. Accepted queued requests
receive SSE headers immediately; clients have a 120-second total chat deadline.
Disconnected/expired queued work must never begin generation.

## Recovery and project location

`Nishad Local Inference` is the current-user Scheduled Task. It launches the
project's `inference\windows\Watch-Inference.ps1` at sign-in. A one-minute
repeating trigger recovers an exited supervisor; running instances are not
duplicated. The supervisor retries failed runtime processes after 15 seconds.
A Windows job object stops owned child processes after supervisor termination.

The task points to **this checkout**, not a hidden copy. Keep the checkout on
disk. Before moving/removing it, disable and stop the task, then run bootstrap
or `Install-Recovery.ps1 -StartNow` from the retained replacement checkout.

```powershell
Get-ScheduledTask -TaskName 'Nishad Local Inference'
Disable-ScheduledTask -TaskName 'Nishad Local Inference'
Stop-ScheduledTask -TaskName 'Nishad Local Inference'
# Resume:
Enable-ScheduledTask -TaskName 'Nishad Local Inference'
Start-ScheduledTask -TaskName 'Nishad Local Inference'
```

## Game AI failover (`/sev2/` & `/sev1/`) and macOS quick recovery

- `/sev2/` (*Triple Point*) uses Cloudflare Workers AI
  (`nishad-sev1-ai`: `/sev2/chat`, `/sev2/code-review`, `/sev2/design-review`,
  `/sev2/interviewer-ask`) as primary and **automatically fails over** to
  `INFERENCE_CHAT_ENDPOINT` (the self-hosted Qwen gateway using `{ mode: "chat", messages }` SSE streaming) whenever Workers AI hits Cloudflare's
  10,000 free Neurons/day limit (error `4006` → HTTP `502`).
- Keep TTS strictly on-demand in `/sev2/` (no blind `prefetchNpcLines` on modal
  open) so Deepgram Aura-2 does not drain the 10k/day free neuron pool.
- **Quick local LLM startup — Windows:** Run `.\inference\windows\Bootstrap-Inference.ps1`
  in PowerShell 7 (or `Start-ScheduledTask -TaskName 'Nishad Local Inference'`).
- **Quick local LLM startup — macOS:** Run locally on the Mac per
  `inference/macos/README.md` (`llama-server` with `-ngl 99` on Apple Silicon or
  `-ngl 0` on Intel + `INFERENCE_BACKEND=llama.cpp python3 -u inference/gateway.py`).

Recovery does not wake a sleeping laptop, prevent sleep, bypass Windows sign-in,
or make the API available while powered off.

## Runtime files and local checks

### Test the entire website locally

After local inference is healthy, run from the retained checkout:

```powershell
$runtime = Join-Path $env:LOCALAPPDATA 'nishad-ai'
$arch = [Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString().ToLowerInvariant()
$env:PATH = (Join-Path $runtime "node-v22.23.3-win-$arch") + ';' + $env:PATH
npm run preview:inference
```

Open `http://127.0.0.1:8000/`, `http://127.0.0.1:8000/#shell`, and
`http://127.0.0.1:8000/metrics/`. The preview server overrides the served
`deployment.js` response only; public deployment configuration is not changed.
Its loopback-only proxy sends chat and metrics to the local gateway and keeps
the gateway token server-side. Analytics, ads, and private dashboard integration
are disabled for this preview. Never expose this development server publicly.

For local-only testing, keep `PublishEnabled=false`; it does not need Cloudflare.
Follow organization policy and obtain approval before installing or publishing
any networking tools on a managed device. Do not bypass an IT block.

For an explicitly authorized Windows publication, set `PublishEnabled=true`
only after gateway authentication and the separate Worker secret are verified.
The approved laptop chat/metrics URL belongs in `deployment.js`; web search and
Mac reports remain on the shared Worker. Microsoft Store PowerShell can fail
the child-process cleanup-job assignment; see the standalone PowerShell recovery
instructions in `inference\README.md`. Keep the registered executable and
checkout on disk for recovery.

Runtime files, model weights and bounded recovery logs live under
`%LOCALAPPDATA%\nishad-ai`. Source-of-truth scripts and gateway code live in
`inference\`; do not edit generated `_site` files or silently run stale copies.

```powershell
$runtime = Join-Path $env:LOCALAPPDATA 'nishad-ai'
$arch = [Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString().ToLowerInvariant()
$env:PATH = (Join-Path $runtime "node-v22.23.3-win-$arch") + ';' + $env:PATH
$env:PYTHON = Join-Path $runtime 'python\python.exe'
node .\scripts\benchmark-inference.mjs
node .\scripts\test-local-inference.mjs
npm ci
npm run test:syntax
npm test
```

Install project dependencies only when missing or after a manifest change.
The burst test deliberately sends 12 synthetic requests; expect one HTTP 429
and ten queued requests. Some queued requests may expire during long outputs.
Do not run it while visitors or another local UI are using the model.
If private gateway authentication is enabled, set `GATEWAY_TOKEN` for the test
process from the private settings without printing it. No public inference
requests, Spotify data, or paid-provider keys are needed for local checks.

## Optional public integration

Local bootstrap is not permission to publish. With separate owner authorization,
install the optional CLI/tunnel binaries using
`Bootstrap-Inference.ps1 -IncludeCloudflareTools` on a not-yet-managed setup,
then authorize Wrangler locally. Windows ARM64 uses an isolated x64 Node CLI
runtime for Wrangler/workerd compatibility; the model remains native ARM64.

The Windows publication path uses a **separate laptop Cloudflare Worker** for
terminal chat. The shared priority Worker can publish privacy-safe metrics from
the first configured authenticated gateway, preferring the laptop and otherwise
using the Mac. `deployment.js` contains approved public chat/metrics URLs only.
The browser must never receive a private tunnel address or gateway token.

Owner-generated `private-settings.json` in the private runtime directory holds
`GatewayToken`, `PublishEnabled`, and the separate `WorkerName`. The supervisor
loads it; `Start-Tunnel.ps1` refuses to publish an unauthenticated gateway.
After each quick-tunnel restart it updates only that Worker's `LAPTOP_UPSTREAM`
secret. Configure `LAPTOP_GATEWAY_TOKEN` to match the private gateway token.
Authenticate again on a new machine; never copy OAuth credentials into Git.

`/metrics/` uses only privacy-safe gateway operational aggregates. Missing host,
GPU, automation and database telemetry is **unavailable**, not zero. Direct
model UI calls are not counted as gateway inference requests. Gateway
counters/history reset on restart and are not durable analytics storage.

Read `inference\README.md` for detailed routing, report policy, publication,
rollback and runtime constraints. Publishing the static site is a separate
GitHub Pages release; installing the model is not a deployment.

## 3D Graphical Fidelity Standard & Visual-Critic Loop (`/fogsplit/`, `/sev1/`, `/sev2/`)

Every 3D world, shader, landmark, and terrain change must meet a **modern AAA
WebGL2 visual bar** (not 1990s/low-poly primitives) before any PR is opened:

- **Water bodies:** Derive reservoir/lake shapes from the real DEM heightfield
  (upstream valley flood-fill) rather than coarse guessed shapes; use analytical
  multi-directional wave/Simplex capillary normals (never separable `sin*cos` or
  blocky finite-difference grid noise), Beer-Lambert depth absorption, Schlick
  Fresnel reflections, and alpha-feathered shorelines.
- **Terrain & escarpments:** Inject distance-independent world-space PBR cliff
  stratification, canopy micro-normal relief, gentle DEM spike smoothing, and
  height-based valley aerial perspective so satellite textures never stretch
  blurry over spiky low-poly pyramids.
- **Structures & atmosphere:** Use procedural PBR albedo/bump/roughness textures,
  shaped architectural profiles (`ExtrudeGeometry` gravity dams, carved stone
  gateways), animated translucent water-cascade shaders, and noise-faded mist
  with zero visible plane edges.
- **Visual-first GPU iteration:** Run real-GPU captures early, inspect actual
  screenshots critically against modern AAA reference quality, and iterate in
  parallel until every viewpoint looks crisp, natural, and handcrafted.

## Software factory backlog & issue tracking

All repository actions—especially starting new features, triaging issues, and
reporting status in the `nishad.ai` software factory—follow the
**GitHub Issues & Backlog Tracking Protocol** in `AGENTS.md` and the reusable
repo skill at `.github/skills/issue-tracking/SKILL.md`:

- Use GitHub Issues as the source of truth: start with one `epic` + checklist
  and create separate tickets only for independently actionable work.
- Assign `Nishad94` on issue read/claim as read acknowledgment (not proof work
  started) and keep `status:ready` / `status:in-progress` / `status:blocked` /
  `status:needs-review` labels aligned with actual execution.
- Post concise, evidence-grounded status comments at start, meaningful
  milestones, blockers, completion, and active feature deltas—and answer
  `Status?` pings promptly with real branch/PR/commit links (evidence-backed
  ETAs only; no empty heartbeat spam).
- Never put private data, credentials, raw session prompts/transcripts, or
  internal logs in public issues (confidential items belong in a private repo,
  not a private project over public issues). Never push directly to `master`,
  enable recurring scheduled automations, or provision paid/private
  infrastructure without explicit owner authorization.
- Follow the [PR feedback gate](sev1/agent-harness/PR_REVIEW.md) before any
  authorized merge to `master`. Require Copilot review of the latest commit,
  successful Pages CI, resolved feedback, a clean merge and a passing gate for
  the inspected snapshot. Green checks alone are not clearance. After a stacked
  repair is squashed into its parent, verify the new parent head.
- Check closing and non-closing issue references. Never act on drafts, #94,
  `uber-feature`, Chronicle harness or owner-held work. Other automations skip
  dispatcher-owned findings, `review-followup` issues, fix PRs and stacked repairs.
- **`uber-feature` / Chronicle AI-harness PRs**
  (`.github/skills/chronicle-harness/SKILL.md`) are **owner-approval-only by
  agent workflow policy**: agents must keep them open in `status:needs-review`
  (never merged or auto-merged by agents) until `@Nishad94` explicitly approves
  and merges them (server-side enforcement requires `@Nishad94` to enable a
  GitHub ruleset or required label-aware Actions check, as `Master Merges`
  currently requires `0` approving reviews).
