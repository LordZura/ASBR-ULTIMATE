import { expect, test } from '@playwright/test';

const ROUTES = ['/', '/play', '/players', '/history', '/stats', '/roster', '/settings'] as const;

/**
 * Regression guard for the bug where whole routes rendered and then stayed
 * invisible.
 *
 * The page wrapper used to be a <motion.div initial={{ opacity: 0, … }}>, so
 * the server-rendered HTML painted at opacity 0 and only became visible once
 * React had hydrated and Framer Motion had run an entrance. Everything in
 * between — the hydration gap, which is seconds on the heavy routes and
 * forever if a bundle stalls — showed a fully laid-out page with nothing on it.
 *
 * Disabling JavaScript reproduces exactly that window and holds it still. No
 * shared board is needed, so unlike the mutating specs this one always runs.
 */
test.describe('content is visible without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  for (const route of ROUTES) {
    test(`${route} renders visible before hydration`, async ({ page }) => {
      await page.goto(route);

      expect(
        await page.locator('main > div').count(),
        `${route} page wrapper is missing`,
      ).toBe(1);

      // The window is deliberately tight. The CSS entrance is 340ms and starts
      // at first paint, so it is done well inside a second; the old JS entrance
      // could not start at all here and would sit at 0 forever. Anything that
      // reintroduces a hydration-gated reveal blows straight through this.
      await expect
        .poll(
          async () =>
            page.evaluate(() => Number(getComputedStyle(document.querySelector('main > div')!).opacity)),
          { timeout: 3_000, message: `${route} renders but stays invisible without JS` },
        )
        .toBe(1);
    });
  }
});

/**
 * Reduced Motion must land on the resting state, not park on the opening
 * frame of an entrance that has been shortened to nothing.
 */
test.describe('reduced motion still shows content', () => {
  test.use({ reducedMotion: 'reduce' });

  test('every route settles fully visible', async ({ page }) => {
    for (const route of ROUTES) {
      await page.goto(route);
      await expect
        .poll(
          async () =>
            page.evaluate(() => {
              const el = document.querySelector('main > div');
              return el ? Number(getComputedStyle(el).opacity) : 0;
            }),
          { timeout: 15_000, message: `${route} never reached full opacity` },
        )
        .toBe(1);
    }
  });
});
