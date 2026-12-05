/**
 * Unit tests for asc-ready.mjs — mocked ASC API, no network calls.
 * Run with: node --test scripts/asc-ready.test.mjs
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runReadyCheck, getAllPages, AGE_RATING_FIELDS } from './asc-ready.mjs';

// ── Mock helpers ──────────────────────────────────────────────────────────────

/**
 * Build a mock ascApi from an ordered list of [predicate, response] pairs.
 * predicate: (path: string) => boolean
 * response: object | (() => object|throws)
 * Falls through to the next handler if predicate is false.
 * Returns { data: null } for any unmatched path.
 */
function makeMockApi(handlers) {
  return async function mockAscApi(_method, path) {
    for (const [pred, response] of handlers) {
      if (pred(path)) {
        if (typeof response === 'function') return response(path);
        return response;
      }
    }
    return { data: null, links: {} };
  };
}

/** Full set of "happy path" handlers. Override specific handlers by prepending. */
function baseHandlers() {
  const ageAttrs = Object.fromEntries(AGE_RATING_FIELDS.map((f) => [f, 'NONE']));

  return [
    // 1. App Store Versions (with build included)
    [(p) => p.includes('/appStoreVersions') && p.includes('filter[platform]=IOS'), {
      data: [{
        id: 'ver1', type: 'appStoreVersions',
        attributes: { versionString: '1.0', appStoreState: 'PREPARE_FOR_SUBMISSION', copyright: '2024', releaseType: 'MANUAL' },
        relationships: { build: { data: { id: 'build1', type: 'builds' } } },
      }],
      included: [{
        id: 'build1', type: 'builds',
        attributes: { version: '10', iconAssetToken: { templateUrl: 'x', width: 1024, height: 1024 }, processingState: 'VALID' },
      }],
    }],
    // 2a. Screenshot localization (locale field only)
    [(p) => p.includes('appStoreVersionLocalizations') && p.includes('fields[appStoreVersionLocalizations]=locale'),
      { data: [{ id: 'loc1', type: 'appStoreVersionLocalizations' }] }],
    // 2b. Screenshot sets
    [(p) => p.includes('appScreenshotSets') && p.includes('screenshotDisplayType'),
      { data: [{ id: 'set1', type: 'appScreenshotSets' }] }],
    // 2c. Screenshots
    [(p) => p.includes('appScreenshotSets/set1/appScreenshots'),
      { data: Array.from({ length: 6 }, (_, i) => ({ id: `s${i}`, attributes: { assetDeliveryState: { state: 'COMPLETE' } } })) }],
    // 3a. App infos
    [(p) => p.includes('/appInfos?limit=10'),
      { data: [{ id: 'ai1', attributes: { appStoreState: 'PREPARE_FOR_SUBMISSION' } }] }],
    // 3b. App info localizations
    [(p) => p.includes('/appInfoLocalizations'),
      { data: [{ id: 'ail1', attributes: { name: 'WYR', subtitle: 'Fun', privacyPolicyUrl: 'https://example.com/privacy' } }] }],
    // 3c. Version localizations for listing (description, keywords, etc.)
    [(p) => p.includes('appStoreVersionLocalizations') && p.includes('description,keywords'),
      { data: [{ id: 'vl1', attributes: { description: 'Desc', keywords: 'Key', promotionalText: 'PT', supportUrl: 'https://example.com/support', marketingUrl: 'https://example.com' } }] }],
    // 4. Review detail
    [(p) => p.includes('appStoreReviewDetail'),
      { data: { attributes: { contactFirstName: 'T', contactLastName: 'F', contactPhone: '555', contactEmail: 'e@e.com' } } }],
    // 5a. IAPs list
    [(p) => p.includes('/inAppPurchasesV2?limit=50'), { data: [], links: {} }],
    // 5b. IAP review screenshots (404 when no IAPs — never reached if data=[] above)
    [(p) => p.includes('/appStoreReviewScreenshot'), () => { throw new Error('GET /path → HTTP 404: not_found'); }],
    // 8. Age rating declaration
    [(p) => p.includes('ageRatingDeclaration'), { data: { attributes: ageAttrs } }],
    // 9. Content rights
    [(p) => p.includes('?fields[apps]=contentRightsDeclaration'),
      { data: { attributes: { contentRightsDeclaration: 'DOES_NOT_USE_THIRD_PARTY_CONTENT' } } }],
    // 13. IAP price schedule (never called when IAPs=[] — but here for completeness)
    [(p) => p.includes('/v2/inAppPurchases/') && p.includes('/iapPriceSchedule'),
      { data: { id: 'ips1', type: 'inAppPurchasePriceSchedules' } }],
    // 14. App price schedule
    [(p) => p.includes('/appPriceSchedule'),
      { data: { id: 'ps1', type: 'appPriceSchedules' } }],
    // 15. App availability
    [(p) => p.includes('/appAvailabilityV2'),
      { data: { attributes: { availableInNewTerritories: true } } }],
    // 16. Review submissions
    [(p) => p.includes('/reviewSubmissions'), { data: [], links: {} }],
  ];
}

