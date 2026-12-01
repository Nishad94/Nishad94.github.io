// Root Cause Wilds · Episode 1 — pure, dependency-free scenario data and grading.

export const GAME_META = {
  title: 'Root Cause Wilds',
  episode: 'Episode 1 · The $1.8M/Min Phantom Charge',
  tagline: 'Explore a sunlit fintech campus, cross-examine domain specialists, and untangle a multimillion-dollar Sev-1 without interview stress.',
  route: '/sev1/',
  defaultWorkersAiEndpoint: 'https://nishad-sev1-ai.nishad-dawkhar94.workers.dev/chat',
  initialExposureMillions: 3.6,
  burnPerRiskyActionMillions: 1.8,
  realtimeBurnPerSecondMillions: 0.03,
  legitimateGmvPerMinMillions: 3.2
};

export const ZONES = {
  courtyard: {
    id: 'courtyard',
    name: 'Willow Courtyard & Fountain Plaza',
    shortName: 'Courtyard',
    color: '#6ee7b7',
    position: { x: 0, z: 2 },
    radius: 13,
    description: 'Sunlit park plaza with trees, pond fountain, espresso benches, and roaming campus pets.'
  },
  kafka_pavilion: {
    id: 'kafka_pavilion',
    name: 'Kafka Streaming Pavilion',
    shortName: 'Kafka Pavilion',
    color: '#38bdf8',
    position: { x: -20, z: -8 },
    radius: 10,
    description: 'Open-arch glass pavilion housing the 12-partition payments.authorize broker cluster.'
  },
  payments_pavilion: {
    id: 'payments_pavilion',
    name: 'Payments & Gateway Hall',
    shortName: 'Payments Hall',
    color: '#fbbf24',
    position: { x: 20, z: -8 },
    radius: 10,
    description: 'Warm timber-and-glass hall running checkout workers and StripeNet gateway adapters.'
  },
  command_terrace: {
    id: 'command_terrace',
    name: 'Ledger & Incident Command Terrace',
    shortName: 'Command Terrace',
    color: '#c084fc',
    position: { x: 0, z: -22 },
    radius: 11,
    description: 'Elevated north deck overlooking the trees with PostgreSQL ledger consoles and the Sev-1 Mitigation Deck.'
  }
};

export const CLUES = {
  db_pool_poll_timeout: {
    id: 'db_pool_poll_timeout',
    title: 'Pool Saturation Blew the Poll Deadline',
    slotTag: 'trigger',
    category: 'ledger',
    summary: 'PgBouncer connection pool hit 100% saturation from an unindexed reconciliation scan, spiking per-message DB/gateway handling to ~4.2s so a 10-message Kafka poll batch (~42s) breached max.poll.interval.ms = 30000.',
    takeaway: 'Slow downstream dependencies silently stretch the time between poll() calls: batch size × per-message latency must stay under max.poll.interval.ms.'
  },
  kafka_rebalance_redelivery: {
    id: 'kafka_rebalance_redelivery',
    title: 'Rebalance Fenced Consumers and Replayed the Batch',
    slotTag: 'trigger',
    category: 'kafka',
    summary: 'Breaching max.poll.interval.ms caused the broker coordinator to fence out consumers before offset commit and reassign partitions, replaying the uncommitted batch (at-least-once delivery).',
    takeaway: 'At-least-once delivery means a replay is expected behavior; the consumer, not the broker, must make the side effect safe to repeat.'
  },
  broken_idempotency_uuid: {
    id: 'broken_idempotency_uuid',
    title: 'Hotfix #4812 Randomized the Idempotency Key',
    slotTag: 'amplification',
    category: 'payments',
    summary: 'Hotfix PR #4812 changed X-Idempotency-Key from deterministic pay_${payment_intent_id} to pay_${payment_intent_id}_${attempt_uuid}, defeating StripeNet\'s deduplication so every replayed Kafka event created a new card charge!',
    takeaway: 'An idempotency key must be derived from the business operation, never from the delivery attempt.'
  },
  ledger_missing_unique_guard: {
    id: 'ledger_missing_unique_guard',
    title: 'The Ledger Had No Duplicate Guard',
    slotTag: 'side_effect',
    category: 'ledger',
    summary: 'ledger_captures lacked UNIQUE(payment_intent_id) and checkout carries $3.2M/min legitimate GMV, meaning containment must restore deterministic idempotency + guard writes + reconcile duplicates rather than killing checkout or blind-refunding.',
    takeaway: 'Put the invariant in the datastore: a unique constraint is the last line of defense when application-level idempotency fails.'
  },
  low_5xx_paradox: {
    id: 'low_5xx_paradox',
    title: 'The Low-5xx Paradox',
    slotTag: 'context',
    category: 'finance',
    summary: 'HTTP 5xx is 0.2% while duplicate complaints surge — proving this is an asynchronous worker side-effect bug, not a frontend error!',
    takeaway: 'Healthy request metrics do not prove healthy side effects; asynchronous consumers fail outside the request path.'
  },
  dual_capture_trace: {
    id: 'dual_capture_trace',
    title: 'Two 200 OK Captures for One Intent',
    slotTag: 'amplification',
    category: 'payments',
    summary: 'Gateway trace diff for pi_99421 shows two 200 OK captures (ch_88a1, ch_88b9) 31 seconds apart with different X-Idempotency-Key suffixes.',
    takeaway: 'Diff two requests for the same business intent: any header that differs between retries is a deduplication suspect.'
  },
  gmv_asymmetry_constraint: {
    id: 'gmv_asymmetry_constraint',
    title: 'The $3.2M/Min Asymmetry',
    slotTag: 'side_effect',
    category: 'finance',
    summary: 'Halting checkout burns $3.2M/min legitimate GMV and breaches enterprise merchant SLAs; blind auto-refunds risk refunding valid captures twice.',
    takeaway: 'Containment must be sized to the blast radius: stop the bleeding without destroying the healthy revenue stream.'
  },
  offset_autocommit_hazard: {
    id: 'offset_autocommit_hazard',
    title: 'Auto-Commit Trades Duplicates for Data Loss',
    slotTag: 'context',
    category: 'kafka',
    summary: 'Committing Kafka offsets before downstream confirmation converts duplicate-charge risk into silent dropped-payment risk (at-most-once data loss).',
    takeaway: 'Commit offsets only after the side effect is confirmed; moving the commit earlier swaps one failure mode for a quieter, worse one.'
  }
};

