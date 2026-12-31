# FOGSPLIT public news feed

`news-feed-wrangler.toml` is a standalone Worker. It polls GDELT 2.0's
raw GKG and Events exports every 15 minutes and writes one shared snapshot
to Workers KV. GET `/feed` never fetches upstream or writes to KV. No player
data, publisher text, or AI quota is used. The Worker publishes original
neutral category descriptions with source links. Regions are inferred
GDELT/FIPS country mentions, not verified impact areas; the timestamp is GDELT's
observation time, not a publisher-supplied publication date. Severity and
confidence are heuristic signals for the game's simulation, not factual ratings.

The Worker samples bounded prefixes of uncompressed input per tick. Repeated
source links and coverage with the same topic and primary region in a three-hour
window do not generate new events. The feed retains up to 50 events for 48 hours,
and serves the last good snapshot for up to two hours after its GDELT batch.
Before the first successful refresh or after that freshness window, `/feed`
returns `503` so the game can use its fictional deck.

For an independently authorized release, first verify the account uses Workers
Free and the neutral `nishad-ai` workers.dev subdomain. Use current Wrangler
with automatic KV provisioning (the checked-in binding has no account ID).
On Windows ARM64, use the isolated x64 Node/Wrangler runtime. Validate with
`node --test tests/news-feed.test.mjs` and run a dry run before deploying:

```powershell
$config = 'worker\news-feed-wrangler.toml'
wrangler deploy --config $config --dry-run
wrangler deploy --config $config
```

Wrangler may write the account's namespace ID into the local config; leave that
ID out of commits. After the first scheduled refresh, verify `/feed` with a
`https://nishad.ai` Origin header and check for actual events and GDELT
attribution before enabling the game endpoint. The schedule uses up to 96 KV
writes per day; public traffic must remain within the account's shared free
Workers and KV read limits.

# Studio review dispatcher

`studio-webhook-wrangler.toml` packages the signed receiver and the private
`Dispatch` RPC entry point. **Off by default.** Deploying the site does not
deploy the Worker. With dispatch off the receiver still verifies raw bytes
(25 MiB maximum) and retains the latest 1,000 unique delivery receipts.
Never log webhook bodies, model inputs, tokens or the private service origin.

## Operator runbook

