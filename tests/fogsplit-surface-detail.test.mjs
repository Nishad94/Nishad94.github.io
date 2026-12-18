import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DETAIL_TIERS,
  GROUND_DETAIL_CACHE_KEY,
  FOLIAGE_DETAIL_CACHE_KEY,
  DEFAULT_MAX_BACKING_PIXELS,
  DEFAULT_MAX_SAMPLE_PIXELS,
  OCTAVE_CHANNEL_GAINS,
  clampAnisotropy,
  computeEffectivePixelRatio,
  resolveDeviceDetailBudget,
  computeZoomLodWeights,
  computeOctaveCascadeWeights,
  transformNormalMat3,
  perturbSurfaceNormal,
  paintSeamlessGrassDetail,
  paintSeamlessLeafDetail,
  planFoliageCrownGeometryData,
  configureCrispTexture,
  createMultisampledComposerTarget,
  configureComposerSinglePassMsaa,
  syncRendererResolution,
  createSurfaceDetailController
} from '../fogsplit/surface-detail.js';

function createMockThree() {
  let textureCount = 0;
  let activeTextures = 0;
  let activeGeometries = 0;
  let activeMaterials = 0;
  let activeInstancedMeshes = 0;
  let instancedMeshDisposals = 0;

  class Vector4 {
    constructor(x = 0, y = 0, z = 0, w = 0) { this.set(x, y, z, w); }
    set(x, y, z, w) { this.x = x; this.y = y; this.z = z; this.w = w; return this; }
  }
  class Vector3 {
    constructor(x = 0, y = 0, z = 0) { this.set(x, y, z); }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  }
  class Euler {
    constructor(x = 0, y = 0, z = 0) { this.set(x, y, z); }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  }
  class Quaternion {
    setFromEuler(e) { this.euler = { ...e }; return this; }
  }
  class Matrix4 {
    compose(p, q, s) { this.p = { ...p }; this.q = q; this.s = { ...s }; return this; }
    clone() { return Object.assign(new Matrix4(), this); }
  }
  class Color {
    set(hex) { this.hex = hex; return this; }
    clone() { return Object.assign(new Color(), this); }
  }
  class BufferAttribute {
    constructor(array, itemSize) { this.array = array; this.itemSize = itemSize; this.count = array.length / itemSize; }
  }
  class BufferGeometry {
    constructor() { this.attributes = {}; this.disposed = false; activeGeometries++; }
    setAttribute(name, attr) { this.attributes[name] = attr; }
    setIndex(idx) { this.index = idx; }
    computeBoundingSphere() { this.boundingSphere = { radius: 1 }; }
    dispose() { if (!this.disposed) { this.disposed = true; activeGeometries--; } }
  }
  class CylinderGeometry extends BufferGeometry {
    constructor(...args) { super(); this.args = args; }
  }
  class MeshStandardMaterial {
    constructor(opts = {}) { Object.assign(this, opts); this.disposed = false; activeMaterials++; }
    onBeforeCompile() {}
    // Mirrors Three.js Material.prototype.customProgramCacheKey() which reads this.onBeforeCompile at call time.
    customProgramCacheKey() { return this.onBeforeCompile.toString(); }
    dispose() { if (!this.disposed) { this.disposed = true; activeMaterials--; } }
  }
  class DataTexture {
    constructor(data, width, height, format) {
      this.data = data; this.width = width; this.height = height; this.format = format;
      this.colorSpace = 'unset';
      this.disposed = false; textureCount++; activeTextures++;
    }
    dispose() { if (!this.disposed) { this.disposed = true; activeTextures--; } }
  }
  class WebGLRenderTarget {
    constructor(width, height, opts = {}) {
      this.width = width; this.height = height; this.opts = opts;
      this.samples = opts.samples || 0;
      this.depthBuffer = opts.depthBuffer !== false;
      this.stencilBuffer = Boolean(opts.stencilBuffer);
      this.disposed = false;
    }
    clone() { return new WebGLRenderTarget(this.width, this.height, { ...this.opts, samples: this.samples, depthBuffer: this.depthBuffer, stencilBuffer: this.stencilBuffer }); }
    dispose() { this.disposed = true; }
  }
  class Group {
    constructor() { this.children = []; }
    add(...items) { this.children.push(...items); }
  }
  class InstancedMesh {
    constructor(geometry, material, maxCount) {
      this.geometry = geometry;
      this.material = material;
      this.maxCount = maxCount;
      this.count = maxCount;
      this.matrices = [];
      this.colors = [];
      this.instanceMatrix = { needsUpdate: false };
      this.instanceColor = { needsUpdate: false };
      this.disposed = false;
      activeInstancedMeshes++;
    }
    setMatrixAt(i, m) { this.matrices[i] = m.clone(); }
    setColorAt(i, c) { this.colors[i] = c.clone(); }
    computeBoundingSphere() { this.boundingSphere = { radius: 1 }; }
    dispose() { if (!this.disposed) { this.disposed = true; activeInstancedMeshes--; instancedMeshDisposals++; } }
  }

  const THREE = {
    Vector4, Vector3, Euler, Quaternion, Matrix4, Color,
    BufferAttribute, BufferGeometry, CylinderGeometry,
    MeshStandardMaterial, DataTexture, WebGLRenderTarget, Group, InstancedMesh,
    RGBAFormat: 1023,
    HalfFloatType: 1016,
    RepeatWrapping: 1000,
    ClampToEdgeWrapping: 1001,
    LinearFilter: 1006,
    LinearMipmapLinearFilter: 1008,
    SRGBColorSpace: 'srgb',
    NoColorSpace: ''
  };
  return {
    THREE,
    counts: () => ({ textureCount, activeTextures, activeGeometries, activeMaterials, activeInstancedMeshes, instancedMeshDisposals })
  };
}

