import { test, expect } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

test('SF City Phone settles local trades, explains moves and keeps progress', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.clock.setFixedTime(new Date('2026-07-18T16:23:00Z'));
  await page.addInitScript(() => {
    const now = performance.now.bind(performance);
    let offset = 0;
    document.addEventListener('advance-test-city-clock', () => { offset = 60_000; });
    performance.now = () => now() + offset;
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/fogsplit/?tier=mobile-ios');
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
  await phone.getByRole('checkbox', { name: 'Allow real-world news' }).uncheck();
  await expect(phone.getByText(/fictional stories, simulated effects only/)).toBeVisible();

  await tab('Shops').click();
  await expect(phone.getByRole('heading', { name: 'Slipway Stalls' })).toBeVisible();
  const lot = phone.locator('article').filter({ has: phone.getByRole('heading', { name: 'Pier Gull Enamel Pin' }) });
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
  await page.reload();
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
