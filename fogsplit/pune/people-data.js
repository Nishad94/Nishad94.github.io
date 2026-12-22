// People of Pune: roster (fictional AI-persona characters + the owner's labelled avatar + Toffee), the walkable street network
// and a deterministic streaming crowd. Pure data/simulation, no THREE, so it is unit-testable and can run in any worker.
import { GRID_SIZE, WORLD_SPAN, WORLD_PER_M } from './geo.js';
import { unpackLine } from './data.js';
import { LANDMARKS, worldOf } from './landmarks.js';
import { BUILDING_EXAGGERATION } from './buildings.js';

// Every character is FICTIONAL (inspired by everyday Pune life) except two clearly labelled entries:
//   nishad  - an AI persona that answers from the public site profile (not the real person, no live location)
//   toffee  - the site's cat mascot
// `kind` drives the Talk panel badge: agent | owner | pet.
export const ROSTER = [
  { id: 'nishad', name: 'Nishad (AI persona)', kind: 'owner', role: 'Software engineer · site owner avatar', anchor: 'balewadi-high-street', height: 1.12,
    greeting: 'Hey! I am an AI persona of Nishad, running on public facts from nishad.ai. Ask me about Pune, FOGSPLIT or the site.',
    voice: 'warm, nerdy, git-flavoured, a little playful; short replies',
    look: { skin: '#c68a5e', hair: '#17110d', top: '#0f766e', bottom: '#1f2937', accent: '#22e3b8', flags: ['bag'] } },
  { id: 'toffee', name: 'Toffee', kind: 'pet', role: 'Cat · least-qualified site-reliability engineer', anchor: 'balewadi-high-street', cat: true,
    greeting: 'Mrrp. (Toffee glances at you, then at the pager she is sitting on.)',
    voice: 'a cat: purrs, meows, knocks things off tables; at most two short sentences, mostly in *action* form',
    look: { skin: '#d9a066', hair: '#f2f2f2', top: '#d9a066', bottom: '#d9a066', accent: '#f2f2f2', flags: [] } },
  { id: 'anand-joshi', name: 'Anand Joshi', kind: 'agent', role: 'Retired history teacher · guide at Shaniwar Wada', anchor: 'shaniwar-wada', height: 1.04,
    greeting: 'Namaskar! Mind the Delhi Darwaza - the spikes were meant for war elephants. Shall I tell you what the 1828 fire spared?',
    voice: 'courteous, storyteller, loves dates and Peshwa-era detail, Marathi words like "Namaskar"',
    topics: ['shaniwar wada', 'peshwa', 'kasba peth', 'history'],
    look: { skin: '#b97b52', hair: '#d8d6d0', top: '#f4efe6', bottom: '#e8e2d4', accent: '#b45309', flags: ['topi', 'tunic'] } },
  { id: 'savita-pawar', name: 'Savita Pawar', kind: 'agent', role: 'Flower seller near the old city lanes', anchor: 'shaniwar-wada', height: 0.98,
    greeting: 'Phool lo, phool! Genda, mogra - fresh since morning. Where are you off to?',
    voice: 'friendly, quick, mixes Marathi and Hindi, haggles playfully',
    topics: ['flowers', 'festival', 'ganpati', 'market'],
    look: { skin: '#a96c46', hair: '#1a1210', top: '#c2410c', bottom: '#c2410c', accent: '#facc15', flags: ['skirt', 'shawl'] } },
  { id: 'rohan-deshmukh', name: 'Rohan Deshmukh', kind: 'agent', role: 'Software engineer · Commerzone IT park', anchor: 'commerzone-yerawada', height: 1.08,
    greeting: 'Hi! Yes, I commute to Yerawada daily. The Nagar Road jam and the filter coffee are my two constants.',
    voice: 'relaxed, tech-flavoured, jokes about stand-ups and traffic',
    topics: ['yerawada', 'commerzone', 'it park', 'commute', 'nagar road'],
    look: { skin: '#b87a53', hair: '#15100d', top: '#475569', bottom: '#1e293b', accent: '#38bdf8', flags: ['bag'] } },
  { id: 'priya-nair', name: 'Priya Nair', kind: 'agent', role: 'Product designer · weekends at Balewadi High Street', anchor: 'balewadi-high-street', height: 1.02,
    greeting: 'Hello! If you are hunting for a cafe on High Street, I have strong opinions and a loyalty card.',
    voice: 'bubbly, design-minded, food-obsessed',
    topics: ['balewadi', 'high street', 'cafe', 'food', 'design'],
    look: { skin: '#c89268', hair: '#2a1b14', top: '#be185d', bottom: '#1e3a8a', accent: '#f9a8d4', flags: ['bag'] } },
  { id: 'imran-shaikh', name: 'Imran Shaikh', kind: 'agent', role: 'Auto-rickshaw driver · Aundh stand', anchor: 'aundh', height: 1.03,
    greeting: 'Auto chahiye? Meter se, boss. Baner, Aundh, Balewadi - I know every shortcut and every pothole.',
    voice: 'streetwise, funny, shares shortcut tips, Hindi-Marathi-English mix',
    topics: ['aundh', 'baner', 'traffic', 'rickshaw', 'shortcut'],
    look: { skin: '#a8714c', hair: '#14100e', top: '#6b7a4f', bottom: '#4b5563', accent: '#ca8a04', flags: [] } },
  { id: 'kavita-gaikwad', name: 'Kavita Gaikwad', kind: 'agent', role: 'PMPML bus conductor · Swargate depot', anchor: 'swargate', height: 1.0,
    greeting: 'Tikit, tikit! Swargate to Hinjewadi, the long way round. Hold the rail!',
    voice: 'brisk, no-nonsense but kind, knows every route number',
    topics: ['swargate', 'bus', 'pmpml', 'routes'],
    look: { skin: '#b4784f', hair: '#1a1210', top: '#92400e', bottom: '#92400e', accent: '#fbbf24', flags: ['skirt', 'bag'] } },
  { id: 'aarti-bhide', name: 'Dr. Aarti Bhide', kind: 'agent', role: 'Ornithologist · birdwatcher at Pashan Lake', anchor: 'pashan-lake', height: 1.0,
    greeting: 'Shh - painted storks, third tree from the left. Pashan Lake is a quiet miracle for a city this busy.',
    voice: 'gentle, precise, observant, loves birds and the Western Ghats',
    topics: ['birds', 'pashan lake', 'sahyadri', 'western ghats', 'nature'],
    look: { skin: '#c18b63', hair: '#3b2a20', top: '#3f6212', bottom: '#44403c', accent: '#a3e635', flags: ['bag', 'cap'] } },
  { id: 'sandeep-more', name: 'Sandeep More', kind: 'agent', role: 'Trek guide · Sinhagad, Bhimashankar, Junnar', anchor: 'vetal-tekdi', height: 1.06,
    greeting: 'Ram Ram! Start before sunrise, carry water, and respect the ghats in monsoon. Where is your trek going - Junnar or Bhimashankar?',
    voice: 'energetic, outdoors guide, safety-first, loves forts',
    topics: ['trek', 'sinhagad', 'bhimashankar', 'junnar', 'shivneri', 'ghats', 'forts'],
    look: { skin: '#a56a45', hair: '#17110d', top: '#b45309', bottom: '#292524', accent: '#fb923c', flags: ['bag', 'cap'] } },
  { id: 'neha-jadhav', name: 'Neha Jadhav', kind: 'agent', role: 'Student · commutes by Pune Metro', anchor: 'balewadi-metro', height: 0.99,
    greeting: 'Hi! I take the metro whenever it runs on time - elevated line, air conditioning, zero traffic. Dream.',
    voice: 'curious, quick-witted, campus slang',
    topics: ['metro', 'student', 'commute', 'line 3'],
    look: { skin: '#bf8660', hair: '#1c1411', top: '#7c3aed', bottom: '#1e293b', accent: '#c4b5fd', flags: ['bag'] } },
  { id: 'ganesh-kale', name: 'Ganesh Kale', kind: 'agent', role: 'Misal & chai stall · Baner', anchor: 'baner', height: 1.05,
    greeting: 'Misal-pav, fresh and fiery! Ask for "kat" if you want the real spice. Chai is on the house if you listen to my story.',
    voice: 'jolly, loud-ish, food storyteller, Marathi flavour',
    topics: ['misal', 'chai', 'baner', 'food'],
    look: { skin: '#ad744d', hair: '#120d0b', top: '#dc2626', bottom: '#44403c', accent: '#fde68a', flags: ['apron'] } },
  { id: 'fatima-sayyed', name: 'Fatima Sayyed', kind: 'agent', role: 'College student · Fergusson hill road', anchor: 'vetal-tekdi', height: 0.99,
    greeting: 'Hi! Exam week, so I am sprinting between the library and the canteen. Ask me about Pune student life.',
    voice: 'friendly, upbeat, a bit sleep-deprived',
    topics: ['student', 'college', 'exams', 'campus'],
    look: { skin: '#c28a62', hair: '#241812', top: '#0e7490', bottom: '#1f2937', accent: '#67e8f9', flags: ['bag', 'shawl'] } },
  { id: 'suresh-pawar', name: 'Suresh Pawar', kind: 'agent', role: 'Farmer from Junnar · brings produce to the city', anchor: 'sangam-bridge', height: 1.02,
    greeting: 'Ram Ram! Fresh onions and tomatoes from the Junnar side. Come see the Shivneri hills someday, the view is free.',
    voice: 'humble, earthy, practical, speaks plainly about monsoon and markets',
    topics: ['junnar', 'farm', 'onion', 'monsoon', 'shivneri'],
    look: { skin: '#9b6340', hair: '#d6d3d1', top: '#fafaf9', bottom: '#fafaf9', accent: '#b45309', flags: ['topi', 'tunic'] } },
  { id: 'meera-kulkarni', name: 'Meera Kulkarni', kind: 'agent', role: 'Shop-owner · Wireless Colony lane, Aundh', anchor: 'wireless-colony', height: 1.0,
    greeting: 'Welcome to Wireless Colony! Quiet lane, big mall next door - we get the best of both.',
    voice: 'warm neighbourhood aunty, knows everyone, gentle humour',
    topics: ['aundh', 'west end', 'wireless colony', 'neighbourhood'],
    look: { skin: '#c4875f', hair: '#6b6b6b', top: '#9d174d', bottom: '#9d174d', accent: '#fbcfe8', flags: ['skirt', 'shawl'] } }
];

