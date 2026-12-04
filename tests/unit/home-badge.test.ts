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

test('#436 premium_all (tranche-1 Set) shows the same badge kind as a per-category purchase', () => {
  // Both openTranchesFor({entitlements:Set(['premium_all']},...) and a per-category purchase
  // resolve to Set{1} for single-tranche categories like high-life.
  const premiumAllAccess = new Set([1]);
  const perCatAccess     = new Set([1]);
  const premiumBadge = homeBadgeSummary(premiumAllAccess, hl);
  const perCatBadge  = homeBadgeSummary(perCatAccess,     hl);
  assert.equal(premiumBadge.kind, perCatBadge.kind);
  assert.equal(premiumBadge.text, perCatBadge.text);
  // single-tranche: Set{1} means fully unlocked on high-life
  assert.equal(premiumBadge.kind, 'fullyUnlocked');
});

test('#436 partial unlock exposes the open question range in both home pill and category banner', () => {
  const partial = homeBadgeSummary(new Set<number>([1]), td); // tranche-1 open, tranche-2 locked
  assert.equal(partial.kind, 'unlocked');
  assert.ok(partial.openRange !== null, 'openRange must be set for partial unlock');
  // Home pill must include the range (short form, no lengthy banner copy)
  assert.match(partial.text, /Q\d+-\d+\s+OPEN/i,
    'home pill must show the open question range, e.g. "Q6-20 OPEN"');
  // Category banner must include the range AND the remaining locked count
  assert.match(partial.bannerText, /Q\d+-\d+\s+OPEN/i,
    'category banner must include the open range');
  assert.match(partial.bannerText, /more to unlock/i,
    'category banner must include remaining locked count');
});

test('#436 home badge pill and category banner agree on open range for every partial-unlock state', () => {
  // Both screens call homeBadgeSummary and use different fields; both must reference the same range.
  for (const cat of [td]) {
    const partial = homeBadgeSummary(new Set<number>([1]), cat);
    if (partial.kind !== 'unlocked') continue;
    assert.ok(partial.openRange, 'openRange must be populated');
    // Both fields must contain the same range string — they cannot disagree.
    assert.ok(partial.text.includes(partial.openRange),
      `home pill "${partial.text}" must contain openRange "${partial.openRange}"`);
    assert.ok(partial.bannerText.includes(partial.openRange),
      `category banner "${partial.bannerText}" must contain openRange "${partial.openRange}"`);
  }
  // Category screen must use badgeSummary.bannerText for its banner (not independent derivation).
  const src = readFileSync('app/categories/[id].tsx', 'utf8');
  assert.match(src, /badgeSummary\.bannerText/, 'category banner must use badgeSummary.bannerText');
});

test('#436 gap state (Set{2}: tranche-2 owned, tranche-1 not) shows tranche-2 range', () => {
  // A player who bought tranche 2 but not tranche 1 (e.g. refund gap) sees Q21-40 OPEN.
  const gapAccess = homeBadgeSummary(new Set<number>([2]), td);
  assert.equal(gapAccess.kind, 'unlocked');
  assert.match(gapAccess.text, /Q21-40 OPEN/i, 'gap state must show tranche-2 range');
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

test('#438 category screen: sellable banner is a Pressable with onPress; non-sellable is a plain View', () => {
  const src = readFileSync('app/categories/[id].tsx', 'utf8');
  // The sellable path wraps trialBanner in a Pressable with onPress={openUnlock}.
  assert.match(src, /Pressable[\s\S]*?onPress={openUnlock}[\s\S]*?trialBannerPressable/,
    'sellable banner must be a Pressable with onPress={openUnlock}');
  // The inert (non-sellable) path is a plain View — no onPress.
  // Check both branches exist: Pressable (sellable) and View (inert).
  assert.match(src, /sellable \? \(/, 'must have sellable ternary branch');
  assert.match(src, /\) : \(\s*<View style={styles\.trialBanner}/,
    'non-sellable fallback must be a plain View, not a Pressable');
});
