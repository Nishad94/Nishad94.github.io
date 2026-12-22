import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createMapLoadController } from '../fogsplit/map-load-controller.js';
import { createMultiplayerClient, loadLocalWorldSave } from '../fogsplit/multiplayer.js';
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

test('map load: repeated save-owned Pune loads keep one download and apply only the latest snapshot', async t => {
  const gate = deferred();
  const overlay = createOverlayHarness();
  const applied = [];
  const initialized = [];
  let ready = false;
  let prepares = 0;
  let current = 'sf';
  const loader = createMapLoadController({
    isMapReady: id => id !== 'pune' || ready,
    prepareMap: async (_id, { signal }) => {
      prepares++;
      await gate.promise;
      if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
      ready = true;
    },
    loadOverlayModules: async () => ({ createLoadingOverlay: overlay.createLoadingOverlay, IDLE_SNAPSHOT, failedSnapshot }),
    onReady: (id, seed) => { current = id; initialized.push(seed); },
    onError: () => {},
    setTimer: () => 1,
    clearTimer: () => {}
  });
  t.after(() => { loader.cancel(); gate.resolve(); });
  const save = seed => loader.runForSave({
    mapId: 'pune', seed, getCurrentMapId: () => current,
    onApply: () => applied.push(seed)
  });
  const first = save('first');
  await new Promise(setImmediate);
  const signal = loader.getActiveAbort().signal;
  const second = save('second');
  const third = save('third');
  await new Promise(setImmediate);
  assert.equal(prepares, 1, 'periodic saves must not restart a slow map download');
  assert.equal(signal.aborted, false);
  gate.resolve();
  assert.deepEqual(await Promise.all([first, second, third]), [false, false, true]);
  assert.deepEqual(initialized, ['third']);
  assert.deepEqual(applied, ['third']);
});

async function reviewCloudHarness(t, { clock = () => 10_000_000, initialSave = null, localSave = null } = {}) {
  const store = new Map();
  if (localSave) store.set('nishad_fogsplit_world_save_v1:review-room', JSON.stringify(localSave));
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) }
  });
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
    else delete globalThis.localStorage;
  });
  let tick;
  let cloud = initialSave;
  const posts = [];
  const loaded = [];
  const snapshot = () => ({ roomId: 'review-room', seq: 0, players: [], events: [], worldSave: cloud });
  t.mock.method(globalThis, 'setInterval', fn => { tick = fn; return 0; });
  t.mock.method(globalThis, 'clearInterval', () => {});
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    if (options?.method !== 'POST') return Response.json(snapshot());
    const body = JSON.parse(options.body);
    if (body.kind === 'HEARTBEAT') return Response.json(snapshot());
    const gate = deferred();
    posts.push({ body, gate });
    return gate.promise;
  });
  const client = createMultiplayerClient({ now: clock, onWorldLoaded: save => loaded.push(save) });
  t.after(() => client.leave());
  await client.join('review-room');
  return {
    client, posts, loaded,
    async poll(save) { cloud = save; tick(); await new Promise(setImmediate); },
    complete(index, updatedAt) {
      cloud = { ...posts[index].body.worldSave, updatedAt };
      posts[index].gate.resolve(Response.json(snapshot()));
    }
  };
}

for (const queued of [false, true]) {
  test(`multiplayer: a newer POST acknowledgement reconciles peer hydration without replacing a newer queued save (${queued})`, async t => {
    const h = await reviewCloudHarness(t, { clock: () => 0 });
    const first = h.client.send('SAVE_WORLD', {}, { mapId: 'sf' });
    await h.poll({ mapId: 'nyc', savedBy: 'peer', saveSeq: 1, updatedAt: 1000 });
    assert.equal(h.loaded.at(-1).mapId, 'nyc');
    const second = queued ? h.client.send('SAVE_WORLD', {}, { mapId: 'pune' }) : null;
    h.complete(0, 2000);
    await first;
    assert.equal(loadLocalWorldSave('review-room').mapId, queued ? 'pune' : 'sf');
    assert.equal(h.loaded.at(-1).mapId, queued ? 'nyc' : 'sf');
    if (queued) {
      h.complete(1, 3000);
      await second;
    }
    const before = h.loaded.length;
    await h.poll({ ...h.posts.at(-1).body.worldSave, updatedAt: 4000 });
    assert.equal(h.loaded.length, before, 'ordinary self echoes must not rehydrate the world');
  });
}

