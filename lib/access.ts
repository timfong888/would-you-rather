/**
 * Whether the user may play every question in a category. Pure, unit-tested;
 * contexts/UnlockedContext.tsx feeds it live state, so a purchase that adds an
 * entitlement opens the questions on the next render, without a reload.
 */
import { ENTITLEMENT_ALL, entitlementForCategory, isCategoryEntitled } from './catalog';
import { getTranches, type Access, type CategoryDef } from '../constants/questions';
import { isPremiumAllTranche, trancheEntitlementId } from './tranche-rule';

export interface AccessState {
  /** Owner code redeemed (web and native dev builds only, lib/ownerAccessPolicy.ts). */
  ownerAccess: boolean;
  /** Active RevenueCat entitlement ids (App Store or Web Billing). */
  entitlements: ReadonlySet<string>;
  /** Categories opened with the free test unlock; ENTITLEMENT_ALL means every category (test pack). */
  testUnlocks: ReadonlySet<string>;
  /** False on production: test unlocks (and old simulated-checkout unlocks) are ignored. */
  testUnlockEnabled: boolean;
}

export function canPlayCategory(state: AccessState, id: string): boolean {
  if (state.ownerAccess) return true;
  if (isCategoryEntitled(state.entitlements, id)) return true;
  return state.testUnlockEnabled && (state.testUnlocks.has(id) || state.testUnlocks.has(ENTITLEMENT_ALL));
}

/**
 * What the player may open in a category.
 * premium_all opens tranche 1 of every category, adult and kids alike (Tim, 2026-12-03, #238).
 * cat_<id> (tranche-1 entitlement) opens ALL tranches — it was sold under D22 as "all questions
 * after the free 5" and existing buyers must not lose access (backward compat, #238).
 * Per-tranche entitlements above tranche 1 (cat_<id>_2, etc.) open only their specific tranche.
 * Owner access opens everything.
 */
export function openTranchesFor(state: AccessState, category: CategoryDef): Access {
  if (state.ownerAccess) return true;

  const owned = new Set<number>();
  const hasPremiumAll =
    state.entitlements.has(ENTITLEMENT_ALL) ||
    (state.testUnlockEnabled && state.testUnlocks.has(ENTITLEMENT_ALL));

  // cat_<id> was sold under D22 as opening all questions after the free 5.
  // Honor that promise: owning tranche 1 (or the bare legacy web-unlock id) grants all tranches.
  const t1EntId = trancheEntitlementId(category.id, 1);
  const hasT1Ent = state.entitlements.has(t1EntId);
  const hasT1ViaTest =
    state.testUnlockEnabled &&
    (state.testUnlocks.has(t1EntId) || state.testUnlocks.has(category.id));

  if (hasT1Ent || hasT1ViaTest) {
    for (const t of getTranches(category)) owned.add(t.k);
    return owned;
  }

  for (const t of getTranches(category)) {
    if (hasPremiumAll && isPremiumAllTranche(t.k)) {
      owned.add(t.k);
      continue;
    }
    const entId = trancheEntitlementId(category.id, t.k);
    if (state.entitlements.has(entId)) owned.add(t.k);
    if (state.testUnlockEnabled && state.testUnlocks.has(entId)) owned.add(t.k);
  }

  return owned;
}

/** True when the entitlements include `premium_all` or this category's own entitlement (used to word a restore). */
export function holdsAnyTranche(entitlements: Iterable<string>, categoryId: string): boolean {
  const key = entitlementForCategory(categoryId);
  for (const e of entitlements) if (e === ENTITLEMENT_ALL || e === key) return true;
  return false;
}

/**
 * A restore counts as success when the restored entitlements open what the paywall offered:
 * premium_all for tranche 1 of any category (Tim, 2026-12-03, #238), or the category's tranche-specific entitlement.
 */
export function restoreOpensTranche(entitlements: Iterable<string>, category: CategoryDef, k = 1): boolean {
  const list = [...entitlements];
  if (k === 1 && list.includes(ENTITLEMENT_ALL)) return true;
  return list.includes(trancheEntitlementId(category.id, k));
}

/**
 * What a question screen does with a question that may be locked. A buyer's
 * entitlements arrive asynchronously, so until the first fetch settles a
 * locked-looking question shows "checking" instead of bouncing to the paywall.
 */
export type QuestionGate = 'play' | 'checking' | 'paywall';

export function questionGate(input: { locked: boolean; arrivedViaShare: boolean; entitlementsLoaded: boolean }): QuestionGate {
  if (!input.locked || input.arrivedViaShare) return 'play';
  return input.entitlementsLoaded ? 'paywall' : 'checking';
}

/**
 * What the paywall does on entry, decided once: wait until entitlements have
 * loaded and navigation is ready; then an entitled visitor goes back to the
 * category (not a paywall view) and anyone else is counted as a paywall view.
 */
export type PaywallEntry = 'wait' | 'to-category' | 'track-view';

export function paywallEntry(input: { entitlementsLoaded: boolean; navReady: boolean; unlocked: boolean }): PaywallEntry {
  if (!input.entitlementsLoaded || !input.navReady) return 'wait';
  return input.unlocked ? 'to-category' : 'track-view';
}

/** True when the tranche the paywall offered at entry is now open (a late entitlement landed). */
export function offeredTrancheOpen(access: Access, offeredK: number | undefined): boolean {
  if (offeredK === undefined) return false;
  return access === true || (access instanceof Set && access.has(offeredK));
}

/**
 * After the entry decision, entitlements can still arrive late (the first fetch
 * outlived the load timeout on a slow connection). If the category becomes
 * unlocked while the paywall is idle, send the visitor to it instead of
 * offering to sell what they own. Never while a purchase, restore or owner
 * code is in flight: those show their own success screen.
 */
export function paywallLateUnlock(input: {
  entryChecked: boolean;
  navReady: boolean;
  unlocked: boolean;
  idle: boolean;
  redeemingCode: boolean;
}): boolean {
  return input.entryChecked && input.navReady && input.unlocked && input.idle && !input.redeemingCode;
}
