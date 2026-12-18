// FOGSPLIT — Ever-Improving City Prompt Mutation Engine
// Pure, dependency-free ES module (works identically in browser & Node.js tests).
import { GRID_SIZE, WORLD_SPAN, lonLatToWorld } from './pune/geo.js';
import { PUNE_SIM_DATA } from './pune/sim-data.js';

export const CITY_UPGRADE_FEE_TOKENS = 8.0;

export const CITY_PROMPT_PRESETS = Object.freeze([
  Object.freeze({
    id: 'succession-gold',
    label: '✨ Succession Golden Hour',
    prompt: 'Transform into Succession golden hour sunset with an extra executive helicopter, rooftop glass supertall, and harbor yachts'
  }),
  Object.freeze({
    id: 'cyberpunk-rain',
    label: '🌧️ Cyberpunk Neon Rain',
    prompt: 'Cyberpunk neon rainstorm with glowing holographic arches, wet reflective streets, and an orbiting neon sky blimp'
  }),
  Object.freeze({
    id: 'lush-waterfront',
    label: '🌳 Lush Parks & Cafés',
    prompt: 'Add lush waterfront park groves, cozy sidewalk jazz cafes, and a glowing harbor Ferris wheel'
  }),
  Object.freeze({
    id: 'dawn-mist',
    label: '🌅 Crisp Dawn & Steam',
    prompt: 'Shift to crisp rose-gold morning dawn with extra subway/harbor yachts and bright glass towers'
  }),
  Object.freeze({
    id: 'monsoon-drama',
    label: '⛈️ Monsoon Storm Drama',
    prompt: 'Trigger dramatic monsoon rainstorm with dark emerald sky, extra waterfront cafes, and an orbiting chopper'
  })
]);

const CHRONICLE_LIMIT = 20;
const MIN_SPAWN_SPACING = 1.4;

const ATMOSPHERE_LABELS = Object.freeze({
  'golden-hour': 'Golden Hour',
  'cyberpunk-neon': 'Cyberpunk Neon',
  'midnight-rain': 'Midnight Rain',
  'crisp-dawn': 'Crisp Dawn',
  'monsoon-storm': 'Monsoon Storm',
  'twilight-dusk': 'Twilight Dusk'
});

const ATMOSPHERE_PALETTE = Object.freeze({
  'golden-hour': Object.freeze({ style: 'glass-gold', primary: '#f5b942', accent: '#fb923c' }),
  'cyberpunk-neon': Object.freeze({ style: 'cyber-neon', primary: '#00f5d4', accent: '#ff2e93' }),
  'midnight-rain': Object.freeze({ style: 'noir-glass', primary: '#38bdf8', accent: '#818cf8' }),
  'crisp-dawn': Object.freeze({ style: 'rose-dawn', primary: '#fda4af', accent: '#fde047' }),
  'monsoon-storm': Object.freeze({ style: 'emerald-monsoon', primary: '#10b981', accent: '#22d3ee' }),
  'twilight-dusk': Object.freeze({ style: 'twilight-modern', primary: '#a78bfa', accent: '#38bdf8' })
});

