// Hand-built procedural models for the named Pune landmarks.
//
// FIDELITY: positions come from OpenStreetMap / public listings (see landmarks.js `position`), but every model here is an
// ARTISTIC approximation at "hero scale" (larger than the real footprint so it reads at city zoom). The game labels them
// as such. Nothing here is a measured reconstruction.
import * as THREE from 'three';
import { createDamWallUVGenerator, getReservoirSpec, planReservoir } from './connectors.js';

const HERO = 2.2;

// AAA WebGL2 Western Ghats Reservoir Water Shader:
// - Analytical derivatives of 7 rotated multi-directional wave trains + high-frequency rotated Simplex capillary ripples
//   (zero grid creases, zero checkerboard artifacts at any zoom distance).
// - Beer-Lambert exponential depth absorption + Schlick physical Fresnel (F0 = 0.02) reflecting twilight sky, sunset
//   solar path, and darkened Sahyadri gorge-wall reflection AO near steep shorelines.
// - Soft per-fragment alpha-feathered shoreline with organic shoreline meniscus breakup (zero jagged opaque polygon seams).
function createReservoirWaterMaterial(palette = { deep: '#041b30', shallow: '#0d5669', glint: '#ffdca0' }) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(-0.62, 0.28, -0.73).normalize() },
      uDeepColor: { value: new THREE.Color(palette.deep) },
      uShallowColor: { value: new THREE.Color(palette.shallow) },
      uZenithColor: { value: new THREE.Color('#0c1c38') },
      uMidSkyColor: { value: new THREE.Color('#27436b') },
      uHorizonColor: { value: new THREE.Color('#e8a368') },
      uGlintColor: { value: new THREE.Color(palette.glint) },
      uFogColor: { value: new THREE.Color('#2a364b') },
      uFogDensity: { value: 0.0085 }
    },
    vertexShader: `
      attribute float aShore;
      attribute float aDepth;
      varying vec3 vWorldPos;
      varying float vShore;
      varying float vDepth;
      void main() {
        vShore = aShore;
        vDepth = aDepth;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform vec3 uZenithColor;
      uniform vec3 uMidSkyColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uGlintColor;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      varying vec3 vWorldPos;
      varying float vShore;
      varying float vDepth;

      // 2D Simplex noise with analytical gradient (zero grid-axis creases!)
      vec3 snoiseGrad(vec2 v) {
        const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
        vec2 i = floor(v + dot(v, C.yy));
        vec2 x0 = v - i + dot(i, C.xx);
        vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
        vec4 x12 = x0.xyxy + C.xxzz;
        x12.xy -= i1;
        i = mod(i, 289.0);
        vec3 p = mod(((i.y + vec3(0.0, i1.y, 1.0)) * 34.0 + 1.0) * (i.y + vec3(0.0, i1.y, 1.0)), 289.0);
        p = mod(((p + i.x + vec3(0.0, i1.x, 1.0)) * 34.0 + 1.0) * (p + i.x + vec3(0.0, i1.x, 1.0)), 289.0);
        vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
        vec3 m2 = m * m;
        vec3 m4 = m2 * m2;
        vec3 x = 2.0 * fract(p * C.www) - 1.0;
        vec3 h = abs(x) - 0.5;
        vec3 ox = floor(x + 0.5);
        vec3 a0 = x - ox;
        m4 *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
        vec3 g;
        g.x = a0.x * x0.x + h.x * x0.y;
        g.yz = a0.yz * x12.xz + h.yz * x12.yw;
        float val = 130.0 * dot(m4, g);
        vec3 temp = -8.0 * m2 * m * g;
        vec2 grad = 130.0 * vec2(
          temp.x * x0.x + temp.y * x12.x + temp.z * x12.z + m4.x * a0.x + m4.y * a0.y + m4.z * a0.z,
          temp.x * x0.y + temp.y * x12.y + temp.z * x12.w + m4.x * h.x + m4.y * h.y + m4.z * h.z
        );
        return vec3(val, grad);
      }

      // Multi-scale analytical wave normal: 5 wind-swell directions + 3 rotated capillary Simplex octaves
      vec3 computeWaterNormal(vec2 wp, float t, float distFade) {
        vec2 slope = vec2(0.0);
        // Wind swells along irrational non-orthogonal bearings
        vec2 d0 = vec2(0.86, 0.51);
        vec2 d1 = vec2(-0.42, 0.91);
        vec2 d2 = vec2(0.95, -0.31);
        vec2 d3 = vec2(-0.77, -0.64);
        vec2 d4 = vec2(0.24, -0.97);
        slope += d0 * cos(dot(wp, d0) * 5.4 + t * 0.95) * 0.038;
        slope += d1 * cos(dot(wp, d1) * 8.9 - t * 1.25) * 0.030;
        slope += d2 * cos(dot(wp, d2) * 14.3 + t * 1.55) * 0.024;
        slope += d3 * cos(dot(wp, d3) * 23.1 - t * 2.05) * 0.018;
        slope += d4 * cos(dot(wp, d4) * 35.7 + t * 2.65) * 0.013;

        // Dual-scrolling rotated Simplex capillary ripples for crisp micro-detail up close and mid-range
        mat2 rot1 = mat2(0.8, -0.6, 0.6, 0.8);
        mat2 rot1T = mat2(0.8, 0.6, -0.6, 0.8);
        vec3 n1 = snoiseGrad(wp * 5.8 + vec2(t * 0.24, -t * 0.17));
        vec3 n2 = snoiseGrad((rot1 * wp) * 14.5 + vec2(-t * 0.36, t * 0.29));
        vec3 n3 = snoiseGrad((rot1 * rot1 * wp) * 34.0 + vec2(t * 0.52, t * 0.41));
        slope += n1.yz * 0.016 + (rot1T * n2.yz) * (0.011 * distFade) + n3.yz * (0.006 * distFade);

        return normalize(vec3(-slope.x, 1.0, -slope.y));
      }

      vec3 sampleTwilightSky(vec3 dir) {
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 sky = mix(uHorizonColor, uMidSkyColor, smoothstep(0.0, 0.24, h));
        sky = mix(sky, uZenithColor, smoothstep(0.18, 0.78, h));
        float sunAmt = max(dot(normalize(dir), uSunDir), 0.0);
        sky += vec3(1.0, 0.74, 0.46) * pow(sunAmt, 12.0) * 0.42;
        return sky;
      }

      void main() {
        vec2 wp = vWorldPos.xz;
        float camDist = length(cameraPosition - vWorldPos);
        float detailFade = 1.0 - smoothstep(12.0, 48.0, camDist);

        // Organic shoreline contour breakup gated by vDepth so non-wet boundary vertices (vDepth == 0) stay strictly alpha = 0.
        float shoreNoise = snoiseGrad(wp * 4.5 + vec2(0.12, -0.09)).x * 0.0045
                         + snoiseGrad(wp * 13.0).x * 0.0018;
        float d = vDepth + shoreNoise * smoothstep(0.0, 0.008, vDepth);
        float alpha = smoothstep(0.0, 0.014, d);
        if (alpha < 0.01) discard;

        vec3 N = computeWaterNormal(wp, uTime, detailFade);
        vec3 V = normalize(cameraPosition - vWorldPos);
        float ndv = max(dot(N, V), 0.001);

        // Physical Schlick Fresnel (F0 = 0.02 for real water)
        float fresnel = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);

        // Beer-Lambert exponential depth absorption: translucent jade-teal shallows -> deep midnight Sahyadri sapphire
        float depthClamped = max(d, 0.0);
        vec3 absorb = exp(-depthClamped * vec3(52.0, 22.0, 14.0));
        vec3 waterBody = mix(uDeepColor, uShallowColor, clamp(absorb.g * 0.85, 0.0, 1.0));
        // Subtle subsurface emerald scatter in mid-shallow coves lit by the western sun
        float scatter = pow(max(dot(V, -uSunDir + N * 0.35), 0.0), 3.0) * smoothstep(0.0, 0.025, depthClamped) * (1.0 - smoothstep(0.025, 0.06, depthClamped));
        waterBody += vec3(0.04, 0.24, 0.25) * scatter * 0.45;

        // Reflected twilight sky + subtle dark Sahyadri ridge reflection shadow hugging steep mountain shorelines
        vec3 R = reflect(-V, N);
        R.y = abs(R.y);
        vec3 skyRefl = sampleTwilightSky(R);
        float gorgeShadow = mix(0.42, 1.0, smoothstep(0.004, 0.038, depthClamped));
        vec3 reflCol = mix(vec3(0.04, 0.08, 0.09), skyRefl, gorgeShadow);

        vec3 col = mix(waterBody, reflCol, clamp(fresnel * 0.86 + 0.06, 0.0, 0.90));

        // Delicate organic foam meniscus right along the shallow shoreline (strictly ascending GLSL smoothstep edges)
        float foamNoise = snoiseGrad(wp * 18.0 + vec2(uTime * 0.12, -uTime * 0.08)).x;
        float foamBand = (1.0 - smoothstep(0.003, 0.012, depthClamped)) * smoothstep(0.0, 0.004, depthClamped) * smoothstep(0.08, 0.55, foamNoise);
        col = mix(col, vec3(0.76, 0.86, 0.88), foamBand * 0.38);

        // Dual twilight solar specular: broad liquid sheen + crisp dancing capillary sparkles
        vec3 H = normalize(uSunDir + V);
        float ndh = max(dot(N, H), 0.0);
        float sheen = pow(ndh, 32.0) * 0.18;
        float sparkle = pow(ndh, 320.0) * (1.15 + 0.5 * detailFade);
        col += uGlintColor * (sheen + sparkle) * gorgeShadow;

        // Scene FogExp2 atmospheric integration
        float fogFactor = 1.0 - exp(-pow(uFogDensity * camDist, 2.0));
        col = mix(col, uFogColor, clamp(fogFactor, 0.0, 0.78));

        gl_FragColor = vec4(col, alpha * 0.96);
      }
    `
  });
}

