import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialState, applyCommand, step, TICK_MS } from '../fogsplit/sim.js';
import {
  PAYMENT_RAILS,
  AGENT_COMMISSION_SCENARIOS,
  STORY_CREATIVE_FEE_TOKENS,
  createEconomyLedger,
  quoteAction,
  settleActionPayment,
  syncServedEconomicReturns,
  buildAgentObservation,
  decideAgentAction,
  verifyLedgerBalanceInvariant,
  formatRailAmount,
  updateAgentStockMarket,
  tradeAgentStock,
  stepAgentCommissions,
  triggerAgentCommission,
  commissionStoryCreative
} from '../fogsplit/economy.js';

test('Double-entry virtual ledger conserves totalSupplyMinted across all 4 payment rails (USD, INR/UPI, USDC/x402, FOG)', () => {
  const sim = createInitialState(104729, { mapId: 'sf', maxDepth: 3 });
  const ledger = createEconomyLedger({ initialRail: 'USD', agentStartingTokens: 100 });

  for (const rail of ['USD', 'INR', 'CRYPTO', 'FOG']) {
    ledger.activeRail = rail;
    const res = settleActionPayment(ledger, sim, {
      actor: 'ai-agent',
      actionType: 'SPLIT_CELL',
      idempotencyKey: `tx-${rail}-1`
    });
    assert.equal(res.ok, true);
    assert.equal(res.deduped, false);
    assert.equal(res.receipt.railId, rail);
    assert.ok(verifyLedgerBalanceInvariant(ledger), `double-entry conservation failed on ${rail}`);
  }

  assert.equal(ledger.metrics.txCount, 4);
  assert.ok(ledger.accounts.platformTreasuryTokens > 0);
  assert.ok(ledger.accounts.driverPoolTokens > 0);
  assert.equal(Object.keys(PAYMENT_RAILS).length, 4);
  assert.ok(formatRailAmount('INR', 2).startsWith('₹'));
  assert.ok(formatRailAmount('USD', 2).startsWith('$'));
  assert.ok(formatRailAmount('CRYPTO', 2).includes('USDC'));
});

test('Idempotency key prevents duplicate debit on retried settlement requests', () => {
  const sim = createInitialState(104729, { mapId: 'sf', maxDepth: 3 });
  const ledger = createEconomyLedger({ initialRail: 'CRYPTO', agentStartingTokens: 50 });

  const r1 = settleActionPayment(ledger, sim, { actor: 'ai-agent', actionType: 'BATCH_HOLD_START', idempotencyKey: 'retry-key-42' });
  const balAfterFirst = ledger.accounts.agentWalletTokens;
  const r2 = settleActionPayment(ledger, sim, { actor: 'ai-agent', actionType: 'BATCH_HOLD_START', idempotencyKey: 'retry-key-42' });

  assert.equal(r1.deduped, false);
  assert.equal(r2.deduped, true);
  assert.equal(ledger.accounts.agentWalletTokens, balAfterFirst);
  assert.equal(ledger.metrics.dedupedRetries, 1);
  assert.ok(verifyLedgerBalanceInvariant(ledger));
});

test('Autonomous AI Dispatch Agent observes identical sim state, quotes/pays, and slices opening jam cleanly', () => {
  const sim = createInitialState(104729, { mapId: 'sf', maxDepth: 3 });
  const ledger = createEconomyLedger({ initialRail: 'INR', agentStartingTokens: 200 });

  const obs = buildAgentObservation(sim, ledger);
  assert.equal(obs.schema, 'fogsplit.agent.obs.v1');
  assert.ok(obs.overloadedCells.length >= 1, 'opening root cell should be visible to AI agent');

  const decision = decideAgentAction(obs, ledger);
  assert.ok(decision && decision.cmd.type === 'SPLIT_CELL');

  const q = quoteAction(ledger, sim, decision.cmd.type);
  assert.ok(q.tokenCost > 0 && q.displayCost.startsWith('₹'));

  const paid = settleActionPayment(ledger, sim, { actor: ledger.agentName, actionType: decision.cmd.type });
  assert.equal(paid.ok, true);
  assert.equal(applyCommand(sim, decision.cmd), true);

  for (let i = 0; i < 60; i++) step(sim, TICK_MS);
  syncServedEconomicReturns(ledger, sim);
  assert.ok(sim.stats.served >= 4);
  assert.ok(ledger.metrics.faresEarnedTokens > 0);
  assert.ok(verifyLedgerBalanceInvariant(ledger));
});

