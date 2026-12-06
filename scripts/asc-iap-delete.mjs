#!/usr/bin/env node
// Deletes draft (MISSING_METADATA) in-app purchases from App Store Connect.
// Targets ONLY the specific tranche-2 product IDs listed in store/ios/iap-products.json
// (the _2 drafts that triggered Guideline 3.1.1 and are not part of v1.0).
//
// ⚠️  PERMANENT ACTION: Apple retires deleted product IDs forever — they can never be
//     reassigned within this app, even if the IAP is recreated. After running --apply,
//     tranche 2 (planned for v1.0.1) cannot ship under the current wyr_unlock_*_2 IDs.
//     Shipping tranche 2 will require new product IDs across lib/catalog.ts,
//     lib/tranche-rule.ts, app/unlock/[id].tsx, store/ios/iap-products.json,
//     and RevenueCat products/entitlements.
//
// Env: ASC_KEY_ID, ASC_ISSUER_ID, ASC_PRIVATE_KEY (.p8 contents). Never printed.
// Usage: node scripts/asc-iap-delete.mjs --app <ascAppId> [--apply]
//   Without --apply (default): dry run. Prints what would be deleted, writes nothing.
//   With --apply: deletes the MISSING_METADATA tranche-2 products in the allowlist.
//     Aborts if the matched set in ASC differs from the expected allowlist.
//
// Only MISSING_METADATA (draft) products can be deleted. READY_TO_SUBMIT or
// APPROVED products are skipped with a warning — they cannot be deleted via API.
import { createPrivateKey, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';

const { ASC_KEY_ID, ASC_ISSUER_ID, ASC_PRIVATE_KEY } = process.env;
for (const [k, v] of Object.entries({ ASC_KEY_ID, ASC_ISSUER_ID, ASC_PRIVATE_KEY })) {
  if (!v) { console.error(`Missing ${k} (set it as a GitHub Actions secret).`); process.exit(2); }
}

// Load the explicit allowlist from the catalog. Only these exact IDs are eligible.
const __dir = dirname(fileURLToPath(import.meta.url));
const catalog = JSON.parse(readFileSync(join(__dir, '../store/ios/iap-products.json'), 'utf8'));
const TRANCHE2_ALLOWLIST = new Set(
  catalog.products
    .map((p) => p.productId)
    .filter((id) => id.endsWith('_2')),
);

const b64u = (b) => Buffer.from(b).toString('base64url');

function jwt() {
  const header = { alg: 'ES256', kid: ASC_KEY_ID, typ: 'JWT' };
  const now = Math.floor(Date.now() / 1000);
  const payload = { iss: ASC_ISSUER_ID, iat: now, exp: now + 15 * 60, aud: 'appstoreconnect-v1' };
  const input = `${b64u(JSON.stringify(header))}.${b64u(JSON.stringify(payload))}`;
  const key = createPrivateKey(ASC_PRIVATE_KEY.replace(/\\n/g, '\n'));
  const sig = sign('sha256', Buffer.from(input), { key, dsaEncoding: 'ieee-p1363' });
  return `${input}.${b64u(sig)}`;
}

async function api(method, path, body) {
  const res = await fetch(`https://api.appstoreconnect.apple.com${path}`, {
    method,
    headers: { Authorization: `Bearer ${jwt()}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (method === 'DELETE' && res.status === 204) return null;
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = {}; }
  if (res.status >= 400) {
    const errs = (json.errors ?? []).map((e) => `${e.status} ${e.code}: ${e.title} - ${e.detail}`).join('; ');
    throw new Error(`${method} ${path.split('?')[0]} -> HTTP ${res.status} ${errs}`);
  }
  return json;
}

async function getAll(path) {
  const out = [];
  let next = path;
  while (next) {
    const page = await api('GET', next);
    out.push(...(page.data ?? []));
    next = page.links?.next ? page.links.next.replace('https://api.appstoreconnect.apple.com', '') : null;
  }
  return out;
}

async function main() {
  const args = process.argv.slice(2);
  const appId = args[args.indexOf('--app') + 1];
  const apply = args.includes('--apply');
  if (!/^\d{1,20}$/.test(appId ?? '')) { console.error('--app <numeric ASC app id> is required.'); process.exit(2); }

  console.log('⚠️  WARNING: Deleted product IDs are retired by Apple forever.');
  console.log('   After --apply, tranche 2 (v1.0.1) will need new product IDs across');
  console.log('   lib/catalog.ts, lib/tranche-rule.ts, app/unlock/[id].tsx,');
  console.log('   store/ios/iap-products.json, and RevenueCat products/entitlements.\n');

  const all = await getAll(`/v1/apps/${appId}/inAppPurchasesV2?limit=200&fields[inAppPurchases]=productId,state`);
  console.log(`App ${appId}: ${all.length} in-app purchases found in App Store Connect.`);

  // Filter to ONLY the exact product IDs in the allowlist (not any _2 suffix in general).
  const tranche2 = all.filter((r) => TRANCHE2_ALLOWLIST.has(r.attributes?.productId ?? ''));
  console.log(`\nTranche-2 products (from allowlist of ${TRANCHE2_ALLOWLIST.size}): ${tranche2.length} found in ASC.`);

  // Guard: if ASC has fewer than the full allowlist, report which are absent.
  const foundIds = new Set(tranche2.map((r) => r.attributes?.productId));
  const missing = [...TRANCHE2_ALLOWLIST].filter((id) => !foundIds.has(id));
  if (missing.length) {
    console.log(`\nNote: ${missing.length} allowlisted product(s) not found in ASC (may not have been created yet):`);
    for (const id of missing) console.log(`  NOT IN ASC  ${id}`);
  }

  // Guard: abort if ASC has _2 products that are NOT in the allowlist.
  const unexpected = all.filter(
    (r) => (r.attributes?.productId ?? '').endsWith('_2') && !TRANCHE2_ALLOWLIST.has(r.attributes?.productId ?? ''),
  );
  if (unexpected.length) {
    console.error(`\nABORTING: Found ${unexpected.length} _2 product(s) in ASC that are NOT in the allowlist:`);
    for (const r of unexpected) console.error(`  ${r.attributes?.productId}  (${r.attributes?.state})`);
    console.error('Update the allowlist in store/ios/iap-products.json before proceeding.');
    process.exit(1);
  }

  let deletable = 0;
  let skipped = 0;
  for (const r of tranche2) {
    const pid = r.attributes?.productId;
    const state = r.attributes?.state;
    const canDelete = state === 'MISSING_METADATA';
    const action = canDelete ? (apply ? 'DELETE' : 'WOULD DELETE') : 'SKIP (not a draft)';
    console.log(`  ${action}  ${pid}  (${state})  id=${r.id}`);
    if (canDelete) deletable++;
    else skipped++;
  }

  if (!apply) {
    console.log(`\nDry run: ${deletable} would be deleted, ${skipped} skipped (not MISSING_METADATA). Re-run with --apply to delete.`);
    return;
  }

  console.log(`\nDeleting ${deletable} MISSING_METADATA tranche-2 products...`);
  const failed = [];
  let deleted = 0;
  for (const r of tranche2) {
    if (r.attributes?.state !== 'MISSING_METADATA') continue;
    const pid = r.attributes?.productId;
    try {
      await api('DELETE', `/v2/inAppPurchases/${r.id}`);
      console.log(`  DELETED  ${pid}`);
      deleted++;
    } catch (e) {
      console.log(`  FAILED   ${pid}: ${e.message}`);
      failed.push(pid);
    }
  }

  console.log(`\nDone: ${deleted} deleted, ${skipped} skipped (not MISSING_METADATA), ${failed.length} failed.`);
  if (failed.length) {
    console.log(`Failed: ${failed.join(', ')}`);
    process.exit(1);
  }
}

main().catch((e) => { console.error(e.message); process.exit(1); });
