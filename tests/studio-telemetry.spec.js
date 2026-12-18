import { test, expect } from '@playwright/test';
import { INFERENCE_METRICS_ENDPOINT } from '../deployment.js';
import { metricsFixture } from './inference-metrics-fixture.mjs';

const head = 'b'.repeat(40);
const olderHead = 'd'.repeat(40);
const agents = [
  ...Array.from({ length: 3 }, (_, i) => ({ id: `review-${i}`, name: `Critic ${i}`, category: 'review', builtIn: true, starterPrompts: ['Hi'] })),
  { id: 'craft-0', name: 'Crafter', category: 'craft', builtIn: true, starterPrompts: ['Hi'] }
];

const skills = [{ id: 'issue-tracking', name: 'issue-tracking', description: 'Track issues' }, { id: 'pune-loop', name: 'pune-loop', description: 'Dev loop' }];

async function setup(page, { metrics, release = true, releasePayload, catalog = true, skillsCatalog = true } = {}) {
  await page.route('**/api/session', route => route.fulfill({ status: 404, body: '' }));
  await page.route('**/studio/data/releases.json*', route => release
    ? route.fulfill({
        json: releasePayload || {
          head,
          subject: '<img src=x onerror=alert(1)>',
          releases: [{ head, ts: Date.now() - 2 * 3600000 }]
        }
      })
    : route.fulfill({ status: 503, body: '' }));
  await page.route('**/studio/data/agents-catalog.json', route => {
    if (typeof catalog === 'function') return catalog(route);
    return catalog
      ? route.fulfill({ json: { schema: 'sev1.studio-agents.v1', count: agents.length, agents } })
      : route.fulfill({ status: 503, body: '<img src=x onerror=alert(1)>' });
  });
  await page.route('**/studio/data/skills-catalog.json', route => {
    if (typeof skillsCatalog === 'function') return skillsCatalog(route);
    return skillsCatalog
      ? route.fulfill({ json: { schema: 'sev1.studio-skills.v1', count: skills.length, skills } })
      : route.fulfill({ status: 503, body: '<img src=x onerror=alert(1)>' });
  });
  await page.route(INFERENCE_METRICS_ENDPOINT, metrics);
}

test('Studio telemetry strip shows release, agents and inference health', async ({ page }) => {
  let metricsCalls = 0;
  await setup(page, { metrics: route => { metricsCalls++; return route.fulfill({ json: metricsFixture() }); } });
  await page.goto('/studio/');
  await expect(page.locator('#studio-workspace')).toBeVisible({ timeout: 20000 });
  const strip = page.locator('#telemetry-strip');
  await expect(strip).toBeVisible();
  await expect(page.locator('#tele-release')).toHaveText('bbbbbbb');
  await expect(page.locator('#tele-release')).toHaveAttribute('title', '<img src=x onerror=alert(1)>');
  await expect(page.locator('#tele-release-sub')).toContainText('2h ago');
  await expect(page.locator('#tele-agents')).toHaveText('4');
  await expect(page.locator('#tele-agents-sub')).toHaveText('2 skills · Critics & Final Gates 3 · Craft & Engineering 1');
  await expect(page.locator('#tele-availability')).toHaveText('100%');
  await expect(page.locator('#tele-services')).toHaveText('Gateway up · Model up');
  await expect(page.locator('#tele-latency')).toHaveText('100 ms p50');
  await expect(page.locator('#tele-queue')).toHaveText('Queue 0 active · 0 waiting');
  await expect(strip.locator('img')).toHaveCount(0);
  await expect(strip).toHaveAttribute('aria-busy', 'false');

  const before = metricsCalls;
  await page.locator('#telemetry-refresh').click();
  await expect.poll(() => metricsCalls).toBeGreaterThan(before);
  await page.locator('#refresh-btn').click();
  await expect.poll(() => metricsCalls).toBeGreaterThan(before + 1);
  await page.screenshot({ path: test.info().outputPath('studio-telemetry.png'), fullPage: false });
});

