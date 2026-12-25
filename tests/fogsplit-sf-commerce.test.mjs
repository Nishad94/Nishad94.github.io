import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SF_ITEMS, SF_VENUES, SF_SCAMS, SF_STARTUPS, SF_RENTALS, SF_LIFESTYLE, adjudicateSfSale,
  appraiseSfItem, canAccessSfRareDeal, createSfTrust, getSfAssetIndex, getSfDiligence,
  getSfTraderContext, getSfVenueStock, haggleSfQuote, inspectSfItem, isSfVenueOpen,
  quoteSfCarCosts, quoteSfItem, quoteSfRent, resolveSfInvestment, resolveSfScam,
  shouldTargetSfScam, updateSfTrust
} from '../fogsplit/sf-commerce.js';
import { getSfLocalStop } from '../fogsplit/sf-story.js';

test('shops have original goods, bounded SF anchors, working hours and stable restock lots', () => {
  assert.deepEqual(new Set(Object.values(SF_ITEMS).map(item => item.category)),
    new Set(['gold-coin', 'gold-bar', 'watch', 'souvenir', 'collectible', 'car', 'art']));
  assert.equal(Object.keys(SF_VENUES).length, 7);
  for (const [id, shop] of Object.entries(SF_VENUES)) {
    assert.ok(shop.lat > 37.74 && shop.lat < 37.82 && shop.lon > -122.46 && shop.lon < -122.39);
    assert.equal(isSfVenueOpen(id, shop.hours.open - 1), false);
    assert.equal(isSfVenueOpen(id, shop.hours.open), true);
    assert.equal(isSfVenueOpen(id, shop.hours.close), false);
    const stock = getSfVenueStock(id, { seed: 'test' });
    assert.ok(stock.length > 0);
    assert.ok(stock.every(lot => shop.specialties.includes(SF_ITEMS[lot.itemId].category)));
    assert.deepEqual(stock, getSfVenueStock(id, { seed: 'test', day: shop.restockDays - 1 }));
    assert.deepEqual(stock.slice(1), getSfVenueStock(id, { seed: 'test', soldIds: [stock[0].id] }));
    assert.ok(getSfVenueStock(id, { seed: 'test', day: shop.restockDays, soldIds: [stock[0].id] })
      .every(lot => !stock.some(oldLot => oldLot.id === lot.id)));
  }
  assert.equal(getSfVenueStock('ridge', { reputation: 12 }).length, getSfVenueStock('ridge').length);
  assert.ok(getSfVenueStock('ridge', { reputation: 12, trust: 8 }).length > getSfVenueStock('ridge').length);
});

test('seeded prices move with wear, district, mood, trust and deduplicated fictional events', () => {
  const options = { seed: 'june', day: 12 };
  const quote = quoteSfItem('harbor-coin', 'ferry', options);
  assert.deepEqual(quote, quoteSfItem('harbor-coin', 'ferry', options));
  assert.ok(quoteSfItem({ itemId: 'harbor-coin', condition: 'worn' }, 'ferry', options).ask < quote.ask);
  assert.notEqual(quoteSfItem('harbor-coin', 'union-square', options).ask, quote.ask);
  assert.notEqual(quoteSfItem('harbor-coin', 'ferry', { ...options, minute: 540 }).mood, quote.mood);
  assert.ok(quoteSfItem('harbor-coin', 'ferry', { ...options, trust: 20, reputation: 30 }).ask < quote.ask);
  assert.ok(quoteSfItem('harbor-coin', 'ferry', { ...options, indices: { gold: 1.2 } }).ask > quote.ask);
  assert.equal(quoteSfItem('harbor-coin', 'van-ness', options), null);
  for (const [index, event] of [['gold', 'mint-delay'], ['collectibles', 'edition-fair']]) {
    const before = getSfAssetIndex(index, options);
    const after = getSfAssetIndex(index, { ...options, events: [event] });
    assert.ok(after > before);
    assert.ok(Math.abs(getSfAssetIndex(index, { ...options, day: options.day + 1 }) - before) < 0.012);
    assert.equal(getSfAssetIndex(index, { ...options, events: [event, event, 'unknown'] }), after);
  }
});

