// nishad-insights: first-party Insights collector and owner reports for nishad.ai.
//
//   POST /v1/e       nishad.events.v1 batches (text/plain JSON or sendBeacon) -> Analytics Engine
//   GET  /v1/tier    consent tier only, no write (asked before a new visitor ID is created)
//   GET  /v1/public  headline totals for the public Activity tab (5-minute shared cache)
//   GET  /v1/report  owner-only aggregates (Authorization: Bearer INSIGHTS_OWNER_TOKEN)
//   cron 30 0 * * *  per-day rollups into D1 (worker/insights.sql): the days after the complete_through
//                    watermark (at least the previous 4 UTC days) through yesterday, in up to two
//                    31-day windows per run; a window that fills a row limit keeps its complete leading days
//
// Analytics Engine layout (dataset nishad_site_events, one data point per accepted event).
// Report and rollup queries depend on it: append new columns, never repurpose existing ones.
//   index1  random per-row write key to avoid write-time sampling of bursts within a batch;
//           never used for reporting (older rows used vid or sid)
//   blob1   event name                     blob9   device
//   blob2   page path                      blob10  os family
//   blob3   section ('' when absent)       blob11  in-app browser
//   blob4   item: cta id, terminal command or game id
//   blob5   detail: milestone id, game_end reason, game mode or read depth ('25'..'100')
//   blob6   session id                     blob12  source
//   blob7   visitor id ('' when blanked)   blob13  referrer domain
//   blob8   last funnel step (game_end, exit)
//   blob14  country (request.cf.country when ISO-like or T1, otherwise XX)
//   blob15  consent tier ('default' or 'required')
//   blob16  layout version 'v1' (every query filters on it)
//   double1 seconds (engage, game_heartbeat, game_end, exit)
//   double2 depth (read_depth, exit)
//   double3 new visitor 0/1 (0 when the visitor id is blanked)
//   double4 identified 0/1 (visitor id kept)
//   double5 owner 0/1 (every report and public query filters double5 = 0)
//   double6 resumed 0/1 (game_start)
// IP addresses and user agents are never written, logged or stored; CF-Connecting-IP only
// keys the in-memory rate limit. Reports return aggregates only: no raw events, ids or sessions.
import {
  ALLOWED_ORIGINS, BLOG_POST_PATTERN, PREVIEW_ORIGIN, DEVICES, EVENTS, GAMES, GAME_END_REASONS, LIMITS, OS_FAMILIES,
  PAGES, PUBLIC_SCHEMA, READ_DEPTHS, REPORT_SCHEMA, consentTier, isFeature, validateBatch
} from '../assets/insights-catalog.js';

const DATASET = 'nishad_site_events';
const LAYOUT = 'v1';
const RANGE_DAYS = Object.freeze({ '1d': 1, '7d': 7, '30d': 30, '90d': 90, all: 0 });
const DAY_MS = 86_400_000;
const MAX_POINTS = 250;
const RATE_LIMIT = 60;
const RATE_WINDOW_MS = 60_000;
const RATE_TRACKED_MAX = 5_000;
const PUBLIC_TTL_MS = 300_000;
const PUBLIC_FAILURE_TTL_MS = 30_000;
const REPORT_TTL_MS = 60_000;
const LIST_CAP = 50;
const ROLLUP_DAYS = 4;
const BACKFILL_MAX_DAYS = 31;
// Each per-day window costs 17 Analytics Engine SQL subrequests; two fit in the Workers Free 50.
const ROLLUP_WINDOWS = 2;
// The build-generated list of published pages (drafts never ship), read at report time.
const SITE_PAGES_URL = 'https://nishad.ai/analytics-pages.json';
const SITE_PAGES_TTL_MS = 300_000;
const SITE_PAGES_FAILURE_TTL_MS = 60_000;
const SITE_PAGES_TIMEOUT_MS = 2_000;
const SITE_PAGES_MAX_BYTES = 262_144;
const SITE_PAGES_MAX_ENTRIES = 5_000;
const TAIL_MAX_DAYS = 90;
const RANGE_ROWS = 200;
const DAY_ROWS = 10_000;
const DIM_CHUNK = 400;
const BOT_UA = /(?<!cu)bot|crawl|spider|slurp|headless|lighthouse|facebookexternalhit|embedly|curl\/|wget|python-requests|python-urllib|go-http-client|node-fetch|axios|okhttp|libwww|httpclient|scrapy|phantomjs|selenium|puppeteer|pingdom|uptimerobot|ahrefs|semrush|bytespider/i;

// SQL literals only ever come from the catalog or this file, never from requests.
function sqlString(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_.-]*$/.test(value)) throw new Error('unsafe SQL literal');
  return `'${value}'`;
}
function fromCatalog(list, id) {
  if (!list.includes(id)) throw new Error(`insights catalog is missing ${id}`);
  return id;
}
const N = Object.freeze(Object.fromEntries([
  'page_view', 'section_view', 'engage', 'read_depth', 'cta', 'terminal_cmd',
  'game_start', 'game_milestone', 'game_heartbeat', 'game_end', 'exit'
].map(name => [name, fromCatalog(EVENTS, name)])));
const Q = Object.freeze(Object.fromEntries(Object.entries(N).map(([key, name]) => [key, sqlString(name)])));
const ACTIVE = [Q.section_view, Q.cta, Q.terminal_cmd, Q.game_start, Q.read_depth].join(', ');
const SECONDS_EVENTS = new Set([N.engage, N.game_heartbeat, N.game_end, N.exit]);
const DEPTH_EVENTS = new Set([N.read_depth, N.exit]);
const COMPLETE = fromCatalog(GAME_END_REASONS, 'complete');
const QUIT = fromCatalog(GAME_END_REASONS, 'quit');
const QUIT_REASONS = new Set(['quit', 'fail'].map(reason => fromCatalog(GAME_END_REASONS, reason)));
const PHONE = fromCatalog(DEVICES, 'phone');
const IOS = fromCatalog(OS_FAMILIES, 'ios');
const ANDROID = fromCatalog(OS_FAMILIES, 'android');

class HttpError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

function respond(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8', 'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store', ...headers
    }
  });
}

function preflight(headers, methods, allowHeaders) {
  return new Response(null, {
    status: 204,
    headers: {
      ...headers, 'Access-Control-Allow-Methods': methods, 'Access-Control-Max-Age': '600',
      ...(allowHeaders ? { 'Access-Control-Allow-Headers': allowHeaders } : {}),
      'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'
    }
  });
}

const cors = origin => origin ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : { Vary: 'Origin' };
const failure = (error, headers) => error instanceof HttpError
  ? respond({ error: error.code }, error.status, headers)
  : respond({ error: 'unavailable' }, 503, headers);

const buckets = new Map();
function rateLimited(scope, ip, now) {
  if (buckets.size > RATE_TRACKED_MAX) buckets.clear();
  const key = scope + (ip || '');
  const bucket = buckets.get(key);
  if (!bucket || now - bucket.start >= RATE_WINDOW_MS) {
    buckets.set(key, { start: now, count: 1 });
    return 0;
  }
  bucket.count += 1;
  return bucket.count > RATE_LIMIT ? Math.max(1, Math.ceil((bucket.start + RATE_WINDOW_MS - now) / 1000)) : 0;
}

async function readBody(request, max, signal) {
  const declared = Number(request.headers.get('Content-Length'));
  if (Number.isFinite(declared) && declared > max) throw new HttpError(413, 'body_too_large');
  if (!request.body) return '';
  const reader = request.body.getReader();
  // An aborted signal (e.g. a deadline) cancels a stalled body instead of waiting on it.
  const aborted = signal && new Promise((_, reject) => {
    const stop = () => {
      reader.cancel().catch(() => {});
      reject(new HttpError(504, 'body_timeout'));
    };
    if (signal.aborted) stop();
    else signal.addEventListener('abort', stop, { once: true });
  });
  aborted?.catch(() => {});
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await (aborted ? Promise.race([reader.read(), aborted]) : reader.read());
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      reader.cancel().catch(() => {});
      throw new HttpError(413, 'body_too_large');
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new HttpError(400, 'invalid_json');
  }
}

