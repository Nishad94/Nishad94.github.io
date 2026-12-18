import { Buffer } from 'node:buffer';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { intake } from './review-data.js';
import { metrics } from './review-metrics.js';
import { sweep } from './review-queue.js';
import { enabled, MAX_JSON, runtime } from './review-runtime.js';

const MAX_BYTES = 25 * 1024 * 1024;
const DELIVERY_ID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export default {
  async scheduled(_event, env) { await sweep(env); },
  async fetch(request, env) {
    const url = new URL(request.url);
    if (['/healthz','/readyz','/metrics'].includes(url.pathname)) return metrics(request, env);
    if (url.pathname !== '/studio/webhook_gh') return new Response(null, { status: 404 });
    if (request.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } });
    if (!env.GITHUB_WEBHOOK_SECRET || !env.GITHUB_HOOK_ID || !env.RECEIPTS) {
      return new Response('Receiver not configured', { status: 503 });
    }

    const headers = request.headers;
    const signature = headers.get('X-Hub-Signature-256');
    if (headers.get('X-GitHub-Hook-ID') !== env.GITHUB_HOOK_ID || !/^sha256=[a-f0-9]{64}$/.test(signature)) {
      return new Response('Unauthorized', { status: 401 });
    }
    if (headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
      return new Response('Expected JSON', { status: 415 });
    }
    const delivery = headers.get('X-GitHub-Delivery');
    const event = headers.get('X-GitHub-Event');
    if (!delivery || !DELIVERY_ID.test(delivery) || !event || !/^[a-z][a-z0-9_]{0,63}$/.test(event)) {
      return new Response('Invalid delivery metadata', { status: 400 });
    }

    // GitHub signs the exact bytes, not the headers. Use a secret unique to this hook.
    // Only decode bounded bodies after verification. Larger deliveries use the API sweep.
    if (!request.body) return new Response('Missing payload', { status: 400 });
    const hmac = createHmac('sha256', env.GITHUB_WEBHOOK_SECRET);
    const chunks = [];
    let size = 0;
    for await (const chunk of request.body) {
      size += chunk.byteLength;
      if (size > MAX_BYTES) return new Response('Payload too large', { status: 413 });
      hmac.update(chunk);
      if (enabled(env) && size <= MAX_JSON) chunks.push(chunk);
    }
    if (!size) return new Response('Missing payload', { status: 400 });
    if (!timingSafeEqual(hmac.digest(), Buffer.from(signature.slice(7), 'hex'))) {
      return new Response('Unauthorized', { status: 401 });
    }

    const id = delivery.toLowerCase();
    const insert = 'INSERT INTO github_receipts (delivery_id, event_type) VALUES (?, ?)';
    try {
      if (enabled(env)) {
        // D1 batches are transactional. A duplicate fails the first statement,
        // so no head, job or counter can change, even on concurrent delivery.
        const batch = [env.RECEIPTS.prepare(insert).bind(id, event)];
        const ctx = runtime(env, Date.now(), batch);
        let payload;
        if (size <= MAX_JSON) {
          try { payload = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
          catch { return new Response('Invalid JSON', { status: 400 }); }
        }
        ctx.count('received');
        ctx.count(await intake(ctx, event, payload) ? 'accepted' : 'rejected');
        await ctx.flush();
        try {
          await env.RECEIPTS.batch(batch);
        } catch (error) {
          const receipt = await env.RECEIPTS.prepare('SELECT 1 FROM github_receipts WHERE delivery_id=?').bind(id).first();
          if (!receipt) throw error;
        }
      } else {
        await env.RECEIPTS.prepare(`${insert} ON CONFLICT(delivery_id) DO NOTHING`).bind(id, event).run();
      }
    } catch {
      return new Response('Receipt storage unavailable', { status: 503 });
    }
    return new Response(null, { status: 204 });
  }
};
