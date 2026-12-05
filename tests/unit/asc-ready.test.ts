import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
// @ts-ignore ESM import
import { runReadyCheck, getAllPages, AGE_RATING_FIELDS } from '../../scripts/asc-ready.mjs';

const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();

// --- Fake API builder ---

type FakeOpts = {
  buildId?: string | null;
  buildVersion?: string;
  iconPresent?: boolean;
  screenshotCount?: number;
  screenshotState?: string;
  listingComplete?: boolean;
  reviewContactComplete?: boolean;
  iapCount?: number;
  iapScreenshotState?: string;
  versionStates?: string[];
};

const EDITABLE = [
  'PREPARE_FOR_SUBMISSION', 'WAITING_FOR_REVIEW', 'DEVELOPER_REJECTED',
  'REJECTED', 'METADATA_REJECTED', 'DEVELOPER_REMOVED_FROM_SALE',
];

function fakeApi(opts: FakeOpts = {}) {
  const {
    buildId = 'bld24',
    buildVersion = '24',
    iconPresent = true,
    screenshotCount = 6,
    screenshotState = 'COMPLETE',
    listingComplete = true,
    reviewContactComplete = true,
    iapCount = 1,
    iapScreenshotState = 'COMPLETE',
    versionStates = ['PREPARE_FOR_SUBMISSION'],
  } = opts;

  const editableIdx = versionStates.findIndex((s) => EDITABLE.includes(s));

  const calls: string[] = [];
  return {
    calls,
    api: async (method: string, path: string) => {
      calls.push(`${method} ${path.split('?')[0]}`);

      if (/\/appStoreVersions\?/.test(path) || /\/appStoreVersions$/.test(path)) {
        const data = versionStates.map((state, i) => ({
          id: `ver${i + 1}`,
          attributes: { versionString: '1.0', appStoreState: state, copyright: listingComplete ? '© 2025' : '', releaseType: 'MANUAL' },
          relationships: (i === editableIdx && buildId) ? { build: { data: { id: buildId } } } : { build: { data: null } },
        }));
        const inc = buildId && editableIdx >= 0 ? [{
          id: buildId, type: 'builds',
          attributes: { version: buildVersion, iconAssetToken: iconPresent ? { width: 1024, height: 1024 } : null, processingState: 'VALID' },
        }] : [];
        return { data, included: inc };
      }

      if (/\/appScreenshotSets\?/.test(path)) {
        return { data: screenshotCount > 0 ? [{ id: 'set1' }] : [] };
      }

      if (/\/appScreenshotSets\/set1\/appScreenshots/.test(path)) {
        return {
          data: Array.from({ length: screenshotCount }, (_, i) => ({
            id: `s${i}`,
            attributes: { assetDeliveryState: { state: screenshotState } },
          })),
        };
      }

      if (/\/appInfos\/.*\/ageRatingDeclaration/.test(path)) {
        const attrs: Record<string, string> = {};
        for (const f of (AGE_RATING_FIELDS as string[])) attrs[f] = 'NONE';
        return { data: { attributes: attrs } };
      }

      if (path.includes('?fields[apps]=contentRightsDeclaration')) {
        return { data: { attributes: { contentRightsDeclaration: 'DOES_NOT_USE_THIRD_PARTY_CONTENT' } } };
      }

      if (/\/appInfos\?/.test(path) || /\/appInfos$/.test(path)) {
        return { data: [{ id: 'ai1', attributes: { appStoreState: 'PREPARE_FOR_SUBMISSION' } }] };
      }

      if (/\/appInfoLocalizations/.test(path)) {
        return {
          data: listingComplete ? [{
            id: 'ail1',
            attributes: { name: 'Would You Rather', subtitle: 'Fun choices', privacyPolicyUrl: 'https://example.com/privacy' },
          }] : [{ id: 'ail1', attributes: { name: '', subtitle: '', privacyPolicyUrl: '' } }],
        };
      }

      if (/\/appStoreVersionLocalizations/.test(path)) {
        return {
          data: listingComplete ? [{
            id: 'vl1',
            attributes: {
              description: 'desc', keywords: 'fun,game', promotionalText: 'promo',
              supportUrl: 'https://example.com/support', marketingUrl: 'https://example.com',
            },
          }] : [{ id: 'vl1', attributes: { description: '', keywords: '', supportUrl: '', marketingUrl: '' } }],
        };
      }

      if (/\/appStoreReviewDetail/.test(path)) {
        return {
          data: reviewContactComplete ? {
            id: 'rv1',
            attributes: { contactFirstName: 'Tim', contactLastName: 'Fong', contactPhone: '+1555', contactEmail: 'tim@example.com' },
          } : { id: 'rv1', attributes: { contactFirstName: '', contactLastName: '', contactPhone: '', contactEmail: '' } },
        };
      }

      if (/\/inAppPurchasesV2/.test(path)) {
        return {
          data: Array.from({ length: iapCount }, (_, i) => ({
            id: `iap${i}`, attributes: { productId: `com.example.iap${i}`, state: 'APPROVED' },
          })),
        };
      }

      if (/\/appStoreReviewScreenshot/.test(path)) {
        return {
          data: { id: 'shot1', attributes: { assetDeliveryState: { state: iapScreenshotState } } },
        };
      }

      return { data: [] };
    },
  };
}

