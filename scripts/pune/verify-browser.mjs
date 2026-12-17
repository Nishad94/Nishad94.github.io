// Browser verification for the Pune map: desktop + mobile, loading overlay, map switching, console errors, screenshots.
// Usage: node scripts/pune/verify-browser.mjs [--out <dir>] [--desktop-quality high|medium|low]
// Serves the repo root statically (no Pages build needed) and loads real three.js from the CDN the game already uses.
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { extname, join, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = process.argv.slice(2);
const arg = (name, fallback) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : fallback; };
const outDir = arg('--out', join(root, '.pune-verify'));
const desktopQuality = arg('--desktop-quality', 'medium');
await mkdir(outDir, { recursive: true });

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary', '.hdr': 'application/octet-stream' };
const server = createServer(async (req, res) => {
  try {
    let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (path.endsWith('/')) path += 'index.html';
    const file = normalize(join(root, path));
    if (!file.startsWith(root)) { res.writeHead(403); return res.end(); }
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

const report = { base, runs: [] };
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

async function run(name, contextOptions, query) {
  const ctx = await browser.newContext(contextOptions);
  const page = await ctx.newPage();
  const errors = [], failed = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(`pageerror: ${e.message}`));
  page.on('requestfailed', r => failed.push(`${r.url()} ${r.failure()?.errorText}`));
  const result = { name, query, steps: [], errors, failedRequests: failed };
  const shot = async label => { const file = join(outDir, `${name}-${label}.png`); await page.screenshot({ path: file }); result.steps.push({ shot: label, file }); };
  const state = () => page.evaluate(() => ({ map: window.__FOGSPLIT__?.getState?.()?.mapId, ready: window.__FOGSPLIT__?.isMapReady?.('pune'), info: window.__FOGSPLIT__?.getPuneInfo?.(), calls: window.__FOGSPLIT__?.getDrawCalls?.() }));

  await page.goto(`${base}/fogsplit/${query}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__FOGSPLIT__?.getState?.(), null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  await shot('01-start');
  result.steps.push({ pickerOptions: await page.$$eval('.map-option', els => els.map(e => ({ map: e.dataset.map, text: e.textContent.trim().replace(/\s+/g, ' ') }))) });

  // Pick Pune and sample the overlay while it loads.
  const t0 = Date.now();
  await page.click('.map-option[data-map="pune"]');
  const samples = [];
  let shotMid = false;
  for (let i = 0; i < 400; i++) {
    const o = await page.evaluate(() => {
      const root = document.querySelector('.pune-loading');
      if (!root || root.hidden) return null;
      const bar = root.querySelector('.pune-bar');
      return { pct: root.querySelector('.pune-loading-pct')?.textContent, eta: root.querySelector('.pune-loading-eta')?.textContent, now: bar?.getAttribute('aria-valuenow'), indeterminate: bar?.classList.contains('indeterminate'), phases: [...root.querySelectorAll('.pune-phases li')].map(li => `${li.querySelector('.pune-phase-label').textContent}=${li.dataset.status}`) };
    });
    if (o) {
      samples.push({ t: Date.now() - t0, ...o });
      if (!shotMid && Number(o.now) >= 15) { await shot('02-loading'); shotMid = true; }
    } else if (samples.length) break;
    const s = await state();
    if (s.ready) break;
    await page.waitForTimeout(120);
  }
  if (!shotMid) await shot('02-loading');
  result.loading = { samples: samples.filter((_, i) => i % 6 === 0 || i === samples.length - 1), count: samples.length, totalMs: Date.now() - t0 };
  await page.waitForFunction(() => window.__FOGSPLIT__?.getState?.()?.mapId === 'pune', null, { timeout: 240000 });
  await page.waitForTimeout(2500);
  result.afterLoad = await state();
  await shot('03-pune-aerial');

  // Dismiss the start card, play, and look at the skyline view.
  await page.click('#btn-play').catch(() => {});
  await page.waitForTimeout(1500);
  await shot('04-playing');
  await page.keyboard.press('v');
  await page.waitForTimeout(2500);
  await shot('05-skyline');
  result.afterSkyline = await state();

  const before = await page.evaluate(() => window.__FOGSPLIT__.getState().tick);
  await page.waitForTimeout(1500);
  const after = await page.evaluate(() => window.__FOGSPLIT__.getState().tick);
  result.simAdvanced = after > before;

  // Switching: Pune -> SF -> NYC -> Pune (cached) -> SF.
  result.switches = [];
  for (const id of ['sf', 'nyc', 'pune', 'sf']) {
    const t = Date.now();
    await page.evaluate(mapId => window.__FOGSPLIT__.loadMap(mapId), id);
    await page.waitForFunction(mapId => window.__FOGSPLIT__.getState().mapId === mapId, id, { timeout: 120000 });
    await page.waitForTimeout(1800);
    const s = await state();
    result.switches.push({ id, ms: Date.now() - t, map: s.map, calls: s.calls });
    await shot(`06-switch-${result.switches.length}-${id}`);
  }
  await ctx.close();
  return result;
}

try {
  report.runs.push(await run('desktop', { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }, `?v=${Date.now()}#pune=${desktopQuality}`));
  report.runs.push(await run('mobile', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148' }, `?v=${Date.now()}`));
} finally {
  await writeFile(join(outDir, 'report.json'), JSON.stringify(report, null, 2));
  await browser.close();
  server.close();
}
console.log(JSON.stringify(report, null, 2));
