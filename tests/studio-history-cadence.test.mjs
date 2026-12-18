import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeReleaseCadence } from '../studio/history.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;
const NOW = Date.parse('2026-12-18T12:00:00Z');

test('summarizeReleaseCadence returns honest Unavailable states with no fake zeros when no prod events exist', () => {
  const expected = {
    available: false,
    totalProd: 0,
    releases24h: null,
    releases7d: null,
    latestTs: null,
    latestIso: null,
    latestAgeMs: null,
    latestAgeLabel: 'Unavailable',
    freshness: 'Unavailable',
    medianIntervalMs: null,
    medianIntervalLabel: 'Unavailable'
  };

  assert.deepEqual(summarizeReleaseCadence([], NOW), expected);
  assert.deepEqual(summarizeReleaseCadence(null, NOW), expected);
  assert.deepEqual(summarizeReleaseCadence(undefined, NOW), expected);
  assert.deepEqual(summarizeReleaseCadence('not-an-array', NOW), expected);
  assert.deepEqual(summarizeReleaseCadence([
    { type: 'snapshot', ts: NOW - 5 * MINUTE },
    { ts: NOW - 10 * MINUTE },
    { type: 'prod', ts: NaN },
    { type: 'prod', ts: 0 },
    { type: 'prod', ts: -1000 },
    { type: 'prod', ts: 9e15 },
    { type: 'prod', ts: '2026-12-18T11:00:00Z' },
    null
  ], NOW), expected);
  assert.deepEqual(summarizeReleaseCadence([{ type: 'prod', ts: NOW - HOUR }], NaN), expected);
});

test('summarizeReleaseCadence handles a single prod release with Unavailable median interval', () => {
  const recent = summarizeReleaseCadence([{ type: 'prod', ts: NOW - 45 * MINUTE }], NOW);
  assert.equal(recent.available, true);
  assert.equal(recent.totalProd, 1);
  assert.equal(recent.releases24h, 1);
  assert.equal(recent.releases7d, 1);
  assert.equal(recent.latestTs, NOW - 45 * MINUTE);
  assert.equal(recent.latestIso, new Date(NOW - 45 * MINUTE).toISOString());
  assert.equal(recent.latestAgeMs, 45 * MINUTE);
  assert.equal(recent.latestAgeLabel, '45m ago');
  assert.equal(recent.freshness, 'Fresh');
  assert.equal(recent.medianIntervalMs, null);
  assert.equal(recent.medianIntervalLabel, 'Unavailable');

  const older = summarizeReleaseCadence([{ type: 'prod', ts: NOW - 3 * DAY }], NOW);
  assert.equal(older.available, true);
  assert.equal(older.releases24h, 0);
  assert.equal(older.releases7d, 1);
  assert.equal(older.latestAgeLabel, '3d ago');
  assert.equal(older.freshness, 'Quiet');
  assert.equal(older.medianIntervalMs, null);
  assert.equal(older.medianIntervalLabel, 'Unavailable');
});

test('summarizeReleaseCadence applies exact freshness thresholds and clamps minor clock skew', () => {
  const skewed = summarizeReleaseCadence([{ type: 'prod', ts: NOW + 5_000 }], NOW);
  assert.equal(skewed.latestAgeMs, 0);
  assert.equal(skewed.latestAgeLabel, 'just now');
  assert.equal(skewed.freshness, 'Fresh');

  const secondsAgo = summarizeReleaseCadence([{ type: 'prod', ts: NOW - 45_000 }], NOW);
  assert.equal(secondsAgo.latestAgeLabel, '45s ago');
  assert.equal(secondsAgo.freshness, 'Fresh');

  const at2h = summarizeReleaseCadence([{ type: 'prod', ts: NOW - 2 * HOUR }], NOW);
  assert.equal(at2h.latestAgeLabel, '2h ago');
  assert.equal(at2h.freshness, 'Fresh');

  const past2h = summarizeReleaseCadence([{ type: 'prod', ts: NOW - 2 * HOUR - 1 }], NOW);
  assert.equal(past2h.freshness, 'Steady');

  const at24h = summarizeReleaseCadence([{ type: 'prod', ts: NOW - DAY }], NOW);
  assert.equal(at24h.latestAgeLabel, '1d ago');
  assert.equal(at24h.freshness, 'Steady');

  const past24h = summarizeReleaseCadence([{ type: 'prod', ts: NOW - DAY - 1 }], NOW);
  assert.equal(past24h.freshness, 'Quiet');

  const multiDay = summarizeReleaseCadence([{ type: 'prod', ts: NOW - (2 * DAY + 6 * HOUR) }], NOW);
  assert.equal(multiDay.latestAgeLabel, '2d 6h ago');
  assert.equal(multiDay.freshness, 'Quiet');
});

