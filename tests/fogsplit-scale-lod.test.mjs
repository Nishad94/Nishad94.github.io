import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  DEVICE_TIERS,
  LOD_THRESHOLDS,
  MANAGED_KINDS,
  REFERENCE_ASSET_METRICS,
  CITY_SCALE_PROFILES,
  detectDeviceProfile,
  getCityScaleProfile,
  registerCityScaleProfile,
  computeZoomScale,
  computeCarToRoadRatio,
  selectLodTier,
  selectHighDetailCars,
  createScaleLodManager
} from '../fogsplit/scale-lod.js';

// --- 1. Device Capability Tier Profiler ---

test('detectDeviceProfile: classifies desktop, Windows touch laptop, Pixel Android, iPhone Safari, iPadOS, and budget mobile accurately', () => {
  const desktop = detectDeviceProfile({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
    maxTouchPoints: 0,
    coarsePointer: false,
    deviceMemory: 16,
    hardwareConcurrency: 12,
    devicePixelRatio: 2,
    viewportWidth: 1440,
    viewportHeight: 900,
    webgl: { maxTextureSize: 16384, maxAnisotropy: 16, renderer: 'ANGLE (NVIDIA RTX 4070 Direct3D11)' },
    search: '',
    hash: ''
  });
  assert.equal(desktop.tier, 'desktop-max');
  assert.equal(desktop.isMobile, false);
  assert.equal(desktop.maxLod, 'high');
  assert.equal(desktop.maxHighDetailCars, 48);
  assert.equal(desktop.shadowMapSize, 2048);
  assert.equal(desktop.castVehicleShadows, true);
  assert.equal(desktop.lodUpdateIntervalMs, 0);
  assert.equal(desktop.effectiveDpr, 2);

  // Touch-screen Windows laptop must remain desktop-max even at short 1536x720 browser viewports
  const touchLaptop = detectDeviceProfile({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
    maxTouchPoints: 10,
    coarsePointer: false,
    deviceMemory: 16,
    hardwareConcurrency: 10,
    devicePixelRatio: 1.5,
    viewportWidth: 1536,
    viewportHeight: 720,
    search: '',
    hash: ''
  });
  assert.equal(touchLaptop.tier, 'desktop-max');
  assert.equal(touchLaptop.maxHighDetailCars, 48);
  assert.equal(touchLaptop.castVehicleShadows, true);

  // Linux / ChromeOS touch laptops with fine pointers also remain desktop-max at short heights
  for (const ua of [
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
    'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36'
  ]) {
    const p = detectDeviceProfile({
      userAgent: ua,
      maxTouchPoints: 5,
      coarsePointer: false,
      viewportWidth: 1366,
      viewportHeight: 720,
      search: '',
      hash: ''
    });
    assert.equal(p.tier, 'desktop-max', `desktop touch laptop should stay desktop-max for ${ua}`);
  }

  // Google Pixel 9 Pro (high-DPI capable Android)
  const pixel = detectDeviceProfile({
    userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 9 Pro) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
    maxTouchPoints: 5,
    coarsePointer: true,
    deviceMemory: 8,
    hardwareConcurrency: 8,
    devicePixelRatio: 2.625,
    viewportWidth: 412,
    viewportHeight: 915,
    webgl: { maxTextureSize: 8192, maxAnisotropy: 8, renderer: 'Mali-G715' },
    search: '',
    hash: ''
  });
  assert.equal(pixel.tier, 'mobile-mid');
  assert.equal(pixel.isMobile, true);
  assert.equal(pixel.isIos, false);
  assert.equal(pixel.maxLod, 'high');
  assert.equal(pixel.maxAnisotropy, 8, 'mobile-mid preserves 8x texture sharpness');
  assert.ok(pixel.maxHighDetailCars > 0 && pixel.maxHighDetailCars <= 12, 'Pixel caps close-up hero GLB cars');
  assert.equal(pixel.castVehicleShadows, false);
  assert.equal(pixel.effectiveDpr, 1.75, 'Pixel caps DPR cleanly below 2.625x native to avoid GPU fill-rate stalls');
  assert.ok(pixel.lodUpdateIntervalMs >= 100);

  // iPhone Safari (omits deviceMemory)
  const iphone = detectDeviceProfile({
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1',
    maxTouchPoints: 5,
    coarsePointer: true,
    deviceMemory: undefined,
    hardwareConcurrency: 6,
    devicePixelRatio: 3,
    viewportWidth: 390,
    viewportHeight: 844,
    webgl: { maxTextureSize: 8192, maxAnisotropy: 16 },
    search: '',
    hash: ''
  });
  assert.equal(iphone.tier, 'mobile-ios');
  assert.equal(iphone.isIos, true);
  assert.equal(iphone.maxLod, 'medium');
  assert.equal(iphone.maxAnisotropy, 8, 'iOS preserves hardware-clamped 8x texture anisotropy');
  assert.equal(iphone.maxHighDetailCars, 0, 'iOS Safari skips 18-mesh GLB car pool to stay smooth');
  assert.equal(iphone.effectiveDpr, 1.5);
  assert.ok(iphone.lodUpdateIntervalMs >= 120);

  // iPadOS Safari masquerading as Macintosh with touch points
  const ipad = detectDeviceProfile({
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Safari/605.1.15',
    maxTouchPoints: 5,
    coarsePointer: true,
    deviceMemory: undefined,
    hardwareConcurrency: 8,
    devicePixelRatio: 2,
    viewportWidth: 1024,
    viewportHeight: 768,
    search: '',
    hash: ''
  });
  assert.equal(ipad.tier, 'mobile-ios');
  assert.equal(ipad.isIos, true);

  // Low-memory / low-core mobile Android (still keeps 8x anisotropy, hardware-clamped when GPU max is lower)
  const lowAndroid = detectDeviceProfile({
    userAgent: 'Mozilla/5.0 (Linux; Android 12; Moto G) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36',
    maxTouchPoints: 5,
    coarsePointer: true,
    deviceMemory: 2,
    hardwareConcurrency: 4,
    devicePixelRatio: 2,
    viewportWidth: 360,
    viewportHeight: 780,
    webgl: { maxTextureSize: 4096, maxAnisotropy: 8 },
    search: '',
    hash: ''
  });
  assert.equal(lowAndroid.tier, 'mobile-low');
  assert.equal(lowAndroid.bloomEnabled, false);
  assert.equal(lowAndroid.shadowMapSize, 512);
  assert.equal(lowAndroid.maxLod, 'medium');
  assert.equal(lowAndroid.maxAnisotropy, 8, 'mobile-low preserves texture sharpness instead of dropping anisotropy');
  assert.equal(lowAndroid.maxHighDetailCars, 0);

  const hwClamped = detectDeviceProfile({
    userAgent: 'Mozilla/5.0 (Linux; Android 12; Moto G) Mobile Safari/537.36',
    deviceMemory: 2,
    hardwareConcurrency: 4,
    webgl: { maxAnisotropy: 4 },
    search: '',
    hash: ''
  });
  assert.equal(hwClamped.maxAnisotropy, 4, 'anisotropy still respects lower WebGL hardware cap');
});

