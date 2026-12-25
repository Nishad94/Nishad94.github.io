import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { resolveLocalStudioAsset } from '../scripts/studio-server.mjs';
import { createOwnerGate } from '../scripts/studio-owner.mjs';
import { readMetrics, serveOpsMetrics } from '../scripts/studio-ops.mjs';
import { runProbe } from '../scripts/dispatcher-probe.mjs';
import { metrics } from '../worker/review-metrics.js';

const origin = 'https://dispatcher.invalid';
const token = 'synthetic-monitor-only';
const now = 1800000000000;
function sample() {
  return {
    mode: 'dry-run', heartbeat: now, uptime: { day: 1, week: .95 },
    queue: { depth: 3, oldestSeconds: 11, dead: 0, states: { queued: 3 } },
    actions: [{ at: now, action: 'commit' }],
    dependencies: { ai: { attempts: 8, failures: 2, until: now + 5000 } },
    quota: { requests: 0, reads: .8, writes: .1, neurons: .3 },
    github: { remaining: 42, limit: 100, expiresAt: null },
    analytics: { requests: 30, cpuP50: null, cpuP99: 8, memoryExceeded: 0 },
    deliveries: { received: 3, accepted: 2, rejected: 1 },
    errorRate: .1
  };
}

test('liveness is public; missing configuration and bad credentials never touch D1', async () => {
  let accesses = 0;
  const env = { get RECEIPTS() { accesses++; throw new Error('Unexpected D1 access'); } };
  const get = (path, authorization) => metrics(new Request(origin + path, {
    headers: authorization ? { authorization } : {}
  }), env);
  assert.equal((await get('/healthz')).status, 200);
  for (const path of ['/readyz', '/metrics']) {
    delete env.DISPATCHER_METRICS_TOKEN;
    assert.equal((await get(path, 'Bearer undefined')).status, 503);
    env.DISPATCHER_METRICS_TOKEN = token;
    for (const auth of [undefined, 'Bearer wrong', `Basic ${token}`, `Bearer ${token}x`]) {
      const result = await get(path, auth);
      assert.equal(result.status, 401);
      assert.deepEqual(await result.json(), { ok: false });
    }
  }
  assert.equal(accesses, 0);
});

test('authenticated readiness and metrics flush their D1 reads even when not ready', async () => {
  const flushes = [];
  const env = { DISPATCHER_METRICS_TOKEN: token, GITHUB_DISPATCH_TOKEN: 'synthetic-github', SELF: {},
    RECEIPTS: { prepare(sql) {
      const statement = (...args) => ({
        all() {
          if (sql.startsWith('INSERT INTO dispatch_metrics')) {
            const counts = {};
            for (let i = 0; i < args.length; i += 3) counts[args[i + 1]] = args[i + 2];
            flushes.push(counts);
          }
          let results = [];
          if (sql.includes('FROM dispatch_control')) results = [{ key: 'heartbeat', value: String(Date.now()) }];
          if (sql.includes('AS week')) results = [{ week: 0, day: 0, first: null }];
          return { results, meta: { rows_read: 2 } };
        }
      });
      return { ...statement(), bind: statement };
    } }
  };
  const fetchImpl = (url, init) => metrics(new Request(url, init), env);
  const ready = () => fetchImpl(`${origin}/readyz`, { headers: { Authorization: `Bearer ${token}` } });
  assert.equal((await ready()).status, 200);
  delete env.SELF;
  assert.equal((await ready()).status, 503);
  const data = await readMetrics(origin, { token, fetchImpl });
  assert.equal(data.queue.depth, 0);
  assert.ok(!JSON.stringify(data).includes(token));
  assert.equal(flushes.length, 3);
  assert.ok(flushes.every(counts => counts.requests === 1 && counts.reads > 0));
  assert.ok(flushes[2].reads > flushes[0].reads);
});

