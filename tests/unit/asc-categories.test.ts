import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
// @ts-ignore ESM import
import { validateCategories, buildCategoryPatchBody, setCategories, parseLiveCategories } from '../../scripts/asc-categories.mjs';

const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();

const VALID_CATS = {
  primaryCategoryId: 'GAMES',
  primarySubcategoryOneId: 'GAMES_TRIVIA',
  primarySubcategoryTwoId: null,
  secondaryCategoryId: 'ENTERTAINMENT',
  secondarySubcategoryOneId: null,
  secondarySubcategoryTwoId: null,
  approved: true,
};

// --- validateCategories ---

test('validateCategories: valid block passes', () => {
  assert.deepEqual(validateCategories(VALID_CATS), []);
});

test('validateCategories: missing primaryCategoryId fails', () => {
  const bad = { ...VALID_CATS, primaryCategoryId: '' };
  const errs = validateCategories(bad);
  assert.ok(errs.length > 0, 'should have errors');
  assert.ok(errs.some((e: string) => e.includes('primaryCategoryId')));
});

test('validateCategories: lowercase id fails', () => {
  const bad = { ...VALID_CATS, primaryCategoryId: 'games' };
  const errs = validateCategories(bad);
  assert.ok(errs.some((e: string) => e.includes('uppercase')));
});

test('validateCategories: null secondary is valid', () => {
  const cats = { ...VALID_CATS, secondaryCategoryId: null };
  assert.deepEqual(validateCategories(cats), []);
});

test('validateCategories: null block returns errors', () => {
  assert.ok(validateCategories(null as any).length > 0);
});

// --- buildCategoryPatchBody ---

test('buildCategoryPatchBody: correct JSON:API shape', () => {
  const body = buildCategoryPatchBody('info123', VALID_CATS);
  assert.equal(body.data.type, 'appInfos');
  assert.equal(body.data.id, 'info123');
  const rels = body.data.relationships;
  assert.deepEqual(rels.primaryCategory, { data: { type: 'appCategories', id: 'GAMES' } });
  assert.deepEqual(rels.primarySubcategoryOne, { data: { type: 'appCategories', id: 'GAMES_TRIVIA' } });
  assert.deepEqual(rels.primarySubcategoryTwo, { data: null });
  assert.deepEqual(rels.secondaryCategory, { data: { type: 'appCategories', id: 'ENTERTAINMENT' } });
  assert.deepEqual(rels.secondarySubcategoryOne, { data: null });
  assert.deepEqual(rels.secondarySubcategoryTwo, { data: null });
});

test('buildCategoryPatchBody: null secondary produces data:null relationship', () => {
  const cats = { ...VALID_CATS, secondaryCategoryId: null };
  const body = buildCategoryPatchBody('id1', cats);
  assert.deepEqual(body.data.relationships.secondaryCategory, { data: null });
});

// --- setCategories: PATCH body shape ---

test('setCategories: PATCH body has correct JSON:API shape for GAMES/GAMES_TRIVIA/ENTERTAINMENT', async () => {
  const patchCalls: { path: string; body: unknown }[] = [];
  const fakeApi = async (method: string, path: string, body?: unknown) => {
    if (method === 'PATCH') {
      patchCalls.push({ path, body });
      return { data: {} };
    }
    if (method === 'GET' && path.includes('appInfos')) {
      return { data: [{ id: 'ai42', relationships: {} }], included: [] };
    }
    return { data: [] };
  };

  await setCategories({ ascApi: fakeApi, appId: '6836653723', categories: VALID_CATS, apply: true });
  assert.equal(patchCalls.length, 1, 'exactly one PATCH must be made');
  const [call] = patchCalls;
  assert.match(call.path, /\/v1\/appInfos\/ai42$/);
  const bd = (call.body as any).data;
  assert.equal(bd.type, 'appInfos');
  assert.equal(bd.id, 'ai42');
  assert.deepEqual(bd.relationships.primaryCategory, { data: { type: 'appCategories', id: 'GAMES' } });
  assert.deepEqual(bd.relationships.primarySubcategoryOne, { data: { type: 'appCategories', id: 'GAMES_TRIVIA' } });
  assert.deepEqual(bd.relationships.secondaryCategory, { data: { type: 'appCategories', id: 'ENTERTAINMENT' } });
});

// --- dry run: no writes ---

test('setCategories: dry run makes no PATCH calls', async () => {
  const patchCalls: string[] = [];
  const fakeApi = async (method: string, path: string) => {
    if (method === 'PATCH') patchCalls.push(path);
    if (method === 'GET' && path.includes('appInfos')) return { data: [{ id: 'ai1', relationships: {} }], included: [] };
    return { data: [] };
  };
  const result = await setCategories({ ascApi: fakeApi, appId: '123', categories: VALID_CATS, apply: false });
  assert.equal(patchCalls.length, 0);
  assert.equal(result.applied, false);
});

// --- idempotent second run ---

test('setCategories: idempotent — second PATCH has same body', async () => {
  const bodies: unknown[] = [];
  const fakeApi = async (method: string, path: string, body?: unknown) => {
    if (method === 'PATCH') bodies.push(body);
    if (method === 'GET') return { data: [{ id: 'ai1', relationships: {} }], included: [] };
    return { data: {} };
  };
  await setCategories({ ascApi: fakeApi, appId: '123', categories: VALID_CATS, apply: true });
  await setCategories({ ascApi: fakeApi, appId: '123', categories: VALID_CATS, apply: true });
  assert.equal(bodies.length, 2);
  assert.deepEqual(bodies[0], bodies[1], 'both PATCHes must have identical bodies');
});

