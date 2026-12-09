#!/usr/bin/env node
// Read-only App Store Connect API helper. Used by .github/workflows/apple-ops.yml.
// Env: ASC_KEY_ID, ASC_ISSUER_ID, ASC_PRIVATE_KEY (.p8 contents). Never printed.
// Usage: node scripts/asc-api.mjs <app|builds|prerelease|bundle-ids|iap|build-icon|versions|iap-images|iap-screenshots|listing> --app <ascAppId>
// GET requests only. Nothing here writes to App Store Connect. URLs in responses are hidden.
import { createPrivateKey, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { diffListing, printDiff } from './lib/ascListing.mjs';

const { ASC_KEY_ID, ASC_ISSUER_ID, ASC_PRIVATE_KEY } = process.env;
for (const [k, v] of Object.entries({ ASC_KEY_ID, ASC_ISSUER_ID, ASC_PRIVATE_KEY })) {
  if (!v) { console.error(`Missing ${k} (set it as a GitHub Actions secret).`); process.exit(2); }
}

/** Normalize a PEM key: handles \\n escape sequences and keys stored without line breaks. */
function normalizePem(pem) {
  const replaced = pem.replace(/\\n/g, '\n');
  if (replaced.includes('\n')) return replaced;
  const m = replaced.match(/^(-----[^-]+-----)(.*?)(-----[^-]+-----)$/s);
  if (!m) return replaced;
  const body = m[2].replace(/\s/g, '').match(/.{1,64}/g)?.join('\n') ?? m[2];
  return `${m[1]}\n${body}\n${m[3]}`;
}

const b64u = (b) => Buffer.from(b).toString('base64url');

function jwt() {
  const header = { alg: 'ES256', kid: ASC_KEY_ID, typ: 'JWT' };
  const now = Math.floor(Date.now() / 1000);
  const payload = { iss: ASC_ISSUER_ID, iat: now, exp: now + 15 * 60, aud: 'appstoreconnect-v1' };
  const input = `${b64u(JSON.stringify(header))}.${b64u(JSON.stringify(payload))}`;
  const key = createPrivateKey(normalizePem(ASC_PRIVATE_KEY));
  const sig = sign('sha256', Buffer.from(input), { key, dsaEncoding: 'ieee-p1363' });
  return `${input}.${b64u(sig)}`;
}

async function get(path) {
  const res = await fetch(`https://api.appstoreconnect.apple.com${path}`, {
    headers: { Authorization: `Bearer ${jwt()}` },
  });
  const text = await res.text();
  let body; try { body = JSON.parse(text); } catch { body = { nonJson: true }; }
  return { status: res.status, body };
}

const [cmd, ...rest] = process.argv.slice(2);
const appId = rest[rest.indexOf('--app') + 1];
if (!cmd || (cmd !== 'bundle-ids' && !appId)) {
  console.error('Usage: asc-api.mjs <app|builds|prerelease|bundle-ids|iap|build-icon|versions|iap-images|iap-screenshots|listing> --app <ascAppId>');
  process.exit(2);
}

if (appId !== undefined && !/^\d{1,20}$/.test(appId)) {
  console.error('--app must be a numeric ASC app id.');
  process.exit(2);
}

const paths = {
  app: `/v1/apps/${appId}?fields[apps]=name,bundleId,sku,primaryLocale`,
  builds: `/v1/builds?filter[app]=${appId}&filter[processingState]=PROCESSING,FAILED,INVALID,VALID` +
    '&sort=-uploadedDate&limit=10' +
    '&fields[builds]=version,uploadedDate,processingState,expired,minOsVersion,usesNonExemptEncryption',
  // /v1/buildUploads has no list endpoint (GET by id only); list pre-release versions instead.
  prerelease: `/v1/preReleaseVersions?filter[app]=${appId}&limit=10&include=builds` +
    '&fields[preReleaseVersions]=version,platform',
  'bundle-ids': '/v1/bundleIds?filter[identifier]=com.timfong888.wouldyourather',
  // In-app purchases (read only): product id, type and review state.
  iap: `/v1/apps/${appId}/inAppPurchasesV2?limit=50` +
    '&fields[inAppPurchases]=name,productId,inAppPurchaseType,state,familySharable',
  // Icon investigation (read only). iconAssetToken is the build's icon asset; only its presence and size print.
  'build-icon': `/v1/builds?filter[app]=${appId}&sort=-uploadedDate&limit=5` +
    '&fields[builds]=version,uploadedDate,processingState,iconAssetToken',
  // App Store versions with their selected build (the App Store icon comes from that build).
  versions: `/v1/apps/${appId}/appStoreVersions?limit=10&include=build` +
    '&fields[appStoreVersions]=versionString,appStoreState,platform,releaseType,createdDate' +
    '&fields[builds]=version,iconAssetToken',
};
// Per-IAP lookups: list the app's IAPs, then one GET per IAP.
const perIap = {
  'iap-images': (id) => `/v2/inAppPurchases/${id}/images?limit=10` +
    '&fields[inAppPurchaseImages]=fileName,fileSize,state',
  'iap-screenshots': (id) => `/v2/inAppPurchases/${id}/appStoreReviewScreenshot` +
    '?fields[inAppPurchaseAppStoreReviewScreenshots]=fileName,fileSize,assetDeliveryState',
};
paths.uploads = paths.prerelease; // 'uploads' kept as the workflow's option name (buildUploads has no list endpoint)
if (!paths[cmd] && !perIap[cmd] && cmd !== 'listing') { console.error(`Unknown command ${cmd}`); process.exit(2); }

// Hide URLs (they can carry tokens) and reduce iconAssetToken to presence and size.
function clean(v, key) {
  if (key === 'iconAssetToken') {
    return v ? { present: true, width: v.width, height: v.height } : { present: false };
  }
  if (typeof v === 'string') return /^https?:\/\//i.test(v) ? '(url hidden)' : v;
  if (Array.isArray(v)) return v.map((x) => clean(x));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clean(x, k)]));
  return v;
}

