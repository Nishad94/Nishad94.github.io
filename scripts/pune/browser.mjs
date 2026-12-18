// Shared headless-browser launcher for the Pune verification scripts.
// Default is the machine's real GPU through ANGLE/D3D11 (measured ~39x faster than SwiftShader here: scripts/pune/gpu-probe.mjs).
// Set PUNE_GL=swiftshader (or pass { gl }) to force software GL, e.g. in CI without a GPU. Falls back to SwiftShader automatically.
import { chromium } from '@playwright/test';
import { GL_PROFILES } from './gpu-probe.mjs';

const SOFTWARE = /swiftshader|basic render|llvmpipe|software/i;

export async function launchBrowser({ gl = process.env.PUNE_GL || 'd3d11' } = {}) {
  const profiles = [gl, ...(gl === 'swiftshader' ? [] : ['swiftshader'])];
  for (const name of profiles) {
    const browser = await chromium.launch({ args: GL_PROFILES[name] || GL_PROFILES.default });
    const renderer = await rendererOf(browser);
    // A "hardware" request that resolved to software GL means no usable GPU; try the next profile instead of crawling at 1-2 fps.
    if (name !== 'swiftshader' && SOFTWARE.test(renderer)) { await browser.close(); continue; }
    return { browser, gl: name, renderer, software: SOFTWARE.test(renderer) };
  }
  throw new Error('no WebGL backend available');
}

async function rendererOf(browser) {
  const page = await browser.newPage();
  try {
    return await page.evaluate(() => {
      const g = document.createElement('canvas').getContext('webgl2');
      const d = g?.getExtension('WEBGL_debug_renderer_info');
      return g ? String(d ? g.getParameter(d.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER)) : 'none';
    });
  } finally { await page.close(); }
}
