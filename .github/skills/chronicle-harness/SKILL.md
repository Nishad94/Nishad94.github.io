---
name: chronicle-harness
description: "Run the privacy-safe daily Chronicle AI-harness audit (tips + improve equivalent) for Nishad94/Nishad94.github.io, file uber-feature output-artifact issues, and open review-gated PRs held strictly for @Nishad94 merge approval."
---

# Chronicle Daily AI-Harness Audit (`nishad.ai`)

Use this skill for scheduled or manual AI-harness retrospectives modeled on
GitHub Copilot CLI's `/chronicle tips` and `/chronicle improve` workflows in
`Nishad94/Nishad94.github.io`.

## Non-Interactive Execution Contract

Built-in `/chronicle tips` and `/chronicle improve` are **interactive-only**
Copilot CLI slash commands: passing them to `copilot -p` or `agency copilot -p`
forwards literal text to the model instead of expanding the slash command.
Interactive `/every` and `/after` timers also end when the terminal closes.

Unattended runs therefore execute the same retrospective via
**`session_store_sql`**, which is available natively in both GitHub Copilot App
local Automations and headless `agency copilot -p` / `copilot -p` runs.

## Strict Privacy & Sanitization Boundary

`Nishad94/Nishad94.github.io` is a **public** repository. Before creating any
GitHub Issue, PR, comment, or committed file:

- **Scope queries strictly** to `Nishad94/Nishad94.github.io` (filter on
  `repository` / `cwd` for this repo only; ignore all other repositories).
- **Never publish** raw user prompts, verbatim conversation transcripts,
  session IDs from unrelated repos, credentials, tokens, local usernames or
  absolute user paths (e.g. `C:\Users\<name>`), machine names, internal logs,
  or private/corporate URLs.
