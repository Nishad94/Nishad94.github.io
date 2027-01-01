// Unit tests for worker/insights-worker.js. Synthetic data only: fake Analytics Engine
// SQL API (mocked fetch or a SQLite emulator of the AE SQL subset), fake writeDataPoint and
// an in-memory SQLite-backed D1.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import worker from '../worker/insights-worker.js';
import { EVENT_SCHEMA, GAMES, LIMITS, PUBLIC_SCHEMA, REPORT_SCHEMA } from '../assets/insights-catalog.js';
import { RANGES, syntheticPublic, syntheticReport } from './insights-fixture.mjs';

const FOGSPLIT_FIRST = GAMES.fogsplit.funnel[0];

const ACCOUNT = '0123456789abcdef0123456789abcdef';
const READ_TOKEN = 'synthetic-read-token';
const OWNER_TOKEN = 'synthetic-owner-token';
const SID = '0123456789abcdef0123456789abcdef'.replace(/0/g, 'a');
const VID = 'fedcba9876543210fedcba9876543210';
const SITE = 'https://nishad.ai';
const PREVIEW = 'http://127.0.0.1:8000';
const BROWSER_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1';
const SQL_URL = `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/analytics_engine/sql`;
const DAY_MS = 86_400_000;
const REJECTED_SQL = [
  /\bWITH\b/i, /\buniq(?:Exact)?\s*\(/i, /\bquantile\s*\(/i, /\bmedian\s*\(/i, /\bmultiIf\s*\(/i, /\bCASE\b/i,
  /\bIN\s*\(\s*SELECT/i, /\byesterday\s*\(/i, /\bSELECT\s+DISTINCT\b/i, /\bJOIN\b/i, /\bUNION\b/i
];

// Module caches (public 5 min, reports 60 s, rate windows 60 s) never leak across tests:
// every test runs 15 minutes after the previous one and uses its own client IP.
let clock = Date.parse('2026-12-29T09:00:00.000Z');
let ipCounter = 0;
function useClock(t) {
  clock += 15 * 60_000;
  t.mock.timers.enable({ apis: ['Date'], now: clock });
  return clock;
}
const nextIp = () => `203.0.113.${++ipCounter}`;
const isoDay = ms => new Date(ms).toISOString().slice(0, 10);

function fakeEvents() {
  const points = [];
  return { points, writeDataPoint(point) { points.push(structuredClone(point)); } };
}

function fakeD1() {
  const db = new DatabaseSync(':memory:');
  const batches = [];
  const statement = (sql, params = []) => ({
    sql, params,
    bind: (...args) => statement(sql, args),
    async all() { return { success: true, results: db.prepare(sql).all(...params).map(row => ({ ...row })) }; },
    async first() { const row = db.prepare(sql).get(...params); return row ? { ...row } : null; },
    async run() { db.prepare(sql).run(...params); return { success: true }; }
  });
  return {
    db, batches,
    prepare: sql => statement(sql),
    async batch(list) {
      batches.push(list.map(({ sql, params }) => ({ sql, params })));
      db.exec('BEGIN');
      try {
        for (const { sql, params } of list) db.prepare(sql).run(...params);
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
      return list.map(() => ({ success: true }));
    }
  };
}

const makeEnv = extra => ({
  CF_ACCOUNT_ID: ACCOUNT, ANALYTICS_READ_TOKEN: READ_TOKEN, INSIGHTS_OWNER_TOKEN: OWNER_TOKEN,
  EVENTS: fakeEvents(), ROLLUPS: fakeD1(), ...extra
});

function withCf(request, country) {
  Object.defineProperty(request, 'cf', { value: country == null ? {} : { country } });
  return request;
}

function batch(ctx = {}, events = [{ n: 'page_view', sec: 'home' }], extra = {}) {
  return {
    v: EVENT_SCHEMA, sid: SID, vid: VID,
    ctx: { page: '/', device: 'phone', os: 'ios', inapp: 'none', source: 'direct', ref: '', new: true, owner: false, consent: 'default', ...ctx },
    events, ...extra
  };
}

function post(body, { origin = SITE, country = 'US', ip = nextIp(), ua = BROWSER_UA, query = '', headers = {}, method = 'POST' } = {}) {
  const init = { method, headers: { 'Content-Type': 'text/plain;charset=UTF-8', 'CF-Connecting-IP': ip, ...headers } };
  if (origin) init.headers.Origin = origin;
  if (ua) init.headers['User-Agent'] = ua;
  if (method === 'POST') init.body = typeof body === 'string' || body instanceof Uint8Array ? body : JSON.stringify(body);
  return withCf(new Request(`https://nishad-insights.example/v1/e${query}`, init), country);
}

function get(path, { origin = SITE, token = OWNER_TOKEN, ip = nextIp(), method = 'GET', authorization } = {}) {
  const headers = { 'CF-Connecting-IP': ip };
  if (origin) headers.Origin = origin;
  if (authorization !== undefined) headers.Authorization = authorization;
  else if (token) headers.Authorization = `Bearer ${token}`;
  return withCf(new Request(`https://nishad-insights.example${path}`, { method, headers }), 'US');
}

const ok = response => response.json();

// The build-generated published page list the Worker reads for reports (synthetic slugs only).
const PAGES_URL = 'https://nishad.ai/analytics-pages.json';
const PAGE_LIST = { '/': 'Home', '/blog/': 'Technical blog', '/blog/synthetic-post/': 'Synthetic post' };
// Each refresh adds a fresh cache-busting query, so the Pages edge cache never serves a stale list.
const isPageList = url => String(url).startsWith(`${PAGES_URL}?v=`);
const pageList = (url, list = PAGE_LIST) => isPageList(url) ? Response.json(list) : null;

// ---------- Analytics Engine SQL API mock ----------

const ROWS = {
  sessions: [{ n_visits: '10', n_pageviews: '14', n_seconds: 300, n_bounces: '4' }],
  visitors: [{ n_visitors: '8', n_identified: '6', n_new: '2' }],
  games: [
    { k1: 'fogsplit', n_starts: '5', n_sessions: '4', n_resumed: '1', n_played: '3', n_play: 360 },
    { k1: 'retired-game', n_starts: '9', n_sessions: '9', n_resumed: '0', n_played: '0', n_play: 0 }
  ],
  exits: [
    { k1: '/fogsplit/', k2: 'game', k3: 'fogsplit', k4: FOGSPLIT_FIRST, n_visits: '3' },
    { k1: '/', k2: 'home', k3: '', k4: '', n_visits: '5' }
  ],
  page: [
    { k1: '/', n_events: '9', n_visits: '7', n_seconds: 120 },
    { k1: '/blog/synthetic-post/', n_events: '3', n_visits: '2', n_seconds: 90 }
  ],
  section: [{ k1: 'home', n_events: '9', n_visits: '7', n_seconds: 100 }],
  source: [{ k1: 'direct', n_events: '20', n_visits: '6', n_seconds: 0 }, { k1: 'instagram', n_events: '9', n_visits: '4', n_seconds: 0 }],
  referrer: [{ k1: 'l.instagram.com', n_events: '9', n_visits: '4', n_seconds: 0 }],
  country: [{ k1: 'US', n_events: '20', n_visits: '6', n_seconds: 0 }, { k1: 'XX', n_events: '2', n_visits: '1', n_seconds: 0 }],
  device: [
    { k1: 'phone', k2: 'ios', n_events: '9', n_visits: '3', n_seconds: 0 },
    { k1: 'phone', k2: 'android', n_events: '6', n_visits: '2', n_seconds: 0 },
    { k1: 'phone', k2: 'other', n_events: '1', n_visits: '1', n_seconds: 0 },
    { k1: 'desktop', k2: 'windows', n_events: '9', n_visits: '4', n_seconds: 0 }
  ],
  inapp: [{ k1: 'none', n_events: '25', n_visits: '9', n_seconds: 0 }, { k1: 'instagram', n_events: '4', n_visits: '1', n_seconds: 0 }],
  ctaTerminal: [
    { k1: 'cta', k2: 'nav-blog', n_events: '4', n_visits: '3', n_seconds: 0 },
    { k1: 'terminal_cmd', k2: 'help', n_events: '2', n_visits: '1', n_seconds: 0 }
  ],
  mode: [
    { k1: 'fogsplit', k2: 'sf', n_events: '3', n_visits: '3', n_seconds: 0 },
    { k1: 'fogsplit', k2: 'pune', n_events: '2', n_visits: '2', n_seconds: 0 }
  ],
  milestone: [{ k1: 'fogsplit', k2: FOGSPLIT_FIRST, n_events: '5', n_visits: '4', n_seconds: 0 }],
  gameEnd: [
    { k1: 'fogsplit', k2: 'complete', k3: FOGSPLIT_FIRST, n_events: '2', n_visits: '2', n_seconds: 0 },
    { k1: 'fogsplit', k2: 'quit', k3: FOGSPLIT_FIRST, n_events: '1', n_visits: '1', n_seconds: 0 }
  ],
  readDepth: [
    { k1: '/blog/synthetic-post/', k2: '25', n_events: '2', n_visits: '2', n_seconds: 0 },
    { k1: '/blog/synthetic-post/', k2: '100', n_events: '1', n_visits: '1', n_seconds: 0 }
  ],
  abandoned: [{ k1: 'fogsplit', k2: 1, n_abandoned: '2', n_visits: '2' }],
  median: [{ k1: 'fogsplit', n_p50: 95.5 }],
  daily: day => [{ k_day: day, n_visitors: '8', n_visits: '10', n_pageviews: '14' }],
  publicDaily: (first, last) => [
    { k_day: first, n_visitors: '2', n_pageviews: '4' },
    { k_day: last, n_visitors: '5', n_pageviews: '9' }
  ],
  publicTotals: [{ n_visitors: '6', n_visits: '8', n_pageviews: '13' }]
};

const SIMPLE_KINDS = {
  blob2: 'page', blob3: 'section', blob12: 'source', blob13: 'referrer', blob14: 'country', 'blob9,blob10': 'device',
  blob11: 'inapp', 'blob1,blob4': 'ctaTerminal', 'blob4,blob5,blob8': 'gameEnd', 'blob2,blob5': 'readDepth'
};

function classify(sql) {
  if (sql.includes('quantileExactWeighted')) return 'median';
  if (sql.includes('AS n_bounces')) return 'sessions';
  if (sql.includes('AS n_identified')) return 'visitors';
  if (sql.includes('AS n_resumed')) return 'games';
  if (sql.includes('AS n_abandoned')) return 'abandoned';
  if (sql.includes('argMax(blob2')) return 'exits';
  if (sql.includes('AS n_visitors')) {
    if (!sql.includes('k_day')) return 'publicTotals';
    return sql.includes('AS n_visits') ? 'daily' : 'publicDaily';
  }
  const keys = [...sql.matchAll(/\b(blob\d+) AS k\d\b/g)].map(match => match[1]).join(',');
  if (keys === 'blob4,blob5') return sql.includes("blob1 = 'game_start'") ? 'mode' : 'milestone';
  if (SIMPLE_KINDS[keys]) return SIMPLE_KINDS[keys];
  throw new Error(`unclassified SQL: ${sql}`);
}

// days: the UTC days returned for per-day (k_day) aggregate queries.
function mockSql(t, { days = [], today = '', status = 200, data, rows = ROWS, empty = false, pages } = {}) {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (isPageList(url)) {
      if (typeof pages === 'function') return pages(url, init);
      if (pages instanceof Error) throw pages;
      return pages instanceof Response ? pages : pageList(url, pages);
    }
    const sql = String(init?.body);
    calls.push({ url: String(url), init, sql });
    if (status !== 200) return new Response(status >= 300 && status < 400 ? null : 'upstream error', {
      status, headers: status >= 300 && status < 400 ? { Location: 'https://example.invalid/' } : {}
    });
    if (data !== undefined) return Response.json(data);
    const kind = classify(sql);
    let result;
    if (empty) result = [];
    else if (kind === 'daily') result = rows.daily(today);
    else if (kind === 'publicDaily') result = rows.publicDaily(isoDay(Date.now() - 29 * DAY_MS), today);
    else if (sql.includes('AS k_day')) result = days.flatMap(day => rows[kind].map(row => ({ k_day: day, ...row })));
    else result = rows[kind];
    return Response.json({ meta: [], data: result, rows: result.length });
  });
  return calls;
}

function assertSqlCalls(calls) {
  assert.ok(calls.length > 0, 'expected Analytics Engine queries');
  for (const { url, init, sql } of calls) {
    assert.equal(url, SQL_URL);
    assert.equal(init.method, 'POST');
    assert.equal(init.redirect, 'manual');
    assert.equal(init.headers.Authorization, `Bearer ${READ_TOKEN}`);
    assert.equal(init.headers['Content-Type'], 'text/plain');
    assert.match(sql, /FORMAT JSON$/);
    assert.match(sql, /FROM nishad_site_events WHERE blob16 = 'v1' AND double5 = 0 AND /, 'owner events and other layouts are excluded');
    // Catalog ids are quoted literals (e.g. a 'case-solved' step) and are not SQL constructs.
    const code = sql.replace(/'(?:[^'\\]|\\.)*'/g, "''");
    for (const pattern of REJECTED_SQL) assert.doesNotMatch(code, pattern, `rejected construct in: ${sql}`);
    const { depth, ifDepth } = nesting(code);
    assert.ok(depth <= MAX_NESTING && ifDepth <= MAX_NESTING,
      `nesting ${depth} (if() ${ifDepth}) exceeds ${MAX_NESTING} in: ${sql.slice(0, 160)}`);
  }
}

// The live AE SQL parser rejects if() nested 10 deep ("Expected ), found: AS"), so generated SQL
// must stay shallow however long the catalog funnels grow. `code` has its literals blanked.
const MAX_NESTING = 8;
function nesting(code) {
  let depth = 0, max = 0, ifDepth = 0, maxIf = 0;
  const opened = [];
  for (let i = 0; i < code.length; i++) {
    if (code[i] === '(') {
      const isIf = /(?:^|[^\w])if\s*$/i.test(code.slice(Math.max(0, i - 8), i));
      opened.push(isIf);
      depth += 1;
      if (isIf) ifDepth += 1;
      max = Math.max(max, depth);
      maxIf = Math.max(maxIf, ifDepth);
    } else if (code[i] === ')') {
      if (opened.pop()) ifDepth -= 1;
      depth -= 1;
    }
  }
  assert.equal(depth, 0, 'balanced parentheses');
  return { depth: max, ifDepth: maxIf };
}

// Every object in `actual` has exactly the keys (and order) of the fixture object at the same path.
function keyShapes(value, path = '$', out = new Map()) {
  if (Array.isArray(value)) {
    for (const item of value) keyShapes(item, `${path}[]`, out);
  } else if (value && typeof value === 'object') {
    const keys = Object.keys(value);
    if (!out.has(path)) out.set(path, keys);
    else assert.deepEqual(keys, out.get(path), `inconsistent keys at ${path}`);
    for (const key of keys) keyShapes(value[key], `${path}.${key}`, out);
  }
  return out;
}
function assertShape(actual, fixture, allowedMissing = []) {
  const expected = keyShapes(fixture);
  const got = keyShapes(actual);
  for (const [path, keys] of got) {
    assert.ok(expected.has(path), `unexpected object at ${path}`);
    assert.deepEqual(keys, expected.get(path), `keys at ${path}`);
  }
  for (const path of expected.keys()) {
    if (!allowedMissing.includes(path)) assert.ok(got.has(path), `missing ${path}`);
  }
}

// ---------- POST /v1/e ----------

test('collector rejects missing and foreign origins and answers allowed preflights', async t => {
  useClock(t);
  const env = makeEnv();
  for (const origin of [null, 'https://evil.example', 'https://nishad.ai.evil.example', 'http://localhost:8000']) {
    const response = await worker.fetch(post(batch(), { origin }), env);
    assert.equal(response.status, 403, String(origin));
  }
  const preflight = await worker.fetch(post(null, { method: 'OPTIONS' }), env);
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), SITE);
  assert.match(preflight.headers.get('Access-Control-Allow-Methods'), /POST/);
  const foreignPreflight = await worker.fetch(post(null, { method: 'OPTIONS', origin: 'https://evil.example' }), env);
  assert.equal(foreignPreflight.status, 403);
  assert.equal((await worker.fetch(post(null, { method: 'GET' }), env)).status, 405);
  assert.equal(env.EVENTS.points.length, 0);
});

test('a five-event Night Shift batch uses five distinct write indexes for the same session', async t => {
  useClock(t);
  const env = makeEnv();
  const item = 'night-shift';
  const { page, modes, funnel } = GAMES[item];
  const events = [
    { n: 'game_start', item, detail: modes[0], r: false },
    { n: 'game_milestone', item, detail: funnel[0] },
    { n: 'game_milestone', item, detail: funnel[1] },
    { n: 'engage', sec: 'game', s: 30 },
    { n: 'game_heartbeat', item, s: 30 }
  ];
  const body = await ok(await worker.fetch(post(batch({ page }, events)), env));
  assert.equal(body.accepted, 5);
  const { points } = env.EVENTS;
  assert.equal(points.length, 5);
  assert.equal(new Set(points.map(point => point.indexes[0])).size, 5);
  for (const { indexes, blobs } of points) {
    assert.equal(indexes.length, 1);
    assert.match(indexes[0], /^[a-f0-9]{32}$/);
    assert.notEqual(indexes[0], SID);
    assert.notEqual(indexes[0], VID);
    assert.deepEqual(blobs.slice(5, 7), [SID, VID]);
  }
});

const withoutIndex = ({ indexes, ...fields }) => fields;

test('collector writes one data point per accepted event with the documented layout', async t => {
  useClock(t);
  const env = makeEnv();
  const events = [
    { n: 'page_view', sec: 'home' },
    { n: 'section_view', sec: 'story' },
    { n: 'engage', sec: 'home', s: 42 },
    { n: 'read_depth', d: 75 },
    { n: 'cta', item: 'nav-blog' },
    { n: 'terminal_cmd', item: 'help' },
    { n: 'game_start', item: 'fogsplit', detail: 'sf', r: true },
    { n: 'game_milestone', item: 'fogsplit', detail: FOGSPLIT_FIRST },
    { n: 'game_heartbeat', item: 'fogsplit', s: 30 },
    { n: 'game_end', item: 'fogsplit', detail: 'quit', last: FOGSPLIT_FIRST, s: 95 },
    { n: 'exit', sec: 'game', s: 120, d: 60, item: 'fogsplit', last: FOGSPLIT_FIRST },
    { n: 'not_an_event' }
  ];
  const response = await worker.fetch(post(batch({ source: 'github', ref: 'github.com' }, events)), env);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), SITE);
  assert.equal(response.headers.get('Vary'), 'Origin');
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.deepEqual(await ok(response), { ok: true, tier: 'default', accepted: 11, dropped: 1 });
  const ctx = ['phone', 'ios', 'none', 'github', 'github.com', 'US', 'default', 'v1'];
  const row = (name, sec, item, detail, last) => [name, '/', sec, item, detail, SID, VID, last, ...ctx];
  assert.deepEqual(env.EVENTS.points.map(withoutIndex), [
    { blobs: row('page_view', 'home', '', '', ''), doubles: [0, 0, 1, 1, 0, 0] },
    { blobs: row('section_view', 'story', '', '', ''), doubles: [0, 0, 1, 1, 0, 0] },
    { blobs: row('engage', 'home', '', '', ''), doubles: [42, 0, 1, 1, 0, 0] },
    { blobs: row('read_depth', '', '', '75', ''), doubles: [0, 75, 1, 1, 0, 0] },
    { blobs: row('cta', '', 'nav-blog', '', ''), doubles: [0, 0, 1, 1, 0, 0] },
    { blobs: row('terminal_cmd', '', 'help', '', ''), doubles: [0, 0, 1, 1, 0, 0] },
    { blobs: row('game_start', '', 'fogsplit', 'sf', ''), doubles: [0, 0, 1, 1, 0, 1] },
    { blobs: row('game_milestone', '', 'fogsplit', FOGSPLIT_FIRST, ''), doubles: [0, 0, 1, 1, 0, 0] },
    { blobs: row('game_heartbeat', '', 'fogsplit', '', ''), doubles: [30, 0, 1, 1, 0, 0] },
    { blobs: row('game_end', '', 'fogsplit', 'quit', FOGSPLIT_FIRST), doubles: [95, 0, 1, 1, 0, 0] },
    { blobs: row('exit', 'game', 'fogsplit', '', FOGSPLIT_FIRST), doubles: [120, 60, 1, 1, 0, 0] }
  ]);
  for (const point of env.EVENTS.points) {
    assert.equal(point.blobs.length, 16);
    assert.equal(point.doubles.length, 6);
  }
});

