---
name: issue-tracking
description: "Follow the nishad.ai software factory GitHub Issues and backlog tracking protocol. Use when starting work on new features, claiming or triaging GitHub issues, breaking down epics, posting milestone/blocker/completion status updates, or answering owner status questions in Nishad94/Nishad94.github.io."
---

# Issue Tracking & Agent Status Protocol (`nishad.ai`)

Use this skill whenever starting new feature work, reading or triaging GitHub
Issues, managing epics/sub-issues, posting progress updates, or answering
`Status?` questions in `Nishad94/Nishad94.github.io`.

## Core Principles

1. **GitHub Issues is the source of truth:** Trial GitHub Issues before
   considering any custom board. If a board or automation API is later needed,
   evaluate GitHub Projects and its API first with least-privilege access.
   Reassess a custom private board only if the trial proves concrete unmet
   privacy, integration, or cadence needs.
2. **Epic + checklist before sub-issues:** Start multi-step initiatives with one
   `epic` issue containing a concise Markdown task checklist. Spawn separate
   child issues **only** for independently actionable work with a clear owner
   and deliverable—never create burst floods of speculative tickets.
3. **Read acknowledgment vs. active work:** When any agent reads or claims an
   issue, assign `Nishad94` so the owner can see it was read and may be picked
   up. Assignment signals visibility only—**not** proof that work has started.
   Apply `status:in-progress` and post a start comment only when implementation
   or investigation actually begins.
4. **Structured status & title parity:** Keep `status:*` labels and issue/PR
   titles strictly aligned with actual execution state and descriptions. Never
   leave prose claiming "in progress" while labels say `status:ready` (or vice
   versa), and remove stale `Blocked:` title prefixes as soon as work resumes.
5. **Proactive, evidence-grounded updates:** Post concise status comments at
   **start**, **meaningful milestones**, **blockers**, and **completion**, plus
   **live delta updates** during active feature work. Promptly answer any owner
   or stakeholder status question (`Status?`, etc.). Ground every update in real
   evidence (branch, PR/commit links, files changed, verified command outputs).
   Give ETAs **only** when backed by observed evidence. Never post empty or
   duplicate heartbeat spam when nothing changed.
6. **Privacy & authorization boundaries:** Never copy private data, credentials,
   tokens, machine addresses, prompts, or internal logs into public GitHub
   Issues or comments. Confidential items belong in a **private repository** (a
   private GitHub Project over public-repository issues does not make them
   private). Never push directly to `master` (always go through a branch + PR),
   create private infrastructure, enable scheduled automations, or incur paid
   resources without explicit owner authorization. A green check is not merge
   permission. Follow the
   [PR feedback gate](../../../sev1/agent-harness/PR_REVIEW.md) even where
   manual owner review is not required. Other automations skip dispatcher-owned
   findings, `review-followup` issues, fix PRs and stacked repairs.
   **`uber-feature` / Chronicle AI-harness PRs**
   (`.github/skills/chronicle-harness/SKILL.md`) are **owner-approval-only by
   agent workflow policy**: agents must hold them open in `status:needs-review`
   and never merge or enable auto-merge without explicit `@Nishad94` approval.
   (Note: GitHub's active `Master Merges` ruleset currently requires `0`
   approving reviews, so hard server-side enforcement requires `@Nishad94` to
   enable a ruleset review requirement or required label-aware Actions check.)

## Execution Checklist

### 1. On Reading or Triaging an Issue
- [ ] Read the full issue body, existing comments, linked PRs, and labels (`gh issue view <n> --comments`).
- [ ] Assign `Nishad94` as read acknowledgment (`gh issue edit <n> --add-assignee Nishad94`).
- [ ] Verify exactly one `status:*` label, one `priority:*` label, and the right type/area labels are applied.
- [ ] If the ticket is an overarching feature, keep tasks in an epic checklist first; split out sub-issues only for independently actionable work.

### 2. On Starting Work on a Feature or Issue
- [ ] Ensure work happens on a dedicated feature branch or worktree—never directly on `master`.
- [ ] Transition the issue label to `status:in-progress` (removing any competing `status:ready`, `status:blocked`, or `status:needs-review` label), and update any stale `Blocked:` issue/PR title immediately when work resumes.
- [ ] Post a concise **Started** status comment naming the branch, planned scope, and initial verification plan.

### 3. During Active Work (Milestones, Live Deltas, Blockers)
- [ ] Post a **Milestone** or **Delta** comment when a meaningful slice lands (e.g., key subsystem implemented, draft/ready PR opened, test suite verified). Skip empty heartbeat pings if nothing changed.
- [ ] If blocked by an upstream dependency, missing approval, or defect, transition the status label to `status:blocked` (removing any competing `status:*` label), state the exact blocker and decision/action needed, and stop guessing.

### 4. On Owner or Stakeholder Status Questions (`Status?`)
- [ ] Reply promptly on the issue with current state: active `status:*` label, branch/PR link, what is verified complete, what remains, any blockers, and an evidence-backed ETA (or explicitly state no ETA if uncertain).

