// All prices and quantities represent fictional in-game credits and units.
// Quote options: events is feed.events; impacts is the saveable recordMarketImpact result;
// cityEvents accepts { id, category: 'fog'|'quest'|'startup'|'transit', atMs, severity: 0..1 }.
// Omit cityEvents for the shared UTC baseline; explicit city events can differ between saves.
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const ATTRIBUTION = Object.freeze({ name: 'GDELT Project', url: 'https://www.gdeltproject.org/' });
const NEWS_MAX_AGE = 4 * DAY;
const MAX_EVENTS = 32;
const IMPACT_MAX_AGE = 12 * HOUR;
const MAX_IMPACTS = 128;
const clamp = (n, min, max) => Math.max(min, Math.min(n, max));
const cents = n => Math.round(n * 100) / 100;
const validTime = n => Number.isSafeInteger(n) && n >= 0 && n <= 8.64e15;
const signPercent = n => `${n >= 0 ? '+' : ''}${(n * 100).toFixed(1)}%`;

export const MARKET_TICK_MS = MINUTE;
export const MARKET_HISTORY_RANGES = Object.freeze({ '1D': DAY, '1W': 7 * DAY, '1M': 30 * DAY });
export const MARKET_LIMITS = Object.freeze({
  perEvent: .035, perDay: .065, allNews: .09, localImpact: .075,
  breaker: .11, maxOrder: 100_000, maxCatchUpTicks: 12,
});

const asset = (id, name, kind, sector, basePrice, volatility, spread, depth) =>
  Object.freeze({ id, name, kind, sector, basePrice, volatility, spread, depth });

export const MARKET_ASSETS = Object.freeze([
  asset('fogweft-compute', 'Fogweft Compute', 'company', 'tech', 48, .029, .010, 170),
  asset('lumen-drift', 'Lumen Drift Systems', 'company', 'tech', 33, .037, .014, 95),
  asset('marrowglass-health', 'Marrowglass Health', 'company', 'health', 37, .026, .012, 140),
  asset('cinderkelp-power', 'Cinderkelp Power', 'company', 'energy', 52, .029, .009, 190),
  asset('quaymoss-grid', 'Quaymoss Grid', 'company', 'energy', 26, .035, .014, 100),
  asset('mistwing-transit', 'Mistwing Transit', 'company', 'travel', 29, .026, .010, 150),
  asset('sundrift-stays', 'Sundrift Stays', 'company', 'travel', 24, .031, .012, 120),
  asset('tidewicker-cargo', 'Tidewicker Cargo', 'company', 'shipping', 36, .027, .009, 160),
  asset('tinshoal-logistics', 'Tinshoal Logistics', 'company', 'shipping', 19, .034, .014, 105),
  asset('saltloom-goods', 'Saltloom Goods', 'company', 'consumer', 22, .025, .010, 150),
  asset('brinepetal-markets', 'Brinepetal Markets', 'company', 'consumer', 31, .025, .009, 180),
  asset('clockmoth-works', 'Clockmoth Works', 'company', 'tech', 12, .045, .018, 55),
  asset('fog-city-index', 'Fog City Index', 'index', 'broad', 100, .017, .005, 390),
  asset('collectible-index', 'Curio Shelf Index', 'index', 'collectibles', 100, .012, .014, 95),
  asset('energy-fund', 'Bay Ember Fund', 'fund', 'energy', 70, .021, .006, 295),
  asset('tech-fund', 'Bay Signal Fund', 'fund', 'tech', 75, .023, .006, 320),
  asset('travel-fund', 'Bay Passage Fund', 'fund', 'travel', 61, .019, .007, 255),
  asset('shipping-fund', 'Bay Wake Fund', 'fund', 'shipping', 64, .021, .007, 245),
  asset('consumer-fund', 'Bay Basket Fund', 'fund', 'consumer', 64, .017, .007, 265),
  asset('gold', 'Gold', 'commodity', 'gold', 80, .013, .007, 295),
  asset('crude-oil', 'Crude Oil', 'commodity', 'oil', 44, .026, .010, 210),
  asset('wheat', 'Wheat', 'commodity', 'wheat', 20, .021, .010, 195),
]);
const assetsById = new Map(MARKET_ASSETS.map(a => [a.id, a]));
const COMPANIES = MARKET_ASSETS.filter(a => a.kind === 'company');
const INDEX_SECTORS = ['tech', 'energy', 'travel', 'shipping', 'consumer', 'health'];

