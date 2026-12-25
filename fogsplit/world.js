// FOGSPLIT — Photorealistic Golden-Hour San Francisco Bay & NYC 3D City World (Three.js 0.170.0 PBR)
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  GRID_SIZE,
  MAPS,
  getElevationAt,
  getLeafList,
  getEligibleMergeJunctions,
  findLeafIdAt,
  isWaterPoint
} from './sim.js';
import { SUBWAY_STATIONS } from './subway.js';
import {
  createSurfaceDetailController,
  createMultisampledComposerTarget,
  configureComposerSinglePassMsaa,
  detailQualityFromDeviceTier
} from './surface-detail.js';
import { detectDeviceProfile, createScaleLodManager } from './scale-lod.js';
import { createOdditiesManager } from './oddities.js';
import { createInteriorExplorer } from './interiors.js';
import { createSfLocals } from './sf-locals.js';
import { addSfStorefronts } from './sf-storefronts.js';
import { addSfLandmarks } from './sf-landmarks.js';
import { CONTRAST_CONNECTORS, sampleGatewayFlyover, blendGatewayIntroPose, getFrontierWorldBounds } from './pune/connectors.js';

const WORLD_SPAN = 14; // Generous real-scale peninsula span [-7..+7]
const MAX_DRIVERS = 48;
const MAX_PINGS = 40;
const MAX_RAYS = 220;

export function gridToWorld(gx, gy, mapId, yOffset = 0) {
  const wx = (gx / GRID_SIZE - 0.5) * WORLD_SPAN;
  const wz = (gy / GRID_SIZE - 0.5) * WORLD_SPAN;
  const elev = getTerrainHeight(mapId, wx, wz);
  return new THREE.Vector3(wx, elev + yOffset, wz);
}

export function worldToGrid(wx, wz) {
  const gx = (wx / WORLD_SPAN + 0.5) * GRID_SIZE;
  const gy = (wz / WORLD_SPAN + 0.5) * GRID_SIZE;
  return { gx, gy };
}

// Smooth organic SF peninsula elevation + coastline height function
let puneHeightAt = null; // set while the Pune map is active (pune/terrain.js field, includes carved river channels)

function getTerrainHeight(mapId, wx, wz) {
  if (mapId === 'pune') return puneHeightAt ? puneHeightAt(wx, wz) : 0.18;
  const { gx, gy } = worldToGrid(wx, wz);
  if (mapId === 'sf') {
    // Coastline falloff outside peninsula into SF Bay / Pacific Ocean
    const inBayCut = (wx > 4.9 && wz < -0.6) || wz < -5.85 || wx < -6.7 || wx > 6.7 || wz > 6.7;
    if (inBayCut) return -0.35;
    // Soft coastal bevel near edges
    const edgeDist = Math.min(6.7 - Math.abs(wx), 6.7 - wz, wz - (-5.85));
    const coastFactor = Math.min(1, Math.max(0, edgeDist / 0.85));
    let h = 0.14 * coastFactor;
    // Organic rolling SF hills (Twin Peaks, Nob Hill, Russian Hill, Telegraph Hill, Presidio)
    const hillPeaks = [
      { x: -3.2, z: 2.3, r: 3.1, h: 1.45 },   // Twin Peaks / Mt Sutro
      { x: 0.65, z: -2.4, r: 2.3, h: 0.95 },  // Nob Hill
      { x: -1.5, z: -3.9, r: 1.9, h: 0.78 },  // Russian Hill
      { x: 2.5, z: -4.2, r: 1.45, h: 0.72 },  // Telegraph Hill (Coit Tower)
      { x: -4.8, z: -3.8, r: 2.1, h: 0.68 }   // Presidio Bluffs
    ];
    for (const p of hillPeaks) {
      const d = Math.hypot(wx - p.x, wz - p.z);
      if (d < p.r) {
        const t = 1 - d / p.r;
        h += p.h * (t * t * (3 - 2 * t)) * coastFactor;
      }
    }
    return h;
  }
  if (mapId === 'nyc') {
    if (wx >= -0.65 && wx <= 0.65) return -0.3; // East River
    if (Math.abs(wx) > 6.8 || Math.abs(wz) > 6.8) return -0.35;
    return 0.18;
  }
  return 0.15 + getElevationAt(mapId, gx, gy) * 0.25;
}

// --- HIGH-RES PROCEDURAL ARCHITECTURAL PBR TEXTURES (GLASS SKYSCRAPERS, VICTORIANS, SF ROAD MAP) ---
function createSkyscraperTextures(style = 'glass') {
  const cDiff = document.createElement('canvas');
  const cEmis = document.createElement('canvas');
  const cRough = document.createElement('canvas');
  cDiff.width = cEmis.width = cRough.width = 512;
  cDiff.height = cEmis.height = cRough.height = 512;
  const ctxD = cDiff.getContext('2d');
  const ctxE = cEmis.getContext('2d');
  const ctxR = cRough.getContext('2d');

  if (style === 'glass') {
    cDiff.width = cEmis.width = cRough.width = 1024;
    cDiff.height = cEmis.height = cRough.height = 1024;
    // Sleek Miesian / One WTC dark steel-and-blue curtain wall glass (clean bands, ZERO noisy speckles!)
    ctxD.fillStyle = '#1b2b40';
    ctxD.fillRect(0, 0, 1024, 1024);
    ctxE.fillStyle = '#000000';
    ctxE.fillRect(0, 0, 1024, 1024);
    ctxR.fillStyle = '#303030';
    ctxR.fillRect(0, 0, 1024, 1024);

    let rng = 1337;
    const rnd = () => { rng = (rng * 1664525 + 1013904223) >>> 0; return rng / 4294967296; };

    const cols = 14;
    const rows = 28;
    const cw = 1024 / cols;
    const rh = 1024 / rows;
    for (let r = 0; r < rows; r++) {
      // Crisp structural metallic floor spandrel
      ctxD.fillStyle = '#131d2c';
      ctxD.fillRect(0, r * rh, 1024, 8);
      ctxR.fillStyle = '#909090';
      ctxR.fillRect(0, r * rh, 1024, 8);
      const officeFloorLit = rnd() < 0.42;
      const warmOffice = rnd() < 0.65;
      for (let c = 0; c < cols; c++) {
        const x = c * cw + 4;
        const y = r * rh + 8;
        const w = cw - 8;
        const h = rh - 9;
        // Realistic horizontal office suites (contiguous 2-4 bay lit suites instead of random static!)
        const lit = officeFloorLit ? (rnd() < 0.72) : (rnd() < 0.14);
        ctxD.fillStyle = lit ? (warmOffice ? '#89a3be' : '#6c90b5') : '#1f3652';
        ctxD.fillRect(x, y, w, h);
        ctxR.fillStyle = '#121212'; // Mirror-like glass reflections!
        ctxR.fillRect(x, y, w, h);
        if (lit) {
          const alpha = (0.38 + rnd() * 0.45).toFixed(2);
          ctxE.fillStyle = warmOffice ? `rgba(255, 212, 148, ${alpha})` : `rgba(195, 232, 255, ${alpha})`;
          ctxE.fillRect(x + 2, y + 3, w - 4, h - 6);
        }
      }
    }
  } else if (style === 'stone') {
    ctxD.fillStyle = '#c8baa6';
    ctxD.fillRect(0, 0, 512, 512);
    ctxE.fillStyle = '#000000';
    ctxE.fillRect(0, 0, 512, 512);
    ctxR.fillStyle = '#b0b0b0';
    ctxR.fillRect(0, 0, 512, 512);
    let rng = 9001;
    const rnd = () => { rng = (rng * 1664525 + 1013904223) >>> 0; return rng / 4294967296; };
    for (let r = 0; r < 20; r++) {
      ctxD.fillStyle = '#b3a38c';
      ctxD.fillRect(0, r * 25.6, 512, 4);
      for (let c = 0; c < 12; c++) {
        const x = c * 42.6 + 8;
        const y = r * 25.6 + 6;
        const lit = rnd() < 0.52;
        ctxD.fillStyle = lit ? '#e8cba0' : '#2e3847';
        ctxD.fillRect(x, y, 26, 16);
        ctxR.fillStyle = '#202020';
        ctxR.fillRect(x, y, 26, 16);
        if (lit) {
          ctxE.fillStyle = `rgba(255, 198, 120, ${(0.5 + rnd() * 0.45).toFixed(2)})`;
          ctxE.fillRect(x + 2, y + 2, 22, 12);
        }
      }
    }
  } else {
    // San Francisco Victorian Bay-Window House Texture
    ctxD.fillStyle = '#e7dfd3';
    ctxD.fillRect(0, 0, 512, 512);
    ctxE.fillStyle = '#000000';
    ctxE.fillRect(0, 0, 512, 512);
    ctxR.fillStyle = '#c8c8c8';
    ctxR.fillRect(0, 0, 512, 512);
    // Horizontal clapboard siding lines
    ctxD.fillStyle = 'rgba(0,0,0,0.08)';
    for (let y = 0; y < 512; y += 12) ctxD.fillRect(0, y, 512, 2);
    // White Victorian cornices & bay window frames (3 stories)
    for (let floor = 0; floor < 3; floor++) {
      const fy = 40 + floor * 155;
      ctxD.fillStyle = '#ffffff';
      ctxD.fillRect(0, fy - 16, 512, 14);
      for (let w = 0; w < 3; w++) {
        const wx = 44 + w * 156;
        ctxD.fillStyle = '#f8f6f0';
        ctxD.fillRect(wx - 8, fy, 118, 110);
        ctxD.fillStyle = '#3c4a5e';
        ctxD.fillRect(wx, fy + 10, 102, 92);
        ctxE.fillStyle = floor < 2 ? 'rgba(255, 202, 125, 0.72)' : 'rgba(255, 185, 110, 0.45)';
        ctxE.fillRect(wx + 4, fy + 14, 94, 84);
        // Window muntins
        ctxD.fillStyle = '#ffffff';
        ctxD.fillRect(wx + 48, fy + 10, 6, 92);
        ctxD.fillRect(wx, fy + 52, 102, 6);
        ctxE.fillStyle = '#000000';
        ctxE.fillRect(wx + 48, fy + 10, 6, 92);
        ctxE.fillRect(wx, fy + 52, 102, 6);
      }
    }
  }

  const map = new THREE.CanvasTexture(cDiff);
  const emissiveMap = new THREE.CanvasTexture(cEmis);
  const roughnessMap = new THREE.CanvasTexture(cRough);
  for (const t of [map, emissiveMap, roughnessMap]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
  }
  map.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  return { map, emissiveMap, roughnessMap };
}

// --- HIGH-RES 512x1024 PROCEDURAL MANHATTAN CURTAIN-WALL FACADE GENERATOR ---
const manhattanFacadeCache = new Map();
function createManhattanFacadeTexture(style = 'glass') {
  if (manhattanFacadeCache.has(style)) return manhattanFacadeCache.get(style);

  const W = 512;
  const H = 1024;
  const cDiff = document.createElement('canvas');
  const cEmis = document.createElement('canvas');
  const cRough = document.createElement('canvas');
  cDiff.width = cEmis.width = cRough.width = W;
  cDiff.height = cEmis.height = cRough.height = H;
  const ctxD = cDiff.getContext('2d');
  const ctxE = cEmis.getContext('2d');
  const ctxR = cRough.getContext('2d');

  let rng = style === 'bronze' ? 4207 : style === 'limestone' ? 7713 : style === 'brick' ? 3109 : style === 'cyber' ? 9941 : 2029;
  const rnd = () => { rng = (rng * 1664525 + 1013904223) >>> 0; return rng / 4294967296; };

  const isGlass = style === 'glass' || style === 'cyber';
  const isBronze = style === 'bronze';
  const isStone = style === 'limestone';
  const isBrick = style === 'brick';

  // Vertical architectural sky-reflection gradient on base facade
  const baseGrad = ctxD.createLinearGradient(0, 0, 0, H);
  if (style === 'cyber') {
    baseGrad.addColorStop(0, '#14253e');
    baseGrad.addColorStop(0.55, '#0e1a2e');
    baseGrad.addColorStop(1, '#09111f');
  } else if (isGlass) {
    baseGrad.addColorStop(0, '#29466a');
    baseGrad.addColorStop(0.45, '#1a2f4a');
    baseGrad.addColorStop(1, '#111e31');
  } else if (isBronze) {
    baseGrad.addColorStop(0, '#3e332c');
    baseGrad.addColorStop(0.5, '#2b231e');
    baseGrad.addColorStop(1, '#1d1714');
  } else if (isStone) {
    baseGrad.addColorStop(0, '#d8cfc0');
    baseGrad.addColorStop(0.5, '#c6bba8');
    baseGrad.addColorStop(1, '#ada18d');
  } else {
    baseGrad.addColorStop(0, '#8d4b3c');
    baseGrad.addColorStop(0.55, '#7a3f32');
    baseGrad.addColorStop(1, '#5e2e24');
  }
  ctxD.fillStyle = baseGrad;
  ctxD.fillRect(0, 0, W, H);

  ctxE.fillStyle = '#000000';
  ctxE.fillRect(0, 0, W, H);
  ctxR.fillStyle = isGlass || isBronze ? '#525252' : '#c6c6c6';
  ctxR.fillRect(0, 0, W, H);

  // Subtle brick mortar courses for DUMBO / SoHo loft buildings
  if (isBrick) {
    ctxD.fillStyle = 'rgba(42, 22, 18, 0.22)';
    for (let y = 0; y < H; y += 8) ctxD.fillRect(0, y, W, 1);
  }

  const cols = isGlass || isBronze ? 16 : isStone ? 12 : 10;
  const rows = isGlass || isBronze ? 44 : isStone ? 36 : 24;
  const cw = W / cols;
  const rh = H / rows;
  const midMechRow = Math.floor(rows * 0.48);

  for (let r = 0; r < rows; r++) {
    const ry = r * rh;
    const isPenthouseMech = r < 2;
    const isMidMech = (isGlass || isBronze) && r === midMechRow;
    const isLobby = r >= rows - 2;

    // Horizontal architectural spandrel band
    const spandrelH = isGlass || isBronze ? Math.max(4, rh * 0.26) : Math.max(5, rh * 0.3);
    ctxD.fillStyle = isGlass ? '#111b29' : isBronze ? '#1d1612' : isStone ? '#b0a38e' : '#572a20';
    ctxD.fillRect(0, ry, W, spandrelH);
    ctxR.fillStyle = isGlass || isBronze ? '#787878' : '#d2d2d2';
    ctxR.fillRect(0, ry, W, spandrelH);

    // Crisp penthouse & mid-tower dark mechanical louver floors (zero lit windows!)
    if (isPenthouseMech || isMidMech) {
      ctxD.fillStyle = isStone ? '#6e685f' : '#0f1622';
      ctxD.fillRect(0, ry + spandrelH, W, rh - spandrelH);
      ctxD.fillStyle = 'rgba(180, 200, 225, 0.14)';
      for (let ly = ry + spandrelH + 2; ly < ry + rh - 1; ly += 3) {
        ctxD.fillRect(4, ly, W - 8, 1);
      }
      ctxR.fillStyle = '#a8a8a8';
      ctxR.fillRect(0, ry + spandrelH, W, rh - spandrelH);
      continue;
    }

    // Floor-level suite lighting bias (realistic contiguous occupied office floors!)
    const floorOcc = isLobby ? 0.92 : (rnd() < 0.42 ? 0.68 : 0.18);
    const floorWarmBias = isBrick ? 0.85 : isStone ? 0.78 : style === 'cyber' ? 0.35 : 0.6;

    for (let c = 0; c < cols; c++) {
      const padX = isGlass || isBronze ? 2.5 : isStone ? 6.5 : 8.5;
      const wx = c * cw + padX;
      const wy = ry + spandrelH + 1;
      const ww = cw - padX * 2;
      const wh = rh - spandrelH - 2;

      // Crisp aluminum/steel micro-mullion border
      ctxD.fillStyle = isGlass ? '#354c68' : isBronze ? '#524034' : isStone ? '#8c806f' : '#3a241d';
      ctxD.fillRect(wx - 1, wy - 1, ww + 2, wh + 2);

      // Determine window state: unlit twilight reflection vs dim vs bright occupied suite
      const roll = rnd();
      const lit = roll < floorOcc;
      const dimLit = !lit && roll < floorOcc + 0.16;

      // Unlit twilight sky reflection gradient inside glass pane
      const skyRefl = ctxD.createLinearGradient(0, wy, 0, wy + wh);
      if (isGlass) {
        skyRefl.addColorStop(0, r < rows * 0.4 ? '#355c87' : '#244163');
        skyRefl.addColorStop(1, '#122238');
      } else if (isBronze) {
        skyRefl.addColorStop(0, '#4d3b2c');
        skyRefl.addColorStop(1, '#1a1411');
      } else {
        skyRefl.addColorStop(0, '#2a3c54');
        skyRefl.addColorStop(1, '#151f2e');
      }
      ctxD.fillStyle = skyRefl;
      ctxD.fillRect(wx, wy, ww, wh);
      ctxR.fillStyle = '#141414'; // Glossy mirror glass pane
      ctxR.fillRect(wx, wy, ww, wh);

      if (lit || dimLit) {
        const isWarm = isLobby ? true : rnd() < floorWarmBias;
        const isCyanCyber = style === 'cyber' && rnd() < 0.48;
        const intensity = isLobby
          ? 0.82
          : dimLit
            ? 0.16 + rnd() * 0.14
            : 0.42 + rnd() * 0.52;

        // Realistic varied individual office window blinds (top blind partially drawn!)
        const blindRatio = isLobby ? 0 : (rnd() < 0.46 ? 0.25 + rnd() * 0.42 : 0);
        const litY = wy + wh * blindRatio;
        const litH = Math.max(2, wh * (1 - blindRatio));

        let diffFill, emisFill;
        if (isCyanCyber) {
          const isPink = rnd() < 0.35;
          diffFill = isPink ? '#f29bc6' : '#80f5e8';
          emisFill = isPink
            ? `rgba(244, 114, 182, ${intensity.toFixed(2)})`
            : `rgba(56, 242, 216, ${intensity.toFixed(2)})`;
        } else if (isWarm) {
          const amberShift = rnd() < 0.5;
          diffFill = amberShift ? '#e6c38c' : '#d8b684';
          emisFill = amberShift
            ? `rgba(255, 206, 134, ${intensity.toFixed(2)})`
            : `rgba(255, 224, 168, ${intensity.toFixed(2)})`;
        } else {
          diffFill = '#b7d4ec';
          emisFill = `rgba(196, 230, 255, ${(intensity * 0.88).toFixed(2)})`;
        }

        ctxD.fillStyle = diffFill;
        ctxD.fillRect(wx, litY, ww, litH);
        ctxE.fillStyle = emisFill;
        ctxE.fillRect(wx + 1, litY + 0.5, Math.max(1, ww - 2), Math.max(1, litH - 1));

        // Subtle horizontal blind slat / ceiling partition micro-detail
        if (blindRatio > 0.05) {
          ctxD.fillStyle = 'rgba(18, 28, 44, 0.55)';
          ctxD.fillRect(wx, wy, ww, wh * blindRatio);
          ctxE.fillStyle = `rgba(255, 210, 148, ${(intensity * 0.16).toFixed(2)})`;
          ctxE.fillRect(wx + 1, wy + 1, Math.max(1, ww - 2), Math.max(1, wh * blindRatio - 1));
        }

        // Subtle central glass mullion split inside wider windows
        if (ww > 18) {
          ctxD.fillStyle = 'rgba(15, 24, 38, 0.65)';
          ctxD.fillRect(wx + ww * 0.5, wy, 1, wh);
          ctxE.fillStyle = '#000000';
          ctxE.fillRect(wx + ww * 0.5, wy, 1, wh);
        }
      }
    }
  }

  const map = new THREE.CanvasTexture(cDiff);
  const emissiveMap = new THREE.CanvasTexture(cEmis);
  const roughnessMap = new THREE.CanvasTexture(cRough);
  for (const t of [map, emissiveMap, roughnessMap]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
  }
  map.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  const pack = { map, emissiveMap, roughnessMap };
  manhattanFacadeCache.set(style, pack);
  return pack;
}

const stripedAwningCache = new Map();
function createStripedAwningTexture(colorA, colorB) {
  const key = `${colorA}|${colorB}`;
  if (stripedAwningCache.has(key)) return stripedAwningCache.get(key);
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const ctx = c.getContext('2d');
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 === 0 ? colorA : colorB;
    ctx.fillRect(i * 16, 0, 16, 64);
  }
  // Subtle canvas hem shadow along front edge
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fillRect(0, 56, 128, 8);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  stripedAwningCache.set(key, tex);
  return tex;
}

let cachedSteamTexture = null;
function createSoftSteamTexture() {
  if (cachedSteamTexture) return cachedSteamTexture;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  g.addColorStop(0, 'rgba(232, 240, 250, 0.72)');
  g.addColorStop(0.45, 'rgba(214, 226, 242, 0.34)');
  g.addColorStop(1, 'rgba(200, 215, 235, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  cachedSteamTexture = new THREE.CanvasTexture(c);
  cachedSteamTexture.colorSpace = THREE.SRGBColorSpace;
  return cachedSteamTexture;
}

let cachedCirrusTexture = null;
function createCirrusCloudTexture() {
  if (cachedCirrusTexture) return cachedCirrusTexture;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 512, 256);
  const puffs = [
    [130, 128, 118, 42, 'rgba(255, 198, 162, 0.24)'],
    [256, 114, 175, 54, 'rgba(235, 206, 212, 0.26)'],
    [355, 134, 138, 40, 'rgba(182, 194, 228, 0.22)'],
    [210, 146, 155, 30, 'rgba(255, 186, 138, 0.28)'],
    [295, 102, 125, 34, 'rgba(165, 184, 222, 0.18)']
  ];
  for (const [cx, cy, rx, ry, col] of puffs) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, 4, 0, 0, rx);
    g.addColorStop(0, col);
    g.addColorStop(0.55, col.replace(/[\d.]+\)$/, '0.09)'));
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  cachedCirrusTexture = new THREE.CanvasTexture(c);
  cachedCirrusTexture.colorSpace = THREE.SRGBColorSpace;
  return cachedCirrusTexture;
}

const sfGroundTextureCache = new Map();
function createSfGroundMapTexture(mapId) {
  if (sfGroundTextureCache.has(mapId)) return sfGroundTextureCache.get(mapId);
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d');

  if (mapId === 'sf') {
    // Rich realistic urban concrete/neighborhood base
    ctx.fillStyle = '#6c706a';
    ctx.fillRect(0, 0, 1024, 1024);

    // Subtle varied neighborhood city blocks (terracotta, warm slate, sandy roofs, green yards)
    let rng = 2026;
    const rnd = () => { rng = (rng * 1664525 + 1013904223) >>> 0; return rng / 4294967296; };
    const blockSize = 48;
    for (let x = 32; x < 992; x += blockSize) {
      for (let y = 64; y < 992; y += blockSize) {
        ctx.fillStyle = rnd() < 0.35 ? '#7a756b' : rnd() < 0.65 ? '#6d736e' : '#857a6d';
        ctx.fillRect(x + 4, y + 4, blockSize - 8, blockSize - 8);
        // Tiny green backyard courtyards inside SF blocks!
        ctx.fillStyle = '#486646';
        ctx.fillRect(x + 12, y + 12, blockSize - 24, blockSize - 24);
      }
    }

    // Lush Green San Francisco Parks (Golden Gate Park strip, Presidio, Twin Peaks greenbelt, Dolores Park)
    const drawPark = (x, y, w, h, rot = 0) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.fillStyle = '#365b38';
      ctx.fillRect(-w / 2, -h / 2, w, h);
      ctx.fillStyle = '#447044';
      ctx.fillRect(-w / 2 + 8, -h / 2 + 8, w - 16, h - 16);
      ctx.restore();
    };
    drawPark(230, 515, 360, 118, 0);        // Golden Gate Park
    drawPark(165, 220, 230, 195, -0.08);    // The Presidio
    drawPark(275, 685, 225, 210, 0.2);      // Twin Peaks / Sutro Forest
    drawPark(590, 720, 74, 96, 0);          // Dolores Park
    // Stow Lake inside Golden Gate Park
    ctx.fillStyle = '#1e4e6e';
    ctx.beginPath();
    ctx.ellipse(215, 515, 38, 22, 0, 0, Math.PI * 2);
    ctx.fill();

    // Realistic Dark Asphalt SF Street Grid + Painted White Centerlines!
    ctx.strokeStyle = '#2d333b';
    ctx.lineWidth = 10;
    for (let i = 48; i < 990; i += blockSize) {
      ctx.beginPath(); ctx.moveTo(24, i); ctx.lineTo(1000, i); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(i, 48); ctx.lineTo(i, 1000); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(245, 230, 185, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([8, 8]);
    for (let i = 48; i < 990; i += blockSize) {
      ctx.beginPath(); ctx.moveTo(24, i); ctx.lineTo(1000, i); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(i, 48); ctx.lineTo(i, 1000); ctx.stroke();
    }
    ctx.setLineDash([]);

    // Iconic Diagonal Market Street Boulevard (Ferry Building SW toward Twin Peaks!)
    ctx.strokeStyle = '#262c34';
    ctx.lineWidth = 22;
    ctx.beginPath(); ctx.moveTo(860, 260); ctx.lineTo(395, 645); ctx.stroke();
    ctx.strokeStyle = '#f5d06e';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(860, 260); ctx.lineTo(395, 645); ctx.stroke();

    // Iconic Curved Embarcadero Waterfront Boulevard
    ctx.strokeStyle = '#2a3038';
    ctx.lineWidth = 20;
    ctx.beginPath();
    ctx.moveTo(420, 88);
    ctx.quadraticCurveTo(850, 95, 875, 275);
    ctx.lineTo(890, 960);
    ctx.stroke();

    // US-101 / Doyle Drive curving toward Golden Gate Bridge approach (NW)
    ctx.strokeStyle = '#2c323b';
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.moveTo(420, 96);
    ctx.quadraticCurveTo(220, 120, 165, 38);
    ctx.stroke();

    // The tide pools sit in a coastal headland, not on the city street grid.
    const bluff = ctx.createRadialGradient(44, 384, 31, 46, 385, 92);
    bluff.addColorStop(0, '#817964');
    bluff.addColorStop(0.62, '#717760');
    bluff.addColorStop(0.76, 'rgba(97, 112, 82, 0.95)');
    bluff.addColorStop(1, 'rgba(97, 112, 82, 0)');
    ctx.fillStyle = bluff;
    ctx.fillRect(0, 278, 144, 214);
  } else if (mapId === 'nyc') {
    ctx.fillStyle = '#313a47';
    ctx.fillRect(0, 0, 1024, 1024);
    ctx.strokeStyle = '#1e2530';
    ctx.lineWidth = 11;
    for (let i = 40; i < 1000; i += 44) {
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(1024, i); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 1024); ctx.stroke();
    }
    ctx.fillStyle = '#2e5e3d';
    ctx.fillRect(150, 75, 110, 230); // Central Park
  } else {
    ctx.fillStyle = '#5f6860';
    ctx.fillRect(0, 0, 1024, 1024);
    ctx.strokeStyle = '#2c333b';
    ctx.lineWidth = 14;
    ctx.beginPath(); ctx.arc(512, 512, 230, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(512, 0); ctx.lineTo(512, 1024); ctx.moveTo(0, 512); ctx.lineTo(1024, 512); ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  sfGroundTextureCache.set(mapId, tex);
  return tex;
}

// --- CRISP CUSTOM GLSL RAYLEIGH TWILIGHT SKY DOME (ZERO BLURRY STRETCHED HDRI BACKDROP!) ---
function createTwilightSkyDome() {
  const geo = new THREE.SphereGeometry(92, 48, 32);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uZenith: { value: new THREE.Color('#071326') },
      uMidSky: { value: new THREE.Color('#192c4d') },
      uHorizon: { value: new THREE.Color('#d9936a') },
      uSunDir: { value: new THREE.Vector3(-0.62, 0.16, -0.76).normalize() }
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uZenith;
      uniform vec3 uMidSky;
      uniform vec3 uHorizon;
      uniform vec3 uSunDir;
      varying vec3 vDir;
      void main() {
        float h = clamp(vDir.y, 0.0, 1.0);
        vec3 sky = mix(uHorizon, uMidSky, smoothstep(0.0, 0.22, h));
        sky = mix(sky, uZenith, smoothstep(0.18, 0.72, h));
        float sunAmt = max(dot(normalize(vDir), uSunDir), 0.0);
        // Crisp atmospheric Mie sunset glow + subtle solar halo
        sky += vec3(1.0, 0.72, 0.45) * pow(sunAmt, 14.0) * 0.48;
        sky += vec3(1.0, 0.92, 0.78) * pow(sunAmt, 240.0) * 1.1;
        // Darken below horizon cleanly so water blends seamlessly
        if (vDir.y < 0.0) sky = mix(uHorizon * 0.55, vec3(0.04, 0.09, 0.16), smoothstep(0.0, -0.18, vDir.y));
        gl_FragColor = vec4(sky, 1.0);
      }
    `
  });
  return new THREE.Mesh(geo, mat);
}

// --- PHOTOREALISTIC MULTI-SCALE FBM SAN FRANCISCO BAY WATER SHADER ---
function createBayWaterMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(-0.62, 0.34, -0.71).normalize() },
      uDeepColor: { value: new THREE.Color('#0a2945') },
      uShallowColor: { value: new THREE.Color('#174f70') },
      uSkyReflect: { value: new THREE.Color('#88b9de') },
      uWarmHorizon: { value: new THREE.Color('#e8b282') },
      uSunColor: { value: new THREE.Color('#fff1cc') }
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform vec3 uSkyReflect;
      uniform vec3 uWarmHorizon;
      uniform vec3 uSunColor;
      varying vec3 vWorldPos;

      float hash21(vec2 p) {
        p = fract(p * vec2(234.34, 435.345));
        p += dot(p, p + 34.23);
        return fract(p.x * p.y);
      }

      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbm(vec2 p, float t) {
        float v = 0.0;
        float amp = 0.5;
        mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
        vec2 drift = vec2(t * 0.22, -t * 0.15);
        for (int i = 0; i < 4; i++) {
          v += amp * vnoise(p + drift);
          p = rot * p * 2.07;
          drift *= -1.25;
          amp *= 0.48;
        }
        return v;
      }

      void main() {
        vec2 p = vWorldPos.xz * 1.45;
        float eps = 0.09;
        float h0 = fbm(p, uTime);
        float hx = fbm(p + vec2(eps, 0.0), uTime);
        float hz = fbm(p + vec2(0.0, eps), uTime);
        vec3 N = normalize(vec3((h0 - hx) * 0.36, 1.0, (h0 - hz) * 0.36));
        vec3 V = normalize(cameraPosition - vWorldPos);
        float ndv = max(dot(N, V), 0.0);
        float fresnel = pow(1.0 - ndv, 3.6);

        float shoreDist = clamp((length(vWorldPos.xz) - 6.5) / 14.0, 0.0, 1.0);
        vec3 waterBase = mix(uShallowColor, uDeepColor, shoreDist);
        vec3 skyTint = mix(uSkyReflect, uWarmHorizon, clamp(fresnel * 0.85, 0.0, 0.75));
        vec3 col = mix(waterBase, skyTint, clamp(0.14 + fresnel * 0.68, 0.0, 0.82));

        // Delicate realistic sun-glint sparkles across micro-chop
        vec3 H = normalize(uSunDir + V);
        float glint = pow(max(dot(N, H), 0.0), 220.0);
        float sheen = pow(max(dot(N, H), 0.0), 28.0);
        col += uSunColor * (glint * 1.25 + sheen * 0.14);

        // Soft Pacific atmospheric perspective blending seamlessly into horizon sky
        float fogDist = length(vWorldPos.xz);
        float fogAmt = smoothstep(22.0, 56.0, fogDist);
        col = mix(col, vec3(0.45, 0.56, 0.68), fogAmt);

        gl_FragColor = vec4(col, 1.0);
      }
    `
  });
}

