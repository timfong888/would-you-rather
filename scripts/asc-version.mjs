#!/usr/bin/env node
// App Store Connect version helper: select a build, read back version/build info.
// set-build: PATCH appStoreVersions/{id}/relationships/build (fixes App Store icon).
// versions:  GET versions with build read-back — confirms which build is selected.
// Dry run by default; pass --apply to write.
// Env: ASC_KEY_ID, ASC_ISSUER_ID, ASC_PRIVATE_KEY (.p8 contents). Never printed.
// Usage:
//   node scripts/asc-version.mjs set-build --app <id> --build <buildId> [--apply]
//   node scripts/asc-version.mjs versions  --app <id>
import { createPrivateKey, sign } from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const EDITABLE_STATES = [
  'PREPARE_FOR_SUBMISSION',
  'DEVELOPER_REJECTED',
  'REJECTED',
  'METADATA_REJECTED',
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
    if (!res.ok) throw new Error(scrub(`${method} ${path.split('?')[0]} → HTTP ${res.status}: ${(json.errors ?? []).map((e) => `${e.code} ${e.detail}`).join('; ')}`));
    return json;
  };
}

/** Read all versions for appId with their selected build, return structured rows. */
export async function readVersions(ascApi, appId) {
  const res = await ascApi('GET',
    `/v1/apps/${appId}/appStoreVersions?limit=10&include=build` +
    '&fields[appStoreVersions]=versionString,appStoreState,platform,releaseType,createdDate,build' +
    '&fields[builds]=version,iconAssetToken');
  const versions = res.data ?? [];
  const included = res.included ?? [];
  return versions.map((v) => {
    const buildRef = v.relationships?.build?.data;
    const build = buildRef ? included.find((x) => x.id === buildRef.id) : null;
    return {
      id: v.id,
      versionString: v.attributes?.versionString,
      appStoreState: v.attributes?.appStoreState,
      platform: v.attributes?.platform,
      buildId: buildRef?.id ?? null,
      buildVersion: build?.attributes?.version ?? null,
      iconPresent: build?.attributes?.iconAssetToken ? true : false,
    };
  });
}

/** Resolve a build number (e.g. "24") to its ASC resource id (UUID).
 *  versionString scopes the lookup to a specific marketing version (e.g. "1.0")
 *  so that build 24 for 1.1 is not confused with build 24 for 1.0.
 */
export async function lookupBuildId(ascApi, appId, buildNumber, versionString) {
  const res = await ascApi('GET',
    `/v1/builds?filter[app]=${appId}&filter[version]=${buildNumber}` +
    `&filter[preReleaseVersion.version]=${encodeURIComponent(versionString)}` +
    `&fields[builds]=version,processingState,expired`);
  const builds = res.data ?? [];
  if (builds.length !== 1) {
    throw new Error(
      `Expected exactly one build ${versionString} (${buildNumber}) for app ${appId}, found ${builds.length}`,
    );
  }
  const b = builds[0];
  if (b.attributes?.processingState !== 'VALID' || b.attributes?.expired) {
    throw new Error(
      `Build ${versionString} (${buildNumber}) is not VALID or is expired`,
    );
  }
  return b.id;
}

/** Find editable iOS version for appId. Returns the version object or throws. */
export async function findEditableVersion(ascApi, appId) {
  const res = await ascApi('GET',
    `/v1/apps/${appId}/appStoreVersions?filter[platform]=IOS&limit=10`);
  const versions = res.data ?? [];
  const ver = versions.find((x) => EDITABLE_STATES.includes(x.attributes?.appStoreState));
  if (!ver) {
    throw new Error(
      `No editable iOS version found for app ${appId}. ` +
      `States: ${versions.map((v) => v.attributes?.appStoreState).join(', ')}`,
    );
  }
  return ver;
}

/**
 * Select a build on the editable iOS version.
 * Returns { versionId, buildId, applied, rows } — rows is the read-back after apply.
 */
export async function setBuild({ ascApi, appId, buildId, apply }) {
  const ver = await findEditableVersion(ascApi, appId);
  console.log(`Version id    : ${ver.id}`);
  console.log(`Version state : ${ver.attributes?.appStoreState}`);
  console.log(`Version string: ${ver.attributes?.versionString}`);

  const buildResourceId = await lookupBuildId(ascApi, appId, buildId, ver.attributes?.versionString);
  console.log(`Build number  : ${buildId} → resource id: ${buildResourceId}`);

  if (!apply) {
    console.log('DRY RUN — pass --apply to write.');
    return { versionId: ver.id, buildId: buildResourceId, applied: false, rows: null };
  }

  await ascApi('PATCH', `/v1/appStoreVersions/${ver.id}/relationships/build`, {
    data: { type: 'builds', id: buildResourceId },
  });
  console.log(`APPLIED: build ${buildId} (${buildResourceId}) selected for version ${ver.id}.`);
  console.log('Read-back:');
  const rows = await readVersions(ascApi, appId);
  for (const r of rows) console.log(JSON.stringify(r, null, 2));
  return { versionId: ver.id, buildId: buildResourceId, applied: true, rows };
}

// --- CLI entrypoint ---

async function main() {
  const args = process.argv.slice(2);
  const [cmd] = args;
  const appIdx = args.indexOf('--app');
  const buildIdx = args.indexOf('--build');
  const appId = appIdx >= 0 ? args[appIdx + 1] : undefined;
  const buildId = buildIdx >= 0 ? args[buildIdx + 1] : undefined;
  const apply = args.includes('--apply');

  if (!['set-build', 'versions'].includes(cmd)) {
    console.error('Usage: asc-version.mjs <set-build|versions> --app <id> [--build <buildId>] [--apply]');
    process.exit(2);
  }
  if (!appId || !/^\d{1,20}$/.test(appId)) {
    console.error('--app must be a numeric ASC app id.');
    process.exit(2);
  }
  if (cmd === 'set-build' && (!buildId || !/^\d{1,20}$/.test(buildId))) {
    console.error('set-build requires --build <build number (the Xcode build number, e.g. 24)>.');
    process.exit(2);
  }

  const { ASC_KEY_ID, ASC_ISSUER_ID, ASC_PRIVATE_KEY } = process.env;
  for (const [k, v] of Object.entries({ ASC_KEY_ID, ASC_ISSUER_ID, ASC_PRIVATE_KEY })) {
    if (!v) { console.error(`Missing ${k}`); process.exit(2); }
  }
  const ascApi = makeApiClient({ keyId: ASC_KEY_ID, issuerId: ASC_ISSUER_ID, privateKeyPem: ASC_PRIVATE_KEY });

  if (cmd === 'versions') {
    const rows = await readVersions(ascApi, appId);
    for (const r of rows) console.log(JSON.stringify(r, null, 2));
    return;
  }

  await setBuild({ ascApi, appId, buildId, apply });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(String(e.message ?? e)); process.exit(1); });
}
