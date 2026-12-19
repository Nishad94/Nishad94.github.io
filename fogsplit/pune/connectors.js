// Sahyadri frontier reservoirs (#26) and Contrast Connectors + Gateway Flyover camera planner (#29).
// Pure (no DOM, no THREE) so coordinates, water-basin bounds, gateway markers, and flyover paths are unit-tested in Node.
//
// FIDELITY: Landmark and dam coordinates come from OpenStreetMap (see landmarks.js & credits.js); reservoir water
// polygons, dam crests, Ghat gateway markers, and biome transition accents are ARTISTIC approximations anchored to the
// real SRTM Terrarium DEM height field.
import { lonLatToWorld, REGION_BBOX } from './geo.js';
import { WATER_LEVEL_Y } from './terrain.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a || 1), 0, 1);
  return t * t * (3 - 2 * t);
};
const normalize2 = (x, z) => {
  const len = Math.hypot(x, z) || 1;
  return [x / len, z / len];
};

function distToSegment2D(px, pz, ax, az, bx, bz) {
  const ex = bx - ax, ez = bz - az;
  const lenSq = ex * ex + ez * ez;
  const t = lenSq > 1e-9 ? clamp(((px - ax) * ex + (pz - az) * ez) / lenSq, 0, 1) : 0;
  return Math.hypot(px - (ax + ex * t), pz - (az + ez * t));
}

function smin(a, b, k = 0.35) {
  const h = clamp(0.5 + 0.5 * (b - a) / k, 0, 1);
  return b * (1 - h) + a * h - k * h * (1 - h);
}

// Sculpted Western Ghats reservoirs + Pashan Lake inside the core.
// `planReservoir()` flood-fills the REAL SRTM DEM valley upstream of each dam outlet (with `lobes` as a generous outer
// valley envelope and synthetic-terrain fallback) so 100% of every real cove and fjord is covered with soft alpha-feathered shores.
export const RESERVOIRS = Object.freeze([
  Object.freeze({
    id: 'pawna-lake',
    name: 'Pawna Lake',
    damName: 'Pavana Dam',
    river: 'Pavana',
    zone: 'frontier',
    lon: 73.4958,
    lat: 18.6776,
    modeElevM: 607,
    waterLift: 0.044,
    gridRes: 76,
    searchBounds: Object.freeze({ minX: -5.4, maxX: 0.6, minZ: -3.2, maxZ: 4.8 }),
    damOffset: Object.freeze([0, 0]),
    upstreamNormal: Object.freeze(normalize2(-0.95, 0.31)),
    damLength: 1.05,
    damHeight: 0.16,
    damThickness: 0.082,
    spillwayBays: 6,
    tailraceLength: 0.36,
    probeOffsets: Object.freeze([[-0.7, -0.1], [-1.5, -0.3], [-0.9, 0.6], [-1.2, 1.8], [-2.4, -0.2], [-1.7, 2.8]]),
    lobes: Object.freeze([
      Object.freeze({ x0: -0.05, z0: -0.05, x1: -4.2, z1: -0.8, r: 1.55 }),
      Object.freeze({ x0: -0.45, z0: 0.3, x1: -2.0, z1: 3.9, r: 1.45 }),
      Object.freeze({ x0: -1.4, z0: -0.6, x1: -2.9, z1: -2.2, r: 1.05 })
    ]),
    palette: Object.freeze({ deep: '#041b30', shallow: '#0d5669', glint: '#ffdca0' })
  }),
  Object.freeze({
    id: 'mulshi-lake',
    name: 'Mulshi Lake',
    damName: 'Mulshi Dam',
    river: 'Mula',
    zone: 'frontier',
    lon: 73.46962,
    lat: 18.53123,
    modeElevM: 599,
    waterLift: 0.048,
    gridRes: 80,
    searchBounds: Object.freeze({ minX: -5.6, maxX: 3.2, minZ: -4.8, maxZ: 4.2 }),
    damOffset: Object.freeze([2.80, -0.10]),
    upstreamNormal: Object.freeze(normalize2(-0.98, -0.18)),
    damLength: 1.18,
    damHeight: 0.175,
    damThickness: 0.086,
    spillwayBays: 7,
    tailraceLength: 0.38,
    probeOffsets: Object.freeze([[0.0, 0.0], [1.2, -0.35], [-1.6, -1.5], [-2.8, -2.5], [2.1, 1.5]]),
    lobes: Object.freeze([
      Object.freeze({ x0: -1.4, z0: -0.2, x1: 2.75, z1: -0.1, r: 1.45 }),
      Object.freeze({ x0: -0.6, z0: -0.5, x1: -4.6, z1: -3.8, r: 1.55 }),
      Object.freeze({ x0: 2.1, z0: 0.2, x1: 2.3, z1: 3.4, r: 1.05 })
    ]),
    palette: Object.freeze({ deep: '#04182d', shallow: '#0c5266', glint: '#ffdaa0' })
  }),
  Object.freeze({
    id: 'khadakwasla',
    name: 'Khadakwasla Dam',
    damName: 'Khadakwasla Dam',
    river: 'Mutha',
    zone: 'frontier',
    lon: 73.76805,
    lat: 18.44184,
    modeElevM: 574,
    waterLift: 0.042,
    gridRes: 74,
    searchBounds: Object.freeze({ minX: -4.6, maxX: 0.5, minZ: -0.4, maxZ: 4.2 }),
    damOffset: Object.freeze([0, 0]),
    upstreamNormal: Object.freeze(normalize2(-0.62, 0.78)),
    damLength: 1.02,
    damHeight: 0.14,
    damThickness: 0.076,
    spillwayBays: 6,
    tailraceLength: 0.32,
    probeOffsets: Object.freeze([[-0.5, 0.55], [-1.2, 0.95], [-1.8, 1.8], [-2.4, 2.55], [-3.2, 2.9]]),
    lobes: Object.freeze([
      Object.freeze({ x0: -0.15, z0: 0.25, x1: -3.7, z1: 3.1, r: 1.35 }),
      Object.freeze({ x0: -1.1, z0: 0.95, x1: -2.4, z1: 1.9, r: 1.25 })
    ]),
    palette: Object.freeze({ deep: '#051e34', shallow: '#105c70', glint: '#ffe1a8' })
  }),
  Object.freeze({
    id: 'manikdoh',
    name: 'Manikdoh Dam',
    damName: 'Manikdoh Dam',
    river: 'Kukadi',
    zone: 'frontier',
    lon: 73.81417,
    lat: 19.23508,
    modeElevM: 702,
    waterLift: 0.046,
    gridRes: 72,
    searchBounds: Object.freeze({ minX: -5.0, maxX: 0.5, minZ: -2.5, maxZ: 1.4 }),
    damOffset: Object.freeze([0, 0]),
    upstreamNormal: Object.freeze(normalize2(-0.96, -0.28)),
    damLength: 1.04,
    damHeight: 0.165,
    damThickness: 0.08,
    spillwayBays: 5,
    tailraceLength: 0.34,
    probeOffsets: Object.freeze([[-0.7, 0.0], [-1.6, -0.1], [-2.6, -0.45], [-3.4, -0.8]]),
    lobes: Object.freeze([
      Object.freeze({ x0: -0.15, z0: -0.04, x1: -4.2, z1: -0.85, r: 1.25 }),
      Object.freeze({ x0: -1.35, z0: -0.42, x1: -3.0, z1: -1.65, r: 0.95 })
    ]),
    palette: Object.freeze({ deep: '#041a32', shallow: '#0e556c', glint: '#ffdca8' })
  }),
  Object.freeze({
    id: 'pashan-lake',
    name: 'Pashan Lake',
    damName: 'Pashan Bund',
    river: 'Ramnadi',
    zone: 'core',
    lon: 73.78265,
    lat: 18.53211,
    modeElevM: 589,
    waterLift: 0.015,
    gridRes: 24,
    searchBounds: Object.freeze({ minX: -0.26, maxX: 0.22, minZ: -0.20, maxZ: 0.24 }),
    damOffset: Object.freeze([0.13, -0.09]),
    upstreamNormal: Object.freeze(normalize2(-0.78, 0.62)),
    damLength: 0.105,
    damHeight: 0.024,
    damThickness: 0.018,
    spillwayBays: 3,
    tailraceLength: 0.055,
    probeOffsets: Object.freeze([[0, 0], [-0.05, 0.04], [0.05, -0.02]]),
    lobes: Object.freeze([
      Object.freeze({ x0: 0.06, z0: -0.04, x1: -0.13, z1: 0.09, r: 0.11 })
    ]),
    palette: Object.freeze({ deep: '#072742', shallow: '#126478', glint: '#ffe6b0' })
  })
]);

