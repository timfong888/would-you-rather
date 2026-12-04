// Regression guard for #443: Settings must keep a working "Restore purchases" control.
//
// The suite runs under tsx --test with no DOM or React renderer, so this inspects
// app/settings.tsx as source, the same technique as navigation.test.ts,
// purchase-errors.test.ts and safe-area.test.ts. A rendered Settings test with
// stubbed react-native / expo-router / context modules is tracked separately
// (see the backlog issue linked from PR #445).
//
// The checks are scoped to the handler body, so emptying handleRestorePurchases,
// dropping purchases.restore(), skipping applyEntitlements, or losing any of the
// four result states (restored / empty / unavailable / error) fails CI, not only
// deleting the button.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const src = readFileSync(join(process.cwd(), 'app/settings.tsx'), 'utf8');

/** The source of handleRestorePurchases, from its declaration to the closing `};`. */
function handlerBody(): string {
  const m = /const handleRestorePurchases = async \(\) => \{[\s\S]*?\n  \};/.exec(src);
  assert.ok(m, 'app/settings.tsx must define `const handleRestorePurchases = async () => { ... }`');
  return m[0];
}

/** The JSX of the PURCHASES section: from its header to the next section header. */
function purchasesSection(): string {
  const m = /<Text style=\{styles\.sectionHeader\}>PURCHASES<\/Text>[\s\S]*?(?=<Text style=\{styles\.sectionHeader\}>)/.exec(src);
  assert.ok(m, 'app/settings.tsx must render a PURCHASES section header');
  return m[0];
}

test('Settings renders a PURCHASES section with a Restore purchases button wired to the handler', () => {
  const section = purchasesSection();
  assert.match(section, /<Pressable[\s\S]*?onPress=\{handleRestorePurchases\}/, 'the Pressable must call handleRestorePurchases');
  assert.match(section, /accessibilityRole="button"/, 'the control must be announced as a button');
  assert.match(section, /accessibilityLabel="Restore purchases"/, 'the control must be labelled "Restore purchases"');
  assert.match(section, /<Text style=\{styles\.rowLabel\}>Restore purchases<\/Text>/, 'the visible label must read "Restore purchases"');
});

test('the button shows progress while restoring and is disabled against double taps', () => {
  const section = purchasesSection();
  assert.match(section, /disabled=\{restoring\}/, 'the Pressable must be disabled while restoring');
  assert.match(section, /restoring \? \(\s*<ActivityIndicator/, 'an ActivityIndicator must show while restoring');
  assert.match(handlerBody(), /if \(restoring\) return;/, 'the handler must ignore taps while a restore is in flight');
});

test('the handler calls the existing purchases.restore() path and applies the entitlements', () => {
  const body = handlerBody();
  assert.match(body, /const active = await purchases\.restore\(\);/, 'must await purchases.restore() (same path as app/unlock/[id].tsx)');
  assert.match(body, /applyEntitlements\(active\);/, 'must hand the active entitlements to UnlockedContext');
  assert.match(body, /setRestoreMsg\(restoreResultMessage\(active\)\);/, 'must show the restored / nothing-to-restore message');
  assert.match(src, /import \{[^}]*restoreResultMessage[^}]*\} from '@\/lib\/settings-restore';/, 'the message helper must come from lib/settings-restore');
  assert.match(body, /setRestoring\(true\);[\s\S]*finally \{\s*setRestoring\(false\);/, 'the spinner state must be set before the call and cleared in finally');
});

test('the handler reports and shows errors, and explains when purchases are unavailable', () => {
  const body = handlerBody();
  assert.match(body, /catch \(e\) \{[\s\S]*?reportError\(e, 'manual'\);/, 'a failed restore must be reported to error tracking');
  assert.match(body, /catch \(e\) \{[\s\S]*?setRestoreMsg\('Could not restore purchases\. Check your connection and try again\.'\);/, 'a failed restore must show a clear error message');
  assert.match(body, /if \(!purchasesAvailable\) \{\s*setRestoreMsg\('Purchases are not available right now\.'\);\s*return;/, 'when purchases are unavailable the handler must explain and stop before calling restore');
});

test('the result message is rendered in the PURCHASES section', () => {
  const section = purchasesSection();
  assert.match(section, /\{restoreMsg !== null && \([\s\S]*?<Text style=\{styles\.restoreMsgText\}>\{restoreMsg\}<\/Text>/, 'restoreMsg must be rendered under the button');
});

test('gates restore with ParentalGate for all entry paths when gated categories exist', () => {
  // Required imports
  assert.match(src, /import \{ restoreResultMessage, restoreRequiresGate \} from '@\/lib\/settings-restore';/, 'must import restoreRequiresGate from lib/settings-restore to enforce the gate for all entry paths');
  assert.match(src, /import \{ ParentalGate \} from '@\/components\/ParentalGate';/, 'must import ParentalGate');
  // gateRequired derived from restoreRequiresGate() — not tied to entry path
  assert.match(src, /restoreRequiresGate\(\)/, 'must call restoreRequiresGate() to determine if gate is needed');
  // ParentalGate rendered conditionally with onPass handler
  assert.match(src, /<ParentalGate[\s\S]*?onPass=\{/, 'must render ParentalGate with onPass handler');
  // Handler checks gateRequired before proceeding (not just kids entry)
  const body = handlerBody();
  assert.match(body, /gateRequired && !gatePassed/, 'handler must check gateRequired (not just kidsEntry) so the gate applies on all entry paths');
  assert.match(body, /setShowGate\(true\)/, 'handler must show gate when gate is required and not yet passed');
});
