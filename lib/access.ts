/**
 * Whether the user may play every question in a category. Pure, unit-tested;
 * contexts/UnlockedContext.tsx feeds it live state, so a purchase that adds an
 * entitlement opens the questions on the next render, without a reload.
 */
import { ENTITLEMENT_ALL, entitlementForCategory } from './catalog';
import { getTranches, isQuestionLocked, type Access, type CategoryDef } from '../constants/questions';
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

/**
 * The grant sets consulted by both canPlayCategory and openTranchesFor, so the two can never
 * drift (#238, Sinatra review on PR #427): live entitlements, plus test unlocks when enabled.
 * A bare category id in either set is not a grant — only ENTITLEMENT_ALL or a tranche
 * entitlement id (cat_<id>_k) is. The web free unlock writes cat_<id>_k (handleFreeUnlock in
 * app/unlock/[id].tsx); a bare id can only be left over from before #238 and is ignored.
 */
function grantSets(state: AccessState): ReadonlySet<string>[] {
  const sets: ReadonlySet<string>[] = [state.entitlements];
  if (state.testUnlockEnabled) sets.push(state.testUnlocks);
  return sets;
}

/**
 * Whether the player may enter a category at all (any tranche, or everything).
 * True exactly when openTranchesFor(state, category-with-id-`id`) would open at least one
 * tranche, or everything — owner access, ENTITLEMENT_ALL, or any cat_<id>_k grant. Bare
 * category ids (pre-#238 free unlocks) are ignored by both functions.
 */
export function canPlayCategory(state: AccessState, id: string): boolean {
  if (state.ownerAccess) return true;
  const prefix = `cat_${id}_`;
  for (const set of grantSets(state)) {
    if (set.has(ENTITLEMENT_ALL)) return true;
    // `cat_<id>` was the entitlement attached to the original single-category
    // product. It promised the whole category, so keep honoring it for buyers
    // whose product is still attached to that legacy RevenueCat entitlement.
    if (set === state.entitlements && set.has(`cat_${id}`)) return true;
    for (const e of set) if (e.startsWith(prefix)) return true;
  }
  return false;
}

/**
 * What the player may open in a category.
 * premium_all opens tranche 1 of every category, adult and kids alike (Tim, 2026-12-03, #238).
 * cat_<id>_1 opens only tranche 1 so tranche 2 can be sold separately.
 * cat_<id>_k (k > 1) opens only tranche k.
 * Owner access opens everything. Bare category ids (pre-#238 free unlocks) are ignored.
 */
export function openTranchesFor(state: AccessState, category: CategoryDef): Access {
  if (state.ownerAccess) return true;

  // Before the tranche migration, `wyr_unlock_<slug>` granted
  // `cat_<id>` and unlocked the entire category. Some live RevenueCat
  // products can still return that entitlement; never strand a paid buyer on
  // the free five while the catalog migration catches up.
  if (state.entitlements.has(`cat_${category.id}`)) return true;

  const sets = grantSets(state);
  const hasPremiumAll = sets.some((s) => s.has(ENTITLEMENT_ALL));

  const owned = new Set<number>();
  for (const t of getTranches(category)) {
    if (hasPremiumAll && isPremiumAllTranche(t.k)) {
      owned.add(t.k);
      continue;
    }
    const entId = trancheEntitlementId(category.id, t.k);
    for (const s of sets) if (s.has(entId)) owned.add(t.k);
  }

  return owned;
}

/** True when the entitlements include `premium_all` or the tranche-1 entitlement for the category. */
export function holdsAnyTranche(entitlements: Iterable<string>, categoryId: string): boolean {
  const key = entitlementForCategory(categoryId);
  const legacyKey = `cat_${categoryId}`;
  for (const e of entitlements) if (e === ENTITLEMENT_ALL || e === key || e === legacyKey) return true;
  return false;
}

/**
 * A restore counts as success when the restored entitlements open what the paywall offered:
 * premium_all for tranche 1 of any category (Tim, 2026-12-03, #238), or the category's
 * tranche-specific entitlement (cat_<id>_k).
 */
export function restoreOpensTranche(entitlements: Iterable<string>, category: CategoryDef, k = 1): boolean {
  const list = [...entitlements];
  if (k === 1 && list.includes(ENTITLEMENT_ALL)) return true;
  return list.includes(trancheEntitlementId(category.id, k)) || list.includes(`cat_${category.id}`);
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
 *
 * When `sellable` is false (next tranche exists but is not yet in the App Store),
 * we show the unlock page so it can display the "MORE AVAILABLE SOON" state.
 * Redirecting to category in this state would create a loop when the user taps
 * the category hero pill, which always routes to /unlock/<id> (#551).
 */
export type PaywallEntry = 'wait' | 'to-category' | 'track-view';

export function paywallEntry(input: { entitlementsLoaded: boolean; navReady: boolean; unlocked: boolean; sellable?: boolean }): PaywallEntry {
  if (!input.entitlementsLoaded || !input.navReady) return 'wait';
  if (input.unlocked) return 'to-category';
  return 'track-view';
}

/** True when the tranche the paywall offered at entry is now open (a late entitlement landed). */
export function offeredTrancheOpen(access: Access, offeredK: number | undefined): boolean {
  if (offeredK === undefined) return false;
  return access === true || (access instanceof Set && access.has(offeredK));
}

/**
 * Pure routing helper for the post-purchase "Start Playing" button.
 * Returns the route string; callers pass the result to router.replace().
 * Extracted so it can be unit-tested without rendering the paywall component.
 */
export function startPlayingRoute(
  questions: { id: string }[],
  startIdx: number,
  category: CategoryDef,
  access: Access,
  categoryId: string,
): string {
  const firstQ = questions[startIdx];
  if (firstQ && !isQuestionLocked(category, startIdx, access)) {
    return `/game/${firstQ.id}?cat=${categoryId}&idx=${startIdx}`;
  }
  return `/categories/${categoryId}`;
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
