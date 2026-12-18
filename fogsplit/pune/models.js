// Hand-built procedural models for the named Pune landmarks.
//
// FIDELITY: positions come from OpenStreetMap / public listings (see landmarks.js `position`), but every model here is an
// ARTISTIC approximation at "hero scale" (larger than the real footprint so it reads at city zoom). The game labels them
// as such. Nothing here is a measured reconstruction.
import * as THREE from 'three';

const HERO = 2.2;

function makeMats() {
  const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.04, ...extra });
  return {
    stone: std('#8d7c68', { roughness: 0.88 }),
    darkStone: std('#5c5145', { roughness: 0.9 }),
    sandstone: std('#c4a987', { roughness: 0.82 }),
    teak: std('#3b2517', { roughness: 0.78 }),
    brass: std('#d4a348', { roughness: 0.34, metalness: 0.76 }),
    saffron: std('#ff6a00', { roughness: 0.6, emissive: new THREE.Color('#b83e00'), emissiveIntensity: 0.38, side: THREE.DoubleSide }),
    lime: std('#dfd7c4', { roughness: 0.74 }),
    roofTile: std('#9c4427', { roughness: 0.8 }),
    warm: std('#bd9974'),
    concrete: std('#8f969e', { roughness: 0.74 }),
    lawn: std('#2f6c38', { roughness: 0.94 }),
    fountainWater: std('#2494ab', { roughness: 0.12, metalness: 0.35, emissive: new THREE.Color('#105a6e'), emissiveIntensity: 0.42 }),
    warmGlow: std('#ffcf78', { roughness: 0.3, emissive: new THREE.Color('#ffb84d'), emissiveIntensity: 1.05 }),
    glass: std('#234c68', { roughness: 0.16, metalness: 0.68, emissive: new THREE.Color('#0c2d42'), emissiveIntensity: 0.45 }),
    glassWarm: std('#5f8ea6', { roughness: 0.18, metalness: 0.58, emissive: new THREE.Color('#4a3414'), emissiveIntensity: 0.42 }),
    metro: std('#6d4cb8', { roughness: 0.35, metalness: 0.55, emissive: new THREE.Color('#3b1f7a'), emissiveIntensity: 0.25 }),
    metroGlass: std('#7ca8c4', { roughness: 0.18, metalness: 0.45, transparent: true, opacity: 0.78 }),
    pier: std('#b5b2a8', { roughness: 0.74 }),
    neonPink: new THREE.MeshBasicMaterial({ color: '#ff3d9a' }),
    neonCyan: new THREE.MeshBasicMaterial({ color: '#35e8ff' }),
    neonGold: new THREE.MeshBasicMaterial({ color: '#ffc84a' }),
    lamp: new THREE.MeshBasicMaterial({ color: '#ffe3a8', toneMapped: false }),
    ember: new THREE.MeshBasicMaterial({ color: '#ffd98a', toneMapped: false }),
    emberHalo: new THREE.MeshBasicMaterial({ color: '#ffbe55', transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
    uplight: new THREE.MeshBasicMaterial({ color: '#ffc66d', transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
  };
}

const box = (w, h, d, mat, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y + h / 2, z);
  m.castShadow = true; m.receiveShadow = true;
  return m;
};
const cyl = (rt, rb, h, mat, x = 0, y = 0, z = 0, seg = 14) => {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  m.position.set(x, y + h / 2, z);
  m.castShadow = true;
  return m;
};

function signTexture(text, fg = '#ffffff', bg = '#0f2236') {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, 512, 128);
  g.strokeStyle = fg; g.lineWidth = 5; g.strokeRect(6, 6, 500, 116);
  g.fillStyle = fg; g.font = '700 54px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 256, 68, 480);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const sign = (text, w, h, x, y, z, fg, bg) => {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: signTexture(text, fg, bg), toneMapped: false }));
  m.position.set(x, y, z);
  return m;
};

function rng(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }

// ---- individual models (local origin = ground point, +x east, -z north) ----
function wada(m) {
  const g = new THREE.Group();
  const S = 0.13 * HERO; // wall length (hero scale)
  const wallH = 0.056, baseH = 0.028, t = 0.015;
  const half = S / 2;

  // Stepped Deccan basalt lower course + dressed brick-lime upper ramparts on all 4 sides
  const addWall = (w, d, x, z) => {
    g.add(box(w + 0.004, baseH, d + 0.004, m.darkStone, x, 0, z));
    g.add(box(w, wallH - baseH, d, m.stone, x, baseH, z));
    g.add(box(w + 0.003, 0.0035, d + 0.003, m.sandstone, x, wallH, z));
  };
  addWall(S, t, 0, -half);
  addWall(S, t, 0, half);
  addWall(t, S, -half, 0);
  addWall(t, S, half, 0);

  // Crenellated parapet merlons along all 4 ramparts (single instanced draw call)
  const merlonCoords = [];
  const step = 0.018;
  for (let p = -half + 0.022; p <= half - 0.022; p += step) {
    if (Math.abs(p) > 0.048) merlonCoords.push([p, -half, true]); // leave Dilli Darwaza clear
    merlonCoords.push([p, half, true]);
    merlonCoords.push([-half, p, false]);
    merlonCoords.push([half, p, false]);
  }
  const merlons = new THREE.InstancedMesh(new THREE.BoxGeometry(0.0085, 0.008, 0.006), m.stone, merlonCoords.length);
  const md = new THREE.Object3D();
  for (let i = 0; i < merlonCoords.length; i++) {
    const [mx, mz, alongX] = merlonCoords[i];
    md.position.set(mx, wallH + 0.007, mz);
    md.rotation.set(0, alongX ? 0 : Math.PI / 2, 0);
    md.updateMatrix();
    merlons.setMatrixAt(i, md.matrix);
  }
  merlons.castShadow = true;
  g.add(merlons);

  // 9 sturdy circular bastions with stepped basalt bases, stone cornice rings, and domed turrets
  const bastions = [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1], [-1, 0], [1, 0], [0.5, 1]];
  for (const [cx, cz] of bastions) {
    if (cx === 0 && cz === -1) continue; // north center belongs to the Dilli Darwaza complex
    const bx = cx * half, bz = cz * half;
    const bh = wallH * 1.24;
    g.add(cyl(0.015, 0.019, baseH * 1.05, m.darkStone, bx, 0, bz, 12));
    g.add(cyl(0.0135, 0.0155, bh - baseH, m.stone, bx, baseH, bz, 12));
    g.add(cyl(0.016, 0.0145, 0.004, m.sandstone, bx, bh, bz, 12));
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.0125, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), m.sandstone);
    dome.position.set(bx, bh + 0.0035, bz);
    dome.castShadow = true;
    g.add(dome);
    g.add(cyl(0.0007, 0.0022, 0.007, m.brass, bx, bh + 0.015, bz, 6));
  }
  // 9th bastion on the northeast flank so all 9 historic bastions stand distinct
  const b9x = half * 0.52, b9z = -half;
  g.add(cyl(0.014, 0.018, baseH * 1.05, m.darkStone, b9x, 0, b9z, 12));
  g.add(cyl(0.0125, 0.0145, wallH * 1.22 - baseH, m.stone, b9x, baseH, b9z, 12));
  const dome9 = new THREE.Mesh(new THREE.SphereGeometry(0.0115, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), m.sandstone);
  dome9.position.set(b9x, wallH * 1.22 + 0.002, b9z);
  g.add(dome9);

  // Ornate Dilli Darwaza (North Gate): twin fortified gate bastions, pointed Maratha arch, iron-studded teak doors & Nagarkhana
  const gateZ = -half;
  for (const sx of [-1, 1]) {
    const gx = sx * 0.036;
    g.add(cyl(0.018, 0.022, baseH * 1.15, m.darkStone, gx, 0, gateZ - 0.004, 12));
    g.add(cyl(0.016, 0.0185, wallH * 1.52 - baseH, m.stone, gx, baseH, gateZ - 0.004, 12));
    g.add(cyl(0.0185, 0.0165, 0.0045, m.sandstone, gx, wallH * 1.52, gateZ - 0.004, 12));
    const gDome = new THREE.Mesh(new THREE.SphereGeometry(0.014, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), m.sandstone);
    gDome.position.set(gx, wallH * 1.52 + 0.004, gateZ - 0.004);
    g.add(gDome);
    g.add(cyl(0.0008, 0.0024, 0.008, m.brass, gx, wallH * 1.52 + 0.017, gateZ - 0.004, 6));
  }
  // Pointed Maratha archway frame
  const arch = new THREE.Shape();
  arch.moveTo(-0.025, 0); arch.lineTo(-0.025, 0.068); arch.lineTo(0.025, 0.068); arch.lineTo(0.025, 0); arch.lineTo(-0.025, 0);
  const hole = new THREE.Path();
  hole.moveTo(-0.015, 0); hole.lineTo(-0.015, 0.032);
  hole.quadraticCurveTo(-0.014, 0.046, 0, 0.052);
  hole.quadraticCurveTo(0.014, 0.046, 0.015, 0.032);
  hole.lineTo(0.015, 0);
  arch.holes.push(hole);
  const archMesh = new THREE.Mesh(new THREE.ExtrudeGeometry(arch, { depth: 0.026, bevelEnabled: false }), m.sandstone);
  archMesh.position.set(0, 0, gateZ - 0.013);
  archMesh.castShadow = true;
  g.add(archMesh);

  // Recessed iron-studded teak double doors with brass spikes
  g.add(box(0.027, 0.044, 0.006, m.teak, 0, 0, gateZ - 0.002));
  for (let row = 0; row < 3; row++) for (let col = -2; col <= 2; col++) {
    if (col === 0) continue;
    g.add(box(0.0022, 0.0022, 0.003, m.brass, col * 0.0052, 0.011 + row * 0.01, gateZ - 0.006));
  }

  // Carved timber Nagarkhana (upper drum-gallery pavilion) above the Dilli Darwaza with warm golden glow
  const nY = 0.068;
  g.add(box(0.056, 0.005, 0.032, m.teak, 0, nY, gateZ - 0.001));
  g.add(box(0.038, 0.022, 0.018, m.warmGlow, 0, nY + 0.005, gateZ - 0.001)); // glowing golden interior gallery
  for (const px of [-0.022, -0.009, 0.009, 0.022]) {
    g.add(box(0.004, 0.025, 0.004, m.teak, px, nY + 0.005, gateZ - 0.013));
    g.add(box(0.004, 0.025, 0.004, m.teak, px, nY + 0.005, gateZ + 0.011));
  }
  g.add(box(0.054, 0.004, 0.03, m.teak, 0, nY + 0.029, gateZ - 0.001));
  const nagRoof = new THREE.Mesh(new THREE.ConeGeometry(0.044, 0.019, 4), m.roofTile);
  nagRoof.rotation.y = Math.PI / 4;
  nagRoof.scale.set(1.15, 1, 0.68);
  nagRoof.position.set(0, nY + 0.042, gateZ - 0.001);
  nagRoof.castShadow = true;
  g.add(nagRoof);

  // Fluttering saffron Bhagwa Zenda flag atop a slim brass mast on the north-west gate bastion
  const mastX = -0.036, mastZ = gateZ - 0.004, mastBase = wallH * 1.52 + 0.016;
  g.add(cyl(0.001, 0.0014, 0.046, m.brass, mastX, mastBase, mastZ, 6));
  const flagShape = new THREE.Shape();
  flagShape.moveTo(0, 0);
  flagShape.lineTo(0.036, -0.005);
  flagShape.lineTo(0.026, -0.011);
  flagShape.lineTo(0.034, -0.018);
  flagShape.lineTo(0, -0.022);
  flagShape.closePath();
  const flagMesh = new THREE.Mesh(new THREE.ShapeGeometry(flagShape), m.saffron);
  flagMesh.position.set(mastX, mastBase + 0.044, mastZ);
  flagMesh.userData.flutter = true;
  g.add(flagMesh);

  // Terraced heritage courtyard lawn + sandstone cross garden walkways
  g.add(box(S - t * 1.5, 0.003, S - t * 1.5, m.lawn, 0, 0, 0));
  g.add(box(0.016, 0.004, S - t * 2.2, m.sandstone, 0, 0, 0));
  g.add(box(S - t * 2.2, 0.004, 0.016, m.sandstone, 0, 0, 0));

  // Weathered Deccan basalt plinths of the 1828 palace halls (kept clear of the central fountain)
  const r = rng(1732);
  const plinthSlots = [
    [-0.072, -0.056, 0.044, 0.036, 0.012], [0.072, -0.056, 0.042, 0.034, 0.011],
    [-0.074, 0.058, 0.048, 0.04, 0.014], [0.074, 0.058, 0.046, 0.038, 0.013],
    [0, 0.078, 0.068, 0.028, 0.015], [-0.088, 0.0, 0.024, 0.042, 0.009], [0.088, 0.0, 0.024, 0.042, 0.009]
  ];
  for (const [px, pz, pw, pd, ph] of plinthSlots) {
    g.add(box(pw, ph, pd, m.darkStone, px, 0.002, pz));
    g.add(box(pw - 0.006, ph * 0.55, pd - 0.006, m.stone, px, 0.002 + ph, pz));
  }

  // Shimmering turquoise-blue Hazari Karanje (16-petal lotus fountain pool) at the courtyard heart
  g.add(cyl(0.028, 0.031, 0.005, m.sandstone, 0, 0.002, 0, 16));
  g.add(cyl(0.024, 0.024, 0.0055, m.fountainWater, 0, 0.0025, 0, 16));
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const petal = box(0.0045, 0.0035, 0.012, m.lime, Math.cos(a) * 0.011, 0.0065, Math.sin(a) * 0.011);
    petal.rotation.y = -a + Math.PI / 2;
    g.add(petal);
  }
  g.add(cyl(0.003, 0.005, 0.011, m.sandstone, 0, 0.007, 0, 8));

  // 4 warm golden heritage uplight pools along the fort walls so it glows majestically at golden hour
  const uplightPositions = [
    [-0.072, gateZ - 0.016], [0.072, gateZ - 0.016],
    [half + 0.016, -0.055], [half + 0.016, 0.055]
  ];
  for (const [ux, uz] of uplightPositions) {
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.006, wallH * 0.95, 10, 1, true), m.uplight);
    cone.position.set(ux, wallH * 0.48, uz);
    g.add(cone);
  }
  void r;
  return g;
}

