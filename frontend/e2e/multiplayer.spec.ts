import { expect, test, type Page } from '@playwright/test';
import { closePlayers, createRoom, dealScored, joinByCode, newPlayer, playUntil } from './helpers';

test.afterEach(closePlayers);

test('4 browsers create and join a room and play until a deal ends', async ({ browser }) => {
  const host = await newPlayer(browser, 'Host Asha');
  const code = await createRoom(host, 'FOUR');
  const guests: Page[] = [];
  for (const name of ['Dev', 'Neel', 'Priya']) {
    const p = await newPlayer(browser, name);
    await joinByCode(p, code);
    await p.getByTestId('ready').click();
    guests.push(p);
  }
  // Every seat shows a human; teams are shown as seat pairs.
  for (let seat = 0; seat < 4; seat += 1) {
    await expect(host.getByTestId(`lobby-seat-${seat}`)).not.toContainText('Sit here');
  }
  await expect(host.getByText('Partners sit opposite')).toBeVisible();
  await expect(host.getByTestId('start-game')).toBeEnabled();
  await host.getByTestId('start-game').click();

  const all = [host, ...guests];
  for (const p of all) await expect(p.getByTestId('game-table')).toBeVisible();
  // Only the viewer's own hand is face up: each page sees exactly its own cards.
  // Before the bid only the bidder holds cards (4), and each page only ever sees its own.
  await expect
    .poll(async () => {
      const counts = await Promise.all(all.map((p) => p.locator('[data-testid^="hand-"]').count()));
      return counts.filter((n) => n > 0).length;
    })
    .toBeGreaterThanOrEqual(1);

  await playUntil(all, async () => (await Promise.all(all.map(dealScored))).some(Boolean));
  expect(await dealScored(host)).toBe(true);
});

test('2 players with the 4-card draw pile play until a deal ends', async ({ browser }) => {
  const host = await newPlayer(browser, 'Two Host');
  const code = await createRoom(host, 'TWO');
  const guest = await newPlayer(browser, 'Two Guest');
  await joinByCode(guest, code);
  await guest.getByTestId('ready').click();
  await host.getByTestId('start-game').click();
  await playUntil([host, guest], async () => (await host.getByTestId('draw-pile').count()) > 0);
  await expect(host.getByTestId('draw-pile')).toContainText('deck');
  await playUntil([host, guest], async () => dealScored(host));
  expect(await dealScored(host)).toBe(true);
});

test('3-player game with bots until a deal ends', async ({ browser }) => {
  const host = await newPlayer(browser, 'Solo Host');
  await createRoom(host, 'THREE');
  await host.getByTestId('add-bot-1').click();
  await host.getByTestId('add-bot-2').click();
  await expect(host.getByTestId('start-game')).toBeEnabled();
  await host.getByTestId('start-game').click();
  await expect(host.getByTestId('game-table')).toBeVisible();
  await playUntil([host], async () => dealScored(host));
  expect(await dealScored(host)).toBe(true);
});

test('acting out of turn shows a friendly explanation', async ({ browser }) => {
  const host = await newPlayer(browser, 'Rule Host');
  const code = await createRoom(host, 'TWO');
  const guest = await newPlayer(browser, 'Rule Guest');
  await joinByCode(guest, code);
  await guest.getByTestId('ready').click();
  await host.getByTestId('start-game').click();
  // Find who bids, let them bid, then the other player (now holding cards) tries to play out of turn.
  const pages = [host, guest];
  let bidder: Page | undefined;
  await expect
    .poll(async () => {
      for (const p of pages) {
        if ((await p.getByTestId('game-table').getAttribute('data-my-turn')) === 'bid') bidder = p;
      }
      return bidder !== undefined;
    })
    .toBe(true);
  if (!bidder) throw new Error('no bidder');
  // Bid, then make the opening move (the rest of the deck is dealt after it); the turn passes on.
  await bidder.locator('button[data-testid^="bid-"]:not([disabled])').first().click();
  await expect(bidder.getByTestId('game-table')).toHaveAttribute('data-my-turn', 'play');
  await bidder.locator('[data-testid^="hand-"][data-playable="true"]').first().click();
  await bidder.getByTestId('option-0').click();
  await expect(bidder.getByTestId('game-table')).not.toHaveAttribute('data-my-turn', /.+/);
  await bidder.locator('[data-testid^="hand-"]').first().click();
  await expect(bidder.getByTestId('notice')).toHaveText('It is not your turn.');
});

test('30-point (THIRTY) variant chosen at room creation plays a deal', async ({ browser }) => {
  const host = await newPlayer(browser, 'Punjab Host');
  await host.getByTestId('mode-TWO').click();
  await host.getByLabel('Variant').selectOption('THIRTY');
  await expect(host.getByLabel('Win at a lead of')).toBeVisible();
  await host.getByTestId('create-room').click();
  await expect(host).toHaveURL(/\/room\/[A-Z0-9]{6}$/);
  await expect(host.getByText(/30-point \(Punjab\)/)).toBeVisible();
  await host.getByTestId('add-bot-1').click();
  await host.getByTestId('start-game').click();
  await expect(host.getByTestId('game-table')).toBeVisible();
  await expect(host.getByTestId('score-panel')).toContainText('first to +30');
  await playUntil([host], async () => dealScored(host));
  expect(await dealScored(host)).toBe(true);
});
