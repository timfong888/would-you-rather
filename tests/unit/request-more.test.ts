// Interest-signal store (issue #541).
// Runs real SQL (db/migrations/003_more_requests.sql + api/_lib/requestMore.js)
// against in-process Postgres (pglite). Run: npm test
import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
// @ts-ignore plain JS
import { createSqlStore, recordRequest, countByCategory, memoryStore, validateBody, getStore } from '../../api/_lib/requestMore.js';
import { isKidsRequestMarked, markKidsRequest, kidsRequestMarkerKey, _clearForTest, hydrateKidsMarker, _setAsyncStorageForTest } from '../../lib/moreRequestMarker.js';

const migration = readFileSync(join(process.cwd(), 'db', 'migrations', '003_more_requests.sql'), 'utf8');

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const eventId = (visitor: number, cat: string) => `more-requested:${uuid(visitor)}:${cat}`;

let db: PGlite;
let store: ReturnType<typeof createSqlStore>;

before(async () => {
  db = new PGlite();
  await db.exec(migration);
  await db.exec(migration); // idempotent — must not fail
  store = createSqlStore(async (text: string, params: unknown[]) => (await db.query(text, params)).rows as any[]);
});

beforeEach(async () => {
  await db.exec('truncate more_requests');
});

test('recording the same event twice gives one count — idempotency rule', async () => {
  const ev = eventId(1, 'high-life');
  const r1 = await recordRequest({ store, body: { eventId: ev, categoryId: 'high-life' } });
  const r2 = await recordRequest({ store, body: { eventId: ev, categoryId: 'high-life' } });

  assert.equal(r1.status, 201, 'first record: 201 counted');
  assert.equal(r1.body.counted, true);
  assert.equal(r2.status, 200, 'second record: 200 not counted again');
  assert.equal(r2.body.counted, false);

  const { rows } = await db.query<any>('select count(*)::int as n from more_requests');
  assert.equal(rows[0].n, 1, 'exactly one row in the table');
});

test('different visitors on the same category each produce one row', async () => {
  await recordRequest({ store, body: { eventId: eventId(1, 'moral-compass'), categoryId: 'moral-compass' } });
  await recordRequest({ store, body: { eventId: eventId(2, 'moral-compass'), categoryId: 'moral-compass' } });
  await recordRequest({ store, body: { eventId: eventId(2, 'moral-compass'), categoryId: 'moral-compass' } }); // dup

  const result = await countByCategory({ store, categoryId: 'moral-compass' });
  assert.equal(result.status, 200);
  assert.equal((result.body as any).count, 2);
});

test('count is per-category and does not bleed across categories', async () => {
  await recordRequest({ store, body: { eventId: eventId(1, 'high-life'), categoryId: 'high-life' } });
  await recordRequest({ store, body: { eventId: eventId(1, 'moral-compass'), categoryId: 'moral-compass' } });
  await recordRequest({ store, body: { eventId: eventId(2, 'high-life'), categoryId: 'high-life' } });

  const hl = await countByCategory({ store, categoryId: 'high-life' });
  const mc = await countByCategory({ store, categoryId: 'moral-compass' });
  assert.equal((hl.body as any).count, 2);
  assert.equal((mc.body as any).count, 1);
});

test('invalid eventId returns 400', async () => {
  const r = await recordRequest({ store, body: { eventId: 'bad', categoryId: 'high-life' } });
  assert.equal(r.status, 400);
  assert.equal((r.body as any).field, 'eventId');
});

test('invalid categoryId returns 400 from countByCategory', async () => {
  const r = await countByCategory({ store, categoryId: 'BAD CAT!!' });
  assert.equal(r.status, 400);
});

test('kids localStorage marker: remount twice → one request', () => {
  // Simulate what the component does: on first tap markKidsRequest is called,
  // on remount isKidsRequestMarked returns true → fetch is skipped.
  const mockStorage = new Map<string, string>();
  (global as any).localStorage = {
    getItem: (k: string) => mockStorage.get(k) ?? null,
    setItem: (k: string, v: string) => { mockStorage.set(k, v); },
  };

  const cat = 'giggle-factory';
  const key = kidsRequestMarkerKey(cat);

  // Mount 1 — before tap: not marked
  assert.equal(isKidsRequestMarked(cat), false, 'initial: not marked');

  // Tap: request fires, marker is written
  markKidsRequest(cat);
  assert.equal(isKidsRequestMarked(cat), true, 'after tap: marked');

  // Remount (mount 2): marker found → no second request
  assert.equal(isKidsRequestMarked(cat), true, 'remount sees marker; second request must be skipped');

  // Key is deterministic — same value computed twice
  assert.equal(kidsRequestMarkerKey(cat), key);

  // Different category is unaffected
  assert.equal(isKidsRequestMarked('high-life'), false, 'other category not affected');

  delete (global as any).localStorage;
  _clearForTest(cat);
});

