import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  INTERIORS,
  INTERIOR_LIST,
  getInteriorById,
  getInteriorForMap,
  getPlaqueById,
  getNextPlaque,
  isValidMode
} from '../fogsplit/interiors-data.js';
import { ROSTER_BY_ID } from '../fogsplit/pune/people-data.js';

function assertVec3(v, label) {
  assert.ok(Array.isArray(v) && v.length === 3, `${label} must be a 3-element vector`);
  for (const n of v) assert.ok(typeof n === 'number' && Number.isFinite(n), `${label} must contain finite numbers`);
}

function vecDist(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

test('interiors catalog: lookup helpers return exact definitions and null for unknown ids', () => {
  assert.equal(INTERIOR_LIST.length, 2);
  assert.deepEqual(Object.keys(INTERIORS).sort(), ['golden-gate-bridge', 'shaniwar-wada']);

  assert.equal(getInteriorById('shaniwar-wada'), INTERIORS['shaniwar-wada']);
  assert.equal(getInteriorById('golden-gate-bridge'), INTERIORS['golden-gate-bridge']);
  assert.equal(getInteriorById('unknown'), null);
  assert.equal(getInteriorById(''), null);
  assert.equal(getInteriorById('__proto__'), null);

  assert.equal(getInteriorForMap('pune')?.id, 'shaniwar-wada');
  assert.equal(getInteriorForMap('sf')?.id, 'golden-gate-bridge');
  assert.equal(getInteriorForMap('nyc'), null);
  assert.equal(getInteriorForMap(null), null);
});

test('shaniwar-wada: Peshwai metadata, modes, Anand Joshi guide, and all 7 historical plaques', () => {
  const sw = INTERIORS['shaniwar-wada'];
  assert.equal(sw.mapId, 'pune');
  assert.equal(sw.landmarkId, 'shaniwar-wada');
  assert.equal(sw.name, 'Shaniwar Wada');
  assert.match(sw.subtitle, /1732/);
  assert.match(sw.fidelityNote, /1732.*1828/i);
  assert.equal(sw.portalLabel, '🏰 Enter Shaniwar Wada');
  assert.equal(sw.defaultMode, '1732');
  assert.deepEqual(sw.modes.map(m => m.id), ['1732', 'present']);
  assertVec3(sw.cameraDefault.pos, 'shaniwar-wada cameraDefault.pos');
  assertVec3(sw.cameraDefault.target, 'shaniwar-wada cameraDefault.target');

  // Guide matches the Pune people roster entry for Anand Joshi
  assert.equal(sw.guide.personId, 'anand-joshi');
  assert.equal(sw.guide.name, 'Anand Joshi');
  assert.ok(ROSTER_BY_ID[sw.guide.personId], 'Anand Joshi must exist in Pune ROSTER_BY_ID');
  assertVec3(sw.guide.pos, 'guide.pos');

  const expectedIds = [
    'foundation-1732',
    'dilli-darwaza',
    'ganesh-mahal',
    'hazari-karanje',
    'mastani-darwaza',
    'maratha-zenith',
    'great-fire-1828'
  ];
  assert.deepEqual(sw.plaques.map(p => p.id), expectedIds);

  sw.plaques.forEach((p, i) => {
    assert.equal(p.number, i + 1, `${p.id} sequential numbering`);
    assert.ok(p.title.length >= 10 && p.era.length >= 4 && p.summary.length >= 20);
    assert.ok(p.detail.length >= 140, `${p.id} must have a rich multi-sentence historical story`);
    assertVec3(p.pos, `${p.id}.pos`);
    assertVec3(p.camPos, `${p.id}.camPos`);
    assertVec3(p.lookAt, `${p.id}.lookAt`);
    // Every plaque sits inside the 14x14 courtyard walls
    assert.ok(Math.abs(p.pos[0]) < 6.4 && Math.abs(p.pos[2]) < 6.4, `${p.id}.pos inside courtyard`);
    assert.ok(vecDist(p.camPos, p.lookAt) >= 1.5, `${p.id} camera must stand clear of lookAt`);
  });
});

test('golden-gate-bridge: 1937 Art Deco metadata and all 5 engineering/history plaques', () => {
  const gg = INTERIORS['golden-gate-bridge'];
  assert.equal(gg.mapId, 'sf');
  assert.equal(gg.landmarkId, 'golden-gate-bridge');
  assert.equal(gg.name, 'Golden Gate Bridge');
  assert.match(gg.subtitle, /1937/);
  assert.match(gg.fidelityNote, /1937.*Art Deco/i);
  assert.equal(gg.portalLabel, '🌉 Enter GG Bridge');
  assert.equal(gg.defaultMode, '1937');
  assert.deepEqual(gg.modes.map(m => m.id), ['1937']);
  assert.equal(gg.guide, null);
  assertVec3(gg.cameraDefault.pos, 'gg cameraDefault.pos');
  assertVec3(gg.cameraDefault.target, 'gg cameraDefault.target');

  const expectedIds = [
    'art-deco-orange',
    'cable-spinning',
    'safety-net',
    'wind-and-fog',
    'opening-day'
  ];
  assert.deepEqual(gg.plaques.map(p => p.id), expectedIds);

  gg.plaques.forEach((p, i) => {
    assert.equal(p.number, i + 1, `${p.id} sequential numbering`);
    assert.ok(p.title.length >= 10 && p.era.length >= 4 && p.summary.length >= 20);
    assert.ok(p.detail.length >= 140, `${p.id} must have a rich multi-sentence engineering story`);
    assertVec3(p.pos, `${p.id}.pos`);
    assertVec3(p.camPos, `${p.id}.camPos`);
    assertVec3(p.lookAt, `${p.id}.lookAt`);
    assert.ok(vecDist(p.camPos, p.lookAt) >= 1.5, `${p.id} camera must stand clear of lookAt`);
  });
});

test('plaque navigation and mode validation helpers wrap cleanly', () => {
  assert.equal(isValidMode('shaniwar-wada', '1732'), true);
  assert.equal(isValidMode('shaniwar-wada', 'present'), true);
  assert.equal(isValidMode('shaniwar-wada', '1937'), false);
  assert.equal(isValidMode('golden-gate-bridge', '1937'), true);
  assert.equal(isValidMode('golden-gate-bridge', 'present'), false);
  assert.equal(isValidMode('missing', '1732'), false);

  assert.equal(getPlaqueById('shaniwar-wada', 'hazari-karanje')?.number, 4);
  assert.equal(getPlaqueById('shaniwar-wada', 'nope'), null);

  assert.equal(getNextPlaque('shaniwar-wada', 'great-fire-1828', 1)?.id, 'foundation-1732');
  assert.equal(getNextPlaque('shaniwar-wada', 'foundation-1732', -1)?.id, 'great-fire-1828');
  assert.equal(getNextPlaque('golden-gate-bridge', 'opening-day', 1)?.id, 'art-deco-orange');
  assert.equal(getNextPlaque('golden-gate-bridge', 'art-deco-orange', -1)?.id, 'opening-day');
  assert.equal(getNextPlaque('golden-gate-bridge', null, 1)?.id, 'art-deco-orange');
  assert.equal(getNextPlaque('missing', 'x', 1), null);
});

test('interiors-data stays pure (no THREE/DOM) and interiors.js implements full lifecycle & disposal contracts', () => {
  const dataSrc = readFileSync(new URL('../fogsplit/interiors-data.js', import.meta.url), 'utf8');
  assert.doesNotMatch(dataSrc, /from\s+['"]three|document\.|window\./, 'interiors-data.js must stay pure');

  const sceneSrc = readFileSync(new URL('../fogsplit/interiors.js', import.meta.url), 'utf8');
  assert.match(sceneSrc, /export function createInteriorExplorer\(/);
  for (const method of ['enter', 'exit', 'isActive', 'getActiveId', 'getMode', 'setMode', 'selectPlaque', 'update', 'pick', 'getInfo', 'dispose']) {
    assert.match(sceneSrc, new RegExp(`\\b${method}\\b`), `createInteriorExplorer must expose ${method}`);
  }
  assert.match(sceneSrc, /controls\.minDistance\s*=\s*1\.6/);
  assert.match(sceneSrc, /controls\.maxDistance\s*=\s*15/);
  assert.match(sceneSrc, /camera\.near\s*=\s*0\.08/);
  assert.match(sceneSrc, /playInteriorChime/);
  assert.match(sceneSrc, /e\.key\s*===\s*['"]Escape['"]/);
  assert.match(sceneSrc, /#ff6a00/i, 'Bhagwa Zenda saffron banner present');
  assert.match(sceneSrc, /#c03922/i, 'Golden Gate International Orange steel present');
  assert.match(sceneSrc, /disposeAll/);
  const enterFn = sceneSrc.slice(sceneSrc.indexOf('function enter('), sceneSrc.indexOf('function exit('));
  const onEnterPos = enterFn.indexOf('onEnter?.(');
  const applyCamPos = enterFn.indexOf('applyCameraGoal(');
  assert.ok(onEnterPos > 0 && applyCamPos > onEnterPos, 'onEnter must run before applyCameraGoal so instant entry saves the outer city camera');

  // Every outer chrome container made inert in world.js must also be visually hidden in calm-hud.css during interior visits.
  const worldSrc = readFileSync(new URL('../fogsplit/world.js', import.meta.url), 'utf8');
  const cssSrc = readFileSync(new URL('../fogsplit/calm-hud.css', import.meta.url), 'utf8');
  const selMatch = worldSrc.match(/OUTER_CHROME_SELECTORS\s*=\s*'([^']+)'/);
  assert.ok(selMatch, 'OUTER_CHROME_SELECTORS must exist in world.js');
  for (const rawSel of selMatch[1].split(',').map(s => s.trim())) {
    const cssSel = rawSel === '#whisper-bar' ? '.whisper-bar' : rawSel === '#overlay-layer' ? '.overlay-layer' : rawSel;
    assert.ok(cssSrc.includes(`body.interior-active ${cssSel}`), `calm-hud.css must hide ${cssSel} under body.interior-active`);
  }
  assert.match(worldSrc, /if\s*\(!streetMode && !people\?\.peopleMode && !people\?\.selected\)\s*\{\s*releaseOrbitLimits\(\);/, 'onExit must restore orbit limits when neither People mode nor selection is active');
});
