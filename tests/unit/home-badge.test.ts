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
import { CATEGORIES, getFreeQuestionCount, getTranches } from '../../constants/questions';
import { COPY } from '../../constants/copy';
import { homeBadgeSummary, openUnlockRoute } from '../../lib/categoryAccess';
import { baseState as base, cat, TD as td, HL as hl } from './fixtures';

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

test('#436 tranche-1 open on two-tranche category shows "unlocked" (t2 still locked)', () => {
  // high-life now has 2 tranches (35q); tranche-1 open leaves t2 locked → kind=unlocked
  const summary = homeBadgeSummary(new Set([1]), hl);
  assert.equal(summary.kind, 'unlocked');
  assert.notEqual(summary.text, COPY.freePill(getFreeQuestionCount(hl)));
  // Both tranches open → fullyUnlocked
  const both = homeBadgeSummary(new Set([1, 2]), hl);
  assert.equal(both.kind, 'fullyUnlocked');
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
  // resolve to Set{1}. hl now has 2 tranches (35q), so Set{1} is a partial unlock.
  const premiumAllAccess = new Set([1]);
  const perCatAccess     = new Set([1]);
  const premiumBadge = homeBadgeSummary(premiumAllAccess, hl);
  const perCatBadge  = homeBadgeSummary(perCatAccess,     hl);
  assert.equal(premiumBadge.kind, perCatBadge.kind);
  assert.equal(premiumBadge.text, perCatBadge.text);
  // hl has 2 tranches: Set{1} means tranche-2 still locked → unlocked
  assert.equal(premiumBadge.kind, 'unlocked');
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

test('#436 home pill and banner both embed openRange — cannot disagree', () => {
  // This is the behavioral contract: for every kind, text and bannerText both contain openRange.
  // If either screen independently derived its text, it could use a different range → this test catches it.
  for (const access of [new Set<number>([1]), new Set<number>([2]), new Set<number>([1, 2]), true as const]) {
    for (const c of [hl, td]) {
      const s = homeBadgeSummary(access, c);
      if (s.openRange !== null) {
        assert.ok(s.text.includes(s.openRange),
          `${c.id} kind=${s.kind}: pill "${s.text}" must contain openRange "${s.openRange}"`);
        assert.ok(s.bannerText.includes(s.openRange),
          `${c.id} kind=${s.kind}: banner "${s.bannerText}" must contain openRange "${s.openRange}"`);
      }
    }
  }
});

test('#436 fully unlocked category exposes open range (not null) on both home pill and banner', () => {
  // Previously fullyUnlocked returned openRange: null — P2 fix.
  for (const c of [hl, td]) {
    const full = homeBadgeSummary(new Set<number>([1, ...getTranches(c).map(t => t.k)]), c);
    assert.equal(full.kind, 'fullyUnlocked');
    assert.ok(full.openRange !== null, `${c.id}: fully unlocked must have an openRange`);
    assert.match(full.text, /Q\d+-\d+\s+OPEN/i, `${c.id}: home pill must show range`);
    assert.match(full.bannerText, /Q\d+-\d+\s+OPEN/i, `${c.id}: banner must show range`);
  }
  // Owner access (access === true) also gets a range.
  const ownerHl = homeBadgeSummary(true, hl);
  assert.equal(ownerHl.kind, 'fullyUnlocked');
  assert.ok(ownerHl.openRange !== null, 'owner access must have an openRange');
});

test('#436 gap state (Set{2}: tranche-2 owned, tranche-1 not) shows tranche-2 range', () => {
  // A player who bought tranche 2 but not tranche 1 (e.g. refund gap) sees Q21-40 OPEN.
  const gapAccess = homeBadgeSummary(new Set<number>([2]), td);
  assert.equal(gapAccess.kind, 'unlocked');
  assert.match(gapAccess.text, /Q21-35 OPEN/i, 'gap state must show tranche-2 range (capped at 35)');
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

test('#438 openUnlockRoute and the bottom-button route agree for every category (#438 behavioral)', () => {
  // Both the banner and the bottom button call openUnlock() = router.push(openUnlockRoute(id)).
  // If they ever diverge, this test fails. (Cannot render the component; test the shared helper.)
  for (const c of CATEGORIES) {
    const route = openUnlockRoute(c.id);
    assert.equal(route, `/unlock/${c.id}`, `${c.id}: route must be /unlock/<id>`);
    // Route must start with /unlock/ — it cannot be a different screen.
    assert.match(route, /^\/unlock\//, `${c.id}: route must start with /unlock/`);
  }
});

test('#438 #551 category screen uses openUnlock on banner (when sellable) and bottom button', () => {
  // Source contract: the category screen must wire openUnlock to both the sellable banner
  // Pressable and the bottom button. If a future diff removes either, this test fails.
  const src = readFileSync('app/categories/[id].tsx', 'utf8');
  const unlockCalls = (src.match(/onPress={openUnlock}/g) || []).length;
  assert.ok(unlockCalls >= 2,
    `category screen must call openUnlock in at least 2 places (banner sellable branch + bottom button); found ${unlockCalls}`);
  // #551: when !sellable the banner must NOT be a tappable Pressable — it shows "Available soon".
  // The sellable banner Pressable uses `nextTranche && sellable &&` as its condition.
  assert.match(src, /nextTranche && sellable && \(\s*<Pressable/,
    'sellable banner branch must be a Pressable gated on `nextTranche && sellable`');
  assert.match(src, /nextTranche && !sellable && \(\s*<View/,
    'non-sellable banner branch must be a non-tappable View (#551)');
});