// Signed peak displacement by sector at maximum severity/confidence.
const NEWS_RULES = {
  conflict: { reason: 'Geopolitical tension', vol: .28, weights: { gold: .035, oil: .031, energy: .022, shipping: -.021, travel: -.031, broad: -.020, tech: -.018, consumer: -.012, wheat: .013 } },
  energy: { reason: 'Energy supply pressure', vol: .23, weights: { oil: .035, energy: .029, shipping: -.018, travel: -.022, consumer: -.013, broad: -.011 } },
  rates: { reason: 'Interest-rate uncertainty', vol: .21, weights: { tech: .035, broad: .023, consumer: .021, travel: .018, gold: .012, collectibles: .009 } },
  inflation: { reason: 'Inflation pressure', vol: .17, weights: { gold: .027, wheat: .021, oil: .018, consumer: -.026, tech: -.022, broad: -.017, collectibles: -.013 } },
  trade: { reason: 'Trade uncertainty', vol: .20, weights: { shipping: -.035, tech: -.018, consumer: -.019, broad: -.016, wheat: .021, gold: .013 } },
  disaster: { reason: 'Supply and travel disruption', vol: .25, weights: { travel: -.028, shipping: -.022, wheat: .025, gold: .017, broad: -.012, oil: .014 } },
  health: { reason: 'Public health uncertainty', vol: .22, weights: { health: .026, travel: -.035, consumer: -.020, broad: -.014, gold: .012 } },
  tech: { reason: 'Technology development', vol: .17, weights: { tech: .034, broad: .015, consumer: .009, collectibles: .010 } },
  election: { reason: 'Policy uncertainty', vol: .17, weights: { gold: .018, broad: -.014, tech: -.012, shipping: -.009 } },
};
export const MARKET_NEWS_CATEGORIES = Object.freeze(Object.keys(NEWS_RULES));
const CITY_RULES = {
  fog: { reason: 'Heavy bay fog', weights: { shipping: -.017, travel: -.015, collectibles: -.008 } },
  quest: { reason: 'A city project reached a milestone', weights: { consumer: .019, broad: .011, collectibles: .016 } },
  startup: { reason: 'Local startup milestone', weights: { tech: .022, broad: .010 } },
  transit: { reason: 'Local transit disruption', weights: { travel: -.024, consumer: -.012, oil: .012, broad: -.009 } },
};
const DECK = [
  ['energy', 'Maintenance at the Cinderkelp docks', 'Fuel deliveries in Fog City are running on a reduced schedule.'],
  ['tech', 'Fogweft trials a new cooling system', 'An in-game startup reported results from its prototype trial.'],
  ['rates', 'Fog City reserve cuts its policy rate', 'The fictional reserve announced a lower policy rate.'],
  ['trade', 'New paperwork slows Tinshoal cargo', 'Local carriers reported longer processing times in the simulation.'],
  ['disaster', 'A storm disrupts marshland freight', 'The city published a revised timetable for affected routes.'],
  ['health', 'Ferry clinics adjust their schedule', 'The fictional city health office announced temporary service changes.'],
  ['election', 'Fog City opens its policy consultation', 'The fictional council released its consultation timetable.'],
  ['inflation', 'Fog City reports higher input costs', 'The city’s simulated cost survey recorded an increase.'],
  ['conflict', 'Fictional coastal districts hold talks', 'Talks continued after a dispute over shipping access.'],
];

function seed(id, tick, channel) {
  let n = (tick ^ Math.trunc(tick / 0x100000000)) | 0;
  for (const c of `${id}:${channel}`) n = Math.imul(n ^ c.charCodeAt(0), 0x45d9f3b);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return ((n ^ (n >>> 16)) >>> 0) / 0x100000000;
}