export const FRONTIER_RESERVOIRS = Object.freeze(RESERVOIRS.filter(r => r.zone === 'frontier'));

const RESERVOIR_MAP = new Map(RESERVOIRS.map(r => [r.id, r]));
export function getReservoirSpec(id) {
  return RESERVOIR_MAP.get(id) || null;
}

function evaluateReservoirSdf(spec, dx, dz) {
  let d = Infinity;
  const smoothK = spec.zone === 'core' ? 0.05 : 0.36;
  for (const lobe of spec.lobes) {
    const ld = distToSegment2D(dx, dz, lobe.x0, lobe.z0, lobe.x1, lobe.z1) - lobe.r;
    d = d === Infinity ? ld : smin(d, ld, smoothK);
  }
  return d;
}

// Plans a terrain-anchored sculpted water surface mesh + dam crest pose for one reservoir using a high-resolution
// BFS valley flood-fill strictly upstream of the dam plane against the supplied terrain height sampler (pass a
// `createRenderedTerrainSampler({ field, region })` for frontier lakes so water depth and wet cells match the exact
// rendered region triangles with zero ground-through-water occlusion).
export function planReservoir(spec, field) {
  const origin = lonLatToWorld(spec.lon, spec.lat);
  const heightAt = typeof field === 'function' ? field : field.heightAt;
  const groundY = heightAt(origin.x, origin.z);

  const probeHeights = spec.probeOffsets.map(([ox, oz]) => heightAt(origin.x + ox, origin.z + oz)).filter(Number.isFinite);
  probeHeights.sort((a, b) => a - b);
  const basinY = probeHeights.length
    ? probeHeights[Math.floor((probeHeights.length - 1) * 0.2)]
    : groundY;
  // Keep core reservoirs (e.g. Pashan Lake) strictly above the shared opaque water plane (WATER_LEVEL_Y = -0.04)
  // even when the core river/lake waterMask carves their bed down to WATER_BED_Y = -0.10.
  const rawSurfaceY = basinY + spec.waterLift;
  const surfaceY = spec.zone === 'core'
    ? Math.max(rawSurfaceY, WATER_LEVEL_Y + spec.waterLift)
    : rawSurfaceY;

  const [damDx, damDz] = spec.damOffset;
  const [unx, unz] = spec.upstreamNormal;
  // Dam crest runs perpendicular to upstreamNormal: tangent = (-unz, unx).
  // In THREE, rotation.y turns local +x toward (cos a, -sin a), so a = atan2(-tz, tx).
  const damHeading = Math.atan2(-unx, -unz);
  const damWorldX = origin.x + damDx;
  const damWorldZ = origin.z + damDz;
  const downstreamDist = spec.damThickness * 0.6 + spec.tailraceLength * 0.5;
  const damBaseY = Math.min(heightAt(damWorldX, damWorldZ), basinY);
  const rawTailraceY = heightAt(damWorldX - unx * downstreamDist, damWorldZ - unz * downstreamDist) + 0.006;
  const minTailraceY = spec.zone === 'core' ? WATER_LEVEL_Y + 0.002 : -Infinity;
  const tailraceY = Math.min(
    surfaceY - spec.waterLift * 0.55,
    Math.max(minTailraceY, rawTailraceY)
  );
  const damTopY = surfaceY + (spec.zone === 'core' ? 0.012 : 0.028);

  const sb = spec.searchBounds;
  const minLx = sb.minX, maxLx = sb.maxX, minLz = sb.minZ, maxLz = sb.maxZ;
  const seg = spec.gridRes;
  const cols = seg + 1;
  const vertCount = cols * (seg + 1);
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const shore = new Float32Array(vertCount);
  const depthArr = new Float32Array(vertCount);
  const terrainGrid = new Float32Array(vertCount);
  const envGrid = new Float32Array(vertCount);
  const damGrid = new Float32Array(vertCount);
  const spanX = maxLx - minLx || 1;
  const spanZ = maxLz - minLz || 1;
  const fadeMargin = spec.zone === 'core' ? 0.045 : 0.65;
  const localWaterY = surfaceY - groundY;

  for (let j = 0; j <= seg; j++) {
    const vz = minLz + (j / seg) * spanZ;
    for (let i = 0; i <= seg; i++) {
      const vx = minLx + (i / seg) * spanX;
      const idx = j * cols + i;
      const rawDamDist = (vx - damDx) * unx + (vz - damDz) * unz;
      let px = vx, pz = vz;
      if (rawDamDist < 0) {
        px = vx - rawDamDist * unx;
        pz = vz - rawDamDist * unz;
      }
      const envD = evaluateReservoirSdf(spec, px, pz);
      const ty = heightAt(origin.x + px, origin.z + pz);
      terrainGrid[idx] = ty;
      envGrid[idx] = envD;
      damGrid[idx] = rawDamDist;

      // Softly taper water depth toward 0 at the outer basin envelope so upstream feeder streams dissolve naturally.
      const envFactor = 1 - smoothstep(-fadeMargin * 0.2, fadeMargin, envD);
      const rawDepth = surfaceY - ty;
      // Preserve crisp full depth right against the dam crest wall while feathering smoothly into uphill shorelines.
      const effDepth = rawDepth > 0 ? rawDepth * (rawDamDist < 0.12 ? 1 : envFactor) : 0;
      depthArr[idx] = effDepth;
      const shoreT = 1 - smoothstep(0.0, spec.waterLift * 0.9, Math.max(0, effDepth));
      shore[idx] = clamp(shoreT, 0, 1);

      const k = idx * 3;
      positions[k] = px;
      positions[k + 1] = localWaterY;
      positions[k + 2] = pz;
      uvs[idx * 2] = (px - minLx) / spanX;
      uvs[idx * 2 + 1] = (pz - minLz) / spanZ;
    }
  }

  // Connected BFS valley flood-fill starting strictly from a submerged cell within <= 2 grid cells of the dam outlet.
  // Never jumps across a dry ridge to an unrelated valley; returns an empty basin cleanly if the outlet neighborhood is dry.
  const wet = new Uint8Array(vertCount);
  const queue = [];
  const submergeEps = 1e-4;
  const outletOffset = spec.zone === 'core' ? 0.04 : 0.35;
  const seedTargetX = damDx + unx * outletOffset;
  const seedTargetZ = damDz + unz * outletOffset;
  const si = clamp(Math.round((seedTargetX - minLx) / spanX * seg), 0, seg);
  const sj = clamp(Math.round((seedTargetZ - minLz) / spanZ * seg), 0, seg);
  const seedRadiusCells = 2;
  let outletSeedIdx = -1;
  let bestSeedDist = Infinity;
  for (let j = Math.max(0, sj - seedRadiusCells); j <= Math.min(seg, sj + seedRadiusCells); j++) {
    const vz = minLz + (j / seg) * spanZ;
    for (let i = Math.max(0, si - seedRadiusCells); i <= Math.min(seg, si + seedRadiusCells); i++) {
      const vx = minLx + (i / seg) * spanX;
      const idx = j * cols + i;
      if (damGrid[idx] < 0 || envGrid[idx] > fadeMargin) continue;
      if (terrainGrid[idx] > surfaceY - submergeEps) continue;
      const dist = Math.hypot(vx - seedTargetX, vz - seedTargetZ);
      if (dist < bestSeedDist) {
        bestSeedDist = dist;
        outletSeedIdx = idx;
      }
    }
  }

  const damInfo = {
    localX: damDx,
    localZ: damDz,
    worldX: damWorldX,
    worldZ: damWorldZ,
    localBaseY: damBaseY - groundY,
    localTopY: damTopY - groundY,
    localSurfaceY: surfaceY - groundY,
    localTailraceY: tailraceY - groundY,
    worldTopY: damTopY,
    heading: damHeading,
    upstreamNormal: spec.upstreamNormal,
    length: spec.damLength,
    height: Math.max(spec.damHeight, damTopY - damBaseY + (spec.zone === 'core' ? 0.015 : 0.11)),
    thickness: spec.damThickness,
    spillwayBays: spec.spillwayBays,
    tailraceLength: spec.tailraceLength
  };

  if (outletSeedIdx < 0) {
    return {
      id: spec.id,
      name: spec.name,
      damName: spec.damName,
      river: spec.river,
      zone: spec.zone,
      empty: true,
      origin: { x: origin.x, y: groundY, z: origin.z },
      basinY,
      surfaceY,
      water: {
        positions: new Float32Array(0),
        uvs: new Float32Array(0),
        shore: new Float32Array(0),
        depth: new Float32Array(0),
        wet: new Uint8Array(0),
        indices: new Uint32Array(0),
        triangleCount: 0
      },
      dam: damInfo,
      bounds: { minX: origin.x, maxX: origin.x, minZ: origin.z, maxZ: origin.z, surfaceY, radius: 0 },
      palette: spec.palette
    };
  }

  wet[outletSeedIdx] = 1;
  queue.push(outletSeedIdx);
  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    const ci = cur % cols, cj = (cur - ci) / cols;
    for (const [di, dj] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const ni = ci + di, nj = cj + dj;
      if (ni < 0 || ni > seg || nj < 0 || nj > seg) continue;
      const nIdx = nj * cols + ni;
      if (wet[nIdx] || damGrid[nIdx] < -0.02 || envGrid[nIdx] > fadeMargin) continue;
      if (terrainGrid[nIdx] <= surfaceY - submergeEps) {
        wet[nIdx] = 1;
        queue.push(nIdx);
      }
    }
  }

  // Strictly enforce zero depth / alpha on every non-wet vertex so the 1-cell shoreline feathering skirt never re-wets
  // a dry ridge or leaks across a 1-cell ridge into a disconnected submerged valley.
  for (let idx = 0; idx < vertCount; idx++) {
    if (!wet[idx]) {
      depthArr[idx] = 0;
      shore[idx] = 1;
    }
  }

  // Emit ONLY triangles containing at least one wet vertex (1-cell shoreline feathering collar to adjacent boundary vertices).
  const indices = [];
  for (let j = 0; j < seg; j++) {
    for (let i = 0; i < seg; i++) {
      const a = j * cols + i, b = a + 1, c = a + cols, d = c + 1;
      if (damGrid[a] < -0.02 && damGrid[b] < -0.02 && damGrid[c] < -0.02 && damGrid[d] < -0.02) continue;
      if (wet[a] || wet[c] || wet[b]) indices.push(a, c, b);
      if (wet[b] || wet[c] || wet[d]) indices.push(b, c, d);
    }
  }

  // Tight bounds of vertices actually used by emitted triangles
  let wMinX = Infinity, wMaxX = -Infinity, wMinZ = Infinity, wMaxZ = -Infinity;
  for (let n = 0; n < indices.length; n++) {
    const k = indices[n] * 3;
    const wx = origin.x + positions[k], wz = origin.z + positions[k + 2];
    if (wx < wMinX) wMinX = wx;
    if (wx > wMaxX) wMaxX = wx;
    if (wz < wMinZ) wMinZ = wz;
    if (wz > wMaxZ) wMaxZ = wz;
  }
  const hasTris = indices.length > 0;
  const radius = hasTris ? Math.hypot((wMaxX - wMinX) * 0.5, (wMaxZ - wMinZ) * 0.5) : 0;

  return {
    id: spec.id,
    name: spec.name,
    damName: spec.damName,
    river: spec.river,
    zone: spec.zone,
    empty: !hasTris,
    origin: { x: origin.x, y: groundY, z: origin.z },
    basinY,
    surfaceY,
    water: {
      positions,
      uvs,
      shore,
      depth: depthArr,
      wet,
      indices: Uint32Array.from(indices),
      triangleCount: indices.length / 3
    },
    dam: damInfo,
    bounds: hasTris
      ? { minX: wMinX, maxX: wMaxX, minZ: wMinZ, maxZ: wMaxZ, surfaceY, radius }
      : { minX: origin.x, maxX: origin.x, minZ: origin.z, maxZ: origin.z, surfaceY, radius: 0 },
    palette: spec.palette
  };
}

