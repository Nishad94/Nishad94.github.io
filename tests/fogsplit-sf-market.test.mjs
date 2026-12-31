import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MARKET_ASSETS, MARKET_LIMITS, MARKET_NPC_ARCHETYPES, MARKET_TICK_MS,
  fetchMarketNews, fictionalNews, marketCatchUp, marketFill, marketHistory, marketNewsEffects,
  marketQuote, marketSession, parseMarketNews, recordMarketImpact,
} from '../fogsplit/sf-market.js';

const HOUR = 3_600_000;
const DAY = HOUR * 24;
const AT = Date.UTC(2026, 8, 15, 12);
const attribution = { name: 'GDELT Project', url: 'https://www.gdeltproject.org/' };
const event = (overrides = {}) => ({
  id: 'synthetic-1', category: 'conflict', severity: 1, regions: ['US'], confidence: 1,
  title: 'Synthetic report: diplomatic talks continue', summary: 'This is a synthetic test fixture.',
  sourceUrl: 'https://news.example.org/synthetic', publishedAt: new Date(AT - 3 * HOUR).toISOString(),
  ...overrides,
});
const payload = events => ({ generatedAt: new Date(AT).toISOString(), attribution, events });

test('UTC quotes replay identically without a game clock and charts end at the exact current mark', () => {
  assert.equal(MARKET_ASSETS.filter(a => a.kind === 'company').length, 12);
  for (const id of ['gold', 'crude-oil', 'wheat', 'collectible-index', 'fog-city-index',
    'energy-fund', 'tech-fund', 'travel-fund', 'shipping-fund', 'consumer-fund']) {
    const regular = marketQuote(id, AT);
    assert.equal(marketQuote(id, AT + 999, { hour: 8 }).baselineMid, regular.baselineMid);
    assert.ok(regular.bid < regular.mid && regular.mid < regular.ask);
  }
  const events = [event()];
  const before = marketQuote('gold', AT, { events });
  const week = marketHistory('gold', AT, '1W', { events, sampleCount: 8 });
  assert.equal(week.length, 8);
  assert.equal(week[0].atMs, AT - 7 * DAY);
  assert.deepEqual(week.at(-1), { atMs: AT, mid: before.mid, baselineMid: before.baselineMid });
  assert.equal(marketHistory('gold', AT, '1M')[0].atMs, AT - 30 * DAY);
  assert.equal(marketHistory('gold', AT, '1D')[0].atMs, AT - DAY);
  assert.deepEqual(marketCatchUp(AT + 1, AT + 2 * MARKET_TICK_MS), [AT + MARKET_TICK_MS, AT + 2 * MARKET_TICK_MS]);
  const resumed = marketCatchUp(AT, AT + DAY);
  assert.equal(resumed.length, MARKET_LIMITS.maxCatchUpTicks);
  assert.equal(resumed.at(-1), AT + DAY);
  assert.deepEqual(marketCatchUp(AT, AT - 1), []);
});

test('market depth worsens larger fills, local impacts decay and cannot fund an instant round trip', () => {
  const quote = marketQuote('fog-city-index', AT);
  assert.equal(quote.tradable, true);
  assert.equal(marketFill(quote, 'buy', 1).price, quote.ask);
  assert.equal(marketFill(quote, 'sell', 1).price, quote.bid);
  assert.ok(marketFill(quote, 'buy', quote.depth * 3).price > quote.ask);
  assert.ok(marketFill(quote, 'sell', quote.depth * 3).price < quote.bid);
  assert.equal(marketFill(quote, 'sell', 1.5), null);
  const before = [];
  const impacts = recordMarketImpact(before, quote, 'buy', quote.depth);
  assert.deepEqual(before, []);
  const up = marketQuote(quote.assetId, AT, { impacts });
  assert.ok(up.mid > quote.mid && up.baselineMid === quote.baselineMid && up.spread > quote.spread);
  assert.ok(marketFill(up, 'sell', quote.depth).total < marketFill(quote, 'buy', quote.depth).total);
  const sold = marketQuote(quote.assetId, AT, { impacts: recordMarketImpact([], quote, 'sell', quote.depth) });
  assert.ok(sold.mid < quote.mid);
  assert.ok(marketFill(sold, 'buy', quote.depth).total > marketFill(quote, 'sell', quote.depth).total);
  assert.equal(marketQuote('gold', AT, { impacts }).localImpact, 0);
  const later = marketQuote(quote.assetId, AT + 1.5 * HOUR, { impacts });
  assert.equal(later.localImpact, up.localImpact / 2);
  assert.equal(marketQuote(quote.assetId, AT + DAY, { impacts }).localImpact, 0);
  const saturated = marketQuote(quote.assetId, AT, { impacts: Array(20).fill(impacts[0]) });
  assert.ok(saturated.localImpact <= MARKET_LIMITS.localImpact);
});

