import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
// @ts-ignore ESM import
import { readAgeRating, buildAgeRatingAttrs, setAgeRating } from '../../scripts/asc-age-rating.mjs';

const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();

const SAMPLE_RATING = {
  alcoholTobaccoOrDrugUseOrReferences: 'INFREQUENT_OR_MILD',
  profanityOrCrudeHumor: 'INFREQUENT_OR_MILD',
  matureOrSuggestiveThemes: 'INFREQUENT_OR_MILD',
  sexualContentOrNudity: 'NONE',
  violenceCartoonOrFantasy: 'NONE',
  violenceRealistic: 'NONE',
  gamblingAndContests: 'NONE',
  gamblingSimulated: 'NONE',
  horrorOrFearThemes: 'NONE',
  medicalOrTreatmentInformation: 'NONE',
  unrestrictedWebAccess: false,
};

function fakeApi() {
  const calls: { method: string; path: string; body?: unknown }[] = [];
  const api = async (method: string, path: string, body?: unknown) => {
    calls.push({ method, path: path.split('?')[0], body });
    if (method === 'GET' && /appStoreVersions\?/.test(path)) {
      return { data: [{ id: 'ver1', attributes: { versionString: '1.0', appStoreState: 'PREPARE_FOR_SUBMISSION' } }] };
    }
    if (method === 'GET' && /ageRatingDeclaration/.test(path)) {
      return { data: { id: 'ard1', attributes: { overallAgeRating: '13+', alcoholTobaccoOrDrugUseOrReferences: 'NONE' } } };
    }
    if (method === 'PATCH' && /ageRatingDeclarations/.test(path)) return { data: { id: 'ard1' } };
    return { data: {} };
  };
  return { calls, api };
}

// --- buildAgeRatingAttrs ---

test('buildAgeRatingAttrs: only includes known ASC API field names', () => {
  const attrs = buildAgeRatingAttrs({ ...SAMPLE_RATING, unknownField: 'BAD', approved: false, _readme: 'x' }) as Record<string, unknown>;
  assert.ok(!Object.prototype.hasOwnProperty.call(attrs, 'unknownField'), 'must exclude unknown fields');
  assert.ok(!Object.prototype.hasOwnProperty.call(attrs, 'approved'), 'must exclude approved flag');
  assert.ok(!Object.prototype.hasOwnProperty.call(attrs, '_readme'), 'must exclude _readme');
  assert.equal(attrs.alcoholTobaccoOrDrugUseOrReferences, 'INFREQUENT_OR_MILD');
  assert.equal(attrs.unrestrictedWebAccess, false);
});

// --- readAgeRating ---

test('readAgeRating: returns versionId and declaration', async () => {
  const { api } = fakeApi();
  const { versionId, declaration } = await readAgeRating(api, '123');
  assert.equal(versionId, 'ver1');
  assert.equal(declaration?.id, 'ard1');
});

// --- PATCH body shape ---

test('setAgeRating: PATCHes with correct JSON:API shape', async () => {
  const { calls, api } = fakeApi();
  await setAgeRating({ ascApi: api, appId: '6836653723', ageRating: SAMPLE_RATING, apply: true });
  const patch = calls.find((c) => c.method === 'PATCH');
  assert.ok(patch, 'must make a PATCH call');
  assert.match(patch.path, /\/v1\/ageRatingDeclarations\/ard1/);
  const data = (patch.body as any)?.data;
  assert.equal(data?.type, 'ageRatingDeclarations');
  assert.equal(data?.id, 'ard1');
  assert.equal(data?.attributes?.alcoholTobaccoOrDrugUseOrReferences, 'INFREQUENT_OR_MILD');
  assert.equal(data?.attributes?.unrestrictedWebAccess, false);
});

// --- dry run: no writes ---