export function planReservoirs(field, specs = RESERVOIRS) {
  return specs.map(spec => planReservoir(spec, field));
}

// --- Sahyadri Contrast Connectors (#29) ---
// Each connector joins an unmistakable Pune urban district to a contrasting Sahyadri frontier world across a Ghat gateway.
export const CONTRAST_CONNECTORS = Object.freeze([
  Object.freeze({
    id: 'west-ghat-gateway',
    name: 'Balewadi → Mulshi & Pawna Ghat',
    shortName: 'Western Ghats Gateway',
    from: Object.freeze({
      landmarkId: 'balewadi-high-street',
      label: 'Balewadi IT Belt',
      biome: 'Urban IT Boulevard',
      accent: '#ffb84d',
      lon: 73.77431,
      lat: 18.57072
    }),
    gateway: Object.freeze({
      id: 'gateway-west-ghat',
      label: 'Mulshi–Pawna Ghat Pass',
      lon: 73.678,
      lat: 18.575,
      urbanBiome: 'Glass Towers & Sodium Boulevards',
      frontierBiome: 'Misty Sahyadri Twin Reservoirs'
    }),
    to: Object.freeze({
      landmarkId: 'pawna-lake',
      secondaryLandmarkId: 'mulshi-lake',
      label: 'Pawna & Mulshi Lakes',
      biome: 'Sahyadri Monsoon Escarpment',
      accent: '#22e3b8',
      lon: 73.4958,
      lat: 18.6776
    }),
    contrastSummary: 'Crosses from Balewadi’s lit IT boulevard through the Paud–Mulshi ghat pass into the gleaming Western Ghats reservoirs of Mulshi and Pawna.',
    durationSec: 16,
    reducedMotionShot: Object.freeze({
      camLon: 73.580, camLat: 18.580, camLift: 4.9,
      lookLon: 73.490, lookLat: 18.655, lookLift: 0.25
    }),
    // Smooth flyover keyframes: urban start -> core threshold -> Ghat pass -> Mulshi sweep -> Pawna overlook (steep pitch keeps 100% Sahyadri mountains in frame)
    keyframes: Object.freeze([
      Object.freeze({ camLon: 73.810, camLat: 18.560, camLift: 2.5, lookLon: 73.745, lookLat: 18.572, lookLift: 0.22, phase: 'urban' }),
      Object.freeze({ camLon: 73.730, camLat: 18.555, camLift: 3.3, lookLon: 73.650, lookLat: 18.578, lookLift: 0.25, phase: 'gateway' }),
      Object.freeze({ camLon: 73.610, camLat: 18.535, camLift: 4.4, lookLon: 73.485, lookLat: 18.545, lookLift: 0.22, phase: 'gateway' }),
      Object.freeze({ camLon: 73.555, camLat: 18.590, camLift: 4.8, lookLon: 73.482, lookLat: 18.635, lookLift: 0.22, phase: 'frontier' }),
      Object.freeze({ camLon: 73.535, camLat: 18.635, camLift: 4.2, lookLon: 73.482, lookLat: 18.678, lookLift: 0.20, phase: 'frontier' })
    ])
  }),
  Object.freeze({
    id: 'sinhagad-mutha-gateway',
    name: 'Old Pune → Khadakwasla & Sinhagad Ghat',
    shortName: 'Sinhagad Mutha Gateway',
    from: Object.freeze({
      landmarkId: 'shaniwar-wada',
      label: 'Old Pune · Mutha Bank',
      biome: 'Heritage Peths & Bridges',
      accent: '#f5b942',
      lon: 73.85536,
      lat: 18.51938
    }),
    gateway: Object.freeze({
      id: 'gateway-sinhagad-mutha',
      label: 'Khadakwasla Mutha Gorge',
      lon: 73.779,
      lat: 18.458,
      urbanBiome: '1732 Peshwa Fort & Mutha Bridges',
      frontierBiome: 'Reservoir Spillway & 1,258 m Fortress'
    }),
    to: Object.freeze({
      landmarkId: 'sinhagad',
      secondaryLandmarkId: 'khadakwasla',
      label: 'Khadakwasla & Sinhagad',
      biome: 'Sahyadri Hill Fortress',
      accent: '#34d399',
      lon: 73.75751,
      lat: 18.36472
    }),
    contrastSummary: 'Follows the Mutha river from Shaniwar Wada’s stone walls across the Khadakwasla spillway up to towering Sinhagad Fort.',
    durationSec: 14,
    reducedMotionShot: Object.freeze({
      camLon: 73.812, camLat: 18.468, camLift: 4.0,
      lookLon: 73.756, lookLat: 18.425, lookLift: 0.30
    }),
    // Curves around Khadakwasla Dam & looks NNW/W across Sinhagad & the reservoir so REGION_BBOX.south never appears behind the fort.
    keyframes: Object.freeze([
      Object.freeze({ camLon: 73.875, camLat: 18.532, camLift: 2.3, lookLon: 73.835, lookLat: 18.505, lookLift: 0.25, phase: 'urban' }),
      Object.freeze({ camLon: 73.825, camLat: 18.492, camLift: 2.9, lookLon: 73.775, lookLat: 18.452, lookLift: 0.25, phase: 'gateway' }),
      Object.freeze({ camLon: 73.802, camLat: 18.464, camLift: 3.4, lookLon: 73.755, lookLat: 18.432, lookLift: 0.20, phase: 'gateway' }),
      Object.freeze({ camLon: 73.798, camLat: 18.420, camLift: 3.8, lookLon: 73.748, lookLat: 18.415, lookLift: 0.35, phase: 'frontier' }),
      Object.freeze({ camLon: 73.725, camLat: 18.372, camLift: 3.6, lookLon: 73.760, lookLat: 18.418, lookLift: 0.55, phase: 'frontier' })
    ])
  }),
  Object.freeze({
    id: 'north-sahyadri-gateway',
    name: 'Pune–Nashik → Junnar, Manikdoh & Bhimashankar',
    shortName: 'Northern Sahyadri Gateway',
    from: Object.freeze({
      landmarkId: 'commerzone-yerawada',
      label: 'Yerawada · Deccan Plateau',
      biome: 'Deccan Urban Plateau',
      accent: '#fb923c',
      lon: 73.88393,
      lat: 18.56163
    }),
    gateway: Object.freeze({
      id: 'gateway-north-sahyadri',
      label: 'Narayangaon–Junnar Ghat Threshold',
      lon: 73.882,
      lat: 18.840,
      urbanBiome: 'Ochre Deccan Plateau & Highway',
      frontierBiome: 'Shivneri Hill-Fort & Kukadi Reservoir'
    }),
    to: Object.freeze({
      landmarkId: 'manikdoh',
      secondaryLandmarkId: 'bhimashankar',
      label: 'Junnar, Manikdoh & Bhimashankar',
      biome: 'Northern Sahyadri Crest',
      accent: '#38bdf8',
      lon: 73.81417,
      lat: 19.23508
    }),
    contrastSummary: 'Rides the Pune–Nashik corridor off the dry Deccan plateau into Narayangaon, Shivneri Fort, Manikdoh Dam, and the Bhimashankar rainforest ridge.',
    durationSec: 18,
    reducedMotionShot: Object.freeze({
      camLon: 73.875, camLat: 19.248, camLift: 4.4,
      lookLon: 73.790, lookLat: 19.210, lookLift: 0.45
    }),
    // Sweeps north along the Pune-Nashik plateau then arcs above Manikdoh & Shivneri looking WSW toward Bhimashankar (zero northern bbox edge in view).
    keyframes: Object.freeze([
      Object.freeze({ camLon: 73.905, camLat: 18.545, camLift: 2.8, lookLon: 73.880, lookLat: 18.610, lookLift: 0.30, phase: 'urban' }),
      Object.freeze({ camLon: 73.925, camLat: 18.745, camLift: 5.0, lookLon: 73.885, lookLat: 18.890, lookLift: 0.45, phase: 'gateway' }),
      Object.freeze({ camLon: 73.950, camLat: 19.070, camLift: 5.2, lookLon: 73.855, lookLat: 19.165, lookLift: 0.50, phase: 'gateway' }),
      Object.freeze({ camLon: 73.850, camLat: 19.262, camLift: 3.9, lookLon: 73.792, lookLat: 19.218, lookLift: 0.32, phase: 'frontier' }),
      Object.freeze({ camLon: 73.860, camLat: 19.255, camLift: 4.5, lookLon: 73.685, lookLat: 19.140, lookLift: 0.60, phase: 'frontier' })
    ])
  })
]);

