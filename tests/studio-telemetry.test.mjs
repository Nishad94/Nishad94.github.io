import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTelemetry, relativeAge, summarizeCatalog, summarizeMetrics, summarizeRelease } from '../studio/timeline.js';
import { metricsFixture } from './inference-metrics-fixture.mjs';

const head = 'a'.repeat(40);
const olderHead = 'c'.repeat(40);
const now = Date.parse('2026-12-18T00:00:00Z');

test('summarizeRelease returns short SHA, ISO time and relative age for matching head', () => {
  const ts = now - 3 * 3600000;
  const newerTs = now - 3600000;
  assert.deepEqual(summarizeRelease({ head, subject: 'Ship it', releases: [{ head, ts }] }, now),
    { sha: 'aaaaaaa', subject: 'Ship it', deployedAt: new Date(ts).toISOString(), age: '3h ago' });
  assert.deepEqual(summarizeRelease({
    head,
    subject: 'Matched non-first entry',
    releases: [{ head: olderHead, ts: newerTs }, { head, ts }]
  }, now), { sha: 'aaaaaaa', subject: 'Matched non-first entry', deployedAt: new Date(ts).toISOString(), age: '3h ago' });
  assert.deepEqual(summarizeRelease({
    head,
    subject: 'Mismatched head',
    releases: [{ head: olderHead, ts: newerTs }]
  }, now), { sha: 'aaaaaaa', subject: 'Mismatched head', deployedAt: null, age: null });
  assert.deepEqual(summarizeRelease({ head, subject: 'Missing event head', releases: [{ ts }] }, now),
    { sha: 'aaaaaaa', subject: 'Missing event head', deployedAt: null, age: null });
  assert.equal(summarizeRelease({ head, subject: 'x', releases: [] }, now).deployedAt, null);
  assert.equal(summarizeRelease({ head: 'not-a-sha', releases: [] }, now), null);
  assert.equal(relativeAge(now - 90000, now), '1m ago');
});

test('summarizeCatalog counts agents by category, largest first', () => {
  const agents = [{ category: 'review' }, { category: 'craft' }, { category: 'review' }, {}];
  assert.deepEqual(summarizeCatalog({ agents }), {
    total: 4, categories: [{ name: 'review', count: 2 }, { name: 'craft', count: 1 }, { name: 'other', count: 1 }]
  });
  assert.equal(summarizeCatalog({ count: 44 }), null);
  assert.equal(summarizeCatalog({ agents: [null] }), null);
  assert.equal(summarizeCatalog({ agents: ['bad'] }), null);
  assert.equal(summarizeCatalog({ agents: [[]] }), null);
});

test('summarizeMetrics keeps missing values null instead of zero', () => {
  assert.deepEqual(summarizeMetrics(metricsFixture()),
    { availability: 100, gateway: true, model: true, latencyMs: 100, active: 0, waiting: 0 });
  assert.deepEqual(summarizeMetrics({ schema: 'nishad.inference-operations.v1', services: {} }),
    { availability: null, gateway: null, model: null, latencyMs: null, active: null, waiting: null });
  assert.equal(summarizeMetrics({ schema: 'other' }), null);
});

test('loadTelemetry isolates failures per source', async () => {
  const fetchImpl = async url => {
    if (url.startsWith('./data/releases.json')) return { ok: true, json: async () => ({ head, subject: 's', releases: [] }) };
    if (url === './data/agents-catalog.json') return { ok: false, status: 503 };
    throw new TypeError('network down');
  };
  const result = await loadTelemetry({ metricsUrl: 'https://metrics.invalid/metrics', fetchImpl, now: () => now });
  assert.equal(result.release.sha, 'aaaaaaa');
  assert.equal(result.catalog, null);
  assert.equal(result.metrics, null);
  assert.equal(result.checkedAt, now);

  const disabled = await loadTelemetry({ metricsUrl: '', fetchImpl, now: () => now });
  assert.equal(disabled.metrics, null);
});
