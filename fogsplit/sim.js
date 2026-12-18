// FOGSPLIT — Pure Deterministic 20Hz Spatial Dispatch Kernel (Quadtree + Hungarian Batching)
// Zero DOM, zero Math.random(), zero Date.now(). Replay-exact via SplitMix32 + ordered command log.
import { PUNE_MAP, puneIsWater, puneSafeLand, puneCrossingPenaltyMs } from './pune/map.js';

export const GRID_SIZE = 1024;
export const TICK_MS = 50; // 20 Hz fixed step
export const SHIFT_DURATION_MS = 180000; // Crisp 3-minute main shift (voluntary endless continues past)
export const BATCH_MAX_HOLD_MS = 2000;
export const BATCH_MIN_RELEASE_MS = 900;
export const BATCH_COOLDOWN_MS = 1500;
export const MAX_HUNGARIAN_M = 32;
export const INFEASIBLE_COST = 1000000000;

export const MAPS = Object.freeze({
  sf: Object.freeze({
    id: 'sf',
    name: 'San Francisco Midnight',
    shortName: 'San Francisco',
    tagline: 'Steep coastal hills, Embarcadero ferry surge & drifting Karl the Fog',
    waterStyle: 'bay',
    // Elevation peaks (cx, cy, radius, height 0..3) — climbing uphill costs 2.0x, downhill 0.80x
    hills: [
      { id: 'nob-hill', label: 'Nob Hill', x: 560, y: 310, r: 230, height: 2.6 },
      { id: 'twin-peaks', label: 'Twin Peaks', x: 260, y: 690, r: 250, height: 3.0 },
      { id: 'russian-hill', label: 'Russian Hill', x: 370, y: 210, r: 175, height: 2.0 }
    ],
    zones: [
      { id: 'pier3', label: 'Pier 3 Ferry', x: 820, y: 220, r: 170 },
      { id: 'mission', label: 'Mission 24th', x: 640, y: 760, r: 210 },
      { id: 'nob', label: 'Nob Hill Jazz', x: 540, y: 330, r: 175 },
      { id: 'sunset', label: 'Twin Peaks', x: 230, y: 660, r: 210 }
    ],
    bridges: [],
    initialDrivers: 20,
    driverClusters: [
      { x: 760, y: 260, spread: 160, count: 12 },
      { x: 580, y: 660, spread: 200, count: 5 },
      { x: 260, y: 560, spread: 180, count: 3 }
    ]
  }),
  nyc: Object.freeze({
    id: 'nyc',
    name: 'Rainy NYC Bridges',
    shortName: 'Rainy NYC',
    tagline: 'East River bridge bottlenecks, Midtown rainbursts & Brooklyn subway stalls',
    waterStyle: 'river',
    hills: [],
    // Vertical East River runs down x in [480..555]; 3 narrow bridges connect West (Manhattan) & East (Brooklyn)
    bridges: [
      { id: 'williamsburg', label: 'Williamsburg Br.', y: 240, x1: 470, x2: 565, basePenaltyMs: 3200 },
      { id: 'manhattan', label: 'Manhattan Br.', y: 530, x1: 470, x2: 565, basePenaltyMs: 2800 },
      { id: 'brooklyn', label: 'Brooklyn Br.', y: 790, x1: 470, x2: 565, basePenaltyMs: 3400 }
    ],
    zones: [
      { id: 'midtown', label: 'Midtown West', x: 250, y: 270, r: 190 },
      { id: 'soho', label: 'Lower Manhattan', x: 260, y: 740, r: 190 },
      { id: 'bk-north', label: 'Williamsburg', x: 780, y: 270, r: 190 },
      { id: 'bk-south', label: 'DUMBO / Heights', x: 780, y: 750, r: 190 }
    ],
    initialDrivers: 22,
    driverClusters: [
      { x: 270, y: 310, spread: 160, count: 10 },
      { x: 270, y: 720, spread: 160, count: 5 },
      { x: 770, y: 480, spread: 240, count: 7 }
    ]
  }),
  stadium: Object.freeze({
    id: 'stadium',
    name: 'Stadium Exit Surge',
    shortName: 'Stadium Surge',
    tagline: 'Unseen transfer challenge: massive arena let-out & quiet outer rings',
    waterStyle: 'cove',
    hills: [
      { id: 'bowl-rim', label: 'Arena Ridge', x: 512, y: 512, r: 220, height: 1.8 }
    ],
    bridges: [],
    zones: [
      { id: 'arena', label: 'Central Arena', x: 512, y: 512, r: 170 },
      { id: 'nw-suburb', label: 'North Pines', x: 180, y: 180, r: 150 },
      { id: 'se-suburb', label: 'Harbor Docks', x: 840, y: 840, r: 150 },
      { id: 'ne-station', label: 'East Rail', x: 830, y: 210, r: 150 }
    ],
    initialDrivers: 22,
    driverClusters: [
      { x: 512, y: 512, spread: 150, count: 16 },
      { x: 220, y: 220, spread: 120, count: 3 },
      { x: 800, y: 800, spread: 120, count: 3 }
    ]
  }),
  pune: PUNE_MAP
});

export function nextUint32(rngState) {
  let z = (rngState + 0x9e3779b9) >>> 0;
  let t = z;
  t = Math.imul(t ^ (t >>> 16), 0x85ebca6b) >>> 0;
  t = Math.imul(t ^ (t >>> 13), 0xc2b2ae35) >>> 0;
  const value = (t ^ (t >>> 16)) >>> 0;
  return { value, rngState: z };
}

