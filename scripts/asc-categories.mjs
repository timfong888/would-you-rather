#!/usr/bin/env node
// App Store Connect category helper.
// list:              GET /v1/appCategories (IOS platform, top-level only). Confirms valid IDs.
// list-subcategories GET /v1/appCategories/{id}/subcategories (e.g. GAMES).
// set-categories:    PATCH /v1/appInfos/{id} to set all six category relationships.
//                    Reads target IDs from store/ios/listing-final.json categories section.
//                    Dry run by default; pass --apply to write (requires approved:true in file).
// Env: ASC_KEY_ID, ASC_ISSUER_ID, ASC_PRIVATE_KEY (.p8 contents). Never printed.
// Usage:
//   node scripts/asc-categories.mjs list
//   node scripts/asc-categories.mjs list-subcategories --category GAMES
//   node scripts/asc-categories.mjs set-categories --app <id> [--apply]
import { createPrivateKey, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const CATEGORIES_FILE = 'store/ios/listing-final.json';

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

const scrub = (s) => String(s).replace(/https?:\/\/\S+/gi, '(url hidden)');

export function makeApiClient({ keyId, issuerId, privateKeyPem }) {
  return async function ascApi(method, path, body) {
    const token = buildJwt({ keyId, issuerId, privateKeyPem });
    const res = await fetch(`https://api.appstoreconnect.apple.com${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json; try { json = JSON.parse(text); } catch { json = {}; }
    if (!res.ok) throw new Error(scrub(
      `${method} ${path.split('?')[0]} → HTTP ${res.status}: ` +
      `${(json.errors ?? []).map((e) => `${e.code} ${e.detail}`).join('; ')}`,
    ));
    return json;
  };
}

/** Validate the categories block from listing-final.json. Returns array of error strings. */
export function validateCategories(cats) {
  if (!cats || typeof cats !== 'object') return ['categories block is missing or not an object'];
  const errors = [];
  if (!cats.primaryCategoryId) errors.push('primaryCategoryId is required');
  for (const key of ['primaryCategoryId', 'primarySubcategoryOneId', 'primarySubcategoryTwoId',
    'secondaryCategoryId', 'secondarySubcategoryOneId', 'secondarySubcategoryTwoId']) {
    const v = cats[key];
    if (v !== null && v !== undefined && typeof v !== 'string') errors.push(`${key} must be a string or null`);
    if (typeof v === 'string' && !/^[A-Z][A-Z0-9_]*$/.test(v)) errors.push(`${key} "${v}" must be uppercase (e.g. GAMES, GAMES_TRIVIA)`);
  }
  return errors;
}

/** Build the PATCH request body for category relationships. */
export function buildCategoryPatchBody(appInfoId, cats) {
  const rel = (id) => id ? { data: { type: 'appCategories', id } } : { data: null };
  return {
    data: {
      type: 'appInfos',
      id: appInfoId,
      relationships: {
        primaryCategory: rel(cats.primaryCategoryId),
        primarySubcategoryOne: rel(cats.primarySubcategoryOneId),
        primarySubcategoryTwo: rel(cats.primarySubcategoryTwoId),
        secondaryCategory: rel(cats.secondaryCategoryId),
        secondarySubcategoryOne: rel(cats.secondarySubcategoryOneId),
        secondarySubcategoryTwo: rel(cats.secondarySubcategoryTwoId),
      },
    },
  };
}

/** Read current categories from an appInfo include. */
export function parseLiveCategories(appInfoData, included) {
  const catId = (relKey) => {
    const ref = appInfoData.relationships?.[relKey]?.data;
    if (!ref) return null;
    const cat = included?.find((x) => x.id === ref.id && x.type === 'appCategories');
    return cat ? { id: cat.id, name: cat.attributes?.name ?? cat.id } : { id: ref.id, name: ref.id };
  };
  return {
    primaryCategoryId: catId('primaryCategory'),
    primarySubcategoryOneId: catId('primarySubcategoryOne'),
    primarySubcategoryTwoId: catId('primarySubcategoryTwo'),
    secondaryCategoryId: catId('secondaryCategory'),
    secondarySubcategoryOneId: catId('secondarySubcategoryOne'),
    secondarySubcategoryTwoId: catId('secondarySubcategoryTwo'),
  };
}

/**
 * Set categories on the app info record.
 * Returns { appInfoId, applied, body, liveAfter }.
 */
export async function setCategories({ ascApi, appId, categories, apply }) {
  const errors = validateCategories(categories);
  if (errors.length) throw new Error(`Invalid categories: ${errors.join('; ')}`);

  // States where ASC allows the appInfo record to be PATCHed.
  const EDITABLE_STATES = new Set([
    'PREPARE_FOR_SUBMISSION', 'DEVELOPER_REJECTED', 'METADATA_REJECTED',
    'REJECTED', 'INVALID_BINARY',
  ]);

  // Fetch iOS app info records. filter[platform]=IOS ensures we never touch a
  // macOS/tvOS record on a multi-platform app.
  const aiRes = await ascApi('GET',
    `/v1/apps/${appId}/appInfos?filter[platform]=IOS` +
    '&include=primaryCategory,primarySubcategoryOne,primarySubcategoryTwo' +
    ',secondaryCategory,secondarySubcategoryOne,secondarySubcategoryTwo');
  // Prefer a record that is in an editable state; fall back to the first iOS record.
  const aiData = (aiRes.data ?? []).find((r) => EDITABLE_STATES.has(r.attributes?.appStoreState))
    ?? aiRes.data?.[0];
  if (!aiData) throw new Error(`No iOS appInfo found for app ${appId}`);
  const appInfoId = aiData.id;
  const liveBefore = parseLiveCategories(aiData, aiRes.included ?? []);

  console.log(`App info id: ${appInfoId}`);
  console.log('Current categories:');
  for (const [k, v] of Object.entries(liveBefore)) {
    console.log(`  ${k.padEnd(30)}: ${v ? `${v.id} (${v.name})` : '(none)'}`);
  }
  console.log('Would set:');
  for (const [k, v] of Object.entries(categories)) {
    if (k.startsWith('_') || k === 'approved') continue;
    console.log(`  ${k.padEnd(30)}: ${v ?? '(none)'}`);
  }

  const body = buildCategoryPatchBody(appInfoId, categories);

  if (!apply) {
    console.log('DRY RUN — no API calls made (pass --apply to write).');
    return { appInfoId, applied: false, body, liveAfter: null };
  }

  await ascApi('PATCH', `/v1/appInfos/${appInfoId}`, body);
  console.log('APPLIED.');

  // Read back the specific record we just patched.
  console.log('Read-back:');
  const afterRes = await ascApi('GET',
    `/v1/apps/${appId}/appInfos?filter[platform]=IOS` +
    '&include=primaryCategory,primarySubcategoryOne,primarySubcategoryTwo' +
    ',secondaryCategory,secondarySubcategoryOne,secondarySubcategoryTwo');
  const afterData = (afterRes.data ?? []).find((r) => r.id === appInfoId) ?? afterRes.data?.[0];
  const liveAfter = afterData ? parseLiveCategories(afterData, afterRes.included ?? []) : null;
  if (liveAfter) {
    for (const [k, v] of Object.entries(liveAfter)) {
      console.log(`  ${k.padEnd(30)}: ${v ? `${v.id} (${v.name})` : '(none)'}`);
    }
  }
  return { appInfoId, applied: true, body, liveAfter };
}

// --- CLI entrypoint ---

async function main() {
  const args = process.argv.slice(2);
  const [cmd] = args;
  const appId = args[args.indexOf('--app') + 1];
  const categoryArg = args[args.indexOf('--category') + 1];
  const apply = args.includes('--apply');

  if (!['list', 'list-subcategories', 'set-categories'].includes(cmd)) {
    console.error('Usage: asc-categories.mjs <list|list-subcategories|set-categories> [--app <id>] [--category <id>] [--apply]');
    process.exit(2);
  }

  const { ASC_KEY_ID, ASC_ISSUER_ID, ASC_PRIVATE_KEY } = process.env;
  for (const [k, v] of Object.entries({ ASC_KEY_ID, ASC_ISSUER_ID, ASC_PRIVATE_KEY })) {
    if (!v) { console.error(`Missing ${k}`); process.exit(2); }
  }
  const ascApi = makeApiClient({ keyId: ASC_KEY_ID, issuerId: ASC_ISSUER_ID, privateKeyPem: ASC_PRIVATE_KEY });

  if (cmd === 'list') {
    const res = await ascApi('GET', '/v1/appCategories?filter[platforms]=IOS&exists[parent]=false&limit=200');
    const cats = res.data ?? [];
    console.log(`${cats.length} top-level categories:`);
    for (const c of cats) console.log(`  ${c.id.padEnd(32)}  ${c.attributes?.name ?? ''}`);
    return;
  }

  if (cmd === 'list-subcategories') {
    if (!categoryArg) { console.error('--category <id> is required'); process.exit(2); }
    const res = await ascApi('GET', `/v1/appCategories/${categoryArg}/subcategories`);
    const cats = res.data ?? [];
    console.log(`${cats.length} subcategories of ${categoryArg}:`);
    for (const c of cats) console.log(`  ${c.id.padEnd(32)}  ${c.attributes?.name ?? ''}`);
    return;
  }

  // set-categories
  if (!appId || !/^\d{1,20}$/.test(appId)) {
    console.error('set-categories requires --app <numeric ASC app id>.');
    process.exit(2);
  }

  const listing = JSON.parse(readFileSync(CATEGORIES_FILE, 'utf8'));
  const categories = listing.categories;
  const errors = validateCategories(categories);
  if (errors.length) { console.error(`Invalid categories in ${CATEGORIES_FILE}:\n- ${errors.join('\n- ')}`); process.exit(1); }
  if (apply && categories.approved !== true) {
    console.error('Refusing to apply: categories.approved is not true in the file. Tim approves by setting it in a reviewed commit.');
    process.exit(1);
  }

  await setCategories({ ascApi, appId, categories, apply });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(String(e.message ?? e)); process.exit(1); });
}
