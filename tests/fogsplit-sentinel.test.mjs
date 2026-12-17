import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MONITORING_SUBAGENTS,
  createSentinelState,
  createSentinelSession,
  attemptBidOnSentinel,
  collectLiveDiagnostics,
  runMonitoringPipeline,
} from '../fogsplit/sentinel-monitor.js';

function studio(t, origin = 'http://127.0.0.1:8787') {
  const originalLocation = globalThis.location;
  const originalChannel = globalThis.BroadcastChannel;
  const channels = [];
  const directives = [];
  globalThis.location = new URL('/fogsplit/', origin);
  globalThis.BroadcastChannel = class {
    messages = [];
    constructor(name) {
      this.name = name;
      channels.push(this);
    }
    postMessage(message) { this.messages.push(message); }
    close() { this.closed = true; }
  };
  const session = createSentinelSession({ onDirective: payload => directives.push(payload) });
  t.after(() => {
    session.lock();
    globalThis.BroadcastChannel = originalChannel;
    if (originalLocation === undefined) delete globalThis.location;
    else globalThis.location = originalLocation;
  });
  const owner = { authenticated: true, role: 'super_admin', expiresAt: Date.now() + 60000, copilot: false };
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(owner));
  return { session, fetch, owner, channels, directives };
}

function makeSimState({
  tick = 20,
  mapId = 'nyc',
  overloaded = 0,
  waitingUrgency = 0.1,
  fairness = 92,
  happiness = 90,
  speed = 88,
} = {}) {
  const nodes = {
    root_nw: { id: 'root_nw', isLeaf: true, status: overloaded >= 1 ? 'overloaded' : 'ok', driverIds: [1], pingIds: [] },
    root_ne: { id: 'root_ne', isLeaf: true, status: overloaded >= 2 ? 'overloaded' : 'ok', driverIds: [2], pingIds: [] },
    root_sw: { id: 'root_sw', isLeaf: true, status: overloaded >= 3 ? 'overloaded' : 'ok', driverIds: [3], pingIds: [] },
    root_se: { id: 'root_se', isLeaf: true, status: 'ok', driverIds: [4], pingIds: [] },
  };
  const drivers = [
    { id: 1, status: 'idle' },
    { id: 2, status: 'idle' },
    { id: 3, status: 'idle' },
    { id: 4, status: 'idle' },
  ];
  const pings = waitingUrgency > 0
    ? [
        { id: 101, status: 'waiting', waitElapsedMs: Math.round(10000 * waitingUrgency), patienceMs: 10000 },
        { id: 102, status: 'waiting', waitElapsedMs: Math.round(10000 * waitingUrgency), patienceMs: 10000 },
      ]
    : [];

  return {
    tick,
    mapId,
    nodes,
    drivers,
    pings,
    stats: { served: 42, missed: 1 },
    dials: { happiness, speed, fairness },
  };
}

function makeLedger({ balanced = true, activeRail = 'FOG', txCount = 14 } = {}) {
  return {
    activeRail,
    totalSupplyMinted: 1000,
    accounts: {
      agentWalletTokens: balanced ? 400 : 450,
      platformTreasuryTokens: 250,
      driverPoolTokens: 200,
      reputationCollateralTokens: 100,
      exchangeEscrowTokens: 50,
    },
    metrics: { txCount },
  };
}

test('non-admin bids and locked pipeline executions are rejected with 403 and audited', () => {
  const state = createSentinelState();

  assert.equal(Object.isFrozen(MONITORING_SUBAGENTS), true);
  assert.equal(MONITORING_SUBAGENTS.length, 4);
  for (const agent of MONITORING_SUBAGENTS) {
    assert.equal(agent.privilege, 'SUPER_ADMIN_ONLY');
    assert.equal(agent.biddable, false);
  }

  const bidRes = attemptBidOnSentinel(state, {
    bidder: 'Vulture Hedge Agent',
    amountTokens: 250,
    isSuperAdmin: false,
  });
  assert.equal(bidRes.ok, false);
  assert.equal(bidRes.status, 403);
  assert.equal(bidRes.code, 'FORBIDDEN_SUPER_ADMIN_ONLY');
  assert.equal(state.blockedBidCount, 1);
  assert.equal(state.auditLog[0].type, 'BID_REJECTED_403');

  // Even claiming isSuperAdmin fails while session is locked
  const lockedAdminBid = attemptBidOnSentinel(state, {
    bidder: 'Spoofed Admin',
    amountTokens: 75,
    isSuperAdmin: true,
  });
  assert.equal(lockedAdminBid.ok, false);
  assert.equal(lockedAdminBid.status, 403);
  assert.equal(lockedAdminBid.code, 'FORBIDDEN_SUPER_ADMIN_ONLY');
  assert.equal(state.blockedBidCount, 2);

  const lockedSweep = runMonitoringPipeline(state);
  assert.equal(lockedSweep.ok, false);
  assert.equal(lockedSweep.status, 403);
  assert.equal(lockedSweep.code, 'FORBIDDEN_SUPER_ADMIN_ONLY');
  assert.equal(state.sweepCount, 0);

  // Audit log stays capped at 30 entries under repeated bid floods
  for (let i = 0; i < 35; i += 1) {
    attemptBidOnSentinel(state, { bidder: `Bot-${i}`, amountTokens: 10, isSuperAdmin: false });
  }
  assert.equal(state.auditLog.length, 30);
  assert.equal(state.blockedBidCount, 37);
});

