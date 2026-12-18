import { test, expect } from '@playwright/test';

const TINY_THREE_STUB = `
export class Color { constructor(){} setHex(){} clone(){return this;} copy(){return this;} }
export class Vector3 { constructor(x=0,y=0,z=0){this.x=x;this.y=y;this.z=z;} set(x,y,z){this.x=x;this.y=y;this.z=z;return this;} copy(v){this.x=v.x;this.y=v.y;this.z=v.z;return this;} lerp(){return this;} project(){return this;} }
export class Box3 { constructor(){this.min={x:0,y:0,z:0};this.max={x:1,y:1,z:1};} setFromObject(){return this;} getSize(t){t.x=1;t.y=1;t.z=1;return t;} getCenter(t){t.x=0;t.y=0.5;t.z=0;return t;} }
export class FogExp2 { constructor(){this.color=new Color();} }
export class Scene { constructor(){this.background=null;this.environment=null;} add(){} remove(){} traverse(){} }
export class PerspectiveCamera { constructor(){this.position=new Vector3();} updateProjectionMatrix(){} lookAt(){} }
export class Group { constructor(){this.position=new Vector3();this.rotation={x:0,y:0,z:0};this.scale={setScalar(){},set(){},multiplyScalar(){}};this.visible=true;this.children=[];} add(){} traverse(){} }
export class Mesh { constructor(g,m){this.geometry=g||{dispose(){}};this.material=m||{dispose(){},opacity:1};this.position=new Vector3();this.rotation={x:0,y:0,z:0};this.scale={setScalar(){},set(){}};this.castShadow=false;this.receiveShadow=false;} clone(){return new Mesh(this.geometry,this.material);} }
class Geo { dispose(){} computeBoundingSphere(){this.boundingSphere={radius:1};} computeVertexNormals(){} setAttribute(){return this;} setIndex(){return this;} }
export class BufferGeometry extends Geo {}
export class Float32BufferAttribute { constructor(){} }
export class CircleGeometry extends Geo {}
export class CapsuleGeometry extends Geo {}
export class BoxGeometry extends Geo {}
export class SphereGeometry extends Geo {}
export class RingGeometry extends Geo {}
export class ConeGeometry extends Geo {}
export class PlaneGeometry extends Geo {}
export class CylinderGeometry extends Geo {}
export class TorusGeometry extends Geo {}
export class OctahedronGeometry extends Geo {}
export class DodecahedronGeometry extends Geo {}
export class LatheGeometry extends Geo {}
export class TubeGeometry extends Geo {}
export class CatmullRomCurve3 { constructor(){} }
class Mat { constructor(){this.color=new Color();this.emissive=new Color();} clone(){return new Mat();} dispose(){} }
export class MeshBasicMaterial extends Mat {}
export class MeshStandardMaterial extends Mat {}
export class MeshPhysicalMaterial extends Mat {}
export class ShaderMaterial extends Mat { constructor(o){super();this.uniforms=o?.uniforms||{};} }
export class CanvasTexture {}
export class TextureLoader { load(){ return { wrapS:0, wrapT:0, repeat:{set(){}}, colorSpace:'', anisotropy:1 }; } }
export class HemisphereLight { constructor(){this.color=new Color();this.groundColor=new Color();} }
export class DirectionalLight { constructor(){this.color=new Color();this.position=new Vector3();this.shadow={mapSize:{set(){}},camera:{left:0,right:0,top:0,bottom:0,near:0,far:0}};} }
export class PointLight { constructor(){this.position=new Vector3();this.color=new Color();} }
export class SpotLight { constructor(){this.position=new Vector3();this.color=new Color();this.target={position:new Vector3()};} }
export class PMREMGenerator { constructor(){} compileEquirectangularShader(){} fromEquirectangular(){return {texture:{}};} dispose(){} }
export class AnimationMixer { constructor(){} clipAction(){return {play(){},fadeIn(){return this;},fadeOut(){return this;},reset(){return this;},setLoop(){return this;},setEffectiveTimeScale(){return this;}};} update(){} }
export class WebGLRenderer { constructor(){ throw new Error('Headless fallback check'); } }
export const RepeatWrapping = 1000;
export const SRGBColorSpace = 'srgb';
export const EquirectangularReflectionMapping = 303;
export const DoubleSide = 2;
export const BackSide = 1;
export const ACESFilmicToneMapping = 4;
export const PCFSoftShadowMap = 2;
export const AdditiveBlending = 2;
export const LoopOnce = 2200;
`;

