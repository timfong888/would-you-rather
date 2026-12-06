import { test, expect } from '@playwright/test';

// Free question from the Moral Compass category (first 5 are always free).
const GAME_URL = '/game/mc-1?cat=moral-compass&idx=0';

test('home loads and BrandMark is visible', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Would You Rather?' })).toBeVisible();
  await expect(page.locator('[data-testid="brand-mark"]')).toBeVisible();
});

test('question opens, vote registers, share control renders', async ({ page }) => {
  await page.goto(GAME_URL);

  // Question screen is present
  await expect(page.getByText('WOULD YOU RATHER...')).toBeVisible();

  // Cast a vote: pick option A, then confirm
  await page.locator('[data-testid="option-A"]').click();
  await page.locator('[data-testid="confirm-btn"]').click();

  // Vote registered: share button appears (it has accessibilityLabel="Share this question")
  await expect(
    page.getByRole('button', { name: 'Share this question' }),
  ).toBeVisible();
});
