import { test } from 'node:test';
import assert from 'node:assert/strict';
import { restoreResultMessage } from '../../lib/settings-restore';

// Unit tests for the result copy only. The Settings screen wiring (button,
// purchases.restore() call, entitlement application, progress, error and
// unavailable states) is guarded by settings-screen.test.ts.

test('shows purchase count when entitlements are present', () => {
  assert.equal(restoreResultMessage(['cat_high-life', 'cat_moral-compass']), 'Restored 2 purchase(s)');
});

test('shows single purchase when one entitlement is present', () => {
  assert.equal(restoreResultMessage(['premium_all']), 'Restored 1 purchase(s)');
});

test('shows nothing-to-restore when no entitlements are returned', () => {
  assert.equal(restoreResultMessage([]), 'Nothing to restore');
});
