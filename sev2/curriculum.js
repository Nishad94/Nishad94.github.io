/*
 * SEV-2 · TRIPLE POINT (ZERO-DRIFT)
 * Curriculum data + pure scoring logic for the /sev2/ FinTech interview simulator.
 *
 * Pure browser ES module: no Node imports, no DOM access, no I/O. Everything here is
 * deterministic data or pure functions so world.js / app.js / unit tests can share it.
 *
 * Target loop: a fictional Tier-1 fintech senior-backend loop (Triple Point Exchange) — live coding + LLD, system design,
 * values — with Payments/Ledger (Stripe, Adyen, Ramp, Plaid) and Exchange/Low-Latency
 * (Coinbase, Robinhood, Citadel) depth layered on top.
 */

export const WORLD_META = {
  id: 'sev2_clearinghouse',
  title: 'Triple Point',
  subtitle: 'Three cities. One ledger. FinTech Senior SWE Simulator',
  defaultAiBase: 'https://nishad-sev1-ai.nishad-dawkhar94.workers.dev',
  estimatedHours: '4–5 hours',
  targetCompany: 'Triple Point Exchange (fictional)',
  targetRole: 'Senior Backend Engineer — Payments, Ledger & Trading',
  loopFocus: [
    'Live coding & low-level design (ServiceLoadBalancer, rate limiter, multi-currency transfers)',
    'System design (instant P2P, card authorisation, FX, global DR)',
    'Values & behavioural depth (get it done, think deeper, never settle)'
  ],
  curriculumVersion: '2.2.0-triple-point'
};

export const WINGS = [
  {
    id: 'wing_0_atrium', z: 18, x: 0, label: 'Wing 0 · Pune Monsoon Atrium',
    unlockedByDefault: true, accent: '#fbbf24',
    tagline: 'Monsoon-lit Pune lobby: APIs, idempotency, rate limits and the war-room trivia deck.'
  },
  {
    id: 'wing_1_vault', z: -7, x: 0, label: 'Wing 1 · San Francisco Fog Ledger Vault',
    gateId: 'gate_1_perimeter', accent: '#f59e0b',
    tagline: 'Fog over the bay: multi-currency ledgers, sorted lock ordering, outbox events and the classic LLD arcade.'
  },
  {
    id: 'wing_2_pit', z: -35, x: 0, label: 'Wing 2 · New York Steam Trading Pit',
    gateId: 'gate_2_vault', accent: '#38bdf8',
    tagline: 'Steam off the street grates: matching engines, tail latency, sequencers and market-data pipelines.'
  },
  {
    id: 'wing_3_spire', z: -62, x: 0, label: 'Wing 3 · Three-City Fraud & Global DR Spire',
    gateId: 'gate_3_airlock', accent: '#a855f7',
    tagline: 'Fraud rings, base rates, Stand-in Processing and RPO=0 regional failover.'
  },
  {
    id: 'wing_4_penthouse', z: -85, x: 0, label: 'Wing 4 · Triple Point Bar-Raiser Penthouse',
    gateId: 'gate_4_penthouse', accent: '#34d399',
    tagline: 'Hiring-committee dossier: staff-level judgment, values stories, system-design defence.'
  }
];

export const GATES = [
  {
    id: 'gate_1_perimeter', name: 'Perimeter Laser Curtain', wingId: 'wing_0_atrium',
    unlocksWingId: 'wing_1_vault', z: 7.5, style: 'laser_curtain',
    requiredChallengeIds: ['py_rate_limiter'], requiredTriviaDeckId: 'deck_atrium',
    unlockHeadline: 'PERIMETER CLEARANCE GRANTED',
    unlockSub: 'Laser curtain offline — welcome to the San Francisco Fog Ledger Vault.'
  },
  {
    id: 'gate_2_vault', name: '20-Ton Hydraulic Bullion Vault Door', wingId: 'wing_1_vault',
    unlocksWingId: 'wing_2_pit', z: -20.5, style: 'vault_wheel',
    requiredChallengeIds: ['py_double_entry_ledger'], requiredLabId: 'lab_acid_ledger',
    unlockHeadline: 'BULLION VAULT UNSEALED',
    unlockSub: 'Zero-drift ledger verified — entering the New York Steam Trading Pit.'
  },
  {
    id: 'gate_3_airlock', name: 'Exchange Twin-Slide Airlock & Holo-Bridge', wingId: 'wing_2_pit',
    unlocksWingId: 'wing_3_spire', z: -48.5, style: 'twin_airlock',
    requiredChallengeIds: ['py_order_book'], requiredLabId: 'lab_exchange_throughput',
    unlockHeadline: 'EXCHANGE AIRLOCK ENGAGED',
    unlockSub: 'Matching engine passed p99 SLA — crossing to the Fraud & Global DR Spire.'
  },
  {
    id: 'gate_4_penthouse', name: 'Executive Glass Vault Doors', wingId: 'wing_3_spire',
    unlocksWingId: 'wing_4_penthouse', z: -74.5, style: 'executive_glass',
    requiredChallengeIds: ['py_fraud_ring'], requiredLabId: 'lab_global_dr',
    unlockHeadline: 'STAFF CLEARANCE APPROVED',
    unlockSub: 'Global DR survived US-East outage — Arthur Vance awaits in the Penthouse.'
  }
];

export const CAST = [
  {
    id: 'nadia', name: 'Nadia Haddad', role: 'Principal API & Payments Architect',
    badge: 'API · LLD', wingId: 'wing_0_atrium', position: { x: -4.2, z: 13.5 },
    facingYaw: 0.45, accentColor: '#fbbf24', triviaDeckId: null,
    appearance: {
      gender: 'female', skinColor: '#c68642', hairColor: '#1b1411', hairStyle: 'bob',
      outfitColor: '#475569', jacketColor: '#1e293b', accentColor: '#fbbf24'
    },
    greeting: "Welcome to Pune, Nishad. The monsoon is on the glass. I'm Nadia — I design the public APIs that move money. Triple Point-style loops open with live coding and low-level design, so let's warm up at the Perimeter terminal.",
    specialtySummary: 'Idempotent money APIs, the classic LLD (ServiceLoadBalancer), and FX-safe money types.',
    topics: [
      {
        id: 'idempotent_p2p', label: 'Instant P2P: idempotency keys & 409s',
        response: "Every money-moving POST carries an Idempotency-Key. Persist key + request fingerprint + response in the SAME database transaction as the ledger legs, behind a UNIQUE constraint. Same key and same fingerprint: replay the stored response. Same key and a different body: 409 Conflict, never a second transfer. Keep keys longer than the longest client retry horizon (24h+), not a 5-minute cache TTL.",
        takeaway: 'Same key + same body = replay. Same key + different body = 409. The key insert and ledger write commit together.'
      },
      {
        id: 'lld_load_balancer', label: "The classic LLD: the Load Balancer",
        response: "Expect a ServiceLoadBalancer: register(instance) with a hard cap (say 10), a duplicate guard, remove in O(1), then round-robin, random, weighted and finally consistent routing. Start with a list plus a dict index (swap-with-last on remove), raise explicit errors for cap and duplicates, narrate your tests, then defend HRW vs ring hashing and what happens when register() and route() race.",
        takeaway: 'List + index map gives O(1) register/remove; HRW gives stateless weighted consistent routing; say what breaks under concurrency.'
      },
      {
        id: 'money_fx_repr', label: 'Money, FX & why floats fail',
        response: "Binary floats cannot represent 0.1, so sums drift and FX multiplication amplifies the error. Use integer minor units with ISO-4217 exponents (GBP 2, JPY 0, BHD 3), keep the FX rate as fixed-point or an integer ratio, lock the rate at authorisation, and round exactly once at a defined boundary. Book the rounding remainder to an FX house account so every currency still sums to zero.",
        takeaway: 'Integer minor units, rate locked at auth, one rounding boundary, remainder booked to a house account.'
      }
    ]
  },
  {
    id: 'elena', name: 'Elena Rossi', role: 'SRE Incident Commander',
    badge: 'SRE · War Room', wingId: 'wing_0_atrium', position: { x: 5.5, z: 16.5 },
    facingYaw: -0.5, accentColor: '#f87171', triviaDeckId: 'deck_atrium',
    appearance: {
      gender: 'female', skinColor: '#eac0a4', hairColor: '#5c3317', hairStyle: 'curls_bun',
      outfitColor: '#0d9488', jacketColor: '#7f1d1d', accentColor: '#f87171'
    },
    greeting: "Elena Rossi, incident commander. Card taps never wait for us. My war-room console runs the Atrium trivia deck: clear it and Gate 1 stops being a laser curtain and starts being a door.",
    specialtySummary: 'Owns War-Room Trivia (deck_atrium), incident command, SLO burn rates and retry-storm defence.',
    topics: [
      {
        id: 'incident_command', label: 'Running a payments SEV-1',
        response: "Mitigate first, root-cause later. Declare severity, name an incident commander, comms lead and scribe, then roll back or fail over before anyone debugs. Ask the first question every time: is money moving incorrectly (stop the bleed now) or merely not moving (availability)? Wrong money outranks down money. Keep a timestamped timeline for the post-incident review.",
        takeaway: 'Stop the bleed, assign roles, keep a timeline. Wrong-money outranks down-money.'
      },
      {
        id: 'slo_burn_rate', label: 'SLOs & burn-rate alerts',
        response: "A card-authorisation SLO of 99.99% under 250 ms leaves a 0.01% error budget, roughly 4.3 minutes per 30 days. Page on multi-window burn rate (for example 14.4x over 1 hour AND 5 minutes, which spends 2% of the monthly budget per hour) instead of raw error counts; ticket slow burns. Latency counts as failure: a 400 ms approval is a decline to the customer.",
        takeaway: '99.99% = ~4.3 min/month. Alert on multi-window burn rate; slow approvals burn budget too.'
      },
      {
        id: 'retry_storm', label: 'Retry storms & Stand-in Processing',
        response: "Retries multiply load: 3 layers each trying 3 times is 27x amplification on a sick dependency. Retry at one layer only, use capped exponential backoff with full jitter, enforce a retry budget (extra traffic under ~10%), and trip circuit breakers that fail fast then half-open. For card auth, degrade with Stand-in Processing inside offline limits instead of declining every tap.",
        takeaway: 'One retry layer, full jitter, retry budget, circuit breaker, and a degraded-mode plan (stand-in).'
      }
    ]
  },
  {
    id: 'marcus', name: 'Marcus Adeyemi', role: 'Staff Ledger & Storage Engineer',
    badge: 'Ledger · SQL', wingId: 'wing_1_vault', position: { x: -5.0, z: -6.5 },
    facingYaw: 0.5, accentColor: '#f59e0b', triviaDeckId: 'deck_vault',
    appearance: {
      gender: 'male', skinColor: '#5c3824', hairColor: '#151110', hairStyle: 'short_wavy',
      outfitColor: '#1e293b', jacketColor: '#78350f', accentColor: '#f59e0b'
    },
    greeting: "Marcus Adeyemi — I keep the ledger honest. Triple Point interviewers love to push on concurrency: sorted lock ordering, idempotency, zero-sum invariants. Start with the ACID chaos lab on the east console.",
    specialtySummary: 'Multi-currency double-entry, PostgreSQL locking, transactional outbox. Runs deck_vault.',
    topics: [
      {
        id: 'multi_currency_ledger', label: 'Double-entry across currencies',
        response: "Every posting is a set of legs that sum to zero PER currency. A GBP to USD transfer is four legs: customer GBP debit, FX-house GBP credit, FX-house USD debit, customer USD credit. Spread and rounding remainders live in the house FX accounts, so each currency's trial balance is exactly zero. Balances are projections of an append-only journal; corrections are new reversing entries, never UPDATEs.",
        takeaway: 'Zero-sum per currency; FX goes through house accounts; append-only journal, reversing entries for fixes.'
      },
      {
        id: 'lock_ordering', label: 'SELECT FOR UPDATE & sorted lock ordering',
        response: "Transfer A to B and B to A each lock their source first, then their destination: circular wait, PostgreSQL deadlock (40P01). The structural fix is one global lock order: lock every involved row in sorted([from_id, to_id]) order (plus FX house rows) with SELECT ... FOR UPDATE ORDER BY id. Add a bounded retry on 40P01/40001 and keep the transaction short; never call Kafka while holding row locks.",
        takeaway: 'Total order on locks prevents circular wait. Retry 40P01 with a bound; never hold locks across network calls.'
      },
      {
        id: 'outbox_kafka', label: 'Transactional outbox to Kafka',
        response: "Never dual-write the database and Kafka. Write the business rows and an outbox row in one transaction; a relay or CDC (Debezium) publishes to Kafka at-least-once, keyed by account or payment id so per-entity ordering holds. Consumers dedupe by event id. Result: no lost events, no phantom events, effectively-once side effects.",
        takeaway: 'Outbox row commits with the ledger write; CDC publishes at-least-once; consumers dedupe by event id.'
      }
    ]
  },
  {
    id: 'priya', name: 'Priya Raman', role: 'Low-Latency Exchange Lead',
    badge: 'HFT · Matching', wingId: 'wing_2_pit', position: { x: -5.2, z: -34.0 },
    facingYaw: 0.5, accentColor: '#38bdf8', triviaDeckId: 'deck_pit',
    appearance: {
      gender: 'female', skinColor: '#8d5524', hairColor: '#181518', hairStyle: 'braid',
      outfitColor: '#0f172a', jacketColor: '#0369a1', accentColor: '#38bdf8'
    },
    greeting: "Priya Raman, exchange lead. Triple Point Trading, Coinbase and Citadel all grill the same three things: price-time priority, tail latency, and deterministic replay. I run the Pit trivia deck.",
    specialtySummary: 'Matching-engine data structures, tail latency, sequencer determinism. Runs deck_pit.',
    topics: [
      {
        id: 'matching_engine', label: 'Price-time priority order books',
        response: "Bids in a max-heap and asks in a min-heap of price levels, a FIFO queue per level, fills execute at the resting order's price, and cancels use lazy deletion with an aliveness flag. State complexity out loud: add O(log L), match O(k fills), cancel O(1) amortised. Then say what production does instead: array-indexed price ladders and intrusive lists to avoid allocation.",
        takeaway: 'Heap of levels + FIFO per level + lazy cancel. Fills at maker price. Know the production alternative.'
      },
      {
        id: 'tail_latency', label: 'Tail latency & coordinated omission',
        response: "Averages lie. Measure p99 and p99.9 with an open-loop generator and HdrHistogram: closed-loop clients slow down when the system stalls and silently omit the queued requests. Tail killers are GC pauses, lock convoys, page faults, syscalls, cross-NUMA hops and noisy neighbours. Fix with pre-allocation, pinned cores, single-writer design and batching before reaching for kernel bypass.",
        takeaway: 'Open-loop load, HdrHistogram, p99.9. Remove the cause (locks, GC, syscalls) before exotic tricks.'
      },
      {
        id: 'determinism_replay', label: 'Sequencer, journal & deterministic replay',
        response: "A single-writer sequencer stamps every input with a monotonically increasing sequence number and journals it before processing, so state is a pure function of the input log. Snapshots plus replay give deterministic recovery, audits and hot standbys. Order events by sequence number, never wall clock; use the monotonic clock only to measure durations.",
        takeaway: 'Sequence numbers order events, monotonic clocks measure time, the journal makes state replayable.'
      }
    ]
  },
  {
    id: 'soren', name: 'Soren Lindqvist', role: 'Head of Risk, Fraud & Global DR',
    badge: 'Risk · DR', wingId: 'wing_3_spire', position: { x: -4.8, z: -61.5 },
    facingYaw: 0.45, accentColor: '#a855f7', triviaDeckId: 'deck_spire',
    appearance: {
      gender: 'male', skinColor: '#ffdbac', hairColor: '#c8a15a', hairStyle: 'swept_back',
      outfitColor: '#312e81', jacketColor: '#581c87', accentColor: '#a855f7'
    },
    greeting: "Soren Lindqvist, Head of Risk. Fraud rings, base rates and region failures: the three topics that separate Senior from Staff. Clear the Spire deck and the Global DR lab, and the glass doors open.",
    specialtySummary: 'Fraud graphs, base-rate maths, RPO/RTO and Stand-in Processing. Runs deck_spire.',
    topics: [
      {
        id: 'fraud_graph', label: 'Fraud rings via Union-Find',
        response: "Rings are connected components over shared identifiers: device, card fingerprint, IP, payout account. Union-Find with path compression and union-by-size gives near-constant merges and stays iterative, so a 50,000-link chain cannot hit the recursion limit. Guard against hub identifiers (corporate NAT, public Wi-Fi) with a degree cap, or half your customer base becomes one ring.",
        takeaway: 'Union-Find, iterative find, union-by-size, and a hub-degree cap against false-positive mega-rings.'
      },
      {
        id: 'base_rate', label: 'Base rates, precision & step-up',
        response: "At a 0.1% fraud rate, a rule that flags 1% of traffic and catches 80% of fraud has just 8% precision: 92% of blocks are good customers. Choose thresholds by cost (fraud loss vs. friction), layer models, and prefer step-up (3-D Secure, selfie liveness) over hard declines for the grey zone.",
        takeaway: 'Precision collapses at low base rates; use cost-weighted thresholds and step-up, not blanket declines.'
      },
      {
        id: 'global_dr_stand_in', label: 'RPO=0, fencing & Stand-in Processing',
        response: "RPO is how much committed data you can lose; RTO is how long you are down. RPO=0 for a banking ledger needs synchronous quorum replication (2-of-3 regions), which costs write latency and requires fencing tokens or epochs to stop a zombie primary. While the ledger fails over, Stand-in Processing approves taps inside offline limits and reconciles later: bounded exposure, not hard declines.",
        takeaway: 'Quorum replication for RPO=0, epochs/fencing against split-brain, bounded stand-in limits during failover.'
      }
    ]
  },
  {
    id: 'vance', name: 'Arthur Vance', role: 'VP Engineering · Hiring-Committee Bar-Raiser',
    badge: 'Bar-Raiser', wingId: 'wing_4_penthouse', position: { x: 0.0, z: -87.0 },
    facingYaw: 0.0, accentColor: '#34d399', triviaDeckId: null,
    appearance: {
      gender: 'male', skinColor: '#e0ac69', hairColor: '#9ca3af', hairStyle: 'swept_back',
      outfitColor: '#0f172a', jacketColor: '#064e3b', accentColor: '#34d399'
    },
    greeting: "Arthur Vance, VP Engineering and your bar-raiser. You have crossed the vault, the pit and the spire. Now I want judgment: what you would cut, what you would defend, and what you would never ship.",
    specialtySummary: 'Final hiring-committee dossier: loop strategy, values stories and system-design defence.',
    topics: [
      {
        id: 'loop_strategy', label: 'How to win a Triple Point-style coding loop',
        response: "Clarify requirements in two minutes, get a correct simple version running fast, test aloud with edge cases, and only then optimise and discuss concurrency. Working code beats a perfect whiteboard. Say what you would cut and why, name the invariants you are protecting, and state complexity without being asked.",
        takeaway: 'Clarify, ship a correct baseline, test aloud, then optimise. Name invariants and complexity unprompted.'
      },
      {
        id: 'values_story', label: 'Values stories: get it done, think deeper, never settle',
        response: "Prepare three STAR stories with numbers: one where you got it done under pressure, one where you thought deeper and found a non-obvious root cause, one where you refused to settle and raised the bar after shipping. Quantify everything (p99, pounds of exposure, error-budget burn) and own the follow-ups that stopped it happening again.",
        takeaway: 'Three quantified STAR stories; end each with the systemic fix you shipped.'
      },
      {
        id: 'system_design_frame', label: 'System-design frame: instant P2P & card auth',
        response: "Use one spine: requirements and SLOs, then API and idempotency, then ledger model (double-entry, per-currency zero-sum), then concurrency (sorted locks), then async fan-out (outbox to Kafka), then failure modes (stand-in, quorum failover, fencing), then observability and reconciliation. Spend at least half your time on failure modes; that is where Staff signal lives.",
        takeaway: 'SLOs, API, ledger, locks, outbox, failure modes, reconciliation. Spend half the time on failure modes.'
      }
    ]
  }
];

export const STATIONS = [
  {
    id: 'st_gate1_code', name: 'Gate 1 Terminal · Token-Bucket Limiter', kind: 'coding', wingId: 'wing_0_atrium',
    position: { x: 3.4, z: 9.8 }, markerColor: '#fbbf24', promptLabel: 'Open Perimeter Terminal [E]',
    refId: 'py_rate_limiter',
    summary: 'Implement a per-key token-bucket rate limiter with an injected clock. Required for Gate 1.'
  },
  {
    id: 'st_trivia_warroom', name: 'War-Room Trivia Console', kind: 'trivia', wingId: 'wing_0_atrium',
    position: { x: 6.4, z: 14.5 }, markerColor: '#f87171', promptLabel: 'Join War-Room Trivia [E]',
    refId: 'deck_atrium',
    summary: 'Four Senior FinTech questions: float drift in FX, idempotency TTL, saga vs 2PC, PCI tokenisation. Required for Gate 1.'
  },
  {
    id: 'st_lab_acid', name: 'ACID Chaos Lab · Card-Tap Meltdown', kind: 'chaos_lab', wingId: 'wing_1_vault',
    position: { x: 5.2, z: -6.5 }, markerColor: '#f59e0b', promptLabel: 'Enter Chaos Lab [E]',
    refId: 'lab_acid_ledger',
    summary: 'Re-architect a Triple Point-scale card-tap and FX ledger: holds vs capture, rate locks, sorted locks, outbox. Required for Gate 2.'
  },
  {
    id: 'st_gate2_code', name: 'Gate 2 Terminal · Multi-Currency Ledger', kind: 'coding', wingId: 'wing_1_vault',
    position: { x: 3.4, z: -18.0 }, markerColor: '#fcd34d', promptLabel: 'Open Vault Terminal [E]',
    refId: 'py_double_entry_ledger',
    summary: 'Atomic GBP/USD/EUR transfers: integer minor units, FX, sorted lock ordering, idempotency and 409s. Required for Gate 2.'
  },
  {
    id: 'st_bonus_chash', name: 'Bonus Arcade · Classic LLD Load Balancer', kind: 'coding', wingId: 'wing_1_vault',
    position: { x: -6.8, z: -12.5 }, markerColor: '#fb923c', promptLabel: 'Play LLD Arcade [E]',
    refId: 'py_consistent_hash',
    summary: "Bonus: the classic ServiceLoadBalancer (register/remove O(1), cap, duplicate guard, weighted and consistent routing)."
  },
  {
    id: 'st_lab_exchange', name: 'Throughput Chaos Lab · Market-Open Storm', kind: 'chaos_lab', wingId: 'wing_2_pit',
    position: { x: 5.5, z: -34.0 }, markerColor: '#38bdf8', promptLabel: 'Enter Chaos Lab [E]',
    refId: 'lab_exchange_throughput',
    summary: 'Design the sequencing, clock, partitioning and journaling of a 1M orders/s matching engine. Required for Gate 3.'
  },
  {
    id: 'st_gate3_code', name: 'Gate 3 Terminal · Order Book', kind: 'coding', wingId: 'wing_2_pit',
    position: { x: 3.4, z: -46.0 }, markerColor: '#7dd3fc', promptLabel: 'Open Airlock Terminal [E]',
    refId: 'py_order_book',
    summary: 'Price-time priority matching engine with cancel, IOC and market orders. Required for Gate 3.'
  },
  {
    id: 'st_bonus_lru', name: 'Bonus Arcade · FX Quote TTL Cache', kind: 'coding', wingId: 'wing_2_pit',
    position: { x: -7.2, z: -40.5 }, markerColor: '#22d3ee', promptLabel: 'Play Cache Arcade [E]',
    refId: 'py_lru_ttl_cache',
    summary: 'Bonus: O(1) LRU cache with per-entry TTL and expiry-first eviction.'
  },
  {
    id: 'st_lab_dr', name: 'Global DR Chaos Lab · Region Blackout', kind: 'chaos_lab', wingId: 'wing_3_spire',
    position: { x: 5.2, z: -61.5 }, markerColor: '#a855f7', promptLabel: 'Enter Chaos Lab [E]',
    refId: 'lab_global_dr',
    summary: 'Survive a primary-region loss: RPO=0 replication, fenced failover, Stand-in Processing. Required for Gate 4.'
  },
  {
    id: 'st_gate4_code', name: 'Gate 4 Terminal · Fraud Rings', kind: 'coding', wingId: 'wing_3_spire',
    position: { x: 3.4, z: -72.0 }, markerColor: '#c084fc', promptLabel: 'Open Glass-Door Terminal [E]',
    refId: 'py_fraud_ring',
    summary: 'Union-Find fraud-ring detection with hub-identifier guard. Required for Gate 4.'
  },
  {
    id: 'st_bonus_ohlcv', name: 'Bonus Arcade · OHLCV Watermark', kind: 'coding', wingId: 'wing_3_spire',
    position: { x: -7.0, z: -66.5 }, markerColor: '#e879f9', promptLabel: 'Play Candle Arcade [E]',
    refId: 'py_ohlcv_watermark',
    summary: 'Bonus: event-time OHLCV candles with watermarks and late-data handling.'
  },
  {
    id: 'st_boss_dossier', name: 'Hiring-Committee Dossier', kind: 'boss_dossier', wingId: 'wing_4_penthouse',
    position: { x: 3.5, z: -85.0 }, markerColor: '#34d399', promptLabel: 'Open Committee Dossier [E]',
    refId: 'hiring_committee',
    summary: 'Final rubric across five Senior FinTech pillars, scored from everything you cleared.'
  }
];