test('public FogSplit never contacts Studio, samples diagnostics, or opens a channel', async t => {
  const { session, fetch, channels } = studio(t, 'https://nishad.ai');
  for (const origin of ['https://nishad.ai', 'http://localhost.example:8787', 'http://192.168.1.1']) {
    globalThis.location = new URL(origin);
    assert.equal(await session.verify(), false);
  }
  session.state.unlocked = true;
  session.state.expiresAt = Date.now() + 60000;
  assert.equal(collectLiveDiagnostics(session.state), null);
  assert.equal(runMonitoringPipeline(session.state).status, 403);
  session.publish({ healthScore: 99 });
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal(channels.length, 0);
});

test('loopback fails closed on missing, malformed, expired, denied or unavailable owner sessions', async t => {
  const { session, owner, channels, fetch } = studio(t);
  for (const result of [
    { authenticated: false }, { ...owner, authenticated: 'true' }, { ...owner, role: 'viewer' },
    { ...owner, expiresAt: Date.now() }, { ...owner, expiresAt: String(owner.expiresAt) },
    { ...owner, expiresAt: undefined },
  ]) {
    fetch.mock.mockImplementation(async () => Response.json(result));
    assert.equal(await session.verify(), false);
  }
  fetch.mock.mockImplementation(async () => Response.json(owner, { status: 403 }));
  assert.equal(await session.verify(), false);
  fetch.mock.mockImplementation(async () => new Response('<html>not Studio</html>'));
  assert.equal(await session.verify(), false);
  fetch.mock.mockImplementation(async () => { throw new Error('offline'); });
  assert.equal(await session.verify(), false);
  assert.equal(session.active, false);
  assert.equal(channels.length, 0);
});

test('a cross-tab lock clears monitoring and invalidates an in-flight recheck', async t => {
  const { session, fetch, owner, channels, directives } = studio(t, 'http://localhost:9911');
  assert.equal(await session.verify(), true);
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(url, '/api/session');
  assert.equal(options.method, 'GET');
  assert.equal(options.credentials, 'same-origin');
  assert.equal(options.cache, 'no-store');
  assert.equal(options.redirect, 'error');
  const [channel] = channels;
  assert.equal(channel.name, 'fogsplit-sentinel-telemetry');
  const receive = channel.onmessage;
  receive({ data: { type: 'directive', payload: { prompt: 'local' } } });
  assert.deepEqual(directives, [{ prompt: 'local' }]);
  session.publish({ healthScore: 80 });
  assert.deepEqual(channel.messages, [{ type: 'telemetry', payload: { healthScore: 80 } }]);
  session.state.autoSelfImprove = true;
  runMonitoringPipeline(session.state);
  let resolve;
  fetch.mock.mockImplementation(() => new Promise(done => { resolve = done; }));
  const recheck = session.verify();
  receive({ data: { type: 'lock' } });
  resolve(Response.json(owner));
  assert.equal(await recheck, false);
  assert.equal(channel.closed, true);
  assert.equal(session.active, false);
  assert.deepEqual(session.state, createSentinelState());
  receive({ data: { type: 'directive', payload: { prompt: 'stale' } } });
  session.publish({ healthScore: 90 });
  assert.equal(directives.length, 1);
  assert.equal(channel.messages.length, 1);
  fetch.mock.mockImplementation(async () => Response.json(owner));
  assert.equal(await session.verify(), true);
  receive({ data: { type: 'directive', payload: { prompt: 'previous session' } } });
  assert.equal(directives.length, 1);
});

