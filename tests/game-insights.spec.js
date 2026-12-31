import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { INSIGHTS_ENDPOINT } from '../deployment.js';
import { PREVIEW_ORIGIN, STORAGE_KEYS, validateBatch } from '../assets/insights-catalog.js';
import { MISSIONS } from '../sev1/scenario.js';
import { GATES } from '../sev2/curriculum.js';
import { decisions } from '../night-shift/case.js';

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
  const probes = [];
  const beacons = [];
  await page.route(`${PREVIEW_ORIGIN}/**`, async route => {
    const url = new URL(route.request().url());
    await route.fulfill({ response: await route.fetch({ url: `${baseURL}${url.pathname}${url.search}` }) });
  });
  await page.route(`${INSIGHTS_ENDPOINT}/**`, route => {
    const headers = { 'access-control-allow-origin': PREVIEW_ORIGIN };
    // The consent-tier probe is a no-write GET, not an event batch.
    if (new URL(route.request().url()).pathname === '/v1/tier') {
      probes.push(route.request().url());
      return route.fulfill({ contentType: 'application/json', headers, body: JSON.stringify({ tier: 'default' }) });
    }
    requests.push({ url: route.request().url(), body: JSON.parse(route.request().postData() || '{}') });
    return route.fulfill({ contentType: 'application/json', headers, body: JSON.stringify({ ok: true, tier: 'default' }) });
  });
  // Beacons are recorded on the Node side so the ones sent while a game reloads itself are kept.
  await page.exposeFunction('__insightsBeacon', (url, body) => { beacons.push({ url, body: JSON.parse(body), beacon: true }); });
  await page.addInitScript(endpoint => {
    const original = Navigator.prototype.sendBeacon;
    Navigator.prototype.sendBeacon = function sendBeacon(url, data) {
      if (String(url).startsWith(endpoint)) {
        window.__insightsBeacon(String(url), String(data));
        return true;
      }
      return original.call(this, url, data);
    };
  }, INSIGHTS_ENDPOINT);
  const batches = async () => [...requests, ...beacons];
  return {
    requests,
    probes,
    reset: () => { requests.length = 0; probes.length = 0; beacons.length = 0; },
    batches,
    events: async () => (await batches()).flatMap(batch => batch.body.events ?? []),
    state: () => page.evaluate(key => {
      const tracker = globalThis[Symbol.for(key)];
      return tracker ? { game: tracker._state.game?.id ?? null, last: tracker._state.game?.last ?? '', sent: [...tracker._state.sentMilestones] } : null;
    }, TRACKER_KEY),
    pagehide: () => page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false })))
  };
}

const gameEnds = async (tracker, game) => (await tracker.events()).filter(event => event.n === 'game_end' && event.item === game);
const ended = (detail, last) => expect.objectContaining({ n: 'game_end', detail, last });
const count = async (tracker, n, item, detail) =>
  (await tracker.events()).filter(event => event.n === n && event.item === item && (detail === undefined || event.detail === detail)).length;

// Night Shift: walk to a district site through the notebook directory; arriving opens its panel.
async function walkTo(page, name) {
  await expect(page.locator('#panel')).not.toHaveAttribute('open');
  await page.keyboard.press('n');
  await page.locator('#body').getByRole('button', { name, exact: true }).click();
  await expect(page.locator('#panel')).toHaveAttribute('open', '', { timeout: 30_000 });
}

async function choose(page, name) {
  await page.locator('#body').getByRole('button', { name, exact: true }).click();
}

// Restart buttons reload the page. Answering that reload with 204 keeps the document, so what the button
// queued is flushed by a synthetic pagehide instead of an unload that tests cannot observe.
async function holdReload(page, path) {
  await page.route(`${PREVIEW_ORIGIN}${path}`, route => route.request().isNavigationRequest()
    ? route.fulfill({ status: 204, body: '' })
    : route.fallback());
}

