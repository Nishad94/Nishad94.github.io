import assert from 'node:assert/strict';
import test from 'node:test';
import {
  advanceSfCycling, createSfCycling, renderSfCycling, SF_CYCLING_LIMIT_MS, SF_CYCLING_ROUTE
} from '../fogsplit/sf-cycling.js';

const pedaling = { pedal: true };
const braking = { pedal: true, brake: true };

test('riding is deterministic across frame sizes; climbing and braking affect pace', () => {
  const start = createSfCycling();
  const flat = advanceSfCycling(start, 5_000, pedaling);
  let sliced = start;
  for (let t = 13; t < 5_000; t += 13) sliced = advanceSfCycling(sliced, t, pedaling);
  assert.deepEqual(advanceSfCycling(sliced, 5_000, pedaling), flat);
  assert.equal(start.elapsedMs, 0);
  assert.ok(flat.distance > 0);

  const climbing = advanceSfCycling(flat, 8_000, pedaling);
  assert.equal(climbing.checkpoint, 1);
  assert.ok(climbing.speed < flat.speed);
  const coasting = advanceSfCycling(flat, 5_200);
  const slowing = advanceSfCycling(flat, 5_200, braking);
  assert.ok(slowing.speed < coasting.speed && coasting.speed < flat.speed);
  assert.ok(slowing.distance < coasting.distance);
});

test('the downhill turn requires a safe speed and faster finishes score lower', () => {
  const fast = advanceSfCycling(createSfCycling(), 19_000, pedaling);
  assert.equal(fast.checkpoint, 2);
  assert.deepEqual(advanceSfCycling(fast, 22_000, pedaling), { ...fast, elapsedMs: 22_000 });
  const makeFinish = delay => {
    const atTurn = advanceSfCycling(fast, 19_000 + delay, pedaling);
    const cleared = advanceSfCycling(atTurn, 19_300 + delay, braking);
    assert.equal(cleared.checkpoint, 3);
    const finish = advanceSfCycling(cleared, SF_CYCLING_LIMIT_MS, pedaling);
    assert.equal(finish.status, 'finished');
    assert.equal(finish.checkpoint, SF_CYCLING_ROUTE.length - 1);
    assert.equal(advanceSfCycling(finish, SF_CYCLING_LIMIT_MS), finish);
    return finish.elapsedMs;
  };
  assert.ok(makeFinish(0) < makeFinish(3_000));
});

test('idle and unfinished attempts time out, even with a delayed frame', () => {
  const idle = createSfCycling();
  const overdue = advanceSfCycling(idle, 10 * SF_CYCLING_LIMIT_MS);
  assert.deepEqual(overdue, {
    ...idle, status: 'timed-out', elapsedMs: SF_CYCLING_LIMIT_MS
  });
  assert.equal(advanceSfCycling(overdue, 10 * SF_CYCLING_LIMIT_MS, pedaling), overdue);
  assert.equal(advanceSfCycling(idle, SF_CYCLING_LIMIT_MS, pedaling).status, 'timed-out');
});