function makeTestApi(overrides = []) {
  return makeMockApi([...overrides, ...baseHandlers()]);
}

// ── getAllPages ────────────────────────────────────────────────────────────────

test('getAllPages: returns all items across pages', async () => {
  let calls = 0;
  const ascApi = async (_m, path) => {
    calls++;
    const page = calls;
    return {
      data: [{ id: `item${page}` }],
      links: page < 3 ? { next: `https://api.appstoreconnect.apple.com/v1/fake?cursor=p${page + 1}` } : {},
    };
  };
  const result = await getAllPages(ascApi, '/v1/fake');
  assert.equal(result.length, 3);
  assert.equal(result[0].id, 'item1');
  assert.equal(result[2].id, 'item3');
});

test('getAllPages: stops at MAX_PAGES (20)', async () => {
  let calls = 0;
  const ascApi = async (_m, _path) => {
    calls++;
    return {
      data: [{ id: `item${calls}` }],
      links: { next: 'https://api.appstoreconnect.apple.com/v1/fake?cursor=next' },
    };
  };
  const result = await getAllPages(ascApi, '/v1/fake');
  assert.equal(result.length, 20);
});

// ── Happy path ────────────────────────────────────────────────────────────────

test('runReadyCheck: all checks pass on happy path', async () => {
  const ascApi = makeTestApi();
  const { items, missingCount } = await runReadyCheck(ascApi, '123');
  const miss = items.filter((i) => i.ok === false).map((i) => i.label);
  assert.equal(missingCount, 0, `Expected 0 misses; got: ${miss.join(', ')}`);
});

test('runReadyCheck: INFO items always present', async () => {
  const ascApi = makeTestApi();
  const { items } = await runReadyCheck(ascApi, '123');
  const infoLabels = items.filter((i) => i.ok === 'info').map((i) => i.label);
  assert.ok(infoLabels.some((l) => l.includes('App Privacy')), 'App Privacy not found');
  assert.ok(infoLabels.some((l) => l.includes('Paid Apps')), 'Paid Apps agreement not found');
  assert.ok(infoLabels.some((l) => l.includes('Banking')), 'Banking & tax not found');
});

// ── Build checks ──────────────────────────────────────────────────────────────

test('runReadyCheck: no build selected → Build [MISS]', async () => {
  const ascApi = makeTestApi([
    [(p) => p.includes('/appStoreVersions') && p.includes('filter[platform]=IOS'), {
      data: [{ id: 'ver1', attributes: { versionString: '1.0', appStoreState: 'PREPARE_FOR_SUBMISSION', copyright: '2024', releaseType: 'MANUAL' }, relationships: { build: { data: null } } }],
      included: [],
    }],
  ]);
  const { items } = await runReadyCheck(ascApi, '123');
  const buildItem = items.find((i) => i.label === 'Build');
  assert.equal(buildItem?.ok, false);
  assert.match(buildItem?.detail, /no build/);
});

