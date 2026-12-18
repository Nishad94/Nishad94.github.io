import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { createLoadTracker, formatEta, describeSnapshot, failedSnapshot, IDLE_SNAPSHOT } from '../fogsplit/pune/loader.js';
import { GRID_SIZE, WORLD_SPAN, lonLatToGrid, gridToLonLat, lonLatToWorld, worldToLonLat, inCore, REGION_BBOX, encodeTerrarium, decodeTerrarium, elevationToWorldY } from '../fogsplit/pune/geo.js';
import { LANDMARKS, ZONES, inGrid } from '../fogsplit/pune/landmarks.js';
import { PUNE_CREDITS, creditForFile, FIDELITY_LABELS } from '../fogsplit/pune/credits.js';
import { createTerrainField, WATER_BED_Y, WATER_LEVEL_Y } from '../fogsplit/pune/terrain.js';
import { QUALITY } from '../fogsplit/pune/quality.js';
import { planBuildings, planTowers, INSTANCE_STRIDE } from '../fogsplit/pune/buildings.js';
import { planTrees } from '../fogsplit/pune/vegetation.js';
import { planBridges, planMetro, SEGMENT_STRIDE } from '../fogsplit/pune/structures.js';
import { planRegionMesh, createRenderedTerrainSampler } from '../fogsplit/pune/region.js';
import {
  RESERVOIRS,
  FRONTIER_RESERVOIRS,
  CONTRAST_CONNECTORS,
  getReservoirSpec,
  planReservoir,
  planReservoirs,
  planContrastConnectors,
  planGatewayFlyover,
  sampleGatewayFlyover,
  blendGatewayIntroPose,
  syncWaterAtmosphereUniforms,
  createDamWallUVGenerator,
  getFrontierWorldBounds
} from '../fogsplit/pune/connectors.js';
import { disposeGroupResources } from '../fogsplit/pune/dispose.js';
import { MAPS, createInitialState, step, TICK_MS, computeDirectionalEta, isWaterPoint, safeLandPoint } from '../fogsplit/sim.js';
import { compileCityPrompt } from '../fogsplit/city-mutator.js';
import { PUNE_SIM_DATA } from '../fogsplit/pune/sim-data.js';

const DATA_DIR = new URL('../fogsplit/pune/data/', import.meta.url);

function fakeClock() {
  let t = 0;
  return { now: () => t, advance: ms => { t += ms; } };
}

test('loader: reports indeterminate (no invented ETA) until enough measured progress exists', () => {
  const clock = fakeClock();
  const tracker = createLoadTracker({ phases: [{ id: 'a', label: 'A', weight: 1000 }, { id: 'b', label: 'B', weight: 1000 }], now: clock.now });
  tracker.start();
  let snap = tracker.snapshot();
  assert.equal(snap.mode, 'indeterminate');
  assert.equal(snap.reason, 'estimating');
  assert.equal(snap.eta, null);
  assert.equal(describeSnapshot(snap), 'Estimating time left…');
  tracker.report('a', 100);
  clock.advance(300);
  assert.equal(tracker.snapshot().mode, 'indeterminate', 'too little elapsed time and too few samples for an ETA');
});

test('loader: a steady rate yields a determinate ETA range that brackets the true remaining time', () => {
  const clock = fakeClock();
  const tracker = createLoadTracker({ phases: [{ id: 'a', label: 'A', weight: 10000 }], now: clock.now });
  tracker.start();
  for (let i = 1; i <= 10; i++) { clock.advance(500); tracker.report('a', i * 500); } // 1000 units/s, 5000 done at t=5s
  const snap = tracker.snapshot();
  assert.equal(snap.mode, 'determinate');
  assert.equal(snap.reason, 'eta');
  assert.ok(Math.abs(snap.fraction - 0.5) < 1e-9);
  assert.ok(snap.eta.minMs < 5000 && snap.eta.maxMs > 5000, `true remaining 5000ms must lie inside ${snap.eta.minMs}..${snap.eta.maxMs}`);
  assert.match(formatEta(snap.eta), /^~\d+–\d+s left$/);
});

test('loader: a stall drops the ETA instead of counting down, and completion reads 100% Ready', () => {
  const clock = fakeClock();
  const tracker = createLoadTracker({ phases: [{ id: 'a', label: 'A', weight: 4000 }], now: clock.now });
  tracker.start();
  for (let i = 1; i <= 6; i++) { clock.advance(400); tracker.report('a', i * 200); }
  clock.advance(6000);
  const stalled = tracker.snapshot();
  assert.equal(stalled.mode, 'indeterminate');
  assert.equal(stalled.reason, 'stalled');
  assert.equal(stalled.eta, null);
  tracker.complete('a');
  const done = tracker.snapshot();
  assert.equal(done.fraction, 1);
  assert.equal(describeSnapshot(done), 'Ready');
});

