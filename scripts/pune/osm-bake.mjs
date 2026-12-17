// Bakes the Pune core vectors from OpenStreetMap (ODbL) into compact quantised JSON (+ the sim data module).
// Raw Overpass responses stay in scripts/pune/.cache (gitignored). Only the baked outputs under fogsplit/pune/data ship.
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { overpass } from './overpass.mjs';
import { CORE_SPAN_M, GRID_PER_M, GRID_SIZE, coreBBox, lonLatToGrid } from '../../fogsplit/pune/geo.js';

const here = dirname(fileURLToPath(import.meta.url));
const OUT = join(here, '..', '..', 'fogsplit', 'pune', 'data');
const Q = 4;                 // 1/4 grid-unit quantisation (~4.6 m)
const MASS_CELL_M = 80;      // building massing cell
const log = (...a) => console.log(...a);

const ROAD_RANK = {
  motorway: 0, motorway_link: 0, trunk: 1, trunk_link: 1, primary: 2, primary_link: 2,
  secondary: 3, secondary_link: 3, tertiary: 4, tertiary_link: 4, unclassified: 5, residential: 5,
  living_street: 6, pedestrian: 6
};
const ROAD_CLASSES = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'lane'];

function tileBoxes(n) {
  const bb = coreBBox();
  const out = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const w = bb.west + (bb.east - bb.west) * i / n, e = bb.west + (bb.east - bb.west) * (i + 1) / n;
    const s = bb.south + (bb.north - bb.south) * j / n, nn = bb.south + (bb.north - bb.south) * (j + 1) / n;
    out.push({ key: `${i}${j}`, bbox: `${s.toFixed(5)},${w.toFixed(5)},${nn.toFixed(5)},${e.toFixed(5)}` });
  }
  return out;
}

async function collect(label, queryFor, tiles) {
  const seen = new Map();
  const run = async (key, bbox, depth = 0) => {
    try {
      const json = await overpass(queryFor(bbox), { label: `${label}-${key}`, log });
      for (const el of json.elements || []) seen.set(`${el.type[0]}${el.id}`, el);
    } catch (err) {
      if (depth >= 2) throw err;
      log(`  ${label}-${key} failed; splitting into 4 sub-tiles`);
      const [s, w, n, e] = bbox.split(',').map(Number);
      const ms = (s + n) / 2, mw = (w + e) / 2;
      const f = v => v.toFixed(5);
      const subs = [[s, w, ms, mw], [s, mw, ms, e], [ms, w, n, mw], [ms, mw, n, e]];
      for (let i = 0; i < 4; i++) await run(`${key}${i}`, subs[i].map(f).join(','), depth + 1);
    }
    await new Promise(r => setTimeout(r, 1500));
  };
  for (const t of tiles) await run(t.key, t.bbox);
  log(`${label}: ${seen.size} unique elements`);
  return [...seen.values()];
}

const toGridPts = geom => (geom || []).map(p => { const g = lonLatToGrid(p.lon, p.lat); return [g.x, g.y]; });