test('consent tier comes from request.cf.country and unknown countries require consent', async t => {
  useClock(t);
  const cases = [['US', 'default', 'US'], ['IN', 'default', 'IN'], ['DE', 'required', 'DE'], ['GB', 'required', 'GB'],
    ['CH', 'required', 'CH'], ['XX', 'required', 'XX'], ['T1', 'required', 'T1'], [null, 'required', 'XX'], ['us', 'required', 'XX']];
  for (const [country, tier, blob] of cases) {
    const env = makeEnv();
    const body = await ok(await worker.fetch(post(batch(), { country }), env));
    assert.equal(body.tier, tier, String(country));
    assert.equal(env.EVENTS.points[0].blobs[13], blob);
    assert.equal(env.EVENTS.points[0].blobs[14], tier);
  }
});

test('required tier drops the visitor id unless consent was granted', async t => {
  useClock(t);
  for (const consent of ['default', 'anon']) {
    const env = makeEnv();
    const body = await ok(await worker.fetch(post(batch({ consent, new: true }, [{ n: 'page_view', sec: 'home' }, { n: 'cta', item: 'nav-blog' }]), { country: 'DE' }), env));
    assert.equal(body.tier, 'required');
    const [point, second] = env.EVENTS.points;
    // The page sent an ID, so its session ID may already be joined to it: the batch gets a fresh one.
    assert.match(point.blobs[5], /^[a-f0-9]{32}$/);
    assert.notEqual(point.blobs[5], SID, consent);
    assert.equal(second.blobs[5], point.blobs[5], 'one replacement per batch');
    assert.notEqual(point.indexes[0], second.indexes[0]);
    assert.equal(point.blobs[6], '');
    assert.equal(point.doubles[2], 0, 'new visitor is 0 without an identifier');
    assert.equal(point.doubles[3], 0, 'identified is 0 without an identifier');
    assert.ok(!JSON.stringify(point).includes(VID));
  }
  const idFree = makeEnv();
  const { vid, ...withoutVid } = batch({ new: false });
  assert.equal(vid, VID);
  await worker.fetch(post(withoutVid, { country: 'DE' }), idFree);
  assert.deepEqual(idFree.EVENTS.points[0].blobs.slice(5, 7), [SID, ''], 'an ID-free batch keeps its page-local session ID');
  const granted = makeEnv();
  await worker.fetch(post(batch({ consent: 'granted', new: true }), { country: 'FR' }), granted);
  assert.deepEqual(granted.EVENTS.points[0].blobs.slice(5, 7), [SID, VID]);
  assert.deepEqual(granted.EVENTS.points[0].doubles.slice(2, 4), [1, 1]);
});