function sampleMeshStandardShader() {
  return {
    uniforms: {},
    vertexShader: '#include <common>\nvoid main() {\n#include <beginnormal_vertex>\n#include <begin_vertex>\n}',
    fragmentShader: '#include <common>\nvoid main() {\n#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <normal_fragment_maps>\n}'
  };
}

test('zoom LOD weights: fade cleanly to zero at city-wide overview and sharpen monotonically as camera zooms in', () => {
  const far = computeZoomLodWeights(26);
  assert.equal(far.macro, 0);
  assert.equal(far.mid, 0);
  assert.equal(far.micro, 0);
  assert.equal(far.foliageMid, 0);
  assert.equal(far.foliageMicro, 0);
  assert.equal(far.foliageClose, 0);
  assert.equal(far.detailScale, 0);

  const midAir = computeZoomLodWeights(12);
  const district = computeZoomLodWeights(4.0);
  const closeOrbit = computeZoomLodWeights(2.1);
  const street = computeZoomLodWeights(0.08);

  assert.ok(midAir.macro > 0.5 && midAir.micro === 0, 'mid-aerial wakes macro meadow variation without micro noise');
  assert.ok(district.mid > 0.9 && district.foliageMid > 0.9, 'district zoom (~Pune Junction) enables strong grass tuft & leaf detail');
  assert.ok(closeOrbit.micro > 0.7 && closeOrbit.foliageMicro > 0.7, 'close orbit activates fine grass blades & leaf micro-relief');
  assert.ok(street.micro === 1 && street.foliageMicro === 1 && street.foliageClose === 1 && street.detailScale === 1, 'street-level zoom holds full micro detail');
  assert.ok(street.zoomOctave > closeOrbit.zoomOctave && closeOrbit.zoomOctave > district.zoomOctave && district.zoomOctave > far.zoomOctave,
    'continuous zoomOctave climbs smoothly across aerial -> district -> close orbit -> street level');
  assert.equal(district.foliageClose, 0, 'close-up foliage octave stays off outside d < 1.8');
  assert.equal(closeOrbit.foliageClose, 0, 'close-up foliage octave stays off at d = 2.1');
  assert.ok(computeZoomLodWeights(0.8).foliageClose > 0.5 && street.foliageClose === 1, 'close-up foliage octave crossfades in smoothly without sliding frequencies');

  // Monotonic non-increasing overall detail envelope & micro cascades with increasing distance
  const distances = [0.05, 0.5, 1.5, 2.5, 4.0, 8.0, 14.0, 22.0, 30.0];
  for (let i = 1; i < distances.length; i++) {
    const prev = computeZoomLodWeights(distances[i - 1]);
    const curr = computeZoomLodWeights(distances[i]);
    assert.ok(curr.detailScale <= prev.detailScale + 1e-12, `detailScale must not rise from d=${distances[i - 1]} to ${distances[i]}`);
    assert.ok(curr.micro <= prev.micro + 1e-12, `micro must not rise from d=${distances[i - 1]} to ${distances[i]}`);
    assert.ok(curr.foliageMid <= prev.foliageMid + 1e-12);
    assert.ok(curr.foliageMicro <= prev.foliageMicro + 1e-12);
    assert.ok(curr.foliageClose <= prev.foliageClose + 1e-12);
  }

  // Non-finite / negative distance guards
  assert.equal(computeZoomLodWeights(NaN).detailScale, 0);
  assert.equal(computeZoomLodWeights(-5).detailScale, 0);
});