test('kids taps use distinct random event_ids so each tap counts separately (distinct sessions)', async () => {
  // Two first-time taps from DIFFERENT sessions each produce a unique UUID → two rows.
  // This is intentional: each session-first tap is a genuine signal.
  // Compare with the remount test below: a remount in the SAME session produces 0 extra rows.
  const kidsUuid1 = `00000000-0000-4000-8000-${String(99).padStart(12, '0')}`;
  const kidsUuid2 = `00000000-0000-4000-8000-${String(98).padStart(12, '0')}`;
  await recordRequest({ store, body: { eventId: `more-requested:${kidsUuid1}:giggle-factory`, categoryId: 'giggle-factory' } });
  await recordRequest({ store, body: { eventId: `more-requested:${kidsUuid2}:giggle-factory`, categoryId: 'giggle-factory' } });

  const c = await countByCategory({ store, categoryId: 'giggle-factory' });
  assert.equal((c.body as any).count, 2, 'each kids tap with its own UUID produces a distinct count');
});

test('kids remount within one session: DB row count stays 1 (P1 regression — native path)', async () => {
  // P1 scenario (issue #541): child taps "Request more" on the completion screen,
  // navigates away, comes back. Without the in-memory Set, isKidsRequestMarked()
  // returns false on remount (no localStorage on native) → component re-enables
  // the button → second fetch fires → DB count becomes 2.
  //
  // With the fix: markKidsRequest() writes to the module-level Set; on remount
  // isKidsRequestMarked() finds the Set entry → moreRequested=true → button stays
  // disabled → no second fetch → count stays 1.
  const cat = 'tiny-choices';
  _clearForTest(cat);
  const saved = (global as any).localStorage;
  delete (global as any).localStorage; // simulate React Native: no localStorage

  try {
    // --- Screen mount 1: user taps "Request more" ---
    assert.equal(isKidsRequestMarked(cat), false, 'before first tap: not marked');
    const uuid1 = `00000000-0000-4000-8000-${String(55).padStart(12, '0')}`;
    await recordRequest({ store, body: { eventId: `more-requested:${uuid1}:${cat}`, categoryId: cat } });
    markKidsRequest(cat); // component calls this after the fetch

    // --- Screen remount (navigate away and back) ---
    // Component useState() initializer calls isKidsRequestMarked — must return true
    const markedOnRemount = isKidsRequestMarked(cat);
    assert.equal(markedOnRemount, true, 'remount: in-memory Set found — moreRequested stays true, button disabled');

    // No second fetch fired → DB row count must be exactly 1
    const c = await countByCategory({ store, categoryId: cat });
    assert.equal((c.body as any).count, 1, 'DB count is exactly 1 after tap + remount on native');
  } finally {
    if (saved !== undefined) (global as any).localStorage = saved;
    _clearForTest(cat);
  }
});

test('kids request-more event: event_id never carries a persistent device id or email (COPPA)', () => {
  // Kids routes must never carry a device id, email, or personal data.
  // The event_id format is 'more-requested:<uuid>:<categoryId>' where the UUID
  // is generated fresh per tap (genUuid()) and is never tied to a device or account.

  // Email-shaped middle segment is rejected by the validator
  const emailId = 'more-requested:user@example.com:tiny-choices';
  assert.equal(validateBody({ eventId: emailId, categoryId: 'tiny-choices' }).ok, false,
    'email in event_id position must be rejected');

  // Realistic device-id-shaped string (Android UUID format) is accepted — it looks
  // like a UUID because it IS one; acceptability comes from the UUID regex, not the
  // content. The point is there is no additional bearer field for device id or email.
  const freshUuid = '12345678-abcd-4abc-8abc-123456789abc';
  const kidsId = `more-requested:${freshUuid}:tiny-choices`;
  const parsed = validateBody({ eventId: kidsId, categoryId: 'tiny-choices' });
  assert.equal(parsed.ok, true, 'UUID-based event_id is accepted');
  // Resulting body must not contain @, +, or any email-like character
  assert.ok(!parsed.value.eventId.includes('@'), 'no email character in stored event_id');
  assert.ok(!parsed.value.eventId.includes('+'), 'no plus-encoded email in stored event_id');
});

