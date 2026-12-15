import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as questions from '../../constants/questions';
const { hasPaidContent } = questions;
import {
  CATEGORIES,
  getAccessibleQuestions,
  getCategoryQuestions,
  getTranches,
  isQuestionLocked,
  trancheSize,
} from '../../constants/questions';
import { ENTITLEMENT_ALL } from '../../lib/catalog';
import { openTranchesFor, type AccessState } from '../../lib/access';

const base: AccessState = { ownerAccess: false, entitlements: new Set(), testUnlocks: new Set(), testUnlockEnabled: false };
const paidCats = CATEGORIES.filter((c) => getTranches(c).length > 0);

test('#238 tranche rule: paid categories have 2 tranches (6-20 and 21-35); 55-question categories gain a t3', () => {
  assert.ok(paidCats.length >= 16);
  for (const c of paidCats) {
    const n = getCategoryQuestions(c.id).length;
    const tranches = getTranches(c);
    assert.equal(tranches[0].first, 6, c.id);
    assert.ok(n >= 35, `${c.id} has at least 35 questions`);
    const expectedTranches = n >= 55 ? 3 : 2;
    assert.equal(tranches.length, expectedTranches, `${c.id} expected ${expectedTranches} tranches`);
    assert.deepEqual(tranches[0], { k: 1, first: 6, last: 20 }, `${c.id} tranche 1`);
    assert.deepEqual(tranches[1], { k: 2, first: 21, last: 35 }, `${c.id} tranche 2 capped at 35`);
    assert.equal(trancheSize(tranches[0]), 15, `${c.id} t1 = 15 questions`);
    assert.equal(trancheSize(tranches[1]), 15, `${c.id} t2 = 15 questions`);
    if (expectedTranches === 3) {
      assert.deepEqual(tranches[2], { k: 3, first: 36, last: 55 }, `${c.id} tranche 3`);
    }
  }
  assert.equal(getTranches(CATEGORIES.find((c) => c.id === 'tech-dystopia')!).length, 2);
  assert.equal(getTranches(CATEGORIES.find((c) => c.id === 'giggle-factory')!).length, 3);
});

test('the tranche cut rule is gone', () => {
  assert.equal('trancheBounds' in questions, false);
  assert.equal('MAX_FOLDED_TAIL' in questions, false);
  assert.equal('SELLABLE_TRANCHE_MAX' in questions, false);
});

test('cat_<id>_1 opens tranche 1 only; cat_<id>_1 + cat_<id>_2 opens everything; cat_<id>_2 opens tranche 2 only', () => {
  // Single-tranche categories: cat_<id>_1 opens everything (only one tranche exists)
  for (const c of paidCats.filter((c) => getTranches(c).length === 1)) {
    const state = { ...base, entitlements: new Set([`cat_${c.id}_1`]) };
    const access = openTranchesFor(state, c);
    getCategoryQuestions(c.id).forEach((_, i) => assert.equal(isQuestionLocked(c, i, access), false, `${c.id} ${i}`));
    assert.equal(getAccessibleQuestions(c, access).length, getCategoryQuestions(c.id).length, c.id);
  }
  // Multi-tranche (40q): cat_<id>_1 opens only tranche 1
  const td = CATEGORIES.find((c) => c.id === 'tech-dystopia')!;
  const t1 = { ...base, entitlements: new Set(['cat_tech-dystopia_1']) };
  const access1 = openTranchesFor(t1, td);
  assert.equal(isQuestionLocked(td, 5, access1), false, 'Q6 open');
  assert.equal(isQuestionLocked(td, 19, access1), false, 'Q20 open');
  assert.equal(isQuestionLocked(td, 20, access1), true, 'Q21 locked (tranche 2 not purchased)');
  assert.equal(getAccessibleQuestions(td, access1).length, 20, 'tranche 1 (Q6-Q20) + 5 free = 20 accessible');
  // cat_<id>_2 opens tranche 2 only (not tranche 1)
  const t2 = { ...base, entitlements: new Set(['cat_tech-dystopia_2']) };
  const access2 = openTranchesFor(t2, td);
  assert.equal(isQuestionLocked(td, 20, access2), false, 'Q21 open with tranche-2 entitlement');
  assert.equal(isQuestionLocked(td, 34, access2), false, 'Q35 (index 34) open (t2 capped at 35)');
});

