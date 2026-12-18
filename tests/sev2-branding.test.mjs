import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import * as curriculum from '../sev2/curriculum.js';

const { WORLD_META, WINGS, GATES, CAST, STATIONS, PYTHON_CHALLENGES, CHAOS_LABS, TRIVIA_DECKS } = curriculum;
const root = join(import.meta.dirname, '..');
const read = file => readFile(join(root, file), 'utf8');

// The old themed brand must not come back in anything the player or the AI can see.
const OLD_BRAND = /revolut|sovereign clearinghouse|canary wharf/i;

test('SEV-2 is branded Triple Point while keeping its stable ids, URL and save keys', async () => {
  assert.equal(WORLD_META.title, 'Triple Point');
  assert.match(WORLD_META.subtitle, /Three cities\. One ledger\./);
  assert.match(WORLD_META.targetCompany, /fictional/i);
  // Renaming the display name must not orphan saved progress or break links.
  assert.equal(WORLD_META.id, 'sev2_clearinghouse');
  const app = await read('sev2/app.js');
  assert.match(app, /const SAVE_KEY = 'nishad_sev2_citadel_save_v1';/);
  assert.match(app, /const GFX_KEY = 'nishad_sev2_gfx_preset';/);
});

test('the three virtual cities (Pune, San Francisco, New York) name the first three wings', () => {
  assert.match(WINGS[0].label, /Pune/);
  assert.match(WINGS[1].label, /San Francisco/);
  assert.match(WINGS[2].label, /New York/);
  assert.match(WINGS[3].label, /Three-City/);
  assert.match(WINGS[4].label, /Triple Point/);
  assert.match(WINGS[0].tagline, /monsoon/i);
  assert.match(WINGS[1].tagline, /fog/i);
  assert.match(WINGS[2].tagline, /steam/i);
});

test('wing labels keep the "Wing N · " prefix that the HUD strips, and ids stay stable', () => {
  assert.deepEqual(WINGS.map(w => w.id), ['wing_0_atrium', 'wing_1_vault', 'wing_2_pit', 'wing_3_spire', 'wing_4_penthouse']);
  assert.deepEqual(GATES.map(g => g.id), ['gate_1_perimeter', 'gate_2_vault', 'gate_3_airlock', 'gate_4_penthouse']);
  WINGS.forEach((wing, index) => {
    assert.match(wing.label, new RegExp(`^Wing ${index} · \\S`));
    assert.ok(wing.label.replace(/^Wing \d+\s*·\s*/i, '').length > 3);
  });
});

test('gate unlock lines name wings that actually exist', () => {
  const names = WINGS.map(w => w.label.replace(/^Wing \d+\s*·\s*/i, ''));
  assert.ok(GATES[0].unlockSub.includes(names[1]), GATES[0].unlockSub);
  assert.ok(GATES[1].unlockSub.includes(names[2]), GATES[1].unlockSub);
});

test('the curriculum exposes no old brand text, and rounds live under loopRound', () => {
  assert.doesNotMatch(JSON.stringify({ WORLD_META, WINGS, GATES, CAST, STATIONS, PYTHON_CHALLENGES, CHAOS_LABS, TRIVIA_DECKS }), OLD_BRAND);
  for (const item of [...PYTHON_CHALLENGES, ...CHAOS_LABS]) {
    assert.equal(typeof item.loopRound, 'string', `${item.id} loopRound`);
    assert.ok(item.loopRound.length > 3, item.id);
    assert.equal('revolutRound' in item, false, item.id);
    assert.ok(item.companyFlavor && !OLD_BRAND.test(item.companyFlavor), item.id);
  }
});

test('the Python hidden test suites and currencies are untouched by the rebrand', () => {
  const ledger = PYTHON_CHALLENGES.find(c => c.id === 'py_double_entry_ledger');
  assert.ok(ledger, 'ledger challenge');
  assert.match(ledger.testSuitePy, /GBP/);
  assert.match(ledger.testSuitePy, /12684/);
  assert.equal(PYTHON_CHALLENGES.length, 7);
  assert.equal(CHAOS_LABS.length, 3);
});

test('no shipped SEV-2 file, worker prompt or launcher link carries the old brand', async () => {
  const files = [
    'worker/sev1-ai-worker.js', 'sev1/app.js', 'studio/app.js', 'AGENTS.md', 'MEMORY.md',
    ...(await readdir(join(root, 'sev2'))).filter(name => /\.(js|html|css|md)$/.test(name)).map(name => `sev2/${name}`)
  ];
  for (const file of files) assert.doesNotMatch(await read(file), OLD_BRAND, file);
});

test('the briefing, HUD and page metadata use the Triple Point name and the HUD default matches wing 0', async () => {
  const html = await read('sev2/index.html');
  assert.match(html, /<title>Triple Point \(SEV-2\)/);
  assert.match(html, /<h1 class="br-title">Triple Point<\/h1>/);
  assert.match(html, /PUNE MONSOON · SAN FRANCISCO FOG · NEW YORK STEAM/);
  assert.match(html, /<span class="game-title">Triple Point<\/span>/);
  assert.match(html, /Enter Triple Point/);
  assert.match(html, /<meta name="description" content="Triple Point: three cities, one ledger\./);
  const zoneChip = html.match(/id="hud-wing-name">([^<]+)</)?.[1];
  assert.equal(zoneChip, WINGS[0].label.replace(/^Wing \d+\s*·\s*/i, ''));
  // The briefing card is not scrollable, so the rebrand must not add a second lead paragraph.
  assert.equal((html.match(/class="br-lead"/g) || []).length, 1);
});

test('3D wing marquees and in-game welcome card follow the wing names', async () => {
  const world = await read('sev2/world.js');
  assert.match(world, /PUNE MONSOON ATRIUM/);
  assert.match(world, /SAN FRANCISCO FOG LEDGER VAULT/);
  assert.match(world, /NEW YORK STEAM TRADING PIT/);
  assert.match(world, /TRIPLE POINT PENTHOUSE/);
  // Longer city names are squeezed onto the sign instead of overflowing it.
  assert.match(world, /fillText\(title, 512, 104, 960\)/);
  const app = await read('sev2/app.js');
  assert.match(app, /showInsightCard\('Welcome to Triple Point'/);
  const sev1 = await read('sev1/app.js');
  assert.match(sev1, /href="\/sev2\/"[^>]*>[^<]*Triple Point/);
});