const TINY_ADDON_STUB = `
export class GLTFLoader { load(_u, _ok, _p, err){ if (err) err(new Error('stub')); } }
export class RGBELoader { setDataType(){return this;} load(_u, _ok, _p, err){ if (err) err(new Error('stub')); } }
export function clone(obj){ return obj; }
`;

async function stubExternal(page) {
  await page.route('https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js', route =>
    route.fulfill({ contentType: 'application/javascript', body: TINY_THREE_STUB })
  );
  await page.route('https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/**', route =>
    route.fulfill({ contentType: 'application/javascript', body: TINY_ADDON_STUB })
  );
  await page.route('https://nishad-sev1-ai.nishad-dawkhar94.workers.dev/tts', route =>
    route.fulfill({ status: 204, body: '' })
  );
  await page.route('https://nishad-sev1-ai.nishad-dawkhar94.workers.dev/presence', route =>
    route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ livePlayers: 3, totalViews: 142, persistent: true })
    })
  );
}

test('homepage Game link opens FOGSPLIT, all three games stay reachable, and internal markdown docs stay out of _site', async ({ page, request }) => {
  await page.goto('/');
  const gameLink = page.locator('nav.tabs a.tab-game');
  await expect(gameLink).toBeVisible();
  await expect(gameLink).toHaveAttribute('href', '/fogsplit/');
  await expect(gameLink).toHaveAttribute('aria-label', 'Game');
  await expect(gameLink).not.toHaveAttribute('data-view', /./);

  // SEV-1 and SEV-2 remain linked from the shipped-games card and the sitemap.
  const shipped = page.locator('.pro-card', { hasText: 'shipped games' });
  for (const href of ['/fogsplit/', '/sev1/', '/sev2/']) {
    await expect(shipped.locator(`a[href="${href}"]`)).toHaveCount(1);
    expect((await request.get(href)).status(), href).toBe(200);
  }

  expect((await request.get('/sev1/DESIGN.md')).status()).toBe(404);
  expect((await request.get('/sev1/ASSETS-LICENSE.md')).status()).toBe(404);

  const sitemap = await (await request.get('/sitemap.xml')).text();
  for (const path of ['/fogsplit/', '/sev1/', '/sev2/']) expect(sitemap).toContain(path);
});

