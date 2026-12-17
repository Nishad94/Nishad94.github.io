// FOGSPLIT — Sandboxed AI-Agent Customer API, Multi-Rail Virtual Payments Ledger & Economic Psychology Engine
// NOTE: 100% client-side deterministic economic sandbox simulation. No real money, UPI, card, or on-chain transactions occur.

import { getLeafList, getEligibleMergeJunctions } from './sim.js';

export const PAYMENT_RAILS = Object.freeze({
  USD: Object.freeze({
    id: 'USD',
    name: 'USD · Stripe Metered',
    symbol: '$',
    decimals: 4,
    ratePerToken: 0.001, // 1 FOG utility credit = $0.0010 simulated metered compute
    protocol: 'Stripe Usage-Based API (Idempotency-Key)',
    settlementMs: 180
  }),
  INR: Object.freeze({
    id: 'INR',
    name: 'INR · UPI Autopay',
    symbol: '₹',
    decimals: 2,
    ratePerToken: 0.085, // 1 FOG credit = ₹0.085 simulated UPI micro-settlement
    protocol: 'NPCI UPI 2.0 / Lite Mandate (UTR)',
    settlementMs: 95
  }),
  CRYPTO: Object.freeze({
    id: 'CRYPTO',
    name: 'USDC · x402 Crypto',
    symbol: 'USDC ',
    decimals: 4,
    ratePerToken: 0.001, // 1 FOG credit = 0.0010 USDC via HTTP 402 proof-of-payment
    protocol: 'HTTP 402 x402 L2 Atomic Receipt',
    settlementMs: 40
  }),
  FOG: Object.freeze({
    id: 'FOG',
    name: 'FOG · Native Token',
    symbol: 'FOG ',
    decimals: 2,
    ratePerToken: 1.0, // Native closed-loop simulation utility token with dynamic congestion pricing!
    protocol: 'Closed-Loop Double-Entry Platform Credit',
    settlementMs: 10
  })
});

export const BASE_ACTION_TOKENS = Object.freeze({
  SPLIT_CELL: 2.0,
  MERGE_PARENT: 1.0,
  BATCH_HOLD_START: 4.5
});

export const AGENT_ARCHETYPES = Object.freeze({
  kestrel: Object.freeze({
    id: 'kestrel',
    name: 'Kestrel · Balanced Optimizer',
    strategy: 'Slices crowded cells, merges empty spillovers, and runs 2s batches at 3+ waiting riders.',
    paceTicks: 24,
    batchThreshold: 3,
    prioritizeFairness: false
  }),
  vulture: Object.freeze({
    id: 'vulture',
    name: 'Vulture · Surge Maximizer',
    strategy: 'Waits for high congestion surge & waits for 5+ riders to harvest huge golden batch combos (risks rider panic!).',
    paceTicks: 34,
    batchThreshold: 5,
    prioritizeFairness: false
  }),
  steward: Object.freeze({
    id: 'steward',
    name: 'Steward · Fairness Guardian',
    strategy: 'Aggressively slices & merges early to keep Driver Trust >=85% and farm 15% reputation-collateral fee rebates.',
    paceTicks: 18,
    batchThreshold: 2,
    prioritizeFairness: true
  })
});

export function createEconomyLedger({ initialRail = 'FOG', agentStartingTokens = 250, archetypeId = 'kestrel' } = {}) {
  const railId = PAYMENT_RAILS[initialRail] ? initialRail : 'FOG';
  const arch = AGENT_ARCHETYPES[archetypeId] || AGENT_ARCHETYPES.kestrel;
  return {
    sandboxMode: true,
    activeRail: railId,
    agentAutoPilot: false,
    archetypeId: arch.id,
    agentName: arch.name,
    accounts: {
      agentWalletTokens: agentStartingTokens,
      platformTreasuryTokens: 0,
      driverPoolTokens: 0,
      reputationCollateralTokens: 25
    },
    // Strict double-entry invariant: sum of all token accounts === totalSupplyMinted
    totalSupplyMinted: agentStartingTokens + 25,
    metrics: {
      txCount: 0,
      dedupedRetries: 0,
      grossTokensSettled: 0,
      faresEarnedTokens: 0,
      reputationRebatesTokens: 0,
      congestionMultiplier: 1.0,
      riderPanicIndex: 0.08, // Behavioral psychology: loss-aversion / walkaway pressure (0..1)
      driverTrustIndex: 0.92, // Behavioral psychology: fairness perception (0..1)
      lastAgentDecision: 'Idle — enable AI Agent to watch autonomous play & payment settlement'
    },
    seenIdempotencyKeys: new Set(),
    receipts: [], // Newest first, bounded to 30 entries
    lastAgentTick: -100,
    lastServedCount: 0
  };
}

export function formatRailAmount(railId, tokenUnits) {
  const rail = PAYMENT_RAILS[railId] || PAYMENT_RAILS.FOG;
  const converted = tokenUnits * rail.ratePerToken;
  if (rail.id === 'USD' || rail.id === 'INR') {
    return `${rail.symbol}${converted.toFixed(rail.decimals)}`;
  }
  return `${converted.toFixed(rail.decimals)} ${rail.id === 'CRYPTO' ? 'USDC' : 'FOG'}`;
}