function mall(m) {
  const g = new THREE.Group();
  g.add(box(0.26, 0.05, 0.17, m.concrete, 0, 0, 0));
  g.add(box(0.255, 0.05, 0.165, m.glass, 0, 0.05, 0));
  g.add(box(0.2, 0.012, 0.12, m.glassWarm, 0.01, 0.1, 0));
  g.add(box(0.12, 0.02, 0.1, m.concrete, -0.2, 0, 0.02)); // parking deck
  g.add(sign('WEST END MALL', 0.16, 0.04, 0, 0.145, 0.088, '#ffd37a', '#10223a'));
  return g;
}

function colony(m) {
  const g = new THREE.Group();
  const r = rng(560);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    const h = 0.03 + r() * 0.035;
    const b = box(0.04, h, 0.04, r() < 0.5 ? m.lime : m.warm, (i - 1.5) * 0.058 + (r() - 0.5) * 0.006, 0, (j - 1.5) * 0.058 + (r() - 0.5) * 0.006);
    g.add(b);
    g.add(box(0.043, 0.006, 0.043, m.roofTile, b.position.x, h, b.position.z));
  }
  g.add(sign('WIRELESS COLONY', 0.17, 0.035, 0, 0.09, 0.14, '#35e8ff', '#0e1c30'));
  return g;
}

