import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PUNE_CREDITS, FIDELITY_LABELS } from '../fogsplit/pune/credits.js';
import { createCreditsModal, attachCreditsUi, safeHttpsUrl, FIDELITY_DESCRIPTIONS } from '../fogsplit/pune/credits-ui.js';

// Minimal DOM stub sufficient to exercise safe DOM creation, attributes, focus, events and queries without external deps.
function createFakeDocument() {
  class FakeElement {
    constructor(tagName, ownerDocument) {
      this.tagName = tagName.toUpperCase();
      this.ownerDocument = ownerDocument;
      this.children = [];
      this.parentNode = null;
      this.attrs = new Map();
      this.listeners = new Map();
      this.hidden = false;
      this.scrollTop = 0;
      this._text = '';
    }
    get isConnected() {
      let cur = this;
      while (cur) {
        if (cur === this.ownerDocument.body) return true;
        cur = cur.parentNode;
      }
      return false;
    }
    get id() { return this.attrs.get('id') || ''; }
    set id(val) { this.attrs.set('id', String(val)); }
    get className() { return this.attrs.get('class') || ''; }
    set className(val) { this.attrs.set('class', String(val)); }
    get textContent() {
      if (this.children.length === 0) return this._text;
      return this.children.map(c => c.textContent).join('');
    }
    set textContent(val) {
      this.children = [];
      this._text = String(val);
    }
    setAttribute(name, value) { this.attrs.set(name, String(value)); }
    getAttribute(name) { return this.attrs.has(name) ? this.attrs.get(name) : null; }
    appendChild(child) {
      if (child.parentNode) child.remove();
      child.parentNode = this;
      this.children.push(child);
      return child;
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
    removeEventListener(type, fn) {
      this.listeners.get(type)?.delete(fn);
    }
    dispatchEvent(event) {
      const ev = { target: this, preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.propagationStopped = true; }, ...event };
      for (const fn of [...(this.listeners.get(ev.type) || [])]) fn(ev);
      return ev;
    }
    click() { return this.dispatchEvent({ type: 'click', target: this }); }
    focus() { this.ownerDocument.activeElement = this; }
    contains(target) {
      let cur = target;
      while (cur) {
        if (cur === this) return true;
        cur = cur.parentNode;
      }
      return false;
    }
    closest(selector) {
      let cur = this;
      while (cur) {
        if (matchesSimple(cur, selector)) return cur;
        cur = cur.parentNode;
      }
      return null;
    }
    querySelectorAll(selector) {
      const selectors = selector.split(',').map(s => s.trim()).filter(Boolean);
      const out = [];
      const walk = node => {
        for (const child of node.children) {
          if (selectors.some(sel => matchesSimple(child, sel))) out.push(child);
          walk(child);
        }
      };
      walk(this);
      return out;
    }
    querySelector(selector) {
      return this.querySelectorAll(selector)[0] || null;
    }
  }

  function matchesSimple(el, sel) {
    if (sel === '[hidden]') return Boolean(el.hidden);
    if (sel.startsWith('#')) return el.id === sel.slice(1);
    if (sel.startsWith('.')) return el.className.split(/\s+/).includes(sel.slice(1));
    if (sel === 'a[href]') return el.tagName === 'A' && el.getAttribute('href') !== null;
    if (sel === 'button:not([disabled])') return el.tagName === 'BUTTON' && el.getAttribute('disabled') === null;
    if (sel === '[tabindex]:not([tabindex="-1"])') {
      const ti = el.getAttribute('tabindex');
      return ti !== null && ti !== '-1';
    }
    if (/^[a-z0-9]+$/i.test(sel)) return el.tagName === sel.toUpperCase();
    const attrMatch = sel.match(/^([a-z0-9]*)\[([a-z0-9-]+)(?:="([^"]*)")?\]$/i);
    if (attrMatch) {
      const [, tag, attr, expected] = attrMatch;
      if (tag && el.tagName !== tag.toUpperCase()) return false;
      const actual = el.getAttribute(attr);
      return expected === undefined ? actual !== null : actual === expected;
    }
    return false;
  }

  const docListeners = new Map();
  const doc = {
    activeElement: null,
    body: null,
    createElement(tag) { return new FakeElement(tag, doc); },
    getElementById(id) { return doc.body.querySelector(`#${id}`); },
    querySelector(sel) { return doc.body.querySelector(sel); },
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, new Set());
      docListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      docListeners.get(type)?.delete(fn);
    },
    dispatchEvent(event) {
      const ev = { defaultPrevented: false, propagationStopped: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.propagationStopped = true; }, ...event };
      for (const fn of [...(docListeners.get(ev.type) || [])]) fn(ev);
      return ev;
    }
  };
  doc.body = new FakeElement('body', doc);
  return doc;
}

