import {
  SF_ITEMS, SF_LIFESTYLE, SF_RENTALS, SF_SCAMS, SF_STARTUPS, SF_TRADERS, SF_VENUES,
  adjudicateSfSale, appraiseSfItem, createSfTrust, getSfDiligence, getSfVenueStock, isSfVenueOpen,
  haggleSfQuote, inspectSfItem, quoteSfCarCosts, quoteSfItem, quoteSfRent, resolveSfInvestment,
  resolveSfScam, shouldTargetSfScam, updateSfTrust
} from './sf-commerce.js';
import { actions, button, card, el, fog } from './sf-phone.js';
import { SF_FUNDS, buySfAsset, postSfWallet, sellSfAsset } from './sf-wallet.js';

const cents = credits => Math.round(credits * 100);
const pay = amount => [{ from: 'cash', to: 'sink', amount }];
const nextKey = (wallet, name) => `${name}:${Object.keys(wallet.keys).length}`;
const dictionary = value => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
const safeList = value => Array.isArray(value) ? value.filter(x => typeof x === 'string') : [];
const at = minute => `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
const lotSpec = (id, lot) => ({ id, itemId: lot.asset, venueId: lot.venue ?? id.split(':')[0] });

export function commerceApps({ wallet, data, day, getStory, persist, status, render, finish, go, jump, isViewing }, {
  spotFor, indices, addListing, drive, checkDrive
}) {
  let venueId = 'ferry';
  let shownSession;
  let offer;
  let swapId;
  const inspected = {};
  data.trust = createSfTrust(data.trust);
  for (const key of ['purchases', 'knownFakes', 'diligence', 'investments', 'lessons', 'lifestyle', 'carCosts']) {
    data[key] = dictionary(data[key]);
  }
  const lots = () => Object.entries(wallet.holdings).filter(([, lot]) => Object.hasOwn(SF_ITEMS, lot.asset));
  const fee = amount => Math.ceil(amount * SF_FUNDS.dealerFee);
  const buyFees = amount => fee(amount) + Math.ceil(amount * SF_FUNDS.salesTax);
  const options = () => ({
    day: day(),
    minute: Math.floor(getStory().clock.hour * 60),
    trust: data.trust.traders[SF_VENUES[venueId].traderId]?.trust ?? 0,
    reputation: data.trust.reputation,
    soldIds: Object.keys(data.purchases),
    indices: indices()
  });
  const remember = (trader, action) => { data.trust = updateSfTrust(data.trust, trader, action); };
  const quote = lot => quoteSfItem(lot, venueId, { ...options(), ageDays: day() - (data.purchases[lot.id]?.day ?? day()) });
  function priceOrError(listing, side) {
    const current = quote(listing);
    if (!current?.open) { status('The counter is closed. Check opening hours in Shops.'); return null; }
    if (side === 'buy' && !getSfVenueStock(venueId, options()).some(stock => stock.id === listing.id)) {
      status('That lot is no longer on the counter.'); render(); return null;
    }
    if (offer?.id === listing.id && offer.side === side) {
      const result = haggleSfQuote(current, offer);
      if (result?.accepted) return result.price;
    }
    return side === 'buy' ? current.ask : current.bid;
  }
  function priceChanged(price, shownPrice) {
    if (price === shownPrice) return false;
    status('The quote changed. Review the new total before confirming.');
    render();
    return true;
  }
  function buy(listing, shownPrice) {
    const price = priceOrError(listing, 'buy');
    if (price === null || priceChanged(price, shownPrice)) return;
    const amount = cents(price);
    const result = buySfAsset(wallet, `shop:buy:${listing.id}`, {
      id: listing.id, asset: listing.itemId, quantity: 1, venue: listing.venueId
    }, amount, buyFees(amount));
    if (result.receipt) {
      data.purchases[listing.id] = { day: day(), condition: listing.condition };
      remember(SF_VENUES[venueId].traderId, 'fair-trade');
      offer = undefined;
    }
    finish(result);
  }
  function ownedListing(id, lot) {
    return { ...lotSpec(id, lot), condition: data.purchases[id]?.condition };
  }
  function sell(listing, shownPrice, replacement) {
    const price = priceOrError(listing, 'sell');
    if (price === null || priceChanged(price, shownPrice)) return;
    const trader = SF_VENUES[venueId].traderId;
    const ruling = adjudicateSfSale(listing, { knownFake: data.knownFakes[listing.id] === true });
    if (!ruling.allowed) {
      if (ruling.confiscate) {
        const result = postSfWallet(wallet, nextKey(wallet, 'confiscation'), [], { remove: { id: listing.id, quantity: 1 } });
        if (result.receipt) { remember(trader, ruling.trustAction); checkDrive(); }
        finish(result, 'Known counterfeit confiscated. City reputation fell.');
      } else {
        status('The dealer doubts this item’s authenticity. Get an independent appraisal.');
      }
      return;
    }
    const amount = cents(price);
    let result;
    if (replacement) {
      const replacementPrice = priceOrError(replacement, 'buy');
      if (replacementPrice === null) return;
      const cost = cents(replacementPrice);
      result = postSfWallet(wallet, `shop:swap:${replacement.id}`, [
        { from: 'maker', to: 'cash', amount }, { from: 'cash', to: 'maker', amount: cost },
        ...pay(fee(amount) + buyFees(cost))
      ], { remove: { id: listing.id, quantity: 1 }, saleProceeds: amount - fee(amount),
        add: { id: replacement.id, asset: replacement.itemId, quantity: 1, venue: replacement.venueId, cost: cost + buyFees(cost) } });
      if (result.receipt) data.purchases[replacement.id] = { day: day(), condition: replacement.condition };
    } else {
      result = sellSfAsset(wallet, nextKey(wallet, 'shop:sell'), listing.id, 1, amount, fee(amount));
    }
    if (result.receipt) {
      remember(trader, 'fair-trade'); swapId = undefined; offer = undefined; checkDrive();
    }
    finish(result);
  }
  function haggle(listing, side, current) {
    const input = el('input');
    input.type = 'number'; input.min = '1'; input.step = '1';
    input.dataset.phoneField = `${listing.id}:${side}`;
    input.value = String(side === 'buy' ? Math.max(1, current.ask - Math.ceil(current.reference * .025)) : current.bid + 1);
    const label = el('label', 'Offer (whole FOG)');
    label.append(input);
    const box = el('details');
    box.append(el('summary', 'Haggle'), label, button('Make offer', () => {
      const round = offer?.id === listing.id && offer.side === side ? offer.round + 1 : 0;
      if (round > 2) { status('The dealer has made their final offer.'); return; }
      const proposed = { id: listing.id, side, offer: input.valueAsNumber, round };
      const result = haggleSfQuote(quote(listing), proposed);
      if (!result) { status('Give a whole FOG amount while the counter is open.'); return; }
      offer = proposed;
      status(result.accepted ? `Agreed: ${fog(cents(result.price))} before fees.` : `Counteroffer: ${fog(cents(result.price))} before fees.`);
      render();
    }));
    return box;
  }
  function appraisal(listing) {
    inspected[listing.id] ??= inspectSfItem(listing, { tool: 'magnifier' });
    if (inspected[listing.id].clues.some(item => item.warning) && !data.knownFakes[listing.id]) {
      data.knownFakes[listing.id] = true;
      persist();
    }
    render();
  }
  function lotCard(listing, owned, stock) {
    const spec = SF_ITEMS[listing.itemId];
    const current = quote(listing);
    const amount = current && cents(offer?.id === listing.id && offer.side === (owned ? 'sell' : 'buy') &&
      haggleSfQuote(current, offer)?.accepted ? haggleSfQuote(current, offer).price : owned ? current.bid : current.ask);
    const ui = [el('p', `${spec.brand} · ${listing.condition ?? spec.condition} · ${spec.rarity}`)];
    if (current) ui.push(el('small', `Bid ${fog(cents(current.bid))} · Ask ${fog(cents(current.ask))} · Dealer fee 2.5%${owned ? '' : ' · sales tax 6%'}`));
    const controls = [button('Inspect with magnifier', () => appraisal(listing))];
    if (owned) controls.push(button(wallet.holdings[listing.id].certified ? 'Read certificate' : 'Ask Moss to appraise', () => {
      const result = appraiseSfItem(listing, 'moss');
      if (!result.authentic) {
        data.knownFakes[listing.id] = true;
        appraisal(listing);
        persist(); status('Moss: this item is counterfeit. Do not resell it.'); return;
      }
      if (wallet.holdings[listing.id].certified) { status('Verified by Moss · paperwork and maker marks match.'); return; }
      finish(postSfWallet(wallet, `certificate:${listing.id}`, pay(300), { certify: listing.id }), 'Moss issued an authenticity certificate.');
    }));
    if (current?.open) {
      controls.push(button(owned ? `Sell for ${fog(amount - fee(amount))}` : `Buy for ${fog(amount + buyFees(amount))}`,
        () => owned ? sell(listing, amount / 100) : buy(listing, amount / 100)));
      if (owned && stock.length) controls.push(button('Select for swap', () => { swapId = listing.id; render(); }));
      if (!owned && swapId && wallet.holdings[swapId]) controls.push(button('Swap selected item', () => {
        const existing = ownedListing(swapId, wallet.holdings[swapId]);
        const sellAmount = priceOrError(existing, 'sell');
        const buyAmount = priceOrError(listing, 'buy');
        if (sellAmount === null || buyAmount === null) return;
        const net = cents(buyAmount - sellAmount) + fee(cents(sellAmount)) + buyFees(cents(buyAmount));
        status('Review the swap total before confirming.');
        controls.at(-1).replaceWith(button(`Confirm swap: ${net < 0 ? 'receive' : 'pay'} ${fog(Math.abs(net))}`, () => {
          const latestSell = priceOrError(existing, 'sell');
          const latestBuy = priceOrError(listing, 'buy');
          if (latestSell === null || latestBuy === null) return;
          if (latestSell !== sellAmount || latestBuy !== buyAmount) { status('Swap prices changed. Review a new quote.'); render(); return; }
          sell(existing, sellAmount, listing);
        }));
      }));
    }
    ui.push(actions(...controls));
    if (current?.open) ui.push(haggle(listing, owned ? 'sell' : 'buy', current));
    if (inspected[listing.id]) ui.push(el('p', inspected[listing.id].provenance),
      ...inspected[listing.id].clues.map(clue => el('p', `${clue.warning ? 'Warning' : 'Check'}: ${clue.text}`)));
    return card(spec.name, ...ui);
  }
  const session = () => `${day()}:${isSfVenueOpen(venueId, options().minute)}`;
  function renderShops() {
    shownSession = session();
    const shop = SF_VENUES[venueId];
    const dealer = SF_TRADERS[shop.traderId];
    const stock = getSfVenueStock(venueId, options());
    const choice = el('select');
    choice.setAttribute('aria-label', 'Trading venue');
    for (const [id, row] of Object.entries(SF_VENUES)) {
      const option = el('option', row.name); option.value = id; choice.append(option);
    }
    choice.value = venueId;
    choice.addEventListener('change', () => { venueId = choice.value; offer = undefined; swapId = undefined; render(); });
    return [card(shop.name, choice, el('p', `${shop.anchor} · ${at(shop.hours.open)}–${at(shop.hours.close)} · restock every ${shop.restockDays} day(s)`),
      el('p', `${dealer.name} · ${dealer.role}. ${dealer.temperament}`),
      el('small', `City reputation ${data.trust.reputation} · dealer trust ${options().trust} · local ${at(options().minute)}`),
      actions(button('See storefront in the city', () => jump(spotFor(venueId), () => go('Shops'))))),
    ...stock.map(listing => lotCard(listing, false, stock)),
    ...lots().map(([id, lot]) => ownedListing(id, lot)).filter(lot => quote(lot)).map(lot => lotCard(lot, true, stock))];
  }
  function renderMap() {
    return Object.entries(SF_VENUES).map(([id, shop]) => card(shop.name, el('p', shop.anchor),
      actions(button('Look at storefront', () => jump(spotFor(id), () => { venueId = id; go('Shops'); })),
        button('Open shop counter', () => { venueId = id; go('Shops'); }))));
  }
  function renderMessages() {
    const list = [card('City inbox', el('p', shouldTargetSfScam(data.trust, { day: day() })
      ? 'A high-pressure offer was flagged today. Inspect it before taking action.'
      : 'No new suspicious offers today. Previous reports are available below.'),
      el('small', getStory().tracked ? `Story lead: ${getStory().tracked}` : 'No tracked story lead.'),
      actions(button('See neighborhood deals', () => go('Shops'))))];
    for (const [id, scam] of Object.entries(SF_SCAMS)) {
      const details = el('details');
      details.append(el('summary', scam.title), el('p', scam.pitch));
      const checked = [];
      const result = el('p');
      for (const clue of scam.clues) {
        const control = button('Check warning sign', () => {
          checked.push(clue.id);
          control.replaceWith(el('p', clue.text));
        });
        details.append(control);
      }
      details.append(actions(...['leave', 'report'].map(action => button(action === 'report' ? 'Report safely' : 'Walk away', () => {
        const outcome = resolveSfScam(id, checked, action);
        result.textContent = `${outcome.safeExit}${outcome.lesson ? ` ${outcome.lesson}` : ''}`;
        if (outcome.trustAction && !data.lessons[id]) {
          data.lessons[id] = outcome.lesson; remember('velvet-host', outcome.trustAction); persist();
        }
      }))), result);
      if (data.lessons[id]) details.append(el('small', `Scrapbook: ${scam.lesson}`));
      list.push(card('Scam awareness', details));
    }
    for (const [id, startup] of Object.entries(SF_STARTUPS)) {
      const deal = data.investments[id];
      const checked = safeList(data.diligence[id]);
      const diligence = getSfDiligence(id, checked);
      list.push(card(startup.name, el('p', `${startup.founder}: ${startup.pitch}`),
        ...startup.diligence.map(({ id: step, evidence }) => checked.includes(step)
          ? el('p', evidence)
          : button({ office: 'Visit office', customers: 'Talk to customers', founder: 'Check founder story' }[step],
            () => {
              const recordEvidence = () => { data.diligence[id] = [...safeList(data.diligence[id]), step]; persist(); render(); };
              if (step === 'office') jump(spotFor(startup.venueId), recordEvidence, 'Inspect startup office');
              else recordEvidence();
            })),
        deal ? el('p', `Angel deal: ${deal.status} · resolution day ${deal.investedDay + startup.durationDays}.`)
          : diligence.complete ? button(`Invest ${fog(cents(startup.minStake))}`, () => {
            const result = postSfWallet(wallet, `angel:${id}`, [{ from: 'cash', to: 'maker', amount: cents(startup.minStake) }]);
            if (result.receipt) data.investments[id] = {
              stake: startup.minStake, investedDay: day(), status: 'pending',
              seed: String(crypto.getRandomValues(new Uint32Array(1))[0])
            };
            finish(result, 'Angel deal recorded. Returns are not guaranteed.');
          }) : el('small', 'Check all three diligence leads to unlock the deal.')));
    }
    return list;
  }
  function renderGarage() {
    const list = [card('Garage', el('p', 'Buy a car from Gullwake Motor Loft in Shops. Owned cars depreciate and need servicing.'))];
    for (const [id, lot] of lots().filter(([, owned]) => SF_ITEMS[owned.asset].car)) {
      const costs = quoteSfCarCosts(lot.asset, { ageDays: day() - (data.purchases[id]?.day ?? day()), slope: .2, secured: false });
      const service = cents(costs.upkeepPerWeek * indices().oil);
      list.push(card(SF_ITEMS[lot.asset].name, el('p', `Resale value ${Math.round(costs.valueMultiplier * 100)}% of new · fuel index ${indices().oil.toFixed(2)}×`),
        actions(button('Drive a city loop', async event => {
          const control = event.currentTarget;
          control.disabled = true;
          status('Loading your vehicle…');
          if (!await drive(id)) { status('Your vehicle could not be loaded here.'); control.disabled = false; }
        }), button(`Service · ${fog(service)}`, () => {
          const result = postSfWallet(wallet, `service:${day()}:${id}`, pay(service));
          if (result.receipt) data.carCosts[id] = day();
          finish(result, 'Vehicle serviced.');
        }), button('Park on a steep street', () => {
          finish(postSfWallet(wallet, `ticket:${day()}:${id}`, pay(cents(costs.parkingFine))), 'Parking ticket paid. Turn wheels into the curb next time.');
        }))));
    }
    for (const [id, rental] of Object.entries(SF_RENTALS)) {
      const rentalQuote = quoteSfRent(id, 1);
      list.push(card(rental.name, el('p', `${rental.district} · ${rental.cosmeticSlots} décor slots · ${fog(cents(rental.dailyRent))} per day`),
        ...(data.rental?.id === id && data.rental.until > day() ? [el('p', `Active lease · checkout on day ${data.rental.until + 1}.`)] : []),
        button(`Rent for a day · ${fog(cents(rentalQuote.due))} incl. deposit`, () => {
          if (data.rental) {
            status(data.rental.until > day() ? 'Your current lease has not expired.' : 'Wait for your previous deposit to clear.');
            return;
          }
          const result = postSfWallet(wallet, `rent:${day()}:${id}`, [
            ...pay(cents(rentalQuote.rent)), { from: 'cash', to: 'maker', amount: cents(rentalQuote.deposit) }
          ]);
          if (result.receipt) data.rental = { id, until: day() + 1, deposit: rentalQuote.deposit };
          finish(result, 'Lease active for one city day; deposit is returned at checkout.');
        })));
    }
    const decor = safeList(data.decor);
    list.push(card('Lifestyle', ...Object.entries(SF_LIFESTYLE).map(([id, item]) => data.lifestyle[id]
      ? actions(el('span', `${item.name} · ${data.outfit === id ? 'equipped' : decor.includes(id) ? 'placed' : 'owned'}`),
        button(item.type === 'outfit' ? (data.outfit === id ? 'Remove outfit' : 'Equip outfit') :
          (decor.includes(id) ? 'Pack away' : 'Place in home'), () => {
          if (item.type === 'outfit') data.outfit = data.outfit === id ? null : id;
          else if (decor.includes(id)) data.decor = decor.filter(other => other !== id);
          else {
            const rental = data.rental?.until > day() && Object.hasOwn(SF_RENTALS, data.rental.id) && SF_RENTALS[data.rental.id];
            if (!rental || decor.length >= rental.cosmeticSlots) { status('Rent a home with an open décor slot first.'); return; }
            data.decor = [...decor, id];
          }
          persist(); render();
        }))
      : button(`${item.name} · ${fog(cents(item.price))}`, () => {
        const result = postSfWallet(wallet, `lifestyle:${id}`, pay(cents(item.price)));
        if (result.receipt) data.lifestyle[id] = true;
        finish(result, `${item.name} added to your collection.`);
      }))));
    return list;
  }
  return { apps: { Messages: renderMessages, Map: renderMap, Shops: renderShops, Garage: renderGarage },
    tick() {
      let redraw = isViewing('Shops') && shownSession !== session();
      if (data.rental?.until <= day() && Object.hasOwn(SF_RENTALS, data.rental.id)) {
        const { id, until } = data.rental;
        const refund = cents(SF_RENTALS[id].deposit);
        const result = postSfWallet(wallet, `checkout:${until}:${id}`, [{ from: 'maker', to: 'cash', amount: refund }]);
        if (result.ok) {
          delete data.rental; data.decor = [];
          if (result.duplicate) persist();
          redraw ||= isViewing('Wallet', 'Garage');
        }
        finish(result, 'Rental deposit returned.', { redraw: false });
      }
      for (const [id, deal] of Object.entries(data.investments)) {
        if (deal?.status !== 'pending') continue;
        const result = resolveSfInvestment(id, { ...deal, seed: deal.seed ?? `legacy:${deal.investedDay}`, day: day() });
        if (!result || result.status === 'pending') continue;
        const amount = cents(result.payout);
        const receipt = postSfWallet(wallet, `angel:end:${id}`, amount ? [{ from: 'maker', to: 'cash', amount }] : [],
          result.listing ? { add: { id, asset: id, quantity: 10, cost: cents(deal.stake) } } : {});
        if (receipt.ok) {
          deal.status = result.status;
          if (result.listing) addListing(id, result.listing.name, deal.stake / 10);
          if (receipt.duplicate) persist();
          redraw ||= isViewing('Wallet', 'Messages') || (result.listing && isViewing('Market'));
        }
        finish(receipt, `${SF_STARTUPS[id].name}: ${result.status}.`, { redraw: false });
      }
      if (redraw) render();
    }
  };
}