export function randFloat(state) {
  const r = nextUint32(state.rngState);
  state.rngState = r.rngState;
  return r.value / 4294967296;
}

export function randRange(state, min, max) {
  return min + randFloat(state) * (max - min);
}

export function clampCoord(v) {
  const n = Math.round(v);
  if (n < 16) return 16;
  if (n > GRID_SIZE - 16) return GRID_SIZE - 16;
  return n;
}

export function parseSeedHash(hashStr) {
  const match = String(hashStr || '').match(/seed=([a-z]+)-([a-z0-9]+)/i);
  if (!match) return null;
  const mapId = MAPS[match[1].toLowerCase()] ? match[1].toLowerCase() : 'sf';
  const seed = parseInt(match[2], 36);
  if (!Number.isFinite(seed)) return null;
  return { mapId, seed: seed >>> 0 };
}

export function formatSeedHash(mapId, seed) {
  return `#seed=${mapId}-${(seed >>> 0).toString(36)}`;
}

export function getElevationAt(mapId, x, y) {
  const map = MAPS[mapId] || MAPS.sf;
  let h = 0;
  for (const hill of map.hills) {
    const dx = x - hill.x;
    const dy = y - hill.y;
    const d = Math.hypot(dx, dy);
    if (d < hill.r) {
      const t = 1 - d / hill.r;
      // Smooth terraced mound
      const val = hill.height * (t * t * (3 - 2 * t));
      if (val > h) h = val;
    }
  }
  return h;
}

export function isWaterPoint(mapId, x, y) {
  if (mapId === 'sf') {
    // SF Bay hugs top-right & far north edge cleanly
    return (x > 890 && y < 380) || (x + (320 - y) > 1060 && y < 220) || y < 58;
  }
  if (mapId === 'nyc') {
    // East River vertical channel with 3 passable bridge bands
    if (x >= 476 && x <= 552) {
      const onBridge = MAPS.nyc.bridges.some(b => Math.abs(y - b.y) <= 28);
      return !onBridge;
    }
    return false;
  }
  if (mapId === 'stadium') {
    return x > 920 && y > 860;
  }
  if (mapId === 'pune') return puneIsWater(x, y);
  return false;
}

export function safeLandPoint(mapId, x, y) {
  let px = clampCoord(x);
  let py = clampCoord(y);
  if (mapId === 'pune') {
    const p = puneSafeLand(px, py);
    px = clampCoord(p.x);
    py = clampCoord(p.y);
  } else if (mapId === 'sf') {
    if (py < 84) py = 96;
    if (px > 860 && py < 360) px = 835;
  } else if (mapId === 'nyc') {
    if (px >= 460 && px <= 568) {
      px = px < 514 ? 445 : 582;
    }
  }
  return { x: px, y: py };
}

export function computeDirectionalEta(mapId, d, r, tick) {
  const dx = Math.abs(d.x - r.x);
  const dy = Math.abs(d.y - r.y);
  const manhattan = dx + dy;
  // Base travel speed: ~6.5ms per grid unit
  let baseMs = Math.round(manhattan * 6.5);
  let climbPenaltyMs = 0;

  if (mapId === 'sf' || mapId === 'stadium' || mapId === 'pune') {
    const hDriver = getElevationAt(mapId, d.x, d.y);
    const hRider = getElevationAt(mapId, r.x, r.y);
    const delta = hRider - hDriver;
    if (delta > 0.25) {
      // Climbing steep ridge costs 2.0x on elevation component
      climbPenaltyMs = Math.round(delta * 1650);
    } else if (delta < -0.25) {
      // Coasting downhill earns 0.80x boost
      baseMs = Math.round(baseMs * 0.82);
    }
  }

  if (mapId === 'nyc') {
    const crossRiver = (d.x < 480 && r.x > 550) || (d.x > 550 && r.x < 480);
    if (crossRiver) {
      // Route via nearest bridge + dynamic choke pulse
      let bestBridge = Infinity;
      const surgeWave = Math.sin(tick * 0.015) > 0.3 ? 1800 : 0;
      for (const b of MAPS.nyc.bridges) {
        const detour = (Math.abs(d.y - b.y) + Math.abs(r.y - b.y)) * 5.2 + b.basePenaltyMs + surgeWave;
        if (detour < bestBridge) bestBridge = detour;
      }
      climbPenaltyMs = Math.round(bestBridge);
    }
  }

  if (mapId === 'pune') climbPenaltyMs += puneCrossingPenaltyMs(d, r, tick);

  return {
    etaMs: Math.max(400, baseMs + climbPenaltyMs),
    climbPenaltyMs,
    isUphill: climbPenaltyMs >= 900,
    isDownhill: climbPenaltyMs === 0 && (getElevationAt(mapId, d.x, d.y) - getElevationAt(mapId, r.x, r.y) > 0.3)
  };
}

function makeNode(id, x, y, size, depth) {
  return {
    id,
    x,
    y,
    size,
    depth,
    isLeaf: true,
    children: null,
    driverIds: [],
    pingIds: [],
    scanCostMs: 20,
    status: 'normal' // 'normal' | 'overloaded' | 'empty_spillover'
  };
}

export function findLeafIdAt(nodes, x, y) {
  let id = '0';
  while (nodes[id] && !nodes[id].isLeaf) {
    const n = nodes[id];
    const half = n.size >> 1;
    const east = x >= n.x + half ? 1 : 0;
    const south = y >= n.y + half ? 2 : 0;
    const idx = south + east; // 0:NW, 1:NE, 2:SW, 3:SE
    id = `${id}.${idx}`;
  }
  return id;
}

