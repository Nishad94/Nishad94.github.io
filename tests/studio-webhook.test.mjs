import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import worker from '../worker/studio-webhook.js';

const url = 'https://worker.example/studio/webhook_gh';
const secret = 'synthetic webhook test secret';
const payload = '{"zen": "Montréal 🌉", "sender":{"login":"not-for-storage"}}\n';
const headers = {
  'Content-Type': 'application/json; charset=utf-8',
  'X-GitHub-Hook-ID': '1234',
  'X-GitHub-Event': 'ping',
  'X-GitHub-Delivery': randomUUID(),
  'X-Hub-Signature-256': `sha256=${createHmac('sha256', secret).update(payload).digest('hex')}`
};

function request(overrides = {}, body = payload) {
  return new Request(url, { method: 'POST', headers: { ...headers, ...overrides }, body, duplex: 'half' });
}

function receiver(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec(readFileSync(new URL('../worker/studio-webhook.sql', import.meta.url), 'utf8'));
  const env = {
    GITHUB_HOOK_ID: '1234',
    GITHUB_WEBHOOK_SECRET: secret,
    RECEIPTS: {
      prepare: sql => ({ bind: (...args) => ({ run: () => db.prepare(sql).run(...args) }) })
    }
  };
  return { db, env };
}

test('signed ping stores only metadata and a redelivery preserves the first receipt', async t => {
  const { db, env } = receiver(t);
  const bytes = new TextEncoder().encode(payload);
  const stream = new ReadableStream({ start(controller) {
    controller.enqueue(bytes.slice(0, 14));
    controller.enqueue(bytes.slice(14));
    controller.close();
  } });
  assert.equal((await worker.fetch(request({}, stream), env)).status, 204);
  const receipts = db.prepare('SELECT * FROM github_receipts');
  const row = receipts.get();
  assert.deepEqual({ ...row }, {
    delivery_id: headers['X-GitHub-Delivery'], event_type: 'ping', received_at: new Date(row.received_at).toISOString()
  });
  assert.equal((await worker.fetch(request({ 'X-GitHub-Event': 'push' }), env)).status, 204);
  assert.deepEqual(receipts.all(), [row]);
  assert.equal((await worker.fetch(new Request(url), env)).status, 405);
  assert.equal((await worker.fetch(new Request(`${url}/receipts`), env)).status, 404);
});

test('missing, malformed, wrong-hook or tampered deliveries never write receipts', async t => {
  const { db, env } = receiver(t);
  const unsigned = request();
  unsigned.headers.delete('X-Hub-Signature-256');
  for (const req of [unsigned, request({ 'X-Hub-Signature-256': 'sha256=bad' }),
    request({ 'X-GitHub-Hook-ID': '9876' }), request({}, payload.trim())]) {
    assert.equal((await worker.fetch(req, env)).status, 401);
  }
  assert.equal((await worker.fetch(request({ 'Content-Type': 'text/plain' }), env)).status, 415);
  assert.equal((await worker.fetch(request({ 'X-GitHub-Delivery': 'invalid' }), env)).status, 400);
  assert.equal((await worker.fetch(request({ 'X-GitHub-Event': 'private text' }), env)).status, 400);
  assert.equal((await worker.fetch(request(), { ...env, GITHUB_WEBHOOK_SECRET: '' })).status, 503);
  assert.equal((await worker.fetch(request({}, new Uint8Array(25 * 1024 * 1024 + 1)), env)).status, 413);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM github_receipts').get().n, 0);
  db.exec('DROP TABLE github_receipts');
  assert.equal((await worker.fetch(request(), env)).status, 503);
});

test('receipt storage keeps the latest 1,000 unique deliveries in insertion order', async t => {
  const { db, env } = receiver(t);
  const insert = db.prepare('INSERT INTO github_receipts (delivery_id, event_type) VALUES (?, ?)');
  const first = randomUUID();
  insert.run(first, 'issues');
  for (let i = 1; i < 1000; i++) insert.run(randomUUID(), 'push');
  assert.equal((await worker.fetch(request({ 'X-GitHub-Event': 'check_run' }), env)).status, 204);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM github_receipts').get().n, 1000);
  assert.equal(db.prepare('SELECT * FROM github_receipts WHERE delivery_id = ?').get(first), undefined);
  assert.equal(db.prepare('SELECT event_type FROM github_receipts ORDER BY rowid DESC LIMIT 1').get().event_type, 'check_run');
});
