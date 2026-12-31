import { test, expect } from '@playwright/test';
import { join } from 'node:path';
import { INFERENCE_CHAT_ENDPOINT } from '../deployment.js';
import { SF_STORY_KEY } from '../fogsplit/sf-story.js';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

test.describe('SF Fogdex', () => {
  test('FOGSPLIT SF Fogdex: befriend, win the badge, finish two challenges, and keep the scrapbook', async ({ page }) => {
    test.setTimeout(120_000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.emulateMedia({ reducedMotion: process.env.FOGSPLIT_CAPTURE_DIR ? 'no-preference' : 'reduce' });
    await page.addInitScript(() => {
      window.fogdexRewards = [];
      window.addEventListener('fogsplit:reward', event => window.fogdexRewards.push(event.detail));
    });
    await page.goto('/fogsplit/?tier=mobile-ios');
    const panel = page.locator('#sf-story-panel');
    const button = name => panel.getByRole('button', { name, exact: typeof name === 'string' });
    const open = async () => {
      await expect(page.locator('#btn-sf-story')).toBeVisible({ timeout: 60_000 });
      const journal = page.locator('#btn-journal');
      await journal.click();
      await expect(journal).toHaveAttribute('aria-expanded', 'true');
      await page.locator('#btn-fogdex').click();
    };
    const capture = async name => {
      if (process.env.FOGSPLIT_CAPTURE_DIR) await page.screenshot({ path: join(process.env.FOGSPLIT_CAPTURE_DIR, `${name}.png`) });
    };

    await open();
    await button('Visit the Presidio').click();
    await button('Look for signs').click();
    await expect(panel.getByRole('heading', { name: 'Presidio' })).toBeFocused();
    await button('Befriend Mist Mantle').click();
    await expect(panel.getByText('Active companion', { exact: true })).toBeVisible();
    await capture('fogdex-companion');
    await button('Back to Fogdex & city games').click();
    await button('Open the SF story log').click();
    await button('Find Lark').click();
    await button('Ask about the missing fog').click();
    await button('Look at ferry tide board').click();
    await button('Inspect clue').click();
    await button('Find Lark').click();
    await button('Up on the hills').click();
    await button('Meet more locals').click();
    await button('Open Fogdex & city games').click();
    await button('Challenge Lark').click();
    await button('Start friendly match').click();
    await capture('fogdex-battle');
    const counters = { Rally: 'Brace', Brace: 'Feint', Feint: 'Rally' };
    const rival = panel.getByText(/Next rival move:/);
    for (let turn = 0; turn < 10 && await rival.count(); turn++) {
      const next = (await rival.textContent()).split(': ').at(-1);
      await button(new RegExp(`^${counters[next]} `)).click();
    }
    await expect(panel.getByText('Ferry Signal Badge · 40 XP')).toBeVisible();
    await button('Follow the Twin Peaks signal').click();
    await expect(panel.getByRole('heading', { name: 'A signal from Twin Peaks' })).toBeVisible();
    await button('Back to Fogdex & city games').click();
    await button('Transit stops').click();
    await button('Board the streetcar to North Beach').click();
    await expect(panel.getByText(/Arrived at North Beach/)).toBeVisible();
    await button('Back to Fogdex & city games').click();
    await button('City challenges').click();

    await button('Golf · Presidio Short Course').click();
    await capture('fogdex-golf');
    await panel.getByRole('slider', { name: 'Aim relative to the pin' }).fill('2');
    await panel.getByRole('slider', { name: 'Power', exact: true }).fill('94');
    await button('Swing').click();
    await expect(panel.getByText(/1 of 8 strokes · green/)).toBeVisible();
    await panel.getByRole('slider', { name: 'Power', exact: true }).fill('12');
    await button('Swing').click();
    await expect(panel.getByText(/Personal best: 2 strokes/)).toBeVisible();
    await button('Back to city challenges').click();

    await button('Cycling · Embarcadero Ride').click();
    await page.clock.install();
    await button('Start ride').click();
    await page.keyboard.down('ArrowUp');
    await page.clock.fastForward(19_000);
    await expect(panel.getByText(/Too fast for the turn/)).toBeVisible();
    await capture('fogdex-cycling');
    await page.keyboard.down('ArrowDown');
    await page.clock.fastForward(300);
    await expect(panel.getByText(/Next: Nob Hill finish/)).toBeVisible();
    await page.keyboard.up('ArrowDown');
    await page.clock.fastForward(12_000);
    await expect(panel.getByText(/Finished in/)).toBeVisible();
    await page.keyboard.up('ArrowUp');
    await expect(panel.getByText(/Personal best: \d+\.\d{2} s/)).toBeVisible();

    const rewards = await page.evaluate(() => window.fogdexRewards);
    expect(rewards.map(event => event.source)).toEqual(['fogdex', 'battle', 'golf', 'cycling']);
    expect(new Set(rewards.map(event => event.id)).size).toBe(4);
    await page.reload();
    await page.locator('#btn-sf-phone').click();
    const wallet = page.locator('#sf-phone-panel');
    for (const source of ['golf', 'cycling']) {
      await expect(wallet.getByText(new RegExp(`game / ${source} .*6\\.00 FOG`))).toBeVisible();
    }
    await wallet.getByRole('button', { name: 'Close city phone' }).click();
    await open();
    await button(/^Scrapbook/).click();
    await expect(panel.getByText('Mist Mantle', { exact: true })).toBeVisible();
    await expect(panel.getByText('Keepsake: Ferry Signal Badge · 40 XP')).toBeVisible();
    await expect(panel.getByText('Presidio Short Course personal best: 2 strokes')).toBeVisible();
    await expect(panel.getByText(/Embarcadero Ride personal best: \d+\.\d{2} s/)).toBeVisible();
    await page.getByRole('tab', { name: 'NYC', exact: true }).click();
    await expect(panel).toBeHidden();
    await page.locator('#btn-journal').click();
    await expect(page.locator('#btn-fogdex')).toBeHidden();
    expect(errors).toEqual([]);
  });
});

test('FOGSPLIT SF story: investigate the fog offline, meet locals, and keep earned rewards', async ({ page }) => {
  test.setTimeout(120_000);
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  let aiCalls = 0;
  await page.route(`${INFERENCE_CHAT_ENDPOINT}/**`, route => {
    aiCalls++;
    return route.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' } });
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/fogsplit/?tier=mobile-ios');
  const panel = page.locator('#sf-story-panel');
  const button = name => panel.getByRole('button', { name, exact: true });
  await page.getByRole('button', { name: 'SF Story · Meet Lark', exact: true }).click({ timeout: 60_000 });
  await expect(panel.getByText('Talk to Lark at the Ferry Building.')).toBeVisible();
  await expect(panel.getByText('Around the city')).toHaveCount(0);
  await button('Find Lark').click();
  await expect(panel.getByRole('heading', { name: 'Lark · ferry dispatcher' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Lark', exact: true })).toBeVisible();
  await button('Ask about the missing fog').click();
  await button('Look at ferry tide board').click();
  await button('Inspect clue').click();
  await expect(panel.getByText(/fog report came from up on the hills/)).toBeVisible();
  await button('Find Lark').click();
  await button('Out on the bay').click();
  await expect(panel.getByText(/doesn’t match the ferry tide board/)).toBeVisible();
  await button('Up on the hills').click();
  await expect(panel.getByText('+30 XP · Ferry dispatch stamp')).toBeVisible();
  await button('Meet more locals').click();
  await panel.getByRole('button', { name: /Moss · Sutro Baths/ }).click();
  await button('Listen for a rumour').click();
  await button('Accept side quest').click();
  for (const clue of ['high-water mark', 'seaward break']) {
    await button(`Look at ${clue}`).click();
    await button('Inspect clue').click();
  }
  await button('Find Moss').click();
  await button('Share your findings').click();
  await expect(panel.getByText('+25 XP · Sutro field sketch')).toBeVisible();
  await expect(panel.getByText(/· Friend$/)).toBeVisible();
  expect(aiCalls).toBe(0);
  await panel.getByText('Optional live AI chat', { exact: true }).click();
  expect(aiCalls).toBe(0);
  await panel.getByRole('textbox', { name: 'Message for Moss' }).fill('What do you like here?');
  await button('Send').click();
  await expect(panel.getByText('Live AI unavailable · scripted reply')).toBeVisible();
  expect(aiCalls).toBeGreaterThan(0);

  await page.reload();
  await page.getByRole('button', { name: 'SF Story Log', exact: true }).click();
  await expect(panel.getByText(/55 XP/)).toBeVisible();
  await expect(panel.getByText('Sutro field sketch · 25 XP')).toBeVisible();
  await panel.getByRole('button', { name: /Vale · Billionaires' Row/ }).click();
  await button('Listen for a rumour').click();
  await button('Accept side quest').click();
  await button('Look at wind ribbon').click();
  await expect(panel.getByRole('heading', { name: 'Wind ribbon' })).toBeVisible();

  await page.getByRole('tab', { name: 'NYC', exact: true }).click();
  await expect(page.locator('#btn-sf-story')).toBeHidden();
  await expect(panel).toBeHidden();
  await expect(page.locator('.sf-story-pin')).toHaveCount(0);
  await page.getByRole('tab', { name: 'San Francisco', exact: true }).click();
  await page.getByRole('button', { name: 'SF Story Log', exact: true }).click();
  await expect(panel.getByText('Read the wind ribbon from the public sidewalk.')).toBeVisible();
  await button('Look at wind ribbon').click();
  await button('Inspect clue').click();
  await button('Find Vale').click();
  await button('Out toward the bay').click();
  await expect(panel.getByText(/doesn’t match the wind ribbon/)).toBeVisible();
  await button('Inland, toward the ridge').click();
  await expect(panel.getByText('+20 XP · Pacific Heights wind note')).toBeVisible();
  await button('Back to story log').click();
  await panel.getByRole('button', { name: /Pip · Coit Tower/ }).click();
  await button('Listen for a rumour').click();
  await button('Accept side quest').click();
  await button('Look at signal log').click();
  await button('Inspect clue').click();
  await button('Find Pip').click();
  await button('Share your findings').click();
  await expect(panel.getByText('+20 XP · Telegraph Hill signal card')).toBeVisible();
  await button('Back to story log').click();
  await expect(panel.getByText(/95 XP/)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  const save = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), SF_STORY_KEY);
  expect(save.tracked).toBeNull();
  expect(save).not.toHaveProperty('chat');
  expect(pageErrors).toEqual([]);
});
