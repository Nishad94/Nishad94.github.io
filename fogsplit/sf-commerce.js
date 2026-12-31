import { SF_LOCALS, getSfLocalStop } from './sf-story.js';

function freeze(value) {
  for (const child of Object.values(value)) if (child && typeof child === 'object') freeze(child);
  return Object.freeze(value);
}

const find = (table, id) => Object.hasOwn(table, id) ? table[id] : null;
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const bounded = (n, min, max, fallback = min) => Number.isFinite(n) ? clamp(n, min, max) : fallback;
const whole = (n, max = 1_000_000) => Math.floor(bounded(n, 0, max));
const unit = (...parts) => {
  const key = JSON.stringify(parts);
  let hash = 2166136261;
  for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 16777619);
  hash = Math.imul(hash ^ (hash >>> 16), 0x7feb352d);
  hash = Math.imul(hash ^ (hash >>> 15), 0x846ca68b);
  return ((hash ^ (hash >>> 16)) >>> 0) / 4294967296;
};

const item = (brand, name, category, index, base, condition, rarity, provenance, checks) =>
  ({ brand, name, category, index, base, condition, rarity, provenance, checks });

export const SF_ITEMS = freeze({
  'harbor-coin': item('Ternspan Mint', 'Harbor Mark Coin', 'gold-coin', 'gold', 480, 'excellent', 'uncommon',
    'Clearance lot from a fictional bay-side commemorative series.', ['Mint weight disagrees with the catalogue.', 'The rim lacks the run’s matching edge mark.']),
  'fogline-bar': item('Ternspan Mint', 'Fogline Bar', 'gold-bar', 'gold', 1150, 'mint', 'common',
    'Reportedly sealed by the mint; the lot reference can be checked.', ['The recorded dimensions and weight don’t agree.', 'The assay reference does not match the bar.']),
  'tide-watch': item('Fathom Dialworks', 'Tideglass Automatic', 'watch', 'collectibles', 680, 'good', 'rare',
    'A service docket traces it to a retired window display.', ['The movement stamp is missing under magnification.', 'The serial differs from the service docket.']),
  'gull-pin': item('Brinebird Press', 'Pier Gull Enamel Pin', 'souvenir', 'collectibles', 24, 'good', 'common',
    'Originally sold by a fictional pier pop-up.', ['The edition mark is absent.', 'The maker’s proof uses a different enamel pattern.']),
  'lantern-figure': item('Inkfern Foundry', 'Lantern Hare No. 8', 'collectible', 'collectibles', 190, 'excellent', 'rare',
    'A boxed casting from the workshop’s first numbered edition.', ['Its number appears twice in the edition register.', 'The inset maker mark differs from the workshop proof.']),
  'plume-compact': {
    ...item('Gullwake Motorworks', 'Plume Compact', 'car', 'autos', 5100, 'good', 'common',
      'One-title city commuter with a service folder.', ['The title and chassis identifiers disagree.', 'The documented trim does not match the vehicle.']),
    car: { driveClass: 'compact', upkeepPerWeek: 37, parkingFine: 42, depreciationPerDay: 0.003 }
  },
  'updraft-coupe': {
    ...item('Gullwake Motorworks', 'Updraft Coupé', 'car', 'autos', 9700, 'excellent', 'rare',
      'Garage-kept demonstrator with a signed handover record.', ['The title and chassis identifiers disagree.', 'The handover record lists a different build number.']),
    car: { driveClass: 'coupe', upkeepPerWeek: 62, parkingFine: 42, depreciationPerDay: 0.004 }
  },
  'ridge-print': item('Mothwake Atelier', 'Wind Above the Bay', 'art', 'collectibles', 345, 'excellent', 'uncommon',
    'Numbered print purportedly from a fictional hilltop exhibition.', ['The impression lacks the atelier’s blind mark.', 'The edition number is absent from the exhibition record.'])
});

const venue = (name, anchor, lat, lon, traderId, specialties, [open, close], restockDays, demand, spread, reputation) =>
  ({ name, anchor, lat, lon, traderId, specialties, hours: { open, close }, restockDays, demand, spread, reputation });

