import { NEWS_FEED_ENDPOINT } from '../deployment.js';
import {
  MARKET_ASSETS, MARKET_LIMITS, marketNewsEffects, fictionalNews, fetchMarketNews,
  marketQuote, marketFill, marketHistory, recordMarketImpact
} from './sf-market.js';
import { actions, button, card, el, fog } from './sf-phone.js';
import { buySfAsset, sellSfAsset } from './sf-wallet.js';

const cents = value => Math.round(value * 100);
const money = value => fog(cents(value));
const fetchInterval = 15 * 60_000;
const navRecord = value => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
const typeId = id => typeof id === 'string' && /^[\w-]{1,40}$/.test(id);

function updateChart(svg, points, range) {
  const prices = points.map(point => point.mid);
  const low = Math.min(...prices), high = Math.max(...prices);
  svg.setAttribute('aria-label', `${range} chart, low ${money(low)}, high ${money(high)}`);
  const path = document.createElementNS(svg.namespaceURI, 'polyline');
  path.setAttribute('points', prices.map((price, index) =>
    `${4 + index * 292 / (prices.length - 1)},${78 - (price - low) * 72 / Math.max(.01, high - low)}`).join(' '));
  path.setAttribute('fill', 'none');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '2');
  svg.replaceChildren(path);
}