test('anon consent blanks the visitor id even in the default tier', async t => {
  useClock(t);
  const env = makeEnv();
  await worker.fetch(post(batch({ consent: 'anon', new: true }), { country: 'US' }), env);
  const [point] = env.EVENTS.points;
  assert.notEqual(point.blobs[5], SID, 'a dropped ID takes its session ID with it');
  assert.notEqual(point.indexes[0], point.blobs[5]);
  assert.equal(point.blobs[6], '');
  assert.deepEqual(point.doubles.slice(2, 4), [0, 0]);
  const noVid = makeEnv();
  const { vid, ...withoutVid } = batch();
  assert.equal(vid, VID);
  await worker.fetch(post(withoutVid), noVid);
  assert.deepEqual(noVid.EVENTS.points[0].blobs.slice(5, 7), [SID, '']);
  assert.deepEqual(noVid.EVENTS.points[0].doubles.slice(2, 4), [0, 0]);
});

test('the server is GPC/DNT agnostic: the client decides, the server applies the consent rule', async t => {
  useClock(t);
  const plain = makeEnv();
  const signalled = makeEnv();
  await worker.fetch(post(batch()), plain);
  await worker.fetch(post(batch(), { headers: { 'Sec-GPC': '1', DNT: '1' } }), signalled);
  assert.equal(signalled.EVENTS.points.length, 1);
  assert.notEqual(signalled.EVENTS.points[0].indexes[0], plain.EVENTS.points[0].indexes[0]);
  assert.deepEqual(signalled.EVENTS.points.map(withoutIndex), plain.EVENTS.points.map(withoutIndex));
});

test('country comes only from request.cf and the IP / user agent are never written', async t => {
  useClock(t);
  const ip = '198.51.100.77';
  const ua = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) SyntheticBrowser/123.4';
  const env = makeEnv();
  const body = await ok(await worker.fetch(post(batch(), { ip, ua, country: 'DE', headers: { 'CF-IPCountry': 'US' } }), env));
  assert.equal(body.tier, 'required');
  assert.equal(env.EVENTS.points[0].blobs[13], 'DE');
  const noCf = makeEnv();
  const noCfBody = await ok(await worker.fetch(post(batch(), { ip, ua, country: null, headers: { 'CF-IPCountry': 'US' } }), noCf));
  assert.equal(noCfBody.tier, 'required');
  assert.equal(noCf.EVENTS.points[0].blobs[13], 'XX');
  for (const point of [...env.EVENTS.points, ...noCf.EVENTS.points]) {
    const values = [...point.indexes, ...point.blobs].map(String);
    for (const value of values) {
      assert.ok(!value.includes(ip), 'IP must never be written');
      assert.ok(!value.includes('SyntheticBrowser') && !value.includes('Mozilla'), 'user agent must never be written');
    }
  }
});

test('owner events are written with double5 = 1', async t => {
  useClock(t);
  const env = makeEnv();
  const body = await ok(await worker.fetch(post(batch({ owner: true })), env));
  assert.equal(body.accepted, 1);
  assert.equal(env.EVENTS.points[0].doubles[4], 1);
});

test('?dry=1 validates and returns the tier without writing', async t => {
  useClock(t);
  const env = makeEnv();
  const events = [{ n: 'page_view', sec: 'home' }, { n: 'cta', item: 'not-a-cta' }];
  const response = await worker.fetch(post(batch({}, events), { query: '?dry=1', country: 'DE' }), env);
  assert.equal(response.status, 200);
  assert.deepEqual(await ok(response), { ok: true, tier: 'required', accepted: 1, dropped: 1, dry: true });
  const preview = await worker.fetch(post(batch(), { query: '?dry=1', origin: PREVIEW, ua: 'curl/8.0' }), env);
  assert.equal(preview.headers.get('Access-Control-Allow-Origin'), PREVIEW);
  assert.deepEqual(await ok(preview), { ok: true, tier: 'default', accepted: 1, dropped: 0, dry: true, bot: true });
  const forced = await worker.fetch(post(batch(), { origin: PREVIEW }), env);
  assert.deepEqual(await ok(forced), { ok: true, tier: 'default', accepted: 1, dropped: 0, dry: true }, 'the preview origin never writes');
  const unbound = await worker.fetch(post(batch(), { query: '?dry=1' }), makeEnv({ EVENTS: undefined }));
  assert.equal(unbound.status, 200);
  assert.equal(env.EVENTS.points.length, 0);
});

test('obvious bots are acknowledged without writing', async t => {
  useClock(t);
  const env = makeEnv();
  for (const ua of ['Googlebot/2.1 (+http://www.google.com/bot.html)', 'Mozilla/5.0 HeadlessChrome/120.0', 'python-requests/2.32', 'curl/8.4.0', '']) {
    const response = await worker.fetch(post(batch({}, [{ n: 'page_view', sec: 'home' }, { n: 'engage', sec: 'home', s: 3 }]), { ua }), env);
    assert.equal(response.status, 202, ua);
    assert.deepEqual(await ok(response), { ok: true, tier: 'default', accepted: 0, dropped: 2 });
  }
  assert.equal(env.EVENTS.points.length, 0);
});

test('collector rejects oversized, malformed and invalid bodies', async t => {
  useClock(t);
  const env = makeEnv();
  const large = await worker.fetch(post('x'.repeat(LIMITS.maxBodyBytes + 1)), env);
  assert.equal(large.status, 413);
  const huge = JSON.stringify(batch({}, [{ n: 'page_view', sec: 'home', pad: 'x'.repeat(LIMITS.maxBodyBytes) }]));
  assert.equal((await worker.fetch(post(huge), env)).status, 413);
  const json = await worker.fetch(post('{not json'), env);
  assert.equal(json.status, 400);
  assert.deepEqual(await ok(json), { error: 'invalid_json' });
  assert.equal((await worker.fetch(post(new Uint8Array([0x7b, 0xff, 0xfe, 0x7d])), env)).status, 400);
  const schema = await worker.fetch(post(batch({}, undefined, { v: 'other.v0' })), env);
  assert.equal(schema.status, 400);
  assert.deepEqual(await ok(schema), { error: 'unsupported_schema' });
  const context = await worker.fetch(post(batch({ page: '/private/' })), env);
  assert.equal(context.status, 400);
  assert.equal(env.EVENTS.points.length, 0);
  const unbound = await worker.fetch(post(batch()), makeEnv({ EVENTS: undefined }));
  assert.equal(unbound.status, 503);
});

test('collector rate limits each client IP in memory', async t => {
  useClock(t);
  const env = makeEnv();
  const ip = nextIp();
  for (let i = 0; i < 60; i++) {
    assert.equal((await worker.fetch(post(batch(), { ip, query: '?dry=1' }), env)).status, 200);
  }
  const limited = await worker.fetch(post(batch(), { ip, query: '?dry=1' }), env);
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get('Retry-After')) >= 1);
  assert.equal(limited.headers.get('Access-Control-Allow-Origin'), SITE);
  assert.equal((await worker.fetch(post(batch(), { query: '?dry=1' }), env)).status, 200, 'other IPs are unaffected');
  t.mock.timers.tick(61_000);
  assert.equal((await worker.fetch(post(batch(), { ip, query: '?dry=1' }), env)).status, 200, 'the window resets');
});

test('tier probe answers only the consent tier, from request.cf, without writing', async t => {
  useClock(t);
  const env = makeEnv();
  const probe = (country, origin = SITE, ip = nextIp(), method = 'GET') => {
    const headers = { 'CF-Connecting-IP': ip };
    if (origin) headers.Origin = origin;
    return worker.fetch(withCf(new Request('https://nishad-insights.example/v1/tier', { method, headers }), country), env);
  };
  const us = await probe('US');
  assert.equal(us.status, 200);
  assert.equal(us.headers.get('Access-Control-Allow-Origin'), SITE);
  assert.equal(us.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual(await ok(us), { tier: 'default' });
  assert.deepEqual(await ok(await probe('DE')), { tier: 'required' });
  assert.deepEqual(await ok(await probe('GB')), { tier: 'required' });
  assert.deepEqual(await ok(await probe(null)), { tier: 'required' }, 'unknown countries require consent');
  assert.equal((await probe('US', null)).status, 403);
  assert.equal((await probe('US', 'https://evil.example')).status, 403);
  assert.equal((await probe('US', SITE, nextIp(), 'POST')).status, 405);
  const ip = nextIp();
  for (let i = 0; i < 60; i++) assert.equal((await probe('US', SITE, ip)).status, 200);
  const limited = await probe('US', SITE, ip);
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get('Retry-After')) >= 1);
  assert.equal(env.EVENTS.points.length, 0);
});

test('unknown paths return 404 JSON', async t => {
  useClock(t);
  const response = await worker.fetch(get('/v1/unknown'), makeEnv());
  assert.equal(response.status, 404);
  assert.deepEqual(await ok(response), { error: 'not_found' });
});

// ---------- GET /v1/public ----------

test('public totals match the fixture shape, exclude owner events and are cached for 5 minutes', async t => {
  const now = useClock(t);
  const today = isoDay(now);
  const calls = mockSql(t, { today });
  const env = makeEnv();
  const response = await worker.fetch(get('/v1/public', { token: '' }), env);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'public, max-age=300');
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), SITE);
  const body = await ok(response);
  assertShape(body, syntheticPublic());
  assert.equal(body.schema, PUBLIC_SCHEMA);
  assert.equal(body.daily.length, 30);
  assert.equal(body.daily[0].day, isoDay(now - 29 * DAY_MS));
  assert.equal(body.daily[29].day, today);
  assert.deepEqual(body.daily[0], { day: isoDay(now - 29 * DAY_MS), pageviews: 4, visitors: 2 });
  assert.deepEqual(body.daily[15], { day: isoDay(now - 14 * DAY_MS), pageviews: 0, visitors: 0 });
  assert.deepEqual(body.today, { day: today, pageviews: 9, visitors: 5 });
  assert.deepEqual(body.last_30d, { pageviews: 13, visitors: 6, visits: 8 });
  assert.equal(calls.length, 2);
  assertSqlCalls(calls);
  assert.ok(calls.every(call => call.sql.includes(`timestamp >= toDateTime('${isoDay(now - 29 * DAY_MS)} 00:00:00')`)));

  const noOrigin = await worker.fetch(get('/v1/public', { origin: null, token: '' }), env);
  assert.equal(noOrigin.status, 200);
  assert.equal(noOrigin.headers.get('Access-Control-Allow-Origin'), null);
  assert.deepEqual(await ok(noOrigin), body);
  assert.equal(calls.length, 2, 'served from the in-memory cache');
  assert.equal((await worker.fetch(get('/v1/public', { origin: 'https://evil.example' }), env)).status, 403);

  t.mock.timers.tick(5 * 60_000);
  assert.equal((await worker.fetch(get('/v1/public'), env)).status, 200);
  assert.equal(calls.length, 4, 'refreshed after 5 minutes');
});