const randomHex = bytes => [...crypto.getRandomValues(new Uint8Array(bytes))]
  .map(byte => byte.toString(16).padStart(2, '0')).join('');

function dataPoint(event, batch, keepVid, tier, country, sid) {
  const { ctx } = batch;
  const vid = keepVid ? batch.vid : '';
  return {
    indexes: [randomHex(16)],
    blobs: [
      event.n, ctx.page, event.sec || '', event.item || '',
      event.n === N.read_depth ? String(event.d) : event.detail || '',
      sid, vid, event.last || '', ctx.device, ctx.os, ctx.inapp, ctx.source, ctx.ref, country, tier, LAYOUT
    ],
    doubles: [
      SECONDS_EVENTS.has(event.n) ? event.s || 0 : 0,
      DEPTH_EVENTS.has(event.n) ? event.d || 0 : 0,
      keepVid && ctx.new ? 1 : 0,
      keepVid ? 1 : 0,
      ctx.owner ? 1 : 0,
      event.n === N.game_start && event.r ? 1 : 0
    ]
  };
}

async function collect(request, env, url) {
  const origin = request.headers.get('Origin');
  if (!ALLOWED_ORIGINS.includes(origin)) return respond({ error: 'forbidden_origin' }, 403);
  const headers = cors(origin);
  if (request.method === 'OPTIONS') return preflight(headers, 'POST, OPTIONS', 'Content-Type');
  if (request.method !== 'POST') return respond({ error: 'method_not_allowed' }, 405, { ...headers, Allow: 'POST, OPTIONS' });
  const retry = rateLimited('e:', request.headers.get('CF-Connecting-IP'), Date.now());
  if (retry) return respond({ error: 'rate_limited' }, 429, { ...headers, 'Retry-After': String(retry) });
  let body;
  try {
    const text = await readBody(request, LIMITS.maxBodyBytes);
    try {
      body = JSON.parse(text);
    } catch {
      throw new HttpError(400, 'invalid_json');
    }
  } catch (error) {
    return failure(error, headers);
  }
  const batch = validateBatch(body);
  if (!batch.ok) return respond({ error: batch.error }, 400, headers);
  const tier = consentTier(request.cf?.country);
  const agent = request.headers.get('User-Agent') || '';
  const bot = !agent || BOT_UA.test(agent);
  // The local preview origin is always a dry run, so loopback testing never writes data.
  if (url.searchParams.get('dry') === '1' || origin === PREVIEW_ORIGIN) {
    return respond({
      ok: true, tier, accepted: batch.events.length, dropped: batch.dropped, dry: true, ...(bot ? { bot: true } : {})
    }, 200, headers);
  }
  if (bot) return respond({ ok: true, tier, accepted: 0, dropped: body.events.length }, 202, headers);
  if (!env.EVENTS || typeof env.EVENTS.writeDataPoint !== 'function') return respond({ error: 'not_configured' }, 503, headers);
  // Consent-required visitors keep no identifier unless they allowed it; 'anon' never keeps one.
  const keepVid = Boolean(batch.vid) &&
    ((tier === 'default' && batch.ctx.consent !== 'anon') || batch.ctx.consent === 'granted');
  // A batch whose visitor ID is dropped here came from a page that believed it could identify the
  // visitor (e.g. its consent tier changed mid-visit), so its session ID may already be joined to
  // that ID in earlier rows. It is written under a fresh, unlinked session ID instead.
  const sid = batch.vid && !keepVid ? randomHex(16) : batch.sid;
  const rawCountry = request.cf?.country;
  const country = typeof rawCountry === 'string' && /^(?:[A-Z]{2}|T1)$/.test(rawCountry) ? rawCountry : 'XX';
  const events = batch.events.slice(0, MAX_POINTS);
  try {
    for (const event of events) env.EVENTS.writeDataPoint(dataPoint(event, batch, keepVid, tier, country, sid));
  } catch {
    return respond({ error: 'write_failed' }, 503, headers);
  }
  return respond({
    ok: true, tier, accepted: events.length, dropped: batch.dropped + batch.events.length - events.length
  }, 200, headers);
}

// ---------- Analytics Engine SQL ----------

const sqlConfigured = env => typeof env.CF_ACCOUNT_ID === 'string' && /^[a-f0-9]{32}$/i.test(env.CF_ACCOUNT_ID) &&
  typeof env.ANALYTICS_READ_TOKEN === 'string' && env.ANALYTICS_READ_TOKEN.length > 0;
const rollupsConfigured = env => Boolean(env.ROLLUPS && typeof env.ROLLUPS.prepare === 'function');

async function runSql(env, query) {
  let response;
  try {
    response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${env.CF_ACCOUNT_ID}/analytics_engine/sql`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.ANALYTICS_READ_TOKEN}`, 'Content-Type': 'text/plain' },
      body: query,
      redirect: 'manual'
    });
  } catch {
    throw new HttpError(503, 'query_failed');
  }
  if (response.status !== 200) {
    response.body?.cancel().catch(() => {});
    throw new HttpError(503, 'query_failed');
  }
  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new HttpError(503, 'bad_response');
  }
  if (!payload || !Array.isArray(payload.data) ||
      payload.data.some(row => !row || typeof row !== 'object' || Array.isArray(row))) {
    throw new HttpError(503, 'bad_response');
  }
  return payload.data;
}

const bad = () => new HttpError(503, 'bad_response');
function num(value) {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
  if (!Number.isFinite(n) || n < 0) throw bad();
  return n;
}
const int = value => Math.round(num(value));
function text(value) {
  if (typeof value !== 'string' || value.length > 200) throw bad();
  return value;
}
function dayOf(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw bad();
  return value;
}
const round = (value, places) => Math.round(value * 10 ** places) / 10 ** places;
const ratio = (part, whole) => whole > 0 ? round(part / whole, 4) : null;
const isoDay = ms => new Date(ms).toISOString().slice(0, 10);
function dayStart(day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error('invalid day');
  return `toDateTime('${day} 00:00:00')`;
}

const DAY = "formatDateTime(timestamp, '%Y-%m-%d')";
const SI = '_sample_interval';
const where = (win, filter) => `WHERE blob16 = '${LAYOUT}' AND double5 = 0 AND ${win}${filter ? ` AND ${filter}` : ''}`;
const rowLimit = byDay => byDay ? DAY_ROWS : RANGE_ROWS;
// Per-day results are ordered by day first, so a result cut off by its row limit still holds every
// group of each day before its last one (see aggregate's partialFrom).
const order = (byDay, ranking) => `ORDER BY ${byDay ? 'k_day, ' : ''}${ranking}`;
const VISITS = 'count(DISTINCT blob6) AS n_visits';
const BASIC = [`sum(${SI}) AS n_events`, VISITS, '0 AS n_seconds'];
const ENGAGED = `sumIf(${SI} * double1, blob1 = ${Q.engage}) AS n_seconds`;

