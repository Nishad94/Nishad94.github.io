// Remote multiplayer human players on Pune's streets.
// Pure state, sanitization, deterministic walk-net placement, and smooth motion/interpolation (no THREE or DOM)
// so all multiplayer-walker invariants can be unit-tested directly in Node.
import { WORLD_SPAN } from './geo.js';
import { LANDMARKS, worldOf } from './landmarks.js';
import {
  PERSON_SCALE,
  SKIN_TONES,
  HAIR_COLORS,
  flagMask,
  mulberry32,
  pointAt,
  nearestOnNet,
  heroZones,
  insideHero
} from './people-data.js';

export const MAX_REMOTE_PLAYERS = 16;
export const STALE_PLAYER_MS = 45_000;
export const HUMAN_BADGE = 'Human';
export const HUMAN_RING_COLOR = '#f472b6';

const HALF_SPAN = WORLD_SPAN / 2;
const SPEED_K = PERSON_SCALE / 0.05;
const LANE_PAD = 0.008;

// Distinct vibrant palettes for real multiplayer humans so they stand out visually from local crowd palettes.
const HUMAN_TOPS = ['#ec4899', '#8b5cf6', '#06b6d4', '#f43f5e', '#a855f7', '#0284c7', '#d946ef', '#10b981'];
const HUMAN_BOTTOMS = ['#111827', '#1e1b4b', '#1f2937', '#0f172a', '#312e81'];
const HUMAN_ACCENTS = ['#f472b6', '#22e3b8', '#f7c948', '#38bdf8', '#e879f9', '#fb7185'];

const SPECIFIC_DEVICE_LABELS = [
  'iPhone',
  'iPad',
  'Android phone',
  'Android tablet',
  'Windows laptop',
  'MacBook',
  'Chromebook',
  'Linux PC',
  'Computer'
];

export function hashPlayerId(id) {
  const s = String(id || '');
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  }
  return h >>> 0;
}

export function sanitizePlayerId(raw) {
  if (typeof raw !== 'string') return null;
  const clean = raw.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 64);
  return clean ? clean : null;
}

export function sanitizeDisplayName(raw, fallback = 'Player') {
  if (typeof raw !== 'string') return fallback;
  const clean = raw
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 28);
  return clean || fallback;
}

function matchSpecificDeviceLabel(raw) {
  if (typeof raw !== 'string') return null;
  const needle = raw.trim().toLowerCase();
  if (!needle) return null;
  return SPECIFIC_DEVICE_LABELS.find(label => label.toLowerCase() === needle) || null;
}

export function normalizeDeviceKind(device, name = '') {
  const d = typeof device === 'string' ? device.trim().toLowerCase() : '';
  if (d === 'phone' || d === 'tablet' || d === 'laptop') return d;
  const probe = `${d} ${typeof name === 'string' ? name : ''}`;
  if (/ipad|tablet/i.test(probe)) return 'tablet';
  if (/iphone|phone|mobi/i.test(probe)) return 'phone';
  return 'laptop';
}

export function formatDeviceRole(device, name = '') {
  const fromDevice = matchSpecificDeviceLabel(device);
  if (fromDevice) return `Multiplayer · ${fromDevice}`;
  const fromName = matchSpecificDeviceLabel(name);
  if (fromName) return `Multiplayer · ${fromName}`;
  const kind = normalizeDeviceKind(device, name);
  const label = kind === 'phone' ? 'Phone' : kind === 'tablet' ? 'Tablet' : 'Laptop';
  return `Multiplayer · ${label}`;
}

export function extractWorldCoords(source) {
  if (!source || typeof source !== 'object') return null;
  const candidate = source.pos && typeof source.pos === 'object'
    ? source.pos
    : source.worldPos && typeof source.worldPos === 'object'
      ? source.worldPos
      : source;
  const x = candidate.x;
  const z = candidate.z;
  if (typeof x !== 'number' || typeof z !== 'number') return null;
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
  if (Math.abs(x) > HALF_SPAN || Math.abs(z) > HALF_SPAN) return null;
  return { x, z };
}

