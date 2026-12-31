// Maps Triple Point progress onto the allowlisted insights funnel. Ids only: never code, prompts or reviews.
const TASKS = {
  py_rate_limiter: 'rate-limiter-solved', deck_atrium: 'atrium-deck-cleared',
  lab_acid_ledger: 'acid-lab-passed', py_double_entry_ledger: 'ledger-solved',
  lab_exchange_throughput: 'exchange-lab-passed', py_order_book: 'order-book-solved',
  lab_global_dr: 'dr-lab-passed', py_fraud_ring: 'fraud-ring-solved'
};
const BONUS_CHALLENGES = ['py_consistent_hash', 'py_lru_ttl_cache', 'py_ohlcv_watermark'];
const BONUS_DECKS = ['deck_vault', 'deck_pit', 'deck_spire'];
const WING_MODES = {
  wing_0_atrium: 'pune', wing_1_vault: 'sf', wing_2_pit: 'nyc', wing_3_spire: 'spire', wing_4_penthouse: 'penthouse'
};

// Campaign order: each gate's lab (or Gate 1's coding test) comes before its coding test or deck, then the gate.
const gateTasks = gate => gate.requiredLabId
  ? [gate.requiredLabId, ...gate.requiredChallengeIds]
  : [...gate.requiredChallengeIds, gate.requiredTriviaDeckId];

export function sev2Funnel(gates) {
  return ['citadel-entered', 'ide-opened', 'first-code-run',
    ...gates.flatMap((gate, index) => [...gateTasks(gate).map(id => TASKS[id]), `gate-${index + 1}-open`]),
    'dossier-opened'];
}

export function sev2Milestones(gates, progress = {}) {
  const has = (key, id) => progress[key]?.has?.(id) ?? false;
  const reached = [];
  if (progress.entered) reached.push('citadel-entered');
  if (progress.ideOpened) reached.push('ide-opened');
  if (progress.codeRuns > 0) reached.push('first-code-run');
  gates.forEach((gate, index) => {
    for (const id of gateTasks(gate)) {
      if (has('solvedCoding', id) || has('passedLabs', id) || has('clearedDecks', id)) reached.push(TASKS[id]);
    }
    if (has('unlockedGates', gate.id)) reached.push(`gate-${index + 1}-open`);
  });
  if (progress.dossierOpened) reached.push('dossier-opened');
  if (BONUS_CHALLENGES.some(id => has('solvedCoding', id))) reached.push('bonus-challenge-solved');
  if (BONUS_DECKS.some(id => has('clearedDecks', id))) reached.push('bonus-deck-cleared');
  return reached;
}

export function sev2Mode(wingId) {
  return WING_MODES[wingId] ?? 'pune';
}

export function sev2WingFeature(wingId) {
  const mode = WING_MODES[wingId];
  return mode && mode !== 'pune' ? `wing-${mode}` : null;
}