export function marketApps({ wallet, data, getStory, persist, status, render, finish, go, setRefresh, isOpen }) {
  let news = fictionalNews(Date.now());
  let request = 0, lastFetch = -Infinity;
  let selected = 'fog-city-index', range = '1D', newsFor, lastTick;
  data.market = navRecord(data.market);
  const saved = data.market;
  saved.listings = navRecord(saved.listings);
  saved.impacts = Array.isArray(saved.impacts) ? saved.impacts.slice(-200) : [];
  saved.orders = Array.isArray(saved.orders) ? saved.orders.filter(order => order && typeId(order.asset) && Number.isSafeInteger(order.id) &&
    ['buy', 'sell'].includes(order.side) && Number.isSafeInteger(order.units) && order.units >= 1 &&
    order.units <= MARKET_LIMITS.maxOrder && Number.isFinite(order.limit) && order.limit > 0).slice(0, 30) : [];
  saved.watch = Array.isArray(saved.watch) ? saved.watch.filter(typeId) : ['fog-city-index', 'gold', 'fogweft-compute'];
  saved.alerts = navRecord(saved.alerts);
  saved.fills = Array.isArray(saved.fills) ? saved.fills.filter(item => item && typeId(item.asset) &&
    ['buy', 'sell'].includes(item.side) && Number.isSafeInteger(item.units) &&
    Number.isFinite(item.price) && Number.isSafeInteger(item.gain ?? 0)).slice(0, 30) : [];
  if (!Number.isSafeInteger(saved.realized)) saved.realized = 0;
  const asset = id => MARKET_ASSETS.find(item => item.id === id) ??
    (Object.hasOwn(saved.listings, id) && typeof saved.listings[id]?.name === 'string' &&
      Number.isFinite(saved.listings[id].basePrice) && saved.listings[id].basePrice > 0
      ? { ...saved.listings[id], id, kind: 'startup' } : null);
  const lotId = id => asset(id)?.kind === 'startup' ? id : `market:${id}`;
  function settings() {
    const story = getStory();
    return { events: news.events, impacts: saved.impacts, hour: story.clock.hour,
      cityEvents: Array.isArray(saved.cityEvents) ? saved.cityEvents : [] };
  }
  function quote(id, now = Date.now()) {
    const spec = asset(id);
    if (!spec) return null;
    if (spec.kind !== 'startup') return marketQuote(id, now, settings());
    const base = marketQuote('clockmoth-works', now, settings());
    const mid = spec.basePrice * base.mid / 12;
    return { ...base, mid, bid: mid * .96, ask: mid * 1.04, spread: mid * .08 };
  }
  function updateNews() {
    const enabled = saved.realNews !== false;
    const token = ++request;
    lastFetch = Date.now();
    if (!enabled || !NEWS_FEED_ENDPOINT) {
      news = fictionalNews(lastFetch);
      return;
    }
    fetchMarketNews(NEWS_FEED_ENDPOINT, { enabled, atMs: lastFetch }).then(result => {
      if (token !== request) return;
      news = result;
      if (isOpen() && document.querySelector('.sf-phone-apps [aria-current="page"]')?.textContent === 'News') render();
    });
  }
  function planFill(id, side, units) {
    const current = quote(id);
    const fill = marketFill(current, side, units);
    return fill && { current, fill };
  }
  function trade(id, side, units, plan, { redraw = true, order } = {}) {
    const { current, fill } = plan;
    const key = order ? `market:limit:${order.id}` : `market:trade:${Object.keys(wallet.keys).length}`;
    const holding = lotId(id);
    const result = side === 'buy'
      ? buySfAsset(wallet, key, { id: holding, asset: id, quantity: units }, cents(fill.total))
      : sellSfAsset(wallet, key, holding, units, cents(fill.total));
    if (result.receipt) {
      if (asset(id).kind !== 'startup') saved.impacts = recordMarketImpact(saved.impacts, current, side, units);
      const { gain } = result.receipt;
      saved.fills = [{ asset: id, side, units, price: fill.price, gain }, ...saved.fills].slice(0, 30);
      saved.realized += gain ?? 0;
    }
    if (order) saved.orders = saved.orders.filter(item => item.id !== order.id);
    if (order && !result.receipt) persist();
    return finish(result, `${side === 'buy' ? 'Bought' : 'Sold'} ${units} at ${money(fill.price)} · ${money(fill.total)} total.`, { redraw });
  }
  function renderMarket() {
    const spec = asset(selected);
    const now = Date.now();
    const current = quote(selected, now);
    const ticker = el('select');
    ticker.setAttribute('aria-label', 'Simulated asset');
    for (const item of [...MARKET_ASSETS, ...Object.keys(saved.listings).map(asset).filter(Boolean)]) {
      const option = el('option', `${saved.watch.includes(item.id) ? '★ ' : ''}${item.name}`);
      option.value = item.id;
      ticker.append(option);
    }
    ticker.value = selected;
    ticker.addEventListener('change', () => { selected = ticker.value; render(); });
    const mark = el('p', '', 'sf-phone-money'), touch = el('p'), session = el('small');
    function showPrices(next) {
      mark.textContent = money(next.mid);
      touch.textContent = `Bid ${money(next.bid)} · Ask ${money(next.ask)} · Spread ${money(next.spread)} · Depth ${next.depth}`;
      session.textContent = `${next.halted ? 'Circuit breaker' : `${next.session} session`} · ${new Date().toISOString().slice(11, 16)} UTC · fictional quotes`;
    }
    showPrices(current);
    const marketBuy = button('Preview market buy', () => submit('buy', 'market'));
    const marketSell = button('Preview market sell', () => submit('sell', 'market'));
    function showSession(next) {
      marketBuy.disabled = marketSell.disabled = !next.tradable;
      showPrices(next);
    }
    showSession(current);
    const ranges = Object.keys({ '1D': 1, '1W': 7, '1M': 30 }).map(value => {
      const control = button(value, () => { range = value; render(); });
      control.setAttribute('aria-pressed', String(value === range));
      return control;
    });
    const graph = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    graph.setAttribute('viewBox', '0 0 300 83');
    graph.setAttribute('role', 'img');
    let chartTick;
    function showChart(at, currentQuote) {
      const tick = `${Math.floor(at / 60_000)}:${currentQuote.mid}:${news.generatedAt}`;
      if (tick === chartTick) return;
      chartTick = tick;
      const points = marketHistory(spec.kind === 'startup' ? 'clockmoth-works' : selected, at, range, settings());
      if (spec.kind === 'startup') for (const point of points) point.mid *= spec.basePrice / 12;
      updateChart(graph, points, range);
    }
    showChart(now, current);
    const units = el('input'), limit = el('input'), alert = el('input');
    for (const [control, label, step, min] of [[units, 'Units', '1', '1'], [limit, 'Limit price (FOG)', '.01', '.01'],
      [alert, 'Price alert (FOG)', '.01', '.01']]) {
      control.type = 'number'; control.step = step; control.min = min;
      control.setAttribute('aria-label', label);
      control.dataset.phoneField = `${selected}:market:${label}`;
    }
    units.value = '1'; units.max = String(MARKET_LIMITS.maxOrder);
    function submit(side, type) {
      const quantity = units.valueAsNumber;
      if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > MARKET_LIMITS.maxOrder) {
        status(`Enter 1 to ${MARKET_LIMITS.maxOrder} whole units.`);
        return;
      }
      if (type === 'market') {
        const plan = planFill(selected, side, quantity);
        if (!plan) { status('Market fills are unavailable in this session.'); return; }
        status('Review the fill before confirming.');
        preview.replaceChildren(el('p', `Estimated fill ${money(plan.fill.price)} · Slippage ${money(plan.fill.slippage)} per unit`),
          button(`Confirm ${side} · ${money(plan.fill.total)}`, () => {
            const latest = planFill(selected, side, quantity);
            if (!latest) { status('Market fills are unavailable in this session.'); return; }
            if (latest.fill.price !== plan.fill.price) { status('The quote changed. Preview the new fill.'); preview.replaceChildren(); return; }
            trade(selected, side, quantity, latest);
          }));
      } else {
        const price = limit.valueAsNumber;
        if (!Number.isFinite(price) || price <= 0 || price > 100_000) { status('Enter a positive limit price of up to 100,000 FOG.'); return; }
        if (saved.orders.length >= 30) { status('Cancel an open order before adding another.'); return; }
        const next = Number.isSafeInteger(saved.seq) && saved.seq >= 0 ? saved.seq + 1 : 1;
        saved.seq = next;
        saved.orders.push({ id: next, asset: selected, side, units: quantity, limit: price });
        persist(); status('Limit order queued. Funds or holdings are checked at fill.'); render();
      }
    }
    const preview = el('div');
    const positions = Object.entries(wallet.holdings).filter(([id, lot]) => id === lotId(lot.asset) && asset(lot.asset))
      .map(([, lot]) => ({ lot, node: el('p') }));
    function showPositions(at) {
      for (const { lot, node } of positions) {
        const name = asset(lot.asset).name;
        const value = cents(quote(lot.asset, at).mid) * lot.quantity;
        const text = `${name} · ${lot.quantity} units · basis ${fog(lot.cost)} · unrealized ${fog(value - lot.cost)}`;
        if (node.textContent !== text) node.textContent = text;
      }
    }
    showPositions(now);
    setRefresh(() => {
      const at = Date.now();
      const updated = quote(selected, at);
      showSession(updated);
      showChart(at, updated);
      showPositions(at);
    });
    return [
      card('Breakwater Exchange', ticker, mark, touch, session, graph, actions(...ranges),
        actions(button(saved.watch.includes(selected) ? 'Unwatch' : 'Watch', () => {
          saved.watch = saved.watch.includes(selected) ? saved.watch.filter(id => id !== selected) : [...saved.watch, selected];
          persist(); render();
        }), button('Why did this move?', () => { newsFor = selected; go('News'); }))),
      card('Watchlist', ...saved.watch.filter(asset).map(id => button(asset(id).name, () => { selected = id; render(); }))),
      card('Order ticket', el('p', 'Cash and owned shares only. No margin, leverage or short selling.'), units,
        actions(marketBuy, marketSell), preview,
        limit, actions(button('Queue limit buy', () => submit('buy', 'limit')), button('Queue limit sell', () => submit('sell', 'limit')))),
      card('Price alert', alert, button('Alert on crossing', () => {
        const value = alert.valueAsNumber;
        if (!Number.isFinite(value) || value <= 0 || value > 100_000) { status('Enter a positive alert price of up to 100,000 FOG.'); return; }
        saved.alerts[selected] = { value, above: value >= quote(selected).mid };
        persist(); status(`Alert armed for ${spec.name} at ${money(value)}.`);
      })),
      card('Portfolio', el('p', `Total realized P&L: ${fog(saved.realized)}`),
        ...(positions.length ? positions.map(position => position.node) : [el('p', 'No positions yet.')])),
      card('Open limit orders', ...saved.orders.map(order => actions(
        el('span', `${order.side} ${order.units} ${asset(order.asset)?.name ?? order.asset} @ ${money(order.limit)}`),
        button('Cancel', () => { saved.orders = saved.orders.filter(item => item.id !== order.id); persist(); render(); })))),
      card('Recent fills', ...saved.fills.map(item =>
        el('p', `${item.side} ${item.units} ${asset(item.asset)?.name ?? item.asset} @ ${money(item.price)}${item.gain === undefined ? '' : ` · realized ${fog(item.gain)}`}`)))
    ];
  }
  function sourceLink(url, text) {
    const anchor = el('a', text);
    anchor.href = url; anchor.target = '_blank'; anchor.rel = 'noopener noreferrer';
    return anchor;
  }
  function renderNews() {
    const choice = el('input'); choice.type = 'checkbox'; choice.checked = saved.realNews !== false;
    const setting = el('label', 'Allow real-world news'); setting.prepend(choice);
    choice.addEventListener('change', () => {
      saved.realNews = choice.checked;
      updateNews(); persist(); render();
    });
    const desk = card('Breakwater Wire', setting, el('p', news.kind === 'real' ? 'Real-world headlines · simulated effects only.'
      : 'In-game news · fictional stories, simulated effects only.'));
    if (news.attribution) desk.append(sourceLink(news.attribution.url, 'Data: GDELT Project'));
    const list = [desk];
    if (newsFor) {
      const market = quote(newsFor);
      list.push(card(`Why ${asset(newsFor)?.name ?? 'this asset'} moved`,
        ...((market?.reasons?.length ? market.reasons.map(reason => el('p', reason.text)) :
          [el('p', 'No headline moved this quote. Normal volatility, order flow and mean reversion still apply.')]))));
    }
    for (const event of news.events.slice(0, 12)) {
      const impact = marketNewsEffects(event);
      const affected = impact.slice(0, 5).map(effect => effect.assetId);
      list.push(card(event.title, el('small', `${news.kind === 'real' ? 'Real-world' : 'In-game'} · ${event.category} · ${Math.round(event.severity * 100)}% severity`),
        el('p', event.summary),
        ...(affected.length ? [el('p', `Affected: ${affected.map(id => asset(id)?.name ?? id).join(', ')}`)] : []),
        ...(event.sourceUrl ? [sourceLink(event.sourceUrl, 'Read source')] : [])));
    }
    return list;
  }
  return {
    apps: { Market: renderMarket, News: renderNews },
    addListing(id, name, basePrice) { saved.listings[id] = { name, basePrice }; },
    indices() {
      const now = Date.now();
      const oil = quote('crude-oil', now).mid / 44;
      return { oil, gold: quote('gold', now).mid / 80,
        collectibles: quote('collectible-index', now).mid / 100,
        autos: 1 - (oil - 1) * .4 };
    },
    tick() {
      const now = Date.now();
      const story = getStory();
      const city = Array.isArray(saved.cityEvents) ? saved.cityEvents : [];
      const additions = [
        ...story.completed.map(id => ({ id: `quest-${id}`, category: 'quest', severity: .46, atMs: now })),
        ...Object.keys(saved.listings).map(id => ({ id: `startup-${id}`, category: 'startup', severity: .65, atMs: now }))
      ].filter(event => !city.some(previous => previous?.id === event.id));
      if (additions.length) { saved.cityEvents = [...city, ...additions].slice(-32); persist(); }
      if (now - lastFetch >= fetchInterval) updateNews();
      const slot = `${Math.floor(now / 60_000)}:${Math.floor(getStory().clock.hour * 2)}`;
      if (lastTick === slot) return;
      lastTick = slot;
      let filled = false;
      for (const order of saved.orders) {
        const plan = planFill(order.asset, order.side, order.units);
        if (plan && (order.side === 'buy' ? plan.fill.price <= order.limit : plan.fill.price >= order.limit)) {
          trade(order.asset, order.side, order.units, plan, { redraw: false, order });
          filled = true;
        }
        if (filled && isOpen() && document.querySelector('.sf-phone-apps [aria-current="page"]')?.textContent === 'Market') render();
      }
      for (const [id, alarm] of Object.entries(saved.alerts)) {
        const current = quote(id);
        if (!current || !alarm || !Number.isFinite(alarm.value)) continue;
        if (alarm.above ? current.mid < alarm.value : current.mid > alarm.value) continue;
        status(`${asset(id).name} reached your ${money(alarm.value)} alert.`);
        delete saved.alerts[id]; persist();
      }
    }
  };
}
