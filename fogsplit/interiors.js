// FOGSPLIT — Swoop-In 3D Landmark Interior Explorer (Three.js 0.170.0)
// Isolated high-craft 3D dioramas for Shaniwar Wada (Pune) and Golden Gate Bridge (San Francisco),
// with interactive mode switching, animated landmarks, clickable plaques, HUD story reader,
// Anand Joshi AI guide handoff, and zero-leak GPU/DOM disposal.
import * as THREE from 'three';
import {
  INTERIORS,
  getInteriorById,
  getPlaqueById,
  getNextPlaque,
  isValidMode
} from './interiors-data.js';

const STYLE_ATTR = 'data-fogsplit-interiors-style';

const HUD_CSS = `
.interior-hud {
  position: fixed;
  inset: 0;
  z-index: 42;
  pointer-events: none;
  font-family: var(--font-sans, "Inter", "Segoe UI", system-ui, sans-serif);
  color: var(--text, #f3f7ff);
}
.interior-hud[hidden] { display: none; }
.interior-topbar {
  position: fixed;
  top: max(12px, env(safe-area-inset-top));
  left: 14px;
  right: 14px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 14px;
  border-radius: 16px;
  background: var(--glass-strong, rgba(10, 18, 32, 0.92));
  border: 1px solid rgba(148, 178, 218, 0.28);
  box-shadow: 0 14px 44px rgba(0, 0, 0, 0.48);
  backdrop-filter: blur(14px);
  pointer-events: auto;
}
.interior-top-left {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
  flex: 1 1 260px;
}
.interior-back-btn {
  flex: none;
  padding: 8px 13px;
  border-radius: 10px;
  border: 1px solid rgba(34, 227, 184, 0.55);
  background: rgba(34, 227, 184, 0.14);
  color: #22e3b8;
  font: 700 12.5px/1.1 var(--font-mono, ui-monospace, monospace);
  cursor: pointer;
  transition: background 0.15s ease, transform 0.15s ease;
}
.interior-back-btn:hover { background: rgba(34, 227, 184, 0.24); transform: translateY(-1px); }
.interior-back-btn:focus-visible,
.interior-mode-btn:focus-visible,
.interior-guide-btn:focus-visible,
.interior-pill:focus-visible,
.interior-nav-btn:focus-visible,
.interior-fidelity-badge:focus-visible {
  outline: 2px solid #22e3b8;
  outline-offset: 2px;
}
.interior-title-wrap {
  min-width: 0;
  display: grid;
  gap: 2px;
}
.interior-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.interior-title {
  margin: 0;
  font-size: 16px;
  font-weight: 800;
  letter-spacing: 0.01em;
  color: #f3f7ff;
}
.interior-fidelity-badge {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid rgba(247, 201, 72, 0.45);
  background: rgba(247, 201, 72, 0.12);
  color: #f7c948;
  font: 600 10.5px/1.2 var(--font-mono, ui-monospace, monospace);
  cursor: help;
}
.interior-subtitle {
  margin: 0;
  font-size: 12px;
  color: var(--text-soft, #9cb0cc);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.interior-top-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.interior-modes {
  display: inline-flex;
  padding: 3px;
  gap: 4px;
  border-radius: 11px;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(148, 178, 218, 0.2);
}
.interior-mode-btn {
  padding: 6px 11px;
  border-radius: 8px;
  border: 1px solid transparent;
  background: transparent;
  color: #cfe0f7;
  font: 600 12px/1.2 inherit;
  cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
}
.interior-mode-btn[aria-pressed="true"] {
  background: linear-gradient(135deg, rgba(255, 106, 0, 0.28), rgba(247, 201, 72, 0.22));
  border-color: rgba(247, 201, 72, 0.65);
  color: #fff6dc;
}
.interior-guide-btn {
  padding: 7px 13px;
  border-radius: 10px;
  border: 1px solid rgba(255, 106, 0, 0.6);
  background: linear-gradient(135deg, rgba(255, 106, 0, 0.24), rgba(247, 201, 72, 0.18));
  color: #ffe8c2;
  font: 700 12.5px/1.15 inherit;
  cursor: pointer;
  transition: background 0.15s ease, transform 0.15s ease;
}
.interior-guide-btn:hover { background: rgba(255, 106, 0, 0.34); transform: translateY(-1px); }

.interior-reader {
  position: fixed;
  left: 14px;
  bottom: max(14px, env(safe-area-inset-bottom));
  width: min(440px, calc(100vw - 28px));
  max-height: min(46dvh, 340px);
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 13px 15px;
  border-radius: 16px;
  background: var(--glass-strong, rgba(10, 18, 32, 0.94));
  border: 1px solid rgba(34, 227, 184, 0.34);
  box-shadow: 0 18px 54px rgba(0, 0, 0, 0.56);
  backdrop-filter: blur(14px);
  pointer-events: auto;
}
.interior-pills {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.interior-pill {
  min-width: 28px;
  height: 28px;
  padding: 0 8px;
  border-radius: 999px;
  border: 1px solid rgba(148, 178, 218, 0.3);
  background: rgba(255, 255, 255, 0.05);
  color: #cfe0f7;
  font: 700 11.5px/1 var(--font-mono, ui-monospace, monospace);
  cursor: pointer;
  transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease;
}
.interior-pill:hover { border-color: rgba(34, 227, 184, 0.65); color: #fff; }
.interior-pill.is-read { border-color: rgba(34, 227, 184, 0.45); color: #8ef5dc; }
.interior-pill.is-active {
  background: #22e3b8;
  border-color: #22e3b8;
  color: #06211b;
}
.interior-progress {
  margin-left: auto;
  font: 600 11px/1 var(--font-mono, ui-monospace, monospace);
  color: var(--text-soft, #9cb0cc);
}
.interior-era {
  display: inline-block;
  align-self: flex-start;
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(247, 201, 72, 0.14);
  border: 1px solid rgba(247, 201, 72, 0.38);
  color: #f7c948;
  font: 700 10.5px/1.25 var(--font-mono, ui-monospace, monospace);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}
.interior-plaque-title {
  margin: 0;
  font-size: 15.5px;
  font-weight: 800;
  line-height: 1.25;
  color: #f3f7ff;
}
.interior-plaque-body {
  margin: 0;
  font-size: 13px;
  line-height: 1.5;
  color: #d6e4f8;
  overflow-y: auto;
  padding-right: 4px;
  user-select: text;
  -webkit-user-select: text;
}
.interior-reader-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-top: 6px;
  border-top: 1px solid rgba(148, 178, 218, 0.14);
}
.interior-hint {
  font-size: 11px;
  color: var(--text-soft, #9cb0cc);
}
.interior-nav {
  display: flex;
  gap: 6px;
}
.interior-nav-btn {
  padding: 6px 11px;
  border-radius: 9px;
  border: 1px solid rgba(148, 178, 218, 0.32);
  background: rgba(255, 255, 255, 0.06);
  color: #eaf2ff;
  font: 700 12px/1.1 inherit;
  cursor: pointer;
}
.interior-nav-btn:hover { border-color: #22e3b8; color: #22e3b8; }

@media (max-width: 720px) {
  .interior-topbar { padding: 8px 10px; gap: 7px; left: 8px; right: 8px; }
  .interior-subtitle { display: none; }
  .interior-title { font-size: 14.5px; }
  .interior-reader { left: 8px; right: 8px; width: auto; max-height: 40dvh; padding: 11px 12px; }
  .interior-hint { display: none; }
}
`;

// Deterministic PRNG for procedural textures & placement
function mulberry32(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createTracker() {
  const disposables = {
    geometries: new Set(),
    materials: new Set(),
    textures: new Set(),
    lights: new Set()
  };

  function geo(g) {
    if (g) disposables.geometries.add(g);
    return g;
  }
  function mat(m) {
    if (m) disposables.materials.add(m);
    return m;
  }
  function tex(t) {
    if (t) disposables.textures.add(t);
    return t;
  }
  function light(l) {
    if (l) disposables.lights.add(l);
    return l;
  }
  function mesh(g, m, parent) {
    geo(g);
    mat(m);
    const out = new THREE.Mesh(g, m);
    if (parent) parent.add(out);
    return out;
  }

  function disposeAll(rootGroup) {
    if (rootGroup) {
      rootGroup.traverse(obj => {
        if (obj.isInstancedMesh && typeof obj.dispose === 'function') obj.dispose();
        if (obj.geometry) disposables.geometries.add(obj.geometry);
        if (obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) {
            if (!m) continue;
            disposables.materials.add(m);
            for (const key of ['map', 'roughnessMap', 'metalnessMap', 'bumpMap', 'normalMap', 'emissiveMap', 'alphaMap']) {
              if (m[key] && typeof m[key].dispose === 'function') disposables.textures.add(m[key]);
            }
          }
        }
        if (obj.isLight) disposables.lights.add(obj);
      });
    }
    for (const l of disposables.lights) {
      if (l.shadow?.map) l.shadow.map.dispose();
      if (typeof l.dispose === 'function') l.dispose();
    }
    for (const t of disposables.textures) {
      if (typeof t.dispose === 'function') t.dispose();
    }
    for (const m of disposables.materials) {
      if (typeof m.dispose === 'function') m.dispose();
    }
    for (const g of disposables.geometries) {
      if (typeof g.dispose === 'function') g.dispose();
    }
    disposables.lights.clear();
    disposables.textures.clear();
    disposables.materials.clear();
    disposables.geometries.clear();
  }

  return { disposables, geo, mat, tex, light, mesh, disposeAll };
}

function makeCanvasTex(tr, width, height, drawFn, { repeat = [1, 1], srgb = true } = {}) {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d');
  if (ctx) drawFn(ctx, width, height);
  const texture = new THREE.CanvasTexture(c);
  if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
  if (repeat[0] !== 1 || repeat[1] !== 1) {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(repeat[0], repeat[1]);
  }
  return tr.tex(texture);
}

// Crisp numbered circular badge sprite mounted above each 3D exhibit pedestal
function createBadgeSprite(tr, number, accentHex = '#22e3b8') {
  const texture = makeCanvasTex(tr, 128, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.beginPath();
    ctx.arc(64, 64, 48, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(10, 18, 32, 0.92)';
    ctx.fill();
    ctx.lineWidth = 7;
    ctx.strokeStyle = accentHex;
    ctx.stroke();
    ctx.fillStyle = '#f3f7ff';
    ctx.font = '800 54px "JetBrains Mono", ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(number), 64, 66);
  });
  const spriteMat = tr.mat(new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: true,
    depthWrite: false
  }));
  const sprite = new THREE.Sprite(spriteMat);
  sprite.scale.set(0.46, 0.46, 1);
  return sprite;
}

function buildPlaquePedestals(tr, root, interior, accentColor = '#22e3b8') {
  const entries = [];
  const baseGeo = tr.geo(new THREE.CylinderGeometry(0.18, 0.24, 0.08, 16));
  const postGeo = tr.geo(new THREE.CylinderGeometry(0.045, 0.06, 0.56, 12));
  const capGeo = tr.geo(new THREE.CylinderGeometry(0.16, 0.14, 0.06, 16));
  const diamondGeo = tr.geo(new THREE.OctahedronGeometry(0.14, 0));
  const ringGeo = tr.geo(new THREE.RingGeometry(0.27, 0.35, 28));
  ringGeo.rotateX(-Math.PI / 2);

  const slateMat = tr.mat(new THREE.MeshStandardMaterial({ color: '#1b2638', roughness: 0.5, metalness: 0.35 }));
  const brassMat = tr.mat(new THREE.MeshStandardMaterial({ color: '#d8a648', roughness: 0.32, metalness: 0.78 }));

  for (const plaque of interior.plaques) {
    const [px, py, pz] = plaque.pos;
    const holder = new THREE.Group();
    holder.position.set(px, py, pz);

    const base = new THREE.Mesh(baseGeo, slateMat);
    base.position.y = 0.04;
    const post = new THREE.Mesh(postGeo, brassMat);
    post.position.y = 0.34;
    const cap = new THREE.Mesh(capGeo, slateMat);
    cap.position.y = 0.64;

    const diamondMat = tr.mat(new THREE.MeshStandardMaterial({
      color: accentColor,
      emissive: new THREE.Color(accentColor),
      emissiveIntensity: 0.65,
      roughness: 0.2,
      metalness: 0.35
    }));
    const diamond = new THREE.Mesh(diamondGeo, diamondMat);
    diamond.position.y = 0.94;

    const ringMat = tr.mat(new THREE.MeshBasicMaterial({
      color: accentColor,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
      depthWrite: false
    }));
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 0.025;

    const badge = createBadgeSprite(tr, plaque.number, accentColor);
    badge.position.y = 1.38;

    holder.add(base, post, cap, diamond, ring, badge);
    root.add(holder);

    entries.push({
      plaque,
      holder,
      diamond,
      diamondMat,
      ring,
      ringMat,
      badge,
      worldAnchor: new THREE.Vector3(px, py + 0.95, pz)
    });
  }
  return entries;
}