// Each simple query groups by up to three blobs and returns n_events, n_visits, n_seconds.
const SIMPLE = [
  { keys: ['blob2'], paged: true, metrics: [`sumIf(${SI}, blob1 = ${Q.page_view}) AS n_events`, VISITS, ENGAGED], map: (k, emit) => emit('page', k.k1) },
  {
    keys: ['blob3'], filter: "blob3 != ''", map: (k, emit) => emit('section', k.k1),
    metrics: [`sumIf(${SI}, blob1 IN (${Q.page_view}, ${Q.section_view})) AS n_events`, VISITS, ENGAGED]
  },
  { keys: ['blob12'], metrics: BASIC, map: (k, emit) => emit('source', k.k1) },
  { keys: ['blob13'], filter: "blob13 != ''", metrics: BASIC, map: (k, emit) => emit('referrer', k.k1) },
  { keys: ['blob14'], metrics: BASIC, map: (k, emit) => emit('country', k.k1) },
  { keys: ['blob9', 'blob10'], metrics: BASIC, map: (k, emit) => emit('device', k.k1, k.k2) },
  { keys: ['blob11'], metrics: BASIC, map: (k, emit) => emit('inapp', k.k1) },
  {
    keys: ['blob1', 'blob4'], filter: `blob1 IN (${Q.cta}, ${Q.terminal_cmd})`, metrics: BASIC,
    map: (k, emit) => emit(k.k1 === N.cta ? 'cta' : 'terminal', k.k2)
  },
  { keys: ['blob4', 'blob5'], filter: `blob1 = ${Q.game_start}`, metrics: BASIC, map: (k, emit) => emit('game_mode', k.k1, k.k2) },
  { keys: ['blob4', 'blob5'], filter: `blob1 = ${Q.game_milestone}`, metrics: BASIC, map: (k, emit) => emit('game_milestone', k.k1, k.k2) },
  {
    keys: ['blob4', 'blob5', 'blob8'], filter: `blob1 = ${Q.game_end}`, metrics: BASIC,
    map: (k, emit) => {
      emit('game_end', k.k1, k.k2);
      if (QUIT_REASONS.has(k.k2)) emit('game_quit', k.k1, k.k3);
    }
  },
  { keys: ['blob2', 'blob5'], paged: true, filter: `blob1 = ${Q.read_depth}`, metrics: BASIC, map: (k, emit) => emit('read_depth', k.k1, k.k2) }
];

// `shown`: an optional SQL list of the pages a live report may show (see shownPagesSql). It restricts
// page-keyed queries before their LIMIT, so hidden paths cannot crowd shown ones out of the result.
const pageFilter = (spec, shown) => [spec.filter, spec.paged && shown ? `blob2 IN (${shown})` : ''].filter(Boolean).join(' AND ');

function simpleSql(win, byDay, spec, shown = null) {
  const select = spec.keys.map((key, i) => `${key} AS k${i + 1}`);
  const group = spec.keys.map((_, i) => `k${i + 1}`);
  if (byDay) {
    select.unshift(`${DAY} AS k_day`);
    group.unshift('k_day');
  }
  return `SELECT ${[...select, ...spec.metrics].join(', ')} FROM ${DATASET} ${where(win, pageFilter(spec, shown))} ` +
    `GROUP BY ${group.join(', ')} ${order(byDay, 'n_visits DESC, n_events DESC')} LIMIT ${rowLimit(byDay)} FORMAT JSON`;
}

const dayParts = byDay => byDay ? [`${DAY} AS k_day, `, 'k_day, '] : ['', ''];
const perDay = byDay => byDay ? ' GROUP BY k_day ORDER BY k_day' : '';

// Identities are counted, never weighted: a session or visitor observed on a row with
// _sample_interval 10 is still one. Event counts and seconds stay weighted.
// A session's visitor key is the permitted visitor ID if any of its rows carried one (e.g. after
// Allow, when earlier rows had no visitor ID), otherwise the session ID.
const VISITOR_KEY = 'argMax(if(double4 > 0, blob7, blob6), double4)';
const PAGEVIEWS = `sumIf(${SI}, blob1 = ${Q.page_view})`;

// Bounce: at most one page_view and no section_view, cta, terminal_cmd, game_start or read_depth.
function sessionsSql(win, byDay) {
  const [d, g] = dayParts(byDay);
  return `SELECT ${g}count() AS n_visits, sum(pv) AS n_pageviews, sum(eng) AS n_seconds, ` +
    `countIf(pvc <= 1 AND act = 0) AS n_bounces FROM (SELECT ${d}blob6 AS sid, ${PAGEVIEWS} AS pv, ` +
    `countIf(blob1 = ${Q.page_view}) AS pvc, sumIf(${SI} * double1, blob1 = ${Q.engage}) AS eng, ` +
    `countIf(blob1 IN (${ACTIVE})) AS act FROM ${DATASET} ${where(win)} GROUP BY ${g}sid)${perDay(byDay)} ` +
    `LIMIT ${rowLimit(byDay)} FORMAT JSON`;
}

// Identified and new visitors: distinct non-empty visitor IDs (the '' of ID-free sessions is subtracted).
function visitorsSql(win, byDay) {
  const [d, g] = dayParts(byDay);
  return `SELECT ${g}count(DISTINCT vk) AS n_visitors, count(DISTINCT ivk) - max(if(ivk = '', 1, 0)) AS n_identified, ` +
    `count(DISTINCT nvk) - max(if(nvk = '', 1, 0)) AS n_new FROM (SELECT ${d}blob6 AS sid, ${VISITOR_KEY} AS vk, ` +
    `argMax(blob7, double4) AS ivk, argMax(if(double3 > 0, blob7, ''), double3) AS nvk FROM ${DATASET} ${where(win)} ` +
    `GROUP BY ${g}sid)${perDay(byDay)} LIMIT ${rowLimit(byDay)} FORMAT JSON`;
}

// Play time is reconstructed per session from weighted heartbeat/end seconds.
function gamesSql(win, byDay) {
  const [d, g] = dayParts(byDay);
  return `SELECT ${g}k1, sum(stw) AS n_starts, countIf(st > 0) AS n_sessions, sum(res) AS n_resumed, ` +
    `countIf(play > 0) AS n_played, sum(play) AS n_play FROM (SELECT ${d}blob4 AS k1, blob6 AS sid, ` +
    `countIf(blob1 = ${Q.game_start}) AS st, sumIf(${SI}, blob1 = ${Q.game_start}) AS stw, ` +
    `sumIf(${SI}, blob1 = ${Q.game_start} AND double6 = 1) AS res, sumIf(${SI} * double1, blob1 != ${Q.game_start}) AS play ` +
    `FROM ${DATASET} ${where(win, `blob1 IN (${Q.game_start}, ${Q.game_heartbeat}, ${Q.game_end})`)} ` +
    `GROUP BY ${g}k1, sid) GROUP BY ${g}k1 ${order(byDay, 'n_starts DESC')} LIMIT ${rowLimit(byDay)} FORMAT JSON`;
}

// 1-based catalog funnel position of an exit's last step (0 = before the first step). AE SQL has no
// CASE or multiIf and its parser rejects if() nested 10 deep, so this is a flat sum of one if() per
// (game, step) pair: the pairs are mutually exclusive, so at most one term is non-zero, and the
// nesting depth stays constant however long the catalog funnels grow. Built from the catalog, so
// new funnel ids need no SQL change.
const FUNNEL_POSITION_TERMS = Object.entries(GAMES).flatMap(([game, spec]) => spec.funnel.map((step, index) =>
  `if(blob4 = ${sqlString(game)} AND blob8 = ${sqlString(step)}, ${index + 1}, 0)`));
const FUNNEL_POSITION = FUNNEL_POSITION_TERMS.length ? `(${FUNNEL_POSITION_TERMS.join(' + ')})` : '0';