test('public totals fail closed with 503 and never invent counts', async t => {
  useClock(t);
  const failures = [
    { status: 500, error: 'query_failed' },
    { status: 302, error: 'query_failed' },
    { data: { data: [{ k_day: '2026-12-29', n_visitors: '-1', n_pageviews: '2' }] }, error: 'bad_response' },
    { data: { data: 'nope' }, error: 'bad_response' }
  ];
  for (const failure of failures) {
    const nested = t.mock.timers;
    nested.tick(6 * 60_000);
    mockSql(t, failure);
    const response = await worker.fetch(get('/v1/public'), makeEnv());
    assert.equal(response.status, 503);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.deepEqual(await ok(response), { error: failure.error });
  }
  t.mock.timers.tick(31_000);
  const missing = await worker.fetch(get('/v1/public'), makeEnv({ CF_ACCOUNT_ID: 'not-an-account' }));
  assert.equal(missing.status, 503);
  assert.deepEqual(await ok(missing), { error: 'not_configured' });
});

test('public totals are rate limited per client IP, including cached answers', async t => {
  const now = useClock(t);
  const calls = mockSql(t, { today: isoDay(now) });
  const env = makeEnv();
  const ip = nextIp();
  for (let i = 0; i < 60; i++) assert.equal((await worker.fetch(get('/v1/public', { ip, token: '' }), env)).status, 200);
  const limited = await worker.fetch(get('/v1/public', { ip, token: '' }), env);
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get('Retry-After')) >= 1);
  assert.equal(limited.headers.get('Access-Control-Allow-Origin'), SITE);
  assert.equal(calls.length, 2, 'one refresh served all 60 answers');
});

test('a public totals failure is answered from memory for 30 seconds', async t => {
  useClock(t);
  const calls = mockSql(t, { status: 500 });
  const env = makeEnv();
  assert.equal((await worker.fetch(get('/v1/public'), env)).status, 503);
  const queried = calls.length;
  assert.ok(queried > 0);
  const repeat = await worker.fetch(get('/v1/public'), env);
  assert.equal(repeat.status, 503);
  assert.deepEqual(await ok(repeat), { error: 'query_failed' });
  assert.equal(calls.length, queried, 'no new SQL query while the failure is fresh');
  t.mock.timers.tick(31_000);
  assert.equal((await worker.fetch(get('/v1/public'), env)).status, 503);
  assert.ok(calls.length > queried, 'retried after 30 seconds');
});

test('public totals are shared across isolates through caches.default', async t => {
  const now = useClock(t);
  const stored = new Map();
  const puts = [];
  globalThis.caches = {
    default: {
      async match(request) { const hit = stored.get(request.url); return hit ? hit.clone() : undefined; },
      async put(request, response) { puts.push({ url: request.url, cacheControl: response.headers.get('Cache-Control') }); stored.set(request.url, response.clone()); }
    }
  };
  t.after(() => { delete globalThis.caches; });
  const calls = mockSql(t, { today: isoDay(now) });
  const first = await worker.fetch(get('/v1/public', { token: '' }), makeEnv());
  assert.equal(first.status, 200);
  const body = await ok(first);
  assert.equal(calls.length, 2);
  assert.equal(puts.length, 1);
  assert.equal(puts[0].cacheControl, 'public, max-age=300');
  assert.equal(new URL(puts[0].url).pathname, '/v1/public');
  // Every layer serves a result only for what is left of its five minutes.
  t.mock.timers.tick(4 * 60_000);
  const memory = await worker.fetch(get('/v1/public', { token: '' }), makeEnv());
  assert.equal(memory.headers.get('Cache-Control'), 'public, max-age=60');
  assert.equal(calls.length, 2);
  // Another isolate stored a result a minute ago; this isolate's copy has expired.
  t.mock.timers.tick(60_000 + 1);
  const newer = { ...body, generated_at: new Date(Date.now() - 60_000).toISOString() };
  stored.set(puts[0].url, Response.json(newer, { headers: { 'Cache-Control': 'public, max-age=300' } }));
  const shared = await worker.fetch(get('/v1/public', { origin: 'http://127.0.0.1:8000', token: '' }), makeEnv());
  assert.equal(shared.status, 200);
  assert.equal(shared.headers.get('Access-Control-Allow-Origin'), 'http://127.0.0.1:8000', 'CORS is set per request, never cached');
  assert.equal(shared.headers.get('Cache-Control'), 'public, max-age=240', 'its age carries over');
  assert.deepEqual(await ok(shared), newer);
  assert.equal(calls.length, 2, 'no SQL query for a shared-cache hit');
  // Its five minutes are not renewed by being copied into memory.
  t.mock.timers.tick(4 * 60_000 + 1);
  assert.equal((await worker.fetch(get('/v1/public', { token: '' }), makeEnv())).status, 200);
  assert.equal(calls.length, 4);
});

// ---------- GET /v1/report ----------

test('report requires the owner bearer token', async t => {
  useClock(t);
  const calls = mockSql(t, {});
  const env = makeEnv();
  for (const options of [{ token: '' }, { token: 'wrong-token' }, { token: `${OWNER_TOKEN}x` }, { authorization: `Basic ${OWNER_TOKEN}` }]) {
    const response = await worker.fetch(get('/v1/report?range=7d', options), env);
    assert.equal(response.status, 401);
    assert.equal(response.headers.get('WWW-Authenticate'), 'Bearer');
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.deepEqual(await ok(response), { error: 'unauthorized' });
  }
  const unset = await worker.fetch(get('/v1/report'), makeEnv({ INSIGHTS_OWNER_TOKEN: undefined }));
  assert.equal(unset.status, 503);
  assert.deepEqual(await ok(unset), { error: 'not_configured' });
  const preflight = await worker.fetch(get('/v1/report', { method: 'OPTIONS', token: '' }), env);
  assert.equal(preflight.status, 204);
  assert.match(preflight.headers.get('Access-Control-Allow-Headers'), /Authorization/);
  assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), SITE);
  assert.equal((await worker.fetch(get('/v1/report', { origin: 'https://evil.example' }), env)).status, 403);
  assert.equal((await worker.fetch(get("/v1/report?range=7d'%20OR%201=1"), env)).status, 400);
  assert.equal(calls.length, 0);
});

test('live reports match the fixture shape for every live range and exclude owner events', async t => {
  const now = useClock(t);
  const today = isoDay(now);
  const calls = mockSql(t, { today });
  const env = makeEnv();
  for (const range of RANGES.filter(range => range !== 'all')) {
    const before = calls.length;
    const response = await worker.fetch(get(`/v1/report?range=${range}`), env);
    assert.equal(response.status, 200, range);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    const body = await ok(response);
    assertShape(body, syntheticReport(range), ['$.games[].features[]']);
    assert.equal(body.schema, REPORT_SCHEMA);
    assert.equal(body.range, range);
    assert.equal(body.source, 'live');
    assert.equal(body.visitors_are_daily, false);
    assert.equal(body.to, today);
    assert.equal(body.from, range === '1d' ? today : isoDay(now - Number.parseInt(range, 10) * DAY_MS));
    const sql = calls.slice(before).map(call => call.sql);
    assert.equal(sql.length, 19, 'stays well under the 50-subrequest limit');
    const window = range === '1d' ? `timestamp >= toDateTime('${today} 00:00:00')` : `timestamp >= NOW() - INTERVAL '${Number.parseInt(range, 10)}' DAY`;
    assert.ok(sql.every(query => query.includes(window)), range);
  }
  assertSqlCalls(calls);

  const body = await ok(await worker.fetch(get('/v1/report?range=7d'), env));
  assert.equal(calls.length, 76, 'a repeated range is served from the 60 s cache');
  assert.deepEqual(body.totals, {
    visitors: 8, visits: 10, pageviews: 14, engaged_seconds: 300, bounces: 4, bounce_rate: 0.4,
    new_visitors: 2, returning_visitors: 4, identified_visitors: 6, returning_rate: 0.6667
  });
  assert.deepEqual(body.all_time, { since: null, days: 0, visits: 0, pageviews: 0, visitor_days: 0 });
  assert.deepEqual(body.daily, [{ day: today, visitors: 8, visits: 10, pageviews: 14 }]);
  assert.deepEqual(body.pages[0], { page: '/', pageviews: 9, visits: 7, engaged_seconds: 120 });
  assert.deepEqual(body.phone_os, { ios: 3, android: 2, other: 1 });
  assert.deepEqual(body.ctas, [{ id: 'nav-blog', clicks: 4 }]);
  assert.deepEqual(body.terminal, [{ command: 'help', count: 2 }]);
  assert.deepEqual(body.blog, [{
    page: '/blog/synthetic-post/', reads: 3, readers: 2, engaged_seconds: 90, depth: { 25: 2, 50: 0, 75: 0, 100: 1 }
  }]);
  assert.deepEqual(body.exits, [
    { page: '/', section: 'home', item: '', last: '', sessions: 5 },
    { page: '/fogsplit/', section: 'game', item: 'fogsplit', last: FOGSPLIT_FIRST, sessions: 3 }
  ]);
  assert.deepEqual(body.games.map(game => game.game), Object.keys(GAMES), 'one entry per catalog game, unknown games ignored');
  assert.deepEqual(body.games[0], {
    game: 'fogsplit', starts: 5, sessions: 4, resumed: 1,
    modes: [{ mode: 'sf', starts: 3 }, { mode: 'pune', starts: 2 }],
    completions: 2, completion_rate: 0.4, median_seconds: 95.5, avg_seconds: 120, played_sessions: 3,
    funnel: GAMES.fogsplit.funnel.map(step => ({ step, sessions: step === FOGSPLIT_FIRST ? 4 : 0 })),
    features: [], quits: [{ last: FOGSPLIT_FIRST, count: 3 }],
    ends: [{ reason: 'quit', count: 3 }, { reason: 'complete', count: 2 }]
  }, 'abandoned plays count as quits at their last funnel step');
  const empty = syntheticReport('7d', { empty: true }).games;
  assert.deepEqual(body.games.slice(1), empty.slice(1));
  const text = JSON.stringify(body);
  assert.ok(!text.includes(SID) && !text.includes(VID), 'no identifiers in reports');
});