export const CODEX_CARDS = [
  {
    id: 'at_least_once_vs_exactly_once',
    number: '01',
    title: 'At-Least-Once Delivery ≠ Exactly-Once Side Effects',
    domain: 'Distributed Systems',
    level: 'Senior',
    mentalModel: 'A broker can promise that a message is delivered at least once. It cannot promise that your consumer\'s side effect (a card charge, an email, a ledger row) happens only once. Exactly-once effects are built by the consumer: deterministic idempotency keys plus a durable dedupe record.',
    productionTrap: 'Assuming "Kafka handles duplicates" and letting every replay trigger a real-world action. A rebalance, crash, or timeout is enough to deliver the same event twice.',
    interviewSoundbite: 'Delivery semantics are a transport property; exactly-once effects are an application property. I make the handler idempotent so replays are harmless.'
  },
  {
    id: 'kafka_poll_vs_heartbeat',
    number: '02',
    title: 'Kafka `max.poll.interval.ms` vs `session.timeout.ms`',
    domain: 'Kafka',
    level: 'Senior',
    mentalModel: 'Heartbeats run on a background thread and prove the process is alive (session.timeout.ms). max.poll.interval.ms proves the application loop is making progress between poll() calls. A healthy-looking process can still be evicted for processing too slowly.',
    productionTrap: 'Raising session.timeout.ms to fix a rebalance storm. The member is evicted for poll latency, so the real fix is smaller batches (max.poll.records), faster downstream calls, or moving slow work off the poll thread.',
    interviewSoundbite: 'Session timeout is liveness, poll interval is progress. Batch size times per-record latency must stay comfortably under the poll deadline.'
  },
  {
    id: 'idempotency_key_design',
    number: '03',
    title: 'Deterministic Idempotency Keys Across Retries',
    domain: 'Payments',
    level: 'Staff',
    mentalModel: 'The key names the business operation ("charge payment intent X"), so every retry, replay, and redelivery of that operation presents the same key and the gateway returns the original result.',
    productionTrap: 'Salting the key with a UUID, timestamp, or attempt counter. Each attempt then looks like a brand-new operation and the dedupe window never matches.',
    interviewSoundbite: 'Derive the key from the intent, never from the attempt. If a retry changes the key, it is not a retry; it is a second charge.'
  },
  {
    id: 'transactional_outbox_ledger',
    number: '04',
    title: 'Database Constraints & Idempotent Consumers',
    domain: 'Data Integrity',
    level: 'Staff',
    mentalModel: 'Application checks race; constraints do not. A UNIQUE(payment_intent_id) guard plus an idempotent upsert, ideally with a transactional outbox for downstream events, makes duplicates structurally impossible to record.',
    productionTrap: 'Trusting upstream idempotency alone. When one layer breaks, an unguarded ledger faithfully records every duplicate and makes reconciliation manual.',
    interviewSoundbite: 'Defense in depth: idempotent keys at the edge, a unique constraint at the ledger, and reconciliation as the safety net.'
  },
  {
    id: 'backpressure_pool_sizing',
    number: '05',
    title: 'Connection Pool Saturation & Upstream Amplification',
    domain: 'Reliability',
    level: 'Senior',
    mentalModel: 'A saturated pool turns every query into a queue wait. Latency climbs, deadlines are missed, retries and rebalances add load, and the pool saturates further: a feedback loop that amplifies a small slow query into an outage.',
    productionTrap: 'Adding consumers or retries to "catch up". More concurrency against a saturated shared resource increases wait time and duplicates instead of throughput.',
    interviewSoundbite: 'Shed or shrink load at the bottleneck first. Throttle batch size, kill the offender, and only then scale.'
  },
  {
    id: 'sev1_containment_discipline',
    number: '06',
    title: 'Sev-1 Containment vs. Root-Cause Remediation',
    domain: 'Incident Response',
    level: 'Staff',
    mentalModel: 'Containment stops customer harm with the smallest, most reversible change. Remediation fixes the underlying defect afterward. Good containment preserves healthy traffic and avoids irreversible bulk actions until the data is reconciled.',
    productionTrap: 'Reaching for the biggest lever (global kill-switch, mass refund, broker restarts). Blast-radius-heavy actions add their own incident on top of the original one.',
    interviewSoundbite: 'Stop the bleeding surgically, verify with metrics, then reconcile and fix the root cause. Never make the mitigation larger than the problem.'
  }
];

