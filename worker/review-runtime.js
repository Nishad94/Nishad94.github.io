export const REPO = 'Nishad94/Nishad94.github.io';
export const TICK = 300_000;
export const DAY = 86_400_000;
export const MAX_JSON = 2 * 1024 * 1024;
export const limits = { requests: 100_000, reads: 5_000_000, writes: 100_000, neurons: 10_000 };
const outages = new WeakMap();

export const enabled = env => ['on', 'dry-run'].includes(env.DISPATCH_MODE);
export const bucket = now => Math.floor(now / TICK) * TICK;

// A bad payload fails this job. Fetch and body-stream errors still signal an outage.
class PayloadError extends Error {}
// GraphQL can report a service failure with HTTP 200. Only typed data errors are deterministic.
const DATA_ERRORS = new Set(['NOT_FOUND', 'FORBIDDEN', 'INSUFFICIENT_SCOPES', 'UNPROCESSABLE']);
const payloadOnly = error => {
  if (error instanceof PayloadError) return null;
  throw error;
};

function rateLimited(error) {
  return [error?.type, error?.extensions?.code, error?.extensions?.type].some(code =>
    /^RATE_LIMIT(?:ED|_EXCEEDED)?$/i.test(code)) ||
    /^(?:(?:API |GraphQL )?rate limit exceeded|you have exceeded a (?:secondary )?rate limit)/i.test(error?.message);
}

export async function boundedJSON(response) {
  if (Number(response.headers.get('content-length')) > MAX_JSON) throw new PayloadError('Response too large');
  const decoder = new TextDecoder();
  let size = 0, text = '';
  for await (const chunk of response.body ?? []) {
    size += chunk.byteLength;
    if (size > MAX_JSON) throw new PayloadError('Response too large');
    text += decoder.decode(chunk, { stream: true });
  }
  try { return JSON.parse(text + decoder.decode()); }
  catch { throw new PayloadError('Invalid JSON response'); }
}