const KIND_DEFAULTS = Object.freeze({
  supertall: Object.freeze({
    style: 'glass-spire',
    color: '#60a5fa',
    baseScale: 1.08,
    labels: {
      nyc: ['Midtown Glass Supertall', 'Hudson Sky Spire', 'DUMBO Tech Monolith', 'Financial Crown Tower'],
      sf: ['Transbay Glass Supertall', 'SoMa Sky Spire', 'Nob Hill Apex Tower', 'Embarcadero Crystal Tower'],
      stadium: ['Arena Transit Supertall', 'North Ridge Spire', 'Harbor View Tower', 'Skyline Concourse Tower'],
      pune: ['Magarpatta Glass Supertall', 'Baner Sky Spire', 'Balewadi High Street Tower', 'Yerawada Commerzone Crown']
    },
    trustDelta: 0.01,
    demandPulse: 0.14
  }),
  park: Object.freeze({
    style: 'botanical-grove',
    color: '#34d399',
    baseScale: 1.05,
    labels: {
      nyc: ['Waterfront Park Grove', 'Brooklyn Esplanade Garden', 'Midtown Pocket Canopy', 'East River Botanical Park'],
      sf: ['Embarcadero Redwood Grove', 'Mission Botanical Commons', 'Bayfront Terraced Park', 'Hilltop Cypress Garden'],
      stadium: ['Perimeter Pine Grove', 'Civic Canopy Park', 'Harbor Promenade Lawn', 'Arena Botanical Plaza'],
      pune: ['Vetal Tekdi Neem Grove', 'Mula Riverside Garden', 'Pashan Lake Woodland', 'Koregaon Park Banyan Commons']
    },
    trustDelta: 0.04,
    demandPulse: 0.06
  }),
  'cafe-district': Object.freeze({
    style: 'jazz-warm',
    color: '#fb923c',
    baseScale: 1.0,
    labels: {
      nyc: ['Sidewalk Jazz Café Row', 'DUMBO Roastery Terrace', 'SoHo Espresso Promenade', 'Waterfront Bistro Strip'],
      sf: ['Mission Sidewalk Cafés', 'North Beach Jazz Bistros', 'Ferry Plaza Coffee Row', 'Bayview Patio District'],
      stadium: ['Concourse Night Market', 'Harbor Sidewalk Cafés', 'East Rail Bistro Strip', 'Fans Jazz Promenade'],
      pune: ['FC Road Chai Row', 'Koregaon Park Café Lane', 'Baner Roastery Strip', 'Peth Misal & Chai Corner']
    },
    trustDelta: 0.03,
    demandPulse: 0.1
  }),
  'ferris-wheel': Object.freeze({
    style: 'illuminated-wheel',
    color: '#f472b6',
    baseScale: 1.12,
    labels: {
      nyc: ['Harbor Ferris Wheel', 'DUMBO Observation Wheel', 'East River Sky Wheel'],
      sf: ['Embarcadero Sky Wheel', 'Pier 3 Harbor Wheel', 'Bayfront Ferris Wheel'],
      stadium: ['Harbor Cove Ferris Wheel', 'Arena Horizon Wheel'],
      pune: ['Mutha Riverfront Wheel', 'Sangam Sky Wheel', 'Mula Bund Observation Wheel']
    },
    trustDelta: 0.02,
    demandPulse: 0.16
  }),
  blimp: Object.freeze({
    style: 'neon-dirigible',
    color: '#00f5d4',
    baseScale: 1.05,
    labels: {
      nyc: ['Orbiting Neon Sky Blimp', 'Midtown Holo Airship', 'East River Beacon Blimp'],
      sf: ['Bayfront Neon Sky Blimp', 'Fogline Holo Airship', 'Transbay Beacon Blimp'],
      stadium: ['Arena Broadcast Blimp', 'Orbiting Holo Airship'],
      pune: ['Sahyadri Neon Sky Blimp', 'Deccan Holo Airship', 'Mula–Mutha Beacon Blimp']
    },
    trustDelta: 0.0,
    demandPulse: 0.18
  }),
  chopper: Object.freeze({
    style: 'executive-rotor',
    color: '#f5b942',
    baseScale: 1.0,
    labels: {
      nyc: ['Executive Helipad Chopper', 'Wall St. Orbiting Chopper', 'Midtown Air-Taxi Rotor'],
      sf: ['Executive Bay Chopper', 'Financial District Heli', 'Transbay Air-Taxi Rotor'],
      stadium: ['VIP Dispatch Chopper', 'Arena Orbiting Chopper'],
      pune: ['Hinjewadi Executive Chopper', 'Yerawada Orbiting Chopper', 'Deccan Air-Taxi Rotor']
    },
    trustDelta: -0.01,
    demandPulse: 0.15
  }),
  yacht: Object.freeze({
    style: 'harbor-cruiser',
    color: '#e2e8f0',
    baseScale: 1.0,
    labels: {
      nyc: ['East River Harbor Yacht', 'Midtown Slip Cruiser', 'DUMBO Marina Yacht', 'Sunset Ferry Yacht'],
      sf: ['SF Bay Harbor Yacht', 'Pier 3 Catamaran Yacht', 'Embarcadero Cruiser', 'Golden Gate Regatta Yacht'],
      stadium: ['Harbor Cove Yacht', 'Dockside VIP Cruiser'],
      pune: ['Mutha River Barge', 'Sangam Ferry Cruiser', 'Mula Riverfront Boat']
    },
    trustDelta: 0.01,
    demandPulse: 0.11
  }),
  'neon-arch': Object.freeze({
    style: 'hologram-arch',
    color: '#ff2e93',
    baseScale: 1.06,
    labels: {
      nyc: ['Holographic Neon Arch', 'Cyber Bridge Portal', 'Midtown Laser Gateway', 'DUMBO Holo Billboard Arch'],
      sf: ['SoMa Holographic Arch', 'Embarcadero Neon Portal', 'Cyber Fog Gateway', 'Mission Light Arch'],
      stadium: ['Arena Hologram Arch', 'Concourse Neon Portal'],
      pune: ['Deccan Holographic Arch', 'Metro Neon Portal', 'Peth Light Gateway', 'Baner Holo Billboard Arch']
    },
    trustDelta: 0.0,
    demandPulse: 0.2
  })
});

