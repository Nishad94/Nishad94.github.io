// Root Cause Wilds · Three.js 3D Biophilic Campus, Pavilions, Characters & Wildlife Engine
import * as THREE from 'three';

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function lerpAngle(a, b, t) {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

function makeProceduralTexture(drawFn, repeatX = 1, repeatY = 1, size = 256) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  drawFn(ctx, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildHumanoid({ outfitColor = '#2563eb', accentColor = '#6ee7b7', hairColor = '#1e293b', skinColor = '#f1c29b', isBot = false }) {
  const root = new THREE.Group();

  const shadowMat = new THREE.MeshBasicMaterial({ color: 0x06130e, transparent: true, opacity: 0.28, depthWrite: false });
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.52, 20), shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  root.add(shadow);

  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 });
  const jacketMat = new THREE.MeshStandardMaterial({ color: outfitColor, roughness: 0.62, metalness: 0.08 });
  const accentMat = new THREE.MeshStandardMaterial({ color: accentColor, emissive: accentColor, emissiveIntensity: 0.35, roughness: 0.4 });
  const skinMat = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.72 });
  const hairMat = new THREE.MeshStandardMaterial({ color: hairColor, roughness: 0.8 });

  const legGeo = new THREE.CapsuleGeometry(0.11, 0.42, 4, 8);
  const leftLegPivot = new THREE.Group();
  leftLegPivot.position.set(-0.15, 0.68, 0);
  const leftLeg = new THREE.Mesh(legGeo, pantsMat);
  leftLeg.position.y = -0.28;
  leftLegPivot.add(leftLeg);

  const rightLegPivot = new THREE.Group();
  rightLegPivot.position.set(0.15, 0.68, 0);
  const rightLeg = new THREE.Mesh(legGeo, pantsMat);
  rightLeg.position.y = -0.28;
  rightLegPivot.add(rightLeg);

  bodyGroup.add(leftLegPivot, rightLegPivot);

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.46, 6, 12), jacketMat);
  torso.position.y = 1.05;
  bodyGroup.add(torso);

  // Lanyard / badge strip
  const badge = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.2, 0.04), accentMat);
  badge.position.set(0.08, 1.08, 0.25);
  bodyGroup.add(badge);

  // Backpack for player/bots
  if (isBot !== null) {
    const pack = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 0.38, 0.18),
      new THREE.MeshStandardMaterial({ color: isBot ? 0x334155 : 0x0f172a, roughness: 0.7 })
    );
    pack.position.set(0, 1.06, -0.24);
    bodyGroup.add(pack);
  }

  const armGeo = new THREE.CapsuleGeometry(0.085, 0.38, 4, 8);
  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-0.34, 1.26, 0);
  const leftArm = new THREE.Mesh(armGeo, jacketMat);
  leftArm.position.y = -0.22;
  leftArmPivot.add(leftArm);

  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.34, 1.26, 0);
  const rightArm = new THREE.Mesh(armGeo, jacketMat);
  rightArm.position.y = -0.22;
  rightArmPivot.add(rightArm);

  bodyGroup.add(leftArmPivot, rightArmPivot);

  const headGroup = new THREE.Group();
  headGroup.position.y = 1.58;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.23, 16, 14), skinMat);
  headGroup.add(head);

  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.245, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), hairMat);
  hair.position.y = 0.03;
  hair.rotation.x = -0.18;
  headGroup.add(hair);

  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
  const leftEye = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), eyeMat);
  leftEye.position.set(-0.08, 0.02, 0.21);
  const rightEye = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), eyeMat);
  rightEye.position.set(0.08, 0.02, 0.21);
  headGroup.add(leftEye, rightEye);

  if (isBot) {
    // Cute headset / visor antenna for AI Squad Bots
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.08, 0.08), accentMat);
    visor.position.set(0, 0.03, 0.21);
    headGroup.add(visor);
  }

  bodyGroup.add(headGroup);

  const ringGeo = new THREE.RingGeometry(0.52, 0.64, 28);
  const ringMat = new THREE.MeshBasicMaterial({ color: accentColor, side: THREE.DoubleSide, transparent: true, opacity: 0.0 });
  const highlightRing = new THREE.Mesh(ringGeo, ringMat);
  highlightRing.rotation.x = -Math.PI / 2;
  highlightRing.position.y = 0.03;
  root.add(highlightRing);

  return {
    root,
    bodyGroup,
    headGroup,
    leftLegPivot,
    rightLegPivot,
    leftArmPivot,
    rightArmPivot,
    highlightRing,
    ringMat
  };
}

