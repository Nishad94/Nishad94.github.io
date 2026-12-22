// Pune people renderer: one GPU-animated, instanced humanoid (hips/knees/arms swing in the vertex shader, per-instance clothing,
// skin and hair), recycled around the camera focus. Named characters get chips, selection rings and a close-up camera;
// Toffee is the CC0 calico cat model from sev1 (procedural stand-in if it cannot load).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { PERSON_SCALE, CAT_SCALE, createCrowd, buildWalkNet, backgroundPersona, heroZones, clampOutsideHero } from './people-data.js';
import { MAX_REMOTE_PLAYERS, HUMAN_BADGE, HUMAN_RING_COLOR, createRemotePlayerTracker, isHumanWalker } from './remote-players.js';
import { disposeGroupResources } from './dispose.js';

const FLAG = { skirt: 1, tunic: 2, bag: 4, cap: 8, shawl: 16, topi: 32, apron: 64 };

// Human proportions in a unit-height space (1.0 = head to toe); the instance matrix scales to world size.
export function buildHumanGeometry() {
  const parts = [];
  const add = (geo, { part, joint = 0, req = 0, pos = [0, 0, 0], scale = [1, 1, 1], rotX = 0 }) => {
    geo.deleteAttribute('uv');
    if (rotX) geo.rotateX(rotX);
    geo.scale(scale[0], scale[1], scale[2]);
    geo.translate(pos[0], pos[1], pos[2]);
    const n = geo.attributes.position.count;
    geo.setAttribute('aRig', new THREE.BufferAttribute(new Float32Array(n * 3).map((_, i) => (i % 3 === 0 ? part : i % 3 === 1 ? joint : req)), 3));
    parts.push(geo);
  };
  const cyl = (rt, rb, h, seg = 10) => new THREE.CylinderGeometry(rt, rb, h, seg, 1);
  const sph = (r, w = 12, h = 9) => new THREE.SphereGeometry(r, w, h);
  for (const [side, lj, aj, lx, ax] of [[1, 6, 3, 0.06, 0.155], [-1, 7, 4, -0.06, -0.155]]) {
    const uj = lj - 5;
    add(new THREE.BoxGeometry(0.075, 0.042, 0.135), { part: 4, joint: lj, pos: [lx, 0.021, 0.032] });
    add(cyl(0.04, 0.028, 0.24), { part: 2, joint: lj, pos: [lx, 0.16, 0] });
    add(sph(0.043, 8, 6), { part: 2, joint: lj, pos: [lx, 0.27, 0.004] });
    add(cyl(0.056, 0.043, 0.24), { part: 2, joint: uj, pos: [lx, 0.385, 0] });
    add(sph(0.06, 8, 6), { part: 1, joint: aj, pos: [side * 0.145, 0.795, 0] });
    add(cyl(0.031, 0.027, 0.2), { part: 1, joint: aj, pos: [ax, 0.69, 0] });
    add(cyl(0.027, 0.02, 0.18), { part: 0, joint: aj, pos: [ax, 0.51, 0] });
    add(sph(0.028, 8, 6), { part: 0, joint: aj, pos: [ax, 0.405, 0.004] });
  }
  add(new THREE.BoxGeometry(0.21, 0.1, 0.125), { part: 2, pos: [0, 0.52, 0] });
  add(cyl(0.125, 0.1, 0.33, 12), { part: 1, pos: [0, 0.675, 0], scale: [1, 1, 0.62] });
  add(cyl(0.03, 0.034, 0.06, 8), { part: 0, joint: 5, pos: [0, 0.855, 0] });
  add(sph(0.07, 14, 10), { part: 0, joint: 5, pos: [0, 0.925, 0], scale: [0.9, 1.12, 1] });
  add(new THREE.SphereGeometry(0.075, 14, 8, 0, Math.PI * 2, 0, 1.75), { part: 3, joint: 5, pos: [0, 0.94, -0.012], rotX: -0.38, scale: [0.97, 1.05, 1.02] });
  // Optional garments: shown only when the instance's flag bit is set (hidden vertices collapse to a point in the shader).
  add(cyl(0.115, 0.17, 0.4, 14), { part: 2, req: FLAG.skirt, pos: [0, 0.34, 0], scale: [1, 1, 0.9] });
  add(cyl(0.125, 0.16, 0.3, 14), { part: 1, req: FLAG.tunic, pos: [0, 0.47, 0], scale: [1, 1, 0.78] });
  add(new THREE.BoxGeometry(0.17, 0.21, 0.085), { part: 5, req: FLAG.bag, pos: [0, 0.69, -0.13] });
  add(new THREE.SphereGeometry(0.081, 12, 7, 0, Math.PI * 2, 0, 1.15), { part: 5, joint: 5, req: FLAG.cap, pos: [0, 0.955, 0], rotX: -0.2 });
  add(new THREE.BoxGeometry(0.36, 0.05, 0.2), { part: 5, req: FLAG.shawl, pos: [0, 0.83, 0] });
  add(new THREE.BoxGeometry(0.1, 0.34, 0.03), { part: 5, req: FLAG.shawl, pos: [-0.1, 0.66, 0.088] });
  add(new THREE.BoxGeometry(0.13, 0.07, 0.15), { part: 5, joint: 5, req: FLAG.topi, pos: [0, 0.99, 0] });
  add(new THREE.BoxGeometry(0.2, 0.28, 0.02), { part: 5, req: FLAG.apron, pos: [0, 0.6, 0.088] });
  const geo = mergeGeometries(parts, false);
  parts.forEach(p => p.dispose());
  return geo;
}