// ============================================================================
// 1. SHANIWAR WADA (PUNE) — 1732 PESHWA SPLENDOUR ↔ PRESENT-DAY RUINS
// ============================================================================

function buildBhagwaZendaGeometry(tr) {
  // Double-swallowtail triangular Maratha Bhagwa Zenda banner (root along x = 0, flies toward +x)
  const cols = 12;
  const rows = 8;
  const len = 1.55;
  const rootHalfH = 0.46;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let j = 0; j <= rows; j++) {
    const v = j / rows; // 0 = bottom, 1 = top
    const centerDist = Math.abs(v - 0.5) * 2; // 0 at center notch, 1 at tips
    for (let i = 0; i <= cols; i++) {
      const u = i / cols;
      // Swallowtail length peaks near top & bottom (two points) and notches inward at center
      const tipLength = len * (0.64 + 0.36 * Math.pow(centerDist, 1.35));
      const x = u * tipLength;
      // Gentle taper along length while preserving twin triangular tails
      const halfSpan = rootHalfH * (1 - 0.34 * u * (1 - 0.45 * centerDist));
      const y = (v - 0.5) * 2 * halfSpan;
      positions.push(x, y, 0);
      uvs.push(u, v);
    }
  }
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const a = j * (cols + 1) + i;
      const b = a + 1;
      const c = a + (cols + 1);
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }
  const geo = tr.geo(new THREE.BufferGeometry());
  const posArr = new Float32Array(positions);
  geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvs), 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return { geo, basePos: new Float32Array(posArr) };
}

function buildAnandJoshiFigure(tr, guide) {
  const g = new THREE.Group();
  const [gx, gy, gz] = guide.pos;
  g.position.set(gx, gy, gz);
  g.rotation.y = 0.42; // facing warmly toward visitors & courtyard center

  const skinMat = tr.mat(new THREE.MeshStandardMaterial({ color: '#b97b52', roughness: 0.78 }));
  const kurtaMat = tr.mat(new THREE.MeshStandardMaterial({ color: '#f4efe6', roughness: 0.84 }));
  const dhotiMat = tr.mat(new THREE.MeshStandardMaterial({ color: '#e8e2d4', roughness: 0.88 }));
  const shawlMat = tr.mat(new THREE.MeshStandardMaterial({ color: '#b45309', roughness: 0.76 }));
  const hairMat = tr.mat(new THREE.MeshStandardMaterial({ color: '#d8d6d0', roughness: 0.8 }));
  const topiMat = tr.mat(new THREE.MeshStandardMaterial({ color: '#faf7f0', roughness: 0.72 }));
  const sandalMat = tr.mat(new THREE.MeshStandardMaterial({ color: '#4a3220', roughness: 0.85 }));

  const body = new THREE.Group();
  g.add(body);

  // Sandals & dhoti lower drape
  for (const sx of [-0.1, 0.1]) {
    const foot = tr.mesh(new THREE.BoxGeometry(0.11, 0.06, 0.2), sandalMat, body);
    foot.position.set(sx, 0.03, 0.03);
  }
  const dhoti = tr.mesh(new THREE.CylinderGeometry(0.18, 0.23, 0.64, 14), dhotiMat, body);
  dhoti.position.y = 0.36;

  // Kurta tunic torso
  const kurta = tr.mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.62, 14), kurtaMat, body);
  kurta.position.y = 0.96;
  kurta.scale.set(1.05, 1, 0.72);

  // Saffron-ochre angavastram / folded heritage shawl draped over shoulder
  const shawlBand = tr.mesh(new THREE.BoxGeometry(0.12, 0.56, 0.31), shawlMat, body);
  shawlBand.position.set(-0.12, 1.0, 0.01);
  shawlBand.rotation.z = 0.12;

  // Arms (left holding a small history notebook, right gesturing gently)
  const armGeo = tr.geo(new THREE.CylinderGeometry(0.052, 0.044, 0.48, 10));
  const leftArm = new THREE.Mesh(armGeo, kurtaMat);
  leftArm.position.set(-0.24, 0.98, 0.05);
  leftArm.rotation.set(-0.35, 0, 0.16);
  const rightArm = new THREE.Mesh(armGeo, kurtaMat);
  rightArm.position.set(0.25, 0.98, 0.08);
  rightArm.rotation.set(-0.55, 0, -0.2);
  body.add(leftArm, rightArm);

  const handGeo = tr.geo(new THREE.SphereGeometry(0.05, 10, 8));
  const lh = new THREE.Mesh(handGeo, skinMat);
  lh.position.set(-0.26, 0.77, 0.18);
  const rh = new THREE.Mesh(handGeo, skinMat);
  rh.position.set(0.29, 0.81, 0.25);
  body.add(lh, rh);

  const bookMat = tr.mat(new THREE.MeshStandardMaterial({ color: '#7c2d12', roughness: 0.7 }));
  const book = tr.mesh(new THREE.BoxGeometry(0.16, 0.035, 0.22), bookMat, body);
  book.position.set(-0.24, 0.79, 0.21);
  book.rotation.set(0.2, 0.3, -0.1);

  // Neck, warm face, silver hair & iconic white Marathi Gandhi topi
  const neck = tr.mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.1, 10), skinMat, body);
  neck.position.y = 1.31;
  const head = tr.mesh(new THREE.SphereGeometry(0.135, 16, 12), skinMat, body);
  head.position.y = 1.46;
  head.scale.set(0.92, 1.06, 0.96);

  const hair = tr.mesh(new THREE.SphereGeometry(0.138, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), hairMat, body);
  hair.position.set(0, 1.48, -0.02);
  hair.rotation.x = -0.35;

  const topi = tr.mesh(new THREE.BoxGeometry(0.19, 0.11, 0.24), topiMat, body);
  topi.position.set(0, 1.61, 0.01);
  topi.rotation.x = -0.08;

  // Clickable floor halo ring
  const glowRingMat = tr.mat(new THREE.MeshBasicMaterial({
    color: '#f7c948',
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false
  }));
  const glowRingGeo = tr.geo(new THREE.RingGeometry(0.36, 0.48, 32));
  glowRingGeo.rotateX(-Math.PI / 2);
  const glowRing = new THREE.Mesh(glowRingGeo, glowRingMat);
  glowRing.position.y = 0.03;
  g.add(glowRing);

  return {
    group: g,
    body,
    rightArm,
    glowRing,
    glowRingMat,
    worldAnchor: new THREE.Vector3(gx, gy + 1.1, gz)
  };
}

