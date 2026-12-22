import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  MAX_REMOTE_PLAYERS,
  MAX_PENDING_POSITIONS,
  STALE_PLAYER_MS,
  HUMAN_BADGE,
  HUMAN_RING_COLOR,
  sanitizeDisplayName,
  formatDeviceRole,
  sanitizeRemotePlayers,
  isHumanWalker,
  createRemotePlayerTracker
} from '../fogsplit/pune/remote-players.js';
import { createMultiplayerClient } from '../fogsplit/multiplayer.js';
import {
  ROSTER,
  ROSTER_BY_ID,
  buildWalkNet,
  heroZones,
  insideHero
} from '../fogsplit/pune/people-data.js';
import { attachPeopleUi, openRoomChat, BADGE } from '../fogsplit/pune/people-ui.js';
import { LANDMARKS, worldOf } from '../fogsplit/pune/landmarks.js';
import { GRID_SIZE } from '../fogsplit/pune/geo.js';

function pack(points, q = 4) {
  const out = [];
  let px = 0, py = 0;
  for (const [gx, gy] of points) {
    const x = Math.round(gx * q), y = Math.round(gy * q);
    out.push(x - px, y - py);
    px = x; py = y;
  }
  return out;
}

function syntheticVectors() {
  const roads = { primary: [], secondary: [], tertiary: [], minor: [], lane: [] };
  for (const lm of LANDMARKS) {
    const w = worldOf(lm);
    const gx = (w.x / 14 + 0.5) * GRID_SIZE;
    const gy = (w.z / 14 + 0.5) * GRID_SIZE;
    roads.minor.push(pack([[gx - 30, gy + 1], [gx, gy + 1], [gx + 30, gy + 1]]));
    roads.lane.push(pack([[gx + 4, gy - 25], [gx + 4, gy + 25]]));
  }
  return { q: 4, roads };
}

function createFakeDom() {
  class FakeClassList {
    constructor(el) { this.el = el; }
    _set() { return new Set((this.el.className || '').split(/\s+/).filter(Boolean)); }
    _save(s) { this.el.className = [...s].join(' '); }
    add(...names) { const s = this._set(); names.forEach(n => s.add(n)); this._save(s); }
    remove(...names) { const s = this._set(); names.forEach(n => s.delete(n)); this._save(s); }
    contains(name) { return this._set().has(name); }
    toggle(name, force) {
      const s = this._set();
      const on = force === undefined ? !s.has(name) : Boolean(force);
      if (on) s.add(name); else s.delete(name);
      this._save(s);
      return on;
    }
  }

  class FakeElement {
    constructor(tag, doc) {
      this.tagName = tag.toUpperCase();
      this.ownerDocument = doc;
      this.children = [];
      this.parentNode = null;
      this.attrs = new Map();
      this.dataset = {};
      this.listeners = new Map();
      this.classList = new FakeClassList(this);
      this.hidden = false;
      this.disabled = false;
      this.value = '';
      this.title = '';
      this.scrollTop = 0;
      this.scrollHeight = 0;
      this._text = '';
      this._innerHTML = '';
    }
    get id() { return this.attrs.get('id') || ''; }
    set id(v) { this.attrs.set('id', String(v)); }
    get className() { return this.attrs.get('class') || ''; }
    set className(v) { this.attrs.set('class', String(v)); }
    get textContent() {
      return this._text + this.children.map(c => c.textContent).join('');
    }
    set textContent(v) {
      this.children = [];
      this._text = String(v);
    }
    get innerHTML() { return this._innerHTML; }
    set innerHTML(html) {
      this._innerHTML = String(html);
      this.children = [];
      // Parse the static template structure used by attachPeopleUi (.talk-* elements).
      const add = (tag, cls, text = '') => {
        const el = this.ownerDocument.createElement(tag);
        el.className = cls;
        if (text) el.textContent = text;
        this.appendChild(el);
        return el;
      };
      if (html.includes('talk-head')) {
        add('div', 'talk-avatar');
        add('strong', 'talk-name');
        add('span', 'talk-role');
        add('span', 'talk-badge');
        add('button', 'talk-close');
        add('ol', 'talk-log');
        add('div', 'talk-quick');
        add('form', 'talk-form');
        add('input', 'talk-input');
        add('button', 'talk-send');
        const footMatch = html.match(/<p class="talk-foot">([\s\S]*?)<\/p>/);
        const footText = footMatch ? footMatch[1].replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').trim() : '';
        const foot = add('p', 'talk-foot', footText);
        const roomBtn = this.ownerDocument.createElement('button');
        roomBtn.className = 'talk-room';
        foot.appendChild(roomBtn);
      }
    }
    setAttribute(k, v) { this.attrs.set(k, String(v)); }
    getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
    appendChild(child) {
      if (child.parentNode) child.remove();
      child.parentNode = this;
      this.children.push(child);
      return child;
    }
    replaceChildren(...nodes) {
      this.children = [];
      for (const n of nodes) this.appendChild(n);
    }
    remove() {
      if (!this.parentNode) return;
      this.parentNode.children = this.parentNode.children.filter(c => c !== this);
      this.parentNode = null;
    }
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, new Set());
      this.listeners.get(type).add(fn);
    }
    removeEventListener(type, fn) { this.listeners.get(type)?.delete(fn); }
    click() {
      const ev = { type: 'click', target: this, preventDefault() {}, stopPropagation() {} };
      for (const fn of [...(this.listeners.get('click') || [])]) fn(ev);
    }
    focus() { this.ownerDocument.activeElement = this; }
    blur() { if (this.ownerDocument.activeElement === this) this.ownerDocument.activeElement = null; }
    querySelector(sel) {
      const walk = node => {
        for (const c of node.children) {
          if (sel.startsWith('.') && c.classList.contains(sel.slice(1))) return c;
          if (sel.startsWith('#') && c.id === sel.slice(1)) return c;
          const nested = walk(c);
          if (nested) return nested;
        }
        return null;
      };
      return walk(this);
    }
  }

  const byId = new Map();
  const doc = {
    activeElement: null,
    body: null,
    createElement(tag) { return new FakeElement(tag, doc); },
    getElementById(id) { return byId.get(id) || null; },
    register(id, tag = 'div') {
      const el = new FakeElement(tag, doc);
      el.id = id;
      byId.set(id, el);
      doc.body.appendChild(el);
      return el;
    }
  };
  doc.body = new FakeElement('body', doc);
  const win = {
    listeners: new Map(),
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, new Set());
      this.listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) { this.listeners.get(type)?.delete(fn); }
  };
  return { doc, win };
}

