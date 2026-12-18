// Rasterises the baked OSM vectors into the ground texture (and a water mask used to carve river channels).
// Everything here is measured OpenStreetMap geometry; colours/widths are stylised for readability at city scale.
import { GRID_SIZE } from './geo.js';
import { unpackLine } from './data.js';

const nextFrame = () => new Promise(r => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(() => r()) : setTimeout(r, 0)));

export const LAND_COLORS = {
  farm: '#9a8f55', grass: '#6f8a48', scrub: '#7d8350', wetland: '#4f7a62', forest: '#2f5530',
  residential: '#7d7466', commercial: '#85766a', industrial: '#6f6c70', retail: '#86766a',
  religious: '#8a7a64', institutional: '#80786c', military: '#5f6a52', park: '#427a3e', sport: '#4f8a4b', other: '#7a7568'
};
const LAND_ORDER = ['farm', 'grass', 'scrub', 'wetland', 'forest', 'residential', 'commercial', 'industrial', 'retail', 'religious', 'institutional', 'military', 'park', 'sport', 'other'];
const ROAD_STYLE = {
  lane: { w: 0.55, c: '#3a3c40', casing: null },
  minor: { w: 0.95, c: '#35373c', casing: '#55524c' },
  tertiary: { w: 1.5, c: '#2f3238', casing: '#5b574f' },
  secondary: { w: 2.0, c: '#2b2e34', casing: '#615c52' },
  primary: { w: 2.6, c: '#272a30', casing: '#68624f' },
  trunk: { w: 3.1, c: '#24272d', casing: '#6f6650' },
  motorway: { w: 3.7, c: '#202329', casing: '#776a4c' }
};
const ROAD_DRAW_ORDER = ['lane', 'minor', 'tertiary', 'secondary', 'primary', 'trunk', 'motorway'];
export const RIVER_WIDTH = { river: 5.2, canal: 2.6, stream: 1.1, drain: 0.8 };

function pathFromLines(lines, q, s) {
  const p = new Path2D();
  for (const packed of lines) {
    const pts = unpackLine(packed, q);
    if (pts.length < 4) continue;
    p.moveTo(pts[0] * s, pts[1] * s);
    for (let i = 2; i < pts.length; i += 2) p.lineTo(pts[i] * s, pts[i + 1] * s);
  }
  return p;
}
function pathFromPolys(polys, q, s) {
  const p = new Path2D();
  for (const packed of polys) {
    const pts = unpackLine(packed, q);
    if (pts.length < 6) continue;
    p.moveTo(pts[0] * s, pts[1] * s);
    for (let i = 2; i < pts.length; i += 2) p.lineTo(pts[i] * s, pts[i + 1] * s);
    p.closePath();
  }
  return p;
}

export function makeCanvas(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return c;
}

