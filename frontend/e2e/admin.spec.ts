import { expect, test, type Page } from '@playwright/test';
import { closePlayers, newPlayer } from './helpers';

test.afterEach(closePlayers);

async function signInAdmin(page: Page): Promise<void> {
  await page.goto('/admin');
  // The proxy sends signed-out visitors to the sign-in page and back.
  await expect(page).toHaveURL(/\/auth\?mode=login&next=%2Fadmin/);
  await page.getByLabel('Email').fill('e2e-admin@seep.test');
  await page.getByLabel('Password').fill('e2e-admin-password');
  await page.getByRole('button', { name: 'Sign in' }).last().click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByTestId('admin-dashboard')).toBeVisible();
}

test('non-admins cannot open the admin panel', async ({ browser }) => {
  const player = await newPlayer(browser, 'Curious');
  await player.goto('/admin/users');
  await expect(player).toHaveURL(/\/\?denied=admin$/);
});

test('admin dashboard, user chip adjustment and audit log', async ({ browser, page }) => {
  const player = await newPlayer(browser, 'Chip Target');
  await signInAdmin(page);
  await expect(page.getByText('Online now')).toBeVisible();

  await page.getByRole('link', { name: 'Users' }).first().click();
  await page.getByLabel('Search users').fill('Chip Target');
  await page.getByRole('cell', { name: 'Chip Target' }).first().click();
  await expect(page.getByRole('heading', { name: 'Chip Target' })).toBeVisible();
  await page.getByTestId('adjust-chips').click();
  await page.getByLabel('Amount').fill('321');
  await page.getByLabel('Reason (audit log)').fill('E2E bonus');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(page.getByRole('cell', { name: 'E2E bonus' })).toBeVisible();
  await expect(page.getByText('1,321')).toBeVisible();

  await page.getByRole('link', { name: 'Audit log' }).first().click();
  await expect(page.getByText('user.chips').first()).toBeVisible();
  await player.close();
});

test('maintenance mode and announcements reach the player lobby', async ({ browser, page }) => {
  await signInAdmin(page);
  await page.getByRole('link', { name: 'Announcements' }).first().click();
  const message = `Tournament ${Date.now()}`;
  await page.getByLabel('New lobby banner').fill(message);
  await page.getByRole('button', { name: 'Publish' }).click();
  await expect(page.getByRole('cell', { name: message })).toBeVisible();

  await page.getByRole('link', { name: 'Game settings' }).first().click();
  await page.getByLabel('Maintenance mode').check();
  await page.getByTestId('save-settings').click();
  await expect(page.getByText('Saved.')).toBeVisible();

  const player = await newPlayer(browser, 'Banner Reader');
  await expect(player.getByTestId('maintenance-banner')).toBeVisible();
  await expect(player.getByText(message)).toBeVisible();
  await player.getByTestId('create-room').click();
  await expect(player.getByRole('form', { name: 'Create room' }).getByRole('alert')).toContainText(
    'maintenance',
  );

  await page.getByLabel('Maintenance mode').uncheck();
  await page.getByTestId('save-settings').click();
  await expect(page.getByText('Saved.')).toBeVisible();
  await page.getByRole('link', { name: 'Announcements' }).first().click();
  await page
    .getByRole('row', { name: new RegExp(message) })
    .getByRole('button', { name: 'Delete' })
    .click();
  await expect(page.getByRole('cell', { name: message })).toHaveCount(0);
});