// Hours are minutes after local game midnight; spreads are per side.
export const SF_VENUES = freeze({
  'union-square': venue('Pendulum & Tern', 'Union Square', 37.78799, -122.40744, 'sable', ['gold-coin', 'gold-bar', 'watch'], [600, 1140], 3, 1.05, 0.15, 74),
  mission: venue('Second Stitch Pawn', '24th and Mission', 37.75230, -122.41813, 'reed', ['watch', 'souvenir', 'collectible', 'art'], [540, 1200], 2, 0.96, 0.21, 54),
  japantown: venue('Paper Lantern Exchange', 'Japantown Peace Plaza', 37.78514, -122.42979, 'iris', ['collectible', 'art', 'souvenir'], [660, 1200], 3, 1.03, 0.15, 78),
  wharf: venue('Gull Post', 'Fisherman’s Wharf at Taylor and Jefferson', 37.80802, -122.41533, 'dock', ['souvenir', 'collectible'], [540, 1140], 1, 1.04, 0.19, 68),
  'van-ness': venue('Gullwake Motor Loft', 'Van Ness and Geary', 37.78565, -122.42115, 'marl', ['car'], [540, 1080], 4, 1.03, 0.16, 66),
  ferry: venue('Slipway Stalls', 'Ferry Building', 37.79549, -122.39372, 'lark', ['gold-coin', 'souvenir', 'art'], [480, 1020], 1, 1, 0.14, 81),
  ridge: venue('Ridge Handovers', 'Public sidewalk near Broadway and Lyon', 37.79216, -122.44654, 'vale', ['art', 'watch', 'car', 'gold-bar'], [660, 960], 7, 1.06, 0.18, 82)
});

const trader = (name, role, venueId, temperament, inventory = []) =>
  ({ name, role, venueId, temperament, inventory });

export const SF_TRADERS = freeze({
  lark: trader(SF_LOCALS.lark.name, 'entrepreneur', 'ferry', 'Practical; prefers a quick, fair exchange.'),
  vale: trader(SF_LOCALS.vale.name, 'collector', 'ridge', 'Checks records before naming a price.'),
  moss: trader(SF_LOCALS.moss.name, 'appraiser', null, 'Patient with careful observers.'),
  pip: trader(SF_LOCALS.pip.name, 'collector', null, 'Trades stories and little harbour keepsakes.', ['gull-pin']),
  sable: trader('Sable', 'appraiser', 'union-square', 'Meticulous; prefers documented offers.'),
  reed: trader('Reed', 'dealer', 'mission', 'Flexible, but remembers unfair offers.'),
  iris: trader('Iris', 'collector', 'japantown', 'Prices numbered editions carefully.'),
  dock: trader('Dock', 'dealer', 'wharf', 'Friendly; less flexible when busy.'),
  marl: trader('Marl', 'dealer', 'van-ness', 'Direct about maintenance and ownership.'),
  'paper-contact': trader('Paper Contact', 'fence', null, 'A fictional message-only contact; declines independent inspection.'),
  'velvet-host': trader('Velvet Host', 'scammer', null, 'A fictional message-only contact; pressures people to decide quickly.')
});

const CONDITION = freeze({ worn: 0.72, good: 0.89, excellent: 1, mint: 1.12 });
const RARITY = freeze({ common: 1, uncommon: 1.15, rare: 1.45 });

export function isSfVenueOpen(venueId, minute) {
  const hours = find(SF_VENUES, venueId)?.hours;
  return Boolean(hours && Number.isFinite(minute) && minute >= hours.open && minute < hours.close);
}

const hasRareAccess = (reputation, trust) => reputation >= 12 && trust >= 8;

