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
 * Also guards UX regressions (issue 545):
 *   - Skip button must not be gated on !nextLocked (hides it for locked-next questions)
 *
 * Tests read the source files directly so they catch future regressions at CI time.
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'fs';
import * as path from 'path';
import { navigateForSkip, type SkipContext } from '../../lib/skipRoute';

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

// ---- UX regression guards --------------------------------------------------

// Skip button (issue 545):
//   1. Must not be gated on !nextLocked (hides it when next is paywalled)
//   2. Must render when isLastInCategory=true (nextQuestion=null on the terminal question)
//   3. handleSkip() must route to /complete when isLastInCategory (not browseHrefFor)
describe('game screen skip button regressions (issue 545)', () => {
  const gameSrc = fs.readFileSync(path.join(APP_ROOT, 'game/[id].tsx'), 'utf8');

  test('skip render block does not contain !nextLocked guard', () => {
    const forbidden = /nextQuestion\s*&&\s*!nextLocked/;
    assert.ok(
      !forbidden.test(gameSrc),
      'game/[id].tsx: skip button is still gated on !nextLocked — remove the !nextLocked guard from the render condition (issue 545)',
    );
  });

  test('skip render condition includes isLastInCategory (shows on final question)', () => {
    // Forbidden: `{nextQuestion && (` alone — hides skip when nextQuestion=null
    // on the last question of a category.
    const onlyNextQuestion = /\{nextQuestion\s*&&\s*\(/;
    assert.ok(
      !onlyNextQuestion.test(gameSrc),
      'game/[id].tsx: skip render condition is gated only on nextQuestion — add isLastInCategory so skip shows on the final question (issue 545)',
    );
  });

  test('handleSkip routes to /complete when isLastInCategory (behavioral, issue 545)', () => {
    // Exercises navigateForSkip directly — proves routing, not just source patterns.
    const ctx: SkipContext = {
      isLastInCategory: true,
      nextQuestion: null,
      catId: 'high-life',
      endsFreeSet: false,
      nextLocked: false,
      id: 'hl-5',
      nextIdx: 5,
    };
    const pushed: string[] = [];
    navigateForSkip(ctx, (url) => pushed.push(url), () => '/');
    assert.equal(pushed.length, 1, 'exactly one push on skip');
    assert.ok(
      pushed[0].startsWith('/complete/high-life'),
      `expected /complete/high-life..., got ${pushed[0]} (issue 545: terminal question must route to /complete/)`,
    );
  });

  test('handleSkip routes to /unlock when nextLocked (behavioral, locked-next skip, issue 545)', () => {
    // Proves the locked-next skip route via actual execution, not source scanning.
    const ctx: SkipContext = {
      isLastInCategory: false,
      nextQuestion: { id: 'hl-6' },
      catId: 'high-life',
      endsFreeSet: false,
      nextLocked: true,
      id: 'hl-5',
      nextIdx: 5,
    };
    const pushed: string[] = [];
    navigateForSkip(ctx, (url) => pushed.push(url), () => '/');
    assert.equal(pushed.length, 1, 'exactly one push on skip');
    assert.ok(
      pushed[0].startsWith('/unlock/high-life'),
      `expected /unlock/high-life, got ${pushed[0]} (issue 545: locked-next skip must navigate to upgrade page)`,
    );
  });
});
