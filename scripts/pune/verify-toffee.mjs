// Focused character check: loads Pune (low tier), selects one character (default Toffee), hides DOM chrome and captures the close-up.
// Usage: node scripts/pune/verify-toffee.mjs --out <dir> [--who <person-id>] [--root <dir>]
import { mkdir, writeFile } from 'node:fs/promises';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchBrowser } from '../dev/gl-browser.mjs';
import { startStaticServer } from '../dev/static-server.mjs';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = process.argv.slice(2);
const arg = (name, fallback) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : fallback; };
const outDir = arg('--out', join(repoRoot, '.pune-verify'));
await mkdir(outDir, { recursive: true });
let server = null, browser = null;
try {
  server = await startStaticServer({ root: resolve(arg('--root', repoRoot)) });
  const base = server.base;
  const launched = await launchBrowser();
  browser = launched.browser;
  console.error(`[gl] ${launched.gl}`);
  await main(base);
} finally {
  await browser?.close().catch(() => {});
  await server?.close();
}

async function main(base) {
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
}
