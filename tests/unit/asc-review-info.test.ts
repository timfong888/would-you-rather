import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
// @ts-ignore ESM import
import { readReviewDetail, setReviewDetail, setNotesOnly } from '../../scripts/asc-review-info.mjs';

const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();

const CONTACT = {
  contactFirstName: 'Tim',
  contactLastName: 'Fong',
  contactPhone: '+15551234567',
  contactEmail: 'tim@example.com',
  reviewNotes: 'Test notes',
};

function fakeApi(existingDetail = true) {
  const calls: { method: string; path: string; body?: unknown }[] = [];
  const api = async (method: string, path: string, body?: unknown) => {
    calls.push({ method, path: path.split('?')[0], body });
    if (method === 'GET' && /appStoreVersions\?/.test(path)) {
      return { data: [{ id: 'ver1', attributes: { versionString: '1.0', appStoreState: 'PREPARE_FOR_SUBMISSION' } }] };
    }
    if (method === 'GET' && /appStoreReviewDetail/.test(path)) {
      return existingDetail
        ? { data: { id: 'rv1', attributes: { contactFirstName: 'Old', contactLastName: 'Name', contactPhone: '', contactEmail: '', notes: '' } } }
        : { data: null };
    }
    if (method === 'PATCH' && /appStoreReviewDetails/.test(path)) return { data: { id: 'rv1' } };
    if (method === 'POST' && /appStoreReviewDetails/.test(path)) return { data: { id: 'rv-new' } };
    return { data: {} };
  };
  return { calls, api };
}

// --- read ---

test('readReviewDetail: returns versionId and detail', async () => {
  const { api } = fakeApi(true);
  const { versionId, detail } = await readReviewDetail(api, '123');
  assert.equal(versionId, 'ver1');
  assert.equal(detail?.id, 'rv1');
});

// --- PATCH body shape when detail exists ---

test('setReviewDetail: PATCHes existing detail with correct body', async () => {
  const { calls, api } = fakeApi(true);
  await setReviewDetail({ ascApi: api, appId: '6836653723', contact: CONTACT, apply: true });
  const patch = calls.find((c) => c.method === 'PATCH');
  assert.ok(patch, 'must make a PATCH call');
  assert.match(patch.path, /\/v1\/appStoreReviewDetails\/rv1/);
  const data = (patch.body as any)?.data;
  assert.equal(data?.type, 'appStoreReviewDetails');
  assert.equal(data?.attributes?.contactFirstName, 'Tim');
  assert.equal(data?.attributes?.contactLastName, 'Fong');
  assert.equal(data?.attributes?.contactPhone, '+15551234567');
  assert.equal(data?.attributes?.contactEmail, 'tim@example.com');
  assert.equal(data?.attributes?.notes, 'Test notes');
});

// --- POST when no detail exists ---

test('setReviewDetail: POSTs when no detail exists', async () => {
  const { calls, api } = fakeApi(false);
  await setReviewDetail({ ascApi: api, appId: '6836653723', contact: CONTACT, apply: true });
  const post = calls.find((c) => c.method === 'POST');
  assert.ok(post, 'must POST when detail does not exist');
  const data = (post.body as any)?.data;
  assert.equal(data?.type, 'appStoreReviewDetails');
  assert.equal(data?.relationships?.appStoreVersion?.data?.type, 'appStoreVersions');
  assert.equal(data?.attributes?.contactFirstName, 'Tim');
});

// --- dry run: no writes ---

test('setReviewDetail: dry run makes no PATCH or POST', async () => {
  const { calls, api } = fakeApi(true);
  const result = await setReviewDetail({ ascApi: api, appId: '6836653723', contact: CONTACT, apply: false });
  const writes = calls.filter((c) => c.method === 'PATCH' || c.method === 'POST');
  assert.equal(writes.length, 0, 'dry run must not write');
  assert.equal(result.applied, false);
});

// --- idempotent ---

test('setReviewDetail: idempotent — calling twice gives same PATCH body', async () => {
  const bodies: unknown[] = [];
  const api = async (method: string, path: string, body?: unknown) => {
    if (method === 'GET' && /appStoreVersions\?/.test(path)) {
      return { data: [{ id: 'ver1', attributes: { versionString: '1.0', appStoreState: 'PREPARE_FOR_SUBMISSION' } }] };
    }
    if (method === 'GET' && /appStoreReviewDetail/.test(path)) {
      return { data: { id: 'rv1', attributes: {} } };
    }
    if (method === 'PATCH') { bodies.push(body); return { data: { id: 'rv1' } }; }
    return { data: {} };
  };
  await setReviewDetail({ ascApi: api, appId: '123', contact: CONTACT, apply: true });
  await setReviewDetail({ ascApi: api, appId: '123', contact: CONTACT, apply: true });
  assert.equal(bodies.length, 2);
  assert.deepEqual((bodies[0] as any)?.data?.attributes, (bodies[1] as any)?.data?.attributes);
});

