import { test } from 'node:test';
import assert from 'node:assert/strict';
import { restoreResultMessage } from '../../lib/settings-restore';

// These tests fail if lib/settings-restore.ts (added with the Settings restore
// button) does not exist, acting as a regression guard for the feature.

test('shows purchase count when entitlements are present', () => {
  assert.equal(restoreResultMessage(['cat_high-life', 'cat_moral-compass']), 'Restored 2 purchase(s)');
});

test('shows single purchase when one entitlement is present', () => {
  assert.equal(restoreResultMessage(['premium_all']), 'Restored 1 purchase(s)');
});

test('shows nothing-to-restore when no entitlements are returned', () => {
  assert.equal(restoreResultMessage([]), 'Nothing to restore');
});
