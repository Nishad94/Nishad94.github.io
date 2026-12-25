import { test, expect } from '@playwright/test';
import { buySfAsset, openSfWallet } from '../fogsplit/sf-wallet.js';
import { resolveSfInvestment, SF_STARTUPS } from '../fogsplit/sf-commerce.js';
import { NEWS_FEED_ENDPOINT } from '../deployment.js';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
test.beforeEach(async ({ page }) => {
  if (!NEWS_FEED_ENDPOINT) return;
  await page.route(NEWS_FEED_ENDPOINT, route => route.fulfill({
    status: 503, json: { error: 'feed_unavailable' }
  }));
});

test('SF City Phone settles local trades, explains moves and keeps progress', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.clock.setFixedTime(new Date('2026-07-18T16:23:00Z'));
  await page.addInitScript(() => {
    const now = performance.now.bind(performance);
    let fixed;
    document.addEventListener('advance-test-city-clock', () => { fixed = now() + 60_000; });
    performance.now = () => fixed ?? now();
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/fogsplit/?tier=mobile-ios', { waitUntil: 'domcontentloaded' });
  const phone = page.locator('#sf-phone-panel');
  const tab = name => phone.getByRole('button', { name, exact: true });
  const open = page.getByRole('button', { name: 'City Phone', exact: true });
  await open.click({ timeout: 60_000 });
  await expect(phone.getByText('Simulated market — not financial advice')).toBeVisible();
  await expect(phone.getByText('600.00 FOG', { exact: true })).toBeVisible();
  await phone.getByRole('button', { name: /Courier shift/ }).click();
  await expect(phone.getByText('634.00 FOG', { exact: true })).toBeVisible();
  await phone.getByRole('button', { name: /Courier shift/ }).click();
  await expect(phone.getByRole('status')).toHaveText('Already settled.');

  await page.evaluate(() => document.dispatchEvent(new Event('advance-test-city-clock')));
  await tab('Market').click();
  await expect(phone.getByRole('img', { name: /^1D chart/ })).toBeVisible();
  await tab('1W').click();
  await expect(phone.getByRole('img', { name: /^1W chart/ })).toBeVisible();
  await expect(tab('Preview market buy')).toBeEnabled();
  await tab('Preview market buy').click();
  await phone.getByRole('button', { name: /^Confirm buy/ }).click();
  await expect(phone.getByText(/Fog City Index · 1 units · basis/)).toBeAttached();
  await tab('Why did this move?').click();
  await expect(phone.getByRole('heading', { name: 'Why Fog City Index moved' })).toBeVisible();
  await expect(phone.getByText(/fictional stories, simulated effects only/)).toBeVisible();
  await phone.getByRole('checkbox', { name: 'Allow real-world news' }).uncheck();
  await expect(phone.getByText(/fictional stories, simulated effects only/)).toBeVisible();

  await tab('Shops').click();
  await expect(phone.getByRole('heading', { name: 'Slipway Stalls' })).toBeVisible();
  const lot = phone.locator('article').filter({ has: page.getByRole('heading', { name: 'Pier Gull Enamel Pin' }) });
  await lot.getByRole('button', { name: 'Inspect with magnifier' }).click();
  await expect(lot.getByText(/^(Check|Warning):/).first()).toBeVisible();
  await lot.getByRole('button', { name: /^Buy for/ }).click();
  await expect(phone.getByRole('status')).toHaveText(/^Receipt:/);
  await expect(lot.getByRole('button', { name: 'Ask Moss to appraise' })).toBeAttached();

  await tab('Messages').click();
  await phone.getByText('The Tideglass Special', { exact: true }).click();
  const encounter = phone.locator('details').filter({ hasText: 'The Tideglass Special' });
  await encounter.getByRole('button', { name: 'Check warning sign' }).first().click();
  await encounter.getByRole('button', { name: 'Check warning sign' }).click();
  await encounter.getByRole('button', { name: 'Report safely' }).click();
  await expect(encounter.getByText(/verify independently/)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(open).toBeFocused();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await open.click();
  await tab('Market').click();
  await expect(phone.getByText(/Fog City Index · 1 units · basis/)).toBeAttached();
  await tab('News').click();
  await expect(phone.getByRole('checkbox', { name: 'Allow real-world news' })).not.toBeChecked();
  await page.getByRole('tab', { name: 'NYC', exact: true }).click();
  await expect(open).toBeHidden();
  await expect(phone).toBeHidden();
  expect(errors).toEqual([]);
});

test('Phone Mode can load an owned car on demand, and corrupt wallets discard stale economy data', async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    const now = performance.now.bind(performance);
    let fixed;
    document.addEventListener('advance-test-city-clock', () => { fixed = now() + 60_000; });
    performance.now = () => fixed ?? now();
  });
  const wallet = openSfWallet();
  buySfAsset(wallet, 'test:car', { id: 'car', asset: 'plume-compact', quantity: 1, venue: 'van-ness' }, 20_000);
  const storageKey = 'fogsplit-breakwater-v1';
  await page.addInitScript(({ key, savedWallet }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ wallet: savedWallet, data: {} }));
  }, { key: storageKey, savedWallet: JSON.stringify(wallet) });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/fogsplit/?tier=mobile-ios', { waitUntil: 'domcontentloaded' });
  const phone = page.locator('#sf-phone-panel');
  await page.getByRole('button', { name: 'City Phone', exact: true }).click();
  await phone.getByRole('button', { name: 'Garage', exact: true }).click();
  await phone.getByRole('button', { name: 'Drive a city loop' }).click();
  const controls = page.getByRole('region', { name: 'Owned car controls' });
  await expect(controls).toBeVisible({ timeout: 30_000 });
  await controls.getByRole('button', { name: 'Accelerate' }).click();
  await expect(controls.getByRole('status')).toHaveText('Cruise · gear 1');
  await controls.getByRole('button', { name: 'Exit car' }).click();
  await expect(controls).toBeHidden();

  const open = page.getByRole('button', { name: 'City Phone', exact: true });
  await open.click();
  await phone.getByRole('button', { name: 'Drive a city loop' }).click();
  await expect(controls).toBeVisible();
  await open.click();
  await page.evaluate(() => document.dispatchEvent(new Event('advance-test-city-clock')));
  await phone.getByRole('button', { name: 'Shops', exact: true }).click();
  await phone.getByRole('combobox', { name: 'Trading venue' }).selectOption('van-ness');
  await phone.getByRole('button', { name: /^Sell for/ }).click();
  await expect(phone.getByRole('status')).toHaveText(/^Receipt:/);
  await expect(controls).toBeHidden();

  await page.addInitScript(key => localStorage.setItem(key, JSON.stringify({
    wallet: '{', data: { market: { realNews: false }, investments: { 'tide-spool': { status: 'pending', investedDay: 0, stake: 300 } } }
  })), storageKey);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'City Phone', exact: true }).click();
  await expect(phone.getByRole('status')).toHaveText(/Local save could not be read/);
  await expect(phone.getByText('600.00 FOG', { exact: true })).toBeVisible();
  await phone.getByRole('button', { name: 'News', exact: true }).click();
  await expect(phone.getByRole('checkbox', { name: 'Allow real-world news' })).toBeChecked();
});