// --- All-OK scenario ---

test('runReadyCheck: all items OK returns missingCount=0', async () => {
  const { api } = fakeApi();
  const { items, missingCount } = await runReadyCheck(api, '6836653723');
  assert.equal(missingCount, 0, `expected 0 missing; got ${missingCount}. Items: ${JSON.stringify(items)}`);
  assert.ok(items.every((i: any) => i.ok), `all items should be ok: ${JSON.stringify(items)}`);
});

// --- Build check ---

test('runReadyCheck: missing build → Build item not ok', async () => {
  const { api } = fakeApi({ buildId: null });
  const { items } = await runReadyCheck(api, '123');
  const buildItem = items.find((i: any) => i.label === 'Build')!;
  assert.ok(!buildItem.ok, 'Build must be not ok when no build selected');
  assert.ok(buildItem.detail.includes('no build'), `detail: ${buildItem.detail}`);
});

test('runReadyCheck: build selected → Build item ok', async () => {
  const { api } = fakeApi({ buildId: 'bld24', buildVersion: '24' });
  const { items } = await runReadyCheck(api, '123');
  const buildItem = items.find((i: any) => i.label === 'Build')!;
  assert.ok(buildItem.ok, `Build should be ok; detail: ${buildItem.detail}`);
  assert.ok(buildItem.detail.includes('24'), `detail must mention build version: ${buildItem.detail}`);
});

test('runReadyCheck: build selected without icon → Build not ok', async () => {
  const { api } = fakeApi({ iconPresent: false });
  const { items } = await runReadyCheck(api, '123');
  const buildItem = items.find((i: any) => i.label === 'Build')!;
  assert.ok(!buildItem.ok, `Build must not be ok when icon is missing; detail: ${buildItem.detail}`);
  assert.ok(buildItem.detail.toLowerCase().includes('icon'), `detail must mention icon: ${buildItem.detail}`);
});

test('runReadyCheck: picks editable version when non-editable is first', async () => {
  const { api } = fakeApi({ versionStates: ['READY_FOR_SALE', 'PREPARE_FOR_SUBMISSION'] });
  const { version } = await runReadyCheck(api, '123');
  assert.equal(version.appStoreState, 'PREPARE_FOR_SUBMISSION',
    'must inspect the editable version, not the first version');
});

// --- Screenshots check ---

