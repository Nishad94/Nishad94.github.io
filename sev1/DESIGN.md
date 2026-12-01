# Root Cause Wilds — Product, Game Design & Technical Architecture

**Public Route:** `https://nishad.ai/sev1/` (linked from top navigation on `nishad.ai`)
**Status:** Playable Episode 1 POC + Commercial Product Blueprint

---

## 1. Vision & Product Thesis

**Root Cause Wilds** blends **3D third-person open-air exploration**, **GBA-era tactical mystery/collection clarity** (inspired by classic handheld adventures like Pokémon), and **Senior/Staff-level software engineering incident mastery**.

### Core Objectives
1. **Deep Technical Learning:** Players internalize Staff-level distributed systems fundamentals (at-least-once delivery vs. idempotent side effects, Kafka consumer group rebalance storms, deterministic idempotency keys, transactional outbox & ledger invariants, containment vs. recovery) by investigating concrete symptoms—never by memorizing flashcards.
2. **Absorbing, Anti-Boredom World:** Instead of trapping players inside dark server rooms or dry text quizzes, the world is a **sunlit biophilic fintech campus** with walkable glass pavilions, swaying trees, a central fountain plaza, and interactive **cats, dogs, and birds** that make exploring genuinely relaxing and joyful.
3. **Zero Interview Anxiety:** Real Senior/Staff interview rigor without an interviewer's stopwatch. Default **Calm Tactical Mode** never penalizes exploring, reading traces, or petting animals—financial exposure only shifts when executing production interventions (with an optional **Live Sev-1 Clock** mode for replay challenge).
4. **Creator-First Dogfooding → Commercial SaaS:** Built first as Nishad's own Senior/Staff interview prep arena on `nishad.ai/sev1/`, architected so new incident maps/episodes (Caching Stampedes, Consensus Split-Brain, Multi-Region Replication Lag, LLM Gateway Backpressure) plug in cleanly as paid scenario packs.

---

## 2. Locked Brainstorming Decisions

| Area | Decision | Rationale |
| --- | --- | --- |
| **Title & URL** | **Root Cause Wilds** at `/sev1/` + visible top-nav link on `nishad.ai` | Evokes curiosity-driven deduction (*Outer Wilds* energy) + nature + root-cause engineering; easy to discover and test on iPhone & laptop. |
| **3D World Setting** | **Biophilic Fintech Campus & Open-Air Park** (blend of Campus + Walkable District + Nature) | Walkable outdoor park with trees, pond/fountain, stone paths, benches, golden-hour/twilight toggle, and open-arch glass pavilions (Kafka Pavilion, Payments Hall, Incident Command Terrace). Includes interactive **cats, dogs, and birds**. |
| **Episode 1 Mystery** | **Duplicate $1.8M/Min Charges** (`rebalance_idempotency_storm`) | Connects Finance + Kafka + Payments + Ledger: Postgres pool latency → Kafka `max.poll.interval.ms` rebalance loop → uncommitted offset replay → broken random-salt `X-Idempotency-Key` hotfix charges cards multiple times. |
| **Players & Bots** | **Cooperative AI Squad (`0–3` bots)** + **4 Domain Specialists** | Player configures 0–3 autonomous AI bot teammates who physically roam the 3D campus, inspect racks, greet pets, and share partial observations/red herrings in live Squad Comms without auto-solving the mystery. |
| **NPC Brain** | **Hybrid Deterministic Graph + Cloudflare Workers AI Edge GPUs** | Instant GBA-style clue-gated dialogue & evidence presentation (zero wait, zero hallucinated clues) + optional free-form AI questioning powered 24/7 by Cloudflare Workers AI (`env.AI.run`) with strict per-specialist knowledge boundaries. |
| **Pacing** | **Calm Tactical Mode** (default) + **Live Sev-1 Timer** (opt-in) | Keeps learning playful and low-stress while preserving high-stakes Staff decision-making when testing mitigations. |
| **Multi-Agent Workflow** | **Gemini 4 Carbon** (Main/3D Architect), **GPT-6.2 Astra** (Design & Code Review), **Gemini 4 Neon** (Fast scouting, Worker & test tooling), **Claude Sonnet 5.5** (Scenario & Codex authoring) | Matches task complexity to model strengths while enforcing independent code/design review. |

---

## 3. Episode 1 Mystery Design: *The $1.8M/Minute Phantom Charge*