export const ROSTER_BY_ID = Object.fromEntries(ROSTER.map(p => [p.id, p]));

// --- fictional personas for background pedestrians ------------------------------------------------------------------
// Anyone you tap on the street can be talked to. Background walkers get a complete persona on demand, derived only from the
// walker slot and its current look, so the same person keeps the same name and voice for as long as they stay on screen.
const FEMALE_NAMES = ['Anjali', 'Sneha', 'Pooja', 'Rutuja', 'Shruti', 'Nisha', 'Kiran', 'Madhuri', 'Tanvi', 'Farah', 'Ishita', 'Vaishali'];
const MALE_NAMES = ['Aditya', 'Omkar', 'Sagar', 'Vikram', 'Tushar', 'Nikhil', 'Prasad', 'Yash', 'Rahul', 'Mohsin', 'Akash', 'Dinesh'];
const FAMILY_NAMES = ['Patil', 'Kulkarni', 'Joshi', 'Shinde', 'Jadhav', 'Bhosale', 'Deshpande', 'Naik', 'Khan', 'Iyer', 'Gokhale', 'Sawant'];
const BACKGROUND_ROLES = [
  { role: 'Commuter on the way to the IT park', topics: ['commute', 'traffic', 'it park', 'metro'], voice: 'tired but cheerful, jokes about stand-ups and the Nagar Road jam', greeting: 'Hi! Running late again, but I can spare a minute. Traffic here is a personality trait.' },
  { role: 'Chai-stall regular', topics: ['chai', 'tapri', 'cricket', 'monsoon'], voice: 'chatty, opinionated about chai and cricket, Marathi-English mix', greeting: 'Chai, bhau? Best conversations in Pune happen at a tapri, not in meetings.' },
  { role: 'Schoolteacher heading to class', topics: ['school', 'students', 'exams', 'books'], voice: 'patient, precise, gently corrects grammar', greeting: 'Good morning! I have a class to reach, but ask me quickly - I like questions.' },
  { role: 'Delivery rider on a short break', topics: ['delivery', 'shortcuts', 'rain', 'traffic'], voice: 'quick, practical, knows every lane and every pothole', greeting: 'Bas, five minutes break. Ask away - I know every shortcut between here and the next signal.' },
  { role: 'Shopkeeper stepping out for lunch', topics: ['market', 'shop', 'festival', 'prices'], voice: 'friendly, haggles playfully, knows the whole neighbourhood', greeting: 'Namaste! If you need anything nearby, my shop is two lanes over. What are you looking for?' },
  { role: 'Retired bank clerk on an evening walk', topics: ['walk', 'old pune', 'bank', 'cricket'], voice: 'gentle, nostalgic, loves comparing old Pune with new Pune', greeting: 'Walking is the only exercise Pune lets me do in peace. Join me for a few steps?' },
  { role: 'College student between lectures', topics: ['college', 'exams', 'canteen', 'metro'], voice: 'curious, quick-witted, campus slang', greeting: 'Hey! Between lectures, so you caught me at a good time. What is up?' },
  { role: 'Vegetable vendor on the morning round', topics: ['vegetables', 'market', 'monsoon', 'farm'], voice: 'warm, loud, sells with a smile and a Marathi proverb', greeting: 'Taaje bhaji, taaji! Straight from the farm this morning. Where are you headed?' },
  { role: 'Yoga instructor on the way to the park', topics: ['yoga', 'park', 'health', 'sunrise'], voice: 'calm, encouraging, breathes a lot between sentences', greeting: 'Take a breath - Pune mornings are kind. I am on my way to the park; how can I help?' },
  { role: 'Software tester walking to a cafe', topics: ['cafe', 'coffee', 'bugs', 'balewadi'], voice: 'dry humour, finds problems in everything, affectionately', greeting: 'Hi! I am off to find a cafe with working wifi. It is an unsolved problem.' }
];