// Compute real-world dynamic microeconomic congestion pricing & behavioral psychology state from live simState
export function computeMarketState(simState) {
  const leaves = getLeafList(simState.nodes);
  const overloadedCount = leaves.filter(l => l.status === 'overloaded').length;
  const waitingPings = simState.pings.filter(p => p.status === 'waiting' || p.status === 'batched');
  const idleDrivers = simState.drivers.filter(d => d.status === 'idle').length;

  // Supply-demand elasticity: demand/supply pressure drives dynamic surge multiplier (1.0x .. 2.8x)
  const demandRatio = waitingPings.length / Math.max(1, idleDrivers);
  const congestionMultiplier = Number(
    Math.min(2.8, Math.max(0.85, 1.0 + demandRatio * 0.65 + overloadedCount * 0.25)).toFixed(2)
  );

  // Behavioral Psychology #1: Rider Panic / Impatience Elasticity (loss aversion spikes nonlinearly past 50% wait!)
  let urgencySum = 0;
  for (const p of waitingPings) {
    const ratio = p.waitElapsedMs / Math.max(1, p.patienceMs);
    urgencySum += ratio * ratio; // Convex loss-aversion curve
  }
  const riderPanicIndex = waitingPings.length
    ? Number(Math.min(1, urgencySum / waitingPings.length * 1.4).toFixed(2))
    : 0.04;

  // Behavioral Psychology #2: Driver Perceived Fairness (tracks fairness dial + batch efficiency)
  const driverTrustIndex = Number(Math.max(0, Math.min(1, simState.dials.fairness / 100)).toFixed(2));

  return {
    congestionMultiplier,
    riderPanicIndex,
    driverTrustIndex,
    overloadedCount,
    waitingCount: waitingPings.length,
    idleDrivers
  };
}

export function quoteAction(ledger, simState, actionType) {
  const base = BASE_ACTION_TOKENS[actionType] ?? 1.0;
  const mkt = computeMarketState(simState);
  // High driver trust grants up to 20% reputation-collateral fee rebate!
  const rebateFactor = mkt.driverTrustIndex >= 0.85 ? 0.85 : 1.0;
  const tokenCost = Number((base * mkt.congestionMultiplier * rebateFactor).toFixed(3));
  const rail = PAYMENT_RAILS[ledger.activeRail] || PAYMENT_RAILS.FOG;
  return {
    actionType,
    railId: rail.id,
    tokenCost,
    rebateApplied: rebateFactor < 1,
    displayCost: formatRailAmount(rail.id, tokenCost),
    congestionMultiplier: mkt.congestionMultiplier,
    protocol: rail.protocol,
    httpStatus: rail.id === 'CRYPTO' ? '402->200 OK' : '200 SETTLED'
  };
}

// Strict idempotent double-entry settlement (conserves totalSupplyMinted exactly!)
export function settleActionPayment(ledger, simState, { actor = 'human', actionType, idempotencyKey }) {
  const key = idempotencyKey || `${actor}-${actionType}-${simState.tick}`;
  if (ledger.seenIdempotencyKeys.has(key)) {
    ledger.metrics.dedupedRetries++;
    return { ok: true, deduped: true, receipt: null };
  }

  const quote = quoteAction(ledger, simState, actionType);
  // Auto-top-up sandbox credit faucet for demo continuity (tracked transparently in totalSupplyMinted!)
  if (ledger.accounts.agentWalletTokens < quote.tokenCost) {
    const topup = 100;
    ledger.accounts.agentWalletTokens += topup;
    ledger.totalSupplyMinted += topup;
  }

  // Double-entry split: 70% platform compute treasury, 30% driver fairness incentive pool!
  const platformShare = Number((quote.tokenCost * 0.7).toFixed(4));
  const driverShare = Number((quote.tokenCost - platformShare).toFixed(4));

  ledger.accounts.agentWalletTokens = Number((ledger.accounts.agentWalletTokens - quote.tokenCost).toFixed(4));
  ledger.accounts.platformTreasuryTokens = Number((ledger.accounts.platformTreasuryTokens + platformShare).toFixed(4));
  ledger.accounts.driverPoolTokens = Number((ledger.accounts.driverPoolTokens + driverShare).toFixed(4));

  ledger.seenIdempotencyKeys.add(key);
  ledger.metrics.txCount++;
  ledger.metrics.grossTokensSettled = Number((ledger.metrics.grossTokensSettled + quote.tokenCost).toFixed(4));
  if (quote.rebateApplied) {
    ledger.metrics.reputationRebatesTokens = Number((ledger.metrics.reputationRebatesTokens + quote.tokenCost * 0.15).toFixed(4));
  }

  const receipt = {
    txId: `tx_${ledger.activeRail.toLowerCase()}_${String(ledger.metrics.txCount).padStart(4, '0')}`,
    idempotencyKey: key,
    tick: simState.tick,
    actor,
    actionType,
    railId: quote.railId,
    tokenCost: quote.tokenCost,
    displayCost: quote.displayCost,
    surge: quote.congestionMultiplier,
    status: quote.httpStatus
  };
  ledger.receipts.unshift(receipt);
  if (ledger.receipts.length > 24) ledger.receipts.pop();

  return { ok: true, deduped: false, receipt };
}

