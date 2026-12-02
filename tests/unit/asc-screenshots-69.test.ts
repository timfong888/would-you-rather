import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();

// Cleanup temp dirs on exit.
const _tempDirs: string[] = [];
process.on('exit', () => { for (const d of _tempDirs) { try { rmSync(d, { recursive: true }); } catch {} } });

// --- pngDimensions helper (inlined to avoid ESM import) ---

function pngDimensions(buf: Buffer): { width: number; height: number } | null {
  if (buf.length < 24) return null;
  if (buf[0] !== 0x89 || buf[1] !== 0x50 || buf[2] !== 0x4e || buf[3] !== 0x47) return null;
  const w = (buf[16] << 24 | buf[17] << 16 | buf[18] << 8 | buf[19]) >>> 0;
  const h = (buf[20] << 24 | buf[21] << 16 | buf[22] << 8 | buf[23]) >>> 0;
  return { width: w, height: h };
}

function makePngBuf(w: number, h: number): Buffer {
  // Minimal PNG: signature + IHDR (w, h, 8-bit RGB) + empty IDAT + IEND
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(w, 0);
  ihdrData.writeUInt32BE(h, 4);
  ihdrData[8] = 8;  // bit depth
  ihdrData[9] = 2;  // color type: RGB
  const ihdrCrc = Buffer.from([0, 0, 0, 0]); // skip real CRC for test purposes
  const ihdr = Buffer.concat([
    Buffer.from([0, 0, 0, 13]),
    Buffer.from('IHDR'),
    ihdrData,
    ihdrCrc,
  ]);
  return Buffer.concat([sig, ihdr]);
}

// --- pngDimensions unit tests ---

test('pngDimensions: returns null for non-PNG', () => {
  assert.equal(pngDimensions(Buffer.from('not a png')), null);
});

test('pngDimensions: returns null for short buffer', () => {
  assert.equal(pngDimensions(Buffer.alloc(10)), null);
});

test('pngDimensions: reads 1320×2868 from a valid PNG header', () => {
  const buf = makePngBuf(1320, 2868);
  const dims = pngDimensions(buf);
  assert.deepEqual(dims, { width: 1320, height: 2868 });
});

test('pngDimensions: reads arbitrary dimensions correctly', () => {
  assert.deepEqual(pngDimensions(makePngBuf(100, 200)), { width: 100, height: 200 });
});

// --- Dry-run integration tests ---

function dryRunResult(extraEnv: Record<string, string> = {}) {
  return spawnSync(
    process.execPath,
    ['scripts/asc-screenshots-69.mjs'],
    {
      env: {
        PATH: process.env.PATH ?? '',
        ASC_KEY_ID: 'K',
        ASC_ISSUER_ID: 'I',
        ASC_PRIVATE_KEY: pem,
        APP_ID: '6836653723',
        APPLY: 'false',
        ...extraEnv,
      } as unknown as NodeJS.ProcessEnv,
      encoding: 'utf8',
    },
  );
}

test('dry-run: exits 0', () => {
  const r = dryRunResult();
  assert.equal(r.status, 0, `Script failed:\nSTDERR: ${r.stderr}\nSTDOUT: ${r.stdout}`);
});

test('dry-run: prints DRY RUN marker', () => {
  const r = dryRunResult();
  assert.ok(r.stdout.includes('DRY RUN'), `stdout: ${r.stdout}`);
});

test('dry-run: reports 6 files', () => {
  const r = dryRunResult();
  const fileLines = r.stdout.split('\n').filter(l => l.trim().match(/^\d{2}-.*\.png/));
  assert.equal(fileLines.length, 6, `Expected 6 file lines; stdout:\n${r.stdout}`);
});

test('dry-run: reports correct target set APP_IPHONE_69', () => {
  const r = dryRunResult();
  assert.ok(r.stdout.includes('APP_IPHONE_69'), `stdout: ${r.stdout}`);
});

