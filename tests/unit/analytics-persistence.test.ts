// Regression test for #416 follow-up: PostHog must use memory persistence on
// ALL platforms, not only web. Adding @react-native-async-storage/async-storage
// gives posthog-react-native a working storage backend on native; without an
// explicit 'memory' override the SDK persists state (OptedOut, distinct_id,
// queued events) in AsyncStorage — breaking the kids-route storage-clearing
// invariant and causing analytics to stay off after a cold start following any
// kids-route visit.
//
// FAILS before the fix: persistence is conditional on Platform.OS === 'web'
// PASSES after the fix: persistence: 'memory' is set unconditionally
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const src = readFileSync(join(process.cwd(), 'lib/analytics.ts'), 'utf8');

test('PostHog is initialized with memory persistence unconditionally, not just on web', () => {
  // The correct form has an unconditional `persistence: 'memory'` property
  const hasUnconditionalMemory = /persistence:\s*['"]memory['"]/.test(src);
  assert.ok(
    hasUnconditionalMemory,
    "lib/analytics.ts must set `persistence: 'memory'` unconditionally. " +
    'Without this, adding @react-native-async-storage/async-storage causes ' +
    'PostHog to persist state on native, breaking the kids-route invariant and ' +
    'causing analytics to stay off after a kids-route cold start.'
  );
});

test('PostHog persistence is not conditional on Platform.OS === web', () => {
  // The broken form wraps persistence in a web-only spread conditional
  const hasWebOnlyPersistence = /Platform\.OS\s*===\s*['"]web['"]\s*\?[^:]*persistence/.test(src);
  assert.ok(
    !hasWebOnlyPersistence,
    "lib/analytics.ts must not gate `persistence: 'memory'` on Platform.OS === 'web'. " +
    'Native also needs memory persistence to prevent AsyncStorage-backed PostHog state.'
  );
});