export async function rasterizeGround(vectors, { size = 2048, onProgress, satellite = null } = {}) {
  const q = vectors.q, s = size / GRID_SIZE;
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d');
  const steps = 6;
  let step = 0;
  const tick = async () => { onProgress?.(++step / steps); await nextFrame(); };

  ctx.fillStyle = '#8a7f68';
  ctx.fillRect(0, 0, size, size);
  // Real Sentinel-2 true colour is the albedo base; OSM then tints/labels it (categories stay readable, geometry stays measured).
  if (satellite) {
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(satellite, 0, 0, size, size);
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = 'rgba(255, 238, 214, 0.13)';
    ctx.fillRect(0, 0, size, size);
    ctx.globalCompositeOperation = 'source-over';
  }

  for (const key of LAND_ORDER) {
    const polys = vectors.land?.[key];
    if (!polys?.length) continue;
    ctx.globalAlpha = satellite ? (key === 'residential' || key === 'commercial' || key === 'other' ? 0 : 0.2) : 1;
    ctx.fillStyle = LAND_COLORS[key] || LAND_COLORS.other;
    if (ctx.globalAlpha > 0) ctx.fill(pathFromPolys(polys, q, s));
  }
  ctx.globalAlpha = 1;
  await tick();

  // Built-up fabric from building massing cells: darker, slightly varied roofs under the 3D blocks (imagery already shows it).
  const cell = vectors.massCellGrid * s;
  const mass = vectors.mass;
  if (!satellite) {
    for (let i = 0; i < mass.length; i += 5) {
      const cover = mass[i + 2], h = mass[i + 3];
      const shade = h > 22 ? '#686c74' : h > 10 ? '#74726c' : '#7d6c5c';
      ctx.globalAlpha = Math.min(0.92, 0.45 + cover / 130);
      ctx.fillStyle = shade;
      ctx.fillRect(mass[i] * cell, mass[i + 1] * cell, cell, cell);
    }
    ctx.globalAlpha = 1;
  }
  await tick();

  ctx.globalAlpha = satellite ? 0.6 : 1;
  ctx.fillStyle = '#2f6f8c';
  ctx.fill(pathFromPolys(vectors.water, q, s));
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const kind of ['drain', 'stream', 'canal', 'river']) {
    const lines = vectors.rivers.filter(r => r.k === kind).map(r => r.p);
    if (!lines.length) continue;
    ctx.strokeStyle = kind === 'river' ? '#2c6c8a' : '#3b7a8e';
    ctx.lineWidth = RIVER_WIDTH[kind] * s;
    ctx.stroke(pathFromLines(lines, q, s));
  }
  ctx.globalAlpha = 1;
  await tick();

  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.globalAlpha = satellite ? 0.88 : 1;
  for (const cls of ROAD_DRAW_ORDER) {
    const lines = vectors.roads[cls];
    if (!lines?.length) continue;
    const st = ROAD_STYLE[cls];
    const path = pathFromLines(lines, q, s);
    if (st.casing) { ctx.strokeStyle = st.casing; ctx.lineWidth = (st.w + 0.7) * s; ctx.stroke(path); }
    ctx.strokeStyle = st.c; ctx.lineWidth = st.w * s; ctx.stroke(path);
  }
  ctx.globalAlpha = 1;
  await tick();

  // Lane markings on the arterial network.
  ctx.setLineDash([5 * s * 0.5, 5 * s * 0.5]);
  ctx.strokeStyle = 'rgba(245, 222, 160, 0.55)';
  ctx.lineWidth = Math.max(0.6, 0.16 * s);
  for (const cls of ['secondary', 'primary', 'trunk', 'motorway']) {
    if (vectors.roads[cls]?.length) ctx.stroke(pathFromLines(vectors.roads[cls], q, s));
  }
  ctx.setLineDash([]);
  await tick();

  const rail = vectors.rail;
  if (rail.rail?.length) { ctx.strokeStyle = '#8c8a86'; ctx.lineWidth = 0.9 * s; ctx.stroke(pathFromLines(rail.rail, q, s)); }
  ctx.strokeStyle = '#8b5cf6'; ctx.lineWidth = 1.2 * s;
  ctx.stroke(pathFromLines((rail.metro || []).map(m => m.p), q, s));
  ctx.setLineDash([3 * s, 2.5 * s]); ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 1 * s;
  if (rail.metroBuilding?.length) ctx.stroke(pathFromLines(rail.metroBuilding, q, s));
  ctx.setLineDash([]);
  await tick();

  return canvas;
}

// Channel carve mask: 0..1 at `size`x`size`, blurred so banks slope.
export function rasterizeWaterMask(vectors, size = 512) {
  const q = vectors.q, s = size / GRID_SIZE;
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = ctx.strokeStyle = '#fff';
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.fill(pathFromPolys(vectors.water, q, s));
  for (const kind of ['canal', 'river']) {
    const lines = vectors.rivers.filter(r => r.k === kind).map(r => r.p);
    ctx.lineWidth = (RIVER_WIDTH[kind] + 0.8) * s;
    if (lines.length) ctx.stroke(pathFromLines(lines, q, s));
  }
  const { data } = ctx.getImageData(0, 0, size, size);
  let a = new Float32Array(size * size);
  for (let i = 0; i < a.length; i++) a[i] = data[i * 4] / 255;
  const b = new Float32Array(a.length);
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      let sum = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= size || yy >= size) continue;
        sum += a[yy * size + xx]; n++;
      }
      b[y * size + x] = sum / n;
    }
    a = b.slice();
  }
  return { size, data: a };
}