test('multiplayer: ahead-of-server local/cache clocks cannot suppress peer cloud revisions', async t => {
  const h = await reviewCloudHarness(t, {
    localSave: { mapId: 'sf', updatedAt: 90_000_000 },
    initialSave: { mapId: 'nyc', savedBy: 'peer', saveSeq: 1, updatedAt: 1000 }
  });
  assert.deepEqual(h.loaded.map(save => save.mapId), ['sf', 'nyc']);
  const sent = h.client.send('SAVE_WORLD', {}, { mapId: 'sf' });
  h.complete(0, 2000);
  await sent;
  await h.poll({ mapId: 'pune', savedBy: 'peer', saveSeq: 2, updatedAt: 3000 });
  assert.equal(h.loaded.at(-1).mapId, 'pune');
});

test('multiplayer: all event POSTs retain order while queued snapshots coalesce', async t => {
  const h = await reviewCloudHarness(t);
  const first = h.client.send('CITY_EVOLVE', { generation: 1 }, { generation: 1 });
  const second = h.client.send('CITY_EVOLVE', { generation: 2 }, { generation: 2 });
  const third = h.client.send('STORY_PITCH', { generation: 3 }, { generation: 3 });
  const fourth = h.client.send('SAVE_WORLD', {}, { generation: 4 });
  assert.equal(h.posts.length, 1, 'no event may bypass an earlier in-flight POST');
  for (let i = 0; i < 4; i++) {
    h.complete(i, 1000 + i);
    await new Promise(setImmediate);
  }
  await Promise.all([first, second, third, fourth]);
  assert.deepEqual(h.posts.map(post => post.body.kind), ['CITY_EVOLVE', 'CITY_EVOLVE', 'STORY_PITCH', 'SAVE_WORLD']);
  assert.deepEqual(h.posts.map(post => post.body.worldSave?.generation ?? null), [1, null, null, 4]);
});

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

test('map load: cross-city save and Retry build destination geometry before applying mutations so render never wipes them', async () => {
  const harness = createOverlayHarness();
  const validMaps = new Set(['sf', 'nyc', 'pune', 'stadium']);
  let selectedMapId = 'sf';
  let builtMapId = 'sf';
  let puneReady = false;
  let failOnce = true;
  const evolution = [];
  const appliedSavedPrompts = new Set();
  const events = [];

  function ensureMapBuilt(mapId) {
    if (mapId && mapId !== builtMapId && (mapId !== 'pune' || puneReady)) {
      events.push(`build:${mapId}`);
      builtMapId = mapId;
      // Mirrors world.js buildMapGeometry() calling resetEvolution() when switching geometry.
      evolution.length = 0;
    }
    return builtMapId === mapId;
  }

  function simulateRenderFrame() {
    ensureMapBuilt(selectedMapId);
  }

  const loader = createMapLoadController({
    isMapReady: id => id !== 'pune' || puneReady,
    prepareMap: async () => {
      if (failOnce) {
        failOnce = false;
        throw new Error('Pune manifest: HTTP 503');
      }
      puneReady = true;
    },
    loadOverlayModules: async () => ({ createLoadingOverlay: harness.createLoadingOverlay, IDLE_SNAPSHOT, failedSnapshot }),
    onReady: mapId => {
      events.push(`init:${mapId}`);
      selectedMapId = mapId;
      appliedSavedPrompts.clear();
    },
    onError: () => {},
    setTimer: () => 1,
    clearTimer: () => {}
  });

  const hydrate = save => loader.runForSave({
    mapId: save.mapId,
    seed: save.seed,
    getCurrentMapId: () => selectedMapId,
    isValidMap: id => validMaps.has(id),
    ensureMapBuilt,
    onSwitchReady: mapId => {
      events.push(`init:${mapId}`);
      selectedMapId = mapId;
      appliedSavedPrompts.clear();
    },
    onApply: () => {
      events.push(`apply:${builtMapId}`);
      for (const p of save.prompts) {
        if (appliedSavedPrompts.has(p)) continue;
        appliedSavedPrompts.add(p);
        evolution.push({ mapId: builtMapId, prompt: p });
      }
    }
  });

  // 1) Cross-city Pune save fails initially, then succeeds on Retry after Pune became prepared.
  assert.equal(await hydrate({ mapId: 'pune', seed: 's1', prompts: ['Add monsoon lanterns'] }), false);
  puneReady = true;
  assert.equal(await harness.state.onRetry(), true);
  assert.deepEqual(events, ['init:pune', 'build:pune', 'apply:pune']);
  simulateRenderFrame();
  assert.deepEqual(evolution, [{ mapId: 'pune', prompt: 'Add monsoon lanterns' }], 'subsequent render frame must NOT wipe hydrated mutations');

  // 2) Cross-city save with unready Pune (async prepareMap path) also builds destination geometry before applying.
  events.length = 0;
  selectedMapId = 'sf';
  builtMapId = 'sf';
  puneReady = false;
  assert.equal(await hydrate({ mapId: 'pune', seed: 's2', prompts: ['Raise Baner Sky Spire'] }), true);
  assert.deepEqual(events, ['init:pune', 'build:pune', 'apply:pune']);
  simulateRenderFrame();
  assert.deepEqual(evolution, [{ mapId: 'pune', prompt: 'Raise Baner Sky Spire' }]);
});

