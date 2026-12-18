// Tree placement inside real OSM park/forest/grass polygons (deterministic rejection sampling). Pure (no THREE).
// Instance layout: [x, y, z, radius, height, tint 0..1]
import { GRID_SIZE, WORLD_SPAN } from './geo.js';
import { unpackLine } from './data.js';

export const TREE_STRIDE = 6;
const WEIGHTS = { forest: 3, park: 2.2, wetland: 1.0, scrub: 0.7, grass: 0.6, sport: 0.1 };

function lcg(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }

function inside(pts, x, y) {
  let c = false;
  for (let i = 0, j = pts.length - 2; i < pts.length; j = i, i += 2) {
    const xi = pts[i], yi = pts[i + 1], xj = pts[j], yj = pts[j + 1];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
}

export function planTrees(vectors, { field, count = 3500, seed = 20260, exclude = [] } = {}) {
  const q = vectors.q, rnd = lcg(seed);
  const polys = [];
  let totalWeight = 0;
  for (const [key, list] of Object.entries(vectors.land || {})) {
    const w = WEIGHTS[key];
    if (!w) continue;
    for (const packed of list) {
      const pts = unpackLine(packed, q);
      if (pts.length < 6) continue;
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (let i = 0; i < pts.length; i += 2) { minX = Math.min(minX, pts[i]); maxX = Math.max(maxX, pts[i]); minY = Math.min(minY, pts[i + 1]); maxY = Math.max(maxY, pts[i + 1]); }
      const area = (maxX - minX) * (maxY - minY);
      if (area <= 0) continue;
      const weight = Math.sqrt(area) * w;
      polys.push({ pts, minX, minY, maxX, maxY, weight, w });
      totalWeight += weight;
    }
  }
  const out = [];
  if (!totalWeight) return { instances: new Float32Array(0), count: 0 };
  for (const poly of polys) {
    const want = Math.round(count * poly.weight / totalWeight);
    let placed = 0, tries = 0;
    while (placed < want && tries < want * 12) {
      tries++;
      const gx = poly.minX + rnd() * (poly.maxX - poly.minX), gy = poly.minY + rnd() * (poly.maxY - poly.minY);
      if (!inside(poly.pts, gx, gy)) continue;
      const wx = (gx / GRID_SIZE - 0.5) * WORLD_SPAN, wz = (gy / GRID_SIZE - 0.5) * WORLD_SPAN;
      if (field.wetness(wx, wz) > 0.2) continue;
      let blocked = false;
      for (const e of exclude) if (Math.hypot(wx - e.x, wz - e.z) < e.r) { blocked = true; break; }
      if (blocked) continue;
      const r = 0.018 + rnd() * 0.02 + (poly.w >= 3 ? 0.008 : 0);
      out.push(wx, field.heightAt(wx, wz), wz, r, r * (1.5 + rnd() * 1.1), rnd());
      placed++;
    }
  }
  return { instances: Float32Array.from(out), count: out.length / TREE_STRIDE };
}
