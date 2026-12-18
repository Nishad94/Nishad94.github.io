// FOGSPLIT — Reusable Device-Tier & Zoom-Adaptive Scale/LOD Engine
// Pure ES module (zero Three.js or DOM hard dependencies) shared across Pune, SF, NYC, Stadium, and future cities.
// Eliminates per-city scaling hacks by calibrating every city's physical meters-per-world-unit descriptor once,
// smoothly adapting object scales with camera distance, and switching pre-allocated LOD tiers with hysteresis + mobile throttling.

export const LOD_LEVELS = Object.freeze(['low', 'medium', 'high']);
export const LOD_RANK = Object.freeze({ low: 0, medium: 1, high: 2 });

export const MANAGED_KINDS = Object.freeze([
  'car',
  'carRing',
  'rider',
  'riderRing',
  'beam',
  'lamp',
  'tree',
  'cafe',
  'pedestrian',
  'train',
  'evolution'
]);

// Reference natural dimensions (in world units) of the shared base assets normalized in fogsplit/world.js.
// Used both for calibration and deterministic proportionality checks (e.g., car width vs city road width).
// car: conservative envelope across all 3 LODs — car_hd.glb (0.118555w x 0.271578l x 0.082h normalized incl. wheels)
//      and medium/low instanced sedans (up to 0.118w x 0.287l x 0.081h).
export const REFERENCE_ASSET_METRICS = Object.freeze({
  car: Object.freeze({ height: 0.082, width: 0.1186, length: 0.287 }),
  carRing: Object.freeze({ outerDiameter: 0.31 }),
  rider: Object.freeze({ height: 0.37 }),
  riderRing: Object.freeze({ outerDiameter: 0.66 }),
  beam: Object.freeze({ width: 0.095, height: 0.045 }),
  lamp: Object.freeze({ height: 0.34 }),
  cafe: Object.freeze({ height: 0.14 }),
  pedestrian: Object.freeze({ height: 0.12 }),
  train: Object.freeze({ length: 0.09, width: 0.022, height: 0.018 })
});

// Device capability presets: Desktop gets maximum fidelity; Pixel/Android high-DPI gets balanced close-up hero detail;
// iOS Safari and low-memory mobile stay silky-smooth by capping DPR (~1.5x), shadow resolution, LOD swap rate, and GLB draw calls.
export const DEVICE_TIERS = Object.freeze({
  'desktop-max': Object.freeze({
    tier: 'desktop-max',
    isMobile: false,
    isIos: false,
    dprCap: 2.5,
    maxAnisotropy: 8,
    shadowMapSize: 2048,
    maxLod: 'high',
    maxHighDetailCars: 48,
    castVehicleShadows: true,
    castPropShadows: true,
    lodUpdateIntervalMs: 0,
    hysteresisRatio: 0.10,
    bloomEnabled: true,
    bloomScale: 1.0,
    propDensity: 1.0,
    lodDistanceMultiplier: 1.0
  }),
  'mobile-mid': Object.freeze({
    tier: 'mobile-mid',
    isMobile: true,
    isIos: false,
    dprCap: 1.75,
    maxAnisotropy: 8,
    shadowMapSize: 1024,
    maxLod: 'high',
    maxHighDetailCars: 10,
    castVehicleShadows: false,
    castPropShadows: false,
    lodUpdateIntervalMs: 110,
    hysteresisRatio: 0.14,
    bloomEnabled: true,
    bloomScale: 0.6,
    propDensity: 0.8,
    lodDistanceMultiplier: 0.82
  }),
  'mobile-ios': Object.freeze({
    tier: 'mobile-ios',
    isMobile: true,
    isIos: true,
    dprCap: 1.5,
    maxAnisotropy: 8,
    shadowMapSize: 1024,
    maxLod: 'medium',
    maxHighDetailCars: 0,
    castVehicleShadows: false,
    castPropShadows: false,
    lodUpdateIntervalMs: 140,
    hysteresisRatio: 0.16,
    bloomEnabled: true,
    bloomScale: 0.5,
    propDensity: 0.65,
    lodDistanceMultiplier: 0.72
  }),
  'mobile-low': Object.freeze({
    tier: 'mobile-low',
    isMobile: true,
    isIos: false,
    dprCap: 1.5,
    maxAnisotropy: 8,
    shadowMapSize: 512,
    maxLod: 'medium',
    maxHighDetailCars: 0,
    castVehicleShadows: false,
    castPropShadows: false,
    lodUpdateIntervalMs: 180,
    hysteresisRatio: 0.18,
    bloomEnabled: false,
    bloomScale: 0.4,
    propDensity: 0.5,
    lodDistanceMultiplier: 0.60
  })
});

