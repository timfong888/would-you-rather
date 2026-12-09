#!/usr/bin/env node
// Deletes draft (MISSING_METADATA) in-app purchases from App Store Connect.
//
// Default (WYR) mode: targets the tranche-2 product IDs (ending in _2) listed in
// store/ios/iap-products.json. Aborts if ASC has _2 products not in that allowlist.
//
// --ids-file mode: targets the explicit product IDs in a JSON array file under store/ios/.
// No suffix rule applied. Aborts if any ID in the file is not found in ASC.
//
// In both modes: only MISSING_METADATA (draft) products are deleted; READY_TO_SUBMIT
// or APPROVED products are skipped with a warning — they cannot be deleted via API.
//
// ⚠️  PERMANENT ACTION: Apple retires deleted product IDs forever — they can never be
//     reassigned within this app, even if the IAP is recreated.
//
// Env: ASC_KEY_ID, ASC_ISSUER_ID, ASC_PRIVATE_KEY (.p8 contents). Never printed.
// Usage:
//   node scripts/asc-iap-delete.mjs --app <ascAppId> [--apply]
//   node scripts/asc-iap-delete.mjs --app <ascAppId> --ids-file store/ios/<file>.json [--apply]
//   Without --apply (default): dry run. Prints what would be deleted, writes nothing.
//   With --apply: deletes the matched MISSING_METADATA products.
import { createPrivateKey, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname, resolve } from 'node:path';

const { ASC_KEY_ID, ASC_ISSUER_ID, ASC_PRIVATE_KEY } = process.env;
for (const [k, v] of Object.entries({ ASC_KEY_ID, ASC_ISSUER_ID, ASC_PRIVATE_KEY })) {
  if (!v) { console.error(`Missing ${k} (set it as a GitHub Actions secret).`); process.exit(2); }
}

/** Normalize a PEM key: handles \\n escape sequences and keys stored without line breaks. */
export function normalizePem(pem) {
  const replaced = pem.replace(/\\n/g, '\n');
  if (replaced.includes('\n')) return replaced;
  // Key stored as one line — wrap body at 64 chars.
  const m = replaced.match(/^(-----[^-]+-----)(.*?)(-----[^-]+-----)$/s);
  if (!m) return replaced;
  const body = m[2].replace(/\s/g, '').match(/.{1,64}/g)?.join('\n') ?? m[2];
  return `${m[1]}\n${body}\n${m[3]}`;
}

/**
 * Load product IDs from a JSON array file (--ids-file mode).
 * Returns a Set<string> of product IDs.
 */
export function loadIdsFile(filePath) {
  const raw = readFileSync(filePath, 'utf8');
  const data = JSON.parse(raw);
  if (!Array.isArray(data)) {
    throw new Error(`--ids-file must contain a JSON array of product ID strings`);
  }
  if (!data.every((id) => typeof id === 'string')) {
    throw new Error(`--ids-file: all entries must be strings`);
  }
  return new Set(data);
}

/**
 * Check whether the matched set in ASC agrees with the allowlist.
 * Returns { matched, missingFromAsc, unexpected } where:
 *   matched       — ASC records whose productId is in the allowlist
 *   missingFromAsc — IDs in allowlist not found in ASC
 *   unexpected     — in wyr-default mode: ASC _2 products not in allowlist
 */
