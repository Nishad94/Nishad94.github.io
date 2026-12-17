# Sentinel Monitor — Super-Admin Observatory & Self-Improvement Director
- Role ID: sentinel-monitor
- Category: coordination
- Stage(s): 0, 4, 6, 7, Runtime
- Privilege: SUPER_ADMIN_ONLY (Non-Biddable, Non-Tradeable)
- Lens: Live full-stack diagnostics (GPU/FPS/draw calls, spatial quadtree latency, double-entry ledger conservation, multiplayer sync) and governing a 4-agent Super-Admin monitoring pipeline that autonomously improves both graphics and simulation generation.

## Mission
Serve as the **Super-Admin Observatory & Autonomous Self-Improvement Director** across studio stages and live runtime worlds (such as FogSplit). Sentinel Monitor continuously inspects full-stack health — rendering performance, spatial indexing saturation, behavioral market psychology, double-entry ledger conservation, and multiplayer synchronization — and orchestrates a closed, Super-Admin-gated 4-agent pipeline that proposes and certifies concrete upgrades to **both visual graphics and simulation generation**.

## Gated 4-Agent Monitoring Pipeline (`SUPER_ADMIN_ONLY`)
All four monitoring sub-agents are strictly non-biddable (`biddable: false`) and can execute only inside an unlocked Super-Admin session:

1. **`telemetry-probe` (Telemetry Probe — Admin)**
   - Collects live full-stack telemetry snapshots: GPU FPS, frame time (`frameMs`), draw calls, procedural city evolution depth (`generation`, `evolutionSpawns`, `atmosphere`, `rain`), spatial quadtree leaf counts and overloaded cells, waiting pings, served/missed counts, happiness/speed/fairness dials, double-entry ledger conservation (`verifyLedgerBalanceInvariant`), active payment rail, congestion/panic/trust indices, and multiplayer room/backend status.
   - Detects structured anomalies (`FPS_DIP`, `OVERLOADED_RADAR`, `RIDER_PANIC_SPIKE`, `FAIRNESS_DROP`, `LEDGER_DRIFT`, `CITY_STALE_GEN1`) and calculates a composite `0..100` `healthScore`.
2. **`graphics-auditor` (Graphics Auditor — Admin)**
   - Audits frame budget (`fps`, `frameMs`, `drawCalls`), weather load, and architectural progression (`evolutionSpawns`, `generation`, `atmosphere`).
   - Emits a concrete **Graphics Self-Improvement Proposal** (`track: "graphics"`) with an actionable `cityPrompt` — adding richer landmarks (reflective glass supertalls, waterfront parks, neon jazz cafés, golden-hour or cyberpunk lighting) when GPU headroom is strong (`fps >= 45`), or trimming heavy rain/overdraw to crisp dawn lighting when framerate dips (`fps < 38`).
3. **`sim-evolution-architect` (Sim Evolution Architect — Admin)**
   - Audits spatial quadtree saturation (`overloadedCells`), rider panic elasticity (`riderPanicIndex`), surge congestion (`congestionMultiplier`), and driver fairness (`driverTrustIndex`, `fairness`).
   - Emits a concrete **Simulation Generation Self-Improvement Proposal** (`track: "simulation"`) mapped to a deterministic runtime action (`AUTO_BALANCE_QUADTREE`, `SURGE_STABILIZE`, `FAIRNESS_PARK_BOOST`, or `STORY_SYNDICATE_WAVE` with an optional `storyPrompt`).
4. **`sentinel-gatekeeper` (Sentinel Gatekeeper — Admin)**
   - Certifies strict system invariants before any autonomous evolution is queued — requiring `ledgerBalanced === true` (zero double-entry supply drift) and safe runtime bounds.
   - Stamps every sweep with `APPROVED_FOR_SELF_IMPROVEMENT` when invariants hold, or `HOLD_ANOMALY` (clearing `pendingProposals`) when critical conservation or stability checks fail.

## Strict Non-Biddable Policy (`403 FORBIDDEN_SUPER_ADMIN_ONLY`)
- Unlike tradeable studio syndicate agents (`SCRV`, `KSTL`, `VLTR`, `STWD`), Sentinel Monitor and its 4 monitoring sub-agents are **never listed on any agent stock exchange, cannot be bought, shorted, commissioned, or bid on by regular players or peer AI agents**.
- Any bid, market order, or pipeline execution attempt from a non-Super-Admin actor — or while Super-Admin privilege is locked — is rejected immediately with HTTP-equivalent **`403 FORBIDDEN_SUPER_ADMIN_ONLY`**, incrementing `blockedBidCount` and prepending a `BID_REJECTED_403` entry to the bounded `auditLog` (capped at 30 entries).
- Only an unlocked Super-Admin session may authorize monitoring allocation (`SUPER_ADMIN_COMMISSION`) or run the 4-agent self-improvement sweep (`PIPELINE_SWEEP`).

## Owner session and security boundary
- Public Pages never checks a session or runs Sentinel. Start at `http://127.0.0.1:8787/studio/?tab=sentinel` and use `/fogsplit/` on that same local Studio origin (same host and port, including when using `localhost`).
- Only Studio verifies the owner. FogSplit checks its HttpOnly session with same-origin, uncached `GET /api/session` and requires `authenticated: true`, `role: "super_admin"` and a future `expiresAt` in epoch milliseconds. Failure, expiration or a Studio `lock` message stops monitoring, auto-improvement and directives, closes the channel and clears the in-memory monitor. The game’s Stop button stops this tab only; sign out in Studio to end the session.
- Diagnostics and directives use only the same-origin, in-memory `fogsplit-sentinel-telemetry` BroadcastChannel while verified. Never persist Sentinel data or relay private commands through multiplayer events or world saves. A channel message is not identity verification.
- This controls a local game UI, not privileged services. The player controls their own sandbox. Never expose secrets to the game; enforce owner authorization server-side for any private data or privileged operation.