// Camera distance thresholds (world units) for LOD transitions before device lodDistanceMultiplier is applied.
// Close (< highMaxDist) => 'high', mid (< mediumMaxDist) => 'medium', far (>= mediumMaxDist) => 'low'.
export const LOD_THRESHOLDS = Object.freeze({
  car: Object.freeze({ highMaxDist: 6.2, mediumMaxDist: 14.5 }),
  carRing: Object.freeze({ highMaxDist: 6.2, mediumMaxDist: 14.5 }),
  rider: Object.freeze({ highMaxDist: 7.5, mediumMaxDist: 16.0 }),
  riderRing: Object.freeze({ highMaxDist: 7.5, mediumMaxDist: 16.0 }),
  beam: Object.freeze({ highMaxDist: 8.0, mediumMaxDist: 18.0 }),
  lamp: Object.freeze({ highMaxDist: 7.0, mediumMaxDist: 15.0 }),
  tree: Object.freeze({ highMaxDist: 9.5, mediumMaxDist: 18.5 }),
  cafe: Object.freeze({ highMaxDist: 6.5, mediumMaxDist: 12.5 }),
  pedestrian: Object.freeze({ highMaxDist: 7.0, mediumMaxDist: 14.0 }),
  train: Object.freeze({ highMaxDist: 8.5, mediumMaxDist: 18.0 }),
  evolution: Object.freeze({ highMaxDist: 9.0, mediumMaxDist: 20.0 })
});

function freezeScaleEntry(close, far, closeDist, farDist) {
  return Object.freeze({ close, far, closeDist, farDist });
}