// Pune slots are real places (lon/lat → world) so spawned scenery lands on dry ground; river/bank slots are sampled from
// the baked river centre lines when present (the fallback anchors are the Sangam confluence and the Mula/Mutha banks).
const PUNE_LAND_ANCHORS = Object.freeze([
  [73.8075, 18.5580], [73.7868, 18.5590], [73.7743, 18.5707], [73.8077, 18.5074],
  [73.8938, 18.5362], [73.9143, 18.5679], [73.9030, 18.5463], [73.8780, 18.5560],
  [73.8780, 18.5150], [73.8636, 18.5018], [73.8409, 18.5167], [73.7900, 18.5410],
  [73.9260, 18.5089], [73.7600, 18.5975], [73.8000, 18.6000], [73.7790, 18.5130],
  [73.8300, 18.5330], [73.7700, 18.5440]
]);
const PUNE_RIVER_FALLBACK = Object.freeze([[73.8590, 18.5300], [73.8830, 18.5390], [73.8570, 18.5200], [73.8110, 18.5640]]);

function buildPuneSlots() {
  const toWorld = ([lon, lat]) => lonLatToWorld(lon, lat);
  const round = p => ({ x: Number(p.x.toFixed(2)), z: Number(p.z.toFixed(2)) });
  const land = PUNE_LAND_ANCHORS.map(a => round(toWorld(a)));
  const water = [];
  const shore = [];
  for (const river of PUNE_SIM_DATA.rivers) {
    const pts = river.pts;
    const step = Math.max(2, Math.floor(pts.length / 6));
    for (let i = step; i + 1 < pts.length; i += step) {
      const wx = (pts[i][0] / GRID_SIZE - 0.5) * WORLD_SPAN;
      const wz = (pts[i][1] / GRID_SIZE - 0.5) * WORLD_SPAN;
      const dx = pts[i + 1][0] - pts[i - 1][0];
      const dy = pts[i + 1][1] - pts[i - 1][1];
      const len = Math.hypot(dx, dy) || 1;
      water.push(round({ x: wx, z: wz }));
      shore.push(round({ x: wx - (dy / len) * 0.12, z: wz + (dx / len) * 0.12 }));
    }
  }
  if (!water.length) {
    for (const a of PUNE_RIVER_FALLBACK) {
      const p = toWorld(a);
      water.push(round(p));
      shore.push(round({ x: p.x + 0.12, z: p.z }));
    }
  }
  return Object.freeze({ land: Object.freeze(land), water: Object.freeze(water), shore: Object.freeze(shore) });
}

