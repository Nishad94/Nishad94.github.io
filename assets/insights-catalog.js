// nishad.events.v1: the single shared allowlist for the Insights tracker
// (assets/insights.js) and the collector Worker (worker/insights-worker.js).
// Anything not listed here is dropped by both sides. Keep it coarse: no
// typed text, no URLs beyond the approved page path, no device models.

export const EVENT_SCHEMA = 'nishad.events.v1';
export const REPORT_SCHEMA = 'nishad.insights-report.v1';
export const PUBLIC_SCHEMA = 'nishad.insights-public.v1';

export const ALLOWED_ORIGINS = Object.freeze(['https://nishad.ai', 'http://127.0.0.1:8000']);
export const PRODUCTION_ORIGIN = 'https://nishad.ai';
// The local preview origin sends with ?dry=1 so development never writes events.
export const PREVIEW_ORIGIN = 'http://127.0.0.1:8000';

export const LIMITS = Object.freeze({
  maxBodyBytes: 16384,
  maxEvents: 50,
  maxEngageSeconds: 3600,
  maxExitSeconds: 21600,
  sessionTimeoutMs: 30 * 60 * 1000,
  visitorLifetimeMs: 90 * 24 * 60 * 60 * 1000,
  activeWindowMs: 30 * 1000,
  flushIntervalMs: 60 * 1000,
  maxQueuedEvents: 40
});

export const STORAGE_KEYS = Object.freeze({
  choice: 'nishad_insights_choice',
  visitor: 'nishad_insights_visitor',
  session: 'nishad_insights_session',
  owner: 'nishad_insights_owner',
  legacyConsent: 'nishad_metrics_consent',
  legacyVisitor: 'nishad_metrics_daily'
});

// 'on' = explicit allow (also accepts the EU/EEA/UK/CH prompt), 'anon' = counted
// without any stored identifier, 'off' = nothing is sent.
export const CHOICES = Object.freeze(['on', 'anon', 'off']);
export const TIERS = Object.freeze(['default', 'required']);
export const CONSENT_STATES = Object.freeze(['default', 'granted', 'anon']);

export const EVENTS = Object.freeze([
  'page_view', 'section_view', 'engage', 'read_depth', 'cta', 'terminal_cmd',
  'game_start', 'game_milestone', 'game_heartbeat', 'game_end', 'exit'
]);

export const HOME_SECTIONS = Object.freeze(['home', 'story', 'lore', 'music', 'work', 'activity', 'shell', 'control']);
export const SECTIONS = Object.freeze([...HOME_SECTIONS, 'blog', 'article', 'game', 'studio']);