test('safeHttpsUrl: allows only well-formed https URLs and rejects unsafe protocols', () => {
  for (const credit of PUNE_CREDITS) {
    assert.equal(safeHttpsUrl(credit.url), new URL(credit.url).href, `credit ${credit.id} url must validate`);
  }
  assert.equal(safeHttpsUrl('  https://nishad.ai/fogsplit/  '), 'https://nishad.ai/fogsplit/');
  for (const bad of [
    '', '   ', null, undefined, 42,
    'http://example.com/',
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'file:///etc/passwd',
    '//example.com/protocol-relative',
    'https://example.com/has space',
    'https://example.com/\nnewline',
    'https://example.com/back\\slash'
  ]) {
    assert.equal(safeHttpsUrl(bad), null, `must reject ${JSON.stringify(bad)}`);
  }
});

test('createCreditsModal: renders all FIDELITY_LABELS and every PUNE_CREDITS entry verbatim with safe links', () => {
  const doc = createFakeDocument();
  const modal = createCreditsModal({ doc });

  assert.equal(modal.isOpen(), false);
  assert.equal(modal.el.hidden, true);
  assert.equal(modal.dialog.getAttribute('role'), 'dialog');
  assert.equal(modal.dialog.getAttribute('aria-modal'), 'true');
  assert.equal(modal.dialog.getAttribute('aria-labelledby'), 'pune-credits-title');
  assert.equal(modal.dialog.getAttribute('aria-describedby'), 'pune-credits-desc');

  // All 3 fidelity classes rendered in the legend
  const legendRows = modal.dialog.querySelectorAll('.pune-fidelity-row');
  assert.equal(legendRows.length, Object.keys(FIDELITY_LABELS).length);
  for (const [key, label] of Object.entries(FIDELITY_LABELS)) {
    const row = legendRows.find(r => r.getAttribute('data-fidelity') === key);
    assert.ok(row, `legend missing fidelity "${key}"`);
    assert.equal(row.querySelector('.pune-fidelity-badge').textContent, label);
    assert.equal(row.querySelector('dd').textContent, FIDELITY_DESCRIPTIONS[key]);
  }

  // Every PUNE_CREDITS entry rendered verbatim in order
  const items = modal.dialog.querySelectorAll('.pune-credit-item');
  assert.equal(items.length, PUNE_CREDITS.length);
  PUNE_CREDITS.forEach((credit, idx) => {
    const item = items[idx];
    assert.equal(item.getAttribute('data-credit-id'), credit.id);
    assert.equal(item.getAttribute('data-fidelity'), credit.fidelity);

    const link = item.querySelector('.pune-credit-link');
    assert.ok(link, `${credit.id} must render as an external link`);
    assert.equal(link.tagName, 'A');
    assert.equal(link.textContent, credit.name);
    assert.equal(link.getAttribute('href'), new URL(credit.url).href);
    assert.equal(link.getAttribute('target'), '_blank');
    assert.equal(link.getAttribute('rel'), 'noopener noreferrer');

    const badge = item.querySelector('.pune-fidelity-badge');
    assert.equal(badge.getAttribute('data-fidelity'), credit.fidelity);
    assert.equal(badge.textContent, FIDELITY_LABELS[credit.fidelity]);

    assert.equal(item.querySelector('.pune-credit-license').textContent, credit.license);
    assert.equal(item.querySelector('.pune-credit-covers-text').textContent, credit.covers);

    const fileEls = item.querySelectorAll('.pune-credit-file');
    assert.deepEqual(fileEls.map(f => f.textContent), credit.files);
    if (!credit.files.length) {
      assert.equal(item.querySelector('.pune-credit-files'), null);
    }

    const noteEl = item.querySelector('.pune-credit-note');
    if (credit.note) {
      assert.ok(noteEl, `${credit.id} should render its note`);
      assert.equal(noteEl.textContent, credit.note);
    } else {
      assert.equal(noteEl, null, `${credit.id} has no note and should omit .pune-credit-note`);
    }
  });

  modal.destroy();
});