export const SPECIALISTS = [
  {
    id: 'maya_kafka',
    name: 'Maya Lin',
    role: 'Staff Kafka Engineer',
    badge: 'KAFKA',
    zoneId: 'kafka_pavilion',
    position: { x: -17.5, z: -6 },
    facingYaw: 0.7,
    accentColor: '#38bdf8',
    outfitColor: '#1e3a5f',
    hairColor: '#1f1b24',
    greeting: 'Welcome to the Kafka Pavilion! The payments.authorize group has been rebalancing all night. I know the broker side cold; ask me anything about it.',
    specialtySummary: 'Owns the 12-partition payments.authorize consumer group: offsets, rebalances, and delivery semantics.',
    blindSpotHint: 'Maya assumes whatever consumes a replayed event is safe to run twice, and cannot see why consumers get slow.',
    topics: [
      {
        id: 'rebalance_loop',
        label: 'Why does the group keep rebalancing?',
        response: 'Heartbeats are fine, so nobody is crashing. The consumers are being evicted for not calling poll() within max.poll.interval.ms, which is 30 seconds. Each member pulls a batch of 10 and commits only after the whole batch is processed. Something downstream has become slow enough that the loop misses its deadline. I can see the symptom, not the cause.',
        unlocksCodexId: 'kafka_poll_vs_heartbeat'
      },
      {
        id: 'replay_safety',
        label: 'Is replaying a batch safe for payments?',
        response: 'Kafka\'s contract is at-least-once, so replays are normal after a rebalance. The payment worker is supposed to cope with that. That is Devon\'s territory in the Payments Hall, so go check how the worker behaves on a replay.'
      },
      {
        id: 'commit_strategy',
        label: 'Could we change when offsets are committed?',
        requiresClueId: 'kafka_rebalance_redelivery',
        response: 'Good instinct to ask, and a classic trap. Committing before the gateway confirms stops the replays, but if a worker dies mid-batch those payments are simply never retried. You would swap duplicate charges for silently dropped ones. Commit after the side effect, always.',
        unlocksClueId: 'offset_autocommit_hazard'
      },
      {
        id: 'aha_replay_contract',
        label: 'Devon\'s key changed per attempt. Does that matter to you?',
        requiresClueId: 'broken_idempotency_uuid',
        response: 'Oh. Oh no. That is the missing link. I have been treating redelivery as a harmless, expected event, and it is, but only if the consumer\'s effect is idempotent. My broker kept its promise; the worker broke its half of the contract.',
        unlocksCodexId: 'at_least_once_vs_exactly_once'
      }
    ],
    clueReactions: {
      db_pool_poll_timeout: {
        response: 'That is the number I was missing! 10 messages at ~4.2 seconds each is about 42 seconds, comfortably past my 30 second deadline. That is precisely why the coordinator fences consumers and replays the uncommitted batch. Write that up as the redelivery mechanism.',
        unlocksClueId: 'kafka_rebalance_redelivery'
      },
      broken_idempotency_uuid: {
        response: 'A per-attempt UUID in the key? Then every replay I deliver looks brand new to StripeNet. Redelivery is expected behavior; the worker must make it harmless.',
        unlocksCodexId: 'at_least_once_vs_exactly_once'
      },
      low_5xx_paradox: {
        response: 'Low 5xx fits what I see: the HTTP calls succeed, they are just slow and repeated. The problem lives in the consumer loop, not the checkout frontend.'
      },
      gmv_asymmetry_constraint: {
        response: 'That explains why pausing the consumer group outright would hurt. Throttling the batch size is much gentler than stopping everything.'
      }
    }
  },
  {
    id: 'devon_payments',
    name: 'Devon Brooks',
    role: 'Senior Payments Engineer',
    badge: 'PAYMENTS',
    zoneId: 'payments_pavilion',
    position: { x: 17.5, z: -6 },
    facingYaw: -0.7,
    accentColor: '#fbbf24',
    outfitColor: '#92400e',
    hairColor: '#3b2314',
    greeting: 'Hey! Devon from Payments. Gateway latency has been ugly since midnight. I ship the checkout workers and the StripeNet adapter, so ask away.',
    specialtySummary: 'Owns the checkout worker and the StripeNet gateway adapter, including retries and headers.',
    blindSpotHint: 'Devon trusts that his retry headers make replays safe and does not know the worker is being fed the same event repeatedly.',
    topics: [
      {
        id: 'gateway_latency',
        label: 'What is going on with gateway latency?',
        response: 'Each authorize call has crept up to about 4.2 seconds. Retries carry an X-Idempotency-Key, so slow calls should never double-bill anyone. I do not know where the slowness comes from; my adapter just waits longer.'
      },
      {
        id: 'stripenet_dedupe',
        label: 'How does StripeNet deduplicate requests?',
        response: 'If StripeNet sees the same idempotency key again inside its window, it returns the original charge instead of creating a new one. The key is everything: same key means same charge, different key means a brand-new charge.',
        unlocksCodexId: 'idempotency_key_design'
      },
      {
        id: 'hotfix_changelog',
        label: 'What changed in last night\'s hotfix?',
        requiresClueId: 'dual_capture_trace',
        response: 'Two captures with different key suffixes... that is my PR #4812. To stop a stuck-key bug I changed the key from pay_${payment_intent_id} to pay_${payment_intent_id}_${attempt_uuid}. I thought a fresh key per attempt was safer. It means a replayed event can never match the earlier charge. That is on me.',
        unlocksClueId: 'broken_idempotency_uuid'
      },
      {
        id: 'why_slow_gateway',
        label: 'Could the slowness be on our side of the call?',
        requiresClueId: 'db_pool_poll_timeout',
        response: 'Good catch. My span includes time spent waiting on a pooled database connection before the call even leaves the building. If that pool is saturated, the 4.2 seconds is queueing, not StripeNet being slow.'
      }
    ],
    clueReactions: {
      kafka_rebalance_redelivery: {
        response: 'Wait. If Kafka replays the batch and my worker sends a different key each time, that is exactly how one intent gets charged repeatedly. Check the hotfix I merged last night; the key now contains a random attempt UUID.',
        unlocksClueId: 'broken_idempotency_uuid'
      },
      low_5xx_paradox: {
        response: 'That tracks. My calls return 200 OK, they just return it twice for the same intent. The errors never show up in 5xx dashboards.'
      },
      offset_autocommit_hazard: {
        response: 'And auto-committing would not even fix my side: HTTP-level retries would still carry fresh keys. It trades one bug for two.'
      },
      ledger_missing_unique_guard: {
        response: 'So the ledger would happily record both captures. I always assumed the key alone protected us, but I should not have been the only line of defense.'
      },
      gmv_asymmetry_constraint: {
        response: 'Right, flipping checkout off kills every healthy payment too. I would rather restore my deterministic key than switch the whole hall off.'
      }
    }
  },
  {
    id: 'priya_pm',
    name: 'Priya Nair',
    role: 'Finance Product Manager',
    badge: 'FINANCE',
    zoneId: 'courtyard',
    position: { x: -5.5, z: 6.5 },
    facingYaw: 0.45,
    accentColor: '#6ee7b7',
    outfitColor: '#065f46',
    hairColor: '#241512',
    greeting: 'Hi! Priya here. I translate engineering symptoms into dollars. Grab a seat by the fountain and tell me what you need to know.',
    specialtySummary: 'Quantifies customer and merchant impact: exposure per minute, SLAs, and refund risk.',
    blindSpotHint: 'Priya knows what the incident costs, not how it works; she cannot say which system is at fault.',
    topics: [
      {
        id: 'exposure_math',
        label: 'How bad is the exposure right now?',
        response: 'Duplicate card holds are accumulating at roughly $1.8M every minute. Support queues are filling with "you charged me twice" tickets, and finance wants a number for the board within the hour.'
      },
      {
        id: 'kill_switch_cost',
        label: 'Can we just flip the checkout kill-switch?',
        response: 'Please do not do that casually. Legitimate checkout carries about $3.2M per minute, and enterprise merchants have SLAs we would breach within minutes. Stopping checkout costs more per minute than the duplicates do.',
        unlocksClueId: 'gmv_asymmetry_constraint'
      },
      {
        id: 'complaint_pattern',
        label: 'Why are people complaining if errors are so low?',
        requiresClueId: 'low_5xx_paradox',
        response: 'That is exactly what confused me. The complaints are about successful charges, not failed ones. Customers see two valid confirmations and two holds, so whatever is happening is not a checkout error screen.'
      },
      {
        id: 'blind_refund_risk',
        label: 'Could we refund everyone from the last hour?',
        requiresClueId: 'gmv_asymmetry_constraint',
        response: 'Only if each refund is matched to a confirmed duplicate. A blanket refund would also return valid captures, and some customers would be refunded twice. We need reconciliation to tell us which charge is the real one before any money moves.',
        unlocksCodexId: 'sev1_containment_discipline'
      }
    ],
    clueReactions: {
      dual_capture_trace: {
        response: 'Two 200 OK captures 31 seconds apart: that is precisely the pair of line items on the angry customers\' statements. Good evidence to hand to engineering.'
      },
      kafka_rebalance_redelivery: {
        response: 'So the same payment event is being handled repeatedly. That would explain why duplicates scale with traffic rather than with errors.'
      },
      db_pool_poll_timeout: {
        response: 'A nightly reconciliation job is hurting live checkout? I will flag that to the scheduling owners. Retiming it is a business decision I can push.'
      },
      broken_idempotency_uuid: {
        response: 'So it is a regression from last night\'s hotfix, not customer behavior. I can message merchants with an honest root cause once engineering confirms containment.'
      },
      ledger_missing_unique_guard: {
        response: 'If the ledger could have blocked the second capture, finance reconciliation would be a lot easier. Please add that guard.'
      }
    }
  },
  {
    id: 'carlos_sre',
    name: 'Carlos Vega',
    role: 'Principal SRE & Ledger Architect',
    badge: 'SRE',
    zoneId: 'command_terrace',
    position: { x: -5.0, z: -21.0 },
    facingYaw: 0.2,
    accentColor: '#c084fc',
    outfitColor: '#4c1d95',
    hairColor: '#111827',
    greeting: 'Carlos, Principal SRE. I run the incident desk and own the ledger schema. Tell me what you have found and I will tell you what the infrastructure thinks.',
    specialtySummary: 'Owns the PostgreSQL ledger, connection pooling, and the Sev-1 mitigation deck.',
    blindSpotHint: 'Carlos sees database load clearly but has not looked at what the payment worker sends to the gateway.',
    topics: [
      {
        id: 'pool_pressure',
        label: 'What is the database doing right now?',
        response: 'PgBouncer is at 100% of its pool. A reconciliation scan that someone shipped without an index is holding connections for seconds at a time, so every other query waits in line. Anything that touches the database right now is slow.',
        unlocksClueId: 'db_pool_poll_timeout',
        unlocksCodexId: 'backpressure_pool_sizing'
      },
      {
        id: 'ledger_guard',
        label: 'Did the ledger catch the second capture?',
        requiresClueId: 'dual_capture_trace',
        response: 'Let me look... no. ledger_captures has no UNIQUE(payment_intent_id). Two captures for the same intent are simply two rows. The guard was always supposed to be there as a backstop and it is missing.',
        unlocksClueId: 'ledger_missing_unique_guard'
      },
      {
        id: 'containment_order',
        label: 'How should containment be sequenced?',
        requiresClueId: 'gmv_asymmetry_constraint',
        response: 'Smallest reversible change first: restore the deterministic key, shrink the poll batch and kill the scan so the loop stops missing deadlines, then reconcile existing duplicate captures and enforce UNIQUE(payment_intent_id) so duplicates can never be inserted again. Keep checkout up the whole time.',
        unlocksCodexId: 'sev1_containment_discipline'
      },
      {
        id: 'constraint_design',
        label: 'How do we stop this class of bug for good?',
        requiresClueId: 'ledger_missing_unique_guard',
        response: 'A unique constraint, an idempotent upsert for the capture write, and ideally an outbox so downstream events only fire for committed rows. Then reconciliation becomes a safety net instead of a daily chore.',
        unlocksCodexId: 'transactional_outbox_ledger'
      }
    ],
    clueReactions: {
      broken_idempotency_uuid: {
        response: 'A random attempt UUID in the key means nothing upstream can deduplicate, and my ledger does not check either. Now I understand why duplicate rows exist at all. Add a UNIQUE(payment_intent_id) guard.',
        unlocksClueId: 'ledger_missing_unique_guard'
      },
      kafka_rebalance_redelivery: {
        response: 'That fits the pool story: slow queries stretch the batch past the poll deadline, and the coordinator replays it. The pool is the upstream trigger.'
      },
      low_5xx_paradox: {
        response: 'The database is not erroring either; it is just slow. Low 5xx and high latency together point to queueing rather than failure.'
      },
      offset_autocommit_hazard: {
        response: 'Agreed. I would rather have a duplicate I can reconcile than a payment I cannot see. Never trade visible failures for silent ones.'
      }
    }
  }
];