// A session's plays of a game are abandoned when it has more starts than ends (counted, not weighted:
// sampling keeps or drops rows, it does not split a play) and its latest exit
//   - came at or after the last start, with no heartbeat or milestone after it (the game did not
//     carry on, e.g. after a hidden tab came back), and
//   - is older than the session timeout (a play still open in a live range is not a quit yet).
// That is a page closed, or frozen in the back/forward cache and never restored, with the game open.
// It counts as a quit at the latest exit's funnel step. Timestamps have one-second precision and a
// start often shares its exit's batch, so ties count as "after"; the exit's second and step are
// packed into one number (second * 1000 + step) so max() picks the latest exit, then its furthest step.
// A tracker that changes session ID mid-play closes or re-starts the play itself (see assets/insights.js).
function abandonedSql(win, byDay, idleBefore) {
  const [d, g] = dayParts(byDay);
  const second = 'toUnixTimestamp(timestamp)';
  return `SELECT ${g}k1, lx - intDiv(lx, 1000) * 1000 AS k2, sum(st - en) AS n_abandoned, count() AS n_visits ` +
    `FROM (SELECT ${d}blob6 AS sid, blob4 AS k1, countIf(blob1 = ${Q.game_start}) AS st, countIf(blob1 = ${Q.game_end}) AS en, ` +
    `max(if(blob1 = ${Q.exit}, ${second} * 1000 + ${FUNNEL_POSITION}, 0)) AS lx, ` +
    `max(if(blob1 = ${Q.game_start}, ${second}, 0)) AS ls, ` +
    `max(if(blob1 IN (${Q.game_heartbeat}, ${Q.game_milestone}), ${second}, 0)) AS lh FROM ${DATASET} ` +
    `${where(win, `blob1 IN (${Q.game_start}, ${Q.game_end}, ${Q.game_heartbeat}, ${Q.game_milestone}, ${Q.exit}) AND blob4 != ''`)} ` +
    `GROUP BY ${g}sid, k1 HAVING st > en AND lx > 0 AND intDiv(lx, 1000) >= ls AND lh <= intDiv(lx, 1000) ` +
    `AND intDiv(lx, 1000) < ${Math.floor(idleBefore)}) GROUP BY ${g}k1, k2 ${order(byDay, 'n_abandoned DESC')} ` +
    `LIMIT ${rowLimit(byDay)} FORMAT JSON`;
}

// The last exit event of each session (argMax by timestamp) is its drop-off point. `shown` is
// applied after that choice, so a session whose last exit is hidden is not moved to an earlier one.
function exitsSql(win, byDay, shown = null) {
  const [d, g] = dayParts(byDay);
  return `SELECT ${g}k1, k2, k3, k4, count() AS n_visits FROM (SELECT ${d}blob6 AS sid, ` +
    'argMax(blob2, timestamp) AS k1, argMax(blob3, timestamp) AS k2, argMax(blob4, timestamp) AS k3, ' +
    `argMax(blob8, timestamp) AS k4 FROM ${DATASET} ${where(win, `blob1 = ${Q.exit}`)} GROUP BY ${g}sid)${shown ? ` WHERE k1 IN (${shown})` : ''} ` +
    `GROUP BY ${g}k1, k2, k3, k4 ${order(byDay, 'n_visits DESC')} LIMIT ${rowLimit(byDay)} FORMAT JSON`;
}

const sessionKeys = (win, day) => `FROM (SELECT ${day ? `${DAY} AS k_day, ` : ''}blob6 AS sid, ${VISITOR_KEY} AS vk, ` +
  `${PAGEVIEWS} AS pv FROM ${DATASET} ${where(win)} GROUP BY ${day ? 'k_day, ' : ''}sid)`;
const dailySql = win => `SELECT k_day, count(DISTINCT vk) AS n_visitors, count() AS n_visits, sum(pv) AS n_pageviews ` +
  `${sessionKeys(win, true)} GROUP BY k_day ORDER BY k_day LIMIT 100 FORMAT JSON`;
const publicDailySql = win => `SELECT k_day, count(DISTINCT vk) AS n_visitors, sum(pv) AS n_pageviews ` +
  `${sessionKeys(win, true)} GROUP BY k_day ORDER BY k_day LIMIT 40 FORMAT JSON`;
const publicTotalsSql = win => `SELECT count(DISTINCT vk) AS n_visitors, count() AS n_visits, sum(pv) AS n_pageviews ` +
  `${sessionKeys(win, false)} FORMAT JSON`;

// AE SQL has no plain median: a weight of exactly one (intDiv of the interval by itself) gives each
// played session one vote over its reconstructed play time.
const medianSql = win => 'SELECT k1, quantileExactWeighted(0.5)(play, w) AS n_p50 FROM (SELECT blob4 AS k1, blob6 AS sid, ' +
  `min(intDiv(${SI}, ${SI})) AS w, sum(${SI} * double1) AS play FROM ${DATASET} ` +
  `${where(win, `blob1 IN (${Q.game_heartbeat}, ${Q.game_end})`)} GROUP BY k1, sid HAVING play > 0) GROUP BY k1 LIMIT 50 FORMAT JSON`;

const emptyTotals = () => ({
  visitors: 0, visits: 0, pageviews: 0, engaged_seconds: 0, bounces: 0, new_visitors: 0, identified_visitors: 0
});

function pushDim(out, day, dim, k1, k2, k3, events, visits, seconds) {
  if (events || visits || seconds) out.push({ day, dim, k1, k2, k3, events, visits, seconds });
}

function mergeDims(rows, keepDay) {
  const merged = new Map();
  for (const row of rows) {
    const day = keepDay ? row.day : '';
    const key = [day, row.dim, row.k1, row.k2, row.k3].join('\u0001');
    const current = merged.get(key);
    if (current) {
      current.events += row.events;
      current.visits += row.visits;
      current.seconds += row.seconds;
    } else {
      merged.set(key, { ...row, day });
    }
  }
  return [...merged.values()];
}

// The shared per-range (byDay = false) or per-UTC-day (byDay = true) computation: 17 queries.
// `truncated` is set when a per-day result reached its row limit, i.e. groups may be missing. Those
// results are ordered by day, so only days from `partialFrom` (the earliest last day of any full
// result) on may be incomplete; every earlier day is complete.
async function aggregate(env, win, byDay, now, shown = null) {
  const idleBefore = (now - LIMITS.sessionTimeoutMs) / 1000;
  const results = await Promise.all([
    runSql(env, sessionsSql(win, byDay)), runSql(env, visitorsSql(win, byDay)),
    runSql(env, gamesSql(win, byDay)), runSql(env, abandonedSql(win, byDay, idleBefore)), runSql(env, exitsSql(win, byDay, shown)),
    ...SIMPLE.map(spec => runSql(env, simpleSql(win, byDay, spec, shown)))
  ]);
  const [sessions, visitors, games, abandoned, exits, ...simple] = results;
  const full = byDay ? results.filter(rows => rows.length >= DAY_ROWS) : [];
  const truncated = full.length > 0;
  const partialFrom = truncated
    ? full.map(rows => rows.reduce((last, row) => (dayOf(row.k_day) > last ? row.k_day : last), '')).sort()[0]
    : null;
  const dayKey = row => byDay ? dayOf(row.k_day) : '';
  const totals = new Map();
  const totalsFor = day => totals.get(day) || totals.set(day, emptyTotals()).get(day);
  for (const row of sessions) {
    const entry = totalsFor(dayKey(row));
    entry.visits = int(row.n_visits);
    entry.pageviews = int(row.n_pageviews);
    entry.engaged_seconds = int(row.n_seconds);
    entry.bounces = int(row.n_bounces);
  }
  for (const row of visitors) {
    const entry = totalsFor(dayKey(row));
    entry.visitors = int(row.n_visitors);
    entry.identified_visitors = int(row.n_identified);
    entry.new_visitors = int(row.n_new);
  }
  const dims = [];
  SIMPLE.forEach((spec, index) => {
    for (const row of simple[index]) {
      const day = dayKey(row);
      const keys = {
        k1: text(row.k1), k2: spec.keys.length > 1 ? text(row.k2) : '', k3: spec.keys.length > 2 ? text(row.k3) : ''
      };
      const events = int(row.n_events), visits = int(row.n_visits), seconds = int(row.n_seconds);
      spec.map(keys, (dim, k1, k2 = '', k3 = '') => pushDim(dims, day, dim, k1, k2, k3, events, visits, seconds));
    }
  });
  for (const row of games) {
    const day = dayKey(row), game = text(row.k1);
    pushDim(dims, day, 'game', game, '', '', int(row.n_starts), int(row.n_sessions), 0);
    pushDim(dims, day, 'game_resumed', game, '', '', int(row.n_resumed), 0, 0);
    pushDim(dims, day, 'game_play', game, '', '', 0, int(row.n_played), int(row.n_play));
  }
  for (const row of abandoned) {
    const day = dayKey(row), game = text(row.k1), position = int(row.k2), plays = int(row.n_abandoned), sessions = int(row.n_visits);
    const last = position > 0 && Object.hasOwn(GAMES, game) ? GAMES[game].funnel[position - 1] || '' : '';
    pushDim(dims, day, 'game_end', game, QUIT, '', plays, sessions, 0);
    pushDim(dims, day, 'game_quit', game, last, '', plays, sessions, 0);
  }
  for (const row of exits) {
    pushDim(dims, dayKey(row), 'exit', text(row.k1), text(row.k2), `${text(row.k3)}|${text(row.k4)}`, 0, int(row.n_visits), 0);
  }
  return { totals, dims: mergeDims(dims, true), truncated, partialFrom };
}

