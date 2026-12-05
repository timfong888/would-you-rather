#!/usr/bin/env node
// Ready report: lists what is missing before App Store submission.
// Checks (read-only GETs): build, screenshots, listing text, review contact,
// IAP review screenshots, plus: release type, build processing state, age rating
// declaration, content rights, privacy/support URLs, IAP catalog (v1.0 set),
// IAP price schedules, app price schedule, app availability, review submission.
// NEVER writes, submits for review, or changes any state.
// Env: ASC_KEY_ID, ASC_ISSUER_ID, ASC_PRIVATE_KEY (.p8 contents). Never printed.
// Usage: node scripts/asc-ready.mjs --app <ascAppId>
import { createPrivateKey, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const DISPLAY_TYPE = 'APP_IPHONE_69';
const REQUIRED_SCREENSHOT_COUNT = 6;
const LOCALE = 'en-US';
const EDITABLE_STATES = [
  'PREPARE_FOR_SUBMISSION',
  'WAITING_FOR_REVIEW',
  'DEVELOPER_REJECTED',
  'REJECTED',
  'METADATA_REJECTED',
  'DEVELOPER_REMOVED_FROM_SALE',
];

const AGE_RATING_FIELDS = [
  'alcoholTobaccoOrDrugUseOrReferences',
  'contests',
  'gamblingAndContests',
  'gamblingSimulated',
  'horrorOrFearThemes',
  'matureOrSuggestiveThemes',
  'medicalOrTreatmentInformation',
  'profanityOrCrudeHumor',
  'sexualContentGraphicAndNudity',
  'sexualContentOrNudity',
  'unrestrictedWebAccess',
  'violenceCartoonOrFantasy',
  'violenceRealistic',
  'violenceRealisticProlongedGraphicOrSadistic',
];

export { AGE_RATING_FIELDS };

export function buildJwt({ keyId, issuerId, privateKeyPem }) {
  const b64u = (b) => Buffer.from(b).toString('base64url');
  const header = { alg: 'ES256', kid: keyId, typ: 'JWT' };
  const now = Math.floor(Date.now() / 1000);
  const payload = { iss: issuerId, iat: now, exp: now + 15 * 60, aud: 'appstoreconnect-v1' };
  const input = `${b64u(JSON.stringify(header))}.${b64u(JSON.stringify(payload))}`;
  const key = createPrivateKey(privateKeyPem.replace(/\\n/g, '\n'));
  const sig = sign('sha256', Buffer.from(input), { key, dsaEncoding: 'ieee-p1363' });
  return `${input}.${b64u(sig)}`;
}

export function makeApiClient({ keyId, issuerId, privateKeyPem }) {
  return async function ascApi(method, path) {
    const token = buildJwt({ keyId, issuerId, privateKeyPem });
    const res = await fetch(`https://api.appstoreconnect.apple.com${path}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const text = await res.text();
    let json; try { json = JSON.parse(text); } catch { json = {}; }
    if (!res.ok) {
      const errs = (json.errors ?? []).map((e) => `${e.code} ${e.detail}`).join('; ');
      throw new Error(`GET ${path.split('?')[0]} → HTTP ${res.status}: ${errs}`);
    }
    return json;
  };
}

// ok: true → '[ OK ]', false → '[MISS]', 'info' → '[INFO]'
function item(label, ok, detail) {
  return { label, ok, detail: detail ?? '' };
}

function infoItem(label, detail) {
  return { label, ok: 'info', detail: detail ?? '' };
}

export async function getAllPages(ascApi, path) {
  const MAX_PAGES = 20;
  const all = [];
  let currentPath = path;
  for (let page = 1; ; page++) {
    const res = await ascApi('GET', currentPath);
    all.push(...(res.data ?? []));
    const next = res.links?.next;
    if (!next) break;
    if (page >= MAX_PAGES) break;
    try {
      const u = new URL(next);
      if (u.origin !== 'https://api.appstoreconnect.apple.com') break;
      currentPath = u.pathname + u.search;
    } catch { break; }
  }
  return all;
}

function httpStatus(err) {
  const m = /→ HTTP (\d+)/.exec(String(err?.message ?? err));
  return m ? Number(m[1]) : null;
}

/**
 * Run all readiness checks. Returns { version, items, missingCount }.
 * ascApi(method, path) — read-only GETs only.
 * opts.expectedProducts — array from store/ios/iap-products.json (optional).
 *   Products ending in _2 are reported as [INFO] held for v1.0.1; they do not
 *   count toward the v1.0 catalog or price-schedule checks.
 */
export async function runReadyCheck(ascApi, appId, opts = {}) {
  const { expectedProducts = [] } = opts;
  const items = [];

  // --- 1. Build selected ---
  const verRes = await ascApi('GET',
    `/v1/apps/${appId}/appStoreVersions?limit=10&filter[platform]=IOS` +
    '&include=build&fields[appStoreVersions]=versionString,appStoreState,copyright,releaseType,build' +
    '&fields[builds]=version,iconAssetToken,processingState');
  const verData = (verRes.data ?? []).find((v) => EDITABLE_STATES.includes(v.attributes?.appStoreState));
  const versionId = verData?.id;
  const versionString = verData?.attributes?.versionString ?? '?';
  const appStoreState = verData?.attributes?.appStoreState ?? '?';
  const copyright = verData?.attributes?.copyright ?? '';
  const included = verRes.included ?? [];
  const buildRef = verData?.relationships?.build?.data;
  const build = buildRef ? included.find((x) => x.id === buildRef.id) : null;
  const iconPresent = !!(build?.attributes?.iconAssetToken);
  if (buildRef && build) {
    items.push(item('Build', iconPresent, `build ${build.attributes?.version ?? buildRef.id} selected, icon ${iconPresent ? 'present' : 'MISSING'}`));
  } else if (buildRef) {
    items.push(item('Build', false, `build id ${buildRef.id} selected (icon status unknown — not in include)`));
  } else {
    items.push(item('Build', false, 'no build selected on this version'));
  }

  // --- 2. Screenshots ---
  let screenshotOk = false;
  let screenshotDetail = `no APP_IPHONE_69 set found`;
  if (versionId) {
    const locRes = await ascApi('GET',
      `/v1/appStoreVersions/${versionId}/appStoreVersionLocalizations` +
      `?filter[locale]=${LOCALE}&fields[appStoreVersionLocalizations]=locale`);
    const locId = locRes.data?.[0]?.id;
    const setRes = locId ? await ascApi('GET',
      `/v1/appStoreVersionLocalizations/${locId}/appScreenshotSets` +
      `?filter[screenshotDisplayType]=${DISPLAY_TYPE}`) : { data: [] };
    const setId = setRes.data?.[0]?.id;
    if (setId) {
      const shotRes = await ascApi('GET',
        `/v1/appScreenshotSets/${setId}/appScreenshots` +
        '?limit=30&fields[appScreenshots]=assetDeliveryState');
      const shots = shotRes.data ?? [];
      const complete = shots.filter((s) => {
        const st = s.attributes?.assetDeliveryState;
        return (st?.state ?? st) === 'COMPLETE';
      });
      screenshotOk = complete.length >= REQUIRED_SCREENSHOT_COUNT;
      screenshotDetail = `${complete.length}/${REQUIRED_SCREENSHOT_COUNT} COMPLETE in ${DISPLAY_TYPE}`;
    }
  }
  items.push(item('Screenshots', screenshotOk, screenshotDetail));

  // --- 3. Listing text ---
  let listingOk = false;
  let listingDetail = 'version not found';
  const listingMissing = [];
  let aiLoc = {}, verLoc = {};
  if (versionId) {
    const aiRes = await ascApi('GET', `/v1/apps/${appId}/appInfos?limit=10&fields[appInfos]=appStoreState`);
    const appInfoId = (aiRes.data ?? []).find((ai) => EDITABLE_STATES.includes(ai.attributes?.appStoreState))?.id
      ?? aiRes.data?.[0]?.id;
    if (appInfoId) {
      const aiLocRes = await ascApi('GET',
        `/v1/appInfos/${appInfoId}/appInfoLocalizations` +
        `?filter[locale]=${LOCALE}&fields[appInfoLocalizations]=name,subtitle,privacyPolicyUrl`);
      aiLoc = aiLocRes.data?.[0]?.attributes ?? {};
    }
    const verLocRes = await ascApi('GET',
      `/v1/appStoreVersions/${versionId}/appStoreVersionLocalizations` +
      `?filter[locale]=${LOCALE}` +
      '&fields[appStoreVersionLocalizations]=description,keywords,promotionalText,supportUrl,marketingUrl');
    verLoc = verLocRes.data?.[0]?.attributes ?? {};

    for (const [obj, key] of [
      [aiLoc, 'name'], [aiLoc, 'subtitle'], [aiLoc, 'privacyPolicyUrl'],
      [verLoc, 'description'], [verLoc, 'keywords'],
      [verLoc, 'supportUrl'], [verLoc, 'marketingUrl'],
      [{ copyright }, 'copyright'],
    ]) {
      if (!obj[key]) listingMissing.push(key);
    }
    listingOk = listingMissing.length === 0;
    listingDetail = listingOk ? 'all required fields set' : `missing: ${listingMissing.join(', ')}`;
  }
  items.push(item('Listing text', listingOk, listingDetail));

  // --- 4. Review contact ---
  let reviewOk = false;
  let reviewDetail = 'version not found';
  if (versionId) {
    const rvRes = await ascApi('GET',
      `/v1/appStoreVersions/${versionId}/appStoreReviewDetail` +
      '?fields[appStoreReviewDetails]=contactFirstName,contactLastName,contactPhone,contactEmail');
    const rv = rvRes.data?.attributes ?? {};
    const rMissing = ['contactFirstName', 'contactLastName', 'contactPhone', 'contactEmail']
      .filter((k) => !rv[k]);
    reviewOk = rMissing.length === 0;
    reviewDetail = reviewOk ? 'contact set' : `missing: ${rMissing.join(', ')}`;
  }
  items.push(item('Review contact', reviewOk, reviewDetail));

  // --- 5. IAP review screenshots ---
  const iaps = await getAllPages(ascApi,
    `/v1/apps/${appId}/inAppPurchasesV2?limit=50&fields[inAppPurchases]=name,productId,state`);
  const iapsMissingShot = [];
  for (const iap of iaps) {
    let shot = null;
    try {
      const shotRes = await ascApi('GET',
        `/v2/inAppPurchases/${iap.id}/appStoreReviewScreenshot` +
        '?fields[inAppPurchaseAppStoreReviewScreenshots]=assetDeliveryState');
      shot = shotRes.data;
    } catch (e) {
      if (httpStatus(e) !== 404) throw e;
    }
    const state = shot?.attributes?.assetDeliveryState?.state ?? shot?.attributes?.assetDeliveryState;
    if (!shot || state !== 'COMPLETE') {
      iapsMissingShot.push(iap.attributes?.productId ?? iap.id);
    }
  }
  const iapShotOk = iapsMissingShot.length === 0;
  items.push(item(
    'IAP review screenshots',
    iapShotOk,
    iaps.length === 0
      ? 'no IAPs found'
      : iapShotOk
        ? `${iaps.length} IAP(s) all have COMPLETE review screenshot`
        : `${iapsMissingShot.length}/${iaps.length} missing: ${iapsMissingShot.join(', ')}`,
  ));

  // --- 6. Release type ---
  const releaseType = verData?.attributes?.releaseType;
  items.push(item('Release type', releaseType === 'MANUAL',
    `releaseType=${releaseType ?? 'unknown'}`));

  // --- 7. Build processing state ---
  if (buildRef && build) {
    const procState = build.attributes?.processingState ?? 'unknown';
    items.push(item('Build processing state', procState === 'VALID',
      `processingState=${procState} (build ${build.attributes?.version ?? buildRef.id})`));
  }

  // --- 8. Age rating declaration ---
  if (versionId) {
    let ageOk = false;
    let ageDetail = 'version not found';
    try {
      const ageFields = [...AGE_RATING_FIELDS, 'overallAgeRating'].join(',');
      const ageRes = await ascApi('GET',
        `/v1/appStoreVersions/${versionId}/ageRatingDeclaration` +
        `?fields[ageRatingDeclarations]=${ageFields}`);
      const ageAttrs = ageRes.data?.attributes ?? {};
      const unanswered = AGE_RATING_FIELDS.filter((f) => ageAttrs[f] == null);
      const overall = ageAttrs.overallAgeRating ?? null;
      ageOk = unanswered.length === 0 && overall != null;
      const parts = [];
      if (unanswered.length > 0) parts.push(`${unanswered.length} unanswered: ${unanswered.join(', ')}`);
      parts.push(`rating=${overall ?? 'unknown'}`);
      ageDetail = ageOk
        ? `all ${AGE_RATING_FIELDS.length} fields answered, ${parts[0]}`
        : parts.join('; ');
    } catch (e) {
      ageDetail = `fetch error: ${String(e.message ?? e)}`;
    }
    items.push(item('Age rating declaration', ageOk, ageDetail));
  }

  // --- 9. Content rights declaration ---
  let contentRightsOk = false;
  let contentRightsDetail = 'unknown';
  try {
    const appRes = await ascApi('GET',
      `/v1/apps/${appId}?fields[apps]=contentRightsDeclaration`);
    const cr = appRes.data?.attributes?.contentRightsDeclaration;
    contentRightsOk = cr != null;
    contentRightsDetail = cr ?? 'not set';
  } catch (e) {
    contentRightsDetail = `fetch error: ${String(e.message ?? e)}`;
  }
  items.push(item('Content rights', contentRightsOk, contentRightsDetail));

  // --- 10. Privacy policy URL ---
  items.push(item('Privacy policy URL', !!aiLoc.privacyPolicyUrl,
    aiLoc.privacyPolicyUrl ? '(url set)' : 'not set'));

  // --- 11. Support URL ---
  items.push(item('Support URL', !!verLoc.supportUrl,
    verLoc.supportUrl ? '(url set)' : 'not set'));

  // --- 12. IAP catalog ---
  if (expectedProducts.length > 0) {
    const v1Products = expectedProducts.filter((p) => !p.productId.endsWith('_2'));
    const v2Products = expectedProducts.filter((p) => p.productId.endsWith('_2'));
    const iapMap = new Map(iaps.map((iap) => [iap.attributes?.productId, iap]));

    const absentV1 = v1Products.filter((p) => !iapMap.has(p.productId));
    const catalogOk = absentV1.length === 0;
    const stateMap = {};
    for (const p of v1Products) {
      const st = iapMap.get(p.productId)?.attributes?.state ?? 'MISSING';
      stateMap[st] = (stateMap[st] || 0) + 1;
    }
    const stateStr = Object.entries(stateMap)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([s, n]) => `${n}×${s}`).join(', ');
    items.push(item('IAP catalog (v1.0 set)',
      catalogOk,
      catalogOk
        ? `all ${v1Products.length} v1.0 IDs exist; states: ${stateStr}`
        : `${absentV1.length}/${v1Products.length} absent: ${absentV1.map((p) => p.productId).slice(0, 5).join(', ')}${absentV1.length > 5 ? ` +${absentV1.length - 5}` : ''}; states: ${stateStr}`,
    ));

    if (v2Products.length > 0) {
      const v2Summary = v2Products.map((p) => {
        const iap = iapMap.get(p.productId);
        const slug = p.productId.replace(/^wyr_unlock_/, '').replace(/_2$/, '');
        return `${slug}=${iap?.attributes?.state ?? 'NOT_IN_ASC'}`;
      });
      const preview = v2Summary.slice(0, 6).join(', ') + (v2Summary.length > 6 ? ` +${v2Summary.length - 6} more` : '');
      items.push(infoItem('IAP catalog (v1.0.1 tranche-2, held)',
        `${v2Products.length} _2 products held for v1.0.1: ${preview}`,
      ));
    }
  }

  // --- 13. IAP price schedules (v1 products only; _2 products excluded) ---
  const v1Iaps = expectedProducts.length > 0
    ? iaps.filter((iap) => !((iap.attributes?.productId ?? '').endsWith('_2')))
    : iaps;
  if (v1Iaps.length > 0) {
    const noPriceList = [];
    const permErrorList = [];
    for (const iap of v1Iaps) {
      const pid = iap.attributes?.productId ?? iap.id;
      try {
        await ascApi('GET', `/v2/inAppPurchases/${iap.id}/priceSchedule`);
      } catch (e) {
        const st = httpStatus(e);
        if (st === 404) noPriceList.push(pid);
        else if (st === 403) permErrorList.push(`${pid}(403)`);
        else throw e;
      }
    }
    const allOk = noPriceList.length === 0 && permErrorList.length === 0;
    const onlyPermErrors = permErrorList.length > 0 && noPriceList.length === 0;
    const detailParts = [];
    if (allOk) {
      detailParts.push(`${v1Iaps.length} v1.0 IAPs all have price schedules (exact USD not verified — requires pricePoint chain)`);
    }
    if (noPriceList.length > 0) {
      detailParts.push(`${noPriceList.length} no price schedule: ${noPriceList.slice(0, 5).join(', ')}${noPriceList.length > 5 ? ` +${noPriceList.length - 5}` : ''}`);
    }
    if (permErrorList.length > 0) {
      detailParts.push(`${permErrorList.length} permission error(s) — may indicate missing Paid Apps agreement: ${permErrorList.slice(0, 3).join(', ')}`);
    }
    items.push(item('IAP price schedules', onlyPermErrors ? 'info' : allOk, detailParts.join('; ')));
  }

  // --- 14. App price schedule ---
  {
    let appPriceItem;
    try {
      const psRes = await ascApi('GET', `/v1/apps/${appId}/appPriceSchedule`);
      appPriceItem = item('App price schedule', psRes.data != null,
        psRes.data ? 'price schedule exists' : 'no price schedule returned');
    } catch (e) {
      const st = httpStatus(e);
      if (st === 404) appPriceItem = item('App price schedule', false, 'no price schedule (app may be unpriced)');
      else if (st === 403) appPriceItem = infoItem('App price schedule', '403 — may indicate missing Paid Apps agreement');
      else throw e;
    }
    items.push(appPriceItem);
  }

  // --- 15. App availability (US) ---
  {
    let availItem;
    try {
      const avRes = await ascApi('GET', `/v1/apps/${appId}/appAvailabilityV2`);
      const avNewTerr = avRes.data?.attributes?.availableInNewTerritories;
      availItem = item('App availability (US)',
        avRes.data != null,
        avRes.data
          ? `appAvailabilityV2 record exists; availableInNewTerritories=${avNewTerr ?? 'unknown'} (US-specific territory list not fetched — verify in ASC)`
          : 'no availability record returned');
    } catch (e) {
      const st = httpStatus(e);
      if (st === 404) availItem = infoItem('App availability (US)', 'appAvailabilityV2 not found — verify US availability in App Store Connect');
      else if (st === 403) availItem = infoItem('App availability (US)', '403 reading appAvailabilityV2 — may indicate missing agreement');
      else throw e;
    }
    items.push(availItem);
  }

  // --- 16. Review submission ---
  {
    let revSubItem;
    try {
      const rsRes = await ascApi('GET',
        `/v1/apps/${appId}/reviewSubmissions?filter[platform]=IOS&limit=5&fields[reviewSubmissions]=state,platform`);
      const submissions = rsRes.data ?? [];
      if (submissions.length === 0) {
        revSubItem = infoItem('Review submission', 'no open review submissions (ready to initiate)');
      } else {
        const states = submissions.map((s) => s.attributes?.state ?? 'unknown').join(', ');
        revSubItem = infoItem('Review submission', `${submissions.length} submission(s): ${states}`);
      }
    } catch (e) {
      const st = httpStatus(e);
      if (st === 404) revSubItem = infoItem('Review submission', 'reviewSubmissions endpoint not found — check in ASC');
      else if (st === 403) revSubItem = infoItem('Review submission', '403 reading reviewSubmissions');
      else throw e;
    }
    items.push(revSubItem);
  }

  // --- INFO: Not verifiable by API ---
  items.push(infoItem('App Privacy (nutrition label)', 'not verifiable by API — answer questions in App Store Connect > Privacy'));
  items.push(infoItem('Paid Apps agreement', 'not verifiable by API — confirm in Agreements, Tax and Banking; a 403 on price/availability endpoints may be evidence it is missing'));
  items.push(infoItem('Banking & tax setup', 'not verifiable by API — confirm in Agreements, Tax and Banking'));

  const missingCount = items.filter((i) => i.ok === false).length;
  return { version: { versionString, appStoreState }, items, missingCount };
}

// --- CLI entrypoint ---

async function main() {
  const args = process.argv.slice(2);
  const appId = args[args.indexOf('--app') + 1];
  if (!appId || !/^\d{1,20}$/.test(appId)) {
    console.error('Usage: asc-ready.mjs --app <numeric ASC app id>');
    process.exit(2);
  }

  const { ASC_KEY_ID, ASC_ISSUER_ID, ASC_PRIVATE_KEY } = process.env;
  for (const [k, v] of Object.entries({ ASC_KEY_ID, ASC_ISSUER_ID, ASC_PRIVATE_KEY })) {
    if (!v) { console.error(`Missing ${k}`); process.exit(2); }
  }
  const ascApi = makeApiClient({ keyId: ASC_KEY_ID, issuerId: ASC_ISSUER_ID, privateKeyPem: ASC_PRIVATE_KEY });

  let expectedProducts = [];
  try {
    expectedProducts = JSON.parse(readFileSync('store/ios/iap-products.json', 'utf8')).products ?? [];
  } catch { /* skip catalog/price checks if file absent */ }

  const { version, items, missingCount } = await runReadyCheck(ascApi, appId, { expectedProducts });
  console.log(`=== Ready report  app ${appId}  version ${version.versionString} (${version.appStoreState}) ===`);
  for (const it of items) {
    const tag = it.ok === true ? '[ OK ]' : it.ok === false ? '[MISS]' : '[INFO]';
    console.log(`${tag} ${it.label.padEnd(36)} ${it.detail}`);
  }
  console.log('---');
  if (missingCount === 0) {
    console.log('All checks pass. Ready to request independent review before submission.');
  } else {
    console.log(`${missingCount} item(s) need attention before submission.`);
  }
  process.exit(missingCount === 0 ? 0 : 1);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(String(e.message ?? e)); process.exit(1); });
}
