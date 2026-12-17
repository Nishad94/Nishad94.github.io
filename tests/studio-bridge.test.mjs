import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createOwnerGate } from '../scripts/studio-owner.mjs';
import { createCopilotBridge } from '../scripts/studio-copilot.mjs';
import { createRenderPool } from '../scripts/studio-render.mjs';

test('private streams require both local approval and the configured GitHub owner; logout revokes them', async t => {
  let gate;
  let owner = false;
  let signal;
  const server = createServer(async (req, res) => {
    const active = await gate(req, res, req.url, async () => JSON.parse(await Array.fromAsync(req).then(parts => Buffer.concat(parts))));
    if (active) {
      signal = active;
      res.end('private');
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const { port } = server.address();
  const origin = `http://127.0.0.1:${port}`;
  gate = createOwnerGate({ port, ownerId: '123', copilot: true,
    approve: async code => code === 'ABC12345', verify: async id => owner && id === '123' });
  const signIn = code => fetch(`${origin}/api/session`, {
    method: 'POST', headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify({ code, role: 'super_admin' })
  });
  for (const route of ['events', 'copilot', 'plan', 'live', 'agents', 'render-pool']) {
    assert.equal((await fetch(`${origin}/api/${route}`)).status, 401);
  }
  assert.equal((await signIn('ABC12345')).status, 403);
  owner = true;
  assert.equal((await signIn('00000000')).status, 403);
  const approved = await signIn('ABC12345');
  assert.equal(approved.status, 200);
  const header = approved.headers.get('set-cookie');
  assert.match(header, /HttpOnly; SameSite=Strict/);
  const cookie = header.split(';')[0];
  assert.equal((await fetch(`${origin}/api/live`, { headers: { cookie, origin: 'https://nishad.ai' } })).status, 403);
  assert.equal(await (await fetch(`${origin}/api/live`, { headers: { cookie } })).text(), 'private');
  await fetch(`${origin}/api/session`, { method: 'DELETE', headers: { cookie, origin } });
  assert.equal(signal.aborted, true);
  assert.equal((await fetch(`${origin}/api/live`, { headers: { cookie } })).status, 401);
});

test('Copilot streams only to its caller, restores completed exchanges per role, and clears on disk', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'studio-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const run = async (input, signal, emit) => {
    assert.match(input.specialist, /Signal designer/);
    assert.equal(input.history.length, 0);
    emit('Signal ');
    if (input.message === 'stop') throw new Error('interrupted');
    emit('ready');
    return 'Signal ready';
  };
  let handle = createCopilotBridge(dir, run);
  const server = createServer((req, res) => handle(req, res, {
    ownerSignal: new AbortController().signal, agents: [{ id: 'signals', name: 'Signal designer' }],
    readJson: async () => JSON.parse(Buffer.concat(await Array.fromAsync(req)))
  }));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const url = `http://127.0.0.1:${server.address().port}`;
  const post = body => fetch(url, { method: 'POST', body: JSON.stringify({ agentId: 'signals', ...body }) });
  assert.equal((await post({ agentId: 'unknown', prompt: 'Hi' })).status, 400);
  assert.match(await (await post({ prompt: 'stop' })).text(), /"error"/);
  const reply = await (await post({ prompt: 'Go' })).text();
  assert.match(reply, /"delta":"Signal "[\s\S]*"done":true/);
  handle = createCopilotBridge(dir, run);
  const { threads } = await (await fetch(url)).json();
  assert.deepEqual(threads.signals.map(m => m.content), ['Go', 'Signal ready']);
  await post({ clear: true });
  assert.deepEqual(await (await fetch(url)).json(), { threads: {} });
});

test('GPU broker refuses sandbox manifests, unapproved expense, oversized pools and invalid game context', async () => {
  const config = { region: 'us-test-1', stack: 'game', fleet: 'limited', enabled: true, hourly: '2.50', idle: '0.1', fees: '1' };
  const calls = [];
  const fleet = { Name: 'limited', State: 'STOPPED', FleetType: 'ON_DEMAND', StreamView: 'APP',
    InstanceType: 'stream.graphics.g6.xlarge', ComputeCapacityStatus: { Desired: 1, Available: 1 },
    MaxUserDurationInSeconds: 3600, IdleDisconnectTimeoutInSeconds: 900, DisconnectTimeoutInSeconds: 120 };
  const execute = async args => {
    calls.push(args);
    return args[0] === 'describe-fleets' ? { Fleets: [fleet] } :
      { StreamingURL: 'https://appstream2.us-test-1.aws.amazon.com/authenticate?parameters=synthetic' };
  };
  const broker = createRenderPool(config, execute);
  assert.equal((await createRenderPool({}, execute)({ action: 'start' })).status, 503);
  assert.equal((await broker({ tool: 'provision_subworld' })).status, 400);
  assert.equal((await broker({ action: 'start' })).status, 400);
  assert.equal((await broker({ action: 'invite', confirm: 'invite', code: 'https://example.org' })).status, 400);
  assert.equal(calls.length, 0);
  const code = 'nyc-28t5';
  const { body } = await broker({ action: 'quote', code });
  assert.equal(body.total, '3.50');
  const approval = { code, quoteId: body.quoteId, action: 'approve' };
  const invite = { ...approval, action: 'invite' };
  assert.equal((await broker(invite)).status, 403);
  assert.equal((await broker({ ...approval, code: 'sf-28t5' })).status, 403);
  assert.match((await broker(approval)).body.provider, /^https:\/\/console\.aws\.amazon\.com\//);
  assert.equal((await broker(approval)).status, 403);
  fleet.State = 'RUNNING';
  fleet.ComputeCapacityStatus.Desired = 4;
  assert.equal((await broker(invite)).status, 409);
  fleet.ComputeCapacityStatus.Desired = 1;
  assert.equal((await broker(invite)).status, 200);
  assert.deepEqual(calls.at(-1).slice(-4), ['--session-context', 'nyc-28t5', '--region', 'us-test-1']);
  assert.equal((await broker(invite)).status, 403);
  assert.ok(calls.every(args => ['describe-fleets', 'create-streaming-url'].includes(args[0])));
});