const CONNECTOR_MAP = new Map(CONTRAST_CONNECTORS.map(c => [c.id, c]));
export function getContrastConnector(id) {
  return CONNECTOR_MAP.get(id) || CONTRAST_CONNECTORS[0];
}

// World-space bounds of the Sahyadri frontier (used by world.js to let manual orbit explore frontier reservoirs cleanly).
export function getFrontierWorldBounds() {
  const sw = lonLatToWorld(REGION_BBOX.west, REGION_BBOX.south);
  const ne = lonLatToWorld(REGION_BBOX.east, REGION_BBOX.north);
  return { minX: sw.x, maxX: ne.x, minZ: ne.z, maxZ: sw.z };
}

function quadBezier2D(p0, p1, p2, t) {
  const u = 1 - t;
  return {
    x: u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x,
    z: u * u * p0.z + 2 * u * t * p1.z + t * t * p2.z
  };
}

// Adaptively refines straight 3D path segments over a terrain sampler (including exact region-grid cell & diagonal
// triangle crossings when `heightAt.region` is present) so no chord ever dips below rendered hills.
export function refineTerrainPath(basePts, heightAt, { lift = 0.045, minClearance = 0.015, maxStep = 0.12, maxDepth = 10 } = {}) {
  if (!basePts?.length) return [];
  const reg = heightAt?.region || null;
  const out = [basePts[0]];

  function collectCrossings(a, b) {
    const us = [];
    const dx = b.x - a.x, dz = b.z - a.z;
    const segLen = Math.hypot(dx, dz);
    const uniformCount = Math.max(5, Math.ceil(segLen / maxStep));
    for (let k = 1; k < uniformCount; k++) us.push(k / uniformCount);

    if (reg && reg.cell > 0) {
      const { x0, z0, cell } = reg;
      const pushAxis = (start, delta) => {
        if (Math.abs(delta) < 1e-7) return;
        const s0 = start / cell, s1 = (start + delta) / cell;
        const lo = Math.floor(Math.min(s0, s1)) + 1;
        const hi = Math.ceil(Math.max(s0, s1)) - 1;
        for (let k = lo; k <= hi; k++) {
          const u = (k - s0) / (s1 - s0);
          if (u > 1e-5 && u < 1 - 1e-5) us.push(u);
        }
      };
      // Vertical (x = x0 + i*cell), horizontal (z = z0 + j*cell), and triangle diagonal (u + v = 1) crossings.
      pushAxis(a.x - x0, dx);
      pushAxis(a.z - z0, dz);
      pushAxis((a.x - x0) + (a.z - z0), dx + dz);
    }
    return us;
  }

  function refineSegment(a, b, depth) {
    const dx = b.x - a.x, dz = b.z - a.z, dy = b.y - a.y, dt = b.t - a.t;
    let bestDeficit = 0;
    let bestU = -1;
    let bestGround = 0;
    const us = collectCrossings(a, b);
    for (let k = 0; k < us.length; k++) {
      const u = us[k];
      const x = a.x + dx * u, z = a.z + dz * u;
      const ground = heightAt(x, z);
      const chordY = a.y + dy * u;
      const deficit = (ground + minClearance) - chordY;
      if (deficit > bestDeficit) {
        bestDeficit = deficit;
        bestU = u;
        bestGround = ground;
      }
    }
    if (bestU > 0 && depth < maxDepth) {
      const mid = {
        x: a.x + dx * bestU,
        y: bestGround + lift,
        z: a.z + dz * bestU,
        t: a.t + dt * bestU
      };
      refineSegment(a, mid, depth + 1);
      refineSegment(mid, b, depth + 1);
      return;
    }
    out.push(b);
  }

  for (let i = 0; i < basePts.length - 1; i++) {
    refineSegment(basePts[i], basePts[i + 1], 0);
  }
  return out;
}

