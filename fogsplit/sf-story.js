import { createSfFogdex, getSfFogdexXp } from './sf-fogdex.js';

export const SF_STORY_KEY = 'fogsplit-sf-story-v1';

export const SF_LOCALS = {
  lark: {
    id: 'lark', name: 'Lark', role: 'ferry dispatcher', place: 'Ferry Building', area: 'ferry',
    voice: 'Plainspoken, warmly impatient, thinks in departure times.',
    greeting: 'Morning sailings used to vanish into fog. Now the bay is clear, even when the inland hills are grey. Will you check the tide board?',
    offlineLine: 'I can count on tides, usually. Fog? Used to think I could count on that, too.',
    colors: ['#a87552', '#35261e', '#c49a46', '#243752', '#824637'],
    stops: [
      { x: 4.22, z: -3.37, activity: 'Checking departures' },
      { x: 4.28, z: -3.15, activity: 'Watching the ferry slips' },
      { x: 4.05, z: -3.21, activity: 'Closing out the tide log' }
    ]
  },
  moss: {
    id: 'moss', name: 'Moss', role: 'coastal trail steward', place: 'Sutro Baths', area: 'sutro',
    voice: 'Careful with facts, quietly funny, notices stone and seawater.',
    greeting: 'People call the pools empty. They never look twice. I think the sea is still writing on those walls.',
    offlineLine: 'I like the ruins just as they are. You learn more from the marks that survived than from a perfect restoration.',
    colors: ['#7f503c', '#272028', '#437e67', '#494959', '#d29f63'],
    stops: [
      { x: -5.85, z: -1.40, activity: 'Checking the overlook' },
      { x: -5.91, z: -1.30, activity: 'Sketching the pool walls' },
      { x: -5.87, z: -1.52, activity: 'Patrolling the bluff path' }
    ]
  },
  vale: {
    id: 'vale', name: 'Vale', role: 'neighborhood wind watcher', place: "Billionaires' Row, Pacific Heights", area: 'ridge',
    voice: 'Precise, wry, more interested in wind than in the mansions.',
    greeting: 'Visitors look at the houses. I look at the wind. Today the ribbon upstairs is telling a very different story from the bay.',
    offlineLine: 'The labels on a map never tell you how a wind feels when you reach the top of a hill.',
    colors: ['#d0966e', '#53443b', '#805f86', '#3b3d50', '#d2a273'],
    stops: [
      { x: -2.53, z: -2.32, activity: 'Checking the sidewalk ribbon' },
      { x: -2.76, z: -2.22, activity: 'Taking a public sidewalk walk' },
      { x: -2.53, z: -2.26, activity: 'Watching for fog on the ridge' }
    ]
  },
  pip: {
    id: 'pip', name: 'Pip', role: 'hilltop signal keeper', place: 'Coit Tower', area: 'coit',
    voice: 'Cheerful, speaks in short sentences, gives the city affectionate nicknames.',
    greeting: 'I report a light from up here every evening. Last night the harbor answered before I sent anything. Want to check the lookout?',
    offlineLine: 'Stand up here long enough and you can pick out each light in the harbor, one at a time.',
    colors: ['#684336', '#211d24', '#42839b', '#493d56', '#d37c5f'],
    stops: [
      { x: 2.36, z: -4.38, activity: 'Checking the tower approach' },
      { x: 2.57, z: -4.36, activity: 'Watching the bay' },
      { x: 2.51, z: -4.69, activity: 'Taking the evening signal shift' }
    ]
  }
};

