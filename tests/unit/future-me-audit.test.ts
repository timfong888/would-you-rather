// Audit test for the Future Me category (issue #538, docs/specs/future-me-audit-rubric.md).
// Fails if a question is added without being listed in AUDIT_LIST, or if any two questions share option text.
// api/_lib/data.js sync is validated separately by: npm run verify:data
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { getCategoryQuestions, getQuestionById } from '../../constants/questions';

// Every Future Me question id must be listed here.
// Add a new entry whenever a question is added to the category.
// kf-273,274,275,277,282,291,296,312,315 are retired (removed from play); rubric-passing replacements are kf-319–327.
const AUDIT_LIST: string[] = [
  // 8 free starters
  'kf-271', 'kf-83',  'kf-272', 'kf-278', 'kf-319', 'kf-71',  'kf-68',  'kf-81',
  // paid — 19 original questions retained
  'kf-276', 'kf-279', 'kf-280', 'kf-281',
  'kf-283', 'kf-284', 'kf-285', 'kf-286', 'kf-287', 'kf-288', 'kf-289', 'kf-290',
  'kf-292', 'kf-293', 'kf-294', 'kf-295', 'kf-313',
  'kf-314', 'kf-316',
  // paid — rubric-passing replacements (new IDs; kf-319 is the free one above)
  'kf-320', 'kf-321', 'kf-322', 'kf-323', 'kf-324', 'kf-325', 'kf-326', 'kf-327',
];

let futureMeQuestions: ReturnType<typeof getCategoryQuestions>;
before(() => { futureMeQuestions = getCategoryQuestions('future-me'); });

test('every Future Me question is in the audit list and no audit id is missing from the data', () => {
  const dataIds = futureMeQuestions.map((q) => q.id);
  const auditSet = new Set(AUDIT_LIST);
  const dataSet = new Set(dataIds);

  for (const id of dataIds) {
    assert.ok(auditSet.has(id), `${id} is in the data but missing from AUDIT_LIST — add it and audit it`);
  }
  for (const id of AUDIT_LIST) {
    assert.ok(dataSet.has(id), `${id} is in AUDIT_LIST but not in the future-me category data`);
  }
  assert.equal(AUDIT_LIST.length, futureMeQuestions.length, 'AUDIT_LIST length must match future-me question count');
});

test('no two Future Me questions share the same option text', () => {
  const seen = new Map<string, string>();
  for (const q of futureMeQuestions) {
    for (const text of [q.optionA, q.optionB]) {
      const existing = seen.get(text);
      assert.ok(existing === undefined, `Duplicate option text in future-me: "${text}" appears in both ${existing} and ${q.id}`);
      seen.set(text, q.id);
    }
  }
});

// Retirement guard: the 9 rubric-failing ids must not be playable. Their option texts must not
// reappear on any active question. New content lives on kf-319–327.
test('retired rubric-failing ids are not playable and their texts are not reused', () => {
  const RETIRED_IDS = new Set([
    'kf-273', 'kf-274', 'kf-275', 'kf-277', 'kf-282', 'kf-291', 'kf-296', 'kf-312', 'kf-315',
  ]);
  const RETIRED_TEXTS = new Set([
    'Run your own business', 'Work on a great team at a company you believe in',
    'Be famous for one big thing you made', 'Be known for lots of small kind things',
    'Work from anywhere in the world', 'Work in the same place near the people you love',
    'Go to college in a faraway city', 'Start learning on the job as soon as you can',
    'Have a mentor who is tough but fair', 'Have a mentor who is gentle and encouraging',
    'Win a big award for something you made', 'Help the people you care about every single day',
    'Know exactly what your dream job is by age 20', 'Find your dream job after trying lots of things by age 40',
    'Lead a team of one hundred people someday', 'Mentor five people who each change the world',
    'Have a job that pays a lot but feels boring', 'Have a job that pays less but you love',
  ]);
  for (const id of RETIRED_IDS) {
    assert.equal(getQuestionById(id as any), undefined, `${id} is retired and must not exist in the question bank`);
  }
  for (const q of futureMeQuestions) {
    assert.ok(!RETIRED_IDS.has(q.id), `${q.id} is retired but still playable`);
    assert.ok(!RETIRED_TEXTS.has(q.optionA), `option text in ${q.id} belongs to a retired question`);
    assert.ok(!RETIRED_TEXTS.has(q.optionB), `option text in ${q.id} belongs to a retired question`);
  }
});
