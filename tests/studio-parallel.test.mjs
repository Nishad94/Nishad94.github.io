import assert from 'node:assert/strict';
import test from 'node:test';
import { planPrompt, runLanes } from '../.github/extensions/studio-parallel/planner.mjs';

test('prompt router collapses overlap, respects ordering and avoids speculative fanout', () => {
  const plan = planPrompt('Update the camera, touch controls and subway. Add a README section.', 2);
  assert.deepEqual(plan.lanes.map(l => l.name), ['scene', 'transit', 'docs']);
  assert.equal(plan.concurrency, 2);
  assert.equal(planPrompt('Update camera then document in README').concurrency, 1);
  assert.equal(planPrompt('push to prod').concurrency, 0);
  assert.equal(planPrompt('camera touch and pinch').lanes.length, 1);
});

test('parallel workflow hands failed units back and never runs the release', async () => {
  let active = 0, peak = 0;
  const result = await runLanes({
    args: { prompt: 'Improve camera and party chat, push to prod' },
    phase() {}, parallel: thunks => Promise.all(thunks.map(fn => fn())),
    async agent(prompt, { label }) {
      assert.match(prompt, /Do not touch shared files, deploy/);
      peak = Math.max(peak, ++active);
      await Promise.resolve();
      active--;
      return label === 'studio:rooms' ? null : 'done';
    }
  });
  if (planPrompt('camera and party chat').concurrency === 1) return assert.equal(result.status, 'coordinator-only');
  assert.equal(peak, 2);
  assert.equal(result.status, 'incomplete');
});