function humanMaterial() {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0.02, emissive: new THREE.Color('#1a1410'), emissiveIntensity: 0.35 });
  const uniforms = { uTime: { value: 0 } };
  mat.onBeforeCompile = shader => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec3 aMotion; attribute vec3 aSkin; attribute vec3 aHair; attribute vec3 aTop; attribute vec3 aBottom; attribute vec3 aAccent;
attribute vec3 aRig;
uniform float uTime; varying vec3 vTint;
vec3 rotX(vec3 p, float py, float a){ float c = cos(a), s = sin(a); float y = p.y - py; return vec3(p.x, py + y * c - p.z * s, y * s + p.z * c); }`)
      .replace('#include <begin_vertex>', `vec3 transformed = vec3(position);
{
  // Packed to stay well inside MAX_VERTEX_ATTRIBS (16, and ANGLE reserves some): aRig = (part, joint, required flag bit), aMotion = (phase, amp, flags).
  float aPart = aRig.x, aReq = aRig.z, aFlags = aMotion.z;
  float amp = aMotion.y, ph = aMotion.x;
  int j = int(aRig.y + 0.5);
  if (aReq > 0.5 && mod(floor(aFlags / aReq), 2.0) < 0.5) {
    transformed = vec3(0.0);
  } else {
    if (j == 6 || j == 7) {
      float off = j == 6 ? 0.0 : 3.14159;
      transformed = rotX(transformed, 0.27, amp * 0.9 * max(0.0, cos(ph + off)));
    }
    if (j == 1 || j == 2 || j == 6 || j == 7) {
      float off = (j == 1 || j == 6) ? 0.0 : 3.14159;
      transformed = rotX(transformed, 0.5, -amp * 0.62 * sin(ph + off));
    }
    if (j == 3 || j == 4) {
      float off = j == 3 ? 3.14159 : 0.0;
      float idle = (1.0 - amp) * 0.05 * sin(uTime * 1.7 + aMotion.x);
      transformed = rotX(transformed, 0.8, -(amp * 0.5 * sin(ph + off) + idle));
    }
    transformed.y += amp * 0.012 * (0.5 - 0.5 * cos(2.0 * ph)) + (1.0 - amp) * 0.003 * sin(uTime * 1.9 + aMotion.x * 3.0) * (j == 0 || j == 5 ? 1.0 : 0.0);
  }
  vTint = aPart < 0.5 ? aSkin : aPart < 1.5 ? aTop : aPart < 2.5 ? aBottom : aPart < 3.5 ? aHair : aPart < 4.5 ? vec3(0.04, 0.035, 0.035) : aAccent;
}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTint;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vTint;');
  };
  mat.customProgramCacheKey = () => 'pune-human-v2';
  return { mat, uniforms };
}