test('remote players: filters selfId, stale timestamps, malformed rows, deduplicates and enforces the 16-player cap', () => {
  const now = 1_700_000_000_000;
  const raw = [
    { id: 'p_self', name: 'Windows laptop', device: 'laptop', lastSeenMs: now },
    null,
    undefined,
    'not-an-object',
    42,
    {},
    { id: '   ', name: 'Blank Id', device: 'phone', lastSeenMs: now },
    { id: 999, name: 'Numeric Id', device: 'phone', lastSeenMs: now },
    { id: 'p_stale', name: 'Old Phone', device: 'phone', lastSeenMs: now - STALE_PLAYER_MS - 1 },
    { id: 'p_zero', name: 'Zero Time', device: 'phone', lastSeenMs: 0 },
    { id: 'p_nan', name: 'NaN Time', device: 'phone', lastSeenMs: Number.NaN },
    { id: 'p_bad_ts', name: 'Bad Time', device: 'phone', lastSeenMs: 'recent' },
    { id: 'p_dup', name: 'Older Name', device: 'phone', lastSeenMs: now - 5000 },
    { id: 'p_dup', name: 'iPhone', device: 'phone', lastSeenMs: now - 1000 },
    { id: 'p_local_fresh', name: 'MacBook', device: 'laptop' },
    { id: 'p_xss', name: '  <img src=x onerror=alert(1)>\u0007  ', device: 'phone', lastSeenMs: now - 2000 },
    { id: 'p_blank_name', name: '   \u0000\t  ', device: 'tablet', lastSeenMs: now - 3000 }
  ];

  const cleaned = sanitizeRemotePlayers(raw, 'p_self', { nowMs: now });
  assert.deepEqual(cleaned.map(p => p.id), ['p_local_fresh', 'p_dup', 'p_xss', 'p_blank_name']);
  assert.equal(cleaned.find(p => p.id === 'p_dup').name, 'iPhone');
  assert.equal(cleaned.find(p => p.id === 'p_blank_name').name, 'Player');
  assert.equal(cleaned.find(p => p.id === 'p_xss').name, '<img src=x onerror=alert(1)>'.slice(0, 28));
  assert.equal(sanitizeDisplayName('  A\u0000B\n\tC  '), 'AB C');

  // Cap check: 24 valid players -> deterministically keep the 16 freshest.
  const many = Array.from({ length: 24 }, (_, i) => ({
    id: `p_${String(i).padStart(2, '0')}`,
    name: `Player ${i}`,
    device: i % 2 ? 'phone' : 'laptop',
    lastSeenMs: now - (24 - i) * 100
  }));
  const capped = sanitizeRemotePlayers(many, 'p_self', { nowMs: now });
  assert.equal(capped.length, MAX_REMOTE_PLAYERS);
  assert.equal(MAX_REMOTE_PLAYERS, 16);
  assert.equal(capped[0].id, 'p_23');
  assert.equal(capped.at(-1).id, 'p_08');
  assert.deepEqual(sanitizeRemotePlayers(null, 'p_self'), []);
});