export const STATIONS = [
  {
    id: 'merchant_kiosk',
    name: 'Merchant Support Kiosk',
    kind: 'support_terminal',
    zoneId: 'courtyard',
    position: { x: 5.5, z: 6.5 },
    markerColor: '#6ee7b7',
    promptLabel: 'Open Merchant Kiosk',
    summary: 'Live complaint feed and card-hold dashboard for the checkout product.',
    telemetryLines: [
      'checkout.http_5xx_rate ........ 0.2%',
      'support.duplicate_charge_tickets / 10m .. 4,812 (+640%)',
      'checkout.success_rate ......... 99.8%'
    ],
    inspectActions: [
      {
        id: 'read_complaint_feed',
        label: 'Read the complaint feed',
        unlocksClueId: 'low_5xx_paradox',
        resultTitle: 'Complaints Up, Errors Flat',
        resultBody: 'Duplicate-charge tickets are surging, yet HTTP 5xx is only 0.2% and checkout success is 99.8%. Customers are not seeing failures; they are seeing two successful charges. That points away from the frontend and toward an asynchronous worker side effect.'
      },
      {
        id: 'check_card_holds',
        label: 'Check pending card holds',
        requiresClueId: 'low_5xx_paradox',
        resultTitle: 'Holds Cluster Per Intent',
        resultBody: 'Pending holds appear in pairs sharing a payment_intent_id, not randomly across customers. Whatever is repeating is repeating per intent, which is a replay pattern and not double-clicking.'
      }
    ]
  },
  {
    id: 'kafka_rack',
    name: 'payments.authorize Broker Rack',
    kind: 'kafka_console',
    zoneId: 'kafka_pavilion',
    position: { x: -22.5, z: -10.0 },
    markerColor: '#38bdf8',
    promptLabel: 'Inspect Kafka Rack',
    summary: 'Consumer-group and offset console for the 12-partition payments.authorize topic.',
    telemetryLines: [
      'group=payments-authorize-workers members=8 state=PreparingRebalance',
      'rebalances/min ................ 6',
      'max.poll.records=10  max.poll.interval.ms=30000  session.timeout.ms=45000',
      'consumer lag (sum) ............ 18,240'
    ],
    inspectActions: [
      {
        id: 'describe_consumer_group',
        label: 'Describe the consumer group',
        unlocksClueId: 'kafka_rebalance_redelivery',
        unlocksCodexId: 'at_least_once_vs_exactly_once',
        resultTitle: 'Rebalance, Then Replay',
        resultBody: 'Members are being removed for exceeding max.poll.interval.ms. After each rebalance the partitions are reassigned and the last uncommitted batch is delivered again. That is at-least-once delivery working as designed: the redelivered events reach the payment worker a second time.',
        codeSnippet: 'WARN member consumer-7 removed: poll() not called within max.poll.interval.ms=30000\nINFO reassigning partitions 3,7,11 -> resume from last committed offset 884201'
      },
      {
        id: 'inspect_offset_commits',
        label: 'Inspect offset commit settings',
        requiresClueId: 'kafka_rebalance_redelivery',
        unlocksClueId: 'offset_autocommit_hazard',
        unlocksCodexId: 'kafka_poll_vs_heartbeat',
        resultTitle: 'Commit After Processing',
        resultBody: 'Offsets are committed after the batch is processed, which is why a missed deadline causes replays. Enabling auto-commit would stop those replays by committing earlier, but a crash or timeout after that point would lose the payment events entirely: duplicates traded for silent data loss.',
        codeSnippet: 'enable.auto.commit=false\ncommit: after batch handled (manual)'
      }
    ]
  },
  {
    id: 'gateway_trace',
    name: 'StripeNet Gateway Trace Desk',
    kind: 'trace_viewer',
    zoneId: 'payments_pavilion',
    position: { x: 22.5, z: -10.0 },
    markerColor: '#fbbf24',
    promptLabel: 'Open Gateway Trace',
    summary: 'Request traces and diffs for StripeNet capture calls.',
    telemetryLines: [
      'gateway.p99_latency ........... 4,210 ms',
      'captures / min ................ 61,400 (expected ~34,000)',
      'trace.sample pi_99421 ......... 2 captures'
    ],
    inspectActions: [
      {
        id: 'diff_pi_99421',
        label: 'Diff the traces for pi_99421',
        unlocksClueId: 'dual_capture_trace',
        resultTitle: 'Same Intent, Two Charges',
        resultBody: 'pi_99421 produced two successful captures, ch_88a1 and ch_88b9, 31 seconds apart. The X-Idempotency-Key headers share a prefix but differ in the suffix, so StripeNet treated them as separate operations.',
        codeSnippet: 'POST /v1/captures pi_99421  X-Idempotency-Key: pay_pi_99421_7c1e...  -> 200 ch_88a1\nPOST /v1/captures pi_99421  X-Idempotency-Key: pay_pi_99421_e4b9...  -> 200 ch_88b9'
      },
      {
        id: 'open_hotfix_diff',
        label: 'Open the idempotency-key change',
        requiresClueId: 'dual_capture_trace',
        unlocksClueId: 'broken_idempotency_uuid',
        unlocksCodexId: 'idempotency_key_design',
        resultTitle: 'PR #4812 Salted the Key',
        resultBody: 'Last night\'s hotfix appended a fresh attempt UUID to every idempotency key. Any replay of the same payment event now sends a different key, so StripeNet cannot recognize it as a repeat.',
        codeSnippet: '- const key = `pay_${payment_intent_id}`;\n+ const key = `pay_${payment_intent_id}_${attempt_uuid}`;'
      }
    ]
  },
  {
    id: 'ledger_console',
    name: 'PostgreSQL Ledger Console',
    kind: 'database_console',
    zoneId: 'command_terrace',
    position: { x: -7.5, z: -24.5 },
    markerColor: '#c084fc',
    promptLabel: 'Open Ledger Console',
    summary: 'PgBouncer pool metrics, slow-query log, and ledger schema browser.',
    telemetryLines: [
      'pgbouncer.pool_utilization ... 100% (cl_waiting=212)',
      'slowest query ................ recon_nightly_scan (seq scan, 8.9s)',
      'avg per-message DB+gateway handling ... ~4.2 s'
    ],
    inspectActions: [
      {
        id: 'inspect_pgbouncer',
        label: 'Inspect the connection pool',
        unlocksClueId: 'db_pool_poll_timeout',
        unlocksCodexId: 'backpressure_pool_sizing',
        resultTitle: 'Pool Saturated by a Scan',
        resultBody: 'An unindexed reconciliation scan is holding connections, so every worker waits in the PgBouncer queue. Per-message handling has grown to about 4.2 seconds. A batch of 10 therefore takes about 42 seconds, longer than the 30 second max.poll.interval.ms deadline.',
        codeSnippet: 'SELECT * FROM ledger_captures WHERE reconciled_at IS NULL  -- Seq Scan, no index\npool: 100/100 in use, 212 clients waiting'
      },
      {
        id: 'inspect_ledger_schema',
        label: 'Inspect the ledger_captures schema',
        requiresClueId: 'dual_capture_trace',
        unlocksClueId: 'ledger_missing_unique_guard',
        unlocksCodexId: 'transactional_outbox_ledger',
        resultTitle: 'No Uniqueness Guard',
        resultBody: 'ledger_captures stores one row per capture but has no UNIQUE(payment_intent_id), so both captures for pi_99421 were accepted. With $3.2M/min of legitimate GMV flowing through, the fix must add the guard and reconcile duplicates without halting checkout.',
        codeSnippet: 'CREATE TABLE ledger_captures (\n  id bigserial PRIMARY KEY,\n  payment_intent_id text NOT NULL,\n  amount_cents bigint NOT NULL\n  -- missing: UNIQUE (payment_intent_id)\n);'
      }
    ]
  },
  {
    id: 'mitigation_deck',
    name: 'Sev-1 Mitigation Deck',
    kind: 'command_deck',
    zoneId: 'command_terrace',
    position: { x: 4.5, z: -23.5 },
    markerColor: '#f472b6',
    promptLabel: 'Open Mitigation Deck',
    summary: 'Incident Command console: hypothesis board, runbooks, and production interventions.',
    telemetryLines: [
      'exposure ...................... $3.6M and rising',
      'duplicate rate ................ 41%',
      'runbook: sev1-containment v7'
    ],
    inspectActions: [
      {
        id: 'open_runbook',
        label: 'Read the containment runbook',
        unlocksCodexId: 'sev1_containment_discipline',
        resultTitle: 'Contain, Verify, Then Remediate',
        resultBody: 'Choose the smallest reversible change that stops customer harm, confirm it with metrics, and only then run bulk or irreversible actions such as refunds. Avoid interventions whose blast radius is larger than the incident.'
      },
      {
        id: 'review_blast_radius',
        label: 'Review blast radius of each lever',
        requiresClueId: 'gmv_asymmetry_constraint',
        resultTitle: 'Healthy Revenue Is the Constraint',
        resultBody: 'Any plan that interrupts checkout puts $3.2M/min of valid GMV at risk, and any bulk refund risks returning good captures. Prefer plans that fix the cause while checkout keeps serving.'
      }
    ]
  }
];