function highstreet(m) {
  const g = new THREE.Group();
  const r = rng(1771);
  for (let side = -1; side <= 1; side += 2) for (let i = 0; i < 8; i++) {
    const h = 0.04 + r() * 0.05;
    g.add(box(0.045, h, 0.05, r() < 0.5 ? m.concrete : m.warm, (i - 3.5) * 0.052, 0, side * 0.055));
    const neon = [m.neonPink, m.neonCyan, m.neonGold][Math.floor(r() * 3)];
    g.add(box(0.036, 0.006, 0.003, neon, (i - 3.5) * 0.052, 0.022, side * 0.028));
  }
  const lights = new THREE.InstancedMesh(new THREE.SphereGeometry(0.003, 6, 6), m.lamp, 24);
  const d = new THREE.Object3D();
  for (let i = 0; i < 24; i++) { d.position.set((i - 11.5) * 0.0165, 0.07 + Math.sin(i * 0.9) * 0.004, 0); d.updateMatrix(); lights.setMatrixAt(i, d.matrix); }
  g.add(lights);
  g.add(sign('BALEWADI HIGH STREET', 0.22, 0.04, 0, 0.12, 0, '#ff3d9a', '#160f24'));
  return g;
}

function metroStation(m) {
  const g = new THREE.Group();
  g.add(box(0.5, 0.012, 0.032, m.concrete, 0, 0.09, 0));
  for (let i = -2; i <= 2; i++) g.add(cyl(0.006, 0.0085, 0.09, m.pier, i * 0.11, 0, 0, 8));
  g.add(box(0.21, 0.026, 0.052, m.concrete, 0, 0.102, 0));
  g.add(box(0.214, 0.005, 0.055, m.metro, 0, 0.126, 0)); // sleek metallic Pune Metro violet accent band
  g.add(box(0.19, 0.014, 0.054, m.warmGlow, 0, 0.108, 0));
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.031, 0.031, 0.22, 16, 1, false, 0, Math.PI), m.metroGlass);
  roof.rotation.z = Math.PI / 2;
  roof.position.set(0, 0.142, 0);
  g.add(roof);
  g.add(sign('PUNE METRO · LINE 3', 0.18, 0.035, 0, 0.19, 0.03, '#e9d5ff', '#1e1638'));
  return g;
}

