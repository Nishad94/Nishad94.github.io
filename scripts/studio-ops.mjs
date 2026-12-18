const count = n => Number.isSafeInteger(n) && n >= 0 ? n : null;
const duration = n => Number.isFinite(n) && n >= 0 && n <= Number.MAX_SAFE_INTEGER ? n : null;
const fraction = n => duration(n) !== null && n <= 1 ? n : null;
const epoch = n => count(n) !== null && n <= 8.64e15 ? n : null;
const fields = (source, names, check = count) =>
  Object.fromEntries(names.map(key => [key, check(source?.[key])]));

export function dispatcherOrigin(value) {
  const url = new URL(value);
  const loopback = url.protocol === 'http:' && ['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname);
  if ((!loopback && url.protocol !== 'https:') || url.href !== `${url.origin}/`) {
    throw new Error('Expected a dispatcher origin.');
  }
  return url.origin;
}

// Shared with the scheduled probe. Never forward the response, headers or errors.
export async function readMetrics(origin, { fetchImpl = fetch, signal, panel = false } = {}) {
  const timeout = AbortSignal.timeout(8000);
  const response = await fetchImpl(`${dispatcherOrigin(origin)}/metrics`, {
    method: 'GET', redirect: 'error', signal: signal ? AbortSignal.any([signal, timeout]) : timeout
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error('Metrics unavailable.');
  }
  const chunks = [];
  let bytes = 0;
  for await (const chunk of response.body) {
    bytes += chunk.length;
    if (bytes > 65536) throw new Error('Metrics too large.');
    chunks.push(chunk);
  }
  const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  const metrics = {
    heartbeat: epoch(data.heartbeat),
    queue: fields(data.queue, ['depth', 'oldestSeconds', 'dead']),
    quota: fields(data.quota, ['requests', 'reads', 'writes', 'neurons'], fraction),
    github: { ...fields(data.github, ['remaining', 'limit']), expiresAt: epoch(data.github?.expiresAt) },
    analytics: {
      ...fields(data.analytics, ['requests', 'errors', 'cpuExceeded', 'memoryExceeded', 'resourcesExceeded', 'exceptions']),
      ...fields(data.analytics, ['cpuP50', 'cpuP99', 'wallTime'], duration)
    },
    errorRate: fraction(data.errorRate)
  };
  if (metrics.queue.dead === null || metrics.errorRate === null ||
      Object.values(metrics.quota).includes(null) ||
      (data.github?.expiresAt !== null && metrics.github.expiresAt === null) ||
      (data.analytics?.cpuP99 !== null && metrics.analytics.cpuP99 === null)) {
    throw new Error('Invalid metrics.');
  }
  if (!panel) return metrics;
  metrics.mode = ['off', 'dry-run', 'on'].includes(data.mode) ? data.mode : null;
  metrics.uptime = fields(data.uptime, ['day', 'week'], fraction);
  metrics.deliveries = fields(data.deliveries, ['received', 'accepted', 'rejected']);
  metrics.deliveries.successRate = fraction(data.deliveries?.successRate);
  metrics.dependencies = {};
  for (const name of ['github', 'ai', 'd1']) {
    const dep = data.dependencies?.[name];
    metrics.dependencies[name] = { ...fields(dep, ['attempts', 'failures']), until: epoch(dep?.until) };
  }
  const isCode = value => typeof value === 'string' && /^[a-z][a-z0-9_-]{0,47}$/i.test(value);
  metrics.queue.states = fields(data.queue.states, Object.keys(data.queue.states ?? {}).filter(isCode));
  metrics.actions = (Array.isArray(data.actions) ? data.actions : [])
    .filter(item => isCode(item?.action) && epoch(item.at) !== null)
    .sort((a, b) => b.at - a.at).slice(0, 20).map(({ at, action }) => ({ at, action }));
  return metrics;
}

export async function serveOpsMetrics(req, res, ownerSignal, {
  origin = process.env.DISPATCHER_URL, fetchImpl = fetch
} = {}) {
  const send = (status, body) => res.writeHead(status, {
    'Content-Type': 'application/json', 'Cache-Control': 'no-store'
  }).end(JSON.stringify(body));
  if (req.method !== 'GET') return send(405, { error: 'GET only.' });
  if (!origin) return send(503, { error: 'Dispatcher not configured.' });
  try {
    const metrics = await readMetrics(origin, { fetchImpl, signal: ownerSignal, panel: true });
    ownerSignal.throwIfAborted();
    return send(200, metrics);
  } catch {
    return ownerSignal.aborted ? send(401, { error: 'Session expired.' }) :
      send(502, { error: 'Metrics unavailable.' });
  }
}