test('sessions change depth and eligibility while NPC flow, city disruptions and scam cycles replay', () => {
  assert.deepEqual([6.99, 7, 9.5, 16, 20].map(marketSession), ['closed', 'pre', 'regular', 'post', 'closed']);
  const closed = marketQuote('gold', AT, { hour: 23 });
  assert.equal(closed.tradable, false);
  assert.equal(marketFill(closed, 'buy', 1), null);
  assert.ok(marketQuote('gold', AT, { hour: 7 }).depth < marketQuote('gold', AT, { hour: 12 }).depth);
  assert.deepEqual(Object.keys(closed.npcFlow), MARKET_NPC_ARCHETYPES);
  const cityEvents = [{ id: 'quest-transit', category: 'transit', atMs: AT - HOUR, severity: 1 }];
  const travel = marketQuote('travel-fund', AT, { cityEvents });
  assert.ok(travel.baselineMid < marketQuote('travel-fund', AT).baselineMid);
  assert.ok(travel.reasons.some(r => r.id === 'quest-transit' && r.kind === 'city'));
  const cycle = Math.floor(AT / (4 * DAY)) * 4 * DAY;
  const companies = MARKET_ASSETS.filter(a => a.kind === 'company');
  const promoted = companies.filter(a => marketQuote(a.id, cycle + 16 * HOUR).scamPhase === 'promotion');
  assert.equal(promoted.length, 1);
  const unwind = marketQuote(promoted[0].id, cycle + 21 * HOUR);
  assert.ok(unwind.scamPhase === 'unwind' && unwind.reasons.some(r => r.category === 'scam' && r.change < 0));

  const pressure = (assetId, atMs) => Array.from({ length: 3 }, () => ({ assetId, atMs, fraction: -.045 }));
  const strongNews = Array.from({ length: 8 }, (_, i) => event({ id: `storm-${i}`, category: 'health' }));
  const stressed = marketQuote('travel-fund', AT, { events: strongNews, impacts: pressure('travel-fund', AT) });
  assert.ok(stressed.halted && !stressed.tradable);
  assert.equal(marketFill(stressed, 'sell', 1), null);
});

test('event effects have sector direction, regional weighting, build, decay, and explainable caps', () => {
  const conflict = event();
  const gold = marketQuote('gold', AT, { events: [conflict] });
  const travel = marketQuote('travel-fund', AT, { events: [conflict] });
  assert.ok(gold.newsChange > 0 && travel.newsChange < 0);
  assert.ok(gold.volatility > marketQuote('gold', AT).volatility);
  assert.match(gold.reasons.find(r => r.id === conflict.id).text, /^Gold \+3\.5%: Geopolitical tension$/);
  assert.equal(marketQuote('gold', AT - 4 * HOUR, { events: [conflict] }).newsChange, 0);
  assert.ok(marketQuote('gold', AT - HOUR, { events: [conflict] }).newsChange < gold.newsChange);
  assert.equal(marketQuote('gold', AT + DAY, { events: [conflict] }).newsChange, gold.newsChange / 2);
  const peak = (e, assetId) => marketNewsEffects(e).find(a => a.assetId === assetId)?.peakChange;
  assert.ok(peak(event({ regions: ['RS', 'IS'] }), 'gold') > peak(event({ regions: [] }), 'gold'));
  assert.ok(peak(event({ category: 'rates', title: 'Reserve cuts its policy rate' }), 'tech-fund') > 0);
  assert.ok(peak(event({ category: 'rates', title: 'Reserve raises its policy rate' }), 'tech-fund') < 0);
  assert.deepEqual(marketNewsEffects(event({ category: 'rates', title: 'Reserve meets this week' })), []);

  const group = (prefix, shift) => Array.from({ length: 8 }, (_, index) => event({
    id: `${prefix}-${index}`, publishedAt: new Date(AT - 3 * HOUR - shift).toISOString(),
  }));
  const today = group('today', 0);
  const both = [...today, ...group('prior', DAY)];
  assert.ok(Math.abs(marketQuote('gold', AT, { events: today }).newsChange - MARKET_LIMITS.perDay) < 1e-10);
  const stacked = marketQuote('gold', AT, { events: both });
  assert.ok(Math.abs(stacked.newsChange - MARKET_LIMITS.allNews) < 1e-10);
  assert.deepEqual(stacked, marketQuote('gold', AT, { events: [...both].reverse().concat(both[0]) }));
});