test('map load: background world save never cancels an active player-initiated Pune switch while still superseding older save loads', async () => {
  const userGate = deferred();
  const harness = createOverlayHarness();
  const validMaps = new Set(['sf', 'nyc', 'pune', 'stadium']);
  let currentMapId = 'sf';
  const applied = [];
  const signals = [];

  const loader = createMapLoadController({
    isMapReady: id => id !== 'pune',
    prepareMap: async (_id, { signal }) => {
      signals.push(signal);
      return userGate.promise;
    },
    loadOverlayModules: async () => ({ createLoadingOverlay: harness.createLoadingOverlay, IDLE_SNAPSHOT, failedSnapshot }),
    onReady: mapId => { currentMapId = mapId; },
    onError: () => {},
    setTimer: () => 1,
    clearTimer: () => {}
  });

  // Player explicitly clicks Pune (source: 'user').
  const userPune = loader.loadThenInit('pune', 'seed-user');
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(loader.getActiveSource(), 'user');
  assert.equal(harness.state.visible, true);
  assert.equal(signals[0].aborted, false);

  // While player's Pune load is pending, a current-map ('sf') save arrives (e.g. Auto-Evolve/peer save):
  // MUST NOT abort player's Pune download or hide the loading overlay.
  const sfOk = await loader.runForSave({
    mapId: 'sf',
    seed: 'seed-user',
    getCurrentMapId: () => currentMapId,
    isValidMap: id => validMaps.has(id),
    onSwitchReady: mapId => { currentMapId = mapId; },
    onApply: () => applied.push('bg-sf')
  });
  assert.equal(sfOk, true);
  assert.equal(signals[0].aborted, false, 'current-map save must not abort player-initiated Pune load');
  assert.equal(harness.state.visible, true, 'current-map save must not hide player loading overlay');
  assert.equal(loader.getActiveSource(), 'user');
  assert.deepEqual(applied, ['bg-sf']);

  // A different-map background save while user load is in flight also must not hijack or cancel the player's switch.
  const nycOk = await loader.runForSave({
    mapId: 'nyc',
    seed: 'seed-other',
    getCurrentMapId: () => currentMapId,
    isValidMap: id => validMaps.has(id),
    onSwitchReady: mapId => { currentMapId = mapId; },
    onApply: () => applied.push('bg-nyc')
  });
  assert.equal(nycOk, false);
  assert.equal(signals[0].aborted, false);
  assert.equal(harness.state.visible, true);
  assert.equal(currentMapId, 'sf');
  assert.deepEqual(applied, ['bg-sf']);

  // Player's Pune load now finishes cleanly.
  userGate.resolve();
  assert.equal(await userPune, true);
  assert.equal(currentMapId, 'pune');
  assert.equal(harness.state.visible, false);
  assert.equal(loader.getActiveSource(), null);
});