export function getLeafList(nodes) {
  return Object.values(nodes)
    .filter(n => n.isLeaf)
    .sort((a, b) => a.id.localeCompare(b.id));
}

export function rebuildLeafIndices(state) {
  for (const n of Object.values(state.nodes)) {
    n.driverIds = [];
    n.pingIds = [];
  }
  const sortedDrivers = [...state.drivers].sort((a, b) => a.id - b.id);
  for (const d of sortedDrivers) {
    if (d.status !== 'idle') continue;
    const lid = findLeafIdAt(state.nodes, d.x, d.y);
    d.leafId = lid;
    state.nodes[lid].driverIds.push(d.id);
  }
  const sortedPings = [...state.pings].sort((a, b) => a.id - b.id);
  for (const p of sortedPings) {
    if (p.status !== 'waiting' && p.status !== 'batched') continue;
    const lid = findLeafIdAt(state.nodes, p.x, p.y);
    p.leafId = lid;
    state.nodes[lid].pingIds.push(p.id);
  }
  for (const n of Object.values(state.nodes)) {
    if (!n.isLeaf) continue;
    const count = n.driverIds.length;
    n.scanCostMs = 20 + 18 * count;
    if (count >= 7 && (n.pingIds.length > 0 || count >= 9)) {
      n.status = 'overloaded';
    } else if (count === 0 && n.pingIds.length > 0 && n.depth >= 1) {
      n.status = 'empty_spillover';
    } else {
      n.status = 'normal';
    }
  }
}

export function getNeighborLeafIds(nodes, leafId) {
  const leaf = nodes[leafId];
  if (!leaf) return [];
  const x0 = leaf.x;
  const y0 = leaf.y;
  const x1 = leaf.x + leaf.size;
  const y1 = leaf.y + leaf.size;
  const out = [];
  for (const other of Object.values(nodes)) {
    if (!other.isLeaf || other.id === leafId) continue;
    const ox0 = other.x;
    const oy0 = other.y;
    const ox1 = other.x + other.size;
    const oy1 = other.y + other.size;
    // Touching edge or corner (8-neighbor adjacency)
    const xTouch = ox0 <= x1 && ox1 >= x0;
    const yTouch = oy0 <= y1 && oy1 >= y0;
    if (xTouch && yTouch) out.push(other.id);
  }
  return out.sort((a, b) => a.localeCompare(b));
}

export function getEligibleMergeJunctions(state) {
  const result = [];
  for (const node of Object.values(state.nodes)) {
    if (node.isLeaf || !node.children) continue;
    const kids = node.children.map(cid => state.nodes[cid]);
    if (!kids.every(k => k && k.isLeaf)) continue;
    const totalDrivers = kids.reduce((acc, k) => acc + k.driverIds.length, 0);
    const hasSpillover = kids.some(k => k.status === 'empty_spillover' || (k.driverIds.length === 0 && k.pingIds.length > 0));
    const hasEmpty = kids.some(k => k.driverIds.length === 0);
    if (hasSpillover || (totalDrivers <= 4 && hasEmpty) || totalDrivers <= 3) {
      result.push({
        parentId: node.id,
        cx: node.x + (node.size >> 1),
        cy: node.y + (node.size >> 1),
        urgent: hasSpillover,
        totalDrivers
      });
    }
  }
  return result.sort((a, b) => a.parentId.localeCompare(b.parentId));
}

export function getAdjacentLeaf(state, currentLeafId, direction) {
  const current = state.nodes[currentLeafId];
  const leaves = getLeafList(state.nodes);
  if (!current || !leaves.length) return leaves[0]?.id || '0';
  const cx = current.x + current.size / 2;
  const cy = current.y + current.size / 2;
  let best = null;
  let bestScore = Infinity;
  for (const leaf of leaves) {
    if (leaf.id === currentLeafId) continue;
    const lx = leaf.x + leaf.size / 2;
    const ly = leaf.y + leaf.size / 2;
    const dx = lx - cx;
    const dy = ly - cy;
    let primary = 0;
    let perp = 0;
    if (direction === 'right') { primary = dx; perp = Math.abs(dy); }
    else if (direction === 'left') { primary = -dx; perp = Math.abs(dy); }
    else if (direction === 'down') { primary = dy; perp = Math.abs(dx); }
    else if (direction === 'up') { primary = -dy; perp = Math.abs(dx); }
    if (primary <= 4) continue;
    const score = primary + perp * 2.1;
    if (score < bestScore || (score === bestScore && leaf.id < best.id)) {
      bestScore = score;
      best = leaf;
    }
  }
  return best ? best.id : currentLeafId;
}

