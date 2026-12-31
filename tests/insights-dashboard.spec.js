import { test, expect } from '@playwright/test';
import { CTAS, GAMES } from '../assets/insights-catalog.js';
import { syntheticReport } from './insights-fixture.mjs';

const ENDPOINT = 'https://insights.example';
const OWNER_KEY = 'synthetic-owner-key-0123456789';
const KEY_STORAGE = 'nishad_insights_key';
const OWNER_STORAGE = 'nishad_insights_owner';
const DEPLOYMENT_STUB = [
  `export const INSIGHTS_ENDPOINT = '${ENDPOINT}';`,
  "export const PRIVATE_DASHBOARD_ORIGIN = '';",
  "export const ANALYTICS_ENDPOINT = '';",
  "export const PUBLIC_ACTIVITY_ENDPOINT = '';",
  "export const INFERENCE_CHAT_ENDPOINT = '';",
  "export const INFERENCE_METRICS_ENDPOINT = '';",
  'export const WEB_SEARCH_ENABLED = false;',
  "export const ADSENSE_CLIENT = '';",
  "export const ADSENSE_SLOT = '';"
].join('\n');
const GAME_IDS = Object.keys(GAMES);

async function openDashboard(page, baseURL, { empty = false, status, body } = {}) {
  const origin = new URL(baseURL).origin;
  const reports = [];
  const foreign = [];
  const scripts = [];
  page.on('request', request => {
    if (request.resourceType() === 'script') scripts.push(new URL(request.url()).pathname);
  });
  await page.route('**/*', route => {
    const url = route.request().url();
    if (url.startsWith(`${origin}/`)) return route.fallback();
    foreign.push(url);
    return route.abort();
  });
  await page.route('**/deployment.js', route => route.fulfill({ contentType: 'text/javascript', body: DEPLOYMENT_STUB }));
  await page.route(`${ENDPOINT}/**`, route => {
    const request = route.request();
    const cors = {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Headers': 'Authorization',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Cache-Control': 'no-store',
      Vary: 'Origin'
    };
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const url = new URL(request.url());
    const range = url.searchParams.get('range');
    reports.push({ path: url.pathname, range, authorization: request.headers().authorization || '' });
    if (request.headers().authorization !== `Bearer ${OWNER_KEY}`) {
      return route.fulfill({ status: 401, headers: cors, json: { error: 'unauthorized' } });
    }
    if (status) return route.fulfill({ status, headers: cors, json: { error: 'synthetic_failure' } });
    if (body !== undefined) return route.fulfill({ status: 200, headers: cors, json: body });
    return route.fulfill({ status: 200, headers: cors, json: syntheticReport(range, { empty }) });
  });
  await page.goto('/insights/');
  return { reports, foreign, scripts };
}

async function unlock(page, key = OWNER_KEY) {
  await page.getByLabel('Owner key').fill(key);
  await page.getByRole('button', { name: 'Unlock' }).click();
}

const panelByHeading = (page, name) => page.locator('section.panel').filter({ has: page.getByRole('heading', { level: 2, name, exact: true }) });

async function storageSnapshot(page) {
  return page.evaluate(() => ({
    session: sessionStorage.getItem('nishad_insights_key'),
    local: Object.keys(localStorage).map(key => `${key}=${localStorage.getItem(key)}`).join('\n'),
    url: location.href
  }));
}

