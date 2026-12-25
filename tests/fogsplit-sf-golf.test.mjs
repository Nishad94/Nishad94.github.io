import assert from 'node:assert/strict';
import test from 'node:test';
import { renderSfGolf } from '../fogsplit/sf-golf.js';

function mount() {
  class Element {
    constructor(tag, namespaceURI) {
      this.tag = tag;
      this.namespaceURI = namespaceURI;
      this.ownerDocument = doc;
      this.children = [];
      this.attributes = {};
      this.listeners = {};
      this.style = {};
    }
    append(...nodes) { this.children.push(...nodes); }
    replaceChildren(...nodes) { this.children = nodes; }
    setAttribute(name, value) { this.attributes[name] = String(value); }
    addEventListener(type, run) { this.listeners[type] = run; }
    dispatch(type) { this.listeners[type]?.({ type }); }
    focus() { doc.activeElement = this; }
  }
  const doc = {
    createElement: (tag) => new Element(tag),
    createElementNS: (ns, tag) => new Element(tag, ns),
  };
  const container = doc.createElement('div');
  const calls = [];
  renderSfGolf(container, {
    onFinish: (result) => calls.push(result),
    button(label, run, primary) {
      const node = doc.createElement('button');
      node.textContent = label;
      node.primary = primary;
      node.addEventListener('click', run);
      return node;
    },
    text(tag, value, className) {
      const node = doc.createElement(tag);
      node.textContent = value;
      node.className = className;
      return node;
    },
  });
  const descend = (node) => [node, ...node.children.flatMap(descend)];
  const find = (predicate) => descend(container).find(predicate);
  const aim = find((node) => node.attributes['aria-label'] === 'Aim relative to the pin');
  const power = find((node) => node.attributes['aria-label'] === 'Power');
  const club = find((node) => node.tag === 'select');
  const swing = find((node) => node.textContent === 'Swing');
  const replay = find((node) => node.textContent === 'Play again');
  const course = find((node) => node.tag === 'svg');
  const guide = find((node) => node.tag === 'line');
  const status = find((node) => node.attributes.role === 'status');
  const ball = find((node) => node.attributes.class === 'sf-golf-ball');
  const trail = find((node) => node.attributes['stroke-dasharray'] === '3 5');
  function shot(degrees, strength) {
    aim.value = String(degrees);
    aim.dispatch('input');
    power.value = String(strength);
    power.dispatch('input');
    swing.dispatch('click');
  }
  return { doc, aim, power, club, swing, replay, course, guide, status, ball, trail, calls, shot };
}

test('aim and power update the map; identical shots land in the same bunker', () => {
  const a = mount();
  const b = mount();
  assert.equal(a.course.namespaceURI, 'http://www.w3.org/2000/svg');
  assert.equal(a.replay.hidden, true);
  const originalGuide = { ...a.guide.attributes };
  a.aim.value = '6';
  a.aim.dispatch('input');
  a.power.value = '70';
  a.power.dispatch('input');
  assert.notEqual(a.guide.attributes.y2, originalGuide.y2);
  assert.notEqual(a.guide.attributes.x2, originalGuide.x2);
  assert.equal(a.aim.attributes['aria-valuetext'], '6° right');
  assert.equal(a.power.attributes['aria-valuetext'], '70%');
  a.swing.dispatch('click');
  b.shot(6, 70);
  assert.equal(a.ball.attributes.transform, b.ball.attributes.transform);
  assert.equal(a.trail.attributes.d, b.trail.attributes.d);
  assert.notEqual(a.ball.attributes.transform, 'translate(75 247)');
  assert.match(a.status.textContent, /1 of 8 strokes · bunker/);
  assert.equal(a.club.value, 'Pitch');
  assert.deepEqual(a.calls, []);
});

test('two strokes hole out, report once, and enable a fresh round', () => {
  const game = mount();
  game.shot(2, 94);
  assert.match(game.status.textContent, /1 of 8 strokes · green/);
  assert.equal(game.club.value, 'Putt');
  game.shot(0, 12);
  assert.deepEqual(game.calls, [{ score: 2, label: '2 strokes · Birdie' }]);
  assert.match(game.status.textContent, /^Holed!/);
  assert.equal(game.swing.hidden, true);
  assert.equal(game.doc.activeElement, game.replay);
  game.swing.dispatch('click');
  assert.equal(game.calls.length, 1);

  game.replay.dispatch('click');
  assert.equal(game.doc.activeElement, game.swing);
  assert.equal(game.ball.attributes.transform, 'translate(75 247)');
  assert.equal(game.trail.attributes.d, '');
  assert.match(game.status.textContent, /^0 of 8 strokes · Tee/);
  game.shot(2, 94);
  game.shot(0, 12);
  assert.deepEqual(game.calls.map(({ score }) => score), [2, 2]);
});

test('out-of-bounds adds one stroke and keeps the lie; the limit scores a pickup once', () => {
  const game = mount();
  const tee = game.ball.attributes.transform;
  game.shot(180, 100);
  assert.equal(game.ball.attributes.transform, tee);
  assert.match(game.status.textContent, /Out of bounds.*2 of 8 strokes/);
  assert.deepEqual(game.calls, []);
  for (let i = 0; i < 3; i++) game.shot(180, 100);
  assert.deepEqual(game.calls, [{ score: 9, label: 'Picked up · 9 strokes', completed: false }]);
  assert.match(game.status.textContent, /Stroke limit reached/);
  game.shot(180, 100);
  assert.equal(game.calls.length, 1);
});