test('setAgeRating: dry run makes no PATCH', async () => {
  const { calls, api } = fakeApi();
  const result = await setAgeRating({ ascApi: api, appId: '6836653723', ageRating: SAMPLE_RATING, apply: false });
  const writes = calls.filter((c) => c.method === 'PATCH' || c.method === 'POST');
  assert.equal(writes.length, 0, 'dry run must not write');
  assert.equal(result.applied, false);
});

// --- idempotent ---

test('setAgeRating: idempotent — calling twice gives same PATCH body', async () => {
  const bodies: unknown[] = [];
  const api = async (method: string, path: string, body?: unknown) => {
    if (method === 'GET' && /appStoreVersions\?/.test(path)) {
      return { data: [{ id: 'ver1', attributes: { versionString: '1.0', appStoreState: 'PREPARE_FOR_SUBMISSION' } }] };
    }
    if (method === 'GET' && /ageRatingDeclaration/.test(path)) {
      return { data: { id: 'ard1', attributes: {} } };
    }
    if (method === 'PATCH') { bodies.push(body); return { data: { id: 'ard1' } }; }
    return { data: {} };
  };
  await setAgeRating({ ascApi: api, appId: '123', ageRating: SAMPLE_RATING, apply: true });
  await setAgeRating({ ascApi: api, appId: '123', ageRating: SAMPLE_RATING, apply: true });
  assert.equal(bodies.length, 2);
  assert.deepEqual((bodies[0] as any)?.data?.attributes, (bodies[1] as any)?.data?.attributes);
});

// --- only GET calls on read ---

test('readAgeRating: makes only GET calls', async () => {
  const { calls, api } = fakeApi();
  await readAgeRating(api, '6836653723');
  const nonGet = calls.filter((c) => !c.method.startsWith('GET'));
  assert.equal(nonGet.length, 0, `non-GET calls: ${nonGet.map((c) => c.method).join(', ')}`);
});

// --- CLI validation ---

function runCli(args: string[]) {
  return spawnSync(process.execPath, ['scripts/asc-age-rating.mjs', ...args], {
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
  const src = readFileSync('scripts/asc-age-rating.mjs', 'utf8');
  assert.ok(!src.includes('/v1/reviewSubmissions'), 'must not call reviewSubmissions endpoint');
  assert.ok(!src.includes('/v1/appPriceTiers'), 'must not call pricing endpoint');
});

// --- listing-final.json has ageRating section ---

test('listing-final.json: ageRating section has required API field names', () => {
  const listing = JSON.parse(readFileSync('store/ios/listing-final.json', 'utf8'));
  const ar = listing.ageRating;
  assert.ok(ar, 'ageRating section must exist');
  assert.ok(Object.prototype.hasOwnProperty.call(ar, 'alcoholTobaccoOrDrugUseOrReferences'), 'must have alcoholTobaccoOrDrugUseOrReferences');
  assert.ok(Object.prototype.hasOwnProperty.call(ar, 'profanityOrCrudeHumor'), 'must have profanityOrCrudeHumor');
  assert.ok(Object.prototype.hasOwnProperty.call(ar, 'horrorOrFearThemes'), 'must have horrorOrFearThemes');
  assert.ok(Object.prototype.hasOwnProperty.call(ar, 'approved'), 'must have approved flag');
});

// --- workflow sanity ---

test('apple-age-rating.yml: manual only, apple-ops env, actor guard', () => {
  const wf = readFileSync('.github/workflows/apple-age-rating.yml', 'utf8');
  assert.ok(wf.includes('environment: apple-ops'), 'must use apple-ops environment');
  assert.ok(wf.includes("github.actor == 'timfong888'"), 'must have actor guard');
  assert.ok(wf.includes('secrets.ASC_PRIVATE_KEY'), 'must reference ASC_PRIVATE_KEY');
  assert.ok(!wf.includes('/v1/reviewSubmissions'), 'must not call reviewSubmissions endpoint');
  assert.ok(!wf.includes('push:') && !wf.includes('pull_request:') && !wf.includes('schedule:'), 'must be manual only');
});
