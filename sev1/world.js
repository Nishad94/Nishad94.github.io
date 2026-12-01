// Soundcheck at Monsoon Lake · Indigo-Amber Dusk Lakeside Festival & H4cker Control-Tent 3D World
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';

const HDRI_URLS = {
  dusk: '/sev1/assets/hdri/twilight_dusk.hdr',
  twilight: '/sev1/assets/hdri/twilight_dusk.hdr',
  golden: '/sev1/assets/hdri/coastal_day.hdr',
  sunrise: '/sev1/assets/hdri/coastal_day.hdr'
};

const TEXTURE_SETS = {
  grass: {
    diff: '/sev1/assets/textures/grass_diff.jpg',
    nor: '/sev1/assets/textures/grass_nor.jpg',
    rough: '/sev1/assets/textures/grass_rough.jpg'
  },
  stone: {
    diff: '/sev1/assets/textures/stone_diff.jpg',
    nor: '/sev1/assets/textures/stone_nor.jpg',
    rough: '/sev1/assets/textures/stone_rough.jpg'
  },
  wood: {
    diff: '/sev1/assets/textures/wood_diff.jpg',
    nor: '/sev1/assets/textures/wood_nor.jpg',
    rough: '/sev1/assets/textures/wood_rough.jpg'
  },
  slate: {
    diff: '/sev1/assets/textures/slate_diff.jpg',
    nor: '/sev1/assets/textures/slate_nor.jpg',
    rough: '/sev1/assets/textures/slate_rough.jpg'
  }
};

const MODEL_URLS = {
  treePine: '/sev1/assets/models/tree_pine.glb',
  treeCypress: '/sev1/assets/models/tree_cypress.glb',
  treeBlossom: '/sev1/assets/models/tree_blossom.glb',
  banyanTree: '/sev1/assets/models/banyan_tree.glb',
  shrubRhodo: '/sev1/assets/models/shrub_rhodo.glb',
  planter: '/sev1/assets/models/planter.glb',
  fountain: '/sev1/assets/models/fountain.glb',
  bench: '/sev1/assets/models/bench.glb',
  cafeSet: '/sev1/assets/models/cafe_set.glb',
  bazaarStall: '/sev1/assets/models/bazaar_stall.glb',
  lantern: '/sev1/assets/models/lantern.glb',
  stageCanopy: '/sev1/assets/models/stage_canopy.glb',
  guitar: '/sev1/assets/models/guitar.glb',
  hatchback: '/sev1/assets/models/hatchback.glb',
  serverRack: '/sev1/assets/models/server_rack.glb',
  desk: '/sev1/assets/models/desk.glb',
  monitor: '/sev1/assets/models/monitor.glb',
  laptop: '/sev1/assets/models/laptop.glb',
  dogLab: '/sev1/assets/models/dog_lab.glb',
  dogGolden: '/sev1/assets/models/dog_golden.glb',
  catCalico: '/sev1/assets/models/cat_calico.glb',
  catTuxedo: '/sev1/assets/models/cat_tuxedo.glb',
  birdStork: '/sev1/assets/models/bird_stork.glb'
};

// Monsoon Lake festival stone walkway segments: [x1, z1, x2, z2, width]
const WALKWAY_SEGMENTS = [
  [0, 18.4, 0, 4, 3.8],
  [0, 4, -10.2, -8, 3.3],
  [0, 4, 20, -8, 3.3],
  [0, 4, 0, -17.2, 3.8]
];

// Zone footprints for accurate surface elevation, collisions & footstep acoustics
const ZONES_GEO = {
  pontoon: { x: -20.0, z: -8.0, w: 12.2, d: 9.2, deckY: 0.18, surface: 'wood' },
  gangway: { x: -11.9, z: -8.0, w: 4.4, d: 4.4, surface: 'wood' },
  stage: { x: -5.4, z: -22.2, w: 9.6, d: 7.2, deckY: 0.34, surface: 'wood' },
  controlTent: { x: 5.4, z: -22.2, w: 11.6, d: 8.8, deckY: 0.16, surface: 'wood' },
  northTerrace: { x: 0.4, z: -22.2, w: 23.8, d: 10.6, deckY: 0.08, surface: 'stone' },
  northGate: { x: 20.0, z: -8.0, w: 13.5, d: 11.5, deckY: 0.12, surface: 'stone' },
  bazaar: { x: 0.0, z: 4.0, radius: 11.6, deckY: 0.05, surface: 'stone' }
};

// Fiber-optic floor conduit paths converging on the H4cker Control Tent
const FIBER_TRUNKS = [
  {
    id: 'bazaar',
    matchKeys: ['bazaar', 'chai', 'kokum', 'merchant', 'm1', 'stall', 'till'],
    points: [
      [-1.8, 4.8],
      [-0.4, 3.2],
      [0.35, -3.5],
      [1.4, -12.5],
      [3.4, -18.2],
      [4.2, -21.2]
    ]
  },
  {
    id: 'pontoon',
    matchKeys: ['pontoon', 'ledger', 'lake', 'ira', 'dock', 'kafka'],
    points: [
      [-20.2, -8.0],
      [-14.0, -8.0],
      [-9.8, -8.0],
      [-4.2, -11.8],
      [1.2, -16.2],
      [4.8, -21.4]
    ]
  },
  {
    id: 'gates',
    matchKeys: ['gate', 'gates', 'north_gate', 'relay', 'wan', 'scanner', 'kabir', 'maya', 'm2', 'gateway'],
    points: [
      [20.2, -8.0],
      [14.2, -10.4],
      [9.4, -14.2],
      [6.8, -17.6],
      [5.8, -21.2]
    ]
  },
  {
    id: 'stage',
    matchKeys: ['stage', 'mira', 'soundcheck', 'm3', 'control', 'tent', 'fella', 'ops'],
    points: [
      [-4.8, -21.6],
      [-1.2, -21.6],
      [2.6, -21.6],
      [4.6, -21.6]
    ]
  }
];

const SAFE_ADDITIVE_BLENDING = THREE.AdditiveBlending !== undefined ? THREE.AdditiveBlending : undefined;

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function lerpAngle(a, b, t) {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

function distToSegmentSq(px, pz, x1, z1, x2, z2) {
  const vx = x2 - x1;
  const vz = z2 - z1;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 1e-6) return (px - x1) ** 2 + (pz - z1) ** 2;
  const t = clamp(((px - x1) * vx + (pz - z1) * vz) / lenSq, 0, 1);
  const cx = x1 + t * vx;
  const cz = z1 + t * vz;
  return (px - cx) ** 2 + (pz - cz) ** 2;
}

function isInsideRect(x, z, cx, cz, w, d, pad = 0) {
  return Math.abs(x - cx) <= w * 0.5 + pad && Math.abs(z - cz) <= d * 0.5 + pad;
}

function isMonsoonLakeBasin(x, z) {
  return x < -9.85 && z < 17.65 && z > -45.5;
}

function isOnPontoonOrGangway(x, z) {
  if (isInsideRect(x, z, ZONES_GEO.pontoon.x, ZONES_GEO.pontoon.z, ZONES_GEO.pontoon.w - 0.5, ZONES_GEO.pontoon.d - 0.6)) {
    return true;
  }
  if (isInsideRect(x, z, ZONES_GEO.gangway.x, ZONES_GEO.gangway.z, ZONES_GEO.gangway.w + 0.3, ZONES_GEO.gangway.d - 0.3)) {
    return true;
  }
  return false;
}

function constrainToWalkableTerrain(prevX, prevZ, nextX, nextZ) {
  let x = clamp(nextX, -25.8, 35.2);
  let z = clamp(nextZ, -31.8, 23.2);

  // Monsoon Lake shoreline & Wooden Pontoon railing guard
  const blockedAt = (tx, tz) => isMonsoonLakeBasin(tx, tz) && !isOnPontoonOrGangway(tx, tz);
  if (blockedAt(x, z)) {
    if (!blockedAt(x, prevZ)) {
      z = prevZ;
    } else if (!blockedAt(prevX, z)) {
      x = prevX;
    } else {
      x = Math.max(prevX, -9.75);
      z = prevZ;
    }
  }

  // Borrowed parked hatchback collision at { x: 2.8, z: 19.2 }
  const carDx = x - 2.8;
  const carDz = z - 19.2;
  const carDist = Math.hypot(carDx * 0.85, carDz * 1.15);
  if (carDist < 1.95 && carDist > 1e-4) {
    const push = 1.95 / carDist;
    x = 2.8 + carDx * push;
    z = 19.2 + carDz * push;
  }

  // Bazaar ornamental fountain basin collision at { x: 5.2, z: 2.2 }
  const fDx = x - 5.2;
  const fDz = z - 2.2;
  const fDist = Math.hypot(fDx, fDz);
  if (fDist < 1.65 && fDist > 1e-4) {
    x = 5.2 + (fDx / fDist) * 1.65;
    z = 2.2 + (fDz / fDist) * 1.65;
  }

  return { x, z };
}

function detectFootstepSurface(x, z) {
  if (
    isInsideRect(x, z, ZONES_GEO.pontoon.x, ZONES_GEO.pontoon.z, ZONES_GEO.pontoon.w, ZONES_GEO.pontoon.d) ||
    isInsideRect(x, z, ZONES_GEO.gangway.x, ZONES_GEO.gangway.z, ZONES_GEO.gangway.w, ZONES_GEO.gangway.d)
  ) {
    return 'wood';
  }
  if (
    isInsideRect(x, z, ZONES_GEO.stage.x, ZONES_GEO.stage.z, ZONES_GEO.stage.w, ZONES_GEO.stage.d) ||
    isInsideRect(x, z, ZONES_GEO.controlTent.x, ZONES_GEO.controlTent.z, ZONES_GEO.controlTent.w, ZONES_GEO.controlTent.d)
  ) {
    return 'wood';
  }
  if (z >= 17.6 && z <= 24.4) {
    return 'wet';
  }
  if (
    isInsideRect(x, z, ZONES_GEO.northTerrace.x, ZONES_GEO.northTerrace.z, ZONES_GEO.northTerrace.w, ZONES_GEO.northTerrace.d) ||
    isInsideRect(x, z, ZONES_GEO.northGate.x, ZONES_GEO.northGate.z, ZONES_GEO.northGate.w, ZONES_GEO.northGate.d, 0.6)
  ) {
    return 'stone';
  }
  if (Math.hypot(x - ZONES_GEO.bazaar.x, z - ZONES_GEO.bazaar.z) <= ZONES_GEO.bazaar.radius) {
    return 'stone';
  }
  for (const [x1, z1, x2, z2, width] of WALKWAY_SEGMENTS) {
    const half = width * 0.54;
    if (distToSegmentSq(x, z, x1, z1, x2, z2) <= half * half) {
      return 'stone';
    }
  }
  return 'grass';
}

function getSurfaceElevation(x, z) {
  if (isInsideRect(x, z, ZONES_GEO.pontoon.x, ZONES_GEO.pontoon.z, ZONES_GEO.pontoon.w, ZONES_GEO.pontoon.d)) {
    return ZONES_GEO.pontoon.deckY;
  }
  if (isInsideRect(x, z, ZONES_GEO.gangway.x, ZONES_GEO.gangway.z, ZONES_GEO.gangway.w, ZONES_GEO.gangway.d)) {
    const t = clamp((-9.7 - x) / 4.3, 0, 1);
    return lerp(0.05, ZONES_GEO.pontoon.deckY, t);
  }
  if (isInsideRect(x, z, ZONES_GEO.stage.x, ZONES_GEO.stage.z, ZONES_GEO.stage.w, ZONES_GEO.stage.d)) {
    return ZONES_GEO.stage.deckY;
  }
  if (isInsideRect(x, z, ZONES_GEO.stage.x, -18.1, ZONES_GEO.stage.w, 1.1)) {
    return 0.19;
  }
  if (isInsideRect(x, z, ZONES_GEO.controlTent.x, ZONES_GEO.controlTent.z, ZONES_GEO.controlTent.w, ZONES_GEO.controlTent.d)) {
    return ZONES_GEO.controlTent.deckY;
  }
  if (isInsideRect(x, z, ZONES_GEO.northTerrace.x, ZONES_GEO.northTerrace.z, ZONES_GEO.northTerrace.w, ZONES_GEO.northTerrace.d)) {
    return ZONES_GEO.northTerrace.deckY;
  }
  if (isInsideRect(x, z, ZONES_GEO.northGate.x, ZONES_GEO.northGate.z, ZONES_GEO.northGate.w, ZONES_GEO.northGate.d)) {
    return ZONES_GEO.northGate.deckY;
  }
  if (Math.hypot(x - ZONES_GEO.bazaar.x, z - ZONES_GEO.bazaar.z) <= ZONES_GEO.bazaar.radius) {
    return ZONES_GEO.bazaar.deckY;
  }
  if (z >= 17.8 && z <= 24.4) {
    return 0.03;
  }
  for (const [x1, z1, x2, z2, width] of WALKWAY_SEGMENTS) {
    const half = width * 0.52;
    if (distToSegmentSq(x, z, x1, z1, x2, z2) <= half * half) return 0.035;
  }
  return isMonsoonLakeBasin(x, z) ? -0.18 : 0.0;
}

function safeShadowProps(mesh, castShadow = true, receiveShadow = true) {
  if (!mesh) return;
  mesh.castShadow = Boolean(castShadow);
  mesh.receiveShadow = Boolean(receiveShadow);
  mesh.frustumCulled = true;
}

function normalizeModelToGround(sourceRoot, { targetHeight = null, targetSpan = null, castShadow = true, receiveShadow = true } = {}) {
  const wrapper = new THREE.Group();
  try {
    sourceRoot.updateMatrixWorld?.(true);
    if (typeof THREE.Box3 === 'function') {
      const box = new THREE.Box3();
      try {
        box.setFromObject(sourceRoot, true);
      } catch (_) {
        box.setFromObject(sourceRoot);
      }
      const size = new THREE.Vector3();
      box.getSize(size);

      let scale = 1;
      if (targetHeight && size.y > 1e-4) {
        scale = targetHeight / size.y;
      } else if (targetSpan && Math.max(size.x, size.z) > 1e-4) {
        scale = targetSpan / Math.max(size.x, size.z);
      }
      if (Number.isFinite(scale) && scale > 0 && Math.abs(scale - 1) > 1e-4) {
        sourceRoot.scale.multiplyScalar(scale);
        sourceRoot.updateMatrixWorld?.(true);
      }

      const alignedBox = new THREE.Box3();
      try {
        alignedBox.setFromObject(sourceRoot, true);
      } catch (_) {
        alignedBox.setFromObject(sourceRoot);
      }
      const center = new THREE.Vector3();
      alignedBox.getCenter(center);
      if (Number.isFinite(center.x) && Number.isFinite(alignedBox.min.y) && Number.isFinite(center.z)) {
        sourceRoot.position.x -= center.x;
        sourceRoot.position.z -= center.z;
        sourceRoot.position.y -= alignedBox.min.y;
      }
    }
    sourceRoot.traverse?.((child) => {
      if (child.isMesh) {
        safeShadowProps(child, castShadow, receiveShadow);
      }
    });
  } catch (_) {}
  wrapper.add(sourceRoot);
  return wrapper;
}

function customizeMeshMaterials(root, customizeFn) {
  root.traverse?.((child) => {
    if (!child.isMesh || !child.material) return;
    if (Array.isArray(child.material)) {
      child.material = child.material.map((m) => {
        const cloned = m?.clone ? m.clone() : m;
        if (cloned) customizeFn(cloned, child);
        return cloned;
      });
    } else {
      const cloned = child.material.clone ? child.material.clone() : child.material;
      if (cloned) customizeFn(cloned, child);
      child.material = cloned;
    }
  });
}

function createWoodSignTexture(text, subtext = '', textureRegistry = null) {
  try {
    if (typeof document === 'undefined' || typeof THREE.CanvasTexture !== 'function') return null;
    const canvas = document.createElement('canvas');
    canvas.width = 768;
    canvas.height = 192;
    const ctx = canvas.getContext?.('2d');
    if (ctx) {
      // Warm weathered teak board grain
      const grad = ctx.createLinearGradient(0, 0, 0, 192);
      grad.addColorStop(0, '#4a2c18');
      grad.addColorStop(0.5, '#3b2212');
      grad.addColorStop(1, '#2c180c');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 768, 192);

      ctx.strokeStyle = 'rgba(255, 224, 178, 0.08)';
      ctx.lineWidth = 2;
      for (let y = 14; y < 180; y += 16) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.bezierCurveTo(220, y + 4, 520, y - 4, 768, y + 2);
        ctx.stroke();
      }

      // Hand-painted marigold & cream double border
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 5;
      ctx.strokeRect(12, 12, 744, 168);
      ctx.strokeStyle = '#fef3c7';
      ctx.lineWidth = 2;
      ctx.strokeRect(22, 22, 724, 148);

      // Hand-lettered quote
      ctx.fillStyle = '#fffbeb';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'italic 700 30px Georgia, "Times New Roman", serif';
      ctx.fillText(text, 384, subtext ? 82 : 98, 700);

      if (subtext) {
        ctx.fillStyle = '#fcd34d';
        ctx.font = '600 18px system-ui, -apple-system, sans-serif';
        ctx.fillText(subtext, 384, 134, 680);
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    if (textureRegistry) textureRegistry.push(tex);
    return tex;
  } catch (_) {
    return null;
  }
}