test('feed validates attribution, timestamps, FIPS regions, portable text and safe source links', () => {
  assert.equal(parseMarketNews({ ...payload([event()]), attribution: null }, AT), null);
  assert.equal(parseMarketNews({ ...payload([event()]), generatedAt: AT + HOUR }, AT), null);
  assert.equal(parseMarketNews({ ...payload([event()]), generatedAt: AT - 4 * DAY }, AT), null);
  const bad = [
    { id: 'bad-date', publishedAt: '2026-09-31T00:00:00Z' },
    { id: 'future', publishedAt: AT + 1 },
    { id: 'unsafe-text', summary: '<script>no</script>' },
    { id: 'unsafe-link', sourceUrl: 'javascript:alert(1)' },
    { id: 'auth-link', sourceUrl: 'https://user@news.example.org/article' },
    { id: 'local-link', sourceUrl: 'https://127.0.0.1/secret' },
    { id: 'http-link', sourceUrl: 'http://news.example.org/article' },
    { id: 'bad-region', regions: ['us'] },
    { id: 'bad-severity', severity: 1.1 },
    { id: 'pretend-fiction', fictional: true, sourceUrl: null },
  ].map(overrides => event(overrides));
  const good = [event({ regions: ['US', 'UK', 'CH', 'US'] }), event({ id: 'unknown-region', regions: [] })];
  const feed = parseMarketNews(payload([...bad, ...good]), AT);
  assert.deepEqual(feed.events.map(e => e.regions), [['CH', 'UK', 'US'], []]);
  assert.ok(feed.events.every(e => !e.fictional && e.sourceUrl.startsWith('https://')));
  assert.equal(feed.kind, 'real');
  assert.deepEqual(feed.attribution, attribution);
});

test('offline deck is deterministic and fetch uses no credentials, with fallback on opt-out or failures', async () => {
  const fallback = fictionalNews(AT);
  assert.deepEqual(fallback, fictionalNews(AT + HOUR));
  assert.equal(fallback.kind, 'fictional');
  assert.equal(fallback.attribution, null);
  assert.ok(fallback.events.every(e => e.fictional && e.sourceUrl === null));
  const endpoint = 'https://feed.example.org/sf-market';
  let calls = 0;
  const fetchImpl = async (url, options) => {
    calls++;
    assert.equal(url, endpoint);
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    assert.equal(options.referrerPolicy, 'no-referrer');
    return new Response(JSON.stringify(payload([event()])));
  };
  assert.deepEqual(await fetchMarketNews(endpoint, { enabled: false, atMs: AT, fetchImpl }), fallback);
  assert.deepEqual(await fetchMarketNews('', { atMs: AT, fetchImpl }), fallback);
  assert.equal(calls, 0);
  assert.equal((await fetchMarketNews(endpoint, { atMs: AT, fetchImpl })).kind, 'real');
  assert.equal(calls, 1);
  for (const fetchImpl of [
    async () => { throw new Error('offline'); },
    async () => new Response('broken JSON'),
    async () => new Response('x'.repeat(100_000)),
    async () => new Response(null, { status: 503 }),
    () => new Promise(() => {}),
  ]) {
    assert.deepEqual(await fetchMarketNews(endpoint, { atMs: AT, fetchImpl, timeoutMs: 15 }), fallback);
  }
});
