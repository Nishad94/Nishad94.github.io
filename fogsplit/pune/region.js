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
  const vertCount = cols * (segZ + 1);
  const positions = new Float32Array(vertCount * 3);
  const colors = new Float32Array(vertCount * 3);
  // Dedicated per-vertex Contrast Connector biome tint (vec4: sRGB rgb + blend weight in [0..1]) so BOTH the
  // Sentinel-2 satellite material and the vertex-color fallback render subtle urban-to-Sahyadri biome transitions.
  const connectorTint = new Float32Array(vertCount * 4);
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
    const idxV = j * cols + i;
    const k = idxV * 3;
    positions[k] = x; positions[k + 1] = y; positions[k + 2] = z;
    const slope = Math.abs(elevationM(x + 0.3, z) - e) + Math.abs(elevationM(x, z + 0.3) - e);
    let col = mix(C.dry, C.crop, smooth(540, 620, e));
    col = mix(col, C.scrub, smooth(600, 760, e));
    col = mix(col, C.forest, smooth(700, 960, e));
    col = mix(col, C.mist, smooth(1100, 1320, e) * 0.6);
    col = mix(col, C.rock, smooth(55, 150, slope) * 0.55);
    // Contrast Connector biome transition tint: warmer Deccan ochre on the city approach, deeper monsoon emerald past the Ghat pass.
    let tintR = 0, tintG = 0, tintB = 0, tintW = 0;
    for (const g of gateCoords) {
      const rx = x - g.gx, rz = z - g.gz;
      const dist = Math.hypot(rx, rz);
      if (dist < 7.5) {
        const along = rx * g.ux + rz * g.uz;
        const w = (1 - smooth(1.2, 7.5, dist)) * 0.28 * smooth(0.4, 3.2, Math.abs(along));
        if (w > 0) {
          const target = along >= 0 ? C.ghatLush : C.urbanEdge;
          tintR += target[0] * w;
          tintG += target[1] * w;
          tintB += target[2] * w;
          tintW += w;
        }
      }
    }
    const tk = idxV * 4;
    if (tintW > 1e-5) {
      const clampedW = Math.min(0.42, tintW);
      connectorTint[tk] = tintR / tintW;
      connectorTint[tk + 1] = tintG / tintW;
      connectorTint[tk + 2] = tintB / tintW;
      connectorTint[tk + 3] = clampedW;
    }
    const n = Math.sin(x * 3.1 + z * 1.7) * Math.sin(x * 1.3 - z * 2.3);
    colors[k] = Math.max(0, col[0] * (1 + n * 0.08)); colors[k + 1] = Math.max(0, col[1] * (1 + n * 0.08)); colors[k + 2] = Math.max(0, col[2] * (1 + n * 0.08));
  }
  const holeI0 = nW, holeI1 = nW + Math.round(WORLD_SPAN / cell), holeJ0 = nN, holeJ1 = nN + Math.round(WORLD_SPAN / cell);
  const idx = [];
  for (let j = 0; j < segZ; j++) for (let i = 0; i < segX; i++) {
    if (i >= holeI0 && i < holeI1 && j >= holeJ0 && j < holeJ1) continue;
    const a = j * cols + i, b = a + 1, c = a + cols, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  return { positions, colors, connectorTint, indices: Uint32Array.from(idx), segX, segZ, x0, z0, cell };
}

// Samples the exact linearly-interpolated barycentric height of the rendered frontier region triangles ((a,c,b) and (b,c,d))
// outside the playable core, falling back to `field.heightAt(x, z)` inside the core or outside the region grid.
export function createRenderedTerrainSampler({ field, region, yOffset = 0 }) {
  const baseHeightAt = typeof field === 'function' ? field : field.heightAt;
  if (!region?.positions || !region.cell) return baseHeightAt;
  const { positions, segX, segZ, x0, z0, cell } = region;
  const cols = segX + 1;
  const half = WORLD_SPAN / 2;
  function renderedHeightAt(wx, wz) {
    if (Math.abs(wx) <= half && Math.abs(wz) <= half) return baseHeightAt(wx, wz);
    const fx = (wx - x0) / cell;
    const fz = (wz - z0) / cell;
    if (fx < 0 || fz < 0 || fx > segX || fz > segZ) return baseHeightAt(wx, wz);
    const i = Math.min(segX - 1, Math.floor(fx));
    const j = Math.min(segZ - 1, Math.floor(fz));
    const u = fx - i;
    const v = fz - j;
    const a = j * cols + i, b = a + 1, c = a + cols, d = c + 1;
    const ya = positions[a * 3 + 1], yb = positions[b * 3 + 1], yc = positions[c * 3 + 1], yd = positions[d * 3 + 1];
    const y = (u + v <= 1)
      ? ya + u * (yb - ya) + v * (yc - ya)
      : yd + (1 - u) * (yc - yd) + (1 - v) * (yb - yd);
    return y + yOffset;
  }
  renderedHeightAt.region = Object.freeze({ x0, z0, cell, segX, segZ });
  return renderedHeightAt;
}