// Exact integer O(M^3) Kuhn-Munkres (Hungarian) algorithm for rectangular cost matrix [rows x cols]
export function solveHungarianMinCost(costMatrix) {
  const nRows = costMatrix.length;
  if (nRows === 0) return [];
  const nCols = costMatrix[0].length;
  if (nCols === 0) return new Array(nRows).fill(-1);

  const n = Math.max(nRows, nCols);
  // Pad to square matrix with INFEASIBLE_COST
  const a = Array.from({ length: n + 1 }, () => new Float64Array(n + 1));
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= n; j++) {
      a[i][j] = (i <= nRows && j <= nCols) ? costMatrix[i - 1][j - 1] : INFEASIBLE_COST;
    }
  }

  const u = new Float64Array(n + 1);
  const v = new Float64Array(n + 1);
  const p = new Int32Array(n + 1);
  const way = new Int32Array(n + 1);

  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    const minv = new Float64Array(n + 1).fill(Infinity);
    const used = new Uint8Array(n + 1);
    do {
      used[j0] = 1;
      const i0 = p[j0];
      let delta = Infinity;
      let j1 = 0;
      for (let j = 1; j <= n; j++) {
        if (used[j]) continue;
        const cur = a[i0][j] - u[i0] - v[j];
        if (cur < minv[j]) {
          minv[j] = cur;
          way[j] = j0;
        }
        if (minv[j] < delta) {
          delta = minv[j];
          j1 = j;
        }
      }
      for (let j = 0; j <= n; j++) {
        if (used[j]) {
          u[p[j]] += delta;
          v[j] -= delta;
        } else {
          minv[j] -= delta;
        }
      }
      j0 = j1;
    } while (p[j0] !== 0);

    do {
      const j1 = way[j0];
      p[j0] = p[j1];
      j0 = j1;
    } while (j0 !== 0);
  }

  const assignment = new Array(nRows).fill(-1);
  for (let j = 1; j <= n; j++) {
    if (p[j] >= 1 && p[j] <= nRows && j <= nCols) {
      if (costMatrix[p[j] - 1][j - 1] < INFEASIBLE_COST) {
        assignment[p[j] - 1] = j - 1;
      }
    }
  }
  return assignment;
}

export function createInitialState(seed = 104729, config = {}) {
  const mapId = MAPS[config.mapId] ? config.mapId : 'sf';
  const map = MAPS[mapId];
  const maxDepth = Number.isInteger(config.maxDepth) ? Math.min(4, Math.max(2, config.maxDepth)) : 3;
  const endless = Boolean(config.endless);

  const state = {
    schemaVersion: 1,
    mapId,
    seed: (seed >>> 0) || 104729,
    rngState: (seed >>> 0) || 104729,
    maxDepth,
    endless,
    tick: 0,
    elapsedMs: 0,
    shiftDurationMs: SHIFT_DURATION_MS,
    shiftComplete: false,
    nodes: { '0': makeNode('0', 0, 0, GRID_SIZE, 0) },
    drivers: [],
    pings: [],
    activeMatches: [], // Recent visual beams (mint laser / golden batch)
    nextDriverId: 1,
    nextPingId: 1,
    batch: {
      mode: 'IDLE', // 'IDLE' | 'HOLDING' | 'COOLDOWN'
      holdElapsedMs: 0,
      cooldownMs: 0,
      lastTickBeat: 0
    },
    fog: {
      x: 160,
      y: 320,
      radius: 220,
      targetZoneIdx: 0
    },
    dials: {
      happiness: 96,
      scanSpeed: 88,
      fairness: 92
    },
    stats: {
      served: 0,
      missed: 0,
      slices: 0,
      merges: 0,
      batchSweeps: 0,
      batchMatches: 0,
      combo: 0,
      peakCombo: 0,
      totalEtaMs: 0,
      etaSavedMs: 0,
      climbSavedCount: 0,
      overloadedTicks: 0,
      spilloverTicks: 0
    },
    coach: {
      hasSliced: false,
      hasMerged: false,
      hasBatched: false
    },
    commandLog: [],
    events: []
  };

  // Spawn initial drivers deterministically across map clusters
  for (const cluster of map.driverClusters) {
    for (let i = 0; i < cluster.count; i++) {
      const rx = cluster.x + randRange(state, -cluster.spread, cluster.spread);
      const ry = cluster.y + randRange(state, -cluster.spread, cluster.spread);
      const pt = safeLandPoint(mapId, rx, ry);
      state.drivers.push({
        id: state.nextDriverId++,
        x: pt.x,
        y: pt.y,
        startX: pt.x,
        startY: pt.y,
        targetX: pt.x,
        targetY: pt.y,
        heading: randRange(state, 0, Math.PI * 2),
        status: 'idle', // 'idle' | 'enroute'
        tripElapsedMs: 0,
        tripDurationMs: 0,
        idleElapsedMs: 0,
        assignedPingId: null,
        matchStyle: 'laser', // 'laser' | 'batch'
        leafId: '0'
      });
    }
  }

  // Opening guaranteed Spiderweb-to-Laser beat: 4 riders immediately waiting near the primary cluster!
  const openingZone = map.zones[0];
  for (let i = 0; i < 4; i++) {
    spawnPingAtZone(state, openingZone, 17000 + i * 1200);
  }

  rebuildLeafIndices(state);
  return state;
}

function spawnPingAtZone(state, zone, patienceMs = 15500) {
  const rx = zone.x + randRange(state, -zone.r * 0.72, zone.r * 0.72);
  const ry = zone.y + randRange(state, -zone.r * 0.72, zone.r * 0.72);
  const pt = safeLandPoint(state.mapId, rx, ry);
  const shapes = ['circle', 'diamond', 'triangle'];
  const ping = {
    id: state.nextPingId++,
    x: pt.x,
    y: pt.y,
    zoneId: zone.id,
    shape: shapes[state.nextPingId % shapes.length],
    status: 'waiting', // 'waiting' | 'batched' | 'matched' | 'cancelled'
    waitElapsedMs: 0,
    patienceMs,
    scanAccumMs: 0,
    spilloverRetryMs: 0,
    spilloverChecked: 0,
    leafId: '0'
  };
  state.pings.push(ping);
  return ping;
}

