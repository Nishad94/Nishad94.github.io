import { test, expect } from '@playwright/test';

const TINY_THREE_STUB = `
export class Color { constructor(){} setHex(){} clone(){return this;} copy(){return this;} }
export class Vector2 { constructor(x=0,y=0){this.x=x;this.y=y;} }
export class Vector3 { constructor(x=0,y=0,z=0){this.x=x;this.y=y;this.z=z;} set(x,y,z){this.x=x;this.y=y;this.z=z;return this;} copy(v){this.x=v.x;this.y=v.y;this.z=v.z;return this;} project(){return this;} }
export class Box3 { constructor(){this.min={x:0,y:0,z:0};this.max={x:1,y:1,z:1};} setFromObject(){return this;} getSize(t){t.x=1;t.y=1;t.z=1;return t;} getCenter(t){t.x=0;t.y=0.5;t.z=0;return t;} }
export class FogExp2 { constructor(){this.color=new Color();} }
export class Scene { constructor(){this.background=null;this.environment=null;} add(){} remove(){} }
export class PerspectiveCamera { constructor(){this.position=new Vector3();} updateProjectionMatrix(){} lookAt(){} }
export class Group { constructor(){this.position=new Vector3();this.rotation={x:0,y:0,z:0};this.scale={setScalar(){},set(){}};this.visible=true;} add(){} }
export class Mesh { constructor(g,m){this.geometry=g||{dispose(){}};this.material=m||{dispose(){},opacity:1};this.position=new Vector3();this.rotation={x:0,y:0,z:0};this.scale={setScalar(){},set(){}};this.castShadow=false;this.receiveShadow=false;} }
class Geo { dispose(){} }
export class CircleGeometry extends Geo {}
export class BoxGeometry extends Geo {}
export class SphereGeometry extends Geo {}
export class RingGeometry extends Geo {}
export class PlaneGeometry extends Geo {}
export class CylinderGeometry extends Geo {}
export class TorusGeometry extends Geo {}
export class OctahedronGeometry extends Geo {}
class Mat { constructor(){this.color=new Color();this.emissive=new Color();} dispose(){} }
export class MeshBasicMaterial extends Mat {}
export class MeshStandardMaterial extends Mat {}
export class CanvasTexture { dispose(){} }
export class TextureLoader { load(){} }
export class HemisphereLight { constructor(){this.color=new Color();} }
export class DirectionalLight { constructor(){this.position=new Vector3();this.shadow={mapSize:{set(){}},camera:{left:0,right:0,top:0,bottom:0,near:0,far:0}};} }
export class PointLight { constructor(){this.position=new Vector3();} }
export class PMREMGenerator { constructor(){} compileEquirectangularShader(){} fromEquirectangular(){return {texture:{}};} dispose(){} }
export class WebGLRenderer { constructor(){ throw new Error('Headless 2D fallback'); } }
export const RepeatWrapping = 1000;
export const SRGBColorSpace = 'srgb';
export const NoColorSpace = '';
export const DoubleSide = 2;
export const ACESFilmicToneMapping = 4;
export const PCFSoftShadowMap = 2;
export const HalfFloatType = 1016;
`;

const TINY_ADDON_STUB = `
export class GLTFLoader { load(_u,_ok,_p,err){ if(err) err(new Error('stub')); } }
export class RGBELoader { setDataType(){return this;} load(_u,_ok,_p,err){ if(err) err(new Error('stub')); } }
export class EffectComposer { constructor(){} addPass(){} setSize(){} render(){} dispose(){} }
export class RenderPass { constructor(){} }
export class UnrealBloomPass { constructor(){} }
export class OutputPass { constructor(){} }
`;

