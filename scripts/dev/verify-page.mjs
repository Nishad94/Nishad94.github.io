// Generic desktop + mobile page verification on the real GPU: serves a directory, loads a page, waits for a readiness expression,
// optionally evaluates one more expression (e.g. draw calls), screenshots each viewport and writes report.json with timings.
//
//   node scripts/dev/verify-page.mjs --path "/fogsplit/#pune=medium" --ready "window.__FOGSPLIT__?.getState?.()" \
//     --eval "window.__FOGSPLIT__.getDrawCalls()" --out .dev-verify
//   node scripts/dev/verify-page.mjs --root _site --path /fogsplit/ ...        # verify the built site instead of sources
//   node scripts/dev/verify-page.mjs --url https://nishad.ai/fogsplit/ ...     # verify a live URL (read-only)
//
// Exit code 1 on a page error, a readiness timeout or no screenshot. Console 404s are reported, not fatal (static servers lack APIs).
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { launchBrowser } from './gl-browser.mjs';
import { startStaticServer } from './static-server.mjs';

export const VIEWPORTS = Object.freeze({
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
  mobile: {
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148'
  }
});

export function parseArgs(argv) {
  const opts = { path: '/', root: process.cwd(), url: null, out: '.dev-verify', viewports: ['desktop', 'mobile'], ready: null, evalExpr: null, settle: 500, timeout: 60000 };
  const take = (i, name) => { if (i + 1 >= argv.length) throw new Error(`${name} needs a value`); return argv[i + 1]; };
  for (let i = 0; i < argv.length; i++) {
    switch (argv[i]) {
      case '--path': opts.path = take(i++, '--path'); break;
      case '--root': opts.root = resolve(take(i++, '--root')); break;
      case '--url': opts.url = take(i++, '--url'); break;
      case '--out': opts.out = take(i++, '--out'); break;
      case '--viewports': opts.viewports = take(i++, '--viewports').split(',').map(s => s.trim()).filter(Boolean); break;
      case '--ready': opts.ready = take(i++, '--ready'); break;
      case '--eval': opts.evalExpr = take(i++, '--eval'); break;
      case '--settle': opts.settle = Number(take(i++, '--settle')); break;
      case '--timeout': opts.timeout = Number(take(i++, '--timeout')); break;
      default: throw new Error(`unknown argument ${argv[i]}`);
    }
  }
  for (const v of opts.viewports) if (!VIEWPORTS[v]) throw new Error(`unknown viewport "${v}" (use ${Object.keys(VIEWPORTS).join(', ')})`);
  if (!Number.isFinite(opts.settle) || !Number.isFinite(opts.timeout)) throw new Error('--settle and --timeout must be numbers (ms)');
  return opts;
}

async function verifyViewport(browser, name, target, opts, outDir) {
  const ctx = await browser.newContext(VIEWPORTS[name]);
  const page = await ctx.newPage();
  const errors = [], failed = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(`pageerror: ${e.message}`));
  page.on('requestfailed', r => failed.push(`${r.url()} ${r.failure()?.errorText}`));
  page.on('response', r => { if (r.status() >= 400) failed.push(`HTTP ${r.status()} ${r.url()}`); });
  const result = { viewport: name, url: target, errors, failedRequests: failed };
  const t0 = Date.now();
  try {
    await page.goto(target, { waitUntil: 'domcontentloaded', timeout: opts.timeout });
    if (opts.ready) await page.waitForFunction(opts.ready, null, { timeout: opts.timeout });
    result.loadMs = Date.now() - t0;
    await page.waitForTimeout(opts.settle);
    if (opts.evalExpr) result.eval = await page.evaluate(opts.evalExpr);
  } catch (e) { result.readyError = String(e.message).split('\n')[0]; }
  const file = join(outDir, `${name}.png`);
  const t1 = Date.now();
  try { await page.screenshot({ path: file, timeout: opts.timeout }); result.screenshot = { file, ms: Date.now() - t1 }; }
  catch (e) { result.screenshot = { failed: String(e.message).split('\n')[0] }; }
  await ctx.close();
  result.errors = [...new Set(errors)];
  result.failedRequests = [...new Set(failed)];
  return result;
}

// `launch` and `serve` are injectable so cleanup on a failed launch can be unit-tested without a real browser or port.
export async function main(argv = process.argv.slice(2), { launch = launchBrowser, serve = startStaticServer } = {}) {
  const opts = parseArgs(argv);
  const outDir = resolve(opts.out);
  await mkdir(outDir, { recursive: true });
  const started = Date.now();
  let server = null, browser = null;
  const report = { target: opts.url || null, gl: null, root: opts.url ? null : opts.root, runs: [] };
  try {
    server = opts.url ? null : await serve({ root: opts.root });
    const target = opts.url || server.base + opts.path;
    report.target = target;
    const launched = await launch();
    browser = launched.browser;
    const { gl, renderer, software } = launched;
    report.gl = { profile: gl, renderer, software };
    console.error(`[gl] ${gl}: ${renderer}${software ? ' (SOFTWARE - expect slow runs)' : ''}`);
    for (const name of opts.viewports) {
      const run = await verifyViewport(browser, name, target, opts, outDir);
      report.runs.push(run);
      console.error(`[${name}] load ${run.loadMs ?? '-'} ms, screenshot ${run.screenshot?.ms ?? 'FAILED'} ms, ${run.errors.length} console errors`);
    }
  } finally {
    // A failed launch must still release the static server, or its open handle keeps the process alive forever.
    report.wallMs = Date.now() - started;
    if (report.runs.length) await writeFile(join(outDir, 'report.json'), JSON.stringify(report, null, 2));
    await browser?.close().catch(() => {});
    await server?.close();
  }
  const bad = report.runs.some(r => r.readyError || !r.screenshot?.file || r.errors.some(e => e.startsWith('pageerror')));
  console.log(JSON.stringify(report, null, 2));
  process.exitCode = bad ? 1 : 0;
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(e => { console.error(e.message); process.exitCode = 1; });
}
