const quarter = 15 * 60000;

export function groupEvents(events, { minutes, scope, end, before = Infinity }) {
  const buckets = new Map();
  let eventCount = 0;
  let prodCount = 0;
  for (const event of events) {
    if (event.ts < end - minutes * 60000 || event.ts > end || (scope === 'prod' && event.type !== 'prod')) continue;
    eventCount++;
    if (event.type === 'prod') prodCount++;
    const start = Math.floor(event.ts / quarter) * quarter;
    if (start >= before) continue;
    if (!buckets.has(start)) buckets.set(start, []);
    buckets.get(start).push(event);
  }
  const groups = [...buckets.keys()].sort((a, b) => b - a).map(start => {
    const rows = buckets.get(start).sort((a, b) => b.ts - a.ts);
    const pushes = rows.filter(e => e.type === 'prod');
    const notes = [...new Set((pushes.length ? pushes : rows).map(e => e.note))];
    const summary = `${pushes.length ? `${pushes.length} live · ` : ''}${notes.slice(0, 2).join(' · ')}${notes.length > 2 ? ` +${notes.length - 2} more` : ''}`;
    return { start, count: rows.length, summary, events: rows };
  });
  return { groups, eventCount, prodCount, end };
}

// Public Pages samples only the revision actually served. Never substitute deployment times
// for heartbeat times, or fill periods in which this browser did not observe the site.
const checks = [];
let releases = [];
let lastCheck = 0;