function buildQuadruped({ coatColor = '#e0a84a', isCat = false }) {
  const root = new THREE.Group();
  const scale = isCat ? 0.72 : 1.0;

  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.38 * scale, 16),
    new THREE.MeshBasicMaterial({ color: 0x06130e, transparent: true, opacity: 0.24, depthWrite: false })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  root.add(shadow);

  const rig = new THREE.Group();
  rig.scale.setScalar(scale);
  root.add(rig);

  const furMat = new THREE.MeshStandardMaterial({ color: coatColor, roughness: 0.78 });
  const bellyMat = new THREE.MeshStandardMaterial({ color: isCat && coatColor === '#1f2937' ? '#f8fafc' : '#fef3c7', roughness: 0.85 });
  const darkMat = new THREE.MeshBasicMaterial({ color: 0x111827 });

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.42, 6, 10), furMat);
  body.rotation.x = Math.PI / 2;
  body.position.y = 0.36;
  rig.add(body);

  const chest = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 10), bellyMat);
  chest.position.set(0, 0.33, 0.22);
  rig.add(chest);

  const head = new THREE.Group();
  head.position.set(0, 0.52, 0.32);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 12), furMat);
  head.add(skull);

  const snout = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, isCat ? 0.04 : 0.12, 4, 8), bellyMat);
  snout.rotation.x = Math.PI / 2;
  snout.position.set(0, -0.03, isCat ? 0.14 : 0.19);
  head.add(snout);

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 8), darkMat);
  nose.position.set(0, -0.01, isCat ? 0.2 : 0.27);
  head.add(nose);

  const earGeo = new THREE.ConeGeometry(isCat ? 0.065 : 0.07, isCat ? 0.14 : 0.16, 6);
  const leftEar = new THREE.Mesh(earGeo, furMat);
  leftEar.position.set(-0.1, 0.16, 0.02);
  leftEar.rotation.z = 0.2;
  const rightEar = new THREE.Mesh(earGeo, furMat);
  rightEar.position.set(0.1, 0.16, 0.02);
  rightEar.rotation.z = -0.2;
  head.add(leftEar, rightEar);

  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 8), darkMat);
  eyeL.position.set(-0.065, 0.03, 0.15);
  const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 8), darkMat);
  eyeR.position.set(0.065, 0.03, 0.15);
  head.add(eyeL, eyeR);
  rig.add(head);

  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.42, -0.3);
  const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, isCat ? 0.32 : 0.22, 4, 8), furMat);
  tail.position.set(0, 0.12, -0.08);
  tail.rotation.x = -0.6;
  tailPivot.add(tail);
  rig.add(tailPivot);

  const legs = [];
  const legGeo = new THREE.CapsuleGeometry(0.055, 0.18, 4, 6);
  for (const [lx, lz] of [[-0.11, 0.19], [0.11, 0.19], [-0.11, -0.19], [0.11, -0.19]]) {
    const legPivot = new THREE.Group();
    legPivot.position.set(lx, 0.26, lz);
    const leg = new THREE.Mesh(legGeo, furMat);
    leg.position.y = -0.11;
    legPivot.add(leg);
    rig.add(legPivot);
    legs.push(legPivot);
  }

  const ringMat = new THREE.MeshBasicMaterial({ color: 0xfde047, side: THREE.DoubleSide, transparent: true, opacity: 0 });
  const highlightRing = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.52, 24), ringMat);
  highlightRing.rotation.x = -Math.PI / 2;
  highlightRing.position.y = 0.03;
  root.add(highlightRing);

  return { root, rig, head, tailPivot, legs, ringMat };
}

function buildBird(color) {
  const root = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.6 });
  const wingMat = new THREE.MeshStandardMaterial({ color, roughness: 0.5, side: THREE.DoubleSide });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.18, 4, 8), mat);
  body.rotation.x = Math.PI / 2;
  root.add(body);

  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.09, 5), new THREE.MeshStandardMaterial({ color: 0xfbbf24 }));
  beak.rotation.x = Math.PI / 2;
  beak.position.z = 0.16;
  root.add(beak);

  const wingGeo = new THREE.PlaneGeometry(0.28, 0.14);
  const leftWing = new THREE.Group();
  const lwMesh = new THREE.Mesh(wingGeo, wingMat);
  lwMesh.rotation.x = -Math.PI / 2;
  lwMesh.position.x = -0.14;
  leftWing.add(lwMesh);

  const rightWing = new THREE.Group();
  const rwMesh = new THREE.Mesh(wingGeo, wingMat);
  rwMesh.rotation.x = -Math.PI / 2;
  rwMesh.position.x = 0.14;
  rightWing.add(rwMesh);

  root.add(leftWing, rightWing);
  return { root, leftWing, rightWing };
}

