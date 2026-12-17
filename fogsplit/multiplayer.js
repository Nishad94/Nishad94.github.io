// FOGSPLIT — Cross-Device Multiplayer (Laptop <-> Phone) & Persistent Cloud/Local World Saves
// Backed by Cloudflare Durable Object SQLite (/fogsplit/room, optional Azure Cosmos DB mirror)
// with instant BroadcastChannel + localStorage fallback for local & offline sessions.

const DEFAULT_ROOM_ENDPOINT = 'https://nishad-sev1-ai.nishad-dawkhar94.workers.dev/fogsplit/room';
const WORLD_SAVE_PREFIX = 'nishad_fogsplit_world_save_v1:';

// Coarse display labels only. Never transmit a raw user agent or infer identity from it.
export function deviceLabel({ userAgent: ua = '', maxTouchPoints = 0 } = globalThis.navigator ?? {}) {
  if (/iPhone|iPod/i.test(ua)) return 'iPhone';
  if (/iPad/i.test(ua) || (/Macintosh/i.test(ua) && maxTouchPoints > 1)) return 'iPad';
  if (/Android/i.test(ua)) return /Mobile/i.test(ua) ? 'Android phone' : 'Android tablet';
  if (/Windows/i.test(ua)) return 'Windows laptop';
  if (/Macintosh|Mac OS X/i.test(ua)) return 'MacBook';
  if (/CrOS/i.test(ua)) return 'Chromebook';
  if (/Linux/i.test(ua)) return 'Linux PC';
  return /Mobi/i.test(ua) ? 'Phone' : 'Computer';
}

export function detectDeviceKind(label = deviceLabel()) {
  if (/iPad|tablet/i.test(label)) return 'tablet';
  return /phone/i.test(label) ? 'phone' : 'laptop';
}

export function sanitizeRoomId(raw) {
  return String(raw || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32) || 'nyc-prime';
}

