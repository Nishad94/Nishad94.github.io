import assert from 'node:assert/strict';
import test from 'node:test';
import { askPerson, buildMessages } from '../fogsplit/pune/talk.js';
import {
  advanceSfStory, createSfStory, getSfClock, getSfFriendship, getSfLocalStop, getSfQuestStep, getSfRumors,
  getSfStoryXp, isSfQuestComplete, SF_INTRO, SF_LOCALS
} from '../fogsplit/sf-story.js';

const act = (state, type, id, answer) => advanceSfStory(state, { type, id, answer });
const finishIntro = state => act(act(act(state, 'greet', 'lark').state, 'inspect', 'tide-board').state, 'report', 'lark', 1).state;

test('the intro requires collecting evidence and reporting the matching answer before unlocking locals', () => {
  let state = createSfStory();
  for (const [type, id, answer] of [['inspect', 'tide-board'], ['listen', 'moss'], ['report', 'lark', 1]]) {
    assert.equal(act(state, type, id, answer).state, state);
  }
  state = act(state, 'greet', 'lark').state;
  assert.equal(getSfFriendship(state, 'lark'), 'Acquaintance');
  state = act(state, 'inspect', 'tide-board').state;
  const wrong = act(state, 'report', 'lark', 0);
  assert.equal(wrong.state, state);
  assert.match(wrong.message, /tide board/);
  const result = act(state, 'report', 'lark', 1);
  assert.equal(result.completed, SF_INTRO);
  assert.equal(getSfFriendship(result.state, 'lark'), 'Friend');
  assert.equal(getSfStoryXp(result.state), 30);
  assert.equal(act(result.state, 'report', 'lark', 1).state, result.state);
});

test('rumours depend on meeting locals; tracked objectives, friendship, and XP survive a reload', () => {
  let state = finishIntro(createSfStory());
  assert.equal(act(state, 'accept', 'salt-lines').state, state);
  state = act(state, 'listen', 'moss').state;
  assert.deepEqual(getSfRumors(state).map(([id]) => id), ['salt-lines']);
  assert.equal(act(state, 'listen', 'moss').state, state);
  state = act(state, 'accept', 'salt-lines').state;
  state = act(state, 'inspect', 'pool-mark').state;
  state = act(act(state, 'listen', 'vale').state, 'accept', 'ridge-wind').state;
  assert.equal(act(state, 'inspect', 'sea-gap').state, state);
  state = createSfStory(JSON.parse(JSON.stringify(state)));
  assert.equal(getSfQuestStep(state).id, 'ridge-ribbon');
  state = act(state, 'track', 'salt-lines').state;
  assert.equal(getSfQuestStep(state).id, 'sea-gap');
  const done = act(act(state, 'inspect', 'sea-gap').state, 'report', 'moss');
  assert.equal(done.completed, 'salt-lines');
  assert.equal(getSfFriendship(done.state, 'moss'), 'Friend');
  assert.equal(getSfStoryXp(done.state), 55);
  assert.equal(getSfQuestStep(done.state).id, 'ridge-ribbon');
});

test('invalid or stale saves cannot unlock side quests before the intro', () => {
  for (const raw of [null, { version: 0 }, { version: 1, met: ['moss'], progress: { [SF_INTRO]: 100, 'salt-lines': 3 }, tracked: 'salt-lines' }]) {
    const state = createSfStory(raw);
    assert.equal(getSfQuestStep(state).id, 'lark');
    assert.equal(isSfQuestComplete(state, 'salt-lines'), false);
    assert.equal(getSfFriendship(state, 'moss'), 'Stranger');
  }
});

test('locals change stops each shift without disappearing, and the morning route returns next day', () => {
  for (const id of Object.keys(SF_LOCALS)) {
    const stops = [0, 60, 120].map(seconds => getSfLocalStop(id, getSfClock(seconds)));
    assert.equal(new Set(stops.map(s => s.activity)).size, 3);
    assert.equal(new Set(stops.map(s => `${s.x},${s.z}`)).size, 3);
    assert.deepEqual(getSfLocalStop(id, getSfClock(240)), stops[0]);
  }
});

test('SF AI uses the shared gateway with local character context and a location-specific fallback', async () => {
  const person = SF_LOCALS.moss;
  const opts = { person, place: person.place, setting: 'San Francisco', text: 'What can I see?' };
  const [system] = buildMessages(person, [], opts.text, opts);
  assert.match(system.content, /Sutro Baths.*San Francisco/);
  assert.match(system.content, /Never invent quests/);
  assert.doesNotMatch(system.content, /Pune/);
  const result = await askPerson({ ...opts, endpoint: 'https://example.test', fetchImpl: async () => new Response('{}', { status: 503 }) });
  assert.equal(result.source, 'offline');
  assert.equal(result.text, person.offlineLine);
});