### 5. On Ready for Review / Completion
- [ ] Verify syntax, build, and tests (`npm run test:syntax`, `npm run build`, `npm test`, or the relevant targeted suite).
- [ ] Open a PR against `master` referencing `Fixes #<n>` (or `Relates to #<n>` for partial progress); never push directly to `master`.
- [ ] Check ownership on the PR and all linked issues, including non-closing references. Never act on drafts, #94, `uber-feature`, Chronicle harness (`.github/skills/chronicle-harness/SKILL.md`) or owner-held PRs — agents **must not merge** `uber-feature` / Chronicle AI-harness PRs and must leave them open in `status:needs-review` for explicit `@Nishad94` approval. Hold for the owner on unclear provenance.
- [ ] Before any authorized merge to `master`, require Copilot review of the latest commit, successful Pages CI, resolved feedback, a clean merge and a passing gate for the inspected snapshot. Reinspect after changes. A stacked repair squashed into a parent branch does not clear the parent for merge.
- [ ] Post a **Ready for review** / **Completed** comment with PR URL, branch, files changed, and exact verification command results (updating `status:*` labels cleanly when holding in `status:needs-review`).

## Label Taxonomy (`Nishad94/Nishad94.github.io`)

### Status (mutually exclusive — keep exactly one active)
| Label | Meaning |
| --- | --- |
| `status:ready` | Triaged and ready for an agent or contributor to pick up |
| `status:in-progress` | Active implementation or investigation underway |
| `status:blocked` | Blocked by an upstream dependency, decision, or prerequisite |
| `status:needs-review` | PR or recommendation ready; awaiting owner review/approval |

### Priority (pick one)
| Label | Meaning |
| --- | --- |
| `priority:p0` | Critical: unblocks multiple agents or workflows |
| `priority:p1` | High priority active milestone |
| `priority:p2` | Standard priority backlog item |
| `priority:p3` | Low priority or wrap-up item |

### Governance / Merge Policy
| Label | Meaning |
| --- | --- |
| `uber-feature` | Critical features & Chronicle AI-harness issues/PRs. **Owner-approval-only agent workflow policy:** agents must hold the PR open in `status:needs-review` and never merge or enable auto-merge without explicit `@Nishad94` approval (hard server-side blocking requires `@Nishad94` to enable a GitHub ruleset or required label-aware Actions check). |

### Type & Area
- **Type:** `epic`, `enhancement`, `bug`, `research`, `documentation`, `testing`
- **Area:** `studio`, `fogsplit`, `pune`, `ops-tracking`

## `uber-feature` / Chronicle Output-Artifact Issue Template

Every issue generated by the daily Chronicle AI-harness workflow
(`.github/skills/chronicle-harness/SKILL.md`) must carry the `uber-feature`
label, scrub all private session data/prompts/paths, and use this structure:

```markdown
## What this change is meant for
<Specific repository AI-harness gap or recurring dev-session friction>

## What it will achieve
<Concrete expected improvement in agent accuracy, speed, safety, or cost>

## Sanitized evidence
<Repo-scoped aggregate counts/patterns only — zero raw prompts, transcripts, secrets, or local user paths>

## Proposed harness change & acceptance criteria
- <Target files: .github/copilot-instructions.md, AGENTS.md, .github/skills/*, tests/*>
- Verification: `npm run test:syntax`, `npm run build`, `node --test tests/*.test.mjs`

## Review & merge policy
- Labeled `uber-feature`: **owner review and merge by `@Nishad94` only** (never auto-merge).
- Linked PR: #<pr-number> (`status:needs-review`)
```

## `gh` CLI Command Reference

```bash
# Inspect issue, labels, assignees, and comments (including unanswered Status? pings)
gh issue view <n> --comments

# 1) Read acknowledgment (visibility signal only; not proof work started)
gh issue edit <n> --add-assignee Nishad94

# 2) Triage labels (example; clears any competing status:* labels)
gh issue edit <n> --remove-label "status:in-progress,status:blocked,status:needs-review" --add-label "status:ready,priority:p1,enhancement,studio"

# 3) Transition to active implementation (from ready, blocked, or review changes)
gh issue edit <n> --remove-label "status:ready,status:blocked,status:needs-review" --add-label "status:in-progress"

# 4) Mark blocked (clears all competing status:* labels)
gh issue edit <n> --remove-label "status:ready,status:in-progress,status:needs-review" --add-label "status:blocked"

# 5) Mark ready for review (clears all competing status:* labels)
gh issue edit <n> --remove-label "status:ready,status:in-progress,status:blocked" --add-label "status:needs-review"

# 6) Post an evidence-grounded status comment
gh issue comment <n> --body "..."

# 7) Open a PR against master; require authorization and the inspected feedback gate before merging
gh pr create --base master --title "<concise title>" --body "Fixes #<n>"
```

## Status Update Comment Template

Keep comments compact, scannable, and grounded in observable facts. Omit ETA
when there is no evidence to support one.

```markdown
### Status Update — <Started | Milestone | Delta | Blocked | Ready for review | Status reply>

- **State:** `status:<ready|in-progress|blocked|needs-review>`
- **Progress:** <1–3 concrete facts since last update; no filler>
- **Evidence:**
  - Branch: `<branch-name>`
  - PR / Commit: <#pr or commit link>
  - Verification: `<exact commands run and pass/fail counts>`
- **Blockers / Decisions needed:** <None, or exact blocker + owner decision required>
- **Next step:** <Concrete next action; include ETA only if backed by evidence>
```