test('remote players: human badge & roles are strictly separated from AI / Owner AI / Pet roster characters', () => {
  const now = 1_700_000_000_000;
  const players = sanitizeRemotePlayers([
    { id: 'p_1', name: 'iPhone', device: 'phone', lastSeenMs: now },
    { id: 'p_2', name: 'Windows laptop', device: 'laptop', lastSeenMs: now },
    { id: 'p_3', name: 'Asha', device: 'phone', lastSeenMs: now },
    { id: 'p_4', name: 'Dev', device: 'tablet', lastSeenMs: now },
    { id: 'p_5', name: 'Riya', device: 'laptop', lastSeenMs: now }
  ], 'p_me', { nowMs: now });

  assert.equal(players[0].role, 'Multiplayer · iPhone');
  assert.equal(players[1].role, 'Multiplayer · Windows laptop');
  assert.equal(players[2].role, 'Multiplayer · Phone');
  assert.equal(players[3].role, 'Multiplayer · Tablet');
  assert.equal(players[4].role, 'Multiplayer · Laptop');
  assert.equal(formatDeviceRole('Windows laptop', 'Custom'), 'Multiplayer · Windows laptop');

  for (const p of players) {
    assert.equal(p.kind, 'human');
    assert.equal(p.badge, HUMAN_BADGE);
    assert.equal(HUMAN_BADGE, 'Human');
    assert.equal(isHumanWalker(p), true);
  }

  for (const ai of ROSTER) {
    assert.notEqual(ai.kind, 'human');
    assert.equal(isHumanWalker({ person: ai }), false);
    assert.ok(BADGE[ai.kind], `AI kind ${ai.kind} has an explicit Talk badge`);
  }
  assert.equal(BADGE.human, undefined, 'Human players must not have an AI Talk badge');
});

test('remote players: deterministic Pune walk-net placement, hero-plate clearance, and smooth walking motion', () => {
  const net = buildWalkNet(syntheticVectors());
  const zones = heroZones();
  const now = 1_700_000_000_000;
  const room = [
    { id: 'p_alpha', name: 'iPhone', device: 'phone', lastSeenMs: now },
    { id: 'p_beta', name: 'Windows laptop', device: 'laptop', lastSeenMs: now }
  ];

  const t1 = createRemotePlayerTracker({ net });
  const t2 = createRemotePlayerTracker({ net });
  t1.sync(room, 'p_self', now);
  t2.sync(room, 'p_self', now);

  const snap = tracker => tracker.list().map(w => ({
    id: w.playerId,
    chain: w.chain,
    x: +w.x.toFixed(6),
    z: +w.z.toFixed(6),
    yaw: +w.yaw.toFixed(6),
    look: w.look,
    ringColor: w.person.ringColor
  }));
  assert.deepEqual(snap(t1), snap(t2), 'same players on same street net spawn identically');
  assert.equal(t1.get('p_alpha').person.ringColor, HUMAN_RING_COLOR);
  assert.equal(t1.get('p_alpha').person.isHuman, true);
  assert.equal(t1.get('p_alpha').person.isAi, false);

  const startPos = new Map(t1.list().map(w => [w.playerId, { x: w.x, z: w.z, phase: w.phase }]));
  for (let i = 0; i < 200; i++) {
    t1.update(0.05);
    for (const w of t1.list()) {
      assert.ok(!insideHero(zones, w.x, w.z), `${w.playerId} must stay outside landmark plates at step ${i}`);
    }
  }
  for (const w of t1.list()) {
    const p0 = startPos.get(w.playerId);
    assert.ok(Math.hypot(w.x - p0.x, w.z - p0.z) > 0.001, `${w.playerId} walked along Pune streets`);
    assert.ok(w.phase > p0.phase, `${w.playerId} advanced walk animation phase`);
  }
});

test('remote players: join, steady poll update, rename, leave, and reconnect work without resets or leaks', () => {
  const net = buildWalkNet(syntheticVectors());
  const tracker = createRemotePlayerTracker({ net });
  let now = 1_700_000_000_000;

  // Initial join
  const r1 = tracker.sync([
    { id: 'p_self', name: 'Me', device: 'laptop', lastSeenMs: now },
    { id: 'p_a', name: 'iPhone', device: 'phone', lastSeenMs: now }
  ], 'p_self', now);
  assert.equal(r1.added.length, 1);
  assert.equal(r1.removed.length, 0);
  assert.equal(tracker.count, 1);

  const walkerA = tracker.get('p_a');
  for (let i = 0; i < 20; i++) tracker.update(0.05);
  const posAfterWalk = { x: walkerA.x, z: walkerA.z, phase: walkerA.phase };

  // Repeated room poll keeps existing walker instance & continuous coordinates
  now += 1500;
  const r2 = tracker.sync([
    { id: 'p_self', name: 'Me', device: 'laptop', lastSeenMs: now },
    { id: 'p_a', name: 'iPhone', device: 'phone', lastSeenMs: now },
    { id: 'p_b', name: 'MacBook', device: 'laptop', lastSeenMs: now }
  ], 'p_self', now);
  assert.equal(r2.added.length, 1);
  assert.equal(r2.added[0].playerId, 'p_b');
  assert.equal(r2.updated.length, 0);
  assert.equal(tracker.get('p_a'), walkerA, 'existing walker instance is preserved across polls');
  assert.equal(walkerA.x, posAfterWalk.x);
  assert.equal(walkerA.z, posAfterWalk.z);

  // Metadata rename updates in place
  now += 1500;
  const r3 = tracker.sync([
    { id: 'p_a', name: 'Asha', device: 'phone', lastSeenMs: now },
    { id: 'p_b', name: 'MacBook', device: 'laptop', lastSeenMs: now }
  ], 'p_self', now);
  assert.equal(r3.updated.length, 1);
  assert.equal(walkerA.person.name, 'Asha');
  assert.equal(walkerA.person.role, 'Multiplayer · Phone');

  // Leave p_a
  now += 1500;
  const r4 = tracker.sync([{ id: 'p_b', name: 'MacBook', device: 'laptop', lastSeenMs: now }], 'p_self', now);
  assert.deepEqual(r4.removed.map(w => w.playerId), ['p_a']);
  assert.equal(tracker.get('p_a'), null);
  assert.equal(tracker.count, 1);

  // Reconnect p_a
  now += 1500;
  const r5 = tracker.sync([
    { id: 'p_a', name: 'iPhone', device: 'phone', lastSeenMs: now },
    { id: 'p_b', name: 'MacBook', device: 'laptop', lastSeenMs: now }
  ], 'p_self', now);
  assert.deepEqual(r5.added.map(w => w.playerId), ['p_a']);
  assert.equal(tracker.count, 2);

  // Disconnecting from room clears all walkers
  const r6 = tracker.sync([], 'p_self', now);
  assert.equal(r6.removed.length, 2);
  assert.equal(tracker.count, 0);
});

