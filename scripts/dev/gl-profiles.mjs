// Chromium launch flags per WebGL backend, plus the platform default order. Pure data: safe to import from playwright.config.js.
// Why this exists: headless Chromium defaults to software GL (SwiftShader), ~39x slower than the GPU on the dev laptop
// (305 vs 7.8 fps fill-rate benchmark; see scripts/pune/DEVLOOP.md). Always prefer the real GPU for visual verification.
export const GL_PROFILES = Object.freeze({
  swiftshader: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  d3d11: ['--use-gl=angle', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'],
  metal: ['--use-gl=angle', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'],
  warp: ['--use-gl=angle', '--use-angle=d3d11-warp', '--ignore-gpu-blocklist'],
  d3d12: ['--use-gl=angle', '--use-angle=d3d12', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu'],
  default: ['--ignore-gpu-blocklist']
});

// Renderer strings that mean "no real GPU".
export const SOFTWARE_RENDERER = /swiftshader|basic render|llvmpipe|software/i;

const PLATFORM_DEFAULT = { win32: 'd3d11', darwin: 'metal' };

// Ordered list of profiles to try. A requested hardware profile always falls back to SwiftShader so CI without a GPU still runs.
export function profileOrder(requested, platform = process.platform) {
  const first = GL_PROFILES[requested] ? requested : (PLATFORM_DEFAULT[platform] || 'default');
  return first === 'swiftshader' ? ['swiftshader'] : [first, 'swiftshader'];
}
