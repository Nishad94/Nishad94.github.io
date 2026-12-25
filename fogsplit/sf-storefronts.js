import * as THREE from 'three';
import { SF_VENUES } from './sf-commerce.js';

// Positions are hand-placed in the existing compressed SF scene.
const locations = {
  'union-square': [1.30, -1.72], mission: [.34, 3.6], japantown: [-2.02, -.95],
  wharf: [1.42, -5.19], 'van-ness': [-.84, -1.16], ferry: [4.59, -4.65], ridge: [-2.76, -2.41]
};

export function sfVenueSpot(id) {
  const [x, z] = locations[id];
  return { x, z, area: id === 'ferry' ? 'ferry-shop' : 'shop' };
}

function canvasTexture(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'), width, height);
  return new THREE.CanvasTexture(canvas);
}

export function addSfStorefronts(parent, ground) {
  const group = new THREE.Group();
  parent.add(group);
  const masonry = canvasTexture(512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#4d4142'; ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 18) {
      for (let x = y % 36 ? -32 : 0; x < w; x += 64) {
        ctx.fillStyle = `hsl(${16 + (x + y) % 11} 27% ${34 + Math.abs((x * 2 + y) % 13)}%)`;
        ctx.fillRect(x + 1, y + 1, 62, 15);
      }
    }
  });
  masonry.colorSpace = THREE.SRGBColorSpace;
  const relief = canvasTexture(512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#171717'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#dedede';
    for (let y = 0; y < h; y += 18) {
      for (let x = y % 36 ? -32 : 0; x < w; x += 64) ctx.fillRect(x + 1, y + 1, 62, 15);
    }
  });
  const textures = [masonry, relief];
  const facade = new THREE.MeshStandardMaterial({ map: masonry, bumpMap: relief, bumpScale: .003, roughness: .85 });
  const trim = new THREE.MeshStandardMaterial({ color: '#47675f', metalness: .38, roughness: .43 });
  const window = new THREE.MeshStandardMaterial({ color: '#b3a276', emissive: '#d3a060', emissiveIntensity: .35, metalness: .45, roughness: .24 });
  function piece(root, mat, x, y, z, w, h, d) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z); root.add(mesh);
    return mesh;
  }
  for (const [id, venue] of Object.entries(SF_VENUES)) {
    const { x, z } = sfVenueSpot(id);
    const shop = new THREE.Group();
    shop.position.set(x, ground(x, z), z);
    shop.rotation.y = id === 'ferry' ? Math.PI : id === 'ridge' ? Math.PI / 6 : 0;
    group.add(shop);
    piece(shop, facade, 0, .085, 0, .29, .177, .172);
    piece(shop, trim, 0, .18, 0, .315, .02, .201);
    piece(shop, trim, 0, .015, .028, .325, .02, .226);
    piece(shop, trim, -.114, .085, .09, .016, .139, .026);
    piece(shop, trim, .114, .085, .09, .016, .139, .026);
    for (const offset of [-.072, -.03, .03, .072]) piece(shop, window, offset, .081, .089, .032, .076, .012);
    piece(shop, trim, 0, .056, .092, .036, .091, .015);
    const canopy = piece(shop, trim, 0, .12, .1, .244, .013, .089);
    canopy.rotation.x = .19;
    const sign = canvasTexture(512, 100, (ctx, w, h) => {
      const sheen = ctx.createLinearGradient(0, 0, 0, h);
      sheen.addColorStop(0, '#264f53'); sheen.addColorStop(1, '#112c36');
      ctx.fillStyle = sheen; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#78b6a1'; ctx.lineWidth = 4; ctx.strokeRect(5, 5, w - 10, h - 10);
      ctx.fillStyle = '#e0f8ec'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '600 45px sans-serif';
      ctx.fillText(venue.name, w / 2, h / 2, w - 32);
    });
    sign.colorSpace = THREE.SRGBColorSpace;
    textures.push(sign);
    const lettering = new THREE.Mesh(new THREE.PlaneGeometry(.248, .049),
      new THREE.MeshBasicMaterial({ map: sign }));
    lettering.position.set(0, .151, .088); shop.add(lettering);
  }
  return { disposeTextures: () => { for (const texture of textures) texture.dispose(); } };
}