test('loader: unknown phase size stays indeterminate and failures surface the phase', () => {
  const clock = fakeClock();
  const tracker = createLoadTracker({ phases: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B', weight: 100 }], now: clock.now });
  tracker.start();
  clock.advance(5000);
  tracker.report('a', 50);
  assert.equal(tracker.snapshot().reason, 'unknown-size');
  tracker.fail('b', new Error('HTTP 500'));
  const snap = tracker.snapshot();
  assert.deepEqual(snap.failed, { id: 'b', message: 'HTTP 500' });
  assert.match(describeSnapshot(snap), /Could not finish: HTTP 500/);
});

test('loader: a failure before any tracker exists (manifest request) still yields a failed snapshot with the reason', () => {
  const failed = failedSnapshot(new Error('Failed to fetch'));
  assert.equal(failed.reason, 'failed');
  assert.deepEqual(failed.failed, { id: 'manifest', message: 'Failed to fetch' });
  assert.equal(describeSnapshot(failed), 'Could not finish: Failed to fetch');
  assert.equal(failedSnapshot('plain string').failed.message, 'plain string');
  assert.equal(describeSnapshot(IDLE_SNAPSHOT), 'Estimating time left…', 'the idle state never invents an ETA');
  assert.equal(IDLE_SNAPSHOT.failed, null, 'failedSnapshot must not mutate the shared idle snapshot');
});

test('geo: lon/lat <-> grid <-> world round-trips and the grid is north-up (north = smaller y / -z)', () => {
  for (const [lon, lat] of [[73.835, 18.5455], [73.80699, 18.56211], [73.88393, 18.56163]]) {
    const g = lonLatToGrid(lon, lat);
    const back = gridToLonLat(g.x, g.y);
    assert.ok(Math.abs(back.lon - lon) < 1e-9 && Math.abs(back.lat - lat) < 1e-9);
    const w = lonLatToWorld(lon, lat);
    const wb = worldToLonLat(w.x, w.z);
    assert.ok(Math.abs(wb.lon - lon) < 1e-9 && Math.abs(wb.lat - lat) < 1e-9);
  }
  const north = lonLatToGrid(73.835, 18.60), south = lonLatToGrid(73.835, 18.50);
  assert.ok(north.y < south.y);
  const centre = lonLatToGrid(73.835, 18.5455);
  assert.ok(Math.abs(centre.x - GRID_SIZE / 2) < 1e-6 && Math.abs(centre.y - GRID_SIZE / 2) < 1e-6);
});

test('geo: Terrarium encode/decode is exact to 1/256 m', () => {
  for (const m of [40, 525.25, 560, 801.5, 1342]) {
    const [r, g, b] = encodeTerrarium(m);
    assert.ok(Math.abs(decodeTerrarium(r, g, b) - m) < 1 / 256 + 1e-9);
  }
  assert.ok(elevationToWorldY(801) > elevationToWorldY(560));
});

test('buildings: untagged cells are lifted by district (taller in the IT belt) while mapped heights are kept', async () => {
  const { inferHeights, RISE_HUBS } = await import('../fogsplit/pune/buildings.js');
  const hub = RISE_HUBS.find(h => h.id === 'baner-balewadi');
  const w = lonLatToWorld(hub.lon, hub.lat);
  const centre = inferHeights(7, 7, 40, w.x, w.z), outskirts = inferHeights(7, 7, 40, 6.9, 6.9), sparse = inferHeights(7, 7, 10, 6.9, 6.9);
  assert.ok(centre.inferred && centre.hm > outskirts.hm * 2, `hub ${centre.hm} vs outskirts ${outskirts.hm}`);
  assert.ok(outskirts.hm > 7 && outskirts.hm > sparse.hm && sparse.hm >= 9, 'dense untagged cells read as mid-rise, not 2-storey');
  assert.ok(centre.maxm > centre.hm * 2, 'hubs keep tower spikes');
  assert.deepEqual(inferHeights(24, 60, 40, w.x, w.z), { hm: 24, maxm: 60, inferred: false, hub: 0 });
});

test('data: decodeHeightPng keeps the bitmap size after close() (browsers zero it) so the sampler never returns NaN', async () => {
  const { decodeHeightPng, createElevationSampler } = await import('../fogsplit/pune/data.js');
  const w = 4, h = 4;
  const pixels = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) pixels.set([...encodeTerrarium(600 + i), 255], i * 4);
  const saved = { createImageBitmap: globalThis.createImageBitmap, OffscreenCanvas: globalThis.OffscreenCanvas };
  globalThis.createImageBitmap = async () => { const b = { width: w, height: h, close() { this.width = 0; this.height = 0; } }; return b; };
  globalThis.OffscreenCanvas = class { getContext() { return { drawImage() {}, getImageData: (_x, _y, cw, ch) => ({ data: cw * ch * 4 === pixels.length ? pixels : new Uint8ClampedArray(0) }) }; } };
  try {
    const map = await decodeHeightPng(new ArrayBuffer(8));
    assert.deepEqual([map.w, map.h], [w, h]);
    const e = createElevationSampler(map, null)(0, 0);
    assert.ok(Number.isFinite(e) && e > 600 && e < 616, `elevation ${e}`);
  } finally { Object.assign(globalThis, saved); }
});

test('landmarks: the requested places exist with provenance, inside the core or the frontier, with unique ids', () => {
  const ids = new Set(LANDMARKS.map(l => l.id));
  assert.equal(ids.size, LANDMARKS.length);
  for (const required of ['shaniwar-wada', 'west-end-mall', 'wireless-colony', 'balewadi-high-street', 'balewadi-metro', 'commerzone-yerawada', 'aundh', 'baner', 'yerawada',
    'bhimashankar', 'junnar', 'shivneri', 'narayangaon', 'alephata', 'pawna-lake', 'mulshi-lake', 'western-ghats']) {
    assert.ok(ids.has(required), `missing landmark ${required}`);
  }
  const zoneIds = new Set(ZONES.map(z => z.id));
  for (const l of LANDMARKS) {
    assert.ok(['osm', 'web'].includes(l.position), `${l.id} position provenance`);
    assert.ok(['footprint', 'artistic', 'terrain'].includes(l.shape), `${l.id} shape provenance`);
    assert.ok(l.source && l.blurb, `${l.id} source + blurb`);
    assert.ok(zoneIds.has(l.zone) || l.zone === 'frontier', `${l.id} zone`);
    if (l.tier === 'far') {
      assert.ok(l.lon >= REGION_BBOX.west && l.lon <= REGION_BBOX.east && l.lat >= REGION_BBOX.south && l.lat <= REGION_BBOX.north, `${l.id} inside the frontier region`);
      assert.equal(inCore(l.lon, l.lat), false, `${l.id} should be beyond the playable grid`);
    } else {
      assert.ok(inGrid(l), `${l.id} must fall inside the playable grid`);
    }
  }
  const wada = LANDMARKS.find(l => l.id === 'shaniwar-wada'), mall = LANDMARKS.find(l => l.id === 'west-end-mall'), colony = LANDMARKS.find(l => l.id === 'wireless-colony');
  const dMall = Math.hypot(...Object.values({ a: (wada.lon - mall.lon) * 105602, b: (wada.lat - mall.lat) * 110686 }));
  assert.ok(dMall > 4000, 'old city and Aundh are kilometres apart');
  const dColony = Math.hypot((colony.lon - mall.lon) * 105602, (colony.lat - mall.lat) * 110686);
  assert.ok(dColony < 150, `Wireless Colony must sit right next to West End Mall (got ${dColony.toFixed(0)} m)`);
});

test('credits: every entry is complete and fidelity classes are labelled', () => {
  for (const c of PUNE_CREDITS) {
    assert.ok(c.name && c.url?.startsWith('https://') && c.license && c.covers, `credit ${c.id}`);
    assert.ok(FIDELITY_LABELS[c.fidelity], `credit ${c.id} fidelity`);
  }
  assert.equal(creditForFile('core-vectors.json')?.id, 'osm');
  assert.equal(creditForFile('height-core.png')?.id, 'terrain');
});

test('credits: every baked data file is covered by a credit and matches the manifest byte size', { skip: !existsSync(new URL('manifest.json', DATA_DIR)) }, () => {
  const manifest = JSON.parse(readFileSync(new URL('manifest.json', DATA_DIR), 'utf8'));
  const onDisk = readdirSync(DATA_DIR).filter(f => f !== 'manifest.json');
  assert.deepEqual(Object.keys(manifest.files).sort(), onDisk.sort());
  for (const name of onDisk) {
    assert.ok(creditForFile(name), `${name} has no credit`);
    assert.equal(manifest.files[name].bytes, readFileSync(new URL(name, DATA_DIR)).length, `${name} size`);
  }
});

// ---- synthetic world for the planners (no network, no baked data needed) ----
const q = 4;
const pack = pts => { const out = []; let px = 0, py = 0; for (const [x, y] of pts) { const qx = Math.round(x * q), qy = Math.round(y * q); out.push(qx - px, qy - py); px = qx; py = qy; } return out; };
const flatField = createTerrainField({ elevationM: () => 560, waterMask: null });

test('terrain: river mask carves a channel below the shared water plane and leaves dry land alone', () => {
  const size = 64, data = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 28; x < 36; x++) data[y * size + x] = 1;
  const field = createTerrainField({ elevationM: () => 560, waterMask: { size, data } });
  const land = field.heightAt(-5, 0), river = field.heightAt(0, 0);
  assert.ok(land > 0.1, 'dry land stays at plateau height');
  assert.ok(river <= WATER_BED_Y + 0.02, `channel centre ${river} should be near the bed`);
  assert.ok(field.heightAt(0, 0) < -0.04, 'carved channel must be under the global water plane (y=-0.04)');
});

test('terrain: frontier ridges are exaggerated above the core and lowlands never dip under the water plane', () => {
  const ridge = createTerrainField({ elevationM: (x, z) => (Math.abs(x) > 7 || Math.abs(z) > 7 ? 1300 : 560), waterMask: null });
  const low = createTerrainField({ elevationM: () => 60, waterMask: null });
  assert.ok(ridge.heightAt(30, 0) > 2, 'a 1300 m ridge far from the city must read as a mountain');
  assert.ok(low.heightAt(30, 0) >= 0.02, 'Konkan lowlands stay above the shared water plane');
});

test('buildings: massing cells become deterministic boxes, skip landmark exclusions and water, and respect the budget', () => {
  const vectors = { massCellGrid: 4.3, mass: [], towers: [], q };
  for (let i = 100; i < 120; i++) for (let j = 100; j < 120; j++) vectors.mass.push(i, j, 60, 12, 30);
  const a = planBuildings(vectors, { field: flatField, budget: 2000, exclude: [] });
  const b = planBuildings(vectors, { field: flatField, budget: 2000, exclude: [] });
  assert.deepEqual(Array.from(a.instances.slice(0, 64)), Array.from(b.instances.slice(0, 64)), 'planner must be deterministic');
  assert.equal(a.instances.length, a.count * INSTANCE_STRIDE);
  assert.ok(a.count >= 400 && a.count <= 2000);
  const centre = { x: (110.5 * 4.3 / GRID_SIZE - 0.5) * 14, z: (110.5 * 4.3 / GRID_SIZE - 0.5) * 14 };
  const cleared = planBuildings(vectors, { field: flatField, budget: 2000, exclude: [{ ...centre, r: 0.12 }] });
  assert.ok(cleared.count < a.count, 'exclusion disc must remove cells');
  const capped = planBuildings(vectors, { field: flatField, budget: 100, exclude: [] });
  assert.ok(capped.count <= 100);
  for (let i = 0; i < a.count; i++) assert.ok(a.instances[i * INSTANCE_STRIDE + 4] > 0, 'every building has height');
});