// Credit agent/operator economic return when riders are successfully served!
export function syncServedEconomicReturns(ledger, simState) {
  const mkt = computeMarketState(simState);
  ledger.metrics.congestionMultiplier = mkt.congestionMultiplier;
  ledger.metrics.riderPanicIndex = mkt.riderPanicIndex;
  ledger.metrics.driverTrustIndex = mkt.driverTrustIndex;

  const deltaServed = simState.stats.served - ledger.lastServedCount;
  if (deltaServed > 0) {
    // Each served ride earns fair economic utility tokens (minted as completed-trip value creation)
    const earned = Number((deltaServed * 3.2 * (0.7 + 0.3 * mkt.driverTrustIndex)).toFixed(3));
    ledger.accounts.agentWalletTokens = Number((ledger.accounts.agentWalletTokens + earned).toFixed(4));
    ledger.totalSupplyMinted = Number((ledger.totalSupplyMinted + earned).toFixed(4));
    ledger.metrics.faresEarnedTokens = Number((ledger.metrics.faresEarnedTokens + earned).toFixed(3));
    ledger.lastServedCount = simState.stats.served;
  }
}

// Sandboxed Public Observation Contract — IDENTICAL information parity for Humans & External AI Agents!
export function buildAgentObservation(simState, ledger) {
  const leaves = getLeafList(simState.nodes);
  const mkt = computeMarketState(simState);
  return {
    schema: 'fogsplit.agent.obs.v1',
    tick: simState.tick,
    mapId: simState.mapId,
    dials: { ...simState.dials },
    batchMode: simState.batch.mode,
    market: mkt,
    rail: ledger.activeRail,
    overloadedCells: leaves
      .filter(l => l.status === 'overloaded' && l.depth < simState.maxDepth)
      .map(l => ({ id: l.id, drivers: l.driverIds.length, waiting: l.pingIds.length })),
    mergeableJunctions: getEligibleMergeJunctions(simState).map(j => ({
      parentId: j.parentId,
      urgent: j.urgent,
      totalDrivers: j.totalDrivers
    })),
    waitingRiders: simState.pings.filter(p => p.status === 'waiting').length
  };
}

export function decideAgentAction(obs, ledger) {
  const arch = AGENT_ARCHETYPES[ledger.archetypeId] || AGENT_ARCHETYPES.kestrel;
  if (obs.tick - ledger.lastAgentTick < arch.paceTicks) return null;

  // Steward prioritizes proactive empty-cell merges & fast slices to protect Driver Trust >= 85%
  if (arch.prioritizeFairness && obs.mergeableJunctions.length > 0) {
    const j = obs.mergeableJunctions[0];
    return {
      cmd: { type: 'MERGE_PARENT', parentId: j.parentId },
      rationale: `[Steward] Proactively merged quiet cluster ${j.parentId} to protect Driver Trust & lock 15% fee rebate.`
    };
  }

  if (obs.overloadedCells.length > 0 && (arch.id !== 'vulture' || obs.market.riderPanicIndex > 0.35 || obs.overloadedCells[0].drivers >= 12)) {
    const target = [...obs.overloadedCells].sort((a, b) => b.drivers - a.drivers)[0];
    return {
      cmd: { type: 'SPLIT_CELL', cellId: target.id },
      rationale: `[${arch.id.toUpperCase()}] Observed ${target.drivers} cabs jammed in ${target.id}; settled fee to SLICE & cut scan lag 4×.`
    };
  }

  const urgentMerge = obs.mergeableJunctions.find(j => j.urgent);
  if (urgentMerge) {
    return {
      cmd: { type: 'MERGE_PARENT', parentId: urgentMerge.parentId },
      rationale: `[${arch.id.toUpperCase()}] Stranded rider spillover in ${urgentMerge.parentId}; paid to MERGE quiet blocks.`
    };
  }

  if (obs.batchMode === 'IDLE' && obs.waitingRiders >= arch.batchThreshold) {
    return {
      cmd: { type: 'BATCH_HOLD_START' },
      rationale: `[${arch.id.toUpperCase()}] ${obs.waitingRiders} riders at ${obs.market.congestionMultiplier}× surge; paid for 2s Hungarian Batch Sweep.`
    };
  }

  return null;
}

export function verifyLedgerBalanceInvariant(ledger) {
  const sum = ledger.accounts.agentWalletTokens
    + ledger.accounts.platformTreasuryTokens
    + ledger.accounts.driverPoolTokens
    + ledger.accounts.reputationCollateralTokens;
  return Math.abs(sum - ledger.totalSupplyMinted) < 0.01;
}
