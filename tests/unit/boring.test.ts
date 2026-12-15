// Boring-flag storage and API core (issue #539).
// Runs the real SQL against an in-process Postgres (pglite) so the unique
// constraint is exercised for real, not mocked. Run: npm test
import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
// @ts-ignore plain JS
import { createBoringStore, recordBoringFlag, countBoringFlags, memoryBoringStore, BORING_THRESHOLD } from '../../api/_lib/boring.js';
// @ts-ignore plain JS
import { QUESTIONS } from '../../api/_lib/data.js';
// @ts-ignore plain JS
import { indexQuestions } from '../../api/_lib/votes.js';

const questionsById = indexQuestions(QUESTIONS);

// Use a known adult and kids question id for the tests.
const ADULT_Q = 'hl-1';
const KIDS_Q = 'kf-1';

const migration = readFileSync(join(process.cwd(), 'db', 'migrations', '002_boring_flags.sql'), 'utf8');

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

let db: PGlite;
let store: ReturnType<typeof createBoringStore>;

const flag = (visitorNum: number, questionId = ADULT_Q) =>
  recordBoringFlag({ store, questionsById, body: { questionId, visitorId: uuid(visitorNum) } });

before(async () => {
  db = new PGlite();
  await db.exec(migration);
  await db.exec(migration); // idempotent: running it twice must not fail
  store = createBoringStore(async (text: string, params: unknown[]) => (await db.query(text, params)).rows as any[]);
});

beforeEach(async () => {
  await db.exec('truncate boring_flags restart identity');
});

test('a boring flag is stored and counted as a new entry (201)', async () => {
  const res = await flag(1);
  assert.equal(res.status, 201);
  assert.equal(res.body.counted, true);
  const { rows } = await db.query<any>('select question_id, kids from boring_flags');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].question_id, ADULT_Q);
  assert.equal(rows[0].kids, false);
});

test('the same device flagging the same question twice counts only once (idempotent)', async () => {
  const first = await flag(1);
  assert.equal(first.status, 201);
  assert.equal(first.body.counted, true);

  const second = await flag(1);
  assert.equal(second.status, 200);
  assert.equal(second.body.counted, false);

  const { rows } = await db.query<any>('select count(*)::int as n from boring_flags');
  assert.equal(rows[0].n, 1, 'only one row stored even after two taps');
});

test('different devices flagging the same question each count once', async () => {
  await flag(1);
  await flag(2);
  const count = await countBoringFlags({ store, questionId: ADULT_Q });
  assert.deepEqual(count.body, { questionId: ADULT_Q, count: 2 });
});

test('the same device can flag different questions', async () => {
  await flag(1, 'hl-1');
  const res = await flag(1, 'hl-2');
  assert.equal(res.status, 201);
  assert.equal(res.body.counted, true);
});

test('count endpoint returns 0 for a question with no flags', async () => {
  const res = await countBoringFlags({ store, questionId: ADULT_Q });
  assert.deepEqual(res.body, { questionId: ADULT_Q, count: 0 });
});

// ── Kids excluded from boring signal (P1 fix) ────────────────────────────────
//
// Per-device dedup cannot be guaranteed for kids: COPPA forbids device IDs,
// and the server previously assigned a fresh random device_key on every POST,
// allowing the same device to increment the count on every reload.
// Fix: return 200/counted:false for kids without storing anything.
//
// These tests fail on the previous implementation that stored a row for kids.

test('kids question: flag returns 200 without storing any row (excluded from signal — COPPA)', async () => {
  const res = await recordBoringFlag({
    store,
    questionsById,
    body: { questionId: KIDS_Q },
  });
  assert.equal(res.status, 200, 'kids flag must return 200 — excluded from boring signal');
  assert.equal(res.body.counted, false, 'kids flag must NOT be counted');
  const { rows } = await db.query<any>('select count(*)::int as n from boring_flags');
  assert.equal(rows[0].n, 0, 'no row must be stored for a kids flag');
});

test('kids question: visitorId sent by client does not cause a row to be stored', async () => {
  const res = await recordBoringFlag({
    store,
    questionsById,
    body: { questionId: KIDS_Q, visitorId: uuid(1) },
  });
  assert.equal(res.status, 200, 'kids flag with visitorId must return 200');
  assert.equal(res.body.counted, false, 'kids flag must not be counted even when visitorId is present');
  const { rows } = await db.query<any>('select count(*)::int as n from boring_flags');
  assert.equal(rows[0].n, 0, 'no row stored — kids are excluded from the signal regardless of visitorId');
});

// ── No runtime DDL fallback (P1 fix) ─────────────────────────────────────────
//
// Tim's approval authorises the migration to merge but NOT to auto-run against
// any database until he says "build". Vercel previews with DATABASE_URL would
// have triggered the DDL on first request. Fix: remove the MISSING_TABLE catch
// in createBoringStore; a missing table propagates as a 503 error.
//
// This test fails on the previous implementation that called ensureSchema()
// on a 42P01 error.

test('server: insertFlag throws when the table is missing (no runtime DDL fallback)', async () => {
  const freshDb = new PGlite();
  // No migration applied — table does not exist
  const freshStore = createBoringStore(async (text: string, params: unknown[]) => (await freshDb.query(text, params)).rows as any[]);
  // Must throw with the postgres undefined_table code, NOT auto-migrate
  await assert.rejects(
    () => freshStore.insertFlag({ questionId: ADULT_Q, deviceKey: uuid(99), kids: false }),
    (err: any) => err?.code === '42P01',
    'insertFlag must propagate the missing-table error rather than running DDL',
  );
  // Confirm that ensureSchema was NOT called
  const { rows } = await freshDb.query<any>(
    "select exists(select 1 from information_schema.tables where table_name = 'boring_flags') as e",
  );
  assert.equal(rows[0].e, false, 'boring_flags table must not have been auto-created');
});

test('invalid questionId returns 400', async () => {
  const res = await recordBoringFlag({ store, questionsById, body: { questionId: 'NOT-VALID', visitorId: uuid(1) } });
  assert.equal(res.status, 400);
  assert.equal((res.body as any).field, 'questionId');
});

// ── Memory store (local dev) ──────────────────────────────────────────────────

test('memory store: same device same question = one count (idempotent)', async () => {
  const mem = memoryBoringStore();
  await mem.insertFlag({ questionId: ADULT_Q, deviceKey: uuid(1) });
  await mem.insertFlag({ questionId: ADULT_Q, deviceKey: uuid(1) });
  const count = await mem.countFlags(ADULT_Q);
  assert.equal(count, 1);
});

test('memory store: different devices increment count', async () => {
  const mem = memoryBoringStore();
  await mem.insertFlag({ questionId: ADULT_Q, deviceKey: uuid(1) });
  await mem.insertFlag({ questionId: ADULT_Q, deviceKey: uuid(2) });
  const count = await mem.countFlags(ADULT_Q);
  assert.equal(count, 2);
});

test('BORING_THRESHOLD is a positive integer (default 5)', () => {
  assert.equal(typeof BORING_THRESHOLD, 'number');
  assert.ok(Number.isInteger(BORING_THRESHOLD), 'must be an integer');
  assert.ok(BORING_THRESHOLD > 0, 'must be positive');
  assert.equal(BORING_THRESHOLD, 5, 'default threshold is 5');
});