test('summarizeReleaseCadence counts 24h and 7d window boundaries without mutating unsorted mixed input', () => {
  const input = [
    { type: 'prod', ts: NOW - DAY - 1 },
    { type: 'snapshot', ts: NOW - 5 * MINUTE },
    { type: 'prod', ts: NOW - WEEK },
    { type: 'prod', ts: NOW - 30 * MINUTE },
    { type: 'prod', ts: NOW - WEEK - 1 },
    { type: 'prod', ts: NOW - DAY }
  ];
  const snapshotOrder = input.map(item => item.ts);

  const summary = summarizeReleaseCadence(input, NOW);
  assert.deepEqual(input.map(item => item.ts), snapshotOrder, 'input events must not be mutated');
  assert.equal(summary.available, true);
  assert.equal(summary.totalProd, 5);
  assert.equal(summary.releases24h, 2);
  assert.equal(summary.releases7d, 4);
  assert.equal(summary.latestTs, NOW - 30 * MINUTE);
  assert.equal(summary.latestAgeLabel, '30m ago');
  assert.equal(summary.freshness, 'Fresh');
});

test('summarizeReleaseCadence computes exact median interval for odd and even consecutive gaps', () => {
  // 2 releases -> 1 interval (3h)
  const two = summarizeReleaseCadence([
    { type: 'prod', ts: NOW - 4 * HOUR },
    { type: 'prod', ts: NOW - 1 * HOUR }
  ], NOW);
  assert.equal(two.medianIntervalMs, 3 * HOUR);
  assert.equal(two.medianIntervalLabel, '3h');

  // 3 releases -> 2 intervals (1h, 4h) -> even median 2h 30m
  const three = summarizeReleaseCadence([
    { type: 'prod', ts: NOW - 6 * HOUR },
    { type: 'prod', ts: NOW - 5 * HOUR },
    { type: 'prod', ts: NOW - 1 * HOUR }
  ], NOW);
  assert.equal(three.medianIntervalMs, 2.5 * HOUR);
  assert.equal(three.medianIntervalLabel, '2h 30m');

  // 4 releases -> 3 intervals (1h, 1h, 10h) -> odd median 1h (resists outlier)
  const four = summarizeReleaseCadence([
    { type: 'prod', ts: NOW - 13 * HOUR },
    { type: 'prod', ts: NOW - 3 * HOUR },
    { type: 'prod', ts: NOW - 2 * HOUR },
    { type: 'prod', ts: NOW - 1 * HOUR }
  ], NOW);
  assert.equal(four.medianIntervalMs, 1 * HOUR);
  assert.equal(four.medianIntervalLabel, '1h');

  // 5 releases -> 4 intervals (30m, 2h, 4h, 48h) -> even median 3h
  const five = summarizeReleaseCadence([
    { type: 'prod', ts: NOW - 55 * HOUR },
    { type: 'prod', ts: NOW - 7 * HOUR },
    { type: 'prod', ts: NOW - 3 * HOUR },
    { type: 'prod', ts: NOW - 1 * HOUR },
    { type: 'prod', ts: NOW - 30 * MINUTE }
  ], NOW);
  assert.equal(five.medianIntervalMs, 3 * HOUR);
  assert.equal(five.medianIntervalLabel, '3h');
});
