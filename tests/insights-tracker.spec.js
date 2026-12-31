import { test, expect } from '@playwright/test';

// Offline: https://nishad.ai is served from the local test build and the Insights
// Worker is a synthetic fixture. Every other external request is aborted.
const ENDPOINT = 'https://insights.example';
const DEPLOYMENT = [
  "export const PRIVATE_DASHBOARD_ORIGIN = '';", "export const ANALYTICS_ENDPOINT = '';",
  `export const INSIGHTS_ENDPOINT = '${ENDPOINT}';`, "export const INFERENCE_CHAT_ENDPOINT = '';",
  "export const INFERENCE_METRICS_ENDPOINT = '';", 'export const WEB_SEARCH_ENABLED = false;',
  "export const ADSENSE_CLIENT = '';", "export const ADSENSE_SLOT = '';"
].join('\n');
const events = batches => batches.flatMap(batch => batch.body.events);
const insightsKeys = page => page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('nishad_insights')).sort());

async function site(page, baseURL, { tier = 'default', init = null, initArg = null, deployment = DEPLOYMENT, blocked = [] } = {}) {
  const batches = [];
  const probes = [];
  batches.probes = probes;
  // Deterministic transport: beacons fall back to keepalive fetch, which routes can observe.
  await page.addInitScript(() => { Navigator.prototype.sendBeacon = () => false; });
  if (init) await page.addInitScript(init, initArg);
  await page.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === 'https://nishad.ai') {
      if (url.pathname === '/deployment.js') return route.fulfill({ contentType: 'text/javascript', body: deployment });
      if (blocked.includes(url.pathname)) return route.abort();
      return route.fulfill({ response: await route.fetch({ url: baseURL + url.pathname + url.search }) });
    }
    if (url.origin === ENDPOINT && url.pathname === '/v1/tier' && request.method() === 'GET') {
      probes.push(url.href);
      return route.fulfill({
        headers: { 'Access-Control-Allow-Origin': 'https://nishad.ai', 'Content-Type': 'application/json' },
        body: JSON.stringify({ tier })
      });
    }
    if (url.origin === ENDPOINT && url.pathname === '/v1/e' && request.method() === 'POST') {
      batches.push({ body: JSON.parse(request.postData()), headers: request.headers(), url: url.href });
      return route.fulfill({
        headers: { 'Access-Control-Allow-Origin': 'https://nishad.ai', 'Content-Type': 'application/json' },
        body: JSON.stringify({ ok: true, tier, accepted: 1, dropped: 0 })
      });
    }
    return route.abort();
  });
  return batches;
}

test('homepage counts by default, records sections and command names only, and Turn off stops it', async ({ page, baseURL }) => {
  const batches = await site(page, baseURL);
  await page.goto('https://nishad.ai/?ref=ig&utm_medium=social', { referer: 'https://external.example/private?secret=synthetic-referrer' });
  await expect.poll(() => batches.length).toBeGreaterThan(0);
  const first = batches[0];
  expect(first.url).toBe(`${ENDPOINT}/v1/e`);
  expect(first.headers.referer).toBeUndefined();
  expect(first.headers['content-type']).toMatch(/^text\/plain/);
  expect(first.body.v).toBe('nishad.events.v1');
  expect(first.body.vid).toMatch(/^[a-f0-9]{32}$/);
  expect(first.body.ctx).toMatchObject({ page: '/', source: 'instagram', consent: 'default', owner: false, new: true });
  expect(first.body.events[0]).toEqual({ n: 'page_view', sec: 'home' });
  expect(batches.probes).toEqual([`${ENDPOINT}/v1/tier`]);
  await expect(page).toHaveURL('https://nishad.ai/');
  await expect.poll(() => insightsKeys(page)).toEqual(['nishad_insights_session', 'nishad_insights_visitor']);

  await page.locator('.tab[data-view="story"]').click();
  await expect.poll(() => events(batches).some(event => event.n === 'section_view' && event.sec === 'story')).toBe(true);
  await page.locator('.tab[data-view="shell"]').click();
  const input = page.locator('#term-input');
  await input.fill('whoami');
  await input.press('Enter');
  await input.fill('tell me about synthetic-typed-text');
  await input.press('Enter');
  await page.locator('.tab[data-view="home"]').click();
  await expect.poll(() => events(batches).filter(event => event.n === 'terminal_cmd').map(event => event.item)).toEqual(['whoami', 'ai_prompt']);
  const wire = JSON.stringify(batches.map(batch => batch.body));
  expect(wire).not.toContain('synthetic-typed-text');
  expect(wire).not.toContain('synthetic-referrer');
  expect(new Set(batches.map(batch => batch.body.sid)).size).toBe(1);

  const control = page.locator('[data-insights-control]');
  await expect(control.getByRole('status')).toHaveText('Analytics on');
  await control.getByRole('button', { name: 'Turn off' }).click();
  await expect(control.getByRole('status')).toHaveText('Analytics off');
  expect(await insightsKeys(page)).toEqual(['nishad_insights_choice']);
  expect(await page.evaluate(() => localStorage.getItem('nishad_insights_choice'))).toBe('off');
  const sent = batches.length;
  await page.locator('.tab[data-view="lore"]').click();
  await page.reload();
  await expect(control.getByRole('button', { name: 'Turn on' })).toBeVisible();
  await page.locator('.tab[data-view="work"]').click();
  await page.waitForTimeout(250);
  expect(batches.length).toBe(sent);

  // Turn on returns to the regional default; it is not a consent grant.
  await control.getByRole('button', { name: 'Turn on' }).click();
  await expect(control.getByRole('status')).toHaveText('Analytics on');
  expect(await page.evaluate(() => localStorage.getItem('nishad_insights_choice'))).toBeNull();
  await page.locator('.tab[data-view="story"]').click();
  await expect.poll(() => batches.length).toBeGreaterThan(sent);
  expect(batches.at(-1).body.ctx.consent).toBe('default');
});