test('remote players: smooth interpolation toward reported world coordinates without teleporting', () => {
  const net = buildWalkNet(syntheticVectors());
  const tracker = createRemotePlayerTracker({ net });
  const now = 1_700_000_000_000;
  tracker.sync([{ id: 'p_move', name: 'iPhone', device: 'phone', lastSeenMs: now }], 'p_self', now);
  const w = tracker.get('p_move');
  const target = { x: w.x + 0.4, z: w.z - 0.3 };

  assert.equal(tracker.reportPosition('p_move', target), true);
  assert.equal(tracker.reportPosition('p_move', { x: Number.NaN, z: 0 }), false);
  assert.equal(tracker.reportPosition('p_move', { x: 999, z: 0 }), false);
  assert.equal(tracker.reportPosition('   ', target), false);

  const initialDist = Math.hypot(target.x - w.x, target.z - w.z);
  tracker.update(0.05);
  const afterOneStep = Math.hypot(target.x - w.x, target.z - w.z);
  assert.ok(afterOneStep < initialDist && afterOneStep > initialDist * 0.5,
    `interpolates smoothly without teleporting (${initialDist.toFixed(4)} -> ${afterOneStep.toFixed(4)})`);

  for (let i = 0; i < 60; i++) tracker.update(0.05);
  assert.ok(Math.hypot(target.x - w.x, target.z - w.z) < 0.01, 'converges smoothly onto reported target');
});

test('remote players: buffers coordinate reports before roster sync, bounds buffer, and clears on room change', () => {
  const net = buildWalkNet(syntheticVectors());
  const tracker = createRemotePlayerTracker({ net });
  const now = 1_700_000_000_000;

  // Join room-a with only self; event with coords for newly discovered peer arrives before roster poll.
  tracker.sync([{ id: 'p_self', name: 'Me', device: 'laptop', lastSeenMs: now }], 'p_self', { nowMs: now, roomId: 'room-a' });
  const firstPos = { x: 1.1, z: -0.9 };
  const latestPos = { x: 1.45, z: -1.15 };
  assert.equal(tracker.reportPosition('p_new', firstPos), true);
  assert.equal(tracker.reportPosition('p_new', latestPos), true);
  assert.equal(tracker.pendingCount, 1);

  // Subsequent roster sync in the same room consumes buffered coordinates instead of dropping them.
  tracker.sync([
    { id: 'p_self', name: 'Me', device: 'laptop', lastSeenMs: now + 500 },
    { id: 'p_new', name: 'iPhone', device: 'phone', lastSeenMs: now + 500 }
  ], 'p_self', { nowMs: now + 500, roomId: 'room-a' });
  const w = tracker.get('p_new');
  assert.ok(w, 'walker spawned on sync');
  assert.ok(Math.hypot(w.x - latestPos.x, w.z - latestPos.z) < 0.02, 'spawned at latest buffered coordinates');
  assert.equal(tracker.pendingCount, 0, 'buffered position consumed');

  // Buffer is bounded to MAX_PENDING_POSITIONS.
  for (let i = 0; i < MAX_PENDING_POSITIONS + 20; i++) {
    tracker.reportPosition(`p_buf_${i}`, { x: 0.5, z: 0.5 });
  }
  assert.equal(tracker.pendingCount, MAX_PENDING_POSITIONS);

  // Switching rooms clears pending reports so old-room coordinates never apply in the new room.
  tracker.reportPosition('p_cross', { x: 2.2, z: 2.2 });
  tracker.sync([{ id: 'p_self', name: 'Me', device: 'laptop', lastSeenMs: now + 1000 }], 'p_self', { nowMs: now + 1000, roomId: 'room-b' });
  assert.equal(tracker.pendingCount, 0);
  tracker.sync([
    { id: 'p_self', name: 'Me', device: 'laptop', lastSeenMs: now + 1500 },
    { id: 'p_cross', name: 'MacBook', device: 'laptop', lastSeenMs: now + 1500 }
  ], 'p_self', { nowMs: now + 1500, roomId: 'room-b' });
  const cross = tracker.get('p_cross');
  assert.ok(Math.hypot(cross.x - 2.2, cross.z - 2.2) > 0.05, 'cleared old-room coords did not apply in room-b');

  // Disconnect (roomId: null) also clears pending reports.
  tracker.reportPosition('p_after_leave', { x: -1.5, z: 1.5 });
  assert.equal(tracker.pendingCount, 1);
  tracker.sync([], 'p_self', { nowMs: now + 2000, roomId: null, resetPending: true });
  assert.equal(tracker.pendingCount, 0);
});

