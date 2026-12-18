import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  MAX_REMOTE_PLAYERS,
  STALE_PLAYER_MS,
  HUMAN_BADGE,
  HUMAN_RING_COLOR,
  sanitizeDisplayName,
  formatDeviceRole,
  sanitizeRemotePlayers,
  isHumanWalker,
  createRemotePlayerTracker
} from '../fogsplit/pune/remote-players.js';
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
  assert.equal(tracker.reportPosition('p_missing', target), false);

  const initialDist = Math.hypot(target.x - w.x, target.z - w.z);
  tracker.update(0.05);
  const afterOneStep = Math.hypot(target.x - w.x, target.z - w.z);
  assert.ok(afterOneStep < initialDist && afterOneStep > initialDist * 0.5,
    `interpolates smoothly without teleporting (${initialDist.toFixed(4)} -> ${afterOneStep.toFixed(4)})`);

  for (let i = 0; i < 60; i++) tracker.update(0.05);
  assert.ok(Math.hypot(target.x - w.x, target.z - w.z) < 0.01, 'converges smoothly onto reported target');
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

test('people.js renders chips strictly with textContent (never innerHTML) and cleans up remote walkers on dispose', () => {
  const src = readFileSync(new URL('../fogsplit/pune/people.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /\.innerHTML\s*=/, 'people.js must never assign innerHTML for player/character chips');
  assert.match(src, /remoteChips\.clear\(\)/);
  assert.match(src, /remoteTracker\.clear\(\)/);
  assert.match(src, /auraGeo\.dispose\(\)/);
  assert.match(src, /auraMat\.dispose\(\)/);
});
