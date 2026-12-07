import { expect, test } from '@playwright/test';
import { closePlayers, newPlayer } from './helpers';

test.afterEach(closePlayers);

test('landing page renders', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Seep' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Play as Guest/ })).toBeVisible();
  await expect(page.getByText('For entertainment only — no real money')).toBeVisible();
});

test('lobby requires a session and redirects to sign-in', async ({ page }) => {
  await page.goto('/lobby');
  await expect(page).toHaveURL(/\/auth\?next=%2Flobby/);
});

test('the interactive tutorial teaches a capture', async ({ page }) => {
  await page.goto('/how-to-play');
  await page.getByRole('button', { name: '7 of hearts' }).click();
  await page.getByRole('button', { name: /Capture 3♣ \+ 4♦/ }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Captured!' })).toBeVisible();
  await page.getByRole('button', { name: 'Next lesson' }).click();
  await expect(page.getByRole('heading', { name: '2 · Build a house' })).toBeVisible();
});

test('players can edit their profile (PATCH works cross-origin)', async ({ browser }) => {
  const page = await newPlayer(browser, 'Renamer');
  await page.goto('/profile');
  await page.getByRole('button', { name: 'Edit' }).click();
  await page.getByLabel('Display name').fill('Renamed Ruby');
  await page.getByRole('radio', { name: 'tiger' }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Renamed Ruby' })).toBeVisible();
});
