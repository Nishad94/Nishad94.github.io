// Multi-phase load tracker with an honest ETA. Pure logic (no DOM, injectable clock) so it is unit-testable.
//
// Weights are bytes when known (manifest sizes) or relative work units otherwise. The ETA is a RANGE derived from a rolling
// throughput window. When there is not enough evidence (too early, too few samples, stalled, or unknown total) the tracker
// reports `mode: 'indeterminate'` instead of inventing a number.

const WINDOW_MS = 6000;
const MIN_ELAPSED_MS = 1200;
const MIN_SAMPLES = 4;
const STALL_MS = 4500;

export function createLoadTracker({ phases, now = () => performance.now() }) {
  const state = phases.map(p => ({
    id: p.id, label: p.label, weight: Math.max(0, p.weight ?? 0), unknownWeight: !(p.weight > 0),
    done: 0, status: 'pending', error: null
  }));
  const samples = [];
  let startedAt = null;
  let lastProgressAt = null;
  let cancelled = false;

  const byId = id => state.find(p => p.id === id);
  const totalWeight = () => state.reduce((s, p) => s + p.weight, 0);
  const doneWeight = () => state.reduce((s, p) => s + Math.min(p.done, p.weight), 0);

  function sample() {
    const t = now();
    const d = doneWeight();
    const last = samples[samples.length - 1];
    if (!last || d !== last.d) {
      samples.push({ t, d });
      lastProgressAt = t;
    }
    while (samples.length > 2 && t - samples[0].t > WINDOW_MS) samples.shift();
  }

  return {
    start() {
      startedAt = now();
      lastProgressAt = startedAt;
      samples.length = 0;
      samples.push({ t: startedAt, d: 0 });
    },
    begin(id, { weight } = {}) {
      const p = byId(id);
      if (!p) return;
      p.status = 'active';
      if (weight > 0) { p.weight = weight; p.unknownWeight = false; }
    },
    // loaded is in the phase's own weight unit; total (optional) lets a streaming response correct its weight.
    report(id, loaded, total) {
      const p = byId(id);
      if (!p || p.status === 'done') return;
      p.status = 'active';
      if (total > 0 && total !== p.weight) { p.weight = total; p.unknownWeight = false; }
      p.done = Math.max(p.done, Math.min(loaded, p.weight || loaded));
      sample();
    },
    complete(id) {
      const p = byId(id);
      if (!p) return;
      p.status = 'done';
      p.done = p.weight;
      sample();
    },
    fail(id, error) {
      const p = byId(id);
      if (p) { p.status = 'failed'; p.error = String(error?.message || error); }
    },
    cancel() { cancelled = true; },
    isCancelled: () => cancelled,
    snapshot() {
      const t = now();
      const total = totalWeight();
      const done = doneWeight();
      const failed = state.find(p => p.status === 'failed');
      const allDone = state.every(p => p.status === 'done');
      const elapsedMs = startedAt == null ? 0 : t - startedAt;
      const knownAll = state.every(p => !p.unknownWeight);
      const fraction = allDone ? 1 : total > 0 ? Math.min(0.995, done / total) : 0;

      let mode = 'indeterminate';
      let eta = null;
      let reason = 'estimating';
      if (failed) reason = 'failed';
      else if (cancelled) reason = 'cancelled';
      else if (allDone) { mode = 'determinate'; reason = 'done'; }
      else if (!knownAll) reason = 'unknown-size';
      else if (elapsedMs < MIN_ELAPSED_MS || samples.length < MIN_SAMPLES) reason = 'estimating';
      else if (t - lastProgressAt > STALL_MS) reason = 'stalled';
      else {
        const first = samples[0], last = samples[samples.length - 1];
        const dt = (last.t - first.t) / 1000;
        const rate = dt > 0 ? (last.d - first.d) / dt : 0;
        if (rate > 0) {
          mode = 'determinate';
          reason = 'eta';
          const remaining = Math.max(0, total - done);
          // Spread grows when the recent rate is jittery (few samples) — never claim a tighter range than the evidence.
          const jitter = Math.min(0.6, 0.25 + 4 / samples.length * 0.05);
          const mid = (remaining / rate) * 1000; // rate is units/second, ETA is milliseconds
          eta = { minMs: Math.round(mid * (1 - jitter)), maxMs: Math.round(mid * (1 + jitter) + 400), ratePerSec: rate };
        }
      }
      if (mode === 'determinate' && !eta && !allDone) mode = 'indeterminate';

      return {
        fraction, mode, reason, eta, elapsedMs, cancelled,
        failed: failed ? { id: failed.id, message: failed.error } : null,
        phases: state.map(p => ({
          id: p.id, label: p.label, status: p.status,
          fraction: p.status === 'done' ? 1 : p.weight > 0 ? Math.min(0.995, p.done / p.weight) : 0,
          indeterminate: p.status === 'active' && p.unknownWeight
        }))
      };
    }
  };
}

// Shown before preparePune() publishes a tracker (e.g. while the manifest is still being requested).
export const IDLE_SNAPSHOT = Object.freeze({ fraction: 0, mode: 'indeterminate', reason: 'estimating', eta: null, elapsedMs: 0, cancelled: false, failed: null, phases: [] });

// Snapshot for a failure that happens before any tracker exists, so the overlay can still show the error and Retry.
export function failedSnapshot(error, id = 'manifest') {
  return { ...IDLE_SNAPSHOT, reason: 'failed', failed: { id, message: String(error?.message || error || 'unknown error') } };
}

export function formatEta(eta) {
  if (!eta) return null;
  const sec = ms => Math.max(1, Math.round(ms / 1000));
  const lo = sec(eta.minMs), hi = sec(eta.maxMs);
  if (hi <= 1) return 'almost there';
  return lo >= hi ? `~${hi}s left` : `~${lo}–${hi}s left`;
}

export function describeSnapshot(snap) {
  if (snap.failed) return `Could not finish: ${snap.failed.message}`;
  if (snap.cancelled) return 'Cancelled';
  if (snap.reason === 'done') return 'Ready';
  if (snap.reason === 'stalled') return 'Waiting on the network… no ETA until data flows again';
  if (snap.mode === 'determinate' && snap.eta) return formatEta(snap.eta);
  return 'Estimating time left…';
}

// Streams a fetch with byte-level progress. Falls back to arrayBuffer() when streaming is unavailable.
export async function fetchWithProgress(url, onProgress, { signal, expectedBytes } = {}) {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const header = Number(res.headers.get('content-length')) || 0; // compressed size when gzip'd; used only as a hint
  const total = expectedBytes || header || 0;
  if (!res.body?.getReader) {
    const buf = await res.arrayBuffer();
    onProgress?.(buf.byteLength, buf.byteLength);
    return buf;
  }
  const reader = res.body.getReader();
  const chunks = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.byteLength;
    onProgress?.(total ? Math.min(loaded, total) : loaded, total);
  }
  const out = new Uint8Array(loaded);
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.byteLength; }
  onProgress?.(total || loaded, total || loaded);
  return out.buffer;
}
