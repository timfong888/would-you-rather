/**
 * Route audit tests for issue #551: every entry point into the upgrade/unlock page.
 *
 * These tests FAIL on the old code (before the pill fix):
 *   - category hero pill was a plain View when !sellable, with no onPress handler
 *   - paywallEntry redirected on sellable=false, creating a category → unlock → category loop
 *
 * Tests verify source contracts (file text) rather than rendering components, consistent
 * with the existing test style in this codebase.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { paywallEntry } from '../../lib/access';

const src = (path: string) => readFileSync(path, 'utf8');

// ── Category page ────────────────────────────────────────────────────────────

test('#551 category hero pill is always a Pressable when nextTranche exists (not gated on sellable)', () => {
  const code = src('app/categories/[id].tsx');
  // The pill must render as a Pressable with openUnlock regardless of sellable.
  // Before #551: `sellable ? (<Pressable onPress={openUnlock}…) : (<View…)`
  // After  #551: always `<Pressable onPress={openUnlock}…`
  assert.doesNotMatch(
    code,
    /sellable \? \(\s*<Pressable[\s\S]{0,120}?onPress={openUnlock}/,
    'banner pill must NOT be gated on sellable — it must always be a Pressable',
  );
  // The Pressable with openUnlock must still be present.
  assert.match(code, /{nextTranche && \(\s*<Pressable/, 'nextTranche must render a Pressable unconditionally');
});

test('#551 category hero pill routes to /unlock/<catId> via openUnlock', () => {
  const code = src('app/categories/[id].tsx');
  // openUnlockRoute(categoryId) always returns /unlock/<id> — verified in home-badge.test.ts #438.
  // Here: the pill must call openUnlock (not an inline push).
  assert.match(code, /onPress={openUnlock}/, 'pill must use openUnlock as its press handler');
});

test('#551 category bottom CTA still navigates to /unlock/<catId>', () => {
  const code = src('app/categories/[id].tsx');
  // The bottom CTA Pressable also calls openUnlock.
  const calls = (code.match(/onPress={openUnlock}/g) ?? []).length;
  assert.ok(calls >= 2, `expected ≥2 openUnlock calls (pill + bottom CTA); found ${calls}`);
});

test('#551 locked question row in category list navigates to openUnlock', () => {
  const code = src('app/categories/[id].tsx');
  assert.match(code, /isLocked.*openUnlock\(\)|openUnlock\(\).*isLocked/s,
    'locked question row must call openUnlock()');
});

// ── Game screen ──────────────────────────────────────────────────────────────

test('#551 game screen auto-redirects locked question to /unlock/<catId>', () => {
  const code = src('app/game/[id].tsx');
  assert.match(code, /replaceWhenReady\(router,\s*`\/unlock\/\$\{category\.id\}`\)/,
    'game screen must redirect locked question to /unlock/<catId>');
});

test('#551 game screen fallback Unlock button routes to /unlock/<catId>', () => {
  const code = src('app/game/[id].tsx');
  assert.match(code, /router\.replace\(`\/unlock\/\$\{category\.id\}`\)/,
    'game screen fallback button must replace to /unlock/<catId>');
});

test('#551 game handleNext routes locked next question to /unlock/<catId>', () => {
  const code = src('app/game/[id].tsx');
  assert.match(code, /nextLocked[\s\S]{0,80}router\.push\(`\/unlock\/\$\{catId\}`\)/,
    'handleNext must push /unlock/<catId> when nextLocked');
});

// ── Complete screen ──────────────────────────────────────────────────────────

test('#551 complete upsell card routes to /unlock/<id>', () => {
  const code = src('app/complete/[id].tsx');
  assert.match(code, /router\.push\(`\/unlock\/\$\{id\}`\)/,
    'complete upsell must push /unlock/<id>');
});

// ── Results screen ───────────────────────────────────────────────────────────

test('#551 results handleNextQuestion routes locked next question to /unlock/<cat>', () => {
  const code = src('app/results/[id].tsx');
  assert.match(code, /nextLocked[\s\S]{0,80}router\.push\(`\/unlock\/\$\{cat\}`\)/,
    'results handleNextQuestion must push /unlock/<cat> when nextLocked');
});

// ── Feed screen ──────────────────────────────────────────────────────────────

test('#551 feed handlePlay routes locked question to /unlock/<category>', () => {
  const code = src('app/feed/index.tsx');
  assert.match(code, /isQuestionLocked[\s\S]{0,120}router\.push\(`\/unlock\/\$\{q\.category\}`\)/,
    'feed handlePlay must push /unlock/<category> for locked questions');
});

// ── Unlock screen ────────────────────────────────────────────────────────────

test('#551 unlock already-entitled visitor redirects to /categories/<id>', () => {
  const code = src('app/unlock/[id].tsx');
  assert.match(code, /replaceWhenReady\(router,\s*`\/categories\/\$\{id\s*as\s*string\}`\)/,
    'unlock must redirect already-entitled visitor to /categories/<id>');
});

test('#551 unlock/kids-family redirects to /unlock/tiny-choices (not a dead end)', () => {
  const code = src('app/unlock/kids-family.tsx');
  assert.match(code, /Redirect.*href="\/unlock\/tiny-choices"/,
    'kids-family must redirect to /unlock/tiny-choices');
});

// ── Back / cancel contract ───────────────────────────────────────────────────

test('#551 unlock close button uses router.back() (returns player to where they came from)', () => {
  const code = src('app/unlock/[id].tsx');
  assert.match(code, /router\.back\(\)/, 'unlock close must use router.back()');
  // Must not loop: unlock must NOT push/replace to itself.
  assert.doesNotMatch(code, /router\.(push|replace)\(`?\/unlock\//,
    'unlock must not navigate to another unlock page (would create a loop)');
});

// ── No-loop contract for !sellable state (PR #553 P1) ────────────────────────

test('#551 paywallEntry does NOT redirect when !sellable and there is locked content (no cat → unlock → cat loop)', () => {
  // Before #551: paywallEntry({ unlocked: false, sellable: false }) → 'to-category'
  //   The category hero pill became always-tappable, so tapping sent the user to /unlock/<id>,
  //   which immediately redirected back to /categories/<id>: a silent category→unlock→category loop.
  // After #551: paywallEntry ignores sellable; only unlocked=true causes a redirect.
  //   The unlock page renders "MORE AVAILABLE SOON" instead.
  assert.equal(
    paywallEntry({ entitlementsLoaded: true, navReady: true, unlocked: false, sellable: false }),
    'track-view',
    'paywallEntry must show the unlock page (track-view) when !sellable but content is still locked',
  );
  // unlocked=true (nothing left to sell/open) still redirects correctly.
  assert.equal(
    paywallEntry({ entitlementsLoaded: true, navReady: true, unlocked: true, sellable: false }),
    'to-category',
  );
  // Waits for entitlements before deciding either way.
  assert.equal(
    paywallEntry({ entitlementsLoaded: false, navReady: true, unlocked: false, sellable: false }),
    'wait',
  );
});

test('#551 paywallEntry does not use sellable flag to decide redirection (source contract)', () => {
  // If a future diff re-adds `input.sellable === false` to the redirect path, this test fails.
  const code = src('lib/access.ts');
  assert.doesNotMatch(
    code,
    /input\.sellable\s*===\s*false[\s\S]{0,30}to-category/,
    'paywallEntry must not redirect to-category based on sellable=false (#551 loop fix)',
  );
});
