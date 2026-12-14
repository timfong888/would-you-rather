/**
 * Audit: screens and shared components must not regress to raw option/category colours,
 * theme borders, or textMuted for real text.
 *
 * Forbidden patterns (all files under app/ and components/):
 *   - colors.optionA/B/ALight/BLight as text, border or icon  → use optionPaletteForTheme roles
 *   - Raw catColor / category.color as a text colour           → use palette.accentText / palette.chipText
 *   - Raw catColor / category.color as a border                → use palette.border
 *   - Alpha-tinted category border `${cat…}30`+               → use palette.border
 *   - colors.textMuted as real-text colour (not the deliberate blur) → use colors.textSecondary
 *   - colors.border (theme border, ~1.3:1) as a visible outline → use palette.border
 *
 * Tests read the source files directly so they catch future regressions at CI time.
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'fs';
import * as path from 'path';

const APP_ROOT = path.resolve(__dirname, '../../app');
const COMP_ROOT = path.resolve(__dirname, '../../components');

// ---- pattern definitions ---------------------------------------------------

// Raw option A/B colour as a colour prop value
const RAW_OPTION_COLOR = /(?:color|borderColor|backgroundColor):\s*colors\.option(?:A|B|ALight|BLight)\b/;
// Raw catColor / category.color as color: or borderColor:
const RAW_CAT_COLOR_TEXT = /(?:color|borderColor):\s*(?:catColor|category\.color)\b(?!['"`\d])/;
// backgroundColor: catColor or category.color without an alpha suffix
const RAW_CAT_COLOR_BG = /backgroundColor:\s*(?:catColor|category\.color)\b(?!['"`\d])/;
// Alpha-tinted category border (alpha hex byte ≥ 20 = low contrast)
const ALPHA_TINTED_BORDER = /borderColor:\s*`\$\{(?:catColor|category\.color)\}(?:[2-9][0-9a-fA-F]|[a-fA-F][0-9a-fA-F])`/;
// colors.border as a borderColor outline
const THEME_BORDER_AS_OUTLINE = /borderColor:\s*colors\.border\b/;

// ---- helpers ---------------------------------------------------------------

function collectMatches(src: string, pattern: RegExp, except?: RegExp): string[] {
  return src.split('\n').flatMap((line, idx) => {
    if (except && except.test(line)) return [];
    if (pattern.test(line)) return [`  line ${idx + 1}: ${line.trim()}`];
    return [];
  });
}

// ---- screens ---------------------------------------------------------------

const SCREENS = [
  path.join(APP_ROOT, 'game/[id].tsx'),
  path.join(APP_ROOT, 'complete/[id].tsx'),
  path.join(APP_ROOT, 'results/[id].tsx'),
  path.join(APP_ROOT, 'categories/[id].tsx'),
];

for (const screenPath of SCREENS) {
  const name = path.relative(APP_ROOT, screenPath);
  describe(`screen audit: ${name}`, () => {
    const src = fs.readFileSync(screenPath, 'utf8');

    test('no raw catColor/category.color as text or border color', () => {
      const hits = src.split('\n').flatMap((line, idx) => {
        if (RAW_CAT_COLOR_TEXT.test(line) || ALPHA_TINTED_BORDER.test(line)) return [`  line ${idx + 1}: ${line.trim()}`];
        return [];
      });
      assert.equal(hits.length, 0, `${name} has raw category colour as text/border:\n${hits.join('\n')}`);
    });

    test('no raw catColor/category.color as backgroundColor (unfilled)', () => {
      const hits = collectMatches(src, RAW_CAT_COLOR_BG);
      assert.equal(hits.length, 0, `${name} has raw category colour as backgroundColor:\n${hits.join('\n')}`);
    });

    test('no colors.textMuted as real text colour', () => {
      // Exclude the deliberate textLockedBlur block
      const withoutBlur = src.replace(/textLockedBlur:\s*\{[^}]*\}/gs, '');
      const hits = collectMatches(withoutBlur, /color:\s*colors\.textMuted/);
      assert.equal(hits.length, 0, `${name} uses colors.textMuted for real text:\n${hits.join('\n')}`);
    });

    test('no theme colors.border used as borderColor outline', () => {
      const hits = collectMatches(src, THEME_BORDER_AS_OUTLINE);
      assert.equal(hits.length, 0, `${name} uses colors.border as borderColor:\n${hits.join('\n')}`);
    });
  });
}

// ---- components and additional screens -------------------------------------

const COMPONENTS_AND_SCREENS = [
  path.join(COMP_ROOT, 'OptionButton.tsx'),
  path.join(COMP_ROOT, 'VoteBar.tsx'),
  path.join(COMP_ROOT, 'QuestionCard.tsx'),
  path.join(COMP_ROOT, 'SeoLandingPage.tsx'),
  path.join(APP_ROOT, 'feed/index.tsx'),
  path.join(APP_ROOT, 'results/[id].tsx'),
];

for (const filePath of COMPONENTS_AND_SCREENS) {
  const name = (() => {
    try { return path.relative(COMP_ROOT, filePath); } catch { return path.relative(APP_ROOT, filePath); }
  })();
  const label = fs.existsSync(filePath) ? (filePath.startsWith(COMP_ROOT) ? `component: ${path.basename(filePath)}` : `screen: ${path.relative(APP_ROOT, filePath)}`) : filePath;

  describe(label, () => {
    const src = fs.readFileSync(filePath, 'utf8');

    test('no raw colors.optionA/B used as text, border or icon', () => {
      const hits = collectMatches(src, RAW_OPTION_COLOR);
      assert.equal(hits.length, 0, `${label} uses raw option colour directly (use optionPaletteForTheme roles):\n${hits.join('\n')}`);
    });

    test('no colors.textMuted as text colour', () => {
      const hits = collectMatches(src, /color:\s*colors\.textMuted/);
      assert.equal(hits.length, 0, `${label} uses colors.textMuted for text (use colors.textSecondary):\n${hits.join('\n')}`);
    });

    test('no raw catColor/category.color as text or border color', () => {
      const hits = src.split('\n').flatMap((line, idx) => {
        if (RAW_CAT_COLOR_TEXT.test(line) || ALPHA_TINTED_BORDER.test(line)) return [`  line ${idx + 1}: ${line.trim()}`];
        return [];
      });
      assert.equal(hits.length, 0, `${label} has raw category colour as text/border:\n${hits.join('\n')}`);
    });

    test('no raw catColor/category.color as CTA fill without palette', () => {
      const hits = collectMatches(src, RAW_CAT_COLOR_BG);
      assert.equal(hits.length, 0, `${label} has raw category colour as backgroundColor:\n${hits.join('\n')}`);
    });

    test('no hardcoded #FFFFFF as text on category-colour CTA', () => {
      const hits = collectMatches(src, /color:\s*['"]#FFFFFF['"]/);
      assert.equal(hits.length, 0, `${label} uses hardcoded white as text colour (use palette.onCta):\n${hits.join('\n')}`);
    });
  });
}

// ---- finding-6: disabled confirm button non-text contrast ----
// surfaceLight (#EDD5E8 light / #2A2A45 dark) is 1.14:1 / 1.34:1 against page bg.
// WCAG 1.4.11 requires ≥3:1 for UI component boundaries.
// The fix: use 'transparent' fill so the button shape comes from palette.border (≥3:1).
describe('screen audit: game/[id].tsx disabled confirm button shape', () => {
  const gameSrc = fs.readFileSync(path.join(APP_ROOT, 'game/[id].tsx'), 'utf8');

  test('disabled confirm button does not set backgroundColor: colors.surfaceLight with borderWidth (1.14:1/1.34:1 vs page bg, not ≥3:1)', () => {
    // The disabled state used { backgroundColor: colors.surfaceLight, borderWidth: 1.5, ... }.
    // surfaceLight is 1.14:1 (light) / 1.34:1 (dark) against page bg — fails WCAG 1.4.11.
    // This checks the inline object that combines surfaceLight bg with a border (the button shape).
    // Legitimate surfaceLight uses (progress bar track, consensus bar, etc.) have no borderWidth.
    const hits = gameSrc.split('\n').flatMap((line, idx) => {
      if (line.includes('surfaceLight') && line.includes('backgroundColor') && line.includes('borderWidth')) {
        return [`  line ${idx + 1}: ${line.trim()}`];
      }
      return [];
    });
    assert.equal(
      hits.length,
      0,
      `game/[id].tsx uses surfaceLight as bordered-button background — not ≥3:1 vs page bg:\n${hits.join('\n')}`,
    );
  });
});
