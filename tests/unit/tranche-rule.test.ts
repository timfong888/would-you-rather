/**
 * Acceptance tests for the shared tranche rule (Tim, 2026-12-03, #238):
 *   0-5 free  /  6-20 tranche 1 ($1.99)  /  21-end tranche 2 ($1.99)
 *   premium_all opens tranche 1 of EVERY category (adult + kids).
 *   iOS and web share the same rule (same module, same function).
 *
 * These tests are written first. They fail until lib/tranche-rule.ts is implemented.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FREE_COUNT,
  TRANCHE_BOUNDARY,
  TRANCHE_T2_LAST,
  TRANCHE_T3_LAST,
  computeTranches,
  isPremiumAllTranche,
  trancheProductId,
  trancheEntitlementId,
  applyPurchaseEvents,
} from '../../lib/tranche-rule';

// ── constants ─────────────────────────────────────────────────────────────────

test('FREE_COUNT is 5', () => {
  assert.equal(FREE_COUNT, 5);
});

test('TRANCHE_BOUNDARY is 20: positions 6-20 form tranche 1', () => {
  assert.equal(TRANCHE_BOUNDARY, 20);
});

// ── computeTranches ───────────────────────────────────────────────────────────

test('computeTranches: 0 or fewer questions → no tranches', () => {
  assert.deepEqual(computeTranches(0), []);
  assert.deepEqual(computeTranches(3), []);
});

test('computeTranches: exactly 5 questions → no tranches (all free)', () => {
  assert.deepEqual(computeTranches(5), []);
});

test('computeTranches: 6 questions → one tranche (positions 6-6, size 1)', () => {
  const t = computeTranches(6);
  assert.equal(t.length, 1);
  assert.deepEqual(t[0], { k: 1, first: 6, last: 6, size: 1 });
});

test('computeTranches: 20-question category (adult 1-tranche) → tranche 1 = positions 6-20', () => {
  const t = computeTranches(20);
  assert.equal(t.length, 1);
  assert.deepEqual(t[0], { k: 1, first: 6, last: 20, size: 15 });
});

test('computeTranches: 21-question category → two tranches', () => {
  const t = computeTranches(21);
  assert.equal(t.length, 2);
  assert.deepEqual(t[0], { k: 1, first: 6, last: 20, size: 15 });
  assert.deepEqual(t[1], { k: 2, first: 21, last: 21, size: 1 });
});

test('computeTranches: 30-question kids category → two tranches (6-20, 21-30)', () => {
  const t = computeTranches(30);
  assert.equal(t.length, 2);
  assert.deepEqual(t[0], { k: 1, first: 6, last: 20, size: 15 });
  assert.deepEqual(t[1], { k: 2, first: 21, last: 30, size: 10 });
});

test('computeTranches: 40-question adult category (moral-compass, tech-dystopia) → two tranches, t2 capped at 35', () => {
  const t = computeTranches(40);
  assert.equal(t.length, 2);
  assert.deepEqual(t[0], { k: 1, first: 6, last: 20, size: 15 });
  assert.deepEqual(t[1], { k: 2, first: 21, last: 35, size: 15 });
});

test('computeTranches: 55-question category → three tranches (6-20, 21-35, 36-55)', () => {
  const t = computeTranches(55);
  assert.equal(t.length, 3);
  assert.deepEqual(t[0], { k: 1, first: 6, last: 20, size: 15 });
  assert.deepEqual(t[1], { k: 2, first: 21, last: 35, size: 15 });
  assert.deepEqual(t[2], { k: 3, first: 36, last: 55, size: 20 });
});

test('computeTranches: 54-question category → two tranches only; t3 requires exactly 55', () => {
  const t = computeTranches(54);
  assert.equal(t.length, 2);
  assert.deepEqual(t[0], { k: 1, first: 6, last: 20, size: 15 });
  assert.deepEqual(t[1], { k: 2, first: 21, last: 35, size: 15 });
});

test('computeTranches: free and paid parts cover a contiguous range; excess questions beyond last tranche are held back', () => {
  for (const n of [5, 6, 10, 20, 21, 30, 40, 41, 54, 55, 60]) {
    const tranches = computeTranches(n);
    if (n <= FREE_COUNT) {
      assert.equal(tranches.length, 0, `n=${n}`);
      continue;
    }
    let next = FREE_COUNT + 1;
    for (const t of tranches) {
      assert.equal(t.first, next, `n=${n} gap at ${t.first}`);
      next = t.last + 1;
    }
    const lastCovered = tranches[tranches.length - 1].last;
    // t3 activates only when n >= TRANCHE_T3_LAST; otherwise t2 caps at TRANCHE_T2_LAST
    const expectedLast = n >= TRANCHE_T3_LAST ? Math.min(n, TRANCHE_T3_LAST) : Math.min(n, TRANCHE_T2_LAST);
    assert.equal(lastCovered, expectedLast, `n=${n} last tranche ends at correct boundary`);
  }
});

// ── premium_all scope (Tim, 2026-12-03) ──────────────────────────────────────

test('isPremiumAllTranche: pack opens tranche 1 only, not tranche 2 or 3', () => {
  assert.equal(isPremiumAllTranche(1), true);
  assert.equal(isPremiumAllTranche(2), false);
  assert.equal(isPremiumAllTranche(3), false);
  assert.equal(isPremiumAllTranche(0), false);
});

// ── product and entitlement IDs ───────────────────────────────────────────────

test('trancheProductId: tranche 1 → wyr_unlock_<slug> (hyphens become underscores)', () => {
  assert.equal(trancheProductId('tech-dystopia', 1), 'wyr_unlock_tech_dystopia');
  assert.equal(trancheProductId('high-life', 1), 'wyr_unlock_high_life');
  assert.equal(trancheProductId('giggle-factory', 1), 'wyr_unlock_giggle_factory');
});

test('trancheProductId: tranche 2 → wyr_unlock_<slug>_2', () => {
  assert.equal(trancheProductId('tech-dystopia', 2), 'wyr_unlock_tech_dystopia_2');
  assert.equal(trancheProductId('moral-compass', 2), 'wyr_unlock_moral_compass_2');
  assert.equal(trancheProductId('giggle-factory', 2), 'wyr_unlock_giggle_factory_2');
});

test('trancheEntitlementId: tranche 1 → cat_<slug>_1 (hyphens preserved, _1 suffix separates from legacy)', () => {
  assert.equal(trancheEntitlementId('tech-dystopia', 1), 'cat_tech-dystopia_1');
  assert.equal(trancheEntitlementId('high-life', 1), 'cat_high-life_1');
});

test('trancheEntitlementId: tranche 2 → cat_<slug>_2', () => {
  assert.equal(trancheEntitlementId('tech-dystopia', 2), 'cat_tech-dystopia_2');
  assert.equal(trancheEntitlementId('moral-compass', 2), 'cat_moral-compass_2');
});

test('trancheProductId: tranche 3 → wyr_unlock_<slug>_3', () => {
  assert.equal(trancheProductId('wildest-dreams', 3), 'wyr_unlock_wildest_dreams_3');
});

test('trancheEntitlementId: tranche 3 → cat_<slug>_3', () => {
  assert.equal(trancheEntitlementId('wildest-dreams', 3), 'cat_wildest-dreams_3');
});

// ── idempotent purchase event processing ──────────────────────────────────────

test('applyPurchaseEvents: empty list → empty set', () => {
  assert.equal(applyPurchaseEvents([]).size, 0);
});

test('applyPurchaseEvents: same event twice → one unlock (idempotent)', () => {
  const result = applyPurchaseEvents(['cat_tech-dystopia', 'cat_tech-dystopia']);
  assert.equal(result.size, 1);
  assert.ok(result.has('cat_tech-dystopia'));
});

test('applyPurchaseEvents: premium_all event three times → one entry', () => {
  const result = applyPurchaseEvents(['premium_all', 'premium_all', 'premium_all']);
  assert.equal(result.size, 1);
  assert.ok(result.has('premium_all'));
});

test('applyPurchaseEvents: distinct events accumulate correctly', () => {
  const result = applyPurchaseEvents(['cat_tech-dystopia', 'cat_tech-dystopia_2', 'premium_all']);
  assert.equal(result.size, 3);
});

test('applyPurchaseEvents: tranche-1 and tranche-2 events are distinct', () => {
  const result = applyPurchaseEvents(['cat_tech-dystopia', 'cat_tech-dystopia_2']);
  assert.equal(result.size, 2);
  assert.ok(result.has('cat_tech-dystopia'));
  assert.ok(result.has('cat_tech-dystopia_2'));
});

// ── iOS / web consistency ─────────────────────────────────────────────────────

test('iOS and web use the same computeTranches (pure, no platform imports)', () => {
  // The module is imported identically by both platforms.
  // If this test file compiles and runs without React Native, the module is platform-safe.
  assert.equal(typeof computeTranches, 'function');
  assert.equal(typeof isPremiumAllTranche, 'function');
  assert.equal(typeof trancheProductId, 'function');
  assert.equal(typeof trancheEntitlementId, 'function');
  assert.equal(typeof applyPurchaseEvents, 'function');
});
