// Boring-flag storage functions (issue #539, P1 fix for native stable device key).
//
// BEFORE THE FIX: boring.ts used `getOrCreateVisitorId()` on native, which always
// returns a fresh UUID. A second call (simulating a relaunch) produced a different
// device key, so the DB unique constraint allowed another flag from the same device.
//
// AFTER THE FIX: `getOrCreateBoringDeviceId(storage)` reads an existing key from
// storage and only generates a new one when nothing is there yet. These tests
// exercise that contract with an in-memory KVStorage double (same pattern as
// tests/unit/theme-persistence.test.ts). They fail without the fix because
// an ephemeral UUID on every call would never read back the same value.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  getOrCreateBoringDeviceId,
  hasBoringFlagInStorage,
  markBoringFlagged,
  hasBoringFlagCore,
  flagBoringCore,
  BORING_KEY,
  BORING_DEVICE_KEY,
  type KVStorage,
  type FetchLike,
} from '../../lib/boring-storage';

function makeStore(initial: Record<string, string> = {}): KVStorage {
  const kv = new Map<string, string>(Object.entries(initial));
  return {
    getItem: async (key) => kv.get(key) ?? null,
    setItem: async (key, val) => { kv.set(key, val); },
  };
}

// ── P1 #2: stable adult device key across relaunches ──────────────────────────

test('boring device id is created and persisted on first call', async () => {
  const storage = makeStore();
  const id = await getOrCreateBoringDeviceId(storage);
  assert.match(id, /^[0-9a-f-]{36}$/i, 'returned value must be a UUID');
  const stored = await storage.getItem(BORING_DEVICE_KEY);
  assert.equal(stored, id, 'device id must be written to storage');
});

test('boring device id is stable — same value on every subsequent call (P1 fix)', async () => {
  const storage = makeStore();
  const first = await getOrCreateBoringDeviceId(storage);
  const second = await getOrCreateBoringDeviceId(storage);
  const third = await getOrCreateBoringDeviceId(storage);
  assert.equal(first, second, 'second call must return the persisted id, not a new UUID');
  assert.equal(first, third, 'third call must also return the persisted id');
});

test('boring device id is restored from pre-existing storage (simulates app relaunch)', async () => {
  const preExistingId = '11111111-2222-4333-8444-555555555555';
  const storage = makeStore({ [BORING_DEVICE_KEY]: preExistingId });
  const id = await getOrCreateBoringDeviceId(storage);
  assert.equal(id, preExistingId, 'relaunch must reuse the stored id, not create a new one');
});

// ── Flagged-question round-trip ───────────────────────────────────────────────

test('question is not flagged in empty storage', async () => {
  const storage = makeStore();
  const flagged = await hasBoringFlagInStorage('hl-1', storage);
  assert.equal(flagged, false);
});

test('markBoringFlagged writes the question; hasBoringFlagInStorage reads it back', async () => {
  const storage = makeStore();
  await markBoringFlagged('hl-1', storage);
  assert.equal(await hasBoringFlagInStorage('hl-1', storage), true);
  assert.equal(await hasBoringFlagInStorage('hl-2', storage), false, 'different question must stay unflagged');
});

test('markBoringFlagged is idempotent — marking twice keeps one entry', async () => {
  const storage = makeStore();
  await markBoringFlagged('hl-1', storage);
  await markBoringFlagged('hl-1', storage);
  const raw = await storage.getItem(BORING_KEY);
  const parsed = JSON.parse(raw!);
  assert.deepEqual(Object.keys(parsed), ['hl-1'], 'exactly one entry for the question');
});

test('flagged question survives a simulated relaunch (read from pre-populated storage)', async () => {
  const storage = makeStore({ [BORING_KEY]: JSON.stringify({ 'hl-5': true }) });
  assert.equal(await hasBoringFlagInStorage('hl-5', storage), true, 'flag must survive relaunch');
  assert.equal(await hasBoringFlagInStorage('hl-1', storage), false, 'other question still unflagged');
});