const MAP_SLOTS = Object.freeze({
  pune: buildPuneSlots(),
  nyc: Object.freeze({
    land: Object.freeze([
      // Interleaved Manhattan (x ∈ [-5.6..-1.5]) and DUMBO/Brooklyn (x ∈ [1.6..5.4]) lots
      { x: -4.8, z: -2.0 },
      { x: 2.4, z: -1.8 },
      { x: -3.1, z: 0.8 },
      { x: 3.9, z: -0.4 },
      { x: -2.6, z: -1.4 },
      { x: 2.8, z: 2.9 },
      { x: -5.2, z: -4.4 },
      { x: 4.2, z: -4.0 },
      { x: -1.7, z: 2.1 },
      { x: 5.1, z: 1.3 },
      { x: -4.9, z: 3.1 },
      { x: 2.0, z: -4.3 },
      { x: -3.2, z: -4.1 },
      { x: 5.2, z: -2.1 },
      { x: -5.4, z: 0.5 },
      { x: 4.9, z: 3.8 },
      { x: -2.5, z: 4.3 },
      { x: 1.9, z: 0.9 },
      { x: -1.8, z: -3.5 },
      { x: 2.2, z: 4.6 }
    ]),
    water: Object.freeze([
      // East River channel (x ∈ [-0.55..0.55])
      { x: -0.36, z: -4.4 },
      { x: 0.34, z: -2.6 },
      { x: -0.28, z: -0.8 },
      { x: 0.4, z: 1.0 },
      { x: -0.42, z: 2.8 },
      { x: 0.26, z: 4.5 }
    ]),
    shore: Object.freeze([
      // DUMBO waterfront shore (x === 1.35)
      { x: 1.35, z: -3.4 },
      { x: 1.35, z: -1.1 },
      { x: 1.35, z: 1.3 },
      { x: 1.35, z: 3.6 }
    ])
  }),
  sf: Object.freeze({
    land: Object.freeze([
      // San Francisco city lots (x ∈ [-4.5..4.5])
      { x: -4.0, z: -1.9 },
      { x: 1.1, z: -1.8 },
      { x: -1.8, z: 0.8 },
      { x: 3.4, z: 0.9 },
      { x: -1.5, z: -1.7 },
      { x: 1.5, z: 3.1 },
      { x: -4.2, z: -4.2 },
      { x: 2.8, z: -3.9 },
      { x: -4.3, z: 0.6 },
      { x: 3.6, z: -1.5 },
      { x: -3.8, z: 3.2 },
      { x: 0.4, z: -4.3 },
      { x: -2.0, z: -4.0 },
      { x: 4.1, z: 3.4 },
      { x: -1.2, z: 3.5 },
      { x: 0.9, z: 0.6 }
    ]),
    water: Object.freeze([
      // SF Bay water (x ∈ [6.2..8.5])
      { x: 6.6, z: -4.1 },
      { x: 8.1, z: -2.5 },
      { x: 6.5, z: -0.7 },
      { x: 8.2, z: 1.1 },
      { x: 6.7, z: 2.9 },
      { x: 8.0, z: 4.3 }
    ]),
    shore: Object.freeze([
      // Embarcadero waterfront shore edge inside city boundary
      { x: 4.45, z: -3.6 },
      { x: 4.45, z: -1.2 },
      { x: 4.45, z: 1.3 },
      { x: 4.45, z: 3.7 }
    ])
  }),
  stadium: Object.freeze({
    land: Object.freeze([
      { x: -4.8, z: -4.2 },
      { x: 3.4, z: -4.1 },
      { x: -4.9, z: -1.2 },
      { x: 4.7, z: -1.1 },
      { x: -4.7, z: 1.8 },
      { x: 4.8, z: 1.7 },
      { x: -4.2, z: 4.3 },
      { x: 4.4, z: 4.1 },
      { x: -2.2, z: -4.5 },
      { x: 1.6, z: 4.5 },
      { x: 0.6, z: -4.6 },
      { x: -1.4, z: 4.6 }
    ]),
    water: Object.freeze([
      { x: 6.0, z: 2.6 },
      { x: 7.2, z: 4.1 },
      { x: 5.9, z: -3.2 },
      { x: 7.1, z: -1.6 }
    ]),
    shore: Object.freeze([
      { x: 4.9, z: -2.8 },
      { x: 4.9, z: 0.2 },
      { x: 4.9, z: 3.1 }
    ])
  })
});

function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function resolveMapKey(mapId) {
  return MAP_SLOTS[mapId] ? mapId : 'nyc';
}

function parseAtmosphere(text) {
  if (/\b(monsoon|emerald\s+sky|tempest|typhoon|hurricane|deluge|thunderstorm)\b/.test(text)) {
    return 'monsoon-storm';
  }
  if (/\b(cyberpunk|neon|holographic|synthwave|blade\s*runner|vaporwave|retrofuture)\b/.test(text)) {
    return 'cyberpunk-neon';
  }
  if (/\b(golden[\s-]hour|sunset|sundown|succession|amber\s+sky|amber\s+glow|warm\s+glow|gold\s+sky)\b/.test(text)) {
    return 'golden-hour';
  }
  if (/\b(dawn|sunrise|morning|rose[\s-]gold|daybreak|first\s+light|pastel\s+sky)\b/.test(text)) {
    return 'crisp-dawn';
  }
  if (/\b(midnight|noir|rainstorm|downpour|stormy|storm|drizzle|wet\s+reflective|wet\s+streets|overcast|rainy|dark\s+sky)\b/.test(text)) {
    return 'midnight-rain';
  }
  if (/\b(twilight|dusk|blue[\s-]hour|evening|indigo\s+sky|velvet\s+sky)\b/.test(text)) {
    return 'twilight-dusk';
  }
  return null;
}

