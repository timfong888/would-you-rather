#!/usr/bin/env node
// GET-only version preflight for the Neville iOS TestFlight workflow.
// Reads the highest existing iOS pre-release version from App Store Connect and fails if the
// version being built is lower (which would hide the build under an older version train).
// Env: ASC_KEY_ID, ASC_ISSUER_ID, ASC_PRIVATE_KEY (secrets), NEVILLE_ROOT.
// NEVILLE_SUBDIR is always native (hardcoded in the workflow); this script reads app.json from native/.
// GET requests only. Never modifies App Store Connect.
import { createPrivateKey, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { resolveNevilleDir, getHighestPreReleaseVersion, assertVersionNotHidden } from './lib/nevilleRelease.mjs';

const { ASC_KEY_ID, ASC_ISSUER_ID, ASC_PRIVATE_KEY, NEVILLE_ROOT } = process.env;

// Mask all secret values in the public log before printing anything else.
for (const v of [ASC_KEY_ID, ASC_ISSUER_ID, ...(ASC_PRIVATE_KEY || '').replace(/\\n/g, '\n').split(/\r?\n/)]) {
  if (v && v.trim().length >= 4) console.log(`::add-mask::${v.trim()}`);
}

for (const [k, v] of Object.entries({ ASC_KEY_ID, ASC_ISSUER_ID, ASC_PRIVATE_KEY })) {
  if (!v) { console.error(`Missing ${k}`); process.exit(2); }
}

// Always native: the workflow hardcodes native as the only build target.
let nevilleDir;
try { nevilleDir = resolveNevilleDir(NEVILLE_ROOT, 'native'); } catch (e) { console.error(e.message); process.exit(2); }

// Read the version being built from native/app.json.
let buildVersion;
try {
  const appJson = JSON.parse(readFileSync(join(nevilleDir, 'app.json'), 'utf8'));
  buildVersion = (appJson.expo ?? appJson).version;
  if (!buildVersion) throw new Error('version field not found in app.json');
} catch (e) { console.error(`Failed to read version from native/app.json: ${e.message}`); process.exit(2); }
console.log(`building version: ${buildVersion}`);

// JWT for ASC API (never printed).
const b64u = (b) => Buffer.from(b).toString('base64url');
function jwt() {
  const now = Math.floor(Date.now() / 1000);
  const input =
    `${b64u(JSON.stringify({ alg: 'ES256', kid: ASC_KEY_ID, typ: 'JWT' }))}.` +
    b64u(JSON.stringify({ iss: ASC_ISSUER_ID, iat: now, exp: now + 15 * 60, aud: 'appstoreconnect-v1' }));
  const key = createPrivateKey(ASC_PRIVATE_KEY.replace(/\\n/g, '\n'));
  return `${input}.${b64u(sign('sha256', Buffer.from(input), { key, dsaEncoding: 'ieee-p1363' }))}`;
}
// GET only. There is deliberately no method parameter.
async function get(path) {
  const res = await fetch(`https://api.appstoreconnect.apple.com${path}`, {
    headers: { Authorization: `Bearer ${jwt()}` },
    signal: AbortSignal.timeout(30000),
  });
  const text = await res.text();
  let body; try { body = JSON.parse(text); } catch { body = {}; }
  return { status: res.status, body };
}

try {
  const highest = await getHighestPreReleaseVersion(get);
  console.log(`highest existing pre-release version: ${highest || '(none)'}`);
  assertVersionNotHidden(buildVersion, highest);
  console.log(`version preflight passed: ${buildVersion} is not lower than ${highest || '(no prior versions)'}`);
} catch (e) {
  console.error(`::error::${e.message}`);
  process.exit(1);
}