function walk(id, tick) {
  // Interpolate finite, mean-reverting random walks at three UTC time scales.
  return [[15, .38], [360, .78], [1440, 1.65]].reduce((total, [step, scale]) => {
    const block = Math.floor(tick / step);
    const fraction = tick / step - block;
    let a = 0, b = 0;
    for (let lag = 0; lag < 9; lag++) {
      const weight = .72 ** lag;
      a += (seed(id, block - lag, step) * 2 - 1) * weight;
      b += (seed(id, block + 1 - lag, step) * 2 - 1) * weight;
    }
    return total + (a + (b - a) * fraction) * scale;
  }, 0);
}

function rateDirection(title) {
  const lower = /\b(?:rate cuts?|cuts? (?:its |the |policy )*(?:interest |policy )?rates?|lower(?:s|ed|ing)? (?:its |the )?(?:interest |policy )?rates?)\b/i.test(title);
  const higher = /\b(?:rate hikes?|hikes? (?:its |the |policy )*(?:interest |policy )?rates?|rais(?:e|es|ed|ing) (?:its |the )?(?:interest |policy )?rates?)\b/i.test(title);
  return lower === higher ? 0 : lower ? 1 : -1;
}

export function marketNewsEffects(event) {
  if (!Object.hasOwn(NEWS_RULES, event?.category)) return [];
  const rule = NEWS_RULES[event.category];
  const direction = event.category === 'rates' ? rateDirection(event.title) : 1;
  if (!Number.isFinite(event.severity) || !Number.isFinite(event.confidence)) return [];
  const effect = clamp(event.severity, 0, 1) * clamp(event.confidence, 0, 1);
  return MARKET_ASSETS.flatMap(a => {
    const peakChange = (rule.weights[a.sector] || 0) * direction * effect * regionWeight(event.regions, a.sector);
    return peakChange ? [{ assetId: a.id, peakChange }] : [];
  });
}

const REGIONAL_EXPOSURE = {
  UK: ['travel', 'shipping', 'broad'],
  CH: ['tech', 'shipping', 'consumer', 'wheat'],
  RS: ['energy', 'oil', 'wheat', 'gold'],
  IS: ['energy', 'oil', 'shipping', 'gold'],
};

function regionWeight(regions, sector) {
  if (!Array.isArray(regions)) return .75;
  if (regions.includes('US')) return 1;
  return regions.some(code => Object.hasOwn(REGIONAL_EXPOSURE, code) && REGIONAL_EXPOSURE[code].includes(sector)) ? .9 : .75;
}

function timestamp(value) {
  const n = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(value)
    ? Date.parse(value) : value;
  if (!validTime(n)) return null;
  const iso = new Date(n).toISOString();
  if (typeof value === 'string' && value.slice(0, 19) !== iso.slice(0, 19)) return null;
  return n;
}

