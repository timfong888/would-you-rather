import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canPlayCategory, openTranchesFor, paywallEntry, paywallLateUnlock, questionGate, restoreOpensTranche } from '../../lib/access';
import type { AccessState } from '../../lib/access';
import { CATEGORIES } from '../../constants/questions';

const base: AccessState = { ownerAccess: false, entitlements: new Set(), testUnlocks: new Set(), testUnlockEnabled: false };

test('locked with no entitlement', () => {
  assert.equal(canPlayCategory(base, 'high-life'), false);
});

test('a category entitlement opens only that category', () => {
  const s = { ...base, entitlements: new Set(['cat_high-life_1']) };
  assert.equal(canPlayCategory(s, 'high-life'), true);
  assert.equal(canPlayCategory(s, 'moral-compass'), false);
});

test('premium_all opens every category, including ones added later', () => {
  const s = { ...base, entitlements: new Set(['premium_all']) };
  for (const id of ['high-life', 'moral-compass', 'a-category-added-next-year']) assert.equal(canPlayCategory(s, id), true);
});

test('a purchase that adds an entitlement flips access with no other state change (no reload needed)', () => {
  const before = { ...base };
  const after = { ...base, entitlements: new Set(['cat_tech-dystopia_1']) };
  assert.equal(canPlayCategory(before, 'tech-dystopia'), false);
  assert.equal(canPlayCategory(after, 'tech-dystopia'), true);
});

test('production ignores test unlocks and old simulated-checkout unlocks', () => {
  const s = { ...base, testUnlocks: new Set(['high-life']), testUnlockEnabled: false };
  assert.equal(canPlayCategory(s, 'high-life'), false);
});

test('test builds honor test unlocks', () => {
  const s = { ...base, testUnlocks: new Set(['high-life']), testUnlockEnabled: true };
  assert.equal(canPlayCategory(s, 'high-life'), true);
  assert.equal(canPlayCategory(s, 'moral-compass'), false);
});

test('owner access opens everything', () => {
  assert.equal(canPlayCategory({ ...base, ownerAccess: true }, 'wildest-dreams'), true);
});

test('test pack (ENTITLEMENT_ALL in test unlocks) opens every category on test builds', () => {
  const s = { ...base, testUnlocks: new Set(['premium_all']), testUnlockEnabled: true };
  for (const id of ['high-life', 'moral-compass', 'tech-dystopia', 'a-category-added-next-year']) {
    assert.equal(canPlayCategory(s, id), true);
  }
});

test('test pack is ignored on production', () => {
  const s = { ...base, testUnlocks: new Set(['premium_all']), testUnlockEnabled: false };
  assert.equal(canPlayCategory(s, 'high-life'), false);
});

test('questionGate: a locked question waits for entitlements, then goes to the paywall', () => {
  const g = (locked: boolean, arrivedViaShare: boolean, entitlementsLoaded: boolean) => questionGate({ locked, arrivedViaShare, entitlementsLoaded });
  assert.equal(g(false, false, false), 'play');
  assert.equal(g(false, false, true), 'play');
  assert.equal(g(true, true, false), 'play'); // shared question stays playable
  assert.equal(g(true, true, true), 'play');
  assert.equal(g(true, false, false), 'checking'); // a buyer's entitlements may still be loading
  assert.equal(g(true, false, true), 'paywall');
});

test('paywallEntry: decides only after load and nav; entitled visitors go to the category untracked', () => {
  const e = (entitlementsLoaded: boolean, navReady: boolean, unlocked: boolean) => paywallEntry({ entitlementsLoaded, navReady, unlocked });
  for (const unlocked of [true, false]) {
    assert.equal(e(false, true, unlocked), 'wait');
    assert.equal(e(true, false, unlocked), 'wait');
    assert.equal(e(false, false, unlocked), 'wait');
  }
  assert.equal(e(true, true, true), 'to-category');
  assert.equal(e(true, true, false), 'track-view');
});

// ---- Tranche rule (#238): iOS path and web path both fail on D22 ----

const cat = (id: string) => CATEGORIES.find((c) => c.id === id)!;

test('iOS path (#238): premium_all opens tranche 1 only — fails on D22 which opens everything', () => {
  const withPack = { ...base, entitlements: new Set(['premium_all']) };
  // moral-compass has 40 questions → 2 tranches; premium_all must open k=1 only, not k=2.
  const access = openTranchesFor(withPack, cat('moral-compass'));
  assert.ok(access instanceof Set, 'premium_all yields a Set, not true (D22 would yield true)');
  assert.ok((access as Set<number>).has(1), 'tranche 1 is open');
  assert.equal((access as Set<number>).has(2), false, 'tranche 2 is not opened by premium_all');
});

