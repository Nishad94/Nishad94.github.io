import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { cacheMetrics, metrics } from '../worker/review-metrics.js';
import { DAY, runtime, TICK } from '../worker/review-runtime.js';

function fixture(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(readFileSync(new URL('../worker/review-dispatch.sql', import.meta.url), 'utf8'));
  const queries = [];
  const env = {
    DISPATCH_MODE: 'on', GITHUB_DISPATCH_TOKEN: 'synthetic', SELF: {}, DISPATCHER_METRICS_TOKEN: 'synthetic-monitor',
    RECEIPTS: { prepare(sql) {
      const bind = (...args) => ({ all() {
        queries.push({ sql, args });
        return { results: db.prepare(sql).all(...args) };
      } });
      return { ...bind(), bind };
    } }
  };
  const get = async (path = '/metrics') => {
    const response = await metrics(new Request(`https://dispatcher.invalid${path}`, {
      headers: { Authorization: `Bearer ${env.DISPATCHER_METRICS_TOKEN}` }
    }), env);
    assert.equal(response.status, 200);
    return response.json();
  };
  return { db, env, get, queries };
}

test('sweep snapshot includes the pending heartbeat once and bounds warm poll reads without freezing quota or age', async t => {
  const { db, env, get, queries } = fixture(t);
  const midnight = 21000 * DAY;
  const now = midnight + 280 * TICK;
  let clock = now;
  t.mock.method(Date, 'now', () => clock);
  const record = db.prepare('INSERT INTO dispatch_metrics(bucket,key,value) VALUES (?,?,?)');
  for (let i = 1; i <= 7 * DAY / TICK; i++) {
    if (i !== 2) record.run(now - i * TICK, 'heartbeat', 1);
    record.run(now - i * TICK, 'neurons', 10);
  }
  const insert = db.prepare('INSERT INTO dispatch_jobs(id,pr,state,created,due) VALUES (?,1,?,?,?)');
  for (const [id, state, seconds] of [['a','done',180], ['b','queued',60], ['c','leased',10], ['d','dead',90]]) {
    insert.run(id, state, now - seconds * 1000, now);
  }
  for (let i = 0; i < 2; i++) {
    const ctx = await runtime(env, now).load();
    ctx.set('heartbeat', now);
    ctx.count('heartbeat');
    await cacheMetrics(ctx);
    await ctx.flush();
    assert.deepEqual((await get()).uptime, { day: 287 / 288, week: 2015 / 2016 });
  }
  // Completed history is retained, but sweeps must not rescan it.
  const states = queries.find(q => q.sql.includes('FROM dispatch_jobs'));
  const plan = db.prepare(`EXPLAIN QUERY PLAN ${states.sql}`).all(...states.args).map(r => r.detail).join('\n');
  assert.match(plan, /SEARCH dispatch_jobs USING (?:COVERING )?INDEX dispatch_due/);
  assert.doesNotMatch(plan, /SCAN dispatch_jobs/);
  queries.length = 0;
  assert.deepEqual(await get('/readyz'), { ok: true });
  assert.ok(!queries.some(q => q.sql.includes('FROM dispatch_metrics')));
  const first = await get();
  assert.equal(first.mode, 'on');
  assert.deepEqual(first.queue, { depth: 2, oldestSeconds: 60, dead: 1,
    states: { queued: 1, leased: 1, dead: 1 } });
  assert.equal(first.quota.neurons, .28);
  record.run(now, 'neurons', 400);
  db.prepare(`UPDATE dispatch_metrics SET value=value+100 WHERE key='neurons' AND bucket=?`).run(now - TICK);
  clock += 30000;
  const second = await get();
  assert.equal(second.queue.oldestSeconds, 90);
  assert.equal(second.quota.neurons, .33);
  assert.doesNotMatch(JSON.stringify(second), /synthetic|metrics_snapshot/);
  assert.ok(!queries.some(q => q.sql.includes('FROM dispatch_jobs')));
  for (const { sql, args } of queries.filter(q => q.sql.includes('FROM dispatch_metrics'))) {
    assert.ok(args[0] >= now - 2 * TICK, `unbounded poll: ${sql}`);
  }
});

test('off-mode cold polls refresh once per bucket and reset quota at UTC midnight without fabricating uptime', async t => {
  const { db, env, get, queries } = fixture(t);
  env.DISPATCH_MODE = 'off';
  const midnight = 21000 * DAY;
  let clock = midnight - TICK;
  t.mock.method(Date, 'now', () => clock);
  db.prepare(`INSERT INTO dispatch_metrics VALUES (?,'neurons',12000)`).run(midnight - 4 * TICK);
  for (let i = 0; i < 3; i++) {
    const data = await get();
    assert.equal(data.mode, 'off');
    assert.equal(data.heartbeat, null);
    assert.deepEqual(data.uptime, { day: null, week: null });
    assert.equal(data.quota.neurons, 1);
  }
  assert.equal(queries.filter(q => q.sql.includes('FROM dispatch_jobs')).length, 1);
  assert.equal(queries.filter(q => q.sql.includes("key='heartbeat'")).length, 1);
  clock = midnight;
  assert.equal((await get()).quota.neurons, 0);
});
