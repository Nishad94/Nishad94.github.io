// Pune world: turns the plain-data package from prepare.js into THREE objects. Everything here is added to the shared mapGroup
// so fogsplit/world.js can dispose it when the player switches maps.
import * as THREE from 'three';
import { WORLD_SPAN, FRONTIER_IMAGE_BBOX, worldToLonLat } from './geo.js';
import { LANDMARKS, ZONES, worldOf } from './landmarks.js';
import { buildLandmarkModels } from './models.js';
import { INSTANCE_STRIDE } from './buildings.js';
import { SEGMENT_STRIDE } from './structures.js';
import { TREE_STRIDE } from './vegetation.js';
import { createPeople } from './people.js';
import { computeZoomScale } from '../scale-lod.js';

function facadeTextures() {
  // One tile = 4 floors x 8 bays: pale RCC wall, slab lines, continuous glazed bays (modern apartment / curtain-wall look).
  const size = 256, cols = 8, rows = 4;
  const diff = document.createElement('canvas'), emis = document.createElement('canvas');
  diff.width = diff.height = emis.width = emis.height = size;
  const d = diff.getContext('2d'), e = emis.getContext('2d');
  d.fillStyle = '#eceae4'; d.fillRect(0, 0, size, size);
  e.fillStyle = '#000'; e.fillRect(0, 0, size, size);
  let s = 90210;
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  const usable = size * 0.9, cw = size / cols, rh = usable / rows;
  const glass = ['#33556f', '#2e4c64', '#3d6280', '#2a465c'];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = c * cw + cw * 0.07, y = r * rh + rh * 0.16, w = cw * 0.86, h = rh * 0.58;
      const lit = rnd() < 0.2;
      d.fillStyle = glass[Math.floor(rnd() * glass.length)];
      d.fillRect(x, y, w, h);
      d.fillStyle = 'rgba(255,255,255,0.16)'; d.fillRect(x, y, w, h * 0.22); // sky reflection on the upper pane
      if (lit) { d.fillStyle = '#ffd9a0'; d.fillRect(x, y, w, h); e.fillStyle = rnd() < 0.75 ? '#ffcf86' : '#cfe9ff'; e.fillRect(x, y, w, h); }
    }
    d.fillStyle = '#c3c1ba'; d.fillRect(0, r * rh + rh * 0.8, size, rh * 0.09); // floor slab
  }
  d.fillStyle = '#a4a4a1'; d.fillRect(0, usable, size, size - usable); // roof / parapet band (sampled for tops)
  const map = new THREE.CanvasTexture(diff), emissive = new THREE.CanvasTexture(emis);
  for (const t of [map, emissive]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; t.colorSpace = THREE.SRGBColorSpace; }
  return { map, emissive };
}

// Box facade material: window grid in object space (so it tiles by physical size), plain roof band on top faces.
function createFacadeMaterial({ tileU, tileV, emissiveIntensity, roughness = 0.7, metalness = 0.08 }) {
  const { map, emissive } = facadeTextures();
  const mat = new THREE.MeshStandardMaterial({ map, emissiveMap: emissive, emissive: new THREE.Color('#ffffff'), emissiveIntensity, roughness, metalness });
  mat.onBeforeCompile = shader => {
    shader.uniforms.uTile = { value: new THREE.Vector2(1 / tileU, 1 / tileV) };
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform vec2 uTile;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>
#ifdef USE_MAP
  #ifdef USE_INSTANCING
    vec3 fsc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
  #else
    vec3 fsc = vec3(1.0);
  #endif
  vec3 fan = abs(normal);
  vec2 fuv = fan.x > 0.5 ? vec2(uv.x * fsc.z, uv.y * fsc.y) : (fan.z > 0.5 ? vec2(uv.x * fsc.x, uv.y * fsc.y) : vec2(0.5, 0.97));
  if (fan.y <= 0.5) fuv *= uTile;
  vMapUv = fuv;
  #ifdef USE_EMISSIVEMAP
    vEmissiveMapUv = fuv;
  #endif
#endif`);
  };
  mat.customProgramCacheKey = () => `pune-facade-${tileU}-${tileV}`;
  return mat;
}

