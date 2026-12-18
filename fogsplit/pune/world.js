// Pune world: turns the plain-data package from prepare.js into THREE objects. Everything here is added to the shared mapGroup
// so fogsplit/world.js can dispose it when the player switches maps.
import * as THREE from 'three';
import { WORLD_SPAN, FRONTIER_IMAGE_BBOX, worldToLonLat, lonLatToWorld } from './geo.js';
import { LANDMARKS, ZONES, worldOf } from './landmarks.js';
import { buildLandmarkModels } from './models.js';
import { createRenderedTerrainSampler } from './region.js';
import { planContrastConnectors, planGatewayFlyover, syncWaterAtmosphereUniforms } from './connectors.js';
import { INSTANCE_STRIDE } from './buildings.js';
import { SEGMENT_STRIDE } from './structures.js';
import { TREE_STRIDE } from './vegetation.js';
import { createPeople } from './people.js';
import { createSurfaceDetailController } from '../surface-detail.js';
import { computeZoomScale } from '../scale-lod.js';

function facadeTextures(kind = 'modern') {
  // Seamless 4 floors x 8 bays architectural facade (full height; roofs are shaded in fragment shader with parapet AO).
  const size = 256, cols = 8, rows = 4;
  const diff = document.createElement('canvas'), emis = document.createElement('canvas');
  diff.width = diff.height = emis.width = emis.height = size;
  const d = diff.getContext('2d'), e = emis.getContext('2d');
  e.fillStyle = '#000'; e.fillRect(0, 0, size, size);
  let s = kind === 'oldCity' ? 17321 : kind === 'tower' ? 41109 : 90210;
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  const cw = size / cols, rh = size / rows;

  if (kind === 'oldCity') {
    d.fillStyle = '#b89b7e'; d.fillRect(0, 0, size, size);
    const walls = ['#b89b7e', '#c8b498', '#ae9074', '#c0a689'];
    const glass = ['#1e2f3d', '#182733', '#243848', '#1b2b38'];
    for (let r = 0; r < rows; r++) {
      d.fillStyle = walls[r % walls.length];
      d.fillRect(0, r * rh, size, rh);
      // Warm horizontal cornice + recessed veranda shadow
      d.fillStyle = '#6c5644'; d.fillRect(0, r * rh + rh * 0.86, size, rh * 0.1);
      d.fillStyle = '#d4bf9f'; d.fillRect(0, r * rh + rh * 0.8, size, rh * 0.06);
      for (let c = 0; c < cols; c++) {
        const x = c * cw + cw * 0.14, y = r * rh + rh * 0.18, w = cw * 0.72, h = rh * 0.56;
        d.fillStyle = '#5a4332'; d.fillRect(x - 2, y - 2, w + 4, h + 4); // timber/stone frame
        d.fillStyle = glass[Math.floor(rnd() * glass.length)];
        d.fillRect(x, y, w, h);
        d.fillStyle = 'rgba(255, 224, 180, 0.12)'; d.fillRect(x, y, w, h * 0.22);
        if (rnd() < 0.24) {
          d.fillStyle = '#ffcf78'; d.fillRect(x, y, w, h);
          e.fillStyle = rnd() < 0.82 ? '#ffc462' : '#ffe1a4'; e.fillRect(x, y, w, h);
        }
      }
    }
  } else if (kind === 'tower') {
    d.fillStyle = '#14273b'; d.fillRect(0, 0, size, size);
    const glass = ['#162c42', '#1d3a54', '#132638', '#1f415e'];
    for (let r = 0; r < rows; r++) {
      const floorLit = rnd() < 0.3;
      const coolFloor = rnd() < 0.32;
      for (let c = 0; c < cols; c++) {
        const x = c * cw + cw * 0.05, y = r * rh + rh * 0.12, w = cw * 0.9, h = rh * 0.7;
        d.fillStyle = glass[Math.floor(rnd() * glass.length)];
        d.fillRect(x, y, w, h);
        // Subtle dusk sky reflection gradient on curtain-wall glass
        d.fillStyle = 'rgba(145, 205, 245, 0.18)'; d.fillRect(x, y, w, h * 0.26);
        d.fillStyle = 'rgba(10, 20, 34, 0.38)'; d.fillRect(x + w * 0.48, y, 1.5, h);
        if ((floorLit && rnd() < 0.72) || rnd() < 0.14) {
          d.fillStyle = coolFloor ? '#b8e8ff' : '#ffd280'; d.fillRect(x, y + h * 0.14, w, h * 0.78);
          e.fillStyle = coolFloor ? '#78d5ff' : '#ffc668'; e.fillRect(x, y + h * 0.14, w, h * 0.78);
        }
      }
      // Crisp metallic spandrel band between office floors
      d.fillStyle = '#334d66'; d.fillRect(0, r * rh + rh * 0.84, size, rh * 0.14);
      d.fillStyle = '#0c1926'; d.fillRect(0, r * rh + rh * 0.96, size, rh * 0.04);
    }
  } else {
    d.fillStyle = '#8f9aa6'; d.fillRect(0, 0, size, size);
    const glass = ['#1b344b', '#162b40', '#234059', '#193045'];
    for (let r = 0; r < rows; r++) {
      d.fillStyle = r % 2 === 0 ? '#8f9aa6' : '#85909d';
      d.fillRect(0, r * rh, size, rh);
      for (let c = 0; c < cols; c++) {
        const x = c * cw + cw * 0.08, y = r * rh + rh * 0.15, w = cw * 0.84, h = rh * 0.58;
        d.fillStyle = glass[Math.floor(rnd() * glass.length)];
        d.fillRect(x, y, w, h);
        d.fillStyle = 'rgba(155, 204, 240, 0.16)'; d.fillRect(x, y, w, h * 0.22);
        if (rnd() < 0.22) {
          const cool = rnd() < 0.15;
          d.fillStyle = cool ? '#bfe6ff' : '#ffd790'; d.fillRect(x, y, w, h);
          e.fillStyle = cool ? '#94d2ff' : '#ffc76c'; e.fillRect(x, y, w, h);
        }
      }
      // Crisp concrete balcony slab + shadow line
      d.fillStyle = '#5c6673'; d.fillRect(0, r * rh + rh * 0.84, size, rh * 0.12);
      d.fillStyle = '#a4aeb8'; d.fillRect(0, r * rh + rh * 0.77, size, rh * 0.07);
    }
  }

  const map = new THREE.CanvasTexture(diff), emissive = new THREE.CanvasTexture(emis);
  for (const t of [map, emissive]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; t.colorSpace = THREE.SRGBColorSpace; }
  return { map, emissive };
}