// ─────────────────────────────────────────────────────────────────────────────
// PYTHON CHALLENGES — each referenceSolution + testSuitePy passes 100% when concatenated.
// testSuitePy defines TESTS = [(name, is_hidden, fn), ...]; fn() raises on failure.
// ─────────────────────────────────────────────────────────────────────────────
export const PYTHON_CHALLENGES = [
  {
    id: 'py_rate_limiter',
    title: 'Token-Bucket API Rate Limiter',
    wingId: 'wing_0_atrium',
    gateId: 'gate_1_perimeter',
    bonus: false,
    companyFlavor: 'Triple Point · Stripe Core',
    loopRound: 'Round 1 · Live-coding warm-up',
    difficulty: 'Medium',
    estimatedMinutes: 20,
    targetComplexity: 'O(1) per allow(); O(K) memory for K active keys, reclaimable with purge_idle()',
    storyContext: "08:55 on payday. The Triple Point public API gateway is being hammered by one misconfigured partner integration retrying in a tight loop and starving 4M legitimate card-controls calls. You must ship a per-key limiter that allows honest bursts, enforces a sustained rate, and never lets a clock hiccup mint free tokens.",
    description: "Implement RateLimiter, a per-key token bucket. Each key owns a bucket of at most `capacity` tokens that refills continuously at `refill_per_sec`. allow(key, now, cost) consumes `cost` tokens and returns True, or returns False and consumes nothing. The clock is injected (`now`, float seconds) so behaviour is deterministic. A key seen for the first time starts full. `now` may step backwards: it must never add tokens. retry_after() reports how long until a request would succeed (without consuming), and purge_idle() drops buckets that are full again so memory stays bounded.",
    examples: [
      {
        input: 'rl = RateLimiter(capacity=3, refill_per_sec=1.0)\n[rl.allow("u1", 0.0) for _ in range(4)]',
        output: '[True, True, True, False]',
        explanation: 'The bucket starts full (3 tokens): three requests burst through, the fourth finds it empty.'
      },
      {
        input: 'rl.allow("u1", 1.0)',
        output: 'True',
        explanation: 'One second later exactly one token has refilled (1.0 token/s), so one more request succeeds.'
      },
      {
        input: 'rl.retry_after("u1", 1.0)',
        output: '1.0',
        explanation: 'The bucket is empty again and refills at 1 token/s, so a cost-1 request must wait 1 second. retry_after never consumes.'
      }
    ],
    hints: [
      'Keep (tokens, last_ts) per key and refill lazily on each call: tokens = min(capacity, tokens + (now - last) * rate). No timers or background threads are needed.',
      'Only ever move last_ts forward. If now < last_ts add nothing and keep last_ts, otherwise a backwards clock step lets the next call mint free tokens. A rejected request must leave the token count untouched.',
      'Compare tokens + 1e-9 >= cost to survive float noise. For retry_after and purge_idle compute the would-be refill in a non-mutating helper so they never change state.'
    ],
    interviewFollowUps: [
      'Triple Point follow-up: 20 gateway pods must share one customer limit. Local buckets with periodic sync, or a Redis Lua script (atomic refill + decrement)? Be ready to pick fail-closed for card authorisation and fail-open for read-only balance calls.',
      'Why does a token bucket allow bursts, and when would you prefer a sliding-window counter or leaky bucket instead?',
      'How do you return 429 with Retry-After and avoid synchronised retry waves (jitter the hint)?'
    ],
    starterCode: String.raw`from typing import Dict, Tuple


class RateLimiter:
    """Per-key token-bucket rate limiter with an injected clock.

    Every key owns a bucket holding at most 'capacity' tokens that refills
    continuously at 'refill_per_sec' tokens/second. A request consumes 'cost'
    tokens, or is rejected without consuming anything.

    Time is passed in as 'now' (float seconds) so the class is deterministic.
    'now' may occasionally move backwards (clock step): it must never add
    tokens and must never corrupt state.
    """

    def __init__(self, capacity: int, refill_per_sec: float) -> None:
        """Raise ValueError unless capacity > 0 and refill_per_sec > 0."""
        raise NotImplementedError

    def allow(self, key: str, now: float, cost: int = 1) -> bool:
        """Return True and consume 'cost' tokens if available, else False.

        - A key seen for the first time starts with a full bucket.
        - cost <= 0 raises ValueError; cost > capacity is always False.
        - A rejected request must not consume any tokens.
        """
        raise NotImplementedError

    def retry_after(self, key: str, now: float, cost: int = 1) -> float:
        """Seconds until 'cost' tokens are available: 0.0 if already available,
        float('inf') if cost > capacity. Must NOT consume tokens or create state."""
        raise NotImplementedError

    def purge_idle(self, now: float) -> int:
        """Drop buckets that have refilled to full capacity (they behave exactly
        like brand-new keys). Return how many were dropped."""
        raise NotImplementedError

    def __len__(self) -> int:
        """Number of keys currently tracked."""
        raise NotImplementedError
`,
    referenceSolution: String.raw`from typing import Dict, Tuple

_EPS = 1e-9


class RateLimiter:
    """Per-key token-bucket rate limiter with an injected clock."""

    def __init__(self, capacity: int, refill_per_sec: float) -> None:
        if capacity <= 0 or refill_per_sec <= 0:
            raise ValueError("capacity and refill_per_sec must be positive")
        self.capacity = float(capacity)
        self.rate = float(refill_per_sec)
        self._state: Dict[str, Tuple[float, float]] = {}

    def _peek(self, key: str, now: float) -> Tuple[float, float]:
        tokens, last = self._state.get(key, (self.capacity, now))
        if now > last:
            tokens = min(self.capacity, tokens + (now - last) * self.rate)
            last = now
        return tokens, last

    def allow(self, key: str, now: float, cost: int = 1) -> bool:
        if cost <= 0:
            raise ValueError("cost must be positive")
        if cost > self.capacity:
            return False
        tokens, last = self._peek(key, now)
        granted = tokens + _EPS >= cost
        if granted:
            tokens = max(0.0, tokens - cost)
        self._state[key] = (tokens, last)
        return granted

    def retry_after(self, key: str, now: float, cost: int = 1) -> float:
        if cost <= 0:
            raise ValueError("cost must be positive")
        if cost > self.capacity:
            return float("inf")
        tokens, _ = self._peek(key, now)
        deficit = cost - tokens
        return 0.0 if deficit <= _EPS else deficit / self.rate

    def purge_idle(self, now: float) -> int:
        full = [k for k in self._state if self._peek(k, now)[0] >= self.capacity - _EPS]
        for k in full:
            del self._state[k]
        return len(full)

    def __len__(self) -> int:
        return len(self._state)
`,
    testSuitePy: String.raw`import time


def _approx(a, b, tol=1e-9):
    return abs(a - b) <= tol


def _t_burst_then_deny():
    rl = RateLimiter(5, 1.0)
    assert [rl.allow("k", 0.0) for _ in range(5)] == [True] * 5
    assert rl.allow("k", 0.0) is False


def _t_refill():
    rl = RateLimiter(5, 2.0)
    for _ in range(5):
        assert rl.allow("k", 0.0)
    assert rl.allow("k", 0.25) is False
    assert rl.allow("k", 0.5) is True
    assert rl.allow("k", 0.5) is False


def _t_independent_keys():
    rl = RateLimiter(1, 1.0)
    assert rl.allow("a", 0.0) and rl.allow("b", 0.0)
    assert not rl.allow("a", 0.0) and not rl.allow("b", 0.0)


def _t_weighted_cost():
    rl = RateLimiter(10, 1.0)
    assert rl.allow("k", 0.0, 4) and rl.allow("k", 0.0, 4)
    assert not rl.allow("k", 0.0, 4)
    assert rl.allow("k", 0.0, 2)
    assert not rl.allow("k", 0.0, 1)


def _t_denied_does_not_consume():
    rl = RateLimiter(3, 1.0)
    assert rl.allow("k", 0.0, 2)
    assert not rl.allow("k", 0.0, 2)
    assert rl.allow("k", 0.0, 1)
    assert not rl.allow("k", 0.0, 1)


def _t_cap_on_idle():
    rl = RateLimiter(3, 1.0)
    for _ in range(3):
        rl.allow("k", 0.0)
    got = sum(1 for _ in range(10) if rl.allow("k", 1000.0))
    assert got == 3


def _t_clock_goes_backwards():
    rl = RateLimiter(2, 1.0)
    assert rl.allow("k", 10.0, 2)
    assert not rl.allow("k", 5.0)
    assert rl.allow("k", 11.0)
    assert not rl.allow("k", 11.0)


def _t_cost_above_capacity():
    rl = RateLimiter(5, 1.0)
    assert rl.allow("k", 0.0, 6) is False
    assert rl.allow("k", 0.0, 5) is True
    assert rl.retry_after("k", 0.0, 6) == float("inf")


def _t_invalid_args():
    for args in ((0, 1.0), (5, 0.0), (-1, 1.0)):
        try:
            RateLimiter(*args)
        except ValueError:
            pass
        else:
            raise AssertionError("expected ValueError")
    rl = RateLimiter(5, 1.0)
    try:
        rl.allow("k", 0.0, 0)
    except ValueError:
        pass
    else:
        raise AssertionError("expected ValueError for cost=0")


def _t_retry_after():
    rl = RateLimiter(2, 4.0)
    rl.allow("k", 0.0)
    rl.allow("k", 0.0)
    assert _approx(rl.retry_after("k", 0.0), 0.25)
    assert _approx(rl.retry_after("k", 0.0, 2), 0.5)
    assert _approx(rl.retry_after("k", 0.125), 0.125)
    assert rl.allow("k", 0.25) is True
    assert rl.retry_after("never-seen", 0.0) == 0.0
    assert len(rl) == 1


def _t_purge_idle():
    rl = RateLimiter(2, 1.0)
    for k in ("a", "b", "c"):
        rl.allow(k, 0.0)
    assert rl.purge_idle(0.5) == 0 and len(rl) == 3
    assert rl.purge_idle(1.0) == 3 and len(rl) == 0
    assert rl.allow("a", 1.0, 2) is True


def _t_sustained_rate_bound():
    rl = RateLimiter(5, 10.0)
    allowed = sum(1 for i in range(1000) if rl.allow("k", i * 0.01))
    assert 100 <= allowed <= 105, allowed


def _t_perf():
    rl = RateLimiter(10, 5.0)
    start = time.perf_counter()
    allowed = 0
    for i in range(60000):
        if rl.allow("k%d" % (i % 1000), i * 0.001):
            allowed += 1
    assert time.perf_counter() - start < 2.5
    assert allowed > 0


TESTS = [
    ("burst then deny", False, _t_burst_then_deny),
    ("continuous refill", False, _t_refill),
    ("independent keys", False, _t_independent_keys),
    ("weighted cost", False, _t_weighted_cost),
    ("rejection does not consume tokens", False, _t_denied_does_not_consume),
    ("idle bucket caps at capacity", True, _t_cap_on_idle),
    ("clock stepping backwards mints nothing", True, _t_clock_goes_backwards),
    ("cost above capacity", True, _t_cost_above_capacity),
    ("constructor and cost validation", True, _t_invalid_args),
    ("retry_after is exact and read-only", True, _t_retry_after),
    ("purge_idle reclaims full buckets", True, _t_purge_idle),
    ("sustained rate bound", True, _t_sustained_rate_bound),
    ("60k calls perf", True, _t_perf),
]
`
  },
  {
    id: 'py_double_entry_ledger',
    title: 'Multi-Currency Atomic Transfers (GBP · USD · EUR)',
    wingId: 'wing_1_vault',
    gateId: 'gate_2_vault',
    bonus: false,
    companyFlavor: 'Triple Point · Stripe Core',
    loopRound: 'Round 2 · Ledger / concurrency deep-dive',
    difficulty: 'Hard',
    estimatedMinutes: 35,
    targetComplexity: 'O(L log L) per transfer for L touched accounts (L <= 4); O(1) idempotency lookup; trial balance O(A)',
    storyContext: "17:58 on a Friday. 40,000 simultaneous Triple Point P2P transfers land, half of them mirror pairs (alice to bob while bob sends to alice) and a third cross currencies. Last month a circular lock wait took the ledger down and an FX rounding bug left the GBP books 3p out. Rebuild the transfer core so it is atomic, idempotent, deadlock-free and exactly zero-sum in every currency.",
    description: "Implement Ledger. Money is an int in minor units (pence/cents). Accounts have one currency from GBP/USD/EUR; open_account() sets it. The ledger pre-creates house accounts EXTERNAL:<CCY> (funding source) and FX:<CCY> (FX liquidity), both overdraft-allowed. transfer(key, from_id, to_id, amount, fx_rate_micro=None): amount is in the SOURCE currency. Same-currency: two legs. Cross-currency: fx_rate_micro (integer, millionths of destination per source; 1.268350 -> 1_268_350) is required and credited = (amount * rate + 500_000) // 1_000_000 (round half up, never zero); post FOUR legs (from -amount, FX:src +amount, FX:dst -credited, to +credited) so every currency stays zero-sum. Lock every touched account in sorted order, appending (key, account_id) to ledger.lock_log per lock, BEFORE checking funds: this models SELECT ... FOR UPDATE ORDER BY id and is what prevents circular waits for A->B vs B->A. Non-overdraft accounts can never go negative and a failed transfer changes nothing and is not recorded. Idempotency: same key + identical request returns the stored receipt with replayed=True (no locks, no effect); same key + different request raises IdempotencyConflict (HTTP 409). Floats/bools raise TypeError.",
    examples: [
      {
        input: 'led = Ledger(); led.open_account("alice","GBP"); led.open_account("bob","USD")\nled.deposit("d1","alice",10000)\nled.transfer("fx1","alice","bob",10000, fx_rate_micro=1_268_350)',
        output: '{"debited": 10000, "credited": 12684, "from_currency": "GBP", "to_currency": "USD", "replayed": False, ...}',
        explanation: '10000p x 1.268350 = 12683.5c, rounded half up to 12684c. Legs: alice GBP -10000, FX:GBP +10000, FX:USD -12684, bob USD +12684. GBP and USD each sum to zero.'
      },
      {
        input: 'led.transfer("fx1","alice","bob",10000, fx_rate_micro=1_268_350)   # retry, same key',
        output: '{"replayed": True, ...same receipt...}',
        explanation: 'Identical key and body: the stored receipt is replayed. No locks are taken and no balances move.'
      },
      {
        input: 'led.transfer("fx1","alice","bob",9999, fx_rate_micro=1_268_350)   # same key, different amount',
        output: 'raises IdempotencyConflict (http_status == 409)',
        explanation: 'A reused key with a different payload is a client bug: refuse with 409, never execute a second transfer.'
      }
    ],
    hints: [
      'Model a transfer as a list of legs, then collapse them into a per-account net delta. Every currency must sum to zero by construction: cross-currency transfers route through the FX:<CCY> house accounts.',
      'Order of operations matters: validate types and amount, look up the idempotency key (compare a fingerprint of from/to/amount/rate), resolve accounts and currencies, compute legs, lock sorted(net) while logging each lock, check funds, apply, then record the receipt.',
      'Round once with integer maths: (amount * rate + 500_000) // 1_000_000. Never use float. A failed transfer must be fully invisible: nothing applied and the key not stored, so a retry after funding succeeds.'
    ],
    interviewFollowUps: [
      'Be ready to defend why floats fail in FX (0.1 is not representable, errors multiply across conversions, drift breaks reconciliation) and how sorted lock ordering prevents circular deadlocks (a total order on resources removes cycles in the wait-for graph).',
      'Triple Point follow-up: how would this map to PostgreSQL? INSERT the idempotency row with a UNIQUE key in the same transaction, SELECT ... FOR UPDATE rows ORDER BY id, and retry once on 40P01. Why must the lock order include the FX house rows?',
      'Hot-account problem: the FX house row is locked by every cross-currency transfer. How do you shard it (per-currency-pair, per-shard sub-accounts summed on read)?'
    ],
    starterCode: String.raw`from typing import Dict, List, Optional, Tuple

SUPPORTED_CURRENCIES = ("GBP", "USD", "EUR")  # all use 2 minor-unit digits


class LedgerError(Exception):
    http_status = 400


class UnknownAccount(LedgerError):
    http_status = 404


class InsufficientFunds(LedgerError):
    http_status = 422


class IdempotencyConflict(LedgerError):
    http_status = 409


class CurrencyMismatch(LedgerError):
    http_status = 400


class Ledger:
    """Atomic, idempotent, multi-currency double-entry ledger (integer minor units).

    House accounts "EXTERNAL:<CCY>" and "FX:<CCY>" exist for every supported
    currency and may go negative. Customer accounts may not unless opened with
    allow_negative=True.

    lock_log is a list of (idempotency_key, account_id) appended in lock
    acquisition order: it stands in for SELECT ... FOR UPDATE and must always be
    ascending by account_id within one transfer.
    """

    def __init__(self) -> None:
        self.lock_log: List[Tuple[str, str]] = []
        raise NotImplementedError

    def open_account(self, account_id: str, currency: str, allow_negative: bool = False) -> None:
        """ValueError on duplicate id, unsupported currency, or reserved ids
        starting with "EXTERNAL:" / "FX:"."""
        raise NotImplementedError

    def balance(self, account_id: str) -> int:
        """Minor units. UnknownAccount if the account does not exist."""
        raise NotImplementedError

    def trial_balance(self) -> Dict[str, int]:
        """Sum of all account balances per currency. Must always be 0 for each."""
        raise NotImplementedError

    def deposit(self, key: str, account_id: str, amount: int) -> dict:
        """Fund an account from EXTERNAL:<its currency>. Idempotent via key."""
        raise NotImplementedError

    def transfer(self, key: str, from_id: str, to_id: str, amount: int,
                 fx_rate_micro: Optional[int] = None) -> dict:
        """Move 'amount' (source-currency minor units) from from_id to to_id.

        Returns a receipt dict: {"key", "from", "to", "debited", "credited",
        "from_currency", "to_currency", "replayed"}.

        Errors: TypeError (non-int amount/rate, bool), ValueError (amount <= 0,
        from_id == to_id, conversion rounds to 0), UnknownAccount,
        CurrencyMismatch (rate missing for cross-currency or given for
        same-currency), InsufficientFunds, IdempotencyConflict.
        """
        raise NotImplementedError
`,
    referenceSolution: String.raw`from typing import Dict, List, Optional, Tuple

SUPPORTED_CURRENCIES = ("GBP", "USD", "EUR")


class LedgerError(Exception):
    http_status = 400


class UnknownAccount(LedgerError):
    http_status = 404


class InsufficientFunds(LedgerError):
    http_status = 422


class IdempotencyConflict(LedgerError):
    http_status = 409


class CurrencyMismatch(LedgerError):
    http_status = 400


class Ledger:
    def __init__(self) -> None:
        self.lock_log: List[Tuple[str, str]] = []
        self._balance: Dict[str, int] = {}
        self._currency: Dict[str, str] = {}
        self._overdraft: Dict[str, bool] = {}
        self._receipts: Dict[str, Tuple[tuple, dict]] = {}
        for ccy in SUPPORTED_CURRENCIES:
            for prefix in ("EXTERNAL:", "FX:"):
                self._add(prefix + ccy, ccy, True)

    def _add(self, account_id: str, currency: str, overdraft: bool) -> None:
        self._balance[account_id] = 0
        self._currency[account_id] = currency
        self._overdraft[account_id] = overdraft

    def open_account(self, account_id: str, currency: str, allow_negative: bool = False) -> None:
        if not isinstance(account_id, str) or not account_id:
            raise ValueError("account_id must be a non-empty string")
        if account_id.startswith(("EXTERNAL:", "FX:")):
            raise ValueError("reserved account id")
        if currency not in SUPPORTED_CURRENCIES:
            raise ValueError("unsupported currency")
        if account_id in self._balance:
            raise ValueError("account already exists")
        self._add(account_id, currency, bool(allow_negative))

    def balance(self, account_id: str) -> int:
        if account_id not in self._balance:
            raise UnknownAccount(account_id)
        return self._balance[account_id]

    def trial_balance(self) -> Dict[str, int]:
        totals = {ccy: 0 for ccy in SUPPORTED_CURRENCIES}
        for account_id, value in self._balance.items():
            totals[self._currency[account_id]] += value
        return totals

    def deposit(self, key: str, account_id: str, amount: int) -> dict:
        if account_id not in self._currency:
            raise UnknownAccount(account_id)
        return self.transfer(key, "EXTERNAL:" + self._currency[account_id], account_id, amount)

    def transfer(self, key: str, from_id: str, to_id: str, amount: int,
                 fx_rate_micro: Optional[int] = None) -> dict:
        if not isinstance(key, str) or not key:
            raise ValueError("idempotency key required")
        if not isinstance(amount, int) or isinstance(amount, bool):
            raise TypeError("amount must be an int of minor units")
        if fx_rate_micro is not None and (
            not isinstance(fx_rate_micro, int) or isinstance(fx_rate_micro, bool)
        ):
            raise TypeError("fx_rate_micro must be an int")
        if amount <= 0:
            raise ValueError("amount must be positive")
        if from_id == to_id:
            raise ValueError("cannot transfer to the same account")

        fingerprint = (from_id, to_id, amount, fx_rate_micro)
        prior = self._receipts.get(key)
        if prior is not None:
            if prior[0] != fingerprint:
                raise IdempotencyConflict(key)
            return dict(prior[1], replayed=True)

        for account_id in (from_id, to_id):
            if account_id not in self._balance:
                raise UnknownAccount(account_id)
        src, dst = self._currency[from_id], self._currency[to_id]
        if src == dst:
            if fx_rate_micro is not None:
                raise CurrencyMismatch("fx rate given for a same-currency transfer")
            credited = amount
            legs = [(from_id, -amount), (to_id, amount)]
        else:
            if fx_rate_micro is None or fx_rate_micro <= 0:
                raise CurrencyMismatch("fx_rate_micro required for cross-currency transfer")
            credited = (amount * fx_rate_micro + 500_000) // 1_000_000
            if credited <= 0:
                raise ValueError("amount too small to convert")
            legs = [(from_id, -amount), ("FX:" + src, amount),
                    ("FX:" + dst, -credited), (to_id, credited)]

        net: Dict[str, int] = {}
        for account_id, delta in legs:
            net[account_id] = net.get(account_id, 0) + delta
        order = sorted(net)
        for account_id in order:
            self.lock_log.append((key, account_id))
        for account_id in order:
            if (net[account_id] < 0 and not self._overdraft[account_id]
                    and self._balance[account_id] + net[account_id] < 0):
                raise InsufficientFunds(account_id)
        for account_id in order:
            self._balance[account_id] += net[account_id]

        receipt = {
            "key": key, "from": from_id, "to": to_id,
            "debited": amount, "credited": credited,
            "from_currency": src, "to_currency": dst, "replayed": False,
        }
        self._receipts[key] = (fingerprint, receipt)
        return dict(receipt)
`,
    testSuitePy: String.raw`import time

RATES = {
    ("GBP", "USD"): 1_268_350, ("USD", "GBP"): 788_000,
    ("GBP", "EUR"): 1_170_000, ("EUR", "GBP"): 854_000,
    ("USD", "EUR"): 922_000, ("EUR", "USD"): 1_084_000,
}
ZERO = {"GBP": 0, "USD": 0, "EUR": 0}


def _raises(exc, fn):
    try:
        fn()
    except exc as e:
        return e
    except Exception as e:
        raise AssertionError("expected %s, got %s" % (exc.__name__, type(e).__name__))
    raise AssertionError("expected %s" % exc.__name__)


def _mk():
    led = Ledger()
    led.open_account("alice", "GBP")
    led.open_account("bob", "USD")
    led.open_account("carol", "GBP")
    return led


def _groups(led):
    groups = []
    for key, acct in led.lock_log:
        if groups and groups[-1][0] == key:
            groups[-1][1].append(acct)
        else:
            groups.append((key, [acct]))
    return groups


def _t_same_currency_transfer():
    led = _mk()
    r = led.deposit("d1", "alice", 10000)
    assert r["debited"] == 10000 and r["credited"] == 10000 and r["replayed"] is False
    led.transfer("t1", "alice", "carol", 2500)
    assert led.balance("alice") == 7500 and led.balance("carol") == 2500
    assert led.balance("EXTERNAL:GBP") == -10000
    assert led.trial_balance() == ZERO


def _t_fx_conversion_legs():
    led = _mk()
    led.deposit("d1", "alice", 10000)
    r = led.transfer("fx1", "alice", "bob", 10000, fx_rate_micro=1_268_350)
    assert r["credited"] == 12684 and r["from_currency"] == "GBP" and r["to_currency"] == "USD"
    assert led.balance("alice") == 0 and led.balance("bob") == 12684
    assert led.balance("FX:GBP") == 10000 and led.balance("FX:USD") == -12684
    assert led.trial_balance() == ZERO


def _t_insufficient_funds_is_atomic():
    led = _mk()
    led.deposit("d1", "alice", 5000)
    e = _raises(InsufficientFunds, lambda: led.transfer("big", "alice", "bob", 6000, fx_rate_micro=1_268_350))
    assert e.http_status == 422
    assert led.balance("alice") == 5000 and led.balance("bob") == 0
    assert led.balance("FX:GBP") == 0 and led.balance("FX:USD") == 0
    led.deposit("d2", "alice", 1000)
    r = led.transfer("big", "alice", "bob", 6000, fx_rate_micro=1_268_350)
    assert r["replayed"] is False and led.balance("bob") == 7610


def _t_idempotent_replay():
    led = _mk()
    led.deposit("d1", "alice", 10000)
    first = led.transfer("k1", "alice", "bob", 4000, fx_rate_micro=1_268_350)
    locks_before = len(led.lock_log)
    again = led.transfer("k1", "alice", "bob", 4000, fx_rate_micro=1_268_350)
    assert again["replayed"] is True and again["credited"] == first["credited"]
    assert led.balance("alice") == 6000 and led.balance("bob") == first["credited"]
    assert len(led.lock_log) == locks_before


def _t_conflict_is_409():
    led = _mk()
    led.deposit("d1", "alice", 10000)
    led.transfer("k1", "alice", "carol", 1000)
    for args in (("alice", "carol", 1001), ("alice", "bob", 1000), ("carol", "alice", 1000)):
        rate = 1_268_350 if args[1] == "bob" else None
        e = _raises(IdempotencyConflict, lambda a=args, r=rate: led.transfer("k1", *a, fx_rate_micro=r))
        assert e.http_status == 409
    assert led.balance("alice") == 9000 and led.balance("carol") == 1000


def _t_canonical_lock_order():
    led = _mk()
    led.deposit("d1", "alice", 100000)
    led.deposit("d2", "carol", 100000)
    for i in range(50):
        led.transfer("ac%d" % i, "alice", "carol", 10)
        led.transfer("ca%d" % i, "carol", "alice", 10)
    led.transfer("fx", "carol", "bob", 500, fx_rate_micro=1_268_350)
    for key, accts in _groups(led):
        assert accts == sorted(set(accts)), (key, accts)
    groups = dict(_groups(led))
    assert groups["ac0"] == ["alice", "carol"] and groups["ca0"] == ["alice", "carol"]
    assert groups["fx"] == sorted(["carol", "bob", "FX:GBP", "FX:USD"])


def _t_rounding_half_up_and_dust():
    led = _mk()
    led.deposit("d1", "alice", 100)
    assert led.transfer("r1", "alice", "bob", 1, fx_rate_micro=1_500_000)["credited"] == 2
    assert led.transfer("r2", "alice", "bob", 1, fx_rate_micro=1_499_999)["credited"] == 1
    assert led.transfer("r3", "alice", "bob", 5, fx_rate_micro=1_268_350)["credited"] == 6
    _raises(ValueError, lambda: led.transfer("r4", "alice", "bob", 4, fx_rate_micro=100_000))
    assert led.balance("alice") == 93
    assert led.trial_balance() == ZERO


def _t_validation_and_errors():
    led = _mk()
    led.deposit("d1", "alice", 1000)
    n = len(led.lock_log)
    e = _raises(UnknownAccount, lambda: led.transfer("u1", "alice", "ghost", 10))
    assert e.http_status == 404
    _raises(CurrencyMismatch, lambda: led.transfer("m1", "alice", "bob", 10))
    _raises(CurrencyMismatch, lambda: led.transfer("m2", "alice", "carol", 10, fx_rate_micro=1_000_000))
    _raises(ValueError, lambda: led.transfer("s1", "alice", "alice", 10))
    _raises(ValueError, lambda: led.transfer("z1", "alice", "carol", 0))
    _raises(ValueError, lambda: led.transfer("z2", "alice", "carol", -5))
    assert len(led.lock_log) == n and led.balance("alice") == 1000
    led.open_account("ghost", "GBP")
    assert led.transfer("u1", "alice", "ghost", 10)["replayed"] is False


def _t_rejects_floats_and_bools():
    led = _mk()
    led.deposit("d1", "alice", 1000)
    _raises(TypeError, lambda: led.transfer("f1", "alice", "carol", 10.5))
    _raises(TypeError, lambda: led.transfer("f2", "alice", "carol", True))
    _raises(TypeError, lambda: led.transfer("f3", "alice", "bob", 100, fx_rate_micro=1.26835))
    assert led.balance("alice") == 1000 and led.trial_balance() == ZERO


def _t_open_account_rules():
    led = _mk()
    _raises(ValueError, lambda: led.open_account("alice", "GBP"))
    _raises(ValueError, lambda: led.open_account("x", "JPY"))
    _raises(ValueError, lambda: led.open_account("FX:GBP", "GBP"))
    _raises(ValueError, lambda: led.open_account("EXTERNAL:USD", "USD"))
    _raises(UnknownAccount, lambda: led.balance("nobody"))
    led.open_account("od", "EUR", allow_negative=True)
    led.transfer("o1", "od", "alice", 100, fx_rate_micro=854_000)
    assert led.balance("od") == -100 and led.balance("alice") == 85
    assert led.trial_balance() == ZERO


def _t_deposit_is_idempotent():
    led = _mk()
    led.deposit("d1", "alice", 700)
    assert led.deposit("d1", "alice", 700)["replayed"] is True
    assert led.balance("alice") == 700
    _raises(IdempotencyConflict, lambda: led.deposit("d1", "alice", 701))


def _t_property_zero_sum_under_random_load():
    led = Ledger()
    names = ["a1", "a2", "b1", "b2", "c1", "c2"]
    ccy = {"a": "GBP", "b": "USD", "c": "EUR"}
    for n in names:
        led.open_account(n, ccy[n[0]])
        led.deposit("dep-" + n, n, 200000)
    x = 2024
    done = 0
    for i in range(3000):
        x = (x * 1103515245 + 12345) & 0x7FFFFFFF
        src = names[(x >> 8) % 6]
        dst = names[(x >> 16) % 6]
        if src == dst:
            continue
        amt = 1 + (x >> 4) % 3000
        rate = None if src[0] == dst[0] else RATES[(ccy[src[0]], ccy[dst[0]])]
        try:
            led.transfer("tx%d" % i, src, dst, amt, fx_rate_micro=rate)
            done += 1
        except InsufficientFunds:
            pass
        assert led.trial_balance() == ZERO
    assert done > 1000
    assert all(led.balance(n) >= 0 for n in names)
    for key, accts in _groups(led):
        assert accts == sorted(set(accts))


def _t_perf_20k_transfers():
    led = Ledger()
    for i in range(100):
        led.open_account("g%d" % i, "GBP")
        led.open_account("u%d" % i, "USD")
        led.deposit("dg%d" % i, "g%d" % i, 10**9)
        led.deposit("du%d" % i, "u%d" % i, 10**9)
    start = time.perf_counter()
    for i in range(20000):
        a = "g%d" % (i % 100)
        b = "u%d" % ((i * 7) % 100)
        if i % 2:
            led.transfer("p%d" % i, a, b, 100 + i % 50, fx_rate_micro=1_268_350)
        else:
            led.transfer("p%d" % i, b, a, 100 + i % 50, fx_rate_micro=788_000)
    assert time.perf_counter() - start < 3.0
    assert led.trial_balance() == ZERO


TESTS = [
    ("same-currency transfer", False, _t_same_currency_transfer),
    ("GBP to USD uses four zero-sum legs", False, _t_fx_conversion_legs),
    ("insufficient funds is atomic and retryable", False, _t_insufficient_funds_is_atomic),
    ("idempotent replay has no side effects", False, _t_idempotent_replay),
    ("same key, different body is 409", False, _t_conflict_is_409),
    ("sorted lock ordering for A->B and B->A", True, _t_canonical_lock_order),
    ("round half up, dust rejected", True, _t_rounding_half_up_and_dust),
    ("validation and error statuses", True, _t_validation_and_errors),
    ("floats and bools rejected", True, _t_rejects_floats_and_bools),
    ("account opening rules and overdraft", True, _t_open_account_rules),
    ("deposits are idempotent", True, _t_deposit_is_idempotent),
    ("zero-sum under random multi-currency load", True, _t_property_zero_sum_under_random_load),
    ("20k transfers perf", True, _t_perf_20k_transfers),
]
`
  },
  {
    id: 'py_order_book',
    title: 'Price-Time Priority Order Book',
    wingId: 'wing_2_pit',
    gateId: 'gate_3_airlock',
    bonus: false,
    companyFlavor: 'Triple Point Trading · Coinbase',
    loopRound: 'Round 2 · Trading-systems coding',
    difficulty: 'Hard',
    estimatedMinutes: 35,
    targetComplexity: 'add O(log L + k), match O(k), cancel O(1) amortised, best price O(1) amortised (L price levels, k fills)',
    storyContext: "09:30:00 US market open. The Triple Point Trading matching engine receives 300k order messages in the first second, a third of them cancels. Orders must trade strictly by price then arrival time, execute at the resting order's price, and never leave a crossed book.",
    description: "Implement OrderBook for one instrument. add_limit(order_id, side, price, qty, tif='GTC') matches against the opposite side while prices cross (a buy crosses asks <= price, a sell crosses bids >= price), best price first and FIFO within a price level, then rests the remainder if tif is GTC (IOC discards it). Fills are tuples (taker_id, maker_id, price, qty) executed at the MAKER's price. add_market(order_id, side, qty) is IOC with no limit. cancel(order_id) returns True if a live order was removed. best_bid()/best_ask() return (price, total_qty) or None. depth(side, levels=5) lists aggregated (price, qty) best-first. len(book) is the number of live resting orders. Duplicate live order ids, bad side/tif, non-positive or non-int qty/price raise ValueError.",
    examples: [
      {
        input: 'ob.add_limit("s1","sell",100,3); ob.add_limit("s2","sell",100,4)\nob.add_limit("b1","buy",100,5)',
        output: '[("b1","s1",100,3), ("b1","s2",100,2)]',
        explanation: 'Time priority: s1 arrived first at 100 so it fills fully before s2. s2 keeps 2 shares and best_ask() becomes (100, 2).'
      },
      {
        input: 'ob.add_limit("s1","sell",100,5)\nob.add_limit("b1","buy",105,5)',
        output: '[("b1","s1",100,5)]',
        explanation: 'The buyer was willing to pay 105 but the trade prints at the resting order price 100: price improvement goes to the aggressor.'
      },
      {
        input: 'ob.add_limit("s1","sell",100,3)\nob.add_limit("b1","buy",100,10,tif="IOC")',
        output: '[("b1","s1",100,3)]   # remainder 7 is discarded, best_bid() is None',
        explanation: 'IOC fills what it can immediately and never rests.'
      }
    ],
    hints: [
      'Per side keep: a heap of price levels (negate prices for the bid max-heap), a dict price -> deque of order records, and a dict price -> aggregated quantity. An order record is a small list [id, side, price, remaining, alive].',
      'Cancel in O(1) with lazy deletion: flip alive to False, subtract from the level quantity, and pop dead orders only when they reach the head of a level queue. Drop empty levels from the heap lazily in a _best_price() helper.',
      'Match loop: while qty remains and the best opposite price crosses the limit, fill against the head order of that level at the maker price, decrementing both sides and the level aggregate. Rest the remainder only for GTC. Check duplicate ids before matching.'
    ],
    interviewFollowUps: [
      'Triple Point Trading follow-up: why a heap of levels instead of a sorted list or tree? What would you use in production (array-indexed price ladder with intrusive FIFO lists)?',
      'How do you prevent self-trades, and how would you support modify-with-priority-loss versus modify-keeping-priority?',
      'Where does the sequencer sit, and how do you make this deterministic for replay (sequence numbers, no wall clock, no randomised iteration)?'
    ],
    starterCode: String.raw`from typing import List, Optional, Tuple

Fill = Tuple[str, str, int, int]  # (taker_id, maker_id, price, qty)


class OrderBook:
    """Single-instrument limit order book with price-time priority.

    Fills execute at the resting (maker) order's price. Prices and quantities
    are positive ints. Side is "buy" or "sell"; tif is "GTC" or "IOC".
    """

    def __init__(self) -> None:
        raise NotImplementedError

    def add_limit(self, order_id: str, side: str, price: int, qty: int, tif: str = "GTC") -> List[Fill]:
        """Match against the opposite side while prices cross, best price first
        and FIFO within a level, then rest any remainder if tif == "GTC".
        ValueError on duplicate live id, bad side/tif, or non-positive/non-int price/qty."""
        raise NotImplementedError

    def add_market(self, order_id: str, side: str, qty: int) -> List[Fill]:
        """Immediate-or-cancel order with no price limit. Never rests."""
        raise NotImplementedError

    def cancel(self, order_id: str) -> bool:
        """Remove a live resting order. True if removed, False if unknown/filled."""
        raise NotImplementedError

    def best_bid(self) -> Optional[Tuple[int, int]]:
        """(price, total_qty) of the best bid level, or None."""
        raise NotImplementedError

    def best_ask(self) -> Optional[Tuple[int, int]]:
        """(price, total_qty) of the best ask level, or None."""
        raise NotImplementedError

    def depth(self, side: str, levels: int = 5) -> List[Tuple[int, int]]:
        """Aggregated (price, qty) for the top 'levels' price levels, best first."""
        raise NotImplementedError

    def __len__(self) -> int:
        """Number of live resting orders."""
        raise NotImplementedError
`,
    referenceSolution: String.raw`import heapq
from collections import deque
from typing import Dict, List, Optional, Tuple

Fill = Tuple[str, str, int, int]


class OrderBook:
    def __init__(self) -> None:
        self._heaps: Dict[str, list] = {"buy": [], "sell": []}
        self._levels: Dict[str, dict] = {"buy": {}, "sell": {}}
        self._depth: Dict[str, Dict[int, int]] = {"buy": {}, "sell": {}}
        self._orders: Dict[str, list] = {}

    def _best_price(self, side: str) -> Optional[int]:
        heap = self._heaps[side]
        levels = self._levels[side]
        while heap:
            price = -heap[0] if side == "buy" else heap[0]
            queue = levels[price]
            while queue and not queue[0][4]:
                queue.popleft()
            if queue:
                return price
            heapq.heappop(heap)
            del levels[price]
        return None

    def _validate(self, order_id: str, side: str, qty: int, tif: str) -> None:
        if side not in ("buy", "sell"):
            raise ValueError("side must be buy or sell")
        if not isinstance(qty, int) or isinstance(qty, bool) or qty <= 0:
            raise ValueError("qty must be a positive int")
        if tif not in ("GTC", "IOC"):
            raise ValueError("tif must be GTC or IOC")
        if order_id in self._orders:
            raise ValueError("duplicate order id")

    def _reduce_depth(self, side: str, price: int, amount: int) -> None:
        left = self._depth[side][price] - amount
        if left:
            self._depth[side][price] = left
        else:
            del self._depth[side][price]

    def _match(self, order_id: str, side: str, limit: Optional[int], qty: int):
        opposite = "sell" if side == "buy" else "buy"
        fills: List[Fill] = []
        while qty > 0:
            best = self._best_price(opposite)
            if best is None:
                break
            if limit is not None and (
                (side == "buy" and best > limit) or (side == "sell" and best < limit)
            ):
                break
            queue = self._levels[opposite][best]
            maker = queue[0]
            take = min(qty, maker[3])
            maker[3] -= take
            qty -= take
            self._reduce_depth(opposite, best, take)
            fills.append((order_id, maker[0], best, take))
            if maker[3] == 0:
                queue.popleft()
                maker[4] = False
                del self._orders[maker[0]]
        return fills, qty

    def _rest(self, order_id: str, side: str, price: int, qty: int) -> None:
        record = [order_id, side, price, qty, True]
        levels = self._levels[side]
        if price not in levels:
            levels[price] = deque()
            heapq.heappush(self._heaps[side], -price if side == "buy" else price)
        levels[price].append(record)
        self._depth[side][price] = self._depth[side].get(price, 0) + qty
        self._orders[order_id] = record

    def add_limit(self, order_id: str, side: str, price: int, qty: int, tif: str = "GTC") -> List[Fill]:
        if not isinstance(price, int) or isinstance(price, bool) or price <= 0:
            raise ValueError("price must be a positive int")
        self._validate(order_id, side, qty, tif)
        fills, left = self._match(order_id, side, price, qty)
        if left > 0 and tif == "GTC":
            self._rest(order_id, side, price, left)
        return fills

    def add_market(self, order_id: str, side: str, qty: int) -> List[Fill]:
        self._validate(order_id, side, qty, "IOC")
        fills, _ = self._match(order_id, side, None, qty)
        return fills

    def cancel(self, order_id: str) -> bool:
        record = self._orders.pop(order_id, None)
        if record is None:
            return False
        record[4] = False
        self._reduce_depth(record[1], record[2], record[3])
        return True

    def _top(self, side: str) -> Optional[Tuple[int, int]]:
        price = self._best_price(side)
        return None if price is None else (price, self._depth[side][price])

    def best_bid(self) -> Optional[Tuple[int, int]]:
        return self._top("buy")

    def best_ask(self) -> Optional[Tuple[int, int]]:
        return self._top("sell")

    def depth(self, side: str, levels: int = 5) -> List[Tuple[int, int]]:
        if side not in ("buy", "sell"):
            raise ValueError("side must be buy or sell")
        prices = sorted(self._depth[side], reverse=(side == "buy"))
        return [(p, self._depth[side][p]) for p in prices[:levels]]

    def __len__(self) -> int:
        return len(self._orders)
`,
    testSuitePy: String.raw`import time


def _raises(exc, fn):
    try:
        fn()
    except exc as e:
        return e
    except Exception as e:
        raise AssertionError("expected %s, got %s" % (exc.__name__, type(e).__name__))
    raise AssertionError("expected %s" % exc.__name__)


def _t_rest_and_top_of_book():
    ob = OrderBook()
    assert ob.add_limit("b1", "buy", 100, 10) == []
    assert ob.add_limit("b2", "buy", 101, 5) == []
    assert ob.add_limit("s1", "sell", 105, 7) == []
    assert ob.best_bid() == (101, 5) and ob.best_ask() == (105, 7)
    assert ob.depth("buy", 5) == [(101, 5), (100, 10)]


def _t_full_cross():
    ob = OrderBook()
    ob.add_limit("s1", "sell", 100, 10)
    assert ob.add_limit("b1", "buy", 100, 10) == [("b1", "s1", 100, 10)]
    assert ob.best_ask() is None and ob.best_bid() is None and len(ob) == 0


def _t_trade_at_maker_price():
    ob = OrderBook()
    ob.add_limit("s1", "sell", 100, 5)
    assert ob.add_limit("b1", "buy", 105, 5) == [("b1", "s1", 100, 5)]


def _t_time_priority():
    ob = OrderBook()
    ob.add_limit("s1", "sell", 100, 3)
    ob.add_limit("s2", "sell", 100, 4)
    assert ob.add_limit("b1", "buy", 100, 5) == [("b1", "s1", 100, 3), ("b1", "s2", 100, 2)]
    assert ob.best_ask() == (100, 2)


def _t_price_priority_across_levels():
    ob = OrderBook()
    ob.add_limit("s1", "sell", 101, 2)
    ob.add_limit("s2", "sell", 100, 2)
    ob.add_limit("s3", "sell", 102, 2)
    fills = ob.add_limit("b1", "buy", 102, 5)
    assert fills == [("b1", "s2", 100, 2), ("b1", "s1", 101, 2), ("b1", "s3", 102, 1)]
    assert ob.best_ask() == (102, 1)


def _t_partial_fill_rests_remainder():
    ob = OrderBook()
    ob.add_limit("s1", "sell", 100, 3)
    assert ob.add_limit("b1", "buy", 100, 10) == [("b1", "s1", 100, 3)]
    assert ob.best_bid() == (100, 7) and ob.best_ask() is None


def _t_no_cross_when_prices_do_not_overlap():
    ob = OrderBook()
    ob.add_limit("s1", "sell", 100, 5)
    assert ob.add_limit("b1", "buy", 99, 5) == []
    assert ob.best_bid() == (99, 5) and ob.best_ask() == (100, 5)


def _t_ioc_never_rests():
    ob = OrderBook()
    ob.add_limit("s1", "sell", 100, 3)
    assert ob.add_limit("b1", "buy", 100, 10, tif="IOC") == [("b1", "s1", 100, 3)]
    assert ob.best_bid() is None and len(ob) == 0
    assert ob.add_limit("b2", "buy", 99, 5, tif="IOC") == [] and len(ob) == 0


def _t_market_orders():
    ob = OrderBook()
    ob.add_limit("a1", "sell", 100, 2)
    ob.add_limit("a2", "sell", 101, 2)
    assert ob.add_market("m1", "buy", 3) == [("m1", "a1", 100, 2), ("m1", "a2", 101, 1)]
    assert ob.best_ask() == (101, 1)
    assert ob.add_market("m2", "buy", 50) == [("m2", "a2", 101, 1)]
    assert ob.add_market("m3", "buy", 5) == [] and len(ob) == 0


def _t_cancel():
    ob = OrderBook()
    ob.add_limit("b1", "buy", 100, 5)
    ob.add_limit("b2", "buy", 100, 5)
    assert ob.cancel("b1") is True and ob.cancel("b1") is False and ob.cancel("nope") is False
    assert ob.best_bid() == (100, 5)
    assert ob.add_limit("s1", "sell", 100, 5) == [("s1", "b2", 100, 5)]
    assert ob.best_bid() is None


def _t_sell_side_aggressor():
    ob = OrderBook()
    ob.add_limit("b1", "buy", 99, 4)
    ob.add_limit("b2", "buy", 100, 4)
    ob.add_limit("b3", "buy", 98, 4)
    assert ob.add_limit("s1", "sell", 99, 6) == [("s1", "b2", 100, 4), ("s1", "b1", 99, 2)]
    assert ob.best_bid() == (99, 2) and ob.best_ask() is None


def _t_depth_aggregates_levels():
    ob = OrderBook()
    ob.add_limit("a", "sell", 101, 2)
    ob.add_limit("b", "sell", 101, 3)
    ob.add_limit("c", "sell", 103, 4)
    ob.add_limit("d", "sell", 102, 1)
    assert ob.depth("sell", 2) == [(101, 5), (102, 1)]
    ob.cancel("a")
    ob.add_limit("t", "buy", 101, 1)
    assert ob.depth("sell", 10) == [(101, 2), (102, 1), (103, 4)]


def _t_duplicate_ids_and_reuse():
    ob = OrderBook()
    ob.add_limit("x", "buy", 100, 5)
    _raises(ValueError, lambda: ob.add_limit("x", "sell", 120, 1))
    assert ob.cancel("x") is True
    ob.add_limit("x", "buy", 100, 2)
    assert ob.add_limit("s", "sell", 100, 5) == [("s", "x", 100, 2)]
    assert ob.best_ask() == (100, 3)


def _t_validation():
    ob = OrderBook()
    for args in (("o", "hold", 100, 1), ("o", "buy", 100, 0), ("o", "buy", 100, -3),
                 ("o", "buy", 0, 1), ("o", "buy", 100, 1.5)):
        _raises(ValueError, lambda a=args: ob.add_limit(*a))
    _raises(ValueError, lambda: ob.add_limit("o", "buy", 100, 1, tif="FOK"))
    _raises(ValueError, lambda: ob.add_market("m", "buy", 0))
    assert len(ob) == 0


def _t_conservation_and_no_crossed_book():
    ob = OrderBook()
    x = 31337
    submitted = 0
    filled = 0
    for i in range(2000):
        x = (x * 1103515245 + 12345) & 0x7FFFFFFF
        side = "buy" if (x >> 9) & 1 else "sell"
        price = 90 + (x >> 12) % 21
        qty = 1 + (x >> 20) % 9
        submitted += qty
        filled += sum(f[3] for f in ob.add_limit("o%d" % i, side, price, qty))
        bb, ba = ob.best_bid(), ob.best_ask()
        assert bb is None or ba is None or bb[0] < ba[0]
    resting = sum(q for _, q in ob.depth("buy", 10**6)) + sum(q for _, q in ob.depth("sell", 10**6))
    assert resting + 2 * filled == submitted


def _t_perf_30k_orders_with_cancels():
    ob = OrderBook()
    x = 7
    start = time.perf_counter()
    filled = 0
    for i in range(30000):
        x = (x * 1103515245 + 12345) & 0x7FFFFFFF
        side = "buy" if (x >> 8) & 1 else "sell"
        price = 95 + (x >> 12) % 11
        qty = 1 + (x >> 20) % 9
        for f in ob.add_limit("o%d" % i, side, price, qty):
            assert f[3] > 0
            filled += f[3]
        if i % 7 == 0 and i > 0:
            ob.cancel("o%d" % (i // 2))
        if i % 500 == 0:
            bb, ba = ob.best_bid(), ob.best_ask()
            assert bb is None or ba is None or bb[0] < ba[0]
    assert time.perf_counter() - start < 4.0
    bb, ba = ob.best_bid(), ob.best_ask()
    assert bb is None or ba is None or bb[0] < ba[0]
    assert filled > 0


TESTS = [
    ("rest and top of book", False, _t_rest_and_top_of_book),
    ("full cross empties the book", False, _t_full_cross),
    ("trade prints at maker price", False, _t_trade_at_maker_price),
    ("time priority within a level", False, _t_time_priority),
    ("price priority across levels", False, _t_price_priority_across_levels),
    ("partial fill rests remainder", True, _t_partial_fill_rests_remainder),
    ("no cross when prices do not overlap", True, _t_no_cross_when_prices_do_not_overlap),
    ("IOC never rests", True, _t_ioc_never_rests),
    ("market orders", True, _t_market_orders),
    ("cancel removes from priority", True, _t_cancel),
    ("sell-side aggressor", True, _t_sell_side_aggressor),
    ("depth aggregation", True, _t_depth_aggregates_levels),
    ("duplicate ids and safe id reuse", True, _t_duplicate_ids_and_reuse),
    ("input validation", True, _t_validation),
    ("quantity conservation, never crossed", True, _t_conservation_and_no_crossed_book),
    ("30k orders with cancels perf", True, _t_perf_30k_orders_with_cancels),
]
`
  },
  {
    id: 'py_fraud_ring',
    title: 'Fraud Ring Detection (Union-Find + Hub Guard)',
    wingId: 'wing_3_spire',
    gateId: 'gate_4_penthouse',
    bonus: false,
    companyFlavor: 'Triple Point Risk · Plaid Signal',
    loopRound: 'Round 3 · Risk & graph problem',
    difficulty: 'Hard',
    estimatedMinutes: 30,
    targetComplexity: 'O(N * alpha(N)) for N links with union-by-size + path compression; iterative, no recursion',
    storyContext: "A mule network opens 400 Triple Point accounts that share devices, card fingerprints and payout IBANs in overlapping chains. Risk wants rings of 3+ accounts flagged within seconds. Last quarter a naive graph job merged 90,000 genuine customers into one mega-ring because they all used the same airport Wi-Fi IP.",
    description: "Implement find_fraud_rings(links, min_size=3, hub_limit=50). links is an iterable of (account_id, identifier) pairs such as ('acct_17', 'device:9f2c'). Two accounts are connected if they share at least one identifier, transitively. Any identifier linked to MORE than hub_limit distinct accounts is a hub (corporate NAT, public Wi-Fi) and must be ignored when connecting accounts. Return the connected components that contain at least min_size accounts: each ring is a sorted list of account ids, and the rings are ordered by size descending then by first account ascending. Accounts that appear only via hubs are singleton components (reported only if min_size <= 1). Duplicate links are harmless. It must handle chains of 50,000+ accounts without recursion errors.",
    examples: [
      {
        input: 'find_fraud_rings([("A","dev:1"),("B","dev:1"),("B","card:9"),("C","card:9")])',
        output: '[["A", "B", "C"]]',
        explanation: 'A and B share dev:1, B and C share card:9: the ring is transitive, so all three are one component.'
      },
      {
        input: 'links = [("u%d" % i, "ip:airport") for i in range(60)]\nfind_fraud_rings(links, hub_limit=50)',
        output: '[]',
        explanation: 'ip:airport touches 60 accounts, more than hub_limit, so it is ignored. Every account is a singleton and no ring reaches min_size 3.'
      },
      {
        input: 'find_fraud_rings([("a","d1"),("b","d1")], min_size=2)',
        output: '[["a", "b"]]',
        explanation: 'With min_size lowered to 2 even a pair is reported.'
      }
    ],
    hints: [
      'Union-Find over account ids: parent and size dicts, create entries lazily. Group accounts per identifier first (identifier -> set of accounts) so you can measure each identifier degree before merging.',
      'Skip identifiers whose distinct account count is greater than hub_limit, then union every account of the remaining identifiers with the first one. Hub-only accounts still need to exist as nodes.',
      'Write find() iteratively with path compression (two loops) and union by size so a 50,000-account chain neither recurses deeply nor degrades. Finally group by root, filter by min_size and sort each ring and the list.'
    ],
    interviewFollowUps: [
      'Triple Point follow-up: why is recursion dangerous in find() for a long chain, and what do path compression and union-by-size each buy you (amortised inverse Ackermann)?',
      'How would you do this incrementally as new links stream in, and how do you handle ring split when a link is later found to be a false positive (Union-Find cannot delete: rebuild per window or use a dynamic-connectivity structure)?',
      'Beyond hub_limit: edge weights, identifier-type weighting (device vs IP), time windows, and why you would review rings by size and velocity before auto-blocking.'
    ],
    starterCode: String.raw`from typing import Iterable, List, Tuple


def find_fraud_rings(
    links: Iterable[Tuple[str, str]],
    min_size: int = 3,
    hub_limit: int = 50,
) -> List[List[str]]:
    """Group accounts that share identifiers (transitively) into rings.

    links: (account_id, identifier) pairs, e.g. ("acct_17", "device:9f2c").
    An identifier linked to MORE than hub_limit distinct accounts is a hub and
    must not connect anything. Return components with >= min_size accounts:
    each ring sorted ascending, rings ordered by size desc then first account.
    Accounts seen only via hubs are singleton components.
    Must be iterative (chains of 50,000+ accounts) and near-linear time.
    """
    raise NotImplementedError
`,
    referenceSolution: String.raw`from typing import Dict, Iterable, List, Set, Tuple


def find_fraud_rings(
    links: Iterable[Tuple[str, str]],
    min_size: int = 3,
    hub_limit: int = 50,
) -> List[List[str]]:
    parent: Dict[str, str] = {}
    size: Dict[str, int] = {}
    by_identifier: Dict[str, Set[str]] = {}

    def find(x: str) -> str:
        root = x
        while parent[root] != root:
            root = parent[root]
        while parent[x] != root:
            parent[x], x = root, parent[x]
        return root

    def union(a: str, b: str) -> None:
        ra, rb = find(a), find(b)
        if ra == rb:
            return
        if size[ra] < size[rb]:
            ra, rb = rb, ra
        parent[rb] = ra
        size[ra] += size[rb]

    for account, identifier in links:
        if account not in parent:
            parent[account] = account
            size[account] = 1
        by_identifier.setdefault(identifier, set()).add(account)

    for accounts in by_identifier.values():
        if len(accounts) > hub_limit:
            continue
        iterator = iter(accounts)
        first = next(iterator)
        for other in iterator:
            union(first, other)

    groups: Dict[str, List[str]] = {}
    for account in parent:
        groups.setdefault(find(account), []).append(account)

    rings = [sorted(members) for members in groups.values() if len(members) >= min_size]
    rings.sort(key=lambda ring: (-len(ring), ring[0]))
    return rings
`,
    testSuitePy: String.raw`import time


def _t_transitive_chain():
    links = [("A", "dev:1"), ("B", "dev:1"), ("B", "card:9"), ("C", "card:9")]
    assert find_fraud_rings(links) == [["A", "B", "C"]]


def _t_min_size_filter():
    links = [("A", "dev:1"), ("B", "dev:1")]
    assert find_fraud_rings(links) == []
    assert find_fraud_rings(links, min_size=2) == [["A", "B"]]


def _t_two_rings_sorted_by_size():
    links = [("z1", "d1"), ("z2", "d1"), ("z3", "d1"), ("z4", "d1"),
             ("a1", "d2"), ("a2", "d2"), ("a3", "d2"), ("lone", "d3")]
    assert find_fraud_rings(links) == [["z1", "z2", "z3", "z4"], ["a1", "a2", "a3"]]


def _t_tie_break_by_first_account():
    links = [("m1", "d1"), ("m2", "d1"), ("m3", "d1"), ("c1", "d2"), ("c2", "d2"), ("c3", "d2")]
    assert find_fraud_rings(links) == [["c1", "c2", "c3"], ["m1", "m2", "m3"]]


def _t_hub_identifier_ignored():
    links = [("u%d" % i, "ip:corp-nat") for i in range(60)]
    assert find_fraud_rings(links, hub_limit=50) == []
    rings = find_fraud_rings(links, hub_limit=100)
    assert len(rings) == 1 and len(rings[0]) == 60


def _t_hub_does_not_hide_real_ring():
    links = [("r1", "dev:x"), ("r2", "dev:x"), ("r3", "dev:x")]
    links += [("r%d" % i, "ip:cafe-wifi") for i in (1, 2, 3)]
    links += [("n%d" % i, "ip:cafe-wifi") for i in range(100)]
    assert find_fraud_rings(links, hub_limit=50) == [["r1", "r2", "r3"]]


def _t_hub_boundary_is_inclusive():
    links = [("a%d" % i, "d") for i in range(5)]
    assert len(find_fraud_rings(links, hub_limit=5)) == 1
    assert find_fraud_rings(links, hub_limit=4) == []


def _t_duplicates_empty_and_singletons():
    assert find_fraud_rings([]) == []
    links = [("a", "d1"), ("a", "d1"), ("b", "d1"), ("c", "d2")]
    assert find_fraud_rings(links, min_size=1) == [["a", "b"], ["c"]]
    assert find_fraud_rings(links, min_size=2) == [["a", "b"]]
    hub_only = [("h1", "hub"), ("h2", "hub"), ("x", "d")]
    assert find_fraud_rings(hub_only, min_size=1, hub_limit=1) == [["h1"], ["h2"], ["x"]]


def _t_order_independent():
    base = [("a%d" % (i % 40), "id%d" % (i % 13)) for i in range(200)]
    base += [("b%d" % i, "idb%d" % (i // 3)) for i in range(30)]
    expected = find_fraud_rings(base, min_size=2)
    shuffled = list(base)
    x = 17
    for i in range(len(shuffled) - 1, 0, -1):
        x = (x * 1103515245 + 12345) & 0x7FFFFFFF
        j = x % (i + 1)
        shuffled[i], shuffled[j] = shuffled[j], shuffled[i]
    assert find_fraud_rings(shuffled, min_size=2) == expected
    assert len(expected) >= 1


def _t_long_chain_no_recursion_error():
    n = 50000
    links = []
    for i in range(n):
        links.append(("a%d" % i, "id%d" % i))
        links.append(("a%d" % (i + 1), "id%d" % i))
    start = time.perf_counter()
    rings = find_fraud_rings(links)
    assert time.perf_counter() - start < 3.0
    assert len(rings) == 1 and len(rings[0]) == n + 1


def _t_many_small_rings_perf():
    links = []
    for g in range(20000):
        for k in range(3):
            links.append(("g%d_%d" % (g, k), "dev%d" % g))
    start = time.perf_counter()
    rings = find_fraud_rings(links)
    assert time.perf_counter() - start < 3.0
    assert len(rings) == 20000 and all(len(r) == 3 for r in rings)


TESTS = [
    ("transitive chain forms one ring", False, _t_transitive_chain),
    ("min_size filter", False, _t_min_size_filter),
    ("rings ordered by size", False, _t_two_rings_sorted_by_size),
    ("tie-break by first account", False, _t_tie_break_by_first_account),
    ("hub identifier is ignored", False, _t_hub_identifier_ignored),
    ("hub does not hide a real ring", True, _t_hub_does_not_hide_real_ring),
    ("hub_limit boundary is inclusive", True, _t_hub_boundary_is_inclusive),
    ("duplicates, empty input, singletons", True, _t_duplicates_empty_and_singletons),
    ("input order independence", True, _t_order_independent),
    ("50k-account chain, no recursion", True, _t_long_chain_no_recursion_error),
    ("20k small rings perf", True, _t_many_small_rings_perf),
]
`
  },
  {
    id: 'py_consistent_hash',
    title: 'Classic LLD: ServiceLoadBalancer (Registry + Weighted Consistent Routing)',
    wingId: 'wing_1_vault',
    gateId: null,
    bonus: true,
    companyFlavor: 'Triple Point · Classic LLD',
    loopRound: 'Round 1/2 · The classic LLD question',
    difficulty: 'Medium-Hard',
    estimatedMinutes: 30,
    targetComplexity: 'register O(1), remove O(1) via swap-with-last, round-robin O(1), random O(1), weighted O(N), consistent (HRW) O(N) with N <= cap',
    storyContext: "San Francisco, fog on the whiteboard round. The interviewer says: 'Design a load balancer. It registers backend instances (maximum ten), refuses duplicates, lets instances leave, and routes requests. Start with round-robin, then random, then weighted, then make it consistent so a customer sticks to one backend.' This is the most-reported low-level-design exercise; ship it cleanly with tests.",
    description: "Implement ServiceLoadBalancer(max_instances=10). register(instance_id, weight=1) adds a backend: DuplicateInstance if it is already registered, CapacityExceeded if the pool is full (duplicate check comes first), ValueError for an empty id, non-int or non-positive weight. remove(instance_id) returns True/False and must be O(1) (swap with the last element and fix the index map). route_round_robin() cycles fairly over live instances (registration order when nothing was removed). route_random(u) picks index int(u * n) for u in [0, 1). route_weighted(u) picks by cumulative weight using u in [0, 1). route_consistent(key) uses weighted rendezvous (HRW) hashing: for each instance score = weight / -ln(u_i) where u_i in (0,1) comes from md5(key|id); highest score wins (ties by id). Removing an instance must only move keys that were on it; adding one must only move keys onto it; traffic share must be proportional to weight. All routes raise NoInstanceAvailable on an empty pool. Also provide instances(), weight(id) (KeyError if unknown), __len__ and __contains__.",
    examples: [
      {
        input: 'lb = ServiceLoadBalancer(); [lb.register(x) for x in "abc"]\n[lb.route_round_robin() for _ in range(5)]',
        output: '["a", "b", "c", "a", "b"]',
        explanation: 'Round-robin walks the live instances in registration order and wraps around.'
      },
      {
        input: 'lb.register("a")   # already registered\nfor i in range(10): lb.register("n%d" % i)   # cap is 10',
        output: 'DuplicateInstance, then CapacityExceeded on the 8th new instance',
        explanation: 'Duplicate guard first (state untouched), then the hard capacity cap (3 already registered + 7 more = 10).'
      },
      {
        input: 'lb = ServiceLoadBalancer(); lb.register("a", 1); lb.register("b", 3)\n[lb.route_weighted(u) for u in (0.0, 0.24, 0.25, 0.9)]',
        output: '["a", "a", "b", "b"]',
        explanation: 'Weights 1:3 give cumulative bounds 1 and 4. target = u * 4 is below 1 for u < 0.25 (a) and otherwise lands in b.'
      }
    ],
    hints: [
      'Registry = list of ids + dict id -> index + dict id -> weight. register appends; remove swaps the victim with the last element, updates the moved id index, pops the tail. Both O(1).',
      'Round-robin keeps an integer cursor: cursor %= len, pick ids[cursor], cursor += 1. After a swap-remove the order shuffles but each static window of N calls still visits every instance exactly once.',
      'Weighted consistent routing without maintaining a ring: rendezvous hashing. u = ((h >> 12) + 0.5) / 2**52 is strictly inside (0,1) so -ln(u) > 0; score = weight / -ln(u). Break ties by instance id so registration order never matters.'
    ],
    interviewFollowUps: [
      'Be ready to defend this follow-up: what happens when register(), remove() and route() run on different threads? (Lock-free reads via copy-on-write snapshot, or one RW lock; never mutate the list while a router iterates it.)',
      "Why rendezvous (HRW) instead of a hash ring with virtual nodes? (No ring to rebuild, remove is O(1), weights are exact; the ring is O(log V) per lookup versus O(N) for HRW, so for N in the thousands use a ring with vnodes proportional to weight.)",
      'How would you add health checks and graceful draining without breaking consistent-hash stickiness, and what is your max-load / bounded-load strategy for a hot key?'
    ],
    starterCode: String.raw`from typing import List


class LoadBalancerError(Exception):
    pass


class DuplicateInstance(LoadBalancerError):
    pass


class CapacityExceeded(LoadBalancerError):
    pass


class NoInstanceAvailable(LoadBalancerError):
    pass


class ServiceLoadBalancer:
    """Registry of backend instances plus four routing strategies.

    register/remove must be O(1). Capacity is a hard cap (default 10).
    """

    def __init__(self, max_instances: int = 10) -> None:
        """ValueError unless max_instances is a positive int."""
        raise NotImplementedError

    def register(self, instance_id: str, weight: int = 1) -> None:
        """ValueError (empty id / non-int or non-positive weight), then
        DuplicateInstance if already registered, then CapacityExceeded if full."""
        raise NotImplementedError

    def remove(self, instance_id: str) -> bool:
        """True if removed, False if unknown. O(1): swap with the last element."""
        raise NotImplementedError

    def route_round_robin(self) -> str:
        """Fair cycle over live instances. NoInstanceAvailable if empty."""
        raise NotImplementedError

    def route_random(self, u: float) -> str:
        """Pick index int(u * n). u must be in [0, 1) else ValueError."""
        raise NotImplementedError

    def route_weighted(self, u: float) -> str:
        """Pick by cumulative weight for u in [0, 1) (registration order)."""
        raise NotImplementedError

    def route_consistent(self, key: str) -> str:
        """Weighted rendezvous hashing: stable per key, minimal disruption,
        share proportional to weight, independent of registration order."""
        raise NotImplementedError

    def instances(self) -> List[str]:
        raise NotImplementedError

    def weight(self, instance_id: str) -> int:
        """KeyError if unknown."""
        raise NotImplementedError

    def __len__(self) -> int:
        raise NotImplementedError

    def __contains__(self, instance_id: str) -> bool:
        raise NotImplementedError
`,
    referenceSolution: String.raw`import hashlib
import math
from typing import Dict, List


class LoadBalancerError(Exception):
    pass


class DuplicateInstance(LoadBalancerError):
    pass


class CapacityExceeded(LoadBalancerError):
    pass


class NoInstanceAvailable(LoadBalancerError):
    pass


def _hash64(text: str) -> int:
    return int.from_bytes(hashlib.md5(text.encode("utf-8")).digest()[:8], "big")


class ServiceLoadBalancer:
    def __init__(self, max_instances: int = 10) -> None:
        if not isinstance(max_instances, int) or isinstance(max_instances, bool) or max_instances <= 0:
            raise ValueError("max_instances must be a positive int")
        self.max_instances = max_instances
        self._ids: List[str] = []
        self._pos: Dict[str, int] = {}
        self._weights: Dict[str, int] = {}
        self._cursor = 0

    def register(self, instance_id: str, weight: int = 1) -> None:
        if not isinstance(instance_id, str) or not instance_id:
            raise ValueError("instance_id must be a non-empty string")
        if not isinstance(weight, int) or isinstance(weight, bool) or weight <= 0:
            raise ValueError("weight must be a positive int")
        if instance_id in self._pos:
            raise DuplicateInstance(instance_id)
        if len(self._ids) >= self.max_instances:
            raise CapacityExceeded("pool is full (%d)" % self.max_instances)
        self._pos[instance_id] = len(self._ids)
        self._ids.append(instance_id)
        self._weights[instance_id] = weight

    def remove(self, instance_id: str) -> bool:
        index = self._pos.pop(instance_id, None)
        if index is None:
            return False
        last = self._ids.pop()
        if index < len(self._ids):
            self._ids[index] = last
            self._pos[last] = index
        del self._weights[instance_id]
        return True

    def _require_instances(self) -> None:
        if not self._ids:
            raise NoInstanceAvailable("no instances registered")

    def route_round_robin(self) -> str:
        self._require_instances()
        self._cursor %= len(self._ids)
        chosen = self._ids[self._cursor]
        self._cursor += 1
        return chosen

    def route_random(self, u: float) -> str:
        self._require_instances()
        if not 0.0 <= u < 1.0:
            raise ValueError("u must be in [0, 1)")
        return self._ids[min(int(u * len(self._ids)), len(self._ids) - 1)]

    def route_weighted(self, u: float) -> str:
        self._require_instances()
        if not 0.0 <= u < 1.0:
            raise ValueError("u must be in [0, 1)")
        total = sum(self._weights[i] for i in self._ids)
        target = u * total
        running = 0
        for instance_id in self._ids:
            running += self._weights[instance_id]
            if target < running:
                return instance_id
        return self._ids[-1]

    def route_consistent(self, key: str) -> str:
        self._require_instances()
        best_id = None
        best_score = -1.0
        for instance_id in self._ids:
            h = _hash64(key + "|" + instance_id)
            u = ((h >> 12) + 0.5) / 4503599627370496.0
            score = self._weights[instance_id] / -math.log(u)
            if score > best_score or (score == best_score and instance_id > best_id):
                best_id, best_score = instance_id, score
        return best_id

    def instances(self) -> List[str]:
        return list(self._ids)

    def weight(self, instance_id: str) -> int:
        return self._weights[instance_id]

    def __len__(self) -> int:
        return len(self._ids)

    def __contains__(self, instance_id: str) -> bool:
        return instance_id in self._pos
`,
    testSuitePy: String.raw`import time


def _raises(exc, fn):
    try:
        fn()
    except exc as e:
        return e
    except Exception as e:
        raise AssertionError("expected %s, got %s" % (exc.__name__, type(e).__name__))
    raise AssertionError("expected %s" % exc.__name__)


def _lb(*names, **kw):
    lb = ServiceLoadBalancer(**kw)
    for n in names:
        lb.register(n)
    return lb


def _t_register_and_capacity_cap():
    lb = ServiceLoadBalancer()
    for i in range(10):
        lb.register("svc-%d" % i)
    assert len(lb) == 10
    _raises(CapacityExceeded, lambda: lb.register("svc-10"))
    assert len(lb) == 10 and "svc-10" not in lb
    assert lb.remove("svc-3") is True
    lb.register("svc-10")
    assert len(lb) == 10 and "svc-10" in lb


def _t_duplicate_guard():
    lb = ServiceLoadBalancer()
    lb.register("a", weight=3)
    _raises(DuplicateInstance, lambda: lb.register("a", weight=9))
    assert len(lb) == 1 and lb.weight("a") == 3 and lb.instances() == ["a"]


def _t_round_robin_order():
    lb = _lb("a", "b", "c")
    assert [lb.route_round_robin() for _ in range(7)] == ["a", "b", "c", "a", "b", "c", "a"]


def _t_remove_semantics_and_round_robin_fairness():
    lb = _lb("a", "b", "c", "d")
    assert lb.route_round_robin() == "a" and lb.route_round_robin() == "b"
    assert lb.remove("a") is True and lb.remove("zzz") is False
    window = [lb.route_round_robin() for _ in range(3)]
    assert sorted(window) == ["b", "c", "d"]
    assert [lb.route_round_robin() for _ in range(3)] == window
    assert "a" not in lb and len(lb) == 3


def _t_weighted_routing_follows_cumulative_weights():
    lb = ServiceLoadBalancer()
    lb.register("a", weight=1)
    lb.register("b", weight=3)
    assert [lb.route_weighted(u) for u in (0.0, 0.24, 0.25, 0.9, 0.999)] == ["a", "a", "b", "b", "b"]


def _t_empty_pool_raises():
    lb = ServiceLoadBalancer()
    for fn in (lb.route_round_robin, lambda: lb.route_random(0.5),
               lambda: lb.route_weighted(0.5), lambda: lb.route_consistent("k")):
        _raises(NoInstanceAvailable, fn)
    lb.register("only")
    assert lb.remove("only") is True
    _raises(NoInstanceAvailable, lb.route_round_robin)


def _t_random_routing_maps_unit_interval_to_index():
    lb = _lb("a", "b", "c", "d")
    assert lb.route_random(0.0) == "a" and lb.route_random(0.26) == "b"
    assert lb.route_random(0.51) == "c" and lb.route_random(0.999999) == "d"
    _raises(ValueError, lambda: lb.route_random(1.0))
    _raises(ValueError, lambda: lb.route_random(-0.1))


def _t_consistent_routing_is_stable_and_order_independent():
    one = _lb("a", "b", "c", "d")
    two = _lb("d", "c", "b", "a")
    keys = ["acct-%d" % i for i in range(500)]
    first = [one.route_consistent(k) for k in keys]
    assert first == [two.route_consistent(k) for k in keys]
    assert first == [one.route_consistent(k) for k in keys]
    assert len(set(first)) == 4


def _t_minimal_disruption_on_remove():
    lb = _lb("a", "b", "c", "d", "e")
    keys = ["user:%d" % i for i in range(3000)]
    before = {k: lb.route_consistent(k) for k in keys}
    lb.remove("c")
    after = {k: lb.route_consistent(k) for k in keys}
    for k in keys:
        if before[k] != "c":
            assert after[k] == before[k]
        else:
            assert after[k] != "c"
    assert any(v == "c" for v in before.values())


def _t_minimal_disruption_on_add():
    lb = _lb("a", "b", "c", "d", "e")
    keys = ["user:%d" % i for i in range(6000)]
    before = {k: lb.route_consistent(k) for k in keys}
    lb.register("f")
    moved = [k for k in keys if lb.route_consistent(k) != before[k]]
    assert all(lb.route_consistent(k) == "f" for k in moved)
    assert 0.08 < len(moved) / len(keys) < 0.26


def _t_weighted_consistent_distribution():
    lb = ServiceLoadBalancer()
    lb.register("small", weight=1)
    lb.register("medium", weight=2)
    lb.register("large", weight=7)
    counts = {"small": 0, "medium": 0, "large": 0}
    for i in range(20000):
        counts[lb.route_consistent("req-%d" % i)] += 1
    assert abs(counts["small"] / 20000 - 0.1) < 0.02
    assert abs(counts["medium"] / 20000 - 0.2) < 0.02
    assert abs(counts["large"] / 20000 - 0.7) < 0.03


def _t_validation():
    _raises(ValueError, lambda: ServiceLoadBalancer(max_instances=0))
    lb = ServiceLoadBalancer()
    _raises(ValueError, lambda: lb.register(""))
    _raises(ValueError, lambda: lb.register("a", weight=0))
    _raises(ValueError, lambda: lb.register("a", weight=1.5))
    assert len(lb) == 0


def _t_reregister_after_remove():
    lb = _lb("a", "b", "c")
    assert lb.remove("b") and "b" not in lb
    lb.register("b", weight=2)
    assert "b" in lb and lb.weight("b") == 2 and sorted(lb.instances()) == ["a", "b", "c"]
    _raises(KeyError, lambda: lb.weight("nope"))


def _t_stress_swap_remove_keeps_index_consistent():
    lb = ServiceLoadBalancer(max_instances=50)
    model = set()
    x = 4242
    for _ in range(4000):
        x = (x * 1103515245 + 12345) & 0x7FFFFFFF
        name = "n%d" % ((x >> 8) % 60)
        if (x >> 4) & 1:
            try:
                lb.register(name)
                assert name not in model
                model.add(name)
            except DuplicateInstance:
                assert name in model
            except CapacityExceeded:
                assert len(model) == 50 and name not in model
        else:
            assert lb.remove(name) == (name in model)
            model.discard(name)
        assert len(lb) == len(model)
    assert set(lb.instances()) == model
    for _ in range(len(model) * 2):
        assert lb.route_round_robin() in model


def _t_perf_o1_remove():
    n = 100000
    lb = ServiceLoadBalancer(max_instances=n)
    for i in range(n):
        lb.register("i%d" % i)
    order = list(range(n))
    x = 99
    for i in range(n - 1, 0, -1):
        x = (x * 1103515245 + 12345) & 0x7FFFFFFF
        j = x % (i + 1)
        order[i], order[j] = order[j], order[i]
    start = time.perf_counter()
    for i in order:
        assert lb.remove("i%d" % i)
    assert time.perf_counter() - start < 2.0
    assert len(lb) == 0


TESTS = [
    ("capacity cap of 10", False, _t_register_and_capacity_cap),
    ("duplicate guard keeps original", False, _t_duplicate_guard),
    ("round-robin order", False, _t_round_robin_order),
    ("remove + round-robin fairness", False, _t_remove_semantics_and_round_robin_fairness),
    ("weighted routing by cumulative weight", False, _t_weighted_routing_follows_cumulative_weights),
    ("empty pool raises everywhere", True, _t_empty_pool_raises),
    ("random routing maps u to index", True, _t_random_routing_maps_unit_interval_to_index),
    ("consistent routing stable, order independent", True, _t_consistent_routing_is_stable_and_order_independent),
    ("minimal disruption on remove", True, _t_minimal_disruption_on_remove),
    ("minimal disruption on add", True, _t_minimal_disruption_on_add),
    ("weighted consistent distribution", True, _t_weighted_consistent_distribution),
    ("argument validation", True, _t_validation),
    ("re-register after remove", True, _t_reregister_after_remove),
    ("stress: swap-remove index integrity", True, _t_stress_swap_remove_keeps_index_consistent),
    ("100k O(1) removes perf", True, _t_perf_o1_remove),
]
`
  },
  {
    id: 'py_lru_ttl_cache',
    title: 'FX Quote Cache: LRU + TTL with Expiry-First Eviction',
    wingId: 'wing_2_pit',
    gateId: null,
    bonus: true,
    companyFlavor: 'Triple Point · Citadel Low-Latency',
    loopRound: 'Bonus · Caching LLD',
    difficulty: 'Medium',
    estimatedMinutes: 25,
    targetComplexity: 'get O(1); put amortised O(log E) for E pending expiries; memory bounded by capacity (heap compacted)',
    storyContext: "Triple Point quotes thousands of currency pairs per second. Each FX quote is valid for a few seconds and the hot set is small, but a stale quote that survives past its TTL means a customer is charged the wrong rate. You need a bounded cache that never serves an expired entry and prefers dropping dead quotes before evicting live ones.",
    description: "Implement TTLCache(capacity, default_ttl) with an injected clock. put(key, value, now, ttl=None) stores a value that expires at now + ttl (an entry is expired when now >= expires_at). get(key, now, default=None) returns the value, refreshes recency (NOT the TTL), and counts hits/misses; expired entries are removed on access. When full, put must first purge every expired entry and only then evict the least-recently-used live entry. Overwriting a key replaces value and TTL and makes it most-recently-used without eviction. size(now) counts live entries, keys(now) lists live keys from LRU to MRU, stats() returns {hits, misses, evictions, expirations} where evictions counts capacity evictions only. ValueError for non-positive capacity or ttl.",
    examples: [
      {
        input: 'c = TTLCache(2, 10); c.put("GBPUSD", 1268350, 0)\nc.get("GBPUSD", 9.9)   # then c.get("GBPUSD", 10)',
        output: '1268350, then None',
        explanation: 'The entry is valid while now < 10 and expired exactly at now >= 10.'
      },
      {
        input: 'c = TTLCache(2, 100); c.put("a",1,0); c.put("b",2,0); c.get("a",1); c.put("c",3,2)',
        output: '"b" is evicted (least recently used); a and c remain',
        explanation: 'get("a") made a the most recent, so b is the LRU victim when c arrives.'
      },
      {
        input: 'c = TTLCache(2, 100); c.put("a",1,0,ttl=5); c.put("b",2,1); c.get("a",2); c.put("c",3,6)',
        output: 'a is purged as expired, so c fits WITHOUT evicting b',
        explanation: 'Expiry-first eviction: dead entries are reclaimed before any live entry is sacrificed.'
      }
    ],
    hints: [
      'OrderedDict gives O(1) LRU: move_to_end on hit, popitem(last=False) to evict the least recent. Store (value, expires_at, version) per key.',
      'To purge expired entries without scanning, keep a min-heap of (expires_at, version, key). Overwrites leave stale heap entries: when popping, only delete the live entry if its stored version matches.',
      'Compact the heap (rebuild from live entries) when it grows beyond a few multiples of capacity so repeated overwrites cannot leak memory. get must not extend the TTL.'
    ],
    interviewFollowUps: [
      'Triple Point follow-up: how would you prevent a cache stampede when a hot pair expires (request coalescing / single-flight, soft TTL with background refresh, jittered expiry)?',
      'Be ready to explain why expiry-first eviction matters for correctness and hit rate, and why lazy plus heap-based expiry beats a periodic full scan.',
      'How do you make it thread-safe with low contention (striped locks per shard, or per-core caches)?'
    ],
    starterCode: String.raw`from typing import Any, Dict, List, Optional


class TTLCache:
    """Bounded LRU cache with per-entry TTL and an injected clock.

    An entry is expired when now >= expires_at (expires_at = put time + ttl).
    get() refreshes recency but NOT the TTL. When full, put() first purges all
    expired entries and only then evicts the least-recently-used live entry.
    Time is assumed non-decreasing across calls.
    """

    def __init__(self, capacity: int, default_ttl: float) -> None:
        """ValueError unless capacity > 0 and default_ttl > 0."""
        raise NotImplementedError

    def put(self, key: str, value: Any, now: float, ttl: Optional[float] = None) -> None:
        """Insert or overwrite (overwrite resets TTL and makes key MRU, no eviction).
        ttl overrides default_ttl for this entry; ValueError if ttl <= 0."""
        raise NotImplementedError

    def get(self, key: str, now: float, default: Any = None) -> Any:
        """Return the live value (and mark it MRU) or default. Counts hit/miss;
        removes the entry if it has expired."""
        raise NotImplementedError

    def size(self, now: float) -> int:
        """Number of live (non-expired) entries."""
        raise NotImplementedError

    def keys(self, now: float) -> List[str]:
        """Live keys ordered from least- to most-recently used."""
        raise NotImplementedError

    def stats(self) -> Dict[str, int]:
        """{"hits", "misses", "evictions", "expirations"}; evictions = capacity evictions only."""
        raise NotImplementedError
`,
    referenceSolution: String.raw`import heapq
from collections import OrderedDict
from typing import Any, Dict, List, Optional


class TTLCache:
    def __init__(self, capacity: int, default_ttl: float) -> None:
        if capacity <= 0 or default_ttl <= 0:
            raise ValueError("capacity and default_ttl must be positive")
        self.capacity = capacity
        self.default_ttl = default_ttl
        self._data: "OrderedDict[str, tuple]" = OrderedDict()
        self._heap: list = []
        self._version = 0
        self._hits = 0
        self._misses = 0
        self._evictions = 0
        self._expirations = 0

    def _purge(self, now: float) -> None:
        heap = self._heap
        while heap and heap[0][0] <= now:
            _, version, key = heapq.heappop(heap)
            item = self._data.get(key)
            if item is not None and item[2] == version:
                del self._data[key]
                self._expirations += 1

    def put(self, key: str, value: Any, now: float, ttl: Optional[float] = None) -> None:
        ttl = self.default_ttl if ttl is None else ttl
        if ttl <= 0:
            raise ValueError("ttl must be positive")
        self._purge(now)
        if key in self._data:
            del self._data[key]
        elif len(self._data) >= self.capacity:
            self._data.popitem(last=False)
            self._evictions += 1
        self._version += 1
        expires = now + ttl
        self._data[key] = (value, expires, self._version)
        heapq.heappush(self._heap, (expires, self._version, key))
        if len(self._heap) > 4 * self.capacity + 16:
            self._heap = [(e, v, k) for k, (_, e, v) in self._data.items()]
            heapq.heapify(self._heap)

    def get(self, key: str, now: float, default: Any = None) -> Any:
        item = self._data.get(key)
        if item is None:
            self._misses += 1
            return default
        value, expires, _ = item
        if now >= expires:
            del self._data[key]
            self._expirations += 1
            self._misses += 1
            return default
        self._data.move_to_end(key)
        self._hits += 1
        return value

    def size(self, now: float) -> int:
        self._purge(now)
        return len(self._data)

    def keys(self, now: float) -> List[str]:
        self._purge(now)
        return list(self._data)

    def stats(self) -> Dict[str, int]:
        return {
            "hits": self._hits,
            "misses": self._misses,
            "evictions": self._evictions,
            "expirations": self._expirations,
        }
`,
    testSuitePy: String.raw`import time


def _raises(exc, fn):
    try:
        fn()
    except exc as e:
        return e
    except Exception as e:
        raise AssertionError("expected %s, got %s" % (exc.__name__, type(e).__name__))
    raise AssertionError("expected %s" % exc.__name__)


def _t_basic_put_get():
    c = TTLCache(2, 10)
    c.put("GBPUSD", 1268350, 0)
    assert c.get("GBPUSD", 1) == 1268350
    assert c.get("EURUSD", 1) is None
    assert c.get("EURUSD", 1, default="stale") == "stale"


def _t_ttl_boundary():
    c = TTLCache(2, 10)
    c.put("a", 1, 0)
    assert c.get("a", 9.999) == 1
    assert c.get("a", 10) is None


def _t_lru_eviction():
    c = TTLCache(2, 100)
    c.put("a", 1, 0)
    c.put("b", 2, 0)
    assert c.get("a", 1) == 1
    c.put("c", 3, 2)
    assert c.get("b", 3) is None and c.get("a", 3) == 1 and c.get("c", 3) == 3
    assert c.stats()["evictions"] == 1


def _t_get_does_not_extend_ttl():
    c = TTLCache(2, 10)
    c.put("a", 1, 0)
    assert c.get("a", 5) == 1
    assert c.get("a", 10) is None


def _t_expired_entries_evicted_before_live_lru():
    c = TTLCache(2, 100)
    c.put("a", 1, 0, ttl=5)
    c.put("b", 2, 1)
    assert c.get("a", 2) == 1
    c.put("c", 3, 6)
    assert c.get("b", 6) == 2 and c.get("c", 6) == 3 and c.get("a", 6) is None
    assert c.stats()["evictions"] == 0 and c.stats()["expirations"] == 1


def _t_overwrite_refreshes_ttl():
    c = TTLCache(2, 10)
    c.put("a", "old", 0)
    c.put("a", "new", 8)
    assert c.get("a", 15) == "new"
    assert c.get("a", 18) is None


def _t_overwrite_moves_to_mru():
    c = TTLCache(2, 100)
    c.put("a", 1, 0)
    c.put("b", 2, 0)
    c.put("a", 3, 1)
    c.put("c", 4, 2)
    assert c.get("b", 3) is None and c.get("a", 3) == 3 and c.get("c", 3) == 4


def _t_per_entry_ttl():
    c = TTLCache(4, 10)
    c.put("x", 1, 0, ttl=2)
    c.put("y", 2, 0)
    assert c.get("x", 2) is None and c.get("y", 9) == 2


def _t_stale_heap_entry_does_not_kill_overwritten_key():
    c = TTLCache(3, 100)
    c.put("a", "old", 0, ttl=5)
    c.put("a", "new", 3, ttl=100)
    assert c.get("a", 6) == "new"
    c.put("b", 1, 6)
    assert c.get("a", 7) == "new"


def _t_size_counts_only_live_entries():
    c = TTLCache(10, 5)
    c.put("a", 1, 0)
    c.put("b", 2, 3)
    assert c.size(4) == 2 and c.size(6) == 1 and c.size(8) == 0


def _t_keys_in_lru_order():
    c = TTLCache(3, 100)
    c.put("a", 1, 0)
    c.put("b", 2, 0)
    c.put("c", 3, 0)
    c.get("a", 1)
    assert c.keys(2) == ["b", "c", "a"]


def _t_stats():
    c = TTLCache(2, 10)
    assert c.get("x", 0) is None
    c.put("a", 1, 0)
    c.get("a", 1)
    c.put("b", 2, 1)
    c.put("c", 3, 2)
    assert c.stats() == {"hits": 1, "misses": 1, "evictions": 1, "expirations": 0}


def _t_expiration_counted_once():
    c = TTLCache(4, 5)
    c.put("a", 1, 0)
    assert c.get("a", 5) is None
    assert c.stats()["expirations"] == 1
    c.put("z", 0, 100)
    assert c.stats()["expirations"] == 1


def _t_validation():
    _raises(ValueError, lambda: TTLCache(0, 10))
    _raises(ValueError, lambda: TTLCache(2, 0))
    c = TTLCache(2, 10)
    _raises(ValueError, lambda: c.put("a", 1, 0, ttl=0))


def _t_perf_100k_ops():
    c = TTLCache(1000, 10**9)
    start = time.perf_counter()
    for i in range(100000):
        k = "k%d" % (i % 1500)
        if c.get(k, i * 0.001) is None:
            c.put(k, i, i * 0.001)
    assert time.perf_counter() - start < 3.0
    assert c.size(100.0) <= 1000


TESTS = [
    ("basic put/get and default", False, _t_basic_put_get),
    ("TTL boundary is exclusive", False, _t_ttl_boundary),
    ("LRU eviction order", False, _t_lru_eviction),
    ("get does not extend TTL", False, _t_get_does_not_extend_ttl),
    ("expired entries go before live LRU", False, _t_expired_entries_evicted_before_live_lru),
    ("overwrite refreshes TTL", True, _t_overwrite_refreshes_ttl),
    ("overwrite moves key to MRU", True, _t_overwrite_moves_to_mru),
    ("per-entry TTL override", True, _t_per_entry_ttl),
    ("stale heap entry is harmless", True, _t_stale_heap_entry_does_not_kill_overwritten_key),
    ("size counts live entries", True, _t_size_counts_only_live_entries),
    ("keys in LRU order", True, _t_keys_in_lru_order),
    ("stats counters", True, _t_stats),
    ("expiration counted once", True, _t_expiration_counted_once),
    ("argument validation", True, _t_validation),
    ("100k ops perf", True, _t_perf_100k_ops),
]
`
  },
  {
    id: 'py_ohlcv_watermark',
    title: 'Streaming OHLCV Candles with Watermarks',
    wingId: 'wing_3_spire',
    gateId: null,
    bonus: true,
    companyFlavor: 'Triple Point Trading · Citadel',
    loopRound: 'Bonus · Streaming / market-data',
    difficulty: 'Hard',
    estimatedMinutes: 30,
    targetComplexity: 'ingest O(log W) for W open windows, flush O(W log W)',
    storyContext: "Triple Point Trading builds one-minute candles from a trade feed that arrives slightly out of order across exchange gateways. Customers watch the live chart; a candle must be emitted exactly once, only when it is safe, and a trade that shows up after its candle closed must not rewrite history.",
    description: "Implement CandleAggregator(window_seconds, allowed_lateness=0). ingest(ts, price, qty) (integer event time, price and qty) assigns the trade to the window starting at ts - ts % window_seconds. Watermark = max event time seen - allowed_lateness. A window closes when its end (start + window_seconds) <= watermark; ingest returns the list of candles that closed because of this call, ordered by window start. A trade whose window is already closed is late: drop it, increment late_dropped, return []. Open is the price of the earliest event time (ties: first arrival), close is the price of the latest event time (ties: last arrival), high/low are extremes, volume is the sum of qty. Candles are tuples (start, open, high, low, close, volume). Windows with no trades are never emitted. flush() returns all remaining open windows ordered by start and clears them. ValueError for window_seconds <= 0, allowed_lateness < 0, or qty <= 0.",
    examples: [
      {
        input: 'agg = CandleAggregator(60, 0)\nfor t,p,q in [(0,100,1),(10,105,2),(30,99,3),(59,102,4)]: agg.ingest(t,p,q)\nagg.ingest(60,101,5)',
        output: '[(0, 100, 105, 99, 102, 10)]',
        explanation: 'The trade at ts=60 advances the watermark to 60, closing window [0,60). Open=100 (ts 0), high 105, low 99, close=102 (ts 59), volume 1+2+3+4.'
      },
      {
        input: 'agg = CandleAggregator(60, 5); agg.ingest(0,100,1); agg.ingest(62,100,1)\nagg.ingest(58,110,2); agg.ingest(65,100,1)',
        output: '[] , [] , [(0, 100, 110, 100, 110, 3)]',
        explanation: 'Lateness 5 keeps window 0 open until max_ts >= 65, so the out-of-order trade at ts=58 still lands in it. Once closed, any ts < 60 trade is dropped.'
      },
      {
        input: 'agg = CandleAggregator(60, 100); agg.ingest(30,101,1); agg.ingest(10,99,1); agg.ingest(50,103,1); agg.flush()',
        output: '[(0, 99, 103, 99, 103, 3)]',
        explanation: 'Open and close follow event time, not arrival order: the ts=10 trade (99) is the open even though it arrived second.'
      }
    ],
    hints: [
      'Keep a dict window_start -> [open_key, open, high, low, close_key, close, volume] where each key is (event_ts, arrival_seq). The earliest key wins open, the greatest key wins close; a global arrival counter breaks ties.',
      'Track max_ts. After each accepted trade, watermark = max_ts - lateness. Keep a min-heap of open window starts and pop while start + window <= watermark, emitting candles in order.',
      'Late check happens BEFORE touching state: if the trade window end <= current watermark it is late. Because closed windows form a prefix of time, no accepted trade can ever create an already-closed window.'
    ],
    interviewFollowUps: [
      'Triple Point Trading follow-up: why event time plus a watermark instead of processing time, and what are the trade-offs of allowed_lateness (latency vs completeness)? How would Flink or Kafka Streams express this (windows, allowed lateness, side output for late data)?',
      'Late data policy: drop, emit a correction candle, or write to a side output for reconciliation? Why must published candles be idempotent and versioned?',
      'How do you forward-fill empty windows for charting without inventing trades, and how do you shard by symbol while keeping per-symbol ordering?'
    ],
    starterCode: String.raw`from typing import List, Tuple

Candle = Tuple[int, int, int, int, int, int]  # (start, open, high, low, close, volume)


class CandleAggregator:
    """Event-time OHLCV aggregation with a watermark for late data.

    window_seconds: tumbling window size. allowed_lateness: how far behind the
    max event time a window may still receive trades. Watermark = max_ts - lateness;
    a window closes when start + window_seconds <= watermark.
    """

    def __init__(self, window_seconds: int, allowed_lateness: int = 0) -> None:
        """ValueError for window_seconds <= 0 or allowed_lateness < 0."""
        self.late_dropped = 0
        raise NotImplementedError

    def ingest(self, ts: int, price: int, qty: int) -> List[Candle]:
        """Add a trade. Return candles closed by this call, ordered by start.
        Late trades (window already closed) are dropped, counted, and return [].
        ValueError for qty <= 0."""
        raise NotImplementedError

    def flush(self) -> List[Candle]:
        """Emit and clear every remaining open window, ordered by start."""
        raise NotImplementedError
`,
    referenceSolution: String.raw`import heapq
from typing import Dict, List, Optional, Tuple

Candle = Tuple[int, int, int, int, int, int]


class CandleAggregator:
    def __init__(self, window_seconds: int, allowed_lateness: int = 0) -> None:
        if window_seconds <= 0:
            raise ValueError("window_seconds must be positive")
        if allowed_lateness < 0:
            raise ValueError("allowed_lateness must be non-negative")
        self.window = window_seconds
        self.lateness = allowed_lateness
        self.late_dropped = 0
        self._open: Dict[int, list] = {}
        self._starts: List[int] = []
        self._max_ts: Optional[int] = None
        self._seq = 0

    def _emit(self, start: int) -> Candle:
        c = self._open.pop(start)
        return (start, c[1], c[2], c[3], c[5], c[6])

    def ingest(self, ts: int, price: int, qty: int) -> List[Candle]:
        if qty <= 0:
            raise ValueError("qty must be positive")
        start = ts - ts % self.window
        if self._max_ts is not None and start + self.window <= self._max_ts - self.lateness:
            self.late_dropped += 1
            return []
        self._seq += 1
        key = (ts, self._seq)
        c = self._open.get(start)
        if c is None:
            self._open[start] = [key, price, price, price, key, price, qty]
            heapq.heappush(self._starts, start)
        else:
            if key < c[0]:
                c[0], c[1] = key, price
            if key > c[4]:
                c[4], c[5] = key, price
            if price > c[2]:
                c[2] = price
            if price < c[3]:
                c[3] = price
            c[6] += qty
        if self._max_ts is None or ts > self._max_ts:
            self._max_ts = ts
        watermark = self._max_ts - self.lateness
        closed: List[Candle] = []
        while self._starts and self._starts[0] + self.window <= watermark:
            closed.append(self._emit(heapq.heappop(self._starts)))
        return closed

    def flush(self) -> List[Candle]:
        out: List[Candle] = []
        while self._starts:
            out.append(self._emit(heapq.heappop(self._starts)))
        return out
`,
    testSuitePy: String.raw`import time


def _raises(exc, fn):
    try:
        fn()
    except exc as e:
        return e
    except Exception as e:
        raise AssertionError("expected %s, got %s" % (exc.__name__, type(e).__name__))
    raise AssertionError("expected %s" % exc.__name__)


def _t_closes_on_watermark():
    agg = CandleAggregator(60, 0)
    for t, p, q in [(0, 100, 1), (10, 105, 2), (30, 99, 3), (59, 102, 4)]:
        assert agg.ingest(t, p, q) == []
    assert agg.ingest(60, 101, 5) == [(0, 100, 105, 99, 102, 10)]
    assert agg.flush() == [(60, 101, 101, 101, 101, 5)]


def _t_lateness_keeps_window_open_then_drops():
    agg = CandleAggregator(60, 5)
    assert agg.ingest(0, 100, 1) == []
    assert agg.ingest(62, 100, 1) == []
    assert agg.ingest(58, 110, 2) == []
    assert agg.ingest(65, 100, 1) == [(0, 100, 110, 100, 110, 3)]
    assert agg.ingest(30, 50, 1) == [] and agg.late_dropped == 1
    assert agg.ingest(59, 50, 1) == [] and agg.late_dropped == 2
    assert agg.ingest(61, 7, 1) == [] and agg.late_dropped == 2


def _t_open_close_follow_event_time():
    agg = CandleAggregator(60, 100)
    agg.ingest(30, 101, 1)
    agg.ingest(10, 99, 1)
    agg.ingest(50, 103, 1)
    assert agg.flush() == [(0, 99, 103, 99, 103, 3)]


def _t_same_timestamp_uses_arrival_order():
    agg = CandleAggregator(60, 0)
    agg.ingest(5, 10, 1)
    agg.ingest(5, 20, 1)
    assert agg.flush() == [(0, 10, 20, 10, 20, 2)]


def _t_empty_windows_never_emitted():
    agg = CandleAggregator(60, 0)
    assert agg.ingest(5, 10, 1) == []
    assert agg.ingest(200, 20, 3) == [(0, 10, 10, 10, 10, 1)]
    assert agg.flush() == [(180, 20, 20, 20, 20, 3)]


def _t_multiple_windows_close_in_order():
    agg = CandleAggregator(60, 100)
    for ts, p in [(5, 1), (65, 2), (125, 3)]:
        assert agg.ingest(ts, p, 1) == []
    assert agg.ingest(300, 4, 1) == [(0, 1, 1, 1, 1, 1), (60, 2, 2, 2, 2, 1), (120, 3, 3, 3, 3, 1)]
    assert agg.flush() == [(300, 4, 4, 4, 4, 1)]


def _t_boundary_trade_closes_exactly_at_end():
    agg = CandleAggregator(10, 0)
    agg.ingest(5, 1, 1)
    assert agg.ingest(10, 2, 1) == [(0, 1, 1, 1, 1, 1)]
    assert agg.ingest(9, 3, 1) == [] and agg.late_dropped == 1


def _t_flush_sorted_and_clears():
    agg = CandleAggregator(10, 1000)
    agg.ingest(25, 3, 1)
    agg.ingest(5, 1, 1)
    agg.ingest(15, 2, 1)
    assert [c[0] for c in agg.flush()] == [0, 10, 20]
    assert agg.flush() == []


def _t_high_low_volume():
    agg = CandleAggregator(60, 1000)
    for ts, p, q in [(1, 50, 2), (2, 80, 3), (3, 20, 5), (4, 60, 1)]:
        agg.ingest(ts, p, q)
    assert agg.flush() == [(0, 50, 80, 20, 60, 11)]


def _t_validation():
    _raises(ValueError, lambda: CandleAggregator(0))
    _raises(ValueError, lambda: CandleAggregator(60, -1))
    agg = CandleAggregator(60)
    _raises(ValueError, lambda: agg.ingest(1, 10, 0))


def _t_perf_and_conservation():
    agg = CandleAggregator(10, 5)
    x = 99
    total = 0
    out = []
    start = time.perf_counter()
    for i in range(100000):
        x = (x * 1103515245 + 12345) & 0x7FFFFFFF
        jitter = (x >> 16) % 4
        ts = max(0, i // 10 - jitter)
        qty = 1 + (x >> 8) % 5
        total += qty
        out.extend(agg.ingest(ts, 100 + (x >> 4) % 20, qty))
    out.extend(agg.flush())
    assert time.perf_counter() - start < 3.0
    assert agg.late_dropped == 0
    assert sum(c[5] for c in out) == total
    starts = [c[0] for c in out]
    assert starts == sorted(starts) and len(set(starts)) == len(starts)
    for _, o, h, l, c, v in out:
        assert l <= o <= h and l <= c <= h and v > 0


TESTS = [
    ("closes on watermark", False, _t_closes_on_watermark),
    ("lateness keeps window open, then drops", False, _t_lateness_keeps_window_open_then_drops),
    ("open/close follow event time", False, _t_open_close_follow_event_time),
    ("same timestamp uses arrival order", False, _t_same_timestamp_uses_arrival_order),
    ("empty windows are never emitted", True, _t_empty_windows_never_emitted),
    ("several windows close in order", True, _t_multiple_windows_close_in_order),
    ("boundary trade closes exactly at end", True, _t_boundary_trade_closes_exactly_at_end),
    ("flush is sorted and clears", True, _t_flush_sorted_and_clears),
    ("high, low and volume", True, _t_high_low_volume),
    ("argument validation", True, _t_validation),
    ("100k jittered trades, conservation", True, _t_perf_and_conservation),
]
`
  }
];

