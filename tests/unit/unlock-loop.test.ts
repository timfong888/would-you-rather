import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getCategoryQuestions, isQuestionLocked } from '../../constants/questions';
import { openTranchesFor, questionGate } from '../../lib/access';
import { baseState, cat, sourceCode } from './fixtures';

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

// This test FAILS before the fix and PASSES after:
// handleStartPlaying must guard against navigating to a game question that is still locked.
test('unlock-loop fix: handleStartPlaying guards against still-locked question (fails without fix)', () => {
  const src = sourceCode('app/unlock/[id].tsx');
  assert.match(
    src,
    /isQuestionLocked\(category, startIdx, openTranches\(category\)\)/,
    'handleStartPlaying must check isQuestionLocked before routing to game to break the loop',
  );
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

// High Life sellable=false: paywallEntry must redirect to category, not show paywall with disabled button.
test('high-life sellable=false: paywallEntry sends to category (MORE AVAILABLE SOON fix)', () => {
  const src = sourceCode('app/unlock/[id].tsx');
  assert.match(
    src,
    /paywallEntry\(\s*\{[^}]*sellable\b/,
    'paywallEntry call must pass sellable so non-sellable tranches redirect away from the paywall',
  );
});
