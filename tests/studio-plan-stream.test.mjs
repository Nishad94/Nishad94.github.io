import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFile, mkdir, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { collectPlanStream } from '../scripts/studio-server.mjs';
import { createHistory } from '../scripts/studio-history.mjs';
import { groupEvents } from '../studio/timeline.js';

async function fixture() {
  const dir = `.studio-plan-test-${randomUUID()}`;
  await mkdir(dir);
  return dir;
}

test('collectPlanStream parses plan.md todos, applies status overrides, and maintains bounded 20s snapshot history', async () => {
  const dir = await fixture();
  try {
    const planPath = path.join(dir, 'plan.md');
    const statusPath = path.join(dir, 'status.json');
    await writeFile(planPath, [
      '# Test Crucible Plan',
      '',
      '## 1. Architecture',
      'Line one of overview.',
      '',
      '## 2. Todos',
      '1. **`task-alpha`** — Build streaming watcher.',
      '2. **`task-beta`** — Ship Node Factory.'
    ].join('\n'), 'utf8');
    await writeFile(statusPath, JSON.stringify({
      live_note: 'Test snapshot note',
      todo_states: { 'task-alpha': 'done', 'task-beta': 'in_progress' }
    }), 'utf8');

    const seedHistory = Array.from({ length: 65 }, (_, i) => ({
      seq: i + 1,
      captured_at: new Date(Date.now() - (65 - i) * 20000).toISOString(),
      reason: '20s-snapshot',
      plan_hash: '00000000',
      plan_chars: 10,
      todos_done: 0,
      todos_in_progress: 0,
      todos_total: 2,
      changed_files_count: 0,
      head: 'abc1234',
      note: 'seed'
    }));

    const out = await collectPlanStream({
      planFile: planPath,
      statusFile: statusPath,
      intervalSec: 20,
      snapshotHistory: seedHistory,
      reason: '20s-snapshot'
    });

    assert.equal(out.schema, 'sev1.studio-plan-stream.v1');
    assert.equal(out.plan_title, 'Test Crucible Plan');
    assert.equal(out.snapshot_interval_sec, 20);
    assert.equal(out.todos.length, 2);
    assert.equal(out.todos[0].status, 'done');
    assert.equal(out.todos[1].status, 'in_progress');
    assert.equal(out.snapshots.length, 60, 'rolling snapshot timeline must stay bounded at 60 entries');
    assert.equal(out.snapshots.at(-1).seq, 66);
    assert.equal(out.snapshots.at(-1).todos_done, 1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

const end = Date.parse('2026-01-10T12:00:00Z');
const quarter = 15 * 60000;
const plan = ts => ({
  snapshots: [{ captured_at: new Date(ts).toISOString(), head: 'abc1234', note: 'Local change' }],
  git: { changed_files: [{ code: 'M', path: 'studio.js' }] }
});

test('20s samples include both window endpoints, excluding older and future samples', () => {
  const events = Array.from({ length: 25923 }, (_, i) => ({
    type: 'snapshot', ts: end + (1 - i) * 20000, note: 'Local change'
  }));
  for (const minutes of [30, 60, 120, 240, 720, 8640]) {
    const { groups, eventCount } = groupEvents(events, { minutes, end });
    assert.equal(eventCount, minutes * 3 + 1);
    assert.deepEqual(groups.flatMap(g => g.events), events.slice(1, eventCount + 1));
    assert.deepEqual(groups.map(g => g.count), [1, ...Array(minutes / 15).fill(45)]);
  }
});

test('15-minute pages keep their original end and totals as new snapshots arrive', async t => {
  const dir = await fixture();
  t.after(() => rm(dir, { recursive: true, force: true }));
  const releases = Array.from({ length: 12 }, (_, i) => ({
    type: 'prod', ts: end - i * quarter, note: `Release ${i}`
  }));
  const history = createHistory(dir, { releases: async () => releases });
  const { body: first } = await history.request('feed', { minutes: 240, end });
  assert.equal(first.nextBefore, end - 9 * quarter);
  await history.record(plan(end + 20000));
  const { body: last } = await history.request('feed', { minutes: 240, end: first.end, before: first.nextBefore });
  assert.equal(last.nextBefore, null);
  assert.equal(last.eventCount, 12);
  assert.deepEqual([...first.groups, ...last.groups].map(g => g.start), releases.map(r => r.ts));
});

test('restart restores only six days of local snapshots; Copilot recaps require explicit opt-in', async t => {
  const dir = await fixture();
  t.after(() => rm(dir, { recursive: true, force: true }));
  const cutoff = end - 8640 * 60000;
  const calls = [];
  const options = {
    releases: async () => [{ type: 'prod', ts: end, head: 'def5678', note: 'Published' }],
    summarize: async input => { calls.push(input); return 'Recap'; }
  };
  const original = createHistory(dir, options);
  await original.record(plan(cutoff - 20000));
  await original.record(plan(cutoff));
  const signal = new AbortController().signal;
  assert.equal((await original.request('summary', { minutes: 30, end }, signal)).status, 503);

  const restarted = createHistory(dir, { ...options, copilot: true });
  await restarted.record(plan(end));
  const { body } = await restarted.request('feed', { minutes: 8640, end: end - 20000 });
  assert.equal(body.eventCount, 1);
  assert.equal(body.groups[0].events[0].ts, cutoff);
  assert.deepEqual(body.groups[0].events[0].files, ['M studio.js']);
  assert.equal(calls.length, 0);
  const recap = await restarted.request('summary', { minutes: 30, end, scope: 'prod' }, signal);
  assert.equal(recap.body.summary, 'Recap');
  assert.equal(calls.length, 1);
  assert.match(calls[0].production[0].item, /def5678 Published/);
  assert.deepEqual(calls[0].staging, []);
});