function buildShaniwarWadaScene(interior) {
  const tr = createTracker();
  const root = new THREE.Group();
  root.name = 'interior-shaniwar-wada';

  // --- Warm Peshwai twilight lighting (strictly local & tracked) ---
  const hemi = tr.light(new THREE.HemisphereLight('#ffe5b8', '#2a201b', 0.95));
  root.add(hemi);
  const dir = tr.light(new THREE.DirectionalLight('#ffd89b', 1.15));
  dir.position.set(8, 13, 6);
  root.add(dir);

  const lampLight1 = tr.light(new THREE.PointLight('#ff9d3b', 2.4, 12, 1.6));
  lampLight1.position.set(0, 2.3, -4.4);
  const lampLight2 = tr.light(new THREE.PointLight('#ffb152', 2.6, 13, 1.5));
  lampLight2.position.set(-3.1, 2.2, 1.6);
  root.add(lampLight1, lampLight2);

  // --- Procedural Deccan Textures ---
  const rand = mulberry32(1732);
  const sandstoneTex = makeCanvasTex(tr, 512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#c4a67d';
    ctx.fillRect(0, 0, w, h);
    const step = 64;
    for (let y = 0; y < h; y += step) {
      const offset = ((y / step) % 2) * (step / 2);
      for (let x = -step; x < w + step; x += step) {
        const shade = (rand() - 0.5) * 20;
        ctx.fillStyle = `rgb(${194 + shade}, ${163 + shade * 0.9}, ${122 + shade * 0.7})`;
        ctx.fillRect(x + offset + 2, y + 2, step - 4, step - 4);
      }
    }
    ctx.strokeStyle = 'rgba(72, 54, 38, 0.35)';
    ctx.lineWidth = 2;
    for (let y = 0; y <= h; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
  }, { repeat: [5, 5] });

  const basaltTex = makeCanvasTex(tr, 512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#5c544b';
    ctx.fillRect(0, 0, w, h);
    for (let row = 0; row < 12; row++) {
      const y = row * (h / 12);
      const off = (row % 2) * 32;
      for (let col = -1; col < 9; col++) {
        const v = (rand() - 0.5) * 22;
        ctx.fillStyle = `rgb(${94 + v}, ${86 + v}, ${77 + v})`;
        ctx.fillRect(col * 64 + off + 2, y + 2, 60, h / 12 - 4);
      }
    }
  }, { repeat: [4, 1.5] });

  const teakTex = makeCanvasTex(tr, 256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#4a2b18';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(32,16,8,0.28)' : 'rgba(110,68,36,0.22)';
      ctx.fillRect(0, i * (h / 40), w, 3);
    }
    ctx.strokeStyle = 'rgba(218, 165, 68, 0.25)';
    ctx.lineWidth = 3;
    ctx.strokeRect(10, 10, w - 20, h - 20);
  });

  const gadiTex = makeCanvasTex(tr, 256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#8b1526';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#e5b84b';
    ctx.lineWidth = 8;
    ctx.strokeRect(12, 12, w - 24, h - 24);
    ctx.lineWidth = 3;
    ctx.strokeRect(24, 24, w - 48, h - 48);
    ctx.fillStyle = 'rgba(229, 184, 75, 0.25)';
    for (let y = 48; y < h - 32; y += 36) {
      for (let x = 48; x < w - 32; x += 36) {
        ctx.beginPath();
        ctx.arc(x, y, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  });

  // --- Shared Materials ---
  const sandstoneMat = tr.mat(new THREE.MeshStandardMaterial({ map: sandstoneTex, roughness: 0.86, metalness: 0.04 }));
  const earthMat = tr.mat(new THREE.MeshStandardMaterial({ color: '#2b241e', roughness: 0.96 }));
  const basaltMat = tr.mat(new THREE.MeshStandardMaterial({ map: basaltTex, roughness: 0.9, metalness: 0.06 }));
  const darkBasaltMat = tr.mat(new THREE.MeshStandardMaterial({ color: '#474039', roughness: 0.92 }));
  const limeMat = tr.mat(new THREE.MeshStandardMaterial({ color: '#efe4cc', roughness: 0.78 }));
  const warmPlasterMat = tr.mat(new THREE.MeshStandardMaterial({ color: '#dfc9a4', roughness: 0.8 }));
  const teakMat = tr.mat(new THREE.MeshStandardMaterial({ map: teakTex, roughness: 0.65, metalness: 0.08 }));
  const roofTileMat = tr.mat(new THREE.MeshStandardMaterial({ color: '#9c4328', roughness: 0.78 }));
  const spikeSteelMat = tr.mat(new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.28, metalness: 0.88 }));
  const brassMat = tr.mat(new THREE.MeshStandardMaterial({ color: '#d8a648', roughness: 0.3, metalness: 0.82 }));
  const warmGlowMat = tr.mat(new THREE.MeshStandardMaterial({
    color: '#ffe4a3',
    emissive: new THREE.Color('#ffaa33'),
    emissiveIntensity: 1.25,
    roughness: 0.2
  }));
  const flameMat = tr.mat(new THREE.MeshBasicMaterial({ color: '#ffcf6b' }));
  const gadiMat = tr.mat(new THREE.MeshStandardMaterial({ map: gadiTex, roughness: 0.72 }));
  const lotusStoneMat = tr.mat(new THREE.MeshStandardMaterial({ color: '#c9b79c', roughness: 0.78 }));
  const waterMat = tr.mat(new THREE.MeshStandardMaterial({
    color: '#1b9aaa',
    emissive: new THREE.Color('#094a56'),
    emissiveIntensity: 0.4,
    roughness: 0.14,
    metalness: 0.25,
    transparent: true,
    opacity: 0.92
  }));
  const dropletMat = tr.mat(new THREE.MeshBasicMaterial({
    color: '#d8fbff',
    transparent: true,
    opacity: 0.88
  }));
  const lawnMat = tr.mat(new THREE.MeshStandardMaterial({ color: '#396b38', roughness: 0.92 }));
  const foliageMat = tr.mat(new THREE.MeshStandardMaterial({ color: '#2d5c2e', roughness: 0.88 }));
  const trunkMat = tr.mat(new THREE.MeshStandardMaterial({ color: '#5c4028', roughness: 0.9 }));

  // --- Courtyard Ground (14 x 14) & Subtle Outer Deccan Apron ---
  const apron = tr.mesh(new THREE.PlaneGeometry(34, 34), earthMat, root);
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = -0.04;

  const floor = tr.mesh(new THREE.BoxGeometry(14, 0.2, 14), sandstoneMat, root);
  floor.position.y = -0.1;

  // --- Perimeter Fortified Basalt Walls & Crenellated Merlons ---
  const wallH = 2.4;
  const wallT = 0.56;
  const S = 6.8;

  // South (open low ceremonial parapet in center so cameraDefault [0, 3.8, 7.6] has a 100% clear view!),
  // West, East (with Mastani Darwaza opening), and North (split for Dilli Darwaza)
  const addWall = (w, h, d, x, y, z) => {
    const m = tr.mesh(new THREE.BoxGeometry(w, h, d), basaltMat, root);
    m.position.set(x, y + h / 2, z);
    return m;
  };
  addWall(4.6, wallH, wallT, -4.75, 0, S);       // South-west bastion wall
  addWall(4.6, wallH, wallT, 4.75, 0, S);        // South-east bastion wall
  addWall(5.2, 1.05, wallT, 0, 0, S);            // Low carved south viewing balustrade
  addWall(wallT, wallH, 14.1, -S, 0, 0);         // West wall
  addWall(wallT, wallH, 5.2, S, 0, -4.45);       // East north of Mastani Darwaza
  addWall(wallT, wallH, 7.6, S, 0, 3.25);        // East south of Mastani Darwaza
  addWall(5.2, wallH, wallT, -4.45, 0, -S);      // North west of Dilli Darwaza
  addWall(5.2, wallH, wallT, 4.45, 0, -S);       // North east of Dilli Darwaza

  // Carved stone walkway cornice & crenellated merlons (shared geometry)
  const merlonGeo = tr.geo(new THREE.BoxGeometry(0.46, 0.36, 0.24));
  const addMerlonRow = (x0, z0, x1, z1, count, rotY = 0) => {
    for (let i = 0; i < count; i++) {
      const f = count === 1 ? 0.5 : i / (count - 1);
      const m = new THREE.Mesh(merlonGeo, darkBasaltMat);
      m.position.set(x0 + (x1 - x0) * f, wallH + 0.18, z0 + (z1 - z0) * f);
      m.rotation.y = rotY;
      root.add(m);
    }
  };
  addMerlonRow(-6.1, S, -2.9, S, 4, 0);
  addMerlonRow(2.9, S, 6.1, S, 4, 0);
  addMerlonRow(-S, -6.1, -S, 6.1, 13, Math.PI / 2);
  addMerlonRow(S, -6.1, S, -2.2, 5, Math.PI / 2);
  addMerlonRow(S, -0.1, S, 6.1, 7, Math.PI / 2);
  addMerlonRow(-6.1, -S, -2.5, -S, 4, 0);
  addMerlonRow(2.5, -S, 6.1, -S, 4, 0);

  // --- 8 Circular Bastions with Domed Crowns ---
  const bastionBodyGeo = tr.geo(new THREE.CylinderGeometry(0.68, 0.86, wallH + 0.55, 16));
  const bastionRimGeo = tr.geo(new THREE.CylinderGeometry(0.76, 0.72, 0.24, 16));
  const bastionDomeGeo = tr.geo(new THREE.SphereGeometry(0.56, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55));
  const finialGeo = tr.geo(new THREE.ConeGeometry(0.08, 0.28, 8));

  const bastionCoords = [
    [-S, -S], [S, -S], [-S, S], [S, S],
    [-S, 0], [S, 0],
    [-2.2, -S], [2.2, -S]
  ];
  for (const [bx, bz] of bastionCoords) {
    const b = new THREE.Group();
    b.position.set(bx, 0, bz);
    const shaft = new THREE.Mesh(bastionBodyGeo, basaltMat);
    shaft.position.y = (wallH + 0.55) / 2;
    const rim = new THREE.Mesh(bastionRimGeo, darkBasaltMat);
    rim.position.y = wallH + 0.62;
    const dome = new THREE.Mesh(bastionDomeGeo, warmPlasterMat);
    dome.position.y = wallH + 0.7;
    const fin = new THREE.Mesh(finialGeo, brassMat);
    fin.position.y = wallH + 1.36;
    b.add(shaft, rim, dome, fin);
    root.add(b);
  }

  // --- DILLI DARWAZA & TIMBER NAGARKHANA (North Wall, z = -6.8) ---
  const gateGroup = new THREE.Group();
  gateGroup.position.set(0, 0, -S);
  root.add(gateGroup);

  // Heavy recessed masonry piers & lintel arch
  for (const sx of [-1.45, 1.45]) {
    const pier = tr.mesh(new THREE.BoxGeometry(0.95, 3.05, 1.05), darkBasaltMat, gateGroup);
    pier.position.set(sx, 1.525, 0);
  }
  const archLintel = tr.mesh(new THREE.BoxGeometry(3.85, 0.92, 1.05), basaltMat, gateGroup);
  archLintel.position.set(0, 2.66, 0);

  // Pointed Maratha arch moulding meeting cleanly at a carved central keystone
  const archLeft = tr.mesh(new THREE.BoxGeometry(1.06, 0.22, 1.09), lotusStoneMat, gateGroup);
  archLeft.position.set(-0.47, 2.22, 0);
  archLeft.rotation.z = 0.28;
  const archRight = tr.mesh(new THREE.BoxGeometry(1.06, 0.22, 1.09), lotusStoneMat, gateGroup);
  archRight.position.set(0.47, 2.22, 0);
  archRight.rotation.z = -0.28;
  const archKeystone = tr.mesh(new THREE.BoxGeometry(0.28, 0.36, 1.12), warmPlasterMat, gateGroup);
  archKeystone.position.set(0, 2.38, 0);

  // Twin Dark-Teak Double Doors with 72 Steel Elephant Spikes per Leaf (144 Instanced Spikes!)
  const doorGeo = tr.geo(new THREE.BoxGeometry(0.94, 2.18, 0.14));
  const leftDoor = new THREE.Mesh(doorGeo, teakMat);
  leftDoor.position.set(-0.5, 1.09, -0.05);
  leftDoor.rotation.y = 0.16;
  const rightDoor = new THREE.Mesh(doorGeo, teakMat);
  rightDoor.position.set(0.5, 1.09, -0.05);
  rightDoor.rotation.y = -0.16;
  gateGroup.add(leftDoor, rightDoor);

  const spikeGeo = tr.geo(new THREE.ConeGeometry(0.022, 0.11, 6));
  spikeGeo.rotateX(Math.PI / 2); // point inward (+z) toward courtyard viewer so spikes gleam crisply
  const spikeCountPerLeaf = 72; // 8 columns x 9 rows = 72 authentic elephant spikes per leaf
  const spikesInst = new THREE.InstancedMesh(spikeGeo, spikeSteelMat, spikeCountPerLeaf * 2);
  const dummy = new THREE.Object3D();
  let sIdx = 0;
  for (const door of [leftDoor, rightDoor]) {
    door.updateMatrix();
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 8; c++) {
        const lx = -0.36 + (c / 7) * 0.72;
        const ly = -0.86 + (r / 8) * 1.72;
        dummy.position.set(lx, ly, 0.11);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        dummy.matrix.premultiply(door.matrix);
        spikesInst.setMatrixAt(sIdx++, dummy.matrix);
      }
    }
  }
  spikesInst.instanceMatrix.needsUpdate = true;
  gateGroup.add(spikesInst);

  // Elevated Carved Timber Nagarkhana Drum Balcony (y = 3.12..4.65)
  const nagarFloor = tr.mesh(new THREE.BoxGeometry(4.2, 0.18, 1.48), teakMat, gateGroup);
  nagarFloor.position.set(0, 3.16, 0.1);
  const nagarBack = tr.mesh(new THREE.BoxGeometry(3.8, 1.32, 0.2), warmPlasterMat, gateGroup);
  nagarBack.position.set(0, 3.9, -0.45);
  const nagarGlow = tr.mesh(new THREE.PlaneGeometry(3.4, 1.05), warmGlowMat, gateGroup);
  nagarGlow.position.set(0, 3.88, -0.32);

  // 6 carved teak balcony columns creating 5 golden backlit arches
  const nagarColGeo = tr.geo(new THREE.CylinderGeometry(0.055, 0.068, 1.28, 10));
  for (let i = 0; i < 6; i++) {
    const cx = -1.7 + i * 0.68;
    const col = new THREE.Mesh(nagarColGeo, teakMat);
    col.position.set(cx, 3.88, 0.62);
    gateGroup.add(col);
  }
  const nagarRail = tr.mesh(new THREE.BoxGeometry(3.9, 0.34, 0.08), teakMat, gateGroup);
  nagarRail.position.set(0, 3.42, 0.68);
  const nagarRoof = tr.mesh(new THREE.ConeGeometry(2.85, 0.72, 4), roofTileMat, gateGroup);
  nagarRoof.position.set(0, 4.86, 0.1);
  nagarRoof.rotation.y = Math.PI / 4;
  nagarRoof.scale.set(1.15, 1, 0.56);

  // Tall Brass Flagpole + Waving Saffron Bhagwa Zenda (#ff6a00)
  const pole = tr.mesh(new THREE.CylinderGeometry(0.032, 0.045, 2.05, 10), brassMat, gateGroup);
  pole.position.set(0, 5.85, 0.15);
  const poleOrb = tr.mesh(new THREE.SphereGeometry(0.09, 12, 10), brassMat, gateGroup);
  poleOrb.position.set(0, 6.9, 0.15);

  const flagData = buildBhagwaZendaGeometry(tr);
  const bhagwaMat = tr.mat(new THREE.MeshStandardMaterial({
    color: '#ff6a00',
    emissive: new THREE.Color('#c84400'),
    emissiveIntensity: 0.38,
    roughness: 0.55,
    side: THREE.DoubleSide
  }));
  const bhagwaMesh = new THREE.Mesh(flagData.geo, bhagwaMat);
  bhagwaMesh.position.set(0.03, 6.32, 0.15);
  gateGroup.add(bhagwaMesh);

  // --- HAZARI KARANJE — 16-PETAL CARVED STONE LOTUS FOUNTAIN (0, 0, -0.4) ---
  const fountainGroup = new THREE.Group();
  fountainGroup.position.set(0, 0, -0.4);
  root.add(fountainGroup);

  const fountainPlinth = tr.mesh(new THREE.CylinderGeometry(1.75, 1.9, 0.2, 16), darkBasaltMat, fountainGroup);
  fountainPlinth.position.y = 0.1;
  const fountainBasin = tr.mesh(new THREE.CylinderGeometry(1.5, 1.62, 0.26, 16), lotusStoneMat, fountainGroup);
  fountainBasin.position.y = 0.31;
  const waterPool = tr.mesh(new THREE.CylinderGeometry(1.34, 1.34, 0.06, 24), waterMat, fountainGroup);
  waterPool.position.y = 0.42;

  // 16 sculpted stone lotus petals arranged radially around the pool
  const petalGeo = tr.geo(new THREE.ConeGeometry(0.32, 0.62, 5));
  petalGeo.scale(1.0, 1.0, 0.34);
  for (let i = 0; i < 16; i++) {
    const angle = (i / 16) * Math.PI * 2;
    const petal = new THREE.Mesh(petalGeo, lotusStoneMat);
    petal.position.set(Math.cos(angle) * 1.36, 0.47, Math.sin(angle) * 1.36);
    petal.rotation.y = -angle + Math.PI / 2;
    petal.rotation.x = 0.56;
    fountainGroup.add(petal);
  }

  // Tiered central carved lotus fountain spout
  const innerTier = tr.mesh(new THREE.CylinderGeometry(0.42, 0.54, 0.32, 16), lotusStoneMat, fountainGroup);
  innerTier.position.y = 0.56;
  const budSpout = tr.mesh(new THREE.ConeGeometry(0.18, 0.4, 12), brassMat, fountainGroup);
  budSpout.position.y = 0.92;

  // 32 animated glistening water-jet droplets arcing from center & lotus ring
  const dropletGeo = tr.geo(new THREE.SphereGeometry(0.042, 8, 6));
  const droplets = [];
  function placeDroplet(d, t) {
    const p = (d.phase + t * d.speed) % 1;
    const r = d.radiusStart + (d.radiusEnd - d.radiusStart) * p;
    const y = 0.52 + 4 * p * (1 - p) * (d.peakY - 0.52);
    d.mesh.position.set(Math.cos(d.angle) * r, y, Math.sin(d.angle) * r);
    const s = 0.6 + 0.55 * Math.sin(p * Math.PI);
    d.mesh.scale.setScalar(s);
  }
  for (let i = 0; i < 32; i++) {
    const m = new THREE.Mesh(dropletGeo, dropletMat);
    fountainGroup.add(m);
    const isOuter = i >= 16;
    const jetIdx = i % 16;
    const entry = {
      mesh: m,
      angle: (jetIdx / 16) * Math.PI * 2,
      phase: (jetIdx * 0.23 + (isOuter ? 0.5 : 0)) % 1,
      radiusStart: isOuter ? 0.35 : 0.08,
      radiusEnd: isOuter ? 1.18 : 0.72,
      peakY: isOuter ? 1.32 : 1.78,
      speed: isOuter ? 0.72 : 0.88
    };
    placeDroplet(entry, 0);
    droplets.push(entry);
  }

  // --- MODE GROUP 1: 1732 PESHWA SPLENDOUR RECONSTRUCTION ---
  const group1732 = new THREE.Group();
  group1732.name = 'mode-1732';
  root.add(group1732);

  // Ganesh Mahal & Thorle Rayancha Diwankhana — grand 3-storey Maratha Durbar palace
  // running along the West courtyard side (facing East toward Hazari Karanje & camera!)
  // so cameraDefault [0, 3.8, 7.6] showcases the entire colonnade, chandeliers & crimson gadi unobstructed.
  const mahal = new THREE.Group();
  mahal.position.set(-5.0, 0, 1.45);
  mahal.rotation.y = Math.PI / 2;
  group1732.add(mahal);

  // Raised stone plinth & steps
  const mahalPlinth = tr.mesh(new THREE.BoxGeometry(8.2, 0.34, 2.7), darkBasaltMat, mahal);
  mahalPlinth.position.set(0, 0.17, 0);
  const steps = tr.mesh(new THREE.BoxGeometry(2.8, 0.18, 0.52), sandstoneMat, mahal);
  steps.position.set(0, 0.09, 1.56);

  // Ground-floor open Durbar hall back wall + glowing interior niches
  const mahalBack = tr.mesh(new THREE.BoxGeometry(7.9, 2.4, 0.3), limeMat, mahal);
  mahalBack.position.set(0, 1.54, -1.12);
  const mahalGlow = tr.mesh(new THREE.PlaneGeometry(6.9, 1.85), warmGlowMat, mahal);
  mahalGlow.position.set(0, 1.48, -0.94);

  // 7 Fluted Teakwood Cypress Pillars along open Durbar colonnade + ornamental cusped arches
  const pillarBaseGeo = tr.geo(new THREE.BoxGeometry(0.24, 0.2, 0.24));
  const pillarShaftGeo = tr.geo(new THREE.CylinderGeometry(0.085, 0.115, 1.95, 10));
  const pillarCapGeo = tr.geo(new THREE.CylinderGeometry(0.16, 0.09, 0.22, 10));
  const archSpanGeo = tr.geo(new THREE.BoxGeometry(1.16, 0.22, 0.14));
  for (let i = 0; i < 7; i++) {
    const px = -3.6 + i * 1.2;
    const pb = new THREE.Mesh(pillarBaseGeo, lotusStoneMat);
    pb.position.set(px, 0.44, 1.06);
    const ps = new THREE.Mesh(pillarShaftGeo, teakMat);
    ps.position.set(px, 1.5, 1.06);
    const pc = new THREE.Mesh(pillarCapGeo, teakMat);
    pc.position.set(px, 2.52, 1.06);
    mahal.add(pb, ps, pc);
    if (i < 6) {
      const arch = new THREE.Mesh(archSpanGeo, teakMat);
      arch.position.set(px + 0.6, 2.46, 1.06);
      mahal.add(arch);
    }
  }

  // Royal Crimson Gadi Bolstered Throne Dais inside Ganesh Mahal
  const gadiDais = tr.mesh(new THREE.BoxGeometry(2.4, 0.22, 1.45), gadiMat, mahal);
  gadiDais.position.set(0, 0.45, 0.02);
  const bolsterGeo = tr.geo(new THREE.CylinderGeometry(0.12, 0.12, 0.72, 12));
  bolsterGeo.rotateZ(Math.PI / 2);
  const backBolster = new THREE.Mesh(bolsterGeo, gadiMat);
  backBolster.position.set(0, 0.68, -0.45);
  const leftBolster = tr.mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.62, 10), brassMat, mahal);
  leftBolster.rotation.x = Math.PI / 2;
  leftBolster.position.set(-0.92, 0.66, -0.02);
  const rightBolster = tr.mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.62, 10), brassMat, mahal);
  rightBolster.rotation.x = Math.PI / 2;
  rightBolster.position.set(0.92, 0.66, -0.02);
  mahal.add(backBolster);

  // 5 Glowing Hanging Glass Chandelier Lanterns
  const cordGeo = tr.geo(new THREE.CylinderGeometry(0.015, 0.015, 0.52, 6));
  const globeGeo = tr.geo(new THREE.SphereGeometry(0.13, 10, 8));
  for (let i = -2; i <= 2; i++) {
    const lx = i * 1.5;
    const cord = new THREE.Mesh(cordGeo, brassMat);
    cord.position.set(lx, 2.38, 0.48);
    const globe = new THREE.Mesh(globeGeo, warmGlowMat);
    globe.position.set(lx, 2.08, 0.48);
    mahal.add(cord, globe);
  }

  // Second & Third Tiered Maratha Palace Storeys + Mangalore Tiled Roof Eaves
  const eave1 = tr.mesh(new THREE.BoxGeometry(8.6, 0.18, 3.05), roofTileMat, mahal);
  eave1.position.set(0, 2.74, 0.05);
  const tier2 = tr.mesh(new THREE.BoxGeometry(7.4, 1.75, 2.15), warmPlasterMat, mahal);
  tier2.position.set(0, 3.68, -0.2);
  const tier2WinGeo = tr.geo(new THREE.BoxGeometry(0.7, 0.9, 0.08));
  for (let i = -2; i <= 2; i++) {
    const w = new THREE.Mesh(tier2WinGeo, warmGlowMat);
    w.position.set(i * 1.32, 3.72, 0.9);
    mahal.add(w);
  }
  const eave2 = tr.mesh(new THREE.BoxGeometry(8.0, 0.18, 2.65), roofTileMat, mahal);
  eave2.position.set(0, 4.64, -0.15);
  const tier3 = tr.mesh(new THREE.BoxGeometry(4.6, 1.2, 1.55), limeMat, mahal);
  tier3.position.set(0, 5.32, -0.25);
  const crownRoof = tr.mesh(new THREE.ConeGeometry(3.45, 0.85, 4), roofTileMat, mahal);
  crownRoof.position.set(0, 6.32, -0.25);
  crownRoof.rotation.y = Math.PI / 4;
  crownRoof.scale.set(1.08, 1, 0.45);

  // South-East Aarsa Mahal Pavilion (balances south courtyard without obstructing central camera corridor!)
  const seWing = new THREE.Group();
  seWing.position.set(4.55, 0, 5.15);
  group1732.add(seWing);
  const sePlinth = tr.mesh(new THREE.BoxGeometry(3.4, 0.3, 2.1), darkBasaltMat, seWing);
  sePlinth.position.y = 0.15;
  const seBody = tr.mesh(new THREE.BoxGeometry(3.1, 2.15, 1.7), limeMat, seWing);
  seBody.position.set(0, 1.36, 0.1);
  const seRoof = tr.mesh(new THREE.BoxGeometry(3.7, 0.2, 2.35), roofTileMat, seWing);
  seRoof.position.set(0, 2.54, 0.05);
  const seUpper = tr.mesh(new THREE.BoxGeometry(2.5, 1.2, 1.35), warmPlasterMat, seWing);
  seUpper.position.set(0, 3.22, 0.15);
  const seUpperRoof = tr.mesh(new THREE.BoxGeometry(3.0, 0.18, 1.8), roofTileMat, seWing);
  seUpperRoof.position.set(0, 3.9, 0.12);
  for (let i = -1; i <= 1; i++) {
    const col = new THREE.Mesh(pillarShaftGeo, teakMat);
    col.position.set(i * 1.05, 1.32, -0.82);
    seWing.add(col);
    const win = tr.mesh(new THREE.BoxGeometry(0.62, 0.72, 0.08), warmGlowMat, seWing);
    win.position.set(i * 0.85, 3.24, -0.54);
  }

  // Mastani Darwaza Ornate Eastern Pavilion (x = 6.5, z = -1.2)
  const mastani1732 = new THREE.Group();
  mastani1732.position.set(S - 0.1, 0, -1.2);
  group1732.add(mastani1732);
  for (const sz of [-0.95, 0.95]) {
    const jamb = tr.mesh(new THREE.BoxGeometry(0.8, 2.6, 0.44), darkBasaltMat, mastani1732);
    jamb.position.set(0, 1.3, sz);
  }
  const mArch = tr.mesh(new THREE.BoxGeometry(0.82, 0.64, 2.3), warmPlasterMat, mastani1732);
  mArch.position.set(0, 2.32, 0);
  const mDoor = tr.mesh(new THREE.BoxGeometry(0.14, 1.95, 1.45), teakMat, mastani1732);
  mDoor.position.set(0.15, 0.98, 0);
  const mBalcony = tr.mesh(new THREE.BoxGeometry(1.1, 0.92, 2.5), teakMat, mastani1732);
  mBalcony.position.set(-0.12, 3.08, 0);
  const mGlow = tr.mesh(new THREE.BoxGeometry(0.08, 0.62, 1.65), warmGlowMat, mastani1732);
  mGlow.position.set(-0.68, 3.12, 0);
  const mEave = tr.mesh(new THREE.BoxGeometry(1.4, 0.2, 2.8), roofTileMat, mastani1732);
  mEave.position.set(-0.12, 3.62, 0);

  // Warm Brass Samai Oil Lamps (animated gentle flame flicker)
  const samaiFlames = [];
  const samaiPostGeo = tr.geo(new THREE.CylinderGeometry(0.035, 0.12, 0.85, 10));
  const samaiDishGeo = tr.geo(new THREE.CylinderGeometry(0.16, 0.08, 0.08, 12));
  const samaiFlameGeo = tr.geo(new THREE.ConeGeometry(0.055, 0.18, 8));
  const samaiCoords = [[-3.0, 2.8], [-3.0, 0.1], [-1.6, -4.9], [1.6, -4.9]];
  for (const [sx, sz] of samaiCoords) {
    const sg = new THREE.Group();
    sg.position.set(sx, 0, sz);
    const post = new THREE.Mesh(samaiPostGeo, brassMat);
    post.position.y = 0.42;
    const dish = new THREE.Mesh(samaiDishGeo, brassMat);
    dish.position.y = 0.86;
    const fl = new THREE.Mesh(samaiFlameGeo, flameMat);
    fl.position.y = 0.98;
    sg.add(post, dish, fl);
    root.add(sg);
    samaiFlames.push(fl);
  }

  // --- MODE GROUP 2: PRESENT-DAY RUINS (Post-1828 Plinths & Heritage Gardens) ---
  const groupPresent = new THREE.Group();
  groupPresent.name = 'mode-present';
  groupPresent.visible = false;
  root.add(groupPresent);

  // Weathered Basalt Foundation Plinths where Ganesh Mahal & South-East Pavilion stood
  const ruinWest1 = tr.mesh(new THREE.BoxGeometry(2.65, 0.42, 8.1), darkBasaltMat, groupPresent);
  ruinWest1.position.set(-5.0, 0.21, 1.45);
  const ruinWest2 = tr.mesh(new THREE.BoxGeometry(1.4, 0.26, 3.6), basaltMat, groupPresent);
  ruinWest2.position.set(-5.0, 0.52, 1.45);
  const ruinSE = tr.mesh(new THREE.BoxGeometry(3.3, 0.36, 2.05), darkBasaltMat, groupPresent);
  ruinSE.position.set(4.55, 0.18, 5.15);

  // Weathered stone pillar bases along the Ganesh Mahal plinth
  const stubGeo = tr.geo(new THREE.BoxGeometry(0.28, 0.42, 0.28));
  for (let i = -3; i <= 3; i++) {
    const st = new THREE.Mesh(stubGeo, lotusStoneMat);
    st.position.set(-3.92, 0.58, 1.45 + i * 1.15);
    groupPresent.add(st);
  }

  // Weathered Mastani Darwaza open stone arch (present day)
  const mastaniPresent = new THREE.Group();
  mastaniPresent.position.set(S - 0.1, 0, -1.2);
  groupPresent.add(mastaniPresent);
  for (const sz of [-0.95, 0.95]) {
    const jamb = tr.mesh(new THREE.BoxGeometry(0.76, 2.35, 0.42), darkBasaltMat, mastaniPresent);
    jamb.position.set(0, 1.175, sz);
  }
  const mArchNow = tr.mesh(new THREE.BoxGeometry(0.78, 0.52, 2.2), basaltMat, mastaniPresent);
  mArchNow.position.set(0, 2.24, 0);

  // Heritage Lawn Quadrants framing Hazari Karanje (cleanly clear of basalt plinths & walkways)
  const lawnCoords = [
    [-4.3, -4.4, 3.2, 2.4],
    [3.8, -4.1, 3.4, 2.6],
    [3.9, 1.6, 3.2, 2.8],
    [0.2, 4.5, 3.4, 2.2]
  ];
  for (const [lx, lz, lw, ld] of lawnCoords) {
    const patch = tr.mesh(new THREE.BoxGeometry(lw, 0.06, ld), lawnMat, groupPresent);
    patch.position.set(lx, 0.03, lz);
  }

  // Quiet Heritage Garden Trees
  const treeCoords = [[-5.2, -4.9], [5.1, -4.9], [5.2, 2.2], [-1.8, 5.0]];
  const treeTrunkGeo = tr.geo(new THREE.CylinderGeometry(0.12, 0.18, 1.45, 8));
  const treeCrownGeo = tr.geo(new THREE.DodecahedronGeometry(0.88, 1));
  for (const [tx, tz] of treeCoords) {
    const tg = new THREE.Group();
    tg.position.set(tx, 0, tz);
    const trunk = new THREE.Mesh(treeTrunkGeo, trunkMat);
    trunk.position.y = 0.72;
    const crown = new THREE.Mesh(treeCrownGeo, foliageMat);
    crown.position.y = 1.78;
    crown.scale.set(1.15, 0.85, 1.15);
    tg.add(trunk, crown);
    groupPresent.add(tg);
  }

  // --- Anand Joshi Guide Figure ---
  const guideActor = interior.guide ? buildAnandJoshiFigure(tr, interior.guide) : null;
  if (guideActor) root.add(guideActor.group);

  // --- 7 Clickable Historical Plaques ---
  const pedestals = buildPlaquePedestals(tr, root, interior, '#f7c948');

  return {
    root,
    tracker: tr,
    disposables: tr.disposables,
    modeGroups: { '1732': group1732, present: groupPresent },
    pedestals,
    guideActor,
    animate(dt, t, reducedMotion) {
      if (reducedMotion) return;
      // 1. Gently waving saffron Bhagwa Zenda double-swallowtail banner
      const posAttr = flagData.geo.attributes.position;
      const base = flagData.basePos;
      for (let i = 0; i < posAttr.count; i++) {
        const bx = base[i * 3];
        const by = base[i * 3 + 1];
        const u = Math.min(1, bx / 1.55);
        const wave = (Math.sin(u * 6.2 - t * 4.4) * 0.13 + Math.sin(u * 11.0 - t * 7.2 + by * 2.0) * 0.03) * u;
        posAttr.setZ(i, wave);
      }
      posAttr.needsUpdate = true;
      flagData.geo.computeVertexNormals();

      // 2. Hazari Karanje sparkling water-jet parabolic arcs
      for (const d of droplets) placeDroplet(d, t);

      // 3. Cozy brass samai oil lamp flame flicker
      for (let i = 0; i < samaiFlames.length; i++) {
        const flick = 0.92 + Math.sin(t * 9.5 + i * 1.9) * 0.12 + Math.cos(t * 14.3 + i) * 0.06;
        samaiFlames[i].scale.set(1, flick, 1);
      }
      lampLight1.intensity = 2.3 + Math.sin(t * 6.8) * 0.18;
      lampLight2.intensity = 2.5 + Math.cos(t * 7.4) * 0.18;

      // 4. Anand Joshi subtle breathing & inviting halo pulse
      if (guideActor) {
        guideActor.body.position.y = Math.sin(t * 2.1) * 0.014;
        guideActor.rightArm.rotation.x = -0.55 + Math.sin(t * 1.6) * 0.08;
        const ringScale = 1 + Math.sin(t * 3.4) * 0.08;
        guideActor.glowRing.scale.setScalar(ringScale);
        guideActor.glowRingMat.opacity = 0.52 + Math.sin(t * 3.4) * 0.22;
      }
    }
  };
}

