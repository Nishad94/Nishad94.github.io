import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { INSIGHTS_ENDPOINT } from '../deployment.js';
import { PREVIEW_ORIGIN, STORAGE_KEYS, validateBatch } from '../assets/insights-catalog.js';

// The tracker only sends (as ?dry=1 runs) from the approved preview origin, so the built test site is served
// there and the insights endpoint plus sendBeacon are intercepted: nothing leaves the machine.
const TRACKER_KEY = 'nishad.insights.tracker.v1';

// Reuse the SEV specs' offline Three.js stubs instead of copying them (plain template text, no escapes).
function stubsFrom(spec) {
  const source = readFileSync(new URL(spec, import.meta.url), 'utf8');
  const pick = name => source.match(new RegExp(`const ${name} = \`([\\s\\S]*?)\`;`))[1];
  return { three: pick('TINY_THREE_STUB'), addons: pick('TINY_ADDON_STUB') };
}

async function stubThree(page, spec) {
  const { three, addons } = stubsFrom(spec);
  await page.route('https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js', route =>
    route.fulfill({ contentType: 'application/javascript', body: three }));
  await page.route('https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/**', route =>
    route.fulfill({ contentType: 'application/javascript', body: addons }));
  await page.route('https://nishad-sev1-ai.nishad-ai.workers.dev/**', route => route.request().url().endsWith('/presence')
    ? route.fulfill({ contentType: 'application/json', body: JSON.stringify({ livePlayers: 1, totalViews: 1, persistent: false }) })
    : route.fulfill({ status: 204, body: '' }));
}

async function trackGame(page, baseURL) {
  const requests = [];
  await page.route(`${PREVIEW_ORIGIN}/**`, async route => {
    const url = new URL(route.request().url());
    await route.fulfill({ response: await route.fetch({ url: `${baseURL}${url.pathname}${url.search}` }) });
  });
  await page.route(`${INSIGHTS_ENDPOINT}/**`, route => {
    requests.push({ url: route.request().url(), body: JSON.parse(route.request().postData() || '{}') });
    return route.fulfill({
      contentType: 'application/json', headers: { 'access-control-allow-origin': PREVIEW_ORIGIN },
      body: JSON.stringify({ ok: true, tier: 'default' })
    });
  });
  await page.addInitScript(endpoint => {
    window.__insightsBeacons = [];
    const original = Navigator.prototype.sendBeacon;
    Navigator.prototype.sendBeacon = function sendBeacon(url, data) {
      if (String(url).startsWith(endpoint)) {
        window.__insightsBeacons.push({ url: String(url), body: String(data) });
        return true;
      }
      return original.call(this, url, data);
    };
  }, INSIGHTS_ENDPOINT);
  const batches = async () => [
    ...requests,
    ...(await page.evaluate(() => window.__insightsBeacons)).map(beacon => ({ url: beacon.url, body: JSON.parse(beacon.body), beacon: true }))
  ];
  return {
    requests,
    batches,
    events: async () => (await batches()).flatMap(batch => batch.body.events ?? []),
    state: () => page.evaluate(key => {
      const tracker = globalThis[Symbol.for(key)];
      return tracker ? { game: tracker._state.game?.id ?? null, last: tracker._state.game?.last ?? '', sent: [...tracker._state.sentMilestones] } : null;
    }, TRACKER_KEY),
    pagehide: () => page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false })))
  };
}

async function expectRun(tracker, game, { mode, milestones, last }) {
  await expect.poll(async () => (await tracker.state())?.sent ?? [], { timeout: 30_000 })
    .toEqual(expect.arrayContaining(milestones.map(id => `${game}:${id}`)));
  await tracker.pagehide();
  const batches = await tracker.batches();
  expect(batches.length).toBeGreaterThan(0);
  for (const batch of batches) {
    expect(new URL(batch.url).searchParams.get('dry'), 'the preview origin only sends dry runs').toBe('1');
    const checked = validateBatch(batch.body);
    expect(checked.ok).toBe(true);
    expect(checked.dropped, JSON.stringify(batch.body.events)).toBe(0);
  }
  const events = await tracker.events();
  expect(events).toContainEqual({ n: 'game_start', item: game, detail: mode, r: false });
  for (const id of milestones) expect(events).toContainEqual({ n: 'game_milestone', item: game, detail: id });
  const final = batches.findLast(batch => batch.beacon);
  expect(final, 'pagehide flushes with sendBeacon').toBeTruthy();
  expect(final.body.events).toContainEqual(expect.objectContaining({ n: 'game_end', item: game, detail: 'quit', last }));
}

