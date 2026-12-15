/**
 * Acceptance tests for issue #530: kids categories excluded from watch in v1.
 * https://github.com/timfong888/would-you-rather/issues/530
 *
 * Tim, 2026-12-12: accepted option (a) — exclude kids categories from the watch in v1.
 *
 * Missing module note: lib/watchCategories.ts does not exist yet.
 * The coder must create it at exactly that path, exporting `watchCategories(categories)`.
 *
 * Run: tsx --test tests/unit/watch-kids-excluded.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';

// MISSING MODULE (allowed pre-impl exception): lib/watchCategories.ts
// The coder must create this file and export a named function `watchCategories`.
// @ts-ignore
import { watchCategories } from '../../lib/watchCategories';
import { CATEGORIES } from '../../constants/questions';

const WATCH_CATEGORIES_MODULE = 'lib/watchCategories.ts';

// --- AC-530-1: watchCategories module exists ---

test('AC-530-1: lib/watchCategories.ts exists', () => {
  assert.ok(
    existsSync(WATCH_CATEGORIES_MODULE),
    `${WATCH_CATEGORIES_MODULE} not found — create it and export watchCategories(categories)`
  );
});

// --- AC-530-2: watchCategories returns only adult audience categories ---

test('AC-530-2: watchCategories(CATEGORIES) returns only adult audience categories', () => {
  const watchList = watchCategories(CATEGORIES);
  assert.ok(Array.isArray(watchList) && watchList.length > 0, 'watchCategories must return a non-empty array');
  const nonAdult = watchList.filter((c: { audience: string }) => c.audience !== 'adult');
  assert.equal(
    nonAdult.length,
    0,
    `watchCategories must exclude all kids and teen categories; found ${nonAdult.length} non-adult: ${nonAdult.map((c: { id: string }) => c.id).join(', ')}`
  );
});

test('AC-530-2-negative: a list including a kids category fails the check', () => {
  const fakeList = [
    { id: 'high-life', audience: 'adult' },
    { id: 'tiny-choices', audience: 'kids' },
  ];
  const nonAdult = fakeList.filter((c) => c.audience !== 'adult');
  assert.ok(nonAdult.length > 0, 'stub correctly contains a kids category — our assertion would catch this');
});

// --- AC-530-3: watchCategories excludes all known kids and teen category ids ---

test('AC-530-3: watchCategories excludes every category whose audience is "kids" or "teen"', () => {
  const watchList = watchCategories(CATEGORIES) as { id: string; audience: string }[];
  const watchIds = new Set(watchList.map((c) => c.id));

  const excluded = CATEGORIES.filter((c: { audience: string }) => c.audience === 'kids' || c.audience === 'teen');
  assert.ok(excluded.length > 0, 'CATEGORIES must include kids and teen categories for this test to be meaningful');

  for (const cat of excluded) {
    assert.ok(
      !watchIds.has(cat.id),
      `watchCategories must not include ${cat.id} (audience: ${cat.audience})`
    );
  }
});

// --- AC-530-4: watchCategories returns at least all adult categories (no over-filtering) ---

test('AC-530-4: watchCategories returns all adult categories — it only removes non-adult, not adult ones', () => {
  const watchList = watchCategories(CATEGORIES) as { id: string; audience: string }[];
  const watchIds = new Set(watchList.map((c) => c.id));

  const adultCategories = CATEGORIES.filter((c: { audience: string }) => c.audience === 'adult');
  for (const cat of adultCategories) {
    assert.ok(
      watchIds.has(cat.id),
      `watchCategories must include adult category ${cat.id} — it must not over-filter`
    );
  }
});
