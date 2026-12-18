// Shared Overpass client for the Pune data bake. Identifying User-Agent (required: anonymous requests get HTTP 406),
// mirror fallback, and an on-disk cache so repeated bakes never re-hit the public servers.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const CACHE_DIR = join(here, '.cache');
export const USER_AGENT = 'nishad-ai-fogsplit-pune/0.1 (https://nishad.ai; open-data bake for a browser game)';
const MIRRORS = [
  'https://overpass-api.de/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter'
];

export async function overpass(query, { label = 'query', retries = 2, log = console.log } = {}) {
  await mkdir(CACHE_DIR, { recursive: true });
  const key = createHash('sha1').update(query).digest('hex').slice(0, 16);
  const file = join(CACHE_DIR, `overpass-${label}-${key}.json`);
  try {
    const cached = JSON.parse(await readFile(file, 'utf8'));
    log(`  cache hit ${label}`);
    return cached;
  } catch { /* miss */ }
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt++) {
    for (const url of MIRRORS) {
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'User-Agent': USER_AGENT, Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ data: query }),
          signal: AbortSignal.timeout(180000)
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        await writeFile(file, JSON.stringify(json));
        log(`  fetched ${label}: ${json.elements?.length ?? 0} elements from ${new URL(url).host}`);
        return json;
      } catch (err) {
        lastError = err;
        log(`  ${label}: ${new URL(url).host} failed (${err.message})`);
      }
    }
    await new Promise(r => setTimeout(r, 4000 * (attempt + 1)));
  }
  throw new Error(`Overpass ${label} failed: ${lastError?.message}`);
}
