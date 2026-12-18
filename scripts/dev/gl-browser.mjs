// Shared headless-browser launcher for verification scripts.
// Default is the machine's real GPU (ANGLE/D3D11 on Windows, Metal on macOS). Set DEV_GL (or PUNE_GL) = swiftshader, or pass { gl },
// to force software GL. If the hardware profile resolves to a software renderer, it falls back to SwiftShader automatically.
import { chromium } from '@playwright/test';
import { GL_PROFILES, SOFTWARE_RENDERER, profileOrder } from './gl-profiles.mjs';

export async function launchBrowser({ gl = process.env.DEV_GL || process.env.PUNE_GL } = {}) {
  for (const name of profileOrder(gl)) {
    const browser = await chromium.launch({ args: GL_PROFILES[name] });
    const renderer = await rendererOf(browser);
    const software = SOFTWARE_RENDERER.test(renderer);
    // A "hardware" request that resolved to software GL means no usable GPU; try the next profile instead of crawling at 1-2 fps.
    if (name !== 'swiftshader' && software) { await browser.close(); continue; }
    return { browser, gl: name, renderer, software };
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
