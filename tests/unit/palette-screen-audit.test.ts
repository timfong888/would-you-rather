/**
 * Audit: the four screens that adopted category palettes must not regress
 * back to raw category colours, theme borders, or textMuted for real text.
 *
 * Patterns that must NOT appear in any of the four screens:
 *   - Raw catColor / category.color as a text colour                  → use palette.accentText / palette.chipText
 *   - Raw catColor / category.color as a border                       → use palette.border
 *   - Alpha-tinted category border  `${cat…}30`                       → use palette.border
 *   - colors.textMuted as real-text colour (not the deliberate blur)   → use colors.textSecondary
 *   - colors.border (theme border, ~1.3:1) as a visible outline        → use palette.border
 *
 * The test reads the source files directly — it fails if the bad patterns
 * are reintroduced, and passes on the corrected branch.
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'fs';
import * as path from 'path';

const ROOT = path.resolve(__dirname, '../../app');

const SCREENS = [
  path.join(ROOT, 'game/[id].tsx'),
  path.join(ROOT, 'complete/[id].tsx'),
  path.join(ROOT, 'results/[id].tsx'),
  path.join(ROOT, 'categories/[id].tsx'),
];

// Raw catColor / category.color used as the value of color: or borderColor:, including
// ternary/conditional forms (e.g. `selected ? catColor : x`).
// Template-literal alpha washes like `${catColor}10` are excluded: catColor there is
// immediately followed by `}`, which is in the negative lookahead.
const RAW_CAT_COLOR_TEXT = /(?:color|borderColor):[^,}\n]*\b(?:catColor|category\.color)\b(?![}`])/;
// backgroundColor: catColor or category.color NOT inside a template literal alpha wash.
// Same lookahead: `${catColor}20` → catColor followed by `}` → not matched.
const RAW_CAT_COLOR_BG = /backgroundColor:[^,}\n]*\b(?:catColor|category\.color)\b(?![}`])/;
// Alpha-tinted category border like `${catColor}30` or `${category.color}30` (alpha >= 20 means low contrast)
// Allow `10` (6.25% alpha used as a background wash) but reject 20–ff as border/outline values.
const ALPHA_TINTED_BORDER_PATTERN = /borderColor:\s*`\$\{(?:catColor|category\.color)\}(?:[2-9][0-9a-fA-F]|[a-fA-F][0-9a-fA-F])`/;
// colors.border used as borderColor: (theme border, ~1.3:1 — always fails non-text minimum)
const THEME_BORDER_AS_OUTLINE = /borderColor:\s*colors\.border\b/;

for (const screenPath of SCREENS) {
  const name = path.relative(ROOT, screenPath);
  describe(`screen audit: ${name}`, () => {
    const src = fs.readFileSync(screenPath, 'utf8');

    test('no raw catColor/category.color as text or border color', () => {
      const lineMatches: string[] = [];
      src.split('\n').forEach((line, idx) => {
        if (RAW_CAT_COLOR_TEXT.test(line) || ALPHA_TINTED_BORDER_PATTERN.test(line)) {
          lineMatches.push(`  line ${idx + 1}: ${line.trim()}`);
        }
      });
      assert.equal(
        lineMatches.length,
        0,
        `${name} has raw category colour used as text/border (use palette roles):\n${lineMatches.join('\n')}`,
      );
    });

    test('no raw catColor/category.color as backgroundColor (unfilled)', () => {
      const lineMatches: string[] = [];
      src.split('\n').forEach((line, idx) => {
        if (RAW_CAT_COLOR_BG.test(line)) {
          lineMatches.push(`  line ${idx + 1}: ${line.trim()}`);
        }
      });
      assert.equal(
        lineMatches.length,
        0,
        `${name} has raw category colour as backgroundColor (use palette.ctaFill or an alpha wash):\n${lineMatches.join('\n')}`,
      );
    });

    test('no colors.textMuted as real text colour', () => {
      // Split at textLockedBlur block so the deliberate blur usage is excluded.
      const withoutBlur = src.replace(/textLockedBlur:\s*\{[^}]*\}/gs, '');
      const lineMatches: string[] = [];
      withoutBlur.split('\n').forEach((line, idx) => {
        if (/color:\s*colors\.textMuted/.test(line)) {
          lineMatches.push(`  line ${idx + 1}: ${line.trim()}`);
        }
      });
      assert.equal(
        lineMatches.length,
        0,
        `${name} uses colors.textMuted for real text (use colors.textSecondary):\n${lineMatches.join('\n')}`,
      );
    });

    test('no theme colors.border used as borderColor outline', () => {
      const lineMatches: string[] = [];
      src.split('\n').forEach((line, idx) => {
        if (THEME_BORDER_AS_OUTLINE.test(line)) {
          lineMatches.push(`  line ${idx + 1}: ${line.trim()}`);
        }
      });
      assert.equal(
        lineMatches.length,
        0,
        `${name} uses colors.border as borderColor (use palette.border):\n${lineMatches.join('\n')}`,
      );
    });
  });
}