### Why No Single Specialist Can Solve It Alone
Each specialist agent holds **strictly domain-bounded truth**:
- **Maya Lin (Staff Kafka Engineer — Kafka Streaming Pavilion):** Sees `payments.authorize` consumer group stuck in repeated rebalances because poll batches exceed `max.poll.interval.ms` (30s) before committing offsets, causing **at-least-once redelivery**. She assumes downstream payment execution is idempotent.
- **Devon Brooks (Senior Payments Engineer — Payments & Gateway Hall):** Sees gateway latency spiking to 4.2s and knows retries send `X-Idempotency-Key`. Only by inspecting traces/questioning Devon does the player uncover last night's hotfix (`${intentId}-${workerAttemptUuid}`), which turned deterministic keys into per-attempt unique keys—making every Kafka replay bill the card again.
- **Priya Nair (Finance Product Manager — Willow Courtyard Terrace):** Quantifies business asymmetry: $1.8M/min in duplicate card holds vs. $3.2M/min in legitimate checkout GMV. Explains why a global kill-switch or blind un-reconciled batch refund causes catastrophic collateral damage.
- **Carlos Vega (Principal SRE & Ledger Architect — Incident Command Terrace):** Reveals why latency spiked to 4.2s in the first place (unindexed reconciliation query exhausting the PostgreSQL connection pool) and why `ledger_captures` lacked a `UNIQUE(payment_intent_id)` guard.

### Core Gameplay Loop
1. **Explore & De-stress:** Walk/sprint across the sunlit park (`WASD` + mouse on laptop; virtual thumbstick + tap action on iPhone), pet campus dogs and cats (`Calm +1`), watch birds glide between trees, and follow glowing world markers.
2. **Inspect & Cross-Examine:** Read live terminal traces at 5 stations, collect **8 Clues**, unlock **6 GBA-style Systems Codex Cards**, and present clues from one engineer's domain to another to expose contradictions.
3. **Synthesize & Mitigate:** Assemble the 3-part causal chain (**Trigger → Amplification → Containment Guard**) on the **Hypothesis Board**, then execute the Staff-level two-phase mitigation on the **Incident Command Console**. Tempting junior traps (e.g., *auto-committing offsets before HTTP calls* or *restarting Kafka brokers*) simulate realistic failure cascades with clear teaching feedback.

---

## 4. 3D Graphics & Cross-Device Performance Architecture (iPhone + Laptop)

- **Engine:** Pinned Three.js WebGL2 (`0.170.0` via ESM `importmap`), zero framework bloat, zero multi-megabyte model downloads.
- **Visual Style:** Stylized-realistic architectural materials (procedural canvas roughness/grid textures, physical glass pavilions, emissive server telemetry strips, warm wood benches, water pond ripples, sunlit directional + hemisphere lighting, grounded contact shadows, golden-hour & twilight lighting presets).
- **Mobile Safari Safeguards:**
  - Capped adaptive pixel ratio (`Math.min(devicePixelRatio, 1.75)` on touch devices, `2.0` on desktop) + toggleable **Performance / Crisp** render mode.
  - Shared geometries/materials and instanced repetitive props to keep draw calls low (~60–110) and memory footprint tiny (<40 MB GPU memory).
  - Native crisp HTML/CSS overlays for terminal logs, Codex cards, and dialogue so text is razor-sharp in both iPhone portrait and landscape.
  - Dedicated touch HUD: left thumbstick, right-side camera drag, and context-sensitive primary Action button (`Pet Biscuit 🐕`, `Inspect Kafka Rack`, `Talk to Maya`).

---

## 5. Cloud LLM Hosting Architecture (<$50/Month)

### Chosen POC Production Backend: Cloudflare Workers AI (`worker/sev1-ai-worker.js`)
- **How it works:** A lightweight Cloudflare Worker (`nishad-sev1-ai`) validates `Origin`, applies best-effort per-isolate rate limits alongside Cloudflare Free's account-level 10,000 Neurons/day hard cap, constructs a **server-side role-locked system prompt** for the queried specialist (`maya_kafka`, `devon_payments`, `priya_pm`, `carlos_sre`), and invokes Cloudflare's serverless edge GPU cluster via `env.AI.run('@cf/meta/llama-3.1-8b-instruct-fp8-fast', ...)` (with `@cf/meta/llama-3.1-8b-instruct` fallback).
- **Cost & Reliability:**
  - **24/7 global edge availability** — works even when Nishad's Windows laptop and Mac are powered off.
  - **10,000 Neurons/day free** on Cloudflare; Workers Paid ($5/mo) charges only $0.011 per 1,000 extra Neurons (~$0.15–$0.30 per million tokens), comfortably **$0–$10/month** at early user scale.
