// Sahyadri frontier mesh planner: a coarse terrain grid around the playable core, built from the same height field.
// Pure (no THREE). Vertex colours are an ARTISTIC elevation/slope palette (monsoon-green Ghats, dry ochre plateau).
import { WORLD_SPAN, REGION_BBOX, lonLatToWorld } from './geo.js';

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const hex = h => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
const C = { dry: hex('#a39460'), crop: hex('#8c9a4f'), scrub: hex('#6f8a48'), forest: hex('#2f5a36'), mist: hex('#6d8f7a'), rock: hex('#6b5f52'), ridge: hex('#8a7b62') };

export function planRegionMesh({ field, elevationM, cell = 0.35 }) {
  const half = WORLD_SPAN / 2;
  const sw = lonLatToWorld(REGION_BBOX.west, REGION_BBOX.south);
  const ne = lonLatToWorld(REGION_BBOX.east, REGION_BBOX.north);
  const nW = Math.ceil((half - sw.x) / cell), nE = Math.ceil((ne.x - half) / cell);
  const nN = Math.ceil((half - ne.z) / cell), nS = Math.ceil((sw.z - half) / cell);
  const x0 = -half - nW * cell, z0 = -half - nN * cell;
  const segX = nW + nE + Math.round(WORLD_SPAN / cell), segZ = nN + nS + Math.round(WORLD_SPAN / cell);
  const cols = segX + 1;
  const positions = new Float32Array(cols * (segZ + 1) * 3);
  const colors = new Float32Array(positions.length);
  for (let j = 0; j <= segZ; j++) for (let i = 0; i <= segX; i++) {
    const x = x0 + i * cell, z = z0 + j * cell;
    const e = elevationM(x, z);
    const y = field.heightAt(x, z);
    const k = (j * cols + i) * 3;
    positions[k] = x; positions[k + 1] = y; positions[k + 2] = z;
    const slope = Math.abs(elevationM(x + 0.3, z) - e) + Math.abs(elevationM(x, z + 0.3) - e);
    let col = mix(C.dry, C.crop, smooth(540, 620, e));
    col = mix(col, C.scrub, smooth(600, 760, e));
    col = mix(col, C.forest, smooth(700, 960, e));
    col = mix(col, C.mist, smooth(1100, 1320, e) * 0.6);
    col = mix(col, C.rock, smooth(55, 150, slope) * 0.55);
    const n = Math.sin(x * 3.1 + z * 1.7) * Math.sin(x * 1.3 - z * 2.3);
    colors[k] = Math.max(0, col[0] * (1 + n * 0.08)); colors[k + 1] = Math.max(0, col[1] * (1 + n * 0.08)); colors[k + 2] = Math.max(0, col[2] * (1 + n * 0.08));
  }
  const idx = [];
  const holeI0 = nW, holeI1 = nW + Math.round(WORLD_SPAN / cell), holeJ0 = nN, holeJ1 = nN + Math.round(WORLD_SPAN / cell);
  for (let j = 0; j < segZ; j++) for (let i = 0; i < segX; i++) {
    if (i >= holeI0 && i < holeI1 && j >= holeJ0 && j < holeJ1) continue;
    const a = j * cols + i, b = a + 1, c = a + cols, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  return { positions, colors, indices: Uint32Array.from(idx), segX, segZ, x0, z0, cell };
}
