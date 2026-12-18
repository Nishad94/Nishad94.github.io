# SEV1 Creative Intelligence Studio

A model-agnostic, Markdown-first agent harness for discovering games that people voluntarily play, learn from and pay for. This is a **design-time studio**, not the in-game AI director or NPC backend. No runtime implementation, model calls, asset generation or deployment are included in this change.

The roster includes nine independent creative studios (27 initial seeds in full mode, nine in lean mode), including Deccan and Pacific Atlantic: complementary urban Indian and American creative lenses. The cultural studios can inspire cross-world comparisons without sacrificing independent evaluation.

## Start here
1. Read [MANIFESTO](MANIFESTO.md), [REPO_CONTEXT](REPO_CONTEXT.md) and [ORCHESTRATION](ORCHESTRATION.md).
2. Copy [RUN_BRIEF](templates/RUN_BRIEF.md) into a private run directory and fill it out. Start with the existing Monsoon Lake slice or allow a new world.
3. Give a coordinator the brief, contracts and roster; invoke each role in a separate context according to the DAG. The prompts are designed to be used with any subagent-capable coding environment or model adapter. If unavailable, run the same stages in separate chats and collect files manually; do not claim parallel execution.
4. Review the 2–3 lean-mode or 3–5 full-mode final concept dossiers and explicit rejected alternatives. Only approve a small playable experiment, not a wholesale rebuild.

## Navigation
- [MANIFESTO](MANIFESTO.md): creative north star and constraints
- [REPO_CONTEXT](REPO_CONTEXT.md): inspected baseline and code integration map
- [ORCHESTRATION](ORCHESTRATION.md): fan-out, fan-in, scoring, state and execution contract
- [CONTRACTS](CONTRACTS.md): structured handoffs and validation
- [RUBRIC](RUBRIC.md): gates, weighted scoring, evidence
- [ROSTER](ROSTER.md): roles and routing
- [RUN_BRIEF](templates/RUN_BRIEF.md), [FINAL_DOSSIER](templates/FINAL_DOSSIER.md): reusable templates
- [FIRST_RUN](FIRST_RUN.md): proposed initial experiment and manual launch prompt
- [VALIDATION](VALIDATION.md): player and buyer experiments
- [DEV_LOOP](DEV_LOOP.md): fast, repeatable GPU-first verification for implementation workers

All prompts here are public because this is a public repository. Keep raw playtest data, keys, unreleased commercial strategy, model logs and run artifacts outside the checkout (e.g. a private local directory). The current Pages build filters Markdown; do not assume non-Markdown additions are excluded. Before adding executable tooling or generated artifacts here, explicitly exclude the whole agent-harness directory from the site copy. No publishing or deployment without owner approval. Follow [repository contributor instructions](../../AGENTS.md).