test('ground zoom-octave cascade: strictly C0/C1 continuous across integer octave boundaries (e.g. dist = 4)', () => {
  // Deterministic per-octave RGBA sample stand-in so any gain/AA mismatch produces an immediate jump
  const sampleAt = oct => [
    0.2 + ((oct * 0.23) % 0.7),
    0.15 + ((oct * 0.37) % 0.75),
    0.25 + ((oct * 0.19) % 0.65),
    0.1 + ((oct * 0.41) % 0.8)
  ];
  const evalAt = (dist, footprint) => {
    const lod = computeZoomLodWeights(dist);
    const terms = computeOctaveCascadeWeights(lod.zoomOctave, { zoomEnv: lod.detailScale, baseScale: 1.0, footprint });
    const rgba = [0, 0, 0, 0];
    let weightSum = 0;
    for (const { octave, weight } of terms) {
      const s = sampleAt(octave);
      for (let c = 0; c < 4; c++) rgba[c] += (s[c] - 0.5) * weight;
      weightSum += weight;
    }
    return {
      macroSig: rgba[0] * OCTAVE_CHANNEL_GAINS.macro,
      bladeSig: rgba[1] * OCTAVE_CHANNEL_GAINS.blade,
      grainSig: rgba[2] * OCTAVE_CHANNEL_GAINS.grain,
      hMix: rgba[3] * OCTAVE_CHANNEL_GAINS.height,
      weightSum
    };
  };

  // Camera distances 8, 4, 2, 1, 0.5 correspond to exact integer zoomOctave = 1, 2, 3, 4, 5
  const eps = 1e-4;
  for (const dist of [8, 4, 2, 1, 0.5]) {
    const footprint = dist * 0.015;
    const left = evalAt(dist + eps, footprint);
    const exact = evalAt(dist, footprint);
    const right = evalAt(dist - eps, footprint);
    for (const key of ['macroSig', 'bladeSig', 'grainSig', 'hMix', 'weightSum']) {
      assert.ok(Math.abs(left[key] - exact[key]) < 1e-4, `C0 left jump on ${key} at dist=${dist}: ${left[key]} vs ${exact[key]}`);
      assert.ok(Math.abs(right[key] - exact[key]) < 1e-4, `C0 right jump on ${key} at dist=${dist}: ${right[key]} vs ${exact[key]}`);
    }
  }

  // Verify zero slope kink across integer octave boundary when holding zoomEnv/footprint fixed (C1 endpoint smoothness)
  const h = 1e-4;
  const blendAt = oct => computeOctaveCascadeWeights(oct, { zoomEnv: 1, baseScale: 1, footprint: 0.02 })
    .reduce((acc, { octave, weight }) => acc + (sampleAt(octave)[3] - 0.5) * weight * OCTAVE_CHANNEL_GAINS.height, 0);
  const dLeft = (blendAt(2.0) - blendAt(2.0 - h)) / h;
  const dRight = (blendAt(2.0 + h) - blendAt(2.0)) / h;
  assert.ok(Math.abs(dLeft) < 1e-3 && Math.abs(dRight) < 1e-3, `expected C1 zero-kink derivatives at oct=2, got ${dLeft}, ${dRight}`);
});

test('device budgets, anisotropy clamping, and DPR resize cap protect mobile and 4K displays', () => {
  assert.equal(clampAnisotropy(16, 8), 8);
  assert.equal(clampAnisotropy(4, 16), 4);
  assert.equal(clampAnisotropy(0, 8), 1);
  assert.equal(clampAnisotropy(8, 0), 1);
  assert.equal(clampAnisotropy(NaN, NaN), 1);

  assert.equal(computeEffectivePixelRatio({ dpr: 3, maxDpr: 2.0, width: 1440, height: 900 }), 2.0);
  assert.equal(computeEffectivePixelRatio({ dpr: 1.5, maxDpr: 2.0, width: 390, height: 844 }), 1.5);
  // Ultrawide viewport at 2.5x DPR gets capped strictly <= 4K backing pixels without rounding up
  const capped = computeEffectivePixelRatio({ dpr: 2.5, maxDpr: 2.5, width: 3440, height: 1440 });
  assert.ok(capped < 2.5 && capped >= 1, `expected ultrawide DPR cap < 2.5, got ${capped}`);
  assert.ok(3440 * 1440 * capped * capped <= 3840 * 2160, 'ultrawide backing pixels must stay <= 4K budget');

  // >4K CSS viewports (e.g. 5120x2880 at DPR 1 = 14.7M px) scale below DPR 1 to honor the 8.3M backing-pixel budget
  const cap5k = computeEffectivePixelRatio({ dpr: 1, maxDpr: 2.0, width: 5120, height: 2880 });
  assert.equal(cap5k, 0.75);
  assert.ok(5120 * 2880 * cap5k * cap5k <= 3840 * 2160, '5K viewport must respect 8.3M backing-pixel cap');

  // Capped DPR must never round upward above maxPixels even when exact sqrt is just below a hundredth
  const nearHundredth = computeEffectivePixelRatio({ dpr: 2.0, maxDpr: 2.0, width: 2561, height: 1440 });
  assert.ok(2561 * 1440 * nearHundredth * nearHundredth <= DEFAULT_MAX_BACKING_PIXELS, `capped DPR ${nearHundredth} must not round upward past budget`);

  // MSAA sample-pixel budget keeps single-pass RGBA16F color memory <= 128 MB even on 4K & 5K viewports with 4x MSAA
  for (const [w, h, dpr, samples] of [
    [3840, 2160, 1, 4],
    [5120, 2880, 1, 4],
    [1920, 1080, 2.5, 4],
    [3440, 1440, 2, 4],
    [390, 844, 2, 2]
  ]) {
    const eff = computeEffectivePixelRatio({ dpr, maxDpr: 2.5, width: w, height: h, msaaSamples: samples });
    const backingPx = w * h * eff * eff;
    const colorSamplePx = backingPx * (samples + 1);
    assert.ok(colorSamplePx <= DEFAULT_MAX_SAMPLE_PIXELS, `${w}x${h}@${dpr}x ${samples}xMSAA exceeded sample-pixel cap: ${colorSamplePx}`);
    const rgba16fColorMiB = (colorSamplePx * 8) / (1024 * 1024);
    assert.ok(rgba16fColorMiB <= 123, `RGBA16F MSAA color target must stay <= 123 MiB (got ${rgba16fColorMiB.toFixed(1)} MiB)`);
  }
  // Standard 1440x900@1x and mobile 390x844@1.75x keep full DPR under the MSAA sample-pixel budget
  assert.equal(computeEffectivePixelRatio({ dpr: 1, maxDpr: 2.5, width: 1440, height: 900, msaaSamples: 4 }), 1);
  assert.equal(computeEffectivePixelRatio({ dpr: 2, maxDpr: 1.75, width: 390, height: 844, msaaSamples: 2 }), 1.75);

  const low = resolveDeviceDetailBudget({ quality: 'low', maxAnisotropy: 16, maxSamples: 8, isWebGL2: true });
  const lowCapped = resolveDeviceDetailBudget({ quality: 'low', maxAnisotropy: 4, maxSamples: 8, isWebGL2: true });
  const high = resolveDeviceDetailBudget({ quality: 'high', maxAnisotropy: 16, maxSamples: 8, isWebGL2: true });
  const gl1 = resolveDeviceDetailBudget({ quality: 'high', maxAnisotropy: 4, maxSamples: 8, isWebGL2: false });

  // Mobile/low tier cuts canopy geometry & MSAA while preserving full 512px detail texture sharpness and 8x anisotropy
  assert.equal(low.detailTexSize, 512);
  assert.equal(low.detailTexSize, DETAIL_TIERS.low.detailTexSize);
  assert.equal(low.anisotropy, 8, 'low tier preserves 8x anisotropy when hardware supports it');
  assert.equal(low.crownDetail, 'low', 'low tier saves mobile GPU budget via lighter crown geometry');
  assert.equal(low.msaaSamples, 2);
  assert.equal(lowCapped.anisotropy, 4, 'low tier still clamps to hardware max anisotropy');
  assert.equal(high.detailTexSize, DETAIL_TIERS.high.detailTexSize);
  assert.equal(high.anisotropy, 16);
  assert.equal(high.msaaSamples, 4);
  assert.equal(gl1.anisotropy, 4, 'clamped to hardware max anisotropy');
  assert.equal(gl1.msaaSamples, 0, 'WebGL1 disables MSAA render target samples');
});

