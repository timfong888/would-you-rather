import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CATEGORIES,
  FREE_QUESTION_COUNT,
  getAccessibleQuestions,
  getCategoryQuestions,
  getFreeQuestionCount,
  getLockedQuestionCount,
  getPublicQuestions,
  getTranches,
  isQuestionLocked,
  isQuestionPublic,
  trancheSize,
} from '../../constants/questions';
import { ENTITLEMENT_ALL } from '../../lib/catalog';
import { openTranchesFor } from '../../lib/access';
import type { AccessState } from '../../lib/access';

const adult = CATEGORIES.filter((c) => c.audience === 'adult');
const FORTY = ['moral-compass', 'social-blunders', 'career-climber', 'tech-dystopia'];
const base: AccessState = { ownerAccess: false, entitlements: new Set(), testUnlocks: new Set(), testUnlockEnabled: false };

test('the plan table: nine grown-up categories, 5 free, tranche rule (#238) governs the paid parts', () => {
  assert.equal(adult.length, 9);
  assert.equal(FREE_QUESTION_COUNT, 5);
  for (const c of adult) {
    const n = getCategoryQuestions(c.id).length;
    assert.equal(getFreeQuestionCount(c), 5, c.id);
    assert.equal(getLockedQuestionCount(c), n - 5, c.id);
    assert.equal(n, FORTY.includes(c.id) ? 40 : 20, c.id);
    const tranches = getTranches(c);
    if (FORTY.includes(c.id)) {
      assert.equal(tranches.length, 2, `${c.id} two tranches`);
      assert.deepEqual(tranches[0], { k: 1, first: 6, last: 20 }, c.id);
      assert.deepEqual(tranches[1], { k: 2, first: 21, last: 40 }, c.id);
    } else {
      assert.deepEqual(tranches, [{ k: 1, first: 6, last: n }], c.id);
    }
  }
});

test('free and the paid part cover every position once: no gap, no overlap, ending at n', () => {
  for (const c of CATEGORIES) {
    const n = getCategoryQuestions(c.id).length;
    let next = 1;
    for (const [from, to] of [[1, getFreeQuestionCount(c)], ...getTranches(c).map((t) => [t.first, t.last])]) {
      assert.equal(from, next, `${c.id} gap or overlap at ${from}`);
      next = to + 1;
    }
    assert.equal(next - 1, n, c.id);
  }
});

test('with nothing owned, exactly the first 5 are playable in every grown-up category', () => {
  for (const c of adult) {
    assert.equal(getAccessibleQuestions(c, false).length, 5, c.id);
    assert.equal(getAccessibleQuestions(c, new Set<number>()).length, 5, c.id);
    getCategoryQuestions(c.id).forEach((_, i) => assert.equal(isQuestionLocked(c, i, false), i >= 5, `${c.id} ${i}`));
  }
});

test('openTranchesFor: cat_<id> (legacy D22) opens all tranches (backward compat); new cat_<id>_1 opens only tranche 1; another category opens nothing', () => {
  const td = adult.find((c) => c.id === 'tech-dystopia')!;
  assert.deepEqual([...(openTranchesFor(base, td) as Set<number>)], []);
  // Legacy D22 entitlement: cat_<id> (no suffix) must still open all tranches.
  const legacy = openTranchesFor({ ...base, entitlements: new Set(['cat_tech-dystopia']) }, td);
  assert.equal(getAccessibleQuestions(td, legacy).length, 40, 'cat_tech-dystopia (legacy) opens all tranches (backward compat)');
  assert.equal(isQuestionLocked(td, 19, legacy), false, 'Q20 is open');
  assert.equal(isQuestionLocked(td, 20, legacy), false, 'Q21 also open (tranche 2 included via backward compat)');
  // New tranche-1 entitlement: cat_<id>_1 opens only tranche 1 so tranche 2 can be sold.
  const newT1 = openTranchesFor({ ...base, entitlements: new Set(['cat_tech-dystopia_1']) }, td);
  assert.equal(getAccessibleQuestions(td, newT1).length, 20, 'cat_tech-dystopia_1 opens only Q6-Q20');
  assert.equal(isQuestionLocked(td, 20, newT1), true, 'Q21 still locked for new tranche-1 buyer');
  // Both new entitlements open all 40.
  const bought2 = openTranchesFor({ ...base, entitlements: new Set(['cat_tech-dystopia_1', 'cat_tech-dystopia_2']) }, td);
  assert.equal(getAccessibleQuestions(td, bought2).length, 40, 'tranche-1 + tranche-2 → all 40 questions');
  assert.equal(isQuestionLocked(td, 39, bought2), false);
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
    // web bare-id unlock is D22 backward compat — opens all tranches (including tranche 1)
    const web = openTranchesFor({ ...base, testUnlocks: new Set([c.id]), testUnlockEnabled: true }, c);
    assert.ok(web instanceof Set, `${c.id}: web unlock returns Set`);
    assert.ok((web as Set<number>).has(1), `${c.id}: web unlock opens tranche 1`);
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
    assert.equal(tranches[tranches.length - 1].last, n, c.id);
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

test('the public (SEO) set stays at the rule before #238 until step F3', () => {
  for (const c of adult) {
    const expected = FORTY.includes(c.id) ? 20 : 3;
    assert.equal(getPublicQuestions(c).length, expected, c.id);
    assert.equal(isQuestionPublic(c, expected - 1), true, c.id);
    assert.equal(isQuestionPublic(c, expected), false, c.id);
  }
});
