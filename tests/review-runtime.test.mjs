import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { health } from '../worker/review-metrics.js';
import { planFix } from '../worker/review-patch.js';
import { MAX_JSON, runtime, TICK } from '../worker/review-runtime.js';

function fixture(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(readFileSync(new URL('../worker/review-dispatch.sql', import.meta.url), 'utf8'));
  const env = {
    DISPATCH_MODE: 'on', GITHUB_DISPATCH_TOKEN: 'synthetic',
    RECEIPTS: { prepare(query) {
      const statement = db.prepare(query);
      const bind = (...args) => ({ all: () => ({ results: statement.all(...args) }) });
      return { ...bind(), bind };
    } }
  };
  return { db, env };
}

const query = { query: 'query Example { viewer { login } }' };

test('bad GitHub payloads fail the job without pausing unrelated jobs', async t => {
  const { env } = fixture(t);
  const ctx = await runtime(env).load();
  const replies = [
    new Response('', { headers: { 'content-length': String(MAX_JSON + 1) } }),
    new Response(new Uint8Array(MAX_JSON + 1)), new Response('{'), new Response(null),
    Response.json({ data: null }),
    Response.json({ data: { viewer: null }, errors: [{ type: 'NOT_FOUND', message: 'Missing viewer' }] }),
    Response.json({ ok: true })
  ];
  t.mock.method(globalThis, 'fetch', async () => replies.shift());
  for (const reason of [/too large/, /too large/, /Invalid JSON/, /Invalid JSON/]) {
    await assert.rejects(ctx.api('test'), reason);
  }
  for (let i = 0; i < 2; i++) await assert.rejects(ctx.api('graphql', query), /Incomplete GraphQL/);
  assert.deepEqual(await ctx.api('another-job'), { ok: true });
  await ctx.flush();
  const next = await runtime(env).load();
  assert.equal(next.control.github_until, undefined);
  assert.equal((await health(next)).errorRate, 0);
});

test('GitHub rate limits and transport failures including interrupted bodies trip the circuit', async t => {
  const { env } = fixture(t);
  const failures = [
    () => { throw new TypeError('Network unavailable'); },
    () => new Response(new ReadableStream({ start(c) { c.error(new Error('Disconnected')); } })),
    () => new Response(null, { status: 503 }),
    () => new Response(null, { status: 429, headers: { 'retry-after': '600' } }),
    ...[{ type: 'RATE_LIMITED' }, { extensions: { code: 'RATE_LIMITED' } },
      { message: 'API rate limit exceeded for user' }].map(error => () =>
      Response.json({ data: null, errors: [error] }, { headers: { 'retry-after': '600' } }))
  ];
  const fetch = t.mock.method(globalThis, 'fetch', async () => failures.shift()());
  const count = failures.length;
  for (let i = 0; i < count; i++) {
    const ctx = runtime(env);
    await assert.rejects(ctx.api('graphql', query));
    assert.equal(ctx.control.github_until, ctx.now + (i < 3 ? TICK : 600_000));
    await assert.rejects(ctx.api('test'), /circuit open/);
    await ctx.flush();
  }
  assert.equal(fetch.mock.callCount(), count);
  assert.equal((await health(runtime(env))).dependencies.github.failures, count);
});

test('a 403 body naming a rate limit trips the circuit; a plain permission denial does not', async t => {
  const { env } = fixture(t);
  const headers = { 'x-ratelimit-remaining': '4000' };
  const replies = [
    Response.json({ message: 'You have exceeded a secondary rate limit.' }, { status: 403, headers }),
    Response.json({ message: 'Resource not accessible by integration' }, { status: 403, headers })
  ];
  t.mock.method(globalThis, 'fetch', async () => replies.shift());
  const limited = await runtime(env).load();
  await assert.rejects(limited.api('issues/81/assignees', 'POST', {}), e => e.status === 403 && e.limited);
  assert.equal(limited.control.github_until, limited.now + TICK);
  const denied = await runtime(env).load();
  await assert.rejects(denied.api('issues/81/assignees', 'POST', {}), e => e.status === 403 && !e.limited);
  assert.equal(denied.control.github_until, undefined);
});

test('HTTP 200 GraphQL execution failures trip the shared circuit and keep error details', async t => {
  const { env } = fixture(t);
  const timeout = { message: 'Something went wrong while executing your query. This may be the result of a timeout.' };
  const missing = { type: 'NOT_FOUND', path: ['repository', 'i9'], message: 'Missing issue' };
  const replies = [[timeout], [{ type: 'SERVICE_UNAVAILABLE', message: 'Unavailable' }], [missing, timeout]];
  let current;
  t.mock.method(globalThis, 'fetch', async () => Response.json({ data: null, errors: current }));
  for (const errors of replies) {
    current = errors;
    const ctx = runtime(env);
    await assert.rejects(ctx.api('graphql', query), e => e.status === 502 && e.errors?.length === errors.length);
    assert.equal(ctx.control.github_until, ctx.now + TICK);
    await ctx.flush();
  }
  assert.equal((await health(runtime(env))).dependencies.github.failures, 3);
});