test('detectDeviceProfile: supports deterministic ?tier= and #tier= overrides with consistent profile shape', () => {
  const forced = detectDeviceProfile({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
    devicePixelRatio: 3,
    search: '?tier=mobile-ios',
    hash: ''
  });
  assert.equal(forced.tier, 'mobile-ios');
  assert.equal(forced.effectiveDpr, 1.5);
  assert.deepEqual(forced.reasons, ['override']);
});

// --- 2. Per-City Physical Proportionality & Zoom-Adaptive Scaling ---

test('reference metrics: REFERENCE_ASSET_METRICS.car conservatively bounds the committed car_hd.glb after 0.082 normalization', () => {
  const buf = readFileSync(new URL('../sev1/assets/models/car_hd.glb', import.meta.url));
  const gltf = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString('utf8'));
  const out = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  function visit(idx, tx = 0, ty = 0, tz = 0, sx = 1, sy = 1, sz = 1) {
    const n = gltf.nodes[idx];
    const nt = n.translation || [0, 0, 0];
    const ns = n.scale || [1, 1, 1];
    const cx = tx + nt[0] * sx, cy = ty + nt[1] * sy, cz = tz + nt[2] * sz;
    const csx = sx * ns[0], csy = sy * ns[1], csz = sz * ns[2];
    if (n.mesh !== undefined) {
      for (const p of gltf.meshes[n.mesh].primitives) {
        const a = gltf.accessors[p.attributes.POSITION];
        const div = a.normalized ? (a.componentType === 5123 ? 65535 : a.componentType === 5122 ? 32767 : 1) : 1;
        for (let k = 0; k < 3; k++) {
          const c = k === 0 ? cx : k === 1 ? cy : cz;
          const sc = k === 0 ? csx : k === 1 ? csy : csz;
          const lo = c + (a.min[k] / div) * sc;
          const hi = c + (a.max[k] / div) * sc;
          out.min[k] = Math.min(out.min[k], lo, hi);
          out.max[k] = Math.max(out.max[k], lo, hi);
        }
      }
    }
    for (const ch of n.children || []) visit(ch, cx, cy, cz, csx, csy, csz);
  }
  visit(0);
  const rawW = out.max[0] - out.min[0];
  const rawH = out.max[1] - out.min[1];
  const rawL = out.max[2] - out.min[2];
  const normScale = REFERENCE_ASSET_METRICS.car.height / rawH;
  const glbNormWidth = rawW * normScale;
  const glbNormLength = rawL * normScale;

  assert.ok(REFERENCE_ASSET_METRICS.car.width >= glbNormWidth, `ref width ${REFERENCE_ASSET_METRICS.car.width} must >= normalized GLB width ${glbNormWidth.toFixed(6)}`);
  assert.ok(REFERENCE_ASSET_METRICS.car.width <= glbNormWidth + 0.002, `ref width should stay tight to normalized GLB width ${glbNormWidth.toFixed(6)}`);
  assert.ok(REFERENCE_ASSET_METRICS.car.length >= glbNormLength, `ref length ${REFERENCE_ASSET_METRICS.car.length} must >= normalized GLB length ${glbNormLength.toFixed(6)}`);
  assert.ok(REFERENCE_ASSET_METRICS.car.length >= 0.287, 'ref length conservatively bounds medium instanced sedan LOD');
});