export async function checkProduction() {
  const res = await fetch(`./data/releases.json?check=${Date.now()}`, { cache: 'no-store', signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error('Release check unavailable.');
  const data = await res.json();
  if (!/^[a-f0-9]{40}$/.test(data.head) || !Array.isArray(data.releases)) throw new Error('Invalid release record.');
  releases = data.releases;
  lastCheck = Date.now();
  checks.push({ type: 'snapshot', ts: lastCheck, head: data.head, note: `Serving ${data.head.slice(0, 8)} · ${data.subject}` });
  if (checks.length > 25920) checks.shift();
  return { head: data.head, checked: lastCheck, deployed: matchedReleaseTs(data) };
}

// Production telemetry strip. Each source is summarized independently; null means the
// source was unavailable or malformed and must be shown as such, never as zero.
const finite = value => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const nonNegativeInt = value => (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? (value === 0 ? 0 : value) : null);
const isPlainObject = value => Boolean(value && typeof value === 'object' && !Array.isArray(value));
const isSafeKey = value => typeof value === 'string' && value.trim().length > 0
  && value !== '__proto__' && !Object.hasOwn(Object.prototype, value);
const isOptionalString = value => value === undefined || value === null || typeof value === 'string';
const isOptionalFinite = value => value === undefined || value === null || (typeof value === 'number' && Number.isFinite(value));
const isOptionalStarterPrompts = value => value === undefined
  || (Array.isArray(value) && value.every(prompt => typeof prompt === 'string'));
const BOARD_STATUS_KEYS = ['in-progress', 'ready', 'needs-review', 'blocked', 'untriaged'];

function safeIsoTimestamp(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  const ts = Date.parse(value);
  return Number.isFinite(ts) && ts > 0 && ts <= 8.64e15 ? new Date(ts).toISOString() : null;
}

export function isValidAgentEntry(entry) {
  return Boolean(
    isPlainObject(entry)
    && isSafeKey(entry.id)
    && typeof entry.name === 'string' && entry.name.trim().length > 0
    && (entry.builtIn === undefined || typeof entry.builtIn === 'boolean')
    && isOptionalString(entry.category)
    && isOptionalString(entry.tagline)
    && isOptionalString(entry.lens)
    && isOptionalString(entry.mission)
    && isOptionalString(entry.stages)
    && isOptionalString(entry.systemPrompt)
    && isOptionalStarterPrompts(entry.starterPrompts)
    && isOptionalFinite(entry.factoryLayer)
    && isOptionalFinite(entry.factoryCost)
  );
}

function matchedReleaseTs(data) {
  if (!Array.isArray(data?.releases)) return null;
  const match = data.releases.find(entry => entry?.head === data.head);
  const ts = finite(match?.ts);
  return ts && ts > 0 && ts <= 8.64e15 ? ts : null;
}

export function relativeAge(ts, now = Date.now()) {
  const seconds = Math.round((now - ts) / 1000);
  if (!Number.isFinite(seconds)) return null;
  if (seconds < 0) return 'just now';
  if (seconds < 60) return `${seconds}s ago`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}

export function summarizeRelease(data, now = Date.now()) {
  if (!data || typeof data.head !== 'string' || !/^[a-f0-9]{40}$/.test(data.head)) return null;
  const ts = matchedReleaseTs(data);
  const deployedAt = ts ? new Date(ts).toISOString() : null;
  return {
    sha: data.head.slice(0, 7),
    subject: typeof data.subject === 'string' ? data.subject.slice(0, 120) : '',
    deployedAt,
    age: deployedAt ? relativeAge(ts, now) : null
  };
}

export function summarizeCatalog(data) {
  if (!data || !Array.isArray(data.agents)) return null;
  const counts = new Map();
  for (const agent of data.agents) {
    if (!isValidAgentEntry(agent)) return null;
    const category = typeof agent.category === 'string' && agent.category ? agent.category : 'other';
    counts.set(category, (counts.get(category) || 0) + 1);
  }
  const categories = [...counts].map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  return { total: data.agents.length, categories };
}

export function summarizeSkillsCatalog(data) {
  if (!isPlainObject(data) || !Array.isArray(data.skills)) return null;
  for (const skill of data.skills) {
    if (!isPlainObject(skill) || !isSafeKey(skill.id) || typeof skill.name !== 'string' || !skill.name.trim()) return null;
  }
  return { total: data.skills.length };
}

export function summarizeBoards(data) {
  if (!isPlainObject(data)) return null;
  if (data.source === 'unavailable') return null;
  if (data.source !== undefined && data.source !== null && typeof data.source !== 'string') return null;
  if (data.schema !== undefined && data.schema !== 'nishad.studio-boards.v1') return null;
  if (!isPlainObject(data.summary) || !isPlainObject(data.summary.by_status)) return null;
  if (!Object.hasOwn(data.summary, 'open_total')) return null;
  const open = nonNegativeInt(data.summary.open_total);
  if (open === null) return null;
  const counts = {};
  for (const key of BOARD_STATUS_KEYS) {
    if (!Object.hasOwn(data.summary.by_status, key)) return null;
    const count = nonNegativeInt(data.summary.by_status[key]);
    if (count === null) return null;
    counts[key] = count;
  }
  return {
    open,
    inProgress: counts['in-progress'],
    ready: counts.ready,
    needsReview: counts['needs-review'],
    blocked: counts.blocked,
    untriaged: counts.untriaged,
    generatedAt: safeIsoTimestamp(data.generated_at)
  };
}

export function summarizeMetrics(data) {
  if (!data || data.schema !== 'nishad.inference-operations.v1') return null;
  const service = name => {
    const up = data.services?.[name]?.up;
    return typeof up === 'boolean' ? up : null;
  };
  const queue = data.inference?.queue || {};
  return {
    availability: finite(data.host?.availability_pct),
    gateway: service('Python gateway'),
    model: service('Model API'),
    latencyMs: finite(data.inference?.latency?.duration_ms?.p50),
    active: finite(queue.active),
    waiting: finite(queue.waiting)
  };
}

export async function loadTelemetry({ metricsUrl, fetchImpl = fetch, timeoutMs = 8000, now = Date.now } = {}) {
  const get = async url => {
    const res = await fetchImpl(url, { cache: 'no-store', signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) throw new Error(`Telemetry request failed (${res.status}).`);
    return res.json();
  };
  const [release, catalog, metrics, skills, boards] = await Promise.allSettled([
    get(`./data/releases.json?check=${now()}`),
    get('./data/agents-catalog.json'),
    metricsUrl ? get(metricsUrl) : Promise.reject(new Error('Metrics disabled.')),
    get('./data/skills-catalog.json'),
    get('./data/boards.json')
  ]);
  const value = (result, summarize) => {
    if (result.status !== 'fulfilled') return null;
    try { return summarize(result.value); } catch { return null; }
  };
  return {
    release: value(release, data => summarizeRelease(data, now())),
    catalog: value(catalog, summarizeCatalog),
    metrics: value(metrics, summarizeMetrics),
    skills: value(skills, summarizeSkillsCatalog),
    boards: value(boards, summarizeBoards),
    checkedAt: now()
  };
}

export async function publicHistory(route, signal) {
  if (route.startsWith('/commit?')) {
    const head = new URLSearchParams(route.split('?')[1]).get('sha');
    if (!/^[a-f0-9]{40}$/.test(head)) throw new Error('Invalid revision.');
    const res = await fetch(`https://api.github.com/repos/Nishad94/Nishad94.github.io/commits/${head}`, { signal });
    if (!res.ok) throw new Error('Open this commit on GitHub for details.');
    const result = await res.json();
    return { head, subject: result.commit.message.split('\n')[0], files: result.files.map(f => f.filename),
      additions: result.stats.additions, deletions: result.stats.deletions, published: true };
  }
  const query = new URLSearchParams(route);
  const page = groupEvents([...releases, ...checks], {
    minutes: Number(query.get('minutes')), scope: query.get('scope'),
    end: Number(query.get('end') || Date.now()), before: Number(query.get('before') || Infinity)
  });
  const groups = page.groups.slice(0, 10);
  return { ...page, groups, nextBefore: groups.length < page.groups.length ? groups.at(-1).start : null,
    warning: !lastCheck || Date.now() - lastCheck > 45000 ? 'No recent production check. Showing the last available records.' :
      'Public releases and checks from this tab. Open Owner Studio for continuous local snapshots and Copilot recaps.' };
}
