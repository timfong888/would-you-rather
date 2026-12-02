#!/usr/bin/env node
// Set age rating declarations on the editable iOS App Store version.
// Used by .github/workflows/apple-age-rating.yml. DRY RUN by default.
// Source: store/ios/listing-final.json "ageRating" section.
// Requires ageRating.approved:true before --apply writes.
// Never submits for review, releases, or changes pricing.
import { readFileSync } from 'node:fs';
import { createPrivateKey, sign } from 'node:crypto';
import { fileURLToPath } from 'node:url';

// Fields accepted by PATCH /v1/ageRatingDeclarations/{id}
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

const EDITABLE_STATES = [
  'PREPARE_FOR_SUBMISSION',
  'DEVELOPER_REJECTED', 'REJECTED', 'METADATA_REJECTED',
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
  return async function ascApi(method, path, body) {
    const token = buildJwt({ keyId, issuerId, privateKeyPem });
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
    if (!res.ok) throw new Error(`${method} ${path.split('?')[0]} → ${res.status}: ${await res.text()}`);
    if (res.status === 204) return null;
    return res.json();
  };
}

async function findEditableVersion(ascApi, appId) {
  const res = await ascApi('GET',
    `/v1/apps/${appId}/appStoreVersions?filter[platform]=IOS&limit=10`);
  const ver = (res.data ?? []).find((v) => EDITABLE_STATES.includes(v.attributes?.appStoreState));
  if (!ver) throw new Error(`No editable iOS version for app ${appId}`);
  return ver;
}

export async function readAgeRating(ascApi, appId) {
  const ver = await findEditableVersion(ascApi, appId);
  const res = await ascApi('GET', `/v1/appStoreVersions/${ver.id}/ageRatingDeclaration`);
  return { versionId: ver.id, versionString: ver.attributes?.versionString, declaration: res.data ?? null };
}

export function buildAgeRatingAttrs(ageRating) {
  const attrs = {};
  for (const field of AGE_RATING_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(ageRating, field)) {
      attrs[field] = ageRating[field];
    }
  }
  return attrs;
}

export async function setAgeRating({ ascApi, appId, ageRating, apply }) {
  const { versionId, versionString, declaration } = await readAgeRating(ascApi, appId);
  console.log(`Version : ${versionString} (${versionId})`);

  if (!declaration?.id) throw new Error('No ageRatingDeclaration found for this version.');

  const attrs = buildAgeRatingAttrs(ageRating);
  console.log('Age rating attributes:');
  console.log(JSON.stringify(attrs, null, 2));

  if (!apply) {
    console.log('DRY RUN — no changes written (re-run with --apply to write).');
    return { versionId, declarationId: declaration.id, applied: false };
  }

  await ascApi('PATCH', `/v1/ageRatingDeclarations/${declaration.id}`, {
    data: { type: 'ageRatingDeclarations', id: declaration.id, attributes: attrs },
  });
  console.log(`APPLIED: PATCH ageRatingDeclarations/${declaration.id}`);

  const readBack = await ascApi('GET', `/v1/appStoreVersions/${versionId}/ageRatingDeclaration`);
  const rb = readBack.data?.attributes ?? {};
  console.log('Read-back rating:', rb.overallAgeRating ?? '(unknown)');

  return { versionId, declarationId: declaration.id, applied: true };
}

async function main() {
  const args = process.argv.slice(2);
  const [cmd] = args;
  const appIdx = args.indexOf('--app');
  const fileIdx = args.indexOf('--file');
  const appId = appIdx >= 0 ? args[appIdx + 1] : undefined;
  const file = fileIdx >= 0 ? args[fileIdx + 1] : 'store/ios/listing-final.json';
  const apply = args.includes('--apply');

  if (!['read', 'set'].includes(cmd)) {
    console.error('Usage: asc-age-rating.mjs <read|set> --app <id> [--file path] [--apply]');
    process.exit(2);
  }
  if (!appId || !/^\d{1,20}$/.test(appId)) {
    console.error('--app must be a numeric ASC app id.');
    process.exit(2);
  }

  const { ASC_KEY_ID, ASC_ISSUER_ID, ASC_PRIVATE_KEY } = process.env;
  for (const [k, v] of Object.entries({ ASC_KEY_ID, ASC_ISSUER_ID, ASC_PRIVATE_KEY })) {
    if (!v) { console.error(`Missing ${k}`); process.exit(2); }
  }
  const ascApi = makeApiClient({ keyId: ASC_KEY_ID, issuerId: ASC_ISSUER_ID, privateKeyPem: ASC_PRIVATE_KEY });

  if (cmd === 'read') {
    const { versionString, declaration } = await readAgeRating(ascApi, appId);
    console.log(`Version: ${versionString}`);
    console.log(JSON.stringify(declaration?.attributes ?? '(no age rating declaration)', null, 2));
    return;
  }

  const listing = JSON.parse(readFileSync(file, 'utf8'));
  const ageRating = listing.ageRating;
  if (!ageRating) {
    console.error(`No "ageRating" section in ${file}`);
    process.exit(1);
  }
  if (apply && ageRating.approved !== true) {
    console.error('Refusing to apply: ageRating.approved is not true in the listing file.');
    process.exit(1);
  }

  await setAgeRating({ ascApi, appId, ageRating, apply });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(String(e.message ?? e)); process.exit(1); });
}
