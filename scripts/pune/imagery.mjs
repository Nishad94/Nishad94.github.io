// Bakes real Sentinel-2 L2A true-colour imagery for the Pune core and the Sahyadri frontier.
// Source: Copernicus Sentinel data (free, full and open) from the Earth Search STAC / AWS Open Data COGs, cropped through the
// public titiler.xyz service. Scenes are fixed (same orbit and date) so a rebuild is reproducible and the seam between the
// two granules (43QCA south / 43QCB north) stays invisible. Writes fogsplit/pune/data/*.jpg plus imagery.json provenance.
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { coreBBox, FRONTIER_SEAM_LAT, FRONTIER_IMAGE_BBOX, M_PER_DEG_LAT, M_PER_DEG_LON } from '../../fogsplit/pune/geo.js';
import { USER_AGENT } from './overpass.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const OUT = join(here, '..', '..', 'fogsplit', 'pune', 'data');
const STAC = 'https://earth-search.aws.element84.com/v1/search';
const TITILER = 'https://titiler.xyz/cog/bbox';

// 14 Nov 2025: post-monsoon (green ghats), cloud cover < 0.001 % on both granules.
export const SCENES = { south: 'S2C_43QCA_20251114_0_L2A', north: 'S2C_43QCB_20251114_0_L2A' };
export const SEAM_LAT = FRONTIER_SEAM_LAT; // inside both granules (CA ends at 18.9905, CB starts at 18.8944)
export const FRONTIER_BBOX = FRONTIER_IMAGE_BBOX;

async function sceneInfo(id) {
  const res = await fetch(STAC, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': USER_AGENT },
    body: JSON.stringify({ collections: ['sentinel-2-l2a'], ids: [id], limit: 1 }), signal: AbortSignal.timeout(60000)
  });
  if (!res.ok) throw new Error(`STAC ${res.status}`);
  const item = (await res.json()).features?.[0];
  if (!item) throw new Error(`Scene ${id} not found in Earth Search`);
  return { id, datetime: item.properties.datetime, cloud: item.properties['eo:cloud_cover'], platform: item.properties.platform, cog: item.assets.visual.href };
}

async function crop(cog, bbox, width, height, file) {
  const { west, south, east, north } = bbox;
  const url = `${TITILER}/${west},${south},${east},${north}/${width}x${height}.jpeg?url=${encodeURIComponent(cog)}&return_mask=false`;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(180000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 20000) throw new Error(`suspiciously small image (${buf.length} bytes)`);
      await writeFile(join(OUT, file), buf);
      return buf.length;
    } catch (err) {
      console.log(`  ${file}: attempt ${attempt + 1} failed (${err.message})`);
      await new Promise(r => setTimeout(r, 1500 * (attempt + 1)));
    }
  }
  throw new Error(`Could not fetch ${file}`);
}

const pxHeight = (bbox, width) => Math.round(width * ((bbox.north - bbox.south) * M_PER_DEG_LAT) / ((bbox.east - bbox.west) * M_PER_DEG_LON));

await mkdir(OUT, { recursive: true });
const south = await sceneInfo(SCENES.south);
const north = await sceneInfo(SCENES.north);
console.log(`scenes: ${south.id} (cloud ${south.cloud}%), ${north.id} (cloud ${north.cloud}%)`);

const core = coreBBox();
const coreBytes = await crop(south.cog, core, 2048, 2048, 'ground-s2-core.jpg');
const southBox = { west: FRONTIER_BBOX.west, east: FRONTIER_BBOX.east, south: FRONTIER_BBOX.south, north: SEAM_LAT };
const northBox = { west: FRONTIER_BBOX.west, east: FRONTIER_BBOX.east, south: SEAM_LAT, north: FRONTIER_BBOX.north };
const W = 1536;
const southH = pxHeight(southBox, W), northH = pxHeight(northBox, W);
const southBytes = await crop(south.cog, southBox, W, southH, 'frontier-s2-south.jpg');
const northBytes = await crop(north.cog, northBox, W, northH, 'frontier-s2-north.jpg');

const meta = {
  v: 1, product: 'Sentinel-2 L2A true colour (TCI), 10 m native', scenes: { south: { ...south, cog: undefined }, north: { ...north, cog: undefined } },
  core: { file: 'ground-s2-core.jpg', bbox: core, width: 2048, height: 2048, bytes: coreBytes },
  frontier: {
    seamLat: SEAM_LAT, bbox: FRONTIER_BBOX,
    south: { file: 'frontier-s2-south.jpg', bbox: southBox, width: W, height: southH, bytes: southBytes },
    north: { file: 'frontier-s2-north.jpg', bbox: northBox, width: W, height: northH, bytes: northBytes }
  }
};
await writeFile(join(OUT, 'imagery.json'), JSON.stringify(meta, null, 2) + '\n');
console.log(`imagery: core ${coreBytes} B, frontier ${southBytes} + ${northBytes} B`);
