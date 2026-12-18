// Sahyadri frontier mesh planner: a coarse terrain grid around the playable core, built from the same height field.
// Pure (no THREE). Vertex colours are an ARTISTIC elevation/slope palette (monsoon-green Ghats, dry ochre plateau)
// with subtle Contrast Connector biome transition accents between the Deccan plateau and the Sahyadri escarpment.
import { WORLD_SPAN, REGION_BBOX, lonLatToWorld } from './geo.js';
import { CONTRAST_CONNECTORS } from './connectors.js';

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const hex = h => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
const C = {
  dry: hex('#a39460'), crop: hex('#8c9a4f'), scrub: hex('#6f8a48'), forest: hex('#2f5a36'),
  mist: hex('#6d8f7a'), rock: hex('#6b5f52'), ridge: hex('#8a7b62'),
  urbanEdge: hex('#b08d57'), ghatLush: hex('#1e5233')
};

export function planRegionMesh({ field, elevationM, cell = 0.35, connectors = CONTRAST_CONNECTORS }) {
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
  const gateCoords = (connectors || []).map(c => {
    const g = lonLatToWorld(c.gateway.lon, c.gateway.lat);
    const f = lonLatToWorld(c.from.lon, c.from.lat);
    const t = lonLatToWorld(c.to.lon, c.to.lat);
    const dx = t.x - f.x, dz = t.z - f.z;
    const len = Math.hypot(dx, dz) || 1;
    return { gx: g.x, gz: g.z, ux: dx / len, uz: dz / len };
  });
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
    // Contrast Connector biome transition tint: warmer Deccan ochre on the city approach, deeper monsoon emerald past the Ghat pass.
    for (const g of gateCoords) {
      const rx = x - g.gx, rz = z - g.gz;
      const dist = Math.hypot(rx, rz);
      if (dist < 7.5) {
        const influence = (1 - smooth(1.2, 7.5, dist)) * 0.28;
        const along = rx * g.ux + rz * g.uz;
        const target = along >= 0 ? C.ghatLush : C.urbanEdge;
        col = mix(col, target, influence * smooth(0.4, 3.2, Math.abs(along)));
      }
    }
    const n = Math.sin(x * 3.1 + z * 1.7) * Math.sin(x * 1.3 - z * 2.3);
    colors[k] = Math.max(0, col[0] * (1 + n * 0.08)); colors[k + 1] = Math.max(0, col[1] * (1 + n * 0.08)); colors[k + 2] = Math.max(0, col[2] * (1 + n * 0.08));
  }
  const holeI0 = nW, holeI1 = nW + Math.round(WORLD_SPAN / cell), holeJ0 = nN, holeJ1 = nN + Math.round(WORLD_SPAN / cell);
  // Gentle 1-pass weighted Laplacian spike filter strictly inside the frontier (never touching the core seam or outer edge)
  // so 1-pixel DEM spikes soften into authentic flat-topped Deccan Traps basalt escarpments rather than spiky cones.
  const rawY = new Float32Array(cols * (segZ + 1));
  for (let idxY = 0; idxY < rawY.length; idxY++) rawY[idxY] = positions[idxY * 3 + 1];
  for (let j = 1; j < segZ; j++) {
    for (let i = 1; i < segX; i++) {
      if (i >= holeI0 - 1 && i <= holeI1 + 1 && j >= holeJ0 - 1 && j <= holeJ1 + 1) continue;
      const idx0 = j * cols + i;
      const c = rawY[idx0];
      const avg = (
        rawY[idx0 - 1] + rawY[idx0 + 1] + rawY[idx0 - cols] + rawY[idx0 + cols] +
        0.5 * (rawY[idx0 - cols - 1] + rawY[idx0 - cols + 1] + rawY[idx0 + cols - 1] + rawY[idx0 + cols + 1])
      ) / 6;
      // Preserve flat valleys/reservoir basins while gently rounding isolated sharp ridge spikes.
      positions[idx0 * 3 + 1] = c * 0.58 + avg * 0.42;
    }
  }
  const idx = [];
  for (let j = 0; j < segZ; j++) for (let i = 0; i < segX; i++) {
    if (i >= holeI0 && i < holeI1 && j >= holeJ0 && j < holeJ1) continue;
    const a = j * cols + i, b = a + 1, c = a + cols, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  return { positions, colors, indices: Uint32Array.from(idx), segX, segZ, x0, z0, cell };
}