test('runReadyCheck: build PROCESSING → processing state [MISS]', async () => {
  const ascApi = makeTestApi([
    [(p) => p.includes('/appStoreVersions') && p.includes('filter[platform]=IOS'), {
      data: [{ id: 'ver1', attributes: { versionString: '1.0', appStoreState: 'PREPARE_FOR_SUBMISSION', copyright: '2024', releaseType: 'MANUAL' }, relationships: { build: { data: { id: 'b1', type: 'builds' } } } }],
      included: [{ id: 'b1', type: 'builds', attributes: { version: '10', iconAssetToken: { templateUrl: 'x' }, processingState: 'PROCESSING' } }],
    }],
  ]);
  const { items } = await runReadyCheck(ascApi, '123');
  const procItem = items.find((i) => i.label === 'Build processing state');
  assert.equal(procItem?.ok, false);
  assert.match(procItem?.detail, /PROCESSING/);
});

// ── Release type ──────────────────────────────────────────────────────────────

test('runReadyCheck: releaseType MANUAL → [ OK ]', async () => {
  const ascApi = makeTestApi();
  const { items } = await runReadyCheck(ascApi, '123');
  const rt = items.find((i) => i.label === 'Release type');
  assert.equal(rt?.ok, true);
  assert.match(rt?.detail, /MANUAL/);
});

test('runReadyCheck: releaseType AFTER_APPROVAL → [MISS]', async () => {
  const ascApi = makeTestApi([
    [(p) => p.includes('/appStoreVersions') && p.includes('filter[platform]=IOS'), {
      data: [{ id: 'ver1', attributes: { versionString: '1.0', appStoreState: 'PREPARE_FOR_SUBMISSION', copyright: '2024', releaseType: 'AFTER_APPROVAL' }, relationships: { build: { data: { id: 'b1' } } } }],
      included: [{ id: 'b1', attributes: { version: '10', iconAssetToken: { templateUrl: 'x' }, processingState: 'VALID' } }],
    }],
  ]);
  const { items } = await runReadyCheck(ascApi, '123');
  const rt = items.find((i) => i.label === 'Release type');
  assert.equal(rt?.ok, false);
  assert.match(rt?.detail, /AFTER_APPROVAL/);
});

// ── Age rating ────────────────────────────────────────────────────────────────

test('runReadyCheck: age rating all answered → [ OK ]', async () => {
  const ascApi = makeTestApi();
  const { items } = await runReadyCheck(ascApi, '123');
  const ar = items.find((i) => i.label === 'Age rating declaration');
  assert.equal(ar?.ok, true);
  assert.match(ar?.detail, /fields answered/);
});

test('runReadyCheck: age rating missing fields → [MISS]', async () => {
  const ageAttrs = {}; // empty — all fields null
  const ascApi = makeTestApi([
    [(p) => p.includes('ageRatingDeclaration'), { data: { attributes: ageAttrs } }],
  ]);
  const { items } = await runReadyCheck(ascApi, '123');
  const ar = items.find((i) => i.label === 'Age rating declaration');
  assert.equal(ar?.ok, false);
  assert.match(ar?.detail, /unanswered/);
});

test('runReadyCheck: age rating newer fields (e.g. advertising) unanswered → [MISS]', async () => {
  // All legacy fields answered but new questionnaire fields missing
  const legacyAttrs = Object.fromEntries(AGE_RATING_FIELDS
    .filter((f) => !['advertising', 'ageAssurance', 'datingAndRelationships', 'gunsOrOtherWeapons',
      'healthOrWellnessTopics', 'lootBox', 'messagingAndChat', 'parentalControls', 'userGeneratedContent'].includes(f))
    .map((f) => [f, 'NONE']));
  const ascApi = makeTestApi([
    [(p) => p.includes('ageRatingDeclaration'), { data: { attributes: legacyAttrs } }],
  ]);
  const { items } = await runReadyCheck(ascApi, '123');
  const ar = items.find((i) => i.label === 'Age rating declaration');
  assert.equal(ar?.ok, false);
  assert.match(ar?.detail, /unanswered/);
});

// ── Content rights ────────────────────────────────────────────────────────────

test('runReadyCheck: contentRightsDeclaration set → [ OK ]', async () => {
  const ascApi = makeTestApi();
  const { items } = await runReadyCheck(ascApi, '123');
  const cr = items.find((i) => i.label === 'Content rights');
  assert.equal(cr?.ok, true);
  assert.match(cr?.detail, /DOES_NOT_USE/);
});