test('expiry and periodic server revocation each stop an active session', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: Date.now() });
  const { session, owner, channels, fetch } = studio(t);
  fetch.mock.mockImplementationOnce(async () => Response.json({ ...owner, expiresAt: Date.now() + 1000 }));
  assert.equal(await session.verify(), true);
  t.mock.timers.tick(1000);
  assert.equal(session.active, false);
  assert.equal(channels[0].closed, true);
  assert.equal(await session.verify(), true);
  fetch.mock.mockImplementation(async () => Response.json({ authenticated: false }));
  t.mock.timers.tick(15000);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(session.active, false);
  assert.equal(channels[1].closed, true);
});

test('a current Studio owner session governs monitoring pipeline access', async t => {
  const { session } = studio(t);
  assert.equal(await session.verify(), true);
  const { state } = session;

  const commission = attemptBidOnSentinel(state, {
    bidder: 'Super Admin',
    amountTokens: 0,
    isSuperAdmin: true,
  });
  assert.equal(commission.ok, true);
  assert.equal(commission.status, 200);
  assert.equal(state.auditLog[0].type, 'SUPER_ADMIN_COMMISSION');

  const diag = collectLiveDiagnostics(state, {
    simState: makeSimState(),
    ledger: makeLedger(),
    cityEvo: { totalSpawns: 4, generation: 2, atmosphere: 'twilight-dusk', rain: 0 },
    perf: { fps: 60, frameMs: 16.4, drawCalls: 18 },
    mpStatus: { roomId: 'room-alpha', players: ['p1', 'p2'], storageBackend: 'kv' },
  });

  const sweepRes = runMonitoringPipeline(state, diag);
  assert.equal(sweepRes.ok, true);
  assert.equal(sweepRes.status, 200);
  assert.equal(sweepRes.sweep, 1);
  assert.equal(sweepRes.stages.length, 4);
  assert.deepEqual(
    sweepRes.stages.map(s => s.id),
    ['telemetry-probe', 'graphics-auditor', 'sim-evolution-architect', 'sentinel-gatekeeper']
  );
  assert.equal(state.auditLog[0].type, 'PIPELINE_SWEEP');

  state.autoSelfImprove = true;
  session.lock();
  assert.equal(session.active, false);
  assert.equal(state.autoSelfImprove, false);
  assert.equal(state.auditLog.length, 0);
  assert.equal(collectLiveDiagnostics(state), null);

  const afterLock = runMonitoringPipeline(state, diag);
  assert.equal(afterLock.status, 403);
  assert.equal(afterLock.code, 'FORBIDDEN_SUPER_ADMIN_ONLY');
});

test('collectLiveDiagnostics captures graphics, simulation, ledger conservation, multiplayer, anomalies, and healthScore', async t => {
  const { session } = studio(t);
  await session.verify();
  const healthy = collectLiveDiagnostics(session.state, {
    simState: makeSimState({ tick: 15, overloaded: 0, waitingUrgency: 0.1, fairness: 95, happiness: 96, speed: 94 }),
    ledger: makeLedger({ balanced: true, activeRail: 'USDC', txCount: 28 }),
    cityEvo: { totalSpawns: 8, generation: 3, atmosphere: 'golden-hour', rain: 0 },
    perf: { fps: 59.6, frameMs: 16.72, drawCalls: 24 },
    mpStatus: { roomId: 'nyc-prime', players: ['u1', 'u2', 'u3'], storageBackend: 'durable-object' },
  });

  assert.equal(healthy.graphics.fps, 60);
  assert.equal(healthy.graphics.frameMs, 16.7);
  assert.equal(healthy.graphics.drawCalls, 24);
  assert.equal(healthy.graphics.generation, 3);
  assert.equal(healthy.simulation.leafCount, 4);
  assert.equal(healthy.simulation.overloadedCells, 0);
  assert.equal(healthy.simulation.waitingPings, 2);
  assert.equal(healthy.economy.ledgerBalanced, true);
  assert.equal(healthy.economy.activeRail, 'USDC');
  assert.equal(healthy.economy.txCount, 28);
  assert.equal(healthy.multiplayer.roomId, 'nyc-prime');
  assert.equal(healthy.multiplayer.players, 3);
  assert.equal(healthy.multiplayer.storageBackend, 'durable-object');
  assert.equal(healthy.anomalies.length, 0);
  assert.equal(healthy.healthScore, 100);

  const degraded = collectLiveDiagnostics(session.state, {
    simState: makeSimState({ tick: 25, overloaded: 2, waitingUrgency: 0.85, fairness: 48, happiness: 55 }),
    ledger: makeLedger({ balanced: false, activeRail: 'FOG', txCount: 99 }),
    cityEvo: { totalSpawns: 1, generation: 1, atmosphere: 'monsoon-storm', rain: 0.8 },
    perf: { fps: 28, frameMs: 35.7, drawCalls: 140 },
    mpStatus: { roomId: 'stress-room', players: ['a'], storageBackend: 'local' },
  });

  assert.equal(degraded.economy.ledgerBalanced, false);
  const codes = new Set(degraded.anomalies.map(a => a.code));
  assert.equal(codes.has('FPS_DIP'), true);
  assert.equal(codes.has('OVERLOADED_RADAR'), true);
  assert.equal(codes.has('RIDER_PANIC_SPIKE'), true);
  assert.equal(codes.has('FAIRNESS_DROP'), true);
  assert.equal(codes.has('LEDGER_DRIFT'), true);
  assert.equal(codes.has('CITY_STALE_GEN1'), true);
  assert.equal(degraded.healthScore < 50, true);
  assert.equal(degraded.healthScore >= 0, true);
});

