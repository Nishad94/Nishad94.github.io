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
function getTerrainHeight(mapId, wx, wz) {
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

function createSfGroundMapTexture(mapId) {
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

export function createFogsplitWorld({ container, overlayLayer, onSliceCell, onMergeParent, onHoverLeaf }) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#1c2a42');
  scene.fog = new THREE.FogExp2('#1f2f47', 0.0155);

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
    alpha: false
  });
  // Dynamic 4K HDR Rendering (honors native high-DPI up to 4K!)
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2.5));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  // Real Cinematic PerspectiveCamera with smooth OrbitControls + Succession Helicopter Flyover!
  const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.15, 200);
  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.34, 0.55, 0.78);
  const outputPass = new OutputPass();
  composer.addPass(renderPass);
  composer.addPass(bloomPass);
  composer.addPass(outputPass);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.maxPolarAngle = Math.PI * 0.46;
  controls.minPolarAngle = Math.PI * 0.1;
  controls.minDistance = 6.5;
  controls.maxDistance = 32;
  // Right-click drag orbits so Left-click stays 0ms instant Slice!
  controls.mouseButtons = {
    LEFT: null,
    MIDDLE: THREE.MOUSE.DOLLY,
    RIGHT: THREE.MOUSE.ROTATE
  };

  let cameraPreset = 'aerial'; // 'aerial' | 'skyline' | 'flyover'
  const camTargetGoal = new THREE.Vector3(0.2, 0.4, 0.0);
  const camPosGoal = new THREE.Vector3(11.5, 15.8, 12.8);
  let camTransitioning = false;
  let helicopter = null;

  function applyCameraPreset(preset, instant = false) {
    cameraPreset = preset;
    if (preset === 'skyline') {
      if (currentMapId === 'nyc') {
        // Dramatic Succession opening credits low dusk angle looking across East River & Brooklyn Bridge into One WTC + Midtown!
        camPosGoal.set(9.4, 3.6, 8.2);
        camTargetGoal.set(-2.4, 1.85, 0.8);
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
  scene.add(createTwilightSkyDome());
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
  sun.shadow.mapSize.set(2048, 2048);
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
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx, ry);
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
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
  let cypressTemplate = null;
  let pineTemplate = null;
  let lampTemplate = null;
  let cafeSetTemplate = null;

  const glbCarGroup = new THREE.Group();
  scene.add(glbCarGroup);
  const carPool = [];

  const glbPropsGroup = new THREE.Group();
  scene.add(glbPropsGroup);

  // 48 Animated Strolling Sidewalk Pedestrians (living San Francisco street life!)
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
  pedBodyMesh.castShadow = true;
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

  function normalizeModelScale(root, targetHeight) {
    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.y, 0.001);
    const s = targetHeight / maxDim;
    root.scale.setScalar(s);
    const box2 = new THREE.Box3().setFromObject(root);
    root.position.y -= box2.min.y;
    root.traverse(child => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
  }

  function populateRealCars() {
    if (!carTemplate || carPool.length > 0) return;
    for (let i = 0; i < MAX_DRIVERS; i++) {
      const wrapper = new THREE.Group();
      const clone = carTemplate.clone(true);
      const paintHex = CAR_PAINTS[i % CAR_PAINTS.length];
      clone.traverse(ch => {
        if (ch.isMesh && ch.material) {
          const m = ch.material.clone();
          // Tint primary body panels while leaving glass/tires realistic
          if (m.color && m.roughness < 0.7 && (m.color.r + m.color.g + m.color.b) > 0.35) {
            m.color.set(paintHex);
            m.metalness = 0.55;
            m.roughness = 0.22;
          }
          ch.material = m;
        }
      });
      // Tight lane-sized Dispatch Halo Ring (fits cleanly inside road lanes!)
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.11, 0.155, 20),
        new THREE.MeshBasicMaterial({ color: '#22e3b8', transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.015;
      wrapper.add(clone, ring);
      wrapper.visible = false;
      glbCarGroup.add(wrapper);
      carPool.push({ wrapper, ring });
    }
  }

  function populateRealTreesAndLamps(mapId) {
    glbPropsGroup.clear();
    if (mapId !== 'sf') return;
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
      const [wx, wz] = treeSpots[i];
      const tpl = (i % 2 === 0 ? cypressTemplate : pineTemplate) || cypressTemplate || pineTemplate;
      if (!tpl) continue;
      const t = tpl.clone(true);
      const y = wz < -9 ? 0.65 : getTerrainHeight('sf', wx, wz);
      t.position.set(wx, y - 0.03, wz);
      t.rotation.y = i * 1.3;
      const sVar = 0.72 + (i % 4) * 0.16;
      t.scale.multiplyScalar(sVar);
      glbPropsGroup.add(t);
    }
    if (lampTemplate) {
      const lampSpots = [
        [4.8, -3.2], [5.1, -1.8], [5.15, -0.2], [5.2, 1.4], [5.25, 3.0],
        [3.4, -1.2], [2.1, -0.1], [0.8, 1.0], [-0.5, 2.0]
      ];
      for (const [wx, wz] of lampSpots) {
        const l = lampTemplate.clone(true);
        const y = getTerrainHeight('sf', wx, wz);
        l.position.set(wx, y, wz);
        glbPropsGroup.add(l);
      }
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
        const [wx, wz] = patioSpots[i];
        const c = cafeSetTemplate.clone(true);
        const y = getTerrainHeight('sf', wx, wz);
        c.position.set(wx, y, wz);
        c.rotation.y = i * 0.8;
        glbPropsGroup.add(c);
      }
    }
  }

  // Async load real licensed GLBs cleanly — lane-proportional car scale (0.078m tall!)
  gltfLoader.load('/sev1/assets/models/car_hd.glb', g => {
    carTemplate = g.scene;
    normalizeModelScale(carTemplate, 0.082);
    carTemplate.rotation.y = Math.PI / 2;
    populateRealCars();
  });
  gltfLoader.load('/sev1/assets/models/tree_cypress.glb', g => {
    cypressTemplate = g.scene;
    normalizeModelScale(cypressTemplate, 0.62);
    populateRealTreesAndLamps(currentMapId);
  });
  gltfLoader.load('/sev1/assets/models/tree_pine.glb', g => {
    pineTemplate = g.scene;
    normalizeModelScale(pineTemplate, 0.72);
    populateRealTreesAndLamps(currentMapId);
  });
  gltfLoader.load('/sev1/assets/models/street_lamp.glb', g => {
    lampTemplate = g.scene;
    normalizeModelScale(lampTemplate, 0.34);
    populateRealTreesAndLamps(currentMapId);
  });
  gltfLoader.load('/sev1/assets/models/cafe_set.glb', g => {
    cafeSetTemplate = g.scene;
    normalizeModelScale(cafeSetTemplate, 0.14);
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

  // Fallback lane-sized instanced cars while car_hd.glb finishes streaming
  const fbCarMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.16, 0.06, 0.09),
    new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.25, metalness: 0.5 }),
    MAX_DRIVERS
  );
  fbCarMesh.count = 0;
  scene.add(fbCarMesh);

  // Commuter Rider Figures + Glowing Vertical Pickup Beacon + Ground Patience Halo
  const riderBodyMesh = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.065, 0.09, 0.26, 10),
    new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.35, emissive: '#112238', emissiveIntensity: 0.35 }),
    MAX_PINGS
  );
  riderBodyMesh.castShadow = true;
  riderBodyMesh.count = 0;
  scene.add(riderBodyMesh);

  const riderHeadMesh = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.08, 12, 10),
    new THREE.MeshStandardMaterial({ color: '#f3d1b0', roughness: 0.4 }),
    MAX_PINGS
  );
  riderHeadMesh.castShadow = true;
  riderHeadMesh.count = 0;
  scene.add(riderHeadMesh);

  const pRingMesh = new THREE.InstancedMesh(
    new THREE.RingGeometry(0.22, 0.33, 28).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.94, side: THREE.DoubleSide, depthWrite: false }),
    MAX_PINGS
  );
  pRingMesh.count = 0;
  scene.add(pRingMesh);

  const beamMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 0.045, 0.095),
    new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.95 }),
    64
  );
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

  let currentMapId = null;
  let lastGridSignature = '';
  let hoveredLeafId = null;
  let focusedLeafId = null;
  let reducedMotion = false;
  let latestSimState = null;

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
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        if (Array.isArray(obj.material)) obj.material.forEach(m => m.dispose());
        else obj.material.dispose();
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
    const marin = new THREE.Mesh(
      marinGeo,
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        map: cliffDiff,
        normalMap: cliffNor,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughness: 0.92
      })
    );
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
      { gx: 825, gy: 300, awning: '#0d9488', wall: '#efe6d5', name: 'Embarcadero Roasters' },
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

  // --- JEWEL-BOX ARCHITECTURAL MANHATTAN & DUMBO ("SUCCESSION" 4K HDR — COMPRESSED QUANTITY, 10x PHYSICAL 3D CRAFT!) ---
  function addSuccessionManhattan(parent) {
    const roofDark = new THREE.MeshStandardMaterial({ color: '#1b222e', roughness: 0.92, metalness: 0.1 });
    const mullionSteel = new THREE.MeshStandardMaterial({ color: '#273549', roughness: 0.35, metalness: 0.85 });
    const mirrorGlass = new THREE.MeshStandardMaterial({
      color: '#18304c', roughness: 0.06, metalness: 0.94, envMapIntensity: 1.5
    });
    const warmInterior = new THREE.MeshStandardMaterial({
      color: '#ffe2ad', emissive: '#ffbe6b', emissiveIntensity: 1.25, roughness: 0.5
    });
    const coolInterior = new THREE.MeshStandardMaterial({
      color: '#d8eeff', emissive: '#8ccaff', emissiveIntensity: 0.95, roughness: 0.5
    });
    const artDecoLimestone = new THREE.MeshStandardMaterial({
      color: '#d8cec0', map: stoneDiff, normalMap: stoneNor, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.65
    });
    const bronzeFacade = new THREE.MeshStandardMaterial({ color: '#3b332e', roughness: 0.28, metalness: 0.78 });
    const dumboBrick = new THREE.MeshStandardMaterial({
      color: '#8c4e3e', map: stoneDiff, normalMap: stoneNor, normalScale: new THREE.Vector2(0.7, 0.7), roughness: 0.82
    });
    const cedarWood = new THREE.MeshStandardMaterial({ color: '#7c5538', roughness: 0.85 });
    const graniteMat = new THREE.MeshStandardMaterial({
      color: '#8b929c', map: stoneDiff, normalMap: stoneNor, normalScale: new THREE.Vector2(0.4, 0.4), roughness: 0.78
    });
    const steelCrown = new THREE.MeshStandardMaterial({ color: '#e2edf7', roughness: 0.16, metalness: 0.92 });
    const beaconRed = new THREE.MeshBasicMaterial({ color: '#ff2b42' });
    const warmBeacon = new THREE.MeshBasicMaterial({ color: '#fff3c4' });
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
          // Leave Central Park NW blocks open for lush green park!
          if (xStart < 0 && ix < 2 && iz < 2) continue;
          const slab = new THREE.Mesh(new THREE.BoxGeometry(cw - 0.34, 0.055, cz - 0.34), graniteMat);
          slab.position.set(cx, 0.21, czMid);
          slab.receiveShadow = true;
          parent.add(slab);
        }
      }
      // Crisp 3D painted yellow avenue centerlines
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

    // 2. BESPOKE 3D-MULLIONED HERO SKYSCRAPER & NYC WATER-TOWER BUILDER (Zero blurry texture boxes!)
    function createHeroTower({ w, h, d, style = 'glass', setback = true, waterTower = false, helipad = false, seed = 1 }) {
      const g = new THREE.Group();
      const frameMat = style === 'limestone' ? artDecoLimestone : (style === 'bronze' ? bronzeFacade : style === 'brick' ? dumboBrick : mullionSteel);

      // Recessed mirror-reflective glass core
      const core = new THREE.Mesh(new THREE.BoxGeometry(w * 0.94, h, d * 0.94), mirrorGlass);
      core.position.y = h / 2;
      core.castShadow = true;
      core.receiveShadow = true;
      g.add(core);

      // Real physical 3D horizontal floor spandrels + warm/cool glowing lit office bands!
      const floors = Math.max(4, Math.min(18, Math.round(h * 5.2)));
      const floorH = h / floors;
      for (let f = 0; f <= floors; f++) {
        const fy = f * floorH;
        const ledge = new THREE.Mesh(new THREE.BoxGeometry(w, 0.036, d), frameMat);
        ledge.position.y = fy;
        g.add(ledge);
        // Select realistic contiguous lit office suites inside the glass!
        if (f > 0 && f < floors && ((f * 7 + seed * 3) % 5 < 2)) {
          const suite = new THREE.Mesh(
            new THREE.BoxGeometry(w * 0.955, floorH * 0.56, d * 0.955),
            (f + seed) % 3 === 0 ? coolInterior : warmInterior
          );
          suite.position.y = fy + floorH * 0.45;
          g.add(suite);
        }
      }

      // Real physical 3D corner pilasters & vertical curtain-wall mullions
      const mCols = Math.max(2, Math.round(w * 5));
      for (let c = 0; c <= mCols; c++) {
        const mx = -w / 2 + (c / mCols) * w;
        const barF = new THREE.Mesh(new THREE.BoxGeometry(0.032, h, 0.038), frameMat);
        barF.position.set(mx, h / 2, d / 2);
        const barB = barF.clone();
        barB.position.z = -d / 2;
        g.add(barF, barB);
      }
      const mDepth = Math.max(2, Math.round(d * 5));
      for (let c = 1; c < mDepth; c++) {
        const mz = -d / 2 + (c / mDepth) * d;
        const barL = new THREE.Mesh(new THREE.BoxGeometry(0.038, h, 0.032), frameMat);
        barL.position.set(-w / 2, h / 2, mz);
        const barR = barL.clone();
        barR.position.x = w / 2;
        g.add(barL, barR);
      }

      // Recessed dark gravel roof + raised parapet rim
      const roof = new THREE.Mesh(new THREE.BoxGeometry(w * 0.94, 0.04, d * 0.94), roofDark);
      roof.position.y = h + 0.01;
      g.add(roof);

      let topY = h + 0.03;
      if (setback && h > 1.3) {
        const sh = Math.min(0.45, h * 0.18);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(w * 0.68, sh, d * 0.68), frameMat);
        cap.position.y = topY + sh / 2;
        cap.castShadow = true;
        g.add(cap);
        // Subtle glowing architectural crown accent strip!
        const strip = new THREE.Mesh(new THREE.BoxGeometry(w * 0.7, 0.035, d * 0.7), warmBeacon);
        strip.position.y = topY + sh - 0.02;
        g.add(strip);
        topY += sh;
      }

      // Iconic NYC Rooftop Cedar Water Tower on Tripod Stilts (for SoHo / DUMBO / Limestone classics!)
      if (waterTower) {
        const wt = new THREE.Group();
        const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.14, 12), cedarWood);
        tank.position.y = 0.17;
        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.075, 12), roofDark);
        cone.position.y = 0.275;
        for (let l = 0; l < 4; l++) {
          const ang = (l * Math.PI) / 2 + 0.4;
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.12, 5), mullionSteel);
          leg.position.set(Math.cos(ang) * 0.055, 0.06, Math.sin(ang) * 0.055);
          wt.add(leg);
        }
        wt.add(tank, cone);
        wt.position.set(w * 0.18, topY, -d * 0.16);
        g.add(wt);
      }

      // Rooftop Executive Helipad with glowing perimeter ring
      if (helipad) {
        const pad = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.28, w * 0.28, 0.025, 20), roofDark);
        pad.position.y = topY + 0.015;
        const hRing = new THREE.Mesh(new THREE.RingGeometry(w * 0.22, w * 0.255, 24).rotateX(-Math.PI / 2), warmBeacon);
        hRing.position.y = topY + 0.032;
        g.add(pad, hRing);
      }

      return g;
    }

    // 3. CURATED HERO LOWER MANHATTAN & MIDTOWN LANDMARKS (Compressed quantity, razor-sharp 3D craft!)
    // One World Trade Center (Twisted chamfered glass monolith + glowing lantern parapet + tall spire)
    const wtc = new THREE.Group();
    const wtcBase = createHeroTower({ w: 0.72, h: 0.65, d: 0.72, style: 'glass', setback: false, seed: 11 });
    const wtcShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.47, 3.65, 8), mirrorGlass);
    wtcShaft.rotation.y = Math.PI / 8;
    wtcShaft.position.y = 2.45;
    wtcShaft.castShadow = true;
    const wtcCoreGlow = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.36, 3.2, 8), warmInterior);
    wtcCoreGlow.position.y = 2.35;
    const wtcRing = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.1, 20), warmBeacon);
    wtcRing.position.y = 4.32;
    const wtcSpire = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.052, 1.15, 8), steelCrown);
    wtcSpire.position.y = 4.95;
    const wtcTip = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), beaconRed);
    wtcTip.position.y = 5.56;
    wtc.add(wtcBase, wtcCoreGlow, wtcShaft, wtcRing, wtcSpire, wtcTip);
    wtc.position.set(-3.9, 0.22, 4.1);
    parent.add(wtc);

    // Empire State Building (Multi-tier 3D Art Deco Limestone + Illuminated Crown)
    const esb = new THREE.Group();
    const e1 = createHeroTower({ w: 0.88, h: 0.65, d: 0.62, style: 'limestone', setback: false, seed: 2 });
    const e2 = createHeroTower({ w: 0.64, h: 2.05, d: 0.46, style: 'limestone', setback: false, seed: 3 });
    e2.position.y = 0.65;
    const e3 = createHeroTower({ w: 0.42, h: 0.72, d: 0.34, style: 'limestone', setback: false, seed: 4 });
    e3.position.y = 2.7;
    const eCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.17, 0.46, 12), warmBeacon);
    eCrown.position.y = 3.65;
    const eNeedle = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.036, 0.78, 8), steelCrown);
    eNeedle.position.y = 4.24;
    const eTip = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), beaconRed);
    eTip.position.y = 4.66;
    esb.add(e1, e2, e3, eCrown, eNeedle, eTip);
    esb.position.set(-3.6, 0.22, -1.0);
    parent.add(esb);

    // Chrysler Building (Art Deco Sunburst Steel Arches!)
    const chrysler = new THREE.Group();
    const chBase = createHeroTower({ w: 0.62, h: 2.25, d: 0.62, style: 'limestone', setback: false, seed: 5 });
    chrysler.add(chBase);
    for (let tier = 0; tier < 4; tier++) {
      const r = 0.27 - tier * 0.052;
      const arch = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.82, r, 0.22, 8), steelCrown);
      arch.position.y = 2.38 + tier * 0.19;
      chrysler.add(arch);
    }
    const chNeedle = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.028, 0.72, 8), steelCrown);
    chNeedle.position.y = 3.45;
    chrysler.add(chNeedle);
    chrysler.position.set(-1.95, 0.22, -1.65);
    parent.add(chrysler);

    // Curated Hero Manhattan & DUMBO Ensemble (~20 bespoke architectural pieces — ZERO clutter!)
    const heroTowers = [
      // Lower Manhattan FiDi Cluster around One WTC
      { x: -2.15, z: 4.35, w: 0.74, h: 2.45, d: 0.64, style: 'glass', setback: true, helipad: true, seed: 1 },
      { x: -2.0, z: 2.65, w: 0.68, h: 2.1, d: 0.68, style: 'bronze', setback: true, seed: 2 },
      { x: -5.45, z: 4.25, w: 0.72, h: 2.2, d: 0.62, style: 'limestone', setback: true, waterTower: true, seed: 3 },
      { x: -3.7, z: 2.4, w: 0.66, h: 1.75, d: 0.62, style: 'glass', setback: true, seed: 4 },
      { x: -5.3, z: 2.35, w: 0.68, h: 1.45, d: 0.58, style: 'brick', setback: false, waterTower: true, seed: 5 },
      // Midtown & Billionaires' Row Cluster
      { x: -1.9, z: 0.45, w: 0.68, h: 2.55, d: 0.58, style: 'glass', setback: true, seed: 6 },
      { x: -5.35, z: -0.95, w: 0.62, h: 2.95, d: 0.54, style: 'glass', setback: true, seed: 7 }, // 30 Hudson Yards
      { x: -3.6, z: -3.0, w: 0.36, h: 3.5, d: 0.36, style: 'limestone', setback: false, seed: 8 }, // 432 Park Ave
      { x: -1.9, z: -3.2, w: 0.42, h: 3.75, d: 0.42, style: 'glass', setback: true, seed: 9 }, // Central Park Tower
      { x: -5.3, z: 0.65, w: 0.66, h: 1.65, d: 0.6, style: 'bronze', setback: true, waterTower: true, seed: 10 },
      { x: -1.9, z: -4.9, w: 0.64, h: 1.55, d: 0.6, style: 'limestone', setback: true, waterTower: true, seed: 11 },
      // DUMBO & Brooklyn Heights Red-Brick Waterfront Lofts (Warm Contrast across East River!)
      { x: 2.05, z: 4.15, w: 0.85, h: 0.92, d: 0.72, style: 'brick', setback: false, waterTower: true, seed: 12 },
      { x: 2.05, z: 2.15, w: 0.82, h: 0.84, d: 0.68, style: 'brick', setback: false, waterTower: true, seed: 13 },
      { x: 3.85, z: 4.15, w: 0.76, h: 1.15, d: 0.68, style: 'limestone', setback: true, waterTower: true, seed: 14 },
      { x: 3.85, z: 2.15, w: 0.78, h: 0.78, d: 0.66, style: 'brick', setback: false, seed: 15 },
      { x: 2.05, z: -0.95, w: 0.76, h: 1.35, d: 0.66, style: 'glass', setback: true, seed: 16 },
      { x: 2.05, z: -3.15, w: 0.82, h: 0.88, d: 0.68, style: 'brick', setback: false, waterTower: true, seed: 17 },
      { x: 3.85, z: -1.0, w: 0.74, h: 0.95, d: 0.66, style: 'brick', setback: false, waterTower: true, seed: 18 },
      { x: 5.45, z: 0.55, w: 0.78, h: 0.82, d: 0.68, style: 'brick', setback: false, seed: 19 }
    ];
    for (const cfg of heroTowers) {
      const t = createHeroTower(cfg);
      t.position.set(cfg.x, 0.23, cfg.z);
      parent.add(t);
    }

    // 4. LUSH CENTRAL PARK (NW Manhattan) + STATUE OF LIBERTY (Harbor)
    const cpLawn = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.08, 3.6), new THREE.MeshStandardMaterial({ color: '#275734', roughness: 0.92 }));
    cpLawn.position.set(-4.55, 0.22, -4.35);
    const cpLake = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.3), new THREE.MeshStandardMaterial({ color: '#143b59', roughness: 0.1, metalness: 0.75 }));
    cpLake.rotation.x = -Math.PI / 2;
    cpLake.position.set(-4.55, 0.27, -4.45);
    parent.add(cpLawn, cpLake);

    const sol = new THREE.Group();
    const isl = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.6, 0.14, 10), new THREE.MeshStandardMaterial({ color: '#45614a', roughness: 0.9 }));
    const ped = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.42, 0.26), artDecoLimestone);
    ped.position.y = 0.27;
    const copper = new THREE.MeshStandardMaterial({ color: '#6cb8a6', roughness: 0.42, metalness: 0.35 });
    const robe = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.11, 0.5, 10), copper);
    robe.position.y = 0.72;
    const torch = new THREE.Mesh(new THREE.SphereGeometry(0.046, 8, 8), warmBeacon);
    torch.position.set(0.08, 1.12, 0);
    sol.add(isl, ped, robe, torch);
    sol.position.set(-6.0, 0.02, 8.2);
    parent.add(sol);

    // 5. TRUE OPEN-ARCH GOTHIC BROOKLYN BRIDGE, MANHATTAN BRIDGE & WILLIAMSBURG BRIDGE!
    const bridgeRoad = new THREE.MeshStandardMaterial({ color: '#242b38', roughness: 0.85 });
    const manhattanBlue = new THREE.MeshStandardMaterial({ color: '#4a739c', roughness: 0.38, metalness: 0.5 });

    for (const b of MAPS.nyc.bridges) {
      const wz = (b.y / GRID_SIZE - 0.5) * WORLD_SPAN;
      const bg = new THREE.Group();
      const span = 2.95;
      const deck = new THREE.Mesh(new THREE.BoxGeometry(span, 0.09, 0.38), bridgeRoad);
      deck.position.set(0, 0.38, 0);
      deck.castShadow = true;
      bg.add(deck);

      const isBrooklyn = b.id === 'brooklyn';
      const towerMat = isBrooklyn ? artDecoLimestone : (b.id === 'manhattan' ? manhattanBlue : steelCrown);

      for (const tx of [-0.68, 0.68]) {
        // Real open-arch construction: 3 separate vertical granite piers + upper corbel cornice (SKY VISIBLE THROUGH ARCHES!)
        for (const pz of [-0.18, 0, 0.18]) {
          const pier = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.32, 0.085), towerMat);
          pier.position.set(tx, 0.66, pz);
          pier.castShadow = true;
          bg.add(pier);
        }
        const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.38, 0.46), towerMat);
        plinth.position.set(tx, 0.19, 0);
        const cornice = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 0.48), towerMat);
        cornice.position.set(tx, 1.26, 0);
        cornice.castShadow = true;
        bg.add(plinth, cornice);
      }

      // Sweeping Catenary Cables + Glowing Pearl-Necklace Lights!
      for (const sz of [-0.17, 0.17]) {
        const pts = [];
        for (let i = 0; i <= 24; i++) {
          const x = -span / 2 + (i / 24) * span;
          const cy = Math.abs(x) <= 0.68
            ? 0.5 + 0.78 * Math.pow(x / 0.68, 2)
            : 1.28 - 0.85 * ((Math.abs(x) - 0.68) / (span / 2 - 0.68));
          pts.push(new THREE.Vector3(x, cy, sz));
          if (i % 2 === 0 && i > 0 && i < 24) {
            const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 6), pearlGlow);
            pearl.position.set(x, cy, sz);
            bg.add(pearl);
          }
        }
        bg.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 32, 0.017, 5, false), steelCrown));
      }
      bg.position.set(0, 0, wz);
      parent.add(bg);
    }

    // 6. SUCCESSION EXECUTIVE HELICOPTER + EAST RIVER FERRY & YACHTS
    helicopter = new THREE.Group();
    const heliPaint = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.18, metalness: 0.85 });
    const hBody = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), heliPaint);
    hBody.scale.set(1.6, 0.75, 0.72);
    const hTail = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.055, 0.52, 8), heliPaint);
    hTail.rotation.z = Math.PI / 2;
    hTail.position.set(-0.42, 0.04, 0);
    const hRotor = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.012, 0.04), steelCrown);
    hRotor.position.y = 0.17;
    hRotor.name = 'mainRotor';
    const hStrobe = new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 6), beaconRed);
    hStrobe.position.set(-0.68, 0.08, 0);
    helicopter.add(hBody, hTail, hRotor, hStrobe);
    helicopter.position.set(-1.2, 4.4, 2.2);
    parent.add(helicopter);

    addBayVessels(parent);
  }
  function buildMapGeometry(mapId) {
    disposeGroup(mapGroup);
    ferryBoat = null;
    cargoShip = null;
    cableCar = null;
    lighthouseBeam = null;
    helicopter = null;
    sailboats.length = 0;
    currentMapId = mapId;
    const map = MAPS[mapId] || MAPS.sf;
    const isNyc = mapId === 'nyc';

    // Continuous 128x128 Sculpted Terrain Mesh (Real SF Peninsula Coastline & Hills!)
    const tGeo = new THREE.PlaneGeometry(WORLD_SPAN, WORLD_SPAN, 96, 96);
    tGeo.rotateX(-Math.PI / 2);
    const tPos = tGeo.attributes.position;
    for (let i = 0; i < tPos.count; i++) {
      const wx = tPos.getX(i);
      const wz = tPos.getZ(i);
      tPos.setY(i, getTerrainHeight(mapId, wx, wz));
    }
    tGeo.computeVertexNormals();
    const terrainMat = isNyc
      ? new THREE.MeshStandardMaterial({
          color: '#3a414d',
          map: asphaltDiff,
          normalMap: asphaltNor,
          normalScale: new THREE.Vector2(0.75, 0.75),
          roughnessMap: asphaltRough,
          roughness: 0.78,
          metalness: 0.08
        })
      : new THREE.MeshStandardMaterial({
          map: createSfGroundMapTexture(mapId),
          normalMap: asphaltNor,
          normalScale: new THREE.Vector2(0.32, 0.32),
          roughness: 0.86,
          metalness: 0.05
        });
    const terrain = new THREE.Mesh(tGeo, terrainMat);
    terrain.receiveShadow = true;
    terrain.castShadow = false;
    mapGroup.add(terrain);

    if (mapId === 'sf') {
      addSanFranciscoArchitecture(mapGroup);
      populateRealTreesAndLamps('sf');
    } else if (isNyc) {
      populateRealTreesAndLamps('nyc');
      addSuccessionManhattan(mapGroup);
    } else {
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

    for (const el of landmarkEls) el.remove();
    landmarkEls.length = 0;
    const labels = mapId === 'sf'
      ? [...map.zones, { label: 'Golden Gate Bridge', x: 185, y: 12 }, { label: 'Alcatraz', x: 640, y: 10 }, { label: 'Transamerica', x: 700, y: 225 }]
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
      const el = document.createElement('div');
      el.className = 'map-landmark';
      el.textContent = z.label;
      el.dataset.gx = String(z.x);
      el.dataset.gy = String(z.y);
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

  function syncOverlayPills(state) {
    for (const el of landmarkEls) {
      const gx = Number(el.dataset.gx);
      const gy = Number(el.dataset.gy);
      const pt = gy < 20
        ? new THREE.Vector3((gx / GRID_SIZE - 0.5) * WORLD_SPAN, 1.3, -8.2)
        : gridToWorld(gx, gy, state.mapId, 0.9);
      const scr = projectToScreen(pt);
      el.style.display = scr.visible ? '' : 'none';
      el.style.transform = `translate(${scr.x.toFixed(1)}px, ${scr.y.toFixed(1)}px) translate(-50%, -50%)`;
    }

    const junctions = getEligibleMergeJunctions(state);
    const activeIds = new Set(junctions.map(j => j.parentId));
    for (const [id, btn] of mergeBtnMap.entries()) {
      if (!activeIds.has(id)) {
        btn.remove();
        mergeBtnMap.delete(id);
      }
    }

    for (const j of junctions) {
      let btn = mergeBtnMap.get(j.parentId);
      if (!btn) {
        btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'merge-pill';
        btn.setAttribute('aria-label', `Merge quiet block ${j.parentId}`);
        btn.innerHTML = `<span class="merge-icon">⇄</span><span>MERGE</span>`;
        btn.addEventListener('pointerdown', e => e.stopPropagation());
        btn.addEventListener('click', e => {
          e.stopPropagation();
          if (typeof onMergeParent === 'function') onMergeParent(j.parentId);
        });
        overlayLayer.appendChild(btn);
        mergeBtnMap.set(j.parentId, btn);
      }
      btn.classList.toggle('urgent', j.urgent);
      const pt = gridToWorld(j.cx, j.cy, state.mapId, 1.45);
      const scr = projectToScreen(pt);
      btn.style.transform = `translate(${scr.x.toFixed(1)}px, ${scr.y.toFixed(1)}px) translate(-50%, -50%)`;
    }

    const overloaded = getLeafList(state.nodes).filter(l => l.status === 'overloaded');
    const ovIds = new Set(overloaded.map(l => l.id));
    for (const [id, el] of overloadBadges.entries()) {
      if (!ovIds.has(id)) {
        el.remove();
        overloadBadges.delete(id);
      }
    }
    for (const l of overloaded) {
      let el = overloadBadges.get(l.id);
      if (!el) {
        el = document.createElement('div');
        el.className = 'overload-badge';
        overlayLayer.appendChild(el);
        overloadBadges.set(l.id, el);
      }
      el.textContent = `! ${l.driverIds.length} CABS · CLICK TO SLICE`;
      const pt = gridToWorld(l.x + l.size * 0.5, l.y + l.size * 0.34, state.mapId, 1.85);
      const scr = projectToScreen(pt);
      el.style.transform = `translate(${scr.x.toFixed(1)}px, ${scr.y.toFixed(1)}px) translate(-50%, -50%)`;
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
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    bloomPass.setSize(w, h);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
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

  renderer.domElement.addEventListener('pointermove', e => {
    if (!latestSimState) return;
    const g = hitTestGrid(e.clientX, e.clientY);
    if (!g) { hoveredLeafId = null; return; }
    const lid = findLeafIdAt(latestSimState.nodes, g.gx, g.gy);
    if (lid !== hoveredLeafId) {
      hoveredLeafId = lid;
      if (typeof onHoverLeaf === 'function') onHoverLeaf(lid);
    }
  });

  renderer.domElement.addEventListener('pointerdown', e => {
    if (!latestSimState) return;
    if (e.button === 0) {
      const g = hitTestGrid(e.clientX, e.clientY);
      if (!g) return;
      const lid = findLeafIdAt(latestSimState.nodes, g.gx, g.gy);
      if (!lid) return;
      if (e.altKey) {
        const parentId = lid.includes('.') ? lid.slice(0, lid.lastIndexOf('.')) : null;
        if (parentId && typeof onMergeParent === 'function') onMergeParent(parentId);
      } else if (typeof onSliceCell === 'function') {
        onSliceCell(lid);
      }
    }
  });

  renderer.domElement.addEventListener('contextmenu', e => e.preventDefault());
  window.addEventListener('resize', resize);
  resize();

  const dummy = new THREE.Object3D();
  const colorTmp = new THREE.Color();

  function render(state, timeSec) {
    latestSimState = state;
    if (state.mapId !== currentMapId) {
      buildMapGeometry(state.mapId);
      lastGridSignature = '';
    }

    // Smooth Succession Helicopter Orbit Flyover when cameraPreset === 'flyover'
    if (cameraPreset === 'flyover' && !reducedMotion) {
      const ang = timeSec * 0.14;
      camera.position.set(Math.cos(ang) * 11.2, 4.4 + Math.sin(timeSec * 0.25) * 0.6, Math.sin(ang) * 11.2);
      controls.target.set(state.mapId === 'nyc' ? -2.0 : 0.2, 1.5, state.mapId === 'nyc' ? 0.6 : -0.2);
      camTransitioning = false;
    } else if (camTransitioning) {
      camera.position.lerp(camPosGoal, 0.08);
      controls.target.lerp(camTargetGoal, 0.08);
      if (camera.position.distanceTo(camPosGoal) < 0.08) camTransitioning = false;
    }
    controls.update();

    // Animate shimmering sunset Bay waves
    waterMat.uniforms.uTime.value = reducedMotion ? 0 : timeSec;

    // Animate Succession Helicopter rotor & banking flight path over NYC!
    if (helicopter && !reducedMotion) {
      const hAng = timeSec * 0.22;
      helicopter.position.set(-1.5 + Math.cos(hAng) * 3.8, 4.3 + Math.sin(timeSec * 0.8) * 0.16, 1.6 + Math.sin(hAng) * 4.4);
      helicopter.rotation.y = -hAng + Math.PI / 2;
      const rotor = helicopter.getObjectByName('mainRotor');
      if (rotor) rotor.rotation.y = timeSec * 28;
    }

    rebuildQuadtreeVisuals(state);
    updateBracket(hoverRing, state, hoveredLeafId);
    updateBracket(kbRing, state, focusedLeafId);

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

    const fogWorld = gridToWorld(state.fog.x, state.fog.y, state.mapId, 1.5);
    fogGroup.visible = state.mapId !== 'stadium';
    fogGroup.position.set(fogWorld.x, 0, fogWorld.z);

    if (state.batch.mode === 'HOLDING') {
      const prog = Math.min(1, state.batch.holdElapsedMs / 2000);
      batchRingMesh.visible = true;
      batchRingMesh.scale.setScalar(1.8 + prog * 24.0);
      batchRingMat.opacity = 0.3 + prog * 0.55;
    } else {
      batchRingMesh.visible = false;
    }

    // Update Real GLB Cars (or fallback instanced cars while GLB loads)
    if (carPool.length > 0) {
      fbCarMesh.count = 0;
      for (let i = 0; i < carPool.length; i++) {
        const d = state.drivers[i];
        const slot = carPool[i];
        if (!d) { slot.wrapper.visible = false; continue; }
        slot.wrapper.visible = true;
        const pos = gridToWorld(d.x, d.y, state.mapId, 0.02);
        slot.wrapper.position.copy(pos);
        slot.wrapper.rotation.y = -d.heading;
        if (d.status === 'enroute') {
          slot.ring.material.color.set(d.matchStyle === 'batch' ? '#f7c948' : '#22e3b8');
          slot.ring.material.opacity = 0.9;
        } else {
          slot.ring.material.opacity = 0.18;
          slot.ring.material.color.set('#e2e8f0');
        }
      }
    } else {
      let dCount = 0;
      for (const d of state.drivers) {
        if (dCount >= MAX_DRIVERS) break;
        const pos = gridToWorld(d.x, d.y, state.mapId, 0.08);
        dummy.position.copy(pos);
        dummy.rotation.set(0, -d.heading, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        fbCarMesh.setMatrixAt(dCount, dummy.matrix);
        colorTmp.set(d.status === 'enroute' ? (d.matchStyle === 'batch' ? '#f7c948' : '#22e3b8') : '#f1f5f9');
        fbCarMesh.setColorAt(dCount, colorTmp);
        dCount++;
      }
      fbCarMesh.count = dCount;
      fbCarMesh.instanceMatrix.needsUpdate = true;
      if (fbCarMesh.instanceColor) fbCarMesh.instanceColor.needsUpdate = true;
    }

    // Animate 48 Strolling Sidewalk Pedestrians (living San Francisco city life!)
    for (let i = 0; i < pedestrians.length; i++) {
      const ped = pedestrians[i];
      if (!reducedMotion) {
        ped.pos += ped.dir * ped.speed * 0.016;
        if (ped.pos > 880) ped.dir = -1;
        if (ped.pos < 120) ped.dir = 1;
      }
      const gx = ped.alongX ? ped.pos : ped.fixed;
      const gy = ped.alongX ? ped.fixed : ped.pos;
      const pos = gridToWorld(gx, gy, state.mapId, 0.05);
      const bob = reducedMotion ? 0 : Math.abs(Math.sin(timeSec * 6.5 + ped.phase)) * 0.014;
      dummy.position.set(pos.x, pos.y + bob, pos.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      pedBodyMesh.setMatrixAt(i, dummy.matrix);
      colorTmp.set(ped.coat);
      pedBodyMesh.setColorAt(i, colorTmp);

      dummy.position.set(pos.x, pos.y + 0.068 + bob, pos.z);
      dummy.updateMatrix();
      pedHeadMesh.setMatrixAt(i, dummy.matrix);
    }
    pedBodyMesh.instanceMatrix.needsUpdate = true;
    pedHeadMesh.instanceMatrix.needsUpdate = true;
    if (pedBodyMesh.instanceColor) pedBodyMesh.instanceColor.needsUpdate = true;

    // Update Standing Commuters & Glowing Ground Patience Halos
    let pCount = 0;
    const activePings = state.pings.filter(p => p.status === 'waiting' || p.status === 'batched');
    for (const p of activePings) {
      if (pCount >= MAX_PINGS) break;
      const hop = reducedMotion ? 0 : Math.abs(Math.sin(timeSec * 4.5 + p.id)) * 0.06;
      const pos = gridToWorld(p.x, p.y, state.mapId, 0.16 + hop);
      const scale = p.status === 'batched' ? 1.3 : 1.1;

      dummy.position.copy(pos);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      riderBodyMesh.setMatrixAt(pCount, dummy.matrix);

      dummy.position.set(pos.x, pos.y + 0.18 * scale, pos.z);
      dummy.updateMatrix();
      riderHeadMesh.setMatrixAt(pCount, dummy.matrix);

      const urgency = p.waitElapsedMs / Math.max(1, p.patienceMs);
      if (p.status === 'batched') colorTmp.set('#f7c948');
      else if (urgency > 0.65) colorTmp.set('#ff5c72');
      else if (urgency > 0.35) colorTmp.set('#ffd166');
      else colorTmp.set('#22e3b8');
      riderBodyMesh.setColorAt(pCount, colorTmp);

      const rPos = gridToWorld(p.x, p.y, state.mapId, 0.06);
      dummy.position.copy(rPos);
      dummy.scale.setScalar(Math.max(0.45, 1.45 - urgency * 0.85));
      dummy.updateMatrix();
      pRingMesh.setMatrixAt(pCount, dummy.matrix);
      pRingMesh.setColorAt(pCount, colorTmp);
      pCount++;
    }
    riderBodyMesh.count = pCount;
    riderHeadMesh.count = pCount;
    pRingMesh.count = pCount;
    riderBodyMesh.instanceMatrix.needsUpdate = true;
    riderHeadMesh.instanceMatrix.needsUpdate = true;
    pRingMesh.instanceMatrix.needsUpdate = true;
    if (riderBodyMesh.instanceColor) riderBodyMesh.instanceColor.needsUpdate = true;
    if (pRingMesh.instanceColor) pRingMesh.instanceColor.needsUpdate = true;

    // Update Radar Spiderweb & Glowing Match Lasers
    let coralIdx = 0, mintIdx = 0, goldIdx = 0, spillIdx = 0, beamCount = 0;
    const driverById = new Map(state.drivers.map(d => [d.id, d]));

    function pushSeg(pool, idx, p1, p2) {
      if (idx >= MAX_RAYS) return idx;
      const base = idx * 6;
      pool.positions[base] = p1.x; pool.positions[base + 1] = p1.y; pool.positions[base + 2] = p1.z;
      pool.positions[base + 3] = p2.x; pool.positions[base + 4] = p2.y; pool.positions[base + 5] = p2.z;
      return idx + 1;
    }

    for (const p of activePings) {
      const leaf = state.nodes[p.leafId];
      if (!leaf) continue;
      const pPos = gridToWorld(p.x, p.y, state.mapId, 0.35);
      if (leaf.status === 'overloaded') {
        let localCount = 0;
        for (const did of leaf.driverIds) {
          if (localCount >= 10) break;
          const drv = driverById.get(did);
          if (!drv) continue;
          const dPos = gridToWorld(drv.x, drv.y, state.mapId, 0.25);
          coralIdx = pushSeg(coralWebPool, coralIdx, pPos, dPos);
          localCount++;
        }
      } else if (leaf.status === 'empty_spillover') {
        const r = 0.75 + ((timeSec * 0.75) % 0.8);
        for (let a = 0; a < 4; a++) {
          const ang = (a * Math.PI) / 2 + (reducedMotion ? 0 : timeSec * 0.4);
          spillIdx = pushSeg(spilloverPool, spillIdx, pPos, new THREE.Vector3(pPos.x + Math.cos(ang) * r, pPos.y, pPos.z + Math.sin(ang) * r));
        }
      }
    }

    for (const m of state.activeMatches) {
      const a = gridToWorld(m.x1, m.y1, state.mapId, m.style === 'batch' ? 0.7 : 0.48);
      const b = gridToWorld(m.x2, m.y2, state.mapId, m.style === 'batch' ? 0.7 : 0.48);
      if (m.style === 'batch') {
        const mid = a.clone().lerp(b, 0.5);
        mid.y += 0.75;
        goldIdx = pushSeg(goldBatchPool, goldIdx, a, mid);
        goldIdx = pushSeg(goldBatchPool, goldIdx, mid, b);
      } else {
        mintIdx = pushSeg(mintLaserPool, mintIdx, a, b);
      }
      if (beamCount < 64) {
        const dir = b.clone().sub(a);
        const len = Math.max(0.05, dir.length());
        const midPt = a.clone().lerp(b, 0.5);
        dummy.position.copy(midPt);
        dummy.rotation.set(0, -Math.atan2(dir.z, dir.x), 0);
        const fade = Math.max(0.28, m.ttlMs / Math.max(1, m.maxTtlMs));
        dummy.scale.set(len, 1, (m.style === 'batch' ? 1.6 : 1.1) * fade);
        dummy.updateMatrix();
        beamMesh.setMatrixAt(beamCount, dummy.matrix);
        colorTmp.set(m.style === 'batch' ? '#f7c948' : '#22e3b8');
        beamMesh.setColorAt(beamCount, colorTmp);
        beamCount++;
      }
    }
    beamMesh.count = beamCount;
    beamMesh.instanceMatrix.needsUpdate = true;
    if (beamMesh.instanceColor) beamMesh.instanceColor.needsUpdate = true;

    for (const [pool, count] of [
      [coralWebPool, coralIdx], [mintLaserPool, mintIdx], [goldBatchPool, goldIdx], [spilloverPool, spillIdx]
    ]) {
      pool.geo.attributes.position.needsUpdate = true;
      pool.geo.setDrawRange(0, count * 2);
      if (pool.dashed && count > 0) pool.lines.computeLineDistances();
    }

    const now = performance.now();
    while (popQueue.length && popQueue[0].expiresAt <= now) popQueue.shift().el.remove();

    syncOverlayPills(state);
    composer.render();
  }

  return {
    render,
    resize,
    spawnPopText,
    toggleCameraView() {
      const order = ['aerial', 'skyline', 'flyover'];
      const next = order[(order.indexOf(cameraPreset) + 1) % order.length];
      applyCameraPreset(next, false);
      return next;
    },
    setFocusedLeaf(leafId) { focusedLeafId = leafId; },
    setReducedMotion(flag) { reducedMotion = Boolean(flag); },
    getDrawCalls() { return renderer.info.render.calls; },
    dispose() {
      window.removeEventListener('resize', resize);
      controls.dispose();
      disposeGroup(mapGroup);
      disposeGroup(gridGroup);
      renderer.dispose();
    }
  };
}