export function createCampusWorld({
  container,
  labelLayer,
  specialists,
  stations,
  wildlife,
  squadBots,
  onInteract
}) {
  const state = {
    webgl: true,
    mood: 'golden', // 'golden' | 'twilight'
    highQuality: !window.matchMedia?.('(pointer: coarse)').matches,
    player: { x: 0, z: 16.5, yaw: Math.PI, speed: 0, walkPhase: 0 },
    camera: { yaw: 0, pitch: 0.44, distance: 8.6 },
    keys: new Set(),
    joystick: { dx: 0, dz: 0 },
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
  let sunLight = null;
  let hemiLight = null;
  let skyMat = null;
  let waterMesh = null;
  const fountainDrops = [];
  const swayingTrees = [];
  const lanterns = [];
  const floatingHearts = [];
  const interactables = [];
  const labelItems = [];
  const stationBeacons = new Map();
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
    renderer.toneMappingExposure = 1.08;
    const maxDpr = state.highQuality ? 2.0 : 1.65;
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
        if (dist <= target.radius + 4.5) onInteract(target);
      }
    });
    labelLayer.appendChild(el);
    const entry = { id, el, worldPosFn };
    labelItems.push(entry);
    return entry;
  }

  let playerRig = null;

  if (state.webgl) {
    scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0xdbeafe, 0.011);

    camera = new THREE.PerspectiveCamera(
      50,
      (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight),
      0.2,
      180
    );

    // Sky dome
    const skyGeo = new THREE.SphereGeometry(110, 24, 16);
    skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color(0x38bdf8) },
        horizonColor: { value: new THREE.Color(0xfef3c7) },
        bottomColor: { value: new THREE.Color(0x86efac) }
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
        uniform vec3 topColor;
        uniform vec3 horizonColor;
        uniform vec3 bottomColor;
        varying vec3 vWorldPos;
        void main() {
          float h = normalize(vWorldPos).y;
          vec3 col = h > 0.0
            ? mix(horizonColor, topColor, pow(clamp(h, 0.0, 1.0), 0.55))
            : mix(horizonColor, bottomColor, clamp(-h * 3.0, 0.0, 1.0));
          gl_FragColor = vec4(col, 1.0);
        }
      `
    });
    scene.add(new THREE.Mesh(skyGeo, skyMat));

    hemiLight = new THREE.HemisphereLight(0xfef9c3, 0x3f6212, 1.05);
    scene.add(hemiLight);

    sunLight = new THREE.DirectionalLight(0xfffbeb, 1.75);
    sunLight.position.set(26, 38, 22);
    scene.add(sunLight);

    // Procedural textures
    const grassTex = makeProceduralTexture((ctx, s) => {
      ctx.fillStyle = '#3f7d4c';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 1800; i++) {
        ctx.fillStyle = i % 3 === 0 ? '#4d9159' : i % 3 === 1 ? '#356b40' : '#65a34e';
        ctx.fillRect((Math.random() * s) | 0, (Math.random() * s) | 0, 3, 5);
      }
    }, 24, 24);

    const stoneTex = makeProceduralTexture((ctx, s) => {
      ctx.fillStyle = '#e5e0d5';
      ctx.fillRect(0, 0, s, s);
      ctx.strokeStyle = '#cbc3b4';
      ctx.lineWidth = 3;
      const step = s / 4;
      for (let i = 0; i <= 4; i++) {
        ctx.beginPath();
        ctx.moveTo(0, i * step);
        ctx.lineTo(s, i * step);
        ctx.moveTo(i * step, 0);
        ctx.lineTo(i * step, s);
        ctx.stroke();
      }
    }, 8, 8);

    const woodTex = makeProceduralTexture((ctx, s) => {
      ctx.fillStyle = '#8b5a2b';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#9c6634' : '#7c4e23';
        ctx.fillRect(0, i * (s / 8), s, s / 8 - 2);
      }
    }, 6, 6);

    // Park Meadow Ground
    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(72, 48),
      new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.92 })
    );
    ground.rotation.x = -Math.PI / 2;
    scene.add(ground);

    // Stone Plaza & Connecting Walkways
    const stoneMat = new THREE.MeshStandardMaterial({ map: stoneTex, roughness: 0.78 });
    const plaza = new THREE.Mesh(new THREE.CylinderGeometry(11.2, 11.4, 0.08, 36), stoneMat);
    plaza.position.set(0, 0.04, 2);
    scene.add(plaza);

    const addWalkway = (x1, z1, x2, z2, width = 3.2) => {
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, 0.07, len), stoneMat);
      mesh.position.set((x1 + x2) / 2, 0.035, (z1 + z2) / 2);
      mesh.rotation.y = Math.atan2(dx, dz);
      scene.add(mesh);
    };
    addWalkway(0, 20, 0, 2, 3.6);       // South Entrance to Courtyard
    addWalkway(0, 2, -20, -8, 3.0);     // Courtyard to Kafka Pavilion
    addWalkway(0, 2, 20, -8, 3.0);      // Courtyard to Payments Hall
    addWalkway(0, 2, 0, -22, 3.4);      // Courtyard to Command Terrace

    // Central Fountain & Koi Pond
    const fountainGroup = new THREE.Group();
    fountainGroup.position.set(0, 0.08, 2);
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(3.2, 0.28, 12, 32),
      new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.65 })
    );
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.24;
    fountainGroup.add(rim);

    waterMesh = new THREE.Mesh(
      new THREE.CircleGeometry(3.05, 32),
      new THREE.MeshStandardMaterial({
        color: 0x0ea5e9,
        emissive: 0x0369a1,
        emissiveIntensity: 0.22,
        roughness: 0.14,
        metalness: 0.15,
        transparent: true,
        opacity: 0.86
      })
    );
    waterMesh.rotation.x = -Math.PI / 2;
    waterMesh.position.y = 0.22;
    fountainGroup.add(waterMesh);

    const spire = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.55, 1.35, 16),
      new THREE.MeshStandardMaterial({ color: 0xe7e5e4, roughness: 0.5 })
    );
    spire.position.y = 0.65;
    fountainGroup.add(spire);

    const dropMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.8 });
    for (let i = 0; i < 14; i++) {
      const drop = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 6), dropMat);
      fountainGroup.add(drop);
      fountainDrops.push({ mesh: drop, angle: (i / 14) * Math.PI * 2, phase: i * 0.45 });
    }
    scene.add(fountainGroup);

    // Park Benches
    const benchWood = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.72 });
    const benchIron = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.5 });
    const addBench = (x, z, rotY) => {
      const g = new THREE.Group();
      g.position.set(x, 0.08, z);
      g.rotation.y = rotY;
      const seat = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.1, 0.62), benchWood);
      seat.position.y = 0.44;
      const back = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.45, 0.08), benchWood);
      back.position.set(0, 0.72, -0.26);
      back.rotation.x = -0.14;
      const legL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.44, 0.56), benchIron);
      legL.position.set(-0.85, 0.22, 0);
      const legR = legL.clone();
      legR.position.x = 0.85;
      g.add(seat, back, legL, legR);
      scene.add(g);
    };
    addBench(-4.2, 0.6, 0.9);
    addBench(4.4, 0.6, -0.9);
    addBench(-4.2, 5.2, 0.35);
    addBench(0, 10.5, Math.PI);

    // Build the 3 Open-Air Glass Pavilions
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xdbeafe,
      transparent: true,
      opacity: 0.28,
      roughness: 0.08,
      metalness: 0.1,
      side: THREE.DoubleSide
    });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.38, metalness: 0.68 });

    const buildPavilion = ({ x, z, w, d, h = 4.6, floorMat, accentHex, openSide }) => {
      const g = new THREE.Group();
      g.position.set(x, 0, z);

      const floor = new THREE.Mesh(new THREE.BoxGeometry(w, 0.22, d), floorMat);
      floor.position.y = 0.11;
      g.add(floor);

      const roofFrame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.6, 0.24, d + 0.6), steelMat);
      roofFrame.position.y = h;
      g.add(roofFrame);

      const skylight = new THREE.Mesh(new THREE.PlaneGeometry(w - 1.2, d - 1.2), glassMat);
      skylight.rotation.x = -Math.PI / 2;
      skylight.position.y = h + 0.13;
      g.add(skylight);

      const trim = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.66, 0.09, d + 0.66),
        new THREE.MeshStandardMaterial({ color: accentHex, emissive: accentHex, emissiveIntensity: 0.65, roughness: 0.3 })
      );
      trim.position.y = h + 0.15;
      g.add(trim);

      // Corner pillars
      for (const [px, pz] of [[-w / 2 + 0.25, -d / 2 + 0.25], [w / 2 - 0.25, -d / 2 + 0.25], [-w / 2 + 0.25, d / 2 - 0.25], [w / 2 - 0.25, d / 2 - 0.25]]) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, h, 10), steelMat);
        col.position.set(px, h / 2, pz);
        g.add(col);
      }

      // Semi-open glass walls (leaving wide open entrance toward courtyard)
      if (openSide !== 'north') {
        const backGlass = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.6, h - 0.5), glassMat);
        backGlass.position.set(0, h / 2, -d / 2 + 0.1);
        g.add(backGlass);
      }
      if (openSide !== 'west') {
        const westGlass = new THREE.Mesh(new THREE.PlaneGeometry(d - 0.6, h - 0.5), glassMat);
        westGlass.rotation.y = Math.PI / 2;
        westGlass.position.set(-w / 2 + 0.1, h / 2, 0);
        g.add(westGlass);
      }
      if (openSide !== 'east') {
        const eastGlass = new THREE.Mesh(new THREE.PlaneGeometry(d - 0.6, h - 0.5), glassMat);
        eastGlass.rotation.y = Math.PI / 2;
        eastGlass.position.set(w / 2 - 0.1, h / 2, 0);
        g.add(eastGlass);
      }

      scene.add(g);
    };

    // 1. West: Kafka Streaming Pavilion
    buildPavilion({
      x: -20,
      z: -8,
      w: 12.5,
      d: 11,
      floorMat: new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.2 }),
      accentHex: 0x38bdf8,
      openSide: 'east'
    });

    // Server racks inside Kafka Pavilion
    const rackTex = makeProceduralTexture((ctx, s) => {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, s, s);
      for (let row = 0; row < 12; row++) {
        const y = 10 + row * 20;
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(14, y, s - 28, 14);
        ctx.fillStyle = row % 4 === 0 ? '#f59e0b' : '#38bdf8';
        ctx.fillRect(22, y + 4, 24, 6);
        ctx.fillStyle = '#22d3ee';
        ctx.fillRect(60, y + 4, (row * 29) % 120 + 30, 6);
      }
    });
    const rackMat = new THREE.MeshStandardMaterial({ map: rackTex, emissiveMap: rackTex, emissive: 0xffffff, emissiveIntensity: 0.45, roughness: 0.4 });
    for (let i = 0; i < 4; i++) {
      const rack = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.7, 0.9), rackMat);
      rack.position.set(-23.2 + i * 1.45, 1.55, -11.2);
      scene.add(rack);
    }

    // 2. East: Payments & Gateway Timber Hall
    buildPavilion({
      x: 20,
      z: -8,
      w: 12.5,
      d: 11,
      floorMat: new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.65 }),
      accentHex: 0xfbbf24,
      openSide: 'west'
    });

    // Gateway trace desk props inside Payments Hall
    const deskMesh = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.88, 1.3), benchWood);
    deskMesh.position.set(22.5, 0.62, -10.5);
    scene.add(deskMesh);
    for (const dx of [-0.75, 0.75]) {
      const screen = new THREE.Mesh(
        new THREE.BoxGeometry(1.15, 0.72, 0.07),
        new THREE.MeshStandardMaterial({ color: 0x111827, emissive: 0xf59e0b, emissiveIntensity: 0.42 })
      );
      screen.position.set(22.5 + dx, 1.42, -10.6);
      screen.rotation.y = -0.35;
      scene.add(screen);
    }

    // 3. North: Ledger & Incident Command Terrace
    buildPavilion({
      x: 0,
      z: -22,
      w: 17.5,
      d: 10.5,
      h: 4.9,
      floorMat: new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.6 }),
      accentHex: 0xc084fc,
      openSide: 'south' // open front toward park
    });

    // Command Terrace consoles
    const ledgerDesk = new THREE.Mesh(
      new THREE.BoxGeometry(2.8, 0.95, 1.2),
      new THREE.MeshStandardMaterial({ color: 0x1e1b4b, roughness: 0.4 })
    );
    ledgerDesk.position.set(-7.2, 0.68, -24.8);
    scene.add(ledgerDesk);

    const warTable = new THREE.Mesh(
      new THREE.CylinderGeometry(1.65, 1.35, 0.96, 20),
      new THREE.MeshStandardMaterial({ color: 0x311042, emissive: 0xdb2777, emissiveIntensity: 0.28, roughness: 0.35 })
    );
    warTable.position.set(4.5, 0.68, -23.8);
    scene.add(warTable);

    // Courtyard Merchant Kiosk prop
    const kioskStand = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.55, 1.45, 14),
      new THREE.MeshStandardMaterial({ color: 0x064e3b, emissive: 0x10b981, emissiveIntensity: 0.25, roughness: 0.4 })
    );
    kioskStand.position.set(5.5, 0.75, 6.5);
    scene.add(kioskStand);

    // Lush Campus Trees & Lanterns
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.9 });
    const leafPalettes = [0x22c55e, 0x16a34a, 0x4ade80, 0x84cc16, 0xf9a8d4]; // includes subtle cherry-blossom trees!
    const treeCoords = [
      [-11, 10], [11, 10], [-14, 3], [14, 3], [-10, -14], [10, -14],
      [-28, 2], [28, 2], [-27, -16], [27, -16], [-16, -24], [16, -24],
      [-7, 17], [7, 17], [-18, 14], [18, 14], [-25, 11], [25, 11],
      [-31, -7], [31, -7], [-12, -29], [12, -29], [0, -31]
    ];
    treeCoords.forEach(([tx, tz], idx) => {
      const tree = new THREE.Group();
      tree.position.set(tx, 0, tz);
      const scale = 0.85 + (idx % 4) * 0.16;
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22 * scale, 0.34 * scale, 2.4 * scale, 8), trunkMat);
      trunk.position.y = 1.2 * scale;
      tree.add(trunk);

      const canopyGroup = new THREE.Group();
      canopyGroup.position.y = 2.6 * scale;
      const leafMat = new THREE.MeshStandardMaterial({ color: leafPalettes[idx % leafPalettes.length], roughness: 0.78 });
      for (const [cx, cy, cz, cr] of [[0, 0.5, 0, 1.45], [-0.8, 0.1, 0.4, 1.05], [0.85, 0.15, -0.3, 1.1], [0, 0.2, -0.75, 1.0]]) {
        const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(cr * scale, 1), leafMat);
        puff.position.set(cx * scale, cy * scale, cz * scale);
        canopyGroup.add(puff);
      }
      tree.add(canopyGroup);
      const tShadow = new THREE.Mesh(
        new THREE.CircleGeometry(1.65 * scale, 16),
        new THREE.MeshBasicMaterial({ color: 0x052e16, transparent: true, opacity: 0.22, depthWrite: false })
      );
      tShadow.rotation.x = -Math.PI / 2;
      tShadow.position.y = 0.02;
      tree.add(tShadow);

      scene.add(tree);
      swayingTrees.push({ canopyGroup, phase: idx * 0.7 });
    });

    // Warm Garden Pathway Lanterns
    for (const [lx, lz] of [[-2.4, 13], [2.4, 13], [-9.5, -2.2], [9.5, -2.2], [-2.5, -13], [2.5, -13]]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 2.2, 8), steelMat);
      post.position.set(lx, 1.1, lz);
      const bulbMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfacc15, emissiveIntensity: 0.55 });
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 10), bulbMat);
      bulb.position.set(lx, 2.28, lz);
      scene.add(post, bulb);
      lanterns.push(bulbMat);
    }

    // Player Avatar
    playerRig = buildHumanoid({ outfitColor: '#0ea5e9', accentColor: '#6ee7b7', hairColor: '#0f172a', isBot: false });
    playerRig.root.position.set(state.player.x, 0, state.player.z);
    scene.add(playerRig.root);
  }

  // Interactive Stations + Beacons
  stations.forEach((st) => {
    let beacon = null;
    let ringMat = null;
    if (state.webgl) {
      const g = new THREE.Group();
      g.position.set(st.position.x, 0, st.position.z);
      const crystalMat = new THREE.MeshStandardMaterial({
        color: st.markerColor,
        emissive: st.markerColor,
        emissiveIntensity: 0.75,
        roughness: 0.2,
        metalness: 0.3
      });
      beacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), crystalMat);
      beacon.position.y = 2.35;
      g.add(beacon);

      ringMat = new THREE.MeshBasicMaterial({ color: st.markerColor, side: THREE.DoubleSide, transparent: true, opacity: 0.48 });
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.75, 0.95, 28), ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.25;
      g.add(ring);
      scene.add(g);
      stationBeacons.set(st.id, { beacon, crystalMat, ringMat });
    }

    const label = registerLabel(
      st.id,
      st.name,
      st.kind === 'command_deck' ? 'WAR DECK' : 'TERMINAL',
      st.markerColor,
      () => ({ x: st.position.x, y: 2.95, z: st.position.z })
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
        if (ringMat) ringMat.opacity = on ? 0.92 : 0.42;
      }
    });
  });

  // Specialist NPCs
  specialists.forEach((sp) => {
    let rig = null;
    if (state.webgl) {
      rig = buildHumanoid({
        outfitColor: sp.outfitColor,
        accentColor: sp.accentColor,
        hairColor: sp.hairColor,
        isBot: null
      });
      rig.root.position.set(sp.position.x, 0, sp.position.z);
      rig.root.rotation.y = sp.facingYaw;
      scene.add(rig.root);
    }

    const label = registerLabel(
      sp.id,
      sp.name,
      sp.badge,
      sp.accentColor,
      () => ({ x: sp.position.x, y: 2.25, z: sp.position.z })
    );
    state.specialistBadges.set(sp.id, label.el);

    interactables.push({
      id: sp.id,
      type: 'specialist',
      data: sp,
      rig,
      radius: 2.9,
      prompt: `💬 Talk to ${sp.name} (${sp.badge})`,
      getPos: () => sp.position,
      setHighlight: (on) => {
        label.el.classList.toggle('is-near', on);
        if (rig) rig.ringMat.opacity = on ? 0.85 : 0.0;
      }
    });
  });

  // Campus Dogs
  wildlife.dogs.forEach((dog, idx) => {
    const pos = { x: dog.home.x, z: dog.home.z };
    let rig = null;
    if (state.webgl) {
      rig = buildQuadruped({ coatColor: dog.coatColor, isCat: false });
      rig.root.position.set(pos.x, 0, pos.z);
      scene.add(rig.root);
    }
    const label = registerLabel(dog.id, `${dog.name} 🐕`, 'GOOD BOY', '#fde047', () => ({ x: pos.x, y: 1.15, z: pos.z }));
    const entity = {
      data: dog,
      pos,
      yaw: idx * 1.8,
      targetX: dog.home.x,
      targetZ: dog.home.z,
      waitTimer: 1.5,
      happyTimer: 0,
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
        if (rig) rig.ringMat.opacity = on ? 0.85 : 0;
      }
    });
  });

  // Campus Cats
  wildlife.cats.forEach((cat) => {
    const pos = { x: cat.position.x, z: cat.position.z };
    let rig = null;
    if (state.webgl) {
      rig = buildQuadruped({ coatColor: cat.coatColor, isCat: true });
      rig.root.position.set(pos.x, 0, pos.z);
      rig.root.rotation.y = 0.6;
      scene.add(rig.root);
    }
    const label = registerLabel(cat.id, `${cat.name} 🐈`, 'CAMPUS CAT', '#fbcfe8', () => ({ x: pos.x, y: 0.98, z: pos.z }));
    const entity = { data: cat, pos, happyTimer: 0, rig };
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
        if (rig) rig.ringMat.opacity = on ? 0.85 : 0;
      }
    });
  });

  // Campus Birds
  if (state.webgl) {
    wildlife.birds.forEach((b) => {
      const bird = buildBird(b.color);
      scene.add(bird.root);
      birdEntities.push({ data: b, ...bird });
    });
  }

  // Cooperative AI Squad Bots (0..3 active dynamically)
  squadBots.forEach((bot, index) => {
    const pos = { x: bot.startPos.x, z: bot.startPos.z };
    let rig = null;
    if (state.webgl) {
      rig = buildHumanoid({ outfitColor: '#334155', accentColor: bot.color, hairColor: '#475569', isBot: true });
      rig.root.position.set(pos.x, 0, pos.z);
      scene.add(rig.root);
    }
    const label = registerLabel(bot.id, `${bot.name} (AI)`, 'SQUAD', bot.color, () => ({ x: pos.x, y: 2.22, z: pos.z }));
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
      botEntity,
      radius: 2.6,
      prompt: `🤖 Check in with ${bot.name}`,
      getPos: () => botEntity.pos,
      isEnabled: () => botEntity.active,
      setHighlight: (on) => {
        label.el.classList.toggle('is-near', on);
        if (rig) rig.ringMat.opacity = on ? 0.8 : 0;
      }
    });
  });

  function spawnHeartBurst(x, z) {
    if (!state.webgl) return;
    const heartMat = new THREE.MeshBasicMaterial({ color: 0xfb7185, transparent: true, opacity: 1 });
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), heartMat.clone());
      m.position.set(x + (Math.random() - 0.5) * 0.5, 0.9 + i * 0.15, z + (Math.random() - 0.5) * 0.5);
      scene.add(m);
      floatingHearts.push({ mesh: m, life: 1.2 });
    }
  }

  // Pointer orbit & click-to-interact
  let dragging = false;
  let dragMoved = false;
  let downX = 0;
  let downY = 0;
  let lastPtrX = 0;
  let lastPtrY = 0;
  let activePointerId = null;

  const targetCanvas = state.webgl ? renderer.domElement : fallbackCanvas;
  targetCanvas.addEventListener('pointerdown', (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    dragging = true;
    dragMoved = false;
    activePointerId = e.pointerId;
    downX = e.clientX;
    downY = e.clientY;
    lastPtrX = e.clientX;
    lastPtrY = e.clientY;
  });

  window.addEventListener('pointermove', (e) => {
    if (!dragging || e.pointerId !== activePointerId) return;
    const dx = e.clientX - lastPtrX;
    const dy = e.clientY - lastPtrY;
    if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) dragMoved = true;
    lastPtrX = e.clientX;
    lastPtrY = e.clientY;
    state.camera.yaw -= dx * 0.0065;
    state.camera.pitch = clamp(state.camera.pitch + dy * 0.0045, 0.2, 1.05);
  });

  window.addEventListener('pointerup', (e) => {
    if (e.pointerId !== activePointerId) return;
    const wasTap = dragging && !dragMoved;
    dragging = false;
    activePointerId = null;
    if (wasTap && state.nearestInteractable && !state.paused) {
      // Allow tapping canvas when standing right beside an interactable
      onInteract(state.nearestInteractable);
    }
  });

  targetCanvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    state.camera.distance = clamp(state.camera.distance + e.deltaY * 0.006, 5.2, 14.5);
  }, { passive: false });

  function onKeyDown(e) {
    if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    state.keys.add(e.code);
    if ((e.code === 'KeyE' || e.code === 'Space') && !state.paused && state.nearestInteractable) {
      e.preventDefault();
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
    if (state.webgl) {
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
    state.mood = mood;
    if (!state.webgl) return;
    if (mood === 'twilight') {
      skyMat.uniforms.topColor.value.setHex(0x0f172a);
      skyMat.uniforms.horizonColor.value.setHex(0x312e81);
      skyMat.uniforms.bottomColor.value.setHex(0x064e3b);
      scene.fog.color.setHex(0x1e1b4b);
      hemiLight.color.setHex(0x818cf8);
      hemiLight.groundColor.setHex(0x064e3b);
      hemiLight.intensity = 0.72;
      sunLight.color.setHex(0xc4b5fd);
      sunLight.intensity = 0.75;
      lanterns.forEach(m => { m.emissiveIntensity = 1.6; });
    } else {
      skyMat.uniforms.topColor.value.setHex(0x38bdf8);
      skyMat.uniforms.horizonColor.value.setHex(0xfef3c7);
      skyMat.uniforms.bottomColor.value.setHex(0x86efac);
      scene.fog.color.setHex(0xdbeafe);
      hemiLight.color.setHex(0xfef9c3);
      hemiLight.groundColor.setHex(0x3f6212);
      hemiLight.intensity = 1.05;
      sunLight.color.setHex(0xfffbeb);
      sunLight.intensity = 1.75;
      lanterns.forEach(m => { m.emissiveIntensity = 0.45; });
    }
  }

  let prevTime = performance.now();
  const projVec = new THREE.Vector3();

  function tick(now) {
    if (state.disposed) return;
    requestAnimationFrame(tick);
    const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
    prevTime = now;
    const elapsed = now * 0.001;

    // 1. Player movement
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
      const sprint = state.keys.has('ShiftLeft') || state.keys.has('ShiftRight') ? 1.48 : 1.0;
      const topSpeed = 6.8 * sprint * Math.min(1, mag);
      const sinY = Math.sin(state.camera.yaw);
      const cosY = Math.cos(state.camera.yaw);
      const worldVx = normR * cosY - normF * sinY;
      const worldVz = -normR * sinY - normF * cosY;

      let nextX = state.player.x + worldVx * topSpeed * dt;
      let nextZ = state.player.z + worldVz * topSpeed * dt;

      // Soft circular campus boundary + fountain collision
      const fountainDist = Math.hypot(nextX, nextZ - 2);
      if (fountainDist < 3.65 && fountainDist > 0.001) {
        nextX = (nextX / fountainDist) * 3.65;
        nextZ = 2 + ((nextZ - 2) / fountainDist) * 3.65;
      }
      const radial = Math.hypot(nextX, nextZ + 4);
      if (radial > 36) {
        nextX = (nextX / radial) * 36;
        nextZ = -4 + ((nextZ + 4) / radial) * 36;
      }

      state.player.x = nextX;
      state.player.z = nextZ;
      state.player.yaw = lerpAngle(state.player.yaw, Math.atan2(worldVx, worldVz), Math.min(1, dt * 12));
      state.player.walkPhase += dt * topSpeed * 1.65;
      state.player.speed = topSpeed;
    } else {
      state.player.speed = 0;
    }

    if (playerRig) {
      playerRig.root.position.set(state.player.x, 0, state.player.z);
      playerRig.root.rotation.y = state.player.yaw;
      const swing = state.player.speed > 0.1 ? Math.sin(state.player.walkPhase) * 0.55 : 0;
      playerRig.leftLegPivot.rotation.x = swing;
      playerRig.rightLegPivot.rotation.x = -swing;
      playerRig.leftArmPivot.rotation.x = -swing * 0.8;
      playerRig.rightArmPivot.rotation.x = swing * 0.8;
      playerRig.bodyGroup.position.y = state.player.speed > 0.1 ? Math.abs(Math.cos(state.player.walkPhase)) * 0.05 : Math.sin(elapsed * 2.2) * 0.015;
    }

    // 2. Specialist subtle idle animation
    interactables.forEach((item) => {
      if (item.type === 'specialist' && item.rig) {
        item.rig.bodyGroup.position.y = Math.sin(elapsed * 1.9 + item.data.position.x) * 0.02;
        const dx = state.player.x - item.data.position.x;
        const dz = state.player.z - item.data.position.z;
        if (Math.hypot(dx, dz) < 4.2) {
          item.rig.root.rotation.y = lerpAngle(item.rig.root.rotation.y, Math.atan2(dx, dz), dt * 4);
        }
      }
    });

    // 3. Squad Bots autonomous patrolling & comms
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
        const step = Math.min(dist, 3.1 * dt);
        bot.pos.x += (dx / dist) * step;
        bot.pos.z += (dz / dist) * step;
        bot.yaw = lerpAngle(bot.yaw, Math.atan2(dx, dz), dt * 8);
        if (bot.rig) {
          const s = Math.sin(elapsed * 7 + bot.index) * 0.45;
          bot.rig.leftLegPivot.rotation.x = s;
          bot.rig.rightLegPivot.rotation.x = -s;
          bot.rig.leftArmPivot.rotation.x = -s * 0.7;
          bot.rig.rightArmPivot.rotation.x = s * 0.7;
        }
      } else {
        if (bot.rig) {
          bot.rig.leftLegPivot.rotation.x = 0;
          bot.rig.rightLegPivot.rotation.x = 0;
        }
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
        bot.rig.root.position.set(bot.pos.x, 0, bot.pos.z);
        bot.rig.root.rotation.y = bot.yaw;
      }
    });

    // 4. Dogs, Cats & Birds
    dogEntities.forEach((dog, idx) => {
      if (dog.happyTimer > 0) dog.happyTimer -= dt;
      const pDist = Math.hypot(state.player.x - dog.pos.x, state.player.z - dog.pos.z);
      if (pDist < 3.4) {
        // Turn happily toward player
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
          if (dog.rig) {
            const trot = Math.sin(elapsed * 9 + idx) * 0.45;
            dog.rig.legs[0].rotation.x = trot;
            dog.rig.legs[3].rotation.x = trot;
            dog.rig.legs[1].rotation.x = -trot;
            dog.rig.legs[2].rotation.x = -trot;
          }
        } else {
          if (dog.rig) dog.rig.legs.forEach(l => { l.rotation.x = 0; });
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
        dog.rig.root.position.set(dog.pos.x, 0, dog.pos.z);
        dog.rig.root.rotation.y = dog.yaw;
        const wagFreq = dog.happyTimer > 0 || pDist < 3.4 ? 18 : 6.5;
        dog.rig.tailPivot.rotation.z = Math.sin(elapsed * wagFreq + idx) * 0.55;
      }
    });

    catEntities.forEach((cat, idx) => {
      if (cat.happyTimer > 0) cat.happyTimer -= dt;
      if (cat.rig) {
        const purrSpeed = cat.happyTimer > 0 ? 12 : 2.6;
        cat.rig.tailPivot.rotation.z = Math.sin(elapsed * purrSpeed + idx) * 0.35;
        cat.rig.head.rotation.y = Math.sin(elapsed * 1.2 + idx) * 0.22;
      }
    });

    birdEntities.forEach((b) => {
      const d = b.data;
      const angle = elapsed * d.speed + d.phase;
      const bx = d.orbitCenter.x + Math.cos(angle) * d.radius;
      const bz = d.orbitCenter.z + Math.sin(angle) * d.radius;
      const by = d.orbitCenter.y + Math.sin(elapsed * 2.1 + d.phase) * 0.45;
      b.root.position.set(bx, by, bz);
      b.root.rotation.y = -angle + Math.PI;
      const flap = Math.sin(elapsed * 13 + d.phase) * 0.65;
      b.leftWing.rotation.z = flap;
      b.rightWing.rotation.z = -flap;
    });

    // 5. Environment animations (fountain droplets, swaying trees, beacons, hearts)
    if (state.webgl) {
      fountainDrops.forEach((d) => {
        const t = (elapsed * 1.3 + d.phase) % 1;
        const r = 0.2 + t * 1.9;
        d.mesh.position.set(Math.cos(d.angle) * r, 1.25 + Math.sin(t * Math.PI) * 0.75 - t * 0.9, Math.sin(d.angle) * r);
      });
      swayingTrees.forEach((t) => {
        t.canopyGroup.rotation.z = Math.sin(elapsed * 1.1 + t.phase) * 0.025;
      });
      stationBeacons.forEach(({ beacon }) => {
        beacon.rotation.y = elapsed * 1.5;
        beacon.position.y = 2.32 + Math.sin(elapsed * 2.6) * 0.14;
      });
      for (let i = floatingHearts.length - 1; i >= 0; i--) {
        const h = floatingHearts[i];
        h.life -= dt;
        h.mesh.position.y += dt * 0.95;
        h.mesh.rotation.y += dt * 3;
        h.mesh.material.opacity = Math.max(0, h.life);
        if (h.life <= 0) {
          scene.remove(h.mesh);
          h.mesh.geometry.dispose();
          h.mesh.material.dispose();
          floatingHearts.splice(i, 1);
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

    // 7. Render 3D camera + project floating spatial labels
    if (state.webgl) {
      const camX = state.player.x + Math.sin(state.camera.yaw) * Math.cos(state.camera.pitch) * state.camera.distance;
      const camZ = state.player.z + Math.cos(state.camera.yaw) * Math.cos(state.camera.pitch) * state.camera.distance;
      const camY = Math.max(1.4, 1.25 + Math.sin(state.camera.pitch) * state.camera.distance);
      camera.position.set(camX, camY, camZ);
      camera.lookAt(state.player.x, 1.35, state.player.z);

      renderer.render(scene, camera);

      const cw = container.clientWidth || window.innerWidth;
      const ch = container.clientHeight || window.innerHeight;
      for (const item of labelItems) {
        const botMatch = botEntities.find(b => b.data.id === item.id);
        if (botMatch && !botMatch.active) continue;
        const wp = item.worldPosFn();
        const distToPlayer = Math.hypot(wp.x - state.player.x, wp.z - state.player.z);
        if (distToPlayer > 26) {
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
      // Clean 2D top-down radar fallback for WebGL-disabled headless browsers
      const cw = fallbackCanvas.width;
      const ch = fallbackCanvas.height;
      fallbackCtx.fillStyle = '#143326';
      fallbackCtx.fillRect(0, 0, cw, ch);
      const scale = Math.min(cw, ch) / 72;
      const toScreen = (wx, wz) => [cw / 2 + wx * scale, ch / 2 + (wz + 4) * scale];
      for (const st of stations) {
        const [sx, sy] = toScreen(st.position.x, st.position.z);
        fallbackCtx.fillStyle = st.markerColor;
        fallbackCtx.beginPath();
        fallbackCtx.arc(sx, sy, 7, 0, Math.PI * 2);
        fallbackCtx.fill();
      }
      const [px, py] = toScreen(state.player.x, state.player.z);
      fallbackCtx.fillStyle = '#38bdf8';
      fallbackCtx.beginPath();
      fallbackCtx.arc(px, py, 8, 0, Math.PI * 2);
      fallbackCtx.fill();

      for (const item of labelItems) {
        const botMatch = botEntities.find(b => b.data.id === item.id);
        if (botMatch && !botMatch.active) {
          item.el.style.display = 'none';
          continue;
        }
        const wp = item.worldPosFn();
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
      if (state.nearestInteractable) onInteract(state.nearestInteractable);
    },
    setJoystick: (dx, dz) => {
      state.joystick.dx = clamp(dx, -1, 1);
      state.joystick.dz = clamp(dz, -1, 1);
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
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, state.highQuality ? 2.0 : 1.25));
      }
    },
    setBotCount: (count) => {
      state.activeBotCount = clamp(Number(count) || 0, 0, squadBots.length);
    },
    getBotCount: () => state.activeBotCount,
    celebratePet: (petId) => {
      const dog = dogEntities.find(d => d.data.id === petId);
      if (dog) {
        dog.happyTimer = 3.5;
        spawnHeartBurst(dog.pos.x, dog.pos.z);
      }
      const cat = catEntities.find(c => c.data.id === petId);
      if (cat) {
        cat.happyTimer = 3.5;
        spawnHeartBurst(cat.pos.x, cat.pos.z);
      }
    },
    markStationComplete: (stationId) => {
      state.completedStations.add(stationId);
      const entry = stationBeacons.get(stationId);
      if (entry) {
        entry.crystalMat.color.setHex(0x34d399);
        entry.crystalMat.emissive.setHex(0x10b981);
      }
    },
    teleportNear: (x, z) => {
      state.player.x = x;
      state.player.z = z + 1.9;
      state.player.yaw = Math.PI;
    },
    onBotComms: (fn) => { onBotCommsCallback = fn; },
    onNearChange: (fn) => { onNearChangeCallback = fn; },
    dispose: () => {
      state.disposed = true;
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', onResize);
      if (renderer) renderer.dispose();
    }
  };
}
