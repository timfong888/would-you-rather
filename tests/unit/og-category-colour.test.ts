// Tests for per-category OG card colours (issue #490 follow-up).
// 1. Every category colour in the mirror produces WCAG AA (4.5:1) contrast for white text
//    at the lightest gradient stop (darken factor 0.6).
// 2. Every category in constants/questions.ts has a colour entry in api/_lib/data.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CATEGORIES } from '../../constants/questions';
// @ts-ignore plain JS edge mirror
import * as mirror from '../../api/_lib/data.js';
// @ts-ignore named export from plain JS
import { categoryGradient } from '../../api/og.js';

// WCAG relative luminance (IEC 61966-2-1 sRGB).
function srgbToLinear(c: number): number {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}
function luminance(r: number, g: number, b: number): number {
  return 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b);
}
function contrastRatio(l1: number, l2: number): number {
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

// Darken a hex colour by factor f (0=black, 1=original) — mirrors the logic in api/og.js.
function darkenHex(hex: string, f: number): [number, number, number] {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return [Math.round(r * f), Math.round(g * f), Math.round(b * f)];
}

const mirrorCatMap = new Map<string, { color?: string }>(
  (mirror.CATEGORIES as { id: string; color?: string }[]).map((c) => [c.id, c]),
);

for (const cat of CATEGORIES) {
  test(`category ${cat.id}: color present in mirror`, () => {
    const m = mirrorCatMap.get(cat.id);
    assert.ok(m, `${cat.id} missing from api/_lib/data.js mirror`);
    assert.ok(m.color, `${cat.id} has no color in mirror (run npx tsx scripts/sync-data-js.ts)`);
    assert.equal(m.color, cat.color, `mirror color mismatch for ${cat.id}`);
  });

  test(`category ${cat.id}: white text on darken(${cat.color}, 0.6) reaches WCAG AA 4.5:1`, () => {
    const [r, g, b] = darkenHex(cat.color, 0.6);
    const bgL = luminance(r, g, b);
    const whiteL = 1.0;
    const cr = contrastRatio(whiteL, bgL);
    assert.ok(
      cr >= 4.5,
      `${cat.id} (${cat.color}): white text contrast ${cr.toFixed(2)}:1 < 4.5:1 on darken(0.6) = rgb(${r},${g},${b})`,
    );
  });

  test(`categoryGradient(${cat.color}) returns a CSS gradient string`, () => {
    const grad = categoryGradient(cat.color);
    assert.ok(typeof grad === 'string', 'categoryGradient should return a string');
    assert.ok(grad.startsWith('linear-gradient'), `expected linear-gradient, got: ${grad}`);
  });
}