test('runReadyCheck: contentRightsDeclaration null → [MISS]', async () => {
  const ascApi = makeTestApi([
    [(p) => p.includes('?fields[apps]=contentRightsDeclaration'),
      { data: { attributes: { contentRightsDeclaration: null } } }],
  ]);
  const { items } = await runReadyCheck(ascApi, '123');
  const cr = items.find((i) => i.label === 'Content rights');
  assert.equal(cr?.ok, false);
  assert.match(cr?.detail, /not set/);
});

// ── Privacy & Support URLs ────────────────────────────────────────────────────

test('runReadyCheck: privacyPolicyUrl set → [ OK ]', async () => {
  const ascApi = makeTestApi();
  const { items } = await runReadyCheck(ascApi, '123');
  const pp = items.find((i) => i.label === 'Privacy policy URL');
  assert.equal(pp?.ok, true);
});

test('runReadyCheck: privacyPolicyUrl absent → [MISS]', async () => {
  const ascApi = makeTestApi([
    [(p) => p.includes('/appInfoLocalizations'),
      { data: [{ id: 'ail1', attributes: { name: 'WYR', subtitle: 'Fun', privacyPolicyUrl: null } }] }],
  ]);
  const { items } = await runReadyCheck(ascApi, '123');
  const pp = items.find((i) => i.label === 'Privacy policy URL');
  assert.equal(pp?.ok, false);
  assert.match(pp?.detail, /not set/);
});

test('runReadyCheck: supportUrl absent → Support URL [MISS]', async () => {
  const ascApi = makeTestApi([
    [(p) => p.includes('appStoreVersionLocalizations') && p.includes('description,keywords'),
      { data: [{ id: 'vl1', attributes: { description: 'D', keywords: 'K', promotionalText: 'PT', supportUrl: null, marketingUrl: 'https://x.com' } }] }],
  ]);
  const { items } = await runReadyCheck(ascApi, '123');
  const su = items.find((i) => i.label === 'Support URL');
  assert.equal(su?.ok, false);
});

// ── IAP catalog ───────────────────────────────────────────────────────────────

const MOCK_V1_PRODUCTS = [
  { productId: 'wyr_premium_all', priceUsd: '4.99' },
  { productId: 'wyr_unlock_high_life', priceUsd: '1.99' },
  { productId: 'wyr_unlock_moral_compass', priceUsd: '1.99' },
];
const MOCK_V2_PRODUCTS = [
  { productId: 'wyr_unlock_high_life_2', priceUsd: '1.99' },
  { productId: 'wyr_unlock_moral_compass_2', priceUsd: '1.99' },
];

test('runReadyCheck: IAP catalog — all v1 products exist → [ OK ]', async () => {
  const mockIaps = MOCK_V1_PRODUCTS.map((p, i) => ({
    id: `iap${i}`, attributes: { productId: p.productId, state: 'READY_TO_SUBMIT' },
  }));
  const mockV2Iaps = MOCK_V2_PRODUCTS.map((p, i) => ({
    id: `iap_v2_${i}`, attributes: { productId: p.productId, state: 'READY_TO_SUBMIT' },
  }));
  const allIaps = [...mockIaps, ...mockV2Iaps];

  const ascApi = makeTestApi([
    [(p) => p.includes('/inAppPurchasesV2?limit=50'), { data: allIaps, links: {} }],
    [(p) => p.includes('/appStoreReviewScreenshot'), () => { throw new Error('GET /path → HTTP 404: not_found'); }],
    [(p) => p.includes('/v2/inAppPurchases/') && p.includes('/iapPriceSchedule'), { data: { id: 'ps' } }],
  ]);

  const { items } = await runReadyCheck(ascApi, '123', {
    expectedProducts: [...MOCK_V1_PRODUCTS, ...MOCK_V2_PRODUCTS],
  });

  const catItem = items.find((i) => i.label === 'IAP catalog (v1.0 set)');
  assert.equal(catItem?.ok, true);
  assert.match(catItem?.detail, /all 3 v1\.0 IDs exist/);
});

