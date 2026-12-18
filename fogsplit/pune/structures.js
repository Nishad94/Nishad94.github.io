// Bridges and the elevated metro viaduct, planned as box segments + pier cylinders. Pure (no THREE).
// Segment instance layout: [cx, cy, cz, length, thickness, width, rotY, kind]
import { GRID_SIZE, WORLD_SPAN } from './geo.js';
import { unpackLine } from './data.js';

export const SEGMENT_STRIDE = 8;
const WIDTH = { motorway: 0.05, trunk: 0.046, primary: 0.04, secondary: 0.034, tertiary: 0.03, minor: 0.024, lane: 0.02 };
const toWorld = (gx, gy) => [(gx / GRID_SIZE - 0.5) * WORLD_SPAN, (gy / GRID_SIZE - 0.5) * WORLD_SPAN];

function polyline(packed, q) {
  const g = unpackLine(packed, q);
  const pts = [];
  for (let i = 0; i < g.length; i += 2) pts.push(toWorld(g[i], g[i + 1]));
  return pts;
}

function cumulative(pts) {
  const out = [0];
  for (let i = 1; i < pts.length; i++) out.push(out[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return out;
}

function pushSegments(out, piers, pts, { y0, y1, thickness, width, kind, pierEvery, field, minPierHeight }) {
  const dist = cumulative(pts), total = dist[dist.length - 1] || 1;
  let nextPier = pierEvery * 0.5;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 1e-4) continue;
    const ta = dist[i] / total, tb = dist[i + 1] / total;
    const yA = y0 + (y1 - y0) * ta, yB = y0 + (y1 - y0) * tb;
    out.push((ax + bx) / 2, (yA + yB) / 2, (az + bz) / 2, len * 1.04, thickness, width, Math.atan2(-(bz - az), bx - ax), kind);
    while (nextPier <= dist[i + 1]) {
      const t = (nextPier - dist[i]) / (dist[i + 1] - dist[i] || 1);
      const px = ax + (bx - ax) * t, pz = az + (bz - az) * t, deckY = yA + (yB - yA) * t;
      const ground = field.heightAt(px, pz);
      if (deckY - ground > minPierHeight) piers.push(px, ground, pz, deckY - ground - thickness / 2, width * 0.18);
      nextPier += pierEvery;
    }
  }
}

export function planBridges(vectors, field) {
  const q = vectors.q, out = [], piers = [];
  for (const b of vectors.bridges || []) {
    const pts = polyline(b.pts, q);
    if (pts.length < 2) continue;
    const start = field.baseHeight(pts[0][0], pts[0][1]), end = field.baseHeight(pts[pts.length - 1][0], pts[pts.length - 1][1]);
    const lift = 0.016;
    pushSegments(out, piers, pts, {
      y0: start + lift, y1: end + lift, thickness: 0.008, width: WIDTH[b.cls] || 0.03, kind: 0,
      pierEvery: 0.11, field, minPierHeight: 0.03
    });
  }
  return { segments: Float32Array.from(out), segmentCount: out.length / SEGMENT_STRIDE, piers: Float32Array.from(piers), pierCount: piers.length / 5 };
}

// Elevated metro: only viaduct ways are lifted; surface/underground sections are already painted on the ground texture.
export function planMetro(vectors, field) {
  const q = vectors.q, out = [], piers = [], lines = [];
  for (const m of vectors.rail?.metro || []) {
    if (!m.e) continue;
    const pts = polyline(m.p, q);
    if (pts.length < 2) continue;
    const lift = 0.085;
    const gA = field.heightAt(pts[0][0], pts[0][1]), gB = field.heightAt(pts[pts.length - 1][0], pts[pts.length - 1][1]);
    pushSegments(out, piers, pts, { y0: gA + lift, y1: gB + lift, thickness: 0.012, width: 0.028, kind: 1, pierEvery: 0.12, field, minPierHeight: 0.02 });
    lines.push({ name: m.n, pts, y0: gA + lift, y1: gB + lift });
  }
  return { segments: Float32Array.from(out), segmentCount: out.length / SEGMENT_STRIDE, piers: Float32Array.from(piers), pierCount: piers.length / 5, lines };
}

// Angle (radians, THREE rotation.y) of the metro line nearest to a world point; used to align the station model.
export function metroHeadingAt(vectors, wx, wz) {
  const q = vectors.q;
  let best = null;
  for (const m of vectors.rail?.metro || []) {
    const pts = polyline(m.p, q);
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
      const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((wx - ax) * dx + (wz - az) * dz) / l2));
      const d = Math.hypot(wx - (ax + dx * t), wz - (az + dz * t));
      if (!best || d < best.d) best = { d, ang: Math.atan2(-dz, dx) };
    }
  }
  return best && best.d < 0.35 ? best.ang : null;
}
