// Regression guard: settings.tsx must keep the Restore Purchases button.
// The project runs tsx --test with no DOM or React renderer, so this uses
// static source inspection — the same technique as navigation.test.ts and
// safe-area.test.ts. Removing the Pressable or its accessibilityLabel will
// fail CI without requiring @testing-library/react-native + a full Expo mock setup.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const src = readFileSync(join(process.cwd(), 'app/settings.tsx'), 'utf8');

test('Settings screen has a Restore purchases button with the correct accessibilityLabel', () => {
  assert.ok(
    /accessibilityLabel="Restore purchases"/.test(src),
    'app/settings.tsx must include a Pressable with accessibilityLabel="Restore purchases"'
  );
});

test('Settings screen defines handleRestorePurchases', () => {
  assert.ok(
    /handleRestorePurchases/.test(src),
    'app/settings.tsx must define the handleRestorePurchases handler'
  );
});

test('Settings screen imports restoreResultMessage from lib/settings-restore', () => {
  assert.ok(
    /from ['"]@\/lib\/settings-restore['"]/.test(src),
    'app/settings.tsx must import restoreResultMessage from @/lib/settings-restore'
  );
});