export function getSfVenueStock(venueId, { seed = 'sf', day = 0, reputation = 0, trust = 0, soldIds = [] } = {}) {
  const shop = find(SF_VENUES, venueId);
  if (!shop) return [];
  const cycle = Math.floor(whole(day) / shop.restockDays);
  const sold = new Set(soldIds);
  return Object.entries(SF_ITEMS)
    .filter(([, spec]) => shop.specialties.includes(spec.category))
    .flatMap(([itemId, spec]) => {
      const gated = spec.rarity === 'rare' && venueId === 'ridge';
      if (gated && !hasRareAccess(reputation, trust)) return [];
      const lot = Math.floor(unit(seed, venueId, cycle, itemId, 'lot') * 4294967296).toString(36);
      const id = `${venueId}:${cycle}:${itemId}:${lot}`;
      if (sold.has(id)) return [];
      const condition = unit(id, 'wear') < 0.22 && spec.condition !== 'mint'
        ? (spec.condition === 'excellent' ? 'good' : 'worn') : spec.condition;
      return [{ id, itemId, venueId, condition, rarity: spec.rarity, provenance: spec.provenance }];
    });
}

export const SF_COMMERCE_EVENTS = freeze({
  'mint-delay': { gold: 0.035 },
  'edition-fair': { collectibles: 0.045 },
  'rainy-week': { collectibles: -0.025, autos: -0.02 },
  'fuel-squeeze': { autos: -0.045 }
});

export function getSfAssetIndex(index, { seed = 'sf', day = 0, events = [] } = {}) {
  const d = whole(day);
  if (!['gold', 'collectibles', 'autos'].includes(index)) return null;
  const week = Math.floor(d / 7);
  const driftAt = n => (unit(seed, index, 'week', n) - 0.5) * 0.08;
  const drift = driftAt(week) + (driftAt(week + 1) - driftAt(week)) * (d % 7) / 7;
  let shock = 0;
  for (const id of new Set(events)) shock += find(SF_COMMERCE_EVENTS, id)?.[index] ?? 0;
  return 1 + drift + clamp(shock, -0.12, 0.12);
}

export function quoteSfItem(itemOrListing, venueId, options = {}) {
  const { seed = 'sf', day = 0, minute = 720, trust = 0, reputation = 0, indices = {}, ageDays = 0 } = options;
  const listing = typeof itemOrListing === 'string' ? { itemId: itemOrListing } : itemOrListing;
  const spec = find(SF_ITEMS, listing?.itemId);
  const shop = find(SF_VENUES, venueId);
  if (!spec || !shop || !shop.specialties.includes(spec.category)) return null;
  const condition = find(CONDITION, listing.condition) ?? CONDITION[spec.condition];
  const rarity = RARITY[spec.rarity];
  const index = bounded(indices[spec.index], 0.25, 4, getSfAssetIndex(spec.index, options));
  const depreciation = spec.car ? quoteSfCarCosts(listing.itemId, { ageDays }).valueMultiplier : 1;
  const reference = spec.base * index * condition * rarity * depreciation;
  const mood = unit(seed, venueId, whole(day), Math.floor(bounded(minute, 0, 1439) / 180), 'mood');
  const trustDiscount = bounded(trust, -20, 20, 0) * 0.0015 + bounded(reputation, -30, 30, 0) * 0.0005;
  const spread = shop.spread + (0.5 - mood) * 0.06 - trustDiscount;
  const local = reference * shop.demand;
  // Keep both sides outside a shared reference band even across venues and haggles.
  const minAsk = Math.ceil(reference * 1.04);
  const maxBid = Math.floor(reference * 0.96);
  const ask = Math.max(minAsk, Math.ceil(local * (1 + spread)));
  const bid = Math.max(0, Math.min(maxBid, Math.floor(local * (1 - spread))));
  return { itemId: listing.itemId, venueId, reference, ask, bid, minAsk, maxBid, mood, spread,
    open: isSfVenueOpen(venueId, minute), factors: { index, condition, rarity, depreciation, demand: shop.demand, trustDiscount } };
}

// Side names are from the player's perspective; no market or wallet state is mutated.
export function haggleSfQuote(quote, { side, offer, round = 0 } = {}) {
  if (!quote?.open || !['buy', 'sell'].includes(side) || !Number.isSafeInteger(offer) || offer < 1
      || !Number.isInteger(round) || round < 0 || round > 2) return null;
  const buy = side === 'buy';
  const current = buy ? quote.ask : quote.bid;
  const concession = Math.floor(quote.reference * (0.018 + quote.mood * 0.012) * (round + 1));
  const limit = buy ? Math.max(quote.minAsk, current - concession) : Math.min(quote.maxBid, current + concession);
  const accepted = buy ? offer >= limit : offer <= limit;
  return { accepted, price: accepted ? (buy ? Math.min(offer, current) : Math.max(offer, current)) : limit };
}