test('buildings: road clearance drops boxes on the carriageway and trims neighbours so none overlaps a street', async () => {
  const { createRoadGap } = await import('../fogsplit/pune/buildings.js');
  // One east-west tertiary road straight through the middle row (j=112) of a 25x25 block of massing cells.
  const vectors = { massCellGrid: 4.3, mass: [], towers: [], q, roads: { tertiary: [pack([[430, 112.5 * 4.3], [540, 112.5 * 4.3]])] } };
  for (let i = 100; i < 125; i++) for (let j = 100; j < 125; j++) vectors.mass.push(i, j, 60, 12, 30);
  const roadGap = createRoadGap(vectors);
  assert.equal(roadGap.segments, 1);
  const free = planBuildings(vectors, { field: flatField, budget: 5000, subdivide: false });
  const carved = planBuildings(vectors, { field: flatField, budget: 5000, subdivide: false, roadGap });
  assert.ok(carved.carved >= 20, `row on the road should be dropped (carved ${carved.carved})`);
  assert.equal(carved.count, free.count - carved.carved);
  for (let o = 0; o < carved.instances.length; o += INSTANCE_STRIDE) {
    const g = roadGap(carved.instances[o], carved.instances[o + 2]);
    const reach = 0.5 * Math.hypot(carved.instances[o + 3], carved.instances[o + 5]);
    assert.ok(g >= reach - 1e-6, `box ${o / INSTANCE_STRIDE} overlaps the street (gap ${g}, half-diagonal ${reach})`);
  }
  assert.deepEqual(planBuildings(vectors, { field: flatField, budget: 5000, subdivide: false }).count, free.count, 'no roadGap keeps the old behaviour');
});

test('buildings: no box corner pokes onto a diagonal street (clearance uses the half-diagonal, not half the width)', async () => {
  const { createRoadGap } = await import('../fogsplit/pune/buildings.js');
  const vectors = { massCellGrid: 4.3, mass: [], towers: [], q, roads: { secondary: [pack([[430, 430], [540, 540]])] } };
  for (let i = 100; i < 125; i++) for (let j = 100; j < 125; j++) vectors.mass.push(i, j, 60, 12, 30);
  const roadGap = createRoadGap(vectors);
  const plan = planBuildings(vectors, { field: flatField, budget: 5000, subdivide: false, roadGap });
  assert.ok(plan.count > 0 && plan.trimmed > 0);
  for (let o = 0; o < plan.instances.length; o += INSTANCE_STRIDE) {
    const [cx, cz, sx, sz, rot] = [plan.instances[o], plan.instances[o + 2], plan.instances[o + 3], plan.instances[o + 5], plan.instances[o + 6]];
    const c = Math.cos(rot), s = Math.sin(rot);
    for (const [lx, lz] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
      const x = cx + (lx * sx / 2) * c + (lz * sz / 2) * s, z = cz - (lx * sx / 2) * s + (lz * sz / 2) * c;
      assert.ok(roadGap(x, z) >= -1e-9, `box ${o / INSTANCE_STRIDE} corner is on the street (gap ${roadGap(x, z)})`);
    }
  }
});

test('buildings: large dense un-subdivided cells expand the road-gap search radius beyond 3x3 cells (brute-force check)', async () => {
  const { createRoadGap, ROAD_HALF_M } = await import('../fogsplit/pune/buildings.js');
  const { WORLD_SPAN, WORLD_PER_M } = await import('../fogsplit/pune/geo.js');
  // Reviewer repro: 100%-coverage dense cell (124, 124) beside diagonal secondary road (430,434)->(540,544).
  const ax = (430 / GRID_SIZE - 0.5) * WORLD_SPAN, az = (434 / GRID_SIZE - 0.5) * WORLD_SPAN;
  const bx = (540 / GRID_SIZE - 0.5) * WORLD_SPAN, bz = (544 / GRID_SIZE - 0.5) * WORLD_SPAN;
  const hw = (ROAD_HALF_M.secondary + 1.6) * WORLD_PER_M;
  const bruteGap = (x, z) => {
    const ex = bx - ax, ez = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez)));
    return Math.hypot(x - (ax + ex * t), z - (az + ez * t)) - hw;
  };
  const vectors = { massCellGrid: 4.3, mass: [124, 124, 100, 12, 30], towers: [], q, roads: { secondary: [pack([[430, 434], [540, 544]])] } };
  const roadGap = createRoadGap(vectors);
  const plan = planBuildings(vectors, { field: flatField, budget: 1000, subdivide: false, roadGap });
  assert.ok(plan.trimmed > 0 || plan.carved > 0, 'dense cell overlapping a road beyond 3x3 hash cells must be trimmed or carved');
  for (let o = 0; o < plan.instances.length; o += INSTANCE_STRIDE) {
    const [cx, cz, sx, sz, rot] = [plan.instances[o], plan.instances[o + 2], plan.instances[o + 3], plan.instances[o + 5], plan.instances[o + 6]];
    const c = Math.cos(rot), s = Math.sin(rot);
    for (const [lx, lz] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
      const x = cx + (lx * sx / 2) * c + (lz * sz / 2) * s, z = cz - (lx * sx / 2) * s + (lz * sz / 2) * c;
      assert.ok(bruteGap(x, z) >= -1e-9, `dense cell corner overlaps road (brute gap ${bruteGap(x, z)})`);
    }
  }
});

test('people: characters share the buildings\' real scale (1.7 m person ≈ a quarter of a 7 m house, cat well below a person)', async () => {
  const { BUILDING_EXAGGERATION } = await import('../fogsplit/pune/buildings.js');
  const { PERSON_SCALE, CAT_SCALE } = await import('../fogsplit/pune/people-data.js');
  const house = 7 * (14 / 19000) * BUILDING_EXAGGERATION;
  assert.ok(PERSON_SCALE / house > 0.2 && PERSON_SCALE / house < 0.3, `person/house ${PERSON_SCALE / house}`);
  assert.ok(CAT_SCALE < PERSON_SCALE * 0.35);
});

test('buildings: towers keep their own footprints and heights', () => {
  const vectors = { q, massCellGrid: 4.3, mass: [], towers: [[Math.round(512 * q), Math.round(512 * q), Math.round(6 * q), Math.round(5 * q), 500, 120, 'Test Tower']] };
  const t = planTowers(vectors, { field: flatField });
  assert.equal(t.count, 1);
  assert.equal(t.names[0], 'Test Tower');
  assert.ok(t.instances[4] > planBuildings({ ...vectors, mass: [120, 120, 80, 12, 30] }, { field: flatField }).instances[4], 'a 120 m tower is taller than 12 m blocks');
});

test('buildings: a tower\'s long axis points along the baked street heading (baked grid angle vs THREE rotation.y)', () => {
  // The bake stores atan2(dGridY, dGridX); grid y is world +z. THREE's rotation.y turns local +x toward (cos t, -sin t) in (x, z).
  for (const ang of [0.5, -0.9, 1.2]) {
    const vectors = { q, massCellGrid: 4.3, mass: [], towers: [[Math.round(512 * q), Math.round(512 * q), Math.round(20 * q), Math.round(4 * q), Math.round(ang * 1000), 60, '']] };
    const rotY = planTowers(vectors, { field: flatField }).instances[6];
    const axis = [Math.cos(rotY), -Math.sin(rotY)];
    assert.ok(Math.abs(axis[0] - Math.cos(ang)) < 2e-3 && Math.abs(axis[1] - Math.sin(ang)) < 2e-3, `heading ${ang}: axis ${axis}`);
  }
});

