// Building planner: turns baked OSM massing cells + towers into instance transforms. Pure (no THREE) and deterministic.
//
// Every instance is a box: [x, groundY, z, sx, sy, sz, rotY, tint]. Heights are exaggerated (BUILDING_EXAGGERATION) the
// same way SF/NYC are stylised, because a 20 m block is sub-pixel at 19 km across 14 world units.
import { GRID_SIZE, WORLD_SPAN, WORLD_PER_M, lonLatToWorld } from './geo.js';
import { unpackLine } from './data.js';

export const BUILDING_EXAGGERATION = 11;
const MIN_HEIGHT_M = 5;
const TOWER_MIN_M = 42;

export const INSTANCE_STRIDE = 8;

// Street clearance: the massing boxes know nothing about streets, so a box can land on a road. Half carriageway widths (m) are
// approximate OSM-class defaults (no width tags are baked); the pavement margin keeps pedestrians out of walls.
export const ROAD_HALF_M = { motorway: 11, trunk: 10, primary: 8, secondary: 6.5, tertiary: 5.5, minor: 3.2, lane: 2.2 };
export const ARTERIAL_CLASSES = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary'];
const SIDEWALK_M = 1.6;
const GAP_CELL = 0.03; // ~40 m hash cell (world units)
const GAP_OFFSET = 64;

// Returns gap(x, z): distance (world units) from a point to the nearest road edge incl. pavement; negative on the carriageway.
export function createRoadGap(vectors, { classes = [...ARTERIAL_CLASSES, 'minor', 'lane'] } = {}) {
  const q = vectors.q || 4;
  const grid = new Map();
  const seg = [];
  const keyOf = (cx, cz) => cx * 8192 + cz;
  const addCell = (cx, cz, id) => {
    const k = keyOf(cx, cz);
    let list = grid.get(k);
    if (!list) grid.set(k, list = []);
    if (list[list.length - 1] !== id) list.push(id);
  };
  let maxHw = 0;
  for (const cls of classes) {
    const half = ROAD_HALF_M[cls];
    if (!half || !vectors.roads?.[cls]) continue;
    const hw = (half + SIDEWALK_M) * WORLD_PER_M;
    if (hw > maxHw) maxHw = hw;
    for (const packed of vectors.roads[cls]) {
      const f = unpackLine(packed, q);
      let px = 0, pz = 0;
      for (let i = 0; i < f.length; i += 2) {
        const x = (f[i] / GRID_SIZE - 0.5) * WORLD_SPAN, z = (f[i + 1] / GRID_SIZE - 0.5) * WORLD_SPAN;
        if (i) {
          const id = seg.length / 5;
          seg.push(px, pz, x, z, hw);
          const steps = Math.max(1, Math.ceil(Math.hypot(x - px, z - pz) / (GAP_CELL * 0.5)));
          for (let s = 0; s <= steps; s++) {
            const t = s / steps;
            addCell(Math.floor((px + (x - px) * t + GAP_OFFSET) / GAP_CELL), Math.floor((pz + (z - pz) * t + GAP_OFFSET) / GAP_CELL), id);
          }
        }
        px = x; pz = z;
      }
    }
  }
  const segs = Float32Array.from(seg);
  // `within` expands the hash-cell search radius so large building footprints never miss a road edge beyond the 3x3 ring.
  const gap = (x, z, within = 0) => {
    const cx = Math.floor((x + GAP_OFFSET) / GAP_CELL), cz = Math.floor((z + GAP_OFFSET) / GAP_CELL);
    const k = Math.max(1, Math.ceil((Math.max(0, within) + maxHw + GAP_CELL * 0.5) / GAP_CELL));
    let best = Infinity;
    for (let dx = -k; dx <= k; dx++) for (let dz = -k; dz <= k; dz++) {
      const list = grid.get(keyOf(cx + dx, cz + dz));
      if (!list) continue;
      for (const id of list) {
        const o = id * 5;
        const ax = segs[o], az = segs[o + 1], bx = segs[o + 2], bz = segs[o + 3];
        const ex = bx - ax, ez = bz - az;
        const len2 = ex * ex + ez * ez;
        const t = len2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / len2)) : 0;
        const d = Math.hypot(x - (ax + ex * t), z - (az + ez * t)) - segs[o + 4];
        if (d < best) best = d;
      }
    }
    return best;
  };
  gap.segments = segs.length / 5;
  return gap;
}