export function checkAllowlistMatch(all, allowlist, mode) {
  const matched = all.filter((r) => allowlist.has(r.attributes?.productId ?? ''));
  const foundIds = new Set(matched.map((r) => r.attributes?.productId ?? ''));
  const missingFromAsc = [...allowlist].filter((id) => !foundIds.has(id));
  const unexpected = mode === 'wyr-default'
    ? all.filter(
        (r) => (r.attributes?.productId ?? '').endsWith('_2') && !allowlist.has(r.attributes?.productId ?? ''),
      )
    : [];
  return { matched, missingFromAsc, unexpected };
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
  const idsFileIdx = args.indexOf('--ids-file');
  const idsFileArg = idsFileIdx >= 0 ? args[idsFileIdx + 1] : null;

  if (!/^\d{1,20}$/.test(appId ?? '')) { console.error('--app <numeric ASC app id> is required.'); process.exit(2); }

  // Build allowlist: --ids-file (explicit product IDs) or WYR default (_2 suffix from catalog).
  let allowlist;
  let mode;

  if (idsFileArg !== null) {
    if (!idsFileArg || idsFileArg.startsWith('-')) {
      console.error('--ids-file <path> requires a value under store/ios/.');
      process.exit(2);
    }
    // Restrict to store/ios/ to prevent path traversal.
    const allowedDir = resolve(process.cwd(), 'store/ios');
    const resolved = resolve(process.cwd(), idsFileArg);
    if (!resolved.startsWith(allowedDir + '/')) {
      console.error(`--ids-file must be under store/ios/ (got ${idsFileArg})`);
      process.exit(2);
    }
    try {
      allowlist = loadIdsFile(resolved);
    } catch (e) {
      console.error(`--ids-file error: ${e.message}`);
      process.exit(2);
    }
    mode = 'ids-file';
    console.log('⚠️  WARNING: Deleted product IDs are retired by Apple forever.\n');
    console.log(`Mode: --ids-file (${idsFileArg})`);
    console.log(`Allowlist (${allowlist.size} IDs): ${[...allowlist].join(', ')}\n`);
  } else {
    const __dir = dirname(fileURLToPath(import.meta.url));
    const catalog = JSON.parse(readFileSync(join(__dir, '../store/ios/iap-products.json'), 'utf8'));
    allowlist = new Set(
      catalog.products
        .map((p) => p.productId)
        .filter((id) => id.endsWith('_2')),
    );
    mode = 'wyr-default';
    console.log('⚠️  WARNING: Deleted product IDs are retired by Apple forever.');
    console.log('   After --apply, tranche 2 (v1.0.1) will need new product IDs across');
    console.log('   lib/catalog.ts, lib/tranche-rule.ts, app/unlock/[id].tsx,');
    console.log('   store/ios/iap-products.json, and RevenueCat products/entitlements.\n');
  }

  const all = await getAll(`/v1/apps/${appId}/inAppPurchasesV2?limit=200&fields[inAppPurchases]=productId,state`);
  console.log(`App ${appId}: ${all.length} in-app purchases found in App Store Connect.`);

  const { matched, missingFromAsc, unexpected } = checkAllowlistMatch(all, allowlist, mode);
  console.log(`\nTarget products (allowlist of ${allowlist.size}): ${matched.length} found in ASC.`);

  if (missingFromAsc.length) {
    if (mode === 'ids-file') {
      // Exact match required: abort if any file ID is missing from ASC.
      console.error(`\nABORTING: ${missingFromAsc.length} ID(s) in --ids-file not found in ASC:`);
      for (const id of missingFromAsc) console.error(`  NOT IN ASC  ${id}`);
      console.error('Verify the product IDs with: node scripts/asc-api.mjs iap --app <appId>');
      process.exit(1);
    } else {
      // WYR default: soft warning (products may not exist yet).
      console.log(`\nNote: ${missingFromAsc.length} allowlisted product(s) not found in ASC:`);
      for (const id of missingFromAsc) console.log(`  NOT IN ASC  ${id}`);
    }
  }

  if (unexpected.length) {
    console.error(`\nABORTING: Found ${unexpected.length} _2 product(s) in ASC that are NOT in the allowlist:`);
    for (const r of unexpected) console.error(`  ${r.attributes?.productId}  (${r.attributes?.state})`);
    console.error('Update the allowlist in store/ios/iap-products.json before proceeding.');
    process.exit(1);
  }

  let deletable = 0;
  let skipped = 0;
  for (const r of matched) {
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

  console.log(`\nDeleting ${deletable} MISSING_METADATA products...`);
  const failed = [];
  let deleted = 0;
  for (const r of matched) {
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

  // Read back to confirm state after deletions.
  const remaining = await getAll(`/v1/apps/${appId}/inAppPurchasesV2?limit=200&fields[inAppPurchases]=productId,state`);
  const survivingIds = new Set(remaining.map((r) => r.attributes?.productId));
  console.log(`\nRead-back: ${remaining.length} products remain in ASC.`);
  for (const id of allowlist) {
    console.log(`  ${survivingIds.has(id) ? 'STILL PRESENT' : 'CONFIRMED GONE'}  ${id}`);
  }

  console.log(`\nDone: ${deleted} deleted, ${skipped} skipped (not MISSING_METADATA), ${failed.length} failed.`);
  if (failed.length) {
    console.log(`Failed: ${failed.join(', ')}`);
    process.exit(1);
  }
}

if (import.meta.url === new URL(`file://${process.argv[1]}`).href) main().catch((e) => { console.error(e.message); process.exit(1); });
