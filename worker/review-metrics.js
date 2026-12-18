import { createHash, timingSafeEqual } from 'node:crypto';
import { boundedJSON, bucket, DAY, runtime, TICK } from './review-runtime.js';

const unavailable = { requests: null, errors: null, cpuExceeded: null, memoryExceeded: null,
  exceptions: null, cpuP50: null, cpuP99: null, wallTime: null };

export async function analytics(ctx) {
  const { CF_ANALYTICS_TOKEN, CF_ACCOUNT_ID } = ctx.env;
  if (!CF_ANALYTICS_TOKEN || !CF_ACCOUNT_ID) return;
  const filter = `filter:{scriptName:"nishad-studio-webhook",datetime_geq:$start,datetime_lt:$end}`;
  const query = `query Usage($account:string,$start:string,$end:string) {
    viewer { accounts(filter:{accountTag:$account}) {
      total:workersInvocationsAdaptive(limit:1,${filter}) {
        sum { requests errors } quantiles { cpuTimeP50 cpuTimeP99 wallTimeP99 }
      }
      outcomes:workersInvocationsAdaptive(limit:50,${filter}) { dimensions { status } sum { requests } }
    } }
  }`;
  const end = bucket(ctx.now) - TICK;
  const variables = { account: CF_ACCOUNT_ID, start: new Date(end - TICK).toISOString(), end: new Date(end).toISOString() };
  const response = await fetch('https://api.cloudflare.com/client/v4/graphql', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10_000),
    headers: { authorization: `Bearer ${CF_ANALYTICS_TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify({ query, variables })
  });
  if (!response.ok) throw new Error('Analytics unavailable');
  const result = await boundedJSON(response);
  if (result.errors?.length) throw new Error('Incomplete analytics');
  const { total, outcomes } = result.data.viewer.accounts[0];
  const stats = { ...unavailable, cpuExceeded: 0, memoryExceeded: 0, exceptions: 0, resourcesExceeded: 0 };
  if (total.length) {
    const { sum, quantiles } = total[0];
    stats.requests = sum.requests;
    stats.errors = sum.errors;
    stats.cpuP50 = quantiles.cpuTimeP50 / 1000;
    stats.cpuP99 = quantiles.cpuTimeP99 / 1000;
    stats.wallTime = quantiles.wallTimeP99 / 1000;
  }
  for (const { dimensions, sum } of outcomes) {
    if (/cpu/i.test(dimensions.status)) stats.cpuExceeded += sum.requests;
    if (/memory/i.test(dimensions.status)) stats.memoryExceeded += sum.requests;
    if (/exception/i.test(dimensions.status)) stats.exceptions += sum.requests;
    if (/resources/i.test(dimensions.status)) stats.resourcesExceeded += sum.requests;
  }
  ctx.set('analytics', stats);
  ctx.set('analytics_at', ctx.now);
  for (const [key, value] of Object.entries(stats)) if (value != null) ctx.count(`cf.${key}`, value);
}

export async function health(ctx) {
  const rows = await ctx.sql(`SELECT key,SUM(value) AS n FROM dispatch_metrics WHERE bucket>=? GROUP BY key`,
    bucket(ctx.now) - 2 * TICK);
  const values = Object.fromEntries(rows.map(r => [r.key, r.n]));
  const dependencies = {};
  let calls = 0, failed = 0;
  for (const dep of ['d1','github','ai']) {
    const attempts = values[`${dep}.attempts`] || 0, failures = values[`${dep}.failures`] || 0;
    dependencies[dep] = { attempts, failures, until: ctx.control[`${dep}_until`] || 0 };
    calls += attempts;
    failed += failures;
  }
  const errorRate = Math.min(1, Math.max(failed / (calls || 1),
    (values['cf.errors'] || 0) / (values['cf.requests'] || 1)));
  return { dependencies, errorRate, values };
}

const digest = text => createHash('sha256').update(text).digest();

export async function metrics(request, env) {
  const path = new URL(request.url).pathname;
  const headers = { 'cache-control': 'no-store' };
  if (request.method !== 'GET') return new Response(null, { status: 405, headers: { Allow: 'GET' } });
  if (path === '/healthz') return Response.json({ ok: true }, { headers });
  const token = env.DISPATCHER_METRICS_TOKEN;
  if (typeof token !== 'string' || !/^[\x21-\x7e]+$/.test(token)) {
    return Response.json({ ok: false }, { headers, status: 503 });
  }
  if (!timingSafeEqual(digest(request.headers.get('authorization') ?? ''), digest(`Bearer ${token}`))) {
    return Response.json({ ok: false }, { status: 401, headers: { ...headers, 'www-authenticate': 'Bearer' } });
  }
  try {
    const ctx = await runtime(env).load();
    const { now, control: c, mode } = ctx;
    const { dependencies, errorRate, values } = await health(ctx);
    const heartbeat = c.heartbeat ?? null;
    const ok = !!heartbeat && now - heartbeat <= 3 * TICK && !!env.GITHUB_DISPATCH_TOKEN && !!env.SELF &&
      !(c.safe_until > now) && Object.values(dependencies).every(d => d.until <= now);
    if (path === '/readyz') {
      await ctx.flush();
      return Response.json({ ok }, { headers, status: ok ? 200 : 503 });
    }
    const states = await ctx.sql('SELECT state,COUNT(*) AS n,MIN(created) AS oldest FROM dispatch_jobs GROUP BY state');
    const queue = { depth: 0, oldestSeconds: 0, dead: 0, states: {} };
    for (const { state, n, oldest } of states) {
      queue.states[state] = n;
      if (state === 'dead') queue.dead = n;
      if (state === 'queued' || state === 'leased') {
        queue.depth += n;
        queue.oldestSeconds = Math.max(queue.oldestSeconds, Math.floor((now - oldest) / 1000));
      }
    }
    const actions = await ctx.sql('SELECT at,action FROM dispatch_actions ORDER BY at DESC,rowid DESC LIMIT 20');
    const samples = await ctx.one(`SELECT COUNT(*) AS week,SUM(bucket>?) AS day,MIN(bucket) AS first
      FROM dispatch_metrics WHERE key='heartbeat' AND bucket>?`, bucket(now) - DAY, bucket(now) - 7 * DAY);
    const expected = (bucket(now) - samples.first) / TICK + 1;
    const uptime = { day: samples.week ? (samples.day || 0) / Math.min(expected, DAY / TICK) : null,
      week: samples.week ? samples.week / expected : null };
    const quota = Object.fromEntries(Object.entries(ctx.quota).map(([key, value]) => [key, Math.min(1, value)]));
    const deliveries = { received: values.received || 0, accepted: values.accepted || 0, rejected: values.rejected || 0,
      successRate: c.delivery_rate ?? null };
    const github = { remaining: c.remaining ?? null, limit: c.limit ?? null, expiresAt: c.expiresAt ?? null };
    await ctx.flush();
    return Response.json({ mode, heartbeat, queue, uptime, dependencies, quota, github, actions, deliveries,
      analytics: c.analytics_at >= now - 3 * TICK ? c.analytics : unavailable, errorRate }, { headers });
  } catch {
    return Response.json({ ok: false }, { headers, status: 503 });
  }
}
