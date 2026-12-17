import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAPS,
  TICK_MS,
  createInitialState,
  applyCommand,
  step,
  replayCommandLog,
  solveHungarianMinCost,
  computeDirectionalEta,
  getLeafList,
  getAdjacentLeaf,
  getEligibleMergeJunctions,
  parseSeedHash,
  formatSeedHash
} from '../fogsplit/sim.js';

test('Quadtree SPLIT_CELL and MERGE_PARENT conserve every idle driver and waiting ping', () => {
  const s = createInitialState(104729, { mapId: 'sf', maxDepth: 3 });
  const idleBefore = s.drivers.filter(d => d.status === 'idle').length;
  const waitBefore = s.pings.filter(p => p.status === 'waiting').length;

  assert.equal(applyCommand(s, { type: 'SPLIT_CELL', cellId: '0' }), true);
  const leavesAfterSplit = getLeafList(s.nodes);
  assert.equal(leavesAfterSplit.length, 4);
  assert.equal(leavesAfterSplit.reduce((sum, l) => sum + l.driverIds.length, 0), idleBefore);
  assert.equal(leavesAfterSplit.reduce((sum, l) => sum + l.pingIds.length, 0), waitBefore);

  assert.equal(applyCommand(s, { type: 'MERGE_PARENT', parentId: '0' }), true);
  const leavesAfterMerge = getLeafList(s.nodes);
  assert.equal(leavesAfterMerge.length, 1);
  assert.equal(leavesAfterMerge[0].driverIds.length, idleBefore);
  assert.equal(leavesAfterMerge[0].pingIds.length, waitBefore);
});

test('Splitting the overloaded opening root cell drops scanCostMs and resolves matches cleanly', () => {
  const s = createInitialState(104729, { mapId: 'sf', maxDepth: 3 });
  const rootCost = s.nodes['0'].scanCostMs;
  assert.ok(rootCost >= 300, `expected overloaded root scanCostMs >= 300, got ${rootCost}`);
  assert.equal(s.nodes['0'].status, 'overloaded');

  assert.equal(applyCommand(s, { type: 'SPLIT_CELL', cellId: '0' }), true);
  const maxChildCost = Math.max(...getLeafList(s.nodes).map(l => l.scanCostMs));
  assert.ok(maxChildCost < rootCost, 'splitting must reduce per-leaf scanCostMs');

  for (let i = 0; i < 60; i++) step(s, TICK_MS);
  assert.ok(s.stats.served >= 4, `expected opening riders served promptly, got ${s.stats.served}`);
});

test('Exact Kuhn-Munkres Hungarian solver finds minimum global cost over crossing pairs', () => {
  // Greedy picks (0->0 = 10), forcing (1->1 = 100) => total 110.
  // Optimal Hungarian picks (0->1 = 20) + (1->0 = 15) => total 35!
  const assign = solveHungarianMinCost([
    [10, 20],
    [15, 100]
  ]);
  assert.deepEqual(assign, [1, 0]);
});

test('Batch Sweep deterministically handles >32 waiting pings (FIX-009-SIM) without dropping overflow', () => {
  const s = createInitialState(555, { mapId: 'sf', maxDepth: 3 });
  // Inject 42 extra waiting pings to exceed MAX_HUNGARIAN_M (32)
  for (let i = 0; i < 42; i++) {
    s.pings.push({
      id: s.nextPingId++,
      x: 500 + (i % 6) * 20,
      y: 350 + Math.floor(i / 6) * 20,
      zoneId: 'nob',
      shape: 'circle',
      status: 'waiting',
      waitElapsedMs: i * 100,
      patienceMs: 25000,
      scanAccumMs: 0,
      spilloverRetryMs: 0,
      spilloverChecked: 0,
      leafId: '0'
    });
  }
  assert.equal(applyCommand(s, { type: 'BATCH_HOLD_START' }), true);
  for (let i = 0; i < 42; i++) step(s, TICK_MS); // Auto-releases at 2.0s (40 ticks)
  assert.equal(s.batch.mode, 'COOLDOWN');
  assert.ok(s.stats.batchMatches > 0, 'expected batch matches resolved');
  const stillWaiting = s.pings.filter(p => p.status === 'waiting').length;
  assert.ok(stillWaiting > 0, 'overflow pings beyond M=32 must remain intact in waiting queue');
});

test('SF uphill climbs cost more than downhill coasts, and NYC East River crossings pay bridge penalty', () => {
  // SF Twin Peaks peak is at (260, 690)
  const flatPt = { x: 460, y: 690 };
  const peakPt = { x: 260, y: 690 };
  const uphill = computeDirectionalEta('sf', flatPt, peakPt, 0);
  const downhill = computeDirectionalEta('sf', peakPt, flatPt, 0);
  assert.ok(uphill.etaMs > downhill.etaMs, `uphill (${uphill.etaMs}) must exceed downhill (${downhill.etaMs})`);

  const sameShore = computeDirectionalEta('nyc', { x: 250, y: 300 }, { x: 350, y: 300 }, 0);
  const crossBridge = computeDirectionalEta('nyc', { x: 400, y: 300 }, { x: 600, y: 300 }, 0);
  assert.ok(crossBridge.etaMs > sameShore.etaMs + 2000, 'East River bridge crossing must incur choke penalty');
});

test('Bit-exact deterministic replay across splits, merges, and 2s batch sweeps', () => {
  const cmds = [
    { tick: 4, type: 'SPLIT_CELL', cellId: '0' },
    { tick: 15, type: 'SPLIT_CELL', cellId: '0.1' },
    { tick: 80, type: 'BATCH_HOLD_START' },
    { tick: 110, type: 'BATCH_HOLD_RELEASE' },
    { tick: 140, type: 'MERGE_PARENT', parentId: '0.1' }
  ];
  const runA = replayCommandLog(998877, cmds, { mapId: 'sf', maxDepth: 3, targetTicks: 220 });
  const runB = replayCommandLog(998877, cmds, { mapId: 'sf', maxDepth: 3, targetTicks: 220 });
  assert.deepEqual(runA.stats, runB.stats);
  assert.deepEqual(runA.dials, runB.dials);
  assert.equal(runA.rngState, runB.rngState);
  assert.deepEqual(getLeafList(runA.nodes).map(l => l.id), getLeafList(runB.nodes).map(l => l.id));
});

test('Keyboard leaf adjacency, eligible merge junctions, and #seed= hash helpers work across all maps', () => {
  const s = createInitialState(104729, { mapId: 'nyc', maxDepth: 3 });
  applyCommand(s, { type: 'SPLIT_CELL', cellId: '0' });
  assert.equal(getAdjacentLeaf(s, '0.0', 'right'), '0.1');
  assert.equal(getAdjacentLeaf(s, '0.0', 'down'), '0.2');
  assert.equal(getAdjacentLeaf(s, '0.3', 'left'), '0.2');
  assert.equal(getAdjacentLeaf(s, '0.3', 'up'), '0.1');

  // Verify seed hash round-trip
  const hash = formatSeedHash('stadium', 424242);
  const parsed = parseSeedHash(hash);
  assert.deepEqual(parsed, { mapId: 'stadium', seed: 424242 });
  assert.ok(Array.isArray(getEligibleMergeJunctions(s)));
  assert.deepEqual(Object.keys(MAPS).sort(), ['nyc', 'pune', 'sf', 'stadium']);
});
