import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildCatalog } from '../../lib/catalog';
// @ts-ignore: plain .mjs script
import { validateProducts, findPricePoint, checkAppId, checkConfirmToken } from '../../scripts/asc-iap-create.mjs';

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
});

test('Neville products file passes App Store Connect field limits', () => {
  const nevSpec = JSON.parse(readFileSync('store/ios/neville-iap-products.json', 'utf8'));
  assert.deepEqual(validateProducts(nevSpec), [], 'neville-iap-products.json must have no validation errors');
  assert.equal(nevSpec.products.length, 2, 'Neville catalog should have exactly 2 products');
});

test('price point lookup matches the customer price exactly', () => {
  const pts = [{ id: 'a', attributes: { customerPrice: '0.99' } }, { id: 'b', attributes: { customerPrice: '1.99' } }, { id: 'c', attributes: { customerPrice: '4.99' } }];
  assert.equal(findPricePoint(pts, '1.99').id, 'b');
  assert.equal(findPricePoint(pts, '4.99').id, 'c');
  assert.equal(findPricePoint(pts, '2.49'), null);
});

test('the workflow defaults to a dry run and passes CONFIRM to the script', () => {
  const wf = readFileSync('.github/workflows/apple-iap-create.yml', 'utf8');
  assert.match(wf, /workflow_dispatch:/);
  assert.doesNotMatch(wf, /\n  (push|pull_request|schedule):/);
  assert.match(wf, /default: false/);
  // Confirmation is validated by the script against spec.confirmToken; CONFIRM must be wired.
  assert.match(wf, /CONFIRM:.*inputs\.confirm/);
});

test('checkConfirmToken: correct token allows, wrong token blocks, empty blocks, absent confirmToken blocks', () => {
  const spec = { confirmToken: 'CREATE-2-IAPS' };
  assert.equal(checkConfirmToken(spec, 'CREATE-2-IAPS'), null, 'correct token should return null');
  assert.match(
    checkConfirmToken(spec, 'WRONG') ?? '',
    /apply=true needs CONFIRM=CREATE-2-IAPS/,
    'wrong token should return error'
  );
  assert.match(
    checkConfirmToken(spec, '') ?? '',
    /apply=true needs CONFIRM=CREATE-2-IAPS/,
    'empty given should return error'
  );
  assert.match(
    checkConfirmToken({}, 'CREATE-2-IAPS') ?? '',
    /no confirmToken/,
    'absent confirmToken should return error'
  );
});

test('checkAppId: mismatch blocks wrong app, match allows, absent rejects', () => {
  const nevSpec = JSON.parse(readFileSync('store/ios/neville-iap-products.json', 'utf8'));
  // Mismatch: Neville products file used with WYR app id
  assert.match(
    checkAppId(nevSpec, '6836653723') ?? '',
    /products file is for app 6740147041, not 6836653723/,
    'mismatch should return an error string'
  );
  // Match: correct app id for Neville
  assert.equal(checkAppId(nevSpec, '6740147041'), null, 'correct app id should return null');
  // Match: correct app id for WYR (appId now required in both catalogs)
  const wyrSpec = JSON.parse(readFileSync('store/ios/iap-products.json', 'utf8'));
  assert.equal(checkAppId(wyrSpec, '6836653723'), null, 'WYR catalog with correct app id should return null');
  // Mismatch: WYR catalog used with Neville app id
  assert.match(
    checkAppId(wyrSpec, '6740147041') ?? '',
    /products file is for app 6836653723, not 6740147041/,
    'WYR catalog with Neville app id should return an error string'
  );
  // Absent appId in catalog is now an error
  assert.match(
    checkAppId({ ...wyrSpec, appId: undefined }, '6836653723') ?? '',
    /no appId/,
    'absent appId should return an error string'
  );
});