test('empty reports return the catalog games empty state for every range', async t => {
  const now = useClock(t);
  mockSql(t, { empty: true, today: isoDay(now) });
  const env = makeEnv();
  for (const range of RANGES) {
    const response = await worker.fetch(get(`/v1/report?range=${range}`), env);
    assert.equal(response.status, 200, range);
    const body = await ok(response);
    const fixture = syntheticReport(range, { empty: true });
    assertShape(body, fixture);
    const strip = ({ generated_at, from, to, ...rest }) => rest;
    assert.deepEqual(strip(body), strip(fixture), range);
    if (range === 'all') assert.equal(body.from, null);
  }
});

test('all-time report merges D1 rollups with a live per-day tail', async t => {
  const now = useClock(t);
  const today = isoDay(now);
  const yesterday = isoDay(now - DAY_MS);
  const rolled = [isoDay(now - 3 * DAY_MS), isoDay(now - 2 * DAY_MS)];
  const env = makeEnv();
  const { db } = env.ROLLUPS;
  db.exec(await readFile(new URL('../worker/insights.sql', import.meta.url), 'utf8'));
  const insertTotal = db.prepare('INSERT INTO daily_totals VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
  insertTotal.run(rolled[0], 3, 4, 5, 60, 1, 1, 2, 'synthetic');
  insertTotal.run(rolled[1], 2, 3, 4, 30, 1, 0, 2, 'synthetic');
  const insertDim = db.prepare('INSERT INTO daily_dims VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  insertDim.run(rolled[0], 'page', '/', '', '', 2, 2, 10);
  insertDim.run(rolled[1], 'game', 'sev1', '', '', 3, 2, 0);
  insertDim.run(rolled[1], 'game_end', 'sev1', 'complete', '', 1, 1, 0);
  // A day zeroed by a recompute and a stale row after the watermark are both ignored.
  insertTotal.run(isoDay(now - 5 * DAY_MS), 0, 0, 0, 0, 0, 0, 0, 'synthetic');
  insertDim.run(isoDay(now - 5 * DAY_MS), 'page', '/', '', '', 0, 0, 0);
  insertTotal.run(yesterday, 99, 99, 99, 99, 99, 99, 99, 'stale');
  insertDim.run(yesterday, 'page', '/stale/', '', '', 99, 99, 99);
  db.prepare("INSERT INTO rollup_meta VALUES ('complete_through', ?)").run(rolled[1]);
  const calls = mockSql(t, { days: [yesterday, today], today });
  const response = await worker.fetch(get('/v1/report?range=all'), env);
  assert.equal(response.status, 200);
  const body = await ok(response);
  assertShape(body, syntheticReport('all'), ['$.games[].features[]']);
  assert.equal(calls.length, 17, 'per-day aggregates only: no median for visitor-day totals');
  assertSqlCalls(calls);
  assert.ok(calls.every(call => call.sql.includes(`timestamp >= toDateTime('${yesterday} 00:00:00')`) && call.sql.includes('k_day')));
  assert.equal(body.source, 'rollup');
  assert.equal(body.visitors_are_daily, true);
  assert.equal(body.from, rolled[0]);
  assert.deepEqual(body.all_time, { since: rolled[0], days: 2, visits: 7, pageviews: 9, visitor_days: 5 });
  assert.deepEqual(body.daily, [
    { day: rolled[0], visitors: 3, visits: 4, pageviews: 5 },
    { day: rolled[1], visitors: 2, visits: 3, pageviews: 4 },
    { day: yesterday, visitors: 8, visits: 10, pageviews: 14 },
    { day: today, visitors: 8, visits: 10, pageviews: 14 }
  ]);
  assert.deepEqual(body.totals, {
    visitors: 21, visits: 27, pageviews: 37, engaged_seconds: 690, bounces: 10, bounce_rate: 0.3704,
    new_visitors: 5, returning_visitors: 11, identified_visitors: 16, returning_rate: 0.6875
  });
  assert.deepEqual(body.pages[0], { page: '/', pageviews: 20, visits: 16, engaged_seconds: 250 });
  assert.ok(!body.pages.some(row => row.page === '/stale/'), 'rows after the watermark come from the live tail');
  const sev1 = body.games.find(game => game.game === 'sev1');
  assert.equal(sev1.starts, 3);
  assert.equal(sev1.completions, 1);
  assert.equal(sev1.median_seconds, null);
  assert.equal(body.games[0].median_seconds, null);
  assert.equal(body.games[0].starts, 10);
});

test('reports show only published blog paths from the live page list, and new posts without a redeploy', async t => {
  useClock(t);
  const unpublished = '/blog/synthetic-unpublished/';
  const rows = {
    ...ROWS,
    page: [...ROWS.page, { k1: unpublished, n_events: '50', n_visits: '40', n_seconds: 10 }],
    readDepth: [...ROWS.readDepth, { k1: unpublished, k2: '100', n_events: '40', n_visits: '40', n_seconds: 0 }],
    exits: [...ROWS.exits, { k1: unpublished, k2: 'article', k3: '', k4: '', n_visits: '30' }]
  };
  const pageFetches = [];
  const report = async (range, pages) => {
    const calls = mockSql(t, { rows, today: isoDay(Date.now()), pages });
    const original = globalThis.fetch;
    t.mock.method(globalThis, 'fetch', async (url, init) => {
      if (isPageList(url)) pageFetches.push({ url: String(url), init });
      return original(url, init);
    });
    const body = await ok(await worker.fetch(get(`/v1/report?range=${range}`), makeEnv()));
    assertSqlCalls(calls);
    return body;
  };
  const shown = body => [...body.pages.map(row => row.page), ...body.blog.map(row => row.page), ...body.exits.map(row => row.page)];

  let body = await report('7d');
  assert.equal(body.pages_verified, true);
  assert.ok(!shown(body).includes(unpublished), 'an unpublished slug is stored but never shown');
  assert.deepEqual(body.blog.map(row => row.page), ['/blog/synthetic-post/']);
  assert.equal(pageFetches.length, 1);
  assert.equal(pageFetches[0].url, `${PAGES_URL}?v=${Math.floor(Date.now() / 1000)}`);
  assert.equal(pageFetches[0].init.redirect, 'manual');
  assert.equal(pageFetches[0].init.cache, 'no-store');
  assert.ok(pageFetches[0].init.signal instanceof AbortSignal, 'the fetch has a deadline');

  // The list is cached for five minutes; once Pages publishes the post, it is counted from its first event.
  t.mock.timers.tick(6 * 60_000);
  body = await report('30d', { ...PAGE_LIST, [unpublished]: 'Synthetic new post' });
  assert.equal(pageFetches.length, 2);
  assert.deepEqual(body.blog.map(row => [row.page, row.reads]), [[unpublished, 50], ['/blog/synthetic-post/', 3]]);
  assert.ok(body.exits.some(row => row.page === unpublished));
});

test('reports fall back to the blog path pattern, and say so, while the page list is unavailable', async t => {
  useClock(t);
  const failures = [
    new Error('network'), new Response('missing', { status: 404 }),
    new Response(null, { status: 301, headers: { Location: 'https://example.invalid/' } }),
    new Response('not json', { status: 200 }), Response.json(['/blog/synthetic-post/']),
    Response.json({ '/blog/synthetic-post/': 'No home or blog index' }),
    new Response('x'.repeat(300_000), { status: 200 })
  ];
  for (const pages of failures) {
    t.mock.timers.tick(2 * 60_000);
    mockSql(t, { today: isoDay(Date.now()), pages });
    const response = await worker.fetch(get('/v1/report?range=1d'), makeEnv());
    assert.equal(response.status, 200, 'the page list never breaks a report');
    const body = await ok(response);
    assert.equal(body.pages_verified, false);
    assert.deepEqual(body.blog.map(row => row.page), ['/blog/synthetic-post/']);
  }
});

test('the all-time report is marked partial when its live tail fills a row limit', async t => {
  const now = useClock(t);
  const today = isoDay(now);
  const full = Array.from({ length: 10_000 }, (_, i) => ({ k1: `r${i}.example`, n_events: '1', n_visits: '1', n_seconds: 0 }));
  mockSql(t, { days: [today], today, rows: { ...ROWS, referrer: full } });
  const body = await ok(await worker.fetch(get('/v1/report?range=all'), makeEnv()));
  assert.equal(body.partial, true);
  t.mock.timers.tick(2 * 60_000);
  mockSql(t, { days: [today], today });
  assert.equal((await ok(await worker.fetch(get('/v1/report?range=all'), makeEnv()))).partial, false);
});

test('report SQL failures return 503 without invented numbers', async t => {
  useClock(t);
  for (const [options, error] of [[{ status: 500 }, 'query_failed'], [{ status: 301 }, 'query_failed'],
    [{ data: { data: [{ n_visits: 'many' }] } }, 'bad_response'], [{ data: { errors: [] } }, 'bad_response']]) {
    t.mock.timers.tick(2 * 60_000);
    mockSql(t, options);
    const response = await worker.fetch(get('/v1/report?range=30d'), makeEnv());
    assert.equal(response.status, 503);
    assert.deepEqual(await ok(response), { error });
  }
  const unconfigured = await worker.fetch(get('/v1/report?range=30d'), makeEnv({ ANALYTICS_READ_TOKEN: '' }));
  assert.equal(unconfigured.status, 503);
  assert.deepEqual(await ok(unconfigured), { error: 'not_configured' });
});

// ---------- Daily cron ----------

const SCHEMA_FILE = new URL('../worker/insights.sql', import.meta.url);
const watermark = db => db.prepare("SELECT value FROM rollup_meta WHERE key = 'complete_through'").get()?.value ?? null;

test('cron recomputes four UTC days, zeroing then upserting, without deleting or copying ids', async t => {
  useClock(t);
  const scheduledTime = Date.parse('2026-12-29T00:30:00.000Z');
  const days = ['2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28'];
  const env = makeEnv();
  env.ROLLUPS.db.exec(await readFile(SCHEMA_FILE, 'utf8'));
  env.ROLLUPS.db.prepare("INSERT INTO rollup_meta VALUES ('complete_through', '2026-12-27')").run();
  const calls = mockSql(t, { days: [...days, '2026-12-29'] });
  await worker.scheduled({ scheduledTime, cron: '30 0 * * *' }, env);
  assert.equal(calls.length, 17);
  assertSqlCalls(calls);
  const window = "timestamp >= toDateTime('2026-12-25 00:00:00') AND timestamp < toDateTime('2026-12-29 00:00:00')";
  assert.ok(calls.every(call => call.sql.includes(window)));

  const { db, batches } = env.ROLLUPS;
  assert.equal(batches.length, 1, 'one D1 batch per run');
  const statements = batches[0];
  assert.ok(statements.every(({ sql }) => !/\bDELETE\b|\bDROP\b|\bTRUNCATE\b/i.test(sql)));
  const schemaFile = (await readFile(SCHEMA_FILE, 'utf8'))
    .replace(/--.*$/gm, '').split(';').map(sql => sql.replace(/\s+/g, ' ').trim()).filter(Boolean);
  assert.deepEqual(statements.slice(0, 3).map(({ sql }) => sql), schemaFile, 'the Worker creates the documented schema');
  assert.deepEqual(statements.slice(3, 5).map(({ sql, params }) => [sql.split(' SET ')[0], params]), [
    ['UPDATE daily_totals', ['2026-12-25', '2026-12-28']], ['UPDATE daily_dims', ['2026-12-25', '2026-12-28']]
  ], 'recomputed days are zeroed before the upserts');
  assert.ok(statements.slice(5, -1).every(({ sql }) => /^INSERT INTO daily_(totals|dims) .* ON CONFLICT\(.+\) DO UPDATE SET /.test(sql)));
  assert.match(statements.at(-1).sql, /^INSERT INTO rollup_meta .* DO UPDATE SET value = max\(value, excluded\.value\)$/);
  assert.equal(watermark(db), '2026-12-28');

  const totals = db.prepare('SELECT * FROM daily_totals ORDER BY day').all().map(row => ({ ...row }));
  assert.deepEqual(totals.map(row => row.day), days);
  assert.deepEqual({ ...totals[0], updated_at: undefined }, {
    day: '2026-12-25', visitors: 8, visits: 10, pageviews: 14, engaged_seconds: 300, bounces: 4,
    new_visitors: 2, identified_visitors: 6, updated_at: undefined
  });
  const dims = db.prepare('SELECT * FROM daily_dims ORDER BY day, dim, k1, k2, k3').all().map(row => ({ ...row }));
  assert.deepEqual([...new Set(dims.map(row => row.day))], days);
  const dimNames = new Set(dims.map(row => row.dim));
  for (const dim of ['page', 'section', 'source', 'referrer', 'country', 'device', 'inapp', 'cta', 'terminal', 'game',
    'game_resumed', 'game_mode', 'game_milestone', 'game_end', 'game_quit', 'game_play', 'exit', 'read_depth']) {
    assert.ok(dimNames.has(dim), dim);
  }
  assert.deepEqual(dims.find(row => row.day === '2026-12-28' && row.dim === 'game_play' && row.k1 === 'fogsplit'),
    { day: '2026-12-28', dim: 'game_play', k1: 'fogsplit', k2: '', k3: '', events: 0, visits: 3, seconds: 360 });
  assert.deepEqual(dims.find(row => row.day === '2026-12-28' && row.dim === 'exit' && row.k1 === '/fogsplit/'),
    { day: '2026-12-28', dim: 'exit', k1: '/fogsplit/', k2: 'game', k3: `fogsplit|${FOGSPLIT_FIRST}`, events: 0, visits: 3, seconds: 0 });
  assert.deepEqual(dims.filter(row => row.day === '2026-12-28' && /^game_(end|quit)$/.test(row.dim) && row.k2 !== 'complete')
    .map(({ dim, k2, events }) => [dim, k2, events]), [['game_end', 'quit', 3], ['game_quit', FOGSPLIT_FIRST, 3]],
    'one game_end quit plus two abandoned plays');
  const stored = JSON.stringify([totals, dims, statements.map(({ params }) => params)]);
  assert.doesNotMatch(stored, /[a-f0-9]{32}/, 'no session or visitor ids are copied into D1');

  // A later run recomputes the same days in place: a session's last exit moved from Home to Story
  // (delayed ingestion) and 2026-12-25 now has no data. Stale counters are zeroed, never deleted.
  const rerun = {
    ...ROWS, sessions: [{ n_visits: '12', n_pageviews: '15', n_seconds: 301, n_bounces: '5' }],
    exits: [ROWS.exits[0], { ...ROWS.exits[1], k2: 'story' }]
  };
  mockSql(t, { days: ['2026-12-26', '2026-12-27', '2026-12-28'], rows: rerun });
  await worker.scheduled({ scheduledTime: scheduledTime + 60_000 }, env);
  const after = db.prepare('SELECT day, visits, pageviews FROM daily_totals ORDER BY day').all().map(row => ({ ...row }));
  assert.deepEqual(after, [
    { day: '2026-12-25', visits: 0, pageviews: 0 }, { day: '2026-12-26', visits: 12, pageviews: 15 },
    { day: '2026-12-27', visits: 12, pageviews: 15 }, { day: '2026-12-28', visits: 12, pageviews: 15 }
  ]);
  assert.ok(db.prepare('SELECT COUNT(*) AS n FROM daily_dims').get().n >= dims.length, 'rows are never deleted');
  assert.equal(db.prepare("SELECT SUM(visits) AS n FROM daily_dims WHERE dim = 'exit' AND k2 = 'home'").get().n, 0);
  mockSql(t, { days: [], today: isoDay(Date.now()) });
  const all = await ok(await worker.fetch(get('/v1/report?range=all'), env));
  assert.deepEqual(all.exits.map(row => [row.section, row.sessions]), [['story', 15], ['game', 9]], 'the moved exit has no stale Home bucket');
  assert.equal(all.all_time.days, 3, 'zeroed days are not counted');
});

test('cron backfills a gap after an outage in two windows before advancing the watermark', async t => {
  useClock(t);
  const scheduledTime = Date.parse('2026-12-29T00:30:00.000Z');
  const env = makeEnv();
  const { db } = env.ROLLUPS;
  db.exec(await readFile(SCHEMA_FILE, 'utf8'));
  db.prepare("INSERT INTO rollup_meta VALUES ('complete_through', '2026-11-01')").run();
  let calls = mockSql(t, { days: ['2026-11-02', '2026-12-02', '2026-12-03'] });
  await worker.scheduled({ scheduledTime }, env);
  assert.equal(calls.length, 34, 'two 17-query windows stay within the 50-subrequest budget');
  const first = "timestamp >= toDateTime('2026-11-02 00:00:00') AND timestamp < toDateTime('2026-12-03 00:00:00')";
  const second = "timestamp >= toDateTime('2026-12-03 00:00:00') AND timestamp < toDateTime('2026-12-29 00:00:00')";
  assert.ok(calls.slice(0, 17).every(call => call.sql.includes(first)), 'resumes after the watermark, at most 31 days per window');
  assert.ok(calls.slice(17).every(call => call.sql.includes(second)), 'the second window continues after the first');
  assert.equal(env.ROLLUPS.batches.length, 2, 'one D1 batch per window');
  assert.equal(watermark(db), '2026-12-28');
  assert.deepEqual(db.prepare('SELECT day FROM daily_totals ORDER BY day').all().map(row => row.day),
    ['2026-11-02', '2026-12-02', '2026-12-03']);

  // The all-time report reads D1 through the watermark and a live tail after it.
  calls = mockSql(t, { days: [], today: isoDay(Date.now()) });
  await worker.fetch(get('/v1/report?range=all'), env);
  assert.ok(calls.every(call => call.sql.includes("timestamp >= toDateTime('2026-12-29 00:00:00')")));

  calls = mockSql(t, { days: [] });
  await worker.scheduled({ scheduledTime: scheduledTime + DAY_MS }, env);
  assert.equal(calls.length, 17, 'once caught up, one window recomputes the last four days');
  assert.ok(calls.every(call => call.sql.includes("timestamp >= toDateTime('2026-12-26 00:00:00') AND timestamp < toDateTime('2026-12-30 00:00:00')")));
  assert.equal(watermark(db), '2026-12-29');

  // A database without a watermark starts at the oldest retained day.
  const fresh = makeEnv();
  calls = mockSql(t, { days: [] });
  await worker.scheduled({ scheduledTime }, fresh);
  const floor = isoDay(scheduledTime - 89 * DAY_MS);
  assert.ok(calls.slice(0, 17).every(call => call.sql.includes(`timestamp >= toDateTime('${floor} 00:00:00')`)));
  assert.equal(watermark(fresh.ROLLUPS.db), isoDay(scheduledTime - 28 * DAY_MS));
});

// Emulates a referrer dimension with `volume(day)` distinct groups per day. Like the AE SQL API,
// per-day results are ordered by day and cut off at the 10,000-row limit.
async function volumeCron(t, volume, mark) {
  useClock(t);
  const env = makeEnv();
  const { db } = env.ROLLUPS;
  db.exec(await readFile(SCHEMA_FILE, 'utf8'));
  db.prepare("INSERT INTO rollup_meta VALUES ('complete_through', ?)").run(mark);
  const runs = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const sql = String(init.body);
    const [, from, until] = /timestamp >= toDateTime\('([\d-]+) 00:00:00'\) AND timestamp < toDateTime\('([\d-]+) 00:00:00'\)/.exec(sql);
    runs.at(-1).push(`${from}..${until}`);
    const kind = classify(sql);
    assert.match(sql, /ORDER BY k_day\b/, 'per-day results are ordered by day first');
    const days = [];
    for (let day = from; day < until; day = isoDay(Date.parse(day) + DAY_MS)) days.push(day);
    const rows = days.flatMap(day => kind === 'referrer'
      ? Array.from({ length: volume(day) }, (_, i) => ({ k_day: day, k1: `r${i}.example`, n_events: '1', n_visits: '1', n_seconds: 0 }))
      : ROWS[kind].map(row => ({ k_day: day, ...row }))).slice(0, 10_000);
    return Response.json({ meta: [], data: rows, rows: rows.length });
  });
  const referrers = () => Object.fromEntries(db.prepare("SELECT day, count(*) AS n FROM daily_dims WHERE dim = 'referrer' " +
    'AND visits > 0 GROUP BY day ORDER BY day').all().map(row => [row.day, row.n]));
  const run = scheduledTime => {
    runs.push([]);
    return worker.scheduled({ scheduledTime }, env);
  };
  const windows = index => runs[index].filter((window, i, all) => all.indexOf(window) === i);
  return { env, db, runs, run, windows, referrers };
}