function executeBatchRelease(state) {
  const bufferedPings = state.pings.filter(p => p.status === 'batched' || p.status === 'waiting');
  const idleDrivers = state.drivers.filter(d => d.status === 'idle');

  if (bufferedPings.length === 0 || idleDrivers.length === 0) {
    for (const p of bufferedPings) p.status = 'waiting';
    state.batch.mode = 'COOLDOWN';
    state.batch.holdElapsedMs = 0;
    state.batch.cooldownMs = BATCH_COOLDOWN_MS;
    return;
  }

  // FIX-009-SIM: deterministic oldest-first truncation at M <= 32
  const selectedPings = [...bufferedPings]
    .sort((a, b) => (b.waitElapsedMs - a.waitElapsedMs) || (a.id - b.id))
    .slice(0, MAX_HUNGARIAN_M);
  const selectedDrivers = [...idleDrivers]
    .sort((a, b) => (b.idleElapsedMs - a.idleElapsedMs) || (a.id - b.id))
    .slice(0, MAX_HUNGARIAN_M);

  // Build Quadtree-coupled cost matrix (FIX-009-SIM)
  const costMatrix = [];
  const metaMatrix = [];
  let scanPenaltyTotal = 0;

  for (let i = 0; i < selectedPings.length; i++) {
    const ping = selectedPings[i];
    const leaf = state.nodes[ping.leafId];
    const allowedLeaves = new Set([ping.leafId]);
    let usedSpillover = false;
    if (leaf && leaf.driverIds.length === 0) {
      usedSpillover = true;
      for (const nid of getNeighborLeafIds(state.nodes, ping.leafId)) {
        allowedLeaves.add(nid);
      }
      // If still totally empty, include root fallback at heavy penalty so batch still resolves gracefully
      if (!selectedDrivers.some(d => allowedLeaves.has(d.leafId))) {
        for (const l of getLeafList(state.nodes)) allowedLeaves.add(l.id);
      }
    }
    if (leaf) scanPenaltyTotal += leaf.scanCostMs;

    const row = [];
    const mRow = [];
    for (let j = 0; j < selectedDrivers.length; j++) {
      const drv = selectedDrivers[j];
      if (!allowedLeaves.has(drv.leafId)) {
        row.push(INFEASIBLE_COST);
        mRow.push(null);
      } else {
        const eta = computeDirectionalEta(state.mapId, drv, ping, state.tick);
        const spillPen = (usedSpillover && drv.leafId !== ping.leafId) ? 260 : 0;
        const cost = eta.etaMs + Math.round(0.45 * eta.climbPenaltyMs) + spillPen - Math.round(0.2 * ping.waitElapsedMs);
        row.push(Math.max(100, cost));
        mRow.push(eta);
      }
    }
    costMatrix.push(row);
    metaMatrix.push(mRow);
  }

  // Compare against naive greedy FIFO on the exact same batch to measure real ETA saved!
  const greedyUsed = new Set();
  let greedyTotalEta = 0;
  for (let i = 0; i < selectedPings.length; i++) {
    let bestJ = -1;
    let bestEta = Infinity;
    for (let j = 0; j < selectedDrivers.length; j++) {
      if (greedyUsed.has(j) || !metaMatrix[i][j]) continue;
      if (metaMatrix[i][j].etaMs < bestEta) {
        bestEta = metaMatrix[i][j].etaMs;
        bestJ = j;
      }
    }
    if (bestJ !== -1) {
      greedyUsed.add(bestJ);
      greedyTotalEta += bestEta;
    }
  }

  const assignment = solveHungarianMinCost(costMatrix);
  let matchedCount = 0;
  let batchTotalEta = 0;
  let downhillCount = 0;

  for (let i = 0; i < selectedPings.length; i++) {
    const j = assignment[i];
    const ping = selectedPings[i];
    if (j === -1) {
      ping.status = 'waiting';
      continue;
    }
    const drv = selectedDrivers[j];
    const eta = metaMatrix[i][j];
    assignDriverToPing(state, drv, ping, eta, 'batch');
    matchedCount++;
    batchTotalEta += eta.etaMs;
    if (eta.isDownhill || !eta.isUphill) downhillCount++;
  }

  // Overflow pings remain intact in queue
  for (const p of state.pings) {
    if (p.status === 'batched') p.status = 'waiting';
  }

  // Charge leaf scan surcharge against Scan Speed dial if grid was left unsplit
  if (scanPenaltyTotal > 1800) {
    state.dials.scanSpeed = Math.max(15, state.dials.scanSpeed - 6);
  }

  const savedMs = Math.max(0, greedyTotalEta - batchTotalEta);
  if (matchedCount > 0) {
    state.stats.batchSweeps++;
    state.stats.batchMatches += matchedCount;
    state.stats.etaSavedMs += savedMs;
    state.stats.climbSavedCount += downhillCount;
    state.stats.combo = Math.min(8, state.stats.combo + Math.min(3, matchedCount));
    if (state.stats.combo > state.stats.peakCombo) state.stats.peakCombo = state.stats.combo;
    state.dials.fairness = Math.min(100, state.dials.fairness + Math.min(12, matchedCount * 3));
    state.dials.happiness = Math.min(100, state.dials.happiness + Math.min(8, matchedCount * 2));
    state.coach.hasBatched = true;
    state.events.push({
      type: 'batch_chord',
      tick: state.tick,
      count: matchedCount,
      savedMs,
      combo: state.stats.combo
    });
  }

  state.batch.mode = 'COOLDOWN';
  state.batch.holdElapsedMs = 0;
  state.batch.cooldownMs = BATCH_COOLDOWN_MS;
  rebuildLeafIndices(state);
}