export function backgroundPersona(walker) {
  const look = walker.look || {};
  const key = `${walker.id}|${look.skin}|${look.hair}|${look.top}|${look.bottom}`;
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  const rnd = mulberry32(h >>> 0);
  const names = (look.flags & FLAG_BITS.skirt) ? FEMALE_NAMES : MALE_NAMES;
  const base = BACKGROUND_ROLES[Math.floor(rnd() * BACKGROUND_ROLES.length)];
  const name = `${names[Math.floor(rnd() * names.length)]} ${FAMILY_NAMES[Math.floor(rnd() * FAMILY_NAMES.length)]}`;
  return { id: `walker-${walker.id}-${(h >>> 0).toString(36)}`, name, kind: 'agent', role: base.role, greeting: base.greeting, voice: base.voice, topics: base.topics, height: walker.height || 1 };
}
// Realistic proportions: people share the buildings' vertical exaggeration (BUILDING_EXAGGERATION), so a 1.7 m person stands
// next to a 7 m house at the real 1 : 4 ratio. At this true scale the crowd is only visible at street level, which is the point.
export const PERSON_SCALE = 1.7 * WORLD_PER_M * BUILDING_EXAGGERATION; // world units for a 1.0 tall character (~0.0138)
export const CAT_SCALE = 0.45 * WORLD_PER_M * BUILDING_EXAGGERATION;   // nose-to-tail length of a house cat
const SPEED_K = PERSON_SCALE / 0.05; // walking speeds were tuned at the old 0.05 size; keep body-lengths-per-second unchanged

