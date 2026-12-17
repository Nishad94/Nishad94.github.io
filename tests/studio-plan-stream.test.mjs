import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { collectPlanStream } from '../scripts/studio-server.mjs';

test('collectPlanStream parses plan.md todos, applies status overrides, and maintains bounded 20s snapshot history', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'studio-plan-test-'));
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