test('structures + vegetation: bridges span with piers over water, trees stay inside polygons and on dry land', () => {
  const size = 64, data = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 28; x < 36; x++) data[y * size + x] = 1;
  const field = createTerrainField({ elevationM: () => 560, waterMask: { size, data } });
  const vectors = {
    q, rail: { metro: [{ n: 'L3', e: 1, p: pack([[400, 300], [600, 300]]) }] },
    bridges: [{ name: 'Test Bridge', cls: 'primary', pts: pack([[470, 300], [554, 300]]) }],
    land: { park: [pack([[100, 100], [220, 100], [220, 220], [100, 220]])] }
  };
  const bridges = planBridges(vectors, field);
  assert.ok(bridges.segmentCount >= 1);
  assert.equal(bridges.segments.length, bridges.segmentCount * SEGMENT_STRIDE);
  assert.ok(bridges.pierCount >= 1, 'a span over the channel needs piers');
  const metro = planMetro(vectors, field);
  assert.ok(metro.segmentCount >= 1 && metro.lines.length === 1);
  const trees = planTrees(vectors, { field, count: 300 });
  assert.ok(trees.count > 150);
  const lo = (100 / GRID_SIZE - 0.5) * 14, hi = (220 / GRID_SIZE - 0.5) * 14;
  for (let i = 0; i < trees.count; i++) {
    const x = trees.instances[i * 6], z = trees.instances[i * 6 + 2];
    assert.ok(x >= lo && x <= hi && z >= lo && z <= hi, 'tree inside the park polygon');
  }
});

// ---- Pune in the sim kernel ----
test('sim: Pune is registered, deterministic, and keeps drivers off the river', () => {
  assert.ok(MAPS.pune);
  const a = createInitialState(777, { mapId: 'pune', maxDepth: 3 }), b = createInitialState(777, { mapId: 'pune', maxDepth: 3 });
  for (let i = 0; i < 120; i++) { step(a, TICK_MS); step(b, TICK_MS); }
  assert.deepEqual(a.stats, b.stats);
  assert.equal(a.rngState, b.rngState);
  assert.equal(a.drivers.length, 22);
  for (const d of a.drivers) assert.equal(isWaterPoint('pune', d.x, d.y), false, `driver ${d.id} spawned in water`);
  const p = safeLandPoint('pune', 512, 512);
  assert.equal(isWaterPoint('pune', p.x, p.y), false);
});

test('city mutator: Pune prompts spawn Pune-named scenery on Pune slots', () => {
  const m = compileCityPrompt('add parks, a ferris wheel and a yacht', { mapId: 'pune' });
  assert.ok(m.spawns.length >= 2);
  assert.match(m.summary, /Pune/);
  for (const s of m.spawns) assert.ok(Math.abs(s.x) <= 7.2 && Math.abs(s.z) <= 7.2, `${s.kind} slot inside the core`);
});

test('sim data: when baked, rivers/crossings/hills are consistent with the Pune frame', { skip: !PUNE_SIM_DATA.rivers.length }, () => {
  assert.ok(PUNE_SIM_DATA.crossings.length >= 4, 'several real bridge crossings');
  const east = { x: 700, y: 400 }, west = { x: 300, y: 400 };
  const eta = computeDirectionalEta('pune', west, east, 0);
  const near = computeDirectionalEta('pune', { x: 300, y: 300 }, { x: 330, y: 300 }, 0);
  assert.ok(eta.etaMs > near.etaMs);
  for (const c of PUNE_SIM_DATA.crossings) assert.equal(isWaterPoint('pune', c.x, c.y), false, `${c.name || c.id} deck must be dry`);
});

// ---- Frontier reservoirs (#26) & Sahyadri Contrast Connectors + Gateway Flyover (#29) ----
test('reservoirs: every frontier lake landmark is planned with finite terrain-anchored water that never leaks past its dam', () => {
  const lakeLandmarks = LANDMARKS.filter(l => l.model === 'lake');
  assert.deepEqual(
    lakeLandmarks.map(l => l.id).sort(),
    ['khadakwasla', 'manikdoh', 'mulshi-lake', 'pawna-lake']
  );
  for (const l of lakeLandmarks) {
    const spec = getReservoirSpec(l.id);
    assert.ok(spec && spec.zone === 'frontier', `missing frontier reservoir spec for ${l.id}`);
    assert.equal(spec.lon, l.lon);
    assert.equal(spec.lat, l.lat);
  }
  assert.equal(FRONTIER_RESERVOIRS.length, 4);

  // Synthetic gentle valley terrain so each reservoir's dam outlet sits in a submerged basin while ridges rise outside.
  const valleyField = createTerrainField({
    elevationM: (x, z) => 595 + Math.sin(x * 0.08) * 6 + Math.cos(z * 0.07) * 5,
    waterMask: null
  });
  const plans = planReservoirs(valleyField, RESERVOIRS);
  assert.equal(plans.length, RESERVOIRS.length);

  for (const p of plans) {
    assert.ok(p.water.triangleCount >= 20, `${p.id} should emit a sculpted multi-triangle surface (got ${p.water.triangleCount})`);
    assert.ok(p.surfaceY > p.basinY, `${p.id} water surface must sit above basin floor`);
    assert.ok(p.dam.worldTopY > p.surfaceY, `${p.id} dam crest must rise above water level`);
    assert.ok(Number.isFinite(p.bounds.radius) && p.bounds.radius > 0, `${p.id} valid world bounds`);
    if (p.id === 'pashan-lake') {
      assert.ok(p.bounds.radius < 0.45, `core Pashan Lake must stay compact (got radius ${p.bounds.radius})`);
    } else {
      assert.ok(p.bounds.radius > 1.0 && p.bounds.radius < 8.5, `frontier reservoir ${p.id} radius ${p.bounds.radius}`);
    }
    assert.equal(p.water.depth.length, p.water.shore.length, `${p.id} depth attribute matches vertex count`);
    const [unx, unz] = p.dam.upstreamNormal;
    for (let i = 0; i < p.water.positions.length; i++) {
      assert.ok(Number.isFinite(p.water.positions[i]), `${p.id} water vertex ${i} must be finite`);
    }
    // Every emitted water triangle vertex must stay upstream of the dam crest plane (never leaking downstream).
    const used = new Set(p.water.indices);
    for (const idx of used) {
      const vx = p.water.positions[idx * 3];
      const vz = p.water.positions[idx * 3 + 2];
      const damDist = (vx - p.dam.localX) * unx + (vz - p.dam.localZ) * unz;
      assert.ok(damDist >= -1e-4, `${p.id} water vertex leaked downstream past dam (damDist=${damDist})`);
      assert.ok(p.water.shore[idx] >= 0 && p.water.shore[idx] <= 1, `${p.id} shore mask in [0,1]`);
    }
  }
});