// ---------- D1 rollups ----------

const SCHEMA = Object.freeze([
  'CREATE TABLE IF NOT EXISTS daily_totals ( day TEXT PRIMARY KEY, visitors INTEGER NOT NULL DEFAULT 0, ' +
    'visits INTEGER NOT NULL DEFAULT 0, pageviews INTEGER NOT NULL DEFAULT 0, engaged_seconds REAL NOT NULL DEFAULT 0, ' +
    'bounces INTEGER NOT NULL DEFAULT 0, new_visitors INTEGER NOT NULL DEFAULT 0, ' +
    'identified_visitors INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL )',
  "CREATE TABLE IF NOT EXISTS daily_dims ( day TEXT NOT NULL, dim TEXT NOT NULL, k1 TEXT NOT NULL DEFAULT '', " +
    "k2 TEXT NOT NULL DEFAULT '', k3 TEXT NOT NULL DEFAULT '', events INTEGER NOT NULL DEFAULT 0, " +
    'visits INTEGER NOT NULL DEFAULT 0, seconds REAL NOT NULL DEFAULT 0, PRIMARY KEY (day, dim, k1, k2, k3) )',
  'CREATE TABLE IF NOT EXISTS rollup_meta ( key TEXT PRIMARY KEY, value TEXT NOT NULL )'
]);
const TOTAL_COLUMNS = ['day', 'visitors', 'visits', 'pageviews', 'engaged_seconds', 'bounces', 'new_visitors', 'identified_visitors'];
const DIM_COLUMNS = ['day', 'dim', 'k1', 'k2', 'k3', 'events', 'visits', 'seconds'];
const extract = columns => columns.map((_, i) => `json_extract(value, '$[${i}]')`).join(', ');
const assign = columns => columns.map(column => `${column} = excluded.${column}`).join(', ');
// Rows arrive as one bound JSON array per statement (json_each), so a batch stays small.
const UPSERT_TOTALS = `INSERT INTO daily_totals (${TOTAL_COLUMNS.join(', ')}, updated_at) SELECT ${extract(TOTAL_COLUMNS)}, ?2 ` +
  `FROM json_each(?1) WHERE true ON CONFLICT(day) DO UPDATE SET ${assign([...TOTAL_COLUMNS.slice(1), 'updated_at'])}`;
const UPSERT_DIMS = `INSERT INTO daily_dims (${DIM_COLUMNS.join(', ')}) SELECT ${extract(DIM_COLUMNS)} FROM json_each(?1) ` +
  `WHERE true ON CONFLICT(day, dim, k1, k2, k3) DO UPDATE SET ${assign(DIM_COLUMNS.slice(5))}`;
// Recomputed days are zeroed first (never deleted), so keys that moved, e.g. a session's last exit
// after delayed ingestion, do not keep their old counts. Readers skip all-zero rows.
const RESET_TOTALS = 'UPDATE daily_totals SET visitors = 0, visits = 0, pageviews = 0, engaged_seconds = 0, bounces = 0, ' +
  'new_visitors = 0, identified_visitors = 0 WHERE day BETWEEN ?1 AND ?2';
const RESET_DIMS = 'UPDATE daily_dims SET events = 0, visits = 0, seconds = 0 WHERE day BETWEEN ?1 AND ?2';
// complete_through: every day up to and including it is rolled up. The all-time report reads D1 up to
// it and a live tail after it, so the boundary only advances over contiguous, recomputed days.
const WATERMARK = "'complete_through'";
const READ_WATERMARK = `SELECT value FROM rollup_meta WHERE key = ${WATERMARK}`;
const SET_WATERMARK = `INSERT INTO rollup_meta (key, value) VALUES (${WATERMARK}, ?1) ` +
  'ON CONFLICT(key) DO UPDATE SET value = max(value, excluded.value)';
const ACTIVE_DAY = '(t.visits > 0 OR t.pageviews > 0 OR t.visitors > 0)';
const ALL_TIME_SQL = 'SELECT m.value AS last, MIN(t.day) AS since, COUNT(t.day) AS days, COALESCE(SUM(t.visits), 0) AS visits, ' +
  'COALESCE(SUM(t.pageviews), 0) AS pageviews, COALESCE(SUM(t.visitors), 0) AS visitor_days FROM rollup_meta m ' +
  `LEFT JOIN daily_totals t ON t.day <= m.value AND ${ACTIVE_DAY} WHERE m.key = ${WATERMARK} GROUP BY m.value`;
const TOTALS_SQL = `SELECT ${TOTAL_COLUMNS.map(column => `t.${column}`).join(', ')} FROM daily_totals t ` +
  `WHERE t.day <= ?1 AND ${ACTIVE_DAY} ORDER BY t.day`;
const DIMS_SQL = 'SELECT dim, k1, k2, k3, SUM(events) AS events, SUM(visits) AS visits, SUM(seconds) AS seconds ' +
  'FROM daily_dims WHERE day <= ?1 GROUP BY dim, k1, k2, k3 HAVING SUM(events) > 0 OR SUM(visits) > 0 OR SUM(seconds) > 0';

async function d1(run) {
  try {
    return await run();
  } catch (error) {
    // Before the first cron run the tables do not exist yet: that is an empty history.
    if (/no such table/i.test(String(error?.message))) return null;
    throw new HttpError(503, 'rollups_failed');
  }
}
function d1Rows(result) {
  if (result === null) return [];
  if (!result || !Array.isArray(result.results)) throw bad();
  return result.results;
}

async function readAllTime(env) {
  const row = await d1(() => env.ROLLUPS.prepare(ALL_TIME_SQL).first());
  if (!row || row.last === null || row.last === undefined) {
    return { since: null, last: null, days: 0, visits: 0, pageviews: 0, visitor_days: 0 };
  }
  return {
    since: row.since === null || row.since === undefined ? null : dayOf(row.since), last: dayOf(row.last),
    days: int(row.days), visits: int(row.visits), pageviews: int(row.pageviews), visitor_days: int(row.visitor_days)
  };
}

const addDays = (day, count) => isoDay(Date.parse(`${day}T00:00:00Z`) + count * DAY_MS);