test('normal perturbation is DPR-invariant and non-uniform instance scale uses inverse-transpose normals', () => {
  // DPR invariance: halving or scaling pixel footprint scales sx, sy, dhx, dhy identically -> identical perturbed normal
  const surfNorm = [0, 1, 0];
  const worldGradX = 28.0;
  const worldGradZ = -14.0;
  const worldHeightScale = 0.012;
  const atDpr = dpr => {
    const px = 0.002 / dpr;
    return perturbSurfaceNormal({
      sx: [px, 0, 0],
      sy: [0, 0, px],
      surfNorm,
      dhx: worldGradX * px,
      dhy: worldGradZ * px,
      worldHeightScale
    });
  };
  const n1 = atDpr(1);
  const n15 = atDpr(1.5);
  const n2 = atDpr(2);
  const n075 = atDpr(0.75);
  assert.ok(Math.abs(n1[0]) > 0.15, 'perturbed normal shows real relief tilt');
  for (const other of [n15, n2, n075]) {
    for (let c = 0; c < 3; c++) {
      assert.ok(Math.abs(other[c] - n1[c]) < 1e-12, `normal component ${c} must stay invariant across DPR: ${other[c]} vs ${n1[c]}`);
    }
  }

  // Non-uniform crown scale (sx=0.02, sy=0.06, sz=0.02): inverse-transpose tilts normal flatter (n_y / 3), opposite of raw M*n (n_y * 3)
  const diagCols = [[0.02, 0, 0], [0, 0.06, 0], [0, 0, 0.02]];
  const localN = [Math.SQRT1_2, Math.SQRT1_2, 0];
  const transformed = transformNormalMat3(diagCols, localN);
  const expectedLen = Math.hypot(localN[0] / 0.02, localN[1] / 0.06);
  const expected = [(localN[0] / 0.02) / expectedLen, (localN[1] / 0.06) / expectedLen, 0];
  assert.ok(Math.abs(transformed[0] - expected[0]) < 1e-12 && Math.abs(transformed[1] - expected[1]) < 1e-12);
  assert.ok(transformed[1] < localN[1], 'tall stretched crown must flatten normal Y (matching Three.js inverse-transpose)');
});

