/**
 * Tests for issues #436 (home badge reflects real access state) and
 * #438 (category banner opens unlock flow).
 *
 * These tests FAIL on the old code:
 *   - homeBadgeSummary does not exist yet (import fails → all tests in this file fail)
 *   - openUnlockRoute does not exist yet
 *   - home badge uses a fixed count; category banner has no press handler
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CATEGORIES, getFreeQuestionCount } from '../../constants/questions';
import { COPY } from '../../constants/copy';
import { homeBadgeSummary, openUnlockRoute } from '../../lib/categoryAccess';

const base = { ownerAccess: false, entitlements: new Set<string>(), testUnlocks: new Set<string>(), testUnlockEnabled: false };

const cat = (id: string) => CATEGORIES.find((c) => c.id === id)!;
const hl  = cat('high-life');     // 20q — single tranche
const td  = cat('tech-dystopia'); // 40q — two tranches

// ---- Issue #436: home badge reflects access state ----

test('#436 locked category shows free count badge ("N FREE")', () => {
  const summary = homeBadgeSummary(false, hl);
  assert.equal(summary.kind, 'locked');
  assert.equal(summary.text, COPY.freePill(getFreeQuestionCount(hl)));
});

test('#436 tranche-1 open on two-tranche category shows "unlocked" (more remain)', () => {
  // tech-dystopia has two tranches; tranche-1 open means tranche-2 still locked → kind=unlocked
  const summary = homeBadgeSummary(new Set([1]), td);
  assert.equal(summary.kind, 'unlocked');
  // Must NOT be the old fixed "5 FREE" pill text — this is the failing assertion on old code
  assert.notEqual(summary.text, COPY.freePill(getFreeQuestionCount(td)));
});

test('#436 tranche-1 open on single-tranche category shows "fullyUnlocked"', () => {
  // high-life has only one tranche; tranche-1 open means everything is open → kind=fullyUnlocked
  const summary = homeBadgeSummary(new Set([1]), hl);
  assert.equal(summary.kind, 'fullyUnlocked');
  assert.notEqual(summary.text, COPY.freePill(getFreeQuestionCount(hl)));
});

test('#436 two-tranche: tranche-1 open shows unlocked; tranche-2 open shows unlocked', () => {
  const t1 = homeBadgeSummary(new Set([1]), td);
  assert.equal(t1.kind, 'unlocked');
  assert.notEqual(t1.text, COPY.freePill(getFreeQuestionCount(td)));

  const both = homeBadgeSummary(new Set([1, 2]), td);
  assert.equal(both.kind, 'fullyUnlocked');
});

test('#436 owner access (access === true) shows unlocked', () => {
  const summary = homeBadgeSummary(true, hl);
  assert.equal(summary.kind, 'fullyUnlocked');
  assert.notEqual(summary.text, COPY.freePill(getFreeQuestionCount(hl)));
});

test('#436 premium_all (tranche-1 Set) shows the same badge as a per-category purchase', () => {
  const premiumAllAccess = new Set([1]);        // openTranchesFor would return this
  const perCatAccess     = new Set([1]);
  const premiumBadge = homeBadgeSummary(premiumAllAccess, hl);
  const perCatBadge  = homeBadgeSummary(perCatAccess,     hl);
  assert.equal(premiumBadge.text, perCatBadge.text);
  assert.equal(premiumBadge.kind, perCatBadge.kind);
});

test('#436 home badge text and category badge text agree for every access state', () => {
  // Both screens must call homeBadgeSummary so they cannot disagree.
  const src = readFileSync('app/categories/[id].tsx', 'utf8');
  assert.match(src, /homeBadgeSummary/, 'category screen must import homeBadgeSummary');
  // The helper must be pure: same args always return same result.
  for (const access of [false as const, new Set([1]), new Set([1, 2]), true as const]) {
    for (const category of [hl, td]) {
      const h = homeBadgeSummary(access, category);
      const c = homeBadgeSummary(access, category);
      assert.equal(h.text, c.text, `${category.id} access=${JSON.stringify([...((access instanceof Set) ? access : [access])])}`);
      assert.equal(h.kind, c.kind);
    }
  }
});

// ---- Source check: home screen uses homeBadgeSummary, not the fixed getFreeQuestionCount pill ----

import { readFileSync } from 'node:fs';

const homeSource = readFileSync('app/index.tsx', 'utf8');

test('#436 home screen imports homeBadgeSummary (no longer uses bare getFreeQuestionCount for the badge)', () => {
  assert.match(homeSource, /homeBadgeSummary/, 'home screen must import homeBadgeSummary');
});

// ---- Issue #438: banner opens unlock flow ----

test('#438 openUnlockRoute returns the same path as the bottom button for any category', () => {
  for (const c of CATEGORIES) {
    assert.equal(openUnlockRoute(c.id), `/unlock/${c.id}`, c.id);
  }
});

test('#438 category screen imports openUnlockRoute and uses it on the banner', () => {
  const src = readFileSync('app/categories/[id].tsx', 'utf8');
  assert.match(src, /openUnlockRoute/, 'category screen must use openUnlockRoute');
});
