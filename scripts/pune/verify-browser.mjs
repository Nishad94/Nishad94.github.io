// Browser verification for the Pune map: desktop + mobile, loading overlay, map switching, console errors, screenshots.
// Usage: node scripts/pune/verify-browser.mjs [--out <dir>] [--desktop-quality high|medium|low] [--root <dir>] [--url <origin>] [--only desktop|mobile]
// Serves the repo root statically (no Pages build needed; --root _site verifies the built site) and loads three.js from the game's CDN.
// --url https://nishad.ai runs the same read-only checks against a deployed site instead (post-deploy verification).
// Launches on the real GPU via scripts/dev/gl-browser.mjs (falls back to SwiftShader; DEV_GL=swiftshader forces software).
import { mkdir, writeFile } from 'node:fs/promises';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchBrowser } from '../dev/gl-browser.mjs';
import { startStaticServer } from '../dev/static-server.mjs';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = process.argv.slice(2);
const arg = (name, fallback) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : fallback; };
const root = resolve(arg('--root', repoRoot));
const outDir = arg('--out', join(repoRoot, '.pune-verify'));
const desktopQuality = arg('--desktop-quality', 'medium');
await mkdir(outDir, { recursive: true });

const remote = arg('--url', '');
const server = remote ? null : await startStaticServer({ root });
const base = remote ? remote.replace(/\/+$/, '') : server.base;

const report = { base, runs: [] };
const { browser, gl: glProfile, renderer: glRenderer } = await launchBrowser();
report.gl = { profile: glProfile, renderer: glRenderer };
console.error(`[gl] ${glProfile}: ${glRenderer}`);