test('cron drains a 30-day backlog that fits one day but not 31, without partial days', async t => {
  // 4,000 referrers a day: each 31-day window keeps its first two complete days.
  const { db, runs, run, windows, referrers } = await volumeCron(t, () => 4_000, '2026-11-28');
  let now = Date.parse('2026-12-29T00:30:00.000Z');
  for (let previous = watermark(db); ; now += DAY_MS) {
    await run(now);
    assert.ok(runs.at(-1).length <= 34, 'each run stays within the 50-subrequest budget');
    assert.ok(watermark(db) > previous, 'every run advances the watermark');
    previous = watermark(db);
    if (previous === isoDay(now - DAY_MS)) break;
    assert.ok(runs.length < 15, 'the backlog drains in a bounded number of runs');
  }
  assert.equal(runs.length, 10, 'four days a run against one new day a day');
  assert.deepEqual(windows(0), ['2026-11-29..2026-12-29', '2026-12-01..2026-12-29']);
  const stored = referrers();
  const expected = [];
  for (let day = '2026-11-29'; day < isoDay(now); day = isoDay(Date.parse(day) + DAY_MS)) expected.push(day);
  assert.deepEqual(Object.keys(stored), expected, 'every day from the old watermark through the last run is rolled up');
  assert.ok(Object.values(stored).every(n => n === 4_000), 'no partial days');
});

test('cron advances two days per run when one day nearly fills the row limit', async t => {
  const { db, runs, run, referrers } = await volumeCron(t, () => 9_999, '2026-11-28');
  await run(Date.parse('2026-12-29T00:30:00.000Z'));
  assert.equal(runs[0].length, 34);
  assert.equal(watermark(db), '2026-11-30');
  assert.deepEqual(referrers(), { '2026-11-29': 9_999, '2026-11-30': 9_999 });
});