function proceduralCat() {
  const g = new THREE.Group();
  const fur = new THREE.MeshStandardMaterial({ color: '#d9a066', roughness: 0.9 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.5, 4, 8), fur);
  body.rotation.x = Math.PI / 2; body.position.set(0, 0.3, 0);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), fur); head.position.set(0, 0.42, 0.44);
  const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.5, 6), fur); tail.rotation.x = 1.0; tail.position.set(0, 0.5, -0.5);
  for (const sx of [-0.12, 0.12]) { const ear = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.12, 4), fur); ear.position.set(sx, 0.6, 0.44); g.add(ear); }
  g.add(body, head, tail);
  return g;
}

export async function loadCatModel({ url, signal } = {}) {
  const target = CAT_SCALE;
  try {
    if (signal?.aborted) throw new Error('aborted');
    const gltf = await new GLTFLoader().loadAsync(url);
    const root = gltf.scene;
    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3());
    const long = Math.max(size.x, size.z);
    const k = target / (long || 1);
    const holder = new THREE.Group();
    root.scale.setScalar(k);
    const b2 = new THREE.Box3().setFromObject(root);
    root.position.y -= b2.min.y;
    root.position.x -= (b2.min.x + b2.max.x) / 2;
    root.position.z -= (b2.min.z + b2.max.z) / 2;
    // Orient the long axis along +Z (walk direction).
    if (size.x > size.z) holder.rotation.y = Math.PI / 2;
    holder.add(root);
    root.traverse(o => { if (o.isMesh) { o.castShadow = false; o.frustumCulled = false; } });
    return { object: holder, source: 'glb' };
  } catch (err) {
    const stand = proceduralCat();
    stand.scale.setScalar(target / 1.2);
    return { object: stand, source: 'procedural', error: String(err?.message || err) };
  }
}

function createHumanAuraResources(maxRemote) {
  let auraTex = null;
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext?.('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 64);
      grad.addColorStop(0, 'rgba(244, 114, 182, 0.14)');
      grad.addColorStop(0.42, 'rgba(244, 114, 182, 0.2)');
      grad.addColorStop(0.56, 'rgba(251, 207, 232, 0.96)');
      grad.addColorStop(0.66, 'rgba(244, 114, 182, 0.85)');
      grad.addColorStop(0.84, 'rgba(192, 132, 252, 0.3)');
      grad.addColorStop(1, 'rgba(244, 114, 182, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 128, 128);
      auraTex = new THREE.CanvasTexture(canvas);
      auraTex.colorSpace = THREE.SRGBColorSpace;
    }
  }
  const auraGeo = auraTex ? new THREE.PlaneGeometry(1.9, 1.9) : new THREE.RingGeometry(0.46, 0.72, 32);
  auraGeo.rotateX(-Math.PI / 2);
  const auraMat = new THREE.MeshBasicMaterial({
    color: auraTex ? '#ffffff' : HUMAN_RING_COLOR,
    ...(auraTex ? { map: auraTex } : {}),
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: false
  });
  const auraMesh = new THREE.InstancedMesh(auraGeo, auraMat, maxRemote);
  auraMesh.frustumCulled = false;
  auraMesh.visible = false;
  auraMesh.count = 0;
  auraMesh.renderOrder = 19;
  return { auraGeo, auraMat, auraTex, auraMesh };
}

