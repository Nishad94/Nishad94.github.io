import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SF_FUNDS, buySfAsset, earnSfFog, loadSfWallet, openSfWallet, postSfWallet, sellSfAsset,
  settleSfGameReward, simulateSfEconomy, verifySfWallet
} from '../fogsplit/sf-wallet.js';

test('all cash movements conserve city funds, settle atomically and deduplicate', () => {
  const wallet = openSfWallet();
  const start = { ...wallet.balances };
  assert.equal(earnSfFog(wallet, 'quest', 'intro').ok, true);
  assert.equal(earnSfFog(wallet, 'quest', 'intro').duplicate, true);
  assert.equal(wallet.balances.faucet, start.faucet - SF_FUNDS.quest);
  assert.equal(buySfAsset(wallet, 'bid:1', { id: 'coin', asset: 'coin', quantity: 3 }, 999, 31).ok, true);
  assert.equal(wallet.holdings.coin.cost, 1030);
  assert.equal(sellSfAsset(wallet, 'ask:1', 'coin', 1, 310, 10).receipt.gain, -43);
  assert.equal(wallet.holdings.coin.cost, 687);
  assert.equal(wallet.balances.sink, 41);
  assert.equal(wallet.balances.maker, start.maker + 689);
  const snapshot = JSON.stringify(wallet);
  assert.equal(sellSfAsset(wallet, 'ask:2', 'coin', 3, 900).ok, false);
  assert.equal(postSfWallet(wallet, 'sink:reverse', [{ from: 'sink', to: 'cash', amount: 1 }]).ok, false);
  assert.equal(JSON.stringify(wallet), snapshot);
  assert.equal(verifySfWallet(wallet), true);
});

test('mini-game rewards are capped per source and stable result IDs cannot pay twice', () => {
  const wallet = openSfWallet();
  assert.equal(settleSfGameReward(wallet, { source: 'golf', amount: 35, id: 'hole-2' }, 1).receipt.cashChange, 3500);
  assert.equal(settleSfGameReward(wallet, { source: 'golf', amount: 35, id: 'hole-2' }, 2).duplicate, true);
  assert.equal(settleSfGameReward(wallet, { source: 'golf', amount: 60 }, 1).receipt.cashChange, 500);
  assert.equal(settleSfGameReward(wallet, { source: 'golf', amount: 1 }, 1).ok, false);
  assert.equal(settleSfGameReward(wallet, { source: 'cycling', amount: 2 }, 1).receipt.cashChange, 200);
  assert.equal(settleSfGameReward(wallet, { source: 'golf', amount: 1 }, 2).receipt.cashChange, 100);
  assert.equal(verifySfWallet(wallet), true);
});

test('wallet saves round trip, migrate and recover corrupt records', () => {
  const wallet = openSfWallet();
  buySfAsset(wallet, 'buy:1', { id: 'watch', asset: 'watch', quantity: 1 }, 400);
  assert.deepEqual(loadSfWallet(JSON.stringify(wallet)), { wallet, recovered: false });
  const legacy = { ...wallet, version: 0, inventory: [{ id: 'watch', ...wallet.holdings.watch }] };
  delete legacy.holdings;
  assert.deepEqual(loadSfWallet(JSON.stringify(legacy)), { wallet, recovered: false });
  wallet.balances.cash++;
  for (const corrupt of ['{', JSON.stringify(wallet), '{"version":1,"keys":null}']) {
    const loaded = loadSfWallet(corrupt);
    assert.equal(loaded.recovered, true);
    assert.deepEqual(loaded.wallet, openSfWallet());
  }
});

test('swap gain tracks the outgoing net sale separately from cash spent on the replacement', () => {
  const wallet = openSfWallet();
  buySfAsset(wallet, 'buy:1', { id: 'coin', asset: 'coin', quantity: 1 }, 100);
  const result = postSfWallet(wallet, 'swap:1', [
    { from: 'maker', to: 'cash', amount: 150 },
    { from: 'cash', to: 'maker', amount: 230 },
    { from: 'cash', to: 'sink', amount: 5 }
  ], { remove: { id: 'coin', quantity: 1 }, add: { id: 'bar', asset: 'bar', quantity: 1, cost: 230 }, saleProceeds: 145 });
  assert.equal(result.receipt.cashChange, -85);
  assert.equal(result.receipt.gain, 45);
  assert.equal(verifySfWallet(wallet), true);
});

test('30-day profiles stay in target bands and round trips never print FOG', () => {
  for (const [profile, min, max] of [['casual', 100_000, 120_000], ['grinder', 220_000, 240_000], ['trader', 150_000, 165_000]]) {
    const wallet = simulateSfEconomy(profile);
    assert.ok(wallet.balances.cash >= min && wallet.balances.cash <= max, `${profile}: ${wallet.balances.cash}`);
    assert.equal(verifySfWallet(wallet), true);
  }
  const wallet = openSfWallet();
  for (let i = 0; i < 12; i++) {
    const before = wallet.balances.cash;
    buySfAsset(wallet, `buy:${i}`, { id: 'coin', asset: 'coin', quantity: 1 }, 105, 5);
    sellSfAsset(wallet, `sell:${i}`, 'coin', 1, 95, 5);
    assert.equal(wallet.balances.cash, before - 20);
  }
});