function createWovenRugTexture(primaryHex = '#9a3412', accentHex = '#f59e0b', indigoHex = '#1e1b4b', textureRegistry = null) {
  try {
    if (typeof document === 'undefined' || typeof THREE.CanvasTexture !== 'function') return null;
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext?.('2d');
    if (ctx) {
      ctx.fillStyle = primaryHex;
      ctx.fillRect(0, 0, 256, 256);

      // Indigo border bands
      ctx.strokeStyle = indigoHex;
      ctx.lineWidth = 18;
      ctx.strokeRect(14, 14, 228, 228);

      ctx.strokeStyle = accentHex;
      ctx.lineWidth = 4;
      ctx.strokeRect(28, 28, 200, 200);

      // Kilim diamond medallion
      ctx.fillStyle = indigoHex;
      ctx.beginPath();
      ctx.moveTo(128, 52);
      ctx.lineTo(196, 128);
      ctx.lineTo(128, 204);
      ctx.lineTo(60, 128);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = accentHex;
      ctx.beginPath();
      ctx.moveTo(128, 78);
      ctx.lineTo(170, 128);
      ctx.lineTo(128, 178);
      ctx.lineTo(86, 128);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#fef3c7';
      ctx.beginPath();
      ctx.arc(128, 128, 16, 0, Math.PI * 2);
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    if (textureRegistry) textureRegistry.push(tex);
    return tex;
  } catch (_) {
    return null;
  }
}

/* -------------------------------------------------------------------------- */
/* Diverse Realistic Human Character Builder (`buildHumanRig`) — ZERO ROBOTS  */
/* -------------------------------------------------------------------------- */

const HUMAN_PRESETS_BY_KEY = [
  {
    match: /player/,
    gender: 'male',
    skinColor: '#9c6238',
    hairColor: '#1a1412',
    hairStyle: 'swept_back',
    outfitStyle: 'casual_jacket',
    outfitColor: '#1e293b',
    accentColor: '#38bdf8',
    pantsColor: '#1f2937'
  },
  {
    match: /leela|chai|bazaar|priya/,
    gender: 'female',
    skinColor: '#8d5524',
    hairColor: '#191311',
    hairStyle: 'braid',
    outfitStyle: 'kurta_shawl',
    outfitColor: '#c2593f',
    accentColor: '#0f766e',
    shawlColor: '#0f766e',
    pantsColor: '#f5ebe0'
  },
  {
    match: /mira|stage|guitar|artist/,
    gender: 'female',
    skinColor: '#9c6238',
    hairColor: '#1e1513',
    hairStyle: 'long_waves',
    outfitStyle: 'denim_guitar',
    outfitColor: '#31477a',
    accentColor: '#f59e0b',
    pantsColor: '#1e2433'
  },
  {
    match: /kabir|gate|scanner|devon/,
    gender: 'male',
    skinColor: '#a56942',
    hairColor: '#1d1714',
    hairStyle: 'short_wavy',
    outfitStyle: 'utility_jacket',
    outfitColor: '#4d5d3b',
    accentColor: '#fbbf24',
    pantsColor: '#33302b'
  },
  {
    match: /dev\b|fella|ops|carlos/,
    gender: 'male',
    skinColor: '#5c3824',
    hairColor: '#14100f',
    hairStyle: 'short_wavy',
    outfitStyle: 'bomber_lanyard',
    outfitColor: '#1e293b',
    accentColor: '#38bdf8',
    pantsColor: '#111827'
  },
  {
    match: /ira|ledger|pontoon/,
    gender: 'female',
    skinColor: '#dfb48c',
    hairColor: '#181518',
    hairStyle: 'bob',
    outfitStyle: 'linen_blazer_glasses',
    outfitColor: '#475569',
    accentColor: '#bae6fd',
    pantsColor: '#1e293b'
  },
  {
    match: /maya|kafka|relay|wan/,
    gender: 'female',
    skinColor: '#eac0a4',
    hairColor: '#5c3317',
    hairStyle: 'curls_bun',
    outfitStyle: 'rain_shell_tablet',
    outfitColor: '#0d9488',
    accentColor: '#34d399',
    pantsColor: '#1f2937'
  },
  {
    match: /koda/,
    gender: 'female',
    skinColor: '#5c3824',
    hairColor: '#181210',
    hairStyle: 'curls_bun',
    outfitStyle: 'bomber_lanyard',
    outfitColor: '#3b3363',
    accentColor: '#fbbf24',
    pantsColor: '#1e293b'
  },
  {
    match: /juno/,
    gender: 'female',
    skinColor: '#dfb48c',
    hairColor: '#1b1716',
    hairStyle: 'long_waves',
    outfitStyle: 'rain_shell_tablet',
    outfitColor: '#0f766e',
    accentColor: '#38bdf8',
    pantsColor: '#1f2937'
  },
  {
    match: /taro/,
    gender: 'male',
    skinColor: '#eac0a4',
    hairColor: '#4a2e1b',
    hairStyle: 'swept_back',
    outfitStyle: 'utility_jacket',
    outfitColor: '#4b5563',
    accentColor: '#c084fc',
    pantsColor: '#1f2937'
  }
];

const DIVERSE_FALLBACK_POOL = [
  { gender: 'female', skinColor: '#8d5524', hairColor: '#1b1411', hairStyle: 'braid', outfitStyle: 'kurta_shawl', outfitColor: '#c2593f', accentColor: '#0f766e', pantsColor: '#f5ebe0' },
  { gender: 'female', skinColor: '#dfb48c', hairColor: '#181518', hairStyle: 'bob', outfitStyle: 'linen_blazer_glasses', outfitColor: '#475569', accentColor: '#bae6fd', pantsColor: '#1e293b' },
  { gender: 'male', skinColor: '#5c3824', hairColor: '#151110', hairStyle: 'short_wavy', outfitStyle: 'bomber_lanyard', outfitColor: '#1e293b', accentColor: '#38bdf8', pantsColor: '#111827' },
  { gender: 'female', skinColor: '#eac0a4', hairColor: '#5c3317', hairStyle: 'curls_bun', outfitStyle: 'rain_shell_tablet', outfitColor: '#0d9488', accentColor: '#34d399', pantsColor: '#1f2937' },
  { gender: 'male', skinColor: '#a56942', hairColor: '#1e1815', hairStyle: 'swept_back', outfitStyle: 'utility_jacket', outfitColor: '#4d5d3b', accentColor: '#fbbf24', pantsColor: '#33302b' },
  { gender: 'female', skinColor: '#9c6238', hairColor: '#1f1614', hairStyle: 'long_waves', outfitStyle: 'denim_guitar', outfitColor: '#31477a', accentColor: '#f59e0b', pantsColor: '#1e2433' }
];

function resolveHumanAppearance({ id = '', index = 0, appearance = null, outfitColor = null, accentColor = null }) {
  const key = String(id || '').toLowerCase();
  const matched = HUMAN_PRESETS_BY_KEY.find((p) => p.match.test(key));
  const fallback = DIVERSE_FALLBACK_POOL[Math.abs(index) % DIVERSE_FALLBACK_POOL.length];
  const base = matched || fallback;
  const app = appearance && typeof appearance === 'object' ? appearance : {};

  return {
    gender: app.gender === 'female' || app.gender === 'male' ? app.gender : base.gender,
    skinColor: app.skinColor || base.skinColor,
    hairColor: app.hairColor || base.hairColor,
    hairStyle: app.hairStyle || base.hairStyle,
    outfitStyle: app.outfitStyle || base.outfitStyle,
    outfitColor: app.outfitColor || outfitColor || base.outfitColor,
    accentColor: app.accentColor || accentColor || base.accentColor,
    shawlColor: app.shawlColor || base.shawlColor || app.accentColor || accentColor || '#0f766e',
    pantsColor: app.pantsColor || base.pantsColor || '#1e293b'
  };
}

function buildSculptedHair(hairStyle, hairMat, tieMat) {
  const hairGroup = new THREE.Group();

  // Full cranial scalp cap + back/nape volume so no character ever looks like a bald sphere
  const crownCap = new THREE.Mesh(new THREE.SphereGeometry(0.114, 18, 14), hairMat);
  crownCap.position.set(0, 0.105, -0.014);
  crownCap.scale.set(1.03, 0.96, 1.08);
  safeShadowProps(crownCap, true, false);
  hairGroup.add(crownCap);

  const napeCover = new THREE.Mesh(new THREE.CapsuleGeometry(0.078, 0.075, 6, 12), hairMat);
  napeCover.position.set(0, 0.055, -0.048);
  safeShadowProps(napeCover, true, false);
  hairGroup.add(napeCover);

  for (const sx of [-1, 1]) {
    const templeLock = new THREE.Mesh(new THREE.CapsuleGeometry(0.028, 0.068, 5, 8), hairMat);
    templeLock.position.set(sx * 0.095, 0.078, 0.028);
    templeLock.rotation.z = sx * 0.12;
    safeShadowProps(templeLock, true, false);
    hairGroup.add(templeLock);
  }

  if (hairStyle === 'braid') {
    // Soft side-parted crown waves + thick woven braid down the back/shoulder
    const frontSweep = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.11, 6, 10), hairMat);
    frontSweep.position.set(0.025, 0.165, 0.055);
    frontSweep.rotation.z = 1.28;
    frontSweep.rotation.y = -0.25;
    safeShadowProps(frontSweep, true, false);
    hairGroup.add(frontSweep);

    for (let i = 0; i < 5; i++) {
      const r = 0.040 - i * 0.0045;
      const knot = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), hairMat);
      knot.scale.set(1.05, 0.88, 0.92);
      knot.position.set(0.028 + i * 0.006, 0.015 - i * 0.056, -0.108 - (i < 2 ? i * 0.008 : 0.012));
      safeShadowProps(knot, true, false);
      hairGroup.add(knot);
    }

    const hairTie = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.018, 12), tieMat);
    hairTie.position.set(0.054, -0.225, -0.118);
    hairGroup.add(hairTie);

    const tassel = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.065, 8), hairMat);
    tassel.rotation.x = Math.PI;
    tassel.position.set(0.056, -0.265, -0.118);
    hairGroup.add(tassel);
  } else if (hairStyle === 'long_waves') {
    // Flowing layered waves cascading over back and shoulders
    const topWave = new THREE.Mesh(new THREE.CapsuleGeometry(0.042, 0.12, 6, 10), hairMat);
    topWave.position.set(-0.02, 0.168, 0.048);
    topWave.rotation.z = -1.24;
    safeShadowProps(topWave, true, false);
    hairGroup.add(topWave);

    const backSheet = new THREE.Mesh(new THREE.CapsuleGeometry(0.088, 0.20, 6, 12), hairMat);
    backSheet.scale.set(1.12, 1.0, 0.62);
    backSheet.position.set(0, -0.035, -0.086);
    safeShadowProps(backSheet, true, false);
    hairGroup.add(backSheet);

    for (const sx of [-1, 1]) {
      const shoulderWave = new THREE.Mesh(new THREE.CapsuleGeometry(0.038, 0.19, 6, 10), hairMat);
      shoulderWave.position.set(sx * 0.092, -0.025, 0.018);
      shoulderWave.rotation.z = sx * -0.14;
      shoulderWave.rotation.x = 0.12;
      safeShadowProps(shoulderWave, true, false);
      hairGroup.add(shoulderWave);
    }
  } else if (hairStyle === 'curls_bun') {
    // Textured curl puffs around crown + high sculpted curly bun with wrap band
    const puffOffsets = [
      [-0.06, 0.16, 0.045, 0.042],
      [0.06, 0.16, 0.045, 0.042],
      [0.0, 0.175, 0.052, 0.044],
      [-0.088, 0.125, -0.01, 0.040],
      [0.088, 0.125, -0.01, 0.040]
    ];
    for (const [px, py, pz, pr] of puffOffsets) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(pr, 10, 8), hairMat);
      puff.position.set(px, py, pz);
      safeShadowProps(puff, true, false);
      hairGroup.add(puff);
    }

    const bunWrap = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.011, 8, 16), tieMat);
    bunWrap.position.set(0, 0.185, -0.088);
    bunWrap.rotation.x = 0.62;
    hairGroup.add(bunWrap);

    const bunCore = new THREE.Mesh(new THREE.SphereGeometry(0.064, 14, 12), hairMat);
    bunCore.position.set(0, 0.205, -0.105);
    safeShadowProps(bunCore, true, false);
    hairGroup.add(bunCore);
  } else if (hairStyle === 'bob') {
    // Sleek chin-length sculpted bob with soft angled fringe
    const fringe = new THREE.Mesh(new THREE.CapsuleGeometry(0.034, 0.125, 6, 10), hairMat);
    fringe.position.set(0.012, 0.162, 0.068);
    fringe.rotation.z = 1.44;
    safeShadowProps(fringe, true, false);
    hairGroup.add(fringe);

    for (const sx of [-1, 1]) {
      const bobSide = new THREE.Mesh(new THREE.CapsuleGeometry(0.040, 0.115, 6, 10), hairMat);
      bobSide.scale.set(0.75, 1.0, 1.15);
      bobSide.position.set(sx * 0.098, 0.058, 0.012);
      bobSide.rotation.z = sx * 0.08;
      safeShadowProps(bobSide, true, false);
      hairGroup.add(bobSide);
    }

    const bobBack = new THREE.Mesh(new THREE.CylinderGeometry(0.106, 0.112, 0.135, 16), hairMat);
    bobBack.scale.set(1.0, 1.0, 0.85);
    bobBack.position.set(0, 0.055, -0.032);
    safeShadowProps(bobBack, true, false);
    hairGroup.add(bobBack);
  } else if (hairStyle === 'swept_back') {
    // Layered swept-back crown waves with natural volume
    for (let i = -1; i <= 1; i++) {
      const crest = new THREE.Mesh(new THREE.CapsuleGeometry(0.038, 0.11, 6, 10), hairMat);
      crest.position.set(i * 0.042, 0.176 - Math.abs(i) * 0.01, 0.015);
      crest.rotation.x = -1.28;
      crest.rotation.z = i * -0.18;
      safeShadowProps(crest, true, false);
      hairGroup.add(crest);
    }
  } else {
    // 'short_wavy': warm textured natural wavy top
    const waveCoords = [
      [0, 0.182, 0.038, 0.044],
      [-0.048, 0.174, 0.026, 0.040],
      [0.048, 0.174, 0.026, 0.040],
      [-0.036, 0.178, -0.032, 0.042],
      [0.036, 0.178, -0.032, 0.042]
    ];
    for (const [wx, wy, wz, wr] of waveCoords) {
      const curl = new THREE.Mesh(new THREE.SphereGeometry(wr, 10, 8), hairMat);
      curl.scale.set(1.12, 0.78, 1.12);
      curl.position.set(wx, wy, wz);
      safeShadowProps(curl, true, false);
      hairGroup.add(curl);
    }
  }

  return hairGroup;
}

export function buildHumanRig({
  id = '',
  index = 0,
  appearance = null,
  outfitColor = null,
  accentColor = null,
  phaseOffset = 0
} = {}) {
  const spec = resolveHumanAppearance({ id, index, appearance, outfitColor, accentColor });
  const isFemale = spec.gender === 'female';

  const root = new THREE.Group();

  // Soft ground contact shadow + interactive proximity ring
  const contactShadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.42, 24),
    new THREE.MeshBasicMaterial({ color: 0x020617, transparent: true, opacity: 0.28, depthWrite: false })
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.012;
  root.add(contactShadow);

  const ringMat = new THREE.MeshBasicMaterial({
    color: spec.accentColor,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.0,
    depthWrite: false
  });
  const highlightRing = new THREE.Mesh(new THREE.RingGeometry(0.48, 0.57, 36), ringMat);
  highlightRing.rotation.x = -Math.PI / 2;
  highlightRing.position.y = 0.018;
  root.add(highlightRing);

  // Realistic warm matte PBR human skin (roughness: 0.72, metalness: 0.0 — zero plastic/robotic sheen!)
  const skinMat = new THREE.MeshStandardMaterial({
    color: spec.skinColor,
    roughness: 0.72,
    metalness: 0.0,
    envMapIntensity: 0.72
  });

  const lipColor = new THREE.Color(spec.skinColor);
  if (typeof lipColor.offsetHSL === 'function') lipColor.offsetHSL(-0.015, 0.12, -0.09);
  const lipMat = new THREE.MeshStandardMaterial({ color: lipColor, roughness: 0.58, metalness: 0.0 });

  const hairMat = new THREE.MeshStandardMaterial({
    color: spec.hairColor,
    roughness: 0.68,
    metalness: 0.04,
    envMapIntensity: 0.65
  });

  const primaryMat = new THREE.MeshStandardMaterial({
    color: spec.outfitColor,
    roughness: 0.66,
    metalness: 0.05,
    envMapIntensity: 0.85
  });

  const shawlOrTrimMat = new THREE.MeshStandardMaterial({
    color: spec.shawlColor || spec.accentColor,
    roughness: 0.62,
    metalness: 0.06
  });

  const innerShirtMat = new THREE.MeshStandardMaterial({
    color: spec.outfitStyle === 'denim_guitar' ? '#eab308' : spec.outfitStyle === 'linen_blazer_glasses' ? '#f8fafc' : '#f3e8d2',
    roughness: 0.74,
    metalness: 0.02
  });

  const pantsMat = new THREE.MeshStandardMaterial({
    color: spec.pantsColor,
    roughness: 0.75,
    metalness: 0.03
  });

  const shoeMat = new THREE.MeshStandardMaterial({ color: 0x1e1b18, roughness: 0.58, metalness: 0.08 });
  const soleMat = new THREE.MeshStandardMaterial({ color: 0xe7e5e4, roughness: 0.82, metalness: 0.0 });
  const scleraMat = new THREE.MeshStandardMaterial({ color: 0xfaf5ef, roughness: 0.32, metalness: 0.0 });
  const irisMat = new THREE.MeshStandardMaterial({ color: 0x1c120c, roughness: 0.18, metalness: 0.05 });

  const bodyPivot = new THREE.Group();
  const heightScale = isFemale ? 0.965 : 1.015;
  bodyPivot.scale.set(heightScale, heightScale, heightScale);
  root.add(bodyPivot);

  const shoulderHalf = isFemale ? 0.178 : 0.206;
  const chestRadiusTop = isFemale ? 0.146 : 0.168;
  const waistRadius = isFemale ? 0.122 : 0.144;
  const hipRadius = isFemale ? 0.152 : 0.146;
  const hipHalf = isFemale ? 0.088 : 0.094;

  // Pelvis / Hip base
  const pelvis = new THREE.Mesh(
    new THREE.CylinderGeometry(waistRadius, hipRadius, 0.16, 16),
    spec.outfitStyle === 'kurta_shawl' ? primaryMat : pantsMat
  );
  pelvis.scale.set(1.06, 1.0, 0.78);
  pelvis.position.set(0, 0.89, 0);
  safeShadowProps(pelvis, true, true);
  bodyPivot.add(pelvis);

  // Articulated Legs (Hip -> Thigh -> Knee -> Shin -> Two-tone Shoe)
  const buildLeg = (sideSign) => {
    const hipPivot = new THREE.Group();
    hipPivot.position.set(sideSign * hipHalf, 0.84, 0);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.27, 6, 12), pantsMat);
    thigh.position.set(0, -0.19, 0);
    safeShadowProps(thigh, true, true);
    hipPivot.add(thigh);

    const shinPivot = new THREE.Group();
    shinPivot.position.set(0, -0.39, 0);
    hipPivot.add(shinPivot);

    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.054, 0.28, 6, 12), pantsMat);
    shin.position.set(0, -0.19, 0);
    safeShadowProps(shin, true, true);
    shinPivot.add(shin);

    // Sculpted sneaker/boot (+Z toe direction)
    const shoeGroup = new THREE.Group();
    shoeGroup.position.set(0, -0.395, 0.035);
    const upperShoe = new THREE.Mesh(new THREE.BoxGeometry(0.098, 0.062, 0.21), shoeMat);
    upperShoe.position.y = 0.022;
    safeShadowProps(upperShoe, true, true);
    shoeGroup.add(upperShoe);

    const toeCap = new THREE.Mesh(new THREE.SphereGeometry(0.049, 10, 8), shoeMat);
    toeCap.scale.set(1.0, 0.65, 1.15);
    toeCap.position.set(0, 0.015, 0.092);
    shoeGroup.add(toeCap);

    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.104, 0.022, 0.225), soleMat);
    sole.position.set(0, -0.018, 0.005);
    shoeGroup.add(sole);

    shinPivot.add(shoeGroup);
    bodyPivot.add(hipPivot);
    return { hipPivot, shinPivot };
  };

  const leftLeg = buildLeg(1);
  const rightLeg = buildLeg(-1);

  // Upper Torso & Outfit Sculpture
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 0.94, 0);
  bodyPivot.add(torsoGroup);

  const coreTorso = new THREE.Mesh(
    new THREE.CylinderGeometry(chestRadiusTop, waistRadius, 0.44, 18),
    spec.outfitStyle === 'utility_jacket' || spec.outfitStyle === 'denim_guitar' || spec.outfitStyle === 'linen_blazer_glasses'
      ? innerShirtMat
      : primaryMat
  );
  coreTorso.scale.set(1.08, 1.0, 0.74);
  coreTorso.position.set(0, 0.22, 0);
  safeShadowProps(coreTorso, true, true);
  torsoGroup.add(coreTorso);

  const shoulderYoke = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, shoulderHalf * 1.65, 6, 12), primaryMat);
  shoulderYoke.rotation.z = Math.PI * 0.5;
  shoulderYoke.scale.set(1.0, 1.0, 0.88);
  shoulderYoke.position.set(0, 0.41, -0.005);
  safeShadowProps(shoulderYoke, true, true);
  torsoGroup.add(shoulderYoke);

  // Collar + Warm Human Neck
  const collarRing = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.086, 0.055, 14), primaryMat);
  collarRing.position.set(0, 0.455, -0.005);
  torsoGroup.add(collarRing);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.056, 0.115, 14), skinMat);
  neck.position.set(0, 0.505, 0.004);
  safeShadowProps(neck, true, false);
  torsoGroup.add(neck);

  // Bespoke Outfit Layering & Props
  if (spec.outfitStyle === 'kurta_shawl') {
    // Flared terracotta knee-length kurta tunic + draped teal shawl
    const kurtaSkirt = new THREE.Mesh(new THREE.CylinderGeometry(waistRadius * 1.04, hipRadius * 1.24, 0.42, 18), primaryMat);
    kurtaSkirt.scale.set(1.06, 1.0, 0.80);
    kurtaSkirt.position.set(0, -0.14, 0);
    safeShadowProps(kurtaSkirt, true, true);
    torsoGroup.add(kurtaSkirt);

    const shawlSash = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.54, 0.245), shawlOrTrimMat);
    shawlSash.position.set(0.065, 0.19, 0.01);
    shawlSash.rotation.z = 0.26;
    safeShadowProps(shawlSash, true, true);
    torsoGroup.add(shawlSash);

    const shawlTail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.42, 0.035), shawlOrTrimMat);
    shawlTail.position.set(0.11, 0.08, -0.125);
    shawlTail.rotation.x = 0.08;
    safeShadowProps(shawlTail, true, false);
    torsoGroup.add(shawlTail);
  } else if (spec.outfitStyle === 'denim_guitar' || spec.outfitStyle === 'utility_jacket' || spec.outfitStyle === 'linen_blazer_glasses') {
    // Open layered jacket / blazer front panels + back panel
    const backJacket = new THREE.Mesh(new THREE.BoxGeometry(chestRadiusTop * 2.05, 0.44, 0.09), primaryMat);
    backJacket.position.set(0, 0.22, -0.072);
    safeShadowProps(backJacket, true, true);
    torsoGroup.add(backJacket);

    for (const sx of [-1, 1]) {
      const frontPanel = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.43, 0.13), primaryMat);
      frontPanel.position.set(sx * 0.108, 0.215, 0.055);
      safeShadowProps(frontPanel, true, true);
      torsoGroup.add(frontPanel);

      if (spec.outfitStyle === 'linen_blazer_glasses') {
        const lapel = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.22, 0.022), primaryMat);
        lapel.position.set(sx * 0.062, 0.30, 0.122);
        lapel.rotation.z = sx * -0.22;
        torsoGroup.add(lapel);
      } else if (spec.outfitStyle === 'utility_jacket') {
        const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.072, 0.022), shawlOrTrimMat);
        pocket.position.set(sx * 0.11, 0.28, 0.122);
        torsoGroup.add(pocket);
      }
    }

    if (spec.outfitStyle === 'denim_guitar') {
      // Mira's miniature slung acoustic-electric guitar across back + woven guitar strap!
      const strap = new THREE.Mesh(
        new THREE.BoxGeometry(0.042, 0.50, 0.25),
        new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.7 })
      );
      strap.position.set(-0.02, 0.23, 0.0);
      strap.rotation.z = -0.52;
      torsoGroup.add(strap);

      const guitarGroup = new THREE.Group();
      guitarGroup.position.set(-0.03, 0.21, -0.148);
      guitarGroup.rotation.z = -0.56;
      guitarGroup.rotation.x = 0.08;

      const cedarMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.42, metalness: 0.08 });
      const mahoganyMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.50, metalness: 0.06 });
      const darkHoleMat = new THREE.MeshBasicMaterial({ color: 0x090605 });

      const lowerBout = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.055, 18), cedarMat);
      lowerBout.rotation.x = Math.PI * 0.5;
      lowerBout.position.set(0, -0.08, 0);
      safeShadowProps(lowerBout, true, false);
      guitarGroup.add(lowerBout);

      const upperBout = new THREE.Mesh(new THREE.CylinderGeometry(0.094, 0.094, 0.052, 16), cedarMat);
      upperBout.rotation.x = Math.PI * 0.5;
      upperBout.position.set(0, 0.045, 0);
      safeShadowProps(upperBout, true, false);
      guitarGroup.add(upperBout);

      const soundHole = new THREE.Mesh(new THREE.CircleGeometry(0.036, 14), darkHoleMat);
      soundHole.rotation.y = Math.PI;
      soundHole.position.set(0, 0.015, -0.029);
      guitarGroup.add(soundHole);

      const gNeck = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.30, 0.022), mahoganyMat);
      gNeck.position.set(0, 0.24, 0.004);
      guitarGroup.add(gNeck);

      const headstock = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.075, 0.020), mahoganyMat);
      headstock.position.set(0, 0.41, 0.006);
      guitarGroup.add(headstock);

      torsoGroup.add(guitarGroup);
    }
  } else if (spec.outfitStyle === 'bomber_lanyard') {
    // Festival credential lanyard + glowing backstage pass badge
    for (const sx of [-1, 1]) {
      const cord = new THREE.Mesh(
        new THREE.BoxGeometry(0.014, 0.20, 0.014),
        new THREE.MeshStandardMaterial({ color: spec.accentColor, roughness: 0.5 })
      );
      cord.position.set(sx * 0.032, 0.34, 0.118);
      cord.rotation.z = sx * 0.18;
      torsoGroup.add(cord);
    }
    const passBadge = new THREE.Mesh(
      new THREE.BoxGeometry(0.068, 0.092, 0.012),
      new THREE.MeshStandardMaterial({
        color: 0xe0f2fe,
        emissive: spec.accentColor,
        emissiveIntensity: 0.55,
        roughness: 0.25
      })
    );
    passBadge.position.set(0, 0.205, 0.125);
    torsoGroup.add(passBadge);
  } else if (spec.outfitStyle === 'rain_shell_tablet') {
    // Rolled waterproof monsoon hood collar + center storm-zip strip
    const stormHood = new THREE.Mesh(new THREE.TorusGeometry(0.092, 0.032, 8, 16, Math.PI * 1.25), primaryMat);
    stormHood.rotation.x = Math.PI * 0.5;
    stormHood.rotation.z = Math.PI * 0.88;
    stormHood.position.set(0, 0.46, -0.02);
    torsoGroup.add(stormHood);

    const stormZip = new THREE.Mesh(
      new THREE.BoxGeometry(0.018, 0.42, 0.015),
      new THREE.MeshStandardMaterial({ color: spec.accentColor, roughness: 0.35 })
    );
    stormZip.position.set(0, 0.22, 0.118);
    torsoGroup.add(stormZip);
  } else if (spec.outfitStyle === 'casual_jacket') {
    // Player's lakeside jacket + weathered canvas festival backpack with rolled poncho!
    const packMat = new THREE.MeshStandardMaterial({ color: 0x57534e, roughness: 0.82, metalness: 0.04 });
    const strapMat = new THREE.MeshStandardMaterial({ color: 0x292524, roughness: 0.72 });
    const ponchoMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.76 });

    const backpack = new THREE.Group();
    backpack.position.set(0, 0.23, -0.155);
    const packBody = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.31, 0.12), packMat);
    safeShadowProps(packBody, true, true);
    backpack.add(packBody);

    const packPocket = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.14, 0.045), packMat);
    packPocket.position.set(0, -0.055, -0.072);
    backpack.add(packPocket);

    const rolledPoncho = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.26, 12), ponchoMat);
    rolledPoncho.rotation.z = Math.PI * 0.5;
    rolledPoncho.position.set(0, 0.185, -0.015);
    safeShadowProps(rolledPoncho, true, false);
    backpack.add(rolledPoncho);

    for (const sx of [-1, 1]) {
      const fStrap = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.34, 0.02), strapMat);
      fStrap.position.set(sx * 0.105, 0.25, 0.112);
      torsoGroup.add(fStrap);
    }
    torsoGroup.add(backpack);
  }

  // Articulated Arms (Shoulder -> Upper Arm -> Elbow -> Forearm -> Sculpted Hand)
  const buildArm = (sideSign) => {
    const armPivot = new THREE.Group();
    armPivot.position.set(sideSign * (shoulderHalf + 0.018), 0.40, 0);

    const upperArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.20, 6, 10), primaryMat);
    upperArm.position.set(0, -0.12, 0);
    safeShadowProps(upperArm, true, true);
    armPivot.add(upperArm);

    const forearmPivot = new THREE.Group();
    forearmPivot.position.set(0, -0.25, 0);
    armPivot.add(forearmPivot);

    const bareForearm = spec.outfitStyle === 'utility_jacket' || spec.outfitStyle === 'kurta_shawl';
    const forearm = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.040, 0.19, 6, 10),
      bareForearm ? skinMat : primaryMat
    );
    forearm.position.set(0, -0.115, 0);
    safeShadowProps(forearm, true, true);
    forearmPivot.add(forearm);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.040, 10, 8), skinMat);
    hand.scale.set(0.82, 1.15, 0.95);
    hand.position.set(0, -0.245, 0.01);
    safeShadowProps(hand, true, false);
    forearmPivot.add(hand);

    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.013, 0.026, 4, 6), skinMat);
    thumb.position.set(-sideSign * 0.026, -0.232, 0.032);
    thumb.rotation.x = 0.55;
    forearmPivot.add(thumb);

    torsoGroup.add(armPivot);
    return { armPivot, forearmPivot };
  };

  const leftArm = buildArm(1);
  const rightArm = buildArm(-1);

  if (spec.outfitStyle === 'rain_shell_tablet') {
    // Maya's glowing field diagnostics tablet held in left forearm
    const tablet = new THREE.Group();
    tablet.position.set(0.02, -0.22, 0.085);
    tablet.rotation.x = -0.75;
    tablet.rotation.z = -0.18;
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(0.15, 0.20, 0.016),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.6 })
    );
    tablet.add(frame);
    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.128, 0.174),
      new THREE.MeshStandardMaterial({
        color: 0x082f49,
        emissive: 0x22d3ee,
        emissiveIntensity: 0.95,
        roughness: 0.15
      })
    );
    screen.position.z = 0.009;
    tablet.add(screen);
    leftArm.forearmPivot.add(tablet);
  }

  // Sculpted Anatomical Human Head + Face Details + Hair
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.555, 0.006);
  torsoGroup.add(headPivot);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.106, 20, 16), skinMat);
  cranium.scale.set(0.95, 1.09, 1.01);
  cranium.position.set(0, 0.095, 0);
  safeShadowProps(cranium, true, false);
  headPivot.add(cranium);

  const jawContour = new THREE.Mesh(new THREE.SphereGeometry(0.080, 14, 12), skinMat);
  jawContour.scale.set(0.96, 0.88, 0.98);
  jawContour.position.set(0, 0.048, 0.020);
  headPivot.add(jawContour);

  // Subtle human ears
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), skinMat);
    ear.scale.set(0.52, 1.15, 0.78);
    ear.position.set(sx * 0.101, 0.088, -0.004);
    headPivot.add(ear);
  }

  // Subtle nose bridge + tip (+Z face forward)
  const nose = new THREE.Mesh(new THREE.CapsuleGeometry(0.0125, 0.026, 5, 8), skinMat);
  nose.position.set(0, 0.084, 0.106);
  nose.rotation.x = -0.26;
  headPivot.add(nose);

  // Warm sclera + dark iris eyes + subtle arched eyebrows
  for (const sx of [-1, 1]) {
    const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.0165, 10, 8), scleraMat);
    sclera.scale.set(1.18, 0.85, 0.55);
    sclera.position.set(sx * 0.037, 0.102, 0.098);
    headPivot.add(sclera);

    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.0095, 8, 8), irisMat);
    iris.scale.set(1.0, 1.0, 0.55);
    iris.position.set(sx * 0.037, 0.102, 0.1055);
    headPivot.add(iris);

    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.0065, 0.008), hairMat);
    brow.position.set(sx * 0.038, 0.122, 0.101);
    brow.rotation.z = sx * -0.08;
    headPivot.add(brow);
  }

  // Natural warm lip contour
  const lips = new THREE.Mesh(new THREE.CapsuleGeometry(0.0075, 0.024, 4, 8), lipMat);
  lips.rotation.z = Math.PI * 0.5;
  lips.scale.set(0.75, 1.0, 0.65);
  lips.position.set(0, 0.050, 0.099);
  headPivot.add(lips);

  // Optional sleek wire-rimmed eyeglasses (Ira / 'linen_blazer_glasses')
  if (spec.outfitStyle === 'linen_blazer_glasses' || appearance?.glasses) {
    const frameMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.25, metalness: 0.88 });
    for (const sx of [-1, 1]) {
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.023, 0.0032, 8, 20), frameMat);
      rim.position.set(sx * 0.038, 0.102, 0.108);
      headPivot.add(rim);

      const templeArm = new THREE.Mesh(new THREE.BoxGeometry(0.0035, 0.004, 0.095), frameMat);
      templeArm.position.set(sx * 0.062, 0.104, 0.060);
      headPivot.add(templeArm);
    }
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.0035, 0.004), frameMat);
    bridge.position.set(0, 0.105, 0.109);
    headPivot.add(bridge);
  }

  headPivot.add(buildSculptedHair(spec.hairStyle, hairMat, shawlOrTrimMat));

  // Procedural Fluid Locomotion & Conversational Animation Controller
  let targetMode = 'idle';
  let timeScale = 1.0;
  let locoBlend = 0.0;
  let cyclePhase = phaseOffset || 0;
  let idleClock = (phaseOffset || 0) * 1.7;
  let agreeTimer = 0;

  const hasTablet = spec.outfitStyle === 'rain_shell_tablet';

  const update = (dt) => {
    idleClock += dt;
    const desiredBlend = targetMode === 'run' ? 1.55 : targetMode === 'walk' ? 1.0 : 0.0;
    locoBlend += (desiredBlend - locoBlend) * Math.min(1, dt * 10.5);

    if (locoBlend > 0.03) {
      const freq = targetMode === 'run' ? 8.8 : 5.9;
      cyclePhase += dt * freq * timeScale;
    }

    const strideAmp = Math.min(1.35, locoBlend);
    const s = Math.sin(cyclePhase);
    const c = Math.cos(cyclePhase);

    // Subtle idle chest breathing + walking stride bounce
    const idleBreath = Math.sin(idleClock * 2.1) * 0.009;
    const walkBob = Math.abs(s) * 0.038 * strideAmp;
    bodyPivot.position.y = walkBob + idleBreath * (1 - Math.min(1, strideAmp));

    // Natural spine forward lean & subtle hip sway
    torsoGroup.rotation.x = strideAmp * (targetMode === 'run' ? 0.13 : 0.065) + Math.sin(idleClock * 1.6) * 0.012;
    torsoGroup.rotation.y = -s * 0.075 * strideAmp + Math.sin(idleClock * 0.85) * 0.025 * (1 - Math.min(1, strideAmp));

    // Articulated leg stride + knee flexion on swing recovery
    const hipSwing = 0.56 * strideAmp;
    leftLeg.hipPivot.rotation.x = -s * hipSwing;
    rightLeg.hipPivot.rotation.x = s * hipSwing;
    leftLeg.shinPivot.rotation.x = Math.max(0, c) * 0.64 * strideAmp + 0.03;
    rightLeg.shinPivot.rotation.x = Math.max(0, -c) * 0.64 * strideAmp + 0.03;

    // Opposite-phase arm pendulum + natural elbow bend
    const armSwing = 0.46 * strideAmp;
    const idleArmSway = Math.sin(idleClock * 1.5) * 0.032;

    if (hasTablet) {
      leftArm.armPivot.rotation.x = -0.32 + s * armSwing * 0.25;
      leftArm.armPivot.rotation.z = 0.08;
      leftArm.forearmPivot.rotation.x = -0.78;
    } else {
      leftArm.armPivot.rotation.x = s * armSwing + idleArmSway;
      leftArm.armPivot.rotation.z = 0.055;
      leftArm.forearmPivot.rotation.x = -0.18 - Math.max(0, -s) * 0.36 * strideAmp;
    }

    if (agreeTimer > 0) {
      agreeTimer = Math.max(0, agreeTimer - dt);
      const t = 1 - agreeTimer / 0.95;
      const waveEnv = Math.sin(t * Math.PI);
      rightArm.armPivot.rotation.x = -1.18 * waveEnv;
      rightArm.armPivot.rotation.z = -0.28 * waveEnv - 0.055;
      rightArm.forearmPivot.rotation.x = -0.85 * waveEnv - 0.18;
      rightArm.forearmPivot.rotation.z = Math.sin(t * Math.PI * 4) * 0.24 * waveEnv;
      headPivot.rotation.x = Math.sin(t * Math.PI * 3) * 0.14 * waveEnv;
      headPivot.rotation.y = Math.sin(idleClock * 0.7) * 0.04;
    } else {
      rightArm.armPivot.rotation.x = -s * armSwing - idleArmSway;
      rightArm.armPivot.rotation.z = -0.055;
      rightArm.forearmPivot.rotation.x = -0.18 - Math.max(0, s) * 0.36 * strideAmp;
      rightArm.forearmPivot.rotation.z = 0;
      headPivot.rotation.x = -torsoGroup.rotation.x * 0.45 + Math.sin(idleClock * 1.2) * 0.018;
      headPivot.rotation.y = -torsoGroup.rotation.y * 0.5 + Math.sin(idleClock * 0.72) * 0.055 * (1 - Math.min(1, strideAmp));
    }
  };

  // Run one initial pose step so frame 0 has natural relaxed posture
  update(0.016);

  return {
    root,
    appearance: spec,
    ringMat,
    headPivot,
    activeActionName: 'idle',
    gestureActive: false,
    mixer: { update },
    update,
    setLocomotion(mode, scale = 1.0) {
      targetMode = mode === 'run' || mode === 'walk' ? mode : 'idle';
      timeScale = clamp(Number(scale) || 1.0, 0.5, 1.8);
      this.activeActionName = targetMode;
    },
    triggerAgree() {
      agreeTimer = 0.95;
    }
  };
}