export function createPeople({ vectors, field, camera, dom, quality = 'medium', seed = 7, catUrl, labelLayer = document.body, onSelect, onHover, onMode }) {
  const pool = quality === 'high' ? 420 : quality === 'medium' ? 240 : 90;
  // True-scale people are tiny, so keep the crowd concentrated around the focus where it can be seen.
  const radius = quality === 'high' ? 1.8 : quality === 'medium' ? 1.5 : 1.1;
  const net = buildWalkNet(vectors);
  const crowd = createCrowd({ net, seed, pool, radius });
  const zones = heroZones();
  const remoteTracker = createRemotePlayerTracker({ net });
  const { walkers } = crowd;
  const group = new THREE.Group();
  group.name = 'pune-people';

  const geo = buildHumanGeometry();
  const total = walkers.length;
  const maxRemote = MAX_REMOTE_PLAYERS;
  const capacity = total + maxRemote;
  const mkAttr = (itemSize, usage = THREE.DynamicDrawUsage) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(capacity * itemSize), itemSize); a.setUsage(usage); return a; };
  const aMotion = mkAttr(3), aSkin = mkAttr(3), aHair = mkAttr(3), aTop = mkAttr(3), aBottom = mkAttr(3), aAccent = mkAttr(3);
  Object.entries({ aMotion, aSkin, aHair, aTop, aBottom, aAccent }).forEach(([k, a]) => geo.setAttribute(k, a));
  const { mat, uniforms } = humanMaterial();
  const mesh = new THREE.InstancedMesh(geo, mat, capacity);
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  group.add(mesh);

  const col = new THREE.Color();
  const setColor = (attr, i, hex) => { col.set(hex); attr.setXYZ(i, col.r, col.g, col.b); };
  const dummy = new THREE.Object3D();
  const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = total; i < capacity; i++) mesh.setMatrixAt(i, hidden);
  mesh.instanceMatrix.needsUpdate = true;

  // Glowing ground ring/aura pooled for active remote human players (0 draw calls when solo).
  const { auraGeo, auraMat, auraTex, auraMesh: humanAuraMesh } = createHumanAuraResources(maxRemote);
  group.add(humanAuraMesh);

  // Selection / hover rings.
  const ringGeo = new THREE.RingGeometry(0.5, 0.62, 40); ringGeo.rotateX(-Math.PI / 2);
  const mkRing = color => { const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false, depthTest: false })); m.visible = false; m.renderOrder = 20; group.add(m); return m; };
  const selRing = mkRing('#22e3b8'), hoverRing = mkRing('#ffffff');

  // Chips for named characters + active remote human players.
  const layer = document.createElement('div');
  layer.className = 'pune-people-layer';
  labelLayer.appendChild(layer);
  const named = walkers.filter(w => w.named);
  const chips = new Map();
  for (const w of named) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = `pune-person-chip kind-${w.person.kind}`;
    const badgeEl = document.createElement('span');
    badgeEl.className = 'chip-badge';
    badgeEl.textContent = w.person.kind === 'owner' ? 'Owner AI' : w.person.kind === 'pet' ? 'Pet' : 'AI';
    const nameEl = document.createElement('span');
    nameEl.className = 'chip-name';
    nameEl.textContent = w.person.name;
    el.append(badgeEl, nameEl);
    el.setAttribute('aria-label', `Talk to ${w.person.name}, ${w.person.role}`);
    el.addEventListener('click', e => { e.stopPropagation(); select(w); });
    layer.appendChild(el);
    chips.set(w.id, el);
  }

  const remoteChips = new Map();
  let remoteDirty = false;

  function syncRemoteChipText(el, w) {
    const badgeEl = el.querySelector('.chip-badge');
    const nameEl = el.querySelector('.chip-name');
    if (badgeEl) badgeEl.textContent = w.person.badge || HUMAN_BADGE;
    if (nameEl) nameEl.textContent = w.person.name;
    el.title = `${w.person.name} · ${w.person.role}`;
    el.setAttribute('aria-label', `Room chat with ${w.person.name}, ${w.person.role}`);
  }

  function createRemoteChip(w) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'pune-person-chip kind-human';
    el.dataset.playerId = w.playerId;
    const badgeEl = document.createElement('span');
    badgeEl.className = 'chip-badge';
    const nameEl = document.createElement('span');
    nameEl.className = 'chip-name';
    el.append(badgeEl, nameEl);
    syncRemoteChipText(el, w);
    el.addEventListener('click', e => { e.stopPropagation(); select(w); });
    return el;
  }

  function setRemotePlayers(players, selfId, opts) {
    const { added, updated, removed } = remoteTracker.sync(players, selfId, opts);
    for (const w of removed) {
      remoteChips.get(w.playerId)?.remove();
      remoteChips.delete(w.playerId);
      if (hovered === w) { hovered = null; dom.style.cursor = ''; }
      if (selected === w) { selected = null; onSelect?.(null); }
    }
    for (const w of added) {
      const el = createRemoteChip(w);
      layer.appendChild(el);
      remoteChips.set(w.playerId, el);
    }
    for (const w of updated) {
      const el = remoteChips.get(w.playerId);
      if (el) syncRemoteChipText(el, w);
    }
    remoteDirty = true;
    if (remoteTracker.count === 0) {
      humanAuraMesh.count = 0;
      humanAuraMesh.visible = false;
    }
    return remoteTracker.list();
  }

  function reportRemotePlayerPosition(playerId, pos) {
    return remoteTracker.reportPosition(playerId, pos);
  }

  let catHolder = null, catInfo = { source: 'pending' };
  const catWalker = walkers.find(w => w.cat);
  const abort = new AbortController();
  loadCatModel({ url: catUrl, signal: abort.signal }).then(res => {
    if (abort.signal.aborted) { disposeGroupResources(res.object); return; }
    catHolder = res.object; catInfo = { source: res.source, error: res.error };
    group.add(catHolder);
  });

  let peopleMode = false, selected = null, hovered = null, t0 = 0;
  const v = new THREE.Vector3(), tmpP = new THREE.Vector3();

  const groundY = (x, z, hx, hz) => {
    // Bridges: take the highest bank height nearby so walkers cross rivers on the deck, not the river bed.
    let y = field.heightAt(x, z);
    for (const k of [-0.05, 0.05]) y = Math.max(y, field.heightAt(x + hx * k, z + hz * k) - 0.002);
    return Math.max(y, 0.02);
  };

  function update(dt, t, focus, camDist = 8) {
    const stepDt = Math.min(dt, 0.1);
    uniforms.uTime.value = t;
    crowd.update(stepDt, focus);
    remoteTracker.update(stepDt);
    // True scale (see PERSON_SCALE) means figures are sub-pixel from the aerial view; only a gentle, capped boost keeps street-level
    // groups readable when zoomed in a few units. Named characters and room humans are always findable through their chips.
    const zoom = Math.min(1.5, Math.max(1, camDist / 4));
    for (let i = 0; i < total; i++) {
      const w = walkers[i];
      if (!w.active || w.cat) { mesh.setMatrixAt(i, hidden); continue; }
      w.y = groundY(w.x, w.z, w.hx, w.hz);
      const s = PERSON_SCALE * w.height * (w.named ? 1.08 : 1) * zoom;
      w.vis = s;
      dummy.position.set(w.x, w.y, w.z);
      dummy.rotation.set(0, w.yaw, 0);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      aMotion.setXYZ(i, w.phase, w.amp, typeof w.look.flags === 'number' ? w.look.flags : 0);
      if (w.dirty || t0 === 0) {
        const l = w.look;
        setColor(aSkin, i, l.skin); setColor(aHair, i, l.hair); setColor(aTop, i, l.top); setColor(aBottom, i, l.bottom); setColor(aAccent, i, l.accent);
        w.dirty = false;
      }
    }

    const remoteList = remoteTracker.list();
    let activeRemote = 0;
    for (let i = 0; i < maxRemote; i++) {
      const slot = total + i;
      const w = remoteList[i];
      if (!w || !w.active) { mesh.setMatrixAt(slot, hidden); continue; }
      w.y = groundY(w.x, w.z, w.hx, w.hz);
      const s = PERSON_SCALE * w.height * 1.12 * zoom;
      w.vis = s;
      dummy.position.set(w.x, w.y, w.z);
      dummy.rotation.set(0, w.yaw, 0);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      mesh.setMatrixAt(slot, dummy.matrix);
      aMotion.setXYZ(slot, w.phase, w.amp, typeof w.look.flags === 'number' ? w.look.flags : 0);
      if (w.dirty || remoteDirty || t0 === 0) {
        const l = w.look;
        setColor(aSkin, slot, l.skin); setColor(aHair, slot, l.hair); setColor(aTop, slot, l.top); setColor(aBottom, slot, l.bottom); setColor(aAccent, slot, l.accent);
        w.dirty = false;
      }
      const pulse = 1 + Math.sin(t * 3.6 + i * 0.9) * 0.08;
      const auraR = s * 0.72 * pulse;
      dummy.position.set(w.x, w.y + 0.0025, w.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(auraR, 1, auraR);
      dummy.updateMatrix();
      humanAuraMesh.setMatrixAt(activeRemote++, dummy.matrix);
    }
    remoteDirty = false;
    humanAuraMesh.count = activeRemote;
    humanAuraMesh.visible = !suspended && activeRemote > 0;
    if (activeRemote > 0) {
      auraMat.opacity = peopleMode ? 0.95 : 0.62;
      humanAuraMesh.instanceMatrix.needsUpdate = true;
    }

    t0 = t || 1;
    mesh.instanceMatrix.needsUpdate = true;
    aMotion.needsUpdate = aSkin.needsUpdate = aHair.needsUpdate = aTop.needsUpdate = aBottom.needsUpdate = aAccent.needsUpdate = true;

    if (catWalker && catHolder) {
      catWalker.y = groundY(catWalker.x, catWalker.z, catWalker.hx, catWalker.hz);
      catWalker.zoom = zoom;
      catHolder.scale.setScalar(zoom);
      catHolder.position.set(catWalker.x, catWalker.y + Math.abs(Math.sin(catWalker.phase)) * CAT_SCALE * 0.03 * catWalker.amp, catWalker.z);
      catHolder.rotation.y = catWalker.yaw;
      catHolder.rotation.z = catWalker.state === 'talk' || !catWalker.externalPose ? 0 : (catWalker.roll || 0);
    }

    const place = (ring, w) => {
      if (!w) { ring.visible = false; return; }
      const r = (w.cat ? CAT_SCALE * (w.zoom || 1) : (w.vis || PERSON_SCALE * w.height)) * 0.62;
      const pulse = 1 + Math.sin(t * 4) * 0.08;
      ring.visible = true;
      ring.position.set(w.x, (w.y || 0) + 0.002, w.z);
      ring.scale.setScalar(r * 2 * (ring === selRing ? pulse : 1));
    };
    selRing.material.color.set(isHumanWalker(selected) ? HUMAN_RING_COLOR : '#22e3b8');
    place(selRing, selected);
    place(hoverRing, hovered && hovered !== selected ? hovered : null);
    updateChips();
  }

  const rect = () => dom.getBoundingClientRect();
  function screenOf(w, out) {
    const h = (w.cat ? CAT_SCALE * 0.6 * (w.zoom || 1) : (w.vis || PERSON_SCALE * w.height) * 0.62);
    tmpP.set(w.x, (w.y || 0) + h, w.z).project(camera);
    const r = rect();
    out.x = (tmpP.x * 0.5 + 0.5) * r.width + r.left;
    out.y = (-tmpP.y * 0.5 + 0.5) * r.height + r.top;
    out.z = tmpP.z;
    return tmpP.z < 1 && tmpP.z > -1;
  }

  function updateChips() {
    const r = rect();
    const out = {};
    const placed = [];

    // Place real room human chips first so AI chips never hide an active multiplayer human.
    for (const w of remoteTracker.list()) {
      const el = remoteChips.get(w.playerId);
      if (!el) continue;
      let visible = !suspended && w.active && screenOf(w, out) && out.x > r.left - 10 && out.x < r.right + 10 && out.y > r.top && out.y < r.bottom;
      if (visible) {
        for (const p of placed) if (Math.abs(p.x - out.x) < 92 && Math.abs(p.y - out.y) < 24 && w !== selected) { visible = false; break; }
      }
      el.hidden = !visible;
      if (visible) {
        placed.push({ x: out.x, y: out.y });
        el.style.transform = `translate(${(out.x - r.left).toFixed(1)}px, ${(out.y - r.top).toFixed(1)}px) translate(-50%, -135%)`;
        el.classList.toggle('is-selected', w === selected);
      }
    }

    for (const w of named) {
      const el = chips.get(w.id);
      const show = peopleMode || w === selected;
      let visible = !suspended && show && w.active && screenOf(w, out) && out.x > r.left - 10 && out.x < r.right + 10 && out.y > r.top && out.y < r.bottom;
      if (visible) {
        // Greedy declutter: a chip that would overlap an already-placed one is hidden until you zoom in.
        for (const p of placed) if (Math.abs(p.x - out.x) < 96 && Math.abs(p.y - out.y) < 24 && w !== selected) { visible = false; break; }
      }
      el.hidden = !visible;
      if (visible) {
        placed.push({ x: out.x, y: out.y });
        el.style.transform = `translate(${(out.x - r.left).toFixed(1)}px, ${(out.y - r.top).toFixed(1)}px) translate(-50%, -135%)`;
        el.classList.toggle('is-selected', w === selected);
      }
    }
  }

  // Nearest person to a screen point (remote human players and named characters get a bigger hit area).
  function pick(clientX, clientY) {
    const out = {};
    let best = null, bestD = Infinity;
    const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    const check = (list, defaultLim) => {
      for (const w of list) {
        if (!w.active) continue;
        if (!screenOf(w, out)) continue;
        const d = Math.hypot(out.x - clientX, out.y - clientY);
        const lim = (defaultLim || (w.named ? 34 : 20)) * (coarse ? 1.5 : 1);
        if (d < lim && d < bestD) { best = w; bestD = d; }
      }
    };
    check(remoteTracker.list(), 34);
    check(walkers, 0);
    return best;
  }

  function select(w) {
    if (selected && selected !== w && !isHumanWalker(selected)) { selected.state = 'walk'; selected.face = null; }
    selected = w || null;
    if (selected && !isHumanWalker(selected)) {
      // Background pedestrians have no persona until someone wants to talk to them.
      if (!selected.person) selected.person = backgroundPersona(selected);
      selected.state = 'talk';
      selected.face = camera.position;
    }
    onSelect?.(selected);
  }

  // Pointer handling: left-click (mouse) or tap (touch) selects in People mode; hover highlights.
  let touch = null;
  let suspended = false;
  const onDown = e => {
    if (!peopleMode || suspended) return;
    if (e.pointerType === 'touch') { touch = { x: e.clientX, y: e.clientY, id: e.pointerId }; return; }
    if (e.button !== 0) return;
    const w = pick(e.clientX, e.clientY);
    if (w) select(w); else if (selected) select(null);
  };
  const onUp = e => {
    if (!peopleMode || suspended || !touch || touch.id !== e.pointerId) return;
    const moved = Math.hypot(e.clientX - touch.x, e.clientY - touch.y);
    touch = null;
    if (moved > 8) return;
    const w = pick(e.clientX, e.clientY);
    if (w) select(w); else if (selected) select(null);
  };
  const onMove = e => {
    if (!peopleMode || suspended || e.pointerType === 'touch') return;
    const w = pick(e.clientX, e.clientY);
    if (w !== hovered) { hovered = w; dom.style.cursor = w ? 'pointer' : ''; onHover?.(w); }
  };
  dom.addEventListener('pointerdown', onDown);
  dom.addEventListener('pointerup', onUp);
  dom.addEventListener('pointermove', onMove);

  function setPeopleMode(on) {
    peopleMode = Boolean(on);
    layer.classList.toggle('is-active', peopleMode && !suspended);
    if (!peopleMode) { if (selected) select(null); hovered = null; dom.style.cursor = ''; }
    onMode?.(peopleMode);
  }

  function setSuspended(flag) {
    suspended = Boolean(flag);
    layer.hidden = suspended;
    layer.inert = suspended;
    layer.setAttribute('aria-hidden', String(suspended));
    layer.classList.toggle('is-active', peopleMode && !suspended);
    if (suspended) {
      humanAuraMesh.visible = false;
      touch = null;
      if (selected) select(null);
      hovered = null;
      dom.style.cursor = '';
    }
  }

  function setExternalPose(id, pose) {
    const w = named.find(x => x.person?.id === id);
    if (!w || !pose || w.state === 'talk') return null;
    if (!Number.isFinite(pose.x) || !Number.isFinite(pose.z)) return null;
    const pos = clampOutsideHero(zones, pose.x, pose.z);
    w.externalPose = true;
    w.x = pos.x;
    w.z = pos.z;
    if (Number.isFinite(pose.yaw)) {
      w.yaw = pose.yaw;
      w.hx = Math.sin(pose.yaw);
      w.hz = Math.cos(pose.yaw);
    }
    w.y = groundY(w.x, w.z, w.hx, w.hz);
    const stepDist = Number.isFinite(pose.stepDist) ? Math.max(0, pose.stepDist) : 0;
    if (stepDist > 0) {
      w.phase += (stepDist / (0.8 * (w.cat ? 0.5 : 1) * PERSON_SCALE * (w.height || 1))) * Math.PI * 2;
    }
    w.amp = Number.isFinite(pose.amp) ? pose.amp : (stepDist > 1e-5 ? 1 : 0);
    w.roll = Number.isFinite(pose.roll) ? pose.roll : 0;
    if (w === catWalker && catHolder) {
      const zoom = catWalker.zoom || 1;
      catHolder.scale.setScalar(zoom);
      catHolder.position.set(
        catWalker.x,
        catWalker.y + Math.abs(Math.sin(catWalker.phase)) * CAT_SCALE * 0.03 * catWalker.amp,
        catWalker.z
      );
      catHolder.rotation.y = catWalker.yaw;
      catHolder.rotation.z = catWalker.roll;
    }
    return { x: w.x, y: w.y, z: w.z, yaw: w.yaw };
  }

  function clearExternalPose(id) {
    const w = named.find(x => x.person?.id === id);
    if (!w) return;
    w.externalPose = false;
    w.roll = 0;
    if (w === catWalker && catHolder) {
      catHolder.rotation.z = 0;
    }
  }

  return {
    group, crowd, mesh,
    avoidZones: zones,
    get peopleMode() { return peopleMode; },
    get suspended() { return suspended; },
    get selected() { return selected; },
    get remotePlayers() { return remoteTracker.list(); },
    named, update, pick, select, setPeopleMode, setSuspended,
    setExternalPose, clearExternalPose,
    setRemotePlayers, reportRemotePlayerPosition,
    findRemotePlayer: id => remoteTracker.get(id),
    // Closest active unnamed pedestrian to a world point; lets checks tap "anyone on the street" without screen coordinates.
    nearestBackground(p) {
      let best = null, bd = Infinity;
      for (const w of walkers) {
        if (w.named || !w.active) continue;
        const d = Math.hypot(w.x - p.x, w.z - p.z);
        if (d < bd) { bd = d; best = w; }
      }
      return best;
    },
    stats: () => ({ pool, total, active: walkers.filter(w => w.active).length, named: named.length, remotePlayers: remoteTracker.count, drawCalls: 1 + (humanAuraMesh.visible ? 1 : 0), cat: catInfo.source, catError: catInfo.error || null, catAttached: Boolean(catHolder && catHolder.parent), catPose: catHolder ? { pos: catHolder.position.toArray().map(n => +n.toFixed(3)), scale: +catHolder.scale.x.toFixed(2), size: new THREE.Box3().setFromObject(catHolder).getSize(new THREE.Vector3()).toArray().map(n => +n.toFixed(4)), visible: catHolder.visible } : null, chains: net.chains.length }),
    dispose() {
      abort.abort();
      dom.removeEventListener('pointerdown', onDown); dom.removeEventListener('pointerup', onUp); dom.removeEventListener('pointermove', onMove);
      for (const el of remoteChips.values()) el.remove();
      remoteChips.clear();
      remoteTracker.clear();
      layer.remove();
      mesh.dispose();
      humanAuraMesh.dispose();
      geo.dispose(); mat.dispose(); ringGeo.dispose();
      auraGeo.dispose(); auraTex?.dispose(); auraMat.dispose();
      selRing.material.dispose(); hoverRing.material.dispose();
      if (catHolder) disposeGroupResources(catHolder);
      group.removeFromParent();
    }
  };
}
