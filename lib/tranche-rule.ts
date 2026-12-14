/**
 * Shared tranche rule for iOS and web (Tim, 2026-12-03, #238):
 *   positions 1-5 are free
 *   positions 6-20 are tranche 1 ($1.99)
 *   positions 21-end are tranche 2 ($1.99 additional)
 *   premium_all opens tranche 1 of EVERY category (adult + kids)
 *
 * Pure: no React Native, no Expo, no question-bank imports.
 * Imported identically by iOS (native) and web code paths.
 */

export const FREE_COUNT = 5;

/** Last 1-based position that belongs to tranche 1. */
export const TRANCHE_BOUNDARY = 20;

/** Last 1-based position that belongs to tranche 2. */
export const TRANCHE_T2_LAST = 35;

/**
 * Last 1-based position that belongs to tranche 3.
 * T3 only activates when a category reaches this many questions (n >= TRANCHE_T3_LAST).
 * Categories with 36-54 questions keep those positions held outside any tranche.
 */
export const TRANCHE_T3_LAST = 55;

export interface TrancheSpec {
  /** Tranche number, 1-based. */
  k: number;
  /** First question position in this tranche, 1-based inclusive. */
  first: number;
  /** Last question position in this tranche, 1-based inclusive. */
  last: number;
  /** Number of questions in this tranche. */
  size: number;
}

/**
 * Compute the tranche specs for a category with `n` total questions.
 * Returns an empty array when every question is free (n ≤ FREE_COUNT).
 */
export function computeTranches(n: number): TrancheSpec[] {
  if (n <= FREE_COUNT) return [];
  const specs: TrancheSpec[] = [];

  const t1last = Math.min(TRANCHE_BOUNDARY, n);
  specs.push({ k: 1, first: FREE_COUNT + 1, last: t1last, size: t1last - FREE_COUNT });

  if (n > TRANCHE_BOUNDARY) {
    const t2last = Math.min(TRANCHE_T2_LAST, n);
    specs.push({ k: 2, first: TRANCHE_BOUNDARY + 1, last: t2last, size: t2last - TRANCHE_BOUNDARY });
  }

  // t3 only activates when the category has a full complement of 55 questions.
  // Categories with 36-54 questions keep those positions held outside any tranche.
  if (n >= TRANCHE_T3_LAST) {
    specs.push({ k: 3, first: TRANCHE_T2_LAST + 1, last: TRANCHE_T3_LAST, size: TRANCHE_T3_LAST - TRANCHE_T2_LAST });
  }

  return specs;
}

/**
 * Returns true when the all-categories pack (wyr_premium_all) opens the given tranche.
 * Per Tim 2026-12-03: the pack opens tranche 1 of every category, adult and kids alike.
 * Tranche 2 always requires a per-category purchase.
 */
export function isPremiumAllTranche(k: number): boolean {
  return k === 1;
}

/**
 * App Store / RevenueCat product id for a tranche.
 * Tranche 1: wyr_unlock_<slug>  (hyphens become underscores)
 * Tranche k>1: wyr_unlock_<slug>_k
 */
export function trancheProductId(categorySlug: string, k: number): string {
  const slug = categorySlug.replace(/-/g, '_');
  return k === 1 ? `wyr_unlock_${slug}` : `wyr_unlock_${slug}_${k}`;
}

/**
 * RevenueCat entitlement id for a tranche.
 * Tranche 1: cat_<slug>_1  (hyphens preserved — must match catalog.ts)
 * Tranche k>1: cat_<slug>_k
 */
export function trancheEntitlementId(categorySlug: string, k: number): string {
  return `cat_${categorySlug}_${k}`;
}

/**
 * Process a list of purchase/entitlement events and return the deduplicated set.
 * Idempotent: the same event appearing multiple times is counted exactly once.
 * Pure: reads nothing external, writes nothing.
 */
export function applyPurchaseEvents(events: readonly string[]): ReadonlySet<string> {
  return new Set(events);
}