// Each run recomputes from the day after the watermark (at least the last ROLLUP_DAYS days once caught
// up, never before Analytics Engine retention) through yesterday, in up to ROLLUP_WINDOWS windows of at most
// BACKFILL_MAX_DAYS days, so a cron outage is backfilled over the following runs instead of leaving
// a gap behind the boundary.
//
// A per-day query's row limit covers its whole window, so a full result may have dropped groups.
// Per-day results are ordered by day, so a full window still yields its complete leading days: those
// are written and the next window starts after them. Only days that are complete in every query are
// ever written, and the watermark only moves over contiguous written days. Recomputing days behind
// the watermark never spends the window needed to advance it: after a window that stopped behind the
// watermark, the next one starts after it. A day that alone fills a row limit can never be rolled up
// completely: behind the watermark it keeps its last complete rollup; otherwise the run fails loudly
// (after committing any earlier complete windows). So a run with days to add advances the watermark or throws.
async function runRollups(env, now) {
  if (!sqlConfigured(env) || !rollupsConfigured(env)) throw new Error('insights rollups are not configured');
  const yesterday = isoDay(now - DAY_MS);
  const floor = isoDay(now - (TAIL_MAX_DAYS - 1) * DAY_MS);
  const recent = isoDay(now - ROLLUP_DAYS * DAY_MS);
  const marked = await d1(() => env.ROLLUPS.prepare(READ_WATERMARK).first());
  const watermark = marked && marked.value !== undefined ? dayOf(marked.value) : null;
  let start = watermark ? addDays(watermark, 1) : floor;
  // The trailing recompute only runs once caught up (at most one day pending). With a backlog, a
  // window spent rewriting days behind the watermark could leave it behind yesterday indefinitely.
  if (start > recent && start >= yesterday) start = recent;
  if (start < floor) start = floor;
  let mark = watermark;
  let cursor = start;
  let through = null;
  const written = [];
  let dimCount = 0;
  for (let window = 0; window < ROLLUP_WINDOWS && cursor <= yesterday; window++) {
    const end = addDays(cursor, BACKFILL_MAX_DAYS - 1) < yesterday ? addDays(cursor, BACKFILL_MAX_DAYS - 1) : yesterday;
    const result = await aggregate(env,
      `timestamp >= ${dayStart(cursor)} AND timestamp < ${dayStart(addDays(end, 1))}`, true, now);
    const last = result.partialFrom ? addDays(result.partialFrom, -1) : end;
    if (last < cursor) {
      // A day behind the watermark keeps its last complete rollup; move on to the days that advance it.
      if (mark && cursor <= mark) {
        cursor = addDays(mark, 1);
        continue;
      }
      throw new Error(`insights rollup for ${cursor} exceeded ${DAY_ROWS} rows in one day; watermark ` +
        `${mark || 'unset'} not advanced past it`);
    }
    const stored = await writeRollup(env, result, cursor, last, now);
    written.push(...stored.days);
    dimCount += stored.dims;
    through = last;
    if (!mark || last > mark) mark = last;
    cursor = addDays(mark, 1);
  }
  return { from: start, through, days: written, dims: dimCount };
}

// Zeroes then upserts the days from..through and moves the watermark to `through`, in one D1 batch.
async function writeRollup(env, { totals, dims }, from, through, now) {
  const days = new Set();
  for (let day = from; day <= through; day = addDays(day, 1)) days.add(day);
  const totalRows = [...totals]
    .filter(([day, entry]) => days.has(day) && (entry.visits > 0 || entry.visitors > 0 || entry.pageviews > 0))
    .map(([day, entry]) => [day, ...TOTAL_COLUMNS.slice(1).map(column => entry[column])]);
  const written = new Set(totalRows.map(row => row[0]));
  const dimRows = dims.filter(row => written.has(row.day)).map(row => DIM_COLUMNS.map(column => row[column]));
  const statements = SCHEMA.map(sql => env.ROLLUPS.prepare(sql));
  statements.push(env.ROLLUPS.prepare(RESET_TOTALS).bind(from, through), env.ROLLUPS.prepare(RESET_DIMS).bind(from, through));
  if (totalRows.length) {
    statements.push(env.ROLLUPS.prepare(UPSERT_TOTALS).bind(JSON.stringify(totalRows), new Date(now).toISOString()));
  }
  for (let offset = 0; offset < dimRows.length; offset += DIM_CHUNK) {
    statements.push(env.ROLLUPS.prepare(UPSERT_DIMS).bind(JSON.stringify(dimRows.slice(offset, offset + DIM_CHUNK))));
  }
  statements.push(env.ROLLUPS.prepare(SET_WATERMARK).bind(through));
  await env.ROLLUPS.batch(statements);
  return { days: [...written], dims: dimRows.length };
}

// ---------- Reports ----------

// Blog paths are accepted at write time by pattern (the Worker deploys separately from Pages, so a
// list compiled into it would drop events for posts published after its deploy). Reports show only
// paths in the live build-generated page list, so a crafted, unpublished slug is stored but never
// shown, and a new post is counted from its first event once Pages publishes it. While the list is
// unavailable, reports fall back to the pattern and say so (pages_verified: false).
let sitePages = null;

async function fetchPublishedPosts(now) {
  const signal = AbortSignal.timeout(SITE_PAGES_TIMEOUT_MS);
  let response;
  try {
    // A fresh query per refresh bypasses the Pages edge cache (max-age=600) on the unversioned URL.
    response = await fetch(`${SITE_PAGES_URL}?v=${Math.floor(now / 1000)}`, {
      headers: { Accept: 'application/json' }, redirect: 'manual', cache: 'no-store', signal
    });
  } catch {
    return null;
  }
  if (response.status !== 200) {
    response.body?.cancel().catch(() => {});
    return null;
  }
  let list;
  try {
    list = JSON.parse(await readBody(response, SITE_PAGES_MAX_BYTES, signal));
  } catch {
    return null;
  }
  if (!list || typeof list !== 'object' || Array.isArray(list) || !Object.hasOwn(list, '/') ||
      !Object.hasOwn(list, '/blog/')) return null;
  const paths = Object.keys(list);
  if (paths.length > SITE_PAGES_MAX_ENTRIES) return null;
  return new Set(paths.filter(path => BLOG_POST_PATTERN.test(path)));
}

async function publishedPosts(now) {
  if (sitePages && now - sitePages.at >= 0 &&
      now - sitePages.at < (sitePages.posts ? SITE_PAGES_TTL_MS : SITE_PAGES_FAILURE_TTL_MS)) return sitePages.posts;
  const posts = await fetchPublishedPosts(now);
  sitePages = { at: now, posts };
  return posts;
}

// Catalog pages plus published posts as a SQL list, or null (no restriction) without a page list.
// Both are validated paths ([a-z0-9/-] only), so they are safe literals.
function shownPagesSql(posts) {
  if (!posts) return null;
  return [...Object.keys(PAGES), ...posts].map(path => {
    if (!/^\/[a-z0-9/-]*$/.test(path)) throw new Error('unsafe SQL path');
    return `'${path}'`;
  }).join(', ');
}

const PAGE_KEYED_DIMS = new Set(['page', 'read_depth', 'exit']);

// Drops page-keyed rows for blog paths that are not published. Other pages are exact catalog entries.
function publishedOnly(dims, posts) {
  if (!posts) return dims;
  return dims.filter(row => !PAGE_KEYED_DIMS.has(row.dim) || !BLOG_POST_PATTERN.test(row.k1) || posts.has(row.k1));
}

const byDesc = key => (a, b) => b[key] - a[key];