function parseRain(text) {
  if (/\b(no\s+rain|stop\s+rain|dry|clear\s+sk(?:y|ies)|sunny|fair\s+weather)\b/.test(text)) {
    return 0;
  }
  if (/\b(monsoon|typhoon|hurricane|deluge|downpour|tempest|thunderstorm)\b/.test(text)) {
    return 0.95;
  }
  if (/\b(rainstorm|storm|stormy|cyberpunk[\s\w]{0,20}rain|neon[\s\w]{0,20}rain)\b/.test(text)) {
    return 0.85;
  }
  if (/\b(rain|rainy|wet|drizzle|shower|puddles?|reflective\s+streets)\b/.test(text)) {
    return 0.72;
  }
  if (/\b(sunset|sundown|golden[\s-]hour|dawn|sunrise|morning)\b/.test(text)) {
    return 0;
  }
  return null;
}

const SPAWN_RULES = Object.freeze([
  { kind: 'ferris-wheel', re: /\b(ferris|observation\s+wheel|sky\s+wheel|wheel|carousel|boardwalk)\b/ },
  { kind: 'blimp', re: /\b(blimp|airship|dirigible|zeppelin|skyship)\b/ },
  { kind: 'chopper', re: /\b(chopper|helicopter|helipad|heli|rotorcraft|air[\s-]taxi|evtol)\b/ },
  { kind: 'yacht', re: /\b(yacht|yachts|sailboat|catamaran|marina|ferry|ferries|boat|boats|cruiser|water[\s-]taxi)\b/ },
  { kind: 'neon-arch', re: /\b(arch|arches|holographic|hologram|neon\s+gate|portal|light\s+bridge|laser\s+gate|billboard)\b/ },
  { kind: 'supertall', re: /\b(supertall|tower|towers|skyscraper|spire|high[\s-]?rise|penthouse|rooftop|glass\s+building|monolith|citadel|transit\s+hub|skyline)\b/ },
  { kind: 'park', re: /\b(park|parks|grove|groves|tree|trees|garden|gardens|lush|botanical|forest|canopy|meadow|greenery|foliage|plaza)\b/ },
  { kind: 'cafe-district', re: /\b(caf[eé]s?|coffee|bistro|sidewalk|jazz|promenade|patio|terrace|night\s+market|dining|bakery|lounge|roastery)\b/ }
]);

function extractRequestedKinds(text, seed) {
  const matched = [];
  for (const rule of SPAWN_RULES) {
    if (rule.re.test(text)) {
      matched.push(rule.kind);
    }
  }

  // Fallback for open-ended freeform prompts: always produce a tasteful architectural upgrade
  if (matched.length === 0) {
    const companion = seed % 2 === 0 ? 'cafe-district' : 'park';
    return ['supertall', companion];
  }

  // If a single kind was requested with plural/fleet/cluster cues, spawn a second complementary instance
  if (matched.length === 1 && /\b(extra|more|fleet|cluster|multiple|several|row|pair|double|district|plaza|groves|towers|yachts|caf[eé]s|arches|parks)\b/.test(text)) {
    matched.push(matched[0]);
  }

  return matched.slice(0, 4);
}

function slotPoolForKind(mapKey, kind) {
  const map = MAP_SLOTS[mapKey];
  if (kind === 'yacht') return map.water;
  if (kind === 'ferris-wheel') return map.shore;
  return map.land;
}

function pickNonOverlappingSlot(pool, placed, startIndex) {
  const len = pool.length;
  for (let offset = 0; offset < len; offset += 1) {
    const candidate = pool[(startIndex + offset) % len];
    let overlaps = false;
    for (const prev of placed) {
      if (Math.hypot(candidate.x - prev.x, candidate.z - prev.z) < MIN_SPAWN_SPACING) {
        overlaps = true;
        break;
      }
    }
    if (!overlaps) {
      return candidate;
    }
  }
  // Fallback: choose slot maximizing minimum distance from placed items
  let best = pool[startIndex % len];
  let bestDist = -1;
  for (let i = 0; i < len; i += 1) {
    const c = pool[(startIndex + i) % len];
    let minD = Infinity;
    for (const prev of placed) {
      const d = Math.hypot(c.x - prev.x, c.z - prev.z);
      if (d < minD) minD = d;
    }
    if (minD > bestDist) {
      bestDist = minD;
      best = c;
    }
  }
  return best;
}