export const SF_CLUES = {
  'tide-board': {
    title: 'Ferry tide board', place: 'Ferry Building', area: 'ferry', x: 4.19, z: -3.71,
    evidence: 'Both first ferries called in to report clear water. The fog report came from up on the hills. Same hour, different places.'
  },
  'pool-mark': {
    title: 'High-water mark', place: 'Sutro Baths', area: 'sutro', x: -6.25, z: -1.79,
    evidence: 'A pale salt line climbs the old pool wall, well above the water you can see today.'
  },
  'sea-gap': {
    title: 'Seaward break', place: 'Sutro Baths', area: 'sutro', x: -6.47, z: -1.58,
    evidence: 'Outside the wall, spray reaches the same height as the pale line. Some of it is blowing through a break in the concrete.'
  },
  'ridge-ribbon': {
    title: 'Wind ribbon', place: "Billionaires' Row, Pacific Heights", area: 'ridge', x: -2.82, z: -2.33,
    evidence: 'The ribbon points inland. Scraps of fog lift from the bay, but only the ones that reach the ridge stay together.'
  },
  'coit-signal': {
    title: 'Signal log', place: 'Coit Tower', area: 'coit', x: 2.11, z: -4.14,
    evidence: 'Three flashes repeat in the log with the same gap, even when the ferries are docked. Pip circled the ridge, not the water.'
  }
};

const localStep = (id, objective, type = 'report') => ({ type, id, objective });
const clueStep = (id, objective) => ({ type: 'inspect', id, objective });
export const SF_INTRO = 'missing-fog';
export const SF_QUESTS = {
  [SF_INTRO]: {
    title: 'The Missing Fog', xp: 30, reward: 'Ferry dispatch stamp',
    ending: 'Lark stamps your journal. “The fog is going somewhere, then. Ask around before the hills go quiet, too.”',
    steps: [
      localStep('lark', 'Talk to Lark at the Ferry Building.', 'greet'),
      clueStep('tide-board', 'Read the Ferry Building tide board.'),
      { ...localStep('lark', 'Tell Lark where the fog was last reported.'), question: 'Where was the fog last reported?',
        clue: 'tide-board', answers: ['Out on the bay', 'Up on the hills', 'Nowhere at all'], correct: 1 }
    ]
  },
  'salt-lines': {
    title: 'Salt Lines', local: 'moss', xp: 25, reward: 'Sutro field sketch',
    rumor: 'The upper wall is white with salt, but the pool never fills that high anymore. Would you look at the wall and the opening toward the sea?',
    ending: 'Moss dates the sketch. “Spray coming through the break. Good eye. Now we have one thing the missing fog can’t explain.”',
    steps: [
      clueStep('pool-mark', 'Look for the high-water mark at Sutro Baths.'),
      clueStep('sea-gap', 'Look at the seaward break in the wall.'),
      localStep('moss', 'Share what you saw with Moss.')
    ]
  },
  'ridge-wind': {
    title: 'The Wind on the Row', local: 'vale', xp: 20, reward: 'Pacific Heights wind note',
    rumor: 'I put a ribbon on the public overlook. Note which way it points. Stay on the sidewalk; there’s nothing to find behind the gates.',
    ending: 'Vale folds a wind note into your journal. “Inland all day. Something on the ridge is holding the fog here.”',
    steps: [
      clueStep('ridge-ribbon', 'Read the wind ribbon from the public sidewalk.'),
      { ...localStep('vale', 'Tell Vale which way the wind is blowing.'), question: 'Which way is the ribbon pointing?',
        clue: 'ridge-ribbon', answers: ['Out toward the bay', 'Inland, toward the ridge'], correct: 1 }
    ]
  },
  'afterlight': {
    title: 'Afterlight', local: 'pip', xp: 20, reward: 'Telegraph Hill signal card',
    rumor: 'I left a copy of my signal log at the lookout. Please see if it could just be ferry lights.',
    ending: 'Pip gives you a copy of the signal card. “Three flashes. Always three. If it isn’t the ferries, who up there is answering?”',
    steps: [
      clueStep('coit-signal', 'Read the hilltop signal log beside Coit Tower.'),
      localStep('pip', 'Compare notes with Pip.')
    ]
  }
};

export function isSfQuestComplete(state, id) {
  return Object.hasOwn(SF_QUESTS, id) && state.progress[id] === SF_QUESTS[id].steps.length;
}