test('an immediate resale cannot turn a profit across any venues even after both haggles', () => {
  for (const itemId of Object.keys(SF_ITEMS)) {
    for (const condition of ['worn', 'good', 'excellent', 'mint']) {
      for (const minute of [720, 900]) {
        const listing = { itemId, condition };
        const quotes = Object.keys(SF_VENUES).map(id =>
          quoteSfItem(listing, id, { minute, trust: 20, reputation: 30 })).filter(Boolean);
        for (const buy of quotes) for (const sell of quotes) {
          const bestAsk = haggleSfQuote(buy, { side: 'buy', offer: 1, round: 2 }).price;
          const bestBid = haggleSfQuote(sell, { side: 'sell', offer: Number.MAX_SAFE_INTEGER, round: 2 }).price;
          assert.ok(bestAsk > bestBid, `${itemId}, ${buy.venueId} to ${sell.venueId}`);
          assert.deepEqual(haggleSfQuote(buy, { side: 'buy', offer: bestAsk, round: 2 }), { accepted: true, price: bestAsk });
          assert.deepEqual(haggleSfQuote(sell, { side: 'sell', offer: bestBid, round: 2 }), { accepted: true, price: bestBid });
        }
      }
    }
  }
  assert.equal(haggleSfQuote(quoteSfItem('harbor-coin', 'ferry', { minute: 300 }), { side: 'buy', offer: 500 }), null);
});

test('neutral appraisers expose two clues on hidden fakes and certify genuine lots', () => {
  const lots = Array.from({ length: 40 }, (_, seed) => getSfVenueStock('mission', { seed })).flat();
  const fake = lots.find(lot => !appraiseSfItem(lot, 'sable').authentic);
  const genuine = lots.find(lot => appraiseSfItem(lot, 'moss').authentic);
  assert.ok(fake && genuine);
  assert.ok(!Object.hasOwn(fake, 'authentic') && !Object.hasOwn(quoteSfItem(fake, 'mission'), 'authentic'));
  assert.equal(inspectSfItem(fake).clues.length, 1);
  assert.equal(inspectSfItem(fake, { tool: 'magnifier' }).clues.filter(clue => clue.warning).length, 2);
  assert.equal(appraiseSfItem(fake, 'sable').certificate, null);
  assert.equal(appraiseSfItem(genuine, 'reed'), null);
  assert.equal(appraiseSfItem(genuine, 'moss').certificate.listingId, genuine.id);
  assert.deepEqual(adjudicateSfSale(fake), { allowed: false, confiscate: false, trustAction: null });
  assert.deepEqual(adjudicateSfSale(fake, { knownFake: true }),
    { allowed: false, confiscate: true, trustAction: 'known-fake' });
  assert.equal(adjudicateSfSale(genuine).allowed, true);
});

test('SF local routines and immutable trade memory drive rare access and scam pressure', () => {
  const blank = createSfTrust();
  let trusted = blank;
  for (let i = 0; i < 12; i++) trusted = updateSfTrust(trusted, 'vale', 'fair-trade');
  assert.deepEqual(blank, { reputation: 0, traders: {} });
  assert.equal(canAccessSfRareDeal(trusted, 'vale'), true);
  assert.equal(canAccessSfRareDeal(trusted, 'lark'), false);
  const clock = { index: 1, day: 6 };
  const vale = getSfTraderContext('vale', clock, trusted);
  assert.deepEqual(vale.routine, getSfLocalStop('vale', clock));
  assert.equal(vale.memory.fair, 12);
  assert.ok(vale.inventory.some(lot => lot.rarity === 'rare'));
  const common = vale.inventory.find(lot => lot.rarity === 'uncommon');
  assert.ok(vale.prices[common.id].ask < getSfTraderContext('vale', clock, blank).prices[common.id].ask);
  const penalized = updateSfTrust(trusted, 'vale', 'known-fake');
  assert.equal(canAccessSfRareDeal(penalized, 'vale'), false);
  assert.equal(getSfTraderContext('vale', clock, penalized).memory.unfair, 1);
  const days = Array.from({ length: 100 }, (_, day) => ({ day }));
  assert.ok(days.filter(opts => shouldTargetSfScam(blank, opts)).length >
    days.filter(opts => shouldTargetSfScam(trusted, opts)).length);
});