function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Plans 3D Contrast Connector crossings: terrain-anchored corridor curves, Ghat gateway arch/beacon pose,
// urban-edge twilight marker lamps, Sahyadri monsoon-green forest clusters (kept strictly off reservoir water!), and readable frontier labels.
export function planContrastConnectors(field, connectors = CONTRAST_CONNECTORS) {
  const heightAt = typeof field === 'function' ? field : field.heightAt;
  const reservoirMasks = RESERVOIRS.map(r => {
    const o = lonLatToWorld(r.lon, r.lat);
    return { spec: r, ox: o.x, oz: o.z };
  });
  const isInsideReservoir = (wx, wz) => {
    for (const rm of reservoirMasks) {
      const dx = wx - rm.ox, dz = wz - rm.oz;
      if (Math.abs(dx) > 5.2 || Math.abs(dz) > 5.2) continue;
      const [damDx, damDz] = rm.spec.damOffset;
      const [unx, unz] = rm.spec.upstreamNormal;
      const damDist = (dx - damDx) * unx + (dz - damDz) * unz;
      if (damDist >= -0.35 && evaluateReservoirSdf(rm.spec, dx, dz) <= 0.45) return true;
    }
    return false;
  };
  return connectors.map((c, idx) => {
    const fromW = lonLatToWorld(c.from.lon, c.from.lat);
    const gateW = lonLatToWorld(c.gateway.lon, c.gateway.lat);
    const toW = lonLatToWorld(c.to.lon, c.to.lat);
    const fromY = heightAt(fromW.x, fromW.z);
    const gateY = heightAt(gateW.x, gateW.z);
    const toY = heightAt(toW.x, toW.z);

    // Gateway tangent points from urban side toward the frontier side.
    const [tx, tz] = normalize2(toW.x - fromW.x, toW.z - fromW.z);
    const heading = Math.atan2(-tz, tx);
    const [nx, nz] = [-tz, tx];
    // Control point C = 2*gateW - 0.5*(fromW + toW) guarantees B(0.5) === gateW with tangent parallel to (toW - fromW).
    const ctrlW = {
      x: 2 * gateW.x - 0.5 * (fromW.x + toW.x),
      z: 2 * gateW.z - 0.5 * (fromW.z + toW.z)
    };

    const steps = 28;
    const basePath = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const p = quadBezier2D(fromW, ctrlW, toW, t);
      basePath.push({ x: p.x, y: heightAt(p.x, p.z) + 0.045, z: p.z, t });
    }
    const path = refineTerrainPath(basePath, heightAt, { lift: 0.045, minClearance: 0.015 });

    // Urban-edge warm amber markers (city side of gateway, t in [0.16, 0.44])
    const urbanMarkers = [];
    for (let i = 0; i < 6; i++) {
      const t = 0.16 + (i / 5) * 0.28;
      const p = quadBezier2D(fromW, ctrlW, toW, t);
      const side = i % 2 === 0 ? 1 : -1;
      const mx = p.x + nx * side * 0.22;
      const mz = p.z + nz * side * 0.22;
      if (!isInsideReservoir(mx, mz)) urbanMarkers.push({ x: mx, y: heightAt(mx, mz), z: mz, t });
    }

    // Sahyadri monsoon-green forest clusters & mist pockets (frontier side of gateway, t in [0.46, 0.90], kept strictly on dry hillsides)
    const rng = seeded(2901 + idx * 977);
    const ghatGroves = [];
    for (let attempt = 0; attempt < 180 && ghatGroves.length < 56; attempt++) {
      const t = 0.44 + rng() * 0.46;
      const p = quadBezier2D(fromW, ctrlW, toW, t);
      const spread = (0.45 + rng() * 2.4) * (rng() < 0.5 ? -1 : 1);
      const along = (rng() - 0.5) * 1.4;
      const gx = p.x + nx * spread + tx * along;
      const gz = p.z + nz * spread + tz * along;
      if (isInsideReservoir(gx, gz)) continue;
      const gy = heightAt(gx, gz);
      const radius = 0.032 + rng() * 0.028;
      const height = 0.068 + rng() * 0.056;
      ghatGroves.push({ x: gx, y: gy, z: gz, radius, height, tint: rng() });
    }

    const ghatMist = [0.52, 0.74].map((t, mi) => {
      const p = quadBezier2D(fromW, ctrlW, toW, t);
      return {
        x: p.x,
        y: heightAt(p.x, p.z) + 0.52 + mi * 0.16,
        z: p.z,
        sx: 4.2 + mi * 1.2,
        sz: 2.4 + mi * 0.7,
        opacity: 0.14 + mi * 0.02,
        phase: idx * 2.1 + mi * 1.4
      };
    });

    const label = {
      id: c.gateway.id,
      connectorId: c.id,
      name: `⛰️ ${c.gateway.label}`,
      tier: 'far',
      kind: 'gateway',
      lon: c.gateway.lon,
      lat: c.gateway.lat,
      x: gateW.x,
      y: gateY + 0.52,
      z: gateW.z,
      blurb: `${c.gateway.urbanBiome} → ${c.gateway.frontierBiome}. ${c.contrastSummary}`
    };

    return {
      id: c.id,
      name: c.name,
      shortName: c.shortName,
      from: { ...c.from, x: fromW.x, y: fromY, z: fromW.z },
      gateway: { ...c.gateway, x: gateW.x, y: gateY, z: gateW.z, heading, tangent: [tx, tz], normal: [nx, nz] },
      to: { ...c.to, x: toW.x, y: toY, z: toW.z },
      contrastSummary: c.contrastSummary,
      durationSec: c.durationSec,
      path,
      urbanMarkers,
      ghatGroves,
      ghatMist,
      label
    };
  });
}