- **Abuse Prevention:** The Worker never accepts arbitrary system prompts from clients. It accepts only `{ specialistId, question, clueIds, history }` with strict length caps, preventing third-party abuse as an open LLM proxy. If offline or rate-limited, the game seamlessly falls back to deterministic specialist responses.

### Future Scale / Alternative <$50/mo Options
1. **Groq / Fireworks / OpenRouter behind Cloudflare Worker ($5–$25/mo hard-capped):** Swap `env.AI.run` for an OpenAI-compatible fetch to Llama-3.3-70B or Qwen3-32B at 400+ tok/s when ultra-rich multi-turn interrogation is needed.
2. **Hetzner Cloud ARM64 (`CAX31` ~$15/mo or `CAX41` ~$44/mo) + Named Cloudflare Tunnel:** Dedicated 24/7 Linux VM if custom fine-tuned GGUF weights are ever required.

---

## 6. Commercialization Roadmap (Path to Paid Product)

1. **Phase 1 — Free Flagship Episodes on `nishad.ai/sev1/` (Current):**
   - Prove the career-ladder fun + learning loop across L1 (SWE-1) and L2 (Senior/Staff).
2. **Phase 2 — Dedicated Domain & Entitlements (`rootcausewilds.com` on Cloudflare Pages):**
   - Move the paid product off GitHub Pages onto **Cloudflare Pages + Workers** with Stripe entitlements.
   - Free Tier: L1 (SWE-1) + L2 (Phantom Charge).
   - Paid Season Pass ($19–$29 one-time or $9/mo): L3–L5 Incident Worlds + Variant A/B anti-memorization seeds + Live AI Staff Bar-Raiser Debrief.

## 7. v2 Upgrades: Photoreal SF+Seattle Campus, H4cker NOC Vibes, Sound, Points & Career Ladder

### Visual & Audio Direction
- **SF + Seattle Architectural Hybrid:** Real Poly Haven CC0 1K HDRI lighting (`coastal_day.hdr`, `twilight_dusk.hdr`), real photographed PBR normal/roughness materials (concrete pavers, lush coastal grass, Japanese cedar decking, architectural slate), soft cast shadows, and real CC0 `.glb` botanical trees, stone fountain, benches, 42U server racks, curved monitors, laptops, dogs, cats, soaring animated birds, and rigged 1.81m animated humanoids (`human_xbot.glb`).
- **H4cker NOC Contrast:** Sunlit open-air nature outside contrasts with sleek dark-glass server stacks, glowing fiber-optic packet conduits, and crisp monospace telemetry terminals inside the pavilions.
- **Adaptive Web Audio Score (`sev1/audio.js`):** Zero-dependency procedural Rhodes ambient soundtrack (shifting between Golden Day and Coastal Dusk), outdoor breeze + songbirds, proximity-based fountain shimmer, subtle interior server-room hum, surface-aware footsteps, and tactile reward/alert SFX.

### Progressive-Disclosure Minimal HUD (Casual-Gamer Friendly)
- **Zero clutter at spawn:** Only the compact title/rank pill, one gentle current objective whisper, `🔊` sound toggle, and `≡ Menu`.
- **Organic KPI unlocks:** `Intuition Points` appears on first insight; `Clues` on first clue; `Stability` on first production test; `Exposure` after learning business impact; `Codex` on first CS card; `Mitigate` once enough clues are gathered.

### GTA / COD Visceral Feedback Cycle & Intuition Economy
- **Negative Feedback ("Under Fire"):** Bad production pushes trigger a crimson edge vignette flash, micro screen-shake, low-mid alarm thud, and `-25% Stability` with an actionable coaching nudge pointing toward evidence.
- **Take Cover & Heal:** Walking to the sunlit fountain or petting Biscuit/Mochi/Pixel/Nimbus restores `+15% Stability` with a soft emerald glow.
- **Positive Feedback ("Hitmarker & Promotion"):** Sharp probable-cause questions (structured OR free-form live AI!), diagnostic probes, and cross-domain clue presentations pop **`+100–175 INTUITION`**, flash a subtle cyan/emerald pulse, and chime cleanly. Resolving an incident triggers a GTA-style **Mission Contained / Promoted** banner.
- **Spendable Power-Ups:** `☕ SF Pour-Over Sprint` (150 pts, +40% speed), `🔭 Distributed Trace Lens` (200 pts, golden beacon beam on next missing causal link), `🧠 Staff Intuition Ping` (250 pts, unlocks specialist blind-spot hints).