// Contemporary Pune: whitewashed / pastel RCC apartment blocks, cooler concrete mid-rises and blue-green glass towers.
const PALETTE = {
  low: ['#f3f0e8', '#ece0c8', '#dde6ee', '#efd9c9', '#dbe3d3', '#f1e6b0', '#e6e2da'],
  mid: ['#e4e7ea', '#d0d8de', '#dfe4dc', '#e9e3d6', '#c9d3dc'],
  high: ['#8fc3e0', '#7db4d4', '#98cbe3', '#6aa7c4', '#a9d4e6']
};
function tintColor(t, k, out) {
  const list = t < 0.22 ? PALETTE.low : t < 0.5 ? PALETTE.mid : PALETTE.high;
  return out.set(list[Math.floor((Math.sin(k * 12.9898) * 43758.5453 % 1 + 1) % 1 * list.length)]);
}

function boxInstances(data, count, material, { castShadow = false } = {}) {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, Math.max(1, count));
  mesh.count = count;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < count; i++) {
    const o = i * INSTANCE_STRIDE;
    q.setFromAxisAngle(up, data[o + 6]);
    p.set(data[o], data[o + 1] + data[o + 4] / 2, data[o + 2]);
    s.set(data[o + 3], data[o + 4], data[o + 5]);
    m.compose(p, q, s);
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, tintColor(data[o + 7], i + data[o] * 31.7, c));
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  return mesh;
}

function segmentInstances(data, count, material) {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, Math.max(1, count));
  mesh.count = count;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < count; i++) {
    const o = i * SEGMENT_STRIDE;
    q.setFromAxisAngle(up, data[o + 6]);
    p.set(data[o], data[o + 1], data[o + 2]);
    s.set(data[o + 3], data[o + 4], data[o + 5]);
    m.compose(p, q, s);
    mesh.setMatrixAt(i, m);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.castShadow = true; mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  return mesh;
}

function pierInstances(data, count, material) {
  const mesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1.25, 1, 8), material, Math.max(1, count));
  mesh.count = count;
  const m = new THREE.Matrix4(), p = new THREE.Vector3(), s = new THREE.Vector3(), q = new THREE.Quaternion();
  for (let i = 0; i < count; i++) {
    const o = i * 5;
    p.set(data[o], data[o + 1] + data[o + 3] / 2, data[o + 2]);
    s.set(data[o + 4], data[o + 3], data[o + 4]);
    m.compose(p, q, s);
    mesh.setMatrixAt(i, m);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.castShadow = true;
  mesh.computeBoundingSphere();
  return mesh;
}

function treeInstances(data, count) {
  const geo = new THREE.IcosahedronGeometry(1, 1);
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0 }), Math.max(1, count));
  mesh.count = count;
  const m = new THREE.Matrix4(), p = new THREE.Vector3(), s = new THREE.Vector3(), q = new THREE.Quaternion(), c = new THREE.Color();
  const greens = ['#2f6a35', '#3d7a3a', '#4a8a40', '#5c8f3d', '#2a5a30'];
  for (let i = 0; i < count; i++) {
    const o = i * TREE_STRIDE;
    p.set(data[o], data[o + 1] + data[o + 4] * 0.55, data[o + 2]);
    s.set(data[o + 3], data[o + 4] * 0.6, data[o + 3]);
    m.compose(p, q, s);
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, c.set(greens[Math.floor(data[o + 5] * greens.length) % greens.length]));
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = false;
  mesh.computeBoundingSphere();
  return mesh;
}

