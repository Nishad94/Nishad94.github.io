import assert from 'node:assert/strict';
import test from 'node:test';
import { advanceSfFogdex, createSfFogdex, getSfSurvey, scanSfHabitat } from '../fogsplit/sf-fogdex.js';
import { createSfStory, getSfStoryXp } from '../fogsplit/sf-story.js';

const morning = { phase: 'Morning', weather: 'dry', oddities: [] };
const surveyDay = 100;

test('creature access reflects district, rain, evening, and discovered oddities', () => {
  const state = createSfFogdex();
  assert.deepEqual(scanSfHabitat(state, 'presidio', morning), ['mist-mantle']);
  assert.deepEqual(scanSfHabitat(state, 'ferry', { ...morning, weather: 'rain' }), []);
  assert.deepEqual(scanSfHabitat(state, 'ferry', morning), ['glint-skipper']);
  assert.deepEqual(scanSfHabitat(state, 'ridge', morning), []);
  assert.deepEqual(scanSfHabitat(state, 'ridge', { ...morning, phase: 'Evening' }), ['slate-hopper']);
  assert.deepEqual(scanSfHabitat(state, 'wharf', { ...morning, oddities: ['sf-sea-lion'] }), []);
  assert.deepEqual(scanSfHabitat(state, 'sutro', { ...morning, oddities: ['sf-sea-lion'] }), ['brine-bell']);
  assert.deepEqual(scanSfHabitat(state, 'wharf', { ...morning, oddities: ['sf-cat-bodega'] }), ['lantern-drift']);
});

test('companion, badge, and best scores persist with existing story progression', () => {
  const fresh = createSfFogdex();
  assert.equal(advanceSfFogdex(fresh, { type: 'befriend', id: 'mist-mantle' }), fresh);
  assert.equal(advanceSfFogdex(fresh, { type: 'badge' }), fresh);
  let state = advanceSfFogdex(fresh, { type: 'scan', id: 'presidio', conditions: morning, day: surveyDay + 1 });
  state = advanceSfFogdex(state, { type: 'befriend', id: 'mist-mantle' });
  state = advanceSfFogdex(state, { type: 'badge' });
  state = advanceSfFogdex(state, { type: 'record', id: 'golf', score: 4 });
  assert.equal(advanceSfFogdex(state, { type: 'record', id: 'golf', score: 5 }), state);
  const story = createSfStory(JSON.parse(JSON.stringify({
    version: 1, progress: { 'missing-fog': 3 }, fogdex: state
  })));
  assert.deepEqual(story.fogdex, state);
  assert.equal(story.fogdex.active, 'mist-mantle');
  assert.equal(getSfStoryXp(story), 95);
});

test('the rotating survey counts once per UTC day without requiring a creature', () => {
  const assess = day => ({ type: 'scan', id: getSfSurvey(day), day, conditions: { ...morning, weather: 'rain' } });
  const fresh = createSfFogdex();
  const first = advanceSfFogdex(fresh, assess(surveyDay + 1));
  assert.deepEqual(first.sightings, []);
  assert.equal(first.surveyDay, surveyDay + 1);
  assert.equal(advanceSfFogdex(first, assess(surveyDay + 1)), first);
  const later = advanceSfFogdex(first, assess(surveyDay + 2));
  assert.equal(later.surveyCount, 2);
});