// --- Gateway Flyover camera path planner & Catmull-Rom sampler ---
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * (
    (2 * p1) +
    (-p0 + p2) * t +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
    (-p0 + 3 * p1 - 3 * p2 + p3) * t3
  );
}

function sampleTrack(pts, u) {
  const n = pts.length;
  if (n === 0) return [0, 2, 0];
  if (n === 1) return [...pts[0]];
  const scaled = clamp(u, 0, 1) * (n - 1);
  const i = Math.min(n - 2, Math.floor(scaled));
  const t = scaled - i;
  const p0 = pts[Math.max(0, i - 1)];
  const p1 = pts[i];
  const p2 = pts[i + 1];
  const p3 = pts[Math.min(n - 1, i + 2)];
  return [
    catmullRom(p0[0], p1[0], p2[0], p3[0], t),
    catmullRom(p0[1], p1[1], p2[1], p3[1], t),
    catmullRom(p0[2], p1[2], p2[2], p3[2], t)
  ];
}

export function planGatewayFlyover(connectorId, field) {
  const spec = getContrastConnector(connectorId);
  const heightAt = typeof field === 'function' ? field : field.heightAt;
  const resolvePoint = (lon, lat, lift) => {
    const w = lonLatToWorld(lon, lat);
    const ground = heightAt(w.x, w.z);
    return [w.x, ground + lift, w.z];
  };

  const camPoints = [];
  const lookPoints = [];
  const phases = [];
  for (const kf of spec.keyframes) {
    camPoints.push(resolvePoint(kf.camLon, kf.camLat, kf.camLift));
    lookPoints.push(resolvePoint(kf.lookLon, kf.lookLat, kf.lookLift));
    phases.push(kf.phase);
  }

  const rm = spec.reducedMotionShot;
  const reducedMotionView = {
    position: resolvePoint(rm.camLon, rm.camLat, rm.camLift),
    target: resolvePoint(rm.lookLon, rm.lookLat, rm.lookLift)
  };

  return {
    connectorId: spec.id,
    name: spec.name,
    shortName: spec.shortName,
    contrastSummary: spec.contrastSummary,
    durationSec: spec.durationSec,
    camPoints,
    lookPoints,
    phases,
    reducedMotionView,
    heightAt
  };
}

