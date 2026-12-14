import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CATEGORIES,
  FREE_QUESTION_COUNT,
  T3_SELLABLE,
  getAccessibleQuestions,
  getCategoryQuestions,
  getFreeQuestionCount,
  getLockedQuestionCount,
  getPublicQuestions,
  getTranches,
  isNextTrancheBuyable,
  isQuestionLocked,
  isQuestionPublic,
  trancheSize,
} from '../../constants/questions';
import { TRANCHE_T2_LAST, TRANCHE_T3_LAST } from '../../lib/tranche-rule';
import { ENTITLEMENT_ALL } from '../../lib/catalog';
import { openTranchesFor } from '../../lib/access';
import { adultCategories as adult, baseState as base } from './fixtures';

const FORTY = ['moral-compass', 'social-blunders', 'career-climber', 'tech-dystopia'];

test('the plan table: nine grown-up categories, 5 free, tranche rule (#238) governs the paid parts', () => {
  assert.equal(adult.length, 9);
  assert.equal(FREE_QUESTION_COUNT, 5);
  for (const c of adult) {
    const n = getCategoryQuestions(c.id).length;
    assert.equal(getFreeQuestionCount(c), 5, c.id);
    assert.equal(getLockedQuestionCount(c), n - 5, c.id);
    assert.ok(n >= 35, `${c.id} has at least 35 questions`);
    const tranches = getTranches(c);
    // wildest-dreams has 55 questions and gains a t3; all others have 2 tranches
    const expectedTranches = n >= 55 ? 3 : 2;
    assert.equal(tranches.length, expectedTranches, `${c.id} expected ${expectedTranches} tranches`);
    assert.deepEqual(tranches[0], { k: 1, first: 6, last: 20 }, c.id);
    assert.deepEqual(tranches[1], { k: 2, first: 21, last: 35 }, c.id);
    if (expectedTranches === 3) {
      assert.deepEqual(tranches[2], { k: 3, first: 36, last: 55 }, c.id);
    }
  }
});

test('free and the paid part cover every position once: no gap, no overlap up to the last tranche', () => {
  for (const c of CATEGORIES) {
    const n = getCategoryQuestions(c.id).length;
    const tranches = getTranches(c);
    let next = 1;
    for (const [from, to] of [[1, getFreeQuestionCount(c)], ...tranches.map((t) => [t.first, t.last])]) {
      assert.equal(from, next, `${c.id} gap or overlap at ${from}`);
      next = to + 1;
    }
    const lastCovered = tranches.length > 0 ? tranches[tranches.length - 1].last : getFreeQuestionCount(c);
    assert.equal(next - 1, lastCovered, `${c.id} contiguous up to last tranche`);
    assert.ok(n >= lastCovered, `${c.id} n (${n}) >= lastCovered (${lastCovered})`);
  }
});

test('with nothing owned, exactly the first 5 are playable in every grown-up category', () => {
  for (const c of adult) {
    assert.equal(getAccessibleQuestions(c, false).length, 5, c.id);
    assert.equal(getAccessibleQuestions(c, new Set<number>()).length, 5, c.id);
    getCategoryQuestions(c.id).forEach((_, i) => assert.equal(isQuestionLocked(c, i, false), i >= 5, `${c.id} ${i}`));
  }
});

test('openTranchesFor: cat_<id>_1 opens only tranche 1; cat_<id>_1 + cat_<id>_2 opens all tranches; another category opens nothing', () => {
  const td = adult.find((c) => c.id === 'tech-dystopia')!;
  assert.deepEqual([...(openTranchesFor(base, td) as Set<number>)], []);
  // Tranche-1 entitlement: cat_<id>_1 opens only tranche 1 so tranche 2 can be sold separately.
  const newT1 = openTranchesFor({ ...base, entitlements: new Set(['cat_tech-dystopia_1']) }, td);
  assert.equal(getAccessibleQuestions(td, newT1).length, 20, 'cat_tech-dystopia_1 opens only Q6-Q20');
  assert.equal(isQuestionLocked(td, 20, newT1), true, 'Q21 still locked for tranche-1 buyer');
  // Both entitlements open 35 (t2 capped at TRANCHE_T2_LAST=35; positions 36-40 held for future t3).
  const bought2 = openTranchesFor({ ...base, entitlements: new Set(['cat_tech-dystopia_1', 'cat_tech-dystopia_2']) }, td);
  assert.equal(getAccessibleQuestions(td, bought2).length, 35, 'tranche-1 + tranche-2 → 35 questions (36-40 held for t3)');
  assert.equal(isQuestionLocked(td, 34, bought2), false, 'Q35 (index 34) is open');
  assert.equal(isQuestionLocked(td, 35, bought2), true, 'Q36 (index 35) held back for future t3');
  assert.deepEqual([...(openTranchesFor({ ...base, entitlements: new Set(['cat_high-life_1']) }, td) as Set<number>)], []);
});

