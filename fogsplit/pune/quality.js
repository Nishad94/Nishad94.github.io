// Device quality tier for the Pune world. Conservative: when in doubt, pick the lighter tier (mobile performance is a hard
// requirement). `?pune=low|medium|high` (or `#pune=`) overrides for testing.
export function choosePuneQuality({ search = globalThis.location?.search || '', hash = globalThis.location?.hash || '', nav = globalThis.navigator, width = globalThis.innerWidth || 1280, dpr = globalThis.devicePixelRatio || 1 } = {}) {
  const m = /[?&#]pune=(low|medium|high)/i.exec(`${search}${hash}`);
  if (m) return m[1].toLowerCase();
  const coarse = Boolean(globalThis.matchMedia?.('(pointer: coarse)').matches);
  const memory = nav?.deviceMemory || 4;
  const cores = nav?.hardwareConcurrency || 4;
  if (coarse || width < 760 || memory <= 3 || cores <= 4) return width < 760 || memory <= 2 ? 'low' : 'medium';
  return memory >= 8 && cores >= 8 && dpr <= 2.5 ? 'high' : 'medium';
}

// Every `regionCell` divides WORLD_SPAN (14) evenly (50, 40, 25) and keeps proven low (~41k) / medium (~104k) triangle budgets.
export const QUALITY = Object.freeze({
  high:   Object.freeze({ ground: 4096, terrainSeg: 256, regionCell: 0.28, trees: 7000, bridgeDetail: true,  crowd: 140 }),
  medium: Object.freeze({ ground: 2048, terrainSeg: 192, regionCell: 0.35, trees: 3500, bridgeDetail: true,  crowd: 80 }),
  low:    Object.freeze({ ground: 1536, terrainSeg: 128, regionCell: 0.56, trees: 1200, bridgeDetail: false, crowd: 36 })
});