// Animated translucent spillway water cascade shader (vertical flowing foam streaks, soft feathered edges — zero blocky cyan slabs).
function createSpillwayCascadeMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
    uniforms: {
      uTime: { value: 0 },
      uSunColor: { value: new THREE.Color('#ffd799') },
      uFogColor: { value: new THREE.Color('#2a364b') },
      uFogDensity: { value: 0.0085 }
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uSunColor;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        float edgeX = smoothstep(0.0, 0.14, vUv.x) * (1.0 - smoothstep(0.86, 1.0, vUv.x));
        float edgeY = smoothstep(0.0, 0.24, vUv.y) * (1.0 - smoothstep(0.90, 1.0, vUv.y));
        float streamA = 0.5 + 0.5 * sin(vUv.x * 38.0 + sin(vUv.y * 12.0 + uTime * 3.8) * 1.4);
        float streamB = 0.5 + 0.5 * sin(vUv.x * 64.0 - vUv.y * 18.0 - uTime * 5.2);
        float foam = clamp(streamA * 0.55 + streamB * 0.45, 0.0, 1.0);
        float plunge = 1.0 - smoothstep(0.0, 0.45, vUv.y);
        vec3 baseWater = vec3(0.14, 0.42, 0.50);
        vec3 whiteFoam = mix(vec3(0.74, 0.86, 0.90), uSunColor, 0.22);
        vec3 col = mix(baseWater, whiteFoam, clamp(foam * 0.65 + plunge * 0.45, 0.0, 0.88));
        float camDist = length(cameraPosition - vWorldPos);
        float fogFactor = 1.0 - exp(-pow(uFogDensity * camDist, 2.0));
        col = mix(col, uFogColor, clamp(fogFactor, 0.0, 0.78));
        float alpha = edgeX * edgeY * (0.42 + foam * 0.34 + plunge * 0.18);
        gl_FragColor = vec4(col, alpha);
      }
    `
  });
}

// Procedural 512x512 weathered concrete + Deccan basalt dam masonry texture pair (albedo + bump).
function createDamMasonryTextures() {
  const size = 256;
  const diff = document.createElement('canvas');
  const bump = document.createElement('canvas');
  diff.width = diff.height = bump.width = bump.height = size;
  const d = diff.getContext('2d');
  const b = bump.getContext('2d');
  const r = rng(2629);

  d.fillStyle = '#6c7074';
  d.fillRect(0, 0, size, size);
  b.fillStyle = '#808080';
  b.fillRect(0, 0, size, size);

  // Horizontal concrete formwork / basalt stone courses
  const rows = 12;
  const rh = size / rows;
  for (let row = 0; row < rows; row++) {
    const y = row * rh;
    const tone = 92 + Math.floor((r() - 0.5) * 22) - Math.floor((row / rows) * 18);
    d.fillStyle = `rgb(${tone + 4}, ${tone + 2}, ${tone - 2})`;
    d.fillRect(0, y, size, rh);
    b.fillStyle = `rgb(${115 + Math.floor(r() * 35)}, ${115 + Math.floor(r() * 35)}, ${115 + Math.floor(r() * 35)})`;
    b.fillRect(0, y, size, rh);
    // Course mortar seam
    d.fillStyle = 'rgba(26, 28, 30, 0.42)';
    d.fillRect(0, y, size, 1.5);
    b.fillStyle = '#383838';
    b.fillRect(0, y, size, 2);
    // Vertical block / expansion joints
    const cols = 6;
    const cw = size / cols;
    const offset = (row % 2) * (cw * 0.5);
    for (let c = 0; c <= cols; c++) {
      const x = (c * cw + offset) % size;
      d.fillStyle = 'rgba(28, 30, 32, 0.34)';
      d.fillRect(x, y, 1.5, rh);
      b.fillStyle = '#404040';
      b.fillRect(x, y, 2, rh);
    }
  }
  // Vertical monsoon weathering & water seepage streaks down the concrete face
  for (let i = 0; i < 42; i++) {
    const sx = r() * size;
    const sw = 2 + r() * 7;
    const sh = 40 + r() * (size * 0.75);
    const sy = r() * (size * 0.35);
    const grad = d.createLinearGradient(0, sy, 0, sy + sh);
    grad.addColorStop(0, 'rgba(34, 42, 36, 0.24)');
    grad.addColorStop(0.6, 'rgba(30, 36, 34, 0.14)');
    grad.addColorStop(1, 'rgba(30, 36, 34, 0)');
    d.fillStyle = grad;
    d.fillRect(sx, sy, sw, sh);
  }
  // Subtle mossy damp waterline darkening near the base
  const damp = d.createLinearGradient(0, size * 0.65, 0, size);
  damp.addColorStop(0, 'rgba(24, 34, 28, 0)');
  damp.addColorStop(1, 'rgba(22, 32, 26, 0.44)');
  d.fillStyle = damp;
  d.fillRect(0, size * 0.65, size, size * 0.35);

  const map = new THREE.CanvasTexture(diff);
  const bumpMap = new THREE.CanvasTexture(bump);
  for (const t of [map, bumpMap]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(3, 1.5);
    t.anisotropy = 4;
  }
  map.colorSpace = THREE.SRGBColorSpace;
  return { map, bumpMap };
}

function makeMats() {
  const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.04, ...extra });
  const damTex = createDamMasonryTextures();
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
    damConcrete: std('#9d988c', { map: damTex.map, bumpMap: damTex.bumpMap, bumpScale: 0.016, roughness: 0.84, metalness: 0.04 }),
    damBasalt: std('#6c6458', { map: damTex.map, bumpMap: damTex.bumpMap, bumpScale: 0.022, roughness: 0.90, metalness: 0.04 }),
    damBund: std('#4d6338', { roughness: 0.95, metalness: 0.02 }),
    damDeck: std('#73787e', { roughness: 0.82, metalness: 0.06 }),
    spillwayGate: std('#364657', { roughness: 0.42, metalness: 0.62 }),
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
  g.add(sign('COMMERZONE · IT PARK', 0.2, 0.034, 0, 0.27, 0.085, '#8bd4ff', '#0d1b2c'));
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

// Terrain-anchored sculpted reservoir water body + weathered trapezoidal gravity dam, stepped basalt flank abutments,
// arched spillway piers, curved radial Tainter gates, animated translucent spillway cascade, and warm crest lanterns.
function lake(m, ctx) {
  const g = new THREE.Group();
  const spec = getReservoirSpec(ctx?.landmark?.id);
  if (!spec || !ctx?.heightAt) return g;
  const plan = planReservoir(spec, ctx.heightAt);
  g.name = `reservoir-${spec.id}`;
  g.userData.reservoirPlan = plan;

  // 1) Real-DEM flood-filled water surface with per-vertex depth for Beer-Lambert absorption & alpha-feathered shores.
  //    Skip creating water geometry cleanly when an outlet neighborhood is dry (empty basin: 0 triangles).
  if (plan.water.triangleCount > 0) {
    const wGeo = new THREE.BufferGeometry();
    wGeo.setAttribute('position', new THREE.BufferAttribute(plan.water.positions, 3));
    wGeo.setAttribute('uv', new THREE.BufferAttribute(plan.water.uvs, 2));
    wGeo.setAttribute('aShore', new THREE.BufferAttribute(plan.water.shore, 1));
    wGeo.setAttribute('aDepth', new THREE.BufferAttribute(plan.water.depth, 1));
    wGeo.setIndex(new THREE.BufferAttribute(plan.water.indices, 1));
    wGeo.computeVertexNormals();
    const waterMat = createReservoirWaterMaterial(plan.palette);
    ctx.waterMaterials?.push(waterMat);
    const waterMesh = new THREE.Mesh(wGeo, waterMat);
    waterMesh.name = `reservoir-water-${spec.id}`;
    waterMesh.renderOrder = 2;
    g.add(waterMesh);
  }

  // 2) Iconic Maharashtra composite gravity-and-earth dam (like Khadakwasla / Pavana / Mulshi / Manikdoh):
  //    - Central weathered sandstone-and-concrete trapezoidal masonry spillway section
  //    - Sloped grassy earthen-bund embankment flanks seamlessly anchoring hillside to hillside
  //    - Overhead concrete spillway bridge piers + steel Tainter gate hoist gantry beam
  //    - Curved concrete ogee spillway apron + masonry training walls + animated flowing whitewater cascade
  //    - Upstream masonry valve/intake watch-tower with terracotta roof + warm twilight crest streetlights
  const { dam } = plan;
  const isCore = spec.zone === 'core';
  const damGroup = new THREE.Group();
  damGroup.name = `reservoir-dam-${spec.id}`;
  damGroup.position.set(dam.localX, 0, dam.localZ);
  damGroup.rotation.y = dam.heading;

  const baseBottomY = dam.localTopY - dam.height;
  const masonryLen = dam.length * 0.64;
  const bundLen = dam.length * 0.32;
  const crestT = dam.thickness * 0.78;
  const footT = dam.thickness * 2.35;

  // Central trapezoidal gravity-dam masonry cross-section (vertical upstream water face, battered downstream face)
  const profile = new THREE.Shape();
  profile.moveTo(-crestT * 0.32, baseBottomY);
  profile.lineTo(footT, baseBottomY);
  profile.lineTo(crestT * 0.78, dam.localTopY);
  profile.lineTo(-crestT * 0.32, dam.localTopY);
  profile.closePath();
  const wallGeo = new THREE.ExtrudeGeometry(profile, {
    depth: masonryLen,
    bevelEnabled: false,
    UVGenerator: createDamWallUVGenerator({
      length: masonryLen,
      height: dam.height,
      baseY: baseBottomY,
      minX: -crestT * 0.32,
      thickness: footT + crestT * 0.32,
      repeatY: m.damConcrete.map?.repeat?.y || 1,
      Vector2: THREE.Vector2
    })
  });
  wallGeo.rotateY(-Math.PI / 2);
  wallGeo.translate(masonryLen * 0.5, 0, 0);
  const wallMesh = new THREE.Mesh(wallGeo, m.damConcrete);
  wallMesh.castShadow = true;
  wallMesh.receiveShadow = true;
  damGroup.add(wallMesh);

  // Sloped earthen-embankment bund wings (trapezoidal green-grass + stone riprap flanks wedging into both mountainsides)
  const bundProfile = new THREE.Shape();
  bundProfile.moveTo(-footT * 0.68, baseBottomY);
  bundProfile.lineTo(footT * 1.18, baseBottomY);
  bundProfile.lineTo(crestT * 0.68, dam.localTopY - (isCore ? 0.001 : 0.004));
  bundProfile.lineTo(-crestT * 0.28, dam.localTopY - (isCore ? 0.001 : 0.004));
  bundProfile.closePath();
  for (const side of [-1, 1]) {
    const bGeo = new THREE.ExtrudeGeometry(bundProfile, { depth: bundLen, bevelEnabled: false });
    bGeo.rotateY(-Math.PI / 2);
    const startX = side > 0 ? masonryLen * 0.48 : -masonryLen * 0.48 - bundLen;
    bGeo.translate(startX + bundLen, 0, 0);
    const bMesh = new THREE.Mesh(bGeo, m.damBund);
    bMesh.receiveShadow = true;
    damGroup.add(bMesh);
    // Stone masonry transition retaining buttress between earthen bund and central spillway wall
    damGroup.add(box(isCore ? 0.008 : 0.036, dam.height * 0.96, footT * 0.95, m.damBasalt, side * masonryLen * 0.49, baseBottomY, footT * 0.26));
  }

  // Full-length dam-top roadway deck + dressed stone parapet walls
  const totalRoadLen = masonryLen + bundLen * 1.85;
  const deckH = isCore ? 0.003 : 0.007;
  const deckZ = crestT * 0.24;
  damGroup.add(box(totalRoadLen, deckH, crestT * 1.18, m.damDeck, 0, dam.localTopY, deckZ));
  const paraH = isCore ? 0.0025 : 0.0065;
  const paraT = isCore ? 0.002 : 0.005;
  damGroup.add(box(totalRoadLen, paraH, paraT, m.sandstone, 0, dam.localTopY + deckH, deckZ - crestT * 0.52));
  damGroup.add(box(totalRoadLen, paraH, paraT, m.sandstone, 0, dam.localTopY + deckH, deckZ + crestT * 0.52));

  // Spillway section: stepped concrete apron, masonry training side walls, tall hoist piers, overhead gantry beam & radial gates
  const bays = dam.spillwayBays;
  const spillwaySpan = masonryLen * 0.72;
  const bayStep = spillwaySpan / Math.max(1, bays);
  const chuteLen = Math.max(footT * 1.15, dam.tailraceLength * 0.62);
  const chuteDrop = Math.max(isCore ? 0.012 : 0.05, dam.localSurfaceY - dam.localTailraceY);
  const chuteSlope = Math.atan2(chuteDrop, chuteLen);
  const chuteDiag = Math.hypot(chuteLen, chuteDrop);

  // Solid masonry ogee spillway bed & flanking training walls so water rides down real stone channel walls
  const apron = new THREE.Mesh(new THREE.BoxGeometry(spillwaySpan * 0.96, isCore ? 0.004 : 0.014, chuteDiag * 0.96), m.damConcrete);
  apron.position.set(0, dam.localSurfaceY - chuteDrop * 0.50, crestT * 0.72 + chuteLen * 0.46);
  apron.rotation.x = chuteSlope;
  apron.receiveShadow = true;
  damGroup.add(apron);

  // Stilling basin stone floor at foot of spillway
  damGroup.add(box(spillwaySpan * 1.04, isCore ? 0.005 : 0.016, chuteLen * 0.42, m.damBasalt, 0, dam.localTailraceY - (isCore ? 0.004 : 0.012), crestT * 0.72 + chuteLen * 1.02));
  for (const side of [-1, 1]) {
    // Downstream spillway training walls guiding the cascade cleanly into the river gorge
    damGroup.add(box(isCore ? 0.006 : 0.022, chuteDrop * 0.95 + (isCore ? 0.006 : 0.02), chuteLen * 1.18, m.damBasalt, side * (spillwaySpan * 0.50), dam.localTailraceY - (isCore ? 0.004 : 0.01), crestT * 0.72 + chuteLen * 0.58));
  }

  // Animated translucent flowing whitewater cascade riding on top of the stone ogee apron
  const cascadeMat = createSpillwayCascadeMaterial();
  ctx.waterMaterials?.push(cascadeMat);
  const cascade = new THREE.Mesh(new THREE.PlaneGeometry(spillwaySpan * 0.88, chuteDiag * 0.94), cascadeMat);
  cascade.position.set(0, dam.localSurfaceY - chuteDrop * 0.48 + (isCore ? 0.004 : 0.011), crestT * 0.72 + chuteLen * 0.46);
  cascade.rotation.x = -Math.PI / 2 + chuteSlope;
  cascade.renderOrder = 3;
  damGroup.add(cascade);

  // Tall rounded-nose concrete spillway piers + overhead steel hoist gantry beam + curved radial Tainter gates
  const pierW = isCore ? 0.005 : 0.017;
  const pierH = dam.height * 0.54 + (isCore ? 0.006 : 0.024);
  const pierD = crestT * 1.95;
  const hoistTopY = dam.localTopY + deckH + (isCore ? 0.006 : 0.028);
  const gateR = bayStep * 0.38;
  for (let i = 0; i <= bays; i++) {
    const px = -spillwaySpan / 2 + i * bayStep;
    damGroup.add(box(pierW, pierH, pierD, m.damConcrete, px, hoistTopY - pierH, crestT * 0.48));
    // Upper hoist housing block atop each spillway pier
    if (!isCore) {
      damGroup.add(box(pierW * 1.35, 0.014, crestT * 0.88, m.sandstone, px, hoistTopY, crestT * 0.28));
    }
    if (i < bays) {
      const gx = px + bayStep * 0.5;
      const gate = new THREE.Mesh(new THREE.CylinderGeometry(gateR, gateR, bayStep * 0.78, 8, 1, false, -0.5, 1.0), m.spillwayGate);
      gate.rotation.z = Math.PI / 2;
      gate.position.set(gx, dam.localSurfaceY - (isCore ? 0.003 : 0.01), crestT * 0.56);
      damGroup.add(gate);
    }
  }
  // Overhead steel gate-hoist gantry bridge spanning all spillway piers
  if (!isCore) {
    damGroup.add(box(spillwaySpan + pierW * 2, 0.009, 0.014, m.spillwayGate, 0, hoistTopY + 0.014, crestT * 0.28));
    // Iconic upstream masonry intake / control watch-house with terracotta roof perched beside the spillway
    const houseX = -spillwaySpan * 0.5 - 0.075;
    const houseBaseY = dam.localTopY + deckH;
    damGroup.add(box(0.056, 0.032, 0.048, m.lime, houseX, houseBaseY, -crestT * 0.12));
    damGroup.add(box(0.044, 0.011, 0.050, m.warmGlow, houseX, houseBaseY + 0.013, -crestT * 0.12));
    const houseRoof = new THREE.Mesh(new THREE.ConeGeometry(0.044, 0.02, 4), m.roofTile);
    houseRoof.rotation.y = Math.PI / 4;
    houseRoof.position.set(houseX, houseBaseY + 0.042, -crestT * 0.12);
    damGroup.add(houseRoof);

    // Warm golden twilight streetlights spaced evenly along the entire dam crest road
    const lampCount = Math.max(7, bays + 4);
    const poleGeo = new THREE.CylinderGeometry(0.0014, 0.002, 0.024, 5);
    const bulbGeo = new THREE.SphereGeometry(0.0045, 6, 5);
    const poles = new THREE.InstancedMesh(poleGeo, m.spillwayGate, lampCount);
    const lamps = new THREE.InstancedMesh(bulbGeo, m.lamp, lampCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < lampCount; i++) {
      const lx = -totalRoadLen * 0.44 + (i / Math.max(1, lampCount - 1)) * totalRoadLen * 0.88;
      dummy.position.set(lx, dam.localTopY + deckH + paraH + 0.012, deckZ - crestT * 0.36);
      dummy.updateMatrix();
      poles.setMatrixAt(i, dummy.matrix);
      dummy.position.set(lx, dam.localTopY + deckH + paraH + 0.025, deckZ - crestT * 0.36);
      dummy.updateMatrix();
      lamps.setMatrixAt(i, dummy.matrix);
    }
    poles.instanceMatrix.needsUpdate = lamps.instanceMatrix.needsUpdate = true;
    damGroup.add(poles, lamps);
  }

  g.add(damGroup);
  return g;
}

const BUILDERS = { wada, mall, colony, highstreet, metro: metroStation, campus, palace, temple, fort, lake };

// Returns { group, placed, waterMaterials, reservoirs } with every landmark positioned on the supplied terrain field.
export function buildLandmarkModels({ landmarks, worldOf, heightAt, headingAt }) {
  const mats = makeMats();
  const root = new THREE.Group();
  root.name = 'pune-landmarks';
  const placed = [];
  const waterMaterials = [];
  const reservoirs = [];
  for (const l of landmarks) {
    const { x, z } = worldOf(l);
    const ground = heightAt(x, z);
    const modelKey = BUILDERS[l.model] ? l.model : (getReservoirSpec(l.id) ? 'lake' : null);
    const build = modelKey ? BUILDERS[modelKey] : null;
    const group = new THREE.Group();
    if (build) {
      const model = build(mats, { landmark: l, x, z, ground, heightAt, waterMaterials });
      group.add(model);
      if (model.userData?.reservoirPlan) reservoirs.push(model.userData.reservoirPlan);
      if (l.model === 'metro' && headingAt) model.rotation.y = headingAt(x, z) ?? 0;
    }
    if (l.tier === 'far') group.add(beacon(mats, 0.06));
    group.position.set(x, ground, z);
    group.userData = { id: l.id, name: l.name };
    root.add(group);
    placed.push({ id: l.id, group, x, z, ground });
  }
  return { group: root, placed, waterMaterials, reservoirs };
}