function campus(m) {
  const g = new THREE.Group();
  g.add(box(0.2, 0.03, 0.16, m.concrete, 0, 0, 0));
  const towers = [[-0.06, 0.2, 0.05, 0.05, -0.04], [0.02, 0.16, 0.05, 0.06, 0.05], [0.075, 0.12, 0.045, 0.05, -0.045]];
  for (const [x, h, w, d, z] of towers) {
    g.add(box(w, h, d, m.glass, x, 0.03, z));
    g.add(box(w + 0.004, 0.004, d + 0.004, m.neonCyan, x, 0.03 + h, z));
  }
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.035, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), m.glassWarm);
  dome.position.set(-0.01, 0.03, 0.05); g.add(dome);
  g.add(sign('MICROSOFT · COMMERZONE', 0.2, 0.034, 0, 0.27, 0.085, '#8bd4ff', '#0d1b2c'));
  return g;
}

function palace(m) {
  const g = new THREE.Group();
  g.add(box(0.2, 0.012, 0.13, m.lawn, 0, 0, 0));
  g.add(box(0.15, 0.05, 0.05, m.lime, 0, 0.012, 0));
  g.add(box(0.05, 0.075, 0.056, m.lime, 0, 0.012, 0));
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.022, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), m.lime);
  dome.position.set(0, 0.087, 0); g.add(dome);
  for (const x of [-0.07, 0.07]) g.add(box(0.034, 0.062, 0.058, m.lime, x, 0.012, 0));
  for (let i = -5; i <= 5; i++) g.add(box(0.006, 0.034, 0.006, m.lime, i * 0.0125, 0.012, 0.03));
  return g;
}