// Games. Ids are lowercase kebab-case and never renamed or reordered after they
// ship. `funnel` is ordered (furthest step reached = drop-off point), `features`
// are unordered "loved feature" ids, `modes` are allowlisted game_start modes
// ('default' is always accepted). Placeholder funnels are replaced by each game's real
// steps; code and tests must read ids from here, never hard-code them.
const defineGame = (label, page, modes, funnel = ['started', 'progressed', 'finished'], features = []) => Object.freeze({
  label, page, modes: Object.freeze(modes), funnel: Object.freeze(funnel), features: Object.freeze(features)
});
export const GAMES = Object.freeze({
  fogsplit: defineGame('FOGSPLIT', '/fogsplit/', ['sf', 'nyc', 'pune', 'stadium'], [
    'first-interaction', 'first-oddity', 'story-opened', 'lark-met', 'tide-board-read',
    'missing-fog-complete', 'first-companion', 'ferry-badge', 'side-quest-complete', 'sf-chapter-complete'
  ], [
    'city-sf', 'city-nyc', 'city-pune', 'city-stadium', 'interior-golden-gate-bridge', 'interior-shaniwar-wada',
    'gateway-tour', 'fogdex-opened', 'battle-started', 'golf-finished', 'cycling-started', 'cycling-finished',
    'daily-survey', 'subway-ride', 'locals-talk', 'sf-local-chat', 'credits-opened', 'multiplayer-joined',
    'camera-view', 'journal-opened'
  ]),
  sev1: defineGame('SEV-1', '/sev1/', ['default'], [
    'drive-in',
    'm1-see-the-pending', 'm1-read-the-journal', 'm1-ask-the-processor', 'm1-retry-same-key', 'm1-complete',
    'm2-read-the-gate-link', 'm2-check-the-cloud', 'm2-read-the-manifest', 'm2-do-the-math', 'm2-complete',
    'm3-unplug', 'm3-boot-trial', 'm3-money-trial', 'm3-complete'
  ], [
    'cutscene-skipped', 'intro-replayed', 'hint-used', 'guide-used', 'voice-replay', 'npc-chat', 'custom-arch-run',
    'notebook-opened', 'codex-opened', 'powerups-opened', 'save-game', 'save-loaded', 'persona-changed', 'fast-travel',
    'chapter-jump', 'phone-mode-toggled', 'voices-toggled', 'audio-muted'
  ]),
  sev2: defineGame('SEV-2', '/sev2/', ['pune', 'sf', 'nyc', 'spire', 'penthouse'], [
    'citadel-entered', 'ide-opened', 'first-code-run',
    'rate-limiter-solved', 'atrium-deck-cleared', 'gate-1-open',
    'acid-lab-passed', 'ledger-solved', 'gate-2-open',
    'exchange-lab-passed', 'order-book-solved', 'gate-3-open',
    'dr-lab-passed', 'fraud-ring-solved', 'gate-4-open',
    'dossier-opened'
  ], [
    'wing-sf', 'wing-nyc', 'wing-spire', 'wing-penthouse', 'chaos-lab-run', 'code-review', 'design-review',
    'interviewer-ask', 'hint-used', 'reference-viewed', 'guide-used', 'voice-replay', 'npc-chat',
    'bonus-challenge-solved', 'bonus-deck-cleared', 'save-run', 'save-loaded', 'fast-travel'
  ]),
  'night-shift': defineGame('Night Shift', '/night-shift/', ['case-001'], [
    'shift-started', 'investigation-begun', 'first-exhibit', 'first-handover', 'all-exhibits', 'all-handovers',
    'report-opened', 'case-solved', 'follow-up-revealed'
  ], [
    'crew-local-human', 'crew-unstaffed', 'notebook-opened', 'camera-toggled', 'tap-to-walk', 'broad-probe',
    'local-human-brief', 'report-misdiagnosis', 'new-shift'
  ])
});
export const GAME_END_REASONS = Object.freeze(['complete', 'quit', 'fail', 'restart']);

export const PAGES = Object.freeze({
  '/': Object.freeze({ section: 'home', kind: 'site' }),
  '/blog/': Object.freeze({ section: 'blog', kind: 'site' }),
  '/fogsplit/': Object.freeze({ section: 'game', kind: 'game', game: 'fogsplit' }),
  '/sev1/': Object.freeze({ section: 'game', kind: 'game', game: 'sev1' }),
  '/sev2/': Object.freeze({ section: 'game', kind: 'game', game: 'sev2' }),
  '/night-shift/': Object.freeze({ section: 'game', kind: 'game', game: 'night-shift' }),
  '/studio/': Object.freeze({ section: 'studio', kind: 'app' })
});
export const BLOG_POST_PATTERN = /^\/blog\/[a-z0-9]+(?:-[a-z0-9]+)*\/$/;
export const MAX_PAGE_LENGTH = 120;

// Allowlisted click targets. Mark links with data-insights-cta="<id>".
export const CTAS = Object.freeze({
  'nav-blog': 'Top nav: Blog',
  'nav-game': 'Top nav: Game (FOGSPLIT)',
  'hero-blog': 'Home hero: technical blog',
  'home-writing-post': 'Home: blog post card',
  'home-writing-all': 'Home: all blog posts',
  'home-blog-cta': 'Home: blog banner',
  'story-blog-cta': 'Story: blog banner',
  'story-proof-post': 'Story: build receipt post',
  'work-fogsplit': 'Work: FOGSPLIT',
  'work-sev1': 'Work: SEV-1',
  'work-sev2': 'Work: SEV-2',
  'work-github': 'Work: GitHub profile',
  'work-issues': 'Work: issue tracker',
  'activity-commits': 'Activity: commits on GitHub'
});