test('an interrupted 403 body is a transport failure, not a permission denial', async t => {
  const { env } = fixture(t);
  const body = new ReadableStream({ start(c) { c.error(new Error('Disconnected')); } });
  t.mock.method(globalThis, 'fetch', async () => new Response(body,
    { status: 403, headers: { 'x-ratelimit-remaining': '4000' } }));
  const ctx = await runtime(env).load();
  await assert.rejects(ctx.api('issues/81/assignees', 'POST', {}), e => e.status === undefined && /Disconnected/.test(e.message));
  assert.equal(ctx.control.github_until, ctx.now + TICK);
  await ctx.flush();
  const { dependencies } = await health(runtime(env));
  assert.equal(dependencies.github.failures, 1);
});

test('Workers AI JSON Mode failures use local fallback without affecting dependency health', async t => {
  const { env } = fixture(t);
  env.AI = { run: async () => { throw new Error("JSON Mode couldn't be met"); } };
  const ctx = await runtime(env).load();
  const finding = { kind: 'talk', body: 'Please fix the table.' };
  assert.deepEqual(await planFix({ runAI: ctx.runAI, finding }), { kind: 'copilot' });
  env.AI.run = async () => ({ response: 'ok' });
  assert.equal((await ctx.runAI('test', {})).response, 'ok');
  await ctx.flush();
  const next = await runtime(env).load();
  assert.equal(next.control.ai_until, undefined);
  const { dependencies, errorRate } = await health(next);
  assert.equal(dependencies.ai.attempts, 2);
  assert.equal(errorRate, 0);
});

test('Workers AI transport and quota errors still pause AI and count as failures', async t => {
  const { env } = fixture(t);
  for (const [message, ticks] of [['Network unavailable', 1], ['4006 quota exceeded', 6]]) {
    env.AI = { run: async () => { throw new Error(message); } };
    const ctx = runtime(env);
    await assert.rejects(ctx.runAI('test', {}), { message });
    assert.equal(ctx.control.ai_until, ctx.now + ticks * TICK);
    await ctx.flush();
  }
  assert.equal((await health(runtime(env))).dependencies.ai.failures, 2);
});

test('first recovered load keeps the new D1 pause over stale stored control', async t => {
  const { db, env } = fixture(t);
  const clock = t.mock.method(Date, 'now', () => 1_000_000);
  db.exec("INSERT INTO dispatch_control VALUES ('d1_until','999999')");
  const prepare = t.mock.method(env.RECEIPTS, 'prepare', () => { throw new Error('D1 outage'); });
  await assert.rejects(runtime(env).load(), /D1 outage/);
  prepare.mock.restore();
  await assert.rejects(runtime(env).load(), /circuit open/);
  clock.mock.mockImplementation(() => 1_030_001);
  const recovered = await runtime(env).load();
  assert.equal(recovered.control.d1_until, recovered.now + TICK);
  await recovered.flush();
  const next = await runtime(env).load();
  assert.equal(next.control.d1_until, recovered.now + TICK);
  assert.equal((await health(next)).dependencies.d1.failures, 1);
});

test('early control flush publishes a pause immediately, preserves longer latches and counts once', async t => {
  const { db, env } = fixture(t);
  const ctx = await runtime(env, 1_000_000).load();
  const stale = await runtime(env, ctx.now).load();
  ctx.count('heartbeat');
  ctx.set('safe_until', ctx.now + 6 * TICK);
  await ctx.flushControl();
  const paused = await runtime(env, ctx.now).load();
  assert.equal(paused.mode, 'dry-run');
  const counter = db.prepare('SELECT SUM(value) AS n FROM dispatch_metrics WHERE key=?');
  assert.equal(counter.get('requests').n, null);
  stale.set('safe_until', ctx.now + TICK);
  await stale.flushControl();
  assert.equal(stale.control.safe_until, ctx.now + 6 * TICK);
  ctx.set('heartbeat', ctx.now);
  await ctx.flush();
  const next = await runtime(env, ctx.now).load();
  assert.equal(next.control.safe_until, ctx.now + 6 * TICK);
  assert.equal(next.control.heartbeat, ctx.now);
  assert.equal(counter.get('requests').n, 1);
  assert.equal(counter.get('heartbeat').n, 1);
});
