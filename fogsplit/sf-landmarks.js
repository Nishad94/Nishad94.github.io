import * as THREE from 'three';

const SUTRO = [-6.20, -1.75];
const ROW = [-2.80, -2.65];
const APPROACH = 0.35;
const TRAIL_LIFT = 0.008;
const WALK_LIFT = 0.012;

function random(seed) {
  return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
}

function surfaceTexture(kind, seed, rgb) {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = random(seed);
  const image = ctx.createImageData(size, size);
  const fields = [8, 32, 128].map(n => Float32Array.from({ length: n * n }, () => rng() - 0.5));
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let grit = (rng() - 0.5) * 18;
      for (let k = 0; k < fields.length; k++) {
        const n = 8 << (k * 2), step = size / n;
        const ix = (x / step) | 0, iy = (y / step) | 0;
        const u = (x % step) / step, v = (y % step) / step;
        const jx = (ix + 1) % n, jy = (iy + 1) % n;
        const a = fields[k][iy * n + ix] * (1 - u) + fields[k][iy * n + jx] * u;
        const b = fields[k][jy * n + ix] * (1 - u) + fields[k][jy * n + jx] * u;
        grit += (a * (1 - v) + b * v) * (28 - k * 7);
      }
      const i = (y * size + x) * 4;
      for (let c = 0; c < 3; c++) image.data[i + c] = rgb[c] + grit;
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  if (kind === 'concrete') {
    for (let i = 0; i < 90; i++) {
      const x = rng() * size, y = rng() * size, h = 12 + rng() * 155, w = 2 + rng() * 9;
      const drip = ctx.createLinearGradient(x, y, x, y + h);
      drip.addColorStop(0, i % 3 ? '#62533a35' : '#e9ddba64');
      drip.addColorStop(1, '#62533a00');
      ctx.fillStyle = drip;
      ctx.fillRect(x, y, w, h);
    }
    for (let y = 0; y < size; y += 256) {
      ctx.fillStyle = '#433f342e'; ctx.fillRect(0, y, size, 4);
      ctx.fillStyle = '#fffbe52e'; ctx.fillRect(0, y + 4, size, 2);
    }
  } else {
    const [cols, courses, joint] = kind === 'slate' ? [8, 16, 6] : kind === 'brick' ? [8, 16, 8] : [4, 8, 5];
    const w = size / cols, h = size / courses;
    for (let row = 0; row < courses; row++) {
      const y = row * h;
      for (let col = 0; col < cols; col++) {
        const x = (col - (row % 2) * 0.5) * w;
        const light = rng(), cut = kind === 'brick' ? '#c4b09b82' : '#302d2858';
        const top = `rgba(255,246,226,${0.05 + light * 0.15})`;
        const shade = `rgba(34,27,25,${0.025 + (1 - light) * 0.17})`;
        for (const xx of x < 0 ? [x, x + size] : [x]) {
          const face = ctx.createLinearGradient(xx, y, xx, y + h);
          face.addColorStop(0, top); face.addColorStop(1, shade);
          ctx.fillStyle = face; ctx.fillRect(xx, y, w, h);
          ctx.fillStyle = cut; ctx.fillRect(xx, y, w, joint); ctx.fillRect(xx, y, joint, h);
          ctx.fillStyle = '#fff6d64a'; ctx.fillRect(xx + joint, y + joint, w - joint, 2);
        }
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.userData.mapOwned = true;
  return tex;
}

function materials() {
  const mapped = (kind, seed, rgb, scale, roughness, bumpScale) => {
    const map = surfaceTexture(kind, seed, rgb);
    const mat = new THREE.MeshStandardMaterial({ map, bumpMap: map, bumpScale, roughness, vertexColors: true });
    mat.userData.uvScale = scale;
    return mat;
  };
  return {
    concrete: mapped('concrete', 231, [158, 150, 132], 3.4, 0.89, 0.004),
    stone: mapped('stone', 281, [213, 204, 184], 3.8, 0.77, 0.002),
    brick: mapped('brick', 291, [160, 101, 79], 3.3, 0.86, 0.0025),
    roof: mapped('slate', 301, [135, 133, 130], 4.3, 0.76, 0.002),
    glass: new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.23, metalness: 0.28, emissive: '#674827', emissiveIntensity: 0.12
    }),
    iron: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.46, metalness: 0.6 }),
    plants: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, side: THREE.DoubleSide })
  };
}

