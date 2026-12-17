import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CITY_UPGRADE_FEE_TOKENS,
  CITY_PROMPT_PRESETS,
  createCityEvolutionState,
  compileCityPrompt,
  applyPromptToEvolution,
  pickAutonomousAgentUpgradePrompt
} from '../fogsplit/city-mutator.js';

const VALID_KINDS = new Set([
  'supertall',
  'park',
  'cafe-district',
  'ferris-wheel',
  'blimp',
  'chopper',
  'yacht',
  'neon-arch'
]);

function assertNonOverlapping(spawns, minDist = 1.0) {
  for (let i = 0; i < spawns.length; i += 1) {
    for (let j = i + 1; j < spawns.length; j += 1) {
      const dist = Math.hypot(spawns[i].x - spawns[j].x, spawns[i].z - spawns[j].z);
      assert.ok(
        dist >= minDist,
        `Spawns ${i} (${spawns[i].kind}) and ${j} (${spawns[j].kind}) overlap (dist=${dist.toFixed(2)})`
      );
    }
  }
}

test('compileCityPrompt translates lighting, weather, and architectural keywords into valid non-overlapping spawns for nyc and sf', () => {
  assert.equal(CITY_UPGRADE_FEE_TOKENS, 8.0);
  assert.equal(CITY_PROMPT_PRESETS.length, 5);

  const nycGold = compileCityPrompt(CITY_PROMPT_PRESETS[0].prompt, {
    actor: 'Human Director',
    mapId: 'nyc',
    generation: 2
  });
  assert.equal(nycGold.id, 'mut_gen_2');
  assert.equal(nycGold.atmosphere, 'golden-hour');
  assert.equal(nycGold.rain, 0);
  assert.ok(nycGold.spawns.length >= 3 && nycGold.spawns.length <= 4);
  assertNonOverlapping(nycGold.spawns);

  const nycKinds = new Set(nycGold.spawns.map(s => s.kind));
  assert.ok(nycKinds.has('chopper'));
  assert.ok(nycKinds.has('supertall'));
  assert.ok(nycKinds.has('yacht'));

  for (const s of nycGold.spawns) {
    assert.ok(VALID_KINDS.has(s.kind));
    assert.equal(typeof s.label, 'string');
    assert.ok(s.scale > 0);
    if (s.kind === 'yacht') {
      assert.ok(s.x >= -0.55 && s.x <= 0.55, `NYC yacht x=${s.x} must be in East River`);
    } else {
      const inManhattan = s.x >= -5.6 && s.x <= -1.5;
      const inBrooklyn = s.x >= 1.6 && s.x <= 5.4;
      assert.ok(inManhattan || inBrooklyn, `NYC land spawn ${s.kind} x=${s.x} out of lot bounds`);
    }
  }

  const nycFerris = compileCityPrompt(CITY_PROMPT_PRESETS[2].prompt, { mapId: 'nyc', generation: 3 });
  assert.equal(nycFerris.atmosphere, null);
  assert.equal(nycFerris.rain, null);
  const wheel = nycFerris.spawns.find(s => s.kind === 'ferris-wheel');
  assert.ok(wheel, 'Expected ferris-wheel spawn');
  assert.equal(wheel.x, 1.35);

  const sfCyber = compileCityPrompt(
    'Cyberpunk neon rainstorm with glowing holographic arches, harbor yachts, and an orbiting neon sky blimp',
    { mapId: 'sf', generation: 4 }
  );
  assert.equal(sfCyber.atmosphere, 'cyberpunk-neon');
  assert.ok(sfCyber.rain >= 0.65 && sfCyber.rain <= 1.0);
  assertNonOverlapping(sfCyber.spawns);
  for (const s of sfCyber.spawns) {
    if (s.kind === 'yacht') {
      assert.ok(s.x >= 6.2 && s.x <= 8.5, `SF yacht x=${s.x} must be in SF Bay`);
    } else {
      assert.ok(s.x >= -4.5 && s.x <= 4.5, `SF city spawn ${s.kind} x=${s.x} out of lot bounds`);
    }
  }
});

