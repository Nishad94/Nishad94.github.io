// Pune map definition for the sim kernel. Pure data + pure functions (no DOM, no Date, no Math.random) so it stays replay-exact.
//
// Contrast Connectors: each real river crossing joins two very different worlds (peths vs IT corridor), and each bridge
// carries its OWN monsoon-flood pulse (phase differs per bridge) rather than NYC's fixed penalty.
import { lonLatToGrid } from './geo.js';
import { ZONES } from './landmarks.js';
import { PUNE_SIM_DATA } from './sim-data.js';

const grid = (lon, lat) => lonLatToGrid(lon, lat);

const zones = ZONES.filter(z => z.id !== 'frontier').map(z => {
  const p = grid(z.lon, z.lat);
  return { id: z.id, label: z.label, x: Math.round(p.x), y: Math.round(p.y), r: z.r };
});
const zoneById = Object.fromEntries(zones.map(z => [z.id, z]));
const cluster = (id, count, spread) => ({ x: zoneById[id].x, y: zoneById[id].y, spread, count });

export const PUNE_MAP = Object.freeze({
  id: 'pune',
  name: 'Pune Monsoon Crossings',
  shortName: 'Pune',
  tagline: 'Mula–Mutha bridge rushes, Vetal Tekdi climbs, IT-belt surges & the Sahyadri gateways',
  waterStyle: 'river',
  hills: Object.freeze(PUNE_SIM_DATA.hills.map(h => Object.freeze({ ...h }))),
  bridges: Object.freeze(PUNE_SIM_DATA.crossings.map(c => Object.freeze({
    id: c.id, label: c.name || `${c.river} crossing`, x: c.x, y: c.y, basePenaltyMs: c.penaltyMs
  }))),
  zones: Object.freeze(zones),
  initialDrivers: 22,
  driverClusters: Object.freeze([
    cluster('old-city', 8, 150), cluster('aundh-baner', 5, 170), cluster('yerawada', 4, 140),
    cluster('balewadi', 3, 140), cluster('swargate', 2, 120)
  ])
});

const RIVER_HALF_WIDTH = 2.6;   // grid units (~48 m each side of the centre line)
const BRIDGE_RADIUS = 8;        // a bridge deck keeps its span dry

function distToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
  const cx = ax + t * dx, cy = ay + t * dy;
  return { d: Math.hypot(px - cx, py - cy), cx, cy };
}

function nearestRiverPoint(x, y) {
  let best = null;
  for (const river of PUNE_SIM_DATA.rivers) {
    const pts = river.pts;
    for (let i = 0; i + 1 < pts.length; i++) {
      const s = distToSegment(x, y, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
      if (!best || s.d < best.d) best = s;
    }
  }
  return best;
}

const onBridge = (x, y) => PUNE_SIM_DATA.crossings.some(c => Math.hypot(c.x - x, c.y - y) <= BRIDGE_RADIUS);

export function puneIsWater(x, y) {
  const n = nearestRiverPoint(x, y);
  return !!n && n.d < RIVER_HALF_WIDTH && !onBridge(x, y);
}

export function puneSafeLand(x, y) {
  const n = nearestRiverPoint(x, y);
  if (!n || n.d >= RIVER_HALF_WIDTH + 1 || onBridge(x, y)) return { x, y };
  const dx = x - n.cx, dy = y - n.cy, len = Math.hypot(dx, dy) || 1;
  const push = RIVER_HALF_WIDTH + 3;
  return { x: Math.round(n.cx + (dx / len) * push), y: Math.round(n.cy + (dy / len) * push) };
}

function segmentsCross(a, b, c, d) {
  const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
}

export function puneCrossesRiver(dx, dy, rx, ry) {
  const a = [dx, dy], b = [rx, ry];
  for (const river of PUNE_SIM_DATA.rivers) {
    for (let i = 0; i + 1 < river.pts.length; i++) if (segmentsCross(a, b, river.pts[i], river.pts[i + 1])) return true;
  }
  return false;
}

// Extra ETA (ms) when a trip must cross the Mula–Mutha: detour to the cheapest bridge + that bridge's own monsoon pulse.
export function puneCrossingPenaltyMs(d, r, tick) {
  if (!PUNE_SIM_DATA.crossings.length || !puneCrossesRiver(d.x, d.y, r.x, r.y)) return 0;
  const direct = Math.abs(d.x - r.x) + Math.abs(d.y - r.y);
  let best = Infinity;
  for (const c of PUNE_SIM_DATA.crossings) {
    const via = Math.abs(d.x - c.x) + Math.abs(d.y - c.y) + Math.abs(c.x - r.x) + Math.abs(c.y - r.y);
    const flood = Math.sin(tick * 0.012 + c.x * 0.021 + c.y * 0.013) > 0.4 ? 1700 : 0;
    best = Math.min(best, Math.max(0, via - direct) * 6.5 + c.penaltyMs + flood);
  }
  return Math.round(best);
}
