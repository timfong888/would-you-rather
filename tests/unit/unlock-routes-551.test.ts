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

test('#551 category hero pill is a tappable Pressable only when sellable (not when !sellable)', () => {
  const code = src('app/categories/[id].tsx');
  // When sellable: pill is a Pressable routing to /unlock/<id>.
  // When !sellable: pill shows "Available soon" (non-tappable View) — no route into unlock.
  // This prevents the loop: !sellable pill → /unlock/<id> → paywallEntry(sellable=false) → back to /categories/<id>.
  assert.match(
    code,
    /nextTranche && sellable && \(\s*<Pressable[\s\S]{0,120}?onPress={openUnlock}/,
    'banner pill must be a Pressable only when sellable',
  );
  assert.match(
    code,
    /nextTranche && !sellable && \(\s*<View/,
    'when !sellable the banner must render a non-tappable View',
  );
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

test('#551 game screen auto-redirects locked question toward /unlock/<catId>', () => {
  const code = src('app/game/[id].tsx');
  // Route may be direct or sellable-conditional — both include the /unlock/ path.
  assert.match(code, /replaceWhenReady\(router,[\s\S]{0,30}\/unlock\/\$\{category\.id\}/,
    'game screen auto-redirect must include /unlock/<catId>');
});

test('#551 game screen fallback Unlock button routes to /unlock/<catId>', () => {
  const code = src('app/game/[id].tsx');
  assert.match(code, /router\.replace\(`\/unlock\/\$\{category\.id\}`\)/,
    'game screen fallback button must replace to /unlock/<catId>');
});

// ── P1 fixes round 2: mustRedirect and fallback button must check sellable ────

test('#551 P1 game mustRedirect auto-redirect checks sellable before routing to unlock', () => {
  // replaceWhenReady routes to /unlock when mustRedirect fires, but must route to
  // /categories when !sellable so the user is never sent to a paywall with nothing to sell.
  const code = src('app/game/[id].tsx');
  assert.match(
    code,
    /replaceWhenReady\(router,[\s\S]{0,10}sellable/,
    'game mustRedirect auto-redirect must check sellable before routing to /unlock',
  );
});

test('#551 P1 game fallback button shows "Available soon" when !sellable', () => {
  // The fallback button in the mustRedirect render shows "Unlock <category>" — but
  // when !sellable the unlock screen has nothing to sell. Show "Available soon" instead.
  const code = src('app/game/[id].tsx');
  assert.match(
    code,
    /if \(mustRedirect && category\)[\s\S]{0,800}Available soon/,
    'game mustRedirect fallback must show "Available soon" when !sellable',
  );
});

test('#551 game handleNext routes locked next question toward /unlock/<catId>', () => {
  const code = src('app/game/[id].tsx');
  // Route may be direct or conditional on sellable — both include the /unlock/ path.
  assert.match(code, /nextLocked[\s\S]{0,120}\/unlock\/\$\{catId\}/,
    'handleNext must include /unlock/<catId> route when nextLocked');
});

// ── Complete screen ──────────────────────────────────────────────────────────

test('#551 complete upsell card routes to /unlock/<id>', () => {
  const code = src('app/complete/[id].tsx');
  assert.match(code, /router\.push\(`\/unlock\/\$\{id\}`\)/,
    'complete upsell must push /unlock/<id>');
});

// ── Results screen ───────────────────────────────────────────────────────────

test('#551 results handleNextQuestion routes locked next question toward /unlock/<cat>', () => {
  const code = src('app/results/[id].tsx');
  // Route may be direct or conditional on sellable — both include the /unlock/ path.
  assert.match(code, /nextLocked[\s\S]{0,120}\/unlock\/\$\{cat\}/,
    'results handleNextQuestion must include /unlock/<cat> route when nextLocked');
});

// ── Feed screen ──────────────────────────────────────────────────────────────

test('#551 feed handlePlay routes locked question toward /unlock/<category>', () => {
  const code = src('app/feed/index.tsx');
  // The route may be direct or conditional on sellable — both include the /unlock/ path.
  assert.match(code, /isQuestionLocked[\s\S]{0,500}\/unlock\/\$\{q\.category\}/,
    'feed handlePlay must include /unlock/<category> route for locked questions');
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

test('#551 paywallEntry redirects to category when !sellable (loop prevented by hiding pill, not by routing)', () => {
  // #551: the category hero pill is hidden when !sellable, so paywallEntry never receives a
  // request from that code path. The redirect on sellable=false is safe — there is no pill tap
  // to create a loop.
  assert.equal(
    paywallEntry({ entitlementsLoaded: true, navReady: true, unlocked: false, sellable: false }),
    'to-category',
    'paywallEntry redirects to category when !sellable (no pill route into unlock)',
  );
  // unlocked=true also redirects (fully entitled).
  assert.equal(
    paywallEntry({ entitlementsLoaded: true, navReady: true, unlocked: true, sellable: false }),
    'to-category',
  );
  // Waits for entitlements before deciding.
  assert.equal(
    paywallEntry({ entitlementsLoaded: false, navReady: true, unlocked: false, sellable: false }),
    'wait',
  );
});

test('#551 paywallEntry uses sellable=false to redirect (source contract — pill is hidden in this state)', () => {
  // The sellable flag must be present in the redirect path so that if the pill code ever changes,
  // paywallEntry still acts as a backstop against reaching the unlock page with nothing to sell.
  const code = src('lib/access.ts');
  assert.match(
    code,
    /input\.sellable\s*===\s*false[\s\S]{0,30}to-category/,
    'paywallEntry must redirect to-category when sellable=false',
  );
});

// ── P1 fixes: all non-hero routes must also check sellable before entering unlock ──

test('#551 P1 category question row guards openUnlock() with sellable flag', () => {
  // The hero pill fix (above) is not enough: locked question rows in the same screen
  // also call openUnlock() on tap. When !sellable, those rows must NOT route to /unlock/<id>.
  // After fix: isLocked branch checks sellable before calling openUnlock().
  const code = src('app/categories/[id].tsx');
  assert.match(
    code,
    /isLocked\b[\s\S]{0,50}sellable[\s\S]{0,50}openUnlock\(\)/,
    'question row onPress must check sellable before calling openUnlock()',
  );
});

test('#551 P1 category question row shows "Available soon" hint when !sellable', () => {
  // When a row is locked but !sellable, the hint text must say "Available soon" (not "Unlock")
  // so the row communicates the same message as the hero pill in the same state.
  const code = src('app/categories/[id].tsx');
  assert.match(
    code,
    /unlockHint[\s\S]{0,120}sellable[\s\S]{0,30}Unlock[\s\S]{0,30}Available soon/,
    'locked row hint must show "Unlock" when sellable and "Available soon" when !sellable',
  );
});

test('#551 P1 game handleNext checks sellable before routing to unlock', () => {
  // handleNext pushes /unlock/<catId> when nextLocked, but must not do so when !sellable:
  // the paywall would immediately bounce back to the category.
  const code = src('app/game/[id].tsx');
  assert.match(
    code,
    /if \(nextLocked\)[\s\S]{0,120}sellable/,
    'game handleNext must check sellable when nextLocked before routing to unlock',
  );
});

test('#551 P1 game handleSkip passes sellable to navigateForSkip (honors it in computeSkipDestination)', () => {
  // handleSkip delegates all routing to navigateForSkip, which checks sellable in
  // computeSkipDestination to avoid routing to /unlock when nothing is for sale.
  // The contract: navigateForSkip call in handleSkip must include sellable in the context object.
  const code = src('app/game/[id].tsx');
  const handleSkipIdx = code.indexOf('const handleSkip');
  const handleLeaveIdx = code.indexOf('const handleLeave');
  const slice = code.slice(handleSkipIdx, handleLeaveIdx > handleSkipIdx ? handleLeaveIdx : handleSkipIdx + 400);
  assert.match(
    slice,
    /navigateForSkip[\s\S]{0,200}sellable/,
    'handleSkip must pass sellable in the navigateForSkip context (computeSkipDestination uses it to avoid /unlock loop when !sellable)',
  );
});

test('#551 P1 results handleNextQuestion checks sellable before routing to unlock', () => {
  const code = src('app/results/[id].tsx');
  assert.match(
    code,
    /if \(nextLocked\)[\s\S]{0,120}sellable/,
    'results handleNextQuestion must check sellable when nextLocked before routing to unlock',
  );
});

test('#551 P1 feed handlePlay checks sellable before routing to unlock', () => {
  // handlePlay in the feed screen routes locked questions straight to /unlock/<category>.
  // When !sellable the paywall bounces back — route to categories instead.
  const code = src('app/feed/index.tsx');
  // isQuestionLocked(cat, idx, ...) to `sellable` is ~165 chars; allow 200 for whitespace variation.
  assert.match(
    code,
    /isQuestionLocked\(cat,[\s\S]{0,200}sellable/,
    'feed handlePlay must check sellable before routing to unlock',
  );
});
