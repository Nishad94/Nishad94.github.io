import test from 'node:test';
import assert from 'node:assert/strict';
import { createEconomyLedger, tradeAgentStock } from '../fogsplit/economy.js';
import { createCarriage, runStopMarket, talkToRider } from '../fogsplit/carriage.js';
import { createMultiplayerClient, deviceLabel } from '../fogsplit/multiplayer.js';
import { validStreamUrl } from '../fogsplit/render-pool.js';

test('device labels distinguish iPad desktop mode from a Mac without sending a raw user agent', () => {
  for (const [userAgent, maxTouchPoints, label] of [
    ['iPhone like Mac OS X', 5, 'iPhone'], ['Macintosh', 5, 'iPad'], ['Macintosh', 0, 'MacBook'],
    ['Windows NT 10.0; Win64', 10, 'Windows laptop'], ['Android; Mobile', 5, 'Android phone']
  ]) assert.equal(deviceLabel({ userAgent, maxTouchPoints }), label);
});

test('a party ping appears once across browser and cloud delivery, never after a room change', async t => {
  const events = [];
  const incoming = [];
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    const body = JSON.parse(opts.body);
    if (body.kind === 'PING_CHAT') events.push({ ...body, seq: events.length + 1 });
    return Response.json({ roomId: body.roomId, events: events.filter(ev => ev.roomId === body.roomId) });
  });
  const a = createMultiplayerClient();
  const b = createMultiplayerClient({ onRemoteEvent: ev => incoming.push(ev.payload.text) });
  t.after(() => { a.leave(); b.leave(); });
  await a.join('party');
  await b.join('party');
  await a.send('PING_CHAT', { text: 'hello' });
  await b.send('HEARTBEAT');
  await new Promise(resolve => setTimeout(resolve, 30));
  assert.deepEqual(incoming, ['hello']);
  await b.join('other');
  await a.send('PING_CHAT', { text: 'other room' });
  await b.send('HEARTBEAT');
  assert.deepEqual(incoming, ['hello']);
});

test('rider chat influences optional auction results and trades without touching public fares', () => {
  const ledger = createEconomyLedger();
  const { stocks } = ledger.market;
  const car = createCarriage();
  const dev = car.riders[1];
  const total = () => car.riders.reduce((sum, r) => sum + r.cash, car.fund + car.exchange);
  const start = total();
  const gig = runStopMarket(car, 'Times Sq', stocks);
  assert.equal(gig.winner, 'Mina');
  assert.equal(gig.price, 2);
  for (let i = 0; i < 4; i++) talkToRider(dev, 'Times Sq', 'Invest in music');
  const second = runStopMarket(car, 'Herald Sq', stocks);
  assert.equal(second.winner, 'Dev');
  assert.equal(dev.shares, 1);
  assert.equal(runStopMarket(car, 'Herald Sq', stocks), second);
  assert.equal(tradeAgentStock(ledger, { tick: 3 }, { tickerId: 'kestrel', shares: 100 }).ok, false);
  for (let i = 0; i < 10; i++) talkToRider(dev, 'Herald Sq', 'save');
  runStopMarket(car, 'Union Sq', stocks);
  assert.equal(dev.memory.length, 6);
  assert.equal(dev.shares, 0);
  assert.equal(total(), start);
  assert.ok(car.riders.every(r => r.cash >= r.reserve));
  assert.equal(ledger.accounts.transitFundTokens, 0);
});

test('stream links must target the AWS AppStream player, not arbitrary destinations', () => {
  const url = 'https://appstream2.us-east-1.aws.amazon.com/authenticate?parameters=synthetic';
  assert.equal(validStreamUrl(url), true);
  for (const bad of [url.replace('https:', 'http:'), url.replace('.com/', '.com.example.org/'), 'javascript:alert(1)', '']) {
    assert.equal(validStreamUrl(bad), false);
  }
});
