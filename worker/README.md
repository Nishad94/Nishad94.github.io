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
