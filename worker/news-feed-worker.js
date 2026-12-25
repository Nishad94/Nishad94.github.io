const MANIFEST = 'https://data.gdeltproject.org/gdeltv2/lastupdate.txt';
const ARCHIVES = 'https://storage.googleapis.com/data.gdeltproject.org/gdeltv2/';
const KEY = 'feed-v1';
const HOUR = 3_600_000;
const RETENTION = 48 * HOUR;
const MAX_AGE = 2 * HOUR;
// GDELT stamps each batch with the end of its 15-minute window, so manifests run ahead of real time.
const SKEW = 15 * 60_000;
const HISTORY_LIMIT = 10_000;
const CLUSTER_WINDOW = 3 * HOUR;
const ATTRIBUTION = { name: 'GDELT Project', url: 'https://www.gdeltproject.org/' };
const ORIGINS = new Set(['https://nishad.ai', 'http://127.0.0.1:8000']);
const RULES = [
  ['disaster', 'Natural disaster', 0.65, [
    ['flood', /^NATURAL_DISASTER_(?:FLASH_)?FLOOD/],
    ['quake', /^NATURAL_DISASTER_(?:EARTHQUAKE|TREMOR)/],
    ['fire', /^(?:NATURAL_DISASTER_(?:WILDFIRE|BUSHFIRE)|DISASTER_FIRE$)/],
    ['weather', /^NATURAL_DISASTER(?:_|$)/],
  ]],
  ['health', 'Public health', 0.5, [['outbreak', /^(?:HEALTH_(?:PANDEMIC|EPIDEMIC|OUTBREAK|VACCINATION)|WB_2165_HEALTH_EMERGENCIES)$/]]],
  ['conflict', 'Geopolitical conflict', 0.65, [['conflict', /^ARMEDCONFLICT$/]]],
  ['rates', 'Interest rates and monetary policy', 0.45, [['rates', /^(?:ECON_INTEREST_RATES|EPU_POLICY_(?:INTEREST_RATES?|MONETARY_POLICY|CENTRAL_BANK)|WB_444_MONETARY_POLICY)$/]]],
  ['inflation', 'Inflation', 0.45, [['inflation', /^(?:ECON_INFLATION|WB_442_INFLATION)$/]]],
  ['trade', 'Trade policy', 0.5, [['trade', /^(?:SANCTIONS|ECON_(?:TRADE|TARIFFS?)|EPU_POLICY_TRADE|WB_778_NON_TARIFF_MEASURES)$/]]],
  ['energy', 'Energy markets and supply', 0.5, [['oil', /^(?:ECON_OILPRICE|ENV_OIL|WB_2290_OIL_AND_GAS_EXPORT)$/], ['power', /^(?:ENV_NUCLEARPOWER|MANMADE_DISASTER_POWER_OUTAGES|WB_525_RENEWABLE_ENERGY)$/]]],
  ['tech', 'Technology', 0.35, [['tech', /^(?:TAX_FNCACT_(?:ARTIFICIAL_INTELLIGENCE|SEMICONDUCTORS)|WB_376_INNOVATION_TECHNOLOGY_AND_ENTREPRENEURSHIP|WB_\d+_ARTIFICIAL_INTELLIGENCE)$/]]],
  ['election', 'Elections', 0.45, [['election', /^ELECTION$/]]],
];

function dateFromStamp(stamp) {
  if (!/^\d{14}$/.test(stamp)) return NaN;
  const [, y, m, d, h, min, s] = /^(.{4})(..)(..)(..)(..)(..)$/.exec(stamp);
  const iso = `${y}-${m}-${d}T${h}:${min}:${s}.000Z`;
  const date = Date.parse(iso);
  return Number.isFinite(date) && new Date(date).toISOString() === iso ? date : NaN;
}