test('procedural seamless grass and leaf detail maps are deterministic, varied, and toroidally continuous', () => {
  const size = 64;
  const grassA = paintSeamlessGrassDetail(size, 202678);
  const grassB = paintSeamlessGrassDetail(size, 202678);
  assert.equal(grassA.length, size * size * 4);
  assert.deepEqual(grassA, grassB, 'grass detail generator must be deterministic');

  const leaf = paintSeamlessLeafDetail(size, 202699);
  assert.equal(leaf.length, size * size * 4);

  for (const [label, buf] of [['grass', grassA], ['leaf', leaf]]) {
    for (let ch = 0; ch < 4; ch++) {
      let min = 255, max = 0;
      for (let i = ch; i < buf.length; i += 4) {
        if (buf[i] < min) min = buf[i];
        if (buf[i] > max) max = buf[i];
      }
      assert.ok(max - min >= 40, `${label} channel ${ch} range ${min}..${max} should carry visible contrast`);
    }
  }

  // Toroidal macro continuity across the left/right seam (channel R of grass detail)
  let edgeDiffSum = 0;
  for (let y = 0; y < size; y++) {
    const left = grassA[(y * size + 0) * 4];
    const right = grassA[(y * size + (size - 1)) * 4];
    edgeDiffSum += Math.abs(left - right);
  }
  assert.ok(edgeDiffSum / size < 18, `expected smooth toroidal wrap seam, got mean diff ${(edgeDiffSum / size).toFixed(2)}`);
});

test('multi-lobe foliage crown geometry has valid finite buffers, unit normals, baked AO, and tiered triangle budgets', () => {
  const low = planFoliageCrownGeometryData('low');
  const med = planFoliageCrownGeometryData('medium');
  const high = planFoliageCrownGeometryData('high');

  assert.ok(low.lobeCount < med.lobeCount && med.lobeCount < high.lobeCount);
  assert.ok(low.triangleCount < med.triangleCount && med.triangleCount < high.triangleCount);
  assert.ok(high.triangleCount <= 260, `high crown triangle count ${high.triangleCount} stays mobile-conscious`);

  for (const crown of [low, med, high]) {
    const verts = crown.positions.length / 3;
    assert.equal(crown.normals.length, crown.positions.length);
    assert.equal(crown.colors.length, crown.positions.length);
    for (let i = 0; i < crown.positions.length; i++) {
      assert.ok(Number.isFinite(crown.positions[i]));
      assert.ok(Number.isFinite(crown.normals[i]));
      assert.ok(Number.isFinite(crown.colors[i]));
    }
    for (let v = 0; v < verts; v++) {
      const len = Math.hypot(crown.normals[v * 3], crown.normals[v * 3 + 1], crown.normals[v * 3 + 2]);
      assert.ok(Math.abs(len - 1) < 1e-4, `normal ${v} should be unit length (got ${len})`);
      assert.ok(crown.colors[v * 3] >= 0.5 && crown.colors[v * 3] <= 1.2, 'baked canopy AO stays in valid tint range');
    }
    for (const idx of crown.indices) assert.ok(idx < verts);
  }
});