async function restartAndFlush(page, tracker, path, button) {
  await holdReload(page, path);
  const reload = page.waitForRequest(request => request.isNavigationRequest() && new URL(request.url()).pathname === path);
  await page.click(button);
  await reload;
  await tracker.pagehide();
}

async function expectRun(tracker, game, { mode, milestones, last }) {
  await expect.poll(async () => (await tracker.state())?.sent ?? [], { timeout: 30_000 })
    .toEqual(expect.arrayContaining(milestones.map(id => `${game}:${id}`)));
  await tracker.pagehide();
  await expect.poll(async () => (await tracker.batches()).some(batch => batch.beacon && batch.body.events?.some(event => event.n === 'game_end')))
    .toBe(true);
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
    await page.waitForTimeout(500);
    expect((await tracker.batches()).length).toBe(before);
    expect(await page.evaluate(key => localStorage.getItem(key), STORAGE_KEYS.choice)).toBe('off');

    tracker.reset();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('#setup').click();
    await page.getByRole('button', { name: 'Start shift' }).click();
    await page.getByRole('button', { name: 'Begin investigation' }).click();
    await expect(page.locator('[data-insights-control]').getByRole('button', { name: 'Turn on' })).toBeAttached();
    await tracker.pagehide();
    await page.waitForTimeout(500);
    expect(await tracker.batches()).toEqual([]);
    expect(tracker.probes).toEqual([]);
  });

  test('Turning tracking off pauses a Night Shift run, and turning it back on continues it as a resumed play', async ({ page, baseURL }) => {
    test.setTimeout(90_000);
    const tracker = await trackGame(page, baseURL);
    await page.goto(`${PREVIEW_ORIGIN}/night-shift/`);
    await page.locator('#setup').click();
    await page.getByRole('button', { name: 'Start shift' }).click();
    await page.getByRole('button', { name: 'Begin investigation' }).click();
    await expect.poll(async () => (await tracker.state())?.sent ?? []).toContain('night-shift:investigation-begun');
    // Turning tracking off discards anything not yet sent, so send the run so far first.
    await page.evaluate(key => globalThis[Symbol.for(key)].flush('interval'), TRACKER_KEY);
    await expect.poll(() => count(tracker, 'game_milestone', 'night-shift', 'investigation-begun')).toBe(1);
    const control = page.locator('[data-insights-control]');
    await control.getByRole('button', { name: 'Turn off' }).click();
    await page.locator('#camera').click();
    await control.getByRole('button', { name: 'Turn on' }).click();
    await page.locator('#book').click();
    await expect.poll(async () => (await tracker.state())?.sent ?? []).toContain('night-shift:notebook-opened');
    await tracker.pagehide();
    await expect.poll(() => gameEnds(tracker, 'night-shift'), { timeout: 30_000 }).toEqual([ended('quit', 'investigation-begun')]);
    const starts = (await tracker.events()).filter(event => event.n === 'game_start' && event.item === 'night-shift');
    expect(starts.map(event => event.r), 'the same play continues as a resumed run').toEqual([false, true]);
    expect(await count(tracker, 'game_milestone', 'night-shift', 'camera-toggled'), 'nothing done while off is reported').toBe(0);
    expect(await count(tracker, 'game_milestone', 'night-shift', 'notebook-opened')).toBe(1);
  });

  test('SEV-1 starts when the arrival card is skipped and reports the drive-in', async ({ page, baseURL }) => {
    await stubThree(page, './sev1.spec.js');
    const tracker = await trackGame(page, baseURL);
    await page.goto(`${PREVIEW_ORIGIN}/sev1/`);
    await expect(page.locator('#cutscene-overlay')).toBeVisible();
    await page.click('#cs-skip');
    await expect(page.locator('#cutscene-overlay')).toBeHidden();
    await page.click('#btn-goal-guide');
    await expectRun(tracker, 'sev1', { mode: 'default', milestones: ['drive-in', 'cutscene-skipped', 'guide-used'], last: 'drive-in' });
  });

  test('SEV-1 reports the drive-in once the radio starts it, and a Phone Mode reload ends the run as a restart', async ({ page, baseURL }) => {
    await stubThree(page, './sev1.spec.js');
    const tracker = await trackGame(page, baseURL);
    await page.goto(`${PREVIEW_ORIGIN}/sev1/`);
    await page.click('#cs-start-sound');
    await expect.poll(async () => (await tracker.state())?.sent ?? []).toContain('sev1:drive-in');
    await expect(page.locator('#cutscene-overlay')).toBeVisible();
    await page.click('#cs-skip');
    await expect(page.locator('#cutscene-overlay')).toBeHidden();
    await page.click('#btn-open-menu');
    await restartAndFlush(page, tracker, '/sev1/', '#menu-gfx-mode');
    await expect.poll(() => gameEnds(tracker, 'sev1'), { timeout: 30_000 }).toEqual([ended('restart', 'drive-in')]);
    expect(await count(tracker, 'game_milestone', 'sev1', 'phone-mode-toggled')).toBe(1);
  });

  test('SEV-2 reports the entry wing, a Staff Hint and opening the Python IDE', async ({ page, baseURL }) => {
    await stubThree(page, './sev2.spec.js');
    const tracker = await trackGame(page, baseURL);
    await page.goto(`${PREVIEW_ORIGIN}/sev2/`);
    await page.click('#btn-enter-citadel');
    await expect(page.locator('#hud-top')).toBeVisible();
    await page.click('#btn-goal-hint');
    await page.evaluate(() => window.__citadel.openCoding('py_rate_limiter'));
    await expect(page.locator('#py-code-editor')).toBeVisible();
    await expectRun(tracker, 'sev2', { mode: 'pune', milestones: ['citadel-entered', 'hint-used', 'ide-opened'], last: 'ide-opened' });
    expect(await count(tracker, 'game_milestone', 'sev2', 'guide-used'), 'a Staff Hint is not Walk to Objective').toBe(0);
  });

  test('Night Shift counts dismissing the dispatch with Esc as beginning the investigation', async ({ page, baseURL }) => {
    const tracker = await trackGame(page, baseURL);
    await page.goto(`${PREVIEW_ORIGIN}/night-shift/`);
    await page.locator('#setup').click();
    await page.getByRole('button', { name: 'Start shift' }).click();
    await expect(page.getByRole('button', { name: 'Begin investigation' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#panel')).not.toHaveAttribute('open');
    await page.locator('#camera').click();
    await expectRun(tracker, 'night-shift', {
      mode: 'case-001', milestones: ['shift-started', 'investigation-begun', 'camera-toggled'], last: 'investigation-begun'
    });
  });

  test('SEV-1 resumes a finished save without a new completion, and Restart Fresh ends that run once', async ({ page, baseURL }) => {
    await stubThree(page, './sev1.spec.js');
    const tracker = await trackGame(page, baseURL);
    const finished = { missionId: MISSIONS.at(-1).id, completedMissions: MISSIONS.map(mission => mission.id) };
    await page.addInitScript(save => localStorage.setItem('nishad_monsoon_lake_v1', save), JSON.stringify(finished));
    await page.goto(`${PREVIEW_ORIGIN}/sev1/`);
    await page.click('#cs-skip');
    await expect(page.locator('#cutscene-overlay')).toBeHidden();
    await page.click('#btn-open-menu');
    await page.click('#menu-load-game');
    await expect.poll(async () => (await tracker.state())?.last).toBe('m3-complete');
    // Any later HUD refresh must not count the restored finish as a new completion.
    await page.evaluate(id => window.__monsoonLake.setMission(id), MISSIONS.at(-1).id);
    expect((await tracker.state())?.game).toBe('sev1');
    await page.click('#btn-open-menu');
    await restartAndFlush(page, tracker, '/sev1/', '#menu-reset');
    await expect.poll(() => gameEnds(tracker, 'sev1'), { timeout: 30_000 })
      .toEqual([ended('restart', 'drive-in'), ended('restart', 'm3-complete')]);
    const starts = (await tracker.events()).filter(event => event.n === 'game_start' && event.item === 'sev1');
    expect(starts.map(event => event.r)).toEqual([false, true]);
    expect(await count(tracker, 'game_milestone', 'sev1', 'drive-in'), 'each run reports its entry step').toBe(2);
  });

  test('SEV-2 completes once per dossier read, and Start Fresh after completing sends no extra end', async ({ page, baseURL }) => {
    await stubThree(page, './sev2.spec.js');
    const tracker = await trackGame(page, baseURL);
    const finished = { unlockedGates: GATES.map(gate => gate.id) };
    await page.addInitScript(save => localStorage.setItem('nishad_sev2_citadel_save_v1', save), JSON.stringify(finished));
    await page.goto(`${PREVIEW_ORIGIN}/sev2/`);
    await page.click('#btn-enter-citadel');
    await expect(page.locator('#hud-top')).toBeVisible();
    for (let run = 0; run < 2; run++) {
      await page.click('#btn-open-menu');
      await page.click('#m-load');
      await expect.poll(async () => (await tracker.state())?.game).toBe('sev2');
      await page.click('#btn-open-menu');
      await page.click('#m-dossier');
      await expect.poll(async () => (await tracker.state())?.game).toBeNull();
      await page.keyboard.press('Escape');
    }
    await page.click('#btn-open-menu');
    await restartAndFlush(page, tracker, '/sev2/', '#m-restart');
    await expect.poll(() => gameEnds(tracker, 'sev2'), { timeout: 30_000 })
      .toEqual([ended('restart', 'citadel-entered'), ended('complete', 'dossier-opened'), ended('complete', 'dossier-opened')]);
    const starts = (await tracker.events()).filter(event => event.n === 'game_start' && event.item === 'sev2');
    expect(starts.map(event => event.r)).toEqual([false, true, true]);
    expect(await count(tracker, 'game_milestone', 'sev2', 'citadel-entered'), 'each run reports its entry step').toBe(3);
  });

  test('SEV-2 starts a loaded run at its entry step, without the previous run\'s IDE progress', async ({ page, baseURL }) => {
    await stubThree(page, './sev2.spec.js');
    const tracker = await trackGame(page, baseURL);
    await page.addInitScript(save => localStorage.setItem('nishad_sev2_citadel_save_v1', save), JSON.stringify({ unlockedGates: [] }));
    await page.goto(`${PREVIEW_ORIGIN}/sev2/`);
    await page.click('#btn-enter-citadel');
    await expect(page.locator('#hud-top')).toBeVisible();
    await page.evaluate(() => window.__citadel.openCoding('py_rate_limiter'));
    await expect.poll(async () => (await tracker.state())?.last).toBe('ide-opened');
    await page.keyboard.press('Escape');
    await page.click('#btn-open-menu');
    await page.click('#m-load');
    await expect.poll(async () => (await tracker.state())?.sent ?? []).toContain('sev2:citadel-entered');
    const loaded = await tracker.state();
    expect(loaded.last, 'a save keeps no IDE state').toBe('citadel-entered');
    expect(loaded.sent).not.toContain('sev2:ide-opened');
    await page.evaluate(() => window.__citadel.openCoding('py_rate_limiter'));
    await expect.poll(async () => (await tracker.state())?.sent ?? []).toContain('sev2:ide-opened');
  });

  test('FOGSPLIT starts in the loaded city, counts HUD input as the first interaction and keeps Fogdex out of the story funnel', async ({ page, baseURL }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const tracker = await trackGame(page, baseURL);
    await page.goto(`${PREVIEW_ORIGIN}/fogsplit/?tier=mobile-ios`);
    await expect.poll(async () => (await tracker.state())?.game, { timeout: 90_000 }).toBe('fogsplit');
    await page.keyboard.press('Tab');
    expect((await tracker.state()).sent, 'moving focus is not gameplay').not.toContain('fogsplit:first-interaction');
    await page.locator('#btn-journal').click();
    await page.locator('#btn-fogdex').click();
    await expectRun(tracker, 'fogsplit', {
      mode: 'sf', milestones: ['city-sf', 'first-interaction', 'journal-opened', 'fogdex-opened'], last: 'first-interaction'
    });
    expect(await count(tracker, 'game_milestone', 'fogsplit', 'story-opened'), 'opening Fogdex is not opening the story').toBe(0);
  });

  test('Night Shift starts a new run only when a new shift is confirmed after a solved case', async ({ page, baseURL }) => {
    test.setTimeout(180_000);
    const tracker = await trackGame(page, baseURL);
    // Walking runs on requestAnimationFrame with a capped step, so a busy machine would slow the shift to a
    // crawl. A fake clock catches frames up in 16 ms steps, keeping game time at the real pace.
    await page.clock.install();
    await page.goto(`${PREVIEW_ORIGIN}/night-shift/`);
    await page.locator('#setup').click();
    // Unstaffed desks hand over in writing, so the case can be solved without local players.
    for (const select of await page.locator('#body select').all()) await select.selectOption('2');
    await choose(page, 'Start shift');
    await choose(page, 'Begin investigation');
    await walkTo(page, 'Relay kiosk');
    await choose(page, 'Correlate E47, the offset commit, DB outcome and restart');
    await choose(page, 'Back to district');
    for (const [desk, device, probe] of [
      ['Payments engineer', 'Outbox terminal', 'Join settlement P-047 to its outbox and relay receipt'],
      ['Finance product manager', 'Reconciliation desk', 'Look up E47 in postings, pending items and the transaction audit'],
      ['Kafka engineer', 'Partition console', 'Fetch p7[881] and inspect the Finance group position']
    ]) {
      await walkTo(page, `${desk} · desk handover`);
      // Each handover walks straight to the desk's device next door.
      await choose(page, `Inspect ${device}`);
      await expect(page.locator('#panel')).toHaveAttribute('open', '', { timeout: 30_000 });
      await choose(page, probe);
      await choose(page, 'Back to district');
    }
    await walkTo(page, 'Command bridge');
    const answers = page.locator('#body select');
    for (const [i, decision] of decisions.entries()) await answers.nth(i).selectOption(String(decision.right + 1));
    await choose(page, 'Submit incident report');
    await expect.poll(async () => (await tracker.state())?.game).toBeNull();

    // Opening the roster and dismissing it is not a new shift: revisiting the case reports nothing new.
    await choose(page, 'Start a new shift');
    await page.keyboard.press('Escape');
    await walkTo(page, 'Relay kiosk');
    await choose(page, 'Back to district');
    expect((await tracker.state()).game, 'no run until a new shift is confirmed').toBeNull();

    await walkTo(page, 'Command bridge');
    await choose(page, 'Start a new shift');
    await choose(page, 'Start shift');
    const second = await tracker.state();
    expect(second.game).toBe('night-shift');
    expect(second.sent).toEqual(expect.arrayContaining(['night-shift:new-shift', 'night-shift:shift-started']));
    expect(second.sent).not.toContain('night-shift:first-exhibit');
    await tracker.pagehide();
    await expect.poll(() => gameEnds(tracker, 'night-shift'), { timeout: 30_000 })
      .toEqual([ended('complete', 'case-solved'), ended('quit', 'shift-started')]);
    expect(await count(tracker, 'game_milestone', 'night-shift', 'first-exhibit')).toBe(1);
    expect(await count(tracker, 'game_start', 'night-shift')).toBe(2);
  });
});