function sourceLink(value) {
  if (!value || value.length > 2048) return null;
  let url;
  try {
    url = new URL(value);
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    return null;
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.port ||
      !/\.[a-z]{2,63}$/i.test(url.hostname) || /\.(?:local|internal|localhost|onion|example|test|invalid)$/.test(url.hostname)) {
    return null;
  }
  // Keep article-routing parameters; drop tracking and anything that could carry credentials or identity.
  const routing = [...url.searchParams].filter(([key, value]) =>
    /^[a-z][\w-]{0,31}$/i.test(key) && /^[\w.~-]{1,64}$/.test(value) &&
    !/^(?:utm_|mc_|_hs|fb|gc|gclid|dclid|msclk|yclid|igsh|ref|referrer|source|src|cmp|campaign|share|smid|s?cid|ito|ocid|amp|output|token|access|auth|session|sid|sig|key|api|email|e?mail|user|uid|login|pass|code|state|nonce)/i.test(key));
  url.search = routing.length <= 4 ? new URLSearchParams(routing.sort(([a], [b]) => a.localeCompare(b))).toString() : '';
  url.hash = '';
  return url.href;
}

function storyKey(url) {
  return url.replace(/^https?:\/\/(?:www\.)?/, '').replace(/\/(?=\?|$)/, '');
}

const score = (value) => Math.round(Math.min(1, Math.max(0, value)) * 100) / 100;

function classify(themes, eventCode, tone) {
  const matches = [];
  for (const [category, label, weight, signals] of RULES) {
    const signal = signals.find(([, re]) => themes.some((theme) => re.test(theme)));
    if (signal) matches.push({ category, label, weight, signal: signal[0] });
  }
  // CAMEO roots: assault, fight, and unconventional mass violence.
  const codeConflict = /^(?:18|19|20)\d{1,2}$/.test(eventCode);
  const match = (codeConflict ? matches.find(({ category }) => category === 'conflict') : undefined) ?? matches[0] ??
    (codeConflict ? { category: 'conflict', label: 'Geopolitical conflict', weight: 0.55, signal: 'conflict' } : null);
  if (!match) return null;
  const corroborated = codeConflict && match.category === 'conflict' && matches.includes(match);
  return {
    ...match,
    severity: score(match.weight + score(-tone / 20) * 0.2 + (corroborated ? 0.08 : 0)),
    confidence: score(matches.length ? 0.72 - 0.05 * (matches.length - 1) + (corroborated ? 0.18 : 0) : 0.58),
  };
}

function countries(values) {
  return [...new Set(values.filter((value) => /^[A-Z]{2}$/.test(value)))].slice(0, 4);
}

const hashHex = async (text, bytes) => Array.from(
  new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))).subarray(0, bytes),
  (byte) => byte.toString(16).padStart(2, '0')).join('');