export function buildPuneScene({ prepared, group, anisotropy = 8, camera, dom, focusCamera, streetLevel, deviceProfile = null }) {
  const { field, ground, terrain, region, buildings, towers, bridges, metro, trees, quality } = prepared;
  const disposables = [];
  const track = o => { disposables.push(o); return o; };

  // --- core terrain (heights precomputed in prepare.js) ---
  const seg = terrain.seg;
  const tGeo = new THREE.PlaneGeometry(WORLD_SPAN, WORLD_SPAN, seg, seg);
  tGeo.rotateX(-Math.PI / 2);
  const pos = tGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, terrain.heights[i]);
  tGeo.computeVertexNormals();
  const groundTex = track(new THREE.CanvasTexture(ground));
  groundTex.colorSpace = THREE.SRGBColorSpace;
  groundTex.anisotropy = anisotropy;
  groundTex.generateMipmaps = true;
  const terrainMesh = new THREE.Mesh(tGeo, new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.93, metalness: 0.02 }));
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  // --- Sahyadri frontier ---
  const rGeo = new THREE.BufferGeometry();
  rGeo.setAttribute('position', new THREE.BufferAttribute(region.positions, 3));
  rGeo.setAttribute('color', new THREE.BufferAttribute(region.colors, 3));
  rGeo.setIndex(new THREE.BufferAttribute(region.indices, 1));
  let frontierMat;
  const sat = prepared.satellite;
  if (sat?.south && sat?.north) {
    // Real Sentinel-2 imagery: two stacked granules (north on top), UVs follow lon/lat so the seam is a plain latitude line.
    const cw = sat.south.width, ch = sat.south.height + sat.north.height;
    const canvas = document.createElement('canvas');
    canvas.width = cw; canvas.height = ch;
    const c2d = canvas.getContext('2d');
    c2d.drawImage(sat.north, 0, 0);
    c2d.drawImage(sat.south, 0, sat.north.height);
    const tex = track(new THREE.CanvasTexture(canvas));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = anisotropy;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    const count = region.positions.length / 3;
    const uv = new Float32Array(count * 2);
    const { west, east, south, north } = FRONTIER_IMAGE_BBOX;
    for (let i = 0; i < count; i++) {
      const { lon, lat } = worldToLonLat(region.positions[i * 3], region.positions[i * 3 + 2]);
      uv[i * 2] = Math.min(1, Math.max(0, (lon - west) / (east - west)));
      uv[i * 2 + 1] = Math.min(1, Math.max(0, (lat - south) / (north - south)));
    }
    rGeo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    frontierMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, metalness: 0 });
  } else {
    frontierMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
  }
  rGeo.computeVertexNormals();
  const frontier = new THREE.Mesh(rGeo, frontierMat);
  frontier.position.y = -0.012;
  frontier.receiveShadow = true;
  group.add(frontier);

  // --- buildings & towers ---
  const facade = track(createFacadeMaterial({ tileU: 0.02, tileV: 0.1, emissiveIntensity: 0.7 }));
  const massMesh = boxInstances(buildings.instances, buildings.count, facade, { castShadow: quality === 'high' });
  group.add(massMesh);
  const towerFacade = track(createFacadeMaterial({ tileU: 0.024, tileV: 0.1, emissiveIntensity: 0.85, roughness: 0.38, metalness: 0.45 }));
  const towerMesh = boxInstances(towers.instances, towers.count, towerFacade, { castShadow: true });
  group.add(towerMesh);

  // --- bridges & elevated metro ---
  const deckMat = track(new THREE.MeshStandardMaterial({ color: '#9b9a93', roughness: 0.8 }));
  const metroMat = track(new THREE.MeshStandardMaterial({ color: '#8b5cf6', roughness: 0.45, emissive: new THREE.Color('#4c1d95'), emissiveIntensity: 0.6 }));
  const pierMat = track(new THREE.MeshStandardMaterial({ color: '#c0bdb2', roughness: 0.75 }));
  if (bridges.segmentCount) group.add(segmentInstances(bridges.segments, bridges.segmentCount, deckMat));
  if (bridges.pierCount) group.add(pierInstances(bridges.piers, bridges.pierCount, pierMat));
  if (metro.segmentCount) group.add(segmentInstances(metro.segments, metro.segmentCount, metroMat));
  if (metro.pierCount) group.add(pierInstances(metro.piers, metro.pierCount, pierMat));

  // Metro trains ride the real viaduct polylines.
  const trains = [];
  const trainMat = track(new THREE.MeshStandardMaterial({ color: '#e5e7eb', emissive: new THREE.Color('#a78bfa'), emissiveIntensity: 0.5, roughness: 0.35 }));
  for (const line of metro.lines.slice(0, 6)) {
    const cum = [0];
    for (let i = 1; i < line.pts.length; i++) cum.push(cum[i - 1] + Math.hypot(line.pts[i][0] - line.pts[i - 1][0], line.pts[i][1] - line.pts[i - 1][1]));
    const length = cum[cum.length - 1];
    if (length < 0.6) continue;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.018, 0.022), trainMat);
    mesh.castShadow = deviceProfile ? Boolean(deviceProfile.castVehicleShadows) : true;
    group.add(mesh);
    trains.push({ mesh, line, cum, length, speed: 0.22 + trains.length * 0.03, offset: trains.length * 0.37 });
  }

  // --- trees ---
  if (trees.count) group.add(treeInstances(trees.instances, trees.count));

  // --- landmarks ---
  const landmarks = buildLandmarkModels({ landmarks: LANDMARKS, worldOf, heightAt: field.heightAt, headingAt: prepared.headingAt });
  group.add(landmarks.group);

  const labels = [
    ...ZONES.filter(z => z.id !== 'frontier').map(z => ({ id: `zone-${z.id}`, name: z.label, tier: 1, lon: z.lon, lat: z.lat, kind: 'zone' })),
    ...LANDMARKS.filter(l => l.model !== 'bridge' || l.tier !== 3).map(l => ({ id: l.id, name: l.name, tier: l.tier, lon: l.lon, lat: l.lat, kind: 'landmark', blurb: l.blurb }))
  ].map(l => {
    const w = worldOf(l);
    const raise = l.tier === 'far' ? 0.5 : 0.28;
    return { ...l, x: w.x, z: w.z, y: field.heightAt(w.x, w.z) + raise };
  });

  const v = new THREE.Vector3(), tmp = new THREE.Vector3();

  // --- people: crowd, named characters, Toffee, People mode + Talk panel (needs the camera and canvas) ---
  let people = null, peopleUi = null, disposed = false;
  const peopleButton = typeof document !== 'undefined' ? document.getElementById('btn-people') : null;
  if (camera && dom) {
    people = createPeople({
      vectors: prepared.vectors, field, camera, dom, quality, catUrl: new URL('../../sev1/assets/models/cat_calico.glb', import.meta.url).href,
      onSelect: w => { peopleUi?.handleSelect(w); focusCamera?.(w); },
      onMode: on => streetLevel?.(on)
    });
    group.add(people.group);
    peopleButton?.removeAttribute('hidden');
    import('./people-ui.js').then(m => { if (!disposed) peopleUi = m.attachPeopleUi({ people }); }).catch(err => console.warn('Pune people UI unavailable', err));
  }

  let lastT = null;
  function animate(t, focus, camDist) {
    const dt = lastT == null ? 0.016 : Math.min(0.1, Math.max(0, t - lastT));
    lastT = t;
    people?.update(dt, t, focus || { x: 0, z: 0 }, camDist);
    const trainScale = computeZoomScale('pune', 'train', camDist ?? 12);
    for (const tr of trains) {
      const span = tr.length * 2;
      let s = ((t * tr.speed + tr.offset * tr.length) % span + span) % span;
      if (s > tr.length) s = span - s;
      let i = 1;
      while (i < tr.cum.length - 1 && tr.cum[i] < s) i++;
      const [ax, az] = tr.line.pts[i - 1], [bx, bz] = tr.line.pts[i];
      const f = (s - tr.cum[i - 1]) / ((tr.cum[i] - tr.cum[i - 1]) || 1);
      v.set(ax + (bx - ax) * f, tr.line.y0 + (tr.line.y1 - tr.line.y0) * (s / tr.length) + 0.008 + 0.009 * trainScale, az + (bz - az) * f);
      tr.mesh.position.copy(v);
      tr.mesh.scale.setScalar(trainScale);
      tmp.set(bx - ax, 0, bz - az);
      tr.mesh.rotation.y = Math.atan2(-tmp.z, tmp.x);
    }
  }

  return {
    heightAt: field.heightAt,
    labels,
    landmarks: landmarks.placed,
    animate,
    get people() { return people; },
    // A getter so late-loading parts (Toffee's GLB) show up in getPuneInfo() instead of a build-time snapshot.
    get stats() { return { buildings: buildings.count, towers: towers.count, bridges: bridges.segmentCount, trees: trees.count, trains: trains.length, regionTriangles: region.indices.length / 3, ...(people ? { people: people.stats() } : {}) }; },
    dispose() {
      disposed = true;
      peopleUi?.dispose(); peopleUi = null;
      people?.dispose(); people = null;
      peopleButton?.setAttribute('hidden', '');
      for (const d of disposables) d.dispose?.(); groupTextures(group);
    }
  };
}

function groupTextures(group) {
  group.traverse(o => { const m = o.material; if (m) for (const mm of Array.isArray(m) ? m : [m]) { mm.map?.dispose?.(); mm.emissiveMap?.dispose?.(); } });
}
