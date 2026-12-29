/**
 * Acceptance tests for issue #527: Watch swipe between Random and Categories.
 * https://github.com/timfong888/would-you-rather/issues/527
 *
 * These tests assert on files the coder must create under targets/watch/.
 * They MUST fail before implementation (file not found) and pass after.
 *
 * Run: tsx --test tests/unit/watch-swipe-navigation.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const CONTENT_VIEW = 'targets/watch/ContentView.swift';
const TARGET_CONFIG = 'targets/watch/expo-target.config.js';

// --- AC-527-1: ContentView.swift exists ---

test('AC-527-1: targets/watch/ContentView.swift exists', () => {
  assert.ok(
    existsSync(CONTENT_VIEW),
    `${CONTENT_VIEW} not found — create targets/watch/ContentView.swift`
  );
});

// --- AC-527-2: Swipe navigation uses TabView with page style ---

test('AC-527-2: TabView uses .tabViewStyle(.page) for swipe navigation', () => {
  assert.ok(existsSync(CONTENT_VIEW), `${CONTENT_VIEW} not found`);
  const src = readFileSync(CONTENT_VIEW, 'utf8');
  assert.ok(
    src.includes('.tabViewStyle(.page)') || src.includes('PageTabViewStyle'),
    'ContentView.swift must use TabView with .tabViewStyle(.page) so the user swipes between pages rather than tapping a tab bar'
  );
});

test('AC-527-2-negative: a TabView without page style does not satisfy the swipe criterion', () => {
  // The assertion above fires when page style is absent even if TabView is present.
  const wrongImpl = 'TabView { RandomPage() CategoriesPage() }'; // no .tabViewStyle(.page)
  const usesPageStyle = wrongImpl.includes('.tabViewStyle(.page)') || wrongImpl.includes('PageTabViewStyle');
  assert.equal(usesPageStyle, false, 'stub correctly lacks page style — our assertion would catch this in a real file');
});

// --- AC-527-3: Random page is present with its icon ---

test('AC-527-3: Random page has "Random" label and a shuffle-style SF Symbol', () => {
  assert.ok(existsSync(CONTENT_VIEW), `${CONTENT_VIEW} not found`);
  const src = readFileSync(CONTENT_VIEW, 'utf8');
  assert.ok(
    src.includes('"Random"') || src.includes("'Random'"),
    'ContentView.swift must include a "Random" label for the Random page'
  );
  assert.ok(
    src.includes('shuffle') || src.includes('random'),
    'ContentView.swift must reference the shuffle SF Symbol (systemName: "shuffle") for the Random page'
  );
});

test('AC-527-3-negative: a file with no Random label is caught', () => {
  const src = '"Categories"'; // only has Categories, no Random
  const hasRandom = src.includes('"Random"') || src.includes("'Random'");
  assert.equal(hasRandom, false, 'stub correctly lacks Random — our assertion would catch this in a real file');
});

// --- AC-527-4: Categories page is present with its icon ---

test('AC-527-4: Categories page has "Categories" label and a grid-style SF Symbol', () => {
  assert.ok(existsSync(CONTENT_VIEW), `${CONTENT_VIEW} not found`);
  const src = readFileSync(CONTENT_VIEW, 'utf8');
  assert.ok(
    src.includes('"Categories"') || src.includes("'Categories'"),
    'ContentView.swift must include a "Categories" label for the Categories page'
  );
  assert.ok(
    src.includes('square.grid') || src.includes('squaregrid') || src.includes('grid'),
    'ContentView.swift must reference a grid SF Symbol (e.g. "square.grid.2x2") for the Categories page'
  );
});

test('AC-527-4-negative: a file with no Categories label is caught', () => {
  const src = '"Random"'; // only has Random, no Categories
  const hasCategories = src.includes('"Categories"') || src.includes("'Categories'");
  assert.equal(hasCategories, false, 'stub correctly lacks Categories — our assertion would catch this in a real file');
});

// --- AC-527-5: Random opens first (precedes Categories in source order) ---

test('AC-527-5: Random page appears before Categories in ContentView.swift (opens first on launch)', () => {
  assert.ok(existsSync(CONTENT_VIEW), `${CONTENT_VIEW} not found`);
  const src = readFileSync(CONTENT_VIEW, 'utf8');
  const randomIdx = src.indexOf('"Random"') !== -1 ? src.indexOf('"Random"') : src.indexOf("'Random'");
  const catIdx = src.indexOf('"Categories"') !== -1 ? src.indexOf('"Categories"') : src.indexOf("'Categories'");
  assert.ok(randomIdx !== -1, '"Random" label not found in ContentView.swift');
  assert.ok(catIdx !== -1, '"Categories" label not found in ContentView.swift');
  assert.ok(
    randomIdx < catIdx,
    'Random page definition must appear before Categories in ContentView.swift; TabView renders the first child on launch'
  );
});

// --- AC-527-6: expo-target.config.js declares type "watch" ---

test('AC-527-6: targets/watch/expo-target.config.js declares type "watch"', () => {
  assert.ok(
    existsSync(TARGET_CONFIG),
    `${TARGET_CONFIG} not found — create it with module.exports = { type: 'watch', ... }`
  );
  // Dynamic import fails if the file is missing; existsSync guard above converts that to an assertion.
  const src = readFileSync(TARGET_CONFIG, 'utf8');
  assert.ok(
    src.includes('"watch"') || src.includes("'watch'"),
    "expo-target.config.js must set type to 'watch'"
  );
});