export function createFogsplitWorld({ container, overlayLayer, audio, journal, onDiscoverOddity, onEnterInterior, onExitInterior, onPlaqueRead, onSliceCell, onMergeParent, onHoverLeaf, getSfStory, onSfTarget }) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#1c2a42');
  scene.fog = new THREE.FogExp2('#1f2f47', 0.0155);

  const renderer = new THREE.WebGLRenderer({
    // Scene MSAA lives on EffectComposer's single-pass scene render target; OutputPass only draws a fullscreen quad to the canvas.
    antialias: false,
    powerPreference: 'high-performance',
    alpha: false
  });
  const glCtx = renderer.getContext();
  const glDebug = glCtx?.getExtension?.('WEBGL_debug_renderer_info');
  const deviceProfile = detectDeviceProfile({
    webgl: {
      maxTextureSize: renderer.capabilities?.maxTextureSize || 0,
      maxAnisotropy: renderer.capabilities?.getMaxAnisotropy?.() || 4,
      renderer: glDebug ? String(glCtx.getParameter(glDebug.UNMASKED_RENDERER_WEBGL) || '') : ''
    }
  });
  const scaleLod = createScaleLodManager({ deviceProfile, mapId: 'sf', maxCars: MAX_DRIVERS });

  // Count the whole frame, rather than only the composer's last fullscreen pass.
  renderer.info.autoReset = false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  // Real Cinematic PerspectiveCamera with smooth OrbitControls + Succession Helicopter Flyover!
  const initW = container.clientWidth || window.innerWidth;
  const initH = container.clientHeight || window.innerHeight;
  const surfaceDetail = createSurfaceDetailController({
    THREE,
    renderer,
    quality: detailQualityFromDeviceTier(deviceProfile.tier),
    width: initW,
    height: initH,
    dpr: Math.min(window.devicePixelRatio || 1, deviceProfile.dprCap)
  });
  renderer.setPixelRatio(surfaceDetail.getStats().pixelRatio);
  const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.15, 200);
  // Keep EffectComposer's secondary writeBuffer single-sampled with no depth; restrict MSAA strictly to the scene pass.
  const composerBaseTarget = createMultisampledComposerTarget({
    THREE,
    renderer,
    width: initW,
    height: initH,
    samples: 0,
    depthBuffer: false
  });
  const composer = new EffectComposer(renderer, composerBaseTarget);
  const renderPass = new RenderPass(scene, camera);
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(initW, initH), 0.34, 0.55, 0.78);
  bloomPass.enabled = deviceProfile.bloomEnabled;
  const outputPass = new OutputPass();
  composer.addPass(renderPass);
  composer.addPass(bloomPass);
  composer.addPass(outputPass);
  configureComposerSinglePassMsaa({
    THREE,
    composer,
    renderer,
    outputPass,
    width: initW,
    height: initH,
    samples: surfaceDetail.budget.msaaSamples
  });
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.maxPolarAngle = Math.PI * 0.46;
  controls.minPolarAngle = Math.PI * 0.1;
  controls.minDistance = 2.1;
  controls.maxDistance = 32;
  controls.touches.ONE = THREE.TOUCH.PAN;
  controls.touches.TWO = THREE.TOUCH.DOLLY_PAN;
  controls.screenSpacePanning = false;
  controls.zoomToCursor = true;
  // Free-roam camera controls: Left-drag orbits, Right-drag pans, scroll/pinch zooms; short taps inspect oddities, landmarks & people.
  controls.mouseButtons = {
    LEFT: THREE.MOUSE.ROTATE,
    MIDDLE: THREE.MOUSE.DOLLY,
    RIGHT: THREE.MOUSE.PAN
  };

  let currentMapId = null;
  let cameraPreset = 'aerial'; // 'aerial' | 'skyline' | 'flyover'
  const camTargetGoal = new THREE.Vector3(0.2, 0.4, 0.0);
  const camPosGoal = new THREE.Vector3(11.5, 15.8, 12.8);
  let camTransitioning = false;
  let manualView = false;
  let gatewayTour = null; // active Pune Sahyadri Gateway Flyover tour
  let gatewayCycleIdx = 0;
  const puneFrontierBounds = getFrontierWorldBounds();
  function stopGatewayTour() { gatewayTour = null; }
  controls.addEventListener('start', () => {
    stopGatewayTour();
    manualView = true;
    camTransitioning = false;
  });
  let helicopter = null;

  // Close-up on a person (People mode). Pune's people are drawn at true scale (~1.4 cm tall in world units), so the orbit/near
  // limits are lowered to street level while People mode is on or someone is selected, then restored.
  let restoreOrbitLimits = false;
  let streetMode = false;
  function releaseOrbitLimits() {
    if (controls.minDistance >= 2.1 && camera.near >= 0.15) return;
    const dir = camera.position.clone().sub(controls.target);
    if (dir.length() < 2.1) {
      const horizontal = Math.hypot(dir.x, dir.z) || 1;
      camTargetGoal.copy(controls.target);
      camPosGoal.set(controls.target.x + dir.x / horizontal * 2.4, controls.target.y + 1.6, controls.target.z + dir.z / horizontal * 2.4);
      restoreOrbitLimits = true; manualView = false; camTransitioning = true;
    } else {
      controls.minDistance = 2.1; camera.near = 0.15; camera.updateProjectionMatrix();
    }
  }
  function setStreetLevel(on) {
    streetMode = Boolean(on);
    if (streetMode) { controls.minDistance = 0.04; return; }
    releaseOrbitLimits();
  }
  function focusPerson(w) {
    if (!w) {
      if (!streetMode) releaseOrbitLimits();
      return;
    }
    stopGatewayTour();
    const dir = camera.position.clone().sub(controls.target);
    dir.y = 0;
    if (dir.lengthSq() < 1e-6) dir.set(0, 0, 1);
    dir.normalize();
    const d = w.cat ? 0.02 : 0.05;
    const y = (w.y || 0) + (w.cat ? 0.002 : 0.008);
    controls.minDistance = 0.012;
    camTargetGoal.set(w.x, y, w.z);
    camPosGoal.set(w.x + dir.x * d, y + d * 0.4, w.z + dir.z * d);
    // manualView pauses the automatic flyover orbit, which would otherwise overwrite this close-up every frame.
    restoreOrbitLimits = false; manualView = true; camTransitioning = true;
  }
  function applyCameraPreset(preset, instant = false) {
    stopGatewayTour();
    if (currentMapId === 'sf') {
      restoreOrbitLimits = false;
      controls.minDistance = 2.1;
      camera.near = 0.15;
      camera.updateProjectionMatrix();
    }
    manualView = false;
    cameraPreset = preset;
    if (preset === 'skyline') {
      if (currentMapId === 'nyc') {
        // Dramatic Succession opening credits low dusk angle looking across East River & Brooklyn Bridge into One WTC + Midtown!
        camPosGoal.set(9.4, 3.6, 8.2);
        camTargetGoal.set(-2.4, 1.85, 0.8);
      } else if (currentMapId === 'pune') {
        // Low south-east vantage looking north-west across the Mula–Mutha toward the Sahyadri ridge line.
        camPosGoal.set(5.8, 2.7, 11.2);
        camTargetGoal.set(-2.2, 1.1, -9.5);
      } else {
        camPosGoal.set(11.8, 4.9, 9.6);
        camTargetGoal.set(-0.6, 0.9, -1.2);
      }
    } else if (preset === 'flyover') {
      camPosGoal.set(8.8, 4.2, 10.5);
      camTargetGoal.set(-2.2, 1.6, 0.4);
    } else {
      camPosGoal.set(10.6, 15.2, 12.2);
      camTargetGoal.set(0.0, 0.35, -0.2);
    }
    if (instant) {
      camera.position.copy(camPosGoal);
      controls.target.copy(camTargetGoal);
      controls.update();
      camTransitioning = false;
    } else {
      camTransitioning = true;
    }
  }
  applyCameraPreset('aerial', true);

  // Crisp Rayleigh Twilight Sky Dome (ZERO blurry stretched shoreline background!) + HDRI strictly for PBR metallic/glass reflections
  scene.background = new THREE.Color('#0c1b30');
  scene.fog = new THREE.FogExp2('#1d2b42', 0.0115);
  const skyDome = createTwilightSkyDome();
  const skyMat = skyDome.material;
  scene.add(skyDome);
  const pmrem = new THREE.PMREMGenerator(renderer);
  new RGBELoader().load('/sev1/assets/hdri/twilight_dusk.hdr', hdrTex => {
    hdrTex.mapping = THREE.EquirectangularReflectionMapping;
    const envRT = pmrem.fromEquirectangular(hdrTex);
    scene.environment = envRT.texture;
    hdrTex.dispose();
  }, undefined, () => {});

  // Crisp California Late-Afternoon Sunlight + Pacific Sky Fill
  const hemi = new THREE.HemisphereLight('#d6ebff', '#3a4b5c', 0.95);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight('#ffe4bc', 2.2);
  sun.position.set(-15, 14, -13);
  sun.castShadow = true;
  sun.shadow.mapSize.set(deviceProfile.shadowMapSize, deviceProfile.shadowMapSize);
  sun.shadow.camera.near = 2;
  sun.shadow.camera.far = 56;
  const sc = 13;
  sun.shadow.camera.left = -sc;
  sun.shadow.camera.right = sc;
  sun.shadow.camera.top = sc;
  sun.shadow.camera.bottom = -sc;
  sun.shadow.bias = -0.0005;
  scene.add(sun);

  const fillLight = new THREE.DirectionalLight('#8bc8ff', 0.62);
  fillLight.position.set(14, 12, 12);
  scene.add(fillLight);

  // Real Shimmering San Francisco Bay Ocean Mesh
  const waterMat = createBayWaterMaterial();
  const waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(140, 140, 1, 1), waterMat);
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.y = -0.04;
  scene.add(waterMesh);

  // Reusable Architectural PBR Textures + Real Cliff/Grass PBR Sets for Marin Headlands!
  const glassTex = createSkyscraperTextures('glass');
  const stoneTex = createSkyscraperTextures('stone');
  const vicTex = createSkyscraperTextures('victorian');
  const texLoader = new THREE.TextureLoader();
  const loadTile = (url, rx, ry, srgb = false) => {
    const t = texLoader.load(url);
    return surfaceDetail.configureTexture(t, { repeatX: rx, repeatY: ry, srgb, anisotropy: deviceProfile.maxAnisotropy });
  };
  const asphaltDiff = loadTile('/sev1/assets/textures/asphalt_diff.jpg', 24, 24, true);
  const asphaltNor = loadTile('/sev1/assets/textures/asphalt_nor.jpg', 24, 24, false);
  const asphaltRough = loadTile('/sev1/assets/textures/asphalt_rough.jpg', 24, 24, false);
  const stoneDiff = loadTile('/sev1/assets/textures/stone_diff.jpg', 6, 6, true);
  const stoneNor = loadTile('/sev1/assets/textures/stone_nor.jpg', 6, 6, false);
  const cliffDiff = loadTile('/sev1/assets/textures/cliff_diff.jpg', 7, 5, true);
  const cliffNor = loadTile('/sev1/assets/textures/cliff_nor.jpg', 7, 5, false);

  // Load Real High-Detail GLB Assets from /sev1/assets/models/!
  const gltfLoader = new GLTFLoader();
  let carTemplate = null;
  let carLoad;
  let ownedCar = null;
  let driveTime = 0;
  let driveSpeed = 0;
  const driveStops = [[-.84, -1.16], [-.84, .65], [1.30, .65], [1.30, -1.16]];
  function stopSfDrive() {
    if (!ownedCar) return;
    scene.remove(ownedCar);
    ownedCar = null;
    driveSpeed = 0;
  }
  function updateSfDrive(dt) {
    if (!ownedCar) return;
    driveTime = (driveTime + Math.min(.1, dt) * driveSpeed) % driveStops.length;
    const segment = Math.floor(driveTime);
    const u = driveTime - segment;
    const [x0, z0] = driveStops[segment];
    const [x1, z1] = driveStops[(segment + 1) % driveStops.length];
    const x = x0 + (x1 - x0) * u, z = z0 + (z1 - z0) * u;
    ownedCar.position.set(x, getTerrainHeight('sf', x, z) + .02, z);
    ownedCar.rotation.y = Math.atan2(x1 - x0, z1 - z0) + Math.PI / 2;
    if (driveSpeed > 0) focusWorldPoint({ x, z, dist: .9, bearing: [-.36, .93] });
  }
  let cypressTemplate = null;
  let pineTemplate = null;
  let lampTemplate = null;
  let cafeSetTemplate = null;

  const glbCarGroup = new THREE.Group();
  scene.add(glbCarGroup);
  const carPool = [];

  const glbPropsGroup = new THREE.Group();
  const glbTreeGroup = new THREE.Group();
  const glbLampGroup = new THREE.Group();
  const glbCafeGroup = new THREE.Group();
  glbPropsGroup.add(glbTreeGroup, glbLampGroup, glbCafeGroup);
  scene.add(glbPropsGroup);

  // Shared 1-draw-call instanced canopy proxy for far-zoom tree LOD (zero allocation on LOD switch)
  const MAX_SHARED_TREES = 64;
  const treeProxyGeo = new THREE.ConeGeometry(0.18, 0.54, 6);
  treeProxyGeo.translate(0, 0.31, 0);
  const treeProxyMat = new THREE.MeshStandardMaterial({ color: '#3b6e3d', roughness: 0.9, metalness: 0.02 });
  const treeProxyMesh = new THREE.InstancedMesh(treeProxyGeo, treeProxyMat, MAX_SHARED_TREES);
  treeProxyMesh.count = 0;
  treeProxyMesh.castShadow = false;
  treeProxyMesh.receiveShadow = true;
  treeProxyMesh.visible = false;
  glbPropsGroup.add(treeProxyMesh);

  const propDummy = new THREE.Object3D();
  const managedTrees = [];
  const treeProxyEntries = [];
  const mapLamps = [];
  const evolutionLamps = [];
  const managedCafes = [];
  const managedEvolutionNodes = [];
  let lastTreeScale = -1;
  let lastLampScale = -1;
  let lastCafeScale = -1;
  let currentEvoZoomMult = scaleLod.getEvolutionZoomMultiplier();

  // 48 Animated Strolling Sidewalk Pedestrians (living city street life on maps without a native crowd)
  const PED_COUNT = 48;
  const pedBodyMesh = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.022, 0.028, 0.095, 7),
    new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.65 }),
    PED_COUNT
  );
  const pedHeadMesh = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.024, 8, 7),
    new THREE.MeshStandardMaterial({ color: '#e9c4a6', roughness: 0.55 }),
    PED_COUNT
  );
  pedBodyMesh.castShadow = deviceProfile.castPropShadows;
  pedBodyMesh.frustumCulled = false;
  pedHeadMesh.frustumCulled = false;
  scene.add(pedBodyMesh, pedHeadMesh);

  const pedestrians = [];
  const PED_COATS = ['#1e3a5f', '#7c2d12', '#1f2937', '#3f6212', '#9a3412', '#334155', '#b45309', '#475569'];
  for (let i = 0; i < PED_COUNT; i++) {
    const alongX = i % 2 === 0;
    const laneCoord = 144 + ((i * 73) % 720);
    pedestrians.push({
      alongX,
      fixed: laneCoord,
      pos: 120 + ((i * 139) % 760),
      dir: i % 3 === 0 ? -1 : 1,
      speed: 7 + (i % 5) * 2.2,
      coat: PED_COATS[i % PED_COATS.length],
      phase: i * 1.7
    });
  }

  const CAR_PAINTS = ['#f4f6f9', '#d6dde6', '#1d3557', '#f5c02b', '#b91c1c', '#0f766e', '#334155', '#e2e8f0'];

  function normalizeModelScale(root, targetHeight, castShadow = true) {
    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.y, 0.001);
    const s = targetHeight / maxDim;
    root.scale.setScalar(s);
    const box2 = new THREE.Box3().setFromObject(root);
    root.position.y -= box2.min.y;
    root.traverse(child => {
      if (child.isMesh) {
        child.castShadow = castShadow;
        child.receiveShadow = true;
      }
    });
  }

  function populateRealCars() {
    const highCap = Math.min(MAX_DRIVERS, deviceProfile.maxHighDetailCars);
    if (!carTemplate || carPool.length > 0 || highCap <= 0) return;
    for (let i = 0; i < highCap; i++) {
      const wrapper = new THREE.Group();
      const clone = carTemplate.clone(true);
      const paintHex = CAR_PAINTS[i % CAR_PAINTS.length];
      const bodyMats = [];
      clone.traverse(ch => {
        if (ch.isMesh && ch.material) {
          const m = ch.material.clone();
          // Tint primary body panels while leaving glass/tires realistic
          if (m.color && m.roughness < 0.7 && (m.color.r + m.color.g + m.color.b) > 0.35) {
            m.color.set(paintHex);
            m.metalness = 0.55;
            m.roughness = 0.22;
            bodyMats.push(m);
          }
          ch.castShadow = deviceProfile.castVehicleShadows;
          ch.material = m;
        }
      });
      // Tight lane-sized Dispatch Halo Ring (scales cleanly with zoom via ScaleLodManager)
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.11, 0.155, 20),
        new THREE.MeshBasicMaterial({ color: '#22e3b8', transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.015;
      wrapper.add(clone, ring);
      wrapper.visible = false;
      glbCarGroup.add(wrapper);
      carPool.push({ wrapper, ring, bodyMats, paintIdx: i % CAR_PAINTS.length });
    }
  }

  // Shared glowing lamp bulb & warm pavement halo resources (zero allocation churn on GLB reload or LOD switches)
  const lampBulbGeo = new THREE.SphereGeometry(0.032, 8, 8);
  const lampBulbMat = new THREE.MeshBasicMaterial({ color: '#ffdf9e' });
  const lampHaloGeo = new THREE.SphereGeometry(0.072, 8, 8);
  const lampHaloMat = new THREE.MeshBasicMaterial({ color: '#ffd98a', transparent: true, opacity: 0.28, depthWrite: false });
  const lampPoolGeo = new THREE.CircleGeometry(0.24, 14);
  lampPoolGeo.rotateX(-Math.PI / 2);
  const lampPoolMat = new THREE.MeshBasicMaterial({ color: '#ffdf9e', transparent: true, opacity: 0.14, depthWrite: false });
  const lampFallbackPoleGeo = new THREE.CylinderGeometry(0.01, 0.015, 0.34, 6);
  const lampFallbackPoleMat = new THREE.MeshStandardMaterial({ color: '#1f2937', roughness: 0.45, metalness: 0.8 });
  lampFallbackPoleMat.userData.sharedMat = true;

  function applyLampEntryLod(entry, lod) {
    const showHigh = lod === 'high' && Boolean(entry.glb);
    if (entry.glb) entry.glb.visible = showHigh;
    if (entry.pole) entry.pole.visible = lod !== 'low' && !showHigh;
    if (entry.halo) entry.halo.visible = lod !== 'low';
    if (entry.pool) entry.pool.visible = lod === 'high';
  }

  function addGlowingStreetLamp(parent, wx, wy, wz, trackLod = false, { isEvolution = false } = {}) {
    const g = new THREE.Group();
    let glb = null;
    if (lampTemplate) {
      glb = lampTemplate.clone(true);
      glb.userData.fromGlb = true;
      g.add(glb);
    }
    const pole = new THREE.Mesh(lampFallbackPoleGeo, lampFallbackPoleMat);
    pole.userData.sharedGeo = true;
    pole.userData.sharedMat = true;
    pole.position.y = 0.17;
    pole.visible = !glb;
    g.add(pole);

    const bulb = new THREE.Mesh(lampBulbGeo, lampBulbMat);
    bulb.userData.sharedGeo = true;
    bulb.userData.sharedMat = true;
    bulb.position.y = 0.345;
    const halo = new THREE.Mesh(lampHaloGeo, lampHaloMat);
    halo.userData.sharedGeo = true;
    halo.userData.sharedMat = true;
    halo.position.y = 0.345;
    const pool = new THREE.Mesh(lampPoolGeo, lampPoolMat);
    pool.userData.sharedGeo = true;
    pool.userData.sharedMat = true;
    pool.position.y = 0.012;
    g.add(bulb, halo, pool);
    g.position.set(wx, wy, wz);
    parent.add(g);

    const entry = { group: g, glb, pole, bulb, halo, pool, baseScale: 1 };
    if (trackLod) {
      applyLampEntryLod(entry, scaleLod.getLod('lamp'));
      if (isEvolution) {
        evolutionLamps.push(entry);
      } else {
        g.scale.setScalar(scaleLod.getScale('lamp'));
        mapLamps.push(entry);
      }
    } else {
      // Untracked lamps keep a stable device-appropriate visible detail level instead of freezing at aerial 'low'.
      applyLampEntryLod(entry, deviceProfile.maxLod === 'high' ? 'high' : 'medium');
    }
    return g;
  }

  function keepPropByDensity(idx) {
    if (deviceProfile.propDensity >= 1) return true;
    return (((idx * 7 + 3) % 10) / 10) < deviceProfile.propDensity;
  }

  function refreshTreeProxyBounds() {
    treeProxyMesh.boundingSphere = null;
    treeProxyMesh.boundingBox = null;
    if (treeProxyMesh.count > 0) treeProxyMesh.computeBoundingSphere();
  }

  function applyTreeGroupLod(lod) {
    const hasGlbTrees = glbTreeGroup.children.length > 0;
    const useProxy = treeProxyMesh.count > 0 && (lod === 'low' || !hasGlbTrees);
    glbTreeGroup.visible = hasGlbTrees && !useProxy;
    treeProxyMesh.visible = useProxy;
  }

  function applyTreeZoomScale(scale, force = false) {
    if (!force && Math.abs(scale - lastTreeScale) <= 1e-4) return;
    lastTreeScale = scale;
    for (let i = 0; i < managedTrees.length; i++) {
      const t = managedTrees[i];
      t.obj.scale.set(t.bx * scale, t.by * scale, t.bz * scale);
    }
    const n = treeProxyEntries.length;
    treeProxyMesh.count = n;
    if (n > 0) {
      for (let i = 0; i < n; i++) {
        const e = treeProxyEntries[i];
        propDummy.position.set(e.wx, e.wy, e.wz);
        propDummy.rotation.set(0, e.rotY, 0);
        propDummy.scale.setScalar(e.baseScale * scale);
        propDummy.updateMatrix();
        treeProxyMesh.setMatrixAt(i, propDummy.matrix);
      }
      treeProxyMesh.instanceMatrix.needsUpdate = true;
    }
    refreshTreeProxyBounds();
  }

  function applyLampZoomScale(scale, force = false) {
    if (!force && Math.abs(scale - lastLampScale) <= 1e-4) return;
    lastLampScale = scale;
    for (let i = 0; i < mapLamps.length; i++) {
      const l = mapLamps[i];
      l.group.scale.setScalar(l.baseScale * scale);
    }
  }

  function applyCafeZoomScale(scale, force = false) {
    if (!force && Math.abs(scale - lastCafeScale) <= 1e-4) return;
    lastCafeScale = scale;
    for (let i = 0; i < managedCafes.length; i++) {
      const c = managedCafes[i];
      c.obj.scale.set(c.bx * scale, c.by * scale, c.bz * scale);
    }
  }

  function applyEvolutionZoomScale(scale, force = false) {
    const mult = scaleLod.getEvolutionZoomMultiplier(scale);
    if (!force && Math.abs(mult - currentEvoZoomMult) <= 1e-4) return;
    currentEvoZoomMult = mult;
    for (let i = 0; i < managedEvolutionNodes.length; i++) {
      const e = managedEvolutionNodes[i];
      e.obj.scale.setScalar(Math.max(0.01, e.baseScale * e.popFactor * currentEvoZoomMult));
    }
  }

  // Register shared world-prop LOD & zoom-scale adapters once; zero per-frame allocations.
  scaleLod.register('props-trees', 'tree', {
    onLodChange(lod) {
      applyTreeGroupLod(lod);
    },
    onScaleChange(scale) {
      applyTreeZoomScale(scale);
    }
  });
  scaleLod.register('props-lamps', 'lamp', {
    onLodChange(lod) {
      for (let i = 0; i < mapLamps.length; i++) applyLampEntryLod(mapLamps[i], lod);
      for (let i = 0; i < evolutionLamps.length; i++) applyLampEntryLod(evolutionLamps[i], lod);
    },
    onScaleChange(scale) {
      applyLampZoomScale(scale);
    }
  });
  scaleLod.register('props-cafes', 'cafe', {
    onLodChange(lod) {
      glbCafeGroup.visible = lod !== 'low';
    },
    onScaleChange(scale) {
      applyCafeZoomScale(scale);
    }
  });
  scaleLod.register('props-evolution', 'evolution', {
    onScaleChange(scale) {
      applyEvolutionZoomScale(scale);
    }
  });

  function populateRealTreesAndLamps(mapId) {
    glbTreeGroup.clear();
    glbLampGroup.clear();
    glbCafeGroup.clear();
    managedTrees.length = 0;
    treeProxyEntries.length = 0;
    mapLamps.length = 0;
    managedCafes.length = 0;
    treeProxyMesh.count = 0;

    if (mapId === 'sf') {
      const treeSpots = [
        // Golden Gate Park lush forest
        [-4.9, 0.1], [-4.3, -0.3], [-3.8, 0.25], [-3.2, -0.15], [-2.7, 0.3], [-2.1, -0.1], [-4.5, 0.45], [-3.5, 0.5],
        // Presidio cypress groves
        [-5.1, -3.5], [-4.5, -4.1], [-3.9, -3.4], [-4.8, -2.8], [-3.4, -4.4], [-2.9, -3.7],
        // Twin Peaks / Mt Sutro forest
        [-3.8, 1.9], [-2.8, 2.7], [-2.3, 1.8], [-3.4, 3.0], [-4.1, 2.6],
        // Marin Headlands coastal pines
        [-5.8, -11.4], [-4.1, -11.9], [-2.4, -11.2], [-6.9, -12.3]
      ];
      for (let i = 0; i < treeSpots.length; i++) {
        if (!keepPropByDensity(i)) continue;
        const [wx, wz] = treeSpots[i];
        const y = wz < -9 ? 0.65 : getTerrainHeight('sf', wx, wz);
        const sVar = 0.72 + (i % 4) * 0.16;
        const rotY = i * 1.3;
        if (treeProxyEntries.length < MAX_SHARED_TREES) {
          treeProxyEntries.push({ wx, wy: y - 0.03, wz, rotY, baseScale: sVar });
        }
        const tpl = (i % 2 === 0 ? cypressTemplate : pineTemplate) || cypressTemplate || pineTemplate;
        if (!tpl) continue;
        const t = tpl.clone(true);
        t.position.set(wx, y - 0.03, wz);
        t.rotation.y = rotY;
        t.scale.multiplyScalar(sVar);
        managedTrees.push({ obj: t, bx: t.scale.x, by: t.scale.y, bz: t.scale.z });
        glbTreeGroup.add(t);
      }
      const lampSpots = [
        [4.8, -3.2], [5.1, -1.8], [5.15, -0.2], [5.2, 1.4], [5.25, 3.0],
        [3.4, -1.2], [2.1, -0.1], [0.8, 1.0], [-0.5, 2.0]
      ];
      for (let i = 0; i < lampSpots.length; i++) {
        if (!keepPropByDensity(i)) continue;
        const [wx, wz] = lampSpots[i];
        const y = getTerrainHeight('sf', wx, wz);
        addGlowingStreetLamp(glbLampGroup, wx, y, wz, true);
      }
      // Real-life SF Cafés, Bistro Patios & Pubs outdoor tables (cafe_set.glb)
      if (cafeSetTemplate) {
        const patioSpots = [
          [5.05, -2.55], [4.95, -1.95], // Embarcadero Waterfront Oyster & Coffee Patios
          [1.95, -2.85], [2.35, -3.45], // North Beach Trattoria & Espresso Corner
          [1.55, 2.85], [2.05, 3.35],   // Mission Taqueria & Corner Bakery
          [0.45, -1.85], [-1.35, -2.75] // Nob Hill Jazz Pub & Russian Hill Wine Bar
        ];
        for (let i = 0; i < patioSpots.length; i++) {
          if (!keepPropByDensity(i)) continue;
          const [wx, wz] = patioSpots[i];
          const c = cafeSetTemplate.clone(true);
          const y = getTerrainHeight('sf', wx, wz);
          c.position.set(wx, y, wz);
          c.rotation.y = i * 0.8;
          managedCafes.push({ obj: c, bx: c.scale.x, by: c.scale.y, bz: c.scale.z });
          glbCafeGroup.add(c);
        }
      }
    } else if (mapId === 'nyc') {
      // 42 Real GLB Trees across Central Park, Battery Park, Brooklyn Bridge Park / DUMBO & Manhattan avenue planters!
      const nycTreeSpots = [
        // Central Park (x: -5.8..-3.2, z: -5.8..-2.8 — framing the Jacqueline Kennedy Onassis Reservoir!)
        [-5.75, -5.65, 0.25], [-5.25, -5.75, 0.25], [-4.58, -5.72, 0.25], [-3.88, -5.68, 0.25], [-3.28, -5.52, 0.25],
        [-5.78, -4.85, 0.25], [-5.68, -4.05, 0.25], [-5.75, -3.18, 0.25], [-5.35, -4.45, 0.25],
        [-3.28, -4.78, 0.25], [-3.32, -3.92, 0.25], [-3.28, -3.02, 0.25], [-3.65, -4.35, 0.25],
        [-5.18, -2.88, 0.25], [-4.52, -2.86, 0.25], [-3.82, -2.92, 0.25],
        // Battery Park southern Manhattan waterfront promenade (x: -5.2..-2.2, z: 5.5..6.2)
        [-5.15, 5.72, 0.23], [-4.62, 5.98, 0.23], [-4.02, 5.66, 0.23], [-3.46, 6.08, 0.23],
        [-2.88, 5.74, 0.23], [-2.32, 5.96, 0.23], [-4.86, 6.16, 0.23], [-3.18, 5.56, 0.23],
        // Brooklyn Bridge Park / DUMBO waterfront (x: 1.3..2.2, z: -4.5..5.2)
        [1.34, -4.35, 0.23], [1.44, -3.25, 0.23], [1.38, -2.05, 0.23], [1.42, -0.42, 0.23],
        [1.36, 0.82, 0.23], [1.44, 1.98, 0.23], [1.38, 3.12, 0.23], [1.42, 4.32, 0.23],
        [1.52, 5.12, 0.23], [2.05, 5.16, 0.23],
        // Manhattan avenue planters (FDR, Broadway, 5th Ave & SoHo street trees)
        [-1.08, -4.45, 0.23], [-1.08, -2.55, 0.23], [-1.08, -0.15, 0.23], [-1.08, 2.25, 0.23],
        [-1.08, 4.45, 0.23], [-2.92, 1.25, 0.23], [-4.65, 1.25, 0.23], [-2.92, 3.25, 0.23]
      ];
      for (let i = 0; i < nycTreeSpots.length; i++) {
        if (!keepPropByDensity(i)) continue;
        const [wx, wz, wy] = nycTreeSpots[i];
        const inPark = wx < -3.0 && wz < -2.6;
        const sVar = (inPark ? 0.82 : 0.62) + (i % 4) * 0.12;
        const rotY = i * 1.15;
        if (treeProxyEntries.length < MAX_SHARED_TREES) {
          treeProxyEntries.push({ wx, wy, wz, rotY, baseScale: sVar });
        }
        const tpl = (i % 2 === 0 ? cypressTemplate : pineTemplate) || cypressTemplate || pineTemplate;
        if (!tpl) continue;
        const t = tpl.clone(true);
        t.position.set(wx, wy, wz);
        t.rotation.y = rotY;
        t.scale.multiplyScalar(sVar);
        managedTrees.push({ obj: t, bx: t.scale.x, by: t.scale.y, bz: t.scale.z });
        glbTreeGroup.add(t);
      }

      // 23 Real GLB Street Lamps topped with warm golden glowing bulbs (#ffdf9e)!
      const nycLampSpots = [
        // Manhattan FDR / East River Esplanade
        [-0.96, -5.35], [-0.96, -3.2], [-0.96, -1.1], [-0.96, 1.15], [-0.96, 3.25], [-0.96, 5.25],
        // Manhattan West St waterfront
        [-6.32, -4.6], [-6.32, -1.8], [-6.32, 1.4], [-6.32, 4.5],
        // Broadway & 5th Ave corridors
        [-2.82, -2.35], [-2.82, -0.55], [-2.82, 1.25], [-2.82, 3.15], [-2.82, 4.95],
        [-4.62, 1.25], [-4.62, 3.15], [-4.62, 4.95],
        // DUMBO / Brooklyn Bridge Park Promenade
        [1.06, -4.2], [1.06, -2.0], [1.06, 0.2], [1.06, 2.45], [1.06, 4.65]
      ];
      for (let i = 0; i < nycLampSpots.length; i++) {
        if (!keepPropByDensity(i)) continue;
        const [wx, wz] = nycLampSpots[i];
        addGlowingStreetLamp(glbLampGroup, wx, 0.235, wz, true);
      }

      // 10 Real GLB Sidewalk Cafe Sets outside SoHo / DUMBO / West Village / FiDi storefronts!
      if (cafeSetTemplate) {
        const nycPatioSpots = [
          [-1.08, 1.45, 0],     // Katz's Deli
          [-2.92, 1.45, 0.4],   // Balthazar
          [-4.79, 1.45, 0.8],   // Blue Note Jazz
          [1.29, 3.25, 3.14],   // Grimaldi's DUMBO
          [-4.18, 0.98, 1.57],  // Joe's Pizza
          [-1.08, -0.45, 0.2],  // Veselka
          [-1.08, 3.45, 0.6],   // Russ & Daughters
          [-3.15, 5.41, 1.57],  // Stone St Tavern
          [-1.08, 5.15, 0.3],   // Fulton Oyster Bar
          [1.29, 1.15, 2.9]     // Stumptown SoHo
        ];
        for (let i = 0; i < nycPatioSpots.length; i++) {
          if (!keepPropByDensity(i)) continue;
          const [wx, wz, rot] = nycPatioSpots[i];
          const c = cafeSetTemplate.clone(true);
          c.position.set(wx, 0.238, wz);
          c.rotation.y = rot;
          managedCafes.push({ obj: c, bx: c.scale.x, by: c.scale.y, bz: c.scale.z });
          glbCafeGroup.add(c);
        }
      }
    }

    applyTreeZoomScale(scaleLod.getScale('tree'), true);
    applyLampZoomScale(scaleLod.getScale('lamp'), true);
    applyCafeZoomScale(scaleLod.getScale('cafe'), true);
    applyTreeGroupLod(scaleLod.getLod('tree'));
    glbCafeGroup.visible = scaleLod.getLod('cafe') !== 'low';
  }

  function loadSfCar() {
    carLoad ??= gltfLoader.loadAsync('/sev1/assets/models/car_hd.glb').then(({ scene: model }) => {
      carTemplate = model;
      normalizeModelScale(model, 0.082, deviceProfile.castVehicleShadows);
      model.rotation.y = Math.PI / 2;
      populateRealCars();
      return model;
    }, error => {
      carLoad = undefined;
      console.warn('FOGSPLIT could not load the vehicle model.', error);
      return null;
    });
    return carLoad;
  }
  if (deviceProfile.maxHighDetailCars > 0) void loadSfCar();
  gltfLoader.load('/sev1/assets/models/tree_cypress.glb', g => {
    cypressTemplate = g.scene;
    normalizeModelScale(cypressTemplate, 0.62, deviceProfile.castPropShadows);
    surfaceDetail.enhanceFoliageObject(cypressTemplate, { leafScale: 1.15, leafContrast: 1.24, bumpStrength: 0.95 });
    populateRealTreesAndLamps(currentMapId);
  });
  gltfLoader.load('/sev1/assets/models/tree_pine.glb', g => {
    pineTemplate = g.scene;
    normalizeModelScale(pineTemplate, 0.72, deviceProfile.castPropShadows);
    surfaceDetail.enhanceFoliageObject(pineTemplate, { leafScale: 1.2, leafContrast: 1.24, bumpStrength: 0.95 });
    populateRealTreesAndLamps(currentMapId);
  });
  gltfLoader.load('/sev1/assets/models/street_lamp.glb', g => {
    lampTemplate = g.scene;
    normalizeModelScale(lampTemplate, 0.34, deviceProfile.castPropShadows);
    populateRealTreesAndLamps(currentMapId);
  });
  gltfLoader.load('/sev1/assets/models/cafe_set.glb', g => {
    cafeSetTemplate = g.scene;
    normalizeModelScale(cafeSetTemplate, 0.14, deviceProfile.castPropShadows);
    populateRealTreesAndLamps(currentMapId);
  });

  const raycaster = new THREE.Raycaster();
  const pickPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.2);

  const mapGroup = new THREE.Group();
  scene.add(mapGroup);
  const gridGroup = new THREE.Group();
  scene.add(gridGroup);
  const raysGroup = new THREE.Group();
  scene.add(raysGroup);
  const fxGroup = new THREE.Group();
  scene.add(fxGroup);

  let ferryBoat = null;
  let cargoShip = null;
  const sailboats = [];
  let cableCar = null;
  let lighthouseBeam = null;

  // NYC animated scene elements & Live Dynamic City Evolution state
  let nycFerry = null;
  let nycSubwayTrain = null;
  let subwayRoute = null;
  let nycSubwayBaseZ = 0.246;
  const nycBoats = [];
  const steamPuffs = [];
  const faaBeacons = [];
  let twilightClouds = null;
  let activeTerrainMat = null;

  const evolutionGroup = new THREE.Group();
  scene.add(evolutionGroup);
  const dynamicVehicles = [];
  const popInAnims = [];
  let evolutionCount = 0;

  // Toggleable GPU-efficient animated rain streak system (650 falling silver-blue streaks)
  const RAIN_COUNT = 650;
  const rainPositions = new Float32Array(RAIN_COUNT * 2 * 3);
  const rainSpeeds = new Float32Array(RAIN_COUNT);
  {
    let rSeed = 9187;
    const rRnd = () => { rSeed = (rSeed * 1664525 + 1013904223) >>> 0; return rSeed / 4294967296; };
    for (let i = 0; i < RAIN_COUNT; i++) {
      const rx = (rRnd() - 0.5) * 18;
      const ry = 0.3 + rRnd() * 11.5;
      const rz = (rRnd() - 0.5) * 18;
      const idx = i * 6;
      rainPositions[idx] = rx;
      rainPositions[idx + 1] = ry;
      rainPositions[idx + 2] = rz;
      rainPositions[idx + 3] = rx + 0.045;
      rainPositions[idx + 4] = ry - 0.44;
      rainPositions[idx + 5] = rz + 0.025;
      rainSpeeds[i] = 9.5 + rRnd() * 5.5;
    }
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
  rainGeo.setDrawRange(0, 0);
  const rainMat = new THREE.LineBasicMaterial({
    color: '#b8dcff',
    transparent: true,
    opacity: 0.32,
    depthWrite: false
  });
  const rainSystem = new THREE.LineSegments(rainGeo, rainMat);
  rainSystem.frustumCulled = false;
  rainSystem.visible = false;
  scene.add(rainSystem);

  let rainIntensity = 0;
  function setRain(val) {
    if (typeof val === 'boolean') rainIntensity = val ? 0.8 : 0;
    else if (typeof val === 'number' && Number.isFinite(val)) rainIntensity = Math.max(0, Math.min(1, val));
    rainSystem.visible = rainIntensity > 0.01;
    const activeStreaks = Math.round(RAIN_COUNT * rainIntensity);
    rainGeo.setDrawRange(0, activeStreaks * 2);
    rainMat.opacity = 0.14 + rainIntensity * 0.36;
  }

  // Cinematic Atmosphere Presets for smooth real-time transitions via applyCityMutation()
  const ATMOSPHERE_PRESETS = {
    'twilight-dusk': {
      zenith: new THREE.Color('#071326'),
      midSky: new THREE.Color('#192c4d'),
      horizon: new THREE.Color('#d9936a'),
      fogColor: new THREE.Color('#1d2b42'),
      fogDensity: 0.0115,
      sunColor: new THREE.Color('#ffe4bc'),
      sunIntensity: 2.2,
      hemiSky: new THREE.Color('#d6ebff'),
      hemiGround: new THREE.Color('#3a4b5c'),
      hemiIntensity: 0.95,
      bloomStrength: 0.34,
      waterDeep: new THREE.Color('#0a2945'),
      waterShallow: new THREE.Color('#174f70'),
      waterSky: new THREE.Color('#88b9de'),
      waterWarm: new THREE.Color('#e8b282'),
      asphaltRoughness: 0.34,
      asphaltMetalness: 0.18
    },
    'golden-hour': {
      zenith: new THREE.Color('#11284a'),
      midSky: new THREE.Color('#3c4a6b'),
      horizon: new THREE.Color('#f4a261'),
      fogColor: new THREE.Color('#3d3a4b'),
      fogDensity: 0.0095,
      sunColor: new THREE.Color('#ffd08a'),
      sunIntensity: 2.6,
      hemiSky: new THREE.Color('#ffe6c7'),
      hemiGround: new THREE.Color('#4a3c35'),
      hemiIntensity: 1.05,
      bloomStrength: 0.42,
      waterDeep: new THREE.Color('#103352'),
      waterShallow: new THREE.Color('#215d7a'),
      waterSky: new THREE.Color('#f0c28e'),
      waterWarm: new THREE.Color('#ffbe78'),
      asphaltRoughness: 0.56,
      asphaltMetalness: 0.1
    },
    'deccan-golden': {
      zenith: new THREE.Color('#0c1c38'),
      midSky: new THREE.Color('#293d61'),
      horizon: new THREE.Color('#efa86b'),
      fogColor: new THREE.Color('#2a364b'),
      fogDensity: 0.0085,
      sunColor: new THREE.Color('#ffd799'),
      sunIntensity: 2.4,
      hemiSky: new THREE.Color('#dceaff'),
      hemiGround: new THREE.Color('#41493c'),
      hemiIntensity: 1.0,
      bloomStrength: 0.34,
      waterDeep: new THREE.Color('#0f3854'),
      waterShallow: new THREE.Color('#1f6582'),
      waterSky: new THREE.Color('#a6c9e2'),
      waterWarm: new THREE.Color('#f0b67d'),
      asphaltRoughness: 0.72,
      asphaltMetalness: 0.06
    },
    'cyberpunk-neon': {
      zenith: new THREE.Color('#050516'),
      midSky: new THREE.Color('#1b1038'),
      horizon: new THREE.Color('#c93b9b'),
      fogColor: new THREE.Color('#181030'),
      fogDensity: 0.0135,
      sunColor: new THREE.Color('#a78bfa'),
      sunIntensity: 1.35,
      hemiSky: new THREE.Color('#38bdf8'),
      hemiGround: new THREE.Color('#4c1d95'),
      hemiIntensity: 0.85,
      bloomStrength: 0.68,
      waterDeep: new THREE.Color('#061024'),
      waterShallow: new THREE.Color('#13244a'),
      waterSky: new THREE.Color('#5eead4'),
      waterWarm: new THREE.Color('#f472b6'),
      asphaltRoughness: 0.18,
      asphaltMetalness: 0.36
    },
    'midnight-rain': {
      zenith: new THREE.Color('#030814'),
      midSky: new THREE.Color('#0d1a30'),
      horizon: new THREE.Color('#1f3550'),
      fogColor: new THREE.Color('#111d30'),
      fogDensity: 0.0155,
      sunColor: new THREE.Color('#8ab4f8'),
      sunIntensity: 1.15,
      hemiSky: new THREE.Color('#7ca3d4'),
      hemiGround: new THREE.Color('#1b2638'),
      hemiIntensity: 0.72,
      bloomStrength: 0.48,
      waterDeep: new THREE.Color('#04101f'),
      waterShallow: new THREE.Color('#0d243b'),
      waterSky: new THREE.Color('#4b6c94'),
      waterWarm: new THREE.Color('#5c7fa3'),
      asphaltRoughness: 0.16,
      asphaltMetalness: 0.35
    },
    'crisp-dawn': {
      zenith: new THREE.Color('#184273'),
      midSky: new THREE.Color('#4b79a8'),
      horizon: new THREE.Color('#f5b8a4'),
      fogColor: new THREE.Color('#4c6480'),
      fogDensity: 0.0085,
      sunColor: new THREE.Color('#fff0d4'),
      sunIntensity: 2.35,
      hemiSky: new THREE.Color('#e3f2ff'),
      hemiGround: new THREE.Color('#4b5c6e'),
      hemiIntensity: 1.1,
      bloomStrength: 0.28,
      waterDeep: new THREE.Color('#0e3859'),
      waterShallow: new THREE.Color('#1e698a'),
      waterSky: new THREE.Color('#b0d8f5'),
      waterWarm: new THREE.Color('#f7c6b5'),
      asphaltRoughness: 0.62,
      asphaltMetalness: 0.08
    },
    'monsoon-storm': {
      zenith: new THREE.Color('#0a121e'),
      midSky: new THREE.Color('#1c2c3b'),
      horizon: new THREE.Color('#3b5363'),
      fogColor: new THREE.Color('#1f2f3d'),
      fogDensity: 0.0175,
      sunColor: new THREE.Color('#94b8c7'),
      sunIntensity: 0.95,
      hemiSky: new THREE.Color('#7a99ad'),
      hemiGround: new THREE.Color('#1f2b36'),
      hemiIntensity: 0.78,
      bloomStrength: 0.38,
      waterDeep: new THREE.Color('#061521'),
      waterShallow: new THREE.Color('#122d3b'),
      waterSky: new THREE.Color('#5a7787'),
      waterWarm: new THREE.Color('#647e8c'),
      asphaltRoughness: 0.14,
      asphaltMetalness: 0.4
    }
  };
  let activeAtmosphereName = 'twilight-dusk';
  let atmosphereTarget = ATMOSPHERE_PRESETS['twilight-dusk'];
  let atmosphereOverrideActive = false;

  const hoverRing = createCellBracket('#53f3c4', 0.06);
  hoverRing.visible = false;
  scene.add(hoverRing);

  const kbRing = createCellBracket('#ffd166', 0.08);
  kbRing.visible = false;
  scene.add(kbRing);

  const batchRingGeo = new THREE.RingGeometry(0.14, 0.3, 64);
  batchRingGeo.rotateX(-Math.PI / 2);
  const batchRingMat = new THREE.MeshBasicMaterial({
    color: '#f7c948',
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  const batchRingMesh = new THREE.Mesh(batchRingGeo, batchRingMat);
  batchRingMesh.visible = false;
  batchRingMesh.position.y = 0.5;
  fxGroup.add(batchRingMesh);

  // Soft volumetric Karl the Fog cloud bank rolling in from the Golden Gate
  const fogGroup = new THREE.Group();
  const fogDiscGeo = new THREE.CircleGeometry(1.3, 28);
  fogDiscGeo.rotateX(-Math.PI / 2);
  const fogMat = new THREE.MeshBasicMaterial({
    color: '#f0f5fc',
    transparent: true,
    opacity: 0.13,
    depthWrite: false
  });
  const fogPuffs = [];
  for (let i = 0; i < 6; i++) {
    const m = new THREE.Mesh(fogDiscGeo, fogMat);
    m.scale.setScalar(1.0 + (i % 3) * 0.45);
    m.position.y = 1.65 + i * 0.06;
    fogGroup.add(m);
    fogPuffs.push(m);
  }
  scene.add(fogGroup);

  // --- ZERO-ALLOCATION MULTI-LOD VEHICLE INSTANCED POOLS (LOW = 2 draws, MEDIUM = 5 draws, HIGH = GLB hero cars) ---
  // Tier 0 ('low', far aerial overview): single proportional sedan proxy box seated at y = 0
  const fbCarGeo = new THREE.BoxGeometry(0.28, 0.056, 0.114);
  fbCarGeo.translate(0, 0.028, 0);
  const fbCarMesh = new THREE.InstancedMesh(
    fbCarGeo,
    new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.28, metalness: 0.48 }),
    MAX_DRIVERS
  );
  fbCarMesh.count = 0;
  fbCarMesh.visible = false;
  fbCarMesh.frustumCulled = false;
  scene.add(fbCarMesh);

  // Tier 1 ('medium', mid-zoom & iOS/mobile close-up): 4-draw-call sculpted sedan (painted body + tinted cabin + dark wheel chassis + headlights)
  const medCarBodyGeo = new THREE.BoxGeometry(0.28, 0.040, 0.112);
  medCarBodyGeo.translate(0, 0.032, 0);
  const medCarBodyMesh = new THREE.InstancedMesh(
    medCarBodyGeo,
    new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.24, metalness: 0.56 }),
    MAX_DRIVERS
  );
  const medCarCabinGeo = new THREE.BoxGeometry(0.152, 0.034, 0.094);
  medCarCabinGeo.translate(-0.018, 0.064, 0);
  const medCarCabinMesh = new THREE.InstancedMesh(
    medCarCabinGeo,
    new THREE.MeshStandardMaterial({ color: '#1b2b3d', roughness: 0.14, metalness: 0.78 }),
    MAX_DRIVERS
  );
  const medCarUnderGeo = new THREE.BoxGeometry(0.228, 0.020, 0.118);
  medCarUnderGeo.translate(0, 0.010, 0);
  const medCarUnderMesh = new THREE.InstancedMesh(
    medCarUnderGeo,
    new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.82, metalness: 0.15 }),
    MAX_DRIVERS
  );
  const medCarLightGeo = new THREE.BoxGeometry(0.012, 0.012, 0.086);
  medCarLightGeo.translate(0.141, 0.034, 0);
  const medCarLightMesh = new THREE.InstancedMesh(
    medCarLightGeo,
    new THREE.MeshBasicMaterial({ color: '#fff6d6' }),
    MAX_DRIVERS
  );
  for (const m of [medCarBodyMesh, medCarCabinMesh, medCarUnderMesh, medCarLightMesh]) {
    m.count = 0;
    m.visible = false;
    m.frustumCulled = false;
    m.castShadow = deviceProfile.castVehicleShadows;
    m.receiveShadow = true;
    scene.add(m);
  }
  medCarLightMesh.castShadow = false;

  // Shared batched dispatch status halo ring for medium & low instanced cars (1 draw call for all cars)
  const carRingGeo = new THREE.RingGeometry(0.11, 0.155, 20);
  carRingGeo.rotateX(-Math.PI / 2);
  const carRingMesh = new THREE.InstancedMesh(
    carRingGeo,
    new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.78, side: THREE.DoubleSide, depthWrite: false }),
    MAX_DRIVERS
  );
  carRingMesh.count = 0;
  carRingMesh.visible = false;
  carRingMesh.frustumCulled = false;
  scene.add(carRingMesh);

  // Commuter Rider Figures + Glowing Vertical Pickup Beacon + Ground Patience Halo
  const riderBodyMesh = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.065, 0.09, 0.26, 10),
    new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.35, emissive: '#112238', emissiveIntensity: 0.35 }),
    MAX_PINGS
  );
  riderBodyMesh.castShadow = deviceProfile.castPropShadows;
  riderBodyMesh.frustumCulled = false;
  riderBodyMesh.count = 0;
  scene.add(riderBodyMesh);

  const riderHeadMesh = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.08, 12, 10),
    new THREE.MeshStandardMaterial({ color: '#f3d1b0', roughness: 0.4 }),
    MAX_PINGS
  );
  riderHeadMesh.castShadow = deviceProfile.castPropShadows;
  riderHeadMesh.frustumCulled = false;
  riderHeadMesh.count = 0;
  scene.add(riderHeadMesh);

  const pRingMesh = new THREE.InstancedMesh(
    new THREE.RingGeometry(0.22, 0.33, 28).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.94, side: THREE.DoubleSide, depthWrite: false }),
    MAX_PINGS
  );
  pRingMesh.frustumCulled = false;
  pRingMesh.count = 0;
  scene.add(pRingMesh);

  const beamMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 0.045, 0.095),
    new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.95 }),
    64
  );
  beamMesh.frustumCulled = false;
  beamMesh.count = 0;
  scene.add(beamMesh);

  function createLinePool(color, opacity = 0.9, dashed = false) {
    const positions = new Float32Array(MAX_RAYS * 2 * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setDrawRange(0, 0);
    const mat = dashed
      ? new THREE.LineDashedMaterial({ color, transparent: true, opacity, dashSize: 0.26, gapSize: 0.14 })
      : new THREE.LineBasicMaterial({ color, transparent: true, opacity });
    const lines = new THREE.LineSegments(geo, mat);
    lines.frustumCulled = false;
    raysGroup.add(lines);
    return { lines, geo, positions, dashed };
  }

  const coralWebPool = createLinePool('#ff5c72', 0.95, true);
  const mintLaserPool = createLinePool('#22e3b8', 0.96, false);
  const goldBatchPool = createLinePool('#f7c948', 0.98, false);
  const spilloverPool = createLinePool('#7ca2ca', 0.85, true);

  let sfLocals = null;
  let sfLandmarks = null;
  let sfStorefronts = null;
  let puneScene = null;     // pune/world.js scene handle while the Pune map is active
  let lastRemotePlayers = { players: [], selfId: null, roomId: null };
  const pendingRemotePositions = new Map();
  let punePrepared = null;  // data package from pune/prepare.js (kept so a map switch back doesn't redownload)
  let puneBuild = null;     // lazily imported pune/world.js module
  let lastGridSignature = '';
  let hoveredLeafId = null;
  let focusedLeafId = null;
  let reducedMotion = false;
  let latestSimState = null;

  const odditiesGroup = new THREE.Group();
  odditiesGroup.name = 'fogsplit-oddities-root';
  scene.add(odditiesGroup);

  function focusWorldPoint({ x, y, z, dist = 2.6, instant = false, bearing } = {}) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return;
    stopGatewayTour();
    const d = Math.max(dist, controls.minDistance);
    const dir = bearing ? new THREE.Vector3(bearing[0], 0, bearing[1]) : camera.position.clone().sub(controls.target);
    dir.y = 0;
    if (dir.lengthSq() < 1e-6) dir.set(0.6, 0, 0.8);
    dir.normalize();
    const gy = Number.isFinite(y) ? y : getTerrainHeight(currentMapId || 'sf', x, z);
    camTargetGoal.set(x, gy + 0.08, z);
    camPosGoal.set(x + dir.x * d, gy + d * 0.56, z + dir.z * d);
    // Pause automatic Flyover orbit so it does not overwrite this approach on the next frame (matching focusPerson).
    manualView = true;
    if (instant) {
      camera.position.copy(camPosGoal);
      controls.target.copy(camTargetGoal);
      controls.update();
      camTransitioning = false;
      scaleLod.update(camera.position.distanceTo(controls.target), performance.now(), true);
    } else {
      camTransitioning = true;
    }
  }

  function selectPersonById(id) {
    const people = puneScene?.people;
    const w = people?.named.find(x => x.person.id === id) || people?.findRemotePlayer?.(id);
    if (!w) return false;
    if (w.person?.kind !== 'human' && !people.peopleMode) document.getElementById('btn-people')?.click();
    people.select(w);
    return true;
  }

  const oddities = createOdditiesManager({
    scene: odditiesGroup,
    camera,
    dom: renderer.domElement,
    getHeightAt: (mId, wx, wz) => getTerrainHeight(mId, wx, wz),
    onFocusPoint: pt => focusWorldPoint(pt),
    onDiscover: (oddity, info) => onDiscoverOddity?.(oddity, info),
    onTalkPerson: id => selectPersonById(id),
    audio,
    journal
  });

  let savedOuterView = null;
  const OUTER_CHROME_SELECTORS = '.hud-top, .hud-dock, #whisper-bar, #overlay-layer, #evolve-drawer, #econ-drawer, #sentinel-drawer, #subway, #party-chat, #sf-story';
  function setOuterChromeInert(flag) {
    if (typeof document === 'undefined') return;
    for (const el of document.querySelectorAll(OUTER_CHROME_SELECTORS)) {
      if (flag) {
        if (!el.dataset.prevAriaHidden) el.dataset.prevAriaHidden = el.getAttribute('aria-hidden') ?? '__none__';
        el.inert = true;
        el.setAttribute('aria-hidden', 'true');
        if (el.contains(document.activeElement)) document.activeElement?.blur?.();
      } else {
        el.inert = false;
        const prev = el.dataset.prevAriaHidden;
        if (prev === '__none__') el.removeAttribute('aria-hidden');
        else if (prev != null) el.setAttribute('aria-hidden', prev);
        delete el.dataset.prevAriaHidden;
      }
    }
  }
  function setOuterCityVisible(visible) {
    mapGroup.visible = visible;
    evolutionGroup.visible = visible;
    glbCarGroup.visible = visible && carPool.some(slot => slot.wrapper.visible);
    glbPropsGroup.visible = visible;
    fbCarMesh.visible = visible && fbCarMesh.count > 0;
    const showMed = visible && medCarBodyMesh.count > 0;
    medCarBodyMesh.visible = showMed;
    medCarCabinMesh.visible = showMed;
    medCarUnderMesh.visible = showMed;
    medCarLightMesh.visible = showMed;
    carRingMesh.visible = visible && carRingMesh.count > 0;
    const showPeds = visible && !scaleLod.getCityProfile().hasNativeCrowd;
    pedBodyMesh.visible = showPeds;
    pedHeadMesh.visible = showPeds && scaleLod.getLod('pedestrian') !== 'low';
    fogGroup.visible = visible && currentMapId !== 'stadium' && currentMapId !== 'pune';
    waterMesh.visible = visible;
    odditiesGroup.visible = visible;
    rainSystem.visible = visible && rainIntensity > 0.01;
  }

  const interiors = createInteriorExplorer({
    scene,
    camera,
    controls,
    dom: renderer.domElement,
    audio,
    onEnter(interior) {
      const hadGatewayTour = Boolean(gatewayTour);
      stopGatewayTour();
      if (hadGatewayTour) manualView = true;
      const people = puneScene?.people;
      const hadPeopleMode = Boolean(people?.peopleMode);
      savedOuterView = {
        pos: camera.position.clone(),
        target: controls.target.clone(),
        preset: cameraPreset,
        manualView,
        fogDensity: scene.fog.density,
        hadPeopleMode
      };
      oddities.clearSelection();
      if (people) people.setSuspended(true);
      if (hadPeopleMode) document.body.classList.remove('people-mode');
      setOuterCityVisible(false);
      setOuterChromeInert(true);
      scene.fog.density = 0.004;
      restoreOrbitLimits = false;
      camTransitioning = false;
      document.body.classList.add('interior-active');
      audio?.playInteriorEnter?.();
      onEnterInterior?.(interior);
    },
    onExit(prev) {
      setOuterCityVisible(true);
      setOuterChromeInert(false);
      document.body.classList.remove('interior-active');
      const people = puneScene?.people;
      if (people) people.setSuspended(false);
      if (savedOuterView) {
        if (savedOuterView.hadPeopleMode && people?.peopleMode) document.body.classList.add('people-mode');
        scene.fog.density = savedOuterView.fogDensity;
        cameraPreset = savedOuterView.preset;
        manualView = savedOuterView.manualView;
        camera.position.copy(savedOuterView.pos);
        controls.target.copy(savedOuterView.target);
        controls.update();
        scaleLod.update(camera.position.distanceTo(controls.target), performance.now(), true);
        savedOuterView = null;
      }
      // If a direct pedestrian tap lowered minDistance (without People mode) and suspension cleared the selection on entry,
      // recover normal orbit limits now that neither People mode nor a selection is active.
      if (!streetMode && !people?.peopleMode && !people?.selected) {
        releaseOrbitLimits();
      }
      onExitInterior?.(prev);
    },
    onPlaqueRead: (interior, plaque) => onPlaqueRead?.(interior, plaque),
    onTalkGuide: personId => {
      interiors.exit();
      setTimeout(() => selectPersonById(personId), 120);
    }
  });

  function hitTestPortal(clientX, clientY) {
    const rect = renderer.domElement.getBoundingClientRect();
    const lim = (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) ? 56 : 44;
    if (currentMapId === 'sf') {
      const scr = projectToScreen(new THREE.Vector3(-4.35, 1.15, -7.85));
      if (scr.visible && Math.hypot(scr.x + rect.left - clientX, scr.y + rect.top - clientY) <= lim) return 'golden-gate-bridge';
    } else if (currentMapId === 'pune' && puneScene) {
      const wadaLm = puneScene.landmarks?.find(l => l.id === 'shaniwar-wada');
      if (wadaLm) {
        const scr = projectToScreen(new THREE.Vector3(wadaLm.x, (wadaLm.ground || 0) + 0.08, wadaLm.z));
        if (scr.visible && Math.hypot(scr.x + rect.left - clientX, scr.y + rect.top - clientY) <= lim) return 'shaniwar-wada';
      }
    }
    return null;
  }

  const mergeBtnMap = new Map();
  const landmarkEls = [];
  const overloadBadges = new Map();
  const popQueue = [];

  function createCellBracket(color) {
    const pts = [
      new THREE.Vector3(-0.5, 0, -0.5),
      new THREE.Vector3(0.5, 0, -0.5),
      new THREE.Vector3(0.5, 0, 0.5),
      new THREE.Vector3(-0.5, 0, 0.5)
    ];
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.92 });
    return new THREE.LineLoop(geo, mat);
  }

  function disposeGroup(group) {
    group.traverse(obj => {
      if (obj.userData?.fromGlb) return;
      let ancestor = obj.parent;
      while (ancestor && ancestor !== group) {
        if (ancestor.userData?.fromGlb) return;
        ancestor = ancestor.parent;
      }
      if (obj.geometry && !obj.userData?.sharedGeo) obj.geometry.dispose();
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach(m => {
          if (!m || m.userData?.sharedMat) return;
          if (m.map?.userData?.mapOwned) m.map.dispose();
          m.dispose();
        });
      }
    });
    group.clear();
  }

  // --- REALISTIC ART DECO GOLDEN GATE BRIDGE ---
  function addRealisticGoldenGateBridge(parent) {
    const ggb = new THREE.Group();
    const orangeSteel = new THREE.MeshStandardMaterial({ color: '#c03922', roughness: 0.36, metalness: 0.42 });
    const concreteMat = new THREE.MeshStandardMaterial({ color: '#9ca3af', roughness: 0.85 });
    const asphaltMat = new THREE.MeshStandardMaterial({ color: '#2b3038', roughness: 0.88 });
    const cableMat = new THREE.MeshStandardMaterial({ color: '#d94d32', roughness: 0.3, metalness: 0.5 });
    const lampGlow = new THREE.MeshBasicMaterial({ color: '#ffe5a3' });
    const beaconRed = new THREE.MeshBasicMaterial({ color: '#ff3344' });

    const spanLen = 7.4;
    // 6-lane Roadway Deck + Steel Truss Underside
    const deck = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.1, spanLen), asphaltMat);
    deck.position.set(0, 0.62, 0);
    deck.castShadow = true;
    deck.receiveShadow = true;
    ggb.add(deck);

    const truss = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.12, spanLen), orangeSteel);
    truss.position.set(0, 0.52, 0);
    ggb.add(truss);

    // Twin Stepped Art Deco Towers + Concrete Water Fender Piers
    const towerZ = [-1.85, 1.85];
    for (const tz of towerZ) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.36, 0.55), concreteMat);
      pier.position.set(0, 0.08, tz);
      ggb.add(pier);

      // 3 stepped Art Deco vertical shafts per leg
      for (const sx of [-0.24, 0.24]) {
        const s1 = new THREE.Mesh(new THREE.BoxGeometry(0.13, 1.15, 0.16), orangeSteel);
        s1.position.set(sx, 0.68, tz);
        s1.castShadow = true;
        const s2 = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.85, 0.13), orangeSteel);
        s2.position.set(sx, 1.62, tz);
        s2.castShadow = true;
        const s3 = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.55, 0.105), orangeSteel);
        s3.position.set(sx, 2.25, tz);
        s3.castShadow = true;
        const bcn = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), beaconRed);
        bcn.position.set(sx, 2.58, tz);
        ggb.add(s1, s2, s3, bcn);
      }

      // Iconic 4 Horizontal Art Deco Cross-Struts above the deck
      for (const cy of [1.05, 1.48, 1.92, 2.38]) {
        const strut = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.1, 0.11), orangeSteel);
        strut.position.set(0, cy, tz);
        strut.castShadow = true;
        ggb.add(strut);
      }
    }

    // Sweeping Thick Catenary Main Cables + 36 Vertical Suspender Cables!
    const suspGeo = new THREE.CylinderGeometry(0.008, 0.008, 1, 4);
    for (const sx of [-0.24, 0.24]) {
      const pts = [];
      const cableHeightAt = z => {
        if (Math.abs(z) <= 1.85) {
          const u = z / 1.85;
          return 0.78 + 1.72 * u * u;
        }
        const u = (Math.abs(z) - 1.85) / 1.85;
        return 2.5 - 1.88 * u;
      };
      for (let i = 0; i <= 36; i++) {
        const z = -3.7 + (i / 36) * 7.4;
        const cy = cableHeightAt(z);
        pts.push(new THREE.Vector3(sx, cy, z));
        if (i > 1 && i < 35 && i % 2 === 0 && Math.abs(Math.abs(z) - 1.85) > 0.15) {
          const len = Math.max(0.1, cy - 0.65);
          const wire = new THREE.Mesh(suspGeo, cableMat);
          wire.scale.set(1, len, 1);
          wire.position.set(sx, 0.65 + len / 2, z);
          ggb.add(wire);
        }
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.032, 6, false), cableMat);
      tube.castShadow = true;
      ggb.add(tube);
    }

    // Glowing Golden Sodium Streetlamps along the Bridge Deck
    for (let z = -3.3; z <= 3.3; z += 0.55) {
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 6), lampGlow);
      bulb.position.set(0, 0.76, z);
      ggb.add(bulb);
    }

    // Connect Presidio NW bluff directly across the Golden Gate Strait to Marin Headlands!
    ggb.position.set(-4.35, -0.05, -7.85);
    ggb.rotation.y = 0.22;
    parent.add(ggb);

    // Sweeping Craggy Rocky Marin Headlands & Sausalito Coastal Range (extending past the horizon!)
    const marinGeo = new THREE.PlaneGeometry(36, 16, 84, 48);
    marinGeo.rotateX(-Math.PI / 2);
    const pos = marinGeo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const rockCol = new THREE.Color('#6f685c');
    const grassCol = new THREE.Color('#6e784b');
    const dryGoldCol = new THREE.Color('#9c8a60');
    const tmpCol = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const mx = pos.getX(i);
      const mz = pos.getZ(i);
      // Natural Pacific headland cove coastline curve (not a floating oval!)
      const coveCurve = Math.sin(mx * 0.28) * 1.4 - (mx > 3 ? (mx - 3) * 0.35 : 0);
      const coastDist = Math.max(0, 5.8 - (mz - coveCurve));
      const ridgeProfile = Math.min(1, coastDist / 4.2) * Math.max(0, 1 - Math.max(0, mx - 8) / 9);
      const crags = Math.abs(Math.sin(mx * 0.65 + mz * 0.45)) * 0.65
        + Math.abs(Math.cos(mx * 1.4 - mz * 1.1)) * 0.28
        + Math.sin(mx * 2.9 + mz * 2.3) * 0.1;
      const h = -0.35 + ridgeProfile * (2.65 + crags);
      pos.setY(i, h);
      // Slope/elevation blend: craggy coastal rock near waterline -> golden chaparral -> green ridge
      if (h < 0.55) tmpCol.copy(rockCol);
      else if (h < 1.65) tmpCol.copy(rockCol).lerp(dryGoldCol, (h - 0.55) / 1.1);
      else tmpCol.copy(dryGoldCol).lerp(grassCol, Math.min(1, (h - 1.65) / 1.1));
      colors[i * 3] = tmpCol.r;
      colors[i * 3 + 1] = tmpCol.g;
      colors[i * 3 + 2] = tmpCol.b;
    }
    marinGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    marinGeo.computeVertexNormals();
    const marinMat = surfaceDetail.enhanceGroundMaterial(
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        map: cliffDiff,
        normalMap: cliffNor,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughness: 0.92
      }),
      { baseScale: 0.65, grassStrength: 0.9, grainStrength: 0.25, slopeRelief: 0.8, bumpStrength: 0.36 }
    );
    const marin = new THREE.Mesh(marinGeo, marinMat);
    marin.position.set(-5.8, 0.0, -16.8);
    marin.receiveShadow = true;
    parent.add(marin);

    // Point Bonita White Lighthouse perched on Marin bluff + Sausalito hillside houses twinkling across Richardson Bay
    const bonita = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.075, 0.42, 10), new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.4 }));
    bonita.position.set(-8.6, 1.05, -11.4);
    parent.add(bonita);

    const sausMat = new THREE.MeshStandardMaterial({ color: '#e2d7c5', emissive: '#ffd28a', emissiveIntensity: 0.65, roughness: 0.7 });
    for (let s = 0; s < 16; s++) {
      const sh = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.18), sausMat);
      sh.position.set(-1.6 + s * 0.44, 0.35 + (s % 3) * 0.18, -11.2 - (s % 4) * 0.35);
      parent.add(sh);
    }
  }

  // --- REALISTIC SCULPTED CURVED BAY VESSELS (CATAMARAN FERRY, CURVED-HULL SAILBOATS, BULBOUS-BOW SHIP) ---
  function addBayVessels(parent) {
    // 1. Sleek Curved-Hull Golden Gate Catamaran Ferry
    ferryBoat = new THREE.Group();
    const hullShape = new THREE.Shape();
    hullShape.moveTo(-0.52, -0.15);
    hullShape.lineTo(0.26, -0.15);
    hullShape.quadraticCurveTo(0.56, -0.12, 0.68, 0);
    hullShape.quadraticCurveTo(0.56, 0.12, 0.26, 0.15);
    hullShape.lineTo(-0.52, 0.15);
    hullShape.closePath();

    const lowerHullGeo = new THREE.ExtrudeGeometry(hullShape, { depth: 0.07, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 2 });
    lowerHullGeo.rotateX(-Math.PI / 2);
    const navyMat = new THREE.MeshStandardMaterial({ color: '#0f2942', roughness: 0.35, metalness: 0.3 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.25, metalness: 0.15 });
    const glassCab = new THREE.MeshStandardMaterial({ color: '#1b3554', emissive: '#ffcf7d', emissiveIntensity: 0.65, roughness: 0.1, metalness: 0.8 });
    const teakMat = new THREE.MeshStandardMaterial({ color: '#9c7149', roughness: 0.75 });

    const lowerHull = new THREE.Mesh(lowerHullGeo, navyMat);
    const upperHull = new THREE.Mesh(lowerHullGeo, whiteMat);
    upperHull.position.y = 0.07;
    const aftDeck = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.02, 0.24), teakMat);
    aftDeck.position.set(-0.36, 0.15, 0);
    const mainCabin = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.11, 0.22), whiteMat);
    mainCabin.position.set(0.02, 0.19, 0);
    const mainWin = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.055, 0.232), glassCab);
    mainWin.position.set(0.04, 0.2, 0);
    const pilotHouse = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.09, 0.16), whiteMat);
    pilotHouse.position.set(0.14, 0.29, 0);
    const pilotWin = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.045, 0.168), glassCab);
    pilotWin.position.set(0.15, 0.3, 0);
    const radarMast = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.014, 0.18, 6), whiteMat);
    radarMast.position.set(0.14, 0.42, 0);
    const wake = new THREE.Mesh(
      new THREE.PlaneGeometry(1.3, 0.34),
      new THREE.MeshBasicMaterial({ color: '#e6f5ff', transparent: true, opacity: 0.24, depthWrite: false })
    );
    wake.rotation.x = -Math.PI / 2;
    wake.position.set(-1.12, 0.01, 0);
    ferryBoat.add(lowerHull, upperHull, aftDeck, mainCabin, mainWin, pilotHouse, pilotWin, radarMast, wake);
    ferryBoat.position.set(7.6, 0.01, -2.9);
    ferryBoat.rotation.y = 0.3;
    parent.add(ferryBoat);

    // 2. Sculpted Curved-Hull & Billowing-Sail SF Bay Yachts
    sailboats.length = 0;
    const yachtShape = new THREE.Shape();
    yachtShape.moveTo(-0.24, -0.06);
    yachtShape.quadraticCurveTo(0.05, -0.085, 0.28, 0);
    yachtShape.quadraticCurveTo(0.05, 0.085, -0.24, 0.06);
    yachtShape.closePath();
    const yachtGeo = new THREE.ExtrudeGeometry(yachtShape, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 2 });
    yachtGeo.rotateX(-Math.PI / 2);

    const sailMat = new THREE.MeshStandardMaterial({ color: '#fdfaf3', roughness: 0.55, side: THREE.DoubleSide });
    const mastMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.7, roughness: 0.3 });

    // Curved billowing mainsail mesh (4-segment curved strip)
    const billowGeo = new THREE.PlaneGeometry(0.28, 0.58, 6, 4);
    const bPos = billowGeo.attributes.position;
    for (let i = 0; i < bPos.count; i++) {
      const u = (bPos.getX(i) + 0.14) / 0.28; // 0..1 mast to leech
      const v = (bPos.getY(i) + 0.29) / 0.58; // 0..1 foot to peak
      bPos.setX(i, u * 0.28 * (1 - v * 0.85)); // Taper cleanly to triangular sail peak
      bPos.setZ(i, Math.sin(u * Math.PI) * 0.065 * (1 - v * 0.4)); // Natural wind belly!
    }
    billowGeo.computeVertexNormals();

    for (const [sx, sz, rot] of [[6.8, -6.4, 0.5], [2.4, -8.2, -0.4], [-0.4, -7.5, 0.9]]) {
      const boat = new THREE.Group();
      const hull = new THREE.Mesh(yachtGeo, whiteMat);
      const deck = new THREE.Mesh(yachtGeo, teakMat);
      deck.scale.set(0.86, 0.25, 0.82);
      deck.position.y = 0.052;
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.01, 0.64, 6), mastMat);
      mast.position.set(0.02, 0.35, 0);
      const mainSail = new THREE.Mesh(billowGeo, sailMat);
      mainSail.position.set(-0.11, 0.36, 0);
      const jib = new THREE.Mesh(billowGeo, sailMat);
      jib.scale.set(-0.62, 0.78, 0.8);
      jib.position.set(0.11, 0.31, 0);
      boat.add(hull, deck, mast, mainSail, jib);
      boat.position.set(sx, 0.0, sz);
      boat.rotation.y = rot;
      boat.rotation.x = 0.1;
      parent.add(boat);
      sailboats.push({ mesh: boat, baseX: sx, baseZ: sz, phase: rot * 3 });
    }

    // 3. Detailed Container Ship with Bulbous Bow & Aft Superstructure
    cargoShip = new THREE.Group();
    const shipShape = new THREE.Shape();
    shipShape.moveTo(-1.05, -0.2);
    shipShape.lineTo(0.68, -0.2);
    shipShape.quadraticCurveTo(1.02, -0.15, 1.18, 0);
    shipShape.quadraticCurveTo(1.02, 0.15, 0.68, 0.2);
    shipShape.lineTo(-1.05, 0.2);
    shipShape.closePath();
    const shipGeo = new THREE.ExtrudeGeometry(shipShape, { depth: 0.18, bevelEnabled: false });
    shipGeo.rotateX(-Math.PI / 2);
    const hullDark = new THREE.Mesh(shipGeo, new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.55, metalness: 0.35 }));
    const waterlineRed = new THREE.Mesh(shipGeo, new THREE.MeshStandardMaterial({ color: '#991b1b', roughness: 0.6 }));
    waterlineRed.scale.set(1.01, 0.38, 1.01);
    const stackCols = ['#1d4ed8', '#c2410c', '#15803d', '#b45309', '#475569'];
    for (let r = 0; r < 5; r++) {
      for (let tier = 0; tier < 2; tier++) {
        const box = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.09, 0.3), new THREE.MeshStandardMaterial({ color: stackCols[(r + tier * 2) % stackCols.length], roughness: 0.5 }));
        box.position.set(-0.42 + r * 0.31, 0.225 + tier * 0.095, 0);
        cargoShip.add(box);
      }
    }
    const house = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.42, 0.34), whiteMat);
    house.position.set(-0.82, 0.36, 0);
    const bridgeWing = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 0.46), whiteMat);
    bridgeWing.position.set(-0.78, 0.52, 0);
    const funnel = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.055, 0.18, 8), new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.5 }));
    funnel.position.set(-0.92, 0.56, 0);
    cargoShip.add(hullDark, waterlineRed, house, bridgeWing, funnel);
    cargoShip.position.set(-6.5, 0.01, -9.2);
    parent.add(cargoShip);
  }

  // --- REAL-LIFE SAN FRANCISCO CAFÉS, RESTAURANTS, TRATTORIAS & PUBS ---
  function addNeighborhoodCafesAndPubs(parent) {
    const venues = [
      { gx: 823, gy: 332, awning: '#0d9488', wall: '#efe6d5', name: 'Embarcadero Roasters' },
      { gx: 645, gy: 215, awning: '#dc2626', wall: '#f2e0c9', name: 'North Beach Trattoria' },
      { gx: 590, gy: 245, awning: '#15803d', wall: '#e8dfce', name: 'Caffe Columbus' },
      { gx: 540, gy: 350, awning: '#b45309', wall: '#dccbb3', name: 'Nob Hill Jazz Pub' },
      { gx: 650, gy: 735, awning: '#ea580c', wall: '#f3d9b1', name: 'Mission Taqueria' },
      { gx: 600, gy: 780, awning: '#be123c', wall: '#efe2d2', name: 'Valencia Bakery & Café' },
      { gx: 440, gy: 485, awning: '#2563eb', wall: '#e8eaed', name: 'Hayes Espresso Bar' },
      { gx: 315, gy: 265, awning: '#0f766e', wall: '#f0e7d8', name: 'Marina Oyster Pub' }
    ];
    const warmWindow = new THREE.MeshBasicMaterial({ color: '#ffe0a3' });
    for (const v of venues) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(0.36, 0.28, 0.34),
        new THREE.MeshStandardMaterial({ color: v.wall, map: vicTex.map, roughness: 0.65 })
      );
      body.position.y = 0.14;
      body.castShadow = true;
      // Glowing warm corner storefront windows
      const storefront = new THREE.Mesh(new THREE.BoxGeometry(0.37, 0.09, 0.26), warmWindow);
      storefront.position.y = 0.065;
      // Sloped striped café awning jutting over sidewalk!
      const awning = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 0.03, 0.35),
        new THREE.MeshStandardMaterial({ color: v.awning, roughness: 0.7 })
      );
      awning.position.set(0.22, 0.13, 0);
      awning.rotation.z = -0.35;
      awning.castShadow = true;
      // Cozy warm sidewalk glow pool under awning
      const patio = new THREE.Mesh(
        new THREE.PlaneGeometry(0.28, 0.38),
        new THREE.MeshBasicMaterial({ color: '#ffd996', transparent: true, opacity: 0.22, depthWrite: false })
      );
      patio.rotation.x = -Math.PI / 2;
      patio.position.set(0.25, 0.015, 0);
      g.add(body, storefront, awning, patio);
      g.position.copy(gridToWorld(v.gx, v.gy, 'sf', 0));
      parent.add(g);
    }
  }

  function addSanFranciscoArchitecture(parent) {
    addRealisticGoldenGateBridge(parent);
    addBayVessels(parent);
    addNeighborhoodCafesAndPubs(parent);

    // 1. Transamerica Pyramid (Authentic fluted quartz-white tapered spire + wings + lantern crown)
    const pyr = new THREE.Group();
    const quartzMat = new THREE.MeshStandardMaterial({
      color: '#ede9df', map: stoneTex.map, emissive: '#ffdfb0', emissiveMap: stoneTex.emissiveMap, emissiveIntensity: 0.4, roughness: 0.42
    });
    const pyrShaft = new THREE.Mesh(new THREE.ConeGeometry(0.42, 2.75, 4), quartzMat);
    pyrShaft.rotation.y = Math.PI / 4;
    pyrShaft.position.y = 1.38;
    pyrShaft.castShadow = true;
    pyr.add(pyrShaft);
    for (const wx of [-0.24, 0.24]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.35, 0.16), quartzMat);
      wing.position.set(wx, 0.72, 0);
      wing.castShadow = true;
      pyr.add(wing);
    }
    const lantern = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.36, 4), new THREE.MeshBasicMaterial({ color: '#fff3cc' }));
    lantern.rotation.y = Math.PI / 4;
    lantern.position.y = 2.68;
    pyr.add(lantern);
    pyr.position.copy(gridToWorld(700, 260, 'sf', 0));
    parent.add(pyr);

    // 2. Salesforce Tower (Smooth curved LatheGeometry glass obelisk + glowing sunset LED crown!)
    const sft = new THREE.Group();
    const lathePts = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      const r = 0.28 * (1 - 0.44 * t * t);
      lathePts.push(new THREE.Vector2(r, t * 3.1));
    }
    const sftMat = new THREE.MeshStandardMaterial({
      color: '#9ec5e6', map: glassTex.map, emissive: '#ffdcab', emissiveMap: glassTex.emissiveMap, emissiveIntensity: 0.55,
      roughnessMap: glassTex.roughnessMap, metalness: 0.72, roughness: 0.18
    });
    const sftBody = new THREE.Mesh(new THREE.LatheGeometry(lathePts, 24), sftMat);
    sftBody.castShadow = true;
    const sftCrown = new THREE.Mesh(
      new THREE.CylinderGeometry(0.15, 0.175, 0.34, 24),
      new THREE.MeshBasicMaterial({ color: '#ffd08a' })
    );
    sftCrown.position.y = 2.95;
    sft.add(sftBody, sftCrown);
    sft.position.copy(gridToWorld(755, 395, 'sf', 0));
    parent.add(sft);

    // 3. Sutro Tower atop Twin Peaks (Iconic 3-legged red & white SF broadcast spire!)
    const sutro = new THREE.Group();
    const redMat = new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.4, metalness: 0.3 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.4 });
    for (let a = 0; a < 3; a++) {
      const ang = (a * Math.PI * 2) / 3;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.036, 1.55, 6), a % 2 ? whiteMat : redMat);
      leg.position.set(Math.cos(ang) * 0.14, 0.78, Math.sin(ang) * 0.14);
      leg.rotation.z = Math.cos(ang) * 0.07;
      leg.rotation.x = -Math.sin(ang) * 0.07;
      const prong = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.014, 0.45, 5), redMat);
      prong.position.set(Math.cos(ang) * 0.11, 1.75, Math.sin(ang) * 0.11);
      const bcn = new THREE.Mesh(new THREE.SphereGeometry(0.026, 6, 6), new THREE.MeshBasicMaterial({ color: '#ff2e43' }));
      bcn.position.set(Math.cos(ang) * 0.11, 1.98, Math.sin(ang) * 0.11);
      sutro.add(leg, prong, bcn);
    }
    for (const ty of [0.55, 1.15, 1.52]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.018, 6, 3), whiteMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = ty;
      sutro.add(ring);
    }
    sutro.position.copy(gridToWorld(255, 685, 'sf', 0));
    parent.add(sutro);

    // 4. Embarcadero Ferry Building + Arched Colonnade + Clock Tower + Finger Piers
    const fb = new THREE.Group();
    const fbStone = new THREE.MeshStandardMaterial({
      color: '#e5dac6', map: stoneTex.map, emissive: '#ffcf88', emissiveMap: stoneTex.emissiveMap, emissiveIntensity: 0.35, roughness: 0.65
    });
    const hall = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.34, 2.05), fbStone);
    hall.position.y = 0.17;
    hall.castShadow = true;
    const fbRoof = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 2.08), new THREE.MeshStandardMaterial({ color: '#8f523e', roughness: 0.7 }));
    fbRoof.position.y = 0.36;
    const tower = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.35, 0.28), fbStone);
    tower.position.y = 0.68;
    tower.castShadow = true;
    const clockFace = new THREE.Mesh(new THREE.CircleGeometry(0.1, 16), new THREE.MeshBasicMaterial({ color: '#fff4c2' }));
    clockFace.position.set(0.145, 0.98, 0);
    clockFace.rotation.y = Math.PI / 2;
    fb.add(hall, fbRoof, tower, clockFace);
    // 3 Wooden Embarcadero Finger Piers jutting into the Bay
    const pierMat = new THREE.MeshStandardMaterial({ color: '#7a5e47', roughness: 0.85 });
    for (const pz of [-0.75, 0, 0.8]) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.08, 0.32), pierMat);
      pier.position.set(0.75, 0.04, pz);
      fb.add(pier);
    }
    fb.position.copy(gridToWorld(850, 260, 'sf', 0));
    parent.add(fb);

    // 5. Coit Tower on Telegraph Hill
    const coit = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 1.05, 16), fbStone);
    coit.position.copy(gridToWorld(675, 180, 'sf', 0.5));
    coit.castShadow = true;
    parent.add(coit);

    // 6. Alcatraz Island + Lighthouse
    const alcatraz = new THREE.Group();
    const rock = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.92, 0.34, 11), new THREE.MeshStandardMaterial({ color: '#6b6f70', roughness: 0.92 }));
    rock.position.y = 0.08;
    const cellhouse = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.22, 0.28), fbStone);
    cellhouse.position.y = 0.32;
    const lh = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 0.52, 10), whiteMat);
    lh.position.set(0.24, 0.44, 0.05);
    lighthouseBeam = new THREE.Mesh(
      new THREE.ConeGeometry(0.35, 2.4, 14, 1, true),
      new THREE.MeshBasicMaterial({ color: '#fef08a', transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false })
    );
    lighthouseBeam.rotation.z = Math.PI / 2;
    lighthouseBeam.position.set(0.24, 0.65, 0.05);
    alcatraz.add(rock, cellhouse, lh, lighthouseBeam);
    alcatraz.position.set(1.8, -0.02, -8.5);
    parent.add(alcatraz);

    // 7. Animated Classic Red & Cream SF Cable Car climbing Powell St
    cableCar = new THREE.Group();
    const cc1 = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.12, 0.48), new THREE.MeshStandardMaterial({ color: '#8f2424', roughness: 0.35 }));
    const cc2 = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.11, 0.44), new THREE.MeshStandardMaterial({ color: '#f3e5c3', roughness: 0.4 }));
    cc2.position.y = 0.11;
    cableCar.add(cc1, cc2);
    parent.add(cableCar);

    // 8. Photorealistic Financial District Glass Skyscrapers (Setbacks + Rooftop Penthouses + Emissive Windows!)
    const glassMat = new THREE.MeshStandardMaterial({
      color: '#9bb8d6', map: glassTex.map, emissive: '#ffdaa6', emissiveMap: glassTex.emissiveMap, emissiveIntensity: 0.62,
      roughnessMap: glassTex.roughnessMap, metalness: 0.68, roughness: 0.2
    });
    const stoneMat = new THREE.MeshStandardMaterial({
      color: '#d8cbb8', map: stoneTex.map, emissive: '#ffd596', emissiveMap: stoneTex.emissiveMap, emissiveIntensity: 0.48,
      roughnessMap: stoneTex.roughnessMap, metalness: 0.15, roughness: 0.6
    });
    const vicMat = new THREE.MeshStandardMaterial({
      color: '#ffffff', map: vicTex.map, emissive: '#ffcf88', emissiveMap: vicTex.emissiveMap, emissiveIntensity: 0.55, roughness: 0.65
    });

    // Build real distinct Financial District / SoMa Towers with setbacks
    const towerCoords = [
      [655, 295, 0.44, 1.55, 0.36, true], [735, 315, 0.48, 1.95, 0.42, true], [685, 375, 0.42, 1.68, 0.44, false],
      [795, 345, 0.44, 1.48, 0.38, true], [635, 345, 0.38, 1.32, 0.38, false], [715, 445, 0.46, 1.42, 0.42, true],
      [775, 465, 0.4, 1.18, 0.36, true], [625, 240, 0.36, 1.12, 0.36, false], [745, 230, 0.38, 1.25, 0.38, true],
      [665, 430, 0.36, 1.05, 0.34, false], [810, 415, 0.38, 1.3, 0.34, true], [595, 310, 0.34, 0.98, 0.34, false]
    ];
    for (const [gx, gy, w, h, d, isGlass] of towerCoords) {
      const pos = gridToWorld(gx, gy, 'sf', 0);
      const base = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), isGlass ? glassMat : stoneMat);
      base.position.set(pos.x, pos.y + h / 2, pos.z);
      base.castShadow = true;
      base.receiveShadow = true;
      // Architectural upper setback + rooftop mechanical penthouse
      const top = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, h * 0.22, d * 0.72), isGlass ? glassMat : stoneMat);
      top.position.set(pos.x, pos.y + h + h * 0.11, pos.z);
      top.castShadow = true;
      parent.add(base, top);
    }

    // Build San Francisco Painted Ladies & Neighborhood Victorian Rowhouses (with gabled roofs & bay window textures!)
    const vicColors = ['#e8a89d', '#9dc7bc', '#e8cf8a', '#9eb8db', '#c5aedb', '#e6bc9c', '#dfd9ce'];
    const houseGeo = new THREE.BoxGeometry(1, 1, 1);
    const roofGeo = new THREE.ConeGeometry(0.74, 0.48, 4);
    roofGeo.rotateY(Math.PI / 4);
    const roofMat = new THREE.MeshStandardMaterial({ color: '#4c4643', roughness: 0.78 });
    const houses = new THREE.InstancedMesh(houseGeo, vicMat, 110);
    const roofs = new THREE.InstancedMesh(roofGeo, roofMat, 110);
    houses.castShadow = true;
    houses.receiveShadow = true;
    roofs.castShadow = true;

    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    let placed = 0;

    // Iconic Alamo Square Painted Ladies row
    for (let k = 0; k < 6; k++) {
      const pos = gridToWorld(385 + k * 24, 520, 'sf', 0);
      dummy.position.set(pos.x, pos.y + 0.16, pos.z);
      dummy.scale.set(0.24, 0.32, 0.3);
      dummy.rotation.y = 0;
      dummy.updateMatrix();
      houses.setMatrixAt(placed, dummy.matrix);
      col.set(vicColors[k % vicColors.length]);
      houses.setColorAt(placed, col);

      dummy.position.set(pos.x, pos.y + 0.38, pos.z);
      dummy.scale.set(0.25, 0.24, 0.31);
      dummy.updateMatrix();
      roofs.setMatrixAt(placed, dummy.matrix);
      placed++;
    }

    let rng = 8841;
    const rnd = () => { rng = (rng * 1664525 + 1013904223) >>> 0; return rng / 4294967296; };
    for (let i = 0; i < 240 && placed < 110; i++) {
      const gx = 90 + rnd() * 790;
      const gy = 135 + rnd() * 790;
      if (isWaterPoint('sf', gx, gy)) continue;
      if (gx < 390 && gy > 445 && gy < 580) continue; // Golden Gate Park
      if (gx > 570 && gy < 490) continue; // Financial District towers live here
      if (Math.hypot(gx - 255, gy - 685) < 95) continue; // Twin Peaks summit
      const pos = gridToWorld(gx, gy, 'sf', 0);
      const w = 0.2 + rnd() * 0.14;
      const d = 0.22 + rnd() * 0.14;
      const h = 0.22 + rnd() * 0.22;
      // Leave public approaches and sightlines clear around the two authored streetscapes.
      if ((pos.x < -5.18 && Math.abs(pos.z + 1.75) < 1.22) ||
          (Math.abs(pos.x + 2.8) < 1.05 && pos.z > -3.21 && pos.z < -1.98)) continue;
      dummy.position.set(pos.x, pos.y + h / 2, pos.z);
      dummy.scale.set(w, h, d);
      dummy.rotation.y = 0;
      dummy.updateMatrix();
      houses.setMatrixAt(placed, dummy.matrix);
      col.set(vicColors[placed % vicColors.length]);
      houses.setColorAt(placed, col);

      dummy.position.set(pos.x, pos.y + h + 0.09, pos.z);
      dummy.scale.set(w * 1.04, 0.18, d * 1.04);
      dummy.updateMatrix();
      roofs.setMatrixAt(placed, dummy.matrix);
      placed++;
    }
    houses.count = placed;
    roofs.count = placed;
    houses.instanceMatrix.needsUpdate = true;
    if (houses.instanceColor) houses.instanceColor.needsUpdate = true;
    roofs.instanceMatrix.needsUpdate = true;
    parent.add(houses, roofs);
  }

  // --- SHARED MANHATTAN CURTAIN-WALL TOWER & NYC STOREFRONT BUILDERS (USED BY NYC & LIVE CITY MUTATIONS!) ---
  const nycRoofDark = new THREE.MeshStandardMaterial({ color: '#171d27', roughness: 0.92, metalness: 0.1 });
  nycRoofDark.userData.sharedMat = true;
  const nycSteelFin = new THREE.MeshStandardMaterial({ color: '#2b3a4f', roughness: 0.3, metalness: 0.85 });
  nycSteelFin.userData.sharedMat = true;
  const nycLimestoneTrim = new THREE.MeshStandardMaterial({ color: '#cfc4b4', roughness: 0.62, metalness: 0.12 });
  nycLimestoneTrim.userData.sharedMat = true;
  const nycBronzeTrim = new THREE.MeshStandardMaterial({ color: '#453831', roughness: 0.28, metalness: 0.78 });
  nycBronzeTrim.userData.sharedMat = true;
  const nycBrickTrim = new THREE.MeshStandardMaterial({ color: '#7d4133', roughness: 0.8, metalness: 0.08 });
  nycBrickTrim.userData.sharedMat = true;
  const nycCedarWood = new THREE.MeshStandardMaterial({ color: '#7c5538', roughness: 0.85 });
  nycCedarWood.userData.sharedMat = true;
  const nycSteelCrown = new THREE.MeshStandardMaterial({ color: '#e2edf7', roughness: 0.16, metalness: 0.92 });
  nycSteelCrown.userData.sharedMat = true;
  const nycBeaconRed = new THREE.MeshBasicMaterial({ color: '#ff2b42' });
  nycBeaconRed.userData.sharedMat = true;
  const nycWarmBeacon = new THREE.MeshBasicMaterial({ color: '#fff3c4' });
  nycWarmBeacon.userData.sharedMat = true;

  const nycFacadeMatCache = new Map();
  function getManhattanFacadeSideMat(style = 'glass', tintHex = null) {
    const key = `${style}|${tintHex || ''}`;
    if (nycFacadeMatCache.has(key)) return nycFacadeMatCache.get(key);
    const tex = createManhattanFacadeTexture(style);
    const cfg = style === 'bronze'
      ? { color: '#cbb4a0', roughness: 0.22, metalness: 0.62, clearcoat: 0.72, clearcoatRoughness: 0.18, emis: 0.78, env: 1.35 }
      : style === 'limestone'
        ? { color: '#e6ded1', roughness: 0.44, metalness: 0.16, clearcoat: 0.25, clearcoatRoughness: 0.42, emis: 0.72, env: 1.05 }
        : style === 'brick'
          ? { color: '#deb9ab', roughness: 0.6, metalness: 0.08, clearcoat: 0.16, clearcoatRoughness: 0.55, emis: 0.72, env: 0.88 }
          : style === 'cyber'
            ? { color: '#9ed8ff', roughness: 0.12, metalness: 0.68, clearcoat: 0.95, clearcoatRoughness: 0.08, emis: 1.18, env: 1.65 }
            : { color: '#bfd9f2', roughness: 0.16, metalness: 0.55, clearcoat: 0.85, clearcoatRoughness: 0.12, emis: 0.88, env: 1.5 };
    const mat = new THREE.MeshPhysicalMaterial({
      color: tintHex || cfg.color,
      map: tex.map,
      emissive: '#ffffff',
      emissiveMap: tex.emissiveMap,
      emissiveIntensity: cfg.emis,
      roughnessMap: tex.roughnessMap,
      roughness: cfg.roughness,
      metalness: cfg.metalness,
      clearcoat: cfg.clearcoat,
      clearcoatRoughness: cfg.clearcoatRoughness,
      reflectivity: 0.9,
      envMapIntensity: cfg.env
    });
    mat.userData.sharedMat = true;
    nycFacadeMatCache.set(key, mat);
    return mat;
  }

  function registerFaaBeacon(parent, x, y, z, phase = 0, isEvolution = false) {
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 8), nycBeaconRed);
    core.position.set(x, y, z);
    const haloMat = new THREE.MeshBasicMaterial({ color: '#ff334b', transparent: true, opacity: 0.42, depthWrite: false });
    const halo = new THREE.Mesh(new THREE.SphereGeometry(0.082, 8, 8), haloMat);
    halo.position.set(x, y, z);
    parent.add(core, halo);
    faaBeacons.push({ core, halo, haloMat, phase, isEvolution });
    return core;
  }

  function createManhattanTower({
    w, h, d,
    style = 'glass',
    setback = true,
    waterTower = false,
    helipad = false,
    hvac = true,
    beacon = false,
    crownColor = null,
    tintColor = null,
    seed = 1,
    isEvolution = false
  }) {
    const g = new THREE.Group();
    const sideMat = getManhattanFacadeSideMat(style, tintColor);
    const finMat = style === 'limestone'
      ? nycLimestoneTrim
      : style === 'bronze'
        ? nycBronzeTrim
        : style === 'brick'
          ? nycBrickTrim
          : nycSteelFin;
    // Apply curtain-wall texture ONLY to vertical side faces (+X, -X, +Z, -Z); NEVER stretch windows onto roofs (+Y, -Y)!
    const boxMats = [sideMat, sideMat, nycRoofDark, nycRoofDark, sideMat, sideMat];

    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), boxMats);
    body.position.y = h / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    // Real 3D physical architectural corner fins + crisp parapet rim
    const finThick = Math.max(0.028, Math.min(w, d) * 0.065);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const fin = new THREE.Mesh(new THREE.BoxGeometry(finThick, h + 0.03, finThick), finMat);
        fin.position.set(sx * (w / 2), h / 2 + 0.01, sz * (d / 2));
        g.add(fin);
      }
    }
    // Mid-height architectural belt cornice for tall towers
    if (h >= 1.6) {
      const belt = new THREE.Mesh(new THREE.BoxGeometry(w + 0.03, 0.038, d + 0.03), finMat);
      belt.position.y = h * 0.52;
      g.add(belt);
    }
    // Raised crisp rooftop parapet trim
    const parapet = new THREE.Mesh(new THREE.BoxGeometry(w + 0.028, 0.045, d + 0.028), finMat);
    parapet.position.y = h + 0.01;
    g.add(parapet);

    let topY = h + 0.032;
    let topW = w;
    let topD = d;

    if (setback && h > 1.25) {
      const sh = Math.min(0.55, h * 0.21);
      topW = w * 0.7;
      topD = d * 0.7;
      const tier = new THREE.Mesh(new THREE.BoxGeometry(topW, sh, topD), boxMats);
      tier.position.y = topY + sh / 2;
      tier.castShadow = true;
      tier.receiveShadow = true;
      g.add(tier);

      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const sFin = new THREE.Mesh(new THREE.BoxGeometry(finThick * 0.85, sh + 0.02, finThick * 0.85), finMat);
          sFin.position.set(sx * (topW / 2), topY + sh / 2, sz * (topD / 2));
          g.add(sFin);
        }
      }
      // Subtle glowing architectural crown band
      const crownMat = crownColor
        ? new THREE.MeshBasicMaterial({ color: crownColor })
        : nycWarmBeacon;
      const strip = new THREE.Mesh(new THREE.BoxGeometry(topW + 0.022, 0.038, topD + 0.022), crownMat);
      strip.position.y = topY + sh - 0.018;
      g.add(strip);
      topY += sh;
    }

    // Rooftop Mechanical Bulkhead & HVAC Chiller Units (classic realistic NYC rooftops!)
    if (hvac && !helipad) {
      const bhW = topW * 0.34;
      const bhD = topD * 0.32;
      const bhH = Math.min(0.16, 0.08 + h * 0.028);
      const bulkhead = new THREE.Mesh(new THREE.BoxGeometry(bhW, bhH, bhD), nycRoofDark);
      bulkhead.position.set(-topW * 0.16, topY + bhH / 2, topD * 0.12);
      g.add(bulkhead);
      for (let u = 0; u < 2; u++) {
        const fan = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.038, 0.042, 10), nycSteelFin);
        fan.position.set(topW * 0.12 + u * 0.09, topY + 0.022, topD * 0.18);
        g.add(fan);
      }
    }

    // Iconic Wooden Cedar NYC Water Tower on Tripod Stilts
    if (waterTower) {
      const wt = new THREE.Group();
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.145, 12), nycCedarWood);
      tank.position.y = 0.175;
      const hoop = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.015, 12), nycSteelFin);
      hoop.position.y = 0.16;
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.084, 0.078, 12), nycRoofDark);
      cone.position.y = 0.285;
      for (let l = 0; l < 4; l++) {
        const ang = (l * Math.PI) / 2 + 0.4;
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.125, 5), nycSteelFin);
        leg.position.set(Math.cos(ang) * 0.052, 0.062, Math.sin(ang) * 0.052);
        wt.add(leg);
      }
      wt.add(tank, hoop, cone);
      wt.position.set(topW * 0.22, topY, -topD * 0.18);
      g.add(wt);
    }

    // Executive Rooftop Helipad with glowing perimeter ring & 'H' bar
    if (helipad) {
      const padR = Math.min(topW, topD) * 0.34;
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(padR, padR * 1.04, 0.028, 22), nycRoofDark);
      pad.position.y = topY + 0.014;
      const hRing = new THREE.Mesh(new THREE.RingGeometry(padR * 0.78, padR * 0.9, 24).rotateX(-Math.PI / 2), nycWarmBeacon);
      hRing.position.y = topY + 0.031;
      g.add(pad, hRing);
    }

    // Blinking Red FAA Aviation Beacon atop spire for supertalls & high-rises
    if (beacon || h >= 2.15) {
      const mastH = beacon ? 0.52 : 0.26;
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.018, mastH, 6), nycSteelCrown);
      mast.position.y = topY + mastH / 2;
      g.add(mast);
      registerFaaBeacon(g, 0, topY + mastH + 0.02, 0, seed * 1.37, isEvolution);
    }

    return g;
  }

  function createNycStorefront({ awningA = '#b91c1c', awningB = '#fef3c7', wall = '#7d4435', neon = null }) {
    const g = new THREE.Group();
    const wallMat = new THREE.MeshStandardMaterial({ color: wall, roughness: 0.76, metalness: 0.08 });
    const brassMat = new THREE.MeshStandardMaterial({ color: '#d4a64a', roughness: 0.28, metalness: 0.85 });
    const warmGlass = new THREE.MeshBasicMaterial({ color: '#ffe3a8' });

    const body = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.34, 0.36), wallMat);
    body.position.y = 0.17;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    const roofCap = new THREE.Mesh(new THREE.BoxGeometry(0.41, 0.032, 0.39), nycRoofDark);
    roofCap.position.y = 0.35;
    g.add(roofCap);

    // Warm glowing storefront windows + brass trim fascia
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.11, 0.29), warmGlass);
    win.position.set(0.185, 0.08, 0);
    const brassBar = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.024, 0.34), brassMat);
    brassBar.position.set(0.19, 0.165, 0);
    const windowMullion = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.115, 0.018), nycSteelFin);
    windowMullion.position.set(0.188, 0.08, 0);
    g.add(win, brassBar, windowMullion);

    // Striped Canvas Awning jutting over the sidewalk
    const awningTex = createStripedAwningTexture(awningA, awningB);
    const awning = new THREE.Mesh(
      new THREE.BoxGeometry(0.17, 0.026, 0.34),
      new THREE.MeshStandardMaterial({ map: awningTex, roughness: 0.72 })
    );
    awning.position.set(0.245, 0.15, 0);
    awning.rotation.z = -0.36;
    awning.castShadow = true;
    g.add(awning);

    // Optional glowing NYC neon sign above awning (Katz's, Blue Note Jazz, Joe's Pizza!)
    if (neon) {
      const sign = new THREE.Mesh(
        new THREE.BoxGeometry(0.028, 0.042, 0.22),
        new THREE.MeshBasicMaterial({ color: neon })
      );
      sign.position.set(0.205, 0.23, 0);
      g.add(sign);
    }

    // Cozy warm sidewalk light spill pool
    const patioGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.32, 0.4),
      new THREE.MeshBasicMaterial({ color: '#ffda94', transparent: true, opacity: 0.2, depthWrite: false })
    );
    patioGlow.rotation.x = -Math.PI / 2;
    patioGlow.position.set(0.29, 0.008, 0);
    g.add(patioGlow);
    return g;
  }

  function addNycHarborVessels(parent) {
    nycBoats.length = 0;

    // 1. ICONIC ORANGE-AND-WHITE STATEN ISLAND FERRY cruising the East River under the bridges!
    nycFerry = new THREE.Group();
    const fShape = new THREE.Shape();
    fShape.moveTo(-0.46, -0.115);
    fShape.quadraticCurveTo(0, -0.14, 0.46, -0.115);
    fShape.quadraticCurveTo(0.58, 0, 0.46, 0.115);
    fShape.quadraticCurveTo(0, 0.14, -0.46, 0.115);
    fShape.quadraticCurveTo(-0.58, 0, -0.46, -0.115);
    const fHullGeo = new THREE.ExtrudeGeometry(fShape, { depth: 0.065, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 2 });
    fHullGeo.rotateX(-Math.PI / 2);

    const ferryOrange = new THREE.MeshStandardMaterial({ color: '#f96b1c', roughness: 0.34, metalness: 0.22 });
    const ferryWhite = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.28, metalness: 0.15 });
    const ferryWin = new THREE.MeshStandardMaterial({ color: '#ffe5a8', emissive: '#ffbf66', emissiveIntensity: 0.95, roughness: 0.15 });
    const funnelDark = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.55 });

    const hull = new THREE.Mesh(fHullGeo, ferryOrange);
    hull.position.y = 0.01;
    const deck1 = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.075, 0.21), ferryWhite);
    deck1.position.y = 0.11;
    const win1 = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.036, 0.218), ferryWin);
    win1.position.y = 0.115;
    const orangeStripe = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.022, 0.22), ferryOrange);
    orangeStripe.position.y = 0.155;
    const deck2 = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.068, 0.175), ferryWhite);
    deck2.position.y = 0.195;
    const win2 = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.032, 0.184), ferryWin);
    win2.position.y = 0.198;
    // Double-ended iconic twin pilothouses + funnel (max height ~0.33, glides cleanly under 0.50 bridges!)
    const pilotF = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.055, 0.13), ferryOrange);
    pilotF.position.set(0.24, 0.255, 0);
    const pilotB = pilotF.clone();
    pilotB.position.x = -0.24;
    const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.032, 0.09, 8), funnelDark);
    stack.position.set(0, 0.275, 0);
    const wake = new THREE.Mesh(
      new THREE.PlaneGeometry(1.15, 0.26),
      new THREE.MeshBasicMaterial({ color: '#e6f5ff', transparent: true, opacity: 0.22, depthWrite: false })
    );
    wake.rotation.x = -Math.PI / 2;
    wake.position.set(-0.92, 0.008, 0);
    nycFerry.add(hull, deck1, win1, orangeStripe, deck2, win2, pilotF, pilotB, stack, wake);
    // Align ferry bow along Z axis (+Z) for East River cruising
    nycFerry.rotation.y = Math.PI / 2;
    nycFerry.position.set(0.0, 0.0, 2.2);
    parent.add(nycFerry);

    // 2. Glowing Harbor Luxury Yachts & Classic NYC Red-and-Black Tugboats!
    const buildYacht = accentHex => {
      const y = new THREE.Group();
      const yHull = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.06, 0.15), ferryWhite);
      yHull.position.y = 0.035;
      const bow = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.18, 4), ferryWhite);
      bow.rotation.z = -Math.PI / 2;
      bow.rotation.x = Math.PI / 4;
      bow.position.set(0.34, 0.038, 0);
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.075, 0.125), ferryWhite);
      cabin.position.set(-0.02, 0.1, 0);
      const glowWin = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.032, 0.134), ferryWin);
      glowWin.position.set(-0.01, 0.105, 0);
      const ledStrip = new THREE.Mesh(
        new THREE.BoxGeometry(0.5, 0.012, 0.156),
        new THREE.MeshBasicMaterial({ color: accentHex })
      );
      ledStrip.position.y = 0.062;
      const yWake = new THREE.Mesh(
        new THREE.PlaneGeometry(0.65, 0.14),
        new THREE.MeshBasicMaterial({ color: '#d8f1ff', transparent: true, opacity: 0.2, depthWrite: false })
      );
      yWake.rotation.x = -Math.PI / 2;
      yWake.position.set(-0.56, 0.008, 0);
      y.add(yHull, bow, cabin, glowWin, ledStrip, yWake);
      return y;
    };

    const buildTugboat = () => {
      const tug = new THREE.Group();
      const tHull = new THREE.Mesh(
        new THREE.BoxGeometry(0.34, 0.065, 0.13),
        new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.55 })
      );
      tHull.position.y = 0.032;
      const tHouse = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 0.09, 0.1),
        new THREE.MeshStandardMaterial({ color: '#b91c1c', roughness: 0.45 })
      );
      tHouse.position.set(0.02, 0.1, 0);
      const tWin = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.032, 0.108), ferryWin);
      tWin.position.set(0.02, 0.115, 0);
      const tStack = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.08, 8), funnelDark);
      tStack.position.set(-0.07, 0.16, 0);
      tug.add(tHull, tHouse, tWin, tStack);
      return tug;
    };

    const yachtA = buildYacht('#53f3c4');
    parent.add(yachtA);
    nycBoats.push({ mesh: yachtA, kind: 'harborOrbit', cx: -2.2, cz: 8.6, rx: 3.1, rz: 1.15, speed: 0.16, phase: 0.4 });

    const yachtB = buildYacht('#ffd166');
    parent.add(yachtB);
    nycBoats.push({ mesh: yachtB, kind: 'riverShuttle', x: 0.34, zMin: -6.2, zMax: 6.4, speed: 0.14, phase: 2.1 });

    const tugA = buildTugboat();
    parent.add(tugA);
    nycBoats.push({ mesh: tugA, kind: 'riverShuttle', x: -0.34, zMin: -5.8, zMax: 6.2, speed: 0.09, phase: 4.5 });

    const tugB = buildTugboat();
    parent.add(tugB);
    nycBoats.push({ mesh: tugB, kind: 'harborOrbit', cx: 2.8, cz: 8.4, rx: 2.4, rz: 1.0, speed: -0.13, phase: 1.7 });
  }

  // --- PHOTOREALISTIC ARCHITECTURAL MANHATTAN & DUMBO ("SUCCESSION" 4K HDR) ---
  function addSuccessionManhattan(parent) {
    const artDecoLimestone = new THREE.MeshStandardMaterial({
      color: '#d8cec0', map: stoneDiff, normalMap: stoneNor, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.65
    });
    const graniteMat = new THREE.MeshStandardMaterial({
      color: '#88909c', map: stoneDiff, normalMap: stoneNor, normalScale: new THREE.Vector2(0.4, 0.4), roughness: 0.74
    });
    const pearlGlow = new THREE.MeshBasicMaterial({ color: '#fff8db' });
    const yellowPaint = new THREE.MeshBasicMaterial({ color: '#f5c542' });
    const whitePaint = new THREE.MeshBasicMaterial({ color: '#e2e8f0' });

    // 1. REAL 3D RAISED GRANITE SIDEWALK CITY BLOCKS + CRISP 3D LANE MARKINGS & WATERFRONT ESPLANADE!
    const buildSidewalkGrid = (xStart, xEnd, cols, rows) => {
      const zStart = -6.1;
      const zEnd = 6.1;
      const cw = (xEnd - xStart) / cols;
      const cz = (zEnd - zStart) / rows;
      for (let ix = 0; ix < cols; ix++) {
        for (let iz = 0; iz < rows; iz++) {
          const cx = xStart + (ix + 0.5) * cw;
          const czMid = zStart + (iz + 0.5) * cz;
          if (xStart < 0 && ix < 2 && iz < 2) continue; // Central Park NW opening
          const slab = new THREE.Mesh(new THREE.BoxGeometry(cw - 0.34, 0.055, cz - 0.34), graniteMat);
          slab.position.set(cx, 0.21, czMid);
          slab.receiveShadow = true;
          parent.add(slab);
        }
      }
      for (let ix = 1; ix < cols; ix++) {
        const ax = xStart + ix * cw;
        const line = new THREE.Mesh(new THREE.PlaneGeometry(0.032, zEnd - zStart), yellowPaint);
        line.rotation.x = -Math.PI / 2;
        line.position.set(ax, 0.192, 0);
        parent.add(line);
      }
      for (let iz = 1; iz < rows; iz++) {
        const az = zStart + iz * cz;
        const xwalk = new THREE.Mesh(new THREE.PlaneGeometry(xEnd - xStart - 0.4, 0.025), whitePaint);
        xwalk.rotation.x = -Math.PI / 2;
        xwalk.position.set((xStart + xEnd) / 2, 0.191, az);
        parent.add(xwalk);
      }
    };
    buildSidewalkGrid(-6.4, -0.95, 3, 6); // Lower & Midtown Manhattan crisp blocks
    buildSidewalkGrid(1.05, 6.4, 3, 6);   // DUMBO / Brooklyn Heights crisp blocks

    // Stone Waterfront Retaining Seawalls flanking the East River
    for (const sx of [-0.82, 0.88]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.46, 13.6), graniteMat);
      wall.position.set(sx, 0.08, 0);
      wall.receiveShadow = true;
      parent.add(wall);
    }

    // 2. HERO LOWER MANHATTAN & MIDTOWN LANDMARKS WITH CRISP 512x1024 CURTAIN-WALL FACADES!
    // One World Trade Center (Chamfered reflective glass curtain-wall shaft + structural ribs + spire + blinking FAA beacon)
    const wtc = new THREE.Group();
    const wtcBase = createManhattanTower({ w: 0.74, h: 0.68, d: 0.74, style: 'glass', setback: false, hvac: false, seed: 11 });
    const wtcGlassSide = getManhattanFacadeSideMat('glass', '#c9e4ff');
    const wtcShaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.31, 0.46, 3.68, 8),
      [wtcGlassSide, nycRoofDark, nycRoofDark]
    );
    wtcShaft.rotation.y = Math.PI / 8;
    wtcShaft.position.y = 2.5;
    wtcShaft.castShadow = true;
    wtcShaft.receiveShadow = true;
    // Crisp vertical stainless chamfer ribs along One WTC edges
    for (let k = 0; k < 4; k++) {
      const ang = (k * Math.PI) / 2 + Math.PI / 4;
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.022, 3.68, 0.022), nycSteelCrown);
      rib.position.set(Math.cos(ang) * 0.37, 2.5, Math.sin(ang) * 0.37);
      wtc.add(rib);
    }
    const wtcRing = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.1, 20), nycWarmBeacon);
    wtcRing.position.y = 4.38;
    const wtcSpire = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.052, 1.18, 8), nycSteelCrown);
    wtcSpire.position.y = 5.02;
    wtc.add(wtcBase, wtcShaft, wtcRing, wtcSpire);
    registerFaaBeacon(wtc, 0, 5.64, 0, 0.2);
    wtc.position.set(-3.9, 0.23, 4.1);
    parent.add(wtc);

    // Empire State Building (Multi-tier Art Deco Limestone Curtain-Wall + Illuminated Crown + FAA Beacon)
    const esb = new THREE.Group();
    const e1 = createManhattanTower({ w: 0.88, h: 0.65, d: 0.62, style: 'limestone', setback: false, hvac: false, seed: 2 });
    const e2 = createManhattanTower({ w: 0.64, h: 2.08, d: 0.46, style: 'limestone', setback: false, hvac: false, seed: 3 });
    e2.position.y = 0.65;
    const e3 = createManhattanTower({ w: 0.42, h: 0.72, d: 0.34, style: 'limestone', setback: false, hvac: false, seed: 4 });
    e3.position.y = 2.73;
    const eCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.17, 0.46, 12), nycWarmBeacon);
    eCrown.position.y = 3.68;
    const eNeedle = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.036, 0.8, 8), nycSteelCrown);
    eNeedle.position.y = 4.28;
    esb.add(e1, e2, e3, eCrown, eNeedle);
    registerFaaBeacon(esb, 0, 4.71, 0, 1.5);
    esb.position.set(-3.6, 0.23, -1.0);
    parent.add(esb);

    // Chrysler Building (Art Deco Limestone + Sunburst Terraced Stainless Arches + Needle!)
    const chrysler = new THREE.Group();
    const chBase = createManhattanTower({ w: 0.62, h: 2.25, d: 0.62, style: 'limestone', setback: false, hvac: false, seed: 5 });
    chrysler.add(chBase);
    for (let tier = 0; tier < 4; tier++) {
      const r = 0.27 - tier * 0.052;
      const arch = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.82, r, 0.22, 8), nycSteelCrown);
      arch.position.y = 2.38 + tier * 0.19;
      chrysler.add(arch);
      const glowTrim = new THREE.Mesh(new THREE.TorusGeometry(r * 0.88, 0.01, 6, 16), nycWarmBeacon);
      glowTrim.rotation.x = Math.PI / 2;
      glowTrim.position.y = 2.42 + tier * 0.19;
      chrysler.add(glowTrim);
    }
    const chNeedle = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.028, 0.72, 8), nycSteelCrown);
    chNeedle.position.y = 3.45;
    chrysler.add(chNeedle);
    registerFaaBeacon(chrysler, 0, 3.84, 0, 2.7);
    chrysler.position.set(-1.95, 0.23, -1.65);
    parent.add(chrysler);

    // Curated Hero Manhattan & DUMBO Ensemble with crisp 512x1024 facades, HVAC, water towers, helipads & FAA beacons
    const heroTowers = [
      // Lower Manhattan FiDi Cluster around One WTC
      { x: -2.15, z: 4.35, w: 0.74, h: 2.48, d: 0.64, style: 'glass', setback: true, helipad: true, beacon: true, seed: 1 },
      { x: -2.0, z: 2.65, w: 0.68, h: 2.15, d: 0.68, style: 'bronze', setback: true, seed: 2 },
      { x: -5.45, z: 4.25, w: 0.72, h: 2.25, d: 0.62, style: 'limestone', setback: true, waterTower: true, seed: 3 },
      { x: -3.7, z: 2.4, w: 0.66, h: 1.78, d: 0.62, style: 'glass', setback: true, seed: 4 },
      { x: -5.3, z: 2.35, w: 0.68, h: 1.45, d: 0.58, style: 'brick', setback: false, waterTower: true, seed: 5 },
      // Midtown & Billionaires' Row Cluster
      { x: -1.9, z: 0.45, w: 0.68, h: 2.58, d: 0.58, style: 'glass', setback: true, beacon: true, seed: 6 },
      { x: -5.35, z: -0.95, w: 0.62, h: 2.98, d: 0.54, style: 'glass', setback: true, beacon: true, seed: 7 }, // 30 Hudson Yards
      { x: -2.55, z: -3.15, w: 0.36, h: 3.55, d: 0.36, style: 'limestone', setback: false, beacon: true, seed: 8 }, // 432 Park Ave
      { x: -1.72, z: -3.35, w: 0.42, h: 3.8, d: 0.42, style: 'glass', setback: true, beacon: true, seed: 9 }, // Central Park Tower
      { x: -5.3, z: 0.65, w: 0.66, h: 1.65, d: 0.6, style: 'bronze', setback: true, waterTower: true, seed: 10 },
      { x: -1.9, z: -4.95, w: 0.64, h: 1.58, d: 0.6, style: 'limestone', setback: true, waterTower: true, seed: 11 },
      // DUMBO & Brooklyn Heights Red-Brick Waterfront Lofts (Warm Contrast across East River!)
      { x: 2.15, z: 4.15, w: 0.85, h: 0.94, d: 0.72, style: 'brick', setback: false, waterTower: true, seed: 12 },
      { x: 2.15, z: 2.15, w: 0.82, h: 0.86, d: 0.68, style: 'brick', setback: false, waterTower: true, seed: 13 },
      { x: 3.85, z: 4.15, w: 0.76, h: 1.18, d: 0.68, style: 'limestone', setback: true, waterTower: true, seed: 14 },
      { x: 3.85, z: 2.15, w: 0.78, h: 0.8, d: 0.66, style: 'brick', setback: false, seed: 15 },
      { x: 2.15, z: -0.95, w: 0.76, h: 1.38, d: 0.66, style: 'glass', setback: true, seed: 16 },
      { x: 2.15, z: -3.15, w: 0.82, h: 0.9, d: 0.68, style: 'brick', setback: false, waterTower: true, seed: 17 },
      { x: 3.85, z: -1.0, w: 0.74, h: 0.96, d: 0.66, style: 'brick', setback: false, waterTower: true, seed: 18 },
      { x: 5.45, z: 0.55, w: 0.78, h: 0.84, d: 0.68, style: 'brick', setback: false, seed: 19 }
    ];
    for (const cfg of heroTowers) {
      const t = createManhattanTower(cfg);
      t.position.set(cfg.x, 0.23, cfg.z);
      parent.add(t);
    }

    // 3. 10 ICONIC NYC STOREFRONTS / CAFÉS / JAZZ CLUBS WITH STRIPED AWNINGS & BRASS TRIM!
    const nycStorefronts = [
      { name: "Katz's Deli", x: -1.35, z: 1.45, rot: 0, awningA: '#b91c1c', awningB: '#fef3c7', wall: '#8c4738', neon: '#ff5252' },
      { name: 'Balthazar', x: -3.18, z: 1.45, rot: 0, awningA: '#991b1b', awningB: '#f5c542', wall: '#d6cbb8', neon: '#ffd27a' },
      { name: 'Blue Note Jazz', x: -5.05, z: 1.45, rot: 0, awningA: '#1e3a8a', awningB: '#fbbf24', wall: '#3c4352', neon: '#38bdf8' },
      { name: "Grimaldi's DUMBO", x: 1.55, z: 3.25, rot: Math.PI, awningA: '#dc2626', awningB: '#f8fafc', wall: '#8d4b3c', neon: '#ff9e75' },
      { name: "Joe's Pizza", x: -4.18, z: 0.72, rot: -Math.PI / 2, awningA: '#dc2626', awningB: '#facc15', wall: '#945240', neon: '#ffe066' },
      { name: 'Veselka', x: -1.35, z: -0.45, rot: 0, awningA: '#1d4ed8', awningB: '#facc15', wall: '#cfc3b0', neon: '#60a5fa' },
      { name: 'Russ & Daughters', x: -1.35, z: 3.45, rot: 0, awningA: '#0f766e', awningB: '#fef9c3', wall: '#d9d2c5', neon: '#5eead4' },
      { name: 'Stone St Tavern', x: -3.15, z: 5.15, rot: -Math.PI / 2, awningA: '#15803d', awningB: '#d97706', wall: '#784234', neon: '#fbbf24' },
      { name: 'Fulton Oyster Bar', x: -1.35, z: 5.15, rot: 0, awningA: '#0f2942', awningB: '#f8fafc', wall: '#855343', neon: '#93c5fd' },
      { name: 'Stumptown SoHo', x: 1.55, z: 1.15, rot: Math.PI, awningA: '#065f46', awningB: '#fbbf24', wall: '#7a4538', neon: '#fde68a' }
    ];
    for (const sf of nycStorefronts) {
      const shop = createNycStorefront(sf);
      shop.position.set(sf.x, 0.236, sf.z);
      shop.rotation.y = sf.rot;
      parent.add(shop);
    }

    // 4. LUSH CENTRAL PARK (Reservoir, Stone Rim, Winding Pathways, Footbridge) + BATTERY PARK + BROOKLYN BRIDGE PARK + STATUE OF LIBERTY
    const parkGrassMat = surfaceDetail.enhanceGroundMaterial(
      new THREE.MeshStandardMaterial({ color: '#275935', roughness: 0.9 }),
      { baseScale: 1.15, grassStrength: 1.05, grainStrength: 0.14, bumpStrength: 0.42 }
    );
    const pathStoneMat = new THREE.MeshStandardMaterial({ color: '#c4b8a3', roughness: 0.85 });
    const cpLawn = new THREE.Mesh(new THREE.BoxGeometry(3.35, 0.08, 3.8), parkGrassMat);
    cpLawn.position.set(-4.58, 0.22, -4.15);
    cpLawn.receiveShadow = true;
    const cpRim = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.032, 1.44), graniteMat);
    cpRim.position.set(-4.58, 0.264, -4.35);
    const cpLake = new THREE.Mesh(
      new THREE.PlaneGeometry(1.12, 1.32),
      new THREE.MeshPhysicalMaterial({ color: '#143c5e', roughness: 0.08, metalness: 0.72, clearcoat: 1.0 })
    );
    cpLake.rotation.x = -Math.PI / 2;
    cpLake.position.set(-4.58, 0.282, -4.35);
    // Crisp Central Park stone walking paths + arched footbridge
    const pathNS = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 3.55), pathStoneMat);
    pathNS.rotation.x = -Math.PI / 2;
    pathNS.position.set(-3.75, 0.266, -4.15);
    const pathEW = new THREE.Mesh(new THREE.PlaneGeometry(3.15, 0.14), pathStoneMat);
    pathEW.rotation.x = -Math.PI / 2;
    pathEW.position.set(-4.58, 0.266, -3.35);
    const cpBridge = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.075, 0.16), artDecoLimestone);
    cpBridge.position.set(-4.58, 0.305, -3.72);
    parent.add(cpLawn, cpRim, cpLake, pathNS, pathEW, cpBridge);

    // Battery Park Southern Tip Waterfront Green + Brooklyn Bridge Park Waterfront Ribbon
    const batteryLawn = new THREE.Mesh(new THREE.BoxGeometry(3.45, 0.055, 0.85), parkGrassMat);
    batteryLawn.position.set(-3.7, 0.215, 5.88);
    batteryLawn.receiveShadow = true;
    const bbpLawn = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.055, 10.6), parkGrassMat);
    bbpLawn.position.set(1.42, 0.212, 0.35);
    bbpLawn.receiveShadow = true;
    parent.add(batteryLawn, bbpLawn);

    // Sharpened Statue of Liberty on Star-Shaped Fort Wood Pedestal
    const sol = new THREE.Group();
    const isl = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.64, 0.15, 10), new THREE.MeshStandardMaterial({ color: '#426149', roughness: 0.9 }));
    const fort = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.33, 0.14, 11), graniteMat);
    fort.position.y = 0.14;
    const ped = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.44, 0.24), artDecoLimestone);
    ped.position.y = 0.38;
    const copper = new THREE.MeshStandardMaterial({ color: '#6ec2ae', roughness: 0.38, metalness: 0.38 });
    const robe = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.115, 0.54, 10), copper);
    robe.position.y = 0.86;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), copper);
    head.position.y = 1.16;
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.26, 6), copper);
    arm.position.set(0.075, 1.16, 0);
    arm.rotation.z = -0.35;
    const torch = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 8), nycWarmBeacon);
    torch.position.set(0.12, 1.3, 0);
    const torchHalo = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 8, 8),
      new THREE.MeshBasicMaterial({ color: '#ffdf8c', transparent: true, opacity: 0.32, depthWrite: false })
    );
    torchHalo.position.copy(torch.position);
    sol.add(isl, fort, ped, robe, head, arm, torch, torchHalo);
    sol.position.set(-6.0, 0.02, 8.2);
    parent.add(sol);

    // 5. TRUE PIERCED OPEN-ARCH GOTHIC BROOKLYN BRIDGE, MANHATTAN BRIDGE & WILLIAMSBURG BRIDGE!
    const bridgeRoad = new THREE.MeshStandardMaterial({ color: '#222936', roughness: 0.72, metalness: 0.16 });
    const manhattanBlue = new THREE.MeshStandardMaterial({ color: '#4673a1', roughness: 0.36, metalness: 0.56 });
    const deckY = 0.5; // Generous clearance so the orange-and-white Staten Island Ferry glides cleanly underneath!

    for (const b of MAPS.nyc.bridges) {
      const wz = (b.y / GRID_SIZE - 0.5) * WORLD_SPAN;
      const bg = new THREE.Group();
      const span = 2.95;
      const deck = new THREE.Mesh(new THREE.BoxGeometry(span, 0.085, 0.42), bridgeRoad);
      deck.position.set(0, deckY, 0);
      deck.castShadow = true;
      bg.add(deck);

      // Smooth approach ramps connecting bridge deck seamlessly down to Manhattan & Brooklyn streets
      for (const side of [-1, 1]) {
        const ramp = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.06, 0.38), bridgeRoad);
        ramp.position.set(side * (span / 2 + 0.32), (deckY + 0.22) / 2, 0);
        ramp.rotation.z = side * -0.34;
        bg.add(ramp);
      }

      const isBrooklyn = b.id === 'brooklyn';
      const towerMat = isBrooklyn ? artDecoLimestone : (b.id === 'manhattan' ? manhattanBlue : nycSteelCrown);

      for (const tx of [-0.68, 0.68]) {
        // Real open-arch Gothic piers (sky & water cleanly visible through both arched portals!)
        for (const pz of [-0.19, 0, 0.19]) {
          const pier = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.54, 0.075), towerMat);
          pier.position.set(tx, 0.77, pz);
          pier.castShadow = true;
          bg.add(pier);
        }
        // Lower masonry water fender plinth + Gothic pointed upper spandrel cornice
        const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.48, 0.48), towerMat);
        plinth.position.set(tx, 0.22, 0);
        const cornice = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.24, 0.5), towerMat);
        cornice.position.set(tx, 1.46, 0);
        cornice.castShadow = true;
        bg.add(plinth, cornice);

        if (isBrooklyn) {
          // Pointed Gothic arch capstones between piers + radiating diagonal stay cables!
          for (const az of [-0.095, 0.095]) {
            const archCap = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.14, 4), towerMat);
            archCap.rotation.y = Math.PI / 4;
            archCap.position.set(tx, 1.28, az);
            bg.add(archCap);
          }
          // Iconic Brooklyn Bridge diagonal stay fan cables
          const stays = [-0.55, -0.38, -0.22, 0.22, 0.38, 0.55];
          for (const dx of stays) {
            for (const sz of [-0.18, 0.18]) {
              const p1 = new THREE.Vector3(tx, 1.42, sz);
              const p2 = new THREE.Vector3(tx + dx, deckY + 0.04, sz);
              const len = p1.distanceTo(p2);
              const stay = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, len, 4), nycSteelCrown);
              stay.position.copy(p1).lerp(p2, 0.5);
              stay.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), p2.clone().sub(p1).normalize());
              bg.add(stay);
            }
          }
        }
      }

      // Sweeping Catenary Main Cables + Glowing Pearl-Necklace Lights!
      for (const sz of [-0.19, 0.19]) {
        const pts = [];
        for (let i = 0; i <= 24; i++) {
          const x = -span / 2 + (i / 24) * span;
          const cy = Math.abs(x) <= 0.68
            ? deckY + 0.14 + 0.84 * Math.pow(x / 0.68, 2)
            : 1.48 - 0.92 * ((Math.abs(x) - 0.68) / (span / 2 - 0.68));
          pts.push(new THREE.Vector3(x, cy, sz));
          if (i % 2 === 0 && i > 0 && i < 24) {
            const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 6), pearlGlow);
            pearl.position.set(x, cy, sz);
            bg.add(pearl);
          }
        }
        bg.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 32, 0.017, 5, false), nycSteelCrown));
      }
      bg.position.set(0, 0, wz);
      parent.add(bg);
    }

    // 6. GLOWING ELEVATED MTA SUBWAY TRAIN gliding across the Manhattan Bridge!
    const manhattanBr = MAPS.nyc.bridges.find(b => b.id === 'manhattan');
    nycSubwayBaseZ = ((manhattanBr ? manhattanBr.y : 530) / GRID_SIZE - 0.5) * WORLD_SPAN;
    nycSubwayTrain = new THREE.Group();
    const mtaSteel = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.24, metalness: 0.88 });
    const mtaBlue = new THREE.MeshStandardMaterial({ color: '#1d4ed8', roughness: 0.35, metalness: 0.3 });
    const mtaWindowGlow = new THREE.MeshBasicMaterial({ color: '#ffe5a3' });
    const mtaHeadlight = new THREE.MeshBasicMaterial({ color: '#fffbe6' });
    for (let c = 0; c < 4; c++) {
      const car = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.078, 0.072), mtaSteel);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.264, 0.016, 0.075), mtaBlue);
      stripe.position.y = -0.016;
      const winBand = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.028, 0.076), mtaWindowGlow);
      winBand.position.y = 0.012;
      car.add(body, stripe, winBand);
      car.position.x = (c - 1.5) * 0.285;
      nycSubwayTrain.add(car);
    }
    // Warm front headlights & ruby rear markers
    for (const lz of [-0.02, 0.02]) {
      const hl = new THREE.Mesh(new THREE.SphereGeometry(0.013, 6, 6), mtaHeadlight);
      hl.position.set(0.565, 0, lz);
      const tl = new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 6), nycBeaconRed);
      tl.position.set(-0.565, 0, lz);
      nycSubwayTrain.add(hl, tl);
    }
    nycSubwayTrain.position.set(0, deckY + 0.088, nycSubwayBaseZ + 0.15);
    parent.add(nycSubwayTrain);

    // Keep the transit overlay off the dispatch grid until the rider opens it.
    subwayRoute = new THREE.Group();
    const points = SUBWAY_STATIONS.map(({ x, z }) => new THREE.Vector3(x, 0.45, z));
    const gold = new THREE.MeshBasicMaterial({ color: '#ffcb16', depthTest: false, depthWrite: false });
    const line = new THREE.CatmullRomCurve3(points);
    subwayRoute.userData.line = line;
    const track = new THREE.Mesh(new THREE.TubeGeometry(
      line, points.length * 8, 0.025, 5, false
    ), gold);
    track.renderOrder = 10;
    subwayRoute.add(track);
    const stopGeometry = new THREE.SphereGeometry(0.073, 10, 6);
    const pearl = new THREE.MeshBasicMaterial({ color: '#ffffff', depthTest: false, depthWrite: false });
    for (const point of points) {
      const stop = new THREE.Mesh(stopGeometry, pearl);
      stop.position.copy(point);
      stop.renderOrder = 11;
      subwayRoute.add(stop);
    }
    const trainDot = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 8),
      new THREE.MeshBasicMaterial({ color: '#18f0bc', depthTest: false, depthWrite: false }));
    trainDot.name = 'rider';
    trainDot.renderOrder = 12;
    subwayRoute.add(trainDot);
    parent.add(subwayRoute);

    // 7. 10 RISING TRANSLUCENT NYC STREET STEAM PLUMES AT MANHATTAN INTERSECTIONS!
    steamPuffs.length = 0;
    const steamTex = createSoftSteamTexture();
    const steamIntersections = [
      [-2.77, -2.03], [-4.58, -2.03], [-2.77, 0.0], [-4.58, 0.0], [-2.77, 2.03],
      [-4.58, 2.03], [-2.77, 4.07], [-4.58, 4.07], [-1.05, 1.15], [-1.05, 3.65]
    ];
    for (let i = 0; i < steamIntersections.length; i++) {
      const [sx, sz] = steamIntersections[i];
      for (let p = 0; p < 3; p++) {
        const sMat = new THREE.SpriteMaterial({
          map: steamTex,
          color: '#dde9f7',
          transparent: true,
          opacity: 0.28,
          depthWrite: false
        });
        const spr = new THREE.Sprite(sMat);
        spr.position.set(sx, 0.3, sz);
        spr.scale.setScalar(0.24);
        parent.add(spr);
        steamPuffs.push({
          sprite: spr,
          mat: sMat,
          baseX: sx,
          baseZ: sz,
          phase: (i * 0.37 + p * 0.33) % 1,
          speed: 0.16 + (i % 4) * 0.025
        });
      }
    }

    // 8. 3D DISTANT OUTER-BOROUGH SKYLINE SILHOUETTE RING (JERSEY CITY, QUEENS/LIC, UPTOWN MANHATTAN) + TWILIGHT CIRRUS CLOUDS!
    const distLandMat = new THREE.MeshStandardMaterial({ color: '#141c2b', roughness: 0.92 });
    const jcLand = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.26, 19.5), distLandMat);
    jcLand.position.set(-10.8, -0.02, 0);
    const licLand = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.26, 18.0), distLandMat);
    licLand.position.set(10.9, -0.02, -0.5);
    const uptownLand = new THREE.Mesh(new THREE.BoxGeometry(11.5, 0.26, 4.8), distLandMat);
    uptownLand.position.set(-3.0, -0.02, -11.4);
    parent.add(jcLand, licLand, uptownLand);

    const distTex = createManhattanFacadeTexture('glass');
    const distTowerMat = new THREE.MeshStandardMaterial({
      color: '#1b2940',
      map: distTex.map,
      emissive: '#ffdcb0',
      emissiveMap: distTex.emissiveMap,
      emissiveIntensity: 0.34,
      roughness: 0.55,
      metalness: 0.35
    });
    const distSpecs = [];
    let dRng = 5519;
    const dRnd = () => { dRng = (dRng * 1664525 + 1013904223) >>> 0; return dRng / 4294967296; };
    // Jersey City waterfront towers (west)
    for (let i = 0; i < 24; i++) {
      const z = -7.6 + (i / 23) * 15.2 + (dRnd() - 0.5) * 0.4;
      const x = -9.5 - dRnd() * 2.1;
      const h = (Math.abs(z - 1.5) < 3.0 ? 1.5 : 0.75) + dRnd() * 1.65;
      distSpecs.push([x, z, 0.45 + dRnd() * 0.45, h, 0.45 + dRnd() * 0.45]);
    }
    // Queens / Long Island City skyline (east)
    for (let i = 0; i < 24; i++) {
      const z = -7.2 + (i / 23) * 14.0 + (dRnd() - 0.5) * 0.4;
      const x = 9.4 + dRnd() * 2.4;
      const h = (Math.abs(z + 1.5) < 2.8 ? 1.45 : 0.7) + dRnd() * 1.6;
      distSpecs.push([x, z, 0.48 + dRnd() * 0.46, h, 0.48 + dRnd() * 0.46]);
    }
    // Upper Midtown / Uptown silhouette wall (north behind Central Park)
    for (let i = 0; i < 28; i++) {
      const x = -7.8 + (i / 27) * 9.8 + (dRnd() - 0.5) * 0.3;
      const z = -9.6 - dRnd() * 2.8;
      const h = 0.9 + dRnd() * 2.15;
      distSpecs.push([x, z, 0.42 + dRnd() * 0.45, h, 0.42 + dRnd() * 0.45]);
    }
    const distMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), distTowerMat, distSpecs.length);
    const dDummy = new THREE.Object3D();
    for (let i = 0; i < distSpecs.length; i++) {
      const [dx, dz, dw, dh, dd] = distSpecs[i];
      dDummy.position.set(dx, 0.1 + dh / 2, dz);
      dDummy.scale.set(dw, dh, dd);
      dDummy.rotation.set(0, 0, 0);
      dDummy.updateMatrix();
      distMesh.setMatrixAt(i, dDummy.matrix);
    }
    distMesh.instanceMatrix.needsUpdate = true;
    parent.add(distMesh);

    // Subtle distant waterfront promenade glow ribbons (Jersey City & Queens)
    const promGlowMat = new THREE.MeshBasicMaterial({ color: '#ffcf86', transparent: true, opacity: 0.42 });
    const jcProm = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 15.5), promGlowMat);
    jcProm.rotation.x = -Math.PI / 2;
    jcProm.position.set(-8.82, 0.13, 0);
    const licProm = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 14.5), promGlowMat);
    licProm.rotation.x = -Math.PI / 2;
    licProm.position.set(8.88, 0.13, -0.5);
    parent.add(jcProm, licProm);

    // Soft Multi-Layered Drifting Twilight Cirrus Clouds high above the metropolis!
    twilightClouds = new THREE.Group();
    const cirrusTex = createCirrusCloudTexture();
    const cloudMatA = new THREE.MeshBasicMaterial({ map: cirrusTex, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const cloudMatB = new THREE.MeshBasicMaterial({ map: cirrusTex, color: '#ffd4b8', transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide, fog: false });
    for (let c = 0; c < 14; c++) {
      const ang = (c / 14) * Math.PI * 2 + 0.25;
      const rad = 22 + (c % 3) * 10;
      const cl = new THREE.Mesh(new THREE.PlaneGeometry(18 + (c % 4) * 5, 7 + (c % 3) * 2.5), c % 2 === 0 ? cloudMatA : cloudMatB);
      cl.position.set(Math.cos(ang) * rad, 12.6 + (c % 4) * 1.45, Math.sin(ang) * rad);
      cl.rotation.x = Math.PI / 2 + (c % 2 === 0 ? 0.16 : -0.14);
      cl.rotation.z = ang + Math.PI / 2;
      twilightClouds.add(cl);
    }
    parent.add(twilightClouds);

    // 9. BANKING SUCCESSION EXECUTIVE HELICOPTER + EAST RIVER STATEN ISLAND FERRY & HARBOR VESSELS!
    helicopter = new THREE.Group();
    const heliPaint = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.16, metalness: 0.88 });
    const hBody = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), heliPaint);
    hBody.scale.set(1.65, 0.76, 0.74);
    const hGlass = new THREE.Mesh(
      new THREE.SphereGeometry(0.135, 10, 8),
      new THREE.MeshBasicMaterial({ color: '#ffdf9e', transparent: true, opacity: 0.75 })
    );
    hGlass.scale.set(1.1, 0.65, 0.75);
    hGlass.position.set(0.11, 0.02, 0);
    const hTail = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.056, 0.56, 8), heliPaint);
    hTail.rotation.z = Math.PI / 2;
    hTail.position.set(-0.44, 0.04, 0);
    const hRotor = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.012, 0.042), nycSteelCrown);
    hRotor.position.y = 0.175;
    hRotor.name = 'mainRotor';
    const hTailRotor = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.22, 0.028), nycSteelCrown);
    hTailRotor.position.set(-0.7, 0.06, 0.03);
    hTailRotor.name = 'tailRotor';
    const hSkidL = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.44, 5), nycSteelCrown);
    hSkidL.rotation.z = Math.PI / 2;
    hSkidL.position.set(0.02, -0.14, 0.1);
    const hSkidR = hSkidL.clone();
    hSkidR.position.z = -0.1;
    const hStrobe = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 6), nycBeaconRed);
    hStrobe.position.set(-0.72, 0.11, 0);
    helicopter.add(hBody, hGlass, hTail, hRotor, hTailRotor, hSkidL, hSkidR, hStrobe);
    helicopter.position.set(-1.2, 4.4, 2.2);
    parent.add(helicopter);

    addNycHarborVessels(parent);
  }
  function resetEvolution() {
    disposeGroup(evolutionGroup);
    for (let i = faaBeacons.length - 1; i >= 0; i--) {
      if (faaBeacons[i].isEvolution) faaBeacons.splice(i, 1);
    }
    evolutionLamps.length = 0;
    managedEvolutionNodes.length = 0;
    dynamicVehicles.length = 0;
    popInAnims.length = 0;
    evolutionCount = 0;
    activeAtmosphereName = currentMapId === 'pune' ? 'deccan-golden' : 'twilight-dusk';
    atmosphereTarget = ATMOSPHERE_PRESETS[activeAtmosphereName];
    atmosphereOverrideActive = false;
    setRain(currentMapId === 'nyc' ? 0.45 : 0);
  }

  function resolveSpawnCoords(sp, idx) {
    let wx = typeof sp.x === 'number' && Number.isFinite(sp.x) ? sp.x : null;
    let wz = typeof sp.z === 'number' && Number.isFinite(sp.z) ? sp.z : null;
    if (wx !== null && Math.abs(wx) > 14) wx = (wx / GRID_SIZE - 0.5) * WORLD_SPAN;
    if (wz !== null && Math.abs(wz) > 14) wz = (wz / GRID_SIZE - 0.5) * WORLD_SPAN;
    if (wx === null || wz === null) {
      const defaults = currentMapId === 'nyc'
        ? [[-3.1, 0.8], [3.1, 0.6], [-4.3, 3.2], [2.9, -2.1], [-2.7, -0.4], [4.5, 3.1], [-1.5, 3.6], [3.2, 5.1]]
        : [[1.2, -1.8], [-1.4, 1.1], [2.6, 1.9], [-2.4, -2.2], [3.8, -0.4], [0.4, 3.2]];
      const [dx, dz] = defaults[(evolutionCount + idx) % defaults.length];
      if (wx === null) wx = dx;
      if (wz === null) wz = dz;
    }
    const wy = currentMapId === 'nyc' ? 0.235 : Math.max(0.12, getTerrainHeight(currentMapId || 'sf', wx, wz));
    return { wx, wy, wz };
  }

  function registerPopIn(obj, baseScale = 1) {
    const entry = { obj, baseScale, popFactor: 0.01 };
    managedEvolutionNodes.push(entry);
    obj.scale.setScalar(Math.max(0.01, baseScale * 0.01 * currentEvoZoomMult));
    popInAnims.push({ entry, elapsed: 0, duration: 0.68 });
  }

  function applyCityMutation(mutation) {
    if (!mutation || typeof mutation !== 'object') {
      return { ok: false, evolutionCount, spawnedCount: 0, atmosphere: activeAtmosphereName, rain: rainIntensity };
    }

    if (typeof mutation.atmosphere === 'string' && ATMOSPHERE_PRESETS[mutation.atmosphere]) {
      activeAtmosphereName = mutation.atmosphere;
      atmosphereTarget = ATMOSPHERE_PRESETS[mutation.atmosphere];
      atmosphereOverrideActive = true;
      if (mutation.rain == null) {
        if (mutation.atmosphere === 'midnight-rain') setRain(0.75);
        else if (mutation.atmosphere === 'monsoon-storm') setRain(1.0);
        else if (mutation.atmosphere === 'crisp-dawn' || mutation.atmosphere === 'golden-hour') setRain(0);
      }
    }

    if (mutation.rain != null) {
      setRain(mutation.rain);
    }

    let spawnedCount = 0;
    const spawns = Array.isArray(mutation.spawns) ? mutation.spawns : [];
    for (let idx = 0; idx < spawns.length; idx++) {
      const sp = spawns[idx];
      if (!sp || typeof sp !== 'object' || !sp.kind) continue;
      const { wx, wy, wz } = resolveSpawnCoords(sp, idx);
      const requestedScale = typeof sp.scale === 'number' && sp.scale > 0 ? Math.min(2.5, Math.max(0.4, sp.scale)) : 1;
      const scale = scaleLod.getEvolutionBaseScale(sp.kind, requestedScale);
      const airAltScale = Math.max(0.42, scaleLod.getCityProfile().evolutionBaseScale);
      const accent = sp.color || (activeAtmosphereName === 'cyberpunk-neon' ? '#38f2d8' : '#ffd166');
      let node = null;

      if (sp.kind === 'supertall') {
        const rawStyle = String(sp.style || '').toLowerCase();
        const style = /cyber|neon|holo|futur/.test(rawStyle)
          ? 'cyber'
          : (rawStyle === 'bronze' || rawStyle === 'limestone' || rawStyle === 'brick' || rawStyle === 'glass')
            ? rawStyle
            : (activeAtmosphereName === 'cyberpunk-neon' ? 'cyber' : 'glass');
        const h = (2.9 + ((evolutionCount + idx) % 3) * 0.55);
        node = createManhattanTower({
          w: 0.58,
          h,
          d: 0.58,
          style,
          setback: true,
          beacon: true,
          crownColor: accent,
          tintColor: sp.color || null,
          seed: 100 + evolutionCount + idx,
          isEvolution: true
        });
        // Add slender illuminated vertical crown fins on bespoke mutated supertalls
        const finGlow = new THREE.MeshBasicMaterial({ color: accent });
        for (const sx of [-0.295, 0.295]) {
          const led = new THREE.Mesh(new THREE.BoxGeometry(0.022, h * 0.86, 0.022), finGlow);
          led.position.set(sx, h * 0.45, 0.295);
          node.add(led);
        }
        node.position.set(wx, wy, wz);
        evolutionGroup.add(node);
        registerPopIn(node, scale);
      } else if (sp.kind === 'park') {
        node = new THREE.Group();
        const curb = new THREE.Mesh(
          new THREE.BoxGeometry(1.18, 0.06, 1.18),
          new THREE.MeshStandardMaterial({ color: '#c4b8a3', roughness: 0.82 })
        );
        curb.position.y = 0.03;
        const grass = new THREE.Mesh(
          new THREE.BoxGeometry(1.06, 0.068, 1.06),
          surfaceDetail.enhanceGroundMaterial(
            new THREE.MeshStandardMaterial({ color: '#2b6a3c', roughness: 0.88 }),
            { baseScale: 1.2, grassStrength: 1.05, grainStrength: 0.12, bumpStrength: 0.4 }
          )
        );
        grass.position.y = 0.036;
        const fountain = new THREE.Mesh(
          new THREE.CylinderGeometry(0.16, 0.19, 0.06, 16),
          new THREE.MeshStandardMaterial({ color: '#22a6d8', emissive: '#1e6e99', emissiveIntensity: 0.45, roughness: 0.15 })
        );
        fountain.position.y = 0.065;
        node.add(curb, grass, fountain);
        const offsets = [[-0.36, -0.34], [0.36, -0.32], [-0.34, 0.34], [0.35, 0.36], [0, -0.4]];
        for (let t = 0; t < offsets.length; t++) {
          const [ox, oz] = offsets[t];
          const tpl = (t % 2 === 0 ? cypressTemplate : pineTemplate) || cypressTemplate || pineTemplate;
          if (tpl) {
            const tree = tpl.clone(true);
            tree.userData.fromGlb = true;
            tree.position.set(ox, 0.065, oz);
            tree.rotation.y = t * 1.4;
            tree.scale.multiplyScalar(0.68 + (t % 3) * 0.1);
            node.add(tree);
          } else {
            const cone = new THREE.Mesh(
              new THREE.ConeGeometry(0.11, 0.42, 7),
              surfaceDetail.enhanceFoliageMaterial(
                new THREE.MeshStandardMaterial({ color: '#2e6b3f', roughness: 0.85 }),
                { leafScale: 1.15, leafContrast: 1.24, bumpStrength: 0.95 }
              )
            );
            cone.position.set(ox, 0.27, oz);
            node.add(cone);
          }
        }
        addGlowingStreetLamp(node, 0.44, 0.065, 0.0, true, { isEvolution: true });
        node.position.set(wx, wy, wz);
        evolutionGroup.add(node);
        registerPopIn(node, scale);
      } else if (sp.kind === 'cafe-district') {
        node = new THREE.Group();
        const s1 = createNycStorefront({ awningA: sp.color || '#b91c1c', awningB: '#fef3c7', wall: '#8d4b3c', neon: '#ffd166' });
        s1.position.set(-0.24, 0, -0.24);
        const s2 = createNycStorefront({ awningA: '#0f766e', awningB: '#fef9c3', wall: '#d6cbb8', neon: '#5eead4' });
        s2.position.set(-0.24, 0, 0.26);
        node.add(s1, s2);
        for (const pz of [-0.24, 0.26]) {
          if (cafeSetTemplate) {
            const patio = cafeSetTemplate.clone(true);
            patio.userData.fromGlb = true;
            patio.position.set(0.08, 0.005, pz);
            patio.rotation.y = pz > 0 ? 0.5 : -0.4;
            node.add(patio);
          } else {
            const tbl = new THREE.Mesh(
              new THREE.CylinderGeometry(0.065, 0.065, 0.07, 10),
              new THREE.MeshStandardMaterial({ color: '#f5e6c8', roughness: 0.6 })
            );
            tbl.position.set(0.08, 0.035, pz);
            node.add(tbl);
          }
        }
        addGlowingStreetLamp(node, 0.28, 0, -0.42, true, { isEvolution: true });
        addGlowingStreetLamp(node, 0.28, 0, 0.44, true, { isEvolution: true });
        node.position.set(wx, wy, wz);
        evolutionGroup.add(node);
        registerPopIn(node, scale);
      } else if (sp.kind === 'ferris-wheel') {
        node = new THREE.Group();
        const wheelR = 0.88;
        const hubY = 1.08;
        const frameMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.25, metalness: 0.88 });
        const glowMat = new THREE.MeshBasicMaterial({ color: accent });
        const base = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.09, 0.62), nycRoofDark);
        base.position.y = 0.045;
        node.add(base);
        // Twin A-frame steel legs
        for (const sz of [-0.18, 0.18]) {
          for (const sx of [-0.32, 0.32]) {
            const p1 = new THREE.Vector3(sx, 0.06, sz * 1.3);
            const p2 = new THREE.Vector3(0, hubY, sz * 0.72);
            const len = p1.distanceTo(p2);
            const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.032, len, 6), frameMat);
            leg.position.copy(p1).lerp(p2, 0.5);
            leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), p2.clone().sub(p1).normalize());
            node.add(leg);
          }
        }
        const rotor = new THREE.Group();
        rotor.position.y = hubY;
        const rim1 = new THREE.Mesh(new THREE.TorusGeometry(wheelR, 0.028, 10, 40), glowMat);
        rim1.position.z = 0.09;
        const rim2 = rim1.clone();
        rim2.position.z = -0.09;
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.26, 12), glowMat);
        hub.rotation.x = Math.PI / 2;
        rotor.add(rim1, rim2, hub);
        const gondolaMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', emissive: accent, emissiveIntensity: 0.85, roughness: 0.2 });
        const spokes = 16;
        for (let i = 0; i < spokes; i++) {
          const ang = (i / spokes) * Math.PI * 2;
          const spk = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, wheelR * 2, 5), frameMat);
          spk.rotation.z = ang;
          if (i < spokes / 2) rotor.add(spk);
          const pod = new THREE.Mesh(new THREE.SphereGeometry(0.068, 8, 8), gondolaMat);
          pod.position.set(Math.cos(ang) * wheelR, Math.sin(ang) * wheelR, 0);
          rotor.add(pod);
        }
        node.add(rotor);
        node.position.set(wx, wy, wz);
        evolutionGroup.add(node);
        registerPopIn(node, scale);
        dynamicVehicles.push({ kind: 'ferris-wheel', rotor, speed: 0.34 });
      } else if (sp.kind === 'blimp') {
        node = new THREE.Group();
        const hull = new THREE.Mesh(
          new THREE.SphereGeometry(0.28, 18, 14),
          new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.32, metalness: 0.55 })
        );
        hull.scale.set(2.35, 0.92, 0.92);
        const neonBand = new THREE.Mesh(
          new THREE.CylinderGeometry(0.265, 0.265, 0.44, 18, 1, true),
          new THREE.MeshBasicMaterial({ color: accent, side: THREE.DoubleSide })
        );
        neonBand.rotation.z = Math.PI / 2;
        const gondola = new THREE.Mesh(
          new THREE.BoxGeometry(0.28, 0.09, 0.11),
          new THREE.MeshBasicMaterial({ color: '#ffe5a8' })
        );
        gondola.position.y = -0.27;
        for (const fAng of [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2]) {
          const fin = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.02), nycSteelCrown);
          fin.position.set(-0.56, Math.sin(fAng) * 0.16, Math.cos(fAng) * 0.16);
          fin.rotation.x = fAng;
          node.add(fin);
        }
        node.add(hull, neonBand, gondola);
        const alt = (4.9 + (dynamicVehicles.length % 3) * 0.65) * airAltScale;
        node.position.set(wx, alt, wz);
        evolutionGroup.add(node);
        registerPopIn(node, scale);
        dynamicVehicles.push({
          kind: 'blimp',
          mesh: node,
          cx: wx * 0.35,
          cz: wz * 0.35,
          rx: 4.6 + (dynamicVehicles.length % 3) * 0.85,
          rz: 4.2 + (dynamicVehicles.length % 2) * 1.1,
          alt,
          speed: 0.11 + (dynamicVehicles.length % 3) * 0.025,
          phase: evolutionCount * 1.3 + idx
        });
      } else if (sp.kind === 'chopper') {
        node = new THREE.Group();
        const cPaint = new THREE.MeshStandardMaterial({ color: sp.color || '#1e293b', roughness: 0.18, metalness: 0.86 });
        const cBody = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), cPaint);
        cBody.scale.set(1.6, 0.74, 0.72);
        const cTail = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.052, 0.52, 8), cPaint);
        cTail.rotation.z = Math.PI / 2;
        cTail.position.set(-0.42, 0.04, 0);
        const cRotor = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.012, 0.038), nycSteelCrown);
        cRotor.position.y = 0.165;
        const cStrobe = new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 6), nycBeaconRed);
        cStrobe.position.set(-0.68, 0.09, 0);
        node.add(cBody, cTail, cRotor, cStrobe);
        const alt = (3.7 + (dynamicVehicles.length % 4) * 0.48) * airAltScale;
        node.position.set(wx, alt, wz);
        evolutionGroup.add(node);
        registerPopIn(node, scale);
        dynamicVehicles.push({
          kind: 'chopper',
          mesh: node,
          rotor: cRotor,
          cx: wx * 0.4,
          cz: wz * 0.4,
          rx: 3.1 + (dynamicVehicles.length % 3) * 0.7,
          rz: 3.6 + (dynamicVehicles.length % 2) * 0.9,
          alt,
          speed: -0.26 - (dynamicVehicles.length % 3) * 0.04,
          phase: evolutionCount * 1.9 + idx
        });
      } else if (sp.kind === 'yacht') {
        node = new THREE.Group();
        const yWhite = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.25, metalness: 0.18 });
        const yHull = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.065, 0.16), yWhite);
        yHull.position.y = 0.035;
        const yCab = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 0.13), yWhite);
        yCab.position.set(-0.02, 0.1, 0);
        const yWin = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.036, 0.14), new THREE.MeshBasicMaterial({ color: '#ffe3a3' }));
        yWin.position.set(-0.01, 0.105, 0);
        const yLed = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.016, 0.168), new THREE.MeshBasicMaterial({ color: accent }));
        yLed.position.y = 0.062;
        node.add(yHull, yCab, yWin, yLed);
        const riverX = currentMapId === 'nyc' ? ((dynamicVehicles.length % 2 === 0 ? -0.22 : 0.24)) : wx;
        node.position.set(riverX, 0.01, wz);
        evolutionGroup.add(node);
        registerPopIn(node, scale);
        dynamicVehicles.push({
          kind: 'yacht',
          mesh: node,
          x: currentMapId === 'nyc' ? riverX : currentMapId === 'pune' ? wx : Math.max(5.8, wx),
          zBase: wz,
          zSpan: currentMapId === 'nyc' ? 5.6 : currentMapId === 'pune' ? 0.5 : 2.6,
          speed: 0.18 + (dynamicVehicles.length % 3) * 0.04,
          phase: evolutionCount * 1.1 + idx
        });
      } else if (sp.kind === 'neon-arch') {
        node = new THREE.Group();
        const neonA = new THREE.MeshBasicMaterial({ color: sp.color || '#ec4899' });
        const neonB = new THREE.MeshBasicMaterial({ color: '#22e3b8' });
        for (const ox of [-0.55, 0.55]) {
          const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.86, 0.08), nycSteelFin);
          pillar.position.set(ox, 0.43, 0);
          const strip = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.78, 0.025), neonB);
          strip.position.set(ox, 0.43, 0);
          node.add(pillar, strip);
        }
        const arch = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.036, 10, 28, Math.PI), neonA);
        arch.position.y = 0.82;
        const holo = new THREE.Mesh(
          new THREE.PlaneGeometry(0.76, 0.24),
          new THREE.MeshBasicMaterial({ color: sp.color || '#ec4899', transparent: true, opacity: 0.48, side: THREE.DoubleSide, depthWrite: false })
        );
        holo.position.y = 1.06;
        node.add(arch, holo);
        node.position.set(wx, wy, wz);
        evolutionGroup.add(node);
        registerPopIn(node, scale);
      }

      if (node) {
        if (sp.label) {
          node.userData.label = String(sp.label);
          const gPt = worldToGrid(wx, wz);
          spawnPopText(gPt.gx, gPt.gy, `+ ${sp.label}`, 'mint');
        }
        spawnedCount++;
        evolutionCount++;
      }
    }

    if (mutation.atmosphere || mutation.rain != null) {
      if (spawnedCount === 0) evolutionCount++;
    }

    return {
      ok: true,
      evolutionCount,
      spawnedCount,
      atmosphere: activeAtmosphereName,
      rain: rainIntensity
    };
  }

  function startGatewayTour(connectorId, { instantProgress = null } = {}) {
    if (currentMapId !== 'pune' || !puneScene?.planGatewayTour) {
      return { ok: false, reason: 'not-pune' };
    }
    if (interiors.isActive()) interiors.exit();
    oddities.clearSelection();
    // Cleanly exit People mode, update #btn-people / people-ui, and close any open Talk panel before resetting orbit limits.
    puneScene.exitPeopleMode?.();
    let targetId = connectorId;
    if (targetId) {
      const idx = CONTRAST_CONNECTORS.findIndex(c => c.id === targetId);
      if (idx >= 0) gatewayCycleIdx = (idx + 1) % CONTRAST_CONNECTORS.length;
    } else {
      targetId = CONTRAST_CONNECTORS[gatewayCycleIdx % CONTRAST_CONNECTORS.length].id;
      gatewayCycleIdx = (gatewayCycleIdx + 1) % CONTRAST_CONNECTORS.length;
    }
    const tour = puneScene.planGatewayTour(targetId);
    streetMode = false;
    restoreOrbitLimits = false;
    controls.minDistance = 2.1;
    camera.near = 0.15;
    camera.updateProjectionMatrix();
    camTransitioning = false;

    if (typeof instantProgress === 'number' && Number.isFinite(instantProgress)) {
      const sample = sampleGatewayFlyover(tour, instantProgress);
      camera.position.set(sample.position[0], sample.position[1], sample.position[2]);
      controls.target.set(sample.target[0], sample.target[1], sample.target[2]);
      controls.update();
      stopGatewayTour();
      manualView = true;
      scaleLod.update(camera.position.distanceTo(controls.target), performance.now(), true);
      return { ok: true, id: tour.connectorId, name: tour.name, shortName: tour.shortName, phase: sample.phase, progress: sample.progress, instant: true, reducedMotion };
    }

    if (reducedMotion) {
      const rm = tour.reducedMotionView;
      camera.position.set(rm.position[0], rm.position[1], rm.position[2]);
      controls.target.set(rm.target[0], rm.target[1], rm.target[2]);
      controls.update();
      stopGatewayTour();
      manualView = true;
      scaleLod.update(camera.position.distanceTo(controls.target), performance.now(), true);
      return { ok: true, id: tour.connectorId, name: tour.name, shortName: tour.shortName, phase: 'gateway', progress: 1, reducedMotion: true };
    }

    manualView = false;
    gatewayTour = {
      tour,
      elapsedSec: 0,
      durationSec: tour.durationSec,
      phase: 'urban',
      startPos: camera.position.clone(),
      startTarget: controls.target.clone()
    };
    return { ok: true, id: tour.connectorId, name: tour.name, shortName: tour.shortName, durationSec: tour.durationSec, reducedMotion: false };
  }

  function buildMapGeometry(mapId) {
    const cancelledGatewayTour = Boolean(gatewayTour);
    stopGatewayTour();
    if (interiors.isActive()) interiors.exit();
    const wasOutsideCore = Math.abs(controls.target.x) > WORLD_SPAN / 2 || Math.abs(controls.target.z) > WORLD_SPAN / 2;
    // Pune's disposer walks mapGroup for texture maps, so it must run before disposeGroup() clears the group's children.
    puneScene?.dispose();
    puneScene = null;
    sfLocals?.dispose();
    sfLocals = null;
    sfLandmarks?.dispose();
    sfLandmarks = null;
    sfStorefronts?.disposeTextures();
    sfStorefronts = null;
    disposeGroup(mapGroup);
    puneHeightAt = null;
    restoreOrbitLimits = false;
    streetMode = false;
    controls.minDistance = 2.1;
    camera.near = 0.15;
    camera.updateProjectionMatrix();
    currentMapId = mapId;
    if (cancelledGatewayTour || (wasOutsideCore && mapId !== 'pune')) {
      applyCameraPreset(cameraPreset, true);
    }
    resetEvolution();
    ferryBoat = null;
    cargoShip = null;
    cableCar = null;
    lighthouseBeam = null;
    helicopter = null;
    nycFerry = null;
    nycSubwayTrain = null;
    subwayRoute = null;
    twilightClouds = null;
    sailboats.length = 0;
    nycBoats.length = 0;
    steamPuffs.length = 0;
    faaBeacons.length = 0;
    scaleLod.setMap(mapId, controls.getDistance(), performance.now());
    const map = MAPS[mapId] || MAPS.sf;
    const isNyc = mapId === 'nyc';
    const isPune = mapId === 'pune' && Boolean(punePrepared && puneBuild);

    // Continuous 96x96 Sculpted Terrain Mesh (Real SF Peninsula Coastline & Sleek Wet-Twilight NYC Asphalt!)
    if (!isPune) {
    const tGeo = new THREE.PlaneGeometry(WORLD_SPAN, WORLD_SPAN, 96, 96);
    tGeo.rotateX(-Math.PI / 2);
    const tPos = tGeo.attributes.position;
    for (let i = 0; i < tPos.count; i++) {
      const wx = tPos.getX(i);
      const wz = tPos.getZ(i);
      tPos.setY(i, getTerrainHeight(mapId, wx, wz));
    }
    tGeo.computeVertexNormals();
    const sfGroundTex = isNyc ? null : surfaceDetail.configureTexture(createSfGroundMapTexture(mapId), { srgb: true, clamp: true });
    if (sfGroundTex) sfGroundTex.userData = { ...(sfGroundTex.userData || {}), mapOwned: true };
    const terrainMat = isNyc
      ? surfaceDetail.enhanceGroundMaterial(
          new THREE.MeshStandardMaterial({
            color: '#28303e',
            map: asphaltDiff,
            normalMap: asphaltNor,
            normalScale: new THREE.Vector2(0.55, 0.55),
            roughnessMap: asphaltRough,
            roughness: 0.34,
            metalness: 0.18,
            envMapIntensity: 1.4
          }),
          { baseScale: 1.0, grassStrength: 0.8, grainStrength: 0.16, slopeRelief: 0.3, bumpStrength: 0.25 }
        )
      : surfaceDetail.enhanceGroundMaterial(
          new THREE.MeshStandardMaterial({
            map: sfGroundTex,
            normalMap: asphaltNor,
            normalScale: new THREE.Vector2(0.32, 0.32),
            roughness: 0.86,
            metalness: 0.05
          }),
          { baseScale: 1.05, grassStrength: 1.05, grainStrength: 0.2, slopeRelief: 0.65, bumpStrength: 0.4 }
        );
    activeTerrainMat = terrainMat;
    const terrain = new THREE.Mesh(tGeo, terrainMat);
    terrain.receiveShadow = true;
    terrain.castShadow = false;
    mapGroup.add(terrain);
    }

    if (isPune) {
      activeTerrainMat = null;
      setRain(0);
      populateRealTreesAndLamps('pune');
      puneHeightAt = punePrepared.field.heightAt;
      puneScene = puneBuild.buildPuneScene({
        prepared: punePrepared,
        group: mapGroup,
        anisotropy: Math.min(surfaceDetail.budget.anisotropy, deviceProfile.maxAnisotropy),
        surfaceDetail,
        camera,
        dom: renderer.domElement,
        focusCamera: focusPerson,
        streetLevel: setStreetLevel,
        asphaltNor,
        deviceProfile
      });
      for (const [pid, pos] of pendingRemotePositions) {
        puneScene.reportRemotePlayerPosition?.(pid, pos);
      }
      pendingRemotePositions.clear();
      if (lastRemotePlayers.players.length || lastRemotePlayers.roomId !== null) {
        puneScene.setRemotePlayers?.(lastRemotePlayers.players, lastRemotePlayers.selfId, { roomId: lastRemotePlayers.roomId });
      }
    } else if (mapId === 'sf') {
      setRain(0);
      addSanFranciscoArchitecture(mapGroup);
      sfStorefronts = addSfStorefronts(mapGroup, (x, z) => getTerrainHeight('sf', x, z));
      sfLandmarks = addSfLandmarks(mapGroup, (x, z) => getTerrainHeight('sf', x, z), {
        phone: deviceProfile.tier !== 'desktop-max'
      });
      populateRealTreesAndLamps('sf');
      if (getSfStory && onSfTarget) {
        sfLocals = createSfLocals({
          parent: mapGroup, overlay: overlayLayer, camera,
          heightAt: (x, z) => getTerrainHeight('sf', x, z), onActivate: onSfTarget
        });
      }
    } else if (isNyc) {
      setRain(0.45);
      populateRealTreesAndLamps('nyc');
      addSuccessionManhattan(mapGroup);
    } else {
      setRain(0);
      populateRealTreesAndLamps('stadium');
      const bowl = new THREE.Mesh(
        new THREE.TorusGeometry(1.6, 0.36, 18, 56),
        new THREE.MeshStandardMaterial({ color: '#f7c948', roughness: 0.3, metalness: 0.35 })
      );
      bowl.rotation.x = Math.PI / 2;
      bowl.position.set(0, 0.85, 0);
      bowl.castShadow = true;
      mapGroup.add(bowl);
    }

    oddities.setMap(mapId);

    for (const el of landmarkEls) el.remove();
    landmarkEls.length = 0;
    if (isPune && puneScene) {
      for (const l of puneScene.labels) {
        const isWadaPortal = l.id === 'shaniwar-wada';
        const isGateway = l.kind === 'gateway' && Boolean(l.connectorId);
        const el = document.createElement(isWadaPortal || isGateway ? 'button' : 'div');
        if (isWadaPortal || isGateway) el.type = 'button';
        el.className = `map-landmark pune-label${isWadaPortal ? ' is-portal' : isGateway ? ' is-gateway' : ''}`;
        el.textContent = isWadaPortal ? '🏰 Shaniwar Wada · Enter' : l.name;
        el.dataset.wx = String(l.x);
        el.dataset.wy = String(l.y);
        el.dataset.wz = String(l.z);
        el.dataset.tier = String(l.tier);
        el.dataset.w = String(Math.round(el.textContent.length * 6.8 + 24));
        if (l.blurb) {
          el.title = isWadaPortal
            ? `${l.blurb} Click to explore the Peshwai & Maratha history interior.`
            : isGateway
              ? `${l.blurb} Click to fly this Sahyadri Gateway.`
              : l.blurb;
        }
        if (isWadaPortal) {
          el.addEventListener('pointerdown', e => e.stopPropagation());
          el.addEventListener('click', e => { e.stopPropagation(); interiors.enter('shaniwar-wada'); });
        } else if (isGateway) {
          el.addEventListener('pointerdown', e => e.stopPropagation());
          el.addEventListener('click', e => { e.stopPropagation(); startGatewayTour(l.connectorId); });
        }
        overlayLayer.appendChild(el);
        landmarkEls.push(el);
      }
      return;
    }
    const labels = mapId === 'sf'
      ? [...map.zones, { label: 'Golden Gate Bridge', x: 185, y: 12, portal: 'golden-gate-bridge' }, { label: 'Alcatraz', x: 640, y: 10 }, { label: 'Transamerica', x: 700, y: 225 },
        { label: 'Sutro Baths', x: 58, y: 384 }, { label: "Billionaires' Row", x: 307, y: 318 }]
      : isNyc
        ? [
            { label: 'One WTC', x: 235, y: 815 },
            { label: 'Empire State', x: 255, y: 435 },
            { label: 'Chrysler Bldg', x: 345, y: 385 },
            { label: 'Central Park', x: 245, y: 165 },
            { label: 'Brooklyn Br.', x: 512, y: 790 },
            { label: 'DUMBO', x: 780, y: 750 }
          ]
        : map.zones;
    for (const z of labels) {
      const isPortal = Boolean(z.portal);
      const el = document.createElement(isPortal ? 'button' : 'div');
      if (isPortal) el.type = 'button';
      el.className = `map-landmark${isPortal ? ' is-portal' : ''}`;
      el.textContent = isPortal ? `🌉 ${z.label} · Enter` : z.label;
      el.dataset.gx = String(z.x);
      el.dataset.gy = String(z.y);
      if (isPortal) {
        el.title = 'Click to swoop inside the 1937 Golden Gate Bridge Art Deco tower & cable observatory';
        el.addEventListener('pointerdown', e => e.stopPropagation());
        el.addEventListener('click', e => { e.stopPropagation(); interiors.enter(z.portal); });
      }
      overlayLayer.appendChild(el);
      landmarkEls.push(el);
    }
  }

  function rebuildQuadtreeVisuals(state) {
    const leaves = getLeafList(state.nodes);
    const sig = leaves.map(l => `${l.id}:${l.status}:${l.driverIds.length}`).join('|');
    if (sig === lastGridSignature) return;
    lastGridSignature = sig;

    disposeGroup(gridGroup);

    const normalPts = [];
    const overloadPts = [];
    const spilloverPts = [];

    for (const leaf of leaves) {
      const x0 = (leaf.x / GRID_SIZE - 0.5) * WORLD_SPAN;
      const z0 = (leaf.y / GRID_SIZE - 0.5) * WORLD_SPAN;
      const x1 = ((leaf.x + leaf.size) / GRID_SIZE - 0.5) * WORLD_SPAN;
      const z1 = ((leaf.y + leaf.size) / GRID_SIZE - 0.5) * WORLD_SPAN;
      const y = state.mapId === 'nyc' ? 0.25 : 1.65; // On NYC, hug street level so Manhattan's skyline rises cleanly unbroken!

      const targetArr = leaf.status === 'overloaded'
        ? overloadPts
        : leaf.status === 'empty_spillover'
          ? spilloverPts
          : normalPts;

      targetArr.push(
        x0, y, z0, x1, y, z0,
        x1, y, z0, x1, y, z1,
        x1, y, z1, x0, y, z1,
        x0, y, z1, x0, y, z0
      );

      if (leaf.status === 'overloaded' || leaf.status === 'empty_spillover') {
        const w = x1 - x0;
        const h = z1 - z0;
        const plane = new THREE.Mesh(
          new THREE.PlaneGeometry(w * 0.97, h * 0.97),
          new THREE.MeshBasicMaterial({
            color: leaf.status === 'overloaded' ? '#ff5c72' : '#60a5fa',
            transparent: true,
            opacity: 0.11,
            depthWrite: false
          })
        );
        plane.rotation.x = -Math.PI / 2;
        plane.position.set((x0 + x1) / 2, y - 0.01, (z0 + z1) / 2);
        gridGroup.add(plane);
      }
    }

    function addLines(pts, color, opacity) {
      if (!pts.length) return;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity });
      gridGroup.add(new THREE.LineSegments(geo, mat));
    }

    addLines(normalPts, '#53f3c4', 0.65);
    addLines(overloadPts, '#ff5c72', 0.96);
    addLines(spilloverPts, '#60a5fa', 0.92);
  }

  function updateBracket(ringMesh, state, leafId) {
    if (!leafId || !state.nodes[leafId] || !state.nodes[leafId].isLeaf) {
      ringMesh.visible = false;
      return;
    }
    const leaf = state.nodes[leafId];
    const w = (leaf.size / GRID_SIZE) * WORLD_SPAN;
    const cx = ((leaf.x + leaf.size / 2) / GRID_SIZE - 0.5) * WORLD_SPAN;
    const cz = ((leaf.y + leaf.size / 2) / GRID_SIZE - 0.5) * WORLD_SPAN;
    ringMesh.visible = true;
    ringMesh.position.set(cx, 1.68, cz);
    ringMesh.scale.set(w * 0.98, 1, w * 0.98);
  }

  function projectToScreen(vec3) {
    const v = vec3.clone().project(camera);
    const rect = renderer.domElement.getBoundingClientRect();
    return {
      x: (v.x * 0.5 + 0.5) * rect.width,
      y: (-v.y * 0.5 + 0.5) * rect.height,
      visible: v.z < 1
    };
  }

  const PUNE_TIER_RANK = { 1: 0, 2: 1, 3: 2, far: 3 };
  function puneTierVisible(tier, dist, inFrontier = false) {
    if (tier === 1 || tier === '1') return true;
    if (tier === 2 || tier === '2') return dist < 21;
    if (tier === 3 || tier === '3') return dist < 9;
    return dist > 9 || inFrontier; // 'far' frontier & gateway labels stay visible when zoomed out or exploring the Sahyadri
  }

  // Tiered + greedy-declutter label placement so the map stays calm: higher tiers claim screen space first.
  function syncPuneLabels() {
    const dist = controls.getDistance();
    const inFrontier = Boolean(gatewayTour) || Math.abs(controls.target.x) > WORLD_SPAN * 0.48 || Math.abs(controls.target.z) > WORLD_SPAN * 0.48;
    const rect = renderer.domElement.getBoundingClientRect();
    const placed = [];
    const ordered = [...landmarkEls].sort((a, b) => (PUNE_TIER_RANK[a.dataset.tier] ?? 4) - (PUNE_TIER_RANK[b.dataset.tier] ?? 4));
    for (const el of ordered) {
      let show = puneTierVisible(el.dataset.tier, dist, inFrontier);
      let scr = null;
      if (show) {
        scr = projectToScreen(new THREE.Vector3(Number(el.dataset.wx), Number(el.dataset.wy), Number(el.dataset.wz)));
        const w = Number(el.dataset.w) || 90, h = 22;
        show = scr.visible && scr.x > -w && scr.y > -h && scr.x < rect.width + w && scr.y < rect.height + h;
        if (show) {
          const box = { x0: scr.x - w / 2, x1: scr.x + w / 2, y0: scr.y - h / 2, y1: scr.y + h / 2 };
          show = !placed.some(p => box.x0 < p.x1 && box.x1 > p.x0 && box.y0 < p.y1 && box.y1 > p.y0);
          if (show) placed.push(box);
        }
      }
      el.style.display = show ? '' : 'none';
      if (show) el.style.transform = `translate(${scr.x.toFixed(1)}px, ${scr.y.toFixed(1)}px) translate(-50%, -50%)`;
    }
  }

  function syncOverlayPills(state) {
    const street = controls.getDistance() < 6;
    if (state.mapId === 'pune') syncPuneLabels();
    else for (const el of landmarkEls) {
      const gx = Number(el.dataset.gx);
      const gy = Number(el.dataset.gy);
      const pt = gy < 20
        ? new THREE.Vector3((gx / GRID_SIZE - 0.5) * WORLD_SPAN, 1.3, -8.2)
        : gridToWorld(gx, gy, state.mapId, 0.9);
      const scr = projectToScreen(pt);
      const keepVisible = el.classList.contains('is-portal') || !street;
      el.style.display = scr.visible && keepVisible ? '' : 'none';
      el.style.transform = `translate(${scr.x.toFixed(1)}px, ${scr.y.toFixed(1)}px) translate(-50%, -50%)`;
    }

    // Free-roam mode: ensure no legacy dispatch merge/overload pills remain on screen.
    if (mergeBtnMap.size) {
      for (const btn of mergeBtnMap.values()) btn.remove();
      mergeBtnMap.clear();
    }
    if (overloadBadges.size) {
      for (const el of overloadBadges.values()) el.remove();
      overloadBadges.clear();
    }
  }

  function spawnPopText(gx, gy, text, kind = 'mint') {
    if (!latestSimState) return;
    const el = document.createElement('div');
    el.className = `world-pop pop-${kind}`;
    el.textContent = text;
    const pt = gridToWorld(gx, gy, latestSimState.mapId, 1.55);
    const scr = projectToScreen(pt);
    el.style.left = `${scr.x.toFixed(1)}px`;
    el.style.top = `${scr.y.toFixed(1)}px`;
    overlayLayer.appendChild(el);
    popQueue.push({ el, expiresAt: performance.now() + 1050 });
  }

  function resize() {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    const resolution = surfaceDetail.syncViewport({
      composer,
      bloomPass,
      camera,
      width: w,
      height: h,
      dpr: Math.min(window.devicePixelRatio || 1, deviceProfile.dprCap)
    });
    bloomPass.setSize(
      Math.max(1, Math.round(resolution.backingWidth * deviceProfile.bloomScale)),
      Math.max(1, Math.round(resolution.backingHeight * deviceProfile.bloomScale))
    );
  }

  function hitTestGrid(clientX, clientY) {
    const rect = renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    raycaster.setFromCamera(ndc, camera);
    const hit = new THREE.Vector3();
    if (!raycaster.ray.intersectPlane(pickPlane, hit)) return null;
    if (Math.abs(hit.x) > WORLD_SPAN / 2 || Math.abs(hit.z) > WORLD_SPAN / 2) return null;
    return worldToGrid(hit.x, hit.z);
  }

  // Free-roam pointer interaction: short taps (<=8px movement) inspect live oddities, people/cats directly, or landmark portals; drags orbit/pan freely.
  const touches = new Set();
  let tap = null;
  renderer.domElement.addEventListener('pointermove', e => {
    if (tap && tap.id === e.pointerId && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 8) tap = null;
    if (e.pointerType === 'touch' || interiors.isActive() || puneScene?.people?.peopleMode) return;
    const hit = oddities.pick(e.clientX, e.clientY) || hitTestPortal(e.clientX, e.clientY) || puneScene?.people?.pick(e.clientX, e.clientY);
    renderer.domElement.style.cursor = hit ? 'pointer' : '';
  });

  function handleWorldTap(e) {
    if (!latestSimState || interiors.isActive()) return;
    if (puneScene?.people?.peopleMode) return; // People mode has its own selection handler
    const oddHit = oddities.pick(e.clientX, e.clientY);
    if (oddHit) {
      oddities.triggerOddity(oddHit.id);
      return;
    }
    if (puneScene?.people) {
      const personHit = puneScene.people.pick(e.clientX, e.clientY);
      if (personHit) {
        puneScene.people.select(personHit);
        return;
      }
    }
    const portalId = hitTestPortal(e.clientX, e.clientY);
    if (portalId) {
      interiors.enter(portalId);
    }
  }

  renderer.domElement.addEventListener('pointerdown', e => {
    if (interiors.isActive()) return;
    if (e.pointerType === 'touch') {
      touches.add(e.pointerId);
      tap = touches.size === 1 && e.isPrimary ? { x: e.clientX, y: e.clientY, id: e.pointerId } : null;
      return;
    }
    if (e.button === 0) tap = { x: e.clientX, y: e.clientY, id: e.pointerId };
  });
  function finishPointer(e) {
    if (e.pointerType === 'touch') touches.delete(e.pointerId);
    if (e.type === 'pointerup' && tap?.id === e.pointerId &&
        Math.hypot(e.clientX - tap.x, e.clientY - tap.y) <= 8) {
      handleWorldTap(e);
    }
    if (tap?.id === e.pointerId || e.type !== 'pointerup') tap = null;
  }
  renderer.domElement.addEventListener('pointerup', finishPointer);
  renderer.domElement.addEventListener('pointercancel', finishPointer);
  renderer.domElement.addEventListener('lostpointercapture', finishPointer);

  renderer.domElement.addEventListener('contextmenu', e => e.preventDefault());
  window.addEventListener('resize', resize);
  const resizeObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(() => resize()) : null;
  resizeObserver?.observe(container);
  resize();

  const dummy = new THREE.Object3D();
  const colorTmp = new THREE.Color();
  const tmpPos = new THREE.Vector3();
  let lastRenderSec = null;

  function gridToWorldInto(gx, gy, mapId, yOffset, out) {
    const wx = (gx / GRID_SIZE - 0.5) * WORLD_SPAN;
    const wz = (gy / GRID_SIZE - 0.5) * WORLD_SPAN;
    out.set(wx, getTerrainHeight(mapId, wx, wz) + yOffset, wz);
    return out;
  }

  function render(state, timeSec, trip = null, showTransit = false) {
    const frameDt = lastRenderSec == null ? 0.016 : Math.min(0.1, Math.max(0, timeSec - lastRenderSec));
    lastRenderSec = timeSec;
    latestSimState = state;
    if (state.mapId !== currentMapId && (state.mapId !== 'pune' || punePrepared)) {
      buildMapGeometry(state.mapId);
      lastGridSignature = '';
    }
    if (interiors.isActive()) {
      interiors.update(frameDt, timeSec, reducedMotion);
      controls.update();
      renderer.info.reset();
      composer.render();
      return;
    }

    // Smooth Pune Sahyadri Gateway Flyover across a Contrast Connector (cancelled immediately on user drag/preset)
    if (gatewayTour && state.mapId === 'pune') {
      if (reducedMotion) {
        const rm = gatewayTour.tour.reducedMotionView;
        camera.position.set(rm.position[0], rm.position[1], rm.position[2]);
        controls.target.set(rm.target[0], rm.target[1], rm.target[2]);
        stopGatewayTour();
        manualView = true;
      } else {
        gatewayTour.elapsedSec += frameDt;
        const p = Math.min(1, gatewayTour.elapsedSec / gatewayTour.durationSec);
        const sample = sampleGatewayFlyover(gatewayTour.tour, p);
        gatewayTour.phase = sample.phase;
        const blended = blendGatewayIntroPose(
          [gatewayTour.startPos.x, gatewayTour.startPos.y, gatewayTour.startPos.z],
          [gatewayTour.startTarget.x, gatewayTour.startTarget.y, gatewayTour.startTarget.z],
          sample.position,
          sample.target,
          gatewayTour.elapsedSec,
          gatewayTour.tour.heightAt
        );
        camera.position.set(blended.position[0], blended.position[1], blended.position[2]);
        controls.target.set(blended.target[0], blended.target[1], blended.target[2]);
        if (p >= 1) {
          stopGatewayTour();
          manualView = true;
        }
      }
      camTransitioning = false;
    } else if (cameraPreset === 'flyover' && !manualView && !restoreOrbitLimits && !reducedMotion) {
      // Smooth Succession Helicopter Orbit Flyover when cameraPreset === 'flyover'
      const ang = timeSec * 0.14;
      camera.position.set(Math.cos(ang) * 11.2, 4.4 + Math.sin(timeSec * 0.25) * 0.6, Math.sin(ang) * 11.2);
      controls.target.set(state.mapId === 'nyc' ? -2.0 : 0.2, 1.5, state.mapId === 'nyc' ? 0.6 : -0.2);
      camTransitioning = false;
    } else if (camTransitioning) {
      camera.position.lerp(camPosGoal, 0.08);
      controls.target.lerp(camTargetGoal, 0.08);
      if (camera.position.distanceTo(camPosGoal) < Math.min(0.08, camPosGoal.distanceTo(camTargetGoal) * 0.05)) {
        camTransitioning = false;
        if (restoreOrbitLimits) { restoreOrbitLimits = false; controls.minDistance = 2.1; camera.near = 0.15; camera.updateProjectionMatrix(); }
      }
    }
    controls.update();
    skyDome.position.set(camera.position.x, 0, camera.position.z);
    const camDist = camera.position.distanceTo(controls.target);
    surfaceDetail.update(camDist);
    const frameNowMs = performance.now();
    scaleLod.update(camDist, frameNowMs);
    const cityProfile = scaleLod.getCityProfile();
    if (puneScene && state.mapId === 'pune') {
      puneScene.animate(timeSec, controls.target, camDist, reducedMotion, {
        zenith: skyMat.uniforms.uZenith.value,
        midSky: skyMat.uniforms.uMidSky.value,
        horizon: skyMat.uniforms.uHorizon.value,
        sunDir: waterMat.uniforms.uSunDir.value,
        sunColor: sun.color,
        fogColor: scene.fog.color,
        fogDensity: scene.fog.density
      });
    }
    oddities.update(frameDt, timeSec, controls.target, camDist, reducedMotion);
    if (controls.minDistance < 2.1) {
      // Street-level mode: the near plane follows the camera distance so a far view keeps its depth precision.
      const near = THREE.MathUtils.clamp(camera.position.distanceTo(controls.target) * 0.05, 0.004, 0.15);
      if (Math.abs(near - camera.near) > near * 0.25) { camera.near = near; camera.updateProjectionMatrix(); }
    }
    if (manualView) {
      const minX = state.mapId === 'pune' ? puneFrontierBounds.minX : -WORLD_SPAN / 2;
      const maxX = state.mapId === 'pune' ? puneFrontierBounds.maxX : WORLD_SPAN / 2;
      const minZ = state.mapId === 'pune' ? puneFrontierBounds.minZ : -WORLD_SPAN / 2;
      const maxZ = state.mapId === 'pune' ? puneFrontierBounds.maxZ : WORLD_SPAN / 2;
      const bx = THREE.MathUtils.clamp(controls.target.x, minX, maxX);
      const bz = THREE.MathUtils.clamp(controls.target.z, minZ, maxZ);
      camera.position.x += bx - controls.target.x;
      camera.position.z += bz - controls.target.z;
      controls.target.x = bx;
      controls.target.z = bz;
    }
    if (subwayRoute) {
      subwayRoute.visible = showTransit || !!trip;
      const marker = subwayRoute.getObjectByName('rider');
      marker.visible = !!trip;
      if (trip) {
        const index = THREE.MathUtils.lerp(trip.from, trip.to, trip.progress);
        subwayRoute.userData.line.getPoint(index / (SUBWAY_STATIONS.length - 1), marker.position);
      }
    }

    // Smooth real-time Atmosphere & Wetness transition driven by applyCityMutation()
    const lerpAmt = reducedMotion ? 1.0 : 0.06;
    if (atmosphereTarget) {
      skyMat.uniforms.uZenith.value.lerp(atmosphereTarget.zenith, lerpAmt);
      skyMat.uniforms.uMidSky.value.lerp(atmosphereTarget.midSky, lerpAmt);
      skyMat.uniforms.uHorizon.value.lerp(atmosphereTarget.horizon, lerpAmt);
      scene.fog.color.lerp(atmosphereTarget.fogColor, lerpAmt);
      scene.fog.density += (atmosphereTarget.fogDensity - scene.fog.density) * lerpAmt;
      sun.color.lerp(atmosphereTarget.sunColor, lerpAmt);
      sun.intensity += (atmosphereTarget.sunIntensity - sun.intensity) * lerpAmt;
      hemi.color.lerp(atmosphereTarget.hemiSky, lerpAmt);
      hemi.groundColor.lerp(atmosphereTarget.hemiGround, lerpAmt);
      hemi.intensity += (atmosphereTarget.hemiIntensity - hemi.intensity) * lerpAmt;
      bloomPass.strength += (atmosphereTarget.bloomStrength - bloomPass.strength) * lerpAmt;
      waterMat.uniforms.uDeepColor.value.lerp(atmosphereTarget.waterDeep, lerpAmt);
      waterMat.uniforms.uShallowColor.value.lerp(atmosphereTarget.waterShallow, lerpAmt);
      waterMat.uniforms.uSkyReflect.value.lerp(atmosphereTarget.waterSky, lerpAmt);
      waterMat.uniforms.uWarmHorizon.value.lerp(atmosphereTarget.waterWarm, lerpAmt);
      if (activeTerrainMat) {
        const baseRough = atmosphereOverrideActive
          ? atmosphereTarget.asphaltRoughness
          : (state.mapId === 'nyc' ? 0.34 : 0.86);
        const baseMetal = atmosphereOverrideActive
          ? atmosphereTarget.asphaltMetalness
          : (state.mapId === 'nyc' ? 0.18 : 0.05);
        const targetRough = rainIntensity > 0.02
          ? Math.min(baseRough, Math.max(0.14, 0.36 - rainIntensity * 0.22))
          : baseRough;
        const targetMetal = rainIntensity > 0.02
          ? Math.max(baseMetal, 0.16 + rainIntensity * 0.22)
          : baseMetal;
        activeTerrainMat.roughness += (targetRough - activeTerrainMat.roughness) * lerpAmt;
        activeTerrainMat.metalness += (targetMetal - activeTerrainMat.metalness) * lerpAmt;
      }
    }

    // Animate shimmering sunset Bay / East River waves
    waterMat.uniforms.uTime.value = reducedMotion ? 0 : timeSec;

    // Animate falling silver-blue rain streaks when rainIntensity > 0
    if (rainIntensity > 0.01 && !reducedMotion) {
      const activeCount = Math.round(RAIN_COUNT * rainIntensity);
      const dt = 0.016;
      for (let i = 0; i < activeCount; i++) {
        const idx = i * 6;
        const fall = rainSpeeds[i] * dt;
        rainPositions[idx + 1] -= fall;
        rainPositions[idx + 4] -= fall;
        rainPositions[idx] += 0.012;
        rainPositions[idx + 3] += 0.012;
        if (rainPositions[idx + 4] < 0.05) {
          const resetY = 10.5 + (i % 7) * 0.35;
          const baseX = ((i * 73) % 180) * 0.1 - 9.0;
          const baseZ = ((i * 131) % 180) * 0.1 - 9.0;
          rainPositions[idx] = baseX;
          rainPositions[idx + 1] = resetY;
          rainPositions[idx + 2] = baseZ;
          rainPositions[idx + 3] = baseX + 0.045;
          rainPositions[idx + 4] = resetY - 0.44;
          rainPositions[idx + 5] = baseZ + 0.025;
        }
      }
      rainGeo.attributes.position.needsUpdate = true;
    }

    // Animate Succession Helicopter rotor, tail rotor & graceful banking flight path over NYC!
    if (helicopter && !reducedMotion) {
      const hAng = timeSec * 0.22;
      helicopter.position.set(-1.5 + Math.cos(hAng) * 3.8, 4.35 + Math.sin(timeSec * 0.8) * 0.16, 1.6 + Math.sin(hAng) * 4.4);
      helicopter.rotation.y = -hAng + Math.PI / 2;
      helicopter.rotation.z = -0.18 - Math.sin(timeSec * 0.44) * 0.05;
      const rotor = helicopter.getObjectByName('mainRotor');
      if (rotor) rotor.rotation.y = timeSec * 28;
      const tailRotor = helicopter.getObjectByName('tailRotor');
      if (tailRotor) tailRotor.rotation.z = timeSec * 36;
    }

    // Animate blinking red FAA aviation beacons on Manhattan skyscrapers
    if (faaBeacons.length > 0) {
      for (const b of faaBeacons) {
        const pulse = reducedMotion ? 1.0 : Math.pow(0.5 + 0.5 * Math.sin(timeSec * 2.8 + b.phase), 3);
        b.core.scale.setScalar(0.75 + pulse * 0.55);
        b.halo.scale.setScalar(0.65 + pulse * 0.95);
        b.haloMat.opacity = 0.08 + pulse * 0.48;
      }
    }

    // Animate multi-layered drifting twilight cirrus clouds
    if (twilightClouds && !reducedMotion) {
      twilightClouds.rotation.y = timeSec * 0.008;
    }

    // Animate elastic pop-in transitions for newly spawned City Evolution objects (composable with live zoom updates)
    for (let i = popInAnims.length - 1; i >= 0; i--) {
      const anim = popInAnims[i];
      anim.elapsed += reducedMotion ? anim.duration : 0.016;
      const t = Math.min(1, anim.elapsed / anim.duration);
      // Smooth elastic back-out easing so towers/parks/Ferris wheels rise vividly into the city!
      const c1 = 1.55;
      const c3 = c1 + 1;
      const ease = 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
      const entry = anim.entry;
      if (t >= 1) {
        entry.popFactor = 1;
        entry.obj.scale.setScalar(Math.max(0.01, entry.baseScale * currentEvoZoomMult));
        popInAnims.splice(i, 1);
      } else {
        entry.popFactor = Math.max(0.01, ease);
        entry.obj.scale.setScalar(Math.max(0.01, entry.baseScale * entry.popFactor * currentEvoZoomMult));
      }
    }

    // Animate dynamic mutation vehicles (rotating Ferris wheels, sky-blimps, extra choppers, yachts)
    if (!reducedMotion && dynamicVehicles.length > 0) {
      for (const v of dynamicVehicles) {
        if (v.kind === 'ferris-wheel' && v.rotor) {
          v.rotor.rotation.z = timeSec * v.speed;
        } else if (v.kind === 'blimp' && v.mesh) {
          const ang = timeSec * v.speed + v.phase;
          const nx = v.cx + Math.cos(ang) * v.rx;
          const nz = v.cz + Math.sin(ang) * v.rz;
          const vx = -Math.sin(ang) * v.rx * v.speed;
          const vz = Math.cos(ang) * v.rz * v.speed;
          v.mesh.position.set(nx, v.alt + Math.sin(timeSec * 0.7 + v.phase) * 0.14, nz);
          v.mesh.rotation.y = Math.atan2(-vz, vx);
        } else if (v.kind === 'chopper' && v.mesh) {
          const ang = timeSec * v.speed + v.phase;
          const nx = v.cx + Math.cos(ang) * v.rx;
          const nz = v.cz + Math.sin(ang) * v.rz;
          const vx = -Math.sin(ang) * v.rx * v.speed;
          const vz = Math.cos(ang) * v.rz * v.speed;
          v.mesh.position.set(nx, v.alt + Math.sin(timeSec * 1.1 + v.phase) * 0.12, nz);
          v.mesh.rotation.y = Math.atan2(-vz, vx);
          v.mesh.rotation.z = 0.18 * Math.sign(v.speed);
          if (v.rotor) v.rotor.rotation.y = timeSec * 30;
        } else if (v.kind === 'yacht' && v.mesh) {
          const s = Math.sin(timeSec * v.speed + v.phase);
          const dir = Math.cos(timeSec * v.speed + v.phase) >= 0 ? 1 : -1;
          v.mesh.position.set(v.x + Math.sin(timeSec * 0.4 + v.phase) * 0.05, 0.01, v.zBase * 0.15 + s * v.zSpan);
          v.mesh.rotation.y = dir > 0 ? -Math.PI / 2 : Math.PI / 2;
        }
      }
    }

    // Free-roam mode: keep legacy quadtree grid & brackets hidden so the city breathes naturally.
    gridGroup.visible = false;
    raysGroup.visible = false;
    hoverRing.visible = false;
    kbRing.visible = false;

    // Animate living SF Bay vessels, Cable Car & Alcatraz Lighthouse
    if (!reducedMotion && state.mapId === 'sf') {
      if (ferryBoat) {
        ferryBoat.position.x = 7.4 + Math.sin(timeSec * 0.25) * 1.1;
        ferryBoat.position.z = -2.8 + Math.cos(timeSec * 0.25) * 0.55;
      }
      if (cargoShip) {
        cargoShip.position.x = -9 + ((timeSec * 0.28) % 20);
      }
      for (const s of sailboats) {
        s.mesh.position.x = s.baseX + Math.sin(timeSec * 0.2 + s.phase) * 0.8;
        s.mesh.position.z = s.baseZ + Math.cos(timeSec * 0.18 + s.phase) * 0.5;
      }
      if (cableCar) {
        const gy = 255 + (Math.sin(timeSec * 0.4) * 0.5 + 0.5) * 420;
        cableCar.position.copy(gridToWorld(560, gy, 'sf', 0.06));
      }
      if (lighthouseBeam) {
        lighthouseBeam.rotation.y = timeSec * 1.05;
      }
    }

    // Animate living NYC East River Staten Island Ferry, Harbor Yachts & Tugboats, Elevated MTA Subway & Rising Street Steam!
    if (!reducedMotion && state.mapId === 'nyc') {
      if (nycFerry) {
        const fPhase = timeSec * 0.12;
        const fz = Math.sin(fPhase) * 6.2;
        const fDir = Math.cos(fPhase) >= 0 ? 1 : -1;
        nycFerry.position.set(Math.sin(timeSec * 0.22) * 0.08, 0.005 + Math.sin(timeSec * 2.1) * 0.006, fz);
        nycFerry.rotation.y = fDir > 0 ? -Math.PI / 2 : Math.PI / 2;
      }
      for (const b of nycBoats) {
        if (b.kind === 'harborOrbit') {
          const ang = timeSec * b.speed + b.phase;
          const nx = b.cx + Math.cos(ang) * b.rx;
          const nz = b.cz + Math.sin(ang) * b.rz;
          const vx = -Math.sin(ang) * b.rx * b.speed;
          const vz = Math.cos(ang) * b.rz * b.speed;
          b.mesh.position.set(nx, 0.006, nz);
          b.mesh.rotation.y = Math.atan2(-vz, vx);
        } else if (b.kind === 'riverShuttle') {
          const u = Math.sin(timeSec * b.speed + b.phase);
          const dir = Math.cos(timeSec * b.speed + b.phase) >= 0 ? 1 : -1;
          const mid = (b.zMin + b.zMax) * 0.5;
          const amp = (b.zMax - b.zMin) * 0.5;
          b.mesh.position.set(b.x, 0.006, mid + u * amp);
          b.mesh.rotation.y = dir > 0 ? -Math.PI / 2 : Math.PI / 2;
        }
      }
      if (nycSubwayTrain) {
        const tx = Math.sin(timeSec * 0.52) * 1.48;
        nycSubwayTrain.position.x = tx;
        nycSubwayTrain.position.z = nycSubwayBaseZ + 0.15;
        nycSubwayTrain.rotation.y = Math.cos(timeSec * 0.52) >= 0 ? 0 : Math.PI;
      }
      for (const st of steamPuffs) {
        const age = (timeSec * st.speed + st.phase) % 1;
        st.sprite.position.set(
          st.baseX + age * 0.28 + Math.sin(timeSec * 1.4 + st.phase * 6) * 0.05,
          0.25 + age * 1.25,
          st.baseZ + age * 0.18
        );
        const s = 0.16 + age * 0.44;
        st.sprite.scale.set(s, s * 1.15, 1);
        const fadeIn = Math.min(1, age / 0.18);
        const fadeOut = 1 - Math.max(0, (age - 0.28) / 0.72);
        st.mat.opacity = 0.32 * fadeIn * fadeOut;
      }
    }

    const fogWorld = gridToWorld(state.fog.x, state.fog.y, state.mapId, 1.5);
    fogGroup.visible = state.mapId !== 'stadium' && state.mapId !== 'pune';
    fogGroup.position.set(fogWorld.x, 0, fogWorld.z);

    batchRingMesh.visible = false;

    // --- ZOOM-ADAPTIVE MULTI-LOD AMBIENT VEHICLES (ZERO-ALLOCATION UPDATE LOOP) ---
    const carScale = scaleLod.getScale('car');
    const carLod = scaleLod.getLod('car');
    const carYOffset = 0.002 + 0.012 * carScale;
    const driverCount = Math.min(state.drivers.length, MAX_DRIVERS);
    const useHighGlb = carLod === 'high' && carPool.length > 0;
    const highFlags = scaleLod.highDetailFlags;
    if (useHighGlb) {
      scaleLod.computeHighDetailCars(
        state.drivers,
        driverCount,
        controls.target.x,
        controls.target.z,
        GRID_SIZE,
        WORLD_SPAN
      );
    }

    let poolIdx = 0;
    let medCount = 0;
    let lowCount = 0;

    for (let i = 0; i < driverCount; i++) {
      const d = state.drivers[i];
      gridToWorldInto(d.x, d.y, state.mapId, carYOffset, tmpPos);
      const paintIdx = i % CAR_PAINTS.length;

      if (useHighGlb && highFlags[i] === 1 && poolIdx < carPool.length) {
        const slot = carPool[poolIdx++];
        if (slot.paintIdx !== paintIdx) {
          slot.paintIdx = paintIdx;
          const hex = CAR_PAINTS[paintIdx];
          for (let m = 0; m < slot.bodyMats.length; m++) slot.bodyMats[m].color.set(hex);
        }
        slot.wrapper.visible = true;
        slot.wrapper.position.copy(tmpPos);
        slot.wrapper.rotation.y = -d.heading;
        slot.wrapper.scale.setScalar(carScale);
        slot.ring.visible = false;
      } else if (carLod === 'low') {
        dummy.position.copy(tmpPos);
        dummy.rotation.set(0, -d.heading, 0);
        dummy.scale.setScalar(carScale);
        dummy.updateMatrix();
        fbCarMesh.setMatrixAt(lowCount, dummy.matrix);
        colorTmp.set(CAR_PAINTS[paintIdx]);
        fbCarMesh.setColorAt(lowCount, colorTmp);
        lowCount++;
      } else {
        // Tier 1 ('medium') sculpted 4-part instanced sedan (used at mid-zoom on desktop, close/mid on iOS & mobile, and non-hero Pixel cars)
        dummy.position.copy(tmpPos);
        dummy.rotation.set(0, -d.heading, 0);
        dummy.scale.setScalar(carScale);
        dummy.updateMatrix();
        medCarBodyMesh.setMatrixAt(medCount, dummy.matrix);
        medCarCabinMesh.setMatrixAt(medCount, dummy.matrix);
        medCarUnderMesh.setMatrixAt(medCount, dummy.matrix);
        medCarLightMesh.setMatrixAt(medCount, dummy.matrix);
        colorTmp.set(CAR_PAINTS[paintIdx]);
        medCarBodyMesh.setColorAt(medCount, colorTmp);
        medCount++;
      }
    }

    for (let j = poolIdx; j < carPool.length; j++) carPool[j].wrapper.visible = false;
    glbCarGroup.visible = poolIdx > 0;

    fbCarMesh.count = lowCount;
    fbCarMesh.visible = lowCount > 0;
    if (lowCount > 0) {
      fbCarMesh.instanceMatrix.needsUpdate = true;
      if (fbCarMesh.instanceColor) fbCarMesh.instanceColor.needsUpdate = true;
    }

    medCarBodyMesh.count = medCount;
    medCarCabinMesh.count = medCount;
    medCarUnderMesh.count = medCount;
    medCarLightMesh.count = medCount;
    const showMed = medCount > 0;
    medCarBodyMesh.visible = showMed;
    medCarCabinMesh.visible = showMed;
    medCarUnderMesh.visible = showMed;
    medCarLightMesh.visible = showMed;
    if (showMed) {
      medCarBodyMesh.instanceMatrix.needsUpdate = true;
      medCarCabinMesh.instanceMatrix.needsUpdate = true;
      medCarUnderMesh.instanceMatrix.needsUpdate = true;
      medCarLightMesh.instanceMatrix.needsUpdate = true;
      if (medCarBodyMesh.instanceColor) medCarBodyMesh.instanceColor.needsUpdate = true;
    }

    carRingMesh.count = 0;
    carRingMesh.visible = false;

    // --- ZOOM-ADAPTIVE SHARED SIDEWALK PEDESTRIANS (SKIPPED ON CITIES WITH NATIVE CROWD) ---
    const showSharedPeds = !cityProfile.hasNativeCrowd;
    const pedLod = scaleLod.getLod('pedestrian');
    const pedScale = scaleLod.getScale('pedestrian');
    pedBodyMesh.visible = showSharedPeds;
    pedHeadMesh.visible = showSharedPeds && pedLod !== 'low';
    if (showSharedPeds) {
      for (let i = 0; i < pedestrians.length; i++) {
        const ped = pedestrians[i];
        if (!reducedMotion) {
          ped.pos += ped.dir * ped.speed * 0.016;
          if (ped.pos > 880) ped.dir = -1;
          if (ped.pos < 120) ped.dir = 1;
        }
        const gx = ped.alongX ? ped.pos : ped.fixed;
        const gy = ped.alongX ? ped.fixed : ped.pos;
        gridToWorldInto(gx, gy, state.mapId, 0.05 * pedScale, tmpPos);
        const bob = reducedMotion ? 0 : Math.abs(Math.sin(timeSec * 6.5 + ped.phase)) * 0.014 * pedScale;
        dummy.position.set(tmpPos.x, tmpPos.y + bob, tmpPos.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(pedScale);
        dummy.updateMatrix();
        pedBodyMesh.setMatrixAt(i, dummy.matrix);
        colorTmp.set(ped.coat);
        pedBodyMesh.setColorAt(i, colorTmp);

        if (pedHeadMesh.visible) {
          dummy.position.set(tmpPos.x, tmpPos.y + 0.068 * pedScale + bob, tmpPos.z);
          dummy.updateMatrix();
          pedHeadMesh.setMatrixAt(i, dummy.matrix);
        }
      }
      pedBodyMesh.instanceMatrix.needsUpdate = true;
      if (pedHeadMesh.visible) pedHeadMesh.instanceMatrix.needsUpdate = true;
      if (pedBodyMesh.instanceColor) pedBodyMesh.instanceColor.needsUpdate = true;
    }

    // Free-roam mode: hide dispatch waiting commuter pawns, patience rings, spiderwebs, and match laser beams.
    riderBodyMesh.count = 0;
    riderHeadMesh.count = 0;
    pRingMesh.count = 0;
    beamMesh.count = 0;
    for (const pool of [coralWebPool, mintLaserPool, goldBatchPool, spilloverPool]) {
      pool.geo.setDrawRange(0, 0);
    }

    while (popQueue.length && popQueue[0].expiresAt <= frameNowMs) popQueue.shift().el.remove();

    syncOverlayPills(state);
    updateSfDrive(frameDt);
    if (sfLocals) {
      camera.updateMatrixWorld();
      sfLocals.update(getSfStory(), timeSec, frameDt, camDist, reducedMotion);
    }
    sfLandmarks?.update(reducedMotion ? 0 : timeSec);
    renderer.info.reset();
    composer.render();
  }

  return {
    render,
    resize,
    async startSfDrive(canDrive) {
      if (currentMapId !== 'sf' || interiors.isActive() || !canDrive()) return false;
      const model = carTemplate ?? await loadSfCar();
      if (currentMapId !== 'sf' || interiors.isActive() || !canDrive()) return false;
      stopSfDrive();
      if (model) ownedCar = model.clone(true);
      else {
        ownedCar = new THREE.Group();
        for (const part of [medCarBodyMesh, medCarCabinMesh, medCarUnderMesh, medCarLightMesh]) {
          ownedCar.add(new THREE.Mesh(part.geometry, part.material));
        }
      }
      scene.add(ownedCar);
      driveTime = 0;
      updateSfDrive(0);
      this.focusSfStory({ x: driveStops[0][0], z: driveStops[0][1], area: 'shop' });
      return true;
    },
    setSfDriveSpeed(speed) {
      driveSpeed = [0, .085, .17, .25].includes(speed) ? speed : 0;
    },
    stopSfDrive,
    focusSfStory({ x, z, area }, { continuous = false } = {}) {
      if (currentMapId === null && latestSimState === null) buildMapGeometry('sf');
      if (currentMapId !== 'sf' || interiors.isActive() || (continuous && reducedMotion)) return;
      const views = {
        ferry: { bearing: [-0.84, 0.54], dist: 1.10 },
        sutro: { bearing: [0.78, 0.62], dist: 1.58 },
        ridge: { bearing: [0.13, 0.99], dist: 1.58 },
        coit: { bearing: [-0.53, 0.85], dist: 1.18 },
        shop: { bearing: [0.22, 0.98], dist: .42 },
        'ferry-shop': { bearing: [0.10, -0.99], dist: .55 },
        presidio: { bearing: [0.5, 0.86], dist: 1.8 },
        peaks: { bearing: [-0.71, 0.71], dist: 2.4 },
        ride: { bearing: [-0.53, 0.85], dist: 1.65 }
      };
      controls.minDistance = area === 'shop' || area === 'ferry-shop' ? .34 : .45;
      restoreOrbitLimits = false;
      focusWorldPoint({ x, z, ...views[area], instant: reducedMotion });
    },
    // Loads (and caches) everything a map needs before the sim switches to it. Only Pune is asynchronous.
    async prepareMap(mapId, { signal, onTracker, quality } = {}) {
      if (mapId !== 'pune') return;
      if (punePrepared) return;
      puneBuild = puneBuild || await import('./pune/world.js');
      const { preparePune } = await import('./pune/prepare.js');
      const { choosePuneQuality } = await import('./pune/quality.js');
      punePrepared = await preparePune({ quality: quality || choosePuneQuality(), signal, onTracker });
    },
    isMapReady(mapId) { return mapId !== 'pune' || Boolean(punePrepared); },
    ensureMapBuilt(mapId) {
      if (mapId && mapId !== currentMapId && (mapId !== 'pune' || punePrepared)) {
        buildMapGeometry(mapId);
        lastGridSignature = '';
      }
      return currentMapId === mapId;
    },
    getPuneInfo() { return puneScene ? { quality: punePrepared?.quality, ...puneScene.stats } : null; },
    flyGateway(id, opts) { return startGatewayTour(id, opts); },
    startGatewayFlyover(id, opts) { return startGatewayTour(id, opts); },
    stopGatewayFlyover() {
      if (gatewayTour) {
        stopGatewayTour();
        manualView = true;
        camTransitioning = false;
      }
    },
    getGatewayFlyoverState() {
      return {
        active: Boolean(gatewayTour),
        connectorId: gatewayTour?.tour.connectorId || null,
        name: gatewayTour?.tour.name || null,
        phase: gatewayTour?.phase || null,
        progress: gatewayTour ? Math.min(1, gatewayTour.elapsedSec / gatewayTour.durationSec) : 0,
        connectors: CONTRAST_CONNECTORS.map(c => ({ id: c.id, name: c.name, shortName: c.shortName }))
      };
    },
    flyToLandmark(id, dist = 2.6, instant = false) {
      const l = puneScene?.labels.find(x => x.id === id);
      if (!l) return false;
      stopGatewayTour();
      const dir = camera.position.clone().sub(controls.target);
      dir.y = 0;
      if (dir.lengthSq() < 1e-6) dir.set(0.6, 0, 0.8);
      dir.normalize();
      const ground = l.y - (l.tier === 'far' ? 0.5 : 0.28);
      camTargetGoal.set(l.x, ground + 0.05, l.z);
      camPosGoal.set(l.x + dir.x * dist, ground + dist * 0.62, l.z + dir.z * dist);
      manualView = false;
      if (instant) {
        camera.position.copy(camPosGoal);
        controls.target.copy(camTargetGoal);
        controls.update();
        camTransitioning = false;
        scaleLod.update(camera.position.distanceTo(controls.target), performance.now(), true);
      } else camTransitioning = true;
      return true;
    },
    // Diagnostics: lists meshes whose position attribute contains NaN/Infinity (never expected; used by the Pune browser verifier).
    auditGeometry() {
      const bad = [];
      const translucent = [];
      let meshes = 0;
      scene.traverse(o => {
        const pos = o.geometry?.attributes?.position;
        if (!pos) return;
        meshes++;
        if (o.material?.transparent && o.visible) {
          o.geometry.computeBoundingSphere();
          const r = o.geometry.boundingSphere.radius * Math.max(o.scale.x, o.scale.z);
          if (r > 0.6) translucent.push({ type: o.geometry.type, material: o.material.type, radius: +r.toFixed(2), at: o.getWorldPosition(new THREE.Vector3()).toArray().map(n => +n.toFixed(2)), opacity: o.material.opacity, parent: o.parent?.name || o.parent?.type });
        }
        const a = pos.array;
        for (let i = 0; i < a.length; i++) {
          if (!Number.isFinite(a[i])) { bad.push({ type: o.geometry.type, verts: pos.count, parent: o.parent?.name || o.parent?.type, material: o.material?.type, at: i }); break; }
        }
      });
      return {
        meshes,
        bad,
        camera: camera.position.toArray(),
        target: controls.target.toArray(),
        translucent,
        memory: {
          textures: renderer.info.memory.textures,
          geometries: renderer.info.memory.geometries
        },
        surfaceDetail: surfaceDetail.getStats()
      };
    },
    selectPerson(id) { return selectPersonById(id); },
    setRemotePlayers(players = [], selfId = null, opts) {
      const hasRoom = opts && typeof opts === 'object' && Object.prototype.hasOwnProperty.call(opts, 'roomId');
      const roomId = typeof opts === 'string' || opts === null
        ? opts
        : (hasRoom ? opts.roomId : lastRemotePlayers.roomId);
      const resetPending = Boolean(opts?.resetPending) ||
        (opts === null || (hasRoom && opts.roomId === null)) ||
        (lastRemotePlayers.roomId !== null && roomId !== lastRemotePlayers.roomId);
      if (resetPending) pendingRemotePositions.clear();
      lastRemotePlayers = { players: Array.isArray(players) ? players : [], selfId: selfId ?? null, roomId };
      puneScene?.setRemotePlayers?.(lastRemotePlayers.players, lastRemotePlayers.selfId, { roomId, resetPending });
    },
    reportRemotePlayerPosition(playerId, pos) {
      if (puneScene) {
        puneScene.reportRemotePlayerPosition?.(playerId, pos);
        return;
      }
      if (typeof playerId === 'string' && playerId.trim() && pos && typeof pos === 'object') {
        pendingRemotePositions.delete(playerId);
        pendingRemotePositions.set(playerId, pos);
        while (pendingRemotePositions.size > 64) {
          pendingRemotePositions.delete(pendingRemotePositions.keys().next().value);
        }
      }
    },
    selectBackgroundPerson({ enableMode = true } = {}) {
      const people = puneScene?.people;
      const w = people?.nearestBackground(controls.target);
      if (!w) return false;
      if (enableMode && !people.peopleMode) document.getElementById('btn-people')?.click();
      people.select(w);
      return true;
    },
    enterInterior(id, opts) { return interiors.enter(id, opts); },
    exitInterior() { return interiors.exit(); },
    isInteriorActive() { return interiors.isActive(); },
    getInteriorInfo() { return interiors.getInfo(); },
    setInteriorMode(modeId) { return interiors.setMode(modeId); },
    selectInteriorPlaque(plaqueId, opts) { return interiors.selectPlaque(plaqueId, opts); },
    getOddities() { return oddities.getActiveOddities(); },
    triggerOddity(id) { return oddities.triggerOddity(id); },
    focusNextOddity() { return oddities.focusNextUndiscovered(); },
    clearOdditySelection() { oddities.clearSelection(); },
    spawnPopText,
    applyCityMutation,
    resetEvolution,
    getEvolutionCount() { return evolutionCount; },
    toggleCameraView() {
      const order = ['aerial', 'skyline', 'flyover'];
      const next = order[(order.indexOf(cameraPreset) + 1) % order.length];
      applyCameraPreset(next, false);
      return next;
    },
    setFocusedLeaf(leafId) { focusedLeafId = leafId; },
    setReducedMotion(flag) { reducedMotion = Boolean(flag); },
    getDrawCalls() { return renderer.info.render.calls; },
    // GPU resource counts, for leak checks across map switches.
    getMemory() { const m = renderer.info.memory; return { geometries: m.geometries, textures: m.textures }; },
    getCameraPreset() { return cameraPreset; },
    getView() { return { center: controls.target.toArray(), distance: controls.getDistance(), minDistance: controls.minDistance }; },
    getScaleLodState() { return scaleLod.snapshot(); },
    setCameraDistance(dist) {
      stopGatewayTour();
      const targetDist = Math.max(controls.minDistance, Math.min(controls.maxDistance, Number(dist) || 12));
      const dir = camera.position.clone().sub(controls.target);
      if (dir.lengthSq() < 1e-6) dir.set(0.55, 0.72, 0.55);
      dir.normalize().multiplyScalar(targetDist);
      camera.position.copy(controls.target).add(dir);
      controls.update();
      camTransitioning = false;
      manualView = true;
      scaleLod.update(camera.position.distanceTo(controls.target), performance.now(), true);
      return camera.position.distanceTo(controls.target);
    },
    setCameraPreset(preset) {
      applyCameraPreset(preset, true);
      scaleLod.update(camera.position.distanceTo(controls.target), performance.now(), true);
    },
    getRenderTarget() {
      const gl = renderer.getContext();
      const debug = gl.getExtension('WEBGL_debug_renderer_info');
      return {
        device: debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : 'GPU hidden by browser',
        resolution: `${gl.drawingBufferWidth} × ${gl.drawingBufferHeight}`
      };
    },
    getSurfaceDetailInfo() { return surfaceDetail.getStats(); },
    dispose() {
      window.removeEventListener('resize', resize);
      resizeObserver?.disconnect();
      interiors.dispose();
      oddities.dispose();
      controls.dispose();
      scaleLod.unregister('props-trees');
      scaleLod.unregister('props-lamps');
      scaleLod.unregister('props-cafes');
      scaleLod.unregister('props-evolution');
      puneScene?.dispose();
      puneScene = null;
      pendingRemotePositions.clear();
      lastRemotePlayers = { players: [], selfId: null, roomId: null };
      sfStorefronts?.disposeTextures();
      sfStorefronts = null;
      stopSfDrive();
      disposeGroup(mapGroup);
      disposeGroup(gridGroup);
      disposeGroup(evolutionGroup);
      for (const m of [fbCarMesh, medCarBodyMesh, medCarCabinMesh, medCarUnderMesh, medCarLightMesh, carRingMesh, treeProxyMesh]) {
        m.geometry?.dispose?.();
        m.material?.dispose?.();
      }
      rainGeo.dispose();
      rainMat.dispose();
      surfaceDetail.dispose();
      bloomPass.dispose?.();
      outputPass.dispose?.();
      composer.dispose?.();
      renderer.dispose();
    }
  };
}
