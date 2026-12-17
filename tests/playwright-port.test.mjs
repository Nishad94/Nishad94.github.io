import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import {
  LOOPBACK_HOST,
  parsePlaywrightPort,
  resolvePlaywrightPort,
  createPlaywrightConfig
} from '../playwright.config.js';

const execFileAsync = promisify(execFile);
const CONFIG_URL = pathToFileURL(resolve('playwright.config.js')).href;

function listenLoopback(port) {
  return new Promise((resolveListen, rejectListen) => {
    const server = createServer();
    server.once('error', rejectListen);
    server.listen({ host: LOOPBACK_HOST, port, exclusive: true }, () => resolveListen(server));
  });
}

function closeServer(server) {
  return new Promise((resolveClose, rejectClose) => {
    server.close(err => (err ? rejectClose(err) : resolveClose()));
  });
}

function loadConfigInChild(envOverrides = {}) {
  const env = { ...process.env };
  delete env.PLAYWRIGHT_PORT;
  for (const [key, value] of Object.entries(envOverrides)) {
    if (value === undefined) delete env[key];
    else env[key] = value;
  }
  const script = `
    import config from ${JSON.stringify(CONFIG_URL)};
    console.log(JSON.stringify({
      baseURL: config.use.baseURL,
      webServerUrl: config.webServer.url,
      webServerCommand: config.webServer.command,
      reuseExistingServer: config.webServer.reuseExistingServer,
      cachedPort: process.env.PLAYWRIGHT_PORT
    }));
  `;
  return execFileAsync(process.execPath, ['--input-type=module', '-e', script], { env });
}

test('parsePlaywrightPort accepts unset, 0, and 1..65535 and rejects invalid values', () => {
  assert.equal(parsePlaywrightPort(undefined), null);
  assert.equal(parsePlaywrightPort(null), null);
  assert.equal(parsePlaywrightPort(''), null);
  assert.equal(parsePlaywrightPort('   '), null);
  assert.equal(parsePlaywrightPort('0'), 0);
  assert.equal(parsePlaywrightPort('1'), 1);
  assert.equal(parsePlaywrightPort(' 18775 '), 18775);
  assert.equal(parsePlaywrightPort('65535'), 65535);

  for (const bad of ['-1', '65536', '99999', 'abc', '18765.5', '018765', '1e4', '18765 && echo pwn']) {
    assert.throws(() => parsePlaywrightPort(bad), RangeError, `expected RangeError for ${bad}`);
  }
});

test('explicit PLAYWRIGHT_PORT propagates consistently to baseURL, webServer.url, and serve.py', async () => {
  const env = { PLAYWRIGHT_PORT: '18775', PYTHON: 'custom-python' };
  const port = await resolvePlaywrightPort(env, { cache: true });
  assert.equal(port, 18775);
  assert.equal(env.PLAYWRIGHT_PORT, '18775');

  const config = createPlaywrightConfig(port, env, 'linux');
  assert.equal(config.use.baseURL, 'http://127.0.0.1:18775');
  assert.equal(config.webServer.url, 'http://127.0.0.1:18775');
  assert.equal(config.webServer.reuseExistingServer, false);
  assert.match(config.webServer.command, /"custom-python" tests\/serve\.py 18775 \.test-site$/);
});

test('auto-selected port caches in env so worker processes reuse the active webServer port', async () => {
  for (const initialEnv of [{}, { PLAYWRIGHT_PORT: '   ' }, { PLAYWRIGHT_PORT: '0' }]) {
    const env = { ...initialEnv };
    const runnerPort = await resolvePlaywrightPort(env, { cache: true });
    assert.ok(Number.isInteger(runnerPort) && runnerPort >= 1 && runnerPort <= 65535);
    assert.equal(env.PLAYWRIGHT_PORT, String(runnerPort));

    // Simulate webServer binding the chosen port before Playwright forks worker processes.
    const activeServer = await listenLoopback(runnerPort);
    try {
      const workerPort = await resolvePlaywrightPort(env, { cache: true });
      assert.equal(workerPort, runnerPort);
    } finally {
      await closeServer(activeServer);
    }
  }
});

test('two concurrent config loads allocate distinct free loopback ports without colliding', async () => {
  const [first, second] = await Promise.all([loadConfigInChild(), loadConfigInChild()]);
  const cfgA = JSON.parse(first.stdout);
  const cfgB = JSON.parse(second.stdout);

  assert.notEqual(cfgA.cachedPort, cfgB.cachedPort);
  for (const cfg of [cfgA, cfgB]) {
    const expectedUrl = `http://127.0.0.1:${cfg.cachedPort}`;
    assert.equal(cfg.baseURL, expectedUrl);
    assert.equal(cfg.webServerUrl, expectedUrl);
    assert.equal(cfg.reuseExistingServer, false);
    assert.match(cfg.webServerCommand, new RegExp(`tests/serve\\.py ${cfg.cachedPort} \\.test-site$`));
  }

  // Confirm both auto-selected ports can be bound simultaneously on 127.0.0.1.
  const serverA = await listenLoopback(Number(cfgA.cachedPort));
  const serverB = await listenLoopback(Number(cfgB.cachedPort));
  try {
    assert.notEqual(serverA.address().port, serverB.address().port);
    // A worker inheriting cfgA's cached env must still resolve cfgA's exact port while bound.
    const worker = await loadConfigInChild({ PLAYWRIGHT_PORT: cfgA.cachedPort });
    const workerCfg = JSON.parse(worker.stdout);
    assert.equal(workerCfg.baseURL, cfgA.baseURL);
  } finally {
    await Promise.all([closeServer(serverA), closeServer(serverB)]);
  }
});

test('playwright.config.js fails fast on invalid PLAYWRIGHT_PORT', async () => {
  await assert.rejects(
    () => loadConfigInChild({ PLAYWRIGHT_PORT: 'not-a-port' }),
    err => err.code !== 0 && /Invalid PLAYWRIGHT_PORT/.test(err.stderr)
  );
});
