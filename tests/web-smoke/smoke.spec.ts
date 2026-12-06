import { test, expect } from '@playwright/test';

// Free question from the Moral Compass category (first 5 are always free).
const GAME_URL = '/game/mc-1?cat=moral-compass&idx=0';

test('home loads and BrandMark is visible', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Would You Rather?' })).toBeVisible();
  await expect(page.locator('[data-testid="brand-mark"]')).toBeVisible();
});

// Note: this test checks local UI state only. castVote makes a POST that the static
// server cannot handle; the client retries silently. The share button appearing proves
// the UI flow completed, not that the vote reached the API.
test('question opens, vote UI completes, share control renders', async ({ page }) => {
  await page.goto(GAME_URL);

  // Question screen is present
  await expect(page.getByText('WOULD YOU RATHER...')).toBeVisible();

  // Cast a vote: pick option A, then confirm
  await page.locator('[data-testid="option-A"]').click();
  await page.locator('[data-testid="confirm-btn"]').click();

  // UI transitioned to post-vote state: share button is rendered
  await expect(
    page.getByRole('button', { name: 'Share this question' }),
  ).toBeVisible();
});
