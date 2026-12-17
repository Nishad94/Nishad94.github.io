// Building planner: turns baked OSM massing cells + towers into instance transforms. Pure (no THREE) and deterministic.
//
// Every instance is a box: [x, groundY, z, sx, sy, sz, rotY, tint]. Heights are exaggerated (BUILDING_EXAGGERATION) the
// same way SF/NYC are stylised, because a 20 m block is sub-pixel at 19 km across 14 world units.
import { GRID_SIZE, WORLD_SPAN, WORLD_PER_M } from './geo.js';

export const BUILDING_EXAGGERATION = 11;
const MIN_HEIGHT_M = 5;
const TOWER_MIN_M = 42;

export const INSTANCE_STRIDE = 8;

function hash3(a, b, c) {
  let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function budgetForQuality(quality) {
  return quality === 'high' ? 90000 : quality === 'medium' ? 52000 : 22000;
}

// `exclude`: [{x, z, r}] world-space discs left empty for hand-modelled landmarks.
export function planBuildings(vectors, { field, budget = 52000, exclude = [], subdivide = true } = {}) {
  const cellG = vectors.massCellGrid;
  const cellW = cellG / GRID_SIZE * WORLD_SPAN;
  const mass = vectors.mass;
  const cells = [];
  for (let i = 0; i < mass.length; i += 5) cells.push(i);

  const usable = [];
  for (const i of cells) {
    const gx = (mass[i] + 0.5) * cellG, gy = (mass[i + 1] + 0.5) * cellG;
    const wx = (gx / GRID_SIZE - 0.5) * WORLD_SPAN, wz = (gy / GRID_SIZE - 0.5) * WORLD_SPAN;
    if (field.wetness(wx, wz) > 0.3) continue;
    let blocked = false;
    for (const e of exclude) if (Math.hypot(wx - e.x, wz - e.z) < e.r) { blocked = true; break; }
    if (blocked) continue;
    usable.push({ i, wx, wz, cover: mass[i + 2], hm: mass[i + 3], maxm: mass[i + 4] });
  }

  const perCell = subdivide ? 4 : 1;
  let useSub = subdivide;
  if (usable.length * perCell > budget) useSub = false;
  let kept = usable;
  if (kept.length > budget) kept = [...usable].sort((a, b) => b.cover - a.cover).slice(0, budget);

  const out = [];
  const gridI = mass;
  for (const c of kept) {
    const subs = useSub && c.cover >= 30 ? 2 : 1;
    const subW = cellW / subs;
    const fill = Math.sqrt(Math.min(100, c.cover) / 100);
    for (let a = 0; a < subs; a++) for (let b = 0; b < subs; b++) {
      const k = a * subs + b;
      const r = hash3(gridI[c.i], gridI[c.i + 1], k);
      let hm = c.hm * (0.62 + r * 0.9);
      if (r > 0.9) hm = Math.max(hm, c.maxm * (0.7 + r * 0.3));
      hm = Math.max(MIN_HEIGHT_M, Math.min(hm, c.maxm || hm));
      const side = subW * fill * (0.78 + 0.22 * hash3(gridI[c.i + 1], gridI[c.i], k + 7));
      const jx = (hash3(gridI[c.i], k, 3) - 0.5) * (subW - side) * 0.9;
      const jz = (hash3(k, gridI[c.i + 1], 5) - 0.5) * (subW - side) * 0.9;
      const x = c.wx + (subs === 2 ? (a - 0.5) * subW : 0) + jx;
      const z = c.wz + (subs === 2 ? (b - 0.5) * subW : 0) + jz;
      const sy = Math.max(0.012, hm * WORLD_PER_M * BUILDING_EXAGGERATION);
      const ground = field.heightAt(x, z);
      out.push(x, ground - 0.004, z, side, sy, side * (0.8 + 0.4 * hash3(k, gridI[c.i], 9)), hash3(gridI[c.i], gridI[c.i + 1], 11) < 0.5 ? 0 : Math.PI / 2, Math.min(1, hm / 60));
    }
  }
  return { instances: Float32Array.from(out), count: out.length / INSTANCE_STRIDE, cellWorld: cellW, subdivided: useSub };
}

// Large or tall individual footprints (IT parks, malls, towers) as oriented boxes with their own tint.
export function planTowers(vectors, { field, exclude = [], limit = 4500 } = {}) {
  const q = vectors.q;
  const out = [];
  const names = [];
  for (const t of vectors.towers) {
    if (out.length / INSTANCE_STRIDE >= limit) break;
    const gx = t[0] / q, gy = t[1] / q;
    const wx = (gx / GRID_SIZE - 0.5) * WORLD_SPAN, wz = (gy / GRID_SIZE - 0.5) * WORLD_SPAN;
    if (field.wetness(wx, wz) > 0.3) continue;
    let blocked = false;
    for (const e of exclude) if (Math.hypot(wx - e.x, wz - e.z) < e.r) { blocked = true; break; }
    if (blocked) continue;
    const w = Math.max(0.012, t[2] / q / GRID_SIZE * WORLD_SPAN), d = Math.max(0.012, t[3] / q / GRID_SIZE * WORLD_SPAN);
    const h = Math.max(TOWER_MIN_M * 0.6, t[5]);
    out.push(wx, field.heightAt(wx, wz) - 0.004, wz, w, Math.max(0.03, h * WORLD_PER_M * BUILDING_EXAGGERATION), d, t[4] / 1000, Math.min(1, h / 120));
    names.push(t[6] || '');
  }
  return { instances: Float32Array.from(out), count: out.length / INSTANCE_STRIDE, names };
}
