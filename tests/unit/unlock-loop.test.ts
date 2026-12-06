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