test('checkout refreshes Garage and maturing startup listings appear in the open Market', async ({ page }) => {
  const id = 'tide-spool';
  const { minStake: stake, durationDays } = SF_STARTUPS[id];
  const investedDay = 0;
  const seed = Array.from({ length: 100 }, (_, i) => String(i)).find(seed =>
    resolveSfInvestment(id, { seed, investedDay, day: durationDays, stake }).status === 'listing');
  expect(seed).toBeDefined();
  await page.route('**/fogsplit/commerce-test.html', route => route.fulfill({
    contentType: 'text/html', body: `<button id="btn-sf-phone">City Phone</button>
      <button id="btn-sf-counter" hidden></button><section id="sf-phone-panel" hidden>
      <h2 id="sf-phone-heading">Phone</h2><button id="btn-close-sf-phone">Close</button>
      <nav class="sf-phone-apps"></nav><div class="sf-phone-content"></div><p class="sf-phone-status"></p></section>`
  }));
  await page.goto('/fogsplit/commerce-test.html');
  await page.evaluate(async ({ wallet, id, seed, investedDay, stake, durationDays }) => {
    const { attachSfPhone } = await import('/fogsplit/sf-phone.js');
    const { commerceApps } = await import('/fogsplit/sf-phone-commerce.js');
    const { marketApps } = await import('/fogsplit/sf-phone-market.js');
    const checkoutDay = durationDays - 1;
    const elapsed = checkoutDay * 240_000 - 2_000;
    localStorage.setItem('fogsplit-breakwater-v1', JSON.stringify({ wallet, data: {
      elapsed, rental: { id: 'mission-flat', until: checkoutDay }, decor: ['lamp-glass'],
      lifestyle: { 'lamp-glass': true }, investments: { [id]: { seed, stake, investedDay, status: 'pending' } }
    } }));
    const phone = attachSfPhone({
      onOpen() {}, getStory: () => ({ completed: [], clock: { hour: 12 } })
    });
    let market;
    phone.register(context => (market = marketApps(context)));
    phone.register(context => commerceApps(context, market));
    phone.setAvailable(true);
    phone.tick(0);
    window.advancePhone = now => phone.tick(now);
  }, { wallet: JSON.stringify(openSfWallet()), id, seed, investedDay, stake, durationDays });
  await page.getByRole('button', { name: 'City Phone' }).click();
  await page.getByRole('button', { name: 'Garage', exact: true }).click();
  await expect(page.getByText('Tideglass Lamp · placed')).toBeVisible();
  await page.evaluate(() => { window.advancePhone(1000); window.advancePhone(2000); });
  await expect(page.getByText('Tideglass Lamp · owned')).toBeVisible();
  await expect(page.getByText(/Active lease/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Market', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Simulated asset' }).locator(`option[value="${id}"]`)).toHaveCount(0);
  await page.evaluate(() => { for (let now = 3000; now <= 242_000; now += 1000) window.advancePhone(now); });
  await expect(page.getByRole('combobox', { name: 'Simulated asset' }).locator(`option[value="${id}"]`)).toHaveCount(1);
  await expect(page.getByText(/Tidespool Relay · 10 units · basis/)).toBeAttached();
});
