/**
 * README screenshots. Skipped unless SCREENSHOTS=1:
 *   SCREENSHOTS=1 pnpm --filter @seep/frontend exec playwright test e2e/screenshots.spec.ts
 * Images are written to docs/screenshots/.
 */
import { expect, test, type Page } from '@playwright/test';
import { closePlayers, createRoom, dealScored, newPlayer, playUntil } from './helpers';

const OUT = '../docs/screenshots';

test.skip(!process.env.SCREENSHOTS, 'Set SCREENSHOTS=1 to regenerate README screenshots');
test.use({ reducedMotion: 'no-preference' });
test.afterEach(closePlayers);

async function settle(page: Page, ms = 900): Promise<void> {
  await page.waitForLoadState('networkidle').catch(() => undefined);
  await page.waitForTimeout(ms);
}

test('README screenshots', async ({ browser, page }) => {
  test.setTimeout(240_000);
  await page.goto('/');
  await settle(page, 1500);
  await page.screenshot({ path: `${OUT}/landing.png` });

  const host = await newPlayer(browser, 'Asha');
  await settle(host);
  await host.screenshot({ path: `${OUT}/lobby.png` });

  await createRoom(host, 'FOUR');
  await host.getByTestId('add-bot-1').click();
  await host.getByTestId('add-bot-2').click();
  await settle(host, 400);
  await host.screenshot({ path: `${OUT}/room-lobby.png` });
  await host.getByTestId('add-bot-3').click();
  await host.getByTestId('start-game').click();
  await expect(host.getByTestId('game-table')).toBeVisible();

  // Play until there is a house on the floor (or a few rounds), then pick a card to show the targets.
  await playUntil(
    [host],
    async () =>
      (await host.locator('[data-testid^="house-"]').count()) > 0 &&
      (await host.getByTestId('game-table').getAttribute('data-my-turn')) === 'play',
    90_000,
  ).catch(() => undefined);
  if ((await host.getByTestId('game-table').getAttribute('data-my-turn')) === 'play') {
    await host.locator('[data-testid^="hand-"][data-playable="true"]').first().click();
  }
  await settle(host, 600);
  await host.screenshot({ path: `${OUT}/game-table.png` });

  await playUntil([host], () => dealScored(host), 150_000);
  await settle(host, 800);
  await host.screenshot({ path: `${OUT}/deal-summary.png` });

  await page.goto('/how-to-play');
  await page.getByRole('button', { name: '7 of hearts' }).click();
  await settle(page, 500);
  await page.getByRole('heading', { name: 'Try it' }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${OUT}/tutorial.png` });

  await page.goto('/auth?mode=login&next=/admin');
  await page.getByLabel('Email').fill('e2e-admin@seep.test');
  await page.getByLabel('Password').fill('e2e-admin-password');
  await page.getByRole('button', { name: 'Sign in' }).last().click();
  await expect(page.getByTestId('admin-dashboard')).toBeVisible();
  await settle(page, 1500);
  await page.screenshot({ path: `${OUT}/admin-dashboard.png` });

  const phoneContext = await browser.newContext({
    viewport: { width: 844, height: 390 },
    isMobile: true,
    hasTouch: true,
  });
  const phone = await phoneContext.newPage();
  await phone.goto('/auth?mode=guest');
  await phone.getByLabel('Pick a nickname').fill('Mobile');
  await phone.getByRole('button', { name: 'Play as guest' }).click();
  await expect(phone).toHaveURL(/lobby/);
  await createRoom(phone, 'TWO');
  await phone.getByTestId('add-bot-1').click();
  await phone.getByTestId('start-game').click();
  await expect(phone.getByTestId('game-table')).toBeVisible();
  await playUntil(
    [phone],
    async () => (await phone.locator('[data-testid^="hand-"]').count()) > 6,
    30_000,
  );
  await settle(phone, 600);
  await phone.screenshot({ path: `${OUT}/mobile-landscape.png` });
  await phoneContext.close();
});