test('runMonitoringPipeline emits actionable graphics and simulation proposals gated by sentinel-gatekeeper', async t => {
  const { session } = studio(t);
  await session.verify();
  const { state } = session;

  // Case 1: High FPS + low spawns + overloaded quadtree -> skyline upgrade + AUTO_BALANCE_QUADTREE
  const overloadedDiag = collectLiveDiagnostics(state, {
    simState: makeSimState({ tick: 30, mapId: 'mumbai', overloaded: 2, fairness: 85 }),
    ledger: makeLedger({ balanced: true }),
    cityEvo: { totalSpawns: 2, generation: 1, atmosphere: 'twilight-dusk', rain: 0 },
    perf: { fps: 58, frameMs: 17.2, drawCalls: 14 },
  });

  const run1 = runMonitoringPipeline(state, overloadedDiag);
  assert.equal(run1.verdict, 'APPROVED_FOR_SELF_IMPROVEMENT');
  assert.equal(run1.proposals.length, 2);
  const gfx1 = run1.proposals.find(p => p.track === 'graphics');
  const sim1 = run1.proposals.find(p => p.track === 'simulation');
  assert.ok(gfx1 && gfx1.cityPrompt.length > 10);
  assert.equal(sim1.simAction, 'AUTO_BALANCE_QUADTREE');
  assert.equal(state.pendingProposals.length, 2);

  // Case 2: Low FPS + heavy rain + calm grid -> dawn framerate recovery + STORY_SYNDICATE_WAVE
  const lowFpsDiag = collectLiveDiagnostics(state, {
    simState: makeSimState({ tick: 40, mapId: 'sf', overloaded: 0, waitingUrgency: 0.1, fairness: 90 }),
    ledger: makeLedger({ balanced: true }),
    cityEvo: { totalSpawns: 7, generation: 3, atmosphere: 'monsoon-storm', rain: 0.9 },
    perf: { fps: 31, frameMs: 32.3, drawCalls: 95 },
  });

  const run2 = runMonitoringPipeline(state, lowFpsDiag);
  assert.equal(run2.verdict, 'APPROVED_FOR_SELF_IMPROVEMENT');
  const gfx2 = run2.proposals.find(p => p.track === 'graphics');
  const sim2 = run2.proposals.find(p => p.track === 'simulation');
  assert.match(gfx2.cityPrompt, /dawn/i);
  assert.equal(sim2.simAction, 'STORY_SYNDICATE_WAVE');
  assert.ok(sim2.storyPrompt && sim2.storyPrompt.length > 10);

  // Case 3: Broken ledger balance -> sentinel-gatekeeper holds autonomous self-improvement
  const driftDiag = collectLiveDiagnostics(state, {
    simState: makeSimState({ tick: 50, overloaded: 1 }),
    ledger: makeLedger({ balanced: false }),
    cityEvo: { totalSpawns: 4, generation: 2, atmosphere: 'twilight-dusk', rain: 0 },
    perf: { fps: 60, frameMs: 16.6, drawCalls: 20 },
  });

  const run3 = runMonitoringPipeline(state, driftDiag);
  assert.equal(run3.verdict, 'HOLD_ANOMALY');
  const gateStage = run3.stages.find(s => s.id === 'sentinel-gatekeeper');
  assert.equal(gateStage.verdict, 'HOLD_ANOMALY');
  assert.equal(state.pendingProposals.length, 0);
});