test('remote players: freshness uses the snapshot clock so viewer clock skew never drops fresh server players', () => {
  const serverNow = 1_700_000_000_000;
  const viewerFastByTwoMinutes = serverNow + 120_000;
  const viewerSlowByTwoMinutes = serverNow - 120_000;

  const serverSnapshot = [
    { id: 'p_self', name: 'Windows laptop', device: 'laptop', lastSeenMs: serverNow },
    { id: 'p_fresh', name: 'iPhone', device: 'phone', lastSeenMs: serverNow - 3_000 },
    { id: 'p_stale', name: 'Old Tablet', device: 'tablet', lastSeenMs: serverNow - STALE_PLAYER_MS - 1_000 }
  ];

  // Viewer clock 2 minutes ahead of server: fresh player MUST remain, stale player still dropped.
  const fastResult = sanitizeRemotePlayers(serverSnapshot, 'p_self', { nowMs: viewerFastByTwoMinutes });
  assert.deepEqual(fastResult.map(p => p.id), ['p_fresh']);

  // Viewer clock 2 minutes behind server: fresh player MUST remain, stale player still dropped.
  const slowResult = sanitizeRemotePlayers(serverSnapshot, 'p_self', { nowMs: viewerSlowByTwoMinutes });
  assert.deepEqual(slowResult.map(p => p.id), ['p_fresh']);

  // Snapshot containing only a remote player (no selfId) with a fast viewer clock is still preserved.
  const singleRemote = [{ id: 'p_only', name: 'iPhone', device: 'phone', lastSeenMs: serverNow - 2_000 }];
  assert.deepEqual(
    sanitizeRemotePlayers(singleRemote, 'p_self', { nowMs: viewerFastByTwoMinutes }).map(p => p.id),
    ['p_only']
  );

  // Tracker sync with a fast viewer clock keeps the remote human walker alive.
  const net = buildWalkNet(syntheticVectors());
  const tracker = createRemotePlayerTracker({ net });
  tracker.sync(serverSnapshot, 'p_self', { nowMs: viewerFastByTwoMinutes, roomId: 'skew-room' });
  assert.deepEqual(tracker.list().map(w => w.playerId), ['p_fresh']);
});

test('remote players: interpolation routes around Shaniwar Wada and overlapping landmark plates without ever entering insideHero', () => {
  const net = buildWalkNet(syntheticVectors());
  const zones = heroZones();
  const tracker = createRemotePlayerTracker({ net });
  const now = 1_700_000_000_000;

  // Opposite sides of Shaniwar Wada (exact antipodal straight line through the plinth center).
  const wada = worldOf(LANDMARKS.find(l => l.id === 'shaniwar-wada'));
  const startWada = { x: wada.x - 0.28, z: wada.z };
  const targetWada = { x: wada.x + 0.28, z: wada.z };
  assert.equal(insideHero(zones, startWada.x, startWada.z), false);
  assert.equal(insideHero(zones, targetWada.x, targetWada.z), false);

  tracker.sync([
    { id: 'p_wada', name: 'iPhone', device: 'phone', lastSeenMs: now, pos: startWada }
  ], 'p_self', now);
  const w = tracker.get('p_wada');
  assert.equal(tracker.reportPosition('p_wada', targetWada), true);

  for (let step = 1; step <= 120; step++) {
    tracker.update(0.05);
    assert.equal(
      insideHero(zones, w.x, w.z),
      false,
      `walker entered Shaniwar Wada exclusion zone on step ${step} at (${w.x.toFixed(4)}, ${w.z.toFixed(4)})`
    );
  }
  assert.ok(
    Math.hypot(w.x - targetWada.x, w.z - targetWada.z) < 0.015,
    `walker must converge around Shaniwar Wada to target (remaining dist ${Math.hypot(w.x - targetWada.x, w.z - targetWada.z).toFixed(4)})`
  );

  // Overlapping landmark plates: West End Mall + Wireless Colony.
  const mall = worldOf(LANDMARKS.find(l => l.id === 'west-end-mall'));
  const startMall = { x: mall.x - 0.36, z: mall.z + 0.04 };
  const targetMall = { x: mall.x + 0.36, z: mall.z - 0.04 };
  assert.equal(insideHero(zones, startMall.x, startMall.z), false);
  assert.equal(insideHero(zones, targetMall.x, targetMall.z), false);

  tracker.sync([
    { id: 'p_mall', name: 'MacBook', device: 'laptop', lastSeenMs: now, pos: startMall }
  ], 'p_self', now);
  const wm = tracker.get('p_mall');
  assert.equal(tracker.reportPosition('p_mall', targetMall), true);

  for (let step = 1; step <= 160; step++) {
    tracker.update(0.05);
    assert.equal(
      insideHero(zones, wm.x, wm.z),
      false,
      `walker entered Mall/Colony exclusion zone on step ${step} at (${wm.x.toFixed(4)}, ${wm.z.toFixed(4)})`
    );
  }
  assert.ok(
    Math.hypot(wm.x - targetMall.x, wm.z - targetMall.z) < 0.02,
    `walker must converge around Mall/Colony to target (remaining dist ${Math.hypot(wm.x - targetMall.x, wm.z - targetMall.z).toFixed(4)})`
  );

  // Target reported inside Shaniwar Wada (nudged onto the rim) from the opposite side also stays outside and converges.
  tracker.sync([
    { id: 'p_rim', name: 'iPhone', device: 'phone', lastSeenMs: now, pos: startWada }
  ], 'p_self', now);
  const wr = tracker.get('p_rim');
  assert.equal(tracker.reportPosition('p_rim', { x: wada.x + 0.05, z: wada.z }), true);
  assert.equal(insideHero(zones, wr.target.x, wr.target.z), false);
  for (let step = 1; step <= 140; step++) {
    tracker.update(0.05);
    assert.equal(insideHero(zones, wr.x, wr.z), false, `rim-target walker entered exclusion zone on step ${step}`);
  }
  assert.ok(Math.hypot(wr.x - wr.target.x, wr.z - wr.target.z) < 0.015, 'converges onto nudged rim target');
});