// Public lots carry no authenticity flag; inspection and appraisal are separate actions.
function isCounterfeit(listing) {
  const dealer = find(SF_VENUES, listing.venueId);
  return Boolean(typeof listing.id === 'string' && dealer &&
    unit(listing.id, 'authenticity') < (100 - dealer.reputation) / 360);
}

export function inspectSfItem(listing, { tool = 'visual' } = {}) {
  const spec = find(SF_ITEMS, listing?.itemId);
  if (!spec || !['visual', 'magnifier'].includes(tool)) return null;
  const clues = isCounterfeit(listing)
    ? [{ id: 'paperwork', text: spec.checks[1], warning: true }, { id: 'detail', text: spec.checks[0], warning: true }]
    : [{ id: 'paperwork', text: 'The paperwork matches the recorded lot.', warning: false },
       { id: 'detail', text: 'The maker details agree with the reference.', warning: false }];
  return { provenance: listing.provenance ?? spec.provenance, clues: tool === 'magnifier' ? clues : clues.slice(0, 1) };
}

export function appraiseSfItem(listing, appraiserId) {
  if (find(SF_TRADERS, appraiserId)?.role !== 'appraiser' || !find(SF_ITEMS, listing?.itemId) || !listing.id) return null;
  const authentic = !isCounterfeit(listing);
  return { authentic, certificate: authentic ? { listingId: listing.id, itemId: listing.itemId, appraiserId } : null,
    ...inspectSfItem(listing, { tool: 'magnifier' }) };
}

export function adjudicateSfSale(listing, { knownFake = false } = {}) {
  if (!find(SF_ITEMS, listing?.itemId)) return null;
  if (!isCounterfeit(listing)) return { allowed: true, confiscate: false, trustAction: 'fair-trade' };
  return { allowed: false, confiscate: knownFake, trustAction: knownFake ? 'known-fake' : null };
}

export function createSfTrust(raw) {
  const traders = {};
  for (const id of Object.keys(SF_TRADERS)) {
    const memory = raw?.traders?.[id];
    if (!memory) continue;
    traders[id] = { trust: Math.trunc(bounded(memory.trust, -20, 20, 0)), fair: whole(memory.fair), unfair: whole(memory.unfair) };
  }
  return { reputation: Math.trunc(bounded(raw?.reputation, -30, 30, 0)), traders };
}

const TRUST_ACTIONS = freeze({ 'fair-trade': [2, 1], 'unfair-trade': [-3, -1], 'known-fake': [-8, -5], 'spot-scam': [1, 2] });

export function updateSfTrust(state, traderId, action) {
  const delta = find(TRUST_ACTIONS, action);
  if (!find(SF_TRADERS, traderId) || !delta) return null;
  const next = createSfTrust(state);
  const record = next.traders[traderId] ?? { trust: 0, fair: 0, unfair: 0 };
  next.reputation = clamp(next.reputation + delta[1], -30, 30);
  next.traders[traderId] = { trust: clamp(record.trust + delta[0], -20, 20),
    fair: whole(record.fair + (action === 'fair-trade' ? 1 : 0)),
    unfair: whole(record.unfair + (delta[0] < 0 ? 1 : 0)) };
  return next;
}

export function canAccessSfRareDeal(state, traderId) {
  const { reputation, traders } = createSfTrust(state);
  return Boolean(find(SF_TRADERS, traderId) && hasRareAccess(reputation, traders[traderId]?.trust ?? 0));
}