test('only the local ops shell and client are mapped, never the proxy source', () => {
  assert.deepEqual(resolveLocalStudioAsset('/studio/ops'), { redirect: '/studio/ops/' });
  assert.deepEqual(resolveLocalStudioAsset('/studio/ops/'), { asset: '/scripts/studio-ops.html' });
  assert.deepEqual(resolveLocalStudioAsset('/studio/ops/ops.js'), { asset: '/scripts/studio-ops.js' });
  for (const path of ['/scripts/studio-ops.mjs', '/studio/ops/../studio-ops.mjs', '/studio/ops/metrics']) {
    assert.equal(resolveLocalStudioAsset(path), null);
  }
});

test('owner-only GET uses a fixed metrics path and filters fields; errors never echo the origin', async t => {
  const calls = [];
  const data = sample();
  data.privateText = origin;
  data.dependencies.ai.message = origin;
  data.actions = [
    { at: now, action: '<script>' },
    ...Array.from({ length: 24 }, (_, i) => ({ at: now + i, action: 'commit', detail: origin }))
  ];
  const options = {
    origin: '', token: '',
    fetchImpl: async (url, init) => {
      calls.push({ url, init });
      return Response.json(data);
    }
  };
  let authorize;
  const server = createServer(async (req, res) => {
    const signal = await authorize(req, res, req.url.split('?')[0], async () => ({ code: 'FACEBEEF' }));
    if (signal) await serveOpsMetrics(req, res, signal, options);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const { port } = server.address();
  const local = `http://127.0.0.1:${port}`;
  authorize = createOwnerGate({ port, ownerId: '123', approve: async () => true, verify: async () => true });
  const url = `${local}/api/ops?path=/other`;
  assert.equal((await fetch(url)).status, 401);
  const login = await fetch(`${local}/api/session`, {
    method: 'POST', headers: { origin: local, 'Content-Type': 'application/json' }
  });
  const headers = { cookie: login.headers.get('set-cookie').split(';')[0], origin: local };
  assert.equal((await fetch(url, { headers })).status, 503);
  options.origin = origin;
  assert.equal((await fetch(url, { headers })).status, 503);
  options.token = token;
  assert.equal((await fetch(url, { method: 'DELETE', headers })).status, 405);
  assert.equal((await fetch(url, { headers: { ...headers, origin } })).status, 403);
  assert.equal(calls.length, 0);
  const response = await fetch(url, { headers });
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const result = await response.json();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, `${origin}/metrics`);
  assert.equal(calls[0].init.redirect, 'error');
  assert.equal(calls[0].init.method, 'GET');
  assert.deepEqual(calls[0].init.headers, { Authorization: `Bearer ${token}` });
  assert.equal(result.actions.length, 20);
  assert.deepEqual(result.actions[0], { at: now + 23, action: 'commit' });
  assert.deepEqual(result.queue, data.queue);
  assert.equal(result.analytics.cpuP50, null);
  assert.ok(!JSON.stringify(result).includes(origin));
  assert.ok(!JSON.stringify(result).includes(token));
  options.fetchImpl = () => { throw new Error(`${origin} ${token}`); };
  const failure = await fetch(url, { headers });
  assert.equal(failure.status, 502);
  assert.deepEqual(await failure.json(), { error: 'Metrics unavailable.' });
  await fetch(`${local}/api/session`, { method: 'DELETE', headers });
  assert.equal((await fetch(url, { headers })).status, 401);
});

function simulation() {
  const runs = [];
  const issues = [];
  const writes = [];
  async function api(path, method, body) {
    if (method) {
      writes.push({ path, method, body });
      const changes = { ...body };
      if (body.labels) changes.labels = body.labels.map(name => ({ name }));
      if (body.assignees) changes.assignees = body.assignees.map(login => ({ login }));
      if (method === 'POST') {
        issues.push({ state: 'open', number: 8, user: { login: 'github-actions[bot]' }, ...changes });
      } else {
        assert.equal(path, '/issues/8');
        Object.assign(issues.at(-1), changes);
      }
    } else if (path.startsWith('/actions/workflows/')) {
      return { workflow_runs: runs };
    } else if (path.startsWith('/actions/runs/')) {
      const run = runs.find(item => path === `/actions/runs/${item.id}/jobs`);
      return { jobs: [{ steps: [{ name: 'Unhealthy sample', conclusion: run.failed ? 'success' : 'skipped' }] }] };
    } else if (path.startsWith('/issues?')) {
      return issues;
    } else {
      assert.fail('Unexpected request');
    }
  }
  async function probe(data = sample(), failedPath, failure) {
    let failed;
    const calls = [];
    const runNumber = runs.length + 1;
    await runProbe({
      origin, token, api, now, runNumber, recordSample: value => { failed = value; },
      fetchImpl: async (url, init) => {
        calls.push({ url, init });
        const path = new URL(url).pathname;
        if (path === failedPath) {
          if (failure) return failure;
          throw new Error(`${origin} ${token}`);
        }
        return path === '/metrics' ? Response.json(data) : Response.json({ ok: true });
      }
    });
    assert.deepEqual(calls.map(call => call.url).sort(), ['healthz', 'metrics', 'readyz'].map(p => `${origin}/${p}`));
    for (const { url, init } of calls) {
      assert.equal(init.redirect, 'error');
      assert.equal(init.method, 'GET');
      assert.deepEqual(init.headers, url.endsWith('/healthz') ? undefined : { Authorization: `Bearer ${token}` });
    }
    runs.unshift({ run_number: runNumber, id: 100 + runNumber, failed });
    return failed;
  }
  return { issues, writes, probe };
}

test('missing configuration does no work; persisted consecutive failures open, deduplicate, close and reopen one issue', async () => {
  for (const config of [{ origin: '', token }, { origin }, { origin, token: ' ' }]) {
    await runProbe({ ...config, api: assert.fail, fetchImpl: assert.fail, recordSample: assert.fail });
  }
  const { issues, writes, probe } = simulation();
  assert.equal(await probe(sample(), '/healthz'), true);
  assert.equal(await probe(), false);
  assert.equal(await probe(sample(), '/readyz'), true);
  assert.equal(writes.length, 0);
  await probe(sample(), '/metrics');
  assert.equal(writes.length, 1);
  assert.match(issues[0].title, /^🤖 Review dispatcher.*ops-alert/);
  assert.match(issues[0].body, /^<!-- review-dispatch:v1 .* -->[\s\S]*consecutive/);
  await probe(sample(), '/healthz');
  assert.equal(writes.length, 1);
  await probe();
  await probe();
  assert.equal(issues[0].state, 'closed');
  issues[0].title = 'Renamed alert';
  await probe({ ...sample(), heartbeat: null });
  await probe({ ...sample(), heartbeat: null });
  assert.equal(issues[0].state, 'open');
  assert.deepEqual(writes.map(write => write.method), ['POST', 'PATCH', 'PATCH']);
  assert.equal(issues.length, 1);
  assert.ok(!JSON.stringify(writes).includes(origin));
  assert.ok(!JSON.stringify(writes).includes(token));
});

test('redirects, unauthorized responses, and 200s without explicit readiness are not healthy', async () => {
  const { probe } = simulation();
  assert.equal(await probe(sample(), '/readyz', Response.json({ ok: false })), true);
  assert.equal(await probe(sample(), '/readyz', new Response('Sign in')), true);
  assert.equal(await probe(sample(), '/readyz', Response.json({ ok: true }, { status: 401 })), true);
  assert.equal(await probe(sample(), '/metrics', Response.redirect('https://elsewhere.invalid/')), true);
});

test('only authenticated off mode excuses absent sweeps, not liveness, metrics, or other alerts', async () => {
  const { issues, writes, probe } = simulation();
  const off = { ...sample(), mode: 'off', heartbeat: null };
  const notReady = () => Response.json({ ok: false }, { status: 503 });
  assert.equal(await probe(off, '/readyz', notReady()), false);
  assert.equal(await probe({ ...off, heartbeat: now - 16 * 60000 }, '/readyz', notReady()), false);
  assert.equal(writes.length, 0);
  assert.equal(await probe(off, '/healthz'), true);
  assert.equal(await probe(off, '/metrics', Response.json(off, { status: 401 })), true);
  assert.match(issues[0].body, /consecutive/);
  assert.equal(await probe({ ...off, errorRate: .3 }, '/readyz', notReady()), false);
  assert.match(issues[0].body, /Error rate/);
  await probe(off, '/readyz', notReady());
  assert.equal(issues[0].state, 'closed');
  assert.equal(await probe({ ...off, mode: 'unknown' }, '/readyz', notReady()), true);
  assert.equal(await probe({ mode: 'off' }), true);
  assert.equal(issues[0].state, 'open');
});

test('alert tracking is reconciled on creation, metadata drift, recovery and reopening without removing unrelated labels', async () => {
  const { issues, writes, probe } = simulation();
  const bad = { ...sample(), errorRate: .45 };
  await probe(bad);
  const alert = issues[0];
  const labels = status => [status, 'priority:p1', 'ops-tracking', 'bug'];
  assert.deepEqual(alert.labels.map(l => l.name), labels('status:ready'));
  assert.deepEqual(alert.assignees, [{ login: 'Nishad94' }]);
  alert.assignees = [{ login: 'other' }];
  alert.labels.push(...['status:blocked', 'priority:p0', 'studio', 'research', 'keep-me'].map(name => ({ name })));
  await probe(bad);
  assert.deepEqual(alert.labels.map(l => l.name), ['keep-me', ...labels('status:ready')]);
  assert.deepEqual(alert.assignees.map(a => a.login), ['other', 'Nishad94']);
  await probe(bad);
  assert.equal(writes.length, 2);
  alert.assignees = [];
  await probe();
  assert.equal(alert.state, 'closed');
  assert.deepEqual(alert.labels.map(l => l.name), ['keep-me', ...labels('status:needs-review')]);
  assert.deepEqual(alert.assignees, [{ login: 'Nishad94' }]);
  await probe(bad);
  assert.equal(alert.state, 'open');
  assert.deepEqual(alert.labels.map(l => l.name), ['keep-me', ...labels('status:ready')]);
});

test('thresholds alert immediately, update the bot-owned issue only and ignore untrusted endpoint text', async () => {
  const { issues, writes, probe } = simulation();
  const data = sample();
  data.heartbeat = now - 15 * 60000;
  data.analytics.cpuP99 = null;
  await probe(data);
  assert.equal(writes.length, 0);
  data.heartbeat--;
  data.queue.dead = 2;
  data.errorRate = .11;
  data.analytics.cpuP99 = 8.1;
  data.quota.neurons = .81;
  data.github.expiresAt = now + 14 * 86400000;
  data.actions = [{ at: now, action: origin }];
  data.quota[origin] = .99;
  await probe(data);
  const alert = issues[0];
  for (const reason of ['Heartbeat', 'Dead-letter', 'Error rate', 'CPU P99', 'neurons', 'token']) {
    assert.ok(alert.body.includes(reason));
  }
  issues.unshift({ ...alert, number: 7, user: { login: 'other' } }, { ...alert, number: 6, pull_request: {} });
  await probe({ ...sample(), errorRate: .22 });
  assert.equal(writes.length, 2);
  assert.ok(!alert.body.includes('Heartbeat'));
  await probe({ ...sample(), errorRate: '0' });
  assert.equal(writes.length, 2, 'invalid data cannot close an existing alert');
  await probe({ ...sample(), quota: { ...sample().quota, reads: 1.01 } });
  assert.match(alert.body, /consecutive/);
  assert.ok(!JSON.stringify(writes).includes(origin));
});
