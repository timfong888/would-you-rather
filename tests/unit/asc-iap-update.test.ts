import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// @ts-ignore plain .mjs module
import { planTextUpdates, EDITABLE_STATES } from '../../scripts/asc-iap-update.mjs';
// @ts-ignore plain .mjs module
import { validateProducts } from '../../scripts/asc-iap-create.mjs';
import { CATEGORIES } from '../../constants/questions';
import { productForCategory } from '../../lib/catalog';

const spec = JSON.parse(readFileSync('store/ios/iap-products.json', 'utf8'));
const row = (productId: string, over: Record<string, unknown> = {}) => ({ id: 'i1', state: 'READY_TO_SUBMIT', locId: 'l1', name: 'x', description: 'y', ...over });
const one = (productId: string) => ({ ...spec, products: spec.products.filter((p: any) => p.productId === productId) });

test('the product text reflects the tranche rule (#238): single-tranche says "all of", multi-tranche says "6-20"', () => {
  assert.deepEqual(validateProducts(spec), []);
  // Single-tranche adult categories (≤20 questions): still "Unlock all of"
  for (const id of ['wyr_unlock_high_life', 'wyr_unlock_time_traveler', 'wyr_unlock_wildest_dreams']) {
    const p = spec.products.find((x: any) => x.productId === id);
    assert.match(p.description, /^Unlock all of /, id);
  }
  // Multi-tranche tranche-1 adult categories: "Unlock questions 6-20 of"
  for (const id of ['wyr_unlock_moral_compass', 'wyr_unlock_social_blunders', 'wyr_unlock_career_climber', 'wyr_unlock_tech_dystopia']) {
    const p = spec.products.find((x: any) => x.productId === id);
    assert.match(p.description, /^Unlock questions 6-20 of /, id);
  }
  // Tranche-2 products: "Unlock questions 21-N of"
  for (const p of spec.products.filter((x: any) => x.productId.endsWith('_2'))) {
    assert.match(p.description, /^Unlock questions 21-\d+ of /, p.productId);
  }
  const pack = spec.products.find((x: any) => x.productId === 'wyr_premium_all');
  assert.match(pack.displayName + pack.description, /grown-up/i);
});

test('plan: changed text updates, equal text is left, missing product is not created here', () => {
  const p = spec.products[1];
  const old = row(p.productId);
  const plan = planTextUpdates(one(p.productId), new Map([[p.productId, old]]));
  assert.equal(plan[0].action, 'update');
  assert.deepEqual(plan[0].after, { name: p.displayName, description: p.description });
  assert.equal(plan[0].locId, 'l1');
  const same = planTextUpdates(one(p.productId), new Map([[p.productId, row(p.productId, { name: p.displayName, description: p.description })]]));
  assert.equal(same[0].action, 'same');
  assert.equal(planTextUpdates(one(p.productId), new Map())[0].action, 'absent');
});

test('plan: only editable states are touched; others are reported and skipped', () => {
  const p = spec.products[1];
  for (const state of ['WAITING_FOR_REVIEW', 'IN_REVIEW', 'APPROVED', 'REMOVED_FROM_SALE']) {
    assert.equal(planTextUpdates(one(p.productId), new Map([[p.productId, row(p.productId, { state })]]))[0].action, 'skip-state', state);
  }
  for (const state of EDITABLE_STATES) {
    assert.equal(planTextUpdates(one(p.productId), new Map([[p.productId, row(p.productId, { state })]]))[0].action, 'update', state);
  }
  assert.equal(planTextUpdates(one(p.productId), new Map([[p.productId, row(p.productId, { locId: null })]]))[0].action, 'no-localization');
});

test('the script writes only localization text, behind --apply, and the workflow needs a confirm string', () => {
  const src = readFileSync('scripts/asc-iap-update.mjs', 'utf8');
  const writes = [...src.matchAll(/api\('(POST|PATCH|PUT|DELETE)',\s*`([^`]+)`/g)].map((m) => `${m[1]} ${m[2].replace(/\$\{[^}]+\}/g, '{id}')}`);
  assert.deepEqual(writes, ['PATCH /v1/inAppPurchaseLocalizations/{id}']);
  assert.match(src, /if \(!apply\) \{ console\.log\([^\n]*return; \}/);
  const wf = readFileSync('.github/workflows/apple-iap-update.yml', 'utf8');
  assert.match(wf, /inputs\.apply && inputs\.confirm != 'UPDATE-IAP-TEXT'/);
  assert.match(wf, /default: false/);
});

// ---- Tranche rule (#238): 17 tranche-1 products EXIST, 13 tranche-2 products are NEW ----
const EXISTING_17 = [
  'wyr_premium_all',
  'wyr_unlock_high_life', 'wyr_unlock_moral_compass', 'wyr_unlock_social_blunders',
  'wyr_unlock_time_traveler', 'wyr_unlock_career_climber', 'wyr_unlock_tech_dystopia',
  'wyr_unlock_wildest_dreams', 'wyr_unlock_tiny_choices', 'wyr_unlock_make_believe',
  'wyr_unlock_giggle_factory', 'wyr_unlock_road_trip_rally', 'wyr_unlock_dinner_table',
  'wyr_unlock_heart_to_heart', 'wyr_unlock_future_me', 'wyr_unlock_real_talk',
  'wyr_unlock_holiday_table',
];

test('create dry run: 17 tranche-1 products exist (SKIP), 13 tranche-2 are new (WOULD CREATE)', () => {
  const ids = spec.products.map((p: any) => p.productId);
  assert.equal(ids.length, 30);
  for (const id of EXISTING_17) assert.ok(ids.includes(id), id);
  const fresh = ids.filter((id: string) => !EXISTING_17.includes(id));
  assert.equal(fresh.length, 13);
  for (const id of fresh) assert.match(id, /_2$/, `${id} should be a tranche-2 product`);
});

test('text update dry run: multi-tranche tranche-1 descriptions change to "questions 6-20"; single-tranche keep "all of"', () => {
  // Simulate the existing App Store text (old descriptions before the tranche rule)
  const old = (p: any) => row(p.productId, p.productId === 'wyr_premium_all'
    ? { name: p.displayName, description: p.description }
    : { name: p.displayName, description: 'Unlock all of ' + p.displayName });
  const existing = new Map<string, any>(spec.products.filter((p: any) => EXISTING_17.includes(p.productId)).map((p: any) => [p.productId, old(p)]));
  const plan = planTextUpdates(spec, existing);
  // 13 tranche-2 products have no App Store entry yet → absent
  const by = (a: string) => plan.filter((x: any) => x.action === a).length;
  assert.equal(by('absent'), 13, '13 tranche-2 products absent from App Store');
  // pack + single-tranche (high-life, time-traveler, wildest-dreams): same (description unchanged)
  // multi-tranche tranche-1 (moral-compass etc.): update to new description
  const hl = plan.find((x: any) => x.productId === 'wyr_unlock_high_life');
  assert.equal(hl.action, 'same', 'high-life description unchanged (single tranche)');
  const mc = plan.find((x: any) => x.productId === 'wyr_unlock_moral_compass');
  assert.equal(mc.action, 'update', 'moral-compass description changes');
  assert.equal(mc.after.description, 'Unlock questions 6-20 of Moral Compass');
});
