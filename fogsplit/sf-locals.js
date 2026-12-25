import * as THREE from 'three';
import { createHumanMesh } from './pune/people.js';
import { SF_CLUES, SF_LOCALS, getSfLocalStop } from './sf-story.js';

const LOCALS = Object.values(SF_LOCALS);
const BODY_HEIGHT = 0.115;
const PATH_LIFT = { sutro: 0.008, ridge: 0.012 };

function addStoryFixtures(parent, heightAt) {
  const metal = new THREE.MeshStandardMaterial({ color: '#56636a', metalness: 0.58, roughness: 0.44 });
  const poleGeometry = new THREE.CylinderGeometry(0.004, 0.006, 0.115, 12);
  const addPole = (group, x, z) => {
    const pole = new THREE.Mesh(poleGeometry, metal);
    pole.position.set(x, 0.057, z);
    group.add(pole);
  };
  const fixture = id => {
    const { x, z, area } = SF_CLUES[id];
    const group = new THREE.Group();
    group.name = SF_CLUES[id].title;
    group.position.set(x, heightAt(x, z) + (PATH_LIFT[area] ?? 0) + 0.006, z);
    parent.add(group);
    return group;
  };
  for (const [id, title, subtitle, accent] of [
    ['tide-board', 'FERRY DISPATCH', 'FIRST SAILINGS / TIDE LOG', '#91c9b6'],
    ['coit-signal', 'TELEGRAPH HILL', 'LOOKOUT / SIGNAL LOG', '#e8b376']
  ]) {
    const group = fixture(id);
    group.rotation.y = id === 'tide-board' ? -0.8 : -0.45;
    addPole(group, -0.047, 0);
    addPole(group, 0.047, 0);
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#233743';
    ctx.fillRect(0, 0, 512, 256);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 5;
    ctx.strokeRect(14, 14, 484, 228);
    ctx.fillStyle = '#f3eee2';
    ctx.font = 'bold 39px system-ui';
    ctx.fillText(title, 39, 80);
    ctx.font = '23px system-ui';
    ctx.fillStyle = accent;
    ctx.fillText(subtitle, 39, 122);
    ctx.lineWidth = 2;
    for (const y of [149, 182, 215]) {
      ctx.beginPath();
      ctx.moveTo(39, y);
      ctx.lineTo(471, y);
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.userData.mapOwned = true;
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.075, 0.008), metal);
    back.position.y = 0.124;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.148, 0.073), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.65 }));
    sign.position.set(0, 0.124, 0.0045);
    group.add(back, sign);
  }
  const group = fixture('ridge-ribbon');
  addPole(group, 0, 0);
  const geometry = new THREE.PlaneGeometry(0.103, 0.018, 12, 1);
  const ribbon = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: '#e8af42', roughness: 0.73, side: THREE.DoubleSide }));
  ribbon.position.set(0.0515, 0.108, 0);
  group.add(ribbon);
  const attr = geometry.attributes.position;
  const restY = Float32Array.from({ length: attr.count }, (_, i) => attr.getY(i));
  function moveRibbon(time) {
    for (let i = 0; i < attr.count; i++) {
      const t = (attr.getX(i) + 0.0515) / 0.103;
      attr.setY(i, restY[i] - 0.018 * t * t + 0.008 * t * Math.sin(t * 9 - time * 6));
      attr.setZ(i, 0.014 * t * Math.sin(t * 7 - time * 4));
    }
    attr.needsUpdate = true;
    geometry.computeVertexNormals();
  }
  return moveRibbon;
}

export function createSfLocals({ parent, overlay, camera, heightAt, onActivate }) {
  const { mesh, uniforms, attributes } = createHumanMesh(LOCALS.length);
  mesh.name = 'sf-story-locals';
  parent.add(mesh);
  const moveRibbon = addStoryFixtures(parent, heightAt);
  const dummy = new THREE.Object3D();
  const point = new THREE.Vector3();
  const color = new THREE.Color();
  const positions = LOCALS.map(() => new THREE.Vector2());
  const facing = LOCALS.map(() => 0.5);
  const pins = new Map();
  const layer = document.createElement('div');
  layer.className = 'sf-story-pins';
  overlay.append(layer);

  function pin(id, label) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'sf-story-pin';
    el.textContent = label;
    el.hidden = true;
    el.dataset.sfTarget = id;
    el.addEventListener('click', () => onActivate(id));
    pins.set(id, el);
    layer.append(el);
  }
  for (const [i, local] of LOCALS.entries()) {
    const colors = ['aSkin', 'aHair', 'aTop', 'aBottom', 'aAccent'];
    colors.forEach((key, j) => {
      color.set(local.colors[j]);
      attributes[key].setXYZ(i, color.r, color.g, color.b);
      attributes[key].needsUpdate = true;
    });
    pin(local.id, local.name);
  }
  for (const [id, clue] of Object.entries(SF_CLUES)) pin(id, clue.title);

  let initialized = false;
  let ribbonAt;
  function placePin(id, x, y, z, width, height, active, show) {
    const el = pins.get(id);
    if (show) {
      point.set(x, y, z).project(camera);
      const px = (point.x + 1) * width / 2;
      const py = (1 - point.y) * height / 2;
      show = point.z > -1 && point.z < 1 && px > 42 && px < width - 42 && py > 90 && py < height - 80;
      if (show) el.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px) translate(-50%, -100%)`;
    }
    el.hidden = !show;
    el.classList.toggle('is-objective', active);
  }

  return {
    update({ clock, target, showLocals }, time, dt, distance, reducedMotion) {
      const { clientWidth: width, clientHeight: height } = overlay;
      uniforms.uTime.value = reducedMotion ? 0 : time;
      const ribbonFrame = reducedMotion ? 0 : Math.floor(time * 30);
      if (ribbonFrame !== ribbonAt && (distance < 5 || !initialized)) {
        moveRibbon(ribbonFrame / 30);
        ribbonAt = ribbonFrame;
      }
      for (const [i, local] of LOCALS.entries()) {
        const position = positions[i];
        const stop = getSfLocalStop(local.id, clock);
        if (!initialized || reducedMotion) position.set(stop.x, stop.z);
        const dx = stop.x - position.x;
        const dz = stop.z - position.y;
        const remaining = Math.hypot(dx, dz);
        const walking = remaining > 0.001;
        if (walking) {
          const fraction = Math.min(1, dt * 0.13 / remaining);
          position.x += dx * fraction;
          position.y += dz * fraction;
          facing[i] = Math.atan2(dx, dz);
        }
        const { x, y: z } = position;
        const ground = heightAt(x, z) + (PATH_LIFT[local.area] ?? 0);
        dummy.position.set(x, ground + 0.005, z);
        dummy.rotation.y = facing[i];
        dummy.scale.setScalar(BODY_HEIGHT);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        attributes.aMotion.setXYZ(i, reducedMotion ? i : time * (walking ? 8 : 0) + i, walking ? 0.7 : 0, [8, 4, 16, 8][i]);
        const active = target === local.id;
        placePin(local.id, x, ground + (distance > 5 ? 0.43 : BODY_HEIGHT + 0.055), z, width, height,
          active, active || (showLocals && distance < 5));
      }
      for (const [id, { x, z }] of Object.entries(SF_CLUES)) {
        const active = id === target;
        placePin(id, x, heightAt(x, z) + (distance > 5 ? 0.34 : 0.18), z, width, height, active, active);
      }
      mesh.instanceMatrix.needsUpdate = true;
      attributes.aMotion.needsUpdate = true;
      initialized = true;
    },
    dispose() {
      layer.remove();
      mesh.dispose();
    }
  };
}