test('contrast connectors: 3 Sahyadri connectors bridge Pune core to frontier reservoirs and Gateway Flyover clears ridges', () => {
  assert.equal(CONTRAST_CONNECTORS.length, 3);
  const byId = new Map(LANDMARKS.map(l => [l.id, l]));
  const ids = new Set();
  for (const c of CONTRAST_CONNECTORS) {
    assert.ok(!ids.has(c.id), `duplicate connector id ${c.id}`);
    ids.add(c.id);
    const fromLm = byId.get(c.from.landmarkId);
    const toLm = byId.get(c.to.landmarkId);
    assert.ok(fromLm && inCore(fromLm.lon, fromLm.lat), `${c.id} must start inside Pune core`);
    assert.ok(toLm && !inCore(toLm.lon, toLm.lat), `${c.id} must end in Sahyadri frontier`);
    assert.notEqual(c.from.biome, c.to.biome, `${c.id} must connect two distinct biomes`);
  }

  const ridgeField = createTerrainField({
    elevationM: (x, z) => (Math.abs(x) > 7 || Math.abs(z) > 7 ? 900 + Math.sin(x * 0.2 + z * 0.15) * 350 : 565),
    waterMask: null
  });
  const planned = planContrastConnectors(ridgeField);
  assert.equal(planned.length, 3);
  const frontierBounds = getFrontierWorldBounds();
  assert.ok(frontierBounds.minX < -20 && frontierBounds.maxX > 15 && frontierBounds.minZ < -50 && frontierBounds.maxZ > 10);

  for (const conn of planned) {
    assert.ok(conn.path.length >= 20, `${conn.id} path points`);
    assert.ok(conn.urbanMarkers.length >= 4 && conn.ghatGroves.length >= 20, `${conn.id} dual-biome accents`);
    for (const g of conn.ghatGroves) {
      assert.ok(g.radius > 0 && g.height > 0 && Number.isFinite(g.x) && Number.isFinite(g.y) && Number.isFinite(g.z));
    }
    assert.equal(conn.label.kind, 'gateway');
    assert.equal(conn.label.tier, 'far');
    assert.equal(conn.label.connectorId, conn.id);
    assert.ok(Number.isFinite(conn.gateway.x) && Number.isFinite(conn.gateway.y) && Number.isFinite(conn.gateway.z));

    const tour = planGatewayFlyover(conn.id, ridgeField);
    assert.equal(tour.connectorId, conn.id);
    assert.ok(tour.durationSec >= 10 && tour.durationSec <= 25);
    // Reduced-motion overlook must be finite and above local terrain.
    const rmPos = tour.reducedMotionView.position;
    assert.ok(rmPos.every(Number.isFinite));
    assert.ok(rmPos[1] > ridgeField.heightAt(rmPos[0], rmPos[2]) + 1.0, `${conn.id} reduced-motion shot clears ground`);

    const start = sampleGatewayFlyover(tour, 0);
    const mid = sampleGatewayFlyover(tour, 0.5);
    const end = sampleGatewayFlyover(tour, 1);
    assert.equal(start.phase, 'urban');
    assert.equal(end.phase, 'frontier');
    assert.ok(Math.hypot(end.position[0] - start.position[0], end.position[2] - start.position[2]) > 4, `${conn.id} flyover sweeps across the crossing`);
    for (const s of [start, mid, end, sampleGatewayFlyover(tour, 0.25), sampleGatewayFlyover(tour, 0.75)]) {
      assert.ok(s.position.every(Number.isFinite) && s.target.every(Number.isFinite));
      const ground = ridgeField.heightAt(s.position[0], s.position[2]);
      assert.ok(s.position[1] >= ground + 1.1, `${conn.id} camera must stay above terrain at t=${s.progress} (${s.position[1]} vs ground ${ground})`);
    }
  }

  const region = planRegionMesh({ field: ridgeField, elevationM: (x, z) => (Math.abs(x) > 7 ? 740 : 560), cell: 2.0 });
  assert.ok(region.indices.length > 0);
  for (let i = 0; i < region.colors.length; i++) {
    assert.ok(Number.isFinite(region.colors[i]) && region.colors[i] >= 0 && region.colors[i] <= 1.2);
  }
});

// ---- PR #100 review regression tests (findings #1-#12) ----
test('reservoirs: carved core Pashan Lake and its bund stay strictly above the shared water plane', () => {
  const spec = getReservoirSpec('pashan-lake');
  const carvedField = { heightAt: () => WATER_BED_Y };
  const plan = planReservoir(spec, carvedField);
  assert.ok(plan.surfaceY > WATER_LEVEL_Y + 0.01, `surfaceY ${plan.surfaceY} must sit above WATER_LEVEL_Y (${WATER_LEVEL_Y})`);
  assert.ok(plan.dam.worldTopY > plan.surfaceY, `dam crest ${plan.dam.worldTopY} must rise above water ${plan.surfaceY}`);
  assert.ok(plan.origin.y + plan.dam.localTailraceY > WATER_LEVEL_Y, 'core tailrace stays above shared water plane');
});

test('reservoirs: flood-fill starts from the submerged outlet and never floods a ridge-separated disconnected valley', () => {
  const spec = getReservoirSpec('pawna-lake');
  const origin = lonLatToWorld(spec.lon, spec.lat);
  // Valley A sits near the dam outlet (dx in [-1.2, 0.2]); a steep ridge sits at dx in [-1.9, -1.2];
  // Valley B sits behind the ridge (dx < -1.9) where some probeOffsets lie — flood-fill must NEVER enter Valley B.
  const twoValleyField = createTerrainField({
    elevationM: (wx, _wz) => {
      const dx = wx - origin.x;
      if (dx <= -1.2 && dx >= -1.9) return 760;
      return 600;
    },
    waterMask: null
  });
  const plan = planReservoir(spec, twoValleyField);
  assert.ok(plan.water.triangleCount > 0, 'outlet-connected valley must emit triangles');
  const used = new Set(plan.water.indices);
  for (const idx of used) {
    const vx = plan.water.positions[idx * 3];
    assert.ok(vx > -1.9, `disconnected valley behind ridge must not be flooded (found vx=${vx})`);
  }
});

test('contrast connectors: gateway curves interpolate each Ghat Gateway arch at t=0.5 and intro blend clears ridges', () => {
  const ridgeField = createTerrainField({
    elevationM: (x, z) => (Math.abs(x) > 7 || Math.abs(z) > 7 ? 950 : 565),
    waterMask: null
  });
  for (const conn of planContrastConnectors(ridgeField)) {
    const mid = conn.path.find(p => Math.abs(p.t - 0.5) < 1e-9);
    assert.ok(mid, `${conn.id} path must include exact t=0.5 vertex`);
    assert.ok(Math.hypot(mid.x - conn.gateway.x, mid.z - conn.gateway.z) < 1e-6, `${conn.id} curve must pass through its arch`);
  }

  // Intro blend between two low valley endpoints across a 1,350 m ridge must stay >= clearance above the ridge.
  const wallRidge = createTerrainField({
    elevationM: (x, _z) => (Math.abs(x) < 2 ? 1350 : 560),
    waterMask: null
  });
  const blended = blendGatewayIntroPose([-6, 0.8, 10], [-6, 0.3, 10], [6, 0.8, 10], [6, 0.3, 10], 0.55, wallRidge.heightAt);
  const midGround = wallRidge.heightAt(blended.position[0], blended.position[2]);
  assert.ok(blended.position[1] >= midGround + 1.15 - 1e-6, `blended intro Y ${blended.position[1]} must clear ridge ${midGround}`);
});

test('quality & region: every quality tier regionCell divides WORLD_SPAN evenly and mesh heights match field.heightAt', () => {
  for (const [tier, qCfg] of Object.entries(QUALITY)) {
    const ratio = WORLD_SPAN / qCfg.regionCell;
    assert.ok(Math.abs(ratio - Math.round(ratio)) < 1e-6, `${tier} regionCell ${qCfg.regionCell} must divide WORLD_SPAN (${WORLD_SPAN}) evenly`);
  }
  const hillyField = createTerrainField({
    elevationM: (x, z) => 600 + Math.sin(x * 0.4) * 180 + Math.cos(z * 0.35) * 140,
    waterMask: null
  });
  const region = planRegionMesh({ field: hillyField, elevationM: (x, z) => 600 + Math.sin(x * 0.4) * 180 + Math.cos(z * 0.35) * 140, cell: 0.5 });
  const cols = region.segX + 1;
  // Core hole bounds must align symmetrically to [-WORLD_SPAN/2, +WORLD_SPAN/2] with zero seam gap.
  const nW = Math.round((-WORLD_SPAN / 2 - region.x0) / region.cell);
  const nN = Math.round((-WORLD_SPAN / 2 - region.z0) / region.cell);
  const holeSpan = Math.round(WORLD_SPAN / region.cell);
  assert.ok(Math.abs((region.x0 + (nW + holeSpan) * region.cell) - WORLD_SPAN / 2) < 1e-6, 'east core seam must align exactly');
  assert.ok(Math.abs((region.z0 + (nN + holeSpan) * region.cell) - WORLD_SPAN / 2) < 1e-6, 'south core seam must align exactly');
  // Every rendered vertex Y must equal the shared field.heightAt(x, z) sampler (no mesh-only height drift).
  for (let i = 0; i < region.positions.length; i += 3) {
    const expectedY = hillyField.heightAt(region.positions[i], region.positions[i + 2]);
    assert.ok(Math.abs(region.positions[i + 1] - expectedY) < 1e-5, `vertex ${i / 3} Y drifted from shared sampler`);
  }
  assert.ok(cols > holeSpan);
});

