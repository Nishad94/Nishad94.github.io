import test from 'node:test';
import assert from 'node:assert/strict';
import { isValidAgentEntry, loadTelemetry, relativeAge, summarizeBoards, summarizeCatalog, summarizeMetrics, summarizeRelease, summarizeSkillsCatalog } from '../studio/timeline.js';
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
  assert.equal(result.boards, null);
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

test('summarizeBoards validates counts and returns null on unavailable or malformed snapshots', () => {
  const validByStatus = { 'in-progress': 17, ready: 0, 'needs-review': 3, blocked: 3, untriaged: 0 };
  assert.deepEqual(summarizeBoards({
    schema: 'nishad.studio-boards.v1',
    source: 'github-api',
    generated_at: '2026-12-18T06:00:00Z',
    summary: { open_total: 23, by_status: validByStatus }
  }), {
    open: 23,
    inProgress: 17,
    ready: 0,
    needsReview: 3,
    blocked: 3,
    untriaged: 0,
    generatedAt: '2026-12-18T06:00:00.000Z'
  });

  // Legitimate empty backlog (0 open issues) without unavailable marker is valid.
  assert.deepEqual(summarizeBoards({
    summary: {
      open_total: 0,
      by_status: { 'in-progress': 0, ready: 0, 'needs-review': 0, blocked: 0, untriaged: 0 }
    },
    generated_at: '<img src=x onerror=alert(1)>'
  }), {
    open: 0,
    inProgress: 0,
    ready: 0,
    needsReview: 0,
    blocked: 0,
    untriaged: 0,
    generatedAt: null
  });

  // Build-time unavailable snapshot must never report fabricated zeroes.
  assert.equal(summarizeBoards({
    schema: 'nishad.studio-boards.v1',
    source: 'unavailable',
    summary: {
      open_total: 0,
      by_status: { 'in-progress': 0, ready: 0, 'needs-review': 0, blocked: 0, untriaged: 0 }
    }
  }), null);

  assert.equal(summarizeBoards(null), null);
  assert.equal(summarizeBoards(undefined), null);
  assert.equal(summarizeBoards([]), null);
  assert.equal(summarizeBoards('boards'), null);
  assert.equal(summarizeBoards({ schema: 'other', summary: { open_total: 1, by_status: validByStatus } }), null);
  assert.equal(summarizeBoards({ source: 42, summary: { open_total: 1, by_status: validByStatus } }), null);
  assert.equal(summarizeBoards({ summary: null }), null);
  assert.equal(summarizeBoards({ summary: { open_total: 1, by_status: [] } }), null);

  // Missing required status keys must return null instead of defaulting to zero.
  for (const key of ['in-progress', 'ready', 'needs-review', 'blocked', 'untriaged']) {
    const partial = { ...validByStatus };
    delete partial[key];
    assert.equal(summarizeBoards({ summary: { open_total: 23, by_status: partial } }), null, `missing ${key}`);
  }

  // Inherited prototype properties must not satisfy required counts.
  const inheritedStatus = Object.create(validByStatus);
  assert.equal(summarizeBoards({ summary: { open_total: 23, by_status: inheritedStatus } }), null);

  // Non-integer, negative, non-finite, or wrong-typed counts must return null.
  for (const bad of [-1, 1.5, NaN, Infinity, -Infinity, '3', null, undefined, true, {}, [], Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(summarizeBoards({ summary: { open_total: bad, by_status: validByStatus } }), null);
    assert.equal(summarizeBoards({ summary: { open_total: 5, by_status: { ...validByStatus, blocked: bad } } }), null);
  }
});

test('loadTelemetry fetches boards snapshot independently of other telemetry sources', async () => {
  const validBoards = {
    schema: 'nishad.studio-boards.v1',
    source: 'github-api',
    generated_at: '2026-12-18T06:00:00.000Z',
    summary: {
      open_total: 23,
      by_status: { 'in-progress': 17, ready: 0, 'needs-review': 3, blocked: 3, untriaged: 0 }
    }
  };

  let boardsMode = 'down';
  let othersOk = true;
  const fetchImpl = async url => {
    if (url === './data/boards.json') {
      if (boardsMode === 'down') return { ok: false, status: 503 };
      if (boardsMode === 'malformed') return { ok: true, json: async () => ({ summary: { open_total: -1 } }) };
      if (boardsMode === 'unavailable') return { ok: true, json: async () => ({ ...validBoards, source: 'unavailable' }) };
      return { ok: true, json: async () => validBoards };
    }
    if (!othersOk) throw new TypeError('network down');
    if (url.startsWith('./data/releases.json')) return { ok: true, json: async () => ({ head, subject: 's', releases: [] }) };
    if (url === './data/agents-catalog.json') return { ok: true, json: async () => ({ agents: [{ id: 'a', name: 'A' }] }) };
    if (url === './data/skills-catalog.json') return { ok: true, json: async () => ({ skills: [{ id: 's', name: 'S' }] }) };
    throw new TypeError('unexpected url');
  };

  const down = await loadTelemetry({ metricsUrl: '', fetchImpl, now: () => now });
  assert.equal(down.boards, null);
  assert.equal(down.release.sha, 'aaaaaaa');
  assert.equal(down.catalog.total, 1);
  assert.equal(down.skills.total, 1);

  boardsMode = 'malformed';
  const malformed = await loadTelemetry({ metricsUrl: '', fetchImpl, now: () => now });
  assert.equal(malformed.boards, null);
  assert.equal(malformed.catalog.total, 1);

  boardsMode = 'unavailable';
  const unavailable = await loadTelemetry({ metricsUrl: '', fetchImpl, now: () => now });
  assert.equal(unavailable.boards, null);
  assert.equal(unavailable.catalog.total, 1);

  boardsMode = 'healthy';
  othersOk = false;
  const onlyBoards = await loadTelemetry({ metricsUrl: 'https://metrics.invalid/metrics', fetchImpl, now: () => now });
  assert.deepEqual(onlyBoards.boards, {
    open: 23,
    inProgress: 17,
    ready: 0,
    needsReview: 3,
    blocked: 3,
    untriaged: 0,
    generatedAt: '2026-12-18T06:00:00.000Z'
  });
  assert.equal(onlyBoards.release, null);
  assert.equal(onlyBoards.catalog, null);
  assert.equal(onlyBoards.skills, null);
  assert.equal(onlyBoards.metrics, null);
});
