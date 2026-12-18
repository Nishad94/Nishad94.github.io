import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { GL_PROFILES, SOFTWARE_RENDERER, profileOrder } from '../scripts/dev/gl-profiles.mjs';
import { resolveInside, startStaticServer } from '../scripts/dev/static-server.mjs';
import { parseArgs, VIEWPORTS } from '../scripts/dev/verify-page.mjs';

test('gl profiles: hardware requests always fall back to SwiftShader, software stays software, platform defaults differ', () => {
  assert.deepEqual(profileOrder('swiftshader', 'win32'), ['swiftshader']);
  assert.deepEqual(profileOrder(undefined, 'win32'), ['d3d11', 'swiftshader']);
  assert.deepEqual(profileOrder(undefined, 'darwin'), ['metal', 'swiftshader']);
  assert.deepEqual(profileOrder(undefined, 'linux'), ['default', 'swiftshader']);
  assert.deepEqual(profileOrder('warp', 'linux'), ['warp', 'swiftshader']);
  assert.deepEqual(profileOrder('not-a-profile', 'win32'), ['d3d11', 'swiftshader'], 'unknown names use the platform default');
  for (const flags of Object.values(GL_PROFILES)) assert.ok(Array.isArray(flags) && flags.every(f => f.startsWith('--')));
  assert.ok(SOFTWARE_RENDERER.test('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)'));
  assert.ok(SOFTWARE_RENDERER.test('ANGLE (Microsoft, Microsoft Basic Render Driver, D3D11)'));
  assert.ok(!SOFTWARE_RENDERER.test('ANGLE (Qualcomm, Qualcomm(R) Adreno(TM) X1-85 GPU, D3D11)'));
});

test('static server: serves files with MIME types, 404s, and refuses to leave root (including sibling-prefix paths)', async () => {
  const base = await mkdtemp(join(tmpdir(), 'dev-static-'));
  const root = join(base, 'site');
  await mkdir(join(root, 'app'), { recursive: true });
  await mkdir(join(base, 'site-secret'), { recursive: true });
  await writeFile(join(root, 'app', 'index.html'), '<h1>hi</h1>');
  await writeFile(join(root, 'app', 'm.js'), 'export default 1');
  await writeFile(join(base, 'site-secret', 'x.txt'), 'secret');
  assert.equal(resolveInside(root, '/app/m.js'), join(root, 'app', 'm.js'));
  assert.equal(resolveInside(root, '/../site-secret/x.txt'), null, 'sibling directory sharing the root prefix is outside root');
  assert.equal(resolveInside(root, '/%2e%2e/site-secret/x.txt'), null);
  assert.equal(resolveInside(root, '/a%00b'), null);
  assert.equal(resolveInside(root, '/%E0%A4%A'), null, 'malformed escapes are rejected, not thrown');
  const server = await startStaticServer({ root });
  try {
    const page = await fetch(`${server.base}/app/`);
    assert.equal(page.status, 200);
    assert.match(page.headers.get('content-type'), /text\/html/);
    assert.equal(page.headers.get('cache-control'), 'no-store');
    assert.equal(await page.text(), '<h1>hi</h1>');
    assert.match((await fetch(`${server.base}/app/m.js`)).headers.get('content-type'), /javascript/);
    assert.equal((await fetch(`${server.base}/missing.png`)).status, 404);
  } finally {
    await server.close();
    await rm(base, { recursive: true, force: true });
  }
});

test('playwright config: PLAYWRIGHT_GL is opt-in (unset leaves Chromium flags untouched, set adds the GPU profile)', async () => {
  const { createPlaywrightConfig } = await import('../playwright.config.js');
  const chromium = config => config.projects.find(p => p.name === 'chromium').use;
  assert.equal(chromium(createPlaywrightConfig(18765, {}, 'linux')).launchOptions, undefined);
  assert.equal(chromium(createPlaywrightConfig(18765, { PLAYWRIGHT_GL: 'nope' }, 'linux')).launchOptions, undefined);
  assert.deepEqual(chromium(createPlaywrightConfig(18765, { PLAYWRIGHT_GL: 'd3d11' }, 'win32')).launchOptions.args, GL_PROFILES.d3d11);
});

test('verify-page: argument parsing validates viewports and numbers and keeps defaults', () => {
  const d = parseArgs([]);
  assert.deepEqual(d.viewports, ['desktop', 'mobile']);
  assert.equal(d.path, '/');
  const o = parseArgs(['--path', '/fogsplit/#pune=low', '--viewports', 'mobile', '--ready', 'window.ok', '--timeout', '1000']);
  assert.deepEqual(o.viewports, ['mobile']);
  assert.equal(o.ready, 'window.ok');
  assert.equal(o.timeout, 1000);
  assert.throws(() => parseArgs(['--viewports', 'tablet']), /unknown viewport/);
  assert.throws(() => parseArgs(['--timeout', 'soon']), /numbers/);
  assert.throws(() => parseArgs(['--path']), /needs a value/);
  assert.throws(() => parseArgs(['--nope']), /unknown argument/);
  assert.ok(VIEWPORTS.mobile.isMobile && VIEWPORTS.mobile.hasTouch && !VIEWPORTS.desktop.isMobile);
});