test('Soundcheck at Monsoon Lake: opening cutscene, Mission 1 ₹100 Chai rewind/win, live AI, Notebook & Pet heal', async ({ page }) => {
  await stubExternal(page);
  await page.route('https://nishad-sev1-ai.nishad-dawkhar94.workers.dev/chat', async route => {
    const body = route.request().postDataJSON();
    expect(body.specialistId).toBe('leela');
    expect(body.personaId).toBe('musician');
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        reply: 'One paid order, two hot cups of chai. My checkout screen still says Awaiting confirmation for O17.',
        specialistId: 'leela',
        model: '@cf/meta/llama-3.1-8b-instruct-fp8-fast'
      })
    });
  });

  await page.goto('/sev1/');

  // 1. Opening 3D cutscene ("00:00", borrowed hatchback, Kabir's Pink Floyd joke, Persona picker)
  await expect(page.locator('#cutscene-overlay')).toBeVisible();
  await expect(page.locator('#cs-time')).toHaveText('00:00');
  await page.selectOption('#cs-persona', 'musician');
  await page.click('#cs-skip');
  await expect(page.locator('#cutscene-overlay')).toBeHidden();
  await expect(page.locator('#mission-badge')).toContainText('Musician');
  await expect(page.locator('#presence-badge')).toContainText('3 live · 142 views');

  // Progressive minimal HUD: KPI pills start hidden until earned, while clear GOAL card + Hint/Guide Me are visible!
  await expect(page.locator('#action-btn')).toBeHidden();
  await expect(page.locator('#kpi-score-btn')).toBeHidden();
  await expect(page.locator('#kpi-notebook-btn')).toBeHidden();
  await expect(page.locator('#objective-whisper')).toBeVisible();
  await expect(page.locator('#btn-goal-hint')).toBeVisible();
  await expect(page.locator('#btn-goal-guide')).toBeVisible();

  // 2. Click "Guide Me" to walk straight to Leela's Chai Stall -> triggers cliffhanger cutscene -> inspect phone & till
  await page.click('#btn-goal-guide');
  await expect(page.locator('#action-btn')).toBeVisible();
  await page.click('#action-btn');
  await expect(page.locator('#cutscene-overlay')).toBeVisible();
  await page.click('#cs-skip');

  await page.click('[data-act-id="read_phone_and_till"]');
  await expect(page.locator('#kpi-score-btn')).toBeVisible();
  await expect(page.locator('#kpi-notebook-btn')).toBeVisible();
  await page.click('#sheet-close');

  // 3. Talk to Leela & test live Cloudflare Workers AI interrogation
  await page.evaluate(() => window.__monsoonLake.teleportNear(-3.2, 6.8));
  await page.click('#action-btn');
  await page.fill('#sp-ai-input', 'What does order O17 show on your checkout screen?');
  await page.click('#sp-ai-submit');
  await expect(page.locator('#sp-reply-box')).toContainText('two hot cups of chai');
  await page.click('#sheet-close');

  // 4. Control Tent Replay Desk -> read request journal A1/K17
  await page.evaluate(() => window.__monsoonLake.teleportNear(-2.8, -23.5));
  await page.click('#action-btn');
  await page.click('[data-act-id="read_request_journal"]');
  await page.click('#sheet-close');

  // 5. Ira's Pontoon Ledger -> discover Capture C9 for K17 -> pulses single bottom-center Goal Dock with takeaway!
  await page.evaluate(() => window.__monsoonLake.teleportNear(-22.2, -9.8));
  await page.click('#action-btn');
  await page.click('[data-act-id="read_processor_receipt"]');
  await expect(page.locator('#btn-open-codex')).toBeVisible();
  await page.click('#sheet-close');
  await expect(page.locator('#objective-whisper')).toBeVisible();
  await expect(page.locator('#insight-card')).toBeVisible();

  // 6. Replay Desk -> optional experiment (save checkpoint + Kabir's "scan again" double-charge -> Stability hit -> Rewind) -> Pet Nimbus heal -> Retry same key K17 -> Mission 1 WON!
  await page.evaluate(() => window.__monsoonLake.teleportNear(-2.8, -23.5));
  await page.click('#action-btn');
  await page.locator('details.deep-dive-drawer:not(.locked-drawer) summary').click();
  await page.click('[data-act-id="save_checkpoint"]');
  await page.locator('details.deep-dive-drawer:not(.locked-drawer) summary').click();
  await page.click('[data-act-id="try_scan_again"]');
  await expect(page.locator('#kpi-stability')).toBeVisible();
  await expect(page.locator('#stat-stability')).toHaveText('80%');
  await page.click('[data-act-id="rewind_the_experiment"]');
  await page.click('#sheet-close');

  // Pet stationary bazaar cat Nimbus (-6.5, 2.0) -> heals Stability (+15% -> 95%)
  await page.evaluate(() => window.__monsoonLake.teleportNear(-6.5, 2.0));
  await expect(page.locator('#action-label')).toContainText('Pet Nimbus');
  await page.click('#action-btn');
  await expect(page.locator('#stat-stability')).toHaveText('95%');

  // Back to Replay Desk -> retry same key K17 -> Mission 1 won!
  await page.evaluate(() => window.__monsoonLake.teleportNear(-2.8, -23.5));
  await page.click('#action-btn');
  await page.click('[data-act-id="retry_same_key"]');
  const state = await page.evaluate(() => window.__monsoonLake.getState());
  expect(state.simM1Won).toBe(true);
  expect(state.completedMissions).toContain('m1_chai_100');
});

test('iPhone viewport renders minimal HUD, touch thumbstick, and never clips revealed KPIs', async ({ browser, baseURL }) => {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true
  });
  const page = await context.newPage();
  await stubExternal(page);
  await page.goto('/sev1/');
  await page.click('#cs-skip');
  await expect(page.locator('#touch-joystick')).toBeVisible();
  await expect(page.locator('#kpi-score-btn')).toBeHidden();

  await page.evaluate(() => {
    for (const id of ['kpi-stability', 'kpi-score-btn', 'kpi-notebook-btn']) {
      document.getElementById(id).hidden = false;
    }
  });
  const maxRight = await page.locator('.kpi-pill').evaluateAll(els =>
    Math.max(...els.map(el => el.getBoundingClientRect().right))
  );
  expect(maxRight).toBeLessThanOrEqual(390);
  await context.close();
});