test('shaders & water sync: GLSL smoothstep edges are ascending, terrain shades after color_fragment, and water uniforms track live atmosphere', () => {
  for (const rel of ['../fogsplit/pune/models.js', '../fogsplit/pune/world.js']) {
    const src = readFileSync(new URL(rel, import.meta.url), 'utf8');
    const matches = [...src.matchAll(/smoothstep\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,/g)];
    assert.ok(matches.length > 0, `${rel} should contain smoothstep calls`);
    for (const m of matches) {
      const a = Number(m[1]), b = Number(m[2]);
      assert.ok(a < b, `${rel} has non-ascending GLSL smoothstep(${a}, ${b}, ...)`);
    }
  }
  const worldSrc = readFileSync(new URL('../fogsplit/pune/world.js', import.meta.url), 'utf8');
  assert.match(worldSrc, /\.replace\('#include <color_fragment>'/, 'Sahyadri frontier shader must inject after #include <color_fragment>');

  const mkColor = hex => ({ hex, copy(o) { this.hex = o.hex; return this; } });
  const mkVec = (x, y, z) => ({ x, y, z, copy(o) { this.x = o.x; this.y = o.y; this.z = o.z; return this; }, normalize() { const l = Math.hypot(this.x, this.y, this.z) || 1; this.x /= l; this.y /= l; this.z /= l; return this; } });
  const reservoirMat = {
    uniforms: {
      uFogColor: { value: mkColor('#000') }, uFogDensity: { value: 0.0085 },
      uZenithColor: { value: mkColor('#000') }, uMidSkyColor: { value: mkColor('#000') }, uHorizonColor: { value: mkColor('#000') },
      uGlintColor: { value: mkColor('#000') }, uSunDir: { value: mkVec(0, 1, 0) }
    }
  };
  const spillwayMat = { uniforms: { uFogColor: { value: mkColor('#000') }, uFogDensity: { value: 0.0085 }, uSunColor: { value: mkColor('#000') } } };
  syncWaterAtmosphereUniforms([reservoirMat, spillwayMat], {
    zenith: { hex: '#050516' }, midSky: { hex: '#1b1038' }, horizon: { hex: '#c93b9b' },
    sunDir: { x: -3, y: 4, z: 0 }, sunColor: { hex: '#a78bfa' }, fogColor: { hex: '#181030' }, fogDensity: 0.0135
  });
  assert.equal(reservoirMat.uniforms.uFogColor.value.hex, '#181030');
  assert.equal(reservoirMat.uniforms.uFogDensity.value, 0.0135);
  assert.equal(reservoirMat.uniforms.uHorizonColor.value.hex, '#c93b9b');
  assert.equal(reservoirMat.uniforms.uGlintColor.value.hex, '#a78bfa');
  assert.ok(Math.abs(reservoirMat.uniforms.uSunDir.value.x - (-0.6)) < 1e-6);
  assert.equal(spillwayMat.uniforms.uFogColor.value.hex, '#181030');
  assert.equal(spillwayMat.uniforms.uFogDensity.value, 0.0135);
  assert.equal(spillwayMat.uniforms.uSunColor.value.hex, '#a78bfa');
});

// ---- PR #100 round-2 review regression tests (findings #1-#8) ----
test('credits: PUNE_CREDITS explicitly discloses artistic Sahyadri reservoirs, composite dams, Ghat gateways & connectors', () => {
  const entry = PUNE_CREDITS.find(c => c.id === 'sahyadri-reservoirs-connectors');
  assert.ok(entry, 'missing artistic disclosure entry for Sahyadri reservoirs & connectors');
  assert.equal(entry.fidelity, 'artistic');
  assert.ok(entry.url.startsWith('https://') && entry.license && entry.note);
  for (const term of ['Pawna', 'Mulshi', 'Khadakwasla', 'Manikdoh', 'Pashan', 'dam', 'Ghat Gateway', 'Contrast Connector']) {
    assert.ok(entry.covers.toLowerCase().includes(term.toLowerCase()), `credits disclosure missing "${term}"`);
  }
});

test('reservoirs & rendered sampler: zero rendered-triangle occlusion over wet basin cells at low (0.56) and medium (0.35) tiers', () => {
  const gorgeElev = (wx, wz) => {
    // Carve realistic valley troughs around Mulshi (extending east to Mulshi Dam at dx=+2.8) & Manikdoh (extending west from dx=0)
    // walled by steep surrounding gorges so coarse low/medium triangles bridge across slopes.
    const mulshi = lonLatToWorld(73.46962, 18.53123);
    const manikdoh = lonLatToWorld(73.81417, 19.23508);
    const dM = Math.hypot((wx - (mulshi.x + 1.1)) * 0.36, wz - mulshi.z);
    const dK = Math.hypot((wx - (manikdoh.x - 1.2)) * 0.4, (wz - manikdoh.z) * 1.0);
    if (dM < 2.2) return 599 + Math.max(0, dM - 0.9) * 60;
    if (dK < 2.2) return 702 + Math.max(0, dK - 0.85) * 65;
    return 780 + Math.sin(wx * 0.3) * 40;
  };
  const field = createTerrainField({ elevationM: gorgeElev, waterMask: null });
  for (const [tier, maxTris] of [['low', 45000], ['medium', 110000]]) {
    const cell = QUALITY[tier].regionCell;
    const region = planRegionMesh({ field, elevationM: gorgeElev, cell });
    const triCount = region.indices.length / 3;
    assert.ok(triCount <= maxTris, `${tier} region triangle budget exceeded: ${triCount} > ${maxTris}`);
    const renderedHeightAt = createRenderedTerrainSampler({ field, region });

    // Barycentric sanity check inside a frontier cell: height at midpoint of (a,b) equals average of ya & yb.
    const iTest = 2, jTest = 2, cols = region.segX + 1;
    const aIdx = jTest * cols + iTest, bIdx = aIdx + 1;
    const midX = region.x0 + (iTest + 0.5) * cell, midZ = region.z0 + jTest * cell;
    const expectedMidY = 0.5 * (region.positions[aIdx * 3 + 1] + region.positions[bIdx * 3 + 1]);
    assert.ok(Math.abs(renderedHeightAt(midX, midZ) - expectedMidY) < 1e-5, 'rendered sampler must match triangle plane');

    for (const id of ['mulshi-lake', 'manikdoh']) {
      const spec = getReservoirSpec(id);
      const plan = planReservoir(spec, renderedHeightAt);
      assert.ok(plan.water.triangleCount > 20, `${id} at ${tier} (${cell}) must emit water triangles`);
      const wet = plan.water.wet;
      for (let idx = 0; idx < wet.length; idx++) {
        if (!wet[idx]) continue;
        const wx = plan.origin.x + plan.water.positions[idx * 3];
        const wz = plan.origin.z + plan.water.positions[idx * 3 + 2];
        const rY = renderedHeightAt(wx, wz);
        assert.ok(rY < plan.surfaceY, `${id} at ${tier}: rendered triangle (${rY}) occluded wet cell at surfaceY (${plan.surfaceY})`);
      }
    }
  }
});

test('reservoirs: dry outlet neighborhood returns an empty basin and never jumps across a ridge to a distant submerged valley', () => {
  const spec = getReservoirSpec('pawna-lake');
  const origin = lonLatToWorld(spec.lon, spec.lat);
  // High dry ridge covering the entire outlet neighborhood (dx > -1.2), with a submerged valley far upstream (dx < -1.8).
  const dryOutletField = createTerrainField({
    elevationM: (wx, _wz) => ((wx - origin.x) > -1.5 ? 840 : 590),
    waterMask: null
  });
  const plan = planReservoir(spec, dryOutletField);
  assert.equal(plan.empty, true);
  assert.equal(plan.water.triangleCount, 0);
  assert.equal(plan.water.indices.length, 0);
  assert.equal(plan.bounds.radius, 0);
});

test('reservoirs: 1-cell dry ridge blocks shoreline collar from re-wetting a disconnected submerged valley', () => {
  const spec = getReservoirSpec('pawna-lake');
  const origin = lonLatToWorld(spec.lon, spec.lat);
  const cellStepX = (spec.searchBounds.maxX - spec.searchBounds.minX) / spec.gridRes;
  // Place a narrow ~1-cell dry ridge at dx = -1.25 separating wet Valley A (dx in [-1.15, 0.2]) from submerged Valley B (dx < -1.4).
  const ridgeCenter = -1.25;
  const ridgeHalf = cellStepX * 0.7;
  const splitField = createTerrainField({
    elevationM: (wx, _wz) => {
      const dx = wx - origin.x;
      return Math.abs(dx - ridgeCenter) <= ridgeHalf ? 720 : 600;
    },
    waterMask: null
  });
  const plan = planReservoir(spec, splitField);
  assert.ok(plan.water.triangleCount > 20, 'outlet-connected Valley A must flood');

  const { positions, depth, shore, wet, indices } = plan.water;
  // 1) Every non-wet vertex must have exact depth === 0 and shore === 1.
  for (let i = 0; i < wet.length; i++) {
    if (!wet[i]) {
      assert.equal(depth[i], 0, `non-wet vertex ${i} must have depth 0`);
      assert.equal(shore[i], 1, `non-wet vertex ${i} must have shore 1`);
    }
    // 2) Every vertex in disconnected Valley B (beyond the 1-cell ridge) must stay strictly non-wet & depth === 0.
    const vx = positions[i * 3];
    if (vx < ridgeCenter - ridgeHalf - 1e-4) {
      assert.equal(wet[i], 0, `Valley B vertex at vx=${vx} must stay non-wet`);
      assert.equal(depth[i], 0, `Valley B vertex at vx=${vx} must have depth 0`);
    }
  }
  // 3) Every emitted triangle must contain at least one wet vertex (never connecting 3 non-wet vertices or entering Valley B).
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t], b = indices[t + 1], c = indices[t + 2];
    assert.ok(wet[a] || wet[b] || wet[c], `triangle ${t / 3} connects only non-wet vertices`);
    for (const vIdx of [a, b, c]) {
      assert.ok(positions[vIdx * 3] >= ridgeCenter - ridgeHalf - cellStepX - 1e-4, `triangle touched disconnected Valley B at vx=${positions[vIdx * 3]}`);
    }
  }
});

