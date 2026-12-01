import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
const ACTIONS = ['app', 'builds', 'prerelease', 'uploads', 'bundle-ids', 'iap', 'build-icon', 'versions', 'iap-images', 'iap-screenshots', 'listing'];

function run(action: string, extraEnv: Record<string, string> = {}) {
  const log = join(mkdtempSync(join(tmpdir(), 'asc-')), 'req.log');
  const r = spawnSync(process.execPath, ['--import', './tests/fixtures/asc-fetch-stub.mjs', 'scripts/asc-api.mjs', action, '--app', '6836653723'], {
    env: { PATH: process.env.PATH ?? '', ASC_KEY_ID: 'K', ASC_ISSUER_ID: 'I', ASC_PRIVATE_KEY: pem, ASC_STUB_LOG: log, ...extraEnv } as unknown as NodeJS.ProcessEnv,
    encoding: 'utf8',
  });
  let calls: { url: string; method: string; hasBody: boolean }[] = [];
  try { calls = readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { /* no calls */ }
  return { r, calls };
}

for (const action of ACTIONS) {
  test(`asc-api ${action}: only GET requests, no body, exits 0`, () => {
    const { r, calls } = run(action);
    assert.equal(r.status, 0, r.stderr + r.stdout);
    assert.ok(calls.length >= 1);
    for (const c of calls) {
      assert.equal(c.method, 'GET');
      assert.equal(c.hasBody, false);
      assert.ok(c.url.startsWith('https://api.appstoreconnect.apple.com/'));
    }
  });
}

test('asc-api source has a single fetch call and no write verbs', () => {
  const src = readFileSync('scripts/asc-api.mjs', 'utf8');
  assert.equal((src.match(/fetch\(/g) ?? []).length, 1);
  assert.doesNotMatch(src, /method\s*:|POST|PATCH|PUT|DELETE/);
});

test('asc-api build-icon hides the icon URL and shows presence and size', () => {
  const { r } = run('build-icon');
  assert.match(r.stdout, /"present": true/);
  assert.match(r.stdout, /"width": 1024/);
  assert.doesNotMatch(r.stdout, /mzstatic|secret-token/);
});

test('asc-api iap-images hides URLs and prints the product id per IAP', () => {
  const { r, calls } = run('iap-images');
  assert.match(r.stdout, /--- p1 \(READY_TO_SUBMIT\)/);
  assert.doesNotMatch(r.stdout, /token=abc|x\.test/);
  assert.ok(calls.some((c) => c.url.includes('/v2/inAppPurchases/111/images')));
});

test('asc-api iap-screenshots queries each IAP review screenshot', () => {
  const { calls } = run('iap-screenshots');
  assert.ok(calls.some((c) => c.url.includes('/v2/inAppPurchases/111/appStoreReviewScreenshot')));
});

test('apple-ops workflow lists every new action', () => {
  const wf = readFileSync('.github/workflows/apple-ops.yml', 'utf8');
  for (const a of ['build-icon', 'versions', 'iap-images', 'iap-screenshots', 'listing']) assert.match(wf, new RegExp(`- ${a}\\n`));
});

test('asc-api imports no network or process modules besides fetch and crypto', () => {
  const src = readFileSync('scripts/asc-api.mjs', 'utf8');
  const banned = /(?:from\s+|import\s*\(\s*|require\s*\(\s*)['"](?:node:)?(?:http|https|http2|net|tls|dgram|undici|child_process|worker_threads|cluster)['"]/;
  assert.doesNotMatch(src, banned);
  assert.doesNotMatch(src, /\bprocess\.binding\b|\bchild_process\b|\beval\s*\(|new Function\s*\(/);
  const imports = [...src.matchAll(/^import .* from '([^']+)'/gm)].map((m) => m[1]);
  assert.deepEqual(imports, ['node:crypto', 'node:fs', './lib/ascListing.mjs']);
});

test('apple-ops workflow pins actions by sha and does not persist credentials', () => {
  const wf = readFileSync('.github/workflows/apple-ops.yml', 'utf8');
  const uses = [...wf.matchAll(/uses:\s*(\S+)/g)].map((m) => m[1]);
  assert.ok(uses.length >= 2);
  for (const u of uses) assert.match(u, /@[0-9a-f]{40}$/, u);
  assert.match(wf, /persist-credentials: false/);
});

test('asc-api iap-images follows links.next and reads every IAP', () => {
  const { r, calls } = run('iap-images');
  assert.match(r.stdout, /IAP list: 2 products/);
  assert.match(r.stdout, /--- p2 /);
  assert.ok(calls.some((c) => c.url.includes('/v2/inAppPurchases/222/images')));
});

test('asc-api prints Apple errors from a failed IAP list, with URLs hidden, and exits 1', () => {
  const { r } = run('iap-images', { ASC_STUB_FAIL_IAP: '1' });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /ERROR 403 FORBIDDEN/);
  assert.doesNotMatch(r.stdout, /x\.test|token=zzz/);
});

test('asc-api versions prints the build each version selected', () => {
  const { r } = run('versions');
  assert.match(r.stdout, /"buildId": "b1"/);
  assert.match(r.stdout, /"appStoreState": "PREPARE_FOR_SUBMISSION"/);
});

test('listing: none of the 4 request paths contains a sort parameter', () => {
  const src = readFileSync('scripts/asc-api.mjs', 'utf8');
  const start = src.indexOf("if (cmd === 'listing')");
  const end = src.indexOf("\nif (perIap[cmd])", start);
  assert.ok(start > 0, 'listing block not found');
  const block = src.slice(start, end);
  assert.doesNotMatch(block, /[?&]sort=/, 'sort= found in a listing GET path');
});

test('listing: prints HTTP status for each step and exits 0 on success', () => {
  const { r, calls } = run('listing');
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.match(r.stdout, /HTTP 200.*\[appInfos\]/);
  assert.match(r.stdout, /HTTP 200.*\[appStoreVersions\]/);
  assert.ok(calls.every((c) => c.method === 'GET'), 'non-GET call found in listing');
});
