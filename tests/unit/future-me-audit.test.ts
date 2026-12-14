// Audit test for the Future Me category (issue #538, docs/specs/future-me-audit-rubric.md).
// Fails if a question is added without being listed in AUDIT_LIST, or if any two questions share option text.
// api/_lib/data.js sync is validated separately by: npm run verify:data
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { getCategoryQuestions, getQuestionById } from '../../constants/questions';

// Every Future Me question id must be listed here.
// Add a new entry whenever a question is added to the category.
// kf-273,274,275,277,282,291,296,312,315 are the original rubric-failing questions kept with their
// original text so that historical vote rows remain valid; the rubric-passing replacements are kf-319–327.
const AUDIT_LIST: string[] = [
  // 8 free starters
  'kf-271', 'kf-83',  'kf-272', 'kf-278', 'kf-319', 'kf-71',  'kf-68',  'kf-81',
  // paid — original questions retained for vote safety
  'kf-273', 'kf-274', 'kf-275', 'kf-276', 'kf-277', 'kf-279', 'kf-280', 'kf-281',
  'kf-283', 'kf-284', 'kf-285', 'kf-286', 'kf-287', 'kf-288', 'kf-289', 'kf-290',
  'kf-291', 'kf-292', 'kf-293', 'kf-294', 'kf-295', 'kf-296', 'kf-312', 'kf-313',
  'kf-314', 'kf-315', 'kf-316', 'kf-282',
  // paid — rubric-passing replacements with new IDs (kf-319 is the free one above)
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

// Vote-safety guard: the 9 original rubric-failing questions keep their ORIGINAL text so that
// historical vote rows (keyed on id + choice) remain valid. New content is on kf-319–327.
// This test fails if someone edits the text of these IDs in-place again.
test('original rubric-failing ids keep their original text (vote data must not be invalidated)', () => {
  const retiredText: Record<string, { optionA: string; optionB: string }> = {
    'kf-282': { optionA: 'Have a job that pays a lot but feels boring',         optionB: 'Have a job that pays less but you love' },
    'kf-273': { optionA: 'Run your own business',                               optionB: 'Work on a great team at a company you believe in' },
    'kf-274': { optionA: 'Be famous for one big thing you made',                optionB: 'Be known for lots of small kind things' },
    'kf-275': { optionA: 'Work from anywhere in the world',                     optionB: 'Work in the same place near the people you love' },
    'kf-277': { optionA: 'Go to college in a faraway city',                     optionB: 'Start learning on the job as soon as you can' },
    'kf-291': { optionA: 'Have a mentor who is tough but fair',                 optionB: 'Have a mentor who is gentle and encouraging' },
    'kf-296': { optionA: 'Win a big award for something you made',              optionB: 'Help the people you care about every single day' },
    'kf-312': { optionA: 'Know exactly what your dream job is by age 20',       optionB: 'Find your dream job after trying lots of things by age 40' },
    'kf-315': { optionA: 'Lead a team of one hundred people someday',           optionB: 'Mentor five people who each change the world' },
  };
  for (const [id, expected] of Object.entries(retiredText)) {
    const q = getQuestionById(id as any);
    assert.ok(q !== undefined, `${id} must exist`);
    assert.equal(q!.optionA, expected.optionA, `${id} optionA changed — new content belongs on kf-319–327, not on this id`);
    assert.equal(q!.optionB, expected.optionB, `${id} optionB changed — new content belongs on kf-319–327, not on this id`);
  }
});
