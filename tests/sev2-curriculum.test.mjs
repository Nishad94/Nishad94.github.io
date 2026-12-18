import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WORLD_META,
  WINGS,
  GATES,
  CAST,
  STATIONS,
  PYTHON_CHALLENGES,
  CHAOS_LABS,
  PASSING_CHAOS_CONFIGS,
  TRIVIA_DECKS,
  evaluateChaosLab,
  getCampaignGuidance,
  evaluateHiringRubric
} from '../sev2/curriculum.js';

test('SEV-2 world meta, 5 wings, 4 gates, 6 cast, and 12 stations match contract', () => {
  assert.equal(WORLD_META.id, 'sev2_clearinghouse');
  assert.equal(WINGS.length, 5);
  assert.equal(GATES.length, 4);
  assert.equal(CAST.length, 6);
  assert.equal(STATIONS.length, 12);
  assert.equal(PYTHON_CHALLENGES.length, 7);
  assert.equal(CHAOS_LABS.length, 3);

  const wingIds = new Set(WINGS.map(w => w.id));
  const gateIds = new Set(GATES.map(g => g.id));
  const pyIds = new Set(PYTHON_CHALLENGES.map(c => c.id));
  const labIds = new Set(CHAOS_LABS.map(l => l.id));

  for (const g of GATES) {
    assert.ok(wingIds.has(g.wingId), g.wingId);
    assert.ok(wingIds.has(g.unlocksWingId), g.unlocksWingId);
    for (const cid of g.requiredChallengeIds || []) assert.ok(pyIds.has(cid), cid);
    if (g.requiredLabId) assert.ok(labIds.has(g.requiredLabId), g.requiredLabId);
    if (g.requiredTriviaDeckId) assert.ok(TRIVIA_DECKS[g.requiredTriviaDeckId], g.requiredTriviaDeckId);
  }

  for (const st of STATIONS) {
    assert.ok(wingIds.has(st.wingId), st.wingId);
    if (st.kind === 'coding') assert.ok(pyIds.has(st.refId), st.refId);
    if (st.kind === 'chaos_lab') assert.ok(labIds.has(st.refId), st.refId);
    if (st.kind === 'trivia') assert.ok(TRIVIA_DECKS[st.refId], st.refId);
  }
});

test('all 7 Python challenges include starterCode, referenceSolution, testSuitePy, and follow-up hints', () => {
  for (const ch of PYTHON_CHALLENGES) {
    assert.ok(ch.starterCode.includes('class ') || ch.starterCode.includes('def '), `${ch.id} starterCode`);
    assert.ok(ch.referenceSolution.length > 100, `${ch.id} referenceSolution`);
    assert.ok(ch.testSuitePy.includes('TESTS'), `${ch.id} testSuitePy must define TESTS`);
    assert.ok(Array.isArray(ch.hints) && ch.hints.length >= 3, `${ch.id} needs 3 hints`);
  }
});

test('all 3 FinTech Chaos Labs fail naive configs and pass optimal bar-raiser-grade configs', () => {
  for (const lab of CHAOS_LABS) {
    const naive = {};
    for (const slot of lab.slots) naive[slot.id] = slot.options[0].id;
    const naiveOut = evaluateChaosLab(lab.id, naive);
    assert.equal(naiveOut.passed, false, `${lab.id} naive config should fail chaos`);
    assert.ok(Array.isArray(naiveOut.metrics) && naiveOut.metrics.length >= 3);

    const passingCfg = PASSING_CHAOS_CONFIGS[lab.id];
    assert.ok(passingCfg, `PASSING_CHAOS_CONFIGS missing ${lab.id}`);
    const passOut = evaluateChaosLab(lab.id, passingCfg);
    assert.equal(passOut.passed, true, `${lab.id} passing config must survive chaos`);
  }
});

test('4 War-Room Trivia decks hold 16 total valid FinTech questions', () => {
  const decks = Object.values(TRIVIA_DECKS);
  assert.equal(decks.length, 4);
  let total = 0;
  for (const deck of decks) {
    const qs = deck.questions || deck;
    assert.equal(qs.length, 4);
    for (const q of qs) {
      assert.equal(q.options.length, 4);
      assert.ok(q.correctIndex >= 0 && q.correctIndex < 4);
      assert.ok(q.explanation.length > 20);
      total += 1;
    }
  }
  assert.equal(total, 16);
});

test('campaign guidance and hiring rubric progress cleanly from Wing 0 to Strong Hire', () => {
  const start = getCampaignGuidance({});
  assert.equal(start.targetWingId, 'wing_0_atrium');
  const startRubric = evaluateHiringRubric({});
  assert.equal(startRubric.total, 0);

  const fullProgress = {
    unlockedGates: GATES.map(g => g.id),
    solvedCoding: PYTHON_CHALLENGES.map(c => c.id),
    passedLabs: CHAOS_LABS.map(l => l.id),
    clearedDecks: Object.keys(TRIVIA_DECKS)
  };
  const endGuidance = getCampaignGuidance(fullProgress);
  assert.equal(endGuidance.targetWingId, 'wing_4_penthouse');
  const fullRubric = evaluateHiringRubric(fullProgress);
  assert.equal(fullRubric.total, fullRubric.max);
  assert.match(fullRubric.band, /strong hire/i);
});