function buildReport({ range, now, from, source, totals, allTime, daily, dims: allDims, medians, posts, partial = false }) {
  const dims = publishedOnly(allDims, posts);
  const index = new Map();
  for (const row of dims) (index.get(row.dim) || index.set(row.dim, []).get(row.dim)).push(row);
  const rows = dim => index.get(dim) || [];
  const ranked = (dim, shape, key) => rows(dim).map(shape).sort(byDesc(key)).slice(0, LIST_CAP);
  const returning = Math.max(0, totals.identified_visitors - totals.new_visitors);
  const phoneOs = { ios: 0, android: 0, other: 0 };
  for (const row of rows('device')) {
    if (row.k1 !== PHONE) continue;
    phoneOs[row.k2 === IOS ? 'ios' : row.k2 === ANDROID ? 'android' : 'other'] += row.visits;
  }
  const depth = new Map(rows('read_depth').map(row => [`${row.k1}|${row.k2}`, row.visits]));
  const gameRows = (dim, game) => rows(dim).filter(row => row.k1 === game);
  const games = Object.keys(GAMES).map(game => {
    const one = dim => gameRows(dim, game).reduce((sum, row) => ({
      events: sum.events + row.events, visits: sum.visits + row.visits, seconds: sum.seconds + row.seconds
    }), { events: 0, visits: 0, seconds: 0 });
    const start = one('game'), play = one('game_play');
    const milestones = gameRows('game_milestone', game);
    const reached = new Map(milestones.map(row => [row.k2, row.visits]));
    const ends = gameRows('game_end', game).map(row => ({ reason: row.k2, count: row.events })).sort(byDesc('count'));
    const completions = ends.filter(end => end.reason === COMPLETE).reduce((sum, end) => sum + end.count, 0);
    return {
      game, starts: start.events, sessions: start.visits, resumed: one('game_resumed').events,
      modes: gameRows('game_mode', game).map(row => ({ mode: row.k2, starts: row.events })).sort(byDesc('starts')).slice(0, LIST_CAP),
      // Windowed counts: a play started before the range can end in it. No rate when they cannot support one.
      completions, completion_rate: completions <= start.events ? ratio(completions, start.events) : null,
      median_seconds: medians && medians.has(game) ? medians.get(game) : null,
      avg_seconds: play.visits > 0 ? round(play.seconds / play.visits, 1) : null,
      played_sessions: play.visits,
      funnel: GAMES[game].funnel.map(step => ({ step, sessions: reached.get(step) || 0 })),
      features: milestones.filter(row => isFeature(game, row.k2)).map(row => ({ feature: row.k2, sessions: row.visits }))
        .sort(byDesc('sessions')).slice(0, LIST_CAP),
      quits: gameRows('game_quit', game).map(row => ({ last: row.k2, count: row.events })).sort(byDesc('count')).slice(0, LIST_CAP),
      ends: ends.slice(0, LIST_CAP)
    };
  });
  return {
    schema: REPORT_SCHEMA, range, generated_at: new Date(now).toISOString(), from, to: isoDay(now),
    source, visitors_are_daily: source === 'rollup', pages_verified: Boolean(posts), partial,
    totals: {
      visitors: totals.visitors, visits: totals.visits, pageviews: totals.pageviews, engaged_seconds: totals.engaged_seconds,
      bounces: totals.bounces, bounce_rate: ratio(totals.bounces, totals.visits), new_visitors: totals.new_visitors,
      returning_visitors: returning, identified_visitors: totals.identified_visitors,
      returning_rate: ratio(returning, totals.identified_visitors)
    },
    all_time: {
      since: allTime.since, days: allTime.days, visits: allTime.visits, pageviews: allTime.pageviews, visitor_days: allTime.visitor_days
    },
    daily,
    pages: ranked('page', row => ({ page: row.k1, pageviews: row.events, visits: row.visits, engaged_seconds: row.seconds }), 'pageviews'),
    sections: ranked('section', row => ({ section: row.k1, visits: row.visits, views: row.events, engaged_seconds: row.seconds }), 'visits'),
    sources: ranked('source', row => ({ source: row.k1, visits: row.visits }), 'visits'),
    referrers: ranked('referrer', row => ({ domain: row.k1, visits: row.visits }), 'visits'),
    countries: ranked('country', row => ({ country: row.k1, visits: row.visits }), 'visits'),
    devices: ranked('device', row => ({ device: row.k1, os: row.k2, visits: row.visits }), 'visits'),
    phone_os: phoneOs,
    in_app: ranked('inapp', row => ({ app: row.k1, visits: row.visits }), 'visits'),
    ctas: ranked('cta', row => ({ id: row.k1, clicks: row.events }), 'clicks'),
    terminal: ranked('terminal', row => ({ command: row.k1, count: row.events }), 'count'),
    blog: rows('page').filter(row => BLOG_POST_PATTERN.test(row.k1)).map(row => ({
      page: row.k1, reads: row.events, readers: row.visits, engaged_seconds: row.seconds,
      depth: Object.fromEntries(READ_DEPTHS.map(value => [value, depth.get(`${row.k1}|${value}`) || 0]))
    })).sort(byDesc('reads')).slice(0, LIST_CAP),
    exits: ranked('exit', row => {
      const [item = '', last = ''] = row.k3.split('|');
      return { page: row.k1, section: row.k2, item, last, sessions: row.visits };
    }, 'sessions'),
    games
  };
}

async function liveReport(env, range, now) {
  const today = isoDay(now);
  const days = RANGE_DAYS[range];
  const win = range === '1d' ? `timestamp >= ${dayStart(today)}` : `timestamp >= NOW() - INTERVAL '${days}' DAY`;
  // The page list comes first: it restricts the ranked page queries before their LIMIT.
  const posts = await publishedPosts(now);
  const [current, dailyRows, medianRows, allTime] = await Promise.all([
    aggregate(env, win, false, now, shownPagesSql(posts)), runSql(env, dailySql(win)), runSql(env, medianSql(win)),
    readAllTime(env)
  ]);
  const medians = new Map(medianRows.map(row => [text(row.k1), round(num(row.n_p50), 1)]));
  const daily = dailyRows.map(row => ({
    day: dayOf(row.k_day), visitors: int(row.n_visitors), visits: int(row.n_visits), pageviews: int(row.n_pageviews)
  }));
  return buildReport({
    range, now, from: range === '1d' ? today : isoDay(now - days * DAY_MS), source: 'live',
    totals: current.totals.get('') || emptyTotals(), allTime, daily, dims: current.dims, medians, posts
  });
}

// All time = D1 daily rollups plus a live per-day tail for days after the last rolled-up day.
async function allReport(env, now) {
  const today = isoDay(now);
  const allTime = await readAllTime(env);
  const earliest = isoDay(now - (TAIL_MAX_DAYS - 1) * DAY_MS);
  const next = allTime.last ? isoDay(Date.parse(`${allTime.last}T00:00:00Z`) + DAY_MS) : earliest;
  const tailStart = next > earliest ? next : earliest;
  const [tail, rolledTotals, rolledDims, posts] = await Promise.all([
    tailStart <= today ? aggregate(env, `timestamp >= ${dayStart(tailStart)}`, true, now) : { totals: new Map(), dims: [] },
    allTime.last ? d1(() => env.ROLLUPS.prepare(TOTALS_SQL).bind(allTime.last).all()) : null,
    allTime.last ? d1(() => env.ROLLUPS.prepare(DIMS_SQL).bind(allTime.last).all()) : null,
    publishedPosts(now)
  ]);
  const perDay = new Map();
  for (const row of d1Rows(rolledTotals)) {
    perDay.set(dayOf(row.day), Object.fromEntries(TOTAL_COLUMNS.slice(1).map(column => [column, int(row[column])])));
  }
  for (const [day, entry] of tail.totals) if (!perDay.has(day)) perDay.set(day, entry);
  const days = [...perDay.keys()].sort();
  const totals = emptyTotals();
  for (const entry of perDay.values()) for (const key of Object.keys(totals)) totals[key] += entry[key];
  const daily = days.map(day => {
    const entry = perDay.get(day);
    return { day, visitors: entry.visitors, visits: entry.visits, pageviews: entry.pageviews };
  });
  const rolled = d1Rows(rolledDims).map(row => ({
    day: '', dim: text(row.dim), k1: text(row.k1), k2: text(row.k2), k3: text(row.k3),
    events: int(row.events), visits: int(row.visits), seconds: int(row.seconds)
  }));
  return buildReport({
    range: 'all', now, from: allTime.since || days[0] || null, source: 'rollup', totals, allTime, daily,
    dims: mergeDims([...rolled, ...tail.dims], false), medians: null, posts,
    // A live tail (e.g. during bootstrap or a cron backlog) that filled a row limit may miss groups.
    partial: Boolean(tail.truncated)
  });
}

const reportCache = new Map();
const encoder = new TextEncoder();

async function sameSecret(supplied, secret) {
  const [a, b] = await Promise.all([supplied, secret].map(value => crypto.subtle.digest('SHA-256', encoder.encode(value))));
  const left = new Uint8Array(a), right = new Uint8Array(b);
  let diff = left.length ^ right.length;
  for (let i = 0; i < left.length; i++) diff |= left[i] ^ right[i];
  return diff === 0;
}

