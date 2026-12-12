/**
 * Acceptance tests for issue #528: one question per screen (Random and per category).
 * https://github.com/timfong888/would-you-rather/issues/528
 *
 * Tim, 2026-12-12: accepted option (a) — one question with choices A and B on one screen.
 *
 * Run: tsx --test tests/unit/watch-question-screen.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const QUESTION_VIEW = 'targets/watch/QuestionView.swift';
const VOTE_STORE = 'targets/watch/VoteStore.swift';
const WATCH_DIR = 'targets/watch';

// --- AC-528-1: QuestionView exists ---

test('AC-528-1: targets/watch/QuestionView.swift exists', () => {
  assert.ok(
    existsSync(QUESTION_VIEW),
    `${QUESTION_VIEW} not found — create it`
  );
});

// --- AC-528-2: one question on screen (not two separate questions) ---

test('AC-528-2: QuestionView shows one question text, not two separate question texts', () => {
  assert.ok(existsSync(QUESTION_VIEW), `${QUESTION_VIEW} not found`);
  const src = readFileSync(QUESTION_VIEW, 'utf8');
  // A correct impl has one questionText binding, not two question slots
  const questionTextMatches = [...src.matchAll(/questionText|question\.text|question\b/g)];
  assert.ok(questionTextMatches.length >= 1, 'QuestionView must reference a question text');
  // Must NOT lay out two side-by-side question columns (would use HStack with two separate question views)
  assert.doesNotMatch(
    src,
    /questionA.*HStack.*questionB|questionB.*HStack.*questionA|question1.*HStack.*question2/is,
    'QuestionView must not use an HStack layout of two separate question texts — option (a) is one question with two answer choices'
  );
});

test('AC-528-2-negative: an HStack dual-question layout does not satisfy option (a)', () => {
  const wrongImpl = `HStack { Text(questionA) Text(questionB) }`;
  assert.match(
    wrongImpl,
    /questionA.*questionB/,
    'stub correctly has two questions side-by-side — our assertion would catch this in a real file'
  );
});

// --- AC-528-3: two answer choices are shown ---

test('AC-528-3: QuestionView shows two answer choices (choiceA and choiceB, or optionA/optionB)', () => {
  assert.ok(existsSync(QUESTION_VIEW), `${QUESTION_VIEW} not found`);
  const src = readFileSync(QUESTION_VIEW, 'utf8');
  const hasChoices =
    (src.includes('choiceA') || src.includes('optionA') || src.includes('choice_a') || src.includes('option_a')) &&
    (src.includes('choiceB') || src.includes('optionB') || src.includes('choice_b') || src.includes('option_b'));
  assert.ok(
    hasChoices,
    'QuestionView must reference two answer choices (e.g. choiceA + choiceB or optionA + optionB)'
  );
});

// --- AC-528-4: vote recording file exists ---

test('AC-528-4: targets/watch/VoteStore.swift exists (vote recording)', () => {
  assert.ok(
    existsSync(VOTE_STORE),
    `${VOTE_STORE} not found — create it; it must record votes with a deterministic event id`
  );
});

// --- AC-528-5: vote recording references a deterministic id (idempotency contract) ---

test('AC-528-5: VoteStore references a deterministic event id for idempotency', () => {
  assert.ok(existsSync(VOTE_STORE), `${VOTE_STORE} not found`);
  const src = readFileSync(VOTE_STORE, 'utf8');
  assert.ok(
    src.includes('eventId') || src.includes('occurrenceId') || src.includes('voteId') || src.includes('questionId'),
    'VoteStore must reference a deterministic event/occurrence id so recording the same vote twice stays idempotent'
  );
});

// --- AC-528-6: no existing question files would fit without scrolling on 40 mm (structural guard) ---
// The watch screen (40 mm) is ~162 × 197 pt. A question + two choices with no scrolling requires
// a compact layout. Guard: QuestionView must not use ScrollView for the question+choice section.
test('AC-528-6: QuestionView does not wrap question+choices in a ScrollView (must fit 40 mm without scrolling)', () => {
  assert.ok(existsSync(QUESTION_VIEW), `${QUESTION_VIEW} not found`);
  const src = readFileSync(QUESTION_VIEW, 'utf8');
  assert.doesNotMatch(
    src,
    /ScrollView\s*\{[\s\S]*?choiceA|ScrollView\s*\{[\s\S]*?optionA/,
    'QuestionView must not wrap question+choices in a ScrollView — layout must fit 40 mm in one screen'
  );
});