export function createSfStory(raw) {
  const state = { version: 1, met: [], progress: { [SF_INTRO]: 0 }, tracked: SF_INTRO, fogdex: createSfFogdex() };
  if (raw?.version !== 1) return state;
  state.fogdex = createSfFogdex(raw.fogdex);
  const valid = id => Number.isInteger(raw.progress?.[id]) && raw.progress[id] >= 0 && raw.progress[id] <= SF_QUESTS[id].steps.length;
  if (valid(SF_INTRO)) state.progress[SF_INTRO] = raw.progress[SF_INTRO];
  if (state.progress[SF_INTRO] > 0) state.met.push('lark');
  if (isSfQuestComplete(state, SF_INTRO)) {
    for (const [id, quest] of Object.entries(SF_QUESTS)) {
      if (quest.local && Array.isArray(raw.met) && raw.met.includes(quest.local)) {
        state.met.push(quest.local);
        if (valid(id)) state.progress[id] = raw.progress[id];
      }
    }
  }
  state.tracked = Object.hasOwn(state.progress, raw.tracked) && !isSfQuestComplete(state, raw.tracked)
    ? raw.tracked : Object.keys(state.progress).find(id => !isSfQuestComplete(state, id)) ?? null;
  return state;
}

export function getSfFriendship(state, local) {
  if (!state.met.includes(local)) return 'Stranger';
  const questId = Object.keys(SF_QUESTS).find(id => (SF_QUESTS[id].local ?? 'lark') === local);
  return isSfQuestComplete(state, questId) ? 'Friend' : 'Acquaintance';
}

export function getSfStoryXp(state) {
  return Object.entries(SF_QUESTS).reduce((xp, [id, q]) => xp + (isSfQuestComplete(state, id) ? q.xp : 0), getSfFogdexXp(state.fogdex));
}

export function getSfQuestStep(state, id = state.tracked) {
  return Object.hasOwn(state.progress, id) ? SF_QUESTS[id].steps[state.progress[id]] : undefined;
}

export function getSfRumors(state) {
  return Object.entries(SF_QUESTS).filter(([id, q]) => q.local && state.met.includes(q.local) && !Object.hasOwn(state.progress, id));
}

export function advanceSfStory(state, action) {
  const { type, id } = action;
  const introDone = isSfQuestComplete(state, SF_INTRO);
  if (type === 'listen' && introDone && id !== 'lark' && Object.hasOwn(SF_LOCALS, id) && !state.met.includes(id)) {
    return { state: { ...state, met: [...state.met, id] } };
  }
  if (type === 'accept' && getSfRumors(state).some(([key]) => key === id)) {
    return { state: { ...state, progress: { ...state.progress, [id]: 0 }, tracked: id } };
  }
  if (type === 'track' && getSfQuestStep(state, id)) return { state: { ...state, tracked: id } };

  const step = getSfQuestStep(state);
  if (!step || step.id !== id || step.type !== type) return { state };
  if (step.answers && action.answer !== step.correct) {
    const clue = SF_CLUES[step.clue];
    return { state, message: `That doesn’t match the ${clue.title.toLowerCase()}. You can reread it in the story log.` };
  }
  const key = state.tracked;
  const quest = SF_QUESTS[key];
  const count = state.progress[key] + 1;
  const met = type === 'greet' ? [...state.met, id] : state.met;
  const progress = { ...state.progress, [key]: count };
  const done = count === quest.steps.length;
  const tracked = done ? Object.keys(progress).find(q => progress[q] < SF_QUESTS[q].steps.length) ?? null : key;
  return { state: { ...state, met, progress, tracked }, completed: done ? key : null };
}

const PHASES = ['Morning', 'Afternoon', 'Evening'];
// One game day takes four minutes. Every local moves within their district, so a shift never locks a quest.
export function getSfClock(elapsedSeconds) {
  const hour = (6 + Math.max(0, elapsedSeconds) / 10) % 24;
  const index = hour >= 6 && hour < 12 ? 0 : hour >= 12 && hour < 18 ? 1 : 2;
  return { hour, index, phase: PHASES[index] };
}

export function getSfLocalStop(id, clock) {
  return SF_LOCALS[id].stops[clock.index];
}
