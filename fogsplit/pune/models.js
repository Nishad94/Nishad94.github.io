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
    stone: std('#8d7f69'), darkStone: std('#6d604f'), lime: std('#e9e2d0', { roughness: 0.7 }),
    roofTile: std('#a4502f'), warm: std('#c9a27a'), concrete: std('#a3a29c'), lawn: std('#3f7a3f'),
    glass: std('#4d8aa8', { roughness: 0.12, metalness: 0.6, emissive: new THREE.Color('#0e3a52'), emissiveIntensity: 0.55 }),
    glassWarm: std('#8fb7c9', { roughness: 0.15, metalness: 0.55, emissive: new THREE.Color('#5a4318'), emissiveIntensity: 0.45 }),
    metro: std('#7c3aed', { roughness: 0.4, emissive: new THREE.Color('#4c1d95'), emissiveIntensity: 0.5 }),
    pier: std('#b9b6ad', { roughness: 0.7 }),
    neonPink: new THREE.MeshBasicMaterial({ color: '#ff3d9a' }), neonCyan: new THREE.MeshBasicMaterial({ color: '#35e8ff' }),
    neonGold: new THREE.MeshBasicMaterial({ color: '#ffc84a' }), lamp: new THREE.MeshBasicMaterial({ color: '#ffe3a8' }),
    beam: new THREE.MeshBasicMaterial({ color: '#ffd37a', transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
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
  const S = 0.13 * HERO;           // wall length (real ~170 m)
  const wallH = 0.05, t = 0.012;
  g.add(box(S, wallH, t, m.stone, 0, 0, -S / 2), box(S, wallH, t, m.stone, 0, 0, S / 2), box(t, wallH, S, m.stone, -S / 2, 0, 0), box(t, wallH, S, m.stone, S / 2, 0, 0));
  const corners = [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1], [-1, 0], [1, 0], [0.5, 1]];
  for (const [cx, cz] of corners) {
    g.add(cyl(0.011, 0.014, wallH * 1.25, m.darkStone, cx * S / 2, 0, cz * S / 2, 10));
    g.add(cyl(0.001, 0.013, 0.012, m.stone, cx * S / 2, wallH * 1.25, cz * S / 2, 10));
  }
  // Delhi Darwaza (north gate): twin towers + arched opening
  const gateZ = -S / 2;
  g.add(box(0.026, wallH * 1.5, 0.02, m.darkStone, -0.032, 0, gateZ), box(0.026, wallH * 1.5, 0.02, m.darkStone, 0.032, 0, gateZ));
  const arch = new THREE.Shape();
  arch.moveTo(-0.019, 0); arch.lineTo(-0.019, 0.032); arch.absarc(0, 0.032, 0.019, Math.PI, 0, true); arch.lineTo(0.019, 0); arch.lineTo(-0.019, 0);
  const hole = new THREE.Path();
  hole.moveTo(-0.013, 0); hole.lineTo(-0.013, 0.031); hole.absarc(0, 0.031, 0.013, Math.PI, 0, true); hole.lineTo(0.013, 0);
  arch.holes.push(hole);
  const archMesh = new THREE.Mesh(new THREE.ExtrudeGeometry(arch, { depth: 0.022, bevelEnabled: false }), m.stone);
  archMesh.position.set(0, 0, gateZ - 0.011);
  g.add(archMesh);
  // interiors burned in 1828: plinths + the Hazari Karanje (lotus) fountain
  const r = rng(1732);
  for (let i = 0; i < 9; i++) g.add(box(0.012 + r() * 0.014, 0.004 + r() * 0.01, 0.012 + r() * 0.014, m.darkStone, (r() - 0.5) * S * 0.7, 0, (r() - 0.35) * S * 0.7));
  g.add(cyl(0.011, 0.011, 0.004, m.concrete, 0.02, 0, 0.012, 16));
  const lawn = cyl(S / 2 - 0.006, S / 2 - 0.006, 0.002, m.lawn, 0, 0, 0, 4);
  lawn.rotation.y = Math.PI / 4; lawn.scale.set(1.0, 1, 1);
  g.add(lawn);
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
  g.add(box(0.5, 0.012, 0.03, m.concrete, 0, 0.09, 0));
  for (let i = -2; i <= 2; i++) g.add(cyl(0.006, 0.008, 0.09, m.pier, i * 0.11, 0, 0, 8));
  g.add(box(0.2, 0.03, 0.05, m.metro, 0, 0.102, 0));
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.22, 16, 1, false, 0, Math.PI), m.metro);
  roof.rotation.z = Math.PI / 2;
  roof.position.set(0, 0.145, 0);
  g.add(roof);
  g.add(sign('PUNE METRO · LINE 3', 0.18, 0.035, 0, 0.19, 0.03, '#e9d5ff', '#2e1065'));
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

function beacon(m, height = 0.9) {
  const g = new THREE.Group();
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.05, height, 10, 1, true), m.beam);
  beam.position.y = height / 2;
  g.add(beam);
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
    if (l.tier === 'far' && l.model !== 'label') group.add(beacon(mats));
    else if (l.tier === 'far') group.add(beacon(mats, 0.6));
    group.position.set(x, ground, z);
    group.userData = { id: l.id, name: l.name };
    root.add(group);
    placed.push({ id: l.id, group, x, z, ground });
  }
  return { group: root, placed };
}