test('arbitrary freeform prompts still produce tasteful visible city mutations (never empty/no-op)', () => {
  const mutation = compileCityPrompt('make it feel richer and alive', {
    actor: 'Curious Visitor',
    mapId: 'nyc',
    generation: 5
  });

  assert.equal(mutation.id, 'mut_gen_5');
  assert.equal(mutation.atmosphere, null);
  assert.equal(mutation.rain, null);
  assert.ok(mutation.spawns.length >= 1 && mutation.spawns.length <= 4);
  assertNonOverlapping(mutation.spawns);

  const kinds = mutation.spawns.map(s => s.kind);
  assert.ok(kinds.includes('supertall'), 'Freeform fallback should include a supertall landmark');
  assert.ok(
    kinds.includes('cafe-district') || kinds.includes('park'),
    'Freeform fallback should pair supertall with a cafe-district or park'
  );
  assert.ok(mutation.summary.length > 10);
  assert.equal(typeof mutation.economyBoost.trustDelta, 'number');
  assert.equal(typeof mutation.economyBoost.demandPulse, 'number');

  // Verify deterministic output for identical inputs
  const replay = compileCityPrompt('make it feel richer and alive', {
    actor: 'Curious Visitor',
    mapId: 'nyc',
    generation: 5
  });
  assert.deepEqual(mutation, replay);
});

test('applyPromptToEvolution increments generation, accumulates totalSpawns, and bounds chronicle cleanly', () => {
  const evo = createCityEvolutionState('nyc');
  assert.equal(evo.generation, 1);
  assert.equal(evo.atmosphere, 'twilight-dusk');
  assert.equal(evo.rain, 0.25);
  assert.equal(evo.totalSpawns, 0);
  assert.equal(evo.chronicle.length, 0);

  let expectedSpawns = 0;
  for (let i = 0; i < 25; i += 1) {
    const preset = CITY_PROMPT_PRESETS[i % CITY_PROMPT_PRESETS.length];
    const mut = applyPromptToEvolution(evo, preset.prompt, {
      actor: i % 2 === 0 ? 'Human Director' : 'Art Director',
      ts: 1700000000000 + i * 1000
    });
    expectedSpawns += mut.spawns.length;
  }

  assert.equal(evo.generation, 26);
  assert.equal(evo.totalSpawns, expectedSpawns);
  assert.equal(evo.chronicle.length, 20);
  assert.equal(evo.chronicle[0].generation, 26);
  assert.equal(evo.chronicle[19].generation, 7);
  assert.ok(evo.atmosphere === 'monsoon-storm');
  assert.ok(evo.rain >= 0.65);
});

test('pickAutonomousAgentUpgradePrompt produces varied specialist AI-agent proposals with valid actor, roleId, prompt, and feeTokens', () => {
  const evo = createCityEvolutionState('sf');
  assert.equal(evo.rain, 0);

  const seenActors = new Set();
  const seenRoles = new Set();
  for (let i = 0; i < 5; i += 1) {
    const proposal = pickAutonomousAgentUpgradePrompt(evo, null);
    assert.equal(typeof proposal.actor, 'string');
    assert.ok(proposal.actor.length > 0);
    assert.equal(typeof proposal.roleId, 'string');
    assert.ok(proposal.roleId.length > 0);
    assert.equal(typeof proposal.prompt, 'string');
    assert.ok(proposal.prompt.length > 15);
    assert.equal(proposal.feeTokens, CITY_UPGRADE_FEE_TOKENS);

    seenActors.add(proposal.actor);
    seenRoles.add(proposal.roleId);

    const mut = applyPromptToEvolution(evo, proposal.prompt, { actor: proposal.actor });
    assert.ok(mut.spawns.length >= 1 && mut.spawns.length <= 4);
    assertNonOverlapping(mut.spawns);
  }

  assert.equal(seenActors.size, 5, 'Should cycle across all 5 specialist agents');
  assert.equal(seenRoles.size, 5);

  // Verify live simState steering: high congestion -> Kestrel Optimizer, low fairness -> Steward Fairness
  const congestedEvo = createCityEvolutionState('nyc');
  const congestionPick = pickAutonomousAgentUpgradePrompt(congestedEvo, {
    dials: { fairness: 88 },
    congestionMultiplier: 2.1
  });
  assert.equal(congestionPick.actor, 'Kestrel Optimizer');
  assert.match(congestionPick.prompt.toLowerCase(), /supertall|helipad|transit/);

  const lowFairnessEvo = createCityEvolutionState('nyc');
  const fairnessPick = pickAutonomousAgentUpgradePrompt(lowFairnessEvo, {
    dials: { fairness: 52 },
    congestionMultiplier: 1.1
  });
  assert.equal(fairnessPick.actor, 'Steward Fairness');
  assert.match(fairnessPick.prompt.toLowerCase(), /park|cafe|café/);
});
