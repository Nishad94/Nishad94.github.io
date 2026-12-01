import { test, expect } from '@playwright/test';

const TINY_THREE_STUB = `
export class Color { constructor(){} setHex(){} clone(){return this;} copy(){return this;} }
export class Vector3 { constructor(x=0,y=0,z=0){this.x=x;this.y=y;this.z=z;} set(x,y,z){this.x=x;this.y=y;this.z=z;return this;} project(){return this;} }
export class Box3 { constructor(){this.min={x:0,y:0,z:0};this.max={x:1,y:1,z:1};} setFromObject(){return this;} getSize(t){t.x=1;t.y=1;t.z=1;return t;} getCenter(t){t.x=0;t.y=0.5;t.z=0;return t;} }
export class FogExp2 { constructor(){this.color=new Color();} }
export class Scene { constructor(){this.background=null;this.environment=null;} add(){} remove(){} }
export class PerspectiveCamera { constructor(){this.position={set(){}};} updateProjectionMatrix(){} lookAt(){} }
export class Group { constructor(){this.position={set(){},x:0,y:0,z:0};this.rotation={x:0,y:0,z:0};this.scale={setScalar(){},set(){}};this.visible=true;this.children=[];} add(){} traverse(){} }
export class Mesh { constructor(g,m){this.geometry=g||{dispose(){}};this.material=m||{dispose(){},opacity:1};this.position={set(){},x:0,y:0,z:0};this.rotation={x:0,y:0,z:0};this.scale={setScalar(){},set(){}};this.castShadow=false;this.receiveShadow=false;} clone(){return new Mesh(this.geometry,this.material);} }
class Geo { dispose(){} }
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
class Mat { constructor(){this.color=new Color();this.emissive=new Color();} clone(){return new Mat();} dispose(){} }
export class MeshBasicMaterial extends Mat {}
export class MeshStandardMaterial extends Mat {}
export class MeshPhysicalMaterial extends Mat {}
export class ShaderMaterial extends Mat { constructor(o){super();this.uniforms=o?.uniforms||{};} }
export class CanvasTexture {}
export class TextureLoader { load(){ return { wrapS:0, wrapT:0, repeat:{set(){}}, colorSpace:'', anisotropy:1 }; } }
export class HemisphereLight { constructor(){this.color=new Color();this.groundColor=new Color();} }
export class DirectionalLight { constructor(){this.color=new Color();this.position={set(){}};this.shadow={mapSize:{set(){}},camera:{left:0,right:0,top:0,bottom:0,near:0,far:0}};} }
export class PointLight { constructor(){this.position={set(){}};} }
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
export const LoopOnce = 2200;
`;

const TINY_ADDON_STUB = `
export class GLTFLoader { load(_u, _ok, _p, err){ if (err) err(new Error('stub')); } }
export class RGBELoader { setDataType(){return this;} load(_u, _ok, _p, err){ if (err) err(new Error('stub')); } }
export function clone(obj){ return obj; }
`;

async function stubThree(page) {
  await page.route('https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js', route =>
    route.fulfill({ contentType: 'application/javascript', body: TINY_THREE_STUB })
  );
  await page.route('https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/**', route =>
    route.fulfill({ contentType: 'application/javascript', body: TINY_ADDON_STUB })
  );
}

test('homepage navbar links to /sev1/ and internal markdown docs stay out of _site', async ({ page, request }) => {
  await page.goto('/');
  const gameLink = page.locator('nav.tabs a.tab-game');
  await expect(gameLink).toBeVisible();
  await expect(gameLink).toHaveAttribute('href', '/sev1/');

  expect((await request.get('/sev1/DESIGN.md')).status()).toBe(404);
  expect((await request.get('/sev1/ASSETS-LICENSE.md')).status()).toBe(404);

  const sitemap = await (await request.get('/sitemap.xml')).text();
  expect(sitemap).toContain('/sev1/');
});

