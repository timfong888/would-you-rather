// POST /api/boring  { questionId, visitorId }  (kids questions: no visitorId)
// GET  /api/boring?id=questionId
//
// POST: records one boring flag per device per question (idempotent; second tap is 200 not 201).
// GET:  returns the count of unique flags for a question (dashboard / report use).
// Issue #539. Rate limiting is a Vercel Firewall rule.
import { QUESTIONS } from './_lib/data.js';
import { logApiError, indexQuestions } from './_lib/votes.js';
import { recordBoringFlag, countBoringFlags, getBoringStore } from './_lib/boring.js';

export const config = { runtime: 'edge' };

function unconfigured(route) {
  logApiError(route, new Error('boring store not configured (DATABASE_URL missing)'));
  return { status: 503, body: { error: 'unavailable', retryable: true } };
}

const QUESTIONS_BY_ID = indexQuestions(QUESTIONS);
const JSON_HEADERS = { 'content-type': 'application/json', 'cache-control': 'no-store' };

export default async function handler(req) {
  const store = await getBoringStore(process.env);

  if (req.method === 'GET') {
    const url = new URL(req.url);
    const questionId = url.searchParams.get('id') ?? undefined;
    const result = store
      ? await countBoringFlags({ store, questionId })
      : unconfigured('/api/boring');
    return new Response(JSON.stringify(result.body), { status: result.status, headers: JSON_HEADERS });
  }

  if (req.method === 'POST') {
    let body = null;
    try {
      const text = await req.text();
      if (text.length <= 2048) body = JSON.parse(text);
    } catch {
      body = null;
    }
    const result = store
      ? await recordBoringFlag({ store, questionsById: QUESTIONS_BY_ID, body })
      : unconfigured('/api/boring');
    return new Response(JSON.stringify(result.body), { status: result.status, headers: JSON_HEADERS });
  }

  return new Response(JSON.stringify({ error: 'method_not_allowed' }), {
    status: 405,
    headers: { ...JSON_HEADERS, allow: 'GET, POST' },
  });
}
