// Focused Toffee check: loads Pune (low tier), selects Toffee, hides DOM chrome and captures the close-up plus the cat pose.
// Usage: node scripts/pune/verify-toffee.mjs --out <dir>
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { extname, join, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchBrowser } from './browser.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = process.argv.slice(2);
const outDir = args.includes('--out') ? args[args.indexOf('--out') + 1] : join(root, '.pune-verify');
await mkdir(outDir, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary' };
const server = createServer(async (req, res) => {
  try {
    let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (path.endsWith('/')) path += 'index.html';
    const file = normalize(join(root, path));
    if (!file.startsWith(root)) { res.writeHead(403); return res.end(); }
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
    res.end(body);
  } catch { if (!res.headersSent) { res.writeHead(404); res.end('nf'); } else res.end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const { browser, gl: glProfile } = await launchBrowser();
console.error(`[gl] ${glProfile}`);
const page = await (await browser.newContext({ viewport: { width: 900, height: 600 }, deviceScaleFactor: 2 })).newPage();
const errors = [];
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', e => errors.push(`pageerror: ${e.message}`));
await page.goto(`${base}/fogsplit/?v=${Date.now()}#pune=low`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__FOGSPLIT__?.getState?.(), null, { timeout: 60000 });
await page.click('.map-option[data-map="pune"]');
await page.waitForFunction(() => window.__FOGSPLIT__?.getState?.()?.mapId === 'pune', null, { timeout: 240000 });
await page.waitForFunction(() => window.__FOGSPLIT__.getPuneInfo()?.people?.cat === 'glb', null, { timeout: 90000 });
await page.click('#btn-play').catch(() => {});
await page.click('#btn-skip-guide').catch(() => {});
const who = args.includes('--who') ? args[args.indexOf('--who') + 1] : 'toffee';
await page.evaluate(id => window.__FOGSPLIT__.selectPerson(id), who);
// Software GL renders at ~1-2 fps and the camera eases per frame, so wait for it to actually arrive.
await page.waitForFunction(() => window.__FOGSPLIT__.getView().distance < 0.8, null, { timeout: 120000 }).catch(() => {});
await page.waitForTimeout(1500);
const pose = await page.evaluate(() => window.__FOGSPLIT__.getPuneInfo().people.catPose);
await page.addStyleTag({ content: '.pune-talk, .pune-people-layer, .guide-card, #live-objective, .hud-dock, .hud-top, .hud-bottom { visibility: hidden !important; }' });
await page.waitForTimeout(600);
await page.screenshot({ path: join(outDir, `${who}-closeup.png`), timeout: 240000 });
await page.screenshot({ path: join(outDir, `${who}-zoom.png`), timeout: 240000, clip: { x: 450 - 90, y: 300 - 110, width: 180, height: 200 } });
const result = { who, pose, view: await page.evaluate(() => window.__FOGSPLIT__.getView()), errors: [...new Set(errors)] };
await writeFile(join(outDir, `${who}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
await browser.close(); server.close();