function computeScale(kind, text, seed, idx) {
  let scale = KIND_DEFAULTS[kind].baseScale;
  if (/\b(giant|massive|mega|towering|grand|colossal|huge|tall)\b/.test(text)) {
    scale += 0.16;
  } else if (/\b(cozy|boutique|compact|intimate|small)\b/.test(text)) {
    scale -= 0.1;
  }
  const jitter = (((seed >>> (idx * 3)) & 7) - 3) * 0.025;
  return Number(Math.max(0.75, Math.min(1.45, scale + jitter)).toFixed(2));
}

function buildSummary(mapKey, atmosphere, rain, spawns) {
  const parts = [];
  if (atmosphere) {
    const rainTag = rain === 0 ? 'clear skies' : rain !== null && rain >= 0.65 ? `rain ${Math.round(rain * 100)}%` : null;
    parts.push(
      rainTag
        ? `Shifted atmosphere to ${ATMOSPHERE_LABELS[atmosphere]} (${rainTag})`
        : `Shifted atmosphere to ${ATMOSPHERE_LABELS[atmosphere]}`
    );
  } else if (rain !== null) {
    parts.push(rain === 0 ? 'Cleared rainfall for dry streets' : `Dialed rainfall to ${Math.round(rain * 100)}%`);
  }

  const spawnLabels = spawns.map(s => s.label).join(', ');
  const cityTag = mapKey === 'sf' ? 'San Francisco' : mapKey === 'stadium' ? 'Stadium Arena' : mapKey === 'pune' ? 'Pune' : 'NYC';
  if (parts.length > 0) {
    return `${parts.join('; ')} and added ${spawnLabels} in ${cityTag}.`;
  }
  return `Upgraded ${cityTag} with ${spawnLabels}.`;
}

export function createCityEvolutionState(mapId = 'nyc') {
  const normalized = mapId || 'nyc';
  return {
    mapId: normalized,
    generation: 1,
    atmosphere: 'twilight-dusk',
    rain: normalized === 'nyc' ? 0.25 : 0,
    autoEvolve: false,
    totalSpawns: 0,
    lastAutoTick: -100,
    chronicle: []
  };
}

export function compileCityPrompt(
  rawPrompt,
  { actor = 'Human Director', mapId = 'nyc', generation = 1 } = {}
) {
  const prompt = String(rawPrompt ?? '').trim();
  const text = prompt.toLowerCase();
  const mapKey = resolveMapKey(mapId);
  const gen = Number.isFinite(Number(generation)) && Number(generation) > 0 ? Math.floor(Number(generation)) : 1;
  const seed = hashString(`${mapKey}|${gen}|${text}`);

  const atmosphere = parseAtmosphere(text);
  const rain = parseRain(text);
  const kinds = extractRequestedKinds(text, seed);
  const palette = atmosphere ? ATMOSPHERE_PALETTE[atmosphere] : null;

  const spawns = [];
  for (let i = 0; i < kinds.length; i += 1) {
    const kind = kinds[i];
    const meta = KIND_DEFAULTS[kind];
    const pool = slotPoolForKind(mapKey, kind);
    const startIdx = (seed + gen * 3 + i * 5) % pool.length;
    const slot = pickNonOverlappingSlot(pool, spawns, startIdx);

    const labelList = meta.labels[mapKey] || meta.labels.nyc;
    const label = labelList[(seed + gen + i) % labelList.length];
    const style = palette && (kind === 'supertall' || kind === 'neon-arch' || kind === 'blimp')
      ? palette.style
      : meta.style;
    const color = palette && i % 2 === 0 && kind !== 'park'
      ? (i === 0 ? palette.primary : palette.accent)
      : meta.color;
    const scale = computeScale(kind, text, seed, i);

    spawns.push({
      kind,
      label,
      x: Number(slot.x.toFixed(2)),
      z: Number(slot.z.toFixed(2)),
      style,
      color,
      scale
    });
  }

  let trustDelta = 0;
  let demandPulse = 0;
  for (const sp of spawns) {
    const meta = KIND_DEFAULTS[sp.kind];
    trustDelta += meta.trustDelta;
    demandPulse += meta.demandPulse;
  }
  if (/\b(heist|surge|rush|blitz|cyberpunk|neon|monsoon|storm)\b/.test(text)) {
    demandPulse += 0.12;
  }
  if (/\b(fair|fairness|calm|green|park|lush|cozy|community|public)\b/.test(text)) {
    trustDelta += 0.02;
  }

  const economyBoost = {
    trustDelta: Number(Math.max(-0.05, Math.min(0.12, trustDelta)).toFixed(2)),
    demandPulse: Number(Math.max(0.04, Math.min(0.5, demandPulse)).toFixed(2))
  };

  return {
    id: `mut_gen_${gen}`,
    generation: gen,
    actor,
    prompt,
    atmosphere,
    rain,
    spawns,
    summary: buildSummary(mapKey, atmosphere, rain, spawns),
    economyBoost
  };
}

