// Insights tracker core (nishad.events.v1). Dependency-free and shared by the
// homepage, blog, Studio and games. Never import homepage-only modules here.
//
// Public API (stable; the games PR builds on it):
//   track(name, props)            -> boolean  queue an allowlisted event
//   setSection(section)           -> void     current section; emits section_view on change
//   startGame(game, { mode, resumed, reached }) -> boolean  game_start (mode + resumed flag);
//                                  play time accrues as heartbeats; `reached` seeds the
//                                  furthest funnel step from a restored save, silently
//   gameMilestone(game, id)       -> boolean  funnel step or feature id (deduped per game session)
//   endGame(game, reason='quit')  -> boolean  game_end with the furthest funnel step reached
//                                  (false if that play already ended; a page entering the
//                                  back/forward cache keeps its game running)
//   markActive()                  -> void     counts as user activity (e.g. game input)
//   trackTerminalCommand(cmd)     -> boolean  allowlisted command name or 'ai_prompt'
//   watchReadDepth(element)       -> void     blog read depth 25/50/75/100
//   flush(reason)                 -> void     send queued events now
//   init(), getInsightsState(), setChoice(''|'on'|'anon'|'off')  ('' = regional default), onInsightsChange(fn)
import {
  CTAS, EVENT_SCHEMA, GAMES, GAME_END_REASONS, IN_APP, LIMITS, PREVIEW_ORIGIN, PRODUCTION_ORIGIN,
  READ_DEPTHS, REF_PARAM_SOURCES, SECTIONS, SOURCES, STORAGE_KEYS, TERMINAL_COMMANDS, TIERS,
  isGame, isFunnelStep, isMilestone, isMode, funnelIndex, normalizeEvent, normalizePath, pageInfo, referrerDomain, sourceFromReferrer
} from './insights-catalog.js';
import * as deployment from '../deployment.js';

const INSIGHTS_ENDPOINT = typeof deployment.INSIGHTS_ENDPOINT === 'string' ? deployment.INSIGHTS_ENDPOINT : '';

const GLOBAL_KEY = Symbol.for('nishad.insights.tracker.v1');
const ID_PATTERN = /^[a-f0-9]{32}$/;
const PUBLIC_EVENTS = new Set(['section_view', 'read_depth', 'cta', 'terminal_cmd', 'game_start', 'game_milestone', 'game_end']);
// Leaving the page (or entering the back/forward cache) sends immediately, even while
// the consent tier is still unknown; those batches carry no visitor ID.
const LEAVING = new Set(['hidden', 'pagehide', 'frozen']);
export const TIER_PROBE_TIMEOUT_MS = 4000;

// Engaged time: the tab is visible and the user was active within the window.
export class EngagementClock {
  constructor(now, { visible = true, activeWindowMs = LIMITS.activeWindowMs } = {}) {
    this.window = activeWindowMs;
    this.visible = visible;
    this.lastActive = now;
    this.lastTick = now;
    this.pendingMs = 0;
    this.totalMs = 0;
  }

  tick(now) {
    if (now <= this.lastTick) return;
    if (this.visible) {
      const end = Math.min(now, this.lastActive + this.window);
      if (end > this.lastTick) {
        this.pendingMs += end - this.lastTick;
        this.totalMs += end - this.lastTick;
      }
    }
    this.lastTick = now;
  }

  activity(now) {
    this.tick(now);
    this.lastActive = Math.max(this.lastActive, now);
  }

  setVisible(visible, now) {
    this.tick(now);
    this.visible = visible;
    if (visible) this.lastActive = Math.max(this.lastActive, now);
  }

  // Whole seconds accrued since the last take; the remainder carries over.
  take(now) {
    this.tick(now);
    const seconds = Math.floor(this.pendingMs / 1000);
    this.pendingMs -= seconds * 1000;
    return seconds;
  }

  totalSeconds(now) {
    this.tick(now);
    return Math.floor(this.totalMs / 1000);
  }
}

export function detectDevice(nav = {}) {
  const ua = String(nav.userAgent || '');
  const touch = Number(nav.maxTouchPoints) || 0;
  const uad = nav.userAgentData && typeof nav.userAgentData === 'object' ? nav.userAgentData : null;
  const platform = typeof uad?.platform === 'string' ? uad.platform.toLowerCase().replace(/\s+/g, '') : '';
  let os = 'other';
  if (/iphone|ipod/i.test(ua)) os = 'ios';
  else if (/ipad/i.test(ua) || (/macintosh/i.test(ua) && touch > 1)) os = 'ipados';
  else if (platform === 'android' || /android/i.test(ua)) os = 'android';
  else if (platform === 'chromeos' || /\bcros\b/i.test(ua)) os = 'chromeos';
  else if (platform === 'windows' || /windows/i.test(ua)) os = 'windows';
  else if (platform === 'macos' || /macintosh|mac os x/i.test(ua)) os = 'macos';
  else if (platform === 'linux' || /linux/i.test(ua)) os = 'linux';
  let device = 'desktop';
  if (os === 'ios') device = 'phone';
  else if (os === 'ipados') device = 'tablet';
  else if (os === 'android') {
    device = platform === 'android' && typeof uad.mobile === 'boolean'
      ? (uad.mobile ? 'phone' : 'tablet')
      : (/mobile/i.test(ua) ? 'phone' : 'tablet');
  } else if (uad?.mobile === true) device = 'phone';
  return { device, os };
}