// Declarative per-city physical scale profiles.
// Adding a new city only requires registering a profile here (or calling registerCityScaleProfile).
const BUILTIN_CITY_PROFILES = {
  pune: Object.freeze({
    id: 'pune',
    worldSpan: 14,
    coreSpanMeters: 19000,
    typicalRoadWidth: 0.032,       // primary ~0.0355, secondary ~0.0273, metro viaduct ~0.028
    typicalBuildingWidth: 0.035,   // subdivided OSM massing blocks ~0.025–0.05
    hasNativeCrowd: true,          // Pune provides its own GPU-instanced street crowd (pune/people.js)
    ringGroundClearance: 0.004,
    riderGroundClearance: 0.0,
    beamElevation: 0.16,
    rayElevation: 0.11,
    batchArcHeight: 0.28,
    evolutionBaseScale: 0.26,
    evolutionKindMultipliers: Object.freeze({
      supertall: 0.24,
      park: 0.22,
      'cafe-district': 0.25,
      'ferris-wheel': 0.25,
      blimp: 0.34,
      chopper: 0.32,
      yacht: 0.36,
      'neon-arch': 0.24
    }),
    scales: Object.freeze({
      car:        freezeScaleEntry(0.14, 0.46, 2.5, 20.0),
      carRing:    freezeScaleEntry(0.14, 0.56, 2.5, 20.0),
      rider:      freezeScaleEntry(0.065, 0.24, 2.5, 20.0),
      riderRing:  freezeScaleEntry(0.10, 0.38, 2.5, 20.0),
      beam:       freezeScaleEntry(0.20, 0.58, 2.5, 20.0),
      lamp:       freezeScaleEntry(0.15, 0.24, 2.5, 18.0),
      tree:       freezeScaleEntry(0.18, 0.26, 2.5, 18.0),
      cafe:       freezeScaleEntry(0.16, 0.24, 2.5, 16.0),
      pedestrian: freezeScaleEntry(0.14, 0.22, 2.5, 16.0),
      train:      freezeScaleEntry(1.00, 1.75, 3.0, 20.0),
      evolution:  freezeScaleEntry(0.26, 0.42, 3.0, 20.0)
    })
  }),
  sf: Object.freeze({
    id: 'sf',
    worldSpan: 14,
    coreSpanMeters: 2800,
    typicalRoadWidth: 0.155,       // SF street grid ~0.137, Market St ~0.30, Embarcadero ~0.27
    typicalBuildingWidth: 0.28,
    hasNativeCrowd: false,
    ringGroundClearance: 0.04,
    riderGroundClearance: 0.0,
    beamElevation: 0.48,
    rayElevation: 0.30,
    batchArcHeight: 0.75,
    evolutionBaseScale: 1.0,
    evolutionKindMultipliers: Object.freeze({}),
    scales: Object.freeze({
      car:        freezeScaleEntry(0.62, 1.05, 2.8, 20.0),
      carRing:    freezeScaleEntry(0.65, 1.08, 2.8, 20.0),
      rider:      freezeScaleEntry(0.68, 1.08, 2.8, 20.0),
      riderRing:  freezeScaleEntry(0.65, 1.05, 2.8, 20.0),
      beam:       freezeScaleEntry(0.72, 1.05, 2.8, 20.0),
      lamp:       freezeScaleEntry(0.92, 1.05, 2.8, 20.0),
      tree:       freezeScaleEntry(0.95, 1.05, 2.8, 20.0),
      cafe:       freezeScaleEntry(0.92, 1.02, 2.8, 16.0),
      pedestrian: freezeScaleEntry(0.85, 1.10, 2.8, 18.0),
      train:      freezeScaleEntry(1.00, 1.15, 3.0, 20.0),
      evolution:  freezeScaleEntry(0.90, 1.00, 3.0, 20.0)
    })
  }),
  nyc: Object.freeze({
    id: 'nyc',
    worldSpan: 14,
    coreSpanMeters: 2400,
    typicalRoadWidth: 0.30,        // Manhattan avenue gap ~0.34
    typicalBuildingWidth: 0.55,
    hasNativeCrowd: false,
    ringGroundClearance: 0.062,    // NYC terrain is y=0.18 while raised granite sidewalk slabs reach y=0.2375
    riderGroundClearance: 0.058,
    beamElevation: 0.48,
    rayElevation: 0.30,
    batchArcHeight: 0.75,
    evolutionBaseScale: 1.0,
    evolutionKindMultipliers: Object.freeze({}),
    scales: Object.freeze({
      car:        freezeScaleEntry(0.82, 1.08, 2.8, 20.0),
      carRing:    freezeScaleEntry(0.82, 1.08, 2.8, 20.0),
      rider:      freezeScaleEntry(0.80, 1.10, 2.8, 20.0),
      riderRing:  freezeScaleEntry(0.75, 1.08, 2.8, 20.0),
      beam:       freezeScaleEntry(0.82, 1.08, 2.8, 20.0),
      lamp:       freezeScaleEntry(0.95, 1.06, 2.8, 20.0),
      tree:       freezeScaleEntry(0.96, 1.06, 2.8, 20.0),
      cafe:       freezeScaleEntry(0.94, 1.04, 2.8, 16.0),
      pedestrian: freezeScaleEntry(0.90, 1.10, 2.8, 18.0),
      train:      freezeScaleEntry(1.00, 1.15, 3.0, 20.0),
      evolution:  freezeScaleEntry(0.92, 1.00, 3.0, 20.0)
    })
  }),
  stadium: Object.freeze({
    id: 'stadium',
    worldSpan: 14,
    coreSpanMeters: 2600,
    typicalRoadWidth: 0.19,
    typicalBuildingWidth: 0.32,
    hasNativeCrowd: false,
    ringGroundClearance: 0.04,
    riderGroundClearance: 0.0,
    beamElevation: 0.48,
    rayElevation: 0.30,
    batchArcHeight: 0.75,
    evolutionBaseScale: 1.0,
    evolutionKindMultipliers: Object.freeze({}),
    scales: Object.freeze({
      car:        freezeScaleEntry(0.72, 1.05, 2.8, 20.0),
      carRing:    freezeScaleEntry(0.72, 1.05, 2.8, 20.0),
      rider:      freezeScaleEntry(0.75, 1.10, 2.8, 20.0),
      riderRing:  freezeScaleEntry(0.68, 1.05, 2.8, 20.0),
      beam:       freezeScaleEntry(0.78, 1.05, 2.8, 20.0),
      lamp:       freezeScaleEntry(0.94, 1.05, 2.8, 20.0),
      tree:       freezeScaleEntry(0.95, 1.05, 2.8, 20.0),
      cafe:       freezeScaleEntry(0.92, 1.02, 2.8, 16.0),
      pedestrian: freezeScaleEntry(0.88, 1.10, 2.8, 18.0),
      train:      freezeScaleEntry(1.00, 1.15, 3.0, 20.0),
      evolution:  freezeScaleEntry(0.90, 1.00, 3.0, 20.0)
    })
  })
};