test('Studio telemetry strip reports unavailable sources honestly without breaking Studio', async ({ page }) => {
  await setup(page, { release: false, metrics: route => route.abort('failed') });
  await page.goto('/studio/');
  await expect(page.locator('#studio-workspace')).toBeVisible({ timeout: 20000 });
  await expect(page.locator('#tele-release')).toHaveText('Unavailable');
  await expect(page.locator('#tele-release-sub')).toHaveText('Release record unreachable');
  await expect(page.locator('#tele-agents')).toHaveText('4');
  await expect(page.locator('#tele-availability')).toHaveText('Unavailable');
  await expect(page.locator('#tele-latency')).toHaveText('Unavailable');
  await expect(page.locator('#tele-queue')).toHaveText('Queue unavailable');
  await expect(page.locator('#telemetry-strip')).not.toContainText(/\b0%|0 ms/);
});

test('Studio telemetry strip keeps release time unavailable when data.head mismatches releases', async ({ page }) => {
  await setup(page, {
    releasePayload: {
      head,
      subject: 'Scheduled rebuild',
      releases: [{ head: olderHead, ts: Date.now() - 2 * 3600000 }]
    },
    metrics: route => route.fulfill({ json: metricsFixture() })
  });
  await page.goto('/studio/');
  await expect(page.locator('#studio-workspace')).toBeVisible({ timeout: 20000 });
  await expect(page.locator('#tele-release')).toHaveText('bbbbbbb');
  await expect(page.locator('#tele-release')).toHaveAttribute('title', 'Scheduled rebuild');
  await expect(page.locator('#tele-release-sub')).toHaveText('Release time unavailable');
  await expect(page.locator('#tele-release-sub')).not.toHaveAttribute('datetime');
  await expect(page.locator('#run-id-pill')).toHaveText('Build bbbbbbbb');
});

test('Studio public startup stays visible with healthy telemetry when agent catalog returns 503', async ({ page }) => {
  let metricsCalls = 0;
  let catalogHealthy = false;
  await setup(page, {
    catalog: route => catalogHealthy
      ? route.fulfill({ json: { schema: 'sev1.studio-agents.v1', count: agents.length, agents } })
      : route.fulfill({ status: 503, body: '<img src=x onerror=alert(1)>' }),
    metrics: route => { metricsCalls++; return route.fulfill({ json: metricsFixture() }); }
  });
  await page.goto('/studio/');
  await expect(page.locator('#studio-workspace')).toBeVisible({ timeout: 20000 });
  await expect(page.locator('#owner-entry')).toBeHidden();
  await expect(page.locator('#telemetry-strip')).toBeVisible();
  await expect(page.locator('#tele-release')).toHaveText('bbbbbbb');
  await expect(page.locator('#tele-release-sub')).toContainText('2h ago');
  await expect(page.locator('#tele-agents')).toHaveText('Unavailable');
  await expect(page.locator('#tele-agents-sub')).toHaveText('2 skills · Agent catalog unreachable');
  await expect(page.locator('#tele-availability')).toHaveText('100%');
  await expect(page.locator('#tele-services')).toHaveText('Gateway up · Model up');
  await expect(page.locator('#tele-latency')).toHaveText('100 ms p50');
  await expect(page.locator('#tele-queue')).toHaveText('Queue 0 active · 0 waiting');
  await expect(page.locator('#live-status-text')).toHaveText('Catalog unavailable');
  await expect(page.locator('#agent-catalog-unavailable')).toBeVisible();
  await expect(page.locator('#agent-catalog-unavailable')).toContainText('Agent catalog unavailable (HTTP 503).');
  await expect(page.locator('#agent-chat-unavailable')).toBeVisible();
  await expect(page.locator('#agent-chat-selector')).toHaveText('Catalog unavailable');
  await expect(page.locator('#studio-workspace img')).toHaveCount(0);

  const before = metricsCalls;
  await expect(page.locator('#telemetry-refresh')).toBeVisible();
  await page.locator('#telemetry-refresh').click();
  await expect.poll(() => metricsCalls).toBeGreaterThan(before);

  catalogHealthy = true;
  await expect(page.locator('#refresh-btn')).toBeVisible();
  await page.locator('#refresh-btn').click();
  await expect.poll(() => metricsCalls).toBeGreaterThan(before + 1);
  await expect(page.locator('#tele-agents')).toHaveText('4');
  await expect(page.locator('#live-status-text')).toHaveText('Public catalog');
  await expect(page.locator('#agent-catalog-unavailable')).toHaveCount(0);
});

