/**
 * Acceptance tests for issue #529: buy on iPhone, play on watch.
 * https://github.com/timfong888/would-you-rather/issues/529
 *
 * Tim, 2026-12-12: accepted option 1 — buy on iPhone, play on watch.
 * #529 remains a gated review: no payments config, no implementation before Tim's review.
 * These tests are structural guards that prevent the wrong implementation.
 *
 * Run: tsx --test tests/unit/watch-entitlement.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const WATCH_DIR = 'targets/watch';
const ENTITLEMENT_VIEW = join(WATCH_DIR, 'EntitlementView.swift');

// --- AC-529-1: watch target does not contain StoreKit purchase code ---
//
// Option 1 (buy on iPhone) means the watch NEVER initiates a purchase.
// A StoreKit import in a watch file would implement option 2 (buy on watch),
// which was rejected and adds App Review risk.

test('AC-529-1: targets/watch/ exists (required before entitlement check)', () => {
  assert.ok(
    existsSync(WATCH_DIR),
    `${WATCH_DIR} not found — create the watch target first`
  );
});

test('AC-529-1: no watch target Swift file imports StoreKit for purchases', () => {
  assert.ok(existsSync(WATCH_DIR), `${WATCH_DIR} not found`);
  const swiftFiles = readdirSync(WATCH_DIR).filter((f) => f.endsWith('.swift'));
  assert.ok(swiftFiles.length > 0, `no Swift files found in ${WATCH_DIR}`);
  for (const f of swiftFiles) {
    const src = readFileSync(join(WATCH_DIR, f), 'utf8');
    assert.doesNotMatch(
      src,
      /import StoreKit|SKPayment|SKProduct[^I]|Purchase\(|\.purchase\(/,
      `${f} must not contain StoreKit purchase code — purchases happen on iPhone only (option 1)`
    );
  }
});

test('AC-529-1-negative: a watch file with StoreKit purchase code is caught', () => {
  const wrongImpl = `import StoreKit\nfunc buyCategory() { product.purchase() }`;
  assert.match(wrongImpl, /import StoreKit|SKPayment|SKProduct[^I]|Purchase\(|\.purchase\(/, 'stub correctly has StoreKit — our assertion catches it');
});

// --- AC-529-2: EntitlementView.swift exists (locked-category prompt) ---

test('AC-529-2: targets/watch/EntitlementView.swift exists', () => {
  assert.ok(
    existsSync(ENTITLEMENT_VIEW),
    `${ENTITLEMENT_VIEW} not found — create it; it must show a "Unlock on your iPhone" prompt`
  );
});

// --- AC-529-3: locked category shows "iPhone" unlock prompt, not a buy button ---

test('AC-529-3: EntitlementView shows an "iPhone" unlock prompt (not a "Buy" button)', () => {
  assert.ok(existsSync(ENTITLEMENT_VIEW), `${ENTITLEMENT_VIEW} not found`);
  const src = readFileSync(ENTITLEMENT_VIEW, 'utf8');
  assert.ok(
    src.includes('iPhone') || src.includes('iphone'),
    'EntitlementView must reference "iPhone" in the unlock prompt — the user unlocks on their phone, not on the watch'
  );
  assert.doesNotMatch(
    src,
    /"Buy"|"Purchase"|\.purchase\(|buyButton|purchaseButton/i,
    'EntitlementView must not contain a buy/purchase button — purchases are phone-only (option 1)'
  );
});

test('AC-529-3-negative: an EntitlementView with a Buy button is caught', () => {
  const wrongImpl = `Button("Buy for $1.99") { product.purchase() }`;
  assert.match(wrongImpl, /"Buy"|"Purchase"|\.purchase\(|buyButton|purchaseButton/i, 'stub correctly has a buy button — our assertion catches it');
});

// --- AC-529-4: entitlement sync — owned category unlocked after phone purchase ---
// This criterion requires a connectivity round-trip and cannot be tested in tsx --test.
// It is listed under "Questions" in the PR.
// A structural guard: the watch connectivity module must exist (covered by watch-target-setup.test.ts AC-531-2).
