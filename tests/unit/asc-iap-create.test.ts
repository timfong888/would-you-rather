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
  // type: 'SUBSCRIPTION' is invalid at both spec and effective-product level (7 problems total).
  const bad = { type: 'SUBSCRIPTION', products: [{ productId: 'a b', referenceName: '', displayName: 'x'.repeat(31), description: 'y'.repeat(46), priceUsd: '1.9' }] };
  assert.equal(validateProducts(bad).length, 7);
});

test('CONSUMABLE type is valid at both spec and product level', () => {
  const consumable = {
    locale: 'en-US', baseTerritory: 'USA', familySharable: false, reviewNote: 'r',
    products: [{ productId: 'pack5', type: 'CONSUMABLE', referenceName: 'Pack of 5', displayName: 'Pack of 5', description: '5 credits', priceUsd: '9.99' }],
  };
  assert.deepEqual(validateProducts(consumable), []);
  const mixed = {
    locale: 'en-US', baseTerritory: 'USA', familySharable: false, reviewNote: 'r',
    products: [
      { productId: 'first_recording', type: 'NON_CONSUMABLE', referenceName: 'First Recording', displayName: 'First Recording', description: 'Record your first prayer', priceUsd: '2.99' },
      { productId: 'pack5', type: 'CONSUMABLE', referenceName: 'Pack of 5', displayName: 'Pack of 5', description: '5 prayer recording credits', priceUsd: '9.99' },
    ],
  };
  assert.deepEqual(validateProducts(mixed), []);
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
