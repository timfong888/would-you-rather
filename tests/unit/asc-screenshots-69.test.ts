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

// Create a self-contained temp directory with 6 minimal valid 1320×2868 PNGs so
// dry-run tests do not depend on files committed to the repo.  The dir lives
// inside store/ios/screenshots/ so it passes the script's repo-root safety check.
function setupTestScreenshots(): string {
  const dir = mkdtempSync(join(process.cwd(), 'store', 'ios', 'screenshots', 'test-'));
  _tempDirs.push(dir);
  for (const name of ['01-question', '02-share', '03-match', '04-categories', '05-kids', '06-paywall']) {
    writeFileSync(join(dir, `${name}.png`), makePngBuf(1320, 2868));
  }
  return dir;
}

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
        SCREENSHOT_DIR: setupTestScreenshots(),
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
