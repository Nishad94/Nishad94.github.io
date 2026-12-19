import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  ODDITIES_BY_MAP,
  ODDITY_KINDS,
  CHASE_MODES,
  getOdditiesForMap,
  getOddityById,
  isRosterBackedOddity,
  createJournalState,
  recordDiscovery,
  recordInteriorVisit,
  recordReaction,
  getMapJournalSummary,
  pickNextNudge
} from '../fogsplit/oddities-data.js';
import { inCore, lonLatToGrid, lonLatToWorld } from '../fogsplit/pune/geo.js';
import { LANDMARKS } from '../fogsplit/pune/landmarks.js';
import { ROSTER_BY_ID } from '../fogsplit/pune/people-data.js';
import { isWaterPoint } from '../fogsplit/sim.js';

const ALL_MAPS = ['sf', 'pune', 'nyc', 'stadium'];
const MAJOR_CITIES = ['sf', 'pune', 'nyc'];

test('oddities catalog covers sf, pune, nyc, and stadium with unique IDs and valid fields', () => {
  const seenIds = new Set();
  for (const mapId of ALL_MAPS) {
    const list = ODDITIES_BY_MAP[mapId];
    assert.ok(Array.isArray(list) && list.length >= 2, `${mapId} must have oddities`);
    for (const o of list) {
      assert.ok(!seenIds.has(o.id), `duplicate oddity id ${o.id}`);
      seenIds.add(o.id);
      assert.equal(o.mapId, mapId);
      assert.ok(ODDITY_KINDS.includes(o.kind), `${o.id} invalid kind ${o.kind}`);
      assert.ok(o.icon && o.title && o.headline && o.story && o.hint, `${o.id} missing text fields`);
      assert.ok(o.gridPos && o.gridPos.gx >= 0 && o.gridPos.gx <= 1024 && o.gridPos.gy >= 0 && o.gridPos.gy <= 1024, `${o.id} gridPos out of range`);
      assert.equal(isWaterPoint(mapId, o.gridPos.gx, o.gridPos.gy), false, `${o.id} must spawn on dry land`);
      assert.ok(Array.isArray(o.reactions) && o.reactions.length >= 2 && o.reactions.length <= 3, `${o.id} needs 2-3 reactions`);
      for (const r of o.reactions) {
        assert.ok(r.id && r.label && r.reply, `${o.id} reaction incomplete`);
      }
      if (o.kind === 'police-chase') {
        assert.ok(CHASE_MODES.includes(o.chaseMode), `${o.id} missing valid chaseMode`);
      }
      assert.equal(getOddityById(o.id), o);
    }
  }
  assert.deepEqual(getOdditiesForMap('unknown'), []);
  assert.equal(getOddityById('nope'), null);
});

test('every major city has police chases with distinct modes, cat-rub encounter, and city quirks', () => {
  for (const mapId of MAJOR_CITIES) {
    const list = ODDITIES_BY_MAP[mapId];
    const chases = list.filter(o => o.kind === 'police-chase');
    const cats = list.filter(o => o.kind === 'cat-rub');
    const quirks = list.filter(o => o.kind === 'quirk');
    assert.ok(chases.length >= 2, `${mapId} should have >=2 police chases`);
    assert.ok(new Set(chases.map(c => c.chaseMode)).size >= 2, `${mapId} should have distinct chase modes`);
    assert.ok(cats.length >= 1, `${mapId} should have a cat-rub encounter`);
    assert.ok(quirks.length >= 2, `${mapId} should have city quirks`);
  }

  // SF and Pune include all three chase modes: foot, bike, car
  for (const mapId of ['sf', 'pune']) {
    const modes = new Set(ODDITIES_BY_MAP[mapId].filter(o => o.kind === 'police-chase').map(o => o.chaseMode));
    assert.deepEqual(modes, new Set(['foot', 'bike', 'car']), `${mapId} covers foot/bike/car chases`);
  }

  // Pune Toffee cat-rub wires talkPersonId: 'toffee' and all Pune coords live inside the playable core
  const toffee = getOddityById('pune-cat-toffee');
  assert.ok(toffee);
  assert.equal(toffee.kind, 'cat-rub');
  assert.equal(toffee.talkPersonId, 'toffee');

  for (const o of ODDITIES_BY_MAP.pune) {
    assert.equal(typeof o.lon, 'number', `${o.id} missing lon`);
    assert.equal(typeof o.lat, 'number', `${o.id} missing lat`);
    assert.ok(inCore(o.lon, o.lat), `${o.id} (${o.lon}, ${o.lat}) must lie inside Pune core`);
    const w = lonLatToWorld(o.lon, o.lat);
    assert.ok(Math.abs(w.x) <= 7 && Math.abs(w.z) <= 7, `${o.id} world pos in bounds`);
  }

  // Stadium includes foot chase and Gate 4 cat
  assert.equal(getOddityById('stadium-chase-foot')?.chaseMode, 'foot');
  assert.equal(getOddityById('stadium-cat-gate')?.kind, 'cat-rub');
});

