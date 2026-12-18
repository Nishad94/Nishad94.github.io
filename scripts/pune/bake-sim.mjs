// Derives the small, synchronous sim data module (rivers, real bridge crossings, DEM hills) from the baked vectors + heightmap.
// The sim must stay pure/deterministic, so this is generated as static JS (not fetched at runtime).
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodePng } from './png.mjs';
import { GRID_SIZE, decodeTerrarium, lonLatToGrid } from '../../fogsplit/pune/geo.js';

const here = dirname(fileURLToPath(import.meta.url));
const DATA = join(here, '..', '..', 'fogsplit', 'pune', 'data');
const OUT = join(here, '..', '..', 'fogsplit', 'pune', 'sim-data.js');

function unpack(packed, q) {
  const out = [];
  let x = 0, y = 0;
  for (let i = 0; i < packed.length; i += 2) { x += packed[i]; y += packed[i + 1]; out.push([x / q, y / q]); }
  return out;
}
function dp(pts, eps) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const st = [[0, pts.length - 1]];
  while (st.length) {
    const [a, b] = st.pop();
    let md = 0, mi = -1;
    const [ax, ay] = pts[a], [bx, by] = pts[b];
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    for (let i = a + 1; i < b; i++) {
      const t = l2 ? Math.max(0, Math.min(1, ((pts[i][0] - ax) * dx + (pts[i][1] - ay) * dy) / l2)) : 0;
      const d = Math.hypot(pts[i][0] - ax - t * dx, pts[i][1] - ay - t * dy);
      if (d > md) { md = d; mi = i; }
    }
    if (md > eps) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
function segIntersect(a, b, c, d) {
  const r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]];
  const den = r[0] * s[1] - r[1] * s[0];
  if (Math.abs(den) < 1e-9) return null;
  const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den;
  const u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [a[0] + t * r[0], a[1] + t * r[1]] : null;
}

const HILL_NAMES = [
  { name: 'Vetal Tekdi', lon: 73.8153, lat: 18.5256 },
  { name: 'Parvati Hill', lon: 73.8448, lat: 18.4973 },
  { name: 'Taljai Tekdi', lon: 73.8530, lat: 18.4850 },
  { name: 'Baner Hill', lon: 73.7790, lat: 18.5680 }
];