async function report(request, env, url) {
  const origin = request.headers.get('Origin');
  if (origin !== null && !ALLOWED_ORIGINS.includes(origin)) return respond({ error: 'forbidden_origin' }, 403);
  const headers = cors(origin);
  if (request.method === 'OPTIONS') {
    return origin ? preflight(headers, 'GET, OPTIONS', 'Authorization') : respond({ error: 'forbidden_origin' }, 403);
  }
  if (request.method !== 'GET') return respond({ error: 'method_not_allowed' }, 405, { ...headers, Allow: 'GET, OPTIONS' });
  const now = Date.now();
  const retry = rateLimited('r:', request.headers.get('CF-Connecting-IP'), now);
  if (retry) return respond({ error: 'rate_limited' }, 429, { ...headers, 'Retry-After': String(retry) });
  const secret = env.INSIGHTS_OWNER_TOKEN;
  if (typeof secret !== 'string' || !secret) return respond({ error: 'not_configured' }, 503, headers);
  const match = /^Bearer +(\S{1,1024})$/.exec(request.headers.get('Authorization') || '');
  const same = await sameSecret(match ? match[1] : '', secret);
  if (!match || !same) return respond({ error: 'unauthorized' }, 401, { ...headers, 'WWW-Authenticate': 'Bearer' });
  const range = url.searchParams.get('range') || '7d';
  if (!Object.hasOwn(RANGE_DAYS, range)) return respond({ error: 'invalid_range' }, 400, headers);
  if (!sqlConfigured(env) || !rollupsConfigured(env)) return respond({ error: 'not_configured' }, 503, headers);
  const cached = reportCache.get(range);
  if (cached && now - cached.at >= 0 && now - cached.at < REPORT_TTL_MS) return respond(cached.body, 200, headers);
  try {
    const body = range === 'all' ? await allReport(env, now) : await liveReport(env, range, now);
    reportCache.set(range, { at: now, body });
    return respond(body, 200, headers);
  } catch (error) {
    return failure(error, headers);
  }
}

// ---------- Public headline totals ----------

let publicCache = null;
let publicFailure = null;

async function buildPublic(env, now) {
  const today = isoDay(now);
  const win = `timestamp >= ${dayStart(isoDay(now - 29 * DAY_MS))}`;
  const [dailyRows, totalRows] = await Promise.all([
    runSql(env, publicDailySql(win)), runSql(env, publicTotalsSql(win))
  ]);
  if (totalRows.length > 1) throw bad();
  const byDay = new Map(dailyRows.map(row => [dayOf(row.k_day), { pageviews: int(row.n_pageviews), visitors: int(row.n_visitors) }]));
  const daily = [];
  for (let offset = 29; offset >= 0; offset--) {
    const day = isoDay(now - offset * DAY_MS);
    const entry = byDay.get(day) || { pageviews: 0, visitors: 0 };
    daily.push({ day, pageviews: entry.pageviews, visitors: entry.visitors });
  }
  const total = totalRows[0] || { n_visitors: 0, n_visits: 0, n_pageviews: 0 };
  const latest = daily[daily.length - 1];
  return {
    schema: PUBLIC_SCHEMA, generated_at: new Date(now).toISOString(),
    today: { day: today, pageviews: latest.pageviews, visitors: latest.visitors },
    last_30d: { pageviews: int(total.n_pageviews), visitors: int(total.n_visitors), visits: int(total.n_visits) },
    daily
  };
}

async function publicTotals(request, env) {
  const origin = request.headers.get('Origin');
  if (origin !== null && !ALLOWED_ORIGINS.includes(origin)) return respond({ error: 'forbidden_origin' }, 403);
  const headers = cors(origin);
  if (request.method === 'OPTIONS') {
    return origin ? preflight(headers, 'GET, OPTIONS', '') : respond({ error: 'forbidden_origin' }, 403);
  }
  if (request.method !== 'GET') return respond({ error: 'method_not_allowed' }, 405, { ...headers, Allow: 'GET, OPTIONS' });
  const now = Date.now();
  const retry = rateLimited('p:', request.headers.get('CF-Connecting-IP'), now);
  if (retry) return respond({ error: 'rate_limited' }, 429, { ...headers, 'Retry-After': String(retry) });
  // Every cache layer serves a result only for what is left of its five minutes since generation.
  const fresh = at => now - at >= 0 && now - at < PUBLIC_TTL_MS;
  const cacheable = at => ({ ...headers, 'Cache-Control': `public, max-age=${Math.max(0, Math.floor((PUBLIC_TTL_MS - (now - at)) / 1000))}` });
  if (publicCache && fresh(publicCache.at)) return respond(publicCache.body, 200, cacheable(publicCache.at));
  // A recent failure is answered from memory so a retry loop cannot drain the shared SQL quota.
  if (publicFailure && now - publicFailure.at >= 0 && now - publicFailure.at < PUBLIC_FAILURE_TTL_MS) {
    return respond({ error: publicFailure.code }, publicFailure.status, headers);
  }
  const key = publicCacheKey(request);
  const shared = await sharedCache();
  if (shared) {
    try {
      const hit = await shared.match(key);
      if (hit && hit.ok) {
        const body = await hit.json();
        const at = Date.parse(body?.generated_at);
        if (Number.isFinite(at) && fresh(at)) {
          publicCache = { at, body };
          return respond(body, 200, cacheable(at));
        }
      }
    } catch { /* Fall through to a fresh query. */ }
  }
  if (!sqlConfigured(env)) return respond({ error: 'not_configured' }, 503, headers);
  try {
    const body = await buildPublic(env, now);
    publicCache = { at: now, body };
    publicFailure = null;
    if (shared) {
      try {
        await shared.put(key, respond(body, 200, { 'Cache-Control': `public, max-age=${PUBLIC_TTL_MS / 1000}` }));
      } catch { /* The in-memory copy still serves this isolate. */ }
    }
    return respond(body, 200, cacheable(now));
  } catch (error) {
    const failed = failure(error, headers);
    publicFailure = { at: now, status: failed.status, code: error instanceof HttpError ? error.code : 'unavailable' };
    return failed;
  }
}

// Shared across isolates in a data center (caches.default); absent in tests and previews.
async function sharedCache() {
  try {
    return globalThis.caches?.default || null;
  } catch {
    return null;
  }
}

const publicCacheKey = request => new Request(new URL(`/v1/public?schema=${PUBLIC_SCHEMA}`, request.url).href, { method: 'GET' });

// ---------- GET /v1/tier ----------

// Lets the tracker learn the consent tier before it creates a visitor ID. Nothing is written.
function tierProbe(request) {
  const origin = request.headers.get('Origin');
  if (!ALLOWED_ORIGINS.includes(origin)) return respond({ error: 'forbidden_origin' }, 403);
  const headers = cors(origin);
  if (request.method === 'OPTIONS') return preflight(headers, 'GET, OPTIONS', '');
  if (request.method !== 'GET') return respond({ error: 'method_not_allowed' }, 405, { ...headers, Allow: 'GET, OPTIONS' });
  const retry = rateLimited('t:', request.headers.get('CF-Connecting-IP'), Date.now());
  if (retry) return respond({ error: 'rate_limited' }, 429, { ...headers, 'Retry-After': String(retry) });
  return respond({ tier: consentTier(request.cf?.country) }, 200, headers);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    switch (url.pathname) {
      case '/v1/e': return collect(request, env, url);
      case '/v1/tier': return tierProbe(request);
      case '/v1/public': return publicTotals(request, env);
      case '/v1/report': return report(request, env, url);
      default: return respond({ error: 'not_found' }, 404);
    }
  },
  async scheduled(controller, env) {
    await runRollups(env, Number(controller?.scheduledTime) || Date.now());
  }
};