### Career Ladder & Anti-Memorization Style (Adapted from Facilitated Incident Transcripts)
- **Playable Ladder:** Start at **Level 1 (SWE-1 · The Disappearing Cache — Redis TTL=0 Stampede)** → graduate to **Level 2 (Senior/Staff · The $1.8M/Min Phantom Charge — PgBouncer → Kafka Rebalance → Broken Idempotency Key)**, with direct level switching in `≡ Menu`.
- **Upcoming Levels (Commercial Season Pass):** L3 *Whale-Merchant Hot Partition*, L4 *Split-Brain Ledger Failover*, L5 *Multi-Tenant LLM Queue Collapse*.
- **Replayable Transcript Mechanics:**
  - **Variant A / B Mystery Seeds:** Same green dashboard, two genuinely distinct root causes rolled on replay so players must inspect distinguishing evidence (never generic CPU graphs).
  - **Dual Play Modes:** *Incident Mystery* (explore & fix) + *Staff Architecture Review* (end-of-level 2-question live AI Bar-Raiser debrief).
  - **Evidence-Based 0/1/2 Rubric:** Scores unaided intuition vs. hinted recovery across Diagnosis, Correctness/Recovery, Containment, and Communication—never buzzwords.
## 8. v3 Pivot: *Soundcheck at Monsoon Lake* (Diverse Human Cast, Neural Voices & 3D Cutscenes)

- **World & Tone:** Dusk becomes indigo over **Monsoon Lake**. Rain has stopped; a borrowed 5-door hatchback sits on the lakeside road, handmade paper lanterns sway over woven rugs, banyan trees and Leela's chai & kokum-cocktail stall (*"Cash, cards, and complicated feelings accepted."*), a wooden pontoon juts over the reflecting water, and a glowing h4cker Control Tent sits beside Mira's hillside stage and North Gate. Includes an optional **Family-Friendly** visual toggle.
- **Diverse Realistic Human Cast (Zero Robots):** Dropped `human_xbot.glb` in favor of sculpted, articulated, warmly shaded male & female human characters across Indian, East Asian, Black American, and European appearances: **Leela** (Indian woman, chai vendor), **Kabir** (Indian man, SRE friend), **Ira** (European woman, finance lead), **Dev** (East Asian man, gate lead), **Mira** (Indian woman, guitarist), and **Maya** (Black American woman, network/ridge ops).
- **Realistic Human Neural Voices (Zero Robotic TTS):** Cloudflare Workers AI (`POST /tts` using **`@cf/deepgram/aura-2-en`**) renders distinct studio-quality male & female neural MP3 voices (`thalia`, `apollo`, `helena`, `orion`, `aurora`, `andromeda`) with automatic music ducking, browser Blob caching, and clean subtitle-only fallback when muted or offline.
- **In-Engine 3D Cutscenes & Adaptive Guitar Score:** Real-time Three.js camera splines with letterbox bars, interactive choices, and subtitles (`opening_drive`, `chai_cliffhanger`, `mission1_victory`, `mission2_victory`, `closing_lake`), paired with Mira's original 4-note guitar motif crossfading from lo-fi car radio to the live lakeside stage mix (`sev1/audio.js`).
- **Deterministic Simulator & 3 Playable Missions (`sev1/sim.js`):**
  1. **Mission 1 — The ₹100 Chai Mystery:** Order `O17` / key `K17` / lost reply / Capture `C9` / interactive Rewind lab / duplicate webhook & stale-Pending protection.
  2. **Mission 2 — The Gates Freeze at the Encore:** WAN down / LAN up / independent cellular cloud check / signed manifest cutoff / concurrent atomic local redemption / 2- vs 3-lane clearing math (`12 min` vs `4 min`).
  3. **Mission 3 — Tomorrow's Stage Has No Cloud:** Air-gap packing-table architecture builder evaluated against 6 offline faults & honest offline money boundaries.



1. **Phase 1 — Free Flagship Episode on `nishad.ai/sev1/` (Current):**
   - Prove core fun + learning loop: *"Can players explain why Kafka redelivery alone didn't cause double charges, and do they want Episode 2?"*
2. **Phase 2 — Dedicated Domain & Entitlements (`rootcausewilds.com` on Cloudflare Pages):**
   - Note: GitHub Pages ToS prohibits commercial SaaS storefronts, so move the commercial build to **Cloudflare Pages + Workers** (same static architecture, $0–$5/mo).
   - Free Tier: Episode 1 (*Phantom Charge*).
   - Paid Season Pass ($19–$29 one-time or $9/mo): 8 Senior/Staff Incident Worlds (Cache Stampede Harbor, Split-Brain Observatory, Multi-Region Replication Canyon, Rate-Limiter Citadel, LLM Token Storm Lab) + AI Mock Postmortem Interviewer rubric.