test('proportionality: Pune cars fit inside a single road lane and stay proportional to buildings when zoomed in', () => {
  const puneClose = computeCarToRoadRatio('pune', 2.4);
  const puneMid = computeCarToRoadRatio('pune', 9.0);
  const puneFar = computeCarToRoadRatio('pune', 20.0);

  // Close zoom (e.g. Pune Junction): car fits inside one lane (~50% of road width) and is comparable to building footprint
  assert.ok(puneClose.widthToRoadRatio <= 0.65, `Pune close car/road ratio too wide: ${puneClose.widthToRoadRatio}`);
  assert.ok(puneClose.widthToRoadRatio >= 0.30, `Pune close car/road ratio too microscopic: ${puneClose.widthToRoadRatio}`);
  assert.ok(puneClose.lengthToBuildingRatio <= 1.4, `Pune close car too long vs buildings: ${puneClose.lengthToBuildingRatio}`);

  // Mid zoom remains narrower than arterial road
  assert.ok(puneMid.widthToRoadRatio < 1.0, `Pune mid-zoom car wider than road: ${puneMid.widthToRoadRatio}`);

  // Smooth monotonic growth for far aerial overview readability, strictly capped
  assert.ok(puneClose.scale < puneMid.scale && puneMid.scale < puneFar.scale);
  assert.ok(puneFar.scale <= 0.50, `Pune aerial car scale must stay capped (got ${puneFar.scale})`);
  assert.equal(computeZoomScale('pune', 'car', 40), computeZoomScale('pune', 'car', 20), 'far scale clamps cleanly');
});

