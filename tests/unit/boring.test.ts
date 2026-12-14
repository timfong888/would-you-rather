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

// P1 #1 scope: kids categories are in scope (issue #539 "hidden in no category").
// This test fails if the server rejects kids flags (early-return or 400).
test('kids question: flag IS accepted and counted — kids are in scope (P1 scope fix)', async () => {
  const res = await recordBoringFlag({
    store,
    questionsById,
    body: { questionId: KIDS_Q },
  });
  assert.equal(res.status, 201, 'kids flag must be counted — scope requires kids are included');
  assert.equal(res.body.counted, true, 'kids flag must be recorded as a new count');
  const { rows } = await db.query<any>('select kids, device_key from boring_flags');
  assert.equal(rows.length, 1, 'exactly one row stored');
  assert.equal(rows[0].kids, true);
  assert.ok(rows[0].device_key.startsWith('boring-kids:'), 'kids flag uses random key, never the visitorId');
});

test('kids question: visitorId sent by client is silently dropped (not stored)', async () => {
  const res = await recordBoringFlag({
    store,
    questionsById,
    body: { questionId: KIDS_Q, visitorId: uuid(1) },
  });
  assert.equal(res.status, 201, 'kids flag must still be accepted when visitorId is inadvertently sent');
  const { rows } = await db.query<any>('select device_key from boring_flags');
  assert.ok(
    !rows[0].device_key.includes(uuid(1)),
    'visitorId must not appear in the stored device_key',
  );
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
