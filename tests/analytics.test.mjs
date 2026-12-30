import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { renderMetricsEntry, publicPageCatalog, renderBlog } from '../scripts/build-site.mjs';
import { parsePost } from '../scripts/build-site.mjs';
import { source } from './blog-fixture.mjs';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const CONSENT_UI = '<script type="module" src="/assets/insights-consent.js"></script>';

test('legacy metrics entry is a constant same-site redirect to the Insights dashboard', () => {
  const html = renderMetricsEntry();
  assert.match(html, /http-equiv="refresh" content="0;url=\/insights\/"/);
  assert.match(html, /noindex,nofollow/);
  assert.ok(!html.includes('<script'));
  assert.ok(!html.includes('location.search'));
});

test('public catalog lists site and game pages, excludes drafts, and 404s never track', async () => {
  const published = parsePost(source(), 'public.md');
  const draft = parsePost(source({ draft: true }), 'draft.md');
  assert.deepEqual(Object.keys(publicPageCatalog([published, draft])), [
    '/', '/blog/', '/fogsplit/', '/sev1/', '/sev2/', '/night-shift/', '/studio/', '/blog/public/'
  ]);
  const output = renderBlog([published, draft]);
  assert.ok(!output.get('analytics-pages.json').includes('draft'));
  assert.ok(!output.get('analytics-pages.json').includes('/insights/'));
  assert.ok(!output.get('sitemap.xml').includes('/insights/'));
  assert.ok(!output.get('404.html').includes('analytics.js'));
  assert.ok(!output.get('dashboard_metrics/index.html').includes('analytics.js'));
  assert.ok(output.get('blog/public/index.html').includes('analytics.js'));
});

test('deployment uses only the Insights Worker; the old collectors stay disabled', async () => {
  const config = await read('deployment.js');
  assert.match(config, /INSIGHTS_ENDPOINT = '(?:https:\/\/nishad-insights\.[a-z0-9-]+\.workers\.dev)?'/);
  assert.match(config, /ANALYTICS_ENDPOINT = ''/);
  assert.match(config, /PRIVATE_DASHBOARD_ORIGIN = ''/);
  // Kept empty only so cached pages with the old named import still load.
  assert.match(config, /PUBLIC_ACTIVITY_ENDPOINT = ''/);
});

test('the homepage and shared loader import the tracker dynamically so a blocked tracker cannot stop them', async () => {
  const home = await read('index.html');
  assert.doesNotMatch(home, /^import [^;]*from '\.\/assets\/insights\.js'/m);
  assert.doesNotMatch(home, /import \{[^}]*INSIGHTS_ENDPOINT[^}]*\} from '\.\/deployment\.js'/);
  assert.match(home, /import\('\.\/assets\/insights\.js'\)/);
  const analytics = await read('analytics.js');
  assert.doesNotMatch(analytics, /^import [^;]*from '\.\/assets\/insights(?:-consent|-catalog)?\.js'/m);
  for (const file of ['assets/insights.js', 'insights/insights.js']) {
    assert.doesNotMatch(await read(file), /import \{[^}]*INSIGHTS_ENDPOINT[^}]*\} from/, file);
  }
});

test('tracker loads on public pages and games but never on private views or callbacks', async () => {
  const analytics = await read('analytics.js');
  for (const module of ['./assets/ai-proxy-compat.js', './assets/ads.js', './assets/control-room.js', './assets/insights-consent.js']) {
    assert.ok(analytics.includes(module), module);
  }
  assert.doesNotMatch(analytics, /nishad_metrics_daily|Allow minimal analytics/);
  const core = await read('assets/insights.js');
  assert.doesNotMatch(core, /from '\.\/(?:ads|control-room|ai-proxy-compat)\.js'/);
  assert.ok((await read('index.html')).includes('<script type="module" src="/analytics.js"></script>'));
  for (const page of ['fogsplit/index.html', 'sev1/index.html', 'sev2/index.html', 'night-shift/index.html', 'studio/index.html']) {
    assert.ok((await read(page)).includes(CONSENT_UI), page);
  }
  for (const page of ['insights/index.html', 'metrics/index.html', 'spotify-callback.html', 'analytics-privacy.html']) {
    const html = await read(page);
    assert.doesNotMatch(html, /analytics\.js|\/assets\/insights(?:-consent)?\.js/, page);
  }
});