test('multiplayer: pollCloud deduplicates self-echoed saves while still hydrating saves from other peers', async t => {
  let cloudSave = null;
  let serverClock = Date.now() + 2000;
  let pollCount = 0;
  const loadedSaves = [];

  t.mock.method(globalThis, 'fetch', async (_url, opts) => {
    const method = opts?.method || 'GET';
    if (method === 'POST') {
      const body = JSON.parse(opts.body);
      if (body.worldSave) {
        serverClock += 5000; // Server timestamp ahead of client clock
        cloudSave = { ...body.worldSave, updatedAt: serverClock };
      }
      return Response.json({
        roomId: body.roomId,
        seq: 1,
        players: [],
        events: [],
        worldSave: cloudSave,
        storageBackend: 'cloudflare-durable-sqlite',
        cosmosEnabled: false
      });
    }
    pollCount++;
    return Response.json({
      roomId: 'demo-room',
      seq: 1,
      players: [],
      events: [],
      worldSave: cloudSave,
      storageBackend: 'cloudflare-durable-sqlite',
      cosmosEnabled: false
    });
  });

  const client = createMultiplayerClient({
    pollIntervalMs: 25,
    onWorldLoaded: save => loadedSaves.push(save)
  });
  t.after(() => client.leave());

  await client.join('demo-room');
  assert.equal(loadedSaves.length, 0);

  // Auto-Evolve publishes a current-map save; server stores it with a newer server timestamp.
  // Even if pollCloud() fires before POST returns or with a skewed server timestamp, self-echo is suppressed.
  await client.send('CITY_EVOLVE', { prompt: 'Add rooftop garden' }, { mapId: 'sf', seed: 1, prompts: [{ actor: 'AI', prompt: 'Add rooftop garden' }] });
  const pollsBeforeEcho = pollCount;
  // Simulate server clock bump on the same self-authored save so pollCloud enters the worldSave branch.
  serverClock += 5000;
  cloudSave = { ...cloudSave, updatedAt: serverClock };
  await new Promise(resolve => setTimeout(resolve, 90));
  assert.ok(pollCount > pollsBeforeEcho, 'pollCloud must have observed the echoed self-save');
  assert.equal(loadedSaves.length, 0, 'self-echoed cloud worldSave must not trigger onWorldLoaded');

  // A different peer publishes a newer save -> MUST trigger onWorldLoaded.
  serverClock += 5000;
  cloudSave = { mapId: 'nyc', seed: 2, prompts: [], savedBy: 'other-peer-id', saveSeq: 1, updatedAt: serverClock };
  await new Promise(resolve => setTimeout(resolve, 90));
  assert.equal(loadedSaves.length, 1, 'peer worldSave must still hydrate normally');
  assert.equal(loadedSaves[0].mapId, 'nyc');
});