test('cron fails loudly and keeps the watermark when one day alone fills the row limit', async t => {
  const { env, db, runs, run } = await volumeCron(t, () => 10_000, '2026-11-01');
  await assert.rejects(run(Date.parse('2026-12-29T00:30:00.000Z')), /2026-11-02 exceeded 10000 rows in one day; watermark 2026-11-01/);
  assert.equal(runs[0].length, 17, 'no retry that cannot make progress');
  assert.equal(env.ROLLUPS.batches.length, 0);
  assert.equal(watermark(db), '2026-11-01');
});

test('recomputing days behind the watermark never stalls it', async t => {
  // 6,000 referrers a day: the four-day recompute window keeps only its first day, then the second
  // window starts after the watermark.
  const { db, run, windows, referrers } = await volumeCron(t, () => 6_000, '2026-12-27');
  await run(Date.parse('2026-12-29T00:30:00.000Z'));
  assert.deepEqual(windows(0), ['2026-12-25..2026-12-29', '2026-12-28..2026-12-29']);
  assert.equal(watermark(db), '2026-12-28');
  assert.deepEqual(referrers(), { '2026-12-25': 6_000, '2026-12-28': 6_000 });
});

test('a recomputed day that alone fills the row limit keeps its earlier rollup and the watermark still advances', async t => {
  const { env, db, run, referrers } = await volumeCron(t, day => day === '2026-12-25' ? 10_000 : 10, '2026-12-27');
  db.prepare("INSERT INTO daily_dims VALUES ('2026-12-25', 'referrer', 'kept.example', '', '', 1, 1, 0)").run();
  await run(Date.parse('2026-12-29T00:30:00.000Z'));
  assert.equal(watermark(db), '2026-12-28');
  assert.deepEqual(referrers(), { '2026-12-25': 1, '2026-12-28': 10 });
  assert.equal(env.ROLLUPS.batches.length, 1, 'nothing is written for the full day');
});

