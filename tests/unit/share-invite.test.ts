// #229, #521: share text and og:title for a shared question.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SHARE_PROMPT_PICK, SHARE_PROMPT_ASK, sharePrompt } from '../../lib/shareInvite';
import { SHARE_TITLE, sharePageMeta } from '../../lib/sharePage';
import { buildShareLink } from '../../lib/shareQuestion';
import { decodePick } from '../../lib/matchShare';
import { QUESTIONS } from '../../constants/questions';
import { KIDS_QUESTIONS } from '../../constants/kidsQuestions';
import { CANONICAL_ORIGIN } from '../../lib/site';

const root = join(__dirname, '../..');
const SURFACES = ['app/game/[id].tsx', 'app/results/[id].tsx', 'app/complete/[id].tsx', 'components/SeoLandingPage.tsx'];

test('post-answer share text is exactly "I picked. Tap to find out if we match." (38 chars, under iMessage cut-off)', () => {
  assert.equal(SHARE_PROMPT_PICK, 'I picked. Tap to find out if we match.');
  assert.ok(SHARE_PROMPT_PICK.length <= 60, `${SHARE_PROMPT_PICK.length} chars`);
});

test('pre-answer share text is exactly "A or B? Tap to answer."', () => {
  assert.equal(SHARE_PROMPT_ASK, 'A or B? Tap to answer.');
});

test('sharePrompt: adult with pick → PICK text; adult without pick → ASK text; kids always kid-safe', () => {
  assert.equal(sharePrompt(false, true), SHARE_PROMPT_PICK);
  assert.equal(sharePrompt(false, false), SHARE_PROMPT_ASK);
  assert.equal(sharePrompt(true, true), 'Which would you pick?');
  assert.equal(sharePrompt(true, false), 'Which would you pick?');
});

test('og:title (SHARE_TITLE) equals the post-answer text — single source', () => {
  // SHARE_TITLE is the canonical definition in sharePage.js; SHARE_PROMPT_PICK imports it back.
  assert.equal(SHARE_TITLE, SHARE_PROMPT_PICK);
  assert.equal(SHARE_TITLE, 'I picked. Tap to find out if we match.');
  for (const q of [...QUESTIONS, ...KIDS_QUESTIONS].slice(0, 50)) {
    assert.equal(sharePageMeta(q, CANONICAL_ORIGIN).title, SHARE_PROMPT_PICK, q.id);
  }
});

test('game screen uses sharePrompt() for the share text, not a hardcoded string', () => {
  const src = readFileSync(join(root, 'app/game/[id].tsx'), 'utf8');
  assert.match(src, /sharePrompt\(/, 'game screen does not call sharePrompt()');
  assert.ok(!src.includes("'Which would you pick?'"), 'game screen hardcodes old share text');
});

test('results/handleShareMyTake uses sharePrompt(..., true); results/handleShare uses SHARE_PROMPT (pre-answer)', () => {
  const src = readFileSync(join(root, 'app/results/[id].tsx'), 'utf8');
  // Post-answer "my take" handler must route to sharePrompt with hasPick=true
  assert.match(src, /sharePrompt\(isKidsCategoryId\(/, 'results/handleShareMyTake does not call sharePrompt(isKidsCategoryId(...), true)');
  assert.match(src, /sharePrompt\([^,]+,\s*true\)/, 'results/handleShareMyTake does not pass true to sharePrompt');
  // Pre-answer challenge handler must not use the pick text directly
  assert.ok(!src.includes(SHARE_PROMPT_PICK), 'results/handleShare hardcodes pick text');
});

test('complete/handleShareMyTake uses sharePrompt(..., true); complete/handleShareChallenge uses SHARE_PROMPT (pre-answer)', () => {
  const src = readFileSync(join(root, 'app/complete/[id].tsx'), 'utf8');
  assert.match(src, /sharePrompt\(isKidsCategoryId\(/, 'complete/handleShareMyTake does not call sharePrompt(isKidsCategoryId(...), true)');
  assert.match(src, /sharePrompt\([^,]+,\s*true\)/, 'complete/handleShareMyTake does not pass true to sharePrompt');
  assert.ok(!src.includes(SHARE_PROMPT_PICK), 'complete/handleShareChallenge hardcodes pick text');
});

test('SeoLandingPage uses SHARE_PROMPT (pre-answer text) — it has no sender pick', () => {
  const src = readFileSync(join(root, 'components/SeoLandingPage.tsx'), 'utf8');
  assert.match(src, /SHARE_PROMPT/, 'SeoLandingPage does not use SHARE_PROMPT');
  assert.ok(!src.includes(SHARE_PROMPT_PICK), 'SeoLandingPage hardcodes pick text without a pick context');
});

test('every other share surface does not embed the question text in the share body', () => {
  const other = SURFACES.filter((f) => f !== 'app/game/[id].tsx');
  for (const f of other) {
    const src = readFileSync(join(root, f), 'utf8');
    const withQuestion = src.split('\n').filter((l) => /(const text =|text:).*option[AB]/.test(l));
    for (const l of withQuestion) assert.ok(/hashtags/.test(l), `${f}: ${l.trim()}`);
  }
});

test('no question text in any share body except the TikTok caption', () => {
  for (const f of SURFACES) {
    const src = readFileSync(join(root, f), 'utf8');
    const withQuestion = src.split('\n').filter((l) => /(const text =|text:).*option[AB]/.test(l));
    for (const l of withQuestion) assert.ok(/hashtags/.test(l), `${f}: ${l.trim()}`);
  }
});

test('adult links carry link_id, gen and the pick as f; kids links carry no link_id or gen (only f once answered)', () => {
  const adult = new URL(buildShareLink({ origin: CANONICAL_ORIGIN, questionId: 'hl-1', linkId: 'ab12cd34', generation: 1, kids: false, friendPick: 'B' }));
  assert.deepEqual([...adult.searchParams.keys()], ['link_id', 'gen', 'f']);
  assert.equal(decodePick(adult.searchParams.get('f')), 'B');
  const kidsAsked = buildShareLink({ origin: CANONICAL_ORIGIN, questionId: 'kf-29', linkId: 'ab12cd34', generation: 1, kids: true, friendPick: null });
  assert.equal(kidsAsked, `${CANONICAL_ORIGIN}/p/kf-29`);
  const kids = new URL(buildShareLink({ origin: CANONICAL_ORIGIN, questionId: 'kf-29', linkId: 'ab12cd34', generation: 1, kids: true, friendPick: 'A' }));
  assert.deepEqual([...kids.searchParams.keys()], ['f']);
});