test('Field Journal tracks discoveries, interior visits, reactions, and map summaries deterministically', () => {
  const journal = createJournalState();
  const totalPune = ODDITIES_BY_MAP.pune.length;

  const first = recordDiscovery(journal, 'pune', 'pune-cat-toffee');
  assert.deepEqual(first, { isNew: true, found: 1, total: totalPune });

  // Duplicate discovery is idempotent
  const dup = recordDiscovery(journal, 'pune', 'pune-cat-toffee');
  assert.deepEqual(dup, { isNew: false, found: 1, total: totalPune });

  // Unknown oddity ID does not pollute journal
  const bad = recordDiscovery(journal, 'pune', 'sf-cat-bodega');
  assert.deepEqual(bad, { isNew: false, found: 1, total: totalPune });

  // Interior visits
  assert.deepEqual(recordInteriorVisit(journal, 'pune', 'shaniwar-wada'), { isNew: true });
  assert.deepEqual(recordInteriorVisit(journal, 'pune', 'shaniwar-wada'), { isNew: false });
  assert.deepEqual(recordInteriorVisit(journal, 'pune', 'west-end-mall'), { isNew: true });

  // Reactions
  const react = recordReaction(journal, 'pune-cat-toffee', 'chin-scratch');
  assert.equal(react.oddityId, 'pune-cat-toffee');
  assert.equal(react.reactionId, 'chin-scratch');
  assert.ok(react.reply && react.reply.includes('Toffee'));
  assert.equal(journal.reactions['pune-cat-toffee'], 'chin-scratch');

  // Summary reflects discovered flag and interior count
  const summary = getMapJournalSummary(journal, 'pune');
  assert.equal(summary.found, 1);
  assert.equal(summary.total, totalPune);
  assert.equal(summary.interiorsFound, 2);
  assert.equal(summary.items.length, totalPune);
  const toffeeRow = summary.items.find(i => i.id === 'pune-cat-toffee');
  assert.equal(toffeeRow.discovered, true);
  assert.equal(summary.items.filter(i => i.discovered).length, 1);
  assert.equal(getMapJournalSummary(journal, 'sf').found, 0);
});

test('pickNextNudge prioritizes undiscovered oddities and cycles gently once all are found', () => {
  const journal = createJournalState();
  const sfList = ODDITIES_BY_MAP.sf;

  const first = pickNextNudge(journal, 'sf', 0);
  assert.equal(first.id, sfList[0].id);

  // Discover first two; nudge skips discovered ones
  recordDiscovery(journal, 'sf', sfList[0].id);
  recordDiscovery(journal, 'sf', sfList[1].id);
  const next0 = pickNextNudge(journal, 'sf', 0);
  const next1 = pickNextNudge(journal, 'sf', 1);
  assert.equal(next0.id, sfList[2].id);
  assert.equal(next1.id, sfList[3].id);

  // Discover all oddities on SF -> gently cycles through full list, including negative cursors
  for (const o of sfList) recordDiscovery(journal, 'sf', o.id);
  assert.equal(pickNextNudge(journal, 'sf', 0).id, sfList[0].id);
  assert.equal(pickNextNudge(journal, 'sf', sfList.length + 2).id, sfList[2].id);
  assert.equal(pickNextNudge(journal, 'sf', -1).id, sfList[sfList.length - 1].id);
  assert.equal(pickNextNudge(journal, 'missing', 0), null);
});

test('oddities UI closes the Field Note before handing off to Talk so mobile Talk is never covered', () => {
  const src = readFileSync(new URL('../fogsplit/oddities.js', import.meta.url), 'utf8');
  const handlerStart = src.indexOf("'.oddity-talk-btn'");
  assert.ok(handlerStart > 0);
  const handler = src.slice(handlerStart, handlerStart + 360);
  const clearIdx = handler.indexOf('clearSelection()');
  const talkIdx = handler.indexOf('onTalkPerson?.(');
  assert.ok(clearIdx > 0 && talkIdx > clearIdx, 'clearSelection() must run before onTalkPerson()');
});

