/**
 * Every category palette role must meet its WCAG minimum in dark AND light theme.
 * This test fails on main (before this branch) because paletteForCategory does not exist there.
 *
 * Role minimums (see docs/design/palette.md):
 *   accentText vs pageBg           >= 4.5:1
 *   chipText   vs composited chipBg >= 4.5:1   (chipBg = catColor@12.5% over pageBg)
 *   ctaFill    vs pageBg           >= 3.0:1
 *   onCta      vs ctaFill          >= 4.5:1
 *   border     vs pageBg + surface  >= 3.0:1   (surface is harder target in dark mode)
 *
 * Additional: recipient-actions screen elements (play-another, send-back, match-card,
 * result-banner, heart-divider) all use the same palette roles, so covering the roles
 * covers those elements too.
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { CATEGORIES } from '../../constants/questions';
import { paletteForCategory, contrastRatio, compositeColors, optionPaletteForTheme, CHIP_ALPHA, HERO_ALPHA, SELECTED_ALPHA } from '../../lib/ctaContrast';
import { DARK_COLORS, LIGHT_COLORS } from '../../constants/theme';

const DARK_BG = '#12121F';
const LIGHT_BG = '#F5E6F0';
const DARK_SURFACE = '#1E1E32'; // theme.ts dark surface — harder accentText target in dark mode

for (const category of CATEGORIES) {
  for (const isDark of [true, false]) {
    const theme = isDark ? 'dark' : 'light';
    const pageBg = isDark ? DARK_BG : LIGHT_BG;
    const pal = paletteForCategory(category.color, isDark);

    describe(`${category.id} (${theme})`, () => {
      test('pageBg matches theme', () => {
        assert.equal(pal.pageBg, pageBg);
      });

      test('accentText vs pageBg >= 4.5:1', () => {
        const ratio = contrastRatio(pal.accentText, pageBg);
        assert.ok(
          ratio >= 4.5,
          `${category.id} ${theme}: accentText ${pal.accentText} on ${pageBg} = ${ratio.toFixed(2)}:1 (need 4.5)`,
        );
      });

      if (isDark) {
        test('accentText vs dark surface >= 4.5:1 (send-back/outline buttons)', () => {
          const ratio = contrastRatio(pal.accentText, DARK_SURFACE);
          assert.ok(
            ratio >= 4.5,
            `${category.id} dark: accentText ${pal.accentText} on surface ${DARK_SURFACE} = ${ratio.toFixed(2)}:1 (need 4.5)`,
          );
        });
      }

      test('chipText vs composited chipBg >= 4.5:1', () => {
        const chipBg = compositeColors(category.color, CHIP_ALPHA, pageBg);
        const ratio = contrastRatio(pal.chipText, chipBg);
        assert.ok(
          ratio >= 4.5,
          `${category.id} ${theme}: chipText ${pal.chipText} on chipBg ${chipBg} (${category.color}@12.5% over ${pageBg}) = ${ratio.toFixed(2)}:1 (need 4.5)`,
        );
      });

      test('ctaFill vs pageBg >= 3.0:1', () => {
        const ratio = contrastRatio(pal.ctaFill, pageBg);
        assert.ok(
          ratio >= 3.0,
          `${category.id} ${theme}: ctaFill ${pal.ctaFill} on ${pageBg} = ${ratio.toFixed(2)}:1 (need 3.0)`,
        );
      });

      test('onCta vs ctaFill >= 4.5:1', () => {
        const ratio = contrastRatio(pal.onCta, pal.ctaFill);
        assert.ok(
          ratio >= 4.5,
          `${category.id} ${theme}: onCta ${pal.onCta} on ${pal.ctaFill} = ${ratio.toFixed(2)}:1 (need 4.5)`,
        );
      });

      test('border vs pageBg >= 3.0:1', () => {
        const ratio = contrastRatio(pal.border, pageBg);
        assert.ok(
          ratio >= 3.0,
          `${category.id} ${theme}: border ${pal.border} on ${pageBg} = ${ratio.toFixed(2)}:1 (need 3.0)`,
        );
      });

      if (isDark) {
        test('border vs dark surface >= 3.0:1 (option cards, result banner, match card)', () => {
          const ratio = contrastRatio(pal.border, DARK_SURFACE);
          assert.ok(
            ratio >= 3.0,
            `${category.id} dark: border ${pal.border} on surface ${DARK_SURFACE} = ${ratio.toFixed(2)}:1 (need 3.0)`,
          );
        });
      }

      test('surfaceChipText vs composited chip bg on card surface >= 4.5:1', () => {
        const surface = isDark ? '#1E1E32' : '#FFFFFF';
        const chipBg = compositeColors(category.color, CHIP_ALPHA, surface);
        const ratio = contrastRatio(pal.surfaceChipText, chipBg);
        assert.ok(
          ratio >= 4.5,
          `${category.id} ${theme}: surfaceChipText ${pal.surfaceChipText} on chipBg ${chipBg} = ${ratio.toFixed(2)}:1 (need 4.5)`,
        );
      });

      test('surfaceHeroText vs composited hero bg on card surface >= 4.5:1', () => {
        const surface = isDark ? '#1E1E32' : '#FFFFFF';
        const heroBg = compositeColors(category.color, HERO_ALPHA, surface);
        const ratio = contrastRatio(pal.surfaceHeroText, heroBg);
        assert.ok(
          ratio >= 4.5,
          `${category.id} ${theme}: surfaceHeroText ${pal.surfaceHeroText} on heroBg ${heroBg} = ${ratio.toFixed(2)}:1 (need 4.5)`,
        );
      });

      if (isDark) {
        test('ctaFill vs dark card surface >= 3.0:1 (feed CTA on card)', () => {
          const ratio = contrastRatio(pal.ctaFill, '#1E1E32');
          assert.ok(
            ratio >= 3.0,
            `${category.id} dark: ctaFill ${pal.ctaFill} on surface #1E1E32 = ${ratio.toFixed(2)}:1 (need 3.0)`,
          );
        });
      }
    });
  }
}

// Option palette: fixed option A/B roles, both themes.
const LIGHT_SURFACE = '#FFFFFF';
const DARK_SURFACE_CONST = '#1E1E32';

for (const isDark of [true, false]) {
  const theme = isDark ? 'dark' : 'light';
  const surface = isDark ? DARK_SURFACE_CONST : LIGHT_SURFACE;
  const pal = optionPaletteForTheme(isDark);

  describe(`option palette (${theme})`, () => {
    test('textA vs card surface >= 4.5:1', () => {
      const ratio = contrastRatio(pal.textA, surface);
      assert.ok(ratio >= 4.5, `${theme}: textA ${pal.textA} on ${surface} = ${ratio.toFixed(2)}:1 (need 4.5)`);
    });

    test('textB vs card surface >= 4.5:1', () => {
      const ratio = contrastRatio(pal.textB, surface);
      assert.ok(ratio >= 4.5, `${theme}: textB ${pal.textB} on ${surface} = ${ratio.toFixed(2)}:1 (need 4.5)`);
    });

    test('badgeLabelA vs composited badge bg (solidFillA) >= 4.5:1', () => {
      const badgeBg = compositeColors(pal.solidFillA, CHIP_ALPHA, surface);
      const ratio = contrastRatio(pal.badgeLabelA, badgeBg);
      assert.ok(ratio >= 4.5, `${theme}: badgeLabelA ${pal.badgeLabelA} on ${badgeBg} (solidFillA@12.5% over ${surface}) = ${ratio.toFixed(2)}:1 (need 4.5)`);
    });

    test('badgeLabelB vs composited badge bg (solidFillB) >= 4.5:1', () => {
      const badgeBg = compositeColors(pal.solidFillB, CHIP_ALPHA, surface);
      const ratio = contrastRatio(pal.badgeLabelB, badgeBg);
      assert.ok(ratio >= 4.5, `${theme}: badgeLabelB ${pal.badgeLabelB} on ${badgeBg} (solidFillB@12.5% over ${surface}) = ${ratio.toFixed(2)}:1 (need 4.5)`);
    });

    test('borderA vs card surface >= 3.0:1', () => {
      const ratio = contrastRatio(pal.borderA, surface);
      assert.ok(ratio >= 3.0, `${theme}: borderA ${pal.borderA} on ${surface} = ${ratio.toFixed(2)}:1 (need 3.0)`);
    });

    test('borderB vs card surface >= 3.0:1', () => {
      const ratio = contrastRatio(pal.borderB, surface);
      assert.ok(ratio >= 3.0, `${theme}: borderB ${pal.borderB} on ${surface} = ${ratio.toFixed(2)}:1 (need 3.0)`);
    });

    test('onFillA vs solidFillA >= 4.5:1', () => {
      const ratio = contrastRatio(pal.onFillA, pal.solidFillA);
      assert.ok(ratio >= 4.5, `${theme}: onFillA ${pal.onFillA} on ${pal.solidFillA} = ${ratio.toFixed(2)}:1 (need 4.5)`);
    });

    test('onFillB vs solidFillB >= 4.5:1', () => {
      const ratio = contrastRatio(pal.onFillB, pal.solidFillB);
      assert.ok(ratio >= 4.5, `${theme}: onFillB ${pal.onFillB} on ${pal.solidFillB} = ${ratio.toFixed(2)}:1 (need 4.5)`);
    });

    test('selectedTextA vs composited selected bg A >= 4.5:1', () => {
      const selBg = compositeColors(pal.solidFillA, SELECTED_ALPHA, surface);
      const ratio = contrastRatio(pal.selectedTextA, selBg);
      assert.ok(ratio >= 4.5, `${theme}: selectedTextA ${pal.selectedTextA} on ${selBg} = ${ratio.toFixed(2)}:1 (need 4.5)`);
    });

    test('selectedTextB vs composited selected bg B >= 4.5:1', () => {
      const selBg = compositeColors(pal.solidFillB, SELECTED_ALPHA, surface);
      const ratio = contrastRatio(pal.selectedTextB, selBg);
      assert.ok(ratio >= 4.5, `${theme}: selectedTextB ${pal.selectedTextB} on ${selBg} = ${ratio.toFixed(2)}:1 (need 4.5)`);
    });

    // Light mode: also verify against pageBg composite (harder than surface).
    // OptionButton renders over pageBg; feed option rows use colors.background = pageBg.
    if (!isDark) {
      const LIGHT_PAGE_BG = '#F5E6F0';

      test('badgeLabelA vs badge bg over page bg >= 4.5:1 (feed option rows)', () => {
        const badgeBg = compositeColors(pal.solidFillA, CHIP_ALPHA, LIGHT_PAGE_BG);
        const ratio = contrastRatio(pal.badgeLabelA, badgeBg);
        assert.ok(ratio >= 4.5, `light: badgeLabelA ${pal.badgeLabelA} on ${badgeBg} (solidFillA@12.5% over ${LIGHT_PAGE_BG}) = ${ratio.toFixed(2)}:1 (need 4.5)`);
      });

      test('badgeLabelB vs badge bg over page bg >= 4.5:1 (feed option rows)', () => {
        const badgeBg = compositeColors(pal.solidFillB, CHIP_ALPHA, LIGHT_PAGE_BG);
        const ratio = contrastRatio(pal.badgeLabelB, badgeBg);
        assert.ok(ratio >= 4.5, `light: badgeLabelB ${pal.badgeLabelB} on ${badgeBg} (solidFillB@12.5% over ${LIGHT_PAGE_BG}) = ${ratio.toFixed(2)}:1 (need 4.5)`);
      });

      test('selectedTextA vs selected bg over page bg >= 4.5:1', () => {
        const selBg = compositeColors(pal.solidFillA, SELECTED_ALPHA, LIGHT_PAGE_BG);
        const ratio = contrastRatio(pal.selectedTextA, selBg);
        assert.ok(ratio >= 4.5, `light: selectedTextA ${pal.selectedTextA} on ${selBg} (solidFillA@8.2% over ${LIGHT_PAGE_BG}) = ${ratio.toFixed(2)}:1 (need 4.5)`);
      });

      test('selectedTextB vs selected bg over page bg >= 4.5:1', () => {
        const selBg = compositeColors(pal.solidFillB, SELECTED_ALPHA, LIGHT_PAGE_BG);
        const ratio = contrastRatio(pal.selectedTextB, selBg);
        assert.ok(ratio >= 4.5, `light: selectedTextB ${pal.selectedTextB} on ${selBg} (solidFillB@8.2% over ${LIGHT_PAGE_BG}) = ${ratio.toFixed(2)}:1 (need 4.5)`);
      });
    }
  });
}

// Theme typography: textSecondary must meet 4.5:1 on the page background.
// Covers: "QUESTION X OF Y", "← All Categories", nav links, disclosure
// ("Your answer is recorded anonymously…"), hint ("Tap an option…"),
// and "✕ Leave Category" — all use colors.textSecondary on page background.
describe('theme textSecondary contrast', () => {
  test('dark textSecondary vs dark bg >= 4.5:1', () => {
    const ratio = contrastRatio(DARK_COLORS.textSecondary, DARK_BG);
    assert.ok(
      ratio >= 4.5,
      `dark textSecondary ${DARK_COLORS.textSecondary} on ${DARK_BG} = ${ratio.toFixed(2)}:1 (need 4.5)`,
    );
  });

  test('light textSecondary vs light bg >= 4.5:1', () => {
    const ratio = contrastRatio(LIGHT_COLORS.textSecondary, LIGHT_BG);
    assert.ok(
      ratio >= 4.5,
      `light textSecondary ${LIGHT_COLORS.textSecondary} on ${LIGHT_BG} = ${ratio.toFixed(2)}:1 (need 4.5)`,
    );
  });
});

// Disabled confirm button ("PICK AN OPTION FIRST"):
// background = colors.surfaceLight, text = colors.textSecondary.
// This fails on main where textMuted (#9090A8 / #7070A0) is used instead.
const LIGHT_SURFACE_LIGHT = '#EDD5E8'; // LIGHT_COLORS.surfaceLight
const DARK_SURFACE_LIGHT = '#2A2A45';  // DARK_COLORS.surfaceLight

describe('disabled confirm button contrast', () => {
  test('dark: textSecondary vs surfaceLight >= 4.5:1', () => {
    const ratio = contrastRatio(DARK_COLORS.textSecondary, DARK_SURFACE_LIGHT);
    assert.ok(
      ratio >= 4.5,
      `dark disabled button: textSecondary ${DARK_COLORS.textSecondary} on surfaceLight ${DARK_SURFACE_LIGHT} = ${ratio.toFixed(2)}:1 (need 4.5)`,
    );
  });

  test('light: textSecondary vs surfaceLight >= 4.5:1', () => {
    const ratio = contrastRatio(LIGHT_COLORS.textSecondary, LIGHT_SURFACE_LIGHT);
    assert.ok(
      ratio >= 4.5,
      `light disabled button: textSecondary ${LIGHT_COLORS.textSecondary} on surfaceLight ${LIGHT_SURFACE_LIGHT} = ${ratio.toFixed(2)}:1 (need 4.5)`,
    );
  });
});

// Option card body text (unselected):
// background = colors.surface (#FFFFFF light / #1E1E32 dark), text = colors.text.
// Covers the main option A and B text in both pre-answer and answered states.
const LIGHT_CARD_SURFACE = '#FFFFFF'; // LIGHT_COLORS.surface
const DARK_CARD_SURFACE = '#1E1E32';  // DARK_COLORS.surface

describe('option card body text (unselected) contrast', () => {
  test('dark: colors.text vs surface >= 4.5:1', () => {
    const ratio = contrastRatio(DARK_COLORS.text, DARK_CARD_SURFACE);
    assert.ok(
      ratio >= 4.5,
      `dark option text: ${DARK_COLORS.text} on surface ${DARK_CARD_SURFACE} = ${ratio.toFixed(2)}:1 (need 4.5)`,
    );
  });

  test('light: colors.text vs surface >= 4.5:1', () => {
    const ratio = contrastRatio(LIGHT_COLORS.text, LIGHT_CARD_SURFACE);
    assert.ok(
      ratio >= 4.5,
      `light option text: ${LIGHT_COLORS.text} on surface ${LIGHT_CARD_SURFACE} = ${ratio.toFixed(2)}:1 (need 4.5)`,
    );
  });
});

// ---- findings 1-4: VoteBar / result-card / QuestionCard / OptionButton option palette roles ----
// These findings were fixed on fb5b826 by calibrating compositeBase correctly.
// Tests below lock the contracts so they cannot regress.
//
// Finding 1: results screen VoteBar badge (solidFill bg, onFill text) and
//            yourChoice row (card surface, textA/B) — covered by onFillA/B and textA/B tests above.
// Finding 4: OptionButton unselected badge uses solidFill@CHIP_ALPHA over colors.surface.
//            Light surface (#FFFFFF) is lighter than pageBg, giving higher contrast — calibrating
//            against pageBg is the harder target → values also pass on white surface.
// Explicit: verify badgeLabel on WHITE surface (the actual OptionButton render context).
describe('option palette: badgeLabel vs badge bg on card surface (OptionButton light)', () => {
  const pal = optionPaletteForTheme(false);
  const LIGHT_SURFACE_LOCAL = '#FFFFFF';

  test('badgeLabelA vs solidFillA@CHIP_ALPHA over WHITE card surface >= 4.5:1 (OptionButton)', () => {
    const badgeBg = compositeColors(pal.solidFillA, CHIP_ALPHA, LIGHT_SURFACE_LOCAL);
    const ratio = contrastRatio(pal.badgeLabelA, badgeBg);
    assert.ok(ratio >= 4.5, `light OptionButton: badgeLabelA ${pal.badgeLabelA} on badge bg ${badgeBg} = ${ratio.toFixed(2)}:1 (need 4.5)`);
  });

  test('badgeLabelB vs solidFillB@CHIP_ALPHA over WHITE card surface >= 4.5:1 (OptionButton)', () => {
    const badgeBg = compositeColors(pal.solidFillB, CHIP_ALPHA, LIGHT_SURFACE_LOCAL);
    const ratio = contrastRatio(pal.badgeLabelB, badgeBg);
    assert.ok(ratio >= 4.5, `light OptionButton: badgeLabelB ${pal.badgeLabelB} on badge bg ${badgeBg} = ${ratio.toFixed(2)}:1 (need 4.5)`);
  });
});

// Finding 5: ctaFill vs dark card surface — already covered above by the per-category
// 'ctaFill vs dark card surface >= 3.0:1 (feed CTA on card)' tests added in fb5b826.
// Findings 2 & 3: surfaceChipText / surfaceHeroText vs card surface — covered by the
// 'surfaceChipText' and 'surfaceHeroText' per-category tests above.

// Answered-state element mapping (issue 534 — third screenshot):
// These roles cover all five elements Tim highlighted on the answered screen.
// The per-category tests above verify every category × both themes; this block
// names the mapping explicitly so a future reader can trace UI element → role.
//
//   "Send this question to a friend" button fill  → palette.ctaFill vs pageBg ≥3:1 ✓ (covered above)
//   "Send this question to a friend" button text  → palette.onCta vs ctaFill ≥4.5:1 ✓
//   "NEXT QUESTION →" button text                 → palette.accentText vs pageBg ≥4.5:1 ✓
//   "NEXT QUESTION →" button border               → palette.border vs pageBg ≥3:1 ✓
//   Category badge (e.g. "WILDEST DREAMS") text   → palette.chipText vs composited chipBg ≥4.5:1 ✓
//   "QUESTION n OF 35" label                      → colors.textSecondary vs pageBg ≥4.5:1 ✓
//   Unselected option A/B body text               → colors.text vs surface ≥4.5:1 ✓ (tested above)
