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
// Allowed texture growth between the second and last Pune visit; override with --texture-growth-max for investigations.
const TEXTURE_GROWTH_MAX = Number(arg('--texture-growth-max', 0));
await mkdir(outDir, { recursive: true });

const remote = arg('--url', '');
let server = null, browser = null;
let base = remote ? remote.replace(/\/+$/, '') : null;
const report = { base, runs: [] };

async function run(name, contextOptions, query) {
  const ctx = await browser.newContext(contextOptions);
  const page = await ctx.newPage();
  const errors = [], failed = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(`pageerror: ${e.message}`));
  page.on('requestfailed', r => failed.push(`${r.url()} ${r.failure()?.errorText}`));
  const result = { name, query, steps: [], errors, failedRequests: failed, failures: [] };
  const fail = msg => { result.failures.push(msg); console.error(`[${name}] CHECK FAILED: ${msg}`); };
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
  await page.waitForTimeout(1800);
  await shot('01-sf-freeroam');
  result.steps.push({ pickerOptions: await page.$$eval('.map-option', els => els.map(e => ({ map: e.dataset.map, text: e.textContent.trim().replace(/\s+/g, ' ') }))) });

  // Verify instant free-roam SF entry: no blocking start/algo modal, no guide card, no batch button, passive traffic running.
  const sfUi = await page.evaluate(() => ({
    hasStartModal: Boolean(document.getElementById('start-modal')),
    hasGuideCard: Boolean(document.getElementById('guide-card')),
    hasBatchBtn: Boolean(document.getElementById('batch-btn')),
    tick0: window.__FOGSPLIT__.getState().tick,
    oddities: window.__FOGSPLIT__.getOddities().length
  }));
  await page.waitForTimeout(1500);
  const sfTick1 = await page.evaluate(() => window.__FOGSPLIT__.getState().tick);
  result.freeRoam = { ...sfUi, tick1: sfTick1, passiveTrafficActive: sfTick1 > sfUi.tick0 };
  if (sfUi.hasStartModal || sfUi.hasGuideCard || sfUi.hasBatchBtn) fail('legacy algo/dispatch UI elements still present in free-roam');
  if (!(sfTick1 > sfUi.tick0)) fail('passive city traffic did not advance automatically on instant free-roam load');
  if (sfUi.oddities < 5) fail(`expected SF oddities >= 5, got ${sfUi.oddities}`);

  // Regression #2: inline city switcher must stay completely inside the viewport (no clipping on 390px phone).
  result.switcherLayout = await page.evaluate(() => {
    const vw = window.innerWidth;
    const brand = document.querySelector('.hud-brand')?.getBoundingClientRect();
    const pills = [...document.querySelectorAll('.city-switcher .city-pill')].map(el => {
      const r = el.getBoundingClientRect();
      return { map: el.dataset.map, left: +r.left.toFixed(1), right: +r.right.toFixed(1), width: +r.width.toFixed(1) };
    });
    return { vw, brandRight: brand ? +brand.right.toFixed(1) : null, pills, allFit: pills.every(p => p.left >= 0 && p.right <= vw + 0.5 && p.width >= 36) };
  });
  if (!result.switcherLayout.allFit || result.switcherLayout.brandRight > result.switcherLayout.vw + 0.5) {
    fail(`city switcher overflows ${result.switcherLayout.vw}px viewport (brandRight=${result.switcherLayout.brandRight}, pills=${JSON.stringify(result.switcherLayout.pills)})`);
  }

  // SF live oddity (police chase + cat rubbing feet) & Golden Gate Bridge 3D interior swoop-in.
  await page.evaluate(() => window.__FOGSPLIT__.triggerOddity('sf-chase-bike'));
  await page.waitForTimeout(900);
  result.sfOddity = await page.evaluate(() => ({ cardOpen: Boolean(document.querySelector('.oddity-card:not([hidden])')), title: document.querySelector('.oddity-title')?.textContent, journal: window.__FOGSPLIT__.getJournal().found }));
  if (!result.sfOddity.cardOpen || result.sfOddity.journal < 1) fail('tapping SF police chase oddity did not open Field Note or increment Journal');
  await shot('01b-sf-oddity');
  await page.evaluate(() => document.querySelector('.oddity-close')?.click());

  // Regressions #3, #4 & drawer hiding: instant interior entry must save the outer city pose AND hide/disable outer chrome + open drawers.
  await page.evaluate(() => document.getElementById('btn-evolve-city')?.click());
  await page.waitForTimeout(200);
  const viewBeforeGgb = await page.evaluate(() => window.__FOGSPLIT__.getView());
  await page.evaluate(() => window.__FOGSPLIT__.enterInterior('golden-gate-bridge', { instant: true }));
  await page.waitForTimeout(1200);
  result.interiorChrome = await page.evaluate(() => {
    const hudTop = document.querySelector('.hud-top');
    const hudDock = document.querySelector('.hud-dock');
    const overlay = document.getElementById('overlay-layer');
    const evolve = document.getElementById('evolve-drawer');
    const pill = document.querySelector('.city-pill');
    const portal = document.querySelector('.map-landmark.is-portal');
    return {
      topInert: Boolean(hudTop?.inert),
      dockInert: Boolean(hudDock?.inert),
      overlayInert: Boolean(overlay?.inert),
      drawerInert: Boolean(evolve?.inert),
      topVis: hudTop ? getComputedStyle(hudTop).visibility : null,
      drawerVis: evolve ? getComputedStyle(evolve).visibility : null,
      drawerPe: evolve ? getComputedStyle(evolve).pointerEvents : null,
      pillPe: pill ? getComputedStyle(pill).pointerEvents : null,
      portalPe: portal ? getComputedStyle(portal).pointerEvents : null
    };
  });
  if (!result.interiorChrome.topInert || !result.interiorChrome.dockInert || !result.interiorChrome.overlayInert ||
      !result.interiorChrome.drawerInert || result.interiorChrome.topVis !== 'hidden' ||
      result.interiorChrome.drawerVis !== 'hidden' || result.interiorChrome.drawerPe !== 'none' ||
      result.interiorChrome.pillPe !== 'none' ||
      (result.interiorChrome.portalPe && result.interiorChrome.portalPe !== 'none')) {
    fail(`outer city chrome or drawer remained visible/interactive inside interior: ${JSON.stringify(result.interiorChrome)}`);
  }
  await page.evaluate(() => window.__FOGSPLIT__.selectInteriorPlaque('cable-spinning', { instant: true }));
  await page.waitForTimeout(900);
  result.ggbInterior = await page.evaluate(() => window.__FOGSPLIT__.getInteriorInfo());
  if (!result.ggbInterior?.active || result.ggbInterior.id !== 'golden-gate-bridge') fail('Golden Gate Bridge 3D interior did not activate');
  await shot('01c-ggb-interior');
  await page.evaluate(() => window.__FOGSPLIT__.exitInterior());
  await page.waitForTimeout(800);
  await page.evaluate(() => document.getElementById('btn-close-evolve')?.click());
  const viewAfterGgb = await page.evaluate(() => window.__FOGSPLIT__.getView());
  const poseDrift = Math.hypot(...viewAfterGgb.center.map((v, i) => v - viewBeforeGgb.center[i]));
  result.instantPoseRestore = { before: viewBeforeGgb.center.map(n => +n.toFixed(3)), after: viewAfterGgb.center.map(n => +n.toFixed(3)), drift: +poseDrift.toFixed(3) };
  if (poseDrift > 0.15) fail(`instant interior exit failed to restore outer city view (drift=${poseDrift.toFixed(3)})`);
  flush();

  // Switch to Pune via inline City Switcher and sample the honest loading overlay.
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
  if (result.audit.bad?.length) fail(`geometry audit found ${result.audit.bad.length} NaN/Infinity meshes`);
  result.loadingFill = await page.evaluate(() => { const f = document.querySelector('.pune-bar-fill'); return f ? { width: f.style.width, computed: getComputedStyle(f).width } : null; });
  await shot('03-pune-aerial');
  flush();

  if (args.includes('--quick')) {
    for (const [id, dist] of [['balewadi-high-street', 1.7], ['shaniwar-wada', 1.7]]) {
      await page.evaluate(([i, dd]) => window.__FOGSPLIT__.flyToLandmark(i, dd, true), [id, dist]);
      await page.waitForTimeout(1500);
      await shot(`06-quick-${id}`);
    }
    result.errors = [...new Set(errors)]; await ctx.close(); return result;
  }

  // Golden-hour Skyline view of Pune (compare directly against SF!).
  await page.keyboard.press('v');
  await page.waitForTimeout(2500);
  await shot('05-pune-skyline');
  result.afterSkyline = await state();

  // Passive simulation check on Pune (no guide pause — ticks must flow continuously).
  const simProbe = () => page.evaluate(() => { const s = window.__FOGSPLIT__.getState(); return { tick: s.tick, drivers: s.drivers?.length }; });
  const running0 = await simProbe();
  const t1 = Date.now();
  await page.waitForFunction(t => window.__FOGSPLIT__.getState().tick >= t + 30, running0.tick, { timeout: 120000 }).catch(() => {});
  const advanced = await simProbe();
  result.sim = { running: running0, advanced, ticksAdvanced: advanced.tick - running0.tick, wallMs: Date.now() - t1 };
  result.simAdvanced = advanced.tick > running0.tick;
  if (!result.simAdvanced) fail('Pune passive traffic simulation did not advance');
  flush();

  // Landmark close-ups (hero Shaniwar Wada + West End Mall + Balewadi High Street + Microsoft Commerzone).
  result.landmarks = [];
  for (const id of (process.env.PUNE_SHOTS || 'shaniwar-wada,west-end-mall,balewadi-high-street,microsoft-yerawada').split(',')) {
    const ok = await page.evaluate(i => window.__FOGSPLIT__.flyToLandmark(i, 2.2, true), id);
    await page.waitForTimeout(1200);
    await shot(`07-landmark-${id}`);
    result.landmarks.push({ id, ok });
  }

  // Shaniwar Wada 3D Interior + Regression #7: People mode must suspend cleanly inside interior and restore on exit.
  await page.click('#btn-people');
  await page.waitForTimeout(400);
  await page.evaluate(() => window.__FOGSPLIT__.enterInterior('shaniwar-wada', { instant: true }));
  await page.waitForTimeout(1200);
  await page.keyboard.press('p');
  await page.waitForTimeout(200);
  const peopleInInterior = await page.evaluate(() => {
    const layer = document.querySelector('.pune-people-layer');
    return { layerHidden: Boolean(layer?.hidden), layerInert: Boolean(layer?.inert), bodyPeopleMode: document.body.classList.contains('people-mode') };
  });
  if (!peopleInInterior.layerHidden || !peopleInInterior.layerInert || peopleInInterior.bodyPeopleMode) {
    fail(`People mode stayed active inside Shaniwar Wada interior: ${JSON.stringify(peopleInInterior)}`);
  }
  await shot('07b-wada-interior-1732');
  await page.evaluate(() => window.__FOGSPLIT__.selectInteriorPlaque('hazari-karanje', { instant: true }));
  await page.waitForTimeout(900);
  const wada1732 = await page.evaluate(() => window.__FOGSPLIT__.getInteriorInfo());
  await page.evaluate(() => window.__FOGSPLIT__.setInteriorMode('present'));
  await page.waitForTimeout(900);
  await shot('07c-wada-interior-present');
  const wadaPresent = await page.evaluate(() => window.__FOGSPLIT__.getInteriorInfo());
  result.wadaInterior = { mode1732: wada1732?.mode, modePresent: wadaPresent?.mode, peopleInInterior };
  if (!wada1732?.active || wada1732.mode !== '1732' || wadaPresent?.mode !== 'present') fail('Shaniwar Wada 3D interior or 1732/present toggle failed');
  await page.evaluate(() => window.__FOGSPLIT__.exitInterior());
  await page.waitForTimeout(700);
  const peopleAfterInterior = await page.evaluate(() => {
    const layer = document.querySelector('.pune-people-layer');
    return { layerHidden: Boolean(layer?.hidden), bodyPeopleMode: document.body.classList.contains('people-mode') };
  });
  result.wadaInterior.peopleAfterInterior = peopleAfterInterior;
  if (peopleAfterInterior.layerHidden || !peopleAfterInterior.bodyPeopleMode) {
    fail(`People mode did not restore after exiting Shaniwar Wada: ${JSON.stringify(peopleAfterInterior)}`);
  }
  await page.click('#btn-people');
  await page.waitForTimeout(600);

  // Edge-case regression: tapping a pedestrian WITHOUT People mode -> entering Shaniwar Wada -> returning must restore minDistance >= 2.1.
  await page.evaluate(() => window.__FOGSPLIT__.selectBackgroundPerson({ enableMode: false }));
  await page.waitForTimeout(1600);
  const directTapBefore = await page.evaluate(() => window.__FOGSPLIT__.getView());
  await page.evaluate(() => window.__FOGSPLIT__.enterInterior('shaniwar-wada', { instant: true }));
  await page.waitForTimeout(600);
  await page.evaluate(() => window.__FOGSPLIT__.exitInterior());
  await page.waitForTimeout(3500);
  const directTapAfter = await page.evaluate(() => window.__FOGSPLIT__.getView());
  result.directTapInteriorRestore = { beforeMin: directTapBefore.minDistance, afterMin: directTapAfter.minDistance, afterDist: +directTapAfter.distance.toFixed(2) };
  if (!(directTapBefore.minDistance < 0.1 && directTapAfter.minDistance >= 2.1)) {
    fail(`direct walker tap -> interior -> exit did not restore orbit limits: ${JSON.stringify(result.directTapInteriorRestore)}`);
  }

  // Pune Live Oddities + Regression #5: clicking Talk to Toffee must close the Field Note first so Talk is unobstructed on mobile.
  await page.evaluate(() => window.__FOGSPLIT__.triggerOddity('pune-cat-toffee'));
  await page.waitForTimeout(1000);
  result.puneOddity = await page.evaluate(() => ({ cardOpen: Boolean(document.querySelector('.oddity-card:not([hidden])')), title: document.querySelector('.oddity-title')?.textContent, hasTalkBtn: Boolean(document.querySelector('.oddity-talk-btn:not([hidden])')) }));
  if (!result.puneOddity.cardOpen || !result.puneOddity.hasTalkBtn) fail('Pune Toffee cat-rub oddity did not open Field Note with Talk button');
  await shot('07d-pune-oddity-toffee');
  await page.click('.oddity-talk-btn');
  await page.waitForTimeout(700);
  result.toffeeHandoff = await page.evaluate(() => ({
    oddityClosed: Boolean(document.querySelector('.oddity-card')?.hidden),
    talkOpen: Boolean(document.querySelector('.pune-talk:not([hidden])'))
  }));
  if (!result.toffeeHandoff.oddityClosed || !result.toffeeHandoff.talkOpen) {
    fail(`Talk to Toffee handoff left Field Note open or failed to open Talk: ${JSON.stringify(result.toffeeHandoff)}`);
  }
  await page.evaluate(() => document.querySelector('.talk-close')?.click());
  await page.click('#btn-people');
  await page.waitForTimeout(600);

  // Regression #6: triggering an oddity while in Flyover mode must pause Flyover and approach the oddity.
  await page.keyboard.press('v'); // skyline -> flyover
  await page.waitForTimeout(700);
  await page.evaluate(() => window.__FOGSPLIT__.triggerOddity('pune-chase-foot'));
  await page.waitForTimeout(2200);
  const oddityFlyView = await page.evaluate(() => window.__FOGSPLIT__.getView());
  result.oddityFlyoverApproach = { distance: +oddityFlyView.distance.toFixed(2) };
  if (!(oddityFlyView.distance < 5)) fail(`Flyover overrode oddity approach (camera ${oddityFlyView.distance.toFixed(2)} units away)`);
  await page.evaluate(() => document.querySelector('.oddity-close')?.click());
  await page.keyboard.press('v'); // flyover -> aerial
  await page.waitForTimeout(600);
  await page.keyboard.press('v'); // aerial -> skyline (matches rest of test flow)
  await page.waitForTimeout(500);
  flush();

  // Calm HUD: the More menu exposes secondary tools; Ctrl+K opens the command palette.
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

  // Anyone on the street can be talked to: an unnamed pedestrian must open Talk with a full persona.
  result.people.background = await page.evaluate(() => window.__FOGSPLIT__.selectBackgroundPerson());
  await page.waitForTimeout(1500);
  result.people.backgroundTalk = await page.evaluate(() => ({ open: Boolean(document.querySelector('.pune-talk:not([hidden])')), name: document.querySelector('.talk-name')?.textContent, role: document.querySelector('.talk-role')?.textContent, badge: document.querySelector('.talk-badge')?.textContent }));
  await shot('11a-people-background');
  await page.evaluate(() => document.querySelector('.talk-close')?.click());

  // Flyover is an automatic orbit ~11 units out; selecting a person must pause it and stay on the street-level close-up.
  if (!result.people.backgroundTalk?.open || !result.people.backgroundTalk?.name) fail('tapping an unnamed pedestrian did not open Talk with a persona');
  await page.keyboard.press('v');
  await page.waitForTimeout(800);
  await page.evaluate(() => window.__FOGSPLIT__.selectPerson('rohan-deshmukh'));
  await page.waitForTimeout(3200);
  const flyView = await page.evaluate(() => window.__FOGSPLIT__.getView());
  result.flyoverFocus = { distance: flyView.distance, closeUp: flyView.distance < 1 };
  if (!result.flyoverFocus.closeUp) fail(`flyover overrode the selected-person close-up (camera ${flyView.distance.toFixed(2)} units away)`);
  await shot('11b-flyover-focus');
  // Leaving People mode must restore the normal orbit limits even though the flyover preset is active.
  await page.evaluate(() => document.querySelector('.talk-close')?.click());
  await page.keyboard.press('p');
  await page.waitForTimeout(3500);
  const afterPeople = await page.evaluate(() => window.__FOGSPLIT__.getView());
  result.flyoverRestore = { minDistance: afterPeople.minDistance, distance: afterPeople.distance };
  if (!(afterPeople.minDistance >= 2.1)) fail(`orbit limits were not restored after leaving People mode in flyover (minDistance ${afterPeople.minDistance})`);
  await page.keyboard.press('v');
  await page.waitForTimeout(1200);
  flush();

  await page.evaluate(() => window.__FOGSPLIT__.flyToLandmark('shaniwar-wada', 2.4));
  await page.waitForTimeout(2500);

  // Regression #1: cross-city interior entry (from SF directly into Pune's Shaniwar Wada) must stay open across render frames.
  await page.evaluate(() => window.__FOGSPLIT__.loadMap('sf'));
  await page.waitForFunction(() => window.__FOGSPLIT__.getState().mapId === 'sf', null, { timeout: 60000 });
  await page.waitForTimeout(600);
  await page.evaluate(() => window.__FOGSPLIT__.enterInterior('shaniwar-wada', { instant: true }));
  await page.waitForTimeout(1200);
  result.crossCityInterior = await page.evaluate(() => ({ map: window.__FOGSPLIT__.getState().mapId, interior: window.__FOGSPLIT__.getInteriorInfo() }));
  if (result.crossCityInterior.map !== 'pune' || !result.crossCityInterior.interior?.active || result.crossCityInterior.interior.id !== 'shaniwar-wada') {
    fail(`cross-city interior entry exited unexpectedly: ${JSON.stringify(result.crossCityInterior)}`);
  }
  await page.evaluate(() => window.__FOGSPLIT__.exitInterior());
  await page.waitForTimeout(600);

  // Switching: Pune -> SF -> NYC -> Pune (cached) -> SF -> Pune -> SF. GPU texture counts must not climb on each revisit (map disposal leak).
  result.switches = [];
  for (const id of ['sf', 'nyc', 'pune', 'sf', 'pune', 'sf', 'pune']) {
    const t = Date.now();
    await page.evaluate(mapId => window.__FOGSPLIT__.loadMap(mapId), id);
    await page.waitForFunction(mapId => window.__FOGSPLIT__.getState().mapId === mapId, id, { timeout: 120000 });
    await page.waitForTimeout(1800);
    const s = await state();
    const memory = await page.evaluate(() => window.__FOGSPLIT__.getMemory());
    result.switches.push({ id, ms: Date.now() - t, map: s.map, calls: s.calls, memory });
    await shot(`06-switch-${result.switches.length}-${id}`);
  }
  // The first Pune visit is excluded: textures that stream in late (Toffee's GLB) make it read low, which is not a leak.
  const punes = result.switches.filter(s => s.id === 'pune').map(s => s.memory.textures);
  result.textureLeak = { punePerVisit: punes, growth: punes.at(-1) - punes[1], max: TEXTURE_GROWTH_MAX };
  if (result.textureLeak.growth > TEXTURE_GROWTH_MAX) fail(`Pune textures grew by ${result.textureLeak.growth} across revisits (${punes.join(' -> ')}; allowed ${TEXTURE_GROWTH_MAX})`);
  if (errors.some(e => e.startsWith('pageerror:'))) fail(`uncaught pageerror(s): ${errors.filter(e => e.startsWith('pageerror:')).join('; ')}`);
  flush();
  await ctx.close();
  return result;
}