test('runReadyCheck: 0 screenshots → Screenshots not ok', async () => {
  const { api } = fakeApi({ screenshotCount: 0 });
  const { items } = await runReadyCheck(api, '123');
  const ssItem = items.find((i: any) => i.label === 'Screenshots')!;
  assert.ok(!ssItem.ok, `Screenshots must not be ok with 0 shots`);
});

test('runReadyCheck: 6 COMPLETE screenshots → Screenshots ok', async () => {
  const { api } = fakeApi({ screenshotCount: 6, screenshotState: 'COMPLETE' });
  const { items } = await runReadyCheck(api, '123');
  const ssItem = items.find((i: any) => i.label === 'Screenshots')!;
  assert.ok(ssItem.ok, `Screenshots should be ok with 6 COMPLETE; detail: ${ssItem.detail}`);
});

test('runReadyCheck: 6 UPLOADING screenshots → Screenshots not ok', async () => {
  const { api } = fakeApi({ screenshotCount: 6, screenshotState: 'UPLOADING' });
  const { items } = await runReadyCheck(api, '123');
  const ssItem = items.find((i: any) => i.label === 'Screenshots')!;
  assert.ok(!ssItem.ok, `6 UPLOADING shots must not count as ready`);
});

// --- Listing text check ---

test('runReadyCheck: missing listing fields → Listing text not ok', async () => {
  const { api } = fakeApi({ listingComplete: false });
  const { items } = await runReadyCheck(api, '123');
  const lItem = items.find((i: any) => i.label === 'Listing text')!;
  assert.ok(!lItem.ok, `Listing text must not be ok with missing fields`);
  assert.ok(lItem.detail.includes('missing'), `detail must list missing fields: ${lItem.detail}`);
});

// --- Review contact check ---

test('runReadyCheck: missing review contact → Review contact not ok', async () => {
  const { api } = fakeApi({ reviewContactComplete: false });
  const { items } = await runReadyCheck(api, '123');
  const rv = items.find((i: any) => i.label === 'Review contact')!;
  assert.ok(!rv.ok, `Review contact must not be ok when contact fields empty`);
  assert.ok(rv.detail.includes('missing'), `detail: ${rv.detail}`);
});

// --- IAP screenshots check ---

test('runReadyCheck: IAP missing review screenshot → IAP review screenshots not ok', async () => {
  const { api } = fakeApi({ iapCount: 2, iapScreenshotState: 'AWAITING_UPLOAD' });
  const { items } = await runReadyCheck(api, '123');
  const iapItem = items.find((i: any) => i.label === 'IAP review screenshots')!;
  assert.ok(!iapItem.ok, `IAP review screenshots must not be ok when shots not COMPLETE`);
  assert.ok(iapItem.detail.includes('missing'), `detail: ${iapItem.detail}`);
});

test('runReadyCheck: IAP pagination — follows links.next and checks all IAPs', async () => {
  // Page 1 returns 2 IAPs with COMPLETE screenshots + a links.next.
  // Page 2 returns 1 IAP with a missing screenshot.
  // The fix must follow pagination and report IAP review screenshots as not ok.
  let iapPage = 0;
  const { api: base } = fakeApi({ iapCount: 0 });
  const api = async (method: string, path: string) => {
    if (/inAppPurchasesV2/.test(path)) {
      iapPage++;
      if (iapPage === 1) {
        return {
          data: [
            { id: 'iap0', attributes: { productId: 'com.p0', state: 'APPROVED' } },
            { id: 'iap1', attributes: { productId: 'com.p1', state: 'APPROVED' } },
          ],
          links: { next: 'https://api.appstoreconnect.apple.com/v1/apps/123/inAppPurchasesV2?cursor=next&limit=50' },
        };
      }
      return { data: [{ id: 'iap2', attributes: { productId: 'com.p2', state: 'APPROVED' } }] };
    }
    if (/\/appStoreReviewScreenshot/.test(path)) {
      if (path.includes('/iap2/')) return { data: null }; // missing on page 2
      return { data: { id: 'shot1', attributes: { assetDeliveryState: { state: 'COMPLETE' } } } };
    }
    return base(method, path);
  };
  const { items } = await runReadyCheck(api, '123');
  const iapItem = items.find((i: any) => i.label === 'IAP review screenshots')!;
  assert.ok(!iapItem.ok, `Must detect missing screenshot on page 2 after pagination; detail: ${iapItem.detail}`);
});