test.describe('game insights', () => {
  test('Night Shift reports its start, funnel steps and a pagehide quit', async ({ page, baseURL }) => {
    const tracker = await trackGame(page, baseURL);
    await page.goto(`${PREVIEW_ORIGIN}/night-shift/`);
    await page.locator('#setup').click();
    await page.getByRole('button', { name: 'Start shift' }).click();
    await page.getByRole('button', { name: 'Begin investigation' }).click();
    await page.locator('#camera').click();
    await expectRun(tracker, 'night-shift', {
      mode: 'case-001', milestones: ['shift-started', 'investigation-begun', 'camera-toggled'], last: 'investigation-begun'
    });
  });

  test('Turn off stops every insights request, and a stored Turn off sends nothing at all', async ({ page, baseURL }) => {
    test.setTimeout(60_000);
    const tracker = await trackGame(page, baseURL);
    await page.goto(`${PREVIEW_ORIGIN}/night-shift/`);
    const control = page.locator('[data-insights-control]');
    await control.getByRole('button', { name: 'Turn off' }).click();
    await expect(control.getByRole('button', { name: 'Turn on' })).toBeVisible();
    const before = (await tracker.batches()).length;
    await page.locator('#setup').click();
    await page.getByRole('button', { name: 'Start shift' }).click();
    await page.getByRole('button', { name: 'Begin investigation' }).click();
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await tracker.pagehide();
    expect((await tracker.batches()).length).toBe(before);
    expect(await page.evaluate(key => localStorage.getItem(key), STORAGE_KEYS.choice)).toBe('off');

    tracker.requests.length = 0;
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('#setup').click();
    await page.getByRole('button', { name: 'Start shift' }).click();
    await page.getByRole('button', { name: 'Begin investigation' }).click();
    await expect(page.locator('[data-insights-control]').getByRole('button', { name: 'Turn on' })).toBeAttached();
    await tracker.pagehide();
    expect(await tracker.batches()).toEqual([]);
  });

  test('SEV-1 starts when the arrival card is skipped and reports the drive-in', async ({ page, baseURL }) => {
    await stubThree(page, './sev1.spec.js');
    const tracker = await trackGame(page, baseURL);
    await page.goto(`${PREVIEW_ORIGIN}/sev1/`);
    await expect(page.locator('#cutscene-overlay')).toBeVisible();
    await page.click('#cs-skip');
    await expect(page.locator('#cutscene-overlay')).toBeHidden();
    await page.click('#btn-goal-guide');
    await expectRun(tracker, 'sev1', { mode: 'default', milestones: ['drive-in', 'guide-used'], last: 'drive-in' });
  });

  test('SEV-2 reports the entry wing and opening the Python IDE', async ({ page, baseURL }) => {
    await stubThree(page, './sev2.spec.js');
    const tracker = await trackGame(page, baseURL);
    await page.goto(`${PREVIEW_ORIGIN}/sev2/`);
    await page.click('#btn-enter-citadel');
    await expect(page.locator('#hud-top')).toBeVisible();
    await page.evaluate(() => window.__citadel.openCoding('py_rate_limiter'));
    await expect(page.locator('#py-code-editor')).toBeVisible();
    await expectRun(tracker, 'sev2', { mode: 'pune', milestones: ['citadel-entered', 'ide-opened'], last: 'ide-opened' });
  });

  test('FOGSPLIT starts in the loaded city and reports the first interaction and the journal', async ({ page, baseURL }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const tracker = await trackGame(page, baseURL);
    await page.goto(`${PREVIEW_ORIGIN}/fogsplit/?tier=mobile-ios`);
    await expect.poll(async () => (await tracker.state())?.game, { timeout: 90_000 }).toBe('fogsplit');
    await page.locator('#viewport').dispatchEvent('pointerdown');
    await page.locator('#btn-journal').click();
    await expectRun(tracker, 'fogsplit', { mode: 'sf', milestones: ['first-interaction', 'journal-opened'], last: 'first-interaction' });
  });
});