export const WILDLIFE = {
  dogs: [
    {
      id: 'biscuit',
      species: 'dog',
      name: 'Biscuit',
      bio: 'Golden Retriever who patrols the courtyard path and believes every engineer is a friend.',
      home: { x: 3.5, z: 8.5 },
      roamRadius: 5,
      coatColor: '#e0a84a',
      petMessage: 'Biscuit leans into your hand and wags so hard his whole back half wiggles. Calm +1.'
    },
    {
      id: 'mochi',
      species: 'dog',
      name: 'Mochi',
      bio: 'Shiba Inu who guards the payments lawn and only accepts bribes in the form of ear scratches.',
      home: { x: 14.5, z: -3.5 },
      roamRadius: 4,
      coatColor: '#d9822b',
      petMessage: 'Mochi gives a dignified sneeze, then flops over for belly rubs. Calm +1.'
    }
  ],
  cats: [
    {
      id: 'pixel',
      species: 'cat',
      name: 'Pixel',
      bio: 'Calico cat who sunbathes on the fountain bench and judges deployments.',
      position: { x: -2.6, z: 0.4 },
      coatColor: '#d6a36a',
      petMessage: 'Pixel opens one eye, purrs like a tiny generator, and approves. Calm +1.'
    },
    {
      id: 'nimbus',
      species: 'cat',
      name: 'Nimbus',
      bio: 'Tuxedo cat who lounges by the warm glass of the Kafka pavilion, cozy beside the server heat.',
      position: { x: -14.5, z: -4.5 },
      coatColor: '#1f2937',
      petMessage: 'Nimbus stretches, blinks slowly, and presses a paw against your sleeve. Calm +1.'
    }
  ],
  birds: [
    { id: 'jay_1', color: '#3b82f6', orbitCenter: { x: -6, y: 7.5, z: 3 }, radius: 4.5, speed: 0.55, phase: 0 },
    { id: 'jay_2', color: '#60a5fa', orbitCenter: { x: 6, y: 8.2, z: 0 }, radius: 5, speed: 0.48, phase: 1.1 },
    { id: 'robin_1', color: '#f97316', orbitCenter: { x: 0, y: 6.8, z: 9 }, radius: 3.8, speed: 0.7, phase: 2.2 },
    { id: 'finch_1', color: '#facc15', orbitCenter: { x: -18, y: 7.2, z: -5 }, radius: 4.2, speed: 0.62, phase: 3.1 },
    { id: 'finch_2', color: '#fde047', orbitCenter: { x: 18, y: 7.6, z: -5 }, radius: 4.6, speed: 0.58, phase: 4.0 },
    { id: 'jay_3', color: '#2563eb', orbitCenter: { x: 0, y: 9.0, z: -18 }, radius: 5.5, speed: 0.42, phase: 4.8 },
    { id: 'wren_1', color: '#a16207', orbitCenter: { x: 2, y: 6.4, z: 3 }, radius: 3.2, speed: 0.8, phase: 5.6 }
  ]
};