test('region & satellite shader: planRegionMesh emits aConnectorTint attribute wired into enhanceSahyadriFrontierMaterial', () => {
  const field = createTerrainField({ elevationM: () => 620, waterMask: null });
  const region = planRegionMesh({ field, elevationM: () => 620, cell: 0.56 });
  const vertCount = region.positions.length / 3;
  assert.ok(region.connectorTint instanceof Float32Array);
  assert.equal(region.connectorTint.length, vertCount * 4);

  let tintedUrban = 0, tintedGhat = 0, untinted = 0;
  for (let i = 0; i < vertCount; i++) {
    const r = region.connectorTint[i * 4];
    const g = region.connectorTint[i * 4 + 1];
    const w = region.connectorTint[i * 4 + 3];
    assert.ok(w >= 0 && w <= 0.42 + 1e-6, `connector tint weight ${w} out of bounds`);
    if (w === 0) untinted++;
    else if (r > g) tintedUrban++;
    else tintedGhat++;
  }
  assert.ok(tintedUrban > 0 && tintedGhat > 0 && untinted > 0, `expected urban (${tintedUrban}), ghat (${tintedGhat}), and untinted (${untinted}) vertices`);

  const worldSrc = readFileSync(new URL('../fogsplit/pune/world.js', import.meta.url), 'utf8');
  assert.match(worldSrc, /setAttribute\('aConnectorTint'/, 'frontier BufferGeometry must attach aConnectorTint for both satellite and fallback materials');
  assert.match(worldSrc, /vConnectorTint\.a/, 'enhanceSahyadriFrontierMaterial must blend vConnectorTint after #include <color_fragment>');
});

// Pure Node Terrarium PNG decoder (zero deps) for baked-DEM terrain clearance verification.
function decodeBakedTerrariumPng(fileUrl) {
  const buf = readFileSync(fileUrl);
  let pos = 8, w = 0, h = 0, ct = 0;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const tag = buf.toString('ascii', pos + 4, pos + 8);
    const chunk = buf.subarray(pos + 8, pos + 8 + len);
    pos += 12 + len;
    if (tag === 'IHDR') { w = chunk.readUInt32BE(0); h = chunk.readUInt32BE(4); ct = chunk[9]; }
    else if (tag === 'IDAT') idat.push(chunk);
  }
  const raw = inflateSync(Buffer.concat(idat));
  const bpp = ct === 2 ? 3 : 4;
  const stride = w * bpp;
  const out = new Uint8Array(h * stride);
  for (let y = 0; y < h; y++) {
    const ft = raw[y * (stride + 1)];
    const rowOff = y * (stride + 1) + 1;
    const o = y * stride;
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? out[o + i - bpp] : 0;
      const b = y > 0 ? out[o - stride + i] : 0;
      const c = (y > 0 && i >= bpp) ? out[o - stride + i - bpp] : 0;
      const v = raw[rowOff + i];
      let val = v;
      if (ft === 1) val = (v + a) & 255;
      else if (ft === 2) val = (v + b) & 255;
      else if (ft === 3) val = (v + ((a + b) >> 1)) & 255;
      else if (ft === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        val = (v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255;
      }
      out[o + i] = val;
    }
  }
  const elev = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) elev[i] = decodeTerrarium(out[i * bpp], out[i * bpp + 1], out[i * bpp + 2]);
  return { w, h, elev };
}

test('contrast connectors: every chord segment clears the baked DEM rendered terrain at low (0.56) and medium (0.35) tiers', { skip: !existsSync(new URL('height-region.png', DATA_DIR)) }, async () => {
  const { createElevationSampler } = await import('../fogsplit/pune/data.js');
  const core = decodeBakedTerrariumPng(new URL('height-core.png', DATA_DIR));
  const regMap = decodeBakedTerrariumPng(new URL('height-region.png', DATA_DIR));
  const elevationM = createElevationSampler(core, regMap);
  const field = createTerrainField({ elevationM, waterMask: null });

  for (const tier of ['low', 'medium']) {
    const region = planRegionMesh({ field, elevationM, cell: QUALITY[tier].regionCell });
    const renderedHeightAt = createRenderedTerrainSampler({ field, region });
    const planned = planContrastConnectors(renderedHeightAt);
    for (const conn of planned) {
      assert.ok(conn.path.length > 29, `${conn.id} (${tier}) should adaptively refine segments over hills`);
      const mid = conn.path.find(p => Math.abs(p.t - 0.5) < 1e-9);
      assert.ok(mid && Math.hypot(mid.x - conn.gateway.x, mid.z - conn.gateway.z) < 1e-6, `${conn.id} (${tier}) keeps exact arch vertex`);
      for (let i = 0; i < conn.path.length - 1; i++) {
        const a = conn.path[i], b = conn.path[i + 1];
        for (let s = 0; s <= 16; s++) {
          const u = s / 16;
          const x = a.x + (b.x - a.x) * u;
          const z = a.z + (b.z - a.z) * u;
          const chordY = a.y + (b.y - a.y) * u;
          const groundY = renderedHeightAt(x, z);
          assert.ok(chordY > groundY + 0.008, `${conn.id} (${tier}) seg ${i} u=${u.toFixed(2)} clipped terrain: chordY=${chordY.toFixed(4)} <= groundY=${groundY.toFixed(4)}`);
        }
      }
    }
  }
});

