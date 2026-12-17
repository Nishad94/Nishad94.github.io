// FOGSPLIT — Cross-Device Multiplayer (Laptop <-> Phone) & Persistent Cloud/Local World Saves
// Backed by Cloudflare Durable Object SQLite (/fogsplit/room, optional Azure Cosmos DB mirror)
// with instant BroadcastChannel + localStorage fallback for local & offline sessions.

const DEFAULT_ROOM_ENDPOINT = 'https://nishad-sev1-ai.nishad-dawkhar94.workers.dev/fogsplit/room';
const PLAYER_ID_KEY = 'nishad_fogsplit_player_id_v1';
const PLAYER_NAME_KEY = 'nishad_fogsplit_player_name_v1';
const WORLD_SAVE_PREFIX = 'nishad_fogsplit_world_save_v1:';

export function detectDeviceKind() {
  const ua = (typeof navigator !== 'undefined' ? navigator.userAgent : '') || '';
  if (/iPad|Tablet/i.test(ua)) return 'tablet';
  if (/Mobi|Android|iPhone/i.test(ua) || (typeof window !== 'undefined' && window.innerWidth <= 760)) return 'phone';
  return 'laptop';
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
  const m = String(hash || '').match(/(?:^|[#&])room=([a-z0-9-]{2,32})/i);
  return m ? sanitizeRoomId(m[1]) : null;
}

export function getOrCreatePlayerIdentity() {
  const device = detectDeviceKind();
  let id = '';
  let name = '';
  try {
    id = localStorage.getItem(PLAYER_ID_KEY) || '';
    name = localStorage.getItem(PLAYER_NAME_KEY) || '';
  } catch {}
  if (!id) {
    id = `p_${Math.random().toString(36).slice(2, 10)}`;
    try { localStorage.setItem(PLAYER_ID_KEY, id); } catch {}
  }
  if (!name) {
    const tag = id.slice(-4).toUpperCase();
    name = device === 'phone' ? `Phone-${tag}` : device === 'tablet' ? `Tablet-${tag}` : `Laptop-${tag}`;
    try { localStorage.setItem(PLAYER_NAME_KEY, name); } catch {}
  }
  return { id, name, device };
}

export function savePlayerName(newName) {
  const clean = String(newName || '').trim().slice(0, 28);
  if (!clean) return;
  try { localStorage.setItem(PLAYER_NAME_KEY, clean); } catch {}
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
      const dedupeKey = ev.seq ? `seq:${ev.seq}` : `local:${ev.ts}:${ev.playerId}:${ev.kind}`;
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
    try {
      const resp = await fetch(`${endpoint}?room=${encodeURIComponent(roomId)}&since=${lastSeq}`, {
        method: 'GET',
        cache: 'no-store'
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      storageBackend = data.storageBackend || 'cloudflare-durable-sqlite';
      cosmosEnabled = Boolean(data.cosmosEnabled);
      if (Array.isArray(data.players) && data.players.length) players = data.players;
      if (typeof data.seq === 'number' && data.seq > lastSeq && lastSeq === 0) {
        lastSeq = data.seq;
      }
      if (data.worldSave && (!lastSavedAt || (data.worldSave.updatedAt || 0) > lastSavedAt)) {
        lastSavedAt = data.worldSave.updatedAt || Date.now();
        persistLocalWorldSave(roomId, data.worldSave);
        onWorldLoaded?.(data.worldSave, storageBackend);
      }
      handleIncomingEvents(data.events || []);
      emitStatus();
    } catch {
      // Cloud endpoint unavailable (e.g. offline/localhost CORS) -> stay cleanly in local + BroadcastChannel mode
      storageBackend = 'local-browser+broadcast';
      emitStatus();
    }
  }

  async function join(nextRoomId, { playerName } = {}) {
    roomId = sanitizeRoomId(nextRoomId || roomId);
    if (playerName) {
      identity.name = String(playerName).trim().slice(0, 28) || identity.name;
      savePlayerName(identity.name);
    }
    connected = true;
    lastSeq = 0;
    lastSavedAt = 0;
    seenEventKeys.clear();
    attachBroadcastChannel(roomId);

    // Immediately hydrate from local save first so refreshes are instant!
    const localSave = loadLocalWorldSave(roomId);
    if (localSave) {
      lastSavedAt = localSave.updatedAt || Date.now();
      onWorldLoaded?.(localSave, 'local-cache');
    }

    // Send initial cloud heartbeat & sync authoritative cloud world save!
    await send('HEARTBEAT', {});

    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(() => {
      pollCloud();
    }, 1500);
    emitStatus();
    return roomId;
  }

  function leave() {
    connected = false;
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
    if (channel) { try { channel.close(); } catch {} channel = null; }
    emitStatus();
  }

  async function send(kind, payload = {}, worldSave = null) {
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
    if (!connected && kind !== 'SAVE_WORLD') return { ok: true, localOnly: true };

    try {
      const resp = await fetch(endpoint, {
        method: 'POST',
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
      storageBackend = data.storageBackend || 'cloudflare-durable-sqlite';
      cosmosEnabled = Boolean(data.cosmosEnabled);
      if (Array.isArray(data.players) && data.players.length) players = data.players;
      if (data.worldSave && lastSeq === 0 && !worldSave) {
        lastSavedAt = data.worldSave.updatedAt || Date.now();
        persistLocalWorldSave(roomId, data.worldSave);
        onWorldLoaded?.(data.worldSave, storageBackend);
      }
      if (typeof data.seq === 'number' && data.seq > lastSeq) lastSeq = data.seq;
      handleIncomingEvents(data.events || []);
      emitStatus();
      return { ok: true, cloud: true, data };
    } catch {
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
    setPlayerName(name) {
      identity.name = String(name || '').trim().slice(0, 28) || identity.name;
      savePlayerName(identity.name);
      emitStatus();
    },
    getInviteUrl: (mapId = 'nyc') => buildRoomInviteUrl(roomId, mapId)
  };
}