// Apple's error text can echo request URLs; hide them like everything else.
const scrub = (text) => String(text).replace(/https?:\/\/\S+/gi, '(url hidden)');

function show({ status, body }, { okStatuses = [] } = {}) {
  console.log(`HTTP ${status}`);
  if (body.errors) {
    for (const e of body.errors) console.log(scrub(`ERROR ${e.status} ${e.code}: ${e.title} - ${e.detail}`));
  }
  const rows = Array.isArray(body.data) ? body.data : body.data ? [body.data] : [];
  // JSON:API puts include=... records (e.g. builds of a pre-release version) in `included`.
  const included = Array.isArray(body.included) ? body.included : [];
  for (const r of [...rows, ...included]) {
    // Show which build a version selected, so its icon can be matched to the version.
    const buildId = r.relationships?.build?.data?.id;
    console.log(JSON.stringify(clean({ id: r.id, type: r.type, ...r.attributes, ...(buildId ? { buildId } : {}) }), null, 2));
  }
  if (!rows.length && !body.errors) console.log(body.nonJson ? '(non-JSON response, see HTTP status)' : '(no data returned)');
  return status < 400 || okStatuses.includes(status);
}

// Follow links.next (same host only), at most MAX_PAGES pages.
const MAX_PAGES = 20;
async function getAll(firstPath) {
  const all = [];
  let res = await get(firstPath);
  const first = res;
  for (let page = 1; ; page++) {
    if (res.status >= 400 || !Array.isArray(res.body.data)) return { first, rows: all, failed: res };
    all.push(...res.body.data);
    const next = res.body.links?.next;
    if (!next) return { first, rows: all, failed: null };
    if (page >= MAX_PAGES) { console.log(`WARNING: stopped after ${MAX_PAGES} pages; later items were not read.`); return { first, rows: all, failed: null }; }
    const u = new URL(next);
    if (u.origin !== 'https://api.appstoreconnect.apple.com') { console.log('WARNING: next page is on another host; not followed.'); return { first, rows: all, failed: null }; }
    res = await get(u.pathname + u.search);
  }
}

