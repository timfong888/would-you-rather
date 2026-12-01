import { test } from 'node:test';
import assert from 'node:assert/strict';
// @ts-ignore plain .mjs module
import { diffField, diffListing, APP_INFO_FIELDS, VERSION_FIELDS } from '../../scripts/lib/ascListing.mjs';

// --- diffField ---

test('match when live equals repo', () => {
  const r = diffField('name', 'Foo', 'Foo');
  assert.equal(r.status, 'match');
  assert.equal(r.chars, 3);
  assert.equal(r.liveValue, null);
});

test('differs when values differ: shows live value', () => {
  const r = diffField('name', 'New Name', 'Old Name');
  assert.equal(r.status, 'differs');
  assert.equal(r.chars, 8);
  assert.equal(r.liveValue, 'New Name');
});

test('empty in Apple when live is empty string', () => {
  const r = diffField('subtitle', '', 'Old subtitle');
  assert.equal(r.status, 'empty in Apple');
  assert.equal(r.chars, 0);
  assert.equal(r.liveValue, null);
});

test('empty in Apple when live is null', () => {
  const r = diffField('subtitle', null, 'Something');
  assert.equal(r.status, 'empty in Apple');
});

test('empty in Apple when live is undefined', () => {
  const r = diffField('subtitle', undefined, 'Something');
  assert.equal(r.status, 'empty in Apple');
});

test('shows live when repo has no value (empty string)', () => {
  const r = diffField('marketingUrl', 'https://example.com', '');
  assert.equal(r.status, 'differs');
  assert.equal(r.liveValue, 'https://example.com');
});

test('shows live when repo has no value (undefined)', () => {
  const r = diffField('supportUrl', 'https://example.com/support', undefined);
  assert.equal(r.status, 'differs');
  assert.equal(r.liveValue, 'https://example.com/support');
});

test('chars reflects live length, not repo length', () => {
  const r = diffField('description', 'short', 'much longer value here');
  assert.equal(r.chars, 5);
});

// --- diffListing ---

const FULL_LIVE = {
  appInfo: { name: 'App Name', subtitle: 'A subtitle', privacyPolicyUrl: 'https://p.example.com/privacy' },
  version: {
    copyright: '2026 Corp',
    description: 'Full description text',
    keywords: 'game,fun,party',
    promotionalText: 'Try it now',
    supportUrl: 'https://p.example.com/support',
    marketingUrl: 'https://p.example.com',
    whatsNew: 'Bug fixes',
  },
};

test('diffListing returns all 10 fields', () => {
  const repo = structuredClone(FULL_LIVE);
  const rows = diffListing(FULL_LIVE, repo);
  // 3 appInfo + 1 copyright + 6 version fields
  assert.equal(rows.length, APP_INFO_FIELDS.length + 1 + VERSION_FIELDS.length);
  assert.equal(rows.length, 10);
});

test('diffListing all match when live equals repo', () => {
  const repo = structuredClone(FULL_LIVE);
  const rows = diffListing(FULL_LIVE, repo);
  assert.ok(rows.every(r => r.status === 'match'), rows.filter(r => r.status !== 'match').map(r => r.field).join(', '));
});

test('diffListing detects single mismatch', () => {
  const repo = {
    ...structuredClone(FULL_LIVE),
    appInfo: { ...FULL_LIVE.appInfo, name: 'Old Name' },
  };
  const rows = diffListing(FULL_LIVE, repo);
  const name = rows.find(r => r.field === 'name');
  assert.equal(name?.status, 'differs');
  assert.equal(name?.liveValue, 'App Name');
  assert.equal(rows.filter(r => r.status !== 'match').length, 1);
});

test('diffListing detects empty-in-Apple fields', () => {
  const live = {
    appInfo: { name: '', subtitle: '', privacyPolicyUrl: '' },
    version: { copyright: '', description: '', keywords: '', promotionalText: '', supportUrl: '', marketingUrl: '', whatsNew: '' },
  };
  const rows = diffListing(live, FULL_LIVE);
  assert.ok(rows.every(r => r.status === 'empty in Apple'));
});

test('diffListing copyright is included', () => {
  const repo = structuredClone(FULL_LIVE);
  (repo.version as any).copyright = 'Different year';
  const rows = diffListing(FULL_LIVE, repo);
  const copy = rows.find(r => r.field === 'copyright');
  assert.ok(copy, 'copyright row missing');
  assert.equal(copy!.status, 'differs');
  assert.equal(copy!.liveValue, '2026 Corp');
});

test('diffListing handles missing repo sections gracefully', () => {
  const rows = diffListing(FULL_LIVE, {});
  assert.equal(rows.length, 10);
  assert.ok(rows.every(r => r.status === 'differs' || r.status === 'empty in Apple'));
});