// ─────────────────────────────────────────────────────────────────────────────
// CHAOS LABS — declarative scoring consumed by evaluateChaosLab(labId, config).
// ─────────────────────────────────────────────────────────────────────────────
export const CHAOS_LABS = [
  defineLab({
    id: 'lab_acid_ledger',
    title: 'Card-Tap Meltdown: Holds, FX Locks & the Zero-Drift Ledger',
    wingId: 'wing_1_vault',
    gateId: 'gate_2_vault',
    companyFlavor: 'Triple Point · Stripe Core',
    loopRound: 'Round 3 · System design (payments core)',
    alertLine: 'Card-auth p99 breaching 250 ms while recon drift, double charges and deadlocks climb.',
    incidentBrief: "Friday 07:58, payday plus a Tube strike: card taps hit 6x normal (~9,000 authorisations/s) and every one must answer in under 250 ms (p99). Overnight clearing files are landing GBP→JPY spend from Tokyo and customers see a different JPY amount than the app quoted at the tap. Finance reports reconciliation drift, support reports double charges on retried taps, and PostgreSQL logs deadlocks (40P01) between auth-hold workers and instant P2P transfers. Re-architect four decisions and defend them like a Staff engineer.",
    interviewFollowUps: [
      'Triple Point follow-up: walk the life of one tap: authorisation hold (<250 ms), clearing capture days later with a different amount, release of the remainder, and chargeback. Where does each ledger posting happen?',
      'Be ready to defend why floats fail in FX and how sorted lock ordering prevents circular deadlocks between holds and P2P transfers.',
      'Why is the Transactional Outbox safer than dual-writing to Kafka, and how do consumers stay idempotent?'
    ],
    baseline: { reconDriftMinor: 0, fxRateMismatches: 0, doubleSpendEvents: 0, lostEvents: 0, authP99Ms: 60 },
    metricDefs: [
      { id: 'reconDriftMinor', label: 'Recon drift (minor units / 1M txns)', unit: 'minor units', cmp: 'lte', target: 0,
        failCause: 'Binary floats cannot represent decimal money exactly, and FX multiplication compounds the error, so reconciliation never closes.' },
      { id: 'fxRateMismatches', label: 'Tap-vs-clearing FX mismatches (/100k)', unit: 'per 100k', cmp: 'lte', target: 0,
        failCause: 'The FX rate was not locked at authorisation, so the clearing-time re-quote differs from the price the customer saw at the tap.' },
      { id: 'doubleSpendEvents', label: 'Double-spend / lost-update events', unit: 'events', cmp: 'lte', target: 0,
        failCause: 'Available balance was not atomically reserved (no hold, an async hold or a read-modify-write race), so concurrent taps spent the same money twice.' },
      { id: 'lostEvents', label: 'Ledger events never published to Kafka', unit: 'events', cmp: 'lte', target: 0,
        failCause: 'Dual-writing PostgreSQL and Kafka is not atomic: a crash between the two silently drops ledger events (notifications, fraud scoring, recon).' },
      { id: 'authP99Ms', label: 'Card-auth latency p99', unit: 'ms', cmp: 'lte', target: 250,
        failCause: 'Authorisation blew the 250 ms budget: deadlock victims, lock waits held across network calls, or retry storms inflated the tail.' }
    ],
    slots: [
      {
        id: 'money_fx', label: 'Money & FX representation',
        options: [
          {
            id: 'float_live_fx', label: 'float64 balances + live FX at clearing',
            detail: 'Balances stored as floats; GBP→JPY converted with whatever mid-rate is live when the clearing file lands.',
            metricsDelta: { reconDriftMinor: 4200, fxRateMismatches: 120 },
            riskNote: '0.1 + 0.2 != 0.3: pennies drift per million transactions, and the customer sees a JPY amount that differs from the tap.',
            incident: 'Finance: GBP books are 4,200 minor units out per million txns; 120 Tokyo taps per 100k were billed at a different rate than quoted.'
          },
          {
            id: 'int_minor_live_fx', label: 'Integer minor units, live rate at clearing',
            detail: 'Exact integer arithmetic (GBP exponent 2, JPY exponent 0) but the rate is re-quoted when clearing arrives.',
            metricsDelta: { fxRateMismatches: 95 },
            riskNote: 'Arithmetic is exact, but the rate moved overnight: the customer is charged a price they never saw.',
            incident: 'Books balance to the penny, yet 95 per 100k JPY charges disagree with the in-app quote after an overnight rate move.'
          },
          {
            id: 'int_minor_rate_lock', label: 'Integer minor units + FX rate locked at authorisation',
            detail: 'Store (rate, currency exponent, rounding mode) on the hold; round once at capture; book the remainder to the FX house account.',
            metricsDelta: { authP99Ms: 4 },
            riskNote: 'Slightly wider hold rows; you must define behaviour when the captured amount differs from the held amount.',
            incident: 'Every capture reuses the locked rate; remainders land in FX house accounts and each currency still sums to zero.'
          }
        ]
      },
      {
        id: 'auth_hold', label: 'Card-tap authorisation model',
        options: [
          {
            id: 'debit_at_clearing_only', label: 'No hold: debit when clearing arrives',
            detail: 'Approve if the balance looks fine now; post the debit when the scheme clearing file lands.',
            metricsDelta: { doubleSpendEvents: 140 },
            riskNote: 'Nothing is reserved between tap and clearing, so the same balance funds many taps.',
            incident: 'A customer with £20 taps at three merchants in four minutes. All three are approved; clearing later lands as -£45.'
          },
          {
            id: 'sync_hold_in_ledger', label: 'Synchronous hold in the ledger (<250 ms path)',
            detail: 'Authorisation reserves funds against available balance inside one ledger transaction; clearing captures (possibly a different amount) and releases the remainder.',
            metricsDelta: { authP99Ms: 18 },
            riskNote: 'Adds a ledger write to the auth path and needs hold expiry (e.g. 7 days) plus partial/over-capture rules.',
            incident: 'Each tap places a hold atomically; clearing captures the final amount and releases the unused remainder.'
          },
          {
            id: 'async_hold_queue', label: 'Approve optimistically, reserve via a queue',
            detail: 'Answer the terminal immediately and let a worker create the hold from a Kafka topic.',
            metricsDelta: { doubleSpendEvents: 55, authP99Ms: 2 },
            riskNote: 'A race window exists between approval and the hold landing; bursts widen it.',
            incident: 'During the burst the hold queue lags 3 s; 55 customers spend the same balance twice inside the window.'
          }
        ]
      },
      {
        id: 'concurrency', label: 'Concurrency control on wallet rows',
        options: [
          {
            id: 'read_modify_write', label: 'App reads balance, computes, writes back',
            detail: 'SELECT balance; compute in the service; UPDATE balance = new_value.',
            metricsDelta: { doubleSpendEvents: 85 },
            riskNote: 'Classic lost update: two writers read the same balance and overwrite each other.',
            incident: 'Two taps both read £50 and both write £30: £20 of spend silently disappears.'
          },
          {
            id: 'row_lock_arrival_order', label: 'SELECT ... FOR UPDATE in arrival order',
            detail: 'Lock the source wallet, then the destination wallet, in whatever order the request names them.',
            metricsDelta: { authP99Ms: 420 },
            riskNote: 'A→B and B→A (or hold vs P2P) lock in opposite orders: circular wait, 40P01, victims retry after deadlock_timeout.',
            incident: 'Mirrored P2P transfers deadlock; PostgreSQL kills a victim after deadlock_timeout and p99 spikes past 400 ms.'
          },
          {
            id: 'serializable_retry', label: 'SERIALIZABLE isolation + automatic retry',
            detail: 'Let SSI detect conflicts and retry on 40001 with a bounded budget.',
            metricsDelta: { authP99Ms: 65 },
            riskNote: 'Correct, but hot wallets and merchant accounts cause retry storms; you must budget retries and keep transactions tiny.',
            incident: 'SSI aborts conflicting taps on hot merchant wallets; retries add ~65 ms to the tail but no money is lost.'
          },
          {
            id: 'row_lock_sorted_ids', label: 'SELECT ... FOR UPDATE ORDER BY id (sorted lock ordering)',
            detail: 'Lock every involved wallet in ascending id order, whatever the direction of the transfer; retry 40P01 once.',
            metricsDelta: { authP99Ms: 22 },
            riskNote: 'A total order on locks removes cycles in the wait-for graph. Keep transactions short and never call out to the network while holding locks.',
            incident: 'A→B and B→A both lock [A, B] in the same order: they queue instead of deadlocking.'
          }
        ]
      },
      {
        id: 'event_publish', label: 'Publishing ledger events to Kafka',
        options: [
          {
            id: 'dual_write', label: 'Commit to PostgreSQL, then produce to Kafka',
            detail: 'Two independent writes in application code.',
            metricsDelta: { lostEvents: 31 },
            riskNote: 'A crash between commit and send loses the event; notifications and fraud scoring silently miss payments.',
            incident: 'A pod is OOM-killed between commit and produce: 31 captured payments never reach notifications or recon.'
          },
          {
            id: 'outbox_cdc', label: 'Transactional outbox + CDC relay',
            detail: 'Insert an outbox row in the same transaction; a relay (Debezium/poller) publishes at-least-once keyed by account id.',
            metricsDelta: { authP99Ms: 3 },
            riskNote: 'Delivery is at-least-once, so consumers must dedupe by event id; key by account for per-wallet ordering.',
            incident: 'Every committed posting has an outbox row; the relay replays after a crash and consumers dedupe by event id.'
          },
          {
            id: 'kafka_inside_txn', label: 'Wait for the Kafka ack inside the DB transaction',
            detail: 'Send to Kafka synchronously before committing.',
            metricsDelta: { authP99Ms: 220 },
            riskNote: 'Row locks are held across a network round trip; one slow broker stalls the wallet and a rollback leaves a phantom event.',
            incident: 'A broker slows to 200 ms acks; wallet rows stay locked for the whole round trip and taps queue behind them.'
          }
        ]
      }
    ],
    interactions: [
      {
        id: 'hold_vs_p2p_cycle',
        when: { concurrency: 'row_lock_arrival_order', auth_hold: 'sync_hold_in_ledger' },
        delta: { authP99Ms: 300 },
        log: 'The auth worker locks wallet→hold while the clearing worker locks hold→wallet: a circular wait, 40P01, and the tap path stalls.'
      },
      {
        id: 'tap_tap_tap',
        when: { concurrency: 'read_modify_write', auth_hold: 'debit_at_clearing_only' },
        delta: { doubleSpendEvents: 200 },
        log: 'With no reservation AND lost updates, a single £50 balance funds £230 of spend.'
      },
      {
        id: 'locks_across_kafka',
        when: { concurrency: 'row_lock_sorted_ids', event_publish: 'kafka_inside_txn' },
        delta: { authP99Ms: 180 },
        log: 'Sorted locks are fine, but they are held while waiting for Kafka acks: one hot merchant wallet serialises the whole tap path.'
      },
      {
        id: 'float_recon_replay',
        when: { money_fx: 'float_live_fx', event_publish: 'dual_write' },
        delta: { reconDriftMinor: 900 },
        log: 'Recon replays the missing events with re-rounded floats and the drift compounds.'
      }
    ],
    passRootCause: 'No single bug remains: money is exact integer minor units, the FX rate is locked at the tap, balances are reserved atomically in sorted lock order, and events leave through the outbox. Every SLO is green.',
    passTakeaway: 'Staff answer: integer minor units with the rate locked at authorisation, hold-then-capture inside the ledger, ORDER BY id row locks with a bounded 40P01 retry, outbox to Kafka. State the invariants first, then do the p99 budget arithmetic out loud.',
    failTakeaway: 'Name the violated invariant first (exactness, reservation, lock order, atomic publish), then the smallest change that restores it, then the latency cost of that change against the 250 ms budget.'
  }),
  defineLab({
    id: 'lab_exchange_throughput',
    title: 'Market-Open Storm: 1M Orders/s Matching Engine',
    wingId: 'wing_2_pit',
    gateId: 'gate_3_airlock',
    companyFlavor: 'Triple Point Trading · Coinbase',
    loopRound: 'Round 3 · System design (trading infra)',
    alertLine: 'Matching latency tail widening; replay diverges from live fills; market-data consumers lagging.',
    incidentBrief: "09:30:00 US open. Triple Point Trading's matching tier sees 1.2M order messages per second across AAPL, TSLA and NVDA while crypto desks hammer BTC-USD. Targets per host: at least 1,000K orders/s, match latency p99 at or below 50 µs, zero ordering violations when the day is replayed, market-data lag at or below 100 ms, and zero acknowledged orders lost on a crash. Choose the four architecture decisions that survive the open.",
    interviewFollowUps: [
      'Triple Point Trading follow-up: why is a single-threaded sequencer per symbol faster than a well-tuned concurrent book, and what is your scale-out story when one symbol is hot?',
      'Explain coordinated omission and how you would benchmark this honestly (open-loop load, HdrHistogram, p99.9).',
      'Walk the recovery path: snapshot + journal replay, standby promotion, and how you prove replay equals live.'
    ],
    baseline: { throughputKops: 1500, p99Us: 12, orderingViolations: 0, marketDataLagMs: 20, lostOrdersOnCrash: 0 },
    metricDefs: [
      { id: 'throughputKops', label: 'Sustained throughput', unit: 'K orders/s', cmp: 'gte', target: 1000,
        failCause: 'The hot path serialises on a lock or a disk, so throughput fell below the 1M orders/s target.' },
      { id: 'p99Us', label: 'Match latency p99', unit: 'µs', cmp: 'lte', target: 50,
        failCause: 'Tail latency broke the 50 µs SLA: lock convoys, fsync on the critical path or stalls dominate p99.' },
      { id: 'orderingViolations', label: 'Replay / ordering violations', unit: 'violations', cmp: 'lte', target: 0,
        failCause: 'Event order is not a pure function of the input log (wall clocks, shared-book races or unordered partitions), so replay diverges from live.' },
      { id: 'marketDataLagMs', label: 'Market-data consumer lag', unit: 'ms', cmp: 'lte', target: 100,
        failCause: 'A hot symbol maps onto a single Kafka partition and consumer, so market-data lag grows linearly under the open.' },
      { id: 'lostOrdersOnCrash', label: 'Acknowledged orders lost on crash', unit: 'orders', cmp: 'lte', target: 0,
        failCause: 'Orders were acknowledged before being durably journaled and replicated, so a crash loses accepted orders.' }
    ],
    slots: [
      {
        id: 'sequencing', label: 'Order sequencing & book ownership',
        options: [
          {
            id: 'shared_book_mutex', label: 'Many threads, one mutex around the book',
            detail: 'Each gateway thread locks the shared book, matches, and unlocks.',
            metricsDelta: { throughputKops: -900, p99Us: 180, orderingViolations: 3 },
            riskNote: 'Lock convoys under bursts, and the arrival order at the mutex differs run to run so replay cannot match.',
            incident: 'Threads convoy on the book mutex: throughput collapses and fill order differs between live and replay.'
          },
          {
            id: 'lockfree_cas_book', label: 'Lock-free CAS on a shared book',
            detail: 'Atomic compare-and-swap on price levels and queues.',
            metricsDelta: { throughputKops: -150, p99Us: 20, orderingViolations: 9 },
            riskNote: 'Fast, but thread interleavings differ on every run, so the book is not a deterministic function of its input.',
            incident: 'No locks, no convoys, but two replays of the same day produce different fills for contended price levels.'
          },
          {
            id: 'single_writer_sequencer', label: 'Single-writer sequencer per symbol (LMAX-style ring buffer)',
            detail: 'One pinned thread owns each symbol book; gateways publish into a lock-free ring; the writer stamps sequence numbers.',
            metricsDelta: { p99Us: 6 },
            riskNote: 'One hot symbol is capped by one core; scale by sharding symbols across cores and isolating hot ones.',
            incident: 'Each symbol has a single writer: no locks, hot caches, a total order and trivially replayable state.'
          }
        ]
      },
      {
        id: 'clock', label: 'Ordering & timestamps',
        options: [
          {
            id: 'wall_clock_ntp', label: 'Order events by wall-clock timestamps (NTP)',
            detail: 'Use the system time at receipt to decide which order arrived first.',
            metricsDelta: { orderingViolations: 6 },
            riskNote: 'NTP steps and cross-host skew reorder events and produce negative latencies.',
            incident: 'At 09:30:04 NTP steps the clock back 3 ms; two orders swap priority and a latency histogram shows negatives.'
          },
          {
            id: 'monotonic_plus_seqno', label: 'Sequence numbers for order, monotonic clock for latency',
            detail: 'The sequencer assigns a strictly increasing sequence number; durations use a monotonic clock.',
            metricsDelta: {},
            riskNote: 'Sufficient inside one host; add PTP or GPS timestamps when regulators require cross-host clock sync.',
            incident: 'Ordering is by sequence number and durations are monotonic: clock steps cannot reorder anything.'
          },
          {
            id: 'ptp_hw_timestamps', label: 'PTP hardware timestamps on the NIC',
            detail: 'Sub-microsecond hardware timestamps for audit and cross-host correlation.',
            metricsDelta: { p99Us: 1 },
            riskNote: 'Excellent for MiFID II-style audit and cross-host tracing but costs hardware and operations; you still sequence by number.',
            incident: 'Hardware timestamps give auditable cross-host ordering evidence at a tiny cost per message.'
          }
        ]
      },
      {
        id: 'partitioning', label: 'Order-flow & market-data partitioning (Kafka)',
        options: [
          {
            id: 'hash_by_symbol', label: 'Partition by symbol hash only',
            detail: 'key = symbol; adding partitions spreads many symbols.',
            metricsDelta: { marketDataLagMs: 380 },
            riskNote: 'AAPL, NVDA and BTC-USD are hot keys: one partition carries most of the load, and more partitions or consumers do not split a single key.',
            incident: 'One partition carries 70% of open traffic; its consumer lags by 400 ms while others idle.'
          },
          {
            id: 'hash_by_order_id', label: 'Partition by order_id',
            detail: 'Spread load evenly across all partitions.',
            metricsDelta: { orderingViolations: 40 },
            riskNote: 'Even load, but per-symbol ordering is destroyed: the book consumes events out of order.',
            incident: 'Events for the same symbol land on different partitions and arrive interleaved: 40 sequencing violations in the first minute.'
          },
          {
            id: 'hot_symbol_isolation', label: 'Symbol partitioning with dedicated lanes for hot symbols',
            detail: 'Hot symbols get their own partitions/consumers; cold symbols share lanes; ordering stays per symbol.',
            metricsDelta: { marketDataLagMs: 30 },
            riskNote: 'Needs a hotness registry and rebalancing playbook; salting is only safe for fan-out that does not need ordering.',
            incident: 'NVDA and BTC-USD run on isolated lanes; ordering holds per symbol and lag stays low.'
          }
        ]
      },
      {
        id: 'journal', label: 'Durability & journaling',
        options: [
          {
            id: 'batched_replicated_log', label: 'Group-commit journal replicated to a hot standby before ack',
            detail: 'Batch inputs every few microseconds, append to a local journal and replicate to the standby, ack after quorum.',
            metricsDelta: { p99Us: 8, throughputKops: -100 },
            riskNote: 'Adds a small batching delay; state must be a pure function of the journal so the standby can replay it.',
            incident: 'Journal batches commit every few µs; the standby applies them in order and could take over at any instant.'
          },
          {
            id: 'fsync_per_order', label: 'fsync every order before ack',
            detail: 'Write and fsync each order to local disk, then acknowledge.',
            metricsDelta: { p99Us: 900, throughputKops: -1200 },
            riskNote: 'Durable but disk-bound: throughput falls to about 300K/s and p99 is in milliseconds.',
            incident: 'The disk becomes the bottleneck: p99 reaches the millisecond range and the queue grows.'
          },
          {
            id: 'memory_only', label: 'In-memory only, rebuild from client resend',
            detail: 'Keep books in RAM and rely on clients to resend after a crash.',
            metricsDelta: { lostOrdersOnCrash: 1200 },
            riskNote: 'Fast, but acknowledged orders vanish on a crash and clients cannot know what was accepted.',
            incident: 'The matching host crashes: 1,200 acknowledged orders are gone and clients disagree about what executed.'
          }
        ]
      }
    ],
    interactions: [
      {
        id: 'writer_blocks_on_fsync',
        when: { sequencing: 'single_writer_sequencer', journal: 'fsync_per_order' },
        delta: { throughputKops: -300, p99Us: 200 },
        log: 'The single writer blocks on fsync: head-of-line blocking stalls every symbol on that core.'
      },
      {
        id: 'nondeterministic_book_unordered_input',
        when: { sequencing: 'lockfree_cas_book', partitioning: 'hash_by_order_id' },
        delta: { orderingViolations: 20 },
        log: 'A non-deterministic book fed by unordered input: replaying the same day twice gives different fills.'
      },
      {
        id: 'timestamp_inside_lock',
        when: { sequencing: 'shared_book_mutex', clock: 'wall_clock_ntp' },
        delta: { orderingViolations: 8, p99Us: 60 },
        log: 'Threads timestamp inside the lock using wall time; an NTP step reorders two fills for the same order.'
      }
    ],
    passRootCause: 'No bottleneck remains: one writer per symbol gives a total order, sequence numbers (not clocks) order events, hot symbols have isolated lanes, and the journal is group-committed and replicated before ack.',
    passTakeaway: 'Staff answer: single-writer sequencer per symbol, sequence numbers for order and monotonic clocks for latency, hot-symbol lanes, group-commit replicated journal. Then explain how you benchmark it without coordinated omission.',
    failTakeaway: 'Tie each failure to a mechanism: locks and fsync hurt throughput and the tail, wall clocks and shared books break determinism, hot keys break partitioning, and unacknowledged durability loses orders.'
  }),
  defineLab({
    id: 'lab_global_dr',
    title: 'Region Blackout: RPO=0 Banking Ledger Failover',
    wingId: 'wing_3_spire',
    gateId: 'gate_4_penthouse',
    companyFlavor: 'Triple Point · Adyen Resilience',
    loopRound: 'Round 3 · System design (resilience)',
    alertLine: 'Primary region unreachable: ledger writes failing, card taps timing out, P2P transfers in flight.',
    incidentBrief: "11:42 UTC: the primary region (eu-west) loses power. 3.1M customers are mid-session: card taps, instant P2P transfers and in-flight holds. Banking-ledger rules: RPO = 0 (no acknowledged commit may be lost), RTO at or below 120 s, zero split-brain writes, zero duplicated or dropped in-flight payments, at most 5% of taps declined, at most £50k of unreconciled Stand-in exposure, and steady-state write p99 at or below 250 ms. Pick the four decisions that survive the blackout.",
    interviewFollowUps: [
      'Triple Point follow-up: what is the difference between RPO and RTO for a ledger, and why does RPO=0 force synchronous quorum replication (and the latency that comes with it)?',
      'Explain Stand-in Processing: what limits would you apply offline (per-tap, daily, velocity, merchant category) and how do you reconcile afterwards?',
      'Walk a fenced failover: lease/epoch issued by a quorum store, storage rejecting lower epochs, and how you prove the old primary cannot commit.'
    ],
    baseline: { rpoSeconds: 0, rtoSeconds: 30, splitBrainWrites: 0, inFlightAnomalies: 0, cardDeclinePct: 0, standInExposureK: 0, writeP99Ms: 40 },
    metricDefs: [
      { id: 'rpoSeconds', label: 'RPO (acknowledged data lost)', unit: 's', cmp: 'lte', target: 0,
        failCause: 'Asynchronous replication acknowledged commits the surviving region never received: RPO equals the replication lag, not zero.' },
      { id: 'rtoSeconds', label: 'RTO (ledger writable again)', unit: 's', cmp: 'lte', target: 120,
        failCause: 'Failover took too long: a manual runbook, DNS TTL caching, or writes blocked on an unreachable synchronous replica.' },
      { id: 'splitBrainWrites', label: 'Split-brain writes', unit: 'writes', cmp: 'lte', target: 0,
        failCause: 'Two regions accepted writes without epoch fencing: the old primary kept committing after the new one was promoted.' },
      { id: 'inFlightAnomalies', label: 'Duplicated / dropped in-flight payments', unit: 'payments', cmp: 'lte', target: 0,
        failCause: 'In-flight payments were duplicated or dropped because retries were blind, holds and idempotency keys were not replicated, or the promoted replica was behind.' },
      { id: 'cardDeclinePct', label: 'Card taps declined during outage', unit: '%', cmp: 'lte', target: 5,
        failCause: 'Hard-declining every tap during failover turned an infrastructure incident into a customer-facing outage.' },
      { id: 'standInExposureK', label: 'Unreconciled Stand-in exposure', unit: '£k', cmp: 'lte', target: 50,
        failCause: 'Stand-in approvals had no (or stale) per-card limits, so unreconciled exposure exceeded risk appetite.' },
      { id: 'writeP99Ms', label: 'Ledger write latency p99', unit: 'ms', cmp: 'lte', target: 250,
        failCause: 'Synchronous cross-region round trips and extra coordination pushed write p99 beyond 250 ms.' }
    ],
    slots: [
      {
        id: 'ledger_replication', label: 'Ledger replication',
        options: [
          {
            id: 'async_cross_region', label: 'Asynchronous cross-region replication',
            detail: 'Primary commits locally and ships the WAL to the standby region in the background.',
            metricsDelta: { rpoSeconds: 45 },
            riskNote: 'Fast writes, but acknowledged commits inside the lag window are lost when the primary dies.',
            incident: 'The standby is 45 s behind when the primary dies: 45 s of acknowledged transfers are gone.'
          },
          {
            id: 'quorum_2_of_3', label: 'Synchronous quorum replication (2 of 3 regions)',
            detail: 'A commit is acknowledged once a majority of regions has it; any single region can be lost.',
            metricsDelta: { writeP99Ms: 70 },
            riskNote: 'Adds the round trip to the nearest second region on every write; needs a consensus-style leader and fencing.',
            incident: 'Two of three regions hold every acknowledged commit: the survivors lose nothing.'
          },
          {
            id: 'sync_all_regions', label: 'Synchronous replication to all regions',
            detail: 'A commit is acknowledged only when every region has it.',
            metricsDelta: { writeP99Ms: 180, rtoSeconds: 420 },
            riskNote: 'RPO=0 but availability suffers: with a region down, writes block until someone reconfigures membership.',
            incident: 'Writes stall because the dead region can never acknowledge; recovery waits for a manual membership change.'
          }
        ]
      },
      {
        id: 'failover_control', label: 'Failover control & traffic cutover',
        options: [
          {
            id: 'manual_runbook', label: 'Manual runbook, on-call promotes the standby',
            detail: 'A human reads the runbook, checks lag, promotes and repoints traffic.',
            metricsDelta: { rtoSeconds: 1800 },
            riskNote: 'Safe in theory, slow in practice; the incident happens at 3am.',
            incident: 'The on-call engineer needs 30 minutes to confirm the region is really gone and run the promotion steps.'
          },
          {
            id: 'auto_promote_no_fencing', label: 'Automatic promotion, no fencing',
            detail: 'Health checks promote the standby automatically, but the old primary is not prevented from writing.',
            metricsDelta: { rtoSeconds: 25, splitBrainWrites: 14 },
            riskNote: 'Fast, but a partitioned old primary can still accept writes: split-brain.',
            incident: 'The old primary is partitioned, not dead; it keeps committing while the new primary accepts writes too: 14 conflicting writes.'
          },
          {
            id: 'auto_promote_fenced_dns_ttl', label: 'Fenced promotion, DNS failover (TTL 300 s)',
            detail: 'Epoch-based fencing, but clients find the new region through DNS records cached for five minutes.',
            metricsDelta: { rtoSeconds: 330, writeP99Ms: 5 },
            riskNote: 'Correct but slow: resolvers and mobile clients ignore your TTL intentions.',
            incident: 'The ledger is healthy after 35 s, but clients keep hitting the dead region for five minutes because of cached DNS.'
          },
          {
            id: 'auto_promote_fenced_epoch_glb', label: 'Fenced promotion (epoch/lease) + global load balancer health checks',
            detail: 'A quorum store issues a new epoch; storage rejects lower epochs; a global LB steers traffic on health checks within seconds.',
            metricsDelta: { rtoSeconds: 35, writeP99Ms: 5 },
            riskNote: 'More moving parts: test the fencing path in game days, not just the happy path.',
            incident: 'A new epoch is issued, the old primary is fenced off, and the global LB moves traffic within seconds.'
          }
        ]
      },
      {
        id: 'card_stand_in', label: 'Card authorisation while the ledger is unavailable',
        options: [
          {
            id: 'stand_in_offline_limits', label: 'Stand-in Processing inside offline limits',
            detail: 'Approve taps within per-card limits (contactless cap, daily cap, velocity checks) on cached risk data; reconcile after failover.',
            metricsDelta: { cardDeclinePct: 4, standInExposureK: 18 },
            riskNote: 'Bounded exposure, but limits must be fresh enough and reconciliation must be reliable.',
            incident: 'Small taps keep working inside offline limits: 4% of taps decline, £18k of exposure to reconcile.'
          },
          {
            id: 'hard_decline_all', label: 'Hard-decline every tap until the ledger is back',
            detail: 'If the ledger cannot confirm balance, decline.',
            metricsDelta: { cardDeclinePct: 100 },
            riskNote: 'Zero financial exposure and zero customer trust: every coffee and Tube tap fails.',
            incident: 'Every tap is declined for the whole failover; support lines melt and social media lights up.'
          },
          {
            id: 'stand_in_unbounded', label: 'Approve everything while degraded',
            detail: 'Stand-in with no limits to keep the experience smooth.',
            metricsDelta: { standInExposureK: 480 },
            riskNote: 'Frictionless, and a gift to fraudsters: unbounded approvals on stale data.',
            incident: 'Fraudsters notice the open window; £480k of approvals land with no reliable balance behind them.'
          }
        ]
      },
      {
        id: 'inflight_payments', label: 'In-flight payments at the moment of failover',
        options: [
          {
            id: 'blind_client_retry', label: 'Clients retry blindly against the new region',
            detail: 'Apps and partners re-send whatever failed.',
            metricsDelta: { inFlightAnomalies: 210 },
            riskNote: 'The new region cannot tell a retry from a new payment: duplicates.',
            incident: 'Retries of payments that actually committed arrive at the new region as fresh requests: 210 duplicates.'
          },
          {
            id: 'fail_closed_drop', label: 'Drop everything in flight and tell users to retry',
            detail: 'Fail closed: any request that cannot be proven complete is dropped.',
            metricsDelta: { inFlightAnomalies: 95 },
            riskNote: 'Avoids duplicates but leaves ambiguous outcomes: money may have moved without the user knowing.',
            incident: 'Customers see errors for transfers that did succeed; 95 payments are in an unknown state for hours.'
          },
          {
            id: 'idempotent_replay_with_replicated_holds', label: 'Replicated idempotency keys + holds; retries replay the stored outcome',
            detail: 'Idempotency keys and holds are written in the same replicated ledger transaction; a retry returns the stored response.',
            metricsDelta: { writeP99Ms: 8 },
            riskNote: 'Requires keys to be retained for the retry horizon and replicated synchronously with the ledger rows.',
            incident: 'A retried transfer finds its idempotency key in the promoted ledger and replays the stored response: no duplicates, no drops.'
          }
        ]
      }
    ],
    interactions: [
      {
        id: 'stale_standby_promotion',
        when: {
          ledger_replication: 'async_cross_region',
          failover_control: ['auto_promote_no_fencing', 'auto_promote_fenced_dns_ttl', 'auto_promote_fenced_epoch_glb']
        },
        delta: { inFlightAnomalies: 120 },
        log: 'The promoted standby is 45 s behind: balances jump backwards and in-flight payments cannot be matched to ledger state.'
      },
      {
        id: 'retries_hit_two_primaries',
        when: { failover_control: 'auto_promote_no_fencing', inflight_payments: 'blind_client_retry' },
        delta: { splitBrainWrites: 20 },
        log: 'Blind retries land on both live primaries: the same payment is committed twice in two regions.'
      },
      {
        id: 'stale_limits_after_failover',
        when: { card_stand_in: 'stand_in_offline_limits', ledger_replication: 'async_cross_region' },
        delta: { standInExposureK: 40 },
        log: 'Offline limits are evaluated against stale balances; reconciliation uncovers extra exposure after the standby catches up.'
      }
    ],
    passRootCause: 'Nothing was lost or duplicated: quorum replication gave RPO=0, an epoch-fenced promotion with global LB cutover kept RTO inside two minutes without split-brain, Stand-in Processing kept taps working inside offline limits, and replicated idempotency keys made retries safe.',
    passTakeaway: 'Staff answer: 2-of-3 synchronous quorum for RPO=0, fencing epochs against split-brain, GLB health-check cutover rather than DNS TTL, bounded Stand-in Processing, and idempotent replay of in-flight payments. Quote RPO/RTO numbers and the write-latency price you paid.',
    failTakeaway: 'Separate the three questions: how much data survives (RPO), how long writes are unavailable (RTO), and how you keep two writers from existing at once (fencing). Then cover the customer-facing degradation (stand-in) and in-flight idempotency.'
  })
];