test('dam extrusion UVGenerator maps extrusion Z -> U and height Y -> V without rotating shared masonry textures', () => {
  const length = 0.68, height = 0.18, baseY = -0.11, topY = baseY + height, minX = -0.025, footX = 0.19, crestX = 0.06;
  const uvGen = createDamWallUVGenerator({ length, height, baseY, minX, thickness: footX - minX });

  // Vertical upstream wall (constant x = minX, y varies baseY..topY, z varies 0..length)
  const upstreamVerts = [
    minX, baseY, 0,
    minX, topY, 0,
    minX, topY, length,
    minX, baseY, length
  ];
  const upUvs = uvGen.generateSideWallUV(null, upstreamVerts, 0, 1, 2, 3);
  assert.ok(Math.abs(upUvs[0].x - 0) < 1e-9 && Math.abs(upUvs[0].y - 0) < 1e-9, 'base start maps to (0, 0)');
  assert.ok(Math.abs(upUvs[1].x - 0) < 1e-9 && Math.abs(upUvs[1].y - 1) < 1e-9, 'crest start maps to (0, 1)');
  assert.ok(Math.abs(upUvs[2].x - 1) < 1e-9 && Math.abs(upUvs[2].y - 1) < 1e-9, 'crest end maps to (1, 1)');
  assert.ok(Math.abs(upUvs[3].x - 1) < 1e-9 && Math.abs(upUvs[3].y - 0) < 1e-9, 'base end maps to (1, 0)');

  // Battered downstream wall (x slopes from footX at baseY to crestX at topY, z varies 0..length)
  const downstreamVerts = [
    footX, baseY, 0,
    crestX, topY, 0,
    crestX, topY, length,
    footX, baseY, length
  ];
  const downUvs = uvGen.generateSideWallUV(null, downstreamVerts, 0, 1, 2, 3);
  assert.ok(Math.abs(downUvs[0].x - 0) < 1e-9 && Math.abs(downUvs[0].y - 0) < 1e-9);
  assert.ok(Math.abs(downUvs[1].x - 0) < 1e-9 && Math.abs(downUvs[1].y - 1) < 1e-9);
  assert.ok(Math.abs(downUvs[2].x - 1) < 1e-9 && Math.abs(downUvs[2].y - 1) < 1e-9);
  assert.ok(Math.abs(downUvs[3].x - 1) < 1e-9 && Math.abs(downUvs[3].y - 0) < 1e-9);

  // Flat horizontal crest (constant y = topY) stays non-degenerate using cross-section x for V
  const crestVerts = [
    crestX, topY, 0,
    minX, topY, 0,
    minX, topY, length,
    crestX, topY, length
  ];
  const crestUvs = uvGen.generateSideWallUV(null, crestVerts, 0, 1, 2, 3);
  assert.ok(Math.abs(crestUvs[0].x - 0) < 1e-9 && Math.abs(crestUvs[2].x - 1) < 1e-9);
  assert.ok(crestUvs[0].y > crestUvs[1].y, 'horizontal crest face has non-degenerate V spread');

  // End-cap triangle maps cross-section X -> U and height Y -> V
  const capUvs = uvGen.generateTopUV(null, [minX, baseY, 0, footX, baseY, 0, minX, topY, 0], 0, 1, 2);
  assert.ok(Math.abs(capUvs[0].x - 0) < 1e-9 && Math.abs(capUvs[0].y - 0) < 1e-9);
  assert.ok(Math.abs(capUvs[1].x - 1) < 1e-9 && Math.abs(capUvs[1].y - 0) < 1e-9);
  assert.ok(Math.abs(capUvs[2].x - 0) < 1e-9 && Math.abs(capUvs[2].y - 1) < 1e-9);

  // Compensate for shared masonry texture vertical repeat (repeat.y = 1.5) so sampled V = uv.y * repeatY spans 0..1 once
  const repeatY = 1.5;
  const compGen = createDamWallUVGenerator({ length, height, baseY, minX, thickness: footX - minX, repeatY });
  const compUp = compGen.generateSideWallUV(null, upstreamVerts, 0, 1, 2, 3);
  const compDown = compGen.generateSideWallUV(null, downstreamVerts, 0, 1, 2, 3);
  const compCap = compGen.generateTopUV(null, [minX, baseY, 0, footX, baseY, 0, minX, topY, 0], 0, 1, 2);
  assert.ok(Math.abs(compUp[0].y * repeatY - 0) < 1e-9, 'upstream base samples V=0 (waterline dampness)');
  assert.ok(Math.abs(compUp[1].y * repeatY - 1) < 1e-9, 'upstream crest samples V=1 (no 2/3 wrap-around)');
  assert.ok(Math.abs(compDown[0].y * repeatY - 0) < 1e-9, 'downstream base samples V=0');
  assert.ok(Math.abs(compDown[2].y * repeatY - 1) < 1e-9, 'downstream crest samples V=1');
  assert.ok(Math.abs(compCap[2].y * repeatY - 1) < 1e-9, 'end-cap crest samples V=1');
  assert.ok(Math.abs(compUp[2].x - 1) < 1e-9, 'horizontal U span remains 0..1 for repeat.x tiling');

  // Verify models.js wires UVGenerator with repeatY compensation without rotating or altering the shared masonry textures
  const modelsSrc = readFileSync(new URL('../fogsplit/pune/models.js', import.meta.url), 'utf8');
  assert.match(modelsSrc, /new THREE\.ExtrudeGeometry\(profile,\s*\{[\s\S]{0,280}UVGenerator:\s*createDamWallUVGenerator\([\s\S]{0,220}repeatY:\s*m\.damConcrete\.map\?\.repeat\?\.y\s*\|\|\s*1/);
  const texFn = modelsSrc.slice(modelsSrc.indexOf('function createDamMasonryTextures'), modelsSrc.indexOf('function makeMats'));
  assert.doesNotMatch(texFn, /\.rotation\s*=/, 'shared dam masonry texture must not be rotated (would break box meshes)');
  assert.match(texFn, /t\.repeat\.set\(3,\s*1\.5\)/, 'shared masonry texture repeat stays unchanged for box meshes');
});

test('Pune teardown disposes InstancedMesh GPU instance buffers alongside geometries, materials, and owned maps', () => {
  const mkRes = name => ({ name, count: 0, dispose() { this.count++; } });
  const sharedGeo = mkRes('sharedGeo');
  const sharedMat = Object.assign(mkRes('sharedMat'), {
    map: mkRes('albedo'),
    emissiveMap: mkRes('emissive'),
    alphaMap: mkRes('alpha'),
    normalMap: mkRes('externalNormal'),
    bumpMap: mkRes('bump')
  });
  const extNormal = sharedMat.normalMap;
  const secondMat = Object.assign(mkRes('secondMat'), { map: mkRes('secondMap') });

  const connectorPoles = Object.assign(mkRes('connectorPoles'), { isInstancedMesh: true, geometry: sharedGeo, material: sharedMat });
  const damLamps = Object.assign(mkRes('damLamps'), { isInstancedMesh: true, geometry: mkRes('bulbGeo'), material: [sharedMat, secondMat] });
  const plainMesh = { isMesh: true, geometry: sharedGeo, material: sharedMat, dispose() { throw new Error('non-InstancedMesh dispose should not be called'); } };

  const nodes = [connectorPoles, damLamps, plainMesh];
  const group = { traverse(fn) { for (const n of nodes) fn(n); } };

  disposeGroupResources(group, extNormal);

  assert.equal(connectorPoles.count, 1, 'connector InstancedMesh must be disposed');
  assert.equal(damLamps.count, 1, 'dam crest InstancedMesh must be disposed');
  assert.equal(sharedGeo.count, 1, 'shared geometry disposed once');
  assert.equal(damLamps.geometry.count, 1, 'instanced bulb geometry disposed once');
  assert.equal(sharedMat.count, 1, 'shared material disposed once');
  assert.equal(secondMat.count, 1, 'array material entry disposed once');
  assert.equal(sharedMat.map.count, 1);
  assert.equal(sharedMat.emissiveMap.count, 1);
  assert.equal(sharedMat.alphaMap.count, 1);
  assert.equal(sharedMat.bumpMap.count, 1);
  assert.equal(secondMat.map.count, 1);
  assert.equal(extNormal.count, 0, 'external shared normal map must not be disposed');

  const worldSrc = readFileSync(new URL('../fogsplit/pune/world.js', import.meta.url), 'utf8');
  assert.match(worldSrc, /import\s*\{\s*disposeGroupResources\s*\}\s*from\s*'\.\/dispose\.js'/);
  assert.match(worldSrc, /disposeGroupResources\(group,\s*asphaltNor\)/);
});