function batch(group) {
  const buffers = new Map(), color = new THREE.Color();
  return {
    face(mat, points, tint) {
      let b = buffers.get(mat);
      if (!b) buffers.set(mat, b = { positions: [], uvs: [], colors: [] });
      const [a, p, q] = points;
      const ux = p[0] - a[0], uy = p[1] - a[1], uz = p[2] - a[2];
      const vx = q[0] - a[0], vy = q[1] - a[1], vz = q[2] - a[2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const run = Math.hypot(nx, nz);
      const scale = mat.userData.uvScale ?? 1;
      color.set(tint ?? 0xffffff);
      const write = ([x, y, z]) => {
        b.positions.push(x, y, z);
        if (Math.abs(ny) >= run * 0.65) b.uvs.push(x * scale, -z * scale);
        else b.uvs.push((nz * x - nx * z) / run * scale, y * scale);
        b.colors.push(color.r, color.g, color.b);
      };
      for (let i = 1; i < points.length - 1; i++) {
        write(a); write(points[i]); write(points[i + 1]);
      }
    },
    finish() {
      for (const [mat, b] of buffers) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(b.positions, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uvs, 2));
        geo.setAttribute('color', new THREE.Float32BufferAttribute(b.colors, 3));
        geo.computeVertexNormals();
        const mesh = new THREE.Mesh(geo, mat);
        mesh.castShadow = mat.side !== THREE.DoubleSide;
        mesh.receiveShadow = true;
        group.add(mesh);
      }
    }
  };
}

function area(a, b, c) {
  return (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
}

function polygon(batch, mat, points, map, clockwise, tint) {
  const triangles = THREE.ShapeUtils.triangulateShape(points.map(([x, z]) => new THREE.Vector2(x, z)), []);
  for (const ids of triangles) {
    const [a, b, c] = ids.map(i => points[i]);
    batch.face(mat, ((area(a, b, c) < 0) === clockwise ? [a, b, c] : [a, c, b]).map(map), tint);
  }
}

function at(y, p, i) {
  return [p[0], typeof y === 'function' ? y(p[0], p[1], i) : y, p[1]];
}

// Footprints run counterclockwise in x/z so vertical sides face outward.
function skirt(batch, mat, low, high, bottom, top, tint) {
  for (let i = 0; i < low.length; i++) {
    const j = (i + 1) % low.length;
    batch.face(mat, [at(bottom, low[i], i), at(top, high[i], i), at(top, high[j], j), at(bottom, low[j], j)], tint);
  }
}

function prism(batch, mat, points, bottom, top, tint) {
  skirt(batch, mat, points, points, bottom, top, tint);
  polygon(batch, mat, points, p => at(top, p, points.indexOf(p)), true, tint);
}

function rect(x, z, w, d, bevel = 0) {
  const l = x - w / 2, r = x + w / 2, f = z + d / 2, b = z - d / 2;
  return bevel ? [[l + bevel, b], [r - bevel, b], [r, b + bevel], [r, f - bevel], [r - bevel, f], [l + bevel, f], [l, f - bevel], [l, b + bevel]]
    : [[l, b], [r, b], [r, f], [l, f]];
}

function box(batch, mat, x, y, z, w, h, d, tint, bevel) {
  prism(batch, mat, rect(x, z, w, d, bevel), y, y + h, tint);
}

function offsetLine(points, halfWidth) {
  return points.map(([x, z], i) => {
    const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)];
    const dx = b[0] - a[0], dz = b[1] - a[1], d = Math.hypot(dx, dz);
    return [[x + dz / d * halfWidth, z - dx / d * halfWidth], [x - dz / d * halfWidth, z + dx / d * halfWidth]];
  });
}

function walkStrip(batch, mat, stations, top, bottom, tint, sideTint) {
  for (let i = 1; i < stations.length; i++) {
    const [a, b, c] = stations[i - 1], [d, e, f] = stations[i];
    for (const quad of [[a, b, e, d], [b, c, f, e]]) {
      batch.face(mat, quad.map(p => at(top, p)), tint);
    }
    batch.face(mat, [at(bottom, a), at(top, a), at(top, d), at(bottom, d)], sideTint);
    batch.face(mat, [at(bottom, f), at(top, f), at(top, c), at(bottom, c)], sideTint);
  }
}

function subdivide(points, spacing) {
  const line = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / spacing));
    for (let j = 1; j < n; j++) line.push(a.map((v, k) => THREE.MathUtils.lerp(v, b[k], j / n)));
    line.push(b);
  }
  return line;
}

function stair(batch, mat, a, b, width, count, tint, broken = false) {
  const points = Array.from({ length: count + 1 }, (_, i) => [
    THREE.MathUtils.lerp(a[0], b[0], i / count), THREE.MathUtils.lerp(a[2], b[2], i / count)
  ]);
  const strip = offsetLine(points, width / 2);
  for (let i = 0; i < count; i++) {
    if (broken && i === 2) continue;
    const [p, q] = strip[i], [r, s] = strip[i + 1];
    const top = THREE.MathUtils.lerp(a[1], b[1], (a[1] < b[1] ? i + 1 : i) / count);
    const chip = broken && i % 2 ? 0.019 : 0.004;
    const cut = [p[0] + (q[0] - p[0]) * chip / width, p[1] + (q[1] - p[1]) * chip / width];
    const clipped = [p[0] + (r[0] - p[0]) * 0.50, p[1] + (r[1] - p[1]) * 0.50];
    prism(batch, mat, [cut, clipped, r, s, q], Math.min(a[1], b[1]) - 0.035, top, tint);
  }
}

function ring(x, z, radius, sides, angle = 0, aspect = 1) {
  return Array.from({ length: sides }, (_, i) => {
    const a = angle + i * Math.PI * 2 / sides;
    return [x + Math.cos(a) * radius, z + Math.sin(a) * radius * aspect];
  });
}