test('premium_all yields Set({1}) for all adult categories (#238); owner access and test-pack also yield Set({1}); web unlock opens tranche 1', () => {
  for (const c of adult) {
    const premiumAll = openTranchesFor({ ...base, entitlements: new Set([ENTITLEMENT_ALL]) }, c);
    assert.ok(premiumAll instanceof Set, `${c.id}: premium_all returns Set`);
    assert.ok((premiumAll as Set<number>).has(1), `${c.id}: tranche 1 open`);
    assert.equal(openTranchesFor({ ...base, ownerAccess: true }, c), true, c.id);
    // test pack (testUnlocks has ENTITLEMENT_ALL) also opens tranche 1
    const testPack = openTranchesFor({ ...base, testUnlocks: new Set([ENTITLEMENT_ALL]), testUnlockEnabled: true }, c);
    assert.ok(testPack instanceof Set, `${c.id}: test pack returns Set`);
    assert.ok((testPack as Set<number>).has(1), `${c.id}: test pack opens tranche 1`);
    // bare id test unlock no longer grants tranches — use cat_<id>_1 test unlock instead
    assert.deepEqual([...(openTranchesFor({ ...base, testUnlocks: new Set([c.id]), testUnlockEnabled: true }, c) as Set<number>)], [], `${c.id}: bare id test unlock grants no tranches`);
    assert.deepEqual([...(openTranchesFor({ ...base, testUnlocks: new Set([c.id]), testUnlockEnabled: false }, c) as Set<number>)], [], c.id);
  }
});

test('kids and teen: 5 free, tranche rule applies; premium_all opens their tranche 1 (#238)', () => {
  const young = CATEGORIES.filter((c) => c.audience !== 'adult');
  assert.equal(young.length, 9);
  for (const c of young) {
    const n = getCategoryQuestions(c.id).length;
    assert.equal(getFreeQuestionCount(c), 5, c.id);
    const tranches = getTranches(c);
    assert.equal(tranches[0].first, 6, c.id);
    const expectedLast = n >= TRANCHE_T3_LAST ? TRANCHE_T3_LAST : Math.min(n, TRANCHE_T2_LAST);
    assert.equal(tranches[tranches.length - 1].last, expectedLast, c.id);
    const setOf = (a: unknown) => a as ReadonlySet<number>;
    assert.equal(setOf(openTranchesFor(base, c)).size, 0, c.id);
    // cat_<id>_1 = new tranche-1 entitlement; opens only q6-q20 (tranche 1)
    const t1access = openTranchesFor({ ...base, entitlements: new Set([`cat_${c.id}_1`]) }, c);
    assert.ok((t1access as Set<number>).has(1), `${c.id}: cat_<id>_1 opens tranche 1`);
    // premium_all opens kids tranche 1 (#238)
    const packAccess = setOf(openTranchesFor({ ...base, entitlements: new Set(['premium_all']) }, c));
    assert.ok(packAccess.has(1), `premium_all opens kids tranche 1: ${c.id}`);
    assert.equal(openTranchesFor({ ...base, ownerAccess: true }, c), true, `owner: ${c.id}`);
    assert.equal(getAccessibleQuestions(c, false).length, 5, c.id);
  }
});

test('every category has at least 35 questions (#238 uniform tranche size)', () => {
  for (const c of CATEGORIES) {
    const n = getCategoryQuestions(c.id).length;
    assert.ok(n >= 35, `${c.id} has only ${n} questions — needs at least 35 for uniform t1+t2`);
  }
});

test('the public (SEO) set stays at the rule before #238 until step F3', () => {
  for (const c of adult) {
    const expected = FORTY.includes(c.id) ? 20 : 3;
    assert.equal(getPublicQuestions(c).length, expected, c.id);
    assert.equal(isQuestionPublic(c, expected - 1), true, c.id);
    assert.equal(isQuestionPublic(c, expected), false, c.id);
  }
});