test('Agent Stock Market BUY and SELL conserve double-entry invariant across rails and update playerShares cleanly', () => {
  const sim = createInitialState(104729, { mapId: 'sf', maxDepth: 3 });
  const ledger = createEconomyLedger({ initialRail: 'FOG', agentStartingTokens: 40 });

  for (const [rail, tickerId] of [['FOG', 'kestrel'], ['USD', 'vulture'], ['INR', 'steward'], ['CRYPTO', 'kestrel']]) {
    ledger.activeRail = rail;
    const buy = tradeAgentStock(ledger, sim, { tickerId, side: 'BUY', shares: 2 });
    assert.equal(buy.ok, true);
    assert.equal(buy.receipt.actionType, 'BUY_STOCK');
    assert.equal(buy.receipt.railId, rail);
    assert.ok(verifyLedgerBalanceInvariant(ledger), `BUY broke invariant on ${rail}`);
  }

  assert.equal(ledger.market.stocks.kestrel.playerShares, 4);
  assert.equal(ledger.market.stocks.vulture.playerShares, 2);
  assert.equal(ledger.market.stocks.steward.playerShares, 2);
  assert.ok(ledger.accounts.exchangeEscrowTokens > 0);

  // Selling after share appreciation mints realized capital gains transparently without breaking invariant
  ledger.activeRail = 'USD';
  ledger.market.stocks.kestrel.sharePrice = 60.0;
  const sellGain = tradeAgentStock(ledger, sim, { tickerId: 'KSTL', side: 'SELL', shares: 4 });
  assert.equal(sellGain.ok, true);
  assert.equal(sellGain.receipt.actionType, 'SELL_STOCK');
  assert.equal(ledger.market.stocks.kestrel.playerShares, 0);
  assert.ok(verifyLedgerBalanceInvariant(ledger), 'SELL with capital gains broke invariant');

  // Selling after share depreciation also conserves double-entry accounts
  ledger.activeRail = 'INR';
  ledger.market.stocks.vulture.sharePrice = 6.0;
  const sellLoss = tradeAgentStock(ledger, sim, { tickerId: 'vulture', side: 'SELL', shares: 2 });
  assert.equal(sellLoss.ok, true);
  assert.equal(ledger.market.stocks.vulture.playerShares, 0);
  assert.ok(verifyLedgerBalanceInvariant(ledger), 'SELL with price drop broke invariant');

  // Reject overselling shares not owned
  const oversell = tradeAgentStock(ledger, sim, { tickerId: 'vulture', side: 'SELL', shares: 1 });
  assert.equal(oversell.ok, false);
  assert.equal(oversell.error, 'insufficient_shares');
  assert.ok(verifyLedgerBalanceInvariant(ledger));
});