const only = arg('--only', '');
try {
  // Launch inside the cleanup scope: a failed launch must still close the static server or the process never exits.
  server = remote ? null : await startStaticServer({ root });
  base = remote ? remote.replace(/\/+$/, '') : server.base;
  report.base = base;
  const launched = await launchBrowser();
  browser = launched.browser;
  report.gl = { profile: launched.gl, renderer: launched.renderer };
  console.error(`[gl] ${launched.gl}: ${launched.renderer}`);
  if (only !== 'mobile') report.runs.push(await run('desktop', { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }, `?v=${Date.now()}#pune=${desktopQuality}`));
  if (only !== 'desktop') report.runs.push(await run('mobile', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148' }, `?v=${Date.now()}`));
} finally {
  await writeFile(join(outDir, 'report.json'), JSON.stringify(report, null, 2));
  await browser?.close().catch(() => {});
  await server?.close();
}
console.log(JSON.stringify(report, null, 2));
// Checks recorded by run() are hard failures, so regressions fail the verifier instead of only showing up in the report.
const failures = report.runs.flatMap(r => (r.failures || []).map(f => `${r.name}: ${f}`));
if (failures.length) { console.error(`\nVERIFY FAILED:\n - ${failures.join('\n - ')}`); process.exitCode = 1; }