test('proportionality: SF, NYC, and Stadium calibrate to their own roads and Pune is dramatically smaller up close', () => {
  const puneClose = computeCarToRoadRatio('pune', 2.4);
  const sfClose = computeCarToRoadRatio('sf', 2.4);
  const nycClose = computeCarToRoadRatio('nyc', 2.4);
  const stadiumClose = computeCarToRoadRatio('stadium', 2.4);

  for (const r of [sfClose, nycClose, stadiumClose]) {
    assert.ok(r.widthToRoadRatio > 0.2 && r.widthToRoadRatio <= 0.65, `${r.mapId} close width/road ${r.widthToRoadRatio}`);
  }
  // Pune spans 19 km vs SF ~2.8 km across the same 14 world units, so Pune close cars must be < 30% of SF close cars
  assert.ok(puneClose.scale < sfClose.scale * 0.3, `Pune (${puneClose.scale}) vs SF (${sfClose.scale})`);
  assert.ok(computeZoomScale('sf', 'car', 20) >= 1.0, 'SF aerial overview preserves classic readability');
  assert.ok(computeZoomScale('nyc', 'car', 20) >= 1.0, 'NYC aerial overview preserves classic readability');
});

test('shared objects & extensibility: riders, rings, beams, lamps, trees, trains, and custom registered cities scale smoothly', () => {
  for (const mapId of Object.keys(CITY_SCALE_PROFILES)) {
    for (const kind of MANAGED_KINDS) {
      const sClose = computeZoomScale(mapId, kind, 1.5);
      const sMid = computeZoomScale(mapId, kind, 10.0);
      const sFar = computeZoomScale(mapId, kind, 24.0);
      assert.ok(Number.isFinite(sClose) && sClose > 0, `${mapId}.${kind} close`);
      assert.ok(sClose <= sMid && sMid <= sFar, `${mapId}.${kind} monotonic (${sClose} <= ${sMid} <= ${sFar})`);
    }
  }
  // Invalid distance inputs never produce NaN
  assert.ok(Number.isFinite(computeZoomScale('pune', 'car', NaN)));
  assert.ok(Number.isFinite(computeZoomScale('pune', 'car', -10)));

  // Future city registration requires zero engine changes
  registerCityScaleProfile('mumbai-test', {
    coreSpanMeters: 22000,
    typicalRoadWidth: 0.028,
    typicalBuildingWidth: 0.032,
    evolutionBaseScale: 0.24,
    scales: {
      car: { close: 0.12, far: 0.42, closeDist: 2.4, farDist: 20.0 }
    }
  });
  assert.equal(getCityScaleProfile('mumbai-test').id, 'mumbai-test');
  const mumbaiClose = computeCarToRoadRatio('mumbai-test', 2.0);
  assert.ok(mumbaiClose.widthToRoadRatio <= 0.60, `custom city ratio ${mumbaiClose.widthToRoadRatio}`);
});

// --- 3. Hysteresis-Guarded LOD Tier Selection ---

test('selectLodTier: desktop switches high/medium/low cleanly and hysteresis prevents boundary thrashing', () => {
  const desktop = DEVICE_TIERS['desktop-max'];
  const { highMaxDist, mediumMaxDist } = LOD_THRESHOLDS.car;

  assert.equal(selectLodTier({ kind: 'car', camDist: 2.5, deviceProfile: desktop }), 'high');
  assert.equal(selectLodTier({ kind: 'car', camDist: 10.0, deviceProfile: desktop }), 'medium');
  assert.equal(selectLodTier({ kind: 'car', camDist: 20.0, deviceProfile: desktop }), 'low');

  // Oscillating around highMaxDist within ±8% deadband (desktop hysteresis = 10%) must NOT thrash
  let lod = 'high';
  let flips = 0;
  for (let i = 0; i < 40; i++) {
    const jitterDist = highMaxDist * (i % 2 === 0 ? 1.07 : 0.93);
    const next = selectLodTier({ kind: 'car', camDist: jitterDist, currentLod: lod, deviceProfile: desktop });
    if (next !== lod) { flips++; lod = next; }
  }
  assert.equal(flips, 0, 'oscillation inside high/medium hysteresis deadband must cause 0 flips');

  // Crossing beyond highMaxDist * (1 + h) downgrades cleanly to medium
  assert.equal(selectLodTier({ kind: 'car', camDist: highMaxDist * 1.15, currentLod: 'high', deviceProfile: desktop }), 'medium');
  // Returning inside deadband stays medium until below highMaxDist * (1 - h)
  assert.equal(selectLodTier({ kind: 'car', camDist: highMaxDist * 0.95, currentLod: 'medium', deviceProfile: desktop }), 'medium');
  assert.equal(selectLodTier({ kind: 'car', camDist: highMaxDist * 0.85, currentLod: 'medium', deviceProfile: desktop }), 'high');

  // Medium <-> low boundary hysteresis
  assert.equal(selectLodTier({ kind: 'car', camDist: mediumMaxDist * 1.05, currentLod: 'medium', deviceProfile: desktop }), 'medium');
  assert.equal(selectLodTier({ kind: 'car', camDist: mediumMaxDist * 1.15, currentLod: 'medium', deviceProfile: desktop }), 'low');
  assert.equal(selectLodTier({ kind: 'car', camDist: mediumMaxDist * 0.95, currentLod: 'low', deviceProfile: desktop }), 'low');
  assert.equal(selectLodTier({ kind: 'car', camDist: mediumMaxDist * 0.85, currentLod: 'low', deviceProfile: desktop }), 'medium');
});

