import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import {
  CONSENT_REQUIRED_COUNTRIES, EVENT_SCHEMA, GAMES, STORAGE_KEYS, TERMINAL_COMMANDS,
  consentTier, funnelIndex, isFunnelStep, isMilestone, isMode, normalizePath, pageInfo,
  referrerDomain, sourceFromReferrer, validateBatch
} from '../assets/insights-catalog.js';
import {
  EngagementClock, attributionSource, createTracker, detectDevice, detectInApp, readChoice, stripCampaignParams
} from '../assets/insights.js';

// Milestone ids always come from the catalog (placeholder or real funnels of 3+ steps).
const FOG = GAMES.fogsplit;
const FOG_FEATURE = FOG.features[0] || null;
const SID = 'a'.repeat(32);
const VID = 'b'.repeat(32);
const ctx = { page: '/', device: 'phone', os: 'ios', inapp: 'none', source: 'direct', ref: '', new: true, owner: false, consent: 'default' };

test('catalog validates nishad.events.v1 envelopes and drops non-allowlisted events', () => {
  const result = validateBatch({ v: EVENT_SCHEMA, sid: SID, vid: VID, ctx, events: [
    { n: 'page_view', sec: 'home' },
    { n: 'terminal_cmd', item: 'help' },
    { n: 'terminal_cmd', item: 'cat /etc/passwd' },
    { n: 'cta', item: 'nav-game' },
    { n: 'cta', item: 'https://evil.example' },
    { n: 'engage', sec: 'story', s: 42 },
    { n: 'engage', sec: 'story', s: 42, text: 'typed secret' },
    { n: 'game_start', item: 'fogsplit', detail: 'pune', r: true },
    { n: 'game_start', item: 'fogsplit', detail: 'mars' },
    { n: 'game_end', item: 'sev2', detail: 'quit', last: GAMES.sev2.funnel.at(-1), s: 3 },
    { n: 'exit', sec: 'game', s: 12, d: 40, item: 'night-shift', last: GAMES['night-shift'].funnel[0] },
    { n: 'exit', sec: 'game', s: 12, d: 140 },
    { n: 'read_depth', d: 50 }
  ] });
  assert.equal(result.ok, true);
  assert.equal(result.dropped, 5);
  assert.deepEqual(result.events.map(event => event.n), [
    'page_view', 'terminal_cmd', 'cta', 'engage', 'game_start', 'game_end', 'exit', 'read_depth'
  ]);
  assert.deepEqual(result.events[4], { n: 'game_start', item: 'fogsplit', detail: 'pune', r: true });
  assert.ok(!JSON.stringify(result).includes('typed secret'));
  for (const body of [
    { v: EVENT_SCHEMA, sid: 'short', ctx, events: [{ n: 'page_view', sec: 'home' }] },
    { v: EVENT_SCHEMA, sid: SID, ctx: { ...ctx, page: '/insights/' }, events: [{ n: 'page_view', sec: 'home' }] },
    { v: EVENT_SCHEMA, sid: SID, ctx: { ...ctx, ref: 'user@example.com' }, events: [{ n: 'page_view', sec: 'home' }] },
    { v: EVENT_SCHEMA, sid: SID, ctx: { ...ctx, ip: '192.0.2.1' }, events: [{ n: 'page_view', sec: 'home' }] },
    { v: EVENT_SCHEMA, sid: SID, ctx, events: [] },
    { v: 'other', sid: SID, ctx, events: [{ n: 'page_view', sec: 'home' }] },
    { v: EVENT_SCHEMA, sid: SID, ctx, events: [{ n: 'page_view', sec: 'home' }], extra: 1 }
  ]) assert.equal(validateBatch(body).ok, false);
});

