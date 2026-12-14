/**
 * Tests for the wildest-dreams tranche-3 question set (issue #555).
 *
 * Checks:
 *   - wildest-dreams has exactly 55 questions (35 original + 20 new)
 *   - tranche 3 covers positions 36-55, 20 questions
 *   - T3_SELLABLE_CATEGORIES is empty → t3 is not buyable on iOS or web until provisioned
 *   - no duplicate question IDs across all questions
 *   - no duplicate optionA or optionB text within wildest-dreams
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CATEGORIES,
  QUESTIONS,
  T3_SELLABLE_CATEGORIES,
  isT3Sellable,
  getCategoryQuestions,
  getNextTranche,
  getTranches,
  isNextTrancheBuyable,
} from '../../constants/questions';

const wd = CATEGORIES.find((c) => c.id === 'wildest-dreams')!;
const wdQuestions = getCategoryQuestions('wildest-dreams');

// ── question count ────────────────────────────────────────────────────────────

test('wildest-dreams: exactly 55 questions after tranche-3 addition (#555)', () => {
  assert.equal(wdQuestions.length, 55);
});

test('wildest-dreams: questions wd-36 through wd-55 are present', () => {
  for (let i = 36; i <= 55; i++) {
    assert.ok(wdQuestions.find((q) => q.id === `wd-${i}`), `wd-${i} missing`);
  }
});

// ── tranche structure ─────────────────────────────────────────────────────────

test('wildest-dreams: three tranches — t1(6-20), t2(21-35), t3(36-55)', () => {
  const tranches = getTranches(wd);
  assert.equal(tranches.length, 3);
  assert.deepEqual(tranches[0], { k: 1, first: 6, last: 20 });
  assert.deepEqual(tranches[1], { k: 2, first: 21, last: 35 });
  assert.deepEqual(tranches[2], { k: 3, first: 36, last: 55 });
});

test('wildest-dreams: t3 has exactly 20 questions (positions 36-55)', () => {
  const tranches = getTranches(wd);
  const t3 = tranches.find((t) => t.k === 3)!;
  assert.ok(t3, 't3 tranche exists');
  assert.equal(t3.last - t3.first + 1, 20);
});

// ── buyability gate ───────────────────────────────────────────────────────────

test('T3_SELLABLE_CATEGORIES is empty — no t3 is purchasable yet', () => {
  assert.equal(T3_SELLABLE_CATEGORIES.size, 0);
  assert.equal(isT3Sellable('wildest-dreams'), false);
});

test('wildest-dreams t3 is not buyable on iOS (isWeb=false)', () => {
  const tranches = getTranches(wd);
  const t3 = tranches.find((t) => t.k === 3)!;
  assert.equal(isNextTrancheBuyable(wd, t3, false), false);
});

test('wildest-dreams t3 is not buyable on web (isWeb=true) while not in T3_SELLABLE_CATEGORIES', () => {
  const tranches = getTranches(wd);
  const t3 = tranches.find((t) => t.k === 3)!;
  assert.equal(isNextTrancheBuyable(wd, t3, true), false);
});

test('wildest-dreams t1 and t2 remain buyable on web as before', () => {
  const tranches = getTranches(wd);
  const t1 = tranches.find((t) => t.k === 1)!;
  const t2 = tranches.find((t) => t.k === 2)!;
  assert.equal(isNextTrancheBuyable(wd, t1, true), true, 't1 buyable on web');
  assert.equal(isNextTrancheBuyable(wd, t2, true), true, 't2 buyable on web');
  assert.equal(isNextTrancheBuyable(wd, t1, false), true, 't1 buyable on iOS');
  assert.equal(isNextTrancheBuyable(wd, t2, false), false, 't2 not buyable on iOS (no App Store product yet)');
});

// ── no duplicate IDs ──────────────────────────────────────────────────────────

test('no duplicate question IDs across the entire question bank', () => {
  const ids = QUESTIONS.map((q) => q.id);
  const seen = new Set<string>();
  const dupes: string[] = [];
  for (const id of ids) {
    if (seen.has(id)) dupes.push(id);
    seen.add(id);
  }
  assert.deepEqual(dupes, [], `duplicate IDs found: ${dupes.join(', ')}`);
});

// ── no duplicate text in wildest-dreams ──────────────────────────────────────

test('wildest-dreams: no duplicate optionA text', () => {
  const texts = wdQuestions.map((q) => q.optionA.trim().toLowerCase());
  const seen = new Set<string>();
  const dupes: string[] = [];
  for (const t of texts) {
    if (seen.has(t)) dupes.push(t);
    seen.add(t);
  }
  assert.deepEqual(dupes, [], `duplicate optionA text found`);
});

test('wildest-dreams: no duplicate optionB text', () => {
  const texts = wdQuestions.map((q) => q.optionB.trim().toLowerCase());
  const seen = new Set<string>();
  const dupes: string[] = [];
  for (const t of texts) {
    if (seen.has(t)) dupes.push(t);
    seen.add(t);
  }
  assert.deepEqual(dupes, [], `duplicate optionB text found`);
});

test('wildest-dreams: no question in t3 is an exact repeat of an earlier question (by text similarity check)', () => {
  const t3questions = wdQuestions.slice(35); // positions 36-55 (0-indexed 35-54)
  const t1t2questions = wdQuestions.slice(0, 35);
  const allEarlyTexts = t1t2questions.flatMap((q) => [q.optionA.toLowerCase(), q.optionB.toLowerCase()]);
  const earlySet = new Set(allEarlyTexts);
  for (const q of t3questions) {
    assert.ok(!earlySet.has(q.optionA.toLowerCase()), `wd-t3 optionA duplicates earlier: "${q.optionA}"`);
    assert.ok(!earlySet.has(q.optionB.toLowerCase()), `wd-t3 optionB duplicates earlier: "${q.optionB}"`);
  }
});

// ── other categories unaffected ───────────────────────────────────────────────

test('no other adult category has 55 questions and a t3 tranche', () => {
  const otherAdult = CATEGORIES.filter((c) => c.audience === 'adult' && c.id !== 'wildest-dreams');
  for (const c of otherAdult) {
    const tranches = getTranches(c);
    assert.equal(tranches.length, 2, `${c.id} should still have 2 tranches`);
  }
});

test('giggle-factory t3 is not buyable on web even though it has 55 questions (#555 — per-category gate)', () => {
  const gf = CATEGORIES.find((c) => c.id === 'giggle-factory')!;
  const tranches = getTranches(gf);
  const t3 = tranches.find((t) => t.k === 3);
  assert.ok(t3, 'giggle-factory has a t3 tranche (55 questions)');
  assert.equal(isNextTrancheBuyable(gf, t3!, true), false, 'not buyable on web');
  assert.equal(isNextTrancheBuyable(gf, t3!, false), false, 'not buyable on iOS');
  assert.equal(isT3Sellable('giggle-factory'), false, 'not in T3_SELLABLE_CATEGORIES');
});
