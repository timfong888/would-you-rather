import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
// @ts-ignore: plain .mjs script
import { pngSize, shotProblems, plan, WIDTH, HEIGHT } from '../../scripts/asc-iap-review-screenshot.mjs';
// @ts-ignore: plain .mjs script
import { shotPlan, FORBIDDEN, YOUNG_PRODUCTS } from '../../scripts/render-iap-review-screenshots.mjs';

const spec = JSON.parse(readFileSync('store/ios/iap-products.json', 'utf8'));

test('every IAP has a committed 1290x2796 PNG review screenshot; only tranche-2 placeholders are marked device-shot', () => {
  for (const p of spec.products) {
    const f = `store/ios/iap-review/${p.productId}.png`;
    assert.ok(existsSync(f), `${f} missing`);
    assert.deepEqual(shotProblems(p.productId, readFileSync(f)), [], f);
    assert.deepEqual(pngSize(readFileSync(f)), { width: WIDTH, height: HEIGHT });
  }
  const marked = spec.products.filter((p: any) => p.reviewShot === 'device').map((p: any) => p.productId);
  // The 16 tranche-2 PNGs are placeholder copies of tranche-1; they are marked device-shot to
  // prevent premature upload. After Tim runs --t2-sellable and commits the real captures, these
  // markers should be removed.
  assert.equal(marked.length, 16, '16 tranche-2 placeholder PNGs are marked device-shot to prevent premature upload');
  assert.ok(marked.every((id: string) => id.endsWith('_2')), 'only tranche-2 products are marked device-shot');
});

test('shotProblems rejects missing, non-PNG and wrong-size files', () => {
  assert.match(shotProblems('x', null)[0], /no screenshot/);
  assert.match(shotProblems('x', Buffer.from('not a png at all, definitely not'))[0], /not a PNG/);
  const png = readFileSync('store/ios/iap-review/wyr_premium_all.png');
  const small = Buffer.from(png);
  small.writeUInt32BE(640, 16);
  assert.match(shotProblems('x', small)[0], /640x2796/);
});

test('plan uploads where missing, skips existing, replaces only when asked', () => {
  const products = [{ productId: 'a' }, { productId: 'b' }, { productId: 'c' }];
  const iaps = new Map([['a', { id: '1', state: 'MISSING_METADATA' }], ['b', { id: '2', state: 'READY_TO_SUBMIT' }]]);
  const existing = new Map([['1', undefined], ['2', 'shot2']]);
  assert.deepEqual(plan(products, iaps, existing).map((s: any) => s.action), ['upload', 'skip', 'missing-iap']);
  assert.deepEqual(plan(products, iaps, existing, { replace: true }).map((s: any) => s.action), ['upload', 'replace', 'missing-iap']);
});

test('each renderable shot sells its own product at its approved price, never a free unlock; young and tranche-2 products not renderable by default', () => {
  const shots = shotPlan(spec.products);
  assert.equal(shots.length, 33, '17 tranche-1 + 16 tranche-2');
  const deviceShots = shots.filter((s: any) => s.reviewShot === 'device');
  const youngShots = shots.filter((s: any) => !s.isTranche2 && YOUNG_PRODUCTS.test(s.productId));
  const t2Shots = shots.filter((s: any) => s.isTranche2);
  for (const s of shots) {
    assert.ok(s.mustShow.includes(`$${s.priceUsd}`), `${s.productId} mustShow must include price`);
    // Default: grown-up tranche-1 shots renderable; young and tranche-2 not renderable.
    const expectedRenderable = !YOUNG_PRODUCTS.test(s.productId) && !s.isTranche2;
    assert.equal(s.renderable, expectedRenderable, s.productId);
    if (s.renderable && s.productId !== 'wyr_premium_all') {
      assert.equal(s.route, `/unlock/${s.productId.replace('wyr_unlock_', '').replace(/_/g, '-')}`);
    }
    // Tranche-2 shots route to the base-category paywall, not the fictional /unlock/<slug>-2.
    if (s.isTranche2) {
      const baseSlug = s.productId.replace('wyr_unlock_', '').replace(/_2$/, '').replace(/_/g, '-');
      assert.equal(s.route, `/unlock/${baseSlug}`, `${s.productId} t2 route`);
    }
  }
  // The 16 tranche-2 products carry reviewShot: "device" as a placeholder guard until Tim
  // runs --t2-sellable and commits real captures; then the markers are removed.
  assert.equal(deviceShots.length, 16, '16 tranche-2 placeholder shots are marked device-shot to prevent premature upload');
  assert.ok(deviceShots.every((s: any) => s.isTranche2), 'only tranche-2 shots are marked device-shot');
  assert.equal(youngShots.length, 9, '9 young products');
  assert.equal(t2Shots.length, 16, '16 tranche-2 shots');
  assert.equal(shots.filter((x: any) => x.renderable).length, 8, 'without flags only the 8 grown-up tranche-1 shots render');
  assert.equal(shotPlan(spec.products, { youngSellable: true }).filter((x: any) => x.renderable).length, 17, 'with --young-sellable all 17 tranche-1 shots render');
  assert.equal(shotPlan(spec.products, { t2Sellable: true }).filter((x: any) => x.renderable).length, 24, 'with --t2-sellable 8 tranche-1 + 16 tranche-2 shots render');
  // Combined: buildTranche2Sellable now applies SELLABLE_YOUNG_TRANCHES so the t2 build handles
  // all 33 shots (17 tranche-1 including young, plus 16 tranche-2).
  assert.equal(shotPlan(spec.products, { youngSellable: true, t2Sellable: true }).filter((x: any) => x.renderable).length, 33, 'with --young-sellable --t2-sellable all 33 shots render via the t2 combined build');
  assert.deepEqual(FORBIDDEN, ['FREE FOR NOW', 'TEST MODE']);
});

test('the upload workflow is manual, dry run by default, and needs a typed confirmation', () => {
  const wf = readFileSync('.github/workflows/apple-iap-review-screenshot.yml', 'utf8');
  assert.match(wf, /on:\s*\n\s*workflow_dispatch:/);
  assert.match(wf, /default: false/);
  assert.match(wf, /inputs\.confirm != 'UPLOAD-IAP-SCREENSHOTS'/);
  const src = readFileSync('scripts/asc-iap-review-screenshot.mjs', 'utf8');
  assert.doesNotMatch(src, /appStoreVersionSubmissions|reviewSubmissions|inAppPurchaseSubmissions/);
});

test('the upload script fails for a product without a shot unless it is marked for a device shot (P3 on #254)', () => {
  const src = readFileSync('scripts/asc-iap-review-screenshot.mjs', 'utf8');
  assert.match(src, /spec\.products\.filter\(\(p\) => p\.reviewShot !== 'device'\)/);
  assert.match(src, /shot\.flatMap\(\(p\) => shotProblems\(p\.productId, files\.get\(p\.productId\)\)\)/);
  // An unmarked product with a missing file is a problem, a marked one is not part of the check.
  assert.match(shotProblems('wyr_unlock_high_life', null)[0], /no screenshot/);
});
