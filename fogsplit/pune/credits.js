// Source register for the Pune world. Every baked dataset and every artistic element is listed here with its licence and
// fidelity class, and the in-game credits panel renders this list verbatim. tests/fogsplit-pune.test.mjs fails if an
// entry is missing a licence/url or a baked file is not covered.
//
// fidelity: 'measured'      geometry or elevation taken from an open dataset
//           'derived'       computed from open data with stated heuristics (e.g. building heights without a level tag)
//           'artistic'      invented/stylised by this project; inspired by the real place, NOT a measured reconstruction
export const FIDELITY_LABELS = Object.freeze({
  measured: 'Measured open data',
  derived: 'Derived from open data',
  artistic: 'Artistic approximation'
});

export const PUNE_CREDITS = Object.freeze([
  {
    id: 'osm', name: '© OpenStreetMap contributors', url: 'https://www.openstreetmap.org/copyright', license: 'ODbL 1.0',
    fidelity: 'measured', files: ['core-vectors.json'],
    covers: 'Streets, bridges, rivers, lakes, parks, forests, railways, metro viaducts, building footprints and landmark coordinates',
    note: 'Fetched through the public Overpass API; the baked JSON is a Produced Work derived from ODbL data and carries this attribution.'
  },
  {
    id: 'terrain', name: 'Terrain Tiles (Terrarium) on AWS Open Data', url: 'https://registry.opendata.aws/terrain-tiles/', license: 'Open data; attribution required (SRTM, GMTED2010, Mapzen)',
    fidelity: 'measured', files: ['height-core.png', 'height-region.png'],
    covers: 'Ground elevation for the city and the Sahyadri frontier',
    note: 'Resampled to 0.25 m steps, drawn with exaggerated vertical scale (see geo.js) so hills read at city scale.'
  },
  {
    id: 'sentinel2', name: 'Contains modified Copernicus Sentinel data 2025 (Sentinel-2 L2A, 14 Nov 2025)', url: 'https://sentinels.copernicus.eu/', license: 'Copernicus Sentinel data: free, full and open access (Regulation (EU) No 1159/2013)',
    fidelity: 'measured', files: ['ground-s2-core.jpg', 'frontier-s2-south.jpg', 'frontier-s2-north.jpg', 'imagery.json'],
    covers: 'True-colour satellite imagery under the city ground and over the Sahyadri frontier (scenes S2C_43QCA_20251114_0_L2A and S2C_43QCB_20251114_0_L2A, cloud cover below 0.001 %)',
    note: '10 m native resolution, cropped via the Earth Search STAC catalogue and titiler.xyz. Roads, rivers and parks are re-drawn from OpenStreetMap on top; the 3D buildings are separate geometry.'
  },
  {
    id: 'building-heights', name: 'Building height estimates', url: 'https://wiki.openstreetmap.org/wiki/Key:building:levels', license: 'Project heuristic over ODbL data',
    fidelity: 'derived', files: [],
    covers: 'Heights where OpenStreetMap has no height or building:levels tag; footprints are measured, heights are estimated and exaggerated',
    note: 'Massing blocks stand in for clusters of real buildings and are not individual 1:1 reconstructions.'
  },
  {
    id: 'landmark-models', name: 'Procedural landmark models', url: 'https://nishad.ai/fogsplit/', license: 'Original work for this project',
    fidelity: 'artistic', files: [],
    covers: 'Shaniwar Wada, West End Mall, Wireless Colony, Balewadi High Street, Metro station, Commerzone campus, Aga Khan Palace, temples and forts',
    note: 'Positions follow OpenStreetMap/public listings; shapes are stylised and drawn larger than life so they read at city zoom.'
  },
  {
    id: 'sahyadri-reservoirs-connectors', name: 'Sahyadri reservoirs, composite dams & Contrast Connectors', url: 'https://nishad.ai/fogsplit/', license: 'Original work for this project',
    fidelity: 'artistic', files: [],
    covers: 'Stylised water surfaces and composite gravity-and-earth dams/spillways for Pawna Lake, Mulshi Lake, Khadakwasla Dam, Manikdoh Dam, and Pashan Lake; Ghat Gateway Darwaza portals, Contrast Connector sightlines, biome transition groves, and frontier cliff/canopy shading',
    note: 'Dam coordinates follow OpenStreetMap and reservoir basins are flood-filled from AWS Terrarium DEM terrain, but dam profiles, spillway cascades, water shaders, gateway arches, and connector accents are artistic approximations rather than measured reconstructions.'
  },
  {
    id: 'people', name: 'Pune people: roster, crowd and humanoid rig', url: 'https://nishad.ai/fogsplit/', license: 'Original work for this project',
    fidelity: 'artistic', files: [],
    covers: 'Every pedestrian and named character. The named people are fictional characters played by AI (the Nishad entry is a clearly labelled AI persona built from public site facts)',
    note: 'Walkers follow real OpenStreetMap street lines but their number, clothing and routines are invented; they are drawn larger than life so they are visible at city scale.'
  },
  {
    id: 'toffee-cat', name: 'Toffee the cat (cat_calico.glb)', url: 'https://3dassets.dev/', license: 'CC0 1.0 (3DAssets.dev), see sev1/ASSETS-LICENSE.md',
    fidelity: 'artistic', files: [],
    covers: 'The cat model used for Toffee, reused from the Root Cause Wilds game'
  }
]);

export function creditForFile(name) {
  return PUNE_CREDITS.find(c => c.files.includes(name)) || null;
}
