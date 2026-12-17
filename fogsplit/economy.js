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
  BATCH_HOLD_START: 4.5,
  CITY_EVOLVE: 8.0
});

export const STORY_CREATIVE_FEE_TOKENS = 12.0;
export const SUBWAY_FARE_TOKENS = 3;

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

export const AGENT_COMMISSION_SCENARIOS = Object.freeze([
  Object.freeze({
    hirer: 'kestrel',
    hiree: 'steward',
    domain: 'CS · Spatial Trees',
    storyline: 'The Midnight Ferry Bottleneck',
    task: 'Balanced Quadtree Split Depth puzzle',
    outcome: 'Proved depth-3 quadtree splits cut ferry radar scan latency by 74%.',
    baseFee: 2.4
  }),
  Object.freeze({
    hirer: 'vulture',
    hiree: 'kestrel',
    domain: 'Economy · Auctions',
    storyline: 'Surge Elasticity Lab',
    task: '2nd-price Vickrey Congestion Auction experiment',
    outcome: 'Truthful surge bidding cleared 18% more peak pickups without rider shock.',
    baseFee: 3.2
  }),
  Object.freeze({
    hirer: 'steward',
    hiree: 'vulture',
    domain: 'Psych · Game Theory',
    storyline: 'Fairness vs Greed Trial',
    task: 'Rider Loss-Aversion Psychology stress-test under 2.4× Surge',
    outcome: 'Mapped walkaway inflection at 52% wait patience; capped greedy holds.',
    baseFee: 2.8
  }),
  Object.freeze({
    hirer: 'kestrel',
    hiree: 'vulture',
    domain: 'Math · Combinatorics',
    storyline: 'East River Matching Paradox',
    task: 'Bipartite Hungarian Min-Cost Proof race',
    outcome: 'Eliminated 3 crossing bridge matches, saving 4.6s median pickup ETA.',
    baseFee: 3.6
  }),
  Object.freeze({
    hirer: 'steward',
    hiree: 'kestrel',
    domain: 'Storyline · Ethics',
    storyline: 'Who Gets the Last Cab in Queens?',
    task: 'Co-author a playable dispatch moral dilemma',
    outcome: 'Balanced urgency vs proximity utility into a playable fairness chapter.',
    baseFee: 2.0
  }),
  Object.freeze({
    hirer: 'vulture',
    hiree: 'steward',
    domain: 'Economy · Audits',
    storyline: 'The Trust Dividend',
    task: 'Audit Reputation-Collateral Fee Rebates',
    outcome: 'Verified >=85% Driver Trust unlocks durable 15% rebates over surge churn.',
    baseFee: 2.6
  })
]);

function clampStockPrice(value) {
  return Number(Math.max(4.0, Math.min(120.0, value)).toFixed(2));
}

