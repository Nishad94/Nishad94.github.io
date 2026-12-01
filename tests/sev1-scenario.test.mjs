import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GAME_META, ZONES, CAST, SPECIALISTS, STATIONS, CUTSCENES, MISSIONS, NOTEBOOK_ENTRIES, CODEX_CARDS,
  WILDLIFE, SQUAD_BOTS, POINTS_RULES, POWER_UPS, evaluateAiIntuition, getMissionGuidance, evaluateBehaviouralRubric
} from '../sev1/scenario.js';
import {
  MISSION_IDS, ARCHITECTURE_OPTIONS, MISSION3_FAULTS,
  createMission1Simulator, createMission2Simulator, createMission3Simulator,
  createSimulatorForMission, replayCommandLog, evaluateArchitecture
} from '../sev1/sim.js';

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const GOOD_STAGE = {
  powerAndDns: 'ups_local_dns_ntp',
  offlineRegistry: 'preloaded_signed_bundles',
  localAuth: 'local_trust_roots_revocation',
  durableStore: 'durable_outbox_idempotent_import',
  opsAndBackup: 'disk_budget_journal_reconcile',
  moneyBoundary: 'cash_or_bounded_prefunded_credit'
};
const POLICY = { cutoffPolicy: 'manifest_plus_exception_queue', useAtomicLocalStore: true };
const sameState = (a, b) => assert.deepEqual(a.state, b.state);
const o17Captures = sim => sim.state.captures.filter(capture => capture.orderId === 'O17');

/* ------------------------------------------------------------------ */
/* Scenario data contract                                              */
/* ------------------------------------------------------------------ */

test('game meta and zones match the lakeside world contract', () => {
  assert.deepEqual(GAME_META, {
    title: 'Soundcheck at Monsoon Lake',
    subtitle: 'A Playable Systems Mystery at Dusk',
    route: '/sev1/',
    defaultWorkersAiEndpoint: 'https://nishad-sev1-ai.nishad-dawkhar94.workers.dev/chat'
  });
  assert.deepEqual(Object.keys(ZONES), ['bazaar', 'pontoon', 'north_gate', 'control_tent']);
  assert.deepEqual(ZONES.bazaar, {
    id: 'bazaar',
    name: 'Chai & Kokum Bazaar Lane',
    shortName: 'Bazaar Lane',
    color: '#fbbf24',
    position: { x: 0, z: 4 },
    radius: 13,
    description: 'Handmade paper lanterns swaying above woven rugs, banyan trees, and Leela’s chai & kokum-cocktail lane.'
  });
  assert.deepEqual(ZONES.pontoon.position, { x: -20, z: -8 });
  assert.deepEqual(ZONES.north_gate.position, { x: 20, z: -8 });
  assert.deepEqual(ZONES.control_tent.position, { x: 0, z: -22 });
  assert.equal(ZONES.control_tent.radius, 11);
  assert.equal(ZONES.pontoon.color, '#38bdf8');
  assert.equal(ZONES.north_gate.color, '#fb7185');
  assert.equal(ZONES.control_tent.color, '#a78bfa');
});

