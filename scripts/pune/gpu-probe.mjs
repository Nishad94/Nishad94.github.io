// Picks the fastest headless WebGL backend on this machine so browser verification does not default to slow software GL.
// Usage: node scripts/pune/gpu-probe.mjs [--json]
// Prints, per candidate flag set: the WebGL renderer string, a fill-rate benchmark (frames/s on a full-viewport shader) and launch time.
import { chromium } from '@playwright/test';

export const GL_PROFILES = Object.freeze({
  swiftshader: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  d3d11: ['--use-gl=angle', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'],
  warp: ['--use-gl=angle', '--use-angle=d3d11-warp', '--ignore-gpu-blocklist'],
  d3d12: ['--use-gl=angle', '--use-angle=d3d12', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu'],
  default: ['--ignore-gpu-blocklist'],
});

const BENCH = () => {
  const canvas = document.createElement('canvas');
  canvas.width = 1280; canvas.height = 800;
  const gl = canvas.getContext('webgl2');
  if (!gl) return { error: 'no webgl2' };
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const renderer = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const p = gl.createProgram();
  gl.attachShader(p, sh(gl.VERTEX_SHADER, '#version 300 es\nin vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'));
  gl.attachShader(p, sh(gl.FRAGMENT_SHADER, '#version 300 es\nprecision highp float;out vec4 o;uniform float t;void main(){vec2 u=gl_FragCoord.xy/800.;float v=0.;for(int i=0;i<48;i++){v+=sin(u.x*float(i)+t)*cos(u.y*float(i)-t);}o=vec4(vec3(v*.02+.5),1.);}'));
  gl.linkProgram(p); gl.useProgram(p);
  const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const tl = gl.getUniformLocation(p, 't');
  const px = new Uint8Array(4);
  const t0 = performance.now();
  let frames = 0;
  while (performance.now() - t0 < 2500) { gl.uniform1f(tl, frames * 0.01); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); frames++; }
  return { renderer, fps: +(frames / ((performance.now() - t0) / 1000)).toFixed(1) };
};

export async function probe(name, args) {
  const t0 = Date.now();
  let browser;
  try {
    browser = await chromium.launch({ args });
    const page = await browser.newPage();
    const result = await page.evaluate(BENCH);
    return { name, launchMs: Date.now() - t0, ...result };
  } catch (e) {
    return { name, error: String(e.message || e).split('\n')[0] };
  } finally {
    await browser?.close().catch(() => {});
  }
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}`) {
  const results = [];
  for (const [name, args] of Object.entries(GL_PROFILES)) results.push(await probe(name, args));
  if (process.argv.includes('--json')) console.log(JSON.stringify(results, null, 2));
  else for (const r of results) console.log(r.error ? `${r.name.padEnd(12)} ERROR ${r.error}` : `${r.name.padEnd(12)} ${String(r.fps).padStart(7)} fps  ${r.renderer}`);
}