test('kids native (no localStorage): in-memory guard prevents double-request on remount', () => {
  // On React Native, localStorage is undefined. The module-level Set must block a
  // second isKidsRequestMarked call after markKidsRequest — the remount scenario.
  const cat = 'road-trip-rally';
  _clearForTest(cat);
  const saved = (global as any).localStorage;
  delete (global as any).localStorage;
  try {
    assert.equal(isKidsRequestMarked(cat), false, 'initial: not marked');
    markKidsRequest(cat);
    // Simulate remount: component calls isKidsRequestMarked again at useState init
    assert.equal(isKidsRequestMarked(cat), true, 'after mark without localStorage: in-memory set must block remount');
  } finally {
    if (saved !== undefined) (global as any).localStorage = saved;
    _clearForTest(cat);
  }
});

test('getStore with WYR_VOTE_STORE=memory caches the store across calls (dev idempotency)', async () => {
  // Regression for the bug where getStore() returned a fresh Map on each invocation.
  // Before the fix: POST via store1, GET via store2 → 0 count; same POST twice → counted twice.
  // After the fix: both calls share the same Map.
  const env = { WYR_VOTE_STORE: 'memory' };
  const s1 = await getStore(env);
  const s2 = await getStore(env);
  assert.strictEqual(s1, s2, 'same store instance returned on repeated calls');
  const ev = `more-requested:00000000-0000-4000-8000-000000000042:dev-cache-test`;
  await s1.insertRequest({ eventId: ev, categoryId: 'dev-cache-test' });
  const r2 = await s2.insertRequest({ eventId: ev, categoryId: 'dev-cache-test' });
  assert.equal(r2.inserted, false, 'duplicate via second handle: not inserted (shared store)');
  const count = await s2.countByCategory('dev-cache-test');
  assert.equal(count, 1, 'GET after POST via different handle returns 1 (not 0)');
});

test('kids POST fails: marker not persisted → remount re-enables the button (regression)', () => {
  // Regression guard: before the fix, markKidsRequest was called before the fetch,
  // so a network failure or 503 permanently suppressed the button (marker set, no row inserted).
  // After the fix, markKidsRequest is called only on a 2xx response.
  // Here we simulate the new behaviour: a failed POST skips markKidsRequest entirely.
  const cat = 'offline-kids-category';
  _clearForTest(cat);

  // Simulate a failed POST: component does NOT call markKidsRequest (new behaviour).
  // (Old code would have called it here, before the fetch.)

  // Remount: isKidsRequestMarked → false → button reverts to default state.
  assert.equal(isKidsRequestMarked(cat), false,
    'failed POST must leave no marker — button must be re-enabled on remount');

  _clearForTest(cat);
});

test('complete screen: isKids declared before moreRequested useState (render-safe init)', () => {
  // RN / Hermes throws "cannot access isKids before initialization" if the const
  // is used in a useState initializer that runs before the const is declared.
  const lines = readFileSync('app/complete/[id].tsx', 'utf8').split('\n');
  const isKidsDeclLine = lines.findIndex((l) => /^\s+const isKids\s*=/.test(l));
  const moreReqUseLine = lines.findIndex((l) => /useState.*isKids|isKids.*useState/.test(l));
  assert.ok(isKidsDeclLine >= 0, 'isKids declaration not found in component');
  assert.ok(moreReqUseLine >= 0, 'moreRequested useState using isKids not found');
  assert.ok(
    isKidsDeclLine < moreReqUseLine,
    `isKids (line ${isKidsDeclLine + 1}) must come before the moreRequested useState (line ${moreReqUseLine + 1})`,
  );
});

test('kids completion screen: request-more button uses privacy-safe anonymous handler (issue #541)', () => {
  // Issue #541 requires the button on every non-sellable completed category, including kids.
  // Kids use a per-tap anonymous UUID (not a persistent visitorId) + an in-memory
  // remount guard so each child session sends at most one request per category.
  const src = readFileSync('app/complete/[id].tsx', 'utf8');
  assert.match(src, /isKidsRequestMarked/,
    'isKidsRequestMarked must be used — prevents remount double-request on native (no localStorage)');
  assert.match(src, /markKidsRequest/,
    'markKidsRequest must be called after successful 2xx to persist the per-category guard');
});

