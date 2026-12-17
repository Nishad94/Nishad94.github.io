// Bakes the Pune heightmaps from open Terrarium terrain tiles (AWS Open Data; SRTM-derived over India).
// Output PNGs use the Terrarium RGB encoding so the browser can decode them with a canvas (no binary parser needed).
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodePng, encodePngRgb } from './png.mjs';
import { CACHE_DIR } from './overpass.mjs';
import { USER_AGENT } from './overpass.mjs';
import { REGION_BBOX, gridToLonLat, GRID_SIZE, decodeTerrarium, encodeTerrarium } from '../../fogsplit/pune/geo.js';

const here = dirname(fileURLToPath(import.meta.url));
const OUT = join(here, '..', '..', 'fogsplit', 'pune', 'data');
const TILE = 256;

function lonLatToPixel(lon, lat, z) {
  const n = TILE * 2 ** z;
  const s = Math.sin(lat * Math.PI / 180);
  return { x: (lon + 180) / 360 * n, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n };
}

async function fetchTile(z, x, y, log) {
  const file = join(CACHE_DIR, 'terrarium', String(z), String(x), `${y}.png`);
  try { return await readFile(file); } catch { /* miss */ }
  const url = `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(60000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, buf);
      return buf;
    } catch (err) {
      log?.(`  tile ${z}/${x}/${y} retry ${attempt + 1}: ${err.message}`);
      await new Promise(r => setTimeout(r, 1500 * (attempt + 1)));
    }
  }
  throw new Error(`terrarium tile ${z}/${x}/${y} unavailable`);
}

async function buildMosaic(points, z, log) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of points) {
    const px = lonLatToPixel(p.lon, p.lat, z);
    minX = Math.min(minX, px.x); maxX = Math.max(maxX, px.x);
    minY = Math.min(minY, px.y); maxY = Math.max(maxY, px.y);
  }
  const tx0 = Math.floor(minX / TILE) - 0, tx1 = Math.floor(maxX / TILE);
  const ty0 = Math.floor(minY / TILE) - 0, ty1 = Math.floor(maxY / TILE);
  const w = (tx1 - tx0 + 1) * TILE, h = (ty1 - ty0 + 1) * TILE;
  const elev = new Float32Array(w * h);
  const jobs = [];
  for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) jobs.push([tx, ty]);
  log(`  mosaic z${z}: ${jobs.length} tiles`);
  let next = 0;
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (next < jobs.length) {
      const [tx, ty] = jobs[next++];
      const png = decodePng(await fetchTile(z, tx, ty, log));
      for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
        const i = (y * TILE + x) * png.channels;
        elev[((ty - ty0) * TILE + y) * w + (tx - tx0) * TILE + x] = decodeTerrarium(png.data[i], png.data[i + 1], png.data[i + 2]);
      }
    }
  }));
  return { elev, w, h, ox: tx0 * TILE, oy: ty0 * TILE, z };
}

function sample(m, lon, lat) {
  const p = lonLatToPixel(lon, lat, m.z);
  const x = Math.min(m.w - 1.001, Math.max(0, p.x - m.ox - 0.5)), y = Math.min(m.h - 1.001, Math.max(0, p.y - m.oy - 0.5));
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const e = (xx, yy) => m.elev[yy * m.w + xx];
  return (e(x0, y0) * (1 - fx) + e(x0 + 1, y0) * fx) * (1 - fy) + (e(x0, y0 + 1) * (1 - fx) + e(x0 + 1, y0 + 1) * fx) * fy;
}

async function bakeOne({ file, width, height, zoom, toLonLat, log }) {
  const pts = [toLonLat(0, 0), toLonLat(width - 1, 0), toLonLat(0, height - 1), toLonLat(width - 1, height - 1)];
  const mosaic = await buildMosaic(pts, zoom, log);
  const rgb = Buffer.alloc(width * height * 3);
  let min = Infinity, max = -Infinity;
  for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
    const { lon, lat } = toLonLat(i, j);
    const v = Math.round(sample(mosaic, lon, lat) * 4) / 4; // 25 cm steps compress far better than raw 24-bit noise
    min = Math.min(min, v); max = Math.max(max, v);
    const [r, g, b] = encodeTerrarium(v);
    const o = (j * width + i) * 3;
    rgb[o] = r; rgb[o + 1] = g; rgb[o + 2] = b;
  }
  const png = encodePngRgb(width, height, rgb);
  await mkdir(OUT, { recursive: true });
  await writeFile(join(OUT, file), png);
  log(`  wrote ${file} ${width}x${height} ${(png.length / 1024).toFixed(0)} KB, elevation ${min.toFixed(0)}..${max.toFixed(0)} m`);
  return { file, width, height, zoom, minM: Math.round(min), maxM: Math.round(max), bytes: png.length };
}

export async function bakeHeightmaps(log = console.log) {
  const CORE = 512;
  const core = await bakeOne({
    file: 'height-core.png', width: CORE, height: CORE, zoom: 13, log,
    toLonLat: (i, j) => gridToLonLat((i + 0.5) / CORE * GRID_SIZE, (j + 0.5) / CORE * GRID_SIZE)
  });
  const RW = 384, RH = 488;
  const region = await bakeOne({
    file: 'height-region.png', width: RW, height: RH, zoom: 11, log,
    toLonLat: (i, j) => ({
      lon: REGION_BBOX.west + (i + 0.5) / RW * (REGION_BBOX.east - REGION_BBOX.west),
      lat: REGION_BBOX.north - (j + 0.5) / RH * (REGION_BBOX.north - REGION_BBOX.south)
    })
  });
  return { core, region };
}

if (process.argv[1] && import.meta.url === new URL(`file:///${process.argv[1].replaceAll('\\', '/')}`).href) {
  await bakeHeightmaps();
}
