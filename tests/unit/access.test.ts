import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canPlayCategory, openTranchesFor, paywallEntry, paywallLateUnlock, questionGate, restoreOpensTranche } from '../../lib/access';
import type { AccessState } from '../../lib/access';
import { CATEGORIES, getTranches } from '../../constants/questions';
import type { Access, CategoryDef } from '../../constants/questions';
import { baseState as base, cat } from './fixtures';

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
  const s = { ...base, testUnlocks: new Set(['cat_high-life_1']), testUnlockEnabled: true };
  assert.equal(canPlayCategory(s, 'high-life'), true);
  assert.equal(canPlayCategory(s, 'moral-compass'), false);
  assert.equal(
    canPlayCategory({ ...base, testUnlocks: new Set(['high-life']), testUnlockEnabled: true }, 'high-life'),
    false,
    'bare id written before #238 no longer counts',
  );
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

test('paywallEntry: sellable=false shows unlock page (MORE AVAILABLE SOON state, #551 loop fix)', () => {
  // Before #551: sellable=false redirected to category to avoid a "disabled CTA" state.
  // After #551: the category hero pill is always tappable to /unlock/<id>, so redirecting on
  // sellable=false created a category → unlock → category loop. The unlock page already shows
  // "MORE AVAILABLE SOON" copy when !sellable, so we let it render instead of redirecting.
  assert.equal(
    paywallEntry({ entitlementsLoaded: true, navReady: true, unlocked: false, sellable: false }),
    'track-view',
    'non-sellable tranche must show the unlock page (MORE AVAILABLE SOON), not loop back to category',
  );
  // Still waits for entitlements before deciding.
  assert.equal(
    paywallEntry({ entitlementsLoaded: false, navReady: true, unlocked: false, sellable: false }),
    'wait',
  );
  // sellable=true (normal sellable case) is unaffected.
  assert.equal(
    paywallEntry({ entitlementsLoaded: true, navReady: true, unlocked: false, sellable: true }),
    'track-view',
  );
});

// ---- Tranche rule (#238): iOS path and web path both fail on D22 ----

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

test('#238: canPlayCategory and openTranchesFor agree: bare id grants nothing in both; cat_<id>_k grants in both', () => {
  // Bare id (written by the web free unlock before #238): no grant in either function.
  const bareState = { ...base, testUnlocks: new Set(['moral-compass']), testUnlockEnabled: true };
  assert.equal(canPlayCategory(bareState, 'moral-compass'), false, 'bare id grants nothing to canPlayCategory');
  assert.deepEqual(openTranchesFor(bareState, cat('moral-compass')), new Set(), 'bare id grants nothing to openTranchesFor');

  // cat_<id>_1 in testUnlocks: agree on tranche 1 open, tranche 2 not.
  const t1State = { ...base, testUnlocks: new Set(['cat_moral-compass_1']), testUnlockEnabled: true };
  assert.equal(canPlayCategory(t1State, 'moral-compass'), true, 'cat_<id>_1 grants canPlayCategory');
  const t1Access = openTranchesFor(t1State, cat('moral-compass')) as Set<number>;
  assert.ok(t1Access.has(1), 'cat_<id>_1 opens tranche 1');
  assert.equal(t1Access.has(2), false, 'cat_<id>_1 does not open tranche 2');

  // cat_<id>_2 alone, once via entitlements and once via testUnlocks: agree on tranche 2 open, tranche 1 not.
  const t2ViaEntitlements = { ...base, entitlements: new Set(['cat_moral-compass_2']) };
  assert.equal(canPlayCategory(t2ViaEntitlements, 'moral-compass'), true, 'cat_<id>_2 entitlement grants canPlayCategory');
  const t2EntAccess = openTranchesFor(t2ViaEntitlements, cat('moral-compass')) as Set<number>;
  assert.ok(t2EntAccess.has(2), 'cat_<id>_2 entitlement opens tranche 2');
  assert.equal(t2EntAccess.has(1), false, 'cat_<id>_2 entitlement does not open tranche 1');

  const t2ViaTestUnlock = { ...base, testUnlocks: new Set(['cat_moral-compass_2']), testUnlockEnabled: true };
  assert.equal(canPlayCategory(t2ViaTestUnlock, 'moral-compass'), true, 'cat_<id>_2 test unlock grants canPlayCategory');
  const t2TestAccess = openTranchesFor(t2ViaTestUnlock, cat('moral-compass')) as Set<number>;
  assert.ok(t2TestAccess.has(2), 'cat_<id>_2 test unlock opens tranche 2');
  assert.equal(t2TestAccess.has(1), false, 'cat_<id>_2 test unlock does not open tranche 1');

  // cat_<id>_2 in testUnlocks with testUnlockEnabled false: agree on no grant at all.
  const t2Disabled = { ...base, testUnlocks: new Set(['cat_moral-compass_2']), testUnlockEnabled: false };
  assert.equal(canPlayCategory(t2Disabled, 'moral-compass'), false, 'disabled test unlock grants nothing to canPlayCategory');
  assert.deepEqual(openTranchesFor(t2Disabled, cat('moral-compass')), new Set(), 'disabled test unlock grants nothing to openTranchesFor');
});

test('#238: canPlayCategory(state, id) === openTranchesFor(state, category) opening at least one tranche, across every category and grant shape', () => {
  const access = (state: AccessState, c: CategoryDef): Access => openTranchesFor(state, c);
  const opensSomething = (a: Access): boolean => a === true || (a instanceof Set && a.size > 0);

  const otherId = 'tech-dystopia';
  const grantShapes = (id: string): string[] => [
    // 'nothing' is represented by an empty grants array below, not a placeholder id here.
    id,
    `cat_${id}_1`,
    `cat_${id}_2`,
    'premium_all',
    `cat_${otherId}_1`,
  ];

  for (const c of CATEGORIES) {
    // Skip categories with no paid tranches: premium_all would make canPlayCategory true
    // (it matches ENTITLEMENT_ALL unconditionally) while openTranchesFor has no tranche to
    // add it to, so the two would legitimately disagree. No category hits this today
    // (every category has >5 questions / at least one tranche), but the matrix guards it.
    if (getTranches(c).length === 0) continue;

    const grants = ['__nothing__', ...grantShapes(c.id)];
    for (const grant of grants) {
      for (const place of ['entitlements', 'testUnlocks'] as const) {
        for (const testUnlockEnabled of [true, false]) {
          const entitlements = new Set<string>();
          const testUnlocks = new Set<string>();
          if (grant !== '__nothing__') {
            (place === 'entitlements' ? entitlements : testUnlocks).add(grant);
          }
          const state: AccessState = { ownerAccess: false, entitlements, testUnlocks, testUnlockEnabled };
          const a = access(state, c);
          const msg: string = `${c.id} grant=${grant} place=${place} enabled=${testUnlockEnabled}`;
          assert.equal(canPlayCategory(state, c.id), opensSomething(a), msg);
        }
      }
    }
  }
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
