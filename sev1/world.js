// Root Cause Wilds · SF + Seattle Coastal Architectural Fintech Campus Engine (HDRI + PBR + GLTF)
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

const HDRI_URLS = {
  golden: '/sev1/assets/hdri/coastal_day.hdr',
  twilight: '/sev1/assets/hdri/twilight_dusk.hdr'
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
  shrubRhodo: '/sev1/assets/models/shrub_rhodo.glb',
  planter: '/sev1/assets/models/planter.glb',
  fountain: '/sev1/assets/models/fountain.glb',
  bench: '/sev1/assets/models/bench.glb',
  cafeSet: '/sev1/assets/models/cafe_set.glb',
  serverRack: '/sev1/assets/models/server_rack.glb',
  desk: '/sev1/assets/models/desk.glb',
  monitor: '/sev1/assets/models/monitor.glb',
  laptop: '/sev1/assets/models/laptop.glb',
  dogLab: '/sev1/assets/models/dog_lab.glb',
  dogGolden: '/sev1/assets/models/dog_golden.glb',
  catCalico: '/sev1/assets/models/cat_calico.glb',
  catTuxedo: '/sev1/assets/models/cat_tuxedo.glb',
  birdStork: '/sev1/assets/models/bird_stork.glb',
  humanXbot: '/sev1/assets/models/human_xbot.glb'
};

// Campus walkway segments: [x1, z1, x2, z2, width]
const WALKWAY_SEGMENTS = [
  [0, 21.5, 0, 2, 3.8],
  [0, 2, -20, -8, 3.2],
  [0, 2, 20, -8, 3.2],
  [0, 2, 0, -22, 3.6]
];

// Pavilion footprints for accurate elevation & footstep surface acoustics
const PAVILIONS = {
  kafka: { x: -20, z: -8, w: 13.5, d: 11.5, h: 4.7, openSide: 'east', surface: 'stone', accentHex: 0x38bdf8 },
  payments: { x: 20, z: -8, w: 13.5, d: 11.5, h: 4.7, openSide: 'west', surface: 'wood', accentHex: 0xfbbf24 },
  command: { x: 0, z: -22, w: 19.0, d: 11.5, h: 5.0, openSide: 'south', surface: 'wood', accentHex: 0xc084fc }
};

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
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

function detectFootstepSurface(x, z) {
  if (isInsideRect(x, z, PAVILIONS.payments.x, PAVILIONS.payments.z, PAVILIONS.payments.w, PAVILIONS.payments.d, -0.15)) {
    return 'wood';
  }
  if (isInsideRect(x, z, PAVILIONS.command.x, PAVILIONS.command.z, PAVILIONS.command.w, PAVILIONS.command.d, -0.15)) {
    return 'wood';
  }
  for (const pav of Object.values(PAVILIONS)) {
    if (isInsideRect(x, z, pav.x, pav.z, pav.w, pav.d, 0.85)) {
      return 'stone';
    }
  }
  if (Math.hypot(x, z - 2) <= 11.6) {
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
  for (const pav of Object.values(PAVILIONS)) {
    if (isInsideRect(x, z, pav.x, pav.z, pav.w, pav.d, 0.05)) return 0.16;
    if (isInsideRect(x, z, pav.x, pav.z, pav.w, pav.d, 0.85)) return 0.09;
  }
  if (Math.hypot(x, z - 2) <= 11.55) return 0.05;
  for (const [x1, z1, x2, z2, width] of WALKWAY_SEGMENTS) {
    const half = width * 0.52;
    if (distToSegmentSq(x, z, x1, z1, x2, z2) <= half * half) return 0.035;
  }
  return 0.0;
}

function safeShadowProps(mesh, castShadow = true, receiveShadow = true) {
  if (!mesh) return;
  mesh.castShadow = Boolean(castShadow);
  mesh.receiveShadow = Boolean(receiveShadow);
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

function createArchitecturalHumanoidStandIn({ outfitColor = '#1e3a5f', accentColor = '#38bdf8', isBot = false }) {
  const root = new THREE.Group();

  const contactShadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.42, 24),
    new THREE.MeshBasicMaterial({ color: 0x020617, transparent: true, opacity: 0.24, depthWrite: false })
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.012;
  root.add(contactShadow);

  const ringMat = new THREE.MeshBasicMaterial({
    color: accentColor,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.0,
    depthWrite: false
  });
  const highlightRing = new THREE.Mesh(new THREE.RingGeometry(0.48, 0.56, 36), ringMat);
  highlightRing.rotation.x = -Math.PI / 2;
  highlightRing.position.y = 0.018;
  root.add(highlightRing);

  const placeholderGroup = new THREE.Group();
  const suitMat = new THREE.MeshStandardMaterial({ color: outfitColor, roughness: 0.42, metalness: 0.16 });
  const slateMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55, metalness: 0.12 });
  const trimMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    emissive: accentColor,
    emissiveIntensity: isBot ? 0.45 : 0.18,
    roughness: 0.3,
    metalness: 0.5
  });

  const lower = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.58, 6, 12), slateMat);
  lower.position.y = 0.46;
  safeShadowProps(lower, true, true);
  placeholderGroup.add(lower);

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.21, 0.48, 8, 14), suitMat);
  torso.position.y = 1.12;
  safeShadowProps(torso, true, true);
  placeholderGroup.add(torso);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 14), suitMat);
  head.position.y = 1.62;
  safeShadowProps(head, true, false);
  placeholderGroup.add(head);

  const lapel = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.045, 0.04), trimMat);
  lapel.position.set(0, 1.28, 0.19);
  placeholderGroup.add(lapel);

  root.add(placeholderGroup);

  const modelSlot = new THREE.Group();
  root.add(modelSlot);

  return {
    root,
    placeholderGroup,
    modelSlot,
    ringMat,
    mixer: null,
    actions: {},
    activeActionName: 'idle',
    activeAction: null,
    gestureActive: false,
    setLocomotion() {},
    triggerAgree() {}
  };
}