- Publish **only sanitized, repo-scoped aggregate patterns and counts** (for
  example: *"3 recent sessions hit missing `PYTHON` env var in
  `tests/gateway.test.mjs`"*). If a finding cannot be cleanly scrubbed, omit it
  from public GitHub artifacts.

## Daily Workflow Steps

### 1. Gather Repo-Scoped Session Evidence (`session_store_sql`)
- Query an exact rolling **24-hour** window first (widen to a rolling **7-day**
  window only if fewer than 3 sessions matched this repo in the last 24 hours).
- Query cloud materialized views (`sessions`, `tool_executions`,
  `session_usage`, `session_files`, `checkpoints`) using DuckDB full-timestamp
  comparisons (`created_at >= now() - INTERVAL '24 hours'`, falling back to
  `INTERVAL '7 days'`, and `completed_at >= started_at` for durations).
- Supplement with `source: "local"` using SQLite `julianday()` full-timestamp
  comparisons (`julianday(created_at) >= julianday('now', '-24 hours')`,
  falling back to `julianday('now', '-7 days')` — handling both ISO `T...Z` and
  space-separated SQLite timestamps without calendar-date truncation) to include
  current machine sessions from `~/.copilot/session-store.db` (`sessions`,
  `turns`, `checkpoints`, `session_files`, `session_refs`).

### 2. Run Both Retrospective Passes
- **Pass A — Usage & Friction Tips (`/chronicle tips` equivalent):**
  Identify recurring tool failures (`tool_executions.success = false`), retry
  loops, slow test/build invocations, token/credit hotspots (`session_usage`),
  high-churn files (`session_files`), and missed repo conventions.
- **Pass B — Harness Improvements (`/chronicle improve` equivalent):**
  Compare Pass A findings against `.github/copilot-instructions.md`,
  `AGENTS.md`, `MEMORY.md`, `.github/skills/*/SKILL.md`, and
  `.github/agents/*.agent.md`. Propose only concrete, high-leverage harness
  edits (clearer commands, guardrails, reusable skills, or focused harness unit
  tests).

### 3. Deduplicate & Cap Backlog Output
- Paginate **all** open repository issues and pull requests without a label
  filter before deciding a finding is new (GitHub's REST Issues API returns
  both open issues and open PRs, avoiding the default 30-item CLI list cap
  and label filters that hide older or unlabeled harness work):
  ```bash
  gh api --paginate "repos/Nishad94/Nishad94.github.io/issues?state=open&per_page=100" \
    --jq '.[] | {number, kind: (if has("pull_request") then "pr" else "issue" end), title, labels: [.labels[].name]}'
  ```
- Never duplicate an existing open issue or PR.
- Create **at most 1–2** high-signal actionable issues per daily run (create
  **0** if no concrete, recurring harness friction was observed).

### 4. Create the Output-Artifact Issue (`uber-feature`)
- Assign `Nishad94` and apply labels:
  `uber-feature`, `ops-tracking`, `enhancement` (or `documentation`),
  `priority:p2`, `status:in-progress` (transitioning cleanly to
  `status:needs-review` once the PR is open).
- Every generated issue **must** include:
  - `## What this change is meant for` — exact harness gap or recurring
    dev-session friction being addressed.
  - `## What it will achieve` — concrete expected outcome (fewer retries,
    faster verification, safer guardrails, lower token/credit waste).
  - `## Sanitized evidence` — repo-only aggregate counts/patterns (zero raw
    prompts, transcripts, secrets, or local user paths).
  - `## Proposed harness change & acceptance criteria` — files to update and
    verification commands.
  - `## Review & merge policy` — explicit notice that `uber-feature` PRs
    require `@Nishad94`'s explicit review and merge approval.

### 5. Implement on a Feature Branch & Open a Review-Gated PR
- Work in an isolated worktree / feature branch off `origin/master` — never
  commit or push directly to `master`.
- Apply narrow, surgical harness edits (instructions, skills, agents, or
  focused tests). Do not mix unrelated product changes into harness PRs.
- Run verification before opening the PR:
  ```powershell
  $env:PYTHON = Join-Path $env:LOCALAPPDATA 'nishad-ai\python\python.exe'
  npm run test:syntax
  npm run build
  node --test tests/*.test.mjs
  ```
- Open a PR against `master` referencing `Fixes #<new-issue>` (and
  `Relates to #61` when relevant), labeled `uber-feature`, `ops-tracking`,
  `documentation` (or `enhancement`), and `status:needs-review`.
- Transition the linked issue to `status:needs-review` (clearing all competing
  `status:*` labels) and post a **Ready for review** comment with the PR URL
  and exact verification results.

## Owner-Approval-Only Merge Policy (Agent Policy vs. Server-Side Enforcement)

- **Mandatory agent workflow policy:**
  - **NEVER merge** any PR carrying the `uber-feature` label or created by the
    Chronicle AI-harness workflow (`gh pr merge`, GitHub API merge, and
    enabling auto-merge are strictly prohibited for agents).
  - **NEVER close** an `uber-feature` issue as completed without `@Nishad94`'s
    explicit approval or merge.
  - Always hold the PR and issue in `status:needs-review` until `@Nishad94`
    explicitly reviews and approves/merges the change.
- **Policy vs. server-side enforcement distinction:**
  - Repository docs and skills establish a mandatory **agent workflow policy**,
    not a server-side GitHub merge block. The repository's active `Master
    Merges` ruleset currently sets `required_approving_review_count: 0` (it
    blocks deletion/force-push and requires PRs, but does not require an
    approving review).
  - Hard server-side technical enforcement requires `@Nishad94` to enable a
    GitHub ruleset review requirement or a required label-aware GitHub Actions
    approval check for `uber-feature` PRs. Agents must not modify repository
    rulesets or `.github/workflows/` without explicit owner approval.
- **Why CLI shell deny-lists cannot safely gate unattended writes:**
  - Copilot CLI `--allow-tool` / `--deny-tool` matches only the first
    subcommand of `gh` (`shell(gh pr)` matches `gh pr create`, `gh pr merge`,
    and `gh pr close` alike).
  - Allowing unrestricted `shell` alongside a write-capable GitHub token lets
    an unattended process bypass `shell(gh pr)` via `gh api --method PUT
    .../merges` or push directly via `git push origin HEAD:master`, while
    denying `shell(gh pr)` without a separate non-merge PR tool leaves no way
    to create the review PR.

## Daily 09:00 AM Schedule Architecture (Opt-In Only)

Do **not** install, register, or enable any recurring cron job, Windows
Scheduled Task, or Copilot App Automation without explicit `@Nishad94`
approval.

### Recommended Automation Path: GitHub Copilot App Local Automation
- Schedule: Daily at `09:00` local time (`cron`: `0 9 * * *`), `hostId: local`,
  `workspaceType: worktree`, `mode: autopilot`, targeting
  `Nishad94/Nishad94.github.io`.
- Prompt: Load `.github/skills/chronicle-harness/SKILL.md` and
  `.github/skills/issue-tracking/SKILL.md`, run the privacy-safe daily
  `session_store_sql` tips + improve audit for `Nishad94/Nishad94.github.io`,
  create at most 1–2 `uber-feature` issues, implement on the worktree branch,
  verify syntax/build/unit tests, open a review-gated PR via native
  `create_pull_request`, set `status:needs-review`, and **stop without
  merging**.
- Guardrails: Provisions an isolated git worktree automatically and exposes
  native `create_issue` and `create_pull_request` tools (which have no merge
  operation). Because shell commands remain governed by agent workflow policy
  unless blocked server-side, `@Nishad94` should pair activation with a
  server-side GitHub ruleset or required label-aware Actions approval check if
  hard technical merge blocking is desired.

### Headless CLI (`agency copilot -p`) — Read-Only Local Diagnostics Only
- Unattended headless `agency copilot -p` / `copilot -p` with shell access and
  a GitHub write token is **NOT approved or supported for unattended issue/PR
  creation** because CLI deny-lists cannot simultaneously permit `gh pr create`
  while blocking `gh pr merge`, `gh api .../merges`, and `git push origin
  HEAD:master`.
- Until a narrow non-merge API/MCP tool and server-side branch/merge
  protection are approved and configured by `@Nishad94`, headless CLI runs are
  restricted to **read-only local reports with zero GitHub write token**:
  ```powershell
  agency copilot --no-default-mcps --no-config-plugins `
    -p "Run Passes A and B of .github/skills/chronicle-harness/SKILL.md read-only for Nishad94/Nishad94.github.io and print a sanitized local summary only. Do not modify files or call GitHub." `
    -- --trust-folder --max-ai-credits 10 --output-format json `
       --deny-tool shell --deny-tool write --allow-tool session_store_sql --allow-tool sql
  ```