async function waitFor(predicate, timeoutMs = 1500) {
  const deadline = Date.now() + timeoutMs;
  while (!predicate()) {
    if (Date.now() > deadline) return false;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  return true;
}

test('multiplayer BroadcastChannel fallback: announces peers into status.players, feeds Human walkers, and expires silent peers', async t => {
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('offline'); });

  let clock = 1_700_000_000_000;
  const now = () => clock;
  const room = `pune-bc-${Math.floor(Math.random() * 1e9)}`;
  let statusA = null;
  let statusB = null;

  const a = createMultiplayerClient({ now, peerTtlMs: 300, pollIntervalMs: 35, onStatusChange: s => { statusA = s; } });
  const b = createMultiplayerClient({ now, peerTtlMs: 300, pollIntervalMs: 35, onStatusChange: s => { statusB = s; } });
  t.after(() => { a.leave(); b.leave(); });

  await a.join(room);
  await b.join(room);
  const discovered = await waitFor(() =>
    statusA?.players.some(p => p.id === b.getIdentity().id) &&
    statusB?.players.some(p => p.id === a.getIdentity().id)
  );
  assert.equal(discovered, true, 'both BroadcastChannel peers discover each other in status.players');

  assert.equal(statusA.storageBackend, 'local-browser+broadcast');
  assert.equal(statusB.storageBackend, 'local-browser+broadcast');

  const walkersForA = sanitizeRemotePlayers(statusA.players, statusA.identity.id, { nowMs: now() });
  assert.equal(walkersForA.length, 1);
  assert.equal(walkersForA[0].id, b.getIdentity().id);
  assert.equal(walkersForA[0].kind, 'human');
  assert.equal(walkersForA[0].badge, HUMAN_BADGE);

  // Switching B to a different room removes B immediately from A's roster.
  await b.join(`${room}-other`);
  assert.equal(
    await waitFor(() => !statusA.players.some(p => p.id === b.getIdentity().id)),
    true,
    'A removes B immediately when B switches rooms'
  );

  // Rejoining and calling explicit leave() also removes B immediately.
  await b.join(room);
  assert.equal(await waitFor(() => statusA.players.some(p => p.id === b.getIdentity().id)), true);
  b.leave();
  assert.equal(
    await waitFor(() => !statusA.players.some(p => p.id === b.getIdentity().id)),
    true,
    'A removes B immediately on leave'
  );

  // Silent peer expiry: announce a ghost peer over BroadcastChannel without heartbeats, advance clock past TTL.
  const ghost = new BroadcastChannel(`fogsplit-room:${room}`);
  t.after(() => { try { ghost.close(); } catch {} });
  ghost.postMessage({
    type: 'presence',
    playerId: 'p_ghost_tab',
    reply: true,
    player: { id: 'p_ghost_tab', name: 'iPhone', device: 'phone' }
  });
  assert.equal(
    await waitFor(() => statusA.players.some(p => p.id === 'p_ghost_tab')),
    true,
    'A records announced BroadcastChannel peer'
  );

  clock += 500;
  assert.equal(
    await waitFor(() => !statusA.players.some(p => p.id === 'p_ghost_tab')),
    true,
    'stale BroadcastChannel peer expires after TTL'
  );
});