test('owner key unlocks every Insights panel from the synthetic report', async ({ page, baseURL }) => {
  const { reports, foreign, scripts } = await openDashboard(page, baseURL);

  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex,nofollow');
  await expect(page.locator('meta[name="referrer"]')).toHaveAttribute('content', 'no-referrer');
  await expect(page.getByRole('heading', { name: 'Unlock Insights' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Unlock' })).toBeEnabled();
  expect(reports).toHaveLength(0);

  await unlock(page);
  const traction = panelByHeading(page, 'Traction');
  await expect(traction).toBeVisible();
  expect(reports).toEqual([{ path: '/v1/report', range: '7d', authorization: `Bearer ${OWNER_KEY}` }]);
  await expect(page.getByRole('heading', { name: 'Unlock Insights' })).toBeHidden();

  await expect(traction.locator('.stat').filter({ hasText: 'Visitors' })).toContainText('120');
  await expect(traction.locator('.stat').filter({ hasText: 'Visits' }).first()).toContainText('180');
  await expect(traction.locator('.stat').filter({ hasText: 'Pageviews' }).first()).toContainText('420');
  await expect(traction.locator('.stat').filter({ hasText: 'Returning' })).toContainText('18.2%');
  await expect(traction.locator('.stat').filter({ hasText: 'Bounce rate' })).toContainText('25%');
  await expect(traction.locator('.stat').filter({ hasText: 'Engaged time' })).toContainText('10h 0m');
  await expect(traction.locator('.stat').filter({ hasText: 'Visitor-days' })).toContainText('1,900');
  await expect(traction.getByRole('img', { name: /Daily visits over 3 days; peak 75 on 2026-12-28/ })).toBeVisible();
  await traction.getByText('Daily table').click();
  await expect(traction.getByRole('table', { name: 'Daily traffic' })).toContainText('2026-12-27');

  const sources = panelByHeading(page, 'Sources');
  await expect(sources.locator('.bar-row').first()).toContainText('Instagram');
  await expect(sources.locator('.bar-row').first()).toContainText('70');
  await expect(sources.getByText('<b>not-html</b>.example', { exact: true })).toBeVisible();
  expect(await page.locator('#panels b').count()).toBe(0);

  const sections = panelByHeading(page, 'Sections');
  await expect(sections.getByRole('list', { name: 'Visits per section' })).toContainText('Terminal');
  await expect(sections.getByRole('table', { name: 'Pages' })).toContainText('/fogsplit/');

  const games = panelByHeading(page, 'Games');
  await expect(games.locator('.game-card > h3')).toHaveText(GAME_IDS.map(id => GAMES[id].label));
  const played = games.locator(`.game-card[data-game="${GAME_IDS[0]}"]`);
  await expect(played.locator('.stat').filter({ has: page.locator('dt', { hasText: /^Starts$/ }) })).toContainText('40');
  await expect(played.locator('.stat').filter({ hasText: 'Median played time' })).toContainText('5m 12s');
  await expect(played.locator('.stat').filter({ hasText: 'Completion rate' })).toContainText('20%');
  await expect(played.locator('.funnel .bar-label')).toHaveText([...GAMES[GAME_IDS[0]].funnel]);
  await expect(played.locator('.funnel .bar-value').first()).toContainText('100%');
  await expect(played.getByRole('list', { name: /starts by mode/ })).toContainText(GAMES[GAME_IDS[0]].modes[0]);
  await expect(played.getByRole('list', { name: /features/ })).toContainText('synthetic-feature');
  await expect(played.getByRole('list', { name: /quit points/ })).toContainText('before first step');
  for (const id of GAME_IDS.slice(1)) {
    await expect(games.locator(`.game-card[data-game="${id}"]`)).toContainText('No plays yet');
  }

  const dropOff = panelByHeading(page, 'Drop-off');
  await expect(dropOff.getByRole('list', { name: 'Exit points' })).toContainText(`/fogsplit/ · Games · ${GAMES.fogsplit.label}: ${GAMES.fogsplit.funnel[0]}`);
  await expect(dropOff.getByRole('list', { name: 'Game quit points' })).toContainText(`${GAMES.fogsplit.label} · before first step`);

  const blog = panelByHeading(page, 'Blog');
  await expect(blog.getByRole('table')).toContainText('/blog/synthetic-post/');
  await expect(blog.getByRole('table')).toContainText('6 · 17.1%', { message: 'depth is a share of readers (sessions), not of reads' });

  await expect(panelByHeading(page, 'Terminal')).toContainText('free-text AI prompt');

  const audience = panelByHeading(page, 'Audience');
  await expect(audience.locator('[data-os="ios"]')).toHaveText('iPhone: 70 · 57.4% of phone visits');
  await expect(audience.locator('[data-os="android"]')).toHaveText('Android: 50 · 41% of phone visits');
  await expect(audience.getByRole('list', { name: 'Visits by device and OS' })).toContainText('Phone · iOS');
  await expect(audience.getByRole('list', { name: 'Visits by in-app browser' })).toContainText('Instagram in-app');
  await expect(audience.getByRole('list', { name: 'Visits by country' })).toContainText('Unknown');

  await expect(panelByHeading(page, 'CTA clicks')).toContainText(CTAS['nav-game']);

  const stored = await storageSnapshot(page);
  expect(stored.session).toBe(OWNER_KEY);
  expect(stored.local).not.toContain(OWNER_KEY);
  expect(stored.url).not.toContain(OWNER_KEY);
  expect(scripts.filter(path => /analytics\.js$|\/assets\/insights(?:-consent)?\.js$/.test(path))).toEqual([]);
  expect(await page.locator('script[src*="analytics.js"], script[src*="/assets/insights.js"], script[src*="insights-consent"]').count()).toBe(0);
  expect(foreign).toEqual([]);

  await page.getByRole('button', { name: 'Lock' }).click();
  await expect(page.getByRole('heading', { name: 'Unlock Insights' })).toBeVisible();
  expect((await storageSnapshot(page)).session).toBeNull();
});

test('range switch requests 30d and all-time visitor-days', async ({ page, baseURL }) => {
  const { reports, foreign } = await openDashboard(page, baseURL);
  await unlock(page);
  await expect(page.getByRole('radio', { name: '7 days' })).toBeChecked();
  await expect(panelByHeading(page, 'Traction')).toBeVisible();

  await page.getByRole('radio', { name: '30 days' }).check();
  await expect.poll(() => reports.map(report => report.range)).toEqual(['7d', '30d']);
  await expect(page.locator('#report-meta')).toContainText('30 days');

  await page.getByRole('radio', { name: 'All time' }).check();
  await expect.poll(() => reports.map(report => report.range)).toEqual(['7d', '30d', 'all']);
  const traction = panelByHeading(page, 'Traction');
  await expect(page.locator('#report-meta')).toContainText('All time');
  await expect(traction.locator('.stat').first()).toContainText('Visitor-days');
  await expect(traction.locator('.stat').filter({ hasText: /^Visitors/ })).toHaveCount(0);
  const played = page.locator(`.game-card[data-game="${GAME_IDS[0]}"]`);
  await expect(played.locator('.stat').filter({ hasText: 'Average played time' })).toContainText('6m 42s');
  await expect(played.getByText('Median played time')).toHaveCount(0);
  expect(foreign).toEqual([]);
});

test('a wrong key is rejected, cleared and never stored outside sessionStorage', async ({ page, baseURL }) => {
  const { reports } = await openDashboard(page, baseURL);
  await unlock(page, 'wrong-synthetic-key');
  await expect(page.getByText('Key rejected')).toBeVisible();
  await expect(page.getByLabel('Owner key')).toBeVisible();
  await expect(page.getByLabel('Owner key')).toHaveValue('');
  await expect(page.locator('#report')).toBeHidden();
  expect(reports).toHaveLength(1);
  const stored = await storageSnapshot(page);
  expect(stored.session).toBeNull();
  expect(stored.local).not.toContain('wrong-synthetic-key');
  expect(stored.url).not.toContain('wrong-synthetic-key');

  await expect(page.locator('#owner-key')).toBeFocused();
  await page.keyboard.type(OWNER_KEY);
  await page.keyboard.press('Enter');
  await expect(panelByHeading(page, 'Traction')).toBeVisible();
  await page.reload();
  await expect(panelByHeading(page, 'Traction')).toBeVisible();
});

test('an empty report shows explicit empty states', async ({ page, baseURL }) => {
  await openDashboard(page, baseURL, { empty: true });
  await unlock(page);
  await expect(panelByHeading(page, 'Traction')).toContainText('No visits recorded in this range yet.');
  await expect(panelByHeading(page, 'Traction')).toContainText('No daily data in this range yet.');
  await expect(panelByHeading(page, 'Sources')).toContainText('No source data yet.');
  await expect(panelByHeading(page, 'Sections')).toContainText('No section views yet.');
  await expect(page.locator('.game-card').filter({ hasText: 'No plays yet' })).toHaveCount(GAME_IDS.length);
  await expect(panelByHeading(page, 'Drop-off')).toContainText('No exits recorded yet.');
  await expect(panelByHeading(page, 'Blog')).toContainText('No blog reads yet.');
  await expect(panelByHeading(page, 'Terminal')).toContainText('No terminal commands yet.');
  await expect(panelByHeading(page, 'Audience')).toContainText('No phone visits yet.');
  await expect(panelByHeading(page, 'CTA clicks')).toContainText('No CTA clicks yet.');
});

test('server errors and invalid reports show an unavailable state, never numbers', async ({ page, baseURL }) => {
  await openDashboard(page, baseURL, { status: 500 });
  await unlock(page);
  await expect(page.locator('#report-status')).toContainText('Report unavailable (HTTP 500)');
  await expect(page.locator('#panels .panel')).toHaveCount(0);

  const invalid = syntheticReport('7d');
  invalid.totals.visitors = '120';
  const second = await page.context().newPage();
  await openDashboard(second, baseURL, { body: invalid });
  await unlock(second);
  await expect(second.locator('#report-status')).toContainText('Report unavailable (unexpected response format)');
  await expect(second.locator('#panels .panel')).toHaveCount(0);
});

test('Exclude my visits toggles the owner tag in localStorage', async ({ page, baseURL }) => {
  await openDashboard(page, baseURL);
  const toggle = page.getByLabel('Exclude my visits');
  await expect(toggle).not.toBeChecked();
  await expect(page.getByText(/tagged as owner and excluded/)).toBeVisible();
  await toggle.check();
  expect(await page.evaluate(key => localStorage.getItem(key), OWNER_STORAGE)).toBe('1');
  await page.reload();
  await expect(page.getByLabel('Exclude my visits')).toBeChecked();
  await page.getByLabel('Exclude my visits').uncheck();
  expect(await page.evaluate(key => localStorage.getItem(key), OWNER_STORAGE)).toBeNull();
});

test('dashboard fits a 390px phone without horizontal overflow', async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openDashboard(page, baseURL);
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(await overflow()).toBeLessThanOrEqual(0);
  await unlock(page);
  await expect(panelByHeading(page, 'Audience')).toBeVisible();
  await page.locator('details.fallback summary').click();
  expect(await overflow()).toBeLessThanOrEqual(0);
});

test('a long daily history scrolls inside the chart on a 390px phone', async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const long = syntheticReport('7d');
  const start = Date.parse('2026-08-01T00:00:00Z');
  long.daily = Array.from({ length: 150 }, (_, i) => ({
    day: new Date(start + i * 86_400_000).toISOString().slice(0, 10), visitors: 2 + (i % 5), visits: 3 + (i % 5), pageviews: 6 + (i % 7)
  }));
  await openDashboard(page, baseURL, { body: long });
  await unlock(page);
  await expect(panelByHeading(page, 'Traction').locator('.trend-bar')).toHaveCount(150);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test('a windowed completion rate above 100% still renders the report', async ({ page, baseURL }) => {
  const report = syntheticReport('7d');
  const played = report.games.find(game => game.starts > 0);
  played.completions = played.starts * 2;
  played.completion_rate = 2;
  await openDashboard(page, baseURL, { body: report });
  await unlock(page);
  await expect(page.locator(`.game-card[data-game="${played.game}"]`)).toContainText('200%');
  await expect(panelByHeading(page, 'Traction')).toBeVisible();
});

test('a play started before the range still shows its play time and endings', async ({ page, baseURL }) => {
  const report = syntheticReport('7d');
  const carried = report.games.find(game => game.starts > 0 && game.played_sessions > 0);
  Object.assign(carried, { starts: 0, sessions: 0, resumed: 0, completion_rate: null, modes: [] });
  await openDashboard(page, baseURL, { body: report });
  await unlock(page);
  const card = page.locator(`.game-card[data-game="${carried.game}"]`);
  await expect(card).not.toContainText('No plays yet.');
  await expect(card).toContainText(`${carried.played_sessions} played sessions`);
});

test('a key that cannot be saved still unlocks this page', async ({ page, baseURL }) => {
  await page.addInitScript(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'nishad_insights_key') throw new DOMException('Storage is full', 'QuotaExceededError');
      return original.call(this, key, value);
    };
  });
  const { reports } = await openDashboard(page, baseURL);
  await unlock(page);
  await expect(panelByHeading(page, 'Traction')).toBeVisible();
  expect(reports.at(-1).authorization).toBe(`Bearer ${OWNER_KEY}`);
  expect((await storageSnapshot(page)).session).toBeNull();
});