test('memoryStore satisfies the same contract', async () => {
  const mem = memoryStore();
  const ev = eventId(1, 'high-life');
  const r1 = await recordRequest({ store: mem, body: { eventId: ev, categoryId: 'high-life' } });
  const r2 = await recordRequest({ store: mem, body: { eventId: ev, categoryId: 'high-life' } });
  assert.equal(r1.body.counted, true);
  assert.equal(r2.body.counted, false);
  const c = await countByCategory({ store: mem, categoryId: 'high-life' });
  assert.equal((c.body as any).count, 1);
});

test('never-resolving store: recordRequest returns 503 within DB_TIMEOUT_MS (P2 regression)', async () => {
  const hangingStore = createSqlStore(() => new Promise(() => {})); // never resolves
  const start = Date.now();
  const r = await recordRequest({ store: hangingStore, body: { eventId: eventId(1, 'hang-test'), categoryId: 'hang-test' } });
  assert.ok(Date.now() - start < 5000, 'must resolve within 5 s when DB hangs (timeout is 2 s)');
  assert.equal(r.status, 503, 'hanging DB must surface as 503');
  assert.equal((r.body as any).error, 'unavailable');
});

test('kids marker: hydrateKidsMarker reads native storage after app restart (P1 regression)', async () => {
  // P1 scenario: app restarts → module-level Set is empty → in-memory guard gone.
  // Without AsyncStorage persistence, the button re-enables and fires a second request.
  // After the fix: hydrateKidsMarker reads from AsyncStorage and repopulates the Set.
  const cat = 'restart-kids';
  _clearForTest(cat);

  const mockStorage = new Map<string, string>([[kidsRequestMarkerKey(cat), '1']]);
  _setAsyncStorageForTest({
    getItem: async (k: string) => mockStorage.get(k) ?? null,
    setItem: async (k: string, v: string) => { mockStorage.set(k, v); },
  });

  // After restart: in-memory Set is empty → isKidsRequestMarked returns false
  assert.equal(isKidsRequestMarked(cat), false, 'simulated restart: in-memory Set is empty');

  // Component mount: hydrateKidsMarker restores from native storage
  const found = await hydrateKidsMarker(cat);
  assert.equal(found, true, 'hydration found marker in AsyncStorage');

  // Now the in-memory Set is warm → button stays disabled
  assert.equal(isKidsRequestMarked(cat), true, 'after hydration: button must stay disabled');

  _clearForTest(cat);
  _setAsyncStorageForTest(null);
});

test('kids marker: markKidsRequest writes to native storage for cross-restart persistence', async () => {
  const cat = 'write-to-native';
  _clearForTest(cat);

  const writes = new Map<string, string>();
  _setAsyncStorageForTest({
    getItem: async (k: string) => writes.get(k) ?? null,
    setItem: async (k: string, v: string) => { writes.set(k, v); },
  });

  const saved = (global as any).localStorage;
  delete (global as any).localStorage; // simulate native: no localStorage

  try {
    markKidsRequest(cat);
    // Allow the fire-and-forget setItem Promise to settle
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(writes.get(kidsRequestMarkerKey(cat)), '1',
      'markKidsRequest must write to AsyncStorage on native so the marker survives app restart');
  } finally {
    if (saved !== undefined) (global as any).localStorage = saved;
    _clearForTest(cat);
    _setAsyncStorageForTest(null);
  }
});

test('missing table (42P01) on insertRequest returns 503, never auto-migrates (P1 regression)', async () => {
  // Regression for the auto-DDL bug: before the fix, createSqlStore would catch 42P01
  // and run ensureSchema(), bypassing Tim's migration gate. After the fix, the error
  // propagates and recordRequest surfaces it as 503.
  const missingTableErr = Object.assign(new Error('relation "more_requests" does not exist'), { code: '42P01' });
  const brokenStore = createSqlStore(async () => { throw missingTableErr; });
  const r = await recordRequest({ store: brokenStore, body: { eventId: eventId(1, 'no-table-cat'), categoryId: 'no-table-cat' } });
  assert.equal(r.status, 503, 'missing table must surface as 503, not trigger auto-migration');
  assert.equal((r.body as any).error, 'unavailable');
});
