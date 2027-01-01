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
replayed from fresh GitHub data. Check one in-place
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
  After correcting the cause, requeue only the inspected row:
  `UPDATE dispatch_jobs SET state='queued',attempts=0,due=0 WHERE state='dead' AND id='<job-id>';`
- The dispatcher rechecks the PR, waits 15 minutes after observing a new open
  head and skips drafts, protected work and forks. Inline patches must replace
  unique complete lines in one allowed regular file. Direct code generation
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
  A non-draft, clean, matching agent child can squash into that branch only
  after conversation and review feedback is accounted for. On a stacked
  child, only acknowledgments can be triaged automatically. Other feedback
  goes to the owner, never to another stacked repair. The Worker checks
  the entire batch before merging, and checks each result again before
  resolving. Small fix PRs must retain the accepted file blobs at landing.
  The resulting parent SHA must pass Pages and get a fresh Copilot review
  before resolving any original finding. An already merged repair into master
  still needs a verified build and Copilot review on its repair head.
  Agent repairs require a per-finding
  `Fixed FINDING_ID at HEAD_SHA` line in the child body and changed-file
  evidence for inline findings. Missing evidence or a 24-hour wait goes to
  the owner, not an automatic resolution.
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
  pauses writes above 20% for 30 healthy minutes. Each GitHub write checks
  the shared pause again after eligibility checks.
- Metrics use five-minute UTC buckets. Uptime measures observed cron heartbeats
  (24 hours and seven days), not a provider SLA. CPU and wall-time percentiles
  are in ms; memory is reported as limit failures, not utilization. The Actions
  probe checks every 15 minutes and maintains one marked `ops-alert` issue.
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
| `GET /v1/report?range=1d\|7d\|30d\|90d\|all` | Owner-only aggregates (`nishad.insights-report.v1`), `Authorization: Bearer <INSIGHTS_OWNER_TOKEN>`. Blog paths are accepted at write time by pattern, but reports list `/blog/<slug>/` rows (pages, blog, exits) only when the slug is in the live build-generated `https://nishad.ai/analytics-pages.json` (cached 5 minutes; each refresh uses a cache-busting query and a 2-second deadline), so unpublished slugs are never shown and new posts appear without a Worker redeploy. Live ranges apply that restriction in SQL before each query's row limit, so hidden paths cannot crowd out published ones. While that list is unavailable (cached failure: 1 minute), reports fall back to the pattern and set `pages_verified: false`. `partial: true` marks an all-time report whose live tail filled a row limit. |
| cron `30 0 * * *` | Recomputes from the day after the `rollup_meta.complete_through` watermark (at least the previous four UTC days once at most one day is pending, never before the 90-day Analytics Engine retention) through yesterday, in up to two windows of at most 31 days (17 SQL subrequests each, within the Workers Free 50): zeroes those days, upserts daily aggregates (no IDs) into D1 and advances the watermark, one D1 batch per window. A cron outage is backfilled by the next runs. Per-day results are ordered by day, so a window whose result fills the 10,000-row limit still writes its complete leading days and the next window continues after them; no partial day is ever written. A window that stops behind the watermark hands the next window to the days after it, so a run with days to add always advances the watermark or fails loudly. A day that alone fills the limit keeps its earlier rollup if it is behind the watermark; otherwise the run fails loudly and keeps the watermark. |

Privacy invariants: the Worker keeps a visitor ID only in the default tier (unless
the visitor chose "No thanks") or after explicit consent; country comes only from
`request.cf.country`; the client IP is used only for an in-memory rate limit;
IPs and user agents are never written; a batch carrying a visitor ID the Worker
drops (e.g. the tier changed mid-visit) is written under a fresh random session ID,
so it cannot be joined to earlier identified rows; owner-tagged events are stored but excluded
from `/v1/public` and `/v1/report`; responses never contain raw events, IDs or
session lists. The Analytics Engine column layout is documented at the top of
`insights-worker.js`: append columns, never repurpose them.

Each data point gets a fresh random `index1` so events in a single batch do not
trigger [write-time sampling](https://developers.cloudflare.com/analytics/analytics-engine/sampling/)
by hitting the same index in quick succession. Unique indexes can slow aggregations
and time-series queries; that trade-off is acceptable at this site's volume.
Reports use `blob6` (session) and `blob7` (visitor, when permitted), never `index1`.
They still weight event counts and durations by `_sample_interval` for historical
rows and query-time sampling.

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
   retained day and catches up up to 62 days per run (two runs), so `all_time.days`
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