test('map load: room invite save targeting pending Pune destination is deferred until user load succeeds and discarded on navigation change', async () => {
  const prepGate1 = deferred();
  const harness = createOverlayHarness();
  const validMaps = new Set(['sf', 'nyc', 'pune', 'stadium']);
  let currentMapId = 'sf';
  let builtMapId = 'sf';
  let puneReady = false;
  const events = [];
  const applied = [];

  const ensureMapBuilt = mapId => {
    if (mapId !== builtMapId) {
      events.push(`build:${mapId}`);
      builtMapId = mapId;
    }
    return builtMapId === mapId;
  };

  let activeGate = prepGate1;
  const loader = createMapLoadController({
    isMapReady: id => id !== 'pune' || puneReady,
    prepareMap: async () => {
      await activeGate.promise;
      puneReady = true;
    },
    loadOverlayModules: async () => ({ createLoadingOverlay: harness.createLoadingOverlay, IDLE_SNAPSHOT, failedSnapshot }),
    onReady: (mapId, seed) => {
      events.push(`init:${mapId}:${seed}`);
      currentMapId = mapId;
    },
    onError: () => {},
    setTimer: () => 1,
    clearTimer: () => {}
  });

  // 1) Pune room invite starts user load for 'pune' while currentMapId is still 'sf'.
  const userPune = loader.loadThenInit('pune', 'default-seed');
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(loader.getActiveMapId(), 'pune');
  assert.equal(loader.getActiveSource(), 'user');

  // Room local-cache save arrives first, then a newer cloud save arrives for 'pune' mid-load.
  const firstDeferred = loader.runForSave({
    mapId: 'pune',
    seed: 'stale-seed',
    getCurrentMapId: () => currentMapId,
    isValidMap: id => validMaps.has(id),
    ensureMapBuilt,
    onApply: () => { events.push('apply:first'); applied.push('first'); }
  });
  const latestDeferred = loader.runForSave({
    mapId: 'pune',
    seed: 'cloud-seed',
    getCurrentMapId: () => currentMapId,
    isValidMap: id => validMaps.has(id),
    ensureMapBuilt,
    onApply: () => { events.push('apply:latest'); applied.push('latest'); }
  });

  // Earlier deferred save is superseded immediately while user load stays active.
  assert.equal(await firstDeferred, false);
  assert.equal(applied.length, 0);
  assert.equal(harness.state.visible, true);

  // User Pune load finishes -> initShift runs with saved seed, destination geometry builds, and latest save applies.
  prepGate1.resolve();
  assert.equal(await userPune, true);
  assert.equal(await latestDeferred, true);
  assert.deepEqual(events, ['init:pune:cloud-seed', 'build:pune', 'apply:latest']);
  assert.deepEqual(applied, ['latest']);
  assert.equal(loader.getActiveMapId(), null);

  // 2) If player switches away (or cancels) while a deferred save is pending, discard it without applying.
  currentMapId = 'sf';
  builtMapId = 'sf';
  puneReady = false;
  events.length = 0;
  applied.length = 0;
  const prepGate2 = deferred();
  activeGate = prepGate2;

  const userPune2 = loader.loadThenInit('pune', 'default-seed');
  await Promise.resolve();
  await Promise.resolve();
  const discardedSave = loader.runForSave({
    mapId: 'pune',
    seed: 'invite-seed',
    getCurrentMapId: () => currentMapId,
    isValidMap: id => validMaps.has(id),
    ensureMapBuilt,
    onApply: () => { applied.push('should-not-apply'); }
  });

  // Player navigates to NYC before Pune finishes.
  assert.equal(await loader.loadThenInit('nyc', 'nyc-seed'), true);
  assert.equal(await discardedSave, false, 'deferred save must be discarded when navigation changes');
  prepGate2.resolve();
  assert.equal(await userPune2, false);
  assert.equal(currentMapId, 'nyc');
  assert.deepEqual(applied, []);
});

test('map load: deferred Pune room save survives load failure and applies after Retry succeeds, but discards on Cancel or new navigation', async () => {
  const harness = createOverlayHarness();
  const validMaps = new Set(['sf', 'nyc', 'pune', 'stadium']);
  let currentMapId = 'sf';
  let builtMapId = 'sf';
  let puneReady = false;
  let attempts = 0;
  let failAttempts = 1;
  const events = [];
  const applied = [];

  const ensureMapBuilt = mapId => {
    if (mapId !== builtMapId) {
      events.push(`build:${mapId}`);
      builtMapId = mapId;
    }
    return builtMapId === mapId;
  };

  let gate = deferred();
  const loader = createMapLoadController({
    isMapReady: id => id !== 'pune' || puneReady,
    prepareMap: async () => {
      attempts++;
      await gate.promise;
      if (attempts <= failAttempts) throw new Error('Pune manifest: HTTP 503');
      puneReady = true;
    },
    loadOverlayModules: async () => ({ createLoadingOverlay: harness.createLoadingOverlay, IDLE_SNAPSHOT, failedSnapshot }),
    onReady: (mapId, seed) => {
      events.push(`init:${mapId}:${seed}`);
      currentMapId = mapId;
    },
    onError: () => {},
    setTimer: () => 1,
    clearTimer: () => {}
  });

  // 1) User starts Pune load, room save defers, first load attempt fails -> Retry succeeds and restores saved seed + mutations.
  const firstLoad = loader.loadThenInit('pune', 'default-seed');
  await Promise.resolve();
  await Promise.resolve();
  const deferredSave = loader.runForSave({
    mapId: 'pune',
    seed: 'room-seed-42',
    getCurrentMapId: () => currentMapId,
    isValidMap: id => validMaps.has(id),
    ensureMapBuilt,
    onApply: () => { events.push('apply:room-save'); applied.push('room-save'); }
  });

  gate.resolve(); // triggers HTTP 503 on attempt 1
  assert.equal(await firstLoad, false);
  assert.equal(harness.state.visible, true, 'failed overlay stays visible for Retry');
  assert.equal(applied.length, 0);

  // User clicks Retry -> second attempt succeeds and applies the retained deferred save!
  gate = deferred();
  const retryPromise = harness.state.onRetry();
  gate.resolve();
  assert.equal(await retryPromise, true);
  assert.equal(await deferredSave, true, 'deferred save must survive failure and apply after Retry');
  assert.deepEqual(events, ['init:pune:room-seed-42', 'build:pune', 'apply:room-save']);
  assert.deepEqual(applied, ['room-save']);

  // 2) After a failed load, clicking Cancel discards the retained deferred save.
  currentMapId = 'sf';
  builtMapId = 'sf';
  puneReady = false;
  attempts = 0;
  failAttempts = 2;
  gate = deferred();
  const failingLoad = loader.loadThenInit('pune', 'default-seed');
  await Promise.resolve();
  await Promise.resolve();
  const cancelledDeferred = loader.runForSave({
    mapId: 'pune',
    seed: 'cancel-seed',
    getCurrentMapId: () => currentMapId,
    isValidMap: id => validMaps.has(id),
    ensureMapBuilt,
    onApply: () => { applied.push('should-not-apply-cancel'); }
  });
  gate.resolve();
  assert.equal(await failingLoad, false);
  harness.state.onCancel();
  assert.equal(await cancelledDeferred, false, 'Cancel on failed overlay must discard retained deferred save');
  assert.deepEqual(applied, ['room-save']);
});

