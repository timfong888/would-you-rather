/**
 * Every category's CTA tokens must meet WCAG AA in dark AND light theme.
 *
 * Thresholds:
 *   text vs ctaBg      >= 4.5:1
 *   ctaBg vs page bg   >= 3.0:1
 *
 * This test FAILS on main before the ctaContrast helper is wired up.
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { CATEGORIES } from '../../constants/questions';
import { ctaTokensForTheme, contrastRatio } from '../../lib/ctaContrast';

const DARK_BG = '#12121F';
const LIGHT_BG = '#F5E6F0';

const MIN_TEXT_RATIO = 4.5;
const MIN_FILL_RATIO = 3.0;

for (const category of CATEGORIES) {
  for (const isDark of [true, false]) {
    const theme = isDark ? 'dark' : 'light';
    describe(`${category.id} (${theme})`, () => {
      const { ctaBg, ctaText } = ctaTokensForTheme(category.color, isDark);
      const pageBg = isDark ? DARK_BG : LIGHT_BG;

      test('ctaText vs ctaBg meets 4.5:1', () => {
        const ratio = contrastRatio(ctaBg, ctaText);
        assert.ok(
          ratio >= MIN_TEXT_RATIO,
          `${category.id} ${theme}: text ${ctaText} on ${ctaBg} = ${ratio.toFixed(2)}:1 (need ${MIN_TEXT_RATIO})`,
        );
      });

      test('ctaBg vs page background meets 3:1', () => {
        const ratio = contrastRatio(ctaBg, pageBg);
        assert.ok(
          ratio >= MIN_FILL_RATIO,
          `${category.id} ${theme}: fill ${ctaBg} on ${pageBg} = ${ratio.toFixed(2)}:1 (need ${MIN_FILL_RATIO})`,
        );
      });
    });
  }
}