async function makeFeed(gkg, exports, previous, history, clusterHistory, now) {
  const events = previous.filter(({ publishedAt }) => Date.parse(publishedAt) >= now - RETENTION);
  // Hashed story keys (including coverage clustered away) so the same URL never resurfaces within retention.
  const seen = new Map(Object.entries(history ?? {}).filter(([, time]) => time >= now - RETENTION));
  for (const { sourceUrl, publishedAt } of events) {
    const hash = await hashHex(storyKey(sourceUrl), 8);
    if (!seen.has(hash)) seen.set(hash, Date.parse(publishedAt));
  }
  const ids = new Set(events.map(({ id }) => id));
  // Last emitted time per category/signal/primary-region; related coverage within a rolling window is suppressed.
  const clusters = new Map(Object.entries(clusterHistory ?? {}).filter(([, time]) => time >= now - CLUSTER_WINDOW - SKEW));
  const coded = new Map();
  for (const row of exports.split('\n')) {
    const fields = row.trimEnd().split('\t');
    if (fields.length !== 61 || !/^(?:18|19|20)\d{1,2}$/.test(fields[26])) continue;
    const sourceUrl = sourceLink(fields[60]);
    if (sourceUrl) coded.set(storyKey(sourceUrl), { sourceUrl, fields });
  }

  async function add(sourceUrl, stamp, themes, tone, regions, eventCode) {
    const time = dateFromStamp(stamp);
    if (!Number.isFinite(time) || time > now + SKEW || time < now - RETENTION) return;
    const key = await hashHex(storyKey(sourceUrl), 8);
    if (seen.has(key)) return;
    const match = classify(themes, eventCode, Number.isFinite(tone) ? tone : 0);
    if (!match) return;
    const { category, label, severity, confidence, signal } = match;
    const at = Math.min(time, now);
    seen.set(key, at);
    if (regions.length) {
      const cluster = `${category}:${signal}:${regions[0]}`;
      const last = clusters.get(cluster);
      if (last !== undefined && Math.abs(at - last) < CLUSTER_WINDOW) return;
      clusters.set(cluster, at);
    }
    const id = `gdelt-${await hashHex(storyKey(sourceUrl), 12)}`;
    if (ids.has(id)) return;
    ids.add(id);
    events.push({
      id, category, severity, regions, confidence,
      title: `${label} coverage`,
      summary: `GDELT tagged recent coverage about ${label.toLowerCase()}. Open the source for context.`,
      sourceUrl,
      publishedAt: new Date(at).toISOString(),
    });
  }

  for (const row of gkg.split('\n')) {
    const fields = row.split('\t', 16);
    if (fields.length !== 16 || fields[2] !== '1') continue;
    const sourceUrl = sourceLink(fields[4]);
    if (!sourceUrl) continue;
    const code = coded.get(storyKey(sourceUrl))?.fields;
    const regions = countries([code?.[53], ...fields[9].split(';').map((place) => place.split('#', 4)[2])]);
    await add(sourceUrl, fields[1], fields[7].split(';'), parseFloat(fields[15]), regions, code?.[26]);
  }
  for (const { sourceUrl, fields } of coded.values()) {
    await add(sourceUrl, fields[59], [], Number(fields[34]), countries([fields[53], fields[37], fields[45]]), fields[26]);
  }
  events.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt) || b.severity - a.severity || a.id.localeCompare(b.id));
  const kept = Object.fromEntries([...seen].sort((a, b) => b[1] - a[1]).slice(0, HISTORY_LIMIT));
  return {
    feed: { generatedAt: new Date(now).toISOString(), attribution: ATTRIBUTION, events: events.slice(0, 50) },
    history: kept,
    clusters: Object.fromEntries(clusters),
  };
}

