import { test, expect } from '@playwright/test';
import { INFERENCE_METRICS_ENDPOINT } from '../deployment.js';
import { groupEvents } from '../studio/timeline.js';

const HEAD = 'c'.repeat(40);
const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;

async function setupStudioRoutes(page, releasesResponse) {
  await page.route('**/api/session', route => route.fulfill({ status: 404, body: '' }));
  await page.route('**/studio/data/agents-catalog.json', route =>
    route.fulfill({
      json: {
        schema: 'sev1.studio-agents.v1',
        count: 1,
        agents: [{ id: 'story-creative', name: 'Story Creative', category: 'studios', builtIn: true, starterPrompts: ['Hi'] }]
      }
    }));
  await page.route(INFERENCE_METRICS_ENDPOINT, route => route.abort('failed'));
  await page.route('**/studio/data/releases.json*', releasesResponse);
}

test('20s Prod History renders shipping cadence metrics, Fresh badge, and stays XSS-safe', async ({ page }) => {
  const now = Date.now();
  const releases = [
    { type: 'prod', ts: now - 45 * 60_000, head: HEAD, runId: 104, note: '<img src=x onerror=alert(1)> Latest ship' },
    { type: 'prod', ts: now - (45 * 60_000 + 2 * HOUR), head: 'd'.repeat(40), runId: 103, note: 'Midday deploy' },
    { type: 'prod', ts: now - (45 * 60_000 + 5 * HOUR), head: 'e'.repeat(40), runId: 102, note: 'Morning deploy' },
    { type: 'prod', ts: now - (2 * DAY), head: 'f'.repeat(40), runId: 101, note: 'Earlier week deploy' },
    { type: 'snapshot', ts: now - 10 * 60_000, head: HEAD, note: 'Non-prod snapshot ignored by cadence' }
  ];

  await setupStudioRoutes(page, route => route.fulfill({
    json: { head: HEAD, subject: '<img src=x onerror=alert(1)>', releases }
  }));

  await page.goto('/studio/?tab=history');
  await expect(page.locator('#studio-workspace')).toBeVisible({ timeout: 20000 });

  const strip = page.locator('.hist-cadence');
  await expect(strip).toBeVisible();
  await expect(strip).toHaveAttribute('aria-busy', 'false');

  const freshness = strip.locator('[data-cadence="freshness"]');
  await expect(freshness).toHaveText('Fresh');
  await expect(freshness).toHaveClass(/hist-freshness--fresh/);

  // Counts reflect full 24h / 7d prod history even when the bucket filter defaults to 1 hour.
  await expect(strip.locator('[data-cadence="24h"]')).toHaveText('3');
  await expect(strip.locator('[data-cadence="7d"]')).toHaveText('4');
  await expect(strip.locator('[data-cadence="latest"]')).toContainText(/4[56]m ago/);
  await expect(strip.locator('[data-cadence="latest"]')).toHaveAttribute('datetime', new Date(releases[0].ts).toISOString());
  // Intervals between 4 prod events: 2h, 3h, ~42h15m -> median 3h.
  await expect(strip.locator('[data-cadence="median"]')).toHaveText('3h');

  // Verify the strip sits above the 15-minute bucket feed and injects zero raw HTML.
  const order = await page.locator('.studio-history').evaluate(root => {
    const kids = [...root.children];
    return kids.indexOf(root.querySelector('.hist-cadence')) < kids.indexOf(root.querySelector('.hist-feed'));
  });
  expect(order).toBe(true);
  await expect(page.locator('.studio-history img')).toHaveCount(0);
});

test('20s Prod History renders Steady badge, Quiet badge on Refresh, and Unavailable median for a single prod release', async ({ page }) => {
  const now = Date.now();
  let mode = 'steady';

  await setupStudioRoutes(page, route => {
    const releases = mode === 'steady'
      ? [{ type: 'prod', ts: now - 6 * HOUR, head: HEAD, runId: 201, note: 'Solo prod deploy' }]
      : [
          { type: 'prod', ts: now - (2 * DAY + 4 * HOUR), head: HEAD, runId: 202, note: 'Older deploy' },
          { type: 'prod', ts: now - (3 * DAY + 4 * HOUR), head: 'a'.repeat(40), runId: 201, note: 'Previous deploy' }
        ];
    return route.fulfill({ json: { head: HEAD, subject: 'Prod deploy', releases } });
  });

  await page.goto('/studio/?tab=history');
  const strip = page.locator('.hist-cadence');
  await expect(strip).toBeVisible({ timeout: 20000 });
  await expect(strip).toHaveAttribute('aria-busy', 'false');

  await expect(strip.locator('[data-cadence="freshness"]')).toHaveText('Steady');
  await expect(strip.locator('[data-cadence="freshness"]')).toHaveClass(/hist-freshness--steady/);
  await expect(strip.locator('[data-cadence="24h"]')).toHaveText('1');
  await expect(strip.locator('[data-cadence="7d"]')).toHaveText('1');
  await expect(strip.locator('[data-cadence="latest"]')).toContainText(/6h(?: 1m)? ago/);
  await expect(strip.locator('[data-cadence="median"]')).toHaveText('Unavailable');
  await expect(strip.locator('[data-cadence="median"]')).toHaveClass(/is-unavailable/);

  mode = 'quiet';
  await page.locator('.hist-toolbar button').click();
  await expect(strip).toHaveAttribute('aria-busy', 'false');
  await expect(strip.locator('[data-cadence="freshness"]')).toHaveText('Quiet');
  await expect(strip.locator('[data-cadence="freshness"]')).toHaveClass(/hist-freshness--quiet/);
  await expect(strip.locator('[data-cadence="24h"]')).toHaveText('0');
  await expect(strip.locator('[data-cadence="7d"]')).toHaveText('2');
  await expect(strip.locator('[data-cadence="latest"]')).toHaveText('2d 4h ago');
  await expect(strip.locator('[data-cadence="median"]')).toHaveText('1d');
});

