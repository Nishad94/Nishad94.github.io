import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createMapLoadController } from '../fogsplit/map-load-controller.js';
import { IDLE_SNAPSHOT, failedSnapshot } from '../fogsplit/pune/loader.js';

function deferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function createOverlayHarness() {
  const state = {
    created: 0,
    visible: false,
    resets: 0,
    shows: 0,
    hides: 0,
    updates: [],
    onCancel: null,
    onRetry: null
  };
  const overlay = {
    reset() { state.resets++; },
    show() { state.shows++; state.visible = true; },
    hide() { state.hides++; state.visible = false; },
    update(snap) { state.updates.push(snap); }
  };
  const createLoadingOverlay = opts => {
    state.created++;
    state.onCancel = opts.onCancel;
    state.onRetry = opts.onRetry;
    return overlay;
  };
  return { state, createLoadingOverlay };
}

test('map load: early switch away from Pune before dynamic import resolves aborts cleanly with zero overlay flash or prepareMap call', async () => {
  const importGate = deferred();
  const harness = createOverlayHarness();
  let prepareCalls = 0;
  const readyCalls = [];
  const errors = [];

  const loader = createMapLoadController({
    isMapReady: id => id !== 'pune',
    prepareMap: async () => { prepareCalls++; },
    loadOverlayModules: () => importGate.promise,
    onReady: (mapId, seed) => readyCalls.push([mapId, seed]),
    onError: err => errors.push(err),
    setTimer: () => 1,
    clearTimer: () => {}
  });

  const punePromise = loader.loadThenInit('pune', 'seed-1');
  const earlyAbort = loader.getActiveAbort();
  assert.ok(earlyAbort instanceof AbortController, 'AbortController must be assigned before dynamic import awaits');
  assert.equal(earlyAbort.signal.aborted, false);

  // Switch away to SF while dynamic imports are still pending.
  const sfOk = await loader.loadThenInit('sf', 'seed-1');
  assert.equal(sfOk, true);
  assert.equal(earlyAbort.signal.aborted, true, 'switching away must abort the pending dynamic-import load');
  assert.equal(loader.getActiveAbort(), null);
  assert.deepEqual(readyCalls, [['sf', 'seed-1']]);

  // Now the stale dynamic import resolves.
  importGate.resolve({ createLoadingOverlay: harness.createLoadingOverlay, IDLE_SNAPSHOT, failedSnapshot });
  const puneOk = await punePromise;
  assert.equal(puneOk, false);
  assert.equal(harness.state.created, 0, 'stale import must not construct or flash overlay');
  assert.equal(harness.state.shows, 0);
  assert.equal(harness.state.hides, 0);
  assert.equal(harness.state.updates.length, 0);
  assert.equal(prepareCalls, 0, 'stale request must never start downloading Pune assets');
  assert.deepEqual(readyCalls, [['sf', 'seed-1']]);
  assert.deepEqual(errors, []);
});

test('map load: abort while prepareMap is in flight hides overlay, clears timers, and never enters Pune', async () => {
  const prepGate = deferred();
  const harness = createOverlayHarness();
  const readyCalls = [];
  const errors = [];
  let observedSignal = null;
  let clearedTimers = 0;

  const loader = createMapLoadController({
    isMapReady: id => id !== 'pune',
    prepareMap: async (_id, { signal }) => {
      observedSignal = signal;
      return prepGate.promise;
    },
    loadOverlayModules: async () => ({ createLoadingOverlay: harness.createLoadingOverlay, IDLE_SNAPSHOT, failedSnapshot }),
    onReady: (mapId, seed) => readyCalls.push([mapId, seed]),
    onError: err => errors.push(err),
    setTimer: () => 42,
    clearTimer: id => { if (id === 42) clearedTimers++; }
  });

  // 1) Abort by switching away to NYC while prepareMap is in flight.
  const punePromise = loader.loadThenInit('pune', 'seed-a');
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(harness.state.visible, true);
  assert.ok(observedSignal && !observedSignal.aborted);

  const nycOk = await loader.loadThenInit('nyc', 'seed-b');
  assert.equal(nycOk, true);
  assert.equal(observedSignal.aborted, true);
  assert.equal(harness.state.visible, false, 'switching to a ready map hides the active overlay immediately');

  prepGate.reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
  assert.equal(await punePromise, false);
  assert.equal(clearedTimers, 1);
  assert.equal(harness.state.hides, 1, 'aborted load must not redundantly hide overlay after switch');
  assert.deepEqual(readyCalls, [['nyc', 'seed-b']]);
  assert.deepEqual(errors, []);

  // 2) Abort via overlay Cancel button ("Back to maps") even if prepareMap resolves afterwards.
  const prepGate2 = deferred();
  let signal2 = null;
  const loader2 = createMapLoadController({
    isMapReady: id => id !== 'pune',
    prepareMap: async (_id, { signal }) => { signal2 = signal; return prepGate2.promise; },
    loadOverlayModules: async () => ({ createLoadingOverlay: harness.createLoadingOverlay, IDLE_SNAPSHOT, failedSnapshot }),
    onReady: (mapId, seed) => readyCalls.push([mapId, seed]),
    onError: err => errors.push(err),
    setTimer: () => 99,
    clearTimer: () => {}
  });
  const cancelledLoad = loader2.loadThenInit('pune', 'seed-c');
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(harness.state.visible, true);
  harness.state.onCancel();
  assert.equal(signal2.aborted, true);
  assert.equal(harness.state.visible, false);
  assert.equal(loader2.getActiveAbort(), null);
  prepGate2.resolve();
  assert.equal(await cancelledLoad, false);
  assert.deepEqual(readyCalls, [['nyc', 'seed-b']]);
});