export function parseRoomFromHash(hash) {
  const m = String(hash || '').match(/(?:^|[#&])room=([a-z0-9-]{1,32})(?:&|$)/i);
  return m ? sanitizeRoomId(m[1]) : null;
}

export function getOrCreatePlayerIdentity() {
  const name = deviceLabel();
  const id = `p_${crypto.getRandomValues(new Uint32Array(2)).join('_')}`;
  return { id, name, device: detectDeviceKind(name) };
}

export function loadLocalWorldSave(roomId) {
  try {
    const raw = localStorage.getItem(`${WORLD_SAVE_PREFIX}${sanitizeRoomId(roomId)}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function persistLocalWorldSave(roomId, worldSave) {
  if (!worldSave) return;
  try {
    localStorage.setItem(`${WORLD_SAVE_PREFIX}${sanitizeRoomId(roomId)}`, JSON.stringify({
      ...worldSave,
      updatedAt: Date.now()
    }));
  } catch {}
}

export function buildRoomInviteUrl(roomId, mapId = 'nyc') {
  const clean = sanitizeRoomId(roomId);
  const origin = typeof window !== 'undefined' && window.location.origin.startsWith('http')
    ? `${window.location.origin}${window.location.pathname}`
    : 'https://nishad.ai/fogsplit/';
  return `${origin}#room=${clean}&map=${encodeURIComponent(mapId)}`;
}

// Create a live multiplayer room client with dual Cloud + Local BroadcastChannel transport
export function createMultiplayerClient({
  endpoint = DEFAULT_ROOM_ENDPOINT,
  onRemoteEvent,
  onWorldLoaded,
  onStatusChange
} = {}) {
  const identity = getOrCreatePlayerIdentity();
  let roomId = parseRoomFromHash(typeof window !== 'undefined' ? window.location.hash : '') || 'nyc-prime';
  let connected = false;
  let lastSeq = 0;
  let pollTimer = null;
  let channel = null;
  let storageBackend = 'local-browser-save';
  let cosmosEnabled = false;
  let players = [{ id: identity.id, name: identity.name, device: identity.device, lastSeenMs: Date.now() }];
  let lastSavedAt = 0;
  let membership = 0;
  let eventNumber = 0;
  const seenEventKeys = new Set();

  function emitStatus() {
    onStatusChange?.({
      connected,
      roomId,
      players,
      storageBackend,
      cosmosEnabled,
      lastSavedAt,
      identity
    });
  }

  function handleIncomingEvents(events) {
    if (!Array.isArray(events)) return;
    for (const ev of events) {
      if (!ev) continue;
      if (typeof ev.seq === 'number' && ev.seq > lastSeq) lastSeq = ev.seq;
      const dedupeKey = ev.payload?.eventId ? `${ev.playerId}:${ev.payload.eventId}`
        : ev.seq ? `seq:${ev.seq}` : `local:${ev.ts}:${ev.playerId}:${ev.kind}`;
      if (seenEventKeys.has(dedupeKey)) continue;
      seenEventKeys.add(dedupeKey);
      if (seenEventKeys.size > 300) {
        const first = seenEventKeys.values().next().value;
        seenEventKeys.delete(first);
      }
      if (ev.playerId === identity.id) continue; // Already applied optimistically on sender!
      onRemoteEvent?.(ev);
    }
  }

  function attachBroadcastChannel(rId) {
    if (channel) {
      try { channel.close(); } catch {}
      channel = null;
    }
    if (typeof BroadcastChannel === 'undefined') return;
    try {
      channel = new BroadcastChannel(`fogsplit-room:${rId}`);
      channel.onmessage = msg => {
        const data = msg?.data;
        if (!data || data.playerId === identity.id) return;
        if (data.type === 'event') {
          handleIncomingEvents([data.event]);
        }
      };
    } catch {}
  }

  async function pollCloud() {
    if (!connected) return;
    const epoch = membership;
    try {
      const resp = await fetch(`${endpoint}?room=${encodeURIComponent(roomId)}&since=${lastSeq}`, {
        method: 'GET',
        cache: 'no-store', signal: AbortSignal.timeout(5000)
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      if (epoch !== membership || data.roomId !== roomId) return;
      storageBackend = data.storageBackend || 'cloudflare-durable-sqlite';
      cosmosEnabled = Boolean(data.cosmosEnabled);
      if (Array.isArray(data.players) && data.players.length) players = data.players;
      if (data.worldSave && (!lastSavedAt || (data.worldSave.updatedAt || 0) > lastSavedAt)) {
        lastSavedAt = data.worldSave.updatedAt || Date.now();
        persistLocalWorldSave(roomId, data.worldSave);
        onWorldLoaded?.(data.worldSave, storageBackend);
      }
      handleIncomingEvents(data.events || []);
      emitStatus();
    } catch {
      if (epoch !== membership) return;
      // Cloud endpoint unavailable (e.g. offline/localhost CORS) -> stay cleanly in local + BroadcastChannel mode
      storageBackend = 'local-browser+broadcast';
      emitStatus();
    }
  }

  async function join(nextRoomId) {
    const epoch = ++membership;
    clearInterval(pollTimer);
    roomId = sanitizeRoomId(nextRoomId || roomId);
    players = [identity];
    storageBackend = 'connecting';
    connected = true;
    lastSeq = 0;
    lastSavedAt = 0;
    seenEventKeys.clear();
    attachBroadcastChannel(roomId);
    emitStatus();

    // Immediately hydrate from local save first so refreshes are instant!
    const localSave = loadLocalWorldSave(roomId);
    if (localSave) {
      lastSavedAt = localSave.updatedAt || Date.now();
      onWorldLoaded?.(localSave, 'local-cache');
    }

    // Send initial cloud heartbeat & sync authoritative cloud world save!
    await send('HEARTBEAT', {});

    if (epoch !== membership) return null;
    let polls = 0;
    pollTimer = setInterval(() => {
      if (++polls % 12 === 0) send('HEARTBEAT');
      else pollCloud();
    }, 1500);
    emitStatus();
    return roomId;
  }

  function leave() {
    membership++;
    connected = false;
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
    if (channel) { try { channel.close(); } catch {} channel = null; }
    emitStatus();
  }

  async function send(kind, payload = {}, worldSave = null) {
    const epoch = membership;
    if (kind !== 'HEARTBEAT') payload = { ...payload, eventId: ++eventNumber };
    if (worldSave) {
      lastSavedAt = Date.now();
      persistLocalWorldSave(roomId, worldSave);
    }
    const localEvent = {
      ts: Date.now(),
      playerId: identity.id,
      playerName: identity.name,
      device: identity.device,
      kind,
      payload
    };
    if (channel && kind !== 'HEARTBEAT') {
      try { channel.postMessage({ type: 'event', playerId: identity.id, event: localEvent }); } catch {}
    }
    if (!connected) return { ok: true, localOnly: true };

    try {
      const resp = await fetch(endpoint, {
        method: 'POST',
        signal: AbortSignal.timeout(5000),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roomId,
          playerId: identity.id,
          playerName: identity.name,
          device: identity.device,
          kind,
          since: lastSeq,
          payload,
          worldSave
        })
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      if (epoch !== membership || data.roomId !== roomId) return { ok: false };
      if (data.storageBackend === 'ephemeral-fallback') throw new Error('No room backend');
      storageBackend = data.storageBackend || 'cloudflare-durable-sqlite';
      cosmosEnabled = Boolean(data.cosmosEnabled);
      if (Array.isArray(data.players) && data.players.length) players = data.players;
      if (data.worldSave && lastSeq === 0 && !worldSave) {
        lastSavedAt = data.worldSave.updatedAt || Date.now();
        persistLocalWorldSave(roomId, data.worldSave);
        onWorldLoaded?.(data.worldSave, storageBackend);
      }
      handleIncomingEvents(data.events || []);
      emitStatus();
      return { ok: true, cloud: true, data };
    } catch {
      if (epoch !== membership) return { ok: false };
      storageBackend = 'local-browser+broadcast';
      emitStatus();
      return { ok: true, localOnly: true };
    }
  }

  return {
    join,
    leave,
    send,
    getRoomId: () => roomId,
    isConnected: () => connected,
    getIdentity: () => ({ ...identity }),
    getInviteUrl: (mapId = 'nyc') => buildRoomInviteUrl(roomId, mapId)
  };
}
