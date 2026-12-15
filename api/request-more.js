// POST /api/request-more  { eventId, categoryId }
//   Records one anonymous interest signal per visitor per category.
//   event_id is deterministic (more-requested:<visitorId>:<categoryId>), so
//   sending the same body twice counts only once.
//
// GET /api/request-more?category=<categoryId>
//   Returns { count } — unique interest signals for that category.

import { logApiError, recordRequest, countByCategory, getStore } from './_lib/requestMore.js';

export const config = { runtime: 'edge' };

function unconfigured(route) {
  logApiError(route, new Error('store not configured (DATABASE_URL missing)'));
  return { status: 503, body: { error: 'unavailable', retryable: true } };
}

const JSON_HEADERS = { 'content-type': 'application/json', 'cache-control': 'no-store' };

export default async function handler(req) {
  // Guard method first so unsupported verbs never trigger store initialisation.
  if (req.method !== 'GET' && req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'method_not_allowed' }), {
      status: 405,
      headers: { ...JSON_HEADERS, allow: 'GET, POST' },
    });
  }

  const store = await getStore(process.env);

  if (req.method === 'GET') {
    if (!store) return new Response(JSON.stringify(unconfigured('/api/request-more').body), { status: 503, headers: JSON_HEADERS });
    const url = new URL(req.url);
    const category = url.searchParams.get('category') ?? '';
    const result = await countByCategory({ store, categoryId: category });
    return new Response(JSON.stringify(result.body), { status: result.status, headers: JSON_HEADERS });
  }

  // POST
  if (!store) return new Response(JSON.stringify(unconfigured('/api/request-more').body), { status: 503, headers: JSON_HEADERS });

  let body = null;
  try {
    const text = await req.text();
    if (text.length <= 512) body = JSON.parse(text);
  } catch {
    body = null;
  }

  const result = await recordRequest({ store, body });
  return new Response(JSON.stringify(result.body), { status: result.status, headers: JSON_HEADERS });
}