export function sampleGatewayFlyover(tour, rawProgress) {
  const progress = clamp(Number(rawProgress) || 0, 0, 1);
  // Subtle ease-in-out at start/end while keeping steady cruise through the Ghat gateway.
  const u = progress * 0.8 + (progress * progress * (3 - 2 * progress)) * 0.2;
  const position = sampleTrack(tour.camPoints, u);
  const target = sampleTrack(tour.lookPoints, u);
  // Enforce terrain clearance so the camera never clips into a Sahyadri ridge mid-spline.
  const groundAtCam = tour.heightAt ? tour.heightAt(position[0], position[2]) : 0;
  if (Number.isFinite(groundAtCam)) {
    position[1] = Math.max(position[1], groundAtCam + 1.15);
  }
  const phaseIdx = Math.min(tour.phases.length - 1, Math.floor(u * tour.phases.length));
  return {
    progress,
    position,
    target,
    phase: tour.phases[phaseIdx] || 'gateway',
    connectorId: tour.connectorId,
    name: tour.name
  };
}

// Blends the initial camera pose into the sampled Gateway Flyover pose and enforces terrain clearance on the blended
// position so starting a tour from a low valley viewpoint never clips through an intervening Sahyadri ridge.
export function blendGatewayIntroPose(startPos, startTarget, samplePos, sampleTarget, elapsedSec, heightAt, { introSec = 1.1, clearance = 1.15 } = {}) {
  const intro = clamp(introSec > 0 ? elapsedSec / introSec : 1, 0, 1);
  const ease = intro * intro * (3 - 2 * intro);
  const pos = [
    startPos[0] + (samplePos[0] - startPos[0]) * ease,
    startPos[1] + (samplePos[1] - startPos[1]) * ease,
    startPos[2] + (samplePos[2] - startPos[2]) * ease
  ];
  const target = [
    startTarget[0] + (sampleTarget[0] - startTarget[0]) * ease,
    startTarget[1] + (sampleTarget[1] - startTarget[1]) * ease,
    startTarget[2] + (sampleTarget[2] - startTarget[2]) * ease
  ];
  const ground = typeof heightAt === 'function' ? heightAt(pos[0], pos[2]) : NaN;
  if (Number.isFinite(ground)) {
    pos[1] = Math.max(pos[1], ground + clearance);
  }
  return { position: pos, target, ease };
}