function assignDriverToPing(state, driver, ping, eta, style) {
  ping.status = 'matched';
  driver.status = 'enroute';
  driver.assignedPingId = ping.id;
  driver.startX = driver.x;
  driver.startY = driver.y;
  driver.targetX = ping.x;
  driver.targetY = ping.y;
  driver.tripElapsedMs = 0;
  // Crisp playful travel speed (~1.8s - 4.2s)
  driver.tripDurationMs = Math.min(4400, Math.max(1500, Math.round(eta.etaMs * 0.7)));
  driver.heading = Math.atan2(ping.y - driver.y, ping.x - driver.x);
  driver.idleElapsedMs = 0;
  driver.matchStyle = style;

  state.stats.served++;
  state.stats.totalEtaMs += eta.etaMs;
  if (style === 'laser') {
    state.stats.combo = Math.min(8, state.stats.combo + 1);
    if (state.stats.combo > state.stats.peakCombo) state.stats.peakCombo = state.stats.combo;
    state.dials.happiness = Math.min(100, state.dials.happiness + 1.8);
    if (eta.isUphill) {
      state.dials.fairness = Math.max(10, state.dials.fairness - 2.6);
    } else {
      state.dials.fairness = Math.min(100, state.dials.fairness + 1.2);
    }
  }

  state.activeMatches.push({
    id: `${state.tick}-${driver.id}-${ping.id}`,
    x1: driver.x,
    y1: driver.y,
    x2: ping.x,
    y2: ping.y,
    style, // 'laser' | 'batch'
    isUphill: eta.isUphill,
    isDownhill: eta.isDownhill,
    ttlMs: style === 'batch' ? 1400 : 850,
    maxTtlMs: style === 'batch' ? 1400 : 850
  });

  state.events.push({
    type: style === 'batch' ? 'batch_match' : 'laser_match',
    tick: state.tick,
    x: ping.x,
    y: ping.y,
    combo: state.stats.combo,
    etaMs: eta.etaMs
  });
}

export function applyCommand(state, cmd) {
  if (!cmd || !cmd.type) return false;
  const recorded = { tick: state.tick, ...cmd };

  if (cmd.type === 'SPLIT_CELL') {
    const node = state.nodes[cmd.cellId];
    if (!node || !node.isLeaf || node.depth >= state.maxDepth) return false;
    const half = node.size >> 1;
    const kids = [
      `${node.id}.0`,
      `${node.id}.1`,
      `${node.id}.2`,
      `${node.id}.3`
    ];
    state.nodes[kids[0]] = makeNode(kids[0], node.x, node.y, half, node.depth + 1);
    state.nodes[kids[1]] = makeNode(kids[1], node.x + half, node.y, half, node.depth + 1);
    state.nodes[kids[2]] = makeNode(kids[2], node.x, node.y + half, half, node.depth + 1);
    state.nodes[kids[3]] = makeNode(kids[3], node.x + half, node.y + half, half, node.depth + 1);
    node.isLeaf = false;
    node.children = kids;
    state.stats.slices++;
    state.coach.hasSliced = true;
    state.dials.scanSpeed = Math.min(100, state.dials.scanSpeed + 6);
    state.commandLog.push(recorded);
    rebuildLeafIndices(state);
    state.events.push({ type: 'slice', tick: state.tick, cellId: node.id, x: node.x + half, y: node.y + half });
    return true;
  }

  if (cmd.type === 'MERGE_PARENT') {
    const parent = state.nodes[cmd.parentId];
    if (!parent || parent.isLeaf || !parent.children) return false;
    const kids = parent.children.map(cid => state.nodes[cid]);
    if (!kids.every(k => k && k.isLeaf)) return false;
    for (const cid of parent.children) delete state.nodes[cid];
    parent.isLeaf = true;
    parent.children = null;
    state.stats.merges++;
    state.coach.hasMerged = true;
    state.dials.happiness = Math.min(100, state.dials.happiness + 4);
    state.commandLog.push(recorded);
    rebuildLeafIndices(state);
    state.events.push({
      type: 'merge',
      tick: state.tick,
      parentId: parent.id,
      x: parent.x + (parent.size >> 1),
      y: parent.y + (parent.size >> 1)
    });
    return true;
  }

  if (cmd.type === 'BATCH_HOLD_START') {
    if (state.batch.mode !== 'IDLE') return false;
    state.batch.mode = 'HOLDING';
    state.batch.holdElapsedMs = 0;
    state.batch.lastTickBeat = 0;
    for (const p of state.pings) {
      if (p.status === 'waiting') p.status = 'batched';
    }
    state.commandLog.push(recorded);
    state.events.push({ type: 'batch_start', tick: state.tick });
    return true;
  }

  if (cmd.type === 'BATCH_HOLD_RELEASE') {
    if (state.batch.mode !== 'HOLDING') return false;
    state.commandLog.push(recorded);
    if (state.batch.holdElapsedMs < BATCH_MIN_RELEASE_MS) {
      // Safe early cancel (<0.9s)
      for (const p of state.pings) {
        if (p.status === 'batched') p.status = 'waiting';
      }
      state.batch.mode = 'IDLE';
      state.batch.holdElapsedMs = 0;
      state.events.push({ type: 'batch_cancel', tick: state.tick });
      return true;
    }
    executeBatchRelease(state);
    return true;
  }

  if (cmd.type === 'BATCH_HOLD_CANCEL') {
    if (state.batch.mode !== 'HOLDING') return false;
    for (const p of state.pings) {
      if (p.status === 'batched') p.status = 'waiting';
    }
    state.batch.mode = 'IDLE';
    state.batch.holdElapsedMs = 0;
    state.commandLog.push(recorded);
    state.events.push({ type: 'batch_cancel', tick: state.tick });
    return true;
  }

  return false;
}