test('createCreditsModal: rejects unsafe URLs and keeps hostile strings strictly as textContent', () => {
  const doc = createFakeDocument();
  const hostile = [
    {
      id: 'xss-test',
      name: '<script>alert("xss")</script>',
      url: 'javascript:alert(1)',
      license: '<img src=x onerror=alert(1)>',
      fidelity: 'artistic',
      files: ['<b>bad.json</b>'],
      covers: 'Testing <em>safe</em> DOM output',
      note: '<svg onload=alert(1)>'
    },
    {
      id: 'http-test',
      name: 'Insecure HTTP source',
      url: 'http://example.com/license',
      license: 'Test',
      fidelity: 'measured',
      files: [],
      covers: 'Should not create an anchor'
    }
  ];
  const modal = createCreditsModal({ doc, credits: hostile });
  assert.equal(modal.dialog.querySelectorAll('a').length, 0, 'unsafe/non-https URLs must not become anchors');
  const names = modal.dialog.querySelectorAll('.pune-credit-name');
  assert.equal(names.length, 2);
  assert.equal(names[0].textContent, '<script>alert("xss")</script>');
  assert.equal(modal.dialog.querySelector('.pune-credit-license').textContent, '<img src=x onerror=alert(1)>');
  assert.equal(modal.dialog.querySelector('.pune-credit-note').textContent, '<svg onload=alert(1)>');
  assert.equal(modal.dialog.querySelector('.pune-credit-file').textContent, '<b>bad.json</b>');
  modal.destroy();
});

test('createCreditsModal: Escape, buttons, backdrop click, focus restoration and Tab focus trap', () => {
  const doc = createFakeDocument();
  const guideBtn = doc.createElement('button');
  guideBtn.id = 'btn-open-credits';
  doc.body.appendChild(guideBtn);

  const moreBtn = doc.createElement('button');
  moreBtn.id = 'btn-more';
  doc.body.appendChild(moreBtn);

  const moreMenu = doc.createElement('div');
  moreMenu.id = 'dock-more';
  moreMenu.hidden = true;
  const hiddenMoreItem = doc.createElement('button');
  hiddenMoreItem.id = 'btn-credits';
  moreMenu.appendChild(hiddenMoreItem);
  doc.body.appendChild(moreMenu);

  const modal = createCreditsModal({ doc });

  // Open from Guide button -> focuses close button
  modal.open(guideBtn);
  assert.equal(modal.isOpen(), true);
  assert.equal(modal.el.isConnected, true);
  assert.equal(doc.activeElement.id, 'btn-close-credits');

  // Tab wrap-around inside dialog
  const focusables = modal.dialog.querySelectorAll('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])');
  assert.ok(focusables.length >= PUNE_CREDITS.length + 2);
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  first.focus();
  const shiftTab = doc.dispatchEvent({ type: 'keydown', key: 'Tab', shiftKey: true });
  assert.equal(shiftTab.defaultPrevented, true);
  assert.equal(doc.activeElement, last);
  const forwardTab = doc.dispatchEvent({ type: 'keydown', key: 'Tab', shiftKey: false });
  assert.equal(forwardTab.defaultPrevented, true);
  assert.equal(doc.activeElement, first);

  // Escape closes modal, stops propagation so underlying overlays stay intact, and restores focus
  const esc = doc.dispatchEvent({ type: 'keydown', key: 'Escape' });
  assert.equal(esc.defaultPrevented, true);
  assert.equal(esc.propagationStopped, true);
  assert.equal(modal.isOpen(), false);
  assert.equal(doc.activeElement, guideBtn);

  // Escape when already closed is a no-op (does not stop propagation)
  const escClosed = doc.dispatchEvent({ type: 'keydown', key: 'Escape' });
  assert.equal(escClosed.propagationStopped, false);

  // Opening from a hidden trigger falls back to #btn-more on close
  modal.open(hiddenMoreItem);
  assert.equal(modal.isOpen(), true);
  modal.dialog.querySelector('#btn-credits-done').click();
  assert.equal(modal.isOpen(), false);
  assert.equal(doc.activeElement, moreBtn);

  // Clicking inside dialog does not close; clicking backdrop closes
  modal.open(guideBtn);
  modal.el.dispatchEvent({ type: 'click', target: modal.dialog });
  assert.equal(modal.isOpen(), true);
  modal.el.dispatchEvent({ type: 'click', target: modal.el });
  assert.equal(modal.isOpen(), false);

  // Close button works and destroy detaches & unregisters listeners
  modal.open(guideBtn);
  modal.dialog.querySelector('#btn-close-credits').click();
  assert.equal(modal.isOpen(), false);

  modal.open(guideBtn);
  modal.destroy();
  assert.equal(modal.el.isConnected, false);
  const afterDestroy = doc.dispatchEvent({ type: 'keydown', key: 'Escape' });
  assert.equal(afterDestroy.propagationStopped, false);
});

