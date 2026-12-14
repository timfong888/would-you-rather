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
 *   - navigateForSkip behavioral: invokes push with correct URL for each scenario
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { computeSkipDestination, navigateForSkip, type SkipContext } from '../../lib/skipRoute';

const Q_NEXT = { id: 'hl-2' };
const CAT = 'high-life';
const Q_CURRENT = 'hl-1';

const base: SkipContext = {
  isLastInCategory: false,
  nextQuestion: Q_NEXT,
  catId: CAT,
  endsFreeSet: false,
  nextLocked: false,
  sellable: true,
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

  test('locked-next && !sellable: routes to /categories/<catId> to match handleNext (not browse)', () => {
    // When !sellable, /unlock/<catId> immediately redirects back to the category.
    // Skip must route to /categories/<catId> (same as handleNext) instead of creating a loop
    // or landing on the wrong browse root (parity with handleNext in app/game/[id].tsx).
    const dest = computeSkipDestination({ ...base, nextLocked: true, sellable: false });
    assert.deepEqual(dest, { type: 'categories', catId: CAT });
  });
});

// --- navigateForSkip behavioral tests (P1 fix: exercises the function, not just source text) ---

const BROWSE_FN = (catId: string | null | undefined) => (catId === 'kids-category' ? '/kids' : '/');

describe('navigateForSkip — behavioral (mocked push)', () => {
  test('normal: pushes /game/<id>?cat=<catId>&idx=<n>', () => {
    const pushed: string[] = [];
    navigateForSkip(base, (url) => pushed.push(url), BROWSE_FN);
    assert.equal(pushed.length, 1);
    assert.equal(pushed[0], `/game/${Q_NEXT.id}?cat=${CAT}&idx=2`);
  });

  test('isLastInCategory: pushes /complete/<catId>?q=<id>, never calls a vote path', () => {
    const pushed: string[] = [];
    navigateForSkip({ ...base, isLastInCategory: true, nextQuestion: null }, (url) => pushed.push(url), BROWSE_FN);
    assert.equal(pushed.length, 1, 'exactly one push');
    assert.ok(pushed[0].startsWith(`/complete/${CAT}`), `expected /complete/${CAT}..., got ${pushed[0]}`);
    assert.ok(pushed[0].includes(`q=${Q_CURRENT}`), `URL must include q= for question id, got ${pushed[0]}`);
    // navigateForSkip accepts only push + browseFn — no vote callback injected, so no vote can fire
  });

  test('nextLocked: pushes /unlock/<catId>', () => {
    const pushed: string[] = [];
    navigateForSkip({ ...base, nextLocked: true }, (url) => pushed.push(url), BROWSE_FN);
    assert.equal(pushed.length, 1);
    assert.equal(pushed[0], `/unlock/${CAT}`);
  });

  test('nextLocked && !sellable: pushes /categories/<catId>, matching handleNext, not /unlock/ or browse root', () => {
    // Avoids /unlock/<catId> → redirect-back-to-category loop when nothing is for sale.
    // Must also not push browseHrefFor (/ or /kids) — handleNext uses /categories/<catId> for this case.
    const pushed: string[] = [];
    navigateForSkip({ ...base, nextLocked: true, sellable: false }, (url) => pushed.push(url), BROWSE_FN);
    assert.equal(pushed.length, 1);
    assert.ok(!pushed[0].startsWith('/unlock/'), `must not push /unlock/, got ${pushed[0]}`);
    assert.equal(pushed[0], `/categories/${CAT}`, `must push /categories/<catId> to match handleNext, got ${pushed[0]}`);
  });

  test('endsFreeSet: pushes /complete/<catId>?q=<id>', () => {
    const pushed: string[] = [];
    navigateForSkip({ ...base, endsFreeSet: true }, (url) => pushed.push(url), BROWSE_FN);
    assert.equal(pushed.length, 1);
    assert.ok(pushed[0].startsWith(`/complete/${CAT}`), `expected /complete/${CAT}..., got ${pushed[0]}`);
  });

  test('no catId, no nextQuestion: calls browseFn fallback', () => {
    const pushed: string[] = [];
    navigateForSkip({ ...base, catId: null, nextQuestion: null }, (url) => pushed.push(url), BROWSE_FN);
    assert.equal(pushed.length, 1);
    assert.equal(pushed[0], '/');
  });

  test('kids category browse fallback returns /kids, not /', () => {
    const pushed: string[] = [];
    navigateForSkip({ ...base, catId: 'kids-category', nextQuestion: null }, (url) => pushed.push(url), BROWSE_FN);
    assert.equal(pushed.length, 1);
    assert.equal(pushed[0], '/kids');
  });

  test('never pushes a vote URL (/vote, ?voted=, castVote) for any skip scenario', () => {
    const scenarios: SkipContext[] = [
      base,
      { ...base, nextLocked: true },
      { ...base, isLastInCategory: true, nextQuestion: null },
      { ...base, endsFreeSet: true },
      { ...base, catId: null, nextQuestion: null },
    ];
    for (const ctx of scenarios) {
      const pushed: string[] = [];
      navigateForSkip(ctx, (url) => pushed.push(url), BROWSE_FN);
      for (const url of pushed) {
        assert.ok(!url.includes('voted='), `skip must not push a vote URL, got ${url}`);
        assert.ok(!url.includes('/vote'), `skip must not push a vote URL, got ${url}`);
      }
    }
  });
});