test('pune-cat-toffee aligns with Toffee ROSTER anchor (balewadi-high-street) and drops Commerzone copy', () => {
  const toffeeOddity = getOddityById('pune-cat-toffee');
  const toffeePerson = ROSTER_BY_ID.toffee;
  assert.ok(toffeeOddity && toffeePerson);
  assert.equal(toffeePerson.anchor, 'balewadi-high-street');

  const anchor = LANDMARKS.find(l => l.id === toffeePerson.anchor);
  assert.ok(anchor, `landmark ${toffeePerson.anchor} must exist`);

  assert.ok(Math.abs(toffeeOddity.lon - anchor.lon) < 0.002, `toffee lon ${toffeeOddity.lon} too far from ${anchor.lon}`);
  assert.ok(Math.abs(toffeeOddity.lat - anchor.lat) < 0.002, `toffee lat ${toffeeOddity.lat} too far from ${anchor.lat}`);

  const anchorWorld = lonLatToWorld(anchor.lon, anchor.lat);
  const oddityWorld = lonLatToWorld(toffeeOddity.lon, toffeeOddity.lat);
  assert.ok(Math.hypot(oddityWorld.x - anchorWorld.x, oddityWorld.z - anchorWorld.z) < 0.05);

  const expectedGrid = lonLatToGrid(toffeeOddity.lon, toffeeOddity.lat);
  assert.equal(toffeeOddity.gridPos.gx, Math.round(expectedGrid.x));
  assert.equal(toffeeOddity.gridPos.gy, Math.round(expectedGrid.y));

  const anchorGrid = lonLatToGrid(anchor.lon, anchor.lat);
  assert.ok(Math.hypot(toffeeOddity.gridPos.gx - anchorGrid.x, toffeeOddity.gridPos.gy - anchorGrid.y) <= 2);

  const combinedCopy = `${toffeeOddity.title} ${toffeeOddity.headline} ${toffeeOddity.story} ${toffeeOddity.hint}`;
  assert.doesNotMatch(combinedCopy, /commerzone/i, 'pune-cat-toffee must not reference Commerzone');
  assert.match(toffeeOddity.headline, /Balewadi High Street/);
  assert.match(toffeeOddity.story, /Balewadi High Street/);
  assert.match(toffeeOddity.hint, /Balewadi High Street/);
});

test('pune-cat-toffee is roster-backed so oddities.js suppresses duplicate cat meshes and tracks the single live roster Toffee', () => {
  assert.equal(isRosterBackedOddity(getOddityById('pune-cat-toffee')), true);
  assert.equal(isRosterBackedOddity(getOddityById('sf-cat-bodega')), false);
  assert.equal(isRosterBackedOddity(getOddityById('nyc-cat-bodega')), false);
  assert.equal(isRosterBackedOddity(getOddityById('stadium-cat-gate')), false);
  assert.equal(isRosterBackedOddity(getOddityById('pune-chase-foot')), false);

  const odditiesSrc = readFileSync(new URL('../fogsplit/oddities.js', import.meta.url), 'utf8');
  assert.match(odditiesSrc, /function buildCatRub\(B,\s*oddity,\s*\{\s*rosterBacked\s*=\s*false\s*\}\s*=\s*\{\}\)/);
  const buildCatFn = odditiesSrc.slice(odditiesSrc.indexOf('function buildCatRub('), odditiesSrc.indexOf('function buildQuirk('));
  assert.match(buildCatFn, /if\s*\(!rosterBacked\)\s*\{/, 'duplicate procedural cat model must be skipped when rosterBacked is true');
  assert.match(buildCatFn, /purrMotes\.push\(mote\)/, 'golden purr motes remain active around the roster Toffee');
  assert.match(odditiesSrc, /isRosterBackedOddity\(oddity\)\s*\?\s*getRosterActor\?\.\(oddity\.talkPersonId\)\s*:\s*null/);
  assert.match(odditiesSrc, /if\s*\(actor\.rosterBacked\)\s*\{[\s\S]{0,180}syncRosterActor\(actor\)/);
  assert.match(odditiesSrc, /function triggerOddity\(id\)[\s\S]{0,200}syncRosterActor\(actor\)/);

  const worldSrc = readFileSync(new URL('../fogsplit/world.js', import.meta.url), 'utf8');
  assert.match(worldSrc, /createOdditiesManager\(\{[\s\S]{0,320}getRosterActor:\s*id\s*=>[\s\S]{0,140}puneScene\?\.people\?\.named\?\.find/);
});