test('updateAgentStockMarket responds deterministically to live simulation market conditions', () => {
  const simA = createInitialState(104729, { mapId: 'sf', maxDepth: 3 });
  const simB = createInitialState(104729, { mapId: 'sf', maxDepth: 3 });
  const ledgerA = createEconomyLedger({ initialRail: 'FOG' });
  const ledgerB = createEconomyLedger({ initialRail: 'FOG' });

  // Determinism check: identical inputs produce identical prices & histories
  updateAgentStockMarket(ledgerA, simA);
  updateAgentStockMarket(ledgerB, simB);
  assert.deepEqual(ledgerA.market.stocks, ledgerB.market.stocks);

  // KSTL rises with high served throughput, healthy dials, and zero missed
  const simKestrelHigh = createInitialState(104729, { mapId: 'sf', maxDepth: 3 });
  simKestrelHigh.stats.served = 30;
  simKestrelHigh.stats.missed = 0;
  simKestrelHigh.dials.scanSpeed = 96;
  simKestrelHigh.dials.happiness = 98;
  const ledgerKHigh = createEconomyLedger();
  updateAgentStockMarket(ledgerKHigh, simKestrelHigh);

  const simKestrelLow = createInitialState(104729, { mapId: 'sf', maxDepth: 3 });
  simKestrelLow.stats.served = 1;
  simKestrelLow.stats.missed = 10;
  simKestrelLow.dials.scanSpeed = 40;
  simKestrelLow.dials.happiness = 45;
  const ledgerKLow = createEconomyLedger();
  updateAgentStockMarket(ledgerKLow, simKestrelLow);
  assert.ok(ledgerKHigh.market.stocks.kestrel.sharePrice > ledgerKLow.market.stocks.kestrel.sharePrice);

  // VLTR surges on high congestion + batch combo, but dips when rider panic spikes
  const simVultureSurge = createInitialState(104729, { mapId: 'sf', maxDepth: 3 });
  simVultureSurge.stats.combo = 6;
  simVultureSurge.pings = Array.from({ length: 12 }, (_, i) => ({
    id: `p-${i}`, status: 'waiting', waitElapsedMs: 1000, patienceMs: 12000
  }));
  simVultureSurge.drivers = simVultureSurge.drivers.slice(0, 2).map(d => ({ ...d, status: 'idle' }));
  const ledgerVSurge = createEconomyLedger();
  updateAgentStockMarket(ledgerVSurge, simVultureSurge);

  const simVulturePanic = createInitialState(104729, { mapId: 'sf', maxDepth: 3 });
  simVulturePanic.stats.combo = 1;
  simVulturePanic.pings = Array.from({ length: 4 }, (_, i) => ({
    id: `p-${i}`, status: 'waiting', waitElapsedMs: 11800, patienceMs: 12000
  }));
  const ledgerVPanic = createEconomyLedger();
  updateAgentStockMarket(ledgerVPanic, simVulturePanic);
  assert.ok(ledgerVSurge.market.stocks.vulture.sharePrice > ledgerVPanic.market.stocks.vulture.sharePrice);

  // STWD climbs when driverTrustIndex >= 0.85 and rebates accumulate, dips on low fairness
  const simStewardHigh = createInitialState(104729, { mapId: 'sf', maxDepth: 3 });
  simStewardHigh.dials.fairness = 96;
  const ledgerSHigh = createEconomyLedger();
  ledgerSHigh.metrics.grossTokensSettled = 40;
  ledgerSHigh.metrics.reputationRebatesTokens = 6;
  updateAgentStockMarket(ledgerSHigh, simStewardHigh);

  const simStewardLow = createInitialState(104729, { mapId: 'sf', maxDepth: 3 });
  simStewardLow.dials.fairness = 45;
  const ledgerSLow = createEconomyLedger();
  updateAgentStockMarket(ledgerSLow, simStewardLow);
  assert.ok(ledgerSHigh.market.stocks.steward.sharePrice > ledgerSLow.market.stocks.steward.sharePrice);

  // History stays bounded to 16 points and prices remain clamped within [4.0, 120.0]
  for (let i = 0; i < 25; i++) updateAgentStockMarket(ledgerKHigh, simKestrelHigh);
  for (const s of Object.values(ledgerKHigh.market.stocks)) {
    assert.ok(s.sharePrice >= 4.0 && s.sharePrice <= 120.0);
    assert.ok(s.history.length <= 16);
  }
});

