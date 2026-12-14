/**
 * Game screen button contrast — WCAG AA (4.5:1 text, 3:1 fill edge).
 *
 * Covers:
 *   - Share CTA button (filled): ctaTokensForTheme
 *   - Next/See-Results button (outlined): nextTextTokenForTheme
 *   - Disabled confirm button ("PICK AN OPTION FIRST"): textMuted on surfaceLight
 *   - Helper / hint text ("Tap an option…", "Your answer is recorded…", "Leave Category"):
 *       textMuted on page background
 *
 * Both dark and light theme, all categories including kids.
 * "Link copied" state uses the same colour tokens as normal → no separate test needed.
 *
 * This test FAILS on main before the fix because:
 *   - nextTextTokenForTheme does not exist yet
 *   - textMuted values in both themes are below 4.5:1
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { CATEGORIES } from '../../constants/questions';
import {
  ctaTokensForTheme,
  nextTextTokenForTheme,
  contrastRatio,
} from '../../lib/ctaContrast';
import { LIGHT_COLORS, DARK_COLORS } from '../../constants/theme';

const DARK_BG = '#12121F';
const LIGHT_BG = '#F5E6F0';
// constants/theme.ts surfaceLight values
const LIGHT_SURFACE_LIGHT = '#EDD5E8';
const DARK_SURFACE_LIGHT = '#2A2A45';

const MIN_TEXT = 4.5;
const MIN_FILL = 3.0;

for (const category of CATEGORIES) {
  for (const isDark of [true, false]) {
    const theme = isDark ? 'dark' : 'light';
    const pageBg = isDark ? DARK_BG : LIGHT_BG;

    describe(`${category.id} (${theme})`, () => {
      // ── Share CTA button (filled) ───────────────────────────────────────────
      const { ctaBg, ctaText } = ctaTokensForTheme(category.color, isDark);

      test('share: ctaText vs ctaBg meets 4.5:1', () => {
        const ratio = contrastRatio(ctaBg, ctaText);
        assert.ok(
          ratio >= MIN_TEXT,
          `share ${category.id} ${theme}: text ${ctaText} on ${ctaBg} = ${ratio.toFixed(2)}:1 (need ${MIN_TEXT})`,
        );
      });

      test('share: ctaBg vs page bg meets 3:1', () => {
        const ratio = contrastRatio(ctaBg, pageBg);
        assert.ok(
          ratio >= MIN_FILL,
          `share ${category.id} ${theme}: fill ${ctaBg} on ${pageBg} = ${ratio.toFixed(2)}:1 (need ${MIN_FILL})`,
        );
      });

      // ── Next / See-Results button (outlined) ───────────────────────────────
      const nextText = nextTextTokenForTheme(category.color, isDark);

      test('next: text vs page bg meets 4.5:1', () => {
        const ratio = contrastRatio(nextText, pageBg);
        assert.ok(
          ratio >= MIN_TEXT,
          `next ${category.id} ${theme}: text/border ${nextText} on ${pageBg} = ${ratio.toFixed(2)}:1 (need ${MIN_TEXT})`,
        );
      });

      test('next: border vs page bg meets 3:1', () => {
        const ratio = contrastRatio(nextText, pageBg);
        assert.ok(
          ratio >= MIN_FILL,
          `next ${category.id} ${theme}: border ${nextText} on ${pageBg} = ${ratio.toFixed(2)}:1 (need ${MIN_FILL})`,
        );
      });
    });
  }
}

// ── Disabled confirm button and helper text (theme-level, not per-category) ──

for (const isDark of [true, false]) {
  const theme = isDark ? 'dark' : 'light';
  const colors = isDark ? DARK_COLORS : LIGHT_COLORS;
  const pageBg = isDark ? DARK_BG : LIGHT_BG;
  const surfaceLight = isDark ? DARK_SURFACE_LIGHT : LIGHT_SURFACE_LIGHT;

  describe(`disabled button + helper text (${theme})`, () => {
    test('helper text: textMuted vs page bg meets 4.5:1', () => {
      const ratio = contrastRatio(colors.textMuted, pageBg);
      assert.ok(
        ratio >= MIN_TEXT,
        `${theme}: helper text ${colors.textMuted} on page bg ${pageBg} = ${ratio.toFixed(2)}:1 (need ${MIN_TEXT})`,
      );
    });

    test('disabled button: textMuted vs surfaceLight meets 4.5:1', () => {
      const ratio = contrastRatio(colors.textMuted, surfaceLight);
      assert.ok(
        ratio >= MIN_TEXT,
        `${theme}: disabled text ${colors.textMuted} on surfaceLight ${surfaceLight} = ${ratio.toFixed(2)}:1 (need ${MIN_TEXT})`,
      );
    });
  });
}