test('dry-run: reports 1320x2868 dimensions', () => {
  const r = dryRunResult();
  assert.ok(r.stdout.includes('1320') && r.stdout.includes('2868'), `stdout: ${r.stdout}`);
});

test('dry-run: all 6 files show byte sizes', () => {
  const r = dryRunResult();
  const bytesMatches = r.stdout.match(/\d+ bytes/g) ?? [];
  assert.ok(bytesMatches.length >= 6, `Expected ≥6 byte size entries; stdout:\n${r.stdout}`);
});

// REGRESSION: dry-run must never reference submit paths.
test('dry-run: stdout does not reference reviewSubmissions', () => {
  const r = dryRunResult();
  assert.ok(!r.stdout.includes('reviewSubmissions'), `stdout must not reference reviewSubmissions`);
});

// --- Input validation tests ---

test('validation: exits non-zero when APP_ID is missing', () => {
  const r = spawnSync(
    process.execPath,
    ['scripts/asc-screenshots-69.mjs'],
    {
      env: { PATH: process.env.PATH ?? '', ASC_KEY_ID: 'K', ASC_ISSUER_ID: 'I', ASC_PRIVATE_KEY: pem, APPLY: 'false' } as unknown as NodeJS.ProcessEnv,
      encoding: 'utf8',
    },
  );
  assert.notEqual(r.status, 0);
});

test('validation: exits non-zero when APP_ID is non-numeric', () => {
  const r = dryRunResult({ APP_ID: 'not-a-number' });
  assert.notEqual(r.status, 0);
  assert.ok(r.stderr.includes('numeric'), `stderr: ${r.stderr}`);
});

// --- REGRESSION: sourceFileChecksum must be hex, not base64 ---

test('sourceFileChecksum: hex and base64 encodings of the same MD5 differ', () => {
  // If the script uses base64 instead of hex, Apple rejects the commit with a checksum mismatch.
  const { createHash } = require('node:crypto');
  const data = Buffer.from('test-screenshot-bytes');
  const hexMd5 = createHash('md5').update(data).digest('hex');
  const b64Md5 = createHash('md5').update(data).digest('base64');
  assert.notEqual(hexMd5, b64Md5, 'hex and base64 MD5 must differ');
  // hex MD5 is exactly 32 lowercase hex chars; base64 MD5 is 24 chars ending in =
  assert.match(hexMd5, /^[0-9a-f]{32}$/, 'hex MD5 must be 32 lowercase hex chars');
  assert.match(b64Md5, /^[A-Za-z0-9+/]{22}==$/, 'base64 MD5 must be 24-char base64 ending ==');
});

test('sourceFileChecksum: script passes hex md5 as sourceFileChecksum', () => {
  const { readFileSync } = require('node:fs');
  const src = readFileSync('scripts/asc-screenshots-69.mjs', 'utf8');
  // The whole-file MD5 line must use 'hex'. Find the line that sets `const md5`.
  const md5Line = src.split('\n').find((l: string) => l.includes('const md5 =') && l.includes('digest('));
  assert.ok(md5Line, 'script must have a const md5 = ... line');
  assert.ok(md5Line.includes("digest('hex')"), `sourceFileChecksum must use hex; found: ${md5Line}`);
  assert.ok(!md5Line.includes("digest('base64')"), `sourceFileChecksum must not use base64; found: ${md5Line}`);
});

test('sourceFileChecksum: Content-MD5 header still uses base64 (per-part)', () => {
  const { readFileSync } = require('node:fs');
  const src = readFileSync('scripts/asc-screenshots-69.mjs', 'utf8');
  // Content-MD5 header is base64 per RFC 1864; only sourceFileChecksum is hex.
  assert.ok(src.includes("digest('base64')"), 'Content-MD5 must still use base64 digest');
});

// --- REGRESSION: PUT error must not leak presigned URL ---

