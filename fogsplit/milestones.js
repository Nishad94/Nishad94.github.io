// Maps FOGSPLIT progress onto the allowlisted insights funnel. Ids only: never chat, rooms, names or prompts.
import { SF_INTRO, SF_QUESTS, isSfQuestComplete } from './sf-story.js';

// Pune modules report through here: the build versions one-level ../ imports, so every FOGSPLIT module shares one bridge.
export { gameMilestone } from '../assets/game-bridge.js';

export const FOGSPLIT_MODES = ['sf', 'nyc', 'pune', 'stadium'];
export const FOGSPLIT_INTERIORS = ['golden-gate-bridge', 'shaniwar-wada'];
// Mirrors GAMES.fogsplit in assets/insights-catalog.js (a unit test keeps them equal).
export const FOGSPLIT_FUNNEL = [
  'first-interaction', 'first-oddity', 'story-opened', 'lark-met', 'tide-board-read',
  'missing-fog-complete', 'first-companion', 'ferry-badge', 'side-quest-complete', 'sf-chapter-complete'
];
export const FOGSPLIT_FEATURES = [
  ...FOGSPLIT_MODES.map(mode => `city-${mode}`), ...FOGSPLIT_INTERIORS.map(id => `interior-${id}`),
  'gateway-tour', 'fogdex-opened', 'battle-started', 'golf-finished', 'cycling-started', 'cycling-finished',
  'daily-survey', 'subway-ride', 'locals-talk', 'sf-local-chat', 'credits-opened', 'multiplayer-joined',
  'camera-view', 'journal-opened'
];

export function fogsplitMode(mapId) {
  return FOGSPLIT_MODES.includes(mapId) ? mapId : 'sf';
}

// Story progress and Fogdex records (sightings, companions, badge, survey stamps, golf and cycling scores)
// are resumable from localStorage; the in-memory field journal is not.
export function isResumedSfStory(state) {
  const fogdex = state?.fogdex ?? {};
  return (state?.progress?.[SF_INTRO] ?? 0) > 0 || Object.keys(state?.progress ?? {}).length > 1 ||
    (fogdex.sightings?.length ?? 0) > 0 || (fogdex.companions?.length ?? 0) > 0 || Boolean(fogdex.badge) ||
    (fogdex.surveyCount ?? 0) > 0 || fogdex.golf != null || fogdex.cycling != null;
}

// Input that isn't gameplay: leaving through a link, the Insights control or its consent prompt, and
// focus or modifier keys.
const NOT_GAMEPLAY_KEYS = new Set(['Tab', 'Shift', 'Control', 'Alt', 'Meta']);
export function isGameplayInput(event) {
  const target = event?.target;
  if (typeof target?.closest === 'function' && target.closest('a[href], [data-insights-control], [data-insights-prompt]')) return false;
  return !(event?.type === 'keydown' && NOT_GAMEPLAY_KEYS.has(event.key));
}

export function sfStoryMilestones(state) {
  if (!state?.progress) return [];
  const reached = [];
  const intro = state.progress[SF_INTRO] ?? 0;
  if (intro >= 1) reached.push('lark-met');
  if (intro >= 2) reached.push('tide-board-read');
  if (isSfQuestComplete(state, SF_INTRO)) reached.push('missing-fog-complete');
  if (state.fogdex?.companions?.length) reached.push('first-companion');
  if (state.fogdex?.badge) reached.push('ferry-badge');
  const quests = Object.keys(SF_QUESTS);
  if (quests.some(id => id !== SF_INTRO && isSfQuestComplete(state, id))) reached.push('side-quest-complete');
  if (state.fogdex?.badge && quests.every(id => isSfQuestComplete(state, id))) reached.push('sf-chapter-complete');
  return reached;
}

// Fogdex rewards carry structured ids only (see sf-fogdex-ui.js); random suffixes are dropped.
export function fogdexRewardFeature(detail) {
  return { golf: 'golf-finished', cycling: 'cycling-finished' }[detail?.source] ?? null;
}
