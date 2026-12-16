# Handoff contracts v1

Every agent reads MANIFESTO, REPO_CONTEXT, relevant stage instructions and its role file. Return a single JSON object with no prose wrapper in automated mode; Markdown matching the same fields is acceptable in manual mode. All IDs stable within run; never mutate upstream records. No chain-of-thought requested: concise decision rationale and observable evidence only.

## Envelope (all artifacts)
```json
{"schema_version":1,"run_id":"run-001","artifact_id":"idea-001","role_id":"studio-odyssey","stage":1,"candidate_id":"idea-001","revision":1,"parent_ids":[],"kind":"idea","payload":{},"evidence":[],"assumptions":[],"unknowns":[]}
```
evidence entries: {claim, status: observed_repo|observed_playtest|observed_market|hypothesis|illustrative, source (path+symbol/line or URL/date or run observation ID), limitation}. Do not mark model predictions as observed. Evidence source can be null only for hypotheses/illustrations. Use synthetic data, cite public sources and avoid confidential material.

## Idea payload
title, one_sentence_pitch, audience, world, fantasy, core_verbs (2–5 concrete actions), first_90_seconds (time/action/feedback beats), five_minute_loop, system_rule, action_state_feedback (at least 3 {action, precondition, state_delta, visible_feedback, failure_feedback}), learning_objective, transfer_task, replay_hook, signature_mechanic, alternatives (>=2), 15s_clip (three beats), reuse_paths, smallest_prototype, risks, assumptions_to_test. Explicitly distinguish core mechanic from cosmetic theme. Include non-goals.

## SpecialistPatch payload
candidate_id, target_revision, discipline, preserve, additions, removals, conflicts, dependencies, affected_paths, acceptance_tests, effort_range_hours (assumption), risk, evidence_needed. Each addition must explain action -> state -> feedback or buyer/learner outcome. Propose changes only, no code edits.

## Review payload
candidate_id, target_revision, reviewer_id, dimension_scores (only assigned dimensions, integers 0–5 or null), gate_checks ({gate_id,status: pass|fail|unknown,reason,evidence_ref}), confidence (low|medium|high), strongest_case, strongest_objection, falsifier, repair (or null), decision (advance|repair|reject|defer). State scope and what was not tested. Never invent metrics.

## Synthesis payload
Full Idea payload plus parent_candidate_ids, accepted_patch_ids, rejected_patch_ids (with reasons), conflict_resolutions, explicit scope cut, prototype dependency graph, expected simulation invariants, repair history. Hybrid must describe why mechanics reinforce each other and what was discarded.

## Final packet
Use templates/FINAL_DOSSIER.md. Include scores with raw reviewer values, gates, dissent, evidence levels, rival alternatives, effort/cost assumptions, playtest and paid proof plans, selection rationale, rejected/deferred ideas, missing outputs. No fabricated ranking if mandatory reviews missing.

## Validator rules
Reject malformed JSON/unknown enum/empty required fields, duplicate IDs, missing parents, revision mismatch, invalid score range, or observed evidence without source. Enforce counts and budget from manifest. Validate no cyclic lineage. Disallow unreviewed gate pass. Keep raw reviewer disagreement; median per dimension after independent submissions; ties handled by rubric. Unknowns must remain visible in final output.
