import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CATEGORIES, hasPaidContent } from '../../constants/questions';
import { IOS_V1_EXCLUDED_CATEGORIES } from '../../constants/iosV1';
import {
  ENTITLEMENT_ALL,
  PRODUCT_ALL,
  PRICE_ALL_MICROS,
  PRICE_CATEGORY_MICROS,
  buildCatalog,
  entitlementForCategory,
  isCategoryEntitled,
  productForCategory,
  trancheDescription,
} from '../../lib/catalog';
import { computeTranches } from '../../lib/tranche-rule';
import * as catalogModule from '../../lib/catalog';

const paid = CATEGORIES.filter((c) => hasPaidContent(c) && !IOS_V1_EXCLUDED_CATEGORIES.includes(c.id));

test('#238 tranche rule: catalog is pack + one product per tranche per paid category', () => {
  const catalog = buildCatalog();
  assert.equal(catalog[0].productId, PRODUCT_ALL);
  assert.equal(catalog[0].priceMicros, PRICE_ALL_MICROS);
  // Every paid category has at least tranche 1; categories with >20 questions have tranche 2.
  for (const c of paid) {
    const mine = catalog.filter((x) => x.categoryId === c.id);
    assert.ok(mine.length >= 1, `${c.id} has at least one product`);
    assert.equal(mine[0].productId, productForCategory(c.id), `${c.id} tranche-1 id`);
    assert.equal(mine[0].entitlementId, entitlementForCategory(c.id), `${c.id} tranche-1 entitlement`);
    assert.equal(mine[0].priceMicros, PRICE_CATEGORY_MICROS);
  }
});

test('33 products: pack, 16 tranche-1 categories, 16 tranche-2 categories (#238)', () => {
  const catalog = buildCatalog();
  const t1 = catalog.filter((p) => p.tranche === 1);
  const t2 = catalog.filter((p) => p.tranche === 2);
  assert.equal(catalog.length, 33, 'pack + 16 tranche-1 + 16 tranche-2');
  assert.equal(t1.length, 16, '16 tranche-1 category products');
  assert.equal(t2.length, 16, '16 tranche-2 category products (all categories now have 35q)');
  // tranche-1 product ids are unchanged (backward-compatible); entitlement ids gain _1 suffix
  assert.equal(productForCategory('high-life'), 'wyr_unlock_high_life');
  assert.equal(entitlementForCategory('high-life'), 'cat_high-life_1');
  // tranche-2 ids carry the _2 suffix
  const t2ids = t2.map((p) => p.productId).sort();
  assert.ok(t2ids.every((id) => /_2$/.test(id)), 'tranche-2 ids end with _2');
  assert.deepEqual(
    catalog.filter((p) => p.categoryId && p.tranche === 1 && p.categoryId !== 'high-life' && p.categoryId !== 'time-traveler' && p.categoryId !== 'wildest-dreams').map((p) => p.productId).sort().slice(0, 3),
    ['wyr_unlock_career_climber', 'wyr_unlock_dinner_table', 'wyr_unlock_future_me'],
  );
});

test('product text fits App Store Connect limits (name 30, description 45) and says what it opens', () => {
  for (const p of buildCatalog()) {
    assert.ok(p.title.length <= 30, `${p.productId} title too long: "${p.title}"`);
    assert.ok(p.description.length <= 45, `${p.productId} description too long: "${p.description}"`);
  }
  const byId = Object.fromEntries(buildCatalog().map((p) => [p.productId, p]));
  // All categories now have 2 tranches (35q minimum); tranche-1 always "6-20"
  assert.equal(byId.wyr_unlock_high_life.description, 'Unlock questions 6-20 of The High Life');
  assert.equal(byId.wyr_unlock_time_traveler.description, 'Unlock questions 6-20 of Time Traveler');
  assert.equal(byId.wyr_unlock_wildest_dreams.description, 'Unlock questions 6-20 of Wildest Dreams');
  assert.equal(byId.wyr_unlock_tech_dystopia.description, 'Unlock questions 6-20 of Tech Dystopia');
  assert.equal(byId.wyr_unlock_moral_compass.description, 'Unlock questions 6-20 of Moral Compass');
  // Tranche-2 always "21-35" (uniform across all categories)
  assert.equal(byId.wyr_unlock_tech_dystopia_2.description, 'Unlock questions 21-35 of Tech Dystopia');
  assert.equal(byId.wyr_unlock_giggle_factory_2.description, 'Unlock questions 21-35 of Giggle Factory');
  assert.equal(byId.wyr_unlock_high_life_2.description, 'Unlock questions 21-35 of The High Life');
  // Tranche-3 description derives range from spec (36-55), not hardcoded fallback
  const t3spec = computeTranches(55).find((t) => t.k === 3)!;
  assert.equal(trancheDescription('Wildest Dreams', t3spec, 3), 'Unlock questions 36-55 of Wildest Dreams');
  assert.ok('Unlock questions 36-55 of Wildest Dreams'.length <= 45, 't3 description fits ASC 45-char limit');
});

