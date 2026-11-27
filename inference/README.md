# Laptop inference and prioritized gateways

The Windows laptop can run a loopback-only `llama.cpp` server behind the existing
Python gateway. `INFERENCE_BACKEND=llama.cpp` selects that protocol; the default
remains `ollama`, including the Mac's existing model-residency behavior.

macOS has local and persistent launchd bootstrap instructions for the
loopback-only llama.cpp + Python gateway runtime in
[`macos/README.md`](macos/README.md). Production publication remains a separate,
explicitly authorized step.

The Windows laptop path is opt-in. Normal bootstrap installs current-user
sign-in recovery; it does not change production, DNS, sleep settings, or the Mac.
Production continues using its current Worker until an explicitly authorized
cutover.

## Windows local hosting quick start

Windows 11 **ARM64 and x64** are supported. Use PowerShell **7.2 or newer**
(`pwsh`), not Windows PowerShell 5.1. Allow roughly 2.5 GB for the model plus
space for runtimes and cached downloads; use at least 8 GB RAM, preferably
16 GB or more. Missing artifacts need internet access. No administrator,
Docker, global Python installation, GPU/NPU driver, or firewall change is needed.

Run from a retained repository checkout:

```powershell
# Read-only status; does not install, restart, or publish anything.
.\inference\windows\Bootstrap-Inference.ps1 -CheckOnly
# Preview installation/recovery changes without applying them.
.\inference\windows\Bootstrap-Inference.ps1 -WhatIf
# Install missing components, register sign-in recovery, and start inference.
.\inference\windows\Bootstrap-Inference.ps1
# Require all three readiness fields to be True before testing chat.
.\inference\windows\Bootstrap-Inference.ps1 -CheckOnly
```

Bootstrap selects native runtimes for the OS architecture and verifies pinned
downloads. Runtime binaries, model weights, private settings and bounded logs
stay under `%LOCALAPPDATA%\nishad-ai`, outside Git and Pages. Do not copy tokens
or private log contents into the repository. Keep `PublishEnabled=false` for
local-only hosting. Healthy, already-managed services are left running.

The model API/UI is `http://127.0.0.1:8081/`; the gateway is
`http://127.0.0.1:8094/`. The model UI bypasses gateway authentication, queueing
and website grounding, so use the site preview to verify the Terminal path:

```powershell
$runtime = Join-Path $env:LOCALAPPDATA 'nishad-ai'
$arch = [Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString().ToLowerInvariant()
$env:PATH = (Join-Path $runtime "node-v22.23.3-win-$arch") + ';' + $env:PATH
npm run preview:inference
```

If the preview fails because project dependencies are missing, run `npm ci`
and retry. Open `http://127.0.0.1:8000/#shell` and ask a short synthetic question,
then check `http://127.0.0.1:8000/metrics/`. The preview builds the site and
overrides only its served deployment configuration. Its loopback proxy keeps
gateway credentials server-side, disables analytics/ads/private integration,
and supports terminal chat and metrics, not Spotify analysis. Stop the preview
with Ctrl+C; scheduled inference remains running.

### Windows recovery and troubleshooting

| Observation | Action |
| --- | --- |
| `ModelReady=False`, `GatewayReady=False` | Check recovery status with `Get-ScheduledTask -TaskName 'Nishad Local Inference'`; for an existing task registered from the intended retained checkout, enable it if intentionally resuming, then `Start-ScheduledTask -TaskName 'Nishad Local Inference'` and repeat `-CheckOnly` after model loading. |
| Model ready, gateway not ready | Inspect the private runtime logs for gateway startup/health failures; do not launch a second model. |
| Authentication failure | Inspect private `private-settings.json` locally; never print or paste its gateway token. |
| Port owned by another application | Stop the conflicting service through its owner, or resolve the port conflict; bootstrap deliberately does not kill it. |
| Recovery registered from another checkout | Keep that checkout intact. To relocate deliberately, disable and stop its task, then run bootstrap from the retained replacement checkout. Do not remove the old worktree while its task still references it. |
| Preview works but nishad.ai still falls back | Local readiness is not public readiness. The live site continues using its configured public Worker; a local server alone cannot repair its Mac upstream. |

Inspect `%LOCALAPPDATA%\nishad-ai\logs` locally when startup fails. If recovery
is not installed, use bootstrap rather than manually installing components.
Do not run `Start-Inference.ps1` alongside a running recovery task. Sign-in
recovery does not start before sign-in, wake the laptop, prevent sleep, or
serve requests while it is powered off.