test('selectLodTier: iOS and low-end mobile never exceed maxLod medium even at street-level zoom', () => {
  for (const tierName of ['mobile-ios', 'mobile-low']) {
    const prof = DEVICE_TIERS[tierName];
    assert.equal(selectLodTier({ kind: 'car', camDist: 0.5, deviceProfile: prof }), 'medium', `${tierName} clamps close car LOD`);
    assert.equal(selectLodTier({ kind: 'lamp', camDist: 1.0, deviceProfile: prof }), 'medium', `${tierName} clamps close lamp LOD`);
    assert.equal(selectLodTier({ kind: 'car', camDist: 20.0, deviceProfile: prof }), 'low', `${tierName} drops to low far out`);
  }
});

// --- 4. Zero-Allocation Manager, Throttling, and Nearest-N Hero Selection ---

test('createScaleLodManager: throttles mobile LOD swaps, notifies adapters only on transitions, and updates scales in-place', () => {
  const ios = DEVICE_TIERS['mobile-ios'];
  const mgr = createScaleLodManager({ deviceProfile: ios, mapId: 'pune', maxCars: 48 });

  const carEvents = [];
  const cafeEvents = [];
  mgr.register('cars', 'car', { onLodChange: (next, prev) => carEvents.push([prev, next]) });
  mgr.register('cafes', 'cafe', { onLodChange: (next, prev) => cafeEvents.push([prev, next]) });

  // Initial registration fires once with current state
  assert.equal(carEvents.length, 1);
  assert.equal(cafeEvents.length, 1);

  // Start far out -> force initializes at low
  mgr.update(22, 1000, true);
  assert.equal(mgr.getLod('car'), 'low');
  assert.equal(mgr.getLod('cafe'), 'low');
  const transitionsBefore = mgr.getLodTransitions();

  // Rapid pinch-zoom frame only 30ms later (< 140ms iOS throttle): scale adapts immediately, LOD swap defers cleanly!
  mgr.update(2.2, 1030);
  assert.ok(mgr.getScale('car') < 0.16, 'scale responds smoothly every frame without waiting for LOD throttle');
  assert.equal(mgr.getLod('car'), 'low', 'LOD swap throttled within lodUpdateIntervalMs window');
  assert.equal(mgr.getLodTransitions(), transitionsBefore);

  // Once interval elapses (1000 + 160ms), LOD upgrades cleanly to iOS maxLod ('medium')
  mgr.update(2.2, 1160);
  assert.equal(mgr.getLod('car'), 'medium');
  assert.equal(mgr.getLod('cafe'), 'medium');
  const eventsAfterUpgrade = carEvents.length;

  // 200 steady close-up frames must trigger ZERO extra LOD callbacks
  for (let f = 1; f <= 200; f++) {
    mgr.update(2.2 + (f % 2) * 0.05, 1160 + f * 16);
  }
  assert.equal(carEvents.length, eventsAfterUpgrade, 'zero redundant adapter callbacks during steady frames');

  // Evolution scales are city-calibrated AND follow the live zoom curve
  const puneEvoClose = mgr.getEvolutionScale('park', 1);
  assert.ok(puneEvoClose < 0.25, `Pune close park evolution scale should stay compact (got ${puneEvoClose})`);
  assert.equal(mgr.getEvolutionBaseScale('park', 1), 0.22);
  assert.equal(mgr.getEvolutionZoomMultiplier(), 1.0);

  mgr.update(20, 6000, true);
  const puneEvoFar = mgr.getEvolutionScale('park', 1);
  assert.ok(puneEvoFar > puneEvoClose * 1.4, `Pune aerial evolution scale should grow smoothly (${puneEvoClose} -> ${puneEvoFar})`);

  mgr.setMap('sf', 20, 7000);
  assert.equal(mgr.getEvolutionScale('park', 1), 1.0, 'SF aerial park evolution prop reaches 1.0 scale');
  mgr.update(2.5, 7200, true);
  assert.ok(mgr.getEvolutionScale('park', 1) < 1.0, 'SF close park evolution prop tightens smoothly');
});

