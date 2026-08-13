import { expect, test } from '@playwright/test';
import {
  addPlayer,
  isOffline,
  pickPlayers,
  requireLiveBoard,
  SETUP_HINT,
  startMode,
  tag,
  useQuickPreset,
  waitForBoard,
} from './helpers';

test.describe('Standard Team Battle', () => {
  test.beforeEach(async ({ page }) => {
    await useQuickPreset(page);
    await requireLiveBoard(page);
  });

  test('draw, accept, score and finish a full battle', async ({ page }) => {
    const t = tag();
    const alice = `${t}-Alice`;
    const bruno = `${t}-Bruno`;

    await addPlayer(page, alice);
    await addPlayer(page, bruno);

    await startMode(page, 'Team Battle');
    await pickPlayers(page, alice, bruno);

    await page.getByRole('button', { name: 'Draw fighters' }).click();

    await expect(page.getByRole('button', { name: 'Accept & start scoring' })).toBeVisible({
      timeout: 30_000,
    });
    await page.getByRole('button', { name: 'Accept & start scoring' }).click();

    // Total Points: all three slot matchups are played, so a 3–0 is reachable.
    await expect(page.getByText('Slot 1')).toBeVisible({ timeout: 20_000 });
    for (let slot = 0; slot < 3; slot += 1) {
      await page
        .getByRole('button', { name: /^Record .* as the winner$/ })
        .first()
        .click();
      await page.waitForTimeout(400);
    }

    await expect(page.getByRole('button', { name: 'Finish & save' })).toBeVisible({
      timeout: 20_000,
    });
    await page.getByRole('button', { name: 'Finish & save' }).click();

    await expect(page.getByText('Team Battle — winner')).toBeVisible({ timeout: 20_000 });

    // The result reached the shared history.
    await page.goto('/history');
    await waitForBoard(page);
    await expect(page.getByText(alice).first()).toBeVisible({ timeout: 20_000 });
  });

  test('an active session survives a reload without re-rolling', async ({ page }) => {
    const t = tag();
    const a = `${t}-Ann`;
    const b = `${t}-Bob`;

    await addPlayer(page, a);
    await addPlayer(page, b);

    await startMode(page, 'Team Battle');
    await pickPlayers(page, a, b);
    await page.getByRole('button', { name: 'Draw fighters' }).click();
    await expect(page.getByRole('button', { name: 'Accept & start scoring' })).toBeVisible({
      timeout: 30_000,
    });

    // Capture the drawn fighters, reload, and confirm they are IDENTICAL — the
    // result is persisted and replayed, never regenerated per device.
    const before = await page.getByTestId('versus-teams').innerText();

    await page.reload();
    await waitForBoard(page);

    await expect(page.getByRole('button', { name: 'Accept & start scoring' })).toBeVisible({
      timeout: 30_000,
    });
    const after = await page.getByTestId('versus-teams').innerText();
    expect(after).toBe(before);
  });

  test('Quick preset reaches the reveal without a forced pause', async ({ page }) => {
    const t = tag();
    const a = `${t}-Q1`;
    const b = `${t}-Q2`;

    await addPlayer(page, a);
    await addPlayer(page, b);

    await startMode(page, 'Team Battle');
    await pickPlayers(page, a, b);

    await page.getByRole('button', { name: 'Draw fighters' }).click();
    // Showtime schedules the reveal ~1.5s ahead; Quick must not wait for it.
    await expect(page.getByRole('button', { name: 'Accept & start scoring' })).toBeVisible({
      timeout: 15_000,
    });
  });
});

test.describe('shared state across two devices', () => {
  test('a second browser context converges on the same board', async ({ browser }) => {
    const t = tag();
    const name = `${t}-Shared`;

    const one = await browser.newContext();
    const two = await browser.newContext();
    const pageOne = await one.newPage();
    const pageTwo = await two.newPage();

    try {
      await pageOne.goto('/players');
      await waitForBoard(pageOne);
      test.skip(await isOffline(pageOne), SETUP_HINT);

      await pageOne.getByPlaceholder('Name').fill(name);
      await pageOne.getByRole('button', { name: 'Add player', exact: true }).click();
      await expect(pageOne.getByRole('link', { name, exact: true }).first()).toBeVisible({
        timeout: 20_000,
      });

      // The second device never reloaded — Realtime must deliver the player.
      await pageTwo.goto('/players');
      await waitForBoard(pageTwo);
      await expect(pageTwo.getByRole('link', { name, exact: true }).first()).toBeVisible({
        timeout: 30_000,
      });
    } finally {
      await one.close();
      await two.close();
    }
  });

  test('a late device joins an active session already past its reveal', async ({ browser }) => {
    const t = tag();
    const a = `${t}-Late1`;
    const b = `${t}-Late2`;

    const one = await browser.newContext();
    const two = await browser.newContext();
    const pageOne = await one.newPage();
    const pageTwo = await two.newPage();

    try {
      await pageOne.goto('/players');
      await waitForBoard(pageOne);
      test.skip(await isOffline(pageOne), SETUP_HINT);

      for (const name of [a, b]) {
        await pageOne.getByPlaceholder('Name').fill(name);
        await pageOne.getByRole('button', { name: 'Add player', exact: true }).click();
        await expect(pageOne.getByRole('link', { name, exact: true }).first()).toBeVisible({
          timeout: 20_000,
        });
      }

      await pageOne.goto('/play');
      await waitForBoard(pageOne);
      await pageOne.getByRole('button', { name: 'Start Team Battle' }).click();
      await pageOne.getByRole('button', { name: a, exact: true }).first().click();
      await pageOne.getByRole('button', { name: b, exact: true }).nth(1).click();
      await pageOne.getByRole('button', { name: 'Draw fighters' }).click();
      await expect(pageOne.getByRole('button', { name: 'Accept & start scoring' })).toBeVisible({
        timeout: 30_000,
      });
      const teamsOne = await pageOne.getByTestId('versus-teams').innerText();

      // A device that arrives AFTER the reveal must land on the finished result
      // with the same fighters — not replay it, and certainly not re-roll.
      await pageTwo.goto('/play');
      await waitForBoard(pageTwo);
      await expect(pageTwo.getByRole('button', { name: 'Accept & start scoring' })).toBeVisible({
        timeout: 30_000,
      });
      expect(await pageTwo.getByTestId('versus-teams').innerText()).toBe(teamsOne);
    } finally {
      await one.close();
      await two.close();
    }
  });
});