// OSM carries a height or level tag for only ~10% of Pune's building cells; the rest default to 7 m, which makes the real
// (largely 4-8 storey, with 20-40 storey towers in the IT belt) city read as a village. Untagged cells are therefore lifted
// by a transparent heuristic: a density-based storey count times a district factor. These are APPROXIMATIONS, not measurements.
// Hub centres are approximate district centres (lon/lat) with a Gaussian radius in metres and a peak multiplier.
export const RISE_HUBS = [
  { id: 'baner-balewadi', lon: 73.775, lat: 18.568, r: 2300, k: 2.5 },
  { id: 'aundh', lon: 73.808, lat: 18.559, r: 1700, k: 2.0 },
  { id: 'wakad-hinjewadi-edge', lon: 73.760, lat: 18.598, r: 2400, k: 2.3 },
  { id: 'yerawada-commerzone', lon: 73.884, lat: 18.562, r: 1500, k: 2.2 },
  { id: 'viman-kalyani', lon: 73.908, lat: 18.558, r: 2200, k: 2.0 },
  { id: 'shivajinagar-deccan', lon: 73.845, lat: 18.527, r: 1700, k: 1.6 },
  { id: 'kothrud', lon: 73.807, lat: 18.507, r: 2300, k: 1.6 },
  { id: 'camp-koregaon', lon: 73.880, lat: 18.527, r: 1900, k: 1.5 }
];
const HUBS_WORLD = RISE_HUBS.map(h => ({ ...h, ...lonLatToWorld(h.lon, h.lat), rw: h.r * WORLD_PER_M }));

// Returns { hm, maxm } (metres) for a massing cell. Cells that already have mapped heights (hm > 8 or maxm > 13) are kept.
export function inferHeights(hm, maxm, cover, wx, wz) {
  if (hm > 8 || maxm > 13) return { hm, maxm, inferred: false, hub: 0 };
  let hub = 0;
  for (const h of HUBS_WORLD) {
    const d = Math.hypot(wx - h.x, wz - h.z) / h.rw;
    hub = Math.max(hub, (h.k - 1) * Math.exp(-d * d));
  }
  const base = cover >= 35 ? 14 : cover >= 20 ? 11.5 : 9;
  const lifted = Math.min(120, base * (1 + hub));
  return { hm: lifted, maxm: Math.min(160, lifted * (hub > 0.7 ? 2.4 : 1.5)), inferred: true, hub };
}

function hash3(a, b, c) {
  let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function budgetForQuality(quality) {
  return quality === 'high' ? 90000 : quality === 'medium' ? 52000 : 22000;
}

// `exclude`: [{x, z, r}] world-space discs left empty for hand-modelled landmarks.
export function planBuildings(vectors, { field, budget = 52000, exclude = [], subdivide = true, roadGap = null } = {}) {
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
    usable.push({ i, wx, wz, cover: mass[i + 2], ...inferHeights(mass[i + 3], mass[i + 4], mass[i + 2], wx, wz) });
  }

  // Only dense cells (cover >= 30) split into 2x2 boxes, so count the real number of boxes before deciding whether we can afford it.
  let useSub = false;
  if (subdivide) {
    let boxes = 0;
    for (const u of usable) boxes += u.cover >= 30 ? 4 : 1;
    useSub = boxes <= budget;
  }
  let kept = usable;
  if (kept.length > budget) kept = [...usable].sort((a, b) => b.cover - a.cover).slice(0, budget);

  const out = [];
  let carved = 0, trimmed = 0;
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
      let side = subW * fill * (0.78 + 0.22 * hash3(gridI[c.i + 1], gridI[c.i], k + 7));
      const jx = (hash3(gridI[c.i], k, 3) - 0.5) * (subW - side) * 0.9;
      const jz = (hash3(k, gridI[c.i + 1], 5) - 0.5) * (subW - side) * 0.9;
      const x = c.wx + (subs === 2 ? (a - 0.5) * subW : 0) + jx;
      const z = c.wz + (subs === 2 ? (b - 0.5) * subW : 0) + jz;
      const ratio = 0.8 + 0.4 * hash3(k, gridI[c.i], 9);
      if (roadGap) {
        // Keep the building off the carriageway. A box can sit across a diagonal street, so clear its centre-to-corner
        // distance (half-diagonal of width x depth), not just half its width. Shrink to fit, or drop if only a sliver is left.
        const reach = 0.5 * Math.hypot(1, ratio);
        const g = roadGap(x, z, side * reach);
        if (g < side * reach) {
          const fit = g > 0 ? g / reach : 0;
          if (fit < side * 0.3) { carved++; continue; }
          side = fit; trimmed++;
        }
      }
      const sy = Math.max(0.012, hm * WORLD_PER_M * BUILDING_EXAGGERATION);
      const ground = field.heightAt(x, z);
      out.push(x, ground - 0.004, z, side, sy, side * ratio, hash3(gridI[c.i], gridI[c.i + 1], 11) < 0.5 ? 0 : Math.PI / 2, Math.min(1, hm / 60));
    }
  }
  return { instances: Float32Array.from(out), count: out.length / INSTANCE_STRIDE, cellWorld: cellW, subdivided: useSub, carved, trimmed };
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
    // The bake stores atan2(dGridY, dGridX) and grid y is world +z, but THREE's rotation.y turns +x toward (cos t, -sin t) in (x, z): negate.
    out.push(wx, field.heightAt(wx, wz) - 0.004, wz, w, Math.max(0.03, h * WORLD_PER_M * BUILDING_EXAGGERATION), d, -t[4] / 1000, Math.min(1, h / 120));
    names.push(t[6] || '');
  }
  return { instances: Float32Array.from(out), count: out.length / INSTANCE_STRIDE, names };
}