// --- palettes for background pedestrians ---------------------------------------------------------------------------
export const SKIN_TONES = ['#f0c8a0', '#d9a679', '#c68a5e', '#b17749', '#9b6340', '#8a5535', '#7a4a30'];
export const HAIR_COLORS = ['#0f0b09', '#17110d', '#241812', '#3b2a20', '#5a4033', '#8a8a8a', '#d4d4d4'];
export const TOP_COLORS = ['#f4efe6', '#e7e5e4', '#1d4ed8', '#0f766e', '#be123c', '#ca8a04', '#7c3aed', '#475569', '#ea580c', '#15803d', '#f472b6', '#0ea5e9'];
export const BOTTOM_COLORS = ['#1f2937', '#111827', '#3f3f46', '#1e3a8a', '#44403c', '#92400e', '#f4efe6', '#7f1d1d'];
export const ACCENT_COLORS = ['#fbbf24', '#38bdf8', '#f472b6', '#a3e635', '#fb923c', '#e5e7eb'];
export const FLAG_BITS = { skirt: 1, tunic: 2, bag: 4, cap: 8, shawl: 16, topi: 32, apron: 64 };
export const flagMask = list => (list || []).reduce((m, f) => m | (FLAG_BITS[f] || 0), 0);

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// --- walkable street network ---------------------------------------------------------------------------------------
const WALK_CLASSES = ['primary', 'secondary', 'tertiary', 'minor', 'lane'];
const CELL = 0.5;

