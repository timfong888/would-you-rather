import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildCatalog } from '../../lib/catalog';
// @ts-ignore: plain .mjs script
import { validateProducts, findPricePoint } from '../../scripts/asc-iap-create.mjs';

const spec = JSON.parse(readFileSync('store/ios/iap-products.json', 'utf8'));

test('IAP product file matches the catalog: same ids, approved prices', () => {
  const catalog = buildCatalog();
  assert.deepEqual(spec.products.map((p: any) => p.productId).sort(), catalog.map((c) => c.productId).sort());
  for (const c of catalog) {
    const p = spec.products.find((x: any) => x.productId === c.productId);
    assert.equal(Math.round(Number(p.priceUsd) * 1_000_000), c.priceMicros, c.productId);
  }
});

test('IAP product text is the catalog text, so a purchase sheet says what it opens', () => {
  for (const c of buildCatalog()) {
    const p = spec.products.find((x: any) => x.productId === c.productId);
    assert.equal(p.displayName, c.title, c.productId);
    assert.equal(p.description, c.description, c.productId);
  }
});

test('IAP product file passes App Store Connect field limits', () => {
  assert.deepEqual(validateProducts(spec), []);
  assert.equal(spec.products.length, 33, 'pack + 16 tranche-1 category products + 16 tranche-2 (#238)');
});

test('validation catches bad entries', () => {
  // 7 errors: invalid spec.type, bad productId, no-valid-resolved-type, empty referenceName, displayName>30, description>45, bad priceUsd
  const bad = { type: 'SUBSCRIPTION', products: [{ productId: 'a b', referenceName: '', displayName: 'x'.repeat(31), description: 'y'.repeat(46), priceUsd: '1.9' }] };
  assert.equal(validateProducts(bad).length, 7);
});

test('validateProducts accepts CONSUMABLE at spec level', () => {
  const spec = {
    type: 'CONSUMABLE',
    locale: 'en-US', baseTerritory: 'USA', familySharable: false,
    products: [{ productId: 'pack5', referenceName: 'Pack of 5', displayName: 'Pack of 5', description: 'Pack of 5 credits', priceUsd: '9.99' }],
  };
  assert.deepEqual(validateProducts(spec), []);
});

test('validateProducts accepts per-product inAppPurchaseType overriding spec.type', () => {
  const spec = {
    type: 'NON_CONSUMABLE',
    locale: 'en-US', baseTerritory: 'USA', familySharable: false,
    products: [
      { productId: 'prod_a', referenceName: 'Prod A', displayName: 'Prod A', description: 'Non consumable product', priceUsd: '2.99' },
      { productId: 'prod_b', inAppPurchaseType: 'CONSUMABLE', referenceName: 'Prod B', displayName: 'Prod B', description: 'Consumable product', priceUsd: '9.99' },
    ],
  };
  assert.deepEqual(validateProducts(spec), []);
});

test('validateProducts rejects invalid per-product inAppPurchaseType', () => {
  const spec = {
    type: 'NON_CONSUMABLE',
    products: [{ productId: 'prod_a', inAppPurchaseType: 'SUBSCRIPTION', referenceName: 'Prod A', displayName: 'Prod A', description: 'A product', priceUsd: '1.99' }],
  };
  const problems = validateProducts(spec);
  assert.ok(problems.some((m: string) => m.includes('inAppPurchaseType')), `expected inAppPurchaseType error, got: ${problems}`);
});

test('Neville products file passes App Store Connect field limits', () => {
  const nevilleSpec = JSON.parse(readFileSync('store/ios/neville-iap-products.json', 'utf8'));
  assert.deepEqual(validateProducts(nevilleSpec), []);
  assert.equal(nevilleSpec.products.length, 2);
  const firstRec = nevilleSpec.products.find((p: any) => p.productId === 'first_recording');
  const pack5 = nevilleSpec.products.find((p: any) => p.productId === 'pack5');
  assert.ok(firstRec, 'first_recording product missing');
  assert.ok(pack5, 'pack5 product missing');
  assert.equal(firstRec.priceUsd, '2.99');
  assert.equal(pack5.priceUsd, '9.99');
  assert.equal(pack5.inAppPurchaseType, 'CONSUMABLE');
  assert.equal(nevilleSpec.expectedBundleId, 'pckg.neville');
});

test('Neville workflow uses correct confirm token and defaults to dry run', () => {
  const wf = readFileSync('.github/workflows/neville-iap-create.yml', 'utf8');
  assert.match(wf, /workflow_dispatch:/);
  assert.doesNotMatch(wf, /\n  (push|pull_request|schedule):/);
  assert.match(wf, /default: false/);
  assert.match(wf, /inputs\.apply && inputs\.confirm != 'CREATE-2-NEVILLE-IAPS'/);
  assert.match(wf, /--products store\/ios\/neville-iap-products\.json/);
});

test('price point lookup matches the customer price exactly', () => {
  const pts = [{ id: 'a', attributes: { customerPrice: '0.99' } }, { id: 'b', attributes: { customerPrice: '1.99' } }, { id: 'c', attributes: { customerPrice: '4.99' } }];
  assert.equal(findPricePoint(pts, '1.99').id, 'b');
  assert.equal(findPricePoint(pts, '4.99').id, 'c');
  assert.equal(findPricePoint(pts, '2.49'), null);
});

test('the workflow defaults to a dry run and needs a typed confirmation to write', () => {
  const wf = readFileSync('.github/workflows/apple-iap-create.yml', 'utf8');
  assert.match(wf, /workflow_dispatch:/);
  assert.doesNotMatch(wf, /\n  (push|pull_request|schedule):/);
  assert.match(wf, /default: false/);
  assert.match(wf, /inputs\.apply && inputs\.confirm != 'CREATE-16-IAPS'/);
});
