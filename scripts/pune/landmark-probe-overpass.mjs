// Resolves landmarks Nominatim could not find (#21), using Overpass name/tag queries.
import { overpass } from './overpass.mjs';

const BOXES = {
  city: '18.45,73.70,18.65,73.95',
  region: '18.30,73.35,19.30,74.10'
};
const queries = {
  commerzone: `[out:json][timeout:90];nwr["name"~"Commerzone|Commerz One|Samrat Ashok",i](18.50,73.85,18.60,73.95);out center tags 20;`,
  bridges: `[out:json][timeout:90];(way["name"~"Lakdi|Sangam|Holkar|Shivaji|Bund Garden|Sambhaji|Aundh|Baner|Chandni",i]["bridge"](${BOXES.city}););out center tags 60;`,
  region: `[out:json][timeout:120];(nwr["name"~"Pawna|Pavana|Pawana|Alephata|Ale Phata|Bhimashankar|Manikdoh|Yedgaon|Lenyadri",i](${BOXES.region}););out center tags 80;`,
  chandni: `[out:json][timeout:60];nwr["name"~"Chandni Chowk",i](${BOXES.city});out center tags 20;`
};

for (const [label, q] of Object.entries(queries)) {
  const json = await overpass(q, { label });
  const rows = (json.elements || []).map(e => ({
    id: `${e.type}/${e.id}`,
    lat: +(e.lat ?? e.center?.lat ?? 0).toFixed(5),
    lon: +(e.lon ?? e.center?.lon ?? 0).toFixed(5),
    name: e.tags?.name || e.tags?.['name:en'] || '',
    kind: ['railway', 'station', 'natural', 'water', 'waterway', 'highway', 'bridge', 'amenity', 'historic', 'office', 'building']
      .map(k => e.tags?.[k] ? `${k}=${e.tags[k]}` : '').filter(Boolean).slice(0, 3).join(' ')
  }));
  console.log(`\n## ${label} (${rows.length})`);
  for (const r of rows.slice(0, 40)) console.log(`${r.id.padEnd(16)} ${r.lat}, ${r.lon}  ${r.name}  [${r.kind}]`);
}
