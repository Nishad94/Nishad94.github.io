import { test, expect } from '@playwright/test';

const TINY_THREE_STUB = `
export class Color { constructor(){} setHex(){} }
export class Vector3 { constructor(x=0,y=0,z=0){this.x=x;this.y=y;this.z=z;} set(x,y,z){this.x=x;this.y=y;this.z=z;return this;} project(){return this;} }
export class FogExp2 {}
export class Scene { add(){} remove(){} }
export class PerspectiveCamera { constructor(){this.position={set(){}};} updateProjectionMatrix(){} lookAt(){} }
export class Group { constructor(){this.position={set(){},x:0,y:0,z:0};this.rotation={x:0,y:0,z:0};this.scale={setScalar(){}};this.visible=true;} add(){} }
export class Mesh { constructor(g,m){this.geometry=g||{dispose(){}};this.material=m||{dispose(){},opacity:1};this.position={set(){},x:0,y:0,z:0};this.rotation={x:0,y:0,z:0};} clone(){return new Mesh(this.geometry,this.material);} }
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
class Mat { clone(){return new Mat();} dispose(){} }
export class MeshBasicMaterial extends Mat {}
export class MeshStandardMaterial extends Mat {}
export class MeshPhysicalMaterial extends Mat {}
export class ShaderMaterial extends Mat { constructor(o){super();this.uniforms=o?.uniforms||{};} }
export class CanvasTexture {}
export class HemisphereLight { constructor(){this.color=new Color();this.groundColor=new Color();} }
export class DirectionalLight { constructor(){this.color=new Color();this.position={set(){}};} }
export class WebGLRenderer { constructor(){ throw new Error('Headless fallback check'); } }
export const RepeatWrapping = 1000;
export const SRGBColorSpace = 'srgb';
export const DoubleSide = 2;
export const BackSide = 1;
export const ACESFilmicToneMapping = 4;
`;

test('homepage navbar links to /sev1/ and DESIGN.md is kept out of _site', async ({ page, request }) => {
  await page.goto('/');
  const gameLink = page.locator('nav.tabs a.tab-game');
  await expect(gameLink).toBeVisible();
  await expect(gameLink).toHaveAttribute('href', '/sev1/');

  const designDoc = await request.get('/sev1/DESIGN.md');
  expect(designDoc.status()).toBe(404);

  const sitemap = await (await request.get('/sitemap.xml')).text();
  expect(sitemap).toContain('/sev1/');
});

test('Root Cause Wilds end-to-end investigation, pet calm boost, AI interrogation, and S-rank mitigation', async ({ page }) => {
  await page.route('https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js', route =>
    route.fulfill({ contentType: 'application/javascript', body: TINY_THREE_STUB })
  );
  await page.route('https://nishad-sev1-ai.nishad-dawkhar94.workers.dev/chat', async route => {
    const body = route.request().postDataJSON();
    expect(body.specialistId).toBe('maya_kafka');
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        reply: 'Mocked Workers AI: poll batches exceed max.poll.interval.ms=30000 and trigger rebalances.',
        specialistId: 'maya_kafka',
        model: '@cf/meta/llama-3.1-8b-instruct'
      })
    });
  });

  await page.goto('/sev1/');
  await expect(page.getByRole('heading', { name: /Welcome to Root Cause Wilds/ })).toBeVisible();
  await page.click('#btn-start-play');
  await expect(page.locator('#modal-backdrop')).toBeHidden();
  await expect(page.locator('#action-btn')).toBeHidden();

  // Visible Quick-Walk chip reaches Kafka Pavilion without private helpers
  await page.click('[data-jump="kafka_pavilion"]');
  await expect(page.locator('#zone-indicator')).toContainText('Kafka Streaming Pavilion');

  // Pet Biscuit the Golden Retriever for Calm +1
  await page.evaluate(() => window.__rootCauseWilds.teleportNear(3.5, 8.5));
  await expect(page.locator('#action-btn')).toBeVisible();
  await expect(page.locator('#action-label')).toContainText('Pet Biscuit');
  await page.click('#action-btn');
  await expect(page.locator('#stat-calm')).toHaveText('🌿 1');

  // 1. Inspect Kafka Rack -> unlock trigger clue + Codex #01
  await page.evaluate(() => window.__rootCauseWilds.teleportNear(-22.5, -10.0));
  await expect(page.locator('#action-label')).toContainText('Inspect Kafka Rack');
  await page.click('#action-btn');
  await page.click('[data-act-id="describe_consumer_group"]');
  await expect(page.locator('#stat-clues')).toHaveText('1 / 8');
  await page.click('#sheet-close');

  // 2. Talk to Maya & verify live Workers AI interrogation
  await page.evaluate(() => window.__rootCauseWilds.teleportNear(-17.5, -6.0));
  await expect(page.locator('#action-label')).toContainText('Talk to Maya Lin');
  await page.click('#action-btn');
  await page.fill('#sp-ai-input', 'Why does the consumer group keep rebalancing?');
  await page.click('#sp-ai-submit');
  await expect(page.locator('#sp-reply-box')).toContainText('Mocked Workers AI');
  await page.click('#sheet-close');

  // 3. Inspect Gateway Trace Desk -> unlock dual_capture_trace & broken_idempotency_uuid
  await page.evaluate(() => window.__rootCauseWilds.teleportNear(22.5, -10.0));
  await expect(page.locator('#action-label')).toContainText('Open Gateway Trace');
  await page.click('#action-btn');
  await page.click('[data-act-id="diff_pi_99421"]');
  await page.click('[data-act-id="open_hotfix_diff"]');
  await page.click('#sheet-close');

  // 4. Inspect Ledger Console -> unlock ledger_missing_unique_guard
  await page.evaluate(() => window.__rootCauseWilds.teleportNear(-7.5, -24.5));
  await expect(page.locator('#action-label')).toContainText('Open Ledger Console');
  await page.click('#action-btn');
  await page.click('[data-act-id="inspect_ledger_schema"]');
  await page.click('#sheet-close');

  // 5. Open Hypothesis Board, test a trap plan first, then execute the S-Rank surgical plan
  await page.click('#btn-open-board');
  await page.check('input[name="mitigation-plan"][value="autocommit_offsets_early"]');
  await page.click('#btn-execute-plan');
  await expect(page.locator('.debrief-banner.retry')).toContainText('Duplicates Became Dropped Payments');

  await page.check('input[name="mitigation-plan"][value="surgical_idempotent_containment"]');
  await page.click('#btn-execute-plan');
  await expect(page.locator('.debrief-banner')).toContainText('S-Rank Resolution');
  await expect(page.locator('#board-ready-pill')).toHaveText('SOLVED');
});

test('iPhone viewport renders responsive HUD and touch thumbstick', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true
  });
  const page = await context.newPage();
  await page.route('https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js', route =>
    route.fulfill({ contentType: 'application/javascript', body: TINY_THREE_STUB })
  );
  await page.goto('http://127.0.0.1:18765/sev1/');
  await page.click('#btn-start-play');
  await expect(page.locator('#touch-joystick')).toBeVisible();
  await context.close();
});
