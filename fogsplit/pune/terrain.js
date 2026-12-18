// Pune terrain field: one height function shared by the rendered mesh, the cars/pings/people and the building placer.
// Pure (no DOM, no THREE) so it can be unit-tested in Node. Heights are WORLD units (same frame as world.js).
import { WORLD_SPAN, WORLD_PER_M, GROUND_BASE_Y, PLATEAU_ELEVATION_M, HEIGHT_EXAGGERATION, elevationToWorldY } from './geo.js';

export const WATER_BED_Y = -0.1;       // below world.js' shared water plane (y = -0.04) so carved channels read as water
export const WATER_LEVEL_Y = -0.04;
export const FRONTIER_BOOST = 3.2;     // extra vertical exaggeration far from the city so the Sahyadri read as mountains
const FRONTIER_RAMP = 14;              // world units beyond the core edge over which the boost fades in

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function sampleMask(mask, gx, gy) {
  const s = mask.size;
  const x = Math.max(0, Math.min(s - 1.001, gx / 1024 * s - 0.5));
  const y = Math.max(0, Math.min(s - 1.001, gy / 1024 * s - 0.5));
  const x0 = Math.floor(x), y0 = Math.floor(y), tx = x - x0, ty = y - y0, d = mask.data;
  return (d[y0 * s + x0] * (1 - tx) + d[y0 * s + x0 + 1] * tx) * (1 - ty) + (d[(y0 + 1) * s + x0] * (1 - tx) + d[(y0 + 1) * s + x0 + 1] * tx) * ty;
}

// `elevationM(wx, wz)` comes from data.js createElevationSampler; `waterMask` from ground.js rasterizeWaterMask (core only).
export function createTerrainField({ elevationM, waterMask }) {
  const half = WORLD_SPAN / 2;

  function distanceOutsideCore(wx, wz) {
    const dx = Math.max(0, Math.abs(wx) - half), dz = Math.max(0, Math.abs(wz) - half);
    return Math.hypot(dx, dz);
  }

  function baseHeight(wx, wz) {
    const e = elevationM(wx, wz);
    const outside = distanceOutsideCore(wx, wz);
    if (outside <= 0) return elevationToWorldY(e);
    const boost = 1 + (FRONTIER_BOOST / HEIGHT_EXAGGERATION) * smooth(0, FRONTIER_RAMP, outside);
    // The shared water plane sits at -0.04: keep Konkan lowlands above it so they read as plain, not sea.
    return Math.max(0.02, GROUND_BASE_Y + (e - PLATEAU_ELEVATION_M) * WORLD_PER_M * HEIGHT_EXAGGERATION * boost);
  }

  function wetness(wx, wz) {
    if (!waterMask || Math.abs(wx) > half || Math.abs(wz) > half) return 0;
    return sampleMask(waterMask, (wx / WORLD_SPAN + 0.5) * 1024, (wz / WORLD_SPAN + 0.5) * 1024);
  }

  function heightAt(wx, wz) {
    const y = baseHeight(wx, wz);
    const w = wetness(wx, wz);
    return w > 0.04 ? y + (WATER_BED_Y - y) * smooth(0.08, 0.62, w) : y;
  }

  return { heightAt, wetness, baseHeight, distanceOutsideCore };
}

// Fills a (segX+1) x (segZ+1) vertex grid over [x0,x0+w] x [z0,z0+d]. Returns Y values in row-major (z-major) order.
export function sampleHeightGrid(field, { x0, z0, w, d, segX, segZ }) {
  const out = new Float32Array((segX + 1) * (segZ + 1));
  for (let j = 0; j <= segZ; j++) {
    const z = z0 + (j / segZ) * d;
    for (let i = 0; i <= segX; i++) out[j * (segX + 1) + i] = field.heightAt(x0 + (i / segX) * w, z);
  }
  return out;
}
