// Regression test for #416: dark/light mode must survive a cold start on native.
//
// BEFORE THE FIX: this file fails because lib/themeStorage.ts does not exist.
// ThemeContext only used localStorage (web-only), so native always cold-started
// in light mode regardless of what the user saved.
//
// AFTER THE FIX: lib/themeStorage.ts exists and the round-trip works via the
// injected KVStorage interface (AsyncStorage on device, the mock below in tests).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readTheme, writeTheme, type KVStorage } from '../../lib/themeStorage';

function makeStore(initial: Record<string, string> = {}): KVStorage {
  const kv = new Map<string, string>(Object.entries(initial));
  return {
    getItem: async (key) => kv.get(key) ?? null,
    setItem: async (key, val) => { kv.set(key, val); },
  };
}

test('dark mode preference survives a cold start (write then read back)', async () => {
  const storage = makeStore();
  await writeTheme(true, storage);
  const loaded = await readTheme(storage);
  assert.equal(loaded, true, 'cold start should restore dark mode that was saved');
});

test('light mode preference survives a cold start', async () => {
  const storage = makeStore();
  await writeTheme(false, storage);
  const loaded = await readTheme(storage);
  assert.equal(loaded, false, 'cold start should restore light mode that was saved');
});

test('no saved preference defaults to light mode', async () => {
  const storage = makeStore(); // empty
  const loaded = await readTheme(storage);
  assert.equal(loaded, false, 'fresh install should default to light mode');
});

test('switching from dark to light persists correctly', async () => {
  const storage = makeStore();
  await writeTheme(true, storage);
  await writeTheme(false, storage); // user toggles back
  const loaded = await readTheme(storage);
  assert.equal(loaded, false, 'toggling back to light should persist');
});
