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

test('event_id: email-shaped value rejected; UUID accepted (data minimization)', () => {
  // The event_id format is 'more-requested:<uuid>:<categoryId>'.
  // Email-shaped middle segment is rejected by the validator
  const emailId = 'more-requested:user@example.com:tiny-choices';
  assert.equal(validateBody({ eventId: emailId, categoryId: 'tiny-choices' }).ok, false,
    'email in event_id position must be rejected');

  // Realistic device-id-shaped string (Android UUID format) is accepted — it looks
  // like a UUID because it IS one; acceptability comes from the UUID regex, not the
  // content. The point is there is no additional bearer field for device id or email.
  const freshUuid = '12345678-abcd-4abc-8abc-123456789abc';
  const adultId = `more-requested:${freshUuid}:tiny-choices`;
  const parsed = validateBody({ eventId: adultId, categoryId: 'tiny-choices' });
  assert.equal(parsed.ok, true, 'UUID-based event_id is accepted');
  // Resulting body must not contain @, +, or any email-like character
  assert.ok(!parsed.value!.eventId.includes('@'), 'no email character in stored event_id');
  assert.ok(!parsed.value!.eventId.includes('+'), 'no plus-encoded email in stored event_id');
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

test('kids completion screen: no request-more button (orchestrator default 2026-12-15)', () => {
  // Orchestrator default: no request-more on kids routes. The button section must be
  // gated on !isKids so it never renders for kids/teen categories.
  const src = readFileSync('app/complete/[id].tsx', 'utf8');
  assert.match(src, /!isKids/, 'button section must be gated on !isKids');
  assert.doesNotMatch(src, /markKidsRequest/, 'markKidsRequest must not appear in component');
  assert.doesNotMatch(src, /isKidsRequestMarked/, 'isKidsRequestMarked must not appear in component');
  assert.doesNotMatch(src, /genAnonymousEventId/, 'genAnonymousEventId must not appear — adults use stable visitorId');
});

test('adults: event_id derived before first await so concurrent taps use the same id', () => {
  // For adult routes, the event_id is `more-requested:<visitorId>:<categoryId>`.
  // visitorId is stable per session, so concurrent taps produce the same id and
  // the second INSERT is a no-op (ON CONFLICT DO NOTHING). The key invariant is
  // that the eventId is derived synchronously before the await fetch() call.
  const src = readFileSync('app/complete/[id].tsx', 'utf8');
  // eventIdStr must be computed before the fetch call in handleRequestMore
  const handleStart = src.indexOf('handleRequestMore');
  const eventIdPos = src.indexOf('eventIdStr', handleStart);
  const fetchPos = src.indexOf('await fetch', handleStart);
  assert.ok(eventIdPos > 0, 'eventIdStr must be defined in handleRequestMore');
  assert.ok(fetchPos > 0, 'await fetch must exist in handleRequestMore');
  assert.ok(eventIdPos < fetchPos, 'eventIdStr must be derived before await fetch');
  assert.match(src, /visitorId.*id|more-requested.*visitorId/, 'eventId uses stable visitorId');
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

test('validateBody: mismatched categoryId in eventId returns 400 (P2 mismatch check)', async () => {
  // P2: a client could send eventId with category A but categoryId = B, writing
  // a row attributed to B while the event_id prefix says A. The server must reject this.
  const uuid = '12345678-abcd-4abc-8abc-123456789abc';
  const mismatch = validateBody({ eventId: `more-requested:${uuid}:real-category`, categoryId: 'other-category' });
  assert.equal(mismatch.ok, false, 'mismatched category suffix must be rejected');
  assert.equal(mismatch.field, 'eventId', 'rejection field must be eventId');

  // Matching pair must still pass
  const match = validateBody({ eventId: `more-requested:${uuid}:real-category`, categoryId: 'real-category' });
  assert.equal(match.ok, true, 'matching category suffix must pass');

  // Case-insensitive match (event_id uses lowercase after coercion)
  const upper = validateBody({ eventId: `more-requested:${uuid}:Real-Category`, categoryId: 'real-category' });
  assert.equal(upper.ok, true, 'case-insensitive match must pass');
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