export function runtime(env, now = Date.now(), intakeBatch) {
  const counts = { requests: 1 };
  const control = {};
  const pending = new Map();
  const ctx = { env, now, control, quota: {}, mode: 'off', count, set, sql, one, loadControl, load, flushControl, flush, action, api, runAI };
  function count(key, by = 1) { counts[key] = (counts[key] || 0) + by; }
  function merge(key, value) {
    control[key] = key.endsWith('_until') ? Math.max(control[key] ?? 0, value) : value;
  }
  function set(key, value) {
    merge(key, value);
    pending.set(key, JSON.stringify(control[key]));
  }

  async function sql(query, ...args) {
    const db = env.RECEIPTS;
    if (intakeBatch) {
      // Webhook intake is write-only. Commit its queue and counters with the receipt.
      count('d1.attempts');
      count('writes');
      intakeBatch.push(db.prepare(query).bind(...args));
      return [];
    }
    // D1 cannot record its own outage while unavailable. Locally trip first,
    // then publish the failure on the first successful half-open request.
    const until = outages.get(db);
    if (until > Date.now()) throw new Error('D1 circuit open');
    try {
      count('d1.attempts');
      const statement = db.prepare(query);
      const result = await (args.length ? statement.bind(...args) : statement).all();
      if (result.success === false) throw new Error('D1 statement failed');
      count('reads', result.meta?.rows_read ?? result.results.length);
      count('writes', result.meta?.rows_written ?? 0);
      if (until) {
        outages.delete(db);
        count('d1.failures');
        set('d1_until', now + TICK);
      }
      return result.results;
    } catch (error) {
      if (db) outages.set(db, Date.now() + 30_000);
      throw error;
    }
  }
  async function one(...args) { return (await sql(...args))[0]; }

  async function loadControl() {
    // The SELECT itself may be the first successful D1 request after an outage.
    for (const row of await sql('SELECT key,value FROM dispatch_control')) merge(row.key, JSON.parse(row.value));
    ctx.mode = !enabled(env) ? 'off' : env.DISPATCH_MODE === 'on' && env.GITHUB_DISPATCH_TOKEN &&
      !(control.safe_until > now) ? 'on' : 'dry-run';
    return ctx;
  }
  async function load() {
    await loadControl();
    const daily = await sql(`SELECT key,SUM(value) AS n FROM dispatch_metrics
      WHERE bucket>=? AND key IN ('requests','reads','writes','neurons') GROUP BY key`, now - now % DAY);
    const totals = Object.fromEntries(daily.map(r => [r.key, r.n]));
    for (const [key, limit] of Object.entries(limits)) ctx.quota[key] = (totals[key] || 0) / limit;
    ctx.pressure = Math.max(...Object.values(ctx.quota));
    return ctx;
  }
  async function flushControl() {
    if (!pending.size) return;
    const entries = [...pending];
    // A concurrent sweep may already have published a longer pause.
    const rows = await sql(`INSERT INTO dispatch_control(key,value) VALUES ${entries.map(() => '(?,?)')}
      ON CONFLICT(key) DO UPDATE SET value=CASE WHEN key GLOB '*_until'
        THEN MAX(CAST(value AS INTEGER),CAST(excluded.value AS INTEGER)) ELSE excluded.value END
      RETURNING key,value`, ...entries.flat());
    for (const [key, value] of entries) {
      if (pending.get(key) === value) pending.delete(key);
    }
    for (const row of rows) if (row.key.endsWith('_until')) merge(row.key, JSON.parse(row.value));
  }
  async function flush() {
    await flushControl();
    count('writes', Object.keys(counts).length + 1);
    const entries = Object.entries(counts);
    await sql(`INSERT INTO dispatch_metrics(bucket,key,value) VALUES ${entries.map(() => '(?,?,?)')}
      ON CONFLICT(bucket,key) DO UPDATE SET value=value+excluded.value`,
    ...entries.flatMap(([key, value]) => [bucket(now), key, value]));
  }
  async function action(name) {
    count('action.' + name);
    await sql('INSERT INTO dispatch_actions(at,action) VALUES (?,?)', now, name);
  }
  async function api(path, method = 'GET', body) {
    const graph = path === 'graphql';
    if (graph && typeof method === 'object') {
      body = method;
      method = 'POST';
    }
    const read = method === 'GET' || (graph && /^\s*query\b/.test(body.query));
    if (!env.GITHUB_DISPATCH_TOKEN || control.github_until > now) throw new Error('GitHub circuit open');
    if (!read) {
      if (ctx.mode !== 'on') throw new Error('GitHub writes disabled');
      if (ctx.guard) await ctx.guard(path);
      const latch = await one(`SELECT value FROM dispatch_control WHERE key='safe_until'`);
      if (latch && JSON.parse(latch.value) > Math.max(now, Date.now())) {
        throw Object.assign(new Error('Shared write pause'), { deferred: true });
      }
    }
    const url = graph ? 'https://api.github.com/graphql' : `https://api.github.com/repos/${REPO}/${path}`;
    count('github.attempts');
    let response;
    try {
      response = await fetch(url, {
        method, redirect: 'error', signal: AbortSignal.timeout(12_000),
        headers: { authorization: `Bearer ${env.GITHUB_DISPATCH_TOKEN}`, 'user-agent': 'review-dispatch',
          accept: 'application/vnd.github+json', 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body)
      });
      const h = response.headers;
      if (h.has('x-ratelimit-remaining')) {
        set('remaining', Number(h.get('x-ratelimit-remaining')));
        set('limit', Number(h.get('x-ratelimit-limit')));
      }
      const expiry = Date.parse(h.get('github-authentication-token-expiration'));
      if (Number.isFinite(expiry)) set('expiresAt', expiry);
      if (!response.ok) {
        // A secondary rate limit can be a 403 without Retry-After or exhausted
        // primary quota; only its bounded body distinguishes it from a denial.
        const detail = response.status === 403 ? await boundedJSON(response).catch(payloadOnly) : null;
        throw Object.assign(new Error('GitHub HTTP error'), { status: response.status, limited: rateLimited(detail) });
      }
      const data = response.status === 204 || (response.status === 202 && path.startsWith('hooks/')) ?
        null : await boundedJSON(response);
      if (graph && Array.isArray(data?.errors) && data.errors.some(rateLimited)) {
        throw Object.assign(new Error('GitHub GraphQL rate limit'), { status: 429 });
      }
      if (graph && (data?.errors?.length || !data?.data)) {
        const details = { errors: data?.errors, data: data?.data };
        if (data?.errors?.some(e => !DATA_ERRORS.has(e?.type))) {
          throw Object.assign(new Error('GitHub GraphQL service error'), { status: 502 }, details);
        }
        // Callers may classify deterministic lookup errors such as NOT_FOUND.
        throw Object.assign(new PayloadError('Incomplete GraphQL response'), details);
      }
      return data;
    } catch (error) {
      if (error instanceof PayloadError) throw error;
      const denied = error.status === 403 && !error.limited &&
        !response.headers.has('retry-after') && response.headers.get('x-ratelimit-remaining') !== '0';
      if (denied && path.startsWith('hooks/')) count('redelivery.denied');
      else if (denied && path.endsWith('/assignees')) count('assignment.denied');
      else if (error.status !== 404 && error.status !== 409 && error.status !== 422) {
        count('github.failures');
        const h = response?.headers;
        const retry = Number(h?.get('retry-after')) * 1000 || 0;
        const reset = h?.get('x-ratelimit-remaining') === '0' ? Number(h.get('x-ratelimit-reset')) * 1000 : 0;
        set('github_until', Math.max(now + TICK, now + retry, reset));
      }
      throw error;
    }
  }
  async function runAI(model, inputs) {
    if (!env.AI || ctx.pressure >= .9 || control.ai_until > now) throw new Error('AI unavailable');
    count('ai.attempts');
    try {
      const result = await env.AI.run(model, inputs);
      // Conservative estimate for the coding model, not account-wide billing.
      const usage = result.usage;
      count('neurons', Math.ceil((usage?.prompt_tokens ?? JSON.stringify(inputs).length) * .06 +
        (usage?.completion_tokens ?? inputs.max_tokens ?? 1024) * .1));
      return result;
    } catch (error) {
      const message = error?.message ?? String(error);
      const quota = /4006|quota/i.test(message);
      if (!quota && /JSON Mode couldn['’]t be met/i.test(message)) throw error;
      count('ai.failures');
      set('ai_until', now + (quota ? 6 : 1) * TICK);
      throw error;
    }
  }
  return ctx;
}