export function detectInApp(userAgent) {
  const ua = String(userAgent || '');
  if (/Instagram/i.test(ua)) return 'instagram';
  if (/FBAN|FBAV|FB_IAB|FBIOS|FB4A/i.test(ua)) return 'facebook';
  if (/LinkedInApp/i.test(ua)) return 'linkedin';
  if (/TwitterAndroid|Snapchat|musical_ly|BytedanceWebview|TikTok|Pinterest|Line\/\d|GSA\/\d|; wv\)/i.test(ua)) return 'other';
  return 'none';
}

// Order: allowlisted ?ref= / utm_source, referrer host mapping, in-app marker, direct.
// refParam may list candidates (ref, then utm_source): the first allowlisted one wins.
export function attributionSource({ refParam = '', referrer = '', inapp = 'none' } = {}) {
  const ref = referrerDomain(referrer);
  const params = (Array.isArray(refParam) ? refParam : [refParam]).map(value => String(value || '').trim().toLowerCase());
  const param = params.find(value => Object.prototype.hasOwnProperty.call(REF_PARAM_SOURCES, value));
  if (param) return { source: REF_PARAM_SOURCES[param], ref };
  if (ref) return { source: sourceFromReferrer(ref), ref };
  if (['instagram', 'facebook', 'linkedin'].includes(inapp)) return { source: inapp, ref };
  return { source: 'direct', ref };
}

// Removes ref and utm_* parameters; returns the cleaned relative URL or null if unchanged.
export function stripCampaignParams(href) {
  let url;
  try { url = new URL(href); } catch { return null; }
  const keys = [...url.searchParams.keys()].filter(key => key === 'ref' || key.toLowerCase().startsWith('utm_'));
  if (!keys.length) return null;
  for (const key of new Set(keys)) url.searchParams.delete(key);
  return url.pathname + url.search + url.hash;
}

export function privacySignal(nav = {}) {
  return nav.globalPrivacyControl === true || nav.doNotTrack === '1' || nav.doNotTrack === 'yes';
}

export function readChoice(storage) {
  try {
    const value = storage?.getItem(STORAGE_KEYS.choice);
    if (['on', 'anon', 'off'].includes(value)) return value;
    const legacy = storage?.getItem(STORAGE_KEYS.legacyConsent);
    if (legacy === 'no') return 'off';
  } catch { /* Storage unavailable: default choice, nothing stored. */ }
  return '';
}

export function newId(crypto) {
  return [...crypto.getRandomValues(new Uint8Array(16))].map(n => n.toString(16).padStart(2, '0')).join('');
}

