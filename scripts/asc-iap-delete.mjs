#!/usr/bin/env node
// Deletes draft (MISSING_METADATA) in-app purchases from App Store Connect.
// Targets products whose productId ends with '_2' (the tranche-2 drafts that
// triggered Guideline 3.1.1 and are not part of v1.0).
//
// Env: ASC_KEY_ID, ASC_ISSUER_ID, ASC_PRIVATE_KEY (.p8 contents). Never printed.
// Usage: node scripts/asc-iap-delete.mjs --app <ascAppId> [--apply]
//   Without --apply (default): dry run. Prints what would be deleted, writes nothing.
//   With --apply: deletes every MISSING_METADATA product whose id ends with '_2'.
//
// Only MISSING_METADATA (draft) products can be deleted. READY_TO_SUBMIT or
// APPROVED products are skipped with a warning — they cannot be deleted via API.
import { createPrivateKey, sign } from 'node:crypto';

const { ASC_KEY_ID, ASC_ISSUER_ID, ASC_PRIVATE_KEY } = process.env;
for (const [k, v] of Object.entries({ ASC_KEY_ID, ASC_ISSUER_ID, ASC_PRIVATE_KEY })) {
  if (!v) { console.error(`Missing ${k} (set it as a GitHub Actions secret).`); process.exit(2); }
}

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

  const all = await getAll(`/v1/apps/${appId}/inAppPurchasesV2?limit=200&fields[inAppPurchases]=productId,state`);
  console.log(`App ${appId}: ${all.length} in-app purchases found in App Store Connect.`);

  const tranche2 = all.filter((r) => (r.attributes?.productId ?? '').endsWith('_2'));
  console.log(`\nTranche-2 products (productId ends with '_2'): ${tranche2.length}`);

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