if (cmd === 'listing') {
  const repo = JSON.parse(readFileSync('store/ios/listing-final.json', 'utf8'));
  let allOk = true;

  function logStep(label, res, safePath) {
    console.log(`HTTP ${res.status}  [${label}]  path=${safePath}`);
    if (res.status >= 400) {
      allOk = false;
      if (res.body?.errors) {
        for (const e of res.body.errors) console.log(`  ERROR ${e.status} ${e.code}: ${scrub(e.title)} - ${scrub(e.detail)}`);
      }
    }
    return res.status < 400;
  }

  // 1. appInfo id — no sort parameter (not supported by this endpoint)
  const aiListRes = await get(`/v1/apps/${appId}/appInfos?limit=1`);
  logStep('appInfos', aiListRes, `/v1/apps/<id>/appInfos`);
  const appInfoId = aiListRes.body.data?.[0]?.id;

  // 2. en-US appInfoLocalization (name, subtitle, privacyPolicyUrl)
  let aiLocRes = { status: 200, body: { data: [] } };
  if (appInfoId) {
    aiLocRes = await get(
      `/v1/appInfos/${appInfoId}/appInfoLocalizations` +
      '?filter[locale]=en-US&fields[appInfoLocalizations]=name,subtitle,privacyPolicyUrl',
    );
    logStep('appInfoLocalizations', aiLocRes, `/v1/appInfos/<id>/appInfoLocalizations`);
  }

  // 3. iOS version + copyright — sort is not supported by appStoreVersions; filter to iOS platform
  const verRes = await get(
    `/v1/apps/${appId}/appStoreVersions` +
    '?limit=1&filter[platform]=IOS&fields[appStoreVersions]=versionString,copyright',
  );
  logStep('appStoreVersions', verRes, `/v1/apps/<id>/appStoreVersions`);
  const verData = verRes.body.data?.[0];
  const versionId = verData?.id;
  const copyright = verData?.attributes?.copyright ?? '';

  // 4. en-US appStoreVersionLocalization (description, keywords, etc.)
  let verLocRes = { status: 200, body: { data: [] } };
  if (versionId) {
    verLocRes = await get(
      `/v1/appStoreVersions/${versionId}/appStoreVersionLocalizations` +
      '?filter[locale]=en-US&fields[appStoreVersionLocalizations]=description,keywords,promotionalText,supportUrl,marketingUrl,whatsNew',
    );
    logStep('appStoreVersionLocalizations', verLocRes, `/v1/appStoreVersions/<id>/appStoreVersionLocalizations`);
  }

  const aiLoc = aiLocRes.body.data?.[0]?.attributes ?? {};
  const verLoc = verLocRes.body.data?.[0]?.attributes ?? {};
  const live = {
    appInfo: { name: aiLoc.name, subtitle: aiLoc.subtitle, privacyPolicyUrl: aiLoc.privacyPolicyUrl },
    version: { copyright, ...verLoc },
  };

  console.log(`version: ${verData?.attributes?.versionString ?? '?'}  appInfoId: ${appInfoId ?? '?'}`);
  console.log(printDiff(diffListing(live, repo)));
  process.exit(allOk ? 0 : 1);
}

if (perIap[cmd]) {
  const { rows: iaps, failed } = await getAll(paths.iap);
  if (failed) { console.log('IAP list failed:'); show(failed); process.exit(1); }
  console.log(`IAP list: ${iaps.length} products`);
  let ok = true;
  for (const iap of iaps) {
    console.log(`--- ${iap.attributes?.productId ?? iap.id} (${iap.attributes?.state ?? 'state unknown'})`);
    ok = show(await get(perIap[cmd](iap.id)), { okStatuses: [404] }) && ok;
  }
  process.exit(ok ? 0 : 1);
}

process.exit(show(await get(paths[cmd])) ? 0 : 1);