// ── COPPA: kids must never read or write any storage ─────────────────────────
//
// Standing rule (docs/kids-privacy.md): nothing about kids questions is stored
// (same rule as votes). A local marker is not permitted even if it contains
// only a question id — it persists across reloads and survives on native via
// AsyncStorage, which violates the no-tracking rule.
//
// Consequence: kids boring flags have no cross-session dedup. That is the
// accepted trade-off — consistent with how votes work for kids.
//
// These tests fail on the previous implementation that wrote wyr_boring_v1 for
// kids and used it to gate the fetch call.

test('kids (COPPA): flagBoringCore must NOT write per-question marker to storage', async () => {
  const storage = makeStore();
  const fetchImpl: FetchLike = async () => new Response(JSON.stringify({ counted: true }), { status: 201 });
  await flagBoringCore('kf-1', storage, null, true, '', fetchImpl);
  assert.equal(await hasBoringFlagInStorage('kf-1', storage), false,
    'kids flag must NOT be written to wyr_boring_v1 — COPPA');
  assert.equal(await storage.getItem(BORING_KEY), null, 'wyr_boring_v1 must remain absent for kids');
});

test('kids (COPPA): flagBoringCore sends request even when storage has a stale marker (no cross-session dedup)', async () => {
  // Simulates: stale data left by an older build or migrated device.
  const storage = makeStore({ [BORING_KEY]: JSON.stringify({ 'kf-1': true }) });
  let fetchCalled = false;
  const fetchImpl: FetchLike = async () => { fetchCalled = true; return new Response('{}', { status: 201 }); };
  await flagBoringCore('kf-1', storage, null, true, '', fetchImpl);
  assert.equal(fetchCalled, true,
    'kids flag must reach the server regardless of stale storage content — no cross-session dedup for kids');
});

test('kids (COPPA): BORING_DEVICE_KEY must never be touched for kids', async () => {
  const storage = makeStore();
  const fetchImpl: FetchLike = async () => new Response(JSON.stringify({ counted: true }), { status: 201 });
  await flagBoringCore('kf-1', storage, null, true, '', fetchImpl);
  assert.equal(await storage.getItem(BORING_DEVICE_KEY), null, 'wyr_boring_device_v1 must not be touched for kids');
});

// ── P2 fix (b): idempotent server 200 is treated as success ───────────────────
//
// BEFORE FIX: lib/boring.ts returned `!!(data.counted)`, which is `false` on a
// 200 (already-recorded) response. With storage=null the button stayed enabled
// forever — `hasBoringFlag` also returns false with no storage, so `sent || flagged`
// was false. The fix: return `res.ok`, which is true for both 201 and 200.
//
// These tests fail without the fix: flagBoringCore would need to return `counted`
// to pass, but the idempotent response has `counted: false`.

test('adult (P2b): idempotent 200 response returns true (no storage)', async () => {
  // Simulates: storage unavailable + server already has this flag recorded.
  const result = await flagBoringCore(
    'hl-1',
    null, // no storage — simulates storage failure
    'device-id-1',
    false,
    '',
    async () => new Response(JSON.stringify({ counted: false }), { status: 200 }),
  );
  assert.equal(result, true, '200 idempotent must be treated as success — flag stands');
});

test('adult (P2b): idempotent 200 response returns true and writes storage marker', async () => {
  const storage = makeStore(); // empty — no prior local flag
  const result = await flagBoringCore(
    'hl-1',
    storage,
    'device-id-1',
    false,
    '',
    async () => new Response(JSON.stringify({ counted: false }), { status: 200 }),
  );
  assert.equal(result, true, '200 idempotent must return true even with storage available');
  assert.equal(await hasBoringFlagInStorage('hl-1', storage), true, 'storage must be marked so button stays flagged');
});