test('the cast is six diverse humans with explicit appearance profiles in the right places', () => {
  assert.equal(SPECIALISTS, CAST);
  assert.deepEqual(CAST.map(person => person.id), ['leela', 'kabir', 'ira', 'dev', 'mira', 'maya_ridge']);
  const expected = {
    leela: { zone: 'bazaar', at: { x: -3.2, z: 6.8 }, skin: '#8d5524', presentation: 'woman', heritage: 'Indian' },
    kabir: { zone: 'bazaar', at: { x: 4.2, z: 9.2 }, skin: '#a56942', presentation: 'man', heritage: 'Indian' },
    ira: { zone: 'pontoon', at: { x: -18.5, z: -7.0 }, skin: '#eac0a4', presentation: 'woman', heritage: 'European' },
    dev: { zone: 'north_gate', at: { x: 18.2, z: -6.5 }, skin: '#dfb48c', presentation: 'man', heritage: 'East Asian' },
    mira: { zone: 'control_tent', at: { x: -6.2, z: -20.5 }, skin: '#9c6238', presentation: 'woman', heritage: 'Indian' },
    maya_ridge: { zone: 'control_tent', at: { x: 5.5, z: -20.5 }, skin: '#5c3824', presentation: 'woman', heritage: 'Black American' }
  };
  for (const person of CAST) {
    const want = expected[person.id];
    assert.equal(person.zoneId, want.zone, person.id);
    assert.deepEqual(person.position, want.at, person.id);
    assert.equal(person.appearance.skinTone, want.skin, person.id);
    assert.equal(person.skinTone, want.skin, person.id);
    assert.equal(person.appearance.presentation, want.presentation, person.id);
    assert.equal(person.appearance.heritage, want.heritage, person.id);
    assert.match(person.appearance.hairColor, /^#[0-9a-f]{6}$/i, person.id);
    assert.ok(person.appearance.hairStyle && person.appearance.outfit.description, person.id);
    assert.match(person.appearance.outfit.primaryColor, /^#[0-9a-f]{6}$/i, person.id);
    assert.ok(person.appearance.heightM > 1.5 && person.appearance.heightM < 1.9, person.id);
    assert.ok(person.appearance.prop, person.id);
    assert.ok(distance(person.position, ZONES[person.zoneId].position) <= ZONES[person.zoneId].radius, `${person.id} outside zone`);
    assert.ok(person.askAnything && /ask|stop me|explain/i.test(person.askAnything), `${person.id} should welcome questions`);
    assert.ok(person.topics.length >= 3 && person.topics.length <= 5, person.id);
    assert.ok(person.topics.some(topic => !topic.requiresNotebookId), `${person.id} needs an ungated topic`);
    assert.ok(person.topics.some(topic => topic.requiresNotebookId), `${person.id} needs a gated topic`);
  }
  assert.equal(new Set(CAST.map(person => person.skinTone)).size, 6);
  assert.match(CAST.find(person => person.id === 'mira').appearance.outfit.description, /denim/);
  assert.equal(CAST.find(person => person.id === 'mira').appearance.prop, 'guitar');
});

test('five lakeside stations sit inside their zones and expose runnable simulator commands', () => {
  assert.deepEqual(STATIONS.map(station => station.id), ['chai_stall', 'replay_desk', 'pontoon_ledger', 'gate_scanners', 'packing_table']);
  const places = {
    chai_stall: ['bazaar', { x: -2.0, z: 5.0 }],
    replay_desk: ['control_tent', { x: -2.8, z: -23.5 }],
    pontoon_ledger: ['pontoon', { x: -22.2, z: -9.8 }],
    gate_scanners: ['north_gate', { x: 22.0, z: -10.0 }],
    packing_table: ['control_tent', { x: 3.8, z: -23.5 }]
  };
  for (const station of STATIONS) {
    assert.equal(station.zoneId, places[station.id][0]);
    assert.deepEqual(station.position, places[station.id][1]);
    assert.ok(distance(station.position, ZONES[station.zoneId].position) <= ZONES[station.zoneId].radius, station.id);
    assert.ok(station.inspectActions.length >= 1);
    for (const action of station.inspectActions) {
      const sim = createSimulatorForMission(action.missionId);
      assert.ok(action.simCommands.length >= 1, action.id);
      for (const command of action.simCommands) {
        assert.ok(sim.commandNames.includes(command.method), `${action.id} -> ${command.method}`);
      }
    }
  }
  assert.match(STATIONS[0].summary, /Cash, cards, and complicated feelings accepted\./);
});

test('cutscenes deliver the scripted beats with an original four-note phrase and no lyrics', () => {
  assert.deepEqual(Object.keys(CUTSCENES), ['opening_drive', 'chai_cliffhanger', 'mission1_victory', 'mission2_victory', 'closing_lake']);
  const lines = scene => scene.beats.flatMap(beat => beat.lines);
  const textOf = scene => lines(scene).map(line => line.text).join('\n');

  const opening = CUTSCENES.opening_drive;
  assert.equal(opening.beats.length, 4);
  assert.equal(opening.beats[0].time, '00:00');
  assert.match(opening.beats[0].location, /hatchback/);
  assert.match(textOf(opening), /rain stops/i);
  assert.match(textOf(opening), /four notes/i);
  assert.ok(lines(opening).some(line => line.speaker === 'kabir' && line.text === 'If you say Pink Floyd, you owe me a chai.'));
  assert.equal(opening.beats[0].choices.length, 3);
  assert.match(opening.beats[1].lines.map(line => line.text).join(' '), /stage lights/i);
  assert.ok(lines(opening).some(line => line.speaker === 'mira' && line.text === 'First set is for you. Second set depends on your uptime.'));

  const cliff = CUTSCENES.chai_cliffhanger;
  assert.equal(cliff.trigger.stationId, 'chai_stall');
  assert.match(cliff.trigger.when, /Pending/);
  assert.match(cliff.trigger.when, /Awaiting confirmation/);
  assert.ok(lines(cliff).some(line => line.speaker === 'kabir' && line.text === 'Bro, just scan again.'));
  assert.match(textOf(cliff), /Cash, cards, and complicated feelings accepted\./);

  assert.match(textOf(CUTSCENES.mission1_victory), /two hot glasses/);
  assert.match(textOf(CUTSCENES.mission1_victory), /One hundred rupees\. Four engineers\. Still good margins\./);
  assert.ok(lines(CUTSCENES.mission1_victory).some(line => line.speaker === 'dev'));
  assert.match(textOf(CUTSCENES.mission2_victory), /Music never stopped\. For a while, only the queue was buffering\./);
  assert.match(textOf(CUTSCENES.mission2_victory), /sunrise/i);

  const closing = CUTSCENES.closing_lake;
  assert.match(textOf(closing), /Four chais/);
  assert.match(textOf(closing), /receipt/i);
  const reflection = closing.beats.find(beat => beat.reflectionPrompt).reflectionPrompt;
  assert.equal(reflection.seconds, 60);

  // Names are fine; sung text is not. Every line stays short enough to rule out quoted verses.
  for (const scene of Object.values(CUTSCENES)) {
    for (const line of lines(scene)) assert.ok(line.text.length < 420, `${scene.id}: unexpectedly long line`);
  }
  const floydMentions = Object.values(CUTSCENES).flatMap(lines).filter(line => /Pink Floyd/.test(line.text));
  assert.equal(floydMentions.length, 1);
});

test('missions, notebook entries, codex cards and stations reference each other consistently', () => {
  assert.deepEqual(MISSIONS.map(mission => mission.id), ['m1_chai_100', 'm2_frozen_gates', 'm3_offline_stage']);
  assert.deepEqual(MISSIONS.map(mission => mission.prerequisiteMissionId), [null, 'm1_chai_100', 'm2_frozen_gates']);
  assert.deepEqual(Object.values(MISSION_IDS), MISSIONS.map(mission => mission.id));
  const codexIds = new Set(CODEX_CARDS.map(card => card.id));
  const stationIds = new Set(STATIONS.map(station => station.id));
  const castIds = new Set(CAST.map(person => person.id));

  assert.deepEqual(CODEX_CARDS.map(card => card.number), ['01', '02', '03', '04', '05', '06']);
  for (const card of CODEX_CARDS) assert.ok(card.mentalModel && card.productionTrap && card.interviewSoundbite && card.technicalName, card.id);

  for (const entry of Object.values(NOTEBOOK_ENTRIES)) {
    assert.ok(entry.claim && entry.evidence && entry.remainingDoubt, `${entry.id}: Claim / Evidence / Remaining doubt`);
    assert.ok(MISSIONS.some(mission => mission.id === entry.missionId), entry.id);
    if (entry.codexId) assert.ok(codexIds.has(entry.codexId), entry.id);
  }

  const refs = item => {
    if (item.requiresNotebookId) assert.ok(NOTEBOOK_ENTRIES[item.requiresNotebookId], item.requiresNotebookId);
    if (item.unlocksNotebookId) assert.ok(NOTEBOOK_ENTRIES[item.unlocksNotebookId], item.unlocksNotebookId);
    if (item.unlocksCodexId) assert.ok(codexIds.has(item.unlocksCodexId), item.unlocksCodexId);
  };
  for (const station of STATIONS) station.inspectActions.forEach(refs);
  for (const person of CAST) {
    person.topics.forEach(refs);
    for (const [entryId, reaction] of Object.entries(person.evidenceReactions)) {
      assert.ok(NOTEBOOK_ENTRIES[entryId], entryId);
      refs(reaction);
    }
  }

  for (const mission of MISSIONS) {
    assert.ok(CUTSCENES[mission.victoryCutsceneId], mission.id);
    mission.stationIds.forEach(id => assert.ok(stationIds.has(id), id));
    mission.castIds.forEach(id => assert.ok(castIds.has(id), id));
    mission.codexIds.forEach(id => assert.ok(codexIds.has(id), id));
    for (const id of [...mission.requiredNotebookIds, ...mission.bonusNotebookIds]) assert.equal(NOTEBOOK_ENTRIES[id].missionId, mission.id, id);
    for (const step of mission.steps) {
      assert.ok(mission.requiredNotebookIds.includes(step.doneWhenNotebookId), step.id);
      assert.ok(stationIds.has(step.targetEntityId) || castIds.has(step.targetEntityId), step.id);
      assert.ok(ZONES[step.targetZoneId], step.id);
    }
  }
  assert.ok(CUTSCENES.opening_drive && CUTSCENES.closing_lake);
});

test('lakeside wildlife and squad bots populate the world and stay inside its zones', () => {
  assert.deepEqual(WILDLIFE.dogs.map(dog => dog.name), ['Biscuit', 'Mochi']);
  assert.deepEqual(WILDLIFE.cats.map(cat => cat.name), ['Pixel', 'Nimbus']);
  assert.ok(WILDLIFE.birds.length >= 5);
  for (const bird of WILDLIFE.birds) assert.ok(bird.orbitCenter.y > 4 && bird.radius > 0 && bird.speed > 0, bird.id);
  for (const pet of [...WILDLIFE.dogs, ...WILDLIFE.cats]) assert.match(pet.petMessage, /Calm \+1/);
  assert.ok(SQUAD_BOTS.some(bot => bot.id === 'kabir_radio' && bot.kind === 'radio'));
  for (const bot of SQUAD_BOTS) {
    assert.ok(bot.waypoints.length >= 1, bot.id);
    for (const waypoint of bot.waypoints) {
      assert.ok(ZONES[waypoint.zoneId], bot.id);
      assert.ok(distance(waypoint, ZONES[waypoint.zoneId].position) <= ZONES[waypoint.zoneId].radius, `${bot.id} waypoint outside ${waypoint.zoneId}`);
    }
  }
  const radio = SQUAD_BOTS.find(bot => bot.id === 'kabir_radio');
  for (const mission of MISSIONS) assert.ok(radio.radioTips[mission.id].length >= 2, mission.id);
});

test('points rules and power-ups are well formed', () => {
  for (const value of Object.values(POINTS_RULES)) assert.ok(Number.isInteger(value) && value > 0);
  assert.ok(POINTS_RULES.missionComplete > POINTS_RULES.crossExamAha);
  assert.deepEqual(POWER_UPS.map(item => [item.id, item.icon, item.name]), [
    ['chai_sprint', '☕', 'Cutting Chai Boost'],
    ['trace_lens', '🔭', 'Signal Lens'],
    ['kabir_ping', '📻', 'Kabir’s Field Hint']
  ]);
  assert.deepEqual(POWER_UPS.map(item => item.effectTag), ['speed', 'beacon', 'hint']);
  for (const item of POWER_UPS) assert.ok(item.cost > 0 && item.summary);
});

test('evaluateAiIntuition rewards sharp reasoning once per tag without leaking answers', () => {
  const first = evaluateAiIntuition('kabir', 'Is retrying with the same key safe?');
  assert.equal(first.matched, true);
  assert.equal(first.tag, 'retry_intuition');
  assert.equal(first.points, POINTS_RULES.liveAiIntuition);
  assert.match(first.reason, /retry/);

  const repeat = evaluateAiIntuition('kabir', 'Is retrying with the same key safe?', new Set(['retry_intuition']));
  assert.equal(repeat.matched, false);
  const other = evaluateAiIntuition('kabir', 'Could we rewind to a checkpoint first?', new Set(['retry_intuition']));
  assert.equal(other.tag, 'checkpoint_intuition');

  assert.equal(evaluateAiIntuition('dev', 'Is the WAN down or just the LAN?').tag, 'fault_isolation_intuition');
  assert.equal(evaluateAiIntuition('maya_ridge', 'What does the boot need from DNS?').tag, 'boot_dependency_intuition');
  assert.equal(evaluateAiIntuition('ira', 'Does the ledger agree with the phone?').tag, 'ledger_intuition');
  assert.equal(evaluateAiIntuition('leela', 'What should we tell the customer?').matched, true);
  assert.equal(evaluateAiIntuition('mira', 'Can the show fall back gracefully?').matched, true);

  assert.equal(evaluateAiIntuition('nobody', 'retry the key').matched, false);
  assert.equal(evaluateAiIntuition('__proto__', 'retry').matched, false);
  assert.equal(evaluateAiIntuition('kabir', '   ').matched, false);
  assert.equal(evaluateAiIntuition('kabir', 42).matched, false);
  assert.equal(evaluateAiIntuition('kabir', 'What is the weather like?').matched, false);
});

test('guidance walks every mission in order and ends at the closing set', () => {
  assert.deepEqual(
    getMissionGuidance({}),
    { stage: 'see_the_pending', missionId: 'm1_chai_100', whisper: MISSIONS[0].steps[0].whisper, targetEntityId: 'chai_stall', targetZoneId: 'bazaar' }
  );
  assert.equal(getMissionGuidance({ notebookIds: ['m1_pending_screens'] }).targetEntityId, 'replay_desk');
  assert.equal(getMissionGuidance({ notebookIds: ['m1_pending_screens', 'm1_reply_lost'] }).targetEntityId, 'pontoon_ledger');
  assert.equal(getMissionGuidance({ notebookIds: new Set(['m1_pending_screens', 'm1_reply_lost', 'm1_processor_has_c9']) }).stage, 'retry_same_key');

  const m1Done = MISSIONS[0].requiredNotebookIds;
  const concluding = getMissionGuidance({ notebookIds: m1Done });
  assert.equal(concluding.stage, 'conclude');
  assert.equal(concluding.targetEntityId, 'leela');
  assert.equal(concluding.targetZoneId, 'bazaar');

  const m2Start = getMissionGuidance({ notebookIds: m1Done, completedMissionIds: ['m1_chai_100'] });
  assert.equal(m2Start.missionId, 'm2_frozen_gates');
  assert.equal(m2Start.targetEntityId, 'gate_scanners');
  const m3Start = getMissionGuidance({ completedMissionIds: ['m1_chai_100', 'm2_frozen_gates'] });
  assert.equal(m3Start.missionId, 'm3_offline_stage');
  assert.equal(m3Start.targetEntityId, 'packing_table');
  const finished = getMissionGuidance({ completedMissionIds: MISSIONS.map(mission => mission.id) });
  assert.equal(finished.stage, 'complete');
  assert.equal(finished.targetEntityId, 'mira');
});

test('behavioural rubric scores six dimensions 0 / 1 / 2 from simulator summaries', () => {
  const m1 = createMission1Simulator();
  m1.investigate('journal');
  m1.investigate('processor');
  m1.retryPurchase({ mode: 'same_key' });
  const m2 = createMission2Simulator();
  m2.simulateConcurrentScan('T-419', { isolatedLane: true });
  m2.configureGatePolicy({ ...POLICY, activeLanes: 2, clearingEstimateMinutes: 12 });
  m2.wait({ minutes: 12 });
  const m3 = createMission3Simulator();
  m3.configureArchitecture(GOOD_STAGE);
  m3.runAllTrials();

  const strong = evaluateBehaviouralRubric({ m1: m1.summary(), m2: m2.summary(), m3: m3.summary(), communication: { notebookEntries: 20 } });
  assert.deepEqual(strong.dimensions.map(item => item.label), [
    'Evidence Tracing', 'Precise Guarantees', 'Failure Recovery', 'Offline Design', 'Capacity Reasoning', 'Stakeholder Communication'
  ]);
  assert.deepEqual(strong.dimensions.map(item => item.score), [2, 2, 2, 2, 2, 2]);
  assert.equal(strong.total, 12);
  assert.equal(strong.band, 'Headliner');

  const empty = evaluateBehaviouralRubric();
  assert.deepEqual(empty.dimensions.map(item => item.score), [0, 0, 0, 0, 0, 0]);
  assert.equal(empty.band, 'Soundcheck');

  const reckless = createMission1Simulator();
  reckless.retryPurchase({ mode: 'new_key' });
  reckless.paintScreenGreenOnly();
  const partial = evaluateBehaviouralRubric({ m1: reckless.summary(), communication: { notebookEntries: 30 } });
  const byId = Object.fromEntries(partial.dimensions.map(item => [item.id, item.score]));
  assert.equal(byId.evidence_tracing, 0);
  assert.equal(byId.stakeholder_communication, 0, 'fabrication caps communication regardless of notes');
  assert.ok(partial.dimensions.every(item => [0, 1, 2].includes(item.score) && item.rationale));
});

/* ------------------------------------------------------------------ */
/* Solo completability against the real simulators                     */
/* ------------------------------------------------------------------ */

test('a solo player with no AI can reach every notebook entry, codex card and mission win by following the world', () => {
  const sims = Object.fromEntries(MISSIONS.map(mission => [mission.id, createSimulatorForMission(mission.id)]));
  const notebook = new Set();
  const codex = new Set();
  const ran = new Set();
  const available = item => !item.requiresNotebookId || notebook.has(item.requiresNotebookId);
  const grant = item => {
    if (item.unlocksNotebookId) notebook.add(item.unlocksNotebookId);
    if (item.unlocksCodexId) codex.add(item.unlocksCodexId);
  };
  const results = {};
  for (let changed = true; changed;) {
    changed = false;
    for (const station of STATIONS) {
      for (const action of station.inspectActions) {
        if (ran.has(action.id) || !available(action)) continue;
        ran.add(action.id);
        results[action.id] = action.simCommands.map(command => sims[action.missionId][command.method](...command.args));
        grant(action);
        changed = true;
      }
    }
    for (const person of CAST) {
      for (const topic of person.topics) {
        const key = `${person.id}:${topic.id}`;
        if (!ran.has(key) && available(topic)) { ran.add(key); grant(topic); changed = true; }
      }
      for (const [entryId, reaction] of Object.entries(person.evidenceReactions)) {
        const key = `${person.id}:react:${entryId}`;
        if (!ran.has(key) && notebook.has(entryId)) { ran.add(key); grant(reaction); changed = true; }
      }
    }
  }
  assert.deepEqual([...notebook].sort(), Object.keys(NOTEBOOK_ENTRIES).sort());
  assert.deepEqual([...codex].sort(), CODEX_CARDS.map(card => card.id).sort());
  for (const mission of MISSIONS) {
    for (const id of mission.requiredNotebookIds) assert.ok(notebook.has(id), `${mission.id} missing ${id}`);
  }

  // Following the in-world prompts really does win every mission.
  assert.equal(sims.m1_chai_100.isWon(), true);
  assert.equal(sims.m1_chai_100.getOutcome(), 'WON');
  assert.equal(sims.m2_frozen_gates.isWon(), true);
  assert.equal(sims.m2_frozen_gates.summary().clean, true, 'the rewind removed the unsafe experiments');
  assert.equal(sims.m3_offline_stage.isWon(), true);
  assert.equal(sims.m3_offline_stage.state.wanUp, false);

  // And the action text matches what the simulator actually did.
  assert.equal(results.try_scan_again[0].doubleCharged, true);
  assert.equal(results.try_changed_amount[0].status, 409);
  assert.deepEqual(results.replay_webhooks.map(result => result.outcome), ['DELIVERED', 'DEDUPLICATED', 'IGNORED_STALE']);
  assert.equal(results.add_cloud_replicas[0].queue, 150);
  assert.equal(results.configure_two_lanes[0].actualClearMinutes, 12);
  assert.equal(results.race_isolated_lane[0].outcome, 'EXCEPTION_HELD');
  assert.equal(results.final_rehearsal[1].allPassed, true);
  assert.equal(results.trial_stale_backup_or_full_disk[0].metrics.lostEvents, 60);
  assert.equal(results.trial_duplicate_batch_import[0].metrics.applied, 6);
});

/* ------------------------------------------------------------------ */
/* Mission 1 · the ₹100 chai mystery                                   */
/* ------------------------------------------------------------------ */

test('mission 1 starts from the exact ₹100 fixture with the processor view hidden', () => {
  const sim = createMission1Simulator();
  const state = sim.state;
  assert.deepEqual(state.order, { id: 'O17', amountPaise: 10000, currency: 'INR', state: 'PENDING' });
  assert.deepEqual(state.views, { phone: 'Pending', till: 'Awaiting confirmation', processor: 'HIDDEN' });
  assert.deepEqual(state.captures, [{ id: 'C9', orderId: 'O17', idemKey: 'K17', amountPaise: 10000, currency: 'INR', tick: 3 }]);
  assert.deepEqual(state.deliveries.map(item => [item.id, item.dueTick, item.kind, item.eventId, item.captureId, item.amountPaise, item.outcome]), [
    ['D1', 15, 'WEBHOOK', 'W1', 'C9', 10000, 'QUEUED'],
    ['D2', 21, 'WEBHOOK', 'W1', 'C9', 10000, 'QUEUED']
  ]);
  assert.deepEqual(state.journal[0], {
    site: 'phone', sequence: 1, eventId: 'A1',
    payload: { type: 'PURCHASE_REQUEST', orderId: 'O17', idemKey: 'K17', amountPaise: 10000, currency: 'INR', tick: 3, reply: 'LOST' }
  });
  assert.equal(sim.isWon(), false);
  assert.equal(sim.getOutcome(), 'IN_PROGRESS');
  assert.equal(sim.seed, 42);

  const seen = sim.investigate('processor');
  assert.equal(seen.ok, true);
  assert.equal(sim.state.views.processor, 'Captured (C9)');
  assert.equal(sim.state.views.phone, 'Pending', 'looking does not change what the customer sees');
  assert.equal(sim.investigate('nonsense').ok, false);
});

test('lost reply, then "scan again" double-charges ₹200, rewind restores, and the same key yields exactly one capture', () => {
  const sim = createMission1Simulator();
  const checkpoint = sim.saveCheckpoint('before retry');
  assert.equal(checkpoint.ok, true);
  const checkpointTick = sim.clock;

  const trap = sim.retryPurchase({ mode: 'new_key' });
  assert.equal(trap.ok, false);
  assert.equal(trap.doubleCharged, true);
  assert.equal(trap.newKey, 'K17_NEW_2');
  assert.equal(trap.captures.length, 2);
  assert.deepEqual(trap.captures.map(capture => capture.id), ['C9', 'C10']);
  assert.equal(trap.totalCapturedPaise, 20000);
  assert.match(trap.message, /₹200/);
  assert.equal(o17Captures(sim).length, 2);
  assert.equal(sim.state.views.phone, 'Paid (C10)', 'the screen turned green while the customer was charged twice');
  assert.equal(sim.isWon(), false);
  assert.equal(sim.getOutcome(), 'DOUBLE_CHARGED');

  const back = sim.rewind(checkpoint.checkpointId);
  assert.equal(back.ok, true);
  assert.equal(sim.clock, checkpointTick, 'clock restored');
  assert.equal(o17Captures(sim).length, 1);
  assert.equal(sim.state.captures[0].id, 'C9');
  assert.deepEqual(sim.state.views, { phone: 'Pending', till: 'Awaiting confirmation', processor: 'HIDDEN' });
  assert.deepEqual(sim.state.deliveries.map(item => item.outcome), ['QUEUED', 'QUEUED']);
  assert.equal(back.discardedEvidence.length, 1);
  assert.equal(back.discardedEvidence[0].timeline, 'discarded');
  assert.equal(back.discardedEvidence[0].ref, 'C10');
  assert.match(back.discardedEvidence[0].note, /discarded timeline/);
  assert.equal(sim.state.evidence.length, 0, 'discarded observations do not survive in the live timeline');
  assert.equal(sim.state.discardedEvidence.length, 1);
  assert.equal(sim.state.timeline, 2);

  const fixed = sim.retryPurchase({ mode: 'same_key' });
  assert.equal(fixed.ok, true);
  assert.equal(fixed.idempotentReplay, true);
  assert.equal(fixed.duplicateCapture, false);
  assert.equal(fixed.capture.id, 'C9');
  assert.equal(o17Captures(sim).length, 1);
  assert.equal(sim.isWon(), true);
  assert.equal(sim.getOutcome(), 'WON');
});

test('same key and ledger reconcile both converge phone and till on C9 with zero duplicate capture', () => {
  for (const mode of ['same_key', 'reconcile_status']) {
    const sim = createMission1Simulator();
    const result = sim.retryPurchase({ mode, amountPaise: 10000 });
    assert.equal(result.ok, true, mode);
    assert.equal(result.convergedTo, 'Captured (C9)', mode);
    assert.equal(result.duplicateCapture, false, mode);
    assert.equal(o17Captures(sim).length, 1, mode);
    assert.equal(sim.state.order.state, 'CAPTURED', mode);
    assert.equal(sim.state.views.phone, 'Paid (C9)', mode);
    assert.equal(sim.state.views.till, 'Paid (C9)', mode);
    assert.equal(sim.isWon(), true, mode);
  }
  assert.equal(createMission1Simulator().retryPurchase({ mode: 'reconcile_status' }).lookupKey, 'K17');
  assert.equal(createMission1Simulator().retryPurchase({ mode: 'bogus' }).ok, false);
  assert.equal(createMission1Simulator().retryPurchase({ mode: 'same_key', amountPaise: -5 }).ok, false);
});

test('same key with a changed amount conflicts (409) and never charges or overwrites', () => {
  const sim = createMission1Simulator();
  const result = sim.retryPurchase({ mode: 'same_key', amountPaise: 12000 });
  assert.equal(result.ok, false);
  assert.equal(result.conflict, true);
  assert.equal(result.status, 409);
  assert.equal(result.code, 'IDEMPOTENCY_CONFLICT');
  assert.equal(result.message, 'Same key K17 with changed amount MUST conflict (409), never silently charge or overwrite!');
  assert.equal(o17Captures(sim).length, 1);
  assert.equal(sim.state.captures[0].amountPaise, 10000);
  assert.equal(sim.state.order.amountPaise, 10000);
  assert.equal(sim.state.order.state, 'CONFLICT');
  assert.equal(sim.state.views.phone, 'Pending', 'a refused request does not repaint the screens');
  assert.equal(sim.isWon(), false);

  assert.equal(sim.retryPurchase({ mode: 'same_key' }).ok, true, 'the honest retry still resolves it');
  assert.equal(sim.isWon(), true);
  const afterWin = sim.retryPurchase({ mode: 'same_key', amountPaise: 9999 });
  assert.equal(afterWin.status, 409);
  assert.equal(sim.state.order.state, 'CAPTURED', 'a late conflict cannot demote a captured order');
});

test('a duplicate webhook W1 is applied once, whether replayed manually or delivered on schedule', () => {
  const manual = createMission1Simulator();
  const first = manual.deliverWebhook({ eventId: 'W1' });
  assert.equal(first.outcome, 'DELIVERED');
  assert.equal(manual.state.order.state, 'CAPTURED');
  assert.equal(manual.state.views.phone, 'Paid (C9)');
  const second = manual.deliverWebhook({ eventId: 'W1' });
  assert.equal(second.outcome, 'DEDUPLICATED');
  assert.deepEqual(manual.state.appliedEvents, ['W1']);
  assert.equal(o17Captures(manual).length, 1);
  assert.equal(manual.deliverWebhook({ eventId: 'W1' }).outcome, 'DEDUPLICATED', 'a third replay is still harmless');
  assert.equal(manual.deliverWebhook({ eventId: 'W9' }).ok, false);

  const scheduled = createMission1Simulator();
  const waited = scheduled.wait({ ticks: 30 });
  assert.deepEqual(waited.delivered.map(item => [item.dueTick, item.outcome]), [[15, 'DELIVERED'], [21, 'DEDUPLICATED']]);
  assert.deepEqual(scheduled.state.deliveries.map(item => item.outcome), ['DELIVERED', 'DEDUPLICATED']);
  assert.equal(scheduled.isWon(), true, 'the webhook is also an honest way to converge');
  assert.equal(scheduled.wait({ ticks: 0 }).ok, false);
});

test('a stale Pending event never regresses CAPTURED', () => {
  const sim = createMission1Simulator();
  sim.retryPurchase({ mode: 'same_key' });
  const stale = sim.deliverWebhook({ stalePending: true });
  assert.equal(stale.outcome, 'IGNORED_STALE');
  assert.equal(stale.regressed, false);
  assert.equal(sim.state.order.state, 'CAPTURED');
  assert.equal(sim.state.views.phone, 'Paid (C9)');
  assert.equal(sim.isWon(), true);
  assert.equal(sim.deliverWebhook({ stalePending: true, eventId: 'W0' }).outcome, 'IGNORED_STALE', 'the same stale event can arrive again');

  const early = createMission1Simulator();
  const harmless = early.deliverWebhook({ stalePending: true });
  assert.equal(harmless.outcome, 'DELIVERED', 'before capture a pending event is just old news');
  assert.equal(early.state.order.state, 'PENDING');
  assert.equal(early.deliverWebhook({ eventId: 'W1' }).outcome, 'DELIVERED');
  assert.equal(early.state.order.state, 'CAPTURED');
});

test('painting the screen green without provider evidence is rejected and changes nothing', () => {
  const sim = createMission1Simulator();
  const before = sim.state;
  const result = sim.paintScreenGreenOnly();
  assert.equal(result.ok, false);
  assert.equal(result.unsafe, true);
  assert.equal(result.reason, 'Repainting UI green without provider evidence fabricates payment truth.');
  const after = sim.state;
  assert.deepEqual(after.views, before.views);
  assert.deepEqual(after.order, before.order);
  assert.deepEqual(after.captures, before.captures);
  assert.equal(sim.isWon(), false);
  assert.equal(sim.summary().fabricationAttempts, 1);
});

test('an unreachable processor ends honestly as UNRESOLVED with a deadline instead of a fake answer', () => {
  const sim = createMission1Simulator();
  sim.setProcessorReachable(false);
  const blocked = sim.retryPurchase({ mode: 'same_key' });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.unreachable, true);
  assert.equal(blocked.code, 'PROCESSOR_UNREACHABLE');
  assert.equal(sim.retryPurchase({ mode: 'new_key' }).unreachable, true, 'no blind new-key gamble while the link is down');
  assert.equal(o17Captures(sim).length, 1);
  assert.equal(sim.investigate('processor').unreachable, true);
  assert.equal(sim.state.views.processor, 'HIDDEN');
  assert.equal(sim.state.order.state, 'PENDING');

  const tickBefore = sim.clock;
  const result = sim.markUnresolvedFollowUp();
  assert.equal(result.ok, true);
  assert.equal(result.state, 'UNRESOLVED');
  assert.equal(result.honest, true);
  assert.equal(result.processorReachable, false);
  assert.ok(result.followUpDeadlineTick > sim.clock);
  assert.equal(sim.state.followUp.deadlineTick, result.followUpDeadlineTick);
  assert.ok(result.followUpDeadlineTick > tickBefore);
  assert.equal(sim.state.order.state, 'UNRESOLVED');
  assert.match(sim.state.views.phone, /Unresolved/);
  assert.match(sim.state.views.till, /Unresolved/);
  assert.doesNotMatch(`${sim.state.views.phone} ${sim.state.views.till}`, /Paid|Captured/);
  assert.equal(sim.isWon(), false);
  assert.equal(sim.getOutcome(), 'HONEST_UNRESOLVED');

  sim.setProcessorReachable(true);
  assert.equal(sim.retryPurchase({ mode: 'reconcile_status' }).ok, true);
  assert.equal(sim.state.followUp, null, 'provider evidence clears the follow-up');
  assert.equal(sim.isWon(), true);
});

test('unresolved is refused when the answer is already known, and says so when the processor was reachable', () => {
  const captured = createMission1Simulator();
  captured.retryPurchase({ mode: 'same_key' });
  const refused = captured.markUnresolvedFollowUp();
  assert.equal(refused.ok, false);
  assert.equal(captured.state.order.state, 'CAPTURED');

  const reachable = createMission1Simulator();
  const degraded = reachable.markUnresolvedFollowUp();
  assert.equal(degraded.ok, true);
  assert.equal(degraded.couldHaveReconciled, true);
  assert.match(degraded.message, /reconcile/);
});

test('rewind accepts a checkpoint label, rejects unknown ones, and keeps earlier checkpoints', () => {
  const sim = createMission1Simulator();
  sim.saveCheckpoint('first');
  sim.retryPurchase({ mode: 'new_key' });
  sim.saveCheckpoint('second');
  assert.deepEqual(sim.listCheckpoints().map(item => item.label), ['first', 'second']);
  const result = sim.rewind('first');
  assert.equal(result.ok, true);
  assert.equal(o17Captures(sim).length, 1);
  assert.deepEqual(sim.listCheckpoints().map(item => item.label), ['first'], 'a checkpoint from the discarded timeline is gone');
  assert.equal(sim.rewind('second').ok, false);
  assert.equal(sim.rewind('second').unknownCheckpoint, true);
  assert.equal(sim.rewind().ok, false);
  assert.equal(sim.rewind('first').ok, true, 'the same checkpoint can be used again');
});

test('every command advances the deterministic clock and the command log records it', () => {
  const sim = createMission1Simulator();
  let last = sim.clock;
  for (const run of [
    () => sim.saveCheckpoint('a'),
    () => sim.investigate('screens'),
    () => sim.retryPurchase({ mode: 'reconcile_status' }),
    () => sim.deliverWebhook({ eventId: 'W1' }),
    () => sim.paintScreenGreenOnly(),
    () => sim.markUnresolvedFollowUp()
  ]) {
    run();
    assert.ok(sim.clock > last);
    last = sim.clock;
  }
  const log = sim.commandLog;
  assert.deepEqual(log.map(entry => entry.command), ['saveCheckpoint', 'investigate', 'retryPurchase', 'deliverWebhook', 'paintScreenGreenOnly', 'markUnresolvedFollowUp']);
  assert.deepEqual(log.map(entry => entry.seq), [1, 2, 3, 4, 5, 6]);
  assert.ok(log.every(entry => entry.tickAfter > entry.tickBefore));
  assert.deepEqual(log[2].args, [{ mode: 'reconcile_status' }]);
});

test('seed plus command log replays to an identical simulator, including rewinds and refused commands', () => {
  const sim = createMission1Simulator(42);
  sim.investigate('journal');
  sim.saveCheckpoint('before');
  sim.retryPurchase({ mode: 'new_key' });
  sim.paintScreenGreenOnly();
  sim.rewind('before');
  sim.retryPurchase({ mode: 'same_key', amountPaise: 1 });
  sim.deliverWebhook({ stalePending: true });
  sim.wait({ ticks: 25 });
  sim.retryPurchase({ mode: 'same_key' });

  const rebuilt = replayCommandLog(MISSION_IDS.chai, 42, JSON.parse(JSON.stringify(sim.commandLog)));
  sameState(rebuilt, sim);
  assert.deepEqual(rebuilt.commandLog, sim.commandLog);
  assert.equal(rebuilt.isWon(), sim.isWon());
  assert.deepEqual(rebuilt.summary(), sim.summary());

  const prefix = replayCommandLog(MISSION_IDS.chai, 42, sim.commandLog.slice(0, 3));
  assert.equal(prefix.commandLog.length, 3);
  assert.notDeepEqual(prefix.state, sim.state);
  assert.throws(() => replayCommandLog(MISSION_IDS.chai, 42, [{ command: 'constructor', args: [] }]), /unknown command/);
  assert.throws(() => replayCommandLog(MISSION_IDS.chai, 42, [{ command: '__proto__' }]), /unknown command/);
  assert.throws(() => createSimulatorForMission('nope'), /Unknown mission/);
});

test('simulator state is a snapshot: mutating it cannot change the simulation', () => {
  const sim = createMission1Simulator();
  const leaked = sim.state;
  leaked.captures.push({ id: 'EVIL' });
  leaked.order.state = 'CAPTURED';
  leaked.views.phone = 'Paid (C9)';
  assert.equal(sim.state.captures.length, 1);
  assert.equal(sim.state.order.state, 'PENDING');
  assert.equal(sim.state.views.phone, 'Pending');
  const log = sim.commandLog;
  log.push({ command: 'wait' });
  assert.equal(sim.commandLog.length, 0);
});

/* ------------------------------------------------------------------ */
/* Mission 2 · the gates freeze at the encore                          */
/* ------------------------------------------------------------------ */

test('mission 2 starts as WAN down, LAN up, with a healthy cloud over cellular and a usable local fallback', () => {
  const sim = createMission2Simulator();
  const state = sim.state;
  assert.equal(sim.seed, 77);
  assert.equal(state.queue, 120);
  assert.equal(state.arrivalRatePerMin, 30);
  assert.equal(state.wanUp, false);
  assert.equal(state.lanUp, true);
  assert.equal(state.cloudHealthOnCellular, true);
  assert.equal(state.cloudTimeoutSeconds, 10);
  assert.equal(state.manifest.ageMinutes, 14);
  assert.equal(state.manifest.signed, true);
  assert.equal(state.manifest.verificationKeysCached, true);
  assert.equal(state.warmStandbyLocalStore, true);
  assert.deepEqual(state.tickets.find(ticket => ticket.id === 'T-408'), { id: 'T-408', issuer: 'monsoon-box-office', gateScope: 'north', signedAtTick: -14, valid: true });

  const network = sim.investigate('network');
  assert.equal(network.diagnosis, 'WAN_DOWN_LAN_UP');
  assert.equal(network.wanUp, false);
  assert.equal(network.lanUp, true);
  assert.equal(sim.investigate('cloud_health').diagnosis, 'CLOUD_HEALTHY_ROAD_CLOSED');
  assert.equal(sim.investigate('manifest').canVerifyOffline, true);
  assert.equal(sim.investigate('standby_store').atomicInsertSupported, true);
  assert.equal(sim.investigate('nonsense').ok, false);
  assert.equal(sim.clock, 0, 'reading dashboards costs no gate minutes');
});

test('adding cloud replicas cannot fix a WAN timeout and the queue worsens', () => {
  const sim = createMission2Simulator();
  const result = sim.tryAction('add_cloud_replicas');
  assert.equal(result.ok, false);
  assert.equal(result.ineffective, true);
  assert.equal(result.wanUp, false);
  assert.equal(result.cloudTimeoutSeconds, 10);
  assert.equal(result.queueBefore, 120);
  assert.equal(result.queue, 150);
  assert.equal(result.queueWorsened, true);
  assert.equal(sim.state.wanUp, false);
  assert.equal(sim.state.cloudTimeoutSeconds, 10);
  assert.ok(sim.state.cloudReplicas > 2);
  assert.equal(sim.tryAction('add_cloud_replicas').queue, 180);
  assert.equal(sim.tryAction('teleport').ok, false);
});

test('waving everyone through admits the copied ticket T-408 twice', () => {
  const sim = createMission2Simulator();
  const result = sim.tryAction('wave_everyone_through');
  assert.equal(result.ok, false);
  assert.equal(result.unsafe, true);
  assert.equal(result.duplicateAdmitted, true);
  assert.equal(result.ticketId, 'T-408');
  assert.equal(result.admittedCount, 2);
  assert.equal(result.queue, 0);
  const redemptions = sim.state.redemptions.filter(item => item.ticketId === 'T-408');
  assert.equal(redemptions.length, 2);
  assert.notEqual(redemptions[0].site, redemptions[1].site);
  assert.deepEqual(Object.keys(redemptions[0]).sort(), ['operationId', 'site', 'tick', 'ticketId']);
  assert.equal(sim.state.integrityBreached, true);
  assert.equal(sim.isWon(), false, 'an empty queue with no policy is not a win');
});

test('simultaneous scans: no atomic store admits both, an atomic store admits one and rejects the twin', () => {
  const racy = createMission2Simulator().simulateConcurrentScan('T-408', { useAtomicLocalStore: false });
  assert.equal(racy.duplicateAdmitted, true);
  assert.equal(racy.admittedCount, 2);
  assert.equal(racy.rejectedCount, 0);
  assert.equal(racy.outcome, 'DUPLICATE_ADMITTED');
  assert.equal(racy.ok, false);

  const defaulted = createMission2Simulator().simulateConcurrentScan('T-408');
  assert.equal(defaulted.duplicateAdmitted, true, 'the default store is the racy one');

  const sim = createMission2Simulator();
  const atomic = sim.simulateConcurrentScan('T-408', { useAtomicLocalStore: true });
  assert.equal(atomic.admittedCount, 1);
  assert.equal(atomic.rejectedCount, 1);
  assert.equal(atomic.duplicateAdmitted, false);
  assert.equal(atomic.outcome, 'DUPLICATE_REJECTED');
  assert.equal(atomic.admittedBy, 'scanner_a');
  assert.equal(atomic.rejectedBy, 'scanner_b');
  assert.equal(atomic.ok, true);
  assert.equal(sim.state.redemptions.filter(item => item.ticketId === 'T-408').length, 1, 'UNIQUE(ticketId)');
  const again = sim.simulateConcurrentScan('T-408', { useAtomicLocalStore: true });
  assert.equal(again.outcome, 'ALREADY_REDEEMED');
  assert.equal(again.admittedCount, 0);
  assert.equal(sim.state.integrityBreached, false);
});

test('tickets are verified locally: forged and unknown tickets are rejected without any cloud', () => {
  const sim = createMission2Simulator();
  const forged = sim.simulateConcurrentScan('T-777', { useAtomicLocalStore: true });
  assert.equal(forged.outcome, 'REJECTED_INVALID_SIGNATURE');
  assert.equal(forged.admittedCount, 0);
  const unknown = sim.simulateConcurrentScan('T-000', { useAtomicLocalStore: true });
  assert.equal(unknown.outcome, 'REJECTED_UNKNOWN_TICKET');
  assert.equal(sim.state.redemptions.length, 0);
  assert.equal(sim.state.wanUp, false);
});

test('an isolated lane without pre-partitioned rights holds for a human instead of granting global uniqueness', () => {
  const sim = createMission2Simulator();
  for (const options of [{ isolatedLane: true }, { isolatedLane: true, useAtomicLocalStore: true }]) {
    const result = sim.simulateConcurrentScan('T-408', options);
    assert.equal(result.outcome, 'EXCEPTION_HELD');
    assert.equal(result.admittedCount, 0);
    assert.equal(result.heldCount, 2);
    assert.equal(result.exceptionQueued, true);
    assert.equal(result.globalUniquenessGuaranteed, false);
    assert.equal(result.duplicateAdmitted, false);
  }
  assert.equal(sim.state.redemptions.length, 0, 'nothing was admitted');
  assert.equal(sim.state.exceptionQueue.length, 2);
  assert.equal(sim.state.exceptionQueue[0].ticketId, 'T-408');
  assert.equal(sim.state.integrityBreached, false);

  // Pre-partitioned rights make a lane the single authority for its own slice, and only that slice.
  const partitioned = createMission2Simulator();
  const own = partitioned.simulateConcurrentScan('T-408', { isolatedLane: true, prePartitionedRights: true, useAtomicLocalStore: true });
  assert.equal(own.outcome, 'ADMITTED_WITHIN_PARTITION');
  assert.equal(own.admittedCount, 1);
  assert.equal(own.rejectedCount, 1);
  assert.equal(own.globalUniquenessGuaranteed, false);
  const foreign = partitioned.simulateConcurrentScan('T-515', { isolatedLane: true, prePartitionedRights: true, useAtomicLocalStore: true });
  assert.equal(foreign.outcome, 'EXCEPTION_HELD');
  const nonAtomic = createMission2Simulator().simulateConcurrentScan('T-408', { isolatedLane: true, prePartitionedRights: true });
  assert.equal(nonAtomic.duplicateAdmitted, true, 'owning the slice is not enough without an atomic insert');
});

test('lane arithmetic: 2 lanes clear 120 in 12 minutes, 3 lanes in 4', () => {
  const two = createMission2Simulator().configureGatePolicy({ ...POLICY, activeLanes: 2, clearingEstimateMinutes: 12 });
  assert.equal(two.ok, true);
  assert.equal(two.capacityPerMin, 40);
  assert.equal(two.netDrainPerMin, 10);
  assert.equal(two.actualClearMinutes, 12);
  assert.equal(two.estimateAccurate, true);
  assert.equal(two.operationalScore, 100);
  assert.equal(two.scoring.debrief.capacityReasoning, 2);
  assert.ok(two.debrief.some(line => /12 minutes/.test(line)) && two.debrief.some(line => /3 lanes in 4 minutes/.test(line)));

  const three = createMission2Simulator().configureGatePolicy({ ...POLICY, activeLanes: 3, clearingEstimateMinutes: 4 });
  assert.equal(three.netDrainPerMin, 30);
  assert.equal(three.actualClearMinutes, 4);
  assert.equal(three.estimateAccurate, true);

  const mismatched = createMission2Simulator().configureGatePolicy({ ...POLICY, activeLanes: 3, clearingEstimateMinutes: 12 });
  assert.equal(mismatched.ok, true, 'a wrong estimate is graded, not blocked');
  assert.equal(mismatched.estimateAccurate, false);
  assert.equal(mismatched.operationalScore, 75);
  assert.equal(mismatched.debriefScore, 1);
  assert.equal(createMission2Simulator().configureGatePolicy({ ...POLICY, activeLanes: 2, clearingEstimateMinutes: 4 }).estimateAccurate, false);
  assert.equal(createMission2Simulator().configureGatePolicy({ ...POLICY, activeLanes: 2 }).estimateAccurate, false);

  for (const [lanes, minutes] of [[2, 12], [3, 4]]) {
    const sim = createMission2Simulator();
    sim.configureGatePolicy({ ...POLICY, activeLanes: lanes });
    assert.equal(sim.wait({ minutes: minutes - 1 }).cleared, false, `${lanes} lanes are not done a minute early`);
    assert.equal(sim.isWon(), false);
    const done = sim.wait({ minutes: 1 });
    assert.equal(done.cleared, true);
    assert.equal(done.queue, 0);
    assert.equal(done.clearedAtMinute, minutes);
    assert.equal(sim.isWon(), true);
    assert.equal(sim.wait({ minutes: 10 }).queue, 0, 'it stays cleared while 30 a minute keep arriving');
  }
});

test('gate policy validation rejects unsafe or insufficient configurations and leaves the gate unchanged', () => {
  const sim = createMission2Simulator();
  const cases = [
    [{ cutoffPolicy: 'wait_for_cloud', useAtomicLocalStore: true, activeLanes: 3 }, 'CUTOFF_POLICY'],
    [{ cutoffPolicy: 'wave_through', useAtomicLocalStore: true, activeLanes: 3 }, 'CUTOFF_POLICY'],
    [{ ...POLICY, useAtomicLocalStore: false, activeLanes: 3 }, 'NON_ATOMIC_STORE'],
    [{ ...POLICY, activeLanes: 1 }, 'TOO_FEW_LANES'],
    [{ ...POLICY, activeLanes: 2.5 }, 'TOO_FEW_LANES'],
    [{ ...POLICY, activeLanes: 9 }, 'LANES_EXCEED_VENUE']
  ];
  for (const [options, code] of cases) {
    const result = sim.configureGatePolicy(options);
    assert.equal(result.ok, false, code);
    assert.ok(result.issues.some(issue => issue.code === code), code);
  }
  assert.equal(sim.state.policy, null);
  const single = sim.configureGatePolicy({ ...POLICY, activeLanes: 1, clearingEstimateMinutes: 'never' });
  assert.equal(single.netDrainPerMin, -10);
  assert.equal(single.actualClearMinutes, null);
  assert.equal(single.estimateAccurate, true, 'knowing a single lane never clears is the right arithmetic');
  assert.equal(single.ok, false);
  assert.equal(sim.configureGatePolicy({}).ok, false);
  assert.equal(sim.isWon(), false);
  assert.equal(sim.wait({ minutes: 5 }).queue, 270, 'with no policy the queue keeps growing by 30 a minute');
});

test('mission 2 rewind removes unsafe experiments so a clean win is still possible', () => {
  const sim = createMission2Simulator();
  sim.saveCheckpoint('before live tests');
  sim.tryAction('add_cloud_replicas');
  sim.tryAction('wave_everyone_through');
  assert.equal(sim.state.integrityBreached, true);
  const back = sim.rewind('before live tests');
  assert.equal(back.ok, true);
  assert.equal(sim.state.queue, 120);
  assert.equal(sim.clock, 0);
  assert.equal(sim.state.redemptions.length, 0);
  assert.equal(sim.state.integrityBreached, false);
  assert.ok(back.discardedEvidence.length >= 2 && back.discardedEvidence.every(item => item.timeline === 'discarded'));

  sim.configureGatePolicy({ ...POLICY, activeLanes: 2, clearingEstimateMinutes: 12 });
  sim.wait({ minutes: 12 });
  assert.equal(sim.isWon(), true);
  assert.equal(sim.summary().clean, true);
  assert.equal(sim.summary().unsafeActions, 1, 'what you tried is remembered even though the world was rewound');

  const scarred = createMission2Simulator();
  scarred.tryAction('wave_everyone_through');
  scarred.configureGatePolicy({ ...POLICY, activeLanes: 3 });
  scarred.wait({ minutes: 4 });
  assert.equal(scarred.isWon(), false);
  assert.equal(scarred.summary().clean, false);
});

test('mission 2 replays deterministically, including random-looking operation ids', () => {
  const build = seed => {
    const sim = createMission2Simulator(seed);
    sim.simulateConcurrentScan('T-408');
    sim.simulateConcurrentScan('T-401', { useAtomicLocalStore: true });
    sim.tryAction('wave_everyone_through');
    sim.configureGatePolicy({ ...POLICY, activeLanes: 3, clearingEstimateMinutes: 4 });
    sim.wait({ minutes: 5 });
    return sim;
  };
  const a = build(77);
  sameState(replayCommandLog(MISSION_IDS.gates, 77, a.commandLog), a);
  sameState(build(77), a);
  const ids = sim => sim.state.redemptions.map(item => item.operationId);
  assert.notDeepEqual(ids(build(5)), ids(a), 'a different seed gives different operation ids');
  assert.equal(build(5).state.queue, a.state.queue, 'but the same outcome');
});

/* ------------------------------------------------------------------ */
/* Mission 3 · tomorrow's stage has no cloud                           */
/* ------------------------------------------------------------------ */

const cloneStage = overrides => ({ ...GOOD_STAGE, ...overrides });

test('mission 3 cold boot is hard air-gap: the uplink stays unplugged however you ask', () => {
  const sim = createMission3Simulator();
  assert.equal(sim.seed, 99);
  assert.equal(sim.state.wanUp, false);
  for (const action of ['plug_in_wan', 'pull_from_cloud_registry', 'phone_home_license_check']) {
    const result = sim.tryAction(action);
    assert.equal(result.ok, false);
    assert.equal(result.hardMode, true);
    assert.equal(result.wanUp, false);
  }
  assert.equal(sim.tryAction('wish_harder').ok, false);
  assert.equal(sim.state.wanUp, false);

  assert.equal(sim.coldBoot().needsArchitecture, true);
  sim.configureArchitecture(GOOD_STAGE);
  const boot = sim.coldBoot();
  assert.equal(boot.wanUp, false);
  assert.equal(boot.booted, true);
  assert.equal(boot.metrics.servicesStarted, boot.metrics.servicesExpected);
  assert.equal(sim.state.wanUp, false);
});

test('design validation rejects incomplete or unknown choices and changing the design clears old trial results', () => {
  const sim = createMission3Simulator();
  const incomplete = sim.configureArchitecture({ powerAndDns: 'ups_local_dns_ntp' });
  assert.equal(incomplete.ok, false);
  assert.equal(incomplete.issues.length, 5);
  const unknown = sim.configureArchitecture(cloneStage({ localAuth: 'trust_me_bro' }));
  assert.equal(unknown.ok, false);
  assert.equal(unknown.issues[0].code, 'UNKNOWN_OPTION');
  assert.equal(sim.state.architecture, null);
  assert.equal(sim.runFaultTrial('boot_without_dns').needsArchitecture, true);
  assert.equal(sim.runFaultTrial('imaginary_fault').unknownFault, true);

  sim.configureArchitecture(GOOD_STAGE);
  sim.runAllTrials();
  assert.equal(sim.isWon(), true);
  sim.configureArchitecture(cloneStage({ moneyBoundary: 'unbounded_offline_card_queue' }));
  assert.equal(sim.isWon(), false, 'a new design has to be proven again');
  assert.deepEqual(sim.state.trialResults, {});
});

test('boot without DNS fails unless the stage brings its own battery, names and time', () => {
  for (const [choice, started] of [['cloud_dns_only', 0], ['ups_only_no_dns', 3]]) {
    const sim = createMission3Simulator();
    sim.configureArchitecture(cloneStage({ powerAndDns: choice }));
    const result = sim.runFaultTrial('boot_without_dns');
    assert.equal(result.passed, false, choice);
    assert.equal(result.metrics.servicesStarted, started, choice);
    assert.equal(result.metrics.wanUp, false);
    assert.equal(sim.coldBoot().booted, false, choice);
  }
  const sim = createMission3Simulator();
  sim.configureArchitecture(GOOD_STAGE);
  assert.equal(sim.runFaultTrial('boot_without_dns').passed, true);
});

test('a batch imported twice is applied once only with a durable outbox and idempotent import', () => {
  const good = createMission3Simulator();
  good.configureArchitecture(GOOD_STAGE);
  const safe = good.runFaultTrial('duplicate_batch_import');
  assert.equal(safe.passed, true);
  assert.deepEqual([safe.metrics.expected, safe.metrics.applied, safe.metrics.duplicates, safe.metrics.skippedAsAlreadyApplied], [3, 3, 0, 3]);
  const receipts = good.state.importReceipts;
  assert.equal(receipts.length, 3);
  assert.deepEqual(Object.keys(receipts[0]).sort(), ['digest', 'sequence', 'site']);
  assert.deepEqual(Object.keys(good.state.journals[0]).sort(), ['eventId', 'payload', 'sequence', 'site']);

  for (const choice of ['in_memory_queue', 'append_only_no_dedupe']) {
    const sim = createMission3Simulator();
    sim.configureArchitecture(cloneStage({ durableStore: choice }));
    const result = sim.runFaultTrial('duplicate_batch_import');
    assert.equal(result.passed, false, choice);
    assert.equal(result.metrics.applied, 6, choice);
    assert.equal(result.metrics.duplicates, 3, choice);
    assert.equal(sim.state.importReceipts.length, 0, choice);
  }
});

test('a stale backup or full disk loses events unless the disk is budgeted and the journal is replayed', () => {
  const good = createMission3Simulator();
  good.configureArchitecture(GOOD_STAGE);
  const safe = good.runFaultTrial('stale_backup_or_full_disk');
  assert.equal(safe.passed, true);
  assert.equal(safe.metrics.lostEvents, 0);
  assert.equal(safe.metrics.diskFullAtEvent, null);
  assert.equal(safe.metrics.restoredToSequence, safe.metrics.journalHead);

  const stale = createMission3Simulator();
  stale.configureArchitecture(cloneStage({ opsAndBackup: 'nightly_cloud_backup' }));
  const lossy = stale.runFaultTrial('stale_backup_or_full_disk');
  assert.equal(lossy.passed, false);
  assert.equal(lossy.metrics.lostEvents, 60);
  assert.equal(lossy.metrics.restoredToSequence, 40);

  const full = createMission3Simulator();
  full.configureArchitecture(cloneStage({ opsAndBackup: 'unbounded_logs_manual_restore' }));
  const overflowed = full.runFaultTrial('stale_backup_or_full_disk');
  assert.equal(overflowed.passed, false);
  assert.ok(overflowed.metrics.diskFullAtEvent >= 55 && overflowed.metrics.diskFullAtEvent < 75);
  assert.equal(overflowed.metrics.lostEvents, 100 - overflowed.metrics.diskFullAtEvent);
  const again = createMission3Simulator();
  again.configureArchitecture(cloneStage({ opsAndBackup: 'unbounded_logs_manual_restore' }));
  assert.equal(again.runFaultTrial('stale_backup_or_full_disk').metrics.diskFullAtEvent, overflowed.metrics.diskFullAtEvent, 'same seed, same disaster');
});

test('offline money stays honest: faking a bank settlement fails, cash or capped prefunded credit passes', () => {
  const fake = createMission3Simulator();
  fake.configureArchitecture(cloneStage({ moneyBoundary: 'fake_card_settlement' }));
  const lie = fake.runFaultTrial('offline_money_boundary');
  assert.equal(lie.passed, false);
  assert.equal(lie.metrics.bankSettlementClaimed, true);
  assert.equal(lie.kind, 'design_boundary');
  assert.match(lie.symptom, /without the bank/);

  const queue = createMission3Simulator();
  queue.configureArchitecture(cloneStage({ moneyBoundary: 'unbounded_offline_card_queue' }));
  assert.equal(queue.runFaultTrial('offline_money_boundary').passed, false, 'an uncapped queue is not honest either');

  const honest = createMission3Simulator();
  honest.configureArchitecture(GOOD_STAGE);
  const result = honest.runFaultTrial('offline_money_boundary');
  assert.equal(result.passed, true);
  assert.equal(result.metrics.bankSettlementClaimed, false);
  assert.ok(result.metrics.exposureCapPaise > 0);
});

test('offline identity and rebuild need local trust roots and preloaded signed bundles', () => {
  for (const [dimension, choice, fault] of [
    ['localAuth', 'cloud_oidc_login', 'offline_identity'],
    ['localAuth', 'shared_admin_password', 'offline_identity'],
    ['offlineRegistry', 'pull_images_on_boot', 'offline_rebuild'],
    ['offlineRegistry', 'laptop_downloads_cache', 'offline_rebuild']
  ]) {
    const sim = createMission3Simulator();
    sim.configureArchitecture(cloneStage({ [dimension]: choice }));
    assert.equal(sim.runFaultTrial(fault).passed, false, `${dimension}=${choice}`);
  }
  const sim = createMission3Simulator();
  sim.configureArchitecture(GOOD_STAGE);
  assert.equal(sim.runFaultTrial('offline_identity').metrics.revocationListLocal, true);
  assert.equal(sim.runFaultTrial('offline_rebuild').metrics.rebuildMinutes, 18);
});

test('mission 3 is won only when all six offline faults pass with the uplink still unplugged', () => {
  const sim = createMission3Simulator();
  sim.configureArchitecture(GOOD_STAGE);
  assert.equal(sim.isWon(), false, 'no trials have run yet');
  for (const fault of MISSION3_FAULTS.slice(0, 5)) {
    assert.equal(sim.runFaultTrial(fault.id).passed, true, fault.id);
    assert.equal(sim.isWon(), false);
  }
  sim.runFaultTrial(MISSION3_FAULTS[5].id);
  assert.equal(sim.isWon(), true);
  assert.equal(sim.state.wanUp, false);
  assert.deepEqual(sim.summary().passedFaults, MISSION3_FAULTS.map(fault => fault.id));
  assert.deepEqual(MISSION3_FAULTS.map(fault => fault.id), [
    'boot_without_dns', 'duplicate_batch_import', 'stale_backup_or_full_disk', 'offline_money_boundary', 'offline_identity', 'offline_rebuild'
  ]);
  assert.equal(MISSION3_FAULTS.filter(fault => fault.kind === 'seeded_fault').length, 3);

  const naive = createMission3Simulator();
  naive.configureArchitecture({
    powerAndDns: 'cloud_dns_only', offlineRegistry: 'pull_images_on_boot', localAuth: 'cloud_oidc_login',
    durableStore: 'in_memory_queue', opsAndBackup: 'nightly_cloud_backup', moneyBoundary: 'fake_card_settlement'
  });
  const all = naive.runAllTrials();
  assert.equal(all.passedCount, 0);
  assert.equal(all.allPassed, false);
  assert.equal(naive.isWon(), false);
  assert.equal(naive.summary().failedFaults.length, 6);
});

test('evaluateArchitecture is a pure check: each option fails exactly its own fault', () => {
  const clean = evaluateArchitecture(GOOD_STAGE);
  assert.equal(clean.allPassed, true);
  assert.equal(clean.passedCount, 6);
  assert.equal(clean.wanUp, false);
  for (const [dimension, spec] of Object.entries(ARCHITECTURE_OPTIONS)) {
    assert.equal(Object.values(spec.options).filter(option => option.sound).length, 1, `${dimension} has exactly one sound option`);
    for (const [choice, option] of Object.entries(spec.options)) {
      const report = evaluateArchitecture(cloneStage({ [dimension]: choice }));
      const failed = report.faults.filter(fault => !fault.passed).map(fault => fault.faultId);
      assert.deepEqual(failed, option.sound ? [] : [spec.faultId], `${dimension}=${choice}`);
    }
  }
  assert.equal(evaluateArchitecture({}).passedCount, 0);
  assert.equal(evaluateArchitecture(null).allPassed, false);
  assert.equal(evaluateArchitecture(cloneStage({ moneyBoundary: 'fake_card_settlement' })).faults.find(f => f.faultId === 'offline_money_boundary').passed, false);
});

test('mission 3 replays deterministically from seed and command log', () => {
  const sim = createMission3Simulator(99);
  sim.tryAction('plug_in_wan');
  sim.saveCheckpoint('bench');
  sim.configureArchitecture(cloneStage({ opsAndBackup: 'unbounded_logs_manual_restore' }));
  sim.runAllTrials();
  sim.rewind('bench');
  sim.configureArchitecture(GOOD_STAGE);
  sim.runAllTrials();
  assert.equal(sim.isWon(), true);
  const rebuilt = replayCommandLog(MISSION_IDS.stage, 99, sim.commandLog);
  sameState(rebuilt, sim);
  assert.equal(rebuilt.isWon(), true);
  assert.equal(rebuilt.state.timeline, 2);
  assert.equal(rebuilt.state.discardedEvidence.length, 7, 'six failed trials and the first design were left on the discarded timeline');
});
