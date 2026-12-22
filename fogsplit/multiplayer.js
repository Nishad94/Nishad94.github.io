// FOGSPLIT — Cross-Device Multiplayer (Laptop <-> Phone) & Persistent Cloud/Local World Saves
// Backed by Cloudflare Durable Object SQLite (/fogsplit/room, optional Azure Cosmos DB mirror)
// with instant BroadcastChannel + localStorage fallback for local & offline sessions.

const DEFAULT_ROOM_ENDPOINT = 'https://nishad-sev1-ai.nishad-ai.workers.dev/fogsplit/room';
const WORLD_SAVE_PREFIX = 'nishad_fogsplit_world_save_v1:';
export const BROADCAST_PEER_TTL_MS = 35_000;
const MAX_DEPARTED_PEERS = 64;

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
  onStatusChange,
  now = Date.now,
  peerTtlMs = BROADCAST_PEER_TTL_MS,
  pollIntervalMs = 1500
} = {}) {
  const identity = getOrCreatePlayerIdentity();
  let roomId = parseRoomFromHash(typeof window !== 'undefined' ? window.location.hash : '') || 'nyc-prime';
  let connected = false;
  let lastSeq = 0;
  let pollTimer = null;
  let channel = null;
  let storageBackend = 'local-browser-save';
  let cosmosEnabled = false;
  let cloudPlayers = [];
  let cloudUpdatedAt = 0;
  const localPeers = new Map();
  const departedPeers = new Map();
  let players = [{ id: identity.id, name: identity.name, device: identity.device, lastSeenMs: now() }];
  let lastSavedAt = 0;
  let membership = 0;
  let eventNumber = 0;
  let saveNumber = 0;
  let saveInFlightToken = 0;
  let nextSaveToken = 0;
  let queuedSave = null;
  const seenEventKeys = new Set();
  const sentSaveKeys = new Set();

  function clearQueuedSave() {
    saveInFlightToken = 0;
    if (!queuedSave) return;
    const prev = queuedSave;
    queuedSave = null;
    for (const resolve of prev.resolvers) resolve({ ok: false });
  }

  function isSelfEchoedSave(save) {
    return Boolean(
      save &&
      typeof save === 'object' &&
      save.savedBy === identity.id &&
      typeof save.saveSeq === 'number' &&
      sentSaveKeys.has(`${save.savedBy}:${save.saveSeq}`)
    );
  }

  function sanitizePeerDevice(device, name) {
    if (device === 'phone' || device === 'tablet' || device === 'laptop') return device;
    return detectDeviceKind(name || '');
  }

  function sanitizePeerName(name) {
    if (typeof name !== 'string') return 'Player';
    const clean = name.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 28);
    return clean || 'Player';
  }

  function pruneLocalPeers(ts = now()) {
    let removed = false;
    for (const [peerId, peer] of localPeers) {
      if (ts - peer.lastSeenMs > peerTtlMs) {
        localPeers.delete(peerId);
        removed = true;
      }
    }
    return removed;
  }

  function pruneDepartedPeers(ts = now()) {
    for (const [peerId, entry] of departedPeers) {
      if (ts - entry.departedAtMs > peerTtlMs) {
        departedPeers.delete(peerId);
      }
    }
  }

  function rebuildPlayers(ts = now()) {
    pruneLocalPeers(ts);
    pruneDepartedPeers(ts);
    if (cloudPlayers.length && ts - cloudUpdatedAt <= peerTtlMs) {
      let cloudRefMs = 0;
      for (const p of cloudPlayers) {
        if (typeof p?.lastSeenMs === 'number' && Number.isFinite(p.lastSeenMs) && p.lastSeenMs > cloudRefMs) {
          cloudRefMs = p.lastSeenMs;
        }
      }
      const merged = new Map();
      for (const p of cloudPlayers) {
        if (!p?.id) continue;
        const departed = departedPeers.get(p.id);
        if (departed) {
          const hasNewerCloudSeen = departed.cloudLastSeenMs !== null &&
            typeof p.lastSeenMs === 'number' &&
            Number.isFinite(p.lastSeenMs) &&
            p.lastSeenMs > departed.cloudLastSeenMs;
          if (hasNewerCloudSeen) {
            departedPeers.delete(p.id);
          } else {
            continue;
          }
        }
        merged.set(p.id, p);
      }
      for (const peer of localPeers.values()) {
        if (!merged.has(peer.id)) {
          merged.set(peer.id, {
            id: peer.id,
            name: peer.name,
            device: peer.device,
            lastSeenMs: cloudRefMs || ts
          });
        }
      }
      players = [...merged.values()];
      return;
    }
    cloudPlayers = [];
    players = [
      { id: identity.id, name: identity.name, device: identity.device, lastSeenMs: ts },
      ...localPeers.values()
    ];
  }

  function sanitizePeerId(rawId) {
    if (typeof rawId !== 'string') return null;
    const clean = rawId.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 64);
    return clean || null;
  }

  function recordLocalPeer(raw, ts = now()) {
    if (!raw) return false;
    const peerId = sanitizePeerId(raw.id);
    if (!peerId || peerId === identity.id) return false;
    const name = sanitizePeerName(raw.name);
    const device = sanitizePeerDevice(raw.device, name);
    const wasDeparted = departedPeers.delete(peerId);
    const prev = localPeers.get(peerId);
    const changed = wasDeparted || !prev || prev.name !== name || prev.device !== device;
    localPeers.delete(peerId);
    localPeers.set(peerId, { id: peerId, name, device, lastSeenMs: ts });
    while (localPeers.size > 64) {
      localPeers.delete(localPeers.keys().next().value);
    }
    return changed;
  }

  function markPeerDeparted(rawId, ts = now()) {
    const peerId = sanitizePeerId(rawId);
    if (!peerId || peerId === identity.id) return false;
    const wasLocal = localPeers.delete(peerId);
    const cloudEntry = cloudPlayers.find(p => p?.id === peerId);
    const wasVisible = wasLocal || Boolean(cloudEntry) || players.some(p => p?.id === peerId);
    const cloudLastSeenMs = typeof cloudEntry?.lastSeenMs === 'number' &&
      Number.isFinite(cloudEntry.lastSeenMs) &&
      cloudEntry.lastSeenMs > 0
      ? cloudEntry.lastSeenMs
      : null;
    departedPeers.delete(peerId);
    departedPeers.set(peerId, { departedAtMs: ts, cloudLastSeenMs });
    while (departedPeers.size > MAX_DEPARTED_PEERS) {
      departedPeers.delete(departedPeers.keys().next().value);
    }
    return wasVisible;
  }

  function applyCloudRoster(nextPlayers, ts = now()) {
    if (!Array.isArray(nextPlayers) || !nextPlayers.length) return;
    cloudPlayers = nextPlayers;
    cloudUpdatedAt = ts;
    const liveIds = new Set(nextPlayers.map(p => p?.id).filter(Boolean));
    for (const [peerId, entry] of departedPeers) {
      if (entry.cloudLastSeenMs !== null && !liveIds.has(peerId)) {
        departedPeers.delete(peerId);
      }
    }
  }

  function postPresence(reply = false) {
    if (!channel || !connected) return;
    try {
      channel.postMessage({
        type: 'presence',
        playerId: identity.id,
        reply: Boolean(reply),
        player: { id: identity.id, name: identity.name, device: identity.device }
      });
    } catch {}
  }

  function postLeave(targetChannel = channel) {
    if (!targetChannel) return;
    try {
      targetChannel.postMessage({ type: 'leave', playerId: identity.id });
    } catch {}
  }

  const onPageHide = () => { postLeave(); };

  function detachPageHide() {
    if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
      window.removeEventListener('pagehide', onPageHide);
    }
  }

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
      postLeave(channel);
      try { channel.close(); } catch {}
      channel = null;
    }
    departedPeers.clear();
    if (typeof BroadcastChannel === 'undefined') return;
    try {
      channel = new BroadcastChannel(`fogsplit-room:${rId}`);
      channel.onmessage = msg => {
        if (!connected) return;
        const data = msg?.data;
        if (!data || data.playerId === identity.id) return;
        const ts = now();
        if (data.type === 'presence') {
          const changed = recordLocalPeer(data.player || { id: data.playerId }, ts);
          const expired = pruneLocalPeers(ts);
          if (!data.reply) postPresence(true);
          if (changed || expired) {
            rebuildPlayers(ts);
            emitStatus();
          }
        } else if (data.type === 'leave') {
          if (markPeerDeparted(data.playerId, ts)) {
            rebuildPlayers(ts);
            emitStatus();
          }
        } else if (data.type === 'event') {
          const ev = data.event;
          const peerChanged = ev
            ? recordLocalPeer({ id: ev.playerId, name: ev.playerName, device: ev.device }, ts)
            : false;
          if (peerChanged) {
            rebuildPlayers(ts);
            emitStatus();
          }
          handleIncomingEvents([ev]);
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
      applyCloudRoster(data.players);
      rebuildPlayers();
      if (data.worldSave && (!lastSavedAt || (data.worldSave.updatedAt || 0) > lastSavedAt)) {
        lastSavedAt = data.worldSave.updatedAt || now();
        if (!isSelfEchoedSave(data.worldSave)) {
          persistLocalWorldSave(roomId, data.worldSave);
          onWorldLoaded?.(data.worldSave, storageBackend);
        }
      }
      handleIncomingEvents(data.events || []);
      emitStatus();
    } catch {
      if (epoch !== membership) return;
      // Cloud endpoint unavailable (e.g. offline/localhost CORS) -> stay cleanly in local + BroadcastChannel mode
      storageBackend = 'local-browser+broadcast';
      rebuildPlayers();
      emitStatus();
    }
  }

  async function join(nextRoomId) {
    const epoch = ++membership;
    clearInterval(pollTimer);
    roomId = sanitizeRoomId(nextRoomId || roomId);
    cloudPlayers = [];
    cloudUpdatedAt = 0;
    localPeers.clear();
    departedPeers.clear();
    storageBackend = 'connecting';
    connected = true;
    lastSeq = 0;
    lastSavedAt = 0;
    seenEventKeys.clear();
    sentSaveKeys.clear();
    clearQueuedSave();
    rebuildPlayers();
    attachBroadcastChannel(roomId);
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('pagehide', onPageHide);
    }
    postPresence(false);
    emitStatus();

    // Immediately hydrate from local save first so refreshes are instant!
    const localSave = loadLocalWorldSave(roomId);
    if (localSave) {
      lastSavedAt = localSave.updatedAt || now();
      onWorldLoaded?.(localSave, 'local-cache');
    }

    // Send initial cloud heartbeat & sync authoritative cloud world save!
    await send('HEARTBEAT', {});

    if (epoch !== membership) return null;
    let polls = 0;
    pollTimer = setInterval(() => {
      if (!connected) return;
      polls++;
      if (polls % 6 === 0) postPresence(true);
      if (polls % 12 === 0) send('HEARTBEAT');
      else pollCloud();
    }, pollIntervalMs);
    emitStatus();
    return roomId;
  }

  function leave() {
    membership++;
    connected = false;
    sentSaveKeys.clear();
    clearQueuedSave();
    detachPageHide();
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
    if (channel) {
      postLeave(channel);
      try { channel.close(); } catch {}
      channel = null;
    }
    cloudPlayers = [];
    cloudUpdatedAt = 0;
    localPeers.clear();
    departedPeers.clear();
    players = [{ id: identity.id, name: identity.name, device: identity.device, lastSeenMs: now() }];
    emitStatus();
  }

  async function postToCloud(epoch, kind, payload, outboundSave) {
    if (epoch !== membership || !connected) return { ok: false };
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
          worldSave: outboundSave
        })
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      if (epoch !== membership || data.roomId !== roomId) return { ok: false };
      if (data.storageBackend === 'ephemeral-fallback') throw new Error('No room backend');
      storageBackend = data.storageBackend || 'cloudflare-durable-sqlite';
      cosmosEnabled = Boolean(data.cosmosEnabled);
      applyCloudRoster(data.players);
      rebuildPlayers();
      if (data.worldSave) {
        const serverTs = Number(data.worldSave.updatedAt) || 0;
        if (outboundSave) {
          // Keep the snapshot already persisted before POST so save acknowledgements never overwrite a newer local cache.
          if (serverTs > lastSavedAt) lastSavedAt = serverTs;
        } else if (lastSeq === 0 && !isSelfEchoedSave(data.worldSave)) {
          lastSavedAt = Math.max(lastSavedAt, serverTs || now());
          persistLocalWorldSave(roomId, data.worldSave);
          onWorldLoaded?.(data.worldSave, storageBackend);
        }
      }
      handleIncomingEvents(data.events || []);
      emitStatus();
      return { ok: true, cloud: true, data };
    } catch {
      if (epoch !== membership) return { ok: false };
      storageBackend = 'local-browser+broadcast';
      rebuildPlayers();
      emitStatus();
      return { ok: true, localOnly: true };
    }
  }

  function startSerializedSave(epoch, kind, payload, outboundSave, resolvers = []) {
    const token = ++nextSaveToken;
    saveInFlightToken = token;
    return postToCloud(epoch, kind, payload, outboundSave).then(result => {
      for (const resolve of resolvers) resolve(result);
      if (saveInFlightToken !== token) return result;
      if (queuedSave && queuedSave.epoch === membership && connected) {
        const next = queuedSave;
        queuedSave = null;
        startSerializedSave(next.epoch, next.kind, next.payload, next.worldSave, next.resolvers);
      } else {
        saveInFlightToken = 0;
        if (queuedSave) clearQueuedSave();
      }
      return result;
    });
  }

  async function send(kind, payload = {}, worldSave = null) {
    const epoch = membership;
    if (kind !== 'HEARTBEAT') payload = { ...payload, eventId: ++eventNumber };
    let outboundSave = worldSave;
    if (worldSave && typeof worldSave === 'object') {
      const saveSeq = ++saveNumber;
      outboundSave = { ...worldSave, savedBy: identity.id, saveSeq };
      sentSaveKeys.add(`${identity.id}:${saveSeq}`);
      if (sentSaveKeys.size > 64) {
        sentSaveKeys.delete(sentSaveKeys.values().next().value);
      }
      lastSavedAt = Math.max(lastSavedAt, now());
      persistLocalWorldSave(roomId, outboundSave);
    }
    const localEvent = {
      ts: now(),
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

    if (outboundSave) {
      if (saveInFlightToken === 0) {
        return startSerializedSave(epoch, kind, payload, outboundSave);
      }
      // Serialize outbound save POSTs so an older saveSeq can never arrive at the room after a newer one.
      // Coalesce multiple saves queued while one POST is in flight, flushing only the latest snapshot next.
      return new Promise(resolve => {
        const prev = queuedSave;
        if (prev && prev.kind !== 'SAVE_WORLD') {
          // Preserve non-save room events (e.g. CITY_EVOLVE / STORY_PITCH) without sending the superseded worldSave.
          postToCloud(prev.epoch, prev.kind, prev.payload, null);
        }
        queuedSave = {
          epoch,
          kind,
          payload,
          worldSave: outboundSave,
          resolvers: prev ? [...prev.resolvers, resolve] : [resolve]
        };
      });
    }

    return postToCloud(epoch, kind, payload, null);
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