async function stubExternal(page) {
  await page.route('https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js', route =>
    route.fulfill({ contentType: 'application/javascript', body: TINY_THREE_STUB })
  );
  await page.route('https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/**', route =>
    route.fulfill({ contentType: 'application/javascript', body: TINY_ADDON_STUB })
  );
  await page.route('https://nishad-sev1-ai.nishad-dawkhar94.workers.dev/sev2/code-review', route =>
    route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        review: 'Verdict: O(1) amortized pass. Strong integer minor-unit precision. Follow-up: how would you shard rate-limit counters across 12 API gateways?'
      })
    })
  );
  await page.route('https://nishad-sev1-ai.nishad-dawkhar94.workers.dev/sev2/design-review', route =>
    route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        review: 'Solid bar-raiser-grade ledger design: sorted lock ordering eliminates circular deadlocks and transactional outbox prevents dual-write drift.'
      })
    })
  );
  await page.route('https://nishad-sev1-ai.nishad-dawkhar94.workers.dev/sev2/chat', route =>
    route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        reply: 'Never use floating point for GBP or JPY amounts. Lock accounts in canonical sorted order inside a single transaction.'
      })
    })
  );
  await page.route('https://nishad-sev1-ai.nishad-dawkhar94.workers.dev/tts', route =>
    route.fulfill({ status: 204, body: '' })
  );
}

test('SEV-2 Triple Point ships cleanly and keeps ASSETS-LICENSE.md out of _site', async ({ request }) => {
  const res = await request.get('/sev2/');
  expect(res.status()).toBe(200);
  const html = await res.text();
  expect(html).toContain('Triple Point');
  expect(html).not.toMatch(/revolut|sovereign clearinghouse|canary wharf/i);
  for (const asset of ['app.js', 'world.js', 'curriculum.js']) {
    const file = await request.get(`/sev2/${asset}`);
    expect(file.status(), asset).toBe(200);
    expect(await file.text(), asset).not.toMatch(/revolut|sovereign clearinghouse|canary wharf/i);
  }
  const lic = await request.get('/sev2/ASSETS-LICENSE.md');
  expect(lic.status()).toBe(404);
});

