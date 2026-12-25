export const SF_MAX_HP = 60;
export const SF_MAX_ROUNDS = 10;
export const SF_TYPES = Object.freeze(['Fog', 'Sun', 'Tide', 'Hill', 'Neon']);

export const SF_MOVES = Object.freeze([
  { id: 'rally', label: 'Rally', beats: 'feint', description: 'Commit to the play. Beats Feint, loses to Brace.' },
  { id: 'brace', label: 'Brace', beats: 'rally', description: 'Hold steady. Beats Rally, loses to Feint.' },
  { id: 'feint', label: 'Feint', beats: 'brace', description: 'Change course. Beats Brace, loses to Rally.' },
].map(Object.freeze));

const BEATS_TYPE = { Fog: 'Neon', Sun: 'Fog', Tide: 'Sun', Hill: 'Tide', Neon: 'Hill' };
const TYPE_FLAVOR = {
  Fog: 'Fog dims Neon.',
  Sun: 'Sun clears Fog.',
  Tide: 'Tide cools Sun.',
  Hill: 'Hill rises above Tide.',
  Neon: 'Neon lights the way up Hill.',
};
export const SF_TYPE_HELP = Object.freeze(Object.fromEntries(SF_TYPES.map(type => {
  const weakerAgainst = SF_TYPES.find(other => BEATS_TYPE[other] === type);
  return [type, `${TYPE_FLAVOR[type]} Deal 2 extra damage against ${BEATS_TYPE[type]}, 2 less against ${weakerAgainst}, and normal damage against all other types. Type does not change which move wins.`];
})));

const RIVAL_PATTERN = ['rally', 'brace', 'rally', 'feint', 'brace', 'feint', 'rally', 'feint', 'brace', 'rally'];

function canonicalType(type) {
  const name = typeof type === 'string'
    ? SF_TYPES.find(candidate => candidate.toLowerCase() === type.trim().toLowerCase())
    : undefined;
  if (!name) throw new RangeError(`Choose a battle type: ${SF_TYPES.join(', ')}.`);
  return name;
}

function nextMove(type, turn) {
  return RIVAL_PATTERN[(SF_TYPES.indexOf(type) + turn - 1) % RIVAL_PATTERN.length];
}

function typeBonus(attacker, defender) {
  if (BEATS_TYPE[attacker] === defender) return 2;
  if (BEATS_TYPE[defender] === attacker) return -2;
  return 0;
}

export function createSfBattle(playerType, rivalType) {
  playerType = canonicalType(playerType);
  rivalType = canonicalType(rivalType);
  return {
    playerType,
    rivalType,
    playerHp: SF_MAX_HP,
    rivalHp: SF_MAX_HP,
    turn: 1,
    status: 'playing',
    log: 'The rival shows their next move. Counter it! Matching moves cost both sides HP.',
    rivalNext: nextMove(rivalType, 1),
  };
}

export function advanceSfBattle(state, moveId) {
  if (state.status !== 'playing') return state;
  const move = SF_MOVES.find(candidate => candidate.id === moveId);
  if (!move) return state;

  const rivalMove = SF_MOVES.find(candidate => candidate.id === state.rivalNext);
  const matched = moveId === rivalMove.id;
  const playerCounters = move.beats === rivalMove.id;
  const baseDamage = matched ? 3 : 9;
  const playerBonus = typeBonus(state.playerType, state.rivalType);
  const playerHp = Math.max(0, state.playerHp - (matched || !playerCounters ? baseDamage - playerBonus : 0));
  const rivalHp = Math.max(0, state.rivalHp - (matched || playerCounters ? baseDamage + playerBonus : 0));
  const lastRound = state.turn === SF_MAX_ROUNDS;
  const finished = !playerHp || !rivalHp || lastRound;
  const status = !finished ? 'playing' : playerHp > rivalHp ? 'won' : playerHp < rivalHp ? 'lost' : 'draw';
  const result = status === 'won' ? 'You won!' : status === 'lost' ? 'Your rival won.' : 'It’s a draw.';
  const outcome = matched ? 'Moves matched.' : playerCounters ? 'Nice counter!' : 'The rival countered.';
  const turn = finished ? state.turn : state.turn + 1;
  let log = `Round ${state.turn}: You chose ${move.label}; rival chose ${rivalMove.label}. ${outcome} You lost ${state.playerHp - playerHp} HP; rival lost ${state.rivalHp - rivalHp} HP.`;
  if (finished) {
    if (lastRound && playerHp && rivalHp) log += ' Round limit reached; remaining HP decides.';
    log += ` ${result}`;
  }
  return { ...state, playerHp, rivalHp, turn, status, log, rivalNext: finished ? '' : nextMove(state.rivalType, turn) };
}