function createAnimalStandIn({ coatColor = '#d4a373', height = 0.55 }) {
  const root = new THREE.Group();
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(height * 0.55, 18),
    new THREE.MeshBasicMaterial({ color: 0x020617, transparent: true, opacity: 0.22, depthWrite: false })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.012;
  root.add(shadow);

  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xfde68a,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0,
    depthWrite: false
  });
  const highlightRing = new THREE.Mesh(new THREE.RingGeometry(height * 0.65, height * 0.78, 32), ringMat);
  highlightRing.rotation.x = -Math.PI / 2;
  highlightRing.position.y = 0.018;
  root.add(highlightRing);

  const animGroup = new THREE.Group();
  root.add(animGroup);

  const placeholder = new THREE.Mesh(
    new THREE.CapsuleGeometry(height * 0.22, height * 0.45, 6, 10),
    new THREE.MeshStandardMaterial({ color: coatColor, roughness: 0.75 })
  );
  placeholder.rotation.x = Math.PI / 2;
  placeholder.position.y = height * 0.52;
  safeShadowProps(placeholder, true, true);
  animGroup.add(placeholder);

  return { root, animGroup, placeholder, ringMat };
}

function createBirdStandIn() {
  const root = new THREE.Group();
  const placeholder = new THREE.Group();
  const wingMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.55, side: THREE.DoubleSide });
  const wingGeo = new THREE.PlaneGeometry(0.46, 0.14);
  const leftWing = new THREE.Group();
  const lw = new THREE.Mesh(wingGeo, wingMat);
  lw.rotation.x = -Math.PI / 2;
  lw.position.x = -0.23;
  leftWing.add(lw);
  const rightWing = new THREE.Group();
  const rw = new THREE.Mesh(wingGeo, wingMat);
  rw.rotation.x = -Math.PI / 2;
  rw.position.x = 0.23;
  rightWing.add(rw);
  placeholder.add(leftWing, rightWing);
  root.add(placeholder);

  const modelSlot = new THREE.Group();
  root.add(modelSlot);
  return { root, placeholder, leftWing, rightWing, modelSlot, mixer: null };
}