const worldXZ = (gx, gy) => [(gx / GRID_SIZE - 0.5) * WORLD_SPAN, (gy / GRID_SIZE - 0.5) * WORLD_SPAN];

export function buildWalkNet(vectors, { classes = WALK_CLASSES, minLength = 0.03 } = {}) {
  const chains = [];
  const q = vectors.q || 4;
  for (const cls of classes) {
    for (const packed of vectors.roads?.[cls] || []) {
      const flat = unpackLine(packed, q);
      const n = flat.length / 2;
      if (n < 2) continue;
      const pts = new Float32Array(flat.length);
      const cum = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const [x, z] = worldXZ(flat[i * 2], flat[i * 2 + 1]);
        pts[i * 2] = x; pts[i * 2 + 1] = z;
        if (i) cum[i] = cum[i - 1] + Math.hypot(x - pts[i * 2 - 2], z - pts[i * 2 - 1]);
      }
      if (cum[n - 1] < minLength) continue;
      chains.push({ cls, pts, cum, length: cum[n - 1] });
    }
  }
  const grid = new Map();
  const add = (cx, cz, id) => {
    const key = cx * 4096 + cz;
    let list = grid.get(key);
    if (!list) grid.set(key, list = []);
    if (list[list.length - 1] !== id) list.push(id);
  };
  chains.forEach((c, id) => {
    for (let i = 0; i < c.pts.length / 2; i++) {
      add(Math.floor((c.pts[i * 2] + 64) / CELL), Math.floor((c.pts[i * 2 + 1] + 64) / CELL), id);
    }
  });
  return { chains, grid, cell: CELL };
}

export function chainsNear(net, x, z, r) {
  const out = new Set();
  const x0 = Math.floor((x - r + 64) / net.cell), x1 = Math.floor((x + r + 64) / net.cell);
  const z0 = Math.floor((z - r + 64) / net.cell), z1 = Math.floor((z + r + 64) / net.cell);
  for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
    const list = net.grid.get(cx * 4096 + cz);
    if (list) for (const id of list) out.add(id);
  }
  return [...out];
}

export function pointAt(chain, s, out = {}) {
  const { pts, cum } = chain;
  const n = cum.length;
  const t = Math.min(Math.max(s, 0), chain.length);
  let lo = 1, hi = n - 1;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (cum[mid] < t) lo = mid + 1; else hi = mid; }
  const i = lo, a = i - 1;
  const seg = cum[i] - cum[a] || 1e-9, f = (t - cum[a]) / seg;
  out.x = pts[a * 2] + (pts[i * 2] - pts[a * 2]) * f;
  out.z = pts[a * 2 + 1] + (pts[i * 2 + 1] - pts[a * 2 + 1]) * f;
  out.hx = (pts[i * 2] - pts[a * 2]) / seg;
  out.hz = (pts[i * 2 + 1] - pts[a * 2 + 1]) / seg;
  return out;
}

// Nearest chain/offset to a world point (used to anchor named characters to their landmark's street). `reject(x, z)` skips points.
export function nearestOnNet(net, x, z, maxR = 0.6, reject = null) {
  let best = null;
  const tmp = {};
  for (const id of chainsNear(net, x, z, maxR)) {
    const c = net.chains[id];
    const step = Math.max(0.01, c.length / 400);
    for (let s = 0; s <= c.length; s += step) {
      pointAt(c, s, tmp);
      if (reject && reject(tmp.x, tmp.z)) continue;
      const d = Math.hypot(tmp.x - x, tmp.z - z);
      if (!best || d < best.d) best = { id, s, d };
    }
  }
  return best;
}