test('PUT error message: format does not contain the upload URL', () => {
  // The error thrown on upload failure must print only the operation index + status,
  // never the presigned URL (which carries temporary credentials).
  const { readFileSync } = require('node:fs');
  const src = readFileSync('scripts/asc-screenshots-69.mjs', 'utf8');
  const errorLine = src.split('\n').find((l: string) => l.includes('upRes.ok') && l.includes('throw'));
  assert.ok(errorLine, 'upload error throw line must exist');
  assert.ok(!errorLine.includes('op.url'), 'error message must not include op.url (presigned URL)');
  assert.ok(errorLine.includes('indexOf(op)') || errorLine.includes('part '), 'error message must include operation index');
});

// --- Workflow environment test ---

test('apple-screenshots-69.yml uses apple-ops environment with actor guard', () => {
  const { readFileSync } = require('node:fs');
  const text = readFileSync('.github/workflows/apple-screenshots-69.yml', 'utf8');
  assert.ok(text.includes('environment: apple-ops'), 'must use apple-ops environment');
  assert.ok(text.includes("github.actor == 'timfong888'"), 'must have actor guard');
  assert.ok(text.includes('secrets.ASC_PRIVATE_KEY'), 'must reference ASC_PRIVATE_KEY');
  assert.ok(!text.includes('/v1/reviewSubmissions'), 'must not reference /v1/reviewSubmissions API path');
});

// --- Replace mode and read-back tests ---

// @ts-ignore ESM import
import { readScreenshotSet, deleteAllScreenshots, pollUntilComplete, findOrCreateScreenshotSet } from '../../scripts/asc-screenshots-69.mjs';

test('readScreenshotSet: calls GET with correct path and maps fields', async () => {
  const calls: string[] = [];
  const fakeApi = async (method: string, path: string) => {
    calls.push(`${method} ${path}`);
    return {
      data: [{
        id: 's1',
        attributes: { fileName: '01-welcome.png', assetDeliveryState: { state: 'COMPLETE' }, sourceFileChecksum: 'abc123' },
      }],
    };
  };
  const shots = await readScreenshotSet(fakeApi, 'set42');
  assert.equal(calls.length, 1);
  assert.ok(calls[0].includes('/v1/appScreenshotSets/set42/appScreenshots'), `path: ${calls[0]}`);
  assert.ok(calls[0].includes('fileName'), 'must request fileName field');
  assert.ok(calls[0].includes('assetDeliveryState'), 'must request assetDeliveryState field');
  assert.ok(calls[0].includes('sourceFileChecksum'), 'must request sourceFileChecksum field');
  assert.equal(shots.length, 1);
  assert.equal(shots[0].fileName, '01-welcome.png');
  assert.equal(shots[0].state, 'COMPLETE');
  assert.equal(shots[0].checksum, 'abc123');
});

test('deleteAllScreenshots: calls DELETE for each screenshot id', async () => {
  const calls: { method: string; path: string }[] = [];
  const fakeApi = async (method: string, path: string) => {
    calls.push({ method, path });
    if (method === 'GET') return {
      data: [
        { id: 's1', attributes: { fileName: 'a.png', assetDeliveryState: { state: 'COMPLETE' }, sourceFileChecksum: null } },
        { id: 's2', attributes: { fileName: 'b.png', assetDeliveryState: { state: 'COMPLETE' }, sourceFileChecksum: null } },
      ],
    };
    return null;
  };
  const count = await deleteAllScreenshots(fakeApi, 'set42');
  assert.equal(count, 2);
  const deletes = calls.filter((c) => c.method === 'DELETE');
  assert.equal(deletes.length, 2);
  assert.ok(deletes.some((c) => c.path.includes('/v1/appScreenshots/s1')));
  assert.ok(deletes.some((c) => c.path.includes('/v1/appScreenshots/s2')));
});