test('Agent-to-agent storyline commissions credit hired agent earnings/tasks and preserve ledger balance invariant', () => {
  const sim = createInitialState(104729, { mapId: 'sf', maxDepth: 3 });
  const ledger = createEconomyLedger({ initialRail: 'CRYPTO', agentStartingTokens: 50 });

  // Throttling check: stepAgentCommissions does not fire before intervalTicks
  sim.tick = 20;
  assert.equal(stepAgentCommissions(ledger, sim), null);

  sim.tick = 45;
  const autoComm = stepAgentCommissions(ledger, sim);
  assert.ok(autoComm, 'expected automatic commission at tick 45');
  assert.equal(stepAgentCommissions(ledger, sim), null, 'should throttle immediately after firing');
  assert.ok(verifyLedgerBalanceInvariant(ledger));

  // Manual trigger cycles through all 6 rich scenarios, boosts hiree tasks/earnings/price, and bounds feed to 16
  assert.ok(AGENT_COMMISSION_SCENARIOS.length >= 6);
  const seenStorylines = new Set([autoComm.storyline]);
  for (let i = 0; i < 18; i++) {
    sim.tick += 5;
    const beforeTasks = Object.fromEntries(
      Object.entries(ledger.market.stocks).map(([k, s]) => [k, { tasks: s.tasksCompleted, earnings: s.earningsTokens, price: s.sharePrice }])
    );
    const comm = triggerAgentCommission(ledger, sim);
    assert.ok(comm && comm.storyline && comm.task && comm.outcome);
    assert.ok(comm.feeTokens >= 1.5 && comm.feeTokens <= 4.0);
    seenStorylines.add(comm.storyline);

    const hiree = ledger.market.stocks[comm.hireeId];
    assert.equal(hiree.tasksCompleted, beforeTasks[comm.hireeId].tasks + 1);
    assert.ok(hiree.earningsTokens > beforeTasks[comm.hireeId].earnings);
    assert.ok(hiree.sharePrice >= beforeTasks[comm.hireeId].price);
    assert.ok(verifyLedgerBalanceInvariant(ledger), `commission #${i} broke ledger invariant`);
  }

  assert.equal(seenStorylines.size, AGENT_COMMISSION_SCENARIOS.length);
  assert.equal(ledger.market.commissions.length, 16);
  assert.equal(ledger.receipts[0].actionType, 'AGENT_COMMISSION');
});

