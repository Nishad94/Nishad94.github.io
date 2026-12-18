import { createServer } from 'node:net';
import { defineConfig } from '@playwright/test';
import { GL_PROFILES } from './scripts/dev/gl-profiles.mjs';

export const LOOPBACK_HOST = '127.0.0.1';

export function parsePlaywrightPort(rawValue) {
  if (rawValue === undefined || rawValue === null) return null;
  const trimmed = String(rawValue).trim();
  if (trimmed === '') return null;
  if (!/^(?:0|[1-9]\d*)$/.test(trimmed)) {
    throw new RangeError(`Invalid PLAYWRIGHT_PORT "${rawValue}": expected an integer between 0 and 65535.`);
  }
  const port = Number(trimmed);
  if (port > 65535) {
    throw new RangeError(`Invalid PLAYWRIGHT_PORT "${rawValue}": expected an integer between 0 and 65535.`);
  }
  return port;
}

export function allocateLoopbackPort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.unref();
    server.once('error', reject);
    server.listen({ host: LOOPBACK_HOST, port: 0, exclusive: true }, () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close(closeErr => {
        if (closeErr) return reject(closeErr);
        if (!port) return reject(new Error('Failed to allocate an ephemeral loopback port.'));
        resolve(port);
      });
    });
  });
}

export async function resolvePlaywrightPort(env = process.env, { cache = false } = {}) {
  const configured = parsePlaywrightPort(env.PLAYWRIGHT_PORT);
  const port = configured !== null && configured !== 0 ? configured : await allocateLoopbackPort();
  if (cache) env.PLAYWRIGHT_PORT = String(port);
  return port;
}

export function createPlaywrightConfig(port, env = process.env, platform = process.platform) {
  const validated = parsePlaywrightPort(port);
  if (validated === null || validated === 0) {
    throw new RangeError(`Invalid resolved Playwright port "${port}": expected an integer between 1 and 65535.`);
  }
  const baseURL = `http://${LOOPBACK_HOST}:${validated}`;
  const python = env.PYTHON || (platform === 'win32' ? 'python' : 'python3');
  // Opt-in: PLAYWRIGHT_GL=d3d11|metal|... runs Chromium on the real GPU; unset keeps Playwright's default flags (CI behaviour).
  const glArgs = GL_PROFILES[env.PLAYWRIGHT_GL] || [];
  return defineConfig({
    testDir: './tests',
    testMatch: '**/*.spec.js',
    fullyParallel: true,
    workers: 3,
    projects: [
      { name: 'chromium', use: { browserName: 'chromium', ...(glArgs.length ? { launchOptions: { args: glArgs } } : {}) }, grepInvert: /Firefox music report/ },
      { name: 'firefox', use: { browserName: 'firefox' }, grep: /Firefox music report/ }
    ],
    globalTeardown: './tests/cleanup-test-site.mjs',
    use: { baseURL, headless: true },
    webServer: {
      command: `node tests/build-test-site.mjs && "${python}" tests/serve.py ${validated} .test-site`,
      url: baseURL,
      reuseExistingServer: false
    }
  });
}

// Cache the resolved port in process.env so forked Playwright worker processes
// inherit the same baseURL as the main runner's webServer.
const port = await resolvePlaywrightPort(process.env, { cache: true });

export default createPlaywrightConfig(port);
