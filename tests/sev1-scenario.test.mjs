import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GAME_META, ZONES, CLUES, CODEX_CARDS, SPECIALISTS, STATIONS, WILDLIFE, SQUAD_BOTS,
  HYPOTHESIS_SLOTS, MITIGATION_PLANS, evaluateResolution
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