// Terminal command names only. Free text maps to 'ai_prompt'; typed text is never sent.
export const TERMINAL_COMMANDS = Object.freeze([
  'spotify', 'vibe', 'help', 'conspiracy', 'gmail', '--mode', 'brief', 'summary', 'vc', 'founder',
  'investor', 'projects', 'architecture', 'contact', 'whoami', 'pwd', 'ls', 'cat', 'git', 'timeline',
  'branches', 'recruiter', 'github', 'linkedin', 'blog', 'open', 'echo', 'date', 'history', 'clear',
  'forget', 'sudo', 'rm', 'ssh', 'roulette', 'chaos', 'toffee', 'palette', 'matrix', 'trajectory',
  'interview', 'branch', 'roast', 'hype', 'exit', 'logout', 'key', 'login', 'usekey', 'lockdown',
  'clearkey', 'multiverse', 'ai_prompt'
]);

export const SOURCES = Object.freeze([
  'direct', 'search', 'instagram', 'x', 'threads', 'linkedin', 'github', 'reddit', 'hn',
  'facebook', 'youtube', 'other'
]);
// ?ref= and utm_source values, lowercased. Anything else is ignored.
export const REF_PARAM_SOURCES = Object.freeze({
  ig: 'instagram', instagram: 'instagram', x: 'x', threads: 'threads', linkedin: 'linkedin',
  github: 'github', reddit: 'reddit', hn: 'hn', other: 'other'
});
// Referrer hostname (exact or any subdomain) to source. Unknown external hosts are 'other'.
export const REFERRER_SOURCES = Object.freeze([
  ['instagram.com', 'instagram'], ['t.co', 'x'], ['x.com', 'x'], ['twitter.com', 'x'],
  ['threads.net', 'threads'], ['threads.com', 'threads'], ['linkedin.com', 'linkedin'], ['lnkd.in', 'linkedin'],
  ['github.com', 'github'], ['reddit.com', 'reddit'], ['news.ycombinator.com', 'hn'],
  ['facebook.com', 'facebook'], ['fb.com', 'facebook'], ['youtube.com', 'youtube'], ['youtu.be', 'youtube'],
  ['google.com', 'search'], ['bing.com', 'search'], ['duckduckgo.com', 'search'], ['search.yahoo.com', 'search'],
  ['ecosia.org', 'search'], ['search.brave.com', 'search'], ['kagi.com', 'search'], ['yandex.com', 'search'],
  ['baidu.com', 'search'], ['perplexity.ai', 'search'], ['chatgpt.com', 'search']
]);

export const DEVICES = Object.freeze(['phone', 'tablet', 'desktop']);
export const OS_FAMILIES = Object.freeze(['ios', 'ipados', 'android', 'windows', 'macos', 'linux', 'chromeos', 'other']);
export const IN_APP = Object.freeze(['instagram', 'facebook', 'linkedin', 'other', 'none']);
export const READ_DEPTHS = Object.freeze([25, 50, 75, 100]);

// EU member states, outermost regions with their own ISO codes, EEA, UK and Switzerland.
// Unknown or anonymised countries are treated as consent-required too.
export const CONSENT_REQUIRED_COUNTRIES = Object.freeze(new Set([
  'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV',
  'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE',
  'AX', 'GF', 'GP', 'MQ', 'RE', 'YT', 'MF',
  'IS', 'LI', 'NO', 'GB', 'CH'
]));

export function consentTier(country) {
  return typeof country === 'string' && /^[A-Z]{2}$/.test(country) && country !== 'XX' &&
    !CONSENT_REQUIRED_COUNTRIES.has(country) ? 'default' : 'required';
}

const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

export function normalizePath(pathname) {
  if (typeof pathname !== 'string' || !pathname.startsWith('/') || pathname.length > MAX_PAGE_LENGTH) return '';
  let path = pathname.replace(/\/index\.html$/, '/');
  if (!path.endsWith('/') && hasOwn(PAGES, path + '/')) path += '/';
  return path;
}