async function download(url, fetchImpl) {
  const response = await fetchImpl(url, { redirect: 'error', signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`GDELT input returned HTTP ${response.status}`);
  return response;
}

function manifestFiles(text) {
  const files = new Map();
  for (const line of text.trim().split(/\r?\n/)) {
    const match = /^(\d+)\s+[a-f0-9]{32}\s+https?:\/\/data\.gdeltproject\.org\/gdeltv2\/((\d{14})\.(export\.CSV|gkg\.csv)\.zip)$/.exec(line);
    if (!match) continue;
    const [, size, name, stamp, kind] = match;
    if (Number(size) > 8 * 1024 * 1024) throw new Error('GDELT archive exceeds the download budget');
    files.set(kind, { size: Number(size), name, stamp });
  }
  const gkg = files.get('gkg.csv');
  const exports = files.get('export.CSV');
  if (!gkg || !exports || gkg.stamp !== exports.stamp) throw new Error('GDELT snapshot manifest is incomplete');
  return { gkg, exports };
}

async function zipPrefix(file, limit, fetchImpl) {
  const response = await download(ARCHIVES + file.name, fetchImpl);
  if (Number(response.headers.get('Content-Length')) !== file.size) throw new Error('Unexpected GDELT archive length');
  const buffer = await response.arrayBuffer();
  if (buffer.byteLength !== file.size || file.size < 30) throw new Error('Incomplete GDELT archive');
  const header = new DataView(buffer);
  const start = 30 + header.getUint16(26, true) + header.getUint16(28, true);
  const end = start + header.getUint32(18, true);
  if (header.getUint32(0, true) !== 0x04034b50 || (header.getUint16(6, true) & ~0x800) ||
      header.getUint16(8, true) !== 8 || end > buffer.byteLength || end <= start) {
    throw new Error('Unsupported GDELT ZIP entry');
  }
  let offset = start;
  const compressed = new ReadableStream({
    pull(controller) {
      const next = Math.min(offset + 8192, end);
      controller.enqueue(new Uint8Array(buffer, offset, next - offset));
      offset = next;
      if (offset === end) controller.close();
    },
  });
  const reader = compressed.pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const prefix = new Uint8Array(limit);
  let length = 0;
  try {
    while (length < limit) {
      const { done, value } = await reader.read();
      if (done) return new TextDecoder().decode(prefix.subarray(0, length));
      const part = value.subarray(0, limit - length);
      prefix.set(part, length);
      length += part.length;
    }
  } finally {
    await reader.cancel();
  }
  const text = new TextDecoder().decode(prefix);
  return text.slice(0, text.lastIndexOf('\n') + 1);
}

export async function refreshFeed(env, now = Date.now(), fetchImpl = fetch) {
  const [current, response] = await Promise.all([env.NEWS_FEED.get(KEY, 'json'), download(MANIFEST, fetchImpl)]);
  const manifest = await response.text();
  if (manifest.length > 2048) throw new Error('GDELT snapshot manifest exceeds the size limit');
  const { gkg, exports } = manifestFiles(manifest);
  const batch = dateFromStamp(gkg.stamp);
  if (!Number.isFinite(batch) || batch > now + SKEW || now - batch >= MAX_AGE) throw new Error('GDELT snapshot is not current');
  if (current && current.batch >= batch) return;
  const [themes, codes] = await Promise.all([
    zipPrefix(gkg, 512 * 1024, fetchImpl),
    zipPrefix(exports, 256 * 1024, fetchImpl),
  ]);
  const { feed, history, clusters } = await makeFeed(
    themes, codes, current?.feed.events ?? [], current?.history, current?.clusters, now);
  // KV has no compare-and-swap; re-check so a slow run never replaces a newer snapshot.
  const latest = await env.NEWS_FEED.get(KEY, 'json');
  if (latest && latest.batch >= batch) return;
  await env.NEWS_FEED.put(KEY, JSON.stringify({ batch, feed, history, clusters }));
}

export default {
  async fetch(request, env) {
    const headers = { 'Cache-Control': 'no-store', Vary: 'Origin' };
    const origin = request.headers.get('Origin');
    if (ORIGINS.has(origin)) headers['Access-Control-Allow-Origin'] = origin;
    if (new URL(request.url).pathname !== '/feed') {
      return Response.json({ error: 'not_found' }, { status: 404, headers });
    }
    if (request.method !== 'GET') {
      return Response.json({ error: 'method_not_allowed' }, { status: 405, headers: { ...headers, Allow: 'GET' } });
    }
    try {
      const state = await env.NEWS_FEED.get(KEY, 'json');
      const remaining = state ? Math.floor((state.batch + MAX_AGE - Date.now()) / 1000) : 0;
      if (remaining > 0) {
        return Response.json(state.feed, {
          headers: { ...headers, 'Cache-Control': `public, max-age=${Math.min(60, remaining)}` },
        });
      }
    } catch (error) {
      console.error('News feed KV read failed', error);
    }
    return Response.json({ error: 'feed_unavailable' }, { status: 503, headers });
  },
  scheduled(_controller, env, ctx) {
    ctx.waitUntil(refreshFeed(env));
  },
};
