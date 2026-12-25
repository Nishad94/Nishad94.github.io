import assert from 'node:assert/strict';
import test from 'node:test';
import { deflateRawSync } from 'node:zlib';
import worker, { refreshFeed } from '../worker/news-feed-worker.js';

const stamp = '20261225073000';
const batch = Date.parse('2026-12-25T07:30:00Z');
const now = batch + 5 * 60_000;
const article = (slug, host = 'news.example.org') => `https://${host}/${slug}`;
const dateFromStampTest = (s) => Date.parse(`${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}T${s.slice(8, 10)}:${s.slice(10, 12)}:${s.slice(12)}Z`);

function gkg(theme, url, { tone = -4, country = 'US', type = '1', at = stamp } = {}) {
  const row = Array(27).fill('');
  Object.assign(row, { 1: at, 2: type, 4: url, 7: theme, 9: country ? `1#Synthetic location#${country}#` : '', 15: `${tone},0,0` });
  return row.join('\t');
}

function coded(code, url, { country = 'US', tone = -4 } = {}) {
  const row = Array(61).fill('');
  Object.assign(row, { 26: code, 34: tone, 53: country, 59: stamp, 60: url });
  return row.join('\t');
}

function compressed(text) {
  const bytes = deflateRawSync(text);
  const header = Buffer.alloc(30);
  header.writeUInt32LE(0x04034b50);
  header.writeUInt16LE(8, 8);
  header.writeUInt32LE(bytes.length, 18);
  return Buffer.concat([header, bytes]);
}

function fixture(t, themes, codes = [], at = stamp) {
  const archiveNames = [`${at}.gkg.csv.zip`, `${at}.export.CSV.zip`];
  const bodies = [compressed(themes.join('\n') + '\n'), compressed(codes.join('\n') + '\n')];
  const manifest = archiveNames.map((name, index) =>
    `${bodies[index].length} ${'a'.repeat(32)} http://data.gdeltproject.org/gdeltv2/${name}`).join('\n');
  let record = null;
  const env = { NEWS_FEED: { get: async () => record, put: t.mock.fn(async (_key, value) => { record = JSON.parse(value); }) } };
  const fetchImpl = t.mock.fn(async (url) => {
    if (url.endsWith('/lastupdate.txt')) return new Response(manifest);
    assert.equal(new URL(url).hostname, 'storage.googleapis.com');
    const body = bodies[archiveNames.indexOf(url.split('/').at(-1))];
    return new Response(body, { headers: { 'Content-Length': body.length } });
  });
  return { env, fetchImpl };
}

