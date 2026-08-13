import { expect, test } from '@playwright/test';
import {
  addPlayer,
  pickPlayers,
  requireLiveBoard,
  startMode,
  tag,
  useQuickPreset,
  waitForBoard,
} from './helpers';

test.describe('Community Ranked', () => {
  test.beforeEach(async ({ page }) => {
    await useQuickPreset(page);
    await requireLiveBoard(page);
  });

  test('completes a six-ban phase and reaches selection', async ({ page }) => {
    const t = tag();
    const a = `${t}-R1`;
    const b = `${t}-R2`;

    await addPlayer(page, a);
    await addPlayer(page, b);

    await startMode(page, 'Community Ranked');
    await pickPlayers(page, a, b);
    await page.getByRole('button', { name: 'Start the ban phase' }).click();

    await expect(page.getByText('Ban 1 of 6')).toBeVisible({ timeout: 20_000 });

    // Ban six distinct fighters by always taking the first card still on offer.
    // Banned cards stop being clickable, so "first" advances each time.
    const grid = page.getByTestId('fighter-grid');
    for (let i = 0; i < 6; i += 1) {
      await expect(page.getByText(`Ban ${i + 1} of 6`)).toBeVisible({ timeout: 20_000 });
      await grid.getByRole('button').first().click();
      await page.waitForTimeout(350);
    }

    await expect(page.getByText('Game 1')).toBeVisible({ timeout: 25_000 });
  });
});

test.describe('Draft Arena', () => {
  test.beforeEach(async ({ page }) => {
    await useQuickPreset(page);
    await requireLiveBoard(page);
  });

  test('drafts all six fighters in snake order', async ({ page }) => {
    const t = tag();
    const a = `${t}-D1`;
    const b = `${t}-D2`;

    await addPlayer(page, a);
    await addPlayer(page, b);

    await startMode(page, 'Draft Arena');
    await pickPlayers(page, a, b);
    await page.getByRole('button', { name: 'Turn over six fighters' }).click();

    await expect(page.getByText('The table')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/Pick 1 of 6/)).toBeVisible({ timeout: 20_000 });

    const pool = page.getByTestId('draft-pool');
    for (let i = 0; i < 6; i += 1) {
      await expect(page.getByText(new RegExp(`Pick ${i + 1} of 6`))).toBeVisible({ timeout: 20_000 });
      await pool.getByRole('button').first().click();
      await page.waitForTimeout(400);
    }

    await expect(page.getByText('Arrange your three')).toBeVisible({ timeout: 25_000 });
  });
});

test.describe('Better Team Battle', () => {
  test.beforeEach(async ({ page }) => {
    await useQuickPreset(page);
    await requireLiveBoard(page);
  });

  test('builds a 2v2 event and records fixture progress', async ({ page }) => {
    const t = tag();
    const names = [`${t}-B1`, `${t}-B2`, `${t}-B3`, `${t}-B4`];

    for (const n of names) await addPlayer(page, n);

    await startMode(page, 'Better Team Battle');

    await page.getByRole('button', { name: '2 v 2' }).click();
    await page.getByRole('button', { name: 'Shuffle players into teams' }).click();
    await page.getByRole('button', { name: 'Build the fixtures' }).click();

    await expect(page.getByText('Fixture 1')).toBeVisible({ timeout: 25_000 });
    await expect(page.getByText('Fixture 2')).toBeVisible();

    // Open fixture 1 and take it 2–0.
    await page.getByText('Fixture 1').click();
    const winButtons = page.getByRole('button', { name: /wins$/ });
    await winButtons.first().click();
    await page.waitForTimeout(400);
    await winButtons.first().click();
    await page.waitForTimeout(400);

    await expect(page.getByRole('button', { name: 'Confirm fixture result' })).toBeVisible({
      timeout: 20_000,
    });
  });
});

test.describe('responsive navigation', () => {
  test('phone layout exposes thumb navigation and every section', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'Phone-only check.');
    await useQuickPreset(page);
    await page.goto('/');
    await waitForBoard(page);

    const nav = page.getByRole('navigation', { name: 'Primary' }).last();
    await expect(nav).toBeVisible();

    // `exact` matters here: "Play" is a prefix of "Players".
    for (const [label, heading] of [
      ['Play', 'Start a battle'],
      ['Players', 'Players'],
      ['History', 'History'],
      ['Stats', 'Statistics'],
      ['Roster', 'Roster & Tiers'],
      ['Settings', 'Settings'],
    ] as const) {
      await nav.getByRole('link', { name: label, exact: true }).click();
      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible({
        timeout: 20_000,
      });
    }

    // Nothing may overflow the viewport horizontally.
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(2);
  });

  test('no route widens the layout viewport on a phone', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'phone', 'Phone-only check.');
    await useQuickPreset(page);

    // Mobile Chrome GROWS the layout viewport to fit any horizontal overflow,
    // which zooms the whole page out rather than showing a scrollbar. So the
    // real invariant isn't "no scrollbar" — it's that the layout viewport still
    // equals the device width. A wide table or chip row inside a grid item
    // (which defaults to `min-width: auto`) is the usual way this breaks.
    for (const route of ['/', '/play', '/players', '/history', '/stats', '/roster', '/settings']) {
      await page.goto(route);
      await waitForBoard(page);
      const metrics = await page.evaluate(() => ({
        layout: window.innerWidth,
        visual: window.visualViewport?.width ?? window.innerWidth,
        scrollWidth: document.documentElement.scrollWidth,
      }));
      expect(metrics.layout, `${route} widened the layout viewport`).toBe(metrics.visual);
      expect(metrics.scrollWidth, `${route} overflows horizontally`).toBeLessThanOrEqual(
        metrics.layout + 1,
      );
    }
  });
});
