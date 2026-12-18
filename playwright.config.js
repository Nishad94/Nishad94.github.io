import { defineConfig } from '@playwright/test';
import { GL_PROFILES } from './scripts/dev/gl-profiles.mjs';

// Opt-in: PLAYWRIGHT_GL=d3d11|metal|... runs the suite on the real GPU (unset keeps Playwright's default flags, i.e. CI behaviour).
const glArgs = GL_PROFILES[process.env.PLAYWRIGHT_GL] || [];

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.js',
  fullyParallel: true,
  workers: 3,
  projects: [
    { name: 'chromium', use: { browserName: 'chromium', launchOptions: { args: glArgs } }, grepInvert: /Firefox music report/ },
    { name: 'firefox', use: { browserName: 'firefox' }, grep: /Firefox music report/ }
  ],
  globalTeardown: './tests/cleanup-test-site.mjs',
  use: { baseURL: 'http://127.0.0.1:18765', headless: true },
  webServer: {
    command: `node tests/build-test-site.mjs && "${process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3')}" tests/serve.py 18765 .test-site`,
    url: 'http://127.0.0.1:18765',
    reuseExistingServer: false
  }
});