test('map load: superseding Pune request keeps its overlay visible and abort handle intact when older aborted load settles', async () => {
  const prepA = deferred();
  const prepB = deferred();
  const harness = createOverlayHarness();
  const readyCalls = [];
  const errors = [];
  const signals = [];

  const loader = createMapLoadController({
    isMapReady: id => id !== 'pune',
    prepareMap: async (_id, { signal }) => {
      signals.push(signal);
      return signals.length === 1 ? prepA.promise : prepB.promise;
    },
    loadOverlayModules: async () => ({ createLoadingOverlay: harness.createLoadingOverlay, IDLE_SNAPSHOT, failedSnapshot }),
    onReady: (mapId, seed) => readyCalls.push([mapId, seed]),
    onError: err => errors.push(err),
    setTimer: () => 7,
    clearTimer: () => {}
  });

  const pA = loader.loadThenInit('pune', 'seed-old');
  await Promise.resolve();
  await Promise.resolve();
  const abortA = loader.getActiveAbort();
  assert.equal(harness.state.visible, true);
  assert.equal(signals.length, 1);

  // Supersede with a newer Pune load before A finishes.
  const pB = loader.loadThenInit('pune', 'seed-new');
  const abortB = loader.getActiveAbort();
  assert.notEqual(abortB, abortA);
  assert.equal(signals[0].aborted, true);

  await Promise.resolve();
  await Promise.resolve();
  assert.equal(signals.length, 2);
  assert.equal(signals[1].aborted, false);
  assert.equal(harness.state.visible, true);
  const updatesBeforeASettles = harness.state.updates.length;

  // Older request A rejects (even with a non-abort error) after B is already showing the overlay.
  prepA.reject(new Error('stale network timeout'));
  assert.equal(await pA, false);
  assert.equal(harness.state.visible, true, 'aborted load A must NOT hide load B active overlay');
  assert.equal(harness.state.hides, 0, 'aborted load A must NOT call overlay.hide()');
  assert.equal(harness.state.updates.length, updatesBeforeASettles, 'aborted load A must NOT overwrite load B snapshot');
  assert.equal(loader.getActiveAbort(), abortB, 'aborted load A finally must NOT clear load B abort controller');
  assert.deepEqual(errors, [], 'superseded load A must NOT surface stale error');

  // Now load B completes normally.
  prepB.resolve();
  assert.equal(await pB, true);
  assert.equal(harness.state.visible, false);
  assert.equal(loader.getActiveAbort(), null);
  assert.deepEqual(readyCalls, [['pune', 'seed-new']]);
});