test('iOS path (#238): premium_all opens tranche 1 of kids category — fails on D22 which blocked kids', () => {
  const withPack = { ...base, entitlements: new Set(['premium_all']) };
  // tiny-choices is a kids category; D22 blocked premium_all for kids.
  const access = openTranchesFor(withPack, cat('tiny-choices'));
  assert.ok(access instanceof Set, 'premium_all yields a Set for kids category');
  assert.ok((access as Set<number>).has(1), 'tranche 1 of kids category is open with premium_all');
});

test('web path (#238): tranche-2 entitlement opens only tranche 2, not tranche 1', () => {
  const withT2 = { ...base, entitlements: new Set(['cat_moral-compass_2']) };
  const access = openTranchesFor(withT2, cat('moral-compass'));
  assert.ok(access instanceof Set);
  assert.equal((access as Set<number>).has(1), false, 'tranche 1 not opened by cat_moral-compass_2');
  assert.ok((access as Set<number>).has(2), 'tranche 2 is opened by cat_moral-compass_2');
});

test('web path (#238): new tranche-1 entitlement opens only tranche 1, not tranche 2', () => {
  const withT1 = { ...base, entitlements: new Set(['cat_moral-compass_1']) };
  const access = openTranchesFor(withT1, cat('moral-compass'));
  assert.ok(access instanceof Set);
  assert.ok((access as Set<number>).has(1), 'tranche 1 is open');
  assert.equal((access as Set<number>).has(2), false, 'tranche 2 is NOT opened by cat_moral-compass_1');
});

test('web path (#238): tranche-1 and tranche-2 entitlements together open both tranches', () => {
  const withBoth = { ...base, entitlements: new Set(['cat_moral-compass_1', 'cat_moral-compass_2']) };
  const access = openTranchesFor(withBoth, cat('moral-compass'));
  assert.ok(access instanceof Set);
  assert.ok((access as Set<number>).has(1));
  assert.ok((access as Set<number>).has(2));
});

test('#238: premium_all restore succeeds for any category tranche 1 (not just adult)', () => {
  assert.equal(restoreOpensTranche(['premium_all'], cat('moral-compass'), 1), true, 'adult tranche 1');
  assert.equal(restoreOpensTranche(['premium_all'], cat('tiny-choices'), 1), true, 'kids tranche 1');
  assert.equal(restoreOpensTranche(['premium_all'], cat('moral-compass'), 2), false, 'premium_all does not restore tranche 2');
});

test('#238: cat_<id>_1 testUnlock opens tranche 1; bare id still accepted by canPlayCategory (session compat)', () => {
  // handleFreeUnlock now writes cat_<id>_1; this is the primary path.
  const webFreeT1 = { ...base, testUnlocks: new Set(['cat_moral-compass_1']), testUnlockEnabled: true };
  assert.equal(canPlayCategory(webFreeT1, 'moral-compass'), true, 'tranche entitlement accepted by canPlayCategory');
  const accessT1 = openTranchesFor(webFreeT1, cat('moral-compass'));
  assert.ok(accessT1 instanceof Set);
  assert.equal((accessT1 as Set<number>).has(1), true, 'cat_<id>_1 opens tranche 1');
  assert.equal((accessT1 as Set<number>).has(2), false, 'cat_<id>_1 does not open tranche 2');

  // Bare id may already be in session storage from earlier visits; canPlayCategory keeps it valid.
  const webFreeBare = { ...base, testUnlocks: new Set(['moral-compass']), testUnlockEnabled: true };
  assert.equal(canPlayCategory(webFreeBare, 'moral-compass'), true, 'bare id still accepted (session compat)');
  const accessBare = openTranchesFor(webFreeBare, cat('moral-compass'));
  assert.ok(accessBare instanceof Set);
  assert.equal((accessBare as Set<number>).has(1), false, 'bare id grants no tranches in openTranchesFor');
});

test('paywallLateUnlock: entitlements arriving after the timeout send an idle visitor to the category (Sinatra P2)', () => {
  const base = { entryChecked: true, navReady: true, unlocked: true, idle: true, redeemingCode: false };
  // The late-fetch case: entry already decided "track-view", then the category unlocks.
  assert.equal(paywallLateUnlock(base), true);
  // Not before the entry decision (the entry effect handles that) or before navigation is ready.
  assert.equal(paywallLateUnlock({ ...base, entryChecked: false }), false);
  assert.equal(paywallLateUnlock({ ...base, navReady: false }), false);
  // Still locked: stay on the paywall.
  assert.equal(paywallLateUnlock({ ...base, unlocked: false }), false);
  // A purchase/restore in flight or its success screen, or an owner code being redeemed: those own the flow.
  assert.equal(paywallLateUnlock({ ...base, idle: false }), false);
  assert.equal(paywallLateUnlock({ ...base, redeemingCode: true }), false);
});