export async function bakeSimData(log = console.log) {
  const vectors = JSON.parse(await readFile(join(DATA, 'core-vectors.json'), 'utf8'));
  const q = vectors.q;

  const rivers = [];
  for (const r of vectors.rivers) {
    if (!/mula|mutha|pavana|pawana|pawna/i.test(r.n) || (r.k !== 'river' && r.k !== 'canal')) continue;
    const pts = dp(unpack(r.p, q), 1.2).map(p => [+p[0].toFixed(1), +p[1].toFixed(1)]);
    if (pts.length > 1) rivers.push({ id: `${r.n.toLowerCase().replace(/[^a-z]+/g, '-')}-${rivers.length}`, name: r.n, pts });
  }

  const crossings = [];
  for (const br of vectors.bridges) {
    const line = unpack(br.pts, q);
    outer: for (const rv of rivers) {
      for (let i = 0; i + 1 < line.length; i++) for (let j = 0; j + 1 < rv.pts.length; j++) {
        const hit = segIntersect(line[i], line[i + 1], rv.pts[j], rv.pts[j + 1]);
        if (hit) {
          const near = crossings.find(c => Math.hypot(c.x - hit[0], c.y - hit[1]) < 7);
          if (near) { if (!near.name && br.name) near.name = br.name; near.cls = Math.min(near.cls, ['motorway', 'trunk', 'primary', 'secondary', 'tertiary'].indexOf(br.cls)); }
          else crossings.push({ id: `x${crossings.length}`, name: br.name || '', x: +hit[0].toFixed(1), y: +hit[1].toFixed(1), river: rv.name, cls: ['motorway', 'trunk', 'primary', 'secondary', 'tertiary'].indexOf(br.cls) });
          break outer;
        }
      }
    }
  }
  crossings.sort((a, b) => a.x - b.x);
  crossings.forEach((c, i) => { c.id = `x${i}`; c.penaltyMs = 1500 + c.cls * 450; });
  log(`rivers: ${rivers.map(r => `${r.name}(${r.pts.length})`).join(', ')}`);
  log(`crossings: ${crossings.length}`);
  for (const c of crossings) log(`  ${c.id} ${c.name || '(unnamed)'} @ ${c.x},${c.y} over ${c.river}`);

  // DEM hills: smoothed local maxima with prominence.
  const core = decodePng(await readFile(join(DATA, 'height-core.png')));
  const W = core.width, H = core.height;
  const elev = new Float32Array(W * H);
  for (let i = 0; i < elev.length; i++) elev[i] = decodeTerrarium(core.data[i * 3], core.data[i * 3 + 1], core.data[i * 3 + 2]);
  const sm = new Float32Array(W * H);
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    let s = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += elev[(y + dy) * W + x + dx];
    sm[y * W + x] = s / 9;
  }
  const R = 18;
  const peaks = [];
  for (let y = R; y < H - R; y += 2) for (let x = R; x < W - R; x += 2) {
    const v = sm[y * W + x];
    if (v < 600) continue;
    let isMax = true, ring = 0, n = 0;
    for (let dy = -R; dy <= R && isMax; dy += 3) for (let dx = -R; dx <= R; dx += 3) {
      const o = sm[(y + dy) * W + x + dx];
      if (o > v + 0.01) { isMax = false; break; }
      if (Math.hypot(dx, dy) > R * 0.85) { ring += o; n++; }
    }
    if (!isMax) continue;
    const prominence = v - ring / Math.max(1, n);
    if (prominence >= 28) peaks.push({ x: (x + 0.5) / W * GRID_SIZE, y: (y + 0.5) / H * GRID_SIZE, elev: v, prominence });
  }
  peaks.sort((a, b) => b.prominence - a.prominence);
  const chosen = [];
  for (const p of peaks) if (chosen.every(c => Math.hypot(c.x - p.x, c.y - p.y) > 60) && chosen.length < 8) chosen.push(p);
  const hills = chosen.map((p, i) => {
    const named = HILL_NAMES.map(n => ({ n, g: lonLatToGrid(n.lon, n.lat) })).find(c => Math.hypot(c.g.x - p.x, c.g.y - p.y) < 65);
    return {
      id: (named ? named.n.name : `ridge-${i + 1}`).toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      label: named ? named.n.name : `Ridge ${i + 1}`,
      x: Math.round(p.x), y: Math.round(p.y),
      r: Math.round(Math.max(80, Math.min(230, p.prominence * 1.6 + 70))),
      height: +Math.max(0.5, Math.min(3, (p.elev - 575) / 92)).toFixed(2),
      elevM: Math.round(p.elev)
    };
  });
  log(`hills: ${hills.map(h => `${h.label}(${h.elevM}m)`).join(', ')}`);

  const src = `// GENERATED by scripts/pune/bake-sim.mjs from OpenStreetMap (ODbL) + terrain tiles. Do not edit by hand.\n`
    + `// © OpenStreetMap contributors. Rivers/bridges are measured; hill radii/heights are fitted to the DEM for gameplay.\n`
    + `export const PUNE_SIM_DATA = ${JSON.stringify({ rivers, crossings, hills }, null, 1)};\n`;
  await writeFile(OUT, src);
  log(`wrote fogsplit/pune/sim-data.js (${(src.length / 1024).toFixed(1)} KB)`);
  return { rivers, crossings, hills };
}

if (process.argv[1] && import.meta.url === new URL(`file:///${process.argv[1].replaceAll('\\', '/')}`).href) {
  await bakeSimData();
}