test('Studio public startup degrades cleanly when agent catalog contains malformed entries', async ({ page }) => {
  let metricsCalls = 0;
  let catalogHealthy = false;
  await setup(page, {
    catalog: route => catalogHealthy
      ? route.fulfill({ json: { schema: 'sev1.studio-agents.v1', count: agents.length, agents } })
      : route.fulfill({ json: { agents: [null] } }),
    metrics: route => { metricsCalls++; return route.fulfill({ json: metricsFixture() }); }
  });
  await page.goto('/studio/');
  await expect(page.locator('#studio-workspace')).toBeVisible({ timeout: 20000 });
  await expect(page.locator('#owner-entry')).toBeHidden();
  await expect(page.locator('#telemetry-strip')).toBeVisible();
  await expect(page.locator('#tele-release')).toHaveText('bbbbbbb');
  await expect(page.locator('#tele-release-sub')).toContainText('2h ago');
  await expect(page.locator('#tele-agents')).toHaveText('Unavailable');
  await expect(page.locator('#tele-agents-sub')).toHaveText('2 skills · Agent catalog unreachable');
  await expect(page.locator('#tele-availability')).toHaveText('100%');
  await expect(page.locator('#tele-services')).toHaveText('Gateway up · Model up');
  await expect(page.locator('#tele-latency')).toHaveText('100 ms p50');
  await expect(page.locator('#tele-queue')).toHaveText('Queue 0 active · 0 waiting');
  await expect(page.locator('#live-status-text')).toHaveText('Catalog unavailable');
  await expect(page.locator('#agent-catalog-unavailable')).toBeVisible();
  await expect(page.locator('#agent-catalog-unavailable')).toContainText('Agent catalog unavailable.');
  await expect(page.locator('#agent-chat-unavailable')).toBeVisible();
  await expect(page.locator('#agent-chat-selector')).toHaveText('Catalog unavailable');

  const before = metricsCalls;
  await expect(page.locator('#telemetry-refresh')).toBeVisible();
  await page.locator('#telemetry-refresh').click();
  await expect.poll(() => metricsCalls).toBeGreaterThan(before);

  catalogHealthy = true;
  await expect(page.locator('#refresh-btn')).toBeVisible();
  await page.locator('#refresh-btn').click();
  await expect.poll(() => metricsCalls).toBeGreaterThan(before + 1);
  await expect(page.locator('#tele-agents')).toHaveText('4');
  await expect(page.locator('#live-status-text')).toHaveText('Public catalog');
  await expect(page.locator('#agent-catalog-unavailable')).toHaveCount(0);
});