function defineLab(spec) {
  return {
    ...spec,
    evaluate(config) {
      return evaluateChaosLab(spec.id, config);
    }
  };
}

const stamp = (minutes) => 'T+' + String(minutes).padStart(2, '0') + ':00';

function ruleMatches(when, config) {
  return Object.keys(when).every((slotId) => {
    const wanted = when[slotId];
    return Array.isArray(wanted) ? wanted.includes(config[slotId]) : wanted === config[slotId];
  });
}

/**
 * Pure, deterministic chaos-lab scorer.
 * config maps slotId -> optionId. Metric = baseline + sum(option deltas) + sum(matching interaction deltas).
 * Throws on an unknown labId; returns passed:false with missingSlots for incomplete configs.
 */
export function evaluateChaosLab(labId, config) {
  const lab = CHAOS_LABS.find((entry) => entry.id === labId);
  if (!lab) throw new Error('Unknown chaos lab: ' + labId);
  const cfg = config && typeof config === 'object' ? config : {};

  const picked = [];
  const missingSlots = [];
  for (const slot of lab.slots) {
    const option = slot.options.find((candidate) => candidate.id === cfg[slot.id]);
    if (option) picked.push({ slot, option });
    else missingSlots.push(slot.id);
  }
  if (missingSlots.length) {
    return {
      passed: false,
      metrics: [],
      incidentLog: [stamp(0) + '  ALERT — ' + lab.alertLine, stamp(1) + '  CONFIG INCOMPLETE — choose an option for: ' + missingSlots.join(', ')],
      rootCauseSummary: 'The architecture review cannot run until every decision slot has a choice.',
      staffTakeaway: 'Staff engineers commit to a full design before the incident, then explain the trade-off of each choice.',
      missingSlots,
      risks: []
    };
  }

  const totals = { ...lab.baseline };
  const incidentLog = [stamp(0) + '  ALERT — ' + lab.alertLine];
  picked.forEach(({ slot, option }, index) => {
    for (const [metric, delta] of Object.entries(option.metricsDelta)) totals[metric] = (totals[metric] || 0) + delta;
    incidentLog.push(stamp(2 + index * 3) + '  ' + slot.label + ' → ' + option.label + ': ' + option.incident);
  });
  const firedRules = lab.interactions.filter((rule) => ruleMatches(rule.when, cfg));
  firedRules.forEach((rule, index) => {
    for (const [metric, delta] of Object.entries(rule.delta)) totals[metric] = (totals[metric] || 0) + delta;
    incidentLog.push(stamp(15 + index * 2) + '  COMPOUND FAILURE — ' + rule.log);
  });

  const metrics = lab.metricDefs.map((def) => {
    const value = Math.max(0, Math.round(totals[def.id] || 0));
    const ok = def.cmp === 'lte' ? value <= def.target : value >= def.target;
    return {
      id: def.id,
      label: def.label,
      value,
      target: def.target,
      cmp: def.cmp,
      unit: def.unit,
      ok,
      display: value + ' ' + def.unit,
      targetDisplay: (def.cmp === 'lte' ? '≤ ' : '≥ ') + def.target + ' ' + def.unit
    };
  });
  const failing = metrics.filter((metric) => !metric.ok);
  const passed = failing.length === 0;
  for (const metric of failing) {
    incidentLog.push(stamp(30) + '  SLO BREACH — ' + metric.label + ': ' + metric.display + ' (target ' + metric.targetDisplay + ')');
  }
  if (passed) incidentLog.push(stamp(30) + '  ALL SLOs GREEN — the architecture holds under the incident.');

  const causeById = Object.fromEntries(lab.metricDefs.map((def) => [def.id, def.failCause]));
  return {
    passed,
    metrics,
    incidentLog,
    rootCauseSummary: passed ? lab.passRootCause : failing.map((metric) => causeById[metric.id]).join(' '),
    staffTakeaway: passed ? lab.passTakeaway : lab.failTakeaway,
    missingSlots: [],
    score: metrics.length - failing.length,
    maxScore: metrics.length,
    risks: picked.map(({ slot, option }) => ({ slotId: slot.id, optionId: option.id, riskNote: option.riskNote }))
  };
}