test('map load: newer current-map or other-destination save clears an older deferred Pune save without cancelling player load', async () => {
  const harness = createOverlayHarness();
  const validMaps = new Set(['sf', 'nyc', 'pune', 'stadium']);
  let currentMapId = 'sf';
  let builtMapId = 'sf';
  let puneReady = false;
  const applied = [];

  let gate = deferred();
  const loader = createMapLoadController({
    isMapReady: id => id !== 'pune' || puneReady,
    prepareMap: async () => {
      await gate.promise;
      puneReady = true;
    },
    loadOverlayModules: async () => ({ createLoadingOverlay: harness.createLoadingOverlay, IDLE_SNAPSHOT, failedSnapshot }),
    onReady: mapId => { currentMapId = mapId; },
    onError: () => {},
    setTimer: () => 1,
    clearTimer: () => {}
  });

  // Case A: Pune save defers during user Pune load, then a newer current-map ('sf') save arrives.
  const userPuneA = loader.loadThenInit('pune', 'user-seed');
  await Promise.resolve();
  await Promise.resolve();
  const stalePuneSaveA = loader.runForSave({
    mapId: 'pune',
    seed: 'stale-pune-seed',
    getCurrentMapId: () => currentMapId,
    isValidMap: id => validMaps.has(id),
    onApply: () => applied.push('stale-pune-A')
  });

  const newerSfOk = await loader.runForSave({
    mapId: 'sf',
    seed: 'sf-seed',
    getCurrentMapId: () => currentMapId,
    isValidMap: id => validMaps.has(id),
    onApply: () => applied.push('newer-sf')
  });
  assert.equal(newerSfOk, true);
  assert.equal(await stalePuneSaveA, false, 'newer current-map save must clear older deferred Pune save');
  assert.equal(harness.state.visible, true, 'player Pune load must remain active');
  assert.equal(loader.getActiveAbort()?.signal.aborted, false);

  gate.resolve();
  assert.equal(await userPuneA, true);
  assert.equal(currentMapId, 'pune');
  assert.deepEqual(applied, ['newer-sf'], 'stale deferred Pune save must not apply after newer SF save');

  // Case B: Pune save defers during user Pune load, then a newer different-map ('nyc') save arrives.
  currentMapId = 'sf';
  builtMapId = 'sf';
  puneReady = false;
  applied.length = 0;
  gate = deferred();

  const userPuneB = loader.loadThenInit('pune', 'user-seed-B');
  await Promise.resolve();
  await Promise.resolve();
  const stalePuneSaveB = loader.runForSave({
    mapId: 'pune',
    seed: 'stale-pune-seed-B',
    getCurrentMapId: () => currentMapId,
    isValidMap: id => validMaps.has(id),
    onApply: () => applied.push('stale-pune-B')
  });

  const newerNycOk = await loader.runForSave({
    mapId: 'nyc',
    seed: 'nyc-seed',
    getCurrentMapId: () => currentMapId,
    isValidMap: id => validMaps.has(id),
    onApply: () => applied.push('newer-nyc')
  });
  assert.equal(newerNycOk, false);
  assert.equal(await stalePuneSaveB, false, 'newer different-destination save must clear older deferred Pune save');
  assert.equal(harness.state.visible, true, 'player Pune load must remain active');

  gate.resolve();
  assert.equal(await userPuneB, true);
  assert.equal(currentMapId, 'pune');
  assert.deepEqual(applied, [], 'stale deferred Pune save must not apply after newer NYC save');
});