test('multiplayer cloud + BroadcastChannel: departing peer stays suppressed across stale cloud polls until rejoin or room switch', async t => {
  let serverClock = 1_700_000_000_000;
  let localClock = 1_700_000_000_000;
  const cloudRooms = new Map();
  const roomRoster = r => {
    if (!cloudRooms.has(r)) cloudRooms.set(r, new Map());
    return cloudRooms.get(r);
  };

  t.mock.method(globalThis, 'fetch', async (url, opts = {}) => {
    if (opts.method === 'POST') {
      const body = JSON.parse(opts.body);
      const roster = roomRoster(body.roomId);
      roster.set(body.playerId, {
        id: body.playerId,
        name: body.playerName,
        device: body.device,
        lastSeenMs: serverClock
      });
      return Response.json({
        ok: true,
        roomId: body.roomId,
        storageBackend: 'cloudflare-durable-sqlite',
        players: [...roster.values()],
        events: []
      });
    }
    const u = new URL(url);
    const rId = u.searchParams.get('room');
    const roster = roomRoster(rId);
    return Response.json({
      roomId: rId,
      storageBackend: 'cloudflare-durable-sqlite',
      players: [...roster.values()],
      events: []
    });
  });

  const room = `pune-cloud-bc-${Math.floor(Math.random() * 1e9)}`;
  const otherRoom = `${room}-other`;
  let statusA = null;
  let statusB = null;

  const a = createMultiplayerClient({
    now: () => localClock,
    peerTtlMs: 35_000,
    pollIntervalMs: 40,
    onStatusChange: s => { statusA = s; }
  });
  const b = createMultiplayerClient({
    now: () => localClock,
    peerTtlMs: 35_000,
    pollIntervalMs: 40,
    onStatusChange: s => { statusB = s; }
  });
  t.after(() => { a.leave(); b.leave(); });

  await a.join(room);
  await b.join(room);
  await a.send('HEARTBEAT');
  assert.equal(
    await waitFor(() =>
      statusA?.storageBackend === 'cloudflare-durable-sqlite' &&
      statusA.players.some(p => p.id === b.getIdentity().id) &&
      statusB?.players.some(p => p.id === a.getIdentity().id)
    ),
    true,
    'both peers appear in cloud + BroadcastChannel roster'
  );

  // B switches rooms -> BroadcastChannel leave reaches A immediately while cloud still retains B's old lastSeenMs!
  await b.join(otherRoom);
  assert.equal(
    await waitFor(() => !statusA.players.some(p => p.id === b.getIdentity().id)),
    true,
    'A removes B immediately even though B is still in the cloud roster'
  );

  // Subsequent cloud poll returning the stale cloud lastSeenMs must NOT resurrect B.
  localClock += 1_000;
  await a.send('HEARTBEAT');
  assert.equal(
    statusA.players.some(p => p.id === b.getIdentity().id),
    false,
    'stale cloud roster poll keeps departed peer suppressed'
  );

  // Rejoin via a strictly newer cloud lastSeenMs (even without BroadcastChannel) restores B cleanly.
  serverClock += 5_000;
  roomRoster(room).set(b.getIdentity().id, {
    id: b.getIdentity().id,
    name: b.getIdentity().name,
    device: b.getIdentity().device,
    lastSeenMs: serverClock
  });
  await a.send('HEARTBEAT');
  assert.equal(
    statusA.players.some(p => p.id === b.getIdentity().id),
    true,
    'strictly newer cloud lastSeenMs clears suppression and restores peer'
  );

  // Depart again via BroadcastChannel leave, then rejoin via BroadcastChannel presence (even with unchanged cloud lastSeenMs).
  const bcFake = new BroadcastChannel(`fogsplit-room:${room}`);
  t.after(() => { try { bcFake.close(); } catch {} });
  bcFake.postMessage({ type: 'leave', playerId: b.getIdentity().id });
  assert.equal(
    await waitFor(() => !statusA.players.some(p => p.id === b.getIdentity().id)),
    true,
    'explicit BroadcastChannel leave suppresses peer again'
  );
  await a.send('HEARTBEAT');
  assert.equal(statusA.players.some(p => p.id === b.getIdentity().id), false);

  bcFake.postMessage({
    type: 'presence',
    playerId: b.getIdentity().id,
    reply: true,
    player: b.getIdentity()
  });
  assert.equal(
    await waitFor(() => statusA.players.some(p => p.id === b.getIdentity().id)),
    true,
    'fresh BroadcastChannel presence immediately clears departure suppression'
  );

  // Switching A to anotherRoom clears departedPeers so B (already in otherRoom's cloud roster) is visible immediately.
  bcFake.postMessage({ type: 'leave', playerId: b.getIdentity().id });
  assert.equal(await waitFor(() => !statusA.players.some(p => p.id === b.getIdentity().id)), true);
  await a.join(otherRoom);
  assert.equal(
    await waitFor(() => statusA.players.some(p => p.id === b.getIdentity().id)),
    true,
    'changing rooms clears departure suppression for the new room'
  );
});