export const SQUAD_BOTS = [
  {
    id: 'koda',
    name: 'Koda',
    role: 'Customer-Impact Scout',
    color: '#34d399',
    startPos: { x: -2, z: 5 },
    waypoints: [
      { x: 3.5, z: 7.5, zoneId: 'courtyard', dwellSeconds: 8, activityLabel: 'Greeting Biscuit', commsLine: 'Koda: Biscuit says hi. Best incident teammate so far.', isPartialLead: false },
      { x: 4.5, z: 5.5, zoneId: 'courtyard', dwellSeconds: 10, activityLabel: 'Reading the merchant feed', commsLine: 'Koda: HTTP 5xx is only 0.2% but duplicate-charge tickets are spiking. Maybe customers are double-clicking Pay?', isPartialLead: true },
      { x: 17, z: -5, zoneId: 'payments_pavilion', dwellSeconds: 9, activityLabel: 'Chatting with Devon', commsLine: 'Koda: Devon says gateway calls are slow, about 4.2s. If StripeNet is flaky, maybe that is our culprit?', isPartialLead: true },
      { x: -1, z: 2, zoneId: 'courtyard', dwellSeconds: 6, activityLabel: 'Resting by the fountain', commsLine: 'Koda: Nothing conclusive yet. I will keep walking the campus.', isPartialLead: false }
    ],
    talkLines: [
      'Koda: I only see the customer side. Tickets are up, errors are not.',
      'Koda: Do you think users are really clicking twice? It feels too big for that.',
      'Koda: Have you pet Biscuit yet? Calm helps.'
    ]
  },
  {
    id: 'juno',
    name: 'Juno',
    role: 'Streaming Scout',
    color: '#60a5fa',
    startPos: { x: -14, z: -2 },
    waypoints: [
      { x: -14.5, z: -4, zoneId: 'kafka_pavilion', dwellSeconds: 7, activityLabel: 'Visiting Nimbus', commsLine: 'Juno: Nimbus is sleeping on the warm glass. Zero concerns from this cat.', isPartialLead: false },
      { x: -21, z: -9.5, zoneId: 'kafka_pavilion', dwellSeconds: 12, activityLabel: 'Watching the broker rack', commsLine: 'Juno: The consumer group is rebalancing six times a minute. Did a broker die? Should we restart them?', isPartialLead: true },
      { x: -10, z: -3, zoneId: 'courtyard', dwellSeconds: 6, activityLabel: 'Walking the garden path', commsLine: 'Juno: Rebalances usually mean consumers left the group. I am not sure why they would.', isPartialLead: true },
      { x: -5, z: 6, zoneId: 'courtyard', dwellSeconds: 7, activityLabel: 'Asking Priya about money', commsLine: 'Juno: Priya says the exposure is large. I will leave the dollars to her.', isPartialLead: false }
    ],
    talkLines: [
      'Juno: I have only looked at the Kafka side. Rebalances every ten seconds looks very wrong.',
      'Juno: I wonder whether a restart would calm things down. Maya would know.',
      'Juno: Check the rack at the Kafka Pavilion if you want the raw group state.'
    ]
  },
  {
    id: 'taro',
    name: 'Taro',
    role: 'Infrastructure Scout',
    color: '#c084fc',
    startPos: { x: 0, z: -17 },
    waypoints: [
      { x: -3, z: -20, zoneId: 'command_terrace', dwellSeconds: 8, activityLabel: 'Catching up with Carlos', commsLine: 'Taro: Carlos is calm. That is either very good or very concerning.', isPartialLead: false },
      { x: -7, z: -23.5, zoneId: 'command_terrace', dwellSeconds: 11, activityLabel: 'Watching the ledger console', commsLine: 'Taro: PgBouncer is at 100% and one scan is slow. Probably a normal busy night? Maybe we just add more connections.', isPartialLead: true },
      { x: 2, z: -6, zoneId: 'courtyard', dwellSeconds: 6, activityLabel: 'Admiring the trees', commsLine: 'Taro: Those trees are very well deployed.', isPartialLead: false },
      { x: 18, z: -7, zoneId: 'payments_pavilion', dwellSeconds: 8, activityLabel: 'Peeking at the gateway', commsLine: 'Taro: Gateway captures are higher than the order volume I expected. I do not know what that means yet.', isPartialLead: true }
    ],
    talkLines: [
      'Taro: Database looks tight. I could not tell you whether that matters to payments.',
      'Taro: I only see infrastructure graphs, not the actual payment flow.',
      'Taro: Mochi on the payments lawn is the real hero of this incident.'
    ]
  }
];