test('with nothing bought only the first 5 play; another category\'s purchase opens nothing; cat_<id>_2 opens tranche 2', () => {
  const td = CATEGORIES.find((c) => c.id === 'tech-dystopia')!;
  assert.equal(getAccessibleQuestions(td, openTranchesFor(base, td)).length, 5);
  assert.equal(getAccessibleQuestions(td, openTranchesFor({ ...base, entitlements: new Set(['cat_high-life_1']) }, td)).length, 5);
  // cat_tech-dystopia_2 opens tranche 2 (q21-q35 = 15q) + 5 free = 20 accessible
  assert.equal(getAccessibleQuestions(td, openTranchesFor({ ...base, entitlements: new Set(['cat_tech-dystopia_2']) }, td)).length, 20, 'tranche 2 without tranche 1 adds 15 questions to the 5 free');
});

test('premium_all opens tranche 1 of all categories (adult and kids); owner access yields true; web unlock opens tranche 1', () => {
  for (const c of paidCats) {
    const premiumAll = openTranchesFor({ ...base, entitlements: new Set([ENTITLEMENT_ALL]) }, c);
    assert.ok(premiumAll instanceof Set, `${c.id}: premium_all returns Set (#238)`);
    assert.ok((premiumAll as Set<number>).has(1), `${c.id}: tranche 1 open`);
    assert.equal(openTranchesFor({ ...base, ownerAccess: true }, c), true, c.id);
    // cat_<id>_1 test unlock opens tranche 1
    const web = openTranchesFor({ ...base, testUnlockEnabled: true, testUnlocks: new Set([`cat_${c.id}_1`]) }, c);
    assert.ok(web instanceof Set, `${c.id}: cat_<id>_1 test unlock returns Set`);
    assert.ok((web as Set<number>).has(1), `${c.id}: cat_<id>_1 test unlock opens tranche 1`);
  }
});

test('F5b: the sell switch is on, so kids and teen categories sell like grown-up ones', () => {
  assert.equal(questions.SELLABLE_YOUNG_TRANCHES, true);
  for (const c of CATEGORIES.filter((x) => x.audience !== 'adult' && hasPaidContent(x))) {
    assert.equal(questions.isTrancheSellable(c), true, c.id);
  }
  const kid = CATEGORIES.find((c) => c.audience === 'kids')!;
  assert.equal(questions.isTrancheSellable(kid), true);
  const adult = CATEGORIES.find((c) => c.id === 'tech-dystopia')!;
  assert.equal(questions.isTrancheSellable(adult), true);
});

test('the paywall uses the tranche-specific product id (#238)', () => {
  const src = readFileSync('app/unlock/[id].tsx', 'utf8');
  assert.match(src, /trancheProductId\(/);
  assert.match(src, /nextTranche\?\.k/);
});

import { parseMaxTranche } from '../../scripts/revenuecat/sync-catalog';

test('--max-tranche: empty string is rejected', () => {
  assert.throws(() => parseMaxTranche(['node', 'sync', '--max-tranche', '']),
    /--max-tranche must be a non-negative integer/);
});

test('--max-tranche: whitespace-only string is rejected', () => {
  assert.throws(() => parseMaxTranche(['node', 'sync', '--max-tranche', '   ']),
    /--max-tranche must be a non-negative integer/);
});

test('--max-tranche: non-integer is rejected', () => {
  assert.throws(() => parseMaxTranche(['node', 'sync', '--max-tranche', '1.5']),
    /--max-tranche must be a non-negative integer/);
});

test('--max-tranche: negative integer is rejected', () => {
  assert.throws(() => parseMaxTranche(['node', 'sync', '--max-tranche', '-1']),
    /--max-tranche must be a non-negative integer/);
});

test('--max-tranche: non-numeric string is rejected', () => {
  assert.throws(() => parseMaxTranche(['node', 'sync', '--max-tranche', 'abc']),
    /--max-tranche must be a non-negative integer/);
});

test('--max-tranche: 0 is accepted', () => {
  assert.equal(parseMaxTranche(['node', 'sync', '--max-tranche', '0']), 0);
});

test('--max-tranche: positive integer is accepted', () => {
  assert.equal(parseMaxTranche(['node', 'sync', '--max-tranche', '3']), 3);
});

test('--max-tranche: omitted flag defaults to Infinity', () => {
  assert.equal(parseMaxTranche(['node', 'sync']), Infinity);
});