test('runReadyCheck: IAP catalog — v1 product missing → [MISS]', async () => {
  // Only return 2 of the 3 expected v1 products
  const mockIaps = MOCK_V1_PRODUCTS.slice(0, 2).map((p, i) => ({
    id: `iap${i}`, attributes: { productId: p.productId, state: 'READY_TO_SUBMIT' },
  }));

  const ascApi = makeTestApi([
    [(p) => p.includes('/inAppPurchasesV2?limit=50'), { data: mockIaps, links: {} }],
    [(p) => p.includes('/appStoreReviewScreenshot'), () => { throw new Error('GET /path → HTTP 404: not_found'); }],
    [(p) => p.includes('/v2/inAppPurchases/') && p.includes('/iapPriceSchedule'), { data: { id: 'ps' } }],
  ]);

  const { items } = await runReadyCheck(ascApi, '123', {
    expectedProducts: [...MOCK_V1_PRODUCTS, ...MOCK_V2_PRODUCTS],
  });

  const catItem = items.find((i) => i.label === 'IAP catalog (v1.0 set)');
  assert.equal(catItem?.ok, false);
  assert.match(catItem?.detail, /absent/);
});

test('runReadyCheck: IAP catalog — _2 products reported as [INFO]', async () => {
  const mockIaps = [...MOCK_V1_PRODUCTS, ...MOCK_V2_PRODUCTS].map((p, i) => ({
    id: `iap${i}`, attributes: { productId: p.productId, state: 'READY_TO_SUBMIT' },
  }));

  const ascApi = makeTestApi([
    [(p) => p.includes('/inAppPurchasesV2?limit=50'), { data: mockIaps, links: {} }],
    [(p) => p.includes('/appStoreReviewScreenshot'), () => { throw new Error('GET /path → HTTP 404: not_found'); }],
    [(p) => p.includes('/v2/inAppPurchases/') && p.includes('/iapPriceSchedule'), { data: { id: 'ps' } }],
  ]);

  const { items } = await runReadyCheck(ascApi, '123', {
    expectedProducts: [...MOCK_V1_PRODUCTS, ...MOCK_V2_PRODUCTS],
  });

  const v2Item = items.find((i) => i.label === 'IAP catalog (v1.0.1 tranche-2, held)');
  assert.ok(v2Item, 'v1.0.1 tranche-2 info item not found');
  assert.equal(v2Item?.ok, 'info');
  assert.match(v2Item?.detail, /held for v1\.0\.1/);
});

// ── IAP price schedules ───────────────────────────────────────────────────────

test('runReadyCheck: IAP price 404 → [MISS]', async () => {
  const mockIaps = [{ id: 'iap1', attributes: { productId: 'wyr_unlock_high_life', state: 'READY_TO_SUBMIT' } }];

  const ascApi = makeTestApi([
    [(p) => p.includes('/inAppPurchasesV2?limit=50'), { data: mockIaps, links: {} }],
    [(p) => p.includes('/appStoreReviewScreenshot'), () => { throw new Error('GET /path → HTTP 404: not_found'); }],
    [(p) => p.includes('/v2/inAppPurchases/') && p.includes('/iapPriceSchedule'),
      () => { throw new Error('GET /v2/inAppPurchases/iap1/iapPriceSchedule → HTTP 404: not_found detail'); }],
  ]);

  const { items } = await runReadyCheck(ascApi, '123');
  const priceItem = items.find((i) => i.label === 'IAP price schedules');
  assert.equal(priceItem?.ok, false);
  assert.match(priceItem?.detail, /no price schedule/);
});

test('runReadyCheck: IAP price 403 → [MISS] (Paid Apps agreement blocking)', async () => {
  const mockIaps = [{ id: 'iap1', attributes: { productId: 'wyr_unlock_high_life', state: 'READY_TO_SUBMIT' } }];

  const ascApi = makeTestApi([
    [(p) => p.includes('/inAppPurchasesV2?limit=50'), { data: mockIaps, links: {} }],
    [(p) => p.includes('/appStoreReviewScreenshot'), () => { throw new Error('GET /path → HTTP 404: not_found'); }],
    [(p) => p.includes('/v2/inAppPurchases/') && p.includes('/iapPriceSchedule'),
      () => { throw new Error('GET /v2/inAppPurchases/iap1/iapPriceSchedule → HTTP 403: forbidden detail'); }],
  ]);

  const { items } = await runReadyCheck(ascApi, '123');
  const priceItem = items.find((i) => i.label === 'IAP price schedules');
  assert.equal(priceItem?.ok, false);
  assert.match(priceItem?.detail, /403-perm-error/);
});