test('people-ui: clicking a remote human walker opens & focuses Room chat and NEVER calls askPerson', async () => {
  const { doc, win } = createFakeDom();
  doc.register('btn-people', 'button');
  const mpBtn = doc.register('btn-multiplayer', 'button');
  mpBtn.classList.add('connected');
  let mpModalClicks = 0;
  mpBtn.addEventListener('click', () => { mpModalClicks++; });

  const partyChat = doc.register('party-chat', 'aside');
  partyChat.hidden = true; // room joined, no messages sent yet
  const partyBody = doc.register('party-body', 'div');
  partyBody.hidden = true;
  const partyToggle = doc.register('party-toggle', 'button');
  partyToggle.setAttribute('aria-expanded', 'false');
  partyToggle.addEventListener('click', () => {
    partyBody.hidden = false;
    partyToggle.setAttribute('aria-expanded', 'true');
  });
  const partyInput = doc.register('party-input', 'input');

  let askCalls = 0;
  const fakePeople = {
    peopleMode: false,
    suspended: false,
    setPeopleMode(on) { this.peopleMode = on; },
    select() {}
  };

  const ui = attachPeopleUi({
    people: fakePeople,
    doc,
    win,
    ask: async () => { askCalls++; return { text: 'should never run', source: 'ai' }; }
  });

  // First open an AI character so we verify the AI panel closes cleanly when switching to a human player.
  const aiWalker = { id: 1, x: 0, z: 0, person: ROSTER_BY_ID['anand-joshi'] };
  ui.handleSelect(aiWalker);
  const panel = doc.body.querySelector('.pune-talk');
  assert.equal(panel.hidden, false);
  const footText = panel.querySelector('.talk-foot').textContent;
  assert.match(footText, /AI-played fictional characters/i);
  assert.match(footText, /Human/);

  // Now select a remote human player from the multiplayer room.
  const net = buildWalkNet(syntheticVectors());
  const tracker = createRemotePlayerTracker({ net });
  tracker.sync([{ id: 'p_friend', name: 'iPhone', device: 'phone', lastSeenMs: Date.now() }], 'p_me');
  const humanWalker = tracker.get('p_friend');

  ui.handleSelect(humanWalker);
  assert.equal(panel.hidden, true, 'AI Talk dialog must close when selecting a real human');
  assert.equal(partyChat.hidden, false, 'Room chat (#party-chat) must open');
  assert.equal(partyBody.hidden, false, 'Room chat body must expand');
  assert.equal(partyToggle.getAttribute('aria-expanded'), 'true');
  assert.equal(doc.activeElement, partyInput, '#party-input must receive focus');
  assert.equal(askCalls, 0, 'askPerson must NEVER be invoked for a human player');
  assert.equal(mpModalClicks, 0);

  // Even calling ui.open(humanWalker) directly must route to Room chat and never open AI Talk.
  partyChat.hidden = true;
  doc.activeElement = null;
  ui.open(humanWalker);
  assert.equal(panel.hidden, true);
  assert.equal(partyChat.hidden, false);
  assert.equal(doc.activeElement, partyInput);
  assert.equal(askCalls, 0);

  // Disconnected footer button falls back to opening the multiplayer modal.
  mpBtn.classList.remove('connected');
  partyChat.hidden = true;
  assert.equal(openRoomChat({ doc, force: false }), false);
  assert.equal(mpModalClicks, 1);

  ui.dispose();
});

test('people.js renders chips strictly with textContent (never innerHTML) and cleans up remote walkers and InstancedMesh buffers on dispose', () => {
  const src = readFileSync(new URL('../fogsplit/pune/people.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /\.innerHTML\s*=/, 'people.js must never assign innerHTML for player/character chips');
  assert.match(src, /remoteChips\.clear\(\)/);
  assert.match(src, /remoteTracker\.clear\(\)/);
  assert.match(src, /auraGeo\.dispose\(\)/);
  assert.match(src, /auraMat\.dispose\(\)/);

  const disposeStart = src.indexOf('dispose() {');
  assert.ok(disposeStart > 0);
  const disposeBody = src.slice(disposeStart);
  const detachIdx = disposeBody.indexOf('group.removeFromParent()');
  const crowdDisposeIdx = disposeBody.indexOf('mesh.dispose()');
  const auraDisposeIdx = disposeBody.indexOf('humanAuraMesh.dispose()');
  const catDisposeIdx = disposeBody.indexOf('disposeGroupResources(catHolder)');
  assert.ok(detachIdx > 0, 'people.dispose must detach group');
  assert.ok(crowdDisposeIdx > 0 && crowdDisposeIdx < detachIdx, 'crowd InstancedMesh.dispose() must run before detaching people.group');
  assert.ok(auraDisposeIdx > 0 && auraDisposeIdx < detachIdx, 'remote-player aura InstancedMesh.dispose() must run before detaching people.group');
  assert.ok(catDisposeIdx > 0 && catDisposeIdx < detachIdx, 'catHolder resources must dispose before detaching people.group');
});