If publication fails with `Assign` / `Access is denied` when launching the
tunnel's child PowerShell, check whether `$PSHOME` points to Microsoft Store
`WindowsApps`. Use an official standalone PowerShell ZIP for the OS architecture,
verify its published SHA-256, and extract it under the private runtime directory.
Disable and stop the project task, then run `Install-Recovery.ps1 -StartNow`
using that standalone `pwsh.exe` so both the task and tunnel use it. Enable and
start the task if it remained disabled, and verify local health, public metrics
and completed chat. Do not remove the cleanup job, elevate the task, or weaken
device security controls to conceal assignment failures.

The tunnel watchdog checks its authenticated public `/healthz` every 15 seconds,
without following redirects. After three consecutive failed probes it exits,
allowing the existing recovery supervisor to recreate the tunnel and republish
the Worker's upstream. A successful probe resets the failure count. This also
catches a lost quick-tunnel registration after a network interruption even when
`cloudflared.exe` remains running and retries indefinitely. Local model health
and a running Scheduled Task alone do not prove that the public route works.
Quick tunnels still provide no uptime guarantee, and recovery can briefly
interrupt service while the new route propagates.
Cloudflare also [does not support SSE on Quick Tunnels](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/#limitations).
Successful chat-stream checks do not remove that limitation. This remains a
POC transport; a separately authorized named tunnel with a stable hostname is
the appropriate replacement for reliable streamed chat.

### Making Windows available to nishad.ai

This is a **separate deployment**, not part of local bootstrap. Obtain explicit
publication authorization and any required managed-device approval first.
Use the [optional public integration procedure](../MEMORY.md#optional-public-integration):
an authenticated gateway, a separate laptop Worker, matching private Worker
secrets, and only its approved public URL in `INFERENCE_CHAT_ENDPOINT`.
The shared Worker remains the web-search service, with its existing private
search credential; changing chat hosting does not move that credential or the
Mac-only report route.
Never set the live endpoint to `127.0.0.1` (that is each visitor's computer),
expose the model API directly, or put a gateway token/private tunnel URL in
browser configuration.

Keep the laptop awake and signed in while serving; quick tunnels have no uptime
guarantee. Verify the public Worker with one synthetic terminal request before
a separately authorized static-site release. Reports remain Mac-only unless
explicitly enabled, and Spotify policy prerequisites still apply.

## Local Windows runtime details

The initial CPU baseline uses six threads,
4096 tokens of context, one model slot, and Qwen3-4B Q4_K_M with thinking disabled.
Chat answers allow up to 768 output tokens; structured routing remains limited
to 192 and reports to 1200. Longer output is not evidence of greater accuracy:
benchmark factual quality as well as complete-response latency.
GPU/NPU drivers, test signing, and global environment changes are not required.
Model/runtime downloads and operational logs belong outside this repository,
under `%LOCALAPPDATA%\nishad-ai` by default:

```text
nishad-ai\
  python\python.exe
  node-v22.23.3-win-arm64\node.exe
  llama-b11699\llama-server.exe  (and its adjacent release DLLs)
  models\Qwen3-4B-Q4_K_M.gguf
  cloudflared.exe
  logs\
```

Verified initial downloads:

| Component | Official download | SHA-256 |
| --- | --- | --- |
| Node 22.23.3 | [Windows ARM64 zip](https://nodejs.org/dist/v22.23.3/node-v22.23.3-win-arm64.zip) | `33dad22e4cef5ee8f9fbb1b0d037fdacd0e56d12a4580f0d63f68b894deab535` |
| Python 3.13.9 | [Windows ARM64 embeddable zip](https://www.python.org/ftp/python/3.13.9/python-3.13.9-embed-arm64.zip) | Obtain from python.org over HTTPS. |
| llama.cpp b11699 | [Windows CPU ARM64 zip](https://github.com/ggml-org/llama.cpp/releases/download/b11699/llama-b11699-bin-win-cpu-arm64.zip) | `2d36bdc1602e63927316a4ecf64a957d43ea42f5e8c1576db250ecdb30ada202` |
| Qwen3-4B Q4_K_M | [Pinned official model](https://huggingface.co/Qwen/Qwen3-4B-GGUF/resolve/bc640142c66e1fdd12af0bd68f40445458f3869b/Qwen3-4B-Q4_K_M.gguf) | `7485fe6f11af29433bc51cab58009521f205840f5b4ae3a32fa7f92e8534fdf5` |
| cloudflared 2026.10.1 | [Windows AMD64 executable](https://github.com/cloudflare/cloudflared/releases/download/2026.10.1/cloudflared-windows-amd64.exe) | `4d2490e74082c5d48dbfedaf92576fa5bd1702379ab88eb7faa0cfbe8dc891b6` |

The model download is approximately 2.5 GB and is Apache-2.0 licensed; retain its
[license](https://huggingface.co/Qwen/Qwen3-4B-GGUF/blob/bc640142c66e1fdd12af0bd68f40445458f3869b/LICENSE)
with the local model. Cloudflared's Windows AMD64 binary runs under Windows ARM
emulation; the model and Python runtimes are native ARM64.

### Isolated larger-model trial

Qwen3.5-9B Q4_K_M can be evaluated without replacing the baseline or changing the
public Worker. The model is 5,680,522,464 bytes; allow additional RAM for context
and runtime buffers. Its [upstream model](https://huggingface.co/Qwen/Qwen3.5-9B)
is Apache-2.0 licensed. These GGUF weights are an Unsloth conversion, not an
official Qwen GGUF release:

- [Pinned GGUF download](https://huggingface.co/unsloth/Qwen3.5-9B-GGUF/resolve/3885219b6810b007914f3a7950a8d1b469d598a5/Qwen3.5-9B-Q4_K_M.gguf)
- SHA-256: `03b74727a860a56338e042c4420bb3f04b2fec5734175f4cb9fa853daf52b7e8`
- [Upstream license](https://huggingface.co/Qwen/Qwen3.5-9B/blob/c202236235762e1c871ad0ccb60c8ee5ba337b9a/LICENSE)

Download to the private `models` directory, verify the SHA-256 before use, and
retain the license. With the existing pinned native CPU runtime:

```powershell
$runtime = Join-Path $env:LOCALAPPDATA 'nishad-ai'
$model = Join-Path $runtime 'models\Qwen3.5-9B-Q4_K_M.gguf'
if ((Get-FileHash -LiteralPath $model -Algorithm SHA256).Hash -ne
    '03b74727a860a56338e042c4420bb3f04b2fec5734175f4cb9fa853daf52b7e8') {
    throw 'Trial model checksum mismatch.'
}
& (Join-Path $runtime 'llama-b11699\llama-server.exe') `
    -m $model --host 127.0.0.1 --port 8082 -c 8192 -np 1 `
    -t 6 -tb 6 -ngl 0 --jinja --log-disable
```

Check `http://127.0.0.1:8082/health` and test the loopback
`/v1/chat/completions` API with `chat_template_kwargs.enable_thinking=false`.
Keep the trial port private and stop the trial with Ctrl+C. Do not start a
second production launcher or point the public Worker directly at this model API.

On the tested Snapdragon X CPU, two non-thinking answers with identical richer
prompts completed in about 30/42 seconds at 13 tokens/second, versus 13/11 seconds
at 21-23 tokens/second for Qwen3-4B. Source routing added 23-35 seconds in separate
tests; these are not end-to-end website timings. Both models produced factual
errors without retrieved evidence. Treat this as a hardware-compatibility result,
not proof that the larger model is more accurate. The live laptop's larger-model
cutover was separately approved with the slower-response tradeoff understood.

To persist an authorized cutover, edit the existing private
`%LOCALAPPDATA%\nishad-ai\private-settings.json` locally, preserving its gateway
token and all other fields. Add `"ModelProfile": "qwen3.5-9b"`. The supervisor
passes this explicit profile on every recovery; the launcher selects the
verified model filename and 8192 context tokens while retaining CPU-only
execution. Missing weights or invalid profiles fail explicitly, without
silently switching models. Bootstrap and an absent profile still default to
Qwen3-4B with 4096 context tokens.

Restart only at an idle gateway (zero active and waiting requests). Disable
`Nishad Local Inference`, stop it, wait until its 8081/8094 listeners have exited,
then enable and start that same task. Do not register another launcher. Require
all three readiness fields from bootstrap `-CheckOnly` to be true. If publication
is enabled, allow its new quick-tunnel upstream and Worker cooldown to settle,
then verify public metrics and a completed chat, not just local health.

For rollback, set `"ModelProfile": "qwen3-4b"` and perform the same controlled
restart. Retain the baseline weights and leave the public endpoint unchanged.
No Mac, GPU, driver, startup registration, or power-setting changes are needed.

### Baseline launcher

From the repository root:

```powershell
& .\inference\windows\Start-Inference.ps1
```

The script checks for occupied ports without stopping existing services, waits
for readiness, and runs until interrupted. If either owned process exits, it
stops the other and reports failure. It does not install automatic startup or
silently restart failed generations. Logs contain gateway status/timings, not
prompts or answers; llama.cpp logging is disabled.

The gateway listens on `127.0.0.1:8094`; the model listens on `127.0.0.1:8081`.
Only the gateway may be tunneled. Never expose the model server directly.

### Bounded request queue

The gateway admits **one active generation plus up to 10 waiting requests** by
default. Waiting requests are served FIFO; a new arrival cannot bypass them.
Further requests receive **HTTP 429**, `{"error":"queue_full"}`, and
`Retry-After: 15` without calling the model. Existing per-visitor/daily quotas
still apply independently. Warm-up never enters or jumps ahead of the queue.

All admitted requests receive SSE headers immediately, before model connection
or prompt processing; active work sends an SSE admission comment. This keeps
CPU prompt evaluation inside the accepted stream rather than the Worker's
response-header deadline. Post-admission failures are explicit SSE errors,
not retryable HTTP rejections.

Queued requests receive a `{"queued":true}` event immediately,
then comment heartbeats while waiting. This prevents the Worker's response-header
deadline from triggering duplicate inference. A wait expires after 60 seconds
with an explicit `queue_timeout` SSE error and no generation. Disconnected
clients are removed before their queued work starts. The queue is in memory:
restarts discard waiting work; clients must retry manually. The browser's
120-second deadline includes both waiting and generation time, leaving room for
the full 60-second queue wait.

Queue-full HTTP 429 responses are not retried on the Mac or browser model; the
terminal displays rate limiting. Once a request is admitted, routing also stays
on that backend. Ten waiting places are a burst limit, not a guarantee that all
ten finish before their deadlines. Active model concurrency remains unchanged.

For managed recovery, use bootstrap from a retained checkout rather than copying
individual launch files into a private tree. Recovery references that checkout
and gateway imports need its matching source dependencies.

### Automatic sign-in recovery

The project-owned recovery entry point can be installed without administrator
privileges in PowerShell 7:

```powershell
.\inference\windows\Install-Recovery.ps1 -StartNow
Get-ScheduledTask -TaskName 'Nishad Local Inference'
```

Stop any manually started launcher first. The task runs as the current user at
sign-in, with no stored password or elevation. It starts
`inference\windows\Watch-Inference.ps1` directly from the checkout. The supervisor
restarts the model/gateway pair 15 seconds after a process failure; Task Scheduler
requests supervisor restart after one minute on failure. An additional repeating
one-minute trigger recovers even when Windows does not classify a forced exit as
a restartable failure; `IgnoreNew` prevents duplicate running instances. A Windows job
object stops its owned model/gateway children even if the supervisor is forcibly
terminated, so recovery cannot be blocked by its orphaned listeners. Only one
scheduled instance and one supervisor per user session are allowed. A conflicting
listener is reported in the bounded private `logs\recovery.log`; unrelated
processes are never killed. Model and gateway logs remain private runtime files.

The Scheduled Task references this checkout, not a copied script. Before moving
or removing a worktree, stop the task and register it again from a retained
checkout. To stop recovery intentionally, first use
`Disable-ScheduledTask -TaskName 'Nishad Local Inference'`, then
`Stop-ScheduledTask -TaskName 'Nishad Local Inference'`. Otherwise the repeating
trigger will restart it. The job object also stops the owned listeners. Use
`Enable-ScheduledTask` followed by `Start-ScheduledTask` to resume.

This is **sign-in recovery**, not a Windows system service: it does not run before
sign-in or while signed out, change power settings, wake a sleeping laptop, or
open a public tunnel. Existing runtime downloads remain outside the repository.

### Local benchmark and browser trial

```powershell
$runtime = Join-Path $env:LOCALAPPDATA 'nishad-ai'
$env:PATH = (Join-Path $runtime 'node-v22.23.3-win-arm64') + ';' + $env:PATH
$env:PYTHON = Join-Path $runtime 'python\python.exe'
node .\scripts\benchmark-inference.mjs
node .\scripts\test-local-inference.mjs
npm run test:syntax
npm test
```

On the Mac two-slot runtime, benchmark cache specialization from the repository
root with the private gateway token in the process environment:

```sh
GATEWAY_TOKEN='...' npm run benchmark:kv-slots
```

The harness is loopback-only. For each of ten routing/answer scenarios it first
replaces both slot caches with unrelated prompts, then runs the exact routing
and grounded-answer prompts three times. It reports the first run versus the
median of runs two and three for time to first token and total response latency.
Routing scenarios that require passage selection include both routing passes.
The token is never printed or written to the result.

The benchmark sends synthetic/public-ontology prompts to loopback only,
including employer order, job/education dates and undocumented employment gaps,
requires explicit `stop` completion and factual answer checks, and prints timings
without recording prompts or answers. A short pause separates generations so the
previous request can release its slot; it does not retry failed requests.
These are smoke checks, not a general accuracy or uptime guarantee.

`test-local-inference.mjs` additionally exercises the real model HTTP endpoint,
gateway streaming, denied origins, and a 12-request concurrent synthetic burst.
Run it only against an idle local instance with the default one generation slot;
it consumes 13 gateway quota entries and may keep the CPU busy for about
70 seconds. It requires exactly one overflow 429 and 10 admitted waiting
requests; each accepted request must either complete or explicitly expire from
the queue. Expiration during this deliberate long-answer burst is expected,
not a successful answer. The listener backlog is 64 connections so the gateway
can return HTTP 429 instead of refusing burst TCP connections.

For a local browser preview, use `npm run preview:inference` as described above.
Do not set a direct gateway URL in localStorage: it bypasses the preview's
server-side credential handling. If a previous local trial set
`localStorage.nishad_ai_proxy`, remove that entry on the loopback page and reload.
The override is deliberately disabled on non-loopback pages.

## Priority Worker

`inference\priority-worker.js` reuses the existing tested Worker response adapter
in `worker\ai-proxy.js`; that rollback artifact is not replaced.

| Setting | Purpose |
| --- | --- |
| `LAPTOP_UPSTREAM` | Optional HTTPS origin for the laptop gateway tunnel. |
| `MAC_UPSTREAM` | Optional HTTPS origin for the existing Mac gateway tunnel. |
| `LAPTOP_GATEWAY_TOKEN` | Worker secret matching the laptop's `GATEWAY_TOKEN`. |
| `MAC_GATEWAY_TOKEN` | Optional equivalent secret after enabling authentication on the Mac. |
| `EXA_API_KEY` | Optional Worker secret enabling the bounded `/search` endpoint when the public site flag is also enabled. |
| `SITE_ACTIVITY` | Analytics Engine binding for consented public page-view events. |
| `CLOUDFLARE_ACCOUNT_ID` | Remote Worker variable used only to query the activity dataset; keep the real account ID out of Git. |
| `ANALYTICS_API_TOKEN` | Worker secret with Account Analytics Read permission. |
| `LAPTOP_REPORTS` | Only the exact value `true` enables laptop reports. Default: Mac-only reports. |
| `ALLOWED_ORIGIN` | Exact allowed website origins, comma-separated. |

Upstreams must be HTTPS origins without credentials, paths, queries, or fragments.
Addresses and tokens stay out of committed configuration. Do not forward visitor
API keys, cookies, or Authorization headers to gateways.

For chat, the Worker checks the laptop first, then the Mac. With no Mac configured,
it can serve laptop-only chat. Reports remain unavailable without the Mac unless
`LAPTOP_REPORTS=true` is deliberately enabled after separate report acceptance.
Spotify policy prerequisites still apply; use synthetic fixtures, not real
Spotify metadata, for infrastructure testing.

For `/metrics`, the Worker reads the first configured authenticated gateway,
preferring the laptop and otherwise using the Mac. It reconstructs the public
schema field by field and never forwards prompts, answers, identities, addresses,
credentials or arbitrary upstream fields.

`/search` accepts one 3–300 character query from an approved browser origin,
applies best-effort per-visitor and global daily quotas, and calls Exa Lite for
at most five moderated results with cached highlights. It returns a
provider-neutral schema containing only validated HTTPS URLs, bounded titles,
bounded snippets and optional publication dates. It never exposes the Exa key,
fetches result URLs, forwards cookies, or permits arbitrary URL proxying.

`POST /activity/view` accepts only an approved public page identifier and the
site's random daily browser identifier after explicit analytics consent. It
writes one data point to Analytics Engine and stores no IP address, user agent,
referrer, query or fragment. `GET /activity` queries only daily aggregate views
and daily browser counts, caches the result for five minutes, and never returns
raw events or identifiers. Analytics Engine retains data for up to three months.

Configure the read-only query credential and account variable outside Git:

```sh
printf '%s' "$ANALYTICS_API_TOKEN" | npx --yes wrangler secret put ANALYTICS_API_TOKEN \
  --config inference/wrangler.toml --name nishad-ai-proxy
npx --yes wrangler deploy --config inference/wrangler.toml \
  --name nishad-ai-proxy --keep-vars --var "CLOUDFLARE_ACCOUNT_ID:$CLOUDFLARE_ACCOUNT_ID"
```

Configure the secret without printing it:

```sh
printf '%s' "$EXA_API_KEY" | npx --yes wrangler secret put EXA_API_KEY \
  --config inference/wrangler.toml --name nishad-ai-proxy
```

Then set `WEB_SEARCH_ENABLED=true` in `deployment.js` and deploy Pages. Keep the
flag false until the secret exists; local ontology answers and browser fallback
continue to work normally while search is disabled.

Readiness checks use `/healthz`, never sample prompts, and have a five-second
deadline so a newly established quick tunnel can complete its first connection.
A failed check skips that backend for 30 seconds. An explicit `busy`
rejection allows failover and a 3-second cooldown. Both cooldowns are best-effort,
per Worker isolate, not globally shared state or durable availability promises.

After a POST, only an explicit pre-generation `busy`/`upstream_unreachable` 503
rejection is retried. An ambiguous POST failure, 30-second response-header
timeout, quota/auth/input error, or a broken stream is not retried on another
backend. The longer header window accommodates structured-routing prompt
evaluation on local llama.cpp before its first streamed event. Queue-full 429
responses are not retried, and accepted queued requests stay on the chosen
backend. A slow first token does not trigger a race: the gateway sends response
headers before forwarding generated tokens. Chat output is never concatenated
across backends; the UI labels interrupted output and asks for manual retry.
Reports retain the existing buffered, completion-checked JSON contract.

If all gateways fail, terminal chat retains browser-local fallback. Reports have
no browser-model fallback. Explicit OpenAI BYOK remains a deliberate override.
Gateway quotas remain per machine; adding machines does not create a shared
global quota. This free self-hosted experiment has no shared paid-provider key.

## Publishing and cutover (separate authorization required)

1. Set a strong random `GATEWAY_TOKEN` in the private laptop process environment,
   restart the gateway, and verify unauthenticated health/generation requests are
   rejected. Store the matching value as a Worker secret, never in frontend code.
2. Only after approval, run `Start-Tunnel.ps1 -Publish` in that same environment.
   It verifies gateway authentication before opening a public quick tunnel.
   Quick tunnel addresses change after restarts. Initially update
   `LAPTOP_UPSTREAM` manually; for durable operation configure a named tunnel.
   No GoDaddy record is needed for a `trycloudflare.com` address.
3. Deploy to the distinct preview Worker name in `inference\wrangler.toml`, with
   private remote bindings and `--keep-vars`. Test laptop-ready, laptop-offline,
   laptop-busy, cancellation, and stream-interruption cases using synthetic data.
   Do not enable laptop reports merely to conceal missing Mac configuration.
4. Before any production cutover, stop the Mac's old bridge supervisor. It deploys
   an old single-upstream Worker and would overwrite the new router.
   Install the canonical source tree under its private runtime, preserving
   `inference\priority-worker.js`, `inference\wrangler.toml`, and
   `worker\ai-proxy.js`. Install the updated bridge supervisor too. Its deploy
   uses `--keep-vars` and changes only `MAC_UPSTREAM` among upstream bindings.
   Keep every installed copy synchronized with later Worker releases.
5. Only after approval, deploy the priority Worker to the existing production
   name. The site's public endpoint stays the same. Install Windows startup,
   supervision/restart policy, and plugged-in sleep settings separately if wanted.

If Mac access is deferred, leave the production Worker and Mac supervisor alone.
The laptop-only local experiment does not depend on either.

Rollback: restore the previous Worker source/configuration and the old Mac
supervisor together, then remove the laptop binding. Do not delete credentials
or stop unrelated processes. To stop the local runtime, interrupt its launcher;
it stops only the model/gateway processes it created.
