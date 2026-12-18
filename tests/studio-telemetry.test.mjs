import test from 'node:test';
import assert from 'node:assert/strict';
import { isValidAgentEntry, loadTelemetry, relativeAge, summarizeCatalog, summarizeMetrics, summarizeRelease, summarizeSkillsCatalog } from '../studio/timeline.js';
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
  const agents = [
    { id: 'review-0', name: 'Critic 0', category: 'review' },
    { id: 'craft-0', name: 'Crafter', category: 'craft' },
    { id: 'review-1', name: 'Critic 1', category: 'review' },
    { id: 'misc-0', name: 'Generalist' }
  ];
  assert.deepEqual(summarizeCatalog({ agents }), {
    total: 4, categories: [{ name: 'review', count: 2 }, { name: 'craft', count: 1 }, { name: 'other', count: 1 }]
  });
  assert.equal(summarizeCatalog({ count: 44 }), null);
  assert.equal(summarizeCatalog({ agents: [null] }), null);
  assert.equal(summarizeCatalog({ agents: ['bad'] }), null);
  assert.equal(summarizeCatalog({ agents: [[]] }), null);
  assert.equal(summarizeCatalog({ agents: [{ category: 'review' }] }), null);
  assert.equal(summarizeCatalog({ agents: [{ id: 'review-0', name: 'Critic 0', builtIn: 'true' }] }), null);
  assert.equal(summarizeCatalog({ agents: [{ id: 'review-0', name: 'Critic 0', category: 'review', starterPrompts: 'Hi' }] }), null);
  assert.equal(summarizeCatalog({ agents: [{ id: 'review-0', name: 'Critic 0', starterPrompts: ['Hi', 42] }] }), null);
});

test('isValidAgentEntry validates required fields and rejects malformed optional fields', () => {
  assert.equal(isValidAgentEntry({
    id: 'review-0', name: 'Critic 0', category: 'review', builtIn: true,
    starterPrompts: ['Hi'], factoryLayer: null, factoryCost: null
  }), true);
  assert.equal(isValidAgentEntry({ id: 'review-0', name: 'Critic 0' }), true);
  assert.equal(isValidAgentEntry(null), false);
  assert.equal(isValidAgentEntry([]), false);
  assert.equal(isValidAgentEntry({ id: '', name: 'Critic 0' }), false);
  assert.equal(isValidAgentEntry({ id: 'toString', name: 'Critic 0' }), false);
  assert.equal(isValidAgentEntry({ id: '__proto__', name: 'Critic 0' }), false);
  assert.equal(isValidAgentEntry({ id: 'review-0', name: '   ' }), false);
  assert.equal(isValidAgentEntry({ id: 'review-0', name: 'Critic 0', starterPrompts: 'Hi' }), false);
  assert.equal(isValidAgentEntry({ id: 'review-0', name: 'Critic 0', starterPrompts: null }), false);
  assert.equal(isValidAgentEntry({ id: 'review-0', name: 'Critic 0', starterPrompts: ['Hi', 42] }), false);
  assert.equal(isValidAgentEntry({ id: 'review-0', name: 'Critic 0', category: 123 }), false);
  assert.equal(isValidAgentEntry({ id: 'review-0', name: 'Critic 0', builtIn: 'true' }), false);
  assert.equal(isValidAgentEntry({ id: 'review-0', name: 'Critic 0', factoryLayer: '1' }), false);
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

test('summarizeSkillsCatalog validates entries and returns null instead of zero on failure', () => {
  assert.deepEqual(summarizeSkillsCatalog({ skills: [{ id: 'issue-tracking', name: 'issue-tracking' }, { id: 'pune', name: 'Pune' }] }), { total: 2 });
  assert.deepEqual(summarizeSkillsCatalog({ skills: [] }), { total: 0 });
  assert.equal(summarizeSkillsCatalog(null), null);
  assert.equal(summarizeSkillsCatalog([]), null);
  assert.equal(summarizeSkillsCatalog({ count: 3 }), null);
  assert.equal(summarizeSkillsCatalog({ skills: 'many' }), null);
  assert.equal(summarizeSkillsCatalog({ skills: [null] }), null);
  assert.equal(summarizeSkillsCatalog({ skills: [['issue-tracking']] }), null);
  assert.equal(summarizeSkillsCatalog({ skills: [{ id: '', name: 'x' }] }), null);
  assert.equal(summarizeSkillsCatalog({ skills: [{ id: '__proto__', name: 'x' }] }), null);
  assert.equal(summarizeSkillsCatalog({ skills: [{ id: 'ok', name: '  ' }] }), null);
  assert.equal(summarizeSkillsCatalog({ skills: [{ id: 'ok' }] }), null);
});

test('loadTelemetry fetches skills catalog independently of the agent catalog', async () => {
  let skillsOk = false;
  const fetchImpl = async url => {
    if (url === './data/agents-catalog.json') return { ok: true, json: async () => ({ agents: [{ id: 'a', name: 'A' }] }) };
    if (url === './data/skills-catalog.json') return skillsOk
      ? { ok: true, json: async () => ({ skills: [{ id: 's', name: 'S' }] }) }
      : { ok: false, status: 503 };
    throw new TypeError('network down');
  };
  const degraded = await loadTelemetry({ metricsUrl: '', fetchImpl, now: () => now });
  assert.equal(degraded.catalog.total, 1);
  assert.equal(degraded.skills, null);
  skillsOk = true;
  const recovered = await loadTelemetry({ metricsUrl: '', fetchImpl, now: () => now });
  assert.deepEqual(recovered.skills, { total: 1 });
  assert.equal(recovered.catalog.total, 1);
});