test('the homepage keeps working when the tracker is blocked or deployment.js is an older cached copy', async ({ page, baseURL }) => {
  const stale = DEPLOYMENT.split('\n').filter(line => !line.includes('INSIGHTS_ENDPOINT')).join('\n');
  for (const options of [{ blocked: ['/assets/insights.js'] }, { deployment: stale }]) {
    const tab = await page.context().newPage();
    const batches = await site(tab, baseURL, options);
    await tab.goto('https://nishad.ai/');
    await tab.locator('.tab[data-view="story"]').click();
    await expect(tab.locator('[data-view="story"].view')).toBeVisible();
    await tab.locator('.tab[data-view="shell"]').click();
    await expect(tab.locator('#term-output')).toContainText('Type help for commands');
    await tab.locator('#term-input').fill('whoami');
    await tab.locator('#term-input').press('Enter');
    await expect(tab.locator('#term-output')).toContainText('whoami');
    await tab.waitForTimeout(250);
    expect(batches).toHaveLength(0);
    await tab.close();
  }
});

test('consent-required visitors are counted without an ID until they allow one', async ({ page, baseURL }) => {
  const batches = await site(page, baseURL, { tier: 'required' });
  await page.goto('https://nishad.ai/');
  const prompt = page.locator('[data-insights-prompt]');
  await expect(prompt).toBeVisible();
  expect(await insightsKeys(page)).toEqual([]);
  await page.locator('.tab[data-view="story"]').click();
  await expect.poll(() => batches.length).toBe(2);
  expect(batches[0].body.vid).toBeUndefined();
  expect(batches[0].body.ctx).toMatchObject({ new: false, consent: 'default' });
  expect(batches[1].body.vid).toBeUndefined();
  expect(batches[1].body.ctx).toMatchObject({ new: false, consent: 'default' });
  expect(batches[1].body.sid).toBe(batches[0].body.sid);
  expect(await insightsKeys(page)).toEqual([]);

  await prompt.getByRole('button', { name: 'Allow' }).click();
  await expect(prompt).toHaveCount(0);
  expect(await insightsKeys(page)).toEqual(['nishad_insights_choice', 'nishad_insights_session', 'nishad_insights_visitor']);
  const visitor = await page.evaluate(() => JSON.parse(localStorage.getItem('nishad_insights_visitor')).id);
  await page.locator('.tab[data-view="lore"]').click();
  await expect.poll(() => batches.at(-1).body.ctx.consent).toBe('granted');
  expect(batches.at(-1).body.vid).toBe(visitor);
});

for (const [name, init, status, toggle] of [
  ['Global Privacy Control', () => Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: () => true }), 'Analytics off (browser privacy signal)', 0],
  ['an earlier decline', () => localStorage.setItem('nishad_metrics_consent', 'no'), 'Analytics off', 1]
]) {
  test(`${name} sends nothing and stores no identifier`, async ({ page, baseURL }) => {
    const batches = await site(page, baseURL, { init });
    await page.goto('https://nishad.ai/blog/');
    const control = page.locator('[data-insights-control]');
    await expect(control.getByRole('status')).toHaveText(status);
    await expect(control.getByRole('button', { name: 'Turn on' })).toHaveCount(toggle);
    await page.waitForTimeout(250);
    expect(batches).toHaveLength(0);
    expect((await insightsKeys(page)).filter(key => key !== 'nishad_insights_choice')).toEqual([]);
  });
}

test('blocked site storage sends nothing, because a Turn off could not be kept', async ({ page, baseURL }) => {
  const batches = await site(page, baseURL, {
    init: () => Object.defineProperty(window, 'localStorage', {
      configurable: true, get() { throw new DOMException('blocked', 'SecurityError'); }
    })
  });
  await page.goto('https://nishad.ai/blog/');
  const control = page.locator('[data-insights-control]');
  await expect(control.getByRole('status')).toHaveText('Analytics off (site storage blocked)');
  await expect(control.getByRole('button', { name: /^Turn (on|off)$/ })).toHaveCount(0);
  await page.waitForTimeout(250);
  expect(batches).toHaveLength(0);
  expect(batches.probes).toEqual([]);
});

test('blog articles report read depth and the exit point when the tab is hidden', async ({ page, baseURL }) => {
  const batches = await site(page, baseURL);
  await page.setViewportSize({ width: 800, height: 600 });
  await page.goto('https://nishad.ai/blog/privacy-first-openclaw-image-stream/');
  await expect.poll(() => batches.length).toBe(1);
  expect(batches[0].body.events[0]).toEqual({ n: 'page_view', sec: 'article' });
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(300);
  await page.evaluate(() => window.scrollBy(0, 1));
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect.poll(() => events(batches).filter(event => event.n === 'read_depth').map(event => event.d)).toEqual([25, 50, 75, 100]);
  const exit = events(batches).find(event => event.n === 'exit');
  expect(exit).toMatchObject({ sec: 'article' });
  expect(exit.d).toBeGreaterThanOrEqual(90);
});

test('the legacy metrics path redirects to the private Insights page without tracking', async ({ page }) => {
  const external = [];
  await page.route('https://**/*', route => { external.push(route.request().url()); return route.abort(); });
  await page.goto('/dashboard_metrics');
  await expect(page).toHaveURL(/\/insights\/$/);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex,nofollow');
  await expect(page.locator('script[src*="analytics.js"], script[src*="insights-consent"]')).toHaveCount(0);
  await expect(page.locator('[data-insights-control]')).toHaveCount(0);
  expect(external).toEqual([]);
});