test('deleteAllScreenshots: idempotent — empty set returns 0', async () => {
  const fakeApi = async (method: string) => {
    if (method === 'GET') return { data: [] };
    return null;
  };
  const count = await deleteAllScreenshots(fakeApi, 'empty-set');
  assert.equal(count, 0);
});

test('deleteAllScreenshots: 404 on DELETE is treated as already-deleted, not an error', async () => {
  const fakeApi = async (method: string, path: string) => {
    if (method === 'GET') return { data: [{ id: 's1', attributes: { fileName: 'shot.png', assetDeliveryState: { state: 'COMPLETE' }, sourceFileChecksum: 'abc' } }] };
    if (method === 'DELETE') throw new Error(`DELETE ${path} → 404: not found`);
    return null;
  };
  await assert.doesNotReject(() => deleteAllScreenshots(fakeApi, 'set1'), '404 must not throw');
});

test('dry-run with REPLACE=true still makes no API calls', () => {
  const r = dryRunResult({ REPLACE: 'true' });
  assert.equal(r.status, 0, `Script failed:\n${r.stderr}\n${r.stdout}`);
  assert.ok(r.stdout.includes('DRY RUN'), 'must still print DRY RUN');
});

test('dry-run with REPLACE=true prints replace mode note', () => {
  const r = dryRunResult({ REPLACE: 'true' });
  assert.ok(r.stdout.includes('REPLACE'), `stdout must mention REPLACE; got: ${r.stdout}`);
});

test('readScreenshotSet: state is null (not [object Object]) when assetDeliveryState has no .state', async () => {
  const fakeApi = async () => ({
    data: [{
      id: 's1',
      attributes: { fileName: 'shot.png', assetDeliveryState: { errors: [], warnings: [] }, sourceFileChecksum: null },
    }],
  });
  const shots = await readScreenshotSet(fakeApi, 'set1');
  assert.equal(shots[0].state, null, `state must be null when .state is missing; got: ${shots[0].state}`);
});

test('pollUntilComplete: resolves when all uploaded ids reach COMPLETE', async () => {
  const fakeApi = async () => ({
    data: [
      { id: 's1', attributes: { fileName: 'a.png', assetDeliveryState: { state: 'COMPLETE' }, sourceFileChecksum: 'x' } },
      { id: 's2', attributes: { fileName: 'b.png', assetDeliveryState: { state: 'COMPLETE' }, sourceFileChecksum: 'y' } },
    ],
  });
  await assert.doesNotReject(() => pollUntilComplete(fakeApi, 'set1', ['s1', 's2'], { pollMs: 1, timeoutMs: 1000 }));
});

test('pollUntilComplete: rejects when any screenshot reaches FAILED', async () => {
  const fakeApi = async () => ({
    data: [
      { id: 's1', attributes: { fileName: 'a.png', assetDeliveryState: { state: 'FAILED' }, sourceFileChecksum: null } },
    ],
  });
  await assert.rejects(
    () => pollUntilComplete(fakeApi, 'set1', ['s1'], { pollMs: 1, timeoutMs: 1000 }),
    /FAILED/,
  );
});

test('pollUntilComplete: rejects with timeout error when COMPLETE not reached in time', async () => {
  let call = 0;
  const fakeApi = async () => {
    call++;
    return {
      data: [{ id: 's1', attributes: { fileName: 'a.png', assetDeliveryState: { state: 'PROCESSING' }, sourceFileChecksum: null } }],
    };
  };
  await assert.rejects(
    () => pollUntilComplete(fakeApi, 'set1', ['s1'], { pollMs: 1, timeoutMs: 10 }),
    /Timed out/,
  );
  assert.ok(call >= 1, 'must have made at least one API call');
});

