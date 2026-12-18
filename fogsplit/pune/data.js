// Pune data loading + terrain sampling. All baked assets live next to this module under ./data/.
import { fetchWithProgress } from './loader.js';
import { GRID_SIZE, WORLD_SPAN, REGION_BBOX, decodeTerrarium, elevationToWorldY, worldToLonLat, WORLD_PER_M } from './geo.js';

const DATA_URL = new URL('./data/', import.meta.url);
export const dataUrl = name => new URL(name, DATA_URL).href;

export async function loadManifest(signal) {
  const res = await fetch(dataUrl('manifest.json'), { signal });
  if (!res.ok) throw new Error(`Pune manifest: HTTP ${res.status}`);
  return res.json();
}

// Decodes a Terrarium PNG into metres. Uses an unmanaged, non-premultiplied bitmap so RGB bytes survive exactly.
export async function decodeHeightPng(buffer) {
  const blob = new Blob([buffer], { type: 'image/png' });
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(bmp.width, bmp.height) : Object.assign(document.createElement('canvas'), { width: bmp.width, height: bmp.height });
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0);
  // ImageBitmap.close() zeroes width/height, so capture them first.
  const w = bmp.width, h = bmp.height;
  bmp.close?.();
  const { data } = ctx.getImageData(0, 0, w, h);
  const elev = new Float32Array(w * h);
  for (let i = 0; i < elev.length; i++) elev[i] = decodeTerrarium(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
  return { w, h, elev };
}

function bilinear(map, fx, fy) {
  const x = Math.min(map.w - 1.0001, Math.max(0, fx)), y = Math.min(map.h - 1.0001, Math.max(0, fy));
  const x0 = Math.floor(x), y0 = Math.floor(y), tx = x - x0, ty = y - y0;
  const e = map.elev, w = map.w;
  return (e[y0 * w + x0] * (1 - tx) + e[y0 * w + x0 + 1] * tx) * (1 - ty) + (e[(y0 + 1) * w + x0] * (1 - tx) + e[(y0 + 1) * w + x0 + 1] * tx) * ty;
}

// Elevation in metres at world (x, z); core heightmap inside the playable window, frontier heightmap beyond it.
export function createElevationSampler(core, region) {
  const half = WORLD_SPAN / 2;
  const regionSpanLon = REGION_BBOX.east - REGION_BBOX.west, regionSpanLat = REGION_BBOX.north - REGION_BBOX.south;
  return function elevationM(wx, wz) {
    if (Math.abs(wx) <= half && Math.abs(wz) <= half) {
      return bilinear(core, (wx / WORLD_SPAN + 0.5) * core.w - 0.5, (wz / WORLD_SPAN + 0.5) * core.h - 0.5);
    }
    if (!region) return 560;
    const { lon, lat } = worldToLonLat(wx, wz);
    return bilinear(region, (lon - REGION_BBOX.west) / regionSpanLon * region.w - 0.5, (REGION_BBOX.north - lat) / regionSpanLat * region.h - 0.5);
  };
}

// Unpack delta-coded quantised polylines produced by scripts/pune/osm-bake.mjs → Float arrays of grid coordinates.
export function unpackLine(packed, q) {
  const out = new Float32Array(packed.length);
  let x = 0, y = 0;
  for (let i = 0; i < packed.length; i += 2) {
    x += packed[i]; y += packed[i + 1];
    out[i] = x / q; out[i + 1] = y / q;
  }
  return out;
}

export function gridToWorldXZ(gx, gy) {
  return { x: (gx / GRID_SIZE - 0.5) * WORLD_SPAN, z: (gy / GRID_SIZE - 0.5) * WORLD_SPAN };
}

export { elevationToWorldY, WORLD_PER_M };

// Loads every baked asset with byte-weighted progress. `tracker` is a loader.js tracker; phases must already exist.
export const SATELLITE_FILES = Object.freeze({ core: 'ground-s2-core.jpg', south: 'frontier-s2-south.jpg', north: 'frontier-s2-north.jpg' });
export const hasSatellite = manifest => Object.values(SATELLITE_FILES).every(f => manifest?.files?.[f]);

async function decodeImage(buffer) {
  return createImageBitmap(new Blob([buffer], { type: 'image/jpeg' }), { colorSpaceConversion: 'none' });
}

export async function loadPuneData({ tracker, signal, includeRegion = true, includeSatellite = true, manifest: preloaded }) {
  const manifest = preloaded || await loadManifest(signal);
  const size = name => manifest.files?.[name]?.bytes || 0;
  const jobs = {
    vectors: { file: 'core-vectors.json', phase: 'streets' },
    core: { file: 'height-core.png', phase: 'terrain' },
    region: includeRegion ? { file: 'height-region.png', phase: 'frontier' } : null
  };
  const useSat = includeSatellite && hasSatellite(manifest);
  const satBytes = Object.values(SATELLITE_FILES).reduce((s, f) => s + size(f), 0);
  for (const job of Object.values(jobs)) if (job) tracker.begin(job.phase, { weight: size(job.file) || undefined });
  if (useSat) tracker.begin('satellite', { weight: satBytes });
  const grab = async job => {
    if (!job) return null;
    const buf = await fetchWithProgress(dataUrl(job.file), (loaded, total) => tracker.report(job.phase, loaded, total || size(job.file) || undefined),
      { signal, expectedBytes: size(job.file) });
    return buf;
  };
  const satLoaded = {};
  const grabSat = async key => {
    const file = SATELLITE_FILES[key];
    const buf = await fetchWithProgress(dataUrl(file), loaded => {
      satLoaded[file] = loaded;
      tracker.report('satellite', Object.values(satLoaded).reduce((s, n) => s + n, 0), satBytes);
    }, { signal, expectedBytes: size(file) });
    return decodeImage(buf);
  };
  const [vectorsBuf, coreBuf, regionBuf, satellite] = await Promise.all([
    grab(jobs.vectors), grab(jobs.core), grab(jobs.region),
    useSat ? Promise.all(Object.keys(SATELLITE_FILES).map(grabSat)).then(([core, south, north]) => ({ core, south, north })) : null
  ]);
  if (satellite) tracker.complete('satellite');
  const vectors = JSON.parse(new TextDecoder().decode(vectorsBuf));
  tracker.complete('streets');
  const core = await decodeHeightPng(coreBuf);
  tracker.complete('terrain');
  const region = regionBuf ? await decodeHeightPng(regionBuf) : null;
  if (region) tracker.complete('frontier');
  return { manifest, vectors, core, region, satellite, elevationM: createElevationSampler(core, region) };
}