test('runReadyCheck: picks editable appInfo for listing text check', async () => {
  // First appInfo is READY_FOR_SALE with complete localizations.
  // Second appInfo is editable with no localizations yet.
  // After fix: code uses the editable appInfo → listing check is not ok (not false-OK).
  const { api: base } = fakeApi({ listingComplete: true });
  const api = async (method: string, path: string) => {
    if (/\/appInfos\?/.test(path) || /\/appInfos$/.test(path)) {
      return {
        data: [
          { id: 'ai-live', attributes: { appStoreState: 'READY_FOR_SALE' } },
          { id: 'ai-edit', attributes: { appStoreState: 'PREPARE_FOR_SUBMISSION' } },
        ],
      };
    }
    if (/\/appInfoLocalizations/.test(path)) {
      if (path.includes('/ai-live/')) {
        return { data: [{ id: 'ail1', attributes: { name: 'App', subtitle: 'sub', privacyPolicyUrl: 'https://p.com' } }] };
      }
      return { data: [] }; // editable appInfo has no localizations
    }
    return base(method, path);
  };
  const { items } = await runReadyCheck(api, '123');
  const lItem = items.find((i: any) => i.label === 'Listing text')!;
  assert.ok(!lItem.ok, `Must use editable appInfo whose listing is incomplete; detail: ${lItem.detail}`);
});

test('runReadyCheck: screenshots fetched via appStoreVersionLocalizations, not appStoreVersions directly', async () => {
  const capturedPaths: string[] = [];
  const { api: base } = fakeApi({ screenshotCount: 6 });
  const api = async (method: string, path: string) => {
    capturedPaths.push(path.split('?')[0]);
    return base(method, path);
  };
  await runReadyCheck(api, '123');
  // Must call the localization endpoint
  assert.ok(
    capturedPaths.some((p) => /\/appStoreVersionLocalizations$/.test(p)),
    `must GET appStoreVersionLocalizations; paths: ${capturedPaths.join(', ')}`,
  );
  // Must NOT call the wrong path that returns 404
  assert.ok(
    !capturedPaths.some((p) => /\/appStoreVersions\/[^/]+\/appScreenshotSets$/.test(p)),
    `must NOT call appStoreVersions/{id}/appScreenshotSets directly (returns 404 PATH_ERROR); got: ${capturedPaths.join(', ')}`,
  );
});

test('runReadyCheck: screenshot localization GET filters by en-US locale, not arbitrary first entry', async () => {
  const capturedFull: string[] = [];
  const { api: base } = fakeApi({ screenshotCount: 6 });
  const api = async (method: string, path: string) => {
    capturedFull.push(path);
    return base(method, path);
  };
  await runReadyCheck(api, '123');
  const locPath = capturedFull.find((p) => /\/appStoreVersionLocalizations/.test(p) && !/\/appInfos/.test(p) && !/filter\[locale\]=en-US.*description/.test(p) && !/description/.test(p));
  assert.ok(
    locPath !== undefined && /filter\[locale\]=en-US/.test(locPath),
    `screenshot localization GET must include filter[locale]=en-US to avoid picking wrong locale; got: ${locPath ?? 'no matching path'}`,
  );
});

test('runReadyCheck: version query includes build in fields[appStoreVersions] so relationships.build is populated', async () => {
  const capturedFull: string[] = [];
  const { api: base } = fakeApi();
  const api = async (method: string, path: string) => {
    capturedFull.push(path);
    return base(method, path);
  };
  await runReadyCheck(api, '123');
  const verPath = capturedFull.find((p) => /\/appStoreVersions\?/.test(p));
  assert.ok(
    verPath !== undefined && /fields\[appStoreVersions\]=[^&]*\bbuild\b/.test(verPath),
    `fields[appStoreVersions] must include 'build' so relationships.build is returned; got: ${verPath ?? 'no version path'}`,
  );
});