function scheduleWaveSpawns(state) {
  const map = MAPS[state.mapId];
  const sec = state.elapsedMs / 1000;

  // Move coastal fog / surge focus smoothly across zones every ~35s
  const fogCycle = Math.floor(sec / 34) % map.zones.length;
  const targetZone = map.zones[fogCycle];
  state.fog.targetZoneIdx = fogCycle;
  state.fog.x += (targetZone.x - state.fog.x) * 0.015;
  state.fog.y += (targetZone.y - state.fog.y) * 0.015;

  // Scripted iconic beats for effortless learning + organic seeded surges
  if (state.tick === 100) {
    // 5s: Reinforce opening Pier 3 / Waterfront surge so spiderweb is crystal clear
    spawnPingAtZone(state, map.zones[0], 17000);
    spawnPingAtZone(state, map.zones[0], 17500);
  }
  if (state.tick === 620) {
    // 31s: Quiet hillside / opposite shore lone rider -> invites first Merge!
    spawnPingAtZone(state, map.zones[3] || map.zones[1], 18500);
  }
  if (state.tick === 1060) {
    // 53s: Steep hill / bridge cluster -> invites first golden 2s Batch Sweep!
    const z = map.zones[2] || map.zones[1];
    for (let i = 0; i < 4; i++) spawnPingAtZone(state, z, 18000);
  }

  // Steady rhythmic arrivals scaled gently with elapsed time
  const activeWaiting = state.pings.filter(p => p.status === 'waiting' || p.status === 'batched').length;
  const intervalTicks = sec < 40 ? 44 : sec < 110 ? 34 : 26;
  if (state.tick > 40 && state.tick % intervalTicks === 0 && activeWaiting < 18) {
    // 65% chance inside current fog surge zone, 35% anywhere else
    const r = randFloat(state);
    const zone = r < 0.65
      ? targetZone
      : map.zones[Math.floor(randFloat(state) * map.zones.length)];
    spawnPingAtZone(state, zone, 16500);
    // Occasional twin burst after minute 1 for juicy batch combos
    if (sec > 60 && randFloat(state) < 0.42 && activeWaiting < 16) {
      spawnPingAtZone(state, zone, 17000);
    }
  }
}

