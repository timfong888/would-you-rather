import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getCategoryQuestions, getTranches, isNextTrancheBuyable, isQuestionLocked } from '../../constants/questions';
import { openTranchesFor, paywallEntry, questionGate, startPlayingRoute } from '../../lib/access';
import { baseState, cat } from './fixtures';

const HL = cat('high-life');
const TRANCHE_START = 5; // 0-indexed first question of tranche 1

test('unlock-loop: empty entitlements leave tranche-1 question locked → gate = paywall', () => {
  // Simulates: purchase appears to succeed but RC returns [] because the product
  // is not attached to an entitlement in the RevenueCat dashboard (sync-catalog not run).
  const questions = getCategoryQuestions(HL.id);
  const access = openTranchesFor({ ...baseState, entitlements: new Set<string>() }, HL);

  assert.ok(questions[TRANCHE_START], 'question exists at tranche start index');
  assert.ok(isQuestionLocked(HL, TRANCHE_START, access), 'question is still locked with empty entitlements');
  assert.equal(
    questionGate({ locked: true, arrivedViaShare: false, entitlementsLoaded: true }),
    'paywall',
    'game gate returns paywall → game screen redirects back to /unlock/<cat> → loop',
  );
});

test('unlock-loop fix: startPlayingRoute → /categories when entitlements empty (empty-entitlement loop fix)', () => {
  const CC = cat('career-climber');
  const emptyAccess = openTranchesFor({ ...baseState, entitlements: new Set<string>() }, CC);
  const questions = getCategoryQuestions(CC.id);
  const route = startPlayingRoute(questions, TRANCHE_START, CC, emptyAccess, CC.id);
  assert.equal(route, `/categories/${CC.id}`, 'empty entitlements must route to category, not game');
});

test('unlock-loop fix: startPlayingRoute → /game when tranche 1 purchased (entitlements present)', () => {
  const CC = cat('career-climber');
  const access = openTranchesFor({ ...baseState, entitlements: new Set(['cat_career-climber_1']) }, CC);
  const questions = getCategoryQuestions(CC.id);
  const route = startPlayingRoute(questions, TRANCHE_START, CC, access, CC.id);
  assert.ok(route.startsWith('/game/'), `expected /game/... but got: ${route}`);
});

// Verifies post-purchase: cat_career-climber_1 entitlement opens tranche 1 → game gate = play (no loop).
test('purchase: cat_career-climber_1 → openTranches Set{1} → questionGate play (no loop)', () => {
  const CC = cat('career-climber');
  const access = openTranchesFor({ ...baseState, entitlements: new Set(['cat_career-climber_1']) }, CC);
  assert.ok(access instanceof Set, 'openTranches returns a Set');
  assert.ok((access as Set<number>).has(1), 'tranche 1 is open after purchase');
  assert.equal(isQuestionLocked(CC, TRANCHE_START, access), false, 'question at tranche start is now unlocked');
  assert.equal(
    questionGate({ locked: false, arrivedViaShare: false, entitlementsLoaded: true }),
    'play',
    'game gate = play → no redirect to paywall',
  );
});

// High Life has 2 tranches; tranche 2 is not for sale on native iOS or on web without
// WEB_FREE_UI. All three screens (paywall, category, complete) pass WEB_FREE_UI as isWeb
// so they agree on sellable — disagreement creates a silent dead-end loop (blocksorg P1).
test('high-life sellable=false: isNextTrancheBuyable(k=2, native/web-no-flag) → false; paywallEntry → track-view (#551)', () => {
  const HL = cat('high-life');
  const tranches = getTranches(HL);
  const tranche2 = tranches.find((t) => t.k === 2);
  assert.ok(tranche2, 'high-life must have tranche 2');
  assert.equal(
    isNextTrancheBuyable(HL, tranche2!, false),
    false,
    'tranche 2 is not buyable on native (not in App Store Connect)',
  );
  assert.equal(
    isNextTrancheBuyable(HL, tranche2!, true),
    true,
    'tranche 2 is buyable when WEB_FREE_UI=true (web + free-unlock flag)',
  );
  // #551: paywallEntry with sellable=false now returns track-view (shows MORE AVAILABLE SOON),
  // not to-category. Redirecting to category when the category hero pill is always tappable
  // created a category → unlock → category loop (PR #553 P1 finding).
  assert.equal(
    paywallEntry({ entitlementsLoaded: true, navReady: true, unlocked: false, sellable: false }),
    'track-view',
    'non-sellable tranche must show MORE AVAILABLE SOON, not loop back to category',
  );
  // Web without WEB_FREE_UI (isWeb=false) also returns false — same as native.
  // Category and complete screens must pass WEB_FREE_UI (not Platform.OS === 'web') so all
  // three screens agree and don't create a dead-end on web real-purchase preview mode.
  assert.equal(
    isNextTrancheBuyable(HL, tranche2!, false),
    false,
    'web without WEB_FREE_UI: tranche 2 is not buyable (consistent with paywall → no dead-end)',
  );
});
