// Interest-signal store (issue #541).
// Runs real SQL (db/migrations/003_more_requests.sql + api/_lib/requestMore.js)
// against in-process Postgres (pglite). Run: npm test
import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
// @ts-ignore plain JS
import { createSqlStore, recordRequest, countByCategory, memoryStore } from '../../api/_lib/requestMore.js';
import { isKidsRequestMarked, markKidsRequest, kidsRequestMarkerKey, _clearForTest } from '../../lib/moreRequestMarker.js';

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

test('kids taps use distinct random event_ids so each tap counts separately', async () => {
  // Simulates the kids client path: a fresh UUID is generated per tap (no persistent visitorId).
  // Two taps from the same device each produce a new UUID → two rows → count = 2.
  const kidsUuid1 = `00000000-0000-4000-8000-${String(99).padStart(12, '0')}`;
  const kidsUuid2 = `00000000-0000-4000-8000-${String(98).padStart(12, '0')}`;
  await recordRequest({ store, body: { eventId: `more-requested:${kidsUuid1}:giggle-factory`, categoryId: 'giggle-factory' } });
  await recordRequest({ store, body: { eventId: `more-requested:${kidsUuid2}:giggle-factory`, categoryId: 'giggle-factory' } });

  const c = await countByCategory({ store, categoryId: 'giggle-factory' });
  assert.equal((c.body as any).count, 2, 'each kids tap with its own UUID produces a distinct count');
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
