import { SUBWAY_FARE_TOKENS } from './economy.js';

export const SF_WALLET_KEY = 'fogsplit-sf-wallet';
export const SF_FUNDS = Object.freeze({
  opening: 60000,
  quest: 6500,
  courier: 3400,
  dispatch: 2100,
  rent: 1800,
  muni: SUBWAY_FARE_TOKENS * 100,
  repairs: 1400,
  tickets: 2300,
  gameRewardPerSource: 4000,
  dealerFee: 0.025,
  salesTax: 0.06
});

const LIQUIDITY = 25_000_000;
const STARTING_SUPPLY = LIQUIDITY + 5_000_000;
const accounts = ['cash', 'maker', 'faucet', 'sink'];
const integer = value => Number.isSafeInteger(value) && value >= 0;
const identifier = value => typeof value === 'string' && /^[\w:-]{1,128}$/.test(value) &&
  !Object.hasOwn(Object.prototype, value);
const record = value => value && typeof value === 'object' && !Array.isArray(value);
const gameSources = new Set(['fogdex', 'battle', 'golf', 'cycling']);

export function createSfWallet() {
  return {
    version: 1,
    balances: { cash: 0, maker: 0, faucet: STARTING_SUPPLY, sink: 0 },
    holdings: {},
    keys: {},
    receipts: []
  };
}

export function openSfWallet() {
  const wallet = createSfWallet();
  postSfWallet(wallet, 'city:market-open', [{ from: 'faucet', to: 'maker', amount: LIQUIDITY }]);
  postSfWallet(wallet, 'city:welcome', [{ from: 'faucet', to: 'cash', amount: SF_FUNDS.opening }]);
  return wallet;
}

export function verifySfWallet(wallet) {
  if (!record(wallet) || wallet.version !== 1 || !record(wallet.balances) ||
      !record(wallet.keys) || !record(wallet.holdings) || !Array.isArray(wallet.receipts)) return false;
  return Object.keys(wallet.balances).length === accounts.length &&
    accounts.every(key => integer(wallet.balances[key])) &&
    accounts.reduce((sum, key) => sum + wallet.balances[key], 0) === STARTING_SUPPLY &&
    Object.keys(wallet.keys).every(key => identifier(key) && wallet.keys[key] === true) &&
    Object.entries(wallet.holdings).every(([key, lot]) => identifier(key) && record(lot) &&
      identifier(lot.asset) && integer(lot.quantity) && lot.quantity > 0 && integer(lot.cost) &&
      (lot.venue === undefined || identifier(lot.venue)) && (lot.certified === undefined || lot.certified === true)) &&
    wallet.receipts.length <= 50 && wallet.receipts.every(receipt => record(receipt) &&
      identifier(receipt.key) && Object.hasOwn(wallet.keys, receipt.key) &&
      Number.isSafeInteger(receipt.cashChange) &&
      (receipt.gain === undefined || Number.isSafeInteger(receipt.gain)));
}

export function loadSfWallet(raw) {
  if (raw == null) return { wallet: openSfWallet(), recovered: false };
  let data;
  try { data = JSON.parse(raw); }
  catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return { wallet: openSfWallet(), recovered: true };
  }
  // The prototype stored inventory as an array of keyed lots.
  if (data?.version === 0 && Array.isArray(data.inventory) &&
      data.inventory.every(lot => record(lot) && identifier(lot.id)) &&
      new Set(data.inventory.map(lot => lot.id)).size === data.inventory.length) {
    data = { ...data, version: 1, holdings: Object.fromEntries(data.inventory.map(({ id, ...lot }) => [id, lot])) };
    delete data.inventory;
  }
  return verifySfWallet(data) ? { wallet: data, recovered: false } : { wallet: openSfWallet(), recovered: true };
}