test('multiplayer: overlapping outbound save POSTs serialize in strict saveSeq order and coalesce queued snapshots', async t => {
  const store = new Map();
  const mockStorage = {
    getItem: k => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: k => { store.delete(k); }
  };
  const prevStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { value: mockStorage, configurable: true, writable: true });
  t.after(() => {
    if (prevStorage) Object.defineProperty(globalThis, 'localStorage', prevStorage);
    else delete globalThis.localStorage;
  });

  const savePosts = [];
  const eventOnlyPosts = [];
  let cloudSave = null;
  const loadedSaves = [];

  t.mock.method(globalThis, 'fetch', async (_url, opts) => {
    const method = opts?.method || 'GET';
    if (method === 'POST') {
      const body = JSON.parse(opts.body);
      if (body.worldSave) {
        const gate = deferred();
        savePosts.push({ gate, body });
        return gate.promise;
      }
      if (body.kind !== 'HEARTBEAT') {
        eventOnlyPosts.push(body);
      }
      return Response.json({
        roomId: body.roomId,
        seq: 1,
        players: [],
        events: [],
        worldSave: cloudSave,
        storageBackend: 'cloudflare-durable-sqlite',
        cosmosEnabled: false
      });
    }
    return Response.json({
      roomId: 'overlap-room',
      seq: 1,
      players: [],
      events: [],
      worldSave: cloudSave,
      storageBackend: 'cloudflare-durable-sqlite',
      cosmosEnabled: false
    });
  });

  const client = createMultiplayerClient({
    pollIntervalMs: 30,
    onWorldLoaded: save => loadedSaves.push(save)
  });
  t.after(() => client.leave());

  await client.join('overlap-room');

  // 1) Two overlapping SAVE_WORLD calls serialize: only save #1 hits fetch while in flight.
  const p1 = client.send('SAVE_WORLD', { generation: 1 }, { mapId: 'sf', seed: 1, prompts: [{ actor: 'A', prompt: 'first' }] });
  const p2 = client.send('SAVE_WORLD', { generation: 2 }, { mapId: 'sf', seed: 1, prompts: [{ actor: 'A', prompt: 'first' }, { actor: 'B', prompt: 'second' }] });
  assert.equal(savePosts.length, 1, 'second save must wait until first save POST completes');
  assert.equal(savePosts[0].body.worldSave.saveSeq, 1);

  const baseTs = Date.now() + 10000;
  cloudSave = { ...savePosts[0].body.worldSave, updatedAt: baseTs };
  savePosts[0].gate.resolve(Response.json({
    roomId: 'overlap-room',
    seq: 1,
    players: [],
    events: [],
    worldSave: cloudSave,
    storageBackend: 'cloudflare-durable-sqlite',
    cosmosEnabled: false
  }));
  await p1;

  // Save #1 ack must NOT overwrite the newer local cache already written by save #2, and save #2 now dispatches next.
  assert.equal(loadLocalWorldSave('overlap-room')?.prompts?.length, 2);
  assert.equal(savePosts.length, 2, 'queued save #2 dispatches strictly after save #1 finishes');
  assert.equal(savePosts[1].body.worldSave.saveSeq, 2);

  // 2) While save #2 is in flight, queue save #3 (CITY_EVOLVE) and save #4 (SAVE_WORLD) -> coalesces to save #4 while preserving CITY_EVOLVE event!
  const p3 = client.send('CITY_EVOLVE', { prompt: 'third' }, { mapId: 'sf', seed: 1, prompts: [{ actor: 'A', prompt: 'first' }, { actor: 'B', prompt: 'second' }, { actor: 'C', prompt: 'third' }] });
  const p4 = client.send('SAVE_WORLD', { generation: 4 }, { mapId: 'sf', seed: 1, prompts: [{ actor: 'A', prompt: 'first' }, { actor: 'B', prompt: 'second' }, { actor: 'C', prompt: 'third' }, { actor: 'D', prompt: 'fourth' }] });
  assert.equal(savePosts.length, 2, 'still at most one save POST in flight');
  assert.equal(eventOnlyPosts.length, 0, 'queued CITY_EVOLVE must wait for the preceding POST');

  // Finish save #2 -> coalesced save #4 (saveSeq: 4) dispatches next, skipping stale save #3!
  cloudSave = { ...savePosts[1].body.worldSave, updatedAt: baseTs + 2000 };
  savePosts[1].gate.resolve(Response.json({
    roomId: 'overlap-room',
    seq: 2,
    players: [],
    events: [],
    worldSave: cloudSave,
    storageBackend: 'cloudflare-durable-sqlite',
    cosmosEnabled: false
  }));
  await p2;
  await new Promise(setImmediate);

  assert.equal(eventOnlyPosts.length, 1, 'superseded CITY_EVOLVE is delivered in order without stale worldSave');
  assert.equal(eventOnlyPosts[0].kind, 'CITY_EVOLVE');
  assert.equal(eventOnlyPosts[0].worldSave, null);
  assert.equal(savePosts.length, 3);
  assert.deepEqual(savePosts.map(p => p.body.worldSave.saveSeq), [1, 2, 4], 'save POSTs execute in strictly increasing saveSeq order');

  cloudSave = { ...savePosts[2].body.worldSave, updatedAt: baseTs + 5000 };
  savePosts[2].gate.resolve(Response.json({
    roomId: 'overlap-room',
    seq: 4,
    players: [],
    events: [],
    worldSave: cloudSave,
    storageBackend: 'cloudflare-durable-sqlite',
    cosmosEnabled: false
  }));
  const [res3, res4] = await Promise.all([p3, p4]);
  assert.equal(res3.ok, true);
  assert.equal(res4.ok, true);

  const cachedAfterAck = loadLocalWorldSave('overlap-room');
  assert.equal(cachedAfterAck?.prompts?.length, 4);
  assert.equal(cachedAfterAck.prompts[3].prompt, 'fourth');

  // Self-echoed pollCloud save must not trigger hydration or overwrite local cache.
  cloudSave = { ...savePosts[2].body.worldSave, updatedAt: baseTs + 9000 };
  await new Promise(resolve => setTimeout(resolve, 90));
  assert.equal(loadLocalWorldSave('overlap-room')?.prompts?.length, 4);
  assert.equal(loadedSaves.length, 0);
});