export const HYPOTHESIS_SLOTS = {
  trigger: {
    id: 'trigger',
    slotTag: 'trigger',
    label: '1. Upstream Trigger & Replay Mechanism',
    validClueIds: ['db_pool_poll_timeout', 'kafka_rebalance_redelivery'],
    missingHint: 'Slot 1 is empty. Explain what made Kafka replay messages in the first place: slow processing, a missed poll deadline, and a rebalance.',
    wrongHint: 'Slot 1 needs the upstream trigger for the replay (pool saturation stretching the poll batch past max.poll.interval.ms, or the rebalance that redelivers the batch). The clue you placed describes a different part of the incident.'
  },
  amplification: {
    id: 'amplification',
    slotTag: 'amplification',
    label: '2. Why Replays Double-Billed Customers',
    validClueIds: ['broken_idempotency_uuid', 'dual_capture_trace'],
    missingHint: 'Slot 2 is empty. A replay alone should not double-bill anyone; explain what stopped the gateway from deduplicating the replayed charge.',
    wrongHint: 'Slot 2 must explain why the replay created a new charge: the gateway evidence for two captures, or the per-attempt idempotency key that defeated deduplication.'
  },
  sideEffect: {
    id: 'sideEffect',
    slotTag: 'side_effect',
    label: '3. Ledger Guard & Business Constraint',
    validClueIds: ['ledger_missing_unique_guard', 'gmv_asymmetry_constraint'],
    missingHint: 'Slot 3 is empty. Name the missing ledger guard or the business constraint that shapes how you are allowed to contain the incident.',
    wrongHint: 'Slot 3 needs the ledger/business constraint: the missing UNIQUE(payment_intent_id) guard, or the $3.2M/min GMV that rules out a blunt shutdown.'
  }
};

export const MITIGATION_PLANS = [
  {
    id: 'kill_checkout_globally',
    label: 'Flip Global Checkout Kill-Switch & Mass-Refund Last Hour',
    isCorrect: false,
    trap: 'Blast radius larger than the incident',
    failureTitle: 'Containment Became a Bigger Incident',
    failureFeedback: 'Killing checkout stops about $3.2M/min of valid GMV and breaches enterprise merchant SLAs, while the duplicate-charge bug is still in the worker. Mass-refunding the last hour also risks refunding unreconciled captures twice, because nothing yet tells you which of the two charges per intent is the duplicate.',
    failureHint: 'Contain the duplicate source (idempotency key, poll batch, scan) while checkout keeps serving, and reconcile before moving any money.'
  },
  {
    id: 'autocommit_offsets_early',
    label: 'Enable `enable.auto.commit=true` Before Gateway Call & Restart Brokers',
    isCorrect: false,
    trap: 'Trades duplicates for silent data loss',
    failureTitle: 'Duplicates Became Dropped Payments',
    failureFeedback: 'Committing offsets before the gateway confirms converts at-least-once into at-most-once: a crash or timeout now silently drops payments instead of replaying them. It also leaves the real defect untouched, because HTTP retries still send a fresh random idempotency key, and restarting brokers just triggers another rebalance.',
    failureHint: 'Keep offsets committed after the side effect and fix the key so replays are harmless.'
  },
  {
    id: 'scale_consumers_4x',
    label: 'Scale Kafka Consumers 4× & Increase Retry Attempts',
    isCorrect: false,
    trap: 'More load on a saturated bottleneck',
    failureTitle: 'Amplified the Feedback Loop',
    failureFeedback: 'Four times the consumers means four times the concurrent database and gateway calls against a PgBouncer pool that is already at 100%. Queue waits grow, more batches blow the poll deadline, more rebalances and replays occur, and extra retries with random idempotency keys create even more duplicate charges.',
    failureHint: 'Reduce pressure at the bottleneck (smaller batches, kill the scan) before adding any capacity.'
  },
  {
    id: 'surgical_idempotent_containment',
    label: 'Rollback PR #4812 to Deterministic `pay_${intent_id}` Keys, Throttle Poll Batch + Kill Unindexed Scan, Reconcile Duplicate Captures & Enforce `UNIQUE(payment_intent_id)` Guard',
    isCorrect: true,
    trap: null,
    failureTitle: null,
    failureFeedback: null,
    failureHint: null
  }
];