test('catalog pages, games, tiers and sources stay coarse', () => {
  assert.equal(normalizePath('/index.html'), '/');
  assert.equal(normalizePath('/fogsplit'), '/fogsplit/');
  assert.deepEqual(pageInfo('/blog/some-post/'), { page: '/blog/some-post/', section: 'article', kind: 'site' });
  for (const path of ['/insights/', '/metrics/', '/spotify-callback.html', '/404.html', '/blog/Bad_Slug/', '/dashboard_metrics']) {
    assert.equal(pageInfo(path), null, path);
  }
  for (const [id, entry] of Object.entries(GAMES)) {
    assert.match(id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    for (const value of [...entry.funnel, ...entry.features, ...entry.modes]) assert.match(value, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    assert.ok(isMode(id, 'default'));
    assert.ok(isFunnelStep(id, entry.funnel[0]));
  }
  assert.ok(isMode('fogsplit', 'stadium') && !isMode('fogsplit', 'mars') && isMode('night-shift', 'case-001'));
  assert.equal(funnelIndex('sev1', GAMES.sev1.funnel[0]), 0);
  assert.equal(funnelIndex('sev1', GAMES.sev1.funnel[1]), 1);
  assert.equal(funnelIndex('sev1', ''), -1);
  assert.equal(isMilestone('sev1', 'nope'), false);
  assert.equal(consentTier('US'), 'default');
  assert.equal(consentTier('IN'), 'default');
  for (const country of ['DE', 'GB', 'CH', 'NO', 'IS', 'LI', 'FR', 'XX', 'T1', '', undefined]) assert.equal(consentTier(country), 'required');
  assert.equal(CONSENT_REQUIRED_COUNTRIES.size, 39);
  assert.equal(referrerDomain('https://l.instagram.com/?u=https%3A%2F%2Fnishad.ai&e=secret'), 'l.instagram.com');
  assert.equal(referrerDomain('https://nishad.ai/blog/'), '');
  assert.equal(sourceFromReferrer('l.instagram.com'), 'instagram');
  assert.equal(sourceFromReferrer('t.co'), 'x');
  assert.equal(sourceFromReferrer('www.google.co.uk'), 'search');
  assert.equal(sourceFromReferrer('example.org'), 'other');
  assert.ok(TERMINAL_COMMANDS.includes('ai_prompt'));
});

test('device, in-app and source attribution use coarse buckets only', () => {
  const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
  assert.deepEqual(detectDevice({ userAgent: iphone }), { device: 'phone', os: 'ios' });
  assert.deepEqual(detectDevice({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.1 Safari/605.1.15', maxTouchPoints: 5 }), { device: 'tablet', os: 'ipados' });
  assert.deepEqual(detectDevice({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15', maxTouchPoints: 0 }), { device: 'desktop', os: 'macos' });
  assert.deepEqual(detectDevice({ userAgent: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36' }), { device: 'phone', os: 'android' });
  assert.deepEqual(detectDevice({ userAgent: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/131.0 Safari/537.36' }), { device: 'tablet', os: 'android' });
  assert.deepEqual(detectDevice({ userAgent: 'x', userAgentData: { platform: 'Android', mobile: true } }), { device: 'phone', os: 'android' });
  assert.deepEqual(detectDevice({ userAgent: 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0)' }), { device: 'desktop', os: 'chromeos' });
  assert.deepEqual(detectDevice({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', userAgentData: { platform: 'Windows', mobile: false } }), { device: 'desktop', os: 'windows' });
  assert.deepEqual(detectDevice({ userAgent: 'Mozilla/5.0 (X11; Linux x86_64)' }), { device: 'desktop', os: 'linux' });
  assert.equal(detectInApp(iphone + ' Instagram 350.0.0.0'), 'instagram');
  assert.equal(detectInApp(iphone + ' [FBAN/FBIOS;FBAV/480.0]'), 'facebook');
  assert.equal(detectInApp(iphone + ' LinkedInApp'), 'linkedin');
  assert.equal(detectInApp('Mozilla/5.0 (Linux; Android 14; wv) Version/4.0 Chrome/131.0 Mobile Safari/537.36'), 'other');
  assert.equal(detectInApp(iphone), 'none');
  assert.deepEqual(attributionSource({ refParam: 'IG', referrer: 'https://t.co/abc' }), { source: 'instagram', ref: 't.co' });
  assert.deepEqual(attributionSource({ refParam: 'newsletter-42', referrer: 'https://t.co/abc' }), { source: 'x', ref: 't.co' });
  assert.deepEqual(attributionSource({ refParam: '', referrer: '', inapp: 'linkedin' }), { source: 'linkedin', ref: '' });
  assert.deepEqual(attributionSource({ refParam: '', referrer: 'https://nishad.ai/blog/', inapp: 'other' }), { source: 'direct', ref: '' });
  assert.equal(stripCampaignParams('https://nishad.ai/?ref=ig&utm_source=x&utm_Medium=y&keep=1#music'), '/?keep=1#music');
  assert.equal(stripCampaignParams('https://nishad.ai/?keep=1'), null);
});

test('engaged time needs a visible tab and activity within 30 seconds', () => {
  const clock = new EngagementClock(0);
  assert.equal(clock.take(10000), 10);
  assert.equal(clock.take(100000), 20);
  clock.activity(100000);
  clock.setVisible(false, 105000);
  assert.equal(clock.take(200000), 5);
  clock.setVisible(true, 200000);
  assert.equal(clock.take(210500), 10);
  assert.equal(clock.totalSeconds(210500), 45);
});

function storageMap(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: key => data.has(key) ? data.get(key) : null,
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: key => data.delete(key)
  };
}

function harness({ origin = 'https://nishad.ai', path = '/', search = '', referrer = '', ua = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) Mobile', nav = {}, storage = storageMap(), tier = 'default' } = {}) {
  const listeners = { window: {}, document: {} };
  const add = bag => (type, fn) => { (bag[type] ||= []).push(fn); };
  let time = 1_000_000;
  const timeouts = [];
  const sent = [];
  const win = {
    addEventListener: add(listeners.window), scrollY: 0, innerHeight: 800,
    history: { state: null, replaced: null, replaceState(state, title, url) { this.replaced = url; } }
  };
  const doc = {
    visibilityState: 'visible', readyState: 'complete', referrer, addEventListener: add(listeners.document),
    documentElement: { scrollHeight: 1600 }, body: { scrollHeight: 1600 }
  };
  const response = { tier };
  const tracker = createTracker({
    window: win, document: doc, navigator: { userAgent: ua, maxTouchPoints: 0, ...nav },
    location: { href: origin + path + search, origin, pathname: path }, storage, crypto: webcrypto,
    now: () => time, endpoint: 'https://insights.example/',
    fetch: async (url, init) => {
      sent.push({ url, via: 'fetch', body: JSON.parse(init.body), init });
      return { ok: true, json: async () => ({ ok: true, tier: response.tier }) };
    },
    sendBeacon: (url, data) => { sent.push({ url, via: 'beacon', body: JSON.parse(data) }); return true; },
    setTimeout: fn => { timeouts.push(fn); return timeouts.length; }, clearTimeout() {},
    setInterval: () => 1, clearInterval() {}
  });
  const fire = (target, type) => (listeners[target][type] || []).forEach(fn => fn({}));
  return {
    tracker, sent, storage, win, doc, response,
    advance(ms) { time += ms; },
    load() { timeouts.splice(0).forEach(fn => fn()); },
    fire,
    hide() { doc.visibilityState = 'hidden'; fire('document', 'visibilitychange'); },
    show() { doc.visibilityState = 'visible'; fire('document', 'visibilitychange'); },
    settle: () => new Promise(resolve => setTimeout(resolve, 0))
  };
}

test('default tier sends one page load batch, then stores a random 90-day visitor ID', async () => {
  const h = harness({ search: '?ref=ig&utm_campaign=launch&keep=1', referrer: 'https://t.co/abc' });
  h.tracker.init();
  assert.equal(h.win.history.replaced, '/?keep=1');
  assert.equal(h.storage.data.size, 0, 'nothing stored before the tier is known');
  h.tracker.setSection('music');
  h.load();
  assert.equal(h.sent.length, 1);
  const [{ url, body, init }] = h.sent;
  assert.equal(url, 'https://insights.example/v1/e');
  assert.equal(init.credentials, 'omit');
  assert.equal(init.referrerPolicy, 'no-referrer');
  assert.equal(body.v, EVENT_SCHEMA);
  assert.match(body.sid, /^[a-f0-9]{32}$/);
  assert.match(body.vid, /^[a-f0-9]{32}$/);
  assert.deepEqual(body.ctx, { page: '/', device: 'phone', os: 'ios', inapp: 'none', source: 'instagram', ref: 't.co', new: true, owner: false, consent: 'default' });
  assert.deepEqual(body.events, [{ n: 'page_view', sec: 'music' }]);
  assert.equal(validateBatch(body).ok, true);
  await h.settle();
  const visitor = JSON.parse(h.storage.getItem(STORAGE_KEYS.visitor));
  assert.equal(visitor.id, body.vid);
  assert.equal(JSON.parse(h.storage.getItem(STORAGE_KEYS.session)).id, body.sid);
  assert.equal(h.tracker.getState().prompt, false);
});

test('consent-required tier stores nothing and prompts; Allow stores the ID, No thanks stays anonymous', async () => {
  const h = harness({ tier: 'required' });
  const states = [];
  h.tracker.onChange(state => states.push(state));
  h.tracker.init();
  h.load();
  await h.settle();
  assert.equal(h.storage.data.size, 0);
  assert.equal(h.tracker.getState().prompt, true);
  h.advance(5000);
  h.tracker.markActive();
  h.hide();
  const anonymousExit = h.sent.at(-1);
  assert.equal(anonymousExit.via, 'beacon');
  assert.deepEqual(anonymousExit.body.events.map(event => event.n), ['engage', 'exit']);
  assert.equal(anonymousExit.body.vid, undefined, 'no visitor ID once the tier is known to be required');
  assert.equal(anonymousExit.body.ctx.new, false);
  assert.equal(anonymousExit.body.sid, h.sent[0].body.sid, 'the in-memory page-load session continues');
  assert.equal(h.storage.data.size, 0);
  h.show();
  h.tracker.setChoice('on');
  assert.equal(h.storage.getItem(STORAGE_KEYS.choice), 'on');
  assert.match(JSON.parse(h.storage.getItem(STORAGE_KEYS.visitor)).id, /^[a-f0-9]{32}$/);
  h.tracker.track('cta', { id: 'nav-game' });
  h.tracker.flush();
  assert.equal(h.sent.at(-1).body.ctx.consent, 'granted');
  assert.equal(h.sent.at(-1).body.vid, JSON.parse(h.storage.getItem(STORAGE_KEYS.visitor)).id);
  assert.ok(states.some(state => state.prompt));

  const anon = harness({ tier: 'required' });
  anon.tracker.init();
  anon.load();
  await anon.settle();
  anon.tracker.setChoice('anon');
  assert.deepEqual([...anon.storage.data.keys()], [STORAGE_KEYS.choice]);
  anon.tracker.track('cta', { id: 'nav-blog' });
  anon.tracker.flush();
  assert.equal(anon.sent.at(-1).body.vid, undefined);
  assert.equal(anon.sent.at(-1).body.ctx.consent, 'anon');
  assert.equal(anon.tracker.getState().prompt, false);
});

test('Turn off, GPC, DNT and an earlier decline send nothing', async () => {
  const h = harness();
  h.tracker.init();
  h.load();
  await h.settle();
  assert.ok(h.storage.getItem(STORAGE_KEYS.visitor));
  h.tracker.setChoice('off');
  assert.equal(h.storage.getItem(STORAGE_KEYS.visitor), null);
  assert.equal(h.storage.getItem(STORAGE_KEYS.session), null);
  const before = h.sent.length;
  h.tracker.track('cta', { id: 'nav-game' });
  h.tracker.setSection('story');
  h.hide();
  h.fire('window', 'pagehide');
  assert.equal(h.sent.length, before);
  assert.equal(h.tracker.getState().status, 'off');

  for (const options of [
    { nav: { globalPrivacyControl: true } },
    { nav: { doNotTrack: '1' } },
    { storage: storageMap({ [STORAGE_KEYS.legacyConsent]: 'no', [STORAGE_KEYS.legacyVisitor]: '{"id":"x"}' }) }
  ]) {
    const blocked = harness(options);
    blocked.tracker.init();
    blocked.load();
    blocked.tracker.track('terminal_cmd', { command: 'help' });
    blocked.hide();
    assert.equal(blocked.sent.length, 0);
    assert.equal(blocked.storage.getItem(STORAGE_KEYS.visitor), null);
    assert.equal(blocked.storage.getItem(STORAGE_KEYS.legacyVisitor), null);
  }
  assert.equal(readChoice(storageMap({ [STORAGE_KEYS.legacyConsent]: 'no' })), 'off');
  assert.equal(readChoice(storageMap({ [STORAGE_KEYS.legacyConsent]: 'yes' })), '');
});

test('only the production origin sends live; the preview origin sends dry runs; others send nothing', () => {
  const preview = harness({ origin: 'http://127.0.0.1:8000' });
  preview.tracker.init();
  preview.load();
  assert.equal(preview.sent[0].url, 'https://insights.example/v1/e?dry=1');
  for (const origin of ['http://127.0.0.1:18765', 'https://evil.example']) {
    const other = harness({ origin });
    other.tracker.init();
    other.load();
    assert.equal(other.sent.length, 0);
  }
  const untracked = harness({ path: '/insights/' });
  untracked.tracker.init();
  untracked.load();
  assert.equal(untracked.sent.length, 0);
});

test('sections, terminal commands and engaged time never include typed text', async () => {
  const h = harness();
  h.tracker.init();
  h.load();
  await h.settle();
  h.advance(12000);
  h.tracker.markActive();
  h.tracker.setSection('shell');
  const sectionBatch = h.sent.at(-1).body.events;
  assert.deepEqual(sectionBatch, [{ n: 'engage', sec: 'home', s: 12 }, { n: 'section_view', sec: 'shell' }]);
  h.tracker.trackTerminalCommand('help');
  h.tracker.trackTerminalCommand('what is my secret plan');
  h.tracker.track('terminal_cmd', { command: 'sk-synthetic-key' });
  h.tracker.flush();
  const commands = h.sent.at(-1).body.events.map(event => event.item);
  assert.deepEqual(commands, ['help', 'ai_prompt', 'ai_prompt']);
  assert.ok(!JSON.stringify(h.sent).includes('secret plan'));
  assert.ok(!JSON.stringify(h.sent).includes('sk-synthetic'));
  assert.equal(h.tracker.track('page_view', {}), false);
  assert.equal(h.tracker.track('cta', { id: 'not-allowlisted' }), false);
});

test('game helpers report mode, resume, play time and the furthest funnel step at quit', async () => {
  const h = harness({ path: '/fogsplit/' });
  h.tracker.init();
  h.load();
  await h.settle();
  assert.equal(h.sent[0].body.events[0].sec, 'game');
  assert.equal(h.tracker.startGame('fogsplit', { mode: 'mars' }), false);
  assert.equal(FOG.funnel.length >= 3, true);
  assert.equal(h.tracker.startGame('fogsplit', { mode: 'pune', resumed: true, reached: FOG.funnel[1] }), true);
  assert.equal(h.tracker._state.game.last, FOG.funnel[1], 'reached seeds the furthest step silently');
  assert.equal(h.tracker.gameMilestone('fogsplit', FOG.funnel[0]), true, 'an earlier step is still reported');
  assert.equal(h.tracker._state.game.last, FOG.funnel[1], 'an earlier step never moves the drop-off point back');
  assert.equal(h.tracker.gameMilestone('fogsplit', FOG.funnel[2]), true);
  if (FOG_FEATURE) {
    assert.equal(h.tracker.gameMilestone('fogsplit', FOG_FEATURE), true);
    assert.equal(h.tracker._state.game.last, FOG.funnel[2], 'features never move the drop-off point');
  }
  assert.equal(h.tracker.gameMilestone('fogsplit', FOG.funnel[2]), false, 'deduplicated per game session');
  assert.equal(h.tracker.gameMilestone('fogsplit', 'not-a-step'), false);
  h.advance(20000);
  h.tracker.markActive();
  h.advance(20000);
  h.tracker.flush();
  const batch = h.sent.at(-1).body.events;
  assert.deepEqual(batch.find(event => event.n === 'game_start'), { n: 'game_start', item: 'fogsplit', detail: 'pune', r: true });
  assert.deepEqual(batch.find(event => event.n === 'game_heartbeat'), { n: 'game_heartbeat', item: 'fogsplit', s: 40 });
  h.hide();
  h.show();
  assert.equal(h.tracker._state.game.id, 'fogsplit', 'a hidden tab does not end the game');
  h.advance(3000);
  h.tracker.markActive();
  h.fire('window', 'pagehide');
  const final = h.sent.at(-1);
  assert.equal(final.via, 'beacon');
  const end = final.body.events.find(event => event.n === 'game_end');
  assert.deepEqual(end, { n: 'game_end', item: 'fogsplit', detail: 'quit', last: FOG.funnel[2], s: 3 });
  const exit = final.body.events.find(event => event.n === 'exit');
  assert.equal(exit.item, 'fogsplit');
  assert.equal(exit.last, FOG.funnel[2]);
  for (const sent of h.sent) assert.equal(validateBatch(sent.body).dropped, 0);
});

test('owner exclusion flag and read depth travel with events', async () => {
  const storage = storageMap({ [STORAGE_KEYS.owner]: '1' });
  const h = harness({ path: '/blog/synthetic-post/', storage });
  const article = { getBoundingClientRect: () => ({ top: 0, height: 1000 }) };
  h.tracker.init();
  h.tracker.watchReadDepth(article);
  h.load();
  await h.settle();
  const body = h.sent[0].body;
  assert.equal(body.ctx.owner, true);
  assert.deepEqual(body.events.filter(event => event.n === 'read_depth').map(event => event.d), [25, 50, 75]);
  assert.equal(body.events[0].sec, 'article');
});
