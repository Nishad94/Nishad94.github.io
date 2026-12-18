// Pune world preparation: downloads baked data and does every heavy computation OFF the render path, reporting honest
// progress through a loader.js tracker. The result is a plain-data package that world.js turns into THREE objects.
import { createLoadTracker } from './loader.js';
import { loadManifest, loadPuneData, hasSatellite, SATELLITE_FILES } from './data.js';
import { rasterizeGround, rasterizeWaterMask } from './ground.js';
import { createTerrainField, sampleHeightGrid } from './terrain.js';
import { planBuildings, planTowers, budgetForQuality, createRoadGap, ARTERIAL_CLASSES } from './buildings.js';
import { planBridges, planMetro, metroHeadingAt } from './structures.js';
import { planTrees } from './vegetation.js';
import { planRegionMesh } from './region.js';
import { QUALITY } from './quality.js';
import { LANDMARKS, worldOf } from './landmarks.js';
import { WORLD_SPAN } from './geo.js';

export const PUNE_PHASES = [
  { id: 'terrain', label: 'Terrain & hills (SRTM elevation)' },
  { id: 'streets', label: 'Streets, rivers & buildings (OSM)' },
  { id: 'satellite', label: 'Satellite imagery (Sentinel-2)' },
  { id: 'frontier', label: 'Sahyadri frontier terrain' },
  { id: 'imagery', label: 'Painting ground & rivers' },
  { id: 'buildings', label: 'Raising buildings & bridges' },
  { id: 'landmarks', label: 'Placing landmarks & forests' }
];

const COMPUTE_WEIGHT = { imagery: 1200000, buildings: 800000, landmarks: 300000 };
const nextFrame = () => new Promise(r => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(() => r()) : setTimeout(r, 0)));

// Hand-modelled landmarks keep their footprint clear of the generic massing and stray park trees.
const EXCLUDE_RADIUS = { wada: 0.30, mall: 0.22, colony: 0.17, highstreet: 0.22, metro: 0.11, campus: 0.22, palace: 0.19 };
export function landmarkExclusions(landmarks = LANDMARKS) {
  return landmarks.filter(l => EXCLUDE_RADIUS[l.model]).map(l => { const w = worldOf(l); return { x: w.x, z: w.z, r: EXCLUDE_RADIUS[l.model] }; });
}

export async function preparePune({ quality = 'medium', signal, onTracker } = {}) {
  const q = QUALITY[quality] || QUALITY.medium;
  const manifest = await loadManifest(signal);
  const bytes = name => manifest.files?.[name]?.bytes || 0;
  const withSatellite = hasSatellite(manifest);
  const satBytes = Object.values(SATELLITE_FILES).reduce((s, f) => s + bytes(f), 0);
  const tracker = createLoadTracker({
    phases: PUNE_PHASES.filter(p => p.id !== 'satellite' || withSatellite).map(p => ({
      ...p,
      weight: p.id === 'terrain' ? bytes('height-core.png') : p.id === 'streets' ? bytes('core-vectors.json')
        : p.id === 'satellite' ? satBytes
        : p.id === 'frontier' ? bytes('height-region.png') : COMPUTE_WEIGHT[p.id]
    }))
  });
  tracker.start();
  onTracker?.(tracker);
  try {
    const { vectors, elevationM, satellite } = await loadPuneData({ tracker, signal, manifest });
    await nextFrame();

    tracker.begin('imagery');
    const ground = await rasterizeGround(vectors, {
      size: q.ground, satellite: satellite?.core || null,
      onProgress: f => tracker.report('imagery', f * COMPUTE_WEIGHT.imagery * 0.9, COMPUTE_WEIGHT.imagery)
    });
    const waterMask = rasterizeWaterMask(vectors, 512);
    const field = createTerrainField({ elevationM, waterMask });
    tracker.complete('imagery');
    await nextFrame();

    tracker.begin('buildings');
    const seg = q.terrainSeg;
    const terrainHeights = sampleHeightGrid(field, { x0: -WORLD_SPAN / 2, z0: -WORLD_SPAN / 2, w: WORLD_SPAN, d: WORLD_SPAN, segX: seg, segZ: seg });
    tracker.report('buildings', COMPUTE_WEIGHT.buildings * 0.2, COMPUTE_WEIGHT.buildings);
    await nextFrame();
    const exclude = landmarkExclusions();
    // Cheaper tier skips the dense lane network; arterial streets still carve visible corridors through the massing.
    const roadGap = createRoadGap(vectors, quality === 'low' ? { classes: ARTERIAL_CLASSES } : undefined);
    tracker.report('buildings', COMPUTE_WEIGHT.buildings * 0.4, COMPUTE_WEIGHT.buildings);
    await nextFrame();
    const buildings = planBuildings(vectors, { field, budget: budgetForQuality(quality), exclude, subdivide: quality !== 'low', roadGap });
    tracker.report('buildings', COMPUTE_WEIGHT.buildings * 0.55, COMPUTE_WEIGHT.buildings);
    await nextFrame();
    const towers = planTowers(vectors, { field, exclude });
    const bridges = planBridges(vectors, field);
    const metro = planMetro(vectors, field);
    tracker.complete('buildings');
    await nextFrame();

    tracker.begin('landmarks');
    const trees = planTrees(vectors, { field, count: q.trees, exclude });
    tracker.report('landmarks', COMPUTE_WEIGHT.landmarks * 0.5, COMPUTE_WEIGHT.landmarks);
    await nextFrame();
    const region = planRegionMesh({ field, elevationM, cell: q.regionCell });
    tracker.complete('landmarks');

    return {
      quality, q, manifest, vectors, field, ground, satellite: satellite || null, terrain: { seg, heights: terrainHeights },
      buildings, towers, bridges, metro, trees, region,
      headingAt: (x, z) => metroHeadingAt(vectors, x, z)
    };
  } catch (err) {
    if (err?.name !== 'AbortError') {
      const phases = tracker.snapshot().phases;
      const active = phases.find(p => p.status === 'active') || phases.find(p => p.status === 'pending');
      tracker.fail(active?.id || 'terrain', err);
    }
    throw err;
  }
}
