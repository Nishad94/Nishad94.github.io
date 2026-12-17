import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialState, applyCommand, step, TICK_MS } from '../fogsplit/sim.js';
import {
  PAYMENT_RAILS,
  createEconomyLedger,
  quoteAction,
  settleActionPayment,
  syncServedEconomicReturns,
  buildAgentObservation,
  decideAgentAction,
  verifyLedgerBalanceInvariant,
  formatRailAmount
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
