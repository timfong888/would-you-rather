// Boring-flag storage and rules (issue #539). Plain JS so it bundles into the Vercel
// Edge runtime with no TS or path aliases.
//
// The handler in api/boring.js is a thin wrapper over the functions here.
// Everything takes its store and question list as arguments, so tests run against
// a real Postgres (pglite) with no network.

import { KIDS_CATEGORIES, logApiError } from './votes.js';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const QUESTION_ID = /^[a-z]{2,4}-\d{1,5}$/;
const DB_TIMEOUT_MS = 2000;

/**
 * Unique boring flags at or above this threshold mark a question as bad (issue #539, phase 2).
 * Phase 1 only collects and counts — the threshold is here so phase 2 can compare against it
 * without changing the storage contract.
 */
export const BORING_THRESHOLD = 5;

export class UnavailableError extends Error {}

function withTimeout(promise, ms = DB_TIMEOUT_MS) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new UnavailableError('database timeout')), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Validate a POST /api/boring body.
 * Kids questions need no visitor ID, and one that is sent is dropped here.
 * @returns {{ ok: true, value: { questionId: string, visitorId: string | null } } | { ok: false, field: string }}
 */
export function validateBoringBody(body, questionsById) {
  if (!body || typeof body !== 'object') return { ok: false, field: 'body' };
  const { questionId, visitorId } = body;
  if (typeof questionId !== 'string' || !QUESTION_ID.test(questionId) || !questionsById.has(questionId)) {
    return { ok: false, field: 'questionId' };
  }
  const kids = KIDS_CATEGORIES.has(questionsById.get(questionId).category);
  // Kids: drop any visitorId — COPPA, no persistent device identifier stored.
  if (kids) return { ok: true, value: { questionId, visitorId: null, kids } };
  if (typeof visitorId !== 'string' || !UUID_V4.test(visitorId)) return { ok: false, field: 'visitorId' };
  return { ok: true, value: { questionId, visitorId: visitorId.toLowerCase(), kids } };
}

/**
 * Build the device key for a boring flag.
 * Non-kids: the visitor UUID (same anonymous identifier as votes).
 * Kids (COPPA): a one-off random key so no two flags can be joined to one device.
 */
export async function buildDeviceKey({ kids, visitorId }) {
  if (!kids) return visitorId;
  return `boring-kids:${crypto.randomUUID()}`;
}

/**
 * POST /api/boring core. 201 new flag counted, 200 already flagged (not counted again),
 * 400 invalid, 503 storage unavailable.
 *
 * Kids questions are excluded from the boring signal: COPPA forbids device IDs
 * and the server previously assigned a fresh random key per request, letting the
 * same device increment the count on every reload. Return 200/counted:false
 * immediately so the client does not retry and nothing is stored.
 */
export async function recordBoringFlag({ store, questionsById, body }) {
  const parsed = validateBoringBody(body, questionsById);
  if (!parsed.ok) return { status: 400, body: { error: 'invalid', field: parsed.field } };
  const { questionId, visitorId, kids } = parsed.value;
  // Kids: excluded from the boring signal — per-device uniqueness cannot be guaranteed.
  if (kids) return { status: 200, body: { counted: false } };
  try {
    const deviceKey = await buildDeviceKey({ kids, visitorId });
    const result = await withTimeout(store.insertFlag({ questionId, deviceKey, kids }));
    return { status: result.inserted ? 201 : 200, body: { counted: result.inserted } };
  } catch (err) {
    logApiError('/api/boring', err);
    return { status: 503, body: { error: 'unavailable', retryable: true } };
  }
}

/**
 * GET /api/boring?id=questionId core. Returns count of unique flags.
 */
export async function countBoringFlags({ store, questionId }) {
  if (typeof questionId !== 'string' || !QUESTION_ID.test(questionId)) {
    return { status: 400, body: { error: 'invalid', field: 'id' } };
  }
  try {
    const count = await withTimeout(store.countFlags(questionId));
    return { status: 200, body: { questionId, count } };
  } catch (err) {
    logApiError('/api/boring', err);
    return { status: 503, body: { error: 'unavailable', retryable: true } };
  }
}

// ── Postgres store ───────────────────────────────────────────────────────────

const INSERT_SQL = `
insert into boring_flags (question_id, device_key, kids)
values ($1::text, $2::text, $3::boolean)
on conflict on constraint boring_flags_one_per_device do nothing
returning id
`;

const COUNT_SQL = `
select count(*)::int as n
from boring_flags
where question_id = $1::text
`;

/**
 * @param {(text: string, params: unknown[]) => Promise<any[]>} query returns rows
 */
export function createBoringStore(query) {
  return {
    async insertFlag({ questionId, deviceKey, kids }) {
      // No MISSING_TABLE fallback: the migration must run explicitly (Tim's approval
      // allows the SQL to merge but not to auto-execute — removing the DDL fallback
      // prevents a Vercel preview with DATABASE_URL from creating the table on first
      // request). A missing table propagates and surfaces as a 503 to the caller.
      const written = await query(INSERT_SQL, [questionId, deviceKey, kids]);
      return { inserted: written.length === 1 };
    },
    async countFlags(questionId) {
      const rows = await query(COUNT_SQL, [questionId]);
      return Number(rows[0]?.n ?? 0);
    },
  };
}

/** Store for a request, or null when storage is not configured. */
export async function getBoringStore(env) {
  if (env.DATABASE_URL) {
    const { neon } = await import('@neondatabase/serverless');
    const sql = neon(env.DATABASE_URL);
    return createBoringStore((text, params) => sql.query(text, params));
  }
  if (env.WYR_VOTE_STORE === 'memory') return (devBoringStore ??= memoryBoringStore());
  return null;
}

let devBoringStore = null;

/** In-memory store with the same contract, for local development. */
export function memoryBoringStore() {
  const rows = new Set(); // `${questionId}|${deviceKey}`
  return {
    async insertFlag({ questionId, deviceKey }) {
      const key = `${questionId}|${deviceKey}`;
      const inserted = !rows.has(key);
      if (inserted) rows.add(key);
      return { inserted };
    },
    async countFlags(questionId) {
      let n = 0;
      for (const k of rows) if (k.startsWith(`${questionId}|`)) n++;
      return n;
    },
  };
}
