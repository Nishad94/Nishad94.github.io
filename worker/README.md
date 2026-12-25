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