Run from the repository root with the authorized Wrangler CLI. On Windows
use the isolated x64 CLI. Record the current deployment version before rollout.
These commands are for the separately authorized pilot, not PR validation.
Before deploying, confirm the [redirect compatibility fix](https://github.com/Nishad94/Nishad94.github.io/issues/109):
the pinned `2026-10-01` runtime needs `fetch_redirect_error` alongside
`nodejs_compat` for the GitHub and Analytics clients. Keep redirect rejection
enabled. A successful bundle alone does not verify runtime compatibility.

```powershell
$config = 'worker\studio-webhook-wrangler.toml'
wrangler deployments list --config $config
wrangler deploy --config $config --dry-run --keep-vars
wrangler d1 execute studio-github-receipts --remote --config $config --file worker\review-dispatch.sql
```

The migration is additive and repeatable. Only for a **new** database, apply
`worker\studio-webhook.sql` first. Keep `GITHUB_HOOK_ID` and the existing
`GITHUB_WEBHOOK_SECRET`. Set `CF_ACCOUNT_ID` as a private Worker variable.
Use `wrangler secret put GITHUB_DISPATCH_TOKEN --config $config` and
`wrangler secret put CF_ANALYTICS_TOKEN --config $config` interactively.
Also run `wrangler secret put DISPATCHER_METRICS_TOKEN --config $config`
with a separate, random monitoring credential. Use a repo-only expiring
GitHub token (metadata read, contents/issues/pull requests write, Actions read).
Leave Webhooks access disabled by default. Reconciliation is the primary
recovery path; delivery replay is opportunistic only with existing permission.
Leave `DISPATCH_AGENT_ASSIGNMENT` unset by default. An unassigned merged-PR
follow-up then goes to the owner instead of attempting Copilot assignment.
Only set it to `on` with explicit approval, an expiring repository-scoped
fine-grained PAT with metadata read and **Actions, contents, issues and pull
requests read/write**, and an approved premium-request budget. See
[Copilot assignment permissions](https://github.github.com/gh-aw/reference/copilot-cloud-agent/).
An assignment denial hands off; it does not grant permissions or retry as a
service outage. Rate limits and interrupted responses still pause GitHub calls.

Configure Copilot workflow approval separately; the Worker never approves a
workflow. Use account Analytics read only. Without Webhooks access, polling
still discovers findings. Without a dispatch token only intake and diagnostics
run; absent analytics show as unavailable. Set `DISPATCHER_URL` (HTTPS origin
only) and the same `DISPATCHER_METRICS_TOKEN` privately in Actions secrets
and the local Studio process, not in Pages.

```powershell
wrangler deploy --config $config --keep-vars --var DISPATCH_MODE:dry-run
```

Check public `/healthz`, then `/readyz` and `/metrics` with the monitoring
bearer token after the next five-minute tick. Inspect `dispatch_jobs`,
`dispatch_actions` and the owner-authenticated
local Studio `/studio/ops/` panel. **Do not enable writes until
[the activation blocker](https://github.com/Nishad94/Nishad94.github.io/issues/105)
is closed.** Confirm the backlog, holds, probe and repository rules with the
operator before using `--var DISPATCH_MODE:on` instead. Preview jobs are
replayed from fresh GitHub data. Check one in-place test-only
commit, one agent repair and one merged-source fix PR for duplicates, CI and
proper thread replies. Agent sessions consume premium requests.

**Stop writes:** redeploy the checked-in configuration with `--keep-vars`
and `--var DISPATCH_MODE:off`. **Rollback:** `wrangler rollback <previous-version-id> --config $config`.
Do not drop D1 tables or rotate the webhook secret during rollback. A rollback
cannot undo an external write: inspect the recorded marker and ref first.

## Operational limits

- The signed path only verifies, filters and queues IDs. The receipt, queue
  changes and counters commit in one D1 batch; duplicates cannot rewind the
  observed head within the receipt retention window. Payloads over 2 MiB
  use the API backfill instead. Cron checks recent PRs, failed deliveries,
  expired leases and queued work. Incomplete or oversized API results cannot
  authorize changes. One job per invocation and one lease per PR; two-minute
  leases, jittered exponential retries, dead letters on attempt five.
  A terminal handoff marks an open, owned `review-followup` issue
  `status:blocked` with one marked note. After exhausted retries or an expired
  final lease, a bounded `notify` stage attempts that update before the job
  stays dead. A `notify` retry only retries notification, not the repair.
  A handoff commits a lease-fenced `reconcile` stage with its terminal
  outcome before its owner reply is posted, so a lost reply response or a
  failed blocked note or label update retries only the idempotent reply and
  cleanup under a fresh five-attempt budget and can never resume or land the repair.
  A follow-up whose number was never saved is rediscovered through its marker
  and ownership checks before it is blocked. An issue counts as owned only if
  it lists every finding in the batch, so a late finding that reuses an
  unchanged-master key never adopts or blocks an earlier batch's issue; the
  final pre-write check repeats that membership test. A stop fences every
  queued or previewed member of the same repair batch before it is announced
  (one lease per PR means no peer is leased at that moment), and `land()`
  refuses while any member of its batch has stopped. An edit
  to a merged batch with a saved key hands off instead of resetting it. The
  blocked note states the exact blocker and the owner decision required.
  Regression evidence must be a changed test file with a recognised test name
  (`*.test.*`, `*.spec.*`, `*_test.*`, `test_*.py` or `*.test.ps1`; Python and
  PowerShell only under `tests/`). Executable helpers under `tests/`, such as
  `serve.py`, are application code.
  After correcting the cause, requeue only the inspected row:
  `UPDATE dispatch_jobs SET state='queued',attempts=0,due=0 WHERE state='dead' AND id='<job-id>';`
- The dispatcher rechecks the PR, waits 15 minutes after observing a new open
  head and skips drafts, protected work and forks. Protected, ambiguous or
  missing references (REST 404 or GraphQL `NOT_FOUND`) preserve progress for
  reinspection rather than exhausting retries; transport, rate-limit and
  untyped or service GraphQL errors (even with HTTP 200) still retry and
  pause GitHub calls.
  Up to 20 non-closing references are checked in a single request per
  inspection, including the final check before each write.
- Inline patches must replace unique complete lines in one allowed regular
  **test file**. Application fixes need a separate regression case and go to
  a managed repair instead. Direct code generation
  is deliberately limited to simple numeric returns in JS/TS and Python;
  unverified substitutions go to the owner. The smaller of 20 lines
  and 10% of the original diff applies, counting additions plus deletions.
  After the pilot review the nearest-rank P75 before changing
  `SMALL_FIX_MAX_LINES`:
  `SELECT lines FROM (SELECT lines,cume_dist() OVER (ORDER BY lines) AS p FROM dispatch_sizes) WHERE p>=0.75 ORDER BY lines LIMIT 1;`
- A recovery marker in a comment, issue, PR or commit identifies its operation;
  APIs without body fields instead use the corresponding marked object and
  check current state (ref, assignment, resolution, merge SHA or delivery GUID).
  Never resolve an untrusted thread. Protected-branch landing uses the
  [shared review gate](../sev1/agent-harness/PR_REVIEW.md); stacked agent
  children target their parent branch, where the Pages workflow does not run.
  Dispatch explicitly requests a new PR, never a push to the parent. All
  managed merges use squash and the expected head. Leave branch deletion to
  the operator: GitHub's ref deletion has no atomic expected-SHA guard.
  For patches and reverts, `updateRefs` atomically requires the expected
  `beforeOid` and `force: false`. Never substitute a fast-forward-only REST
  update: it can restore discarded commits after a concurrent rewind.
  A clean, matching stacked child goes to the **operator for manual squash**:
  the merge API cannot atomically guard both parent and child. On a stacked
  child, only acknowledgments can be triaged automatically. Other feedback
  goes to the owner, never to another stacked repair. Outstanding change
  requests and unaccounted owner replies even on resolved threads block
  landing. The Worker checks the batch before landing and each result before
  resolving. Small fix PRs must retain the accepted file blobs at landing.
  The squash must descend directly from the saved parent, match the new
  parent tip, pass Pages and get a fresh Copilot review
  before resolving any original finding. An already merged repair into master
  still needs a verified build and Copilot review on its repair head.
  Agent repairs require a per-finding
  `Fixed FINDING_ID at HEAD_SHA` line in the child body and changed-file
  evidence for inline findings. Application repairs also need a line
  `Regression FINDING_ID: TEST_PATH` per finding naming a test file with
  additions in the repair diff. Inspect the test itself for relevance.
  Missing evidence or a 24-hour wait goes to the owner, not an automatic resolution.
- For visual and game repairs, record actual desktop and phone checks per the
  review guide. Only the owner can attest to those checks with the exact
  comment `Visual verification passed <full-head-sha>` on the repaired PR.
  Without that attestation, the dispatcher hands off instead of resolving.
- Cloudflare manages processes; there is no host restart or plan upgrade.
  Fan-out starts at two and caps at six. Slow down at 70% estimated usage;
  at 90% pause backfill and non-urgent work, sending urgent generation to
  Copilot. Local D1 row and model estimates are not account billing; other apps
  share the allowance. AI quota failures open a cooldown. The highest of the
  individual D1, GitHub, AI and invocation error rates drives alerts and
  pauses writes above 20% for 30 healthy minutes. Cron publishes the pause
  before external requests. Each GitHub write checks it again after eligibility
  checks. Oversized or malformed GitHub responses and model JSON-mode failures
  are job-specific; transport and service failures still affect the circuits.
- Metrics use five-minute UTC buckets. Uptime measures observed cron heartbeats
  (24 hours and seven days), not a provider SLA. CPU and wall-time percentiles
  are in ms; memory is reported as limit failures, not utilization. The Actions
  probe checks every 15 minutes and maintains one marked `ops-alert` issue.
  Queue counts and uptime are snapshots from the five-minute sweep; poll
  requests include live recent quota buckets and dependency health. When
  authenticated metrics say `off`, the probe ignores stopped heartbeats and
  readiness only. Receiver reachability and monitoring failures still alert.
  Review dead letters, token expiry, quota and CPU alerts before resuming.

# Insights Worker (`nishad-insights`)

`insights-worker.js` collects the site's privacy-bounded analytics (issue #121).
It is separate from every other Worker; deploying it never touches the AI proxy,
laptop inference or Studio Workers.

| Route | Purpose |
| --- | --- |
| `POST /v1/e` | `nishad.events.v1` batches (`text/plain` JSON or `sendBeacon`) from `https://nishad.ai`. Returns `{ ok, tier, accepted, dropped }`; `?dry=1` (and every request from `http://127.0.0.1:8000`) validates without writing. |
| `GET /v1/tier` | `{ tier }` only, from `request.cf.country`; no write. The tracker asks before it creates a new visitor ID. Allowed origins only, rate limited. |
| `GET /v1/public` | Headline totals for the Activity tab (`nishad.insights-public.v1`), rate limited per IP, 5-minute cache shared across isolates (`caches.default`); every cache layer serves a result only for the rest of the five minutes since it was generated (`max-age` counts down). Failures are answered from memory for 30 seconds. |
| `GET /v1/report?range=1d\|7d\|30d\|90d\|all` | Owner-only aggregates (`nishad.insights-report.v1`), `Authorization: Bearer <INSIGHTS_OWNER_TOKEN>`. |
| cron `30 0 * * *` | Recomputes from the day after the `rollup_meta.complete_through` watermark (at least the previous four UTC days, at most 31 days per run, never before the 90-day Analytics Engine retention) through yesterday: zeroes those days, upserts daily aggregates (no IDs) into D1 and advances the watermark. A cron outage is backfilled by the next runs. If a per-day result fills its 10,000-row limit (groups may be missing), the run retries the first day alone; if that is still full, or that day is not after the watermark (so retrying it could not advance it), the run writes nothing, keeps the watermark and fails loudly. |

Privacy invariants: the Worker keeps a visitor ID only in the default tier (unless
the visitor chose "No thanks") or after explicit consent; country comes only from
`request.cf.country`; the client IP is used only for an in-memory rate limit;
IPs and user agents are never written; a batch carrying a visitor ID the Worker
drops (e.g. the tier changed mid-visit) is written under a fresh random session ID,
so it cannot be joined to earlier identified rows; owner-tagged events are stored but excluded
from `/v1/public` and `/v1/report`; responses never contain raw events, IDs or
session lists. The Analytics Engine column layout is documented at the top of
`insights-worker.js`: append columns, never repurpose them.

## Bindings and secrets

- Analytics Engine dataset `nishad_site_events` (binding `EVENTS`; created on first write).
- D1 database `nishad-insights-rollups` (binding `ROLLUPS`, id in
  `insights-wrangler.toml`). The cron also runs `CREATE TABLE IF NOT EXISTS`
  from `insights.sql` (`daily_totals`, `daily_dims`, `rollup_meta`), so applying
  the schema manually is optional. The all-time report reads D1 through the
  watermark and live Analytics Engine data after it.
- `CF_ACCOUNT_ID`: a plain variable set in the dashboard or with
  `wrangler deploy --var`; always deploy with `--keep-vars`.
- `ANALYTICS_READ_TOKEN`: an API token with **Account Analytics: Read** only.
- `INSIGHTS_OWNER_TOKEN`: a long random owner key for `/insights/`.

Never commit any of these values.

## Deploy (owner-authorized only)

On Windows ARM64, run Wrangler from the cached x64-capable install the other
Workers use:

```powershell
$cache = (npm config get cache)
$env:ESBUILD_BINARY_PATH = "$cache\_npx\beb367dfa21eb3f5\node_modules\@esbuild\win32-arm64\esbuild.exe"
$env:WRANGLER_SEND_METRICS = 'false'
$wrangler = "$cache\_npx\31df52248099582d\node_modules\wrangler\bin\wrangler.js"
node $wrangler deploy --dry-run --config worker/insights-wrangler.toml --outdir $env:TEMP\insights-dry
node $wrangler d1 execute nishad-insights-rollups --remote --file worker/insights.sql   # optional
node $wrangler secret put ANALYTICS_READ_TOKEN --config worker/insights-wrangler.toml
node $wrangler secret put INSIGHTS_OWNER_TOKEN --config worker/insights-wrangler.toml
node $wrangler deploy --config worker/insights-wrangler.toml --keep-vars
```

Then set `CF_ACCOUNT_ID` (if not already set) and verify:

1. `OPTIONS /v1/e` with `Origin: https://nishad.ai` returns 204, and a foreign
   origin returns 403.
2. `POST /v1/e?dry=1` with a synthetic batch returns `dry: true` and the tier.
3. `GET /v1/tier` with `Origin: https://nishad.ai` returns `{ "tier": ... }`.
4. `GET /v1/public` returns `nishad.insights-public.v1` (zeros before traffic).
5. `GET /v1/report?range=7d` returns 401 without the key and the report with it.
6. After the next 00:30 UTC run, `SELECT value FROM rollup_meta` shows the
   `complete_through` watermark. A database without one starts at the oldest
   retained day and catches up 31 days per run (three runs), so `all_time.days`
   becomes non-zero once the backfill reaches days with traffic; the `all` range
   is complete meanwhile through its live tail.

The site starts sending once `INSIGHTS_ENDPOINT` in `deployment.js` is live on
Pages; check it with a cache-busting fetch (`https://nishad.ai/?v=<sha>`).

## Rollback

- **Stop collection quickly:** set `INSIGHTS_ENDPOINT = ''` in `deployment.js`
  through a reviewed PR. The tracker, Turn off control and Activity totals then
  stay inert, and the site keeps working.
- **Bad Worker release:** `node $wrangler rollback --config worker/insights-wrangler.toml`,
  or redeploy the previous commit's `insights-worker.js` with `--keep-vars`.
- **Remove the Worker entirely:** `node $wrangler delete --config worker/insights-wrangler.toml`
  after emptying `INSIGHTS_ENDPOINT`. Analytics Engine data expires after three
  months. D1 rollups contain no IDs; delete them with `DELETE FROM daily_dims; DELETE FROM daily_totals; DELETE FROM rollup_meta;`
  only if the owner asks.

Unit tests: `node --test tests/insights-worker.test.mjs` (mocked SQL API, a SQLite
emulator of the Analytics Engine SQL subset for report semantics, and D1; synthetic
data only).