export function pageInfo(path) {
  if (typeof path !== 'string' || path.length > MAX_PAGE_LENGTH) return null;
  if (hasOwn(PAGES, path)) return { page: path, ...PAGES[path] };
  if (BLOG_POST_PATTERN.test(path)) return { page: path, section: 'article', kind: 'site' };
  return null;
}

export function isGame(game) {
  return typeof game === 'string' && hasOwn(GAMES, game);
}

export function isMode(game, mode) {
  return isGame(game) && typeof mode === 'string' && (mode === 'default' || GAMES[game].modes.includes(mode));
}

export function isFunnelStep(game, id) {
  return isGame(game) && typeof id === 'string' && GAMES[game].funnel.includes(id);
}

export function isFeature(game, id) {
  return isGame(game) && typeof id === 'string' && GAMES[game].features.includes(id);
}

// Milestones are funnel steps or feature ids.
export function isMilestone(game, milestone) {
  return isFunnelStep(game, milestone) || isFeature(game, milestone);
}

// Funnel position (0-based), or -1 when the id is not a funnel step.
export function funnelIndex(game, id) {
  return isFunnelStep(game, id) ? GAMES[game].funnel.indexOf(id) : -1;
}

export function referrerDomain(raw) {
  try {
    const url = new URL(raw);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return '';
    const host = url.hostname.toLowerCase().replace(/\.$/, '');
    if (host === 'nishad.ai' || host.endsWith('.nishad.ai') || host.length > 100 ||
        !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host)) return '';
    return host;
  } catch {
    return '';
  }
}

export function sourceFromReferrer(host) {
  if (!host) return '';
  for (const [suffix, source] of REFERRER_SOURCES) {
    if (host === suffix || host.endsWith('.' + suffix)) return source;
  }
  if (/^(?:www\.)?google\.[a-z.]{2,6}$/.test(host) || /^(?:www\.)?bing\.[a-z.]{2,6}$/.test(host)) return 'search';
  return 'other';
}

const CONTEXT_KEYS = ['page', 'device', 'os', 'inapp', 'source', 'ref', 'new', 'owner', 'consent'];
const EVENT_FIELDS = {
  page_view: ['sec'],
  section_view: ['sec'],
  engage: ['sec', 's'],
  read_depth: ['d'],
  cta: ['item'],
  terminal_cmd: ['item'],
  game_start: ['item', 'detail', 'r'],
  game_milestone: ['item', 'detail'],
  game_heartbeat: ['item', 's'],
  game_end: ['item', 'detail', 'last', 's'],
  exit: ['sec', 's', 'd', 'item', 'last']
};

const isId = value => typeof value === 'string' && /^[a-f0-9]{32}$/.test(value);
const isSeconds = (value, max) => Number.isInteger(value) && value >= 0 && value <= max;

