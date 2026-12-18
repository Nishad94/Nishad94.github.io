// Shared headless-browser launcher for verification scripts.
// Default is the machine's real GPU (ANGLE/D3D11 on Windows, Metal on macOS). Set DEV_GL (or PUNE_GL) = swiftshader, or pass { gl },
// to force software GL. If the hardware profile resolves to a software renderer, it falls back to SwiftShader automatically.
import { chromium } from '@playwright/test';
import { GL_PROFILES, SOFTWARE_RENDERER, profileOrder } from './gl-profiles.mjs';

export const NO_WEBGL = 'none';

// `launch` and `probe` are injectable so the fallback chain can be tested without a real browser.
export async function launchBrowser({
  gl = process.env.DEV_GL || process.env.PUNE_GL,
  names = profileOrder(gl),
  launch = args => chromium.launch({ args }),
  probe = rendererOf
} = {}) {
  const failures = [];
  for (const name of names) {
    let browser;
    try {
      browser = await launch(GL_PROFILES[name]);
      const renderer = await probe(browser);
      if (renderer === NO_WEBGL) throw new Error('no WebGL2 context');
      const software = SOFTWARE_RENDERER.test(renderer);
      // A "hardware" request that resolved to software GL means no usable GPU; try the next profile instead of crawling at 1-2 fps.
      if (name !== 'swiftshader' && software) throw new Error(`resolved to a software renderer (${renderer})`);
      return { browser, gl: name, renderer, software };
    } catch (e) {
      failures.push(`${name}: ${e.message}`);
      await browser?.close().catch(() => {});
    }
  }
  throw new Error(`no usable WebGL backend (${failures.join('; ')})`);
}

async function rendererOf(browser) {
  const page = await browser.newPage();
  try {
    return await page.evaluate(RENDERER_PROBE);
  } finally { await page.close(); }
}

// Runs inside the page, so it cannot reference NO_WEBGL; keep the 'none' literal in sync.
const RENDERER_PROBE = () => {
  const g = document.createElement('canvas').getContext('webgl2');
  const d = g?.getExtension('WEBGL_debug_renderer_info');
  return g ? String(d ? g.getParameter(d.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER)) : 'none';
};