test('20s Prod History shows honest Unavailable states without inventing zeros when no prod releases exist', async ({ page }) => {
  await setupStudioRoutes(page, route => route.fulfill({
    json: { head: HEAD, subject: 'No prod runs yet', releases: [] }
  }));

  await page.goto('/studio/?tab=history');
  const strip = page.locator('.hist-cadence');
  await expect(strip).toBeVisible({ timeout: 20000 });
  await expect(strip).toHaveAttribute('aria-busy', 'false');

  for (const key of ['freshness', '24h', '7d', 'latest', 'median']) {
    await expect(strip.locator(`[data-cadence="${key}"]`)).toHaveText('Unavailable');
  }
  await expect(strip.locator('[data-cadence="latest"]')).not.toHaveAttribute('datetime');
  await expect(strip).not.toContainText(/\b0\b/);
});

test('20s Prod History degrades honestly to Unavailable when releases.json is unreachable and fits 320px viewports', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await setupStudioRoutes(page, route => route.fulfill({ status: 503, body: '' }));

  await page.goto('/studio/?tab=history');
  const strip = page.locator('.hist-cadence');
  await expect(strip).toBeVisible({ timeout: 20000 });
  await expect(strip).toHaveAttribute('aria-busy', 'false');

  for (const key of ['freshness', '24h', '7d', 'latest', 'median']) {
    await expect(strip.locator(`[data-cadence="${key}"]`)).toHaveText('Unavailable');
  }
  await expect(strip).not.toContainText(/\b0\b/);

  const overflow = await strip.evaluate(el => el.scrollWidth - el.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});

test('owner mode paginates all >20 pages and counts 6.5-day-old releases in Prod · 7d', async ({ page }) => {
  const end = Date.now() - 60_000;
  // 204 releases spaced 30m apart starting 1h before `end` + 1 release 6.5d before `end` = 205 distinct buckets (21 pages).
  const prodReleases = [
    ...Array.from({ length: 204 }, (_, i) => ({
      type: 'prod',
      ts: end - (HOUR + i * 30 * 60_000),
      head: i.toString(16).padStart(40, 'a'),
      runId: 5000 + i,
      note: `Owner prod deploy #${i}`
    })),
    {
      type: 'prod',
      ts: end - (6 * DAY + 12 * HOUR),
      head: 'b'.repeat(40),
      runId: 4999,
      note: '6.5 days ago owner prod deploy'
    }
  ];

  // Prevent EventSource onerror from reloading the page during mocked owner sessions.
  await page.addInitScript(() => {
    window.EventSource = class MockEventSource {
      addEventListener() {}
      close() {}
    };
  });

  await page.route(INFERENCE_METRICS_ENDPOINT, route => route.abort('failed'));
  await page.route('**/studio/data/releases.json*', route =>
    route.fulfill({ json: { head: HEAD, subject: 'Owner snapshot', releases: [] } }));
  await page.route('**/studio/data/agents-catalog.json', route =>
    route.fulfill({
      json: {
        schema: 'sev1.studio-agents.v1',
        count: 1,
        agents: [{ id: 'story-creative', name: 'Story Creative', category: 'studios', builtIn: true, starterPrompts: ['Hi'] }]
      }
    }));
  await page.route('**/api/session', route => route.fulfill({
    json: { authenticated: true, role: 'super_admin', copilot: false, expiresAt: Date.now() + 600_000 }
  }));
  await page.route('**/api/live', route => route.fulfill({
    json: {
      run_id: 'owner-cadence-test',
      mode: 'lean',
      generated_at: new Date(end).toISOString(),
      source_revision: HEAD,
      stats: {},
      stages: [],
      summaries: {}
    }
  }));
  await page.route('**/api/agents', route => route.fulfill({
    json: {
      schema: 'sev1.studio-agents.v1',
      count: 1,
      agents: [{ id: 'story-creative', name: 'Story Creative', category: 'studios', builtIn: true, starterPrompts: ['Hi'] }]
    }
  }));
  await page.route('**/api/plan', route => route.fulfill({ status: 404, body: '' }));

  let cadencePages = 0;
  await page.route('**/api/history*', route => {
    const url = new URL(route.request().url());
    const minutes = Number(url.searchParams.get('minutes'));
    const scope = url.searchParams.get('scope') || 'all';
    const reqEnd = Number(url.searchParams.get('end') || end);
    const before = Number(url.searchParams.get('before') || reqEnd + 1);
    if (![30, 60, 120, 240, 720, 8640, 10080].includes(minutes)) {
      return route.fulfill({ status: 400, json: { error: 'Invalid history window.' } });
    }
    if (minutes === 10080 && scope === 'prod') cadencePages++;
    const pageData = groupEvents(prodReleases, { minutes, scope, end: reqEnd, before });
    const groups = pageData.groups.slice(0, 10);
    return route.fulfill({
      json: {
        ...pageData,
        groups,
        warning: null,
        nextBefore: groups.length < pageData.groups.length ? groups.at(-1).start : null
      }
    });
  });

  await page.goto('/studio/?tab=history');
  const strip = page.locator('.hist-cadence');
  await expect(strip).toBeVisible({ timeout: 20000 });
  await expect(strip).toHaveAttribute('aria-busy', 'false');

  expect(cadencePages).toBe(21);
  await expect(strip.locator('[data-cadence="freshness"]')).toHaveText('Fresh');
  await expect(strip.locator('[data-cadence="24h"]')).toHaveText('47');
  await expect(strip.locator('[data-cadence="7d"]')).toHaveText('205');
  await expect(strip.locator('[data-cadence="latest"]')).toHaveText('1h ago');
  await expect(strip.locator('[data-cadence="median"]')).toHaveText('30m');
});