const cityProfileRegistry = new Map(Object.entries(BUILTIN_CITY_PROFILES));

export const CITY_SCALE_PROFILES = Object.freeze({ ...BUILTIN_CITY_PROFILES });

export function getCityScaleProfile(mapId) {
  return cityProfileRegistry.get(mapId) || BUILTIN_CITY_PROFILES.sf;
}

// Allows future cities to plug into the base scale/LOD engine without modifying world.js.
export function registerCityScaleProfile(mapId, profile) {
  if (!mapId || typeof mapId !== 'string') throw new TypeError('mapId must be a non-empty string');
  if (!profile || typeof profile !== 'object') throw new TypeError('profile must be an object');
  const base = BUILTIN_CITY_PROFILES.sf;
  const mergedScales = { ...base.scales };
  if (profile.scales && typeof profile.scales === 'object') {
    for (const [k, v] of Object.entries(profile.scales)) {
      if (v && typeof v.close === 'number' && typeof v.far === 'number') {
        mergedScales[k] = freezeScaleEntry(
          v.close,
          v.far,
          typeof v.closeDist === 'number' ? v.closeDist : 2.6,
          typeof v.farDist === 'number' ? v.farDist : 20.0
        );
      }
    }
  }
  const normalized = Object.freeze({
    ...base,
    ...profile,
    id: mapId,
    evolutionKindMultipliers: Object.freeze({ ...(profile.evolutionKindMultipliers || {}) }),
    scales: Object.freeze(mergedScales)
  });
  cityProfileRegistry.set(mapId, normalized);
  return normalized;
}