// --- handleNext / handleSkip parity regression (nextLocked && !sellable) ---
//
// Issue #545 requires Skip to follow the same destination as Next in all states.
// handleNext in app/game/[id].tsx uses /categories/<catId> for nextLocked && !sellable.
// navigateForSkip must produce the same destination to prevent a redirect loop.

describe('handleNext / handleSkip destination parity', () => {
  test('nextLocked && !sellable: skip and next both land on /categories/<catId>', () => {
    // handleNext: router.push(sellable ? `/unlock/${catId}` : `/categories/${catId}`)
    // handleSkip via navigateForSkip: must produce the same URL for the same state.
    const ctx: SkipContext = { ...base, nextLocked: true, sellable: false };
    const skipPushed: string[] = [];
    navigateForSkip(ctx, (url) => skipPushed.push(url), BROWSE_FN);
    assert.equal(skipPushed.length, 1);
    assert.equal(skipPushed[0], `/categories/${CAT}`,
      `handleSkip must push /categories/<catId> to match handleNext when nextLocked && !sellable`);
  });

  test('nextLocked && sellable: skip and next both land on /unlock/<catId>', () => {
    const ctx: SkipContext = { ...base, nextLocked: true, sellable: true };
    const skipPushed: string[] = [];
    navigateForSkip(ctx, (url) => skipPushed.push(url), BROWSE_FN);
    assert.equal(skipPushed.length, 1);
    assert.equal(skipPushed[0], `/unlock/${CAT}`,
      `handleSkip must push /unlock/<catId> to match handleNext when nextLocked && sellable`);
  });
});

// Source audit: component wiring and no-vote guarantee
//
// The project uses source-based wiring audits throughout (see settings-screen.test.ts,
// navigation.test.ts). These tests prove the full chain:
//   onPress={handleSkip} → handleSkip() → navigateForSkip() → router.push(url)
// Combined with the navigateForSkip behavioral tests above, the entire Skip path is covered.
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

describe('Skip button component wiring (source audit — same technique as settings-screen.test.ts)', () => {
  // Establish a helper: extract the handleSkip function body
  function skipHandlerBody(): string {
    const handleSkipIdx = gameSrc.indexOf('const handleSkip');
    const handleConfirmIdx = gameSrc.indexOf('const handleConfirm');
    assert.ok(handleSkipIdx >= 0, 'game/[id].tsx must define const handleSkip');
    const end = handleConfirmIdx > handleSkipIdx ? handleConfirmIdx : handleSkipIdx + 600;
    return gameSrc.slice(handleSkipIdx, end);
  }

  // Extract the Skip button JSX block: from its render guard to the closing Pressable tag
  function skipButtonBlock(): string {
    const renderConditionMatch = /\(\s*nextQuestion\s*\|{2}\s*isLastInCategory\s*\)\s*&&\s*\([\s\S]*?<\/Pressable>/.exec(gameSrc);
    assert.ok(renderConditionMatch, 'game/[id].tsx: could not locate the Skip Pressable render block; it must begin with (nextQuestion || isLastInCategory) && (');
    return renderConditionMatch[0];
  }

  test('Skip button (Pressable) is wired to handleSkip via onPress', () => {
    const block = skipButtonBlock();
    assert.match(
      block,
      /onPress=\{handleSkip\}/,
      'Skip Pressable must have onPress={handleSkip} — do not inline or replace with another handler',
    );
  });

  test('Skip button renders in the pre-answer state: render condition is (nextQuestion || isLastInCategory)', () => {
    const skipButtonMatch = /\(\s*nextQuestion\s*\|{2}\s*isLastInCategory\s*\)\s*&&/.exec(gameSrc);
    assert.ok(
      skipButtonMatch,
      'game/[id].tsx: Skip render condition must be (nextQuestion || isLastInCategory) — not gated on !nextLocked (issue 545)',
    );
  });

  test('handleSkip is entirely delegated to navigateForSkip (pure-function helper already tested above)', () => {
    const body = skipHandlerBody();
    assert.ok(
      body.includes('navigateForSkip('),
      'handleSkip must delegate to navigateForSkip — if the call is gone, routing is broken',
    );
  });

  test('handleSkip passes isLastInCategory, nextLocked, and nextQuestion to navigateForSkip', () => {
    const body = skipHandlerBody();
    assert.ok(body.includes('isLastInCategory'), 'handleSkip must pass isLastInCategory to navigateForSkip (controls terminal route)');
    assert.ok(body.includes('nextLocked'), 'handleSkip must pass nextLocked to navigateForSkip (controls upgrade-page route)');
    assert.ok(body.includes('nextQuestion'), 'handleSkip must pass nextQuestion to navigateForSkip (controls next-question route)');
  });
});
