/**
 * Behavioral tests for the Skip button (issue 545).
 *
 * Tests the actual routing logic via computeSkipDestination (not just source patterns),
 * and asserts that handleSkip never records a vote.
 *
 * Covers:
 *   - normal next question
 *   - locked-next → upgrade page
 *   - endsFreeSet → /complete
 *   - isLastInCategory → /complete (the P1 terminal route)
 *   - no catId / no next → browse fallback
 *   - handleSkip source does not call castVote / confirmChoice / markAnswered
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { computeSkipDestination, type SkipContext } from '../../lib/skipRoute';

const Q_NEXT = { id: 'hl-2' };
const CAT = 'high-life';
const Q_CURRENT = 'hl-1';

const base: SkipContext = {
  isLastInCategory: false,
  nextQuestion: Q_NEXT,
  catId: CAT,
  endsFreeSet: false,
  nextLocked: false,
  id: Q_CURRENT,
  nextIdx: 2,
};

describe('computeSkipDestination — routing', () => {
  test('normal: advances to the next question', () => {
    const dest = computeSkipDestination(base);
    assert.deepEqual(dest, { type: 'next', questionId: 'hl-2', catId: CAT, idx: 2 });
  });

  test('locked-next: routes to upgrade page, not next question', () => {
    const dest = computeSkipDestination({ ...base, nextLocked: true });
    assert.deepEqual(dest, { type: 'unlock', catId: CAT });
  });

  test('endsFreeSet: routes to /complete, not next question', () => {
    const dest = computeSkipDestination({ ...base, endsFreeSet: true });
    assert.deepEqual(dest, { type: 'complete', catId: CAT, questionId: Q_CURRENT });
  });

  test('isLastInCategory: routes to /complete when nextQuestion is null (P1 terminal route)', () => {
    const dest = computeSkipDestination({ ...base, isLastInCategory: true, nextQuestion: null });
    assert.deepEqual(dest, { type: 'complete', catId: CAT, questionId: Q_CURRENT });
  });

  test('isLastInCategory takes priority even when nextQuestion is non-null', () => {
    const dest = computeSkipDestination({ ...base, isLastInCategory: true, nextQuestion: Q_NEXT });
    assert.equal(dest.type, 'complete');
  });

  test('no catId, no nextQuestion: falls back to browse', () => {
    const dest = computeSkipDestination({ ...base, catId: null, nextQuestion: null });
    assert.deepEqual(dest, { type: 'browse' });
  });

  test('locked-next type is exactly unlock, not complete or next', () => {
    const dest = computeSkipDestination({ ...base, nextLocked: true });
    assert.equal(dest.type, 'unlock');
    if (dest.type === 'unlock') assert.equal(dest.catId, CAT);
  });
});

// Source audit: handleSkip records no vote
const APP_ROOT = path.resolve(__dirname, '../../app');
const gameSrc = fs.readFileSync(path.join(APP_ROOT, 'game/[id].tsx'), 'utf8');

describe('skip records no vote', () => {
  test('handleSkip does not call castVote, confirmChoice, or markAnswered', () => {
    const handleSkipIdx = gameSrc.indexOf('const handleSkip');
    const handleConfirmIdx = gameSrc.indexOf('const handleConfirm');
    // Extract the handleSkip function body — from its definition to handleConfirm
    const end = handleConfirmIdx > handleSkipIdx ? handleConfirmIdx : handleSkipIdx + 600;
    const slice = gameSrc.slice(handleSkipIdx, end);
    assert.ok(!slice.includes('castVote'), 'handleSkip must not call castVote');
    assert.ok(!slice.includes('confirmChoice'), 'handleSkip must not call confirmChoice');
    assert.ok(!slice.includes('markAnswered'), 'handleSkip must not call markAnswered');
  });
});