test('SEV-2 gameplay loop: briefing, Python IDE + Staff Review, Chaos Lab, Trivia, Gate 1 Unlock & Dossier', async ({ page }) => {
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  await stubExternal(page);

  await page.goto('/sev2/');
  await expect(page).toHaveTitle(/Triple Point \(SEV-2\)/);
  await expect(page.locator('#briefing-overlay')).toBeVisible();
  await expect(page.locator('.br-title')).toHaveText('Triple Point');
  await expect(page.locator('.br-kicker')).toContainText('PUNE MONSOON');
  await expect(page.locator('.br-kicker')).toContainText('SAN FRANCISCO FOG');
  await expect(page.locator('.br-kicker')).toContainText('NEW YORK STEAM');
  await page.click('#btn-enter-citadel');
  await expect(page.locator('#hud-top')).toBeVisible();
  await expect(page.locator('.game-title')).toHaveText('Triple Point');
  await expect(page.locator('#hud-wing-name')).toHaveText('Pune Monsoon Atrium');
  await expect(page.locator('#minimap-panel')).toBeVisible();
  await expect(page.locator('#objective-dock')).toBeVisible();

  // Open Python Coding IDE for Gate 1 -> verify syntax highlighting, autocomplete & Staff AI Code Review
  await page.evaluate(() => window.__citadel.openCoding('py_rate_limiter'));
  await expect(page.locator('#py-code-editor')).toBeVisible();
  await expect(page.locator('#py-code-highlight .tok-kw').first()).toBeVisible();
  await expect(page.locator('#py-code-highlight .tok-def').first()).toBeVisible();
  // Trigger autocomplete for Python keyword/local identifier & test smart Python auto-indentation
  await page.locator('#py-code-editor').focus();
  await page.evaluate(() => {
    const ed = document.getElementById('py-code-editor');
    ed.value = 'def helper(x):\n    y = x + 1';
    ed.selectionStart = ed.selectionEnd = ed.value.length;
    ed.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.keyboard.press('Enter');
  await page.keyboard.type('return y');
  await page.keyboard.press('Enter');
  const indented = await page.locator('#py-code-editor').inputValue();
  expect(indented).toBe('def helper(x):\n    y = x + 1\n    return y\n');

  // Verify rainbow bracket colorization & active matching brace pair highlight!
  await page.evaluate(() => {
    const ed = document.getElementById('py-code-editor');
    ed.selectionStart = ed.selectionEnd = 11; // right after '(' in 'def helper(x):'
    ed.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  await expect(page.locator('#py-code-highlight .tok-br-match')).toHaveCount(2);

  await page.evaluate(() => {
    const ed = document.getElementById('py-code-editor');
    ed.value += 'ret';
    ed.selectionStart = ed.selectionEnd = ed.value.length;
    ed.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect(page.locator('#py-ac-popup')).toBeVisible();
  await expect(page.locator('#py-ac-popup')).toContainText('return');
  // Verify Live Coding Interviewer Q&A + Hint Penalty Points System!
  await page.route('https://nishad-sev1-ai.nishad-dawkhar94.workers.dev/sev2/interviewer-ask', route =>
    route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        reply: 'Good clarification: cost <= 0 should raise ValueError, and cost > capacity returns False without modifying tokens.',
        tier: 'clarification',
        penalty: 0
      })
    })
  );
  await page.fill('#ide-interviewer-input', 'Should cost=0 raise ValueError or return False?');
  await page.click('#ide-interviewer-submit');
  await expect(page.locator('#iv-log')).toContainText('cost <= 0 should raise ValueError');
  await expect(page.locator('#stat-points')).toHaveText('15 pts');

  // Asking for full code incurs -40 pts heavy hint penalty (floored at 0) and shows heavy_hint badge!
  await page.fill('#ide-interviewer-input', 'Please write the full solution code for me');
  await page.click('#ide-interviewer-submit');
  await expect(page.locator('#iv-log .iv-tier.heavy_hint')).toBeVisible();
  await expect(page.locator('#stat-points')).toHaveText('0 pts');

  await page.click('#btn-staff-review');
  await expect(page.locator('.staff-review-box')).toContainText('O(1) amortized');
  await page.click('#sheet-close');

  // Open Chaos Lab 1, test naive failure, then pick bar-raiser-grade passing options & get Staff Design Review
  await page.evaluate(() => window.__citadel.openLab('lab_acid_ledger'));
  await page.click('#btn-fire-chaos');
  await expect(page.locator('.story-box').nth(1)).toContainText('PRODUCTION FAILURE');
  await page.click('#sheet-close');

  // Unlock Gate 1 via clearing Gate 1 Python + Atrium Trivia -> verify Gate 1 unlocks!
  await page.evaluate(() => {
    window.__citadel.markCodingSolved('py_rate_limiter');
    window.__citadel.markDeckCleared('deck_atrium');
  });
  await expect(page.locator('#stat-gates')).toHaveText('1 / 4');

  // Verify NPC live AI Q&A automatically streams from self-hosted Qwen3.5-9B if Cloudflare Workers AI hits daily neuron cap!
  await page.route('https://nishad-sev1-ai.nishad-dawkhar94.workers.dev/sev2/chat', route =>
    route.fulfill({ status: 502, contentType: 'application/json', body: JSON.stringify({ error: 'ai_failed' }) })
  );
  await page.route('https://nishad-ai-laptop.nishad-dawkhar94.workers.dev**', route =>
    route.fulfill({
      status: 200,
      contentType: 'text/event-stream',
      body: 'data: {"delta":"Stand-in Processing approves card taps within offline risk limits ","finish_reason":null}\n\ndata: {"delta":"while upstream schemes are unreachable.","finish_reason":"stop"}\n\n'
    })
  );
  await page.evaluate(() => window.__citadel.teleportNear(5.5, 16.5));
  await page.click('#action-btn');
  await page.fill('#npc-ai-input', 'How does Stand-in Processing work?');
  await page.click('#npc-ai-submit');
  await expect(page.locator('#npc-reply-box')).toContainText('Stand-in Processing approves card taps');
  await page.click('#sheet-close');

  // Verify Manual Save + Hiring Committee Dossier
  await page.click('#btn-open-menu');
  await expect(page.locator('[data-jump-wing]')).toHaveCount(5);
  await expect(page.locator('[data-jump-wing="wing_0_atrium"]')).toContainText('Pune Monsoon Atrium');
  await expect(page.locator('[data-jump-wing="wing_1_vault"]')).toContainText('San Francisco Fog Ledger Vault');
  await expect(page.locator('[data-jump-wing="wing_2_pit"]')).toContainText('New York Steam Trading Pit');
  await expect(page.locator('#modal-sheet')).not.toContainText(/revolut|sovereign|canary/i);
  await page.click('#m-save');
  await page.click('#m-dossier');
  await expect(page.locator('#modal-title')).toContainText('Senior FinTech Readiness');
  await page.click('#sheet-close');

  expect(errors).toEqual([]);
});
