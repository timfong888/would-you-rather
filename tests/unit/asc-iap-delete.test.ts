import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
// @ts-ignore: plain .mjs script
import { normalizePem, loadIdsFile, checkAllowlistMatch } from '../../scripts/asc-iap-delete.mjs';

// ── normalizePem ──────────────────────────────────────────────────────────────

test('normalizePem: passthrough for already-formatted PEM with real newlines', () => {
  const pem = '-----BEGIN PRIVATE KEY-----\naGVsbG8=\n-----END PRIVATE KEY-----';
  assert.equal(normalizePem(pem), pem);
});

test('normalizePem: converts literal \\n escape sequences to newlines', () => {
  const pem = '-----BEGIN PRIVATE KEY-----\\naGVsbG8=\\n-----END PRIVATE KEY-----';
  const result = normalizePem(pem);
  assert.ok(result.includes('\n'), 'should contain real newlines');
  assert.ok(!result.includes('\\n'), 'should not contain literal \\n');
});

test('normalizePem: wraps body at 64 chars for single-line PEM', () => {
  const body64 = 'A'.repeat(128); // 128 base64 chars — needs 2 lines of 64
  const pem = `-----BEGIN PRIVATE KEY-----${body64}-----END PRIVATE KEY-----`;
  const result = normalizePem(pem);
  const lines = result.split('\n');
  assert.equal(lines[0], '-----BEGIN PRIVATE KEY-----');
  assert.equal(lines[1].length, 64);
  assert.equal(lines[2].length, 64);
  assert.equal(lines[3], '-----END PRIVATE KEY-----');
});

test('normalizePem: handles single-line PEM with non-multiple-of-64 body', () => {
  const body = 'A'.repeat(70); // 70 chars — first line 64, second line 6
  const pem = `-----BEGIN PRIVATE KEY-----${body}-----END PRIVATE KEY-----`;
  const result = normalizePem(pem);
  const lines = result.split('\n');
  assert.equal(lines[1].length, 64);
  assert.equal(lines[2].length, 6);
});

test('normalizePem: passthrough for unrecognized format (no PEM markers)', () => {
  const pem = 'not-a-pem';
  assert.equal(normalizePem(pem), pem);
});

// ── loadIdsFile ───────────────────────────────────────────────────────────────

function withTempFile(content: string, fn: (path: string) => void) {
  const dir = mkdtempSync(join(tmpdir(), 'asc-delete-test-'));
  const path = join(dir, 'ids.json');
  try {
    writeFileSync(path, content);
    fn(path);
  } finally {
    rmSync(dir, { recursive: true });
  }
}

test('loadIdsFile: returns a Set from a JSON array', () => {
  withTempFile('["foo","bar","baz"]', (p) => {
    const ids = loadIdsFile(p);
    assert.ok(ids instanceof Set);
    assert.equal(ids.size, 3);
    assert.ok(ids.has('foo'));
    assert.ok(ids.has('bar'));
  });
});

test('loadIdsFile: empty array returns empty Set', () => {
  withTempFile('[]', (p) => {
    assert.equal(loadIdsFile(p).size, 0);
  });
});

test('loadIdsFile: throws on non-array JSON', () => {
  withTempFile('{"ids": ["foo"]}', (p) => {
    assert.throws(() => loadIdsFile(p), /JSON array/);
  });
});

test('loadIdsFile: throws when array contains non-string elements', () => {
  withTempFile('["foo", 42]', (p) => {
    assert.throws(() => loadIdsFile(p), /strings/);
  });
});

// ── checkAllowlistMatch ───────────────────────────────────────────────────────

function makeAscRecord(productId: string, state = 'MISSING_METADATA') {
  return { id: `id-${productId}`, attributes: { productId, state } };
}

test('checkAllowlistMatch ids-file mode: exact match returns empty missing/unexpected', () => {
  const all = [makeAscRecord('com.app.a'), makeAscRecord('com.app.b')];
  const allowlist = new Set(['com.app.a', 'com.app.b']);
  const { matched, missingFromAsc, unexpected } = checkAllowlistMatch(all, allowlist, 'ids-file');
  assert.equal(matched.length, 2);
  assert.equal(missingFromAsc.length, 0);
  assert.equal(unexpected.length, 0);
});

test('checkAllowlistMatch ids-file mode: ID in file missing from ASC → missingFromAsc', () => {
  const all = [makeAscRecord('com.app.a')]; // com.app.b absent
  const allowlist = new Set(['com.app.a', 'com.app.b']);
  const { missingFromAsc } = checkAllowlistMatch(all, allowlist, 'ids-file');
  assert.deepEqual(missingFromAsc, ['com.app.b']);
});

test('checkAllowlistMatch ids-file mode: unrelated _2 product in ASC is not unexpected', () => {
  const all = [makeAscRecord('com.app.a'), makeAscRecord('wyr_unlock_foo_2')];
  const allowlist = new Set(['com.app.a']);
  const { unexpected } = checkAllowlistMatch(all, allowlist, 'ids-file');
  assert.equal(unexpected.length, 0, 'ids-file mode must not flag unrelated _2 products');
});

test('checkAllowlistMatch wyr-default mode: _2 product not in allowlist → unexpected', () => {
  const all = [makeAscRecord('wyr_unlock_foo_2'), makeAscRecord('wyr_unlock_bar_2')];
  const allowlist = new Set(['wyr_unlock_foo_2']); // bar_2 not in allowlist
  const { unexpected } = checkAllowlistMatch(all, allowlist, 'wyr-default');
  assert.equal(unexpected.length, 1);
  assert.equal(unexpected[0].attributes?.productId, 'wyr_unlock_bar_2');
});

test('checkAllowlistMatch wyr-default mode: all _2 in allowlist → no unexpected', () => {
  const all = [makeAscRecord('wyr_unlock_foo_2'), makeAscRecord('wyr_unlock_bar_2')];
  const allowlist = new Set(['wyr_unlock_foo_2', 'wyr_unlock_bar_2']);
  const { unexpected } = checkAllowlistMatch(all, allowlist, 'wyr-default');
  assert.equal(unexpected.length, 0);
});

test('checkAllowlistMatch: matched contains only ASC records whose productId is in allowlist', () => {
  const all = [
    makeAscRecord('com.app.a'),
    makeAscRecord('com.app.b'),
    makeAscRecord('com.app.c'), // not in allowlist
  ];
  const allowlist = new Set(['com.app.a', 'com.app.b']);
  const { matched } = checkAllowlistMatch(all, allowlist, 'ids-file');
  assert.equal(matched.length, 2);
  assert.ok(matched.every((r) => allowlist.has(r.attributes.productId)));
});