// Generated SQL must not grow deeper with the catalog: run the reports and the cron against a copy of
// the Worker whose catalog has 40 synthetic funnel steps (10 per game).
test('report and rollup SQL stay within the parser nesting limit for a 40-step catalog', async t => {
  const now = useClock(t);
  const dir = await mkdtemp(join(tmpdir(), 'insights-catalog-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(join(dir, 'assets'));
  await mkdir(join(dir, 'worker'));
  const catalogUrl = new URL('../assets/insights-catalog.js', import.meta.url).href;
  await writeFile(join(dir, 'assets', 'insights-catalog.js'),
    `import { GAMES as REAL } from ${JSON.stringify(catalogUrl)};\n` +
    `export * from ${JSON.stringify(catalogUrl)};\n` +
    'export const GAMES = Object.freeze(Object.fromEntries(Object.entries(REAL).map(([id, spec]) => ' +
    '[id, Object.freeze({ ...spec, funnel: Object.freeze(Array.from({ length: 10 }, (_, i) => `step-${i + 1}`)) })])));\n');
  await writeFile(join(dir, 'worker', 'insights-worker.js'), await readFile(new URL('../worker/insights-worker.js', import.meta.url)));
  const { default: big } = await import(pathToFileURL(join(dir, 'worker', 'insights-worker.js')).href);
  const calls = mockSql(t, { today: isoDay(now) });
  const env = makeEnv();
  env.ROLLUPS.db.exec(await readFile(SCHEMA_FILE, 'utf8'));
  assert.equal((await big.fetch(get('/v1/report?range=30d'), env)).status, 200);
  await big.scheduled({ scheduledTime: now }, env);
  const abandoned = calls.filter(call => call.sql.includes('n_abandoned'));
  assert.equal(abandoned.length, 3, 'the live and the two per-day window abandoned queries');
  for (const { sql } of abandoned) assert.equal(sql.match(/if\(blob4 = '[\w-]+' AND blob8 = 'step-\d+', \d+, 0\)/g).length, 40);
  assertSqlCalls(calls);
});

test('cron fails loudly instead of writing when the SQL API fails', async t => {
  useClock(t);
  const env = makeEnv();
  mockSql(t, { status: 500 });
  await assert.rejects(worker.scheduled({ scheduledTime: Date.parse('2026-12-29T00:30:00.000Z') }, env));
  assert.equal(env.ROLLUPS.batches.length, 0);
});

// ---------- Report semantics on an Analytics Engine SQL emulator ----------

const stamp = ms => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');

// Runs the Worker's real queries in SQLite over the data points the real collector wrote. Only the
// AE SQL subset the Worker uses is emulated. Like ClickHouse, aggregates over no rows return 0.
function aeEmulator(t, written, interval = () => 1) {
  const db = new DatabaseSync(':memory:');
  const columns = [
    ...Array.from({ length: 20 }, (_, i) => `blob${i + 1} TEXT NOT NULL DEFAULT ''`),
    ...Array.from({ length: 20 }, (_, i) => `double${i + 1} REAL NOT NULL DEFAULT 0`)
  ];
  db.exec(`CREATE TABLE nishad_site_events (timestamp TEXT NOT NULL, _sample_interval INTEGER NOT NULL, index1 TEXT NOT NULL, ${columns.join(', ')})`);
  const blobs = Array.from({ length: 16 }, (_, i) => `blob${i + 1}`);
  const doubles = Array.from({ length: 6 }, (_, i) => `double${i + 1}`);
  const insert = db.prepare(`INSERT INTO nishad_site_events (timestamp, _sample_interval, index1, ${[...blobs, ...doubles].join(', ')}) ` +
    `VALUES (${Array(3 + blobs.length + doubles.length).fill('?').join(', ')})`);
  for (const { point, at } of written) {
    assert.equal(point.blobs.length, blobs.length);
    assert.equal(point.doubles.length, doubles.length);
    insert.run(stamp(at), interval(point), point.indexes[0], ...point.blobs, ...point.doubles);
  }
  db.function('toDateTime', value => value);
  db.function('formatDateTime', (value, format) => {
    assert.equal(format, '%Y-%m-%d');
    return value.slice(0, 10);
  });
  db.function('intDiv', (a, b) => Math.trunc(a / b));
  db.function('toUnixTimestamp', value => Date.parse(value.replace(' ', 'T') + 'Z') / 1000);
  db.aggregate('countIf', { start: 0, step: (n, condition) => n + (condition ? 1 : 0) });
  db.aggregate('sumIf', { start: 0, step: (n, value, condition) => n + (condition ? value : 0) });
  db.aggregate('argMax', {
    start: () => null,
    step: (best, value, key) => best === null || key > best.key ? { value, key } : best,
    result: best => best === null ? '' : best.value
  });
  // ClickHouse quantileExactWeighted: the first sorted value whose cumulative weight reaches ceil(level * total).
  db.aggregate('quantileExactWeighted', {
    start: () => ({ level: 0, pairs: [] }),
    step: (state, level, value, weight) => ({ level, pairs: [...state.pairs, [value, weight]] }),
    result: ({ level, pairs }) => {
      const sorted = pairs.sort((a, b) => a[0] - b[0]);
      const threshold = Math.ceil(level * sorted.reduce((sum, [, weight]) => sum + weight, 0));
      let total = 0;
      for (const [value, weight] of sorted) if ((total += weight) >= threshold) return value;
      return 0;
    }
  });
  const translate = sql => sql
    .replace(/ FORMAT JSON$/, '')
    .replace(/quantileExactWeighted\(([\d.]+)\)\(/g, 'quantileExactWeighted($1, ')
    .replace(/\bcount\(\)/g, 'count(*)')
    .replace(/\bif\(/g, 'iif(')
    .replace(/NOW\(\) - INTERVAL '(\d+)' DAY/g, (_, days) => `'${stamp(Date.now() - Number(days) * DAY_MS)}'`);
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const pages = pageList(url);
    if (pages) return pages;
    const sql = String(init?.body);
    calls.push({ url: String(url), init, sql });
    const data = db.prepare(translate(sql)).all()
      .map(row => Object.fromEntries(Object.entries(row).map(([key, value]) => [key, value === null ? 0 : value])));
    return Response.json({ meta: [], data, rows: data.length });
  });
  return calls;
}

test('report SQL reconciles visitors after Allow, counts identities once, rebuilds play time and counts abandoned plays', async t => {
  const now = useClock(t);
  const today = isoDay(now);
  const env = makeEnv();
  const written = [];
  env.EVENTS = { writeDataPoint(point) { written.push({ point: structuredClone(point), at: Date.now() }); } };
  const [SA, VA, SB1, SB2, VB, SC] = ['a', 'b', 'c', 'd', 'e', 'f'].map(hex => hex.repeat(32));
  const send = async (ids, ctx, events, country = 'US') => {
    t.mock.timers.tick(1_000);
    const response = await worker.fetch(post(batch(ctx, events, { vid: undefined, ...ids }), { country }), env);
    assert.equal(response.status, 200);
  };
  const game = { page: '/fogsplit/' };
  const start = { n: 'game_start', item: 'fogsplit', detail: 'sf', r: false };
  const beat = { n: 'game_heartbeat', item: 'fogsplit', s: 30 };
  const exit = { n: 'exit', sec: 'game', s: 60, d: 0, item: 'fogsplit', last: FOGSPLIT_FIRST };

  // A: consent-required visitor, ID-free page view, then Allow. Plays and completes.
  await send({ sid: SA }, { consent: 'default', new: false }, [{ n: 'page_view', sec: 'home' }], 'DE');
  await send({ sid: SA, vid: VA }, { consent: 'granted', new: true }, [{ n: 'section_view', sec: 'story' }], 'DE');
  await send({ sid: SA, vid: VA }, { ...game, consent: 'granted', new: true },
    [start, beat, { n: 'game_end', item: 'fogsplit', detail: 'complete', last: FOGSPLIT_FIRST, s: 10 }, exit], 'DE');
  // B: one returning visitor, two sessions. The game page is frozen and never restored (abandoned).
  await send({ sid: SB1, vid: VB }, { new: false }, [{ n: 'page_view', sec: 'home' }, { n: 'cta', item: 'nav-blog' }]);
  await send({ sid: SB1, vid: VB }, { ...game, new: false }, [start, beat]);
  await send({ sid: SB1, vid: VB }, { ...game, new: false }, [exit]);
  await send({ sid: SB2, vid: VB }, { new: false }, [{ n: 'page_view', sec: 'home' }]);
  // C: consent-required, no ID, sampled at interval 10; its play is still running (no exit yet).
  await send({ sid: SC }, { consent: 'default', new: false }, [{ n: 'page_view', sec: 'home' }], 'DE');
  await send({ sid: SC }, { ...game, consent: 'default', new: false }, [start, beat], 'DE');
  // The owner's own visit is stored but never counted.
  await send({ sid: SID, vid: VID }, { owner: true }, [{ n: 'page_view', sec: 'home' }, start]);

  // Plays left open count as quits only once the session timeout has passed.
  t.mock.timers.tick(31 * 60_000);
  const calls = aeEmulator(t, written, point => (point.blobs[5] === SC ? 10 : 1));
  const body = await ok(await worker.fetch(get('/v1/report?range=7d'), env));
  assertSqlCalls(calls);
  assert.deepEqual(body.totals, {
    visitors: 3, visits: 4, pageviews: 13, engaged_seconds: 0, bounces: 1, bounce_rate: 0.25,
    new_visitors: 1, returning_visitors: 1, identified_visitors: 2, returning_rate: 0.5
  }, 'A counts once across its ID-free and allowed rows; sampling never multiplies identities');
  assert.deepEqual(body.daily, [{ day: today, visitors: 3, visits: 4, pageviews: 13 }]);
  const fogsplit = body.games.find(row => row.game === 'fogsplit');
  assert.deepEqual({ ...fogsplit, modes: undefined, funnel: undefined, features: undefined }, {
    game: 'fogsplit', starts: 12, sessions: 3, resumed: 0, modes: undefined, completions: 1, completion_rate: 0.0833,
    median_seconds: 40, avg_seconds: 123.3, played_sessions: 3, funnel: undefined, features: undefined,
    quits: [{ last: FOGSPLIT_FIRST, count: 1 }], ends: [{ reason: 'complete', count: 1 }, { reason: 'quit', count: 1 }]
  }, 'play time is 40 + 30 + 10 x 30 s; only the frozen, never-restored play is a quit');
  assert.deepEqual(body.exits, [{ page: '/fogsplit/', section: 'game', item: 'fogsplit', last: FOGSPLIT_FIRST, sessions: 2 }]);

  const publicBody = await ok(await worker.fetch(get('/v1/public', { token: '' }), env));
  assert.deepEqual(publicBody.last_30d, { pageviews: 13, visitors: 3, visits: 4 });
  assert.deepEqual(publicBody.today, { day: today, pageviews: 13, visitors: 3 });

  // The cron writes the same reconciled day into D1; the all-time report reads it back.
  env.ROLLUPS.db.exec(await readFile(SCHEMA_FILE, 'utf8'));
  env.ROLLUPS.db.prepare("INSERT INTO rollup_meta VALUES ('complete_through', ?)").run(isoDay(now - DAY_MS));
  await worker.scheduled({ scheduledTime: now + DAY_MS }, env);
  assert.equal(watermark(env.ROLLUPS.db), today);
  const all = await ok(await worker.fetch(get('/v1/report?range=all'), env));
  assert.deepEqual({ ...all.totals, bounce_rate: undefined, returning_rate: undefined }, {
    ...body.totals, bounce_rate: undefined, returning_rate: undefined
  });
  assert.deepEqual(all.games.find(row => row.game === 'fogsplit').quits, [{ last: FOGSPLIT_FIRST, count: 1 }]);
  assert.ok(!JSON.stringify([all, body, publicBody]).match(/([a-f])\1{31}/), 'no identifiers in any output');
});

test('abandoned plays: same-batch exits count, running or resumed plays do not, the latest exit is the quit point', async t => {
  const now = useClock(t);
  const env = makeEnv();
  const written = [];
  env.EVENTS = { writeDataPoint(point) { written.push({ point: structuredClone(point), at: Date.now() }); } };
  const [first, furthest] = [GAMES.fogsplit.funnel[0], GAMES.fogsplit.funnel.at(-1)];
  const send = async (sid, events, page = '/fogsplit/') => {
    t.mock.timers.tick(1_000);
    assert.equal((await worker.fetch(post(batch({ page }, events, { sid, vid: undefined }), { country: 'DE' }), env)).status, 200);
  };
  const start = (item = 'fogsplit', r = false) => ({ n: 'game_start', item, detail: 'default', r });
  const exit = last => ({ n: 'exit', sec: 'game', s: 20, d: 0, item: 'fogsplit', last });
  const beat = { n: 'game_heartbeat', item: 'fogsplit', s: 30 };
  const end = (detail, last) => ({ n: 'game_end', item: 'fogsplit', detail, last, s: 40 });
  // 1: started and left within one batch: every row shares a timestamp.
  await send('1'.repeat(32), [{ n: 'page_view', sec: 'game' }, start(), exit(first)]);
  // 2: hidden, then frozen and never restored: the latest exit is its quit point.
  await send('2'.repeat(32), [start(), exit(first)]);
  await send('2'.repeat(32), [beat, exit(furthest)]);
  // 3: still running: no exit yet.
  await send('3'.repeat(32), [start(), beat]);
  // 7: hidden, then came back and kept playing (a heartbeat after the exit).
  await send('7'.repeat(32), [start(), exit(first)]);
  await send('7'.repeat(32), [beat]);
  // 4: completed, then left: not abandoned.
  await send('4'.repeat(32), [start(), end('complete', furthest), exit(furthest)]);
  // 8 -> 9: the tracker changed session mid-play (30 idle minutes): the old session's play ended as
  // a quit, and the new one resumed and completed. One quit, one completion, no abandoned play.
  await send('8'.repeat(32), [start(), { n: 'game_milestone', item: 'fogsplit', detail: first }, exit(first)]);
  await send('8'.repeat(32), [end('quit', first)]);
  await send('9'.repeat(32), [{ n: 'page_view', sec: 'game' }, start('fogsplit', true), beat, end('complete', furthest), exit(furthest)]);
  // a: a completed play, then a second play left open: one abandoned play, at the later exit's step.
  await send('a'.repeat(32), [start(), end('complete', furthest), exit(furthest)]);
  await send('a'.repeat(32), [start(), exit(first)]);
  // A sev1 play started before the window ends in it: more completions than starts in range.
  await send('5'.repeat(32), [start('sev1'), { n: 'game_end', item: 'sev1', detail: 'complete', last: '', s: 5 }], '/sev1/');
  await send('6'.repeat(32), [{ n: 'game_end', item: 'sev1', detail: 'complete', last: '', s: 5 }], '/sev1/');

  aeEmulator(t, written);
  const open = await ok(await worker.fetch(get('/v1/report?range=1d'), env));
  assert.deepEqual(open.games.find(row => row.game === 'fogsplit').quits, [{ last: first, count: 1 }],
    'within the session timeout only the explicit quit counts');
  t.mock.timers.tick(31 * 60_000);
  const body = await ok(await worker.fetch(get('/v1/report?range=7d'), env));
  const fogsplit = body.games.find(row => row.game === 'fogsplit');
  const byLast = rows => [...rows].sort((a, b) => a.last.localeCompare(b.last));
  const expected = first === furthest ? [{ last: first, count: 4 }] : [{ last: first, count: 3 }, { last: furthest, count: 1 }];
  assert.deepEqual(byLast(fogsplit.quits), byLast(expected));
  assert.deepEqual(fogsplit.ends, [{ reason: 'quit', count: 4 }, { reason: 'complete', count: 3 }]);
  assert.equal(fogsplit.starts, 9);
  assert.equal(fogsplit.resumed, 1);
  const sev1 = body.games.find(row => row.game === 'sev1');
  assert.equal(sev1.starts, 1);
  assert.equal(sev1.completions, 2);
  assert.equal(sev1.completion_rate, null, 'never a rate above 100%');
  assert.equal(isoDay(now), body.to);
});

test('published pages are restricted in SQL before the live LIMIT, keeping each session\'s last exit', async t => {
  useClock(t);
  const env = makeEnv();
  const written = [];
  env.EVENTS = { writeDataPoint(point) { written.push({ point: structuredClone(point), at: Date.now() }); } };
  let n = 0;
  const send = async (page, events) => {
    const sid = (++n).toString(16).padStart(32, 'c');
    const body = await ok(await worker.fetch(post(batch({ page }, events, { sid, vid: undefined })), env));
    assert.equal(body.accepted, events.length, JSON.stringify(body));
  };
  const read = [{ n: 'page_view', sec: 'article' }, { n: 'read_depth', d: 100 }, { n: 'exit', sec: 'article', s: 5, d: 100 }];
  // 201 unpublished (synthetic) slugs, each with more visits than the one published post.
  for (let i = 0; i < 201; i++) for (let visit = 0; visit < 2; visit++) await send(`/blog/synthetic-hidden-${i}/`, read);
  await send('/blog/synthetic-post/', read);
  // A session whose last exit is on a hidden page is not moved to its earlier, published exit.
  const sid = 'd'.repeat(32);
  await worker.fetch(post(batch({ page: '/blog/synthetic-post/' }, read, { sid, vid: undefined })), env);
  t.mock.timers.tick(1_000);
  await worker.fetch(post(batch({ page: '/blog/synthetic-hidden-0/' }, read, { sid, vid: undefined })), env);

  const calls = aeEmulator(t, written);
  const body = await ok(await worker.fetch(get('/v1/report?range=1d'), env));
  assert.equal(body.pages_verified, true);
  assert.deepEqual(body.pages.map(row => [row.page, row.visits]), [['/blog/synthetic-post/', 2]]);
  assert.deepEqual(body.blog.map(row => [row.page, row.readers, row.depth[100]]), [['/blog/synthetic-post/', 2, 2]]);
  assert.deepEqual(body.exits.map(row => [row.page, row.sessions]), [['/blog/synthetic-post/', 1]]);
  const paged = calls.filter(call => /blob2 IN \('\/'/.test(call.sql) || /WHERE k1 IN \('\/'/.test(call.sql));
  assert.equal(paged.length, 3, 'the page, read-depth and exit queries are restricted');
  assert.ok(paged.every(call => call.sql.includes("'/blog/synthetic-post/'") && !call.sql.includes('synthetic-hidden')));
});

test('a stalled page list fetch or body falls back to the pattern within the deadline', async t => {
  useClock(t);
  const stalls = [
    (url, init) => new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason))),
    () => new Response(new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode('{')); } }))
  ];
  for (const pages of stalls) {
    t.mock.timers.tick(2 * 60_000);
    const calls = mockSql(t, { today: isoDay(Date.now()), pages });
    const started = performance.now();
    const response = await worker.fetch(get('/v1/report?range=1d'), makeEnv());
    assert.ok(performance.now() - started < 5_000, 'the report does not wait on the stalled list');
    const body = await ok(response);
    assert.equal(response.status, 200);
    assert.equal(body.pages_verified, false);
    assert.deepEqual(body.blog.map(row => row.page), ['/blog/synthetic-post/']);
    assert.ok(calls.every(call => !call.sql.includes("blob2 IN ('/'")), 'no page restriction without a list');
  }
});

test('with a backlog near the row limit, successive daily runs catch up and stay caught up', async t => {
  // 9,999 referrers a day: each window completes one day. The recompute of the last four days must
  // not spend a window while more than one day is pending, or the watermark stays behind.
  const { db, runs, run } = await volumeCron(t, () => 9_999, '2026-12-22');
  let now = Date.parse('2026-12-29T00:30:00.000Z');
  for (let previous = watermark(db); watermark(db) !== isoDay(now - DAY_MS); now += DAY_MS) {
    await run(now);
    assert.ok(runs.at(-1).length <= 34);
    assert.ok(watermark(db) > previous, 'every run advances the watermark');
    previous = watermark(db);
    if (watermark(db) === isoDay(now - DAY_MS)) break;
    assert.ok(runs.length < 10, 'the backlog drains in a bounded number of runs');
  }
  assert.equal(runs.length, 5, 'two days a run against one new day a day');
  for (let day = 0; day < 3; day++) {
    now += DAY_MS;
    await run(now);
    assert.equal(watermark(db), isoDay(now - DAY_MS), 'caught up runs stay caught up');
  }
});