function temple(m) {
  const g = new THREE.Group();
  g.add(box(0.06, 0.02, 0.06, m.stone, 0, 0, 0));
  for (let i = 0; i < 4; i++) g.add(cyl(0.02 - i * 0.004, 0.026 - i * 0.004, 0.018, m.darkStone, 0, 0.02 + i * 0.017, 0, 8));
  g.add(cyl(0.001, 0.004, 0.02, m.neonGold, 0, 0.09, 0, 6));
  return g;
}

function fort(m) {
  const g = new THREE.Group();
  const r = 0.09, n = 18;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const w = box(0.034, 0.03, 0.008, m.darkStone, Math.cos(a) * r, 0, Math.sin(a) * r);
    w.rotation.y = -a + Math.PI / 2; g.add(w);
  }
  g.add(cyl(0.01, 0.012, 0.05, m.stone, 0, 0, 0, 8));
  return g;
}

// Tasteful tiny hilltop ember/star marker so Sahyadri Western Ghats ridges stay natural and pristine.
function beacon(m, height = 0.06) {
  const g = new THREE.Group();
  const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.0012, 0.0016, height, 6), m.brass);
  pin.position.y = height * 0.5;
  g.add(pin);
  const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.0085, 0), m.ember);
  star.position.y = height + 0.006;
  g.add(star);
  const halo = new THREE.Mesh(new THREE.CircleGeometry(0.022, 12), m.emberHalo);
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = 0.004;
  g.add(halo);
  return g;
}

const BUILDERS = { wada, mall, colony, highstreet, metro: metroStation, campus, palace, temple, fort };

// Returns { group, models: [{ id, group }] } with every landmark positioned on the supplied terrain field.
export function buildLandmarkModels({ landmarks, worldOf, heightAt, headingAt }) {
  const mats = makeMats();
  const root = new THREE.Group();
  root.name = 'pune-landmarks';
  const placed = [];
  for (const l of landmarks) {
    const { x, z } = worldOf(l);
    const ground = heightAt(x, z);
    const build = BUILDERS[l.model];
    const group = new THREE.Group();
    if (build) {
      const model = build(mats);
      group.add(model);
      if (l.model === 'metro' && headingAt) model.rotation.y = headingAt(x, z) ?? 0;
    }
    if (l.tier === 'far') group.add(beacon(mats, 0.06));
    group.position.set(x, ground, z);
    group.userData = { id: l.id, name: l.name };
    root.add(group);
    placed.push({ id: l.id, group, x, z, ground });
  }
  return { group: root, placed };
}