export function isHumanWalker(walker) {
  return Boolean(walker && (walker.kind === 'human' || walker.person?.kind === 'human'));
}

export function sanitizeRemotePlayers(
  players,
  selfId,
  { nowMs = Date.now(), staleMs = STALE_PLAYER_MS, maxPlayers = MAX_REMOTE_PLAYERS } = {}
) {
  if (!Array.isArray(players)) return [];
  const cap = Math.max(0, Math.min(MAX_REMOTE_PLAYERS, Math.floor(Number(maxPlayers) || 0)));
  if (cap === 0) return [];
  const selfClean = sanitizePlayerId(selfId);
  const deduped = new Map();

  for (const raw of players) {
    if (!raw || typeof raw !== 'object') continue;
    const id = sanitizePlayerId(raw.id);
    if (!id || (selfClean && id === selfClean)) continue;

    let lastSeenMs = nowMs;
    if (raw.lastSeenMs !== undefined && raw.lastSeenMs !== null) {
      if (typeof raw.lastSeenMs !== 'number' || !Number.isFinite(raw.lastSeenMs) || raw.lastSeenMs <= 0) continue;
      if (Number.isFinite(staleMs) && staleMs >= 0 && nowMs - raw.lastSeenMs > staleMs) continue;
      lastSeenMs = raw.lastSeenMs;
    }

    const name = sanitizeDisplayName(raw.name, 'Player');
    const device = normalizeDeviceKind(raw.device, name);
    const role = formatDeviceRole(raw.deviceLabel || raw.device, name);
    const coords = extractWorldCoords(raw);
    const prev = deduped.get(id);
    if (!prev || lastSeenMs >= prev.lastSeenMs) {
      deduped.set(id, {
        id,
        name,
        device,
        role,
        badge: HUMAN_BADGE,
        kind: 'human',
        lastSeenMs,
        coords: coords || prev?.coords || null
      });
    }
  }

  return [...deduped.values()]
    .sort((a, b) => (b.lastSeenMs - a.lastSeenMs) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .slice(0, cap);
}

export function createRemotePlayerTracker({
  net,
  landmarks = LANDMARKS,
  maxPlayers = MAX_REMOTE_PLAYERS,
  staleMs = STALE_PLAYER_MS,
  speedScale = 1
} = {}) {
  const zones = heroZones(landmarks);
  const coreAnchors = landmarks
    .filter(l => l.tier !== 'far' && l.model !== 'bridge')
    .map(l => ({ id: l.id, ...worldOf(l) }));
  const anchors = coreAnchors.length ? coreAnchors : [{ id: 'pune-core', x: 0, z: 0 }];
  const tmp = {};
  const byId = new Map();
  let ordered = [];

  const rejectHero = (px, pz) => insideHero(zones, px, pz, LANE_PAD);

  function nudgeOutsideHero(x, z) {
    let nx = Math.max(-HALF_SPAN, Math.min(HALF_SPAN, x));
    let nz = Math.max(-HALF_SPAN, Math.min(HALF_SPAN, z));
    for (const h of zones) {
      const dx = nx - h.x;
      const dz = nz - h.z;
      const minR = h.r + LANE_PAD;
      const d2 = dx * dx + dz * dz;
      if (d2 < minR * minR) {
        const d = Math.sqrt(d2);
        const ux = d > 1e-6 ? dx / d : 1;
        const uz = d > 1e-6 ? dz / d : 0;
        nx = Math.max(-HALF_SPAN, Math.min(HALF_SPAN, h.x + ux * minR));
        nz = Math.max(-HALF_SPAN, Math.min(HALF_SPAN, h.z + uz * minR));
      }
    }
    return { x: nx, z: nz };
  }

  function freeSpan(chain, s0, span) {
    const step = 0.004;
    let lo = s0;
    let hi = s0;
    while (lo - step >= Math.max(0, s0 - span)) {
      pointAt(chain, lo - step, tmp);
      if (rejectHero(tmp.x, tmp.z)) break;
      lo -= step;
    }
    while (hi + step <= Math.min(chain.length, s0 + span)) {
      pointAt(chain, hi + step, tmp);
      if (rejectHero(tmp.x, tmp.z)) break;
      hi += step;
    }
    return [lo, hi];
  }

  function placeOnChain(w) {
    const c = net?.chains?.[w.chain];
    if (!c) return;
    pointAt(c, w.s, tmp);
    w.x = tmp.x - tmp.hz * w.lane;
    w.z = tmp.z + tmp.hx * w.lane;
    w.hx = tmp.hx * w.dir;
    w.hz = tmp.hz * w.dir;
  }

  function chooseChainPlacement(hash, rnd) {
    const anchor = anchors[hash % anchors.length];
    const jx = (rnd() - 0.5) * 0.16;
    const jz = (rnd() - 0.5) * 0.16;
    if (net?.chains?.length) {
      let hit = nearestOnNet(net, anchor.x + jx, anchor.z + jz, 0.9, rejectHero);
      if (!hit) hit = nearestOnNet(net, anchor.x, anchor.z, 3.0, rejectHero);
      if (hit) {
        const chain = net.chains[hit.id];
        const [lo, hi] = freeSpan(chain, hit.s, 0.22);
        return { chainId: hit.id, s: hit.s, lo, hi, anchor };
      }
      const chainId = hash % net.chains.length;
      const chain = net.chains[chainId];
      let s0 = chain.length * (0.2 + rnd() * 0.6);
      pointAt(chain, s0, tmp);
      if (rejectHero(tmp.x, tmp.z)) {
        const step = Math.max(0.01, chain.length / 40);
        for (let s = 0; s <= chain.length; s += step) {
          pointAt(chain, s, tmp);
          if (!rejectHero(tmp.x, tmp.z)) { s0 = s; break; }
        }
      }
      const [lo, hi] = freeSpan(chain, s0, 0.22);
      return { chainId, s: s0, lo, hi, anchor };
    }
    return { chainId: -1, s: 0, lo: 0, hi: 0, anchor };
  }

  function spawnWalker(entry) {
    const hash = hashPlayerId(entry.id);
    const rnd = mulberry32(hash || 1);
    const pick = list => list[Math.floor(rnd() * list.length) % list.length];
    const flags = flagMask(rnd() < 0.45 ? ['bag', 'cap'] : ['bag']);
    const look = {
      skin: pick(SKIN_TONES),
      hair: pick(HAIR_COLORS),
      top: pick(HUMAN_TOPS),
      bottom: pick(HUMAN_BOTTOMS),
      accent: pick(HUMAN_ACCENTS),
      flags
    };
    const { chainId, s, lo, hi, anchor } = chooseChainPlacement(hash, rnd);
    const dir = rnd() < 0.5 ? 1 : -1;
    const lane = (rnd() < 0.5 ? -1 : 1) * 0.0038;
    const fallbackPos = nudgeOutsideHero(anchor.x, anchor.z);
    const walker = {
      id: `human:${entry.id}`,
      playerId: entry.id,
      kind: 'human',
      remote: true,
      named: false,
      cat: false,
      person: {
        id: entry.id,
        name: entry.name,
        kind: 'human',
        badge: HUMAN_BADGE,
        role: entry.role,
        device: entry.device,
        isHuman: true,
        isAi: false,
        ringColor: HUMAN_RING_COLOR
      },
      chain: chainId,
      s,
      min: lo,
      max: hi,
      dir,
      speed: (0.02 + rnd() * 0.014) * SPEED_K * speedScale,
      lane,
      height: 1.04 + rnd() * 0.12,
      look,
      x: fallbackPos.x,
      y: 0,
      z: fallbackPos.z,
      hx: 0,
      hz: 1,
      yaw: 0,
      phase: rnd() * Math.PI * 2,
      amp: 1,
      state: 'walk',
      active: true,
      dirty: true,
      target: null,
      lastSeenMs: entry.lastSeenMs
    };
    if (chainId >= 0) placeOnChain(walker);
    if (entry.coords) {
      const safe = nudgeOutsideHero(entry.coords.x, entry.coords.z);
      walker.x = safe.x;
      walker.z = safe.z;
      walker.target = safe;
    }
    walker.yaw = Math.atan2(walker.hx, walker.hz);
    return walker;
  }

  function sync(players, selfId, nowMs = Date.now()) {
    const clean = sanitizeRemotePlayers(players, selfId, { nowMs, staleMs, maxPlayers });
    const nextIds = new Set(clean.map(p => p.id));
    const added = [];
    const updated = [];
    const removed = [];

    for (const [id, walker] of byId) {
      if (!nextIds.has(id)) {
        byId.delete(id);
        removed.push(walker);
      }
    }

    for (const entry of clean) {
      const existing = byId.get(entry.id);
      if (!existing) {
        const walker = spawnWalker(entry);
        byId.set(entry.id, walker);
        added.push(walker);
      } else {
        const metaChanged = existing.person.name !== entry.name ||
          existing.person.role !== entry.role ||
          existing.person.device !== entry.device;
        existing.person.name = entry.name;
        existing.person.role = entry.role;
        existing.person.device = entry.device;
        existing.lastSeenMs = entry.lastSeenMs;
        if (entry.coords) {
          existing.target = nudgeOutsideHero(entry.coords.x, entry.coords.z);
        }
        if (metaChanged) updated.push(existing);
      }
    }

    ordered = clean.map(entry => byId.get(entry.id)).filter(Boolean);
    return { added, updated, removed, active: ordered };
  }

  function reportPosition(playerId, rawCoords) {
    const id = sanitizePlayerId(playerId);
    const coords = extractWorldCoords(rawCoords);
    if (!id || !coords) return false;
    const walker = byId.get(id);
    if (!walker) return false;
    walker.target = nudgeOutsideHero(coords.x, coords.z);
    return true;
  }

  function update(dt) {
    const stepDt = Math.min(Math.max(Number(dt) || 0, 0), 0.1);
    if (stepDt <= 0) return;

    for (const w of ordered) {
      if (!w.active) continue;
      if (w.target) {
        const dx = w.target.x - w.x;
        const dz = w.target.z - w.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.0008) {
          const alpha = 1 - Math.exp(-stepDt * 5.5);
          const step = Math.min(dist, dist * alpha);
          w.hx = dx / dist;
          w.hz = dz / dist;
          w.x += w.hx * step;
          w.z += w.hz * step;
          w.amp += (1 - w.amp) * Math.min(1, stepDt * 6);
          w.phase += (step / (0.8 * PERSON_SCALE * w.height)) * Math.PI * 2;
        } else {
          w.x = w.target.x;
          w.z = w.target.z;
          w.amp += (0 - w.amp) * Math.min(1, stepDt * 6);
        }
      } else {
        w.amp += (1 - w.amp) * Math.min(1, stepDt * 5);
        const chain = net?.chains?.[w.chain];
        if (chain && w.max > w.min) {
          const step = w.speed * w.amp * stepDt;
          w.s += step * w.dir;
          w.phase += (step / (0.8 * PERSON_SCALE * w.height)) * Math.PI * 2;
          if (w.s < w.min) { w.s = w.min; w.dir = 1; }
          else if (w.s > w.max) { w.s = w.max; w.dir = -1; }
          placeOnChain(w);
          if (insideHero(zones, w.x, w.z)) {
            w.dir = -w.dir;
            w.s = Math.max(w.min, Math.min(w.max, w.s + w.dir * step * 2));
            placeOnChain(w);
          }
        }
      }
      const yawTarget = Math.atan2(w.hx, w.hz);
      let d = yawTarget - w.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      w.yaw += d * Math.min(1, stepDt * 7);
    }
  }

  function clear() {
    byId.clear();
    ordered = [];
  }

  return {
    sync,
    reportPosition,
    update,
    clear,
    list: () => ordered,
    get: id => byId.get(id) || null,
    get count() { return ordered.length; }
  };
}
