#!/usr/bin/env node
// Set review contact info and notes on the editable iOS App Store version.
// Used by .github/workflows/apple-review-info.yml. DRY RUN by default.
// Source: store/ios/listing-final.json "reviewContact" section.
// Requires reviewContact.approved:true before --apply writes.
// Never submits for review, releases, or changes pricing.
import { readFileSync } from 'node:fs';
import { createPrivateKey, sign } from 'node:crypto';
import { fileURLToPath } from 'node:url';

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

export async function readReviewDetail(ascApi, appId) {
  const ver = await findEditableVersion(ascApi, appId);
  const res = await ascApi('GET', `/v1/appStoreVersions/${ver.id}/appStoreReviewDetail`);
  return { versionId: ver.id, versionString: ver.attributes?.versionString, detail: res.data ?? null };
}

export async function setReviewDetail({ ascApi, appId, contact, apply }) {
  const { versionId, versionString, detail } = await readReviewDetail(ascApi, appId);
  console.log(`Version : ${versionString} (${versionId})`);

  const attrs = {
    contactFirstName: contact.contactFirstName,
    contactLastName: contact.contactLastName,
    contactPhone: contact.contactPhone,
    contactEmail: contact.contactEmail,
    ...(contact.reviewNotes ? { notes: contact.reviewNotes } : {}),
  };

  if (!apply) {
    console.log('DRY RUN — review contact that would be written:');
    console.log(JSON.stringify(attrs, null, 2));
    if (detail) {
      console.log(`Current detail id: ${detail.id}`);
    } else {
      console.log('No review detail exists yet — a POST would create it.');
    }
    return { versionId, applied: false, detailId: detail?.id ?? null };
  }

  let detailId;
  if (detail?.id) {
    await ascApi('PATCH', `/v1/appStoreReviewDetails/${detail.id}`, {
      data: { type: 'appStoreReviewDetails', id: detail.id, attributes: attrs },
    });
    detailId = detail.id;
    console.log(`APPLIED: PATCH review detail ${detailId}`);
  } else {
    const created = await ascApi('POST', '/v1/appStoreReviewDetails', {
      data: {
        type: 'appStoreReviewDetails',
        attributes: attrs,
        relationships: { appStoreVersion: { data: { type: 'appStoreVersions', id: versionId } } },
      },
    });
    detailId = created.data?.id;
    console.log(`APPLIED: POST review detail ${detailId}`);
  }

  const readBack = await ascApi('GET', `/v1/appStoreVersions/${versionId}/appStoreReviewDetail`);
  const rb = readBack.data?.attributes ?? {};
  console.log('Read-back:', JSON.stringify({
    contactFirstName: rb.contactFirstName,
    contactLastName: rb.contactLastName,
    contactPhone: rb.contactPhone,
    contactEmail: rb.contactEmail,
    notes: rb.notes,
  }, null, 2));

  return { versionId, applied: true, detailId };
}

export async function setNotesOnly({ ascApi, appId, reviewNotes, apply }) {
  const { versionId, versionString, detail } = await readReviewDetail(ascApi, appId);
  console.log(`Version : ${versionString} (${versionId})`);

  const attrs = { notes: reviewNotes };

  if (!apply) {
    console.log('DRY RUN — notes that would be written:');
    console.log(JSON.stringify(attrs, null, 2));
    if (detail) {
      console.log(`Current detail id: ${detail.id}`);
      console.log(`Current notes: ${detail.attributes?.notes ?? '(none)'}`);
    } else {
      console.log('No review detail exists yet — run the "set" command first to create it with the required contact fields. The "notes" command cannot POST a new detail (Apple requires contactFirstName, contactLastName, contactPhone, and contactEmail when creating one).');
    }
    return { versionId, applied: false, detailId: detail?.id ?? null };
  }

  let detailId;
  if (detail?.id) {
    await ascApi('PATCH', `/v1/appStoreReviewDetails/${detail.id}`, {
      data: { type: 'appStoreReviewDetails', id: detail.id, attributes: attrs },
    });
    detailId = detail.id;
    console.log(`APPLIED: PATCH notes on review detail ${detailId}`);
  } else {
    throw new Error('No App Review Detail exists for this version. Run the "set" command first to create it with the required contact fields (contactFirstName, contactLastName, contactPhone, contactEmail), then use "notes" to update only the notes.');
  }

  const readBack = await ascApi('GET', `/v1/appStoreVersions/${versionId}/appStoreReviewDetail`);
  const rb = readBack.data?.attributes ?? {};
  console.log('Read-back notes:', rb.notes);

  return { versionId, applied: true, detailId };
}

async function main() {
  const args = process.argv.slice(2);
  const [cmd] = args;
  const appIdx = args.indexOf('--app');
  const fileIdx = args.indexOf('--file');
  const appId = appIdx >= 0 ? args[appIdx + 1] : undefined;
  const file = fileIdx >= 0 ? args[fileIdx + 1] : 'store/ios/listing-final.json';
  const apply = args.includes('--apply');

  if (!['read', 'set', 'notes'].includes(cmd)) {
    console.error('Usage: asc-review-info.mjs <read|set|notes> --app <id> [--file path] [--apply]');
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
    const { versionString, detail } = await readReviewDetail(ascApi, appId);
    console.log(`Version: ${versionString}`);
    console.log(JSON.stringify(detail?.attributes ?? '(no review detail set)', null, 2));
    return;
  }

  const listing = JSON.parse(readFileSync(file, 'utf8'));
  const contact = listing.reviewContact;
  if (!contact) {
    console.error(`No "reviewContact" section in ${file}`);
    process.exit(1);
  }

  if (cmd === 'notes') {
    if (!contact.reviewNotes) {
      console.error(`reviewContact.reviewNotes is empty in ${file}`);
      process.exit(1);
    }
    if (apply && contact.approved !== true) {
      console.error('Refusing to apply: reviewContact.approved is not true in the listing file.');
      process.exit(1);
    }
    await setNotesOnly({ ascApi, appId, reviewNotes: contact.reviewNotes, apply });
    return;
  }

  if (apply) {
    for (const field of ['contactFirstName', 'contactLastName', 'contactPhone', 'contactEmail']) {
      if (!contact[field]) {
        console.error(`reviewContact.${field} is empty — fill in ${file} before applying.`);
        process.exit(1);
      }
    }
    if (contact.approved !== true) {
      console.error('Refusing to apply: reviewContact.approved is not true in the listing file.');
      process.exit(1);
    }
  }

  await setReviewDetail({ ascApi, appId, contact, apply });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(String(e.message ?? e)); process.exit(1); });
}
