// Landmark coordinate probe for the Pune world (#21). Polite Nominatim usage: 1 request/second, identifying UA.
// Output is a research artifact; curated, provenance-tagged results live in fogsplit/pune/landmarks.js.
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const UA = 'nishad-ai-fogsplit-pune/0.1 (https://nishad.ai; landmark verification)';

const QUERIES = [
  ['shaniwar-wada', 'Shaniwar Wada, Pune'],
  ['west-end-mall', 'West End Mall, Aundh, Pune'],
  ['wireless-colony', 'Wireless Colony, Pune'],
  ['balewadi-high-street', 'Balewadi High Street, Pune'],
  ['balewadi-metro', 'Balewadi Metro Station, Pune'],
  ['balewadi-stadium', 'Shree Shiv Chhatrapati Sports Complex, Balewadi, Pune'],
  ['microsoft-pune', 'Microsoft Pune office'],
  ['microsoft-yerwada', 'Microsoft Corporation India Yerwada Pune'],
  ['aundh', 'Aundh, Pune'],
  ['baner', 'Baner, Pune'],
  ['yerwada', 'Yerwada, Pune'],
  ['aga-khan-palace', 'Aga Khan Palace, Pune'],
  ['vetal-tekdi', 'Vetal Tekdi, Pune'],
  ['parvati-hill', 'Parvati Hill, Pune'],
  ['sangam-bridge', 'Sangam Bridge, Pune'],
  ['lakdi-pul', 'Lakdi Pul, Pune'],
  ['holkar-bridge', 'Holkar Bridge, Pune'],
  ['shivaji-bridge', 'Shivaji Bridge, Pune'],
  ['chandni-chowk', 'Chandni Chowk, Pune'],
  ['shivajinagar-station', 'Shivajinagar railway station, Pune'],
  ['pune-junction', 'Pune Junction railway station'],
  ['hinjewadi', 'Hinjewadi, Pune'],
  ['pashan-lake', 'Pashan Lake, Pune'],
  ['ale-phata', 'Alephata, Pune district'],
  ['narayangaon', 'Narayangaon, Pune district'],
  ['junnar', 'Junnar, Pune district'],
  ['shivneri', 'Shivneri Fort, Junnar'],
  ['bhimashankar', 'Bhimashankar Temple'],
  ['bhimashankar-sanctuary', 'Bhimashankar Wildlife Sanctuary'],
  ['pawna-lake', 'Pawna Lake, Maharashtra'],
  ['mulshi-lake', 'Mulshi Lake, Maharashtra'],
  ['lonavala', 'Lonavala, Maharashtra'],
  ['sinhagad', 'Sinhagad Fort'],
  ['khadakwasla', 'Khadakwasla Dam, Pune']
];

const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = {};
for (const [id, q] of QUERIES) {
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=3&q=${encodeURIComponent(q)}`;
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
    const rows = await res.json();
    results[id] = rows.map(r => ({
      lat: Number(Number(r.lat).toFixed(5)), lon: Number(Number(r.lon).toFixed(5)),
      osm: `${r.osm_type}/${r.osm_id}`, cls: `${r.category}:${r.type}`, name: r.display_name.slice(0, 110)
    }));
    console.log(id.padEnd(24), rows.length ? `${results[id][0].lat}, ${results[id][0].lon}  ${results[id][0].cls}  ${results[id][0].name}` : 'NOT FOUND');
  } catch (err) {
    results[id] = { error: String(err) };
    console.log(id.padEnd(24), 'ERROR', err.message);
  }
  await sleep(1100);
}
const out = join(here, '.cache');
await mkdir(out, { recursive: true });
await writeFile(join(out, 'landmark-probe.json'), JSON.stringify(results, null, 2));