// --- setNotesOnly ---

test('setNotesOnly: PATCHes only notes when detail exists', async () => {
  const { calls, api } = fakeApi(true);
  await setNotesOnly({ ascApi: api, appId: '6836653723', reviewNotes: 'Apple notes text', apply: true });
  const patch = calls.find((c) => c.method === 'PATCH');
  assert.ok(patch, 'must make a PATCH call');
  const attrs = (patch.body as any)?.data?.attributes;
  assert.equal(attrs?.notes, 'Apple notes text');
  assert.equal(attrs?.contactFirstName, undefined, 'must not write contactFirstName');
  assert.equal(attrs?.contactPhone, undefined, 'must not write contactPhone');
});

test('setNotesOnly: POSTs with notes when no detail exists', async () => {
  const { calls, api } = fakeApi(false);
  await setNotesOnly({ ascApi: api, appId: '6836653723', reviewNotes: 'Apple notes text', apply: true });
  const post = calls.find((c) => c.method === 'POST');
  assert.ok(post, 'must POST when detail does not exist');
  const attrs = (post.body as any)?.data?.attributes;
  assert.equal(attrs?.notes, 'Apple notes text');
  assert.equal(attrs?.contactFirstName, undefined, 'must not write contactFirstName');
});

test('setNotesOnly: dry run makes no PATCH or POST', async () => {
  const { calls, api } = fakeApi(true);
  const result = await setNotesOnly({ ascApi: api, appId: '6836653723', reviewNotes: 'Apple notes text', apply: false });
  const writes = calls.filter((c) => c.method === 'PATCH' || c.method === 'POST');
  assert.equal(writes.length, 0, 'dry run must not write');
  assert.equal(result.applied, false);
});

test('CLI: notes --apply exits non-zero when approved is not true', () => {
  const fixture = join(tmpdir(), 'asc-test-no-approval.json');
  writeFileSync(fixture, JSON.stringify({
    reviewContact: { approved: false, reviewNotes: 'test notes', contactFirstName: 'T', contactLastName: 'F', contactPhone: '', contactEmail: '' },
  }));
  const r = runCli(['notes', '--app', '6836653723', '--file', fixture, '--apply']);
  assert.notEqual(r.status, 0);
  assert.ok(r.stderr.includes('approved') || r.stdout.includes('approved'), 'must mention approved in output');
});

// --- CLI validation ---

function runCli(args: string[]) {
  return spawnSync(process.execPath, ['scripts/asc-review-info.mjs', ...args], {
    env: { PATH: process.env.PATH ?? '', ASC_KEY_ID: 'K', ASC_ISSUER_ID: 'I', ASC_PRIVATE_KEY: pem } as unknown as NodeJS.ProcessEnv,
    encoding: 'utf8',
  });
}

test('CLI: exits non-zero with no args', () => {
  const r = runCli([]);
  assert.notEqual(r.status, 0);
});

test('CLI: exits non-zero when --app is non-numeric', () => {
  const r = runCli(['read', '--app', 'not-a-number']);
  assert.notEqual(r.status, 0);
});

// --- security ---

test('script: does not call reviewSubmissions or pricing API endpoints', () => {
  const src = readFileSync('scripts/asc-review-info.mjs', 'utf8');
  assert.ok(!src.includes('/v1/reviewSubmissions'), 'must not call reviewSubmissions endpoint');
  assert.ok(!src.includes('/v1/appPriceTiers'), 'must not call pricing endpoint');
});

// --- workflow sanity ---

test('apple-review-info.yml: manual only, apple-ops env, actor guard', () => {
  const wf = readFileSync('.github/workflows/apple-review-info.yml', 'utf8');
  assert.ok(wf.includes('environment: apple-ops'), 'must use apple-ops environment');
  assert.ok(wf.includes("github.actor == 'timfong888'"), 'must have actor guard');
  assert.ok(wf.includes('secrets.ASC_PRIVATE_KEY'), 'must reference ASC_PRIVATE_KEY');
  assert.ok(!wf.includes('/v1/reviewSubmissions'), 'must not call reviewSubmissions endpoint');
  assert.ok(!wf.includes('push:') && !wf.includes('pull_request:') && !wf.includes('schedule:'), 'must be manual only');
});
