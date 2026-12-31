import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import {
  CONSENT_REQUIRED_COUNTRIES, EVENT_SCHEMA, GAMES, STORAGE_KEYS, TERMINAL_COMMANDS,
  consentTier, funnelIndex, isFunnelStep, isMilestone, isMode, normalizePath, pageInfo,
  referrerDomain, sourceFromReferrer, validateBatch
} from '../assets/insights-catalog.js';
import {
  EngagementClock, TIER_PROBE_TIMEOUT_MS, attributionSource, createTracker, detectDevice, detectInApp, readChoice,
  stripCampaignParams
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

function harness({ origin = 'https://nishad.ai', path = '/', search = '', referrer = '', ua = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) Mobile', nav = {}, storage = storageMap(), tier = 'default', probe = 'ok' } = {}) {
  const listeners = { window: {}, document: {} };
  const add = bag => (type, fn) => { (bag[type] ||= []).push(fn); };
  let time = 1_000_000;
  const timeouts = [];
  const sent = [];
  const probes = [];
  const win = {
    addEventListener: add(listeners.window), scrollY: 0, innerHeight: 800,
    history: { state: null, replaced: null, replaceState(state, title, url) { this.replaced = url; } }
  };
  const doc = {
    visibilityState: 'visible', readyState: 'complete', referrer, addEventListener: add(listeners.document),
    documentElement: { scrollHeight: 1600 }, body: { scrollHeight: 1600 }
  };
  const response = { tier };
  const held = [];
  let holding = false;
  const tracker = createTracker({
    window: win, document: doc, navigator: { userAgent: ua, maxTouchPoints: 0, ...nav },
    location: { href: origin + path + search, origin, pathname: path }, storage, crypto: webcrypto,
    now: () => time, endpoint: 'https://insights.example/',
    fetch: async (url, init) => {
      if (url.endsWith('/v1/tier')) {
        probes.push({ url, init });
        if (probe === 'fail') throw new TypeError('offline');
        if (probe === 'hang') return new Promise(() => {});
        return { ok: true, json: async () => ({ tier: response.tier }) };
      }
      sent.push({ url, via: 'fetch', body: JSON.parse(init.body), init });
      // Held answers resolve later, in any order, with the tier given to release().
      if (holding) return new Promise(resolve => held.push(answer => resolve({ ok: true, json: async () => ({ ok: true, tier: answer }) })));
      return { ok: true, json: async () => ({ ok: true, tier: response.tier }) };
    },
    sendBeacon: (url, data) => { sent.push({ url, via: 'beacon', body: JSON.parse(data) }); return true; },
    setTimeout: (fn, ms) => { timeouts.push({ fn, ms }); return timeouts.length; }, clearTimeout() {},
    setInterval: () => 1, clearInterval() {}
  });
  const fire = (target, type, event = {}) => (listeners[target][type] || []).forEach(fn => fn(event));
  const run = probeTimers => {
    const due = timeouts.filter(timer => (timer.ms === TIER_PROBE_TIMEOUT_MS) === probeTimers);
    for (const timer of due) timeouts.splice(timeouts.indexOf(timer), 1);
    due.forEach(timer => timer.fn());
  };
  return {
    tracker, sent, probes, storage, win, doc, response,
    advance(ms) { time += ms; },
    setProbe(value) { probe = value; },
    hold(on = true) { holding = on; },
    release(index, answer) { held[index](answer); },
    load() { run(false); },
    expireProbe() { run(true); },
    fire,
    hide() { doc.visibilityState = 'hidden'; fire('document', 'visibilitychange'); },
    show() { doc.visibilityState = 'visible'; fire('document', 'visibilitychange'); },
    settle: () => new Promise(resolve => setTimeout(resolve, 0))
  };
}

test('default tier asks for the tier first, then sends one page load batch with a new 90-day visitor ID', async () => {
  const h = harness({ search: '?ref=ig&utm_campaign=launch&keep=1', referrer: 'https://t.co/abc' });
  h.tracker.init();
  assert.equal(h.win.history.replaced, '/?keep=1');
  assert.equal(h.storage.data.size, 0, 'nothing stored before the tier is known');
  assert.deepEqual(h.probes.map(probe => probe.url), ['https://insights.example/v1/tier']);
  assert.equal(h.probes[0].init.method, 'GET');
  assert.equal(h.probes[0].init.credentials, 'omit');
  h.tracker.setSection('music');
  h.load();
  assert.equal(h.sent.length, 0, 'the first batch waits for the tier');
  await h.settle();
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
  assert.equal(h.probes.length, 1);
  const visitor = JSON.parse(h.storage.getItem(STORAGE_KEYS.visitor));
  assert.equal(visitor.id, body.vid);
  assert.equal(JSON.parse(h.storage.getItem(STORAGE_KEYS.session)).id, body.sid);
  assert.equal(h.tracker.getState().prompt, false);
});

test('a section set before init becomes the first page view section', async () => {
  const h = harness();
  h.tracker.setSection('lore');
  h.tracker.init();
  h.load();
  await h.settle();
  assert.deepEqual(h.sent[0].body.events, [{ n: 'page_view', sec: 'lore' }]);
});

test('consent-required tier stores nothing and prompts; Allow stores the ID, No thanks stays anonymous', async () => {
  const h = harness({ tier: 'required' });
  const states = [];
  h.tracker.onChange(state => states.push(state));
  h.tracker.init();
  h.load();
  await h.settle();
  assert.equal(h.sent[0].body.vid, undefined, 'no visitor ID leaves the device for the consent-required tier');
  assert.equal(h.sent[0].body.ctx.new, false);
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
  assert.equal(h.sent.at(-1).body.vid, h.sent[0].body.sid, 'Allow reuses the key of the ID-free batches, so the page load counts once');
  assert.equal(h.storage.getItem(STORAGE_KEYS.tier), null, 'the tier cache is never written where consent is required');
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

test('only the production origin sends live; the preview origin sends dry runs; others send nothing', async () => {
  const preview = harness({ origin: 'http://127.0.0.1:8000' });
  preview.tracker.init();
  preview.load();
  await preview.settle();
  assert.equal(preview.sent[0].url, 'https://insights.example/v1/e?dry=1');
  for (const origin of ['http://127.0.0.1:18765', 'https://evil.example']) {
    const other = harness({ origin });
    other.tracker.init();
    other.load();
    assert.equal(other.sent.length + other.probes.length, 0);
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

test('an unknown tier never sends a visitor ID: failed probe, timeout or leaving first', async () => {
  const failed = harness({ probe: 'fail' });
  failed.tracker.init();
  failed.load();
  await failed.settle();
  const first = failed.sent[0].body;
  assert.equal(first.vid, undefined);
  assert.equal(first.ctx.new, false);
  // The batch response reveals the default tier; the visitor ID reuses the session key already
  // sent (index1), so this page load still counts as one visitor and one new visitor.
  const visitor = JSON.parse(failed.storage.getItem(STORAGE_KEYS.visitor));
  assert.equal(visitor.id, first.sid);
  failed.tracker.track('cta', { id: 'nav-game' });
  failed.tracker.flush();
  assert.equal(failed.sent.at(-1).body.vid, first.sid);
  assert.equal(failed.sent.at(-1).body.ctx.new, true);

  const leaving = harness({ probe: 'hang' });
  leaving.tracker.init();
  leaving.load();
  leaving.tracker.track('cta', { id: 'nav-blog' });
  leaving.tracker.flush('interval');
  assert.equal(leaving.sent.length, 0, 'ordinary flushes wait for the tier');
  leaving.hide();
  assert.equal(leaving.sent.length, 1);
  assert.equal(leaving.sent[0].via, 'beacon');
  assert.equal(leaving.sent[0].body.vid, undefined);
  assert.equal(leaving.sent[0].body.ctx.new, false);
  assert.deepEqual(leaving.sent[0].body.events.map(event => event.n), ['page_view', 'cta', 'exit']);
  assert.equal(leaving.storage.data.size, 0);

  const slow = harness({ probe: 'hang', tier: 'required' });
  slow.tracker.init();
  slow.load();
  assert.equal(slow.sent.length, 0);
  slow.expireProbe();
  assert.equal(slow.sent.length, 1, 'a probe timeout sends without an ID');
  assert.equal(slow.sent[0].body.vid, undefined);
  assert.equal(slow.sent[0].body.ctx.new, false);
  await slow.settle();
  assert.equal(slow.storage.data.size, 0, 'the required tier from the response still stores nothing');
});

test('returning visitors reuse their stored ID only after this page load\'s tier is confirmed', async () => {
  const first = harness();
  first.tracker.init();
  first.load();
  await first.settle();
  const stored = JSON.parse(first.storage.getItem(STORAGE_KEYS.visitor));
  const back = harness({ storage: first.storage });
  back.tracker.init();
  back.load();
  assert.equal(back.probes.length, 1, 'every page load asks; no tier is cached');
  assert.equal(back.sent.length, 0, 'the stored ID is not read before the tier is known');
  await back.settle();
  assert.equal(back.sent.length, 1);
  assert.equal(back.sent[0].body.vid, stored.id);
  assert.deepEqual([...back.storage.data.keys()].sort(), [STORAGE_KEYS.session, STORAGE_KEYS.visitor].sort());
  assert.equal(back.sent[0].body.sid, first.sent[0].body.sid, 'same session within 30 minutes');
  assert.equal(back.sent[0].body.ctx.new, true, 'still the first session of a new visitor');
});

test('a choice made in another tab applies here without rewriting storage', async () => {
  const storage = storageMap({ [STORAGE_KEYS.choice]: 'off' });
  const h = harness({ storage });
  h.tracker.init();
  h.load();
  assert.equal(h.sent.length, 0);
  storage.setItem(STORAGE_KEYS.choice, 'anon');
  h.fire('window', 'storage', { key: STORAGE_KEYS.choice });
  assert.equal(h.sent.length, 1);
  const body = h.sent[0].body;
  assert.match(body.sid, /^[a-f0-9]{32}$/, 'a tab loaded while off starts a session instead of sending an empty one');
  assert.equal(body.vid, undefined);
  assert.equal(body.ctx.consent, 'anon');
  assert.deepEqual(body.events, [{ n: 'page_view', sec: 'home' }]);
  assert.equal(validateBatch(body).ok, true);
  assert.deepEqual([...storage.data.keys()], [STORAGE_KEYS.choice]);

  const other = harness({ storage: storageMap() });
  other.tracker.init();
  other.load();
  await other.settle();
  assert.ok(other.storage.getItem(STORAGE_KEYS.visitor));
  other.storage.setItem(STORAGE_KEYS.choice, 'anon');
  other.storage.removeItem(STORAGE_KEYS.visitor);
  other.storage.removeItem(STORAGE_KEYS.session);
  other.fire('window', 'storage', { key: STORAGE_KEYS.choice });
  other.advance(20000);
  other.tracker.markActive();
  other.tracker.track('cta', { id: 'nav-game' });
  other.tracker.flush();
  assert.equal(other.sent.at(-1).body.vid, undefined);
  assert.equal(other.sent.at(-1).body.ctx.consent, 'anon');
  assert.deepEqual([...other.storage.data.keys()], [STORAGE_KEYS.choice], 'cleared keys are not written back');

  other.storage.setItem(STORAGE_KEYS.choice, 'off');
  other.fire('window', 'storage', { key: STORAGE_KEYS.choice });
  const before = other.sent.length;
  other.tracker.track('cta', { id: 'nav-blog' });
  other.hide();
  assert.equal(other.sent.length, before);
  assert.equal(other.tracker.getState().status, 'off');
});

test('the back/forward cache keeps a game running and each play ends once', async () => {
  const h = harness({ path: '/fogsplit/' });
  h.tracker.init();
  h.load();
  await h.settle();
  h.tracker.startGame('fogsplit', { mode: 'sf' });
  h.tracker.gameMilestone('fogsplit', FOG.funnel[1]);
  h.advance(10000);
  h.tracker.markActive();
  h.fire('window', 'pagehide', { persisted: true });
  const frozen = h.sent.at(-1);
  assert.equal(frozen.via, 'beacon');
  assert.equal(frozen.body.events.some(event => event.n === 'game_end'), false);
  assert.deepEqual(frozen.body.events.find(event => event.n === 'game_heartbeat'), { n: 'game_heartbeat', item: 'fogsplit', s: 10 });
  assert.equal(frozen.body.events.find(event => event.n === 'exit').last, FOG.funnel[1]);
  assert.equal(h.tracker._state.game.id, 'fogsplit');
  h.advance(600000);
  h.fire('window', 'pageshow', { persisted: true });
  h.advance(5000);
  h.tracker.markActive();
  assert.equal(h.tracker.endGame('fogsplit', 'complete'), true);
  assert.equal(h.tracker.endGame('fogsplit', 'complete'), false, 'a repeated end is ignored');
  h.fire('window', 'pagehide', {});
  const ends = h.sent.flatMap(sent => sent.body.events).filter(event => event.n === 'game_end');
  assert.deepEqual(ends, [{ n: 'game_end', item: 'fogsplit', detail: 'complete', last: FOG.funnel[1], s: 5 }],
    'time in the cache is not play time, and the restored play is not also a quit');
});

test('a stored ID is never read before the tier is confirmed, and is removed where consent is required', async () => {
  const first = harness();
  first.tracker.init();
  first.load();
  await first.settle();
  const stored = JSON.parse(first.storage.getItem(STORAGE_KEYS.visitor));

  // The next page load is from a consent-required country (e.g. after travelling).
  const abroad = harness({ storage: first.storage, tier: 'required' });
  abroad.tracker.init();
  abroad.load();
  assert.equal(abroad.probes.length, 1);
  assert.equal(abroad.sent.length, 0, 'nothing leaves before the tier is known');
  await abroad.settle();
  const body = abroad.sent[0].body;
  assert.equal(body.vid, undefined);
  assert.equal(body.ctx.new, false);
  assert.notEqual(body.sid, first.sent[0].body.sid, 'the saved session is not resumed either');
  assert.equal(abroad.storage.getItem(STORAGE_KEYS.visitor), null);
  assert.equal(abroad.storage.getItem(STORAGE_KEYS.session), null);

  // A confirmed default tier restores the saved visitor and session.
  const home = harness();
  home.tracker.init();
  home.load();
  await home.settle();
  const again = harness({ storage: home.storage });
  again.tracker.init();
  again.load();
  assert.equal(again.sent.length, 0);
  await again.settle();
  assert.equal(again.sent[0].body.vid, JSON.parse(home.storage.getItem(STORAGE_KEYS.visitor)).id);
  assert.equal(again.sent[0].body.sid, home.sent[0].body.sid);
  assert.notEqual(stored.id, undefined);
});

test('Turn off ends the linked session; Turn on starts a fresh session and visitor ID', async () => {
  const h = harness({ probe: 'fail' });
  h.tracker.init();
  h.load();
  await h.settle();
  const anonymous = h.sent[0].body;
  assert.equal(anonymous.vid, undefined, 'the failed probe sent the first batch without an ID');
  h.tracker.setChoice('off');
  h.setProbe('ok');
  h.tracker.setChoice('');
  await h.settle();
  await h.settle();
  const resumed = h.sent.at(-1).body;
  assert.match(resumed.vid, /^[a-f0-9]{32}$/);
  assert.notEqual(resumed.sid, anonymous.sid, 'a new session');
  assert.notEqual(resumed.vid, anonymous.sid, 'the session withdrawn by Turn off is not adopted as the visitor key');

  const d = harness();
  d.tracker.init();
  d.load();
  await d.settle();
  const before = d.sent[0].body;
  d.tracker.setChoice('off');
  d.tracker.setChoice('');
  const after = d.sent.at(-1).body;
  assert.notEqual(after.sid, before.sid);
  assert.notEqual(after.vid, before.vid);
  assert.deepEqual(after.events, [{ n: 'page_view', sec: 'home' }]);
});

test('an unknown ?ref= does not hide an allowlisted utm_source', async () => {
  assert.equal(attributionSource({ refParam: ['campaign', 'instagram'] }).source, 'instagram');
  assert.equal(attributionSource({ refParam: ['x', 'instagram'] }).source, 'x');
  assert.equal(attributionSource({ refParam: ['campaign', 'newsletter'], referrer: 'https://news.ycombinator.com/' }).source, 'hn');
  const h = harness({ search: '?ref=campaign&utm_source=ig' });
  h.tracker.init();
  h.load();
  await h.settle();
  assert.equal(h.sent[0].body.ctx.source, 'instagram');
  assert.equal(h.win.history.replaced, '/');
});

test('Turn on returns to the regional default instead of granting an ID', async () => {
  const storage = storageMap({ [STORAGE_KEYS.legacyConsent]: 'no' });
  const h = harness({ storage, tier: 'required' });
  h.tracker.init();
  h.load();
  assert.equal(h.tracker.getState().status, 'off');
  h.tracker.setChoice('');
  assert.equal(storage.getItem(STORAGE_KEYS.choice), null);
  assert.equal(storage.getItem(STORAGE_KEYS.legacyConsent), null);
  await h.settle();
  assert.equal(h.sent.length, 1);
  assert.equal(h.sent[0].body.vid, undefined);
  assert.equal(h.sent[0].body.ctx.consent, 'default');
  assert.equal(h.storage.data.size, 0);
  assert.deepEqual([h.tracker.getState().status, h.tracker.getState().prompt], ['on', true]);
});

test('time while collection was off is never reported, including game time', async () => {
  const h = harness({ path: '/fogsplit/' });
  h.tracker.init();
  h.load();
  await h.settle();
  h.tracker.startGame('fogsplit', { mode: 'sf' });
  h.tracker.setChoice('off');
  for (let i = 0; i < 6; i++) { h.advance(20000); h.tracker.markActive(); }
  h.tracker.setChoice('');
  await h.settle();
  const resumed = h.sent.flatMap(sent => sent.body.events);
  assert.equal(resumed.some(event => event.n === 'game_heartbeat'), false);
  assert.equal(resumed.some(event => event.n === 'engage'), false);
  h.advance(5000);
  h.tracker.markActive();
  h.tracker.flush();
  assert.deepEqual(h.sent.at(-1).body.events.find(event => event.n === 'game_heartbeat'), { n: 'game_heartbeat', item: 'fogsplit', s: 5 });
});

test('a session record keeps the last activity time, so an idle tab cannot revive it', async () => {
  const h = harness();
  h.tracker.init();
  h.load();
  await h.settle();
  const sid = h.sent[0].body.sid;
  h.advance(5000);
  h.tracker.markActive();
  h.advance(31 * 60_000);
  h.fire('window', 'pagehide', {});
  const record = JSON.parse(h.storage.getItem(STORAGE_KEYS.session));
  assert.equal(record.last, record.start + 5000, 'the last activity, not the later pagehide');
  const next = harness({ storage: h.storage });
  next.advance(31 * 60_000 + 5000);
  next.tracker.init();
  next.load();
  await next.settle();
  assert.notEqual(next.sent[0].body.sid, sid, 'a visit after 30 idle minutes starts a new session');
  assert.equal(next.sent[0].body.vid, h.sent[0].body.vid);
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

test('a game open across a session change is a quit in the old session and a resumed play in the new one', async () => {
  for (const path of ['hidden 31 minutes', 'back/forward cache restore after 40 minutes']) {
    const h = harness({ path: '/fogsplit/' });
    h.tracker.init();
    h.load();
    await h.settle();
    const first = h.sent[0].body.sid;
    h.tracker.startGame('fogsplit', { mode: 'sf' });
    h.tracker.gameMilestone('fogsplit', FOG.funnel[0]);
    h.advance(10_000);
    h.tracker.markActive();
    if (path.startsWith('hidden')) {
      h.hide();
      h.advance(31 * 60_000);
      h.show();
    } else {
      h.fire('window', 'pagehide', { persisted: true });
      h.advance(40 * 60_000);
      h.fire('window', 'pageshow', { persisted: true });
    }
    h.advance(5_000);
    h.tracker.markActive();
    assert.equal(h.tracker.endGame('fogsplit', 'complete'), true);
    h.fire('window', 'pagehide', {});
    const second = h.sent.at(-1).body.sid;
    assert.notEqual(second, first, `${path}: a new session after 30 idle minutes`);
    const events = (sid, n) => h.sent.filter(sent => sent.body.sid === sid).flatMap(sent => sent.body.events).filter(event => event.n === n);
    const ends = sid => events(sid, 'game_end').map(event => [event.detail, event.last]);
    assert.equal(events(first, 'game_start').length, 1, path);
    assert.deepEqual(ends(first), [['quit', FOG.funnel[0]]], `${path}: the old session's play ends once, as a quit at its furthest step`);
    assert.deepEqual(events(second, 'game_start'), [{ n: 'game_start', item: 'fogsplit', detail: 'sf', r: true }]);
    assert.deepEqual(ends(second), [['complete', FOG.funnel[0]]], `${path}: the resumed play completes once`);
    assert.equal(events(second, 'game_end')[0].s, 5, 'idle time is not play time');
    assert.equal(events(second, 'page_view').length, 1);
  }
});

test('a tier that turns consent-required mid-visit drops the ID and continues under an unlinked session', async () => {
  const h = harness({ path: '/fogsplit/' });
  h.tracker.init();
  h.load();
  await h.settle();
  const before = h.sent[0].body;
  assert.match(before.vid, /^[a-f0-9]{32}$/);
  h.tracker.startGame('fogsplit', { mode: 'sf' });
  h.response.tier = 'required';
  h.tracker.flush();
  await h.settle();
  assert.equal(h.storage.getItem(STORAGE_KEYS.visitor), null);
  assert.equal(h.storage.getItem(STORAGE_KEYS.session), null);
  h.advance(5_000);
  h.tracker.markActive();
  h.tracker.flush();
  const after = h.sent.at(-1).body;
  assert.equal(after.vid, undefined);
  assert.equal(after.ctx.new, false);
  assert.notEqual(after.sid, before.sid, 'the identified session is not continued without its ID');
  assert.deepEqual(after.events.find(event => event.n === 'game_start'), { n: 'game_start', item: 'fogsplit', detail: 'sf', r: true });
});

test('tabs sharing a session keep its newest activity time and never overwrite a newer session', async () => {
  const h = harness();
  h.tracker.init();
  h.load();
  await h.settle();
  const sid = h.sent[0].body.sid;
  const record = JSON.parse(h.storage.getItem(STORAGE_KEYS.session));
  // Another tab sharing the session was active 20 minutes later.
  h.storage.setItem(STORAGE_KEYS.session, JSON.stringify({ ...record, last: record.last + 20 * 60_000 }));
  h.advance(25 * 60_000);
  h.fire('window', 'pagehide', {});
  assert.equal(JSON.parse(h.storage.getItem(STORAGE_KEYS.session)).last, record.last + 20 * 60_000, 'the idle tab keeps the newer time');
  // 31 minutes after this tab's last activity, but 11 after the other tab's: the visit continues.
  h.advance(6 * 60_000);
  h.tracker.markActive();
  h.advance(2_000);
  h.tracker.flush();
  const body = h.sent.at(-1).body;
  assert.equal(body.sid, sid);
  assert.equal(body.events.some(event => event.n === 'page_view'), false);
  // A newer, different session saved by another tab is left alone.
  const newer = { id: 'c'.repeat(32), start: record.last, last: record.last + 60 * 60_000, source: 'direct', ref: '' };
  h.storage.setItem(STORAGE_KEYS.session, JSON.stringify(newer));
  h.fire('window', 'pagehide', {});
  assert.deepEqual(JSON.parse(h.storage.getItem(STORAGE_KEYS.session)), newer);
});

test('read depth milestones restart with a new session', async () => {
  const h = harness({ path: '/blog/synthetic-post/' });
  const article = { getBoundingClientRect: () => ({ top: 0, height: 1000 }) };
  h.tracker.init();
  h.tracker.watchReadDepth(article);
  h.load();
  await h.settle();
  const first = h.sent[0].body;
  assert.deepEqual(first.events.filter(event => event.n === 'read_depth').map(event => event.d), [25, 50, 75]);
  h.advance(31 * 60_000);
  h.fire('window', 'scroll');
  h.tracker.flush();
  const next = h.sent.at(-1).body;
  assert.notEqual(next.sid, first.sid);
  assert.deepEqual(next.events.filter(event => event.n === 'read_depth').map(event => event.d), [25, 50, 75]);
});

test('a stale tier answer cannot restore a visitor ID that a newer answer cleared', async () => {
  const h = harness();
  h.tracker.init();
  h.load();
  await h.settle();
  assert.match(h.sent[0].body.vid, /^[a-f0-9]{32}$/);
  h.hold();
  h.tracker.track('cta', { id: 'nav-blog' });
  h.tracker.flush();
  h.tracker.track('cta', { id: 'nav-game' });
  h.tracker.flush();
  h.release(1, 'required');
  await h.settle();
  assert.equal(h.tracker.getState().identified, false);
  h.release(0, 'default');
  await h.settle();
  assert.equal(h.tracker.getState().tier, 'required', 'the older default answer is ignored');
  assert.equal(h.tracker.getState().identified, false);
  assert.equal(h.storage.getItem(STORAGE_KEYS.visitor), null);
  h.hold(false);
  h.tracker.track('cta', { id: 'nav-blog' });
  h.tracker.flush();
  assert.equal(h.sent.at(-1).body.vid, undefined);
  assert.equal(h.sent.at(-1).body.ctx.new, false);
});

test('a Turn off that cannot be saved frees the tracker keys and retries, else says it is for this page only', async () => {
  // A full quota: the choice fits once the tracker's own visitor record is removed.
  const full = storageMap();
  const write = full.setItem;
  full.setItem = (key, value) => {
    if (key === STORAGE_KEYS.choice && full.data.has(STORAGE_KEYS.visitor)) throw new DOMException('full', 'QuotaExceededError');
    return write(key, value);
  };
  const h = harness({ storage: full });
  h.tracker.init();
  h.load();
  await h.settle();
  assert.ok(full.data.has(STORAGE_KEYS.visitor));
  const off = h.tracker.setChoice('off');
  assert.deepEqual([off.status, off.saved], ['off', true]);
  assert.equal(full.getItem(STORAGE_KEYS.choice), 'off');

  const stuck = storageMap();
  const save = stuck.setItem;
  stuck.setItem = (key, value) => {
    if (key === STORAGE_KEYS.choice) throw new DOMException('denied', 'SecurityError');
    return save(key, value);
  };
  const g = harness({ storage: stuck });
  g.tracker.init();
  g.load();
  await g.settle();
  const unsaved = g.tracker.setChoice('off');
  assert.deepEqual([unsaved.status, unsaved.saved], ['off', false], 'the controls can say it applies to this page only');
  const sent = g.sent.length;
  g.tracker.track('cta', { id: 'nav-blog' });
  g.tracker.flush();
  assert.equal(g.sent.length, sent, 'this page stops sending');
  assert.equal(g.tracker.setChoice('').saved, true, 'Turn on needs no write and is kept');
});

test('blocked site storage fails closed: nothing is probed, sent or stored', async () => {
  const denied = () => { throw new DOMException('denied', 'SecurityError'); };
  for (const storage of [null, { getItem: denied, setItem: denied, removeItem: denied }]) {
    const h = harness({ storage });
    const state = h.tracker.init();
    h.load();
    await h.settle();
    assert.deepEqual([state.status, state.reason], ['blocked', 'storage']);
    assert.equal(h.tracker.track('cta', { id: 'nav-blog' }), false);
    h.tracker.flush();
    assert.equal(h.probes.length, 0);
    assert.equal(h.sent.length, 0);
  }
  const signal = harness({ nav: { globalPrivacyControl: true } });
  assert.deepEqual([signal.tracker.init().status, signal.tracker.getState().reason], ['blocked', 'signal']);
  assert.equal(harness().tracker.init().reason, '');
});

test('a game carried into a new session counts its steps again there', async () => {
  const h = harness({ path: '/fogsplit/' });
  h.tracker.init();
  h.load();
  await h.settle();
  h.tracker.startGame('fogsplit', { mode: 'sf' });
  assert.equal(h.tracker.gameMilestone('fogsplit', FOG.funnel[0]), true);
  assert.equal(h.tracker.gameMilestone('fogsplit', FOG.funnel[0]), false, 'deduplicated within a session');
  h.tracker.flush();
  const first = h.sent.at(-1).body.sid;
  h.advance(31 * 60_000);
  h.tracker.markActive();
  assert.equal(h.tracker.gameMilestone('fogsplit', FOG.funnel[0]), true, 'the new session reaches the step too');
  h.tracker.flush();
  const next = h.sent.at(-1).body;
  assert.notEqual(next.sid, first);
  assert.deepEqual(next.events.filter(event => event.n.startsWith('game_') && event.n !== 'game_heartbeat'), [
    { n: 'game_start', item: 'fogsplit', detail: 'sf', r: true },
    { n: 'game_milestone', item: 'fogsplit', detail: FOG.funnel[0] }
  ]);
});