function upgradeRigWithXbot(rig, xbotGltf, { outfitColor = '#1e3a5f', accentColor = '#38bdf8', isBot = false, phaseOffset = 0 }) {
  if (!rig || !xbotGltf?.scene) return;
  try {
    const skinned = cloneSkinned(xbotGltf.scene);
    skinned.updateMatrixWorld?.(true);

    if (typeof THREE.Box3 === 'function') {
      const box = new THREE.Box3().setFromObject(skinned);
      const size = new THREE.Vector3();
      box.getSize(size);
      if (size.y > 0.01) {
        const sc = 1.81 / size.y;
        skinned.scale.multiplyScalar(sc);
        skinned.updateMatrixWorld?.(true);
      }
      const b2 = new THREE.Box3().setFromObject(skinned);
      if (Number.isFinite(b2.min.y)) {
        skinned.position.y -= b2.min.y;
      }
    }

    const primaryCol = new THREE.Color(outfitColor);
    const accentCol = new THREE.Color(accentColor);

    skinned.traverse?.((child) => {
      if (!child.isMesh) return;
      child.castShadow = true;
      child.receiveShadow = true;
      // Keep frustum culling enabled (huge mobile GPU win) with a generous animation-safe bounding sphere
      if (child.geometry) {
        if (!child.geometry.boundingSphere && typeof child.geometry.computeBoundingSphere === 'function') {
          child.geometry.computeBoundingSphere();
        }
        if (child.geometry.boundingSphere) {
          child.geometry.boundingSphere.radius = Math.max(child.geometry.boundingSphere.radius, 2.3);
        }
      }

      const remapMat = (srcMat) => {
        const m = srcMat?.clone ? srcMat.clone() : new THREE.MeshStandardMaterial();
        const name = String(srcMat?.name || '');
        if (name.includes('Joints')) {
          m.color?.copy?.(accentCol);
          if (m.emissive) {
            m.emissive.copy(accentCol);
            m.emissiveIntensity = isBot ? 0.48 : 0.18;
          }
          m.metalness = 0.58;
          m.roughness = 0.26;
          m.envMapIntensity = 1.35;
        } else {
          m.color?.copy?.(primaryCol);
          if (m.emissive) {
            m.emissive.setHex(0x000000);
            m.emissiveIntensity = 0;
          }
          m.metalness = isBot ? 0.34 : 0.16;
          m.roughness = 0.36;
          m.envMapIntensity = 1.15;
        }
        return m;
      };

      child.material = Array.isArray(child.material)
        ? child.material.map(remapMat)
        : remapMat(child.material);
    });

    rig.modelSlot.add(skinned);
    if (rig.placeholderGroup) {
      rig.placeholderGroup.visible = false;
    }

    if (typeof THREE.AnimationMixer === 'function' && Array.isArray(xbotGltf.animations)) {
      const mixer = new THREE.AnimationMixer(skinned);
      const actions = {};
      for (const clip of xbotGltf.animations) {
        if (clip?.name) {
          actions[clip.name] = mixer.clipAction(clip);
        }
      }

      const idleAct = actions.idle || Object.values(actions)[0] || null;
      if (idleAct) {
        idleAct.enabled = true;
        idleAct.setEffectiveTimeScale?.(1);
        idleAct.setEffectiveWeight?.(1);
        idleAct.play?.();
        if (phaseOffset) mixer.update?.(phaseOffset);
        rig.activeAction = idleAct;
        rig.activeActionName = 'idle';
      }

      rig.mixer = mixer;
      rig.actions = actions;

      rig.setLocomotion = (targetName, timeScale = 1.0) => {
        if (rig.gestureActive && targetName === 'idle') return;
        if (rig.gestureActive && targetName !== 'idle') {
          rig.gestureActive = false;
        }
        const next = actions[targetName] || actions.idle;
        if (!next) return;
        next.setEffectiveTimeScale?.(timeScale);
        if (rig.activeAction === next) return;
        next.reset?.();
        next.enabled = true;
        next.setEffectiveWeight?.(1);
        next.play?.();
        if (rig.activeAction?.crossFadeTo) {
          rig.activeAction.crossFadeTo(next, 0.22, false);
        }
        rig.activeAction = next;
        rig.activeActionName = targetName;
      };

      rig.triggerAgree = () => {
        const agreeAct = actions.agree;
        if (!agreeAct || rig.gestureActive) return;
        rig.gestureActive = true;
        if (THREE.LoopOnce !== undefined && agreeAct.setLoop) {
          agreeAct.setLoop(THREE.LoopOnce, 1);
        }
        agreeAct.clampWhenFinished = true;
        agreeAct.reset?.();
        agreeAct.enabled = true;
        agreeAct.setEffectiveTimeScale?.(1.0);
        agreeAct.setEffectiveWeight?.(1.0);
        agreeAct.play?.();
        if (rig.activeAction && rig.activeAction !== agreeAct) {
          rig.activeAction.crossFadeTo?.(agreeAct, 0.18, false);
        }
        rig.activeAction = agreeAct;
        rig.activeActionName = 'agree';
      };

      mixer.addEventListener?.('finished', (ev) => {
        if (ev?.action === actions.agree) {
          rig.gestureActive = false;
          const backToIdle = actions.idle;
          if (backToIdle) {
            backToIdle.reset?.();
            backToIdle.enabled = true;
            backToIdle.setEffectiveWeight?.(1);
            backToIdle.play?.();
            actions.agree.crossFadeTo?.(backToIdle, 0.25, false);
            rig.activeAction = backToIdle;
            rig.activeActionName = 'idle';
          }
        }
      });
    }
  } catch (_) {}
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
    mood: 'golden', // 'golden' | 'twilight'
    highQuality: !window.matchMedia?.('(pointer: coarse)').matches,
    player: { x: 0, y: 0.035, z: 16.5, yaw: Math.PI, speed: 0, isSprinting: false, walkPhase: 0 },
    camera: { yaw: 0, pitch: 0.42, distance: 8.4 },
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
  let traceLensGroup = null;
  let traceLensOuterMat = null;
  let traceLensCoreMat = null;
  let traceLensRingMat = null;

  const hdriCache = new Map();
  const hdriLoading = new Map();
  const loadedTextures = [];
  const glbCache = new Map();

  const pavilionSoffitLights = [];
  const pavilionDownlightMats = [];
  const bollardLightMats = [];
  const skylineWindowMats = [];
  const fountainDrops = [];
  const swayingTrees = [];
  const goldenSparkles = [];
  const interactables = [];
  const labelItems = [];
  const stationIndicators = new Map();
  const allHumanoidRigs = [];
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
    renderer.toneMappingExposure = 1.0;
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
      const target = interactables.find(item => item.id === id);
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

  function applyHdriForMood(moodKey) {
    if (!state.webgl || !scene || !pmremGenerator || !rgbeLoader) return;
    const url = HDRI_URLS[moodKey] || HDRI_URLS.golden;
    if (hdriCache.has(moodKey)) {
      const target = hdriCache.get(moodKey);
      if (state.mood === moodKey && target?.texture) {
        scene.environment = target.texture;
        scene.background = target.texture;
        scene.backgroundBlurriness = 0.035;
      }
      return;
    }
    if (hdriLoading.has(moodKey)) return;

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
              hdriCache.set(moodKey, pmremTarget);
              if (state.mood === moodKey && pmremTarget?.texture) {
                scene.environment = pmremTarget.texture;
                scene.background = pmremTarget.texture;
                scene.backgroundBlurriness = 0.035;
                if (hemiLight) hemiLight.intensity = moodKey === 'twilight' ? 0.32 : 0.42;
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
    hdriLoading.set(moodKey, loadTask);
  }

  if (state.webgl) {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0xcbd5e1);
    scene.backgroundBlurriness = 0.035;
    scene.fog = new THREE.FogExp2(0xcbd5e1, 0.0085);

    camera = new THREE.PerspectiveCamera(
      48,
      (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight),
      0.2,
      190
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

    hemiLight = new THREE.HemisphereLight(0xe2e8f0, 0x334155, 0.78);
    scene.add(hemiLight);

    sunLight = new THREE.DirectionalLight(0xfff7ed, 2.15);
    sunLight.position.set(28, 42, 24);
    sunLight.castShadow = true;
    if (sunLight.shadow) {
      const shadowRes = state.highQuality ? 2048 : 1024;
      sunLight.shadow.mapSize?.set?.(shadowRes, shadowRes);
      if (sunLight.shadow.camera) {
        sunLight.shadow.camera.left = -36;
        sunLight.shadow.camera.right = 36;
        sunLight.shadow.camera.top = 36;
        sunLight.shadow.camera.bottom = -36;
        sunLight.shadow.camera.near = 1;
        sunLight.shadow.camera.far = 125;
        sunLight.shadow.camera.updateProjectionMatrix?.();
      }
      sunLight.shadow.bias = -0.0004;
      sunLight.shadow.normalBias = 0.03;
    }
    scene.add(sunLight);

    // Real Poly Haven 1K PBR Materials
    const grassMat = createPbrMaterial({
      setKey: 'grass',
      repeatX: 28,
      repeatY: 28,
      fallbackColor: 0x3f6b46,
      tintHex: 0xeaf4ec,
      roughness: 0.92,
      metalness: 0.02,
      normalScale: 0.9,
      envMapIntensity: 0.65
    });

    const stonePlazaMat = createPbrMaterial({
      setKey: 'stone',
      repeatX: 10,
      repeatY: 10,
      fallbackColor: 0xd6d3cd,
      tintHex: 0xf5f3ef,
      roughness: 0.78,
      metalness: 0.05,
      normalScale: 0.85,
      envMapIntensity: 0.9
    });

    const stoneWalkMat = createPbrMaterial({
      setKey: 'stone',
      repeatX: 2,
      repeatY: 9,
      fallbackColor: 0xd4d0c8,
      tintHex: 0xf2efe9,
      roughness: 0.8,
      metalness: 0.05,
      normalScale: 0.8,
      envMapIntensity: 0.88
    });

    const cedarDeckMat = createPbrMaterial({
      setKey: 'wood',
      repeatX: 6,
      repeatY: 6,
      fallbackColor: 0x8c5832,
      tintHex: 0xf7ede2,
      roughness: 0.68,
      metalness: 0.04,
      normalScale: 0.85,
      envMapIntensity: 1.0
    });

    const slateFloorMat = createPbrMaterial({
      setKey: 'slate',
      repeatX: 6,
      repeatY: 6,
      fallbackColor: 0x27303b,
      tintHex: 0xdbe2ea,
      roughness: 0.52,
      metalness: 0.14,
      normalScale: 0.8,
      envMapIntensity: 1.15
    });

    const bronzeSteelMat = new THREE.MeshStandardMaterial({
      color: 0x22262d,
      roughness: 0.30,
      metalness: 0.80,
      envMapIntensity: 1.4
    });

    const brushedAlumMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.34,
      metalness: 0.72,
      envMapIntensity: 1.3
    });

    const curtainGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0xe6f2ff,
      roughness: 0.06,
      metalness: 0.1,
      transparent: true,
      opacity: 0.24,
      envMapIntensity: 1.9,
      side: THREE.DoubleSide,
      depthWrite: false
    });

    // Coastal Meadow Ground + Outer Waterfront Seawall Curb
    const meadow = new THREE.Mesh(new THREE.CircleGeometry(78, 64), grassMat);
    meadow.rotation.x = -Math.PI / 2;
    safeShadowProps(meadow, false, true);
    scene.add(meadow);

    const perimeterCurb = new THREE.Mesh(new THREE.RingGeometry(38.4, 39.6, 72), stonePlazaMat);
    perimeterCurb.rotation.x = -Math.PI / 2;
    perimeterCurb.position.y = 0.03;
    safeShadowProps(perimeterCurb, false, true);
    scene.add(perimeterCurb);

    // Distant SF + Seattle Coastal Headlands & Architectural Skyline Silhouette Ring (r ~ 56-68m)
    const skylineGroup = new THREE.Group();
    const skylineMassMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.65,
      metalness: 0.35,
      envMapIntensity: 0.7
    });
    const skylineGlassTowerMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.28,
      metalness: 0.68,
      envMapIntensity: 1.1
    });
    const headlandMat = new THREE.MeshStandardMaterial({
      color: 0x3b4d54,
      roughness: 0.92,
      metalness: 0.04
    });

    // Subtle Marin / Puget Sound coastal headland ridges on the far horizon
    for (let i = 0; i < 10; i++) {
      const ang = (i / 10) * Math.PI * 2 + 0.22;
      const dist = 66 + (i % 3) * 2.5;
      const ridge = new THREE.Mesh(new THREE.ConeGeometry(12 + (i % 4) * 3, 5.5 + (i % 3) * 2.2, 7), headlandMat);
      ridge.scale.set(1.7, 1, 0.65);
      ridge.position.set(Math.cos(ang) * dist, 2.2, -4 + Math.sin(ang) * dist);
      ridge.rotation.y = -ang + Math.PI * 0.5;
      skylineGroup.add(ridge);
    }

    // Sleek SF/Seattle high-rise silhouette clusters around r = 56..67m
    for (let i = 0; i < 28; i++) {
      const ang = (i / 28) * Math.PI * 2 + (i % 2) * 0.035;
      // Leave small scenic bay water gaps so the coastline breathes naturally
      if (Math.sin(ang * 2.0 + 0.6) < -0.58) continue;
      const r = 57 + ((i * 7) % 10);
      const tw = 3.2 + ((i * 5) % 4) * 0.85;
      const td = 3.0 + ((i * 3) % 3) * 0.9;
      const th = 10.5 + ((i * 11) % 19) * 1.15;
      const tx = Math.cos(ang) * r;
      const tz = -4 + Math.sin(ang) * r;

      const tower = new THREE.Group();
      tower.position.set(tx, 0, tz);
      tower.rotation.y = -ang;

      const baseMesh = new THREE.Mesh(
        new THREE.BoxGeometry(tw, th, td),
        i % 2 === 0 ? skylineGlassTowerMat : skylineMassMat
      );
      baseMesh.position.y = th * 0.5 - 0.5;
      tower.add(baseMesh);

      if (i % 4 === 0) {
        // Setback architectural crown / tapered spire nod (Salesforce / Columbia / 181 Fremont)
        const crownH = th * 0.24;
        const crown = new THREE.Mesh(
          new THREE.CylinderGeometry(tw * 0.18, tw * 0.42, crownH, 6),
          skylineGlassTowerMat
        );
        crown.position.y = th - 0.5 + crownH * 0.5;
        crown.rotation.y = Math.PI * 0.25;
        tower.add(crown);
      }

      // Subtle architectural lit office floor bands for blue-hour dusk
      const winMat = new THREE.MeshStandardMaterial({
        color: 0x475569,
        emissive: i % 3 === 0 ? 0xfde68a : 0xbae6fd,
        emissiveIntensity: 0.0,
        roughness: 0.3
      });
      skylineWindowMats.push(winMat);
      for (let band = 1; band <= 3; band++) {
        const by = th * (0.28 + band * 0.18);
        const strip = new THREE.Mesh(new THREE.BoxGeometry(tw + 0.06, 0.24, td + 0.06), winMat);
        strip.position.y = by;
        tower.add(strip);
      }

      skylineGroup.add(tower);
    }
    scene.add(skylineGroup);

    // Central Travertine Courtyard Plaza & Radial Walkways
    const plazaSlab = new THREE.Mesh(new THREE.CylinderGeometry(11.5, 11.65, 0.10, 56), stonePlazaMat);
    plazaSlab.position.set(0, 0.025, 2);
    safeShadowProps(plazaSlab, false, true);
    scene.add(plazaSlab);

    const plazaSlateBorder = new THREE.Mesh(new THREE.RingGeometry(11.15, 11.5, 56), slateFloorMat);
    plazaSlateBorder.rotation.x = -Math.PI / 2;
    plazaSlateBorder.position.set(0, 0.052, 2);
    safeShadowProps(plazaSlateBorder, false, true);
    scene.add(plazaSlateBorder);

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

    // Central Octagonal Fountain (`fountain.glb` ~2.1m at { x: 0, z: 2 }) + Slate Apron & Water Shimmer
    const fountainAnchor = new THREE.Group();
    fountainAnchor.position.set(0, 0.05, 2);
    scene.add(fountainAnchor);

    const fountainApron = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 2.45, 0.04, 8), slateFloorMat);
    fountainApron.position.y = 0.02;
    fountainApron.rotation.y = Math.PI / 8;
    safeShadowProps(fountainApron, true, true);
    fountainAnchor.add(fountainApron);

    waterMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(1.36, 1.36, 0.03, 24),
      new THREE.MeshPhysicalMaterial({
        color: 0x0ea5e9,
        roughness: 0.05,
        metalness: 0.08,
        transparent: true,
        opacity: 0.82,
        envMapIntensity: 1.8
      })
    );
    waterMesh.position.y = 0.48;
    fountainAnchor.add(waterMesh);

    const fallbackFountainSpire = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.42, 1.65, 8),
      stonePlazaMat
    );
    fallbackFountainSpire.position.y = 0.85;
    safeShadowProps(fallbackFountainSpire, true, true);
    fountainAnchor.add(fallbackFountainSpire);

    loadGlbOnce(MODEL_URLS.fountain).then((gltf) => {
      if (!gltf?.scene || state.disposed) return;
      const normalized = normalizeModelToGround(gltf.scene.clone(true), {
        targetHeight: 2.1,
        castShadow: true,
        receiveShadow: true
      });
      fountainAnchor.remove(fallbackFountainSpire);
      fallbackFountainSpire.geometry?.dispose?.();
      fountainAnchor.add(normalized);
    });

    const dropMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.68 });
    for (let i = 0; i < 12; i++) {
      const drop = new THREE.Mesh(new THREE.SphereGeometry(0.038, 6, 6), dropMat);
      fountainAnchor.add(drop);
      fountainDrops.push({ mesh: drop, angle: (i / 12) * Math.PI * 2, phase: i * 0.42 });
    }

    // Sleek Modern Glass / Steel / Cedar Architectural Pavilions
    const buildArchitecturalPavilion = ({ x, z, w, d, h, floorMat, accentHex, openSide }) => {
      const g = new THREE.Group();
      g.position.set(x, 0, z);

      // 1. Stepped architectural concrete plinth (`stone` PBR)
      const outerPlinth = new THREE.Mesh(new THREE.BoxGeometry(w + 1.6, 0.10, d + 1.6), stonePlazaMat);
      outerPlinth.position.y = 0.05;
      safeShadowProps(outerPlinth, true, true);
      g.add(outerPlinth);

      // 2. Inlaid cedar (`wood` PBR) or dark slate (`slate` PBR) deck floor
      const innerDeck = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, d), floorMat);
      innerDeck.position.y = 0.12;
      safeShadowProps(innerDeck, false, true);
      g.add(innerDeck);

      // 3. Dark bronze-charcoal steel structural columns (corners + mid-spans)
      const halfW = w * 0.5 - 0.22;
      const halfD = d * 0.5 - 0.22;
      const colPositions = [
        [-halfW, -halfD], [halfW, -halfD],
        [-halfW, halfD], [halfW, halfD],
        [0, -halfD]
      ];
      if (openSide !== 'south') colPositions.push([0, halfD]);
      if (openSide !== 'west') colPositions.push([-halfW, 0]);
      if (openSide !== 'east') colPositions.push([halfW, 0]);

      for (const [cx, cz] of colPositions) {
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.22, h, 0.22), bronzeSteelMat);
        col.position.set(cx, h * 0.5 + 0.08, cz);
        safeShadowProps(col, true, true);
        g.add(col);
      }

      // 4. Cantilevered overhanging steel roof fascia + warm Pacific cedar soffit ceiling
      const fasciaW = w + 1.85;
      const fasciaD = d + 1.85;
      const roofFascia = new THREE.Mesh(new THREE.BoxGeometry(fasciaW, 0.30, fasciaD), bronzeSteelMat);
      roofFascia.position.y = h + 0.15;
      safeShadowProps(roofFascia, true, true);
      g.add(roofFascia);

      const cedarSoffit = new THREE.Mesh(new THREE.PlaneGeometry(fasciaW - 0.36, fasciaD - 0.36), cedarDeckMat);
      cedarSoffit.rotation.x = Math.PI / 2;
      cedarSoffit.position.y = h - 0.005;
      g.add(cedarSoffit);

      // Subtle architectural anodized roofline reveal strip (paper-thin, never bulky)
      const revealStrip = new THREE.Mesh(
        new THREE.BoxGeometry(fasciaW + 0.04, 0.028, fasciaD + 0.04),
        new THREE.MeshStandardMaterial({
          color: accentHex,
          emissive: accentHex,
          emissiveIntensity: 0.28,
          roughness: 0.32,
          metalness: 0.65
        })
      );
      revealStrip.position.y = h + 0.29;
      g.add(revealStrip);

      // Recessed warm linear soffit LED strips + Twilight architectural PointLight
      const downlightMat = new THREE.MeshStandardMaterial({
        color: 0xfff7ed,
        emissive: 0xfed7aa,
        emissiveIntensity: 0.55,
        roughness: 0.25
      });
      pavilionDownlightMats.push(downlightMat);
      for (const sz of [-d * 0.24, d * 0.24]) {
        const strip = new THREE.Mesh(new THREE.BoxGeometry(w * 0.68, 0.025, 0.09), downlightMat);
        strip.position.set(0, h - 0.012, sz);
        g.add(strip);
      }

      if (typeof THREE.PointLight === 'function') {
        const soffitLight = new THREE.PointLight(0xffdca8, 0.38, 16, 1.8);
        soffitLight.position.set(0, h - 0.35, 0);
        soffitLight.castShadow = false;
        g.add(soffitLight);
        pavilionSoffitLights.push(soffitLight);
      }

      // 5. Physically reflective curtain-wall glass + slim steel mullions & horizontal transom
      const wallH = h - 0.22;
      const wallCenterY = 0.16 + wallH * 0.5;
      const addCurtainWall = (spanLen, wx, wz, rotY) => {
        const wallGroup = new THREE.Group();
        wallGroup.position.set(wx, 0, wz);
        wallGroup.rotation.y = rotY;

        const glassPane = new THREE.Mesh(new THREE.PlaneGeometry(spanLen - 0.36, wallH), curtainGlassMat);
        glassPane.position.y = wallCenterY;
        wallGroup.add(glassPane);

        // Horizontal architectural transom bar at 2.65m
        const transom = new THREE.Mesh(new THREE.BoxGeometry(spanLen - 0.24, 0.045, 0.07), bronzeSteelMat);
        transom.position.y = 2.65;
        safeShadowProps(transom, true, false);
        wallGroup.add(transom);

        // Vertical slim steel mullions every ~2.3m
        const bays = Math.max(3, Math.round(spanLen / 2.3));
        for (let b = 1; b < bays; b++) {
          const mx = -spanLen * 0.5 + (b / bays) * spanLen;
          const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.042, wallH, 0.075), bronzeSteelMat);
          mullion.position.set(mx, wallCenterY, 0);
          safeShadowProps(mullion, true, false);
          wallGroup.add(mullion);
        }

        g.add(wallGroup);
      };

      if (openSide !== 'north') addCurtainWall(w - 0.2, 0, -halfD, 0);
      if (openSide !== 'south') addCurtainWall(w - 0.2, 0, halfD, 0);
      if (openSide !== 'west') addCurtainWall(d - 0.2, -halfW, 0, Math.PI * 0.5);
      if (openSide !== 'east') addCurtainWall(d - 0.2, halfW, 0, Math.PI * 0.5);

      scene.add(g);
    };

    buildArchitecturalPavilion({
      ...PAVILIONS.kafka,
      floorMat: slateFloorMat
    });
    buildArchitecturalPavilion({
      ...PAVILIONS.payments,
      floorMat: cedarDeckMat
    });
    buildArchitecturalPavilion({
      ...PAVILIONS.command,
      floorMat: cedarDeckMat
    });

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

    const makeScreenMutator = (screenHex) => {
      const col = new THREE.Color(screenHex);
      return (mat) => {
        const mName = String(mat.name || '').toLowerCase();
        if (mName.includes('screen')) {
          mat.color?.setHex?.(0x0b1220);
          if (mat.emissive) {
            mat.emissive.copy(col);
            mat.emissiveIntensity = 0.45;
          }
          mat.roughness = 0.16;
        } else if (mName.includes('accent')) {
          if (mat.emissive) {
            mat.emissive.copy(col);
            mat.emissiveIntensity = 0.35;
          }
        }
      };
    };

    // Assemble architectural tech workstations (`desk.glb` ~0.76m + `monitor.glb` ~0.52m + `laptop.glb` ~0.24m)
    const buildTechWorkstation = ({ x, z, rotY = 0, monitorOffsets = [-0.38, 0.38], laptopOffset = { x: 0, z: 0.22 }, screenHex = 0x38bdf8 }) => {
      const floorY = getSurfaceElevation(x, z);
      const group = new THREE.Group();
      group.position.set(x, floorY, z);
      group.rotation.y = rotY;
      scene.add(group);

      const screenMutator = makeScreenMutator(screenHex);

      loadGlbOnce(MODEL_URLS.desk).then((gltf) => {
        if (!gltf?.scene || state.disposed) return;
        const deskObj = normalizeModelToGround(gltf.scene.clone(true), { targetHeight: 0.76, castShadow: true, receiveShadow: true });
        group.add(deskObj);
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

    // 1. Kafka Pavilion Interior: 4 × 42U Server Racks (~2.2m) + Operator Desk Console
    for (let i = 0; i < 4; i++) {
      placeGlbProp({
        url: MODEL_URLS.serverRack,
        x: -24.1 + i * 1.18,
        z: -12.15,
        rotY: 0,
        targetHeight: 2.2,
        materialMutator: makeScreenMutator(i % 2 === 0 ? 0x38bdf8 : 0xf59e0b)
      });
    }
    buildTechWorkstation({
      x: -22.5,
      z: -10.55,
      rotY: 0.08,
      monitorOffsets: [-0.36, 0.36],
      laptopOffset: { x: 0.02, z: 0.22 },
      screenHex: 0x38bdf8
    });

    // 2. Payments & Gateway Hall Interior: Dual A-Frame Engineering Desks + Curved Trace Displays
    buildTechWorkstation({
      x: 22.5,
      z: -10.65,
      rotY: -0.12,
      monitorOffsets: [-0.42, 0.42],
      laptopOffset: { x: 0, z: 0.22 },
      screenHex: 0xfbbf24
    });
    buildTechWorkstation({
      x: 24.45,
      z: -8.6,
      rotY: -Math.PI * 0.5,
      monitorOffsets: [0],
      laptopOffset: { x: 0.35, z: 0.18, rotY: -0.2 },
      screenHex: 0xf59e0b
    });

    // 3. Command Terrace Interior: PostgreSQL Ledger Console + Sev-1 Mitigation War Deck
    buildTechWorkstation({
      x: -7.5,
      z: -25.25,
      rotY: 0.06,
      monitorOffsets: [-0.4, 0.4],
      laptopOffset: { x: 0, z: 0.22 },
      screenHex: 0xc084fc
    });
    buildTechWorkstation({
      x: 3.65,
      z: -24.45,
      rotY: 0.12,
      monitorOffsets: [-0.38, 0.38],
      laptopOffset: { x: 0.1, z: 0.22 },
      screenHex: 0xf472b6
    });
    buildTechWorkstation({
      x: 5.45,
      z: -24.45,
      rotY: -0.12,
      monitorOffsets: [-0.38, 0.38],
      laptopOffset: null,
      screenHex: 0x38bdf8
    });

    // 4. Courtyard Merchant Support Kiosk: Architectural Stone/Steel Counter + Monitor & Laptop
    const kioskBaseY = getSurfaceElevation(5.5, 6.5);
    const kioskGroup = new THREE.Group();
    kioskGroup.position.set(5.5, kioskBaseY, 6.25);
    kioskGroup.rotation.y = -0.25;
    const kioskPedestal = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.92, 0.68), bronzeSteelMat);
    kioskPedestal.position.y = 0.46;
    safeShadowProps(kioskPedestal, true, true);
    kioskGroup.add(kioskPedestal);
    const kioskTop = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.05, 0.78), cedarDeckMat);
    kioskTop.position.y = 0.945;
    safeShadowProps(kioskTop, true, true);
    kioskGroup.add(kioskTop);
    scene.add(kioskGroup);

    const kioskScreenMut = makeScreenMutator(0x34d399);
    loadGlbOnce(MODEL_URLS.monitor).then((gltf) => {
      if (!gltf?.scene || state.disposed) return;
      const monClone = gltf.scene.clone(true);
      customizeMeshMaterials(monClone, kioskScreenMut);
      const monObj = normalizeModelToGround(monClone, { targetHeight: 0.48, castShadow: true, receiveShadow: false });
      monObj.position.set(-0.28, 0.97, -0.08);
      monObj.rotation.y = 0.18;
      kioskGroup.add(monObj);
    });
    loadGlbOnce(MODEL_URLS.laptop).then((gltf) => {
      if (!gltf?.scene || state.disposed) return;
      const lapClone = gltf.scene.clone(true);
      customizeMeshMaterials(lapClone, kioskScreenMut);
      const lapObj = normalizeModelToGround(lapClone, { targetHeight: 0.24, castShadow: false, receiveShadow: false });
      lapObj.position.set(0.36, 0.97, 0.08);
      lapObj.rotation.y = -0.22;
      kioskGroup.add(lapObj);
    });

    // Courtyard Benches (`bench.glb` ~0.85m), Espresso Cafe Sets (`cafe_set.glb` ~0.95m) & Planters (`planter.glb` ~0.9m)
    const benchCoords = [
      [-3.9, 0.3, 0.85],
      [4.2, 0.3, -0.85],
      [-4.2, 5.2, 0.38],
      [0, 10.6, Math.PI],
      [-10.6, -4.6, 0.46],
      [10.6, -4.6, -0.46]
    ];
    for (const [bx, bz, brot] of benchCoords) {
      placeGlbProp({ url: MODEL_URLS.bench, x: bx, z: bz, rotY: brot, targetHeight: 0.85 });
    }

    const cafeCoords = [
      [-7.6, 3.8, 0.4],
      [7.8, 2.4, -0.5],
      [5.4, -3.6, 0.8]
    ];
    for (const [cx, cz, crot] of cafeCoords) {
      placeGlbProp({ url: MODEL_URLS.cafeSet, x: cx, z: cz, rotY: crot, targetHeight: 0.95 });
    }

    const planterCoords = [
      [-12.6, -4.2, Math.PI * 0.5],
      [-12.6, -11.8, Math.PI * 0.5],
      [12.6, -4.2, -Math.PI * 0.5],
      [12.6, -11.8, -Math.PI * 0.5],
      [-5.2, -15.6, 0],
      [5.2, -15.6, 0],
      [-2.5, 12.2, 0],
      [2.5, 12.2, 0]
    ];
    for (const [px, pz, prot] of planterCoords) {
      placeGlbProp({ url: MODEL_URLS.planter, x: px, z: pz, rotY: prot, targetHeight: 0.9 });
    }

    // Pacific Northwest Pines (~6.8m), Coastal Cypresses (~5.8m), Cherry Blossoms (~5.0m) & Rhododendrons (~1.2m)
    const treeSpecs = [
      // Courtyard Cherry Blossoms & Monterey Cypresses
      { url: MODEL_URLS.treeBlossom, h: 5.0, x: -10.8, z: 9.8 },
      { url: MODEL_URLS.treeBlossom, h: 5.1, x: 10.8, z: 9.8 },
      { url: MODEL_URLS.treeBlossom, h: 4.9, x: -9.8, z: -8.8 },
      { url: MODEL_URLS.treeBlossom, h: 5.0, x: 9.8, z: -8.8 },
      { url: MODEL_URLS.treeCypress, h: 5.8, x: -13.6, z: 2.8 },
      { url: MODEL_URLS.treeCypress, h: 5.9, x: 13.6, z: 2.8 },
      { url: MODEL_URLS.treeCypress, h: 5.7, x: -6.8, z: 17.2 },
      { url: MODEL_URLS.treeCypress, h: 5.8, x: 6.8, z: 17.2 },
      { url: MODEL_URLS.treeCypress, h: 6.0, x: -11.8, z: -16.8 },
      { url: MODEL_URLS.treeCypress, h: 5.7, x: 11.8, z: -16.8 },
      // Tall Pacific Northwest Pines framing the outer meadow & pavilions
      { url: MODEL_URLS.treePine, h: 6.9, x: -28.5, z: 2.5 },
      { url: MODEL_URLS.treePine, h: 6.7, x: 28.5, z: 2.5 },
      { url: MODEL_URLS.treePine, h: 7.1, x: -28.0, z: -16.5 },
      { url: MODEL_URLS.treePine, h: 6.8, x: 28.0, z: -16.5 },
      { url: MODEL_URLS.treePine, h: 6.9, x: -16.5, z: -26.5 },
      { url: MODEL_URLS.treePine, h: 6.7, x: 16.5, z: -26.5 },
      { url: MODEL_URLS.treePine, h: 6.6, x: -18.5, z: 14.5 },
      { url: MODEL_URLS.treePine, h: 6.8, x: 18.5, z: 14.5 },
      { url: MODEL_URLS.treePine, h: 7.0, x: -25.5, z: 11.2 },
      { url: MODEL_URLS.treePine, h: 6.7, x: 25.5, z: 11.2 },
      { url: MODEL_URLS.treePine, h: 7.2, x: -31.5, z: -7.5 },
      { url: MODEL_URLS.treePine, h: 6.8, x: 31.5, z: -7.5 },
      { url: MODEL_URLS.treePine, h: 7.1, x: -12.0, z: -30.5 },
      { url: MODEL_URLS.treePine, h: 6.9, x: 12.0, z: -30.5 },
      { url: MODEL_URLS.treePine, h: 7.3, x: 0.0, z: -31.8 }
    ];

    treeSpecs.forEach((spec, idx) => {
      const scaleJitter = 0.94 + (idx % 5) * 0.035;
      const treeAnchor = placeGlbProp({
        url: spec.url,
        x: spec.x,
        z: spec.z,
        rotY: (idx * 1.37) % (Math.PI * 2),
        targetHeight: spec.h * scaleJitter,
        castShadow: true,
        receiveShadow: true
      });
      swayingTrees.push({ group: treeAnchor, phase: idx * 0.65 });
    });

    const rhodoCoords = [
      [-12.4, 7.6], [12.4, 7.6], [-15.2, -1.6], [15.2, -1.6],
      [-26.8, -3.2], [26.8, -3.2], [-26.8, -13.2], [26.8, -13.2],
      [-10.6, -21.5], [10.6, -21.5], [-9.2, -27.8], [9.2, -27.8],
      [-4.2, 18.8], [4.2, 18.8]
    ];
    rhodoCoords.forEach(([rx, rz], idx) => {
      placeGlbProp({
        url: MODEL_URLS.shrubRhodo,
        x: rx,
        z: rz,
        rotY: idx * 1.1,
        targetHeight: 1.15 + (idx % 3) * 0.08,
        castShadow: true,
        receiveShadow: true
      });
    });

    // Architectural Low-Profile Pathway Bollards (sleek dark bronze posts with warm Indirect Downlight)
    const bollardCoords = [
      [-2.35, 14.5], [2.35, 14.5],
      [-2.35, 8.2], [2.35, 8.2],
      [-9.6, -2.2], [9.6, -2.2],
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
        emissiveIntensity: 0.45,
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

    // Soft Golden Trace Lens Vertical Guide Beam (only visible when `state.guidedTargetId` is active)
    traceLensGroup = new THREE.Group();
    traceLensGroup.visible = false;

    traceLensOuterMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending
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
      blending: THREE.AdditiveBlending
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
      blending: THREE.AdditiveBlending
    });
    const lensGroundRing = new THREE.Mesh(new THREE.RingGeometry(0.98, 1.14, 48), traceLensRingMat);
    lensGroundRing.rotation.x = -Math.PI / 2;
    lensGroundRing.position.y = 0.025;
    traceLensGroup.add(lensGroundRing);
    scene.add(traceLensGroup);

    // Player Rig (upgraded asynchronously to rigged `human_xbot.glb`)
    playerRig = createArchitecturalHumanoidStandIn({
      outfitColor: '#0f2942',
      accentColor: '#38bdf8',
      isBot: false
    });
    playerRig.root.position.set(state.player.x, state.player.y, state.player.z);
    playerRig.root.rotation.y = state.player.yaw;
    scene.add(playerRig.root);
    allHumanoidRigs.push({
      rig: playerRig,
      outfitColor: '#0f2942',
      accentColor: '#38bdf8',
      isBot: false,
      phaseOffset: 0
    });

    // Kick off default coastal sunlit HDRI
    applyHdriForMood(state.mood);
  }
  // Sleek Architectural Station Halo Rings + Slim Glass-Edge Wayfinding Pylons (zero floating crystals)
  const pylonOffsets = {
    merchant_kiosk: { dx: 1.05, dz: 0.15, rotY: -0.25 },
    kafka_rack: { dx: 1.35, dz: 0.15, rotY: 0.2 },
    gateway_trace: { dx: -1.35, dz: 0.15, rotY: -0.2 },
    ledger_console: { dx: 1.35, dz: 0.2, rotY: 0.15 },
    mitigation_deck: { dx: 1.85, dz: 0.2, rotY: -0.2 }
  };

  stations.forEach((st) => {
    let innerHaloMat = null;
    let outerHaloMat = null;
    let pylonEdgeMat = null;

    if (state.webgl) {
      const floorY = getSurfaceElevation(st.position.x, st.position.z);
      const g = new THREE.Group();
      g.position.set(st.position.x, floorY, st.position.z);

      // Flush architectural floor halo rings
      innerHaloMat = new THREE.MeshBasicMaterial({
        color: st.markerColor,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.42,
        depthWrite: false
      });
      const innerHalo = new THREE.Mesh(new THREE.RingGeometry(0.76, 0.85, 48), innerHaloMat);
      innerHalo.rotation.x = -Math.PI / 2;
      innerHalo.position.y = 0.015;
      g.add(innerHalo);

      outerHaloMat = new THREE.MeshBasicMaterial({
        color: st.markerColor,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.20,
        depthWrite: false
      });
      const outerHalo = new THREE.Mesh(new THREE.RingGeometry(0.92, 0.95, 48), outerHaloMat);
      outerHalo.rotation.x = -Math.PI / 2;
      outerHalo.position.y = 0.014;
      g.add(outerHalo);

      // Slim futuristic SF museum / campus kiosk wayfinding monolith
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
        color: st.markerColor,
        emissive: st.markerColor,
        emissiveIntensity: 0.85,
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
      st.kind === 'command_deck' ? 'WAR DECK' : 'TERMINAL',
      st.markerColor,
      () => ({ x: st.position.x, y: getSurfaceElevation(st.position.x, st.position.z) + 2.15, z: st.position.z })
    );

    interactables.push({
      id: st.id,
      type: 'station',
      data: st,
      radius: 3.1,
      prompt: `🔍 ${st.promptLabel}`,
      getPos: () => st.position,
      setHighlight: (on) => {
        label.el.classList.toggle('is-near', on);
        if (innerHaloMat) innerHaloMat.opacity = on ? 0.88 : 0.42;
        if (outerHaloMat) outerHaloMat.opacity = on ? 0.48 : 0.20;
        if (pylonEdgeMat) pylonEdgeMat.emissiveIntensity = on ? 1.45 : 0.85;
      }
    });
  });

  // Specialist NPCs (rigged `human_xbot.glb` clones with bespoke domain palettes)
  specialists.forEach((sp, idx) => {
    let rig = null;
    const baseY = getSurfaceElevation(sp.position.x, sp.position.z);
    if (state.webgl) {
      rig = createArchitecturalHumanoidStandIn({
        outfitColor: sp.outfitColor,
        accentColor: sp.accentColor,
        isBot: false
      });
      rig.root.position.set(sp.position.x, baseY, sp.position.z);
      rig.root.rotation.y = sp.facingYaw;
      scene.add(rig.root);
      allHumanoidRigs.push({
        rig,
        outfitColor: sp.outfitColor,
        accentColor: sp.accentColor,
        isBot: false,
        phaseOffset: 0.7 + idx * 1.15
      });
    }

    const label = registerLabel(
      sp.id,
      sp.name,
      sp.badge,
      sp.accentColor,
      () => ({ x: sp.position.x, y: baseY + 2.08, z: sp.position.z })
    );
    state.specialistBadges.set(sp.id, label.el);

    interactables.push({
      id: sp.id,
      type: 'specialist',
      data: sp,
      rig,
      baseY,
      radius: 2.9,
      prompt: `💬 Talk to ${sp.name} (${sp.badge})`,
      getPos: () => sp.position,
      setHighlight: (on) => {
        label.el.classList.toggle('is-near', on);
        if (rig?.ringMat) rig.ringMat.opacity = on ? 0.82 : 0.0;
      }
    });
  });

  // Campus Dogs (`dog_lab.glb` ~0.68m for Biscuit, `dog_golden.glb` ~0.52m for Mochi)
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
      'CAMPUS DOG',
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

  // Campus Cats (`cat_calico.glb` ~0.36m for Pixel, `cat_tuxedo.glb` ~0.36m for Nimbus)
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
      'CAMPUS CAT',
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

  // Soaring Coastal Seabirds (`bird_stork.glb` ~1.1m wingspan with `storkFly_B_` AnimationMixer)
  if (state.webgl) {
    (wildlife.birds || []).forEach((b, idx) => {
      const birdRig = createBirdStandIn();
      scene.add(birdRig.root);
      birdEntities.push({ data: b, idx, ...birdRig });
    });

    loadGlbOnce(MODEL_URLS.birdStork).then((gltf) => {
      if (!gltf?.scene || state.disposed) return;
      const flyClip = (gltf.animations || []).find(a => a.name === 'storkFly_B_') || gltf.animations?.[0] || null;
      birdEntities.forEach((bEnt) => {
        try {
          const birdClone = gltf.scene.clone(true);
          const normalized = normalizeModelToGround(birdClone, {
            targetSpan: 1.1,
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

  // Cooperative AI Squad Bots (0..3 active dynamically, rigged `human_xbot.glb`)
  squadBots.forEach((bot, index) => {
    const pos = { x: bot.startPos.x, z: bot.startPos.z };
    let rig = null;
    if (state.webgl) {
      rig = createArchitecturalHumanoidStandIn({
        outfitColor: '#334155',
        accentColor: bot.color,
        isBot: true
      });
      rig.root.position.set(pos.x, getSurfaceElevation(pos.x, pos.z), pos.z);
      scene.add(rig.root);
      allHumanoidRigs.push({
        rig,
        outfitColor: '#334155',
        accentColor: bot.color,
        isBot: true,
        phaseOffset: 2.1 + index * 0.9
      });
    }

    const label = registerLabel(
      bot.id,
      `${bot.name} (AI)`,
      'SQUAD',
      bot.color,
      () => ({ x: pos.x, y: getSurfaceElevation(pos.x, pos.z) + 2.08, z: pos.z })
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
      prompt: `🤖 Check in with ${bot.name}`,
      getPos: () => botEntity.pos,
      isEnabled: () => botEntity.active,
      setHighlight: (on) => {
        label.el.classList.toggle('is-near', on);
        if (rig?.ringMat) rig.ringMat.opacity = on ? 0.82 : 0;
      }
    });
  });

  // Load `human_xbot.glb` once and upgrade Player, Specialists & Squad Bots
  if (state.webgl) {
    loadGlbOnce(MODEL_URLS.humanXbot).then((xbotGltf) => {
      if (!xbotGltf?.scene || state.disposed) return;
      for (const entry of allHumanoidRigs) {
        upgradeRigWithXbot(entry.rig, xbotGltf, entry);
      }
    });
  }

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
        blending: THREE.AdditiveBlending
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

  // Pointer orbit & click-to-interact (preserving slow-drag threshold > 6px from pointerdown)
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
    dragging = true;
    dragMoved = false;
    activePointerId = e.pointerId;
    downX = e.clientX;
    downY = e.clientY;
    lastPtrX = e.clientX;
    lastPtrY = e.clientY;
  }

  function onPointerMove(e) {
    if (!dragging || e.pointerId !== activePointerId) return;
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
    if (wasTap && state.nearestInteractable && !state.paused) {
      if (state.nearestInteractable.type === 'specialist' || state.nearestInteractable.type === 'bot') {
        state.nearestInteractable.rig?.triggerAgree?.();
      }
      onInteract(state.nearestInteractable);
    }
  }

  function onWheel(e) {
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
    if ((e.code === 'KeyE' || e.code === 'Space') && !state.paused && state.nearestInteractable) {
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
    const normalizedMood = mood === 'twilight' ? 'twilight' : 'golden';
    state.mood = normalizedMood;
    if (!state.webgl || !scene) return;

    if (normalizedMood === 'twilight') {
      if (!hdriCache.has('twilight')) {
        scene.background = new THREE.Color(0x0f172a);
      }
      if (scene.fog) {
        scene.fog.color?.setHex?.(0x0f172a);
        scene.fog.density = 0.0102;
      }
      if (hemiLight) {
        hemiLight.color?.setHex?.(0x93c5fd);
        hemiLight.groundColor?.setHex?.(0x0f172a);
        hemiLight.intensity = hdriCache.has('twilight') ? 0.32 : 0.65;
      }
      if (sunLight) {
        sunLight.color?.setHex?.(0x93c5fd);
        sunLight.intensity = 0.85;
        sunLight.position?.set?.(-24, 34, -18);
      }
      if (renderer) renderer.toneMappingExposure = 0.96;
      pavilionSoffitLights.forEach((pl) => { pl.intensity = 2.35; });
      pavilionDownlightMats.forEach((m) => { m.emissiveIntensity = 1.65; });
      bollardLightMats.forEach((m) => { m.emissiveIntensity = 1.75; });
      skylineWindowMats.forEach((m) => { m.emissiveIntensity = 0.65; });
    } else {
      if (!hdriCache.has('golden')) {
        scene.background = new THREE.Color(0xcbd5e1);
      }
      if (scene.fog) {
        scene.fog.color?.setHex?.(0xcbd5e1);
        scene.fog.density = 0.0085;
      }
      if (hemiLight) {
        hemiLight.color?.setHex?.(0xe2e8f0);
        hemiLight.groundColor?.setHex?.(0x334155);
        hemiLight.intensity = hdriCache.has('golden') ? 0.42 : 0.78;
      }
      if (sunLight) {
        sunLight.color?.setHex?.(0xfff7ed);
        sunLight.intensity = 2.15;
        sunLight.position?.set?.(28, 42, 24);
      }
      if (renderer) renderer.toneMappingExposure = 1.0;
      pavilionSoffitLights.forEach((pl) => { pl.intensity = 0.38; });
      pavilionDownlightMats.forEach((m) => { m.emissiveIntensity = 0.55; });
      bollardLightMats.forEach((m) => { m.emissiveIntensity = 0.42; });
      skylineWindowMats.forEach((m) => { m.emissiveIntensity = 0.0; });
    }

    applyHdriForMood(normalizedMood);
  }

  let prevTime = performance.now();
  const projVec = new THREE.Vector3();

  function tick(now) {
    if (state.disposed) return;
    requestAnimationFrame(tick);
    const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
    prevTime = now;
    const elapsed = now * 0.001;

    // 1. Player movement, elevation & footstep surface cadence
    let moveRight = 0;
    let moveForward = 0;
    if (!state.paused) {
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

      let nextX = state.player.x + worldVx * topSpeed * dt;
      let nextZ = state.player.z + worldVz * topSpeed * dt;

      // Octagonal courtyard fountain collision + campus perimeter boundary
      const fountainDist = Math.hypot(nextX, nextZ - 2);
      if (fountainDist < 1.82 && fountainDist > 0.001) {
        nextX = (nextX / fountainDist) * 1.82;
        nextZ = 2 + ((nextZ - 2) / fountainDist) * 1.82;
      }
      const radial = Math.hypot(nextX, nextZ + 4);
      if (radial > 36.5) {
        nextX = (nextX / radial) * 36.5;
        nextZ = -4 + ((nextZ + 4) / radial) * 36.5;
      }

      state.player.x = nextX;
      state.player.z = nextZ;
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
      playerRig.mixer?.update?.(dt);
    }

    // 2. Specialist rigged idle & conversational gaze orientation
    interactables.forEach((item) => {
      if (item.type === 'specialist' && item.rig) {
        const dx = state.player.x - item.data.position.x;
        const dz = state.player.z - item.data.position.z;
        const targetYaw = Math.hypot(dx, dz) < 4.5 ? Math.atan2(dx, dz) : item.data.facingYaw;
        item.rig.root.rotation.y = lerpAngle(item.rig.root.rotation.y, targetYaw, dt * 4.2);
        item.rig.setLocomotion('idle', 1.0);
        item.rig.mixer?.update?.(dt);
      }
    });

    // 3. Cooperative AI Squad Bots autonomous patrolling & skeletal gait
    botEntities.forEach((bot) => {
      bot.active = bot.index < state.activeBotCount;
      if (bot.rig) bot.rig.root.visible = bot.active;
      if (!bot.active) {
        bot.label.el.style.display = 'none';
        return;
      }
      const wp = bot.data.waypoints[bot.wpIndex];
      const dx = wp.x - bot.pos.x;
      const dz = wp.z - bot.pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.35) {
        const step = Math.min(dist, 3.15 * dt);
        bot.pos.x += (dx / dist) * step;
        bot.pos.z += (dz / dist) * step;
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
          bot.wpIndex = (bot.wpIndex + 1) % bot.data.waypoints.length;
          bot.dwellRemaining = bot.data.waypoints[bot.wpIndex].dwellSeconds;
          bot.hasAnnouncedWp = false;
        }
      }
      if (bot.rig) {
        const by = getSurfaceElevation(bot.pos.x, bot.pos.z);
        bot.rig.root.position.set(bot.pos.x, by, bot.pos.z);
        bot.rig.root.rotation.y = bot.yaw;
        bot.rig.mixer?.update?.(dt);
      }
    });

    // 4. Living Dogs, Cats & Soaring Coastal Seabirds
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
          dog.pos.x += (dx / dist) * Math.min(dist, spd);
          dog.pos.z += (dz / dist) * Math.min(dist, spd);
          dog.yaw = lerpAngle(dog.yaw, Math.atan2(dx, dz), dt * 6);
          dog.isMoving = true;
        } else {
          dog.waitTimer -= dt;
          if (dog.waitTimer <= 0) {
            const ang = Math.random() * Math.PI * 2;
            const r = Math.random() * dog.data.roamRadius;
            dog.targetX = dog.data.home.x + Math.cos(ang) * r;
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
      const angle = elapsed * d.speed + d.phase;
      const bx = d.orbitCenter.x + Math.cos(angle) * d.radius;
      const bz = d.orbitCenter.z + Math.sin(angle) * d.radius;
      const by = d.orbitCenter.y + Math.sin(elapsed * 1.8 + d.phase) * 0.42;
      b.root.position.set(bx, by, bz);
      // Tangent heading along circular thermal orbit (`+Z` forward)
      b.root.rotation.y = Math.atan2(-Math.sin(angle), Math.cos(angle));
      b.root.rotation.z = -0.16;
      if (b.mixer) {
        b.mixer.update(dt);
      } else if (b.placeholder?.visible) {
        const flap = Math.sin(elapsed * 9.5 + d.phase) * 0.45;
        b.leftWing.rotation.z = flap;
        b.rightWing.rotation.z = -flap;
      }
    });

    // 5. Fountain spray, coastal breeze tree sway, golden sparkles & Trace Lens guide beam
    if (state.webgl) {
      fountainDrops.forEach((d) => {
        const t = (elapsed * 1.15 + d.phase) % 1;
        const r = 0.14 + t * 1.08;
        d.mesh.position.set(Math.cos(d.angle) * r, 1.55 + Math.sin(t * Math.PI) * 0.52 - t * 1.02, Math.sin(d.angle) * r);
      });

      if (waterMesh) {
        waterMesh.position.y = 0.48 + Math.sin(elapsed * 2.4) * 0.008;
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
        guidedItem = interactables.find(it => it.id === state.guidedTargetId && (!it.isEnabled || it.isEnabled())) || null;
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

    // 7. Render 3D camera + project uncluttered spatial labels
    const labelRange = state.labelsMinimal ? 8.5 : 28.0;

    if (state.webgl && renderer && scene && camera) {
      const camX = state.player.x + Math.sin(state.camera.yaw) * Math.cos(state.camera.pitch) * state.camera.distance;
      const camZ = state.player.z + Math.cos(state.camera.yaw) * Math.cos(state.camera.pitch) * state.camera.distance;
      const camY = Math.max(1.35, state.player.y + 1.25 + Math.sin(state.camera.pitch) * state.camera.distance);
      camera.position.set(camX, camY, camZ);
      camera.lookAt(state.player.x, state.player.y + 1.32, state.player.z);

      renderer.render(scene, camera);

      const cw = container.clientWidth || window.innerWidth;
      const ch = container.clientHeight || window.innerHeight;
      for (const item of labelItems) {
        const botMatch = botEntities.find(b => b.data.id === item.id);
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
      // Clean 2D architectural site-plan fallback for WebGL-disabled headless browsers
      const cw = fallbackCanvas.width;
      const ch = fallbackCanvas.height;
      fallbackCtx.fillStyle = state.mood === 'twilight' ? '#0f172a' : '#1e293b';
      fallbackCtx.fillRect(0, 0, cw, ch);
      const scale = Math.min(cw, ch) / 72;
      const toScreen = (wx, wz) => [cw / 2 + wx * scale, ch / 2 + (wz + 4) * scale];

      for (const st of stations) {
        const [sx, sy] = toScreen(st.position.x, st.position.z);
        fallbackCtx.fillStyle = st.markerColor;
        fallbackCtx.beginPath();
        fallbackCtx.arc(sx, sy, 6, 0, Math.PI * 2);
        fallbackCtx.fill();
      }
      if (state.guidedTargetId) {
        const guided = interactables.find(it => it.id === state.guidedTargetId);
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
        const botMatch = botEntities.find(b => b.data.id === item.id);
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

  requestAnimationFrame(tick);

  return {
    getPlayerPosition: () => ({ x: state.player.x, z: state.player.z }),
    getNearestInteractable: () => state.nearestInteractable,
    triggerNearestInteract: () => {
      if (state.nearestInteractable) {
        if (state.nearestInteractable.type === 'specialist' || state.nearestInteractable.type === 'bot') {
          state.nearestInteractable.rig?.triggerAgree?.();
        }
        onInteract(state.nearestInteractable);
      }
    },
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
      const dog = dogEntities.find(d => d.data.id === petId);
      if (dog) {
        dog.happyTimer = 3.2;
        spawnGoldenSparkles(dog.pos.x, dog.pos.z);
      }
      const cat = catEntities.find(c => c.data.id === petId);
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
      state.player.x = x;
      state.player.z = z + 1.9;
      state.player.y = getSurfaceElevation(state.player.x, state.player.z);
      state.player.yaw = Math.PI;
    },
    onBotComms: (fn) => { onBotCommsCallback = fn; },
    onNearChange: (fn) => { onNearChangeCallback = fn; },
    dispose: () => {
      state.disposed = true;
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