test('apple-screenshots-69.yml: has replace input and passes REPLACE env var', () => {
  const { readFileSync } = require('node:fs');
  const text = readFileSync('.github/workflows/apple-screenshots-69.yml', 'utf8');
  assert.ok(text.includes('replace:'), 'workflow must have replace input');
  assert.ok(text.includes('REPLACE:'), 'workflow must pass REPLACE env var to script');
  assert.ok(text.match(/default: false[\s\S]*?replace:/m) || text.match(/replace:[\s\S]*?default: false/m),
    'replace must default to false');
});

// --- findOrCreateScreenshotSet: localization hop tests ---

function makeFindOrCreateApi({ locId = 'loc1', setId = 'set1', hasExistingSet = true } = {}) {
  const calls: Array<{ method: string; path: string; body?: unknown }> = [];
  const api = async (method: string, path: string, body?: unknown) => {
    calls.push({ method, path, body });
    if (/\/appStoreVersionLocalizations\?/.test(path) && method === 'GET') {
      return { data: [{ id: locId }] };
    }
    if (/\/appStoreVersionLocalizations\/[^/]+\/appScreenshotSets/.test(path) && method === 'GET') {
      return { data: hasExistingSet ? [{ id: setId }] : [] };
    }
    if (path === '/v1/appScreenshotSets' && method === 'POST') {
      return { data: { id: 'newset1' } };
    }
    throw new Error(`Unexpected API call: ${method} ${path}`);
  };
  return { calls, api };
}

test('findOrCreateScreenshotSet: GETs localization via appStoreVersionLocalizations, not appStoreVersions directly', async () => {
  const { calls, api } = makeFindOrCreateApi();
  await findOrCreateScreenshotSet(api, 'ver42');
  const paths = calls.map((c) => c.path.split('?')[0]);
  assert.ok(
    paths.some((p) => /\/appStoreVersions\/ver42\/appStoreVersionLocalizations$/.test(p)),
    `must GET appStoreVersionLocalizations; paths: ${paths.join(', ')}`,
  );
  assert.ok(
    !paths.some((p) => /\/appStoreVersions\/ver42\/appScreenshotSets$/.test(p)),
    `must NOT call appStoreVersions/{id}/appScreenshotSets directly (returns 404 PATH_ERROR); paths: ${paths.join(', ')}`,
  );
});

test('findOrCreateScreenshotSet: filters localization by locale=en-US', async () => {
  const { calls, api } = makeFindOrCreateApi();
  await findOrCreateScreenshotSet(api, 'ver42');
  const locCall = calls.find((c) => /\/appStoreVersionLocalizations\?/.test(c.path));
  assert.ok(locCall, 'must call appStoreVersionLocalizations endpoint');
  assert.ok(
    /filter\[locale\]=en-US/.test(locCall.path),
    `localization GET must include filter[locale]=en-US; got: ${locCall.path}`,
  );
});

test('findOrCreateScreenshotSet: returns existing set id when already present', async () => {
  const { api } = makeFindOrCreateApi({ setId: 'existing42', hasExistingSet: true });
  const result = await findOrCreateScreenshotSet(api, 'ver1');
  assert.equal(result.setId, 'existing42');
  assert.equal(result.created, false);
});

test('findOrCreateScreenshotSet: creates set via appStoreVersionLocalization relationship when none exists', async () => {
  const { calls, api } = makeFindOrCreateApi({ hasExistingSet: false });
  const result = await findOrCreateScreenshotSet(api, 'ver1');
  assert.equal(result.setId, 'newset1');
  assert.equal(result.created, true);
  const postCall = calls.find((c) => c.method === 'POST' && c.path === '/v1/appScreenshotSets');
  assert.ok(postCall, 'must POST to /v1/appScreenshotSets');
  const rel = (postCall!.body as any)?.data?.relationships;
  assert.ok(rel?.appStoreVersionLocalization, 'POST body must use appStoreVersionLocalization relationship');
  assert.ok(!rel?.appStoreVersion, 'POST body must NOT use appStoreVersion relationship (wrong path)');
});
