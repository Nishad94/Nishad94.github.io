// Off-thread generator for FOGSPLIT seamless grass & foliage micro-detail DataTextures.
// Imported lazily via `new Worker(new URL('./surface-detail-worker.js', import.meta.url), { type: 'module' })`.
import { paintSeamlessGrassDetail, paintSeamlessLeafDetail } from './surface-detail.js';

globalThis.onmessage = event => {
  const { id, kind, size = 512, seed } = event?.data || {};
  try {
    const pixels = kind === 'leaf'
      ? paintSeamlessLeafDetail(size, seed)
      : paintSeamlessGrassDetail(size, seed);
    globalThis.postMessage({ id, kind, size, buffer: pixels.buffer }, [pixels.buffer]);
  } catch (err) {
    globalThis.postMessage({ id, kind, size, error: err?.message || String(err) });
  }
};