async function run(name, contextOptions, query) {
  const ctx = await browser.newContext(contextOptions);
  const page = await ctx.newPage();
  const errors = [], failed = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(`pageerror: ${e.message}`));
  page.on('requestfailed', r => failed.push(`${r.url()} ${r.failure()?.errorText}`));
  const result = { name, query, steps: [], errors, failedRequests: failed };
  // Partial results are written after each phase so an interrupted run still leaves evidence behind.
  const flush = () => { result.errors = [...new Set(errors)]; report.partial = report.partial || {}; report.partial[name] = result; writeFile(join(outDir, 'report.partial.json'), JSON.stringify(report, null, 2)).catch(() => {}); };
  const shot = async label => {
    const file = join(outDir, `${name}-${label}.png`);
    const t = Date.now();
    try { await page.screenshot({ path: file, timeout: 240000 }); result.steps.push({ shot: label, file, ms: Date.now() - t }); }
    catch (e) { result.steps.push({ shot: label, failed: e.message.split('\n')[0] }); }
    console.error(`[${name}] ${label} ${Date.now() - t}ms`);
  };
  const state = () => page.evaluate(() => ({ map: window.__FOGSPLIT__?.getState?.()?.mapId, ready: window.__FOGSPLIT__?.isMapReady?.('pune'), info: window.__FOGSPLIT__?.getPuneInfo?.(), calls: window.__FOGSPLIT__?.getDrawCalls?.() }));
  page.on('response', r => { if (r.status() >= 400) failed.push(`HTTP ${r.status()} ${r.url()}`); });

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
  result.audit = await page.evaluate(() => window.__FOGSPLIT__.auditGeometry());
  result.loadingFill = await page.evaluate(() => { const f = document.querySelector('.pune-bar-fill'); return f ? { width: f.style.width, computed: getComputedStyle(f).width } : null; });
  await shot('03-pune-aerial');
  flush();

  // Dismiss the start card, play, and look at the skyline view.
  await page.click('#btn-play').catch(() => {});
  await page.waitForTimeout(1500);
  await shot('04-playing');
  if (args.includes('--quick')) {
    for (const [id, dist] of [['balewadi-high-street', 1.7], ['shaniwar-wada', 1.7]]) {
      await page.evaluate(([i, dd]) => window.__FOGSPLIT__.flyToLandmark(i, dd, true), [id, dist]);
      await page.waitForTimeout(1500);
      await shot(`06-quick-${id}`);
    }
    result.errors = [...new Set(errors)]; await ctx.close(); return result;
  }
  await page.keyboard.press('v');
  await page.waitForTimeout(2500);
  await shot('05-skyline');
  result.afterSkyline = await state();

  // Simulation: the coach guide pauses the sim by design until Step 1 is done, so first prove that, then skip it and prove ticks advance.
  const simProbe = () => page.evaluate(() => { const s = window.__FOGSPLIT__.getState(); return { tick: s.tick, drivers: s.drivers?.length, pings: s.pings?.length, slices: s.stats?.slices, served: s.stats?.served }; });
  const pausedA = await simProbe();
  await page.waitForTimeout(3000);
  const pausedB = await simProbe();
  await page.click('#btn-skip-guide').catch(() => {});
  const t1 = Date.now();
  const running = await simProbe();
  await page.waitForFunction(t => window.__FOGSPLIT__.getState().tick >= t + 40, running.tick, { timeout: 120000 }).catch(() => {});
  const advanced = await simProbe();
  const slice = await page.evaluate(() => {
    const s = window.__FOGSPLIT__.getState();
    const leaf = Object.values(s.nodes).find(n => n.isLeaf && n.depth < s.maxDepth);
    return leaf ? { cellId: leaf.id, ok: window.__FOGSPLIT__.command({ type: 'SPLIT_CELL', cellId: leaf.id }) } : null;
  });
  const afterSlice = await simProbe();
  result.sim = { pausedByGuide: pausedB.tick === pausedA.tick, pausedTick: pausedA.tick, running, advanced, ticksAdvanced: advanced.tick - running.tick, wallMs: Date.now() - t1, slice, afterSlice };
  result.simAdvanced = advanced.tick > running.tick;
  await shot('05b-after-guide-skip');
  flush();

  // Landmark close-ups (camera flies; all landmarks named by the user).
  result.landmarks = [];
  for (const id of (process.env.PUNE_SHOTS || 'shaniwar-wada,west-end-mall,balewadi-high-street,microsoft-yerawada').split(',')) {
    const ok = await page.evaluate(i => window.__FOGSPLIT__.flyToLandmark(i, 2.4, true), id);
    await page.waitForTimeout(1200);
    await shot(`07-landmark-${id}`);
    result.landmarks.push({ id, ok });
  }

  // Calm HUD: the More menu exposes the tools that left the dock; Ctrl+K opens the palette.
  await page.click('#btn-more');
  result.moreMenu = await page.$$eval('#dock-more .util-btn', els => els.map(e => e.id));
  await shot('08-more-menu');
  await page.keyboard.press('Escape');
  if (!contextOptions.isMobile) {
    await page.keyboard.press('Control+k');
    result.palette = await page.$$eval('.cmd-list li', els => els.map(e => e.textContent));
    await shot('08b-command-palette');
    await page.keyboard.press('Escape');
  }

  // People mode: select the owner AI persona, talk to it (gateway mocked, no real model call), then Toffee.
  await page.route('https://nishad-ai-laptop.nishad-dawkhar94.workers.dev/**', route => route.fulfill({
    status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'text/event-stream',
    body: 'data: {"delta":"Hi, I am an AI persona of Nishad. "}\n\ndata: {"delta":"Welcome to Pune!"}\n\ndata: [DONE]\n\n'
  }));
  result.people = { info: (await state()).info?.people };
  await page.waitForFunction(() => document.querySelector('#btn-people') && !document.querySelector('#btn-people').hidden, null, { timeout: 20000 }).catch(() => {});
  result.people.selected = await page.evaluate(() => window.__FOGSPLIT__.selectPerson('nishad'));
  await page.waitForTimeout(3200);
  await shot('09-people-nishad');
  if (await page.$('.pune-talk:not([hidden])')) {
    await page.fill('.talk-input', 'Who are you?');
    await page.click('.talk-send');
    await page.waitForFunction(() => [...document.querySelectorAll('.talk-bot')].some(e => /Welcome to Pune/.test(e.textContent)), null, { timeout: 15000 }).catch(() => {});
    result.people.reply = await page.$$eval('.talk-msg', els => els.map(e => `${e.className.includes('talk-user') ? 'you' : 'bot'}: ${e.textContent}`));
    result.people.badge = await page.textContent('.talk-badge');
    await shot('10-talk-reply');
  }
  result.people.toffee = await page.evaluate(() => window.__FOGSPLIT__.selectPerson('toffee'));
  await page.waitForFunction(() => { const c = window.__FOGSPLIT__.getPuneInfo()?.people?.cat; return c && c !== 'pending'; }, null, { timeout: 90000 }).catch(() => {});
  await page.waitForTimeout(3200);
  await shot('11-people-toffee');
  const catInfo = (await state()).info?.people;
  result.people.cat = { source: catInfo?.cat, error: catInfo?.catError, attached: catInfo?.catAttached };
  result.people.catSource = catInfo?.cat;
  await page.evaluate(() => document.querySelector('.talk-close')?.click());
  await page.keyboard.press('p');
  await page.waitForTimeout(1500);

  // Anyone on the street can be talked to: an unnamed pedestrian must open Talk with a full persona (it used to throw on person: null).
  result.people.background = await page.evaluate(() => window.__FOGSPLIT__.selectBackgroundPerson());
  await page.waitForTimeout(1500);
  result.people.backgroundTalk = await page.evaluate(() => ({ open: Boolean(document.querySelector('.pune-talk:not([hidden])')), name: document.querySelector('.talk-name')?.textContent, role: document.querySelector('.talk-role')?.textContent, badge: document.querySelector('.talk-badge')?.textContent }));
  await shot('11a-people-background');
  await page.evaluate(() => document.querySelector('.talk-close')?.click());

  // Flyover is an automatic orbit ~11 units out; selecting a person must pause it and stay on the street-level close-up.
  await page.keyboard.press('v');
  await page.waitForTimeout(800);
  await page.evaluate(() => window.__FOGSPLIT__.selectPerson('rohan-deshmukh'));
  await page.waitForTimeout(3200);
  const flyView = await page.evaluate(() => window.__FOGSPLIT__.getView());
  result.flyoverFocus = { distance: flyView.distance, closeUp: flyView.distance < 1 };
  await shot('11b-flyover-focus');
  await page.evaluate(() => document.querySelector('.talk-close')?.click());
  await page.keyboard.press('p');
  await page.keyboard.press('v');
  await page.waitForTimeout(1200);
  flush();

  await page.evaluate(() => window.__FOGSPLIT__.flyToLandmark('shaniwar-wada', 2.4));
  await page.waitForTimeout(2500);

  // Switching: Pune -> SF -> NYC -> Pune (cached) -> SF. GPU texture counts must not climb on each revisit (map disposal leak).
  result.switches = [];
  for (const id of ['sf', 'nyc', 'pune', 'sf', 'pune', 'sf']) {
    const t = Date.now();
    await page.evaluate(mapId => window.__FOGSPLIT__.loadMap(mapId), id);
    await page.waitForFunction(mapId => window.__FOGSPLIT__.getState().mapId === mapId, id, { timeout: 120000 });
    await page.waitForTimeout(1800);
    const s = await state();
    const memory = await page.evaluate(() => window.__FOGSPLIT__.getMemory());
    result.switches.push({ id, ms: Date.now() - t, map: s.map, calls: s.calls, memory });
    await shot(`06-switch-${result.switches.length}-${id}`);
  }
  const punes = result.switches.filter(s => s.id === 'pune');
  result.textureLeak = { punePerVisit: punes.map(s => s.memory.textures), growth: punes.length > 1 ? punes.at(-1).memory.textures - punes[0].memory.textures : 0 };
  flush();
  await ctx.close();
  return result;
}

const only = arg('--only', '');
try {
  if (only !== 'mobile') report.runs.push(await run('desktop', { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }, `?v=${Date.now()}#pune=${desktopQuality}`));
  if (only !== 'desktop') report.runs.push(await run('mobile', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148' }, `?v=${Date.now()}`));
} finally {
  await writeFile(join(outDir, 'report.json'), JSON.stringify(report, null, 2));
  await browser.close();
  await server?.close();
}
console.log(JSON.stringify(report, null, 2));