test('classifies every category from GDELT signals and publishes only neutral metadata', async (t) => {
  const cases = [
    ['ARMEDCONFLICT', 'conflict'],
    ['ECON_OILPRICE', 'energy'],
    ['ECON_INTEREST_RATES', 'rates'],
    ['ECON_INFLATION', 'inflation'],
    ['SANCTIONS', 'trade'],
    ['NATURAL_DISASTER_EARTHQUAKE', 'disaster'],
    ['HEALTH_PANDEMIC', 'health'],
    ['WB_376_INNOVATION_TECHNOLOGY_AND_ENTREPRENEURSHIP', 'tech'],
    ['ELECTION', 'election'],
  ];
  const { env, fetchImpl } = fixture(t, [
    ...cases.map(([theme, name]) => gkg(theme, article(name) + '?utm_source=tracking#fragment')),
    gkg('ARMEDCONFLICT', 'javascript:alert(1)'),
    gkg('ELECTION', article('internal', 'admin.service.internal')),
    gkg('ELECTION', article('non-web'), { type: '3' }),
    gkg('UNCLASSIFIED', article('ignore-me')),
    gkg('HEALTH_PANDEMIC', article('invalid-date'), { at: '20260230073000' }),
  ], [coded('190', article('conflict')), coded('190', article('code-only'), { country: 'CA' })]);
  await refreshFeed(env, now, fetchImpl);
  t.mock.method(Date, 'now', () => now);
  const request = (origin) => new Request('https://worker.example.org/feed', { headers: { Origin: origin } });
  const response = await worker.fetch(request('https://nishad.ai'), env);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), 'https://nishad.ai');
  assert.equal(response.headers.get('Cache-Control'), 'public, max-age=60');
  assert.equal(response.headers.get('Vary'), 'Origin');
  const feed = await response.json();
  assert.deepEqual(Object.keys(feed).sort(), ['attribution', 'events', 'generatedAt']);
  assert.equal(feed.generatedAt, new Date(now).toISOString());
  assert.deepEqual(feed.attribution, { name: 'GDELT Project', url: 'https://www.gdeltproject.org/' });
  assert.deepEqual(new Set(feed.events.map(({ category }) => category)), new Set(cases.map(([, name]) => name)));
  assert.equal(feed.events.length, 10);
  for (const event of feed.events) {
    assert.deepEqual(Object.keys(event).sort(), ['category', 'confidence', 'id', 'publishedAt', 'regions', 'severity', 'sourceUrl', 'summary', 'title']);
    assert.match(event.id, /^gdelt-[a-f0-9]{24}$/);
    assert.match(event.title, / coverage$/);
    assert.match(event.summary, /^GDELT tagged recent coverage/);
    assert.equal(event.publishedAt, new Date(batch).toISOString());
    assert.ok(event.severity >= 0 && event.severity <= 1 && event.confidence >= 0 && event.confidence <= 1);
    assert.ok(!/[?#]/.test(event.sourceUrl));
  }
  const primary = feed.events.find((event) => event.sourceUrl === article('conflict'));
  const codeOnly = feed.events.find((event) => event.sourceUrl === article('code-only'));
  assert.deepEqual(codeOnly.regions, ['CA']);
  assert.ok(primary.confidence > codeOnly.confidence);
  assert.equal((await worker.fetch(request('http://127.0.0.1:8000'), env)).headers.get('Access-Control-Allow-Origin'), 'http://127.0.0.1:8000');
  assert.equal((await worker.fetch(request('https://elsewhere.org'), env)).headers.get('Access-Control-Allow-Origin'), null);
});

test('clusters related coverage, deduplicates URLs and bounds the feed', async (t) => {
  const { env, fetchImpl } = fixture(t, [
    gkg('NATURAL_DISASTER_FLOOD', article('river'), { tone: -18 }),
    gkg('NATURAL_DISASTER_FLASH_FLOOD', article('more-flooding')),
    gkg('NATURAL_DISASTER_EARTHQUAKE', article('quake'), { tone: 2 }),
    gkg('ELECTION', 'http://www.news.example.org/quake/?utm_medium=foo'),
    ...Array.from({ length: 55 }, (_, i) => gkg('ELECTION', article(i), { country: '' })),
  ]);
  await refreshFeed(env, now, fetchImpl);
  const state = await env.NEWS_FEED.get();
  assert.equal(state.feed.events.length, 50);
  assert.equal(state.feed.events.filter(({ category }) => category === 'disaster').length, 2);
  assert.ok(!state.feed.events.some(({ sourceUrl }) => /more-flooding|www\./.test(sourceUrl)));
  assert.ok(state.feed.events.find(({ sourceUrl }) => sourceUrl === article('river')).severity >
    state.feed.events.find(({ sourceUrl }) => sourceUrl === article('quake')).severity);
  await refreshFeed(env, now + 60_000, fetchImpl);
  assert.equal(env.NEWS_FEED.put.mock.callCount(), 1);
  assert.equal(fetchImpl.mock.callCount(), 4);
});

test('accepts GDELT window-end stamps ahead of the clock without future publish times', async (t) => {
  const { env, fetchImpl } = fixture(t, [gkg('ELECTION', article('early'))]);
  const early = batch - 7 * 60_000;
  await refreshFeed(env, early, fetchImpl);
  const state = await env.NEWS_FEED.get();
  assert.equal(state.feed.events.length, 1);
  assert.equal(state.feed.events[0].publishedAt, new Date(early).toISOString());
  await assert.rejects(refreshFeed(env, batch - 20 * 60_000, fetchImpl), /not current/);
});