export function postSfWallet(wallet, key, transfers, { add, remove, certify, saleProceeds } = {}) {
  if (!identifier(key)) return { ok: false, error: 'Invalid transaction reference.' };
  if (Object.hasOwn(wallet.keys, key)) return { ok: true, duplicate: true };
  if (saleProceeds !== undefined && (!remove || !integer(saleProceeds))) {
    return { ok: false, error: 'Invalid net sale proceeds.' };
  }
  const balances = { ...wallet.balances };
  const holdings = { ...wallet.holdings };
  for (const { from, to, amount } of transfers) {
    if (!accounts.includes(from) || !accounts.includes(to) || from === to || !integer(amount) ||
        from === 'sink' || to === 'faucet') return { ok: false, error: 'Invalid transfer.' };
    if (balances[from] < amount) return { ok: false, error: from === 'cash' ? 'Not enough FOG.' : 'City counter lacks funds.' };
    balances[from] -= amount;
    balances[to] += amount;
  }
  let basis;
  if (remove) {
    const lot = Object.hasOwn(holdings, remove.id) && holdings[remove.id];
    if (!lot || !integer(remove.quantity) || remove.quantity < 1 || remove.quantity > lot.quantity) {
      return { ok: false, error: 'Not enough units.' };
    }
    basis = Number(BigInt(lot.cost) * BigInt(remove.quantity) / BigInt(lot.quantity));
    if (remove.quantity === lot.quantity) delete holdings[remove.id];
    else holdings[remove.id] = { ...lot, quantity: lot.quantity - remove.quantity, cost: lot.cost - basis };
  }
  if (add) {
    const { id, ...lot } = add;
    if (!identifier(id) || !identifier(lot.asset) || !integer(lot.quantity) || lot.quantity < 1 || !integer(lot.cost)) {
      return { ok: false, error: 'Invalid asset lot.' };
    }
    const existing = holdings[id];
    if (existing && (existing.asset !== lot.asset || existing.venue !== lot.venue)) {
      return { ok: false, error: 'Lot reference already in use.' };
    }
    holdings[id] = existing
      ? { ...existing, quantity: existing.quantity + lot.quantity, cost: existing.cost + lot.cost }
      : lot;
  }
  if (certify) {
    if (!Object.hasOwn(holdings, certify)) return { ok: false, error: 'Item not found.' };
    holdings[certify] = { ...holdings[certify], certified: true };
  }
  const cashChange = balances.cash - wallet.balances.cash;
  const receipt = { key, cashChange, ...(saleProceeds !== undefined ? { gain: saleProceeds - basis } : {}) };
  const next = { ...wallet, balances, holdings, keys: { ...wallet.keys, [key]: true },
    receipts: [receipt, ...wallet.receipts].slice(0, 50) };
  if (!verifySfWallet(next)) return { ok: false, error: 'Transaction could not be balanced.' };
  Object.assign(wallet, next);
  return { ok: true, receipt };
}

export function earnSfFog(wallet, activity, reference) {
  if (!['quest', 'courier', 'dispatch'].includes(activity)) return { ok: false, error: 'Unknown payout.' };
  return postSfWallet(wallet, `earn:${activity}:${reference}`, [
    { from: 'faucet', to: 'cash', amount: SF_FUNDS[activity] }
  ]);
}

export function settleSfGameReward(wallet, details, day) {
  const { source, amount, id } = details ?? {};
  if (!gameSources.has(source) || !Number.isFinite(amount) || amount <= 0 || !integer(day) ||
      (id !== undefined && (!identifier(id) || id.length > 64))) return { ok: false, error: 'Invalid game reward.' };
  const prefix = `game:${source}:${day}:`;
  const seen = `result:${source}:${id}`;
  if (id !== undefined && Object.hasOwn(wallet.keys, seen)) return { ok: true, duplicate: true };
  const already = Object.keys(wallet.keys).filter(key => key.startsWith(prefix))
    .reduce((sum, key) => sum + Number(key.split(':')[3]), 0);
  const cents = Math.min(SF_FUNDS.gameRewardPerSource - already, Math.round(amount * 100));
  if (cents < 1) return { ok: false, error: 'Daily activity payout cap reached.' };
  const key = `${prefix}${cents}:${id ?? already}`;
  const result = postSfWallet(wallet, key, [{ from: 'faucet', to: 'cash', amount: cents }]);
  if (result.receipt && id !== undefined) wallet.keys[seen] = true;
  return result;
}

export function buySfAsset(wallet, key, lot, price, fee = 0) {
  return postSfWallet(wallet, key, [
    { from: 'cash', to: 'maker', amount: price }, { from: 'cash', to: 'sink', amount: fee }
  ], { add: { ...lot, cost: price + fee } });
}

export function sellSfAsset(wallet, key, id, quantity, price, fee = 0) {
  return postSfWallet(wallet, key, [
    { from: 'maker', to: 'cash', amount: price }, { from: 'cash', to: 'sink', amount: fee }
  ], { remove: { id, quantity }, saleProceeds: price - fee });
}

export function simulateSfEconomy(profile, days = 30) {
  const wallet = openSfWallet();
  for (let day = 0; day < days; day++) {
    if (day % 3 === 0) earnSfFog(wallet, 'quest', day);
    if (profile !== 'casual' || day % 2 === 0) earnSfFog(wallet, 'courier', day);
    if (profile === 'grinder') earnSfFog(wallet, 'dispatch', day);
    postSfWallet(wallet, `daily:${day}`, [{ from: 'cash', to: 'sink', amount: SF_FUNDS.rent + SF_FUNDS.muni }]);
    if (profile === 'trader') {
      buySfAsset(wallet, `buy:${day}`, { id: 'paper', asset: 'paper', quantity: 1 }, 2550, 50);
      sellSfAsset(wallet, `sell:${day}`, 'paper', 1, 2450, 50);
    }
  }
  return wallet;
}