// Returns a normalized event or null. Every field is checked against the allowlists.
export function normalizeEvent(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || typeof raw.n !== 'string' || !hasOwn(EVENT_FIELDS, raw.n)) return null;
  const allowed = EVENT_FIELDS[raw.n];
  if (Object.keys(raw).some(key => key !== 'n' && !allowed.includes(key))) return null;
  const event = { n: raw.n };
  const game = raw.item;
  switch (raw.n) {
    case 'page_view':
    case 'section_view':
      if (!SECTIONS.includes(raw.sec)) return null;
      event.sec = raw.sec;
      break;
    case 'engage':
      if (!SECTIONS.includes(raw.sec) || !isSeconds(raw.s, LIMITS.maxEngageSeconds) || raw.s < 1) return null;
      event.sec = raw.sec; event.s = raw.s;
      break;
    case 'read_depth':
      if (!READ_DEPTHS.includes(raw.d)) return null;
      event.d = raw.d;
      break;
    case 'cta':
      if (typeof raw.item !== 'string' || !hasOwn(CTAS, raw.item)) return null;
      event.item = raw.item;
      break;
    case 'terminal_cmd':
      if (!TERMINAL_COMMANDS.includes(raw.item)) return null;
      event.item = raw.item;
      break;
    case 'game_start':
      if (!isGame(game)) return null;
      if (raw.detail !== undefined && !isMode(game, raw.detail)) return null;
      if (raw.r !== undefined && typeof raw.r !== 'boolean') return null;
      event.item = game; event.detail = raw.detail || 'default'; event.r = raw.r === true;
      break;
    case 'game_milestone':
      if (!isMilestone(game, raw.detail)) return null;
      event.item = game; event.detail = raw.detail;
      break;
    case 'game_heartbeat':
      if (!isGame(game) || !isSeconds(raw.s, LIMITS.maxEngageSeconds) || raw.s < 1) return null;
      event.item = game; event.s = raw.s;
      break;
    case 'game_end':
      if (!isGame(game) || !GAME_END_REASONS.includes(raw.detail)) return null;
      if (raw.last !== undefined && raw.last !== '' && !isFunnelStep(game, raw.last)) return null;
      if (raw.s !== undefined && !isSeconds(raw.s, LIMITS.maxEngageSeconds)) return null;
      event.item = game; event.detail = raw.detail; event.last = raw.last || ''; event.s = raw.s || 0;
      break;
    case 'exit':
      if (!SECTIONS.includes(raw.sec) || !isSeconds(raw.s, LIMITS.maxExitSeconds) ||
          !(Number.isInteger(raw.d) && raw.d >= 0 && raw.d <= 100)) return null;
      if (raw.item !== undefined && raw.item !== '' && !isGame(raw.item)) return null;
      if (raw.last !== undefined && raw.last !== '' && !isFunnelStep(raw.item, raw.last)) return null;
      event.sec = raw.sec; event.s = raw.s; event.d = raw.d; event.item = raw.item || ''; event.last = raw.last || '';
      break;
    default:
      return null;
  }
  return event;
}

export function normalizeContext(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) ||
      Object.keys(raw).some(key => !CONTEXT_KEYS.includes(key))) return null;
  const info = pageInfo(raw.page);
  if (!info || !DEVICES.includes(raw.device) || !OS_FAMILIES.includes(raw.os) || !IN_APP.includes(raw.inapp) ||
      !SOURCES.includes(raw.source) || !CONSENT_STATES.includes(raw.consent) ||
      typeof raw.new !== 'boolean' || typeof raw.owner !== 'boolean' || typeof raw.ref !== 'string') return null;
  const ref = raw.ref ? referrerDomain('https://' + raw.ref + '/') : '';
  if (raw.ref && ref !== raw.ref) return null;
  return {
    page: info.page, device: raw.device, os: raw.os, inapp: raw.inapp, source: raw.source,
    ref, new: raw.new, owner: raw.owner, consent: raw.consent
  };
}

// Validates a whole nishad.events.v1 batch. Invalid individual events are
// dropped (counted in `dropped`); an invalid envelope rejects the batch.
export function validateBatch(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false, error: 'invalid_body' };
  if (Object.keys(body).some(key => !['v', 'sid', 'vid', 'ctx', 'events'].includes(key))) return { ok: false, error: 'unknown_field' };
  if (body.v !== EVENT_SCHEMA) return { ok: false, error: 'unsupported_schema' };
  if (!isId(body.sid)) return { ok: false, error: 'invalid_session' };
  if (body.vid !== undefined && !isId(body.vid)) return { ok: false, error: 'invalid_visitor' };
  const ctx = normalizeContext(body.ctx);
  if (!ctx) return { ok: false, error: 'invalid_context' };
  if (!Array.isArray(body.events) || body.events.length < 1 || body.events.length > LIMITS.maxEvents) {
    return { ok: false, error: 'invalid_events' };
  }
  const events = [];
  for (const raw of body.events) {
    const event = normalizeEvent(raw);
    if (event) events.push(event);
  }
  return { ok: true, sid: body.sid, vid: body.vid || '', ctx, events, dropped: body.events.length - events.length };
}