const SOFTWARE_GL_RE = /SwiftShader|llvmpipe|Software Rasterizer|Microsoft Basic Render/i;
const IOS_UA_RE = /\b(iPhone|iPad|iPod)\b/i;
const MOBILE_UA_RE = /\b(Android|Mobile|Pixel|Silk|webOS|BlackBerry|IEMobile|Opera Mini)\b/i;
const DESKTOP_UA_RE = /\b(Windows NT|Macintosh|X11|CrOS|Linux x86_64|Linux aarch64)\b/i;
const TIER_OVERRIDE_RE = /[?&#]tier=(desktop-max|mobile-mid|mobile-ios|mobile-low)\b/i;

/**
 * Classifies the user's device into a deterministic capability tier so desktop gets maximum fidelity
 * while iOS Safari and Pixel / Android mobile devices stay smooth and non-choppy.
 * Pure function when explicit signals are passed in `env`.
 */
export function detectDeviceProfile(env = {}) {
  const nav = env.navigator !== undefined ? env.navigator : globalThis.navigator;
  const win = env.window !== undefined ? env.window : globalThis.window;
  const loc = env.location !== undefined ? env.location : globalThis.location;
  const mm = env.matchMedia !== undefined ? env.matchMedia : globalThis.matchMedia;

  const devicePixelRatio = Number(env.devicePixelRatio !== undefined ? env.devicePixelRatio : (win?.devicePixelRatio || 1)) || 1;
  const webgl = env.webgl || null;
  const maxTextureSize = Number(webgl?.maxTextureSize || 0);
  const maxAnisotropyCap = Number(webgl?.maxAnisotropy || 0);
  const glRenderer = String(webgl?.renderer || '');

  const search = env.search !== undefined ? env.search : (loc?.search || '');
  const hash = env.hash !== undefined ? env.hash : (loc?.hash || '');
  const override = TIER_OVERRIDE_RE.exec(`${search}${hash}`);
  if (override) {
    const preset = DEVICE_TIERS[override[1].toLowerCase()];
    if (preset) {
      return Object.freeze({
        ...preset,
        platform: String(env.platform !== undefined ? env.platform : (nav?.platform || '')),
        devicePixelRatio,
        effectiveDpr: Math.min(Math.max(1, devicePixelRatio), preset.dprCap),
        maxAnisotropy: maxAnisotropyCap > 0 ? Math.min(preset.maxAnisotropy, maxAnisotropyCap) : preset.maxAnisotropy,
        reasons: Object.freeze(['override'])
      });
    }
  }

  const userAgent = String(env.userAgent !== undefined ? env.userAgent : (nav?.userAgent || ''));
  const platform = String(env.platform !== undefined ? env.platform : (nav?.platform || ''));
  const maxTouchPoints = Number(env.maxTouchPoints !== undefined ? env.maxTouchPoints : (nav?.maxTouchPoints ?? 0)) || 0;
  const coarsePointer = Boolean(
    env.coarsePointer !== undefined
      ? env.coarsePointer
      : (typeof mm === 'function' && mm('(pointer: coarse)')?.matches)
  );
  const rawMem = env.deviceMemory !== undefined ? env.deviceMemory : nav?.deviceMemory;
  const deviceMemory = typeof rawMem === 'number' && Number.isFinite(rawMem) && rawMem > 0 ? rawMem : null;
  const rawCores = env.hardwareConcurrency !== undefined ? env.hardwareConcurrency : nav?.hardwareConcurrency;
  const hardwareConcurrency = typeof rawCores === 'number' && Number.isFinite(rawCores) && rawCores > 0 ? rawCores : 4;
  const viewportWidth = Number(env.viewportWidth !== undefined ? env.viewportWidth : (win?.innerWidth || 1280)) || 1280;
  const viewportHeight = Number(env.viewportHeight !== undefined ? env.viewportHeight : (win?.innerHeight || 720)) || 720;

  const isExplicitIos = IOS_UA_RE.test(userAgent);
  const isIpadOs = !isExplicitIos && /Macintosh/i.test(userAgent) && maxTouchPoints > 1;
  const isIos = isExplicitIos || isIpadOs;

  // Touch-enabled Windows/macOS/Linux/ChromeOS laptops with fine pointers remain desktop-max even in short viewports (e.g. 1536x720).
  const isMobileUa = MOBILE_UA_RE.test(userAgent);
  const isDesktopUa = !isIos && !isMobileUa && DESKTOP_UA_RE.test(userAgent);
  const isCompactViewport = Math.min(viewportWidth, viewportHeight) < 760 && (coarsePointer || isMobileUa || (!isDesktopUa && maxTouchPoints > 0));
  const isNarrowWithoutPointer = viewportWidth < 760 && !isDesktopUa;
  const isMobile = isIos || isMobileUa || isCompactViewport || (coarsePointer && viewportWidth < 1024) || isNarrowWithoutPointer;

  const reasons = [];
  let base;

  if (isIos) {
    reasons.push(isIpadOs ? 'ipados-touch' : 'ios-ua');
    // iPads with large screens can still show a tiny capped set of close-up hero GLB cars if needed,
    // while iPhones stay pure batched instanced medium LOD to keep WebKit memory & draw calls minimal.
    base = DEVICE_TIERS['mobile-ios'];
  } else if (isMobile) {
    const lowMem = deviceMemory !== null && deviceMemory <= 3;
    const lowCores = hardwareConcurrency <= 4;
    const lowTex = maxTextureSize > 0 && maxTextureSize <= 4096;
    const swGl = Boolean(glRenderer) && SOFTWARE_GL_RE.test(glRenderer);
    if (lowMem) reasons.push(`low-memory:${deviceMemory}gb`);
    if (lowCores) reasons.push(`low-cores:${hardwareConcurrency}`);
    if (lowTex) reasons.push(`low-tex:${maxTextureSize}`);
    if (swGl) reasons.push('mobile-software-gl');

    if (lowMem || lowCores || lowTex || swGl) {
      base = DEVICE_TIERS['mobile-low'];
    } else {
      reasons.push(/Pixel/i.test(userAgent) ? 'pixel-android' : 'mobile-capable');
      base = DEVICE_TIERS['mobile-mid'];
    }
  } else {
    reasons.push('desktop');
    base = DEVICE_TIERS['desktop-max'];
  }

  const effectiveAnisotropy = maxAnisotropyCap > 0
    ? Math.min(base.maxAnisotropy, maxAnisotropyCap)
    : base.maxAnisotropy;

  return Object.freeze({
    ...base,
    platform,
    devicePixelRatio,
    effectiveDpr: Math.min(Math.max(1, devicePixelRatio), base.dprCap),
    maxAnisotropy: effectiveAnisotropy,
    reasons: Object.freeze(reasons)
  });
}

function clamp01(v) {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function smoothstep01(t) {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
}

/**
 * Computes the smooth zoom-adaptive scale multiplier for an object kind on a given city.
 * Close zoom approaches true road/building proportion; far zoom gently increases readability up to a hard cap.
 */
export function computeZoomScale(mapId, kind, camDist) {
  const profile = getCityScaleProfile(mapId);
  const entry = profile.scales[kind] || profile.scales.car;
  if (!entry) return 1;
  const dist = typeof camDist === 'number' && Number.isFinite(camDist) ? Math.max(0, camDist) : entry.farDist;
  const span = Math.max(1e-4, entry.farDist - entry.closeDist);
  const s = smoothstep01((dist - entry.closeDist) / span);
  return entry.close + (entry.far - entry.close) * s;
}

/**
 * Computes physical car-to-road and car-to-building ratios at a given camera distance for verification and telemetry.
 */
export function computeCarToRoadRatio(mapId, camDist) {
  const profile = getCityScaleProfile(mapId);
  const scale = computeZoomScale(mapId, 'car', camDist);
  const ref = REFERENCE_ASSET_METRICS.car;
  const carWidth = ref.width * scale;
  const carLength = ref.length * scale;
  const carHeight = ref.height * scale;
  return {
    mapId: profile.id,
    camDist,
    scale,
    carWidth,
    carLength,
    carHeight,
    roadWidth: profile.typicalRoadWidth,
    buildingWidth: profile.typicalBuildingWidth,
    widthToRoadRatio: carWidth / Math.max(1e-6, profile.typicalRoadWidth),
    lengthToBuildingRatio: carLength / Math.max(1e-6, profile.typicalBuildingWidth)
  };
}

/**
 * Hysteresis-guarded LOD tier selection, clamped by the device capability ceiling (`deviceProfile.maxLod`).
 * Prevents rapid LOD flickering when camera distance oscillates near threshold boundaries.
 */
export function selectLodTier({ kind, camDist, currentLod = null, deviceProfile = DEVICE_TIERS['desktop-max'], thresholds = LOD_THRESHOLDS } = {}) {
  const maxRank = LOD_RANK[deviceProfile?.maxLod] ?? 2;
  const base = thresholds[kind] || LOD_THRESHOLDS.car;
  const mult = typeof deviceProfile?.lodDistanceMultiplier === 'number' && deviceProfile.lodDistanceMultiplier > 0
    ? deviceProfile.lodDistanceMultiplier
    : 1;
  const highDist = base.highMaxDist * mult;
  const medDist = base.mediumMaxDist * mult;
  const h = typeof deviceProfile?.hysteresisRatio === 'number' ? Math.max(0, Math.min(0.4, deviceProfile.hysteresisRatio)) : 0.1;
  const dist = typeof camDist === 'number' && Number.isFinite(camDist) ? Math.max(0, camDist) : medDist + 1;

  let nextRank;
  if (!currentLod || LOD_RANK[currentLod] === undefined) {
    nextRank = dist < highDist ? 2 : dist < medDist ? 1 : 0;
  } else {
    const curRank = Math.min(LOD_RANK[currentLod], maxRank);
    const highDown = highDist * (1 + h);
    const highUp = highDist * (1 - h);
    const medDown = medDist * (1 + h);
    const medUp = medDist * (1 - h);

    if (curRank === 2) {
      nextRank = dist > medDown ? 0 : dist > highDown ? 1 : 2;
    } else if (curRank === 1) {
      nextRank = dist < highUp ? 2 : dist > medDown ? 0 : 1;
    } else {
      nextRank = dist < highUp ? 2 : dist < medUp ? 1 : 0;
    }
  }

  const clamped = Math.min(nextRank, maxRank);
  return LOD_LEVELS[clamped];
}

/**
 * Zero-allocation selector that marks up to `maxHigh` active drivers closest to `(focusX, focusZ)`
 * with `1` in `outFlags` (high-detail GLB) and remaining drivers with `0` (batched instanced medium LOD).
 * Uses caller-owned typed buffers so render loops produce zero GC pressure.
 */
export function selectHighDetailCars(drivers, count, focusX, focusZ, maxHigh, gridSize, worldSpan, outFlags, distScratch, idxScratch) {
  const n = Math.min(count, drivers.length, outFlags.length);
  if (maxHigh <= 0 || n <= 0) {
    for (let i = 0; i < n; i++) outFlags[i] = 0;
    return 0;
  }
  if (maxHigh >= n) {
    for (let i = 0; i < n; i++) outFlags[i] = 1;
    return n;
  }

  // Insertion-select the `maxHigh` smallest squared distances without allocating arrays or closures.
  let chosen = 0;
  for (let i = 0; i < n; i++) {
    outFlags[i] = 0;
    const d = drivers[i];
    if (!d) continue;
    const wx = (d.x / gridSize - 0.5) * worldSpan;
    const wz = (d.y / gridSize - 0.5) * worldSpan;
    const dx = wx - focusX;
    const dz = wz - focusZ;
    const d2 = dx * dx + dz * dz;

    if (chosen < maxHigh) {
      let pos = chosen;
      while (pos > 0 && d2 < distScratch[pos - 1]) {
        distScratch[pos] = distScratch[pos - 1];
        idxScratch[pos] = idxScratch[pos - 1];
        pos--;
      }
      distScratch[pos] = d2;
      idxScratch[pos] = i;
      chosen++;
    } else if (d2 < distScratch[maxHigh - 1]) {
      let pos = maxHigh - 1;
      while (pos > 0 && d2 < distScratch[pos - 1]) {
        distScratch[pos] = distScratch[pos - 1];
        idxScratch[pos] = idxScratch[pos - 1];
        pos--;
      }
      distScratch[pos] = d2;
      idxScratch[pos] = i;
    }
  }

  for (let k = 0; k < chosen; k++) outFlags[idxScratch[k]] = 1;
  return chosen;
}

/**
 * Reusable zero-allocation Scale & LOD registry shared across all FOGSPLIT cities.
 * Manages per-kind zoom scales, throttled hysteresis-guarded LOD transitions,
 * registered scene-object adapters, and hero-vehicle budgeting.
 */
export function createScaleLodManager({ deviceProfile = detectDeviceProfile(), mapId = 'sf', maxCars = 64 } = {}) {
  let activeMapId = mapId;
  let cityProfile = getCityScaleProfile(mapId);
  let lastCamDist = 16;
  let lastLodEvalMs = -Infinity;
  let lodTransitions = 0;

  // Pre-allocated state slots indexed by object kind (no per-frame object allocations).
  const slots = Object.create(null);
  for (let i = 0; i < MANAGED_KINDS.length; i++) {
    const kind = MANAGED_KINDS[i];
    slots[kind] = {
      kind,
      lod: selectLodTier({ kind, camDist: lastCamDist, currentLod: null, deviceProfile }),
      scale: computeZoomScale(activeMapId, kind, lastCamDist),
      lastTransitionMs: 0
    };
  }

  // Registered object-group adapters: flat array for zero-allocation iteration in update().
  const adapters = [];
  const adapterIndexById = new Map();

  // Pre-allocated scratch buffers for nearest-N high-detail car selection.
  const carCap = Math.max(1, maxCars);
  const highDetailFlags = new Uint8Array(carCap);
  const distScratch = new Float32Array(carCap);
  const idxScratch = new Uint8Array(carCap);

  function notifyAdaptersForKind(kind, newLod, prevLod, scale, lodChanged, forceNotify) {
    for (let i = 0; i < adapters.length; i++) {
      const a = adapters[i];
      if (a.kind !== kind) continue;
      if ((lodChanged || forceNotify) && typeof a.onLodChange === 'function') {
        a.onLodChange(newLod, prevLod, scale);
      }
      if (typeof a.onScaleChange === 'function') {
        a.onScaleChange(scale, newLod);
      }
    }
  }

  function update(camDist, nowMs = 0, force = false) {
    const dist = typeof camDist === 'number' && Number.isFinite(camDist) ? Math.max(0, camDist) : lastCamDist;
    lastCamDist = dist;

    const minInterval = deviceProfile.lodUpdateIntervalMs || 0;
    const shouldEvalLod = force || lastLodEvalMs === -Infinity || minInterval <= 0 || (nowMs - lastLodEvalMs) >= minInterval;
    if (shouldEvalLod) lastLodEvalMs = nowMs;

    for (let i = 0; i < MANAGED_KINDS.length; i++) {
      const kind = MANAGED_KINDS[i];
      const slot = slots[kind];
      const nextScale = computeZoomScale(activeMapId, kind, dist);
      slot.scale = nextScale;

      let lodChanged = false;
      const prevLod = slot.lod;
      if (shouldEvalLod) {
        const nextLod = selectLodTier({
          kind,
          camDist: dist,
          currentLod: force ? null : prevLod,
          deviceProfile
        });
        if (nextLod !== prevLod) {
          slot.lod = nextLod;
          slot.lastTransitionMs = nowMs;
          lodTransitions++;
          lodChanged = true;
        }
      }
      notifyAdaptersForKind(kind, slot.lod, prevLod, nextScale, lodChanged, force);
    }

    return manager;
  }

  function setMap(nextMapId, camDist = lastCamDist, nowMs = 0) {
    activeMapId = nextMapId;
    cityProfile = getCityScaleProfile(nextMapId);
    update(camDist, nowMs, true);
    return cityProfile;
  }

  function register(id, kind, adapter) {
    if (!id || !slots[kind] || !adapter) return;
    const entry = {
      id,
      kind,
      onLodChange: typeof adapter.onLodChange === 'function' ? adapter.onLodChange : null,
      onScaleChange: typeof adapter.onScaleChange === 'function' ? adapter.onScaleChange : null
    };
    const existingIdx = adapterIndexById.get(id);
    if (existingIdx !== undefined) {
      adapters[existingIdx] = entry;
    } else {
      adapterIndexById.set(id, adapters.length);
      adapters.push(entry);
    }
    const slot = slots[kind];
    if (entry.onLodChange) entry.onLodChange(slot.lod, null, slot.scale);
    if (entry.onScaleChange) entry.onScaleChange(slot.scale, slot.lod);
  }

  function unregister(id) {
    const idx = adapterIndexById.get(id);
    if (idx === undefined) return false;
    adapterIndexById.delete(id);
    const last = adapters.pop();
    if (idx < adapters.length && last) {
      adapters[idx] = last;
      adapterIndexById.set(last.id, idx);
    }
    return true;
  }

  function getScale(kind) {
    return slots[kind] ? slots[kind].scale : 1;
  }

  function getLod(kind) {
    return slots[kind] ? slots[kind].lod : 'medium';
  }

  function getEvolutionBaseScale(spawnKind, requestedScale = 1) {
    const mult = cityProfile.evolutionKindMultipliers?.[spawnKind];
    const base = typeof mult === 'number' ? mult : cityProfile.evolutionBaseScale;
    return requestedScale * base;
  }

  function getEvolutionZoomMultiplier(zoomScale = slots.evolution.scale) {
    return zoomScale / Math.max(1e-4, cityProfile.evolutionBaseScale);
  }

  function getEvolutionScale(spawnKind, requestedScale = 1) {
    return getEvolutionBaseScale(spawnKind, requestedScale) * getEvolutionZoomMultiplier(slots.evolution.scale);
  }

  function computeHighDetailCars(drivers, count, focusX, focusZ, gridSize, worldSpan) {
    if (slots.car.lod !== 'high' || deviceProfile.maxHighDetailCars <= 0) {
      const n = Math.min(count, highDetailFlags.length);
      for (let i = 0; i < n; i++) highDetailFlags[i] = 0;
      return 0;
    }
    return selectHighDetailCars(
      drivers,
      count,
      focusX,
      focusZ,
      deviceProfile.maxHighDetailCars,
      gridSize,
      worldSpan,
      highDetailFlags,
      distScratch,
      idxScratch
    );
  }

  // On-demand diagnostics snapshot (call for telemetry/tests, not inside hot render frames).
  function snapshot() {
    const kinds = {};
    for (let i = 0; i < MANAGED_KINDS.length; i++) {
      const k = MANAGED_KINDS[i];
      kinds[k] = { lod: slots[k].lod, scale: +slots[k].scale.toFixed(4) };
    }
    return {
      mapId: activeMapId,
      camDist: +lastCamDist.toFixed(3),
      device: {
        tier: deviceProfile.tier,
        isMobile: deviceProfile.isMobile,
        isIos: deviceProfile.isIos,
        effectiveDpr: deviceProfile.effectiveDpr,
        dprCap: deviceProfile.dprCap,
        maxAnisotropy: deviceProfile.maxAnisotropy,
        shadowMapSize: deviceProfile.shadowMapSize,
        maxLod: deviceProfile.maxLod,
        maxHighDetailCars: deviceProfile.maxHighDetailCars,
        lodUpdateIntervalMs: deviceProfile.lodUpdateIntervalMs,
        bloomEnabled: deviceProfile.bloomEnabled
      },
      ringGroundClearance: cityProfile.ringGroundClearance,
      evolutionZoomMultiplier: +getEvolutionZoomMultiplier().toFixed(4),
      carRatio: computeCarToRoadRatio(activeMapId, lastCamDist),
      lodTransitions,
      registeredAdapters: adapters.length,
      kinds
    };
  }

  const manager = {
    deviceProfile,
    highDetailFlags,
    update,
    setMap,
    register,
    unregister,
    getScale,
    getLod,
    getCityProfile: () => cityProfile,
    getEvolutionBaseScale,
    getEvolutionZoomMultiplier,
    getEvolutionScale,
    computeHighDetailCars,
    getLodTransitions: () => lodTransitions,
    snapshot
  };

  return manager;
}