// One known-green configuration per lab (used by tests and the in-game "show me" reveal).
export const PASSING_CHAOS_CONFIGS = {
  lab_acid_ledger: {
    money_fx: 'int_minor_rate_lock',
    auth_hold: 'sync_hold_in_ledger',
    concurrency: 'row_lock_sorted_ids',
    event_publish: 'outbox_cdc'
  },
  lab_exchange_throughput: {
    sequencing: 'single_writer_sequencer',
    clock: 'monotonic_plus_seqno',
    partitioning: 'hot_symbol_isolation',
    journal: 'batched_replicated_log'
  },
  lab_global_dr: {
    ledger_replication: 'quorum_2_of_3',
    failover_control: 'auto_promote_fenced_epoch_glb',
    card_stand_in: 'stand_in_offline_limits',
    inflight_payments: 'idempotent_replay_with_replicated_holds'
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// TRIVIA DECKS — arrays of questions (also reachable as deck.questions).
// ─────────────────────────────────────────────────────────────────────────────
function makeDeck(meta, questions) {
  const deck = questions.slice();
  Object.defineProperties(deck, {
    id: { value: meta.id },
    title: { value: meta.title },
    wingId: { value: meta.wingId },
    hostId: { value: meta.hostId },
    questions: { value: deck }
  });
  return deck;
}

export const TRIVIA_DECKS = {
  deck_atrium: makeDeck(
    { id: 'deck_atrium', title: 'War-Room Trivia · Payments API Foundations', wingId: 'wing_0_atrium', hostId: 'elena' },
    [
      {
        id: 'atr_fx_float',
        prompt: 'A GBP→JPY conversion job sums millions of float64 amounts and reconciliation is off by a few pence against the card-scheme file. What is the root cause and the production-grade fix?',
        companyTag: 'Triple Point · Stripe',
        options: [
          'Rounding-mode mismatch: switch every service to ROUND_HALF_UP and the drift disappears',
          'Binary floating point cannot represent most decimal fractions exactly and FX multiplication compounds the error; store integer minor units (JPY has 0 decimals, GBP 2), keep the rate fixed-point, and round once at a defined boundary',
          'float64 lacks the range for large volumes; upgrade the settlement host to float128',
          'The database column silently truncates decimals; add a CHECK constraint on precision'
        ],
        correctIndex: 1,
        explanation: '0.1 has no exact binary representation, so every addition and multiplication carries a tiny error that accumulates and never reconciles. Use integer minor units with the ISO-4217 exponent (GBP 2, JPY 0, KWD/BHD 3), represent rates as fixed-point or integer ratios, lock the rate at authorisation, round exactly once, and book the remainder to an FX house account.',
        interviewSoundbite: 'Money is an integer count of minor units plus a currency; FX is one multiplication with one explicit rounding step.'
      },
      {
        id: 'atr_idem_ttl',
        prompt: 'Your idempotency-key cache has a 5-minute TTL. A mobile client resumes after 20 minutes offline and retries the same POST /transfers with the same key. What happens, and what is the right design?',
        companyTag: 'Stripe · Triple Point',
        options: [
          'Nothing is wrong: HTTP POST is idempotent by definition, so the retry is safe',
          'Generate a fresh random key for every attempt so the server can tell attempts apart',
          'The key expired, so the retry is treated as new and double-transfers; persist keys with a request fingerprint in the same transaction as the ledger write, keep them for the longest plausible retry horizon (24h or more), and replay the stored response (409 if the body differs)',
          "Lock the customer's account until the original request is known to have finished"
        ],
        correctIndex: 2,
        explanation: 'POST is not idempotent; the key is what makes it so. A short-lived cache loses the record exactly when slow or offline clients retry. The key, fingerprint and response must commit atomically with the money movement, survive at least as long as clients retry, and a reused key with a different body is a client bug: return 409.',
        interviewSoundbite: 'The idempotency record commits with the ledger write; same key and body replays, same key and different body is a 409.'
      },
      {
        id: 'atr_saga_2pc',
        prompt: 'A card payment spans authorise, reserve-funds hold and capture across three services owned by different teams. Why do payment platforms prefer a saga with compensations over two-phase commit here?',
        companyTag: 'Adyen · Triple Point',
        options: [
          '2PC holds locks across network round trips and blocks if the coordinator dies, wrecking availability and throughput; a saga commits each local step and compensates with idempotent void/refund actions, accepting visible intermediate states',
          'Two-phase commit cannot guarantee atomicity, whereas sagas do',
          'Sagas provide serialisable isolation across services, which 2PC does not',
          'Relational databases do not support distributed transactions at all'
        ],
        correctIndex: 0,
        explanation: '2PC does give atomicity but at the price of cross-service locking and a blocking coordinator. A saga trades isolation for availability: each step commits locally, failures trigger compensating actions (void, release hold, refund), and the intermediate states (authorised, held, captured) are first-class in the payment state machine.',
        interviewSoundbite: 'Saga = local commits plus idempotent compensations; you give up isolation, so model the intermediate states explicitly.'
      },
      {
        id: 'atr_pci_token',
        prompt: 'Which design best shrinks PCI DSS scope for a checkout that accepts card numbers?',
        companyTag: 'Stripe · Adyen',
        options: [
          'Encrypt the PAN with AES in the application database and keep the key in an environment variable',
          'Hash the PAN with SHA-256 and store the digest for later matching',
          'Store last-4, expiry and the encrypted CVV so retries can be automated',
          'Capture the PAN in an isolated vault or hosted field, swap it immediately for a random surrogate token, keep keys in an HSM, never log PAN or CVV, and never store the CVV after authorisation'
        ],
        correctIndex: 3,
        explanation: 'A 16-digit PAN with a known BIN and Luhn check has few enough candidates that an unsalted SHA-256 is brute-forceable. Storing the CVV after authorisation is prohibited. Keys in environment variables are not HSM-backed. Tokenising in an isolated vault keeps the rest of your estate out of scope because it only ever sees tokens.',
        interviewSoundbite: 'Minimise where the PAN exists: vault it, tokenise it, and let everything else handle only tokens.'
      }
    ]
  ),
  deck_vault: makeDeck(
    { id: 'deck_vault', title: 'Vault Trivia · Ledgers, Locks & Events', wingId: 'wing_1_vault', hostId: 'marcus' },
    [
      {
        id: 'vlt_write_skew',
        prompt: "Two concurrent transfers each check 'balance(A) + balance(B) >= 100' and then debit different accounts. Both pass under snapshot isolation and the combined balance goes negative. Which anomaly is this and what fixes it?",
        companyTag: 'Coinbase · Triple Point',
        options: [
          'Dirty read: switch to READ COMMITTED',
          'Lost update: add a version column to account A only',
          "Phantom read: PostgreSQL's REPEATABLE READ already prevents it, so no change is needed",
          'Write skew: each transaction reads an overlapping set and writes a different row; use SERIALIZABLE (SSI) with retry, or materialise the conflict with SELECT ... FOR UPDATE on both rows or a parent row'
        ],
        correctIndex: 3,
        explanation: 'Snapshot isolation prevents dirty reads, lost updates on the same row and (in PostgreSQL) phantoms, but not write skew: two transactions validate a constraint spanning rows and then write disjoint rows. Fix with serializable isolation and a retry loop, or lock the rows that carry the constraint so the transactions conflict.',
        interviewSoundbite: 'Constraints spanning multiple rows need serializable isolation or explicit locks; snapshot isolation alone allows write skew.'
      },
      {
        id: 'vlt_deadlock',
        prompt: 'Transfer(A→B) and Transfer(B→A) run concurrently. Each does SELECT ... FOR UPDATE on its source row and then its destination row, and you see sporadic PostgreSQL 40P01 deadlocks. What is the minimal structural fix?',
        companyTag: 'Triple Point · Ramp',
        options: [
          'Acquire row locks in one global order (for example ORDER BY account id, i.e. sorted([from_id, to_id])) regardless of transfer direction, and retry 40P01 a bounded number of times',
          'Increase deadlock_timeout so waiters give up later',
          'Switch the transfers to READ UNCOMMITTED so nobody waits',
          'Add a random sleep before each transfer to desynchronise them'
        ],
        correctIndex: 0,
        explanation: 'A deadlock needs a cycle in the wait-for graph. If every transaction acquires locks in the same total order, no cycle can form. Timeouts and sleeps only change how often it happens; READ UNCOMMITTED does not exist as a distinct level in PostgreSQL and would not protect money anyway.',
        interviewSoundbite: 'A total order on lock acquisition removes circular wait; retries are the safety net, not the fix.'
      },
      {
        id: 'vlt_outbox',
        prompt: 'A payment commits in PostgreSQL and the service then publishes a PaymentCaptured event to Kafka. A crash between the two loses the event. Which design guarantees the event is published if and only if the ledger commit happened?',
        companyTag: 'Triple Point · Stripe Core',
        options: [
          'Publish to Kafka first, then commit; if the commit fails, send a compensating event',
          'Insert an outbox row in the same transaction as the ledger write and let a relay or CDC (for example Debezium) publish it at-least-once, with consumers deduplicating by event id',
          'Wrap the database commit and the Kafka send in a distributed XA transaction held open until both acknowledge',
          'Retry the Kafka send in a tight loop after commit and alert if it fails ten times'
        ],
        correctIndex: 1,
        explanation: 'The outbox turns two writes into one atomic local transaction; publication becomes an idempotent, retryable relay problem. Publishing first creates phantom events, XA reintroduces blocking coordination, and in-process retries die with the process.',
        interviewSoundbite: 'Never dual-write: outbox row in the same transaction, at-least-once relay, idempotent consumers.'
      },
      {
        id: 'vlt_kafka_hot_key',
        prompt: 'A Kafka topic is keyed by merchant_id. One mega-merchant produces 80% of traffic, one partition is hot and consumer lag keeps growing. Ordering is only required per payment_id. What is the best fix?',
        companyTag: 'Robinhood · Triple Point',
        options: [
          'Add more partitions to the topic',
          'Add more consumers to the consumer group',
          'Re-key by payment_id (or account_id), the finest entity that actually needs ordering; if merchant-level ordering is truly required, salt the key into N sub-keys and merge downstream',
          'Set acks=0 so the producer stops waiting on the broker'
        ],
        correctIndex: 2,
        explanation: 'All messages with one key go to one partition, and one partition is consumed by one consumer in a group, so more partitions or consumers cannot split a single hot key. Key by the smallest entity that needs ordering; salting trades ordering for parallelism and needs a downstream merge.',
        interviewSoundbite: 'A hot key cannot be parallelised; change the key to the finest granularity that preserves the ordering you actually need.'
      }
    ]
  ),
  deck_pit: makeDeck(
    { id: 'deck_pit', title: 'Pit Trivia · Matching Engines & Latency', wingId: 'wing_2_pit', hostId: 'priya' },
    [
      {
        id: 'pit_l2_l3',
        prompt: 'What does an L3 (market-by-order) feed provide that an L2 (market-by-price) feed does not?',
        companyTag: 'Citadel · Triple Point Trading',
        options: [
          'More price levels than L2 (deeper than ten levels)',
          'Trades from every other venue, consolidated into one tape',
          "Every individual order's add, modify and cancel with its order id, so queue position and time priority can be reconstructed; L2 only shows aggregate quantity per price level",
          'The same data as L2, just delivered with lower latency'
        ],
        correctIndex: 2,
        explanation: 'L2 aggregates quantity per price. L3 exposes each order, which lets you rebuild the full book, estimate queue position and detect spoofing. Depth and consolidation are separate concepts (L1/L2 depth, consolidated tape).',
        interviewSoundbite: 'L2 is quantity per price; L3 is every order event, which is what a matching engine actually consumes.'
      },
      {
        id: 'pit_clock',
        prompt: 'You time the matching engine as end - start using the wall clock and see negative durations around 02:00. What happened and what should you use?',
        companyTag: 'Citadel · Jane Street',
        options: [
          'NTP or a leap-second adjustment stepped the wall clock backwards; measure durations with a monotonic clock (CLOCK_MONOTONIC, time.perf_counter), order events with sequence numbers rather than timestamps, and use PTP hardware timestamps for cross-host audit',
          'The 32-bit millisecond counter overflowed; widen it to 64 bits',
          'A JVM garbage-collection pause; tune the collector',
          'Hyper-threading skewed the TSC between sibling cores; disable SMT'
        ],
        correctIndex: 0,
        explanation: 'Wall-clock time can jump (NTP slew/step, leap seconds, VM migration). Monotonic clocks never go backwards but are only meaningful within one host. Event ordering should rely on a sequencer, and regulators who need cross-host timestamps use PTP or GPS-disciplined clocks.',
        interviewSoundbite: 'Monotonic clock for durations, sequence numbers for ordering, PTP for cross-host audit.'
      },
      {
        id: 'pit_coordinated_omission',
        prompt: 'Your load generator sends one order, waits for the ack, then sends the next, and reports p99 = 80 µs. In production the p99 during bursts is 4 ms. What is the methodological flaw?',
        companyTag: 'Triple Point Trading · Citadel',
        options: [
          'Too few samples: collect ten times more and the p99 will converge',
          'Coordinated omission: a closed-loop generator slows down when the system stalls and omits the requests that would have queued; use an open-loop constant-rate generator and measure from the intended send time (HdrHistogram correction)',
          'Clock resolution is too coarse for microseconds; switch to a nanosecond timer',
          'The JIT was not warmed up; run a longer warm-up phase'
        ],
        correctIndex: 1,
        explanation: "When the server stalls, a closed-loop client simply stops sending, so the stall is recorded as one slow request instead of the hundreds that real, independent clients would have issued. Open-loop load at a fixed arrival rate, with latency measured from the scheduled send time, exposes the true tail.",
        interviewSoundbite: 'Benchmark open-loop and measure from the intended send time, or your p99 is fiction.'
      },
      {
        id: 'pit_single_writer',
        prompt: 'Why do LMAX-style matching engines run a single-threaded sequencer per symbol instead of fine-grained locking on a shared order book?',
        companyTag: 'Coinbase · Triple Point Trading',
        options: [
          'Python and Java threads cannot safely share a heap',
          'Regulators require exchanges to be single-threaded',
          'Locks cannot protect a priority queue',
          'A single writer removes lock contention and cache-line ping-pong, gives one total order of events, and makes replay deterministic from the input journal; scale out by sharding symbols across cores'
        ],
        correctIndex: 3,
        explanation: 'Matching is inherently sequential per book (price-time priority). A single pinned writer keeps data hot in cache, avoids lock convoys, and makes the book a pure function of its input log, which gives cheap replication, recovery and audit. Throughput scales by symbol sharding, with hot symbols isolated.',
        interviewSoundbite: 'One writer per book: no contention, total order, deterministic replay; scale by sharding symbols.'
      }
    ]
  ),
  deck_spire: makeDeck(
    { id: 'deck_spire', title: 'Spire Trivia · Resilience, Fraud & DR', wingId: 'wing_3_spire', hostId: 'soren' },
    [
      {
        id: 'spr_rpo_rto',
        prompt: 'The primary region replicates asynchronously with about 30 s average lag and automated failover completes in 4 minutes. At 12:00:00 the region is lost. What are the effective RPO and RTO, and what is the ledger-grade change?',
        companyTag: 'Triple Point · Adyen',
        options: [
          'RPO up to about 30 s of acknowledged commits (more during lag spikes), RTO about 4 minutes; for RPO=0 use synchronous quorum replication (for example 2 of 3 regions) and accept the extra write latency',
          'RPO about 4 minutes and RTO about 30 s; add more read replicas',
          'RPO = RTO = 4.5 minutes; shorten the DNS TTL',
          'RPO is 0 because replication is continuous; only RTO matters'
        ],
        correctIndex: 0,
        explanation: 'RPO measures data lost (the replication lag at failure time), RTO measures time to restore service. Asynchronous replication cannot give RPO=0. A majority-quorum commit across regions can, at the cost of an inter-region round trip per write and the need for fencing.',
        interviewSoundbite: 'RPO is data lost, RTO is time down; RPO=0 means synchronous quorum and a latency bill.'
      },
      {
        id: 'spr_fencing',
        prompt: 'The old leader freezes for 40 s (GC or VM pause) while a new leader is elected. It wakes up still believing it holds the lease and writes to storage. How do you make this safe?',
        companyTag: 'Coinbase · Triple Point',
        options: [
          'Use a shorter lease TTL',
          'Have the old leader heartbeat to itself before every write',
          'Issue a monotonically increasing fencing token (epoch) with each lease and make the storage layer reject writes carrying a token lower than the highest it has seen',
          'Synchronise clocks more tightly with NTP so leases expire exactly on time'
        ],
        correctIndex: 2,
        explanation: 'A paused process cannot know it is paused, so no amount of lease tuning or clock accuracy is enough: the check must happen at the resource. A fencing token lets storage reject the zombie leader no matter what it believes.',
        interviewSoundbite: 'Leases tell you who should lead; fencing tokens make storage refuse the one who no longer does.'
      },
      {
        id: 'spr_retry_storm',
        prompt: 'An authorisation dependency is returning 90% errors and every caller retries three times immediately at each of three layers. Which policy stops the retry amplification?',
        companyTag: 'Stripe · Triple Point',
        options: [
          'Retry immediately at every layer: more attempts means more successes',
          'Sleep a fixed one second between retries so callers behave predictably',
          'Raise every timeout to 60 seconds so slow calls can finish',
          'Retry at one layer only with capped exponential backoff and full jitter, enforce a retry budget (for example at most 10% extra traffic) and trip a circuit breaker that fails fast and probes half-open'
        ],
        correctIndex: 3,
        explanation: 'Three layers with three attempts each multiply load 27x on a dependency that is already failing. Fixed sleeps synchronise callers into thundering herds, long timeouts pile up connections. Backoff with jitter spreads the load, a retry budget bounds it, and a breaker lets the dependency recover.',
        interviewSoundbite: 'One retry layer, full jitter, a retry budget, and a circuit breaker.'
      },
      {
        id: 'spr_base_rate',
        prompt: 'Fraud prevalence is 0.1%. A rule flags 1% of all transactions and catches 80% of the fraud. What is the rule\'s precision, and what does it imply?',
        companyTag: 'Triple Point Risk · Plaid',
        options: [
          '80%: four of five flagged transactions are fraud, so auto-decline is safe',
          '8%: per million transactions 800 of the 10,000 flagged are fraud, so 92% of blocks are good customers; use step-up (3-D Secure) and cost-weighted thresholds',
          '0.8%: the rule is useless and should be switched off',
          '1%: precision always equals the flag rate'
        ],
        correctIndex: 1,
        explanation: 'Per million transactions: 1,000 are fraud, the rule flags 10,000 and catches 800 of them. Precision = 800 / 10,000 = 8%. At low base rates even good recall produces mostly false positives, so graduated responses (step-up authentication, review queues) beat blanket declines.',
        interviewSoundbite: 'Recall is not precision: at a 0.1% base rate, an 80%-recall rule that flags 1% of traffic is 92% wrong.'
      }
    ]
  )
};

// ─────────────────────────────────────────────────────────────────────────────
// CAMPAIGN GUIDANCE
// ─────────────────────────────────────────────────────────────────────────────
function toIdSet(value) {
  if (value instanceof Set) return value;
  if (Array.isArray(value)) return new Set(value);
  if (value && typeof value === 'object') return new Set(Object.keys(value).filter((key) => value[key]));
  return new Set();
}

const BONUS_CHALLENGE_IDS = ['py_consistent_hash', 'py_lru_ttl_cache', 'py_ohlcv_watermark'];

const CAMPAIGN_ROUTE = [
  {
    gateId: 'gate_1_perimeter', wingId: 'wing_0_atrium',
    tasks: [
      { kind: 'coding', id: 'py_rate_limiter', entity: 'st_gate1_code', label: 'Perimeter coding test',
        whisper: 'Start at the Perimeter terminal beside the laser curtain: build the token-bucket RateLimiter. Senior loops open with exactly this kind of live-coding warm-up, so narrate your edge cases.' },
      { kind: 'deck', id: 'deck_atrium', entity: 'st_trivia_warroom', label: 'War-Room trivia',
        whisper: "Limiter verified. Now clear Elena's War-Room trivia deck on the east side of the atrium: float drift in FX, idempotency TTLs, saga vs 2PC, PCI tokens." }
    ]
  },
  {
    gateId: 'gate_2_vault', wingId: 'wing_1_vault',
    tasks: [
      { kind: 'lab', id: 'lab_acid_ledger', entity: 'st_lab_acid', label: 'ACID chaos lab',
        whisper: 'Welcome to the Vault. Enter the ACID chaos lab and fix the card-tap meltdown: holds, FX rate locks, sorted lock ordering and the outbox. Marcus can coach you first.' },
      { kind: 'coding', id: 'py_double_entry_ledger', entity: 'st_gate2_code', label: 'Vault door coding test',
        whisper: 'Lab survived. Walk to the terminal beside the hydraulic door and implement the multi-currency atomic Ledger: integer minor units, FX, sorted locks, idempotency and 409s.' }
    ]
  },
  {
    gateId: 'gate_3_airlock', wingId: 'wing_2_pit',
    tasks: [
      { kind: 'lab', id: 'lab_exchange_throughput', entity: 'st_lab_exchange', label: 'Throughput chaos lab',
        whisper: 'You are in the Trading Pit. Run the Market-Open Storm lab: sequencing, clocks, partitioning and journaling for a 1M orders/s engine.' },
      { kind: 'coding', id: 'py_order_book', entity: 'st_gate3_code', label: 'Airlock coding test',
        whisper: 'Matching design approved. Head to the airlock terminal and code the price-time priority OrderBook (heaps, FIFO levels, lazy cancel).' }
    ]
  },
  {
    gateId: 'gate_4_penthouse', wingId: 'wing_3_spire',
    tasks: [
      { kind: 'lab', id: 'lab_global_dr', entity: 'st_lab_dr', label: 'Global DR chaos lab',
        whisper: 'Welcome to the Spire. Survive the region blackout in the Global DR lab: quorum replication, fenced failover, Stand-in Processing, in-flight idempotency.' },
      { kind: 'coding', id: 'py_fraud_ring', entity: 'st_gate4_code', label: 'Glass-door coding test',
        whisper: 'DR holds. Finish at the glass-door terminal: Union-Find fraud rings with a hub-identifier guard.' }
    ]
  }
];

export function getCampaignGuidance(progress = {}) {
  const unlocked = toIdSet(progress.unlockedGates);
  const solved = toIdSet(progress.solvedCoding);
  const labs = toIdSet(progress.passedLabs);
  const decks = toIdSet(progress.clearedDecks);
  const isDone = (task) => (task.kind === 'coding' ? solved : task.kind === 'lab' ? labs : decks).has(task.id);

  for (let index = 0; index < CAMPAIGN_ROUTE.length; index += 1) {
    const leg = CAMPAIGN_ROUTE[index];
    if (unlocked.has(leg.gateId)) continue;
    const gate = GATES.find((entry) => entry.id === leg.gateId);
    const pending = leg.tasks.filter((task) => !isDone(task));
    const base = { phase: 'gate_' + (index + 1), gateId: leg.gateId, targetWingId: leg.wingId };
    if (pending.length) {
      const task = pending[0];
      const stepNumber = leg.tasks.length - pending.length + 1;
      return {
        ...base,
        stepLabel: 'GATE ' + (index + 1) + '/4 · STEP ' + stepNumber + '/' + (leg.tasks.length + 1) + ' — ' + task.label,
        whisper: task.whisper,
        targetEntityId: task.entity
      };
    }
    return {
      ...base,
      stepLabel: 'GATE ' + (index + 1) + '/4 · FINAL STEP — Cross the ' + gate.name,
      whisper: 'Every requirement for the ' + gate.name + ' is met. Walk into it: ' + gate.unlockSub,
      targetEntityId: gate.id
    };
  }

  const bonusLeft = BONUS_CHALLENGE_IDS.filter((id) => !solved.has(id));
  return {
    phase: 'penthouse',
    gateId: null,
    stepLabel: 'FINAL — Hiring-Committee Dossier',
    whisper: 'All four gates are open. Meet Arthur Vance and open the Committee Dossier for your Triple Point-style hiring rubric.' +
      (bonusLeft.length ? ' ' + bonusLeft.length + ' bonus arcade challenge(s) remain; the classic LLD load balancer is the one to rehearse.' : ''),
    targetEntityId: 'st_boss_dossier',
    targetWingId: 'wing_4_penthouse',
    bonusRemaining: bonusLeft
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// HIRING RUBRIC — five Senior FinTech pillars, 20 points each (100 total).
// ─────────────────────────────────────────────────────────────────────────────
const RUBRIC_PILLARS = [
  {
    id: 'payments_ledger', label: 'Payments & Ledger Correctness',
    advice: 'Rehearse idempotency (409), integer minor units, per-currency zero-sum postings and sorted lock ordering.',
    items: [
      { kind: 'coding', id: 'py_rate_limiter', pts: 4, name: 'Token-bucket rate limiter' },
      { kind: 'coding', id: 'py_double_entry_ledger', pts: 6, name: 'Multi-currency atomic ledger' },
      { kind: 'lab', id: 'lab_acid_ledger', pts: 6, name: 'ACID card-tap lab' },
      { kind: 'deck', id: 'deck_atrium', pts: 4, name: 'Atrium trivia' }
    ]
  },
  {
    id: 'exchange_low_latency', label: 'Exchange & Low-Latency Engineering',
    advice: 'Rehearse price-time priority, single-writer sequencers, tail-latency measurement and event-time windows.',
    items: [
      { kind: 'coding', id: 'py_order_book', pts: 6, name: 'Price-time order book' },
      { kind: 'lab', id: 'lab_exchange_throughput', pts: 6, name: 'Throughput lab' },
      { kind: 'coding', id: 'py_ohlcv_watermark', pts: 4, name: 'OHLCV watermark candles' },
      { kind: 'deck', id: 'deck_pit', pts: 4, name: 'Pit trivia' }
    ]
  },
  {
    id: 'resilience_risk', label: 'Resilience, Risk & Global DR',
    advice: 'Rehearse RPO/RTO arithmetic, fencing tokens, Stand-in Processing and base-rate reasoning for fraud rules.',
    items: [
      { kind: 'coding', id: 'py_fraud_ring', pts: 6, name: 'Fraud-ring Union-Find' },
      { kind: 'lab', id: 'lab_global_dr', pts: 8, name: 'Global DR lab' },
      { kind: 'deck', id: 'deck_spire', pts: 6, name: 'Spire trivia' }
    ]
  },
  {
    id: 'lld_data_systems', label: 'LLD & Data-Systems Craft',
    advice: 'Rehearse the ServiceLoadBalancer LLD (O(1) remove, cap, duplicates, HRW), TTL caches, MVCC/write skew and outbox.',
    items: [
      { kind: 'coding', id: 'py_consistent_hash', pts: 7, name: 'ServiceLoadBalancer LLD' },
      { kind: 'coding', id: 'py_lru_ttl_cache', pts: 5, name: 'LRU + TTL cache' },
      { kind: 'deck', id: 'deck_vault', pts: 8, name: 'Vault trivia' }
    ]
  }
];

const RUBRIC_TOTAL_ITEMS = RUBRIC_PILLARS.reduce((sum, pillar) => sum + pillar.items.length, 0);

export function evaluateHiringRubric(progress = {}) {
  const unlocked = toIdSet(progress.unlockedGates);
  const solved = toIdSet(progress.solvedCoding);
  const labs = toIdSet(progress.passedLabs);
  const decks = toIdSet(progress.clearedDecks);
  const hintsUsed = Math.max(0, Number(progress.hintsUsed) || 0);
  const failedAttempts = Math.max(0, Number(progress.failedAttempts) || 0);
  const isDone = (item) => (item.kind === 'coding' ? solved : item.kind === 'lab' ? labs : decks).has(item.id);

  let completed = 0;
  const dimensions = RUBRIC_PILLARS.map((pillar) => {
    const done = pillar.items.filter(isDone);
    const missing = pillar.items.filter((item) => !isDone(item));
    completed += done.length;
    return {
      id: pillar.id,
      label: pillar.label,
      score: done.reduce((sum, item) => sum + item.pts, 0),
      max: 20,
      rationale: missing.length === 0
        ? 'All cleared: ' + done.map((item) => item.name).join(', ') + '.'
        : 'Cleared ' + done.length + '/' + pillar.items.length + '. Missing: ' + missing.map((item) => item.name).join(', ') + '. ' + pillar.advice
    };
  });

  const gatesOpen = GATES.filter((gate) => unlocked.has(gate.id)).length;
  const penalty = Math.min(8, Math.floor(hintsUsed / 3) + Math.floor(failedAttempts / 8));
  const efficiency = Math.max(0, Math.round((8 * completed) / RUBRIC_TOTAL_ITEMS) - penalty);
  dimensions.push({
    id: 'staff_judgment',
    label: 'Staff Judgment & Execution Discipline',
    score: gatesOpen * 3 + efficiency,
    max: 20,
    rationale: gatesOpen + '/4 gates opened (3 points each). Execution efficiency ' + efficiency + '/8: ' + completed + '/' + RUBRIC_TOTAL_ITEMS +
      ' items cleared, ' + hintsUsed + ' hints used, ' + failedAttempts + ' failed attempts.'
  });

  const total = dimensions.reduce((sum, dimension) => sum + dimension.score, 0);
  const max = dimensions.reduce((sum, dimension) => sum + dimension.max, 0);
  let band = 'NO HIRE · KEEP TRAINING';
  let bandId = 'no_hire';
  if (total >= 90) { band = 'STAFF · STRONG HIRE'; bandId = 'staff_strong_hire'; }
  else if (total >= 78) { band = 'SENIOR · HIRE'; bandId = 'senior_hire'; }
  else if (total >= 62) { band = 'SENIOR · LEAN HIRE'; bandId = 'senior_lean_hire'; }
  else if (total >= 40) { band = 'MID · NEEDS ANOTHER LOOP'; bandId = 'needs_another_loop'; }

  const ranked = dimensions.slice().sort((a, b) => b.score / b.max - a.score / a.max);
  const strongest = ranked[0];
  const weakest = ranked[ranked.length - 1];
  return {
    band,
    bandId,
    total,
    max,
    summary: band + ': ' + total + '/' + max + '. Strongest pillar: ' + strongest.label + ' (' + strongest.score + '/' + strongest.max +
      '). Weakest: ' + weakest.label + ' (' + weakest.score + '/' + weakest.max + '). ' + completed + '/' + RUBRIC_TOTAL_ITEMS + ' curriculum items cleared.',
    dimensions,
    completedItems: completed,
    totalItems: RUBRIC_TOTAL_ITEMS
  };
}

// Convenience lookups for world.js / app.js.
export const getPythonChallenge = (id) => PYTHON_CHALLENGES.find((challenge) => challenge.id === id) || null;
export const getChaosLab = (id) => CHAOS_LABS.find((lab) => lab.id === id) || null;
export const getTriviaDeck = (id) => TRIVIA_DECKS[id] || null;
export const getStation = (id) => STATIONS.find((station) => station.id === id) || null;
export const getGate = (id) => GATES.find((gate) => gate.id === id) || null;
export const getNpc = (id) => CAST.find((npc) => npc.id === id) || null;