export function getSfTraderContext(traderId, clock, trustState, pricing = {}) {
  const spec = find(SF_TRADERS, traderId);
  if (!spec) return null;
  const { reputation, traders } = createSfTrust(trustState);
  const shop = find(SF_VENUES, spec.venueId);
  const stop = find(SF_LOCALS, traderId) && getSfLocalStop(traderId, { index: whole(clock?.index, 2) });
  const memory = traders[traderId] ?? { trust: 0, fair: 0, unfair: 0 };
  const options = { day: clock?.day, minute: clock?.minute, ...pricing, reputation, trust: memory.trust };
  const inventory = shop ? getSfVenueStock(spec.venueId, options) : spec.inventory;
  return { id: traderId, ...spec, memory, reputation, rareAccess: canAccessSfRareDeal(trustState, traderId),
    routine: stop ? { ...stop } : shop ? { place: shop.anchor, hours: shop.hours } : { place: 'Messages' },
    inventory, prices: shop ? Object.fromEntries(inventory.map(lot => [lot.id, quoteSfItem(lot, spec.venueId, options)])) : {} };
}

export function shouldTargetSfScam(state, { seed = 'sf', day = 0, channel = 'messages' } = {}) {
  const { reputation } = createSfTrust(state);
  return unit(seed, whole(day), channel, 'scam') < clamp(0.3 - reputation * 0.007, 0.08, 0.52);
}

const scam = (title, pitch, a, b, safeExit, lesson) =>
  ({ title, pitch, clues: [{ id: 'first', text: a }, { id: 'second', text: b }], safeExit, lesson });

export const SF_SCAMS = freeze({
  'counterfeit-watch': scam('The Tideglass Special', 'A pop-up seller offers a “retired display” watch, today only.',
    'The serial differs from the service docket.', 'An independent inspection is refused.',
    'Keep your credits and ask a neutral appraiser.', 'A good story is not provenance; verify independently.'),
  'cheap-gold': scam('The Last Tray', 'A message offers sealed gold for less than the normal simulated price.',
    'The lot reference cannot be checked.', 'The seller won’t allow an independent assay.',
    'Decline and compare with an established venue.', 'A large discount is a reason to ask questions, not to hurry.'),
  'parking-text': scam('Curb Notice', 'An unsolicited text says a parking fine will double immediately.',
    'The notice gives no matching parking event.', 'The message demands payment through its own button.',
    'Close the message; check the in-game parking record directly.', 'Verify notices independently; don’t follow payment links from strangers.'),
  'street-game': scam('Three Lanterns', 'A street performer insists the crowd can easily spot a winning lantern.',
    'Only members of the same group seem to win.', 'The rules change when someone asks to observe a round.',
    'Walk away without putting down credits.', 'A crowd and apparent winners aren’t evidence of a fair game.'),
  'pump-tip': scam('The Skyfloat Tip', 'A group message promises tomorrow’s gains in the fictional Skyfloat company.',
    'The sender already holds the stock.', 'The pitch cites urgency instead of verifiable news.',
    'Ignore the tip and inspect the in-game company record separately.', 'Someone promoting a holding can benefit even when followers lose.'),
  'investment-seminar': scam('The Velvet Ladder', 'A free seminar becomes a pitch for a guaranteed fictional return.',
    'No risks or audited results are available.', 'A seat supposedly requires a deposit before questions.',
    'Leave without paying or giving any information.', 'A guarantee and a deadline are no substitute for due diligence.')
});

export function resolveSfScam(id, checkedIds = [], action = 'leave') {
  const encounter = find(SF_SCAMS, id);
  if (!encounter || !['leave', 'report'].includes(action)) return null;
  const found = new Set(checkedIds);
  const spotted = encounter.clues.every(clue => found.has(clue.id));
  return { safe: true, spotted, lesson: spotted ? encounter.lesson : null, safeExit: encounter.safeExit,
    trustAction: spotted && action === 'report' ? 'spot-scam' : null };
}

const startup = (name, founder, pitch, venueId, minStake, maxStake, durationDays, weights, notes) =>
  ({ name, founder, pitch, venueId, minStake, maxStake, durationDays, weights,
    diligence: ['office', 'customers', 'founder'].map((id, i) => ({ id, evidence: notes[i] })) });