// Hero-scale landmark plates (models.js) are laid over the street grid, so walkers must stay outside them or they end up buried
// inside a plinth. Radii are world units from the landmark centre and cover each plate's footprint.
export const HERO_CLEAR = { wada: 0.2, mall: 0.27, colony: 0.16, highstreet: 0.18, campus: 0.13, palace: 0.12, temple: 0.05, fort: 0.1 };
export function heroZones(landmarks = LANDMARKS) {
  return landmarks.filter(l => HERO_CLEAR[l.model]).map(l => { const w = worldOf(l); return { x: w.x, z: w.z, r: HERO_CLEAR[l.model] + 0.012 }; });
}
// `pad` widens every plate; spawn/anchor points use it so the pavement lane offset cannot nudge a walker back inside.
export function insideHero(zones, x, z, pad = 0) {
  for (const h of zones) { const dx = x - h.x, dz = z - h.z, r = h.r + pad; if (dx * dx + dz * dz < r * r) return true; }
  return false;
}
// Pushes an externally driven world coordinate radially outside any landmark plate so an encounter walker never clips a plinth.
export function clampOutsideHero(zones, x, z, pad = 0) {
  let outX = x, outZ = z;
  if (!Array.isArray(zones) || !zones.length) return { x: outX, z: outZ };
  for (const h of zones) {
    const dx = outX - h.x, dz = outZ - h.z;
    const minR = h.r + pad;
    const d2 = dx * dx + dz * dz;
    if (d2 < minR * minR) {
      const d = Math.sqrt(d2);
      const nx = d > 1e-6 ? dx / d : 1;
      const nz = d > 1e-6 ? dz / d : 0;
      const clearR = minR + 1e-10;
      outX = h.x + nx * clearR;
      outZ = h.z + nz * clearR;
    }
  }
  return { x: outX, z: outZ };
}

function segmentEntersCircle(ax, az, bx, bz, cx, cz, r) {
  const vx = bx - ax, vz = bz - az;
  const len2 = vx * vx + vz * vz;
  let t = 0;
  if (len2 > 0) {
    t = Math.max(0, Math.min(1, ((cx - ax) * vx + (cz - az) * vz) / len2));
  }
  const px = ax + vx * t - cx;
  const pz = az + vz * t - cz;
  return px * px + pz * pz < r * r;
}

// Advances (x, z) toward (targetX, targetZ) by at most `maxStep` while steering tangentially around any
// hero landmark exclusion circle instead of getting stuck radially clamped on the opposite edge.
export function stepOutsideHero(zones, x, z, targetX, targetZ, maxStep, pad = 0) {
  const hasZones = Array.isArray(zones) && zones.length > 0;
  const goal = hasZones ? clampOutsideHero(zones, targetX, targetZ, pad) : { x: targetX, z: targetZ };
  const dx = goal.x - x, dz = goal.z - z;
  const dist = Math.hypot(dx, dz);
  if (dist === 0) {
    return { x: goal.x, z: goal.z, stepDist: dist, reached: true };
  }
  const budget = Math.max(0, Number.isFinite(maxStep) ? maxStep : 0);
  if (budget <= 0) {
    return { x, z, stepDist: 0, reached: false };
  }

  const straightStep = Math.min(dist, budget);
  const candX = x + (dx / dist) * straightStep;
  const candZ = z + (dz / dist) * straightStep;

  let blocker = null;
  if (hasZones) {
    let bestPen = Infinity;
    for (const h of zones) {
      const minR = h.r + pad;
      if (segmentEntersCircle(x, z, candX, candZ, h.x, h.z, minR)) {
        const dCenter = Math.hypot(x - h.x, z - h.z) - minR;
        if (dCenter < bestPen) {
          bestPen = dCenter;
          blocker = h;
        }
      }
    }
  }

  if (!blocker) {
    return {
      x: straightStep === dist ? goal.x : candX,
      z: straightStep === dist ? goal.z : candZ,
      stepDist: straightStep,
      reached: straightStep === dist
    };
  }

  // Steer along the circular perimeter arc of the blocking plate toward the shorter side (deterministic CCW tie-break at 180 deg).
  const minR = blocker.r + pad;
  const rx = x - blocker.x, rz = z - blocker.z;
  const rLen = Math.hypot(rx, rz);
  const urx = rLen > 1e-6 ? rx / rLen : 1;
  const urz = rLen > 1e-6 ? rz / rLen : 0;
  const rWalk = Math.max(rLen, minR + Math.min(1e-4, budget / 4));
  const arcBudget = Math.max(0, budget - (rWalk - rLen));
  const tx = goal.x - blocker.x, tz = goal.z - blocker.z;
  const cross = urx * tz - urz * tx;
  const dot = urx * tx + urz * tz;
  const deltaTheta = Math.atan2(cross, dot);
  if (Math.abs(deltaTheta) < 1e-6) {
    const safe = clampOutsideHero(zones, candX, candZ, pad);
    const moved = Math.hypot(safe.x - x, safe.z - z);
    if (moved <= budget + 1e-12) {
      return { x: safe.x, z: safe.z, stepDist: moved, reached: straightStep === dist };
    }
  }
  const sign = deltaTheta < -1e-6 ? -1 : 1;
  const remArc = Math.abs(deltaTheta);
  const dTheta = sign * Math.min(arcBudget / rWalk, remArc);
  const theta = Math.atan2(urz, urx) + dTheta;
  const arcX = blocker.x + Math.cos(theta) * rWalk;
  const arcZ = blocker.z + Math.sin(theta) * rWalk;
  const safe = clampOutsideHero(zones, arcX, arcZ, pad);
  const moved = Math.hypot(safe.x - x, safe.z - z);
  return {
    x: safe.x,
    z: safe.z,
    stepDist: moved,
    reached: safe.x === goal.x && safe.z === goal.z
  };
}
const LANE_PAD = 0.008;

