// Curated Pune landmarks with provenance. `position` says how the coordinate was established; `shape` says how the
// in-game model relates to reality. The game shows both as a fidelity badge (see credits.js).
//
//   position: 'osm'      coordinate taken from an OpenStreetMap element (id in `source`)
//             'web'      coordinate from a published public listing; building not individually mapped
//   shape:    'footprint' extruded from the real OSM footprint
//             'artistic' procedural model inspired by the real structure (NOT a measured reconstruction)
//             'terrain'  shaped by real DEM / OSM water data
import { lonLatToGrid, lonLatToWorld } from './geo.js';

export const ZONES = [
  { id: 'old-city', label: 'Old Pune · Peths', lon: 73.8554, lat: 18.5194, r: 170 },
  { id: 'aundh-baner', label: 'Aundh · Baner', lon: 73.8000, lat: 18.5605, r: 185 },
  { id: 'yerawada', label: 'Yerawada · Commerzone', lon: 73.8845, lat: 18.5600, r: 165 },
  { id: 'balewadi', label: 'Balewadi High Street', lon: 73.7740, lat: 18.5707, r: 165 },
  { id: 'swargate', label: 'Swargate · Mutha bank', lon: 73.8575, lat: 18.5000, r: 150 }
];

// tier 1 = always visible, 2 = mid zoom, 3 = street zoom, 'far' = frontier (visible when zoomed out / flying the gateways)
export const LANDMARKS = [
  { id: 'shaniwar-wada', name: 'Shaniwar Wada', lon: 73.85536, lat: 18.51938, tier: 1, zone: 'old-city', model: 'wada',
    position: 'osm', shape: 'artistic', source: 'OSM way/1145089204',
    blurb: 'Peshwa-era palace-fort completed in 1732; the 1828 fire destroyed the interiors, but the stone walls and the Delhi Darwaza gate remain.' },
  { id: 'west-end-mall', name: 'West End Mall', lon: 73.80699, lat: 18.56211, tier: 1, zone: 'aundh-baner', model: 'mall',
    position: 'osm', shape: 'artistic', source: 'OSM node/5773606799 (Cinepolis, West End Mall)',
    blurb: 'Aundh shopping and cinema complex on Mahadji Shinde Marg.' },
  { id: 'wireless-colony', name: 'Wireless Colony', lon: 73.80661, lat: 18.5628, tier: 3, zone: 'aundh-baner', model: 'colony',
    position: 'osm', shape: 'artistic', source: 'OSM Wireless Colony Lane, Aundh',
    blurb: 'Residential lane right beside West End Mall.' },
  { id: 'aundh', name: 'Aundh', lon: 73.8102, lat: 18.56188, tier: 2, zone: 'aundh-baner', model: 'label', position: 'osm', shape: 'terrain', source: 'OSM place suburb',
    blurb: 'Planned suburb on the Mula river with the Aundh–Baner link road.' },
  { id: 'baner', name: 'Baner', lon: 73.78452, lat: 18.55899, tier: 2, zone: 'aundh-baner', model: 'label', position: 'osm', shape: 'terrain', source: 'OSM place suburb',
    blurb: 'West-Pune IT and residential belt beneath Baner Hill.' },
  { id: 'balewadi-high-street', name: 'Balewadi High Street', lon: 73.77431, lat: 18.57072, tier: 1, zone: 'balewadi', model: 'highstreet',
    position: 'osm', shape: 'artistic', source: 'OSM place neighbourhood',
    blurb: 'Dining and nightlife strip in Balewadi.' },
  { id: 'balewadi-metro', name: 'Balewadi metro (Sports Complex stn.)', lon: 73.76154, lat: 18.57971, tier: 2, zone: 'balewadi', model: 'metro',
    position: 'osm', shape: 'artistic', source: 'OSM node/7944584964, Pune Metro Line 3',
    note: 'The nearest mapped Line 3 station is "Shree Shiv Chhatrapati Sports Complex Mahalunge"; OSM has no station literally named Balewadi High Street. Opening status is not verified in-game.',
    blurb: 'Pune Metro Line 3 (Hinjawadi–Shivajinagar) elevated station by the Balewadi sports complex, about 1.3 km west of the High Street.' },
  { id: 'microsoft-yerawada', name: 'Microsoft · Commerzone', lon: 73.88393, lat: 18.56163, tier: 1, zone: 'yerawada', model: 'campus',
    position: 'web', shape: 'artistic', source: 'OSM way/257626683 (Commerzone IT park); Microsoft India (R&D) listed at Commerzone, Samrat Ashok Path, Yerawada',
    note: 'The park is mapped; the exact Microsoft building within it is not.',
    blurb: 'Microsoft India R&D office in the Commerzone IT park, Yerawada.' },
  { id: 'yerawada', name: 'Yerawada', lon: 73.88662, lat: 18.5453, tier: 2, zone: 'yerawada', model: 'label', position: 'osm', shape: 'terrain', source: 'OSM node/11699340652 (Yerwada station)',
    blurb: 'Eastern Pune on the Mula–Mutha, home of Yerawada Jail and Commerzone.' },
  { id: 'aga-khan-palace', name: 'Aga Khan Palace', lon: 73.90148, lat: 18.55233, tier: 2, zone: 'yerawada', model: 'palace',
    position: 'osm', shape: 'artistic', source: 'OSM building near Nagar Road',
    blurb: 'Built in 1892; Mahatma Gandhi was detained here from 1942 to 1944.' },
  { id: 'vetal-tekdi', name: 'Vetal Tekdi', lon: 73.81534, lat: 18.52556, tier: 2, zone: 'old-city', model: 'hill', position: 'osm', shape: 'terrain', source: 'OSM peak; Copernicus-class DEM',
    blurb: 'City-edge hill and green belt; the highest ground inside the playable core.' },
  { id: 'pashan-lake', name: 'Pashan Lake', lon: 73.78265, lat: 18.53211, tier: 3, zone: 'aundh-baner', model: 'label', position: 'osm', shape: 'terrain', source: 'OSM water/lake',
    blurb: 'Lake near Pashan and Bavdhan.' },
  { id: 'sangam-bridge', name: 'Sangam Bridge', lon: 73.86045, lat: 18.52848, tier: 2, zone: 'old-city', model: 'bridge', position: 'osm', shape: 'footprint', source: 'OSM way/23028035',
    blurb: 'Crossing at the Mula–Mutha confluence between the old city and the east.' },
  { id: 'holkar-bridge', name: 'Holkar Bridge', lon: 73.86358, lat: 18.55453, tier: 3, zone: 'yerawada', model: 'bridge', position: 'osm', shape: 'footprint', source: 'OSM way/23016589',
    blurb: 'Mula river crossing on the Pune–Nagar corridor.' },
  { id: 'sambhaji-bridge', name: 'Sambhaji (Lakdi Pul) Bridge', lon: 73.8431, lat: 18.51362, tier: 3, zone: 'old-city', model: 'bridge', position: 'osm', shape: 'footprint', source: 'OSM way/53088328',
    blurb: 'Mutha river bridge connecting Deccan with the peths.' },
  { id: 'shivaji-bridge', name: 'Shivaji Bridge', lon: 73.85465, lat: 18.52258, tier: 3, zone: 'old-city', model: 'bridge', position: 'osm', shape: 'footprint', source: 'OSM way/22841323',
    blurb: 'Bridge beside Shaniwar Wada on Shivaji Road.' },
  { id: 'aundh-baner-bridge', name: 'Aundh–Baner Link Bridge', lon: 73.79492, lat: 18.56259, tier: 3, zone: 'aundh-baner', model: 'bridge', position: 'osm', shape: 'footprint', source: 'OSM way/218691376',
    blurb: 'Mula river link between Aundh and Baner.' },
  { id: 'pune-junction', name: 'Pune Junction', lon: 73.87441, lat: 18.52888, tier: 3, zone: 'old-city', model: 'label', position: 'osm', shape: 'terrain', source: 'OSM station',
    blurb: 'Main railway station.' },
  { id: 'swargate', name: 'Swargate', lon: 73.85746, lat: 18.49975, tier: 3, zone: 'swargate', model: 'label', position: 'osm', shape: 'terrain', source: 'OSM node/7944597710',
    blurb: 'Major bus and metro interchange on the Mutha side.' },

  // --- Sahyadri frontier (beyond the playable grid) ---
  { id: 'bhimashankar', name: 'Bhimashankar', lon: 73.53604, lat: 19.072, tier: 'far', zone: 'frontier', model: 'temple', position: 'osm', shape: 'terrain', source: 'OSM node/3077355144; peak node/1351390046',
    blurb: 'Jyotirlinga temple and wildlife sanctuary high in the Sahyadri; the Bhima river rises here.' },
  { id: 'junnar', name: 'Junnar', lon: 73.87719, lat: 19.20945, tier: 'far', zone: 'frontier', model: 'label', position: 'osm', shape: 'terrain', source: 'OSM node/1782860682 (place=town)',
    blurb: 'Historic hill-fort town of the Sahyadri foothills with Shivneri, Lenyadri and some 200 rock-cut caves nearby.' },
  { id: 'shivneri', name: 'Shivneri Fort · Junnar', lon: 73.85961, lat: 19.19837, tier: 'far', zone: 'frontier', model: 'fort', position: 'osm', shape: 'terrain', source: 'OSM Shivneri fort, Junnar',
    blurb: 'Hill fort above Junnar, the birthplace of Chhatrapati Shivaji Maharaj.' },
  { id: 'lenyadri', name: 'Lenyadri Caves', lon: 73.88675, lat: 19.24791, tier: 'far', zone: 'frontier', model: 'label', position: 'osm', shape: 'terrain', source: 'OSM node/5341337058',
    blurb: 'Buddhist rock-cut caves and an Ashtavinayak Ganesh shrine near Junnar.' },
  { id: 'narayangaon', name: 'Narayangaon', lon: 73.97329, lat: 19.12029, tier: 'far', zone: 'frontier', model: 'label', position: 'osm', shape: 'terrain', source: 'OSM place town',
    blurb: 'Town on the Pune–Nashik corridor between the Ghat forests and the plateau.' },
  { id: 'alephata', name: 'Ale (Alephata)', lon: 74.09546, lat: 19.18229, tier: 'far', zone: 'frontier', model: 'label', position: 'osm', shape: 'terrain', source: 'OSM node/2213151064',
    blurb: 'Junction town of Aalephata on the northern approach.' },
  { id: 'pawna-lake', name: 'Pawna Lake', lon: 73.4958, lat: 18.6776, tier: 'far', zone: 'frontier', model: 'lake', position: 'osm', shape: 'terrain', source: 'OSM way/78443229 (Pavana Dam)',
    blurb: 'Reservoir on the Pavana river below the Sahyadri ridge.' },
  { id: 'mulshi-lake', name: 'Mulshi Lake', lon: 73.46962, lat: 18.53123, tier: 'far', zone: 'frontier', model: 'lake', position: 'osm', shape: 'terrain', source: 'OSM Mulshi reservoir',
    blurb: 'Reservoir in the Western Ghats west of Pune.' },
  { id: 'khadakwasla', name: 'Khadakwasla Dam', lon: 73.76805, lat: 18.44184, tier: 'far', zone: 'frontier', model: 'lake', position: 'osm', shape: 'terrain', source: 'OSM dam',
    blurb: 'Dam on the Mutha river that feeds the city.' },
  { id: 'sinhagad', name: 'Sinhagad', lon: 73.75751, lat: 18.36472, tier: 'far', zone: 'frontier', model: 'fort', position: 'osm', shape: 'terrain', source: 'OSM castle',
    blurb: 'Hill fort in the Sahyadri south-west of the city.' },
  { id: 'manikdoh', name: 'Manikdoh Dam', lon: 73.81417, lat: 19.23508, tier: 'far', zone: 'frontier', model: 'lake', position: 'osm', shape: 'terrain', source: 'OSM way/197471940',
    blurb: 'Dam and reservoir on the Kukadi river near Junnar.' },
  { id: 'western-ghats', name: 'Western Ghats (Sahyadri)', lon: 73.52, lat: 18.88, tier: 'far', zone: 'frontier', model: 'label', position: 'web', shape: 'terrain',
    source: 'Label placed on the DEM escarpment west of the Junnar–Bhimashankar ridge',
    blurb: 'Forested escarpment of the Sahyadri: misty monsoon ridges, waterfalls and lakes.' }
];

export const gridOf = l => lonLatToGrid(l.lon, l.lat);
export const worldOf = l => lonLatToWorld(l.lon, l.lat);
export const inGrid = l => { const g = gridOf(l); return g.x >= 0 && g.x <= 1024 && g.y >= 0 && g.y <= 1024; };