// ── App price schedule ────────────────────────────────────────────────────────

test('runReadyCheck: app price schedule present → [ OK ]', async () => {
  const ascApi = makeTestApi();
  const { items } = await runReadyCheck(ascApi, '123');
  const ps = items.find((i) => i.label === 'App price schedule');
  assert.equal(ps?.ok, true);
});

test('runReadyCheck: app price schedule 404 → [MISS]', async () => {
  const ascApi = makeTestApi([
    [(p) => p.includes('/appPriceSchedule'),
      () => { throw new Error('GET /v1/apps/123/appPriceSchedule → HTTP 404: not_found detail'); }],
  ]);
  const { items } = await runReadyCheck(ascApi, '123');
  const ps = items.find((i) => i.label === 'App price schedule');
  assert.equal(ps?.ok, false);
});

test('runReadyCheck: app price schedule 403 → [MISS] (Paid Apps agreement blocking)', async () => {
  const ascApi = makeTestApi([
    [(p) => p.includes('/appPriceSchedule'),
      () => { throw new Error('GET /v1/apps/123/appPriceSchedule → HTTP 403: forbidden detail'); }],
  ]);
  const { items } = await runReadyCheck(ascApi, '123');
  const ps = items.find((i) => i.label === 'App price schedule');
  assert.equal(ps?.ok, false);
  assert.match(ps?.detail, /Paid Apps/);
});

// ── App availability ──────────────────────────────────────────────────────────

test('runReadyCheck: appAvailabilityV2 present → [ OK ]', async () => {
  const ascApi = makeTestApi();
  const { items } = await runReadyCheck(ascApi, '123');
  const av = items.find((i) => i.label === 'App availability (US)');
  assert.equal(av?.ok, true);
});

test('runReadyCheck: appAvailabilityV2 404 → [MISS] (no availability configured)', async () => {
  const ascApi = makeTestApi([
    [(p) => p.includes('/appAvailabilityV2'),
      () => { throw new Error('GET /v1/apps/123/appAvailabilityV2 → HTTP 404: not_found detail'); }],
  ]);
  const { items } = await runReadyCheck(ascApi, '123');
  const av = items.find((i) => i.label === 'App availability (US)');
  assert.equal(av?.ok, false);
  assert.match(av?.detail, /not found/);
});

// ── Review submission ─────────────────────────────────────────────────────────

test('runReadyCheck: no review submissions → [INFO]', async () => {
  const ascApi = makeTestApi();
  const { items } = await runReadyCheck(ascApi, '123');
  const rs = items.find((i) => i.label === 'Review submission');
  assert.equal(rs?.ok, 'info');
  assert.match(rs?.detail, /no open/);
});

test('runReadyCheck: active submission returns its state as [INFO]', async () => {
  const ascApi = makeTestApi([
    [(p) => p.includes('/reviewSubmissions'),
      { data: [{ id: 'rs1', attributes: { state: 'WAITING_FOR_REVIEW', platform: 'IOS' } }] }],
  ]);
  const { items } = await runReadyCheck(ascApi, '123');
  const rs = items.find((i) => i.label === 'Review submission');
  assert.equal(rs?.ok, 'info');
  assert.match(rs?.detail, /WAITING_FOR_REVIEW/);
});

// ── missingCount only counts false items ──────────────────────────────────────

test('runReadyCheck: missingCount excludes info items', async () => {
  const ascApi = makeTestApi([
    // force appAvailabilityV2 to 403 → [INFO], not [MISS]
    [(p) => p.includes('/appAvailabilityV2'),
      () => { throw new Error('GET /path → HTTP 403: forbidden'); }],
  ]);
  const { items, missingCount } = await runReadyCheck(ascApi, '123');
  const infoCount = items.filter((i) => i.ok === 'info').length;
  const falseCount = items.filter((i) => i.ok === false).length;
  assert.ok(infoCount > 0, 'expected at least one info item');
  assert.equal(missingCount, falseCount);
});
