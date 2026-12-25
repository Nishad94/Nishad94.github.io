export const SF_HABITATS = {
  ferry: { name: 'Ferry Building', area: 'ferry', x: 4.22, z: -3.37 },
  presidio: { name: 'Presidio', area: 'presidio', x: -4.65, z: -3.95 },
  wharf: { name: 'North Beach', area: 'coit', x: 1.26, z: -3.93 },
  ridge: { name: 'Pacific Heights', area: 'ridge', x: -2.53, z: -2.32 },
  sutro: { name: 'Sutro Baths', area: 'sutro', x: -5.85, z: -1.40 },
  peaks: { name: 'Twin Peaks', area: 'peaks', x: -3.45, z: 2.45 }
};

export const SF_CREATURES = {
  'mist-mantle': {
    name: 'Mist Mantle', type: 'Fog', habitat: 'presidio', cue: 'Always near the cypress grove.',
    entry: 'A gliding ribbon with velvet fins. It folds into the cypress shadows when the bay wind rises.'
  },
  'glint-skipper': {
    name: 'Glint Skipper', type: 'Sun', habitat: 'ferry', cue: 'Dry weather only.',
    entry: 'Its amber tail banks the last of the light so it can hop between empty ferry berths after sundown.',
    weather: 'dry'
  },
  'brine-bell': {
    name: 'Brine Bell', type: 'Tide', habitat: 'sutro', cue: 'First spot the sea lion in the Field Journal.',
    entry: 'A bell-shaped drifter that hums at low tide. The sea lion on Pier 3 hears it long before anyone else.',
    oddity: 'sf-sea-lion'
  },
  'slate-hopper': {
    name: 'Slate Hopper', type: 'Hill', habitat: 'ridge', cue: 'Evening only.',
    entry: 'Its back looks like a piece of slate until it springs uphill. At dusk, chips in its shell catch the light.',
    phase: 'Evening'
  },
  'lantern-drift': {
    name: 'Lantern Drift', type: 'Neon', habitat: 'wharf', cue: 'First spot the North Beach calico in the Field Journal.',
    entry: 'It hangs from awnings like a paper lantern. It only lights up after the calico has done her rounds.',
    oddity: 'sf-cat-bodega'
  }
};

export const SF_TRANSIT = [
  { id: 'ferry', label: 'Board the streetcar to the Ferry Building' },
  { id: 'wharf', label: 'Board the streetcar to North Beach' },
  { id: 'presidio', label: 'Catch the bus to the Presidio' },
  { id: 'ridge', label: 'Catch the bus to Pacific Heights' },
  { id: 'sutro', label: 'Catch the bus to Sutro Baths' }
];

const positiveScore = value => Number.isFinite(value) && value > 0;

export function createSfFogdex(raw) {
  const companions = Object.keys(SF_CREATURES).filter(id => Array.isArray(raw?.companions) && raw.companions.includes(id));
  const sightings = Object.keys(SF_CREATURES).filter(id => companions.includes(id) ||
    (Array.isArray(raw?.sightings) && raw.sightings.includes(id)));
  return {
    sightings, companions,
    active: companions.includes(raw?.active) ? raw.active : companions[0] ?? null,
    badge: raw?.badge === true && companions.length > 0,
    surveyDay: Number.isSafeInteger(raw?.surveyDay) && raw.surveyDay >= 0 ? raw.surveyDay : null,
    surveyCount: Number.isSafeInteger(raw?.surveyCount) && raw.surveyCount >= 0 && raw.surveyCount <= 10_000
      ? raw.surveyCount : 0,
    golf: positiveScore(raw?.golf) ? raw.golf : null,
    cycling: positiveScore(raw?.cycling) ? raw.cycling : null
  };
}

export function scanSfHabitat(state, habitat, { phase, weather, oddities }) {
  return Object.entries(SF_CREATURES).filter(([id, creature]) => creature.habitat === habitat &&
    (state.sightings.includes(id) || (
      (!creature.phase || creature.phase === phase) &&
      (!creature.weather || creature.weather === weather) &&
      (!creature.oddity || oddities.includes(creature.oddity))
    ))).map(([id]) => id);
}

export function getSfSurvey(day) {
  return ['presidio', 'ferry', 'ridge', 'sutro', 'wharf'][day % 5];
}

export function advanceSfFogdex(state, action) {
  const { type, id } = action;
  if (type === 'scan') {
    const seen = scanSfHabitat(state, id, action.conditions).filter(creature => !state.sightings.includes(creature));
    const survey = Number.isSafeInteger(action.day) && action.day > (state.surveyDay ?? -1) && id === getSfSurvey(action.day);
    if (seen.length || survey) return {
      ...state, sightings: [...state.sightings, ...seen], surveyDay: survey ? action.day : state.surveyDay,
      surveyCount: survey ? Math.min(10_000, state.surveyCount + 1) : state.surveyCount
    };
  }
  if (type === 'befriend' && state.sightings.includes(id) && !state.companions.includes(id)) {
    return { ...state, companions: [...state.companions, id], active: state.active ?? id };
  }
  if (type === 'select' && state.companions.includes(id) && id !== state.active) return { ...state, active: id };
  if (type === 'badge' && state.active && !state.badge) return { ...state, badge: true };
  if (type === 'record' && (id === 'golf' || id === 'cycling') && positiveScore(action.score) &&
      (state[id] === null || action.score < state[id])) return { ...state, [id]: action.score };
  return state;
}

export function getSfFogdexXp(state) {
  return state.companions.length * 10 + (state.badge ? 40 : 0) + state.surveyCount * 10 +
    (state.golf !== null ? 15 : 0) + (state.cycling !== null ? 15 : 0);
}
