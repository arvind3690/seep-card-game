import { expect, test } from '@playwright/test';

test('landing page renders', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Seep' })).toBeVisible();
  await expect(page.getByText('For entertainment only — no real money')).toBeVisible();
});

test('admin placeholder renders', async ({ page }) => {
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'Admin' })).toBeVisible();
});