test('progressive minimal HUD starts clean, earns points & power-ups, promotes SWE-1 -> SWE-2, and solves Level 2', async ({ page }) => {
  await stubThree(page);
  await page.route('https://nishad-sev1-ai.nishad-dawkhar94.workers.dev/chat', async route => {
    const body = route.request().postDataJSON();
    expect(body.specialistId).toBe('maya_kafka');
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        reply: 'Mocked Workers AI: poll batches exceed max.poll.interval.ms=30000 and trigger rebalances.',
        specialistId: 'maya_kafka',
        model: '@cf/meta/llama-3.1-8b-instruct-fp8-fast'
      })
    });
  });

  await page.goto('/sev1/');
  await expect(page.getByRole('heading', { name: /Level 1 \(SWE-1\)/ })).toBeVisible();
  await page.click('#btn-start-play');
  await expect(page.locator('#modal-backdrop')).toBeHidden();

  // Progressive HUD: KPI clutter starts hidden until earned!
  await expect(page.locator('#action-btn')).toBeHidden();
  await expect(page.locator('#kpi-score-btn')).toBeHidden();
  await expect(page.locator('#kpi-clues')).toBeHidden();
  await expect(page.locator('#kpi-exposure')).toBeHidden();
  await expect(page.locator('#btn-open-board')).toBeHidden();
  await expect(page.locator('#rank-badge')).toHaveText('SWE-1');

  // Level 1 (SWE-1): Inspect Merchant Kiosk -> unlocks symptom clue + Intuition Points KPI!
  await page.evaluate(() => window.__rootCauseWilds.teleportNear(5.5, 6.5));
  await expect(page.locator('#action-btn')).toBeVisible();
  await page.click('#action-btn');
  await page.click('[data-act-id="l1_read_traffic_graph"]');
  await expect(page.locator('#kpi-score-btn')).toBeVisible();
  await expect(page.locator('#kpi-clues')).toBeVisible();
  await expect(page.locator('#btn-open-board')).toBeVisible();
  await page.click('#sheet-close');

  // Inspect Gateway/Cache desk -> unlock TTL=0 cause clue + Codex
  await page.evaluate(() => window.__rootCauseWilds.teleportNear(22.5, -10.0));
  await page.click('#action-btn');
  await page.click('[data-act-id="l1_diff_env_config"]');
  await expect(page.locator('#btn-open-codex')).toBeVisible();
  await page.click('#sheet-close');

  // Buy SF Pour-Over Sprint power-up using earned Intuition Points!
  await page.click('#kpi-score-btn');
  await page.click('[data-buy-powerup="espresso_sprint"]');
  await expect(page.locator('[data-buy-powerup="espresso_sprint"]')).toHaveText('✓ Active');
  await page.click('#sheet-close');

  // Test GTA/COD negative feedback (wrong mitigation drops Stability -> reveals Stability bar)
  await page.click('#btn-open-board');
  await page.check('input[name="mitigation-plan"][value="l1_restart_db"]');
  await page.click('#btn-execute-plan');
  await expect(page.locator('#kpi-stability')).toBeVisible();
  await expect(page.locator('#stat-stability')).toHaveText('75%');
  await page.click('#sheet-close');

  // Take cover by petting stationary campus cat Pixel to heal Stability (+15% -> 90%)!
  await page.evaluate(() => window.__rootCauseWilds.teleportNear(-2.6, 0.4));
  await expect(page.locator('#action-label')).toContainText('Pet Pixel');
  await page.click('#action-btn');
  await expect(page.locator('#stat-stability')).toHaveText('90%');

  // Execute correct Level 1 fix -> PROMOTED TO SWE-2!
  await page.click('#btn-open-board');
  await page.check('input[name="mitigation-plan"][value="l1_restore_ttl_jitter"]');
  await page.click('#btn-execute-plan');
  await expect(page.locator('.debrief-banner')).toContainText('PROMOTED TO SWE-2');
  await expect(page.locator('#rank-badge')).toHaveText('SWE-2');

  // Advance to Level 2 (Senior/Staff Phantom Charge) and verify live AI intuition + S-Rank win
  await page.click('#btn-advance-l2');
  await page.click('#btn-start-play');

  await page.evaluate(() => window.__rootCauseWilds.teleportNear(-22.5, -10.0));
  await page.click('#action-btn');
  await page.click('[data-act-id="describe_consumer_group"]');
  await page.click('#sheet-close');

  await page.evaluate(() => window.__rootCauseWilds.teleportNear(-17.5, -6.0));
  await page.click('#action-btn');
  await page.fill('#sp-ai-input', 'Is max.poll.interval.ms causing consumer rebalances?');
  await page.click('#sp-ai-submit');
  await expect(page.locator('#sp-reply-box')).toContainText('Mocked Workers AI');
  await page.click('#sheet-close');

  await page.evaluate(() => window.__rootCauseWilds.teleportNear(22.5, -10.0));
  await page.click('#action-btn');
  await page.click('[data-act-id="diff_pi_99421"]');
  await page.click('[data-act-id="open_hotfix_diff"]');
  await page.click('#sheet-close');

  await page.evaluate(() => window.__rootCauseWilds.teleportNear(-7.5, -24.5));
  await page.click('#action-btn');
  await page.click('[data-act-id="inspect_ledger_schema"]');
  await page.click('#sheet-close');

  await page.click('#btn-open-board');
  await page.check('input[name="mitigation-plan"][value="surgical_idempotent_containment"]');
  await page.click('#btn-execute-plan');
  await expect(page.locator('.debrief-banner')).toContainText('S-Rank Resolution');
  await expect(page.locator('#rank-badge')).toHaveText('STAFF');
});

test('iPhone viewport renders minimal HUD, touch thumbstick, and never clips revealed KPIs', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true
  });
  const page = await context.newPage();
  await stubThree(page);
  await page.goto('http://127.0.0.1:18765/sev1/');
  await page.click('#btn-start-play');
  await expect(page.locator('#touch-joystick')).toBeVisible();
  await expect(page.locator('#kpi-score-btn')).toBeHidden();

  // Switch to Level 2 and force all KPIs visible; assert zero horizontal clipping past 390px
  await page.evaluate(() => {
    window.__rootCauseWilds.setLevel('staff_phantom_charge');
    for (const id of ['kpi-stability', 'kpi-score-btn', 'kpi-clues', 'kpi-exposure']) {
      document.getElementById(id).hidden = false;
    }
  });
  const maxRight = await page.locator('.kpi-pill').evaluateAll(els =>
    Math.max(...els.map(el => el.getBoundingClientRect().right))
  );
  expect(maxRight).toBeLessThanOrEqual(390);
  await context.close();
});
