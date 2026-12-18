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
export const MAX_PENDING_POSITIONS = 64;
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
  { nowMs = Date.now(), referenceMs = null, staleMs = STALE_PLAYER_MS, maxPlayers = MAX_REMOTE_PLAYERS } = {}
) {
  if (!Array.isArray(players)) return [];
  const cap = Math.max(0, Math.min(MAX_REMOTE_PLAYERS, Math.floor(Number(maxPlayers) || 0)));
  if (cap === 0) return [];
  const selfClean = sanitizePlayerId(selfId);

  // Derive the freshness reference from the snapshot's own clock (max valid lastSeenMs across the batch,
  // including selfId) so viewer/server clock skew never drops fresh server-reported players.
  let snapshotRefMs = null;
  for (const raw of players) {
    if (!raw || typeof raw !== 'object' || !sanitizePlayerId(raw.id)) continue;
    const ts = raw.lastSeenMs;
    if (typeof ts === 'number' && Number.isFinite(ts) && ts > 0) {
      if (snapshotRefMs === null || ts > snapshotRefMs) snapshotRefMs = ts;
    }
  }
  const refMs = typeof referenceMs === 'number' && Number.isFinite(referenceMs) && referenceMs > 0
    ? referenceMs
    : (snapshotRefMs ?? (typeof nowMs === 'number' && Number.isFinite(nowMs) && nowMs > 0 ? nowMs : Date.now()));

  const deduped = new Map();

  for (const raw of players) {
    if (!raw || typeof raw !== 'object') continue;
    const id = sanitizePlayerId(raw.id);
    if (!id || (selfClean && id === selfClean)) continue;

    let lastSeenMs = refMs;
    if (raw.lastSeenMs !== undefined && raw.lastSeenMs !== null) {
      if (typeof raw.lastSeenMs !== 'number' || !Number.isFinite(raw.lastSeenMs) || raw.lastSeenMs <= 0) continue;
      if (Number.isFinite(staleMs) && staleMs >= 0 && refMs - raw.lastSeenMs > staleMs) continue;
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
  const pendingPositions = new Map();
  let ordered = [];
  let currentRoomId;

  const rejectHero = (px, pz) => insideHero(zones, px, pz, LANE_PAD);

  function nudgeOutsideHero(x, z) {
    let nx = Math.max(-HALF_SPAN, Math.min(HALF_SPAN, x));
    let nz = Math.max(-HALF_SPAN, Math.min(HALF_SPAN, z));
    for (let pass = 0; pass < 12; pass++) {
      let pushed = false;
      for (const h of zones) {
        const dx = nx - h.x;
        const dz = nz - h.z;
        const minR = h.r + LANE_PAD + 1e-4;
        const d2 = dx * dx + dz * dz;
        if (d2 < minR * minR) {
          const d = Math.sqrt(d2);
          const ux = d > 1e-6 ? dx / d : 1;
          const uz = d > 1e-6 ? dz / d : 0;
          nx = Math.max(-HALF_SPAN, Math.min(HALF_SPAN, h.x + ux * minR));
          nz = Math.max(-HALF_SPAN, Math.min(HALF_SPAN, h.z + uz * minR));
          pushed = true;
        }
      }
      if (!pushed) break;
    }
    if (insideHero(zones, nx, nz)) {
      // Fallback for tightly overlapping landmark plates: probe around the enclosing plate's outer ring.
      const blocker = zones.find(h => (nx - h.x) ** 2 + (nz - h.z) ** 2 < h.r * h.r);
      if (blocker) {
        const probeR = blocker.r + LANE_PAD + 0.02;
        for (let k = 0; k < 24; k++) {
          const a = (k / 24) * Math.PI * 2;
          const cx = Math.max(-HALF_SPAN, Math.min(HALF_SPAN, blocker.x + Math.cos(a) * probeR));
          const cz = Math.max(-HALF_SPAN, Math.min(HALF_SPAN, blocker.z + Math.sin(a) * probeR));
          if (!insideHero(zones, cx, cz)) { nx = cx; nz = cz; break; }
        }
      }
    }
    return { x: nx, z: nz };
  }

  function findBlockingZone(ax, az, bx, bz) {
    const vx = bx - ax;
    const vz = bz - az;
    const len2 = vx * vx + vz * vz;
    if (len2 < 1e-12) return null;
    let best = null;
    let bestU = Infinity;
    for (const h of zones) {
      const r = h.r + LANE_PAD;
      const u = Math.max(0, Math.min(1, ((h.x - ax) * vx + (h.z - az) * vz) / len2));
      const cx = ax + vx * u;
      const cz = az + vz * u;
      const d2 = (cx - h.x) ** 2 + (cz - h.z) ** 2;
      if (d2 < r * r && u < bestU) {
        best = h;
        bestU = u;
      }
    }
    return best;
  }

  function stepAroundZone(w, h, target, step) {
    const rEff = h.r + LANE_PAD + 0.004;
    const rx = w.x - h.x;
    const rz = w.z - h.z;
    const rDist = Math.hypot(rx, rz);
    const urx = rDist > 1e-6 ? rx / rDist : 1;
    const urz = rDist > 1e-6 ? rz / rDist : 0;

    let side = w.avoidZone === h && w.avoidSide ? w.avoidSide : 0;
    if (!side) {
      const cross = rx * (target.z - h.z) - rz * (target.x - h.x);
      side = cross > 1e-6 ? 1 : cross < -1e-6 ? -1 : (w.dir >= 0 ? 1 : -1);
      w.avoidZone = h;
      w.avoidSide = side;
    }

    const tx = -side * urz;
    const tz = side * urx;

    if (rDist > rEff + 0.002) {
      // Approach the exact exterior tangent point on circle (h, rEff).
      const c = Math.min(1, rEff / rDist);
      const s = Math.sqrt(Math.max(0, 1 - c * c));
      const kx = h.x + rEff * (c * urx + s * tx);
      const kz = h.z + rEff * (c * urz + s * tz);
      const dx = kx - w.x;
      const dz = kz - w.z;
      const kDist = Math.hypot(dx, dz);
      if (kDist > 1e-6) {
        const take = Math.min(step, kDist);
        return { x: w.x + (dx / kDist) * take, z: w.z + (dz / kDist) * take };
      }
    }

    // Already on or near the perimeter: glide smoothly along the circular arc outside the plate.
    const dTheta = Math.min(step / rEff, Math.PI / 6);
    const cosA = Math.cos(dTheta);
    const sinA = Math.sin(dTheta);
    return {
      x: h.x + rEff * (cosA * urx + sinA * tx),
      z: h.z + rEff * (cosA * urz + sinA * tz)
    };
  }

  function stepTowardTarget(w, step) {
    const target = w.target;
    let blocker = findBlockingZone(w.x, w.z, target.x, target.z);
    let cand;
    if (!blocker) {
      const dx = target.x - w.x;
      const dz = target.z - w.z;
      const dist = Math.hypot(dx, dz) || 1;
      cand = { x: w.x + (dx / dist) * step, z: w.z + (dz / dist) * step };
      w.avoidZone = null;
      w.avoidSide = 0;
    } else {
      cand = stepAroundZone(w, blocker, target, step);
      // If the tangent path itself grazes a second nearby landmark plate, deflect around that plate too.
      const second = findBlockingZone(w.x, w.z, cand.x, cand.z);
      if (second && second !== blocker) {
        cand = stepAroundZone(w, second, target, step);
      }
    }
    const safe = nudgeOutsideHero(cand.x, cand.z);
    const mx = safe.x - w.x;
    const mz = safe.z - w.z;
    const moved = Math.hypot(mx, mz);
    return {
      x: safe.x,
      z: safe.z,
      hx: moved > 1e-6 ? mx / moved : w.hx,
      hz: moved > 1e-6 ? mz / moved : w.hz,
      moved
    };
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

  function spawnWalker(entry, receivedAtMs) {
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
      avoidZone: null,
      avoidSide: 0,
      lastSeenMs: entry.lastSeenMs,
      receivedAtMs
    };
    if (chainId >= 0) placeOnChain(walker);
    const pending = pendingPositions.get(entry.id);
    if (pending) pendingPositions.delete(entry.id);
    const initialCoords = entry.coords ? nudgeOutsideHero(entry.coords.x, entry.coords.z) : pending;
    if (initialCoords) {
      walker.x = initialCoords.x;
      walker.z = initialCoords.z;
      walker.target = initialCoords;
    }
    walker.yaw = Math.atan2(walker.hx, walker.hz);
    return walker;
  }

  function clearPendingPositions() {
    pendingPositions.clear();
  }

  function sync(players, selfId, nowMsOrOpts = Date.now()) {
    const opts = typeof nowMsOrOpts === 'object' && nowMsOrOpts !== null
      ? nowMsOrOpts
      : { nowMs: nowMsOrOpts };
    const nowMs = typeof opts.nowMs === 'number' && Number.isFinite(opts.nowMs) ? opts.nowMs : Date.now();
    const hasRoomId = Object.prototype.hasOwnProperty.call(opts, 'roomId');
    if (opts.resetPending || (hasRoomId && (opts.roomId === null || (currentRoomId !== undefined && opts.roomId !== currentRoomId)))) {
      pendingPositions.clear();
    }
    if (hasRoomId) currentRoomId = opts.roomId;

    const clean = sanitizeRemotePlayers(players, selfId, {
      nowMs,
      referenceMs: opts.referenceMs ?? null,
      staleMs,
      maxPlayers
    });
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
        const walker = spawnWalker(entry, nowMs);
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
        existing.receivedAtMs = nowMs;
        const pending = pendingPositions.get(entry.id);
        if (pending) pendingPositions.delete(entry.id);
        const nextCoords = entry.coords ? nudgeOutsideHero(entry.coords.x, entry.coords.z) : pending;
        if (nextCoords) {
          existing.target = nextCoords;
          existing.avoidZone = null;
          existing.avoidSide = 0;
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
    const safe = nudgeOutsideHero(coords.x, coords.z);
    const walker = byId.get(id);
    if (walker) {
      walker.target = safe;
      walker.avoidZone = null;
      walker.avoidSide = 0;
      pendingPositions.delete(id);
      return true;
    }
    // Buffer latest coordinates until the player's walker appears in the next roster sync.
    pendingPositions.delete(id);
    pendingPositions.set(id, safe);
    while (pendingPositions.size > MAX_PENDING_POSITIONS) {
      const oldest = pendingPositions.keys().next().value;
      pendingPositions.delete(oldest);
    }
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
          const next = stepTowardTarget(w, step);
          w.x = next.x;
          w.z = next.z;
          w.hx = next.hx;
          w.hz = next.hz;
          w.amp += (1 - w.amp) * Math.min(1, stepDt * 6);
          w.phase += (next.moved / (0.8 * PERSON_SCALE * w.height)) * Math.PI * 2;
        } else {
          w.x = w.target.x;
          w.z = w.target.z;
          w.avoidZone = null;
          w.avoidSide = 0;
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
    pendingPositions.clear();
    ordered = [];
    currentRoomId = undefined;
  }

  return {
    sync,
    reportPosition,
    clearPendingPositions,
    update,
    clear,
    list: () => ordered,
    get: id => byId.get(id) || null,
    get count() { return ordered.length; },
    get pendingCount() { return pendingPositions.size; }
  };
}