test('runReadyCheck: IAP screenshot 404 is treated as missing, not an error', async () => {
  const { api: base } = fakeApi({ iapCount: 1 });
  const api = async (method: string, path: string) => {
    if (/\/appStoreReviewScreenshot/.test(path)) {
      throw new Error(`GET ${path.split('?')[0]} → HTTP 404: not found`);
    }
    return base(method, path);
  };
  const { items } = await runReadyCheck(api, '123');
  const iapItem = items.find((i: any) => i.label === 'IAP review screenshots')!;
  assert.ok(!iapItem.ok, `IAP with 404 screenshot must be reported as missing; detail: ${iapItem.detail}`);
  assert.ok(iapItem.detail.includes('missing'), `detail must say 'missing'; got: ${iapItem.detail}`);
});

test('runReadyCheck: idempotent — calling twice gives same result', async () => {
  const { api } = fakeApi();
  const r1 = await runReadyCheck(api, '6836653723');
  const r2 = await runReadyCheck(api, '6836653723');
  assert.equal(r1.missingCount, r2.missingCount);
  assert.deepEqual(r1.items.map((i: any) => ({ label: i.label, ok: i.ok })),
    r2.items.map((i: any) => ({ label: i.label, ok: i.ok })));
});

// --- Read-only: no writes ---

test('runReadyCheck: makes only GET calls', async () => {
  const { api, calls } = fakeApi();
  await runReadyCheck(api, '6836653723');
  const nonGet = calls.filter((c) => !c.startsWith('GET '));
  assert.equal(nonGet.length, 0, `non-GET calls: ${nonGet.join(', ')}`);
});

// --- CLI validation ---

function runCli(args: string[], extraEnv: Record<string, string> = {}) {
  return spawnSync(process.execPath, ['scripts/asc-ready.mjs', ...args], {
    env: {
      PATH: process.env.PATH ?? '',
      ASC_KEY_ID: 'K',
      ASC_ISSUER_ID: 'I',
      ASC_PRIVATE_KEY: pem,
      ...extraEnv,
    } as unknown as NodeJS.ProcessEnv,
    encoding: 'utf8',
  });
}

test('CLI: exits non-zero with no args', () => {
  const r = runCli([]);
  assert.notEqual(r.status, 0);
  assert.ok(r.stderr.includes('--app'), `stderr: ${r.stderr}`);
});

test('CLI: exits non-zero when --app is non-numeric', () => {
  const r = runCli(['--app', 'not-a-number']);
  assert.notEqual(r.status, 0);
});

// --- Security ---

test('script: does not reference legacy pricing paths', () => {
  const src = readFileSync('scripts/asc-ready.mjs', 'utf8');
  assert.ok(!src.includes('pricing') && !src.includes('/v1/appPriceTiers'), 'must not touch pricing');
});

// --- Workflow sanity ---

test('apple-ready.yml: manual only, apple-ops env, actor guard, read-only', () => {
  const wf = readFileSync('.github/workflows/apple-ready.yml', 'utf8');
  assert.ok(wf.includes('environment: apple-ops'), 'must use apple-ops environment');
  assert.ok(wf.includes("github.actor == 'timfong888'"), 'must have actor guard');
  assert.ok(wf.includes('secrets.ASC_PRIVATE_KEY'), 'must reference ASC_PRIVATE_KEY');
  assert.ok(!wf.includes('reviewSubmissions'), 'must not reference reviewSubmissions');
  assert.ok(!wf.includes('push:') && !wf.includes('pull_request:') && !wf.includes('schedule:'), 'must be manual only');
});
