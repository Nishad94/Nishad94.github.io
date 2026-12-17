import test from 'node:test';
import assert from 'node:assert/strict';
import { createEconomyLedger, tradeAgentStock, verifyLedgerBalanceInvariant } from '../fogsplit/economy.js';
import { createInitialState, TICK_MS } from '../fogsplit/sim.js';
import { createSubway, currentSubwayStop, SUBWAY_STATIONS } from '../fogsplit/subway.js';

function setup(agentStartingTokens = 30) {
  const state = createInitialState(42, { mapId: 'nyc' });
  const ledger = createEconomyLedger({ initialRail: 'CRYPTO', agentStartingTokens });
  const fares = [];
  const line = createSubway({ getState: () => state, getLedger: () => ledger, onFare: tx => fares.push(tx) });
  line.reset();
  function advance(seconds) {
    for (let i = 0; i < seconds * 1000 / TICK_MS; i++) {
      state.tick++;
      state.elapsedMs += TICK_MS;
      line.step();
    }
  }
  return { state, ledger, fares, line, advance };
}

test('Public Q fares ignore the exchange and surge, conserve supply and cannot be auctioned as stock', () => {
  const { state, ledger, line, fares, advance } = setup();
  ledger.metrics.congestionMultiplier = 2.8;
  const request = { actor: 'human', from: 8, to: 9, idempotencyKey: 'commute' };
  assert.ok(line.ride(request).ok);
  assert.ok(line.ride(request).deduped);
  assert.ok(line.ride({ actor: 'agent', from: 16, to: 0 }).ok);
  advance(35);
  assert.ok(line.ride(request).deduped);
  assert.equal(line.status('human'), 'Arrived at DeKalb Av · 0/4');
  assert.equal(ledger.metrics.txCount, 2);
  assert.deepEqual(fares.map(r => [r.actor, r.displayCost, r.railId, r.surge]), [
    ['human', '3.00 FOG', 'FOG', 1], ['agent', '3.00 FOG', 'FOG', 1]
  ]);
  assert.equal(ledger.accounts.agentWalletTokens, 24);
  assert.equal(ledger.accounts.transitFundTokens, 6);
  assert.equal(ledger.totalSupplyMinted, 55);
  assert.ok(verifyLedgerBalanceInvariant(ledger));
  for (const tickerId of ['subway', 'Q', 'transit']) assert.equal(tradeAgentStock(ledger, state, { tickerId }).ok, false);
});

test('Bad routes, bids, unavailable service and overdrafts do not enqueue, mint or debit', () => {
  const { ledger, line, state } = setup(2.99);
  const before = structuredClone(ledger);
  for (const request of [{ from: 2, to: 2 }, { from: -1 }, { to: SUBWAY_STATIONS.length }, { to: 2.5 },
    { actor: 'bidder' }, { bid: 50 }, { idempotencyKey: '' }]) {
    assert.equal(line.ride(request).error, 'invalid_commute');
  }
  assert.equal(line.ride().error, 'insufficient_funds');
  state.elapsedMs = state.shiftDurationMs - 100;
  assert.equal(line.ride().error, 'shift_ending');
  state.mapId = 'sf';
  assert.equal(line.ride().error, 'no_service');
  assert.deepEqual(ledger, before);
  assert.equal(line.status('human'), 'Ready');
});

test('Agent and player board FIFO, progress northbound and finish independently', () => {
  const { line, advance, ledger } = setup();
  line.ride({ actor: 'agent', from: 8, to: 9 });
  line.ride({ from: 11, to: 5 });
  assert.match(line.status('human'), /Queue #2/);
  advance(1);
  assert.match(line.status('agent'), /Aboard/);
  assert.match(line.status('human'), /Queue #1/);
  assert.equal(line.getTrip(), null);
  assert.equal(line.ride().error, 'already_riding');
  advance(2);
  assert.deepEqual(line.getTrip(), { from: 11, to: 5, progress: 0 });
  assert.equal(currentSubwayStop(line.getTrip()), 11);
  advance(15);
  assert.match(line.status('agent'), /Arrived.*4\/4/);
  assert.ok(line.getTrip().progress > 0 && line.getTrip().progress < 1);
  assert.equal(currentSubwayStop(line.getTrip()), 7);
  assert.equal(line.ride().error, 'already_riding');
  assert.equal(ledger.metrics.txCount, 2);
  advance(7);
  assert.equal(line.getTrip(), null);
  assert.match(line.status('human'), /Arrived at Times Sq/);
  line.ride();
  advance(2);
  line.reset();
  assert.equal(line.getTrip(), null);
  assert.equal(line.status('agent'), 'Ready');
});

test('Autopilot rides only when enabled and reserves a human fare', () => {
  const { line, advance, ledger, fares } = setup(9);
  advance(10);
  assert.equal(fares.length, 0);
  ledger.agentAutoPilot = true;
  advance(120);
  assert.deepEqual(fares.map(r => r.actor), ['agent', 'agent']);
  assert.ok(line.ride().ok);
  assert.equal(ledger.accounts.agentWalletTokens, 0);
  assert.ok(verifyLedgerBalanceInvariant(ledger));
});
