// Shared base-engine surface detail, foliage LOD, and resize/texture anti-aliasing module for FOGSPLIT.
// Pure helpers have no top-level Three.js import so they can be unit-tested directly in Node; Three.js builders accept `THREE`.

export const DETAIL_TIERS = Object.freeze({
  low: Object.freeze({
    detailTexSize: 512,
    maxDpr: 1.75,
    anisotropy: 8,
    msaaSamples: 2,
    crownDetail: 'low',
    withTrunks: true
  }),
  medium: Object.freeze({
    detailTexSize: 512,
    maxDpr: 2.0,
    anisotropy: 8,
    msaaSamples: 4,
    crownDetail: 'medium',
    withTrunks: true
  }),
  high: Object.freeze({
    detailTexSize: 512,
    maxDpr: 2.5,
    anisotropy: 16,
    msaaSamples: 4,
    crownDetail: 'high',
    withTrunks: true
  })
});

export const GROUND_DETAIL_CACHE_KEY = 'fogsplit-surface-detail-ground-v1';
export const FOLIAGE_DETAIL_CACHE_KEY = 'fogsplit-surface-detail-foliage-v1';

export const DEFAULT_MAX_BACKING_PIXELS = 3840 * 2160;
// Bound single-pass RGBA16F MSAA scene target to <= 16M color sample-pixels (~122 MiB RGBA16F color incl. resolved texture).
export const DEFAULT_MAX_SAMPLE_PIXELS = 16_000_000;
const smoothstep = (edge0, edge1, x) => {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function clampAnisotropy(desired, hardwareMax) {
  const hw = Number.isFinite(hardwareMax) && hardwareMax >= 1 ? Math.floor(hardwareMax) : 1;
  const req = Number.isFinite(desired) && desired >= 1 ? Math.floor(desired) : 1;
  return Math.max(1, Math.min(req, hw));
}

export function computeEffectivePixelRatio({
  dpr = 1,
  maxDpr = 2.0,
  width = 1280,
  height = 720,
  maxPixels = DEFAULT_MAX_BACKING_PIXELS
} = {}) {
  const safeDpr = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
  const safeMaxDpr = Number.isFinite(maxDpr) && maxDpr > 0 ? maxDpr : 1;
  const safeW = Math.max(1, Number.isFinite(width) ? width : 1);
  const safeH = Math.max(1, Number.isFinite(height) ? height : 1);
  let target = Math.min(safeDpr, safeMaxDpr);
  let capped = false;
  if (Number.isFinite(maxPixels) && maxPixels > 0) {
    const pixelCapDpr = Math.sqrt(maxPixels / (safeW * safeH));
    if (pixelCapDpr < target) {
      target = pixelCapDpr;
      capped = true;
    }
  }
  if (!capped) return target;
  // Floor when capped so quantized backing pixels never exceed maxPixels (including viewports > 4K at DPR 1).
  let quantized = Math.floor((target + 1e-12) * 100) / 100;
  if (safeW * safeH * quantized * quantized > maxPixels) {
    quantized = Math.floor(target * 100) / 100;
  }
  return quantized > 0 ? quantized : target;
}

const DEVICE_TIER_TO_DETAIL_QUALITY = Object.freeze({
  'desktop-max': 'high',
  'mobile-mid': 'medium',
  'mobile-ios': 'low',
  'mobile-low': 'low'
});

export function detailQualityFromDeviceTier(tier) {
  if (typeof tier !== 'string') return null;
  const normalized = tier.trim().toLowerCase();
  if (DETAIL_TIERS[normalized]) return normalized;
  return DEVICE_TIER_TO_DETAIL_QUALITY[normalized] || null;
}

const CROWN_DETAIL_RANK = Object.freeze({ low: 0, medium: 1, high: 2 });

export function clampCrownDetail(requested, maxDetail = 'medium') {
  const capKey = detailQualityFromDeviceTier(maxDetail);
  const cap = (capKey && DETAIL_TIERS[capKey]?.crownDetail) || 'medium';
  const reqKey = detailQualityFromDeviceTier(requested);
  const req = reqKey && DETAIL_TIERS[reqKey]?.crownDetail;
  if (!req) return cap;
  return CROWN_DETAIL_RANK[req] < CROWN_DETAIL_RANK[cap] ? req : cap;
}

// Steps MSAA sample count down (desired -> 4 -> 2 -> 0) before reducing native DPR so 4K/high-DPI displays keep full pixel sharpness.
export function resolveViewportMsaaSamples({
  desiredSamples = 0,
  backingPixels = 1,
  maxSamplePixels = DEFAULT_MAX_SAMPLE_PIXELS
} = {}) {
  const desired = Number.isFinite(desiredSamples) && desiredSamples > 0 ? Math.floor(desiredSamples) : 0;
  if (desired <= 0) return 0;
  const px = Math.max(1, Number.isFinite(backingPixels) ? backingPixels : 1);
  if (!Number.isFinite(maxSamplePixels) || maxSamplePixels <= 0) return desired;
  const candidates = [];
  for (const s of [desired, 4, 2, 0]) {
    if (s <= desired && !candidates.includes(s)) candidates.push(s);
  }
  for (const s of candidates) {
    // Single MSAA target holds `s` multisampled color samples plus 1 resolved color texture per backing pixel.
    const colorSamplesPerPixel = s > 0 ? s + 1 : 1;
    if (px * colorSamplesPerPixel <= maxSamplePixels) return s;
  }
  return 0;
}

export function resolveDeviceDetailBudget({
  quality = null,
  width = globalThis.innerWidth || 1280,
  dpr = globalThis.devicePixelRatio || 1,
  maxAnisotropy = 8,
  maxSamples = 4,
  isWebGL2 = true,
  coarsePointer = Boolean(globalThis.matchMedia?.('(pointer: coarse)').matches),
  memory = globalThis.navigator?.deviceMemory || 4,
  cores = globalThis.navigator?.hardwareConcurrency || 4
} = {}) {
  let tier = detailQualityFromDeviceTier(quality);
  if (!tier) {
    if (coarsePointer || width < 760 || memory <= 2 || cores <= 4) tier = (width < 760 || memory <= 2) ? 'low' : 'medium';
    else tier = (memory >= 8 && cores >= 8 && dpr <= 2.5) ? 'high' : 'medium';
  }
  const base = DETAIL_TIERS[tier];
  const hwSamples = isWebGL2 && Number.isFinite(maxSamples) && maxSamples > 0 ? Math.floor(maxSamples) : 0;
  return Object.freeze({
    tier,
    detailTexSize: base.detailTexSize,
    maxDpr: base.maxDpr,
    anisotropy: clampAnisotropy(base.anisotropy, maxAnisotropy),
    msaaSamples: isWebGL2 ? Math.min(base.msaaSamples, hwSamples) : 0,
    crownDetail: base.crownDetail,
    withTrunks: base.withTrunks
  });
}

// Smooth zoom-distance LOD cascade weights + continuous logarithmic zoom octave.
// Fades cleanly to 0 at city-wide scale (d >= 22) to prevent distant shimmer, and crossfades fixed foliage octaves without sliding.
export function computeZoomLodWeights(cameraDist, { distanceScale = 1 } = {}) {
  const safeScale = Number.isFinite(distanceScale) && distanceScale > 0 ? distanceScale : 1;
  const d = Number.isFinite(cameraDist) && cameraDist >= 0 ? cameraDist / safeScale : 24;
  const macro = (1 - smoothstep(7.0, 21.0, d)) * (0.45 + 0.55 * smoothstep(0.08, 0.9, d));
  const mid = (1 - smoothstep(3.0, 14.0, d)) * (0.58 + 0.42 * smoothstep(0.02, 0.3, d));
  const micro = 1 - smoothstep(1.05, 5.8, d);
  const foliageMid = 1 - smoothstep(2.8, 16.5, d);
  const foliageMicro = 1 - smoothstep(0.9, 6.2, d);
  const foliageClose = 1 - smoothstep(0.12, 1.8, d);
  const detailScale = 1 - smoothstep(2.8, 22.0, d);
  const clampedFreq = Math.max(1, Math.min(512, 16.0 / Math.max(d, 0.015)));
  const zoomOctave = Math.log2(clampedFreq);
  return {
    cameraDist: d,
    macro,
    mid,
    micro,
    foliageMid,
    foliageMicro,
    foliageClose,
    detailScale,
    zoomOctave
  };
}

// Octave-invariant Nyquist filter and endpoint-smooth cascade weights (mirrors buildGroundDetailShader GLSL exactly).
export const OCTAVE_CHANNEL_GAINS = Object.freeze({
  macro: 0.72,
  blade: 1.12,
  grain: 0.96,
  height: 1.15
});

export function computeOctaveCascadeWeights(zoomOctave, { zoomEnv = 1, baseScale = 1, footprint = 0 } = {}) {
  const safeOct = Number.isFinite(zoomOctave) ? zoomOctave : 0;
  const safeEnv = Number.isFinite(zoomEnv) ? Math.max(0, zoomEnv) : 0;
  const safeScale = Number.isFinite(baseScale) && baseScale > 0 ? baseScale : 1;
  const safeFp = Number.isFinite(footprint) && footprint >= 0 ? footprint : 0;
  const oct0 = Math.floor(safeOct);
  const frac = safeOct - oct0;
  const blend = smoothstep(0, 1, frac);
  const aa = oct => 1 - smoothstep(0.32, 0.86, Math.pow(2, oct) * safeScale * safeFp);
  return [
    { octave: oct0, weight: 0.5 * (1 - blend) * aa(oct0) * safeEnv },
    { octave: oct0 + 1, weight: 0.5 * aa(oct0 + 1) * safeEnv },
    { octave: oct0 + 2, weight: 0.5 * blend * aa(oct0 + 2) * safeEnv }
  ];
}

// --- Toroidally seamless periodic noise & procedural detail texture painters (pure Uint8ClampedArray) ---

function hashGrid(ix, iy, period, seed) {
  const wx = ((ix % period) + period) % period;
  const wy = ((iy % period) + period) % period;
  let h = (Math.imul(wx, 374761393) + Math.imul(wy, 668265263) + Math.imul(seed, 1442695041)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function periodicNoise(u, v, period, seed) {
  const x = u * period;
  const y = v * period;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const sy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const a = hashGrid(ix, iy, period, seed);
  const b = hashGrid(ix + 1, iy, period, seed);
  const c = hashGrid(ix, iy + 1, period, seed);
  const d = hashGrid(ix + 1, iy + 1, period, seed);
  return (a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy;
}

function clampByte(v) {
  return v < 0 ? 0 : v > 255 ? 255 : (v + 0.5) | 0;
}

// Packs 4 seamlessly tileable channels:
// R = macro meadow clumps, G = crisp mip-resilient grass blade tufts, B = soil/basalt/asphalt mineral grain, A = composite micro-height.
export function paintSeamlessGrassDetail(size = 256, seed = 202678) {
  const n = Math.max(32, size | 0);
  const data = new Uint8ClampedArray(n * n * 4);
  const scale = n / 512;

  for (let y = 0; y < n; y++) {
    const v = y / n;
    for (let x = 0; x < n; x++) {
      const u = x / n;
      const macro = periodicNoise(u, v, 2, seed + 11) * 0.46
        + periodicNoise(u, v, 5, seed + 23) * 0.36
        + periodicNoise(u, v, 10, seed + 37) * 0.18;
      const turf = periodicNoise(u, v, 8, seed + 53) * 0.48
        + periodicNoise(u, v, 18, seed + 71) * 0.34
        + periodicNoise(u, v, 36, seed + 89) * 0.18;
      const grain = periodicNoise(u, v, 6, seed + 101) * 0.36
        + periodicNoise(u, v, 16, seed + 131) * 0.38
        + periodicNoise(u, v, 36, seed + 163) * 0.26;
      const o = (y * n + x) * 4;
      data[o] = clampByte(24 + macro * 208);
      data[o + 1] = clampByte(58 + turf * 134);
      data[o + 2] = clampByte(36 + grain * 184);
      data[o + 3] = 128;
    }
  }

  const rnd = makeRng(seed + 409);
  const wrap = i => ((i % n) + n) % n;

  // Stamp bold, mip-resilient organic grass tuft clusters into G (2px blade width so detail survives mip levels 1-3)
  const tuftCount = Math.max(110, Math.round(1500 * scale * scale));
  const strokeScale = Math.max(0.58, scale);
  for (let t = 0; t < tuftCount; t++) {
    const cx = rnd() * n;
    const cy = rnd() * n;
    const blades = 4 + ((rnd() * 3) | 0);
    const rootDark = 34 + rnd() * 28;
    const rootRad = n >= 256 ? 2 : 1;
    for (let dy = -rootRad; dy <= rootRad; dy++) {
      for (let dx = -rootRad; dx <= rootRad; dx++) {
        const dist = Math.hypot(dx, dy);
        if (dist > rootRad + 0.3) continue;
        const falloff = 1 - dist / (rootRad + 0.6);
        const o = (wrap((cy | 0) + dy) * n + wrap((cx | 0) + dx)) * 4;
        data[o + 1] = clampByte(data[o + 1] - rootDark * falloff);
      }
    }
    for (let b = 0; b < blades; b++) {
      const ang = rnd() * Math.PI * 2;
      const len = (7.5 + rnd() * 11.5) * strokeScale;
      const bend = (rnd() - 0.5) * 1.1;
      const tipBoost = 56 + rnd() * 58;
      const steps = Math.max(4, Math.ceil(len * 1.3));
      const dx0 = Math.cos(ang);
      const dy0 = Math.sin(ang);
      const pxPerp = -dy0;
      const pyPerp = dx0;
      for (let s = 1; s <= steps; s++) {
        const frac = s / steps;
        const curve = bend * frac * frac * len * 0.36;
        const fx = cx + dx0 * len * frac + pxPerp * curve;
        const fy = cy + dy0 * len * frac + pyPerp * curve;
        const px = wrap(Math.round(fx));
        const py = wrap(Math.round(fy));
        const o = (py * n + px) * 4;
        const delta = -14 + frac * (tipBoost + 18);
        data[o + 1] = clampByte(data[o + 1] + delta * 0.78);
        // Second blade pixel for mip-resilient fullness + shadow edge beside blade
        const bx = wrap(Math.round(fx + pxPerp * 0.9));
        const by = wrap(Math.round(fy + pyPerp * 0.9));
        const bo = (by * n + bx) * 4;
        data[bo + 1] = clampByte(data[bo + 1] + delta * 0.45);
        const sx = wrap(Math.round(fx - pxPerp * 1.4));
        const sy = wrap(Math.round(fy - pyPerp * 1.4));
        const so = (sy * n + sx) * 4;
        data[so + 1] = clampByte(data[so + 1] - 14 * frac);
      }
    }
  }

  // Stamp soil clods & mineral aggregate speckles into B
  const fleckCount = Math.max(110, Math.round(1800 * scale * scale));
  for (let i = 0; i < fleckCount; i++) {
    const px = (rnd() * n) | 0;
    const py = (rnd() * n) | 0;
    const sign = rnd() < 0.5 ? 1 : -1;
    const mag = 24 + rnd() * 40;
    const o = (py * n + px) * 4;
    data[o + 2] = clampByte(data[o + 2] + sign * mag);
    const o2 = (py * n + wrap(px + 1)) * 4;
    data[o2 + 2] = clampByte(data[o2 + 2] + sign * mag * 0.55);
  }

  // Build strong composite heightfield in A
  for (let i = 0; i < data.length; i += 4) {
    data[i + 3] = clampByte(data[i] * 0.28 + data[i + 1] * 0.56 + data[i + 2] * 0.16);
  }
  return data;
}

// Packs 4 seamlessly tileable foliage canopy channels:
// R = layered pointed leaf silhouettes, G = dappled canopy open-vs-pocket factor, B = warm/cool chlorophyll shift, A = leaf relief height.
export function paintSeamlessLeafDetail(size = 256, seed = 202699) {
  const n = Math.max(32, size | 0);
  const data = new Uint8ClampedArray(n * n * 4);
  const scale = n / 512;

  // Deep interior canopy shadow pockets so outer leaf rosettes pop crisply even on 25-45px crowns
  for (let y = 0; y < n; y++) {
    const v = y / n;
    for (let x = 0; x < n; x++) {
      const u = x / n;
      const bough = periodicNoise(u, v, 3, seed + 17) * 0.58 + periodicNoise(u, v, 7, seed + 41) * 0.42;
      const o = (y * n + x) * 4;
      data[o] = clampByte(34 + bough * 56);
      data[o + 1] = clampByte(18 + bough * 74);
      data[o + 2] = clampByte(56 + bough * 64);
      data[o + 3] = clampByte(14 + bough * 44);
    }
  }

  const rnd = makeRng(seed + 733);
  const wrap = i => ((i % n) + n) % n;

  // 3 depth layers of bold pointed tropical/neem/banyan leaf rosettes (larger bold leaves survive mip 2-3 cleanly)
  const layers = [
    { rosettes: 165, leaves: [5, 7], len: [12.0, 21.0], wid: [4.8, 8.2], r: [86, 120], g: [104, 152], b: [62, 114], h: [86, 134] },
    { rosettes: 195, leaves: [4, 7], len: [10.0, 18.0], wid: [4.0, 7.0], r: [132, 178], g: [168, 218], b: [108, 178], h: [148, 200] },
    { rosettes: 185, leaves: [4, 6], len: [8.0, 14.5], wid: [3.2, 5.8], r: [182, 244], g: [218, 255], b: [168, 252], h: [206, 252] }
  ];

  const leafScale = Math.max(0.58, scale);
  for (const layer of layers) {
    const count = Math.max(20, Math.round(layer.rosettes * scale * scale));
    for (let c = 0; c < count; c++) {
      const rx = rnd() * n;
      const ry = rnd() * n;
      const leafN = layer.leaves[0] + ((rnd() * (layer.leaves[1] - layer.leaves[0] + 1)) | 0);
      const baseAngle = rnd() * Math.PI * 2;
      const clusterHue = layer.b[0] + rnd() * (layer.b[1] - layer.b[0]);
      for (let l = 0; l < leafN; l++) {
        const ang = baseAngle + (l / leafN) * Math.PI * 2 + (rnd() - 0.5) * 0.52;
        const halfLen = (layer.len[0] + rnd() * (layer.len[1] - layer.len[0])) * 0.5 * leafScale;
        const halfWid = (layer.wid[0] + rnd() * (layer.wid[1] - layer.wid[0])) * 0.5 * leafScale;
        const cosA = Math.cos(ang);
        const sinA = Math.sin(ang);
        const cx = rx + cosA * halfLen * 0.72;
        const cy = ry + sinA * halfLen * 0.72;
        const rad = Math.ceil(Math.max(halfLen, halfWid)) + 1;
        const leafR = layer.r[0] + rnd() * (layer.r[1] - layer.r[0]);
        const leafG = layer.g[0] + rnd() * (layer.g[1] - layer.g[0]);
        const leafH = layer.h[0] + rnd() * (layer.h[1] - layer.h[0]);

        for (let dy = -rad; dy <= rad; dy++) {
          for (let dx = -rad; dx <= rad; dx++) {
            const lx = dx * cosA + dy * sinA;
            const ly = -dx * sinA + dy * cosA;
            const u = lx / Math.max(1, halfLen);
            if (Math.abs(u) > 1) continue;
            const taper = Math.max(0.22, 1.0 - 0.58 * u * u);
            const v = ly / Math.max(0.8, halfWid * taper);
            const r2 = u * u + v * v;
            if (r2 > 1.0) continue;

            const px = wrap(Math.round(cx + dx));
            const py = wrap(Math.round(cy + dy));
            const o = (py * n + px) * 4;
            const midrib = Math.exp(-v * v * 12) * 18;
            const tipLight = u * 20;
            const edgeRim = r2 > 0.70 ? -34 * ((r2 - 0.70) / 0.30) : 0;
            const hVal = clampByte(leafH + (1 - r2) * 16 + midrib * 0.5);
            if (hVal >= data[o + 3] - 8) {
              data[o] = clampByte(leafR + midrib + tipLight + edgeRim);
              data[o + 1] = clampByte(leafG + (1 - r2) * 12 + edgeRim * 0.7);
              data[o + 2] = clampByte(clusterHue + tipLight);
              data[o + 3] = hVal;
            }
          }
        }
      }
    }
  }
  return data;
}

// --- Pure organic multi-lobe botanical canopy geometry builder (unit-testable in Node) ---

const CROWN_PRESETS = Object.freeze({
  low: Object.freeze({
    lobes: [
      { cx: 0.0, cy: 0.16, cz: 0.0, rx: 0.76, ry: 0.70, rz: 0.76, segW: 6, segH: 4 },
      { cx: -0.44, cy: -0.05, cz: 0.26, rx: 0.52, ry: 0.44, rz: 0.52, segW: 5, segH: 4 },
      { cx: 0.46, cy: 0.0, cz: -0.24, rx: 0.50, ry: 0.44, rz: 0.50, segW: 5, segH: 4 }
    ]
  }),
  medium: Object.freeze({
    lobes: [
      { cx: 0.0, cy: 0.18, cz: 0.0, rx: 0.76, ry: 0.70, rz: 0.76, segW: 7, segH: 5 },
      { cx: -0.46, cy: -0.05, cz: 0.28, rx: 0.52, ry: 0.44, rz: 0.50, segW: 6, segH: 4 },
      { cx: 0.48, cy: 0.02, cz: 0.20, rx: 0.50, ry: 0.44, rz: 0.48, segW: 6, segH: 4 },
      { cx: 0.04, cy: -0.04, cz: -0.48, rx: 0.52, ry: 0.45, rz: 0.50, segW: 6, segH: 4 }
    ]
  }),
  high: Object.freeze({
    lobes: [
      { cx: 0.0, cy: 0.18, cz: 0.0, rx: 0.76, ry: 0.70, rz: 0.76, segW: 8, segH: 5 },
      { cx: -0.48, cy: -0.06, cz: 0.28, rx: 0.52, ry: 0.45, rz: 0.50, segW: 6, segH: 4 },
      { cx: 0.48, cy: 0.02, cz: 0.22, rx: 0.50, ry: 0.44, rz: 0.48, segW: 6, segH: 4 },
      { cx: 0.06, cy: -0.05, cz: -0.48, rx: 0.52, ry: 0.45, rz: 0.50, segW: 6, segH: 4 },
      { cx: -0.18, cy: 0.44, cz: -0.14, rx: 0.42, ry: 0.36, rz: 0.42, segW: 6, segH: 4 }
    ]
  })
});

// Builds merged positions, soft volumetric normals, baked canopy-AO vertex colors, and triangle indices.
export function planFoliageCrownGeometryData(detail = 'medium') {
  const preset = CROWN_PRESETS[detail] || CROWN_PRESETS.medium;
  const positions = [];
  const normals = [];
  const colors = [];
  const indices = [];

  for (let li = 0; li < preset.lobes.length; li++) {
    const { cx, cy, cz, rx, ry, rz, segW, segH } = preset.lobes[li];
    const baseVertex = positions.length / 3;

    for (let iy = 0; iy <= segH; iy++) {
      const phi = (iy / segH) * Math.PI;
      const sinP = Math.sin(phi);
      const cosP = Math.cos(phi);
      for (let ix = 0; ix <= segW; ix++) {
        const theta = (ix / segW) * Math.PI * 2;
        const ux = sinP * Math.cos(theta);
        const uy = cosP;
        const uz = sinP * Math.sin(theta);

        // Organic ruffled botanical displacement so lobes read as leafy crowns rather than smooth spheres
        const ruffle = 1
          + 0.16 * Math.sin(ux * 3.8 + uy * 3.1 + li * 1.9) * Math.cos(uz * 3.6 - ux * 2.5)
          + 0.09 * Math.sin(uy * 5.8 + uz * 4.9 + li * 0.7);
        const px = cx + ux * rx * ruffle;
        const py = cy + uy * ry * ruffle;
        const pz = cz + uz * rz * ruffle;
        positions.push(px, py, pz);

        // Blend local lobe normal with whole-crown outward normal to eliminate lobe crease artifacts
        const cLen = Math.hypot(px, py + 0.12, pz) || 1;
        const nx = ux * 0.52 + (px / cLen) * 0.48;
        const ny = uy * 0.52 + ((py + 0.12) / cLen) * 0.48;
        const nz = uz * 0.52 + (pz / cLen) * 0.48;
        const nLen = Math.hypot(nx, ny, nz) || 1;
        normals.push(nx / nLen, ny / nLen, nz / nLen);

        // Baked canopy ambient occlusion & sunlit crown gradient (multiplies cleanly with instanceColor)
        const heightNorm = Math.max(0, Math.min(1, (py + 0.58) / 1.48));
        const radial = Math.min(1, Math.hypot(px, pz) / 1.05);
        const ao = 0.60 + heightNorm * 0.38 + radial * 0.10;
        const warmR = Math.min(1.12, ao * (0.97 + heightNorm * 0.08));
        const warmG = Math.min(1.14, ao * (1.0 + heightNorm * 0.06));
        const warmB = Math.min(1.06, ao * (0.94 + (1 - heightNorm) * 0.04));
        colors.push(warmR, warmG, warmB);
      }
    }

    const row = segW + 1;
    for (let iy = 0; iy < segH; iy++) {
      for (let ix = 0; ix < segW; ix++) {
        const a = baseVertex + iy * row + ix;
        const b = a + 1;
        const c = a + row;
        const d = c + 1;
        if (iy > 0) indices.push(a, b, c);
        if (iy < segH - 1) indices.push(b, d, c);
      }
    }
  }

  return {
    positions: Float32Array.from(positions),
    normals: Float32Array.from(normals),
    colors: Float32Array.from(colors),
    indices: Uint16Array.from(indices),
    lobeCount: preset.lobes.length,
    triangleCount: indices.length / 3
  };
}

// Pure JS mirrors of the DPR-invariant normal perturbation and inverse-transpose normal transform (unit-tested in Node).
export function transformNormalMat3(cols, normal) {
  const [c0, c1, c2] = cols;
  const sq0 = Math.max(c0[0] * c0[0] + c0[1] * c0[1] + c0[2] * c0[2], 1e-12);
  const sq1 = Math.max(c1[0] * c1[0] + c1[1] * c1[1] + c1[2] * c1[2], 1e-12);
  const sq2 = Math.max(c2[0] * c2[0] + c2[1] * c2[1] + c2[2] * c2[2], 1e-12);
  const nx = normal[0] / sq0;
  const ny = normal[1] / sq1;
  const nz = normal[2] / sq2;
  const ox = c0[0] * nx + c1[0] * ny + c2[0] * nz;
  const oy = c0[1] * nx + c1[1] * ny + c2[1] * nz;
  const oz = c0[2] * nx + c1[2] * ny + c2[2] * nz;
  const len = Math.hypot(ox, oy, oz) || 1;
  return [ox / len, oy / len, oz / len];
}

export function perturbSurfaceNormal({ sx, sy, surfNorm, dhx, dhy, worldHeightScale, frontFacing = true }) {
  const lenSx = Math.hypot(sx[0], sx[1], sx[2]);
  const lenSy = Math.hypot(sy[0], sy[1], sy[2]);
  const px = Math.max(lenSx, lenSy);
  const safePx = Math.max(px, 1e-7);
  const sxN = [sx[0] / safePx, sx[1] / safePx, sx[2] / safePx];
  const syN = [sy[0] / safePx, sy[1] / safePx, sy[2] / safePx];
  const dhxW = (dhx / safePx) * worldHeightScale;
  const dhyW = (dhy / safePx) * worldHeightScale;
  const cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0]
  ];
  const r1 = cross(syN, surfNorm);
  const r2 = cross(surfNorm, sxN);
  const det = sxN[0] * r1[0] + sxN[1] * r1[1] + sxN[2] * r1[2];
  const absDet = Math.abs(det);
  const signedDet = det * (frontFacing ? 1 : -1);
  const detSign = signedDet < 0 ? -1 : 1;
  const grad = [
    detSign * (dhxW * r1[0] + dhyW * r2[0]),
    detSign * (dhxW * r1[1] + dhyW * r2[1]),
    detSign * (dhxW * r1[2] + dhyW * r2[2])
  ];
  const cand = [
    absDet * surfNorm[0] - grad[0],
    absDet * surfNorm[1] - grad[1],
    absDet * surfNorm[2] - grad[2]
  ];
  const candLen = Math.hypot(cand[0], cand[1], cand[2]);
  const valid = px >= 1e-7 && absDet >= 1e-5 && worldHeightScale >= 1e-7 && candLen >= 1e-7 ? 1 : 0;
  const pert = [cand[0] / Math.max(candLen, 1e-7), cand[1] / Math.max(candLen, 1e-7), cand[2] / Math.max(candLen, 1e-7)];
  const out = [
    surfNorm[0] + (pert[0] - surfNorm[0]) * valid,
    surfNorm[1] + (pert[1] - surfNorm[1]) * valid,
    surfNorm[2] + (pert[2] - surfNorm[2]) * valid
  ];
  const outLen = Math.hypot(out[0], out[1], out[2]) || 1;
  return [out[0] / outLen, out[1] / outLen, out[2] / outLen];
}

// --- Reusable GLSL shader injections (Three.js 0.170.0 MeshStandardMaterial) ---

// Inverse-transpose normal transform matching Three.js's squared-column scale compensation for non-uniform scale.
const GLSL_TRANSFORM_NORMAL = `
vec3 sdTransformNormalMat3( mat3 m, vec3 n ) {
  vec3 sq = max( vec3( dot( m[ 0 ], m[ 0 ] ), dot( m[ 1 ], m[ 1 ] ), dot( m[ 2 ], m[ 2 ] ) ), vec3( 1e-12 ) );
  return m * ( n / sq );
}`;

// Branchless, DPR-invariant screen-space derivative normal perturbation (normalizes both surfPos and height derivatives by safePx).
const GLSL_PERTURB_NORMAL = `
vec3 sdPerturbNormal( vec3 surfPos, vec3 surfNorm, float heightVal, float worldHeightScale ) {
  vec3 sx = dFdx( surfPos );
  vec3 sy = dFdy( surfPos );
  float dhx = dFdx( heightVal );
  float dhy = dFdy( heightVal );
  float px = max( length( sx ), length( sy ) );
  float safePx = max( px, 1e-7 );
  vec3 sxN = sx / safePx;
  vec3 syN = sy / safePx;
  float dhxW = ( dhx / safePx ) * worldHeightScale;
  float dhyW = ( dhy / safePx ) * worldHeightScale;
  vec3 r1 = cross( syN, surfNorm );
  vec3 r2 = cross( surfNorm, sxN );
  float det = dot( sxN, r1 );
  float absDet = abs( det );
  float signedDet = det * ( float( gl_FrontFacing ) * 2.0 - 1.0 );
  float detSign = signedDet < 0.0 ? -1.0 : 1.0;
  vec3 grad = detSign * ( dhxW * r1 + dhyW * r2 );
  vec3 candidate = absDet * surfNorm - grad;
  float candLen = length( candidate );
  vec3 perturbed = candidate / max( candLen, 1e-7 );
  float valid = step( 1e-7, px ) * step( 1e-5, absDet ) * step( 1e-7, worldHeightScale ) * step( 1e-7, candLen );
  return normalize( mix( surfNorm, perturbed, valid ) );
}`;

export function buildGroundDetailShader(shader, sharedUniforms, options = {}) {
  const {
    baseScale = 1.0,
    grassStrength = 1.25,
    grainStrength = 0.42,
    bumpStrength = 0.78,
    slopeRelief = 0.85
  } = options;

  shader.uniforms.uSdDetailMap = sharedUniforms.grassDetailMap;
  shader.uniforms.uSdZoomWeights = sharedUniforms.groundZoomWeights;
  shader.uniforms.uSdZoomOctave = sharedUniforms.groundZoomOctave;
  shader.uniforms.uSdGroundParams = {
    value: { x: baseScale, y: grassStrength, z: grainStrength, w: bumpStrength }
  };
  shader.uniforms.uSdSlopeRelief = { value: slopeRelief };

  shader.vertexShader = shader.vertexShader
    .replace(
      '#include <common>',
      `#include <common>
varying vec3 vSdWorldPos;
varying vec3 vSdWorldNormal;
${GLSL_TRANSFORM_NORMAL}`
    )
    .replace(
      '#include <beginnormal_vertex>',
      `#include <beginnormal_vertex>
vec3 sdWorldNorm = objectNormal;
#ifdef USE_INSTANCING
  sdWorldNorm = sdTransformNormalMat3( mat3( instanceMatrix ), sdWorldNorm );
#endif
vSdWorldNormal = normalize( sdTransformNormalMat3( mat3( modelMatrix ), sdWorldNorm ) );`
    )
    .replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
vec4 sdWp = vec4( transformed, 1.0 );
#ifdef USE_INSTANCING
  sdWp = instanceMatrix * sdWp;
#endif
sdWp = modelMatrix * sdWp;
vSdWorldPos = sdWp.xyz;`
    );

  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
uniform sampler2D uSdDetailMap;
uniform vec4 uSdZoomWeights;
uniform float uSdZoomOctave;
uniform vec4 uSdGroundParams;
uniform float uSdSlopeRelief;
varying vec3 vSdWorldPos;
varying vec3 vSdWorldNormal;
${GLSL_PERTURB_NORMAL}
vec2 sdOctaveUv( vec2 coord, float octaveIndex, float baseScale ) {
  float ang = octaveIndex * 1.13;
  float ca = cos( ang );
  float sa = sin( ang );
  vec2 rot = mat2( ca, -sa, sa, ca ) * coord;
  vec2 shift = fract( vec2( octaveIndex * 0.371, octaveIndex * 0.619 ) );
  return rot * ( exp2( octaveIndex ) * baseScale ) + shift;
}
float sdOctaveAA( float octaveIndex, float baseScale, float footprint ) {
  return 1.0 - smoothstep( 0.32, 0.86, exp2( octaveIndex ) * baseScale * footprint );
}`
    )
    .replace(
      '#include <color_fragment>',
      `#include <color_fragment>
float sdMicroHeight = 0.5;
float sdRoughDelta = 0.0;
float sdBumpAmt = 0.0;
{
  float sdScale = uSdGroundParams.x;
  vec3 sdBase = diffuseColor.rgb;
  float sdLum = dot( sdBase, vec3( 0.2126, 0.7152, 0.0722 ) );

  // Smooth linear-space detector for lush green vegetation AND dry Deccan hill grassland / olive scrub
  float sdGreenDom = ( sdBase.g - max( sdBase.r * 0.88, sdBase.b * 1.12 ) ) / max( sdLum + 0.035, 0.035 );
  float sdOliveWarm = ( ( sdBase.g - sdBase.b ) / max( sdBase.g + sdBase.b + 0.025, 0.025 ) )
                    * smoothstep( -0.02, 0.12, sdBase.g - sdBase.r * 0.72 );
  float sdLushMask = clamp( smoothstep( 0.0, 0.22, sdGreenDom ) * 0.92 + smoothstep( 0.14, 0.48, sdOliveWarm ) * 0.74, 0.0, 1.0 );

  // Warm earthy/ochre hillside dry grass & scrub (e.g. post-monsoon Vetal Tekdi / Sahyadri slopes)
  float sdWarmEarth = ( ( sdBase.r + sdBase.g ) * 0.5 - sdBase.b ) / max( sdLum + 0.04, 0.04 );
  float sdHillHeight = smoothstep( 0.22, 0.52, vSdWorldPos.y );
  float sdDryGrass = smoothstep( 0.16, 0.46, sdWarmEarth ) * ( 0.42 + sdHillHeight * 0.58 );

  // Ascending-edge smoothstep for underwater fade (GLSL ES requires edge0 < edge1)
  float sdWaterMask = clamp(
    ( 1.0 - smoothstep( -0.045, -0.01, vSdWorldPos.y ) ) +
    smoothstep( 0.008, 0.065, sdBase.b - sdBase.g * 0.96 ),
    0.0, 1.0
  );
  float sdDryLand = 1.0 - sdWaterMask;
  float sdVegMask = clamp( max( sdLushMask, sdDryGrass * 0.78 ), 0.0, 1.0 ) * sdDryLand;

  // Steep-slope anti-stretch coordinate blend for hillsides and embankments
  float sdSlope = 1.0 - clamp( abs( vSdWorldNormal.y ), 0.0, 1.0 );
  float sdSlopeMix = smoothstep( 0.14, 0.52, sdSlope ) * uSdSlopeRelief;
  vec2 sdHorizXZ = vSdWorldPos.xz;
  vec2 sdSideUV = vec2( vSdWorldPos.x * 0.7071 + vSdWorldPos.z * 0.7071, vSdWorldPos.y * 2.4 );
  vec2 sdCoord = mix( sdHorizXZ, sdSideUV, sdSlopeMix * 0.68 );

  // Continuous C1-seamless logarithmic zoom-octave cascade:
  // Uniform-only branch keeps texture2D strictly inside uniform control flow across shorelines.
  float sdFootprint = max( length( fwidth( sdCoord ) ), 1e-6 );
  if ( uSdZoomWeights.w > 0.0 ) {
    float sdZoomEnv = uSdZoomWeights.w;
    float oct0 = floor( uSdZoomOctave );
    float blend = smoothstep( 0.0, 1.0, fract( uSdZoomOctave ) );
    float oct1 = oct0 + 1.0;
    float oct2 = oct0 + 2.0;

    vec4 s0 = texture2D( uSdDetailMap, sdOctaveUv( sdCoord, oct0, sdScale ) );
    vec4 s1 = texture2D( uSdDetailMap, sdOctaveUv( sdCoord, oct1, sdScale ) );
    vec4 s2 = texture2D( uSdDetailMap, sdOctaveUv( sdCoord, oct2, sdScale ) );

    float w0 = 0.5 * ( 1.0 - blend ) * sdOctaveAA( oct0, sdScale, sdFootprint ) * sdZoomEnv * sdDryLand;
    float w1 = 0.5 * sdOctaveAA( oct1, sdScale, sdFootprint ) * sdZoomEnv * sdDryLand;
    float w2 = 0.5 * blend * sdOctaveAA( oct2, sdScale, sdFootprint ) * sdZoomEnv * sdDryLand;

    // Identical channel gains across all octaves guarantee exact C1 continuity at integer octave boundaries
    vec4 sdSig = ( s0 - 0.5 ) * w0 + ( s1 - 0.5 ) * w1 + ( s2 - 0.5 ) * w2;
    float macroSig = sdSig.r * ${OCTAVE_CHANNEL_GAINS.macro.toFixed(2)};
    float bladeSig = sdSig.g * ${OCTAVE_CHANNEL_GAINS.blade.toFixed(2)};
    float grainSig = sdSig.b * ${OCTAVE_CHANNEL_GAINS.grain.toFixed(2)};
    float hMix = sdSig.a * ${OCTAVE_CHANNEL_GAINS.height.toFixed(2)};

    float grassSignal = macroSig * 0.58 + bladeSig * 1.18;
    float grassAmp = sdVegMask * uSdGroundParams.y;
    vec3 lushTipTint = vec3( 0.14, 0.22, -0.02 );
    vec3 dryTipTint  = vec3( 0.16, 0.14, 0.02 );
    vec3 tipColor = mix( dryTipTint, lushTipTint, sdLushMask );
    vec3 grassTint = grassSignal > 0.0
      ? tipColor * grassSignal
      : vec3( 0.16, 0.11, 0.07 ) * grassSignal;

    float rockAmp = ( 1.0 - sdLushMask * 0.68 ) * ( uSdGroundParams.z + sdSlopeMix * 0.55 ) * sdDryLand;

    float lumaMod = 1.0 + grassSignal * grassAmp * 0.92 + grainSig * rockAmp * 0.82;
    diffuseColor.rgb = max( vec3( 0.004 ), diffuseColor.rgb * clamp( lumaMod, 0.48, 1.62 ) + grassTint * grassAmp * ( 0.26 + sdLum * 1.35 ) );

    sdMicroHeight = 0.5 + hMix;
    float wVis = min( 1.0, ( w0 + w1 + w2 ) * 1.25 );
    // Physical world-space bump height scaled to dominant octave wavelength (DPR-invariant & C1 smooth)
    float sdWorldLambda = 1.0 / max( exp2( uSdZoomOctave + 1.0 ) * sdScale, 1e-4 );
    sdBumpAmt = uSdGroundParams.w * 0.22 * sdWorldLambda * sdDryLand * ( 0.42 + sdVegMask * 0.68 + sdSlopeMix * 0.65 ) * wVis;
    sdRoughDelta = -grassSignal * grassAmp * 0.16 + ( 0.5 - sdMicroHeight ) * 0.10 * sdDryLand;
  }
}`
    )
    .replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
roughnessFactor = clamp( roughnessFactor + sdRoughDelta, min( roughnessFactor, 0.22 ), max( roughnessFactor, 0.99 ) );`
    )
    .replace(
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>
normal = sdPerturbNormal( -vViewPosition, normal, sdMicroHeight, sdBumpAmt );`
    );

  return shader;
}

