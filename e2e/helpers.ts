import { expect, test, type Page } from '@playwright/test';

/**
 * These tests drive the REAL shared board — there is no mock backend, because
 * "everyone sees the same thing" is the feature under test. Each run therefore
 * creates its own throwaway players, prefixed with a unique tag, so repeated
 * runs never collide with each other or with real friend-group data.
 */
export function tag(): string {
  return `T${Date.now().toString(36).slice(-5)}${Math.floor(Math.random() * 900 + 100)}`;
}

export const SETUP_HINT =
  'Shared board unreachable — run supabase/schema.sql once in the Supabase SQL editor (see README).';

/** Wait until the sync engine has settled into some reportable state. */
export async function waitForBoard(page: Page): Promise<void> {
  const badge = page.getByRole('status').first();
  await expect(badge).toBeVisible({ timeout: 30_000 });
  await expect
    .poll(async () => (await badge.textContent())?.trim() ?? '', {
      timeout: 45_000,
      message: 'sync engine never reached a settled state',
    })
    .toMatch(/Live|Offline|Error/i);
}

export async function isOffline(page: Page): Promise<boolean> {
  const text = (await page.getByRole('status').first().textContent()) ?? '';
  if (/offline|error/i.test(text)) return true;
  return (await page.getByText('One-time database setup needed').count()) > 0;
}

/**
 * Gate every mutating spec on a live board.
 *
 * This must run BEFORE the first write: if the shared table doesn't exist yet,
 * the honest outcome is a skip with an actionable message, not a pile of
 * timeouts that bury the one thing the reader needs to know.
 */
export async function requireLiveBoard(page: Page): Promise<void> {
  await page.goto('/players');
  await waitForBoard(page);
  test.skip(await isOffline(page), SETUP_HINT);
}

/** Put this device in Quick so the tests never wait on cinematic timing. */
export async function useQuickPreset(page: Page): Promise<void> {
  await page.addInitScript(() => {
    window.localStorage.setItem(
      'asbr:v2:prefs',
      JSON.stringify({
        state: {
          presentation: 'quick',
          muted: true,
          masterVolume: 0,
          effectsVolume: 0,
          ambienceVolume: 0,
          soundUnlocked: false,
          reducedMotion: true,
          motionIntensity: 0,
          screenShake: false,
          highContrast: false,
          tvMode: false,
          mySide: null,
        },
        version: 1,
      }),
    );
  });
}

export async function addPlayer(page: Page, name: string): Promise<void> {
  if (!page.url().includes('/players')) {
    await page.goto('/players');
    await waitForBoard(page);
  }
  await page.getByPlaceholder('Name').fill(name);
  await page.getByRole('button', { name: 'Add player', exact: true }).click();
  await expect(page.getByRole('link', { name, exact: true }).first()).toBeVisible({
    timeout: 20_000,
  });
}

export async function startMode(page: Page, modeName: string): Promise<void> {
  await page.goto('/play');
  await waitForBoard(page);
  await page.getByRole('button', { name: `Start ${modeName}` }).click();
}

/**
 * The two player pickers render in order — Player 1's row first, then Player
 * 2's — so each name appears twice on the page. `.first()` targets the Player 1
 * row and `.nth(1)` the Player 2 row.
 */
export async function pickPlayers(page: Page, a: string, b: string): Promise<void> {
  await page.getByRole('button', { name: a, exact: true }).first().click();
  await page.getByRole('button', { name: b, exact: true }).nth(1).click();
}