test('createCreditsModal: Tab pulls escaped focus back inside dialog and yields while Command Palette is open', () => {
  const doc = createFakeDocument();
  const outsideBtn = doc.createElement('button');
  outsideBtn.id = 'btn-outside';
  doc.body.appendChild(outsideBtn);

  const palette = doc.createElement('div');
  palette.className = 'cmd-palette';
  palette.hidden = true;
  const cmdInput = doc.createElement('input');
  cmdInput.className = 'cmd-input';
  palette.appendChild(cmdInput);
  doc.body.appendChild(palette);

  const modal = createCreditsModal({ doc });
  modal.open(outsideBtn);
  const focusables = modal.dialog.querySelectorAll('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])');
  const first = focusables[0];
  const last = focusables[focusables.length - 1];

  // If focus escapes to background (or body/null) while Credits is open, Tab / Shift+Tab pulls it back in
  outsideBtn.focus();
  const tabFromOutside = doc.dispatchEvent({ type: 'keydown', key: 'Tab', shiftKey: false });
  assert.equal(tabFromOutside.defaultPrevented, true);
  assert.equal(doc.activeElement, first);

  doc.activeElement = doc.body;
  const shiftTabFromBody = doc.dispatchEvent({ type: 'keydown', key: 'Tab', shiftKey: true });
  assert.equal(shiftTabFromBody.defaultPrevented, true);
  assert.equal(doc.activeElement, last);

  // While Command Palette is open on top of Credits, Credits yields Escape & Tab
  palette.hidden = false;
  cmdInput.focus();
  const escInPalette = doc.dispatchEvent({ type: 'keydown', key: 'Escape' });
  assert.equal(escInPalette.propagationStopped, false);
  assert.equal(modal.isOpen(), true);

  const tabInPalette = doc.dispatchEvent({ type: 'keydown', key: 'Tab', shiftKey: false });
  assert.equal(tabInPalette.defaultPrevented, false);
  assert.equal(doc.activeElement, cmdInput);

  // Once Command Palette closes (even if focus falls back to body), Tab immediately re-traps inside Credits
  palette.hidden = true;
  doc.activeElement = doc.body;
  const tabAfterPalette = doc.dispatchEvent({ type: 'keydown', key: 'Tab', shiftKey: false });
  assert.equal(tabAfterPalette.defaultPrevented, true);
  assert.equal(doc.activeElement, first);

  // Closing Credits with { restoreFocus: false } (e.g. before running Room · Save from Command Palette)
  // hides Credits without stealing focus back to the old trigger and releases its Tab trap
  const mpInput = doc.createElement('input');
  mpInput.id = 'mp-room-input';
  doc.body.appendChild(mpInput);
  modal.close({ restoreFocus: false });
  assert.equal(modal.isOpen(), false);
  assert.notEqual(doc.activeElement, outsideBtn);
  mpInput.focus();
  const tabInMp = doc.dispatchEvent({ type: 'keydown', key: 'Tab', shiftKey: false });
  assert.equal(tabInMp.defaultPrevented, false);
  assert.equal(doc.activeElement, mpInput);

  modal.destroy();
});

test('attachCreditsUi and source wiring: Guide, More menu and Command Palette all expose Data Credits without innerHTML', () => {
  const doc = createFakeDocument();
  const guideBtn = doc.createElement('button');
  guideBtn.id = 'btn-open-credits';
  const moreBtn = doc.createElement('button');
  moreBtn.id = 'btn-more';
  const moreCreditsBtn = doc.createElement('button');
  moreCreditsBtn.id = 'btn-credits';
  doc.body.appendChild(guideBtn);
  doc.body.appendChild(moreBtn);
  doc.body.appendChild(moreCreditsBtn);

  const ui = attachCreditsUi({ doc });
  guideBtn.click();
  assert.equal(ui.isOpen(), true);
  ui.close();
  assert.equal(doc.activeElement, guideBtn);

  moreCreditsBtn.click();
  assert.equal(ui.isOpen(), true);
  ui.close();
  assert.equal(doc.activeElement, moreBtn);
  ui.destroy();

  const creditsUiSrc = readFileSync(new URL('../fogsplit/pune/credits-ui.js', import.meta.url), 'utf8');
  assert.doesNotMatch(creditsUiSrc, /\.(?:innerHTML|outerHTML|insertAdjacentHTML)\b/, 'credits-ui.js must not use raw HTML injection');

  const htmlSrc = readFileSync(new URL('../fogsplit/index.html', import.meta.url), 'utf8');
  assert.match(htmlSrc, /id="btn-open-credits"/, 'Guide overlay must include #btn-open-credits');
  assert.match(htmlSrc, /id="btn-credits"/, 'More menu must include #btn-credits');
  assert.match(htmlSrc, /class="pune-legend"/, 'Guide overlay must keep .pune-legend');

  const hudSrc = readFileSync(new URL('../fogsplit/calm-hud.js', import.meta.url), 'utf8');
  assert.match(hudSrc, /from '\.\/pune\/credits-ui\.js'/, 'calm-hud.js must import credits-ui.js');
  assert.match(hudSrc, /Data Credits & Licenses/, 'Command Palette must include Data Credits & Licenses');
  assert.match(hudSrc, /creditsUi\.close\(\{\s*restoreFocus:\s*false\s*\}\)/, 'Command Palette must close Credits without restoring focus before launching another command');
});
