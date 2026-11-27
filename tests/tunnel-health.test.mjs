import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

test('Windows tunnel recovery detects lost connectivity even while cloudflared is alive', { skip: process.platform !== 'win32' }, () => {
  const result = spawnSync(process.env.POWERSHELL || 'pwsh', [
    '-NoLogo', '-NoProfile', '-NonInteractive', '-File', 'tests/tunnel-health.test.ps1'
  ], { encoding: 'utf8', timeout: 20000 });
  assert.equal(result.status, 0, result.error?.message || result.stdout + result.stderr);
});
