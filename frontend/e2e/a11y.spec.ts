import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { closePlayers, createRoom, newPlayer } from './helpers';

test.afterEach(closePlayers);

/** WCAG 2.x A/AA checks with axe-core. Returns readable violations (empty = pass). */
async function audit(page: Page): Promise<string[]> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  return results.violations.map(
    (v) =>
      `${v.id} (${v.impact ?? 'n/a'}): ${v.help} — ${v.nodes
        .map((n) => n.target.join(' '))
        .slice(0, 3)
        .join(' | ')}`,
  );
}

test('public pages have no WCAG A/AA violations', async ({ page }) => {
  for (const path of ['/', '/auth', '/how-to-play', '/leaderboard']) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    expect(await audit(page), path).toEqual([]);
  }
});

test('lobby, room lobby and game table have no WCAG A/AA violations', async ({ browser }) => {
  const page = await newPlayer(browser, 'Axe Tester');
  await page.waitForLoadState('networkidle');
  expect(await audit(page), 'lobby').toEqual([]);
  await createRoom(page, 'TWO');
  await page.getByTestId('add-bot-1').click();
  expect(await audit(page), 'room lobby').toEqual([]);
  await page.getByTestId('start-game').click();
  await expect(page.getByTestId('game-table')).toBeVisible();
  await page.waitForTimeout(800);
  expect(await audit(page), 'game table').toEqual([]);
});