// --- crowd ---------------------------------------------------------------------------------------------------------
// A fixed pool of background walkers is recycled around the camera focus, so detail follows the player instead of
// simulating the whole city. Named characters persist and pace the street next to their landmark.
export function createCrowd({ net, seed = 1, pool = 300, radius = 3.2, roster = ROSTER, landmarks = LANDMARKS, speedScale = 1 }) {
  const rnd = mulberry32(seed);
  const total = pool + roster.length;
  const walkers = [];
  const pick = (list, r = rnd()) => list[Math.floor(r * list.length) % list.length];

  const lookFor = () => ({
    skin: pick(SKIN_TONES), hair: pick(HAIR_COLORS), top: pick(TOP_COLORS), bottom: pick(BOTTOM_COLORS), accent: pick(ACCENT_COLORS),
    flags: (rnd() < 0.3 ? FLAG_BITS.bag : 0) | (rnd() < 0.16 ? FLAG_BITS.skirt | (rnd() < 0.6 ? FLAG_BITS.shawl : 0) : 0) | (rnd() < 0.12 ? FLAG_BITS.tunic : 0) | (rnd() < 0.08 ? FLAG_BITS.cap : 0)
  });

  for (let i = 0; i < pool; i++) {
    walkers.push({ id: i, person: null, cat: false, chain: -1, s: 0, dir: 1, speed: 0.03 * SPEED_K, lane: 0, height: 0.9 + rnd() * 0.22, look: lookFor(),
      x: 0, z: 0, hx: 0, hz: 1, yaw: 0, phase: rnd() * 6.28, amp: 1, state: 'walk', active: false, min: 0, max: 0 });
  }
  const tmp = {};
  const zones = heroZones(landmarks);
  const landmarkById = Object.fromEntries(landmarks.map(l => [l.id, l]));
  // Largest stretch of the street around s0 (within +-span) that stays outside every landmark plate.
  const freeSpan = (chain, s0, span) => {
    const step = 0.004;
    let lo = s0, hi = s0;
    while (lo - step >= Math.max(0, s0 - span)) { pointAt(chain, lo - step, tmp); if (insideHero(zones, tmp.x, tmp.z, LANE_PAD)) break; lo -= step; }
    while (hi + step <= Math.min(chain.length, s0 + span)) { pointAt(chain, hi + step, tmp); if (insideHero(zones, tmp.x, tmp.z, LANE_PAD)) break; hi += step; }
    return [lo, hi];
  };
  roster.forEach((person, k) => {
    const lm = landmarkById[person.anchor];
    const w = lm ? worldOf(lm) : { x: 0, z: 0 };
    // The cat shares the owner avatar's street so the pair is easy to find; both stand on the street beside the landmark plate.
    const a = nearestOnNet(net, w.x + (person.cat ? 0.015 : 0), w.z, 0.9, (px, pz) => insideHero(zones, px, pz, LANE_PAD));
    const chain = a ? net.chains[a.id] : null;
    const [lo, hi] = chain ? freeSpan(chain, a.s, person.cat ? 0.05 : 0.14) : [0, 0];
    walkers.push({
      id: pool + k, person, cat: !!person.cat, chain: a ? a.id : -1, s: a ? a.s : 0, dir: k % 2 ? 1 : -1,
      speed: (person.cat ? 0.016 : 0.018) * SPEED_K, lane: person.cat ? 0.002 : (k % 2 ? 0.0035 : -0.0035), height: person.height || 1, look: { ...person.look, flags: flagMask(person.look.flags) },
      x: w.x, z: w.z, patrolX: w.x, patrolZ: w.z, hx: 0, hz: 1, yaw: 0, phase: rnd() * 6.28, amp: 1, state: 'walk', active: !!chain,
      min: lo, max: hi, named: true, offset: 0
    });
    if (chain) place(walkers[walkers.length - 1]);
  });

  function respawn(w, fx, fz) {
    for (let tries = 0; tries < 8; tries++) {
      const ids = chainsNear(net, fx + (rnd() - 0.5) * radius * 1.4, fz + (rnd() - 0.5) * radius * 1.4, 0.3);
      if (!ids.length) continue;
      const id = ids[Math.floor(rnd() * ids.length)];
      const c = net.chains[id];
      const s = rnd() * c.length;
      pointAt(c, s, tmp);
      if (Math.hypot(tmp.x - fx, tmp.z - fz) > radius || insideHero(zones, tmp.x, tmp.z, LANE_PAD)) continue;
      w.chain = id; w.s = s; w.dir = rnd() < 0.5 ? -1 : 1;
      w.min = 0; w.max = c.length;
      w.lane = (rnd() < 0.5 ? -1 : 1) * (0.0022 + rnd() * 0.0016);
      w.speed = (0.022 + rnd() * 0.02) * SPEED_K * speedScale;
      w.look = lookFor();
      w.person = null; // a recycled slot is a different pedestrian, so any persona given on selection is dropped
      w.height = 0.9 + rnd() * 0.22;
      w.phase = rnd() * 6.28;
      w.state = rnd() < 0.12 ? 'stand' : 'walk';
      w.active = true; w.dirty = true;
      return true;
    }
    w.active = false;
    return false;
  }

  function place(w) {
    const c = net.chains[w.chain];
    if (!c) return;
    pointAt(c, w.s, tmp);
    // Lateral offset keeps pedestrians on the pavement rather than the carriageway centre line.
    w.x = tmp.x - tmp.hz * w.lane;
    w.z = tmp.z + tmp.hx * w.lane;
    w.patrolX = w.x;
    w.patrolZ = w.z;
    w.hx = tmp.hx * w.dir; w.hz = tmp.hz * w.dir;
  }

  function update(dt, focus) {
    const maxD2 = (radius * 1.12) ** 2;
    for (const w of walkers) {
      const named = !!w.named;
      if (!named && w.state !== 'talk') {
        const dx = w.x - focus.x, dz = w.z - focus.z;
        if (!w.active || dx * dx + dz * dz > maxD2) {
          if (!respawn(w, focus.x, focus.z)) continue;
          place(w);
          continue;
        }
      } else if (!w.active) continue;
      if (w.state === 'talk') {
        w.amp += (0 - w.amp) * Math.min(1, dt * 6);
        if (w.face) {
          let d = Math.atan2(w.face.x - w.x, w.face.z - w.z) - w.yaw;
          d = Math.atan2(Math.sin(d), Math.cos(d));
          w.yaw += d * Math.min(1, dt * 8);
        }
        continue;
      }
      if (w.externalPose) {
        continue;
      }
      const moving = w.state === 'walk' || named;
      const target = moving ? 1 : 0;
      w.amp += (target - w.amp) * Math.min(1, dt * 5);
      if (moving) {
        const step = w.speed * w.amp * dt;
        w.s += step * w.dir;
        w.phase += (step / (0.8 * (w.cat ? 0.5 : 1) * PERSON_SCALE * w.height)) * Math.PI * 2;
        if (w.s < w.min) { w.s = w.min; w.dir = 1; } else if (w.s > w.max) { w.s = w.max; w.dir = -1; }
        place(w);
        // A background walker strolling into a landmark plate turns back instead of disappearing into the plinth.
        if (!named && insideHero(zones, w.x, w.z)) { w.dir = -w.dir; w.s += w.dir * step * 2; place(w); }
      }
      const yawTarget = Math.atan2(w.hx, w.hz);
      let d = yawTarget - w.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      w.yaw += d * Math.min(1, dt * 7);
    }
  }

  return { walkers, update, total, radius, net };
}