function createInitialStock(id, ticker, initialPrice, customName) {
  return {
    id,
    ticker,
    name: customName || AGENT_ARCHETYPES[id].name,
    sharePrice: initialPrice,
    prevPrice: initialPrice,
    playerShares: 0,
    totalMarketShares: 100,
    earningsTokens: 0,
    tasksCompleted: 0,
    history: [initialPrice]
  };
}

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
      reputationCollateralTokens: 25,
      exchangeEscrowTokens: 0,
      transitFundTokens: 0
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
    market: {
      stocks: {
        kestrel: createInitialStock('kestrel', 'KSTL', 14.0),
        vulture: createInitialStock('vulture', 'VLTR', 11.5),
        steward: createInitialStock('steward', 'STWD', 12.8),
        storyteller: createInitialStock('storyteller', 'SCRV', 16.0, 'Story Creative')
      },
      commissions: [],
      lastCommissionTick: -100,
      commissionSeq: 0,
      lastStockTick: -100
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
  if (actionType === 'SUBWAY_FARE') {
    return {
      actionType, railId: 'FOG', tokenCost: SUBWAY_FARE_TOKENS, rebateApplied: false,
      displayCost: formatRailAmount('FOG', SUBWAY_FARE_TOKENS), congestionMultiplier: 1,
      protocol: PAYMENT_RAILS.FOG.protocol, httpStatus: '200 SETTLED'
    };
  }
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
  if (actionType === 'SUBWAY_FARE') {
    // Public transit never draws on the sandbox faucet or pays out to operators.
    if (simState.mapId !== 'nyc' || (actor !== 'human' && actor !== 'agent')) {
      return { ok: false, error: 'invalid_commute', receipt: null };
    }
    if (!Number.isFinite(ledger.accounts.agentWalletTokens) || ledger.accounts.agentWalletTokens < quote.tokenCost) {
      return { ok: false, error: 'insufficient_funds', receipt: null };
    }
    ledger.accounts.transitFundTokens += quote.tokenCost;
  } else {
    if (ledger.accounts.agentWalletTokens < quote.tokenCost) {
      const topup = 100;
      ledger.accounts.agentWalletTokens += topup;
      ledger.totalSupplyMinted += topup;
    }

    // Double-entry split: 70% platform compute treasury, 30% driver fairness incentive pool!
    const platformShare = Number((quote.tokenCost * 0.7).toFixed(4));
    const driverShare = Number((quote.tokenCost - platformShare).toFixed(4));
    ledger.accounts.platformTreasuryTokens = Number((ledger.accounts.platformTreasuryTokens + platformShare).toFixed(4));
    ledger.accounts.driverPoolTokens = Number((ledger.accounts.driverPoolTokens + driverShare).toFixed(4));
  }
  ledger.accounts.agentWalletTokens = Number((ledger.accounts.agentWalletTokens - quote.tokenCost).toFixed(4));

  ledger.seenIdempotencyKeys.add(key);
  ledger.metrics.txCount++;
  ledger.metrics.grossTokensSettled = Number((ledger.metrics.grossTokensSettled + quote.tokenCost).toFixed(4));
  if (quote.rebateApplied) {
    ledger.metrics.reputationRebatesTokens = Number((ledger.metrics.reputationRebatesTokens + quote.tokenCost * 0.15).toFixed(4));
  }

  const receipt = {
    txId: `tx_${quote.railId.toLowerCase()}_${String(ledger.metrics.txCount).padStart(4, '0')}`,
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

function resolveStock(ledger, tickerId) {
  if (!ledger?.market?.stocks || !tickerId) return null;
  const key = String(tickerId).toLowerCase();
  if (ledger.market.stocks[key]) return ledger.market.stocks[key];
  const upper = String(tickerId).toUpperCase();
  return Object.values(ledger.market.stocks).find(s => s.ticker === upper) || null;
}

function pushStockPrice(stock, nextPrice) {
  const clamped = clampStockPrice(nextPrice);
  stock.prevPrice = stock.sharePrice;
  stock.sharePrice = clamped;
  stock.history.push(clamped);
  if (stock.history.length > 16) stock.history.shift();
}

function ensureWalletLiquidity(ledger, neededTokens) {
  if (ledger.accounts.agentWalletTokens < neededTokens) {
    const deficit = neededTokens - ledger.accounts.agentWalletTokens;
    const topup = Math.max(100, Math.ceil(deficit / 50) * 50);
    ledger.accounts.agentWalletTokens = Number((ledger.accounts.agentWalletTokens + topup).toFixed(4));
    ledger.totalSupplyMinted = Number((ledger.totalSupplyMinted + topup).toFixed(4));
  }
}

// Deterministically reprice agent archetype stocks from live simState & microeconomic state
export function updateAgentStockMarket(ledger, simState) {
  const mkt = computeMarketState(simState);
  ledger.metrics.congestionMultiplier = mkt.congestionMultiplier;
  ledger.metrics.riderPanicIndex = mkt.riderPanicIndex;
  ledger.metrics.driverTrustIndex = mkt.driverTrustIndex;

  const { kestrel, vulture, steward, storyteller } = ledger.market.stocks;
  const served = simState.stats?.served || 0;
  const missed = simState.stats?.missed || 0;
  const combo = simState.stats?.combo || 1;
  const peakCombo = simState.stats?.peakCombo || 1;
  const scanSpeed = simState.dials?.scanSpeed ?? 85;
  const happiness = simState.dials?.happiness ?? 90;

  // KSTL rises with steady served throughput, balanced scan/happiness health, and low missed count
  const kestrelTarget = 14.0
    + served * 0.35
    - missed * 1.8
    + ((scanSpeed - 75) / 25) * 2.0
    + ((happiness - 75) / 25) * 1.5
    - mkt.overloadedCount * 1.2
    + kestrel.earningsTokens * 0.25
    + kestrel.tasksCompleted * 0.35;

  // VLTR surges strongly with congestion surge & batch combos, but dips sharply under high rider panic
  const panicPenalty = Math.max(0, mkt.riderPanicIndex - 0.35) * 32.0;
  const vultureTarget = 11.5
    + (mkt.congestionMultiplier - 1.0) * 12.5
    + Math.max(0, combo - 1) * 2.4
    + Math.max(0, peakCombo - 1) * 0.7
    - panicPenalty
    + vulture.earningsTokens * 0.25
    + vulture.tasksCompleted * 0.35;

  // STWD climbs steadily when driverTrustIndex >= 0.85 and reputation rebate efficiency is high
  const trustSignal = mkt.driverTrustIndex >= 0.85
    ? 3.2 + (mkt.driverTrustIndex - 0.85) * 36.0
    : (mkt.driverTrustIndex - 0.85) * 18.0;
  const rebateEfficiency = ledger.metrics.grossTokensSettled > 0
    ? Math.min(1, (ledger.metrics.reputationRebatesTokens / 0.15) / ledger.metrics.grossTokensSettled)
    : (mkt.driverTrustIndex >= 0.85 ? 0.5 : 0);
  const stewardTarget = 12.8
    + trustSignal
    + rebateEfficiency * 3.0
    + Math.min(12.0, ledger.metrics.reputationRebatesTokens * 0.45)
    + served * 0.12
    + steward.earningsTokens * 0.25
    + steward.tasksCompleted * 0.35;

  pushStockPrice(kestrel, kestrel.sharePrice + (kestrelTarget - kestrel.sharePrice) * 0.35);
  pushStockPrice(vulture, vulture.sharePrice + (vultureTarget - vulture.sharePrice) * 0.35);
  pushStockPrice(steward, steward.sharePrice + (stewardTarget - steward.sharePrice) * 0.35);

  // SCRV appreciates gently with narrative commission momentum and city served activity
  if (storyteller) {
    const activeCommissions = ledger.market.commissions?.length || 0;
    const storytellerTarget = 16.0
      + served * 0.14
      + activeCommissions * 0.45
      + storyteller.earningsTokens * 0.22
      + storyteller.tasksCompleted * 0.85
      + ((happiness - 70) / 30) * 1.2
      - missed * 0.4;
    pushStockPrice(storyteller, storyteller.sharePrice + (storytellerTarget - storyteller.sharePrice) * 0.28);
  }

  ledger.market.lastStockTick = simState.tick;
  return ledger.market.stocks;
}

// Double-entry sandbox stock trade using exchangeEscrowTokens so totalSupplyMinted invariant always holds
export function tradeAgentStock(ledger, simState, { tickerId, side = 'BUY', shares = 1 }) {
  const stock = resolveStock(ledger, tickerId);
  const normalizedSide = String(side).toUpperCase();
  const qty = Math.floor(Number(shares));
  if (!stock || (normalizedSide !== 'BUY' && normalizedSide !== 'SELL') || !Number.isFinite(qty) || qty <= 0) {
    return { ok: false, error: 'invalid_order', receipt: null };
  }

  if (typeof ledger.accounts.exchangeEscrowTokens !== 'number') {
    ledger.accounts.exchangeEscrowTokens = 0;
  }

  const rail = PAYMENT_RAILS[ledger.activeRail] || PAYMENT_RAILS.FOG;
  const totalTokens = Number((stock.sharePrice * qty).toFixed(4));

  if (normalizedSide === 'BUY') {
    if (stock.playerShares + (stock.riderShares || 0) + qty > stock.totalMarketShares) {
      return { ok: false, error: 'insufficient_market_shares', receipt: null };
    }
    ensureWalletLiquidity(ledger, totalTokens);
    ledger.accounts.agentWalletTokens = Number((ledger.accounts.agentWalletTokens - totalTokens).toFixed(4));
    ledger.accounts.exchangeEscrowTokens = Number((ledger.accounts.exchangeEscrowTokens + totalTokens).toFixed(4));
    stock.playerShares += qty;
  } else {
    if (stock.playerShares < qty) {
      return { ok: false, error: 'insufficient_shares', receipt: null };
    }
    // If price appreciated above current escrow balance, transparently mint realized capital gain delta
    if (ledger.accounts.exchangeEscrowTokens < totalTokens) {
      const gainDelta = Number((totalTokens - ledger.accounts.exchangeEscrowTokens).toFixed(4));
      ledger.accounts.exchangeEscrowTokens = Number((ledger.accounts.exchangeEscrowTokens + gainDelta).toFixed(4));
      ledger.totalSupplyMinted = Number((ledger.totalSupplyMinted + gainDelta).toFixed(4));
    }
    ledger.accounts.exchangeEscrowTokens = Number((ledger.accounts.exchangeEscrowTokens - totalTokens).toFixed(4));
    ledger.accounts.agentWalletTokens = Number((ledger.accounts.agentWalletTokens + totalTokens).toFixed(4));
    stock.playerShares -= qty;
  }

  ledger.metrics.txCount++;
  ledger.metrics.grossTokensSettled = Number((ledger.metrics.grossTokensSettled + totalTokens).toFixed(4));

  const actionType = normalizedSide === 'BUY' ? 'BUY_STOCK' : 'SELL_STOCK';
  const receipt = {
    txId: `tx_${rail.id.toLowerCase()}_${String(ledger.metrics.txCount).padStart(4, '0')}`,
    idempotencyKey: `stock-${normalizedSide.toLowerCase()}-${stock.ticker}-${simState.tick}-${ledger.metrics.txCount}`,
    tick: simState.tick,
    actor: 'human',
    actionType,
    ticker: stock.ticker,
    shares: qty,
    sharePrice: stock.sharePrice,
    railId: rail.id,
    tokenCost: totalTokens,
    displayCost: formatRailAmount(rail.id, totalTokens),
    surge: ledger.metrics.congestionMultiplier,
    status: rail.id === 'CRYPTO' ? '402->200 OK' : '200 SETTLED'
  };
  ledger.receipts.unshift(receipt);
  if (ledger.receipts.length > 24) ledger.receipts.pop();

  return {
    ok: true,
    side: normalizedSide,
    tickerId: stock.id,
    ticker: stock.ticker,
    shares: qty,
    sharePrice: stock.sharePrice,
    totalTokens,
    displayTotal: receipt.displayCost,
    playerShares: stock.playerShares,
    receipt
  };
}

// Agent-to-Agent Storyline / Math / CS / Economy Commission settlement
export function triggerAgentCommission(ledger, simState) {
  const mkt = computeMarketState(simState);
  const seq = ledger.market.commissionSeq || 0;
  const scenario = AGENT_COMMISSION_SCENARIOS[seq % AGENT_COMMISSION_SCENARIOS.length];
  ledger.market.commissionSeq = seq + 1;

  const hirerStock = ledger.market.stocks[scenario.hirer];
  const hireeStock = ledger.market.stocks[scenario.hiree];
  const rail = PAYMENT_RAILS[ledger.activeRail] || PAYMENT_RAILS.FOG;

  const rawFee = scenario.baseFee * (0.85 + 0.15 * mkt.congestionMultiplier);
  const feeTokens = Number(Math.max(1.5, Math.min(4.0, rawFee)).toFixed(3));

  ensureWalletLiquidity(ledger, feeTokens);
  // Double-entry split: 80% hired agent payout pool, 20% platform clearinghouse treasury
  const agentPayout = Number((feeTokens * 0.8).toFixed(4));
  const treasuryCut = Number((feeTokens - agentPayout).toFixed(4));
  ledger.accounts.agentWalletTokens = Number((ledger.accounts.agentWalletTokens - feeTokens).toFixed(4));
  ledger.accounts.driverPoolTokens = Number((ledger.accounts.driverPoolTokens + agentPayout).toFixed(4));
  ledger.accounts.platformTreasuryTokens = Number((ledger.accounts.platformTreasuryTokens + treasuryCut).toFixed(4));

  hireeStock.tasksCompleted += 1;
  hireeStock.earningsTokens = Number((hireeStock.earningsTokens + feeTokens).toFixed(3));
  const priceBoost = Number((0.25 + feeTokens * 0.12).toFixed(2));
  pushStockPrice(hireeStock, hireeStock.sharePrice + priceBoost);

  ledger.metrics.txCount++;
  ledger.metrics.grossTokensSettled = Number((ledger.metrics.grossTokensSettled + feeTokens).toFixed(4));
  ledger.market.lastCommissionTick = simState.tick;

  const commission = {
    id: `comm_${String(ledger.market.commissionSeq).padStart(4, '0')}`,
    tick: simState.tick,
    hirerId: scenario.hirer,
    hirerTicker: hirerStock.ticker,
    hirerName: hirerStock.name.split(' · ')[0],
    hireeId: scenario.hiree,
    hireeTicker: hireeStock.ticker,
    hireeName: hireeStock.name.split(' · ')[0],
    domain: scenario.domain,
    storyline: scenario.storyline,
    task: scenario.task,
    outcome: scenario.outcome,
    feeTokens,
    railId: rail.id,
    displayFee: formatRailAmount(rail.id, feeTokens)
  };
  ledger.market.commissions.unshift(commission);
  if (ledger.market.commissions.length > 16) ledger.market.commissions.pop();

  const receipt = {
    txId: `tx_${rail.id.toLowerCase()}_${String(ledger.metrics.txCount).padStart(4, '0')}`,
    idempotencyKey: `comm-${commission.id}-${simState.tick}`,
    tick: simState.tick,
    actor: `${commission.hirerTicker}->${commission.hireeTicker}`,
    actionType: 'AGENT_COMMISSION',
    storyline: commission.storyline,
    railId: rail.id,
    tokenCost: feeTokens,
    displayCost: commission.displayFee,
    surge: mkt.congestionMultiplier,
    status: rail.id === 'CRYPTO' ? '402->200 OK' : '200 SETTLED'
  };
  ledger.receipts.unshift(receipt);
  if (ledger.receipts.length > 24) ledger.receipts.pop();

  return commission;
}

export function stepAgentCommissions(ledger, simState, { intervalTicks = 45 } = {}) {
  const tick = simState?.tick || 0;
  if (tick < intervalTicks) return null;
  if (tick - ledger.market.lastCommissionTick < intervalTicks) return null;
  return triggerAgentCommission(ledger, simState);
}

// Player pays Story Creative (SCRV) a fixed token fee to generate a storyline and spread word via peer stock trades
export function commissionStoryCreative(ledger, simState, rawPrompt) {
  const cleanedPrompt = typeof rawPrompt === 'string'
    ? rawPrompt.replace(/\s+/g, ' ').trim().slice(0, 96)
    : '';
  const promptText = cleanedPrompt || 'Midnight Surge Heist across Manhattan';

  const feeTokens = STORY_CREATIVE_FEE_TOKENS;
  const rail = PAYMENT_RAILS[ledger.activeRail] || PAYMENT_RAILS.FOG;
  const tick = simState?.tick || 0;
  const mkt = simState?.nodes
    ? computeMarketState(simState)
    : { congestionMultiplier: ledger.metrics.congestionMultiplier || 1.0 };

  // Ensure wallet liquidity (auto-tops up sandbox faucet + totalSupplyMinted so double-entry invariant always holds)
  ensureWalletLiquidity(ledger, feeTokens);

  // Split 12.0 token fee: 70% (8.4) to Story Creative syndicate earnings pool (driverPoolTokens), 30% (3.6) to platformTreasuryTokens
  const syndicateShare = Number((feeTokens * 0.7).toFixed(4));
  const treasuryShare = Number((feeTokens - syndicateShare).toFixed(4));
  ledger.accounts.agentWalletTokens = Number((ledger.accounts.agentWalletTokens - feeTokens).toFixed(4));
  ledger.accounts.driverPoolTokens = Number((ledger.accounts.driverPoolTokens + syndicateShare).toFixed(4));
  ledger.accounts.platformTreasuryTokens = Number((ledger.accounts.platformTreasuryTokens + treasuryShare).toFixed(4));

  const storyteller = ledger.market.stocks.storyteller;
  storyteller.tasksCompleted += 1;
  storyteller.earningsTokens = Number((storyteller.earningsTokens + syndicateShare).toFixed(3));
  pushStockPrice(storyteller, storyteller.sharePrice * 1.04);

  // Deterministically route word-of-mouth stock trade signals to 1-2 peer agent stocks based on prompt keywords
  const hasFair = /fair|trust|union|peace/i.test(promptText);
  const hasSurge = /surge|greed|heist|crash|market/i.test(promptText);
  let signalPlan;
  if (hasFair && hasSurge) {
    signalPlan = [
      { id: 'vulture', action: 'BUY', boostPct: 5.2 },
      { id: 'steward', action: 'BUY', boostPct: 4.2 }
    ];
  } else if (hasFair) {
    signalPlan = [
      { id: 'steward', action: 'BUY', boostPct: 4.8 }
    ];
  } else if (hasSurge) {
    signalPlan = [
      { id: 'vulture', action: 'BUY', boostPct: 5.4 }
    ];
  } else {
    signalPlan = [
      { id: 'kestrel', action: 'BUY', boostPct: 4.5 },
      { id: 'steward', action: 'ACCUMULATE', boostPct: 3.5 }
    ];
  }

  const signals = [];
  for (const plan of signalPlan) {
    const peer = ledger.market.stocks[plan.id];
    if (!peer) continue;
    pushStockPrice(peer, peer.sharePrice * (1 + plan.boostPct / 100));
    peer.tasksCompleted += 1;
    signals.push({
      id: peer.id,
      ticker: peer.ticker,
      action: plan.action,
      boostPct: plan.boostPct,
      newPrice: peer.sharePrice
    });
  }

  const signalTickers = signals.map(s => s.ticker);
  const displayFee = formatRailAmount(rail.id, feeTokens);
  const signalText = signals.map(s => `${s.action} ${s.ticker} (+${s.boostPct.toFixed(1)}%)`).join(' & ');
  const title = promptText;
  const summary = `Paid ${displayFee} fee → SCRV traded ${signalText} to spread the storyline across peer agents!`;

  ledger.market.commissionSeq = (ledger.market.commissionSeq || 0) + 1;
  ledger.metrics.txCount += 1;
  ledger.metrics.grossTokensSettled = Number((ledger.metrics.grossTokensSettled + feeTokens).toFixed(4));

  const commission = {
    id: `story_${String(ledger.market.commissionSeq).padStart(4, '0')}`,
    tick,
    hirerId: 'you',
    hirerTicker: 'YOU',
    hirerName: 'You',
    hireeId: 'storyteller',
    hireeTicker: 'SCRV',
    hireeName: 'Story Creative',
    domain: 'Story Syndicate · Stock Signal',
    title,
    storyline: title,
    task: `Stock-trade broadcast (${signalTickers.join(' & ')})`,
    summary,
    outcome: summary,
    feeTokens,
    railId: rail.id,
    displayFee,
    signalTickers,
    signals
  };
  ledger.market.commissions.unshift(commission);
  if (ledger.market.commissions.length > 16) ledger.market.commissions.pop();

  const receipt = {
    txId: `tx_${rail.id.toLowerCase()}_${String(ledger.metrics.txCount).padStart(4, '0')}`,
    idempotencyKey: `story-${commission.id}-${tick}`,
    tick,
    actor: 'YOU->SCRV',
    actionType: 'STORY_FEE',
    storyline: title,
    signalTickers,
    railId: rail.id,
    tokenCost: feeTokens,
    displayCost: displayFee,
    surge: mkt.congestionMultiplier,
    status: '200 SETTLED · WORD SPREAD'
  };
  ledger.receipts.unshift(receipt);
  if (ledger.receipts.length > 24) ledger.receipts.pop();

  return {
    ok: true,
    commission,
    receipt,
    signalTickers,
    signals,
    storytellerPrice: storyteller.sharePrice
  };
}

export function verifyLedgerBalanceInvariant(ledger) {
  const sum = ledger.accounts.agentWalletTokens
    + ledger.accounts.platformTreasuryTokens
    + ledger.accounts.driverPoolTokens
    + ledger.accounts.reputationCollateralTokens
    + (ledger.accounts.exchangeEscrowTokens || 0)
    + (ledger.accounts.transitFundTokens ?? 0);
  return Math.abs(sum - ledger.totalSupplyMinted) < 0.01;
}