function readJson(storage, key) {
  try {
    const raw = storage?.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeJson(storage, key, value) {
  try { storage?.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}

function remove(storage, ...keys) {
  for (const key of keys) {
    try { storage?.removeItem(key); } catch { /* Nothing else to clear. */ }
  }
}

export function validVisitor(record, now) {
  return !!record && ID_PATTERN.test(record.id) && Number.isFinite(record.created) &&
    record.created <= now && now - record.created < LIMITS.visitorLifetimeMs ? record : null;
}

export function validSession(record, now) {
  return !!record && ID_PATTERN.test(record.id) && Number.isFinite(record.last) && record.last <= now &&
    now - record.last < LIMITS.sessionTimeoutMs ? record : null;
}

export function createTracker(env = {}) {
  const win = env.window || null;
  const doc = env.document || null;
  const nav = env.navigator || {};
  const loc = env.location || { href: '', origin: '', pathname: '' };
  const storage = env.storage === undefined ? null : env.storage;
  const crypto = env.crypto;
  const now = env.now || (() => Date.now());
  const endpoint = typeof env.endpoint === 'string' ? env.endpoint.replace(/\/+$/, '') : '';
  const fetchImpl = env.fetch || null;
  const beacon = env.sendBeacon || null;
  const timers = {
    set: env.setTimeout || ((fn, ms) => setTimeout(fn, ms)),
    clear: env.clearTimeout || (id => clearTimeout(id)),
    every: env.setInterval || ((fn, ms) => setInterval(fn, ms)),
    stop: env.clearInterval || (id => clearInterval(id))
  };

  const listeners = new Set();
  const s = {
    started: false, info: null, mode: 'none', choice: '', blocked: false, tier: null,
    sid: '', vid: '', visitorNew: false, visitorStored: false, sessionStored: false,
    source: 'direct', ref: '', device: 'desktop', os: 'other', inapp: 'none',
    section: null, explicitSection: false, presetSection: '', queue: [], pageViewPending: false,
    clock: null, game: null, lastGame: null, sentMilestones: new Set(),
    maxDepth: 0, readTargets: [], readSent: new Set(), lastExit: '', lastActivity: 0, lastMeasure: 0,
    lastSessionWrite: 0, interval: null, firstFlushTimer: null, firstFlushDone: false,
    probe: 'idle', probeTimer: null, held: false, anonSent: false,
    blockedBy: '', saved: true, tierRequests: 0, tierApplied: 0
  };

  const visible = () => !doc || doc.visibilityState !== 'hidden';
  const sending = () => s.started && !!s.info && s.mode !== 'none' && !s.blocked && s.choice !== 'off';
  const owner = () => { try { return storage?.getItem(STORAGE_KEYS.owner) === '1'; } catch { return false; } };
  const storageReadable = () => { try { storage.getItem(STORAGE_KEYS.choice); return true; } catch { return false; } };
  // Consent-required visitors get nothing written to storage until they choose 'on'.
  const storageHeld = () => s.tier === 'required' && s.choice !== 'on';

  function status() {
    if (!endpoint || (s.started && s.mode === 'none')) return 'disabled';
    if (s.blocked) return 'blocked';
    if (s.choice === 'off') return 'off';
    return 'on';
  }

  function getState() {
    return {
      status: status(), choice: s.choice, tier: s.tier, mode: s.mode, page: s.info?.page || '',
      identified: !!s.vid && s.choice !== 'anon',
      prompt: status() === 'on' && s.tier === 'required' && s.choice === '',
      // 'signal' (GPC/DNT) or 'storage' (site storage blocked) while status is 'blocked'.
      reason: status() === 'blocked' ? s.blockedBy : '',
      // false when the last choice made on this page could not be kept for later pages.
      saved: s.saved
    };
  }

  function notify() {
    const state = getState();
    for (const listener of listeners) {
      try { listener(state); } catch { /* A broken listener must not stop tracking. */ }
    }
  }

  function persistVisitor() {
    if (!s.vid || s.choice === 'anon' || s.visitorStored || storageHeld()) return;
    if (writeJson(storage, STORAGE_KEYS.visitor, { id: s.vid, created: now(), firstSession: s.sid })) s.visitorStored = true;
  }

  // `last` is the last real activity, so an idle tab that is closed later cannot revive an expired session.
  function persistSession(force = false) {
    if (!s.visitorStored || !s.sid || storageHeld()) return;
    const t = now();
    if (!force && t - s.lastSessionWrite < 15000) return;
    const existing = readJson(storage, STORAGE_KEYS.session);
    const same = existing?.id === s.sid;
    const stored = Number.isFinite(existing?.last) ? existing.last : 0;
    // Another tab may share this session or have moved on to a newer one: never write older state.
    if (!same && stored > (s.lastActivity || t)) return;
    const start = same && Number.isFinite(existing.start) ? existing.start : t;
    const last = Math.max(same ? Math.min(t, stored) : 0, Math.min(t, s.lastActivity || t));
    if (writeJson(storage, STORAGE_KEYS.session, { id: s.sid, start, last, source: s.source, ref: s.ref })) {
      s.sessionStored = true;
      s.lastSessionWrite = t;
    }
  }

  function clearIdentity() {
    remove(storage, STORAGE_KEYS.visitor, STORAGE_KEYS.session, STORAGE_KEYS.legacyVisitor);
    s.visitorStored = false;
    s.sessionStored = false;
  }

  function queue(event) {
    if (!sending()) return false;
    const normalized = event.n === 'page_view' ? event : normalizeEvent(event);
    if (!normalized) return false;
    s.queue.push(normalized);
    if (s.queue.length >= LIMITS.maxQueuedEvents) flush('overflow');
    return true;
  }

  function pageView() {
    s.pageViewPending = true;
    s.queue.push({ n: 'page_view', sec: null });
  }

  function resolvePageView() {
    if (!s.pageViewPending) return;
    for (const event of s.queue) if (event.n === 'page_view' && !event.sec) event.sec = s.section;
    s.pageViewPending = false;
  }

  function exitEvent(t) {
    const game = s.game || s.lastGame;
    const event = {
      n: 'exit', sec: s.section, s: Math.min(LIMITS.maxExitSeconds, s.clock.totalSeconds(t)),
      d: Math.max(0, Math.min(100, s.maxDepth)), item: game?.id || '', last: game?.last || ''
    };
    const signature = JSON.stringify(event);
    if (signature === s.lastExit) return null;
    s.lastExit = signature;
    return event;
  }

  function collect(reason) {
    const t = now();
    const engaged = Math.min(LIMITS.maxEngageSeconds, s.clock.take(t));
    if (engaged >= 1) s.queue.push({ n: 'engage', sec: s.section, s: engaged });
    if (s.game) {
      // A page entering the back/forward cache ('frozen') may be restored, so its game keeps running.
      if (reason === 'pagehide') endActiveGame('quit', t);
      else {
        const played = Math.min(LIMITS.maxEngageSeconds, s.game.clock.take(t));
        if (played >= 1) s.queue.push({ n: 'game_heartbeat', item: s.game.id, s: played });
      }
    }
    if (LEAVING.has(reason)) {
      const exit = exitEvent(t);
      if (exit) s.queue.push(exit);
    }
  }

  function body(events) {
    const consent = s.choice === 'on' ? 'granted' : s.choice === 'anon' ? 'anon' : 'default';
    return JSON.stringify({
      v: EVENT_SCHEMA, sid: s.sid, ...(s.vid && s.choice !== 'anon' ? { vid: s.vid } : {}),
      ctx: {
        page: s.info.page, device: s.device, os: s.os, inapp: s.inapp, source: s.source, ref: s.ref,
        new: s.visitorNew && s.choice !== 'anon', owner: owner(), consent
      },
      events
    });
  }

  // A new visitor ID for the default tier. If this page load already sent batches
  // without an ID (keyed by the session ID), reuse that key so the visit counts once.
  function mintVisitor() {
    s.vid = s.anonSent ? s.sid : newId(crypto);
    s.visitorNew = true;
  }

  // Restores (or creates) the stored visitor and session. Called only once the tier is
  // confirmed default, or the visitor chose 'on'.
  function restoreIdentity(t) {
    const record = readJson(storage, STORAGE_KEYS.visitor);
    const stored = validVisitor(record, t);
    if (record && !stored) remove(storage, STORAGE_KEYS.visitor);
    // A page-local session that already went out stays this page load's session.
    const session = !s.anonSent && (stored || s.choice === 'on') ? validSession(readJson(storage, STORAGE_KEYS.session), t) : null;
    if (session) {
      s.sid = session.id;
      s.source = SOURCES.includes(session.source) ? session.source : 'direct';
      s.ref = typeof session.ref === 'string' ? referrerDomain('https://' + session.ref + '/') : '';
      s.sessionStored = true;
    }
    if (stored) {
      s.vid = stored.id;
      s.visitorStored = true;
      s.visitorNew = stored.firstSession === s.sid;
    } else mintVisitor();
    persistVisitor();
    persistSession(true);
  }

  // After the session ID changes, a running game continues as a resumed play in the new session,
  // so that session's heartbeats and end match a start, and its steps and features count again
  // there. The caller decides whether the old session's play was closed first.
  function carryGame(t) {
    if (!s.game || !sending()) return;
    s.game.clock = new EngagementClock(t, { visible: visible() });
    forgetMilestones(s.game.id);
    queue({ n: 'game_start', item: s.game.id, detail: s.game.mode, r: true });
  }

  function forgetMilestones(game) {
    s.sentMilestones = new Set([...s.sentMilestones].filter(key => !key.startsWith(game + ':')));
  }

  function applyTier(tier) {
    const changed = s.tier !== tier;
    s.tier = tier;
    if (tier === 'required' && s.choice !== 'on') {
      // Counted without any visitor identifier until the visitor allows one; identities
      // stored on an earlier default-tier visit are removed, not reused.
      const linked = Boolean(s.vid) || s.visitorStored || s.sessionStored;
      s.vid = '';
      s.visitorNew = false;
      clearIdentity();
      if (linked) {
        // The tier changed during an identified visit (e.g. a network change): continue under a new
        // page-local session that cannot be joined to the identified one. Nothing more is sent for it.
        s.sid = newId(crypto);
        s.anonSent = false;
        s.lastExit = '';
        s.readSent = new Set();
        carryGame(now());
      }
    } else if (tier === 'default' && s.choice === '') {
      if (!s.vid) restoreIdentity(now());
      else { persistVisitor(); persistSession(true); }
    } else if (s.choice === 'on') {
      persistVisitor();
      persistSession(true);
    }
    if (changed) notify();
  }

  // Tier answers can arrive out of order (a slow earlier request after a newer one). Only an answer
  // to a request sent after the one last applied may change the tier, so a stale 'default' cannot
  // restore a visitor ID that a newer 'required' answer has just cleared.
  function acceptTier(tier, request) {
    if (!TIERS.includes(tier) || !sending() || request <= s.tierApplied) return;
    s.tierApplied = request;
    applyTier(tier);
  }

  function handleResponse(data, request) {
    acceptTier(data?.tier, request);
  }

  // No explicit choice yet: ask the Worker for this page load's consent tier (a no-write
  // GET) before any visitor ID leaves the device. Until it answers, ordinary flushes wait.
  function probeTier() {
    if (s.probe !== 'idle' || !fetchImpl) return;
    s.probe = 'pending';
    const request = ++s.tierRequests;
    s.probeTimer = timers.set(() => settleProbe(null, request), TIER_PROBE_TIMEOUT_MS);
    try {
      fetchImpl(`${endpoint}/v1/tier`, {
        method: 'GET', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store'
      }).then(response => response.ok ? response.json() : null)
        .then(data => settleProbe(data?.tier, request))
        .catch(() => settleProbe(null, request));
    } catch {
      settleProbe(null, request);
    }
  }

  function settleProbe(tier, request) {
    if (s.probe !== 'pending') return;
    s.probe = 'done';
    if (s.probeTimer !== null) { timers.clear(s.probeTimer); s.probeTimer = null; }
    acceptTier(tier, request);
    if (s.held) {
      s.held = false;
      flush('tier');
    }
  }

  function transmit(events, useBeacon) {
    const url = `${endpoint}/v1/e${s.mode === 'dry' ? '?dry=1' : ''}`;
    const payload = body(events);
    if (useBeacon && beacon) {
      try { if (beacon(url, payload)) return; } catch { /* Fall back to fetch. */ }
    }
    if (!fetchImpl) return;
    const request = ++s.tierRequests;
    try {
      fetchImpl(url, {
        method: 'POST', body: payload, keepalive: true, credentials: 'omit',
        referrerPolicy: 'no-referrer', cache: 'no-store'
      }).then(response => response.ok ? response.json() : null).then(data => handleResponse(data, request)).catch(() => {});
    } catch { /* Blocked by an extension or offline: the site keeps working. */ }
  }

  function flush(reason = 'manual') {
    if (!sending()) { s.queue = []; return; }
    if (s.probe === 'pending' && !LEAVING.has(reason)) { s.held = true; return; }
    s.held = false;
    collect(reason);
    if (!s.queue.length) return;
    resolvePageView();
    const events = s.queue.map(normalizeEvent).filter(Boolean);
    s.queue = [];
    s.firstFlushDone = true;
    if (!s.vid && s.choice === '') s.anonSent = true;
    persistSession();
    const useBeacon = LEAVING.has(reason);
    for (let i = 0; i < events.length; i += LIMITS.maxEvents) transmit(events.slice(i, i + LIMITS.maxEvents), useBeacon);
  }

  function activity() {
    if (!s.started || !s.clock) return;
    const t = now();
    if (s.lastActivity && t - s.lastActivity > LIMITS.sessionTimeoutMs && sending()) {
      // Another tab sharing this session may have kept it alive.
      const shared = s.sessionStored ? readJson(storage, STORAGE_KEYS.session) : null;
      if (shared?.id === s.sid && Number.isFinite(shared.last) && shared.last > s.lastActivity) s.lastActivity = Math.min(t, shared.last);
    }
    if (s.lastActivity && t - s.lastActivity > LIMITS.sessionTimeoutMs && sending()) rotateSession(t);
    s.lastActivity = t;
    s.clock.activity(t);
    s.game?.clock.activity(t);
    if (s.sessionStored) persistSession();
  }

  // After 30 idle minutes the visit ends. A game still open ends in that visit as a quit at its
  // furthest step and continues in the next one as a resumed play.
  function rotateSession(t) {
    if (s.game) {
      const played = Math.min(LIMITS.maxEngageSeconds, s.game.clock.take(t));
      queue({ n: 'game_end', item: s.game.id, detail: 'quit', last: s.game.last, s: played });
    }
    flush('timeout');
    s.sid = newId(crypto);
    s.source = 'direct';
    s.ref = '';
    s.visitorNew = false;
    s.lastExit = '';
    s.readSent = new Set();
    s.lastActivity = t;
    s.clock = new EngagementClock(t, { visible: visible() });
    pageView();
    carryGame(t);
    if (s.visitorStored) persistSession(true);
  }

  function setSection(section) {
    if (!SECTIONS.includes(section)) return;
    // A section set before init() (the homepage may load first) becomes the initial section.
    if (!s.started) { s.presetSection = section; return; }
    if (!s.info) return;
    if (!s.explicitSection && !s.firstFlushDone) {
      s.section = section;
      s.explicitSection = true;
      return;
    }
    s.explicitSection = true;
    if (section === s.section) return;
    resolvePageView();
    if (sending()) {
      const engaged = Math.min(LIMITS.maxEngageSeconds, s.clock.take(now()));
      if (engaged >= 1) s.queue.push({ n: 'engage', sec: s.section, s: engaged });
    }
    s.section = section;
    if (queue({ n: 'section_view', sec: section })) flush('section');
  }

  function endActiveGame(reason, t = now()) {
    const game = s.game;
    if (!game) return false;
    const played = Math.min(LIMITS.maxEngageSeconds, game.clock.take(t));
    s.game = null;
    s.lastGame = { id: game.id, last: game.last };
    return queue({ n: 'game_end', item: game.id, detail: reason, last: game.last, s: played });
  }

  // options: { mode = 'default', resumed = false, reached = '' }. `reached` seeds the
  // furthest funnel step from restored progress without emitting anything.
  function startGame(game, options = {}) {
    if (!isGame(game)) return false;
    const opts = options && typeof options === 'object' ? options : {};
    const mode = opts.mode === undefined ? 'default' : opts.mode;
    if (!isMode(game, mode)) return false;
    if (s.game) endActiveGame(s.game.id === game ? 'restart' : 'quit');
    const t = now();
    s.game = {
      id: game, mode, last: isFunnelStep(game, opts.reached) ? opts.reached : '',
      clock: new EngagementClock(t, { visible: visible() })
    };
    forgetMilestones(game);
    return queue({ n: 'game_start', item: game, detail: mode, r: opts.resumed === true });
  }

  // Funnel steps or feature ids, deduplicated per game session. Only a funnel
  // step further than the current one advances the drop-off point (`last`).
  function gameMilestone(game, milestone) {
    if (!isMilestone(game, milestone)) return false;
    if (s.game?.id === game && funnelIndex(game, milestone) > funnelIndex(game, s.game.last)) s.game.last = milestone;
    const key = `${game}:${milestone}`;
    if (s.sentMilestones.has(key)) return false;
    s.sentMilestones.add(key);
    return queue({ n: 'game_milestone', item: game, detail: milestone });
  }

  function endGame(game, reason = 'quit') {
    if (!isGame(game) || !GAME_END_REASONS.includes(reason)) return false;
    if (s.game?.id === game) return endActiveGame(reason);
    // That play already ended (e.g. quit on pagehide, or a repeated end call): count it once.
    if (s.lastGame?.id === game) return false;
    return queue({ n: 'game_end', item: game, detail: reason, last: '', s: 0 });
  }

  function trackTerminalCommand(command) {
    const name = typeof command === 'string' ? command.trim().toLowerCase() : '';
    return queue({ n: 'terminal_cmd', item: TERMINAL_COMMANDS.includes(name) ? name : 'ai_prompt' });
  }

  function track(name, props = {}) {
    if (!PUBLIC_EVENTS.has(name) || !props || typeof props !== 'object') return false;
    switch (name) {
      case 'section_view':
        if (!SECTIONS.includes(props.section)) return false;
        setSection(props.section);
        return true;
      case 'read_depth':
        return READ_DEPTHS.includes(props.depth) && queue({ n: 'read_depth', d: props.depth });
      case 'cta':
        return typeof props.id === 'string' && Object.prototype.hasOwnProperty.call(CTAS, props.id) && queue({ n: 'cta', item: props.id });
      case 'terminal_cmd':
        return trackTerminalCommand(props.command);
      case 'game_start':
        return startGame(props.game, { mode: props.mode, resumed: props.resumed, reached: props.reached });
      case 'game_milestone':
        return gameMilestone(props.game, props.milestone);
      case 'game_end':
        return endGame(props.game, props.reason);
      default:
        return false;
    }
  }

  function measureDepth(force = false) {
    if (!win || !doc?.documentElement) return;
    const t = now();
    if (!force && t - s.lastMeasure < 250) return;
    s.lastMeasure = t;
    const height = Math.max(doc.documentElement.scrollHeight || 0, doc.body?.scrollHeight || 0);
    if (height > 0) s.maxDepth = Math.max(s.maxDepth, Math.min(100, Math.round(100 * ((win.scrollY || 0) + (win.innerHeight || 0)) / height)));
    for (const element of s.readTargets) {
      const rect = element.getBoundingClientRect?.();
      if (!rect || rect.height <= 0) continue;
      const progress = 100 * ((win.innerHeight || 0) - rect.top) / rect.height;
      for (const depth of READ_DEPTHS) {
        if (progress >= depth && !s.readSent.has(depth)) {
          s.readSent.add(depth);
          queue({ n: 'read_depth', d: depth });
        }
      }
    }
  }

  function watchReadDepth(element) {
    if (element && typeof element.getBoundingClientRect === 'function' && !s.readTargets.includes(element)) s.readTargets.push(element);
  }

  // Shared by setChoice and choices made in another tab (which already updated storage).
  // '' returns to the default for the visitor's region; only 'on' grants a visitor ID
  // where consent is required.
  function applyChoice(choice) {
    const wasSending = sending();
    s.choice = choice;
    if (choice === 'off' || choice === 'anon') {
      // Withdrawing an identity also ends the session linked to it: later events use a fresh
      // page-local session that cannot be joined to the old one or to a later visitor ID.
      const linked = Boolean(s.vid) || s.visitorStored || s.sessionStored;
      if (choice === 'off' || linked) {
        s.queue = [];
        s.sid = choice === 'off' ? '' : newId(crypto);
        s.anonSent = false;
        s.lastExit = '';
        s.readSent = new Set();
        // The old session is not closed: nothing more is sent for an identity being withdrawn.
        if (choice === 'anon') carryGame(now());
      }
      s.vid = '';
      s.visitorNew = false;
      clearIdentity();
    }
    const t = now();
    const resumed = choice !== 'off' && !wasSending && sending();
    if (resumed) {
      if (!s.sid) startIdentity(t, { ref: '' });
      // Time while collection was off is discarded, including an active game's.
      s.clock = new EngagementClock(t, { visible: visible() });
      s.lastExit = '';
      s.readSent = new Set();
      carryGame(t);
    }
    if (sending() && s.sid && !s.vid) {
      if (choice === 'on') restoreIdentity(t);
      else if (choice === '') {
        if (s.tier) applyTier(s.tier);
        else {
          if (s.probe === 'done') s.probe = 'idle';
          probeTier();
        }
      }
    } else if (choice === 'on' && s.vid) {
      persistVisitor();
      persistSession(true);
    }
    if (resumed) {
      pageView();
      flush('choice');
    }
    notify();
  }

  // Writes the choice and reads it back: true only when later pages will see it.
  function saveChoice(choice) {
    try {
      if (choice) storage?.setItem(STORAGE_KEYS.choice, choice);
      else storage?.removeItem(STORAGE_KEYS.choice);
      storage?.removeItem(STORAGE_KEYS.legacyConsent);
    } catch { /* Checked by reading it back. */ }
    return !!storage && readChoice(storage) === choice;
  }

  function setChoice(choice) {
    if (!['', 'on', 'anon', 'off'].includes(choice)) return getState();
    let saved = saveChoice(choice);
    // A full storage quota: the identity keys are cleared for 'off'/'anon' anyway, so free them and retry.
    if (!saved && (choice === 'off' || choice === 'anon')) {
      clearIdentity();
      saved = saveChoice(choice);
    }
    // If it still failed, the choice applies to this page only and the controls say so.
    s.saved = saved;
    applyChoice(choice);
    return getState();
  }

  // Every page load starts with a page-local session and no visitor ID. Stored identities
  // are restored only for 'on', or once the probe confirms the default tier.
  function startIdentity(t, params) {
    s.sid = newId(crypto);
    const attributed = attributionSource({ refParam: params.ref, referrer: doc?.referrer || '', inapp: s.inapp });
    s.source = attributed.source;
    s.ref = attributed.ref;
    s.vid = '';
    s.visitorNew = false;
    s.anonSent = false;
    s.visitorStored = false;
    s.sessionStored = false;
    if (s.choice === 'anon') {
      remove(storage, STORAGE_KEYS.visitor, STORAGE_KEYS.session);
      return;
    }
    // A stored identity is never read before the tier is confirmed for this page load, so a
    // browser that moved into a consent-required country is not linked across pages.
    if (s.choice === 'on' || s.tier === 'default') restoreIdentity(t);
    else if (!s.tier && s.choice === '') probeTier();
  }

  function init() {
    if (s.started) return getState();
    s.started = true;
    const t = now();
    const params = {};
    try {
      const url = new URL(loc.href);
      params.ref = [url.searchParams.get('ref'), url.searchParams.get('utm_source')];
      const cleaned = stripCampaignParams(loc.href);
      if (cleaned && win?.history?.replaceState) win.history.replaceState(win.history.state, '', cleaned);
    } catch { params.ref = ''; }
    s.info = pageInfo(normalizePath(loc.pathname));
    s.mode = !endpoint || !s.info ? 'none' : loc.origin === PRODUCTION_ORIGIN ? 'live' : loc.origin === PREVIEW_ORIGIN ? 'dry' : 'none';
    s.choice = readChoice(storage);
    s.blocked = privacySignal(nav);
    s.blockedBy = s.blocked ? 'signal' : '';
    if (!s.blocked && !storageReadable()) {
      // Blocked site storage cannot keep a "Turn off" for later pages, so nothing is collected.
      s.blocked = true;
      s.blockedBy = 'storage';
    }
    if (!crypto?.getRandomValues) s.mode = 'none';
    remove(storage, STORAGE_KEYS.legacyVisitor);
    if (s.blocked || s.choice === 'off') clearIdentity();
    Object.assign(s, detectDevice(nav));
    s.inapp = detectInApp(nav.userAgent);
    if (!IN_APP.includes(s.inapp)) s.inapp = 'none';
    s.section = s.info?.section || null;
    if (s.presetSection && s.info) {
      s.section = s.presetSection;
      s.explicitSection = true;
    }
    s.clock = new EngagementClock(t, { visible: visible() });
    s.lastActivity = t;
    if (sending()) {
      startIdentity(t, params);
      pageView();
    }
    if (win && doc) {
      const onActivity = () => activity();
      for (const type of ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll']) {
        win.addEventListener(type, onActivity, { capture: true, passive: true });
      }
      let lastMove = 0;
      win.addEventListener('pointermove', () => {
        const moved = now();
        if (moved - lastMove > 1000) { lastMove = moved; activity(); }
      }, { capture: true, passive: true });
      win.addEventListener('scroll', () => measureDepth(), { passive: true });
      doc.addEventListener('visibilitychange', () => {
        const hidden = doc.visibilityState === 'hidden';
        // Returning counts as activity, so a visit idle for 30 minutes rotates before engagement resumes.
        if (!hidden) activity();
        const at = now();
        s.clock?.setVisible(!hidden, at);
        s.game?.clock.setVisible(!hidden, at);
        if (hidden) { measureDepth(true); flush('hidden'); }
      });
      win.addEventListener('pagehide', event => {
        measureDepth(true);
        if (event?.persisted) {
          // Entering the back/forward cache: report progress, pause the clocks, keep the game.
          const at = now();
          s.clock?.setVisible(false, at);
          s.game?.clock.setVisible(false, at);
          flush('frozen');
        } else flush('pagehide');
      });
      win.addEventListener('pageshow', event => {
        if (!event?.persisted) return;
        s.lastExit = '';
        activity();
        const at = now();
        s.clock?.setVisible(visible(), at);
        s.game?.clock.setVisible(visible(), at);
      });
      doc.addEventListener('click', event => {
        const target = event.target?.closest?.('[data-insights-cta]');
        const id = target?.getAttribute('data-insights-cta');
        if (id) track('cta', { id });
      }, { capture: true });
      win.addEventListener('storage', event => {
        if (event.key !== STORAGE_KEYS.choice) return;
        const choice = readChoice(storage);
        if (choice === s.choice) return;
        s.saved = true;
        applyChoice(choice);
      });
      const first = () => {
        if (s.firstFlushTimer !== null) { timers.clear(s.firstFlushTimer); s.firstFlushTimer = null; }
        if (!s.firstFlushDone) { measureDepth(true); flush('load'); }
      };
      if (doc.readyState === 'complete') s.firstFlushTimer = timers.set(first, 0);
      else {
        win.addEventListener('load', first, { once: true });
        s.firstFlushTimer = timers.set(first, 3000);
      }
      s.interval = timers.every(() => flush('interval'), LIMITS.flushIntervalMs);
    }
    notify();
    return getState();
  }

  return {
    init, track, setSection, startGame, gameMilestone, endGame, trackTerminalCommand, watchReadDepth,
    flush, setChoice, getState,
    markActive: activity,
    onChange(listener) {
      if (typeof listener !== 'function') return () => {};
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    _state: s
  };
}

function browserTracker() {
  const existing = globalThis[GLOBAL_KEY];
  if (existing) return existing;
  let storage = null;
  try { storage = globalThis.localStorage || null; } catch { storage = null; }
  const tracker = createTracker(typeof window === 'undefined' ? { endpoint: '' } : {
    window, document, navigator, location, storage, crypto: globalThis.crypto,
    endpoint: INSIGHTS_ENDPOINT,
    fetch: typeof fetch === 'function' ? (...args) => fetch(...args) : null,
    sendBeacon: typeof navigator.sendBeacon === 'function' ? (url, data) => navigator.sendBeacon(url, data) : null
  });
  globalThis[GLOBAL_KEY] = tracker;
  return tracker;
}

// Every module copy (e.g. ?v= cache-busted URLs) shares one tracker per page.
export const init = () => browserTracker().init();
export const track = (name, props) => browserTracker().track(name, props);
export const setSection = section => browserTracker().setSection(section);
export const startGame = (game, options) => browserTracker().startGame(game, options);
export const gameMilestone = (game, milestone) => browserTracker().gameMilestone(game, milestone);
export const endGame = (game, reason) => browserTracker().endGame(game, reason);
export const markActive = () => browserTracker().markActive();
export const trackTerminalCommand = command => browserTracker().trackTerminalCommand(command);
export const watchReadDepth = element => browserTracker().watchReadDepth(element);
export const flush = reason => browserTracker().flush(reason);
export const getInsightsState = () => browserTracker().getState();
export const setChoice = choice => browserTracker().setChoice(choice);
export const onInsightsChange = listener => browserTracker().onChange(listener);
export const GAME_IDS = Object.freeze(Object.keys(GAMES));