export const SF_STARTUPS = freeze({
  'tide-spool': startup('Tidespool Relay', 'Juniper', 'Reusable cold-storage cases for bay deliveries.', 'ferry',
    300, 2400, 21, [0.26, 0.54], ['The pilot has a working return rack.', 'Two stalls confirm they use the cases weekly.',
      'The founder’s prior logistics job is corroborated.']),
  'moth-courier': startup('Mothpath Dispatch', 'Ash', 'A route planner for repair shops that share couriers.', 'mission',
    160, 1000, 14, [0.49, 0.39], ['The route demo works but depends on a single depot.',
      'Two trials lapsed at the end of the free period.', 'The founder’s prototype predates the claimed customer contract.']),
  'wind-array': startup('Windstitch Signals', 'Sorrel', 'Tiny roof sensors for tracking gusts along delivery corridors.', 'ridge',
    520, 3000, 28, [0.35, 0.30], ['One sensor has a readable season of measurements.',
      'A pilot customer paid to extend their installation.', 'The founder can document the pilot, but renewal isn’t signed.'])
});

export function getSfDiligence(startupId, checkedIds = []) {
  const spec = find(SF_STARTUPS, startupId);
  if (!spec) return null;
  const checked = new Set(checkedIds);
  const evidence = spec.diligence.filter(step => checked.has(step.id));
  return { evidence, complete: evidence.length === spec.diligence.length };
}

export function resolveSfInvestment(id, { seed = 'sf', investedDay, day, stake } = {}) {
  const spec = find(SF_STARTUPS, id);
  if (!spec || !Number.isSafeInteger(stake) || stake < spec.minStake || stake > spec.maxStake
      || !Number.isSafeInteger(investedDay) || investedDay < 0 || investedDay > 1_000_000
      || !Number.isSafeInteger(day) || day < investedDay) return null;
  const maturityDay = investedDay + spec.durationDays;
  if (day < maturityDay) return { status: 'pending', maturityDay, payout: 0 };
  const roll = unit(seed, id, 'startup');
  const [failure, acquisition] = spec.weights;
  const status = roll < failure ? 'failure' : roll < failure + acquisition ? 'acquisition' : 'listing';
  return { status, maturityDay, payout: status === 'acquisition' ? Math.floor(stake * 1.45) : 0,
    listing: status === 'listing' ? { id, name: spec.name, units: stake } : null };
}

export const SF_RENTALS = freeze({
  'mission-flat': { name: 'Candlecourt Flat', district: 'Mission', dailyRent: 31, deposit: 70, cosmeticSlots: 2 },
  'van-ness-loft': { name: 'Alderwheel Loft', district: 'Van Ness', dailyRent: 72, deposit: 160, cosmeticSlots: 4 },
  'ridge-home': { name: 'Windward Hall', district: 'Pacific Heights', dailyRent: 245, deposit: 520, cosmeticSlots: 7 }
});

export const SF_LIFESTYLE = freeze({
  'lamp-glass': { name: 'Tideglass Lamp', type: 'decor', price: 48 },
  'map-screen': { name: 'Bayspan Folding Screen', type: 'decor', price: 160 },
  'quay-coat': { name: 'Brinebird Quay Coat', type: 'outfit', price: 85 },
  'ridge-jacket': { name: 'Mothwake Ridge Jacket', type: 'outfit', price: 220 }
});

export function quoteSfRent(rentalId, days) {
  const rental = find(SF_RENTALS, rentalId);
  if (!rental || !Number.isSafeInteger(days) || days < 1 || days > 365) return null;
  const rent = rental.dailyRent * days;
  return { days, rent, deposit: rental.deposit, due: rent + rental.deposit };
}

export function quoteSfCarCosts(itemId, { ageDays = 0, slope = 0, secured = true } = {}) {
  const car = find(SF_ITEMS, itemId)?.car;
  if (!car) return null;
  const days = whole(ageDays);
  return { driveClass: car.driveClass, valueMultiplier: Math.max(0.38, (1 - car.depreciationPerDay) ** days),
    upkeepPerWeek: car.upkeepPerWeek, upkeepDue: Math.floor(days / 7) * car.upkeepPerWeek,
    parkingFine: !secured && Number.isFinite(slope) && Math.abs(slope) >= 0.12 ? car.parkingFine : 0 };
}
