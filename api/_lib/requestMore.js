// Core logic for /api/request-more. Plain JS, edge-compatible.
// Mirrors the structure of api/_lib/votes.js.
//
// event_id format: 'more-requested:<visitorId>:<categoryId>'
// Kids categories: visitorId is an ephemeral session UUID (not stored against a device)
// so the event_id carries no identifying info. Idempotency is best-effort for kids.

import { MIGRATION_STATEMENTS } from './requestMoreSchema.js';
import { logApiError } from './votes.js';

const UUID_STR = '[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';
const CAT_STR = '[a-z][a-z0-9-]{1,28}[a-z0-9]';
const EVENT_ID_RE = new RegExp(`^more-requested:${UUID_STR}:${CAT_STR}$`, 'i');
const CATEGORY_ID_RE = /^[a-z][a-z0-9-]{1,28}[a-z0-9]$/;

export { logApiError };

export function validateBody(body) {
  if (!body || typeof body !== 'object') return { ok: false, field: 'body' };
  const { eventId, categoryId } = body;
  if (typeof eventId !== 'string' || !EVENT_ID_RE.test(eventId)) return { ok: false, field: 'eventId' };
  if (typeof categoryId !== 'string' || !CATEGORY_ID_RE.test(categoryId)) return { ok: false, field: 'categoryId' };
  return { ok: true, value: { eventId: eventId.toLowerCase(), categoryId: categoryId.toLowerCase() } };
}

export async function recordRequest({ store, body }) {
  const parsed = validateBody(body);
  if (!parsed.ok) return { status: 400, body: { error: 'invalid', field: parsed.field } };
  const { eventId, categoryId } = parsed.value;
  try {
    const result = await store.insertRequest({ eventId, categoryId });
    return { status: result.inserted ? 201 : 200, body: { counted: result.inserted } };
  } catch (err) {
    logApiError('/api/request-more', err);
    return { status: 503, body: { error: 'unavailable', retryable: true } };
  }
}

export async function countByCategory({ store, categoryId }) {
  if (typeof categoryId !== 'string' || !CATEGORY_ID_RE.test(categoryId)) {
    return { status: 400, body: { error: 'invalid', field: 'category' } };
  }
  try {
    const count = await store.countByCategory(categoryId.toLowerCase());
    return { status: 200, body: { count } };
  } catch (err) {
    logApiError('/api/request-more', err);
    return { status: 503, body: { error: 'unavailable', retryable: true } };
  }
}

const MISSING_TABLE = '42P01';

const INSERT_SQL = `
insert into more_requests (event_id, category_id)
values ($1::text, $2::text)
on conflict (event_id) do nothing
returning event_id
`;

const COUNT_SQL = `
select count(*)::int as n from more_requests where category_id = $1::text
`;

export function createSqlStore(query) {
  let ensured = false;
  async function ensureSchema() {
    if (ensured) return;
    for (const stmt of MIGRATION_STATEMENTS) {
      try { await query(stmt, []); } catch {}
    }
    ensured = true;
  }
  return {
    async insertRequest({ eventId, categoryId }) {
      let written;
      try {
        written = await query(INSERT_SQL, [eventId, categoryId]);
      } catch (err) {
        if (err?.code !== MISSING_TABLE) throw err;
        await ensureSchema();
        written = await query(INSERT_SQL, [eventId, categoryId]);
      }
      return { inserted: written.length === 1 };
    },
    async countByCategory(categoryId) {
      let rows;
      try {
        rows = await query(COUNT_SQL, [categoryId]);
      } catch (err) {
        if (err?.code !== MISSING_TABLE) throw err;
        return 0;
      }
      return Number(rows[0]?.n ?? 0);
    },
  };
}

export async function getStore(env) {
  if (env.DATABASE_URL) {
    const { neon } = await import('@neondatabase/serverless');
    const sql = neon(env.DATABASE_URL);
    return createSqlStore((text, params) => sql.query(text, params));
  }
  if (env.WYR_VOTE_STORE === 'memory') return (devStore ??= memoryStore());
  return null;
}

let devStore = null;

export function memoryStore() {
  const rows = new Map(); // event_id -> category_id
  return {
    async insertRequest({ eventId, categoryId }) {
      if (rows.has(eventId)) return { inserted: false };
      rows.set(eventId, categoryId);
      return { inserted: true };
    },
    async countByCategory(categoryId) {
      let n = 0;
      for (const cat of rows.values()) if (cat === categoryId) n++;
      return n;
    },
  };
}