// Pure synchronizer keeping reservoir water and spillway cascade shader uniforms aligned with live scene lighting,
// twilight sky dome colors, and atmosphere fog transitions (e.g. applyCityMutation).
export function syncWaterAtmosphereUniforms(materials, env) {
  if (!materials?.length || !env) return;
  for (const mat of materials) {
    const u = mat?.uniforms;
    if (!u) continue;
    if (u.uFogColor?.value && env.fogColor) u.uFogColor.value.copy(env.fogColor);
    if (u.uFogDensity && Number.isFinite(env.fogDensity)) u.uFogDensity.value = env.fogDensity;
    if (u.uZenithColor?.value && env.zenith) u.uZenithColor.value.copy(env.zenith);
    if (u.uMidSkyColor?.value && env.midSky) u.uMidSkyColor.value.copy(env.midSky);
    if (u.uHorizonColor?.value && env.horizon) u.uHorizonColor.value.copy(env.horizon);
    if (u.uGlintColor?.value && env.sunColor) u.uGlintColor.value.copy(env.sunColor);
    if (u.uSunColor?.value && env.sunColor) u.uSunColor.value.copy(env.sunColor);
    if (u.uSunDir?.value && env.sunDir) {
      u.uSunDir.value.copy(env.sunDir);
      if (typeof u.uSunDir.value.normalize === 'function') u.uSunDir.value.normalize();
    }
  }
}

// Wall-specific ExtrudeGeometry UVGenerator for composite gravity dams:
// maps extrusion length Z -> U (horizontal masonry courses) and height Y -> V (vertical seepage & waterline dampness)
// without rotating the shared masonry texture used on BoxGeometry piers, aprons, and buttresses.
// `repeatY` compensates for the shared texture's vertical repeat so `V * repeatY` spans 0..1 once from base to crest
// instead of wrapping the non-tiling waterline dampness gradient part-way up the wall.
export function createDamWallUVGenerator({ length = 1, height = 1, baseY = 0, minX = 0, thickness = 1, repeatY = 1, Vector2 } = {}) {
  const safeRepeatY = Math.max(1e-4, Number(repeatY) || 1);
  const invLen = 1 / Math.max(1e-4, length);
  const invH = 1 / (Math.max(1e-4, height) * safeRepeatY);
  const invT = 1 / Math.max(1e-4, thickness);
  const invFlatV = invT / safeRepeatY;
  const mkVec2 = Vector2 ? (u, v) => new Vector2(u, v) : (u, v) => ({ x: u, y: v });

  const capUv = (vertices, idx) => mkVec2(
    (vertices[idx * 3] - minX) * invT,
    (vertices[idx * 3 + 1] - baseY) * invH
  );
  const wallUv = (vertices, idx, flatY) => mkVec2(
    vertices[idx * 3 + 2] * invLen,
    flatY
      ? (vertices[idx * 3] - minX) * invFlatV
      : (vertices[idx * 3 + 1] - baseY) * invH
  );

  return {
    generateTopUV(_geometry, vertices, indexA, indexB, indexC) {
      return [capUv(vertices, indexA), capUv(vertices, indexB), capUv(vertices, indexC)];
    },
    generateSideWallUV(_geometry, vertices, indexA, indexB, indexC, indexD) {
      const ay = vertices[indexA * 3 + 1];
      const by = vertices[indexB * 3 + 1];
      const cy = vertices[indexC * 3 + 1];
      const dy = vertices[indexD * 3 + 1];
      const flatY = Math.max(Math.abs(ay - by), Math.abs(cy - dy), Math.abs(ay - dy)) < 1e-6;
      return [
        wallUv(vertices, indexA, flatY),
        wallUv(vertices, indexB, flatY),
        wallUv(vertices, indexC, flatY),
        wallUv(vertices, indexD, flatY)
      ];
    }
  };
}