const CORRECT_PLAN_ID = 'surgical_idempotent_containment';

function slotHolds(slot, clueId) {
  return typeof clueId === 'string' && slot.validClueIds.includes(clueId);
}

function describeSlotProblem(slot, clueId) {
  return clueId ? slot.wrongHint : slot.missingHint;
}

export function evaluateResolution({ triggerClueId, amplificationClueId, sideEffectClueId, planId, collectedClueIds } = {}) {
  const slotResults = [
    { slot: HYPOTHESIS_SLOTS.trigger, clueId: triggerClueId },
    { slot: HYPOTHESIS_SLOTS.amplification, clueId: amplificationClueId },
    { slot: HYPOTHESIS_SLOTS.sideEffect, clueId: sideEffectClueId }
  ];
  const problems = slotResults.filter(({ slot, clueId }) => !slotHolds(slot, clueId));
  const hypothesisCorrect = problems.length === 0;
  const planCorrect = planId === CORRECT_PLAN_ID;
  const plan = MITIGATION_PLANS.find(candidate => candidate.id === planId) || null;
  const exposureDeltaMillions = GAME_META.burnPerRiskyActionMillions;

  if (hypothesisCorrect && planCorrect) {
    const collected = new Set(Array.isArray(collectedClueIds) ? collectedClueIds : []);
    const staffDebrief = [
      'Trigger: an unindexed reconciliation scan saturated PgBouncer, pushing a 10-message batch (~42s) past max.poll.interval.ms = 30000, so the coordinator fenced consumers and replayed the uncommitted batch.',
      'Amplification: PR #4812 salted X-Idempotency-Key with an attempt UUID, so StripeNet could not deduplicate any replay. At-least-once delivery turned into at-least-twice charging.',
      'Guard: ledger_captures had no UNIQUE(payment_intent_id), so the duplicates were recorded instead of rejected.',
      'Containment: restore the deterministic key, shrink the poll batch and kill the scan, reconcile existing duplicate rows, and then enforce the unique guard. Checkout (~$3.2M/min) stayed live throughout.',
      'Traps avoided: global kill-switch and blind refunds, early offset auto-commit (silent data loss), and scaling consumers into a saturated pool.'
    ];
    if (collected.has('db_pool_poll_timeout') && collected.has('kafka_rebalance_redelivery')) {
      staffDebrief.push('Bonus: you traced both halves of the trigger, the pool-driven latency and the rebalance replay, which is the full causal explanation interviewers look for.');
    }
    if (collected.has('offset_autocommit_hazard')) {
      staffDebrief.push('Bonus: you uncovered the offset auto-commit hazard, so you could explain why the tempting fix is worse than the bug.');
    }
    return {
      solved: true,
      hypothesisCorrect: true,
      planCorrect: true,
      rank: 'S',
      exposureDeltaMillions: 0,
      title: 'S-Rank Resolution: Surgical Idempotent Containment',
      summary: 'Duplicate charges stop within minutes while checkout keeps serving. You connected the pool-driven rebalance, the broken idempotency key, and the missing ledger guard into one Staff-level causal chain.',
      metricsAfter: {
        duplicateRate: '0.00%',
        consumerRebalances: '0 / min',
        gatewayP99: '310 ms',
        gmvProtected: '$3.2M / min'
      },
      staffDebrief
    };
  }

  let failedDimension;
  if (!hypothesisCorrect && !planCorrect) failedDimension = 'both';
  else if (!hypothesisCorrect) failedDimension = 'hypothesis';
  else failedDimension = 'plan';

  const hypothesisFeedback = problems.map(({ slot, clueId }) => describeSlotProblem(slot, clueId)).join(' ');
  const planFeedback = plan && !plan.isCorrect
    ? plan.failureFeedback
    : 'No valid mitigation was selected. Pick a plan on the Mitigation Deck that stops the duplicates without halting checkout.';
  const planHint = plan && !plan.isCorrect
    ? plan.failureHint
    : 'Choose the plan that fixes the idempotency key, relieves the poll/pool pressure, guards the ledger, and reconciles duplicates.';

  let title;
  let feedback;
  let coachingHint;
  if (failedDimension === 'hypothesis') {
    title = 'Hypothesis Board Incomplete';
    feedback = `Your containment plan is sound, but the causal chain behind it is not proven yet. ${hypothesisFeedback}`;
    coachingHint = 'Revisit the stations and specialists; present clues from one domain to another engineer to uncover the missing links.';
  } else if (failedDimension === 'plan') {
    title = plan && plan.failureTitle ? plan.failureTitle : 'Mitigation Missing';
    feedback = planFeedback;
    coachingHint = planHint;
  } else {
    title = plan && plan.failureTitle ? `Evidence Gap and ${plan.failureTitle}` : 'Evidence Gap and Mitigation Missing';
    feedback = `${hypothesisFeedback} ${planFeedback}`;
    coachingHint = `${planHint} Then complete the Hypothesis Board with clues from each domain.`;
  }

  return {
    solved: false,
    hypothesisCorrect,
    planCorrect,
    rank: 'RETRY',
    exposureDeltaMillions,
    title,
    feedback,
    coachingHint,
    failedDimension
  };
}