function simplify(pts, eps) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let maxD = 0, idx = -1;
    const [ax, ay] = pts[a], [bx, by] = pts[b];
    const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = pts[i];
      const t = len2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
      const d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
      if (d > maxD) { maxD = d; idx = i; }
    }
    if (maxD > eps && idx > 0) { keep[idx] = 1; stack.push([a, idx], [idx, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

// Delta-coded integer polyline: [x0, y0, dx1, dy1, ...] in 1/Q grid units.
function pack(pts) {
  const out = [];
  let px = 0, py = 0;
  for (const [x, y] of pts) {
    const qx = Math.round(x * Q), qy = Math.round(y * Q);
    out.push(qx - px, qy - py);
    px = qx; py = qy;
  }
  return out;
}

function stitch(segments) {
  const rings = [];
  const open = segments.map(s => s.slice()).filter(s => s.length > 1);
  const same = (a, b) => Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6;
  while (open.length) {
    let cur = open.pop();
    let guard = 0;
    while (!same(cur[0], cur[cur.length - 1]) && guard++ < 5000) {
      const end = cur[cur.length - 1];
      const i = open.findIndex(s => same(s[0], end) || same(s[s.length - 1], end));
      if (i < 0) break;
      const s = open.splice(i, 1)[0];
      cur = cur.concat(same(s[0], end) ? s.slice(1) : s.slice().reverse().slice(1));
    }
    if (cur.length > 3) rings.push(cur);
  }
  return rings;
}

function elementRings(el) {
  if (el.type === 'way') {
    const pts = toGridPts(el.geometry);
    return pts.length > 3 ? [pts] : [];
  }
  if (el.type === 'relation') {
    const outers = (el.members || []).filter(m => m.type === 'way' && m.role !== 'inner' && m.geometry).map(m => toGridPts(m.geometry));
    return stitch(outers);
  }
  return [];
}

const polyArea = pts => {
  let a = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += (pts[j][0] + pts[i][0]) * (pts[j][1] - pts[i][1]);
  return Math.abs(a / 2);
};
const GRID_M2 = (1 / GRID_PER_M) ** 2;

function buildingHeight(tags) {
  const h = parseFloat(String(tags.height ?? '').replace(',', '.'));
  if (Number.isFinite(h) && h > 0) return Math.min(h, 260);
  const lv = parseFloat(tags['building:levels']);
  if (Number.isFinite(lv) && lv > 0) return Math.min(lv * 3.2 + 1.5, 260);
  const b = tags.building;
  if (b === 'apartments' || b === 'dormitory') return 19;
  if (b === 'office' || b === 'hotel') return 26;
  if (b === 'commercial' || b === 'retail' || b === 'hospital' || b === 'university') return 13;
  if (b === 'industrial' || b === 'warehouse' || b === 'school') return 9;
  if (b === 'temple' || b === 'church' || b === 'mosque' || b === 'shrine') return 10;
  return 7;
}

function obb(pts) {
  // Oriented bounding box aligned to the longest edge.
  let best = { len: 0, ang: 0 };
  for (let i = 0; i < pts.length - 1; i++) {
    const dx = pts[i + 1][0] - pts[i][0], dy = pts[i + 1][1] - pts[i][1];
    const len = Math.hypot(dx, dy);
    if (len > best.len) best = { len, ang: Math.atan2(dy, dx) };
  }
  const c = Math.cos(-best.ang), s = Math.sin(-best.ang);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [x, y] of pts) {
    const rx = x * c - y * s, ry = x * s + y * c;
    x0 = Math.min(x0, rx); x1 = Math.max(x1, rx); y0 = Math.min(y0, ry); y1 = Math.max(y1, ry);
  }
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, c2 = Math.cos(best.ang), s2 = Math.sin(best.ang);
  return { cx: mx * c2 - my * s2, cy: mx * s2 + my * c2, w: x1 - x0, d: y1 - y0, ang: best.ang };
}

export async function bakeVectors({ prefetchOnly = false } = {}) {
  const tiles = tileBoxes(4);
  const jobs = {
    roads: () => collect('roads', bb => `[out:json][timeout:240];way["highway"~"^(${Object.keys(ROAD_RANK).join('|')})$"](${bb});out tags geom qt;`, tiles),
    water: () => collect('water', bb => `[out:json][timeout:240];(way["waterway"~"^(river|stream|canal|drain)$"](${bb});way["natural"="water"](${bb});way["waterway"="riverbank"](${bb});rel["natural"="water"](${bb});rel["waterway"="riverbank"](${bb}););out tags geom qt;`, tiles),
    landuse: () => collect('landuse', bb => `[out:json][timeout:240];(way["leisure"~"^(park|garden|golf_course|pitch|recreation_ground|nature_reserve|stadium)$"](${bb});way["landuse"~"^(forest|grass|meadow|recreation_ground|cemetery|farmland|orchard|village_green|residential|commercial|industrial|retail|religious|institutional|military)$"](${bb});way["natural"~"^(wood|scrub|grassland|heath|wetland)$"](${bb});rel["landuse"="forest"](${bb});rel["leisure"="park"](${bb}););out tags geom qt;`, tiles),
    rail: () => collect('rail', bb => `[out:json][timeout:180];way["railway"~"^(rail|subway|light_rail|construction)$"](${bb});out tags geom qt;`, tiles),
    buildings: () => collect('buildings', bb => `[out:json][timeout:300];way["building"](${bb});out tags geom qt;`, tiles)
  };
  if (prefetchOnly) {
    // A second worker walks the jobs in reverse so two workers meet in the middle through the shared on-disk cache.
    for (const name of Object.keys(jobs).reverse()) await jobs[name]();
    return null;
  }
  const roadsEls = await jobs.roads();
  const waterEls = await jobs.water();
  const landEls = await jobs.landuse();
  const railEls = await jobs.rail();
  const bldEls = await jobs.buildings();

  // --- roads ---
  const roads = Object.fromEntries(ROAD_CLASSES.map(c => [c, []]));
  const bridges = [];
  for (const el of roadsEls) {
    const tags = el.tags || {};
    const rank = ROAD_RANK[tags.highway];
    const cls = rank <= 4 ? ROAD_CLASSES[rank] : rank === 5 ? (tags.highway === 'residential' ? 'minor' : 'minor') : 'lane';
    const pts = simplify(toGridPts(el.geometry), cls === 'lane' || cls === 'minor' ? 0.3 : 0.15);
    if (pts.length < 2) continue;
    const entry = pack(pts);
    (roads[cls] ||= []).push(entry);
    if (tags.bridge && tags.bridge !== 'no' && rank <= 4) bridges.push({ name: tags.name || '', cls, pts: pack(pts) });
  }

  // --- water ---
  const rivers = [], waterPolys = [];
  for (const el of waterEls) {
    const tags = el.tags || {};
    if (el.type === 'way' && tags.waterway && tags.waterway !== 'riverbank') {
      const pts = simplify(toGridPts(el.geometry), 0.25);
      if (pts.length > 1) rivers.push({ k: tags.waterway, n: tags.name || '', p: pack(pts) });
    } else {
      for (const ring of elementRings(el)) {
        if (polyArea(ring) * GRID_M2 < 1200) continue;
        waterPolys.push(pack(simplify(ring, 0.25)));
      }
    }
  }

  // --- landuse / green ---
  const landKey = t => t.leisure ? (t.leisure === 'pitch' || t.leisure === 'stadium' ? 'sport' : t.leisure === 'golf_course' ? 'park' : 'park')
    : t.natural ? (t.natural === 'wood' ? 'forest' : t.natural === 'wetland' ? 'wetland' : 'scrub')
    : (t.landuse === 'forest' ? 'forest' : ['grass', 'meadow', 'village_green', 'recreation_ground'].includes(t.landuse) ? 'grass'
      : ['farmland', 'orchard'].includes(t.landuse) ? 'farm' : t.landuse === 'cemetery' ? 'park' : t.landuse || 'other');
  const land = {};
  for (const el of landEls) {
    const key = landKey(el.tags || {});
    for (const ring of elementRings(el)) {
      if (polyArea(ring) * GRID_M2 < 900) continue;
      (land[key] ||= []).push(pack(simplify(ring, 0.3)));
    }
  }

  // --- rail / metro ---
  const rail = { rail: [], metro: [], metroBuilding: [] };
  for (const el of railEls) {
    const tags = el.tags || {};
    const pts = simplify(toGridPts(el.geometry), 0.2);
    if (pts.length < 2) continue;
    if (tags.railway === 'rail') rail.rail.push(pack(pts));
    else if (tags.railway === 'construction') rail.metroBuilding.push(pack(pts));
    else rail.metro.push({ n: tags.name || '', e: tags.bridge === 'viaduct' || tags.layer > 0 ? 1 : 0, p: pack(pts) });
  }

  // --- buildings: massing cells + individual towers/large footprints ---
  const cellG = MASS_CELL_M * GRID_PER_M;
  const cells = new Map();
  const towers = [];
  let kept = 0;
  for (const el of bldEls) {
    const ring = toGridPts(el.geometry);
    if (ring.length < 4) continue;
    const area = polyArea(ring) * GRID_M2;
    if (area < 14) continue;
    kept++;
    const h = buildingHeight(el.tags || {});
    let cx = 0, cy = 0;
    for (const [x, y] of ring) { cx += x; cy += y; }
    cx /= ring.length; cy /= ring.length;
    if (cx < 0 || cy < 0 || cx >= GRID_SIZE || cy >= GRID_SIZE) continue;
    const key = `${Math.floor(cx / cellG)},${Math.floor(cy / cellG)}`;
    const c = cells.get(key) || { i: Math.floor(cx / cellG), j: Math.floor(cy / cellG), area: 0, hw: 0, max: 0 };
    c.area += area; c.hw += h * area; c.max = Math.max(c.max, h);
    cells.set(key, c);
    if (h >= 42 || area >= 6000) {
      const b = obb(ring);
      towers.push([Math.round(b.cx * Q), Math.round(b.cy * Q), Math.round(b.w * Q), Math.round(b.d * Q), Math.round(b.ang * 1000), Math.round(h), (el.tags?.name || '').slice(0, 40)]);
    }
  }
  const cellArea = MASS_CELL_M * MASS_CELL_M;
  const mass = [];
  for (const c of cells.values()) {
    const cover = Math.min(100, Math.round(c.area / cellArea * 100));
    if (cover < 6) continue;
    mass.push(c.i, c.j, cover, Math.round(c.hw / c.area), Math.round(c.max));
  }
  log(`buildings: ${bldEls.length} elements, ${kept} kept, ${cells.size} cells, ${mass.length / 5} mass cells, ${towers.length} towers`);

  const data = {
    v: 1, q: Q, gridSize: GRID_SIZE, spanM: CORE_SPAN_M,
    massCellM: MASS_CELL_M, massCellGrid: +cellG.toFixed(4),
    attribution: '© OpenStreetMap contributors (ODbL 1.0)',
    bakedAt: new Date().toISOString().slice(0, 10),
    roads, bridges, rivers, water: waterPolys, land, rail, mass, towers
  };
  await mkdir(OUT, { recursive: true });
  const json = JSON.stringify(data);
  await writeFile(join(OUT, 'core-vectors.json'), json);
  log(`wrote core-vectors.json ${(json.length / 1024 / 1024).toFixed(2)} MB (uncompressed)`);
  return data;
}

if (process.argv[1] && import.meta.url === new URL(`file:///${process.argv[1].replaceAll('\\', '/')}`).href) {
  await bakeVectors({ prefetchOnly: process.argv.includes('--prefetch-reverse') });
}
