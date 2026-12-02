#!/usr/bin/env node
// Upload 6.9-inch iPhone screenshots to the APP_IPHONE_69 screenshot set.
// Used by .github/workflows/apple-screenshots-69.yml.
// Env: ASC_KEY_ID, ASC_ISSUER_ID, ASC_PRIVATE_KEY (.p8 contents), APP_ID, APPLY.
//
// Flow (reserve → upload → MD5 commit, per file):
//   1. GET /v1/apps/{id}/appStoreVersions  → find the editable iOS version
//   2a. GET /v1/appStoreVersions/{id}/appStoreVersionLocalizations  → find en-US localization
//   2b. GET /v1/appStoreVersionLocalizations/{id}/appScreenshotSets → find or create APP_IPHONE_69 set
//   3. For each PNG in store/ios/screenshots/iphone-6.9/:
//      a. POST /v1/appScreenshots  → reserve slot
//      b. PUT <uploadUrl>          → transfer bytes with per-part MD5
//      c. PATCH /v1/appScreenshots/{id} uploaded:true + sourceFileChecksum  → commit
//
// APPLY=false (default): prints file names, sizes, and target set — no API calls.
// APPLY=true: live upload. Never calls reviewSubmissions or any publish path.
import { createPrivateKey, sign, createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCREENSHOT_DIR = 'store/ios/screenshots/iphone-6.9';
const DISPLAY_TYPE = 'APP_IPHONE_69';
const LOCALE = 'en-US';
const EXPECTED_WIDTH = 1320;
const EXPECTED_HEIGHT = 2868;

const EDITABLE_STATES = [
  'PREPARE_FOR_SUBMISSION',
  'WAITING_FOR_REVIEW',
  'DEVELOPER_REJECTED',
  'REJECTED',
  'METADATA_REJECTED',
  'DEVELOPER_REMOVED_FROM_SALE',
];

export function pngDimensions(buf) {
  if (buf.length < 24) return null;
  if (buf[0] !== 0x89 || buf[1] !== 0x50 || buf[2] !== 0x4e || buf[3] !== 0x47) return null;
  const w = (buf[16] << 24 | buf[17] << 16 | buf[18] << 8 | buf[19]) >>> 0;
  const h = (buf[20] << 24 | buf[21] << 16 | buf[22] << 8 | buf[23]) >>> 0;
  return { width: w, height: h };
}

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

async function ascApi(method, path, body, token) {
  const url = `https://api.appstoreconnect.apple.com${path}`;
  const opts = {
    method,
    headers: { Authorization: `Bearer ${token}` },
  };
  if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  const res = await fetch(url, opts);
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status}: ${await res.text()}`);
  if (res.status === 204) return null;
  return res.json();
}

/** List all screenshots in a set. Returns array of { id, fileName, state, checksum }. */
export async function readScreenshotSet(ascApiFunc, setId) {
  const res = await ascApiFunc('GET',
    `/v1/appScreenshotSets/${setId}/appScreenshots` +
    '?limit=20&fields[appScreenshots]=fileName,assetDeliveryState,sourceFileChecksum');
  return (res.data ?? []).map((s) => ({
    id: s.id,
    fileName: s.attributes?.fileName ?? null,
    state: s.attributes?.assetDeliveryState?.state ?? null,
    checksum: s.attributes?.sourceFileChecksum ?? null,
  }));
}

/** Delete every screenshot in a set (REPLACE mode). Idempotent: 404 is treated as already-deleted. */
export async function deleteAllScreenshots(ascApiFunc, setId) {
  const shots = await readScreenshotSet(ascApiFunc, setId);
  for (const s of shots) {
    try {
      await ascApiFunc('DELETE', `/v1/appScreenshots/${s.id}`);
    } catch (e) {
      if (!/→ 404/.test(String(e.message))) throw e;
      console.log(`  already deleted: ${s.id}`);
      continue;
    }
    console.log(`  deleted: ${s.id} (${s.fileName ?? 'unknown'})`);
  }
  return shots.length;
}

/** Poll uploaded screenshots by id until all reach COMPLETE, any reach FAILED, or timeout. */
export async function pollUntilComplete(ascApiFunc, setId, uploadedIds, { pollMs = 5000, timeoutMs = 120000 } = {}) {
  const deadline = Date.now() + timeoutMs;
  const remaining = new Set(uploadedIds);
  while (remaining.size > 0) {
    const shots = await readScreenshotSet(ascApiFunc, setId);
    for (const s of shots) {
      if (!remaining.has(s.id)) continue;
      if (s.state === 'COMPLETE') {
        console.log(`  ${s.fileName ?? s.id}  COMPLETE  checksum:${s.checksum ?? '(none)'}`);
        remaining.delete(s.id);
      } else if (s.state === 'FAILED') {
        throw new Error(`Screenshot ${s.fileName ?? s.id} (${s.id}) reached FAILED state.`);
      }
    }
    if (remaining.size > 0) {
      if (Date.now() >= deadline) {
        throw new Error(`Timed out waiting for ${remaining.size} screenshot(s) to reach COMPLETE: ${[...remaining].join(', ')}`);
      }
      await new Promise(r => setTimeout(r, pollMs));
    }
  }
}

/**
 * Find or create the APP_IPHONE_69 screenshot set via the en-US version localization.
 * Screenshot sets live under appStoreVersionLocalizations, not directly on the version;
 * GET /v1/appStoreVersions/{id}/appScreenshotSets returns 404 PATH_ERROR.
 * Returns { setId, created } where created=true means a new set was just made.
 */
export async function findOrCreateScreenshotSet(ascApiFunc, versionId) {
  const locRes = await ascApiFunc('GET',
    `/v1/appStoreVersions/${versionId}/appStoreVersionLocalizations` +
    `?filter[locale]=${LOCALE}&fields[appStoreVersionLocalizations]=locale`);
  const locId = locRes.data?.[0]?.id;
  if (!locId) throw new Error(`No ${LOCALE} localization found for version ${versionId}`);

  const setRes = await ascApiFunc('GET',
    `/v1/appStoreVersionLocalizations/${locId}/appScreenshotSets` +
    `?filter[screenshotDisplayType]=${DISPLAY_TYPE}`);
  const existing = setRes.data?.[0]?.id;
  if (existing) return { setId: existing, created: false };

  const result = await ascApiFunc('POST', '/v1/appScreenshotSets', {
    data: {
      type: 'appScreenshotSets',
      attributes: { screenshotDisplayType: DISPLAY_TYPE },
      relationships: { appStoreVersionLocalization: { data: { type: 'appStoreVersionLocalizations', id: locId } } },
    },
  });
  const setId = result.data?.id;
  if (!setId) throw new Error('Failed to create appScreenshotSet');
  return { setId, created: true };
}

async function run() {
  const {
    ASC_KEY_ID: keyId,
    ASC_ISSUER_ID: issuerId,
    ASC_PRIVATE_KEY: privateKeyPem,
    APP_ID: appId,
    APPLY: applyEnv = 'false',
    REPLACE: replaceEnv = 'false',
  } = process.env;

  const apply = applyEnv === 'true';
  const replace = replaceEnv === 'true';

  for (const [k, v] of Object.entries({ keyId, issuerId, privateKeyPem, appId })) {
    if (!v) { console.error(`Missing env var for ${k}`); process.exit(2); }
  }

  if (!/^\d{1,20}$/.test(appId)) {
    console.error('APP_ID must be a numeric ASC app id.');
    process.exit(2);
  }

  // Load and validate all 6 PNGs before doing anything.
  const absDir = resolve(SCREENSHOT_DIR);
  const repoRoot = process.cwd();
  if (!absDir.startsWith(repoRoot + '/') && absDir !== repoRoot) {
    console.error(`SCREENSHOT_DIR must be within the repository checkout. Got: ${absDir}`);
    process.exit(2);
  }

  const names = readdirSync(absDir).filter(f => f.endsWith('.png')).sort();
  if (!names.length) {
    console.error(`No .png files found in ${SCREENSHOT_DIR}`);
    process.exit(2);
  }

  const files = [];
  for (const name of names) {
    const data = readFileSync(join(absDir, name));
    const dims = pngDimensions(data);
    if (!dims) {
      console.error(`${name}: not a valid PNG`);
      process.exit(2);
    }
    // Reject truncated stubs (signature+IHDR only); a real screenshot is always several KB.
    if (data.length < 1024) {
      console.error(`${name}: file is too small (${data.length} bytes) — capture has not run yet`);
      process.exit(2);
    }
    if (dims.width !== EXPECTED_WIDTH || dims.height !== EXPECTED_HEIGHT) {
      console.error(`${name}: expected ${EXPECTED_WIDTH}×${EXPECTED_HEIGHT}, got ${dims.width}×${dims.height}`);
      process.exit(2);
    }
    files.push({ name, data });
  }

  console.log(`Target set : ${DISPLAY_TYPE} (${EXPECTED_WIDTH}×${EXPECTED_HEIGHT})`);
  console.log(`App ID     : ${appId}`);
  console.log(`Files (${files.length}):`);
  for (const f of files) {
    console.log(`  ${f.name}  ${f.data.length} bytes`);
  }

  if (replace) console.log(`Mode       : REPLACE (delete existing set, then re-upload)`);

  if (!apply) {
    console.log('\nDRY RUN — no API calls made (set APPLY=true to upload).');
    return;
  }

  // Live upload
  console.log('\n=== LIVE UPLOAD ===');
  const token = buildJwt({ keyId, issuerId, privateKeyPem });

  console.log('Step 1: Finding editable iOS version…');
  const versionsRes = await ascApi('GET', `/v1/apps/${appId}/appStoreVersions?filter[platform]=IOS&limit=10`, undefined, token);
  const versions = versionsRes.data ?? [];
  const ver = versions.find(x => EDITABLE_STATES.includes(x.attributes?.appStoreState));
  if (!ver) throw new Error(`No editable iOS version found for app ${appId}. States found: ${versions.map(v => v.attributes?.appStoreState).join(', ')}`);
  console.log(`  version id: ${ver.id}  state: ${ver.attributes?.appStoreState}`);

  console.log('Step 2: Finding or creating APP_IPHONE_69 screenshot set via en-US localization…');
  const { setId, created: setCreated } = await findOrCreateScreenshotSet((m, p, b) => ascApi(m, p, b, token), ver.id);
  if (setCreated) {
    console.log(`  created set id: ${setId}`);
  } else {
    console.log(`  found set id: ${setId}`);
    if (replace) {
      console.log('Step 2b: REPLACE mode — deleting existing screenshots…');
      const deleted = await deleteAllScreenshots((m, p, b) => ascApi(m, p, b, token), setId);
      console.log(`  deleted ${deleted} screenshot(s).`);
    }
  }

  const uploaded = [];
  for (const file of files) {
    console.log(`\nStep 3/${files.indexOf(file) + 1}: Uploading ${file.name} (${file.data.length} bytes)…`);
    const md5 = createHash('md5').update(file.data).digest('hex'); // Apple requires hex; Content-MD5 header is base64 (per-part)

    // Reserve slot
    const reserve = await ascApi('POST', '/v1/appScreenshots', {
      data: {
        type: 'appScreenshots',
        attributes: { fileName: file.name, fileSize: file.data.length },
        relationships: { appScreenshotSet: { data: { type: 'appScreenshotSets', id: setId } } },
      },
    }, token);
    const reserved = reserve.data;
    if (!reserved) throw new Error(`Failed to reserve slot for ${file.name}`);
    const ops = reserved.attributes?.uploadOperations ?? [];
    if (!ops.length) throw new Error(`No upload operations returned for ${file.name}`);

    // Upload parts
    for (const op of ops) {
      const start = op.offset ?? 0;
      const slice = file.data.slice(start, start + (op.length ?? file.data.length));
      const partMd5 = createHash('md5').update(slice).digest('base64');
      const headers = {
        'Content-Type': 'image/png',
        'Content-MD5': partMd5,
        ...Object.fromEntries((op.requestHeaders ?? []).map(h => [h.name, h.value])),
      };
      const upRes = await fetch(op.url, { method: op.method ?? 'PUT', headers, body: slice });
      if (!upRes.ok) throw new Error(`Upload part ${ops.indexOf(op)} for ${file.name} → HTTP ${upRes.status}`);
    }

    // Commit with whole-file MD5
    await ascApi('PATCH', `/v1/appScreenshots/${reserved.id}`, {
      data: {
        type: 'appScreenshots',
        id: reserved.id,
        attributes: { uploaded: true, sourceFileChecksum: md5 },
      },
    }, token);

    uploaded.push({ file: file.name, screenshotId: reserved.id, bytes: file.data.length });
    console.log(`  committed: ${reserved.id}`);
  }

  console.log(`\nDone. ${uploaded.length} screenshots uploaded to set ${setId} (${DISPLAY_TYPE}).`);
  for (const u of uploaded) {
    console.log(`  ${u.file}  ${u.bytes} bytes  id:${u.screenshotId}`);
  }

  console.log('\nRead-back (polling until COMPLETE)…');
  const uploadedIds = uploaded.map(u => u.screenshotId);
  await pollUntilComplete((m, p, b) => ascApi(m, p, b, token), setId, uploadedIds);
  console.log(`\nAll ${uploadedIds.length} screenshots confirmed COMPLETE.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  run().catch(e => { console.error(e.message); process.exit(1); });
}