// Box facade material: seamless object-space window grid, vertical base AO grounding, and crisp parapet roof band on top faces.
function createFacadeMaterial({ kind, tileU, tileV, roofColor, emissiveIntensity, roughness = 0.7, metalness = 0.08 }) {
  const { map, emissive } = facadeTextures(kind);
  const mat = new THREE.MeshStandardMaterial({ map, emissiveMap: emissive, emissive: new THREE.Color('#ffffff'), emissiveIntensity, roughness, metalness });
  mat.onBeforeCompile = shader => {
    shader.uniforms.uTile = { value: new THREE.Vector2(1 / tileU, 1 / tileV) };
    shader.uniforms.uRoofColor = { value: new THREE.Color(roofColor) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec2 uTile;\nvarying float vIsRoof;\nvarying float vSideAO;\nvarying vec2 vRoofUv;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>
  vec3 fan = abs(normal);
  vIsRoof = fan.y > 0.5 ? 1.0 : 0.0;
  vRoofUv = uv;
  vSideAO = fan.y > 0.5 ? 1.0 : mix(0.68, 1.0, smoothstep(0.0, 0.35, uv.y));
#ifdef USE_MAP
  #ifdef USE_INSTANCING
    vec3 fsc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
  #else
    vec3 fsc = vec3(1.0);
  #endif
  vec2 fuv = fan.x > 0.5 ? vec2(uv.x * fsc.z, uv.y * fsc.y) : (fan.z > 0.5 ? vec2(uv.x * fsc.x, uv.y * fsc.y) : uv);
  if (fan.y <= 0.5) fuv *= uTile;
  vMapUv = fuv;
  #ifdef USE_EMISSIVEMAP
    vEmissiveMapUv = fuv;
  #endif
#endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uRoofColor;\nvarying float vIsRoof;\nvarying float vSideAO;\nvarying vec2 vRoofUv;')
      .replace('#include <map_fragment>', `#include <map_fragment>
  if (vIsRoof > 0.5) {
    float rEdge = min(min(vRoofUv.x, 1.0 - vRoofUv.x), min(vRoofUv.y, 1.0 - vRoofUv.y));
    float parapet = mix(0.76, 1.0, smoothstep(0.0, 0.14, rEdge));
    diffuseColor.rgb = uRoofColor * parapet;
  } else {
    diffuseColor.rgb *= vSideAO;
  }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  if (vIsRoof > 0.5) {
    totalEmissiveRadiance = vec3(0.0);
  } else {
    totalEmissiveRadiance *= mix(0.78, 1.0, vSideAO);
  }`);
  };
  mat.customProgramCacheKey = () => `pune-facade-v2-${kind}-${tileU}-${tileV}`;
  return mat;
}

// Rich twilight Pune architectural palettes (no blinding white static).
const PALETTE = {
  oldCity: ['#d6bfa3', '#cca989', '#cfa984', '#c0a992', '#c8b8a2', '#d2b290', '#bba087'],
  modern: ['#b8c0c8', '#c6beb3', '#aab7c4', '#c0b9ae', '#aeb9be', '#c7bbac'],
  tower: ['#8cb8d4', '#7ba7c8', '#98c2dc', '#729ec2', '#a6cadc']
};
function tintFromList(list, k, out) {
  return out.set(list[Math.floor((Math.sin(k * 12.9898) * 43758.5453 % 1 + 1) % 1 * list.length)]);
}

function boxInstances(data, count, material, paletteList, { castShadow = false } = {}) {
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
    mesh.setColorAt(i, tintFromList(paletteList, i + data[o] * 31.7, c));
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  return mesh;
}

function partitionBuildings(data, count, oldCenter) {
  const oldArr = [], modArr = [];
  for (let i = 0; i < count; i++) {
    const o = i * INSTANCE_STRIDE;
    const x = data[o], z = data[o + 2], tint = data[o + 7];
    const dOld = Math.hypot(x - oldCenter.x, z - oldCenter.z);
    const dst = (tint < 0.26 || (dOld < 2.1 && tint < 0.44)) ? oldArr : modArr;
    for (let k = 0; k < INSTANCE_STRIDE; k++) dst.push(data[o + k]);
  }
  return {
    oldData: Float32Array.from(oldArr), oldCount: oldArr.length / INSTANCE_STRIDE,
    modData: Float32Array.from(modArr), modCount: modArr.length / INSTANCE_STRIDE
  };
}

function segmentInstances(data, count, material, { scaleW = 1, scaleH = 1, yOffset = 0, castShadow = true } = {}) {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, Math.max(1, count));
  mesh.count = count;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < count; i++) {
    const o = i * SEGMENT_STRIDE;
    q.setFromAxisAngle(up, data[o + 6]);
    p.set(data[o], data[o + 1] + yOffset, data[o + 2]);
    s.set(data[o + 3], data[o + 4] * scaleH, data[o + 5] * scaleW);
    m.compose(p, q, s);
    mesh.setMatrixAt(i, m);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.castShadow = castShadow; mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  return mesh;
}

function pierInstances(data, count, material) {
  const mesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.88, 1.15, 1, 8), material, Math.max(1, count));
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

// Realistic 2-draw-call instanced trees via the shared base detail module: tapered dark-bark trunks + zoom-adaptive
// multi-lobe leafy canopies in Deccan monsoon greens & ~10% Gulmohar blooms.
function treeInstances(data, count, detail, quality) {
  return detail.createFoliageInstancedGroup({
    data,
    count,
    stride: TREE_STRIDE,
    greens: ['#234d28', '#2d5e31', '#3a6e38', '#28542e', '#476e34'],
    blossoms: ['#c94a2b', '#d95d32', '#bf4326'],
    blossomThreshold: 0.9,
    barks: ['#3d2c20', '#4a3526', '#35271d'],
    quality
  });
}

function createRadialGlowTexture(innerRgba, midRgba, outerRgba, size = 128) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const rad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size * 0.46);
  rad.addColorStop(0, innerRgba);
  rad.addColorStop(0.42, midRgba);
  rad.addColorStop(0.78, outerRgba);
  rad.addColorStop(1, outerRgba);
  g.fillStyle = rad;
  g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Distance-independent world-space PBR enhancement for the Sahyadri frontier mountains:
// - Horizontal Deccan Traps volcanic basalt cliff stratification & fractured micro-crag relief on steep slopes
//   (eliminating stretched blurry satellite textures on cliff walls).
// - Multi-scale monsoon forest canopy micro-shading & slope relief across all viewing distances.
// - Height-based Deccan twilight valley haze + warm sunset raking rim-light along western Sahyadri crests.
function enhanceSahyadriFrontierMaterial(mat) {
  const prevCompile = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey;
  mat.onBeforeCompile = (shader, renderer) => {
    prevCompile?.(shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec4 aConnectorTint;
varying vec3 vSahyadriPos;
varying vec3 vSahyadriNorm;
varying vec4 vConnectorTint;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  vSahyadriPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
  vSahyadriNorm = normalize(mat3(modelMatrix) * objectNormal);
  vConnectorTint = aConnectorTint;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vSahyadriPos;
varying vec3 vSahyadriNorm;
varying vec4 vConnectorTint;

float sahHash(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}
float sahNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(sahHash(i), sahHash(i + vec2(1.0, 0.0)), u.x),
    mix(sahHash(i + vec2(0.0, 1.0)), sahHash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
float sahFbm(vec2 p) {
  float v = 0.0, a = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += a * sahNoise(p);
    p = rot * p * 2.06;
    a *= 0.5;
  }
  return v;
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  {
    if (vConnectorTint.a > 0.001) {
      vec3 connLin = pow(max(vConnectorTint.rgb, vec3(0.0)), vec3(2.2));
      diffuseColor.rgb = mix(diffuseColor.rgb, connLin, clamp(vConnectorTint.a, 0.0, 0.42));
    }
    vec3 wn = normalize(vSahyadriNorm);
    float slope = 1.0 - clamp(wn.y, 0.0, 1.0);
    vec2 wxz = vSahyadriPos.xz;

    // 1) Multi-scale organic canopy & ridge micro-relief (active at EVERY camera distance, linear space)
    float canopyMacro = sahFbm(wxz * 2.6);
    float canopyMicro = sahFbm(wxz * 13.5);
    float microGrain = sahNoise(wxz * 46.0);
    float vegMask = smoothstep(-0.01, 0.06, diffuseColor.g - diffuseColor.r * 0.92) * (1.0 - smoothstep(0.36, 0.66, slope));
    float canopyShade = mix(0.76, 1.22, canopyMicro * 0.7 + microGrain * 0.3);
    diffuseColor.rgb *= mix(1.0, canopyShade, 0.42 + vegMask * 0.44);
    // Richer deep Western Ghats monsoon emerald depth in forested hollows (linear color values)
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.018, 0.056, 0.022), vegMask * (1.0 - canopyMacro) * 0.38);

    // 2) Deccan Traps volcanic basalt cliff stratification strictly on sheer slopes (true linear space dark basalt + wet moss ledges)
    float cliffMask = smoothstep(0.34, 0.66, slope);
    if (cliffMask > 0.005) {
      float strataWarp = sahFbm(wxz * 3.2) * 0.46;
      float strataBand = 0.5 + 0.5 * sin((vSahyadriPos.y + strataWarp) * 32.0);
      float strataFine = 0.5 + 0.5 * sin((vSahyadriPos.y * 2.4 - strataWarp) * 64.0);
      float crag = sahFbm(wxz * 15.0 + vec2(vSahyadriPos.y * 8.5, -vSahyadriPos.y * 6.5));
      // Authentic dark weathered Deccan basalt (linear space: ~0.03..0.11, never chalky white)
      vec3 basaltDark = vec3(0.026, 0.024, 0.022);
      vec3 basaltWarm = vec3(0.088, 0.072, 0.054);
      vec3 mossLedge = vec3(0.022, 0.064, 0.024);
      vec3 rockCol = mix(basaltDark, basaltWarm, strataBand * 0.56 + crag * 0.44);
      rockCol *= 0.78 + 0.40 * strataFine;
      // Monsoon fern/moss clinging to horizontal volcanic trap ledges
      rockCol = mix(rockCol, mossLedge, smoothstep(0.56, 0.88, strataBand) * smoothstep(0.28, 0.72, canopyMacro) * 0.62);
      // Preserve warm organic Sentinel-2 color harmony while replacing blurry stretched cliff pixels
      diffuseColor.rgb = mix(diffuseColor.rgb, rockCol, cliffMask * 0.72);
    }

    // 3) Subtle golden-hour raking rim-light on elevated western Sahyadri ridges + cool linear valley aerial haze
    float sunFace = max(dot(wn, normalize(vec3(-0.62, 0.34, -0.71))), 0.0);
    float ridgeLift = smoothstep(0.75, 2.5, vSahyadriPos.y);
    diffuseColor.rgb += vec3(0.085, 0.046, 0.018) * sunFace * ridgeLift * 0.34;
    float camD = length(cameraPosition - vSahyadriPos);
    float valleyHaze = (1.0 - smoothstep(0.25, 1.45, vSahyadriPos.y)) * smoothstep(6.0, 32.0, camD) * 0.24;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045, 0.072, 0.115), valleyHaze);
  }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  {
    vec2 wxzN = vSahyadriPos.xz;
    float nEps = 0.055;
    float hC = sahFbm(wxzN * 14.0 + vec2(vSahyadriPos.y * 5.0, 0.0));
    float hX = sahFbm((wxzN + vec2(nEps, 0.0)) * 14.0 + vec2(vSahyadriPos.y * 5.0, 0.0));
    float hZ = sahFbm((wxzN + vec2(0.0, nEps)) * 14.0 + vec2(vSahyadriPos.y * 5.0, 0.0));
    float sSlopeN = 1.0 - clamp(normalize(vSahyadriNorm).y, 0.0, 1.0);
    float bumpAmt = mix(0.22, 0.58, smoothstep(0.22, 0.62, sSlopeN));
    vec3 wPerturb = vec3((hC - hX) * bumpAmt, 0.0, (hC - hZ) * bumpAmt);
    normal = normalize(normal + (viewMatrix * vec4(wPerturb, 0.0)).xyz);
  }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  {
    float sSlope = 1.0 - clamp(normalize(vSahyadriNorm).y, 0.0, 1.0);
    roughnessFactor = mix(roughnessFactor, 0.95, smoothstep(0.25, 0.6, sSlope) * 0.6);
  }`);
  };
  mat.customProgramCacheKey = () => `${prevKey ? prevKey() : 'frontier'}-sahyadri-pbr-v2`;
  return mat;
}

// ~120 warm golden sodium streetlamps across Pune's signature landmark corridors (3 instanced draw calls).
function addStreetlamps(group, field, track) {
  const byId = id => {
    const l = LANDMARKS.find(item => item.id === id);
    return l ? worldOf(l) : null;
  };
  const pts = [];
  const pushIfDry = (x, z) => {
    if (Math.abs(x) > WORLD_SPAN * 0.49 || Math.abs(z) > WORLD_SPAN * 0.49) return;
    if (field.wetness(x, z) > 0.35) return;
    pts.push([x, field.heightAt(x, z), z]);
  };
  const pushRing = (c, r, n, phase = 0) => {
    if (!c) return;
    for (let i = 0; i < n; i++) {
      const a = phase + (i / n) * Math.PI * 2;
      pushIfDry(c.x + Math.cos(a) * r, c.z + Math.sin(a) * r);
    }
  };
  const pushBoulevard = (c, dx, dz, len, count, sep) => {
    if (!c) return;
    const nx = -dz, nz = dx;
    for (let i = 0; i < count; i++) {
      const t = (i / Math.max(1, count - 1) - 0.5) * len;
      for (const side of [-1, 1]) pushIfDry(c.x + dx * t + nx * side * sep, c.z + dz * t + nz * side * sep);
    }
  };

  const wada = byId('shaniwar-wada');
  pushRing(wada, 0.21, 16, 0.2);
  pushBoulevard(wada ? { x: wada.x, z: wada.z - 0.28 } : null, 0, -1, 0.38, 6, 0.045);

  const highSt = byId('balewadi-high-street');
  pushBoulevard(highSt, 1, 0, 0.46, 12, 0.032);

  const mall = byId('west-end-mall');
  pushRing(mall, 0.21, 14, 0.35);
  pushBoulevard(mall ? { x: mall.x + 0.14, z: mall.z + 0.14 } : null, 0.85, 0.52, 0.32, 5, 0.038);

  const campus = byId('commerzone-yerawada');
  pushRing(campus, 0.19, 12, 0.1);
  pushBoulevard(campus ? { x: campus.x, z: campus.z + 0.16 } : null, 1, 0, 0.26, 4, 0.034);

  const sangam = byId('sangam-bridge');
  pushBoulevard(sangam, 0.92, -0.39, 0.34, 6, 0.036);
  const shivaji = byId('shivaji-bridge');
  pushBoulevard(shivaji, 0.15, -0.99, 0.28, 6, 0.034);

  if (!pts.length) return;
  const poleH = 0.042;
  const poleGeo = track(new THREE.CylinderGeometry(0.0011, 0.0017, poleH, 6));
  const poleMat = track(new THREE.MeshStandardMaterial({ color: '#272c34', roughness: 0.55, metalness: 0.65 }));
  const bulbGeo = track(new THREE.SphereGeometry(0.0042, 7, 6));
  const bulbMat = track(new THREE.MeshBasicMaterial({ color: '#ffe29e', toneMapped: false }));
  const glowTex = track(createRadialGlowTexture('rgba(255,214,128,0.82)', 'rgba(255,180,82,0.32)', 'rgba(255,160,60,0)'));
  const glowGeo = track(new THREE.PlaneGeometry(0.064, 0.064));
  glowGeo.rotateX(-Math.PI / 2);
  const glowMat = track(new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false }));

  const poles = new THREE.InstancedMesh(poleGeo, poleMat, pts.length);
  const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, pts.length);
  const glows = new THREE.InstancedMesh(glowGeo, glowMat, pts.length);
  const d = new THREE.Object3D();
  for (let i = 0; i < pts.length; i++) {
    const [x, y, z] = pts[i];
    d.position.set(x, y + poleH * 0.5, z);
    d.updateMatrix();
    poles.setMatrixAt(i, d.matrix);
    d.position.set(x, y + poleH + 0.002, z);
    d.updateMatrix();
    bulbs.setMatrixAt(i, d.matrix);
    d.position.set(x, y + 0.0025, z);
    d.updateMatrix();
    glows.setMatrixAt(i, d.matrix);
  }
  poles.instanceMatrix.needsUpdate = bulbs.instanceMatrix.needsUpdate = glows.instanceMatrix.needsUpdate = true;
  poles.computeBoundingSphere(); bulbs.computeBoundingSphere(); glows.computeBoundingSphere();
  group.add(poles, bulbs, glows);
}

// Cozy Pune street cafés & chai tapri corner stalls with striped awnings and warm counter glow.
function addStreetCafes(group, field, track) {
  const byId = id => {
    const l = LANDMARKS.find(item => item.id === id);
    return l ? worldOf(l) : null;
  };
  const makeAwningTex = (c1, c2) => {
    const c = document.createElement('canvas');
    c.width = 64; c.height = 64;
    const g = c.getContext('2d');
    for (let i = 0; i < 8; i++) {
      g.fillStyle = i % 2 === 0 ? c1 : c2;
      g.fillRect(i * 8, 0, 8, 64);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return track(t);
  };

  const awningMats = [
    track(new THREE.MeshStandardMaterial({ map: makeAwningTex('#c94a2b', '#f2e6d0'), roughness: 0.8 })),
    track(new THREE.MeshStandardMaterial({ map: makeAwningTex('#2b6b58', '#f2e6d0'), roughness: 0.8 })),
    track(new THREE.MeshStandardMaterial({ map: makeAwningTex('#d9822b', '#f5ead6'), roughness: 0.8 }))
  ];
  const kioskGeo = track(new THREE.BoxGeometry(0.022, 0.016, 0.014));
  const counterGlowGeo = track(new THREE.BoxGeometry(0.018, 0.006, 0.002));
  const awningGeo = track(new THREE.BoxGeometry(0.026, 0.0024, 0.018));
  const tableGeo = track(new THREE.CylinderGeometry(0.0042, 0.0022, 0.0065, 8));
  const kioskMat = track(new THREE.MeshStandardMaterial({ color: '#3b332d', roughness: 0.84 }));
  const counterGlowMat = track(new THREE.MeshStandardMaterial({ color: '#ffd98a', emissive: new THREE.Color('#ffba52'), emissiveIntensity: 1.0 }));
  const tableMat = track(new THREE.MeshStandardMaterial({ color: '#cfa97e', roughness: 0.7 }));

  const spots = [];
  const highSt = byId('balewadi-high-street');
  if (highSt) {
    spots.push([highSt.x - 0.14, highSt.z - 0.024, 0], [highSt.x - 0.04, highSt.z + 0.024, Math.PI],
      [highSt.x + 0.06, highSt.z - 0.024, 0], [highSt.x + 0.15, highSt.z + 0.024, Math.PI]);
  }
  const wada = byId('shaniwar-wada');
  if (wada) {
    spots.push([wada.x - 0.16, wada.z - 0.19, 0.2], [wada.x + 0.16, wada.z - 0.19, -0.2],
      [wada.x - 0.20, wada.z + 0.12, Math.PI / 2], [wada.x + 0.20, wada.z + 0.12, -Math.PI / 2]);
  }
  const mall = byId('west-end-mall');
  if (mall) {
    spots.push([mall.x - 0.14, mall.z + 0.13, Math.PI], [mall.x + 0.14, mall.z + 0.13, Math.PI],
      [mall.x + 0.16, mall.z - 0.12, 0], [mall.x - 0.16, mall.z - 0.12, 0]);
  }

  const root = new THREE.Group();
  for (let i = 0; i < spots.length; i++) {
    const [x, z, rot] = spots[i];
    if (field.wetness(x, z) > 0.2) continue;
    const y = field.heightAt(x, z);
    const stall = new THREE.Group();
    const body = new THREE.Mesh(kioskGeo, kioskMat);
    body.position.y = 0.008;
    const glow = new THREE.Mesh(counterGlowGeo, counterGlowMat);
    glow.position.set(0, 0.01, 0.0072);
    const awning = new THREE.Mesh(awningGeo, awningMats[i % awningMats.length]);
    awning.position.set(0, 0.0175, 0.004);
    awning.rotation.x = 0.28;
    const t1 = new THREE.Mesh(tableGeo, tableMat); t1.position.set(-0.007, 0.0032, 0.016);
    const t2 = new THREE.Mesh(tableGeo, tableMat); t2.position.set(0.007, 0.0032, 0.016);
    stall.add(body, glow, awning, t1, t2);
    stall.position.set(x, y, z);
    stall.rotation.y = rot;
    root.add(stall);
  }
  group.add(root);
}

// Realistic 3-car silver-white Pune Metro consist with metallic violet livery stripe, warm windows, and headlights.
function createMetroTrain(shared, castShadow = true) {
  const g = new THREE.Group();
  for (const offset of [-0.036, 0, 0.036]) {
    const car = new THREE.Mesh(shared.carGeo, shared.bodyMat);
    car.position.set(offset, 0, 0);
    car.castShadow = castShadow;
    const stripe = new THREE.Mesh(shared.stripeGeo, shared.stripeMat);
    stripe.position.set(offset, -0.0042, 0);
    const win = new THREE.Mesh(shared.winGeo, shared.winMat);
    win.position.set(offset, 0.0018, 0);
    g.add(car, stripe, win);
  }
  for (const gapX of [-0.018, 0.018]) {
    const coupler = new THREE.Mesh(shared.couplerGeo, shared.couplerMat);
    coupler.position.set(gapX, -0.0005, 0);
    g.add(coupler);
  }
  const headL = new THREE.Mesh(shared.lightGeo, shared.headMat);
  headL.position.set(0.0525, -0.002, -0.0055);
  const headR = new THREE.Mesh(shared.lightGeo, shared.headMat);
  headR.position.set(0.0525, -0.002, 0.0055);
  const tailL = new THREE.Mesh(shared.lightGeo, shared.tailMat);
  tailL.position.set(-0.0525, -0.002, -0.0055);
  const tailR = new THREE.Mesh(shared.lightGeo, shared.tailMat);
  tailR.position.set(-0.0525, -0.002, 0.0055);
  g.add(headL, headR, tailL, tailR);
  return g;
}

// Soft low-opacity drifting mist clouds high over the Sahyadri Western Ghats escarpment.
function addSahyadriMist(group, field, track) {
  const mistTex = track(createRadialGlowTexture('rgba(238,230,224,0.68)', 'rgba(222,218,224,0.28)', 'rgba(215,215,225,0)', 256));
  const geo = track(new THREE.PlaneGeometry(1, 1));
  geo.rotateX(-Math.PI / 2);
  const anchors = [
    { lon: 73.53, lat: 18.92, sx: 8.5, sz: 4.8, lift: 0.72, op: 0.11, drift: 0.14 },
    { lon: 73.50, lat: 18.70, sx: 7.4, sz: 4.2, lift: 0.62, op: 0.10, drift: 0.11 },
    { lon: 73.58, lat: 19.08, sx: 9.0, sz: 5.0, lift: 0.85, op: 0.11, drift: 0.16 },
    { lon: 73.68, lat: 18.39, sx: 6.4, sz: 3.6, lift: 0.56, op: 0.10, drift: 0.09 }
  ];
  const clouds = [];
  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i];
    const w = lonLatToWorld(a.lon, a.lat);
    const mat = track(new THREE.MeshBasicMaterial({ map: mistTex, transparent: true, opacity: a.op, depthWrite: false, side: THREE.DoubleSide }));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.scale.set(a.sx, 1, a.sz);
    mesh.position.set(w.x, field.heightAt(w.x, w.z) + a.lift, w.z);
    group.add(mesh);
    clouds.push({ mesh, baseX: w.x, baseZ: w.z, drift: a.drift, phase: i * 1.7 });
  }
  return clouds;
}

// Contrast Connectors (#29): subtle Ghat Gateway basalt threshold arches, warm urban-edge twilight marker lamps,
// misty monsoon-green Sahyadri forest groves, and gradient corridor sightlines marking where Pune meets the Ghats.
function buildContrastConnectors(group, field, track, detail, quality) {
  const plans = planContrastConnectors(field);
  const root = new THREE.Group();
  root.name = 'pune-contrast-connectors';

  const basaltMat = track(new THREE.MeshStandardMaterial({ color: '#4f4a45', roughness: 0.88, metalness: 0.06 }));
  const sandstoneMat = track(new THREE.MeshStandardMaterial({ color: '#bfa17d', roughness: 0.78, metalness: 0.06 }));
  const urbanLampMat = track(new THREE.MeshBasicMaterial({ color: '#ffcf78', toneMapped: false }));
  const ghatCrystalMat = track(new THREE.MeshBasicMaterial({ color: '#56f5cc', toneMapped: false }));
  const urbanHaloTex = track(createRadialGlowTexture('rgba(255,194,96,0.72)', 'rgba(255,168,72,0.26)', 'rgba(255,150,60,0)'));
  const ghatHaloTex = track(createRadialGlowTexture('rgba(86,245,204,0.68)', 'rgba(34,210,168,0.24)', 'rgba(20,180,145,0)'));
  const mistTex = track(createRadialGlowTexture('rgba(220,236,232,0.58)', 'rgba(196,222,216,0.22)', 'rgba(190,215,210,0)', 256));

  const urbanHaloMat = track(new THREE.MeshBasicMaterial({ map: urbanHaloTex, transparent: true, opacity: 0.44, blending: THREE.AdditiveBlending, depthWrite: false }));
  const ghatHaloMat = track(new THREE.MeshBasicMaterial({ map: ghatHaloTex, transparent: true, opacity: 0.48, blending: THREE.AdditiveBlending, depthWrite: false }));

  const plinthGeo = track(new THREE.BoxGeometry(0.088, 0.045, 0.088));
  const pillarGeo = track(new THREE.BoxGeometry(0.056, 0.21, 0.056));
  const corbelGeo = track(new THREE.BoxGeometry(0.068, 0.024, 0.092));
  const lintelGeo = track(new THREE.BoxGeometry(0.062, 0.036, 0.40));
  const corniceGeo = track(new THREE.BoxGeometry(0.082, 0.016, 0.45));
  const domeGeo = track(new THREE.SphereGeometry(0.026, 10, 7, 0, Math.PI * 2, 0, Math.PI / 2));
  const finialGeo = track(new THREE.CylinderGeometry(0.0018, 0.005, 0.022, 6));
  const brassMat = track(new THREE.MeshStandardMaterial({ color: '#cfa146', roughness: 0.34, metalness: 0.78 }));
  const urbanOrbGeo = track(new THREE.SphereGeometry(0.014, 8, 6));
  const ghatStarGeo = track(new THREE.OctahedronGeometry(0.028, 0));
  const haloPlaneGeo = track(new THREE.PlaneGeometry(0.42, 0.42));
  haloPlaneGeo.rotateX(-Math.PI / 2);
  const mistGeo = track(new THREE.PlaneGeometry(1, 1));
  mistGeo.rotateX(-Math.PI / 2);

  const pulseBeacons = [];
  const mistClouds = [];
  const allUrbanMarkers = [];
  const allGroves = [];

  for (const conn of plans) {
    // 1) Maratha Basalt & Sandstone Ghat Darwaza gateway portal + dual-biome threshold beacons
    const gateGroup = new THREE.Group();
    gateGroup.name = `ghat-gateway-${conn.id}`;
    gateGroup.position.set(conn.gateway.x, conn.gateway.y, conn.gateway.z);
    gateGroup.rotation.y = conn.gateway.heading;

    for (const sz of [-0.165, 0.165]) {
      const plinth = new THREE.Mesh(plinthGeo, basaltMat);
      plinth.position.set(0, 0.022, sz);
      const pillar = new THREE.Mesh(pillarGeo, basaltMat);
      pillar.position.set(0, 0.135, sz);
      const corbel = new THREE.Mesh(corbelGeo, sandstoneMat);
      corbel.position.set(0, 0.232, sz * 0.86);
      const turret = new THREE.Mesh(domeGeo, sandstoneMat);
      turret.position.set(0, 0.285, sz);
      const finial = new THREE.Mesh(finialGeo, brassMat);
      finial.position.set(0, 0.318, sz);
      gateGroup.add(plinth, pillar, corbel, turret, finial);
    }
    const lintel = new THREE.Mesh(lintelGeo, sandstoneMat);
    lintel.position.set(0, 0.252, 0);
    const cornice = new THREE.Mesh(corniceGeo, basaltMat);
    cornice.position.set(0, 0.278, 0);
    gateGroup.add(lintel, cornice);

    // Urban-side warm amber lantern alcoves (-X) vs Frontier-side Sahyadri mint waypoint prism (+X)
    const urbanOrb = new THREE.Mesh(urbanOrbGeo, urbanLampMat);
    urbanOrb.position.set(-0.044, 0.215, -0.165);
    const urbanOrbR = new THREE.Mesh(urbanOrbGeo, urbanLampMat);
    urbanOrbR.position.set(-0.044, 0.215, 0.165);
    const ghatStar = new THREE.Mesh(ghatStarGeo, ghatCrystalMat);
    ghatStar.position.set(0.05, 0.345, 0);
    const urbanHalo = new THREE.Mesh(haloPlaneGeo, urbanHaloMat);
    urbanHalo.position.set(-0.16, 0.022, 0);
    const ghatHalo = new THREE.Mesh(haloPlaneGeo, ghatHaloMat);
    ghatHalo.position.set(0.18, 0.022, 0);
    gateGroup.add(urbanOrb, urbanOrbR, ghatStar, urbanHalo, ghatHalo);
    root.add(gateGroup);
    pulseBeacons.push({ mesh: ghatStar, baseY: 0.345, phase: pulseBeacons.length * 1.9 });

    // 2) Subtle terrain-hugging gradient sightline ribbon (warm urban amber -> monsoon Sahyadri mint)
    const linePts = new Float32Array(conn.path.length * 3);
    const lineCols = new Float32Array(conn.path.length * 3);
    const cFrom = new THREE.Color(conn.from.accent);
    const cTo = new THREE.Color(conn.to.accent);
    const cMix = new THREE.Color();
    for (let i = 0; i < conn.path.length; i++) {
      const pt = conn.path[i];
      linePts[i * 3] = pt.x;
      linePts[i * 3 + 1] = pt.y;
      linePts[i * 3 + 2] = pt.z;
      cMix.copy(cFrom).lerp(cTo, pt.t);
      lineCols[i * 3] = cMix.r;
      lineCols[i * 3 + 1] = cMix.g;
      lineCols[i * 3 + 2] = cMix.b;
    }
    const lineGeo = track(new THREE.BufferGeometry());
    lineGeo.setAttribute('position', new THREE.BufferAttribute(linePts, 3));
    lineGeo.setAttribute('color', new THREE.BufferAttribute(lineCols, 3));
    const lineMat = track(new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.32,
      depthWrite: false
    }));
    const line = new THREE.Line(lineGeo, lineMat);
    line.name = `connector-line-${conn.id}`;
    root.add(line);

    for (const m of conn.urbanMarkers) allUrbanMarkers.push(m);
    const groveLimit = quality === 'low' ? 18 : quality === 'medium' ? 30 : conn.ghatGroves.length;
    for (let i = 0; i < Math.min(groveLimit, conn.ghatGroves.length); i++) allGroves.push(conn.ghatGroves[i]);

    for (const mc of conn.ghatMist) {
      const mat = track(new THREE.MeshBasicMaterial({ map: mistTex, transparent: true, opacity: mc.opacity * 0.58, depthWrite: false, side: THREE.DoubleSide }));
      const mesh = new THREE.Mesh(mistGeo, mat);
      mesh.scale.set(mc.sx, 1, mc.sz);
      mesh.position.set(mc.x, mc.y, mc.z);
      root.add(mesh);
      mistClouds.push({ mesh, baseX: mc.x, baseZ: mc.z, drift: 0.11, phase: mc.phase });
    }
  }

  // 3) Instanced urban-edge approach marker lamps (2 draw calls total across all 3 connectors)
  if (allUrbanMarkers.length) {
    const poleGeo = track(new THREE.CylinderGeometry(0.005, 0.008, 0.11, 6));
    const poleMat = track(new THREE.MeshStandardMaterial({ color: '#333942', roughness: 0.6, metalness: 0.55 }));
    const bulbGeo = track(new THREE.SphereGeometry(0.015, 7, 6));
    const poles = new THREE.InstancedMesh(poleGeo, poleMat, allUrbanMarkers.length);
    const bulbs = new THREE.InstancedMesh(bulbGeo, urbanLampMat, allUrbanMarkers.length);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < allUrbanMarkers.length; i++) {
      const um = allUrbanMarkers[i];
      dummy.position.set(um.x, um.y + 0.055, um.z);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      poles.setMatrixAt(i, dummy.matrix);
      dummy.position.set(um.x, um.y + 0.118, um.z);
      dummy.updateMatrix();
      bulbs.setMatrixAt(i, dummy.matrix);
    }
    poles.instanceMatrix.needsUpdate = bulbs.instanceMatrix.needsUpdate = true;
    poles.computeBoundingSphere(); bulbs.computeBoundingSphere();
    root.add(poles, bulbs);
  }

  // 4) Organic multi-lobe Sahyadri monsoon-green forest clusters via shared surface-detail foliage (no blocky cones)
  if (allGroves.length) {
    const groveData = new Float32Array(allGroves.length * TREE_STRIDE);
    for (let i = 0; i < allGroves.length; i++) {
      const g = allGroves[i];
      const o = i * TREE_STRIDE;
      groveData[o] = g.x;
      groveData[o + 1] = g.y;
      groveData[o + 2] = g.z;
      groveData[o + 3] = g.radius;
      groveData[o + 4] = g.height;
      groveData[o + 5] = g.tint;
    }
    const foliage = track(detail.createFoliageInstancedGroup({
      data: groveData,
      count: allGroves.length,
      stride: TREE_STRIDE,
      greens: ['#194626', '#21572f', '#2a6636', '#163f22', '#316f3c'],
      blossoms: ['#2c6c3b', '#387a42'],
      blossomThreshold: 0.96,
      barks: ['#38281c', '#453123', '#2f2219'],
      quality
    }));
    root.add(foliage.group);
  }

  group.add(root);
  return { plans, pulseBeacons, mistClouds };
}

export function buildPuneScene({ prepared, group, anisotropy = 8, surfaceDetail = null, camera, dom, focusCamera, streetLevel, asphaltNor = null, deviceProfile = null }) {
  const { field, ground, terrain, region, buildings, towers, bridges, metro, trees, quality } = prepared;
  const disposables = [];
  const track = o => { disposables.push(o); return o; };
  const ownsDetail = !surfaceDetail;
  const detail = surfaceDetail || track(createSurfaceDetailController({ THREE, quality }));

  // --- core terrain (heights precomputed in prepare.js) ---
  const seg = terrain.seg;
  const tGeo = track(new THREE.PlaneGeometry(WORLD_SPAN, WORLD_SPAN, seg, seg));
  tGeo.rotateX(-Math.PI / 2);
  const pos = tGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, terrain.heights[i]);
  tGeo.computeVertexNormals();
  const groundTex = detail.configureTexture(track(new THREE.CanvasTexture(ground)), { srgb: true, clamp: true, anisotropy });
  const terrainMat = track(detail.enhanceGroundMaterial(
    new THREE.MeshStandardMaterial({
      map: groundTex,
      ...(asphaltNor ? { normalMap: asphaltNor, normalScale: new THREE.Vector2(0.24, 0.24) } : {}),
      roughness: 0.85,
      metalness: 0.06
    }),
    { baseScale: 1.0, grassStrength: 1.32, grainStrength: 0.44, slopeRelief: 0.88, bumpStrength: 0.84 }
  ));
  const terrainMesh = new THREE.Mesh(tGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  // --- Sahyadri frontier (seamless overlap via polygonOffset instead of a visible step) ---
  const rGeo = track(new THREE.BufferGeometry());
  rGeo.setAttribute('position', new THREE.BufferAttribute(region.positions, 3));
  rGeo.setAttribute('color', new THREE.BufferAttribute(region.colors, 3));
  if (region.connectorTint) {
    rGeo.setAttribute('aConnectorTint', new THREE.BufferAttribute(region.connectorTint, 4));
  }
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
    const tex = detail.configureTexture(track(new THREE.CanvasTexture(canvas)), { srgb: true, clamp: true, anisotropy });
    const count = region.positions.length / 3;
    const uv = new Float32Array(count * 2);
    const { west, east, south, north } = FRONTIER_IMAGE_BBOX;
    for (let i = 0; i < count; i++) {
      const { lon, lat } = worldToLonLat(region.positions[i * 3], region.positions[i * 3 + 2]);
      uv[i * 2] = Math.min(1, Math.max(0, (lon - west) / (east - west)));
      uv[i * 2 + 1] = Math.min(1, Math.max(0, (lat - south) / (north - south)));
    }
    rGeo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    frontierMat = track(enhanceSahyadriFrontierMaterial(detail.enhanceGroundMaterial(
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92, metalness: 0.02, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 }),
      { baseScale: 0.45, grassStrength: 1.05, grainStrength: 0.36, slopeRelief: 0.9, bumpStrength: 0.65 }
    )));
  } else {
    frontierMat = track(enhanceSahyadriFrontierMaterial(detail.enhanceGroundMaterial(
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0.02, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 }),
      { baseScale: 0.45, grassStrength: 1.05, grainStrength: 0.36, slopeRelief: 0.9, bumpStrength: 0.65 }
    )));
  }
  rGeo.computeVertexNormals();
  const frontier = new THREE.Mesh(rGeo, frontierMat);
  frontier.position.y = -0.002;
  frontier.receiveShadow = true;
  group.add(frontier);

  // --- buildings & towers (3 twilight architectural styles: Old Pune heritage, modern mid-rise, IT curtain-wall towers) ---
  const oldCenter = worldOf(LANDMARKS[0]);
  const { oldData, oldCount, modData, modCount } = partitionBuildings(buildings.instances, buildings.count, oldCenter);
  const oldCityFacade = track(createFacadeMaterial({ kind: 'oldCity', tileU: 0.02, tileV: 0.095, roofColor: '#8c422c', emissiveIntensity: 0.56, roughness: 0.78, metalness: 0.04 }));
  const modernFacade = track(createFacadeMaterial({ kind: 'modern', tileU: 0.021, tileV: 0.1, roofColor: '#4a525c', emissiveIntensity: 0.52, roughness: 0.66, metalness: 0.14 }));
  const towerFacade = track(createFacadeMaterial({ kind: 'tower', tileU: 0.024, tileV: 0.1, roofColor: '#253242', emissiveIntensity: 0.64, roughness: 0.22, metalness: 0.68 }));

  if (oldCount) group.add(boxInstances(oldData, oldCount, oldCityFacade, PALETTE.oldCity, { castShadow: quality === 'high' }));
  if (modCount) group.add(boxInstances(modData, modCount, modernFacade, PALETTE.modern, { castShadow: quality === 'high' }));
  if (towers.count) group.add(boxInstances(towers.instances, towers.count, towerFacade, PALETTE.tower, { castShadow: true }));

  // --- bridges & sculpted architectural elevated metro ---
  const deckMat = track(new THREE.MeshStandardMaterial({ color: '#8f969e', roughness: 0.74, metalness: 0.08 }));
  const metroDeckMat = track(new THREE.MeshStandardMaterial({ color: '#8f969e', roughness: 0.72, metalness: 0.08 }));
  const metroTrimMat = track(new THREE.MeshStandardMaterial({ color: '#6d4cb8', roughness: 0.35, metalness: 0.55, emissive: new THREE.Color('#3b1f7a'), emissiveIntensity: 0.25 }));
  const pierMat = track(new THREE.MeshStandardMaterial({ color: '#b5b2a8', roughness: 0.74, metalness: 0.04 }));
  if (bridges.segmentCount) group.add(segmentInstances(bridges.segments, bridges.segmentCount, deckMat));
  if (bridges.pierCount) group.add(pierInstances(bridges.piers, bridges.pierCount, pierMat));
  if (metro.segmentCount) {
    group.add(segmentInstances(metro.segments, metro.segmentCount, metroDeckMat));
    group.add(segmentInstances(metro.segments, metro.segmentCount, metroTrimMat, { scaleW: 1.07, scaleH: 0.36, yOffset: 0.004, castShadow: false }));
  }
  if (metro.pierCount) group.add(pierInstances(metro.piers, metro.pierCount, pierMat));

  // 3-car silver-white lit metro trains ride the real viaduct polylines.
  const trains = [];
  const trainShared = {
    carGeo: track(new THREE.BoxGeometry(0.032, 0.0165, 0.0205)),
    stripeGeo: track(new THREE.BoxGeometry(0.0326, 0.0034, 0.0212)),
    winGeo: track(new THREE.BoxGeometry(0.027, 0.0052, 0.0214)),
    couplerGeo: track(new THREE.BoxGeometry(0.0055, 0.0125, 0.016)),
    lightGeo: track(new THREE.BoxGeometry(0.0022, 0.0026, 0.0034)),
    bodyMat: track(new THREE.MeshStandardMaterial({ color: '#e8edf2', roughness: 0.28, metalness: 0.48 })),
    stripeMat: track(new THREE.MeshStandardMaterial({ color: '#7c3aed', roughness: 0.35, metalness: 0.5 })),
    winMat: track(new THREE.MeshStandardMaterial({ color: '#ffe3a3', emissive: new THREE.Color('#ffc966'), emissiveIntensity: 1.05, roughness: 0.2 })),
    couplerMat: track(new THREE.MeshStandardMaterial({ color: '#262b33', roughness: 0.9 })),
    headMat: track(new THREE.MeshBasicMaterial({ color: '#fff6d6', toneMapped: false })),
    tailMat: track(new THREE.MeshBasicMaterial({ color: '#ff4a5a', toneMapped: false }))
  };
  const trainCastShadow = deviceProfile ? Boolean(deviceProfile.castVehicleShadows) : true;
  for (const line of metro.lines.slice(0, 6)) {
    const cum = [0];
    for (let i = 1; i < line.pts.length; i++) cum.push(cum[i - 1] + Math.hypot(line.pts[i][0] - line.pts[i - 1][0], line.pts[i][1] - line.pts[i - 1][1]));
    const length = cum[cum.length - 1];
    if (length < 0.6) continue;
    const mesh = createMetroTrain(trainShared, trainCastShadow);
    group.add(mesh);
    trains.push({ mesh, line, cum, length, speed: 0.22 + trains.length * 0.03, offset: trains.length * 0.37 });
  }

  // --- realistic multi-part zoom-adaptive trees + Gulmohar blooms ---
  if (trees.count) {
    const foliage = track(treeInstances(trees.instances, trees.count, detail, quality));
    group.add(foliage.group);
  }

  // --- warm golden streetlamps & Pune street cafés / chai tapris ---
  addStreetlamps(group, field, track);
  addStreetCafes(group, field, track);

  // --- landmarks & sculpted frontier reservoirs (sampled on the exact rendered region triangles so ground never pokes through water) ---
  const renderedHeightAt = createRenderedTerrainSampler({ field, region });
  const landmarks = buildLandmarkModels({ landmarks: LANDMARKS, worldOf, heightAt: renderedHeightAt, headingAt: prepared.headingAt });
  group.add(landmarks.group);
  const reservoirWaterMats = landmarks.waterMaterials || [];
  const flutterFlags = [];
  landmarks.group.traverse(o => { if (o.userData?.flutter) flutterFlags.push(o); });

  // --- Sahyadri Contrast Connectors & Ghat Gateways ---
  const connectorVisuals = buildContrastConnectors(group, renderedHeightAt, track, detail, quality);

  // --- soft drifting Sahyadri mist ---
  const mistClouds = [...addSahyadriMist(group, field, track), ...connectorVisuals.mistClouds];

  const labels = [
    ...ZONES.filter(z => z.id !== 'frontier').map(z => ({ id: `zone-${z.id}`, name: z.label, tier: 1, lon: z.lon, lat: z.lat, kind: 'zone' })),
    ...LANDMARKS.filter(l => l.model !== 'bridge' || l.tier !== 3).map(l => ({ id: l.id, name: l.name, tier: l.tier, lon: l.lon, lat: l.lat, kind: 'landmark', blurb: l.blurb }))
  ].map(l => {
    const w = worldOf(l);
    const raise = l.tier === 'far' ? 0.5 : 0.28;
    return { ...l, x: w.x, z: w.z, y: field.heightAt(w.x, w.z) + raise };
  }).concat(connectorVisuals.plans.map(c => c.label));

  const v = new THREE.Vector3(), tmp = new THREE.Vector3();

  // --- people: crowd, named characters, Toffee, People mode + Talk panel (needs the camera and canvas) ---
  let people = null, peopleUi = null, disposed = false;
  const peopleButton = typeof document !== 'undefined' ? document.getElementById('btn-people') : null;
  if (camera && dom) {
    people = createPeople({
      vectors: prepared.vectors, field, camera, dom, quality, catUrl: new URL('../../sev1/assets/models/cat_calico.glb', import.meta.url).href,
      onSelect: w => {
        if (peopleUi) peopleUi.handleSelect(w);
        else if (w?.person?.kind === 'human') {
          const chat = document.getElementById('party-chat');
          if (chat) {
            chat.hidden = false;
            const toggle = document.getElementById('party-toggle');
            if (toggle && toggle.getAttribute('aria-expanded') !== 'true') toggle.click();
            document.getElementById('party-input')?.focus?.({ preventScroll: true });
          }
        }
        focusCamera?.(w);
      },
      onMode: on => streetLevel?.(on)
    });
    group.add(people.group);
    peopleButton?.removeAttribute('hidden');
    import('./people-ui.js').then(m => { if (!disposed) peopleUi = m.attachPeopleUi({ people }); }).catch(err => console.warn('Pune people UI unavailable', err));
  }

  let lastT = null;
  function animate(t, focus, camDist, reducedMotion = false, env = null) {
    const dt = lastT == null ? 0.016 : Math.min(0.1, Math.max(0, t - lastT));
    lastT = t;
    if (ownsDetail && Number.isFinite(camDist)) detail.update(camDist);
    people?.update(dt, t, focus || { x: 0, z: 0 }, camDist);
    const trainScale = computeZoomScale('pune', 'train', camDist ?? 12);
    for (const tr of trains) {
      const span = tr.length * 2;
      let rawS = ((t * tr.speed + tr.offset * tr.length) % span + span) % span;
      const forward = rawS <= tr.length;
      const s = forward ? rawS : span - rawS;
      let i = 1;
      while (i < tr.cum.length - 1 && tr.cum[i] < s) i++;
      const [ax, az] = tr.line.pts[i - 1], [bx, bz] = tr.line.pts[i];
      const f = (s - tr.cum[i - 1]) / ((tr.cum[i] - tr.cum[i - 1]) || 1);
      v.set(ax + (bx - ax) * f, tr.line.y0 + (tr.line.y1 - tr.line.y0) * (s / tr.length) + 0.008 + 0.009 * trainScale, az + (bz - az) * f);
      tr.mesh.position.copy(v);
      tr.mesh.scale.setScalar(trainScale);
      const dir = forward ? 1 : -1;
      tmp.set((bx - ax) * dir, 0, (bz - az) * dir);
      tr.mesh.rotation.y = Math.atan2(-tmp.z, tmp.x);
    }
    const waterTime = reducedMotion ? 0 : t;
    for (const wm of reservoirWaterMats) {
      if (wm.uniforms?.uTime) wm.uniforms.uTime.value = waterTime;
    }
    if (env) syncWaterAtmosphereUniforms(reservoirWaterMats, env);
    if (!reducedMotion) {
      for (const flag of flutterFlags) {
        flag.rotation.y = 0.25 + Math.sin(t * 4.2) * 0.18 + Math.sin(t * 7.5) * 0.06;
      }
      for (const b of connectorVisuals.pulseBeacons) {
        b.mesh.rotation.y = t * 0.9 + b.phase;
        b.mesh.position.y = b.baseY + Math.sin(t * 2.1 + b.phase) * 0.018;
      }
      for (const mc of mistClouds) {
        mc.mesh.position.x = mc.baseX + Math.sin(t * mc.drift + mc.phase) * 0.45;
        mc.mesh.position.z = mc.baseZ + Math.cos(t * mc.drift * 0.7 + mc.phase) * 0.28;
      }
    }
  }

  function exitPeopleMode() {
    if (peopleUi) {
      peopleUi.setMode(false);
      peopleUi.close();
    } else if (people) {
      people.setPeopleMode(false);
      people.select(null);
      if (peopleButton) {
        peopleButton.setAttribute('aria-pressed', 'false');
        peopleButton.classList.remove('is-on');
      }
      if (typeof document !== 'undefined') document.body.classList.remove('people-mode');
    }
  }

  return {
    heightAt: field.heightAt,
    labels,
    landmarks: landmarks.placed,
    reservoirs: landmarks.reservoirs || [],
    connectors: connectorVisuals.plans,
    planGatewayTour(connectorId) { return planGatewayFlyover(connectorId, renderedHeightAt); },
    exitPeopleMode,
    animate,
    get people() { return people; },
    setRemotePlayers(players, selfId, opts) { people?.setRemotePlayers?.(players, selfId, opts); },
    reportRemotePlayerPosition(playerId, pos) { people?.reportRemotePlayerPosition?.(playerId, pos); },
    // A getter so late-loading parts (Toffee's GLB) show up in getPuneInfo() instead of a build-time snapshot.
    get stats() {
      return {
        buildings: buildings.count,
        towers: towers.count,
        bridges: bridges.segmentCount,
        trees: trees.count,
        trains: trains.length,
        reservoirs: (landmarks.reservoirs || []).length,
        connectors: connectorVisuals.plans.length,
        regionTriangles: region.indices.length / 3,
        ...(people ? { people: people.stats() } : {})
      };
    },
    dispose() {
      disposed = true;
      peopleUi?.dispose(); peopleUi = null;
      people?.dispose(); people = null;
      peopleButton?.setAttribute('hidden', '');
      disposeGroupResources(group, asphaltNor);
      for (const wm of reservoirWaterMats) wm.dispose?.();
      for (const d of disposables) d.dispose?.();
    }
  };
}

function disposeGroupResources(group, externalNormalMap) {
  const seen = new Set();
  const free = r => {
    if (!r || seen.has(r) || r === externalNormalMap) return;
    seen.add(r);
    r.dispose?.();
  };
  group.traverse(o => {
    free(o.geometry);
    const m = o.material;
    if (!m) return;
    for (const mm of Array.isArray(m) ? m : [m]) {
      free(mm.map);
      free(mm.emissiveMap);
      free(mm.alphaMap);
      free(mm.normalMap);
      free(mm.bumpMap);
      free(mm);
    }
  });
}