test('map load: custom retry callback preserves flyGatewaySafe/enterInteriorSafe continuation across failures', async () => {
  const harness = createOverlayHarness();
  const readyCalls = [];
  const launchedTours = [];
  const errors = [];
  let attempt = 0;
  let puneReady = false;

  const loader = createMapLoadController({
    isMapReady: id => id !== 'pune' || puneReady,
    prepareMap: async () => {
      attempt++;
      if (attempt === 1) throw new Error('Pune manifest: HTTP 503');
      puneReady = true;
    },
    loadOverlayModules: async () => ({ createLoadingOverlay: harness.createLoadingOverlay, IDLE_SNAPSHOT, failedSnapshot }),
    onReady: (mapId, seed) => readyCalls.push([mapId, seed]),
    onError: err => errors.push(err),
    setTimer: () => 1,
    clearTimer: () => {}
  });

  async function flyGatewaySafe(connectorId, opts) {
    const ok = await loader.loadThenInit('pune', 'seed-gw', {
      retry: () => flyGatewaySafe(connectorId, opts)
    });
    if (!ok) return { ok: false, reason: 'cancelled' };
    launchedTours.push({ connectorId, opts });
    return { ok: true, connectorId };
  }

  // First attempt fails: overlay stays open with failed snapshot & Retry button.
  const first = await flyGatewaySafe('west-ghats-gateway', { reducedMotion: true });
  assert.deepEqual(first, { ok: false, reason: 'cancelled' });
  assert.equal(harness.state.visible, true);
  assert.equal(harness.state.updates.at(-1)?.reason, 'failed');
  assert.equal(launchedTours.length, 0);
  assert.equal(errors.length, 1);

  // Clicking Retry must resume flyGatewaySafe with the preserved connectorId and opts.
  const retryRes = await harness.state.onRetry();
  assert.deepEqual(retryRes, { ok: true, connectorId: 'west-ghats-gateway' });
  assert.equal(harness.state.visible, false);
  assert.deepEqual(readyCalls, [['pune', 'seed-gw']]);
  assert.deepEqual(launchedTours, [{ connectorId: 'west-ghats-gateway', opts: { reducedMotion: true } }]);

  // Switching to a ready map after a failed load hides the failed overlay.
  puneReady = false;
  attempt = 0;
  await loader.loadThenInit('pune', 'seed-fail');
  assert.equal(harness.state.visible, true);
  await loader.loadThenInit('sf', 'seed-fail');
  assert.equal(harness.state.visible, false);
});

test('map load: prepareMap rejection aborts controller signal so sibling Promise.all fetches cancel before releasing activeAbort', async () => {
  const harness = createOverlayHarness();
  const errors = [];
  let siblingSignal = null;
  let siblingAbortedAtFailure = false;
  let siblingAbortEvents = 0;

  const loader = createMapLoadController({
    isMapReady: id => id !== 'pune',
    prepareMap: async (_id, { signal }) => {
      siblingSignal = signal;
      signal.addEventListener('abort', () => { siblingAbortEvents++; });
      // Simulate Promise.all rejecting on first failed fetch while sibling fetches still hold `signal`.
      throw new Error('height-core.png: HTTP 500');
    },
    loadOverlayModules: async () => ({ createLoadingOverlay: harness.createLoadingOverlay, IDLE_SNAPSHOT, failedSnapshot }),
    onError: err => {
      siblingAbortedAtFailure = Boolean(siblingSignal?.aborted);
      errors.push(err);
    },
    setTimer: () => 1,
    clearTimer: () => {}
  });

  const ok = await loader.loadThenInit('pune', 'seed-sibling');
  assert.equal(ok, false);
  assert.equal(siblingSignal?.aborted, true, 'controller signal must be aborted on prepareMap failure');
  assert.equal(siblingAbortedAtFailure, true, 'sibling signal must already be aborted when failure settles');
  assert.equal(siblingAbortEvents, 1, 'abort event fires exactly once for sibling fetches');
  assert.equal(loader.getActiveAbort(), null, 'activeAbort released after aborting controller');
  assert.equal(harness.state.visible, true, 'failed overlay stays visible for Retry');
  assert.equal(harness.state.updates.at(-1)?.reason, 'failed');
  assert.equal(errors.length, 1);
});