test('keeps article-routing query parameters but drops tracking and sensitive ones', async (t) => {
  const { env, fetchImpl } = fixture(t, [
    gkg('ELECTION', article('read') + '?article_id=123&utm_source=feed', { country: '' }),
    gkg('ELECTION', article('read') + '?article_id=456&token=secret', { country: '' }),
    gkg('ELECTION', article('read') + '?story=abc-def&email=a.b', { country: '' }),
  ]);
  await refreshFeed(env, now, fetchImpl);
  const urls = (await env.NEWS_FEED.get()).feed.events.map(({ sourceUrl }) => sourceUrl).sort();
  assert.deepEqual(urls, [123, 456].map((id) => `${article('read')}?article_id=${id}`).concat(`${article('read')}?story=abc-def`));
});

test('remembers clustered-away coverage across refresh windows', async (t) => {
  const first = fixture(t, [
    gkg('NATURAL_DISASTER_FLOOD', article('river')),
    gkg('NATURAL_DISASTER_FLOOD', article('more-flooding')),
  ]);
  await refreshFeed(first.env, now, first.fetchImpl);
  const later = '20261225103000';
  const second = fixture(t, [gkg('NATURAL_DISASTER_FLOOD', article('more-flooding'), { at: later })], [], later);
  await second.env.NEWS_FEED.put('feed-v1', JSON.stringify(await first.env.NEWS_FEED.get()));
  await refreshFeed(second.env, now + 3 * 60 * 60_000, second.fetchImpl);
  const state = await second.env.NEWS_FEED.get();
  assert.deepEqual(state.feed.events.map(({ sourceUrl }) => sourceUrl), [article('river')]);
  assert.equal(Object.keys(state.history).length, 2);
});

test('clusters related coverage in a rolling window across bucket boundaries', async (t) => {
  let state = null;
  const run = async (at, slug) => {
    const f = fixture(t, [gkg('NATURAL_DISASTER_FLOOD', article(slug), { at })], [], at);
    if (state) await f.env.NEWS_FEED.put('feed-v1', JSON.stringify(state));
    await refreshFeed(f.env, dateFromStampTest(at) + 5 * 60_000, f.fetchImpl);
    state = await f.env.NEWS_FEED.get();
  };
  await run(stamp, 'river');
  await run('20261225091500', 'downstream');
  assert.deepEqual(state.feed.events.map(({ sourceUrl }) => sourceUrl), [article('river')]);
  await run('20261225104500', 'next-day');
  assert.deepEqual(state.feed.events.map(({ sourceUrl }) => sourceUrl), [article('next-day'), article('river')]);
});

test('never overwrites a newer snapshot written by a concurrent refresh', async (t) => {
  const { env, fetchImpl } = fixture(t, [gkg('ELECTION', article('election'))]);
  const newer = { batch: batch + 15 * 60_000, feed: { events: [] } };
  let reads = 0;
  env.NEWS_FEED.get = async () => (reads++ ? newer : null);
  await refreshFeed(env, now, fetchImpl);
  assert.equal(env.NEWS_FEED.put.mock.callCount(), 0);
});

test('preserves last-good data on upstream errors and fails closed when stale', async (t) => {
  const { env, fetchImpl } = fixture(t, [gkg('ELECTION', article('election'))]);
  const request = new Request('https://worker.example.org/feed');
  assert.equal((await worker.fetch(request, env)).status, 503);
  assert.equal((await worker.fetch(new Request('https://worker.example.org/foo'), env)).status, 404);
  assert.equal((await worker.fetch(new Request(request, { method: 'POST' }), env)).status, 405);
  await refreshFeed(env, now, fetchImpl);
  await assert.rejects(refreshFeed(env, now, async () => new Response(null, { status: 429 })), /429/);
  assert.equal(env.NEWS_FEED.put.mock.callCount(), 1);
  const clock = t.mock.method(Date, 'now', () => batch + 2 * 60 * 60_000 - 30_000);
  assert.equal((await worker.fetch(request, env)).headers.get('Cache-Control'), 'public, max-age=30');
  clock.mock.mockImplementation(() => batch + 2 * 60 * 60_000);
  const stale = await worker.fetch(request, env);
  assert.equal(stale.status, 503);
  assert.equal(stale.headers.get('Cache-Control'), 'no-store');
});