export function createCampusWorld({
  container,
  labelLayer,
  specialists = [],
  stations = [],
  wildlife = { dogs: [], cats: [], birds: [] },
  squadBots = [],
  onInteract = () => {},
  onFootstep = null
}) {
  const state = {
    webgl: true,
    mood: 'dusk', // 'dusk' | 'twilight' | 'golden' | 'sunrise'
    familyFriendly: false,
    packetAlert: null,
    cutsceneShot: null,
    highQuality: !window.matchMedia?.('(pointer: coarse)').matches,
    player: { x: 0, y: 0.035, z: 16.5, yaw: Math.PI, speed: 0, isSprinting: false, walkPhase: 0 },
    camera: { yaw: 0, pitch: 0.40, distance: 8.4 },
    keys: new Set(),
    joystick: { dx: 0, dz: 0 },
    speedMultiplier: 1.0,
    guidedTargetId: null,
    labelsMinimal: true,
    footstepTimer: 0.12,
    nearestInteractable: null,
    completedStations: new Set(),
    specialistBadges: new Map(),
    activeBotCount: 2,
    paused: false,
    disposed: false
  };

  let renderer = null;
  let scene = null;
  let camera = null;
  let pmremGenerator = null;
  let sunLight = null;
  let hemiLight = null;
  let waterMesh = null;
  let lakeWaterMesh = null;
  let lakeWaterGeo = null;
  let lakeBaseCoords = null;
  let adultAmbienceGroup = null;
  let familyAmbienceGroup = null;
  let relayBeaconMat = null;
  let relayBeaconLight = null;
  let traceLensGroup = null;
  let traceLensOuterMat = null;
  let traceLensCoreMat = null;
  let traceLensRingMat = null;
  let rafId = null;

  const hdriCache = new Map();
  const hdriLoading = new Map();
  const loadedTextures = [];
  const glbCache = new Map();

  const warmPointLights = [];
  const lanternLightMats = [];
  const swayingLanterns = [];
  const stageSpotLights = [];
  const lakeReflectionOrbs = [];
  const fiberTrunkVisuals = [];
  const wispParticles = [];
  const pavilionDownlightMats = [];
  const bollardLightMats = [];
  const fountainDrops = [];
  const swayingTrees = [];
  const goldenSparkles = [];
  const interactables = [];
  const labelItems = [];
  const stationIndicators = new Map();
  const botEntities = [];
  const dogEntities = [];
  const catEntities = [];
  const birdEntities = [];

  // Fallback 2D canvas if headless browser has WebGL disabled
  let fallbackCanvas = null;
  let fallbackCtx = null;

  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    if (renderer.shadowMap) {
      renderer.shadowMap.enabled = true;
      if (THREE.PCFSoftShadowMap !== undefined) {
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      }
    }
    const maxDpr = state.highQuality ? 2.0 : 1.5;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    container.appendChild(renderer.domElement);
  } catch (_) {
    state.webgl = false;
    fallbackCanvas = document.createElement('canvas');
    fallbackCtx = fallbackCanvas.getContext('2d');
    container.appendChild(fallbackCanvas);
  }

  function registerLabel(id, text, badge, color, worldPosFn) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'world-label';
    el.dataset.entityId = id;
    el.style.setProperty('--tag-color', color || '#6ee7b7');
    el.innerHTML = `${badge ? `<span class="wl-badge">${badge}</span>` : ''}<span class="wl-name">${text}</span>`;
    el.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (state.cutsceneShot) return;
      const target = interactables.find((item) => item.id === id);
      if (target) {
        const dist = Math.hypot(target.getPos().x - state.player.x, target.getPos().z - state.player.z);
        if (dist <= target.radius + 4.5) {
          if (target.type === 'specialist' || target.type === 'bot') {
            target.rig?.triggerAgree?.();
          }
          onInteract(target);
        }
      }
    });
    labelLayer.appendChild(el);
    const entry = { id, el, worldPosFn };
    labelItems.push(entry);
    return entry;
  }

  let playerRig = null;
  let gltfLoader = null;
  let rgbeLoader = null;
  let texLoader = null;

  function loadGlbOnce(url) {
    if (!gltfLoader) return Promise.resolve(null);
    if (glbCache.has(url)) return glbCache.get(url);
    const promise = new Promise((resolve) => {
      try {
        gltfLoader.load(
          url,
          (gltf) => resolve(state.disposed ? null : gltf),
          undefined,
          () => resolve(null)
        );
      } catch (_) {
        resolve(null);
      }
    });
    glbCache.set(url, promise);
    return promise;
  }

  function createPbrMaterial({
    setKey,
    repeatX = 4,
    repeatY = 4,
    fallbackColor = 0x64748b,
    tintHex = 0xffffff,
    roughness = 0.88,
    metalness = 0.04,
    normalScale = 0.85,
    envMapIntensity = 0.85
  }) {
    const mat = new THREE.MeshStandardMaterial({
      color: fallbackColor,
      roughness,
      metalness,
      envMapIntensity
    });
    const urls = TEXTURE_SETS[setKey];
    if (!texLoader || !urls) return mat;

    const maxAniso = Math.min(4, renderer?.capabilities?.getMaxAnisotropy?.() || 1);
    const configureTex = (tex, isSrgb) => {
      if (!tex) return;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat?.set?.(repeatX, repeatY);
      tex.anisotropy = maxAniso;
      if (isSrgb) {
        tex.colorSpace = THREE.SRGBColorSpace;
      } else if (THREE.NoColorSpace !== undefined) {
        tex.colorSpace = THREE.NoColorSpace;
      }
      loadedTextures.push(tex);
    };

    try {
      texLoader.load(
        urls.diff,
        (tex) => {
          if (state.disposed) { tex.dispose?.(); return; }
          configureTex(tex, true);
          mat.map = tex;
          mat.color?.setHex?.(tintHex);
          mat.needsUpdate = true;
        },
        undefined,
        () => {}
      );
      texLoader.load(
        urls.nor,
        (tex) => {
          if (state.disposed) { tex.dispose?.(); return; }
          configureTex(tex, false);
          mat.normalMap = tex;
          if (mat.normalScale?.set) mat.normalScale.set(normalScale, normalScale);
          mat.needsUpdate = true;
        },
        undefined,
        () => {}
      );
      texLoader.load(
        urls.rough,
        (tex) => {
          if (state.disposed) { tex.dispose?.(); return; }
          configureTex(tex, false);
          mat.roughnessMap = tex;
          mat.roughness = 1.0;
          mat.needsUpdate = true;
        },
        undefined,
        () => {}
      );
    } catch (_) {}

    return mat;
  }

  function isSunlitMood(mood) {
    return mood === 'golden' || mood === 'sunrise';
  }

  function applyHdriForMood(moodKey) {
    if (!state.webgl || !scene || !pmremGenerator || !rgbeLoader) return;
    const canonical = isSunlitMood(moodKey) ? 'golden' : 'dusk';
    const url = HDRI_URLS[canonical];

    if (hdriCache.has(canonical)) {
      const target = hdriCache.get(canonical);
      const stillMatches = isSunlitMood(state.mood) === (canonical === 'golden');
      if (stillMatches && target?.texture) {
        scene.environment = target.texture;
        scene.background = target.texture;
        scene.backgroundBlurriness = canonical === 'dusk' ? 0.045 : 0.032;
      }
      return;
    }
    if (hdriLoading.has(canonical)) return;

    const loadTask = new Promise((resolve) => {
      try {
        rgbeLoader.load(
          url,
          (hdrTex) => {
            if (state.disposed) {
              hdrTex?.dispose?.();
              resolve(null);
              return;
            }
            try {
              const pmremTarget = pmremGenerator.fromEquirectangular(hdrTex);
              hdrTex?.dispose?.();
              hdriCache.set(canonical, pmremTarget);
              const stillMatches = isSunlitMood(state.mood) === (canonical === 'golden');
              if (stillMatches && pmremTarget?.texture) {
                scene.environment = pmremTarget.texture;
                scene.background = pmremTarget.texture;
                scene.backgroundBlurriness = canonical === 'dusk' ? 0.045 : 0.032;
                if (hemiLight) hemiLight.intensity = canonical === 'dusk' ? 0.44 : 0.48;
              }
              resolve(pmremTarget);
            } catch (_) {
              hdrTex?.dispose?.();
              resolve(null);
            }
          },
          undefined,
          () => resolve(null)
        );
      } catch (_) {
        resolve(null);
      }
    });
    hdriLoading.set(canonical, loadTask);
  }

  if (state.webgl) {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x111a33);
    scene.backgroundBlurriness = 0.045;
    scene.fog = new THREE.FogExp2(0x101c30, 0.0092);

    camera = new THREE.PerspectiveCamera(
      48,
      (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight),
      0.2,
      200
    );

    try {
      if (typeof THREE.PMREMGenerator === 'function') {
        pmremGenerator = new THREE.PMREMGenerator(renderer);
        pmremGenerator.compileEquirectangularShader?.();
      }
    } catch (_) {
      pmremGenerator = null;
    }

    try { texLoader = new THREE.TextureLoader(); } catch (_) { texLoader = null; }
    try { gltfLoader = new GLTFLoader(); } catch (_) { gltfLoader = null; }
    try { rgbeLoader = new RGBELoader(); } catch (_) { rgbeLoader = null; }

    hemiLight = new THREE.HemisphereLight(0x818cf8, 0x1e1b2e, 0.62);
    scene.add(hemiLight);

    sunLight = new THREE.DirectionalLight(0xfdba74, 1.05);
    sunLight.position.set(-28, 28, -22);
    sunLight.castShadow = true;
    if (sunLight.shadow) {
      const shadowRes = state.highQuality ? 2048 : 1024;
      sunLight.shadow.mapSize?.set?.(shadowRes, shadowRes);
      if (sunLight.shadow.camera) {
        sunLight.shadow.camera.left = -38;
        sunLight.shadow.camera.right = 38;
        sunLight.shadow.camera.top = 38;
        sunLight.shadow.camera.bottom = -38;
        sunLight.shadow.camera.near = 1;
        sunLight.shadow.camera.far = 130;
        sunLight.shadow.camera.updateProjectionMatrix?.();
      }
      sunLight.shadow.bias = -0.0004;
      sunLight.shadow.normalBias = 0.03;
    }
    scene.add(sunLight);

    const addWarmPointLight = (x, y, z, colorHex, duskIntensity, distance, decay = 1.75) => {
      if (typeof THREE.PointLight !== 'function') return null;
      const pl = new THREE.PointLight(colorHex, duskIntensity, distance, decay);
      pl.position.set(x, y, z);
      pl.castShadow = false;
      scene.add(pl);
      warmPointLights.push({ light: pl, duskIntensity, goldenIntensity: duskIntensity * 0.22 });
      return pl;
    };

    // Real Poly Haven 1K PBR Materials
    const grassMat = createPbrMaterial({
      setKey: 'grass',
      repeatX: 24,
      repeatY: 24,
      fallbackColor: 0x2f5a3c,
      tintHex: 0xdbeee0,
      roughness: 0.90,
      metalness: 0.02,
      normalScale: 0.9,
      envMapIntensity: 0.68
    });

    const stonePlazaMat = createPbrMaterial({
      setKey: 'stone',
      repeatX: 10,
      repeatY: 10,
      fallbackColor: 0xcbc4b8,
      tintHex: 0xf3ece2,
      roughness: 0.76,
      metalness: 0.05,
      normalScale: 0.85,
      envMapIntensity: 0.92
    });

    const stoneWalkMat = createPbrMaterial({
      setKey: 'stone',
      repeatX: 2,
      repeatY: 9,
      fallbackColor: 0xc8c2b6,
      tintHex: 0xefe9df,
      roughness: 0.78,
      metalness: 0.05,
      normalScale: 0.8,
      envMapIntensity: 0.9
    });

    const cedarDeckMat = createPbrMaterial({
      setKey: 'wood',
      repeatX: 6,
      repeatY: 6,
      fallbackColor: 0x85532f,
      tintHex: 0xf5e6d6,
      roughness: 0.66,
      metalness: 0.04,
      normalScale: 0.88,
      envMapIntensity: 1.05
    });

    const darkPilingWoodMat = createPbrMaterial({
      setKey: 'wood',
      repeatX: 2,
      repeatY: 3,
      fallbackColor: 0x452b1a,
      tintHex: 0xa17c61,
      roughness: 0.82,
      metalness: 0.03,
      normalScale: 0.9,
      envMapIntensity: 0.75
    });

    const slateFloorMat = createPbrMaterial({
      setKey: 'slate',
      repeatX: 6,
      repeatY: 6,
      fallbackColor: 0x252e3a,
      tintHex: 0xd6dee8,
      roughness: 0.48,
      metalness: 0.15,
      normalScale: 0.8,
      envMapIntensity: 1.2
    });

    const wetAsphaltMat = createPbrMaterial({
      setKey: 'slate',
      repeatX: 18,
      repeatY: 3,
      fallbackColor: 0x1b222c,
      tintHex: 0x5d6878,
      roughness: 0.26,
      metalness: 0.18,
      normalScale: 0.65,
      envMapIntensity: 1.65
    });

    const bronzeSteelMat = new THREE.MeshStandardMaterial({
      color: 0x1f242d,
      roughness: 0.30,
      metalness: 0.82,
      envMapIntensity: 1.4
    });

    const ropeMat = new THREE.MeshStandardMaterial({
      color: 0xb89768,
      roughness: 0.88,
      metalness: 0.02
    });

    const curtainGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0xdbeafe,
      roughness: 0.06,
      metalness: 0.1,
      transparent: true,
      opacity: 0.24,
      envMapIntensity: 1.95,
      side: THREE.DoubleSide,
      depthWrite: false
    });

    /* ---------------------------------------------------------------------- */
    /* 1. Monsoon Lake Basin, Shimmering Water & Wooden Lake Pontoon          */
    /* ---------------------------------------------------------------------- */
    // Carved land sheets leaving the Monsoon Lake basin (x: -55..-10, z: -45..18) open!
    const eastFestivalLand = new THREE.Mesh(new THREE.PlaneGeometry(76, 130), grassMat);
    eastFestivalLand.rotation.x = -Math.PI / 2;
    eastFestivalLand.position.set(28.0, 0.0, -5.0);
    safeShadowProps(eastFestivalLand, false, true);
    scene.add(eastFestivalLand);

    const southLakeshoreLand = new THREE.Mesh(new THREE.PlaneGeometry(52, 46), grassMat);
    southLakeshoreLand.rotation.x = -Math.PI / 2;
    southLakeshoreLand.position.set(-34.0, 0.0, 40.8);
    safeShadowProps(southLakeshoreLand, false, true);
    scene.add(southLakeshoreLand);

    const northHeadlandSheet = new THREE.Mesh(new THREE.PlaneGeometry(52, 34), grassMat);
    northHeadlandSheet.rotation.x = -Math.PI / 2;
    northHeadlandSheet.position.set(-34.0, 0.0, -61.8);
    safeShadowProps(northHeadlandSheet, false, true);
    scene.add(northHeadlandSheet);

    const farWestShore = new THREE.Mesh(new THREE.PlaneGeometry(26, 130), grassMat);
    farWestShore.rotation.x = -Math.PI / 2;
    farWestShore.position.set(-67.5, 0.0, -5.0);
    safeShadowProps(farWestShore, false, true);
    scene.add(farWestShore);

    // Deep lakebed floor below the shimmering water surface
    const lakeBed = new THREE.Mesh(
      new THREE.PlaneGeometry(48, 66),
      new THREE.MeshStandardMaterial({ color: 0x051824, roughness: 0.95, metalness: 0.0 })
    );
    lakeBed.rotation.x = -Math.PI / 2;
    lakeBed.position.set(-32.5, -0.62, -13.5);
    scene.add(lakeBed);

    // Monsoon Lake reflective water plane (x: -55..-10, z: -45..18, y = -0.18)
    lakeWaterGeo = new THREE.PlaneGeometry(45.5, 63.5, 34, 46);
    if (lakeWaterGeo.attributes?.position?.array) {
      lakeBaseCoords = new Float32Array(lakeWaterGeo.attributes.position.array);
    }
    const lakeWaterMat = new THREE.MeshPhysicalMaterial({
      color: 0x0b3b52,
      roughness: 0.08,
      metalness: 0.15,
      envMapIntensity: 2.1
    });
    lakeWaterMesh = new THREE.Mesh(lakeWaterGeo, lakeWaterMat);
    lakeWaterMesh.rotation.x = -Math.PI / 2;
    lakeWaterMesh.position.set(-32.5, -0.18, -13.5);
    safeShadowProps(lakeWaterMesh, false, true);
    scene.add(lakeWaterMesh);

    // Natural stone shoreline embankment along x = -10.0 and z = 17.8
    const shoreEdgeEast = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.34, 63.6), stonePlazaMat);
    shoreEdgeEast.position.set(-9.95, -0.09, -13.5);
    safeShadowProps(shoreEdgeEast, true, true);
    scene.add(shoreEdgeEast);

    const shoreEdgeSouth = new THREE.Mesh(new THREE.BoxGeometry(45.8, 0.34, 0.68), stonePlazaMat);
    shoreEdgeSouth.position.set(-32.5, -0.09, 17.85);
    safeShadowProps(shoreEdgeSouth, true, true);
    scene.add(shoreEdgeSouth);

    // Warm reflected stage & lantern light orbs shimmering across Monsoon Lake
    const reflectionSpecs = [
      { x: -16.5, z: -21.5, rx: 2.8, rz: 6.4, color: 0xf59e0b, opacity: 0.24 },
      { x: -23.0, z: -23.5, rx: 3.4, rz: 7.8, color: 0xa855f7, opacity: 0.18 },
      { x: -18.5, z: -8.0, rx: 3.2, rz: 4.5, color: 0xfbbf24, opacity: 0.22 },
      { x: -14.2, z: 4.2, rx: 2.2, rz: 5.2, color: 0xfb923c, opacity: 0.20 },
      { x: -29.5, z: -15.0, rx: 3.8, rz: 8.5, color: 0x38bdf8, opacity: 0.14 }
    ];
    reflectionSpecs.forEach((rs, idx) => {
      const orbMat = new THREE.MeshBasicMaterial({
        color: rs.color,
        transparent: true,
        opacity: rs.opacity,
        depthWrite: false,
        blending: SAFE_ADDITIVE_BLENDING
      });
      const orb = new THREE.Mesh(new THREE.CircleGeometry(1.0, 24), orbMat);
      orb.rotation.x = -Math.PI / 2;
      orb.scale.set(rs.rx, rs.rz, 1);
      orb.position.set(rs.x, -0.162, rs.z);
      scene.add(orb);
      lakeReflectionOrbs.push({ mesh: orb, mat: orbMat, baseX: rs.x, baseZ: rs.z, baseOp: rs.opacity, phase: idx * 1.3 });
    });

    // Distant Monsoon Ghats / Forested Jungle Ridges framing the horizon
    const ridgeMat = new THREE.MeshStandardMaterial({
      color: 0x1e2b38,
      roughness: 0.94,
      metalness: 0.02
    });
    for (let i = 0; i < 14; i++) {
      const ang = (i / 14) * Math.PI * 2 + 0.18;
      const dist = 66 + (i % 3) * 4.5;
      const hill = new THREE.Mesh(new THREE.ConeGeometry(15 + (i % 4) * 3.5, 8.5 + (i % 3) * 3.4, 8), ridgeMat);
      hill.scale.set(1.85, 1.0, 0.78);
      hill.position.set(-4 + Math.cos(ang) * dist, 3.4, -6 + Math.sin(ang) * dist);
      hill.rotation.y = -ang + Math.PI * 0.5;
      scene.add(hill);
    }

    // Weathered Cedar Wooden Lake Pontoon at { x: -20, z: -8 } + Gangway Bridge
    const pontoonGroup = new THREE.Group();
    scene.add(pontoonGroup);

    const pontoonDeck = new THREE.Mesh(
      new THREE.BoxGeometry(ZONES_GEO.pontoon.w, 0.16, ZONES_GEO.pontoon.d),
      cedarDeckMat
    );
    pontoonDeck.position.set(ZONES_GEO.pontoon.x, ZONES_GEO.pontoon.deckY - 0.08, ZONES_GEO.pontoon.z);
    safeShadowProps(pontoonDeck, true, true);
    pontoonGroup.add(pontoonDeck);

    const gangwayDeck = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.12, 4.4), cedarDeckMat);
    gangwayDeck.position.set(-11.8, 0.11, -8.0);
    gangwayDeck.rotation.z = -0.028;
    safeShadowProps(gangwayDeck, true, true);
    pontoonGroup.add(gangwayDeck);

    // Timber pilings driven into Monsoon Lake + perimeter rope posts & draped ropes
    const pilingCoords = [
      [-25.8, -12.3], [-20.0, -12.3], [-14.2, -12.3],
      [-25.8, -8.0], [-14.2, -10.3],
      [-25.8, -3.7], [-20.0, -3.7], [-14.2, -3.7], [-14.2, -5.7],
      [-11.8, -10.1], [-11.8, -5.9]
    ];
    for (const [px, pz] of pilingCoords) {
      const piling = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 1.72, 12), darkPilingWoodMat);
      piling.position.set(px, 0.24, pz);
      safeShadowProps(piling, true, true);
      pontoonGroup.add(piling);

      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.04, 12), bronzeSteelMat);
      cap.position.set(px, 1.11, pz);
      pontoonGroup.add(cap);
    }

    const ropeSpans = [
      [-25.8, -12.3, -20.0, -12.3],
      [-20.0, -12.3, -14.2, -12.3],
      [-25.8, -12.3, -25.8, -8.0],
      [-25.8, -8.0, -25.8, -3.7],
      [-25.8, -3.7, -20.0, -3.7],
      [-20.0, -3.7, -14.2, -3.7],
      [-14.2, -12.3, -14.2, -10.3],
      [-14.2, -5.7, -14.2, -3.7],
      [-14.2, -10.3, -10.0, -10.1],
      [-14.2, -5.7, -10.0, -5.9]
    ];
    for (const [x1, z1, x2, z2] of ropeSpans) {
      const rLen = Math.hypot(x2 - x1, z2 - z1);
      const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, rLen, 8), ropeMat);
      rope.rotation.z = Math.PI * 0.5;
      rope.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
      rope.position.set((x1 + x2) * 0.5, 0.88, (z1 + z2) * 0.5);
      pontoonGroup.add(rope);
    }

    // Weatherproof cedar shelter canopy over Ira's ledger terminal on the Pontoon
    const pontoonAwning = new THREE.Group();
    pontoonAwning.position.set(-22.2, ZONES_GEO.pontoon.deckY, -9.8);
    for (const [ax, az] of [[-2.1, -1.5], [2.1, -1.5], [-2.1, 1.5], [2.1, 1.5]]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 2.75, 10), bronzeSteelMat);
      post.position.set(ax, 1.375, az);
      safeShadowProps(post, true, false);
      pontoonAwning.add(post);
    }
    const pRoof = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.14, 3.6), cedarDeckMat);
    pRoof.position.set(0, 2.78, 0);
    pRoof.rotation.x = 0.05;
    safeShadowProps(pRoof, true, true);
    pontoonAwning.add(pRoof);
    pontoonGroup.add(pontoonAwning);
    addWarmPointLight(-20.5, 2.55, -8.2, 0xffbe76, 2.25, 16);

    /* ---------------------------------------------------------------------- */
    /* 2. Winding Rain-Slick Lakeside Road & Borrowed Parked Hatchback        */
    /* ---------------------------------------------------------------------- */
    const roadRibbon = new THREE.Mesh(new THREE.BoxGeometry(84, 0.06, 6.2), wetAsphaltMat);
    roadRibbon.position.set(2.0, 0.015, 21.0);
    safeShadowProps(roadRibbon, false, true);
    scene.add(roadRibbon);

    const dashMat = new THREE.MeshStandardMaterial({
      color: 0xeab308,
      roughness: 0.45,
      metalness: 0.05
    });
    for (let rx = -34; rx <= 36; rx += 5.2) {
      const dash = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 0.14), dashMat);
      dash.rotation.x = -Math.PI / 2;
      dash.position.set(rx, 0.048, 21.0);
      scene.add(dash);
    }

    // Helper to spawn GLB props cleanly onto surface elevation
    const placeGlbProp = ({
      url,
      x,
      y = null,
      z,
      rotY = 0,
      targetHeight = null,
      targetSpan = null,
      castShadow = true,
      receiveShadow = true,
      materialMutator = null,
      onMounted = null
    }) => {
      const baseY = y !== null ? y : getSurfaceElevation(x, z);
      const anchor = new THREE.Group();
      anchor.position.set(x, baseY, z);
      anchor.rotation.y = rotY;
      scene.add(anchor);

      loadGlbOnce(url).then((gltf) => {
        if (!gltf?.scene || state.disposed) return;
        const cloned = gltf.scene.clone(true);
        if (materialMutator) customizeMeshMaterials(cloned, materialMutator);
        const normalized = normalizeModelToGround(cloned, { targetHeight, targetSpan, castShadow, receiveShadow });
        anchor.add(normalized);
        if (onMounted) onMounted(normalized, anchor);
      });
      return anchor;
    };

    // Borrowed Parked Hatchback at { x: 2.8, z: 19.2 } with glowing headlights & warm interior dashboard glow!
    const carRotY = -1.32;
    placeGlbProp({
      url: MODEL_URLS.hatchback,
      x: 2.8,
      y: 0.045,
      z: 19.2,
      rotY: carRotY,
      targetSpan: 4.35,
      materialMutator: (mat) => {
        const mName = String(mat.name || '');
        if (mName === 'paint') {
          mat.color?.setHex?.(0x2c4a6e);
          mat.metalness = 0.55;
          mat.roughness = 0.24;
          mat.envMapIntensity = 1.6;
        } else if (mName === 'lightWhite') {
          mat.color?.setHex?.(0xfffbeb);
          if (mat.emissive) {
            mat.emissive.setHex(0xfef08a);
            mat.emissiveIntensity = 2.4;
          }
        } else if (mName === 'lightAmber') {
          if (mat.emissive) {
            mat.emissive.setHex(0xf59e0b);
            mat.emissiveIntensity = 1.4;
          }
        } else if (mName === 'lightRed') {
          if (mat.emissive) {
            mat.emissive.setHex(0xef4444);
            mat.emissiveIntensity = 1.3;
          }
        } else if (mName === 'interior') {
          if (mat.emissive) {
            mat.emissive.setHex(0xd97706);
            mat.emissiveIntensity = 0.35;
          }
        }
      }
    });

    // Warm car cabin dashboard glow + twin headlight pools on rain-slick asphalt
    addWarmPointLight(2.8, 1.05, 19.2, 0xffb74d, 0.95, 5.5, 2.0);
    const hlPoolMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      blending: SAFE_ADDITIVE_BLENDING
    });
    const hlPool = new THREE.Mesh(new THREE.CircleGeometry(2.6, 24), hlPoolMat);
    hlPool.rotation.x = -Math.PI / 2;
    hlPool.scale.set(0.85, 1.85, 1);
    hlPool.rotation.z = carRotY;
    hlPool.position.set(2.8 + Math.sin(carRotY) * 3.4, 0.052, 19.2 + Math.cos(carRotY) * 3.4);
    scene.add(hlPool);

    /* ---------------------------------------------------------------------- */
    /* 3. Chai & Kokum Bazaar Lane ({ x: 0, z: 4 }) + Swaying Paper Lanterns  */
    /* ---------------------------------------------------------------------- */
    const bazaarPlaza = new THREE.Mesh(new THREE.CylinderGeometry(11.5, 11.7, 0.10, 56), stonePlazaMat);
    bazaarPlaza.position.set(0, 0.025, 4.0);
    safeShadowProps(bazaarPlaza, false, true);
    scene.add(bazaarPlaza);

    const bazaarRim = new THREE.Mesh(new THREE.RingGeometry(11.15, 11.55, 56), slateFloorMat);
    bazaarRim.rotation.x = -Math.PI / 2;
    bazaarRim.position.set(0, 0.052, 4.0);
    safeShadowProps(bazaarRim, false, true);
    scene.add(bazaarRim);

    for (const [x1, z1, x2, z2, width] of WALKWAY_SEGMENTS) {
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      const walkMesh = new THREE.Mesh(new THREE.BoxGeometry(width, 0.07, len), stoneWalkMat);
      walkMesh.position.set((x1 + x2) * 0.5, 0.018, (z1 + z2) * 0.5);
      walkMesh.rotation.y = Math.atan2(dx, dz);
      safeShadowProps(walkMesh, false, true);
      scene.add(walkMesh);
    }

    // Real CC0 `bazaar_stall.glb` at { x: -2.0, z: 5.0 } + Hand-Painted Wooden Sign!
    const stallGroup = placeGlbProp({
      url: MODEL_URLS.bazaarStall,
      x: -2.0,
      z: 5.0,
      rotY: 0.22,
      targetHeight: 2.95,
      castShadow: true,
      receiveShadow: true
    });

    // Countertop brass chai samovar & ruby kokum syrup jars
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.26, metalness: 0.84 });
    const samovar = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.11, 0.38, 16), brassMat);
    samovar.position.set(-0.55, 1.12, 0.32);
    safeShadowProps(samovar, true, false);
    stallGroup.add(samovar);

    const kokumJarMat = new THREE.MeshPhysicalMaterial({
      color: 0xbe123c,
      roughness: 0.12,
      metalness: 0.05,
      transparent: true,
      opacity: 0.86
    });
    for (let j = 0; j < 2; j++) {
      const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.22, 14), kokumJarMat);
      jar.position.set(0.45 + j * 0.22, 1.04, 0.36);
      stallGroup.add(jar);
    }

    // Procedural Canvas Hand-Painted Wooden Sign: "Cash, cards, and complicated feelings accepted."
    const chaiSignTex = createWoodSignTexture(
      '“Cash, cards, and complicated feelings accepted.”',
      'LEELA’S CHAI & KOKUM STALL · ₹100 CUTTING CHAI',
      loadedTextures
    );
    const signBoard = new THREE.Mesh(
      new THREE.BoxGeometry(2.18, 0.54, 0.055),
      new THREE.MeshStandardMaterial({
        color: chaiSignTex ? 0xffffff : 0x5c3a21,
        map: chaiSignTex || null,
        roughness: 0.62,
        metalness: 0.04
      })
    );
    signBoard.position.set(0.0, 2.38, 0.72);
    safeShadowProps(signBoard, true, false);
    stallGroup.add(signBoard);
    addWarmPointLight(-1.8, 2.65, 5.8, 0xffb347, 2.45, 16);

    // Woven Festival Kilim Rugs + Plush Floor Cushions near the Banyan Tree & Bazaar
    const rugTexA = createWovenRugTexture('#9a3412', '#f59e0b', '#1e1b4b', loadedTextures);
    const rugTexB = createWovenRugTexture('#0f766e', '#fbbf24', '#312e81', loadedTextures);
    const rugSpecs = [
      { x: -4.8, z: 7.4, w: 3.4, d: 2.4, rot: 0.35, tex: rugTexA },
      { x: 2.6, z: 7.2, w: 3.0, d: 2.1, rot: -0.28, tex: rugTexB },
      { x: -2.6, z: 0.8, w: 2.8, d: 2.0, rot: 0.14, tex: rugTexA }
    ];
    const cushionColors = [0xd97706, 0xbe123c, 0x0f766e, 0x4338ca];
    rugSpecs.forEach((rg, rIdx) => {
      const ry = getSurfaceElevation(rg.x, rg.z) + 0.008;
      const rugMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(rg.w, rg.d),
        new THREE.MeshStandardMaterial({
          color: rg.tex ? 0xffffff : 0x9a3412,
          map: rg.tex || null,
          roughness: 0.92,
          metalness: 0.0
        })
      );
      rugMesh.rotation.x = -Math.PI / 2;
      rugMesh.rotation.z = rg.rot;
      rugMesh.position.set(rg.x, ry, rg.z);
      safeShadowProps(rugMesh, false, true);
      scene.add(rugMesh);

      for (let c = 0; c < 3; c++) {
        const ang = rg.rot + c * 2.1;
        const pouf = new THREE.Mesh(
          new THREE.CylinderGeometry(0.32, 0.35, 0.16, 16),
          new THREE.MeshStandardMaterial({ color: cushionColors[(rIdx + c) % cushionColors.length], roughness: 0.84 })
        );
        pouf.position.set(rg.x + Math.cos(ang) * 0.85, ry + 0.08, rg.z + Math.sin(ang) * 0.65);
        safeShadowProps(pouf, true, true);
        scene.add(pouf);
      }
    });

    // Ambient Props + Family-Friendly Toggle (`setFamilyFriendly(bool)`)
    // Shared vinyl record crate beside the Banyan rug at { x: -5.4, z: 6.4 }
    const crateY = getSurfaceElevation(-5.4, 6.4);
    const recordCrate = new THREE.Group();
    recordCrate.position.set(-5.4, crateY, 6.4);
    recordCrate.rotation.y = 0.42;
    const crateBox = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.34, 0.38), cedarDeckMat);
    crateBox.position.y = 0.17;
    safeShadowProps(crateBox, true, true);
    recordCrate.add(crateBox);
    for (let v = 0; v < 6; v++) {
      const sleeve = new THREE.Mesh(
        new THREE.BoxGeometry(0.38, 0.32, 0.018),
        new THREE.MeshStandardMaterial({ color: v % 2 === 0 ? 0x1e1b4b : 0xd97706, roughness: 0.6 })
      );
      sleeve.position.set(0, 0.24, -0.11 + v * 0.044);
      sleeve.rotation.x = -0.12;
      recordCrate.add(sleeve);
    }
    scene.add(recordCrate);

    adultAmbienceGroup = new THREE.Group();
    familyAmbienceGroup = new THREE.Group();
    familyAmbienceGroup.visible = false;
    scene.add(adultAmbienceGroup, familyAmbienceGroup);

    // Adult festival ambiance: brushed steel cocktail shaker & coupe glasses on stall counter + warm ashtray/ember tray by crate
    const shakerMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.18, metalness: 0.90 });
    const cocktailShaker = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.042, 0.21, 14), shakerMat);
    cocktailShaker.position.set(-1.95, crateY + 1.03, 5.42);
    adultAmbienceGroup.add(cocktailShaker);
    for (let g = 0; g < 2; g++) {
      const glassBowl = new THREE.Mesh(
        new THREE.ConeGeometry(0.058, 0.075, 14),
        new THREE.MeshPhysicalMaterial({ color: 0xfde68a, roughness: 0.08, transparent: true, opacity: 0.72 })
      );
      glassBowl.rotation.x = Math.PI;
      glassBowl.position.set(-1.74 + g * 0.15, crateY + 1.02, 5.46);
      adultAmbienceGroup.add(glassBowl);
    }
    const ceramicDish = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.07, 0.03, 14),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45 })
    );
    ceramicDish.position.set(-5.02, crateY + 0.02, 6.55);
    adultAmbienceGroup.add(ceramicDish);

    // Family-friendly swap: sandalwood incense boat holder by crate + craft kokum-soda carafes with striped straws on counter
    const incenseHolder = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.035, 0.065), brassMat);
    incenseHolder.position.set(-5.02, crateY + 0.02, 6.55);
    incenseHolder.rotation.y = 0.4;
    familyAmbienceGroup.add(incenseHolder);
    const incenseStick = new THREE.Mesh(
      new THREE.CylinderGeometry(0.004, 0.004, 0.22, 6),
      new THREE.MeshStandardMaterial({ color: 0x92400e, emissive: 0xf59e0b, emissiveIntensity: 0.5 })
    );
    incenseStick.position.set(-5.02, crateY + 0.09, 6.55);
    incenseStick.rotation.z = 0.65;
    familyAmbienceGroup.add(incenseStick);

    for (let s = 0; s < 2; s++) {
      const sodaCarafe = new THREE.Mesh(
        new THREE.CylinderGeometry(0.048, 0.064, 0.23, 14),
        new THREE.MeshPhysicalMaterial({ color: 0x38bdf8, roughness: 0.08, transparent: true, opacity: 0.76 })
      );
      sodaCarafe.position.set(-1.92 + s * 0.18, crateY + 1.04, 5.44);
      familyAmbienceGroup.add(sodaCarafe);

      const straw = new THREE.Mesh(
        new THREE.CylinderGeometry(0.006, 0.006, 0.16, 8),
        new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.5 })
      );
      straw.position.set(-1.90 + s * 0.18, crateY + 1.16, 5.44);
      straw.rotation.z = -0.22;
      familyAmbienceGroup.add(straw);
    }

    // Gentle curling warm wisps above the Banyan crate ambiance spot
    const wispGeo = new THREE.SphereGeometry(0.036, 8, 8);
    for (let w = 0; w < 6; w++) {
      const wMat = new THREE.MeshBasicMaterial({
        color: 0xfef3c7,
        transparent: true,
        opacity: 0.28,
        depthWrite: false
      });
      const wMesh = new THREE.Mesh(wispGeo, wMat);
      scene.add(wMesh);
      wispParticles.push({ mesh: wMesh, mat: wMat, baseX: -5.02, baseY: crateY + 0.14, baseZ: 6.55, phase: w / 6 });
    }

    // Swaying Handmade Paper Lanterns (`lantern.glb`) along overhead string cables
    const lanternSpans = [
      { p1: [-7.2, 4.1, 8.2], p2: [6.8, 4.1, 7.6], count: 5 },
      { p1: [-6.8, 4.2, 1.4], p2: [7.2, 4.2, 1.8], count: 5 },
      { p1: [-2.4, 4.0, 2.2], p2: [-13.5, 3.8, -7.2], count: 4 },
      { p1: [-1.8, 4.1, -3.5], p2: [-2.2, 4.2, -16.5], count: 4 }
    ];

    const cableMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.65 });
    lanternSpans.forEach((span, sIdx) => {
      const [x1, y1, z1] = span.p1;
      const [x2, y2, z2] = span.p2;
      for (const [px, pz, py] of [[x1, z1, y1], [x2, z2, y2]]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.07, py, 10), darkPilingWoodMat);
        pole.position.set(px, py * 0.5, pz);
        safeShadowProps(pole, true, false);
        scene.add(pole);
      }
      const spanLen = Math.hypot(x2 - x1, z2 - z1);
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, spanLen, 6), cableMat);
      cord.rotation.z = Math.PI * 0.5;
      cord.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
      cord.position.set((x1 + x2) * 0.5, (y1 + y2) * 0.5 - 0.14, (z1 + z2) * 0.5);
      scene.add(cord);

      for (let i = 1; i <= span.count; i++) {
        const t = i / (span.count + 1);
        const sag = Math.sin(t * Math.PI) * 0.34;
        const lx = lerp(x1, x2, t);
        const ly = lerp(y1, y2, t) - sag;
        const lz = lerp(z1, z2, t);

        const pivot = new THREE.Group();
        pivot.position.set(lx, ly, lz);
        scene.add(pivot);

        const glowBulbMat = new THREE.MeshStandardMaterial({
          color: 0xfef3c7,
          emissive: (sIdx + i) % 2 === 0 ? 0xfbbf24 : 0xfb923c,
          emissiveIntensity: 1.75,
          roughness: 0.35
        });
        lanternLightMats.push(glowBulbMat);
        const fallbackLantern = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), glowBulbMat);
        fallbackLantern.position.y = -0.22;
        pivot.add(fallbackLantern);

        swayingLanterns.push({ pivot, phase: sIdx * 1.4 + i * 0.85 });
      }

      addWarmPointLight((x1 + x2) * 0.5, 3.5, (z1 + z2) * 0.5, 0xffbe76, 1.85, 15);
    });

    loadGlbOnce(MODEL_URLS.lantern).then((gltf) => {
      if (!gltf?.scene || state.disposed) return;
      swayingLanterns.forEach((item, idx) => {
        const cloned = gltf.scene.clone(true);
        customizeMeshMaterials(cloned, (mat) => {
          const mName = String(mat.name || '');
          if (mName === 'cream' || mName === 'vermilion') {
            if (mat.emissive) {
              mat.emissive.setHex(mName === 'vermilion' || idx % 3 === 0 ? 0xf97316 : 0xfbbf24);
              mat.emissiveIntensity = isSunlitMood(state.mood) ? 0.35 : 1.45;
            }
            lanternLightMats.push(mat);
          }
        });
        const norm = normalizeModelToGround(cloned, { targetHeight: 0.42, castShadow: false, receiveShadow: false });
        norm.position.y = -0.42;
        item.pivot.children.forEach((c) => { c.visible = false; });
        item.pivot.add(norm);
      });
    });

    // Ornamental Bazaar Stone Fountain (`fountain.glb` tucked at { x: 5.2, z: 2.2 })
    const fountainAnchor = new THREE.Group();
    fountainAnchor.position.set(5.2, 0.05, 2.2);
    scene.add(fountainAnchor);

    const fountainApron = new THREE.Mesh(new THREE.CylinderGeometry(2.05, 2.15, 0.04, 8), slateFloorMat);
    fountainApron.position.y = 0.02;
    fountainAnchor.add(fountainApron);

    waterMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(1.22, 1.22, 0.03, 24),
      new THREE.MeshPhysicalMaterial({
        color: 0x0ea5e9,
        roughness: 0.06,
        metalness: 0.1,
        transparent: true,
        opacity: 0.84,
        envMapIntensity: 1.9
      })
    );
    waterMesh.position.y = 0.45;
    fountainAnchor.add(waterMesh);

    loadGlbOnce(MODEL_URLS.fountain).then((gltf) => {
      if (!gltf?.scene || state.disposed) return;
      fountainAnchor.add(normalizeModelToGround(gltf.scene.clone(true), { targetHeight: 1.95 }));
    });

    const dropMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.65 });
    for (let i = 0; i < 10; i++) {
      const drop = new THREE.Mesh(new THREE.SphereGeometry(0.034, 6, 6), dropMat);
      fountainAnchor.add(drop);
      fountainDrops.push({ mesh: drop, angle: (i / 10) * Math.PI * 2, phase: i * 0.42 });
    }

    /* ---------------------------------------------------------------------- */
    /* 4. Hillside Stage & H4cker Control Tent ({ x: 0, z: -22 })             */
    /* ---------------------------------------------------------------------- */
    const northPlinth = new THREE.Mesh(
      new THREE.BoxGeometry(ZONES_GEO.northTerrace.w, 0.10, ZONES_GEO.northTerrace.d),
      stonePlazaMat
    );
    northPlinth.position.set(ZONES_GEO.northTerrace.x, 0.04, ZONES_GEO.northTerrace.z);
    safeShadowProps(northPlinth, true, true);
    scene.add(northPlinth);

    // Lakeside Festival Stage ({ x: -5.4, z: -22.2 }) with `stage_canopy.glb` & `guitar.glb`
    const stageGroup = new THREE.Group();
    stageGroup.position.set(ZONES_GEO.stage.x, 0, ZONES_GEO.stage.z);
    scene.add(stageGroup);

    const stageDeck = new THREE.Mesh(
      new THREE.BoxGeometry(ZONES_GEO.stage.w, ZONES_GEO.stage.deckY, ZONES_GEO.stage.d),
      cedarDeckMat
    );
    stageDeck.position.y = ZONES_GEO.stage.deckY * 0.5;
    safeShadowProps(stageDeck, true, true);
    stageGroup.add(stageDeck);

    const stageStep = new THREE.Mesh(new THREE.BoxGeometry(ZONES_GEO.stage.w * 0.72, 0.18, 0.9), cedarDeckMat);
    stageStep.position.set(0, 0.09, ZONES_GEO.stage.d * 0.5 + 0.42);
    safeShadowProps(stageStep, true, true);
    stageGroup.add(stageStep);

    // 4 Black steel stage truss towers supporting `stage_canopy.glb` overhead
    for (const [tx, tz] of [[-4.3, -3.1], [4.3, -3.1], [-4.3, 3.1], [4.3, 3.1]]) {
      const trussTower = new THREE.Mesh(new THREE.BoxGeometry(0.24, 4.35, 0.24), bronzeSteelMat);
      trussTower.position.set(tx, 2.35, tz);
      safeShadowProps(trussTower, true, true);
      stageGroup.add(trussTower);
    }

    // Wedge floor monitors + vintage tube guitar amp on stage
    for (const wx of [-2.2, 0.0, 2.2]) {
      const wedge = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.28, 0.42), bronzeSteelMat);
      wedge.position.set(wx, ZONES_GEO.stage.deckY + 0.14, 2.65);
      wedge.rotation.x = -0.35;
      safeShadowProps(wedge, true, false);
      stageGroup.add(wedge);
    }
    const tubeAmp = new THREE.Mesh(
      new THREE.BoxGeometry(0.88, 0.68, 0.36),
      new THREE.MeshStandardMaterial({ color: 0x292524, roughness: 0.55 })
    );
    tubeAmp.position.set(-1.9, ZONES_GEO.stage.deckY + 0.34, -1.35);
    safeShadowProps(tubeAmp, true, true);
    stageGroup.add(tubeAmp);

    loadGlbOnce(MODEL_URLS.stageCanopy).then((gltf) => {
      if (!gltf?.scene || state.disposed) return;
      const canopyClone = gltf.scene.clone(true);
      customizeMeshMaterials(canopyClone, (mat) => {
        if (String(mat.name || '') === 'accent' && mat.emissive) {
          mat.emissive.setHex(0xf59e0b);
          mat.emissiveIntensity = 0.65;
        }
      });
      const canopyObj = normalizeModelToGround(canopyClone, { targetSpan: 9.6, castShadow: true, receiveShadow: false });
      canopyObj.position.set(0, 4.28, 0);
      stageGroup.add(canopyObj);
    });

    // Mira's guitar on stand (`guitar.glb`) right on stage!
    placeGlbProp({
      url: MODEL_URLS.guitar,
      x: ZONES_GEO.stage.x + 1.35,
      y: ZONES_GEO.stage.deckY,
      z: ZONES_GEO.stage.z - 0.35,
      rotY: -0.38,
      targetHeight: 1.18
    });

    // Warm Amber & Violet Stage Spotlights reflecting across Monsoon Lake
    const stageAmberSpot = addWarmPointLight(ZONES_GEO.stage.x - 1.2, 4.1, ZONES_GEO.stage.z + 0.5, 0xf59e0b, 2.85, 22);
    const stageVioletSpot = addWarmPointLight(ZONES_GEO.stage.x + 1.8, 4.1, ZONES_GEO.stage.z - 0.6, 0xc084fc, 2.15, 20);
    if (stageAmberSpot) stageSpotLights.push(stageAmberSpot);
    if (stageVioletSpot) stageSpotLights.push(stageVioletSpot);

    // Sleek Glass-and-Steel H4cker Control Tent ({ x: 5.4, z: -22.2 }) alongside the Stage
    const buildControlTent = () => {
      const { x, z, w, d } = ZONES_GEO.controlTent;
      const h = 4.45;
      const g = new THREE.Group();
      g.position.set(x, 0, z);

      const deck = new THREE.Mesh(new THREE.BoxGeometry(w, 0.14, d), slateFloorMat);
      deck.position.y = 0.10;
      safeShadowProps(deck, false, true);
      g.add(deck);

      const halfW = w * 0.5 - 0.2;
      const halfD = d * 0.5 - 0.2;
      for (const [cx, cz] of [[-halfW, -halfD], [halfW, -halfD], [-halfW, halfD], [halfW, halfD], [0, -halfD], [-halfW, 0], [halfW, 0]]) {
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.20, h, 0.20), bronzeSteelMat);
        col.position.set(cx, h * 0.5 + 0.1, cz);
        safeShadowProps(col, true, true);
        g.add(col);
      }

      const roofFascia = new THREE.Mesh(new THREE.BoxGeometry(w + 1.2, 0.26, d + 1.2), bronzeSteelMat);
      roofFascia.position.y = h + 0.12;
      safeShadowProps(roofFascia, true, true);
      g.add(roofFascia);

      const tentRidge = new THREE.Mesh(
        new THREE.ConeGeometry(Math.max(w, d) * 0.58, 1.15, 4),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55, metalness: 0.25 })
      );
      tentRidge.rotation.y = Math.PI * 0.25;
      tentRidge.scale.set(w / Math.max(w, d), 1.0, d / Math.max(w, d));
      tentRidge.position.y = h + 0.80;
      safeShadowProps(tentRidge, true, false);
      g.add(tentRidge);

      const cyanReveal = new THREE.Mesh(
        new THREE.BoxGeometry(w + 1.24, 0.032, d + 1.24),
        new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x06b6d4, emissiveIntensity: 0.75, roughness: 0.25 })
      );
      cyanReveal.position.y = h + 0.24;
      g.add(cyanReveal);

      const downlightMat = new THREE.MeshStandardMaterial({
        color: 0xe0f2fe,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.95,
        roughness: 0.2
      });
      pavilionDownlightMats.push(downlightMat);
      for (const sz of [-d * 0.22, d * 0.22]) {
        const strip = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, 0.025, 0.08), downlightMat);
        strip.position.set(0, h - 0.02, sz);
        g.add(strip);
      }

      // Glass curtain walls on north, east, and partial west sides (open to south plaza)
      const addGlassWall = (span, wx, wz, ry) => {
        const pane = new THREE.Mesh(new THREE.PlaneGeometry(span - 0.3, h - 0.24), curtainGlassMat);
        pane.position.set(wx, 0.16 + (h - 0.24) * 0.5, wz);
        pane.rotation.y = ry;
        g.add(pane);
      };
      addGlassWall(w - 0.2, 0, -halfD, 0);
      addGlassWall(d - 0.2, halfW, 0, Math.PI * 0.5);
      addGlassWall(d * 0.55, -halfW, -d * 0.2, Math.PI * 0.5);

      scene.add(g);
      addWarmPointLight(x, h - 0.45, z, 0x7dd3fc, 2.1, 16);
    };
    buildControlTent();

    const makeScreenMutator = (screenHex) => {
      const col = new THREE.Color(screenHex);
      return (mat) => {
        const mName = String(mat.name || '').toLowerCase();
        if (mName.includes('screen')) {
          mat.color?.setHex?.(0x07101d);
          if (mat.emissive) {
            mat.emissive.copy(col);
            mat.emissiveIntensity = 0.85;
          }
          mat.roughness = 0.14;
        } else if (mName.includes('accent')) {
          if (mat.emissive) {
            mat.emissive.copy(col);
            mat.emissiveIntensity = 0.55;
          }
        }
      };
    };

    const buildTechWorkstation = ({ x, z, rotY = 0, monitorOffsets = [-0.38, 0.38], laptopOffset = { x: 0, z: 0.22 }, screenHex = 0x38bdf8 }) => {
      const floorY = getSurfaceElevation(x, z);
      const group = new THREE.Group();
      group.position.set(x, floorY, z);
      group.rotation.y = rotY;
      scene.add(group);

      const screenMutator = makeScreenMutator(screenHex);

      loadGlbOnce(MODEL_URLS.desk).then((gltf) => {
        if (!gltf?.scene || state.disposed) return;
        group.add(normalizeModelToGround(gltf.scene.clone(true), { targetHeight: 0.76 }));
      });

      loadGlbOnce(MODEL_URLS.monitor).then((gltf) => {
        if (!gltf?.scene || state.disposed) return;
        for (const mx of monitorOffsets) {
          const monClone = gltf.scene.clone(true);
          customizeMeshMaterials(monClone, screenMutator);
          const monObj = normalizeModelToGround(monClone, { targetHeight: 0.52, castShadow: true, receiveShadow: false });
          monObj.position.set(mx, 0.76, -0.14);
          monObj.rotation.y = -mx * 0.28;
          group.add(monObj);
        }
      });

      if (laptopOffset) {
        loadGlbOnce(MODEL_URLS.laptop).then((gltf) => {
          if (!gltf?.scene || state.disposed) return;
          const lapClone = gltf.scene.clone(true);
          customizeMeshMaterials(lapClone, screenMutator);
          const lapObj = normalizeModelToGround(lapClone, { targetHeight: 0.24, castShadow: false, receiveShadow: false });
          lapObj.position.set(laptopOffset.x, 0.76, laptopOffset.z);
          lapObj.rotation.y = laptopOffset.rotY || 0;
          group.add(lapObj);
        });
      }
    };

    // 4 Glowing 42U `server_rack.glb` H4cker Stacks + War-Deck Consoles inside Control Tent
    for (let i = 0; i < 4; i++) {
      placeGlbProp({
        url: MODEL_URLS.serverRack,
        x: 3.1 + i * 1.22,
        z: -25.4,
        rotY: 0,
        targetHeight: 2.22,
        materialMutator: makeScreenMutator(i % 2 === 0 ? 0x22d3ee : 0x10b981)
      });
    }
    buildTechWorkstation({
      x: 3.65,
      z: -22.8,
      rotY: 0.14,
      monitorOffsets: [-0.40, 0.40],
      laptopOffset: { x: 0.05, z: 0.22 },
      screenHex: 0x22d3ee
    });
    buildTechWorkstation({
      x: 7.45,
      z: -22.8,
      rotY: -0.18,
      monitorOffsets: [-0.38, 0.38],
      laptopOffset: { x: -0.05, z: 0.22 },
      screenHex: 0x34d399
    });

    // Ira's Pontoon Ledger Terminal Workstation ({ x: -22.2, z: -9.8 })
    buildTechWorkstation({
      x: -22.2,
      z: -9.8,
      rotY: 0.22,
      monitorOffsets: [-0.36, 0.36],
      laptopOffset: { x: 0.02, z: 0.22 },
      screenHex: 0x38bdf8
    });

    /* ---------------------------------------------------------------------- */
    /* 5. North Gate & Jungle Ridge Relay ({ x: 20, z: -8 })                  */
    /* ---------------------------------------------------------------------- */
    const gateGroup = new THREE.Group();
    gateGroup.position.set(ZONES_GEO.northGate.x, 0, ZONES_GEO.northGate.z);
    scene.add(gateGroup);

    const gateSlab = new THREE.Mesh(
      new THREE.BoxGeometry(ZONES_GEO.northGate.w, ZONES_GEO.northGate.deckY, ZONES_GEO.northGate.d),
      stonePlazaMat
    );
    gateSlab.position.y = ZONES_GEO.northGate.deckY * 0.5;
    safeShadowProps(gateSlab, true, true);
    gateGroup.add(gateSlab);

    // Festival Admission Archway
    for (const gx of [-3.4, 3.4]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.42, 4.6, 0.42), bronzeSteelMat);
      pillar.position.set(gx, 2.4, 1.8);
      safeShadowProps(pillar, true, true);
      gateGroup.add(pillar);
    }
    const archHeader = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.72, 0.56), cedarDeckMat);
    archHeader.position.set(0, 4.55, 1.8);
    safeShadowProps(archHeader, true, true);
    gateGroup.add(archHeader);

    const gateSignTex = createWoodSignTexture(
      'MONSOON LAKE · NORTH ADMISSION GATE',
      'WRISTBAND SYNC & OFFLINE TOKEN SCANNERS',
      loadedTextures
    );
    const gateBanner = new THREE.Mesh(
      new THREE.PlaneGeometry(6.8, 0.62),
      new THREE.MeshStandardMaterial({
        color: gateSignTex ? 0xffffff : 0x3b2212,
        map: gateSignTex || null,
        roughness: 0.55
      })
    );
    gateBanner.position.set(0, 4.55, 2.09);
    gateGroup.add(gateBanner);

    // Dual RFID/QR Scanner Pylons + Crowd Barrier Lanes
    const scannerGlowMat = new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.15,
      roughness: 0.2
    });
    for (const sx of [-1.35, 1.35]) {
      const scannerPed = new THREE.Mesh(new THREE.BoxGeometry(0.36, 1.18, 0.36), bronzeSteelMat);
      scannerPed.position.set(sx, 0.71, 1.8);
      safeShadowProps(scannerPed, true, true);
      gateGroup.add(scannerPed);

      const scannerOrb = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.08, 18), scannerGlowMat);
      scannerOrb.position.set(sx, 1.33, 1.8);
      gateGroup.add(scannerOrb);
    }

    for (const laneX of [-2.8, 0.0, 2.8]) {
      for (const lz of [2.8, 4.4]) {
        const stanchion = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.92, 10), bronzeSteelMat);
        stanchion.position.set(laneX, 0.58, lz);
        gateGroup.add(stanchion);
      }
      const barrierBelt = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.09, 1.6), shawlMatFallback(0xd97706));
      barrierBelt.position.set(laneX, 0.92, 3.6);
      gateGroup.add(barrierBelt);
    }

    function shawlMatFallback(hex) {
      return new THREE.MeshStandardMaterial({ color: hex, roughness: 0.65 });
    }

    // Kabir's North Gate Ops Desk
    buildTechWorkstation({
      x: 22.4,
      z: -10.2,
      rotY: -0.18,
      monitorOffsets: [-0.38, 0.38],
      laptopOffset: { x: 0, z: 0.22 },
      screenHex: 0xfbbf24
    });

    // Tall Jungle Ridge Radio/Fiber Relay Tower Mast ({ x: 25.4, z: -12.6 }) with Pulsing Red/Amber WAN-Fault Beacon!
    const relayTower = new THREE.Group();
    relayTower.position.set(25.4, ZONES_GEO.northGate.deckY, -12.6);
    scene.add(relayTower);

    for (const [mx, mz] of [[-0.55, -0.55], [0.55, -0.55], [-0.55, 0.55], [0.55, 0.55]]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.085, 13.4, 8), bronzeSteelMat);
      leg.position.set(mx * 0.72, 6.7, mz * 0.72);
      leg.rotation.z = mx * 0.045;
      leg.rotation.x = -mz * 0.045;
      safeShadowProps(leg, true, false);
      relayTower.add(leg);
    }
    for (let tier = 1; tier <= 5; tier++) {
      const w = 1.15 - tier * 0.13;
      const ring = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, w), bronzeSteelMat);
      ring.position.y = tier * 2.35;
      relayTower.add(ring);
    }
    // Microwave relay drum dish facing the valley
    const dish = new THREE.Mesh(
      new THREE.CylinderGeometry(0.52, 0.46, 0.26, 18),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35, metalness: 0.45 })
    );
    dish.rotation.x = Math.PI * 0.5;
    dish.rotation.z = 0.55;
    dish.position.set(-0.42, 9.8, 0.35);
    relayTower.add(dish);

    relayBeaconMat = new THREE.MeshStandardMaterial({
      color: 0xfef2f2,
      emissive: 0xef4444,
      emissiveIntensity: 2.4,
      roughness: 0.15
    });
    const beaconDome = new THREE.Mesh(new THREE.SphereGeometry(0.19, 14, 12), relayBeaconMat);
    beaconDome.position.set(0, 13.65, 0);
    relayTower.add(beaconDome);

    if (typeof THREE.PointLight === 'function') {
      relayBeaconLight = new THREE.PointLight(0xef4444, 2.2, 22, 1.6);
      relayBeaconLight.position.set(25.4, 13.85, -12.6);
      scene.add(relayBeaconLight);
    }
    addWarmPointLight(20.0, 3.6, -7.2, 0xffbe76, 1.95, 16);

    /* ---------------------------------------------------------------------- */
    /* 6. Glowing Fiber-Optic Floor Conduits (Bazaar → Pontoon → Gate → Tent) */
    /* ---------------------------------------------------------------------- */
    const conduitHousingMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.42,
      metalness: 0.65
    });

    FIBER_TRUNKS.forEach((trunk, tIdx) => {
      const coreMat = new THREE.MeshStandardMaterial({
        color: 0x22d3ee,
        emissive: tIdx % 2 === 0 ? 0x06b6d4 : 0x10b981,
        emissiveIntensity: 1.15,
        roughness: 0.2,
        transparent: true,
        opacity: 0.92
      });
      const pulseMat = new THREE.MeshBasicMaterial({
        color: 0xa7f3d0,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
        blending: SAFE_ADDITIVE_BLENDING
      });

      const segments = [];
      let totalLen = 0;
      for (let i = 0; i < trunk.points.length - 1; i++) {
        const [x1, z1] = trunk.points[i];
        const [x2, z2] = trunk.points[i + 1];
        const y1 = Math.max(0.02, getSurfaceElevation(x1, z1) + 0.022);
        const y2 = Math.max(0.02, getSurfaceElevation(x2, z2) + 0.022);
        const segLen = Math.hypot(x2 - x1, z2 - z1);
        const midX = (x1 + x2) * 0.5;
        const midY = (y1 + y2) * 0.5;
        const midZ = (z1 + z2) * 0.5;
        const yaw = Math.atan2(x2 - x1, z2 - z1);

        const tray = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.022, segLen + 0.08), conduitHousingMat);
        tray.position.set(midX, midY - 0.006, midZ);
        tray.rotation.y = yaw;
        scene.add(tray);

        const fiberLine = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.026, segLen + 0.04), coreMat);
        fiberLine.position.set(midX, midY + 0.008, midZ);
        fiberLine.rotation.y = yaw;
        scene.add(fiberLine);

        segments.push({ x1, y1, z1, x2, y2, z2, len: segLen, startDist: totalLen });
        totalLen += segLen;
      }

      const pulses = [];
      for (let p = 0; p < 3; p++) {
        const pMesh = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), pulseMat);
        pMesh.scale.set(0.85, 0.55, 2.2);
        scene.add(pMesh);
        pulses.push({ mesh: pMesh, offset: p / 3 });
      }

      fiberTrunkVisuals.push({
        id: trunk.id,
        matchKeys: trunk.matchKeys,
        coreMat,
        pulseMat,
        segments,
        totalLen: Math.max(0.1, totalLen),
        pulses,
        defaultHex: tIdx % 2 === 0 ? 0x06b6d4 : 0x10b981
      });
    });

    /* ---------------------------------------------------------------------- */
    /* 7. Banyan Trees, Cafe Sets, Benches, Planters & Monsoon Flora          */
    /* ---------------------------------------------------------------------- */
    const banyanSpecs = [
      { x: -6.8, z: 6.8, h: 7.4, rot: 0.4 },
      { x: 11.4, z: 5.4, h: 6.9, rot: 2.2 }
    ];
    banyanSpecs.forEach((b, idx) => {
      const anchor = placeGlbProp({
        url: MODEL_URLS.banyanTree,
        x: b.x,
        z: b.z,
        rotY: b.rot,
        targetHeight: b.h
      });
      swayingTrees.push({ group: anchor, phase: idx * 1.1 });
      addWarmPointLight(b.x + 1.2, 2.6, b.z - 0.8, 0xffbe76, 1.4, 12);
    });

    const benchCoords = [
      [-4.2, 1.4, 0.78],
      [4.4, 6.8, -0.68],
      [0.0, 11.8, Math.PI],
      [-8.8, 0.8, 1.35],
      [10.4, -3.8, -0.46]
    ];
    for (const [bx, bz, brot] of benchCoords) {
      placeGlbProp({ url: MODEL_URLS.bench, x: bx, z: bz, rotY: brot, targetHeight: 0.85 });
    }

    const cafeCoords = [
      [3.2, 4.8, -0.4],
      [7.6, 3.6, -0.6],
      [-7.2, 2.6, 0.5]
    ];
    for (const [cx, cz, crot] of cafeCoords) {
      placeGlbProp({ url: MODEL_URLS.cafeSet, x: cx, z: cz, rotY: crot, targetHeight: 0.95 });
    }

    const planterCoords = [
      [-9.2, -5.8, Math.PI * 0.5],
      [-9.2, -10.2, Math.PI * 0.5],
      [12.8, -4.4, -Math.PI * 0.5],
      [12.8, -11.6, -Math.PI * 0.5],
      [-3.8, -16.2, 0],
      [3.8, -16.2, 0],
      [-2.6, 13.8, 0],
      [2.6, 13.8, 0]
    ];
    for (const [px, pz, prot] of planterCoords) {
      placeGlbProp({ url: MODEL_URLS.planter, x: px, z: pz, rotY: prot, targetHeight: 0.9 });
    }

    const treeSpecs = [
      { url: MODEL_URLS.treeBlossom, h: 5.0, x: -8.6, z: 12.2 },
      { url: MODEL_URLS.treeBlossom, h: 5.1, x: 10.6, z: 11.2 },
      { url: MODEL_URLS.treeBlossom, h: 4.9, x: 9.8, z: -13.8 },
      { url: MODEL_URLS.treeCypress, h: 5.8, x: 13.8, z: 1.8 },
      { url: MODEL_URLS.treeCypress, h: 5.7, x: -6.4, z: 16.8 },
      { url: MODEL_URLS.treeCypress, h: 5.8, x: 7.4, z: 16.8 },
      { url: MODEL_URLS.treeCypress, h: 6.0, x: 13.4, z: -17.6 },
      { url: MODEL_URLS.treePine, h: 6.8, x: 28.5, z: 2.5 },
      { url: MODEL_URLS.treePine, h: 7.0, x: 28.5, z: -16.8 },
      { url: MODEL_URLS.treePine, h: 6.9, x: -14.5, z: -29.5 },
      { url: MODEL_URLS.treePine, h: 7.1, x: 16.5, z: -28.8 },
      { url: MODEL_URLS.treePine, h: 6.8, x: 19.5, z: 15.2 },
      { url: MODEL_URLS.treePine, h: 7.2, x: 31.5, z: -7.5 },
      { url: MODEL_URLS.treePine, h: 7.3, x: 0.0, z: -31.8 },
      { url: MODEL_URLS.treePine, h: 7.0, x: -7.2, z: -30.5 }
    ];
    treeSpecs.forEach((spec, idx) => {
      const scaleJitter = 0.94 + (idx % 5) * 0.035;
      const treeAnchor = placeGlbProp({
        url: spec.url,
        x: spec.x,
        z: spec.z,
        rotY: (idx * 1.37) % (Math.PI * 2),
        targetHeight: spec.h * scaleJitter
      });
      swayingTrees.push({ group: treeAnchor, phase: idx * 0.65 + 0.4 });
    });

    const rhodoCoords = [
      [-8.8, 9.6], [12.2, 8.2], [15.2, -1.8],
      [26.8, -3.2], [26.8, -13.2],
      [-11.8, -21.5], [12.4, -21.5], [-8.8, -28.2], [9.2, -28.2],
      [-4.4, 17.2], [6.4, 17.4]
    ];
    rhodoCoords.forEach(([rx, rz], idx) => {
      placeGlbProp({
        url: MODEL_URLS.shrubRhodo,
        x: rx,
        z: rz,
        rotY: idx * 1.1,
        targetHeight: 1.15 + (idx % 3) * 0.08
      });
    });

    // Warm Pathway Bollards
    const bollardCoords = [
      [-2.35, 15.2], [2.35, 15.2],
      [-2.35, 9.6], [2.35, 9.6],
      [-7.6, -5.2], [9.6, -2.2],
      [-2.35, -11.5], [2.35, -11.5]
    ];
    for (const [lx, lz] of bollardCoords) {
      const by = getSurfaceElevation(lx, lz);
      const bollard = new THREE.Group();
      bollard.position.set(lx, by, lz);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.095, 0.92, 16), bronzeSteelMat);
      body.position.y = 0.46;
      safeShadowProps(body, true, true);
      bollard.add(body);

      const lensMat = new THREE.MeshStandardMaterial({
        color: 0xfef3c7,
        emissive: 0xfbbf24,
        emissiveIntensity: 1.65,
        roughness: 0.2
      });
      bollardLightMats.push(lensMat);
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.11, 16), lensMat);
      lens.position.y = 0.84;
      bollard.add(lens);

      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.092, 0.05, 16), bronzeSteelMat);
      cap.position.y = 0.92;
      bollard.add(cap);
      scene.add(bollard);
    }

    // Golden Trace Lens Vertical Guide Beam
    traceLensGroup = new THREE.Group();
    traceLensGroup.visible = false;

    traceLensOuterMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: SAFE_ADDITIVE_BLENDING
    });
    const outerBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.44, 15, 28, 1, true), traceLensOuterMat);
    outerBeam.position.y = 7.5;
    traceLensGroup.add(outerBeam);

    traceLensCoreMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.48,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: SAFE_ADDITIVE_BLENDING
    });
    const coreBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.065, 15, 16, 1, true), traceLensCoreMat);
    coreBeam.position.y = 7.5;
    traceLensGroup.add(coreBeam);

    traceLensRingMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: SAFE_ADDITIVE_BLENDING
    });
    const lensGroundRing = new THREE.Mesh(new THREE.RingGeometry(0.98, 1.14, 48), traceLensRingMat);
    lensGroundRing.rotation.x = -Math.PI / 2;
    lensGroundRing.position.y = 0.025;
    traceLensGroup.add(lensGroundRing);
    scene.add(traceLensGroup);

    // Player Human Rig (100% realistic diverse human — ZERO robots!)
    playerRig = buildHumanRig({
      id: 'player',
      index: 0,
      outfitColor: '#1e293b',
      accentColor: '#38bdf8',
      phaseOffset: 0
    });
    playerRig.root.position.set(state.player.x, state.player.y, state.player.z);
    playerRig.root.rotation.y = state.player.yaw;
    scene.add(playerRig.root);
  }
  // Sleek Architectural Station Halo Rings + Slim Glass-Edge Wayfinding Pylons
  const pylonOffsets = {
    merchant_kiosk: { dx: 1.05, dz: 0.15, rotY: -0.25 },
    chai_till: { dx: 1.05, dz: 0.2, rotY: -0.2 },
    kafka_rack: { dx: 1.35, dz: 0.15, rotY: 0.2 },
    pontoon_ledger: { dx: 1.35, dz: 0.15, rotY: 0.2 },
    gateway_trace: { dx: -1.35, dz: 0.15, rotY: -0.2 },
    north_gate_scanner: { dx: -1.35, dz: 0.15, rotY: -0.2 },
    ledger_console: { dx: 1.35, dz: 0.2, rotY: 0.15 },
    mitigation_deck: { dx: 1.85, dz: 0.2, rotY: -0.2 },
    control_tent_deck: { dx: 1.65, dz: 0.2, rotY: -0.2 }
  };

  stations.forEach((st) => {
    let innerHaloMat = null;
    let outerHaloMat = null;
    let pylonEdgeMat = null;

    if (state.webgl) {
      const floorY = getSurfaceElevation(st.position.x, st.position.z);
      const g = new THREE.Group();
      g.position.set(st.position.x, floorY, st.position.z);

      innerHaloMat = new THREE.MeshBasicMaterial({
        color: st.markerColor || '#38bdf8',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.46,
        depthWrite: false
      });
      const innerHalo = new THREE.Mesh(new THREE.RingGeometry(0.76, 0.85, 48), innerHaloMat);
      innerHalo.rotation.x = -Math.PI / 2;
      innerHalo.position.y = 0.015;
      g.add(innerHalo);

      outerHaloMat = new THREE.MeshBasicMaterial({
        color: st.markerColor || '#38bdf8',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.22,
        depthWrite: false
      });
      const outerHalo = new THREE.Mesh(new THREE.RingGeometry(0.92, 0.96, 48), outerHaloMat);
      outerHalo.rotation.x = -Math.PI / 2;
      outerHalo.position.y = 0.014;
      g.add(outerHalo);

      const pOff = pylonOffsets[st.id] || { dx: 1.15, dz: 0.1, rotY: 0 };
      const pylon = new THREE.Group();
      pylon.position.set(pOff.dx, 0, pOff.dz);
      pylon.rotation.y = pOff.rotY;

      const pylonBase = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.05, 0.18),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.78 })
      );
      pylonBase.position.y = 0.025;
      safeShadowProps(pylonBase, true, true);
      pylon.add(pylonBase);

      const pylonSpine = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 1.34, 0.042),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.30, metalness: 0.75, envMapIntensity: 1.25 })
      );
      pylonSpine.position.y = 0.70;
      safeShadowProps(pylonSpine, true, true);
      pylon.add(pylonSpine);

      const frostedBlade = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 1.22, 0.016),
        new THREE.MeshPhysicalMaterial({
          color: 0xe2e8f0,
          roughness: 0.12,
          metalness: 0.08,
          transparent: true,
          opacity: 0.34,
          envMapIntensity: 1.6
        })
      );
      frostedBlade.position.set(0.02, 0.72, 0.024);
      pylon.add(frostedBlade);

      pylonEdgeMat = new THREE.MeshStandardMaterial({
        color: st.markerColor || '#38bdf8',
        emissive: st.markerColor || '#38bdf8',
        emissiveIntensity: 0.95,
        roughness: 0.2
      });
      const edgeStripL = new THREE.Mesh(new THREE.BoxGeometry(0.016, 1.22, 0.048), pylonEdgeMat);
      edgeStripL.position.set(-0.115, 0.72, 0);
      const edgeStripR = new THREE.Mesh(new THREE.BoxGeometry(0.016, 1.22, 0.048), pylonEdgeMat);
      edgeStripR.position.set(0.115, 0.72, 0);
      pylon.add(edgeStripL, edgeStripR);

      g.add(pylon);
      scene.add(g);
      stationIndicators.set(st.id, { innerHaloMat, outerHaloMat, pylonEdgeMat });
    }

    const label = registerLabel(
      st.id,
      st.name,
      st.kind === 'command_deck' ? 'CONTROL TENT' : 'TERMINAL',
      st.markerColor || '#38bdf8',
      () => ({ x: st.position.x, y: getSurfaceElevation(st.position.x, st.position.z) + 2.15, z: st.position.z })
    );

    interactables.push({
      id: st.id,
      type: 'station',
      data: st,
      radius: 3.1,
      prompt: `🔍 ${st.promptLabel || st.name}`,
      getPos: () => st.position,
      setHighlight: (on) => {
        label.el.classList.toggle('is-near', on);
        if (innerHaloMat) innerHaloMat.opacity = on ? 0.88 : 0.46;
        if (outerHaloMat) outerHaloMat.opacity = on ? 0.48 : 0.22;
        if (pylonEdgeMat) pylonEdgeMat.emissiveIntensity = on ? 1.55 : 0.95;
      }
    });
  });

  // Specialist Human NPCs (100% diverse realistic humans via `buildHumanRig` — ZERO robots!)
  specialists.forEach((sp, idx) => {
    let rig = null;
    const baseY = getSurfaceElevation(sp.position.x, sp.position.z);
    if (state.webgl) {
      rig = buildHumanRig({
        id: sp.id || sp.name,
        index: idx,
        appearance: sp.appearance || sp,
        outfitColor: sp.outfitColor,
        accentColor: sp.accentColor,
        phaseOffset: 0.7 + idx * 1.15
      });
      rig.root.position.set(sp.position.x, baseY, sp.position.z);
      rig.root.rotation.y = sp.facingYaw ?? 0;
      scene.add(rig.root);
    }

    const label = registerLabel(
      sp.id,
      sp.name,
      sp.badge,
      sp.accentColor,
      () => ({ x: sp.position.x, y: baseY + 2.02, z: sp.position.z })
    );
    state.specialistBadges.set(sp.id, label.el);

    interactables.push({
      id: sp.id,
      type: 'specialist',
      data: sp,
      rig,
      baseY,
      radius: 2.9,
      prompt: `💬 Talk to ${sp.name}${sp.badge ? ` (${sp.badge})` : ''}`,
      getPos: () => sp.position,
      setHighlight: (on) => {
        label.el.classList.toggle('is-near', on);
        if (rig?.ringMat) rig.ringMat.opacity = on ? 0.82 : 0.0;
      }
    });
  });

  // Lakeside Dogs (`dog_lab.glb` for Biscuit, `dog_golden.glb` for Mochi)
  (wildlife.dogs || []).forEach((dog, idx) => {
    const pos = { x: dog.home.x, z: dog.home.z };
    const isBiscuit = dog.id === 'biscuit' || idx === 0;
    const targetHeight = isBiscuit ? 0.68 : 0.52;
    const modelUrl = isBiscuit ? MODEL_URLS.dogLab : MODEL_URLS.dogGolden;

    let rig = null;
    if (state.webgl) {
      rig = createAnimalStandIn({ coatColor: dog.coatColor, height: targetHeight });
      rig.root.position.set(pos.x, getSurfaceElevation(pos.x, pos.z), pos.z);
      scene.add(rig.root);

      loadGlbOnce(modelUrl).then((gltf) => {
        if (!gltf?.scene || state.disposed || !rig) return;
        const normalized = normalizeModelToGround(gltf.scene.clone(true), {
          targetHeight,
          castShadow: true,
          receiveShadow: true
        });
        rig.placeholder.visible = false;
        rig.animGroup.add(normalized);
      });
    }

    const label = registerLabel(
      dog.id,
      `${dog.name} 🐕`,
      'LAKESIDE DOG',
      '#fde047',
      () => ({ x: pos.x, y: getSurfaceElevation(pos.x, pos.z) + targetHeight + 0.42, z: pos.z })
    );

    const entity = {
      data: dog,
      pos,
      yaw: idx * 1.8,
      targetX: dog.home.x,
      targetZ: dog.home.z,
      waitTimer: 3.5,
      happyTimer: 0,
      isMoving: false,
      rig
    };
    dogEntities.push(entity);

    interactables.push({
      id: dog.id,
      type: 'pet',
      data: dog,
      entity,
      radius: 2.5,
      prompt: `🐾 Pet ${dog.name}`,
      getPos: () => entity.pos,
      setHighlight: (on) => {
        label.el.classList.toggle('is-near', on);
        if (rig?.ringMat) rig.ringMat.opacity = on ? 0.85 : 0;
      }
    });
  });

  // Lakeside Cats (`cat_calico.glb` for Pixel, `cat_tuxedo.glb` for Nimbus)
  (wildlife.cats || []).forEach((cat, idx) => {
    const pos = { x: cat.position.x, z: cat.position.z };
    const isCalico = cat.id === 'pixel' || idx === 0;
    const targetHeight = 0.36;
    const modelUrl = isCalico ? MODEL_URLS.catCalico : MODEL_URLS.catTuxedo;

    let rig = null;
    if (state.webgl) {
      rig = createAnimalStandIn({ coatColor: cat.coatColor, height: targetHeight });
      rig.root.position.set(pos.x, getSurfaceElevation(pos.x, pos.z), pos.z);
      rig.root.rotation.y = idx === 0 ? 0.65 : 1.15;
      scene.add(rig.root);

      loadGlbOnce(modelUrl).then((gltf) => {
        if (!gltf?.scene || state.disposed || !rig) return;
        const normalized = normalizeModelToGround(gltf.scene.clone(true), {
          targetHeight,
          castShadow: true,
          receiveShadow: true
        });
        rig.placeholder.visible = false;
        rig.animGroup.add(normalized);
      });
    }

    const label = registerLabel(
      cat.id,
      `${cat.name} 🐈`,
      'LAKESIDE CAT',
      '#fbcfe8',
      () => ({ x: pos.x, y: getSurfaceElevation(pos.x, pos.z) + 0.82, z: pos.z })
    );

    const entity = { data: cat, pos, baseYaw: idx === 0 ? 0.65 : 1.15, happyTimer: 0, rig };
    catEntities.push(entity);

    interactables.push({
      id: cat.id,
      type: 'pet',
      data: cat,
      entity,
      radius: 2.4,
      prompt: `🐾 Pet ${cat.name}`,
      getPos: () => entity.pos,
      setHighlight: (on) => {
        label.el.classList.toggle('is-near', on);
        if (rig?.ringMat) rig.ringMat.opacity = on ? 0.85 : 0;
      }
    });
  });

  // Soaring Lake Birds (`bird_stork.glb` circling over Monsoon Lake)
  if (state.webgl) {
    const birdSpecs = (wildlife.birds && wildlife.birds.length > 0)
      ? wildlife.birds
      : [
          { orbitCenter: { x: -24, y: 11.5, z: -12 }, radius: 11.5, speed: 0.34, phase: 0.2 },
          { orbitCenter: { x: -28, y: 13.2, z: -18 }, radius: 13.0, speed: 0.29, phase: 2.3 },
          { orbitCenter: { x: -21, y: 10.4, z: -4 }, radius: 9.8, speed: 0.38, phase: 4.1 }
        ];

    birdSpecs.forEach((b, idx) => {
      const birdRig = createBirdStandIn();
      scene.add(birdRig.root);
      birdEntities.push({ data: b, idx, ...birdRig });
    });

    loadGlbOnce(MODEL_URLS.birdStork).then((gltf) => {
      if (!gltf?.scene || state.disposed) return;
      const flyClip = (gltf.animations || []).find((a) => a.name === 'storkFly_B_') || gltf.animations?.[0] || null;
      birdEntities.forEach((bEnt) => {
        try {
          const birdClone = gltf.scene.clone(true);
          const normalized = normalizeModelToGround(birdClone, {
            targetSpan: 1.15,
            castShadow: false,
            receiveShadow: false
          });
          bEnt.placeholder.visible = false;
          bEnt.modelSlot.add(normalized);
          if (flyClip && typeof THREE.AnimationMixer === 'function') {
            const mixer = new THREE.AnimationMixer(birdClone);
            const action = mixer.clipAction(flyClip);
            action.setEffectiveTimeScale?.(0.88 + (bEnt.idx % 4) * 0.08);
            action.play?.();
            mixer.update?.(bEnt.data.phase || bEnt.idx * 0.55);
            bEnt.mixer = mixer;
          }
        } catch (_) {}
      });
    });
  }

  // Festival Crew Friends (`squadBots` rendered as 100% realistic humans via `buildHumanRig` — ZERO robots!)
  squadBots.forEach((bot, index) => {
    const pos = { x: bot.startPos.x, z: bot.startPos.z };
    let rig = null;
    if (state.webgl) {
      rig = buildHumanRig({
        id: bot.id || bot.name,
        index: index + 3,
        appearance: bot.appearance || bot,
        outfitColor: bot.outfitColor || null,
        accentColor: bot.color,
        phaseOffset: 2.1 + index * 0.9
      });
      rig.root.position.set(pos.x, getSurfaceElevation(pos.x, pos.z), pos.z);
      scene.add(rig.root);
    }

    const label = registerLabel(
      bot.id,
      bot.name,
      bot.badge || 'CREW',
      bot.color,
      () => ({ x: pos.x, y: getSurfaceElevation(pos.x, pos.z) + 2.02, z: pos.z })
    );

    const botEntity = {
      index,
      data: bot,
      pos,
      yaw: 0,
      wpIndex: 0,
      dwellRemaining: 3 + index * 2.5,
      hasAnnouncedWp: false,
      active: index < state.activeBotCount,
      rig,
      label
    };
    botEntities.push(botEntity);

    interactables.push({
      id: bot.id,
      type: 'bot',
      data: bot,
      rig,
      botEntity,
      radius: 2.6,
      prompt: `🙌 Check in with ${bot.name}`,
      getPos: () => botEntity.pos,
      isEnabled: () => botEntity.active,
      setHighlight: (on) => {
        label.el.classList.toggle('is-near', on);
        if (rig?.ringMat) rig.ringMat.opacity = on ? 0.82 : 0;
      }
    });
  });

  let sharedSparkleGeo = null;
  function spawnGoldenSparkles(x, z) {
    if (!state.webgl || !scene) return;
    const baseY = getSurfaceElevation(x, z);
    if (!sharedSparkleGeo) sharedSparkleGeo = new THREE.SphereGeometry(0.032, 8, 8);
    const geo = sharedSparkleGeo;
    for (let i = 0; i < 8; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xfde68a : 0xfbbf24,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
        blending: SAFE_ADDITIVE_BLENDING
      });
      const mote = new THREE.Mesh(geo, mat);
      const ang = (i / 8) * Math.PI * 2 + Math.random() * 0.4;
      const rad = 0.16 + Math.random() * 0.28;
      mote.position.set(x + Math.cos(ang) * rad, baseY + 0.45 + (i % 3) * 0.12, z + Math.sin(ang) * rad);
      scene.add(mote);
      goldenSparkles.push({
        mesh: mote,
        baseX: x,
        baseZ: z,
        angle: ang,
        radius: rad,
        vy: 0.65 + Math.random() * 0.35,
        life: 1.15 + Math.random() * 0.25,
        maxLife: 1.4
      });
    }
  }

  // Pointer orbit & click-to-interact (disabled smoothly while cutscene camera director is active)
  let dragging = false;
  let dragMoved = false;
  let downX = 0;
  let downY = 0;
  let lastPtrX = 0;
  let lastPtrY = 0;
  let activePointerId = null;

  const targetCanvas = state.webgl ? renderer.domElement : fallbackCanvas;

  function onPointerDown(e) {
    if (e.button !== undefined && e.button !== 0) return;
    if (state.cutsceneShot) return;
    dragging = true;
    dragMoved = false;
    activePointerId = e.pointerId;
    downX = e.clientX;
    downY = e.clientY;
    lastPtrX = e.clientX;
    lastPtrY = e.clientY;
  }

  function onPointerMove(e) {
    if (!dragging || e.pointerId !== activePointerId || state.cutsceneShot) return;
    const dx = e.clientX - lastPtrX;
    const dy = e.clientY - lastPtrY;
    if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) dragMoved = true;
    lastPtrX = e.clientX;
    lastPtrY = e.clientY;
    state.camera.yaw -= dx * 0.0065;
    state.camera.pitch = clamp(state.camera.pitch + dy * 0.0045, 0.18, 1.02);
  }

  function onPointerUp(e) {
    if (e.pointerId !== activePointerId) return;
    const wasTap = dragging && !dragMoved;
    dragging = false;
    activePointerId = null;
    if (wasTap && state.nearestInteractable && !state.paused && !state.cutsceneShot) {
      if (state.nearestInteractable.type === 'specialist' || state.nearestInteractable.type === 'bot') {
        state.nearestInteractable.rig?.triggerAgree?.();
      }
      onInteract(state.nearestInteractable);
    }
  }

  function onWheel(e) {
    if (state.cutsceneShot) return;
    e.preventDefault();
    state.camera.distance = clamp(state.camera.distance + e.deltaY * 0.006, 4.8, 14.5);
  }

  targetCanvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  targetCanvas.addEventListener('wheel', onWheel, { passive: false });

  function onKeyDown(e) {
    if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    state.keys.add(e.code);
    if ((e.code === 'KeyE' || e.code === 'Space') && !state.paused && !state.cutsceneShot && state.nearestInteractable) {
      e.preventDefault();
      if (state.nearestInteractable.type === 'specialist' || state.nearestInteractable.type === 'bot') {
        state.nearestInteractable.rig?.triggerAgree?.();
      }
      onInteract(state.nearestInteractable);
    }
  }

  function onKeyUp(e) {
    state.keys.delete(e.code);
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  function onResize() {
    const w = container.clientWidth || window.innerWidth;
    const h = Math.max(1, container.clientHeight || window.innerHeight);
    if (state.webgl && camera && renderer) {
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    } else if (fallbackCanvas) {
      fallbackCanvas.width = w;
      fallbackCanvas.height = h;
    }
  }
  window.addEventListener('resize', onResize);
  onResize();

  let onBotCommsCallback = null;
  let onNearChangeCallback = null;

  function applyMood(mood) {
    const raw = String(mood || 'dusk').toLowerCase();
    const normalized = raw === 'sunrise'
      ? 'sunrise'
      : raw === 'golden'
        ? 'golden'
        : raw === 'twilight'
          ? 'twilight'
          : 'dusk';
    state.mood = normalized;
    if (!state.webgl || !scene) return;

    const sunlit = isSunlitMood(normalized);
    if (!sunlit) {
      // Indigo-Amber Monsoon Dusk (`twilight_dusk.hdr`)
      if (!hdriCache.has('dusk')) {
        scene.background = new THREE.Color(0x111a33);
      }
      if (scene.fog) {
        scene.fog.color?.setHex?.(0x101c30);
        scene.fog.density = 0.0092;
      }
      if (hemiLight) {
        hemiLight.color?.setHex?.(0x818cf8);
        hemiLight.groundColor?.setHex?.(0x1e1b2e);
        hemiLight.intensity = hdriCache.has('dusk') ? 0.44 : 0.68;
      }
      if (sunLight) {
        sunLight.color?.setHex?.(0xfdba74);
        sunLight.intensity = 1.05;
        sunLight.position?.set?.(-28, 28, -22);
      }
      if (renderer) renderer.toneMappingExposure = 1.04;
      warmPointLights.forEach((p) => { p.light.intensity = p.duskIntensity; });
      lanternLightMats.forEach((m) => { if (m.emissive) m.emissiveIntensity = 1.55; });
      pavilionDownlightMats.forEach((m) => { m.emissiveIntensity = 1.35; });
      bollardLightMats.forEach((m) => { m.emissiveIntensity = 1.65; });
      lakeReflectionOrbs.forEach((r) => { r.baseOpScale = 1.0; });
    } else {
      // Mission 3 Sunrise / Golden Clearing (`coastal_day.hdr`)
      if (!hdriCache.has('golden')) {
        scene.background = new THREE.Color(0xdbeafe);
      }
      if (scene.fog) {
        scene.fog.color?.setHex?.(0xcbd5e1);
        scene.fog.density = 0.0068;
      }
      if (hemiLight) {
        hemiLight.color?.setHex?.(0xfff7ed);
        hemiLight.groundColor?.setHex?.(0x334155);
        hemiLight.intensity = hdriCache.has('golden') ? 0.48 : 0.82;
      }
      if (sunLight) {
        sunLight.color?.setHex?.(0xffedd5);
        sunLight.intensity = 2.18;
        sunLight.position?.set?.(26, 38, 22);
      }
      if (renderer) renderer.toneMappingExposure = 1.02;
      warmPointLights.forEach((p) => { p.light.intensity = p.goldenIntensity; });
      lanternLightMats.forEach((m) => { if (m.emissive) m.emissiveIntensity = 0.35; });
      pavilionDownlightMats.forEach((m) => { m.emissiveIntensity = 0.48; });
      bollardLightMats.forEach((m) => { m.emissiveIntensity = 0.40; });
      lakeReflectionOrbs.forEach((r) => { r.baseOpScale = 0.38; });
    }

    applyHdriForMood(normalized);
  }

  // Apply default `'dusk'` mood on arrival!
  applyMood(state.mood);

  function setFamilyFriendly(enabled) {
    state.familyFriendly = Boolean(enabled);
    if (adultAmbienceGroup) adultAmbienceGroup.visible = !state.familyFriendly;
    if (familyAmbienceGroup) familyAmbienceGroup.visible = state.familyFriendly;
  }

  function isTrunkAlerted(trunk) {
    if (!state.packetAlert) return false;
    const alertStr = String(state.packetAlert).toLowerCase().trim();
    if (!alertStr || alertStr === 'none' || alertStr === 'clear' || alertStr === 'resolved' || alertStr === 'healthy') {
      return false;
    }
    if (alertStr === 'all' || alertStr === 'sev1' || alertStr === 'incident') return true;
    const matchedAny = fiberTrunkVisuals.some((tv) => tv.matchKeys.some((k) => alertStr.includes(k)));
    if (!matchedAny) return true;
    return trunk.matchKeys.some((k) => alertStr.includes(k));
  }

  function setPacketAlert(zoneId) {
    state.packetAlert = zoneId ? String(zoneId) : null;
  }

  // In-Engine 3D Cutscene Camera Director state
  const camDirector = {
    initialized: false,
    curPos: { x: 0, y: 5.5, z: 24.5 },
    curLook: { x: 0, y: 1.35, z: 16.5 },
    returnBlend: 0
  };

  function setCutsceneShot(shot) {
    if (shot && typeof shot === 'object' && shot.position && shot.lookAt) {
      if (!state.cutsceneShot && camera?.position) {
        camDirector.curPos.x = camera.position.x || state.player.x;
        camDirector.curPos.y = camera.position.y || (state.player.y + 3.2);
        camDirector.curPos.z = camera.position.z || (state.player.z + 8.0);
        camDirector.curLook.x = state.player.x;
        camDirector.curLook.y = state.player.y + 1.32;
        camDirector.curLook.z = state.player.z;
        camDirector.initialized = true;
      }
      state.cutsceneShot = {
        position: {
          x: Number(shot.position.x) || 0,
          y: Number(shot.position.y) || 2.5,
          z: Number(shot.position.z) || 0
        },
        lookAt: {
          x: Number(shot.lookAt.x) || 0,
          y: Number(shot.lookAt.y) || 1.2,
          z: Number(shot.lookAt.z) || 0
        },
        lerpSpeed: Number.isFinite(Number(shot.lerpSpeed)) && Number(shot.lerpSpeed) > 0
          ? Number(shot.lerpSpeed)
          : 2.8
      };
      dragging = false;
      state.keys.clear();
    } else {
      if (state.cutsceneShot) {
        camDirector.returnBlend = 1.0;
      }
      state.cutsceneShot = null;
    }
  }

  let prevTime = performance.now();
  let lakeNormalTick = 0;
  const projVec = new THREE.Vector3();

  function tick(now) {
    if (state.disposed) return;
    rafId = requestAnimationFrame(tick);
    const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
    prevTime = now;
    const elapsed = now * 0.001;

    // 1. Player movement (paused cleanly during cutscenes while keeping the world alive!)
    let moveRight = 0;
    let moveForward = 0;
    const manualLocked = state.paused || Boolean(state.cutsceneShot);
    if (!manualLocked) {
      if (state.keys.has('KeyW') || state.keys.has('ArrowUp')) moveForward += 1;
      if (state.keys.has('KeyS') || state.keys.has('ArrowDown')) moveForward -= 1;
      if (state.keys.has('KeyD') || state.keys.has('ArrowRight')) moveRight += 1;
      if (state.keys.has('KeyA') || state.keys.has('ArrowLeft')) moveRight -= 1;
      moveRight += state.joystick.dx;
      moveForward -= state.joystick.dz;
    }

    const mag = Math.hypot(moveRight, moveForward);
    if (mag > 0.04) {
      const normR = moveRight / Math.max(1, mag);
      const normF = moveForward / Math.max(1, mag);
      const shiftHeld = state.keys.has('ShiftLeft') || state.keys.has('ShiftRight');
      const totalBoost = (shiftHeld ? 1.45 : 1.0) * state.speedMultiplier;
      const isSprinting = totalBoost > 1.18 && mag > 0.6;
      const topSpeed = 6.8 * totalBoost * Math.min(1, mag);
      const sinY = Math.sin(state.camera.yaw);
      const cosY = Math.cos(state.camera.yaw);
      const worldVx = normR * cosY - normF * sinY;
      const worldVz = -normR * sinY - normF * cosY;

      const candidateX = state.player.x + worldVx * topSpeed * dt;
      const candidateZ = state.player.z + worldVz * topSpeed * dt;
      const clamped = constrainToWalkableTerrain(state.player.x, state.player.z, candidateX, candidateZ);

      state.player.x = clamped.x;
      state.player.z = clamped.z;
      state.player.yaw = lerpAngle(state.player.yaw, Math.atan2(worldVx, worldVz), Math.min(1, dt * 12));
      state.player.walkPhase += dt * topSpeed * 1.65;
      state.player.speed = topSpeed;
      state.player.isSprinting = isSprinting;

      if (typeof onFootstep === 'function') {
        const baseStride = isSprinting ? 0.28 : 0.42;
        const strideDuration = baseStride / clamp(Math.min(1, mag), 0.6, 1.0);
        state.footstepTimer -= dt;
        if (state.footstepTimer <= 0) {
          state.footstepTimer = strideDuration;
          onFootstep(detectFootstepSurface(state.player.x, state.player.z));
        }
      }
    } else {
      state.player.speed = 0;
      state.player.isSprinting = false;
      state.footstepTimer = Math.min(state.footstepTimer, 0.12);
    }

    const targetPlayerY = getSurfaceElevation(state.player.x, state.player.z);
    state.player.y += (targetPlayerY - state.player.y) * Math.min(1, dt * 16);

    if (playerRig) {
      playerRig.root.position.set(state.player.x, state.player.y, state.player.z);
      playerRig.root.rotation.y = state.player.yaw;
      if (state.player.speed < 0.18) {
        playerRig.setLocomotion('idle', 1.0);
      } else if (state.player.isSprinting || state.player.speed > 7.6) {
        playerRig.setLocomotion('run', clamp(state.player.speed / 8.8, 0.85, 1.35));
      } else {
        playerRig.setLocomotion('walk', clamp(state.player.speed / 5.4, 0.8, 1.35));
      }
      playerRig.update(dt);
    }

    // 2. Specialist idle breathing & smooth conversational turn toward nearby player
    interactables.forEach((item) => {
      if (item.type === 'specialist' && item.rig) {
        const dx = state.player.x - item.data.position.x;
        const dz = state.player.z - item.data.position.z;
        const targetYaw = Math.hypot(dx, dz) < 4.6 ? Math.atan2(dx, dz) : (item.data.facingYaw ?? 0);
        item.rig.root.rotation.y = lerpAngle(item.rig.root.rotation.y, targetYaw, dt * 4.2);
        item.rig.setLocomotion('idle', 1.0);
        item.rig.update(dt);
      }
    });

    // 3. Human Festival Crew Friends patrolling & natural stride
    botEntities.forEach((bot) => {
      bot.active = bot.index < state.activeBotCount;
      if (bot.rig) bot.rig.root.visible = bot.active;
      if (!bot.active) {
        bot.label.el.style.display = 'none';
        return;
      }
      const waypoints = bot.data.waypoints || [];
      if (waypoints.length > 0) {
        const wp = waypoints[bot.wpIndex % waypoints.length];
        const dx = wp.x - bot.pos.x;
        const dz = wp.z - bot.pos.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.35) {
          const step = Math.min(dist, 3.15 * dt);
          const clamped = constrainToWalkableTerrain(
            bot.pos.x,
            bot.pos.z,
            bot.pos.x + (dx / dist) * step,
            bot.pos.z + (dz / dist) * step
          );
          bot.pos.x = clamped.x;
          bot.pos.z = clamped.z;
          bot.yaw = lerpAngle(bot.yaw, Math.atan2(dx, dz), dt * 8);
          bot.rig?.setLocomotion('walk', 0.96);
        } else {
          bot.rig?.setLocomotion('idle', 1.0);
          if (!bot.hasAnnouncedWp) {
            bot.hasAnnouncedWp = true;
            if (onBotCommsCallback) onBotCommsCallback(bot.data, wp);
          }
          bot.dwellRemaining -= dt;
          if (bot.dwellRemaining <= 0) {
            bot.wpIndex = (bot.wpIndex + 1) % waypoints.length;
            bot.dwellRemaining = waypoints[bot.wpIndex].dwellSeconds || 4.0;
            bot.hasAnnouncedWp = false;
          }
        }
      }
      if (bot.rig) {
        const by = getSurfaceElevation(bot.pos.x, bot.pos.z);
        bot.rig.root.position.set(bot.pos.x, by, bot.pos.z);
        bot.rig.root.rotation.y = bot.yaw;
        bot.rig.update(dt);
      }
    });

    // 4. Beloved Lakeside Dogs, Cats & Soaring Birds
    dogEntities.forEach((dog, idx) => {
      if (dog.happyTimer > 0) dog.happyTimer = Math.max(0, dog.happyTimer - dt);
      const pDist = Math.hypot(state.player.x - dog.pos.x, state.player.z - dog.pos.z);
      dog.isMoving = false;

      if (pDist < 3.4) {
        dog.yaw = lerpAngle(dog.yaw, Math.atan2(state.player.x - dog.pos.x, state.player.z - dog.pos.z), dt * 6);
      } else {
        const dx = dog.targetX - dog.pos.x;
        const dz = dog.targetZ - dog.pos.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.25) {
          const spd = 1.65 * dt;
          const clamped = constrainToWalkableTerrain(
            dog.pos.x,
            dog.pos.z,
            dog.pos.x + (dx / dist) * Math.min(dist, spd),
            dog.pos.z + (dz / dist) * Math.min(dist, spd)
          );
          dog.pos.x = clamped.x;
          dog.pos.z = clamped.z;
          dog.yaw = lerpAngle(dog.yaw, Math.atan2(dx, dz), dt * 6);
          dog.isMoving = true;
        } else {
          dog.waitTimer -= dt;
          if (dog.waitTimer <= 0) {
            const ang = Math.random() * Math.PI * 2;
            const r = Math.random() * (dog.data.roamRadius || 3.5);
            dog.targetX = Math.max(-8.8, dog.data.home.x + Math.cos(ang) * r);
            dog.targetZ = dog.data.home.z + Math.sin(ang) * r;
            dog.waitTimer = 2.5 + Math.random() * 3.5;
          }
        }
      }

      if (dog.rig) {
        const dy = getSurfaceElevation(dog.pos.x, dog.pos.z);
        const happyDecay = dog.happyTimer > 0 ? Math.min(1, dog.happyTimer / 1.2) : 0;
        const happyBounce = happyDecay > 0 ? Math.abs(Math.sin(elapsed * 9.5)) * 0.13 * happyDecay : 0;
        const trotBounce = dog.isMoving ? Math.abs(Math.sin(elapsed * 11 + idx)) * 0.036 : 0;
        const wagYaw = happyDecay > 0 ? Math.sin(elapsed * 18) * 0.11 * happyDecay : 0;

        dog.rig.root.position.set(dog.pos.x, dy, dog.pos.z);
        dog.rig.root.rotation.y = dog.yaw + wagYaw;
        dog.rig.animGroup.position.y = happyBounce + trotBounce;
        dog.rig.animGroup.rotation.z = dog.isMoving ? Math.sin(elapsed * 11 + idx) * 0.042 : 0;
        dog.rig.animGroup.scale.set(1, 1 + Math.sin(elapsed * 2.8 + idx) * 0.015, 1);
      }
    });

    catEntities.forEach((cat, idx) => {
      if (cat.happyTimer > 0) cat.happyTimer = Math.max(0, cat.happyTimer - dt);
      if (cat.rig) {
        const cy = getSurfaceElevation(cat.pos.x, cat.pos.z);
        const happyDecay = cat.happyTimer > 0 ? Math.min(1, cat.happyTimer / 1.2) : 0;
        const bounce = happyDecay > 0 ? Math.abs(Math.sin(elapsed * 8.6)) * 0.095 * happyDecay : 0;
        cat.rig.root.position.set(cat.pos.x, cy, cat.pos.z);
        cat.rig.root.rotation.y = cat.baseYaw + Math.sin(elapsed * (happyDecay > 0 ? 12 : 0.9) + idx) * (happyDecay > 0 ? 0.09 : 0.04);
        cat.rig.animGroup.position.y = bounce;
        cat.rig.animGroup.scale.set(1, 1 + Math.sin(elapsed * 2.4 + idx) * 0.018, 1);
      }
    });

    birdEntities.forEach((b) => {
      const d = b.data;
      const oc = d.orbitCenter || { x: -24, y: 11.5, z: -12 };
      const radius = d.radius || 11.5;
      const speed = d.speed || 0.34;
      const phase = d.phase || 0;
      const angle = elapsed * speed + phase;
      const bx = oc.x + Math.cos(angle) * radius;
      const bz = oc.z + Math.sin(angle) * radius;
      const by = oc.y + Math.sin(elapsed * 1.8 + phase) * 0.42;
      b.root.position.set(bx, by, bz);
      b.root.rotation.y = Math.atan2(-Math.sin(angle), Math.cos(angle));
      b.root.rotation.z = -0.16;
      if (b.mixer) {
        b.mixer.update(dt);
      } else if (b.placeholder?.visible) {
        const flap = Math.sin(elapsed * 9.5 + phase) * 0.45;
        b.leftWing.rotation.z = flap;
        b.rightWing.rotation.z = -flap;
      }
    });

    // 5. Monsoon Lake Shimmer, Swaying Lanterns, Fiber-Optic Packet Pulses, Wisps & WAN Beacon
    if (state.webgl) {
      // Gentle Monsoon Lake vertex wave shimmer
      if (lakeWaterGeo?.attributes?.position?.array && lakeBaseCoords) {
        const arr = lakeWaterGeo.attributes.position.array;
        for (let i = 0; i < arr.length; i += 3) {
          const lx = lakeBaseCoords[i];
          const ly = lakeBaseCoords[i + 1];
          arr[i + 2] =
            Math.sin(lx * 0.42 + elapsed * 1.65) * 0.026 +
            Math.cos(ly * 0.34 - elapsed * 1.25) * 0.022;
        }
        lakeWaterGeo.attributes.position.needsUpdate = true;
        lakeNormalTick = (lakeNormalTick + 1) % 3;
        if (lakeNormalTick === 0 && typeof lakeWaterGeo.computeVertexNormals === 'function') {
          lakeWaterGeo.computeVertexNormals();
        }
      }

      // Shimmering stage/lantern reflection orbs on Monsoon Lake
      lakeReflectionOrbs.forEach((orb) => {
        const shimmer = 0.82 + 0.18 * Math.sin(elapsed * 2.8 + orb.phase);
        const scale = orb.baseOpScale ?? 1.0;
        orb.mat.opacity = orb.baseOp * scale * shimmer;
        orb.mesh.position.x = orb.baseX + Math.sin(elapsed * 1.3 + orb.phase) * 0.22;
      });

      // Swaying handmade paper lanterns in the monsoon breeze
      swayingLanterns.forEach((lan) => {
        lan.pivot.rotation.z = Math.sin(elapsed * 1.55 + lan.phase) * 0.075;
        lan.pivot.rotation.x = Math.cos(elapsed * 1.18 + lan.phase) * 0.048;
      });

      // Rising warm wisps near the Banyan record crate / incense holder
      wispParticles.forEach((w) => {
        const t = (elapsed * 0.42 + w.phase) % 1;
        w.mesh.position.set(
          w.baseX + Math.sin(elapsed * 1.8 + w.phase * 6.2) * (0.04 + t * 0.09),
          w.baseY + t * 0.68,
          w.baseZ + Math.cos(elapsed * 1.5 + w.phase * 6.2) * (0.04 + t * 0.08)
        );
        const s = 0.65 + t * 1.35;
        w.mesh.scale.set(s, s, s);
        w.mat.opacity = Math.sin(t * Math.PI) * 0.24;
      });

      // Fiber-optic floor conduits: pulsing cyan/emerald healthy vs crimson/amber alert!
      fiberTrunkVisuals.forEach((tv, tIdx) => {
        const alerted = isTrunkAlerted(tv);
        if (alerted) {
          const blink = 0.5 + 0.5 * Math.sin(elapsed * 9.5 + tIdx);
          const hex = blink > 0.5 ? 0xef4444 : 0xf59e0b;
          tv.coreMat.color?.setHex?.(0xfca5a5);
          tv.coreMat.emissive?.setHex?.(hex);
          tv.coreMat.emissiveIntensity = 1.25 + blink * 1.15;
          tv.pulseMat.color?.setHex?.(0xfef08a);
        } else {
          tv.coreMat.color?.setHex?.(0x67e8f9);
          tv.coreMat.emissive?.setHex?.(tv.defaultHex);
          tv.coreMat.emissiveIntensity = 0.95 + 0.22 * Math.sin(elapsed * 2.4 + tIdx);
          tv.pulseMat.color?.setHex?.(0xa7f3d0);
        }

        const flowSpeed = alerted ? 0.62 : 0.28;
        tv.pulses.forEach((p) => {
          const u = (elapsed * flowSpeed + p.offset) % 1;
          const targetDist = u * tv.totalLen;
          let seg = tv.segments[tv.segments.length - 1];
          for (const candidate of tv.segments) {
            if (targetDist <= candidate.startDist + candidate.len) {
              seg = candidate;
              break;
            }
          }
          if (seg) {
            const localT = clamp((targetDist - seg.startDist) / Math.max(0.001, seg.len), 0, 1);
            p.mesh.position.set(
              lerp(seg.x1, seg.x2, localT),
              lerp(seg.y1, seg.y2, localT) + 0.022,
              lerp(seg.z1, seg.z2, localT)
            );
            p.mesh.rotation.y = Math.atan2(seg.x2 - seg.x1, seg.z2 - seg.z1);
          }
        });
      });

      // North Gate Jungle Ridge WAN-fault relay tower beacon pulse
      if (relayBeaconMat) {
        const sunlit = isSunlitMood(state.mood) && !state.packetAlert;
        if (sunlit) {
          relayBeaconMat.emissive?.setHex?.(0x10b981);
          relayBeaconMat.emissiveIntensity = 1.35;
          if (relayBeaconLight) {
            relayBeaconLight.color?.setHex?.(0x10b981);
            relayBeaconLight.intensity = 0.85;
          }
        } else {
          const flash = 0.5 + 0.5 * Math.sin(elapsed * 4.4);
          const beaconHex = flash > 0.45 ? 0xef4444 : 0xf59e0b;
          relayBeaconMat.emissive?.setHex?.(beaconHex);
          relayBeaconMat.emissiveIntensity = 0.85 + flash * 2.2;
          if (relayBeaconLight) {
            relayBeaconLight.color?.setHex?.(beaconHex);
            relayBeaconLight.intensity = 0.6 + flash * 2.1;
          }
        }
      }

      fountainDrops.forEach((d) => {
        const t = (elapsed * 1.15 + d.phase) % 1;
        const r = 0.14 + t * 0.96;
        d.mesh.position.set(Math.cos(d.angle) * r, 1.48 + Math.sin(t * Math.PI) * 0.48 - t * 0.98, Math.sin(d.angle) * r);
      });

      if (waterMesh) {
        waterMesh.position.y = 0.45 + Math.sin(elapsed * 2.4) * 0.008;
      }

      swayingTrees.forEach((t) => {
        t.group.rotation.z = Math.sin(elapsed * 0.85 + t.phase) * 0.012;
        t.group.rotation.x = Math.cos(elapsed * 0.72 + t.phase) * 0.008;
      });

      for (let i = goldenSparkles.length - 1; i >= 0; i--) {
        const spk = goldenSparkles[i];
        spk.life -= dt;
        const progress = 1 - Math.max(0, spk.life) / spk.maxLife;
        const spiralAngle = spk.angle + progress * 2.4;
        const spiralR = spk.radius * (1 + progress * 0.5);
        spk.mesh.position.x = spk.baseX + Math.cos(spiralAngle) * spiralR;
        spk.mesh.position.z = spk.baseZ + Math.sin(spiralAngle) * spiralR;
        spk.mesh.position.y += spk.vy * dt;
        spk.mesh.material.opacity = Math.max(0, (spk.life / spk.maxLife) * 0.9);
        if (spk.life <= 0) {
          scene.remove(spk.mesh);
          spk.mesh.material?.dispose?.();
          goldenSparkles.splice(i, 1);
        }
      }

      // Trace Lens Guide Beam tracking
      let guidedItem = null;
      if (state.guidedTargetId) {
        guidedItem = interactables.find((it) => it.id === state.guidedTargetId && (!it.isEnabled || it.isEnabled())) || null;
      }
      if (traceLensGroup) {
        if (guidedItem) {
          const gp = guidedItem.getPos();
          const gy = getSurfaceElevation(gp.x, gp.z);
          traceLensGroup.visible = true;
          traceLensGroup.position.set(gp.x, gy, gp.z);
          const pulse = 0.5 + 0.5 * Math.sin(elapsed * 3.2);
          if (traceLensOuterMat) traceLensOuterMat.opacity = 0.11 + pulse * 0.08;
          if (traceLensCoreMat) traceLensCoreMat.opacity = 0.36 + pulse * 0.20;
          if (traceLensRingMat) traceLensRingMat.opacity = 0.45 + pulse * 0.35;
        } else {
          traceLensGroup.visible = false;
        }
      }
    }

    // 6. Nearest interactable detection
    let best = null;
    let bestDist = Infinity;
    for (const item of interactables) {
      if (item.isEnabled && !item.isEnabled()) {
        item.setHighlight(false);
        continue;
      }
      const p = item.getPos();
      const d = Math.hypot(p.x - state.player.x, p.z - state.player.z);
      if (d <= item.radius && d < bestDist) {
        best = item;
        bestDist = d;
      }
    }
    if (best !== state.nearestInteractable) {
      if (state.nearestInteractable) state.nearestInteractable.setHighlight(false);
      state.nearestInteractable = best;
      if (best) best.setHighlight(true);
      if (onNearChangeCallback) onNearChangeCallback(best);
    }

    // 7. Render 3D Camera (In-Engine Cutscene Director OR 3rd-Person Follow) + Spatial Labels
    const labelRange = state.labelsMinimal ? 8.5 : 28.0;

    if (state.webgl && renderer && scene && camera) {
      const followPosX = state.player.x + Math.sin(state.camera.yaw) * Math.cos(state.camera.pitch) * state.camera.distance;
      const followPosZ = state.player.z + Math.cos(state.camera.yaw) * Math.cos(state.camera.pitch) * state.camera.distance;
      const followPosY = Math.max(1.35, state.player.y + 1.25 + Math.sin(state.camera.pitch) * state.camera.distance);
      const followLookX = state.player.x;
      const followLookY = state.player.y + 1.32;
      const followLookZ = state.player.z;

      if (state.cutsceneShot) {
        const shot = state.cutsceneShot;
        const alpha = 1 - Math.exp(-shot.lerpSpeed * dt);
        const orbitBreathX = Math.sin(elapsed * 0.58) * 0.28;
        const orbitBreathY = Math.sin(elapsed * 0.82) * 0.09;
        const orbitBreathZ = Math.cos(elapsed * 0.52) * 0.24;

        if (!camDirector.initialized) {
          camDirector.curPos.x = followPosX;
          camDirector.curPos.y = followPosY;
          camDirector.curPos.z = followPosZ;
          camDirector.curLook.x = followLookX;
          camDirector.curLook.y = followLookY;
          camDirector.curLook.z = followLookZ;
          camDirector.initialized = true;
        }

        camDirector.curPos.x = lerp(camDirector.curPos.x, shot.position.x + orbitBreathX, alpha);
        camDirector.curPos.y = lerp(camDirector.curPos.y, shot.position.y + orbitBreathY, alpha);
        camDirector.curPos.z = lerp(camDirector.curPos.z, shot.position.z + orbitBreathZ, alpha);
        camDirector.curLook.x = lerp(camDirector.curLook.x, shot.lookAt.x, alpha);
        camDirector.curLook.y = lerp(camDirector.curLook.y, shot.lookAt.y, alpha);
        camDirector.curLook.z = lerp(camDirector.curLook.z, shot.lookAt.z, alpha);

        camera.position.set(camDirector.curPos.x, camDirector.curPos.y, camDirector.curPos.z);
        camera.lookAt(camDirector.curLook.x, camDirector.curLook.y, camDirector.curLook.z);
      } else if (camDirector.returnBlend > 0.01) {
        const alpha = 1 - Math.exp(-5.5 * dt);
        camDirector.curPos.x = lerp(camDirector.curPos.x, followPosX, alpha);
        camDirector.curPos.y = lerp(camDirector.curPos.y, followPosY, alpha);
        camDirector.curPos.z = lerp(camDirector.curPos.z, followPosZ, alpha);
        camDirector.curLook.x = lerp(camDirector.curLook.x, followLookX, alpha);
        camDirector.curLook.y = lerp(camDirector.curLook.y, followLookY, alpha);
        camDirector.curLook.z = lerp(camDirector.curLook.z, followLookZ, alpha);
        camDirector.returnBlend = Math.max(0, camDirector.returnBlend - dt * 1.6);

        camera.position.set(camDirector.curPos.x, camDirector.curPos.y, camDirector.curPos.z);
        camera.lookAt(camDirector.curLook.x, camDirector.curLook.y, camDirector.curLook.z);
      } else {
        camDirector.curPos.x = followPosX;
        camDirector.curPos.y = followPosY;
        camDirector.curPos.z = followPosZ;
        camDirector.curLook.x = followLookX;
        camDirector.curLook.y = followLookY;
        camDirector.curLook.z = followLookZ;
        camDirector.initialized = true;

        camera.position.set(followPosX, followPosY, followPosZ);
        camera.lookAt(followLookX, followLookY, followLookZ);
      }

      renderer.render(scene, camera);

      const cw = container.clientWidth || window.innerWidth;
      const ch = container.clientHeight || window.innerHeight;
      for (const item of labelItems) {
        if (state.cutsceneShot) {
          item.el.style.display = 'none';
          continue;
        }
        const botMatch = botEntities.find((b) => b.data.id === item.id);
        if (botMatch && !botMatch.active) {
          item.el.style.display = 'none';
          continue;
        }
        const wp = item.worldPosFn();
        const distToPlayer = Math.hypot(wp.x - state.player.x, wp.z - state.player.z);
        const isGuided = Boolean(state.guidedTargetId && item.id === state.guidedTargetId);
        item.el.classList.toggle('is-guided', isGuided);

        if (!isGuided && distToPlayer > labelRange) {
          item.el.style.display = 'none';
          continue;
        }
        projVec.set(wp.x, wp.y, wp.z).project(camera);
        if (projVec.z > 1 || projVec.z < -1) {
          item.el.style.display = 'none';
          continue;
        }
        const sx = (projVec.x * 0.5 + 0.5) * cw;
        const sy = (-projVec.y * 0.5 + 0.5) * ch;
        item.el.style.display = 'inline-flex';
        item.el.style.transform = `translate(-50%, -100%) translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px)`;
      }
    } else if (fallbackCtx && fallbackCanvas) {
      // Clean 2D Monsoon Lake site-plan fallback for WebGL-disabled headless browsers
      const cw = fallbackCanvas.width;
      const ch = fallbackCanvas.height;
      fallbackCtx.fillStyle = isSunlitMood(state.mood) ? '#1e293b' : '#0f172a';
      fallbackCtx.fillRect(0, 0, cw, ch);
      const scale = Math.min(cw, ch) / 76;
      const toScreen = (wx, wz) => [cw / 2 + wx * scale, ch / 2 + (wz + 4) * scale];

      // Monsoon Lake water & Wooden Pontoon on 2D map
      const [lx1, ly1] = toScreen(-55, -45);
      const [lx2, ly2] = toScreen(-10, 18);
      fallbackCtx.fillStyle = '#0b3b52';
      fallbackCtx.fillRect(lx1, ly1, lx2 - lx1, ly2 - ly1);

      const [px1, py1] = toScreen(-26, -12.5);
      const [px2, py2] = toScreen(-10, -3.5);
      fallbackCtx.fillStyle = '#85532f';
      fallbackCtx.fillRect(px1, py1, px2 - px1, py2 - py1);

      // Fiber-optic conduits
      for (const trunk of FIBER_TRUNKS) {
        const alerted = Boolean(state.packetAlert);
        fallbackCtx.strokeStyle = alerted ? '#ef4444' : '#06b6d4';
        fallbackCtx.lineWidth = 2;
        fallbackCtx.beginPath();
        trunk.points.forEach(([tx, tz], idx) => {
          const [sx, sy] = toScreen(tx, tz);
          if (idx === 0) fallbackCtx.moveTo(sx, sy);
          else fallbackCtx.lineTo(sx, sy);
        });
        fallbackCtx.stroke();
      }

      // Stations
      for (const st of stations) {
        const [sx, sy] = toScreen(st.position.x, st.position.z);
        fallbackCtx.fillStyle = st.markerColor || '#38bdf8';
        fallbackCtx.beginPath();
        fallbackCtx.arc(sx, sy, 6, 0, Math.PI * 2);
        fallbackCtx.fill();
      }

      // Specialists
      for (const sp of specialists) {
        const [sx, sy] = toScreen(sp.position.x, sp.position.z);
        fallbackCtx.fillStyle = sp.accentColor || '#f59e0b';
        fallbackCtx.beginPath();
        fallbackCtx.arc(sx, sy, 5, 0, Math.PI * 2);
        fallbackCtx.fill();
      }

      // Pets (dogs + cats)
      for (const dog of dogEntities) {
        const [sx, sy] = toScreen(dog.pos.x, dog.pos.z);
        fallbackCtx.fillStyle = '#fde047';
        fallbackCtx.beginPath();
        fallbackCtx.arc(sx, sy, 4, 0, Math.PI * 2);
        fallbackCtx.fill();
      }
      for (const cat of catEntities) {
        const [sx, sy] = toScreen(cat.pos.x, cat.pos.z);
        fallbackCtx.fillStyle = '#fbcfe8';
        fallbackCtx.beginPath();
        fallbackCtx.arc(sx, sy, 4, 0, Math.PI * 2);
        fallbackCtx.fill();
      }

      if (state.guidedTargetId) {
        const guided = interactables.find((it) => it.id === state.guidedTargetId);
        if (guided) {
          const gp = guided.getPos();
          const [gx, gy] = toScreen(gp.x, gp.z);
          fallbackCtx.strokeStyle = '#fbbf24';
          fallbackCtx.lineWidth = 2;
          fallbackCtx.beginPath();
          fallbackCtx.arc(gx, gy, 12, 0, Math.PI * 2);
          fallbackCtx.stroke();
        }
      }

      const [px, py] = toScreen(state.player.x, state.player.z);
      fallbackCtx.fillStyle = '#38bdf8';
      fallbackCtx.beginPath();
      fallbackCtx.arc(px, py, 7, 0, Math.PI * 2);
      fallbackCtx.fill();

      const fallbackMaxDist = state.labelsMinimal ? 8.5 : 120.0;
      for (const item of labelItems) {
        if (state.cutsceneShot) {
          item.el.style.display = 'none';
          continue;
        }
        const botMatch = botEntities.find((b) => b.data.id === item.id);
        if (botMatch && !botMatch.active) {
          item.el.style.display = 'none';
          continue;
        }
        const wp = item.worldPosFn();
        const distToPlayer = Math.hypot(wp.x - state.player.x, wp.z - state.player.z);
        const isGuided = Boolean(state.guidedTargetId && item.id === state.guidedTargetId);
        item.el.classList.toggle('is-guided', isGuided);
        if (!isGuided && distToPlayer > fallbackMaxDist) {
          item.el.style.display = 'none';
          continue;
        }
        const [sx, sy] = toScreen(wp.x, wp.z);
        item.el.style.display = 'inline-flex';
        item.el.style.transform = `translate(-50%, -120%) translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px)`;
      }
    }
  }

  rafId = requestAnimationFrame(tick);

  return {
    getPlayerPosition: () => ({ x: state.player.x, z: state.player.z }),
    getNearestInteractable: () => state.nearestInteractable,
    triggerNearestInteract: () => {
      if (state.nearestInteractable && !state.cutsceneShot) {
        if (state.nearestInteractable.type === 'specialist' || state.nearestInteractable.type === 'bot') {
          state.nearestInteractable.rig?.triggerAgree?.();
        }
        onInteract(state.nearestInteractable);
      }
    },
    setCutsceneShot,
    setFamilyFriendly,
    getFamilyFriendly: () => state.familyFriendly,
    setPacketAlert,
    getPacketAlert: () => state.packetAlert,
    setJoystick: (dx, dz) => {
      state.joystick.dx = clamp(Number(dx) || 0, -1, 1);
      state.joystick.dz = clamp(Number(dz) || 0, -1, 1);
    },
    setPaused: (paused) => {
      state.paused = Boolean(paused);
      if (paused) state.keys.clear();
    },
    setMood: applyMood,
    getMood: () => state.mood,
    setQuality: (high) => {
      state.highQuality = Boolean(high);
      if (renderer) {
        const maxDpr = state.highQuality ? 2.0 : 1.5;
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
      }
    },
    setBotCount: (n) => {
      state.activeBotCount = clamp(Number(n) || 0, 0, squadBots.length);
    },
    getBotCount: () => state.activeBotCount,
    setSpeedMultiplier: (mult) => {
      const m = Number(mult);
      state.speedMultiplier = Number.isFinite(m) && m > 0 ? clamp(m, 0.25, 3.0) : 1.0;
    },
    setGuidedTarget: (entityId) => {
      state.guidedTargetId = entityId ? String(entityId) : null;
    },
    setLabelsMinimal: (minimal) => {
      state.labelsMinimal = Boolean(minimal);
    },
    celebratePet: (petId) => {
      const dog = dogEntities.find((d) => d.data.id === petId);
      if (dog) {
        dog.happyTimer = 3.2;
        spawnGoldenSparkles(dog.pos.x, dog.pos.z);
      }
      const cat = catEntities.find((c) => c.data.id === petId);
      if (cat) {
        cat.happyTimer = 3.2;
        spawnGoldenSparkles(cat.pos.x, cat.pos.z);
      }
    },
    markStationComplete: (stationId) => {
      state.completedStations.add(stationId);
      const entry = stationIndicators.get(stationId);
      if (entry) {
        entry.innerHaloMat?.color?.setHex?.(0x34d399);
        entry.outerHaloMat?.color?.setHex?.(0x10b981);
        entry.pylonEdgeMat?.color?.setHex?.(0x34d399);
        entry.pylonEdgeMat?.emissive?.setHex?.(0x10b981);
      }
    },
    teleportNear: (x, z) => {
      const safe = constrainToWalkableTerrain(x, z + 1.9, x, z + 1.9);
      state.player.x = safe.x;
      state.player.z = safe.z;
      state.player.y = getSurfaceElevation(state.player.x, state.player.z);
      state.player.yaw = Math.PI;
    },
    onBotComms: (fn) => { onBotCommsCallback = fn; },
    onNearChange: (fn) => { onNearChangeCallback = fn; },
    dispose: () => {
      state.disposed = true;
      if (rafId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      targetCanvas?.removeEventListener?.('pointerdown', onPointerDown);
      targetCanvas?.removeEventListener?.('wheel', onWheel);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', onResize);
      for (const tex of loadedTextures) {
        tex?.dispose?.();
      }
      loadedTextures.length = 0;
      for (const target of hdriCache.values()) {
        target?.dispose?.();
      }
      hdriCache.clear();
      sharedSparkleGeo?.dispose?.();
      sharedSparkleGeo = null;
      if (scene) {
        const seenGeos = new Set();
        const seenMats = new Set();
        const seenTex = new Set();
        scene.traverse?.((obj) => {
          if (obj.geometry && !seenGeos.has(obj.geometry)) {
            seenGeos.add(obj.geometry);
            obj.geometry.dispose?.();
          }
          if (obj.skeleton?.boneTexture && !seenTex.has(obj.skeleton.boneTexture)) {
            seenTex.add(obj.skeleton.boneTexture);
            obj.skeleton.boneTexture.dispose?.();
          }
          const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
          for (const m of mats) {
            if (!m || seenMats.has(m)) continue;
            seenMats.add(m);
            for (const val of Object.values(m)) {
              if (val && typeof val === 'object' && typeof val.dispose === 'function' && !seenTex.has(val)) {
                seenTex.add(val);
                val.dispose();
              }
            }
            m.dispose?.();
          }
        });
      }
      sunLight?.shadow?.map?.dispose?.();
      pmremGenerator?.dispose?.();
      for (const item of labelItems) {
        item.el?.remove?.();
      }
      labelItems.length = 0;
      targetCanvas?.remove?.();
      if (renderer) renderer.dispose();
    }
  };
}

export const createMonsoonWorld = createCampusWorld;