test('scam exits never require payment and duplicate clues do not unlock lessons', () => {
  assert.equal(Object.keys(SF_SCAMS).length, 6);
  for (const [id, scenario] of Object.entries(SF_SCAMS)) {
    const [first, second] = scenario.clues.map(clue => clue.id);
    assert.notEqual(first, second);
    assert.ok(scenario.safeExit && scenario.lesson);
    assert.deepEqual(resolveSfScam(id, [first, first], 'report'),
      { safe: true, spotted: false, lesson: null, safeExit: scenario.safeExit, trustAction: null });
    assert.equal(resolveSfScam(id, [first, second], 'leave').lesson, scenario.lesson);
    assert.equal(resolveSfScam(id, [first, second], 'report').trustAction, 'spot-scam');
  }
});

test('startup evidence is gated and week-scale outcomes settle deterministically', () => {
  for (const [id, deal] of Object.entries(SF_STARTUPS)) {
    assert.equal(getSfDiligence(id, ['office']).evidence.length, 1);
    assert.equal(getSfDiligence(id, ['office', 'office', 'founder']).complete, false);
    assert.equal(getSfDiligence(id, ['office', 'customers', 'founder']).complete, true);
    const opts = { investedDay: 10, stake: deal.minStake, day: 10 + deal.durationDays - 1 };
    assert.equal(resolveSfInvestment(id, opts).status, 'pending');
    assert.equal(resolveSfInvestment(id, { ...opts, stake: deal.minStake - 1 }), null);
    const statuses = new Set();
    for (let seed = 0; seed < 100; seed++) {
      const matured = { ...opts, seed, day: opts.day + 1 };
      const result = resolveSfInvestment(id, matured);
      statuses.add(result.status);
      assert.deepEqual(result, resolveSfInvestment(id, { ...matured, day: matured.day + 100 }));
      assert.equal(Boolean(result.listing), result.status === 'listing');
      assert.equal(result.payout > 0, result.status === 'acquisition');
    }
    assert.deepEqual(statuses, new Set(['failure', 'acquisition', 'listing']));
  }
});

test('garage aging, upkeep and steep unsecured parking are applied separately from rent', () => {
  const fresh = quoteSfCarCosts('plume-compact');
  const older = quoteSfCarCosts('plume-compact', { ageDays: 14, slope: -0.15, secured: false });
  assert.ok(older.valueMultiplier < fresh.valueMultiplier);
  assert.equal(older.upkeepDue, 2 * fresh.upkeepPerWeek);
  assert.ok(older.parkingFine > 0);
  assert.equal(quoteSfCarCosts('plume-compact', { slope: -0.15 }).parkingFine, 0);
  assert.equal(quoteSfCarCosts('plume-compact', { slope: 0.05, secured: false }).parkingFine, 0);
  assert.ok(quoteSfItem('plume-compact', 'van-ness', { ageDays: 14 }).bid < quoteSfItem('plume-compact', 'van-ness').bid);
  assert.equal(quoteSfRent('mission-flat', 0), null);
  const flat = quoteSfRent('mission-flat', 7);
  assert.equal(flat.due, SF_RENTALS['mission-flat'].dailyRent * 7 + flat.deposit);
  assert.ok(quoteSfRent('ridge-home', 7).due > flat.due);
  assert.ok(Object.values(SF_LIFESTYLE).some(item => item.type === 'outfit' && item.price > 0));
});