test('controller: configures crisp textures, syncs resize DPR/MSAA, shares shaders, and disposes with zero leaks across map switches', () => {
  const { THREE, counts } = createMockThree();
  const calls = { dpr: [], size: [], compDpr: [], compSize: [], bloomSize: [], proj: 0 };
  const renderer = {
    capabilities: { isWebGL2: true, maxSamples: 4, getMaxAnisotropy: () => 8 },
    getPixelRatio: () => calls.dpr.at(-1) || 1,
    setPixelRatio: v => calls.dpr.push(v),
    setSize: (w, h, style) => calls.size.push([w, h, style])
  };
  const composer = {
    setPixelRatio: v => calls.compDpr.push(v),
    setSize: (w, h) => calls.compSize.push([w, h])
  };
  const bloomPass = { setSize: (w, h) => calls.bloomSize.push([w, h]) };
  const camera = { aspect: 1, updateProjectionMatrix: () => { calls.proj++; } };

  const ctrl = createSurfaceDetailController({ THREE, renderer, quality: 'high', width: 1440, height: 900, dpr: 2 });
  assert.equal(ctrl.budget.anisotropy, 8, 'clamps high tier 16x request to 8x hardware capability');
  assert.equal(ctrl.budget.msaaSamples, 4);

  // Single-pass MSAA configuration restricts MSAA + depth strictly to renderTarget2 (readBuffer) and disables terminal swap
  const baseRt = createMultisampledComposerTarget({ THREE, renderer, width: 1440, height: 900, samples: 0, depthBuffer: false });
  const clonedRt2 = baseRt.clone();
  const msaaComposer = {
    renderTarget1: baseRt,
    renderTarget2: clonedRt2,
    writeBuffer: baseRt,
    readBuffer: clonedRt2,
    setPixelRatio: v => calls.compDpr.push(v),
    setSize: (w, h) => calls.compSize.push([w, h])
  };
  const mockOutputPass = { needsSwap: true };
  const msaaRes = configureComposerSinglePassMsaa({
    THREE,
    composer: msaaComposer,
    renderer,
    outputPass: mockOutputPass,
    width: 1440,
    height: 900,
    samples: ctrl.budget.msaaSamples
  });
  assert.equal(clonedRt2.disposed, true, 'replaces and disposes initial cloned renderTarget2');
  assert.equal(msaaComposer.renderTarget1.samples, 0, 'writeBuffer remains single-sampled');
  assert.equal(msaaComposer.renderTarget1.depthBuffer, false, 'writeBuffer allocates no depth buffer');
  assert.equal(msaaComposer.renderTarget2, msaaRes.sceneTarget);
  assert.equal(msaaComposer.readBuffer, msaaRes.sceneTarget);
  assert.equal(msaaComposer.renderTarget2.samples, 4, 'only the scene pass target retains MSAA');
  assert.equal(msaaComposer.renderTarget2.depthBuffer, true);
  assert.equal(mockOutputPass.needsSwap, false, 'disables swap on terminal OutputPass so RenderPass always hits sceneTarget');

  // Resize across display DPR changes budgets backing pixels against 4x MSAA; composer owns bloomPass sizing (no CSS-pixel overwrite)
  const r1 = ctrl.syncViewport({ composer: msaaComposer, bloomPass, camera, width: 1440, height: 900, dpr: 1 });
  const r2 = ctrl.syncViewport({ composer: msaaComposer, bloomPass, camera, width: 1280, height: 720, dpr: 2.5 });
  const r3 = ctrl.syncViewport({ composer: msaaComposer, bloomPass, camera, width: 1920, height: 1080, dpr: 2.5 });
  assert.equal(r1.pixelRatio, 1);
  assert.equal(r2.pixelRatio, 1.86, '720p @ 2.5x with 4x MSAA caps to stay <= 16M color sample-pixels');
  assert.equal(r3.pixelRatio, 1.24, '1080p @ 2.5x with 4x MSAA caps to stay <= 16M color sample-pixels');
  assert.ok(r3.backingWidth * r3.backingHeight * (ctrl.budget.msaaSamples + 1) <= DEFAULT_MAX_SAMPLE_PIXELS);
  assert.deepEqual(calls.compDpr, [1, 1.86, 1.24]);
  assert.deepEqual(calls.compSize, [[1440, 900], [1280, 720], [1920, 1080]]);
  assert.deepEqual(calls.bloomSize, [], 'must not overwrite composer DPR-scaled bloomPass size with CSS pixels');
  assert.equal(calls.proj, 3);

  // Standalone bloomPass (without composer) receives exact DPR-scaled backing pixels (including >4K capped to DPR 0.75)
  const standaloneBloom = [];
  syncRendererResolution({ renderer, bloomPass: { setSize: (w, h) => standaloneBloom.push([w, h]) }, camera, width: 1440, height: 900, dpr: 2, maxDpr: 2 });
  syncRendererResolution({ renderer, bloomPass: { setSize: (w, h) => standaloneBloom.push([w, h]) }, camera, width: 5120, height: 2880, dpr: 1, maxDpr: 2 });
  assert.deepEqual(standaloneBloom, [[2880, 1800], [3840, 2160]]);

  // Texture helper applies trilinear mipmapping + hardware-clamped anisotropy, resets sRGB -> NoColorSpace ("") when srgb:false, and skips needsUpdate on unloaded async textures
  const asyncTex = { repeat: { set(x, y) { this.x = x; this.y = y; } } };
  configureCrispTexture(asyncTex, { THREE, anisotropy: 16, hardwareMaxAnisotropy: 8, repeatX: 4, repeatY: 4, srgb: true });
  assert.equal(asyncTex.generateMipmaps, true);
  assert.equal(asyncTex.minFilter, THREE.LinearMipmapLinearFilter);
  assert.equal(asyncTex.magFilter, THREE.LinearFilter);
  assert.equal(asyncTex.anisotropy, 8);
  assert.equal(asyncTex.colorSpace, THREE.SRGBColorSpace);
  assert.equal(asyncTex.needsUpdate, undefined, 'does not warn by setting needsUpdate before async image loads');

  // Reconfiguring an sRGB texture with srgb:false must reset colorSpace to THREE.NoColorSpace (even though NoColorSpace === "")
  configureCrispTexture(asyncTex, { THREE, srgb: false });
  assert.equal(asyncTex.colorSpace, THREE.NoColorSpace, 'srgb:false must clear SRGBColorSpace back to empty-string NoColorSpace');

  const readyTex = { image: { width: 64, height: 64 } };
  configureCrispTexture(readyTex, { THREE, anisotropy: 8, hardwareMaxAnisotropy: 8 });
  assert.equal(readyTex.needsUpdate, true, 'marks already-populated Canvas/DataTexture for GPU upload');

  // Regression: materials with Three.js's default customProgramCacheKey() and distinct onBeforeCompile hooks must get distinct cache keys
  const gHookA = new THREE.MeshStandardMaterial({ roughness: 0.9 });
  const gHookB = new THREE.MeshStandardMaterial({ roughness: 0.9 });
  gHookA.onBeforeCompile = s => { s.tag = 'ground-A'; };
  gHookB.onBeforeCompile = s => { s.tag = 'ground-B'; };
  ctrl.enhanceGroundMaterial(gHookA);
  ctrl.enhanceGroundMaterial(gHookB);
  assert.notEqual(gHookA.customProgramCacheKey(), gHookB.customProgramCacheKey(), 'distinct ground onBeforeCompile hooks must not collide');
  assert.ok(gHookA.customProgramCacheKey().endsWith(`|${GROUND_DETAIL_CACHE_KEY}`));
  gHookA.dispose();
  gHookB.dispose();

  const fHookA = new THREE.MeshStandardMaterial({ roughness: 0.85 });
  const fHookB = new THREE.MeshStandardMaterial({ roughness: 0.85 });
  fHookA.onBeforeCompile = s => { s.tag = 'foliage-A'; };
  fHookB.onBeforeCompile = s => { s.tag = 'foliage-B'; };
  ctrl.enhanceFoliageMaterial(fHookA);
  ctrl.enhanceFoliageMaterial(fHookB);
  assert.notEqual(fHookA.customProgramCacheKey(), fHookB.customProgramCacheKey(), 'distinct foliage onBeforeCompile hooks must not collide');
  assert.ok(fHookA.customProgramCacheKey().endsWith(`|${FOLIAGE_DETAIL_CACHE_KEY}`));
  // Two plain materials with identical default hooks still share a cache key
  const fPlainA = new THREE.MeshStandardMaterial({ roughness: 0.85 });
  const fPlainB = new THREE.MeshStandardMaterial({ roughness: 0.85 });
  ctrl.enhanceFoliageMaterial(fPlainA);
  ctrl.enhanceFoliageMaterial(fPlainB);
  assert.equal(fPlainA.customProgramCacheKey(), fPlainB.customProgramCacheKey());
  fHookA.dispose(); fHookB.dispose(); fPlainA.dispose(); fPlainB.dispose();

  // Cross-city GLB tree enhancement: enhances 'leaf' canopy materials, skips 'oak'/'timber' trunks, is idempotent, and uses modelMatrix[3].xz
  const barkMap = { image: { width: 128, height: 128 } };
  const barkMat = new THREE.MeshStandardMaterial({ name: 'oak', color: { r: 0.42, g: 0.26, b: 0.14 }, map: barkMap });
  const leafMat = new THREE.MeshStandardMaterial({ name: 'leaf', color: { r: 0.29, g: 0.45, b: 0.2 } });
  const mockGlbTree = {
    traverse(fn) {
      fn({ isMesh: true, name: 'cypress-tree-oak', material: barkMat });
      fn({ isMesh: true, name: 'cypress-tree-leaf', material: leafMat });
    }
  };
  assert.equal(ctrl.enhanceFoliageObject(mockGlbTree), 1, 'enhances only the leaf canopy material');
  assert.equal(ctrl.enhanceFoliageObject(mockGlbTree), 0, 'idempotent: does not double-enhance shared GLB materials');
  assert.equal(barkMat.userData?.sdFoliageEnhanced, undefined, 'trunk material is untouched');
  assert.equal(barkMap.anisotropy, 8, 'trunk texture receives crisp anisotropy configuration');
  assert.equal(leafMat.userData?.sdFoliageEnhanced, true);
  const glbShader = sampleMeshStandardShader();
  leafMat.onBeforeCompile(glbShader, renderer);
  assert.match(glbShader.vertexShader, /dot\(\s*modelMatrix\[3\]\.xz/, 'non-instanced GLB trees seed per-tree from modelMatrix[3].xz');
  assert.equal(glbShader.uniforms.uSdLeafMap.value.colorSpace, THREE.NoColorSpace, 'procedural DataTexture is explicitly tagged NoColorSpace');
  barkMat.dispose();
  leafMat.dispose();

  // Simulate repeated Pune -> SF -> NYC -> Pune map switches: shared detail textures are created ONCE and never leak!
  const treeData = Float32Array.from([
    0.5, 0.2, -0.3, 0.03, 0.06, 0.2,
    -1.2, 0.3, 0.8, 0.04, 0.09, 0.8
  ]);
  for (let cycle = 0; cycle < 4; cycle++) {
    let prevHookCalled = false;
    const groundMat = new THREE.MeshStandardMaterial({ roughness: 0.9 });
    groundMat.onBeforeCompile = () => { prevHookCalled = true; };
    ctrl.enhanceGroundMaterial(groundMat, { baseScale: cycle % 2 === 0 ? 1.0 : 0.5 });
    assert.ok(groundMat.customProgramCacheKey().includes('prevHookCalled'));
    assert.ok(groundMat.customProgramCacheKey().endsWith(`|${GROUND_DETAIL_CACHE_KEY}`));

    const gShader = sampleMeshStandardShader();
    groundMat.onBeforeCompile(gShader, renderer);
    assert.equal(prevHookCalled, true, 'existing onBeforeCompile hook is preserved');
    assert.ok(gShader.uniforms.uSdDetailMap.value, 'ground detail texture bound');
    assert.equal(gShader.uniforms.uSdDetailMap.value.colorSpace, THREE.NoColorSpace);
    assert.match(gShader.fragmentShader, /fwidth\( sdCoord \)/, 'Nyquist fwidth anti-aliasing injected');
    assert.match(gShader.fragmentShader, /sdPerturbNormal/, 'scale-invariant normal relief injected');
    // GLSL ES safety regressions: ascending smoothstep edges, uniform texture/derivative control flow, DPR-invariant derivatives, wet-roughness preservation
    assert.doesNotMatch(gShader.fragmentShader, /smoothstep\(\s*-0\.01\s*,\s*-0\.045/, 'water mask smoothstep edges must be ascending');
    assert.match(gShader.fragmentShader, /1\.0 - smoothstep\(\s*-0\.045,\s*-0\.01,\s*vSdWorldPos\.y\s*\)/);
    assert.match(gShader.fragmentShader, /if \(\s*uSdZoomWeights\.w > 0\.0\s*\)/, 'ground texture2D gated strictly on uniform');
    assert.match(gShader.fragmentShader, /\(\s*dhx \/ safePx\s*\)/, 'height derivative normalized by safePx for DPR invariance');
    assert.match(gShader.fragmentShader, /\(\s*dhy \/ safePx\s*\)/, 'height derivative normalized by safePx for DPR invariance');
    assert.doesNotMatch(gShader.fragmentShader, /if \(\s*sdBumpAmt >/, 'sdPerturbNormal called unconditionally');
    assert.doesNotMatch(gShader.fragmentShader, /if \(\s*px < 1e-7[\s\S]*?return surfNorm/, 'sdPerturbNormal has no early return before derivatives');
    assert.match(gShader.fragmentShader, /min\(\s*roughnessFactor,\s*0\.22\s*\)/, 'preserves wet base roughness below 0.22');

    const foliage = ctrl.createFoliageInstancedGroup({
      data: treeData,
      count: 2,
      stride: 6,
      greens: ['#234d28', '#3a6e38'],
      blossoms: ['#c94a2b'],
      blossomThreshold: 0.75,
      barks: ['#3d2c20', '#4a3526']
    });
    assert.equal(foliage.crownMesh.customProgramCacheKey, undefined);
    assert.ok(foliage.crownMesh.material.customProgramCacheKey().endsWith(`|${FOLIAGE_DETAIL_CACHE_KEY}`));
    assert.equal(foliage.crownMesh.count, 2);
    assert.equal(foliage.trunkMesh.count, 2);
    assert.equal(foliage.crownMesh.colors[0].hex, '#234d28', 'tint <= threshold uses monsoon green palette');
    assert.equal(foliage.crownMesh.colors[1].hex, '#c94a2b', 'tint > threshold uses Gulmohar blossom palette');
    assert.equal(foliage.trunkMesh.colors[0].hex, '#3d2c20', 'per-instance bark palette applied');
    assert.equal(foliage.trunkMesh.colors[1].hex, '#4a3526', 'per-instance bark palette alternates');

    const fShader = sampleMeshStandardShader();
    foliage.crownMesh.material.onBeforeCompile(fShader, renderer);
    assert.ok(fShader.uniforms.uSdLeafMap.value, 'leaf detail texture bound');
    assert.match(fShader.vertexShader, /sdTransformNormalMat3\(\s*mat3\(\s*instanceMatrix\s*\)/, 'inverse-transpose normal transform for non-uniform crown scale');
    assert.match(fShader.fragmentShader, /sdSampleLeafTriplanar/, 'triplanar foliage sampling injected');
    assert.match(fShader.fragmentShader, /if \(\s*uSdFoliageWeights\.x \+ uSdFoliageWeights\.y \+ uSdFoliageWeights\.z > 0\.0\s*\)/, 'foliage texture2D gated strictly on uniforms');
    assert.doesNotMatch(fShader.fragmentShader, /zoomBoost/, 'foliage sampling frequencies are strictly fixed (no sliding zoomBoost)');
    assert.doesNotMatch(fShader.fragmentShader, /wA > 0\.002 \?/, 'no per-pixel ternary around triplanar texture2D');
    assert.doesNotMatch(fShader.fragmentShader, /if \(\s*sdLeafBump >/, 'foliage sdPerturbNormal called unconditionally');

    // Camera zoom update mutates shared uniforms directly
    ctrl.update(2.2);
    assert.ok(gShader.uniforms.uSdZoomWeights.value.z > 0.7);
    assert.ok(gShader.uniforms.uSdZoomOctave.value > 2.5);
    assert.ok(fShader.uniforms.uSdFoliageWeights.value.y > 0.65);
    assert.equal(fShader.uniforms.uSdFoliageWeights.value.z, 0);
    ctrl.update(0.1);
    assert.equal(fShader.uniforms.uSdFoliageWeights.value.z, 1, 'street-level zoom enables fixed-frequency close-up foliage octave');

    // Simulate map switch teardown
    groundMat.dispose();
    foliage.dispose();
    foliage.dispose(); // idempotent
    assert.equal(foliage.crownMesh.disposed, true, 'crown InstancedMesh GPU instance buffers disposed');
    assert.equal(foliage.trunkMesh.disposed, true, 'trunk InstancedMesh GPU instance buffers disposed');
  }

  // Across all 4 map switches, only 2 shared detail textures were ever created and zero per-map geos/mats/instanced meshes leaked!
  assert.equal(counts().textureCount, 2);
  assert.equal(counts().activeTextures, 2);
  assert.equal(counts().activeGeometries, 0);
  assert.equal(counts().activeMaterials, 0);
  assert.equal(counts().activeInstancedMeshes, 0);
  assert.equal(counts().instancedMeshDisposals, 8, 'both crown and trunk InstancedMeshes disposed once per cycle');
  assert.equal(ctrl.getStats().activeDetailTextures, 2);

  // Full world dispose frees the 2 shared detail textures and is idempotent
  ctrl.dispose();
  ctrl.dispose();
  assert.equal(counts().activeTextures, 0);
  assert.equal(ctrl.getStats().activeDetailTextures, 0);
  assert.equal(ctrl.getStats().disposed, true);
});
