// Writes fogsplit/pune/data/manifest.json: exact uncompressed byte sizes (used to weight the loading bar honestly) plus a
// SHA-256 per file. Run after dem.mjs / osm-bake.mjs. Fails if a baked file has no credit entry.
import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const DATA = join(here, '..', '..', 'fogsplit', 'pune', 'data');
const { PUNE_CREDITS, creditForFile } = await import(pathToFileURL(join(here, '..', '..', 'fogsplit', 'pune', 'credits.js')).href);

const files = {};
for (const name of (await readdir(DATA)).sort()) {
  if (name === 'manifest.json') continue;
  const buf = await readFile(join(DATA, name));
  const credit = creditForFile(name);
  if (!credit) throw new Error(`${name} has no entry in fogsplit/pune/credits.js`);
  files[name] = { bytes: buf.length, sha256: createHash('sha256').update(buf).digest('hex'), credit: credit.id };
}
const manifest = { v: 1, generatedAt: new Date().toISOString().slice(0, 10), files, credits: PUNE_CREDITS.map(c => c.id) };
await writeFile(join(DATA, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(`manifest.json: ${Object.keys(files).length} files, ${Object.values(files).reduce((s, f) => s + f.bytes, 0)} bytes`);