test('approved prices (Tim, 2026-11-18): $4.99 pack, $1.99 category', () => {
  assert.equal(PRICE_ALL_MICROS, 4_990_000);
  assert.equal(PRICE_CATEGORY_MICROS, 1_990_000);
});

test('free categories with no paid content are not for sale; the retired Kids & Family category has no product', () => {
  assert.equal(buildCatalog().some((p) => (p.categoryId as string) === 'kids-family'), false);
});

test('identifiers are stable and store-safe', () => {
  for (const p of buildCatalog()) assert.match(p.productId, /^[a-z0-9_]+$/);
  assert.equal(new Set(buildCatalog().map((p) => p.productId)).size, buildCatalog().length);
});

test('access: pack opens every category, category unlock opens only itself', () => {
  assert.equal(isCategoryEntitled([ENTITLEMENT_ALL], 'high-life'), true);
  assert.equal(isCategoryEntitled([ENTITLEMENT_ALL], 'a-category-added-later'), true);
  assert.equal(isCategoryEntitled([entitlementForCategory('high-life')], 'high-life'), true);
  assert.equal(isCategoryEntitled([entitlementForCategory('high-life')], 'deep-desires'), false);
  assert.equal(isCategoryEntitled(new Set<string>(), 'high-life'), false);
});

test('iOS v1 leaves Midnight Secrets and Deep Desires out (Tim, 2026-11-18): no products for them', () => {
  assert.deepEqual([...IOS_V1_EXCLUDED_CATEGORIES].sort(), ['deep-desires', 'midnight-secrets']);
  const ids = buildCatalog().map((p) => p.productId);
  assert.equal(ids.includes('wyr_unlock_midnight_secrets'), false);
  assert.equal(ids.includes('wyr_unlock_deep_desires'), false);
});

test('t3 products absent from catalog while T3_SELLABLE_CATEGORIES is empty (#555 regression)', () => {
  // computeTranches(55) returns a t3 spec for every 55-question category (wildest-dreams AND
  // giggle-factory). buildCatalog must filter per-category so that adding wildest-dreams to
  // T3_SELLABLE_CATEGORIES does not inadvertently make giggle-factory_3 buyable too.
  const ids = buildCatalog().map((p) => p.productId);
  assert.equal(ids.includes('wyr_unlock_wildest_dreams_3'), false,
    'wyr_unlock_wildest_dreams_3 must not be emitted while not in T3_SELLABLE_CATEGORIES');
  assert.equal(ids.includes('wyr_unlock_giggle_factory_3'), false,
    'wyr_unlock_giggle_factory_3 must not be emitted while not in T3_SELLABLE_CATEGORIES');
  assert.equal(ids.includes('wyr_unlock_wildest_dreams'), true, 'wildest-dreams t1 must still be present');
  assert.equal(ids.includes('wyr_unlock_wildest_dreams_2'), true, 'wildest-dreams t2 must still be present');
  assert.equal(ids.includes('wyr_unlock_giggle_factory'), true, 'giggle-factory t1 must still be present');
  assert.equal(ids.includes('wyr_unlock_giggle_factory_2'), true, 'giggle-factory t2 must still be present');
});
