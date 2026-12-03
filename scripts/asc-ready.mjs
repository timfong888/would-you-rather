#!/usr/bin/env node
// Ready report: lists what is missing before App Store submission.
// Checks (read-only GETs): build selected, screenshots state, listing text,
// review contact, and IAP review screenshots.
// NEVER writes, submits for review, or changes any state.
// Env: ASC_KEY_ID, ASC_ISSUER_ID, ASC_PRIVATE_KEY (.p8 contents). Never printed.
// Usage: node scripts/asc-ready.mjs --app <ascAppId>
import { createPrivateKey, sign } from 'node:crypto';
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

function item(label, ok, detail) {
  return { label, ok, detail: detail ?? '' };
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

/**
 * Run all readiness checks. Returns { version, items, missingCount }.
 * ascApi(method, path) — read-only GETs only.
 */
export async function runReadyCheck(ascApi, appId) {
  const items = [];

  // --- 1. Build selected ---
  const verRes = await ascApi('GET',
    `/v1/apps/${appId}/appStoreVersions?limit=10&filter[platform]=IOS` +
    '&include=build&fields[appStoreVersions]=versionString,appStoreState,copyright,build' +
    '&fields[builds]=version,iconAssetToken');
  const verData = (verRes.data ?? []).find((v) => EDITABLE_STATES.includes(v.attributes?.appStoreState));
  const versionId = verData?.id;
  const versionString = verData?.attributes?.versionString ?? '?';
  const appStoreState = verData?.attributes?.appStoreState ?? '?';
  const copyright = verData?.attributes?.copyright ?? '';
  const included = verRes.included ?? [];
  const buildRef = verData?.relationships?.build?.data;
  const build = buildRef ? included.find((x) => x.id === buildRef.id) : null;
  const iconPresent = build?.attributes?.iconAssetToken ? true : false;
  if (buildRef && build) {
    items.push(item('Build', iconPresent, `build ${build.attributes?.version ?? buildRef.id} selected, icon ${iconPresent ? 'present' : 'MISSING'}`));
  } else if (buildRef) {
    items.push(item('Build', false, `build id ${buildRef.id} selected (icon status unknown — not in include)`));
  } else {
    items.push(item('Build', false, 'no build selected on this version'));
  }

  // --- 2. Screenshots ---
  // Screenshot sets are under localizations, not directly on the version.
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
  const missing = [];
  if (versionId) {
    // App info (name, subtitle, privacyPolicyUrl) — select the editable record
    const aiRes = await ascApi('GET', `/v1/apps/${appId}/appInfos?limit=10&fields[appInfos]=appStoreState`);
    const appInfoId = (aiRes.data ?? []).find((ai) => EDITABLE_STATES.includes(ai.attributes?.appStoreState))?.id
      ?? aiRes.data?.[0]?.id;
    let aiLoc = {};
    if (appInfoId) {
      const aiLocRes = await ascApi('GET',
        `/v1/appInfos/${appInfoId}/appInfoLocalizations` +
        `?filter[locale]=${LOCALE}&fields[appInfoLocalizations]=name,subtitle,privacyPolicyUrl`);
      aiLoc = aiLocRes.data?.[0]?.attributes ?? {};
    }
    // Version localizations (description, keywords, etc.)
    const verLocRes = await ascApi('GET',
      `/v1/appStoreVersions/${versionId}/appStoreVersionLocalizations` +
      `?filter[locale]=${LOCALE}` +
      '&fields[appStoreVersionLocalizations]=description,keywords,promotionalText,supportUrl,marketingUrl');
    const verLoc = verLocRes.data?.[0]?.attributes ?? {};

    for (const [obj, key] of [
      [aiLoc, 'name'], [aiLoc, 'subtitle'], [aiLoc, 'privacyPolicyUrl'],
      [verLoc, 'description'], [verLoc, 'keywords'],
      [verLoc, 'supportUrl'], [verLoc, 'marketingUrl'],
      [{ copyright }, 'copyright'],
    ]) {
      if (!obj[key]) missing.push(key);
    }
    listingOk = missing.length === 0;
    listingDetail = listingOk ? 'all required fields set' : `missing: ${missing.join(', ')}`;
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
      if (!/→ 404/.test(String(e.message))) throw e;
    }
    const state = shot?.attributes?.assetDeliveryState?.state ?? shot?.attributes?.assetDeliveryState;
    if (!shot || state !== 'COMPLETE') {
      iapsMissingShot.push(iap.attributes?.productId ?? iap.id);
    }
  }
  const iapOk = iapsMissingShot.length === 0;
  items.push(item(
    'IAP review screenshots',
    iapOk,
    iaps.length === 0
      ? 'no IAPs found'
      : iapOk
        ? `${iaps.length} IAP(s) all have COMPLETE review screenshot`
        : `${iapsMissingShot.length}/${iaps.length} missing: ${iapsMissingShot.join(', ')}`,
  ));

  const missingCount = items.filter((i) => !i.ok).length;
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

  const { version, items, missingCount } = await runReadyCheck(ascApi, appId);
  console.log(`=== Ready report  app ${appId}  version ${version.versionString} (${version.appStoreState}) ===`);
  for (const it of items) {
    const tag = it.ok ? '[ OK ]' : '[MISS]';
    console.log(`${tag} ${it.label.padEnd(26)} ${it.detail}`);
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