test('app.js wires custom retry callbacks and ensureMapBuilt for cross-city flyGatewaySafe, enterInteriorSafe, and hydrateWorldSave', () => {
  const src = readFileSync(new URL('../fogsplit/app.js', import.meta.url), 'utf8');
  assert.match(src, /createMapLoadController\(/, 'app.js must delegate map loading to createMapLoadController');
  assert.match(src, /flyGatewaySafe\(connectorId,\s*opts\)[\s\S]{0,220}retry:\s*\(\)\s*=>\s*flyGatewaySafe\(connectorId,\s*opts\)/);
  assert.match(src, /enterInteriorSafe\(interiorId,\s*opts\)[\s\S]{0,260}retry:\s*\(\)\s*=>\s*enterInteriorSafe\(interiorId,\s*opts\)/);
  const hydrateStart = src.indexOf('function hydrateWorldSave(');
  assert.ok(hydrateStart > 0);
  const hydrateBody = src.slice(hydrateStart, hydrateStart + 900);
  assert.match(hydrateBody, /mapLoader\.runForSave\(/);
  assert.match(hydrateBody, /ensureMapBuilt:\s*mapId\s*=>\s*!world\.ensureMapBuilt\s*\|\|\s*world\.ensureMapBuilt\(mapId\)/);
});
