import { overpass } from './overpass.mjs';
const boxes = {
  'old-city (Shaniwar Wada)': '18.510,73.845,18.530,73.865',
  'aundh-baner': '18.550,73.780,18.570,73.815',
  'yerawada-commerzone': '18.550,73.870,18.570,73.900'
};
for (const [name, bb] of Object.entries(boxes)) {
  const b = await overpass(`[out:json][timeout:90];(way["building"](${bb}););out count;`, { label: `bcount-${name.split(' ')[0]}` });
  const t = b.elements[0].tags;
  const lv = await overpass(`[out:json][timeout:90];(way["building"]["building:levels"](${bb}););out count;`, { label: `lcount-${name.split(' ')[0]}` });
  console.log(name.padEnd(28), 'buildings', t.ways, ' with levels tag', lv.elements[0].tags.ways);
}