test('owner mode renders Unavailable instead of stale totals when /api/history returns a warning', async ({ page }) => {
  const end = Date.now() - 60_000;
  const cachedReleases = [
    { type: 'prod', ts: end - 30 * 60_000, head: HEAD, runId: 6002, note: 'Cached recent deploy' },
    { type: 'prod', ts: end - 2 * HOUR, head: 'e'.repeat(40), runId: 6001, note: 'Cached earlier deploy' }
  ];
  const staleWarning = 'Cannot refresh GitHub Pages deployments. Production history may be incomplete.';

  await page.addInitScript(() => {
    window.EventSource = class MockEventSource {
      addEventListener() {}
      close() {}
    };
  });

  await page.route(INFERENCE_METRICS_ENDPOINT, route => route.abort('failed'));
  await page.route('**/studio/data/releases.json*', route =>
    route.fulfill({ json: { head: HEAD, subject: 'Owner snapshot', releases: [] } }));
  await page.route('**/studio/data/agents-catalog.json', route =>
    route.fulfill({
      json: {
        schema: 'sev1.studio-agents.v1',
        count: 1,
        agents: [{ id: 'story-creative', name: 'Story Creative', category: 'studios', builtIn: true, starterPrompts: ['Hi'] }]
      }
    }));
  await page.route('**/api/session', route => route.fulfill({
    json: { authenticated: true, role: 'super_admin', copilot: false, expiresAt: Date.now() + 600_000 }
  }));
  await page.route('**/api/live', route => route.fulfill({
    json: {
      run_id: 'owner-cadence-warn-test',
      mode: 'lean',
      generated_at: new Date(end).toISOString(),
      source_revision: HEAD,
      stats: {},
      stages: [],
      summaries: {}
    }
  }));
  await page.route('**/api/agents', route => route.fulfill({
    json: {
      schema: 'sev1.studio-agents.v1',
      count: 1,
      agents: [{ id: 'story-creative', name: 'Story Creative', category: 'studios', builtIn: true, starterPrompts: ['Hi'] }]
    }
  }));
  await page.route('**/api/plan', route => route.fulfill({ status: 404, body: '' }));
  await page.route('**/api/history*', route => {
    const url = new URL(route.request().url());
    const minutes = Number(url.searchParams.get('minutes'));
    const scope = url.searchParams.get('scope') || 'all';
    const reqEnd = Number(url.searchParams.get('end') || end);
    const before = Number(url.searchParams.get('before') || reqEnd + 1);
    const pageData = groupEvents(cachedReleases, { minutes, scope, end: reqEnd, before });
    const groups = pageData.groups.slice(0, 10);
    return route.fulfill({
      json: {
        ...pageData,
        groups,
        warning: staleWarning,
        nextBefore: groups.length < pageData.groups.length ? groups.at(-1).start : null
      }
    });
  });

  await page.goto('/studio/?tab=history');
  const strip = page.locator('.hist-cadence');
  await expect(strip).toBeVisible({ timeout: 20000 });
  await expect(strip).toHaveAttribute('aria-busy', 'false');

  for (const key of ['freshness', '24h', '7d', 'latest', 'median']) {
    await expect(strip.locator(`[data-cadence="${key}"]`)).toHaveText('Unavailable');
  }
  await expect(strip.locator('[data-cadence="freshness"]')).toHaveClass(/hist-freshness--unavailable/);
  await expect(strip.locator('[data-cadence="latest"]')).not.toHaveAttribute('datetime');
  await expect(strip).toContainText('Release record unavailable');
  await expect(strip).not.toContainText(/\b[02]\b/);
  await expect(page.locator('.hist-warning')).toHaveText(staleWarning);
});