test('map load: runForSave cancels pending/failed Pune loads for ready or current-map saves and hides failed overlay on ready retry', async () => {
  const prepGate = deferred();
  const harness = createOverlayHarness();
  const readyCalls = [];
  const applied = [];
  const errors = [];
  let currentMapId = 'sf';
  let puneReady = false;
  let observedSignal = null;
  let failOnce = false;

  const validMaps = new Set(['sf', 'nyc', 'pune', 'stadium']);
  const loader = createMapLoadController({
    isMapReady: id => id !== 'pune' || puneReady,
    prepareMap: async (_id, { signal }) => {
      observedSignal = signal;
      if (failOnce) {
        failOnce = false;
        throw new Error('Pune manifest: HTTP 503');
      }
      return prepGate.promise;
    },
    loadOverlayModules: async () => ({ createLoadingOverlay: harness.createLoadingOverlay, IDLE_SNAPSHOT, failedSnapshot }),
    onReady: (mapId, seed) => {
      currentMapId = mapId;
      readyCalls.push([mapId, seed]);
    },
    onError: err => errors.push(err),
    setTimer: () => 1,
    clearTimer: () => {}
  });

  const hydrate = save => loader.runForSave({
    mapId: save.mapId,
    seed: save.seed,
    getCurrentMapId: () => currentMapId,
    isValidMap: id => validMaps.has(id),
    onSwitchReady: (mapId, seed) => {
      currentMapId = mapId;
      readyCalls.push([mapId, seed]);
    },
    onApply: () => applied.push(save.label)
  });

  // 1) In-flight Pune save is cancelled when a newer current-map ('sf') save hydrates; later completion cannot overwrite it.
  const stalePuneSave = hydrate({ mapId: 'pune', seed: 's1', label: 'stale-pune' });
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(harness.state.visible, true);
  assert.equal(observedSignal?.aborted, false);

  const sfSaveOk = await hydrate({ mapId: 'sf', seed: 's2', label: 'newer-sf' });
  assert.equal(sfSaveOk, true);
  assert.equal(observedSignal?.aborted, true, 'current-map save must abort prior Pune load');
  assert.equal(harness.state.visible, false, 'current-map save must hide stale loading overlay');
  assert.deepEqual(applied, ['newer-sf']);

  prepGate.resolve();
  assert.equal(await stalePuneSave, false);
  assert.equal(currentMapId, 'sf');
  assert.deepEqual(applied, ['newer-sf'], 'cancelled Pune save must never hydrate over newer save');

  // 2) Failed Pune save Retry is cancelled and hidden when a ready different-map ('nyc') save hydrates.
  failOnce = true;
  const failedPuneSave = await hydrate({ mapId: 'pune', seed: 's3', label: 'failed-pune' });
  assert.equal(failedPuneSave, false);
  assert.equal(harness.state.visible, true);
  assert.equal(errors.length, 1);

  const nycSaveOk = await hydrate({ mapId: 'nyc', seed: 's4', label: 'ready-nyc' });
  assert.equal(nycSaveOk, true);
  assert.equal(currentMapId, 'nyc');
  assert.equal(harness.state.visible, false, 'ready-map save must hide failed Pune overlay');
  assert.deepEqual(applied, ['newer-sf', 'ready-nyc']);
  // Even if stale Retry handler is invoked after cancellation, it must be a no-op.
  await harness.state.onRetry?.();
  assert.equal(currentMapId, 'nyc');
  assert.deepEqual(applied, ['newer-sf', 'ready-nyc']);

  // 3) Retry on a failed Pune save after Pune becomes already-prepared hides the failed overlay and hydrates cleanly.
  failOnce = true;
  assert.equal(await hydrate({ mapId: 'pune', seed: 's5', label: 'retry-ready-pune' }), false);
  assert.equal(harness.state.visible, true);
  puneReady = true;
  const retryOk = await harness.state.onRetry();
  assert.equal(retryOk, true);
  assert.equal(currentMapId, 'pune');
  assert.equal(harness.state.visible, false, 'Retry into an already-prepared map must hide the failed overlay');
  assert.deepEqual(applied, ['newer-sf', 'ready-nyc', 'retry-ready-pune']);
});

test('app.js wires custom retry callbacks for cross-city flyGatewaySafe, enterInteriorSafe, and hydrateWorldSave', () => {
  const src = readFileSync(new URL('../fogsplit/app.js', import.meta.url), 'utf8');
  assert.match(src, /createMapLoadController\(/, 'app.js must delegate map loading to createMapLoadController');
  assert.match(src, /flyGatewaySafe\(connectorId,\s*opts\)[\s\S]{0,220}retry:\s*\(\)\s*=>\s*flyGatewaySafe\(connectorId,\s*opts\)/);
  assert.match(src, /enterInteriorSafe\(interiorId,\s*opts\)[\s\S]{0,260}retry:\s*\(\)\s*=>\s*enterInteriorSafe\(interiorId,\s*opts\)/);
  assert.match(src, /function hydrateWorldSave\([\s\S]{0,180}mapLoader\.runForSave\(/, 'hydrateWorldSave must route through mapLoader.runForSave');
});
