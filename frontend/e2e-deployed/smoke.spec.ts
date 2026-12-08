import { expect, test } from '@playwright/test';
import { closePlayers, createRoom, dealScored, newPlayer, playUntil } from '../e2e/helpers';

test.afterEach(closePlayers);

test('a guest plays a full deal against a bot over the deployed stack', async ({ browser }) => {
  const player = await newPlayer(browser, 'Deploy Check');
  await createRoom(player, 'TWO');
  await player.getByTestId('add-bot-1').click();
  await player.getByTestId('start-game').click();
  await expect(player.getByTestId('game-table')).toBeVisible();
  await playUntil([player], () => dealScored(player));
  expect(await dealScored(player)).toBe(true);
});

test('the admin panel works for the configured admin', async ({ page }) => {
  test.skip(
    !process.env.ADMIN_EMAIL || !process.env.ADMIN_PASSWORD,
    'Set ADMIN_EMAIL and ADMIN_PASSWORD',
  );
  await page.goto('/admin');
  await expect(page).toHaveURL(/\/auth\?mode=login/);
  await page.getByLabel('Email').fill(process.env.ADMIN_EMAIL ?? '');
  await page.getByLabel('Password').fill(process.env.ADMIN_PASSWORD ?? '');
  await page.getByRole('button', { name: 'Sign in' }).last().click();
  await expect(page.getByTestId('admin-dashboard')).toBeVisible();
  await expect(page.getByText('Online now')).toBeVisible();
});
