// Triple Point (SEV-2) · Desktop-First AAA Three.js 3D Citadel Engine
// Features: 2K Poly Haven PBR Materials, 2K Night HDRI, Selective UnrealBloomPass Post-Processing,
// 5 Architectural Wings, 4 Physical Collidable Animated Security Gates, Live 3D Market Ticker Wall,
// Holographic Global Network Globe, Midnight Rain & Financial Skyline, Executive Human Rigs & Vector Compass Dart.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const TEXTURE_SETS = {
  marble: {
    diff: '/sev2/assets/textures/marble_diff.jpg',
    nor: '/sev2/assets/textures/marble_nor.jpg',
    rough: '/sev2/assets/textures/marble_rough.jpg'
  },
  granite: {
    diff: '/sev2/assets/textures/granite_diff.jpg',
    nor: '/sev2/assets/textures/granite_nor.jpg',
    rough: '/sev2/assets/textures/granite_rough.jpg'
  },
  titanium: {
    diff: '/sev2/assets/textures/titanium_diff.jpg',
    nor: '/sev2/assets/textures/titanium_nor.jpg',
    rough: '/sev2/assets/textures/titanium_rough.jpg'
  },
  concrete: {
    diff: '/sev2/assets/textures/concrete_diff.jpg',
    nor: '/sev2/assets/textures/concrete_nor.jpg',
    rough: '/sev2/assets/textures/concrete_rough.jpg'
  }
};

const HDRI_NIGHT_URL = '/sev2/assets/hdri/citadel_night_2k.hdr';
const MODEL_URLS = {
  car: '/sev1/assets/models/car_hd.glb',
  sculptureAbstract: '/sev1/assets/models/sculpture_abstract.glb',
  sculptureGlass: '/sev1/assets/models/sculpture_glass.glb'
};

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
const lerpAngle = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;

function buildExecutiveHumanRig({ id = '', appearance = {}, phaseOffset = 0 } = {}) {
  const isFemale = appearance.gender === 'female';
  const skinColor = appearance.skinColor || '#d4a373';
  const hairColor = appearance.hairColor || '#1e1b18';
  const jacketColor = appearance.jacketColor || '#1e293b';
  const shirtColor = appearance.outfitColor || '#e2e8f0';
  const accentColor = appearance.accentColor || '#fbbf24';

  const root = new THREE.Group();

  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.44, 24),
    new THREE.MeshBasicMaterial({ color: 0x020617, transparent: true, opacity: 0.36, depthWrite: false })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.015;
  root.add(shadow);

  const ringMat = new THREE.MeshBasicMaterial({
    color: accentColor,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.0,
    depthWrite: false
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.50, 0.59, 36), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.022;
  root.add(ring);

  const skinMat = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.68, metalness: 0.0 });
  const hairMat = new THREE.MeshStandardMaterial({ color: hairColor, roughness: 0.62, metalness: 0.05 });
  const jacketMat = new THREE.MeshStandardMaterial({ color: jacketColor, roughness: 0.52, metalness: 0.12 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: shirtColor, roughness: 0.65, metalness: 0.04 });
  const trouserMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.62, metalness: 0.08 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.38, metalness: 0.2 });
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    emissive: accentColor,
    emissiveIntensity: 0.45,
    roughness: 0.3,
    metalness: 0.4
  });

  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const makeLeg = (xOff) => {
    const hip = new THREE.Group();
    hip.position.set(xOff, 0.88, 0);
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.078, 0.44, 14), trouserMat);
    thigh.position.y = -0.22;
    thigh.castShadow = true;
    hip.add(thigh);
    const knee = new THREE.Group();
    knee.position.y = -0.44;
    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.074, 0.06, 0.38, 12), trouserMat);
    shin.position.y = -0.19;
    shin.castShadow = true;
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.075, 0.24), shoeMat);
    shoe.position.set(0, -0.40, 0.05);
    knee.add(shin, shoe);
    hip.add(knee);
    bodyPivot.add(hip);
    return { hip, knee };
  };
  const leftLeg = makeLeg(-0.11);
  const rightLeg = makeLeg(0.11);

  const torso = new THREE.Group();
  torso.position.y = 0.88;
  bodyPivot.add(torso);

  const shoulderW = isFemale ? 0.38 : 0.44;
  const jacket = new THREE.Mesh(new THREE.CylinderGeometry(shoulderW * 0.5, shoulderW * 0.42, 0.62, 16), jacketMat);
  jacket.scale.set(1.0, 1.0, 0.62);
  jacket.position.y = 0.31;
  jacket.castShadow = true;
  torso.add(jacket);

  // Crisp inner shirt V-front & security lanyard badge
  const shirtFront = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.42, 0.04), shirtMat);
  shirtFront.position.set(0, 0.36, 0.13);
  torso.add(shirtFront);

  const tieOrScarf = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.34, 0.045), accentMat);
  tieOrScarf.position.set(0, 0.34, 0.142);
  torso.add(tieOrScarf);

  const badge = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.085, 0.015), accentMat);
  badge.position.set(0.11, 0.32, 0.155);
  torso.add(badge);

  const makeArm = (xOff) => {
    const arm = new THREE.Group();
    arm.position.set(xOff, 0.56, 0);
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.052, 0.30, 12), jacketMat);
    upper.position.y = -0.15;
    upper.castShadow = true;
    arm.add(upper);
    const elbow = new THREE.Group();
    elbow.position.y = -0.30;
    const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.050, 0.042, 0.26, 12), jacketMat);
    fore.position.y = -0.13;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 10), skinMat);
    hand.position.y = -0.28;
    elbow.add(fore, hand);
    arm.add(elbow);
    torso.add(arm);
    return { arm, elbow };
  };
  const leftArm = makeArm(-(shoulderW * 0.5 + 0.055));
  const rightArm = makeArm(shoulderW * 0.5 + 0.055);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.065, 0.10, 12), skinMat);
  neck.position.y = 0.65;
  torso.add(neck);

  const headPivot = new THREE.Group();
  headPivot.position.y = 0.78;
  torso.add(headPivot);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.138, 18, 16), skinMat);
  head.scale.set(0.95, 1.06, 0.98);
  head.castShadow = true;
  headPivot.add(head);

  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
  for (const ex of [-0.044, 0.044]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.015, 8, 8), eyeMat);
    eye.position.set(ex, 0.018, 0.125);
    headPivot.add(eye);
  }

  // Sculpted Hair
  const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.146, 16, 14), hairMat);
  hairCap.scale.set(0.98, 0.85, 1.02);
  hairCap.position.set(0, 0.045, -0.018);
  headPivot.add(hairCap);
  if (isFemale) {
    const hairBack = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.135, 0.22, 14), hairMat);
    hairBack.position.set(0, -0.05, -0.055);
    headPivot.add(hairBack);
  }

  let mode = 'idle';
  let clock = phaseOffset || 0;
  let phase = phaseOffset || 0;
  let blend = 0;

  const update = (dt) => {
    clock += dt;
    const target = mode === 'run' ? 1.5 : mode === 'walk' ? 1.0 : 0.0;
    blend += (target - blend) * Math.min(1, dt * 10);
    if (blend > 0.02) phase += dt * (mode === 'run' ? 8.6 : 5.8);
    const s = Math.sin(phase);
    const c = Math.cos(phase);
    const amp = Math.min(1.3, blend);

    bodyPivot.position.y = Math.abs(s) * 0.036 * amp + Math.sin(clock * 2.0) * 0.008 * (1 - Math.min(1, amp));
    torso.rotation.x = amp * 0.08 + Math.sin(clock * 1.4) * 0.01;
    torso.rotation.y = -s * 0.07 * amp + Math.sin(clock * 0.8) * 0.03 * (1 - Math.min(1, amp));

    leftLeg.hip.rotation.x = -s * 0.54 * amp;
    rightLeg.hip.rotation.x = s * 0.54 * amp;
    leftLeg.knee.rotation.x = Math.max(0, c) * 0.6 * amp + 0.03;
    rightLeg.knee.rotation.x = Math.max(0, -c) * 0.6 * amp + 0.03;

    leftArm.arm.rotation.x = s * 0.44 * amp + Math.sin(clock * 1.3) * 0.025;
    rightArm.arm.rotation.x = -s * 0.44 * amp - Math.sin(clock * 1.3) * 0.025;
    leftArm.elbow.rotation.x = -0.18 - Math.max(0, -s) * 0.34 * amp;
    rightArm.elbow.rotation.x = -0.18 - Math.max(0, s) * 0.34 * amp;

    headPivot.rotation.y = Math.sin(clock * 0.7) * 0.06 * (1 - Math.min(1, amp));
  };

  update(0.016);

  return {
    root,
    ringMat,
    update,
    setLocomotion(nextMode) {
      mode = nextMode === 'run' || nextMode === 'walk' ? nextMode : 'idle';
    }
  };
}