export function step(state, dtMs = TICK_MS) {
  state.events = [];
  if (state.shiftComplete && !state.endless) return state;

  const steps = Math.max(1, Math.round(dtMs / TICK_MS));
  for (let s = 0; s < steps; s++) {
    state.tick++;
    state.elapsedMs += TICK_MS;

    // 1. Update Batch Sweep timer & 120 BPM half-second beats
    if (state.batch.mode === 'HOLDING') {
      state.batch.holdElapsedMs += TICK_MS;
      const beat = Math.floor(state.batch.holdElapsedMs / 500);
      if (beat > state.batch.lastTickBeat && beat <= 3) {
        state.batch.lastTickBeat = beat;
        state.events.push({ type: 'batch_tick', tick: state.tick, beat });
      }
      if (state.batch.holdElapsedMs >= BATCH_MAX_HOLD_MS) {
        executeBatchRelease(state);
      }
    } else if (state.batch.mode === 'COOLDOWN') {
      state.batch.cooldownMs = Math.max(0, state.batch.cooldownMs - TICK_MS);
      if (state.batch.cooldownMs === 0) state.batch.mode = 'IDLE';
    }

    // 2. Advance drivers (enroute travel + gentle idle cruising inside land bounds)
    for (const d of state.drivers) {
      if (d.status === 'enroute') {
        d.tripElapsedMs += TICK_MS;
        const t = Math.min(1, d.tripElapsedMs / Math.max(1, d.tripDurationMs));
        // Smooth ease-in-out movement
        const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
        d.x = d.startX + (d.targetX - d.startX) * ease;
        d.y = d.startY + (d.targetY - d.startY) * ease;
        if (t >= 1) {
          d.status = 'idle';
          d.assignedPingId = null;
          d.tripElapsedMs = 0;
        }
      } else {
        d.idleElapsedMs += TICK_MS;
        // Subtle calm roaming so cars feel alive on the city map
        if ((state.tick + d.id * 17) % 80 === 0) {
          d.heading += randRange(state, -0.9, 0.9);
        }
        const nx = d.x + Math.cos(d.heading) * 0.65;
        const ny = d.y + Math.sin(d.heading) * 0.65;
        if (nx > 44 && nx < GRID_SIZE - 44 && ny > 88 && ny < GRID_SIZE - 44 && !isWaterPoint(state.mapId, nx, ny)) {
          d.x = nx;
          d.y = ny;
        } else {
          d.heading += Math.PI * 0.75;
        }
      }
    }

    // 3. Spawn waves & refresh Quadtree cell membership
    scheduleWaveSpawns(state);
    rebuildLeafIndices(state);

    // 4. Advance ping patience & greedy single-cell matching when not holding Batch
    const leaves = getLeafList(state.nodes);
    let anyOverloaded = false;
    let anySpillover = false;

    for (const l of leaves) {
      if (l.status === 'overloaded') anyOverloaded = true;
      if (l.status === 'empty_spillover') anySpillover = true;
    }
    if (anyOverloaded) {
      state.stats.overloadedTicks++;
      state.dials.scanSpeed = Math.max(12, state.dials.scanSpeed - 0.14);
    } else {
      state.dials.scanSpeed = Math.min(100, state.dials.scanSpeed + 0.08);
    }
    if (anySpillover) {
      state.stats.spilloverTicks++;
    }

    const driverById = new Map(state.drivers.map(d => [d.id, d]));

    for (const p of state.pings) {
      if (p.status !== 'waiting' && p.status !== 'batched') continue;
      const leaf = state.nodes[p.leafId];
      const drainMult = (leaf && leaf.status === 'empty_spillover') ? 1.35 : 1.0;
      p.waitElapsedMs += TICK_MS * drainMult;

      if (p.waitElapsedMs >= p.patienceMs) {
        p.status = 'cancelled';
        state.stats.missed++;
        state.stats.combo = 0;
        state.dials.happiness = Math.max(0, state.dials.happiness - 7);
        state.events.push({ type: 'walkaway', tick: state.tick, x: p.x, y: p.y });
        continue;
      }

      // While Batch Sweep is holding, buffer pings cleanly (no greedy stealing!)
      if (state.batch.mode === 'HOLDING') {
        p.status = 'batched';
        continue;
      }

      // Scan cost accumulation: overloaded cells take noticeably longer to resolve!
      if (!leaf) continue;
      const cellBudgetPerTick = 180;
      if (leaf.driverIds.length > 0) {
        // Big unsplit cells slow down nonlinearly so Spiderweb lag is unmistakable!
        const effectiveScanMs = leaf.driverIds.length >= 7
          ? leaf.scanCostMs * 9.5
          : leaf.scanCostMs * 1.4;
        p.scanAccumMs += cellBudgetPerTick;
        if (p.scanAccumMs >= effectiveScanMs) {
          // Match nearest idle driver inside this leaf
          let bestDriver = null;
          let bestEta = null;
          for (const did of leaf.driverIds) {
            const drv = driverById.get(did);
            if (!drv || drv.status !== 'idle') continue;
            const eta = computeDirectionalEta(state.mapId, drv, p, state.tick);
            if (!bestEta || eta.etaMs < bestEta.etaMs || (eta.etaMs === bestEta.etaMs && drv.id < bestDriver.id)) {
              bestDriver = drv;
              bestEta = eta;
            }
          }
          if (bestDriver) {
            assignDriverToPing(state, bestDriver, p, bestEta, 'laser');
          }
        }
      } else {
        // Empty leaf -> 8-neighbor spillover retry delay
        p.spilloverRetryMs += TICK_MS;
        const neighbors = getNeighborLeafIds(state.nodes, leaf.id);
        p.spilloverChecked = neighbors.length;
        const spilloverDelayMs = 1400 + neighbors.length * 160;
        if (p.spilloverRetryMs >= spilloverDelayMs) {
          let bestDriver = null;
          let bestEta = null;
          for (const nid of neighbors) {
            const nl = state.nodes[nid];
            for (const did of nl.driverIds) {
              const drv = driverById.get(did);
              if (!drv || drv.status !== 'idle') continue;
              const eta = computeDirectionalEta(state.mapId, drv, p, state.tick);
              if (!bestEta || eta.etaMs < bestEta.etaMs) {
                bestDriver = drv;
                bestEta = eta;
              }
            }
          }
          if (bestDriver) {
            assignDriverToPing(state, bestDriver, p, bestEta, 'laser');
          } else {
            p.spilloverRetryMs = 400; // Keep pulsing hollow sonar ring until merged or driver arrives
          }
        }
      }
    }

    // 5. Decay visual match beams & prune old resolved pings cleanly
    for (const m of state.activeMatches) m.ttlMs -= TICK_MS;
    state.activeMatches = state.activeMatches.filter(m => m.ttlMs > 0);
    if (state.pings.length > 60) {
      state.pings = state.pings.filter(p => p.status === 'waiting' || p.status === 'batched');
    }

    // 6. Check Shift Completion (3:00 main shift)
    if (!state.endless && !state.shiftComplete && state.elapsedMs >= state.shiftDurationMs) {
      state.shiftComplete = true;
      state.events.push({ type: 'shift_complete', tick: state.tick, grade: computeShiftGrade(state) });
      break;
    }
  }

  return state;
}

export function computeShiftGrade(state) {
  const avgDial = (state.dials.happiness + state.dials.scanSpeed + state.dials.fairness) / 3;
  const missPenalty = state.stats.missed * 3.5;
  const score = Math.round(Math.max(0, Math.min(100, avgDial - missPenalty + Math.min(10, state.stats.batchSweeps * 2))));
  const letter = score >= 88 ? 'S' : score >= 76 ? 'A' : score >= 62 ? 'B' : 'C';
  return { score, letter };
}

export function replayCommandLog(seed, commands, config = {}) {
  const state = createInitialState(seed, config);
  const byTick = new Map();
  for (const cmd of (commands || [])) {
    const t = cmd.tick || 0;
    if (!byTick.has(t)) byTick.set(t, []);
    byTick.get(t).push(cmd);
  }
  const maxTick = Math.max(
    config.targetTicks || 0,
    ...(commands || []).map(c => c.tick || 0)
  );
  for (let t = 0; t <= maxTick; t++) {
    const list = byTick.get(t);
    if (list) {
      for (const cmd of list) applyCommand(state, cmd);
    }
    if (t < maxTick) step(state, TICK_MS);
  }
  return state;
}
