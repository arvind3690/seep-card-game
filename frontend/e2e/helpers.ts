import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test';

const openContexts: BrowserContext[] = [];

/** Closes every context opened by `newPlayer` (call in afterEach so finished rooms stop playing). */
export async function closePlayers(): Promise<void> {
  await Promise.all(openContexts.splice(0).map((c) => c.close().catch(() => undefined)));
}

export async function newPlayer(browser: Browser, nickname: string): Promise<Page> {
  const context = await browser.newContext();
  openContexts.push(context);
  const page = await context.newPage();
  await page.goto('/auth?mode=guest');
  await page.getByLabel('Pick a nickname').fill(nickname);
  await page.getByRole('button', { name: 'Play as guest' }).click();
  await expect(page).toHaveURL(/\/lobby$/);
  return page;
}

export async function createRoom(page: Page, mode: 'FOUR' | 'THREE' | 'TWO'): Promise<string> {
  await page.getByTestId(`mode-${mode}`).click();
  await page.getByTestId('create-room').click();
  await expect(page).toHaveURL(/\/room\/[A-Z0-9]{6}$/);
  const code = (await page.getByTestId('room-code').textContent())?.trim() ?? '';
  expect(code).toMatch(/^[A-Z0-9]{6}$/);
  return code;
}

export async function joinByCode(page: Page, code: string): Promise<void> {
  await page.getByTestId('join-code').fill(code);
  await page.getByTestId('join-submit').click();
  await expect(page).toHaveURL(new RegExp(`/room/${code}$`));
  await expect(page.getByTestId('room-code')).toHaveText(code);
}

/** Plays one action if it is this page's turn. Returns true when it acted. */
async function act(page: Page): Promise<boolean> {
  const table = page.getByTestId('game-table');
  const turn = await table.getAttribute('data-my-turn').catch(() => null);
  if (turn === 'bid') {
    const bid = page.locator('button[data-testid^="bid-"]:not([disabled])').first();
    await bid.click({ timeout: 2000 });
    return true;
  }
  if (turn === 'play') {
    const card = page.locator('[data-testid^="hand-"][data-playable="true"]').first();
    if ((await card.count()) === 0) return false;
    await card.click({ timeout: 2000 });
    const option = page.getByTestId('option-0');
    await option.click({ timeout: 2000 });
    return true;
  }
  return false;
}

/** Every page plays its turns (first legal option) until `done` returns true. */
export async function playUntil(
  pages: Page[],
  done: () => Promise<boolean>,
  timeoutMs = 200_000,
): Promise<number> {
  const deadline = Date.now() + timeoutMs;
  let actions = 0;
  while (Date.now() < deadline) {
    if (await done()) return actions;
    let acted = false;
    for (const page of pages) {
      try {
        if (await act(page)) {
          acted = true;
          actions += 1;
        }
      } catch {
        // The view changed under us (another move landed); try again next round.
      }
    }
    if (!acted) await pages[0]?.waitForTimeout(150);
  }
  throw new Error(`playUntil timed out after ${actions} actions`);
}

/** A deal has been scored: the deal summary is up, or the match ended on that deal (match-over modal). */
export async function dealScored(page: Page): Promise<boolean> {
  return (
    (await page.getByTestId('deal-summary').count()) > 0 ||
    (await page.getByTestId('match-ended').count()) > 0
  );
}
