// Rasterises the baked OSM vectors into the ground texture (and a water mask used to carve river channels).
// Everything here is measured OpenStreetMap geometry; colours/widths are stylised for readability at city scale.
import { GRID_SIZE } from './geo.js';
import { unpackLine } from './data.js';

const nextFrame = () => new Promise(r => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(() => r()) : setTimeout(r, 0)));

export const LAND_COLORS = {
  farm: '#647547', grass: '#4a6b3c', scrub: '#566942', wetland: '#346354', forest: '#244c2a',
  residential: '#4c5359', commercial: '#454c57', industrial: '#414752', retail: '#4b505c',
  religious: '#57584d', institutional: '#4b535a', military: '#425740', park: '#2f6b3a', sport: '#387643', other: '#4f5d48'
};
const LAND_ORDER = ['farm', 'grass', 'scrub', 'wetland', 'forest', 'residential', 'commercial', 'industrial', 'retail', 'religious', 'institutional', 'military', 'park', 'sport', 'other'];
const ROAD_STYLE = {
  lane: { w: 0.55, c: '#2e333d', casing: null },
  minor: { w: 0.95, c: '#2a2f39', casing: '#3e434d' },
  tertiary: { w: 1.5, c: '#272c36', casing: '#444954' },
  secondary: { w: 2.0, c: '#252a33', casing: '#4a5059' },
  primary: { w: 2.6, c: '#232831', casing: '#52565e' },
  trunk: { w: 3.1, c: '#20252e', casing: '#575b61' },
  motorway: { w: 3.7, c: '#1d222b', casing: '#5e6165' }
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

function makeRectCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

// Smoothly feathers the outer 8% perimeter back into raw Sentinel-2 + monsoon Deccan green-olive so no hard core rectangle reads against the Sahyadri frontier.
function featherGroundBorder(ctx, size, satellite) {
  const edge = Math.max(8, Math.round(size * 0.08));
  if (satellite) {
    const sw = satellite.naturalWidth || satellite.width;
    const sh = satellite.naturalHeight || satellite.height;
    if (sw > 0 && sh > 0) {
      const hStrip = makeRectCanvas(size, edge);
      const hc = hStrip.getContext('2d');
      const vStrip = makeRectCanvas(edge, size);
      const vc = vStrip.getContext('2d');

      const blendH = (sy, dy, fromEdge) => {
        hc.globalCompositeOperation = 'source-over';
        hc.clearRect(0, 0, size, edge);
        hc.drawImage(satellite, 0, sy, sw, sh * 0.08, 0, 0, size, edge);
        hc.globalCompositeOperation = 'destination-in';
        const g = hc.createLinearGradient(0, fromEdge ? 0 : edge, 0, fromEdge ? edge : 0);
        g.addColorStop(0, 'rgba(0,0,0,1)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        hc.fillStyle = g;
        hc.fillRect(0, 0, size, edge);
        ctx.drawImage(hStrip, 0, dy);
      };
      const blendV = (sx, dx, fromEdge) => {
        vc.globalCompositeOperation = 'source-over';
        vc.clearRect(0, 0, edge, size);
        vc.drawImage(satellite, sx, 0, sw * 0.08, sh, 0, 0, edge, size);
        vc.globalCompositeOperation = 'destination-in';
        const g = vc.createLinearGradient(fromEdge ? 0 : edge, 0, fromEdge ? edge : 0, 0);
        g.addColorStop(0, 'rgba(0,0,0,1)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        vc.fillStyle = g;
        vc.fillRect(0, 0, edge, size);
        ctx.drawImage(vStrip, dx, 0);
      };

      blendH(0, 0, true);
      blendH(sh * 0.92, size - edge, false);
      blendV(0, 0, true);
      blendV(sw * 0.92, size - edge, false);
      hStrip.width = hStrip.height = 0;
      vStrip.width = vStrip.height = 0;
    }
  }

  const peak = satellite ? 0.34 : 0.86;
  const col0 = `rgba(79, 93, 72, ${peak})`;
  const col1 = 'rgba(79, 93, 72, 0)';
  const drawEdgeGrad = (x0, y0, x1, y1, rx, ry, rw, rh) => {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, col0);
    g.addColorStop(1, col1);
    ctx.fillStyle = g;
    ctx.fillRect(rx, ry, rw, rh);
  };
  drawEdgeGrad(0, 0, 0, edge, 0, 0, size, edge);
  drawEdgeGrad(0, size, 0, size - edge, 0, size - edge, size, edge);
  drawEdgeGrad(0, 0, edge, 0, 0, 0, edge, size);
  drawEdgeGrad(size, 0, size - edge, 0, size - edge, 0, edge, size);
}

export async function rasterizeGround(vectors, { size = 2048, onProgress, satellite = null } = {}) {
  const q = vectors.q, s = size / GRID_SIZE;
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d');
  const steps = 6;
  let step = 0;
  const tick = async () => { onProgress?.(++step / steps); await nextFrame(); };

  ctx.fillStyle = '#4f5d48';
  ctx.fillRect(0, 0, size, size);
  // Real Sentinel-2 true colour is the albedo base; keep it clean without warm screen washes so it matches the Sahyadri frontier.
  if (satellite) {
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(satellite, 0, 0, size, size);
  }

  for (const key of LAND_ORDER) {
    const polys = vectors.land?.[key];
    if (!polys?.length) continue;
    const isLush = key === 'park' || key === 'forest' || key === 'sport' || key === 'wetland';
    const isUrban = key === 'residential' || key === 'commercial' || key === 'industrial' || key === 'retail' || key === 'other';
    ctx.globalAlpha = satellite ? (isLush ? 0.34 : isUrban ? 0.08 : 0.16) : 1;
    ctx.fillStyle = LAND_COLORS[key] || LAND_COLORS.other;
    if (ctx.globalAlpha > 0) ctx.fill(pathFromPolys(polys, q, s));
  }
  ctx.globalAlpha = 1;
  await tick();

  // Built-up fabric from building massing cells when imagery is absent: cool-slate twilight urban pads under the 3D blocks.
  const cell = vectors.massCellGrid * s;
  const mass = vectors.mass;
  if (!satellite) {
    for (let i = 0; i < mass.length; i += 5) {
      const cover = mass[i + 2], h = mass[i + 3];
      const shade = h > 22 ? '#3e4652' : h > 10 ? '#474e56' : '#53514b';
      ctx.globalAlpha = Math.min(0.9, 0.42 + cover / 135);
      ctx.fillStyle = shade;
      ctx.fillRect(mass[i] * cell, mass[i + 1] * cell, cell, cell);
    }
    ctx.globalAlpha = 1;
  }
  await tick();

  // Rich Mula-Mutha water with soft turquoise bank tint and subtle central current gleam.
  ctx.lineCap = ctx.lineJoin = 'round';
  const waterPolys = pathFromPolys(vectors.water, q, s);
  ctx.globalAlpha = satellite ? 0.45 : 0.72;
  ctx.strokeStyle = '#2d7e8a';
  ctx.lineWidth = 2.8 * s;
  ctx.stroke(waterPolys);
  ctx.globalAlpha = satellite ? 0.78 : 1;
  ctx.fillStyle = '#1f5878';
  ctx.fill(waterPolys);
  for (const kind of ['drain', 'stream', 'canal', 'river']) {
    const lines = vectors.rivers.filter(r => r.k === kind).map(r => r.p);
    if (!lines.length) continue;
    const path = pathFromLines(lines, q, s);
    if (kind === 'river' || kind === 'canal') {
      ctx.globalAlpha = satellite ? 0.42 : 0.68;
      ctx.strokeStyle = '#2d7e8a';
      ctx.lineWidth = (RIVER_WIDTH[kind] + 2.2) * s;
      ctx.stroke(path);
    }
    ctx.globalAlpha = satellite ? 0.82 : 1;
    ctx.strokeStyle = kind === 'river' ? '#1f5878' : kind === 'canal' ? '#246380' : '#2c6f86';
    ctx.lineWidth = RIVER_WIDTH[kind] * s;
    ctx.stroke(path);
    if (kind === 'river') {
      ctx.globalAlpha = 0.24;
      ctx.strokeStyle = '#7acbe0';
      ctx.lineWidth = RIVER_WIDTH[kind] * 0.36 * s;
      ctx.stroke(path);
    }
  }
  ctx.globalAlpha = 1;
  await tick();

  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.globalAlpha = satellite ? 0.9 : 1;
  for (const cls of ROAD_DRAW_ORDER) {
    const lines = vectors.roads[cls];
    if (!lines?.length) continue;
    const st = ROAD_STYLE[cls];
    const path = pathFromLines(lines, q, s);
    if (st.casing) { ctx.strokeStyle = st.casing; ctx.lineWidth = (st.w + 0.65) * s; ctx.stroke(path); }
    ctx.strokeStyle = st.c; ctx.lineWidth = st.w * s; ctx.stroke(path);
  }
  ctx.globalAlpha = 1;
  await tick();

  // Warm golden twilight dashed lane markings on the arterial network.
  ctx.setLineDash([5 * s * 0.48, 5 * s * 0.52]);
  ctx.strokeStyle = 'rgba(255, 214, 130, 0.58)';
  ctx.lineWidth = Math.max(0.6, 0.16 * s);
  for (const cls of ['secondary', 'primary', 'trunk', 'motorway']) {
    if (vectors.roads[cls]?.length) ctx.stroke(pathFromLines(vectors.roads[cls], q, s));
  }
  ctx.setLineDash([]);
  await tick();

  const rail = vectors.rail;
  if (rail.rail?.length) { ctx.strokeStyle = '#6f747d'; ctx.lineWidth = 0.85 * s; ctx.stroke(pathFromLines(rail.rail, q, s)); }
  ctx.strokeStyle = 'rgba(116, 102, 150, 0.58)'; ctx.lineWidth = 1.1 * s;
  ctx.stroke(pathFromLines((rail.metro || []).map(m => m.p), q, s));
  ctx.setLineDash([3 * s, 2.5 * s]); ctx.strokeStyle = 'rgba(220, 170, 84, 0.52)'; ctx.lineWidth = 0.95 * s;
  if (rail.metroBuilding?.length) ctx.stroke(pathFromLines(rail.metroBuilding, q, s));
  ctx.setLineDash([]);

  featherGroundBorder(ctx, size, satellite);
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