test('Studio public startup degrades cleanly when agent catalog has non-array starterPrompts', async ({ page }) => {
  let metricsCalls = 0;
  let catalogHealthy = false;
  await setup(page, {
    catalog: route => catalogHealthy
      ? route.fulfill({ json: { schema: 'sev1.studio-agents.v1', count: agents.length, agents } })
      : route.fulfill({
          json: {
            schema: 'sev1.studio-agents.v1',
            count: 1,
            agents: [{ id: 'review-0', name: 'Critic 0', category: 'review', builtIn: true, starterPrompts: 'Hi' }]
          }
        }),
    metrics: route => { metricsCalls++; return route.fulfill({ json: metricsFixture() }); }
  });
  await page.goto('/studio/');
  await expect(page.locator('#studio-workspace')).toBeVisible({ timeout: 20000 });
  await expect(page.locator('#owner-entry')).toBeHidden();
  await expect(page.locator('#telemetry-strip')).toBeVisible();
  await expect(page.locator('#tele-release')).toHaveText('bbbbbbb');
  await expect(page.locator('#tele-release-sub')).toContainText('2h ago');
  await expect(page.locator('#tele-agents')).toHaveText('Unavailable');
  await expect(page.locator('#tele-agents-sub')).toHaveText('2 skills · Agent catalog unreachable');
  await expect(page.locator('#tele-availability')).toHaveText('100%');
  await expect(page.locator('#tele-services')).toHaveText('Gateway up · Model up');
  await expect(page.locator('#tele-latency')).toHaveText('100 ms p50');
  await expect(page.locator('#tele-queue')).toHaveText('Queue 0 active · 0 waiting');
  await expect(page.locator('#live-status-text')).toHaveText('Catalog unavailable');
  await expect(page.locator('#agent-catalog-unavailable')).toBeVisible();
  await expect(page.locator('#agent-catalog-unavailable')).toContainText('Agent catalog unavailable.');
  await expect(page.locator('#agent-chat-unavailable')).toBeVisible();
  await expect(page.locator('#agent-chat-selector')).toHaveText('Catalog unavailable');

  const before = metricsCalls;
  await expect(page.locator('#telemetry-refresh')).toBeVisible();
  await page.locator('#telemetry-refresh').click();
  await expect.poll(() => metricsCalls).toBeGreaterThan(before);

  catalogHealthy = true;
  await expect(page.locator('#refresh-btn')).toBeVisible();
  await page.locator('#refresh-btn').click();
  await expect.poll(() => metricsCalls).toBeGreaterThan(before + 1);
  await expect(page.locator('#tele-agents')).toHaveText('4');
  await expect(page.locator('#live-status-text')).toHaveText('Public catalog');
  await expect(page.locator('#agent-catalog-unavailable')).toHaveCount(0);
});

test('Studio telemetry strip degrades skills count independently and recovers on refresh', async ({ page }) => {
  let skillsMode = 'down';
  let skillsCalls = 0;
  await setup(page, {
    skillsCatalog: route => {
      skillsCalls++;
      if (skillsMode === 'down') return route.fulfill({ status: 503, body: '<img src=x onerror=alert(1)>' });
      if (skillsMode === 'malformed') return route.fulfill({ json: { schema: 'sev1.studio-skills.v1', skills: [{ id: '__proto__', name: 'x' }] } });
      return route.fulfill({ json: { schema: 'sev1.studio-skills.v1', count: 1, skills: [{ id: 'issue-tracking', name: 'issue-tracking' }] } });
    },
    metrics: route => route.fulfill({ json: metricsFixture() })
  });
  await page.goto('/studio/');
  await expect(page.locator('#studio-workspace')).toBeVisible({ timeout: 20000 });
  await expect(page.locator('#tele-agents')).toHaveText('4');
  await expect(page.locator('#tele-agents-sub')).toHaveText('Skills unavailable · Critics & Final Gates 3 · Craft & Engineering 1');
  await expect(page.locator('#tele-agents-sub')).not.toContainText(/\b0 skills/);
  await expect(page.locator('#tele-availability')).toHaveText('100%');
  await expect(page.locator('#telemetry-strip img')).toHaveCount(0);

  skillsMode = 'malformed';
  let before = skillsCalls;
  await page.locator('#telemetry-refresh').click();
  await expect.poll(() => skillsCalls).toBeGreaterThan(before);
  await expect(page.locator('#tele-agents')).toHaveText('4');
  await expect(page.locator('#tele-agents-sub')).toHaveText('Skills unavailable · Critics & Final Gates 3 · Craft & Engineering 1');

  skillsMode = 'healthy';
  before = skillsCalls;
  await page.locator('#telemetry-refresh').click();
  await expect.poll(() => skillsCalls).toBeGreaterThan(before);
  await expect(page.locator('#tele-agents-sub')).toHaveText('1 skill · Critics & Final Gates 3 · Craft & Engineering 1');
  await expect(page.locator('#tele-agents')).toHaveText('4');
});