test('Story Creative (SCRV) commission charges 12 FOG fee, spreads stock-trade signal to peer stocks, and conserves ledger invariant across rails', () => {
  const sim = createInitialState(104729, { mapId: 'sf', maxDepth: 3 });
  const ledger = createEconomyLedger({ initialRail: 'FOG', agentStartingTokens: 100 });

  assert.equal(STORY_CREATIVE_FEE_TOKENS, 12.0);
  const scrv = ledger.market.stocks.storyteller;
  assert.ok(scrv);
  assert.equal(scrv.ticker, 'SCRV');
  assert.equal(scrv.name, 'Story Creative');
  assert.equal(scrv.sharePrice, 16.0);

  const beforeVltrPrice = ledger.market.stocks.vulture.sharePrice;
  const beforeVltrTasks = ledger.market.stocks.vulture.tasksCompleted;

  const res = commissionStoryCreative(ledger, sim, 'Heist on Brooklyn Bridge');
  assert.equal(res.ok, true);
  assert.equal(ledger.accounts.agentWalletTokens, 88.0);
  assert.equal(ledger.accounts.driverPoolTokens, 8.4);
  assert.equal(ledger.accounts.platformTreasuryTokens, 3.6);
  assert.ok(verifyLedgerBalanceInvariant(ledger), 'SCRV commission broke double-entry invariant');

  // SCRV stock boosted +4% and credited with syndicate earnings & task
  assert.equal(scrv.tasksCompleted, 1);
  assert.equal(scrv.earningsTokens, 8.4);
  assert.equal(scrv.sharePrice, 16.64);

  // Heist keyword triggers VLTR peer stock-trade signal (+3%..+6% wave & tasksCompleted++)
  assert.deepEqual(res.signalTickers, ['VLTR']);
  assert.ok(ledger.market.stocks.vulture.sharePrice > beforeVltrPrice);
  assert.equal(ledger.market.stocks.vulture.tasksCompleted, beforeVltrTasks + 1);

  // Storyline commission & STORY_FEE receipt logged cleanly
  const comm = ledger.market.commissions[0];
  assert.equal(comm.hirerTicker, 'YOU');
  assert.equal(comm.hireeTicker, 'SCRV');
  assert.equal(comm.domain, 'Story Syndicate · Stock Signal');
  assert.equal(comm.title, 'Heist on Brooklyn Bridge');
  assert.equal(comm.feeTokens, 12.0);
  assert.equal(comm.displayFee, '12.00 FOG');
  assert.deepEqual(comm.signalTickers, ['VLTR']);
  assert.ok(comm.summary.includes('VLTR'));

  const receipt = ledger.receipts[0];
  assert.equal(receipt.actionType, 'STORY_FEE');
  assert.equal(receipt.status, '200 SETTLED · WORD SPREAD');
  assert.equal(receipt.tokenCost, 12.0);
  assert.equal(receipt.displayCost, '12.00 FOG');

  // Verify keyword routing, blank default prompt, auto-top-up faucet, and rail formatting across USD, INR, CRYPTO
  const lowWalletLedger = createEconomyLedger({ initialRail: 'USD', agentStartingTokens: 5 });
  const usdRes = commissionStoryCreative(lowWalletLedger, sim, 'Union Peace Pact in Queens');
  assert.equal(usdRes.commission.displayFee, '$0.0120');
  assert.deepEqual(usdRes.signalTickers, ['STWD']);
  assert.ok(verifyLedgerBalanceInvariant(lowWalletLedger), 'USD low-wallet auto-top-up broke invariant');

  lowWalletLedger.activeRail = 'INR';
  const inrRes = commissionStoryCreative(lowWalletLedger, sim, 'Foggy Rooftop Jazz Chase');
  assert.equal(inrRes.commission.displayFee, '₹1.02');
  assert.deepEqual(inrRes.signalTickers, ['KSTL', 'STWD']);
  assert.ok(verifyLedgerBalanceInvariant(lowWalletLedger), 'INR commission broke invariant');

  lowWalletLedger.activeRail = 'CRYPTO';
  const blankRes = commissionStoryCreative(lowWalletLedger, sim, '   ');
  assert.equal(blankRes.commission.title, 'Midnight Surge Heist across Manhattan');
  assert.equal(blankRes.commission.displayFee, '0.0120 USDC');
  assert.deepEqual(blankRes.signalTickers, ['VLTR']);
  assert.equal(lowWalletLedger.receipts[0].actionType, 'STORY_FEE');
  assert.ok(verifyLedgerBalanceInvariant(lowWalletLedger), 'CRYPTO blank-prompt commission broke invariant');

  // Verify SCRV stock can be bought/sold and updates gently via updateAgentStockMarket
  const buyScrv = tradeAgentStock(lowWalletLedger, sim, { tickerId: 'SCRV', side: 'BUY', shares: 1 });
  assert.equal(buyScrv.ok, true);
  assert.equal(lowWalletLedger.market.stocks.storyteller.playerShares, 1);
  updateAgentStockMarket(lowWalletLedger, sim);
  assert.ok(lowWalletLedger.market.stocks.storyteller.sharePrice >= 4.0 && lowWalletLedger.market.stocks.storyteller.sharePrice <= 120.0);
  assert.ok(verifyLedgerBalanceInvariant(lowWalletLedger));
});
