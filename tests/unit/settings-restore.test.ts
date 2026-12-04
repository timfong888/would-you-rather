import { test } from 'node:test';
import assert from 'node:assert/strict';
import { restoreResultMessage, restoreRequiresGate } from '../../lib/settings-restore';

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

// Regression: Settings restore must pass the parental gate before calling
// purchases.restore(). This test fails if restoreRequiresGate() is removed
// or changed to return false (which would remove the gate for all entry paths).
test('restoreRequiresGate returns true (kids/family categories exist, gate must be shown)', () => {
  assert.equal(restoreRequiresGate(), true,
    'restoreRequiresGate() must return true — removing it bypasses the parental gate on Settings restore');
});
