// Pune world geodesy. One shared frame for the bake scripts (Node) and the browser (no dependencies).
// The playable "core" is a square window on the real city; the Sahyadri frontier extends the SAME frame beyond it
// (world units outside ±WORLD_SPAN/2), exactly like SF's Marin Headlands lie beyond its playable peninsula.

export const GRID_SIZE = 1024;      // mirrors sim.js GRID_SIZE
export const WORLD_SPAN = 14;       // mirrors world.js WORLD_SPAN (world units across the playable core)

// Core window: 19 km square centred between Shivajinagar and Aundh/Baner so Balewadi, Yerawada and Swargate all fit.
export const CORE_CENTER = Object.freeze({ lat: 18.5455, lon: 73.835 });
export const CORE_SPAN_M = 19000;

// WGS84 metres per degree at 18.5 N (series expansions).
export const M_PER_DEG_LAT = 110686;
export const M_PER_DEG_LON = 105602;

export const WORLD_PER_M = WORLD_SPAN / CORE_SPAN_M;
export const GRID_PER_M = GRID_SIZE / CORE_SPAN_M;

// Terrain is exaggerated so a 200 m ridge reads as a hill at a 14-unit city scale (SF uses a similar stylisation).
export const PLATEAU_ELEVATION_M = 560;
export const HEIGHT_EXAGGERATION = 5;
export const GROUND_BASE_Y = 0.18;

export function lonLatToMeters(lon, lat) {
  return {
    x: (lon - CORE_CENTER.lon) * M_PER_DEG_LON,
    y: (lat - CORE_CENTER.lat) * M_PER_DEG_LAT // north positive
  };
}

export function metersToLonLat(x, y) {
  return { lon: CORE_CENTER.lon + x / M_PER_DEG_LON, lat: CORE_CENTER.lat + y / M_PER_DEG_LAT };
}

// Grid coordinates match the sim: x east, y south (north is smaller y), 0..GRID_SIZE across the core.
export function lonLatToGrid(lon, lat) {
  const m = lonLatToMeters(lon, lat);
  return { x: GRID_SIZE / 2 + m.x * GRID_PER_M, y: GRID_SIZE / 2 - m.y * GRID_PER_M };
}

export function gridToLonLat(gx, gy) {
  return metersToLonLat((gx - GRID_SIZE / 2) / GRID_PER_M, -(gy - GRID_SIZE / 2) / GRID_PER_M);
}

// World coordinates are unbounded so frontier landmarks (60-110 km away) share the frame.
export function lonLatToWorld(lon, lat) {
  const m = lonLatToMeters(lon, lat);
  return { x: m.x * WORLD_PER_M, z: -m.y * WORLD_PER_M };
}

export function worldToLonLat(wx, wz) {
  return metersToLonLat(wx / WORLD_PER_M, -wz / WORLD_PER_M);
}

export function inCore(lon, lat) {
  const g = lonLatToGrid(lon, lat);
  return g.x >= 0 && g.x <= GRID_SIZE && g.y >= 0 && g.y <= GRID_SIZE;
}

export function elevationToWorldY(elevM) {
  return GROUND_BASE_Y + (elevM - PLATEAU_ELEVATION_M) * WORLD_PER_M * HEIGHT_EXAGGERATION;
}

// Bounding boxes in lon/lat for the bake. `south, west, north, east`.
export function coreBBox() {
  const half = CORE_SPAN_M / 2;
  const sw = metersToLonLat(-half, -half);
  const ne = metersToLonLat(half, half);
  return { south: sw.lat, west: sw.lon, north: ne.lat, east: ne.lon };
}

// Sahyadri frontier extent: Mulshi/Pawna west, Bhimashankar NW, Junnar/Lenyadri/Narayangaon north, Alephata east.
export const REGION_BBOX = Object.freeze({ south: 18.36, west: 73.40, north: 19.28, east: 74.16 });

// Sentinel-2 frontier imagery (scripts/pune/imagery.mjs): two granules stacked at SEAM_LAT; the last 0.02 deg east of the
// nominal region has no 43QCB data, so the image (and its UVs) end at FRONTIER_IMAGE_BBOX.east and clamp beyond it.
export const FRONTIER_SEAM_LAT = 18.985;
export const FRONTIER_IMAGE_BBOX = Object.freeze({ south: REGION_BBOX.south, west: REGION_BBOX.west, north: REGION_BBOX.north, east: 74.14 });

// Terrarium decode shared by the bake scripts and the browser: metres = (R * 256 + G + B / 256) - 32768.
export function decodeTerrarium(r, g, b) {
  return r * 256 + g + b / 256 - 32768;
}
export function encodeTerrarium(elevM) {
  const v = Math.max(0, Math.min(65535.99, elevM + 32768));
  const r = Math.floor(v / 256);
  const g = Math.floor(v - r * 256);
  const b = Math.floor((v - Math.floor(v)) * 256);
  return [r, g, b];
}