function httpsUrl(value) {
  if (typeof value !== 'string' || value.length > 2048 || !/^https:\/\//i.test(value) || /[\s\\\u0000-\u001f]/u.test(value)) return null;
  try {
    const url = new URL(value);
    if (url.username || url.password || !/^(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]*$/i.test(url.hostname) ||
      /\.(?:local|localhost|internal|test|invalid)$/i.test(url.hostname)) return null;
    return url.href;
  } catch { return null; }
}

function cleanText(value, limit) {
  if (typeof value !== 'string' || /[<>\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(value)) return null;
  const text = value.trim();
  return text && text.length <= limit ? text : null;
}

function normalizeEvent(raw, allowFictional) {
  if (!raw || typeof raw.id !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9:_-]{0,95}$/.test(raw.id) ||
    !Object.hasOwn(NEWS_RULES, raw.category) || !Number.isFinite(raw.severity) || raw.severity < 0 || raw.severity > 1 ||
    !Number.isFinite(raw.confidence) || raw.confidence < 0 || raw.confidence > 1 ||
    !Array.isArray(raw.regions) || raw.regions.length > 8) return null;
  const publishedAt = timestamp(raw.publishedAt);
  const title = cleanText(raw.title, 140);
  const summary = cleanText(raw.summary, 400);
  const regions = Array.from(raw.regions);
  const fictional = allowFictional && raw.fictional === true && raw.sourceUrl === null;
  const sourceUrl = fictional ? null : httpsUrl(raw.sourceUrl);
  if (publishedAt === null || !title || !summary || (!fictional && !sourceUrl) ||
    regions.some(r => typeof r !== 'string' || !/^[A-Z]{2}$/.test(r))) return null;
  return { id: raw.id, category: raw.category, severity: raw.severity, regions: [...new Set(regions)].sort(),
    confidence: raw.confidence, title, summary, sourceUrl, publishedAt: new Date(publishedAt).toISOString(), fictional };
}

function newsEvents(raw, allowFictional, atMs, latestMs = atMs) {
  if (!Array.isArray(raw) || raw.length > 256) return [];
  const unique = new Map();
  for (const item of raw) {
    const event = normalizeEvent(item, allowFictional);
    if (!event) continue;
    const time = Date.parse(event.publishedAt);
    if (time > latestMs || atMs - time >= NEWS_MAX_AGE) continue;
    const key = `${event.fictional}:${event.id}`;
    const previous = unique.get(key);
    if (!previous || JSON.stringify(event) < JSON.stringify(previous)) unique.set(key, event);
  }
  return [...unique.values()].sort((a, b) => a.publishedAt < b.publishedAt ? 1 :
    a.publishedAt > b.publishedAt ? -1 : a.id < b.id ? -1 : a.id > b.id ? 1 : Number(a.fictional) - Number(b.fictional)).slice(0, MAX_EVENTS);
}

// Accepts epoch-ms or ISO UTC timestamps; returns canonical ISO UTC strings and trusted attribution.
export function parseMarketNews(payload, atMs = Date.now()) {
  const generatedAt = timestamp(payload?.generatedAt);
  if (!validTime(atMs) || generatedAt === null || generatedAt > atMs ||
    atMs - generatedAt >= NEWS_MAX_AGE || payload.attribution?.name !== ATTRIBUTION.name ||
    payload.attribution?.url !== ATTRIBUTION.url) return null;
  const events = newsEvents(payload.events, false, atMs, generatedAt);
  if (!events.length) return null;
  return { kind: 'real', generatedAt: new Date(generatedAt).toISOString(), attribution: ATTRIBUTION, events };
}

export function fictionalNews(atMs) {
  if (!validTime(atMs)) throw new RangeError('Expected a UTC timestamp in milliseconds');
  const day = Math.floor(atMs / DAY);
  const events = Array.from({ length: Math.min(4, day + 1) }, (_, i) => {
    const d = day - i;
    const [category, title, summary] = DECK[d % DECK.length];
    return { id: `fog-deck-${d}`, category, severity: .72, regions: ['US'], confidence: 1, title,
      summary, sourceUrl: null, publishedAt: new Date(d * DAY).toISOString(), fictional: true };
  });
  return { kind: 'fictional', generatedAt: events[0].publishedAt, attribution: null, events };
}

async function readMarketFeed(response) {
  if (!response.ok || !response.body || Number(response.headers.get('content-length')) > 96_000) return null;
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let text = '', bytes = 0, done = false;
  try {
    while (!done) {
      const part = await reader.read();
      done = part.done;
      if (done) break;
      bytes += part.value.byteLength;
      if (bytes > 96_000) return null;
      text += decoder.decode(part.value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } finally {
    if (!done) void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export async function fetchMarketNews(endpoint, { enabled = true, atMs = Date.now(),
  fetchImpl = globalThis.fetch, timeoutMs = 2500 } = {}) {
  const fallback = fictionalNews(atMs);
  const url = enabled && httpsUrl(endpoint);
  if (!url || typeof fetchImpl !== 'function') return fallback;
  const controller = new AbortController();
  let timer;
  try {
    const deadline = new Promise(resolve => {
      timer = setTimeout(() => { controller.abort(); resolve(null); },
        Number.isFinite(timeoutMs) ? clamp(timeoutMs, 1, 10_000) : 2500);
    });
    const task = (async () => {
      const response = await fetchImpl(url, {
        method: 'GET', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
        headers: { Accept: 'application/json' }, signal: controller.signal,
      });
      return parseMarketNews(await readMarketFeed(response), atMs);
    })();
    return (await Promise.race([task, deadline])) ?? fallback;
  } catch { return fallback; }
  finally { clearTimeout(timer); }
}

function newsAt(asset, atMs, events) {
  const reasons = [];
  const days = new Map();
  let volatility = 0;
  for (const event of newsEvents(events, true, atMs)) {
    const p = Date.parse(event.publishedAt);
    const age = atMs - p;
    const envelope = Math.min(1, age / (3 * HOUR)) * 2 ** (-Math.max(0, age - 3 * HOUR) / DAY);
    const rule = NEWS_RULES[event.category];
    const rate = event.category === 'rates' ? rateDirection(event.title) : 1;
    const intensity = event.severity * event.confidence * regionWeight(event.regions, asset.sector) * envelope;
    volatility += rule.vol * intensity;
    const change = clamp((rule.weights[asset.sector] || 0) * rate * intensity, -MARKET_LIMITS.perEvent, MARKET_LIMITS.perEvent);
    if (!change) continue;
    const day = Math.floor(p / DAY);
    days.set(day, (days.get(day) || 0) + Math.abs(change));
    reasons.push({ id: event.id, day, category: event.category, kind: event.fictional ? 'fictional' : 'real',
      title: rate && event.category === 'rates' ? (rate > 0 ? 'Interest-rate cut' : 'Interest-rate increase') : rule.reason, change });
  }
  let gross = 0;
  for (const reason of reasons) {
    reason.change *= Math.min(1, MARKET_LIMITS.perDay / days.get(reason.day));
    gross += Math.abs(reason.change);
  }
  const scale = gross ? Math.min(1, MARKET_LIMITS.allNews / gross) : 1;
  for (const reason of reasons) {
    delete reason.day;
    reason.change *= scale;
  }
  return { change: reasons.reduce((sum, r) => sum + r.change, 0), volatility: Math.min(.65, volatility), reasons };
}

export const MARKET_NPC_ARCHETYPES = Object.freeze(['momentum', 'value', 'panic', 'dip-buyer']);

function baseline(a, atMs, cityEvents) {
  const tick = Math.floor(atMs / MINUTE);
  const day = Math.floor(atMs / DAY);
  const dayFraction = (atMs % DAY) / DAY;
  const regime = .72 + .9 * (seed(a.sector, day, 'regime') * dayFraction + seed(a.sector, day - 1, 'regime') * (1 - dayFraction));
  const factor = t => a.sector === 'broad'
    ? .25 * walk(a.id, t) + .75 * INDEX_SECTORS.reduce((sum, s) => sum + walk(`sector-${s}`, t), 0) / INDEX_SECTORS.length
    : walk(a.id, t) * (a.kind === 'fund' ? .35 : .65) +
      walk(`sector-${a.sector}`, t) * (a.kind === 'fund' ? .65 : .35);
  const displacement = t => factor(t) * regime * a.volatility + walk('bay', t) * (a.sector === 'broad' ? .013 : .007);
  const level = displacement(tick);
  const recent = level - displacement(tick - 45);
  const npcFlow = {
    momentum: clamp(recent * .18, -.009, .009),
    value: clamp(-level * .11, -.010, .010),
    panic: clamp((recent + .008) * .45, -.015, 0),
    'dip-buyer': clamp((-recent - .004) * .2, 0, .010),
  };
  const cycle = Math.floor(day / 4);
  const target = COMPANIES[Math.floor(seed('scammers', cycle, 'target') * COMPANIES.length)];
  const phase = (atMs - cycle * 4 * DAY) / HOUR;
  const scam = a === target && phase >= 8 && phase < 36;
  const pump = scam ? (phase < 17 ? .038 * (phase - 8) / 9 :
    phase < 20 ? .038 - .063 * (phase - 17) / 3 : -.025 * (36 - phase) / 16) : 0;
  const reasons = [];
  let cityChange = 0;
  const decks = Object.keys(CITY_RULES);
  const city = [day - 1, day].filter(d => d >= 0).map(d => ({
    id: `city-${d}`, category: decks[Math.floor(seed('city', d, 'event') * decks.length)],
    atMs: d * DAY + 5 * HOUR, severity: .65,
  }));
  if (Array.isArray(cityEvents)) city.push(...cityEvents.slice(0, 32));
  const seen = new Set();
  for (const e of city) {
    if (!e || typeof e.id !== 'string' || !Object.hasOwn(CITY_RULES, e.category) ||
      !validTime(e.atMs) || !Number.isFinite(e.severity) || seen.has(e.id)) continue;
    const age = (atMs - e.atMs) / HOUR;
    if (age <= 0 || age >= 18) continue;
    seen.add(e.id);
    const rule = CITY_RULES[e.category];
    const change = (rule.weights[a.sector] || 0) * clamp(e.severity, 0, 1) *
      (age < 1 ? age : (18 - age) / 17);
    if (change) reasons.push({ id: e.id, category: e.category, kind: 'city', title: rule.reason, change });
    cityChange += change;
  }
  const grossCity = reasons.reduce((sum, r) => sum + Math.abs(r.change), 0);
  const scale = grossCity ? Math.min(1, .04 / grossCity) : 1;
  for (const reason of reasons) reason.change *= scale;
  if (pump) reasons.push({ id: `scam-${cycle}`, category: 'scam', kind: 'city',
    title: phase < 17 ? 'Unverified fictional promotion' : 'Fictional promotion unwinds', change: pump });
  return { change: level + Object.values(npcFlow).reduce((sum, n) => sum + n, 0) + pump + cityChange * scale,
    regime, reasons, npcFlow, scamPhase: scam ? (phase < 17 ? 'promotion' : 'unwind') : null };
}

function impactAt(assetId, atMs, impacts) {
  if (!Array.isArray(impacts)) return 0;
  const change = impacts.slice(-MAX_IMPACTS).reduce((sum, impact) => {
    if (impact?.assetId !== assetId || !validTime(impact.atMs) || !Number.isFinite(impact.fraction)) return sum;
    const age = atMs - impact.atMs;
    if (age < 0 || age >= IMPACT_MAX_AGE) return sum;
    return sum + clamp(impact.fraction, -.045, .045) * 2 ** (-age / (1.5 * HOUR));
  }, 0);
  return clamp(change, -MARKET_LIMITS.localImpact, MARKET_LIMITS.localImpact);
}

// `hour` is the caller's in-game clock in fractional hours; omitted means regular.
export function marketSession(hour = 12) {
  if (!Number.isFinite(hour) || hour < 0 || hour >= 24) return 'closed';
  return hour < 7 || hour >= 20 ? 'closed' : hour < 9.5 ? 'pre' : hour < 16 ? 'regular' : 'post';
}

export function marketQuote(assetId, atMs, { events = [], impacts = [], hour,
  cityEvents = [] } = {}) {
  const a = assetsById.get(assetId);
  if (!a || !validTime(atMs)) return null;
  const sharedTime = Math.floor(atMs / MINUTE) * MINUTE;
  const base = baseline(a, sharedTime, cityEvents);
  const news = newsAt(a, sharedTime, events);
  const session = marketSession(hour);
  const local = impactAt(assetId, atMs, impacts);
  const baselineMid = cents(a.basePrice * clamp(1 + base.change + news.change, .5, 1.5));
  const mid = cents(baselineMid * (1 + local));
  const referenceAt = Math.floor(atMs / DAY) * DAY;
  const ref = baseline(a, referenceAt, cityEvents);
  const referenceMid = cents(a.basePrice * clamp(1 + ref.change + newsAt(a, referenceAt, events).change, .5, 1.5));
  const dayChange = (mid - referenceMid) / referenceMid;
  const halted = Math.abs(dayChange) >= MARKET_LIMITS.breaker;
  const volatility = a.volatility * base.regime * (1 + news.volatility + (base.scamPhase ? .65 : 0) + 4 * Math.abs(local));
  const liquidity = session === 'regular' ? 1 : session === 'closed' ? .35 : .55;
  const halfSpread = a.spread * (1 + volatility * 20) / (2 * liquidity);
  // Local marks move, but a player's own impact cannot improve their opposite-side touch.
  const bid = Math.min(mid - .01, Math.min(mid, baselineMid) * (1 - halfSpread));
  const ask = Math.max(mid + .01, Math.max(mid, baselineMid) * (1 + halfSpread));
  const reasons = [...base.reasons, ...news.reasons];
  if (local) reasons.push({ id: 'local-orders', category: 'orders', kind: 'local', title: 'Local order flow', change: local });
  return {
    assetId, atMs, session, halted, tradable: session !== 'closed' && !halted,
    mid, baselineMid, bid: cents(bid), ask: cents(ask), spread: cents(ask - bid),
    depth: Math.max(1, Math.floor(a.depth * liquidity / (1 + 8 * volatility))), volatility,
    dayChange, newsChange: news.change, localImpact: local, npcFlow: base.npcFlow, scamPhase: base.scamPhase,
    reasons: reasons.map(r => ({ ...r, text: `${a.name} ${signPercent(r.change)}: ${r.title}` })),
  };
}

export function marketFill(quote, side, quantity) {
  if (!quote?.tradable || !assetsById.has(quote.assetId) || !validTime(quote.atMs) ||
      (side !== 'buy' && side !== 'sell') || !Number.isInteger(quantity) ||
      quantity < 1 || quantity > MARKET_LIMITS.maxOrder) return null;
  const touch = side === 'buy' ? quote.ask : quote.bid;
  if (!Number.isFinite(touch) || touch <= 0 || !Number.isInteger(quote.depth) || quote.depth < 1) return null;
  // First level fills at the touch; four progressively worse levels cap price impact.
  const overflow = Math.max(0, quantity - quote.depth);
  let weighted = 0;
  for (let level = 1; level <= 4; level++) {
    const size = level === 4 ? Math.max(0, overflow - (level - 1) * quote.depth)
      : clamp(overflow - (level - 1) * quote.depth, 0, quote.depth);
    weighted += size * level * .025;
  }
  const direction = side === 'buy' ? 1 : -1;
  const price = cents(touch * (1 + direction * weighted / quantity));
  return { assetId: quote.assetId, atMs: quote.atMs, side, quantity, price,
    total: cents(price * quantity), slippage: cents(Math.abs(price - touch)) };
}

// Apply only after the caller's ledger transaction succeeds. Neither input is mutated.
export function recordMarketImpact(impacts, quote, side, quantity) {
  const previous = Array.isArray(impacts) ? impacts : [];
  const fill = marketFill(quote, side, quantity);
  if (!fill) return previous;
  const fraction = Math.min(.045, .014 * Math.sqrt(quantity / quote.depth)) * (side === 'buy' ? 1 : -1);
  return [...previous.slice(-MAX_IMPACTS).filter(i => validTime(i?.atMs) && i.atMs <= quote.atMs &&
    quote.atMs - i.atMs <= MARKET_HISTORY_RANGES['1M'] + IMPACT_MAX_AGE),
  { assetId: quote.assetId, atMs: quote.atMs, fraction }].slice(-MAX_IMPACTS);
}

export function marketHistory(assetId, atMs, range = '1D', { sampleCount = 49, ...options } = {}) {
  if (!assetsById.has(assetId) || !validTime(atMs) || !Object.hasOwn(MARKET_HISTORY_RANGES, range)) return [];
  const start = Math.max(0, atMs - MARKET_HISTORY_RANGES[range]);
  const count = Math.min(atMs - start + 1, Number.isInteger(sampleCount) ? clamp(sampleCount, 2, 128) : 49);
  return Array.from({ length: count }, (_, i) => {
    const time = count === 1 ? atMs : start + Math.round((atMs - start) * i / (count - 1));
    const { mid, baselineMid } = marketQuote(assetId, time, options);
    return { atMs: time, mid, baselineMid };
  });
}

// Returns only recent tick boundaries; callers can render a fresh quote after any pause.
export function marketCatchUp(fromMs, toMs) {
  if (!validTime(fromMs) || !validTime(toMs) || toMs <= fromMs) return [];
  const last = Math.floor(toMs / MINUTE);
  const first = Math.max(Math.floor(fromMs / MINUTE) + 1, last - MARKET_LIMITS.maxCatchUpTicks + 1);
  return Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => (first + i) * MINUTE);
}