export function applyPromptToEvolution(
  evoState,
  rawPrompt,
  { actor = 'Human Director', ts } = {}
) {
  evoState.generation += 1;
  const mutation = compileCityPrompt(rawPrompt, {
    actor,
    mapId: evoState.mapId,
    generation: evoState.generation
  });

  if (mutation.atmosphere !== null) {
    evoState.atmosphere = mutation.atmosphere;
  }
  if (mutation.rain !== null) {
    evoState.rain = mutation.rain;
  }
  evoState.totalSpawns += mutation.spawns.length;

  evoState.chronicle.unshift({
    generation: mutation.generation,
    actor: mutation.actor,
    prompt: mutation.prompt,
    summary: mutation.summary,
    spawnCount: mutation.spawns.length,
    atmosphere: mutation.atmosphere || evoState.atmosphere,
    ts: typeof ts === 'number' ? ts : Date.now()
  });
  if (evoState.chronicle.length > CHRONICLE_LIMIT) {
    evoState.chronicle.length = CHRONICLE_LIMIT;
  }

  return mutation;
}

function readSimSignals(simState) {
  if (!simState || typeof simState !== 'object') {
    return { highCongestion: false, lowFairness: false };
  }

  let fairnessScore = 100;
  if (typeof simState.dials?.fairness === 'number') {
    fairnessScore = simState.dials.fairness;
  } else if (typeof simState.fairness === 'number') {
    fairnessScore = simState.fairness <= 1 ? simState.fairness * 100 : simState.fairness;
  } else if (typeof simState.driverTrustIndex === 'number') {
    fairnessScore = simState.driverTrustIndex * 100;
  }

  let highCongestion = false;
  if (typeof simState.congestionMultiplier === 'number' && simState.congestionMultiplier >= 1.55) {
    highCongestion = true;
  } else if (typeof simState.congestion === 'number' && (simState.congestion >= 1.55 || (simState.congestion <= 1 && simState.congestion >= 0.65))) {
    highCongestion = true;
  } else if (simState.nodes && typeof simState.nodes === 'object') {
    const leaves = Object.values(simState.nodes).filter(n => n && n.isLeaf);
    const overloaded = leaves.filter(n => n.status === 'overloaded').length;
    const waiting = Array.isArray(simState.pings)
      ? simState.pings.filter(p => p && (p.status === 'waiting' || p.status === 'batched')).length
      : 0;
    const idle = Array.isArray(simState.drivers)
      ? simState.drivers.filter(d => d && d.status === 'idle').length
      : 0;
    if (overloaded >= 2 || (waiting >= 6 && waiting / Math.max(1, idle) >= 0.75)) {
      highCongestion = true;
    }
  }

  return {
    highCongestion,
    lowFairness: fairnessScore < 72
  };
}

const ART_SHOWCASE_CYCLE = Object.freeze([
  {
    key: 'golden-hour',
    prompt: 'Transform skyline into Succession golden hour sunset with bright glass towers and harbor yachts'
  },
  {
    key: 'cyberpunk-neon',
    prompt: 'Shift into cyberpunk neon rainstorm with glowing holographic arches and an orbiting neon sky blimp'
  },
  {
    key: 'crisp-dawn',
    prompt: 'Shift to crisp rose-gold morning dawn with gleaming glass supertall towers and serene harbor yachts'
  },
  {
    key: 'monsoon-storm',
    prompt: 'Trigger dramatic monsoon rainstorm with dark emerald sky, waterfront cafes, and an orbiting chopper'
  },
  {
    key: 'twilight-dusk',
    prompt: 'Settle into velvety twilight dusk with a glowing harbor Ferris wheel and cozy sidewalk jazz cafes'
  }
]);

