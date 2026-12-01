import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GAME_META, ZONES, CLUES, CODEX_CARDS, SPECIALISTS, STATIONS, WILDLIFE, SQUAD_BOTS,
  HYPOTHESIS_SLOTS, MITIGATION_PLANS, evaluateResolution,
  POINTS_RULES, POWER_UPS, evaluateAiIntuition, getNextGuidance,
  CAREER_LEVELS, evaluateSwe1Resolution, getSwe1Guidance
} from '../sev1/scenario.js';

const CORE_CLUES = ['db_pool_poll_timeout', 'kafka_rebalance_redelivery', 'broken_idempotency_uuid', 'ledger_missing_unique_guard'];
const GOOD = {
  triggerClueId: 'db_pool_poll_timeout',
  amplificationClueId: 'broken_idempotency_uuid',
  sideEffectClueId: 'ledger_missing_unique_guard'
};

// One regex per independent root-cause domain; a single NPC must never cover all three unprompted.
const DOMAIN_PATTERNS = [
  /max\.poll\.interval|pgbouncer|connection pool|unindexed|reconciliation scan/i,
  /attempt_uuid|attempt uuid|#4812|hotfix|salt/i,
  /UNIQUE\s*\(|unique guard|unique constraint/i
];

const domainsCovered = text => DOMAIN_PATTERNS.filter(pattern => pattern.test(text)).length;
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

function simulateSoloPlaythrough() {
  const clues = new Set();
  const codex = new Set(CODEX_CARDS.filter(card => card.unlockedByDefault).map(card => card.id));
  const unlock = item => {
    let changed = false;
    if (item.unlocksClueId && !clues.has(item.unlocksClueId)) { clues.add(item.unlocksClueId); changed = true; }
    if (item.unlocksCodexId && !codex.has(item.unlocksCodexId)) { codex.add(item.unlocksCodexId); changed = true; }
    return changed;
  };
  const available = item => !item.requiresClueId || clues.has(item.requiresClueId);
  for (let changed = true; changed;) {
    changed = false;
    for (const station of STATIONS) {
      for (const action of station.inspectActions) if (available(action) && unlock(action)) changed = true;
    }
    for (const specialist of SPECIALISTS) {
      for (const topic of specialist.topics) if (available(topic) && unlock(topic)) changed = true;
      for (const [clueId, reaction] of Object.entries(specialist.clueReactions)) {
        if (clues.has(clueId) && unlock(reaction)) changed = true;
      }
    }
  }
  return { clues, codex };
}

test('scenario constants match the design contract', () => {
  assert.equal(GAME_META.route, '/sev1/');
  assert.equal(GAME_META.initialExposureMillions, 3.6);
  assert.equal(GAME_META.burnPerRiskyActionMillions, 1.8);
  assert.deepEqual(Object.keys(ZONES), ['courtyard', 'kafka_pavilion', 'payments_pavilion', 'command_terrace']);
  assert.deepEqual(ZONES.kafka_pavilion.position, { x: -20, z: -8 });
  assert.deepEqual(ZONES.command_terrace.position, { x: 0, z: -22 });
  assert.equal(Object.keys(CLUES).length, 8);
  assert.deepEqual(Object.keys(CLUES).slice(0, 4), CORE_CLUES);
  assert.equal(CLUES.db_pool_poll_timeout.slotTag, 'trigger');
  assert.equal(CLUES.broken_idempotency_uuid.slotTag, 'amplification');
  assert.equal(CLUES.ledger_missing_unique_guard.slotTag, 'side_effect');
  assert.deepEqual(CODEX_CARDS.map(card => card.number), ['01', '02', '03', '04', '05', '06']);
  assert.equal(SPECIALISTS.length, 4);
  assert.equal(STATIONS.length, 5);
  assert.equal(STATIONS.find(station => station.id === 'mitigation_deck').kind, 'command_deck');
  assert.equal(WILDLIFE.dogs.length, 2);
  assert.equal(WILDLIFE.cats.length, 2);
  assert.equal(WILDLIFE.birds.length, 7);
  assert.deepEqual(SQUAD_BOTS.map(bot => bot.id), ['koda', 'juno', 'taro']);
  assert.equal(MITIGATION_PLANS.length, 4);
  assert.equal(MITIGATION_PLANS.filter(plan => plan.isCorrect).length, 1);
});

test('world data references valid zones, clues and codex cards inside their zones', () => {
  const codexIds = new Set(CODEX_CARDS.map(card => card.id));
  const refs = item => {
    if (item.requiresClueId) assert.ok(CLUES[item.requiresClueId], item.requiresClueId);
    if (item.unlocksClueId) assert.ok(CLUES[item.unlocksClueId], item.unlocksClueId);
    if (item.unlocksCodexId) assert.ok(codexIds.has(item.unlocksCodexId), item.unlocksCodexId);
  };
  for (const entity of [...SPECIALISTS, ...STATIONS]) {
    const zone = ZONES[entity.zoneId];
    assert.ok(zone, entity.id);
    assert.ok(distance(entity.position, zone.position) <= zone.radius, `${entity.id} is outside ${zone.id}`);
  }
  for (const specialist of SPECIALISTS) {
    assert.ok(specialist.topics.length >= 3 && specialist.topics.length <= 4, specialist.id);
    assert.ok(specialist.topics.some(topic => !topic.requiresClueId), specialist.id);
    assert.ok(specialist.topics.some(topic => topic.requiresClueId), specialist.id);
    specialist.topics.forEach(refs);
    for (const [clueId, reaction] of Object.entries(specialist.clueReactions)) {
      assert.ok(CLUES[clueId], clueId);
      refs(reaction);
    }
  }
  for (const station of STATIONS) station.inspectActions.forEach(refs);
  for (const bot of SQUAD_BOTS) {
    for (const waypoint of bot.waypoints) {
      const zone = ZONES[waypoint.zoneId];
      assert.ok(zone, bot.id);
      assert.ok(distance(waypoint, zone.position) <= zone.radius, `${bot.id} waypoint outside ${zone.id}`);
    }
  }
});

test('a solo player with zero clues can reach all 8 clues and 6 codex cards without any LLM', () => {
  const { clues, codex } = simulateSoloPlaythrough();
  assert.deepEqual([...clues].sort(), Object.keys(CLUES).sort());
  assert.deepEqual([...codex].sort(), CODEX_CARDS.map(card => card.id).sort());
});

test('every gated station and topic can only unlock from a real prerequisite chain', () => {
  // Without any station/specialist ungated entry point nothing could ever start.
  const entryClues = new Set();
  for (const station of STATIONS) {
    for (const action of station.inspectActions) if (!action.requiresClueId && action.unlocksClueId) entryClues.add(action.unlocksClueId);
  }
  for (const specialist of SPECIALISTS) {
    for (const topic of specialist.topics) if (!topic.requiresClueId && topic.unlocksClueId) entryClues.add(topic.unlocksClueId);
  }
  assert.ok(entryClues.size >= 3);
  assert.ok(!entryClues.has('broken_idempotency_uuid'));
  assert.ok(!entryClues.has('ledger_missing_unique_guard'));
});

test('no specialist or bot reveals the full three-domain root cause on its own', () => {
  for (const specialist of SPECIALISTS) {
    const open = [
      specialist.greeting,
      ...specialist.topics.filter(topic => !topic.requiresClueId).map(topic => `${topic.label} ${topic.response}`)
    ].join('\n');
    assert.ok(domainsCovered(open) < 3, `${specialist.id} leaks every domain unprompted`);
    const openSlotTags = new Set(specialist.topics
      .filter(topic => !topic.requiresClueId && topic.unlocksClueId)
      .map(topic => CLUES[topic.unlocksClueId].slotTag));
    assert.ok(!(openSlotTags.has('trigger') && openSlotTags.has('amplification') && openSlotTags.has('side_effect')), specialist.id);
  }
  for (const bot of SQUAD_BOTS) {
    assert.ok(bot.waypoints.some(waypoint => waypoint.isPartialLead), bot.id);
    assert.ok(bot.waypoints.some(waypoint => !waypoint.isPartialLead), bot.id);
    const everything = [...bot.waypoints.map(waypoint => waypoint.commsLine), ...bot.talkLines].join('\n');
    assert.ok(domainsCovered(everything) < 3, `${bot.id} gives away the whole chain`);
  }
});

test('hypothesis slots only accept evidence from their own domain', () => {
  for (const slot of Object.values(HYPOTHESIS_SLOTS)) {
    for (const clueId of slot.validClueIds) assert.equal(CLUES[clueId].slotTag, slot.slotTag);
  }
  assert.deepEqual(HYPOTHESIS_SLOTS.trigger.validClueIds, ['db_pool_poll_timeout', 'kafka_rebalance_redelivery']);
});

test('every trap plan fails with specific technical feedback even when the hypothesis is right', () => {
  const expectations = {
    kill_checkout_globally: /\$3\.2M\/min[\s\S]*refund/i,
    autocommit_offsets_early: /at-most-once|silently drops|dropped/i,
    scale_consumers_4x: /PgBouncer|saturated|pool/i
  };
  for (const [planId, pattern] of Object.entries(expectations)) {
    const result = evaluateResolution({ ...GOOD, planId });
    assert.equal(result.solved, false, planId);
    assert.equal(result.rank, 'RETRY');
    assert.equal(result.hypothesisCorrect, true);
    assert.equal(result.planCorrect, false);
    assert.equal(result.failedDimension, 'plan');
    assert.equal(result.exposureDeltaMillions, GAME_META.burnPerRiskyActionMillions);
    assert.match(result.feedback, pattern, planId);
    assert.ok(result.coachingHint.length > 20);
    assert.doesNotMatch(result.feedback, /^try again/i);
  }
});

test('incomplete or wrong hypotheses are explained per slot', () => {
  const surgical = 'surgical_idempotent_containment';
  const missing = evaluateResolution({ ...GOOD, amplificationClueId: null, planId: surgical });
  assert.equal(missing.solved, false);
  assert.equal(missing.planCorrect, true);
  assert.equal(missing.hypothesisCorrect, false);
  assert.equal(missing.failedDimension, 'hypothesis');
  assert.match(missing.feedback, /Slot 2 is empty/);

  const wrong = evaluateResolution({ ...GOOD, triggerClueId: 'low_5xx_paradox', planId: surgical });
  assert.equal(wrong.failedDimension, 'hypothesis');
  assert.match(wrong.feedback, /Slot 1 needs the upstream trigger/);

  const swapped = evaluateResolution({ ...GOOD, sideEffectClueId: 'broken_idempotency_uuid', planId: surgical });
  assert.match(swapped.feedback, /Slot 3/);

  const both = evaluateResolution({ planId: 'scale_consumers_4x' });
  assert.equal(both.failedDimension, 'both');
  assert.match(both.feedback, /Slot 1 is empty/);
  assert.match(both.feedback, /PgBouncer/);

  assert.equal(evaluateResolution().solved, false);
});

test('valid hypothesis plus surgical containment earns S rank', () => {
  const result = evaluateResolution({ ...GOOD, planId: 'surgical_idempotent_containment' });
  assert.equal(result.solved, true);
  assert.equal(result.rank, 'S');
  assert.equal(result.hypothesisCorrect, true);
  assert.equal(result.planCorrect, true);
  assert.equal(result.exposureDeltaMillions, 0);
  assert.deepEqual(result.metricsAfter, {
    duplicateRate: '0.00%',
    consumerRebalances: '0 / min',
    gatewayP99: '310 ms',
    gmvProtected: '$3.2M / min'
  });
  assert.ok(result.staffDebrief.length >= 4);

  for (const alt of [
    { triggerClueId: 'kafka_rebalance_redelivery', amplificationClueId: 'dual_capture_trace', sideEffectClueId: 'gmv_asymmetry_constraint' }
  ]) {
    assert.equal(evaluateResolution({ ...alt, planId: 'surgical_idempotent_containment' }).rank, 'S');
  }

  const bonus = evaluateResolution({
    ...GOOD,
    planId: 'surgical_idempotent_containment',
    collectedClueIds: ['db_pool_poll_timeout', 'kafka_rebalance_redelivery']
  });
  assert.ok(bonus.staffDebrief.length > result.staffDebrief.length);
});

test('points rules and power-ups expose the intuition economy', () => {
  assert.deepEqual(POINTS_RULES, {
    topicInsight: 100,
    crossExamAha: 175,
    stationProbe: 110,
    liveAiIntuition: 135,
    codexMastery: 125,
    petCalm: 25,
    sRankResolution: 500
  });
  assert.deepEqual(POWER_UPS.map(({ id, cost, effectTag }) => [id, cost, effectTag]), [
    ['espresso_sprint', 150, 'speed'],
    ['trace_lens', 200, 'beacon'],
    ['staff_whisper', 250, 'hint']
  ]);
  for (const powerUp of POWER_UPS) {
    assert.ok(powerUp.name && powerUp.icon && powerUp.summary.length > 20, powerUp.id);
  }
  assert.equal(new Set(POWER_UPS.map(powerUp => powerUp.id)).size, POWER_UPS.length);
});

test('live AI intuition rewards on-domain Staff reasoning once per tag', () => {
  const expectations = [
    ['maya_kafka', 'Could a big batch blow past max.poll.interval.ms?', 'poll_timeout_intuition'],
    ['maya_kafka', 'Does a rebalance redeliver uncommitted work?', 'delivery_semantics_intuition'],
    ['devon_payments', 'Is the idempotency key stable across retries?', 'idempotency_intuition'],
    ['devon_payments', 'Did StripeNet capture twice after the timeout?', 'gateway_retry_intuition'],
    ['priya_pm', 'What would a kill-switch cost in GMV?', 'blast_radius_intuition'],
    ['priya_pm', 'Why are tickets rising while the error rate is flat?', 'symptom_paradox_intuition'],
    ['carlos_sre', 'Is PgBouncer saturated by a slow query?', 'pool_saturation_intuition'],
    ['carlos_sre', 'Does the schema have a unique constraint?', 'ledger_invariant_intuition']
  ];
  for (const [specialistId, question, tag] of expectations) {
    const result = evaluateAiIntuition(specialistId, question);
    assert.equal(result.matched, true, `${specialistId}: ${question}`);
    assert.equal(result.tag, tag);
    assert.equal(result.points, POINTS_RULES.liveAiIntuition);
    assert.match(result.reason, /^Sharp Staff intuition on /);
    // A reason must describe the line of thinking, never name the hidden root cause.
    assert.doesNotMatch(result.reason, /PR\s*#?4812|attempt_uuid|\$3\.2M|UNIQUE\s*\(/i);
  }

  const first = evaluateAiIntuition('maya_kafka', 'Did the batch exceed the poll interval?');
  const awarded = new Set([first.tag]);
  assert.deepEqual(evaluateAiIntuition('maya_kafka', 'Is the batch too large for the heartbeat?', awarded),
    { matched: false, tag: null, points: 0, reason: '' });
  assert.equal(evaluateAiIntuition('maya_kafka', 'Does a rebalance replay the batch?', awarded).tag, 'delivery_semantics_intuition');
  assert.equal(evaluateAiIntuition('maya_kafka', 'Does a rebalance replay the batch?', [first.tag]).tag, 'delivery_semantics_intuition');
});

test('live AI intuition ignores off-domain guesses and invalid input', () => {
  const none = { matched: false, tag: null, points: 0, reason: '' };
  assert.deepEqual(evaluateAiIntuition('maya_kafka', 'Is the gateway idempotency key salted?'), none);
  assert.deepEqual(evaluateAiIntuition('carlos_sre', 'Maybe customers are double-clicking Pay?'), none);
  assert.deepEqual(evaluateAiIntuition('priya_pm', 'What is the weather in Fresno?'), none);
  assert.deepEqual(evaluateAiIntuition('devon_payments', ''), none);
  assert.deepEqual(evaluateAiIntuition('devon_payments', '   '), none);
  assert.deepEqual(evaluateAiIntuition('devon_payments', null), none);
  assert.deepEqual(evaluateAiIntuition('nobody', 'pool pgbouncer idempotency'), none);
});

test('next-objective guidance progresses through every causal layer', () => {
  const guide = (clues, extra = {}) => getNextGuidance({ clues, codex: [], solved: false, ...extra });
  const entities = new Set([...SPECIALISTS, ...STATIONS].map(entity => entity.id));
  const zoneOf = id => [...SPECIALISTS, ...STATIONS].find(entity => entity.id === id).zoneId;

  const stages = [
    [[], 'Walk to Priya by the fountain or check the Merchant Kiosk', 'priya_pm', 'courtyard'],
    [['low_5xx_paradox'], 'Head west to the Kafka Pavilion and inspect the Broker Rack', 'kafka_rack', 'kafka_pavilion'],
    [['low_5xx_paradox', 'db_pool_poll_timeout'], 'Visit Payments Hall east of the park — inspect traces & talk to Devon', 'gateway_trace', 'payments_pavilion'],
    [['kafka_rebalance_redelivery', 'dual_capture_trace'], 'Climb to the north Command Terrace and check the Ledger Console with Carlos', 'ledger_console', 'command_terrace'],
    [['kafka_rebalance_redelivery', 'broken_idempotency_uuid'], 'Climb to the north Command Terrace and show your Payments clue to Carlos', 'carlos_sre', 'command_terrace'],
    [['db_pool_poll_timeout', 'broken_idempotency_uuid', 'ledger_missing_unique_guard'], 'All 3 causal layers found! Open the Mitigation Deck on the north terrace to contain the Sev-1', 'mitigation_deck', 'command_terrace'],
    [['kafka_rebalance_redelivery', 'dual_capture_trace', 'gmv_asymmetry_constraint'], 'All 3 causal layers found! Open the Mitigation Deck on the north terrace to contain the Sev-1', 'mitigation_deck', 'command_terrace']
  ];
  for (const [clues, whisper, targetEntityId, targetZoneId] of stages) {
    for (const input of [clues, new Set(clues)]) {
      const result = guide(input);
      assert.equal(result.whisper, whisper);
      assert.equal(result.targetEntityId, targetEntityId);
      assert.equal(result.targetZoneId, targetZoneId);
      assert.ok(result.stage);
      assert.ok(entities.has(result.targetEntityId), result.targetEntityId);
      assert.equal(zoneOf(result.targetEntityId), result.targetZoneId);
    }
  }
  assert.equal(new Set(stages.map(([clues]) => guide(clues).stage)).size, 5);

  for (const clues of [[], ['db_pool_poll_timeout', 'broken_idempotency_uuid', 'ledger_missing_unique_guard']]) {
    assert.deepEqual(getNextGuidance({ clues, codex: new Set(), solved: true }), {
      stage: 'solved',
      whisper: 'Sev-1 contained (S-Rank). Explore the campus, finish your Codex, or pet Biscuit!',
      targetEntityId: null,
      targetZoneId: 'courtyard'
    });
  }

  const briefed = guide([], { talkedToPriya: true });
  assert.equal(briefed.stage, 'start');
  assert.equal(briefed.targetEntityId, 'merchant_kiosk');
  assert.equal(briefed.targetZoneId, 'courtyard');
  assert.equal(guide(['low_5xx_paradox'], { talkedToPriya: true }).targetEntityId, 'kafka_rack');
  assert.equal(getNextGuidance().targetEntityId, 'priya_pm');
});

test('guidance points at the Mitigation Deck after a complete solo playthrough', () => {
  const { clues } = simulateSoloPlaythrough();
  assert.equal(getNextGuidance({ clues, solved: false }).targetEntityId, 'mitigation_deck');
});

const LEVEL1 = CAREER_LEVELS.find(level => level.id === 'swe1_cache_stampede');
const L1_GOOD = { symptomClueId: 'l1_normal_traffic', causeClueId: 'l1_zero_ttl_typo' };

function simulateLevel1Playthrough() {
  const clues = new Set();
  const codex = new Set();
  const unlock = item => {
    let changed = false;
    if (item.unlocksClueId && !clues.has(item.unlocksClueId)) { clues.add(item.unlocksClueId); changed = true; }
    if (item.unlocksCodexId && !codex.has(item.unlocksCodexId)) { codex.add(item.unlocksCodexId); changed = true; }
    return changed;
  };
  const items = [...Object.values(LEVEL1.stationProbes), ...Object.values(LEVEL1.specialistTopics)].flat();
  for (let changed = true; changed;) {
    changed = false;
    for (const item of items) {
      if ((!item.requiresClueId || clues.has(item.requiresClueId)) && unlock(item)) changed = true;
    }
  }
  return { clues, codex };
}

test('career ladder lists two playable levels followed by three upcoming teasers', () => {
  assert.deepEqual(CAREER_LEVELS.map(level => [level.id, level.playable]), [
    ['swe1_cache_stampede', true],
    ['staff_phantom_charge', true],
    ['staff_hot_partition', false],
    ['staff_split_brain', false],
    ['principal_llm_storm', false]
  ]);
  for (const level of CAREER_LEVELS) {
    assert.ok(level.rankTitle && level.nextRankTitle && level.title && level.subtitle && level.difficulty, level.id);
    assert.ok(level.concepts.length >= 3, level.id);
  }
  assert.equal(LEVEL1.rankTitle, 'SWE-1');
  assert.equal(LEVEL1.nextRankTitle, 'SWE-2');
  assert.equal(LEVEL1.title, 'Level 1 (SWE-1) · The Disappearing Cache');
  assert.equal(LEVEL1.difficulty, 'Beginner · 3–5 min');
  assert.deepEqual(LEVEL1.concepts, ['Redis Caching', 'TTL & Cache Stampede', 'Config Drift']);

  const level2 = CAREER_LEVELS[1];
  assert.equal(level2.rankTitle, 'SWE-2 → Senior/Staff');
  assert.equal(level2.nextRankTitle, 'Staff Engineer');
  assert.equal(level2.title, 'Level 2 (Senior/Staff) · The $1.8M/Min Phantom Charge');
  assert.equal(level2.difficulty, 'Senior / Staff · 8–12 min');
  assert.deepEqual(level2.concepts, ['Kafka Rebalances', 'At-Least-Once Delivery', 'Idempotency Keys', 'Ledger Guards']);
  assert.match(level2.subtitle, /PgBouncer → Kafka Rebalance → Idempotency/);
});

test('Level 1 data is beginner sized and wired to the existing campus', () => {
  assert.deepEqual(Object.values(LEVEL1.clues).map(clue => [clue.id, clue.slotTag]), [
    ['l1_normal_traffic', 'symptom'],
    ['l1_zero_ttl_typo', 'cause'],
    ['l1_jitter_guard', 'fix']
  ]);
  assert.deepEqual(Object.keys(LEVEL1.clues), Object.values(LEVEL1.clues).map(clue => clue.id));
  assert.deepEqual(LEVEL1.codex.map(card => card.id), ['cache_aside_ttl', 'cache_stampede_jitter']);
  for (const card of LEVEL1.codex) {
    assert.ok(card.mentalModel && card.productionTrap && card.interviewSoundbite, card.id);
  }
  assert.deepEqual(Object.keys(LEVEL1.hypothesisSlots), ['symptom', 'cause']);
  assert.equal(LEVEL1.hypothesisSlots.symptom.label, '1. What Happened Under Normal Traffic?');
  assert.equal(LEVEL1.hypothesisSlots.cause.label, '2. Why Did Every Request Hit PostgreSQL?');
  for (const slot of Object.values(LEVEL1.hypothesisSlots)) {
    for (const clueId of slot.validClueIds) assert.equal(LEVEL1.clues[clueId].slotTag, slot.slotTag);
  }
  assert.deepEqual(LEVEL1.mitigationPlans.map(plan => [plan.id, plan.isCorrect]), [
    ['l1_restart_db', false],
    ['l1_scale_app_10x', false],
    ['l1_restore_ttl_jitter', true]
  ]);

  assert.deepEqual(Object.keys(LEVEL1.stationProbes), ['merchant_kiosk', 'gateway_trace', 'ledger_console', 'mitigation_deck']);
  assert.deepEqual(Object.keys(LEVEL1.specialistTopics), ['priya_pm', 'devon_payments', 'carlos_sre', 'maya_kafka']);
  const stationIds = new Set(STATIONS.map(station => station.id));
  const specialistIds = new Set(SPECIALISTS.map(specialist => specialist.id));
  const codexIds = new Set(LEVEL1.codex.map(card => card.id));
  for (const [stationId, probes] of Object.entries(LEVEL1.stationProbes)) {
    assert.ok(stationIds.has(stationId), stationId);
    assert.ok(probes.some(probe => !probe.requiresClueId), `${stationId} needs an ungated probe`);
  }
  for (const [specialistId, topics] of Object.entries(LEVEL1.specialistTopics)) {
    assert.ok(specialistIds.has(specialistId), specialistId);
    assert.ok(topics.some(topic => !topic.requiresClueId), `${specialistId} needs an ungated topic`);
  }
  const probeIds = [...Object.values(LEVEL1.stationProbes), ...Object.values(LEVEL1.specialistTopics)].flat().map(item => item.id);
  assert.equal(new Set(probeIds).size, probeIds.length);
  for (const item of [...Object.values(LEVEL1.stationProbes), ...Object.values(LEVEL1.specialistTopics)].flat()) {
    if (item.requiresClueId) assert.ok(LEVEL1.clues[item.requiresClueId], item.requiresClueId);
    if (item.unlocksClueId) assert.ok(LEVEL1.clues[item.unlocksClueId], item.unlocksClueId);
    if (item.unlocksCodexId) assert.ok(codexIds.has(item.unlocksCodexId), item.unlocksCodexId);
    assert.ok(item.resultBody || item.response, item.id);
  }
});

test('Level 1 is completable from zero clues in at most three stops without any LLM', () => {
  const { clues, codex } = simulateLevel1Playthrough();
  assert.deepEqual([...clues].sort(), Object.keys(LEVEL1.clues).sort());
  assert.deepEqual([...codex].sort(), LEVEL1.codex.map(card => card.id).sort());

  // The cause and fix are gated behind earlier evidence, not handed out at the start.
  const entryClues = new Set([...Object.values(LEVEL1.stationProbes), ...Object.values(LEVEL1.specialistTopics)]
    .flat()
    .filter(item => !item.requiresClueId && item.unlocksClueId)
    .map(item => item.unlocksClueId));
  assert.deepEqual([...entryClues], ['l1_normal_traffic']);

  const stopsToSolve = ['merchant_kiosk', 'gateway_trace', 'mitigation_deck'];
  const found = new Set();
  for (const stationId of stopsToSolve) {
    for (const probe of LEVEL1.stationProbes[stationId]) {
      if (probe.unlocksClueId && (!probe.requiresClueId || found.has(probe.requiresClueId))) found.add(probe.unlocksClueId);
    }
  }
  assert.deepEqual([...found].sort(), Object.keys(LEVEL1.clues).sort());
});

test('Level 1 specialists never hand over the whole chain unprompted', () => {
  for (const [specialistId, topics] of Object.entries(LEVEL1.specialistTopics)) {
    const unprompted = topics.filter(topic => !topic.requiresClueId);
    assert.ok(!unprompted.some(topic => topic.unlocksClueId && LEVEL1.clues[topic.unlocksClueId].slotTag !== 'symptom'), specialistId);
    assert.doesNotMatch(unprompted.map(topic => topic.response).join('\n'), /CACHE_TTL_SECONDS|REDIS_TTL_SEC/, specialistId);
  }
});

test('Level 1 trap plans fail with constructive feedback even when the hypothesis is right', () => {
  const expectations = {
    l1_restart_db: /buffer pool[\s\S]*TTL is still 0/i,
    l1_scale_app_10x: /ten times[\s\S]*98% CPU/i
  };
  for (const [planId, pattern] of Object.entries(expectations)) {
    const result = evaluateSwe1Resolution({ ...L1_GOOD, planId });
    assert.equal(result.solved, false, planId);
    assert.equal(result.rank, 'RETRY');
    assert.equal(result.stabilityDelta, -25);
    assert.equal(result.hypothesisCorrect, true);
    assert.equal(result.planCorrect, false);
    assert.equal(result.failedDimension, 'plan');
    assert.match(result.feedback, pattern, planId);
    assert.ok(result.coachingHint.length > 20);
    assert.equal(result.promotedTo, undefined);
    assert.doesNotMatch(result.feedback, /^try again/i);
  }
});

test('Level 1 incomplete or wrong hypotheses are explained per slot', () => {
  const plan = 'l1_restore_ttl_jitter';
  const missingCause = evaluateSwe1Resolution({ symptomClueId: 'l1_normal_traffic', planId: plan });
  assert.equal(missingCause.solved, false);
  assert.equal(missingCause.rank, 'RETRY');
  assert.equal(missingCause.stabilityDelta, -25);
  assert.equal(missingCause.planCorrect, true);
  assert.equal(missingCause.failedDimension, 'hypothesis');
  assert.match(missingCause.feedback, /Slot 2 is empty/);

  const swapped = evaluateSwe1Resolution({ symptomClueId: 'l1_zero_ttl_typo', causeClueId: 'l1_normal_traffic', planId: plan });
  assert.equal(swapped.failedDimension, 'hypothesis');
  assert.match(swapped.feedback, /Slot 1 needs the symptom/);
  assert.match(swapped.feedback, /Slot 2 needs the cause/);

  const fixClue = evaluateSwe1Resolution({ ...L1_GOOD, causeClueId: 'l1_jitter_guard', planId: plan });
  assert.equal(fixClue.failedDimension, 'hypothesis');

  const both = evaluateSwe1Resolution({ planId: 'l1_scale_app_10x' });
  assert.equal(both.failedDimension, 'both');
  assert.match(both.feedback, /Slot 1 is empty/);
  assert.match(both.feedback, /ten times/i);

  const noPlan = evaluateSwe1Resolution(L1_GOOD);
  assert.equal(noPlan.failedDimension, 'plan');
  assert.match(noPlan.feedback, /No fix was selected/);

  assert.equal(evaluateSwe1Resolution().solved, false);
  assert.equal(evaluateSwe1Resolution({ ...L1_GOOD, planId: 'surgical_idempotent_containment' }).solved, false);
});

test('Level 1 correct hypothesis plus jittered TTL fix earns S rank and the SWE-2 promotion', () => {
  const result = evaluateSwe1Resolution({ ...L1_GOOD, planId: 'l1_restore_ttl_jitter' });
  assert.equal(result.solved, true);
  assert.equal(result.rank, 'S');
  assert.equal(result.promotedTo, 'SWE-2');
  assert.equal(result.title, 'PROMOTED TO SWE-2 · Cache Stampede Contained!');
  assert.equal(result.hypothesisCorrect, true);
  assert.equal(result.planCorrect, true);
  assert.equal(result.stabilityDelta, 0);
  assert.ok(result.summary.length > 40);
  assert.deepEqual(result.metricsAfter, { dbCpu: '18%', cacheHitRate: '96.4%', checkoutP99: '74 ms' });
  assert.ok(result.staffDebrief.length >= 4);
  assert.equal(result.promotedTo, LEVEL1.nextRankTitle);
});

test('Level 1 guidance walks the player through each stage to the promotion', () => {
  const guide = (clues, extra = {}) => getSwe1Guidance({ clues, solved: false, ...extra });
  const entities = [...SPECIALISTS, ...STATIONS];
  const stages = [
    [[], 'Walk to the Merchant Kiosk or Priya to see why checkout slowed down', 'priya_pm', 'courtyard'],
    [['l1_zero_ttl_typo'], 'Walk to the Merchant Kiosk or Priya to see why checkout slowed down', 'priya_pm', 'courtyard'],
    [['l1_normal_traffic'], 'Head east to Payments Hall and inspect the Gateway/Cache desk with Devon', 'gateway_trace', 'payments_pavilion'],
    [['l1_normal_traffic', 'l1_zero_ttl_typo'], 'Head north to the Mitigation Deck to fix the cache and earn your SWE-2 promotion!', 'mitigation_deck', 'command_terrace'],
    [['l1_normal_traffic', 'l1_zero_ttl_typo', 'l1_jitter_guard'], 'Head north to the Mitigation Deck to fix the cache and earn your SWE-2 promotion!', 'mitigation_deck', 'command_terrace']
  ];
  for (const [clues, whisper, targetEntityId, targetZoneId] of stages) {
    for (const input of [clues, new Set(clues)]) {
      const result = guide(input);
      assert.equal(result.whisper, whisper);
      assert.equal(result.targetEntityId, targetEntityId);
      assert.equal(result.targetZoneId, targetZoneId);
      assert.equal(entities.find(entity => entity.id === result.targetEntityId).zoneId, result.targetZoneId);
    }
  }
  assert.deepEqual(['symptom', 'cause', 'ready'], [[], ['l1_normal_traffic'], ['l1_normal_traffic', 'l1_zero_ttl_typo']].map(clues => guide(clues).stage));

  const solved = getSwe1Guidance({ clues: new Set(), solved: true });
  assert.equal(solved.stage, 'solved');
  assert.equal(solved.targetEntityId, null);
  assert.equal(solved.targetZoneId, 'courtyard');
  assert.equal(getSwe1Guidance().targetEntityId, 'priya_pm');

  assert.equal(getSwe1Guidance({ clues: simulateLevel1Playthrough().clues }).targetEntityId, 'mitigation_deck');
});