test('ground clearance: NYC patience rings and riders clear raised granite sidewalk slabs (y=0.2375 over y=0.18 terrain)', () => {
  const nyc = getCityScaleProfile('nyc');
  const pune = getCityScaleProfile('pune');
  const nycTerrainY = 0.18;
  const nycSidewalkTopY = 0.21 + 0.055 / 2; // 0.2375

  assert.ok(nyc.ringGroundClearance >= 0.06, `NYC ringGroundClearance too low: ${nyc.ringGroundClearance}`);
  assert.ok(nycTerrainY + nyc.ringGroundClearance > nycSidewalkTopY, 'NYC patience rings must sit above sidewalk slabs');
  assert.ok(nycTerrainY + nyc.riderGroundClearance >= nycSidewalkTopY, 'NYC riders must stand on top of sidewalk slabs');
  assert.ok(pune.ringGroundClearance < 0.02, 'Pune rings hug flat/carved OSM road terrain closely');
});

test('selectHighDetailCars: picks nearest N cars to camera target in-place using pre-allocated buffers', () => {
  const drivers = [];
  for (let i = 0; i < 20; i++) {
    // Spread drivers across grid 0..1024; index 10 sits right at centre (512, 512) -> world (0, 0)
    drivers.push({ id: i, x: 512 + (i - 10) * 40, y: 512 });
  }
  const flags = new Uint8Array(20);
  const distScratch = new Float32Array(20);
  const idxScratch = new Uint8Array(20);

  const chosen = selectHighDetailCars(drivers, 20, 0, 0, 5, 1024, 14, flags, distScratch, idxScratch);
  assert.equal(chosen, 5);
  const picked = [];
  for (let i = 0; i < 20; i++) if (flags[i] === 1) picked.push(i);
  assert.deepEqual(picked, [8, 9, 10, 11, 12], 'must pick exact 5 drivers closest to focus');

  // Manager reuses the exact same typed array instance across calls (zero allocation)
  const pixelMgr = createScaleLodManager({ deviceProfile: DEVICE_TIERS['mobile-mid'], mapId: 'pune', maxCars: 32 });
  pixelMgr.update(2.2, 0, true);
  const bufRef = pixelMgr.highDetailFlags;
  const n1 = pixelMgr.computeHighDetailCars(drivers, 20, 0, 0, 1024, 14);
  const n2 = pixelMgr.computeHighDetailCars(drivers, 20, 2, 0, 1024, 14);
  assert.equal(pixelMgr.highDetailFlags, bufRef, 'typed array buffer must be reused in-place');
  assert.equal(n1, DEVICE_TIERS['mobile-mid'].maxHighDetailCars);
  assert.equal(n2, DEVICE_TIERS['mobile-mid'].maxHighDetailCars);

  // iOS manager selects 0 GLB cars even at close zoom
  const iosMgr = createScaleLodManager({ deviceProfile: DEVICE_TIERS['mobile-ios'], mapId: 'pune', maxCars: 32 });
  iosMgr.update(2.2, 0, true);
  assert.equal(iosMgr.computeHighDetailCars(drivers, 20, 0, 0, 1024, 14), 0);
});
