/**
 * Product catalog, shared by the app, the tests and scripts/revenuecat/sync-catalog.ts.
 * Pure: no React Native imports.
 *
 * Tim's decisions (2026-12-03, #238): tranche rule — 0-5 free / 6-20 tranche 1 / 21-end tranche 2.
 * premium_all opens tranche 1 of every category, adult and kids alike.
 * Supersedes D22 (#255: single purchase, no tranches).
 *
 * Identifiers are identical in RevenueCat (Test Store), App Store Connect and
 * Google Play, so changing one is a catalog migration, not a code tweak.
 */
import { CATEGORIES, hasPaidContent, getCategoryQuestions } from '@/constants/questions';
import { IOS_V1_EXCLUDED_CATEGORIES } from '@/constants/iosV1';
import type { CategoryDef, CategoryId } from '@/constants/questions';
import {
  computeTranches,
  trancheProductId,
  trancheEntitlementId,
  type TrancheSpec,
} from './tranche-rule';

/** Entitlement that opens every paid category, including ones added later. */
export const ENTITLEMENT_ALL = 'premium_all';

/** Store product identifier for the all-categories pack. */
export const PRODUCT_ALL = 'wyr_premium_all';

/** Display prices, USD micros. The store price (from the offering) wins in the UI. */
export const PRICE_ALL_MICROS = 4_990_000;
export const PRICE_CATEGORY_MICROS = 1_990_000;
export const FALLBACK_PRICE_ALL = '$4.99';
export const FALLBACK_PRICE_CATEGORY = '$1.99';

/** RevenueCat offering that holds every package. One offering, one package per product. */
export const OFFERING_ID = 'default';

/** Tranche-1 entitlement for a category (delegates to trancheEntitlementId so both stay in sync). */
export function entitlementForCategory(id: CategoryId | string): string {
  return trancheEntitlementId(String(id), 1);
}

/** Tranche-1 product id for a category (delegates to trancheProductId so both stay in sync). */
export function productForCategory(id: CategoryId | string): string {
  return trancheProductId(String(id), 1);
}

/**
 * Categories that have something to sell (premium, or an expansion pack) in
 * the iOS v1 store catalog. Midnight Secrets and Deep Desires are left out of
 * iOS v1 (Tim, 2026-11-18), so no product exists for them.
 */
export function paidCategories(categories: CategoryDef[] = CATEGORIES): CategoryDef[] {
  return categories.filter((c) => hasPaidContent(c) && !IOS_V1_EXCLUDED_CATEGORIES.includes(c.id));
}

/**
 * A category is "entitled" when the entitlement set contains premium_all (tranche 1 of every
 * category), the new tranche-1 entitlement (cat_<id>_1), or the legacy D22 entitlement (cat_<id>).
 * Used for binary category-level access checks (can the player enter this category at all?);
 * per-question access uses openTranchesFor.
 */
export function isCategoryEntitled(active: ReadonlySet<string> | readonly string[], id: CategoryId | string): boolean {
  const set = active instanceof Set ? active : new Set(active as readonly string[]);
  const legacyEntId = `cat_${id}`;
  return set.has(ENTITLEMENT_ALL) || set.has(entitlementForCategory(id)) || set.has(legacyEntId);
}

export interface CatalogProduct {
  productId: string;
  entitlementId: string;
  title: string;
  description: string;
  priceMicros: number;
  /** null for the all-categories pack. */
  categoryId: CategoryId | null;
  /** 1-based tranche number; 0 for the all-categories pack. */
  tranche: number;
}

function trancheTitle(label: string, t: TrancheSpec, trancheCount: number): string {
  if (trancheCount === 1) return label;
  return t.k === 1 ? label : `${label}: Part ${t.k}`;
}

function trancheDescription(label: string, t: TrancheSpec, trancheCount: number): string {
  if (trancheCount === 1) return `Unlock all of ${label}`;
  if (t.k === 1) return `Unlock questions 6-20 of ${label}`;
  return `Unlock questions 21-${t.last} of ${label}`;
}

/**
 * Every product derived from the question bank so it cannot drift: the pack plus one product per
 * paid tranche per category (#238). Three single-tranche categories (high-life, time-traveler,
 * wildest-dreams) have one product; 13 categories with >20 questions have two.
 */
export function buildCatalog(categories: CategoryDef[] = CATEGORIES): CatalogProduct[] {
  const products: CatalogProduct[] = [
    {
      productId: PRODUCT_ALL,
      entitlementId: ENTITLEMENT_ALL,
      title: 'All Categories Pack',
      description: 'Questions 6-20 of every category',
      priceMicros: PRICE_ALL_MICROS,
      categoryId: null,
      tranche: 0,
    },
  ];
  for (const c of paidCategories(categories)) {
    const n = getCategoryQuestions(c.id).length;
    const tranches = computeTranches(n);
    for (const t of tranches) {
      products.push({
        productId: trancheProductId(c.id, t.k),
        entitlementId: trancheEntitlementId(c.id, t.k),
        title: trancheTitle(c.label, t, tranches.length),
        description: trancheDescription(c.label, t, tranches.length),
        priceMicros: PRICE_CATEGORY_MICROS,
        categoryId: c.id,
        tranche: t.k,
      });
    }
  }
  return products;
}