export function buildFoliageDetailShader(shader, sharedUniforms, options = {}) {
  const {
    leafScale = 1.0,
    leafContrast = 1.28,
    bumpStrength = 1.05,
    sunWarmth = 0.24
  } = options;

  shader.uniforms.uSdLeafMap = sharedUniforms.leafDetailMap;
  shader.uniforms.uSdFoliageWeights = sharedUniforms.foliageZoomWeights;
  shader.uniforms.uSdFoliageParams = {
    value: { x: leafScale, y: leafContrast, z: bumpStrength, w: sunWarmth }
  };

  shader.vertexShader = shader.vertexShader
    .replace(
      '#include <common>',
      `#include <common>
varying vec3 vSdLocalPos;
varying vec3 vSdLocalNormal;
varying vec3 vSdWorldNormal;
varying float vSdInstSeed;
varying float vSdCrownScale;
${GLSL_TRANSFORM_NORMAL}`
    )
    .replace(
      '#include <beginnormal_vertex>',
      `#include <beginnormal_vertex>
vSdLocalNormal = normalize( objectNormal );
vec3 sdFolNorm = objectNormal;
mat3 sdCrownWorldMat = mat3( modelMatrix );
#ifdef USE_INSTANCING
  sdFolNorm = sdTransformNormalMat3( mat3( instanceMatrix ), sdFolNorm );
  sdCrownWorldMat = sdCrownWorldMat * mat3( instanceMatrix );
#endif
vSdWorldNormal = normalize( sdTransformNormalMat3( mat3( modelMatrix ), sdFolNorm ) );
vSdCrownScale = ( length( sdCrownWorldMat[ 0 ] ) + length( sdCrownWorldMat[ 1 ] ) + length( sdCrownWorldMat[ 2 ] ) ) / 3.0;`
    )
    .replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
vSdLocalPos = transformed;
#ifdef USE_INSTANCING
  vSdInstSeed = fract( sin( dot( instanceMatrix[3].xz, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
#else
  vSdInstSeed = fract( sin( dot( modelMatrix[3].xz, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
#endif`
    );

  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
uniform sampler2D uSdLeafMap;
uniform vec4 uSdFoliageWeights;
uniform vec4 uSdFoliageParams;
varying vec3 vSdLocalPos;
varying vec3 vSdLocalNormal;
varying vec3 vSdWorldNormal;
varying float vSdInstSeed;
varying float vSdCrownScale;
${GLSL_PERTURB_NORMAL}
vec4 sdSampleLeafTriplanar( vec3 p, vec3 blend, float freq ) {
  vec4 tx = texture2D( uSdLeafMap, p.yz * freq );
  vec4 ty = texture2D( uSdLeafMap, p.xz * freq );
  vec4 tz = texture2D( uSdLeafMap, p.xy * freq );
  return tx * blend.x + ty * blend.y + tz * blend.z;
}`
    )
    .replace(
      '#include <color_fragment>',
      `#include <color_fragment>
float sdLeafHeight = 0.5;
float sdLeafRoughDelta = 0.0;
float sdLeafBump = 0.0;
{
  vec3 sdN = normalize( vSdLocalNormal );
  vec3 sdBlend = pow( abs( sdN ), vec3( 3.0 ) );
  sdBlend /= max( sdBlend.x + sdBlend.y + sdBlend.z, 1e-4 );
  vec3 sdP = vSdLocalPos + vec3( vSdInstSeed * 1.73, vSdInstSeed * 0.91, vSdInstSeed * 2.17 );

  float sdLocalPx = max( length( fwidth( vSdLocalPos ) ), 1e-5 );
  // Fixed sampling frequencies across 3 crossfaded detail octaves so leaves never slide across crowns during zoom
  float fA = 0.95 * uSdFoliageParams.x;
  float fB = 2.35 * uSdFoliageParams.x;
  float fC = 5.20 * uSdFoliageParams.x;

  // Hardware mipmaps handle sub-pixel filtering; shader fade only guards extreme distant crowns
  float wC = uSdFoliageWeights.z * ( 1.0 - smoothstep( 0.34, 0.86, fC * sdLocalPx ) );
  float wA = uSdFoliageWeights.x * ( 1.0 - 0.38 * wC ) * ( 1.0 - smoothstep( 0.42, 0.98, fA * sdLocalPx ) );
  float wB = uSdFoliageWeights.y * ( 1.0 - smoothstep( 0.38, 0.92, fB * sdLocalPx ) );

  // Sunlit crown gradient + cool shaded canopy underside
  float crownSun = smoothstep( -0.28, 0.85, vSdWorldNormal.y );
  diffuseColor.rgb *= mix( vec3( 0.78, 0.86, 0.86 ), vec3( 1.16, 1.14, 0.94 ), crownSun );

  // Uniform-only branches keep all triplanar texture2D calls in strictly uniform control flow
  if ( uSdFoliageWeights.x + uSdFoliageWeights.y + uSdFoliageWeights.z > 0.0 ) {
    vec4 sA = sdSampleLeafTriplanar( sdP, sdBlend, fA );
    vec4 sB = sdSampleLeafTriplanar( sdP + vec3( 0.41, 0.23, 0.67 ), sdBlend, fB );
    vec4 sC = vec4( 0.5 );
    if ( uSdFoliageWeights.z > 0.0 ) {
      sC = sdSampleLeafTriplanar( sdP + vec3( 0.79, 0.53, 0.19 ), sdBlend, fC );
    }
    float wSum = wA + wB + wC;

    float leafTone = ( sA.r - 0.5 ) * 0.86 * wA + ( sB.r - 0.5 ) * 0.72 * wB + ( sC.r - 0.5 ) * 0.68 * wC;
    float gap = mix( 1.0, 0.48 + sA.g * 0.64, wA )
              * mix( 1.0, 0.66 + sB.g * 0.46, wB * 0.9 )
              * mix( 1.0, 0.72 + sC.g * 0.38, wC * 0.85 );
    float hueWarm = ( sA.b - 0.5 ) * 0.76 * wA + ( sB.b - 0.5 ) * 0.60 * wB + ( sC.b - 0.5 ) * 0.54 * wC;

    float contrast = uSdFoliageParams.y;
    vec3 leafMod = vec3(
      1.0 + leafTone * 0.76 * contrast + hueWarm * 0.40,
      1.0 + leafTone * 0.88 * contrast + hueWarm * 0.18,
      1.0 + leafTone * 0.44 * contrast - hueWarm * 0.26
    );
    diffuseColor.rgb = max( vec3( 0.004 ), diffuseColor.rgb * clamp( leafMod, 0.42, 1.72 ) * gap );
    diffuseColor.rgb += vec3( 0.08, 0.11, 0.01 ) * crownSun * max( 0.0, leafTone ) * uSdFoliageParams.w * min( 1.0, wSum );

    sdLeafHeight = 0.5 + ( sA.a - 0.5 ) * 0.58 * wA + ( sB.a - 0.5 ) * 0.64 * wB + ( sC.a - 0.5 ) * 0.62 * wC;
    float activeFreq = ( wA * fA + wB * fB + wC * fC ) / max( wSum, 1e-4 );
    // Physical world-space leaf relief height scaled by crown radius and active leaf wavelength (DPR-invariant)
    sdLeafBump = uSdFoliageParams.z * min( 1.0, wSum * 0.92 ) * 0.36 * vSdCrownScale / max( activeFreq, 0.5 );
    sdLeafRoughDelta = -leafTone * 0.24 * contrast + ( 1.0 - gap ) * 0.14;
  }
}`
    )
    .replace(
      '#include <roughnessmap_fragment>',
      `#include <roughnessmap_fragment>
roughnessFactor = clamp( roughnessFactor + sdLeafRoughDelta, min( roughnessFactor, 0.48 ), max( roughnessFactor, 0.98 ) );`
    )
    .replace(
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>
normal = sdPerturbNormal( -vViewPosition, normal, sdLeafHeight, sdLeafBump );`
    );

  return shader;
}

// --- Three.js base-engine integration helpers ---

export function configureCrispTexture(texture, {
  THREE,
  anisotropy = 8,
  hardwareMaxAnisotropy = 16,
  repeatX = null,
  repeatY = null,
  srgb = null,
  clamp = false
} = {}) {
  if (!texture) return texture;
  texture.generateMipmaps = true;
  if (THREE) {
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    if (clamp) {
      texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
    } else if (repeatX != null || repeatY != null) {
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    }
    if (srgb === true && THREE.SRGBColorSpace !== undefined) texture.colorSpace = THREE.SRGBColorSpace;
    else if (srgb === false && THREE.NoColorSpace !== undefined) texture.colorSpace = THREE.NoColorSpace;
  }
  if (repeatX != null && repeatY != null && texture.repeat?.set) {
    texture.repeat.set(repeatX, repeatY);
  }
  texture.anisotropy = clampAnisotropy(anisotropy, hardwareMaxAnisotropy);
  if (texture.image || texture.source?.data) texture.needsUpdate = true;
  return texture;
}

export function createMultisampledComposerTarget({
  THREE,
  renderer,
  width,
  height,
  samples = 4,
  depthBuffer = true,
  stencilBuffer = false
}) {
  const isWebGL2 = Boolean(renderer?.capabilities?.isWebGL2);
  const hwMax = renderer?.capabilities?.maxSamples || 0;
  const effectiveSamples = isWebGL2 && samples > 0 ? Math.min(samples, hwMax) : 0;
  const dpr = renderer?.getPixelRatio?.() || 1;
  const targetW = Math.max(1, Math.floor((width || 1) * dpr));
  const targetH = Math.max(1, Math.floor((height || 1) * dpr));
  const opts = {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    type: THREE.HalfFloatType,
    depthBuffer,
    stencilBuffer
  };
  if (effectiveSamples > 0) opts.samples = effectiveSamples;
  const rt = new THREE.WebGLRenderTarget(targetW, targetH, opts);
  rt.userData = { ...(rt.userData || {}), msaaSamples: effectiveSamples };
  return rt;
}

// Restricts MSAA + depth strictly to EffectComposer's scene-pass target (readBuffer / renderTarget2), keeping
// writeBuffer (renderTarget1) single-sampled with no depth and disabling redundant swaps on the terminal OutputPass.
export function configureComposerSinglePassMsaa({
  THREE,
  composer,
  renderer,
  outputPass = null,
  width,
  height,
  samples = 4,
  maxSamplePixels = DEFAULT_MAX_SAMPLE_PIXELS
}) {
  const dpr = renderer?.getPixelRatio?.() || 1;
  const backingPixels = Math.max(1, Math.floor((width || 1) * dpr)) * Math.max(1, Math.floor((height || 1) * dpr));
  const budgetedSamples = resolveViewportMsaaSamples({ desiredSamples: samples, backingPixels, maxSamplePixels });
  const sceneTarget = createMultisampledComposerTarget({
    THREE,
    renderer,
    width,
    height,
    samples: budgetedSamples,
    depthBuffer: true,
    stencilBuffer: false
  });
  const effectiveSamples = sceneTarget.userData?.msaaSamples || 0;
  if (composer) {
    if (composer.renderTarget1) {
      composer.renderTarget1.samples = 0;
      composer.renderTarget1.depthBuffer = false;
      composer.renderTarget1.stencilBuffer = false;
    }
    composer.renderTarget2?.dispose?.();
    composer.renderTarget2 = sceneTarget;
    composer.readBuffer = sceneTarget;
    composer.writeBuffer = composer.renderTarget1;
  }
  if (outputPass) outputPass.needsSwap = false;
  return { sceneTarget, msaaSamples: effectiveSamples };
}

export function syncRendererResolution({
  renderer,
  composer,
  bloomPass,
  camera,
  width,
  height,
  dpr = globalThis.devicePixelRatio || 1,
  maxDpr = 2.0,
  maxPixels = DEFAULT_MAX_BACKING_PIXELS,
  msaaSamples = 0,
  maxSamplePixels = DEFAULT_MAX_SAMPLE_PIXELS
}) {
  const w = Math.max(1, Math.round(width || 1));
  const h = Math.max(1, Math.round(height || 1));
  const pixelRatio = computeEffectivePixelRatio({ dpr, maxDpr, width: w, height: h, maxPixels });
  const backingWidth = Math.max(1, Math.floor(w * pixelRatio));
  const backingHeight = Math.max(1, Math.floor(h * pixelRatio));
  const effectiveMsaaSamples = resolveViewportMsaaSamples({
    desiredSamples: msaaSamples,
    backingPixels: backingWidth * backingHeight,
    maxSamplePixels
  });
  renderer?.setPixelRatio?.(pixelRatio);
  renderer?.setSize?.(w, h, false);
  // EffectComposer.setSize() already sizes every pass (including bloomPass) in DPR-scaled backing pixels;
  // only size bloomPass directly (in backing pixels) when used standalone without a composer.
  if (composer) {
    const sceneTarget = composer.renderTarget2;
    if (sceneTarget && sceneTarget.samples !== effectiveMsaaSamples) {
      sceneTarget.samples = effectiveMsaaSamples;
      sceneTarget.userData = { ...(sceneTarget.userData || {}), msaaSamples: effectiveMsaaSamples };
      sceneTarget.dispose?.();
    }
    composer.setPixelRatio?.(pixelRatio);
    composer.setSize?.(w, h);
  } else {
    bloomPass?.setSize?.(backingWidth, backingHeight);
  }
  if (camera) {
    camera.aspect = w / h;
    camera.updateProjectionMatrix?.();
  }
  return { width: w, height: h, backingWidth, backingHeight, pixelRatio, msaaSamples: effectiveMsaaSamples };
}

export function createFoliageCrownGeometry({ THREE, detail = 'medium' }) {
  const data = planFoliageCrownGeometryData(detail);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(data.normals, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(data.colors, 3));
  geo.setIndex(new THREE.BufferAttribute(data.indices, 1));
  geo.computeBoundingSphere?.();
  return geo;
}

export function createFoliageTrunkGeometry({ THREE, detail = 'medium' }) {
  const radialSegs = detail === 'low' ? 4 : 5;
  return new THREE.CylinderGeometry(0.14, 0.24, 1, radialSegs, 1, true);
}

function makeDataTexture({ THREE, pixels, size, anisotropy, hardwareMaxAnisotropy }) {
  const tex = new THREE.DataTexture(pixels, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  if (THREE.NoColorSpace !== undefined) tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = clampAnisotropy(anisotropy, hardwareMaxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

const FOLIAGE_NAME_RE = /(leaf|leaves|foliage|canopy|crown|needle|bush|hedge|frond)/i;
const TRUNK_NAME_RE = /(trunk|bark|wood|oak|timber|stem|branch|log)/i;

function isFoliageMaterial(material, meshName = '') {
  const matName = String(material?.name || '');
  const mName = String(meshName || '');
  if (TRUNK_NAME_RE.test(matName) || TRUNK_NAME_RE.test(mName)) return false;
  if (FOLIAGE_NAME_RE.test(matName) || FOLIAGE_NAME_RE.test(mName)) return true;
  const col = material?.color;
  return Boolean(col && Number.isFinite(col.g) && col.g > col.r * 1.08 && col.g > col.b * 1.05);
}

// Preserves original onBeforeCompile source so Three.js's default customProgramCacheKey() never collides across distinct hooks.
function composeProgramCacheKey(material, prevCompile, prevKeyFn, tag) {
  const prevCompileSrc = typeof prevCompile === 'function' ? prevCompile.toString() : '';
  const wrapperSrc = material.onBeforeCompile.toString();
  return () => {
    const baseKey = typeof prevKeyFn === 'function' ? String(prevKeyFn.call(material)) : '';
    const parts = [];
    if (baseKey && baseKey !== wrapperSrc) parts.push(baseKey);
    if (prevCompileSrc && !parts.includes(prevCompileSrc)) parts.push(prevCompileSrc);
    parts.push(tag);
    return parts.join('|');
  };
}

const DEFAULT_BOTANICAL_GREENS = Object.freeze([
  '#2c6632', '#357437', '#3f813c', '#4b8d41',
  '#568a3b', '#26562d', '#3a7140', '#4d7e39'
]);

function makeNeutralPlaceholderTexture({ THREE }) {
  const neutral = new Uint8ClampedArray([128, 128, 128, 128]);
  const tex = new THREE.DataTexture(neutral, 1, 1, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  if (THREE.NoColorSpace !== undefined) tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function defaultDetailWorkerFactory() {
  if (typeof Worker !== 'function') return null;
  const workerUrl = new URL('./surface-detail-worker.js', import.meta.url);
  const selfSearch = new URL(import.meta.url).search;
  if (selfSearch) workerUrl.search = selfSearch;
  return new Worker(workerUrl, { type: 'module' });
}

export function createSurfaceDetailController({
  THREE,
  renderer,
  quality = null,
  width = globalThis.innerWidth || 1280,
  height = globalThis.innerHeight || 720,
  dpr = globalThis.devicePixelRatio || 1,
  coarsePointer = Boolean(globalThis.matchMedia?.('(pointer: coarse)').matches),
  workerFactory = defaultDetailWorkerFactory
}) {
  const hardwareMaxAnisotropy = renderer?.capabilities?.getMaxAnisotropy?.() || 4;
  const maxSamples = renderer?.capabilities?.maxSamples || 0;
  const isWebGL2 = Boolean(renderer?.capabilities?.isWebGL2);
  const budget = resolveDeviceDetailBudget({
    quality,
    width,
    dpr,
    maxAnisotropy: hardwareMaxAnisotropy,
    maxSamples,
    isWebGL2,
    coarsePointer
  });

  let grassDetailTex = null;
  let leafDetailTex = null;
  let grassReady = false;
  let leafReady = false;
  let texturesCreated = 0;
  let enhancedGroundCount = 0;
  let enhancedFoliageCount = 0;
  let lastPixelRatio = computeEffectivePixelRatio({
    dpr,
    maxDpr: budget.maxDpr,
    width,
    height
  });
  let lastMsaaSamples = resolveViewportMsaaSamples({
    desiredSamples: budget.msaaSamples,
    backingPixels: Math.max(1, Math.floor((width || 1) * lastPixelRatio)) * Math.max(1, Math.floor((height || 1) * lastPixelRatio))
  });
  let lastWeights = computeZoomLodWeights(22);
  let disposed = false;

  const groundZoomVec = new THREE.Vector4(lastWeights.macro, lastWeights.mid, lastWeights.micro, lastWeights.detailScale);
  const foliageZoomVec = new THREE.Vector4(lastWeights.foliageMid, lastWeights.foliageMicro, lastWeights.foliageClose, lastWeights.detailScale);
  const groundZoomOctaveUniform = { value: lastWeights.zoomOctave };
  const grassMapUniform = { value: null };
  const leafMapUniform = { value: null };

  // Single lazy Web Worker paints 512x512 detail maps off the main thread and terminates immediately once jobs finish.
  let detailWorker = null;
  let nextJobId = 1;
  const pendingJobs = new Map();
  const fallbackTimers = new Set();

  function terminateDetailWorker() {
    if (!detailWorker) return;
    detailWorker.onmessage = null;
    detailWorker.onerror = null;
    detailWorker.terminate?.();
    detailWorker = null;
  }

  function applyDetailPixels(kind, size, pixels) {
    if (disposed) return;
    const fullTex = makeDataTexture({
      THREE,
      pixels,
      size,
      anisotropy: budget.anisotropy,
      hardwareMaxAnisotropy
    });
    if (kind === 'grass') {
      const prev = grassDetailTex;
      grassDetailTex = fullTex;
      grassMapUniform.value = fullTex;
      grassReady = true;
      prev?.dispose?.();
    } else if (kind === 'leaf') {
      const prev = leafDetailTex;
      leafDetailTex = fullTex;
      leafMapUniform.value = fullTex;
      leafReady = true;
      prev?.dispose?.();
    }
  }

  function scheduleDeferredFallback(kind, size) {
    if (disposed) return;
    const timer = setTimeout(() => {
      fallbackTimers.delete(timer);
      if (disposed) return;
      const pixels = kind === 'leaf' ? paintSeamlessLeafDetail(size) : paintSeamlessGrassDetail(size);
      applyDetailPixels(kind, size, pixels);
    }, 0);
    fallbackTimers.add(timer);
  }

  function failOverPendingJobs() {
    terminateDetailWorker();
    const jobs = [...pendingJobs.values()];
    pendingJobs.clear();
    for (const job of jobs) scheduleDeferredFallback(job.kind, job.size);
  }

  function acquireDetailWorker() {
    if (detailWorker) return detailWorker;
    if (typeof workerFactory !== 'function') return null;
    try {
      const w = workerFactory();
      if (!w || typeof w.postMessage !== 'function') return null;
      detailWorker = w;
      detailWorker.onmessage = event => {
        const msg = event?.data;
        if (!msg || !pendingJobs.has(msg.id)) return;
        const job = pendingJobs.get(msg.id);
        pendingJobs.delete(msg.id);
        if (pendingJobs.size === 0) terminateDetailWorker();
        if (disposed) return;
        if (msg.error || !msg.buffer) {
          scheduleDeferredFallback(job.kind, job.size);
          return;
        }
        applyDetailPixels(job.kind, msg.size || job.size, new Uint8ClampedArray(msg.buffer));
      };
      detailWorker.onerror = () => { failOverPendingJobs(); };
      return detailWorker;
    } catch {
      return null;
    }
  }

  function dispatchWorkerJob(worker, kind, size) {
    const id = nextJobId++;
    pendingJobs.set(id, { kind, size });
    try {
      worker.postMessage({ id, kind, size });
      return true;
    } catch {
      pendingJobs.delete(id);
      failOverPendingJobs();
      return false;
    }
  }

  function ensureDetailTexture(kind) {
    const existing = kind === 'leaf' ? leafDetailTex : grassDetailTex;
    if (existing) return existing;
    texturesCreated++;
    const worker = acquireDetailWorker();
    if (worker) {
      const placeholder = makeNeutralPlaceholderTexture({ THREE });
      if (kind === 'leaf') { leafDetailTex = placeholder; leafMapUniform.value = placeholder; }
      else { grassDetailTex = placeholder; grassMapUniform.value = placeholder; }
      if (dispatchWorkerJob(worker, kind, budget.detailTexSize)) {
        return kind === 'leaf' ? leafDetailTex : grassDetailTex;
      }
    }
    const pixels = kind === 'leaf'
      ? paintSeamlessLeafDetail(budget.detailTexSize)
      : paintSeamlessGrassDetail(budget.detailTexSize);
    applyDetailPixels(kind, budget.detailTexSize, pixels);
    return kind === 'leaf' ? leafDetailTex : grassDetailTex;
  }

  const ensureGrassDetailTexture = () => ensureDetailTexture('grass');
  const ensureLeafDetailTexture = () => ensureDetailTexture('leaf');

  const sharedUniforms = {
    grassDetailMap: grassMapUniform,
    leafDetailMap: leafMapUniform,
    groundZoomWeights: { value: groundZoomVec },
    groundZoomOctave: groundZoomOctaveUniform,
    foliageZoomWeights: { value: foliageZoomVec }
  };

  function configureTexture(texture, opts = {}) {
    return configureCrispTexture(texture, {
      THREE,
      anisotropy: opts.anisotropy ?? budget.anisotropy,
      hardwareMaxAnisotropy,
      ...opts
    });
  }

  function enhanceGroundMaterial(material, opts = {}) {
    if (!material || disposed) return material;
    if (material.userData?.sdGroundEnhanced) return material;
    material.userData = { ...(material.userData || {}), sdGroundEnhanced: true };
    const prevCompile = material.onBeforeCompile;
    const prevKeyFn = material.customProgramCacheKey;
    ensureGrassDetailTexture();
    material.onBeforeCompile = (shader, r) => {
      if (typeof prevCompile === 'function') prevCompile.call(material, shader, r);
      buildGroundDetailShader(shader, sharedUniforms, opts);
    };
    material.customProgramCacheKey = composeProgramCacheKey(material, prevCompile, prevKeyFn, GROUND_DETAIL_CACHE_KEY);
    material.needsUpdate = true;
    enhancedGroundCount++;
    return material;
  }

  function enhanceFoliageMaterial(material, opts = {}) {
    if (!material || disposed) return material;
    if (material.userData?.sdFoliageEnhanced) return material;
    material.userData = { ...(material.userData || {}), sdFoliageEnhanced: true };
    const prevCompile = material.onBeforeCompile;
    const prevKeyFn = material.customProgramCacheKey;
    ensureLeafDetailTexture();
    material.onBeforeCompile = (shader, r) => {
      if (typeof prevCompile === 'function') prevCompile.call(material, shader, r);
      buildFoliageDetailShader(shader, sharedUniforms, opts);
    };
    material.customProgramCacheKey = composeProgramCacheKey(material, prevCompile, prevKeyFn, FOLIAGE_DETAIL_CACHE_KEY);
    material.needsUpdate = true;
    enhancedFoliageCount++;
    return material;
  }

  // Idempotently enhances foliage/canopy materials inside a loaded GLB tree template (and configures crisp anisotropy on any bark/leaf maps).
  function enhanceFoliageObject(root, opts = {}) {
    if (!root || disposed || typeof root.traverse !== 'function') return 0;
    const seen = new Set();
    let count = 0;
    root.traverse(obj => {
      if (!obj?.isMesh || !obj.material) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m || seen.has(m)) continue;
        seen.add(m);
        if (m.map) configureTexture(m.map, { srgb: true });
        if (isFoliageMaterial(m, obj.name)) {
          if (!m.userData?.sdFoliageEnhanced) count++;
          enhanceFoliageMaterial(m, opts);
        }
      }
    });
    return count;
  }

  function createFoliageMaterial(opts = {}) {
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: opts.roughness ?? 0.86,
      metalness: opts.metalness ?? 0.0
    });
    return enhanceFoliageMaterial(mat, opts);
  }

  function createFoliageInstancedGroup({
    data,
    count,
    stride = 6,
    greens = DEFAULT_BOTANICAL_GREENS,
    blossoms = null,
    blossomThreshold = 0.9,
    barks = null,
    quality: overrideQuality = null,
    withTrunks = budget.withTrunks
  }) {
    const detail = clampCrownDetail(overrideQuality, budget.crownDetail);
    const group = new THREE.Group();
    group.name = 'foliage-instanced-group';
    const crownGeo = createFoliageCrownGeometry({ THREE, detail });
    const crownMat = createFoliageMaterial({ leafScale: 1.0, leafContrast: 1.32, bumpStrength: 1.08 });
    const safeCount = Math.max(1, count | 0);
    const crownMesh = new THREE.InstancedMesh(crownGeo, crownMat, safeCount);
    crownMesh.count = count | 0;

    const hasBlossoms = Array.isArray(blossoms) && blossoms.length > 0;
    const hasBarks = Array.isArray(barks) && barks.length > 0;
    let trunkGeo = null;
    let trunkMat = null;
    let trunkMesh = null;
    if (withTrunks && count > 0) {
      trunkGeo = createFoliageTrunkGeometry({ THREE, detail });
      trunkMat = new THREE.MeshStandardMaterial({ color: hasBarks ? '#ffffff' : '#5b4330', roughness: 0.96, metalness: 0.02 });
      trunkMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, safeCount);
      trunkMesh.count = count | 0;
    }

    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const c = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const o = i * stride;
      const wx = data[o];
      const wy = data[o + 1];
      const wz = data[o + 2];
      const radius = data[o + 3];
      const height = data[o + 4];
      const tint = data[o + 5] || 0;

      // Deterministic per-tree yaw + tiny botanical tilt so clusters never look like cloned spheres
      const yaw = ((wx * 37.1 + wz * 53.7 + i * 2.39996) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
      const tiltX = Math.sin(i * 1.9 + wx * 19.3) * 0.055;
      const tiltZ = Math.cos(i * 2.7 + wz * 23.1) * 0.055;
      e.set(tiltX, yaw, tiltZ);
      q.setFromEuler(e);

      const crownY = wy + height * 0.56;
      p.set(wx, crownY, wz);
      s.set(radius * 1.06, height * 0.56, radius * 1.06);
      m.compose(p, q, s);
      crownMesh.setMatrixAt(i, m);
      if (hasBlossoms && tint > blossomThreshold) {
        const bIdx = Math.floor(((tint - blossomThreshold) / Math.max(1e-6, 1 - blossomThreshold)) * blossoms.length) % blossoms.length;
        crownMesh.setColorAt(i, c.set(blossoms[bIdx]));
      } else {
        const gFrac = hasBlossoms ? Math.min(0.999999, tint / Math.max(1e-6, blossomThreshold)) : tint;
        crownMesh.setColorAt(i, c.set(greens[Math.floor(gFrac * greens.length) % greens.length]));
      }

      if (trunkMesh) {
        const trunkH = height * 0.54;
        p.set(wx, wy + trunkH * 0.5 - 0.002, wz);
        s.set(radius * 0.52, trunkH, radius * 0.52);
        m.compose(p, q, s);
        trunkMesh.setMatrixAt(i, m);
        if (hasBarks) trunkMesh.setColorAt(i, c.set(barks[i % barks.length]));
      }
    }

    crownMesh.instanceMatrix.needsUpdate = true;
    if (crownMesh.instanceColor) crownMesh.instanceColor.needsUpdate = true;
    crownMesh.castShadow = false;
    crownMesh.receiveShadow = true;
    crownMesh.computeBoundingSphere?.();
    group.add(crownMesh);

    if (trunkMesh) {
      trunkMesh.instanceMatrix.needsUpdate = true;
      if (trunkMesh.instanceColor) trunkMesh.instanceColor.needsUpdate = true;
      trunkMesh.castShadow = false;
      trunkMesh.receiveShadow = true;
      trunkMesh.computeBoundingSphere?.();
      group.add(trunkMesh);
    }

    let localDisposed = false;
    return {
      group,
      crownMesh,
      trunkMesh,
      dispose() {
        if (localDisposed) return;
        localDisposed = true;
        crownMesh.dispose?.();
        crownGeo.dispose?.();
        crownMat.dispose?.();
        trunkMesh?.dispose?.();
        trunkGeo?.dispose?.();
        trunkMat?.dispose?.();
      }
    };
  }

  function syncViewport({ composer, bloomPass, camera, width: vw, height: vh, dpr: curDpr = globalThis.devicePixelRatio || 1 }) {
    const res = syncRendererResolution({
      renderer,
      composer,
      bloomPass,
      camera,
      width: vw,
      height: vh,
      dpr: curDpr,
      maxDpr: budget.maxDpr,
      msaaSamples: budget.msaaSamples
    });
    lastPixelRatio = res.pixelRatio;
    lastMsaaSamples = res.msaaSamples;
    return res;
  }

  function update(cameraDist) {
    if (disposed) return lastWeights;
    const w = computeZoomLodWeights(cameraDist);
    lastWeights = w;
    groundZoomVec.set(w.macro, w.mid, w.micro, w.detailScale);
    groundZoomOctaveUniform.value = w.zoomOctave;
    foliageZoomVec.set(w.foliageMid, w.foliageMicro, w.foliageClose, w.detailScale);
    return w;
  }

  function getStats() {
    return {
      budget,
      pixelRatio: lastPixelRatio,
      activeMsaaSamples: lastMsaaSamples,
      hardwareMaxAnisotropy,
      texturesCreated,
      activeDetailTextures: (grassDetailTex ? 1 : 0) + (leafDetailTex ? 1 : 0),
      texturesReady: { grass: grassReady, leaf: leafReady },
      enhancedGroundCount,
      enhancedFoliageCount,
      lastWeights: { ...lastWeights },
      disposed
    };
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    pendingJobs.clear();
    terminateDetailWorker();
    for (const timer of fallbackTimers) clearTimeout(timer);
    fallbackTimers.clear();
    grassDetailTex?.dispose?.();
    leafDetailTex?.dispose?.();
    grassDetailTex = null;
    leafDetailTex = null;
    grassReady = false;
    leafReady = false;
    grassMapUniform.value = null;
    leafMapUniform.value = null;
  }

  return {
    budget,
    configureTexture,
    enhanceGroundMaterial,
    enhanceFoliageMaterial,
    enhanceFoliageObject,
    createFoliageMaterial,
    createFoliageCrownGeometry: opts => createFoliageCrownGeometry({ THREE, detail: clampCrownDetail(opts?.detail, budget.crownDetail) }),
    createFoliageTrunkGeometry: opts => createFoliageTrunkGeometry({ THREE, detail: clampCrownDetail(opts?.detail, budget.crownDetail) }),
    createFoliageInstancedGroup,
    syncViewport,
    update,
    getStats,
    dispose
  };
}