// --- listing-final.json has correct categories ---

test('listing-final.json: categories section has GAMES primary, GAMES_TRIVIA sub, ENTERTAINMENT secondary', () => {
  const listing = JSON.parse(readFileSync('store/ios/listing-final.json', 'utf8'));
  const cats = listing.categories;
  assert.ok(cats, 'categories section must exist');
  assert.equal(cats.primaryCategoryId, 'GAMES');
  assert.equal(cats.primarySubcategoryOneId, 'GAMES_TRIVIA');
  assert.equal(cats.secondaryCategoryId, 'ENTERTAINMENT');
  assert.equal(cats.primarySubcategoryTwoId, null);
});

test('listing-final.json: categories.approved is false (pending Tim review)', () => {
  const listing = JSON.parse(readFileSync('store/ios/listing-final.json', 'utf8'));
  assert.equal(listing.categories.approved, false,
    'categories.approved must be false until Tim sets it; prevents accidental apply');
});

// --- CLI validation ---

function runCli(args: string[], extraEnv: Record<string, string> = {}) {
  return spawnSync(process.execPath, ['scripts/asc-categories.mjs', ...args], {
    env: {
      PATH: process.env.PATH ?? '',
      ASC_KEY_ID: 'K',
      ASC_ISSUER_ID: 'I',
      ASC_PRIVATE_KEY: pem,
      ...extraEnv,
    } as unknown as NodeJS.ProcessEnv,
    encoding: 'utf8',
  });
}

test('CLI: exits non-zero with unknown command', () => {
  const r = runCli(['bad-command']);
  assert.notEqual(r.status, 0);
});

test('CLI: set-categories exits non-zero without --app', () => {
  const r = runCli(['set-categories']);
  assert.notEqual(r.status, 0);
  assert.ok(r.stderr.includes('--app') || r.stderr.includes('numeric'), `stderr: ${r.stderr}`);
});

test('CLI: set-categories exits non-zero with non-numeric --app', () => {
  const r = runCli(['set-categories', '--app', 'not-a-number']);
  assert.notEqual(r.status, 0);
});

// --- Security ---

test('script: does not reference reviewSubmissions or pricing paths', () => {
  const src = readFileSync('scripts/asc-categories.mjs', 'utf8');
  assert.ok(!src.includes('reviewSubmissions'), 'must not reference reviewSubmissions');
  assert.ok(!src.includes('/v1/appPriceTiers') && !src.includes('pricing'), 'must not touch pricing');
  assert.ok(!src.includes('madeForKids'), 'must not touch Kids Category flag');
});

test('list command: URL includes exists[parent]=false to exclude subcategories', () => {
  const src = readFileSync('scripts/asc-categories.mjs', 'utf8');
  assert.ok(
    src.includes('exists[parent]=false'),
    'list command must send exists[parent]=false so ASC returns only top-level categories',
  );
});

test('setCategories: initial GET uses filter[platform]=IOS, not limit=1', () => {
  const src = readFileSync('scripts/asc-categories.mjs', 'utf8');
  assert.ok(
    src.includes('filter[platform]=IOS'),
    'set-categories fetch must include filter[platform]=IOS to avoid touching non-iOS records',
  );
  assert.ok(
    !src.includes('/appInfos?limit=1'),
    'set-categories must not use limit=1 (arbitrary record selection)',
  );
});

test('setCategories: picks editable-state record over arbitrary first on multi-record response', async () => {
  const getCalls: string[] = [];
  const liveRecord = { id: 'ai-live', attributes: { appStoreState: 'READY_FOR_SALE' }, relationships: {} };
  const editRecord = { id: 'ai-edit', attributes: { appStoreState: 'PREPARE_FOR_SUBMISSION' }, relationships: {} };
  const patchPaths: string[] = [];
  const fakeApi = async (method: string, path: string, body?: unknown) => {
    if (method === 'GET' && path.includes('appInfos')) {
      getCalls.push(path);
      return { data: [liveRecord, editRecord], included: [] };
    }
    if (method === 'PATCH') { patchPaths.push(path); return { data: {} }; }
    return { data: [] };
  };
  await setCategories({ ascApi: fakeApi, appId: '999', categories: VALID_CATS, apply: true });
  assert.equal(patchPaths.length, 1);
  assert.ok(patchPaths[0].includes('ai-edit'), `should PATCH the editable record, got: ${patchPaths[0]}`);
});

// --- Workflow sanity ---

test('apple-categories.yml: manual only, apple-ops env, actor guard, dry run default', () => {
  const wf = readFileSync('.github/workflows/apple-categories.yml', 'utf8');
  assert.ok(wf.includes('environment: apple-ops'), 'must use apple-ops environment');
  assert.ok(wf.includes("github.actor == 'timfong888'"), 'must have actor guard');
  assert.ok(wf.includes('default: false'), 'apply must default to false');
  assert.match(wf, /workflow_dispatch:/);
  assert.ok(!wf.includes('reviewSubmissions'), 'must not reference reviewSubmissions');
  assert.ok(!wf.includes('push:') && !wf.includes('pull_request:') && !wf.includes('schedule:'));
  assert.ok(wf.includes('list'), 'must have list action');
  assert.ok(wf.includes('set-categories'), 'must have set-categories action');
  assert.ok(wf.includes('list-subcategories'), 'must have list-subcategories action');
});