function turned(batch, mat, x, z, base, profile, sides, tint) {
  let last = ring(x, z, profile[0][1], sides);
  for (let i = 1; i < profile.length; i++) {
    const next = ring(x, z, profile[i][1], sides);
    skirt(batch, mat, last, next, base + profile[i - 1][0], base + profile[i][0], tint);
    last = next;
  }
  polygon(batch, mat, last, p => at(base + profile.at(-1)[0], p), true, tint);
}

function poolMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      time: { value: 0 },
      sun: { value: new THREE.Vector3(-0.62, 0.34, -0.71).normalize() },
      sky: { value: new THREE.Color('#8bb2c3') },
      horizon: { value: new THREE.Color('#d2ae87') },
      deep: { value: new THREE.Color('#183e41') },
      silt: { value: new THREE.Color('#7a7652') }
    }]),
    vertexShader: `
      attribute vec2 pool;
      varying vec2 vPool;
      varying vec3 vPos;
      #include <fog_pars_vertex>
      void main() {
        vPool = pool;
        vec4 world = modelMatrix * vec4(position, 1.0);
        vPos = world.xyz;
        vec4 mvPosition = viewMatrix * world;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: `
      uniform float time;
      uniform vec3 sun, sky, horizon, deep, silt;
      varying vec2 vPool;
      varying vec3 vPos;
      #include <fog_pars_fragment>

      vec2 wave(vec2 p, vec2 d, float k, float speed, float steepness) {
        return d * (steepness * cos(dot(d, p) * k - time * speed));
      }
      void main() {
        vec2 p = vPos.xz;
        vec2 grad = wave(p, vec2(.92,.39), 38., 1.25, .034)
                  + wave(p, vec2(-.36,.93), 61., 1.48, .029)
                  + wave(p, vec2(.51,-.86), 99., 1.82, .023)
                  + wave(p, vec2(.80,-.60), 167., 2.01, .016)
                  + wave(p, vec2(-.17,.98), 277., 2.38, .010)
                  + wave(p, vec2(.99,.13), 421., 2.75, .006);
        vec3 N = normalize(vec3(-grad.x, 1., -grad.y));
        vec3 V = normalize(cameraPosition - vPos);
        float nv = max(dot(N, V), 0.);
        float f = .02 + .98 * pow(1. - nv, 5.);
        vec3 absorb = exp(-vPool.y * vec3(38., 20., 16.) / max(nv, .28));
        vec3 body = mix(deep, silt, absorb);
        vec3 R = reflect(-V, N);
        vec3 reflected = mix(horizon, sky, smoothstep(-.08, .66, R.y));
        reflected *= mix(.52, 1., smoothstep(-.93, .05, -R.x));
        vec3 H = normalize(sun + V);
        float spec = max(dot(N, H), 0.);
        vec3 col = mix(body, reflected, f) + vec3(1., .73, .47)
          * (pow(spec, 155.) * .52 + pow(spec, 28.) * .035);
        gl_FragColor = vec4(col, smoothstep(0., .135, vPool.x) * .98);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `
  });
}

function poolGeometry(pools) {
  const vertices = [], values = [], indices = [];
  for (const { edge, center, y, depth } of pools) {
    const boundary = edge.flatMap((a, i) => {
      const b = edge[(i + 1) % edge.length];
      return [a.map((v, k) => 0.89 * v + 0.11 * b[k]), a.map((v, k) => 0.11 * v + 0.89 * b[k])];
    });
    const n = boundary.length, start = vertices.length / 3;
    const radii = [1, 0.94, 0.73, 0.42];
    for (const r of radii) {
      for (const [x, z] of boundary) {
        vertices.push(THREE.MathUtils.lerp(center[0], x, r), y, THREE.MathUtils.lerp(center[1], z, r));
        values.push(1 - r, 0.003 + (1 - r * r) * depth * (0.83 + 0.17 * Math.cos(x * 31 + z * 10)));
      }
    }
    const hub = vertices.length / 3;
    vertices.push(center[0], y, center[1]);
    values.push(1, depth);
    const tri = (a, b, c) => {
      const p = i => [vertices[i * 3], vertices[i * 3 + 2]];
      if (area(p(a), p(b), p(c)) < 0) indices.push(a, b, c);
      else indices.push(a, c, b);
    };
    for (let j = 0; j < n; j++) {
      for (let k = 0; k < radii.length - 1; k++) {
        const a = start + k * n + j, b = start + k * n + (j + 1) % n;
        tri(a, b, a + n); tri(b, b + n, a + n);
      }
      tri(hub, start + (radii.length - 1) * n + j, start + (radii.length - 1) * n + (j + 1) % n);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('pool', new THREE.Float32BufferAttribute(values, 2));
  geo.setIndex(indices);
  return geo;
}

function ruin(batch, mat, points, level, height, width, rng) {
  const line = subdivide(points, 0.040);
  const edge = offsetLine(line, width / 2);
  const top = line.map((_, i) => level + height * (i === 0 || i === line.length - 1 ? 0.48 + rng() * 0.29 : 0.72 + rng() * 0.38));
  const stain = level + 0.007;
  for (let i = 1; i < edge.length; i++) {
    const [a, b] = edge[i - 1], [c, d] = edge[i];
    const footprint = [a, c, d, b];
    const high = (x, z, k) => k === 0 || k === 3 ? top[i - 1] : top[i];
    skirt(batch, mat, footprint, footprint, -0.035, stain, '#8d9062');
    prism(batch, mat, footprint, stain, high, i % 4 === 1 ? '#c2b4a0' : '#ded4c0');
  }
}

function stoneFragment(batch, mat, x, y, z, r, rng, tint) {
  const base = ring(x, z, r, 6, rng() * 3, 0.74).map(([px, pz]) => [
    THREE.MathUtils.lerp(x, px, 0.7 + rng() * 0.45), THREE.MathUtils.lerp(z, pz, 0.7 + rng() * 0.45)
  ]);
  const cap = base.map(([px, pz]) => [THREE.MathUtils.lerp(x + r * 0.18, px, 0.52), THREE.MathUtils.lerp(z, pz, 0.63)]);
  const top = y + r * (0.48 + rng() * 0.4);
  skirt(batch, mat, base, cap, y - r * 0.42, top, tint);
  polygon(batch, mat, cap, p => at(top, p), true, tint);
}

function scrub(batch, mat, x, y, z, scale, rng, count) {
  for (let j = 0; j < count; j++) {
    const a = rng() * Math.PI * 2;
    const r = scale * rng() * 0.48, h = scale * (0.35 + 0.65 * rng()), w = h * (0.09 + rng() * 0.10);
    const dx = Math.cos(a), dz = Math.sin(a), bx = x + dx * r, bz = z + dz * r;
    const tint = ['#4d522f', '#5c6a39', '#777847', '#9b975b'][j % 4];
    batch.face(mat, [[bx - dz * w, y, bz + dx * w], [bx + dx * h * 0.35, y + h * 0.76, bz + dz * h * 0.35],
      [bx + dz * w, y, bz - dx * w]], tint);
    batch.face(mat, [[bx + dx * h * 0.35 - dz * w * 0.4, y + h * 0.71, bz + dz * h * 0.35 + dx * w * 0.4],
      [bx + dx * h * 0.72, y + h, bz + dz * h * 0.72],
      [bx + dx * h * 0.35 + dz * w * 0.4, y + h * 0.71, bz + dz * h * 0.35 - dx * w * 0.4]], tint);
  }
}

function makeSutro(group, m, ground, phone) {
  const b = batch(group), rng = random(6185);
  const pools = [
    { center: [-0.252, -0.045], depth: 0.053, edge: [
      [-0.437, -0.114], [-0.423, -0.285], [-0.309, -0.372], [-0.144, -0.360], [-0.070, -0.305],
      [-0.064, -0.172], [-0.106, -0.078], [-0.083, 0.164], [-0.132, 0.247], [-0.289, 0.286], [-0.400, 0.233]
    ] },
    { center: [0.058, -0.121], depth: 0.036, edge: [
      [-0.040, -0.083], [-0.033, -0.282], [0.078, -0.296], [0.155, -0.257],
      [0.183, -0.157], [0.143, -0.015], [0.064, 0.042], [-0.029, 0.026]
    ] },
    { center: [-0.348, 0.387], depth: 0.027, edge: [
      [-0.455, 0.385], [-0.422, 0.318], [-0.312, 0.332], [-0.251, 0.313], [-0.221, 0.372], [-0.261, 0.443],
      [-0.357, 0.471], [-0.442, 0.438]
    ] }
  ];
  for (const p of pools) p.y = Math.max(0.015, ...p.edge.map(([x, z]) => ground(x, z)), ground(...p.center)) + 0.010;
  const [main, upper, low] = pools;
  ruin(b, m.concrete, [[-0.424, 0.140], [-0.447, -0.119], [-0.433, -0.287], [-0.314, -0.381], [-0.146, -0.371]], main.y, 0.037, 0.025, rng);
  ruin(b, m.concrete, [[-0.131, -0.370], [-0.058, -0.308], [-0.051, -0.169], [-0.093, -0.077], [-0.082, 0.005]], main.y, 0.076, 0.028, rng);
  ruin(b, m.concrete, [[-0.404, 0.226], [-0.308, 0.286], [-0.201, 0.272]], main.y, 0.032, 0.024, rng);
  ruin(b, m.concrete, [[-0.150, 0.253], [-0.074, 0.185], [-0.082, 0.076]], main.y, 0.055, 0.026, rng);
  ruin(b, m.concrete, [[0.031, -0.298], [0.081, -0.308], [0.167, -0.265], [0.195, -0.155], [0.151, -0.011], [0.067, 0.048]],
    upper.y, 0.049, 0.022, rng);
  ruin(b, m.concrete, [[-0.456, 0.361], [-0.462, 0.436], [-0.357, 0.479], [-0.254, 0.449], [-0.211, 0.367]],
    low.y, 0.023, 0.017, rng);
  ruin(b, m.concrete, [[0.045, 0.174], [0.129, 0.171], [0.190, 0.122], [0.215, 0.071]], upper.y, 0.045, 0.022, rng);

  for (const [x, z, width, depth] of [[-0.350, -0.226, 0.061, 0.034], [-0.236, -0.225, 0.053, 0.032], [-0.129, -0.230, 0.042, 0.031]]) {
    box(b, m.concrete, x, main.y - 0.028, z, width, 0.041, depth, '#a6a28a', 0.006);
  }
  stair(b, m.concrete, [-0.108, main.y - 0.008, 0.055], [0.102, upper.y + 0.054, 0.109], 0.065, 8, '#bcb2a1', true);
  stair(b, m.concrete, [-0.171, low.y + 0.014, 0.353], [-0.067, main.y + 0.046, 0.284], 0.065, 7, '#c3b69e', true);
  stair(b, m.concrete, [0.216, upper.y + 0.005, -0.149], [0.275, ground(0.275, -0.054) + 0.035, -0.068], 0.063, 6, '#bfb7a5');

  const trail = subdivide([
    [0.415, -0.442], [0.285, -0.297], [0.304, -0.106], [0.288, 0.063],
    [0.316, 0.207], [APPROACH, APPROACH], [0.269, 0.488], [0.115, 0.533], [-0.096, 0.539], [-0.182, 0.512]
  ], 0.032);
  const sides = offsetLine(trail, 0.047);
  walkStrip(b, m.concrete, trail.map((p, i) => [sides[i][0], p, sides[i][1]]),
    (x, z) => ground(x, z) + TRAIL_LIFT, (x, z) => ground(x, z) - 0.017, '#c6b390', '#8f805a');

  for (let i = 0; i < (phone ? 25 : 56); i++) {
    const z = -0.43 + rng() * 0.95;
    const x = i % 3 ? -0.456 + rng() * 0.035 : -0.039 + rng() * 0.114;
    if (i % 3 === 0 && z < 0.21 && z > -0.32) continue;
    stoneFragment(b, m.concrete, x, Math.max(0.003, ground(x, z) - 0.006), z, 0.012 + rng() * 0.030, rng,
      ['#81887f', '#98938a', '#b9b4a1', '#8c8a73'][i % 4]);
  }
  for (let i = 0; i < (phone ? 19 : 46); i++) {
    const z = rng() * 1.08 - 0.52, x = 0.41 + rng() * 0.14;
    if (z > 0.25 && z < 0.46 && x < 0.434) continue;
    scrub(b, m.plants, x, ground(x, z) - 0.006, z, 0.028 + rng() * 0.041, rng, phone ? 7 : 12);
  }
  b.finish();
  const mat = poolMaterial();
  const water = new THREE.Mesh(poolGeometry(pools), mat);
  water.name = 'Sutro Baths · tidal basins';
  group.add(water);
  return mat.uniforms.time;
}

function profile(batch, mat, points, rear, front, tint) {
  polygon(batch, mat, points, ([x, y]) => [x, y, front], false, tint);
  for (let i = 0; i < points.length; i++) {
    const [x, y] = points[i], [xx, yy] = points[(i + 1) % points.length];
    batch.face(mat, [[x, y, rear], [xx, yy, rear], [xx, yy, front], [x, y, front]], tint);
  }
}

function opening(x, y, w, h, arch) {
  const x0 = x - w / 2, x1 = x + w / 2;
  if (!arch) return [[x0, y], [x1, y], [x1, y + h], [x0, y + h]];
  const spring = y + h - Math.min(w / 2, h * 0.42);
  return [[x0, y], [x1, y], ...Array.from({ length: 9 }, (_, i) => {
    const a = i / 8 * Math.PI;
    return [x + Math.cos(a) * w / 2, spring + Math.sin(a) * (y + h - spring)];
  })];
}

function windowBay(b, m, x, y, z, w, h, arch, tint, { door = false, warm = false } = {}) {
  const t = door ? 0.012 : 0.007;
  const inner = opening(x, y, w, h, arch), outer = opening(x, y - t, w + 2 * t, h + 2 * t, arch);
  profile(b, door ? m.iron : m.glass, inner, z, z + 0.002, door ? '#694537' : warm ? '#a67b4e' : '#334952');
  for (let i = 0; i < inner.length; i++) {
    const ja = (i + 1) % inner.length;
    const ringPiece = [outer[i], outer[ja], inner[ja], inner[i]];
    profile(b, m.stone, ringPiece, z, z + 0.012, i % 3 === 1 ? '#fff3d9' : tint);
  }
  if (arch) {
    const peak = y + h;
    profile(b, m.stone, [[x - t * 0.53, peak - 0.002], [x + t * 0.53, peak - 0.002],
      [x + t * 0.80, peak + t * 1.45], [x - t * 0.80, peak + t * 1.45]], z + 0.009, z + 0.016, '#fff3e1');
  }
  if (!door) {
    box(b, m.stone, x, y - 0.008, z + 0.006, w + 0.022, 0.006, 0.025, tint);
    box(b, m.iron, x, y, z + 0.005, 0.0035, h * 0.98, 0.006, '#89908b');
    box(b, m.iron, x, y + h * 0.57, z + 0.005, w, 0.0038, 0.006, '#979a90');
  } else {
    for (const dx of [-1, 1]) {
      box(b, m.stone, x + dx * w * 0.23, y + h * 0.60, z + 0.004, w * 0.25, h * 0.24, 0.006, '#716357');
      box(b, m.iron, x + dx * w * 0.12, y + h * 0.43, z + 0.008, 0.004, 0.011, 0.007, '#dfb473');
    }
  }
}

function belt(b, mat, x, z, w, d, y, tint) {
  box(b, mat, x, y, z, w - 0.016, 0.010, d - 0.015, tint, 0.026);
  box(b, mat, x, y + 0.010, z, w, 0.012, d, tint, 0.028);
  box(b, mat, x, y + 0.022, z, w - 0.009, 0.006, d - 0.008, tint, 0.026);
}

function hip(b, mat, x, z, y, w, d, profile, color) {
  let last = rect(x, z, w, d, 0.028), bottom = y;
  for (const [dy, sx, sz] of profile) {
    const next = rect(x, z, w * sx, d * sz, 0.014);
    skirt(b, mat, last, next, bottom, y + dy, color);
    last = next; bottom = y + dy;
  }
  polygon(b, mat, last, p => at(bottom, p), true, color);
}

function gable(b, m, x, z, width, depth, eave, ridge, brick, color) {
  const l = x - width / 2, r = x + width / 2, f = z + depth / 2, a = z - depth / 2;
  const shape = [[l + 0.009, eave - 0.008], [r - 0.009, eave - 0.008], [x, ridge - 0.011]];
  profile(b, brick, shape, a + 0.006, f - 0.012, 0xffffff);
  polygon(b, brick, shape, ([px, y]) => [px, y, a + 0.006], true, 0xffffff);
  b.face(m.roof, [[l, eave, a], [l, eave, f], [x, ridge, f], [x, ridge, a]], color);
  b.face(m.roof, [[x, ridge, a], [x, ridge, f], [r, eave, f], [r, eave, a]], color);
  profile(b, m.stone, [[l, eave - 0.008], [x, ridge - 0.008], [x, ridge + 0.002], [l, eave + 0.002]], f - 0.012, f + 0.001, '#d8c7ac');
  profile(b, m.stone, [[x, ridge - 0.008], [r, eave - 0.008], [r, eave + 0.002], [x, ridge + 0.002]], f - 0.012, f + 0.001, '#d8c7ac');
}

function flank(b, x, z, side) {
  return { face: (mat, points, tint) => b.face(mat, points.map(([u, y, v]) => [x + side * v, y, z - side * u]), tint) };
}

function chimney(b, m, x, y, z, h) {
  box(b, m.brick, x, y, z, 0.050, h, 0.046, '#c6a388', 0.003);
  box(b, m.stone, x, y + h - 0.012, z, 0.061, 0.012, 0.056, '#c3b4a0', 0.004);
  for (const dx of [-0.012, 0.012]) {
    turned(b, m.concrete, x + dx, z, y + h, [[0, 0.010], [0.014, 0.008], [0.018, 0.010]], 8, '#916b56');
  }
}

function mansion(b, m, spec, ground, phone) {
  const { x, w, front, depth, height, style } = spec;
  const z = front - depth / 2;
  const floor = Math.max(ground(x, -0.12), ground(x - w * 0.35, front), ground(x + w * 0.35, front)) + 0.035;
  const top = floor + height;
  const tint = style === 'villa' ? '#edddba' : '#f8ecda';
  const skin = style === 'tudor' ? m.brick : m.stone;
  const porch = front + 0.066;
  prism(b, m.stone, rect(x, z + 0.026, w + 0.033, depth + 0.060, 0.034), floor - 0.18, floor + 0.012, '#b4a188');
  prism(b, skin, rect(x, z, w, depth, 0.031), floor, top, tint);
  box(b, m.stone, x, floor - 0.027, porch - 0.021, 0.145, 0.030, 0.051, tint, 0.007);
  stair(b, m.stone, [x, ground(x, 0.245) + WALK_LIFT, 0.245], [x, floor + 0.003, porch - 0.035], 0.112, 7, '#d5c4a6');

  const centralZ = front + (style === 'tudor' ? 0.045 : 0.024);
  const projection = rect(x, front - 0.009, w * (style === 'tudor' ? 0.42 : 0.36), 2 * (centralZ - front + 0.009), 0.024);
  prism(b, skin, projection, floor, style === 'tudor' ? top - 0.053 : top, tint);
  const courses = [floor + 0.145, floor + 0.277];
  for (const y of courses) {
    box(b, m.stone, x, y, z, w + 0.010, 0.010, depth + 0.014, tint, 0.033);
    box(b, m.stone, x, y - 0.002, centralZ - 0.012, w * 0.39, 0.013, 0.032, tint, 0.009);
  }
  windowBay(b, m, x, floor + 0.010, centralZ, 0.067, 0.115, true, tint, { door: true });
  for (const d of [-1, 1]) {
    const xx = x + d * w * 0.29;
    for (let i = 0; i < 3; i++) {
      windowBay(b, m, xx, floor + 0.040 + i * 0.127, front, i === 2 ? 0.057 : 0.068, i === 2 ? 0.061 : 0.085,
        i === 0 || style === 'villa' && i === 1, tint, { warm: d < 0 && i === 1 || d > 0 && i === 2 });
    }
    const side = flank(b, x + d * w / 2, z, d);
    for (const bay of phone ? [0.072] : [0.090, -0.090]) {
      windowBay(side, m, d * bay, floor + 0.172, 0, 0.056, 0.078, style !== 'tudor', tint);
      windowBay(side, m, d * bay, floor + 0.301, 0, 0.052, 0.061, false, tint);
    }
    for (let i = 0; i < (phone ? 6 : 11); i++) {
      const y = floor + 0.016 + i * (height - 0.044) / (phone ? 6 : 11);
      box(b, m.stone, x + d * (w / 2 - 0.039), y, front - 0.002, i % 2 ? 0.022 : 0.035, 0.015, 0.013, tint);
    }
    if (style === 'french' || style === 'villa') {
      turned(b, m.stone, x + d * 0.064, centralZ + 0.011, floor + 0.003,
        [[0, 0.016], [0.011, 0.016], [0.015, 0.011], [0.093, 0.008], [0.112, 0.009], [0.117, 0.016], [0.126, 0.015]],
        10, '#fcf0da');
    } else {
      box(b, m.stone, x + d * 0.057, floor + 0.147, centralZ - 0.002, 0.012, 0.113, 0.018, tint, 0.002);
    }
  }
  windowBay(b, m, x, floor + 0.171, centralZ, 0.078, 0.085, style === 'french', tint, { warm: true });
  if (style !== 'tudor') {
    windowBay(b, m, x, floor + 0.305, centralZ, 0.064, 0.061, style === 'villa', tint);
    box(b, m.stone, x, floor + 0.131, centralZ + 0.019, 0.173, 0.016, 0.056, tint, 0.012);
    for (let i = -2; i <= 2; i++) {
      turned(b, m.stone, x + i * 0.028, centralZ + 0.039, floor + 0.147,
        [[0, 0.007], [0.010, 0.006], [0.017, 0.004], [0.025, 0.006]], 7, tint);
    }
    box(b, m.stone, x, floor + 0.172, centralZ + 0.039, 0.153, 0.006, 0.014, tint);
  } else {
    const cap = rect(x, front + 0.016, 0.234, 0.122, 0.022);
    const inset = rect(x, front + 0.008, 0.173, 0.076, 0.015);
    skirt(b, m.roof, cap, inset, top - 0.060, top - 0.027, '#667785');
    polygon(b, m.roof, inset, p => at(top - 0.027, p), true, '#667785');
  }

  belt(b, m.stone, x, z, w + 0.060, depth + 0.063, top - 0.008, tint);
  if (style === 'french') {
    hip(b, m.roof, x, z, top + 0.019, w + 0.054, depth + 0.054, [[0.119, 0.79, 0.66], [0.154, 0.54, 0.40]], '#697b8e');
    for (const dx of [-0.148, 0, 0.148]) {
      const dz = front + 0.011, y = top + 0.052;
      profile(b, m.stone, [[x + dx - 0.039, y - 0.008], [x + dx + 0.039, y - 0.008],
        [x + dx + 0.032, y + 0.055], [x + dx, y + 0.082], [x + dx - 0.032, y + 0.055]], dz - 0.106, dz, tint);
      windowBay(b, m, x + dx, y, dz, 0.037, 0.051, true, tint, { warm: dx === 0 });
      const l = x + dx - 0.042, r = x + dx + 0.042, mid = x + dx, rear = dz - 0.108, f = dz + 0.006;
      b.face(m.roof, [[l, y + 0.055, rear], [l, y + 0.055, f], [mid, y + 0.084, f], [mid, y + 0.084, rear]], '#8091a0');
      b.face(m.roof, [[mid, y + 0.084, rear], [mid, y + 0.084, f], [r, y + 0.055, f], [r, y + 0.055, rear]], '#8091a0');
    }
    chimney(b, m, x - 0.154, top + 0.063, z - 0.105, 0.114);
  } else if (style === 'tudor') {
    gable(b, m, x, z, w + 0.052, depth + 0.069, top + 0.018, top + 0.204, m.brick, '#67717a');
    gable(b, m, x + 0.114, z + 0.14, 0.235, 0.215, top + 0.015, top + 0.164, m.brick, '#67717a');
    windowBay(b, m, x + 0.114, top + 0.041, z + 0.2355, 0.043, 0.067, true, tint);
    chimney(b, m, x - 0.14, top + 0.063, z - 0.10, 0.155);
  } else {
    hip(b, m.roof, x, z, top + 0.016, w + 0.074, depth + 0.080, [[0.078, 0.48, 0.21], [0.094, 0.32, 0.11]], '#c18a6c');
    for (let i = -5; i <= 5; i++) {
      if (phone && i % 2) continue;
      box(b, m.stone, x + i * 0.043, top - 0.026, front + 0.014, 0.013, 0.019, 0.027, tint, 0.002);
    }
    chimney(b, m, x + 0.151, top + 0.047, z - 0.088, 0.071);
  }
}

function makeRow(group, m, ground, phone) {
  const b = batch(group);
  const path = subdivide([[-0.89, APPROACH], [APPROACH, APPROACH], [0.92, APPROACH]], 0.040);
  const walk = (x, z) => ground(x, z) + WALK_LIFT;
  const road = (x, z) => ground(x, z) + 0.004;
  walkStrip(b, m.stone, path.map(([x, z]) => [[x, z - 0.105], [x, z], [x, z + 0.092]]),
    walk, (x, z) => ground(x, z) - 0.027, '#a9a398', '#b8ab95');
  walkStrip(b, m.concrete, path.map(([x, z]) => [[x, z + 0.092], [x, z + 0.198], [x, z + 0.298]]),
    road, (x, z) => ground(x, z) - 0.022, '#636866', '#757568');
  walkStrip(b, m.stone, path.map(([x, z]) => [[x, z + 0.080], [x, z + 0.086], [x, z + 0.092]]),
    (x, z) => walk(x, z) + 0.002, road, '#d4c9b5', '#b6aa98');

  for (const spec of [
    { x: -0.604, w: 0.503, front: 0.046, depth: 0.404, height: 0.413, style: 'french' },
    { x: -0.014, w: 0.482, front: 0.063, depth: 0.421, height: 0.447, style: 'tudor' },
    { x: 0.602, w: 0.516, front: 0.054, depth: 0.436, height: 0.403, style: 'villa' }
  ]) mansion(b, m, spec, ground, phone);

  // Street-facing retaining garden walls are stepped at the three entries.
  const rng = random(3350);
  const sections = [[-0.86, -0.685], [-0.522, -0.10], [0.074, 0.515], [0.690, 0.883]];
  for (const [a, end] of sections) {
    const z = 0.218, n = Math.ceil((end - a) / 0.085);
    const base = x => ground(x, z) + 0.025;
    for (let i = 0; i < n; i++) {
      const l = THREE.MathUtils.lerp(a, end, i / n), r = THREE.MathUtils.lerp(a, end, (i + 1) / n), x = (l + r) / 2;
      const y = base(x);
      box(b, m.stone, x, y - 0.047, z, r - l, 0.047, 0.028, '#aaa18b');
      box(b, m.stone, x, y, z, r - l, 0.008, 0.040, '#e0d2b9');
      box(b, m.iron, x, y + 0.049, z, r - l, 0.005, 0.007, '#59645d');
      box(b, m.iron, x, y + 0.016, z, r - l, 0.004, 0.005, '#4c554c');
      for (let j = 1; j < (phone ? 4 : 6); j++) {
        const xx = THREE.MathUtils.lerp(l, r, j / (phone ? 4 : 6));
        box(b, m.iron, xx, y + 0.009, z, 0.0034, 0.041, 0.004, '#414c46');
      }
      for (let j = 0; j < (phone ? 1 : 3); j++) {
        const xx = THREE.MathUtils.lerp(l, r, rng()), zz = z - 0.027 - rng() * 0.025;
        scrub(b, m.plants, xx, ground(xx, zz) + 0.005, zz, 0.022 + rng() * 0.036, rng, phone ? 5 : 10);
      }
    }
    for (const x of [a, end]) {
      const y = base(x);
      box(b, m.stone, x, y - 0.033, z, 0.026, 0.095, 0.044, '#e0d2bc', 0.004);
      box(b, m.stone, x, y + 0.062, z, 0.038, 0.009, 0.050, '#eedcc0', 0.005);
    }
  }
  b.finish();
}

/**
 * Artistic approximations in SF world coordinates, with no terrain edits.
 * Dispose before the parent map group is cleared; this detaches and frees the slice.
 */
export function addSfLandmarks(parent, heightAt, { phone = false } = {}) {
  const root = new THREE.Group();
  root.name = 'SF landmark streetscape · artistic approximations';
  const m = materials();
  const place = (name, [x, z], build) => {
    const group = new THREE.Group();
    group.name = name;
    group.position.set(x, 0, z);
    root.add(group);
    return build(group, m, (dx, dz) => heightAt(x + dx, z + dz), phone);
  };
  const tideClock = place('Sutro Baths', SUTRO, makeSutro);
  place('Pacific Heights · Billionaires’ Row', ROW, makeRow);
  parent.add(root);

  let disposed = false;
  return {
    update(time) { tideClock.value = time % 4096; },
    dispose() {
      if (disposed) return;
      disposed = true;
      const unique = new Set(Object.values(m));
      root.traverse(obj => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) unique.add(obj.material);
      });
      for (const mat of unique) {
        mat.map?.dispose();
        mat.dispose();
      }
      root.removeFromParent();
      root.clear();
    }
  };
}