// ============================================================================
// 2. GOLDEN GATE BRIDGE (SF) — 1937 ART DECO SOUTH TOWER & CABLE OBSERVATORY
// ============================================================================

function buildGoldenGateScene(interior) {
  const tr = createTracker();
  const root = new THREE.Group();
  root.name = 'interior-golden-gate-bridge';

  // --- Dramatic Twilight Pacific & Sodium Lamp Lighting ---
  const hemi = tr.light(new THREE.HemisphereLight('#8cb8e8', '#152236', 1.05));
  root.add(hemi);
  const sunsetDir = tr.light(new THREE.DirectionalLight('#ffb47a', 1.35));
  sunsetDir.position.set(-10, 9, 8);
  root.add(sunsetDir);

  const deckLampLight = tr.light(new THREE.PointLight('#ffb84d', 3.0, 14, 1.5));
  deckLampLight.position.set(0, 3.3, 1.1);
  const cableAccentLight = tr.light(new THREE.PointLight('#ffe0a6', 2.2, 8, 1.4));
  cableAccentLight.position.set(0.6, 3.1, 1.6);
  root.add(deckLampLight, cableAccentLight);

  // --- Procedural Art Deco Steel, Wire Cutaway, Grating, Roadway & Fog Textures ---
  const orangeSteelTex = makeCanvasTex(tr, 512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#c03922';
    ctx.fillRect(0, 0, w, h);
    // Vertical cellular steel plate seams
    for (let x = 0; x < w; x += 64) {
      ctx.fillStyle = 'rgba(72, 16, 8, 0.36)';
      ctx.fillRect(x, 0, 4, h);
      ctx.fillStyle = 'rgba(255, 138, 101, 0.16)';
      ctx.fillRect(x + 4, 0, 3, h);
      // Rivet rows
      ctx.fillStyle = 'rgba(255, 166, 128, 0.38)';
      for (let y = 12; y < h; y += 24) {
        ctx.beginPath();
        ctx.arc(x + 12, y, 2.5, 0, Math.PI * 2);
        ctx.arc(x + 52, y, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Horizontal flange plates
    for (let y = 0; y < h; y += 128) {
      ctx.fillStyle = 'rgba(60, 12, 6, 0.4)';
      ctx.fillRect(0, y, w, 6);
    }
  }, { repeat: [1, 3] });

  const gratingTex = makeCanvasTex(tr, 256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#253142';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#536782';
    ctx.lineWidth = 3;
    for (let i = 0; i < w; i += 16) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, h);
      ctx.moveTo(0, i);
      ctx.lineTo(w, i);
      ctx.stroke();
    }
  }, { repeat: [4, 2] });

  // Gleaming hexagonal 61-strand (27,572-wire) main cable cutaway face texture
  const cableCrossTex = makeCanvasTex(tr, 512, 512, (ctx, w, h) => {
    const cx = 256;
    const cy = 256;
    ctx.fillStyle = '#18212e';
    ctx.fillRect(0, 0, w, h);
    const outerGrad = ctx.createRadialGradient(cx, cy, 40, cx, cy, 244);
    outerGrad.addColorStop(0, '#eef6ff');
    outerGrad.addColorStop(0.75, '#9ab0c9');
    outerGrad.addColorStop(0.92, '#c03922');
    outerGrad.addColorStop(1, '#5e1a0e');
    ctx.beginPath();
    ctx.arc(cx, cy, 244, 0, Math.PI * 2);
    ctx.fillStyle = outerGrad;
    ctx.fill();

    // Hexagonal lattice of 61 gleaming wire strands
    const spacing = 46;
    for (let q = -4; q <= 4; q++) {
      for (let r = -4; r <= 4; r++) {
        if (Math.abs(q + r) > 4) continue;
        const px = cx + spacing * (q + r * 0.5);
        const py = cy + spacing * (r * 0.866);
        if (Math.hypot(px - cx, py - cy) > 205) continue;
        const g = ctx.createRadialGradient(px - 4, py - 4, 2, px, py, 19);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(0.55, '#b8cbe0');
        g.addColorStop(1, '#475569');
        ctx.beginPath();
        ctx.arc(px, py, 18.5, 0, Math.PI * 2);
        ctx.fillStyle = g;
        ctx.fill();
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.7)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
    // Outer International Orange protective wrapping ring
    ctx.beginPath();
    ctx.arc(cx, cy, 232, 0, Math.PI * 2);
    ctx.lineWidth = 22;
    ctx.strokeStyle = '#c03922';
    ctx.stroke();
  });

  const roadTex = makeCanvasTex(tr, 256, 512, (ctx, w, h) => {
    ctx.fillStyle = '#242b36';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f5b942';
    ctx.fillRect(w / 2 - 5, 0, 3, h);
    ctx.fillRect(w / 2 + 2, 0, 3, h);
    ctx.fillStyle = 'rgba(241, 245, 249, 0.65)';
    for (let y = 16; y < h; y += 64) {
      ctx.fillRect(w * 0.26, y, 3, 32);
      ctx.fillRect(w * 0.74, y, 3, 32);
    }
  }, { repeat: [1, 6] });

  const fogTex = makeCanvasTex(tr, 256, 256, (ctx, w, h) => {
    const grad = ctx.createRadialGradient(128, 128, 12, 128, 128, 122);
    grad.addColorStop(0, 'rgba(226, 238, 252, 0.45)');
    grad.addColorStop(0.5, 'rgba(202, 220, 242, 0.22)');
    grad.addColorStop(1, 'rgba(180, 204, 232, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  });

  // --- Materials ---
  const orangeMat = tr.mat(new THREE.MeshStandardMaterial({
    map: orangeSteelTex,
    color: '#d8452c',
    roughness: 0.42,
    metalness: 0.56
  }));
  const darkOrangeMat = tr.mat(new THREE.MeshStandardMaterial({
    color: '#8f2716',
    roughness: 0.48,
    metalness: 0.62
  }));
  const steelMat = tr.mat(new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.3, metalness: 0.85 }));
  const brightWireMat = tr.mat(new THREE.MeshStandardMaterial({
    color: '#e2ecf8',
    emissive: new THREE.Color('#3b6088'),
    emissiveIntensity: 0.35,
    roughness: 0.22,
    metalness: 0.92
  }));
  const catwalkMat = tr.mat(new THREE.MeshStandardMaterial({ map: gratingTex, roughness: 0.55, metalness: 0.6 }));
  const concreteMat = tr.mat(new THREE.MeshStandardMaterial({ color: '#6b7280', roughness: 0.88 }));
  const roadMat = tr.mat(new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.84 }));
  const sodiumGlowMat = tr.mat(new THREE.MeshStandardMaterial({
    color: '#ffe5a3',
    emissive: new THREE.Color('#ffaa2b'),
    emissiveIntensity: 1.6,
    roughness: 0.15
  }));
  const bayMat = tr.mat(new THREE.MeshStandardMaterial({
    color: '#0e2845',
    emissive: new THREE.Color('#071a30'),
    emissiveIntensity: 0.5,
    roughness: 0.22,
    metalness: 0.65
  }));
  const headlandMat = tr.mat(new THREE.MeshStandardMaterial({ color: '#1b2638', roughness: 0.95 }));
  const netMat = tr.mat(new THREE.MeshBasicMaterial({
    color: '#9fb4cc',
    wireframe: true,
    transparent: true,
    opacity: 0.32
  }));
  const headlightMat = tr.mat(new THREE.MeshBasicMaterial({ color: '#ffe8a8' }));
  const taillightMat = tr.mat(new THREE.MeshBasicMaterial({ color: '#ff425c' }));
  const cableFaceMat = tr.mat(new THREE.MeshStandardMaterial({
    map: cableCrossTex,
    roughness: 0.28,
    metalness: 0.72,
    emissive: new THREE.Color('#1d334c'),
    emissiveIntensity: 0.32
  }));

  // --- Deep Twilight SF Bay Water Plane & Silhouetted Marin Headlands ---
  const bay = tr.mesh(new THREE.PlaneGeometry(54, 54), bayMat, root);
  bay.rotation.x = -Math.PI / 2;
  bay.position.y = -4.2;

  // Silhouetted Marin Headlands coastal ridge across the northern strait (z = -17..-21)
  const ridgeShapes = [
    { x: -9.5, z: -18.5, r: 6.2, h: 4.4 },
    { x: -2.2, z: -19.8, r: 7.4, h: 5.8 },
    { x: 5.8, z: -18.4, r: 6.8, h: 4.8 },
    { x: 12.6, z: -17.5, r: 5.6, h: 3.6 }
  ];
  for (const r of ridgeShapes) {
    const hill = tr.mesh(new THREE.ConeGeometry(r.r, r.h, 7), headlandMat, root);
    hill.position.set(r.x, -4.2 + r.h / 2 - 0.3, r.z);
    hill.scale.set(1.35, 1, 0.72);
  }

  // --- TWIN STEPPED ART DECO SOUTH TOWER LEGS (x = ±2.4, y = -4.2..+6.6) ---
  for (const sx of [-2.4, 2.4]) {
    // Concrete Art Deco marine pier footing
    const pier = tr.mesh(new THREE.BoxGeometry(1.75, 1.35, 2.5), concreteMat, root);
    pier.position.set(sx, -3.52, 0);

    // 4 stepped Art Deco cellular tower tiers (tapering gracefully skyward)
    const tiers = [
      { y0: -2.85, h: 2.9, w: 1.18, d: 1.85 },
      { y0: 0.05, h: 2.6, w: 1.02, d: 1.52 },
      { y0: 2.65, h: 2.2, w: 0.86, d: 1.24 },
      { y0: 4.85, h: 1.75, w: 0.72, d: 0.98 }
    ];
    for (const tier of tiers) {
      const col = tr.mesh(new THREE.BoxGeometry(tier.w, tier.h, tier.d), orangeMat, root);
      col.position.set(sx, tier.y0 + tier.h / 2, 0);
      // Recessed Art Deco vertical shadow ribs on north/south faces
      const rib = tr.mesh(new THREE.BoxGeometry(tier.w * 0.44, tier.h + 0.02, tier.d + 0.14), darkOrangeMat, root);
      rib.position.set(sx, tier.y0 + tier.h / 2, 0);
    }
    // Crown saddle cap at tower summit
    const cap = tr.mesh(new THREE.BoxGeometry(0.88, 0.38, 1.2), darkOrangeMat, root);
    cap.position.set(sx, 6.68, 0);
  }

  // --- 3 HORIZONTAL STEPPED ART DECO CROSS-STRUTS ---
  const strutYs = [1.58, 3.85, 5.95];
  for (const sy of strutYs) {
    const mainBar = tr.mesh(new THREE.BoxGeometry(4.4, 0.56, 0.84), orangeMat, root);
    mainBar.position.set(0, sy, 0);
    const stepTop = tr.mesh(new THREE.BoxGeometry(3.4, 0.18, 0.96), darkOrangeMat, root);
    stepTop.position.set(0, sy + 0.32, 0);
    const stepBot = tr.mesh(new THREE.BoxGeometry(3.4, 0.16, 0.96), darkOrangeMat, root);
    stepBot.position.set(0, sy - 0.3, 0);
    // Art Deco vertical mullion louvers inside strut
    for (let m = -3; m <= 3; m++) {
      const mull = tr.mesh(new THREE.BoxGeometry(0.08, 0.52, 0.94), darkOrangeMat, root);
      mull.position.set(m * 0.48, sy, 0);
    }
  }

  // --- OPEN STEEL OBSERVATION CATWALK (y = 1.85) + SAFETY RAILINGS + 1937 SODIUM LAMPS ---
  const deckPlate = tr.mesh(new THREE.BoxGeometry(6.3, 0.1, 2.55), catwalkMat, root);
  deckPlate.position.set(0, 1.82, 0);

  // Safety railings around perimeter of observation catwalk
  const railPostGeo = tr.geo(new THREE.CylinderGeometry(0.025, 0.025, 0.62, 6));
  for (const rz of [-1.22, 1.22]) {
    const topRail = tr.mesh(new THREE.BoxGeometry(6.24, 0.04, 0.04), orangeMat, root);
    topRail.position.set(0, 2.46, rz);
    const midRail = tr.mesh(new THREE.BoxGeometry(6.24, 0.03, 0.03), steelMat, root);
    midRail.position.set(0, 2.18, rz);
    for (let rx = -3.0; rx <= 3.01; rx += 1.0) {
      const post = new THREE.Mesh(railPostGeo, darkOrangeMat);
      post.position.set(rx, 2.16, rz);
      root.add(post);
    }
  }
  for (const rx of [-3.1, 3.1]) {
    const sideTop = tr.mesh(new THREE.BoxGeometry(0.04, 0.04, 2.48), orangeMat, root);
    sideTop.position.set(rx, 2.46, 0);
    const sideMid = tr.mesh(new THREE.BoxGeometry(0.03, 0.03, 2.48), steelMat, root);
    sideMid.position.set(rx, 2.18, 0);
  }

  // 4 Vintage 1937 Art Deco Glowing Sodium Lamps on the Observation Catwalk
  const sodiumGlobes = [];
  const lampPostGeo = tr.geo(new THREE.CylinderGeometry(0.04, 0.06, 1.45, 8));
  const lampCapGeo = tr.geo(new THREE.ConeGeometry(0.18, 0.16, 8));
  const lampGlobeGeo = tr.geo(new THREE.SphereGeometry(0.14, 12, 10));
  for (const [lx, lz] of [[-2.95, 1.15], [2.95, 1.15], [-2.95, -1.15], [2.95, -1.15]]) {
    const post = new THREE.Mesh(lampPostGeo, darkOrangeMat);
    post.position.set(lx, 2.58, lz);
    const globe = new THREE.Mesh(lampGlobeGeo, sodiumGlowMat);
    globe.position.set(lx, 3.36, lz);
    const cap = new THREE.Mesh(lampCapGeo, orangeMat);
    cap.position.set(lx, 3.52, lz);
    root.add(post, globe, cap);
    sodiumGlobes.push(globe);
  }

  // --- MAIN CABLE SADDLE & 27,572-WIRE CUTAWAY SHOWCASE (0, 1.88, 0.15) ---
  const saddleGroup = new THREE.Group();
  saddleGroup.position.set(0, 1.88, 0.12);
  root.add(saddleGroup);

  const saddleBase = tr.mesh(new THREE.BoxGeometry(1.75, 0.28, 1.42), darkOrangeMat, saddleGroup);
  saddleBase.position.y = 0.14;
  for (const sx of [-0.66, 0.66]) {
    const cheek = tr.mesh(new THREE.BoxGeometry(0.24, 0.88, 1.24), orangeMat, saddleGroup);
    cheek.position.set(sx, 0.62, 0);
  }

  // Monumental angled cutaway of the 36.4-inch Main Cable
  const cableBody = tr.mesh(new THREE.CylinderGeometry(0.56, 0.56, 1.38, 28), orangeMat, saddleGroup);
  cableBody.rotation.x = Math.PI / 2;
  cableBody.position.set(0, 0.72, -0.05);

  // Gleaming high-res 61-strand (27,572 wire) cross-section face on front (+z) and back (-z)
  const faceGeo = tr.geo(new THREE.CircleGeometry(0.53, 32));
  const frontFace = new THREE.Mesh(faceGeo, cableFaceMat);
  frontFace.position.set(0, 0.72, 0.65);
  const backFace = new THREE.Mesh(faceGeo, cableFaceMat);
  backFace.position.set(0, 0.72, -0.75);
  backFace.rotation.y = Math.PI;
  saddleGroup.add(frontFace, backFace);

  // Physical concentric steel collar rings + protruding gleaming 3D hexagonal wire-strand rods!
  const collarRing = tr.mesh(new THREE.TorusGeometry(0.57, 0.045, 10, 32), steelMat, saddleGroup);
  collarRing.position.set(0, 0.72, 0.44);
  const innerRing = tr.mesh(new THREE.TorusGeometry(0.35, 0.02, 8, 24), brightWireMat, saddleGroup);
  innerRing.position.set(0, 0.72, 0.67);

  const strandRodGeo = tr.geo(new THREE.CylinderGeometry(0.036, 0.036, 0.22, 6));
  strandRodGeo.rotateX(Math.PI / 2);
  const strandCluster = new THREE.Group();
  strandCluster.position.set(0, 0.72, 0.72);
  saddleGroup.add(strandCluster);
  for (let ring = 0; ring <= 2; ring++) {
    const count = ring === 0 ? 1 : ring * 6;
    const rad = ring * 0.145;
    for (let k = 0; k < count; k++) {
      const a = (k / count) * Math.PI * 2;
      const rod = new THREE.Mesh(strandRodGeo, brightWireMat);
      const protrude = (2 - ring) * 0.055;
      rod.position.set(Math.cos(a) * rad, Math.sin(a) * rad, protrude);
      strandCluster.add(rod);
    }
  }

  // --- SWEEPING CATENARY MAIN CABLES & VERTICAL SUSPENDER ROPES ---
  const suspenderGeo = tr.geo(new THREE.CylinderGeometry(0.024, 0.024, 1, 6));
  for (const sx of [-2.4, 2.4]) {
    const pts = [];
    for (let z = -14; z <= 14; z += 1.4) {
      // Iconic catenary curve peaking at the tower saddle (y = 6.62) and dipping smoothly toward the deck
      const u = Math.abs(z) / 14;
      const y = 6.62 - 6.15 * Math.pow(u, 1.48);
      pts.push(new THREE.Vector3(sx, y, z));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const cableGeo = tr.geo(new THREE.TubeGeometry(curve, 44, 0.19, 12, false));
    const cableMesh = new THREE.Mesh(cableGeo, orangeMat);
    root.add(cableMesh);

    // Vertical galvanized suspender cables dropping from main cable to roadway deck
    for (let z = -12.6; z <= 12.6; z += 1.8) {
      if (Math.abs(z) < 1.1) continue;
      const u = Math.abs(z) / 14;
      const topY = 6.62 - 6.15 * Math.pow(u, 1.48);
      const botY = -0.55;
      const h = Math.max(0.2, topY - botY);
      const susp = new THREE.Mesh(suspenderGeo, steelMat);
      susp.scale.y = h;
      susp.position.set(sx, botY + h / 2, z);
      root.add(susp);
    }
  }

  // --- SUSPENSION ROADWAY DECK, SAFETY NET & STREAMING TRAFFIC LIGHTS ---
  const deck = tr.mesh(new THREE.BoxGeometry(4.2, 0.22, 28), roadMat, root);
  deck.position.set(0, -0.62, 0);
  for (const sx of [-2.18, 2.18]) {
    const truss = tr.mesh(new THREE.BoxGeometry(0.18, 0.62, 28), orangeMat, root);
    truss.position.set(sx, -0.92, 0);
  }
  // Halfway-to-Hell Club Safety Net suspended beneath the roadway span
  const safetyNet = tr.mesh(new THREE.PlaneGeometry(5.6, 26, 12, 28), netMat, root);
  safetyNet.rotation.x = -Math.PI / 2;
  safetyNet.position.set(0, -1.32, 0);

  // 24 Animated Streaming Headlights (Northbound) & Red Taillights (Southbound)
  const carLightGeo = tr.geo(new THREE.BoxGeometry(0.18, 0.08, 0.42));
  const traffic = [];
  for (let i = 0; i < 24; i++) {
    const north = i % 2 === 0;
    const laneX = north ? (0.45 + (i % 4 === 0 ? 0.65 : 0)) : (-0.45 - (i % 4 === 1 ? 0.65 : 0));
    const m = new THREE.Mesh(carLightGeo, north ? headlightMat : taillightMat);
    const startZ = -13.5 + ((i * 2.35) % 27);
    m.position.set(laneX, -0.44, startZ);
    root.add(m);
    traffic.push({ mesh: m, dir: north ? -1 : 1, speed: 2.2 + (i % 5) * 0.45 });
  }

  // --- DRIFTING TRANSLUCENT WISPS OF KARL THE FOG ---
  const fogMat = tr.mat(new THREE.MeshBasicMaterial({
    map: fogTex,
    transparent: true,
    opacity: 0.56,
    depthWrite: false,
    side: THREE.DoubleSide
  }));
  const fogGeo = tr.geo(new THREE.PlaneGeometry(5.8, 2.6));
  const fogWisps = [];
  const fRand = mulberry32(1937);
  for (let i = 0; i < 18; i++) {
    const wisp = new THREE.Mesh(fogGeo, fogMat);
    const fx = -12 + fRand() * 24;
    const fy = -2.8 + fRand() * 6.8;
    const fz = -12 + fRand() * 22;
    const sc = 0.75 + fRand() * 1.1;
    wisp.position.set(fx, fy, fz);
    wisp.scale.set(sc * 1.35, sc * 0.72, 1);
    root.add(wisp);
    fogWisps.push({
      mesh: wisp,
      baseY: fy,
      speed: 0.45 + fRand() * 0.65,
      phase: fRand() * Math.PI * 2
    });
  }

  // --- 5 Clickable Engineering & History Plaques ---
  const pedestals = buildPlaquePedestals(tr, root, interior, '#22e3b8');

  return {
    root,
    tracker: tr,
    disposables: tr.disposables,
    modeGroups: { '1937': root },
    pedestals,
    guideActor: null,
    animate(dt, t, reducedMotion, camera) {
      if (reducedMotion) return;
      // 1. Streaming headlights & red taillights across the Golden Gate span
      const step = Math.min(dt, 0.08);
      for (const car of traffic) {
        car.mesh.position.z += car.dir * car.speed * step;
        if (car.mesh.position.z < -13.6) car.mesh.position.z = 13.6;
        if (car.mesh.position.z > 13.6) car.mesh.position.z = -13.6;
      }

      // 2. Drifting Karl the Fog wisps gently billboarding toward camera
      for (const w of fogWisps) {
        w.mesh.position.x += w.speed * step;
        if (w.mesh.position.x > 13.5) w.mesh.position.x = -13.5;
        w.mesh.position.y = w.baseY + Math.sin(t * 0.65 + w.phase) * 0.16;
        if (camera) w.mesh.lookAt(camera.position.x, w.mesh.position.y, camera.position.z);
      }

      // 3. Subtle bay water shimmer & vintage sodium lamp warmth
      bayMat.emissiveIntensity = 0.46 + Math.sin(t * 1.4) * 0.08;
      deckLampLight.intensity = 2.9 + Math.sin(t * 3.1) * 0.15;
      cableAccentLight.intensity = 2.1 + Math.cos(t * 2.2) * 0.2;
      for (let i = 0; i < sodiumGlobes.length; i++) {
        const s = 1 + Math.sin(t * 2.8 + i) * 0.04;
        sodiumGlobes[i].scale.setScalar(s);
      }
    }
  };
}