function journalHarness() {
  let now = 0;
  let id = 0;
  const frames = new Map();
  const win = Object.assign(new EventTarget(), {
    performance: { now: () => now },
    requestAnimationFrame: fn => { frames.set(++id, fn); return id; },
    cancelAnimationFrame: token => frames.delete(token)
  });
  const doc = Object.assign(new EventTarget(), { defaultView: win, activeElement: null });

  class Node extends EventTarget {
    ownerDocument = doc;
    children = [];
    parent = null;
    style = {};
    hidden = false;
    captured = new Set();

    append(...nodes) {
      for (const node of nodes) {
        node.parent = this;
        this.children.push(node);
      }
    }

    remove() {
      this.parent.children = this.parent.children.filter(node => node !== this);
      this.parent = null;
    }

    get isConnected() { return this === container || !!this.parent?.isConnected; }
    closest() { return this.hidden ? this : this.parent?.closest(); }
    contains(node) { return this === node || this.children.some(child => child.contains(node)); }
    focus() { doc.activeElement = this; }
    setAttribute() {}
    hasPointerCapture(id) { return this.captured.has(id); }
    setPointerCapture(id) { this.captured.add(id); }
    releasePointerCapture(id) { this.captured.delete(id); }
  }

  const container = new Node();
  const calls = { focus: [], finish: [] };
  const text = (tag, value) => Object.assign(new Node(), { tag, textContent: value });
  const button = (label, run) => {
    const node = text('button', label);
    node.addEventListener('click', run);
    return node;
  };
  const event = (node, type, props = {}) => node.dispatchEvent(Object.assign(
    new Event(type, { cancelable: true }), props
  ));
  const dispose = renderSfCycling(container, {
    button, text,
    focusTarget: spot => calls.focus.push(spot),
    onFinish: result => calls.finish.push(result)
  });
  const [root] = container.children;
  const [, , stats, progress, status, start, controls] = root.children;
  const [pedal, brake] = controls.children;
  const step = ms => {
    now += ms;
    for (const [token, fn] of [...frames]) {
      if (frames.delete(token)) fn(now);
    }
  };
  return { container, root, win, doc, calls, frames, stats, progress, status, start, controls, pedal, brake, step, event, dispose };
}

test('Journal timeout supports replay, keyboard pedaling, touch braking, and one result per finish', () => {
  const h = journalHarness();
  h.event(h.start, 'click');
  h.step(SF_CYCLING_LIMIT_MS);
  assert.match(h.status.textContent, /Time is up/);
  assert.equal(h.start.textContent, 'Ride again');
  assert.equal(h.frames.size, 0);
  assert.deepEqual(h.calls.finish, []);

  h.calls.focus.length = 0;
  h.event(h.start, 'click');
  assert.equal(h.doc.activeElement, h.pedal);
  assert.equal(h.event(h.controls, 'keydown', { code: 'ArrowUp' }), false);
  h.step(19_000);
  assert.match(h.status.textContent, /Too fast/);
  assert.match(h.stats.textContent, /2\/4 checkpoints/);
  assert.equal(h.progress.value, 3);
  h.event(h.brake, 'pointerdown', { pointerId: 7, button: 0 });
  assert.equal(h.brake.hasPointerCapture(7), true);
  h.step(300);
  h.event(h.brake, 'pointerup', { pointerId: 7 });
  assert.match(h.status.textContent, /Nob Hill finish/);

  h.step(12_000);
  assert.match(h.status.textContent, /Finished/);
  assert.equal(h.doc.activeElement, h.start);
  h.step(SF_CYCLING_LIMIT_MS);
  assert.equal(h.calls.finish.length, 1);
  assert.ok(h.calls.finish[0].score > 0 && h.calls.finish[0].score < SF_CYCLING_LIMIT_MS);
  assert.match(h.calls.finish[0].label, /^\d+\.\d{2} s$/);
  assert.deepEqual(h.calls.focus, SF_CYCLING_ROUTE.map(({ x, z, area }) => ({ x, z, area })));
  h.dispose();
});

test('blur releases a held pedal; cleanup cancels a live ride and removes only its section', () => {
  const h = journalHarness();
  const sibling = new h.root.constructor();
  h.container.append(sibling);
  h.event(h.start, 'click');
  h.event(h.pedal, 'pointerdown', { pointerId: 8, button: 0 });
  h.event(h.win, 'blur');
  h.step(5_000);
  assert.equal(h.progress.value, 0);
  assert.equal(h.pedal.hasPointerCapture(8), false);

  h.event(h.pedal, 'pointerdown', { pointerId: 9, button: 0 });
  h.step(1_000);
  assert.ok(h.progress.value > 0);
  h.dispose();
  h.dispose();
  assert.equal(h.frames.size, 0);
  assert.equal(h.pedal.hasPointerCapture(9), false);
  assert.deepEqual(h.container.children, [sibling]);
  h.event(h.start, 'click');
  h.step(SF_CYCLING_LIMIT_MS);
  assert.equal(h.calls.focus.length, 1);
  assert.deepEqual(h.calls.finish, []);
});