export function createCitadelWorld({
  container,
  labelLayer,
  cast = [],
  stations = [],
  gates = [],
  onInteract = () => {},
  onLockedGateBump = () => {},
  onFootstep = () => {},
  onWingChange = () => {}
}) {
  const state = {
    webgl: true,
    disposed: false,
    paused: false,
    graphicsPreset: 'ultra',
    unlockedGates: new Set(),
    guidedTargetId: null,
    currentWingId: 'wing_0_atrium',
    keys: new Set(),
    joystick: { dx: 0, dz: 0 },
    player: { x: 0, y: 0, z: 21.5, yaw: Math.PI, speed: 0, footstepTimer: 0 },
    camera: { yaw: 0, pitch: 0.34, distance: 8.6 },
    nearestInteractable: null,
    cinematic: null
  };

  let renderer = null;
  let composer = null;
  let bloomPass = null;
  let scene = null;
  let camera = null;
  let sunLight = null;
  let pmremGenerator = null;
  let fallbackCanvas = null;
  let fallbackCtx = null;

  const loadedTextures = [];
  const interactables = [];
  const labelItems = [];
  const gateVisuals = new Map();
  const conduitMatsByGate = new Map();
  const burstParticles = [];
  const rainDrops = [];
  let globeGroup = null;
  let tickerCanvas = null;
  let tickerCtx = null;
  let tickerTexture = null;
  let tickerTimer = 0;
  let playerRig = null;
  let navArrowGroup = null;
  let navArrowYaw = 0;
  let beaconGroup = null;
  let beaconOuterMat = null;
  let beaconRingMat = null;
  let rafId = 0;

  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    if (renderer.shadowMap) {
      renderer.shadowMap.enabled = true;
      if (THREE.PCFSoftShadowMap !== undefined) renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    container.appendChild(renderer.domElement);
  } catch (_) {
    state.webgl = false;
    fallbackCanvas = document.createElement('canvas');
    fallbackCtx = fallbackCanvas.getContext('2d');
    container.appendChild(fallbackCanvas);
  }

  function registerLabel(id, text, badge, color, worldPosFn, extraClass = '') {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'world-label' + (extraClass ? ` ${extraClass}` : '');
    el.dataset.entityId = id;
    el.style.setProperty('--tag-color', color || '#fbbf24');
    el.innerHTML = `${badge ? `<span class="wl-badge">${badge}</span>` : ''}<span class="wl-name">${text}</span>`;
    el.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const target = interactables.find(it => it.id === id);
      if (target) {
        const d = Math.hypot(target.getPos().x - state.player.x, target.getPos().z - state.player.z);
        if (d <= target.radius + 4.5) onInteract(target);
      }
    });
    labelLayer.appendChild(el);
    const item = { id, el, worldPosFn, lastHidden: true, lastX: -999, lastY: -999 };
    el.style.display = 'none';
    labelItems.push(item);
    return item;
  }

  function buildSignTexture(title, subtitle, accentHex = '#fbbf24') {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 256;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#060a16';
      ctx.fillRect(0, 0, 1024, 256);
      ctx.strokeStyle = accentHex;
      ctx.lineWidth = 10;
      ctx.strokeRect(12, 12, 1000, 232);
      ctx.fillStyle = '#fffbeb';
      ctx.font = '900 62px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(title, 512, 104, 960);
      ctx.fillStyle = accentHex;
      ctx.font = '700 30px ui-monospace, monospace';
      ctx.fillText(subtitle, 512, 178, 960);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    loadedTextures.push(tex);
    return tex;
  }

  function updateMarketTickerCanvas(elapsed) {
    if (!tickerCtx || !tickerTexture) return;
    const ctx = tickerCtx;
    const w = tickerCanvas.width;
    const h = tickerCanvas.height;
    ctx.fillStyle = '#040814';
    ctx.fillRect(0, 0, w, h);

    // Subtle terminal grid
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 64) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }
    for (let y = 0; y < h; y += 64) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }

    // Top live FX & Crypto Strip
    const pairs = [
      ['GBP/USD', (1.2742 + Math.sin(elapsed * 0.9) * 0.0014).toFixed(4), '+0.42%', '#34d399'],
      ['EUR/GBP', (0.8548 + Math.cos(elapsed * 0.7) * 0.0009).toFixed(4), '-0.11%', '#fb7185'],
      ['GBP/JPY', (194.82 + Math.sin(elapsed * 1.1) * 0.18).toFixed(2), '+0.88%', '#34d399'],
      ['BTC/USD', (96420 + Math.sin(elapsed * 1.6) * 145).toFixed(0), '+2.14%', '#38bdf8'],
      ['TPS', `${Math.round(98400 + Math.sin(elapsed * 3.1) * 2400)}/s`, 'p99: 4.2ms', '#fbbf24']
    ];
    ctx.font = '800 28px ui-monospace, monospace';
    pairs.forEach(([sym, val, chg, col], i) => {
      const x = 32 + i * 200;
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(sym, x, 46);
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(val, x, 82);
      ctx.fillStyle = col;
      ctx.font = '700 20px ui-monospace, monospace';
      ctx.fillText(chg, x, 112);
      ctx.font = '800 28px ui-monospace, monospace';
    });

    // Live L2 Order Book Depth Bars (Bids left emerald, Asks right crimson)
    ctx.fillStyle = '#38bdf8';
    ctx.font = '800 22px ui-monospace, monospace';
    ctx.fillText('L2 ORDER BOOK DEPTH · PRICE-TIME PRIORITY MATCHING ENGINE', 32, 165);
    for (let row = 0; row < 7; row++) {
      const y = 192 + row * 40;
      const bidW = 140 + ((Math.sin(elapsed * 2.1 + row * 1.3) + 1) * 0.5) * 280;
      const askW = 140 + ((Math.cos(elapsed * 1.9 + row * 1.1) + 1) * 0.5) * 280;
      ctx.fillStyle = 'rgba(52, 211, 153, 0.34)';
      ctx.fillRect(490 - bidW, y, bidW, 28);
      ctx.fillStyle = '#34d399';
      ctx.fillRect(486, y, 4, 28);
      ctx.fillStyle = 'rgba(251, 113, 133, 0.34)';
      ctx.fillRect(534, y, askW, 28);
      ctx.fillStyle = '#fb7185';
      ctx.fillRect(534, y, 4, 28);
    }

    tickerTexture.needsUpdate = true;
  }

  function spawnGateSparkBurst(zPos) {
    if (!state.webgl || !scene) return;
    const geo = new THREE.OctahedronGeometry(0.11, 0);
    for (let i = 0; i < 28; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0x34d399 : 0xfbbf24,
        transparent: true,
        opacity: 1
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set((Math.random() - 0.5) * 8.5, 0.8 + Math.random() * 4.2, zPos);
      scene.add(mesh);
      burstParticles.push({
        mesh,
        vx: (Math.random() - 0.5) * 6.5,
        vy: 2.2 + Math.random() * 4.2,
        vz: (Math.random() - 0.5) * 5.0,
        life: 1.4 + Math.random() * 0.8,
        maxLife: 2.0
      });
    }
  }

  if (state.webgl) {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x040712);
    scene.fog = new THREE.FogExp2(0x050916, 0.0085);

    const w0 = container.clientWidth || window.innerWidth;
    const h0 = container.clientHeight || window.innerHeight;
    camera = new THREE.PerspectiveCamera(56, w0 / Math.max(1, h0), 0.15, 280);

    // Real-Time Selective UnrealBloomPass Post-Processing (safe fallback for stubbed tests!)
    try {
      if (typeof EffectComposer === 'function' && typeof RenderPass === 'function' && typeof UnrealBloomPass === 'function') {
        composer = new EffectComposer(renderer);
        composer.addPass(new RenderPass(scene, camera));
        bloomPass = new UnrealBloomPass(new THREE.Vector2(w0, h0), 0.42, 0.52, 0.82);
        composer.addPass(bloomPass);
        if (typeof OutputPass === 'function') composer.addPass(new OutputPass());
      }
    } catch (_) {
      composer = null;
      bloomPass = null;
    }

    // Lighting: 2K Night HDRI environment + Hemisphere + Soft Key Directional + 4 Wing Accent PointLights
    const texLoader = typeof THREE.TextureLoader === 'function' ? new THREE.TextureLoader() : null;
    const gltfLoader = typeof GLTFLoader === 'function' ? new GLTFLoader() : null;
    const rgbeLoader = typeof RGBELoader === 'function' ? new RGBELoader() : null;

    try {
      if (typeof THREE.PMREMGenerator === 'function') {
        pmremGenerator = new THREE.PMREMGenerator(renderer);
        pmremGenerator.compileEquirectangularShader?.();
        if (rgbeLoader) {
          if (THREE.HalfFloatType !== undefined) rgbeLoader.setDataType?.(THREE.HalfFloatType);
          rgbeLoader.load(HDRI_NIGHT_URL, (hdr) => {
            if (state.disposed) { hdr?.dispose?.(); return; }
            try {
              const envTarget = pmremGenerator.fromEquirectangular(hdr);
              hdr?.dispose?.();
              if (envTarget?.texture) scene.environment = envTarget.texture;
            } catch (_) { hdr?.dispose?.(); }
          }, undefined, () => {});
        }
      }
    } catch (_) {}

    const maxAniso = Math.min(16, renderer.capabilities?.getMaxAnisotropy?.() || 1);
    const makePbr = (key, rx, ry, fallbackColor, roughness = 0.55, metalness = 0.12, tint = 0xffffff) => {
      const mat = new THREE.MeshStandardMaterial({ color: fallbackColor, roughness, metalness, envMapIntensity: 1.15 });
      const urls = TEXTURE_SETS[key];
      if (!texLoader || !urls) return mat;
      const cfg = (tex, srgb) => {
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat?.set?.(rx, ry);
        tex.anisotropy = maxAniso;
        tex.colorSpace = srgb ? THREE.SRGBColorSpace : (THREE.NoColorSpace ?? '');
        loadedTextures.push(tex);
      };
      texLoader.load(urls.diff, (t) => { if (state.disposed) { t.dispose?.(); return; } cfg(t, true); mat.map = t; mat.color?.setHex?.(tint); mat.needsUpdate = true; }, undefined, () => {});
      texLoader.load(urls.nor, (t) => { if (state.disposed) { t.dispose?.(); return; } cfg(t, false); mat.normalMap = t; mat.needsUpdate = true; }, undefined, () => {});
      texLoader.load(urls.rough, (t) => { if (state.disposed) { t.dispose?.(); return; } cfg(t, false); mat.roughnessMap = t; mat.needsUpdate = true; }, undefined, () => {});
      return mat;
    };

    const marbleMat = makePbr('marble', 6, 8, 0x1e2538, 0.24, 0.14, 0xd8e2f0);
    const graniteMat = makePbr('granite', 8, 12, 0x151c2e, 0.36, 0.18, 0xc7d2e4);
    const titaniumMat = makePbr('titanium', 6, 6, 0x263449, 0.32, 0.62, 0xcbd5e1);
    const concreteMat = makePbr('concrete', 4, 6, 0x283142, 0.72, 0.08, 0xb8c4d4);
    const goldTrimMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0x78350f, emissiveIntensity: 0.28, metalness: 0.85, roughness: 0.22 });
    const glassWallMat = new THREE.MeshStandardMaterial({ color: 0x1e3a5f, transparent: true, opacity: 0.22, metalness: 0.85, roughness: 0.1 });

    const hemi = new THREE.HemisphereLight(0x93c5fd, 0x1e1b2e, 0.85);
    scene.add(hemi);

    sunLight = new THREE.DirectionalLight(0xffe4b5, 1.35);
    sunLight.position.set(18, 34, 24);
    sunLight.castShadow = true;
    if (sunLight.shadow) {
      sunLight.shadow.mapSize?.set?.(2048, 2048);
      if (sunLight.shadow.camera) {
        sunLight.shadow.camera.left = -28;
        sunLight.shadow.camera.right = 28;
        sunLight.shadow.camera.top = 36;
        sunLight.shadow.camera.bottom = -100;
        sunLight.shadow.camera.near = 2;
        sunLight.shadow.camera.far = 160;
      }
    }
    scene.add(sunLight);

    // Strategic dramatic wing spotlights/point lights (capped to 5 across the 120m Citadel!)
    const wingLights = [
      [0, 8.5, 17.5, 0xfde68a, 4.2, 34],   // Wing 0 Atrium chandelier
      [0, 8.0, -7.0, 0xf59e0b, 4.0, 32],   // Wing 1 Bullion Vault amber
      [0, 8.5, -35.0, 0x38bdf8, 4.5, 34],  // Wing 2 Trading Pit electric cyan
      [0, 8.5, -62.0, 0xc084fc, 4.2, 34],  // Wing 3 Global Spire violet
      [0, 8.5, -85.0, 0xfbbf24, 5.2, 34]   // Wing 4 Triple Point Penthouse warm gold
    ];
    for (const [lx, ly, lz, col, inten, dist] of wingLights) {
      const pl = new THREE.PointLight(col, inten, dist, 1.4);
      pl.position.set(lx, ly, lz);
      scene.add(pl);
    }

    // -----------------------------------------------------------------------
    // 1. ARCHITECTURAL FLOORS ACROSS ALL 5 WINGS (z = +32 down to -96)
    // -----------------------------------------------------------------------
    const addFloor = (zCenter, len, mat) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(29, 0.3, len), mat);
      m.position.set(0, -0.15, zCenter);
      m.receiveShadow = true;
      scene.add(m);
    };
    addFloor(20.0, 25.0, marbleMat);   // Wing 0 Atrium + Exterior Glass Portico
    addFloor(-6.5, 28.0, titaniumMat); // Wing 1 Double-Entry Bullion Vault
    addFloor(-34.5, 28.0, graniteMat); // Wing 2 HFT Exchange Trading Pit
    addFloor(-61.5, 26.0, graniteMat); // Wing 3 Fraud & Global DR Spire
    addFloor(-85.0, 21.0, marbleMat);  // Wing 4 Triple Point Bar-Raiser Penthouse

    // Architectural Ribbed Ceiling Arches + Floor-to-Ceiling Panoramic Glass Curtain Walls
    for (let z = 24; z >= -92; z -= 11.5) {
      for (const sx of [-14.2, 14.2]) {
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.95, 11.5, 0.95), concreteMat);
        col.position.set(sx, 5.75, z);
        scene.add(col);
        const trim = new THREE.Mesh(new THREE.BoxGeometry(0.14, 11.2, 0.14), goldTrimMat);
        trim.position.set(sx + (sx < 0 ? 0.52 : -0.52), 5.6, z);
        scene.add(trim);
      }
      const beam = new THREE.Mesh(new THREE.BoxGeometry(29.4, 0.75, 0.85), titaniumMat);
      beam.position.set(0, 11.3, z);
      scene.add(beam);
      // Warm architectural ceiling light bar (bloom-reactive!)
      const stripCol = z > 7 ? 0xfde68a : z > -21 ? 0xf59e0b : z > -49 ? 0x38bdf8 : z > -75 ? 0xc084fc : 0xfbbf24;
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(12.0, 0.12, 0.18),
        new THREE.MeshBasicMaterial({ color: stripCol })
      );
      strip.position.set(0, 10.86, z);
      scene.add(strip);
    }

    // Panoramic Side Glass Walls & End Wall overlooking the Triple Point Midnight Skyline
    for (const sx of [-14.6, 14.6]) {
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(124, 11.5), glassWallMat);
      glass.position.set(sx, 5.75, -34);
      glass.rotation.y = sx < 0 ? Math.PI / 2 : -Math.PI / 2;
      scene.add(glass);
    }
    const backGlass = new THREE.Mesh(new THREE.PlaneGeometry(29.2, 11.5), glassWallMat);
    backGlass.position.set(0, 5.75, -95.2);
    scene.add(backGlass);

    // Midnight Triple Point Financial Skyline Silhouettes + Glowing Tower Windows outside glass!
    const towerMat = new THREE.MeshStandardMaterial({ color: 0x090f1f, roughness: 0.7, metalness: 0.4 });
    const skylineCoords = [
      [-32, 10, 8, 42, 8], [-38, -22, 10, 58, 10], [-30, -56, 9, 48, 9], [-36, -92, 11, 64, 11],
      [34, 8, 9, 46, 9], [38, -26, 11, 62, 11], [32, -60, 8, 50, 8], [35, -94, 10, 68, 10],
      [-14, -124, 12, 74, 12], [2, -132, 14, 86, 14], [18, -122, 11, 68, 11]
    ];
    skylineCoords.forEach(([tx, tz, tw, th, td], idx) => {
      const tower = new THREE.Mesh(new THREE.BoxGeometry(tw, th, td), towerMat);
      tower.position.set(tx, th * 0.5 - 12, tz);
      scene.add(tower);
      const crown = new THREE.Mesh(
        new THREE.BoxGeometry(tw + 0.3, 0.45, td + 0.3),
        new THREE.MeshBasicMaterial({ color: idx % 3 === 0 ? 0xfbbf24 : idx % 3 === 1 ? 0x38bdf8 : 0xa855f7 })
      );
      crown.position.set(tx, th - 12.2, tz);
      scene.add(crown);
    });

    // Atmospheric Midnight Rain Streaks falling outside the panoramic glass walls
    const rainMat = new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.34 });
    const rainGeo = new THREE.BoxGeometry(0.03, 1.35, 0.03);
    for (let i = 0; i < 65; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const drop = new THREE.Mesh(rainGeo, rainMat);
      drop.position.set(side * (16.2 + Math.random() * 6), Math.random() * 14, 24 - Math.random() * 120);
      drop.rotation.z = 0.08;
      scene.add(drop);
      rainDrops.push({ mesh: drop, speed: 12 + Math.random() * 7 });
    }

    // -----------------------------------------------------------------------
    // 2. SIGNATURE ARCHITECTURAL SET PIECES PER WING
    // -----------------------------------------------------------------------
    // Overhead Glowing Wing Marquee Signs
    const addWingMarquee = (z, title, sub, accent) => {
      const sign = new THREE.Mesh(
        new THREE.PlaneGeometry(8.8, 2.2),
        new THREE.MeshBasicMaterial({ map: buildSignTexture(title, sub, accent), side: THREE.DoubleSide })
      );
      sign.position.set(0, 8.6, z);
      scene.add(sign);
    };
    addWingMarquee(11.0, '🌧️ PUNE MONSOON ATRIUM', 'WING 0 · API GATEWAY & TRIAGE', '#fbbf24');
    addWingMarquee(-16.0, '🌁 SAN FRANCISCO FOG LEDGER VAULT', 'WING 1 · MULTI-CURRENCY LEDGER & LLD', '#f59e0b');
    addWingMarquee(-44.0, '🗽 NEW YORK STEAM TRADING PIT', 'WING 2 · MATCHING ENGINE & LATENCY', '#38bdf8');
    addWingMarquee(-70.0, '🌐 THREE-CITY FRAUD & GLOBAL DR SPIRE', 'WING 3 · RISK GRAPHS & RPO=0 FAILOVER', '#c084fc');
    addWingMarquee(-91.5, '🏆 TRIPLE POINT PENTHOUSE', 'WING 4 · STAFF BAR-RAISER SANCTUARY', '#34d399');

    // Wing 0 Hero Plinth + Glass Sculpture + Spotlighted Arrival Sedan outside South Portico
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 2.1, 0.9, 28), marbleMat);
    plinth.position.set(0, 0.45, 16.5);
    const plinthRing = new THREE.Mesh(new THREE.TorusGeometry(1.9, 0.05, 10, 36), goldTrimMat);
    plinthRing.rotation.x = Math.PI / 2;
    plinthRing.position.set(0, 0.92, 16.5);
    scene.add(plinth, plinthRing);

    const loadGlbCentered = (url, x, y, z, targetH, rotY = 0) => {
      if (!gltfLoader) return;
      gltfLoader.load(url, (gltf) => {
        if (state.disposed || !gltf?.scene) return;
        const root = gltf.scene.clone(true);
        const box = new THREE.Box3().setFromObject(root);
        const size = new THREE.Vector3();
        box.getSize(size);
        const scale = targetH / Math.max(0.01, size.y);
        root.scale.setScalar(scale);
        const b2 = new THREE.Box3().setFromObject(root);
        const c2 = new THREE.Vector3();
        b2.getCenter(c2);
        root.position.set(x - c2.x, y - b2.min.y, z - c2.z);
        root.rotation.y = rotY;
        scene.add(root);
      }, undefined, () => {});
    };
    loadGlbCentered(MODEL_URLS.sculptureGlass, 0, 0.92, 16.5, 2.6, 0.4);
    loadGlbCentered(MODEL_URLS.car, 0, 0.02, 28.0, 1.52, Math.PI * 0.14);
    loadGlbCentered(MODEL_URLS.sculptureAbstract, 0, 0.05, -89.5, 2.8, 0);

    // Wing 1 Illuminated Stacked Gold Bullion Cages (side alcoves x = ±11.2)
    const goldBarMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.92, roughness: 0.18, emissive: 0x78350f, emissiveIntensity: 0.25 });
    for (const sx of [-11.2, 11.2]) {
      for (const bz of [-3.5, -11.5]) {
        const cage = new THREE.Group();
        cage.position.set(sx, 0, bz);
        const base = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.5, 4.4), titaniumMat);
        base.position.y = 0.25;
        cage.add(base);
        for (let row = 0; row < 3; row++) {
          for (let col = 0; col < 4; col++) {
            const ingot = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.26, 0.85), goldBarMat);
            ingot.position.set(-0.6 + (row % 2) * 0.4, 0.65 + row * 0.28, -1.4 + col * 0.92);
            cage.add(ingot);
          }
        }
        const aura = new THREE.Mesh(
          new THREE.BoxGeometry(3.4, 2.6, 4.6),
          new THREE.MeshBasicMaterial({ color: 0xf59e0b, wireframe: true, transparent: true, opacity: 0.28 })
        );
        aura.position.y = 1.4;
        cage.add(aura);
        scene.add(cage);
      }
    }

    // Wing 2 Giant Curved Live 3D Market Ticker & L2 Order Book Wall
    tickerCanvas = document.createElement('canvas');
    tickerCanvas.width = 1024;
    tickerCanvas.height = 512;
    tickerCtx = tickerCanvas.getContext('2d');
    tickerTexture = new THREE.CanvasTexture(tickerCanvas);
    tickerTexture.colorSpace = THREE.SRGBColorSpace;
    loadedTextures.push(tickerTexture);
    updateMarketTickerCanvas(0);

    for (const side of [-1, 1]) {
      const wall = new THREE.Mesh(
        new THREE.PlaneGeometry(14.5, 5.2),
        new THREE.MeshBasicMaterial({ map: tickerTexture })
      );
      wall.position.set(side * 12.8, 4.2, -35.0);
      wall.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
      scene.add(wall);
    }
    // Trading Pit Desks with Glowing Multi-Monitor Arrays
    for (const dx of [-7.5, 7.5]) {
      for (const dz of [-29.0, -39.5]) {
        const desk = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.85, 1.3), titaniumMat);
        desk.position.set(dx, 0.425, dz);
        scene.add(desk);
        for (const mx of [-1.1, 0, 1.1]) {
          const mon = new THREE.Mesh(
            new THREE.BoxGeometry(0.85, 0.52, 0.06),
            new THREE.MeshBasicMaterial({ color: mx === 0 ? 0x38bdf8 : 0x34d399 })
          );
          mon.position.set(dx + mx, 1.15, dz);
          scene.add(mon);
        }
      }
    }

    // Wing 3 Centerpiece Floating Rotating 3D Holographic Global Network Globe (US-East <-> EU <-> AP!)
    globeGroup = new THREE.Group();
    globeGroup.position.set(0, 3.6, -62.0);
    const globeCore = new THREE.Mesh(
      new THREE.SphereGeometry(2.15, 24, 18),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, wireframe: true, transparent: true, opacity: 0.48 })
    );
    const globeInner = new THREE.Mesh(
      new THREE.SphereGeometry(1.95, 20, 14),
      new THREE.MeshStandardMaterial({ color: 0x0c1b3a, emissive: 0x1e3a8a, emissiveIntensity: 0.45, roughness: 0.3, transparent: true, opacity: 0.72 })
    );
    const orbit1 = new THREE.Mesh(new THREE.TorusGeometry(2.85, 0.035, 10, 64), new THREE.MeshBasicMaterial({ color: 0xa855f7 }));
    orbit1.rotation.x = 1.1;
    const orbit2 = new THREE.Mesh(new THREE.TorusGeometry(3.25, 0.028, 10, 64), new THREE.MeshBasicMaterial({ color: 0x34d399 }));
    orbit2.rotation.y = 0.8;
    orbit2.rotation.x = 0.4;
    globeGroup.add(globeInner, globeCore, orbit1, orbit2);
    scene.add(globeGroup);

    // -----------------------------------------------------------------------
    // 3. FOUR PHYSICAL COLLIDABLE ANIMATED SECURITY GATES + FLOOR CONDUITS
    // -----------------------------------------------------------------------
    const gateZSegments = [
      { id: 'gate_1_perimeter', zFrom: 20, zTo: 7.5 },
      { id: 'gate_2_vault', zFrom: 6, zTo: -20.5 },
      { id: 'gate_3_airlock', zFrom: -22, zTo: -48.5 },
      { id: 'gate_4_penthouse', zFrom: -50, zTo: -74.5 }
    ];

    for (const seg of gateZSegments) {
      const cMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e });
      conduitMatsByGate.set(seg.id, cMat);
      const len = Math.abs(seg.zFrom - seg.zTo);
      const midZ = (seg.zFrom + seg.zTo) * 0.5;
      for (const cx of [-2.4, 2.4]) {
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, len), cMat);
        strip.position.set(cx, 0.02, midZ);
        scene.add(strip);
      }
    }

    for (const gate of gates) {
      const gGroup = new THREE.Group();
      gGroup.position.set(0, 0, gate.z);

      // Massive Architectural Security Bulkhead Frame spanning the 28m hall with an 8.6m central gateway
      for (const sx of [-9.4, 9.4]) {
        const sideWall = new THREE.Mesh(new THREE.BoxGeometry(10.2, 10.6, 1.3), titaniumMat);
        sideWall.position.set(sx, 5.3, 0);
        gGroup.add(sideWall);
      }
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(9.4, 4.4, 1.5), titaniumMat);
      lintel.position.set(0, 8.4, 0);
      gGroup.add(lintel);

      const statusBarMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e });
      const statusBar = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.24, 1.62), statusBarMat);
      statusBar.position.set(0, 6.28, 0);
      gGroup.add(statusBar);

      let leftDoor = null;
      let rightDoor = null;
      let vaultWheel = null;
      const lasers = [];
      const bridgePlanks = [];

      if (gate.style === 'laser_curtain') {
        for (let b = 0; b < 5; b++) {
          const lMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e, transparent: true, opacity: 0.92 });
          const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 8.6, 12), lMat);
          beam.rotation.z = Math.PI / 2;
          beam.position.set(0, 0.95 + b * 1.1, 0);
          gGroup.add(beam);
          lasers.push({ mesh: beam, mat: lMat });
        }
      } else if (gate.style === 'vault_wheel') {
        leftDoor = new THREE.Mesh(new THREE.BoxGeometry(4.4, 6.2, 0.72), titaniumMat);
        leftDoor.position.set(-2.2, 3.1, 0);
        rightDoor = new THREE.Mesh(new THREE.BoxGeometry(4.4, 6.2, 0.72), titaniumMat);
        rightDoor.position.set(2.2, 3.1, 0);
        gGroup.add(leftDoor, rightDoor);

        // Colossal 3D Titanium Spoked Vault Lock Wheel mounted on center seam
        vaultWheel = new THREE.Group();
        vaultWheel.position.set(0, 3.0, 0.56);
        const rim = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.14, 12, 36), goldTrimMat);
        vaultWheel.add(rim);
        for (let sp = 0; sp < 6; sp++) {
          const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 2.8, 10), goldTrimMat);
          spoke.rotation.z = (sp / 6) * Math.PI;
          vaultWheel.add(spoke);
        }
        gGroup.add(vaultWheel);
      } else {
        const doorMat = gate.style === 'executive_glass'
          ? new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0x78350f, emissiveIntensity: 0.22, transparent: true, opacity: 0.76, metalness: 0.4, roughness: 0.15 })
          : titaniumMat;
        leftDoor = new THREE.Mesh(new THREE.BoxGeometry(4.4, 6.2, 0.48), doorMat);
        leftDoor.position.set(-2.2, 3.1, 0);
        rightDoor = new THREE.Mesh(new THREE.BoxGeometry(4.4, 6.2, 0.48), doorMat);
        rightDoor.position.set(2.2, 3.1, 0);
        gGroup.add(leftDoor, rightDoor);

        if (gate.style === 'twin_airlock') {
          for (let p = 0; p < 5; p++) {
            const pMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.0 });
            const plank = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.08, 1.15), pMat);
            plank.position.set(0, 0.06, -1.8 - p * 1.4);
            gGroup.add(plank);
            bridgePlanks.push({ mesh: plank, mat: pMat });
          }
        }
      }

      scene.add(gGroup);
      const lbl = registerLabel(
        gate.id,
        `🔒 ${gate.name}`,
        'LOCKED',
        '#fb7185',
        () => ({ x: 0, y: 5.2, z: gate.z + 0.8 }),
        'is-locked-gate'
      );
      gateVisuals.set(gate.id, {
        gate,
        group: gGroup,
        statusBarMat,
        leftDoor,
        rightDoor,
        vaultWheel,
        lasers,
        bridgePlanks,
        label: lbl,
        openProgress: 0
      });
    }

    // -----------------------------------------------------------------------
    // 4. INTERACTIVE STATIONS + REALISTIC EXECUTIVE HUMAN NPCs + PLAYER
    // -----------------------------------------------------------------------
    for (const st of stations) {
      const sGroup = new THREE.Group();
      sGroup.position.set(st.position.x, 0, st.position.z);

      const pedestal = new THREE.Mesh(new THREE.BoxGeometry(1.45, 1.15, 0.9), titaniumMat);
      pedestal.position.y = 0.575;
      pedestal.castShadow = true;
      const screenMat = new THREE.MeshBasicMaterial({ color: st.markerColor || 0x38bdf8 });
      const screen = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.78, 0.08), screenMat);
      screen.position.set(0, 1.56, 0);
      screen.rotation.x = -0.18;

      const haloMat = new THREE.MeshBasicMaterial({ color: st.markerColor || 0x38bdf8, side: THREE.DoubleSide, transparent: true, opacity: 0.48, depthWrite: false });
      const halo = new THREE.Mesh(new THREE.RingGeometry(1.05, 1.25, 36), haloMat);
      halo.rotation.x = -Math.PI / 2;
      halo.position.y = 0.028;

      sGroup.add(pedestal, screen, halo);
      scene.add(sGroup);

      const badgeText = st.kind === 'coding' ? 'PYTHON' : st.kind === 'chaos_lab' ? 'CHAOS LAB' : st.kind === 'trivia' ? 'TRIAGE' : 'DOSSIER';
      const lbl = registerLabel(st.id, st.name, badgeText, st.markerColor, () => ({ x: st.position.x, y: 2.38, z: st.position.z }));
      interactables.push({
        id: st.id,
        type: 'station',
        data: st,
        radius: 3.1,
        prompt: `${st.kind === 'coding' ? '🐍' : st.kind === 'chaos_lab' ? '🔥' : '⚡'} ${st.promptLabel || st.name}`,
        getPos: () => st.position,
        setHighlight: (on) => {
          lbl.el.classList.toggle('is-near', on);
          haloMat.opacity = on ? 0.92 : 0.42;
        }
      });
    }

    cast.forEach((npc, idx) => {
      const rig = buildExecutiveHumanRig({ id: npc.id, appearance: npc.appearance || npc, phaseOffset: idx * 1.1 });
      rig.root.position.set(npc.position.x, 0, npc.position.z);
      rig.root.rotation.y = npc.facingYaw ?? 0;
      scene.add(rig.root);

      const lbl = registerLabel(npc.id, npc.name, npc.badge, npc.accentColor, () => ({ x: npc.position.x, y: 2.08, z: npc.position.z }));
      interactables.push({
        id: npc.id,
        type: 'npc',
        data: npc,
        rig,
        radius: 3.1,
        prompt: `💬 Interview with ${npc.name} (${npc.badge})`,
        getPos: () => npc.position,
        setHighlight: (on) => {
          lbl.el.classList.toggle('is-near', on);
          rig.ringMat.opacity = on ? 0.85 : 0.0;
        }
      });
    });

    // Player Executive Avatar
    playerRig = buildExecutiveHumanRig({
      id: 'player',
      appearance: { gender: 'male', skinColor: '#c68642', hairColor: '#111827', jacketColor: '#0f172a', outfitColor: '#e2e8f0', accentColor: '#38bdf8' }
    });
    playerRig.root.position.set(state.player.x, 0, state.player.z);
    playerRig.root.rotation.y = state.player.yaw;
    scene.add(playerRig.root);

    // Sleek 512x512 Anti-Aliased Vector Gold-to-Coral Ground Navigation Dart
    navArrowGroup = new THREE.Group();
    navArrowGroup.visible = false;
    const nc = document.createElement('canvas');
    nc.width = 512; nc.height = 512;
    const nctx = nc.getContext('2d');
    if (nctx) {
      const halo = nctx.createRadialGradient(256, 260, 24, 256, 260, 210);
      halo.addColorStop(0, 'rgba(251, 146, 60, 0.34)');
      halo.addColorStop(0.55, 'rgba(244, 63, 94, 0.14)');
      halo.addColorStop(1, 'rgba(244, 63, 94, 0)');
      nctx.fillStyle = halo;
      nctx.fillRect(0, 0, 512, 512);
      nctx.save();
      nctx.shadowColor = 'rgba(244, 63, 94, 0.55)';
      nctx.shadowBlur = 22;
      nctx.beginPath();
      nctx.moveTo(256, 72); nctx.lineTo(396, 396); nctx.lineTo(256, 326); nctx.lineTo(116, 396); nctx.closePath();
      const grad = nctx.createLinearGradient(256, 72, 256, 396);
      grad.addColorStop(0, '#fde68a'); grad.addColorStop(0.32, '#fb7185'); grad.addColorStop(1, '#e11d48');
      nctx.fillStyle = grad;
      nctx.fill();
      nctx.lineWidth = 10; nctx.lineJoin = 'round'; nctx.strokeStyle = 'rgba(255, 251, 235, 0.92)';
      nctx.stroke();
      nctx.restore();
    }
    const navTex = new THREE.CanvasTexture(nc);
    navTex.colorSpace = THREE.SRGBColorSpace;
    loadedTextures.push(navTex);
    const navMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.88, 0.88),
      new THREE.MeshBasicMaterial({ map: navTex, transparent: true, opacity: 0.96, depthWrite: false, side: THREE.DoubleSide })
    );
    navMesh.rotation.x = Math.PI / 2;
    navArrowGroup.add(navMesh);
    scene.add(navArrowGroup);

    // Vertical Golden Objective Beacon Beam
    beaconGroup = new THREE.Group();
    beaconGroup.visible = false;
    beaconOuterMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false });
    const beamMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.42, 10, 24, 1, true), beaconOuterMat);
    beamMesh.position.y = 5.0;
    beaconRingMat = new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.65, side: THREE.DoubleSide, depthWrite: false });
    const ringMesh = new THREE.Mesh(new THREE.RingGeometry(0.92, 1.12, 36), beaconRingMat);
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.position.y = 0.03;
    beaconGroup.add(beamMesh, ringMesh);
    scene.add(beaconGroup);
  } else {
    // Non-WebGL Headless Test Fallback Registration
    for (const st of stations) {
      const lbl = registerLabel(st.id, st.name, st.kind.toUpperCase(), st.markerColor, () => ({ x: st.position.x, y: 2, z: st.position.z }));
      interactables.push({
        id: st.id, type: 'station', data: st, radius: 3.2,
        prompt: st.promptLabel || st.name, getPos: () => st.position,
        setHighlight: (on) => lbl.el.classList.toggle('is-near', on)
      });
    }
    for (const npc of cast) {
      const lbl = registerLabel(npc.id, npc.name, npc.badge, npc.accentColor, () => ({ x: npc.position.x, y: 2, z: npc.position.z }));
      interactables.push({
        id: npc.id, type: 'npc', data: npc, radius: 3.2,
        prompt: `💬 ${npc.name}`, getPos: () => npc.position,
        setHighlight: (on) => lbl.el.classList.toggle('is-near', on)
      });
    }
  }

  // Input Handling (Desktop WASD + Shift Sprint + Drag Orbit + Scroll Zoom)
  const onKeyDown = (e) => {
    if (state.paused || (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName))) return;
    state.keys.add(e.code);
  };
  const onKeyUp = (e) => { state.keys.delete(e.code); };
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  let dragging = false;
  let lastPointer = { x: 0, y: 0 };
  const targetEl = renderer?.domElement || fallbackCanvas;
  const onPointerDown = (e) => {
    if (state.paused || state.cinematic) return;
    dragging = true;
    lastPointer = { x: e.clientX, y: e.clientY };
  };
  const onPointerMove = (e) => {
    if (!dragging || state.paused || state.cinematic) return;
    const dx = e.clientX - lastPointer.x;
    const dy = e.clientY - lastPointer.y;
    lastPointer = { x: e.clientX, y: e.clientY };
    state.camera.yaw -= dx * 0.0062;
    state.camera.pitch = clamp(state.camera.pitch + dy * 0.0044, 0.16, 0.96);
  };
  const onPointerUp = () => { dragging = false; };
  const onWheel = (e) => {
    if (state.paused || state.cinematic) return;
    state.camera.distance = clamp(state.camera.distance + e.deltaY * 0.0055, 5.2, 15.0);
  };
  targetEl?.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  targetEl?.addEventListener('wheel', onWheel, { passive: true });

  const onResize = () => {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    if (camera) { camera.aspect = w / Math.max(1, h); camera.updateProjectionMatrix(); }
    if (renderer) renderer.setSize(w, h);
    if (composer) composer.setSize(w, h);
    if (fallbackCanvas) { fallbackCanvas.width = w; fallbackCanvas.height = h; }
  };
  window.addEventListener('resize', onResize);
  onResize();

  // Enforce physical solid collision against Citadel glass walls + every LOCKED physical Security Gate!
  function constrainPosition(prevX, prevZ, nextX, nextZ) {
    let x = clamp(nextX, -13.1, 13.1);
    let z = clamp(nextZ, -93.4, 24.4);

    for (const gate of gates) {
      const isOpen = state.unlockedGates.has(gate.id);
      if (!isOpen) {
        // Hard locked barrier across entire width!
        if (prevZ >= gate.z + 0.9 && z < gate.z + 1.15) {
          z = gate.z + 1.15;
          onLockedGateBump(gate);
        }
      } else {
        // Gate unlocked: central 8.2m opening (|x| <= 4.1) is walkable, side bulkhead walls remain solid!
        if (Math.abs(z - gate.z) < 0.95 && Math.abs(x) > 4.0) {
          if (Math.abs(prevZ - gate.z) >= 0.95) z = prevZ;
          else x = clamp(x, -4.0, 4.0);
        }
      }
    }
    return { x, z };
  }

  function detectWing(z) {
    if (z > 7.5) return 'wing_0_atrium';
    if (z > -20.5) return 'wing_1_vault';
    if (z > -48.5) return 'wing_2_pit';
    if (z > -74.5) return 'wing_3_spire';
    return 'wing_4_penthouse';
  }

  function detectSurface(z) {
    if (z > 7.5 || z <= -74.5) return 'marble';
    if (z > -20.5) return 'steel';
    return 'glass';
  }

  function setUnlockedGates(gateIds) {
    state.unlockedGates = new Set(Array.isArray(gateIds) ? gateIds : []);
    for (const [gid, gv] of gateVisuals.entries()) {
      const open = state.unlockedGates.has(gid);
      const cMat = conduitMatsByGate.get(gid);
      if (cMat) cMat.color.setHex(open ? 0x34d399 : 0xf43f5e);
      gv.statusBarMat.color.setHex(open ? 0x34d399 : 0xf43f5e);
      gv.label.el.style.display = open ? 'none' : 'inline-flex';
      gv.label.lastHidden = open;
    }
  }

  function triggerGateUnlockCinematic(gateId, onDone) {
    const gv = gateVisuals.get(gateId);
    if (!gv) { onDone?.(); return; }
    state.unlockedGates.add(gateId);
    setUnlockedGates([...state.unlockedGates]);
    spawnGateSparkBurst(gv.gate.z);
    state.cinematic = {
      gateId,
      startedAt: performance.now() * 0.001,
      durationSec: 3.1,
      z: gv.gate.z,
      onDone
    };
  }

  function setGraphicsPreset(preset) {
    state.graphicsPreset = preset === 'high' || preset === 'fast' ? preset : 'ultra';
    if (!renderer) return;
    const dpr = state.graphicsPreset === 'ultra' ? 1.75 : state.graphicsPreset === 'high' ? 1.5 : 1.15;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dpr));
    if (renderer.shadowMap) renderer.shadowMap.enabled = state.graphicsPreset !== 'fast';
    if (sunLight) sunLight.castShadow = state.graphicsPreset !== 'fast';
  }

  const projVec = new THREE.Vector3();
  let prevTime = performance.now() * 0.001;

  function tick() {
    if (state.disposed) return;
    rafId = requestAnimationFrame(tick);
    const now = performance.now() * 0.001;
    const dt = Math.min(0.05, Math.max(0.001, now - prevTime));
    prevTime = now;

    // 1. Player Movement
    if (!state.paused && !state.cinematic) {
      let fwd = 0;
      let right = 0;
      if (state.keys.has('KeyW') || state.keys.has('ArrowUp')) fwd += 1;
      if (state.keys.has('KeyS') || state.keys.has('ArrowDown')) fwd -= 1;
      if (state.keys.has('KeyD') || state.keys.has('ArrowRight')) right += 1;
      if (state.keys.has('KeyA') || state.keys.has('ArrowLeft')) right -= 1;
      right += state.joystick.dx;
      fwd -= state.joystick.dz;

      const mag = Math.hypot(right, fwd);
      if (mag > 0.04) {
        const nr = right / Math.max(1, mag);
        const nf = fwd / Math.max(1, mag);
        const sprint = state.keys.has('ShiftLeft') || state.keys.has('ShiftRight');
        const spd = (sprint ? 10.6 : 7.0) * Math.min(1, mag);
        const sy = Math.sin(state.camera.yaw);
        const cy = Math.cos(state.camera.yaw);
        const vx = nr * cy - nf * sy;
        const vz = -nr * sy - nf * cy;
        const next = constrainPosition(state.player.x, state.player.z, state.player.x + vx * spd * dt, state.player.z + vz * spd * dt);
        state.player.x = next.x;
        state.player.z = next.z;
        state.player.yaw = lerpAngle(state.player.yaw, Math.atan2(vx, vz), Math.min(1, dt * 12));
        state.player.speed = spd;
        playerRig?.setLocomotion(sprint ? 'run' : 'walk');

        state.player.footstepTimer -= dt;
        if (state.player.footstepTimer <= 0) {
          state.player.footstepTimer = sprint ? 0.28 : 0.42;
          onFootstep(detectSurface(state.player.z));
        }

        const wId = detectWing(state.player.z);
        if (wId !== state.currentWingId) {
          state.currentWingId = wId;
          onWingChange(wId);
        }
      } else {
        state.player.speed = 0;
        playerRig?.setLocomotion('idle');
      }
    } else {
      playerRig?.setLocomotion('idle');
    }

    if (playerRig) {
      playerRig.root.position.set(state.player.x, 0, state.player.z);
      playerRig.root.rotation.y = state.player.yaw;
      playerRig.update(dt);
    }

    // 2. Animate NPCs, Physical Security Gates, Market Ticker, Globe, Rain & Spark Bursts
    for (const it of interactables) {
      if (it.rig) it.rig.update(dt);
    }

    for (const [gid, gv] of gateVisuals.entries()) {
      const targetOpen = state.unlockedGates.has(gid) ? 1 : 0;
      gv.openProgress += (targetOpen - gv.openProgress) * Math.min(1, dt * 2.4);
      const u = gv.openProgress;
      const ease = u * u * (3 - 2 * u);

      if (gv.gate.style === 'laser_curtain') {
        gv.lasers.forEach((l, i) => {
          l.mesh.scale.set(1, Math.max(0.001, 1 - ease), 1);
          l.mat.opacity = (1 - ease) * (0.76 + 0.22 * Math.sin(now * 6 + i));
          l.mesh.visible = ease < 0.98;
        });
      } else {
        if (gv.vaultWheel) {
          gv.vaultWheel.rotation.z = ease * Math.PI * 2.5;
          gv.vaultWheel.position.x = -ease * 4.5;
          gv.vaultWheel.visible = ease < 0.96;
        }
        if (gv.leftDoor) gv.leftDoor.position.x = -2.2 - ease * 4.4;
        if (gv.rightDoor) gv.rightDoor.position.x = 2.2 + ease * 4.4;
        gv.bridgePlanks.forEach((bp, i) => {
          const pOpen = clamp((ease - i * 0.12) / 0.35, 0, 1);
          bp.mat.opacity = pOpen * 0.62;
        });
      }
    }

    if (globeGroup) {
      globeGroup.rotation.y += dt * 0.35;
      globeGroup.position.y = 3.6 + Math.sin(now * 1.4) * 0.16;
    }

    tickerTimer += dt;
    if (tickerTimer >= 0.35) {
      tickerTimer = 0;
      updateMarketTickerCanvas(now);
    }

    for (const rd of rainDrops) {
      rd.mesh.position.y -= rd.speed * dt;
      if (rd.mesh.position.y < -1.5) rd.mesh.position.y = 13.5;
    }

    for (let i = burstParticles.length - 1; i >= 0; i--) {
      const p = burstParticles[i];
      p.life -= dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.vy -= 5.8 * dt;
      p.mesh.rotation.y += 4 * dt;
      p.mesh.material.opacity = Math.max(0, p.life / p.maxLife);
      if (p.life <= 0) {
        scene.remove(p.mesh);
        p.mesh.material.dispose();
        burstParticles.splice(i, 1);
      }
    }

    // 3. Nearest Interactable & Guided Compass Dart + Beacon
    let best = null;
    let bestDist = Infinity;
    for (const item of interactables) {
      const p = item.getPos();
      const d = Math.hypot(p.x - state.player.x, p.z - state.player.z);
      item.setHighlight(false);
      if (d <= item.radius && d < bestDist) {
        best = item;
        bestDist = d;
      }
    }
    if (best) best.setHighlight(true);
    state.nearestInteractable = best;

    const guided = state.guidedTargetId ? interactables.find(it => it.id === state.guidedTargetId) : null;
    if (beaconGroup) {
      if (guided) {
        const gp = guided.getPos();
        beaconGroup.visible = true;
        beaconGroup.position.set(gp.x, 0, gp.z);
        const pulse = 0.5 + 0.5 * Math.sin(now * 3.4);
        if (beaconOuterMat) beaconOuterMat.opacity = 0.12 + pulse * 0.10;
        if (beaconRingMat) beaconRingMat.opacity = 0.45 + pulse * 0.35;
      } else {
        beaconGroup.visible = false;
      }
    }
    if (navArrowGroup) {
      if (guided && !state.cinematic) {
        const gp = guided.getPos();
        const dx = gp.x - state.player.x;
        const dz = gp.z - state.player.z;
        const dist = Math.hypot(dx, dz);
        if (dist >= 2.8) {
          navArrowYaw = lerpAngle(navArrowYaw, Math.atan2(dx, dz), Math.min(1, dt * 11));
          const orbitD = 1.28 + Math.sin(now * 3.8) * 0.09;
          navArrowGroup.visible = true;
          navArrowGroup.position.set(state.player.x + Math.sin(navArrowYaw) * orbitD, 0.10, state.player.z + Math.cos(navArrowYaw) * orbitD);
          navArrowGroup.rotation.set(0, navArrowYaw, 0);
        } else {
          navArrowGroup.visible = false;
        }
      } else {
        navArrowGroup.visible = false;
      }
    }

    // 4. Camera Framing (Cinematic Gate Unlock vs Follow Cam) + Render
    if (state.webgl && camera && renderer) {
      if (state.cinematic) {
        const ct = now - state.cinematic.startedAt;
        const u = clamp(ct / state.cinematic.durationSec, 0, 1);
        const sweep = Math.sin(u * Math.PI);
        camera.position.set(
          Math.sin(u * 0.9) * 3.4,
          3.4 + sweep * 1.1,
          state.cinematic.z + 11.2 - u * 2.4
        );
        camera.lookAt(0, 3.0, state.cinematic.z);
        if (ct >= state.cinematic.durationSec) {
          const cb = state.cinematic.onDone;
          state.cinematic = null;
          cb?.();
        }
      } else {
        const cx = state.player.x + Math.sin(state.camera.yaw) * Math.cos(state.camera.pitch) * state.camera.distance;
        const cz = state.player.z + Math.cos(state.camera.yaw) * Math.cos(state.camera.pitch) * state.camera.distance;
        const cy = Math.max(1.5, 1.35 + Math.sin(state.camera.pitch) * state.camera.distance);
        camera.position.set(cx, cy, cz);
        camera.lookAt(state.player.x, 1.45, state.player.z);
      }

      if (composer && state.graphicsPreset !== 'fast') {
        composer.render();
      } else {
        renderer.render(scene, camera);
      }

      // Project 3D Floating Labels (dirty-checked for 60fps zero-layout thrashing!)
      const cw = container.clientWidth || window.innerWidth;
      const ch = container.clientHeight || window.innerHeight;
      for (const item of labelItems) {
        if (state.cinematic) {
          if (!item.lastHidden) { item.el.style.display = 'none'; item.lastHidden = true; }
          continue;
        }
        if (gateVisuals.has(item.id) && state.unlockedGates.has(item.id)) {
          if (!item.lastHidden) { item.el.style.display = 'none'; item.lastHidden = true; }
          continue;
        }
        const wp = item.worldPosFn();
        const dist = Math.hypot(wp.x - state.player.x, wp.z - state.player.z);
        const isGuided = item.id === state.guidedTargetId;
        item.el.classList.toggle('is-guided', isGuided);
        if (!isGuided && dist > 22) {
          if (!item.lastHidden) { item.el.style.display = 'none'; item.lastHidden = true; }
          continue;
        }
        projVec.set(wp.x, wp.y, wp.z).project(camera);
        if (projVec.z > 1 || projVec.z < -1) {
          if (!item.lastHidden) { item.el.style.display = 'none'; item.lastHidden = true; }
          continue;
        }
        const sx = (projVec.x * 0.5 + 0.5) * cw;
        const sy = (-projVec.y * 0.5 + 0.5) * ch;
        if (item.lastHidden) { item.el.style.display = 'inline-flex'; item.lastHidden = false; }
        if (Math.abs(sx - item.lastX) >= 0.5 || Math.abs(sy - item.lastY) >= 0.5) {
          item.lastX = sx;
          item.lastY = sy;
          item.el.style.transform = `translate(-50%, -100%) translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px)`;
        }
      }
    } else if (fallbackCtx && fallbackCanvas) {
      fallbackCtx.fillStyle = '#070c18';
      fallbackCtx.fillRect(0, 0, fallbackCanvas.width, fallbackCanvas.height);
    }
  }

  tick();

  return {
    setUnlockedGates,
    triggerGateUnlockCinematic,
    setGuidedTarget: (id) => { state.guidedTargetId = id ? String(id) : null; },
    setGraphicsPreset,
    setPaused: (p) => { state.paused = Boolean(p); if (p) state.keys.clear(); },
    setJoystick: (dx, dz) => { state.joystick.dx = clamp(Number(dx) || 0, -1, 1); state.joystick.dz = clamp(Number(dz) || 0, -1, 1); },
    teleportNear: (x, z) => {
      state.player.x = clamp(Number(x) || 0, -12.5, 12.5);
      state.player.z = clamp((Number(z) || 0) + 1.4, -92.5, 24.0);
      const wId = detectWing(state.player.z);
      if (wId !== state.currentWingId) { state.currentWingId = wId; onWingChange(wId); }
    },
    getPlayerPosition: () => ({ x: state.player.x, y: 0, z: state.player.z }),
    getNearestInteractable: () => state.nearestInteractable,
    interactNearest: () => { if (state.nearestInteractable) onInteract(state.nearestInteractable); },
    dispose: () => {
      state.disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('resize', onResize);
      targetEl?.removeEventListener('pointerdown', onPointerDown);
      targetEl?.removeEventListener('wheel', onWheel);
      for (const tex of loadedTextures) tex.dispose?.();
      pmremGenerator?.dispose?.();
      composer?.dispose?.();
      renderer?.dispose?.();
      for (const item of labelItems) item.el?.remove?.();
      targetEl?.remove?.();
    }
  };
}