// ============================================================================
// MAIN EXPORT: createInteriorExplorer
// ============================================================================

export function createInteriorExplorer({
  scene,
  camera,
  controls,
  dom,
  onEnter,
  onExit,
  onPlaqueRead,
  onTalkGuide,
  audio
} = {}) {
  let activeInterior = null;
  let activeMode = null;
  let activeScene = null;
  let selectedPlaque = null;
  let readPlaqueIds = new Set();
  let camGlide = null; // { pos: Vector3, target: Vector3 }
  let savedCameraState = null;
  let hudRoot = null;
  let styleEl = null;
  let pointerStart = null;
  let lastActionStamp = { key: '', time: 0 };

  const tmpVec = new THREE.Vector3();

  function ensureStyles() {
    if (typeof document === 'undefined' || !document.head) return;
    const existing = document.head.querySelector(`style[${STYLE_ATTR}]`);
    if (existing) {
      styleEl = existing;
      return;
    }
    styleEl = document.createElement('style');
    styleEl.setAttribute(STYLE_ATTR, '1');
    styleEl.textContent = HUD_CSS;
    document.head.appendChild(styleEl);
  }

  function removeHud() {
    if (hudRoot && hudRoot.parentNode) hudRoot.parentNode.removeChild(hudRoot);
    hudRoot = null;
  }

  function updatePedestalHighlights(t = 0, reducedMotion = false) {
    if (!activeScene) return;
    for (const item of activeScene.pedestals) {
      const isSelected = selectedPlaque && item.plaque.id === selectedPlaque.id;
      const isRead = readPlaqueIds.has(item.plaque.id);
      const bob = reducedMotion ? 0 : Math.sin(t * 2.6 + item.plaque.number * 0.9) * 0.06;
      item.diamond.position.y = 0.94 + bob;
      item.badge.position.y = 1.38 + bob * 0.7;
      if (!reducedMotion) {
        item.diamond.rotation.y = t * (isSelected ? 2.4 : 1.0) + item.plaque.number;
      }
      const scale = isSelected ? 1.32 : 1.0;
      item.diamond.scale.setScalar(scale);
      item.diamondMat.emissiveIntensity = isSelected ? 1.35 : isRead ? 0.5 : 0.72;
      item.ringMat.opacity = isSelected ? (0.72 + (reducedMotion ? 0 : Math.sin(t * 5) * 0.2)) : 0.36;
      item.ring.scale.setScalar(isSelected ? 1.35 : 1.0);
    }
  }

  function syncHud() {
    if (!hudRoot || !activeInterior) return;

    // Mode toggle buttons
    const modeButtons = hudRoot.querySelectorAll('.interior-mode-btn');
    for (const btn of modeButtons) {
      const isOn = btn.dataset.modeId === activeMode;
      btn.setAttribute('aria-pressed', isOn ? 'true' : 'false');
    }

    // Plaque chapter pills & active story card
    const current = selectedPlaque || activeInterior.plaques[0];
    const pills = hudRoot.querySelectorAll('.interior-pill');
    for (const pill of pills) {
      const pid = pill.dataset.plaqueId;
      pill.classList.toggle('is-active', current && pid === current.id);
      pill.classList.toggle('is-read', readPlaqueIds.has(pid));
      pill.setAttribute('aria-pressed', current && pid === current.id ? 'true' : 'false');
    }

    const progressEl = hudRoot.querySelector('.interior-progress');
    if (progressEl) {
      progressEl.textContent = `${readPlaqueIds.size}/${activeInterior.plaques.length} read`;
    }
    if (current) {
      const eraEl = hudRoot.querySelector('.interior-era');
      const titleEl = hudRoot.querySelector('.interior-plaque-title');
      const bodyEl = hudRoot.querySelector('.interior-plaque-body');
      if (eraEl) eraEl.textContent = `#${current.number} · ${current.era}`;
      if (titleEl) titleEl.textContent = current.title;
      if (bodyEl) bodyEl.textContent = current.detail;
    }
  }

  function mountHud(interior) {
    removeHud();
    if (typeof document === 'undefined' || !document.body) return;
    ensureStyles();

    const hud = document.createElement('div');
    hud.className = 'interior-hud';
    hud.setAttribute('role', 'region');
    hud.setAttribute('aria-label', `${interior.name} 3D Interior Explorer`);
    hud.dataset.interiorId = interior.id;

    // --- Top Floating Glass Bar ---
    const topbar = document.createElement('div');
    topbar.className = 'interior-topbar';

    const topLeft = document.createElement('div');
    topLeft.className = 'interior-top-left';

    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'interior-back-btn';
    backBtn.textContent = '← Return to City';
    backBtn.addEventListener('click', e => {
      e.stopPropagation();
      exit();
    });

    const titleWrap = document.createElement('div');
    titleWrap.className = 'interior-title-wrap';

    const titleRow = document.createElement('div');
    titleRow.className = 'interior-title-row';

    const titleEl = document.createElement('h2');
    titleEl.className = 'interior-title';
    titleEl.textContent = interior.name;

    const fidelityBadge = document.createElement('span');
    fidelityBadge.className = 'interior-fidelity-badge';
    fidelityBadge.tabIndex = 0;
    fidelityBadge.title = interior.fidelityNote;
    fidelityBadge.setAttribute('aria-label', interior.fidelityNote);
    fidelityBadge.textContent = 'ⓘ Reconstruction Note';

    titleRow.append(titleEl, fidelityBadge);

    const subEl = document.createElement('p');
    subEl.className = 'interior-subtitle';
    subEl.textContent = interior.subtitle;

    titleWrap.append(titleRow, subEl);
    topLeft.append(backBtn, titleWrap);

    const topActions = document.createElement('div');
    topActions.className = 'interior-top-actions';

    if (interior.modes.length > 0) {
      const modeGroup = document.createElement('div');
      modeGroup.className = 'interior-modes';
      modeGroup.setAttribute('role', 'group');
      modeGroup.setAttribute('aria-label', 'Historical era mode');
      for (const m of interior.modes) {
        const mBtn = document.createElement('button');
        mBtn.type = 'button';
        mBtn.className = 'interior-mode-btn';
        mBtn.dataset.modeId = m.id;
        mBtn.textContent = m.label;
        mBtn.setAttribute('aria-pressed', m.id === activeMode ? 'true' : 'false');
        mBtn.addEventListener('click', e => {
          e.stopPropagation();
          setMode(m.id);
        });
        modeGroup.appendChild(mBtn);
      }
      topActions.appendChild(modeGroup);
    }

    if (interior.guide) {
      const guideBtn = document.createElement('button');
      guideBtn.type = 'button';
      guideBtn.className = 'interior-guide-btn';
      guideBtn.textContent = `💬 Ask ${interior.guide.name}`;
      guideBtn.title = `${interior.guide.name} — ${interior.guide.role}`;
      guideBtn.addEventListener('click', e => {
        e.stopPropagation();
        triggerGuide(interior.guide.personId);
      });
      topActions.appendChild(guideBtn);
    }

    topbar.append(topLeft, topActions);

    // --- Bottom/Side Historical Plaque Reader Card ---
    const reader = document.createElement('aside');
    reader.className = 'interior-reader';
    reader.setAttribute('aria-label', 'Historical plaques');

    const pillsRow = document.createElement('div');
    pillsRow.className = 'interior-pills';
    for (const p of interior.plaques) {
      const pill = document.createElement('button');
      pill.type = 'button';
      pill.className = 'interior-pill';
      pill.dataset.plaqueId = p.id;
      pill.textContent = String(p.number);
      pill.title = `${p.number}. ${p.title}`;
      pill.setAttribute('aria-label', `Plaque ${p.number}: ${p.title}`);
      pill.addEventListener('click', e => {
        e.stopPropagation();
        selectPlaque(p.id);
      });
      pillsRow.appendChild(pill);
    }
    const progressEl = document.createElement('span');
    progressEl.className = 'interior-progress';
    pillsRow.appendChild(progressEl);

    const eraEl = document.createElement('span');
    eraEl.className = 'interior-era';

    const plaqueTitleEl = document.createElement('h3');
    plaqueTitleEl.className = 'interior-plaque-title';

    const plaqueBodyEl = document.createElement('p');
    plaqueBodyEl.className = 'interior-plaque-body';

    const foot = document.createElement('div');
    foot.className = 'interior-reader-foot';

    const hint = document.createElement('span');
    hint.className = 'interior-hint';
    hint.textContent = 'Drag to orbit · Click glowing markers · Esc to exit';

    const nav = document.createElement('div');
    nav.className = 'interior-nav';

    const prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.className = 'interior-nav-btn';
    prevBtn.textContent = '← Prev';
    prevBtn.addEventListener('click', e => {
      e.stopPropagation();
      const curId = selectedPlaque?.id || interior.plaques[0]?.id;
      const prev = getNextPlaque(interior.id, curId, -1);
      if (prev) selectPlaque(prev.id);
    });

    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'interior-nav-btn';
    nextBtn.textContent = 'Next →';
    nextBtn.addEventListener('click', e => {
      e.stopPropagation();
      const curId = selectedPlaque?.id || interior.plaques[0]?.id;
      const next = getNextPlaque(interior.id, curId, 1);
      if (next) selectPlaque(next.id);
    });

    nav.append(prevBtn, nextBtn);
    foot.append(hint, nav);

    reader.append(pillsRow, eraEl, plaqueTitleEl, plaqueBodyEl, foot);
    hud.append(topbar, reader);

    // Stop pointer events inside HUD from leaking to OrbitControls / canvas
    hud.addEventListener('pointerdown', e => {
      if (e.target !== hud) e.stopPropagation();
    });

    document.body.appendChild(hud);
    hudRoot = hud;
    syncHud();
  }

  function applyCameraGoal(posArr, targetArr, instant = false) {
    if (!camera || !controls) return;
    if (instant) {
      camGlide = null;
      camera.position.set(posArr[0], posArr[1], posArr[2]);
      controls.target.set(targetArr[0], targetArr[1], targetArr[2]);
      controls.update();
    } else {
      camGlide = {
        pos: new THREE.Vector3(posArr[0], posArr[1], posArr[2]),
        target: new THREE.Vector3(targetArr[0], targetArr[1], targetArr[2])
      };
    }
  }

  function onControlsStart() {
    // Release glide immediately when the user orbits or zooms manually
    camGlide = null;
  }

  function onKeyDown(e) {
    if (!activeInterior) return;
    if (e.key === 'Escape') {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      e.preventDefault();
      exit();
    }
  }

  function isDuplicateAction(key) {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (lastActionStamp.key === key && now - lastActionStamp.time < 120) return true;
    lastActionStamp = { key, time: now };
    return false;
  }

  function triggerGuide(personId) {
    if (!personId || isDuplicateAction(`guide:${personId}`)) return;
    audio?.playInteriorChime?.();
    onTalkGuide?.(personId);
  }

  function onDomPointerDown(e) {
    if (!activeInterior) return;
    if (e.pointerType !== 'touch' && e.button !== 0) return;
    pointerStart = { x: e.clientX, y: e.clientY, id: e.pointerId };
  }

  function onDomPointerUp(e) {
    if (!activeInterior || !pointerStart || pointerStart.id !== e.pointerId) return;
    const dist = Math.hypot(e.clientX - pointerStart.x, e.clientY - pointerStart.y);
    pointerStart = null;
    if (dist > 8) return; // user was orbiting, not clicking
    const hit = pick(e.clientX, e.clientY);
    if (!hit) return;
    if (hit.kind === 'plaque') selectPlaque(hit.plaque.id);
    else if (hit.kind === 'guide') triggerGuide(hit.personId);
  }

  function onDomPointerMove(e) {
    if (!activeInterior || !dom || e.pointerType === 'touch') return;
    const hit = pick(e.clientX, e.clientY);
    dom.style.cursor = hit ? 'pointer' : 'grab';
  }

  function attachListeners() {
    if (controls && typeof controls.addEventListener === 'function') {
      controls.addEventListener('start', onControlsStart);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', onKeyDown);
    }
    if (dom && typeof dom.addEventListener === 'function') {
      dom.addEventListener('pointerdown', onDomPointerDown);
      dom.addEventListener('pointerup', onDomPointerUp);
      dom.addEventListener('pointermove', onDomPointerMove);
    }
  }

  function detachListeners() {
    if (controls && typeof controls.removeEventListener === 'function') {
      controls.removeEventListener('start', onControlsStart);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', onKeyDown);
    }
    if (dom && typeof dom.removeEventListener === 'function') {
      dom.removeEventListener('pointerdown', onDomPointerDown);
      dom.removeEventListener('pointerup', onDomPointerUp);
      dom.removeEventListener('pointermove', onDomPointerMove);
      dom.style.cursor = '';
    }
    pointerStart = null;
  }

  function teardownScene() {
    if (!activeScene) return;
    if (scene && activeScene.root) scene.remove(activeScene.root);
    activeScene.tracker.disposeAll(activeScene.root);
    activeScene = null;
  }

  function setMode(modeId) {
    if (!activeInterior || !activeScene) return false;
    if (!isValidMode(activeInterior.id, modeId)) return false;
    activeMode = modeId;
    for (const [id, grp] of Object.entries(activeScene.modeGroups)) {
      if (grp && grp !== activeScene.root) grp.visible = id === modeId;
    }
    syncHud();
    return true;
  }

  function selectPlaque(plaqueId, opts = {}) {
    if (!activeInterior) return null;
    if (plaqueId == null) {
      selectedPlaque = null;
      syncHud();
      return null;
    }
    const plaque = getPlaqueById(activeInterior.id, plaqueId);
    if (!plaque) return null;
    if (isDuplicateAction(`plaque:${plaque.id}`)) return plaque;

    selectedPlaque = plaque;
    readPlaqueIds.add(plaque.id);
    applyCameraGoal(plaque.camPos, plaque.lookAt, Boolean(opts?.instant));
    audio?.playInteriorChime?.();
    updatePedestalHighlights(0, true);
    syncHud();
    onPlaqueRead?.(activeInterior, plaque);
    return plaque;
  }

  function enter(id, opts = {}) {
    const interior = getInteriorById(id);
    if (!interior) return false;

    // Cleanly tear down any previous interior before entering a new one
    if (activeInterior) exit();

    activeInterior = interior;
    activeMode = opts?.mode && isValidMode(interior.id, opts.mode) ? opts.mode : interior.defaultMode;
    selectedPlaque = interior.plaques[0] || null;
    readPlaqueIds = new Set();

    activeScene =
      interior.id === 'shaniwar-wada'
        ? buildShaniwarWadaScene(interior)
        : buildGoldenGateScene(interior);

    // Notify host BEFORE modifying camera limits or applying an instant interior pose,
    // so the host saves the true outer city camera view for Return to City.
    onEnter?.(interior);

    if (camera && controls) {
      savedCameraState = {
        near: camera.near,
        minDistance: controls.minDistance,
        maxDistance: controls.maxDistance
      };
      camera.near = 0.08;
      if (typeof camera.updateProjectionMatrix === 'function') camera.updateProjectionMatrix();
      controls.minDistance = 1.6;
      controls.maxDistance = 15;
    }

    if (scene) scene.add(activeScene.root);
    setMode(activeMode);
    applyCameraGoal(interior.cameraDefault.pos, interior.cameraDefault.target, Boolean(opts?.instant));
    updatePedestalHighlights(0, true);

    mountHud(interior);
    attachListeners();
    return true;
  }

  function exit() {
    if (!activeInterior) return false;
    const prev = activeInterior;

    detachListeners();
    removeHud();
    teardownScene();
    camGlide = null;

    if (savedCameraState && camera && controls) {
      camera.near = savedCameraState.near;
      if (typeof camera.updateProjectionMatrix === 'function') camera.updateProjectionMatrix();
      controls.minDistance = savedCameraState.minDistance;
      controls.maxDistance = savedCameraState.maxDistance;
    }
    savedCameraState = null;

    activeInterior = null;
    activeMode = null;
    selectedPlaque = null;
    readPlaqueIds = new Set();
    lastActionStamp = { key: '', time: 0 };

    onExit?.(prev);
    return true;
  }

  function update(dt = 0.016, t = 0, reducedMotion = false) {
    if (!activeInterior || !activeScene) return;

    if (camGlide && camera && controls) {
      if (reducedMotion) {
        camera.position.copy(camGlide.pos);
        controls.target.copy(camGlide.target);
        controls.update();
        camGlide = null;
      } else {
        const alpha = 1 - Math.exp(-Math.min(dt, 0.1) * 6.5);
        camera.position.lerp(camGlide.pos, alpha);
        controls.target.lerp(camGlide.target, alpha);
        controls.update();
        if (
          camera.position.distanceTo(camGlide.pos) < 0.04 &&
          controls.target.distanceTo(camGlide.target) < 0.04
        ) {
          camera.position.copy(camGlide.pos);
          controls.target.copy(camGlide.target);
          controls.update();
          camGlide = null;
        }
      }
    }

    updatePedestalHighlights(t, Boolean(reducedMotion));
    activeScene.animate(dt, t, Boolean(reducedMotion), camera);
  }

  function pick(clientX, clientY) {
    if (!activeInterior || !activeScene || !camera || !dom) return null;
    const rect = dom.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return null;

    const coarse =
      (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) ||
      (typeof window !== 'undefined' && window.innerWidth <= 768);
    const hitRadius = coarse ? 48 : 36;

    let best = null;
    let bestDist = Infinity;

    const projectDist = worldPt => {
      tmpVec.copy(worldPt).project(camera);
      if (tmpVec.z <= -1 || tmpVec.z >= 1) return Infinity;
      const sx = (tmpVec.x * 0.5 + 0.5) * rect.width + rect.left;
      const sy = (-tmpVec.y * 0.5 + 0.5) * rect.height + rect.top;
      return Math.hypot(sx - clientX, sy - clientY);
    };

    for (const item of activeScene.pedestals) {
      const d = projectDist(item.worldAnchor);
      if (d <= hitRadius && d < bestDist) {
        bestDist = d;
        best = { kind: 'plaque', id: item.plaque.id, plaque: item.plaque, distance: d };
      }
    }

    if (activeScene.guideActor && activeInterior.guide) {
      const d = projectDist(activeScene.guideActor.worldAnchor);
      if (d <= hitRadius * 1.15 && d < bestDist) {
        bestDist = d;
        best = {
          kind: 'guide',
          personId: activeInterior.guide.personId,
          guide: activeInterior.guide,
          distance: d
        };
      }
    }

    return best;
  }

  function getInfo() {
    return {
      active: Boolean(activeInterior),
      id: activeInterior?.id || null,
      name: activeInterior?.name || null,
      mode: activeMode,
      modes: activeInterior ? activeInterior.modes.map(m => m.id) : [],
      selectedPlaqueId: selectedPlaque?.id || null,
      plaqueCount: activeInterior ? activeInterior.plaques.length : 0,
      readPlaques: [...readPlaqueIds],
      hasGuide: Boolean(activeInterior?.guide),
      guidePersonId: activeInterior?.guide?.personId || null,
      disposableCount: activeScene
        ? activeScene.disposables.geometries.size +
          activeScene.disposables.materials.size +
          activeScene.disposables.textures.size +
          activeScene.disposables.lights.size
        : 0
    };
  }

  function dispose() {
    exit();
    if (styleEl && styleEl.parentNode) styleEl.parentNode.removeChild(styleEl);
    styleEl = null;
  }

  return {
    enter,
    exit,
    isActive: () => Boolean(activeInterior),
    getActiveId: () => activeInterior?.id || null,
    getMode: () => activeMode,
    setMode,
    selectPlaque,
    update,
    pick,
    getInfo,
    dispose
  };
}

export { INTERIORS };