const SPECIALIST_AGENTS = Object.freeze([
  Object.freeze({
    actor: 'World Builder',
    roleId: 'world-builder',
    buildPrompt(gen, mapKey) {
      const variants = [
        `Construct a landmark glass supertall tower and a glowing harbor Ferris wheel along the ${mapKey === 'sf' ? 'Embarcadero bayfront' : 'East River waterfront'}`,
        `Expand the waterfront skyline with a tall rooftop supertall spire, harbor marina yachts, and botanical park grove`,
        `Build an iconic cantilevered glass tower paired with sidewalk jazz cafes and a glowing harbor observation wheel`
      ];
      return variants[gen % variants.length];
    }
  }),
  Object.freeze({
    actor: 'Art Director',
    roleId: 'art-director',
    buildPrompt(gen, _mapKey, evoState) {
      const currentAtmo = evoState?.atmosphere || 'twilight-dusk';
      let idx = gen % ART_SHOWCASE_CYCLE.length;
      if (ART_SHOWCASE_CYCLE[idx].key === currentAtmo) {
        idx = (idx + 1) % ART_SHOWCASE_CYCLE.length;
      }
      return ART_SHOWCASE_CYCLE[idx].prompt;
    }
  }),
  Object.freeze({
    actor: 'Story Creative',
    roleId: 'storyteller',
    buildPrompt(gen, mapKey) {
      const variants = [
        `Stage a neon night market with sidewalk jazz cafes, holographic arches, and an orbiting sky blimp over ${mapKey === 'sf' ? 'San Francisco' : 'Manhattan'}`,
        `Introduce cozy waterfront jazz cafes, a glowing harbor Ferris wheel, and cruising marina yachts for late-shift riders`,
        `Weave a noir twilight chapter with glowing holographic arches, a grand skyline spire, and midnight cafe terraces`
      ];
      return variants[gen % variants.length];
    }
  }),
  Object.freeze({
    actor: 'Kestrel Optimizer',
    roleId: 'kestrel',
    buildPrompt(gen) {
      const variants = [
        'Deploy a high-capacity transit hub helipad supertall with an executive orbiting chopper to relieve dispatch bottlenecks',
        'Add a vertical transit glass supertall tower, express harbor water-taxi yachts, and an air-taxi helicopter corridor',
        'Upgrade core dispatch corridors with a soaring transit supertall and an orbiting holographic beacon blimp'
      ];
      return variants[gen % variants.length];
    }
  }),
  Object.freeze({
    actor: 'Steward Fairness',
    roleId: 'steward',
    buildPrompt(gen) {
      const variants = [
        'Add lush public waterfront park groves and cozy sidewalk jazz cafes to lift neighborhood balance and driver trust',
        'Cultivate green botanical park gardens, welcoming sidewalk coffee bistros, and clear morning dawn skies for fair dispatch',
        'Restore civic harmony with shaded waterfront park canopies, community cafe terraces, and a glowing harbor Ferris wheel'
      ];
      return variants[gen % variants.length];
    }
  })
]);

export function pickAutonomousAgentUpgradePrompt(evoState, simState = null) {
  const gen = Math.max(1, Number(evoState?.generation || 1));
  const mapKey = resolveMapKey(evoState?.mapId);
  const lastActor = evoState?.chronicle?.[0]?.actor || null;
  const { highCongestion, lowFairness } = readSimSignals(simState);

  let specialist;
  if (lowFairness && lastActor !== 'Steward Fairness') {
    specialist = SPECIALIST_AGENTS[4];
  } else if (highCongestion && lastActor !== 'Kestrel Optimizer') {
    specialist = SPECIALIST_AGENTS[3];
  } else {
    specialist = SPECIALIST_AGENTS[(gen - 1) % SPECIALIST_AGENTS.length];
  }

  return {
    actor: specialist.actor,
    roleId: specialist.roleId,
    prompt: specialist.buildPrompt(gen, mapKey, evoState),
    feeTokens: CITY_UPGRADE_FEE_TOKENS
  };
}
